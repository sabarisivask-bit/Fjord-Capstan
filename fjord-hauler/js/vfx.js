/**
 * Fjord Hauler - Pooled Particle & Visual Effects Manager
 * Uses fixed-capacity object pooling to render Arctic drifting ice flecks, water splashes,
 * chain connection sparks, hauling spray, checkpoint bursts, and celebration crystals cleanly
 * with zero per-frame garbage collection churn, mobile quality scaling, and reduced-motion support.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  class ParticlePool {
    constructor(capacity = 96) {
      this.capacity = capacity;
      this.slots = new Array(capacity);
      for (let i = 0; i < capacity; i += 1) {
        this.slots[i] = {
          active: false,
          kind: 'splash',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          size: 2,
          life: 0,
          maxLife: 1,
          color: '#EAF8FC',
          alpha: 0.7,
          gravity: 0,
          drag: 0.98,
          rotation: 0,
          spin: 0,
          phase: 0,
          isDiamond: false,
          isWorld: true,
          loopCelebration: false,
        };
      }
      this.activeCount = 0;
    }

    spawn(config) {
      for (let i = 0; i < this.capacity; i += 1) {
        const s = this.slots[i];
        if (!s.active) {
          s.active = true;
          s.kind = config.kind || 'splash';
          s.x = config.x || 0;
          s.y = config.y || 0;
          s.vx = config.vx || 0;
          s.vy = config.vy || 0;
          s.size = config.size || 2.2;
          s.life = 0;
          s.maxLife = Math.max(0.08, config.maxLife || 0.8);
          s.color = config.color || '#EAF8FC';
          s.alpha = config.alpha !== undefined ? config.alpha : 0.75;
          s.gravity = config.gravity || 0;
          s.drag = config.drag !== undefined ? config.drag : 0.98;
          s.rotation = config.rotation || 0;
          s.spin = config.spin || 0;
          s.phase = config.phase || 0;
          s.isDiamond = Boolean(config.isDiamond);
          s.isWorld = config.isWorld !== false;
          s.loopCelebration = Boolean(config.loopCelebration);
          this.activeCount += 1;
          return s;
        }
      }
      return null;
    }

    clearByFilter(predicate) {
      for (let i = 0; i < this.capacity; i += 1) {
        const s = this.slots[i];
        if (s.active && predicate(s)) {
          s.active = false;
        }
      }
      this.recount();
    }

    clearAll() {
      for (let i = 0; i < this.capacity; i += 1) {
        this.slots[i].active = false;
      }
      this.activeCount = 0;
    }

    recount() {
      let count = 0;
      for (let i = 0; i < this.capacity; i += 1) {
        if (this.slots[i].active) count += 1;
      }
      this.activeCount = count;
    }
  }

  class RipplePool {
    constructor(capacity = 18) {
      this.capacity = capacity;
      this.slots = new Array(capacity);
      for (let i = 0; i < capacity; i += 1) {
        this.slots[i] = {
          active: false,
          x: 0,
          y: 0,
          startRadius: 8,
          maxRadius: 42,
          life: 0,
          maxLife: 0.7,
          color: '#79CFE5',
          lineWidth: 2,
          isWorld: true,
        };
      }
    }

    spawn(config) {
      for (let i = 0; i < this.capacity; i += 1) {
        const r = this.slots[i];
        if (!r.active) {
          r.active = true;
          r.x = config.x || 0;
          r.y = config.y || 0;
          r.startRadius = config.startRadius || 8;
          r.maxRadius = config.maxRadius || 42;
          r.life = 0;
          r.maxLife = Math.max(0.15, config.maxLife || 0.7);
          r.color = config.color || '#79CFE5';
          r.lineWidth = config.lineWidth || 2;
          r.isWorld = config.isWorld !== false;
          return r;
        }
      }
      return null;
    }

    clearWorld() {
      for (let i = 0; i < this.capacity; i += 1) {
        if (this.slots[i].isWorld) {
          this.slots[i].active = false;
        }
      }
    }
  }

  class VfxManager {
    constructor() {
      this.pool = new ParticlePool(112);
      this.ripples = new RipplePool(18);
      this.compactMode = false;
      this.reducedMotion = false;
      this.celebrationTimer = 0;
      this.iceFleckTimer = 0;
      this.elapsed = 0;
      this.viewportWidth = 1280;
      this.viewportHeight = 720;
    }

    setQualityMode({ compact = false, reducedMotion = false, width = 1280, height = 720 } = {}) {
      this.compactMode = Boolean(compact);
      this.reducedMotion = Boolean(reducedMotion);
      if (width > 0) this.viewportWidth = width;
      if (height > 0) this.viewportHeight = height;
    }

    getDensityScale() {
      if (this.reducedMotion) return 0.25;
      return this.compactMode ? 0.55 : 1.0;
    }

    getCelebrationParticles() {
      const list = [];
      const slots = this.pool.slots;
      for (let i = 0; i < slots.length; i += 1) {
        if (slots[i].active && slots[i].kind === 'celebration') {
          list.push(slots[i]);
        }
      }
      return list;
    }

    emitWaterSplash(lx, ly, angle, speedRatio = 0.5) {
      if (this.reducedMotion) return;
      const count = Math.max(2, Math.round((3 + speedRatio * 4) * this.getDensityScale()));
      const bowX = lx + Math.cos(angle) * 26;
      const bowY = ly + Math.sin(angle) * 20;
      const perpX = -Math.sin(angle);
      const perpY = Math.cos(angle);

      for (let i = 0; i < count; i += 1) {
        const side = i % 2 === 0 ? 1 : -1;
        const spread = 0.5 + Math.random() * 0.7;
        this.pool.spawn({
          kind: 'splash',
          x: bowX + perpX * side * 6,
          y: bowY + perpY * side * 5,
          vx: perpX * side * (16 + speedRatio * 26) * spread - Math.cos(angle) * 14,
          vy: perpY * side * (12 + speedRatio * 18) * spread - 10,
          size: 1.7 + Math.random() * 1.9,
          maxLife: 0.42 + Math.random() * 0.28,
          color: i % 3 === 0 ? '#EAF8FC' : '#9CE2F5',
          alpha: 0.68,
          gravity: 38,
          drag: 0.94,
          isWorld: true,
        });
      }
    }

    emitChainAction(lx, ly, isConnect = true) {
      const color = isConnect ? '#79CFE5' : '#F6AE55';
      this.ripples.spawn({
        x: lx,
        y: ly,
        startRadius: 6,
        maxRadius: isConnect ? 44 : 32,
        maxLife: isConnect ? 0.65 : 0.48,
        color,
        lineWidth: 2.2,
        isWorld: true,
      });

      if (this.reducedMotion) return;
      const count = Math.max(3, Math.round((isConnect ? 8 : 5) * this.getDensityScale()));
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.35;
        const spd = (isConnect ? 26 : 18) + Math.random() * 24;
        this.pool.spawn({
          kind: 'chain_spark',
          x: lx,
          y: ly,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 1.8 + Math.random() * 1.6,
          maxLife: 0.42 + Math.random() * 0.24,
          color: i % 2 === 0 ? color : '#EAF8FC',
          alpha: 0.85,
          gravity: 14,
          drag: 0.91,
          isDiamond: true,
          isWorld: true,
        });
      }
    }

    emitHaulSpray(lx, ly, dirX, dirY) {
      if (this.reducedMotion) return;
      const count = this.compactMode ? 1 : 2;
      for (let i = 0; i < count; i += 1) {
        this.pool.spawn({
          kind: 'haul_spray',
          x: lx + (Math.random() - 0.5) * 10,
          y: ly + (Math.random() - 0.5) * 8,
          vx: dirX * (22 + Math.random() * 20) + (Math.random() - 0.5) * 12,
          vy: dirY * (22 + Math.random() * 20) - 6,
          size: 1.5 + Math.random() * 1.4,
          maxLife: 0.38 + Math.random() * 0.22,
          color: '#8BF0DF',
          alpha: 0.72,
          gravity: 16,
          drag: 0.93,
          isWorld: true,
        });
      }
    }

    emitCheckpointBurst(lx, ly, comboCount = 0) {
      this.ripples.spawn({
        x: lx,
        y: ly,
        startRadius: 14,
        maxRadius: 68,
        maxLife: 0.82,
        color: comboCount >= 2 ? '#FDE68A' : '#5EE4CF',
        lineWidth: 2.6,
        isWorld: true,
      });

      const count = Math.max(4, Math.round((12 + Math.min(6, comboCount)) * this.getDensityScale()));
      const palette = ['#5EE4CF', '#EAF8FC', '#FDE68A', '#79CFE5'];
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
        const spd = 22 + Math.random() * 34;
        this.pool.spawn({
          kind: 'checkpoint',
          x: lx,
          y: ly,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 14,
          size: 2.2 + Math.random() * 2.2,
          maxLife: 0.75 + Math.random() * 0.35,
          color: palette[i % palette.length],
          alpha: 0.9,
          gravity: -10,
          drag: 0.93,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 4,
          isDiamond: true,
          isWorld: true,
        });
      }
    }

    emitVictoryCelebration(width, height) {
      this.clearCelebration();
      this.celebrationTimer = 0;
      const w = width || this.viewportWidth || 1280;
      const h = height || this.viewportHeight || 720;
      const palette = ['#EAF8FC', '#79CFE5', '#BAE6FD', '#FDE68A', '#9AE6B4'];
      const count = Math.max(10, Math.round(40 * this.getDensityScale()));

      for (let i = 0; i < count; i += 1) {
        this.pool.spawn({
          kind: 'celebration',
          x: Math.random() * w,
          y: h * (0.42 + Math.random() * 0.62),
          vx: (Math.random() - 0.5) * 32,
          vy: -(36 + Math.random() * 64),
          size: 2.2 + Math.random() * 3.6,
          maxLife: 2.8 + Math.random() * 2.4,
          color: palette[i % palette.length],
          alpha: 0.8,
          gravity: 0,
          drag: 1,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 2.4,
          phase: Math.random() * Math.PI * 2,
          isDiamond: i % 3 !== 0,
          isWorld: false,
          loopCelebration: !this.reducedMotion,
        });
      }
    }

    clearCelebration() {
      this.celebrationTimer = 0;
      this.pool.clearByFilter((s) => s.kind === 'celebration');
    }

    clearWorldEffects() {
      this.pool.clearByFilter((s) => s.isWorld);
      this.ripples.clearWorld();
    }

    update(dt, gameState, env) {
      this.elapsed += dt;

      // Subtle ambient Arctic ice flecks drifting smoothly over fjord air
      if (!this.reducedMotion && env) {
        this.iceFleckTimer += dt;
        const spawnInterval = this.compactMode ? 0.36 : 0.2;
        if (this.iceFleckTimer >= spawnInterval) {
          this.iceFleckTimer = 0;
          const windX = (env.windSpeed || 12) * 0.9;
          this.pool.spawn({
            kind: 'ice_fleck',
            x: Math.random() * this.viewportWidth,
            y: this.viewportHeight * (0.42 + Math.random() * 0.52),
            vx: windX + (Math.random() - 0.3) * 14,
            vy: -4 - Math.random() * 10,
            size: 1.2 + Math.random() * 1.4,
            maxLife: 1.8 + Math.random() * 1.2,
            color: env.auroraAlpha > 0.2 ? '#BDE9F5' : '#EAF8FC',
            alpha: 0.42,
            gravity: 0,
            drag: 1,
            phase: Math.random() * Math.PI * 2,
            isDiamond: true,
            isWorld: false,
          });
        }
      }

      const slots = this.pool.slots;
      let celebrationRunning = false;
      for (let i = 0; i < slots.length; i += 1) {
        const p = slots[i];
        if (!p.active) continue;

        p.life += dt;
        if (p.kind === 'celebration') {
          celebrationRunning = true;
          p.x += (p.vx + Math.sin(this.elapsed * 2.1 + p.phase) * 14) * dt;
          p.y += p.vy * dt;
          p.rotation += p.spin * dt;
          if (p.life >= p.maxLife || p.y < -24) {
            if (p.loopCelebration && gameState === 'LEVEL_COMPLETE' && this.celebrationTimer < 7) {
              p.y = this.viewportHeight + 12 + Math.random() * 36;
              p.x = Math.random() * this.viewportWidth;
              p.life = 0;
            } else {
              p.active = false;
            }
          }
          continue;
        }

        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }

        const stepDrag = p.drag === 1 ? 1 : Math.pow(p.drag, dt * 60);
        p.vx *= stepDrag;
        p.vy = p.vy * stepDrag + p.gravity * dt;
        if (p.kind === 'ice_fleck') {
          p.y += Math.sin(this.elapsed * 2.2 + p.phase) * 8 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
      }

      if (celebrationRunning) {
        this.celebrationTimer += dt;
      }

      this.pool.recount();

      const ripples = this.ripples.slots;
      for (let i = 0; i < ripples.length; i += 1) {
        const r = ripples[i];
        if (!r.active) continue;
        r.life += dt;
        if (r.life >= r.maxLife) {
          r.active = false;
        }
      }
    }

    renderWorldEffects(ctx, mapPoint, unitScale = 1) {
      const scale = clamp(unitScale, 0.55, 1.35);

      ctx.save();
      const ripples = this.ripples.slots;
      for (let i = 0; i < ripples.length; i += 1) {
        const r = ripples[i];
        if (!r.active || !r.isWorld) continue;
        const prog = r.life / r.maxLife;
        const alpha = (1 - prog) * 0.78;
        if (alpha <= 0.01) continue;
        const pt = mapPoint(r.x, r.y);
        const radius = (r.startRadius + (r.maxRadius - r.startRadius) * prog) * scale;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1, r.lineWidth * (1 - prog * 0.45) * scale);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, radius * 1.15, radius * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const slots = this.pool.slots;
      for (let i = 0; i < slots.length; i += 1) {
        const p = slots[i];
        if (!p.active || !p.isWorld) continue;
        const pt = mapPoint(p.x, p.y);
        this.drawParticle(ctx, p, pt.x, pt.y, scale);
      }
      ctx.restore();
    }

    renderScreenEffects(ctx) {
      const slots = this.pool.slots;
      ctx.save();
      for (let i = 0; i < slots.length; i += 1) {
        const p = slots[i];
        if (!p.active || p.isWorld) continue;
        this.drawParticle(ctx, p, p.x, p.y, 1);
      }
      ctx.restore();
    }

    drawParticle(ctx, p, drawX, drawY, scale) {
      const progress = p.life / p.maxLife;
      const alphaFactor =
        progress < 0.16
          ? progress / 0.16
          : Math.max(0, 1 - (progress - 0.16) / 0.84);
      const alpha = p.alpha * alphaFactor;
      if (alpha <= 0.01) return;

      const s = p.size * scale;
      ctx.save();
      ctx.translate(drawX, drawY);
      if (p.rotation) ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.isDiamond) {
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.72, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.68, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  FjordHauler.ParticlePool = ParticlePool;
  FjordHauler.RipplePool = RipplePool;
  FjordHauler.VfxManager = VfxManager;
})(window);
