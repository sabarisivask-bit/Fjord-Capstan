/**
 * Fjord Hauler - Modular Iceberg Obstacle & Collision System
 * Provides reusable 2D Arctic icebergs with snow caps, blue ice shading,
 * floating fragments, bounded dynamic drift, multi-circle barge hull collision,
 * impact particle/shake effects, and obstacle proximity telemetry.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  const SIZE_PRESETS = {
    small: { radius: 22, height: 24, collisionScale: 0.88, fragmentCount: 2 },
    medium: { radius: 31, height: 34, collisionScale: 0.88, fragmentCount: 3 },
    large: { radius: 40, height: 46, collisionScale: 0.88, fragmentCount: 4 },
    spire: { radius: 28, height: 52, collisionScale: 0.86, fragmentCount: 3 },
  };

  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function computeChannelBoundsAtY(ny, env, logicalWidth, logicalWaterHeight, padPx = 56) {
    const narrow = (env && env.channelNarrowing) || 0.14;
    const yRatio = clamp(ny, 0, 1);

    const leftMarginPx =
      yRatio < 0.72
        ? logicalWidth * lerp(narrow, narrow * 0.55, yRatio / 0.72)
        : logicalWidth * lerp(narrow * 0.55, 0.04, (yRatio - 0.72) / 0.28);

    const rightMarginPx =
      yRatio < 0.74
        ? logicalWidth * lerp(narrow, narrow * 0.52, yRatio / 0.74)
        : logicalWidth * lerp(narrow * 0.52, 0.04, (yRatio - 0.74) / 0.26);

    return {
      minX: leftMarginPx + padPx,
      maxX: logicalWidth - rightMarginPx - padPx,
      minY: 42,
      maxY: logicalWaterHeight - 52,
    };
  }

  /**
   * Single 2D Arctic iceberg formation with optional bounded harmonic drift.
   */
  class IcebergObstacle {
    constructor(spec, index, logicalWidth, logicalWaterHeight, env) {
      this.id = spec.id || `ice-${index + 1}`;
      this.code = spec.code || `BERG-0${index + 1}`;
      this.size = SIZE_PRESETS[spec.size] ? spec.size : 'medium';
      const preset = SIZE_PRESETS[this.size];

      this.radius = spec.radius || preset.radius;
      this.height = preset.height;
      this.collisionRadius = this.radius * preset.collisionScale;
      this.variant = Number.isFinite(spec.variant) ? spec.variant : index;

      const ny = clamp(spec.ny, 0.15, 0.86);
      const bounds = computeChannelBoundsAtY(
        ny,
        env,
        logicalWidth,
        logicalWaterHeight,
        this.radius + 36
      );

      this.baseX = clamp(spec.nx * logicalWidth, bounds.minX, bounds.maxX);
      this.baseY = clamp(ny * logicalWaterHeight, bounds.minY, bounds.maxY);
      this.x = this.baseX;
      this.y = this.baseY;
      this.minSafeX = bounds.minX;
      this.maxSafeX = bounds.maxX;
      this.minSafeY = bounds.minY;
      this.maxSafeY = bounds.maxY;

      const driftSpec = spec.drift || null;
      this.drift = driftSpec
        ? {
            axis: driftSpec.axis || 'x',
            amplitudeX: driftSpec.amplitudeX || 0,
            amplitudeY: driftSpec.amplitudeY || 0,
            speed: driftSpec.speed || 0.5,
            phase: driftSpec.phase || 0,
          }
        : null;
      this.isMoving = Boolean(
        this.drift && (this.drift.amplitudeX > 0 || this.drift.amplitudeY > 0)
      );

      const rand = createSeededRandom(9200 + index * 211 + this.variant * 43);
      this.bobPhase = rand() * Math.PI * 2;
      this.bobSpeed = 0.75 + rand() * 0.45;
      this.bobOffset = 0;
      this.tiltAngle = 0;

      this.impactFlash = 0;
      this.impactRipple = 0;

      // Build deterministic crystalline silhouette & snow cap
      this.baseVertices = [];
      const vertexCount = 9;
      for (let i = 0; i < vertexCount; i += 1) {
        const a = (i / vertexCount) * Math.PI * 2;
        const radialScale = 0.82 + rand() * 0.28;
        this.baseVertices.push({
          x: Math.cos(a) * this.radius * radialScale,
          y: Math.sin(a) * this.radius * 0.66 * radialScale,
        });
      }

      this.ridgePoints = [
        { x: -this.radius * (0.48 + rand() * 0.15), y: -this.height * (0.38 + rand() * 0.12) },
        { x: -this.radius * (0.1 + rand() * 0.12), y: -this.height * (0.85 + rand() * 0.16) },
        { x: this.radius * (0.18 + rand() * 0.16), y: -this.height * (0.68 + rand() * 0.14) },
        { x: this.radius * (0.52 + rand() * 0.14), y: -this.height * (0.3 + rand() * 0.12) },
      ];

      this.fragments = Array.from({ length: preset.fragmentCount }, (_, fragIdx) => {
        const angle = (fragIdx / preset.fragmentCount) * Math.PI * 2 + rand() * 0.9;
        const dist = this.radius + 10 + rand() * 12;
        return {
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist * 0.68,
          rx: 4 + rand() * 5,
          ry: 2.5 + rand() * 3.2,
          rot: rand() * Math.PI,
          phase: rand() * Math.PI * 2,
        };
      });
    }

    update(dt, elapsed, waveAmplitude = 1, waveSpeed = 1) {
      if (this.isMoving && this.drift) {
        const offsetX =
          this.drift.axis === 'x' || this.drift.axis === 'both'
            ? Math.sin(elapsed * this.drift.speed + this.drift.phase) * this.drift.amplitudeX
            : 0;
        const offsetY =
          this.drift.axis === 'y' || this.drift.axis === 'both'
            ? Math.cos(elapsed * this.drift.speed * 0.9 + this.drift.phase) * this.drift.amplitudeY
            : 0;

        this.x = clamp(this.baseX + offsetX, this.minSafeX, this.maxSafeX);
        this.y = clamp(this.baseY + offsetY, this.minSafeY, this.maxSafeY);
      }

      const amp = 0.65 + waveAmplitude * 0.4;
      this.bobOffset =
        Math.sin(elapsed * this.bobSpeed * (0.7 + waveSpeed * 0.3) + this.bobPhase) * 2.8 * amp;
      this.tiltAngle = Math.sin(elapsed * 0.9 + this.bobPhase) * 0.03 * amp;

      if (this.impactFlash > 0) {
        this.impactFlash = Math.max(0, this.impactFlash - dt * 2.6);
      }
      if (this.impactRipple > 0) {
        this.impactRipple = Math.max(0, this.impactRipple - dt * 1.45);
      }
    }

    triggerImpact() {
      this.impactFlash = 1;
      this.impactRipple = 1;
    }
  }

  /**
   * Coordinates iceberg obstacles, dynamic drift, barge hull collisions,
   * solid rig base collisions, particles, screen shake, and proximity telemetry.
   */
  class ObstacleManager {
    constructor() {
      this.logicalWidth = CONFIG.canvas.logicalWidth;
      this.logicalWaterHeight = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      this.currentLevel = CONFIG.levels[0];
      this.icebergs = [];
      this.particles = [];

      this.impactCooldown = 0;
      this.warningBannerTimer = 0;
      this.shakeTimer = 0;
      this.shakeX = 0;
      this.shakeY = 0;

      this.nearestDistance = Infinity;
      this.nearestObstacle = null;
      this.proximityState = 'clear';
      this.lastCollision = null;
    }

    loadLevel(level) {
      this.currentLevel = level || CONFIG.levels[0];
      const env = this.currentLevel.environment || CONFIG.levels[0].environment;
      const specs = Array.isArray(this.currentLevel.icebergs) ? this.currentLevel.icebergs : [];

      this.icebergs = specs.map(
        (spec, index) =>
          new IcebergObstacle(spec, index, this.logicalWidth, this.logicalWaterHeight, env)
      );
      this.particles = [];
      this.impactCooldown = 0;
      this.warningBannerTimer = 0;
      this.shakeTimer = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.nearestDistance = Infinity;
      this.nearestObstacle = null;
      this.proximityState = 'clear';
      this.lastCollision = null;
    }

    getBargeHullCircles(barge) {
      const fx = Math.cos(barge.angle);
      const fy = Math.sin(barge.angle);
      return [
        { x: barge.x - fx * 24, y: barge.y - fy * 24, r: 20 },
        { x: barge.x, y: barge.y, r: 21 },
        { x: barge.x + fx * 28, y: barge.y + fy * 28, r: 18 },
      ];
    }

    spawnImpactParticles(x, y, nx, ny) {
      const count = 12;
      for (let i = 0; i < count; i += 1) {
        if (this.particles.length >= CONFIG.obstacles.maxParticles) {
          this.particles.shift();
        }
        const spread = ((i / count) - 0.5) * Math.PI * 1.1;
        const baseAngle = Math.atan2(ny, nx) + spread;
        const speed = 46 + (i % 4) * 24;
        this.particles.push({
          x,
          y,
          vx: Math.cos(baseAngle) * speed,
          vy: Math.sin(baseAngle) * speed - 14,
          radius: 2.4 + (i % 3) * 1.3,
          age: 0,
          maxAge: 0.45 + (i % 3) * 0.12,
          kind: i % 3 === 0 ? 'foam' : 'shard',
        });
      }
    }

    updateParticlesAndShake(dt) {
      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.25, dt);
        p.vy = p.vy * Math.pow(0.25, dt) + 28 * dt;
      }

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const ratio = this.shakeTimer / Math.max(0.01, CONFIG.obstacles.shakeDuration);
        const amp = CONFIG.obstacles.shakeAmplitude * ratio;
        this.shakeX = Math.sin(this.shakeTimer * 74) * amp;
        this.shakeY = Math.cos(this.shakeTimer * 58) * amp * 0.72;
      } else {
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }

    resolveCirclePairCollision(barge, solidX, solidY, solidRadius) {
      const hullCircles = this.getBargeHullCircles(barge);
      let deepestOverlap = 0;
      let bestNx = 0;
      let bestNy = 0;
      let contactX = barge.x;
      let contactY = barge.y;

      for (let i = 0; i < hullCircles.length; i += 1) {
        const c = hullCircles[i];
        const dx = c.x - solidX;
        const dy = c.y - solidY;
        const dist = Math.hypot(dx, dy);
        const minDist = c.r + solidRadius;

        if (dist < minDist) {
          const overlap = minDist - dist;
          if (overlap > deepestOverlap) {
            deepestOverlap = overlap;
            if (dist > 0.001) {
              bestNx = dx / dist;
              bestNy = dy / dist;
            } else {
              bestNx = Math.cos(barge.angle + Math.PI);
              bestNy = Math.sin(barge.angle + Math.PI);
            }
            contactX = solidX + bestNx * solidRadius;
            contactY = solidY + bestNy * solidRadius;
          }
        }
      }

      if (deepestOverlap > 0) {
        barge.x += bestNx * (deepestOverlap + 0.5);
        barge.y += bestNy * (deepestOverlap + 0.5);

        const vn = barge.vx * bestNx + barge.vy * bestNy;
        if (vn < 0) {
          // Remove inward velocity component and apply gentle controlled deflection
          barge.vx -= bestNx * vn * 1.18;
          barge.vy -= bestNy * vn * 1.18;
        }

        return {
          collided: true,
          overlap: deepestOverlap,
          nx: bestNx,
          ny: bestNy,
          contactX,
          contactY,
          inwardSpeed: Math.max(0, -vn),
        };
      }

      return { collided: false };
    }

    /**
     * Update obstacles, resolve solid collisions against barge hull, and emit collision event if triggered.
     * @returns {object|null}
     */
    update(dt, elapsed, barge, rigManager, level) {
      const activeLevel = level || this.currentLevel || CONFIG.levels[0];
      const env = activeLevel.environment || CONFIG.levels[0].environment;

      for (let i = 0; i < this.icebergs.length; i += 1) {
        this.icebergs[i].update(dt, elapsed, env.waveAmplitude, env.waveSpeed);
      }

      this.updateParticlesAndShake(dt);

      if (this.impactCooldown > 0) {
        this.impactCooldown = Math.max(0, this.impactCooldown - dt);
      }
      if (this.warningBannerTimer > 0) {
        this.warningBannerTimer = Math.max(0, this.warningBannerTimer - dt);
      }

      if (!barge) {
        this.nearestDistance = Infinity;
        this.nearestObstacle = null;
        this.proximityState = 'clear';
        return null;
      }

      let triggeredEvent = null;

      // 1. Solid collision against capstan rig platforms (non-damaging obstruction)
      if (rigManager && Array.isArray(rigManager.rigs)) {
        const rigRadius = CONFIG.obstacles.rigSolidRadius;
        for (let i = 0; i < rigManager.rigs.length; i += 1) {
          const rig = rigManager.rigs[i];
          this.resolveCirclePairCollision(barge, rig.x, rig.y, rigRadius);
        }
      }

      // 2. Solid collision against icebergs + proximity calculation
      let minClearance = Infinity;
      let closestBerg = null;
      const hullCircles = this.getBargeHullCircles(barge);

      for (let i = 0; i < this.icebergs.length; i += 1) {
        const berg = this.icebergs[i];
        const hit = this.resolveCirclePairCollision(barge, berg.x, berg.y, berg.collisionRadius);

        if (hit.collided) {
          // Controlled speed reduction without locking player controls
          const retain = CONFIG.obstacles.speedRetentionOnHit;
          barge.vx *= retain;
          barge.vy *= retain;
          barge.vx += hit.nx * CONFIG.obstacles.bounceSpeed;
          barge.vy += hit.ny * CONFIG.obstacles.bounceSpeed;

          if (this.impactCooldown <= 0 && !triggeredEvent) {
            this.impactCooldown = CONFIG.obstacles.impactCooldownSeconds;
            this.warningBannerTimer = 1.9;
            this.shakeTimer = CONFIG.obstacles.shakeDuration;
            berg.triggerImpact();
            this.spawnImpactParticles(hit.contactX, hit.contactY, hit.nx, hit.ny);

            triggeredEvent = {
              type: 'iceberg_collision',
              obstacle: berg,
              impactSpeed: Math.round(hit.inwardSpeed),
              scorePenalty: CONFIG.obstacles.scorePenalty,
              comboPenaltyStep: CONFIG.obstacles.comboPenaltyStep,
            };
            this.lastCollision = triggeredEvent;
          }
        }

        // Compute nearest edge-to-edge clearance after separation
        for (let h = 0; h < hullCircles.length; h += 1) {
          const c = hullCircles[h];
          const edgeDist =
            Math.hypot(c.x - berg.x, c.y - berg.y) - (c.r + berg.collisionRadius);
          if (edgeDist < minClearance) {
            minClearance = edgeDist;
            closestBerg = berg;
          }
        }
      }

      // Keep barge strictly inside playable fjord boundaries after collision pushout
      if (typeof barge.constrainToChannel === 'function') {
        barge.constrainToChannel(env);
      }

      barge.speed = Math.hypot(barge.vx, barge.vy);
      barge.forwardSpeed =
        barge.vx * Math.cos(barge.angle) + barge.vy * Math.sin(barge.angle);

      this.nearestDistance = Math.max(0, Math.round(minClearance));
      this.nearestObstacle = closestBerg;

      if (minClearance <= CONFIG.obstacles.dangerWarningDistance) {
        this.proximityState = 'danger';
      } else if (minClearance <= CONFIG.obstacles.nearWarningDistance) {
        this.proximityState = 'near';
      } else {
        this.proximityState = 'clear';
      }

      return triggeredEvent;
    }

    getSnapshot() {
      return {
        icebergs: this.icebergs,
        particles: this.particles,
        nearestDistance: Number.isFinite(this.nearestDistance) ? this.nearestDistance : null,
        nearestObstacle: this.nearestObstacle,
        proximityState: this.proximityState,
        warningActive: this.warningBannerTimer > 0,
        lastCollision: this.lastCollision,
        shakeX: this.shakeX,
        shakeY: this.shakeY,
      };
    }
  }

  /**
   * Renders Arctic icebergs, water reflections, snow caps, floating chips,
   * proximity cues, and impact particles onto the fjord canvas.
   */
  class ObstacleRenderer {
    renderObstacles(ctx, obstacleState, mapPoint, unitScale, elapsed) {
      if (!obstacleState) return;
      const scale = clamp(unitScale, 0.56, 1.3);
      const icebergs = obstacleState.icebergs || [];

      for (let i = 0; i < icebergs.length; i += 1) {
        this.drawIceberg(
          ctx,
          icebergs[i],
          mapPoint,
          scale,
          elapsed,
          obstacleState.nearestObstacle &&
            obstacleState.nearestObstacle.id === icebergs[i].id &&
            obstacleState.proximityState !== 'clear'
            ? obstacleState.proximityState
            : null
        );
      }

      this.drawParticles(ctx, obstacleState.particles || [], mapPoint, scale);
    }

    drawIceberg(ctx, berg, mapPoint, unitScale, elapsed, proximityTone) {
      const pt = mapPoint(berg.x, berg.y);
      const scale = unitScale;

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // 1. Subtle proximity alert halo when barge approaches dangerously close
      if (proximityTone) {
        const ringAlpha =
          proximityTone === 'danger'
            ? 0.42 + 0.16 * Math.sin(elapsed * 8)
            : 0.22 + 0.08 * Math.sin(elapsed * 4.5);
        ctx.strokeStyle =
          proximityTone === 'danger'
            ? `rgba(255, 118, 118, ${ringAlpha.toFixed(3)})`
            : `rgba(246, 174, 85, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = (proximityTone === 'danger' ? 2.2 : 1.5) * scale;
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          (berg.collisionRadius + 10) * scale,
          (berg.collisionRadius * 0.72 + 7) * scale,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }

      // 2. Impact water shockwave ring
      if (berg.impactRipple > 0) {
        const progress = 1 - berg.impactRipple;
        const rx = (berg.radius + progress * 34) * scale;
        const ry = (berg.radius * 0.68 + progress * 22) * scale;
        ctx.strokeStyle = `rgba(218, 248, 255, ${(berg.impactRipple * 0.65).toFixed(3)})`;
        ctx.lineWidth = 2.2 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. Surrounding floating small ice fragments
      for (let f = 0; f < berg.fragments.length; f += 1) {
        const frag = berg.fragments[f];
        const bob = Math.sin(elapsed * 1.9 + frag.phase) * 1.4 * scale;
        ctx.save();
        ctx.translate(frag.dx * scale, frag.dy * scale + bob);
        ctx.rotate(frag.rot);
        ctx.fillStyle = 'rgba(206, 240, 250, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 0, frag.rx * scale, frag.ry * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(244, 252, 255, 0.78)';
        ctx.beginPath();
        ctx.ellipse(-frag.rx * 0.16 * scale, -frag.ry * 0.25 * scale, frag.rx * 0.55 * scale, frag.ry * 0.45 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Water reflection directly beneath iceberg
      ctx.save();
      ctx.translate(0, 8 * scale - berg.bobOffset * 0.3);
      ctx.fillStyle = 'rgba(4, 20, 34, 0.36)';
      ctx.beginPath();
      for (let i = 0; i < berg.baseVertices.length; i += 1) {
        const v = berg.baseVertices[i];
        if (i === 0) ctx.moveTo(v.x * scale, v.y * scale * 1.15);
        else ctx.lineTo(v.x * scale, v.y * scale * 1.15);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 5. Floating iceberg body
      ctx.translate(0, berg.bobOffset * scale);
      ctx.rotate(berg.tiltAngle);

      // Submerged cyan ice shelf rim
      ctx.fillStyle = 'rgba(84, 178, 204, 0.36)';
      ctx.beginPath();
      for (let i = 0; i < berg.baseVertices.length; i += 1) {
        const v = berg.baseVertices[i];
        if (i === 0) ctx.moveTo(v.x * 1.07 * scale, v.y * 1.07 * scale);
        else ctx.lineTo(v.x * 1.07 * scale, v.y * 1.07 * scale);
      }
      ctx.closePath();
      ctx.fill();

      // Waterline base slab
      const baseGrad = ctx.createLinearGradient(0, -berg.radius * 0.6 * scale, 0, berg.radius * 0.6 * scale);
      baseGrad.addColorStop(0, '#B9E7F4');
      baseGrad.addColorStop(1, '#4C9AB5');
      ctx.fillStyle = baseGrad;
      ctx.beginPath();
      for (let i = 0; i < berg.baseVertices.length; i += 1) {
        const v = berg.baseVertices[i];
        if (i === 0) ctx.moveTo(v.x * scale, v.y * scale);
        else ctx.lineTo(v.x * scale, v.y * scale);
      }
      ctx.closePath();
      ctx.fill();

      // Faceted upper ice peak (lit left facet & cool shadowed right facet)
      const [r0, r1, r2, r3] = berg.ridgePoints;
      const leftBase = { x: -berg.radius * 0.82 * scale, y: 2 * scale };
      const rightBase = { x: berg.radius * 0.84 * scale, y: 3 * scale };
      const midFront = { x: berg.radius * 0.06 * scale, y: berg.radius * 0.35 * scale };

      // Lit blue-white main glacial face
      const litGrad = ctx.createLinearGradient(leftBase.x, r1.y * scale, midFront.x, midFront.y);
      litGrad.addColorStop(0, '#F0FAFD');
      litGrad.addColorStop(0.55, '#BCE8F5');
      litGrad.addColorStop(1, '#6DB8D1');
      ctx.fillStyle = litGrad;
      ctx.beginPath();
      ctx.moveTo(leftBase.x, leftBase.y);
      ctx.lineTo(r0.x * scale, r0.y * scale);
      ctx.lineTo(r1.x * scale, r1.y * scale);
      ctx.lineTo(r2.x * scale, r2.y * scale);
      ctx.lineTo(midFront.x, midFront.y);
      ctx.closePath();
      ctx.fill();

      // Shadowed teal-blue east facet
      const shadeGrad = ctx.createLinearGradient(midFront.x, r1.y * scale, rightBase.x, rightBase.y);
      shadeGrad.addColorStop(0, '#59A6C2');
      shadeGrad.addColorStop(1, '#225973');
      ctx.fillStyle = shadeGrad;
      ctx.beginPath();
      ctx.moveTo(r1.x * scale, r1.y * scale);
      ctx.lineTo(r2.x * scale, r2.y * scale);
      ctx.lineTo(r3.x * scale, r3.y * scale);
      ctx.lineTo(rightBase.x, rightBase.y);
      ctx.lineTo(midFront.x, midFront.y);
      ctx.closePath();
      ctx.fill();

      // Snow-covered upper crest
      ctx.fillStyle = 'rgba(246, 253, 255, 0.92)';
      ctx.beginPath();
      ctx.moveTo(r0.x * scale, r0.y * scale);
      ctx.lineTo(r1.x * scale, r1.y * scale);
      ctx.lineTo(r2.x * scale, r2.y * scale);
      ctx.lineTo(r2.x * 0.52 * scale, r2.y * 0.56 * scale);
      ctx.lineTo(r1.x * 0.45 * scale, r1.y * 0.62 * scale);
      ctx.lineTo(r0.x * 0.62 * scale, r0.y * 0.55 * scale);
      ctx.closePath();
      ctx.fill();

      // Crisp crystal ridge edge highlight
      ctx.strokeStyle = 'rgba(240, 251, 255, 0.68)';
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.moveTo(r0.x * scale, r0.y * scale);
      ctx.lineTo(r1.x * scale, r1.y * scale);
      ctx.lineTo(r2.x * scale, r2.y * scale);
      ctx.stroke();

      // Brief gentle flash on impact (non-intrusive highlight)
      if (berg.impactFlash > 0) {
        ctx.fillStyle = `rgba(255, 240, 224, ${(berg.impactFlash * 0.38).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, -berg.height * 0.25 * scale, berg.radius * 0.85 * scale, berg.radius * 0.62 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    drawParticles(ctx, particles, mapPoint, unitScale) {
      if (!particles.length) return;
      ctx.save();
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const alpha = clamp(1 - p.age / p.maxAge, 0, 1) * 0.82;
        if (alpha <= 0.02) continue;

        const pt = mapPoint(p.x, p.y);
        ctx.fillStyle =
          p.kind === 'foam'
            ? `rgba(234, 248, 252, ${alpha.toFixed(3)})`
            : `rgba(148, 224, 246, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, p.radius * unitScale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  FjordHauler.IcebergObstacle = IcebergObstacle;
  FjordHauler.ObstacleManager = ObstacleManager;
  FjordHauler.ObstacleRenderer = ObstacleRenderer;
})(window);
