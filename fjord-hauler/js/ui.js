/**
 * Fjord Hauler - User Interface Controller
 * Separates DOM rendering, modal management, button interactions, and HUD updates
 * from core game engine logic.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG, GAME_STATES } = FjordHauler;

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
        levelSelectBtn: document.getElementById('btn-level-select'),
        levelSelectBadge: document.getElementById('level-select-badge'),
        levelCardsGrid: document.getElementById('level-cards-grid'),
        soundButtons: Array.from(document.querySelectorAll('[data-action="toggle-sound"]')),

        readyCode: document.getElementById('ready-channel-code'),
        readyName: document.getElementById('ready-channel-name'),
        readyDesc: document.getElementById('ready-channel-desc'),
        readyDifficulty: document.getElementById('ready-difficulty'),
        readyTime: document.getElementById('ready-time'),
        readyBarges: document.getElementById('ready-barges'),
        readyTarget: document.getElementById('ready-target'),

        hudChannel: document.getElementById('hud-channel'),
        hudTimer: document.getElementById('hud-timer'),
        hudScore: document.getElementById('hud-score'),

        settingSoundEnabled: document.getElementById('setting-sound-enabled'),
        settingAmbientVolume: document.getElementById('setting-ambient-volume'),
        settingAmbientValue: document.getElementById('setting-ambient-value'),
        settingSfxVolume: document.getElementById('setting-sfx-volume'),
        settingSfxValue: document.getElementById('setting-sfx-value'),
        settingSnowDensity: document.getElementById('setting-snow-density'),
      };
    }

    init() {
      this.bindActionDelegation();
      this.bindSettingsControls();
      this.bindKeyboardShortcuts();
      this.bindEngineEvents();
      this.renderLevelCards();
      this.syncProgressUI(this.engine.getProgress());
      this.syncSettingsUI(this.engine.getSettings());
    }

    bindActionDelegation() {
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
     * Dispatch UI actions cleanly to engine state transitions or modal handlers.
     * @param {string} action
     * @param {HTMLElement} trigger
     */
    handleAction(action, trigger) {
      switch (action) {
        case 'play':
          this.engine.audio.playUiCue('confirm');
          this.engine.setState(GAME_STATES.READY);
          break;

        case 'level-select':
          if (!this.engine.isLevelSelectUnlocked()) {
            this.engine.audio.playUiCue('locked');
            this.triggerLockedFeedback(trigger);
            this.showToast('Level Selection is locked. Complete Channel 01 to unlock.');
            return;
          }
          this.engine.audio.playUiCue('click');
          this.renderLevelCards();
          this.engine.setState(GAME_STATES.LEVEL_SELECT);
          break;

        case 'select-level': {
          const levelId = Number(trigger.getAttribute('data-level-id'));
          if (this.engine.selectLevel(levelId)) {
            this.engine.audio.playUiCue('confirm');
            this.engine.setState(GAME_STATES.READY);
          } else {
            this.engine.audio.playUiCue('locked');
            this.showToast('This channel is still frozen. Clear earlier channels first.');
          }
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

        case 'start-playing':
          this.engine.audio.playUiCue('confirm');
          this.engine.setState(GAME_STATES.PLAYING);
          break;

        case 'pause':
          this.engine.audio.playUiCue('click');
          this.engine.setState(GAME_STATES.PAUSED);
          break;

        case 'resume':
          this.engine.audio.playUiCue('confirm');
          this.engine.setState(GAME_STATES.PLAYING);
          break;

        case 'restart':
          this.engine.audio.playUiCue('click');
          this.engine.setState(GAME_STATES.READY);
          break;

        case 'next-level': {
          const current = this.engine.getSelectedLevel();
          const nextId = current.id + 1;
          if (this.engine.selectLevel(nextId)) {
            this.engine.audio.playUiCue('confirm');
            this.engine.setState(GAME_STATES.READY);
          } else {
            this.engine.audio.playUiCue('click');
            this.engine.setState(GAME_STATES.MENU);
          }
          break;
        }

        case 'back-menu':
          this.engine.audio.playUiCue('click');
          this.closeModal();
          this.engine.setState(GAME_STATES.MENU);
          break;

        default:
          break;
      }
    }

    bindSettingsControls() {
      const {
        settingSoundEnabled,
        settingAmbientVolume,
        settingSfxVolume,
        settingSnowDensity,
      } = this.dom;

      settingSoundEnabled.addEventListener('change', (e) => {
        this.engine.updateSettings({ enabled: e.target.checked });
      });

      settingAmbientVolume.addEventListener('input', (e) => {
        const value = Number(e.target.value) / 100;
        this.engine.updateSettings({ ambientVolume: value });
      });

      settingSfxVolume.addEventListener('input', (e) => {
        const value = Number(e.target.value) / 100;
        this.engine.updateSettings({ sfxVolume: value });
      });

      settingSnowDensity.addEventListener('change', (e) => {
        this.engine.updateSettings({ snowDensity: e.target.value });
        this.engine.audio.playUiCue('click');
      });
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
          } else if (this.engine.state === GAME_STATES.PAUSED) {
            this.engine.setState(GAME_STATES.PLAYING);
          } else if (
            this.engine.state === GAME_STATES.READY ||
            this.engine.state === GAME_STATES.LEVEL_SELECT
          ) {
            this.engine.setState(GAME_STATES.MENU);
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
      this.engine.on('stateChange', ({ next, level }) => {
        this.syncScreenState(next, level);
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

    syncScreenState(state, level) {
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

      if (state === GAME_STATES.READY && level) {
        this.populateReadyBriefing(level);
      }
    }

    populateReadyBriefing(level) {
      this.dom.readyCode.textContent = level.code;
      this.dom.readyName.textContent = level.name;
      this.dom.readyDesc.textContent = level.subtitle;
      this.dom.readyDifficulty.textContent = level.difficulty;
      this.dom.readyTime.textContent = formatClock(level.timeLimitSeconds);
      this.dom.readyBarges.textContent = String(level.bargeCount);
      this.dom.readyTarget.textContent = formatScore(level.targetScore);
    }

    syncHud(snapshot) {
      if (!snapshot || !snapshot.level) return;
      this.dom.hudChannel.textContent = `${snapshot.level.code} · ${snapshot.level.name}`;
      this.dom.hudTimer.textContent = formatClock(snapshot.timerRemaining);
      this.dom.hudScore.textContent = formatScore(snapshot.score, true);
    }

    syncProgressUI(progress) {
      const unlocked = Boolean(progress.levelSelectUnlocked);
      const { levelSelectBtn, levelSelectBadge } = this.dom;

      levelSelectBtn.classList.toggle('btn-locked', !unlocked);
      levelSelectBtn.setAttribute('aria-disabled', unlocked ? 'false' : 'true');

      if (unlocked) {
        levelSelectBadge.textContent = `${progress.unlockedLevelIds.length}/${CONFIG.levels.length} Open`;
        levelSelectBadge.classList.remove('status-pill--locked');
        levelSelectBadge.classList.add('status-pill--unlocked');
      } else {
        levelSelectBadge.textContent = 'Locked';
        levelSelectBadge.classList.add('status-pill--locked');
        levelSelectBadge.classList.remove('status-pill--unlocked');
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

      this.dom.settingSoundEnabled.checked = settings.enabled;
      const ambientPct = Math.round(settings.ambientVolume * 100);
      const sfxPct = Math.round(settings.sfxVolume * 100);

      this.dom.settingAmbientVolume.value = String(ambientPct);
      this.dom.settingAmbientValue.textContent = `${ambientPct}%`;

      this.dom.settingSfxVolume.value = String(sfxPct);
      this.dom.settingSfxValue.textContent = `${sfxPct}%`;

      this.dom.settingSnowDensity.value = settings.snowDensity;
    }

    renderLevelCards() {
      const grid = this.dom.levelCardsGrid;
      if (!grid) return;

      grid.innerHTML = '';

      CONFIG.levels.forEach((level) => {
        const unlocked = this.engine.isLevelUnlocked(level.id);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'level-card';
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-action', 'select-level');
        card.setAttribute('data-level-id', String(level.id));
        card.disabled = !unlocked;

        card.innerHTML = `
          <div>
            <div class="level-card-top">
              <span class="level-code">${level.code}</span>
              <span class="status-pill ${unlocked ? 'status-pill--unlocked' : 'status-pill--locked'}">
                ${unlocked ? level.difficulty : 'Locked'}
              </span>
            </div>
            <h3 class="level-name">${level.name}</h3>
            <p class="level-desc">${level.subtitle}</p>
          </div>
          <div class="level-meta">
            <span>${formatClock(level.timeLimitSeconds)}</span>
            <span>${level.bargeCount} ${level.bargeCount === 1 ? 'Barge' : 'Barges'}</span>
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

      const focusTarget = modalElement.querySelector('button, input, select');
      if (focusTarget) {
        focusTarget.focus();
      }
    }

    closeModal() {
      if (!this.activeModal) return;
      this.activeModal.hidden = true;
      this.activeModal = null;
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
