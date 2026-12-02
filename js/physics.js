/**
 * ============================================================================
 * Archimetrics — Shared Archimedes' Principle Physics Engine (js/physics.js)
 * ============================================================================
 * Single source of truth for all three Row-3 Archimedes' Principle Labs:
 *   - Lab 01: Floating & Sinking Laboratory (equilibrium & water displacement)
 *   - Lab 02: Apparent Weight & Eureka Overflow Lab (W - W_app = F_b = W_disp)
 *   - Lab 03: Fluid Density & Mystery Material Lab (rho_o = m / V across fluids)
 *
 * Core Equations (SI Units):
 *   1. Object Density:          rho_o = m / V                      [kg/m^3]
 *   2. Object Weight:           W     = m * g                      [N]
 *   3. Buoyant Force:           F_b   = rho_f * g * V_d            [N]
 *   4. Net Vertical Force:      F_net = F_b - W                    [N] (in fluid, ignoring drag)
 *   5. Submerged Fraction:      V_sub / V = min(1, rho_o / rho_f)  [dimensionless]
 *   6. Apparent Weight:         W_app = max(0, W - F_b)            [N] (suspended spring scale)
 *   7. Displaced Fluid Weight:  W_disp = rho_f * g * V_d = F_b     [N]
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  /** Standard gravitational accelerations (m/s^2) */
  const GRAVITY_PRESETS = {
    earth: { id: "earth", name: "Earth", g: 9.81 },
    moon: { id: "moon", name: "Moon", g: 1.62 },
    mars: { id: "mars", name: "Mars", g: 3.72 }
  };

  /** Reference laboratory fluid catalog (density in kg/m^3) */
  const FLUIDS = {
    freshwater: {
      id: "freshwater",
      name: "Freshwater",
      density: 1000,
      surfaceColor: "rgba(56, 189, 248, 0.45)",
      deepColor: "rgba(2, 132, 199, 0.72)",
      strokeColor: "#38bdf8",
      chartColor: "#38bdf8"
    },
    seawater: {
      id: "seawater",
      name: "Seawater",
      density: 1025,
      surfaceColor: "rgba(45, 212, 191, 0.46)",
      deepColor: "rgba(15, 118, 110, 0.74)",
      strokeColor: "#2dd4bf",
      chartColor: "#2dd4bf"
    },
    oil: {
      id: "oil",
      name: "Vegetable Oil",
      density: 850,
      surfaceColor: "rgba(251, 191, 36, 0.44)",
      deepColor: "rgba(217, 119, 6, 0.68)",
      strokeColor: "#fbbf24",
      chartColor: "#fbbf24"
    },
    glycerin: {
      id: "glycerin",
      name: "Glycerin",
      density: 1260,
      surfaceColor: "rgba(167, 139, 250, 0.44)",
      deepColor: "rgba(109, 40, 217, 0.68)",
      strokeColor: "#a78bfa",
      chartColor: "#a78bfa"
    },
    custom: {
      id: "custom",
      name: "Custom Fluid",
      density: 1100,
      surfaceColor: "rgba(129, 140, 248, 0.44)",
      deepColor: "rgba(67, 56, 202, 0.7)",
      strokeColor: "#818cf8",
      chartColor: "#818cf8"
    }
  };

  /** Reference solid materials (density in kg/m^3) for presets & Mystery Lab */
  const MATERIALS = [
    { id: "cork", name: "Cork", density: 240, color: "#d4a373", stroke: "#8a5a2b", texture: "speckled" },
    { id: "pine", name: "Pine Wood", density: 500, color: "#e0a96d", stroke: "#9c6632", texture: "wood" },
    { id: "oak", name: "Oak Wood", density: 750, color: "#b07d52", stroke: "#6b4423", texture: "wood" },
    { id: "ice", name: "Ice Block", density: 917, color: "#bae6fd", stroke: "#38bdf8", texture: "gloss" },
    { id: "hdpe", name: "HDPE Plastic", density: 950, color: "#fb923c", stroke: "#c2410c", texture: "matte" },
    { id: "brick", name: "Clay Brick", density: 1800, color: "#d95d4e", stroke: "#8f251b", texture: "speckled" },
    { id: "aluminum", name: "Aluminum", density: 2700, color: "#cbd5e1", stroke: "#64748b", texture: "metal" },
    { id: "iron", name: "Iron / Steel", density: 7870, color: "#64748b", stroke: "#334155", texture: "metal" }
  ];

  function litersToM3(liters) {
    return liters / 1000;
  }

  function m3ToLiters(m3) {
    return m3 * 1000;
  }

  /**
   * Core Archimedes' Principle solver used by Labs 01, 02, and 03.
   */
  function calculateBuoyancy(params) {
    const massKg = Math.max(0.01, Number(params.massKg) || 1);
    const volumeLiters = Math.max(0.1, Number(params.volumeLiters) || 1);
    const fluidDensity = Math.max(100, Number(params.fluidDensity) || 1000);
    const gravity = Math.max(0.1, Number(params.gravity) || 9.81);

    const volumeM3 = litersToM3(volumeLiters);
    const objectDensity = massKg / volumeM3;
    const weightN = massKg * gravity;
    const maxBuoyantForceN = fluidDensity * gravity * volumeM3;

    const relativeDiff = Math.abs(objectDensity - fluidDensity) / fluidDensity;
    let status = "floating";
    if (relativeDiff <= 0.005) {
      status = "neutral";
    } else if (objectDensity > fluidDensity) {
      status = "sinking";
    }

    const eqSubmergedFraction =
      status === "floating" ? Math.min(1, objectDensity / fluidDensity) : 1;

    const hasOverride =
      typeof params.immersionFraction === "number" && !Number.isNaN(params.immersionFraction);
    const activeFraction = hasOverride
      ? Math.max(0, Math.min(1, params.immersionFraction))
      : eqSubmergedFraction;

    const displacedVolumeM3 = volumeM3 * activeFraction;
    const displacedVolumeLiters = m3ToLiters(displacedVolumeM3);
    const displacedMassKg = fluidDensity * displacedVolumeM3;

    const buoyantForceN = fluidDensity * gravity * displacedVolumeM3;
    const displacedFluidWeightN = buoyantForceN;
    const netForceInFluidN = buoyantForceN - weightN;
    const netForceFullySubmergedN = maxBuoyantForceN - weightN;
    const floorNormalForceN =
      !hasOverride && status === "sinking" ? Math.max(0, weightN - maxBuoyantForceN) : 0;

    const apparentWeightN = Math.max(0, weightN - buoyantForceN);
    const scaleStringSlack = buoyantForceN >= weightN - 1e-6;

    return {
      massKg,
      volumeLiters,
      volumeM3,
      fluidDensity,
      gravity,
      objectDensity,
      weightN,
      maxBuoyantForceN,
      buoyantForceN,
      displacedVolumeM3,
      displacedVolumeLiters,
      displacedMassKg,
      displacedFluidWeightN,
      submergedFraction: activeFraction,
      submergedPercent: activeFraction * 100,
      eqSubmergedFraction,
      netForceInFluidN,
      netForceFullySubmergedN,
      floorNormalForceN,
      apparentWeightN,
      scaleStringSlack,
      status
    };
  }

  function interpretBuoyancy(result, fluidName, rigMode) {
    const rhoO = result.objectDensity.toFixed(1);
    const rhoF = result.fluidDensity.toFixed(0);
    const fb = result.buoyantForceN.toFixed(2);
    const w = result.weightN.toFixed(2);
    const vd = result.displacedVolumeLiters.toFixed(2);

    if (rigMode === "scale") {
      if (result.scaleStringSlack) {
        return (
          `At ${result.submergedPercent.toFixed(0)}% immersion in ${fluidName}, the upward buoyant force ` +
          `(${fb} N) already supports the object's weight (${w} N). The spring scale reads 0.00 N because the string goes slack.`
        );
      }
      return (
        `Lowering the object to ${result.submergedPercent.toFixed(0)}% immersion displaces ${vd} L of ${fluidName} ` +
        `(weight = ${fb} N), reducing the spring scale from ${w} N in air to an apparent weight of ${result.apparentWeightN.toFixed(2)} N.`
      );
    }

    if (result.status === "floating") {
      return (
        `Floats: Object density (${rhoO} kg/m³) is lower than ${fluidName} (${rhoF} kg/m³). ` +
        `At equilibrium, ${result.submergedPercent.toFixed(1)}% is submerged, displacing ${vd} L of fluid whose weight (${fb} N) balances Weight (${w} N).`
      );
    }

    if (result.status === "neutral") {
      return (
        `Neutral Buoyancy: Object density (${rhoO} kg/m³) matches ${fluidName} (${rhoF} kg/m³). ` +
        `When fully submerged, displaced fluid weight (${fb} N) equals Weight (${w} N), so it stays suspended.`
      );
    }

    return (
      `Sinks: Object density (${rhoO} kg/m³) exceeds ${fluidName} (${rhoF} kg/m³). ` +
      `Even at 100% submersion (${vd} L displaced), maximum buoyant force (${fb} N) is less than Weight (${w} N), leaving a floor normal force of ${result.floorNormalForceN.toFixed(2)} N at rest.`
    );
  }

  /** Shared Web Audio synthesizer (zero external audio files) */
  const SoundFX = (() => {
    let ac = null;
    function getCtx() {
      if (!ac) {
        const Ctx = global.AudioContext || global.webkitAudioContext;
        if (Ctx) ac = new Ctx();
      }
      if (ac && ac.state === "suspended") ac.resume().catch(() => {});
      return ac;
    }

    function playSplash(intensity) {
      const ctx = getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const dur = 0.2;
      const size = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, size, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (size * 0.35));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(520 + intensity * 380, now);
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.min(0.22, 0.05 + intensity * 0.14), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    }

    function playChime(isSuccess) {
      const ctx = getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = isSuccess ? [523.25, 659.25, 783.99] : [300, 230];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isSuccess ? "triangle" : "sawtooth";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.08, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.25);
      });
    }

    return { playSplash, playChime };
  })();

  Archimetrics.Physics = {
    GRAVITY_PRESETS,
    FLUIDS,
    MATERIALS,
    litersToM3,
    m3ToLiters,
    calculateBuoyancy,
    interpretBuoyancy
  };
  Archimetrics.SoundFX = SoundFX;
})(window);
