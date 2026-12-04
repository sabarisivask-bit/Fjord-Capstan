/**
 * Fjord Hauler - Dynamic Water Current System
 * Manages configurable fjord current zones with smooth spatial falloff,
 * temporal velocity smoothing, directional flow particles, strong-zone alerts,
 * and Canvas current vector/streamline rendering.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  const COMPASS_DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];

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

  function angleToCompass(angleRad) {
    const idx = Math.round(((angleRad % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 4)) % 8;
    return COMPASS_DIRS[idx];
  }

  /**
   * Elliptical water current zone with smooth Hermite edge blending.
   */
  class CurrentZone {
    constructor(spec, index, logicalWidth, logicalWaterHeight) {
      this.id = spec.id || `cur-${index + 1}`;
      this.name = spec.name || `Current Zone ${index + 1}`;
      this.nx = clamp(spec.nx, 0.12, 0.88);
      this.ny = clamp(spec.ny, 0.14, 0.88);
      this.nw = clamp(spec.nw || 0.3, 0.14, 0.7);
      this.nh = clamp(spec.nh || 0.22, 0.12, 0.6);

      this.x = this.nx * logicalWidth;
      this.y = this.ny * logicalWaterHeight;
      this.halfW = Math.max(48, (this.nw * logicalWidth) * 0.5);
      this.halfH = Math.max(36, (this.nh * logicalWaterHeight) * 0.5);

      const rawDx = Number.isFinite(spec.dirX) ? spec.dirX : 1;
      const rawDy = Number.isFinite(spec.dirY) ? spec.dirY : 0;
      const len = Math.hypot(rawDx, rawDy) || 1;
      this.dirX = rawDx / len;
      this.dirY = rawDy / len;
      this.angle = Math.atan2(this.dirY, this.dirX);

      this.strength = clamp(spec.strength || 0.25, 0.05, 1);
      this.strong = Boolean(spec.strong || this.strength >= CONFIG.currents.strongThreshold);
    }

    getWeightAt(px, py) {
      const dx = (px - this.x) / this.halfW;
      const dy = (py - this.y) / this.halfH;
      const dist = Math.hypot(dx, dy);
      if (dist >= 1) return 0;

      const t = clamp((1 - dist) / 0.45, 0, 1);
      return t * t * (3 - 2 * t);
    }
  }

  /**
   * Samples, smooths, and animates fjord water currents for physics and HUD telemetry.
   */
  class WaterCurrentManager {
    constructor() {
      this.logicalWidth = CONFIG.canvas.logicalWidth;
      this.logicalWaterHeight = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      this.currentLevel = CONFIG.levels[0];
      this.zones = [];
      this.flowParticles = [];

      this.activeForceX = 0;
      this.activeForceY = 0;
      this.activeStrength = 0;
      this.normalizedStrength = 0;
      this.activeAngle = 0;
      this.directionLabel = 'E';
      this.strengthLabel = 'Calm';
      this.inStrongZone = false;
      this.activeZoneName = '';
      this.strongWarningCooldown = 0;
    }

    loadLevel(level) {
      this.currentLevel = level || CONFIG.levels[0];
      const specs = Array.isArray(this.currentLevel.currentZones)
        ? this.currentLevel.currentZones
        : [];

      this.zones = specs.map(
        (spec, index) =>
          new CurrentZone(spec, index, this.logicalWidth, this.logicalWaterHeight)
      );

      const base = this.sampleFlowAt(
        this.logicalWidth * 0.5,
        this.logicalWaterHeight * 0.56,
        0,
        this.currentLevel
      );

      this.activeForceX = base.fx;
      this.activeForceY = base.fy;
      this.activeStrength = base.strength;
      this.normalizedStrength = base.normalizedStrength;
      this.activeAngle = Math.atan2(this.activeForceY, this.activeForceX);
      this.directionLabel = angleToCompass(this.activeAngle);
      this.strengthLabel = this.classifyStrength(this.normalizedStrength);
      this.inStrongZone = base.inStrongZone;
      this.activeZoneName = base.activeZone ? base.activeZone.name : '';
      this.strongWarningCooldown = 0;

      this.rebuildParticles();
    }

    rebuildParticles() {
      const count =
        global.innerWidth < 720
          ? CONFIG.currents.particleCountMobile
          : CONFIG.currents.particleCountDesktop;
      const rand = createSeededRandom(5510 + (this.currentLevel ? this.currentLevel.id : 1) * 73);

      this.flowParticles = Array.from({ length: count }, () => ({
        x: 60 + rand() * (this.logicalWidth - 120),
        y: 22 + rand() * (this.logicalWaterHeight - 44),
        len: 14 + rand() * 14,
        alpha: 0.18 + rand() * 0.24,
        speedFactor: 0.8 + rand() * 0.45,
        life: rand(),
      }));
    }

    classifyStrength(norm) {
      if (norm >= 0.72) return 'Gale';
      if (norm >= CONFIG.currents.strongThreshold) return 'Strong';
      if (norm >= 0.34) return 'Moderate';
      return 'Calm';
    }

    sampleFlowAt(px, py, elapsed, level) {
      const lvl = level || this.currentLevel || CONFIG.levels[0];
      const baseDir = lvl.baseCurrentDir || { x: 0.65, y: 0.76 };
      const bLen = Math.hypot(baseDir.x, baseDir.y) || 1;
      const baseScale = (lvl.currentStrength || 0.1) * CONFIG.currents.baseSpeedScale;

      const waveModX = Math.sin(elapsed * 0.48 + py * 0.014) * (baseScale * 0.18);
      const waveModY = Math.cos(elapsed * 0.38 + px * 0.008) * (baseScale * 0.1);

      let fx = (baseDir.x / bLen) * baseScale + waveModX;
      let fy = (baseDir.y / bLen) * baseScale + waveModY;

      let dominantZone = null;
      let dominantWeight = 0;
      let zoneFx = 0;
      let zoneFy = 0;
      let totalWeight = 0;

      for (let i = 0; i < this.zones.length; i += 1) {
        const zone = this.zones[i];
        const w = zone.getWeightAt(px, py);
        if (w <= 0.001) continue;

        const zSpeed = zone.strength * CONFIG.currents.maxZoneForce;
        zoneFx += zone.dirX * zSpeed * w;
        zoneFy += zone.dirY * zSpeed * w;
        totalWeight += w;

        if (w > dominantWeight) {
          dominantWeight = w;
          dominantZone = zone;
        }
      }

      if (totalWeight > 0) {
        const blend = Math.min(1, totalWeight);
        const normDiv = totalWeight > 1 ? totalWeight : 1;
        fx = lerp(fx, zoneFx / normDiv, blend);
        fy = lerp(fy, zoneFy / normDiv, blend);
      }

      const rawMag = Math.hypot(fx, fy);
      if (rawMag > CONFIG.currents.maxZoneForce) {
        const clampScale = CONFIG.currents.maxZoneForce / rawMag;
        fx *= clampScale;
        fy *= clampScale;
      }

      const strength = Math.hypot(fx, fy);
      const normalizedStrength = clamp(strength / CONFIG.currents.maxZoneForce, 0, 1);
      const inStrongZone = Boolean(
        (dominantZone && dominantZone.strong && dominantWeight >= 0.32) ||
          normalizedStrength >= CONFIG.currents.strongThreshold
      );

      return {
        fx,
        fy,
        strength,
        normalizedStrength,
        activeZone: dominantWeight >= 0.2 ? dominantZone : null,
        inStrongZone,
      };
    }

    /**
     * Smoothly update current forces at barge location & animate flow particles.
     * @returns {object|null} Event emitted when barge enters a strong-current zone
     */
    update(dt, elapsed, barge, level) {
      const lvl = level || this.currentLevel || CONFIG.levels[0];

      if (this.strongWarningCooldown > 0) {
        this.strongWarningCooldown = Math.max(0, this.strongWarningCooldown - dt);
      }

      const sampleX = barge ? barge.x : this.logicalWidth * 0.5;
      const sampleY = barge ? barge.y : this.logicalWaterHeight * 0.56;
      const target = this.sampleFlowAt(sampleX, sampleY, elapsed, lvl);

      const smooth = Math.min(1, dt * CONFIG.currents.transitionRate);
      this.activeForceX = lerp(this.activeForceX, target.fx, smooth);
      this.activeForceY = lerp(this.activeForceY, target.fy, smooth);
      this.activeStrength = Math.hypot(this.activeForceX, this.activeForceY);
      this.normalizedStrength = clamp(
        this.activeStrength / CONFIG.currents.maxZoneForce,
        0,
        1
      );

      if (this.activeStrength > 0.4) {
        this.activeAngle = Math.atan2(this.activeForceY, this.activeForceX);
        this.directionLabel = angleToCompass(this.activeAngle);
      }
      this.strengthLabel = this.classifyStrength(this.normalizedStrength);

      const wasStrong = this.inStrongZone;
      this.inStrongZone = target.inStrongZone;
      this.activeZoneName = target.activeZone ? target.activeZone.name : '';

      // Advance animated water-flow particles along their local current vectors
      for (let i = 0; i < this.flowParticles.length; i += 1) {
        const p = this.flowParticles[i];
        const local = this.sampleFlowAt(p.x, p.y, elapsed, lvl);
        const speedBoost = 1.6 + local.normalizedStrength * 1.3;
        p.x += local.fx * speedBoost * p.speedFactor * dt;
        p.y += local.fy * speedBoost * p.speedFactor * dt;
        p.life = (p.life + dt * 0.55) % 1;

        if (p.x > this.logicalWidth - 36) p.x = 44;
        else if (p.x < 36) p.x = this.logicalWidth - 44;
        if (p.y > this.logicalWaterHeight - 20) p.y = 24;
        else if (p.y < 18) p.y = this.logicalWaterHeight - 24;
      }

      if (!wasStrong && this.inStrongZone && this.strongWarningCooldown <= 0) {
        this.strongWarningCooldown = 4.0;
        return {
          type: 'strong_current_enter',
          zone: target.activeZone,
          zoneName: this.activeZoneName || 'Strong Current',
          directionLabel: this.directionLabel,
          strengthLabel: this.strengthLabel,
        };
      }

      return null;
    }

    getForceForBarge() {
      return {
        fx: this.activeForceX,
        fy: this.activeForceY,
        strength: this.activeStrength,
        normalizedStrength: this.normalizedStrength,
        torqueBias: CONFIG.currents.torqueBias,
      };
    }

    getSnapshot() {
      return {
        zones: this.zones,
        flowParticles: this.flowParticles,
        fx: this.activeForceX,
        fy: this.activeForceY,
        strength: Math.round(this.activeStrength),
        normalizedStrength: this.normalizedStrength,
        angleDeg: Math.round((this.activeAngle * 180) / Math.PI),
        directionLabel: this.directionLabel,
        strengthLabel: this.strengthLabel,
        inStrongZone: this.inStrongZone,
        activeZoneName: this.activeZoneName,
      };
    }
  }

  /**
   * Draws directional current zone ribbons, chevrons, strong-current cues,
   * and animated water-flow streaks over the fjord surface.
   */
  class CurrentRenderer {
    renderCurrents(ctx, currentState, mapPoint, unitScale, elapsed) {
      if (!currentState) return;
      const scale = clamp(unitScale, 0.56, 1.3);

      const zones = currentState.zones || [];
      for (let i = 0; i < zones.length; i += 1) {
        this.drawCurrentZone(ctx, zones[i], mapPoint, scale, elapsed);
      }

      const particles = currentState.flowParticles || [];
      this.drawFlowParticles(ctx, particles, currentState, mapPoint, scale);
    }

    drawCurrentZone(ctx, zone, mapPoint, scale, elapsed) {
      const center = mapPoint(zone.x, zone.y);
      const rightEdge = mapPoint(zone.x + zone.halfW, zone.y);
      const bottomEdge = mapPoint(zone.x, zone.y + zone.halfH);
      const rx = Math.max(24, Math.abs(rightEdge.x - center.x));
      const ry = Math.max(18, Math.abs(bottomEdge.y - center.y));

      ctx.save();
      ctx.translate(center.x, center.y);

      // Soft translucent current surface wash
      const grad = ctx.createRadialGradient(0, 0, Math.min(rx, ry) * 0.1, 0, 0, Math.max(rx, ry));
      if (zone.strong) {
        grad.addColorStop(0, 'rgba(94, 228, 207, 0.11)');
        grad.addColorStop(0.65, 'rgba(121, 207, 229, 0.06)');
        grad.addColorStop(1, 'rgba(121, 207, 229, 0)');
      } else {
        grad.addColorStop(0, 'rgba(121, 207, 229, 0.07)');
        grad.addColorStop(1, 'rgba(121, 207, 229, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dashed boundary ring on strong currents
      if (zone.strong) {
        const pulse = 0.24 + 0.1 * Math.sin(elapsed * 2.8);
        ctx.strokeStyle = `rgba(246, 174, 85, ${pulse.toFixed(3)})`;
        ctx.lineWidth = 1.4 * scale;
        ctx.setLineDash([8 * scale, 7 * scale]);
        ctx.lineDashOffset = -elapsed * 18;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.92, ry * 0.9, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Animated directional chevron streamlines drifting along zone vector
      ctx.rotate(zone.angle);
      const laneOffsets = [-0.42, 0, 0.42];
      const travelSpan = Math.min(rx, ry * 1.4) * 1.15;
      const speed = 22 + zone.strength * 34;

      for (let lane = 0; lane < laneOffsets.length; lane += 1) {
        const yLane = laneOffsets[lane] * ry * 0.56;
        for (let k = 0; k < 2; k += 1) {
          const phase = ((elapsed * speed) / Math.max(40, travelSpan) + k * 0.5 + lane * 0.21) % 1;
          const xPos = (phase - 0.5) * travelSpan;
          const alpha = Math.sin(phase * Math.PI) * (zone.strong ? 0.36 : 0.22);

          ctx.strokeStyle = zone.strong
            ? `rgba(139, 240, 223, ${alpha.toFixed(3)})`
            : `rgba(182, 234, 248, ${alpha.toFixed(3)})`;
          ctx.lineWidth = (zone.strong ? 1.8 : 1.3) * scale;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(xPos - 11 * scale, yLane);
          ctx.lineTo(xPos + 6 * scale, yLane);
          ctx.moveTo(xPos + 2 * scale, yLane - 4 * scale);
          ctx.lineTo(xPos + 7 * scale, yLane);
          ctx.lineTo(xPos + 2 * scale, yLane + 4 * scale);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    drawFlowParticles(ctx, particles, currentState, mapPoint, scale) {
      if (!particles.length) return;
      const angle = Math.atan2(currentState.fy, currentState.fx);

      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const pt = mapPoint(p.x, p.y);
        const fade = Math.sin(p.life * Math.PI);
        const alpha = p.alpha * fade;
        if (alpha <= 0.02) continue;

        const len = p.len * scale * (0.7 + currentState.normalizedStrength * 0.6);
        const dx = Math.cos(angle) * len;
        const dy = Math.sin(angle) * len;

        ctx.strokeStyle = currentState.inStrongZone
          ? `rgba(148, 242, 224, ${alpha.toFixed(3)})`
          : `rgba(186, 234, 248, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.25 * scale;
        ctx.beginPath();
        ctx.moveTo(pt.x - dx * 0.5, pt.y - dy * 0.5);
        ctx.lineTo(pt.x + dx * 0.5, pt.y + dy * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  FjordHauler.CurrentZone = CurrentZone;
  FjordHauler.WaterCurrentManager = WaterCurrentManager;
  FjordHauler.CurrentRenderer = CurrentRenderer;
})(window);
