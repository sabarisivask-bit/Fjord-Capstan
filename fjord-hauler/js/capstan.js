/**
 * Fjord Hauler - Modular Capstan Rig System
 * Separates capstan rig entity data, range/selection interaction logic,
 * and reusable Canvas rendering (glacier platform, wood/metal base, rotating drum,
 * anchor points, rope hitches, snow/ice accumulation, and active/inactive states).
 */
(function (global) {
  'use strict';

  const FjordHauler = (global.FjordHauler = global.FjordHauler || {});
  const { CONFIG } = FjordHauler;

  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /**
   * Represents a single capstan rig anchored on a floating glacier platform.
   * Exposes attachment coordinates for future chain/hauling integration.
   */
  class CapstanRig {
    constructor(spec, index, logicalWidth, logicalWaterHeight, env) {
      this.id = spec.id || `rig-${index + 1}`;
      this.code = spec.code || `CAP-0${index + 1}`;
      this.name = spec.name || `Capstan ${index + 1}`;
      this.interactionRadius = spec.interactionRadius || CONFIG.capstan.defaultInteractionRadius;

      // Ensure coordinates stay strictly inside the playable fjord channel
      const narrow = (env && env.channelNarrowing) || 0.14;
      const ny = clamp(spec.ny, 0.16, 0.85);
      const leftMargin =
        ny < 0.72
          ? lerp(narrow, narrow * 0.55, ny / 0.72)
          : lerp(narrow * 0.55, 0.06, (ny - 0.72) / 0.28);
      const rightMargin =
        ny < 0.74
          ? lerp(narrow, narrow * 0.52, ny / 0.74)
          : lerp(narrow * 0.52, 0.06, (ny - 0.74) / 0.26);

      const nx = clamp(spec.nx, leftMargin + 0.055, 1 - rightMargin - 0.055);

      this.nx = nx;
      this.ny = ny;
      this.x = nx * logicalWidth;
      this.y = ny * logicalWaterHeight;

      this.active = Boolean(spec.activeByDefault);
      this.hauling = false;
      this.highlighted = false;
      this.distanceToBarge = Infinity;

      const rand = createSeededRandom(7100 + index * 131 + Math.round(nx * 100));
      this.drumAngle = rand() * Math.PI * 2;
      this.bobPhase = rand() * Math.PI * 2;
      this.bobSpeed = 0.85 + rand() * 0.4;
      this.bobOffset = 0;
      this.ropePhase = rand() * Math.PI * 2;
      this.activationPulse = 0;
      this.disconnectionPulse = 0;

      // Deterministic floating glacier platform geometry
      const vertexCount = 7;
      const radiusX = 40 + rand() * 6;
      const radiusY = 25 + rand() * 4;
      this.platformRadiusX = radiusX;
      this.platformVertices = [];
      for (let i = 0; i < vertexCount; i += 1) {
        const a = (i / vertexCount) * Math.PI * 2;
        const wob = 0.82 + rand() * 0.24;
        this.platformVertices.push({
          x: Math.cos(a) * radiusX * wob,
          y: Math.sin(a) * radiusY * wob,
        });
      }

      // Orientation toward center fjord channel for rope attachment point
      this.facingSign = this.nx <= 0.5 ? 1 : -1;
    }

    /**
     * Logical coordinates of the rig's towline attachment ring (for future chain physics).
     * @returns {{ x: number, y: number }}
     */
    getAttachmentPoint() {
      return {
        x: this.x + this.facingSign * 18,
        y: this.y + 4,
      };
    }

    update(dt, elapsed, waveAmplitude, waveSpeed) {
      const ampScale = 0.7 + waveAmplitude * 0.35;
      this.bobOffset =
        Math.sin(elapsed * this.bobSpeed * (0.7 + waveSpeed * 0.3) + this.bobPhase) *
        CONFIG.capstan.bobAmplitude *
        ampScale;

      const spinSpeed = this.hauling
        ? CONFIG.capstan.drumHaulSpeed
        : this.active
          ? CONFIG.capstan.drumActiveSpeed
          : CONFIG.capstan.drumIdleSpeed;
      this.drumAngle = (this.drumAngle + spinSpeed * dt) % (Math.PI * 2);

      if (this.active) {
        this.ropePhase += dt * (this.hauling ? 6.2 : 3.2);
      }

      if (this.activationPulse > 0) {
        this.activationPulse = Math.max(0, this.activationPulse - dt * 2.1);
      }
      if (this.disconnectionPulse > 0) {
        this.disconnectionPulse = Math.max(0, this.disconnectionPulse - dt * 2.4);
      }
    }
  }

  /**
   * Manages level rig instances, proximity detection, nearest-rig highlighting,
   * and interaction activation state.
   */
  class CapstanRigManager {
    constructor() {
      this.logicalWidth = CONFIG.canvas.logicalWidth;
      this.logicalWaterHeight = Math.round(
        CONFIG.canvas.logicalHeight * (1 - CONFIG.canvas.horizonRatio)
      );

      this.rigs = [];
      this.nearestRig = null;
      this.selectedRig = null;
      this.currentLevel = CONFIG.levels[0];
    }

    loadLevel(level) {
      this.currentLevel = level || CONFIG.levels[0];
      const env = this.currentLevel.environment || CONFIG.levels[0].environment;
      const specs = Array.isArray(this.currentLevel.rigs) ? this.currentLevel.rigs : [];
      const radiusScale =
        (this.currentLevel.handling && this.currentLevel.handling.interactionRadiusScale) || 1;

      this.rigs = specs.map((spec, index) => {
        const scaledSpec = {
          ...spec,
          interactionRadius: Math.round(
            (spec.interactionRadius || CONFIG.capstan.defaultInteractionRadius) * radiusScale
          ),
        };
        return new CapstanRig(scaledSpec, index, this.logicalWidth, this.logicalWaterHeight, env);
      });
      this.nearestRig = null;
      this.selectedRig = null;
    }

    /**
     * Update rig animations and detect nearest available rig within barge interaction range.
     * @param {number} dt
     * @param {number} elapsed
     * @param {object|null} bargeSnapshot
     * @param {object} [level]
     */
    update(dt, elapsed, bargeSnapshot, level) {
      const activeLevel = level || this.currentLevel || CONFIG.levels[0];
      const env = activeLevel.environment || CONFIG.levels[0].environment;

      let closestRig = null;
      let closestDist = Infinity;

      for (let i = 0; i < this.rigs.length; i += 1) {
        const rig = this.rigs[i];
        rig.update(dt, elapsed, env.waveAmplitude, env.waveSpeed);
        rig.highlighted = false;

        if (bargeSnapshot) {
          const dist = Math.hypot(bargeSnapshot.x - rig.x, bargeSnapshot.y - rig.y);
          rig.distanceToBarge = dist;
          if (dist <= rig.interactionRadius && dist < closestDist) {
            closestDist = dist;
            closestRig = rig;
          }
        } else {
          rig.distanceToBarge = Infinity;
        }
      }

      if (closestRig) {
        closestRig.highlighted = true;
      }
      this.nearestRig = closestRig;
    }

    /**
     * Attempt to activate/toggle the nearest highlighted rig in range.
     * @returns {{ success: boolean, rig: CapstanRig|null, activated: boolean }}
     */
    tryInteract() {
      if (!this.nearestRig) {
        return { success: false, rig: null, activated: false };
      }

      const rig = this.nearestRig;
      rig.active = !rig.active;
      rig.activationPulse = 1;
      this.selectedRig = rig.active ? rig : this.findAnyActiveRig();

      return {
        success: true,
        rig,
        activated: rig.active,
      };
    }

    findAnyActiveRig() {
      for (let i = this.rigs.length - 1; i >= 0; i -= 1) {
        if (this.rigs[i].active) return this.rigs[i];
      }
      return null;
    }

    getRigById(id) {
      return this.rigs.find((r) => r.id === id) || null;
    }

    getAttachmentPoints() {
      return this.rigs.map((r) => ({
        id: r.id,
        code: r.code,
        active: r.active,
        point: r.getAttachmentPoint(),
      }));
    }

    getSnapshot() {
      const activeCount = this.rigs.reduce((acc, r) => acc + (r.active ? 1 : 0), 0);
      const displayRig = this.nearestRig || this.selectedRig || null;

      return {
        rigs: this.rigs,
        nearestRig: this.nearestRig,
        selectedRig: this.selectedRig,
        displayRig,
        canInteract: Boolean(this.nearestRig),
        activeCount,
        totalCount: this.rigs.length,
      };
    }
  }

  /**
   * Reusable Canvas renderer for Capstan Rigs & floating glacier platforms.
   */
  class CapstanRigRenderer {
    /**
     * Draw all capstan rig platforms and machinery on the midground layer.
     */
    renderRigs(ctx, rigs, mapPoint, unitScale, elapsed) {
      if (!rigs || !rigs.length) return;

      for (let i = 0; i < rigs.length; i += 1) {
        const rig = rigs[i];
        const pos = mapPoint(rig.x, rig.y);
        const depthScale = clamp(unitScale * (0.78 + rig.ny * 0.28), 0.56, 1.25);

        this.drawSingleRig(ctx, rig, pos.x, pos.y, depthScale, elapsed);
      }
    }

    /**
     * Draw floating contextual interaction prompts cleanly above any highlighted rig.
     */
    renderPrompts(ctx, rigs, mapPoint, unitScale, elapsed, isTouchMode) {
      if (!rigs || !rigs.length) return;

      for (let i = 0; i < rigs.length; i += 1) {
        const rig = rigs[i];
        if (!rig.highlighted) continue;

        const pos = mapPoint(rig.x, rig.y);
        const depthScale = clamp(unitScale * (0.78 + rig.ny * 0.28), 0.56, 1.25);
        this.drawInteractionPrompt(ctx, rig, pos.x, pos.y - 44 * depthScale + rig.bobOffset, elapsed, isTouchMode);
      }
    }

    drawSingleRig(ctx, rig, x, y, scale, elapsed) {
      const shudderX = rig.hauling ? Math.sin(elapsed * 32 + rig.bobPhase) * 0.65 : 0;
      ctx.save();
      ctx.translate(x + shudderX, y + rig.bobOffset);
      ctx.scale(scale, scale);

      // 1. Interaction range ring & active/selected halo on the water
      this.drawStatusRing(ctx, rig, elapsed);

      // 2. Floating glacier platform base
      this.drawGlacierPlatform(ctx, rig);

      // 3. Wooden & metal rig foundation deck + snow/ice accumulation
      this.drawRigBase(ctx, rig);

      // 4. Visible iron anchor points pinned into the platform
      this.drawAnchorPoints(ctx, rig);

      // 5. Rope attachment point + animated hawser line when active
      this.drawRopeAttachment(ctx, rig, elapsed);

      // 6. Central rotating capstan drum & capstan bars
      this.drawCapstanDrum(ctx, rig);

      // 7. Activation & disconnection ripple pulse feedback
      if (rig.activationPulse > 0.01) {
        const p = 1 - rig.activationPulse;
        const r = 34 + p * 34;
        ctx.strokeStyle = `rgba(94, 228, 207, ${(rig.activationPulse * 0.75).toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.15, r * 0.78, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (rig.disconnectionPulse > 0.01) {
        const p = 1 - rig.disconnectionPulse;
        const r = 28 + p * 28;
        ctx.strokeStyle = `rgba(246, 174, 85, ${(rig.disconnectionPulse * 0.72).toFixed(3)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.12, r * 0.75, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawStatusRing(ctx, rig, elapsed) {
      if (rig.active) {
        const pulseSpeed = rig.hauling ? 6.4 : 3.4;
        const pulse = 0.65 + 0.35 * Math.sin(elapsed * pulseSpeed + rig.bobPhase);
        const arrived = rig.distanceToBarge <= 78;
        ctx.strokeStyle = rig.hauling
          ? `rgba(121, 207, 229, ${(0.72 * pulse).toFixed(3)})`
          : arrived
            ? `rgba(139, 240, 223, ${(0.75 * pulse).toFixed(3)})`
            : `rgba(94, 228, 207, ${(0.48 * pulse).toFixed(3)})`;
        ctx.lineWidth = rig.hauling ? 2.8 : 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 2, 46, 30, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (rig.highlighted) {
        const pulse = 0.7 + 0.3 * Math.sin(elapsed * 5.2);
        ctx.save();
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -elapsed * 18;
        ctx.strokeStyle = `rgba(121, 207, 229, ${(0.82 * pulse).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 2, 54, 35, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawGlacierPlatform(ctx, rig) {
      const verts = rig.platformVertices;

      // Submerged shadow
      ctx.beginPath();
      for (let i = 0; i < verts.length; i += 1) {
        const vx = verts[i].x * 1.05;
        const vy = verts[i].y + 11;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(3, 13, 22, 0.4)';
      ctx.fill();

      // Translucent glacier ice shelf wall
      ctx.beginPath();
      for (let i = 0; i < verts.length; i += 1) {
        const vx = verts[i].x;
        const vy = verts[i].y + 7;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fillStyle = '#4B9EB8';
      ctx.fill();

      // Snow-covered glacier top facet
      ctx.beginPath();
      for (let i = 0; i < verts.length; i += 1) {
        if (i === 0) ctx.moveTo(verts[i].x, verts[i].y);
        else ctx.lineTo(verts[i].x, verts[i].y);
      }
      ctx.closePath();
      const topGrad = ctx.createLinearGradient(0, -24, 0, 24);
      topGrad.addColorStop(0, '#EAF8FC');
      topGrad.addColorStop(1, '#BDE9F5');
      ctx.fillStyle = topGrad;
      ctx.fill();
      ctx.strokeStyle = rig.highlighted
        ? 'rgba(121, 207, 229, 0.9)'
        : 'rgba(234, 248, 252, 0.65)';
      ctx.lineWidth = rig.highlighted ? 1.8 : 1.1;
      ctx.stroke();
    }

    drawRigBase(ctx, rig) {
      const { woodBaseDark, woodBaseLight, metalFrame } = CONFIG.capstan;

      // Timber mounting platform
      ctx.fillStyle = 'rgba(7, 24, 39, 0.35)';
      ctx.fillRect(-19, -12, 40, 29);

      const deckGrad = ctx.createLinearGradient(0, -14, 0, 14);
      deckGrad.addColorStop(0, woodBaseLight);
      deckGrad.addColorStop(1, woodBaseDark);
      ctx.fillStyle = deckGrad;
      ctx.fillRect(-20, -14, 40, 28);

      // Timber plank lines
      ctx.strokeStyle = 'rgba(30, 16, 8, 0.55)';
      ctx.lineWidth = 0.9;
      [-7, 0, 7].forEach((py) => {
        ctx.beginPath();
        ctx.moveTo(-19, py);
        ctx.lineTo(19, py);
        ctx.stroke();
      });

      // Metal framing rim & corner braces
      ctx.strokeStyle = metalFrame;
      ctx.lineWidth = 2;
      ctx.strokeRect(-20, -14, 40, 28);

      // Subtle snow & ice accumulation on northern/upper edge of base
      ctx.fillStyle = 'rgba(234, 248, 252, 0.8)';
      ctx.beginPath();
      ctx.moveTo(-20, -14);
      ctx.lineTo(18, -14);
      ctx.quadraticCurveTo(8, -10, -4, -12);
      ctx.quadraticCurveTo(-14, -9, -20, -11);
      ctx.closePath();
      ctx.fill();
    }

    drawAnchorPoints(ctx, rig) {
      const anchors = [
        { x: -18, y: -12 },
        { x: 18, y: -12 },
        { x: -18, y: 12 },
        { x: 18, y: 12 },
      ];

      anchors.forEach((a) => {
        ctx.fillStyle = '#253746';
        ctx.beginPath();
        ctx.arc(a.x, a.y, 3.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rig.active ? '#8AF2DF' : CONFIG.capstan.metalHighlight;
        ctx.beginPath();
        ctx.arc(a.x - 0.5, a.y - 0.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    drawRopeAttachment(ctx, rig, elapsed) {
      const attachX = rig.facingSign * 21;
      const attachY = 4;

      // Forged iron fairlead bracket & tow ring
      ctx.save();
      ctx.translate(attachX, attachY);
      ctx.strokeStyle = rig.active ? CONFIG.capstan.activeColor : '#B7CAD6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.stroke();

      // Coiled / gently swaying rope line
      const sway = rig.active
        ? Math.sin(rig.ropePhase + elapsed * 1.4) * 3.2
        : Math.sin(elapsed * 1.2 + rig.bobPhase) * 0.7;

      ctx.strokeStyle = CONFIG.capstan.ropeColor;
      ctx.lineWidth = rig.active ? 2.4 : 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-rig.facingSign * 8, -2);
      ctx.lineTo(0, 0);
      ctx.quadraticCurveTo(
        rig.facingSign * 8,
        5 + sway,
        rig.facingSign * 5,
        12 + sway
      );
      ctx.stroke();
      ctx.restore();
    }

    drawCapstanDrum(ctx, rig) {
      const { drumBrass, metalHighlight, activeColor, inactiveColor } = CONFIG.capstan;

      ctx.save();
      // Pawl ratchet base collar
      ctx.fillStyle = '#243847';
      ctx.beginPath();
      ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rig.active ? activeColor : '#6B8597';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Rotating capstan handspike bars (4 wooden/iron spokes)
      ctx.save();
      ctx.rotate(rig.drumAngle);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = '#8F603D';
        ctx.fillRect(6, -1.7, 11, 3.4);
        ctx.fillStyle = metalHighlight;
        ctx.fillRect(15, -1.7, 2.2, 3.4);
        ctx.restore();
      }
      ctx.restore();

      // Central barrel drum body
      const drumGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 9.5);
      if (rig.active) {
        drumGrad.addColorStop(0, '#F5D69E');
        drumGrad.addColorStop(0.65, drumBrass);
        drumGrad.addColorStop(1, '#6E4C20');
      } else {
        drumGrad.addColorStop(0, '#A9C0CF');
        drumGrad.addColorStop(0.65, '#597487');
        drumGrad.addColorStop(1, '#2C4252');
      }
      ctx.fillStyle = drumGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();

      // Rope wraps around drum waist + rotating mechanical pawl notches
      ctx.strokeStyle = CONFIG.capstan.ropeColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 9.6, -0.4, Math.PI + 0.5);
      ctx.stroke();

      ctx.save();
      ctx.rotate(rig.drumAngle);
      ctx.fillStyle = rig.hauling ? '#8BF0DF' : 'rgba(234, 248, 252, 0.55)';
      for (let d = 0; d < 3; d += 1) {
        const notchAngle = (d * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(notchAngle) * 6.2, Math.sin(notchAngle) * 6.2, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Subtle snow dusting on crown edge + status beacon pip
      ctx.fillStyle = 'rgba(234, 248, 252, 0.62)';
      ctx.beginPath();
      ctx.arc(-2, -3, 3.5, Math.PI * 0.9, Math.PI * 1.9);
      ctx.fill();

      // Center active/inactive status indicator light
      if (rig.active) {
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = rig.active ? activeColor : inactiveColor;
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.restore();
    }

    drawInteractionPrompt(ctx, rig, x, y, elapsed, isTouchMode) {
      const floatY = Math.sin(elapsed * 4.2) * 2.5;
      const label = rig.active
        ? isTouchMode
          ? `${rig.code} · Connected (Tap Disconnect)`
          : `${rig.code} · Connected ([X] Disconnect)`
        : isTouchMode
          ? `${rig.code} · Tap RIG to Connect`
          : `[E] Connect Chain · ${rig.code}`;

      ctx.save();
      ctx.font = '600 11px Inter, Segoe UI, sans-serif';
      const textWidth = ctx.measureText(label).width;
      const boxW = textWidth + 22;
      const boxH = 26;
      const bx = x - boxW / 2;
      const by = y + floatY - boxH;

      // Frosted dark pill backdrop
      ctx.fillStyle = 'rgba(5, 19, 32, 0.88)';
      ctx.strokeStyle = rig.active
        ? 'rgba(94, 228, 207, 0.85)'
        : 'rgba(121, 207, 229, 0.85)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(bx, by, boxW, boxH, 999);
      } else {
        ctx.rect(bx, by, boxW, boxH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#EAF8FC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, by + boxH / 2);
      ctx.restore();
    }
  }

  FjordHauler.CapstanRig = CapstanRig;
  FjordHauler.CapstanRigManager = CapstanRigManager;
  FjordHauler.CapstanRigRenderer = CapstanRigRenderer;
})(window);
