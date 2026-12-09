/**
 * Fjord Hauler - Player Input & 2D Barge Physics Controller
 * Handles keyboard (WASD / Arrow keys) and multi-touch directional helm inputs,
 * momentum-based 2D water physics, gradual turning, Arctic current drift,
 * wake trail emission, and navigable fjord channel boundaries.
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

  /**
   * Captures keyboard and on-screen touch/pointer directional inputs cleanly.
   */
  class InputController {
    constructor() {
      this.active = false;
      this.keys = new Set();
      this.touchControls = {
        forward: false,
        backward: false,
        left: false,
        right: false,
        haul: false,
      };
      this.activePointers = new Map();
      this.onFirstInputCallback = null;
      this.onInteractCallback = null;
      this.onDisconnectCallback = null;

      this.handleKeyDown = this.handleKeyDown.bind(this);
      this.handleKeyUp = this.handleKeyUp.bind(this);
      this.handleBlur = this.handleBlur.bind(this);
      this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    }

    init(touchContainer) {
      global.addEventListener('keydown', this.handleKeyDown);
      global.addEventListener('keyup', this.handleKeyUp);
      global.addEventListener('blur', this.handleBlur);
      if (global.document) {
        global.document.addEventListener('visibilitychange', this.handleVisibilityChange);
      }

      if (touchContainer) {
        this.bindTouchControls(touchContainer);
      }
    }

    setActive(isActive) {
      this.active = Boolean(isActive);
      if (!this.active) {
        this.reset();
      }
    }

    reset() {
      this.keys.clear();
      this.touchControls.forward = false;
      this.touchControls.backward = false;
      this.touchControls.left = false;
      this.touchControls.right = false;
      this.touchControls.haul = false;
      this.activePointers.clear();
      this.syncTouchButtonStates();
    }

    setOnFirstInput(callback) {
      this.onFirstInputCallback = callback;
    }

    setOnInteract(callback) {
      this.onInteractCallback = callback;
    }

    setOnDisconnect(callback) {
      this.onDisconnectCallback = callback;
    }

    notifyInputUsed() {
      if (this.active && typeof this.onFirstInputCallback === 'function') {
        this.onFirstInputCallback();
      }
    }

    handleKeyDown(event) {
      if (!this.active) return;

      const tag = event.target && event.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if ((event.key === 'e' || event.key === 'E') && !event.repeat) {
        if (typeof this.onInteractCallback === 'function') {
          this.onInteractCallback();
        }
        return;
      }

      if ((event.key === 'x' || event.key === 'X' || event.key === 'q' || event.key === 'Q') && !event.repeat) {
        if (typeof this.onDisconnectCallback === 'function') {
          this.onDisconnectCallback();
        }
        return;
      }

      const code = this.normalizeKey(event.key);
      if (!code) return;

      if (event.key.startsWith('Arrow') || event.key === ' ') {
        event.preventDefault();
      }

      this.keys.add(code);
      this.notifyInputUsed();
    }

    handleKeyUp(event) {
      const code = this.normalizeKey(event.key);
      if (!code) return;
      this.keys.delete(code);
    }

    handleBlur() {
      this.reset();
    }

    handleVisibilityChange() {
      if (global.document && global.document.hidden) {
        this.reset();
      }
    }

    normalizeKey(key) {
      switch (key) {
        case 'w':
        case 'W':
        case 'ArrowUp':
          return 'forward';
        case 's':
        case 'S':
        case 'ArrowDown':
          return 'backward';
        case 'a':
        case 'A':
        case 'ArrowLeft':
          return 'left';
        case 'd':
        case 'D':
        case 'ArrowRight':
          return 'right';
        case ' ':
          return 'haul';
        default:
          return null;
      }
    }

    bindTouchControls(container) {
      this.touchButtons = Array.from(container.querySelectorAll('[data-control]'));
      container.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      const releasePointer = (pointerId) => {
        if (!this.activePointers.has(pointerId)) return;
        this.activePointers.delete(pointerId);
        this.recomputeTouchState();
      };

      this.touchButtons.forEach((btn) => {
        const control = btn.getAttribute('data-control');

        btn.addEventListener('pointerdown', (e) => {
          if (!this.active) return;
          e.preventDefault();
          if (btn.setPointerCapture) {
            try {
              btn.setPointerCapture(e.pointerId);
            } catch (_err) {
              // Ignore synthetic event pointer capture errors.
            }
          }
          this.activePointers.set(e.pointerId, control);
          this.recomputeTouchState();
          this.notifyInputUsed();
        });

        btn.addEventListener('pointerup', (e) => releasePointer(e.pointerId));
        btn.addEventListener('pointercancel', (e) => releasePointer(e.pointerId));
        btn.addEventListener('lostpointercapture', (e) => releasePointer(e.pointerId));
      });
    }

    recomputeTouchState() {
      this.touchControls.forward = false;
      this.touchControls.backward = false;
      this.touchControls.left = false;
      this.touchControls.right = false;
      this.touchControls.haul = false;

      this.activePointers.forEach((ctrl) => {
        if (ctrl in this.touchControls) {
          this.touchControls[ctrl] = true;
        }
      });

      this.syncTouchButtonStates();
    }

    syncTouchButtonStates() {
      if (!this.touchButtons) return;
      this.touchButtons.forEach((btn) => {
        const ctrl = btn.getAttribute('data-control');
        const pressed = Boolean(this.touchControls[ctrl]);
        btn.classList.toggle('is-pressed', pressed);
        btn.setAttribute('aria-pressed', String(pressed));
      });
    }

    /**
     * Return normalized throttle (-1..1), steer (-1..1), and haul hold state.
     * @returns {{ throttle: number, steer: number, haul: boolean, hasInput: boolean }}
     */
    getAxes() {
      if (!this.active) {
        return { throttle: 0, steer: 0, haul: false, hasInput: false };
      }

      const fwd = this.keys.has('forward') || this.touchControls.forward;
      const bwd = this.keys.has('backward') || this.touchControls.backward;
      const left = this.keys.has('left') || this.touchControls.left;
      const right = this.keys.has('right') || this.touchControls.right;
      const haul = this.keys.has('haul') || this.touchControls.haul;

      const throttle = (fwd ? 1 : 0) - (bwd ? 1 : 0);
      const steer = (right ? 1 : 0) - (left ? 1 : 0);

      return {
        throttle,
        steer,
        haul,
        hasInput: throttle !== 0 || steer !== 0 || haul,
      };
    }
  }

  /**
   * Simulates 2D barge momentum, gradual rudder turning, water resistance,
   * Arctic current drift, wake ripples, and channel boundary clamping.
   */
  class BargeController {
    constructor() {
      this.logicalWidth = CONFIG.canvas.logicalWidth;
      this.logicalWaterHeight = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      this.x = this.logicalWidth * 0.5;
      this.y = this.logicalWaterHeight * 0.52;
      this.vx = 0;
      this.vy = 0;
      this.angle = -Math.PI / 2; // Bow pointing up-channel
      this.angularVel = 0;
      this.throttleInput = 0;
      this.steerInput = 0;
      this.speed = 0;
      this.forwardSpeed = 0;

      this.wakeNodes = [];
      this.wakeAccumulator = 0;
    }

    resetForLevel(level) {
      this.x = this.logicalWidth * 0.5;
      this.y = this.logicalWaterHeight * 0.56;
      this.vx = 0;
      this.vy = 0;
      this.angle = -Math.PI / 2;
      this.angularVel = 0;
      this.throttleInput = 0;
      this.steerInput = 0;
      this.speed = 0;
      this.forwardSpeed = 0;
      this.wakeNodes = [];
      this.wakeAccumulator = 0;
      this.currentLevel = level || CONFIG.levels[0];
    }

    /**
     * Advance 2D barge physics and wake trail.
     * @param {number} dt
     * @param {{ throttle: number, steer: number }} input
     * @param {object} level
     * @param {number} elapsed
     * @param {{ fx: number, fy: number, torqueBias?: number }|null} [currentForce]
     */
    update(dt, input, level, elapsed, currentForce = null) {
      this.currentLevel = level || CONFIG.levels[0];
      const env = this.currentLevel.environment || CONFIG.levels[0].environment;
      const handling = this.currentLevel.handling || {};
      const thrustScale = handling.thrustScale || 1;
      const turnScale = handling.turnScale || 1;

      // Smooth input ramping on engage, crisp engine cut on release so hull momentum glides naturally
      const throttleRate = Math.abs(input.throttle) > 0.01 ? 8.5 : 18;
      const steerRate = Math.abs(input.steer) > 0.01 ? 8.5 : 12;
      this.throttleInput = lerp(this.throttleInput, input.throttle, Math.min(1, dt * throttleRate));
      this.steerInput = lerp(this.steerInput, input.steer, Math.min(1, dt * steerRate));

      const currentSpeed = Math.hypot(this.vx, this.vy);

      // Gradual rudder turning scaled cleanly by level handling config
      const turnMobility = 0.68 + 0.32 * Math.min(1, currentSpeed / 100);
      const targetAngularVel = this.steerInput * CONFIG.player.turnRate * turnScale * turnMobility;
      this.angularVel = lerp(this.angularVel, targetAngularVel, Math.min(1, dt * 6.5));
      this.angle += this.angularVel * dt;

      // Forward & lateral unit vectors
      const fx = Math.cos(this.angle);
      const fy = Math.sin(this.angle);
      const rx = -fy;
      const ry = fx;

      // Apply forward/reverse propulsion scaled by level balance
      if (Math.abs(this.throttleInput) > 0.01) {
        const accelScale = this.throttleInput > 0 ? 1 : 0.6;
        const thrust = this.throttleInput * CONFIG.player.acceleration * thrustScale * accelScale;
        this.vx += fx * thrust * dt;
        this.vy += fy * thrust * dt;
      }

      // Dynamic Arctic water current influence (smoothly blended across zones)
      const currentStrength = this.currentLevel.currentStrength || 0.1;
      const currentX = currentForce
        ? currentForce.fx
        : Math.sin(elapsed * 0.45 + this.y * 0.015) * currentStrength * 26;
      const currentY = currentForce ? currentForce.fy : currentStrength * 14;

      // Subtle hydrodynamic current momentum coupling + gentle cross-current yaw nudge
      this.vx += currentX * 0.42 * dt;
      this.vy += currentY * 0.42 * dt;
      if (currentForce && currentForce.torqueBias) {
        const crossFlow = (rx * currentX + ry * currentY) / 62;
        this.angle += crossFlow * currentForce.torqueBias * dt;
      }

      // Anisotropic water resistance (smooth forward coasting + firm lateral keel grip)
      let fwdVel = this.vx * fx + this.vy * fy;
      let latVel = this.vx * rx + this.vy * ry;

      const fwdDragRate = Math.abs(this.throttleInput) > 0.05 ? 0.62 : 0.36;
      fwdVel *= Math.pow(fwdDragRate, dt);
      latVel *= Math.pow(0.05, dt);

      // Clamp forward & reverse speeds
      fwdVel = clamp(fwdVel, -CONFIG.player.reverseSpeed, CONFIG.player.maxSpeed);

      this.vx = fx * fwdVel + rx * latVel;
      this.vy = fy * fwdVel + ry * latVel;

      this.x += (this.vx + currentX * 0.65) * dt;
      this.y += (this.vy + currentY * 0.65) * dt;

      // Enforce navigable fjord channel boundaries
      this.constrainToChannel(env);

      this.forwardSpeed = this.vx * fx + this.vy * fy;
      this.speed = Math.hypot(this.vx, this.vy);

      // Emit & update wake trail behind stern
      this.updateWake(dt, fx, fy);
    }

    /**
     * Apply controlled capstan hauling acceleration toward an active rig.
     * Preserves momentum, water drag, steering, and channel boundaries.
     * @param {number} ux - Unit vector X toward rig
     * @param {number} uy - Unit vector Y toward rig
     * @param {number} safetyFactor - 0..1 tension-limited pull multiplier
     * @param {number} dt
     */
    applyHaulPull(ux, uy, safetyFactor, dt) {
      if (safetyFactor <= 0.01) return;

      const handling = (this.currentLevel && this.currentLevel.handling) || {};
      const haulScale = handling.haulPullScale || 1;
      const currentAlongPull = this.vx * ux + this.vy * uy;
      const maxPull = CONFIG.hauling.maxHaulSpeed * haulScale * safetyFactor;

      if (currentAlongPull < maxPull) {
        const pullAccel = CONFIG.hauling.pullAcceleration * haulScale * safetyFactor;
        const deltaV = Math.min(pullAccel * dt, maxPull - currentAlongPull);
        this.vx += ux * deltaV;
        this.vy += uy * deltaV;
      }

      this.speed = Math.hypot(this.vx, this.vy);
      this.forwardSpeed =
        this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
    }

    constrainToChannel(env) {
      const narrow = env.channelNarrowing || 0.14;
      const yRatio = clamp(this.y / this.logicalWaterHeight, 0, 1);

      // Match shoreline contour from environment.js
      const leftMarginPx =
        yRatio < 0.72
          ? this.logicalWidth * lerp(narrow, narrow * 0.55, yRatio / 0.72)
          : this.logicalWidth * lerp(narrow * 0.55, 0.04, (yRatio - 0.72) / 0.28);

      const rightMarginPx =
        yRatio < 0.74
          ? this.logicalWidth * lerp(narrow, narrow * 0.52, yRatio / 0.74)
          : this.logicalWidth * lerp(narrow * 0.52, 0.04, (yRatio - 0.74) / 0.26);

      const hullPadX = 68;
      const minX = leftMarginPx + hullPadX;
      const maxX = this.logicalWidth - rightMarginPx - hullPadX;
      const minY = 44;
      const maxY = this.logicalWaterHeight - 54;

      if (this.x < minX) {
        this.x = minX;
        if (this.vx < 0) this.vx *= -0.12;
      } else if (this.x > maxX) {
        this.x = maxX;
        if (this.vx > 0) this.vx *= -0.12;
      }

      if (this.y < minY) {
        this.y = minY;
        if (this.vy < 0) this.vy *= -0.12;
      } else if (this.y > maxY) {
        this.y = maxY;
        if (this.vy > 0) this.vy *= -0.12;
      }
    }

    updateWake(dt, fx, fy) {
      for (let i = this.wakeNodes.length - 1; i >= 0; i -= 1) {
        const node = this.wakeNodes[i];
        node.age += dt;
        node.radius += dt * 16;
        if (node.age >= node.maxAge) {
          this.wakeNodes.splice(i, 1);
        }
      }

      if (this.speed > 12) {
        this.wakeAccumulator += dt * (3.5 + Math.min(8, this.speed / 24));
        if (this.wakeNodes.length === 0 || this.wakeAccumulator >= 1) {
          this.wakeAccumulator = Math.max(0, this.wakeAccumulator - 1);
          const sternDist = 48;
          this.wakeNodes.push({
            x: this.x - fx * sternDist,
            y: this.y - fy * sternDist,
            angle: this.angle,
            radius: 10,
            age: 0,
            maxAge: 1.15,
            speedRatio: clamp(this.speed / CONFIG.player.maxSpeed, 0.1, 1),
          });
          if (this.wakeNodes.length > 32) {
            this.wakeNodes.shift();
          }
        }
      }
    }

    /**
     * Logical coordinates of bow or stern tow hitch point on the barge.
     * @param {'bow'|'stern'} [end]
     * @returns {{ x: number, y: number }}
     */
    getAttachmentPoint(end = 'stern') {
      const fx = Math.cos(this.angle);
      const fy = Math.sin(this.angle);
      const offset = end === 'bow' ? 48 : -44;
      return {
        x: this.x + fx * offset,
        y: this.y + fy * offset,
      };
    }

    /**
     * Pick whichever tow hitch (bow or stern) is closest to target coordinates.
     * @param {number} targetX
     * @param {number} targetY
     * @returns {{ end: 'bow'|'stern', point: { x: number, y: number } }}
     */
    getNearestAttachmentInfo(targetX, targetY) {
      const bow = this.getAttachmentPoint('bow');
      const stern = this.getAttachmentPoint('stern');
      const bowDist = Math.hypot(targetX - bow.x, targetY - bow.y);
      const sternDist = Math.hypot(targetX - stern.x, targetY - stern.y);
      return bowDist <= sternDist
        ? { end: 'bow', point: bow }
        : { end: 'stern', point: stern };
    }

    /**
     * Snapshot for rendering and camera follow.
     */
    getSnapshot() {
      return {
        x: this.x,
        y: this.y,
        nx: this.x / this.logicalWidth,
        ny: this.y / this.logicalWaterHeight,
        vx: this.vx,
        vy: this.vy,
        angle: this.angle,
        angularVel: this.angularVel,
        throttleInput: this.throttleInput,
        steerInput: this.steerInput,
        speed: this.speed,
        forwardSpeed: this.forwardSpeed,
        wakeNodes: this.wakeNodes,
      };
    }
  }

  FjordHauler.InputController = InputController;
  FjordHauler.BargeController = BargeController;
})(window);
