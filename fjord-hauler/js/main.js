/**
 * Fjord Hauler - Application Entry Point
 * Bootstraps the game engine and UI controller once the DOM is ready.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});

  function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) {
      throw new Error('Fjord Hauler initialization failed: #game-canvas element missing.');
    }

    const engine = new FjordHauler.GameEngine(canvas);
    const ui = new FjordHauler.UIController(engine);

    ui.init();
    engine.start();

    // Expose read-safe runtime reference for debugging and future phase modules.
    FjordHauler.app = { engine, ui };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
