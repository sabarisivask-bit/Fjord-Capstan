/**
 * Fjord Hauler - Reusable 2D Arctic Cargo Barge Sprite
 * Renders a 360-degree orientable overhead-3/4 wooden cargo barge with cargo containers,
 * metal anchor points, rope attachment hitches, water reflection, wake trails,
 * directional feedback, and wave-synced floating animation.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  const CONTAINER_PALETTES = [
    { body: '#1A6E88', rib: '#114A5E', top: '#4BA4BF', trim: '#EAF8FC' },
    { body: '#8C492E', rib: '#632F1B', top: '#B66A4A', trim: '#F4DFCC' },
    { body: '#375970', rib: '#233B4C', top: '#5D86A1', trim: '#DCEFF7' },
  ];

  class BargeSprite {
    constructor() {
      this.x = 0;
      this.y = 0;
      this.scale = 1;
      this.bobOffset = 0;
      this.rollAngle = 0;
      this.smoothSteer = 0;
      this.cargoShiftY = 0;
    }

    /**
     * Compute smooth wave-synced heave, turn banking, and subtle cargo inertial sway.
     * @param {number} elapsed
     * @param {number} waveAmplitude
     * @param {number} waveSpeed
     * @param {number} steerInput
     * @param {number} speedNorm
     */
    computeMotion(elapsed, waveAmplitude = 1, waveSpeed = 1, steerInput = 0, speedNorm = 0) {
      const ampScale = 0.65 + waveAmplitude * 0.4;
      const spd = 0.8 + waveSpeed * 0.45;
      this.smoothSteer += (steerInput - this.smoothSteer) * 0.16;
      const lateralTurn = -this.smoothSteer * (0.45 + speedNorm * 0.9);
      this.cargoShiftY += (lateralTurn * 1.65 - this.cargoShiftY) * 0.18;

      this.bobOffset = Math.sin(elapsed * spd * 1.4) * (CONFIG.bargeSprite.bobAmplitude * 0.72) * ampScale;
      this.rollAngle =
        Math.sin(elapsed * spd * 1.05 + 0.7) * 0.025 * ampScale + this.smoothSteer * 0.052;
      return {
        bobOffset: this.bobOffset,
        rollAngle: this.rollAngle,
        cargoShiftY: this.cargoShiftY,
      };
    }

    /**
     * Render wake ripples behind the moving barge in world-to-screen coordinates.
     * @param {CanvasRenderingContext2D} ctx
     * @param {Array} wakeNodes
     * @param {function(number, number): {x: number, y: number}} mapPoint
     * @param {number} unitScale
     */
    renderWakeTrail(ctx, wakeNodes, mapPoint, unitScale = 1) {
      if (!wakeNodes || !wakeNodes.length) return;

      ctx.save();
      for (let i = 0; i < wakeNodes.length; i += 1) {
        const node = wakeNodes[i];
        const progress = node.age / node.maxAge;
        const alpha = (1 - progress) * 0.34 * node.speedRatio;
        if (alpha <= 0.01) continue;

        const pt = mapPoint(node.x, node.y);
        const rx = (node.radius * 1.25) * unitScale;
        const ry = (node.radius * 0.52) * unitScale;

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(node.angle);

        ctx.strokeStyle = `rgba(218, 246, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, (1.8 - progress) * unitScale);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.45, ry, 0, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();

        // Twin V-wake foam pips
        ctx.fillStyle = `rgba(234, 248, 252, ${(alpha * 0.7).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(-rx * 0.25, -ry * 0.85, 2 * unitScale, 0, Math.PI * 2);
        ctx.arc(-rx * 0.25, ry * 0.85, 2 * unitScale, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Draw the complete reusable 2D overhead-3/4 barge sprite.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} options
     */
    render(ctx, options) {
      const {
        x,
        y,
        angle = -Math.PI / 2,
        scale = 1,
        elapsed = 0,
        cargoCount = 1,
        waveAmplitude = 1,
        waveSpeed = 1,
        ambientDim = 0,
        speed = 0,
        throttleInput = 0,
        steerInput = 0,
      } = options;

      this.x = x;
      this.y = y;
      this.scale = scale;

      const speedNorm = Math.min(1, speed / CONFIG.player.maxSpeed);

      const { bobOffset, rollAngle, cargoShiftY } = this.computeMotion(
        elapsed,
        waveAmplitude,
        waveSpeed,
        steerInput,
        speedNorm
      );

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // 1. Water reflection beneath & slightly down-screen from hull
      this.drawWaterReflection(ctx, angle, elapsed, bobOffset);

      // 2. Subtle waterline ripple ring
      this.drawWaterWakeRing(ctx, angle, elapsed, bobOffset, speedNorm);

      // 3. Oriented floating barge hull (bow points along angle)
      ctx.save();
      ctx.translate(0, bobOffset);
      ctx.rotate(angle);

      // Subtle lateral squish/bank during turning for natural motion
      const bankScaleY = 1 - Math.abs(rollAngle) * 0.55;
      ctx.scale(1, bankScaleY);

      if (Math.abs(throttleInput) > 0.05 || speedNorm > 0.06) {
        this.drawPropellerWash(ctx, elapsed, throttleInput, speedNorm);
        this.drawBowWaveAndHeading(ctx, elapsed, speedNorm, steerInput);
      }

      this.drawWoodenHull(ctx);
      this.drawCargoContainers(ctx, cargoCount, cargoShiftY, elapsed);
      this.drawMetalAnchorPoints(ctx);
      this.drawRopeAttachments(ctx, elapsed);
      this.drawLanternAndLighting(ctx, elapsed, ambientDim);

      ctx.restore();
      ctx.restore();
    }

    drawWaterReflection(ctx, angle, elapsed, bobOffset) {
      ctx.save();
      ctx.translate(4, 12 - bobOffset * 0.3);
      ctx.rotate(angle);

      ctx.fillStyle = 'rgba(3, 13, 22, 0.36)';
      ctx.beginPath();
      ctx.moveTo(-48, -21);
      ctx.lineTo(34, -21);
      ctx.lineTo(56, 0);
      ctx.lineTo(34, 21);
      ctx.lineTo(-48, 21);
      ctx.closePath();
      ctx.fill();

      // Subtle water ripple shimmer across reflection
      ctx.strokeStyle = 'rgba(121, 207, 229, 0.18)';
      ctx.lineWidth = 1.2;
      for (let i = -1; i <= 1; i += 1) {
        const shift = Math.sin(elapsed * 2.4 + i) * 5;
        ctx.beginPath();
        ctx.moveTo(-40 + shift, i * 8);
        ctx.lineTo(36 + shift, i * 8);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawWaterWakeRing(ctx, angle, elapsed, bobOffset, speedNorm) {
      ctx.save();
      ctx.translate(0, bobOffset * 0.35);
      ctx.rotate(angle);

      const pulse = Math.sin(elapsed * 2.1) * 2.5;
      const alpha = 0.2 + speedNorm * 0.16;
      ctx.strokeStyle = `rgba(210, 244, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(2, 0, 62 + pulse, 26 + pulse * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    drawPropellerWash(ctx, elapsed, throttleInput, speedNorm) {
      const intensity = Math.max(Math.abs(throttleInput), speedNorm * 0.7);
      if (intensity <= 0.05) return;

      const isReverse = throttleInput < -0.1;
      const startX = isReverse ? 54 : -50;
      const dir = isReverse ? 1 : -1;

      ctx.save();
      for (let i = 0; i < 4; i += 1) {
        const offset = ((elapsed * 42 + i * 9) % 34) * dir;
        const spread = (i - 1.5) * 3.5;
        const alpha = (1 - Math.abs(offset) / 36) * 0.42 * intensity;
        ctx.fillStyle = `rgba(220, 248, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(startX + offset, spread, 2.2 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawBowWaveAndHeading(ctx, elapsed, speedNorm, steerInput) {
      ctx.save();
      // V-shaped bow wave spray when moving forward
      if (speedNorm > 0.08) {
        const waveAlpha = Math.min(0.45, speedNorm * 0.45);
        ctx.strokeStyle = `rgba(234, 248, 252, ${waveAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(57, 0);
        ctx.quadraticCurveTo(36, -18 - speedNorm * 7, 14, -26 - speedNorm * 8);
        ctx.moveTo(57, 0);
        ctx.quadraticCurveTo(36, 18 + speedNorm * 7, 14, 26 + speedNorm * 8);
        ctx.stroke();
      }

      // Subtle directional bow chevron indicator
      const pulse = 0.55 + 0.35 * Math.sin(elapsed * 4);
      const chevronX = 69 + speedNorm * 6;
      const steerOffsetY = steerInput * 5;
      ctx.strokeStyle = `rgba(121, 207, 229, ${(0.45 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(chevronX - 6, -7 + steerOffsetY);
      ctx.lineTo(chevronX, steerOffsetY);
      ctx.lineTo(chevronX - 6, 7 + steerOffsetY);
      ctx.stroke();

      ctx.restore();
    }

    drawWoodenHull(ctx) {
      const { hullWoodDark, hullWoodMid, hullWoodLight, ironTrim } = CONFIG.bargeSprite;

      // Outer hull shadow & dark oak frame
      ctx.beginPath();
      ctx.moveTo(-48, -21);
      ctx.lineTo(32, -21);
      ctx.lineTo(56, 0);
      ctx.lineTo(32, 21);
      ctx.lineTo(-48, 21);
      ctx.closePath();

      const hullGrad = ctx.createLinearGradient(0, -22, 0, 22);
      hullGrad.addColorStop(0, hullWoodLight);
      hullGrad.addColorStop(0.5, hullWoodMid);
      hullGrad.addColorStop(1, hullWoodDark);
      ctx.fillStyle = hullGrad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(234, 248, 252, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Recessed wooden plank deck
      ctx.beginPath();
      ctx.moveTo(-44, -17);
      ctx.lineTo(30, -17);
      ctx.lineTo(49, 0);
      ctx.lineTo(30, 17);
      ctx.lineTo(-44, 17);
      ctx.closePath();
      ctx.fillStyle = '#7E5335';
      ctx.fill();

      // Longitudinal deck timber plank seams
      ctx.strokeStyle = 'rgba(38, 20, 10, 0.5)';
      ctx.lineWidth = 0.9;
      [-11, -5.5, 0, 5.5, 11].forEach((py) => {
        ctx.beginPath();
        ctx.moveTo(-43, py);
        ctx.lineTo(Math.abs(py) > 6 ? 34 : 43, py);
        ctx.stroke();
      });

      // Transverse deck beams
      ctx.strokeStyle = 'rgba(42, 22, 11, 0.3)';
      for (let bx = -32; bx <= 28; bx += 15) {
        ctx.beginPath();
        ctx.moveTo(bx, -16);
        ctx.lineTo(bx, 16);
        ctx.stroke();
      }

      // Reinforced iron ice-breaker bow cap & stern plate
      ctx.fillStyle = ironTrim;
      ctx.beginPath();
      ctx.moveTo(31, -19);
      ctx.lineTo(56, 0);
      ctx.lineTo(31, 19);
      ctx.lineTo(27, 15);
      ctx.lineTo(47, 0);
      ctx.lineTo(27, -15);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#4B6170';
      ctx.fillRect(-49, -19, 4.5, 38);
    }

    drawCargoContainers(ctx, cargoCount, cargoShiftY = 0, elapsed = 0) {
      const count = Math.max(1, Math.min(3, cargoCount));
      const containerL = 21;
      const containerW = 24;
      const gap = 3;
      const totalL = count * containerL + (count - 1) * gap;
      const startX = -totalL / 2 - 2;

      for (let i = 0; i < count; i += 1) {
        const pal = CONTAINER_PALETTES[i % CONTAINER_PALETTES.length];
        const cx = startX + i * (containerL + gap);
        const microSway = Math.sin(elapsed * 2.3 + i * 0.8) * 0.35;
        const cy = -containerW / 2 + Math.max(-2.4, Math.min(2.4, cargoShiftY + microSway));
        this.drawSingleContainer(ctx, cx, cy, containerL, containerW, pal);
      }
    }

    drawSingleContainer(ctx, x, y, l, w, pal) {
      // Drop shadow onto deck
      ctx.fillStyle = 'rgba(18, 10, 5, 0.42)';
      ctx.fillRect(x + 2, y + 2.5, l, w);

      // Container roof & body
      ctx.fillStyle = pal.body;
      ctx.fillRect(x, y, l, w);

      // Corrugated ribs across width
      ctx.fillStyle = pal.rib;
      for (let rx = x + 3; rx < x + l - 2; rx += 4.5) {
        ctx.fillRect(rx, y + 2, 1.8, w - 4);
      }

      // Upper bevel highlight
      ctx.fillStyle = pal.top;
      ctx.fillRect(x, y, l, 3.2);

      // Light Arctic snow dusting along container edge
      ctx.fillStyle = 'rgba(234, 248, 252, 0.65)';
      ctx.fillRect(x + 2, y + 1, l - 4, 2);

      // Center cargo stripe & corner frame
      ctx.fillStyle = pal.trim;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(x + l * 0.42, y + 3, 2.2, w - 6);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = 'rgba(7, 24, 39, 0.65)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, l, w);
    }

    drawMetalAnchorPoints(ctx) {
      // Four corner iron mooring bollards
      const bollards = [
        { x: -39, y: -14 },
        { x: -39, y: 14 },
        { x: 28, y: -14 },
        { x: 28, y: 14 },
      ];

      bollards.forEach((b) => {
        ctx.fillStyle = '#253746';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#A7BDCC';
        ctx.beginPath();
        ctx.arc(b.x - 0.5, b.y - 0.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      });

      // Bow hawsepipe & visible iron anchor mounted at starboard bow
      ctx.save();
      ctx.translate(38, 9);
      ctx.fillStyle = '#1B2D3C';
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#B7CAD6';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Anchor shank & flukes
      ctx.strokeStyle = '#9DB4C4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(5, 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1.5, 7);
      ctx.quadraticCurveTo(6, 7.5, 6.5, 3);
      ctx.stroke();
      ctx.restore();
    }

    drawRopeAttachments(ctx, elapsed) {
      const ropeColor = CONFIG.bargeSprite.ropeColor;

      // Bow & stern tow hitch rings
      const hitches = [
        { x: 52, y: 0, dir: 1 },
        { x: -48, y: 0, dir: -1 },
      ];

      hitches.forEach((hitch) => {
        ctx.save();
        ctx.translate(hitch.x, hitch.y);
        ctx.strokeStyle = '#C9DCE8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.stroke();

        // Trailing rope hitch loop ready for capstan towline
        const sway = Math.sin(elapsed * 2.4 + hitch.x) * 1.8;
        ctx.strokeStyle = ropeColor;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(hitch.dir * 6, 4 + sway, hitch.dir * 4, 8 + sway);
        ctx.stroke();
        ctx.restore();
      });

      // Coiled hawser rope on stern deck
      ctx.save();
      ctx.translate(-39, 0);
      ctx.strokeStyle = ropeColor;
      ctx.lineWidth = 1.5;
      for (let r = 4.5; r >= 1.5; r -= 1.5) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawLanternAndLighting(ctx, elapsed, ambientDim) {
      const lanternX = -43;
      const lanternY = -9;

      const pulse = 0.78 + 0.22 * Math.sin(elapsed * 3.4);
      const glowRadius = 22 + ambientDim * 20;
      const halo = ctx.createRadialGradient(lanternX, lanternY, 1, lanternX, lanternY, glowRadius);
      halo.addColorStop(0, `rgba(255, 224, 155, ${(0.88 * pulse).toFixed(3)})`);
      halo.addColorStop(0.42, `rgba(255, 198, 108, ${(0.3 * pulse).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(255, 198, 108, 0)');

      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = CONFIG.bargeSprite.lanternColor;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  FjordHauler.BargeSprite = BargeSprite;
})(window);
