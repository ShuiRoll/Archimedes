/**
 * ============================================================================
 * Archimetrics — Offline Dark-Mode HiDPI Canvas Charts (js/charts.js)
 * ============================================================================
 * Zero-dependency scientific charts matching the sleek dark lab theme.
 * Because all three Row-3 labs share laboratory Liter/Newton scales, every
 * recorded point aligns cleanly along theoretical lines F_b = rho_f * g * V_d.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  function getFluidColor(fluidId) {
    const P = Archimetrics.Physics;
    return (P.FLUIDS[fluidId] || P.FLUIDS.custom).chartColor;
  }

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
   * Plot Buoyant Force (N) vs Displaced Fluid Volume (L)
   * Returns plotted point coordinates for interactive hover tooltips.
   */
  function renderBuoyancyScatterChart(canvas, trials) {
    const { ctx, width, height } = prepareCanvas(canvas);
    const P = Archimetrics.Physics;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0e1522";
    ctx.fillRect(0, 0, width, height);

    const pad = { top: 36, right: 20, bottom: 44, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxDataV = trials.reduce((m, t) => Math.max(m, t.displacedLiters || 0), 0);
    const maxDataF = trials.reduce((m, t) => Math.max(m, t.buoyantForceN || 0), 0);
    const maxV = Math.max(25, Math.ceil((maxDataV * 1.15) / 5) * 5);
    const maxF = Math.max(320, Math.ceil((Math.max(maxDataF, maxV * 12.6) * 1.08) / 50) * 50);

    const xOf = (v) => pad.left + (v / maxV) * plotW;
    const yOf = (f) => pad.top + plotH - (f / maxF) * plotH;

    // Subtle dark grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.font = "11px Segoe UI, system-ui, sans-serif";
    ctx.fillStyle = "#94a3b8";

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
      ctx.fillText(fVal.toFixed(0) + " N", pad.left - 8, y);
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
      ctx.fillText(vVal.toFixed(0) + " L", x, pad.top + plotH + 8);
    }

    // Axes
    ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.stroke();

    // Axis Titles
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 12px Segoe UI, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Displaced Fluid Volume Vd (L)", pad.left + plotW / 2, height - 10);

    ctx.save();
    ctx.translate(14, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Buoyant Force Fb (N)", 0, 0);
    ctx.restore();

    // Theoretical reference lines (Fb = rho_f * g * Vd)
    const refFluids = [P.FLUIDS.glycerin, P.FLUIDS.seawater, P.FLUIDS.freshwater, P.FLUIDS.oil];
    refFluids.forEach((fl) => {
      const fAtMaxV = fl.density * 9.81 * (maxV / 1000);
      const endV = fAtMaxV > maxF ? (maxF / (fl.density * 9.81)) * 1000 : maxV;
      const endF = fl.density * 9.81 * (endV / 1000);

      ctx.save();
      ctx.strokeStyle = fl.chartColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(0));
      ctx.lineTo(xOf(endV), yOf(endF));
      ctx.stroke();
      ctx.restore();
    });

    // Plot recorded points
    const plottedPoints = [];
    trials.forEach((t) => {
      const x = xOf(Math.min(maxV, Math.max(0, t.displacedLiters)));
      const y = yOf(Math.min(maxF, Math.max(0, t.buoyantForceN)));
      const color = getFluidColor(t.fluidId);

      ctx.beginPath();
      ctx.arc(x, y, 5.8, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#0e1522";
      ctx.stroke();

      plottedPoints.push({ x, y, r: 9, trial: t, color });
    });

    // Legend along top
    const legendItems = [
      { label: "Glycerin", color: P.FLUIDS.glycerin.chartColor },
      { label: "Seawater", color: P.FLUIDS.seawater.chartColor },
      { label: "Freshwater", color: P.FLUIDS.freshwater.chartColor },
      { label: "Oil", color: P.FLUIDS.oil.chartColor }
    ];
    let lx = pad.left;
    ctx.font = "600 11px Segoe UI, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    legendItems.forEach((item) => {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(lx, 15);
      ctx.lineTo(lx + 12, 15);
      ctx.stroke();
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(item.label, lx + 16, 15);
      lx += ctx.measureText(item.label).width + 26;
    });

    return plottedPoints;
  }

  /** Render Floating / Neutral / Sinking Distribution Bar Chart */
  function renderBehaviorChart(canvas, counts) {
    const { ctx, width, height } = prepareCanvas(canvas);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0e1522";
    ctx.fillRect(0, 0, width, height);

    const total = counts.floating + counts.neutral + counts.sinking;
    if (total === 0) {
      ctx.fillStyle = "#64748b";
      ctx.font = "600 13px Segoe UI, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Record trials from any lab to see behavior distribution.", width / 2, height / 2);
      return;
    }

    const bars = [
      { label: "Floating", count: counts.floating, color: "#34d399", bg: "rgba(52, 211, 153, 0.14)" },
      { label: "Neutral", count: counts.neutral, color: "#fbbf24", bg: "rgba(251, 191, 36, 0.14)" },
      { label: "Sinking", count: counts.sinking, color: "#f87171", bg: "rgba(248, 113, 113, 0.14)" }
    ];

    const padX = 22;
    const startY = 38;
    const rowGap = 74;
    const barW = width - padX * 2;
    const barH = 24;

    bars.forEach((b, idx) => {
      const y = startY + idx * rowGap;
      const pct = (b.count / total) * 100;

      ctx.font = "700 13px Segoe UI, system-ui, sans-serif";
      ctx.fillStyle = "#f1f5f9";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(b.label, padX, y - 6);

      ctx.font = "600 12px Cascadia Code, Consolas, monospace";
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "right";
      ctx.fillText(`${b.count} (${pct.toFixed(1)}%)`, padX + barW, y - 6);

      ctx.fillStyle = b.bg;
      roundRect(ctx, padX, y, barW, barH, 8);
      ctx.fill();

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
