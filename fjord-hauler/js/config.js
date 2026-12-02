/**
 * Fjord Hauler - Centralized Game Configuration
 * Contains palette tokens, canvas ratios, physics tuning, timer/scoring rules,
 * five-level progression metadata, audio defaults, and finite state definitions.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});

  /**
   * Finite game states used across the engine and UI layers.
   * @readonly
   * @enum {string}
   */
  const GAME_STATES = Object.freeze({
    MENU: 'MENU',
    LEVEL_SELECT: 'LEVEL_SELECT',
    READY: 'READY',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
  });

  /**
   * Centralized configuration object.
   * All values are structured for clean extensibility across Phases 02-20.
   */
  const CONFIG = Object.freeze({
    game: Object.freeze({
      title: 'FJORD HAULER',
      subtitle: 'MASTER THE FROZEN CHANNELS',
      version: '0.1.0',
      phase: 'Phase 01 — Foundation',
      storageKey: 'fjord_hauler_save_v1',
    }),

    palette: Object.freeze({
      deepNavy: '#071827',
      abyssNavy: '#040F1A',
      slateBlue: '#0D2B42',
      oceanTeal: '#087E9C',
      glacierBlue: '#79CFE5',
      iceWhite: '#EAF8FC',
      silverAccent: '#B7CAD6',
      mutedSilver: '#7B95A7',
    }),

    canvas: Object.freeze({
      logicalWidth: 1280,
      logicalHeight: 720,
      maxDevicePixelRatio: 2,
      horizonRatio: 0.49,
      maxDeltaSeconds: 0.05,
    }),

    environment: Object.freeze({
      snowCountDesktop: 68,
      snowCountMobile: 36,
      iceFloeCount: 11,
      starCount: 36,
      waveLayers: 4,
      auroraEnabled: true,
    }),

    player: Object.freeze({
      maxSpeed: 240,
      reverseSpeed: 110,
      acceleration: 310,
      turnRate: 2.35,
      linearDrag: 0.965,
      angularDrag: 0.9,
      hullWidth: 34,
      hullLength: 68,
      collisionRadius: 24,
      towAttachOffsetY: 32,
      maxHullIntegrity: 100,
    }),

    barge: Object.freeze({
      width: 40,
      length: 84,
      mass: 2.2,
      towLineLength: 92,
      towStiffness: 0.14,
      damping: 0.94,
      maxSwayAngle: Math.PI / 3,
      collisionPenalty: 15,
    }),

    timer: Object.freeze({
      defaultDurationSeconds: 120,
      warningThresholdSeconds: 30,
      criticalThresholdSeconds: 10,
      readyCountdownSeconds: 0,
    }),

    score: Object.freeze({
      baseDeliveryPoints: 1000,
      timeBonusPerSecond: 18,
      intactCargoMultiplier: 1.5,
      damagePenaltyPerHit: 75,
      starThresholds: Object.freeze({
        oneStar: 1000,
        twoStars: 1800,
        threeStars: 2600,
      }),
    }),

    audio: Object.freeze({
      enabledByDefault: true,
      defaultMasterVolume: 0.6,
      defaultAmbientVolume: 0.45,
      defaultSfxVolume: 0.7,
    }),

    levels: Object.freeze([
      Object.freeze({
        id: 1,
        code: 'CH-01',
        name: 'Skagerrak Inlet',
        subtitle: 'Calm glacial waters and wide fairway markers',
        difficulty: 'Cadet',
        timeLimitSeconds: 120,
        bargeCount: 1,
        iceDensity: 0.25,
        currentStrength: 0.1,
        targetScore: 1200,
        unlockedByDefault: true,
      }),
      Object.freeze({
        id: 2,
        code: 'CH-02',
        name: 'Glacier Narrows',
        subtitle: 'Tightening granite walls and drifting pack ice',
        difficulty: 'Helmsman',
        timeLimitSeconds: 135,
        bargeCount: 1,
        iceDensity: 0.42,
        currentStrength: 0.22,
        targetScore: 1650,
        unlockedByDefault: false,
      }),
      Object.freeze({
        id: 3,
        code: 'CH-03',
        name: 'Drift-Ice Reach',
        subtitle: 'Cross-currents and shifting frozen floes',
        difficulty: 'Navigator',
        timeLimitSeconds: 150,
        bargeCount: 2,
        iceDensity: 0.58,
        currentStrength: 0.36,
        targetScore: 2100,
        unlockedByDefault: false,
      }),
      Object.freeze({
        id: 4,
        code: 'CH-04',
        name: 'Tempest Sound',
        subtitle: 'Heavy swell with narrow harbor approaches',
        difficulty: 'Skipper',
        timeLimitSeconds: 165,
        bargeCount: 2,
        iceDensity: 0.74,
        currentStrength: 0.52,
        targetScore: 2600,
        unlockedByDefault: false,
      }),
      Object.freeze({
        id: 5,
        code: 'CH-05',
        name: 'Kronborg Spire',
        subtitle: 'High-Arctic storm channel and twin-barge tow',
        difficulty: 'Ice Master',
        timeLimitSeconds: 180,
        bargeCount: 3,
        iceDensity: 0.9,
        currentStrength: 0.68,
        targetScore: 3200,
        unlockedByDefault: false,
      }),
    ]),
  });

  FjordHauler.GAME_STATES = GAME_STATES;
  FjordHauler.CONFIG = CONFIG;
})(window);
