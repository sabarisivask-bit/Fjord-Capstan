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
      this.renderer.setLevel(this.getSelectedLevel());
      this.modalOpen = false;
      this.wasHauling = false;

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
        controlTutorialSeen: false,
        bestScores: {},
        bestCombos: {},
        bestStars: {},
        bestTimes: {},
        settings: {
          enabled: CONFIG.audio.enabledByDefault,
          masterVolume: CONFIG.audio.defaultMasterVolume,
          ambientVolume: CONFIG.audio.defaultAmbientVolume,
          sfxVolume: CONFIG.audio.defaultSfxVolume,
          snowDensity: this.prefersReducedMotion() ? 'light' : 'full',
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
            masterVolume:
              Number.isFinite(Number(rawSettings.masterVolume))
                ? clamp(Number(rawSettings.masterVolume), 0, 1)
                : defaults.settings.masterVolume,
            ambientVolume:
              Number.isFinite(Number(rawSettings.ambientVolume))
                ? clamp(Number(rawSettings.ambientVolume), 0, 1)
                : defaults.settings.ambientVolume,
            sfxVolume:
              Number.isFinite(Number(rawSettings.sfxVolume))
                ? clamp(Number(rawSettings.sfxVolume), 0, 1)
                : defaults.settings.sfxVolume,
            snowDensity: validSnow,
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
          this.audio.playUiCue('click');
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
        if (collisionEvent) {
          const penaltyResult = this.progression.applyObstaclePenalty(
            collisionEvent.scorePenalty,
            collisionEvent.comboPenaltyStep
          );
          this.score = this.progression.score;
          this.audio.playUiCue('locked');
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
          this.audio.playUiCue(haulingNow ? 'confirm' : 'click');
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
            this.audio.playUiCue(progEvent.allCompleted ? 'complete' : 'confirm');
            this.emit('progressionEvent', progEvent);

            if (progEvent.allCompleted) {
              const finalScore = this.progression.finalizeLevelScore(this.timerRemaining);
              this.score = finalScore;
              this.completeLevel(activeLevel.id, finalScore);
              this.renderer.update(dt * envScale, this.state, this.barge.getSnapshot());
              return;
            }
          } else if (progEvent.type === 'combo_reset') {
            this.audio.playUiCue('locked');
            this.emit('progressionEvent', progEvent);
          }
        }

        this.runElapsedSeconds += dt;
        this.timerRemaining = Math.max(0, this.timerRemaining - dt);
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

      this.audio.playUiCue('locked');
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
        this.audio.playUiCue('confirm');
        this.emit('hudUpdate', this.getHudSnapshot());
        const payload = { success: true, rig: nearestRig, activated: true, chain: connectResult.chain };
        this.emit('rigInteract', payload);
        return payload;
      }

      this.audio.playUiCue('locked');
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
        const comboEvent = this.progression.onChainDisconnected();
        if (comboEvent) {
          this.emit('progressionEvent', comboEvent);
        }
        this.audio.playUiCue('click');
        this.emit('hudUpdate', this.getHudSnapshot());
      } else {
        this.audio.playUiCue('locked');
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
      } else if (nextState === GAME_STATES.MENU) {
        this.navigationOrigin = GAME_STATES.MENU;
        this.chainManager.clearAll();
        if (this.renderer && this.renderer.clearCelebrationParticles) {
          this.renderer.clearCelebrationParticles();
        }
      } else if (nextState === GAME_STATES.LEVEL_SELECT) {
        if (this.renderer && this.renderer.clearCelebrationParticles) {
          this.renderer.clearCelebrationParticles();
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
  FjordHauler.GameEngine = GameEngine;
})(window);
