/**
 * ============================================================================
 * Archimetrics — Application Shell & Router (js/app.js)
 * ============================================================================
 * Coordinates navigation between Home, Simulations (Modes 1-3), Analytics,
 * and Learn views, plus shared toast notifications and live trial badges.
 * ============================================================================
 */
(function (global) {
  "use strict";

  const Archimetrics = (global.Archimetrics = global.Archimetrics || {});

  let activeView = "home";
  let activeModeId = null;

  /** Display a short non-blocking toast notification */
  function showToast(message) {
    const host = document.getElementById("toast-container");
    if (!host) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    host.appendChild(el);
    global.setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      global.setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  Archimetrics.showToast = showToast;

  function updateTrialBadges(trials) {
    const count = trials.length;
    ["nav-trial-count", "home-trial-count", "sim-trial-count"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = count;
    });
  }

  function switchView(viewName) {
    activeView = viewName;

    document.querySelectorAll(".view").forEach((sec) => {
      sec.classList.toggle("is-active", sec.id === `view-${viewName}`);
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.nav === viewName);
    });

    if (viewName === "simulations" && !activeModeId) {
      switchMode("mode1");
    }

    if (viewName === "analytics") {
      // Wait one frame so canvas containers have visible layout dimensions
      global.requestAnimationFrame(() => Archimetrics.Analytics.refresh());
    }
  }

  function switchMode(modeId) {
    const mountEl = document.getElementById("simulation-mount");
    if (!mountEl) return;

    const nextMode = Archimetrics.Modes && Archimetrics.Modes[modeId];
    if (!nextMode) return;

    if (activeModeId && Archimetrics.Modes[activeModeId]) {
      try {
        Archimetrics.Modes[activeModeId].unmount();
      } catch (_err) {
        // Guard against teardown errors
      }
    }

    activeModeId = modeId;

    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const isActive = tab.dataset.mode === modeId;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    nextMode.mount(mountEl);
  }

  function bootstrap() {
    // Initialize static views
    Archimetrics.Analytics.init(document.getElementById("analytics-mount"));
    Archimetrics.Learn.init(document.getElementById("learn-mount"));

    // Wire top-level nav buttons
    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.nav));
    });

    // Wire Home launch buttons directly into specific modes
    document.querySelectorAll("[data-launch-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modeId = btn.dataset.launchMode;
        switchView("simulations");
        switchMode(modeId);
      });
    });

    // Wire simulation mode tabs
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchMode(tab.dataset.mode));
    });

    // Subscribe trial counter badges to shared Store
    Archimetrics.Store.subscribe(updateTrialBadges);
    updateTrialBadges(Archimetrics.Store.getTrials());

    // Redraw analytics charts cleanly on window resize
    global.addEventListener("resize", () => {
      if (activeView === "analytics") {
        Archimetrics.Analytics.refresh();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
