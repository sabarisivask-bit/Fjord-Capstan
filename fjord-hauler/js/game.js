/**
 * Fjord Hauler - Core Game Engine, State Machine & Procedural Audio
 * Manages finite game states, progression persistence, Canvas lifecycle coordination,
 * and Web Audio cues.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const {
    CONFIG,
    GAME_STATES,
    AudioManager,
    ArcticSceneRenderer,
    InputController,
    BargeController,
    CapstanRigManager,
    ChainManager,
    HaulProgressionManager,
    ObstacleManager,
    WaterCurrentManager,
  } = FjordHauler;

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
        rigInteract: new Set(),
        progressionEvent: new Set(),
        obstacleEvent: new Set(),
        weatherEvent: new Set(),
      };

      this.saveData = this.loadSaveData();
      this.selectedLevelIndex = this.getDefaultLevelIndex();
      this.navigationOrigin = GAME_STATES.MENU;
      this.lastCompletion = null;
      this.lastFailure = null;
      this.lastGameOverReason = 'The countdown expired before completing all hauling checkpoints.';
      this.timerRemaining = this.getSelectedLevel().timeLimitSeconds;
      this.runElapsedSeconds = 0;
      this.runFinalized = false;
      this.score = 0;

      this.audio = new AudioManager(this.saveData.settings);
      this.audio.setMusicTrack(
        this.audio.resolveTrackForState(this.state, this.getSelectedLevel())
      );
      this.input = new InputController();
      this.barge = new BargeController();
      this.barge.resetForLevel(this.getSelectedLevel());
      this.rigManager = new CapstanRigManager();
      this.rigManager.loadLevel(this.getSelectedLevel());
      this.chainManager = new ChainManager();
      this.progression = new HaulProgressionManager();
      this.progression.loadLevel(this.getSelectedLevel());
      this.obstacleManager = new ObstacleManager();
      this.obstacleManager.loadLevel(this.getSelectedLevel());
      this.currentManager = new WaterCurrentManager();
      this.currentManager.loadLevel(this.getSelectedLevel());
      this.renderer = new ArcticSceneRenderer(canvas);
      this.renderer.setSnowDensity(this.saveData.settings.snowDensity);
      this.renderer.setReducedMotion(Boolean(this.saveData.settings.reducedMotion));
      this.renderer.setLevel(this.getSelectedLevel());
      this.modalOpen = false;
      this.wasHauling = false;
      this.lastTimerAudioCueState = 'normal';
      this.moveSoundCooldown = 0;
      this.splashSoundCooldown = 0;
      this.haulSprayCooldown = 0;
      this.timerWarningTickCooldown = 0;

      this.rafId = null;
      this.lastTimestamp = 0;
      this.resizeObserver = null;
      this._started = false;
      this._onResizeBound = null;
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
        controlTutorialSeen: false,
        bestScores: {},
        bestCombos: {},
        bestStars: {},
        bestTimes: {},
        settings: {
          enabled: CONFIG.audio.enabledByDefault,
          musicEnabled: CONFIG.audio.musicEnabledByDefault,
          sfxEnabled: CONFIG.audio.sfxEnabledByDefault,
          masterVolume: CONFIG.audio.defaultMasterVolume,
          musicVolume: CONFIG.audio.defaultMusicVolume,
          ambientVolume: CONFIG.audio.defaultAmbientVolume,
          sfxVolume: CONFIG.audio.defaultSfxVolume,
          snowDensity: this.prefersReducedMotion() ? 'light' : 'full',
          reducedMotion: this.prefersReducedMotion(),
        },
      };

      const sanitizeNumericMap = (rawMap, minVal = 0, maxVal = Infinity) => {
        const cleaned = {};
        if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
          Object.entries(rawMap).forEach(([key, val]) => {
            const numId = Number(key);
            const numVal = Number(val);
            if (validIds.has(numId) && Number.isFinite(numVal) && numVal >= minVal && numVal <= maxVal) {
              cleaned[numId] = Math.round(numVal);
            }
          });
        }
        return cleaned;
      };

      try {
        const raw = global.localStorage.getItem(CONFIG.game.storageKey);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return defaults;
        }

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

        const rawSettings =
          parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)
            ? parsed.settings
            : {};
        const validSnow = ['full', 'light', 'off'].includes(rawSettings.snowDensity)
          ? rawSettings.snowDensity
          : defaults.settings.snowDensity;

        return {
          levelSelectUnlocked: true,
          unlockedLevelIds: Array.from(unlockedSet).sort((a, b) => a - b),
          completedLevelIds: Array.from(completedSet).sort((a, b) => a - b),
          gameCompleted,
          controlTutorialSeen: Boolean(parsed.controlTutorialSeen),
          bestScores: sanitizeNumericMap(parsed.bestScores, 0),
          bestCombos: sanitizeNumericMap(parsed.bestCombos, 0),
          bestStars: sanitizeNumericMap(parsed.bestStars, 1, 3),
          bestTimes: sanitizeNumericMap(parsed.bestTimes, 0),
          settings: {
            enabled:
              typeof rawSettings.enabled === 'boolean'
                ? rawSettings.enabled
                : defaults.settings.enabled,
            musicEnabled:
              typeof rawSettings.musicEnabled === 'boolean'
                ? rawSettings.musicEnabled
                : defaults.settings.musicEnabled,
            sfxEnabled:
              typeof rawSettings.sfxEnabled === 'boolean'
                ? rawSettings.sfxEnabled
                : defaults.settings.sfxEnabled,
            masterVolume:
              Number.isFinite(Number(rawSettings.masterVolume))
                ? clamp(Number(rawSettings.masterVolume), 0, 1)
                : defaults.settings.masterVolume,
            musicVolume:
              Number.isFinite(Number(rawSettings.musicVolume))
                ? clamp(Number(rawSettings.musicVolume), 0, 1)
                : Number.isFinite(Number(rawSettings.ambientVolume))
                  ? clamp(Number(rawSettings.ambientVolume), 0, 1)
                  : defaults.settings.musicVolume,
            ambientVolume:
              Number.isFinite(Number(rawSettings.musicVolume))
                ? clamp(Number(rawSettings.musicVolume), 0, 1)
                : Number.isFinite(Number(rawSettings.ambientVolume))
                  ? clamp(Number(rawSettings.ambientVolume), 0, 1)
                  : defaults.settings.ambientVolume,
            sfxVolume:
              Number.isFinite(Number(rawSettings.sfxVolume))
                ? clamp(Number(rawSettings.sfxVolume), 0, 1)
                : defaults.settings.sfxVolume,
            snowDensity: validSnow,
            reducedMotion:
              typeof rawSettings.reducedMotion === 'boolean'
                ? rawSettings.reducedMotion
                : defaults.settings.reducedMotion,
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
      if (this._started) return;
      this._started = true;

      this.handleResize();
      this._onResizeBound = () => this.handleResize();
      if ('ResizeObserver' in global && this.canvas.parentElement) {
        this.resizeObserver = new ResizeObserver(this._onResizeBound);
        this.resizeObserver.observe(this.canvas.parentElement);
      }
      global.addEventListener('resize', this._onResizeBound);
      global.addEventListener('orientationchange', this._onResizeBound);
      if (global.visualViewport) {
        global.visualViewport.addEventListener('resize', this._onResizeBound);
      }

      this.lastTimestamp = performance.now();
      const tick = (now) => {
        if (!this._started) return;
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const dt = clamp(rawDt, 0, CONFIG.canvas.maxDeltaSeconds);

        this.update(dt);
        this.renderer.render(
          this.state,
          this.barge.getSnapshot(),
          this.rigManager.getSnapshot(),
          this.chainManager.getSnapshot(),
          this.progression.getSnapshot(),
          this.obstacleManager.getSnapshot(),
          this.currentManager.getSnapshot()
        );
        this.rafId = global.requestAnimationFrame(tick);
      };

      this.rafId = global.requestAnimationFrame(tick);
      this.emit('stateChange', { prev: null, next: this.state, level: this.getSelectedLevel() });
      this.emit('settingsChange', this.getSettings());
      this.emit('progressChange', this.getProgress());
    }

    stop() {
      this._started = false;
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      if (this._onResizeBound) {
        global.removeEventListener('resize', this._onResizeBound);
        global.removeEventListener('orientationchange', this._onResizeBound);
        if (global.visualViewport) {
          global.visualViewport.removeEventListener('resize', this._onResizeBound);
        }
        this._onResizeBound = null;
      }
      if (this.audio && typeof this.audio.cleanup === 'function') {
        this.audio.cleanup();
      }
    }

    handleResize() {
      const parent = this.canvas.parentElement;
      const width = parent ? parent.clientWidth : global.innerWidth;
      const height = parent ? parent.clientHeight : global.innerHeight;
      this.renderer.resize(width, height);
    }

    update(dt) {
      const envScale = this.state === GAME_STATES.PAUSED ? 0.25 : 1;
      const activeLevel = this.getSelectedLevel();

      if (this.state === GAME_STATES.PLAYING && !this.modalOpen) {
        const axes = this.input.getAxes();
        const currentEvent = this.currentManager.update(
          dt,
          this.renderer.elapsed,
          this.barge,
          activeLevel
        );
        if (currentEvent) {
          this.audio.playSfx('current_strong');
          this.emit('weatherEvent', currentEvent);
        }
        const currentForce = this.currentManager.getForceForBarge();

        this.barge.update(
          dt,
          axes,
          activeLevel,
          this.renderer.elapsed,
          currentForce
        );
        this.chainManager.update(
          dt,
          this.renderer.elapsed,
          this.barge,
          activeLevel,
          Boolean(axes.haul),
          currentForce
        );
        const collisionEvent = this.obstacleManager.update(
          dt,
          this.renderer.elapsed,
          this.barge,
          this.rigManager,
          activeLevel
        );
        this.chainManager.syncEndpoints(this.barge);
        if (collisionEvent) {
          const penaltyResult = this.progression.applyObstaclePenalty(
            collisionEvent.scorePenalty,
            collisionEvent.comboPenaltyStep
          );
          this.score = this.progression.score;
          this.audio.playSfx('collision');
          this.emit('obstacleEvent', {
            ...collisionEvent,
            ...penaltyResult,
          });
        }
        this.rigManager.update(
          dt,
          this.renderer.elapsed,
          this.barge.getSnapshot(),
          activeLevel
        );
        const haulingNow = Boolean(this.chainManager.getSnapshot().isHauling);
        if (haulingNow !== this.wasHauling) {
          this.wasHauling = haulingNow;
          this.audio.playSfx(haulingNow ? 'haul_start' : 'haul_stop');
        }

        this.moveSoundCooldown = Math.max(0, this.moveSoundCooldown - dt);
        this.splashSoundCooldown = Math.max(0, this.splashSoundCooldown - dt);
        const speedRatio = clamp(
          (this.barge.speed || 0) / CONFIG.player.maxSpeed,
          0,
          1
        );
        if (
          this.moveSoundCooldown <= 0 &&
          (Math.abs(axes.throttle) > 0 || speedRatio > 0.28)
        ) {
          this.audio.playSfx('barge_move', {
            intensity: clamp(speedRatio * 0.85 + Math.abs(axes.throttle) * 0.35, 0.25, 1),
          });
          this.moveSoundCooldown = 0.34;
        }
        if (
          this.splashSoundCooldown <= 0 &&
          ((Math.abs(axes.steer) > 0.45 && speedRatio > 0.18) ||
            (speedRatio > 0.36 && haulingNow))
        ) {
          this.audio.playSfx('water_splash', {
            intensity: clamp(speedRatio, 0.3, 1),
          });
          if (this.renderer && this.renderer.vfx) {
            this.renderer.vfx.emitWaterSplash(
              this.barge.x,
              this.barge.y,
              this.barge.angle,
              speedRatio
            );
          }
          this.splashSoundCooldown = 0.72;
        }

        this.haulSprayCooldown = Math.max(0, this.haulSprayCooldown - dt);
        if (haulingNow && this.haulSprayCooldown <= 0 && this.renderer && this.renderer.vfx) {
          const activeRig = this.chainManager.getSnapshot().haulTargetRig;
          if (activeRig) {
            const hx = activeRig.x - this.barge.x;
            const hy = activeRig.y - this.barge.y;
            const hDist = Math.hypot(hx, hy) || 1;
            const attach = activeRig.getAttachmentPoint();
            this.renderer.vfx.emitHaulSpray(
              attach.x,
              attach.y,
              -hx / hDist,
              -hy / hDist
            );
          }
          this.haulSprayCooldown = 0.18;
        }

        const progEvent = this.progression.update(
          dt,
          this.barge.getSnapshot(),
          this.chainManager.getSnapshot(),
          activeLevel
        );
        this.score = this.progression.score;

        if (progEvent) {
          if (progEvent.type === 'checkpoint') {
            const maxCap =
              activeLevel.timeLimitSeconds + CONFIG.timer.maxBonusOverStartSeconds;
            this.timerRemaining = Math.min(maxCap, this.timerRemaining + progEvent.timeBonus);
            if (this.renderer && this.renderer.vfx && progEvent.checkpoint) {
              this.renderer.vfx.emitCheckpointBurst(
                progEvent.checkpoint.x,
                progEvent.checkpoint.y,
                progEvent.comboCount || 0
              );
            }
            if (!progEvent.allCompleted) {
              this.audio.playSfx('checkpoint');
              if (progEvent.comboCount > 1) {
                this.audio.playSfx('combo', { comboCount: progEvent.comboCount });
              }
            }
            this.emit('progressionEvent', progEvent);

            if (progEvent.allCompleted) {
              const finalScore = this.progression.finalizeLevelScore(this.timerRemaining);
              this.score = finalScore;
              this.completeLevel(activeLevel.id, finalScore);
              this.renderer.update(dt * envScale, this.state, this.barge.getSnapshot());
              return;
            }
          } else if (progEvent.type === 'combo_reset') {
            this.audio.playSfx('locked');
            this.emit('progressionEvent', progEvent);
          }
        }

        this.runElapsedSeconds += dt;
        this.timerRemaining = Math.max(0, this.timerRemaining - dt);
        this.timerWarningTickCooldown = Math.max(0, this.timerWarningTickCooldown - dt);
        const timerWarnState = this.getTimerWarningState();
        if (
          this.timerRemaining > 0.4 &&
          (timerWarnState === 'warning' || timerWarnState === 'critical')
        ) {
          if (
            timerWarnState !== this.lastTimerAudioCueState ||
            this.timerWarningTickCooldown <= 0
          ) {
            this.audio.playSfx('timer_warning', {
              urgent: timerWarnState === 'critical',
            });
            this.timerWarningTickCooldown =
              timerWarnState === 'critical' ? 1.0 : 1.9;
          }
        }
        this.lastTimerAudioCueState = timerWarnState;
        if (this.timerRemaining <= 0) {
          this.triggerGameOver(
            'Time expired before completing all hauling checkpoints.'
          );
          this.renderer.update(dt * envScale, this.state, this.barge.getSnapshot());
          return;
        }

        this.emit('hudUpdate', this.getHudSnapshot());
      } else {
        this.wasHauling = false;
        if (this.state === GAME_STATES.READY || this.state === GAME_STATES.PAUSED) {
          this.rigManager.update(
            dt * envScale,
            this.renderer.elapsed,
            this.state === GAME_STATES.READY ? this.barge.getSnapshot() : null,
            activeLevel
          );
          this.progression.update(
            dt * envScale,
            null,
            null,
            activeLevel
          );
          this.obstacleManager.update(
            dt * envScale,
            this.renderer.elapsed,
            null,
            null,
            activeLevel
          );
          this.currentManager.update(
            dt * envScale,
            this.renderer.elapsed,
            null,
            activeLevel
          );
        }
      }

      this.renderer.update(dt * envScale, this.state, this.barge.getSnapshot());
    }

    triggerGameOver(reason = 'The countdown expired before completing the haul.') {
      if (
        this.runFinalized ||
        this.state === GAME_STATES.GAME_OVER ||
        this.state === GAME_STATES.LEVEL_COMPLETE
      ) {
        return this.lastFailure;
      }

      this.runFinalized = true;
      this.wasHauling = false;
      this.barge.vx = 0;
      this.barge.vy = 0;
      this.barge.angularVel = 0;
      this.chainManager.clearAll();

      const failedLevel = this.getSelectedLevel();
      const progSnap = this.progression ? this.progression.getSnapshot() : null;
      const finalScore = Math.max(
        0,
        Math.round(this.progression ? this.progression.score : this.score)
      );
      this.score = finalScore;
      const savedBest =
        (this.saveData.bestScores && this.saveData.bestScores[failedLevel.id]) || 0;
      const highestCombo = Math.max(
        this.progression ? this.progression.maxComboReached : 0,
        this.progression ? this.progression.comboCount : 0
      );

      this.lastGameOverReason = reason;
      this.lastFailure = {
        failedLevel,
        reason,
        score: finalScore,
        bestScore: savedBest,
        highestCombo,
        completedCheckpoints: progSnap ? progSnap.completedCheckpoints : 0,
        totalCheckpoints: progSnap ? progSnap.totalCheckpoints : 0,
        elapsedTime: Math.max(0, Math.round(this.runElapsedSeconds)),
      };

      this.audio.stopGameplaySfx();
      this.audio.playSfx('failure');
      this.setState(GAME_STATES.GAME_OVER);
      return this.lastFailure;
    }

    getTimerWarningState() {
      if (this.timerRemaining <= CONFIG.timer.criticalThresholdSeconds) return 'critical';
      if (this.timerRemaining <= CONFIG.timer.warningThresholdSeconds) return 'warning';
      return 'normal';
    }

    /**
     * Connect an anchor chain to the nearest in-range capstan rig.
     * Prevents duplicate/invalid connections and blocks interaction outside PLAYING.
     */
    interactWithNearestRig() {
      if (this.state !== GAME_STATES.PLAYING || this.modalOpen) {
        return { success: false, reason: 'inactive', rig: null, activated: false };
      }

      const nearestRig = this.rigManager.nearestRig;
      if (!nearestRig) {
        this.audio.playUiCue('locked');
        return { success: false, reason: 'out_of_range', rig: null, activated: false };
      }

      const connectResult = this.chainManager.connect(nearestRig, this.barge);
      if (connectResult.success) {
        this.rigManager.selectedRig = nearestRig;
        if (this.renderer && this.renderer.vfx) {
          const attach = nearestRig.getAttachmentPoint();
          this.renderer.vfx.emitChainAction(attach.x, attach.y, true);
        }
        this.audio.playSfx('capstan_activate');
        this.audio.playSfx('chain_connect');
        this.emit('hudUpdate', this.getHudSnapshot());
        const payload = { success: true, rig: nearestRig, activated: true, chain: connectResult.chain };
        this.emit('rigInteract', payload);
        return payload;
      }

      this.audio.playSfx('locked');
      return { success: false, reason: connectResult.reason, rig: nearestRig, activated: nearestRig.active };
    }

    /**
     * Disconnect an active anchor chain cleanly (guarded by PLAYING state).
     * @param {string} [rigId]
     */
    disconnectChain(rigId) {
      if (this.state !== GAME_STATES.PLAYING || this.modalOpen) {
        return { success: false, rig: null };
      }

      const res = this.chainManager.disconnect(rigId);
      if (res.success) {
        this.rigManager.selectedRig = this.rigManager.findAnyActiveRig();
        if (res.rig) {
          res.rig.disconnectionPulse = 1;
          if (this.renderer && this.renderer.vfx) {
            const attach = res.rig.getAttachmentPoint();
            this.renderer.vfx.emitChainAction(attach.x, attach.y, false);
          }
        }
        const comboEvent = this.progression.onChainDisconnected();
        if (comboEvent) {
          this.emit('progressionEvent', comboEvent);
        }
        this.audio.playSfx('chain_disconnect');
        this.emit('hudUpdate', this.getHudSnapshot());
      } else {
        this.audio.playSfx('locked');
      }
      return res;
    }

    syncInputActivation() {
      const canControl = this.state === GAME_STATES.PLAYING && !this.modalOpen;
      this.input.setActive(canControl);
    }

    setModalOpen(isOpen) {
      this.modalOpen = Boolean(isOpen);
      this.syncInputActivation();
    }

    hasSeenControlTutorial() {
      return Boolean(this.saveData.controlTutorialSeen);
    }

    markControlTutorialSeen() {
      if (!this.saveData.controlTutorialSeen) {
        this.saveData.controlTutorialSeen = true;
        this.persistSaveData();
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
      if (
        (prev === GAME_STATES.LEVEL_COMPLETE || prev === GAME_STATES.GAME_OVER) &&
        (nextState === GAME_STATES.PLAYING || nextState === GAME_STATES.PAUSED)
      ) {
        return false;
      }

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
        this.runElapsedSeconds = 0;
        this.runFinalized = false;
        this.lastFailure = null;
        this.score = 0;
        this.barge.resetForLevel(level);
        this.chainManager.clearAll();
        this.rigManager.loadLevel(level);
        this.progression.loadLevel(level);
        this.obstacleManager.loadLevel(level);
        this.currentManager.loadLevel(level);
        if (this.renderer && this.renderer.clearCelebrationParticles) {
          this.renderer.clearCelebrationParticles();
        }
        if (this.renderer && this.renderer.vfx) {
          this.renderer.vfx.clearWorldEffects();
        }
      } else if (nextState === GAME_STATES.MENU) {
        this.navigationOrigin = GAME_STATES.MENU;
        this.chainManager.clearAll();
        if (this.renderer && this.renderer.clearCelebrationParticles) {
          this.renderer.clearCelebrationParticles();
        }
        if (this.renderer && this.renderer.vfx) {
          this.renderer.vfx.clearWorldEffects();
        }
      } else if (nextState === GAME_STATES.LEVEL_SELECT) {
        if (this.renderer && this.renderer.clearCelebrationParticles) {
          this.renderer.clearCelebrationParticles();
        }
        if (this.renderer && this.renderer.vfx) {
          this.renderer.vfx.clearWorldEffects();
        }
      } else if (
        nextState === GAME_STATES.LEVEL_COMPLETE ||
        nextState === GAME_STATES.GAME_OVER
      ) {
        this.wasHauling = false;
        this.barge.vx = 0;
        this.barge.vy = 0;
        this.barge.angularVel = 0;
        this.chainManager.clearAll();
      }

      if (prev === nextState) {
        this.syncInputActivation();
        return true;
      }

      this.state = nextState;
      this.syncInputActivation();

      if (nextState !== GAME_STATES.PLAYING) {
        this.audio.stopGameplaySfx();
      }
      if (nextState === GAME_STATES.READY) {
        this.lastTimerAudioCueState = 'normal';
        this.timerWarningTickCooldown = 0;
        this.moveSoundCooldown = 0;
        this.splashSoundCooldown = 0;
        this.haulSprayCooldown = 0;
      }
      this.audio.setPaused(nextState === GAME_STATES.PAUSED);
      this.audio.setMusicTrack(
        this.audio.resolveTrackForState(nextState, this.getSelectedLevel()),
        {
          forceRestart:
            nextState === GAME_STATES.LEVEL_COMPLETE ||
            nextState === GAME_STATES.GAME_OVER,
        }
      );

      this.emit('stateChange', {
        prev,
        next: nextState,
        level: this.getSelectedLevel(),
        navigationOrigin: this.navigationOrigin,
        completion: this.lastCompletion,
        failure: this.lastFailure,
        gameOverReason: this.lastGameOverReason,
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
      this.runElapsedSeconds = 0;
      this.runFinalized = false;
      this.score = 0;
      this.barge.resetForLevel(CONFIG.levels[idx]);
      this.chainManager.clearAll();
      this.rigManager.loadLevel(CONFIG.levels[idx]);
      this.progression.loadLevel(CONFIG.levels[idx]);
      this.obstacleManager.loadLevel(CONFIG.levels[idx]);
      this.currentManager.loadLevel(CONFIG.levels[idx]);
      this.renderer.setLevel(CONFIG.levels[idx]);
      if (
        this.state === GAME_STATES.READY ||
        this.state === GAME_STATES.PLAYING ||
        this.state === GAME_STATES.PAUSED
      ) {
        this.audio.setMusicTrack(
          this.audio.resolveTrackForState(this.state, CONFIG.levels[idx])
        );
      }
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

    computeStarRating(score, level) {
      const thresholds = CONFIG.score.starThresholds || {
        oneStar: 1000,
        twoStars: 1800,
        threeStars: 2600,
      };
      const target = (level && level.targetScore) || thresholds.oneStar;
      const threeThreshold = Math.max(thresholds.threeStars, Math.round(target * 1.35));
      const twoThreshold = Math.max(thresholds.twoStars, target);

      if (score >= threeThreshold) return 3;
      if (score >= twoThreshold) return 2;
      return 1;
    }

    /**
     * Record level completion, unlock the next level, and mark game completion on Level 5.
     * Prevents duplicate completion rewards within the same run.
     * @param {number} [levelId]
     * @param {number} [achievedScore]
     * @returns {object|null}
     */
    completeLevel(levelId = this.getSelectedLevel().id, achievedScore) {
      const idx = CONFIG.levels.findIndex((lvl) => lvl.id === levelId);
      if (idx === -1) return null;
      if (!this.isLevelUnlocked(levelId)) return null;

      if (this.runFinalized) {
        if (
          this.lastCompletion &&
          this.lastCompletion.completedLevel &&
          this.lastCompletion.completedLevel.id === levelId
        ) {
          return this.lastCompletion;
        }
        return null;
      }

      this.runFinalized = true;
      this.wasHauling = false;
      this.barge.vx = 0;
      this.barge.vy = 0;
      this.barge.angularVel = 0;
      this.chainManager.clearAll();

      const completedLevel = CONFIG.levels[idx];
      const computedScore = Number.isFinite(achievedScore)
        ? Math.max(0, Math.round(achievedScore))
        : Math.round(
            completedLevel.targetScore +
              Math.max(0, this.timerRemaining) * 2
          );

      this.score = computedScore;

      const highestCombo = Math.max(
        this.progression ? this.progression.maxComboReached : 0,
        this.progression ? this.progression.comboCount : 0
      );
      const completionTime = Math.max(0, Math.round(this.runElapsedSeconds));
      const stars = this.computeStarRating(computedScore, completedLevel);

      if (!this.saveData.completedLevelIds.includes(levelId)) {
        this.saveData.completedLevelIds = [
          ...this.saveData.completedLevelIds,
          levelId,
        ].sort((a, b) => a - b);
      }

      const prevBest = this.saveData.bestScores[levelId] || 0;
      const isNewBest = computedScore > prevBest;
      const bestScore = isNewBest ? computedScore : prevBest;
      this.saveData.bestScores[levelId] = bestScore;

      if (!this.saveData.bestCombos) this.saveData.bestCombos = {};
      if (highestCombo > (this.saveData.bestCombos[levelId] || 0)) {
        this.saveData.bestCombos[levelId] = highestCombo;
      }

      if (!this.saveData.bestStars) this.saveData.bestStars = {};
      if (stars > (this.saveData.bestStars[levelId] || 0)) {
        this.saveData.bestStars[levelId] = stars;
      }

      if (!this.saveData.bestTimes) this.saveData.bestTimes = {};
      const prevTime = this.saveData.bestTimes[levelId];
      if (!Number.isFinite(prevTime) || completionTime < prevTime) {
        this.saveData.bestTimes[levelId] = completionTime;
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
      const progressSummary = this.getProgress();
      this.emit('progressChange', progressSummary);

      this.lastCompletion = {
        completedLevel,
        nextLevel,
        newlyUnlockedLevel,
        gameCompleted: this.saveData.gameCompleted,
        score: computedScore,
        bestScore,
        isNewBest,
        highestCombo,
        stars,
        timeRemaining: this.timerRemaining,
        completionTime,
        totalScore: progressSummary.totalScore,
        totalStars: progressSummary.totalStars,
        maxStars: progressSummary.maxStars,
      };

      if (this.renderer && this.renderer.triggerVictoryCelebration) {
        this.renderer.triggerVictoryCelebration();
      }

      this.audio.stopGameplaySfx();
      this.audio.playSfx('victory');
      this.setState(GAME_STATES.LEVEL_COMPLETE);
      return this.lastCompletion;
    }

    completeCurrentLevel() {
      const achieved =
        this.progression && this.progression.score > 0
          ? this.progression.finalizeLevelScore(this.timerRemaining)
          : undefined;
      return this.completeLevel(this.getSelectedLevel().id, achieved);
    }

    resetProgress() {
      const defaultUnlocked = CONFIG.levels
        .filter((lvl) => lvl.unlockedByDefault)
        .map((lvl) => lvl.id);
      this.saveData.unlockedLevelIds = defaultUnlocked.length ? defaultUnlocked : [1];
      this.saveData.completedLevelIds = [];
      this.saveData.gameCompleted = false;
      this.saveData.bestScores = {};
      this.saveData.bestCombos = {};
      this.saveData.bestStars = {};
      this.saveData.bestTimes = {};
      this.selectedLevelIndex = 0;
      this.runElapsedSeconds = 0;
      this.runFinalized = false;
      this.lastCompletion = null;
      this.lastFailure = null;
      this.timerRemaining = this.getSelectedLevel().timeLimitSeconds;
      this.score = 0;
      this.barge.resetForLevel(this.getSelectedLevel());
      this.chainManager.clearAll();
      this.rigManager.loadLevel(this.getSelectedLevel());
      this.progression.loadLevel(this.getSelectedLevel());
      this.obstacleManager.loadLevel(this.getSelectedLevel());
      this.currentManager.loadLevel(this.getSelectedLevel());
      this.renderer.setLevel(this.getSelectedLevel());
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
      const bestScores = { ...this.saveData.bestScores };
      const bestStars = { ...(this.saveData.bestStars || {}) };
      const bestCombos = { ...(this.saveData.bestCombos || {}) };
      const bestTimes = { ...(this.saveData.bestTimes || {}) };

      const totalScore = Object.values(bestScores).reduce(
        (sum, val) => sum + (Number.isFinite(val) ? val : 0),
        0
      );
      const totalStars = Object.values(bestStars).reduce(
        (sum, val) => sum + (Number.isFinite(val) ? val : 0),
        0
      );

      return {
        levelSelectUnlocked: this.saveData.levelSelectUnlocked,
        unlockedLevelIds: [...this.saveData.unlockedLevelIds],
        completedLevelIds: [...this.saveData.completedLevelIds],
        gameCompleted: Boolean(this.saveData.gameCompleted),
        totalLevels: CONFIG.levels.length,
        bestScores,
        bestCombos,
        bestStars,
        bestTimes,
        totalScore,
        totalStars,
        maxStars: CONFIG.levels.length * 3,
      };
    }

    getHudSnapshot() {
      return {
        level: this.getSelectedLevel(),
        timerRemaining: this.timerRemaining,
        timerState: this.getTimerWarningState(),
        score: this.score,
        rigs: this.rigManager.getSnapshot(),
        chains: this.chainManager.getSnapshot(),
        progression: this.progression.getSnapshot(),
        obstacles: this.obstacleManager.getSnapshot(),
        currents: this.currentManager.getSnapshot(),
        weather: this.renderer.weather ? this.renderer.weather.getSnapshot() : null,
      };
    }

    getSettings() {
      return { ...this.saveData.settings };
    }

    updateSettings(partial) {
      const merged = {
        ...this.saveData.settings,
        ...partial,
      };
      if (partial && partial.musicVolume !== undefined && partial.ambientVolume === undefined) {
        merged.ambientVolume = partial.musicVolume;
      } else if (partial && partial.ambientVolume !== undefined && partial.musicVolume === undefined) {
        merged.musicVolume = partial.ambientVolume;
      }
      this.saveData.settings = merged;
      this.audio.syncVolumes(this.saveData.settings);
      this.renderer.setSnowDensity(this.saveData.settings.snowDensity);
      this.renderer.setReducedMotion(Boolean(this.saveData.settings.reducedMotion));
      this.persistSaveData();
      this.emit('settingsChange', this.getSettings());
    }

    resetSettingsToDefaults() {
      const reduced = this.prefersReducedMotion();
      this.updateSettings({
        enabled: CONFIG.audio.enabledByDefault,
        musicEnabled: CONFIG.audio.musicEnabledByDefault,
        sfxEnabled: CONFIG.audio.sfxEnabledByDefault,
        masterVolume: CONFIG.audio.defaultMasterVolume,
        musicVolume: CONFIG.audio.defaultMusicVolume,
        ambientVolume: CONFIG.audio.defaultAmbientVolume,
        sfxVolume: CONFIG.audio.defaultSfxVolume,
        snowDensity: reduced ? 'light' : 'full',
        reducedMotion: reduced,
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
  FjordHauler.GameEngine = GameEngine;
})(window);
