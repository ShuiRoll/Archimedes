/**
 * ============================================================================
 * Archimetrics — Shared Archimedes' Principle Physics Engine (js/physics.js)
 * ============================================================================
 * Single source of truth for all buoyancy calculations across:
 *   - Mode 1: Floating & Sinking / Apparent Weight / Mystery Material Lab
 *   - Mode 2: Ship & Cargo Loading (Teammate module)
 *   - Mode 3: Submarine Buoyancy (Teammate module)
 *
 * Core Equations (SI Units):
 *   1. Object Density:          rho_o = m / V                      [kg/m^3]
 *   2. Object Weight:           W     = m * g                      [N]
 *   3. Buoyant Force:           F_b   = rho_f * g * V_d            [N]
 *   4. Net Vertical Force:      F_net = F_b - W                    [N] (in fluid, ignoring drag)
 *   5. Submerged Fraction:      V_sub / V = min(1, rho_o / rho_f)  [dimensionless]
 *   6. Apparent Weight:         W_app = max(0, W - F_b)            [N] (on suspended spring scale)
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

  /** Reference fluid catalog (density in kg/m^3) */
  const FLUIDS = {
    freshwater: {
      id: "freshwater",
      name: "Freshwater",
      density: 1000,
      surfaceColor: "rgba(56, 189, 248, 0.58)",
      deepColor: "rgba(2, 132, 199, 0.78)",
      strokeColor: "#0284c7",
      chartColor: "#0284c7"
    },
    seawater: {
      id: "seawater",
      name: "Seawater",
      density: 1025,
      surfaceColor: "rgba(20, 184, 166, 0.62)",
      deepColor: "rgba(15, 118, 110, 0.84)",
      strokeColor: "#0f766e",
      chartColor: "#0f766e"
    },
    oil: {
      id: "oil",
      name: "Vegetable Oil",
      density: 850,
      surfaceColor: "rgba(251, 191, 36, 0.56)",
      deepColor: "rgba(217, 119, 6, 0.74)",
      strokeColor: "#d97706",
      chartColor: "#d97706"
    },
    glycerin: {
      id: "glycerin",
      name: "Glycerin",
      density: 1260,
      surfaceColor: "rgba(167, 139, 250, 0.52)",
      deepColor: "rgba(109, 40, 217, 0.70)",
      strokeColor: "#7c3aed",
      chartColor: "#7c3aed"
    },
    custom: {
      id: "custom",
      name: "Custom Fluid",
      density: 1100,
      surfaceColor: "rgba(99, 102, 241, 0.52)",
      deepColor: "rgba(55, 48, 163, 0.74)",
      strokeColor: "#4f46e5",
      chartColor: "#4f46e5"
    }
  };

  /** Reference solid materials (density in kg/m^3) for presets & Mystery Game */
  const MATERIALS = [
    { id: "cork", name: "Cork", density: 240, color: "#c2956e", stroke: "#7c5636", texture: "speckled" },
    { id: "pine", name: "Pine Wood", density: 500, color: "#d9a066", stroke: "#8a5a2b", texture: "wood" },
    { id: "oak", name: "Oak Wood", density: 750, color: "#a47148", stroke: "#5c3a21", texture: "wood" },
    { id: "ice", name: "Ice Block", density: 917, color: "#bae6fd", stroke: "#38bdf8", texture: "gloss" },
    { id: "hdpe", name: "HDPE Plastic", density: 950, color: "#f97316", stroke: "#c2410c", texture: "matte" },
    { id: "brick", name: "Clay Brick", density: 1800, color: "#b94a3e", stroke: "#7f1d1d", texture: "speckled" },
    { id: "aluminum", name: "Aluminum", density: 2700, color: "#cbd5e1", stroke: "#475569", texture: "metal" },
    { id: "iron", name: "Iron / Steel", density: 7870, color: "#64748b", stroke: "#1e293b", texture: "metal" }
  ];

  /** Convert Liters to cubic meters (1 m^3 = 1000 L) */
  function litersToM3(liters) {
    return liters / 1000;
  }

  /** Convert cubic meters to Liters */
  function m3ToLiters(m3) {
    return m3 * 1000;
  }

  /**
   * Core Archimedes' Principle calculation for Mode 1 (Floating/Sinking & Apparent Weight).
   *
   * @param {Object} params
   * @param {number} params.massKg         Object mass in kg (> 0)
   * @param {number} params.volumeLiters   Object volume in Liters (> 0)
   * @param {number} params.fluidDensity   Fluid density in kg/m^3 (> 0)
   * @param {number} [params.gravity=9.81] Gravitational acceleration in m/s^2
   * @param {number|null} [params.immersionFraction=null]
   *        Optional forced immersion fraction [0..1] (used by Spring Scale mode).
   *        When null, computes natural free-drop equilibrium state.
   */
  function calculateBuoyancy(params) {
    const massKg = Math.max(0.01, Number(params.massKg) || 1);
    const volumeLiters = Math.max(0.1, Number(params.volumeLiters) || 1);
    const fluidDensity = Math.max(100, Number(params.fluidDensity) || 1000);
    const gravity = Math.max(0.1, Number(params.gravity) || 9.81);

    const volumeM3 = litersToM3(volumeLiters);
    const objectDensity = massKg / volumeM3;                  // rho_o = m / V
    const weightN = massKg * gravity;                         // W = m * g
    const maxBuoyantForceN = fluidDensity * gravity * volumeM3; // F_b,max when fully submerged

    // Determine buoyancy regime using a 0.5% tolerance band for neutral buoyancy
    const relativeDiff = Math.abs(objectDensity - fluidDensity) / fluidDensity;
    let status = "floating";
    if (relativeDiff <= 0.005) {
      status = "neutral";
    } else if (objectDensity > fluidDensity) {
      status = "sinking";
    }

    // Natural equilibrium submerged fraction
    const eqSubmergedFraction =
      status === "floating" ? Math.min(1, objectDensity / fluidDensity) : 1;

    // Active immersion fraction (either user-controlled on spring scale, or equilibrium)
    const hasOverride =
      typeof params.immersionFraction === "number" && !Number.isNaN(params.immersionFraction);
    const activeFraction = hasOverride
      ? Math.max(0, Math.min(1, params.immersionFraction))
      : eqSubmergedFraction;

    const displacedVolumeM3 = volumeM3 * activeFraction;
    const displacedVolumeLiters = m3ToLiters(displacedVolumeM3);
    const displacedMassKg = fluidDensity * displacedVolumeM3;

    // F_b = rho_f * g * V_d = weight of displaced fluid
    const buoyantForceN = fluidDensity * gravity * displacedVolumeM3;
    const displacedFluidWeightN = buoyantForceN;

    // Net vertical force if freely immersed at activeFraction (ignoring drag / contact)
    const netForceInFluidN = buoyantForceN - weightN;

    // Initial net force when fully submerged (determines rise vs sink tendency)
    const netForceFullySubmergedN = maxBuoyantForceN - weightN;

    // Normal force from tank floor when resting on bottom (sinking objects only)
    const floorNormalForceN =
      !hasOverride && status === "sinking" ? Math.max(0, weightN - maxBuoyantForceN) : 0;

    // Apparent weight when suspended on a spring scale (string goes slack at 0 N if F_b >= W)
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
      status // "floating" | "neutral" | "sinking"
    };
  }

  /**
   * Shared physics hook for Mode 2 (Ship & Cargo Loading — Teammate Module).
   * Models a hollow hull with fixed outer volume and a Plimsoll safe-draft threshold.
   */
  function calculateShipBuoyancy(params) {
    const hullMassKg = Math.max(100, Number(params.hullMassKg) || 12000);
    const cargoMassKg = Math.max(0, Number(params.cargoMassKg) || 0);
    const hullVolumeM3 = Math.max(1, Number(params.hullVolumeM3) || 40);
    const safeDraftLimit = Number(params.safeDraftLimit) || 0.85;
    const fluidDensity = Math.max(100, Number(params.fluidDensity) || 1025);
    const gravity = Number(params.gravity) || 9.81;

    const totalMassKg = hullMassKg + cargoMassKg;
    const avgDensity = totalMassKg / hullVolumeM3;
    const weightN = totalMassKg * gravity;
    const maxBuoyantForceN = fluidDensity * gravity * hullVolumeM3;

    const flooded = avgDensity >= fluidDensity;
    const draftFraction = flooded ? 1 : avgDensity / fluidDensity;
    const overSafeLimit = !flooded && draftFraction > safeDraftLimit;

    const displacedVolumeM3 = flooded ? hullVolumeM3 : totalMassKg / fluidDensity;
    const buoyantForceN = fluidDensity * gravity * displacedVolumeM3;
    const maxSafeTotalMassKg = fluidDensity * hullVolumeM3 * safeDraftLimit;
    const remainingSafeCargoKg = Math.max(0, maxSafeTotalMassKg - totalMassKg);

    return {
      totalMassKg,
      hullVolumeM3,
      avgDensity,
      fluidDensity,
      weightN,
      buoyantForceN,
      maxBuoyantForceN,
      displacedVolumeM3,
      displacedVolumeLiters: m3ToLiters(displacedVolumeM3),
      draftFraction,
      draftPercent: draftFraction * 100,
      overSafeLimit,
      flooded,
      remainingSafeCargoKg,
      status: flooded ? "sinking" : "floating"
    };
  }

  /**
   * Shared physics hook for Mode 3 (Submarine Buoyancy — Teammate Module).
   * Fixed outer hull volume; adding/venting ballast water changes total mass.
   */
  function calculateSubmarineBuoyancy(params) {
    const dryMassKg = Math.max(100, Number(params.dryMassKg) || 18000);
    const ballastMassKg = Math.max(0, Number(params.ballastMassKg) || 0);
    const hullVolumeM3 = Math.max(1, Number(params.hullVolumeM3) || 22);
    const fluidDensity = Math.max(100, Number(params.fluidDensity) || 1025);
    const gravity = Number(params.gravity) || 9.81;

    const totalMassKg = dryMassKg + ballastMassKg;
    const avgDensity = totalMassKg / hullVolumeM3;
    const weightN = totalMassKg * gravity;
    const buoyantForceN = fluidDensity * gravity * hullVolumeM3; // Fully submerged hull
    const netForceN = buoyantForceN - weightN;
    const neutralBallastKg = Math.max(0, fluidDensity * hullVolumeM3 - dryMassKg);

    const relativeDiff = Math.abs(avgDensity - fluidDensity) / fluidDensity;
    let status = "floating";
    if (relativeDiff <= 0.005) {
      status = "neutral";
    } else if (avgDensity > fluidDensity) {
      status = "sinking";
    }

    return {
      totalMassKg,
      dryMassKg,
      ballastMassKg,
      neutralBallastKg,
      hullVolumeM3,
      avgDensity,
      fluidDensity,
      weightN,
      buoyantForceN,
      netForceN,
      displacedVolumeM3: hullVolumeM3,
      displacedVolumeLiters: m3ToLiters(hullVolumeM3),
      status
    };
  }

  /** Generate clear physics interpretation text for Mode 1 results */
  function interpretBuoyancy(result, fluidName, subMode) {
    const rhoO = result.objectDensity.toFixed(1);
    const rhoF = result.fluidDensity.toFixed(0);
    const fb = result.buoyantForceN.toFixed(2);
    const w = result.weightN.toFixed(2);
    const vd = result.displacedVolumeLiters.toFixed(2);

    if (subMode === "scale") {
      if (result.scaleStringSlack) {
        return (
          `At ${result.submergedPercent.toFixed(0)}% immersion in ${fluidName}, the upward buoyant force ` +
          `(${fb} N) already supports the object's weight (${w} N). The spring scale reads 0.00 N because the string goes slack and the object floats independently.`
        );
      }
      return (
        `Lowering the object to ${result.submergedPercent.toFixed(0)}% immersion displaces ${vd} L of ${fluidName} ` +
        `(weight = ${fb} N). This upward buoyant force reduces the spring scale reading from ${w} N in air to an apparent weight of ${result.apparentWeightN.toFixed(2)} N.`
      );
    }

    if (result.status === "floating") {
      return (
        `Floats: The object's density (${rhoO} kg/m³) is lower than ${fluidName} (${rhoF} kg/m³). ` +
        `At equilibrium, ${result.submergedPercent.toFixed(1)}% of its volume is submerged, displacing ${vd} L of fluid whose weight (${fb} N) exactly balances the object's weight (${w} N).`
      );
    }

    if (result.status === "neutral") {
      return (
        `Neutral Buoyancy: The object's density (${rhoO} kg/m³) matches ${fluidName} (${rhoF} kg/m³). ` +
        `When fully submerged, the buoyant force (${fb} N) equals the object's weight (${w} N), so it stays suspended at any depth with zero net vertical force.`
      );
    }

    return (
      `Sinks: The object's density (${rhoO} kg/m³) exceeds ${fluidName} (${rhoF} kg/m³). ` +
      `Even when 100% submerged (${vd} L displaced), the maximum buoyant force (${fb} N) is less than the object's weight (${w} N), leaving a downward net force of ${Math.abs(result.netForceFullySubmergedN).toFixed(2)} N while sinking (and ${result.floorNormalForceN.toFixed(2)} N normal force once resting on the tank floor).`
    );
  }

  Archimetrics.Physics = {
    GRAVITY_PRESETS,
    FLUIDS,
    MATERIALS,
    litersToM3,
    m3ToLiters,
    calculateBuoyancy,
    calculateShipBuoyancy,
    calculateSubmarineBuoyancy,
    interpretBuoyancy
  };
})(window);
