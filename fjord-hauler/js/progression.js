/**
 * Fjord Hauler - Checkpoints, Combo System & Hauling Scoring
 * Manages ordered fjord hauling checkpoints, consecutive combo multipliers,
 * safe-tension & efficiency scoring, time bonuses, and Canvas route rendering.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  class HaulCheckpoint {
    constructor(spec, index, logicalWidth, logicalWaterHeight, env) {
      this.id = spec.id || `cp-${index + 1}`;
      this.code = spec.code || `CP-0${index + 1}`;
      this.name = spec.name || `Checkpoint ${index + 1}`;
      this.index = index;
      this.radius = spec.radius || 54;

      const narrow = (env && env.channelNarrowing) || 0.14;
      const ny = clamp(spec.ny, 0.16, 0.85);
      const leftMargin =
        ny < 0.72
          ? lerp(narrow, narrow * 0.55, ny / 0.72)
          : lerp(narrow * 0.55, 0.06, (ny - 0.72) / 0.28);
      const rightMargin =
        ny < 0.74
          ? lerp(narrow, narrow * 0.52, ny / 0.74)
          : lerp(narrow * 0.52, 0.06, (ny - 0.74) / 0.26);

      const nx = clamp(spec.nx, leftMargin + 0.06, 1 - rightMargin - 0.06);

      this.nx = nx;
      this.ny = ny;
      this.x = nx * logicalWidth;
      this.y = ny * logicalWaterHeight;

      this.completed = false;
      this.active = index === 0;
      this.completionPulse = 0;
    }
  }

  /**
   * Coordinates ordered checkpoint completion, combo multipliers,
   * scoring bonuses, and time bonus rewards.
   */
  class HaulProgressionManager {
    constructor() {
      this.logicalWidth = CONFIG.canvas.logicalWidth;
      this.logicalWaterHeight = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      this.currentLevel = CONFIG.levels[0];
      this.checkpoints = [];
      this.activeIndex = 0;
      this.completedCount = 0;
      this.allCompleted = false;

      this.score = 0;
      this.comboCount = 0;
      this.maxComboReached = 0;
      this.comboMultiplier = 1;

      this.recentHaulTimer = 0;
      this.hasStartedHaulThisSegment = false;
      this.segmentElapsed = 0;
      this.segmentPeakTension = 0;
      this.streakIdleTimer = 0;
      this.unsafeCooldown = false;
      this.finalizedScoreApplied = false;
    }

    loadLevel(level) {
      this.currentLevel = level || CONFIG.levels[0];
      const env = this.currentLevel.environment || CONFIG.levels[0].environment;
      const specs = Array.isArray(this.currentLevel.checkpoints)
        ? this.currentLevel.checkpoints
        : [];

      this.checkpoints = specs.map(
        (spec, index) =>
          new HaulCheckpoint(spec, index, this.logicalWidth, this.logicalWaterHeight, env)
      );
      this.activeIndex = 0;
      this.completedCount = 0;
      this.allCompleted = false;

      this.score = 0;
      this.comboCount = 0;
      this.maxComboReached = 0;
      this.comboMultiplier = 1;

      this.recentHaulTimer = 0;
      this.hasStartedHaulThisSegment = false;
      this.segmentElapsed = 0;
      this.segmentPeakTension = 0;
      this.streakIdleTimer = 0;
      this.unsafeCooldown = false;
      this.finalizedScoreApplied = false;
    }

    computeMultiplier(combo) {
      if (combo <= 0) return 1;
      const raw = 1 + combo * CONFIG.combo.stepMultiplier;
      return Math.min(CONFIG.combo.maxMultiplier, Math.round(raw * 100) / 100);
    }

    resetCombo(reason = 'Combo streak broken.') {
      const hadCombo = this.comboCount > 0;
      this.comboCount = 0;
      this.comboMultiplier = 1;
      this.streakIdleTimer = 0;
      this.hasStartedHaulThisSegment = false;

      if (!hadCombo) return null;
      return {
        type: 'combo_reset',
        reason,
        comboCount: 0,
        comboMultiplier: 1,
      };
    }

    /**
     * Notify progression when player disconnects a chain mid-sequence.
     */
    onChainDisconnected() {
      if (this.hasStartedHaulThisSegment) {
        this.hasStartedHaulThisSegment = false;
        this.recentHaulTimer = 0;
        return this.resetCombo('Chain disconnected mid-haul — combo reset.');
      }
      return null;
    }

    /**
     * Deduct obstacle collision penalty and reduce combo progress safely.
     * @param {number} [penaltyPoints]
     * @param {number} [comboStep]
     */
    applyObstaclePenalty(
      penaltyPoints = CONFIG.obstacles.scorePenalty,
      comboStep = CONFIG.obstacles.comboPenaltyStep
    ) {
      const prevScore = this.score;
      const actualPenalty = Math.min(prevScore, Math.max(0, Math.round(penaltyPoints)));
      this.score = Math.max(0, prevScore - actualPenalty);

      const prevCombo = this.comboCount;
      if (prevCombo > 0 && comboStep > 0) {
        this.comboCount = Math.max(0, prevCombo - comboStep);
        this.comboMultiplier = this.computeMultiplier(this.comboCount);
        this.streakIdleTimer = 0;
        if (this.comboCount === 0) {
          this.hasStartedHaulThisSegment = false;
        }
      }

      return {
        previousScore: prevScore,
        scorePenalty: actualPenalty,
        configuredPenalty: Math.max(0, Math.round(penaltyPoints)),
        score: this.score,
        previousCombo: prevCombo,
        comboCount: this.comboCount,
        comboMultiplier: this.comboMultiplier,
      };
    }

    /**
     * Update checkpoint animations, haul tracking, combo timeouts, and completion detection.
     * @returns {object|null} Event emitted on checkpoint completion or combo reset
     */
    update(dt, bargeSnapshot, chainSnapshot, level) {
      const activeLevel = level || this.currentLevel || CONFIG.levels[0];

      for (let i = 0; i < this.checkpoints.length; i += 1) {
        const cp = this.checkpoints[i];
        cp.active = !this.allCompleted && i === this.activeIndex;
        if (cp.completionPulse > 0) {
          cp.completionPulse = Math.max(0, cp.completionPulse - dt * 1.6);
        }
      }

      if (this.allCompleted || !bargeSnapshot || !this.checkpoints.length) {
        return null;
      }

      this.segmentElapsed += dt;

      if (chainSnapshot) {
        if (chainSnapshot.hasActiveChain && chainSnapshot.tension > this.segmentPeakTension) {
          this.segmentPeakTension = chainSnapshot.tension;
        }

        if (chainSnapshot.isHauling) {
          this.recentHaulTimer = 2.2;
          this.hasStartedHaulThisSegment = true;
          this.streakIdleTimer = 0;
          this.unsafeCooldown = false;
        } else {
          this.recentHaulTimer = Math.max(0, this.recentHaulTimer - dt);
        }

        if (chainSnapshot.haulBlockedUnsafe) {
          if (!this.unsafeCooldown) {
            this.unsafeCooldown = true;
            return this.resetCombo('Unsafe chain tension broke your combo!');
          }
        } else {
          this.unsafeCooldown = false;
        }
      }

      // Check combo streak window timeout if player idles too long between checkpoints
      if (this.comboCount > 0 && !(chainSnapshot && chainSnapshot.isHauling)) {
        this.streakIdleTimer += dt;
        if (this.streakIdleTimer >= CONFIG.combo.streakTimeoutSeconds) {
          return this.resetCombo('Combo streak timed out.');
        }
      }

      // Strict sequential checkpoint check (prevents duplicate or out-of-order completion)
      const activeCp = this.checkpoints[this.activeIndex];
      if (!activeCp || activeCp.completed) {
        return null;
      }

      const dist = Math.hypot(bargeSnapshot.x - activeCp.x, bargeSnapshot.y - activeCp.y);
      const validHaul = Boolean(
        chainSnapshot && (chainSnapshot.isHauling || this.recentHaulTimer > 0)
      );

      if (dist <= activeCp.radius && validHaul) {
        return this.completeActiveCheckpoint(activeCp, activeLevel);
      }

      return null;
    }

    completeActiveCheckpoint(cp, level) {
      if (!cp || cp.completed) return null;

      cp.completed = true;
      cp.active = false;
      cp.completionPulse = 1;
      this.completedCount += 1;

      this.comboCount += 1;
      if (this.comboCount > this.maxComboReached) {
        this.maxComboReached = this.comboCount;
      }
      this.comboMultiplier = this.computeMultiplier(this.comboCount);

      const basePoints = level.checkpointReward || CONFIG.score.baseCheckpointPoints;
      const safeTensionBonus =
        this.segmentPeakTension < CONFIG.chain.warningThreshold
          ? CONFIG.score.safeTensionBonus
          : 0;
      const effRatio = clamp(
        1 - this.segmentElapsed / Math.max(1, CONFIG.score.efficiencyTargetSeconds),
        0,
        1
      );
      const efficiencyBonus = Math.round(CONFIG.score.efficiencyBonusMax * effRatio);
      const pointsEarned = Math.round(
        (basePoints + safeTensionBonus + efficiencyBonus) * this.comboMultiplier
      );

      this.score += pointsEarned;

      const baseTimeBonus = level.checkpointTimeBonus || 8;
      const comboTimeBonus = Math.min(
        CONFIG.combo.maxComboTimeBonusSeconds,
        Math.max(0, this.comboCount - 1) * CONFIG.combo.timeBonusPerComboSeconds
      );
      const timeBonus = baseTimeBonus + comboTimeBonus;

      this.activeIndex += 1;
      this.segmentElapsed = 0;
      this.segmentPeakTension = 0;
      this.streakIdleTimer = 0;
      this.hasStartedHaulThisSegment = false;
      this.recentHaulTimer = 0;

      if (this.activeIndex >= this.checkpoints.length) {
        this.allCompleted = true;
      } else {
        this.checkpoints[this.activeIndex].active = true;
      }

      return {
        type: 'checkpoint',
        checkpoint: cp,
        pointsEarned,
        basePoints,
        safeTensionBonus,
        efficiencyBonus,
        timeBonus,
        comboCount: this.comboCount,
        comboMultiplier: this.comboMultiplier,
        allCompleted: this.allCompleted,
      };
    }

    finalizeLevelScore(remainingSeconds) {
      if (this.finalizedScoreApplied) {
        return this.score;
      }
      this.finalizedScoreApplied = true;
      const deliveryBonus = CONFIG.score.baseDeliveryPoints;
      const timeBonusPoints = Math.round(
        Math.max(0, remainingSeconds) * CONFIG.score.timeBonusPerSecond
      );
      this.score += deliveryBonus + timeBonusPoints;
      return this.score;
    }

    getSnapshot() {
      const activeCheckpoint =
        !this.allCompleted && this.checkpoints[this.activeIndex]
          ? this.checkpoints[this.activeIndex]
          : null;

      return {
        checkpoints: this.checkpoints,
        activeCheckpoint,
        activeIndex: this.activeIndex,
        completedCount: this.completedCount,
        totalCount: this.checkpoints.length,
        allCompleted: this.allCompleted,
        score: this.score,
        comboCount: this.comboCount,
        maxComboReached: this.maxComboReached,
        comboMultiplier: this.comboMultiplier,
      };
    }
  }

  /**
   * Renders ordered fjord fairway route lines and Arctic checkpoint buoys.
   */
  class CheckpointRenderer {
    renderCheckpoints(ctx, checkpoints, mapPoint, unitScale, elapsed) {
      if (!checkpoints || !checkpoints.length) return;

      const scale = clamp(unitScale, 0.56, 1.25);

      // 1. Subtle dashed fairway route connecting checkpoints in sequence
      ctx.save();
      ctx.setLineDash([7 * scale, 7 * scale]);
      ctx.lineDashOffset = -elapsed * 14;
      ctx.strokeStyle = 'rgba(121, 207, 229, 0.22)';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      for (let i = 0; i < checkpoints.length; i += 1) {
        const pt = mapPoint(checkpoints[i].x, checkpoints[i].y);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();

      // 2. Render each checkpoint gate
      for (let i = 0; i < checkpoints.length; i += 1) {
        const cp = checkpoints[i];
        const pt = mapPoint(cp.x, cp.y);
        this.drawSingleCheckpoint(ctx, cp, pt.x, pt.y, scale, elapsed);
      }
    }

    drawSingleCheckpoint(ctx, cp, x, y, scale, elapsed) {
      const rx = 34 * scale;
      const ry = 21 * scale;

      ctx.save();
      ctx.translate(x, y);

      if (cp.completed) {
        // Completed checkpoint: subtle emerald ring + check badge
        ctx.strokeStyle = 'rgba(94, 228, 207, 0.36)';
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (cp.completionPulse > 0.01) {
          const p = 1 - cp.completionPulse;
          ctx.strokeStyle = `rgba(139, 240, 223, ${(cp.completionPulse * 0.85).toFixed(3)})`;
          ctx.lineWidth = 2.6 * scale;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * (0.9 + p * 0.9), ry * (0.9 + p * 0.9), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (cp.active) {
        // Active target checkpoint: glowing animated beacon ring & buoy pair
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 4.4);
        const expand = Math.sin(elapsed * 2.8) * 3 * scale;

        ctx.fillStyle = `rgba(121, 207, 229, ${(0.12 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx + expand, ry + expand * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(139, 240, 223, ${(0.88 * pulse).toFixed(3)})`;
        ctx.lineWidth = 2.2 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx + expand, ry + expand * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Twin floating fairway marker buoys on left/right edge
        [-rx * 0.82, rx * 0.82].forEach((bx) => {
          const bob = Math.sin(elapsed * 3 + bx) * 1.8 * scale;
          ctx.fillStyle = '#0B2438';
          ctx.beginPath();
          ctx.arc(bx, bob, 4.2 * scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#8BF0DF';
          ctx.beginPath();
          ctx.arc(bx, bob, 2.3 * scale, 0, Math.PI * 2);
          ctx.fill();
        });

        // Crisp floating waypoint tag
        ctx.font = `700 ${Math.round(10.5 * clamp(scale, 0.85, 1.15))}px Inter, Segoe UI, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tag = `${cp.code} · TARGET`;
        const tagW = ctx.measureText(tag).width + 16;
        const tagY = -ry - 16 * scale;

        ctx.fillStyle = 'rgba(5, 19, 32, 0.84)';
        ctx.strokeStyle = 'rgba(139, 240, 223, 0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(-tagW / 2, tagY - 10, tagW, 20, 999);
        } else {
          ctx.rect(-tagW / 2, tagY - 10, tagW, 20);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#EAF8FC';
        ctx.fillText(tag, 0, tagY);
      } else {
        // Upcoming locked checkpoint
        ctx.setLineDash([4 * scale, 4 * scale]);
        ctx.strokeStyle = 'rgba(183, 202, 214, 0.28)';
        ctx.lineWidth = 1.4 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.75, ry * 0.75, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  FjordHauler.HaulCheckpoint = HaulCheckpoint;
  FjordHauler.HaulProgressionManager = HaulProgressionManager;
  FjordHauler.CheckpointRenderer = CheckpointRenderer;
})(window);
