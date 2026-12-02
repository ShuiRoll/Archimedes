/**
 * ============================================================================
 * Archimetrics — Lab 01: Floating & Sinking Laboratory (js/mode1-floating.js)
 * ============================================================================
 * Focused, dark-mode interactive Archimedes' Principle fluid tank:
 *   - 60 fps hydrostatic vertical dynamics with drag-and-drop block
 *   - Graduated liter ruler + rising water-level indicator (ΔV)
 *   - Live force vectors (Weight W, Buoyant Force F_b, Floor Normal N)
 *   - Calm progressive-disclosure UI: 3 primary readouts + collapsible Details
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  function createLab1() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;

    const state = {
      materialId: "pine",
      fluidId: "freshwater",
      customFluidDensity: 1100,
      gravityId: "earth",
      massKg: 5.0,
      volumeLiters: 10.0,
      showVectors: true,
      showWaterDelta: true,
      soundEnabled: true,

      canvasW: 680,
      canvasH: 440,
      objY: 75,
      objVy: 0,
      wasInWater: false,
      displayedDisplacedL: 0,
      wavePhase: 0,
      waveAmp: 1.4,
      isDragging: false,
      dragOffsetY: 0,
      particles: [],
      bubbles: []
    };

    function getActiveFluid() {
      const base = P.FLUIDS[state.fluidId] || P.FLUIDS.freshwater;
      return state.fluidId === "custom" ? { ...base, density: state.customFluidDensity } : base;
    }

    function getActiveGravity() {
      return (P.GRAVITY_PRESETS[state.gravityId] || P.GRAVITY_PRESETS.earth).g;
    }

    function getActiveMaterial() {
      return P.MATERIALS.find((m) => m.id === state.materialId) || null;
    }

    function getPhysicsSnapshot() {
      return P.calculateBuoyancy({
        massKg: state.massKg,
        volumeLiters: state.volumeLiters,
        fluidDensity: getActiveFluid().density,
        gravity: getActiveGravity()
      });
    }

    function getBlockSidePx(volumeLiters) {
      return Math.max(52, Math.min(102, 38 + Math.cbrt(volumeLiters) * 19));
    }

    function getSceneGeometry() {
      const W = state.canvasW;
      const H = state.canvasH;
      const tankW = Math.min(380, Math.max(240, W * 0.54));
      const tankH = 280;
      const tankX = (W - tankW) / 2;
      const tankBottom = H - 30;
      const tankTop = tankBottom - tankH;
      const baseWaterY = tankBottom - 162;
      return { tankX, tankY: tankTop, tankW, tankH, tankBottom, baseWaterY, pxPerLiter: 3.5, objX: tankX + tankW / 2 };
    }

    function spawnSplash(x, y, intensity, color) {
      const count = Math.min(18, Math.max(8, Math.round(8 + intensity * 10)));
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = (60 + Math.random() * 140) * (0.6 + intensity * 0.6);
        state.particles.push({
          x: x + (Math.random() - 0.5) * 34,
          y: y - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 2 + Math.random() * 2.6,
          life: 1,
          color
        });
      }
      for (let i = 0; i < 6; i++) {
        state.bubbles.push({
          x: x + (Math.random() - 0.5) * 44,
          y: y + 10 + Math.random() * 28,
          vy: -(24 + Math.random() * 32),
          r: 2 + Math.random() * 2.8,
          life: 1
        });
      }
      state.waveAmp = Math.min(10, state.waveAmp + 3 + intensity * 5);
      if (state.soundEnabled) Archimetrics.SoundFX.playSplash(intensity);
    }

    function dropObjectFromTop() {
      const geom = getSceneGeometry();
      const side = getBlockSidePx(state.volumeLiters);
      state.objY = Math.max(side / 2 + 16, geom.tankY - side * 0.35);
      state.objVy = 0;
      state.wasInWater = false;
      state.isDragging = false;
    }

    function renderMarkup() {
      const materialChips =
        P.MATERIALS.map((m) => `<button type="button" class="chip" data-material="${m.id}">${m.name}</button>`).join("") +
        `<button type="button" class="chip" data-material="custom">Custom</button>`;

      const fluidChips = Object.values(P.FLUIDS)
        .map(
          (f) =>
            `<button type="button" class="chip" data-fluid="${f.id}">${f.name}${
              f.id !== "custom" ? ` (${f.density})` : ""
            }</button>`
        )
        .join("");

      root.innerHTML = `
        <div class="lab-layout">
          <div class="panel">
            <div class="panel-header">
              <div class="title-with-status">
                <h2 class="panel-title">01 &mdash; Floating &amp; Sinking Laboratory</h2>
                <span id="m1-status-badge" class="state-badge state-badge--floating">Floating</span>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" id="m1-btn-snap">Snapshot PNG</button>
            </div>

            <div class="canvas-stage">
              <canvas id="m1-canvas" class="sim-canvas" aria-label="Floating and Sinking Fluid Tank"></canvas>
              <div class="canvas-hint">
                <span>Drag the block up to drop it, or dunk a floating block underwater and release.</span>
              </div>
            </div>

            <div class="summary-strip">
              <div class="metric-card">
                <div class="metric-label">Buoyant Force (F<sub>b</sub>)</div>
                <div class="metric-value" id="m1-val-fb">49.05 N</div>
                <div class="metric-sub" id="m1-sub-fb-max">Max capacity: 98.10 N</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Object Weight (W)</div>
                <div class="metric-value" id="m1-val-w">49.05 N</div>
                <div class="metric-sub" id="m1-sub-mass">Mass: 5.00 kg</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Displaced Fluid (V<sub>d</sub>)</div>
                <div class="metric-value" id="m1-val-vd">5.00 L</div>
                <div class="metric-sub" id="m1-sub-submerged">50.0% submerged</div>
              </div>
            </div>

            <details class="clean-drawer">
              <summary>Details &amp; Physics Explanation</summary>
              <div class="clean-drawer-body">
                <div class="telemetry-grid">
                  <div class="metric-card">
                    <div class="metric-label">Object Density (&rho;<sub>o</sub>)</div>
                    <div class="metric-value" id="m1-val-rho-o">500.0 kg/m³</div>
                    <div class="metric-sub" id="m1-sub-rho-ratio">0.50&times; fluid</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label">Fluid Density (&rho;<sub>f</sub>)</div>
                    <div class="metric-value" id="m1-val-rho-f">1000 kg/m³</div>
                    <div class="metric-sub" id="m1-sub-fluid-name">Freshwater</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label" id="m1-lbl-extra">Equilibrium / Floor N</div>
                    <div class="metric-value" id="m1-val-extra">0.00 N</div>
                    <div class="metric-sub" id="m1-sub-extra">F_b balances W</div>
                  </div>
                </div>
                <div id="m1-interp-card" class="interpretation-card state-floating">
                  <p id="m1-interp-text"></p>
                </div>
              </div>
            </details>
          </div>

          <aside class="panel" aria-label="Floating Lab Controls">
            <div class="control-section">
              <h3 class="control-section-title">Material</h3>
              <div class="chip-grid" id="m1-material-chips">${materialChips}</div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">Object Mass &amp; Volume</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m1-mass">Mass (m)</label>
                  <output id="m1-mass-out">5.0 kg</output>
                </div>
                <input type="range" id="m1-mass" min="0.5" max="45" step="0.1" value="5.0" />
              </div>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m1-volume">Volume (V)</label>
                  <output id="m1-volume-out">10.0 L</output>
                </div>
                <input type="range" id="m1-volume" min="1" max="25" step="0.5" value="10.0" />
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">Fluid</h3>
              <div class="chip-grid" id="m1-fluid-chips">${fluidChips}</div>
              <div class="slider-field" id="m1-custom-fluid-wrap" style="margin-top:12px;" hidden>
                <div class="slider-row">
                  <label for="m1-custom-fluid">Custom Density (&rho;<sub>f</sub>)</label>
                  <output id="m1-custom-fluid-out">1100 kg/m³</output>
                </div>
                <input type="range" id="m1-custom-fluid" min="500" max="2500" step="10" value="1100" />
              </div>
            </div>

            <div class="control-section">
              <div class="action-stack">
                <button type="button" class="btn btn-primary" id="m1-btn-drop">Drop Object</button>
                <button type="button" class="btn btn-outline" id="m1-btn-record">Record Trial</button>
              </div>
            </div>

            <details class="clean-drawer">
              <summary>More Options &amp; Live Demos</summary>
              <div class="clean-drawer-body">
                <div class="drawer-block">
                  <div class="drawer-label">Quick Presets</div>
                  <div class="demo-strip">
                    <button type="button" class="btn-demo" id="m1-demo-iceberg">Iceberg (91.7%)</button>
                    <button type="button" class="btn btn-outline btn-sm" id="m1-btn-neutral">Match Neutral</button>
                  </div>
                </div>
                <div class="drawer-block">
                  <div class="drawer-label">Gravity (g)</div>
                  <select id="m1-gravity" class="select-input" aria-label="Gravitational field">
                    <option value="earth">Earth — 9.81 m/s²</option>
                    <option value="moon">Moon — 1.62 m/s²</option>
                    <option value="mars">Mars — 3.72 m/s²</option>
                  </select>
                </div>
                <div class="drawer-block">
                  <div class="drawer-label">Display &amp; Audio</div>
                  <div class="toggle-group">
                    <label class="toggle-label"><input type="checkbox" id="m1-toggle-vectors" checked /> Vectors</label>
                    <label class="toggle-label"><input type="checkbox" id="m1-toggle-delta" checked /> &Delta;V Rise</label>
                    <label class="toggle-label"><input type="checkbox" id="m1-toggle-sound" checked /> Sound</label>
                  </div>
                </div>
                <div class="drawer-block">
                  <button type="button" class="btn btn-ghost btn-sm" style="width:100%;" id="m1-btn-reset">Reset Defaults</button>
                </div>
              </div>
            </details>
          </aside>
        </div>
      `;
    }

    function bindEvents() {
      root.querySelectorAll("[data-material]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.materialId = btn.dataset.material;
          const mat = getActiveMaterial();
          if (mat) {
            let targetMass = mat.density * (state.volumeLiters / 1000);
            if (targetMass > 45) {
              state.volumeLiters = Math.max(1, Number(((45 / mat.density) * 1000).toFixed(1)));
              targetMass = mat.density * (state.volumeLiters / 1000);
            }
            state.massKg = Math.max(0.5, Number(targetMass.toFixed(1)));
          }
          syncUI();
          updateReadouts();
        });
      });

      root.querySelectorAll("[data-fluid]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.fluidId = btn.dataset.fluid;
          syncUI();
          updateReadouts();
        });
      });

      root.querySelector("#m1-mass").addEventListener("input", (e) => {
        state.massKg = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m1-volume").addEventListener("input", (e) => {
        state.volumeLiters = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m1-custom-fluid").addEventListener("input", (e) => {
        state.customFluidDensity = parseFloat(e.target.value);
        root.querySelector("#m1-custom-fluid-out").textContent = `${state.customFluidDensity} kg/m³`;
        updateReadouts();
      });

      root.querySelector("#m1-gravity").addEventListener("change", (e) => {
        state.gravityId = e.target.value;
        updateReadouts();
      });

      root.querySelector("#m1-toggle-vectors").addEventListener("change", (e) => (state.showVectors = e.target.checked));
      root.querySelector("#m1-toggle-delta").addEventListener("change", (e) => (state.showWaterDelta = e.target.checked));
      root.querySelector("#m1-toggle-sound").addEventListener("change", (e) => (state.soundEnabled = e.target.checked));

      root.querySelector("#m1-btn-drop").addEventListener("click", dropObjectFromTop);
      root.querySelector("#m1-btn-snap").addEventListener("click", () => {
        Archimetrics.saveCanvasPNG(canvas, "archimetrics-lab1-floating.png");
      });

      root.querySelector("#m1-btn-neutral").addEventListener("click", () => {
        const fluid = getActiveFluid();
        if ((fluid.density * state.volumeLiters) / 1000 > 45) {
          state.volumeLiters = Math.max(1, Number(((40 / fluid.density) * 1000).toFixed(1)));
        }
        state.massKg = Number(((fluid.density * state.volumeLiters) / 1000).toFixed(1));
        state.materialId = "custom";
        const geom = getSceneGeometry();
        state.objY = (geom.baseWaterY + geom.tankBottom) / 2;
        state.objVy = 0;
        state.wasInWater = true;
        syncUI();
        updateReadouts();
        Archimetrics.showToast("Matched object density to fluid (Neutral Buoyancy).");
      });

      root.querySelector("#m1-demo-iceberg").addEventListener("click", () => {
        state.materialId = "ice";
        state.fluidId = "freshwater";
        state.gravityId = "earth";
        state.volumeLiters = 12.0;
        state.massKg = 11.0;
        dropObjectFromTop();
        syncUI();
        updateReadouts();
        Archimetrics.showToast("Iceberg Demo: ~91.7% submerged below the waterline!");
      });

      root.querySelector("#m1-btn-record").addEventListener("click", () => {
        const snap = getPhysicsSnapshot();
        const fluid = getActiveFluid();
        const mat = getActiveMaterial();
        const label = mat
          ? `${mat.name} (${snap.volumeLiters.toFixed(1)} L)`
          : `Custom (${snap.massKg.toFixed(1)} kg, ${snap.volumeLiters.toFixed(1)} L)`;
        Archimetrics.Store.addTrial({
          mode: "Lab 01: Floating & Sinking",
          label,
          fluidId: fluid.id,
          fluidName: fluid.name,
          fluidDensity: fluid.density,
          objectDensity: snap.objectDensity,
          massKg: snap.massKg,
          displacedLiters: snap.displacedVolumeLiters,
          buoyantForceN: snap.buoyantForceN,
          weightN: snap.weightN,
          status: snap.status,
          notes: `${snap.submergedPercent.toFixed(1)}% submerged`
        });
        Archimetrics.showToast(`Recorded ${label} (F_b = ${snap.buoyantForceN.toFixed(1)} N).`);
      });

      root.querySelector("#m1-btn-reset").addEventListener("click", () => {
        state.materialId = "pine";
        state.fluidId = "freshwater";
        state.gravityId = "earth";
        state.massKg = 5.0;
        state.volumeLiters = 10.0;
        dropObjectFromTop();
        syncUI();
        updateReadouts();
      });

      canvas.addEventListener("pointerdown", onPointerDown);
      global.addEventListener("pointermove", onPointerMove);
      global.addEventListener("pointerup", onPointerUp);
    }

    function syncUI() {
      root.querySelectorAll("[data-material]").forEach((b) => b.classList.toggle("is-active", b.dataset.material === state.materialId));
      root.querySelectorAll("[data-fluid]").forEach((b) => b.classList.toggle("is-active", b.dataset.fluid === state.fluidId));
      root.querySelector("#m1-custom-fluid-wrap").hidden = state.fluidId !== "custom";
      root.querySelector("#m1-mass").value = state.massKg;
      root.querySelector("#m1-mass-out").textContent = `${state.massKg.toFixed(1)} kg`;
      root.querySelector("#m1-volume").value = state.volumeLiters;
      root.querySelector("#m1-volume-out").textContent = `${state.volumeLiters.toFixed(1)} L`;
      root.querySelector("#m1-gravity").value = state.gravityId;
    }

    function updateReadouts() {
      const snap = getPhysicsSnapshot();
      const fluid = getActiveFluid();

      root.querySelector("#m1-val-fb").textContent = `${snap.buoyantForceN.toFixed(2)} N`;
      root.querySelector("#m1-sub-fb-max").textContent = `Max capacity: ${snap.maxBuoyantForceN.toFixed(2)} N`;
      root.querySelector("#m1-val-w").textContent = `${snap.weightN.toFixed(2)} N`;
      root.querySelector("#m1-sub-mass").textContent = `Mass: ${snap.massKg.toFixed(2)} kg`;
      root.querySelector("#m1-val-vd").textContent = `${snap.displacedVolumeLiters.toFixed(2)} L`;
      root.querySelector("#m1-sub-submerged").textContent = `${snap.submergedPercent.toFixed(1)}% submerged`;

      root.querySelector("#m1-val-rho-o").textContent = `${snap.objectDensity.toFixed(1)} kg/m³`;
      root.querySelector("#m1-sub-rho-ratio").textContent = `${(snap.objectDensity / snap.fluidDensity).toFixed(2)}× fluid`;
      root.querySelector("#m1-val-rho-f").textContent = `${snap.fluidDensity.toFixed(0)} kg/m³`;
      root.querySelector("#m1-sub-fluid-name").textContent = fluid.name;

      if (snap.status === "sinking") {
        root.querySelector("#m1-lbl-extra").textContent = "Tank Floor Normal (N)";
        root.querySelector("#m1-val-extra").textContent = `${snap.floorNormalForceN.toFixed(2)} N`;
        root.querySelector("#m1-sub-extra").textContent = `Sinking F_net: ${snap.netForceFullySubmergedN.toFixed(2)} N`;
      } else {
        root.querySelector("#m1-lbl-extra").textContent = "Net Force (Rest)";
        root.querySelector("#m1-val-extra").textContent = "0.00 N";
        root.querySelector("#m1-sub-extra").textContent = snap.status === "floating" ? "F_b balances W" : "Suspended";
      }

      const badge = root.querySelector("#m1-status-badge");
      badge.className = `state-badge state-badge--${snap.status}`;
      badge.textContent = snap.status === "floating" ? "Floating" : snap.status === "neutral" ? "Neutral" : "Sinking";
      root.querySelector("#m1-interp-card").className = `interpretation-card state-${snap.status}`;
      root.querySelector("#m1-interp-text").textContent = P.interpretBuoyancy(snap, fluid.name, "free");
    }

    function getPointerPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function onPointerDown(e) {
      const pos = getPointerPos(e);
      const geom = getSceneGeometry();
      const side = getBlockSidePx(state.volumeLiters);
      if (Math.abs(pos.x - geom.objX) <= side * 0.72 && Math.abs(pos.y - state.objY) <= side * 0.72) {
        state.isDragging = true;
        state.dragOffsetY = state.objY - pos.y;
        state.objVy = 0;
        canvas.setPointerCapture?.(e.pointerId);
      }
    }

    function onPointerMove(e) {
      if (!state.isDragging) return;
      const pos = getPointerPos(e);
      const geom = getSceneGeometry();
      const side = getBlockSidePx(state.volumeLiters);
      state.objY = Math.max(side / 2 + 14, Math.min(geom.tankBottom - side / 2, pos.y + state.dragOffsetY));
      state.objVy = 0;
    }

    function onPointerUp() {
      state.isDragging = false;
    }

    function stepSimulation(dt) {
      const geom = getSceneGeometry();
      const fluid = getActiveFluid();
      const g = getActiveGravity();
      const side = getBlockSidePx(state.volumeLiters);

      state.wavePhase += dt * 3.0;
      state.waveAmp = Math.max(1.2, state.waveAmp * Math.pow(0.3, dt));

      const currentWaterY = geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;
      const liveSubmerged = Math.max(0, Math.min(1, (state.objY + side / 2 - currentWaterY) / side));
      state.displayedDisplacedL += (state.volumeLiters * liveSubmerged - state.displayedDisplacedL) * Math.min(1, dt * 12);

      if (!state.isDragging) {
        const volM3 = state.volumeLiters / 1000;
        const accel = (state.massKg * g - fluid.density * g * volM3 * liveSubmerged) / state.massKg;
        state.objVy += accel * 135 * dt;
        if (liveSubmerged > 0) {
          state.objVy *= Math.exp(-(2.6 + liveSubmerged * 2.4) * dt);
          if (!state.wasInWater && state.objVy > 40) {
            spawnSplash(geom.objX, currentWaterY, Math.min(1, state.objVy / 360), fluid.strokeColor);
          }
          state.wasInWater = true;
        } else {
          state.objVy *= Math.exp(-0.25 * dt);
          state.wasInWater = false;
        }
        state.objY += state.objVy * dt;

        const floorY = geom.tankBottom - side / 2;
        if (state.objY > floorY) {
          state.objY = floorY;
          state.objVy = state.objVy > 35 ? -state.objVy * 0.1 : 0;
        }
        const ceilY = side / 2 + 12;
        if (state.objY < ceilY) {
          state.objY = ceilY;
          state.objVy = Math.max(0, state.objVy);
        }
        if (Math.abs(state.objVy) < 1.2 && Math.abs(accel) < 0.08) state.objVy = 0;
      }

      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.vy += 450 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 1.9;
        if (p.life <= 0) state.particles.splice(i, 1);
      }

      const waterY = geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;
      for (let i = state.bubbles.length - 1; i >= 0; i--) {
        const b = state.bubbles[i];
        b.y += b.vy * dt;
        b.x += Math.sin(state.wavePhase * 2 + i) * 12 * dt;
        b.life -= dt * 0.7;
        if (b.life <= 0 || b.y <= waterY + 3) state.bubbles.splice(i, 1);
      }
    }

    function drawScene() {
      const W = state.canvasW;
      const H = state.canvasH;
      const geom = getSceneGeometry();
      const fluid = getActiveFluid();
      const snap = getPhysicsSnapshot();
      const side = getBlockSidePx(state.volumeLiters);

      // Dark studio laboratory backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#0b111e");
      bg.addColorStop(1, "#121c2e");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle laboratory grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.07)";
      ctx.lineWidth = 1;
      for (let x = 28; x < W; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 28; y < H; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Bench surface
      ctx.fillStyle = "#182234";
      ctx.fillRect(0, geom.tankBottom, W, H - geom.tankBottom);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.beginPath();
      ctx.moveTo(0, geom.tankBottom);
      ctx.lineTo(W, geom.tankBottom);
      ctx.stroke();

      const waterY = geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;

      // Tank glass interior
      ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
      ctx.fillRect(geom.tankX, geom.tankY, geom.tankW, geom.tankH);

      // Object block
      drawBlock(geom.objX, state.objY, side, snap);

      // Translucent fluid body
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(geom.tankX + 2, geom.tankBottom - 2);
      ctx.lineTo(geom.tankX + 2, waterY);
      const segments = 24;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const wx = geom.tankX + 2 + t * (geom.tankW - 4);
        const wy = waterY + Math.sin(t * Math.PI * 3 + state.wavePhase) * state.waveAmp * Math.sin(t * Math.PI);
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(geom.tankX + geom.tankW - 2, geom.tankBottom - 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, waterY, 0, geom.tankBottom);
      grad.addColorStop(0, fluid.surfaceColor);
      grad.addColorStop(1, fluid.deepColor);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = fluid.strokeColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const wx = geom.tankX + 2 + t * (geom.tankW - 4);
        const wy = waterY + Math.sin(t * Math.PI * 3 + state.wavePhase) * state.waveAmp * Math.sin(t * Math.PI);
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
      ctx.restore();

      // Bubbles & droplets
      ctx.fillStyle = "rgba(224, 242, 254, 0.6)";
      state.bubbles.forEach((b) => {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      });
      state.particles.forEach((p) => {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Tank glass walls & ruler
      ctx.save();
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 3.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(geom.tankX, geom.tankY);
      ctx.lineTo(geom.tankX, geom.tankBottom);
      ctx.lineTo(geom.tankX + geom.tankW, geom.tankBottom);
      ctx.lineTo(geom.tankX + geom.tankW, geom.tankY);
      ctx.stroke();

      ctx.font = "600 10px Cascadia Code, Consolas, monospace";
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let dL = -20; dL <= 30; dL += 5) {
        const y = geom.baseWaterY - dL * geom.pxPerLiter;
        if (y < geom.tankY + 10 || y > geom.tankBottom - 8) continue;
        const major = dL % 10 === 0;
        ctx.strokeStyle = major ? "#94a3b8" : "#475569";
        ctx.lineWidth = major ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(geom.tankX, y);
        ctx.lineTo(geom.tankX + (major ? 14 : 8), y);
        ctx.stroke();
        if (major) ctx.fillText(`${100 + dL} L`, geom.tankX - 6, y);
      }

      if (state.showWaterDelta) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(geom.tankX + 16, geom.baseWaterY);
        ctx.lineTo(geom.tankX + geom.tankW + 14, geom.baseWaterY);
        ctx.stroke();
        ctx.restore();

        if (state.displayedDisplacedL > 0.15) {
          const rx = geom.tankX + geom.tankW + 14;
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rx, geom.baseWaterY);
          ctx.lineTo(rx, waterY);
          ctx.moveTo(rx - 5, waterY);
          ctx.lineTo(rx + 5, waterY);
          ctx.moveTo(rx - 5, geom.baseWaterY);
          ctx.lineTo(rx + 5, geom.baseWaterY);
          ctx.stroke();

          const midY = (geom.baseWaterY + waterY) / 2;
          const lbl = `ΔV = +${state.displayedDisplacedL.toFixed(2)} L`;
          ctx.font = "700 11px Cascadia Code, Consolas, monospace";
          const tw = ctx.measureText(lbl).width + 14;
          ctx.fillStyle = "rgba(14, 165, 233, 0.18)";
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1.2;
          roundRect(ctx, rx + 8, midY - 11, tw, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#7dd3fc";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(lbl, rx + 15, midY);
        }
      }
      ctx.restore();

      if (state.showVectors) {
        const liveSub = Math.max(0, Math.min(1, (state.objY + side / 2 - waterY) / side));
        const fbLive = snap.fluidDensity * snap.gravity * (snap.volumeM3 * liveSub);
        const refF = Math.max(snap.weightN, fbLive, 20);
        const lenOf = (f) => Math.max(20, Math.min(92, (f / refF) * 84));

        drawArrow(geom.objX - 10, state.objY, geom.objX - 10, state.objY + lenOf(snap.weightN), "#f87171", `W = ${snap.weightN.toFixed(1)} N`, "left");
        if (fbLive > 0.05) {
          drawArrow(geom.objX + 10, state.objY, geom.objX + 10, state.objY - lenOf(fbLive), "#34d399", `Fb = ${fbLive.toFixed(1)} N`, "right");
        }
        if (state.objY + side / 2 >= geom.tankBottom - 2 && snap.floorNormalForceN > 0.05) {
          drawArrow(geom.objX - 24, geom.tankBottom - 2, geom.objX - 24, geom.tankBottom - 2 - lenOf(snap.floorNormalForceN), "#fbbf24", `N = ${snap.floorNormalForceN.toFixed(1)} N`, "left");
        }
      }
    }

    function drawBlock(cx, cy, side, snap) {
      const x = cx - side / 2;
      const y = cy - side / 2;
      const mat = getActiveMaterial();
      ctx.save();
      ctx.fillStyle = mat ? mat.color : "#38bdf8";
      ctx.strokeStyle = mat ? mat.stroke : "#0284c7";
      ctx.lineWidth = 2.5;
      roundRect(ctx, x, y, side, side, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(11, 15, 23, 0.76)";
      roundRect(ctx, cx - side * 0.42, cy - 16, side * 0.84, 32, 6);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 11px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.massKg.toFixed(1)} kg`, cx, cy - 5);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 10px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.volumeLiters.toFixed(1)} L`, cx, cy + 8);
      ctx.restore();
    }

    function drawArrow(x1, y1, x2, y2, color, label, side) {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 9 * Math.cos(ang - 0.5), y2 - 9 * Math.sin(ang - 0.5));
      ctx.lineTo(x2 - 9 * Math.cos(ang + 0.5), y2 - 9 * Math.sin(ang + 0.5));
      ctx.closePath();
      ctx.fill();

      ctx.font = "700 11px Cascadia Code, Consolas, monospace";
      const tw = ctx.measureText(label).width + 10;
      const lx = side === "left" ? x2 - tw - 8 : x2 + 8;
      const ly = y2 - 10;
      ctx.fillStyle = "rgba(11, 15, 23, 0.88)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      roundRect(ctx, lx, ly, tw, 20, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + 5, ly + 10);
      ctx.restore();
    }

    function roundRect(c, x, y, w, h, r) {
      const rad = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + rad, y);
      c.arcTo(x + w, y, x + w, y + h, rad);
      c.arcTo(x + w, y + h, x, y + h, rad);
      c.arcTo(x, y + h, x, y, rad);
      c.arcTo(x, y, x + w, y, rad);
      c.closePath();
    }

    function resizeCanvas() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = global.devicePixelRatio || 1;
      state.canvasW = Math.max(320, Math.round(rect.width));
      state.canvasH = Math.max(340, Math.round(rect.height));
      canvas.width = state.canvasW * dpr;
      canvas.height = state.canvasH * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function loop(ts) {
      if (!lastTimestamp) lastTimestamp = ts;
      const dt = Math.min(0.04, (ts - lastTimestamp) / 1000);
      lastTimestamp = ts;
      stepSimulation(dt);
      drawScene();
      rafId = global.requestAnimationFrame(loop);
    }

    function mount(container) {
      root = container;
      renderMarkup();
      canvas = root.querySelector("#m1-canvas");
      ctx = canvas.getContext("2d");
      resizeCanvas();
      bindEvents();
      syncUI();
      updateReadouts();
      dropObjectFromTop();
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(resizeCanvas);
        resizeObserver.observe(canvas);
      }
      lastTimestamp = 0;
      rafId = global.requestAnimationFrame(loop);
    }

    function unmount() {
      if (rafId) global.cancelAnimationFrame(rafId);
      rafId = null;
      if (resizeObserver) resizeObserver.disconnect();
      resizeObserver = null;
      global.removeEventListener("pointermove", onPointerMove);
      global.removeEventListener("pointerup", onPointerUp);
      if (root) root.innerHTML = "";
    }

    return { id: "mode1", title: "Floating & Sinking Lab", mount, unmount };
  }

  Archimetrics.Modes.mode1 = createLab1();
})(window);
