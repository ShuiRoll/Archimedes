/**
 * ============================================================================
 * Archimetrics — Clean Physics Reference View (js/learn.js)
 * ============================================================================
 * Focused strictly on Archimedes' Principle: regimes, core equations,
 * SI units table (zero horizontal scroll), and model scope/assumptions.
 * Real-life applications and scientific references live in the About footer.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  function init(container) {
    container.innerHTML = `
      <div class="section-header">
        <h2>Physics Reference &amp; Model Scope</h2>
        <p>Core equations, SI units, buoyancy regimes, and simplifying assumptions for Archimedes' Principle.</p>
      </div>

      <!-- Quick Visual Regime Guide -->
      <div class="regime-strip">
        <div class="regime-card regime-card--float">
          <div class="regime-top">
            <strong>Floats</strong>
            <span class="regime-cond">&rho;<sub>o</sub> &lt; &rho;<sub>f</sub></span>
          </div>
          <p>Partially submerged at equilibrium until displaced fluid weight balances object weight (F<sub>b</sub> = W).</p>
        </div>
        <div class="regime-card regime-card--neutral">
          <div class="regime-top">
            <strong>Neutral Buoyancy</strong>
            <span class="regime-cond">&rho;<sub>o</sub> = &rho;<sub>f</sub></span>
          </div>
          <p>Fully submerged and stays suspended at any depth with zero net vertical force (F<sub>b</sub> = W).</p>
        </div>
        <div class="regime-card regime-card--sink">
          <div class="regime-top">
            <strong>Sinks</strong>
            <span class="regime-cond">&rho;<sub>o</sub> &gt; &rho;<sub>f</sub></span>
          </div>
          <p>Even at 100% submersion, weight exceeds maximum buoyant force (W &gt; F<sub>b,max</sub>).</p>
        </div>
      </div>

      <!-- Balanced 2-Column Equations + Variables Table -->
      <div class="learn-main-grid">
        <article class="learn-card">
          <h3>Core Equations (Archimedes' Principle)</h3>
          <div class="equation-list">
            <div class="equation-item">
              <div class="math-pill">F<sub>b</sub> = &rho;<sub>f</sub> &middot; g &middot; V<sub>d</sub></div>
              <p>Upward buoyant force equals the weight of the displaced fluid (W<sub>disp</sub>).</p>
            </div>
            <div class="equation-item">
              <div class="math-pill">W = m &middot; g</div>
              <p>Downward gravitational weight of the object measured in air.</p>
            </div>
            <div class="equation-item">
              <div class="math-pill">&rho;<sub>o</sub> = m / V</div>
              <p>Object density determines whether it floats, hovers neutrally, or sinks.</p>
            </div>
            <div class="equation-item">
              <div class="math-pill">V<sub>sub</sub> / V = &rho;<sub>o</sub> / &rho;<sub>f</sub></div>
              <p>Equilibrium submerged fraction for a freely floating object.</p>
            </div>
            <div class="equation-item">
              <div class="math-pill">W<sub>app</sub> = max(0, W &minus; F<sub>b</sub>)</div>
              <p>Apparent weight on a spring scale; weight loss equals displaced fluid weight (W &minus; W<sub>app</sub> = W<sub>disp</sub>).</p>
            </div>
          </div>
        </article>

        <article class="learn-card">
          <h3>Variables &amp; SI Units</h3>
          <div class="table-wrap">
            <table class="learn-table">
              <thead>
                <tr>
                  <th class="sym-col">Symbol</th>
                  <th>Quantity</th>
                  <th>SI Unit</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="sym-col"><code>F<sub>b</sub></code></td>
                  <td>Buoyant force</td>
                  <td>N (Newton)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>W, W<sub>app</sub></code></td>
                  <td>Weight &amp; apparent weight</td>
                  <td>N (Newton)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>W<sub>disp</sub></code></td>
                  <td>Weight of displaced fluid</td>
                  <td>N (Newton)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>N</code></td>
                  <td>Tank floor normal force</td>
                  <td>N (Newton)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>&rho;<sub>f</sub>, &rho;<sub>o</sub></code></td>
                  <td>Fluid &amp; object density</td>
                  <td>kg/m³</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>m</code></td>
                  <td>Mass</td>
                  <td>kg (kilogram)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>V, V<sub>d</sub></code></td>
                  <td>Total &amp; displaced volume</td>
                  <td>m³ (1 m³ = 1000 L)</td>
                </tr>
                <tr>
                  <td class="sym-col"><code>g</code></td>
                  <td>Gravitational acceleration</td>
                  <td>m/s² (9.81 on Earth)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>

      <!-- Clean Full-Width Scope & Assumptions Card -->
      <article class="learn-card">
        <h3>Focused Topic Scope &amp; Model Assumptions</h3>
        <div class="scope-split">
          <div class="scope-col scope-col--in">
            <h4>Included (Archimedes' Principle)</h4>
            <ul>
              <li>Fluid displacement volume (V<sub>d</sub>) and graduated tank water-level rise (&Delta;V).</li>
              <li>Floating, neutral, and sinking regimes via &rho;<sub>o</sub> vs. &rho;<sub>f</sub>.</li>
              <li>Eureka overflow proof: W &minus; W<sub>app</sub> = F<sub>b</sub> = W<sub>disp</sub>.</li>
              <li>Hydrostatic density identification (&rho; = m / V) across multiple test fluids.</li>
            </ul>
          </div>
          <div class="scope-col scope-col--out">
            <h4>Excluded (Outside Scope)</h4>
            <ul>
              <li>Ship hull stability/torque and submarine ballast engineering (separate Buoyancy topics).</li>
              <li>Hydrostatic depth pressure (P = P<sub>0</sub> + &rho;gh) and fluid flow (Bernoulli / Continuity).</li>
              <li>Viscosity / turbulent drag modeling (smooth damping is visual only), surface tension, and gas laws.</li>
            </ul>
          </div>
        </div>
      </article>
    `;
  }

  Archimetrics.Learn = { init };
})(window);
