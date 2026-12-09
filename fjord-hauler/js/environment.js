/**
 * Fjord Hauler - Layered Arctic Environment, Camera & Level Scene Renderer
 * Implements responsive Canvas scaling, smooth camera framing, five distinct
 * Arctic level environments, and separated background/midground/foreground layers.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG, GAME_STATES } = FjordHauler;

  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Smoothly manages responsive scene scaling, camera framing, and gentle ocean swell sway.
   */
  class CameraController {
    constructor() {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
      this.targetPanX = 0;
      this.targetPanY = 0;
      this.targetZoom = 1;
      this.swayX = 0;
      this.swayY = 0;
      this.unitScale = 1;
    }

    resize(width, height) {
      const scaleX = width / CONFIG.canvas.logicalWidth;
      const scaleY = height / CONFIG.canvas.logicalHeight;
      this.unitScale = clamp(Math.min(scaleX, scaleY) * 1.05, 0.52, 1.35);
    }

    update(dt, elapsed, gameState, waveAmplitude = 1, bargeState = null) {
      const isFocusedState =
        gameState === GAME_STATES.READY ||
        gameState === GAME_STATES.PLAYING ||
        gameState === GAME_STATES.PAUSED;

      this.targetZoom = isFocusedState ? 1.05 : 1.0;

      if (isFocusedState && bargeState) {
        this.targetPanX = (0.5 - bargeState.nx) * 46;
        this.targetPanY = -6 + (0.56 - bargeState.ny) * 14;
      } else {
        this.targetPanY = isFocusedState ? -6 : 0;
        this.targetPanX = Math.sin(elapsed * 0.14) * 5;
      }

      const smooth = Math.min(1, dt * 3.5);
      this.zoom = lerp(this.zoom, this.targetZoom, smooth);
      this.panX = lerp(this.panX, this.targetPanX, smooth);
      this.panY = lerp(this.panY, this.targetPanY, smooth);

      const swellAmp = 0.6 + waveAmplitude * 0.65;
      this.swayX = Math.sin(elapsed * 0.55) * 3.5 * swellAmp;
      this.swayY = Math.cos(elapsed * 0.85) * 1.8 * swellAmp;
    }

    getHorizonY(height) {
      return Math.round(height * CONFIG.canvas.horizonRatio + this.panY + this.swayY * 0.5);
    }

    getParallaxOffset(depthFactor) {
      return (this.panX + this.swayX) * depthFactor;
    }
  }

  class ArcticSceneRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.elapsed = 0;
      this.snowDensity = 'full';

      this.currentLevel = CONFIG.levels[0];
      this.camera = new CameraController();
      this.bargeSprite = new FjordHauler.BargeSprite();
      this.rigRenderer = FjordHauler.CapstanRigRenderer
        ? new FjordHauler.CapstanRigRenderer()
        : null;
      this.chainRenderer = FjordHauler.ChainRenderer
        ? new FjordHauler.ChainRenderer()
        : null;
      this.checkpointRenderer = FjordHauler.CheckpointRenderer
        ? new FjordHauler.CheckpointRenderer()
        : null;
      this.obstacleRenderer = FjordHauler.ObstacleRenderer
        ? new FjordHauler.ObstacleRenderer()
        : null;
      this.currentRenderer = FjordHauler.CurrentRenderer
        ? new FjordHauler.CurrentRenderer()
        : null;
      this.weather = FjordHauler.WeatherController
        ? new FjordHauler.WeatherController()
        : null;
      if (this.weather) {
        this.weather.setLevel(this.currentLevel, true);
      }

      this.stars = [];
      this.mountainLayers = [];
      this.stormClouds = [];
      this.distantBergs = [];
      this.icePlatforms = [];
      this.foregroundFloes = [];
      this.snowParticles = [];
      this.rainParticles = [];
      this.celebrationParticles = [];
      this.celebrationTimer = 0;

      this.initStaticSkyAndMountains();
      this.rebuildLevelEntities(this.currentLevel);
      this.rebuildWeatherParticles();
    }

    initStaticSkyAndMountains() {
      const rand = createSeededRandom(202603);

      this.stars = Array.from({ length: CONFIG.environment.starCount }, () => ({
        x: rand(),
        y: rand() * 0.44,
        radius: 0.7 + rand() * 1.4,
        alpha: 0.25 + rand() * 0.65,
        twinkleSpeed: 0.8 + rand() * 1.8,
        phase: rand() * Math.PI * 2,
      }));

      this.mountainLayers = [
        this.buildMountainLayer(12, 0.26, 0.08, 101),
        this.buildMountainLayer(10, 0.19, 0.06, 202),
        this.buildMountainLayer(8, 0.13, 0.045, 303),
      ];

      this.stormClouds = Array.from({ length: 7 }, (_, i) => ({
        xRatio: i / 6,
        yRatio: 0.08 + (i % 3) * 0.08 + rand() * 0.04,
        widthRatio: 0.24 + rand() * 0.16,
        heightRatio: 0.08 + rand() * 0.05,
        speed: 0.004 + rand() * 0.006,
      }));
    }

    buildMountainLayer(peakCount, maxHeightRatio, minHeightRatio, seed) {
      const rand = createSeededRandom(seed);
      const points = [];
      for (let i = 0; i <= peakCount; i += 1) {
        const x = i / peakCount;
        const edgeFade = i === 0 || i === peakCount ? 0.48 : 1;
        const valley = i % 2 === 0 ? 0.5 : 1;
        const heightRatio =
          (minHeightRatio + rand() * (maxHeightRatio - minHeightRatio)) * edgeFade * valley;
        points.push({ x, heightRatio });
      }
      return points;
    }

    /**
     * Switch active level environment cleanly and rebuild level-specific icebergs/platforms.
     * @param {object} level
     */
    setLevel(level) {
      if (!level || (this.currentLevel && this.currentLevel.id === level.id)) return;
      this.currentLevel = level;
      if (this.weather) {
        this.weather.setLevel(level, false);
      }
      this.rebuildLevelEntities(level);
      this.rebuildWeatherParticles();
    }

    getActiveEnv() {
      return (this.currentLevel && this.currentLevel.environment) || CONFIG.levels[0].environment;
    }

    rebuildLevelEntities(level) {
      const env = level.environment || CONFIG.levels[0].environment;
      const rand = createSeededRandom(3100 + level.id * 97);

      // Distant horizon icebergs
      this.distantBergs = Array.from({ length: env.distantBergCount }, (_, i) => {
        const baseX = (i + 0.5) / Math.max(1, env.distantBergCount);
        const jitterX = (rand() - 0.5) * 0.14;
        return {
          xRatio: clamp(baseX + jitterX, 0.08, 0.92),
          width: (36 + rand() * 44) * env.iceScale,
          height: (24 + rand() * 34) * env.iceScale,
          peakOffset: -0.25 + rand() * 0.5,
          tabular: rand() > 0.55,
          driftSpeed: (rand() > 0.5 ? 1 : -1) * (0.001 + rand() * 0.002),
        };
      });

      // Midground floating glacier platforms
      this.icePlatforms = Array.from({ length: env.icePlatformCount }, (_, index) => {
        const depth = (index + 0.3) / Math.max(1, env.icePlatformCount);
        return this.createIcePlatform(rand, depth, env, false);
      });

      // Foreground framing ice floes
      this.foregroundFloes = Array.from({ length: 4 }, (_, index) => {
        const depth = 0.84 + index * 0.05;
        return this.createIcePlatform(rand, depth, env, true);
      });
    }

    createIcePlatform(rand, depth, env, isForeground) {
      const vertexCount = 6 + Math.floor(rand() * 3);
      const scale = env.iceScale || 1;
      const baseRadiusX = (isForeground ? 42 : 24 + depth * 52) * scale + rand() * 14;
      const baseRadiusY = baseRadiusX * (0.26 + depth * 0.11);
      const vertices = [];

      for (let i = 0; i < vertexCount; i += 1) {
        const angle = (i / vertexCount) * Math.PI * 2;
        const wobble = 0.72 + rand() * 0.34;
        vertices.push({
          x: Math.cos(angle) * baseRadiusX * wobble,
          y: Math.sin(angle) * baseRadiusY * wobble,
        });
      }

      const direction = rand() > 0.45 ? 1 : -1;
      // Keep center barge channel somewhat clearer in lower-density levels
      let xRatio = rand();
      if (!isForeground && env.channelNarrowing < 0.3 && xRatio > 0.36 && xRatio < 0.64) {
        xRatio = xRatio < 0.5 ? 0.24 - rand() * 0.12 : 0.76 + rand() * 0.12;
      }

      return {
        depth,
        xRatio,
        yOffsetRatio: isForeground ? 0.78 + rand() * 0.16 : 0.08 + depth * 0.68,
        speed: direction * (0.003 + depth * 0.009 + rand() * 0.004),
        bobSpeed: 0.75 + rand() * 0.65,
        bobPhase: rand() * Math.PI * 2,
        bobAmp: (1.4 + depth * 2.8) * (0.7 + env.waveAmplitude * 0.35),
        radiusX: baseRadiusX,
        thickness: (5 + depth * 8) * scale,
        hasSpire: !isForeground && (env.glacierWalls || env.distantBergCount >= 8) && rand() > 0.45,
        spireHeight: (16 + depth * 26) * scale,
        vertices,
      };
    }

    rebuildWeatherParticles() {
      const env = this.getActiveEnv();
      if (this.snowDensity === 'off') {
        this.snowParticles = [];
        this.rainParticles = [];
        return;
      }

      const isCompact = this.width < 720;
      const baseCount = isCompact
        ? CONFIG.environment.snowCountMobile
        : CONFIG.environment.snowCountDesktop;
      const presetAdjusted = this.weather
        ? this.weather.getEffectiveSnowCount(baseCount)
        : baseCount;
      const count =
        this.snowDensity === 'light'
          ? Math.max(4, Math.round(presetAdjusted * 0.45))
          : presetAdjusted;
      const rand = createSeededRandom(4409 + count + (this.currentLevel ? this.currentLevel.id : 1));

      this.snowParticles = Array.from({ length: count }, () => ({
        x: rand() * this.width,
        y: rand() * this.height,
        radius: 0.9 + rand() * 2.1,
        speedY: (18 + rand() * 28) * (env.snowSpeedMultiplier || 1),
        driftX: -8 + rand() * 14 + (env.windSpeed || 10) * 0.65,
        swayAmp: 7 + rand() * 13,
        swaySpeed: 0.7 + rand() * 1.1,
        phase: rand() * Math.PI * 2,
        alpha: 0.24 + rand() * 0.56,
      }));

      if (env.rainEnabled) {
        const rainCount = this.snowDensity === 'light' ? 32 : isCompact ? 42 : 76;
        this.rainParticles = Array.from({ length: rainCount }, () => ({
          x: rand() * this.width,
          y: rand() * this.height,
          len: 12 + rand() * 14,
          speedY: 320 + rand() * 160,
          speedX: (env.windSpeed || 60) * 1.5,
          alpha: 0.14 + rand() * 0.2,
        }));
      } else {
        this.rainParticles = [];
      }
    }

    setSnowDensity(density) {
      if (this.snowDensity !== density) {
        this.snowDensity = density;
        this.rebuildWeatherParticles();
      }
    }

    resize(width, height) {
      const safeW = Math.max(320, Math.round(width));
      const safeH = Math.max(320, Math.round(height));
      const dpr = Math.min(global.devicePixelRatio || 1, CONFIG.canvas.maxDevicePixelRatio);

      this.width = safeW;
      this.height = safeH;
      this.dpr = dpr;

      this.canvas.width = Math.round(safeW * dpr);
      this.canvas.height = Math.round(safeH * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      this.camera.resize(safeW, safeH);
      this.rebuildWeatherParticles();
    }

    update(dt, gameState = GAME_STATES.MENU, bargeState = null) {
      this.elapsed += dt;
      const env = this.getActiveEnv();
      if (this.weather) {
        this.weather.update(dt);
      }
      const activeWaveAmp = this.weather ? this.weather.current.waveAmplitude : env.waveAmplitude;
      const activeWind = this.weather ? this.weather.current.windForce : env.windSpeed;

      this.camera.update(dt, this.elapsed, gameState, activeWaveAmp, bargeState);

      for (let i = 0; i < this.stormClouds.length; i += 1) {
        const c = this.stormClouds[i];
        c.xRatio += c.speed * dt * (env.stormClouds ? 1.8 : 0.8);
        if (c.xRatio > 1.25) c.xRatio = -0.25;
      }

      for (let i = 0; i < this.distantBergs.length; i += 1) {
        const berg = this.distantBergs[i];
        berg.xRatio += berg.driftSpeed * dt;
        if (berg.xRatio > 1.1) berg.xRatio = -0.1;
        if (berg.xRatio < -0.1) berg.xRatio = 1.1;
      }

      const advanceFloeList = (list) => {
        for (let i = 0; i < list.length; i += 1) {
          const floe = list[i];
          floe.xRatio += floe.speed * dt;
          if (floe.speed > 0 && floe.xRatio > 1.18) floe.xRatio = -0.18;
          else if (floe.speed < 0 && floe.xRatio < -0.18) floe.xRatio = 1.18;
        }
      };

      advanceFloeList(this.icePlatforms);
      advanceFloeList(this.foregroundFloes);

      for (let i = 0; i < this.snowParticles.length; i += 1) {
        const p = this.snowParticles[i];
        p.y += p.speedY * dt;
        const windShift = (activeWind - (env.windSpeed || 10)) * 0.55;
        p.x += (p.driftX + windShift + Math.sin(this.elapsed * p.swaySpeed + p.phase) * p.swayAmp) * dt;

        if (p.y > this.height + 8) {
          p.y = -8;
          p.x = ((p.x % this.width) + this.width) % this.width;
        }
        if (p.x > this.width + 14) p.x = -14;
        if (p.x < -14) p.x = this.width + 14;
      }

      for (let i = 0; i < this.rainParticles.length; i += 1) {
        const r = this.rainParticles[i];
        r.y += r.speedY * dt;
        r.x += r.speedX * dt;
        if (r.y > this.height + 20) {
          r.y = -20;
          r.x = ((r.x % this.width) + this.width) % this.width;
        }
        if (r.x > this.width + 20) r.x = -20;
      }

      if (this.celebrationParticles.length > 0) {
        this.celebrationTimer += dt;
        for (let i = this.celebrationParticles.length - 1; i >= 0; i -= 1) {
          const p = this.celebrationParticles[i];
          p.life += dt;
          p.x += (p.vx + Math.sin(this.elapsed * 2.1 + p.phase) * 14) * dt;
          p.y += p.vy * dt;
          p.rotation += p.spin * dt;
          if (p.life >= p.maxLife || p.y < -24) {
            if (gameState === GAME_STATES.LEVEL_COMPLETE && this.celebrationTimer < 7) {
              p.y = this.height + 10 + Math.random() * 40;
              p.x = Math.random() * this.width;
              p.life = 0;
            } else {
              this.celebrationParticles.splice(i, 1);
            }
          }
        }
      }
    }

    triggerVictoryCelebration() {
      this.celebrationParticles = [];
      this.celebrationTimer = 0;
      const w = this.width || 1280;
      const h = this.height || 720;
      const palette = ['#EAF8FC', '#79CFE5', '#BAE6FD', '#FDE68A', '#9AE6B4'];
      const count = 42;
      for (let i = 0; i < count; i += 1) {
        this.celebrationParticles.push({
          x: Math.random() * w,
          y: h * (0.42 + Math.random() * 0.62),
          vx: (Math.random() - 0.5) * 34,
          vy: -(38 + Math.random() * 68),
          size: 2.2 + Math.random() * 3.8,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 2.4,
          phase: Math.random() * Math.PI * 2,
          life: 0,
          maxLife: 2.8 + Math.random() * 2.4,
          color: palette[i % palette.length],
          isDiamond: i % 3 !== 0,
        });
      }
    }

    clearCelebrationParticles() {
      this.celebrationParticles = [];
      this.celebrationTimer = 0;
    }

    drawCelebrationParticles(ctx) {
      if (!this.celebrationParticles.length) return;
      ctx.save();
      for (let i = 0; i < this.celebrationParticles.length; i += 1) {
        const p = this.celebrationParticles[i];
        const progress = p.life / p.maxLife;
        const alpha =
          progress < 0.15
            ? progress / 0.15
            : Math.max(0, 1 - (progress - 0.15) / 0.85);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha * 0.78;
        ctx.fillStyle = p.color;
        if (p.isDiamond) {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.72, 0);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.72, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Render full layered Arctic fjord scene: Background -> Midground -> Foreground.
     * @param {string} gameState
     * @param {object} [bargeState]
     * @param {object} [rigState]
     * @param {object} [chainState]
     * @param {object} [progressionState]
     */
    render(
      gameState,
      bargeState = null,
      rigState = null,
      chainState = null,
      progressionState = null,
      obstacleState = null,
      currentState = null
    ) {
      const { ctx, width, height } = this;
      if (!ctx) return;

      const env = this.getActiveEnv();
      const horizonY = this.camera.getHorizonY(height);
      const shakeX = obstacleState && obstacleState.shakeX ? obstacleState.shakeX : 0;
      const shakeY = obstacleState && obstacleState.shakeY ? obstacleState.shakeY : 0;

      ctx.save();
      this.renderBackgroundLayer(ctx, width, height, horizonY, env);
      ctx.save();
      if (shakeX !== 0 || shakeY !== 0) {
        ctx.translate(shakeX, shakeY);
      }
      this.renderMidgroundLayer(
        ctx,
        width,
        height,
        horizonY,
        env,
        gameState,
        bargeState,
        rigState,
        chainState,
        progressionState,
        obstacleState,
        currentState
      );
      ctx.restore();
      this.renderForegroundLayer(ctx, width, height, horizonY, env, gameState, rigState);
      ctx.restore();
    }

    /* ========================================================================
       LAYER 1: BACKGROUND (Sky, Stars, Aurora, Clouds, Mountains, Distant Bergs)
       ======================================================================== */

    renderBackgroundLayer(ctx, width, height, horizonY, env) {
      this.drawSky(ctx, width, height, horizonY, env);
      this.drawStarsAndAurora(ctx, width, horizonY, env);
      if (env.cloudAlpha > 0) {
        this.drawStormClouds(ctx, width, horizonY, env);
      }
      this.drawMountains(ctx, width, horizonY, env);
      if (env.beaconVisible) {
        this.drawHorizonBeacon(ctx, width, horizonY);
      }
      this.drawDistantIcebergs(ctx, width, horizonY, env);
    }

    drawSky(ctx, width, height, horizonY, env) {
      const stops = env.skyStops;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 16);
      skyGrad.addColorStop(0, stops[0]);
      skyGrad.addColorStop(0.42, stops[1]);
      skyGrad.addColorStop(0.78, stops[2]);
      skyGrad.addColorStop(1, stops[3]);

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 18);

      // Soft horizon atmospheric glow
      const glow = ctx.createRadialGradient(
        width * 0.52 + this.camera.getParallaxOffset(0.15),
        horizonY,
        12,
        width * 0.52 + this.camera.getParallaxOffset(0.15),
        horizonY,
        width * 0.6
      );
      glow.addColorStop(0, env.horizonGlow);
      glow.addColorStop(0.5, 'rgba(121, 207, 229, 0.1)');
      glow.addColorStop(1, 'rgba(7, 24, 39, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Subtle distant storm sheet-lightning pulse
      if (env.lightningAlpha > 0) {
        const flashWave = Math.pow(Math.max(0, Math.sin(this.elapsed * 0.72) * Math.sin(this.elapsed * 2.9)), 8);
        if (flashWave > 0.05) {
          ctx.fillStyle = `rgba(210, 242, 255, ${(flashWave * env.lightningAlpha).toFixed(3)})`;
          ctx.fillRect(0, 0, width, horizonY + 10);
        }
      }
    }

    drawStarsAndAurora(ctx, width, horizonY, env) {
      if (env.starAlpha > 0.05) {
        const px = this.camera.getParallaxOffset(0.08);
        for (let i = 0; i < this.stars.length; i += 1) {
          const star = this.stars[i];
          const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * star.twinkleSpeed + star.phase);
          ctx.fillStyle = `rgba(234, 248, 252, ${(star.alpha * twinkle * env.starAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(star.x * width + px, star.y * horizonY, star.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!CONFIG.environment.auroraEnabled || env.auroraAlpha <= 0.01) return;

      ctx.save();
      const ribbonGrad = ctx.createLinearGradient(0, horizonY * 0.1, 0, horizonY * 0.58);
      ribbonGrad.addColorStop(0, 'rgba(121, 207, 229, 0)');
      ribbonGrad.addColorStop(0.45, `rgba(121, 207, 229, ${env.auroraAlpha.toFixed(3)})`);
      ribbonGrad.addColorStop(0.75, `rgba(94, 228, 207, ${(env.auroraAlpha * 0.55).toFixed(3)})`);
      ribbonGrad.addColorStop(1, 'rgba(8, 126, 156, 0)');
      ctx.fillStyle = ribbonGrad;

      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.48);
      for (let x = 0; x <= width; x += 34) {
        const wave =
          Math.sin(x * 0.0045 + this.elapsed * 0.24) * 20 +
          Math.cos(x * 0.009 - this.elapsed * 0.17) * 11;
        ctx.lineTo(x, horizonY * 0.32 + wave);
      }
      ctx.lineTo(width, horizonY * 0.64);
      ctx.lineTo(0, horizonY * 0.64);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawStormClouds(ctx, width, horizonY, env) {
      const cloudAlpha = this.weather ? this.weather.current.cloudAlpha : env.cloudAlpha;
      if (cloudAlpha <= 0.01) return;
      ctx.save();
      for (let i = 0; i < this.stormClouds.length; i += 1) {
        const c = this.stormClouds[i];
        const cx = c.xRatio * width + this.camera.getParallaxOffset(0.18);
        const cy = c.yRatio * horizonY;
        const rx = c.widthRatio * width * 0.55;
        const ry = c.heightRatio * horizonY * 0.7;

        const grad = ctx.createRadialGradient(cx, cy, rx * 0.15, cx, cy, rx);
        grad.addColorStop(0, `rgba(10, 26, 40, ${(cloudAlpha * 0.78).toFixed(3)})`);
        grad.addColorStop(0.6, `rgba(14, 38, 56, ${(cloudAlpha * 0.42).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(14, 38, 56, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawMountains(ctx, width, horizonY, env) {
      const layerStyles = [
        { fill: '#10314A', snow: 'rgba(164, 224, 240, 0.25)', parallax: 0.22 },
        { fill: '#0A2438', snow: 'rgba(234, 248, 252, 0.28)', parallax: 0.36 },
        { fill: '#071B2B', snow: 'rgba(121, 207, 229, 0.34)', parallax: 0.52 },
      ];

      for (let l = 0; l < this.mountainLayers.length; l += 1) {
        const layer = this.mountainLayers[l];
        const style = layerStyles[l];
        const driftX = this.camera.getParallaxOffset(style.parallax);
        const heightBoost = env.glacierWalls && l === 2 ? 1.56 : 1.45;

        ctx.beginPath();
        ctx.moveTo(-30, horizonY + 2);
        for (let i = 0; i < layer.length; i += 1) {
          const px = layer[i].x * width + driftX;
          const py = horizonY - layer[i].heightRatio * horizonY * heightBoost;
          ctx.lineTo(px, py);
        }
        ctx.lineTo(width + 30, horizonY + 2);
        ctx.closePath();
        ctx.fillStyle = style.fill;
        ctx.fill();

        // Sunlit snow-capped ridge faces
        ctx.beginPath();
        for (let i = 0; i < layer.length - 1; i += 1) {
          const curr = layer[i];
          const next = layer[i + 1];
          const x1 = curr.x * width + driftX;
          const y1 = horizonY - curr.heightRatio * horizonY * heightBoost;
          const x2 = next.x * width + driftX;
          const y2 = horizonY - next.heightRatio * horizonY * heightBoost;

          if (y1 < y2) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.lineTo(x1 + (x2 - x1) * 0.35, y1 + (y2 - y1) * 0.58);
            ctx.closePath();
          }
        }
        ctx.fillStyle = style.snow;
        ctx.fill();
      }
    }

    drawHorizonBeacon(ctx, width, horizonY) {
      const bx = width * 0.5 + this.camera.getParallaxOffset(0.42);
      const by = horizonY - 18;
      const pulse = 0.72 + 0.28 * Math.sin(this.elapsed * 2.6);

      // Spire silhouette
      ctx.fillStyle = '#071B2C';
      ctx.fillRect(bx - 5, by, 10, 20);

      // Distant lighthouse beacon beam
      const beaconGlow = ctx.createRadialGradient(bx, by, 2, bx, by, 54);
      beaconGlow.addColorStop(0, `rgba(255, 226, 168, ${(0.85 * pulse).toFixed(3)})`);
      beaconGlow.addColorStop(0.35, `rgba(121, 207, 229, ${(0.35 * pulse).toFixed(3)})`);
      beaconGlow.addColorStop(1, 'rgba(121, 207, 229, 0)');
      ctx.fillStyle = beaconGlow;
      ctx.beginPath();
      ctx.arc(bx, by, 54, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFE8B3';
      ctx.beginPath();
      ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    drawDistantIcebergs(ctx, width, horizonY, env) {
      const px = this.camera.getParallaxOffset(0.58);
      for (let i = 0; i < this.distantBergs.length; i += 1) {
        const berg = this.distantBergs[i];
        const cx = berg.xRatio * width + px;
        const w = berg.width * this.camera.unitScale;
        const h = berg.height * this.camera.unitScale;

        ctx.save();
        ctx.translate(cx, horizonY + 2);

        if (berg.tabular) {
          ctx.beginPath();
          ctx.moveTo(-w * 0.55, 0);
          ctx.lineTo(-w * 0.42, -h * 0.72);
          ctx.lineTo(w * 0.38, -h * 0.78);
          ctx.lineTo(w * 0.54, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(162, 222, 240, 0.46)';
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(-w * 0.5, 0);
          ctx.lineTo(w * berg.peakOffset, -h);
          ctx.lineTo(w * 0.5, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(202, 238, 248, 0.5)';
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(w * berg.peakOffset, -h);
          ctx.lineTo(w * 0.5, 0);
          ctx.lineTo(w * 0.05, 0);
          ctx.closePath();
          ctx.fillStyle = 'rgba(62, 140, 166, 0.55)';
          ctx.fill();
        }

        ctx.restore();
      }

      // Soft horizon atmospheric mist blending sky, mountains & distant bergs into water
      const mist = ctx.createLinearGradient(0, horizonY - 28, 0, horizonY + 26);
      mist.addColorStop(0, 'rgba(121, 207, 229, 0)');
      mist.addColorStop(0.52, env.fogColor.replace(', 1)', `, ${(env.fogOpacity * 0.55).toFixed(3)})`));
      mist.addColorStop(1, 'rgba(8, 126, 156, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 28, width, 54);
    }

    /* ========================================================================
       LAYER 2: MIDGROUND (Fjord Water, Waves, Frozen Shoreline, Glacier Platforms, Barge)
       ======================================================================== */

    createWaterMapper(width, height, horizonY) {
      const waterH = height - horizonY;
      const parallaxX = this.camera.getParallaxOffset(0.85);
      const logicalW = CONFIG.canvas.logicalWidth;
      const logicalWaterH = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      return {
        waterH,
        parallaxX,
        mapPoint: (lx, ly) => ({
          x: (lx / logicalW) * width + parallaxX,
          y: horizonY + (ly / logicalWaterH) * waterH,
        }),
      };
    }

    renderMidgroundLayer(
      ctx,
      width,
      height,
      horizonY,
      env,
      gameState,
      bargeState,
      rigState,
      chainState,
      progressionState,
      obstacleState,
      currentState
    ) {
      this.drawFjordWater(ctx, width, height, horizonY, env);
      this.drawFrozenShorelines(ctx, width, height, horizonY, env);
      this.drawIcePlatforms(ctx, width, height, horizonY, this.icePlatforms, 0.75);

      const showEntities =
        gameState === GAME_STATES.READY ||
        gameState === GAME_STATES.PLAYING ||
        gameState === GAME_STATES.PAUSED;

      if (showEntities) {
        const { waterH, parallaxX, mapPoint } = this.createWaterMapper(width, height, horizonY);

        if (this.currentRenderer && currentState) {
          this.currentRenderer.renderCurrents(
            ctx,
            currentState,
            mapPoint,
            this.camera.unitScale * this.camera.zoom,
            this.elapsed
          );
        }

        if (
          this.checkpointRenderer &&
          progressionState &&
          progressionState.checkpoints &&
          progressionState.checkpoints.length
        ) {
          this.checkpointRenderer.renderCheckpoints(
            ctx,
            progressionState.checkpoints,
            mapPoint,
            this.camera.unitScale * this.camera.zoom,
            this.elapsed
          );
        }

        if (this.rigRenderer && rigState && rigState.rigs && rigState.rigs.length) {
          this.rigRenderer.renderRigs(
            ctx,
            rigState.rigs,
            mapPoint,
            this.camera.unitScale * this.camera.zoom,
            this.elapsed
          );
        }

        if (this.chainRenderer && chainState && chainState.chains && chainState.chains.length) {
          this.chainRenderer.renderChains(
            ctx,
            chainState.chains,
            mapPoint,
            this.camera.unitScale * this.camera.zoom,
            this.elapsed
          );
        }

        if (this.obstacleRenderer && obstacleState) {
          this.obstacleRenderer.renderObstacles(
            ctx,
            obstacleState,
            mapPoint,
            this.camera.unitScale * this.camera.zoom,
            this.elapsed
          );
        }

        const nx = bargeState ? bargeState.nx : 0.5;
        const ny = bargeState ? bargeState.ny : 0.56;
        const bargeX = nx * width + parallaxX;
        const bargeY = horizonY + ny * waterH;
        const depthScale = 0.84 + ny * 0.28;
        const bargeScale = clamp(
          this.camera.unitScale * this.camera.zoom * depthScale,
          0.62,
          1.35
        );

        if (bargeState && bargeState.wakeNodes && bargeState.wakeNodes.length) {
          this.bargeSprite.renderWakeTrail(ctx, bargeState.wakeNodes, mapPoint, bargeScale);
        }

        this.bargeSprite.render(ctx, {
          x: bargeX,
          y: bargeY,
          angle: bargeState ? bargeState.angle : -Math.PI / 2,
          scale: bargeScale,
          elapsed: this.elapsed,
          cargoCount: this.currentLevel ? this.currentLevel.bargeCount : 1,
          waveAmplitude: env.waveAmplitude,
          waveSpeed: env.waveSpeed,
          ambientDim: env.visibilityDim,
          speed: bargeState ? bargeState.speed : 0,
          throttleInput: bargeState ? bargeState.throttleInput : 0,
          steerInput: bargeState ? bargeState.steerInput : 0,
        });
      }

      this.drawChannelFog(ctx, width, height, horizonY, env);
    }

    drawFjordWater(ctx, width, height, horizonY, env) {
      const stops = env.waterStops;
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      waterGrad.addColorStop(0, stops[0]);
      waterGrad.addColorStop(0.24, stops[1]);
      waterGrad.addColorStop(0.66, stops[2]);
      waterGrad.addColorStop(1, stops[3]);

      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Center fjord shimmer reflection
      const shimmer = ctx.createRadialGradient(
        width * 0.5 + this.camera.getParallaxOffset(0.5),
        horizonY + 18,
        14,
        width * 0.5 + this.camera.getParallaxOffset(0.5),
        horizonY + 46,
        width * 0.46
      );
      shimmer.addColorStop(0, 'rgba(234, 248, 252, 0.16)');
      shimmer.addColorStop(0.52, 'rgba(121, 207, 229, 0.08)');
      shimmer.addColorStop(1, 'rgba(7, 24, 39, 0)');
      ctx.fillStyle = shimmer;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Animated ocean wave swells
      const waveCount = CONFIG.environment.waveLayers;
      const waterH = height - horizonY;

      for (let i = 0; i < waveCount; i += 1) {
        const t = i / (waveCount - 1);
        const yBase = horizonY + 8 + Math.pow(t, 1.45) * (waterH - 14);
        const amp = (1.3 + t * 3.4) * env.waveAmplitude;
        const speed = (0.65 + t * 0.92) * env.waveSpeed;
        const alpha = 0.055 + (1 - Math.abs(t - 0.4)) * 0.095;

        ctx.strokeStyle = `rgba(121, 207, 229, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1 + t * 1.1;
        ctx.beginPath();

        for (let x = 0; x <= width; x += 26) {
          const y =
            yBase +
            Math.sin(x * (0.015 - t * 0.005) + this.elapsed * speed + i) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Stormy whitecaps on higher-intensity waves
        if (env.whitecaps && i % 3 === 1 && t > 0.25) {
          ctx.strokeStyle = `rgba(234, 248, 252, ${(0.18 + t * 0.16).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          for (let seg = 0; seg < 4; seg += 1) {
            const xStart = ((seg * 0.27 + (this.elapsed * 0.03 * (seg + 1))) % 1) * width;
            const yCap =
              yBase +
              Math.sin(xStart * (0.015 - t * 0.005) + this.elapsed * speed + i) * amp;
            ctx.beginPath();
            ctx.moveTo(xStart, yCap);
            ctx.lineTo(xStart + 24 + t * 18, yCap - 1.5);
            ctx.stroke();
          }
        }
      }
    }

    drawFrozenShorelines(ctx, width, height, horizonY, env) {
      const waterH = height - horizonY;
      const narrow = env.channelNarrowing || 0.16;
      const px = this.camera.getParallaxOffset(0.72);

      // Left & right dark fjord rock cliffs
      const leftReach = width * narrow;
      const rightStart = width * (1 - narrow);

      // Left cliff + snow shelf
      ctx.fillStyle = '#061523';
      ctx.beginPath();
      ctx.moveTo(-20, horizonY - 22);
      ctx.lineTo(leftReach + px * 0.4, horizonY + 6);
      ctx.lineTo(leftReach * 0.78 + px * 0.6, horizonY + waterH * 0.38);
      ctx.lineTo(leftReach * 0.55 + px * 0.8, horizonY + waterH * 0.72);
      ctx.lineTo(-20, horizonY + waterH * 0.82);
      ctx.closePath();
      ctx.fill();

      // Right cliff + snow shelf
      ctx.beginPath();
      ctx.moveTo(width + 20, horizonY - 24);
      ctx.lineTo(rightStart + px * 0.4, horizonY + 8);
      ctx.lineTo(width - (width - rightStart) * 0.74 + px * 0.6, horizonY + waterH * 0.42);
      ctx.lineTo(width - (width - rightStart) * 0.52 + px * 0.8, horizonY + waterH * 0.74);
      ctx.lineTo(width + 20, horizonY + waterH * 0.84);
      ctx.closePath();
      ctx.fill();

      // Frozen shoreline ice rim
      ctx.strokeStyle = 'rgba(216, 245, 255, 0.52)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(leftReach + px * 0.4, horizonY + 6);
      ctx.lineTo(leftReach * 0.78 + px * 0.6, horizonY + waterH * 0.38);
      ctx.lineTo(leftReach * 0.55 + px * 0.8, horizonY + waterH * 0.72);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rightStart + px * 0.4, horizonY + 8);
      ctx.lineTo(width - (width - rightStart) * 0.74 + px * 0.6, horizonY + waterH * 0.42);
      ctx.lineTo(width - (width - rightStart) * 0.52 + px * 0.8, horizonY + waterH * 0.74);
      ctx.stroke();

      // Towering blue glacier walls flanking the shoreline for glacier-heavy levels
      if (env.glacierWalls) {
        ctx.fillStyle = 'rgba(121, 207, 229, 0.28)';
        ctx.beginPath();
        ctx.moveTo(-10, horizonY + 4);
        ctx.lineTo(leftReach * 0.82 + px * 0.4, horizonY - 38);
        ctx.lineTo(leftReach + px * 0.4, horizonY + 6);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(width + 10, horizonY + 6);
        ctx.lineTo(width - (width - rightStart) * 0.78 + px * 0.4, horizonY - 42);
        ctx.lineTo(rightStart + px * 0.4, horizonY + 8);
        ctx.closePath();
        ctx.fill();
      }
    }

    drawIcePlatforms(ctx, width, height, horizonY, list, parallaxFactor) {
      const waterH = height - horizonY;
      const px = this.camera.getParallaxOffset(parallaxFactor);

      for (let i = 0; i < list.length; i += 1) {
        const floe = list[i];
        const cx = floe.xRatio * width + px;
        const bob = Math.sin(this.elapsed * floe.bobSpeed + floe.bobPhase) * floe.bobAmp;
        const cy = horizonY + floe.yOffsetRatio * waterH + bob;
        const verts = floe.vertices;

        ctx.save();
        ctx.translate(cx, cy);

        // Submerged shadow
        ctx.beginPath();
        for (let v = 0; v < verts.length; v += 1) {
          const vx = verts[v].x * 1.05;
          const vy = verts[v].y + floe.thickness + 4;
          if (v === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(4, 15, 26, 0.35)';
        ctx.fill();

        // Translucent glacier ice edge thickness
        ctx.beginPath();
        for (let v = 0; v < verts.length; v += 1) {
          const vx = verts[v].x;
          const vy = verts[v].y + floe.thickness;
          if (v === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fillStyle = '#4B9EB8';
        ctx.fill();

        // Crisp snow-covered top facet
        ctx.beginPath();
        for (let v = 0; v < verts.length; v += 1) {
          if (v === 0) ctx.moveTo(verts[v].x, verts[v].y);
          else ctx.lineTo(verts[v].x, verts[v].y);
        }
        ctx.closePath();
        const topGrad = ctx.createLinearGradient(0, -floe.radiusX * 0.3, 0, floe.radiusX * 0.3);
        topGrad.addColorStop(0, CONFIG.palette.iceWhite);
        topGrad.addColorStop(1, '#BCE8F4');
        ctx.fillStyle = topGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(234, 248, 252, 0.58)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Optional jagged iceberg spire rising from platform
        if (floe.hasSpire) {
          const sw = floe.radiusX * 0.45;
          const sh = floe.spireHeight;
          ctx.beginPath();
          ctx.moveTo(-sw, 0);
          ctx.lineTo(-sw * 0.1, -sh);
          ctx.lineTo(sw * 0.9, 0);
          ctx.closePath();
          ctx.fillStyle = '#DCF4FA';
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(-sw * 0.1, -sh);
          ctx.lineTo(sw * 0.9, 0);
          ctx.lineTo(sw * 0.1, 0);
          ctx.closePath();
          ctx.fillStyle = '#5CAEC7';
          ctx.fill();
        }

        ctx.restore();
      }
    }

    drawChannelFog(ctx, width, height, horizonY, env) {
      const baseAlpha = this.weather ? this.weather.current.fogOpacity : env.fogOpacity;
      if (baseAlpha <= 0.05) return;

      const fogShift = Math.sin(this.elapsed * 0.18) * 32;
      const fogGrad = ctx.createLinearGradient(0, horizonY - 12, 0, height * 0.85);
      fogGrad.addColorStop(0, env.fogColor.replace(', 1)', `, ${(baseAlpha * 0.48).toFixed(3)})`));
      fogGrad.addColorStop(0.45, env.fogColor.replace(', 1)', `, ${(baseAlpha * 0.18).toFixed(3)})`));
      fogGrad.addColorStop(1, 'rgba(7, 24, 39, 0)');

      ctx.fillStyle = fogGrad;
      ctx.fillRect(-40 + fogShift, horizonY - 12, width + 80, height * 0.85 - horizonY);

      if (this.weather) {
        this.weather.renderDriftingFogBands(ctx, width, height, horizonY, env);
      }
    }

    /* ========================================================================
       LAYER 3: FOREGROUND (Close Ice Floes, Snowfall, Storm Rain, Visibility Veil)
       ======================================================================== */

    renderForegroundLayer(ctx, width, height, horizonY, env, gameState, rigState) {
      this.drawIcePlatforms(ctx, width, height, horizonY, this.foregroundFloes, 1.08);
      this.drawSnow(ctx);
      if (env.rainEnabled && this.rainParticles.length) {
        this.drawRain(ctx);
      }

      if (env.visibilityDim > 0) {
        ctx.fillStyle = `rgba(3, 12, 22, ${env.visibilityDim.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      if (this.celebrationParticles.length > 0) {
        this.drawCelebrationParticles(ctx);
      }

      if (
        gameState === GAME_STATES.PLAYING &&
        this.rigRenderer &&
        rigState &&
        rigState.rigs &&
        rigState.rigs.length
      ) {
        const { mapPoint } = this.createWaterMapper(width, height, horizonY);
        const isTouchMode =
          Boolean(global.matchMedia && global.matchMedia('(pointer: coarse)').matches) ||
          width <= 900;
        this.rigRenderer.renderPrompts(
          ctx,
          rigState.rigs,
          mapPoint,
          this.camera.unitScale * this.camera.zoom,
          this.elapsed,
          isTouchMode
        );
      }
    }

    drawSnow(ctx) {
      if (!this.snowParticles.length) return;

      for (let i = 0; i < this.snowParticles.length; i += 1) {
        const p = this.snowParticles[i];
        ctx.fillStyle = `rgba(234, 248, 252, ${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawRain(ctx) {
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 228, 242, 0.24)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < this.rainParticles.length; i += 1) {
        const r = this.rainParticles[i];
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + 4, r.y + r.len);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  FjordHauler.CameraController = CameraController;
  FjordHauler.ArcticSceneRenderer = ArcticSceneRenderer;
})(window);
