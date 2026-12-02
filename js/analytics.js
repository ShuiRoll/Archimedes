/**
 * ============================================================================
 * Archimetrics — Experiment Analytics Dashboard (js/analytics.js)
 * ============================================================================
 * Tracks and visualizes recorded trials across all three Row-3 Archimedes'
 * Principle laboratories with hover tooltips, automated analysis, PNG & CSV.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  let containerEl = null;
  let activeModeFilter = "all";
  let activeFluidFilter = "all";
  let scatterHitPoints = [];
  let initialized = false;

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderLayout() {
    containerEl.innerHTML = `
      <div class="analytics-header">
        <div>
          <h2>Experiment Analytics</h2>
          <p>Compare displacement curves (F<sub>b</sub> vs. V<sub>d</sub>) across all three Archimedes' Principle laboratories.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="an-btn-sample">Load Sample Dataset</button>
          <button type="button" class="btn btn-primary btn-sm" id="an-btn-csv">Export CSV</button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="an-btn-clear">Clear</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span>Total Trials</span>
          <strong id="an-kpi-total">0</strong>
        </div>
        <div class="kpi-card">
          <span>Fluids Tested</span>
          <strong id="an-kpi-fluids">0</strong>
        </div>
        <div class="kpi-card">
          <span>Labs Active</span>
          <strong id="an-kpi-modes">0</strong>
        </div>
        <div class="kpi-card">
          <span>Peak Buoyant Force</span>
          <strong id="an-kpi-peak">0.0 N</strong>
        </div>
      </div>

      <div class="chart-grid">
        <div class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">Buoyant Force (F<sub>b</sub>) vs. Displaced Volume (V<sub>d</sub>)</h3>
              <span style="font-size:0.76rem;color:var(--text-muted);">Hover any point for slope &amp; fluid details</span>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="an-dl-scatter">PNG</button>
          </div>
          <div class="chart-wrap">
            <canvas id="an-chart-scatter" class="chart-canvas"></canvas>
            <div id="an-scatter-tooltip" class="chart-tooltip"></div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h3 class="panel-title">Behavior Distribution</h3>
            <button type="button" class="btn btn-ghost btn-sm" id="an-dl-behavior">PNG</button>
          </div>
          <canvas id="an-chart-behavior" class="chart-canvas"></canvas>
        </div>
      </div>

      <div class="panel" style="margin-bottom:16px;">
        <div class="panel-header" style="margin-bottom:8px;">
          <h3 class="panel-title">Automated Analytics Interpretation</h3>
        </div>
        <p id="an-summary-text" style="margin:0;color:var(--text-muted);font-size:0.88rem;"></p>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3 class="panel-title">Recorded Experiment Log</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="an-filter-mode" class="select-input" style="width:auto;padding:6px 10px;" aria-label="Filter by lab">
              <option value="all">All Labs</option>
              <option value="Lab 01: Floating & Sinking">Lab 01: Floating &amp; Sinking</option>
              <option value="Lab 02: Apparent Weight">Lab 02: Apparent Weight</option>
              <option value="Lab 03: Density & Mystery">Lab 03: Density &amp; Mystery</option>
            </select>
            <select id="an-filter-fluid" class="select-input" style="width:auto;padding:6px 10px;" aria-label="Filter by fluid">
              <option value="all">All Fluids</option>
              <option value="freshwater">Freshwater</option>
              <option value="seawater">Seawater</option>
              <option value="oil">Vegetable Oil</option>
              <option value="glycerin">Glycerin</option>
              <option value="custom">Custom Fluid</option>
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Lab</th>
                <th>Object / Trial</th>
                <th>Fluid (&rho;<sub>f</sub>)</th>
                <th>&rho;<sub>o</sub> (kg/m³)</th>
                <th>V<sub>d</sub> (L)</th>
                <th>F<sub>b</sub> (N)</th>
                <th>Weight (N)</th>
                <th>Result</th>
                <th>Notes</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="an-table-body"></tbody>
          </table>
        </div>
      </div>
    `;

    containerEl.querySelector("#an-btn-sample").addEventListener("click", () => {
      Archimetrics.Store.seedSampleData();
      Archimetrics.showToast("Loaded 9 sample trials across Labs 01, 02, and 03.");
    });

    containerEl.querySelector("#an-btn-csv").addEventListener("click", () => {
      const ok = Archimetrics.Store.exportCSV(getFilteredTrials());
      Archimetrics.showToast(ok ? "Exported experiment log to CSV." : "No trials available to export yet.");
    });

    containerEl.querySelector("#an-btn-clear").addEventListener("click", () => {
      if (!Archimetrics.Store.getTrials().length) return;
      Archimetrics.Store.clearTrials();
      Archimetrics.showToast("Cleared all recorded trials.");
    });

    containerEl.querySelector("#an-dl-scatter").addEventListener("click", () => {
      Archimetrics.saveCanvasPNG(containerEl.querySelector("#an-chart-scatter"), "archimetrics-fb-vs-vd.png");
    });

    containerEl.querySelector("#an-dl-behavior").addEventListener("click", () => {
      Archimetrics.saveCanvasPNG(containerEl.querySelector("#an-chart-behavior"), "archimetrics-behavior.png");
    });

    containerEl.querySelector("#an-filter-mode").addEventListener("change", (e) => {
      activeModeFilter = e.target.value;
      refresh();
    });

    containerEl.querySelector("#an-filter-fluid").addEventListener("change", (e) => {
      activeFluidFilter = e.target.value;
      refresh();
    });

    const scatterCanvas = containerEl.querySelector("#an-chart-scatter");
    const tooltip = containerEl.querySelector("#an-scatter-tooltip");

    scatterCanvas.addEventListener("pointermove", (e) => {
      const rect = scatterCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      let closest = null;
      let minDist = 14;
      for (const pt of scatterHitPoints) {
        const d = Math.hypot(mx - pt.x, my - pt.y);
        if (d < minDist) {
          minDist = d;
          closest = pt;
        }
      }

      if (!closest) {
        tooltip.style.display = "none";
        return;
      }

      const t = closest.trial;
      const slope = t.displacedLiters > 0 ? t.buoyantForceN / t.displacedLiters : 0;
      tooltip.innerHTML = `
        <strong>${escapeHtml(t.label)}</strong>
        <div>${escapeHtml(t.mode)}</div>
        <div>Fluid: ${escapeHtml(t.fluidName)} (${t.fluidDensity.toFixed(0)} kg/m³)</div>
        <div>V<sub>d</sub> = ${t.displacedLiters.toFixed(2)} L &middot; F<sub>b</sub> = ${t.buoyantForceN.toFixed(2)} N</div>
        <div>Slope F<sub>b</sub>/V<sub>d</sub> = ${slope.toFixed(2)} N/L</div>
      `;
      tooltip.style.display = "block";
      tooltip.style.left = `${Math.min(rect.width - 210, Math.max(8, closest.x + 12))}px`;
      tooltip.style.top = `${Math.max(8, closest.y - 68)}px`;
    });

    scatterCanvas.addEventListener("pointerleave", () => {
      tooltip.style.display = "none";
    });
  }

  function getFilteredTrials() {
    return Archimetrics.Store.getTrials().filter((t) => {
      const modeOk = activeModeFilter === "all" || t.mode === activeModeFilter;
      const fluidOk = activeFluidFilter === "all" || t.fluidId === activeFluidFilter;
      return modeOk && fluidOk;
    });
  }

  function buildSummaryText(filtered, summary) {
    if (summary.total === 0) {
      return "No trials recorded yet. Run an experiment in Labs 01–03 and click 'Record Trial' (or click 'Load Sample Dataset') to verify F_b = ρ_f · g · V_d across fluids.";
    }
    const floatPct = ((summary.counts.floating / summary.total) * 100).toFixed(1);
    const sinkPct = ((summary.counts.sinking / summary.total) * 100).toFixed(1);
    const positive = filtered.filter((t) => t.displacedLiters > 0);
    const avgRatio =
      positive.reduce((acc, t) => acc + t.buoyantForceN / t.displacedLiters, 0) /
      Math.max(1, positive.length);

    return (
      `Across ${summary.total} trial(s) spanning ${summary.modesTested} lab(s) and ${summary.fluidsTested} fluid(s), ` +
      `${floatPct}% floated and ${sinkPct}% sank (${summary.counts.neutral} neutral). ` +
      `Average buoyant force per liter displaced is ${avgRatio.toFixed(2)} N/L — confirming the linear relationship F_b / V_d = ρ_f · g ` +
      `(8.34 N/L in oil, 9.81 N/L in freshwater, 10.06 N/L in seawater, and 12.36 N/L in glycerin).`
    );
  }

  function refresh() {
    if (!containerEl || !initialized) return;

    const filtered = getFilteredTrials();
    const summary = Archimetrics.Store.computeSummary(filtered);

    containerEl.querySelector("#an-kpi-total").textContent = summary.total;
    containerEl.querySelector("#an-kpi-fluids").textContent = summary.fluidsTested;
    containerEl.querySelector("#an-kpi-modes").textContent = summary.modesTested;
    containerEl.querySelector("#an-kpi-peak").textContent = `${summary.maxBuoyantN.toFixed(1)} N`;
    containerEl.querySelector("#an-summary-text").textContent = buildSummaryText(filtered, summary);

    scatterHitPoints = Archimetrics.Charts.renderBuoyancyScatterChart(
      containerEl.querySelector("#an-chart-scatter"),
      filtered
    );
    Archimetrics.Charts.renderBehaviorChart(
      containerEl.querySelector("#an-chart-behavior"),
      summary.counts
    );

    const tbody = containerEl.querySelector("#an-table-body");
    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="11" style="text-align:center;color:var(--text-subtle);padding:24px;">
            No matching trials yet. Record experiments from any lab or click "Load Sample Dataset".
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (t) => `
          <tr>
            <td>${escapeHtml(t.timestamp)}</td>
            <td>${escapeHtml(t.mode)}</td>
            <td><strong>${escapeHtml(t.label)}</strong></td>
            <td>${escapeHtml(t.fluidName)} (${t.fluidDensity.toFixed(0)})</td>
            <td>${t.objectDensity.toFixed(1)}</td>
            <td>${t.displacedLiters.toFixed(2)}</td>
            <td><strong>${t.buoyantForceN.toFixed(2)}</strong></td>
            <td>${t.weightN.toFixed(2)}</td>
            <td><span class="state-badge state-badge--${escapeHtml(t.status)}">${escapeHtml(t.status)}</span></td>
            <td>${escapeHtml(t.notes)}</td>
            <td>
              <button type="button" class="btn btn-ghost btn-sm" data-delete-trial="${escapeHtml(t.id)}" aria-label="Delete trial">&times;</button>
            </td>
          </tr>
        `
      )
      .join("");

    tbody.querySelectorAll("[data-delete-trial]").forEach((btn) => {
      btn.addEventListener("click", () => Archimetrics.Store.deleteTrial(btn.dataset.deleteTrial));
    });
  }

  function init(container) {
    containerEl = container;
    renderLayout();
    initialized = true;
    Archimetrics.Store.subscribe(refresh);
    refresh();
  }

  Archimetrics.Analytics = { init, refresh };
})(window);
