/**
 * Fjord Hauler - Reusable 2D Arctic Cargo Barge Sprite
 * Renders a detailed wooden cargo barge with containers, metal anchor points,
 * rope attachment hitches, water reflection, lantern glow, and wave-synced floating motion.
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  const CONTAINER_PALETTES = [
    { body: '#1A6E88', rib: '#125065', top: '#4EA3BD', trim: '#EAF8FC' },
    { body: '#8C492E', rib: '#6A331E', top: '#B16443', trim: '#F4DFCC' },
    { body: '#375970', rib: '#264053', top: '#5B839E', trim: '#DCEFF7' },
  ];

  class BargeSprite {
    constructor() {
      this.x = 0;
      this.y = 0;
      this.scale = 1;
      this.bobOffset = 0;
      this.rollAngle = 0;
    }

    /**
     * Compute smooth wave-synced heave and roll for a given timestamp.
     * @param {number} elapsed
     * @param {number} waveAmplitude
     * @param {number} waveSpeed
     */
    computeMotion(elapsed, waveAmplitude = 1, waveSpeed = 1) {
      const ampScale = 0.65 + waveAmplitude * 0.45;
      const spd = 0.8 + waveSpeed * 0.45;
      this.bobOffset = Math.sin(elapsed * spd * 1.4) * CONFIG.bargeSprite.bobAmplitude * ampScale;
      this.rollAngle = Math.sin(elapsed * spd * 1.05 + 0.7) * CONFIG.bargeSprite.rollAmplitude * ampScale;
      return {
        bobOffset: this.bobOffset,
        rollAngle: this.rollAngle,
      };
    }

    /**
     * Draw the complete reusable barge sprite at (x, y).
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} options
     * @param {number} options.x
     * @param {number} options.y
     * @param {number} [options.scale=1]
     * @param {number} [options.elapsed=0]
     * @param {number} [options.cargoCount=1]
     * @param {number} [options.waveAmplitude=1]
     * @param {number} [options.waveSpeed=1]
     * @param {number} [options.ambientDim=0]
     */
    render(ctx, options) {
      const {
        x,
        y,
        scale = 1,
        elapsed = 0,
        cargoCount = 1,
        waveAmplitude = 1,
        waveSpeed = 1,
        ambientDim = 0,
      } = options;

      this.x = x;
      this.y = y;
      this.scale = scale;

      const { bobOffset, rollAngle } = this.computeMotion(elapsed, waveAmplitude, waveSpeed);

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // 1. Water reflection & wake ripples beneath the waterline
      this.drawWaterReflection(ctx, elapsed, bobOffset, cargoCount);
      this.drawWaterWake(ctx, elapsed, bobOffset);

      // 2. Floating hull body transformed by heave & roll
      ctx.save();
      ctx.translate(0, bobOffset);
      ctx.rotate(rollAngle);

      this.drawWoodenHull(ctx);
      this.drawCargoContainers(ctx, cargoCount);
      this.drawMetalAnchorPoints(ctx);
      this.drawRopeAttachments(ctx, elapsed);
      this.drawLanternAndLighting(ctx, elapsed, ambientDim);

      ctx.restore();
      ctx.restore();
    }

    drawWaterReflection(ctx, elapsed, bobOffset, cargoCount) {
      ctx.save();
      ctx.translate(0, 26 - bobOffset * 0.25);

      // Inverted hull silhouette reflection
      ctx.fillStyle = 'rgba(4, 15, 25, 0.32)';
      ctx.beginPath();
      ctx.moveTo(-98, 0);
      ctx.lineTo(96, 0);
      ctx.lineTo(80, 22);
      ctx.lineTo(-82, 22);
      ctx.closePath();
      ctx.fill();

      // Subtle cargo container color tint in reflection
      const count = Math.max(1, Math.min(3, cargoCount));
      for (let i = 0; i < count; i += 1) {
        const cx = -42 + i * 38;
        ctx.fillStyle = 'rgba(18, 86, 108, 0.2)';
        ctx.fillRect(cx, 6, 30, 14);
      }

      // Warm lantern shimmer on water
      const glowPulse = 0.16 + 0.06 * Math.sin(elapsed * 3.1);
      const shimmerGrad = ctx.createRadialGradient(-78, 12, 2, -78, 14, 34);
      shimmerGrad.addColorStop(0, `rgba(255, 214, 138, ${glowPulse.toFixed(3)})`);
      shimmerGrad.addColorStop(1, 'rgba(255, 214, 138, 0)');
      ctx.fillStyle = shimmerGrad;
      ctx.fillRect(-114, 0, 72, 34);

      // Rippling horizontal water streaks cutting through reflection
      ctx.strokeStyle = 'rgba(121, 207, 229, 0.22)';
      ctx.lineWidth = 1.2;
      for (let r = 0; r < 4; r += 1) {
        const ry = 5 + r * 5.5;
        const shift = Math.sin(elapsed * 2.2 + r * 1.4) * 8;
        ctx.beginPath();
        ctx.moveTo(-88 + shift, ry);
        ctx.lineTo(86 + shift, ry);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawWaterWake(ctx, elapsed, bobOffset) {
      ctx.save();
      ctx.translate(0, 17 + bobOffset * 0.45);

      const pulse = Math.sin(elapsed * 2.1) * 4;
      ctx.strokeStyle = 'rgba(234, 248, 252, 0.26)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 108 + pulse, 10, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(121, 207, 229, 0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 4, 126 - pulse * 0.6, 13, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    drawWoodenHull(ctx) {
      const { hullWoodDark, hullWoodMid, hullWoodLight, ironTrim } = CONFIG.bargeSprite;

      // Shadowed lower keel/waterline hull
      ctx.beginPath();
      ctx.moveTo(-98, 2);
      ctx.lineTo(94, 2);
      ctx.lineTo(114, -13);
      ctx.lineTo(86, 17);
      ctx.lineTo(-86, 17);
      ctx.lineTo(-104, 7);
      ctx.closePath();

      const lowerGrad = ctx.createLinearGradient(0, -4, 0, 18);
      lowerGrad.addColorStop(0, hullWoodMid);
      lowerGrad.addColorStop(0.55, hullWoodDark);
      lowerGrad.addColorStop(1, '#27160C');
      ctx.fillStyle = lowerGrad;
      ctx.fill();

      // Upper wooden bulwark / side planking
      ctx.beginPath();
      ctx.moveTo(-98, -9);
      ctx.lineTo(96, -9);
      ctx.lineTo(114, -13);
      ctx.lineTo(94, 2);
      ctx.lineTo(-98, 2);
      ctx.closePath();
      const upperGrad = ctx.createLinearGradient(0, -13, 0, 2);
      upperGrad.addColorStop(0, hullWoodLight);
      upperGrad.addColorStop(1, hullWoodMid);
      ctx.fillStyle = upperGrad;
      ctx.fill();

      // Horizontal timber plank seams
      ctx.strokeStyle = 'rgba(30, 16, 8, 0.55)';
      ctx.lineWidth = 1;
      [-4, 1, 7, 12].forEach((py) => {
        ctx.beginPath();
        ctx.moveTo(-94, py);
        ctx.lineTo(92 + (py < 2 ? 12 : -4), py);
        ctx.stroke();
      });

      // Vertical hull timber ribs
      ctx.strokeStyle = 'rgba(34, 18, 9, 0.35)';
      for (let rx = -76; rx <= 76; rx += 22) {
        ctx.beginPath();
        ctx.moveTo(rx, -8);
        ctx.lineTo(rx - 2, 14);
        ctx.stroke();
      }

      // Deck floor edge & gunwale cap rail
      ctx.fillStyle = '#9D6D49';
      ctx.fillRect(-100, -11, 200, 3.2);
      ctx.strokeStyle = 'rgba(234, 248, 252, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-100, -11);
      ctx.lineTo(114, -13);
      ctx.stroke();

      // Reinforced steel ice-breaker bow prow & stern plates
      ctx.fillStyle = ironTrim;
      ctx.beginPath();
      ctx.moveTo(92, -10);
      ctx.lineTo(114, -13);
      ctx.lineTo(96, 14);
      ctx.lineTo(84, 16);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#4B6170';
      ctx.fillRect(-101, -10, 12, 20);

      // Subtle frost & ice crust along the waterline
      ctx.strokeStyle = 'rgba(216, 245, 255, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-88, 15.5);
      ctx.lineTo(86, 15.5);
      ctx.stroke();
    }

    drawCargoContainers(ctx, cargoCount) {
      const count = Math.max(1, Math.min(3, cargoCount));
      const containerW = 46;
      const containerH = 22;
      const gap = 5;
      const totalW = count * containerW + (count - 1) * gap;
      const startX = -totalW / 2 + 2;

      for (let i = 0; i < count; i += 1) {
        const pal = CONTAINER_PALETTES[i % CONTAINER_PALETTES.length];
        const cx = startX + i * (containerW + gap);
        const cy = -11 - containerH;

        this.drawSingleContainer(ctx, cx, cy, containerW, containerH, pal);
      }

      // Optional top stacked crate when 3 containers are loaded
      if (count >= 2) {
        const topW = 36;
        const topH = 16;
        const topX = -topW / 2 + (count === 3 ? 0 : 8);
        const topY = -11 - containerH - topH;
        this.drawSingleContainer(ctx, topX, topY, topW, topH, CONTAINER_PALETTES[2]);
      }
    }

    drawSingleContainer(ctx, x, y, w, h, pal) {
      // Main container box
      ctx.fillStyle = pal.body;
      ctx.fillRect(x, y, w, h);

      // Corrugated vertical steel ribs
      ctx.fillStyle = pal.rib;
      for (let rx = x + 4; rx < x + w - 3; rx += 5) {
        ctx.fillRect(rx, y + 2, 2, h - 4);
      }

      // Top highlight edge + snow dusting
      ctx.fillStyle = pal.top;
      ctx.fillRect(x, y, w, 3);
      ctx.fillStyle = 'rgba(234, 248, 252, 0.72)';
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + w - 1, y);
      ctx.lineTo(x + w - 3, y - 2.2);
      ctx.lineTo(x + 4, y - 2.2);
      ctx.closePath();
      ctx.fill();

      // Corner structural frame & stripe
      ctx.strokeStyle = 'rgba(7, 24, 39, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = pal.trim;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x + 4, y + h * 0.48, w - 8, 2);
      ctx.globalAlpha = 1;
    }

    drawMetalAnchorPoints(ctx) {
      // Fore & aft twin-post iron mooring bollards
      const bollards = [-88, -76, 78, 90];
      bollards.forEach((bx) => {
        ctx.fillStyle = '#253746';
        ctx.fillRect(bx - 3, -15, 6, 4.5);
        ctx.fillStyle = '#97AEBE';
        ctx.fillRect(bx - 4, -16.5, 8, 2);
      });

      // Bow hawsepipe ring + hanging iron bower anchor
      ctx.save();
      ctx.translate(97, -3);
      ctx.fillStyle = '#1B2D3C';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#AFC4D3';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Anchor shank & flukes
      ctx.strokeStyle = '#8FA6B7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(0, 11);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-4.5, 8.5);
      ctx.quadraticCurveTo(0, 13.5, 4.5, 8.5);
      ctx.stroke();
      ctx.restore();
    }

    drawRopeAttachments(ctx, elapsed) {
      const ropeColor = CONFIG.bargeSprite.ropeColor;

      // Bow & stern forged tow rings
      const hitches = [
        { x: 109, y: -12, dir: 1 },
        { x: -101, y: -9, dir: -1 },
      ];

      hitches.forEach((hitch) => {
        ctx.save();
        ctx.translate(hitch.x, hitch.y);

        // Metal bracket & tow ring
        ctx.strokeStyle = '#B7CAD6';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
        ctx.stroke();

        // Short trailing hawser rope loop ready for capstan attachment
        const sway = Math.sin(elapsed * 2.2 + hitch.x) * 1.4;
        ctx.strokeStyle = ropeColor;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 1);
        ctx.quadraticCurveTo(hitch.dir * 6, 9 + sway, hitch.dir * 2, 13 + sway);
        ctx.stroke();

        ctx.restore();
      });

      // Coiled rope bundle on stern deck
      ctx.save();
      ctx.translate(-82, -11.5);
      ctx.strokeStyle = ropeColor;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.ellipse(0, -i * 1.4, 7 - i * 1.2, 2.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawLanternAndLighting(ctx, elapsed, ambientDim) {
      const lanternX = -78;
      const lanternY = -30;

      // Stern navigation mast
      ctx.strokeStyle = '#9DB3C3';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(lanternX, -11);
      ctx.lineTo(lanternX, lanternY);
      ctx.stroke();

      // Warm radial lantern glow (brighter in darker/stormy levels)
      const pulse = 0.78 + 0.22 * Math.sin(elapsed * 3.4);
      const glowRadius = 26 + ambientDim * 22;
      const halo = ctx.createRadialGradient(lanternX, lanternY, 1, lanternX, lanternY, glowRadius);
      halo.addColorStop(0, `rgba(255, 224, 155, ${(0.85 * pulse).toFixed(3)})`);
      halo.addColorStop(0.4, `rgba(255, 198, 108, ${(0.28 * pulse).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(255, 198, 108, 0)');

      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Lantern bulb
      ctx.fillStyle = CONFIG.bargeSprite.lanternColor;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  FjordHauler.BargeSprite = BargeSprite;
})(window);
