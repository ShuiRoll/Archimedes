/**
 * ============================================================================
 * Archimetrics — Mode 1: Floating & Sinking / Apparent Weight / Mystery Lab
 * File: js/mode1-floating.js
 * ============================================================================
 * Features:
 *   1. Free Drop Sandbox: 60 fps buoyancy dynamics, drag-and-drop block,
 *      water-level rise (ΔV), surface waves, splash/bubble particles, and
 *      live force vectors (Weight W, Buoyant Force F_b, Floor Normal N).
 *   2. Spring Scale & Eureka Overflow Beaker: adjustable immersion depth (0-100%)
 *      with animated overflow stream, live apparent weight (W_app = W - F_b),
 *      and catch-beaker digital scale proving F_b = W_displaced.
 *   3. Mystery Material Challenge (Game Mode): identify unknown blocks using
 *      Archimedes' Principle, with streak scoring and instant density breakdown.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  /** Lightweight Web Audio synthesizer (zero external audio files) */
  const SoundFX = (() => {
    let ctx = null;

    function getCtx() {
      if (!ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playSplash(intensity) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const dur = 0.22;
      const bufferSize = Math.floor(ac.sampleRate * dur);
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }

      const noise = ac.createBufferSource();
      noise.buffer = buffer;

      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(520 + intensity * 380, now);
      filter.Q.value = 1.4;

      const gain = ac.createGain();
      const vol = Math.min(0.24, 0.06 + intensity * 0.16);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      noise.start(now);
    }

    function playChime(isSuccess) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const notes = isSuccess ? [523.25, 659.25, 783.99] : [310, 240];
      notes.forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = isSuccess ? "triangle" : "sawtooth";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.09, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.25);
      });
    }

    return { playSplash, playChime };
  })();

  function createMode1() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;

    // Simulation state
    const state = {
      subMode: "free", // "free" | "scale" | "mystery"
      mysteryRig: "free", // In mystery mode, player can switch between "free" and "scale"
      materialId: "pine",
      fluidId: "freshwater",
      customFluidDensity: 1100,
      gravityId: "earth",
      massKg: 5.0,
      volumeLiters: 10.0,
      immersionFraction: 0.6,
      showVectors: true,
      showWaterDelta: true,
      soundEnabled: true,

      // Dynamic animation state
      canvasW: 680,
      canvasH: 460,
      objY: 85,
      objVy: 0,
      wasInWater: false,
      displayedDisplacedL: 0,
      beakerFillL: 0,
      wavePhase: 0,
      waveAmp: 1.5,
      isDragging: false,
      dragOffsetY: 0,
      particles: [],
      bubbles: [],

      // Mystery Challenge state
      mystery: {
        targetMaterial: null,
        massKg: 0,
        volumeLiters: 0,
        solved: false,
        score: 0,
        streak: 0,
        hintShown: false,
        feedbackText: "",
        feedbackType: ""
      }
    };

    function getActiveFluid() {
      const base = P.FLUIDS[state.fluidId] || P.FLUIDS.freshwater;
      if (state.fluidId === "custom") {
        return { ...base, density: state.customFluidDensity };
      }
      return base;
    }

    function getActiveGravity() {
      return (P.GRAVITY_PRESETS[state.gravityId] || P.GRAVITY_PRESETS.earth).g;
    }

    function getActiveMaterial() {
      if (state.subMode === "mystery" && state.mystery.targetMaterial) {
        return state.mystery.targetMaterial;
      }
      return P.MATERIALS.find((m) => m.id === state.materialId) || null;
    }

    function getActiveMassVolume() {
      if (state.subMode === "mystery" && state.mystery.targetMaterial) {
        return {
          massKg: state.mystery.massKg,
          volumeLiters: state.mystery.volumeLiters
        };
      }
      return { massKg: state.massKg, volumeLiters: state.volumeLiters };
    }

    function isScaleRigActive() {
      return state.subMode === "scale" || (state.subMode === "mystery" && state.mysteryRig === "scale");
    }

    function getPhysicsSnapshot() {
      const fluid = getActiveFluid();
      const { massKg, volumeLiters } = getActiveMassVolume();
      return P.calculateBuoyancy({
        massKg,
        volumeLiters,
        fluidDensity: fluid.density,
        gravity: getActiveGravity(),
        immersionFraction: isScaleRigActive() ? state.immersionFraction : null
      });
    }

    function getBlockSidePx(volumeLiters) {
      return Math.max(52, Math.min(104, 38 + Math.cbrt(volumeLiters) * 20));
    }

    function getSceneGeometry() {
      const W = state.canvasW;
      const H = state.canvasH;
      const scaleRig = isScaleRigActive();

      if (scaleRig) {
        const tankW = Math.min(250, Math.max(185, W * 0.36));
        const tankH = 260;
        const tankX = Math.max(46, W * 0.14);
        const tankBottom = H - 36;
        const tankTop = tankBottom - tankH;
        const spoutY = tankTop + 74;
        const beakerW = Math.min(124, Math.max(96, W * 0.18));
        const beakerH = 128;
        const beakerX = tankX + tankW + 58;
        const beakerBottom = tankBottom - 36;
        return {
          scaleRig: true,
          tankX,
          tankY: tankTop,
          tankW,
          tankH,
          tankBottom,
          baseWaterY: spoutY,
          pxPerLiter: 3.4,
          objX: tankX + tankW / 2,
          spoutY,
          beakerX,
          beakerW,
          beakerH,
          beakerBottom
        };
      }

      const tankW = Math.min(390, Math.max(250, W * 0.56));
      const tankH = 290;
      const tankX = (W - tankW) / 2;
      const tankBottom = H - 34;
      const tankTop = tankBottom - tankH;
      const baseWaterY = tankBottom - 168;
      return {
        scaleRig: false,
        tankX,
        tankY: tankTop,
        tankW,
        tankH,
        tankBottom,
        baseWaterY,
        pxPerLiter: 3.6,
        objX: tankX + tankW / 2
      };
    }

    function spawnSplash(x, y, intensity, fluidColor) {
      const count = Math.min(20, Math.max(8, Math.round(8 + intensity * 12)));
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = (65 + Math.random() * 145) * (0.6 + intensity * 0.6);
        state.particles.push({
          x: x + (Math.random() - 0.5) * 34,
          y: y - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 2.2 + Math.random() * 2.8,
          life: 1,
          color: fluidColor
        });
      }
      for (let i = 0; i < 6; i++) {
        state.bubbles.push({
          x: x + (Math.random() - 0.5) * 44,
          y: y + 10 + Math.random() * 28,
          vy: -(24 + Math.random() * 34),
          r: 2 + Math.random() * 3,
          life: 1
        });
      }
      state.waveAmp = Math.min(11, state.waveAmp + 3.5 + intensity * 5.5);
      if (state.soundEnabled) SoundFX.playSplash(intensity);
    }

    function dropObjectFromTop() {
      const geom = getSceneGeometry();
      const { volumeLiters } = getActiveMassVolume();
      const side = getBlockSidePx(volumeLiters);
      state.objY = Math.max(side / 2 + 16, geom.tankY - side * 0.35);
      state.objVy = 0;
      state.wasInWater = false;
      state.isDragging = false;
    }

    function startNewMystery() {
      const candidates = P.MATERIALS.filter(
        (m) => !state.mystery.targetMaterial || m.id !== state.mystery.targetMaterial.id
      );
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      const volumeLiters = Number((4 + Math.floor(Math.random() * 13)).toFixed(1)); // 4..16 L
      const massKg = Number((chosen.density * (volumeLiters / 1000)).toFixed(2));

      state.mystery.targetMaterial = chosen;
      state.mystery.volumeLiters = volumeLiters;
      state.mystery.massKg = massKg;
      state.mystery.solved = false;
      state.mystery.hintShown = false;
      state.mystery.feedbackText = "";
      state.mystery.feedbackType = "";
      state.immersionFraction = 1.0;

      dropObjectFromTop();
      syncControlsUI();
      updateReadouts();
    }

    /* ------------------------------------------------------------------------
       Build Mode 1 DOM Structure
       ------------------------------------------------------------------------ */
    function renderMarkup() {
      const materialChips = P.MATERIALS.map(
        (m) => `<button type="button" class="chip" data-material="${m.id}">${m.name}</button>`
      ).join("") + `<button type="button" class="chip" data-material="custom">Custom</button>`;

      const fluidChips = Object.values(P.FLUIDS)
        .map(
          (f) =>
            `<button type="button" class="chip" data-fluid="${f.id}">${f.name}${
              f.id !== "custom" ? ` (${f.density})` : ""
            }</button>`
        )
        .join("");

      const mysteryOptions = P.MATERIALS.map(
        (m) => `<option value="${m.id}">${m.name} (${m.density} kg/m³)</option>`
      ).join("");

      root.innerHTML = `
        <div class="lab-layout">
          <!-- Left: Interactive Simulation Tank & Telemetry -->
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">01 · Floating, Sinking &amp; Apparent Weight Lab</h2>
              <div class="submode-bar" role="tablist" aria-label="Mode 1 Experiments">
                <button type="button" class="submode-btn is-active" data-submode="free">Free Drop Tank</button>
                <button type="button" class="submode-btn" data-submode="scale">Spring Scale &amp; Beaker</button>
                <button type="button" class="submode-btn" data-submode="mystery">Mystery Material Game</button>
              </div>
            </div>

            <div class="canvas-stage">
              <canvas id="m1-canvas" class="sim-canvas" aria-label="Interactive Archimedes Principle Fluid Tank"></canvas>
              <div class="canvas-hint">
                <span id="m1-canvas-tip">Tip: Drag the block up or dunk it underwater directly on the canvas!</span>
                <div class="toggle-group">
                  <label class="toggle-label"><input type="checkbox" id="m1-toggle-vectors" checked /> Force Vectors</label>
                  <label class="toggle-label"><input type="checkbox" id="m1-toggle-delta" checked /> Water Rise &Delta;V</label>
                  <label class="toggle-label"><input type="checkbox" id="m1-toggle-sound" checked /> Sound FX</label>
                </div>
              </div>
            </div>

            <!-- Apparent Weight Verification Banner (shown in Spring Scale rig) -->
            <div id="m1-proof-banner" class="proof-banner" hidden>
              <div>
                <strong>Archimedes' Principle Live Proof:</strong>
                <span id="m1-proof-note">Loss in apparent weight equals weight of displaced fluid.</span>
              </div>
              <div class="proof-equation" id="m1-proof-eq">W - W_app = F_b = W_disp</div>
            </div>

            <!-- Mystery Material Challenge Panel (shown in Mystery sub-mode) -->
            <div id="m1-mystery-box" class="mystery-box" hidden>
              <div class="mystery-top">
                <div>
                  <strong>Mystery Material Challenge</strong>
                  <span style="font-size:0.83rem;color:#78350f;margin-left:6px;">
                    Measure mass &amp; displaced volume to identify the unknown block!
                  </span>
                </div>
                <span class="mystery-score" id="m1-mystery-score">Solved: 0 · Streak: 0</span>
              </div>

              <div class="mystery-controls">
                <button type="button" class="btn btn-sm btn-outline" id="m1-mystery-rig-btn">
                  Switch to Spring Scale &amp; Beaker
                </button>
                <select id="m1-mystery-select" aria-label="Guess mystery material">
                  <option value="">-- Select Material Guess --</option>
                  ${mysteryOptions}
                </select>
                <button type="button" class="btn btn-sm btn-primary" id="m1-mystery-guess">Check Guess</button>
                <button type="button" class="btn btn-sm btn-outline" id="m1-mystery-hint">Hint</button>
                <button type="button" class="btn btn-sm btn-secondary" id="m1-mystery-next">Next Block</button>
              </div>
              <div id="m1-mystery-feedback" class="mystery-feedback"></div>
            </div>

            <!-- Live Telemetry Cards -->
            <div class="telemetry-grid">
              <div class="metric-card">
                <div class="metric-label">Object Density (&rho;<sub>o</sub>)</div>
                <div class="metric-value" id="m1-val-rho-o">500.0 kg/m³</div>
                <div class="metric-sub" id="m1-sub-rho-ratio">0.50&times; fluid density</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Fluid Density (&rho;<sub>f</sub>)</div>
                <div class="metric-value" id="m1-val-rho-f">1000 kg/m³</div>
                <div class="metric-sub" id="m1-sub-fluid-name">Freshwater</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Displaced Fluid (V<sub>d</sub>)</div>
                <div class="metric-value" id="m1-val-vd">5.00 L</div>
                <div class="metric-sub" id="m1-sub-submerged">50.0% submerged</div>
              </div>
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
                <div class="metric-label" id="m1-lbl-extra">Net Force / Floor N</div>
                <div class="metric-value" id="m1-val-extra">0.00 N</div>
                <div class="metric-sub" id="m1-sub-extra">At equilibrium</div>
              </div>
            </div>

            <!-- Dynamic Interpretation Card -->
            <div id="m1-interp-card" class="interpretation-card state-floating">
              <div class="interpretation-header">
                <strong style="font-size:0.86rem;">Physics Interpretation</strong>
                <span id="m1-status-badge" class="state-badge state-badge--floating">Floating</span>
              </div>
              <p id="m1-interp-text"></p>
            </div>
          </div>

          <!-- Right: Experiment Controls -->
          <aside class="panel" aria-label="Simulation Controls">
            <div class="control-section" id="m1-material-section">
              <h3 class="control-section-title">1. Object Material Preset</h3>
              <div class="chip-grid" id="m1-material-chips">${materialChips}</div>
            </div>

            <div class="control-section" id="m1-object-sliders">
              <h3 class="control-section-title">2. Object Properties</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m1-mass">Object Mass (m)</label>
                  <output id="m1-mass-out">5.0 kg</output>
                </div>
                <input type="range" id="m1-mass" min="0.5" max="45" step="0.1" value="5.0" />
              </div>

              <div class="slider-field">
                <div class="slider-row">
                  <label for="m1-volume">Object Volume (V)</label>
                  <output id="m1-volume-out">10.0 L</output>
                </div>
                <input type="range" id="m1-volume" min="1" max="25" step="0.5" value="10.0" />
              </div>
            </div>

            <div class="control-section" id="m1-scale-slider-section" hidden>
              <h3 class="control-section-title">Spring Scale Hoist</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m1-immersion">Immersion Depth</label>
                  <output id="m1-immersion-out">60%</output>
                </div>
                <input type="range" id="m1-immersion" min="0" max="100" step="1" value="60" />
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">3. Fluid Environment</h3>
              <div class="chip-grid" id="m1-fluid-chips">${fluidChips}</div>

              <div class="slider-field" id="m1-custom-fluid-wrap" style="margin-top:12px;" hidden>
                <div class="slider-row">
                  <label for="m1-custom-fluid">Custom Fluid Density (&rho;<sub>f</sub>)</label>
                  <output id="m1-custom-fluid-out">1100 kg/m³</output>
                </div>
                <input type="range" id="m1-custom-fluid" min="500" max="2500" step="10" value="1100" />
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">4. Gravitational Field (g)</h3>
              <select id="m1-gravity" class="select-input" aria-label="Gravitational field">
                <option value="earth">Earth — 9.81 m/s² (Standard)</option>
                <option value="moon">Moon — 1.62 m/s²</option>
                <option value="mars">Mars — 3.72 m/s²</option>
              </select>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">5. Lab Actions</h3>
              <div class="action-stack">
                <button type="button" class="btn btn-primary" id="m1-btn-drop">Drop Object</button>
                <button type="button" class="btn btn-outline" id="m1-btn-neutral">Match Neutral</button>
                <button type="button" class="btn btn-secondary btn-full" id="m1-btn-record">
                  Record Trial to Analytics
                </button>
                <button type="button" class="btn btn-ghost btn-full" id="m1-btn-reset">
                  Reset Defaults
                </button>
              </div>
            </div>
          </aside>
        </div>
      `;
    }

    /* ------------------------------------------------------------------------
       DOM Event Wiring & UI Synchronization
       ------------------------------------------------------------------------ */
    function bindEvents() {
      // Sub-mode switcher
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.submode;
          if (next === state.subMode) return;
          state.subMode = next;
          if (next === "mystery" && !state.mystery.targetMaterial) {
            startNewMystery();
          } else {
            if (!isScaleRigActive()) dropObjectFromTop();
            syncControlsUI();
            updateReadouts();
          }
        });
      });

      // Material presets
      root.querySelectorAll("[data-material]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (state.subMode === "mystery") return;
          const id = btn.dataset.material;
          state.materialId = id;
          const mat = P.MATERIALS.find((m) => m.id === id);
          if (mat) {
            // Adjust mass to match material density at current volume (clamped to slider max)
            let targetMass = mat.density * (state.volumeLiters / 1000);
            if (targetMass > 45) {
              state.volumeLiters = Math.max(1, Number(((45 / mat.density) * 1000).toFixed(1)));
              targetMass = mat.density * (state.volumeLiters / 1000);
            }
            state.massKg = Math.max(0.5, Number(targetMass.toFixed(1)));
          }
          syncControlsUI();
          updateReadouts();
        });
      });

      // Fluid presets
      root.querySelectorAll("[data-fluid]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.fluidId = btn.dataset.fluid;
          syncControlsUI();
          updateReadouts();
        });
      });

      // Mass & Volume sliders
      const massInput = root.querySelector("#m1-mass");
      const volInput = root.querySelector("#m1-volume");
      massInput.addEventListener("input", () => {
        state.massKg = parseFloat(massInput.value);
        state.materialId = "custom";
        syncControlsUI();
        updateReadouts();
      });

      volInput.addEventListener("input", () => {
        state.volumeLiters = parseFloat(volInput.value);
        state.materialId = "custom";
        syncControlsUI();
        updateReadouts();
      });

      // Custom fluid density slider
      const customFluidInput = root.querySelector("#m1-custom-fluid");
      customFluidInput.addEventListener("input", () => {
        state.customFluidDensity = parseFloat(customFluidInput.value);
        root.querySelector("#m1-custom-fluid-out").textContent = `${state.customFluidDensity} kg/m³`;
        updateReadouts();
      });

      // Immersion slider (Spring Scale)
      const immersionInput = root.querySelector("#m1-immersion");
      immersionInput.addEventListener("input", () => {
        state.immersionFraction = parseFloat(immersionInput.value) / 100;
        root.querySelector("#m1-immersion-out").textContent = `${Math.round(state.immersionFraction * 100)}%`;
        updateReadouts();
      });

      // Gravity selector
      root.querySelector("#m1-gravity").addEventListener("change", (e) => {
        state.gravityId = e.target.value;
        updateReadouts();
      });

      // Visual & audio toggles
      root.querySelector("#m1-toggle-vectors").addEventListener("change", (e) => {
        state.showVectors = e.target.checked;
      });
      root.querySelector("#m1-toggle-delta").addEventListener("change", (e) => {
        state.showWaterDelta = e.target.checked;
      });
      root.querySelector("#m1-toggle-sound").addEventListener("change", (e) => {
        state.soundEnabled = e.target.checked;
      });

      // Action buttons
      root.querySelector("#m1-btn-drop").addEventListener("click", () => {
        if (isScaleRigActive()) {
          state.immersionFraction = state.immersionFraction > 0.5 ? 0 : 1;
          syncControlsUI();
          updateReadouts();
        } else {
          dropObjectFromTop();
        }
      });

      root.querySelector("#m1-btn-neutral").addEventListener("click", () => {
        if (state.subMode === "mystery") {
          Archimetrics.showToast("Disabled during Mystery Material Challenge!");
          return;
        }
        const fluid = getActiveFluid();
        const exactMass = (fluid.density * state.volumeLiters) / 1000;
        if (exactMass > 45) {
          state.volumeLiters = Math.max(1, Number(((40 / fluid.density) * 1000).toFixed(1)));
        }
        state.massKg = Number(((fluid.density * state.volumeLiters) / 1000).toFixed(1));
        state.materialId = "custom";
        // Place neutrally buoyant block gently mid-tank
        const geom = getSceneGeometry();
        state.objY = (geom.baseWaterY + geom.tankBottom) / 2;
        state.objVy = 0;
        state.wasInWater = true;
        syncControlsUI();
        updateReadouts();
        Archimetrics.showToast("Matched object density to fluid density (Neutral Buoyancy).");
      });

      root.querySelector("#m1-btn-record").addEventListener("click", recordCurrentTrial);

      root.querySelector("#m1-btn-reset").addEventListener("click", () => {
        state.materialId = "pine";
        state.fluidId = "freshwater";
        state.gravityId = "earth";
        state.massKg = 5.0;
        state.volumeLiters = 10.0;
        state.immersionFraction = 0.6;
        if (state.subMode === "mystery") {
          startNewMystery();
        } else {
          dropObjectFromTop();
          syncControlsUI();
          updateReadouts();
        }
      });

      // Mystery Challenge buttons
      root.querySelector("#m1-mystery-rig-btn").addEventListener("click", () => {
        state.mysteryRig = state.mysteryRig === "free" ? "scale" : "free";
        if (state.mysteryRig === "free") dropObjectFromTop();
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m1-mystery-guess").addEventListener("click", checkMysteryGuess);

      root.querySelector("#m1-mystery-hint").addEventListener("click", () => {
        state.mystery.hintShown = true;
        const m = state.mystery.massKg.toFixed(2);
        const v = state.mystery.volumeLiters.toFixed(1);
        const fb = root.querySelector("#m1-mystery-feedback");
        fb.className = "mystery-feedback";
        fb.textContent =
          `Hint: Use ρ = m / V. Dry mass is ${m} kg. Submerge 100% on the Spring Scale (or read displaced water when sunk) to find V = ${v} L (${(
            state.mystery.volumeLiters / 1000
          ).toFixed(4)} m³).`;
      });

      root.querySelector("#m1-mystery-next").addEventListener("click", () => {
        root.querySelector("#m1-mystery-select").value = "";
        const fb = root.querySelector("#m1-mystery-feedback");
        fb.className = "mystery-feedback";
        fb.textContent = "";
        startNewMystery();
      });

      // Canvas Pointer Dragging (both Free Drop & Spring Scale hoist)
      canvas.addEventListener("pointerdown", onPointerDown);
      global.addEventListener("pointermove", onPointerMove);
      global.addEventListener("pointerup", onPointerUp);
    }

    function checkMysteryGuess() {
      const select = root.querySelector("#m1-mystery-select");
      const guessId = select.value;
      const fb = root.querySelector("#m1-mystery-feedback");
      if (!guessId) {
        fb.className = "mystery-feedback is-wrong";
        fb.textContent = "Select a material from the dropdown first.";
        return;
      }

      const target = state.mystery.targetMaterial;
      if (guessId === target.id) {
        if (!state.mystery.solved) {
          state.mystery.solved = true;
          state.mystery.score += 1;
          state.mystery.streak += 1;
        }
        fb.className = "mystery-feedback is-correct";
        fb.textContent =
          `Correct! It is ${target.name} (ρ = ${state.mystery.massKg.toFixed(2)} kg / ${(
            state.mystery.volumeLiters / 1000
          ).toFixed(4)} m³ = ${target.density} kg/m³).`;
        if (state.soundEnabled) SoundFX.playChime(true);
        updateReadouts();
      } else {
        state.mystery.streak = 0;
        const guessed = P.MATERIALS.find((m) => m.id === guessId);
        fb.className = "mystery-feedback is-wrong";
        fb.textContent = `Not ${guessed ? guessed.name : "that material"} — try measuring its fully submerged displaced volume or testing a different fluid!`;
        if (state.soundEnabled) SoundFX.playChime(false);
        updateReadouts();
      }
    }

    function recordCurrentTrial() {
      const snap = getPhysicsSnapshot();
      const fluid = getActiveFluid();
      const mat = getActiveMaterial();

      let label = "Custom Block";
      if (state.subMode === "mystery") {
        label = state.mystery.solved
          ? `Mystery Solved: ${mat.name}`
          : "Mystery Block (Unsolved)";
      } else if (mat) {
        label = `${mat.name} (${snap.volumeLiters.toFixed(1)} L)`;
      } else {
        label = `Custom (${snap.massKg.toFixed(1)} kg, ${snap.volumeLiters.toFixed(1)} L)`;
      }

      const rigTag = isScaleRigActive()
        ? `Spring Scale @ ${snap.submergedPercent.toFixed(0)}% (W_app=${snap.apparentWeightN.toFixed(1)} N)`
        : `${snap.submergedPercent.toFixed(1)}% submerged`;

      Archimetrics.Store.addTrial({
        mode: "Mode 1: Floating & Sinking",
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
        notes: rigTag
      });

      Archimetrics.showToast(`Recorded trial: ${label} in ${fluid.name} (F_b = ${snap.buoyantForceN.toFixed(1)} N)`);
    }

    function syncControlsUI() {
      // Sub-mode buttons
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.submode === state.subMode);
      });

      const inMystery = state.subMode === "mystery";
      const scaleRig = isScaleRigActive();

      // Show/hide contextual panels
      root.querySelector("#m1-proof-banner").hidden = !scaleRig;
      root.querySelector("#m1-mystery-box").hidden = !inMystery;
      root.querySelector("#m1-scale-slider-section").hidden = !scaleRig;
      root.querySelector("#m1-material-section").hidden = inMystery;
      root.querySelector("#m1-object-sliders").hidden = inMystery;
      root.querySelector("#m1-custom-fluid-wrap").hidden = state.fluidId !== "custom";

      // Update Mystery rig toggle label
      const rigBtn = root.querySelector("#m1-mystery-rig-btn");
      rigBtn.textContent =
        state.mysteryRig === "free" ? "Switch to Spring Scale & Beaker" : "Switch to Free Drop Tank";

      // Drop button text
      root.querySelector("#m1-btn-drop").textContent = scaleRig
        ? state.immersionFraction > 0.5
          ? "Lift Out (0%)"
          : "Submerge (100%)"
        : "Drop Object";

      // Canvas tip
      root.querySelector("#m1-canvas-tip").textContent = scaleRig
        ? "Tip: Drag the block up/down (or use the Hoist slider) to observe W_app drop as fluid overflows!"
        : "Tip: Drag the block up to drop it, or dunk a floating block underwater and watch it bob back up!";

      // Active material chips
      root.querySelectorAll("[data-material]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.material === state.materialId);
      });

      // Active fluid chips
      root.querySelectorAll("[data-fluid]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.fluid === state.fluidId);
      });

      // Sliders & outputs
      const massInput = root.querySelector("#m1-mass");
      const volInput = root.querySelector("#m1-volume");
      const immInput = root.querySelector("#m1-immersion");

      massInput.value = state.massKg;
      root.querySelector("#m1-mass-out").textContent = `${state.massKg.toFixed(1)} kg`;

      volInput.value = state.volumeLiters;
      root.querySelector("#m1-volume-out").textContent = `${state.volumeLiters.toFixed(1)} L`;

      immInput.value = Math.round(state.immersionFraction * 100);
      root.querySelector("#m1-immersion-out").textContent = `${Math.round(state.immersionFraction * 100)}%`;

      root.querySelector("#m1-gravity").value = state.gravityId;
    }

    function updateReadouts() {
      const snap = getPhysicsSnapshot();
      const fluid = getActiveFluid();
      const inMysteryHidden = state.subMode === "mystery" && !state.mystery.solved;
      const scaleRig = isScaleRigActive();

      // Density readout (masked during active unsolved Mystery Challenge)
      root.querySelector("#m1-val-rho-o").textContent = inMysteryHidden
        ? "??? kg/m³"
        : `${snap.objectDensity.toFixed(1)} kg/m³`;
      root.querySelector("#m1-sub-rho-ratio").textContent = inMysteryHidden
        ? "Deduce using ρ = m / V"
        : `${(snap.objectDensity / snap.fluidDensity).toFixed(2)}× fluid density`;

      root.querySelector("#m1-val-rho-f").textContent = `${snap.fluidDensity.toFixed(0)} kg/m³`;
      root.querySelector("#m1-sub-fluid-name").textContent = fluid.name;

      root.querySelector("#m1-val-vd").textContent = `${snap.displacedVolumeLiters.toFixed(2)} L`;
      root.querySelector("#m1-sub-submerged").textContent = `${snap.submergedPercent.toFixed(1)}% submerged`;

      root.querySelector("#m1-val-fb").textContent = `${snap.buoyantForceN.toFixed(2)} N`;
      root.querySelector("#m1-sub-fb-max").textContent = inMysteryHidden
        ? `Displaced mass: ${snap.displacedMassKg.toFixed(2)} kg`
        : `Max F_b: ${snap.maxBuoyantForceN.toFixed(2)} N`;

      root.querySelector("#m1-val-w").textContent = `${snap.weightN.toFixed(2)} N`;
      root.querySelector("#m1-sub-mass").textContent = `Mass: ${snap.massKg.toFixed(2)} kg`;

      // 6th metric card adapts to Spring Scale vs Free Drop
      const lblExtra = root.querySelector("#m1-lbl-extra");
      const valExtra = root.querySelector("#m1-val-extra");
      const subExtra = root.querySelector("#m1-sub-extra");

      if (scaleRig) {
        lblExtra.textContent = "Apparent Weight (W_app)";
        valExtra.textContent = `${snap.apparentWeightN.toFixed(2)} N`;
        subExtra.textContent = snap.scaleStringSlack
          ? "String slack (floating)"
          : `W - F_b = ${(snap.weightN - snap.buoyantForceN).toFixed(2)} N`;

        const loss = snap.scaleStringSlack ? snap.weightN : snap.weightN - snap.apparentWeightN;
        root.querySelector("#m1-proof-eq").textContent = snap.scaleStringSlack
          ? `F_b (${snap.buoyantForceN.toFixed(2)} N) ≥ W (${snap.weightN.toFixed(2)} N) → Floats`
          : `${snap.weightN.toFixed(2)} − ${snap.apparentWeightN.toFixed(2)} = ${loss.toFixed(
              2
            )} N = W_disp (${snap.displacedFluidWeightN.toFixed(2)} N)`;
      } else if (snap.status === "sinking") {
        lblExtra.textContent = "Tank Floor Normal (N)";
        valExtra.textContent = `${snap.floorNormalForceN.toFixed(2)} N`;
        subExtra.textContent = `Sinking F_net: ${snap.netForceFullySubmergedN.toFixed(2)} N`;
      } else {
        lblExtra.textContent = "Net Force (Equilibrium)";
        valExtra.textContent = "0.00 N";
        subExtra.textContent =
          snap.status === "floating" ? "F_b balances Weight W" : "Suspended at any depth";
      }

      // Mystery score badge
      if (state.subMode === "mystery") {
        root.querySelector("#m1-mystery-score").textContent =
          `Solved: ${state.mystery.score} · Streak: ${state.mystery.streak}`;
      }

      // Interpretation banner
      const card = root.querySelector("#m1-interp-card");
      const badge = root.querySelector("#m1-status-badge");
      const text = root.querySelector("#m1-interp-text");

      card.className = `interpretation-card state-${snap.status}`;
      badge.className = `state-badge state-badge--${snap.status}`;
      badge.textContent =
        snap.status === "floating" ? "Floating" : snap.status === "neutral" ? "Neutral" : "Sinking";

      if (inMysteryHidden) {
        text.textContent =
          `Mystery Lab Active: Dry weight is ${snap.weightN.toFixed(2)} N (m = ${snap.massKg.toFixed(
            2
          )} kg) and displaced ${fluid.name} is ${snap.displacedVolumeLiters.toFixed(
            2
          )} L (F_b = ${snap.buoyantForceN.toFixed(2)} N). Use ρ = m / V to identify the hidden material!`;
      } else {
        text.textContent = P.interpretBuoyancy(snap, fluid.name, scaleRig ? "scale" : "free");
      }
    }

    /* ------------------------------------------------------------------------
       Canvas Pointer Interaction (Drag Block or Hoist)
       ------------------------------------------------------------------------ */
    function getPointerPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function onPointerDown(e) {
      const pos = getPointerPos(e);
      const geom = getSceneGeometry();
      const { volumeLiters } = getActiveMassVolume();
      const side = getBlockSidePx(volumeLiters);

      const hitX = Math.abs(pos.x - geom.objX) <= side * 0.72;
      const hitY = Math.abs(pos.y - state.objY) <= side * 0.72;
      if (hitX && hitY) {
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
      const { volumeLiters } = getActiveMassVolume();
      const side = getBlockSidePx(volumeLiters);

      if (geom.scaleRig) {
        // Dragging vertically controls immersionFraction smoothly [0..1]
        const topY = geom.baseWaterY - side * 0.65;
        const botY = geom.baseWaterY + side * 0.72;
        const clampedY = Math.max(topY, Math.min(botY, pos.y + state.dragOffsetY));
        const frac = (clampedY - (geom.baseWaterY - side / 2)) / side;
        state.immersionFraction = Math.max(0, Math.min(1, frac));
        syncControlsUI();
        updateReadouts();
      } else {
        const minY = side / 2 + 14;
        const maxY = geom.tankBottom - side / 2;
        state.objY = Math.max(minY, Math.min(maxY, pos.y + state.dragOffsetY));
        state.objVy = 0;
      }
    }

    function onPointerUp() {
      state.isDragging = false;
    }

    /* ------------------------------------------------------------------------
       60 FPS Physics Integration & Rendering Loop
       ------------------------------------------------------------------------ */
    function stepSimulation(dt) {
      const geom = getSceneGeometry();
      const fluid = getActiveFluid();
      const g = getActiveGravity();
      const { massKg, volumeLiters } = getActiveMassVolume();
      const side = getBlockSidePx(volumeLiters);

      state.wavePhase += dt * 3.1;
      state.waveAmp = Math.max(1.2, state.waveAmp * Math.pow(0.28, dt));

      if (geom.scaleRig) {
        // Position block directly from immersionFraction
        const snap = getPhysicsSnapshot();
        const targetY =
          state.immersionFraction <= 0
            ? geom.baseWaterY - side * 0.65
            : geom.baseWaterY - side / 2 + state.immersionFraction * side;
        state.objY += (targetY - state.objY) * Math.min(1, dt * 14);
        state.displayedDisplacedL +=
          (snap.displacedVolumeLiters - state.displayedDisplacedL) * Math.min(1, dt * 10);
        state.beakerFillL += (snap.displacedVolumeLiters - state.beakerFillL) * Math.min(1, dt * 7);
      } else {
        // Real-time Free Drop Hydrostatic Dynamics
        const currentWaterY = geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;
        const blockTop = state.objY - side / 2;
        const blockBottom = state.objY + side / 2;
        const liveSubmerged = Math.max(0, Math.min(1, (blockBottom - currentWaterY) / side));
        const targetDisplacedL = volumeLiters * liveSubmerged;

        // Smoothly update tank water level to prevent numeric chatter
        state.displayedDisplacedL +=
          (targetDisplacedL - state.displayedDisplacedL) * Math.min(1, dt * 12);

        if (!state.isDragging) {
          const volumeM3 = volumeLiters / 1000;
          const weightN = massKg * g;
          const fbLiveN = fluid.density * g * (volumeM3 * liveSubmerged);
          const accelMps2 = (weightN - fbLiveN) / massKg; // Downward positive

          const PX_PER_METER = 135;
          state.objVy += accelMps2 * PX_PER_METER * dt;

          // Hydrodynamic damping in fluid (gentle bobbing to clean equilibrium)
          if (liveSubmerged > 0) {
            const damping = 2.6 + liveSubmerged * 2.4;
            state.objVy *= Math.exp(-damping * dt);
            if (!state.wasInWater && state.objVy > 40) {
              const intensity = Math.min(1, state.objVy / 380);
              spawnSplash(geom.objX, currentWaterY, intensity, fluid.strokeColor);
            }
            state.wasInWater = true;
          } else {
            state.objVy *= Math.exp(-0.25 * dt);
            state.wasInWater = false;
          }

          state.objY += state.objVy * dt;

          // Tank floor & top bounds
          const floorY = geom.tankBottom - side / 2;
          if (state.objY > floorY) {
            state.objY = floorY;
            if (state.objVy > 35) {
              state.objVy = -state.objVy * 0.1;
            } else {
              state.objVy = 0;
            }
          }
          const ceilY = side / 2 + 12;
          if (state.objY < ceilY) {
            state.objY = ceilY;
            state.objVy = Math.max(0, state.objVy);
          }

          // Snap tiny residual oscillation once settled
          if (Math.abs(state.objVy) < 1.2 && Math.abs(accelMps2) < 0.08) {
            state.objVy = 0;
          }
        }
      }

      // Update splash droplets
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.vy += 460 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 1.9;
        if (p.life <= 0) state.particles.splice(i, 1);
      }

      // Update bubbles
      const waterY = geom.scaleRig
        ? geom.baseWaterY
        : geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;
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
      const { volumeLiters } = getActiveMassVolume();
      const side = getBlockSidePx(volumeLiters);

      // Laboratory backdrop gradient
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#f8fafc");
      bg.addColorStop(0.75, "#eef4fa");
      bg.addColorStop(1, "#dbe6f2");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle lab grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1;
      for (let x = 24; x < W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 24; y < H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Bench surface
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(0, geom.tankBottom, W, H - geom.tankBottom);
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(0, geom.tankBottom);
      ctx.lineTo(W, geom.tankBottom);
      ctx.stroke();

      const waterY = geom.scaleRig
        ? geom.baseWaterY
        : geom.baseWaterY - state.displayedDisplacedL * geom.pxPerLiter;

      // Tank interior background
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.fillRect(geom.tankX, geom.tankY, geom.tankW, geom.tankH);

      // Draw Spring Scale Rig gantry & hook behind block
      if (geom.scaleRig) {
        drawSpringScaleRig(geom, snap, side);
        drawOverflowBeaker(geom, fluid, snap);
      }

      // Draw Object Block
      drawBlock(geom.objX, state.objY, side, snap);

      // Draw Fluid Body (translucent overlay so submerged block is clearly visible)
      drawFluidBody(geom, waterY, fluid);

      // Draw Rising Bubbles & Splash Particles
      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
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

      // Tank Glass Walls & Graduated Ruler
      drawTankWallsAndRuler(geom, waterY);

      // Force Vectors Overlay
      if (state.showVectors) {
        drawForceVectors(geom, snap, side, waterY);
      }
    }

    function drawBlock(cx, cy, side, snap) {
      const x = cx - side / 2;
      const y = cy - side / 2;
      const inMysteryHidden = state.subMode === "mystery" && !state.mystery.solved;
      const mat = getActiveMaterial();

      const fill = inMysteryHidden ? "#475569" : mat ? mat.color : "#3b82f6";
      const stroke = inMysteryHidden ? "#0f172a" : mat ? mat.stroke : "#1d4ed8";

      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.18)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;

      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, x, y, side, side, 8);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.stroke();

      // Subtle material sheen / wood grain
      if (!inMysteryHidden && mat && mat.texture === "wood") {
        ctx.strokeStyle = "rgba(92, 58, 33, 0.25)";
        ctx.lineWidth = 1.5;
        for (let gy = y + 12; gy < y + side - 8; gy += 12) {
          ctx.beginPath();
          ctx.moveTo(x + 6, gy);
          ctx.lineTo(x + side - 6, gy + 2);
          ctx.stroke();
        }
      } else if (!inMysteryHidden && mat && mat.texture === "metal") {
        const grad = ctx.createLinearGradient(x, y, x + side, y + side);
        grad.addColorStop(0, "rgba(255,255,255,0.35)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.02)");
        grad.addColorStop(1, "rgba(15,23,42,0.18)");
        ctx.fillStyle = grad;
        roundRectPath(ctx, x, y, side, side, 8);
        ctx.fill();
      }

      // Label inside block
      ctx.fillStyle = inMysteryHidden ? "#f8fafc" : "#0f172a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (inMysteryHidden) {
        ctx.font = "800 26px Segoe UI, system-ui, sans-serif";
        ctx.fillText("?", cx, cy - 6);
        ctx.font = "700 11px Cascadia Code, Consolas, monospace";
        ctx.fillText(`${snap.massKg.toFixed(1)} kg`, cx, cy + 16);
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        roundRectPath(ctx, cx - side * 0.42, cy - 16, side * 0.84, 32, 6);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 11px Cascadia Code, Consolas, monospace";
        ctx.fillText(`${snap.massKg.toFixed(1)} kg`, cx, cy - 5);
        ctx.font = "600 10px Cascadia Code, Consolas, monospace";
        ctx.fillStyle = "#475569";
        ctx.fillText(`${snap.volumeLiters.toFixed(1)} L`, cx, cy + 8);
      }
      ctx.restore();
    }

    function drawFluidBody(geom, waterY, fluid) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(geom.tankX + 2, geom.tankBottom - 2);
      ctx.lineTo(geom.tankX + 2, waterY);

      const segments = 24;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const wx = geom.tankX + 2 + t * (geom.tankW - 4);
        const wy =
          waterY +
          Math.sin(t * Math.PI * 3 + state.wavePhase) * state.waveAmp * Math.sin(t * Math.PI);
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(geom.tankX + geom.tankW - 2, geom.tankBottom - 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, waterY, 0, geom.tankBottom);
      grad.addColorStop(0, fluid.surfaceColor);
      grad.addColorStop(1, fluid.deepColor);
      ctx.fillStyle = grad;
      ctx.fill();

      // Surface meniscus highlight
      ctx.strokeStyle = fluid.strokeColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const wx = geom.tankX + 2 + t * (geom.tankW - 4);
        const wy =
          waterY +
          Math.sin(t * Math.PI * 3 + state.wavePhase) * state.waveAmp * Math.sin(t * Math.PI);
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawTankWallsAndRuler(geom, waterY) {
      ctx.save();
      // Glass U-shaped walls
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(geom.tankX, geom.tankY);
      ctx.lineTo(geom.tankX, geom.tankBottom);
      ctx.lineTo(geom.tankX + geom.tankW, geom.tankBottom);
      if (geom.scaleRig) {
        // Leave opening for overflow spout on right wall
        ctx.lineTo(geom.tankX + geom.tankW, geom.spoutY + 10);
        ctx.moveTo(geom.tankX + geom.tankW, geom.spoutY - 4);
        ctx.lineTo(geom.tankX + geom.tankW, geom.tankY);
      } else {
        ctx.lineTo(geom.tankX + geom.tankW, geom.tankY);
      }
      ctx.stroke();

      // Graduated Liter Ruler on Left Wall
      ctx.font = "600 10px Cascadia Code, Consolas, monospace";
      ctx.fillStyle = "#475569";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      for (let deltaL = -20; deltaL <= 30; deltaL += 5) {
        const y = geom.baseWaterY - deltaL * geom.pxPerLiter;
        if (y < geom.tankY + 10 || y > geom.tankBottom - 8) continue;
        const isMajor = deltaL % 10 === 0;
        ctx.strokeStyle = isMajor ? "#475569" : "#94a3b8";
        ctx.lineWidth = isMajor ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(geom.tankX, y);
        ctx.lineTo(geom.tankX + (isMajor ? 14 : 8), y);
        ctx.stroke();

        if (isMajor) {
          const literMark = 100 + deltaL;
          ctx.fillText(`${literMark} L`, geom.tankX - 6, y);
        }
      }

      // Water-Level Delta Annotation (Free Drop mode)
      if (!geom.scaleRig && state.showWaterDelta) {
        // Baseline dashed line (100 L)
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(geom.tankX + 16, geom.baseWaterY);
        ctx.lineTo(geom.tankX + geom.tankW + 14, geom.baseWaterY);
        ctx.stroke();
        ctx.restore();

        const rightX = geom.tankX + geom.tankW + 14;
        if (state.displayedDisplacedL > 0.15) {
          ctx.strokeStyle = "#0284c7";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rightX, geom.baseWaterY);
          ctx.lineTo(rightX, waterY);
          ctx.moveTo(rightX - 5, waterY);
          ctx.lineTo(rightX + 5, waterY);
          ctx.moveTo(rightX - 5, geom.baseWaterY);
          ctx.lineTo(rightX + 5, geom.baseWaterY);
          ctx.stroke();

          const midY = (geom.baseWaterY + waterY) / 2;
          const label = `ΔV = +${state.displayedDisplacedL.toFixed(2)} L`;
          ctx.font = "700 11px Cascadia Code, Consolas, monospace";
          const tw = ctx.measureText(label).width + 14;
          const bx = rightX + 8;
          ctx.fillStyle = "#e0f2fe";
          ctx.strokeStyle = "#0284c7";
          ctx.lineWidth = 1.2;
          roundRectPath(ctx, bx, midY - 11, tw, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#0369a1";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(label, bx + 7, midY);
        }
      }
      ctx.restore();
    }

    function drawSpringScaleRig(geom, snap, side) {
      const cx = geom.objX;
      const topBarY = 22;
      const scaleTop = 34;
      const scaleW = 72;
      const scaleH = 74;

      ctx.save();
      // Overhead stand beam
      ctx.fillStyle = "#334155";
      ctx.fillRect(cx - 80, topBarY - 6, 160, 8);

      // Spring scale housing
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      roundRectPath(ctx, cx - scaleW / 2, scaleTop, scaleW, scaleH, 10);
      ctx.fill();
      ctx.stroke();

      // Digital scale face
      ctx.fillStyle = "#0f172a";
      roundRectPath(ctx, cx - scaleW / 2 + 6, scaleTop + 16, scaleW - 12, 28, 5);
      ctx.fill();

      ctx.fillStyle = "#38bdf8";
      ctx.font = "700 12px Cascadia Code, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${snap.apparentWeightN.toFixed(1)} N`, cx, scaleTop + 30);

      ctx.fillStyle = "#475569";
      ctx.font = "700 9px Segoe UI, system-ui, sans-serif";
      ctx.fillText("SPRING SCALE", cx, scaleTop + 9);
      ctx.fillText(snap.scaleStringSlack ? "SLACK" : "W_app", cx, scaleTop + 58);

      // Suspension string / spring to top of block
      const stringStart = scaleTop + scaleH;
      const blockTop = state.objY - side / 2;
      ctx.strokeStyle = snap.scaleStringSlack ? "#94a3b8" : "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (snap.scaleStringSlack && blockTop > stringStart + 10) {
        // Slack curved string visual
        ctx.moveTo(cx, stringStart);
        ctx.quadraticCurveTo(cx + 16, (stringStart + blockTop) / 2, cx, blockTop);
      } else {
        ctx.moveTo(cx, stringStart);
        ctx.lineTo(cx, blockTop);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawOverflowBeaker(geom, fluid, snap) {
      const spoutStartX = geom.tankX + geom.tankW;
      const spoutEndX = spoutStartX + 46;
      const spoutStartY = geom.spoutY;
      const spoutEndY = geom.spoutY + 14;

      ctx.save();
      // Spout chute
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(spoutStartX, spoutStartY + 10);
      ctx.lineTo(spoutEndX, spoutEndY + 8);
      ctx.stroke();

      // Collected displaced fluid inside catch beaker (and pouring stream while displacing)
      if (state.beakerFillL > 0.05) {
        const beakerLiquidH = Math.min(geom.beakerH - 12, (state.beakerFillL / 25) * (geom.beakerH - 14));
        const liquidTop = geom.beakerBottom - beakerLiquidH;

        if (snap.displacedVolumeLiters > state.beakerFillL + 0.03) {
          ctx.strokeStyle = fluid.deepColor;
          ctx.lineWidth = Math.max(2.5, Math.min(7, (snap.displacedVolumeLiters / 20) * 6 + 2));
          ctx.beginPath();
          ctx.moveTo(spoutStartX - 2, spoutStartY + 4);
          ctx.lineTo(spoutEndX - 2, spoutEndY + 4);
          ctx.quadraticCurveTo(spoutEndX + 18, spoutEndY + 10, geom.beakerX + 16, liquidTop);
          ctx.stroke();
        }

        // Collected displaced fluid inside catch beaker
        ctx.fillStyle = fluid.surfaceColor;
        ctx.fillRect(geom.beakerX + 3, liquidTop, geom.beakerW - 6, beakerLiquidH - 2);
      }

      // Catch beaker glass walls
      const beakerTop = geom.beakerBottom - geom.beakerH;
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(geom.beakerX, beakerTop);
      ctx.lineTo(geom.beakerX, geom.beakerBottom);
      ctx.lineTo(geom.beakerX + geom.beakerW, geom.beakerBottom);
      ctx.lineTo(geom.beakerX + geom.beakerW, beakerTop);
      ctx.stroke();

      // Digital bench scale under catch beaker
      ctx.fillStyle = "#1e293b";
      roundRectPath(ctx, geom.beakerX - 10, geom.beakerBottom, geom.beakerW + 20, 34, 6);
      ctx.fill();

      ctx.fillStyle = "#5eead4";
      ctx.font = "700 12px Cascadia Code, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `W_disp: ${snap.displacedFluidWeightN.toFixed(1)} N`,
        geom.beakerX + geom.beakerW / 2,
        geom.beakerBottom + 12
      );
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 10px Cascadia Code, Consolas, monospace";
      ctx.fillText(
        `${snap.displacedVolumeLiters.toFixed(2)} L (${snap.displacedMassKg.toFixed(2)} kg)`,
        geom.beakerX + geom.beakerW / 2,
        geom.beakerBottom + 25
      );

      ctx.fillStyle = "#334155";
      ctx.font = "700 10px Segoe UI, system-ui, sans-serif";
      ctx.fillText("OVERFLOW BEAKER", geom.beakerX + geom.beakerW / 2, beakerTop - 10);
      ctx.restore();
    }

    function drawForceVectors(geom, snap, side, waterY) {
      const cx = geom.objX;
      const cy = state.objY;

      // Compute live submerged buoyant force in Free Drop mode so arrow responds dynamically
      let fbVal = snap.buoyantForceN;
      if (!geom.scaleRig) {
        const liveSub = Math.max(0, Math.min(1, (cy + side / 2 - waterY) / side));
        fbVal = snap.fluidDensity * snap.gravity * (snap.volumeM3 * liveSub);
      }

      const maxForceRef = Math.max(snap.weightN, fbVal, 20);
      const scaleLen = (force) => Math.max(20, Math.min(96, (force / maxForceRef) * 86));

      // Downward Weight Arrow (Red)
      const wLen = scaleLen(snap.weightN);
      drawArrow(cx - 10, cy, cx - 10, cy + wLen, "#dc2626", `W = ${snap.weightN.toFixed(1)} N`, "left");

      // Upward Buoyant Force Arrow (Emerald)
      if (fbVal > 0.05) {
        const fbLen = scaleLen(fbVal);
        drawArrow(cx + 10, cy, cx + 10, cy - fbLen, "#059669", `Fb = ${fbVal.toFixed(1)} N`, "right");
      }

      // Normal force from floor if resting at bottom in Free Drop
      const restingOnFloor = !geom.scaleRig && cy + side / 2 >= geom.tankBottom - 2 && snap.floorNormalForceN > 0.05;
      if (restingOnFloor) {
        const nLen = Math.max(18, Math.min(68, (snap.floorNormalForceN / maxForceRef) * 76));
        drawArrow(
          cx - 26,
          geom.tankBottom - 2,
          cx - 26,
          geom.tankBottom - 2 - nLen,
          "#d97706",
          `N = ${snap.floorNormalForceN.toFixed(1)} N`,
          "left"
        );
      }
    }

    function drawArrow(x1, y1, x2, y2, color, label, side) {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = 9;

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
      ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();

      // Label pill
      ctx.font = "700 11px Cascadia Code, Consolas, monospace";
      const tw = ctx.measureText(label).width + 10;
      const lx = side === "left" ? x2 - tw - 8 : x2 + 8;
      const ly = y2 - 10;

      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, lx, ly, tw, 20, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx + 5, ly + 10);
      ctx.restore();
    }

    function roundRectPath(c, x, y, w, h, r) {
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
      state.canvasH = Math.max(360, Math.round(rect.height));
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

    /* ------------------------------------------------------------------------
       Public Lifecycle Contract: mount(container) & unmount()
       ------------------------------------------------------------------------ */
    function mount(container) {
      root = container;
      renderMarkup();
      canvas = root.querySelector("#m1-canvas");
      ctx = canvas.getContext("2d");

      resizeCanvas();
      bindEvents();
      syncControlsUI();
      updateReadouts();
      dropObjectFromTop();

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => resizeCanvas());
        resizeObserver.observe(canvas);
      }

      lastTimestamp = 0;
      rafId = global.requestAnimationFrame(loop);
    }

    function unmount() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      global.removeEventListener("pointermove", onPointerMove);
      global.removeEventListener("pointerup", onPointerUp);
      if (root) root.innerHTML = "";
    }

    return {
      id: "mode1",
      title: "Floating & Sinking Lab",
      mount,
      unmount
    };
  }

  Archimetrics.Modes.mode1 = createMode1();
})(window);
