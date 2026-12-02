/**
 * ============================================================================
 * Archimetrics — Shared Experiment Store & CSV Exporter (js/store.js)
 * ============================================================================
 * Persists recorded Archimedes' Principle trials across all three labs in
 * localStorage, computes summary KPIs, and exports clean CSV datasets.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  const STORAGE_KEY = "archimetrics_row3_trials_v2";
  const listeners = new Set();

  let trials = loadFromStorage();

  function loadFromStorage() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function saveToStorage() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(trials));
    } catch (_err) {}
  }

  function notify() {
    listeners.forEach((fn) => {
      try {
        fn(trials);
      } catch (_err) {}
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getTrials() {
    return trials.slice();
  }

  function addTrial(entry) {
    const record = {
      id: "T-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      mode: entry.mode || "Lab 01: Floating & Sinking",
      label: entry.label || "Custom Block",
      fluidId: entry.fluidId || "freshwater",
      fluidName: entry.fluidName || "Freshwater",
      fluidDensity: Number(entry.fluidDensity) || 1000,
      objectDensity: Number(entry.objectDensity) || 0,
      massKg: Number(entry.massKg) || 0,
      displacedLiters: Number(entry.displacedLiters) || 0,
      buoyantForceN: Number(entry.buoyantForceN) || 0,
      weightN: Number(entry.weightN) || 0,
      status: entry.status || "floating",
      notes: entry.notes || ""
    };

    trials.unshift(record);
    saveToStorage();
    notify();
    return record;
  }

  function deleteTrial(id) {
    trials = trials.filter((t) => t.id !== id);
    saveToStorage();
    notify();
  }

  function clearTrials() {
    trials = [];
    saveToStorage();
    notify();
  }

  /** Seed 9 representative trials across all three Row-3 Archimedes' Principle labs */
  function seedSampleData() {
    const P = Archimetrics.Physics;
    const samples = [
      // Lab 01: Floating & Sinking
      { mode: "Lab 01: Floating & Sinking", label: "Pine Wood (10 L)", massKg: 5.0, volumeLiters: 10, fluidId: "freshwater", imm: null },
      { mode: "Lab 01: Floating & Sinking", label: "Ice Block (12 L)", massKg: 11.0, volumeLiters: 12, fluidId: "freshwater", imm: null },
      { mode: "Lab 01: Floating & Sinking", label: "Neutral Test (10 L)", massKg: 10.0, volumeLiters: 10, fluidId: "freshwater", imm: null },
      // Lab 02: Apparent Weight & Eureka Overflow
      { mode: "Lab 02: Apparent Weight", label: "Aluminum @ 50% (10 L)", massKg: 27.0, volumeLiters: 10, fluidId: "freshwater", imm: 0.5 },
      { mode: "Lab 02: Apparent Weight", label: "Aluminum @ 100% (10 L)", massKg: 27.0, volumeLiters: 10, fluidId: "freshwater", imm: 1.0 },
      { mode: "Lab 02: Apparent Weight", label: "Clay Brick @ 100% (14 L)", massKg: 25.2, volumeLiters: 14, fluidId: "seawater", imm: 1.0 },
      // Lab 03: Fluid Density & Mystery Lab
      { mode: "Lab 03: Density & Mystery", label: "Oak in Oil (16 L)", massKg: 12.0, volumeLiters: 16, fluidId: "oil", imm: null },
      { mode: "Lab 03: Density & Mystery", label: "HDPE in Seawater (18 L)", massKg: 17.1, volumeLiters: 18, fluidId: "seawater", imm: null },
      { mode: "Lab 03: Density & Mystery", label: "Brick in Glycerin (15 L)", massKg: 27.0, volumeLiters: 15, fluidId: "glycerin", imm: null }
    ];

    samples.forEach((s) => {
      const fluid = P.FLUIDS[s.fluidId];
      const res = P.calculateBuoyancy({
        massKg: s.massKg,
        volumeLiters: s.volumeLiters,
        fluidDensity: fluid.density,
        immersionFraction: s.imm
      });
      addTrial({
        mode: s.mode,
        label: s.label,
        fluidId: fluid.id,
        fluidName: fluid.name,
        fluidDensity: fluid.density,
        objectDensity: res.objectDensity,
        massKg: res.massKg,
        displacedLiters: res.displacedVolumeLiters,
        buoyantForceN: res.buoyantForceN,
        weightN: res.weightN,
        status: res.status,
        notes:
          s.imm !== null
            ? `W_app = ${res.apparentWeightN.toFixed(1)} N (${res.submergedPercent.toFixed(0)}% immersed)`
            : `${res.submergedPercent.toFixed(1)}% submerged`
      });
    });
  }

  function computeSummary(list) {
    const items = list || trials;
    const counts = { floating: 0, neutral: 0, sinking: 0 };
    const fluidSet = new Set();
    const modeSet = new Set();
    let maxBuoyantN = 0;

    items.forEach((t) => {
      if (counts[t.status] !== undefined) counts[t.status] += 1;
      fluidSet.add(t.fluidName);
      modeSet.add(t.mode);
      if (t.buoyantForceN > maxBuoyantN) maxBuoyantN = t.buoyantForceN;
    });

    return {
      total: items.length,
      fluidsTested: fluidSet.size,
      modesTested: modeSet.size,
      maxBuoyantN,
      counts
    };
  }

  function exportCSV(list) {
    const items = list || trials;
    if (!items.length) return false;

    const headers = [
      "Trial ID", "Time", "Lab Environment", "Object / Scenario", "Fluid",
      "Fluid Density (kg/m3)", "Object Density (kg/m3)", "Mass (kg)",
      "Displaced Volume (L)", "Buoyant Force (N)", "Weight (N)", "Behavior", "Notes"
    ];

    const escapeCell = (val) => {
      const str = String(val ?? "");
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const rows = items.map((t) => [
      t.id, t.timestamp, t.mode, t.label, t.fluidName,
      t.fluidDensity.toFixed(1), t.objectDensity.toFixed(1), t.massKg.toFixed(2),
      t.displacedLiters.toFixed(2), t.buoyantForceN.toFixed(2), t.weightN.toFixed(2),
      t.status, t.notes
    ]);

    const csv = [headers, ...rows].map((r) => r.map(escapeCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `archimetrics-trials-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  }

  Archimetrics.Store = {
    subscribe,
    getTrials,
    addTrial,
    deleteTrial,
    clearTrials,
    seedSampleData,
    computeSummary,
    exportCSV
  };
})(window);
