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
  let lastModeId = "mode1";
  let mountedModeId = null;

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

  /** Download any <canvas> element as a high-DPI PNG image for reports */
  function saveCanvasPNG(canvas, filename) {
    if (!canvas || typeof canvas.toDataURL !== "function") return;
    try {
      const link = document.createElement("a");
      link.download = filename || `archimetrics-${Date.now()}.png`;
      link.href = canvas.toDataURL("image/png");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast(`Saved PNG snapshot: ${link.download}`);
    } catch (_err) {
      showToast("Unable to export canvas snapshot in this browser.");
    }
  }

  Archimetrics.saveCanvasPNG = saveCanvasPNG;

  function updateTrialBadges(trials) {
    const count = trials.length;
    ["nav-trial-count", "home-trial-count", "sim-trial-count"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = count;
    });
  }

  function unmountActiveMode() {
    if (mountedModeId && Archimetrics.Modes && Archimetrics.Modes[mountedModeId]) {
      try {
        Archimetrics.Modes[mountedModeId].unmount();
      } catch (_err) {
        // Guard against teardown errors
      }
    }
    mountedModeId = null;
    const mountEl = document.getElementById("simulation-mount");
    if (mountEl) mountEl.innerHTML = "";
  }

  function switchView(viewName, targetModeId) {
    activeView = viewName;

    document.querySelectorAll(".view").forEach((sec) => {
      sec.classList.toggle("is-active", sec.id === `view-${viewName}`);
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.nav === viewName);
    });

    if (viewName === "simulations") {
      const desired = targetModeId || lastModeId || "mode1";
      if (mountedModeId !== desired) {
        switchMode(desired);
      }
    } else {
      // Stop animation loops & global keyboard/pointer listeners when leaving Simulations
      unmountActiveMode();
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

    if (mountedModeId === modeId) return;

    unmountActiveMode();

    lastModeId = modeId;
    mountedModeId = modeId;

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
        switchView("simulations", btn.dataset.launchMode);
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

    // Wire minimalist About & References footer dialogs
    const wireDialog = (btnId, dialogId) => {
      const btn = document.getElementById(btnId);
      const dlg = document.getElementById(dialogId);
      if (!btn || !dlg) return;
      btn.addEventListener("click", () => {
        if (typeof dlg.showModal === "function") dlg.showModal();
        else dlg.setAttribute("open", "");
      });
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    };
    wireDialog("footer-btn-about", "dialog-about");
    wireDialog("footer-btn-refs", "dialog-refs");

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dlg = document.getElementById(btn.dataset.closeDialog);
        if (dlg && typeof dlg.close === "function") dlg.close();
      });
    });
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
