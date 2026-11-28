/**
 * ============================================================================
 * Archimetrics — Offline HiDPI Canvas Charts (js/charts.js)
 * ============================================================================
 * Renders crisp, zero-dependency charts so classroom Wi-Fi / offline demos
 * never fail due to missing CDN scripts.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  function prepareCanvas(canvas) {
    const dpr = global.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(260, Math.round(rect.width));
    const height = Math.max(200, Math.round(rect.height));
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  /**
   * Plot Buoyant Force (N) vs Displaced Volume (L)
   * Draws theoretical lines for Freshwater, Seawater, and Oil,
   * then overlays recorded experimental trial data points.
   */
  function renderBuoyancyScatterChart(canvas, trials) {
    const { ctx, width, height } = prepareCanvas(canvas);
    const P = Archimetrics.Physics;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const pad = { top: 34, right: 20, bottom: 44, left: 68 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    // Determine dynamic axis limits (at least 25 L and 260 N)
    const maxDataV = trials.reduce((m, t) => Math.max(m, t.displacedLiters || 0), 0);
    const maxDataF = trials.reduce((m, t) => Math.max(m, t.buoyantForceN || 0), 0);
    const maxV = Math.max(25, Math.ceil((maxDataV * 1.15) / 5) * 5);
    const maxF = Math.max(260, Math.ceil((Math.max(maxDataF, maxV * 12.6) * 1.1) / 50) * 50);

    const xOf = (v) => pad.left + (v / maxV) * plotW;
    const yOf = (f) => pad.top + plotH - (f / maxF) * plotH;

    // Grid lines
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.font = "11px Segoe UI, system-ui, sans-serif";
    ctx.fillStyle = "#64748b";

    const useKN = maxF >= 10000;
    const useKL = maxV >= 2000;

    const ySteps = 5;
    for (let i = 0; i <= ySteps; i++) {
      const fVal = (maxF / ySteps) * i;
      const y = yOf(fVal);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const label = useKN ? (fVal / 1000).toFixed(0) + " kN" : fVal.toFixed(0) + " N";
      ctx.fillText(label, pad.left - 8, y);
    }

    const xSteps = 5;
    for (let i = 0; i <= xSteps; i++) {
      const vVal = (maxV / xSteps) * i;
      const x = xOf(vVal);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const label = useKL ? (vVal / 1000).toFixed(1) + " m³" : vVal.toFixed(0) + " L";
      ctx.fillText(label, x, pad.top + plotH + 8);
    }

    // Axes
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    // Axis titles
    ctx.fillStyle = "#334155";
    ctx.font = "600 12px Segoe UI, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Displaced Fluid Volume Vd (L)", pad.left + plotW / 2, height - 10);

    ctx.save();
    ctx.translate(14, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Buoyant Force Fb (N)", 0, 0);
    ctx.restore();

    // Theoretical reference lines (Fb = rho_f * g * Vd)
    const refFluids = [P.FLUIDS.seawater, P.FLUIDS.freshwater, P.FLUIDS.oil];
    refFluids.forEach((fl) => {
      const fAtMaxV = fl.density * 9.81 * (maxV / 1000);
      const endV = fAtMaxV > maxF ? (maxF / (fl.density * 9.81)) * 1000 : maxV;
      const endF = fl.density * 9.81 * (endV / 1000);

      ctx.save();
      ctx.strokeStyle = fl.chartColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(0));
      ctx.lineTo(xOf(endV), yOf(endF));
      ctx.stroke();
      ctx.restore();
    });

    // Plot recorded trial points
    trials.forEach((t) => {
      const fl = P.FLUIDS[t.fluidId] || P.FLUIDS.custom;
      const x = xOf(Math.min(maxV, Math.max(0, t.displacedLiters)));
      const y = yOf(Math.min(maxF, Math.max(0, t.buoyantForceN)));

      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = fl.chartColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    });

    // Legend along top
    const legendItems = [
      { label: "Seawater (1025)", color: P.FLUIDS.seawater.chartColor },
      { label: "Freshwater (1000)", color: P.FLUIDS.freshwater.chartColor },
      { label: "Oil (850)", color: P.FLUIDS.oil.chartColor },
      { label: "Logged Trial", color: "#0f172a", isDot: true }
    ];
    let lx = pad.left;
    ctx.font = "600 11px Segoe UI, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    legendItems.forEach((item) => {
      if (item.isDot) {
        ctx.beginPath();
        ctx.arc(lx + 5, 14, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
      } else {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(lx, 14);
        ctx.lineTo(lx + 12, 14);
        ctx.stroke();
      }
      ctx.fillStyle = "#334155";
      ctx.fillText(item.label, lx + 16, 14);
      lx += ctx.measureText(item.label).width + 28;
    });
  }

  /**
   * Render Floating / Neutral / Sinking Distribution Bar Chart
   */
  function renderBehaviorChart(canvas, counts) {
    const { ctx, width, height } = prepareCanvas(canvas);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const total = counts.floating + counts.neutral + counts.sinking;
    if (total === 0) {
      ctx.fillStyle = "#64748b";
      ctx.font = "600 13px Segoe UI, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Record trials in Mode 1 to populate behavior distribution.", width / 2, height / 2);
      return;
    }

    const bars = [
      { label: "Floating", count: counts.floating, color: "#059669", bg: "#d1fae5" },
      { label: "Neutral", count: counts.neutral, color: "#d97706", bg: "#fef3c7" },
      { label: "Sinking", count: counts.sinking, color: "#dc2626", bg: "#fee2e2" }
    ];

    const padX = 24;
    const startY = 34;
    const rowGap = 74;
    const barW = width - padX * 2;
    const barH = 26;

    bars.forEach((b, idx) => {
      const y = startY + idx * rowGap;
      const pct = (b.count / total) * 100;

      ctx.font = "700 13px Segoe UI, system-ui, sans-serif";
      ctx.fillStyle = "#0f172a";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(b.label, padX, y - 6);

      ctx.font = "600 12px Cascadia Code, Consolas, monospace";
      ctx.fillStyle = "#475569";
      ctx.textAlign = "right";
      ctx.fillText(`${b.count} (${pct.toFixed(1)}%)`, padX + barW, y - 6);

      // Track
      ctx.fillStyle = b.bg;
      roundRect(ctx, padX, y, barW, barH, 8);
      ctx.fill();

      // Fill
      const fillW = Math.max(b.count > 0 ? 10 : 0, (b.count / total) * barW);
      if (fillW > 0) {
        ctx.fillStyle = b.color;
        roundRect(ctx, padX, y, fillW, barH, 8);
        ctx.fill();
      }
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  Archimetrics.Charts = {
    renderBuoyancyScatterChart,
    renderBehaviorChart
  };
})(window);
