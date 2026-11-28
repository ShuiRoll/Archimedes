/**
 * ============================================================================
 * Archimetrics — Experiment Analytics Dashboard (js/analytics.js)
 * ============================================================================
 * Connects physics experimentation to Business Analytics:
 *   - Real-time KPI summary across Mode 1, Mode 2, and Mode 3
 *   - Offline Canvas scatter/line plot: Buoyant Force (N) vs Displaced Volume (L)
 *   - Behavior distribution chart (Floating / Neutral / Sinking)
 *   - Automated trend interpretation + filterable table + CSV export
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  let containerEl = null;
  let activeModeFilter = "all";
  let activeFluidFilter = "all";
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
          <h2>Experiment Analytics Dashboard</h2>
          <p>Analyze logged buoyancy experiments across modes, compare fluid densities, and export trial datasets.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="an-btn-sample">Load Sample Dataset</button>
          <button type="button" class="btn btn-secondary btn-sm" id="an-btn-csv">Export CSV</button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="an-btn-clear">Clear All</button>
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
          <span>Modes Active</span>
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
            <h3 class="panel-title">Buoyant Force (F<sub>b</sub>) vs. Displaced Volume (V<sub>d</sub>)</h3>
            <span style="font-size:0.78rem;color:var(--text-subtle);">Dashed lines = theoretical slope (&rho;<sub>f</sub> &middot; g)</span>
          </div>
          <canvas id="an-chart-scatter" class="chart-canvas"></canvas>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h3 class="panel-title">Buoyancy Behavior Distribution</h3>
          </div>
          <canvas id="an-chart-behavior" class="chart-canvas"></canvas>
        </div>
      </div>

      <div class="panel" style="margin-bottom:18px;">
        <div class="panel-header">
          <h3 class="panel-title">Automated Analytics Interpretation</h3>
        </div>
        <p id="an-summary-text" style="margin:0;color:var(--text-muted);font-size:0.9rem;"></p>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h3 class="panel-title">Recorded Experiment Log</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="an-filter-mode" class="select-input" style="width:auto;padding:6px 10px;" aria-label="Filter by mode">
              <option value="all">All Modes</option>
              <option value="Mode 1: Floating & Sinking">Mode 1: Floating &amp; Sinking</option>
              <option value="Mode 2: Ship & Cargo">Mode 2: Ship &amp; Cargo</option>
              <option value="Mode 3: Submarine">Mode 3: Submarine</option>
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
                <th>Mode</th>
                <th>Object / Scenario</th>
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
      Archimetrics.showToast("Loaded 8 sample trials across Freshwater, Seawater, Oil, and Glycerin.");
    });

    containerEl.querySelector("#an-btn-csv").addEventListener("click", () => {
      const ok = Archimetrics.Store.exportCSV(getFilteredTrials());
      if (ok) {
        Archimetrics.showToast("Exported experiment log to CSV.");
      } else {
        Archimetrics.showToast("No trials available to export yet.");
      }
    });

    containerEl.querySelector("#an-btn-clear").addEventListener("click", () => {
      if (!Archimetrics.Store.getTrials().length) return;
      Archimetrics.Store.clearTrials();
      Archimetrics.showToast("Cleared all recorded trials.");
    });

    containerEl.querySelector("#an-filter-mode").addEventListener("change", (e) => {
      activeModeFilter = e.target.value;
      refresh();
    });

    containerEl.querySelector("#an-filter-fluid").addEventListener("change", (e) => {
      activeFluidFilter = e.target.value;
      refresh();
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
      return (
        "No trials recorded yet. Go to Mode 1 and click 'Record Trial to Analytics' (or click 'Load Sample Dataset' above) " +
        "to visualize the linear relationship between buoyant force and displaced volume across fluids."
      );
    }

    const floatPct = ((summary.counts.floating / summary.total) * 100).toFixed(1);
    const sinkPct = ((summary.counts.sinking / summary.total) * 100).toFixed(1);
    const avgRatio =
      filtered.reduce((acc, t) => acc + (t.displacedLiters > 0 ? t.buoyantForceN / t.displacedLiters : 0), 0) /
      Math.max(1, filtered.filter((t) => t.displacedLiters > 0).length);

    return (
      `Across ${summary.total} recorded trial(s) spanning ${summary.fluidsTested} fluid(s), ` +
      `${floatPct}% floated and ${sinkPct}% sank (${summary.counts.neutral} neutral). ` +
      `The average buoyant force gained per liter of displaced fluid is ${avgRatio.toFixed(2)} N/L ` +
      `(confirming F_b / V_d = ρ_f · g, where freshwater yields 9.81 N/L and denser fluids like seawater or glycerin yield steeper slopes).`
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

    // Render offline charts
    const scatterCanvas = containerEl.querySelector("#an-chart-scatter");
    const behaviorCanvas = containerEl.querySelector("#an-chart-behavior");
    Archimetrics.Charts.renderBuoyancyScatterChart(scatterCanvas, filtered);
    Archimetrics.Charts.renderBehaviorChart(behaviorCanvas, summary.counts);

    // Render table
    const tbody = containerEl.querySelector("#an-table-body");
    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="11" style="text-align:center;color:var(--text-subtle);padding:24px;">
            No matching trials yet. Record experiments from any simulation mode or click "Load Sample Dataset".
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
              <button type="button" class="btn btn-ghost btn-sm" data-delete-trial="${escapeHtml(t.id)}" aria-label="Delete trial">
                &times;
              </button>
            </td>
          </tr>
        `
      )
      .join("");

    tbody.querySelectorAll("[data-delete-trial]").forEach((btn) => {
      btn.addEventListener("click", () => {
        Archimetrics.Store.deleteTrial(btn.dataset.deleteTrial);
      });
    });
  }

  function init(container) {
    containerEl = container;
    renderLayout();
    initialized = true;
    Archimetrics.Store.subscribe(refresh);
    refresh();
  }

  Archimetrics.Analytics = {
    init,
    refresh
  };
})(window);
