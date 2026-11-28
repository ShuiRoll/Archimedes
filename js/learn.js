/**
 * ============================================================================
 * Archimetrics — Learn & Scientific Documentation View (js/learn.js)
 * ============================================================================
 * Provides clean reference material matching the exam rubric:
 *   - Core physics equations & SI units
 *   - Scientific scope & simplifying assumptions
 *   - Real-life & Business Analytics program connections
 *   - SDG 4, SDG 10, and SDG 17 alignment
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  function init(container) {
    container.innerHTML = `
      <div class="section-header">
        <h2>Physics Reference &amp; Model Documentation</h2>
        <p>Core equations, SI units, simplifying assumptions, and real-world applications of Archimedes' Principle.</p>
      </div>

      <div class="learn-grid">
        <article class="learn-card">
          <h3>Core Equations (Archimedes' Principle)</h3>
          <div class="equation-list">
            <div class="equation-item">
              <code>F_b = &rho;_f &middot; g &middot; V_d</code>
              <p>Upward buoyant force equals the weight of the fluid displaced by the submerged portion of the object.</p>
            </div>
            <div class="equation-item">
              <code>W = m &middot; g</code>
              <p>Downward gravitational weight of the object in air.</p>
            </div>
            <div class="equation-item">
              <code>&rho;_o = m / V</code>
              <p>Average object density. Floats when &rho;<sub>o</sub> &lt; &rho;<sub>f</sub>, neutral when &rho;<sub>o</sub> = &rho;<sub>f</sub>, sinks when &rho;<sub>o</sub> &gt; &rho;<sub>f</sub>.</p>
            </div>
            <div class="equation-item">
              <code>V_sub / V = &rho;_o / &rho;_f</code>
              <p>Fraction of total volume submerged at equilibrium for a freely floating object.</p>
            </div>
            <div class="equation-item">
              <code>W_app = max(0, W &minus; F_b)</code>
              <p>Apparent weight measured on a spring scale when suspended in fluid (equals 0 N when string goes slack).</p>
            </div>
          </div>
        </article>

        <article class="learn-card">
          <h3>Variables &amp; SI Units</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Quantity</th>
                  <th>SI Unit</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><code>F_b</code></td><td>Buoyant force</td><td>N (Newton)</td></tr>
                <tr><td><code>W</code>, <code>W_app</code></td><td>Weight / Apparent weight</td><td>N (Newton)</td></tr>
                <tr><td><code>&rho;_f</code>, <code>&rho;_o</code></td><td>Fluid / Object density</td><td>kg/m³</td></tr>
                <tr><td><code>m</code></td><td>Mass</td><td>kg</td></tr>
                <tr><td><code>V</code>, <code>V_d</code></td><td>Volume / Displaced volume</td><td>m³ (1 m³ = 1000 L)</td></tr>
                <tr><td><code>g</code></td><td>Gravitational acceleration</td><td>m/s² (9.81 on Earth)</td></tr>
              </tbody>
            </table>
          </div>
        </article>

        <article class="learn-card">
          <h3>Scientific Scope &amp; Assumptions</h3>
          <p><strong>Included in Archimetrics:</strong></p>
          <ul>
            <li>Static buoyant force and exact fluid displacement volume (V<sub>d</sub>)</li>
            <li>Object vs. fluid density comparison and equilibrium draft</li>
            <li>Apparent weight reduction and Eureka overflow verification (W &minus; W<sub>app</sub> = W<sub>disp</sub>)</li>
            <li>Floor normal force (N = W &minus; F<sub>b</sub>) for objects resting on the tank bottom</li>
          </ul>
          <p><strong>Simplifying Assumptions (Excluded):</strong></p>
          <ul>
            <li>Incompressible, uniform-density fluids (no salinity/temperature gradients)</li>
            <li>No surface tension, rotational torque / metacentric heel, or compressible gas mechanics</li>
            <li>Visual water damping is used for smooth animation rather than full turbulent drag modeling</li>
          </ul>
        </article>

        <article class="learn-card">
          <h3>Real-Life, Program &amp; SDG Integration</h3>
          <ul>
            <li><strong>Maritime Logistics (Mode 2):</strong> Cargo vessels use Plimsoll load lines because freshwater (1000 kg/m³) provides less buoyant lift per cubic meter than seawater (1025 kg/m³).</li>
            <li><strong>Underwater Engineering (Mode 3):</strong> Submarines flood or vent ballast tanks to shift average density above, equal to, or below seawater density.</li>
            <li><strong>Business Analytics Connection:</strong> Recording experimental runs into structured datasets, analyzing linear slopes (F<sub>b</sub> vs. V<sub>d</sub>), and exporting CSVs mirrors operational risk &amp; capacity analytics.</li>
            <li><strong>SDG Alignment:</strong> Supports <strong>SDG 4</strong> (Quality Education), <strong>SDG 10</strong> (Reduced Inequalities via free offline browser access), and <strong>SDG 17</strong> (modular team collaboration).</li>
          </ul>
        </article>
      </div>
    `;
  }

  Archimetrics.Learn = { init };
})(window);
