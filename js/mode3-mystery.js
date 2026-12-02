/**
 * ============================================================================
 * Archimetrics — Lab 03: Fluid Density & Mystery Material Lab (js/mode3-mystery.js)
 * ============================================================================
 * Two focused Archimedes' Principle investigations:
 *   1. Multi-Fluid Comparison: Place the exact same object inside three
 *      side-by-side glass beakers (Oil 850, Freshwater 1000, Glycerin 1260)
 *      to observe how fluid density (rho_f) alters submerged fraction and F_b.
 *   2. Mystery Material Challenge: Identify an unknown titanium block (?) by
 *      observing its behavior across all three fluids and computing rho = m / V!
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  const COMPARE_FLUID_IDS = ["oil", "freshwater", "glycerin"];

  function createLab3() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;

    const state = {
      viewMode: "compare", // "compare" | "mystery"
      materialId: "ice",
      massKg: 9.2,
      volumeLiters: 10.0,
      soundEnabled: true,

      canvasW: 680,
      canvasH: 440,
      wavePhase: 0,
      // Smooth animated y-fraction (0 = floating high, 1 = bottom) per beaker
      animSub: [0.95, 0.92, 0.73],

      mystery: {
        target: null,
        massKg: 0,
        volumeLiters: 0,
        solved: false,
        score: 0,
        streak: 0,
        feedbackText: "",
        feedbackType: ""
      }
    };

    function getActiveMassVolume() {
      if (state.viewMode === "mystery" && state.mystery.target) {
        return { massKg: state.mystery.massKg, volumeLiters: state.mystery.volumeLiters };
      }
      return { massKg: state.massKg, volumeLiters: state.volumeLiters };
    }

    function getActiveMaterial() {
      if (state.viewMode === "mystery") return state.mystery.target;
      return P.MATERIALS.find((m) => m.id === state.materialId) || null;
    }

    function getThreeSnapshots() {
      const { massKg, volumeLiters } = getActiveMassVolume();
      return COMPARE_FLUID_IDS.map((fid) => {
        const fluid = P.FLUIDS[fid];
        return {
          fluid,
          snap: P.calculateBuoyancy({ massKg, volumeLiters, fluidDensity: fluid.density })
        };
      });
    }

    function startNewMystery() {
      const pool = P.MATERIALS.filter((m) => !state.mystery.target || m.id !== state.mystery.target.id);
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const volL = Number((5 + Math.floor(Math.random() * 11)).toFixed(1));
      const massKg = Number((chosen.density * (volL / 1000)).toFixed(2));
      state.mystery.target = chosen;
      state.mystery.volumeLiters = volL;
      state.mystery.massKg = massKg;
      state.mystery.solved = false;
      state.mystery.feedbackText = "";
      state.mystery.feedbackType = "";
      syncUI();
      updateReadouts();
    }

    function renderMarkup() {
      const materialChips =
        P.MATERIALS.map((m) => `<button type="button" class="chip" data-material="${m.id}">${m.name}</button>`).join("") +
        `<button type="button" class="chip" data-material="custom">Custom</button>`;

      const mysteryOpts = P.MATERIALS.map(
        (m) => `<option value="${m.id}">${m.name} (${m.density} kg/m³)</option>`
      ).join("");

      root.innerHTML = `
        <div class="lab-layout">
          <div class="panel">
            <div class="panel-header">
              <div class="title-with-status">
                <h2 class="panel-title">03 &mdash; Fluid Density &amp; Mystery Lab</h2>
                <span id="m3-status-badge" class="state-badge state-badge--floating">3-Fluid Comparison</span>
              </div>
              <div class="submode-bar" role="tablist" aria-label="Lab 3 Views">
                <button type="button" class="submode-btn is-active" data-view="compare">3-Fluid Compare</button>
                <button type="button" class="submode-btn" data-view="mystery">Mystery Challenge</button>
              </div>
            </div>

            <div class="canvas-stage">
              <canvas id="m3-canvas" class="sim-canvas" aria-label="Three-Fluid Comparison Beakers"></canvas>
              <div class="canvas-hint">
                <span id="m3-canvas-tip">Identical block placed simultaneously in Oil (850), Freshwater (1000), and Glycerin (1260 kg/m³).</span>
                <button type="button" class="btn btn-ghost btn-sm" id="m3-btn-snap">Snapshot PNG</button>
              </div>
            </div>

            <!-- Mystery Challenge Box -->
            <div id="m3-mystery-box" class="mystery-box" hidden>
              <div class="mystery-top">
                <div>
                  <strong>Mystery Material Challenge</strong>
                  <span style="font-size:0.82rem;color:#cbd5e1;margin-left:6px;">
                    Compare how the unknown block behaves in Oil, Freshwater &amp; Glycerin to deduce its density!
                  </span>
                </div>
                <span class="mystery-score" id="m3-mystery-score">Solved: 0 · Streak: 0</span>
              </div>
              <div class="mystery-controls">
                <select id="m3-mystery-select" aria-label="Guess mystery material">
                  <option value="">-- Select Material Guess --</option>
                  ${mysteryOpts}
                </select>
                <button type="button" class="btn btn-sm btn-primary" id="m3-mystery-guess">Check Guess</button>
                <button type="button" class="btn btn-sm btn-outline" id="m3-mystery-hint">Hint</button>
                <button type="button" class="btn btn-sm btn-ghost" id="m3-mystery-next">Next Block</button>
              </div>
              <div id="m3-mystery-feedback" class="mystery-feedback"></div>
            </div>

            <!-- Primary 3-Fluid Summary Strip -->
            <div class="summary-strip">
              <div class="metric-card">
                <div class="metric-label">Oil (850 kg/m³)</div>
                <div class="metric-value" id="m3-val-oil">Sinks</div>
                <div class="metric-sub" id="m3-sub-oil">F_b = 83.4 N</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Freshwater (1000)</div>
                <div class="metric-value" id="m3-val-water">92.0% Sub</div>
                <div class="metric-sub" id="m3-sub-water">F_b = 90.3 N</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Glycerin (1260)</div>
                <div class="metric-value" id="m3-val-glyc">73.0% Sub</div>
                <div class="metric-sub" id="m3-sub-glyc">F_b = 90.3 N</div>
              </div>
            </div>

            <details class="clean-drawer">
              <summary>Details &amp; Physics Explanation</summary>
              <div class="clean-drawer-body">
                <div class="telemetry-grid">
                  <div class="metric-card">
                    <div class="metric-label">Object Density (&rho;<sub>o</sub>)</div>
                    <div class="metric-value" id="m3-val-rho">920.0 kg/m³</div>
                    <div class="metric-sub" id="m3-sub-mv">9.2 kg / 10.0 L</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label">Dry Weight (W)</div>
                    <div class="metric-value" id="m3-val-w">90.25 N</div>
                    <div class="metric-sub">g = 9.81 m/s²</div>
                  </div>
                  <div class="metric-card">
                    <div class="metric-label">Density Window</div>
                    <div class="metric-value" id="m3-val-band">850 – 1000</div>
                    <div class="metric-sub">Bracketed by fluids</div>
                  </div>
                </div>
                <div class="interpretation-card state-floating">
                  <p id="m3-interp-text"></p>
                </div>
              </div>
            </details>
          </div>

          <aside class="panel" aria-label="Fluid Comparison Controls">
            <div class="control-section" id="m3-material-section">
              <h3 class="control-section-title">Test Object Material</h3>
              <div class="chip-grid" id="m3-material-chips">${materialChips}</div>
            </div>

            <div class="control-section" id="m3-sliders-section">
              <h3 class="control-section-title">Object Mass &amp; Volume</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m3-mass">Mass (m)</label>
                  <output id="m3-mass-out">9.2 kg</output>
                </div>
                <input type="range" id="m3-mass" min="0.5" max="45" step="0.1" value="9.2" />
              </div>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m3-volume">Volume (V)</label>
                  <output id="m3-volume-out">10.0 L</output>
                </div>
                <input type="range" id="m3-volume" min="1" max="25" step="0.5" value="10.0" />
              </div>
            </div>

            <div class="control-section">
              <button type="button" class="btn btn-primary" style="width:100%;" id="m3-btn-record">
                Record All 3 Fluids to Analytics
              </button>
            </div>

            <details class="clean-drawer">
              <summary>More Options &amp; Demo</summary>
              <div class="clean-drawer-body">
                <div class="drawer-block">
                  <div class="drawer-label">Quick Preset</div>
                  <div class="demo-strip">
                    <button type="button" class="btn-demo" id="m3-demo-bracket">Demo: Sinks in Oil, Floats in Water</button>
                  </div>
                </div>
                <div class="drawer-block">
                  <label class="toggle-label"><input type="checkbox" id="m3-toggle-sound" checked /> Sound FX</label>
                </div>
                <div class="drawer-block">
                  <button type="button" class="btn btn-ghost btn-sm" style="width:100%;" id="m3-btn-reset">Reset Defaults</button>
                </div>
              </div>
            </details>
          </aside>
        </div>
      `;
    }

    function bindEvents() {
      root.querySelectorAll("[data-view]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.view;
          if (next === state.viewMode) return;
          state.viewMode = next;
          if (next === "mystery" && !state.mystery.target) {
            startNewMystery();
          } else {
            syncUI();
            updateReadouts();
          }
        });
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

      root.querySelector("#m3-mass").addEventListener("input", (e) => {
        state.massKg = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m3-volume").addEventListener("input", (e) => {
        state.volumeLiters = parseFloat(e.target.value);
        state.materialId = "custom";
        syncUI();
        updateReadouts();
      });

      root.querySelector("#m3-toggle-sound").addEventListener("change", (e) => (state.soundEnabled = e.target.checked));

      root.querySelector("#m3-btn-snap").addEventListener("click", () => {
        Archimetrics.saveCanvasPNG(canvas, `archimetrics-lab3-${state.viewMode}.png`);
      });

      root.querySelector("#m3-demo-bracket").addEventListener("click", () => {
        state.viewMode = "compare";
        state.materialId = "ice";
        state.volumeLiters = 10.0;
        state.massKg = 9.2;
        syncUI();
        updateReadouts();
        Archimetrics.showToast("Ice (920 kg/m³) sinks in Oil (850), floats deep in Water (1000), and rides high in Glycerin (1260)!");
      });

      root.querySelector("#m3-btn-record").addEventListener("click", () => {
        const items = getThreeSnapshots();
        const mat = getActiveMaterial();
        const baseName =
          state.viewMode === "mystery"
            ? state.mystery.solved
              ? `Mystery Solved: ${mat.name}`
              : "Mystery Block"
            : mat
            ? mat.name
            : "Custom Block";

        items.forEach(({ fluid, snap }) => {
          Archimetrics.Store.addTrial({
            mode: "Lab 03: Density & Mystery",
            label: `${baseName} in ${fluid.name}`,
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
        });
        Archimetrics.showToast(`Logged ${baseName} across Oil, Freshwater, and Glycerin to Analytics.`);
      });

      root.querySelector("#m3-btn-reset").addEventListener("click", () => {
        state.materialId = "ice";
        state.massKg = 9.2;
        state.volumeLiters = 10.0;
        if (state.viewMode === "mystery") startNewMystery();
        else {
          syncUI();
          updateReadouts();
        }
      });

      root.querySelector("#m3-mystery-guess").addEventListener("click", () => {
        const guessId = root.querySelector("#m3-mystery-select").value;
        const fb = root.querySelector("#m3-mystery-feedback");
        if (!guessId) {
          fb.className = "mystery-feedback is-wrong";
          fb.textContent = "Choose a material from the dropdown first.";
          return;
        }
        const target = state.mystery.target;
        if (guessId === target.id) {
          if (!state.mystery.solved) {
            state.mystery.solved = true;
            state.mystery.score += 1;
            state.mystery.streak += 1;
          }
          fb.className = "mystery-feedback is-correct";
          fb.textContent = `Correct! ${target.name}: ρ = ${state.mystery.massKg.toFixed(2)} kg / ${(
            state.mystery.volumeLiters / 1000
          ).toFixed(4)} m³ = ${target.density} kg/m³.`;
          if (state.soundEnabled) Archimetrics.SoundFX.playChime(true);
          updateReadouts();
        } else {
          state.mystery.streak = 0;
          fb.className = "mystery-feedback is-wrong";
          fb.textContent = "Not quite — check which fluids it floats vs. sinks in, and use ρ = m / V!";
          if (state.soundEnabled) Archimetrics.SoundFX.playChime(false);
          updateReadouts();
        }
      });

      root.querySelector("#m3-mystery-hint").addEventListener("click", () => {
        const fb = root.querySelector("#m3-mystery-feedback");
        fb.className = "mystery-feedback";
        fb.textContent = `Hint: Dry mass m = ${state.mystery.massKg.toFixed(2)} kg and total volume V = ${state.mystery.volumeLiters.toFixed(
          1
        )} L (${(state.mystery.volumeLiters / 1000).toFixed(4)} m³). Compute ρ = m / V!`;
      });

      root.querySelector("#m3-mystery-next").addEventListener("click", () => {
        root.querySelector("#m3-mystery-select").value = "";
        const fb = root.querySelector("#m3-mystery-feedback");
        fb.className = "mystery-feedback";
        fb.textContent = "";
        startNewMystery();
      });
    }

    function syncUI() {
      const inMystery = state.viewMode === "mystery";
      root.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("is-active", b.dataset.view === state.viewMode));
      root.querySelectorAll("[data-material]").forEach((b) => b.classList.toggle("is-active", b.dataset.material === state.materialId));
      root.querySelector("#m3-mystery-box").hidden = !inMystery;
      root.querySelector("#m3-material-section").hidden = inMystery;
      root.querySelector("#m3-sliders-section").hidden = inMystery;

      root.querySelector("#m3-mass").value = state.massKg;
      root.querySelector("#m3-mass-out").textContent = `${state.massKg.toFixed(1)} kg`;
      root.querySelector("#m3-volume").value = state.volumeLiters;
      root.querySelector("#m3-volume-out").textContent = `${state.volumeLiters.toFixed(1)} L`;
    }

    function updateReadouts() {
      const [oil, water, glyc] = getThreeSnapshots();
      const hidden = state.viewMode === "mystery" && !state.mystery.solved;

      const fmtStatus = (s) => (s.status === "sinking" ? "Sinks (100%)" : `${s.submergedPercent.toFixed(1)}% Sub`);
      root.querySelector("#m3-val-oil").textContent = fmtStatus(oil.snap);
      root.querySelector("#m3-sub-oil").textContent = `F_b = ${oil.snap.buoyantForceN.toFixed(1)} N · V_d = ${oil.snap.displacedVolumeLiters.toFixed(1)} L`;

      root.querySelector("#m3-val-water").textContent = fmtStatus(water.snap);
      root.querySelector("#m3-sub-water").textContent = `F_b = ${water.snap.buoyantForceN.toFixed(1)} N · V_d = ${water.snap.displacedVolumeLiters.toFixed(1)} L`;

      root.querySelector("#m3-val-glyc").textContent = fmtStatus(glyc.snap);
      root.querySelector("#m3-sub-glyc").textContent = `F_b = ${glyc.snap.buoyantForceN.toFixed(1)} N · V_d = ${glyc.snap.displacedVolumeLiters.toFixed(1)} L`;

      const rho = water.snap.objectDensity;
      root.querySelector("#m3-val-rho").textContent = hidden ? "??? kg/m³" : `${rho.toFixed(1)} kg/m³`;
      root.querySelector("#m3-sub-mv").textContent = hidden
        ? `Mass: ${water.snap.massKg.toFixed(2)} kg (V hidden)`
        : `${water.snap.massKg.toFixed(1)} kg / ${water.snap.volumeLiters.toFixed(1)} L`;
      root.querySelector("#m3-val-w").textContent = `${water.snap.weightN.toFixed(2)} N`;

      let band = "< 850 kg/m³";
      if (rho > 1260) band = "> 1260 kg/m³";
      else if (rho > 1000) band = "1000 – 1260";
      else if (rho > 850) band = "850 – 1000";
      root.querySelector("#m3-val-band").textContent = band;

      const badge = root.querySelector("#m3-status-badge");
      badge.className = "state-badge state-badge--floating";
      badge.textContent = state.viewMode === "mystery" ? (state.mystery.solved ? "Solved!" : "Mystery Active") : `Band: ${band}`;

      if (state.viewMode === "mystery") {
        root.querySelector("#m3-mystery-score").textContent = `Solved: ${state.mystery.score} · Streak: ${state.mystery.streak}`;
      }

      root.querySelector("#m3-interp-text").textContent = hidden
        ? `Mystery Block weighs ${water.snap.weightN.toFixed(2)} N (m = ${water.snap.massKg.toFixed(
            2
          )} kg). Its floating/sinking pattern across Oil (850), Freshwater (1000), and Glycerin (1260) places its density in the ${band} kg/m³ range.`
        : `Because F_b = ρ_f · g · V_d, higher fluid density provides more upward lift per liter displaced. At ρ_o = ${rho.toFixed(
            1
          )} kg/m³, the block displaces ${oil.snap.displacedVolumeLiters.toFixed(2)} L in Oil, ${water.snap.displacedVolumeLiters.toFixed(
            2
          )} L in Freshwater, and ${glyc.snap.displacedVolumeLiters.toFixed(2)} L in Glycerin.`;
    }

    function step(dt) {
      state.wavePhase += dt * 2.6;
      const items = getThreeSnapshots();
      items.forEach((item, i) => {
        const target = item.snap.status === "sinking" ? 1.45 : item.snap.submergedFraction;
        state.animSub[i] += (target - state.animSub[i]) * Math.min(1, dt * 7);
      });
    }

    function drawScene() {
      const W = state.canvasW;
      const H = state.canvasH;
      const items = getThreeSnapshots();
      const hidden = state.viewMode === "mystery" && !state.mystery.solved;
      const mat = getActiveMaterial();

      // Dark studio backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#0b111e");
      bg.addColorStop(1, "#121c2e");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const benchY = H - 38;
      ctx.fillStyle = "#182234";
      ctx.fillRect(0, benchY, W, H - benchY);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.beginPath();
      ctx.moveTo(0, benchY);
      ctx.lineTo(W, benchY);
      ctx.stroke();

      const gap = Math.min(28, W * 0.04);
      const beakerW = Math.min(176, (W - gap * 4) / 3);
      const beakerH = 264;
      const totalW = beakerW * 3 + gap * 2;
      const startX = (W - totalW) / 2;
      const topY = benchY - beakerH;
      const baseWaterY = benchY - 164;
      const side = Math.min(beakerW * 0.48, 66);

      items.forEach(({ fluid, snap }, idx) => {
        const bx = startX + idx * (beakerW + gap);
        const cx = bx + beakerW / 2;
        const waterY = baseWaterY - snap.displacedVolumeLiters * 2.1;

        // Beaker title above
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = "#f1f5f9";
        ctx.font = "700 12px Segoe UI, system-ui, sans-serif";
        ctx.fillText(fluid.name, cx, topY - 22);
        ctx.fillStyle = fluid.strokeColor;
        ctx.font = "600 10.5px Cascadia Code, Consolas, monospace";
        ctx.fillText(`ρ = ${fluid.density} kg/m³`, cx, topY - 7);

        // Glass interior
        ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
        ctx.fillRect(bx, topY, beakerW, beakerH);

        // Block position from animSub (0..1 floating at surface, >1 sinking to bottom)
        const f = state.animSub[idx];
        let cy;
        if (f <= 1.02) {
          cy = waterY - side / 2 + Math.min(1, f) * side;
        } else {
          const t = Math.min(1, (f - 1) / 0.45);
          const surfaceFullY = waterY + side / 2;
          const floorY = benchY - side / 2 - 2;
          cy = surfaceFullY + (floorY - surfaceFullY) * t;
        }

        // Draw Block
        ctx.save();
        ctx.fillStyle = hidden ? "#475569" : mat ? mat.color : "#38bdf8";
        ctx.strokeStyle = hidden ? "#94a3b8" : mat ? mat.stroke : "#0284c7";
        ctx.lineWidth = 2.2;
        roundRect(ctx, cx - side / 2, cy - side / 2, side, side, 7);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (hidden) {
          ctx.fillStyle = "#f8fafc";
          ctx.font = "800 22px Segoe UI, system-ui, sans-serif";
          ctx.fillText("?", cx, cy - 3);
        } else {
          ctx.fillStyle = "rgba(11, 15, 23, 0.78)";
          roundRect(ctx, cx - side * 0.4, cy - 11, side * 0.8, 22, 5);
          ctx.fill();
          ctx.fillStyle = "#f8fafc";
          ctx.font = "700 10px Cascadia Code, Consolas, monospace";
          ctx.fillText(`${snap.massKg.toFixed(1)}kg`, cx, cy);
        }
        ctx.restore();

        // Translucent fluid body
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx + 2, benchY - 2);
        ctx.lineTo(bx + 2, waterY);
        for (let s = 0; s <= 16; s++) {
          const t = s / 16;
          const wx = bx + 2 + t * (beakerW - 4);
          const wy = waterY + Math.sin(t * Math.PI * 2 + state.wavePhase + idx) * 1.6;
          ctx.lineTo(wx, wy);
        }
        ctx.lineTo(bx + beakerW - 2, benchY - 2);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, waterY, 0, benchY);
        grad.addColorStop(0, fluid.surfaceColor);
        grad.addColorStop(1, fluid.deepColor);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = fluid.strokeColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx + 2, waterY);
        ctx.lineTo(bx + beakerW - 2, waterY);
        ctx.stroke();
        ctx.restore();

        // Beaker glass walls
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx, topY);
        ctx.lineTo(bx, benchY);
        ctx.lineTo(bx + beakerW, benchY);
        ctx.lineTo(bx + beakerW, topY);
        ctx.stroke();

        // Footer pill on bench
        ctx.fillStyle = snap.status === "sinking" ? "#f87171" : "#34d399";
        ctx.font = "700 10.5px Cascadia Code, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const footTxt = snap.status === "sinking" ? "SINKS · 100%" : `FLOATS · ${snap.submergedPercent.toFixed(0)}%`;
        ctx.fillText(footTxt, cx, benchY + 19);
      });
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
      canvas = root.querySelector("#m3-canvas");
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
      if (root) root.innerHTML = "";
    }

    return { id: "mode3", title: "Fluid Density & Mystery Lab", mount, unmount };
  }

  Archimetrics.Modes.mode3 = createLab3();
})(window);
