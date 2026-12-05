/**
 * Fjord Hauler - Reusable HUD Notification System
 * Manages frosted-glass toast/banner notifications for gameplay milestones,
 * warnings, chain actions, collisions, and state transitions with cooldown guards.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});

  const TONE_ICONS = {
    checkpoint: '◆',
    combo: '✦',
    time: '◷',
    chain: '⚓',
    reset: '↺',
    warning: '▲',
    danger: '!',
    info: '•',
  };

  class HudNotificationManager {
    constructor(options = {}) {
      this.bannerEl = options.bannerEl || null;
      this.bannerTitleEl = options.bannerTitleEl || null;
      this.bannerDetailEl = options.bannerDetailEl || null;
      this.stackEl = options.stackEl || null;
      this.audio = options.audio || null;

      this.bannerTimer = null;
      this.maxVisible = options.maxVisible || 3;
      this.cooldowns = new Map();
      this.items = [];
    }

    /**
     * Push a brief notification into both the main HUD event banner
     * and the frosted-glass notification feed stack.
     * @param {{
     *   key?: string,
     *   title: string,
     *   detail?: string,
     *   tone?: 'checkpoint'|'combo'|'time'|'chain'|'reset'|'warning'|'danger'|'info',
     *   durationMs?: number,
     *   cooldownMs?: number,
     *   soundCue?: 'click'|'confirm'|'complete'|'locked'|null,
     *   bannerOnly?: boolean
     * }} payload
     */
    push(payload) {
      if (!payload || !payload.title) return false;

      const now = Date.now();
      if (payload.key && payload.cooldownMs > 0) {
        const until = this.cooldowns.get(payload.key) || 0;
        if (now < until) return false;
        this.cooldowns.set(payload.key, now + payload.cooldownMs);
      }

      const tone = payload.tone || 'info';
      const durationMs = payload.durationMs || 2600;

      // Update primary single-line HUD event banner for instant legibility
      if (this.bannerEl && this.bannerTitleEl && this.bannerDetailEl) {
        if (this.bannerTimer) {
          global.clearTimeout(this.bannerTimer);
          this.bannerTimer = null;
        }
        this.bannerEl.setAttribute('data-tone', tone);
        this.bannerTitleEl.textContent = payload.title;
        this.bannerDetailEl.textContent = payload.detail || '';
        this.bannerEl.hidden = false;

        this.bannerTimer = global.setTimeout(() => {
          this.bannerTimer = null;
          if (this.bannerEl) {
            this.bannerEl.hidden = true;
          }
        }, durationMs);
      }

      // Append to stacked notification tray if present
      if (this.stackEl && !payload.bannerOnly) {
        this.appendStackCard(payload.title, payload.detail || '', tone, durationMs);
      }

      if (payload.soundCue && this.audio && typeof this.audio.playUiCue === 'function') {
        this.audio.playUiCue(payload.soundCue);
      }

      return true;
    }

    appendStackCard(title, detail, tone, durationMs) {
      if (!this.stackEl) return;

      while (this.items.length >= this.maxVisible) {
        const oldest = this.items.shift();
        this.removeCardImmediate(oldest);
      }

      const card = document.createElement('div');
      card.className = 'hud-notif-card';
      card.setAttribute('data-tone', tone);
      card.setAttribute('role', 'status');

      const icon = document.createElement('span');
      icon.className = 'hud-notif-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = TONE_ICONS[tone] || TONE_ICONS.info;

      const body = document.createElement('div');
      body.className = 'hud-notif-body';

      const titleEl = document.createElement('strong');
      titleEl.className = 'hud-notif-title';
      titleEl.textContent = title;

      body.appendChild(titleEl);
      if (detail) {
        const detailEl = document.createElement('span');
        detailEl.className = 'hud-notif-detail tabular-nums';
        detailEl.textContent = detail;
        body.appendChild(detailEl);
      }

      card.appendChild(icon);
      card.appendChild(body);
      this.stackEl.appendChild(card);

      const entry = { card, timer: null };
      entry.timer = global.setTimeout(() => {
        this.dismissCard(entry);
      }, durationMs);

      this.items.push(entry);
    }

    dismissCard(entry) {
      if (!entry || !entry.card) return;
      const idx = this.items.indexOf(entry);
      if (idx !== -1) {
        this.items.splice(idx, 1);
      }
      entry.card.classList.add('is-leaving');
      global.setTimeout(() => {
        if (entry.card && entry.card.parentNode) {
          entry.card.parentNode.removeChild(entry.card);
        }
      }, 220);
    }

    removeCardImmediate(entry) {
      if (!entry) return;
      if (entry.timer) {
        global.clearTimeout(entry.timer);
      }
      if (entry.card && entry.card.parentNode) {
        entry.card.parentNode.removeChild(entry.card);
      }
    }

    clearAll() {
      if (this.bannerTimer) {
        global.clearTimeout(this.bannerTimer);
        this.bannerTimer = null;
      }
      if (this.bannerEl) {
        this.bannerEl.hidden = true;
      }
      while (this.items.length) {
        this.removeCardImmediate(this.items.shift());
      }
      this.cooldowns.clear();
    }
  }

  FjordHauler.HudNotificationManager = HudNotificationManager;
})(window);
