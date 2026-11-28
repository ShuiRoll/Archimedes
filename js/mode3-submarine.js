/**
 * ============================================================================
 * Archimetrics — Mode 3: Submarine Buoyancy (TEAMMATE PLACEHOLDER)
 * File: js/mode3-submarine.js
 * ============================================================================
 * COLLABORATION GUIDE FOR TEAMMATE:
 *   1. Keep the same lifecycle contract: mount(container) and unmount().
 *   2. Use the shared physics engine already built in js/physics.js:
 *        const res = Archimetrics.Physics.calculateSubmarineBuoyancy({
 *          dryMassKg: 18000,
 *          ballastMassKg: 4550,
 *          hullVolumeM3: 22,
 *          fluidDensity: 1025,
 *          gravity: 9.81
 *        });
 *      Tip: res.neutralBallastKg gives the exact ballast mass for a
 *           "Neutral Buoyancy Snap" button!
 *   3. Log trials to the shared Analytics Dashboard using:
 *        Archimetrics.Store.addTrial({ ... });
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
            <h2>03 · Submarine Buoyancy Simulator</h2>
            <p style="margin:0;color:var(--text-muted);">
              Edit <code>js/mode3-submarine.js</code> to build the ballast-tank submarine canvas &amp; dive controls without touching Mode 1.
            </p>
          </div>
          <button type="button" class="btn btn-primary" id="m3-test-hook">
            Test Shared Physics &amp; Log Sample Trial
          </button>
        </div>

        <div class="placeholder-grid">
          <div class="placeholder-box">
            <h4>Planned Controls</h4>
            <ul>
              <li>Ballast water intake / vent slider (kg)</li>
              <li>"Neutral Buoyancy" snap button (<code>res.neutralBallastKg</code>)</li>
              <li>Fluid density switch (Freshwater vs. Seawater)</li>
            </ul>
          </div>
          <div class="placeholder-box">
            <h4>Ready Physics Hook</h4>
            <ul>
              <li><code>Archimetrics.Physics.calculateSubmarineBuoyancy(...)</code></li>
              <li>Computes positive, neutral, and negative buoyancy for fixed hull volume</li>
            </ul>
          </div>
          <div class="placeholder-box">
            <h4>Analytics Integration</h4>
            <ul>
              <li><code>Archimetrics.Store.addTrial(...)</code></li>
              <li>Submarine runs appear automatically in Analytics &amp; CSV export</li>
            </ul>
          </div>
        </div>

        <pre id="m3-output" class="placeholder-output"></pre>
      </div>
    `;

    const btn = container.querySelector("#m3-test-hook");
    const output = container.querySelector("#m3-output");

    btn.addEventListener("click", () => {
      const res = Archimetrics.Physics.calculateSubmarineBuoyancy({
        dryMassKg: 18000,
        ballastMassKg: 4550,
        hullVolumeM3: 22,
        fluidDensity: 1025
      });

      Archimetrics.Store.addTrial({
        mode: "Mode 3: Submarine",
        label: "Sample Sub (Neutral Ballast)",
        fluidId: "seawater",
        fluidName: "Seawater",
        fluidDensity: res.fluidDensity,
        objectDensity: res.avgDensity,
        massKg: res.totalMassKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes: `Ballast ${res.ballastMassKg} kg (Neutral @ ${res.neutralBallastKg} kg)`
      });

      output.classList.add("is-visible");
      output.textContent =
        "// Sample response from Archimetrics.Physics.calculateSubmarineBuoyancy():\n" +
        JSON.stringify(res, null, 2);

      Archimetrics.showToast("Mode 3 physics hook verified & sample trial logged to Analytics!");
    });
  }

  function unmount() {
    // Cleanup any requestAnimationFrame loops or window listeners added by teammate here
  }

  Archimetrics.Modes.mode3 = {
    id: "mode3",
    title: "Submarine Buoyancy",
    mount,
    unmount
  };
})(window);
