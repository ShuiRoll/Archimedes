/**
 * ============================================================================
 * Archimetrics — Shared Experiment Store & CSV Exporter (js/store.js)
 * ============================================================================
 * Persists recorded trials across Mode 1, Mode 2, and Mode 3 in localStorage.
 * Any mode can record a trial by calling:
 *   Archimetrics.Store.addTrial({ mode, label, fluidId, fluidName, fluidDensity,
 *     objectDensity, massKg, displacedLiters, buoyantForceN, weightN, status, notes })
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});
  const STORAGE_KEY = "archimetrics_trials_v1";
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
    } catch (_err) {
      // Gracefully ignore storage quota / privacy mode errors
    }
  }

  function notify() {
    listeners.forEach((fn) => {
      try {
        fn(trials);
      } catch (_err) {
        // Isolate subscriber errors
      }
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
      mode: entry.mode || "Mode 1: Floating & Sinking",
      label: entry.label || "Custom Object",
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

  /** Seed a realistic multi-fluid demonstration dataset for quick analytics testing */
  function seedSampleData() {
    const P = Archimetrics.Physics;
    const samples = [
      { label: "Pine Wood (10 L)", massKg: 5.0, volumeLiters: 10, fluidId: "freshwater" },
      { label: "Oak Wood (12 L)", massKg: 9.0, volumeLiters: 12, fluidId: "freshwater" },
      { label: "Ice Block (15 L)", massKg: 13.75, volumeLiters: 15, fluidId: "seawater" },
      { label: "Neutral Test (10 L)", massKg: 10.0, volumeLiters: 10, fluidId: "freshwater" },
      { label: "Clay Brick (8 L)", massKg: 14.4, volumeLiters: 8, fluidId: "oil" },
      { label: "Aluminum (10 L)", massKg: 27.0, volumeLiters: 10, fluidId: "seawater" },
      { label: "HDPE Plastic (18 L)", massKg: 17.1, volumeLiters: 18, fluidId: "oil" },
      { label: "Cork Block (16 L)", massKg: 3.84, volumeLiters: 16, fluidId: "glycerin" }
    ];

    samples.forEach((s) => {
      const fluid = P.FLUIDS[s.fluidId];
      const res = P.calculateBuoyancy({
        massKg: s.massKg,
        volumeLiters: s.volumeLiters,
        fluidDensity: fluid.density
      });
      addTrial({
        mode: "Mode 1: Floating & Sinking",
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
        notes: `${res.submergedPercent.toFixed(1)}% submerged`
      });
    });
  }

  /** Compute summary KPIs across any trial subset */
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

  /** Export recorded trials to a downloadable CSV file */
  function exportCSV(list) {
    const items = list || trials;
    if (!items.length) return false;

    const headers = [
      "Trial ID",
      "Time",
      "Mode",
      "Object / Scenario",
      "Fluid",
      "Fluid Density (kg/m3)",
      "Object Density (kg/m3)",
      "Mass (kg)",
      "Displaced Volume (L)",
      "Buoyant Force (N)",
      "Weight (N)",
      "Behavior",
      "Notes"
    ];

    const escapeCell = (val) => {
      const str = String(val ?? "");
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const rows = items.map((t) => [
      t.id,
      t.timestamp,
      t.mode,
      t.label,
      t.fluidName,
      t.fluidDensity.toFixed(1),
      t.objectDensity.toFixed(1),
      t.massKg.toFixed(2),
      t.displacedLiters.toFixed(2),
      t.buoyantForceN.toFixed(2),
      t.weightN.toFixed(2),
      t.status,
      t.notes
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
