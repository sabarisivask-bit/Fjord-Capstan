/**
 * Fjord Hauler - Anchor Chain & Verlet Rope Physics System
 * Implements stable 2D Verlet chain integration, consistent segment constraints,
 * gravity sag, water sway, tension calculation/warnings, and metallic link rendering.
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
   * 2D Verlet chain connecting a CapstanRig attachment point to a Barge hitch point.
   */
  class AnchorChain {
    constructor(rig, bargeAnchor, attachEnd) {
      this.id = `chain-${rig.id}`;
      this.rig = rig;
      this.rigId = rig.id;
      this.attachEnd = attachEnd || 'stern';

      this.segmentCount = CONFIG.chain.segmentCount;
      this.nodes = [];

      const rigPoint = rig.getAttachmentPoint();
      const initialDist = Math.hypot(bargeAnchor.x - rigPoint.x, bargeAnchor.y - rigPoint.y);

      this.restLength = clamp(
        Math.max(initialDist * 1.32, CONFIG.chain.minRestLength),
        CONFIG.chain.minRestLength,
        CONFIG.chain.maxRestLength
      );
      this.maxSafeLength = CONFIG.chain.maxSafeLength;
      this.segmentLength = this.restLength / this.segmentCount;

      this.endpointDistance = initialDist;
      this.initialDistance = Math.max(initialDist, CONFIG.hauling.minHauledLength + 56);
      this.tension = 0;
      this.isWarning = false;
      this.isCritical = false;
      this.isHauling = false;
      this.haulBlockedUnsafe = false;
      this.arrived = initialDist <= CONFIG.hauling.arrivalDistance;
      this.haulFlow = 0;
      this.haulProgress = this.computeHaulProgress();
      this.connectFlash = 1;

      this.initNodes(rigPoint, bargeAnchor);
    }

    computeHaulProgress() {
      const arrival = CONFIG.hauling.arrivalDistance;
      const span = Math.max(40, this.initialDistance - arrival);
      return clamp(1 - (this.endpointDistance - arrival) / span, 0, 1);
    }

    reelIn(dt) {
      if (this.isWarning) {
        return;
      }
      const rateScale = this.endpointDistance > this.restLength + 20 ? 0.4 : 1;
      this.restLength = Math.max(
        CONFIG.hauling.minHauledLength,
        this.restLength - CONFIG.hauling.reelSpeed * rateScale * dt
      );
      this.segmentLength = this.restLength / this.segmentCount;
    }

    initNodes(startPt, endPt) {
      this.nodes = [];
      const sagAmount = Math.max(8, (this.restLength - this.endpointDistance) * 0.24);

      for (let i = 0; i <= this.segmentCount; i += 1) {
        const t = i / this.segmentCount;
        const arc = Math.sin(t * Math.PI) * sagAmount;
        const x = lerp(startPt.x, endPt.x, t);
        const y = lerp(startPt.y, endPt.y, t) + arc;
        this.nodes.push({
          x,
          y,
          oldX: x,
          oldY: y,
        });
      }
    }

    /**
     * Advance Verlet integration and distance constraints.
     * @param {number} dt
     * @param {number} elapsed
     * @param {{ x: number, y: number }} bargeAnchor
     * @param {object} env
     */
    update(dt, elapsed, bargeAnchor, env, currentForce = null) {
      const safeDt = Math.min(dt, 0.033);
      const rigPoint = this.rig.getAttachmentPoint();

      this.endpointDistance = Math.hypot(
        bargeAnchor.x - rigPoint.x,
        bargeAnchor.y - rigPoint.y
      );
      if (this.endpointDistance > this.initialDistance) {
        this.initialDistance = this.endpointDistance;
      }
      this.arrived = this.endpointDistance <= CONFIG.hauling.arrivalDistance;
      this.haulProgress = this.computeHaulProgress();

      // Compute bounded tension (0..1) from slack sag up to max safe length
      const slackThreshold = this.restLength * 0.62;
      const rawTension =
        (this.endpointDistance - slackThreshold) /
        Math.max(1, this.maxSafeLength - slackThreshold);
      this.tension = clamp(rawTension, 0, 1);
      this.isWarning = this.tension >= CONFIG.chain.warningThreshold;
      this.isCritical = this.tension >= CONFIG.chain.criticalThreshold;

      if (this.connectFlash > 0) {
        this.connectFlash = Math.max(0, this.connectFlash - dt * 1.9);
      }

      // Gravity sag decreases smoothly as chain pulls taut
      const slackFactor = 1 - Math.min(1, this.tension * 1.05);
      const gravityAccel = CONFIG.chain.gravity * (0.28 + slackFactor * 0.72);
      const waterWaveStrength = (0.5 + ((env && env.waveAmplitude) || 1) * 0.45) * slackFactor;
      const damping = CONFIG.chain.damping;
      const dtSq = safeDt * safeDt;

      // 1. Verlet position step for interior nodes
      for (let i = 1; i < this.nodes.length - 1; i += 1) {
        const node = this.nodes[i];
        const vx = clamp((node.x - node.oldX) * damping, -18, 18);
        const vy = clamp((node.y - node.oldY) * damping, -18, 18);

        node.oldX = node.x;
        node.oldY = node.y;

        const waveOffset =
          Math.sin(elapsed * 2.4 + i * 0.6 + this.rig.bobPhase) * 28 * waterWaveStrength;
        const curFx = currentForce ? currentForce.fx * 0.72 * slackFactor : 0;
        const curFy = currentForce ? currentForce.fy * 0.55 * slackFactor : 0;

        node.x += vx + (waveOffset + curFx) * dtSq;
        node.y += vy + (gravityAccel + curFy) * dtSq;
      }

      // 2. Pin endpoints and solve segment length constraints iteratively
      const iterations = CONFIG.chain.constraintIterations;
      // Allow uniform slight distribution only if distance exceeds restLength
      const targetSegLen =
        this.endpointDistance > this.restLength
          ? Math.min(this.maxSafeLength, this.endpointDistance) / this.segmentCount
          : this.segmentLength;

      for (let iter = 0; iter < iterations; iter += 1) {
        this.nodes[0].x = rigPoint.x;
        this.nodes[0].y = rigPoint.y;
        this.nodes[this.nodes.length - 1].x = bargeAnchor.x;
        this.nodes[this.nodes.length - 1].y = bargeAnchor.y;

        for (let i = 0; i < this.nodes.length - 1; i += 1) {
          const n1 = this.nodes[i];
          const n2 = this.nodes[i + 1];

          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (dist - targetSegLen) / dist;

          const pin1 = i === 0;
          const pin2 = i + 1 === this.nodes.length - 1;

          if (pin1 && pin2) continue;
          if (pin1) {
            n2.x -= dx * diff;
            n2.y -= dy * diff;
          } else if (pin2) {
            n1.x += dx * diff;
            n1.y += dy * diff;
          } else {
            n1.x += dx * diff * 0.5;
            n1.y += dy * diff * 0.5;
            n2.x -= dx * diff * 0.5;
            n2.y -= dy * diff * 0.5;
          }
        }
      }

      this.nodes[0].x = rigPoint.x;
      this.nodes[0].y = rigPoint.y;
      this.nodes[0].oldX = rigPoint.x;
      this.nodes[0].oldY = rigPoint.y;

      const lastIdx = this.nodes.length - 1;
      this.nodes[lastIdx].x = bargeAnchor.x;
      this.nodes[lastIdx].y = bargeAnchor.y;
      this.nodes[lastIdx].oldX = bargeAnchor.x;
      this.nodes[lastIdx].oldY = bargeAnchor.y;
    }
  }

  /**
   * Coordinates active anchor chains, prevents duplicate/invalid connections,
   * enforces safe stretch boundaries, and produces HUD tension snapshots.
   */
  class ChainManager {
    constructor() {
      this.chains = [];
    }

    hasChainForRig(rigId) {
      return this.chains.some((c) => c.rigId === rigId);
    }

    getChainForRig(rigId) {
      return this.chains.find((c) => c.rigId === rigId) || null;
    }

    /**
     * Connect a new anchor chain between an in-range rig and the barge.
     * Prevents duplicate connections to the same rig or invalid rigs.
     * @param {object} rig
     * @param {object} bargeController
     */
    connect(rig, bargeController) {
      if (!rig || !bargeController) {
        return { success: false, reason: 'invalid', chain: null, rig: null };
      }

      if (this.hasChainForRig(rig.id)) {
        return { success: false, reason: 'duplicate', chain: this.getChainForRig(rig.id), rig };
      }

      const rigPoint = rig.getAttachmentPoint();
      const hitchInfo = bargeController.getNearestAttachmentInfo(rigPoint.x, rigPoint.y);

      const chain = new AnchorChain(rig, hitchInfo.point, hitchInfo.end);
      rig.active = true;
      rig.activationPulse = 1;
      this.chains.push(chain);

      return { success: true, reason: null, chain, rig };
    }

    /**
     * Disconnect an active chain by rigId, or disconnect the nearest/most recent chain.
     * @param {string} [rigId]
     */
    disconnect(rigId) {
      if (!this.chains.length) {
        return { success: false, rig: null };
      }

      let idx = -1;
      if (rigId) {
        idx = this.chains.findIndex((c) => c.rigId === rigId);
      } else {
        // Prefer nearest chain to barge, or latest connected
        let bestDist = Infinity;
        for (let i = 0; i < this.chains.length; i += 1) {
          if (this.chains[i].endpointDistance < bestDist) {
            bestDist = this.chains[i].endpointDistance;
            idx = i;
          }
        }
      }

      if (idx === -1) {
        return { success: false, rig: null };
      }

      const [removed] = this.chains.splice(idx, 1);
      if (removed && removed.rig) {
        removed.rig.active = false;
        removed.rig.activationPulse = 0.7;
      }

      return { success: true, rig: removed.rig };
    }

    getHaulTargetChain() {
      if (!this.chains.length) return null;
      let best = this.chains[0];
      for (let i = 1; i < this.chains.length; i += 1) {
        if (this.chains[i].endpointDistance < best.endpointDistance) {
          best = this.chains[i];
        }
      }
      return best;
    }

    clearAll() {
      this.chains.forEach((c) => {
        if (c.rig) {
          c.rig.active = false;
          c.rig.hauling = false;
        }
      });
      this.chains = [];
    }

    /**
     * Re-pin chain terminal nodes to updated barge hitch coordinates after obstacle pushout.
     */
    syncEndpoints(bargeController) {
      if (!this.chains.length || !bargeController) return;
      for (let i = 0; i < this.chains.length; i += 1) {
        const chain = this.chains[i];
        if (!chain || !chain.nodes || chain.nodes.length < 2) continue;
        const pt = bargeController.getAttachmentPoint(chain.attachEnd);
        const last = chain.nodes[chain.nodes.length - 1];
        last.x = pt.x;
        last.y = pt.y;
      }
    }

    /**
     * Update all connected chains, apply controlled hauling pull when requested,
     * and gently prevent unrealistic infinite stretching.
     */
    update(dt, elapsed, bargeController, level, isHaulRequested = false, currentForce = null) {
      if (!this.chains.length || !bargeController) return;
      const env = (level && level.environment) || CONFIG.levels[0].environment;

      for (let i = 0; i < this.chains.length; i += 1) {
        this.chains[i].isHauling = false;
        this.chains[i].haulBlockedUnsafe = false;
        if (this.chains[i].rig) {
          this.chains[i].rig.hauling = false;
        }
      }

      const haulTarget = this.getHaulTargetChain();
      if (isHaulRequested && haulTarget) {
        if (haulTarget.tension >= CONFIG.hauling.unsafeTensionLimit) {
          haulTarget.haulBlockedUnsafe = true;
        } else if (haulTarget.endpointDistance > CONFIG.hauling.arrivalDistance) {
          const rigPt = haulTarget.rig.getAttachmentPoint();
          const bargePt = bargeController.getAttachmentPoint(haulTarget.attachEnd);
          const dx = rigPt.x - bargePt.x;
          const dy = rigPt.y - bargePt.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 0.001) {
            const safetyFactor =
              haulTarget.tension > CONFIG.chain.warningThreshold
                ? clamp(
                    1 -
                      (haulTarget.tension - CONFIG.chain.warningThreshold) /
                        Math.max(
                          0.05,
                          CONFIG.hauling.unsafeTensionLimit - CONFIG.chain.warningThreshold
                        ),
                    0.18,
                    1
                  )
                : 1;

            haulTarget.isHauling = true;
            haulTarget.rig.hauling = true;
            haulTarget.haulFlow = (haulTarget.haulFlow + dt * 1.9) % 1;
            haulTarget.reelIn(dt);
            bargeController.applyHaulPull(dx / dist, dy / dist, safetyFactor, dt);
          }
        }
      }

      for (let i = 0; i < this.chains.length; i += 1) {
        const chain = this.chains[i];
        const rigPoint = chain.rig.getAttachmentPoint();
        const bargeAnchor = bargeController.getAttachmentPoint(chain.attachEnd);

        // Softly prevent excessive stretching past maxSafeLength without abrupt snapping
        const dx = bargeAnchor.x - rigPoint.x;
        const dy = bargeAnchor.y - rigPoint.y;
        const dist = Math.hypot(dx, dy);

        if (dist > chain.maxSafeLength && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          const excess = dist - chain.maxSafeLength;

          // Keep anchor distance strictly within maxSafeLength and damp outward velocity
          bargeController.x -= nx * excess;
          bargeController.y -= ny * excess;

          const outwardVel = bargeController.vx * nx + bargeController.vy * ny;
          if (outwardVel > 0) {
            bargeController.vx -= nx * outwardVel;
            bargeController.vy -= ny * outwardVel;
          }
        }

        const updatedAnchor = bargeController.getAttachmentPoint(chain.attachEnd);
        chain.update(dt, elapsed, updatedAnchor, env, currentForce);
      }
    }

    getSnapshot() {
      let maxTension = 0;
      let isWarning = false;
      let isCritical = false;

      for (let i = 0; i < this.chains.length; i += 1) {
        const c = this.chains[i];
        if (c.tension > maxTension) maxTension = c.tension;
        if (c.isWarning) isWarning = true;
        if (c.isCritical) isCritical = true;
      }

      const targetChain = this.getHaulTargetChain();
      const canHaul = Boolean(
        targetChain &&
          !targetChain.arrived &&
          targetChain.tension < CONFIG.hauling.unsafeTensionLimit
      );
      const haulProgress = targetChain ? targetChain.haulProgress : 0;

      return {
        chains: this.chains,
        connectedCount: this.chains.length,
        hasActiveChain: this.chains.length > 0,
        tension: maxTension,
        tensionPercent: Math.round(maxTension * 100),
        isWarning,
        isCritical,
        canHaul,
        isHauling: Boolean(targetChain && targetChain.isHauling),
        haulBlockedUnsafe: Boolean(targetChain && targetChain.haulBlockedUnsafe),
        arrived: Boolean(targetChain && targetChain.arrived),
        haulProgress,
        haulProgressPercent: Math.round(haulProgress * 100),
        haulTargetRig: targetChain ? targetChain.rig : null,
      };
    }
  }

  /**
   * Renders metallic anchor chains with tension coloring, water reflections,
   * attachment shackles, and connection pulse effects.
   */
  class ChainRenderer {
    renderChains(ctx, chains, mapPoint, unitScale, elapsed) {
      if (!chains || !chains.length) return;

      for (let i = 0; i < chains.length; i += 1) {
        this.drawSingleChain(ctx, chains[i], mapPoint, unitScale, elapsed);
      }
    }

    drawSingleChain(ctx, chain, mapPoint, unitScale, elapsed) {
      const nodes = chain.nodes;
      if (!nodes || nodes.length < 2) return;

      const screenNodes = nodes.map((n) => {
        const p = mapPoint(n.x, n.y);
        return p;
      });

      const scale = clamp(unitScale, 0.58, 1.3);

      // 1. Subtle dark chain shadow/reflection on the fjord water
      ctx.save();
      ctx.strokeStyle = 'rgba(3, 12, 20, 0.34)';
      ctx.lineWidth = 4.2 * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < screenNodes.length; i += 1) {
        const sn = screenNodes[i];
        const refY = sn.y + 8 * scale;
        if (i === 0) ctx.moveTo(sn.x + 2 * scale, refY);
        else ctx.lineTo(sn.x + 2 * scale, refY);
      }
      ctx.stroke();
      ctx.restore();

      // Determine metallic / tension palette
      let bodyColor = CONFIG.chain.linkMid;
      let highlightColor = CONFIG.chain.linkHighlight;
      let glowColor = null;

      if (chain.isCritical) {
        bodyColor = CONFIG.chain.criticalColor;
        highlightColor = '#FFD4D4';
        glowColor = 'rgba(255, 110, 110, 0.45)';
      } else if (chain.isWarning) {
        bodyColor = CONFIG.chain.warningColor;
        highlightColor = '#FFE6BD';
        glowColor = 'rgba(246, 174, 85, 0.38)';
      } else if (chain.tension > 0.45) {
        bodyColor = '#66AFC7';
        highlightColor = '#EAF8FC';
      }

      // 2. Subtle high-tension glow under taut links
      if (glowColor) {
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 8);
        ctx.save();
        ctx.strokeStyle = glowColor;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 8 * scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < screenNodes.length; i += 1) {
          const sn = screenNodes[i];
          if (i === 0) ctx.moveTo(sn.x, sn.y);
          else ctx.lineTo(sn.x, sn.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 3. Draw individual alternating metallic chain links along segments
      const jitterAmp = chain.isCritical ? 0.9 * scale : 0;
      const sheenPos = ((elapsed * (chain.isHauling ? 14 : 6)) % screenNodes.length);

      for (let i = 0; i < screenNodes.length - 1; i += 1) {
        const p1 = screenNodes[i];
        const p2 = screenNodes[i + 1];
        const mx = (p1.x + p2.x) * 0.5 + (jitterAmp ? Math.sin(elapsed * 38 + i) * jitterAmp : 0);
        const my = (p1.y + p2.y) * 0.5 + (jitterAmp ? Math.cos(elapsed * 34 + i) * jitterAmp : 0);
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);

        const linkLen = Math.max(6 * scale, segLen * 0.95);
        const isFlatLink = i % 2 === 0;
        const linkWidth = (isFlatLink ? 4.4 : 2.5) * scale;
        const isGleaming = Math.abs(i - sheenPos) < 1.2;

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(angle);

        // Dark forged outline
        ctx.strokeStyle = CONFIG.chain.linkDark;
        ctx.lineWidth = (isFlatLink ? 2.6 : 2.2) * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, linkLen * 0.46, linkWidth * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Metallic link body
        ctx.strokeStyle = isGleaming && !chain.isCritical ? '#EAF8FC' : bodyColor;
        ctx.lineWidth = (isFlatLink ? 1.7 : 1.5) * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, linkLen * 0.46, linkWidth * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Specular metallic highlight on upper edge
        ctx.strokeStyle = isGleaming ? '#FFFFFF' : highlightColor;
        ctx.lineWidth = (isGleaming ? 1.25 : 0.9) * scale;
        ctx.beginPath();
        ctx.arc(0, -linkWidth * 0.12, linkLen * 0.28, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();

        ctx.restore();
      }

      // 3b. Animated directional haul pulses moving toward the capstan rig while hauling
      if (chain.isHauling && screenNodes.length >= 2) {
        ctx.save();
        for (let p = 0; p < 3; p += 1) {
          const t = ((1 - chain.haulFlow + p / 3) % 1 + 1) % 1;
          const fIdx = t * (screenNodes.length - 1);
          const i0 = Math.min(screenNodes.length - 2, Math.floor(fIdx));
          const frac = fIdx - i0;
          const px = lerp(screenNodes[i0].x, screenNodes[i0 + 1].x, frac);
          const py = lerp(screenNodes[i0].y, screenNodes[i0 + 1].y, frac);

          ctx.fillStyle = 'rgba(139, 240, 223, 0.9)';
          ctx.beginPath();
          ctx.arc(px, py, 3.4 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Connection shackles & brief attach pulse at endpoints
      const startPt = screenNodes[0];
      const endPt = screenNodes[screenNodes.length - 1];

      [startPt, endPt].forEach((pt) => {
        ctx.save();
        ctx.fillStyle = highlightColor;
        ctx.strokeStyle = CONFIG.chain.linkDark;
        ctx.lineWidth = 1.4 * scale;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.6 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (chain.connectFlash > 0.01) {
          const progress = 1 - chain.connectFlash;
          const r = (6 + progress * 22) * scale;
          ctx.strokeStyle = `rgba(121, 207, 229, ${(chain.connectFlash * 0.9).toFixed(3)})`;
          ctx.lineWidth = 2.2 * scale;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      });
    }
  }

  FjordHauler.AnchorChain = AnchorChain;
  FjordHauler.ChainManager = ChainManager;
  FjordHauler.ChainRenderer = ChainRenderer;
})(window);
