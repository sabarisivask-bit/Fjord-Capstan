/**
 * Fjord Hauler - Core Game Engine, State Machine & Arctic Canvas Renderer
 * Manages finite game states, responsive Canvas lifecycle, procedural Web Audio,
 * and layered Arctic environment rendering (sky, mountains, water, ice floes, snow).
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG, GAME_STATES } = FjordHauler;

  /**
   * Deterministic pseudo-random helper for repeatable mountain silhouettes & floe shapes.
   * @param {number} seed
   * @returns {function(): number}
   */
  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  /**
   * Clamp a numeric value within [min, max].
   * @param {number} value
   * @param {number} min
   * @param {number} max
   * @returns {number}
   */
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Lightweight procedural audio manager using Web Audio API.
   * Initializes lazily on user interaction so browsers never emit autoplay errors.
   */
  class AudioManager {
    constructor(settings) {
      this.settings = { ...settings };
      this.ctx = null;
      this.masterGain = null;
      this.ambientGain = null;
      this.ambientStarted = false;
    }

    /**
     * Ensure AudioContext exists and is resumed after a user gesture.
     */
    unlock() {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        try {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.ambientGain = this.ctx.createGain();
          this.ambientGain.connect(this.masterGain);
          this.masterGain.connect(this.ctx.destination);
          this.syncVolumes();
        } catch (_err) {
          this.ctx = null;
          return;
        }
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.ambientStarted && this.settings.enabled) {
        this.startAmbientWind();
      }
    }

    /**
     * Build a gentle filtered noise bed evoking distant Arctic fjord wind.
     */
    startAmbientWind() {
      if (!this.ctx || !this.ambientGain || this.ambientStarted) return;

      try {
        const bufferSize = this.ctx.sampleRate * 3;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;

        for (let i = 0; i < bufferSize; i += 1) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 2.4;
        }

        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 340;
        filter.Q.value = 0.7;

        source.connect(filter);
        filter.connect(this.ambientGain);
        source.start(0);
        this.ambientStarted = true;
      } catch (_err) {
        // Ignore non-critical audio initialization failures.
      }
    }

    /**
     * Update gain nodes to reflect current settings.
     * @param {object} [nextSettings]
     */
    syncVolumes(nextSettings) {
      if (nextSettings) {
        this.settings = { ...this.settings, ...nextSettings };
      }
      if (!this.ctx || !this.masterGain || !this.ambientGain) return;

      const now = this.ctx.currentTime;
      const masterLevel = this.settings.enabled ? this.settings.masterVolume : 0;
      this.masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
      this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume * 0.28, now, 0.06);

      if (this.settings.enabled && !this.ambientStarted) {
        this.startAmbientWind();
      }
    }

    /**
     * Play a subtle maritime glass chime for button feedback.
     * @param {'click'|'locked'|'confirm'|'complete'} [type]
     */
    playUiCue(type = 'click') {
      if (!this.settings.enabled) return;
      this.unlock();
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const volume = clamp(this.settings.sfxVolume * 0.14, 0, 0.2);

        if (type === 'locked') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(190, now);
          osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
        } else if (type === 'confirm') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(760, now + 0.14);
        } else if (type === 'complete') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.08);
          osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.22);
        } else {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(640, now);
          osc.frequency.exponentialRampToValueAtTime(480, now + 0.07);
        }

        const duration = type === 'complete' ? 0.26 : 0.16;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + duration + 0.01);
      } catch (_err) {
        // Ignore transient Web Audio errors.
      }
    }
  }

  /**
   * Renders the animated Arctic fjord scene onto the HTML5 Canvas.
   */
  class ArcticSceneRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.elapsed = 0;
      this.snowDensity = 'full';

      this.stars = [];
      this.mountainLayers = [];
      this.iceFloes = [];
      this.snowParticles = [];

      this.initSceneEntities();
    }

    /**
     * Populate stars, mountain ridges, drifting ice floes, and snow particles.
     */
    initSceneEntities() {
      const rand = createSeededRandom(202601);

      this.stars = Array.from({ length: CONFIG.environment.starCount }, () => ({
        x: rand(),
        y: rand() * 0.42,
        radius: 0.7 + rand() * 1.3,
        alpha: 0.25 + rand() * 0.55,
        twinkleSpeed: 0.8 + rand() * 1.8,
        phase: rand() * Math.PI * 2,
      }));

      this.mountainLayers = [
        this.buildMountainLayer(11, 0.24, 0.07, 101),
        this.buildMountainLayer(9, 0.17, 0.055, 202),
        this.buildMountainLayer(7, 0.11, 0.04, 303),
      ];

      this.iceFloes = Array.from({ length: CONFIG.environment.iceFloeCount }, (_, index) => {
        const depth = index / (CONFIG.environment.iceFloeCount - 1);
        return this.createIceFloe(rand, depth, true);
      });

      this.rebuildSnowParticles();
    }

    /**
     * Build a reusable normalized mountain ridgeline.
     * @param {number} peakCount
     * @param {number} maxHeightRatio
     * @param {number} minHeightRatio
     * @param {number} seed
     * @returns {Array<{x: number, y: number}>}
     */
    buildMountainLayer(peakCount, maxHeightRatio, minHeightRatio, seed) {
      const rand = createSeededRandom(seed);
      const points = [];
      for (let i = 0; i <= peakCount; i += 1) {
        const x = i / peakCount;
        const edgeFade = i === 0 || i === peakCount ? 0.45 : 1;
        const valley = i % 2 === 0 ? 0.52 : 1;
        const heightRatio =
          (minHeightRatio + rand() * (maxHeightRatio - minHeightRatio)) * edgeFade * valley;
        points.push({ x, heightRatio });
      }
      return points;
    }

    /**
     * Create a polygonal drifting ice floe with depth-scaled dimensions.
     * @param {function(): number} rand
     * @param {number} depth - 0 (far horizon) to 1 (foreground)
     * @param {boolean} randomizeX
     */
    createIceFloe(rand, depth, randomizeX) {
      const vertexCount = 6 + Math.floor(rand() * 3);
      const baseRadiusX = 28 + depth * 64 + rand() * 18;
      const baseRadiusY = baseRadiusX * (0.28 + depth * 0.12);
      const vertices = [];

      for (let i = 0; i < vertexCount; i += 1) {
        const angle = (i / vertexCount) * Math.PI * 2;
        const wobble = 0.72 + rand() * 0.36;
        vertices.push({
          x: Math.cos(angle) * baseRadiusX * wobble,
          y: Math.sin(angle) * baseRadiusY * wobble,
        });
      }

      const direction = rand() > 0.4 ? 1 : -1;
      return {
        depth,
        xRatio: randomizeX ? rand() : direction > 0 ? -0.15 : 1.15,
        yOffsetRatio: 0.08 + depth * 0.74,
        speed: direction * (0.004 + depth * 0.011 + rand() * 0.004),
        bobSpeed: 0.8 + rand() * 0.7,
        bobPhase: rand() * Math.PI * 2,
        bobAmp: 1.5 + depth * 3.5,
        radiusX: baseRadiusX,
        thickness: 4 + depth * 7,
        vertices,
      };
    }

    /**
     * Create snow particles sized for viewport and configured density.
     */
    rebuildSnowParticles() {
      if (this.snowDensity === 'off') {
        this.snowParticles = [];
        return;
      }

      const isCompact = this.width < 720;
      const baseCount = isCompact
        ? CONFIG.environment.snowCountMobile
        : CONFIG.environment.snowCountDesktop;
      const count = this.snowDensity === 'light' ? Math.round(baseCount * 0.45) : baseCount;
      const rand = createSeededRandom(4409 + count);

      this.snowParticles = Array.from({ length: count }, () => ({
        x: rand() * this.width,
        y: rand() * this.height,
        radius: 0.9 + rand() * 2.1,
        speedY: 16 + rand() * 28,
        driftX: -12 + rand() * 18,
        swayAmp: 8 + rand() * 14,
        swaySpeed: 0.7 + rand() * 1.1,
        phase: rand() * Math.PI * 2,
        alpha: 0.22 + rand() * 0.55,
      }));
    }

    /**
     * Update snow density preference.
     * @param {'full'|'light'|'off'} density
     */
    setSnowDensity(density) {
      if (this.snowDensity !== density) {
        this.snowDensity = density;
        this.rebuildSnowParticles();
      }
    }

    /**
     * Resize the canvas cleanly to match container dimensions and DPR.
     * @param {number} width
     * @param {number} height
     */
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

      this.rebuildSnowParticles();
    }

    /**
     * Advance environmental animation state.
     * @param {number} dt - Delta time in seconds
     */
    update(dt) {
      this.elapsed += dt;

      for (let i = 0; i < this.iceFloes.length; i += 1) {
        const floe = this.iceFloes[i];
        floe.xRatio += floe.speed * dt;
        if (floe.speed > 0 && floe.xRatio > 1.18) {
          floe.xRatio = -0.18;
        } else if (floe.speed < 0 && floe.xRatio < -0.18) {
          floe.xRatio = 1.18;
        }
      }

      for (let i = 0; i < this.snowParticles.length; i += 1) {
        const p = this.snowParticles[i];
        p.y += p.speedY * dt;
        p.x += (p.driftX + Math.sin(this.elapsed * p.swaySpeed + p.phase) * p.swayAmp) * dt;

        if (p.y > this.height + 8) {
          p.y = -8;
          p.x = ((p.x % this.width) + this.width) % this.width;
        }
        if (p.x > this.width + 12) p.x = -12;
        if (p.x < -12) p.x = this.width + 12;
      }
    }

    /**
     * Render the full Arctic fjord scene.
     * @param {string} gameState
     */
    render(gameState) {
      const { ctx, width, height } = this;
      if (!ctx) return;

      const horizonY = Math.round(height * CONFIG.canvas.horizonRatio);

      this.drawSky(ctx, width, height, horizonY);
      this.drawStarsAndAurora(ctx, width, horizonY);
      this.drawMountains(ctx, width, horizonY);
      this.drawFjordWater(ctx, width, height, horizonY);
      this.drawHeadlands(ctx, width, height, horizonY);
      this.drawIceFloes(ctx, width, height, horizonY);

      if (
        gameState === GAME_STATES.READY ||
        gameState === GAME_STATES.PLAYING ||
        gameState === GAME_STATES.PAUSED
      ) {
        this.drawPreviewVessel(ctx, width, height, horizonY);
      }

      this.drawSnow(ctx);
    }

    drawSky(ctx, width, height, horizonY) {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
      skyGrad.addColorStop(0, '#040F1A');
      skyGrad.addColorStop(0.42, CONFIG.palette.deepNavy);
      skyGrad.addColorStop(0.78, '#103D58');
      skyGrad.addColorStop(1, '#3E8CA6');

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 14);

      // Soft horizon atmospheric glow
      const glow = ctx.createRadialGradient(
        width * 0.54,
        horizonY,
        10,
        width * 0.54,
        horizonY,
        width * 0.58
      );
      glow.addColorStop(0, 'rgba(234, 248, 252, 0.24)');
      glow.addColorStop(0.45, 'rgba(121, 207, 229, 0.14)');
      glow.addColorStop(1, 'rgba(7, 24, 39, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    drawStarsAndAurora(ctx, width, horizonY) {
      for (let i = 0; i < this.stars.length; i += 1) {
        const star = this.stars[i];
        const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * star.twinkleSpeed + star.phase);
        ctx.fillStyle = `rgba(234, 248, 252, ${(star.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * horizonY, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!CONFIG.environment.auroraEnabled) return;

      // Subtle northern light ribbon
      ctx.save();
      const ribbonGrad = ctx.createLinearGradient(0, horizonY * 0.14, 0, horizonY * 0.56);
      ribbonGrad.addColorStop(0, 'rgba(121, 207, 229, 0)');
      ribbonGrad.addColorStop(0.5, 'rgba(121, 207, 229, 0.08)');
      ribbonGrad.addColorStop(1, 'rgba(8, 126, 156, 0)');
      ctx.fillStyle = ribbonGrad;

      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.46);
      for (let x = 0; x <= width; x += 36) {
        const wave =
          Math.sin(x * 0.0045 + this.elapsed * 0.22) * 18 +
          Math.cos(x * 0.009 - this.elapsed * 0.15) * 10;
        ctx.lineTo(x, horizonY * 0.34 + wave);
      }
      ctx.lineTo(width, horizonY * 0.62);
      ctx.lineTo(0, horizonY * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawMountains(ctx, width, horizonY) {
      const layerStyles = [
        { fill: '#0F2F47', snow: 'rgba(121, 207, 229, 0.24)', scale: 1.0 },
        { fill: '#0A2438', snow: 'rgba(234, 248, 252, 0.26)', scale: 0.92 },
        { fill: '#081D2E', snow: 'rgba(121, 207, 229, 0.34)', scale: 0.85 },
      ];

      for (let l = 0; l < this.mountainLayers.length; l += 1) {
        const layer = this.mountainLayers[l];
        const style = layerStyles[l];
        const driftX = Math.sin(this.elapsed * 0.03 + l) * (3 + l * 2);

        // Mountain body
        ctx.beginPath();
        ctx.moveTo(-20, horizonY + 2);
        for (let i = 0; i < layer.length; i += 1) {
          const px = layer[i].x * width + driftX;
          const py = horizonY - layer[i].heightRatio * horizonY * 1.45;
          ctx.lineTo(px, py);
        }
        ctx.lineTo(width + 20, horizonY + 2);
        ctx.closePath();
        ctx.fillStyle = style.fill;
        ctx.fill();

        // Sunlit glacial ridge accent on right-facing slopes
        ctx.beginPath();
        for (let i = 0; i < layer.length - 1; i += 1) {
          const curr = layer[i];
          const next = layer[i + 1];
          const x1 = curr.x * width + driftX;
          const y1 = horizonY - curr.heightRatio * horizonY * 1.45;
          const x2 = next.x * width + driftX;
          const y2 = horizonY - next.heightRatio * horizonY * 1.45;

          if (y1 < y2) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.lineTo(x1 + (x2 - x1) * 0.32, y1 + (y2 - y1) * 0.56);
            ctx.closePath();
          }
        }
        ctx.fillStyle = style.snow;
        ctx.fill();
      }

      // Glacial horizon mist bank
      const mist = ctx.createLinearGradient(0, horizonY - 26, 0, horizonY + 20);
      mist.addColorStop(0, 'rgba(121, 207, 229, 0)');
      mist.addColorStop(0.55, 'rgba(234, 248, 252, 0.16)');
      mist.addColorStop(1, 'rgba(8, 126, 156, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 26, width, 46);
    }

    drawFjordWater(ctx, width, height, horizonY) {
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      waterGrad.addColorStop(0, '#0C5871');
      waterGrad.addColorStop(0.22, CONFIG.palette.oceanTeal);
      waterGrad.addColorStop(0.65, '#073149');
      waterGrad.addColorStop(1, '#04121E');

      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Center channel reflection shimmer
      const shimmer = ctx.createRadialGradient(
        width * 0.5,
        horizonY + 18,
        12,
        width * 0.5,
        horizonY + 40,
        width * 0.45
      );
      shimmer.addColorStop(0, 'rgba(234, 248, 252, 0.16)');
      shimmer.addColorStop(0.5, 'rgba(121, 207, 229, 0.08)');
      shimmer.addColorStop(1, 'rgba(7, 24, 39, 0)');
      ctx.fillStyle = shimmer;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Animated wave swell bands & light glints
      const waveCount = 16;
      const waterH = height - horizonY;

      for (let i = 0; i < waveCount; i += 1) {
        const t = i / (waveCount - 1);
        const yBase = horizonY + 8 + Math.pow(t, 1.45) * (waterH - 14);
        const amp = 1.2 + t * 3.2;
        const speed = 0.65 + t * 0.9;
        const alpha = 0.05 + (1 - Math.abs(t - 0.38)) * 0.09;

        ctx.strokeStyle = `rgba(121, 207, 229, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1 + t * 0.9;
        ctx.beginPath();

        for (let x = 0; x <= width; x += 28) {
          const y =
            yBase +
            Math.sin(x * (0.015 - t * 0.006) + this.elapsed * speed + i) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    drawHeadlands(ctx, width, height, horizonY) {
      // Subtle dark fjord rock cliffs framing the channel sides
      ctx.fillStyle = '#061523';

      ctx.beginPath();
      ctx.moveTo(0, horizonY - 14);
      ctx.lineTo(width * 0.14, horizonY + 6);
      ctx.lineTo(width * 0.08, horizonY + (height - horizonY) * 0.34);
      ctx.lineTo(0, horizonY + (height - horizonY) * 0.44);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(width, horizonY - 18);
      ctx.lineTo(width * 0.85, horizonY + 8);
      ctx.lineTo(width * 0.92, horizonY + (height - horizonY) * 0.38);
      ctx.lineTo(width, horizonY + (height - horizonY) * 0.48);
      ctx.closePath();
      ctx.fill();
    }

    drawIceFloes(ctx, width, height, horizonY) {
      const waterH = height - horizonY;

      for (let i = 0; i < this.iceFloes.length; i += 1) {
        const floe = this.iceFloes[i];
        const cx = floe.xRatio * width;
        const bob = Math.sin(this.elapsed * floe.bobSpeed + floe.bobPhase) * floe.bobAmp;
        const cy = horizonY + floe.yOffsetRatio * waterH + bob;
        const verts = floe.vertices;

        ctx.save();
        ctx.translate(cx, cy);

        // Submerged shadow
        ctx.beginPath();
        for (let v = 0; v < verts.length; v += 1) {
          const vx = verts[v].x * 1.04;
          const vy = verts[v].y + floe.thickness + 4;
          if (v === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(4, 15, 26, 0.34)';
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
        ctx.strokeStyle = 'rgba(234, 248, 252, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.restore();
      }
    }

    drawPreviewVessel(ctx, width, height, horizonY) {
      const cx = width * 0.5;
      const cy = horizonY + (height - horizonY) * 0.44;
      const bob = Math.sin(this.elapsed * 1.45) * 4;
      const roll = Math.sin(this.elapsed * 1.1) * 0.025;

      ctx.save();
      ctx.translate(cx, cy + bob);
      ctx.rotate(roll);

      // Gentle wake ripple under hull
      ctx.strokeStyle = 'rgba(121, 207, 229, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 14, 52 + Math.sin(this.elapsed * 2) * 4, 10, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Tug hull silhouette
      ctx.fillStyle = '#0B2438';
      ctx.strokeStyle = 'rgba(183, 202, 214, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.lineTo(34, 4);
      ctx.lineTo(48, -6);
      ctx.lineTo(36, 13);
      ctx.lineTo(-36, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wheelhouse cabin
      ctx.fillStyle = '#15425E';
      ctx.fillRect(-14, -14, 28, 18);
      ctx.fillStyle = 'rgba(121, 207, 229, 0.85)';
      ctx.fillRect(-9, -10, 18, 6);

      // Navigation mast light
      ctx.strokeStyle = '#B7CAD6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -28);
      ctx.stroke();

      const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 3.2);
      ctx.fillStyle = `rgba(234, 248, 252, ${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, -29, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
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
  }

  /**
   * Main Game Engine coordinating state transitions, persistence, audio, and Canvas loop.
   */
  class GameEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.state = GAME_STATES.MENU;
      this.listeners = {
        stateChange: new Set(),
        settingsChange: new Set(),
        hudUpdate: new Set(),
        progressChange: new Set(),
      };

      this.saveData = this.loadSaveData();
      this.selectedLevelIndex = this.getDefaultLevelIndex();
      this.navigationOrigin = GAME_STATES.MENU;
      this.lastCompletion = null;
      this.timerRemaining = this.getSelectedLevel().timeLimitSeconds;
      this.score = 0;

      this.audio = new AudioManager(this.saveData.settings);
      this.renderer = new ArcticSceneRenderer(canvas);
      this.renderer.setSnowDensity(this.saveData.settings.snowDensity);

      this.rafId = null;
      this.lastTimestamp = 0;
      this.resizeObserver = null;
    }

    /**
     * Load persisted settings & progression safely.
     */
    loadSaveData() {
      const validIds = new Set(CONFIG.levels.map((lvl) => lvl.id));
      const defaultUnlocked = CONFIG.levels
        .filter((lvl) => lvl.unlockedByDefault)
        .map((lvl) => lvl.id);
      if (!defaultUnlocked.length) defaultUnlocked.push(1);

      const defaults = {
        levelSelectUnlocked: true,
        unlockedLevelIds: [...defaultUnlocked],
        completedLevelIds: [],
        gameCompleted: false,
        bestScores: {},
        settings: {
          enabled: CONFIG.audio.enabledByDefault,
          masterVolume: CONFIG.audio.defaultMasterVolume,
          ambientVolume: CONFIG.audio.defaultAmbientVolume,
          sfxVolume: CONFIG.audio.defaultSfxVolume,
          snowDensity: this.prefersReducedMotion() ? 'light' : 'full',
        },
      };

      try {
        const raw = global.localStorage.getItem(CONFIG.game.storageKey);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);

        const unlockedSet = new Set(defaultUnlocked);
        if (Array.isArray(parsed.unlockedLevelIds)) {
          parsed.unlockedLevelIds.forEach((id) => {
            const num = Number(id);
            if (validIds.has(num)) unlockedSet.add(num);
          });
        }

        const completedSet = new Set();
        if (Array.isArray(parsed.completedLevelIds)) {
          parsed.completedLevelIds.forEach((id) => {
            const num = Number(id);
            if (validIds.has(num)) {
              completedSet.add(num);
              unlockedSet.add(num);
            }
          });
        }

        const finalLevelId = CONFIG.levels[CONFIG.levels.length - 1].id;
        const gameCompleted =
          Boolean(parsed.gameCompleted) || completedSet.has(finalLevelId);

        const bestScores = {};
        if (parsed.bestScores && typeof parsed.bestScores === 'object') {
          Object.entries(parsed.bestScores).forEach(([key, val]) => {
            const numId = Number(key);
            const scoreVal = Number(val);
            if (validIds.has(numId) && Number.isFinite(scoreVal) && scoreVal >= 0) {
              bestScores[numId] = Math.round(scoreVal);
            }
          });
        }

        return {
          levelSelectUnlocked: true,
          unlockedLevelIds: Array.from(unlockedSet).sort((a, b) => a - b),
          completedLevelIds: Array.from(completedSet).sort((a, b) => a - b),
          gameCompleted,
          bestScores,
          settings: {
            ...defaults.settings,
            ...(parsed.settings || {}),
          },
        };
      } catch (_err) {
        return defaults;
      }
    }

    persistSaveData() {
      try {
        global.localStorage.setItem(CONFIG.game.storageKey, JSON.stringify(this.saveData));
      } catch (_err) {
        // Storage may be unavailable in strict privacy contexts.
      }
    }

    prefersReducedMotion() {
      return Boolean(
        global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    }

    /**
     * Subscribe to engine events.
     * @param {'stateChange'|'settingsChange'|'hudUpdate'|'progressChange'} eventName
     * @param {Function} handler
     */
    on(eventName, handler) {
      if (this.listeners[eventName]) {
        this.listeners[eventName].add(handler);
      }
    }

    emit(eventName, payload) {
      const set = this.listeners[eventName];
      if (!set) return;
      set.forEach((fn) => fn(payload));
    }

    /**
     * Initialize canvas sizing and start the animation loop.
     */
    start() {
      this.handleResize();
      if ('ResizeObserver' in global && this.canvas.parentElement) {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(this.canvas.parentElement);
      } else {
        global.addEventListener('resize', () => this.handleResize());
      }

      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const dt = clamp(rawDt, 0, CONFIG.canvas.maxDeltaSeconds);

        this.update(dt);
        this.renderer.render(this.state);
        this.rafId = global.requestAnimationFrame(tick);
      };

      this.rafId = global.requestAnimationFrame(tick);
      this.emit('stateChange', { prev: null, next: this.state, level: this.getSelectedLevel() });
      this.emit('settingsChange', this.getSettings());
      this.emit('progressChange', this.getProgress());
    }

    handleResize() {
      const parent = this.canvas.parentElement;
      const width = parent ? parent.clientWidth : global.innerWidth;
      const height = parent ? parent.clientHeight : global.innerHeight;
      this.renderer.resize(width, height);
    }

    update(dt) {
      const envScale = this.state === GAME_STATES.PAUSED ? 0.25 : 1;
      this.renderer.update(dt * envScale);

      // Phase 01: HUD preview gently ticks timer only when PLAYING; full gameplay arrives in later phases.
      if (this.state === GAME_STATES.PLAYING) {
        this.timerRemaining = Math.max(0, this.timerRemaining - dt);
        this.emit('hudUpdate', this.getHudSnapshot());
      }
    }

    /**
     * Pick the first unlocked uncompleted level, or fallback to the latest unlocked level.
     * @returns {number}
     */
    getDefaultLevelIndex() {
      const nextUncompletedIdx = CONFIG.levels.findIndex(
        (lvl) => this.isLevelUnlocked(lvl.id) && !this.isLevelCompleted(lvl.id)
      );
      if (nextUncompletedIdx !== -1) return nextUncompletedIdx;

      for (let i = CONFIG.levels.length - 1; i >= 0; i -= 1) {
        if (this.isLevelUnlocked(CONFIG.levels[i].id)) return i;
      }
      return 0;
    }

    /**
     * Transition cleanly to a valid game state.
     * @param {string} nextState
     * @param {{ origin?: string }} [options]
     */
    setState(nextState, options = {}) {
      if (!Object.values(GAME_STATES).includes(nextState)) {
        return false;
      }

      if (nextState === GAME_STATES.READY || nextState === GAME_STATES.PLAYING) {
        const activeLevel = this.getSelectedLevel();
        if (!this.isLevelUnlocked(activeLevel.id)) {
          return false;
        }
      }

      const prev = this.state;

      if (nextState === GAME_STATES.READY) {
        if (
          options.origin === GAME_STATES.LEVEL_SELECT ||
          options.origin === GAME_STATES.MENU
        ) {
          this.navigationOrigin = options.origin;
        } else if (prev === GAME_STATES.LEVEL_SELECT || prev === GAME_STATES.MENU) {
          this.navigationOrigin = prev;
        }
        const level = this.getSelectedLevel();
        this.timerRemaining = level.timeLimitSeconds;
        this.score = 0;
      } else if (nextState === GAME_STATES.MENU) {
        this.navigationOrigin = GAME_STATES.MENU;
      }

      if (prev === nextState) return true;

      this.state = nextState;

      this.emit('stateChange', {
        prev,
        next: nextState,
        level: this.getSelectedLevel(),
        navigationOrigin: this.navigationOrigin,
        completion: this.lastCompletion,
      });
      this.emit('hudUpdate', this.getHudSnapshot());
      return true;
    }

    /**
     * Navigate cleanly back from sub-screens based on state & origin.
     * @returns {boolean}
     */
    navigateBack() {
      if (this.state === GAME_STATES.LEVEL_SELECT) {
        return this.setState(GAME_STATES.MENU);
      }
      if (this.state === GAME_STATES.READY) {
        const target =
          this.navigationOrigin === GAME_STATES.LEVEL_SELECT
            ? GAME_STATES.LEVEL_SELECT
            : GAME_STATES.MENU;
        return this.setState(target);
      }
      if (this.state === GAME_STATES.PAUSED) {
        return this.setState(GAME_STATES.PLAYING);
      }
      return false;
    }

    selectLevel(levelId) {
      const idx = CONFIG.levels.findIndex((lvl) => lvl.id === levelId);
      if (idx === -1) return false;
      if (!this.isLevelUnlocked(levelId)) return false;

      this.selectedLevelIndex = idx;
      this.timerRemaining = CONFIG.levels[idx].timeLimitSeconds;
      this.score = 0;
      return true;
    }

    /**
     * Select an unlocked level and enter its READY briefing screen.
     * Prevents launching locked levels.
     * @param {number} levelId
     * @param {string} [origin]
     * @returns {boolean}
     */
    launchLevel(levelId, origin = GAME_STATES.LEVEL_SELECT) {
      if (!this.selectLevel(levelId)) {
        return false;
      }
      return this.setState(GAME_STATES.READY, { origin });
    }

    /**
     * Record level completion, unlock the next level, and mark game completion on Level 5.
     * @param {number} [levelId]
     * @param {number} [achievedScore]
     * @returns {object|null}
     */
    completeLevel(levelId = this.getSelectedLevel().id, achievedScore) {
      const idx = CONFIG.levels.findIndex((lvl) => lvl.id === levelId);
      if (idx === -1) return null;
      if (!this.isLevelUnlocked(levelId)) return null;

      const completedLevel = CONFIG.levels[idx];
      const computedScore = Number.isFinite(achievedScore)
        ? Math.max(0, Math.round(achievedScore))
        : Math.round(
            completedLevel.targetScore +
              Math.max(0, this.timerRemaining) * 2
          );

      this.score = computedScore;

      if (!this.saveData.completedLevelIds.includes(levelId)) {
        this.saveData.completedLevelIds = [
          ...this.saveData.completedLevelIds,
          levelId,
        ].sort((a, b) => a - b);
      }

      const prevBest = this.saveData.bestScores[levelId] || 0;
      if (computedScore > prevBest) {
        this.saveData.bestScores[levelId] = computedScore;
      }

      const nextLevel = CONFIG.levels[idx + 1] || null;
      let newlyUnlockedLevel = null;
      if (nextLevel && !this.saveData.unlockedLevelIds.includes(nextLevel.id)) {
        this.saveData.unlockedLevelIds = [
          ...this.saveData.unlockedLevelIds,
          nextLevel.id,
        ].sort((a, b) => a - b);
        newlyUnlockedLevel = nextLevel;
      }

      const finalLevelId = CONFIG.levels[CONFIG.levels.length - 1].id;
      if (levelId === finalLevelId) {
        this.saveData.gameCompleted = true;
      }

      this.persistSaveData();
      this.emit('progressChange', this.getProgress());

      this.lastCompletion = {
        completedLevel,
        nextLevel,
        newlyUnlockedLevel,
        gameCompleted: this.saveData.gameCompleted,
        score: computedScore,
        timeRemaining: this.timerRemaining,
      };

      this.setState(GAME_STATES.LEVEL_COMPLETE);
      return this.lastCompletion;
    }

    completeCurrentLevel() {
      return this.completeLevel(this.getSelectedLevel().id);
    }

    resetProgress() {
      const defaultUnlocked = CONFIG.levels
        .filter((lvl) => lvl.unlockedByDefault)
        .map((lvl) => lvl.id);
      this.saveData.unlockedLevelIds = defaultUnlocked.length ? defaultUnlocked : [1];
      this.saveData.completedLevelIds = [];
      this.saveData.gameCompleted = false;
      this.saveData.bestScores = {};
      this.selectedLevelIndex = 0;
      this.lastCompletion = null;
      this.persistSaveData();
      this.emit('progressChange', this.getProgress());
    }

    getSelectedLevel() {
      return CONFIG.levels[this.selectedLevelIndex] || CONFIG.levels[0];
    }

    isLevelSelectUnlocked() {
      return Boolean(this.saveData.levelSelectUnlocked);
    }

    isLevelUnlocked(levelId) {
      return this.saveData.unlockedLevelIds.includes(levelId);
    }

    isLevelCompleted(levelId) {
      return this.saveData.completedLevelIds.includes(levelId);
    }

    isGameCompleted() {
      return Boolean(this.saveData.gameCompleted);
    }

    getProgress() {
      return {
        levelSelectUnlocked: this.saveData.levelSelectUnlocked,
        unlockedLevelIds: [...this.saveData.unlockedLevelIds],
        completedLevelIds: [...this.saveData.completedLevelIds],
        gameCompleted: Boolean(this.saveData.gameCompleted),
        totalLevels: CONFIG.levels.length,
        bestScores: { ...this.saveData.bestScores },
      };
    }

    getHudSnapshot() {
      return {
        level: this.getSelectedLevel(),
        timerRemaining: this.timerRemaining,
        score: this.score,
      };
    }

    getSettings() {
      return { ...this.saveData.settings };
    }

    updateSettings(partial) {
      this.saveData.settings = {
        ...this.saveData.settings,
        ...partial,
      };
      this.audio.syncVolumes(this.saveData.settings);
      this.renderer.setSnowDensity(this.saveData.settings.snowDensity);
      this.persistSaveData();
      this.emit('settingsChange', this.getSettings());
    }

    resetSettingsToDefaults() {
      this.updateSettings({
        enabled: CONFIG.audio.enabledByDefault,
        masterVolume: CONFIG.audio.defaultMasterVolume,
        ambientVolume: CONFIG.audio.defaultAmbientVolume,
        sfxVolume: CONFIG.audio.defaultSfxVolume,
        snowDensity: this.prefersReducedMotion() ? 'light' : 'full',
      });
    }

    toggleSound() {
      const nextEnabled = !this.saveData.settings.enabled;
      this.updateSettings({ enabled: nextEnabled });
      if (nextEnabled) {
        this.audio.playUiCue('confirm');
      }
      return nextEnabled;
    }
  }

  FjordHauler.AudioManager = AudioManager;
  FjordHauler.ArcticSceneRenderer = ArcticSceneRenderer;
  FjordHauler.GameEngine = GameEngine;
})(window);
