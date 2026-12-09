/**
 * Fjord Hauler - Reusable Arctic Weather Controller
 * Smoothly blends weather presets (clear, light snow, storm, dense fog, Arctic gale),
 * animated fog ribbons, wind-driven drift, and HUD weather telemetry without
 * sacrificing readability or overriding user snow-density preferences.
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

  class WeatherController {
    constructor() {
      this.presetId = 'clear';
      this.label = 'Clear Arctic';
      this.target = this.buildStateFromLevel(CONFIG.levels[0]);
      this.current = { ...this.target };
      this.fogDriftOffset = 0;
    }

    buildStateFromLevel(level) {
      const lvl = level || CONFIG.levels[0];
      const env = lvl.environment || CONFIG.levels[0].environment;
      const fogPrefix = (env.fogColor || 'rgba(182, 224, 238, 1)').replace(', 1)', '');
      const preset =
        (lvl.weatherPreset && CONFIG.weatherPresets && CONFIG.weatherPresets[lvl.weatherPreset]) ||
        CONFIG.weatherPresets.clear;

      return {
        presetId: preset.id,
        label: preset.label,
        snowScale: preset.snowScale,
        snowSpeedScale: preset.snowSpeedScale,
        windForce: preset.windForce,
        fogOpacity: clamp(env.fogOpacity * preset.fogScale, 0.04, 0.62),
        fogPrefix,
        cloudAlpha: clamp(env.cloudAlpha * (preset.cloudScale || 1), 0, 0.72),
        visibilityDim: env.visibilityDim || 0,
        waveAmplitude: env.waveAmplitude || 1,
        waveSpeed: env.waveSpeed || 1,
        rainEnabled: Boolean(env.rainEnabled),
        stormClouds: Boolean(env.stormClouds),
        transitionRate: preset.transitionRate || 1.4,
      };
    }

    /**
     * Set target weather for a level; optionally snap immediately on level boot.
     * @param {object} level
     * @param {boolean} [immediate]
     */
    setLevel(level, immediate = false) {
      const nextTarget = this.buildStateFromLevel(level);
      this.presetId = nextTarget.presetId;
      this.label = nextTarget.label;
      this.target = nextTarget;

      if (immediate) {
        this.current = { ...nextTarget };
      } else {
        // Discrete flags update at transition start; continuous parameters lerp smoothly
        this.current.presetId = nextTarget.presetId;
        this.current.label = nextTarget.label;
        this.current.fogPrefix = nextTarget.fogPrefix;
        this.current.rainEnabled = nextTarget.rainEnabled;
        this.current.stormClouds = nextTarget.stormClouds;
      }
    }

    update(dt) {
      const smooth = Math.min(1, dt * (this.target.transitionRate || 1.4));
      this.current.snowScale = lerp(this.current.snowScale, this.target.snowScale, smooth);
      this.current.snowSpeedScale = lerp(
        this.current.snowSpeedScale,
        this.target.snowSpeedScale,
        smooth
      );
      this.current.windForce = lerp(this.current.windForce, this.target.windForce, smooth);
      this.current.fogOpacity = lerp(this.current.fogOpacity, this.target.fogOpacity, smooth);
      this.current.cloudAlpha = lerp(this.current.cloudAlpha, this.target.cloudAlpha, smooth);
      this.current.visibilityDim = lerp(
        this.current.visibilityDim,
        this.target.visibilityDim,
        smooth
      );
      this.current.waveAmplitude = lerp(
        this.current.waveAmplitude,
        this.target.waveAmplitude,
        smooth
      );
      this.current.waveSpeed = lerp(this.current.waveSpeed, this.target.waveSpeed, smooth);

      this.fogDriftOffset = (this.fogDriftOffset + (12 + this.current.windForce * 0.45) * dt) % 2400;
    }

    getEffectiveSnowCount(baseCount) {
      return Math.max(0, Math.round(baseCount * clamp(this.current.snowScale, 0.2, 1.4)));
    }

    /**
     * Render drifting secondary fog ribbons across the channel when fog is active.
     */
    renderDriftingFogBands(ctx, width, height, horizonY, env) {
      const opacity = this.current.fogOpacity;
      if (opacity <= 0.16) return;

      const waterH = height - horizonY;
      ctx.save();
      for (let i = 0; i < 3; i += 1) {
        const yBand = horizonY + waterH * (0.14 + i * 0.24);
        const bandW = width * 0.58;
        const xOffset = ((this.fogDriftOffset * (0.4 + i * 0.22) + i * 380) % (width + bandW)) - bandW;
        const grad = ctx.createRadialGradient(
          xOffset + bandW * 0.5,
          yBand,
          bandW * 0.08,
          xOffset + bandW * 0.5,
          yBand,
          bandW * 0.52
        );
        const alpha = (opacity - 0.1) * (0.28 - i * 0.04);
        const fogPrefix = this.current.fogPrefix || 'rgba(182, 224, 238';
        grad.addColorStop(0, `${fogPrefix}, ${clamp(alpha, 0, 0.24).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(182, 224, 238, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(xOffset, yBand - 42, bandW, 84);
      }
      ctx.restore();
    }

    getSnapshot() {
      return {
        presetId: this.presetId,
        label: this.label,
        windForce: Math.round(this.current.windForce),
        fogOpacity: Number(this.current.fogOpacity.toFixed(3)),
        cloudAlpha: Number(this.current.cloudAlpha.toFixed(3)),
        snowScale: Number(this.current.snowScale.toFixed(2)),
        rainEnabled: this.current.rainEnabled,
        stormClouds: this.current.stormClouds,
      };
    }
  }

  FjordHauler.WeatherController = WeatherController;
})(window);
