/**
 * ============================================================================
 * Archimetrics — Mode 2: Ship & Cargo Loading (TEAMMATE PLACEHOLDER)
 * File: js/mode2-ship.js
 * ============================================================================
 * COLLABORATION GUIDE FOR TEAMMATE:
 *   1. Keep the same lifecycle contract: mount(container) and unmount().
 *   2. Use the shared physics engine already built in js/physics.js:
 *        const res = Archimetrics.Physics.calculateShipBuoyancy({
 *          hullMassKg: 12000,
 *          cargoMassKg: 15000,
 *          hullVolumeM3: 40,
 *          safeDraftLimit: 0.85,
 *          fluidDensity: 1025, // Seawater vs 1000 Freshwater
 *          gravity: 9.81
 *        });
 *   3. Log trials to the shared Analytics Dashboard using:
 *        Archimetrics.Store.addTrial({
 *          mode: "Mode 2: Ship & Cargo",
 *          label: "Cargo Ship (15t)",
 *          fluidId: "seawater",
 *          fluidName: "Seawater",
 *          fluidDensity: res.fluidDensity,
 *          objectDensity: res.avgDensity,
 *          massKg: res.totalMassKg,
 *          displacedLiters: res.displacedVolumeLiters,
 *          buoyantForceN: res.buoyantForceN,
 *          weightN: res.weightN,
 *          status: res.status,
 *          notes: `Draft ${res.draftPercent.toFixed(1)}%`
 *        });
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  Archimetrics.Modes = Archimetrics.Modes || {};

  function mount(container) {
    container.innerHTML = `
      <div class="placeholder-card">
        <div class="placeholder-header">
          <div>
            <span class="status-pill status-pill--wip">Teammate Workspace Placeholder</span>
            <h2>02 · Ship &amp; Cargo Loading Simulator</h2>
            <p style="margin:0;color:var(--text-muted);">
              Edit <code>js/mode2-ship.js</code> to build the interactive cargo ship canvas &amp; controls without touching Mode 1.
            </p>
          </div>
          <button type="button" class="btn btn-primary" id="m2-test-hook">
            Test Shared Physics &amp; Log Sample Trial
          </button>
        </div>

        <div class="placeholder-grid">
          <div class="placeholder-box">
            <h4>Planned Controls</h4>
            <ul>
              <li>Add / remove cargo crates (tons or kg)</li>
              <li>Hull volume &amp; Plimsoll safe-draft line (85%)</li>
              <li>Switch Seawater (1025 kg/m³) vs. Freshwater (1000 kg/m³)</li>
            </ul>
          </div>
          <div class="placeholder-box">
            <h4>Ready Physics Hook</h4>
            <ul>
              <li><code>Archimetrics.Physics.calculateShipBuoyancy(...)</code></li>
              <li>Returns draft %, remaining safe cargo, overload warning, and flooded state</li>
            </ul>
          </div>
          <div class="placeholder-box">
            <h4>Analytics Integration</h4>
            <ul>
              <li><code>Archimetrics.Store.addTrial(...)</code></li>
              <li>Trials automatically appear in the Analytics charts &amp; CSV export</li>
            </ul>
          </div>
        </div>

        <pre id="m2-output" class="placeholder-output"></pre>
      </div>
    `;

    const btn = container.querySelector("#m2-test-hook");
    const output = container.querySelector("#m2-output");

    btn.addEventListener("click", () => {
      const res = Archimetrics.Physics.calculateShipBuoyancy({
        hullMassKg: 12000,
        cargoMassKg: 18000,
        hullVolumeM3: 40,
        safeDraftLimit: 0.85,
        fluidDensity: 1025
      });

      Archimetrics.Store.addTrial({
        mode: "Mode 2: Ship & Cargo",
        label: "Sample Cargo Vessel (18t Cargo)",
        fluidId: "seawater",
        fluidName: "Seawater",
        fluidDensity: res.fluidDensity,
        objectDensity: res.avgDensity,
        massKg: res.totalMassKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes: `Draft ${res.draftPercent.toFixed(1)}% (Plimsoll Safe)`
      });

      output.classList.add("is-visible");
      output.textContent =
        "// Sample response from Archimetrics.Physics.calculateShipBuoyancy():\n" +
        JSON.stringify(res, null, 2);

      Archimetrics.showToast("Mode 2 physics hook verified & sample trial logged to Analytics!");
    });
  }

  function unmount() {
    // Cleanup any requestAnimationFrame loops or window listeners added by teammate here
  }

  Archimetrics.Modes.mode2 = {
    id: "mode2",
    title: "Ship & Cargo Loading",
    mount,
    unmount
  };
})(window);
