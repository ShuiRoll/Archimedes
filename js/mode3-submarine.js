/**
 * ============================================================================
 * Archimetrics — Mode 3: Submarine Buoyancy Simulator & Depth Hover Game
 * File: js/mode3-submarine.js
 * ============================================================================
 * Features:
 *   1. Ballast Tank Sandbox: Interactive cutaway submarine in a 0–100 m ocean
 *      cross-section. Adjust ballast water mass inside a fixed-volume hull to
 *      observe positive, neutral, and negative buoyancy, live force vectors
 *      (F_b, W, F_net), and water-density transitions (Seawater vs. Freshwater).
 *   2. Depth Hover Mission (Game Mode): Navigate the submarine into target
 *      underwater sonar depth zones and hold steady neutral buoyancy for 3.0s
 *      to scan research beacons, earning score & streaks across salinity layers.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  /** Lightweight Web Audio FX for sonar pings, ballast bubbles, and chimes */
  const SubAudio = (() => {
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

    function playSonarPing() {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(1120, now + 0.45);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.52);
    }

    function playValve(isFlooding) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const dur = 0.14;
      const bufferSize = Math.floor(ac.sampleRate * dur);
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
      }
      const noise = ac.createBufferSource();
      noise.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = isFlooding ? 360 : 920;
      filter.Q.value = 1.6;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.09, now);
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
      const notes = isSuccess ? [587.33, 739.99, 880.0] : [310, 240];
      notes.forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.1, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.26);
      });
    }

    return { playSonarPing, playValve, playChime };
  })();

  const OCEAN_PRESETS = {
    seawater: {
      id: "seawater",
      name: "Ocean Seawater",
      shortName: "Seawater",
      density: 1025,
      topColor: "#0284c7",
      midColor: "#0c4a6e",
      deepColor: "#082f49"
    },
    freshwater: {
      id: "freshwater",
      name: "Freshwater Lake",
      shortName: "Freshwater",
      density: 1000,
      topColor: "#38bdf8",
      midColor: "#0369a1",
      deepColor: "#0c4a6e"
    },
    brine: {
      id: "brine",
      name: "Dense Brine Layer",
      shortName: "Brine",
      density: 1150,
      topColor: "#14b8a6",
      midColor: "#115e59",
      deepColor: "#042f2e"
    },
    custom: {
      id: "custom",
      name: "Custom Ocean",
      shortName: "Custom",
      density: 1060,
      topColor: "#6366f1",
      midColor: "#312e81",
      deepColor: "#1e1b4b"
    }
  };

  function createMode3() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;
    let keydownHandler = null;

    const state = {
      subMode: "sandbox", // "sandbox" | "mission"
      dryMassKg: 18000,
      ballastMassKg: 4550,
      maxBallastKg: 10000,
      hullVolumeM3: 22,
      waterId: "seawater",
      customWaterDensity: 1060,

      showVectors: true,
      showCutaway: true,
      soundEnabled: true,

      // Physics / animation state (depth in meters: 0 = surface, 100 = seabed)
      canvasW: 680,
      canvasH: 460,
      depthM: 35,
      velMps: 0,
      propPhase: 0,
      wavePhase: 0,
      bubbles: [],
      marineDust: [],

      // Depth Hover Mission state
      mission: {
        level: 1,
        score: 0,
        streak: 0,
        targetMinM: 48,
        targetMaxM: 60,
        holdSeconds: 0,
        requiredHoldSec: 3.0,
        solved: false,
        title: "",
        brief: "",
        feedbackText: "",
        feedbackType: ""
      }
    };

    // Initialize ambient marine snow particles
    for (let i = 0; i < 28; i++) {
      state.marineDust.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 1.8,
        speed: 0.008 + Math.random() * 0.014
      });
    }

    function getActiveWater() {
      const base = OCEAN_PRESETS[state.waterId] || OCEAN_PRESETS.seawater;
      if (state.waterId === "custom") {
        return { ...base, density: state.customWaterDensity };
      }
      return base;
    }

    function getPhysicsSnapshot() {
      const water = getActiveWater();
      return P.calculateSubmarineBuoyancy({
        dryMassKg: state.dryMassKg,
        ballastMassKg: state.ballastMassKg,
        hullVolumeM3: state.hullVolumeM3,
        fluidDensity: water.density,
        gravity: 9.81
      });
    }

    function spawnBallastBubbles(count, upward) {
      const geom = getSceneGeometry();
      const subY = depthToY(state.depthM, geom);
      const subX = state.canvasW * 0.5;
      for (let i = 0; i < count; i++) {
        state.bubbles.push({
          x: subX + (Math.random() - 0.5) * 90,
          y: subY + (upward ? -6 : 12) + (Math.random() - 0.5) * 10,
          vy: -(34 + Math.random() * 48),
          r: 2 + Math.random() * 3.2,
          life: 1
        });
      }
    }

    function adjustBallast(deltaKg) {
      const next = Math.max(0, Math.min(state.maxBallastKg, Math.round(state.ballastMassKg + deltaKg)));
      if (next === state.ballastMassKg) return;
      state.ballastMassKg = next;
      spawnBallastBubbles(8, deltaKg < 0);
      if (state.soundEnabled) SubAudio.playValve(deltaKg > 0);
      syncControlsUI();
      updateReadouts();
    }

    function snapNeutralBuoyancy() {
      const res = getPhysicsSnapshot();
      const clamped = Math.max(0, Math.min(state.maxBallastKg, Math.round(res.neutralBallastKg)));
      state.ballastMassKg = clamped;
      state.velMps *= 0.25;
      spawnBallastBubbles(10, true);
      if (state.soundEnabled) SubAudio.playSonarPing();
      syncControlsUI();
      updateReadouts();
      Archimetrics.showToast(`Ballast set to ${clamped.toLocaleString()} kg for Neutral Buoyancy.`);
    }

    /* ------------------------------------------------------------------------
       Depth Hover Mission Generator
       ------------------------------------------------------------------------ */
    function startNewMission(advanceLevel) {
      if (advanceLevel) state.mission.level += 1;
      const lvl = state.mission.level;

      // Cycle water environments to teach salinity / density impact on ballast!
      const waterCycle = ["seawater", "freshwater", "seawater", "brine"];
      const waterId = waterCycle[(lvl - 1) % waterCycle.length];
      state.waterId = waterId;
      state.dryMassKg = 18000;
      state.hullVolumeM3 = 22;

      // Narrower band on higher levels (14m -> 10m)
      const bandWidth = Math.max(10, 15 - Math.floor((lvl - 1) / 2));
      const minCenter = 22;
      const maxCenter = 80;
      let center = minCenter + Math.floor(Math.random() * (maxCenter - minCenter));
      if (Math.abs(center - state.depthM) < 18) {
        center = state.depthM > 50 ? 28 : 70;
      }

      const m = state.mission;
      m.targetMinM = Math.max(12, Math.round(center - bandWidth / 2));
      m.targetMaxM = Math.min(92, Math.round(center + bandWidth / 2));
      m.holdSeconds = 0;
      m.solved = false;
      m.title = `Dive Mission #${lvl}`;
      const water = getActiveWater();
      m.brief = `Dive or rise into the ${m.targetMinM}–${m.targetMaxM} m sonar zone in ${water.name} (${water.density} kg/m³) and hold steady hover for ${m.requiredHoldSec.toFixed(0)} seconds!`;
      m.feedbackText = "";
      m.feedbackType = "";

      // Start slightly off-neutral so player must actively pilot ballast
      const res = getPhysicsSnapshot();
      state.ballastMassKg = Math.max(
        500,
        Math.min(state.maxBallastKg - 500, Math.round(res.neutralBallastKg + (center > state.depthM ? -1200 : 1200)))
      );

      if (state.soundEnabled) SubAudio.playSonarPing();
      syncControlsUI();
      updateReadouts();
    }

    function completeMission() {
      const m = state.mission;
      if (m.solved) return;
      m.solved = true;
      m.streak += 1;
      const pts = 120 + m.streak * 20;
      m.score += pts;
      m.feedbackType = "is-correct";
      const res = getPhysicsSnapshot();
      m.feedbackText =
        `Beacon Scanned! +${pts} pts! You balanced ballast at ${res.ballastMassKg.toLocaleString()} kg (neutral = ${Math.round(res.neutralBallastKg).toLocaleString()} kg) inside ${m.targetMinM}–${m.targetMaxM} m.`;

      if (state.soundEnabled) SubAudio.playChime(true);

      const water = getActiveWater();
      Archimetrics.Store.addTrial({
        mode: "Mode 3: Submarine",
        label: `${m.title} (${m.targetMinM}-${m.targetMaxM}m)`,
        fluidId: water.id === "brine" ? "seawater" : water.id,
        fluidName: water.shortName,
        fluidDensity: res.fluidDensity,
        objectDensity: res.avgDensity,
        massKg: res.totalMassKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes: `Mission Hover Cleared @ ${state.depthM.toFixed(1)}m · Ballast ${res.ballastMassKg} kg`
      });

      updateReadouts();
    }

    function recordCurrentTrial() {
      const res = getPhysicsSnapshot();
      const water = getActiveWater();
      Archimetrics.Store.addTrial({
        mode: "Mode 3: Submarine",
        label: `Submarine (${(res.ballastMassKg / 1000).toFixed(2)}t Ballast)`,
        fluidId: water.id === "brine" ? "seawater" : water.id,
        fluidName: water.shortName,
        fluidDensity: res.fluidDensity,
        objectDensity: res.avgDensity,
        massKg: res.totalMassKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes: `Depth ${state.depthM.toFixed(1)} m (Neutral @ ${Math.round(res.neutralBallastKg)} kg)`
      });
      Archimetrics.showToast("Recorded Submarine trial to Analytics.");
    }

    /* ------------------------------------------------------------------------
       Build DOM Structure
       ------------------------------------------------------------------------ */
    function renderMarkup() {
      const waterChips = Object.values(OCEAN_PRESETS)
        .map(
          (w) =>
            `<button type="button" class="chip" data-water="${w.id}">${w.shortName}${
              w.id !== "custom" ? ` (${w.density})` : ""
            }</button>`
        )
        .join("");

      root.innerHTML = `
        <div class="lab-layout">
          <!-- Left: Submarine Cross-Section Canvas & Telemetry -->
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">03 · Submarine Ballast &amp; Depth Lab</h2>
              <div class="submode-bar" role="tablist" aria-label="Mode 3 Experiments">
                <button type="button" class="submode-btn is-active" data-submode="sandbox">Ballast Tank Sandbox</button>
                <button type="button" class="submode-btn" data-submode="mission">Depth Hover Mission</button>
              </div>
            </div>

            <div class="canvas-stage">
              <canvas id="m3-canvas" class="sim-canvas" aria-label="Interactive Submarine Buoyancy Simulator"></canvas>
              <div class="canvas-hint">
                <span>Tip: Use Ballast slider, Flood/Blow buttons, or keys <code>W</code>/<code>S</code> (<code>Space</code> = Neutral).</span>
                <div class="toggle-group">
                  <label class="toggle-label"><input type="checkbox" id="m3-toggle-vectors" checked /> Force Vectors</label>
                  <label class="toggle-label"><input type="checkbox" id="m3-toggle-cutaway" checked /> Tank Cutaway</label>
                  <label class="toggle-label"><input type="checkbox" id="m3-toggle-sound" checked /> Sound FX</label>
                </div>
              </div>
            </div>

            <!-- Depth Hover Mission Banner -->
            <div id="m3-mission-box" class="mystery-box" hidden>
              <div class="mystery-top">
                <div>
                  <strong id="m3-ms-title">Dive Mission #1</strong>
                  <div id="m3-ms-brief" style="font-size:0.84rem;color:#78350f;margin-top:2px;"></div>
                </div>
                <span class="mystery-score" id="m3-ms-score">Score: 0 · Streak: 0</span>
              </div>
              <div class="mission-progress-wrap">
                <div class="mission-progress-bar" id="m3-ms-bar" style="width:0%;"></div>
              </div>
              <div class="mystery-controls">
                <button type="button" class="btn btn-sm btn-outline" id="m3-ms-hint">Ballast Formula Hint</button>
                <button type="button" class="btn btn-sm btn-secondary" id="m3-ms-next">Next Mission</button>
              </div>
              <div id="m3-ms-feedback" class="mystery-feedback"></div>
            </div>

            <!-- Live Telemetry Readout Grid -->
            <div class="telemetry-grid">
              <div class="metric-card">
                <div class="metric-label">Current Depth</div>
                <div class="metric-value" id="m3-val-depth">35.0 m</div>
                <div class="metric-sub" id="m3-sub-vel">Vertical vel: 0.0 m/s</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Avg Sub Density (&rho;<sub>sub</sub>)</div>
                <div class="metric-value" id="m3-val-rho">1025.0 kg/m³</div>
                <div class="metric-sub" id="m3-sub-water">Seawater: 1025 kg/m³</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Ballast Water Mass</div>
                <div class="metric-value" id="m3-val-ballast">4,550 kg</div>
                <div class="metric-sub" id="m3-sub-neutral">Neutral target: 4,550 kg</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Buoyant Force (F<sub>b</sub>)</div>
                <div class="metric-value" id="m3-val-fb">221.2 kN</div>
                <div class="metric-sub" id="m3-sub-vd">Fixed V<sub>hull</sub> = 22.0 m³</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Total Weight (W)</div>
                <div class="metric-value" id="m3-val-w">221.2 kN</div>
                <div class="metric-sub" id="m3-sub-totalm">Total mass: 22.55 t</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Net Vertical Force (F<sub>net</sub>)</div>
                <div class="metric-value" id="m3-val-fnet">0.0 kN</div>
                <div class="metric-sub" id="m3-sub-fnet">F_b − W (upward positive)</div>
              </div>
            </div>

            <!-- Dynamic Interpretation Card -->
            <div id="m3-interp-card" class="interpretation-card state-neutral">
              <div class="interpretation-header">
                <strong style="font-size:0.86rem;">Submarine Buoyancy Status</strong>
                <span id="m3-status-badge" class="state-badge state-badge--neutral">Neutral Buoyancy</span>
              </div>
              <p id="m3-interp-text"></p>
            </div>
          </div>

          <!-- Right: Ballast & Hull Controls -->
          <aside class="panel" aria-label="Submarine Controls">
            <div class="control-section">
              <h3 class="control-section-title">1. Ballast Tank Valves</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m3-ballast">Ballast Water Mass</label>
                  <output id="m3-ballast-out">4,550 kg</output>
                </div>
                <input type="range" id="m3-ballast" min="0" max="10000" step="50" value="4550" />
              </div>
              <div class="action-stack" style="margin-top:10px;">
                <button type="button" class="btn btn-primary btn-sm" id="m3-btn-blow">▲ Blow Air (−300 kg)</button>
                <button type="button" class="btn btn-outline btn-sm" id="m3-btn-flood">▼ Flood (+300 kg)</button>
                <button type="button" class="btn btn-secondary btn-full btn-sm" id="m3-btn-neutral">
                  Snap to Neutral Buoyancy
                </button>
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">2. Water Salinity / Density (&rho;<sub>f</sub>)</h3>
              <div class="chip-grid" id="m3-water-chips">${waterChips}</div>
              <div class="slider-field" id="m3-custom-water-wrap" style="margin-top:12px;" hidden>
                <div class="slider-row">
                  <label for="m3-custom-water">Custom Water Density</label>
                  <output id="m3-custom-water-out">1060 kg/m³</output>
                </div>
                <input type="range" id="m3-custom-water" min="850" max="1300" step="5" value="1060" />
              </div>
            </div>

            <div class="control-section" id="m3-hull-section">
              <h3 class="control-section-title">3. Fixed Hull Specifications</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m3-dry-mass">Dry Hull Mass (m<sub>dry</sub>)</label>
                  <output id="m3-dry-mass-out">18.0 t</output>
                </div>
                <input type="range" id="m3-dry-mass" min="12000" max="24000" step="500" value="18000" />
              </div>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m3-hull-vol">Outer Hull Volume (V<sub>hull</sub>)</label>
                  <output id="m3-hull-vol-out">22 m³</output>
                </div>
                <input type="range" id="m3-hull-vol" min="16" max="30" step="1" value="22" />
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">4. Lab Actions</h3>
              <div class="action-stack">
                <button type="button" class="btn btn-outline" id="m3-btn-surface">Emergency Surface</button>
                <button type="button" class="btn btn-outline" id="m3-btn-dive">Rapid Dive</button>
                <button type="button" class="btn btn-secondary btn-full" id="m3-btn-record">
                  Record Trial to Analytics
                </button>
                <button type="button" class="btn btn-ghost btn-full" id="m3-btn-reset">
                  Reset Submarine
                </button>
              </div>
            </div>
          </aside>
        </div>
      `;
    }

    /* ------------------------------------------------------------------------
       Event Wiring & UI Sync
       ------------------------------------------------------------------------ */
    function bindEvents() {
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.submode;
          if (next === state.subMode) return;
          state.subMode = next;
          if (next === "mission") {
            startNewMission(false);
          } else {
            syncControlsUI();
            updateReadouts();
          }
        });
      });

      const ballastSlider = root.querySelector("#m3-ballast");
      ballastSlider.addEventListener("input", () => {
        const next = parseFloat(ballastSlider.value);
        const flooding = next > state.ballastMassKg;
        state.ballastMassKg = next;
        if (Math.random() < 0.35) spawnBallastBubbles(3, !flooding);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m3-btn-blow").addEventListener("click", () => adjustBallast(-300));
      root.querySelector("#m3-btn-flood").addEventListener("click", () => adjustBallast(300));
      root.querySelector("#m3-btn-neutral").addEventListener("click", snapNeutralBuoyancy);

      root.querySelectorAll("[data-water]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (state.subMode === "mission") {
            Archimetrics.showToast("Water salinity is locked by the active Dive Mission!");
            return;
          }
          state.waterId = btn.dataset.water;
          syncControlsUI();
          updateReadouts();
        });
      });

      root.querySelector("#m3-custom-water").addEventListener("input", (e) => {
        state.customWaterDensity = parseFloat(e.target.value);
        root.querySelector("#m3-custom-water-out").textContent = `${state.customWaterDensity} kg/m³`;
        updateReadouts();
      });

      root.querySelector("#m3-dry-mass").addEventListener("input", (e) => {
        state.dryMassKg = parseFloat(e.target.value);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m3-hull-vol").addEventListener("input", (e) => {
        state.hullVolumeM3 = parseFloat(e.target.value);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m3-toggle-vectors").addEventListener("change", (e) => {
        state.showVectors = e.target.checked;
      });
      root.querySelector("#m3-toggle-cutaway").addEventListener("change", (e) => {
        state.showCutaway = e.target.checked;
      });
      root.querySelector("#m3-toggle-sound").addEventListener("change", (e) => {
        state.soundEnabled = e.target.checked;
      });

      root.querySelector("#m3-btn-surface").addEventListener("click", () => {
        state.ballastMassKg = 0;
        spawnBallastBubbles(18, true);
        if (state.soundEnabled) SubAudio.playValve(false);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m3-btn-dive").addEventListener("click", () => {
        state.ballastMassKg = state.maxBallastKg;
        spawnBallastBubbles(14, false);
        if (state.soundEnabled) SubAudio.playValve(true);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m3-btn-record").addEventListener("click", recordCurrentTrial);

      root.querySelector("#m3-btn-reset").addEventListener("click", () => {
        state.dryMassKg = 18000;
        state.hullVolumeM3 = 22;
        state.waterId = "seawater";
        state.ballastMassKg = 4550;
        state.depthM = 35;
        state.velMps = 0;
        if (state.subMode === "mission") {
          startNewMission(false);
        } else {
          syncControlsUI();
          updateReadouts();
        }
      });

      // Mission buttons
      root.querySelector("#m3-ms-hint").addEventListener("click", () => {
        const res = getPhysicsSnapshot();
        const m = state.mission;
        m.feedbackType = "";
        m.feedbackText =
          `Formula: Neutral ballast = (ρ_f × V_hull) − m_dry = (${res.fluidDensity} × ${state.hullVolumeM3}) − ${state.dryMassKg} = ${Math.round(res.neutralBallastKg).toLocaleString()} kg. ` +
          `Add slightly more ballast to dive, vent air to rise, then match ${Math.round(res.neutralBallastKg).toLocaleString()} kg inside the sonar zone!`;
        updateReadouts();
      });
      root.querySelector("#m3-ms-next").addEventListener("click", () => startNewMission(true));

      // Keyboard shortcuts while Mode 3 is mounted
      keydownHandler = (e) => {
        if (!root || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
        if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") {
          e.preventDefault();
          adjustBallast(-250);
        } else if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") {
          e.preventDefault();
          adjustBallast(250);
        } else if (e.key === " ") {
          e.preventDefault();
          snapNeutralBuoyancy();
        }
      };
      global.addEventListener("keydown", keydownHandler);
    }

    function syncControlsUI() {
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.submode === state.subMode);
      });
      root.querySelectorAll("[data-water]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.water === state.waterId);
      });

      root.querySelector("#m3-custom-water-wrap").hidden = state.waterId !== "custom";
      root.querySelector("#m3-custom-water").value = state.customWaterDensity;
      root.querySelector("#m3-custom-water-out").textContent = `${state.customWaterDensity} kg/m³`;

      root.querySelector("#m3-ballast").value = state.ballastMassKg;
      root.querySelector("#m3-ballast-out").textContent = `${Math.round(state.ballastMassKg).toLocaleString()} kg`;

      const locked = state.subMode === "mission";
      root.querySelector("#m3-hull-section").style.opacity = locked ? "0.55" : "1";
      root.querySelector("#m3-dry-mass").disabled = locked;
      root.querySelector("#m3-hull-vol").disabled = locked;
      root.querySelector("#m3-dry-mass").value = state.dryMassKg;
      root.querySelector("#m3-hull-vol").value = state.hullVolumeM3;
      root.querySelector("#m3-dry-mass-out").textContent = `${(state.dryMassKg / 1000).toFixed(1)} t`;
      root.querySelector("#m3-hull-vol-out").textContent = `${state.hullVolumeM3} m³`;

      root.querySelector("#m3-mission-box").hidden = state.subMode !== "mission";
    }

    function updateReadouts() {
      const res = getPhysicsSnapshot();
      const water = getActiveWater();

      root.querySelector("#m3-val-depth").textContent = `${state.depthM.toFixed(1)} m`;
      const dirLabel =
        Math.abs(state.velMps) < 0.08 ? "Hovering" : state.velMps > 0 ? "Diving ↓" : "Rising ↑";
      root.querySelector("#m3-sub-vel").textContent = `${dirLabel} (${Math.abs(state.velMps).toFixed(1)} m/s)`;

      root.querySelector("#m3-val-rho").textContent = `${res.avgDensity.toFixed(1)} kg/m³`;
      root.querySelector("#m3-sub-water").textContent = `${water.shortName}: ${water.density} kg/m³`;

      root.querySelector("#m3-val-ballast").textContent = `${Math.round(res.ballastMassKg).toLocaleString()} kg`;
      root.querySelector("#m3-sub-neutral").textContent = `Neutral target: ${Math.round(res.neutralBallastKg).toLocaleString()} kg`;

      root.querySelector("#m3-val-fb").textContent = `${(res.buoyantForceN / 1000).toFixed(1)} kN`;
      root.querySelector("#m3-sub-vd").textContent = `Fixed V_hull = ${state.hullVolumeM3.toFixed(0)} m³`;

      root.querySelector("#m3-val-w").textContent = `${(res.weightN / 1000).toFixed(1)} kN`;
      root.querySelector("#m3-sub-totalm").textContent = `Total mass: ${(res.totalMassKg / 1000).toFixed(2)} t`;

      const fnetKn = res.netForceN / 1000;
      root.querySelector("#m3-val-fnet").textContent = `${fnetKn >= 0 ? "+" : ""}${fnetKn.toFixed(1)} kN`;
      root.querySelector("#m3-sub-fnet").textContent =
        Math.abs(fnetKn) < 0.8 ? "Balanced (F_b ≈ W)" : fnetKn > 0 ? "Upward net force" : "Downward net force";

      // Mission HUD
      if (state.subMode === "mission") {
        const m = state.mission;
        root.querySelector("#m3-ms-title").textContent = m.title;
        root.querySelector("#m3-ms-brief").textContent = m.brief;
        root.querySelector("#m3-ms-score").textContent = `Score: ${m.score} · Streak: ${m.streak}`;
        const pct = Math.min(100, (m.holdSeconds / m.requiredHoldSec) * 100);
        root.querySelector("#m3-ms-bar").style.width = `${pct.toFixed(1)}%`;
        const fb = root.querySelector("#m3-ms-feedback");
        fb.className = `mystery-feedback ${m.feedbackType}`;
        fb.textContent = m.feedbackText;
      }

      // Interpretation card
      const card = root.querySelector("#m3-interp-card");
      const badge = root.querySelector("#m3-status-badge");
      const text = root.querySelector("#m3-interp-text");

      if (res.status === "neutral") {
        card.className = "interpretation-card state-neutral";
        badge.className = "state-badge state-badge--neutral";
        badge.textContent = "Neutral Buoyancy";
        text.textContent =
          `Neutral Buoyancy: Average submarine density (${res.avgDensity.toFixed(1)} kg/m³) matches ${water.shortName} (${water.density} kg/m³). ` +
          `Because F_b (${(res.buoyantForceN / 1000).toFixed(1)} kN) balances Weight W (${(res.weightN / 1000).toFixed(1)} kN), the submarine holds depth without sinking or surfacing.`;
      } else if (res.status === "floating") {
        card.className = "interpretation-card state-floating";
        badge.className = "state-badge state-badge--floating";
        badge.textContent = "Positive Buoyancy (Rising)";
        text.textContent =
          `Positive Buoyancy: Venting ballast lowered average density to ${res.avgDensity.toFixed(1)} kg/m³ (< ${water.density} kg/m³). ` +
          `Buoyant force exceeds weight by +${(res.netForceN / 1000).toFixed(1)} kN, driving the submarine upward toward the surface.`;
      } else {
        card.className = "interpretation-card state-sinking";
        badge.className = "state-badge state-badge--sinking";
        badge.textContent = "Negative Buoyancy (Diving)";
        text.textContent =
          `Negative Buoyancy: Flooding ballast raised average density to ${res.avgDensity.toFixed(1)} kg/m³ (> ${water.density} kg/m³). ` +
          `Weight exceeds the fixed-volume buoyant force by ${Math.abs(res.netForceN / 1000).toFixed(1)} kN, causing the submarine to dive.`;
      }
    }

    /* ------------------------------------------------------------------------
       Canvas Geometry, Physics Step & Rendering
       ------------------------------------------------------------------------ */
    function getSceneGeometry() {
      const H = state.canvasH;
      const surfaceY = 64;
      const seabedY = H - 32;
      return { surfaceY, seabedY, spanY: seabedY - surfaceY };
    }

    function depthToY(depthM, geom) {
      return geom.surfaceY + (depthM / 100) * geom.spanY;
    }

    function resizeCanvas() {
      if (!canvas) return;
      const dpr = global.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(340, Math.round(rect.height));
      state.canvasW = w;
      state.canvasH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function stepPhysics(dt) {
      const res = getPhysicsSnapshot();

      // Downward acceleration = -F_net / m (with realistic hydrodynamic drag)
      const accelMps2 = (-res.netForceN / Math.max(1000, res.totalMassKg)) * 6.5;
      const drag = state.velMps * 1.45;
      state.velMps += (accelMps2 - drag) * dt;
      state.velMps = Math.max(-24, Math.min(24, state.velMps));
      state.depthM += state.velMps * dt;

      // Clamp to surface (0m) and seabed (96m)
      if (state.depthM < 3) {
        state.depthM = 3;
        if (state.velMps < 0) state.velMps = 0;
      } else if (state.depthM > 95) {
        state.depthM = 95;
        if (state.velMps > 0) state.velMps = 0;
      }

      // Mission hover timer logic
      if (state.subMode === "mission" && !state.mission.solved) {
        const m = state.mission;
        const insideBand = state.depthM >= m.targetMinM && state.depthM <= m.targetMaxM;
        const steady = Math.abs(state.velMps) < 2.2;
        if (insideBand && steady) {
          m.holdSeconds = Math.min(m.requiredHoldSec, m.holdSeconds + dt);
          if (m.holdSeconds >= m.requiredHoldSec) {
            completeMission();
          }
        } else {
          m.holdSeconds = Math.max(0, m.holdSeconds - dt * 0.85);
        }
      }

      // Live readout sync for depth / velocity / mission progress
      if (root) {
        root.querySelector("#m3-val-depth").textContent = `${state.depthM.toFixed(1)} m`;
        const dirLabel =
          Math.abs(state.velMps) < 0.08 ? "Hovering" : state.velMps > 0 ? "Diving ↓" : "Rising ↑";
        root.querySelector("#m3-sub-vel").textContent = `${dirLabel} (${Math.abs(state.velMps).toFixed(1)} m/s)`;
        if (state.subMode === "mission") {
          const pct = Math.min(100, (state.mission.holdSeconds / state.mission.requiredHoldSec) * 100);
          root.querySelector("#m3-ms-bar").style.width = `${pct.toFixed(1)}%`;
        }
      }

      state.wavePhase += dt * 2.2;
      state.propPhase += dt * 9.0;

      // Marine dust drift
      state.marineDust.forEach((d) => {
        d.x -= d.speed * dt;
        if (d.x < 0) {
          d.x = 1;
          d.y = Math.random();
        }
      });

      // Bubbles
      for (let i = state.bubbles.length - 1; i >= 0; i--) {
        const b = state.bubbles[i];
        b.y += b.vy * dt;
        b.x += Math.sin(state.wavePhase * 3 + i) * 14 * dt;
        b.life -= dt * 0.5;
        if (b.life <= 0 || b.y < 64) state.bubbles.splice(i, 1);
      }
    }

    function drawArrow(x1, y1, x2, y2, color, label) {
      const head = 9;
      const angle = Math.atan2(y2 - y1, x2 - x1);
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
      ctx.lineTo(x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45));
      ctx.lineTo(x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45));
      ctx.closePath();
      ctx.fill();

      if (label) {
        ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
        const tw = ctx.measureText(label).width;
        const lx = x2 + 10;
        const ly = y2 + (y2 < y1 ? 4 : -2);
        ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
        ctx.fillRect(lx - 4, ly - 11, tw + 8, 16);
        ctx.fillStyle = color;
        ctx.fillText(label, lx, ly + 1);
      }
      ctx.restore();
    }

    function drawScene() {
      const W = state.canvasW;
      const H = state.canvasH;
      const geom = getSceneGeometry();
      const water = getActiveWater();
      const res = getPhysicsSnapshot();

      // Sky above surface
      const skyGrad = ctx.createLinearGradient(0, 0, 0, geom.surfaceY);
      skyGrad.addColorStop(0, "#0f172a");
      skyGrad.addColorStop(1, "#1e3a5f");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, geom.surfaceY);

      // Deep ocean gradient
      const seaGrad = ctx.createLinearGradient(0, geom.surfaceY, 0, H);
      seaGrad.addColorStop(0, water.topColor);
      seaGrad.addColorStop(0.45, water.midColor);
      seaGrad.addColorStop(1, water.deepColor);
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, geom.surfaceY, W, H - geom.surfaceY);

      // Animated surface wave line
      ctx.strokeStyle = "rgba(224, 242, 254, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const wy = geom.surfaceY + Math.sin(x * 0.03 + state.wavePhase) * 2.8;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();

      // Ambient marine particles
      ctx.fillStyle = "rgba(224, 242, 254, 0.22)";
      state.marineDust.forEach((d) => {
        ctx.beginPath();
        ctx.arc(d.x * W, geom.surfaceY + 12 + d.y * (geom.spanY - 24), d.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Depth scale ruler on left
      ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
      ctx.fillStyle = "rgba(226, 232, 240, 0.75)";
      ctx.font = "600 10px 'Cascadia Code', monospace";
      ctx.lineWidth = 1;
      for (let d = 0; d <= 100; d += 20) {
        const y = depthToY(d, geom);
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(24, y);
        ctx.stroke();
        ctx.fillText(`${d}m`, 28, y + 3);
      }

      // Target Sonar Hover Zone (in Mission mode)
      if (state.subMode === "mission") {
        const m = state.mission;
        const y1 = depthToY(m.targetMinM, geom);
        const y2 = depthToY(m.targetMaxM, geom);
        const inside = state.depthM >= m.targetMinM && state.depthM <= m.targetMaxM;

        ctx.fillStyle = m.solved
          ? "rgba(34, 197, 94, 0.28)"
          : inside
          ? "rgba(56, 189, 248, 0.26)"
          : "rgba(250, 204, 21, 0.16)";
        ctx.fillRect(58, y1, W - 76, y2 - y1);

        ctx.strokeStyle = m.solved ? "#4ade80" : inside ? "#38bdf8" : "#facc15";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.strokeRect(58, y1, W - 76, y2 - y1);
        ctx.setLineDash([]);

        // Sonar target label & progress
        ctx.fillStyle = m.solved ? "#bbf7d0" : "#fef08a";
        ctx.font = "700 11px 'Cascadia Code', monospace";
        const holdTxt = m.solved
          ? "✓ BEACON SCANNED"
          : `TARGET ZONE ${m.targetMinM}–${m.targetMaxM}m · HOLD ${m.holdSeconds.toFixed(1)}/${m.requiredHoldSec.toFixed(0)}s`;
        ctx.fillText(holdTxt, 68, y1 + 15);
      }

      // Seabed
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(0, geom.seabedY);
      for (let x = 0; x <= W; x += 40) {
        ctx.lineTo(x, geom.seabedY + Math.sin(x * 0.04) * 5);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      // Submarine coordinates
      const subX = W * 0.5;
      const subY = depthToY(state.depthM, geom);
      const tilt = Math.max(-0.22, Math.min(0.22, state.velMps * 0.016));

      ctx.save();
      ctx.translate(subX, subY);
      ctx.rotate(tilt);

      // Conning tower & periscope
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-18, -42, 38, 22, 6);
      ctx.fill();
      ctx.stroke();

      // Periscope
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, -42);
      ctx.lineTo(2, -54);
      ctx.lineTo(12, -54);
      ctx.stroke();

      // Tail fin & spinning propeller (left side)
      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.moveTo(-78, 0);
      ctx.lineTo(-96, -18);
      ctx.lineTo(-88, 0);
      ctx.lineTo(-96, 18);
      ctx.closePath();
      ctx.fill();

      const bladeH = 11 * Math.abs(Math.sin(state.propPhase));
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-98, -bladeH);
      ctx.lineTo(-98, bladeH);
      ctx.stroke();

      // Main Pressure Hull (capsule)
      const hullGrad = ctx.createLinearGradient(0, -24, 0, 24);
      hullGrad.addColorStop(0, "#facc15"); // Classic research submarine yellow
      hullGrad.addColorStop(0.55, "#eab308");
      hullGrad.addColorStop(1, "#a16207");
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-84, -24, 168, 48, 24);
      ctx.fill();
      ctx.stroke();

      // Front viewport dome
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(62, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Viewport highlight
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.arc(66, -4, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Internal Ballast Tank Cutaway Window
      if (state.showCutaway) {
        const tankX = -46;
        const tankY = -14;
        const tankW = 84;
        const tankH = 28;
        const fillFrac = Math.max(0, Math.min(1, state.ballastMassKg / state.maxBallastKg));

        // Air background inside tank
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(tankX, tankY, tankW, tankH);

        // Ballast water fill inside tank
        const waterH = tankH * fillFrac;
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(tankX, tankY + (tankH - waterH), tankW, waterH);

        // Tank frame
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(tankX, tankY, tankW, tankH);

        ctx.fillStyle = fillFrac > 0.55 ? "#ffffff" : "#0f172a";
        ctx.font = "700 10px 'Cascadia Code', monospace";
        ctx.textAlign = "center";
        ctx.fillText(`BALLAST ${Math.round(fillFrac * 100)}%`, tankX + tankW / 2, tankY + 18);
        ctx.textAlign = "left";
      }

      ctx.restore();

      // Rising bubbles
      state.bubbles.forEach((b) => {
        ctx.strokeStyle = "rgba(224, 242, 254, 0.8)";
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // Force Vectors
      if (state.showVectors) {
        const maxLen = 78;
        const refF = Math.max(res.buoyantForceN, res.weightN, 1);
        const fbLen = Math.max(24, (res.buoyantForceN / refF) * maxLen);
        const wLen = Math.max(24, (res.weightN / refF) * maxLen);

        drawArrow(subX - 10, subY - 12, subX - 10, subY - 12 - fbLen, "#34d399", `F_b = ${(res.buoyantForceN / 1000).toFixed(1)} kN`);
        drawArrow(subX + 10, subY + 12, subX + 10, subY + 12 + wLen, "#f87171", `W = ${(res.weightN / 1000).toFixed(1)} kN`);
      }

      // Top-right HUD badge
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(W - 280, 12, 266, 44);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(W - 280, 12, 266, 44);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`${water.name} (ρ = ${water.density} kg/m³)`, W - 270, 29);
      ctx.fillStyle = res.status === "neutral" ? "#fbbf24" : res.status === "floating" ? "#34d399" : "#f87171";
      ctx.font = "700 11px 'Cascadia Code', monospace";
      ctx.fillText(`Depth: ${state.depthM.toFixed(1)} m  |  ρ_sub: ${res.avgDensity.toFixed(0)} kg/m³`, W - 270, 47);
    }

    function loop(ts) {
      if (!lastTimestamp) lastTimestamp = ts;
      const dt = Math.min(0.05, (ts - lastTimestamp) / 1000);
      lastTimestamp = ts;
      stepPhysics(dt);
      drawScene();
      rafId = global.requestAnimationFrame(loop);
    }

    function mount(container) {
      root = container;
      renderMarkup();
      canvas = root.querySelector("#m3-canvas");
      ctx = canvas.getContext("2d");

      bindEvents();
      syncControlsUI();
      updateReadouts();
      resizeCanvas();

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(resizeCanvas);
        resizeObserver.observe(canvas);
      } else {
        global.addEventListener("resize", resizeCanvas);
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
      } else {
        global.removeEventListener("resize", resizeCanvas);
      }
      if (keydownHandler) {
        global.removeEventListener("keydown", keydownHandler);
        keydownHandler = null;
      }
      root = null;
      canvas = null;
      ctx = null;
    }

    return {
      id: "mode3",
      title: "Submarine Buoyancy",
      mount,
      unmount
    };
  }

  Archimetrics.Modes.mode3 = createMode3();
})(window);
