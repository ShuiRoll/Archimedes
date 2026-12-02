/**
 * ============================================================================
 * Archimetrics — Lab 02: Apparent Weight & Eureka Overflow Lab (js/mode2-eureka.js)
 * ============================================================================
 * Dedicated Archimedes' Principle verification laboratory:
 *   - Digital Spring Scale (Dynamometer) suspending an object above a Eureka tank
 *   - Smooth Immersion Depth hoist (0–100%) via slider or direct canvas drag
 *   - Animated fluid overflow stream pouring into a Catch Beaker on a Digital Scale
 *   - Live proof banner verifying: W - W_app = F_b = W_disp
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  function createLab2() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;

    const state = {
      materialId: "aluminum",
      fluidId: "freshwater",
      customFluidDensity: 1100,
      gravityId: "earth",
      massKg: 27.0,
      volumeLiters: 10.0,
      immersionFraction: 0.65,
      showVectors: true,

      canvasW: 680,
      canvasH: 440,
      objY: 180,
      beakerFillL: 0,
      wavePhase: 0,
      isDragging: false,
      dragOffsetY: 0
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
        gravity: getActiveGravity(),
        immersionFraction: state.immersionFraction
      });
    }

    function getBlockSidePx(volL) {
      return Math.max(50, Math.min(96, 36 + Math.cbrt(volL) * 18));
    }

    function getGeom() {
      const W = state.canvasW;
      const H = state.canvasH;
      const tankW = Math.min(250, Math.max(180, W * 0.36));
      const tankH = 250;
      const tankX = Math.max(46, W * 0.14);
      const tankBottom = H - 34;
      const tankTop = tankBottom - tankH;
      const spoutY = tankTop + 68;
      const beakerW = Math.min(130, Math.max(98, W * 0.19));
      const beakerH = 128;
      const beakerX = tankX + tankW + 62;
      const beakerBottom = tankBottom - 36;
      return { tankX, tankY: tankTop, tankW, tankH, tankBottom, spoutY, objX: tankX + tankW / 2, beakerX, beakerW, beakerH, beakerBottom };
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
                <h2 class="panel-title">02 &mdash; Apparent Weight &amp; Eureka Overflow</h2>
                <span id="m2-status-badge" class="state-badge state-badge--sinking">Scale Taut</span>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" id="m2-btn-snap">Snapshot PNG</button>
            </div>

            <div class="canvas-stage">
              <canvas id="m2-canvas" class="sim-canvas" aria-label="Spring Scale and Eureka Overflow Beaker"></canvas>
              <div class="canvas-hint">
                <span>Drag the suspended block up or down (or use the Immersion slider) to pour displaced fluid into the catch beaker.</span>
              </div>
            </div>

            <div class="proof-banner">
              <div><strong>Live Proof:</strong> Weight loss equals displaced fluid weight</div>
              <div class="proof-equation" id="m2-proof-eq">W − W_app = F_b = W_disp</div>
            </div>

            <div class="summary-strip">
              <div class="metric-card">
                <div class="metric-label">Apparent Weight (W<sub>app</sub>)</div>
                <div class="metric-value" id="m2-val-wapp">201.11 N</div>
                <div class="metric-sub" id="m2-sub-wair">Dry weight W: 264.87 N</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Buoyant Force (F<sub>b</sub>)</div>
                <div class="metric-value" id="m2-val-fb">63.77 N</div>
                <div class="metric-sub" id="m2-sub-loss">Apparent loss: 63.77 N</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Overflow Beaker (W<sub>disp</sub>)</div>
                <div class="metric-value" id="m2-val-wdisp">63.77 N</div>
                <div class="metric-sub" id="m2-sub-vd">Displaced: 6.50 L</div>
              </div>
            </div>

            <details class="clean-drawer">
              <summary>Details &amp; Physics Explanation</summary>
              <div class="clean-drawer-body">
                <div class="telemetry-grid">
                  <div class="metric-card">
                    <div class="metric-label">Object Density (&rho;<sub>o</sub>)</div>
                    <div class="metric-value" id="m2-val-rho-o">2700.0 kg/m³</div>
                    <div class="metric-sub" id="m2-sub-vol">Volume: 10.0 L</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label">Fluid Density (&rho;<sub>f</sub>)</div>
                    <div class="metric-value" id="m2-val-rho-f">1000 kg/m³</div>
                    <div class="metric-sub" id="m2-sub-fluid">Freshwater</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label">Displaced Mass (m<sub>disp</sub>)</div>
                    <div class="metric-value" id="m2-val-mdisp">6.50 kg</div>
                    <div class="metric-sub" id="m2-sub-imm">Immersion: 65%</div>
                  </div>
                </div>
                <div id="m2-interp-card" class="interpretation-card">
                  <p id="m2-interp-text"></p>
                </div>
              </div>
            </details>
          </div>

          <aside class="panel" aria-label="Eureka Lab Controls">
            <div class="control-section">
              <h3 class="control-section-title">Spring Scale Hoist</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m2-immersion">Immersion Depth</label>
                  <output id="m2-immersion-out">65%</output>
                </div>
                <input type="range" id="m2-immersion" min="0" max="100" step="1" value="65" />
              </div>
              <div class="action-stack" style="margin-top:10px;">
                <button type="button" class="btn btn-outline btn-sm" id="m2-btn-lift">Lift Out (0%)</button>
                <button type="button" class="btn btn-primary btn-sm" id="m2-btn-submerge">Submerge (100%)</button>
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">Material</h3>
              <div class="chip-grid" id="m2-material-chips">${materialChips}</div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">Fluid</h3>
              <div class="chip-grid" id="m2-fluid-chips">${fluidChips}</div>
              <div class="slider-field" id="m2-custom-fluid-wrap" style="margin-top:12px;" hidden>
                <div class="slider-row">
                  <label for="m2-custom-fluid">Custom Density (&rho;<sub>f</sub>)</label>
                  <output id="m2-custom-fluid-out">1100 kg/m³</output>
                </div>
                <input type="range" id="m2-custom-fluid" min="500" max="2500" step="10" value="1100" />
              </div>
            </div>

            <div class="control-section">
              <button type="button" class="btn btn-outline" style="width:100%;" id="m2-btn-record">
                Record Trial to Analytics
              </button>
            </div>

            <details class="clean-drawer">
              <summary>More Options &amp; Live Demo</summary>
              <div class="clean-drawer-body">
                <div class="drawer-block">
                  <div class="drawer-label">Quick Preset</div>
                  <div class="demo-strip">
                    <button type="button" class="btn-demo" id="m2-demo-eureka">Demo: Eureka Proof (Al 10 L)</button>
                  </div>
                </div>
                <div class="drawer-block">
                  <div class="drawer-label">Custom Mass &amp; Volume</div>
                  <div class="slider-field">
                    <div class="slider-row">
                      <label for="m2-mass">Mass (m)</label>
                      <output id="m2-mass-out">27.0 kg</output>
                    </div>
                    <input type="range" id="m2-mass" min="0.5" max="45" step="0.1" value="27.0" />
                  </div>
                  <div class="slider-field">
                    <div class="slider-row">
                      <label for="m2-volume">Volume (V)</label>
                      <output id="m2-volume-out">10.0 L</output>
                    </div>
                    <input type="range" id="m2-volume" min="1" max="25" step="0.5" value="10.0" />
                  </div>
                </div>
                <div class="drawer-block">
                  <div class="drawer-label">Gravity &amp; Display</div>
                  <select id="m2-gravity" class="select-input" style="margin-bottom:10px;" aria-label="Gravity">
                    <option value="earth">Earth — 9.81 m/s²</option>
                    <option value="moon">Moon — 1.62 m/s²</option>
                    <option value="mars">Mars — 3.72 m/s²</option>
                  </select>
                  <label class="toggle-label"><input type="checkbox" id="m2-toggle-vectors" checked /> Show Force Vectors</label>
                </div>
                <div class="drawer-block">
                  <button type="button" class="btn btn-ghost btn-sm" style="width:100%;" id="m2-btn-reset">Reset Defaults</button>
                </div>
              </div>
            </details>
          </aside>
        </div>
      `;
    }

    function bindEvents() {
      root.querySelector("#m2-immersion").addEventListener("input", (e) => {
        state.immersionFraction = parseFloat(e.target.value) / 100;
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m2-btn-lift").addEventListener("click", () => {
        state.immersionFraction = 0;
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m2-btn-submerge").addEventListener("click", () => {
        state.immersionFraction = 1;
        syncUI();
        updateReadouts();
      });

      root.querySelectorAll("[data-material]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.materialId = btn.dataset.material;
          const mat = getActiveMaterial();
          if (mat) {
            let m = mat.density * (state.volumeLiters / 1000);
            if (m > 45) {
              state.volumeLiters = Math.max(1, Number(((45 / mat.density) * 1000).toFixed(1)));
              m = mat.density * (state.volumeLiters / 1000);
            }
            state.massKg = Math.max(0.5, Number(m.toFixed(1)));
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

      root.querySelector("#m2-mass").addEventListener("input", (e) => {
        state.massKg = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m2-volume").addEventListener("input", (e) => {
        state.volumeLiters = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m2-custom-fluid").addEventListener("input", (e) => {
        state.customFluidDensity = parseFloat(e.target.value);
        root.querySelector("#m2-custom-fluid-out").textContent = `${state.customFluidDensity} kg/m³`;
        updateReadouts();
      });

      root.querySelector("#m2-gravity").addEventListener("change", (e) => {
        state.gravityId = e.target.value;
        updateReadouts();
      });

      root.querySelector("#m2-toggle-vectors").addEventListener("change", (e) => (state.showVectors = e.target.checked));

      root.querySelector("#m2-btn-snap").addEventListener("click", () => {
        Archimetrics.saveCanvasPNG(canvas, "archimetrics-lab2-eureka.png");
      });

      root.querySelector("#m2-demo-eureka").addEventListener("click", () => {
        state.materialId = "aluminum";
        state.fluidId = "freshwater";
        state.gravityId = "earth";
        state.volumeLiters = 10.0;
        state.massKg = 27.0;
        state.immersionFraction = 1.0;
        syncUI();
        updateReadouts();
        Archimetrics.showToast("Eureka Proof: 264.87 N − 166.77 N = 98.10 N = Displaced Water Weight!");
      });

      root.querySelector("#m2-btn-record").addEventListener("click", () => {
        const snap = getPhysicsSnapshot();
        const fluid = getActiveFluid();
        const mat = getActiveMaterial();
        const label = `${mat ? mat.name : "Custom"} @ ${snap.submergedPercent.toFixed(0)}% (${snap.volumeLiters.toFixed(1)} L)`;
        Archimetrics.Store.addTrial({
          mode: "Lab 02: Apparent Weight",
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
          notes: `W_app = ${snap.apparentWeightN.toFixed(1)} N (W_disp = ${snap.displacedFluidWeightN.toFixed(1)} N)`
        });
        Archimetrics.showToast(`Recorded Eureka trial: ${label}.`);
      });

      root.querySelector("#m2-btn-reset").addEventListener("click", () => {
        state.materialId = "aluminum";
        state.fluidId = "freshwater";
        state.gravityId = "earth";
        state.massKg = 27.0;
        state.volumeLiters = 10.0;
        state.immersionFraction = 0.65;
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
      root.querySelector("#m2-custom-fluid-wrap").hidden = state.fluidId !== "custom";
      root.querySelector("#m2-immersion").value = Math.round(state.immersionFraction * 100);
      root.querySelector("#m2-immersion-out").textContent = `${Math.round(state.immersionFraction * 100)}%`;
      root.querySelector("#m2-mass").value = state.massKg;
      root.querySelector("#m2-mass-out").textContent = `${state.massKg.toFixed(1)} kg`;
      root.querySelector("#m2-volume").value = state.volumeLiters;
      root.querySelector("#m2-volume-out").textContent = `${state.volumeLiters.toFixed(1)} L`;
      root.querySelector("#m2-gravity").value = state.gravityId;
    }

    function updateReadouts() {
      const snap = getPhysicsSnapshot();
      const fluid = getActiveFluid();

      root.querySelector("#m2-val-wapp").textContent = `${snap.apparentWeightN.toFixed(2)} N`;
      root.querySelector("#m2-sub-wair").textContent = `Dry weight W: ${snap.weightN.toFixed(2)} N`;
      root.querySelector("#m2-val-fb").textContent = `${snap.buoyantForceN.toFixed(2)} N`;
      const loss = snap.scaleStringSlack ? snap.weightN : snap.weightN - snap.apparentWeightN;
      root.querySelector("#m2-sub-loss").textContent = snap.scaleStringSlack ? "String slack (floats)" : `Weight loss: ${loss.toFixed(2)} N`;
      root.querySelector("#m2-val-wdisp").textContent = `${snap.displacedFluidWeightN.toFixed(2)} N`;
      root.querySelector("#m2-sub-vd").textContent = `Displaced: ${snap.displacedVolumeLiters.toFixed(2)} L`;

      root.querySelector("#m2-val-rho-o").textContent = `${snap.objectDensity.toFixed(1)} kg/m³`;
      root.querySelector("#m2-sub-vol").textContent = `Volume: ${snap.volumeLiters.toFixed(1)} L`;
      root.querySelector("#m2-val-rho-f").textContent = `${snap.fluidDensity.toFixed(0)} kg/m³`;
      root.querySelector("#m2-sub-fluid").textContent = fluid.name;
      root.querySelector("#m2-val-mdisp").textContent = `${snap.displacedMassKg.toFixed(2)} kg`;
      root.querySelector("#m2-sub-imm").textContent = `Immersion: ${snap.submergedPercent.toFixed(0)}%`;

      root.querySelector("#m2-proof-eq").textContent = snap.scaleStringSlack
        ? `F_b (${snap.buoyantForceN.toFixed(1)} N) ≥ W (${snap.weightN.toFixed(1)} N) → String Slack`
        : `${snap.weightN.toFixed(2)} − ${snap.apparentWeightN.toFixed(2)} = ${loss.toFixed(2)} N = W_disp (${snap.displacedFluidWeightN.toFixed(2)} N)`;

      const badge = root.querySelector("#m2-status-badge");
      if (snap.scaleStringSlack) {
        badge.className = "state-badge state-badge--floating";
        badge.textContent = "String Slack (Floats)";
      } else {
        badge.className = "state-badge state-badge--neutral";
        badge.textContent = `W_app = ${snap.apparentWeightN.toFixed(1)} N`;
      }

      root.querySelector("#m2-interp-card").className = `interpretation-card state-${snap.status}`;
      root.querySelector("#m2-interp-text").textContent = P.interpretBuoyancy(snap, fluid.name, "scale");
    }

    function onPointerDown(e) {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const geom = getGeom();
      const side = getBlockSidePx(state.volumeLiters);
      if (Math.abs(px - geom.objX) <= side * 0.75 && Math.abs(py - state.objY) <= side * 0.75) {
        state.isDragging = true;
        state.dragOffsetY = state.objY - py;
        canvas.setPointerCapture?.(e.pointerId);
      }
    }

    function onPointerMove(e) {
      if (!state.isDragging) return;
      const rect = canvas.getBoundingClientRect();
      const py = e.clientY - rect.top;
      const geom = getGeom();
      const side = getBlockSidePx(state.volumeLiters);
      const topY = geom.spoutY - side * 0.65;
      const botY = geom.spoutY + side * 0.68;
      const clampedY = Math.max(topY, Math.min(botY, py + state.dragOffsetY));
      state.immersionFraction = Math.max(0, Math.min(1, (clampedY - (geom.spoutY - side / 2)) / side));
      syncUI();
      updateReadouts();
    }

    function onPointerUp() {
      state.isDragging = false;
    }

    function step(dt) {
      const geom = getGeom();
      const snap = getPhysicsSnapshot();
      const side = getBlockSidePx(state.volumeLiters);
      const targetY =
        state.immersionFraction <= 0
          ? geom.spoutY - side * 0.65
          : geom.spoutY - side / 2 + state.immersionFraction * side;
      state.objY += (targetY - state.objY) * Math.min(1, dt * 14);
      state.beakerFillL += (snap.displacedVolumeLiters - state.beakerFillL) * Math.min(1, dt * 8);
      state.wavePhase += dt * 2.8;
    }

    function drawScene() {
      const W = state.canvasW;
      const H = state.canvasH;
      const geom = getGeom();
      const fluid = getActiveFluid();
      const snap = getPhysicsSnapshot();
      const side = getBlockSidePx(state.volumeLiters);
      const mat = getActiveMaterial();

      // Dark studio backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#0b111e");
      bg.addColorStop(1, "#121c2e");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Bench
      ctx.fillStyle = "#182234";
      ctx.fillRect(0, geom.tankBottom, W, H - geom.tankBottom);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.beginPath();
      ctx.moveTo(0, geom.tankBottom);
      ctx.lineTo(W, geom.tankBottom);
      ctx.stroke();

      // Overhead gantry & Digital Spring Scale
      const cx = geom.objX;
      ctx.fillStyle = "#334155";
      ctx.fillRect(cx - 75, 16, 150, 7);

      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 2;
      roundRect(ctx, cx - 42, 28, 84, 70, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#0b0f17";
      roundRect(ctx, cx - 35, 44, 70, 28, 5);
      ctx.fill();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 8.5px Segoe UI, system-ui, sans-serif";
      ctx.fillText("SPRING SCALE", cx, 36);
      ctx.fillStyle = "#38bdf8";
      ctx.font = "700 12px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.apparentWeightN.toFixed(1)} N`, cx, 58);
      ctx.fillStyle = snap.scaleStringSlack ? "#34d399" : "#94a3b8";
      ctx.font = "700 9px Segoe UI, system-ui, sans-serif";
      ctx.fillText(snap.scaleStringSlack ? "SLACK" : "W_app", cx, 85);

      // Suspension cable
      const strStart = 98;
      const blkTop = state.objY - side / 2;
      ctx.strokeStyle = snap.scaleStringSlack ? "#64748b" : "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (snap.scaleStringSlack && blkTop > strStart + 10) {
        ctx.moveTo(cx, strStart);
        ctx.quadraticCurveTo(cx + 16, (strStart + blkTop) / 2, cx, blkTop);
      } else {
        ctx.moveTo(cx, strStart);
        ctx.lineTo(cx, blkTop);
      }
      ctx.stroke();

      // Main Eureka Tank Interior
      ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
      ctx.fillRect(geom.tankX, geom.tankY, geom.tankW, geom.tankH);

      // Object Block
      ctx.save();
      ctx.fillStyle = mat ? mat.color : "#38bdf8";
      ctx.strokeStyle = mat ? mat.stroke : "#0284c7";
      ctx.lineWidth = 2.5;
      roundRect(ctx, cx - side / 2, state.objY - side / 2, side, side, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(11, 15, 23, 0.78)";
      roundRect(ctx, cx - side * 0.42, state.objY - 15, side * 0.84, 30, 6);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 11px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.massKg.toFixed(1)} kg`, cx, state.objY - 4);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 9.5px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.volumeLiters.toFixed(1)} L`, cx, state.objY + 8);
      ctx.restore();

      // Main Tank Fluid (filled to overflow spout rim)
      const grad = ctx.createLinearGradient(0, geom.spoutY, 0, geom.tankBottom);
      grad.addColorStop(0, fluid.surfaceColor);
      grad.addColorStop(1, fluid.deepColor);
      ctx.fillStyle = grad;
      ctx.fillRect(geom.tankX + 2, geom.spoutY, geom.tankW - 4, geom.tankBottom - geom.spoutY - 2);
      ctx.strokeStyle = fluid.strokeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(geom.tankX + 2, geom.spoutY);
      ctx.lineTo(geom.tankX + geom.tankW - 2, geom.spoutY);
      ctx.stroke();

      // Tank glass walls with spout opening
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(geom.tankX, geom.tankY);
      ctx.lineTo(geom.tankX, geom.tankBottom);
      ctx.lineTo(geom.tankX + geom.tankW, geom.tankBottom);
      ctx.lineTo(geom.tankX + geom.tankW, geom.spoutY + 10);
      ctx.moveTo(geom.tankX + geom.tankW, geom.spoutY - 4);
      ctx.lineTo(geom.tankX + geom.tankW, geom.tankY);
      ctx.stroke();

      // Overflow spout chute
      const spX1 = geom.tankX + geom.tankW;
      const spX2 = spX1 + 48;
      ctx.beginPath();
      ctx.moveTo(spX1, geom.spoutY + 10);
      ctx.lineTo(spX2, geom.spoutY + 22);
      ctx.stroke();

      // Catch beaker fluid + animated pouring stream
      if (state.beakerFillL > 0.05) {
        const liqH = Math.min(geom.beakerH - 10, (state.beakerFillL / 25) * (geom.beakerH - 14));
        const liqTop = geom.beakerBottom - liqH;
        if (snap.displacedVolumeLiters > state.beakerFillL + 0.02) {
          ctx.strokeStyle = fluid.strokeColor;
          ctx.lineWidth = Math.max(2.5, Math.min(6, (snap.displacedVolumeLiters / 20) * 5 + 2));
          ctx.beginPath();
          ctx.moveTo(spX1 - 2, geom.spoutY + 4);
          ctx.lineTo(spX2 - 2, geom.spoutY + 16);
          ctx.quadraticCurveTo(spX2 + 18, geom.spoutY + 22, geom.beakerX + 18, liqTop);
          ctx.stroke();
        }
        ctx.fillStyle = fluid.surfaceColor;
        ctx.fillRect(geom.beakerX + 3, liqTop, geom.beakerW - 6, liqH - 2);
      }

      // Catch beaker walls
      const bTop = geom.beakerBottom - geom.beakerH;
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(geom.beakerX, bTop);
      ctx.lineTo(geom.beakerX, geom.beakerBottom);
      ctx.lineTo(geom.beakerX + geom.beakerW, geom.beakerBottom);
      ctx.lineTo(geom.beakerX + geom.beakerW, bTop);
      ctx.stroke();

      // Digital Catch-Beaker Scale
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.5;
      roundRect(ctx, geom.beakerX - 10, geom.beakerBottom, geom.beakerW + 20, 34, 7);
      ctx.fill();
      ctx.stroke();

      const bcx = geom.beakerX + geom.beakerW / 2;
      ctx.fillStyle = "#34d399";
      ctx.font = "700 11.5px Cascadia Code, Consolas, monospace";
      ctx.fillText(`W_disp: ${snap.displacedFluidWeightN.toFixed(1)} N`, bcx, geom.beakerBottom + 12);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 9.5px Cascadia Code, Consolas, monospace";
      ctx.fillText(`${snap.displacedVolumeLiters.toFixed(2)} L (${snap.displacedMassKg.toFixed(2)} kg)`, bcx, geom.beakerBottom + 25);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 10px Segoe UI, system-ui, sans-serif";
      ctx.fillText("OVERFLOW BEAKER", bcx, bTop - 10);

      // Force vectors
      if (state.showVectors) {
        const refF = Math.max(snap.weightN, snap.buoyantForceN, 20);
        const lenOf = (f) => Math.max(18, Math.min(84, (f / refF) * 76));
        drawArrow(cx - 10, state.objY, cx - 10, state.objY + lenOf(snap.weightN), "#f87171", `W = ${snap.weightN.toFixed(1)} N`, "left");
        if (snap.buoyantForceN > 0.05) {
          drawArrow(cx + 10, state.objY, cx + 10, state.objY - lenOf(snap.buoyantForceN), "#34d399", `Fb = ${snap.buoyantForceN.toFixed(1)} N`, "right");
        }
      }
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

      ctx.font = "700 10.5px Cascadia Code, Consolas, monospace";
      const tw = ctx.measureText(label).width + 10;
      const lx = side === "left" ? x2 - tw - 6 : x2 + 6;
      const ly = y2 - 9;
      ctx.fillStyle = "rgba(11, 15, 23, 0.9)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      roundRect(ctx, lx, ly, tw, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + 5, ly + 9.5);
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
      step(dt);
      drawScene();
      rafId = global.requestAnimationFrame(loop);
    }

    function mount(container) {
      root = container;
      renderMarkup();
      canvas = root.querySelector("#m2-canvas");
      ctx = canvas.getContext("2d");
      resizeCanvas();
      bindEvents();
      syncUI();
      updateReadouts();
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

    return { id: "mode2", title: "Apparent Weight & Eureka Lab", mount, unmount };
  }

  Archimetrics.Modes.mode2 = createLab2();
})(window);
