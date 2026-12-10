/**
 * Fjord Hauler - User Interface Controller
 * Separates DOM rendering, modal management, button interactions, and HUD updates
 * from core game engine logic.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG, GAME_STATES, HudNotificationManager } = FjordHauler;

  /**
   * Format seconds as MM:SS for HUD and channel briefings.
   * @param {number} totalSeconds
   * @returns {string}
   */
  function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.ceil(totalSeconds));
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  /**
   * Build unique inline SVG glacier-themed artwork for each level card.
   * @param {string} variant
   * @returns {string}
   */
  function createLevelIllustrationSvg(variant) {
    const scenes = {
      'frozen-passage': `
        <svg class="level-illustration-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="fp-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#04101B" />
              <stop offset="65%" stop-color="#0D3652" />
              <stop offset="100%" stop-color="#277996" />
            </linearGradient>
            <linearGradient id="fp-water" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0C5D78" />
              <stop offset="100%" stop-color="#061D2F" />
            </linearGradient>
          </defs>
          <rect width="320" height="86" fill="url(#fp-sky)" />
          <circle cx="246" cy="28" r="10" fill="#EAF8FC" fill-opacity="0.22" />
          <circle cx="249" cy="27" r="8" fill="#072236" />
          <path d="M0 32 Q80 14 160 28 T320 22 L320 50 Q220 38 140 50 T0 44 Z" fill="#79CFE5" fill-opacity="0.12" />
          <path d="M0 86 L0 36 L44 52 L84 26 L124 86 Z" fill="#0A273D" />
          <path d="M84 26 L124 86 L96 86 L74 44 Z" fill="#BCE8F4" fill-opacity="0.34" />
          <path d="M196 86 L236 28 L276 50 L320 32 L320 86 Z" fill="#092236" />
          <path d="M236 28 L276 50 L248 64 L222 46 Z" fill="#EAF8FC" fill-opacity="0.3" />
          <rect y="84" width="320" height="56" fill="url(#fp-water)" />
          <path d="M132 84 L188 84 L224 140 L96 140 Z" fill="#79CFE5" fill-opacity="0.16" />
          <ellipse cx="122" cy="110" rx="18" ry="4" fill="#EAF8FC" fill-opacity="0.28" />
          <ellipse cx="198" cy="122" rx="24" ry="5" fill="#79CFE5" fill-opacity="0.24" />
          <path d="M110 98 L128 98 M188 104 L208 104 M138 128 L182 128" stroke="#EAF8FC" stroke-opacity="0.35" stroke-width="1.4" stroke-linecap="round" />
        </svg>`,

      'glacier-crossing': `
        <svg class="level-illustration-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="gc-sky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#051321" />
              <stop offset="100%" stop-color="#144D6B" />
            </linearGradient>
            <linearGradient id="gc-ice" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#EAF8FC" />
              <stop offset="55%" stop-color="#79CFE5" />
              <stop offset="100%" stop-color="#0E5B78" />
            </linearGradient>
          </defs>
          <rect width="320" height="88" fill="url(#gc-sky)" />
          <path d="M0 16 L66 10 L108 42 L134 88 L0 88 Z" fill="url(#gc-ice)" fill-opacity="0.88" />
          <path d="M66 10 L82 88 L46 88 L36 36 Z" fill="#0B435C" fill-opacity="0.48" />
          <path d="M214 88 L252 38 L290 52 L320 26 L320 88 Z" fill="#0A283F" />
          <path d="M252 38 L290 52 L264 68 L238 56 Z" fill="#79CFE5" fill-opacity="0.42" />
          <rect y="86" width="320" height="54" fill="#07314A" />
          <polygon points="78,108 122,102 134,114 96,120 72,114" fill="#EAF8FC" fill-opacity="0.82" />
          <polygon points="72,114 96,120 134,114 134,119 96,125 72,119" fill="#4B9EB8" />
          <polygon points="184,96 220,93 232,101 196,105" fill="#BCE8F4" fill-opacity="0.72" />
          <polygon points="148,124 196,119 212,130 162,134" fill="#EAF8FC" fill-opacity="0.68" />
        </svg>`,

      'stormy-fjord': `
        <svg class="level-illustration-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="sf-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#030B14" />
              <stop offset="60%" stop-color="#0B273D" />
              <stop offset="100%" stop-color="#1A5570" />
            </linearGradient>
          </defs>
          <rect width="320" height="90" fill="url(#sf-sky)" />
          <path d="M0 24 Q60 10 120 24 T240 20 T320 28 L320 0 L0 0 Z" fill="#79CFE5" fill-opacity="0.1" />
          <path d="M0 88 L36 40 L74 62 L118 28 L158 88 Z" fill="#061929" />
          <path d="M180 88 L226 32 L268 58 L320 24 L320 88 Z" fill="#051624" />
          <rect y="84" width="320" height="56" fill="#062B41" />
          <path d="M0 96 Q26 86 52 96 T104 96 T156 96 T208 96 T260 96 T320 96 L320 140 L0 140 Z" fill="#094661" />
          <path d="M0 112 Q32 98 64 112 T128 112 T192 112 T256 112 T320 112 L320 140 L0 140 Z" fill="#073149" />
          <path d="M18 106 Q36 99 54 106 M140 108 Q162 100 184 108 M236 120 Q262 111 288 120" stroke="#EAF8FC" stroke-opacity="0.55" stroke-width="1.8" fill="none" stroke-linecap="round" />
          <g stroke="#EAF8FC" stroke-opacity="0.32" stroke-width="1.1" stroke-linecap="round">
            <line x1="42" y1="14" x2="24" y2="38" />
            <line x1="98" y1="20" x2="78" y2="48" />
            <line x1="168" y1="12" x2="148" y2="42" />
            <line x1="234" y1="18" x2="212" y2="48" />
            <line x1="286" y1="26" x2="266" y2="54" />
          </g>
        </svg>`,

      'iceberg-maze': `
        <svg class="level-illustration-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="im-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#051320" />
              <stop offset="100%" stop-color="#17526E" />
            </linearGradient>
          </defs>
          <rect width="320" height="82" fill="url(#im-sky)" />
          <rect y="80" width="320" height="60" fill="#07334B" />
          <polygon points="18,96 48,34 80,96" fill="#BCE8F4" fill-opacity="0.72" />
          <polygon points="48,34 80,96 58,96" fill="#3E8CA6" />
          <polygon points="116,92 146,24 184,92" fill="#EAF8FC" fill-opacity="0.88" />
          <polygon points="146,24 184,92 156,92" fill="#5DB2CB" />
          <polygon points="234,96 266,30 302,96" fill="#BCE8F4" fill-opacity="0.78" />
          <polygon points="266,30 302,96 276,96" fill="#2B7591" />
          <polygon points="62,126 98,66 132,126" fill="#EAF8FC" fill-opacity="0.82" />
          <polygon points="98,66 132,126 106,126" fill="#4B9EB8" />
          <polygon points="182,128 214,72 252,128" fill="#D5F3FA" fill-opacity="0.8" />
          <polygon points="214,72 252,128 224,128" fill="#37849E" />
          <rect y="118" width="320" height="22" fill="#04192A" fill-opacity="0.45" />
        </svg>`,

      'final-haul': `
        <svg class="level-illustration-svg" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="fh-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#030A13" />
              <stop offset="55%" stop-color="#0A2740" />
              <stop offset="100%" stop-color="#125573" />
            </linearGradient>
            <radialGradient id="fh-beacon" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#EAF8FC" stop-opacity="0.95" />
              <stop offset="35%" stop-color="#79CFE5" stop-opacity="0.48" />
              <stop offset="100%" stop-color="#79CFE5" stop-opacity="0" />
            </radialGradient>
          </defs>
          <rect width="320" height="88" fill="url(#fh-sky)" />
          <path d="M12 22 C72 6 124 38 188 18 C242 2 282 28 314 14 L314 48 C258 58 206 30 148 48 C92 62 46 38 12 52 Z" fill="#79CFE5" fill-opacity="0.22" />
          <path d="M0 88 L0 26 L56 48 L104 16 L138 88 Z" fill="#061829" />
          <path d="M104 16 L138 88 L110 88 L92 38 Z" fill="#79CFE5" fill-opacity="0.34" />
          <path d="M182 88 L218 20 L264 46 L320 22 L320 88 Z" fill="#051422" />
          <path d="M218 20 L264 46 L232 62 L204 42 Z" fill="#EAF8FC" fill-opacity="0.28" />
          <rect x="155" y="56" width="10" height="30" fill="#103652" />
          <circle cx="160" cy="54" r="24" fill="url(#fh-beacon)" />
          <circle cx="160" cy="54" r="3.2" fill="#EAF8FC" />
          <rect y="86" width="320" height="54" fill="#05253A" />
          <path d="M148 86 L172 86 L204 140 L116 140 Z" fill="#79CFE5" fill-opacity="0.2" />
          <path d="M134 106 L186 106 M124 122 L196 122" stroke="#EAF8FC" stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round" />
        </svg>`,
    };

    return scenes[variant] || scenes['frozen-passage'];
  }

  /**
   * Build 5-segment difficulty meter markup.
   * @param {number} tier
   * @returns {string}
   */
  function createDifficultyPips(tier) {
    const safeTier = Math.max(1, Math.min(5, Number(tier) || 1));
    let html = '<span class="difficulty-pips" aria-hidden="true">';
    for (let i = 1; i <= 5; i += 1) {
      html += `<span class="difficulty-pip${i <= safeTier ? ' is-filled' : ''}"></span>`;
    }
    html += '</span>';
    return html;
  }
  /**
   * Format integer score values with locale-safe separators or zero-padded HUD display.
   * @param {number} value
   * @param {boolean} [padHud]
   * @returns {string}
   */
  function formatScore(value, padHud = false) {
    const safe = Math.max(0, Math.round(value));
    return padHud ? String(safe).padStart(4, '0') : safe.toLocaleString('en-US');
  }

  class UIController {
    /**
     * @param {FjordHauler.GameEngine} engine
     */
    constructor(engine) {
      this.engine = engine;
      this.appShell = document.getElementById('app');
      this.toastRegion = document.getElementById('toast-region');
      this.activeModal = null;
      this.toastTimer = null;

      this.screens = {
        [GAME_STATES.MENU]: document.getElementById('view-menu'),
        [GAME_STATES.LEVEL_SELECT]: document.getElementById('view-level-select'),
        [GAME_STATES.READY]: document.getElementById('view-ready'),
        [GAME_STATES.PLAYING]: document.getElementById('view-playing'),
        [GAME_STATES.PAUSED]: document.getElementById('view-paused'),
        [GAME_STATES.LEVEL_COMPLETE]: document.getElementById('view-level-complete'),
        [GAME_STATES.GAME_OVER]: document.getElementById('view-game-over'),
      };

      this.modals = {
        howToPlay: document.getElementById('modal-how-to-play'),
        settings: document.getElementById('modal-settings'),
      };

      this.dom = {
        menuProgressPill: document.getElementById('menu-progress-pill'),
        menuProgressText: document.getElementById('menu-progress-text'),
        transitionVeil: document.getElementById('channel-transition-veil'),
        levelSelectBtn: document.getElementById('btn-level-select'),
        levelSelectBadge: document.getElementById('level-select-badge'),
        levelCardsGrid: document.getElementById('level-cards-grid'),
        levelProgressText: document.getElementById('level-progress-text'),
        levelProgressFill: document.getElementById('level-progress-fill'),
        levelProgressBar: document.getElementById('level-progress-bar'),
        expeditionCompleteBadge: document.getElementById('expedition-complete-badge'),
        soundButtons: Array.from(document.querySelectorAll('[data-action="toggle-sound"]')),

        readyCode: document.getElementById('ready-channel-code'),
        readyName: document.getElementById('ready-channel-name'),
        readyDesc: document.getElementById('ready-channel-desc'),
        readyDifficulty: document.getElementById('ready-difficulty'),
        readyTime: document.getElementById('ready-time'),
        readyBarges: document.getElementById('ready-barges'),
        readyTarget: document.getElementById('ready-target'),
        readyBrief: document.getElementById('ready-channel-brief'),
        readyBackBtn: document.getElementById('btn-ready-back'),

        completePanel: document.getElementById('complete-panel'),
        completeEyebrow: document.getElementById('complete-eyebrow'),
        completeLevelName: document.getElementById('complete-level-name'),
        completeTitle: document.getElementById('complete-title'),
        completeSubtitle: document.getElementById('complete-subtitle'),
        completeStars: document.getElementById('complete-stars'),
        completeRatingLabel: document.getElementById('complete-rating-label'),
        completeAchievementPill: document.getElementById('complete-achievement-pill'),
        completeVictoryBanner: document.getElementById('complete-victory-banner'),
        completeTotalScore: document.getElementById('complete-total-score'),
        completeTotalStars: document.getElementById('complete-total-stars'),
        completeScore: document.getElementById('complete-score'),
        completeNewBest: document.getElementById('complete-new-best'),
        completeBestScore: document.getElementById('complete-best-score'),
        completeCombo: document.getElementById('complete-combo'),
        completeTime: document.getElementById('complete-time'),
        completeTimeLeft: document.getElementById('complete-time-left'),
        nextLevelBtn: document.getElementById('btn-next-level'),
        playAgainBtn: document.getElementById('btn-play-again'),

        hudChannel: document.getElementById('hud-channel'),
        hudDifficulty: document.getElementById('hud-difficulty'),
        hudTimerMetric: document.getElementById('hud-timer-metric'),
        hudTimer: document.getElementById('hud-timer'),
        hudTimerStateTag: document.getElementById('hud-timer-state-tag'),
        hudTimeBonus: document.getElementById('hud-time-bonus'),
        hudScore: document.getElementById('hud-score'),
        hudComboMetric: document.getElementById('hud-combo-metric'),
        hudCombo: document.getElementById('hud-combo'),
        hudMultiplier: document.getElementById('hud-multiplier'),
        hudCheckpoints: document.getElementById('hud-checkpoints'),
        hudCheckpointName: document.getElementById('hud-checkpoint-name'),
        hudEventBanner: document.getElementById('hud-event-banner'),
        hudEventTitle: document.getElementById('hud-event-title'),
        hudEventDetail: document.getElementById('hud-event-detail'),
        hudNotifications: document.getElementById('hud-notifications'),
        pauseChannelMeta: document.getElementById('pause-channel-meta'),
        pauseScore: document.getElementById('pause-score'),
        pauseTime: document.getElementById('pause-time'),
        pauseCheckpoints: document.getElementById('pause-checkpoints'),
        gameoverLevelName: document.getElementById('gameover-level-name'),
        gameoverReason: document.getElementById('gameover-reason'),
        gameoverScore: document.getElementById('gameover-score'),
        gameoverBestScore: document.getElementById('gameover-best-score'),
        gameoverCombo: document.getElementById('gameover-combo'),
        gameoverCheckpoints: document.getElementById('gameover-checkpoints'),
        hudRigChip: document.getElementById('hud-rig-chip'),
        hudRigName: document.getElementById('hud-rig-name'),
        hudRigStatus: document.getElementById('hud-rig-status'),
        hudTensionMetric: document.getElementById('hud-tension-metric'),
        hudTensionBadge: document.getElementById('hud-tension-badge'),
        hudTensionValue: document.getElementById('hud-tension-value'),
        hudTensionFill: document.getElementById('hud-tension-fill'),
        hudHaulMetric: document.getElementById('hud-haul-metric'),
        hudHaulStatus: document.getElementById('hud-haul-status'),
        hudHaulProgress: document.getElementById('hud-haul-progress'),
        hudHaulFill: document.getElementById('hud-haul-fill'),
        hudObstacleMetric: document.getElementById('hud-obstacle-metric'),
        hudObstacleStatus: document.getElementById('hud-obstacle-status'),
        hudCurrentMetric: document.getElementById('hud-current-metric'),
        hudCurrentArrow: document.getElementById('hud-current-arrow'),
        hudCurrentLabel: document.getElementById('hud-current-label'),
        hudWeatherLabel: document.getElementById('hud-weather-label'),
        haulBtn: document.getElementById('btn-haul'),
        rigInteractBtn: document.getElementById('btn-rig-interact'),
        disconnectChainBtn: document.getElementById('btn-disconnect-chain'),
        controlTutorial: document.getElementById('control-tutorial'),
        touchHelmControls: document.getElementById('touch-helm-controls'),

        settingSoundEnabled: document.getElementById('setting-sound-enabled'),
        settingMusicEnabled: document.getElementById('setting-music-enabled'),
        settingMusicVolume: document.getElementById('setting-music-volume'),
        settingMusicValue: document.getElementById('setting-music-value'),
        settingSfxEnabled: document.getElementById('setting-sfx-enabled'),
        settingSfxVolume: document.getElementById('setting-sfx-volume'),
        settingSfxValue: document.getElementById('setting-sfx-value'),
        settingSnowDensity: document.getElementById('setting-snow-density'),
        settingReducedMotion: document.getElementById('setting-reduced-motion'),
      };
    }

    init() {
      this.tutorialDismissTimer = null;
      this.eventBannerTimer = null;
      this.timeBonusTimer = null;
      this.lastComboCount = 0;
      this.lastScoreValue = 0;
      this.wasHighTension = false;
      this.notifications = HudNotificationManager
        ? new HudNotificationManager({
            bannerEl: this.dom.hudEventBanner,
            bannerTitleEl: this.dom.hudEventTitle,
            bannerDetailEl: this.dom.hudEventDetail,
            stackEl: this.dom.hudNotifications,
            audio: this.engine.audio,
          })
        : null;
      this.engine.input.init(this.dom.touchHelmControls);
      this.engine.input.setOnFirstInput(() => this.handleFirstControlInput());
      this.engine.input.setOnInteract(() => this.handleRigInteract());
      this.engine.input.setOnDisconnect(() => this.handleDisconnectChain());
      this.bindActionDelegation();
      this.bindSettingsControls();
      this.bindKeyboardShortcuts();
      this.bindEngineEvents();
      this.renderLevelCards();
      this.syncProgressUI(this.engine.getProgress());
      this.syncSettingsUI(this.engine.getSettings());
    }

    bindActionDelegation() {
      const unlockOnce = () => {
        this.engine.audio.unlock();
      };
      document.addEventListener('pointerdown', unlockOnce, { passive: true });
      document.addEventListener('keydown', unlockOnce, { passive: true });

      document.addEventListener('click', (event) => {
        // Unlock Web Audio cleanly on first click anywhere
        this.engine.audio.unlock();

        // Close modal when clicking directly on the dark backdrop
        if (this.activeModal && event.target === this.activeModal) {
          this.engine.audio.playUiCue('click');
          this.closeModal();
          return;
        }

        const trigger = event.target.closest('[data-action]');
        if (!trigger) return;

        const action = trigger.getAttribute('data-action');
        this.handleAction(action, trigger);
      });
    }

    /**
     * Centralized screen navigation helper to avoid duplicate transition logic.
     * @param {string} state
     * @param {{ origin?: string }} [options]
     */
    navigateTo(state, options) {
      this.closeModal();
      if (state === GAME_STATES.LEVEL_SELECT) {
        this.renderLevelCards();
      }
      this.engine.setState(state, options);
    }

    /**
     * Dispatch UI actions cleanly to engine state transitions or modal handlers.
     * @param {string} action
     * @param {HTMLElement} trigger
     */
    handleAction(action, trigger) {
      switch (action) {
        case 'play':
          this.engine.audio.playUiCue('confirm');
          this.navigateTo(GAME_STATES.READY, { origin: GAME_STATES.MENU });
          break;

        case 'level-select':
          this.engine.audio.playSfx('menu_nav');
          this.navigateTo(GAME_STATES.LEVEL_SELECT);
          break;

        case 'select-level': {
          const levelId = Number(trigger.getAttribute('data-level-id'));
          this.closeModal();
          if (this.engine.launchLevel(levelId, GAME_STATES.LEVEL_SELECT)) {
            this.engine.audio.playSfx('level_select');
          } else {
            this.handleLockedLevelFeedback(levelId, trigger);
          }
          break;
        }

        case 'locked-level': {
          const levelId = Number(trigger.getAttribute('data-level-id'));
          this.handleLockedLevelFeedback(levelId, trigger);
          break;
        }

        case 'how-to-play':
          this.engine.audio.playUiCue('click');
          this.openModal(this.modals.howToPlay);
          break;

        case 'settings':
          this.engine.audio.playUiCue('click');
          this.openModal(this.modals.settings);
          break;

        case 'close-modal':
          this.engine.audio.playUiCue('click');
          this.closeModal();
          break;

        case 'toggle-sound': {
          const enabled = this.engine.toggleSound();
          this.showToast(enabled ? 'Audio enabled.' : 'Audio muted.');
          break;
        }

        case 'reset-settings':
          this.engine.resetSettingsToDefaults();
          this.engine.audio.playUiCue('click');
          this.showToast('Settings restored to defaults.');
          break;

        case 'reset-progress':
          this.engine.resetProgress();
          this.renderLevelCards();
          this.engine.audio.playUiCue('click');
          this.showToast('Expedition progress reset.');
          break;

        case 'play-again':
          this.closeModal();
          if (this.engine.launchLevel(CONFIG.levels[0].id, GAME_STATES.MENU)) {
            this.engine.audio.playUiCue('confirm');
          }
          break;

        case 'start-playing':
          this.engine.audio.playUiCue('confirm');
          this.navigateTo(GAME_STATES.PLAYING);
          break;

        case 'dismiss-tutorial':
          this.engine.audio.playUiCue('click');
          this.dismissControlTutorial(true);
          break;

        case 'interact-rig':
          this.handleRigInteract();
          break;

        case 'disconnect-chain':
          this.handleDisconnectChain();
          break;

        case 'complete-level': {
          this.engine.completeCurrentLevel();
          break;
        }

        case 'pause':
          this.engine.audio.playUiCue('click');
          this.navigateTo(GAME_STATES.PAUSED);
          break;

        case 'resume':
          this.engine.audio.playUiCue('confirm');
          this.navigateTo(GAME_STATES.PLAYING);
          break;

        case 'restart':
          this.engine.audio.playUiCue('click');
          this.navigateTo(GAME_STATES.READY);
          break;

        case 'next-level': {
          const current = this.engine.getSelectedLevel();
          const nextId = current.id + 1;
          if (this.engine.launchLevel(nextId, GAME_STATES.LEVEL_SELECT)) {
            this.engine.audio.playUiCue('confirm');
          } else {
            this.engine.audio.playUiCue('click');
            this.navigateTo(GAME_STATES.LEVEL_SELECT);
          }
          break;
        }

        case 'back':
          this.engine.audio.playUiCue('click');
          this.closeModal();
          this.engine.navigateBack();
          break;

        case 'back-menu':
          this.engine.audio.playUiCue('click');
          this.navigateTo(GAME_STATES.MENU);
          break;

        default:
          break;
      }
    }

    handleLockedLevelFeedback(levelId, trigger) {
      this.engine.audio.playUiCue('locked');
      const card = trigger.closest('.level-card') || trigger;
      this.triggerLockedFeedback(card);
      const prevLevel = Math.max(1, (Number(levelId) || 2) - 1);
      this.showToast(`Level ${levelId} is locked. Complete Level ${prevLevel} to unlock.`);
    }

    bindSettingsControls() {
      const {
        settingSoundEnabled,
        settingMusicEnabled,
        settingMusicVolume,
        settingSfxEnabled,
        settingSfxVolume,
        settingSnowDensity,
      } = this.dom;

      if (settingSoundEnabled) {
        settingSoundEnabled.addEventListener('change', (e) => {
          this.engine.updateSettings({ enabled: e.target.checked });
          if (e.target.checked) {
            this.engine.audio.playSfx('confirm');
          }
        });
      }

      if (settingMusicEnabled) {
        settingMusicEnabled.addEventListener('change', (e) => {
          this.engine.updateSettings({ musicEnabled: e.target.checked });
          this.engine.audio.playSfx('click');
        });
      }

      if (settingMusicVolume) {
        settingMusicVolume.addEventListener('input', (e) => {
          const value = Number(e.target.value) / 100;
          this.engine.updateSettings({ musicVolume: value, ambientVolume: value });
        });
      }

      if (settingSfxEnabled) {
        settingSfxEnabled.addEventListener('change', (e) => {
          this.engine.updateSettings({ sfxEnabled: e.target.checked });
          if (e.target.checked) {
            this.engine.audio.playSfx('confirm');
          }
        });
      }

      if (settingSfxVolume) {
        settingSfxVolume.addEventListener('input', (e) => {
          const value = Number(e.target.value) / 100;
          this.engine.updateSettings({ sfxVolume: value });
        });
      }

      if (settingSnowDensity) {
        settingSnowDensity.addEventListener('change', (e) => {
          this.engine.updateSettings({ snowDensity: e.target.value });
          this.engine.audio.playSfx('click');
        });
      }

      if (this.dom.settingReducedMotion) {
        this.dom.settingReducedMotion.addEventListener('change', (e) => {
          this.engine.updateSettings({ reducedMotion: e.target.checked });
          this.engine.audio.playSfx('click');
        });
      }
    }

    bindKeyboardShortcuts() {
      document.addEventListener('keydown', (event) => {
        const tag = event.target && event.target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
          if (event.key === 'Escape' && this.activeModal) {
            this.closeModal();
          }
          return;
        }

        if (event.key === 'Escape') {
          if (this.activeModal) {
            this.closeModal();
            return;
          }

          if (this.engine.state === GAME_STATES.PLAYING) {
            this.engine.setState(GAME_STATES.PAUSED);
          } else if (
            this.engine.state === GAME_STATES.PAUSED ||
            this.engine.state === GAME_STATES.READY ||
            this.engine.state === GAME_STATES.LEVEL_SELECT
          ) {
            this.engine.navigateBack();
          }
        } else if (event.key === 'p' || event.key === 'P') {
          if (this.activeModal) return;
          if (this.engine.state === GAME_STATES.PLAYING) {
            this.engine.setState(GAME_STATES.PAUSED);
          } else if (this.engine.state === GAME_STATES.PAUSED) {
            this.engine.setState(GAME_STATES.PLAYING);
          }
        } else if (event.key === 'm' || event.key === 'M') {
          const enabled = this.engine.toggleSound();
          this.showToast(enabled ? 'Audio enabled.' : 'Audio muted.');
        }
      });
    }

    bindEngineEvents() {
      this.engine.on('stateChange', ({ prev, next, level, navigationOrigin, completion, failure, gameOverReason }) => {
        if (next === GAME_STATES.PLAYING && prev === GAME_STATES.READY && this.dom.transitionVeil) {
          this.dom.transitionVeil.classList.remove('is-flashing');
          void this.dom.transitionVeil.offsetWidth;
          this.dom.transitionVeil.classList.add('is-flashing');
        }
        this.syncScreenState(next, level, navigationOrigin, completion, gameOverReason, failure);
      });

      this.engine.on('progressionEvent', (evt) => {
        this.handleProgressionEvent(evt);
      });

      this.engine.on('obstacleEvent', (evt) => {
        this.handleObstacleEvent(evt);
      });

      this.engine.on('weatherEvent', (evt) => {
        this.handleWeatherEvent(evt);
      });

      this.engine.on('settingsChange', (settings) => {
        this.syncSettingsUI(settings);
      });

      this.engine.on('hudUpdate', (snapshot) => {
        this.syncHud(snapshot);
      });

      this.engine.on('progressChange', (progress) => {
        this.syncProgressUI(progress);
      });
    }

    syncScreenState(state, level, navigationOrigin, completion, gameOverReason, failure = null) {
      this.appShell.setAttribute('data-state', state);

      Object.entries(this.screens).forEach(([screenState, element]) => {
        if (!element) return;

        // Keep PLAYING HUD visible underneath overlay states (PAUSED, LEVEL_COMPLETE, GAME_OVER)
        const isOverlayActive =
          state === GAME_STATES.PAUSED ||
          state === GAME_STATES.LEVEL_COMPLETE ||
          state === GAME_STATES.GAME_OVER;

        const shouldShow =
          screenState === state || (isOverlayActive && screenState === GAME_STATES.PLAYING);

        element.hidden = !shouldShow;
        element.classList.toggle('ui-screen--active', shouldShow);
      });

      if (state === GAME_STATES.LEVEL_SELECT) {
        this.renderLevelCards();
      } else if (state === GAME_STATES.READY && level) {
        this.populateReadyBriefing(level, navigationOrigin);
      } else if (state === GAME_STATES.PLAYING) {
        this.syncControlTutorial();
      } else if (state === GAME_STATES.PAUSED && level) {
        this.populatePauseSummary(level);
      } else if (state === GAME_STATES.LEVEL_COMPLETE) {
        this.populateLevelComplete(completion, level);
        if (this.notifications) {
          this.notifications.push({
            key: 'level_completed',
            title: 'Channel Completed',
            detail: level ? `${level.code} · ${formatScore((completion && completion.score) || this.engine.score)} pts` : 'Berth secured',
            tone: 'checkpoint',
            bannerOnly: false,
          });
        }
      } else if (state === GAME_STATES.GAME_OVER) {
        this.populateGameOver(failure, level, gameOverReason);
        const reason =
          (failure && failure.reason) ||
          gameOverReason ||
          'Time expired before clearing all fjord checkpoints.';
        if (this.notifications) {
          this.notifications.push({
            key: 'game_over',
            title: 'Voyage Failed',
            detail: reason,
            tone: 'danger',
            bannerOnly: false,
          });
        }
      }

      if (state !== GAME_STATES.PLAYING) {
        this.wasHighTension = false;
        if (this.dom.controlTutorial) {
          this.dom.controlTutorial.hidden = true;
        }
        if (this.notifications) {
          this.notifications.clearAll();
        } else if (this.dom.hudEventBanner) {
          this.dom.hudEventBanner.hidden = true;
        }
        if (this.dom.hudTimeBonus) {
          this.dom.hudTimeBonus.hidden = true;
          this.dom.hudTimeBonus.classList.remove('is-flashing');
        }
      }
    }

    populatePauseSummary(level) {
      const snap = this.engine.getHudSnapshot();
      if (this.dom.pauseChannelMeta && level) {
        this.dom.pauseChannelMeta.textContent = `LVL ${level.numberLabel} · ${level.name} (${level.difficulty})`;
      }
      if (this.dom.pauseScore) {
        this.dom.pauseScore.textContent = formatScore(snap.score, true);
      }
      if (this.dom.pauseTime) {
        this.dom.pauseTime.textContent = formatClock(snap.timerRemaining);
      }
      if (this.dom.pauseCheckpoints && snap.progression) {
        this.dom.pauseCheckpoints.textContent = `${snap.progression.completedCount || 0} / ${snap.progression.totalCount || 0}`;
      }
    }

    handleProgressionEvent(evt) {
      if (!evt) return;

      if (evt.type === 'checkpoint') {
        const cpLabel = evt.checkpoint ? `${evt.checkpoint.code} · ${evt.checkpoint.name}` : 'Checkpoint Cleared';
        const parts = [`+${evt.pointsEarned} pts`];
        if (evt.comboCount > 0) {
          parts.push(`${evt.comboCount}× Combo (${evt.comboMultiplier.toFixed(2)}×)`);
        }
        if (evt.timeBonus > 0) {
          parts.push(`+${evt.timeBonus}s`);
          this.flashTimeBonus(evt.timeBonus);
        }
        this.triggerComboPop();
        this.showEventBanner(cpLabel, parts.join(' · '), 'checkpoint');

        if (this.notifications) {
          if (evt.comboCount >= 2) {
            this.notifications.appendStackCard(
              'Combo Increased',
              `${evt.comboCount}× Streak · ${evt.comboMultiplier.toFixed(2)}× Multiplier`,
              'combo',
              2400
            );
          }
          if (evt.timeBonus > 0) {
            this.notifications.appendStackCard(
              'Time Bonus Earned',
              `+${evt.timeBonus}s added to channel timer`,
              'time',
              2400
            );
          }
        }
      } else if (evt.type === 'combo_reset') {
        const reasonMap = {
          unsafe_tension: 'Chain tension exceeded safe limit',
          disconnected_mid_haul: 'Disconnected chain mid-haul',
          streak_timeout: 'Hauling combo window expired',
        };
        const detail = reasonMap[evt.reason] || evt.reason || 'Haul sequence broken';
        this.lastComboCount = 0;
        this.showEventBanner('Combo Reset', detail, 'reset');
      }
    }

    handleObstacleEvent(evt) {
      if (!evt || evt.type !== 'iceberg_collision') return;
      const parts = [];
      if (evt.scorePenalty > 0) {
        parts.push(`-${evt.scorePenalty} pts`);
      } else {
        parts.push('Impact Brushed');
      }
      if (evt.previousCombo > evt.comboCount) {
        parts.push(`Combo ${evt.comboCount}× (${evt.comboMultiplier.toFixed(2)}×)`);
      } else {
        parts.push('Speed Reduced');
      }
      this.lastComboCount = evt.comboCount || 0;
      this.showEventBanner('Iceberg Collision', parts.join(' · '), 'warning');
    }

    handleWeatherEvent(evt) {
      if (!evt || evt.type !== 'strong_current_enter') return;
      this.showEventBanner(
        'Strong Current Zone',
        `${evt.zoneName} · ${evt.directionLabel} (${evt.strengthLabel})`,
        'warning'
      );
    }

    triggerComboPop() {
      const metric = this.dom.hudComboMetric;
      if (!metric) return;
      metric.classList.remove('is-popping');
      void metric.offsetWidth;
      metric.classList.add('is-popping');
    }

    flashTimeBonus(seconds) {
      const badge = this.dom.hudTimeBonus;
      if (!badge || seconds <= 0) return;
      if (this.timeBonusTimer) {
        global.clearTimeout(this.timeBonusTimer);
        this.timeBonusTimer = null;
      }
      badge.textContent = `+${seconds}s`;
      badge.hidden = false;
      badge.classList.remove('is-flashing');
      void badge.offsetWidth;
      badge.classList.add('is-flashing');
      this.timeBonusTimer = global.setTimeout(() => {
        this.timeBonusTimer = null;
        badge.classList.remove('is-flashing');
        badge.hidden = true;
      }, 1350);
    }

    showEventBanner(title, detail, tone = 'checkpoint', options = {}) {
      if (this.notifications) {
        return this.notifications.push({
          title,
          detail,
          tone,
          key: options.key,
          cooldownMs: options.cooldownMs,
          soundCue: options.soundCue || null,
          durationMs: options.durationMs || 2800,
        });
      }

      const { hudEventBanner, hudEventTitle, hudEventDetail } = this.dom;
      if (!hudEventBanner || !hudEventTitle || !hudEventDetail) return false;

      if (this.eventBannerTimer) {
        global.clearTimeout(this.eventBannerTimer);
        this.eventBannerTimer = null;
      }

      hudEventBanner.setAttribute('data-tone', tone);
      hudEventTitle.textContent = title;
      hudEventDetail.textContent = detail;
      hudEventBanner.hidden = false;

      this.eventBannerTimer = global.setTimeout(() => {
        this.eventBannerTimer = null;
        hudEventBanner.hidden = true;
      }, 2800);
      return true;
    }

    syncControlTutorial() {
      const tutorial = this.dom.controlTutorial;
      if (!tutorial) return;
      tutorial.hidden = this.engine.hasSeenControlTutorial();
    }

    handleFirstControlInput() {
      const tutorial = this.dom.controlTutorial;
      if (!tutorial || tutorial.hidden || this.tutorialDismissTimer) return;

      this.tutorialDismissTimer = global.setTimeout(() => {
        this.tutorialDismissTimer = null;
        this.dismissControlTutorial(true);
      }, 2800);
    }

    dismissControlTutorial(persist = true) {
      if (this.tutorialDismissTimer) {
        global.clearTimeout(this.tutorialDismissTimer);
        this.tutorialDismissTimer = null;
      }
      if (this.dom.controlTutorial) {
        this.dom.controlTutorial.hidden = true;
      }
      if (persist) {
        this.engine.markControlTutorialSeen();
      }
    }

    populateReadyBriefing(level, navigationOrigin) {
      this.dom.readyCode.textContent = `LEVEL ${level.numberLabel} · ${level.code}`;
      this.dom.readyName.textContent = level.name;
      this.dom.readyDesc.textContent = level.subtitle;
      this.dom.readyDifficulty.textContent = level.difficulty;
      this.dom.readyTime.textContent = formatClock(level.timeLimitSeconds);
      this.dom.readyBarges.textContent = String(level.bargeCount);
      this.dom.readyTarget.textContent = formatScore(level.targetScore);

      if (this.dom.readyBrief) {
        const presetLabel =
          (level.weatherPreset &&
            CONFIG.weatherPresets &&
            CONFIG.weatherPresets[level.weatherPreset] &&
            CONFIG.weatherPresets[level.weatherPreset].label) ||
          'Arctic Conditions';
        const cpCount = Array.isArray(level.checkpoints) ? level.checkpoints.length : 0;
        const rigCount = Array.isArray(level.rigs) ? level.rigs.length : 0;
        const bergCount = Array.isArray(level.icebergs) ? level.icebergs.length : 0;
        const routeNote = level.routeComplexity || 'Fairway Haul';
        this.dom.readyBrief.textContent = `${routeNote} · ${cpCount} Checkpoints · ${rigCount} Rigs · ${bergCount} Icebergs · ${presetLabel}`;
      }

      if (this.dom.readyBackBtn) {
        this.dom.readyBackBtn.textContent =
          navigationOrigin === GAME_STATES.LEVEL_SELECT
            ? '← Level Selection'
            : '← Main Menu';
      }
    }

    populateLevelComplete(completion, fallbackLevel) {
      const level = (completion && completion.completedLevel) || fallbackLevel;
      const progress = this.engine.getProgress();
      const gameCompleted = completion ? completion.gameCompleted : this.engine.isGameCompleted();
      const score = completion ? completion.score : this.engine.score;
      const bestScore =
        completion && Number.isFinite(completion.bestScore)
          ? completion.bestScore
          : Math.max(score, (level && progress.bestScores[level.id]) || 0);
      const isNewBest = Boolean(completion && completion.isNewBest);
      const highestCombo = completion ? completion.highestCombo || 0 : 0;
      const stars =
        completion && completion.stars
          ? completion.stars
          : this.engine.computeStarRating(score, level);
      const timeRemaining = completion ? completion.timeRemaining : this.engine.timerRemaining;
      const completionTime =
        completion && Number.isFinite(completion.completionTime)
          ? completion.completionTime
          : Math.max(0, Math.round((level ? level.timeLimitSeconds : 120) - timeRemaining));
      const nextLevel = completion ? completion.nextLevel : null;
      const finalLevelId = CONFIG.levels[CONFIG.levels.length - 1].id;
      const isFinalVictory = Boolean(gameCompleted && level && level.id === finalLevelId);

      if (this.dom.completePanel) {
        this.dom.completePanel.setAttribute('data-victory', String(isFinalVictory));
        this.dom.completePanel.setAttribute('data-new-best', String(isNewBest));
      }
      if (this.dom.completeLevelName && level) {
        this.dom.completeLevelName.textContent = `LVL ${level.numberLabel} · ${level.name} · ${level.difficulty || 'Arctic'}`;
      }
      if (this.dom.completeScore) {
        this.dom.completeScore.textContent = formatScore(score);
      }
      if (this.dom.completeNewBest) {
        this.dom.completeNewBest.hidden = !isNewBest;
      }
      if (this.dom.completeBestScore) {
        this.dom.completeBestScore.textContent = formatScore(bestScore);
      }
      if (this.dom.completeCombo) {
        this.dom.completeCombo.textContent = `${highestCombo}×`;
      }
      if (this.dom.completeTime) {
        this.dom.completeTime.textContent = formatClock(completionTime);
      }
      if (this.dom.completeTimeLeft) {
        this.dom.completeTimeLeft.textContent = `${formatClock(timeRemaining)} left`;
      }

      if (this.dom.completeStars) {
        const starEls = this.dom.completeStars.querySelectorAll('.result-star');
        starEls.forEach((el, idx) => {
          el.classList.remove('is-earned');
          void el.offsetWidth;
          if (idx < stars) {
            el.classList.add('is-earned');
          }
        });
        this.dom.completeStars.setAttribute('aria-label', `${stars} out of 3 stars earned`);
      }

      if (this.dom.completeRatingLabel) {
        const rankTitles = { 1: 'Safe Berth', 2: 'Helmsman', 3: 'Master Mariner' };
        this.dom.completeRatingLabel.textContent = `${stars} / 3 Stars · ${rankTitles[stars] || 'Cleared'}`;
      }

      if (this.dom.completeAchievementPill) {
        let badgeText = 'Channel Pioneer';
        if (isFinalVictory) {
          badgeText = 'Grand Arctic Skipper';
        } else if (stars === 3) {
          badgeText = 'Perfect 3★ Master';
        } else if (highestCombo >= 3) {
          badgeText = 'Combo Captain';
        } else if (isNewBest) {
          badgeText = 'New Record Run';
        }
        this.dom.completeAchievementPill.textContent = badgeText;
      }

      if (this.dom.completeVictoryBanner) {
        this.dom.completeVictoryBanner.hidden = !isFinalVictory;
        if (isFinalVictory) {
          if (this.dom.completeTotalScore) {
            this.dom.completeTotalScore.textContent = formatScore(progress.totalScore || score);
          }
          if (this.dom.completeTotalStars) {
            this.dom.completeTotalStars.textContent = `${progress.totalStars || stars} / ${progress.maxStars || 15} ★`;
          }
        }
      }

      if (isFinalVictory) {
        this.dom.completeEyebrow.textContent = 'EXPEDITION COMPLETE';
        this.dom.completeTitle.textContent = 'All 5 Channels Mastered';
        this.dom.completeSubtitle.textContent =
          'You conquered The Final Haul and completed Fjord Hauler!';
      } else {
        this.dom.completeEyebrow.textContent = 'LEVEL COMPLETED';
        this.dom.completeTitle.textContent = level
          ? `Level ${level.numberLabel} Cleared`
          : 'Channel Cleared';
        this.dom.completeSubtitle.textContent = nextLevel
          ? `Level ${nextLevel.numberLabel} unlocked: ${nextLevel.name}.`
          : 'Cargo delivered safely through the ice.';
      }

      if (this.dom.nextLevelBtn) {
        this.dom.nextLevelBtn.hidden = !nextLevel || isFinalVictory;
      }
      if (this.dom.playAgainBtn) {
        this.dom.playAgainBtn.hidden = !isFinalVictory;
      }
    }

    populateGameOver(failure, fallbackLevel, fallbackReason = '') {
      const level = (failure && failure.failedLevel) || fallbackLevel;
      const progress = this.engine.getProgress();
      const score = failure && Number.isFinite(failure.score) ? failure.score : this.engine.score;
      const bestScore =
        failure && Number.isFinite(failure.bestScore)
          ? failure.bestScore
          : (level && progress.bestScores[level.id]) || 0;
      const highestCombo = failure ? failure.highestCombo || 0 : 0;
      const completedCheckpoints =
        failure && Number.isFinite(failure.completedCheckpoints)
          ? failure.completedCheckpoints
          : 0;
      const totalCheckpoints =
        failure && Number.isFinite(failure.totalCheckpoints)
          ? failure.totalCheckpoints
          : level && Array.isArray(level.checkpoints)
          ? level.checkpoints.length
          : 0;
      const reason =
        (failure && failure.reason) ||
        fallbackReason ||
        'Time expired before clearing all hauling checkpoints.';

      if (this.dom.gameoverLevelName && level) {
        this.dom.gameoverLevelName.textContent = `LVL ${level.numberLabel} · ${level.name} · ${level.difficulty || 'Arctic'}`;
      }
      if (this.dom.gameoverReason) {
        this.dom.gameoverReason.textContent = reason;
      }
      if (this.dom.gameoverScore) {
        this.dom.gameoverScore.textContent = formatScore(score);
      }
      if (this.dom.gameoverBestScore) {
        this.dom.gameoverBestScore.textContent = formatScore(bestScore);
      }
      if (this.dom.gameoverCombo) {
        this.dom.gameoverCombo.textContent = `${highestCombo}×`;
      }
      if (this.dom.gameoverCheckpoints) {
        this.dom.gameoverCheckpoints.textContent = `${completedCheckpoints} / ${totalCheckpoints}`;
      }
    }

    handleRigInteract() {
      const result = this.engine.interactWithNearestRig();
      if (!result) return;

      if (result.success && result.rig) {
        this.showEventBanner(
          'Chain Connected',
          `${result.rig.code} · ${result.rig.name} [Space to Haul]`,
          'chain'
        );
        this.showToast(`Chain connected to ${result.rig.code} · ${result.rig.name}.`);
      } else if (result.reason === 'duplicate' && result.rig) {
        this.showToast(`Chain already attached to ${result.rig.code}.`);
      }
    }

    handleDisconnectChain() {
      const result = this.engine.disconnectChain();
      if (result && result.success && result.rig) {
        this.showEventBanner(
          'Chain Disconnected',
          `Released ${result.rig.code} · ${result.rig.name}`,
          'info'
        );
        this.showToast(`Chain disconnected from ${result.rig.code}.`);
      }
    }

    syncHud(snapshot) {
      if (!snapshot || !snapshot.level) return;
      this.dom.hudChannel.textContent = `LVL ${snapshot.level.numberLabel} · ${snapshot.level.name}`;
      if (this.dom.hudDifficulty) {
        this.dom.hudDifficulty.textContent = snapshot.level.difficulty;
      }
      this.dom.hudTimer.textContent = formatClock(snapshot.timerRemaining);
      const timerState = snapshot.timerState || 'normal';
      if (this.dom.hudTimerMetric) {
        this.dom.hudTimerMetric.setAttribute('data-time-state', timerState);
      }
      if (this.dom.hudTimerStateTag) {
        if (timerState === 'critical') {
          this.dom.hudTimerStateTag.textContent = 'URGENT';
          this.dom.hudTimerStateTag.hidden = false;
        } else if (timerState === 'warning') {
          this.dom.hudTimerStateTag.textContent = 'LOW';
          this.dom.hudTimerStateTag.hidden = false;
        } else {
          this.dom.hudTimerStateTag.hidden = true;
        }
      }
      if (snapshot.score > this.lastScoreValue && this.dom.hudScore) {
        this.dom.hudScore.classList.remove('is-score-pop');
        void this.dom.hudScore.offsetWidth;
        this.dom.hudScore.classList.add('is-score-pop');
      }
      this.lastScoreValue = snapshot.score || 0;
      this.dom.hudScore.textContent = formatScore(snapshot.score, true);

      const prog = snapshot.progression;
      if (prog) {
        const {
          hudComboMetric,
          hudCombo,
          hudMultiplier,
          hudCheckpoints,
          hudCheckpointName,
        } = this.dom;

        if (prog.comboCount > this.lastComboCount) {
          this.triggerComboPop();
        }
        this.lastComboCount = prog.comboCount || 0;

        if (hudComboMetric) {
          hudComboMetric.setAttribute('data-combo-active', String(prog.comboCount > 0));
        }
        if (hudCombo) {
          hudCombo.textContent = `${prog.comboCount || 0}×`;
        }
        if (hudMultiplier) {
          const mult = Number.isFinite(prog.comboMultiplier) ? prog.comboMultiplier : 1;
          hudMultiplier.textContent = `${mult.toFixed(2)}×`;
        }
        if (hudCheckpoints) {
          hudCheckpoints.textContent = `${prog.completedCount || 0} / ${prog.totalCount || 0}`;
        }
        if (hudCheckpointName) {
          hudCheckpointName.textContent = prog.activeCheckpoint
            ? `${prog.activeCheckpoint.code} · ${prog.activeCheckpoint.name}`
            : prog.allCompleted
              ? 'All Cleared'
              : '—';
        }
      }

      const rigs = snapshot.rigs;
      const chains = snapshot.chains;

      if (rigs) {
        const { hudRigChip, hudRigName, hudRigStatus, rigInteractBtn } = this.dom;
        const targetRig = rigs.nearestRig || rigs.selectedRig;

        if (hudRigChip) {
          hudRigChip.setAttribute('data-relevant', String(Boolean(targetRig)));
        }

        if (hudRigName) {
          hudRigName.textContent = targetRig
            ? `${targetRig.code} · ${targetRig.name}`
            : `${rigs.totalCount} Rigs Ready`;
        }

        if (hudRigStatus) {
          hudRigStatus.classList.remove(
            'status-pill--locked',
            'status-pill--unlocked',
            'status-pill--completed'
          );

          if (rigs.nearestRig) {
            if (rigs.nearestRig.active) {
              hudRigStatus.textContent = 'Connected';
              hudRigStatus.classList.add('status-pill--completed');
            } else {
              hudRigStatus.textContent = 'Connect · [E]';
              hudRigStatus.classList.add('status-pill--unlocked');
            }
          } else if (rigs.selectedRig) {
            hudRigStatus.textContent = `Linked (${rigs.activeCount})`;
            hudRigStatus.classList.add('status-pill--completed');
          } else {
            hudRigStatus.textContent = 'Out of Range';
            hudRigStatus.classList.add('status-pill--locked');
          }
        }

        const canConnect = Boolean(rigs.nearestRig && !rigs.nearestRig.active);
        if (rigInteractBtn) {
          rigInteractBtn.disabled = !canConnect;
          rigInteractBtn.classList.toggle('is-available', canConnect);
          rigInteractBtn.classList.toggle(
            'is-active',
            Boolean(rigs.nearestRig && rigs.nearestRig.active)
          );
        }
      }

      if (chains) {
        const {
          hudTensionMetric,
          hudTensionBadge,
          hudTensionValue,
          hudTensionFill,
          hudHaulMetric,
          hudHaulStatus,
          hudHaulProgress,
          hudHaulFill,
          haulBtn,
          disconnectChainBtn,
        } = this.dom;

        const pct = chains.tensionPercent || 0;
        const levelKey = chains.isCritical
          ? 'critical'
          : chains.isWarning
            ? 'warning'
            : pct >= 45
              ? 'moderate'
              : 'safe';
        const badgeText = !chains.hasActiveChain
          ? 'IDLE'
          : chains.isCritical
            ? 'LIMIT'
            : chains.isWarning
              ? 'HIGH'
              : pct >= 45
                ? 'MOD'
                : 'SAFE';

        if (hudTensionMetric) {
          hudTensionMetric.setAttribute('data-level', levelKey);
          hudTensionMetric.setAttribute('data-has-chain', String(Boolean(chains.hasActiveChain)));
        }
        if (hudTensionBadge) {
          hudTensionBadge.textContent = badgeText;
        }
        if (hudTensionValue) {
          hudTensionValue.textContent = chains.hasActiveChain
            ? chains.isWarning
              ? `${pct}% !`
              : `${pct}%`
            : '0%';
        }
        if (hudTensionFill) {
          hudTensionFill.style.width = `${chains.hasActiveChain ? pct : 0}%`;
        }
        if (disconnectChainBtn) {
          disconnectChainBtn.disabled = !chains.hasActiveChain;
        }

        const isHighTensionNow = Boolean(chains.hasActiveChain && (chains.isWarning || chains.haulBlockedUnsafe));
        if (isHighTensionNow && !this.wasHighTension && this.engine.state === GAME_STATES.PLAYING) {
          this.showEventBanner(
            'High Tension Warning',
            `Chain load at ${pct}% — ease throttle or release haul`,
            'warning',
            { key: 'high_tension', cooldownMs: 3500, soundCue: 'tension_warning' }
          );
        }
        this.wasHighTension = isHighTensionNow;

        const haulPct = chains.hasActiveChain ? chains.haulProgressPercent || 0 : 0;
        let haulState = 'unavailable';
        let haulLabel = 'HAUL · NO CHAIN';

        if (chains.haulBlockedUnsafe) {
          haulState = 'unsafe';
          haulLabel = 'UNSAFE TENSION';
        } else if (chains.isHauling) {
          haulState = 'hauling';
          haulLabel = 'HAULING';
        } else if (chains.arrived) {
          haulState = 'arrived';
          haulLabel = 'DOCKED AT RIG';
        } else if (chains.canHaul) {
          haulState = 'ready';
          haulLabel = 'HAUL · READY [SPACE]';
        }

        if (hudHaulMetric) {
          hudHaulMetric.setAttribute('data-haul-state', haulState);
          hudHaulMetric.setAttribute('data-has-chain', String(Boolean(chains.hasActiveChain)));
        }
        if (hudHaulStatus) {
          hudHaulStatus.textContent = haulLabel;
        }
        if (hudHaulProgress) {
          hudHaulProgress.textContent = `${haulPct}%`;
        }
        if (hudHaulFill) {
          hudHaulFill.style.width = `${haulPct}%`;
        }
        if (haulBtn) {
          haulBtn.disabled = !chains.canHaul && !chains.isHauling;
          haulBtn.classList.toggle('is-available', Boolean(chains.canHaul));
          haulBtn.classList.toggle('is-hauling', Boolean(chains.isHauling));
          haulBtn.classList.toggle('is-unsafe', Boolean(chains.haulBlockedUnsafe));
        }
      }

      const obstacles = snapshot.obstacles;
      if (obstacles) {
        const { hudObstacleMetric, hudObstacleStatus } = this.dom;
        const proximity = obstacles.warningActive
          ? 'impact'
          : obstacles.proximityState || 'clear';

        if (hudObstacleMetric) {
          hudObstacleMetric.setAttribute('data-proximity', proximity);
        }
        if (hudObstacleStatus) {
          if (obstacles.warningActive) {
            hudObstacleStatus.textContent = 'Impact!';
          } else if (obstacles.proximityState === 'danger') {
            hudObstacleStatus.textContent = `Danger · ${obstacles.nearestDistance}m`;
          } else if (obstacles.proximityState === 'near') {
            hudObstacleStatus.textContent = `Near · ${obstacles.nearestDistance}m`;
          } else {
            hudObstacleStatus.textContent = 'Clear';
          }
        }
      }

      const currents = snapshot.currents;
      if (currents) {
        const { hudCurrentMetric, hudCurrentArrow, hudCurrentLabel } = this.dom;
        const levelKey = currents.inStrongZone
          ? 'strong'
          : currents.normalizedStrength >= 0.34
            ? 'moderate'
            : 'calm';

        if (hudCurrentMetric) {
          hudCurrentMetric.setAttribute('data-current-level', levelKey);
        }
        if (hudCurrentArrow) {
          hudCurrentArrow.style.transform = `rotate(${currents.angleDeg || 0}deg)`;
        }
        if (hudCurrentLabel) {
          hudCurrentLabel.textContent = `${currents.directionLabel || 'E'} · ${currents.strengthLabel || 'Calm'}`;
        }
      }

      const weather = snapshot.weather;
      if (weather && this.dom.hudWeatherLabel) {
        this.dom.hudWeatherLabel.textContent = weather.label || 'Clear Arctic';
      }
    }

    syncProgressUI(progress) {
      const total = progress.totalLevels || CONFIG.levels.length;
      const unlockedCount = progress.unlockedLevelIds.length;
      const completedCount = (progress.completedLevelIds || []).length;
      const gameCompleted = Boolean(progress.gameCompleted);

      const {
        menuProgressPill,
        menuProgressText,
        levelSelectBtn,
        levelSelectBadge,
        levelProgressText,
        levelProgressFill,
        levelProgressBar,
        expeditionCompleteBadge,
      } = this.dom;

      if (menuProgressPill && menuProgressText) {
        menuProgressPill.setAttribute('data-completed', String(gameCompleted));
        if (gameCompleted) {
          menuProgressText.textContent = `Expedition Complete · ${progress.totalStars}/${progress.maxStars || total * 3} ★ · ${formatScore(progress.totalScore)} pts`;
        } else if (completedCount > 0) {
          menuProgressText.textContent = `Saved Progress · ${completedCount}/${total} Cleared · ${formatScore(progress.totalScore)} pts`;
        } else {
          menuProgressText.textContent = `Expedition Ready · ${unlockedCount}/${total} Channels Open`;
        }
      }

      if (levelSelectBtn && levelSelectBadge) {
        levelSelectBtn.classList.remove('btn-locked');
        levelSelectBtn.setAttribute('aria-disabled', 'false');

        if (gameCompleted) {
          levelSelectBadge.textContent = `${total}/${total} Complete`;
          levelSelectBadge.classList.remove('status-pill--locked', 'status-pill--unlocked');
          levelSelectBadge.classList.add('status-pill--completed');
        } else {
          levelSelectBadge.textContent = `${unlockedCount}/${total} Open`;
          levelSelectBadge.classList.remove('status-pill--locked', 'status-pill--completed');
          levelSelectBadge.classList.add('status-pill--unlocked');
        }
      }

      if (levelProgressText) {
        const starSummary =
          progress.totalStars > 0
            ? ` · ${progress.totalStars} / ${progress.maxStars || total * 3} ★`
            : '';
        levelProgressText.textContent = `${unlockedCount} / ${total} Channels Unlocked · ${completedCount} / ${total} Completed${starSummary}`;
      }

      if (levelProgressFill) {
        const pct = Math.round((completedCount / total) * 100);
        levelProgressFill.style.width = `${pct}%`;
      }

      if (levelProgressBar) {
        levelProgressBar.setAttribute('aria-valuenow', String(completedCount));
      }

      if (expeditionCompleteBadge) {
        expeditionCompleteBadge.hidden = !gameCompleted;
      }

      if (this.engine.state === GAME_STATES.LEVEL_SELECT) {
        this.renderLevelCards();
      }
    }

    syncSettingsUI(settings) {
      const muted = !settings.enabled;

      this.dom.soundButtons.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(settings.enabled));
        btn.setAttribute('data-muted', String(muted));
        const label = btn.querySelector('.sound-label');
        if (label) {
          if (btn.id === 'btn-sound-top') {
            label.textContent = settings.enabled ? 'Sound: On' : 'Sound: Off';
          } else {
            label.textContent = settings.enabled ? 'Audio Enabled' : 'Audio Muted';
          }
        }
      });

      if (this.dom.settingSoundEnabled) {
        this.dom.settingSoundEnabled.checked = settings.enabled;
      }
      if (this.dom.settingMusicEnabled) {
        this.dom.settingMusicEnabled.checked = settings.musicEnabled !== false;
      }
      if (this.dom.settingSfxEnabled) {
        this.dom.settingSfxEnabled.checked = settings.sfxEnabled !== false;
      }

      const musicVol = Number.isFinite(Number(settings.musicVolume))
        ? Number(settings.musicVolume)
        : Number(settings.ambientVolume || 0);
      const musicPct = Math.round(musicVol * 100);
      const sfxPct = Math.round((settings.sfxVolume ?? 0.7) * 100);

      if (this.dom.settingMusicVolume) {
        this.dom.settingMusicVolume.value = String(musicPct);
      }
      if (this.dom.settingMusicValue) {
        this.dom.settingMusicValue.textContent = `${musicPct}%`;
      }

      if (this.dom.settingSfxVolume) {
        this.dom.settingSfxVolume.value = String(sfxPct);
      }
      if (this.dom.settingSfxValue) {
        this.dom.settingSfxValue.textContent = `${sfxPct}%`;
      }

      if (this.dom.settingSnowDensity) {
        this.dom.settingSnowDensity.value = settings.snowDensity;
      }

      const reduced = Boolean(settings.reducedMotion);
      if (this.dom.settingReducedMotion) {
        this.dom.settingReducedMotion.checked = reduced;
      }
      if (this.appShell) {
        this.appShell.setAttribute('data-reduced-motion', String(reduced));
      }
    }

    renderLevelCards() {
      const grid = this.dom.levelCardsGrid;
      if (!grid) return;

      grid.innerHTML = '';

      const progress = this.engine.getProgress();

      CONFIG.levels.forEach((level) => {
        const unlocked = this.engine.isLevelUnlocked(level.id);
        const completed = this.engine.isLevelCompleted(level.id);
        const bestScore = (progress.bestScores && progress.bestScores[level.id]) || 0;
        const stars = (progress.bestStars && progress.bestStars[level.id]) || 0;

        const card = document.createElement('article');
        card.className = `level-card ${
          unlocked ? 'level-card--unlocked' : 'level-card--locked'
        }${completed ? ' level-card--completed' : ''}`;
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-level-id', String(level.id));
        if (!unlocked) {
          card.setAttribute('data-action', 'locked-level');
        }

        const statusClass = completed
          ? 'status-pill--completed'
          : unlocked
            ? 'status-pill--unlocked'
            : 'status-pill--locked';
        const statusLabel = completed ? 'Completed' : unlocked ? 'Unlocked' : 'Locked';

        const lockIconSvg = `
          <svg class="status-pill-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="3.2" y="7.2" width="9.6" height="6.4" rx="1.6" stroke="currentColor" stroke-width="1.4" />
            <path d="M5.5 7.2V5.3C5.5 3.92 6.62 2.8 8 2.8C9.38 2.8 10.5 3.92 10.5 5.3V7.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>`;
        const checkIconSvg = `
          <svg class="status-pill-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.5 8.2L6.5 11.2L12.5 4.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>`;

        const statusIcon = completed ? checkIconSvg : !unlocked ? lockIconSvg : '';

        const actionMarkup = unlocked
          ? `<button type="button" class="btn btn-primary btn-sm level-play-btn" data-action="select-level" data-level-id="${level.id}" aria-label="${completed ? 'Replay' : 'Play'} Level ${level.id}: ${level.name}">
               <span>${completed ? 'Replay' : 'Play'}</span>
               <span class="btn-arrow" aria-hidden="true">→</span>
             </button>`
          : `<button type="button" class="btn btn-locked btn-sm level-locked-btn" data-action="locked-level" data-level-id="${level.id}" aria-disabled="true" aria-label="Level ${level.id} ${level.name} is locked">
               ${lockIconSvg}
               <span>Locked</span>
             </button>`;

        card.innerHTML = `
          <div class="level-card-visual">
            ${createLevelIllustrationSvg(level.illustration)}
            <div class="level-card-scrim" aria-hidden="true"></div>
            <div class="level-card-top">
              <span class="level-number-badge">LEVEL ${level.numberLabel}</span>
              <span class="status-pill ${statusClass}">
                ${statusIcon}
                <span>${statusLabel}</span>
              </span>
            </div>
            ${
              !unlocked
                ? `<div class="level-lock-overlay" aria-hidden="true">
                     <span class="level-lock-emblem">${lockIconSvg}</span>
                   </div>`
                : ''
            }
          </div>

          <div class="level-card-body">
            <h3 class="level-name">${level.name}</h3>
            <div class="level-difficulty-row" aria-label="Difficulty: ${level.difficulty}, tier ${level.difficultyTier} of 5">
              ${createDifficultyPips(level.difficultyTier)}
              <span class="level-difficulty-label">${level.difficulty}</span>
            </div>
            <p class="level-desc">${level.subtitle}</p>
          </div>

          <div class="level-card-footer">
            <div class="level-meta">
              ${
                completed && bestScore > 0
                  ? `<span class="level-card-best tabular-nums">${formatScore(bestScore)}</span>
                     <span class="level-card-stars" aria-label="${stars} stars">${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, 3 - stars))}</span>`
                  : `<span>${formatClock(level.timeLimitSeconds)}</span>
                     <span>•</span>
                     <span>${level.bargeCount} ${level.bargeCount === 1 ? 'Barge' : 'Barges'}</span>`
              }
            </div>
            ${actionMarkup}
          </div>
        `;

        grid.appendChild(card);
      });
    }

    openModal(modalElement) {
      if (!modalElement) return;
      this.closeModal();
      this.activeModal = modalElement;
      modalElement.hidden = false;
      this.engine.setModalOpen(true);

      const focusTarget = modalElement.querySelector('button, input, select');
      if (focusTarget) {
        focusTarget.focus();
      }
    }

    closeModal() {
      if (!this.activeModal) return;
      this.activeModal.hidden = true;
      this.activeModal = null;
      this.engine.setModalOpen(false);
    }

    triggerLockedFeedback(button) {
      button.classList.remove('is-shaking');
      // Force reflow so repeated clicks re-trigger animation cleanly
      void button.offsetWidth;
      button.classList.add('is-shaking');
    }

    showToast(message) {
      if (!this.toastRegion) return;

      this.toastRegion.innerHTML = '';
      const toast = document.createElement('div');
      toast.className = 'toast-item';
      toast.textContent = message;
      this.toastRegion.appendChild(toast);

      if (this.toastTimer) {
        global.clearTimeout(this.toastTimer);
      }

      this.toastTimer = global.setTimeout(() => {
        this.toastRegion.innerHTML = '';
      }, 2800);
    }
  }

  FjordHauler.UIController = UIController;
})(window);
