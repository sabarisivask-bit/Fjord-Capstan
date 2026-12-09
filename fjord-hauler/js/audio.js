/**
 * Fjord Hauler - Modular Procedural Web Audio Manager
 * Synthesizes Arctic background music tracks, ambient wind beds, and maritime sound effects
 * cleanly with zero external binary dependencies, strict autoplay safety, and GitHub Pages readiness.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG, GAME_STATES } = FjordHauler;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Compact declarative scores for the seven Phase 15 musical tracks/cues.
   * Frequencies are in Hz; null denotes a rest step.
   */
  const MUSIC_SCORES = Object.freeze({
    menu: Object.freeze({
      id: 'menu',
      label: 'Arctic Horizon (Menu)',
      bpm: 64,
      loop: true,
      windCutoff: 300,
      windLevel: 0.24,
      padWave: 'sine',
      leadWave: 'triangle',
      leadDecay: 1.4,
      bass: [146.83, null, null, null, 110.0, null, null, null, 130.81, null, null, null, 110.0, null, null, null],
      lead: [293.66, null, 440.0, null, null, 349.23, null, null, 329.63, null, null, 440.0, 392.0, null, 329.63, null],
    }),
    gameplay: Object.freeze({
      id: 'gameplay',
      label: 'Fjord Voyage (Gameplay)',
      bpm: 88,
      loop: true,
      windCutoff: 360,
      windLevel: 0.26,
      padWave: 'triangle',
      leadWave: 'sine',
      leadDecay: 0.55,
      bass: [146.83, null, 220.0, null, 130.81, null, 196.0, null, 116.54, null, 174.61, null, 110.0, null, 164.81, null],
      lead: [293.66, 349.23, 440.0, null, 392.0, null, 349.23, 329.63, 293.66, 349.23, 440.0, 523.25, 440.0, null, 392.0, 329.63],
    }),
    stormy: Object.freeze({
      id: 'stormy',
      label: 'Stormy Fjord (Gale)',
      bpm: 108,
      loop: true,
      windCutoff: 580,
      windLevel: 0.42,
      padWave: 'sawtooth',
      leadWave: 'triangle',
      leadDecay: 0.42,
      bass: [130.81, 130.81, null, 196.0, 116.54, 116.54, null, 174.61, 103.83, 103.83, null, 155.56, 98.0, 116.54, 123.47, null],
      lead: [261.63, null, 311.13, 293.66, 261.63, null, 392.0, null, 311.13, 293.66, 261.63, 233.08, 246.94, null, 293.66, null],
    }),
    maze: Object.freeze({
      id: 'maze',
      label: 'Iceberg Maze (Suspense)',
      bpm: 76,
      loop: true,
      windCutoff: 270,
      windLevel: 0.22,
      padWave: 'sine',
      leadWave: 'sine',
      leadDecay: 0.9,
      bass: [92.5, null, null, null, 130.81, null, null, null, 116.54, null, null, null, 98.0, null, null, null],
      lead: [369.99, null, 523.25, null, 440.0, null, 311.13, null, null, 523.25, 466.16, null, 369.99, null, 311.13, null],
    }),
    final: Object.freeze({
      id: 'final',
      label: 'The Final Haul (Climax)',
      bpm: 114,
      loop: true,
      windCutoff: 520,
      windLevel: 0.36,
      padWave: 'sawtooth',
      leadWave: 'triangle',
      leadDecay: 0.5,
      bass: [110.0, 110.0, 164.81, null, 87.31, 87.31, 130.81, null, 98.0, 98.0, 146.83, null, 82.41, 98.0, 110.0, 164.81],
      lead: [440.0, null, 523.25, 493.88, 440.0, 392.0, 523.25, null, 587.33, null, 523.25, 493.88, 659.25, null, 523.25, 440.0],
    }),
    victory: Object.freeze({
      id: 'victory',
      label: 'Harbor Triumph',
      bpm: 112,
      loop: false,
      windCutoff: 320,
      windLevel: 0.14,
      padWave: 'triangle',
      leadWave: 'sine',
      leadDecay: 0.95,
      bass: [130.81, null, 196.0, null, 261.63, null, null, null],
      lead: [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, null],
    }),
    failure: Object.freeze({
      id: 'failure',
      label: 'Adrift in the Pack',
      bpm: 72,
      loop: false,
      windCutoff: 210,
      windLevel: 0.16,
      padWave: 'triangle',
      leadWave: 'sine',
      leadDecay: 1.05,
      bass: [146.83, null, 130.81, null, 116.54, null, 110.0, null],
      lead: [293.66, null, 261.63, null, 233.08, null, 220.0, null],
    }),
  });

  const SFX_COOLDOWN_MS = Object.freeze({
    barge_move: 290,
    water_splash: 560,
    timer_warning: 920,
    tension_warning: 1350,
    collision: 260,
    current_strong: 1500,
    button: 45,
    menu_nav: 60,
  });

  /**
   * Unified procedural music + SFX audio engine.
   */
  class AudioManager {
    constructor(settings = {}) {
      this.settings = {
        enabled: true,
        musicEnabled: true,
        sfxEnabled: true,
        masterVolume: CONFIG.audio.defaultMasterVolume,
        musicVolume: CONFIG.audio.defaultMusicVolume,
        ambientVolume: CONFIG.audio.defaultAmbientVolume,
        sfxVolume: CONFIG.audio.defaultSfxVolume,
        ...settings,
      };

      this.ctx = null;
      this.unlocked = false;
      this.paused = false;

      this.masterGain = null;
      this.musicBusGain = null;
      this.musicTrackGain = null;
      this.ambientGain = null;
      this.ambientFilter = null;
      this.sfxUiGain = null;
      this.sfxGameplayGain = null;

      this.windSource = null;
      this.windBuffer = null;
      this.noiseBuffer = null;
      this.ambientStarted = false;

      this.currentTrack = null;
      this.activeScore = null;
      this.stepIndex = 0;
      this.sequencerTimer = null;

      this.activeMusicNodes = new Set();
      this.activeGameplayNodes = new Set();
      this.sfxCooldowns = new Map();
      this.playedSfxLog = [];
      this.playedSfxCounts = {};
    }

    /**
     * Unlock or resume AudioContext cleanly following a user interaction gesture.
     */
    unlock() {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        try {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.musicBusGain = this.ctx.createGain();
          this.musicTrackGain = this.ctx.createGain();
          this.ambientGain = this.ctx.createGain();
          this.sfxUiGain = this.ctx.createGain();
          this.sfxGameplayGain = this.ctx.createGain();

          this.musicTrackGain.connect(this.musicBusGain);
          this.ambientGain.connect(this.musicBusGain);
          this.musicBusGain.connect(this.masterGain);
          this.sfxUiGain.connect(this.masterGain);
          this.sfxGameplayGain.connect(this.masterGain);
          this.masterGain.connect(this.ctx.destination);

          this.unlocked = true;
          this.syncVolumes();
        } catch (_err) {
          this.ctx = null;
          return false;
        }
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      this.unlocked = true;
      if (this.isMusicAudible() && !this.ambientStarted) {
        this.startAmbientWind();
      }
      if (this.currentTrack && !this.sequencerTimer && this.isMusicAudible()) {
        const score = MUSIC_SCORES[this.currentTrack];
        if (score && score.loop) {
          this.startSequencer(score);
        }
      }
      return true;
    }

    isMasterEnabled() {
      return Boolean(this.settings.enabled);
    }

    isMusicAudible() {
      return Boolean(
        this.settings.enabled &&
          this.settings.musicEnabled !== false &&
          (this.settings.musicVolume ?? this.settings.ambientVolume ?? 0) > 0
      );
    }

    isSfxAudible() {
      return Boolean(
        this.settings.enabled &&
          this.settings.sfxEnabled !== false &&
          (this.settings.sfxVolume ?? 0) > 0
      );
    }

    getEffectiveMusicVolume() {
      const raw = Number.isFinite(Number(this.settings.musicVolume))
        ? Number(this.settings.musicVolume)
        : Number(this.settings.ambientVolume || 0);
      return clamp(raw, 0, 1);
    }

    getOrCreateNoiseBuffer(seconds = 2) {
      if (!this.ctx) return null;
      if (this.noiseBuffer) return this.noiseBuffer;

      const size = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
      const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < size; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    }

    /**
     * Build one shared Arctic wind loop buffer; avoids creating duplicate ambient nodes.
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
          data[i] = lastOut * 2.2;
        }

        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value =
          (this.activeScore && this.activeScore.windCutoff) || 320;
        filter.Q.value = 0.7;

        source.connect(filter);
        filter.connect(this.ambientGain);
        source.start(0);

        this.windSource = source;
        this.ambientFilter = filter;
        this.windBuffer = buffer;
        this.ambientStarted = true;
      } catch (_err) {
        // Ignore unsupported audio backends safely.
      }
    }

    /**
     * Immediately synchronize master, music, and SFX gains with settings & pause state.
     * @param {object} [nextSettings]
     */
    syncVolumes(nextSettings) {
      if (nextSettings) {
        this.settings = { ...this.settings, ...nextSettings };
        if (
          nextSettings.musicVolume !== undefined &&
          nextSettings.ambientVolume === undefined
        ) {
          this.settings.ambientVolume = nextSettings.musicVolume;
        } else if (
          nextSettings.ambientVolume !== undefined &&
          nextSettings.musicVolume === undefined
        ) {
          this.settings.musicVolume = nextSettings.ambientVolume;
        }
      }

      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      const masterLevel = this.isMasterEnabled()
        ? clamp(Number(this.settings.masterVolume ?? 0.6), 0, 1)
        : 0;
      const duckFactor = this.paused ? CONFIG.audio.pausedMusicDuck || 0.28 : 1;
      const musicLevel =
        this.settings.musicEnabled !== false
          ? this.getEffectiveMusicVolume() * duckFactor
          : 0;
      const sfxLevel =
        this.settings.sfxEnabled !== false
          ? clamp(Number(this.settings.sfxVolume ?? 0.7), 0, 1)
          : 0;
      const windLevel =
        (this.activeScore && this.activeScore.windLevel) || 0.24;

      this.masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
      if (this.musicBusGain) {
        this.musicBusGain.gain.setTargetAtTime(musicLevel, now, 0.06);
      }
      if (this.musicTrackGain) {
        this.musicTrackGain.gain.setTargetAtTime(0.68, now, 0.06);
      }
      if (this.ambientGain) {
        this.ambientGain.gain.setTargetAtTime(windLevel, now, 0.08);
      }
      if (this.sfxUiGain) {
        this.sfxUiGain.gain.setTargetAtTime(sfxLevel, now, 0.03);
      }
      if (this.sfxGameplayGain) {
        this.sfxGameplayGain.gain.setTargetAtTime(
          this.paused ? 0 : sfxLevel,
          now,
          0.03
        );
      }

      if (!this.isMusicAudible()) {
        this.stopSequencer();
      } else {
        if (!this.ambientStarted && this.unlocked) {
          this.startAmbientWind();
        }
        if (
          this.unlocked &&
          this.currentTrack &&
          !this.sequencerTimer &&
          this.activeScore &&
          this.activeScore.loop
        ) {
          this.startSequencer(this.activeScore);
        }
      }

      if (!this.isSfxAudible()) {
        this.stopGameplaySfx();
      }
    }

    /**
     * Resolve appropriate background track id for the current game state and level.
     * @param {string} gameState
     * @param {object} [level]
     */
    resolveTrackForState(gameState, level) {
      if (gameState === GAME_STATES.LEVEL_COMPLETE) {
        return CONFIG.audio.tracks.victory;
      }
      if (gameState === GAME_STATES.GAME_OVER) {
        return CONFIG.audio.tracks.failure;
      }
      if (
        gameState === GAME_STATES.READY ||
        gameState === GAME_STATES.PLAYING ||
        gameState === GAME_STATES.PAUSED
      ) {
        return (
          (level && level.musicTrack) ||
          CONFIG.audio.tracks.gameplay
        );
      }
      return CONFIG.audio.tracks.menu;
    }

    /**
     * Switch background music track cleanly without leaking oscillators or timers.
     * @param {string} trackId
     * @param {{ forceRestart?: boolean }} [options]
     */
    setMusicTrack(trackId, options = {}) {
      const score = MUSIC_SCORES[trackId] || MUSIC_SCORES.menu;
      const force = Boolean(options.forceRestart);

      if (this.currentTrack === score.id && !force && (this.sequencerTimer || !score.loop)) {
        return this.currentTrack;
      }

      this.stopMusicNodes();
      this.currentTrack = score.id;
      this.activeScore = score;
      this.stepIndex = 0;

      if (this.ambientFilter && this.ctx) {
        this.ambientFilter.frequency.setTargetAtTime(
          score.windCutoff || 320,
          this.ctx.currentTime,
          0.2
        );
      }

      this.syncVolumes();

      if (this.ctx && this.unlocked && this.isMusicAudible()) {
        this.startSequencer(score);
      }

      return this.currentTrack;
    }

    /**
     * Update pause state so music ducks softly and gameplay SFX stop cleanly.
     * @param {boolean} isPaused
     */
    setPaused(isPaused) {
      const next = Boolean(isPaused);
      if (this.paused === next) return;
      this.paused = next;
      if (next) {
        this.stopGameplaySfx();
      }
      this.syncVolumes();
    }

    startSequencer(score) {
      this.stopSequencer();
      if (!this.ctx || !score || this.ctx.state === 'closed') return;

      const stepMs = Math.max(160, Math.round((60 / (score.bpm || 80) / 2) * 1000));
      const triggerCurrentStep = () => {
        if (!this.ctx || !this.activeScore || !this.isMusicAudible()) return;
        if (this.ctx.state !== 'running') return;

        const len = Math.max(
          this.activeScore.bass.length,
          this.activeScore.lead.length
        );
        if (!this.activeScore.loop && this.stepIndex >= len) {
          this.stopSequencer();
          return;
        }

        const idx = this.stepIndex % len;
        const bassFreq = this.activeScore.bass[idx % this.activeScore.bass.length];
        const leadFreq = this.activeScore.lead[idx % this.activeScore.lead.length];
        const stepDur = stepMs / 1000;

        if (bassFreq) {
          this.playMusicTone(
            bassFreq,
            this.activeScore.padWave || 'triangle',
            Math.max(0.28, stepDur * 1.9),
            0.13,
            380
          );
        }
        if (leadFreq) {
          this.playMusicTone(
            leadFreq,
            this.activeScore.leadWave || 'sine',
            this.activeScore.leadDecay || 0.6,
            0.095,
            1800
          );
        }

        this.stepIndex += 1;
      };

      triggerCurrentStep();
      this.sequencerTimer = global.setInterval(triggerCurrentStep, stepMs);
    }

    stopSequencer() {
      if (this.sequencerTimer) {
        global.clearInterval(this.sequencerTimer);
        this.sequencerTimer = null;
      }
    }

    stopMusicNodes() {
      this.stopSequencer();
      this.activeMusicNodes.forEach((node) => {
        try {
          if (typeof node.stop === 'function') node.stop();
        } catch (_err) {
          // Node may already have stopped.
        }
      });
      this.activeMusicNodes.clear();
    }

    /**
     * Stop all active gameplay-scoped sound effects cleanly on pause, victory, failure, or screen exit.
     */
    stopGameplaySfx() {
      if (this.ctx && this.sfxGameplayGain) {
        const now = this.ctx.currentTime;
        this.sfxGameplayGain.gain.setTargetAtTime(0, now, 0.02);
      }
      this.activeGameplayNodes.forEach((node) => {
        try {
          if (typeof node.stop === 'function') node.stop();
        } catch (_err) {
          // Ignore already stopped nodes.
        }
      });
      this.activeGameplayNodes.clear();
    }

    /**
     * Full cleanup for screen teardown or reset.
     */
    cleanup() {
      this.stopMusicNodes();
      this.stopGameplaySfx();
      this.sfxCooldowns.clear();
    }

    playMusicTone(freq, waveType, duration, peakGain, cutoffHz) {
      if (!this.ctx || !this.musicTrackGain || this.ctx.state !== 'running') return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = waveType;
        osc.frequency.setValueAtTime(freq, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoffHz || 1400, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.028);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicTrackGain);

        this.activeMusicNodes.add(osc);
        osc.onended = () => {
          this.activeMusicNodes.delete(osc);
        };

        osc.start(now);
        osc.stop(now + duration + 0.03);
      } catch (_err) {
        // Ignore transient oscillator scheduling errors.
      }
    }

    /**
     * Trigger a cooldown-guarded sound effect routed to UI or gameplay bus.
     * @param {string} type
     * @param {object} [options]
     * @returns {boolean}
     */
    playSfx(type = 'button', options = {}) {
      if (!this.isSfxAudible()) return false;

      const isUiEvent =
        type === 'button' ||
        type === 'click' ||
        type === 'menu_nav' ||
        type === 'level_select' ||
        type === 'confirm' ||
        type === 'locked' ||
        type === 'victory' ||
        type === 'complete' ||
        type === 'failure';

      if (this.paused && !isUiEvent) {
        return false;
      }

      const cooldownMs = SFX_COOLDOWN_MS[type] || 0;
      const nowMs = Date.now();
      if (cooldownMs > 0) {
        const lastMs = this.sfxCooldowns.get(type) || 0;
        if (nowMs - lastMs < cooldownMs) {
          return false;
        }
        this.sfxCooldowns.set(type, nowMs);
      }

      this.playedSfxLog.push({ type, ts: nowMs });
      if (this.playedSfxLog.length > 48) {
        this.playedSfxLog.shift();
      }
      this.playedSfxCounts[type] = (this.playedSfxCounts[type] || 0) + 1;

      if (options.unlockOnGesture !== false && !this.ctx && isUiEvent) {
        this.unlock();
      }
      if (!this.ctx || this.ctx.state !== 'running') {
        return false;
      }

      const targetBus = isUiEvent ? this.sfxUiGain : this.sfxGameplayGain;
      if (!targetBus) return false;

      try {
        const now = this.ctx.currentTime;
        switch (type) {
          case 'button':
          case 'click':
            this.triggerTone(targetBus, 'sine', 640, 480, 0.075, 0.14, !isUiEvent);
            break;

          case 'menu_nav':
            this.triggerTone(targetBus, 'sine', 420, 620, 0.11, 0.12, false);
            break;

          case 'level_select':
            this.triggerTone(targetBus, 'triangle', 480, 720, 0.12, 0.14, false);
            this.triggerTone(targetBus, 'sine', 960, 960, 0.09, 0.07, false, 0.03);
            break;

          case 'confirm':
            this.triggerTone(targetBus, 'sine', 520, 780, 0.14, 0.15, false);
            break;

          case 'locked':
            this.triggerTone(targetBus, 'triangle', 190, 128, 0.13, 0.16, false);
            break;

          case 'barge_move': {
            const intensity = clamp(Number(options.intensity || 0.45), 0.15, 1);
            this.triggerTone(
              targetBus,
              'triangle',
              68 + intensity * 24,
              58 + intensity * 16,
              0.2,
              0.085 * intensity,
              true
            );
            break;
          }

          case 'water_splash': {
            const splashVol = clamp(Number(options.intensity || 0.6), 0.2, 1) * 0.12;
            this.triggerNoiseBurst(targetBus, 0.18, 920, 1.3, splashVol, true);
            break;
          }

          case 'capstan_activate':
            this.triggerTone(targetBus, 'triangle', 340, 520, 0.1, 0.15, true);
            this.triggerTone(targetBus, 'sine', 680, 860, 0.12, 0.1, true, 0.03);
            break;

          case 'chain_connect':
            this.triggerTone(targetBus, 'square', 280, 420, 0.08, 0.08, true);
            this.triggerTone(targetBus, 'sine', 840, 1120, 0.16, 0.13, true, 0.025);
            break;

          case 'chain_disconnect':
            this.triggerTone(targetBus, 'sine', 740, 340, 0.14, 0.12, true);
            break;

          case 'haul_start':
            this.triggerTone(targetBus, 'sawtooth', 145, 220, 0.14, 0.08, true);
            this.triggerTone(targetBus, 'triangle', 290, 360, 0.16, 0.11, true, 0.03);
            break;

          case 'haul_stop':
            this.triggerTone(targetBus, 'triangle', 260, 140, 0.12, 0.1, true);
            break;

          case 'checkpoint':
            this.triggerTone(targetBus, 'sine', 587.33, 587.33, 0.18, 0.16, true);
            this.triggerTone(targetBus, 'sine', 880.0, 880.0, 0.24, 0.14, true, 0.07);
            break;

          case 'combo': {
            const step = clamp(Number(options.comboCount || 1), 1, 8);
            const root = 523.25 * Math.pow(1.06, step - 1);
            this.triggerTone(targetBus, 'sine', root, root * 1.25, 0.16, 0.13, true);
            break;
          }

          case 'timer_warning': {
            const urgent = Boolean(options.urgent);
            this.triggerTone(
              targetBus,
              'sine',
              urgent ? 880 : 720,
              urgent ? 880 : 680,
              0.08,
              urgent ? 0.14 : 0.095,
              true
            );
            if (urgent) {
              this.triggerTone(targetBus, 'sine', 1046.5, 1046.5, 0.08, 0.12, true, 0.12);
            }
            break;
          }

          case 'tension_warning':
            this.triggerTone(targetBus, 'triangle', 690, 760, 0.14, 0.1, true);
            break;

          case 'collision':
            this.triggerTone(targetBus, 'sine', 120, 48, 0.24, 0.22, true);
            this.triggerNoiseBurst(targetBus, 0.16, 1450, 1.0, 0.12, true);
            break;

          case 'current_strong':
            this.triggerNoiseBurst(targetBus, 0.28, 480, 0.9, 0.09, true);
            break;

          case 'victory':
          case 'complete':
            this.triggerTone(targetBus, 'sine', 523.25, 523.25, 0.18, 0.16, false);
            this.triggerTone(targetBus, 'sine', 659.25, 659.25, 0.2, 0.16, false, 0.08);
            this.triggerTone(targetBus, 'sine', 783.99, 1046.5, 0.34, 0.18, false, 0.16);
            break;

          case 'failure':
            this.triggerTone(targetBus, 'triangle', 261.63, 233.08, 0.26, 0.16, false);
            this.triggerTone(targetBus, 'sine', 196.0, 146.83, 0.38, 0.18, false, 0.16);
            break;

          default:
            this.triggerTone(targetBus, 'sine', 600, 460, 0.08, 0.12, !isUiEvent);
            break;
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    /**
     * Backward-compatible alias used by Phases 01-14 UI & notification cues.
     */
    playUiCue(type = 'click', options = {}) {
      return this.playSfx(type, options);
    }

    triggerTone(bus, wave, startHz, endHz, duration, peakGain, trackGameplay, delay = 0) {
      if (!this.ctx || !bus) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(20, startHz), now);
      if (endHz !== startHz) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(bus);

      if (trackGameplay) {
        this.activeGameplayNodes.add(osc);
        osc.onended = () => {
          this.activeGameplayNodes.delete(osc);
        };
      }

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    triggerNoiseBurst(bus, duration, centerHz, qVal, peakGain, trackGameplay) {
      if (!this.ctx || !bus) return;
      const buffer = this.getOrCreateNoiseBuffer(1.5);
      if (!buffer) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(centerHz, now);
      filter.Q.setValueAtTime(qVal, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);

      if (trackGameplay) {
        this.activeGameplayNodes.add(src);
        src.onended = () => {
          this.activeGameplayNodes.delete(src);
        };
      }

      src.start(now);
      src.stop(now + duration + 0.02);
    }

    getSnapshot() {
      return {
        unlocked: this.unlocked,
        contextState: this.ctx ? this.ctx.state : 'uninitialized',
        currentTrack: this.currentTrack,
        trackLabel: this.activeScore ? this.activeScore.label : null,
        paused: this.paused,
        masterEnabled: this.isMasterEnabled(),
        musicEnabled: this.settings.musicEnabled !== false,
        sfxEnabled: this.settings.sfxEnabled !== false,
        musicVolume: this.getEffectiveMusicVolume(),
        sfxVolume: clamp(Number(this.settings.sfxVolume ?? 0.7), 0, 1),
        availableTracks: Object.keys(MUSIC_SCORES),
      };
    }
  }

  AudioManager.MUSIC_SCORES = MUSIC_SCORES;
  FjordHauler.AudioManager = AudioManager;
})(window);
