/**
 * ============================================================================
 * Archimetrics — Mode 2: Ship & Cargo Loading Simulator & Harbor Master Game
 * File: js/mode2-ship.js
 * ============================================================================
 * Features:
 *   1. Cargo Loading Sandbox: Load/unload cargo crates onto a hollow-hull vessel,
 *      watch realistic heave/roll buoyancy dynamics, waterline draft vs. the
 *      85% Plimsoll safety line, and live force vectors (W vs. F_b).
 *   2. Sea-to-River Transit Lab: Compare the same cargo load in Seawater
 *      (1025 kg/m³) vs. Freshwater (1000 kg/m³) to demonstrate why ships ride
 *      deeper in rivers and require multiple Plimsoll marks.
 *   3. Harbor Master Challenge (Game Mode): Load vessels to meet target payload
 *      contracts without crossing the Plimsoll line or flooding the hull,
 *      earning score & streaks with animated voyage departures.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  /** Lightweight Web Audio FX for crane drops, splashes, ship horn, and chimes */
  const ShipAudio = (() => {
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

    function playCrateDrop(heavy) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(heavy ? 125 : 180, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    function playHorn(isSuccess) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const freqs = isSuccess ? [146.8, 220.0] : [130.8, 138.6];
      freqs.forEach((f) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "sawtooth";
        const filter = ac.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 460;
        osc.frequency.setValueAtTime(f, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.06);
        gain.gain.setValueAtTime(0.08, now + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.56);
      });
    }

    function playChime(isSuccess) {
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const notes = isSuccess ? [523.25, 659.25, 783.99] : [290, 220];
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

    return { playCrateDrop, playHorn, playChime };
  })();

  /** Cargo crate catalog */
  const CRATE_TYPES = [
    { id: "light", name: "Produce", massKg: 1500, label: "1.5t", color: "#22c55e", stroke: "#15803d" },
    { id: "std", name: "Standard", massKg: 3000, label: "3.0t", color: "#0284c7", stroke: "#0369a1" },
    { id: "heavy", name: "Machinery", massKg: 5000, label: "5.0t", color: "#f59e0b", stroke: "#b45309" },
    { id: "steel", name: "Steel Coil", massKg: 8000, label: "8.0t", color: "#ef4444", stroke: "#991b1b" }
  ];

  /** Water environments for Mode 2 */
  const WATER_PRESETS = {
    seawater: {
      id: "seawater",
      name: "Seawater (Ocean)",
      shortName: "Seawater",
      density: 1025,
      surfaceColor: "rgba(14, 165, 233, 0.76)",
      deepColor: "rgba(12, 74, 110, 0.94)",
      foamColor: "rgba(224, 242, 254, 0.72)"
    },
    brackish: {
      id: "brackish",
      name: "Brackish Estuary",
      shortName: "Brackish",
      density: 1012,
      surfaceColor: "rgba(20, 184, 166, 0.72)",
      deepColor: "rgba(17, 94, 89, 0.92)",
      foamColor: "rgba(204, 251, 241, 0.68)"
    },
    freshwater: {
      id: "freshwater",
      name: "Freshwater (River)",
      shortName: "Freshwater",
      density: 1000,
      surfaceColor: "rgba(56, 189, 248, 0.72)",
      deepColor: "rgba(3, 105, 161, 0.90)",
      foamColor: "rgba(240, 249, 255, 0.70)"
    },
    custom: {
      id: "custom",
      name: "Custom Water",
      shortName: "Custom",
      density: 1050,
      surfaceColor: "rgba(99, 102, 241, 0.70)",
      deepColor: "rgba(49, 46, 129, 0.92)",
      foamColor: "rgba(224, 231, 255, 0.65)"
    }
  };

  function createMode2() {
    const P = Archimetrics.Physics;

    let root = null;
    let canvas = null;
    let ctx = null;
    let rafId = null;
    let lastTimestamp = 0;
    let resizeObserver = null;

    const state = {
      subMode: "sandbox", // "sandbox" | "transit" | "challenge"
      hullMassKg: 12000,
      hullVolumeM3: 42,
      safeDraftLimit: 0.85,
      waterId: "seawater",
      customWaterDensity: 1050,
      crates: [
        { ...CRATE_TYPES[1], uid: 1, dropOffset: 0 },
        { ...CRATE_TYPES[1], uid: 2, dropOffset: 0 },
        { ...CRATE_TYPES[2], uid: 3, dropOffset: 0 }
      ],
      nextCrateUid: 4,

      showVectors: true,
      showPlimsoll: true,
      soundEnabled: true,

      // Animation state
      canvasW: 680,
      canvasH: 460,
      wavePhase: 0,
      waveAmp: 2.2,
      currentDraft: 0.52,
      draftVel: 0,
      rollAngle: 0,
      rollVel: 0,
      shipOffsetX: 0,
      sailing: false,
      particles: [],
      bubbles: [],
      crateRects: [], // hit-test boxes for clicking crates to unload

      // Challenge mode state
      challenge: {
        level: 1,
        score: 0,
        streak: 0,
        hullMassKg: 12000,
        hullVolumeM3: 40,
        waterId: "seawater",
        targetMinCargoKg: 18000,
        maxSafeCargoKg: 22850,
        riverTransit: false,
        title: "",
        brief: "",
        solved: false,
        hintShown: false,
        feedbackText: "",
        feedbackType: ""
      }
    };

    function getActiveWater() {
      const base = WATER_PRESETS[state.waterId] || WATER_PRESETS.seawater;
      if (state.waterId === "custom") {
        return { ...base, density: state.customWaterDensity };
      }
      return base;
    }

    function getTotalCargoKg() {
      return state.crates.reduce((sum, c) => sum + c.massKg, 0);
    }

    function getPhysicsSnapshot(overrideDensity) {
      const water = getActiveWater();
      const density = typeof overrideDensity === "number" ? overrideDensity : water.density;
      return P.calculateShipBuoyancy({
        hullMassKg: state.hullMassKg,
        cargoMassKg: getTotalCargoKg(),
        hullVolumeM3: state.hullVolumeM3,
        safeDraftLimit: state.safeDraftLimit,
        fluidDensity: density,
        gravity: 9.81
      });
    }

    function spawnSplash(x, y, intensity, color) {
      const count = Math.min(18, Math.max(6, Math.round(6 + intensity * 10)));
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = (45 + Math.random() * 110) * (0.6 + intensity * 0.6);
        state.particles.push({
          x: x + (Math.random() - 0.5) * 90,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 2 + Math.random() * 2.5,
          life: 1,
          color
        });
      }
      state.waveAmp = Math.min(8.5, state.waveAmp + 1.4 + intensity * 2.5);
    }

    function addCrate(typeId) {
      if (state.sailing) return;
      if (state.crates.length >= 16) {
        Archimetrics.showToast("Deck is full (max 16 containers). Click any crate to unload.");
        return;
      }
      const tpl = CRATE_TYPES.find((c) => c.id === typeId);
      if (!tpl) return;

      const idx = state.crates.length;
      state.crates.push({
        ...tpl,
        uid: state.nextCrateUid++,
        dropOffset: -64
      });

      // Physical impulse from dropping cargo onto deck
      const impulse = tpl.massKg / 9000;
      state.draftVel += 0.38 * impulse;
      const sideSign = idx % 2 === 0 ? -1 : 1;
      state.rollVel += sideSign * 0.14 * impulse;

      const water = getActiveWater();
      spawnSplash(state.canvasW * 0.5, state.canvasH * 0.58, impulse, water.foamColor);
      if (state.soundEnabled) ShipAudio.playCrateDrop(tpl.massKg >= 5000);

      syncControlsUI();
      updateReadouts();
    }

    function removeCrateByIndex(idx) {
      if (state.sailing) return;
      if (idx < 0 || idx >= state.crates.length) return;
      const removed = state.crates.splice(idx, 1)[0];
      const impulse = removed.massKg / 11000;
      state.draftVel -= 0.28 * impulse;
      state.rollVel += (Math.random() - 0.5) * 0.12;
      if (state.soundEnabled) ShipAudio.playCrateDrop(false);
      syncControlsUI();
      updateReadouts();
    }

    function clearCargo() {
      if (state.sailing) return;
      state.crates = [];
      state.draftVel -= 0.25;
      syncControlsUI();
      updateReadouts();
    }

    /* ------------------------------------------------------------------------
       Harbor Master Challenge Generator & Evaluation
       ------------------------------------------------------------------------ */
    function startNewChallenge(advanceLevel) {
      if (advanceLevel) state.challenge.level += 1;
      const lvl = state.challenge.level;

      const hullOptions = [
        { hullMassKg: 10000, hullVolumeM3: 36, name: "Coastal Feeder" },
        { hullMassKg: 12000, hullVolumeM3: 42, name: "Harbor Freighter" },
        { hullMassKg: 15000, hullVolumeM3: 52, name: "Bulk Carrier" },
        { hullMassKg: 18000, hullVolumeM3: 60, name: "Panamax Mini" }
      ];
      const ship = hullOptions[(lvl - 1) % hullOptions.length];

      // Alternate between Seawater, Freshwater, and River-to-Sea contracts
      const waterCycle = ["seawater", "freshwater", "brackish", "freshwater"];
      const waterId = waterCycle[(lvl - 1) % waterCycle.length];
      const water = WATER_PRESETS[waterId];
      const riverTransit = lvl >= 2 && lvl % 2 === 0;
      const limitingDensity = riverTransit ? 1000 : water.density;

      const maxSafeTotalKg = limitingDensity * ship.hullVolumeM3 * state.safeDraftLimit;
      const maxSafeCargoKg = Math.max(3000, maxSafeTotalKg - ship.hullMassKg);
      // Target between 74% and 88% of safe cargo capacity, rounded to nearest 1.5t
      const rawTarget = maxSafeCargoKg * (0.74 + Math.min(0.14, (lvl - 1) * 0.03));
      const targetMinCargoKg = Math.max(3000, Math.floor(rawTarget / 1500) * 1500);

      state.hullMassKg = ship.hullMassKg;
      state.hullVolumeM3 = ship.hullVolumeM3;
      state.waterId = riverTransit ? "seawater" : waterId;
      state.crates = [];
      state.sailing = false;
      state.shipOffsetX = 0;

      state.challenge.hullMassKg = ship.hullMassKg;
      state.challenge.hullVolumeM3 = ship.hullVolumeM3;
      state.challenge.waterId = waterId;
      state.challenge.riverTransit = riverTransit;
      state.challenge.targetMinCargoKg = targetMinCargoKg;
      state.challenge.maxSafeCargoKg = maxSafeCargoKg;
      state.challenge.solved = false;
      state.challenge.hintShown = false;
      state.challenge.feedbackText = "";
      state.challenge.feedbackType = "";
      state.challenge.title = `Contract #${lvl}: ${ship.name}`;
      state.challenge.brief = riverTransit
        ? `Load at least ${(targetMinCargoKg / 1000).toFixed(1)} t in Seawater, knowing the ship must ALSO stay below the 85% Plimsoll line when entering a Freshwater river (1000 kg/m³)!`
        : `Load at least ${(targetMinCargoKg / 1000).toFixed(1)} t of cargo in ${water.name} (${water.density} kg/m³) without exceeding the 85% Plimsoll safety line.`;

      syncControlsUI();
      updateReadouts();
    }

    function evaluateChallenge() {
      const ch = state.challenge;
      if (ch.solved || state.sailing) return;

      const cargoKg = getTotalCargoKg();
      const currentRes = getPhysicsSnapshot();
      const riverRes = ch.riverTransit ? getPhysicsSnapshot(1000) : currentRes;

      if (currentRes.flooded || riverRes.flooded) {
        ch.streak = 0;
        ch.feedbackType = "is-wrong";
        ch.feedbackText =
          `Hull flooded! Total mass (${(currentRes.totalMassKg / 1000).toFixed(1)} t) gives average density ${currentRes.avgDensity.toFixed(0)} kg/m³, exceeding water density. Unload cargo and retry.`;
        if (state.soundEnabled) ShipAudio.playHorn(false);
        updateReadouts();
        return;
      }

      if (currentRes.overSafeLimit) {
        ch.streak = 0;
        ch.feedbackType = "is-wrong";
        ch.feedbackText =
          `Overloaded! Draft is ${currentRes.draftPercent.toFixed(1)}%, exceeding the 85.0% Plimsoll line. Unload at least ${((currentRes.totalMassKg - currentRes.fluidDensity * state.hullVolumeM3 * 0.85) / 1000).toFixed(1)} t.`;
        if (state.soundEnabled) ShipAudio.playHorn(false);
        updateReadouts();
        return;
      }

      if (ch.riverTransit && riverRes.overSafeLimit) {
        // Switch water to freshwater visually so player sees it cross the Plimsoll line!
        state.waterId = "freshwater";
        ch.streak = 0;
        ch.feedbackType = "is-wrong";
        ch.feedbackText =
          `Failed River Transit! Safe in Seawater (${currentRes.draftPercent.toFixed(1)}% draft), but in Freshwater (1000 kg/m³) the draft sank to ${riverRes.draftPercent.toFixed(1)}% (> 85% Plimsoll limit)! Unload cargo and try again.`;
        if (state.soundEnabled) ShipAudio.playHorn(false);
        syncControlsUI();
        updateReadouts();
        return;
      }

      if (cargoKg < ch.targetMinCargoKg) {
        ch.feedbackType = "is-wrong";
        ch.feedbackText =
          `Under-loaded: You loaded ${(cargoKg / 1000).toFixed(1)} t, but the contract requires at least ${(ch.targetMinCargoKg / 1000).toFixed(1)} t. Add ${((ch.targetMinCargoKg - cargoKg) / 1000).toFixed(1)} t more!`;
        if (state.soundEnabled) ShipAudio.playChime(false);
        updateReadouts();
        return;
      }

      // Success!
      ch.solved = true;
      ch.streak += 1;
      const efficiencyPct = Math.min(100, Math.round((cargoKg / ch.maxSafeCargoKg) * 100));
      const pts = 100 + (efficiencyPct >= 90 ? 50 : 20) + ch.streak * 15;
      ch.score += pts;
      ch.feedbackType = "is-correct";
      ch.feedbackText =
        `Voyage Cleared! +${pts} pts (${efficiencyPct}% safe capacity utilized, draft ${riverRes.draftPercent.toFixed(1)}%). Ship departing harbor!`;

      state.sailing = true;
      if (state.soundEnabled) {
        ShipAudio.playHorn(true);
        ShipAudio.playChime(true);
      }

      const water = getActiveWater();
      Archimetrics.Store.addTrial({
        mode: "Mode 2: Ship & Cargo",
        label: `${ch.title} (${(cargoKg / 1000).toFixed(1)}t)`,
        fluidId: ch.riverTransit ? "freshwater" : water.id,
        fluidName: ch.riverTransit ? "Freshwater" : water.shortName,
        fluidDensity: riverRes.fluidDensity,
        objectDensity: riverRes.avgDensity,
        massKg: riverRes.totalMassKg,
        displacedLiters: riverRes.displacedVolumeLiters,
        buoyantForceN: riverRes.buoyantForceN,
        weightN: riverRes.weightN,
        status: riverRes.status,
        notes: `Harbor Master Cleared · Draft ${riverRes.draftPercent.toFixed(1)}%`
      });

      updateReadouts();
    }

    function recordCurrentTrial() {
      const res = getPhysicsSnapshot();
      const water = getActiveWater();
      const cargoTons = (getTotalCargoKg() / 1000).toFixed(1);
      const safetyNote = res.flooded
        ? "Flooded / Sunk"
        : res.overSafeLimit
        ? `Over Plimsoll (${res.draftPercent.toFixed(1)}%)`
        : `Plimsoll Safe (${res.draftPercent.toFixed(1)}%)`;

      Archimetrics.Store.addTrial({
        mode: "Mode 2: Ship & Cargo",
        label: `Cargo Vessel (${cargoTons}t Cargo)`,
        fluidId: water.id === "brackish" ? "seawater" : water.id,
        fluidName: water.shortName,
        fluidDensity: res.fluidDensity,
        objectDensity: res.avgDensity,
        massKg: res.totalMassKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes: safetyNote
      });

      Archimetrics.showToast(`Recorded Cargo Vessel (${cargoTons}t) to Analytics.`);
    }

    /* ------------------------------------------------------------------------
       Build DOM Structure
       ------------------------------------------------------------------------ */
    function renderMarkup() {
      const crateButtons = CRATE_TYPES.map(
        (c) => `
          <button type="button" class="crate-btn" data-add-crate="${c.id}">
            <span class="crate-swatch" style="background:${c.color};border-color:${c.stroke};"></span>
            <span>
              <strong>+${c.label}</strong>
              <small>${c.name}</small>
            </span>
          </button>
        `
      ).join("");

      const waterChips = Object.values(WATER_PRESETS)
        .map(
          (w) =>
            `<button type="button" class="chip" data-water="${w.id}">${w.shortName}${
              w.id !== "custom" ? ` (${w.density})` : ""
            }</button>`
        )
        .join("");

      root.innerHTML = `
        <div class="lab-layout">
          <!-- Left: Ship Canvas & Live Telemetry -->
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">02 · Ship &amp; Cargo Loading Simulator</h2>
              <div class="submode-bar" role="tablist" aria-label="Mode 2 Experiments">
                <button type="button" class="submode-btn is-active" data-submode="sandbox">Cargo Sandbox</button>
                <button type="button" class="submode-btn" data-submode="transit">Sea-to-River Lab</button>
                <button type="button" class="submode-btn" data-submode="challenge">Harbor Master Game</button>
              </div>
            </div>

            <div class="canvas-stage">
              <canvas id="m2-canvas" class="sim-canvas" aria-label="Interactive Cargo Ship Buoyancy Simulator"></canvas>
              <div class="canvas-hint">
                <span id="m2-canvas-tip">Tip: Add cargo containers on the right, or click any container on deck to unload it!</span>
                <div class="toggle-group">
                  <label class="toggle-label"><input type="checkbox" id="m2-toggle-vectors" checked /> Force Vectors</label>
                  <label class="toggle-label"><input type="checkbox" id="m2-toggle-plimsoll" checked /> Plimsoll Mark</label>
                  <label class="toggle-label"><input type="checkbox" id="m2-toggle-sound" checked /> Sound FX</label>
                </div>
              </div>
            </div>

            <!-- Sea-to-River Transit Comparison Banner -->
            <div id="m2-transit-banner" class="proof-banner" hidden>
              <div>
                <strong>Sea vs. River Draft Comparison:</strong>
                <span id="m2-transit-note">Lower water density requires more displaced volume to support the same weight.</span>
              </div>
              <div class="proof-equation" id="m2-transit-eq">Sea: 0% → River: 0%</div>
            </div>

            <!-- Harbor Master Game Banner -->
            <div id="m2-challenge-box" class="mystery-box" hidden>
              <div class="mystery-top">
                <div>
                  <strong id="m2-ch-title">Contract #1</strong>
                  <div id="m2-ch-brief" style="font-size:0.84rem;color:#78350f;margin-top:2px;"></div>
                </div>
                <span class="mystery-score" id="m2-ch-score">Score: 0 · Streak: 0</span>
              </div>
              <div class="mystery-controls">
                <button type="button" class="btn btn-sm btn-primary" id="m2-ch-launch">Launch Voyage</button>
                <button type="button" class="btn btn-sm btn-outline" id="m2-ch-hint">Physics Hint</button>
                <button type="button" class="btn btn-sm btn-secondary" id="m2-ch-next">Next Contract</button>
              </div>
              <div id="m2-ch-feedback" class="mystery-feedback"></div>
            </div>

            <!-- Live Telemetry Readout Grid -->
            <div class="telemetry-grid">
              <div class="metric-card">
                <div class="metric-label">Hull Draft (Submerged)</div>
                <div class="metric-value" id="m2-val-draft">52.0%</div>
                <div class="metric-sub" id="m2-sub-plimsoll">Plimsoll limit: 85.0%</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Total Mass (Hull + Cargo)</div>
                <div class="metric-value" id="m2-val-mass">23.0 t</div>
                <div class="metric-sub" id="m2-sub-cargo">Cargo: 11.0 t (3 crates)</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Avg Hull Density (&rho;<sub>avg</sub>)</div>
                <div class="metric-value" id="m2-val-rho">547.6 kg/m³</div>
                <div class="metric-sub" id="m2-sub-water">Water: 1025 kg/m³</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Displaced Volume (V<sub>d</sub>)</div>
                <div class="metric-value" id="m2-val-vd">22.44 m³</div>
                <div class="metric-sub" id="m2-sub-hullv">Hull vol: 42.0 m³</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Buoyant Force (F<sub>b</sub>)</div>
                <div class="metric-value" id="m2-val-fb">225.6 kN</div>
                <div class="metric-sub" id="m2-sub-w">Weight W: 225.6 kN</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Safe Cargo Margin</div>
                <div class="metric-value" id="m2-val-margin">13.6 t</div>
                <div class="metric-sub" id="m2-sub-margin">Before 85% Plimsoll line</div>
              </div>
            </div>

            <!-- Dynamic Interpretation Card -->
            <div id="m2-interp-card" class="interpretation-card state-floating">
              <div class="interpretation-header">
                <strong style="font-size:0.86rem;">Naval Architecture &amp; Buoyancy Status</strong>
                <span id="m2-status-badge" class="state-badge state-badge--floating">Plimsoll Safe</span>
              </div>
              <p id="m2-interp-text"></p>
            </div>
          </div>

          <!-- Right: Cargo & Vessel Controls -->
          <aside class="panel" aria-label="Ship Controls">
            <div class="control-section">
              <h3 class="control-section-title">1. Load Cargo Containers</h3>
              <div class="crate-grid">${crateButtons}</div>
              <div class="action-stack" style="margin-top:10px;">
                <button type="button" class="btn btn-outline btn-sm" id="m2-btn-unload-last">Unload Last</button>
                <button type="button" class="btn btn-danger-outline btn-sm" id="m2-btn-clear-cargo">Clear Deck</button>
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">2. Water Environment (&rho;<sub>f</sub>)</h3>
              <div class="chip-grid" id="m2-water-chips">${waterChips}</div>
              <div class="slider-field" id="m2-custom-water-wrap" style="margin-top:12px;" hidden>
                <div class="slider-row">
                  <label for="m2-custom-water">Custom Water Density</label>
                  <output id="m2-custom-water-out">1050 kg/m³</output>
                </div>
                <input type="range" id="m2-custom-water" min="800" max="1300" step="5" value="1050" />
              </div>
            </div>

            <div class="control-section" id="m2-hull-controls">
              <h3 class="control-section-title">3. Vessel Hull Specifications</h3>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m2-hull-mass">Empty Hull Mass</label>
                  <output id="m2-hull-mass-out">12.0 t</output>
                </div>
                <input type="range" id="m2-hull-mass" min="6000" max="24000" step="1000" value="12000" />
              </div>
              <div class="slider-field">
                <div class="slider-row">
                  <label for="m2-hull-vol">Hull Volume (V<sub>hull</sub>)</label>
                  <output id="m2-hull-vol-out">42 m³</output>
                </div>
                <input type="range" id="m2-hull-vol" min="25" max="75" step="1" value="42" />
              </div>
            </div>

            <div class="control-section">
              <h3 class="control-section-title">4. Lab Actions</h3>
              <div class="action-stack">
                <button type="button" class="btn btn-primary" id="m2-btn-max-safe">Fill to Plimsoll</button>
                <button type="button" class="btn btn-outline" id="m2-btn-toggle-sea">Sea ↔ River</button>
                <button type="button" class="btn btn-secondary btn-full" id="m2-btn-record">
                  Record Trial to Analytics
                </button>
                <button type="button" class="btn btn-ghost btn-full" id="m2-btn-reset">
                  Reset Vessel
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
      // Sub-mode switcher
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.submode;
          if (next === state.subMode) return;
          state.subMode = next;
          state.sailing = false;
          state.shipOffsetX = 0;

          if (next === "challenge") {
            startNewChallenge(false);
          } else {
            if (next === "transit" && state.waterId === "custom") {
              state.waterId = "seawater";
            }
            syncControlsUI();
            updateReadouts();
          }
        });
      });

      // Add crate buttons
      root.querySelectorAll("[data-add-crate]").forEach((btn) => {
        btn.addEventListener("click", () => addCrate(btn.dataset.addCrate));
      });

      root.querySelector("#m2-btn-unload-last").addEventListener("click", () => {
        removeCrateByIndex(state.crates.length - 1);
      });
      root.querySelector("#m2-btn-clear-cargo").addEventListener("click", clearCargo);

      // Water presets
      root.querySelectorAll("[data-water]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (state.subMode === "challenge" && !state.challenge.riverTransit) {
            Archimetrics.showToast("Water density is fixed by the current Harbor Master contract!");
            return;
          }
          state.waterId = btn.dataset.water;
          state.waveAmp = Math.min(7, state.waveAmp + 1.8);
          syncControlsUI();
          updateReadouts();
        });
      });

      root.querySelector("#m2-custom-water").addEventListener("input", (e) => {
        state.customWaterDensity = parseFloat(e.target.value);
        root.querySelector("#m2-custom-water-out").textContent = `${state.customWaterDensity} kg/m³`;
        updateReadouts();
      });

      // Hull sliders
      root.querySelector("#m2-hull-mass").addEventListener("input", (e) => {
        state.hullMassKg = parseFloat(e.target.value);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m2-hull-vol").addEventListener("input", (e) => {
        state.hullVolumeM3 = parseFloat(e.target.value);
        syncControlsUI();
        updateReadouts();
      });

      // Toggles
      root.querySelector("#m2-toggle-vectors").addEventListener("change", (e) => {
        state.showVectors = e.target.checked;
      });
      root.querySelector("#m2-toggle-plimsoll").addEventListener("change", (e) => {
        state.showPlimsoll = e.target.checked;
      });
      root.querySelector("#m2-toggle-sound").addEventListener("change", (e) => {
        state.soundEnabled = e.target.checked;
      });

      // Quick actions
      root.querySelector("#m2-btn-max-safe").addEventListener("click", () => {
        if (state.subMode === "challenge") {
          Archimetrics.showToast("Load crates manually during Harbor Master contracts!");
          return;
        }
        state.crates = [];
        const res = getPhysicsSnapshot();
        let remaining = res.remainingSafeCargoKg;
        const sorted = [...CRATE_TYPES].sort((a, b) => b.massKg - a.massKg);
        for (const ct of sorted) {
          while (remaining >= ct.massKg && state.crates.length < 16) {
            state.crates.push({ ...ct, uid: state.nextCrateUid++, dropOffset: -20 });
            remaining -= ct.massKg;
          }
        }
        state.draftVel += 0.3;
        if (state.soundEnabled) ShipAudio.playCrateDrop(true);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m2-btn-toggle-sea").addEventListener("click", () => {
        if (state.subMode === "challenge" && !state.challenge.riverTransit) {
          Archimetrics.showToast("Water is fixed for this contract.");
          return;
        }
        state.waterId = state.waterId === "freshwater" ? "seawater" : "freshwater";
        state.waveAmp = Math.min(7, state.waveAmp + 2.0);
        syncControlsUI();
        updateReadouts();
      });

      root.querySelector("#m2-btn-record").addEventListener("click", recordCurrentTrial);

      root.querySelector("#m2-btn-reset").addEventListener("click", () => {
        state.sailing = false;
        state.shipOffsetX = 0;
        if (state.subMode === "challenge") {
          state.crates = [];
          state.challenge.solved = false;
          state.challenge.feedbackText = "";
          state.waterId = state.challenge.riverTransit ? "seawater" : state.challenge.waterId;
        } else {
          state.hullMassKg = 12000;
          state.hullVolumeM3 = 42;
          state.waterId = "seawater";
          state.crates = [
            { ...CRATE_TYPES[1], uid: state.nextCrateUid++, dropOffset: 0 },
            { ...CRATE_TYPES[1], uid: state.nextCrateUid++, dropOffset: 0 },
            { ...CRATE_TYPES[2], uid: state.nextCrateUid++, dropOffset: 0 }
          ];
        }
        syncControlsUI();
        updateReadouts();
      });

      // Challenge buttons
      root.querySelector("#m2-ch-launch").addEventListener("click", evaluateChallenge);
      root.querySelector("#m2-ch-hint").addEventListener("click", () => {
        const ch = state.challenge;
        ch.hintShown = true;
        const limRho = ch.riverTransit ? 1000 : WATER_PRESETS[ch.waterId].density;
        ch.feedbackType = "";
        ch.feedbackText =
          `Hint: Safe max total mass = 0.85 × ρ_f × V_hull = 0.85 × ${limRho} × ${state.hullVolumeM3} = ${(0.85 * limRho * state.hullVolumeM3 / 1000).toFixed(1)} t. ` +
          `Subtract hull mass (${(state.hullMassKg / 1000).toFixed(1)} t) → max safe cargo is ${(ch.maxSafeCargoKg / 1000).toFixed(1)} t!`;
        updateReadouts();
      });
      root.querySelector("#m2-ch-next").addEventListener("click", () => startNewChallenge(true));

      // Click on canvas to unload a specific crate
      canvas.addEventListener("pointerdown", (e) => {
        if (state.sailing) return;
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        for (let i = state.crateRects.length - 1; i >= 0; i--) {
          const r = state.crateRects[i];
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
            removeCrateByIndex(r.index);
            return;
          }
        }
      });
    }

    function syncControlsUI() {
      root.querySelectorAll("[data-submode]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.submode === state.subMode);
      });

      root.querySelectorAll("[data-water]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.water === state.waterId);
      });

      root.querySelector("#m2-custom-water-wrap").hidden = state.waterId !== "custom";
      root.querySelector("#m2-custom-water").value = state.customWaterDensity;
      root.querySelector("#m2-custom-water-out").textContent = `${state.customWaterDensity} kg/m³`;

      const hullDisabled = state.subMode === "challenge";
      root.querySelector("#m2-hull-controls").style.opacity = hullDisabled ? "0.55" : "1";
      root.querySelector("#m2-hull-mass").disabled = hullDisabled;
      root.querySelector("#m2-hull-vol").disabled = hullDisabled;
      root.querySelector("#m2-hull-mass").value = state.hullMassKg;
      root.querySelector("#m2-hull-vol").value = state.hullVolumeM3;
      root.querySelector("#m2-hull-mass-out").textContent = `${(state.hullMassKg / 1000).toFixed(1)} t`;
      root.querySelector("#m2-hull-vol-out").textContent = `${state.hullVolumeM3} m³`;

      root.querySelector("#m2-transit-banner").hidden = state.subMode !== "transit";
      root.querySelector("#m2-challenge-box").hidden = state.subMode !== "challenge";
    }

    function updateReadouts() {
      const res = getPhysicsSnapshot();
      const water = getActiveWater();
      const cargoKg = getTotalCargoKg();

      root.querySelector("#m2-val-draft").textContent = `${res.draftPercent.toFixed(1)}%`;
      root.querySelector("#m2-sub-plimsoll").textContent = res.flooded
        ? "HULL FLOODED (≥100%)"
        : res.overSafeLimit
        ? "ABOVE 85% PLIMSOLL!"
        : "Plimsoll limit: 85.0%";

      root.querySelector("#m2-val-mass").textContent = `${(res.totalMassKg / 1000).toFixed(1)} t`;
      root.querySelector("#m2-sub-cargo").textContent = `Cargo: ${(cargoKg / 1000).toFixed(1)} t (${state.crates.length} crates)`;

      root.querySelector("#m2-val-rho").textContent = `${res.avgDensity.toFixed(1)} kg/m³`;
      root.querySelector("#m2-sub-water").textContent = `${water.shortName}: ${water.density} kg/m³`;

      root.querySelector("#m2-val-vd").textContent = `${res.displacedVolumeM3.toFixed(2)} m³`;
      root.querySelector("#m2-sub-hullv").textContent = `Hull vol: ${state.hullVolumeM3.toFixed(0)} m³`;

      root.querySelector("#m2-val-fb").textContent = `${(res.buoyantForceN / 1000).toFixed(1)} kN`;
      root.querySelector("#m2-sub-w").textContent = `Weight W: ${(res.weightN / 1000).toFixed(1)} kN`;

      root.querySelector("#m2-val-margin").textContent = `${(res.remainingSafeCargoKg / 1000).toFixed(1)} t`;
      root.querySelector("#m2-sub-margin").textContent =
        res.remainingSafeCargoKg > 0 ? "Before 85% Plimsoll line" : "0.0 t — Unload cargo!";

      // Sea-to-River comparison banner
      if (state.subMode === "transit") {
        const seaRes = getPhysicsSnapshot(1025);
        const rivRes = getPhysicsSnapshot(1000);
        const deltaDraft = rivRes.draftPercent - seaRes.draftPercent;
        const deltaVd = rivRes.displacedVolumeM3 - seaRes.displacedVolumeM3;
        root.querySelector("#m2-transit-eq").textContent =
          `Sea: ${seaRes.draftPercent.toFixed(1)}% → River: ${rivRes.draftPercent.toFixed(1)}% (+${deltaDraft.toFixed(1)}%)`;
        root.querySelector("#m2-transit-note").textContent =
          `Entering freshwater increases displaced volume by +${deltaVd.toFixed(2)} m³ to maintain F_b = W.`;
      }

      // Challenge UI
      if (state.subMode === "challenge") {
        const ch = state.challenge;
        root.querySelector("#m2-ch-title").textContent = ch.title;
        root.querySelector("#m2-ch-brief").textContent = ch.brief;
        root.querySelector("#m2-ch-score").textContent = `Score: ${ch.score} · Streak: ${ch.streak}`;
        const fb = root.querySelector("#m2-ch-feedback");
        fb.className = `mystery-feedback ${ch.feedbackType}`;
        fb.textContent = ch.feedbackText;
      }

      // Interpretation card
      const card = root.querySelector("#m2-interp-card");
      const badge = root.querySelector("#m2-status-badge");
      const text = root.querySelector("#m2-interp-text");

      if (res.flooded) {
        card.className = "interpretation-card state-sinking";
        badge.className = "state-badge state-badge--sinking";
        badge.textContent = "Vessel Flooded";
        text.textContent =
          `The vessel's average density (${res.avgDensity.toFixed(0)} kg/m³) exceeds ${water.shortName} (${water.density} kg/m³). ` +
          `Even at 100% hull submersion, maximum buoyant force (${(res.maxBuoyantForceN / 1000).toFixed(1)} kN) cannot support the total weight (${(res.weightN / 1000).toFixed(1)} kN).`;
      } else if (res.overSafeLimit) {
        card.className = "interpretation-card state-neutral";
        badge.className = "state-badge state-badge--neutral";
        badge.textContent = "Over Plimsoll Limit";
        text.textContent =
          `Warning: The ship still floats at ${res.draftPercent.toFixed(1)}% draft, but the waterline has crossed the 85% Plimsoll safety mark. ` +
          `Waves or entering lower-density freshwater could swamp the deck.`;
      } else {
        card.className = "interpretation-card state-floating";
        badge.className = "state-badge state-badge--floating";
        badge.textContent = "Plimsoll Safe";
        text.textContent =
          `Safe Floating: Although steel is denser than water, the hollow hull encloses air so average density is only ${res.avgDensity.toFixed(0)} kg/m³. ` +
          `Displacing ${res.displacedVolumeM3.toFixed(2)} m³ of ${water.shortName} produces ${(res.buoyantForceN / 1000).toFixed(1)} kN of buoyancy, balancing the vessel's weight with ${(res.remainingSafeCargoKg / 1000).toFixed(1)} t of safe capacity remaining.`;
      }
    }

    /* ------------------------------------------------------------------------
       Canvas Sizing, Physics Step & Rendering
       ------------------------------------------------------------------------ */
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
      const targetDraft = res.flooded ? 1.38 : res.draftFraction;

      // Damped harmonic heave motion for ship hull
      const kHeave = 14.0;
      const cHeave = 4.2;
      const acc = (targetDraft - state.currentDraft) * kHeave - state.draftVel * cHeave;
      state.draftVel += acc * dt;
      state.currentDraft += state.draftVel * dt;

      // Gentle roll restoring torque + wave rock
      const waveRock = Math.sin(state.wavePhase * 0.9) * 0.015;
      const rollAcc = (waveRock - state.rollAngle) * 10.0 - state.rollVel * 3.4;
      state.rollVel += rollAcc * dt;
      state.rollAngle += state.rollVel * dt;

      // Drop animation on newly added crates
      state.crates.forEach((c) => {
        if (c.dropOffset < 0) {
          c.dropOffset = Math.min(0, c.dropOffset + 320 * dt);
        }
      });

      // Sailing animation after Challenge win
      if (state.sailing) {
        state.shipOffsetX += 115 * dt;
        if (state.shipOffsetX > state.canvasW * 0.65) {
          state.sailing = false;
          state.shipOffsetX = 0;
        }
      }

      // Wave decay
      state.wavePhase += dt * 2.4;
      state.waveAmp = Math.max(1.8, state.waveAmp * Math.pow(0.45, dt));

      // Flood bubbles
      if (res.flooded && Math.random() < 0.35) {
        state.bubbles.push({
          x: state.canvasW * 0.5 + (Math.random() - 0.5) * 160,
          y: state.canvasH * 0.65 + Math.random() * 50,
          vy: -(32 + Math.random() * 30),
          r: 2.2 + Math.random() * 3,
          life: 1
        });
      }

      // Particles
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.vy += 320 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 1.6;
        if (p.life <= 0) state.particles.splice(i, 1);
      }

      for (let i = state.bubbles.length - 1; i >= 0; i--) {
        const b = state.bubbles[i];
        b.y += b.vy * dt;
        b.x += Math.sin(state.wavePhase * 3 + i) * 12 * dt;
        b.life -= dt * 0.65;
        if (b.life <= 0 || b.y < state.canvasH * 0.56) state.bubbles.splice(i, 1);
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
        ctx.fillStyle = "#ffffff";
        const tw = ctx.measureText(label).width;
        const lx = x2 + (x2 >= x1 ? 8 : -tw - 8);
        const ly = y2 + (y2 < y1 ? 4 : -2);
        ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
        ctx.fillRect(lx - 4, ly - 11, tw + 8, 16);
        ctx.fillStyle = color;
        ctx.fillText(label, lx, ly + 1);
      }
      ctx.restore();
    }

    function drawScene() {
      const W = state.canvasW;
      const H = state.canvasH;
      const water = getActiveWater();
      const res = getPhysicsSnapshot();
      const waterLineY = Math.round(H * 0.57);

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, waterLineY);
      skyGrad.addColorStop(0, "#0f172a");
      skyGrad.addColorStop(0.55, "#1e3a5f");
      skyGrad.addColorStop(1, "#38bdf8");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, waterLineY + 12);

      // Subtle harbor silhouette in background
      ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
      ctx.fillRect(24, waterLineY - 68, 42, 68);
      ctx.fillRect(72, waterLineY - 42, 54, 42);
      // Harbor crane silhouette
      ctx.strokeStyle = "rgba(226, 232, 240, 0.25)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(46, waterLineY - 68);
      ctx.lineTo(46, waterLineY - 122);
      ctx.lineTo(132, waterLineY - 104);
      ctx.stroke();

      // Water backdrop behind hull
      const waterBack = ctx.createLinearGradient(0, waterLineY, 0, H);
      waterBack.addColorStop(0, water.surfaceColor);
      waterBack.addColorStop(1, water.deepColor);
      ctx.fillStyle = waterBack;
      ctx.fillRect(0, waterLineY, W, H - waterLineY);

      // Ship dimensions scaled slightly by hullVolumeM3
      const scaleF = 0.85 + (state.hullVolumeM3 - 25) / 110;
      const hullW = Math.min(W * 0.56, 290 * scaleF);
      const hullH = Math.min(118, 90 * scaleF);
      const shipCx = W * 0.5 + state.shipOffsetX;
      // Draft = 0 means keel at waterline; draft = 1 means deck at waterline
      const deckY = waterLineY - hullH * (1 - state.currentDraft);
      const keelY = deckY + hullH;

      // Reset crate hit-test rects
      state.crateRects = [];

      // Draw Ship & Cargo inside rotated transform
      ctx.save();
      ctx.translate(shipCx, deckY + hullH * 0.45);
      ctx.rotate(state.rollAngle);
      ctx.translate(-shipCx, -(deckY + hullH * 0.45));

      // Bridge / Wheelhouse at stern (left side)
      const bridgeW = hullW * 0.22;
      const bridgeH = 44;
      const bridgeX = shipCx - hullW * 0.44;
      const bridgeY = deckY - bridgeH;
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.fillRect(bridgeX, bridgeY, bridgeW, bridgeH);
      ctx.strokeRect(bridgeX, bridgeY, bridgeW, bridgeH);

      // Funnel / Smokestack
      ctx.fillStyle = "#e11d48";
      ctx.fillRect(bridgeX + 10, bridgeY - 18, 16, 18);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(bridgeX + 10, bridgeY - 18, 16, 6);

      // Bridge windows
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(bridgeX + 6, bridgeY + 8, bridgeW - 12, 10);

      // Cargo containers stacked on deck (4 columns x 4 rows max)
      const deckStartX = bridgeX + bridgeW + 10;
      const deckAvailW = shipCx + hullW * 0.42 - deckStartX;
      const cols = 4;
      const gap = 4;
      const crateW = Math.max(24, (deckAvailW - gap * (cols - 1)) / cols);
      const crateH = 22;

      state.crates.forEach((crate, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = deckStartX + col * (crateW + gap);
        const cy = deckY - (row + 1) * (crateH + 2) + crate.dropOffset;

        ctx.fillStyle = crate.color;
        ctx.strokeStyle = crate.stroke;
        ctx.lineWidth = 1.6;
        ctx.fillRect(cx, cy, crateW, crateH);
        ctx.strokeRect(cx, cy, crateW, crateH);

        // Corrugated lines
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 1;
        for (let lx = cx + 6; lx < cx + crateW - 4; lx += 7) {
          ctx.beginPath();
          ctx.moveTo(lx, cy + 3);
          ctx.lineTo(lx, cy + crateH - 3);
          ctx.stroke();
        }

        // Weight label
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 10px 'Cascadia Code', monospace";
        ctx.textAlign = "center";
        ctx.fillText(crate.label, cx + crateW / 2, cy + 14);
        ctx.textAlign = "left";

        state.crateRects.push({ x: cx, y: cy, w: crateW, h: crateH, index: idx });
      });

      // Hull Shape (trapezoidal ship profile)
      ctx.beginPath();
      ctx.moveTo(shipCx - hullW * 0.5, deckY);
      ctx.lineTo(shipCx + hullW * 0.52, deckY); // Bow extends slightly
      ctx.lineTo(shipCx + hullW * 0.40, keelY);
      ctx.lineTo(shipCx - hullW * 0.44, keelY);
      ctx.closePath();

      const hullGrad = ctx.createLinearGradient(0, deckY, 0, keelY);
      hullGrad.addColorStop(0, "#1e293b");
      hullGrad.addColorStop(0.55, "#334155");
      hullGrad.addColorStop(0.56, "#b91c1c"); // Classic anti-fouling red lower hull
      hullGrad.addColorStop(1, "#7f1d1d");
      ctx.fillStyle = hullGrad;
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Deck rail line
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(shipCx - hullW * 0.5, deckY);
      ctx.lineTo(shipCx + hullW * 0.52, deckY);
      ctx.stroke();

      // Plimsoll Safety Mark (85% draft line from keel up)
      if (state.showPlimsoll) {
        const plimsollY = keelY - hullH * state.safeDraftLimit;
        ctx.strokeStyle = res.overSafeLimit || res.flooded ? "#facc15" : "#ffffff";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(shipCx - hullW * 0.46, plimsollY);
        ctx.lineTo(shipCx + hullW * 0.47, plimsollY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Classic Plimsoll circle-and-line emblem on midship
        const px = shipCx + hullW * 0.04;
        ctx.beginPath();
        ctx.arc(px, plimsollY, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px - 12, plimsollY);
        ctx.lineTo(px + 12, plimsollY);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "700 10px 'Cascadia Code', monospace";
        ctx.fillText("PLIMSOLL 85%", px + 16, plimsollY + 3);
      }

      ctx.restore();

      // Foreground translucent water waves (gives depth around submerged hull)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 10) {
        const wy =
          waterLineY +
          Math.sin(x * 0.025 + state.wavePhase) * state.waveAmp +
          Math.cos(x * 0.055 - state.wavePhase * 1.3) * (state.waveAmp * 0.4);
        ctx.lineTo(x, wy);
      }
      ctx.lineTo(W, H);
      ctx.closePath();

      const fgWater = ctx.createLinearGradient(0, waterLineY, 0, H);
      fgWater.addColorStop(0, water.surfaceColor.replace(/[\d.]+\)$/, "0.52)"));
      fgWater.addColorStop(1, water.deepColor.replace(/[\d.]+\)$/, "0.86)"));
      ctx.fillStyle = fgWater;
      ctx.fill();

      // Surface foam highlight
      ctx.strokeStyle = water.foamColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 10) {
        const wy =
          waterLineY +
          Math.sin(x * 0.025 + state.wavePhase) * state.waveAmp +
          Math.cos(x * 0.055 - state.wavePhase * 1.3) * (state.waveAmp * 0.4);
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
      ctx.restore();

      // Splash particles & flood bubbles
      state.particles.forEach((p) => {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      state.bubbles.forEach((b) => {
        ctx.strokeStyle = "rgba(224, 242, 254, 0.75)";
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // Force Vectors
      if (state.showVectors && !state.sailing) {
        const maxLen = 88;
        const refForce = Math.max(res.maxBuoyantForceN, res.weightN, 1);
        const fbLen = Math.max(24, (res.buoyantForceN / refForce) * maxLen);
        const wLen = Math.max(24, (res.weightN / refForce) * maxLen);
        const cy = Math.min(H - 55, Math.max(70, deckY + hullH * 0.5));

        drawArrow(
          shipCx - 16,
          cy,
          shipCx - 16,
          cy - fbLen,
          "#34d399",
          `F_b = ${(res.buoyantForceN / 1000).toFixed(1)} kN`
        );
        drawArrow(
          shipCx + 16,
          cy,
          shipCx + 16,
          cy + wLen,
          "#f87171",
          `W = ${(res.weightN / 1000).toFixed(1)} kN`
        );
      }

      // Top-left HUD badge
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(14, 14, 264, 52);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(14, 14, 264, 52);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`${water.name} · ρ = ${water.density} kg/m³`, 24, 34);
      ctx.fillStyle = res.flooded ? "#f87171" : res.overSafeLimit ? "#fbbf24" : "#34d399";
      ctx.font = "700 12px 'Cascadia Code', monospace";
      ctx.fillText(`Draft: ${res.draftPercent.toFixed(1)}%  |  Cargo: ${(getTotalCargoKg() / 1000).toFixed(1)} t`, 24, 54);

      // Flooded alert banner on canvas
      if (res.flooded) {
        ctx.fillStyle = "rgba(153, 27, 27, 0.9)";
        ctx.fillRect(W / 2 - 130, 22, 260, 34);
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("⚠ VESSEL FLOODED — UNLOAD CARGO!", W / 2, 44);
        ctx.textAlign = "left";
      }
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
      canvas = root.querySelector("#m2-canvas");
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
      root = null;
      canvas = null;
      ctx = null;
    }

    return {
      id: "mode2",
      title: "Ship & Cargo Loading",
      mount,
      unmount
    };
  }

  Archimetrics.Modes.mode2 = createMode2();
})(window);
