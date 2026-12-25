/* Shared PWA Shell Runtime
 * - Redirects accidental HTTP visits on ammars.me / github.io to HTTPS
 * - Keeps Dark/Light theme, Sans/Serif reading font, and A/A+ text scale synced across Hub & all apps
 * - Updates <meta name="theme-color"> dynamically
 * - Mounts the Top App Switcher Bar with unified "Aa" Display Settings menu inside every sub-app
 * - Wires WAI-ARIA tablist arrow-key navigation across module/lesson tabs
 * - Registers the versioned offline-first Service Worker and handles update reload prompt
 * - Triggers crisp canvas redraw after self-hosted fonts finish loading
 */
(function () {
  "use strict";

  // 1. HTTPS enforcement on GitHub Pages custom domain / github.io (required for SW + Android install)
  try {
    if (
      window.location.protocol === "http:" &&
      (window.location.hostname === "ammars.me" ||
        window.location.hostname.endsWith(".ammars.me") ||
        window.location.hostname.endsWith(".github.io"))
    ) {
      window.location.replace(window.location.href.replace(/^http:/, "https:"));
      return;
    }
  } catch (_) {}

  const THEME_KEYS = {
    canonical: "pe-pwa-theme",
    legacy: ["pe-adv-lab-theme", "mosfet-lab-theme"]
  };
  const FONT_KEYS = {
    canonical: "pe-pwa-font",
    legacy: ["pe-adv-lab-font", "mosfet-lab-font"]
  };
  const SCALE_KEY = "pe-pwa-scale";
  const LAST_APP_KEY = "pe-pwa-last-app";
  const META_COLORS = {
    dark: "#0b0e14",
    light: "#eef2f8"
  };

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (_) {}
  }

  function getPreferredTheme() {
    const c = safeGet(THEME_KEYS.canonical);
    if (c === "light" || c === "dark") return c;
    for (const k of THEME_KEYS.legacy) {
      const v = safeGet(k);
      if (v === "light" || v === "dark") return v;
    }
    try {
      if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
        return "light";
      }
    } catch (_) {}
    return "dark";
  }

  function getPreferredFont() {
    const c = safeGet(FONT_KEYS.canonical);
    if (c === "serif" || c === "sans") return c;
    for (const k of FONT_KEYS.legacy) {
      const v = safeGet(k);
      if (v === "serif" || v === "sans") return v;
    }
    return "sans";
  }

  function getPreferredScale() {
    return safeGet(SCALE_KEY) === "normal" ? "normal" : "large";
  }

  function updateMetaThemeColor(mode) {
    const color = mode === "light" ? META_COLORS.light : META_COLORS.dark;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", color);
  }

  function persistTheme(mode) {
    const next = mode === "light" ? "light" : "dark";
    safeSet(THEME_KEYS.canonical, next);
    for (const k of THEME_KEYS.legacy) safeSet(k, next);
    updateMetaThemeColor(next);
  }

  function persistFont(font) {
    const next = font === "serif" ? "serif" : "sans";
    safeSet(FONT_KEYS.canonical, next);
    for (const k of FONT_KEYS.legacy) safeSet(k, next);
  }

  function syncDisplayMenuUI() {
    const root = document.documentElement;
    const theme = root.getAttribute("data-standalone-theme") === "light" ? "light" : "dark";
    const font = root.getAttribute("data-reading-font") === "serif" ? "serif" : "sans";
    const scale = root.getAttribute("data-text-scale") === "large" ? "large" : "normal";

    document.querySelectorAll("[data-pwa-set-theme]").forEach((btn) => {
      const active = btn.getAttribute("data-pwa-set-theme") === theme;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    document.querySelectorAll("[data-pwa-set-font]").forEach((btn) => {
      const active = btn.getAttribute("data-pwa-set-font") === font;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    document.querySelectorAll("[data-pwa-set-scale]").forEach((btn) => {
      const active = btn.getAttribute("data-pwa-set-scale") === scale;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function applyScale(scale, persist) {
    const next = scale === "large" ? "large" : "normal";
    document.documentElement.setAttribute("data-text-scale", next);
    if (persist) safeSet(SCALE_KEY, next);
    document.querySelectorAll("[data-pwa-scale-toggle]").forEach((btn) => {
      const active = next === "large";
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.textContent = active ? "A+" : "A";
      btn.title = active ? "Switch to standard text size" : "Increase reading text size";
    });
    syncDisplayMenuUI();
    // Reflow any canvases inside the lab smoothly
    try { window.dispatchEvent(new Event("resize")); } catch (_) {}
  }

  function applyThemeChoice(mode) {
    const next = mode === "light" ? "light" : "dark";
    const appBtn = document.getElementById(next === "light" ? "theme-btn-light" : "theme-btn-dark");
    if (appBtn) {
      appBtn.click();
    } else {
      const root = document.documentElement;
      root.setAttribute("data-standalone-theme", next);
      root.classList.toggle("light", next === "light");
      root.classList.toggle("dark", next === "dark");
      persistTheme(next);
      try { window.dispatchEvent(new Event("themechange")); } catch (_) {}
    }
    syncDisplayMenuUI();
  }

  function applyFontChoice(font) {
    const next = font === "serif" ? "serif" : "sans";
    const appBtn = document.getElementById(next === "serif" ? "font-btn-serif" : "font-btn-sans");
    if (appBtn) {
      appBtn.click();
    } else {
      document.documentElement.setAttribute("data-reading-font", next);
      persistFont(next);
    }
    syncDisplayMenuUI();
  }

  function syncOfflineAttr() {
    const online = typeof navigator.onLine === "boolean" ? navigator.onLine : true;
    document.documentElement.setAttribute("data-offline", online ? "0" : "1");
    return online;
  }

  // Status & install prompt state
  let swState = "caching"; // "caching" | "ready" | "offline" | "unsupported"
  let deferredInstallPrompt = null;
  let reloadingForSw = false;
  let userRequestedUpdate = false;

  function updateStatusUI() {
    const online = syncOfflineAttr();
    const effective = !online ? "offline" : swState;
    const labels = {
      ready: "Offline ready",
      caching: "Caching…",
      offline: "Offline mode",
      unsupported: online ? "Online" : "Offline"
    };
    document.querySelectorAll("[data-pwa-status]").forEach((el) => {
      el.setAttribute("data-state", effective);
      const txt = el.querySelector(".pwa-status-text");
      if (txt) {
        txt.textContent =
          effective === "offline" && el.classList.contains("pwa-offline-pill")
            ? "Offline"
            : labels[effective] || "Ready";
      }
      el.title = labels[effective] || "Ready";
    });
  }

  function updateInstallButtons() {
    const canInstall = !!deferredInstallPrompt;
    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      btn.classList.toggle("hidden", !canInstall);
    });
  }

  async function triggerInstall() {
    if (!deferredInstallPrompt) return;
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    updateInstallButtons();
    try {
      promptEvent.prompt();
      await promptEvent.userChoice;
    } catch (_) {}
  }

  function showUpdateToast(worker) {
    let toast = document.getElementById("pwa-update-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "pwa-update-toast";
      toast.className = "pwa-update-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.innerHTML =
        '<span>New lab update is ready offline.</span>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
        '  <button type="button" id="pwa-update-reload" class="pwa-install-btn">Reload</button>' +
        '  <button type="button" id="pwa-update-dismiss" class="pwa-scale-btn" aria-label="Dismiss update">&times;</button>' +
        "</div>";
      document.body.appendChild(toast);
    } else {
      toast.classList.remove("hidden");
    }
    const reloadBtn = toast.querySelector("#pwa-update-reload");
    const dismissBtn = toast.querySelector("#pwa-update-dismiss");
    if (reloadBtn) {
      reloadBtn.onclick = () => {
        userRequestedUpdate = true;
        reloadBtn.disabled = true;
        reloadBtn.textContent = "Updating…";
        try { worker.postMessage({ type: "SKIP_WAITING" }); } catch (_) { window.location.reload(); }
      };
    }
    if (dismissBtn) {
      dismissBtn.onclick = () => toast.classList.add("hidden");
    }
  }

  function mountTopbar(appId, rootRel) {
    if (!appId || !window.PE_PWA_CONFIG) return;
    if (document.getElementById("pwa-topbar")) return;

    const cfg = window.PE_PWA_CONFIG;
    const bar = document.createElement("nav");
    bar.id = "pwa-topbar";
    bar.className = "pwa-topbar";
    bar.setAttribute("aria-label", "Lab suite switcher");

    const hubUrl = rootRel + "index.html";
    const pillsHtml = cfg.apps
      .map((app) => {
        const href = rootRel + app.entry;
        const isCurrent = app.id === appId;
        return (
          '<a class="pwa-app-pill" href="' +
          href +
          '"' +
          (isCurrent ? ' aria-current="page"' : "") +
          ">" +
          '<span class="pwa-pill-full">' + app.shortLabel + '</span>' +
          '<span class="pwa-pill-short">' + (app.compactLabel || app.shortLabel) + '</span>' +
          "</a>"
        );
      })
      .join("");

    bar.innerHTML =
      '<div class="pwa-topbar-inner">' +
      '  <div class="pwa-topbar-left">' +
      '    <a class="pwa-brand-link" href="' +
      hubUrl +
      '" title="Back to Power Electronics &amp; DAB Lab Hub">' +
      '      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 15l-5-5 5-5"/></svg>' +
      "      <span>Hub</span>" +
      "    </a>" +
      '    <div class="pwa-app-pills">' +
      pillsHtml +
      "    </div>" +
      "  </div>" +
      '  <div class="pwa-topbar-right">' +
      '    <div class="pwa-display-wrap">' +
      '      <button type="button" id="pwa-display-btn" class="pwa-display-btn" aria-haspopup="true" aria-expanded="false" aria-controls="pwa-display-menu" title="Display settings (Theme, Font, Text Size)">Aa</button>' +
      '      <div id="pwa-display-menu" class="pwa-display-menu hidden" role="region" aria-label="Display settings">' +
      '        <div class="pwa-menu-row">' +
      '          <span class="pwa-menu-label">Theme</span>' +
      '          <div role="group" aria-label="Color theme" class="theme-switch">' +
      '            <button type="button" class="theme-switch-btn" data-pwa-set-theme="dark" aria-pressed="true">Dark</button>' +
      '            <button type="button" class="theme-switch-btn" data-pwa-set-theme="light" aria-pressed="false">Light</button>' +
      '          </div>' +
      '        </div>' +
      '        <div class="pwa-menu-row">' +
      '          <span class="pwa-menu-label">Font</span>' +
      '          <div role="group" aria-label="Reading typeface" class="theme-switch">' +
      '            <button type="button" class="theme-switch-btn" data-pwa-set-font="sans" aria-pressed="true">Sans</button>' +
      '            <button type="button" class="theme-switch-btn" data-pwa-set-font="serif" aria-pressed="false"><span class="font-serif-preview">Serif</span></button>' +
      '          </div>' +
      '        </div>' +
      '        <div class="pwa-menu-row">' +
      '          <span class="pwa-menu-label">Text Size</span>' +
      '          <div role="group" aria-label="Text size" class="theme-switch">' +
      '            <button type="button" class="theme-switch-btn active" data-pwa-set-scale="large" aria-pressed="true">A+</button>' +
      '            <button type="button" class="theme-switch-btn" data-pwa-set-scale="normal" aria-pressed="false">A</button>' +
      '          </div>' +
      '        </div>' +
      '        <div class="pwa-menu-status" data-pwa-status data-state="caching" role="status" aria-live="polite"><span class="pwa-status-dot" aria-hidden="true"></span><span class="pwa-status-text">Caching…</span></div>' +
      '      </div>' +
      '    </div>' +
      '    <span class="pwa-status-pill pwa-offline-pill" data-pwa-status data-state="caching" role="status" aria-live="polite"><span class="pwa-status-dot" aria-hidden="true"></span><span class="pwa-status-text">Offline</span></span>' +
      '    <button type="button" class="pwa-install-btn hidden" data-pwa-install>Install</button>' +
      "  </div>" +
      "</div>";

    // Insert right after skip-link if present so skip-link stays first focus stop
    const skip = document.querySelector("body > .skip-link");
    if (skip && skip.nextSibling) {
      document.body.insertBefore(bar, skip.nextSibling);
    } else if (skip) {
      document.body.appendChild(bar);
    } else {
      document.body.insertBefore(bar, document.body.firstChild);
    }

    const dispBtn = document.getElementById("pwa-display-btn");
    const dispMenu = document.getElementById("pwa-display-menu");
    const dispWrap = bar.querySelector(".pwa-display-wrap");
    function setMenuOpen(open) {
      if (!dispBtn || !dispMenu) return;
      dispMenu.classList.toggle("hidden", !open);
      dispBtn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (dispBtn && dispMenu) {
      dispBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        syncDisplayMenuUI();
        setMenuOpen(dispBtn.getAttribute("aria-expanded") !== "true");
      });
      document.addEventListener("click", (e) => {
        if (e.isTrusted && dispWrap && !dispWrap.contains(e.target)) setMenuOpen(false);
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && dispBtn.getAttribute("aria-expanded") === "true") {
          setMenuOpen(false);
          dispBtn.focus();
        }
      });
      dispMenu.querySelectorAll("[data-pwa-set-theme]").forEach((b) => {
        b.addEventListener("click", () => applyThemeChoice(b.getAttribute("data-pwa-set-theme")));
      });
      dispMenu.querySelectorAll("[data-pwa-set-font]").forEach((b) => {
        b.addEventListener("click", () => applyFontChoice(b.getAttribute("data-pwa-set-font")));
      });
      dispMenu.querySelectorAll("[data-pwa-set-scale]").forEach((b) => {
        b.addEventListener("click", () => applyScale(b.getAttribute("data-pwa-set-scale"), true));
      });
    }
  }

  function wireTablistKeyboard() {
    document.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      const target = e.target;
      if (!target || target.getAttribute("role") !== "tab") return;
      const tablist = target.closest('[role="tablist"]');
      if (!tablist) return;
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]:not([disabled])')).filter(
        (el) => el.offsetParent !== null
      );
      if (tabs.length < 2) return;
      const idx = tabs.indexOf(target);
      if (idx === -1) return;
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      const next = tabs[nextIdx];
      next.focus();
      next.click();
    });
  }

  function registerSW(rootRel) {
    if (!("serviceWorker" in navigator)) {
      swState = "unsupported";
      updateStatusUI();
      return;
    }
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) {
      swState = "unsupported";
      updateStatusUI();
      return;
    }

    const scopeUrl = new URL(rootRel || "./", window.location.href).href;
    const swUrl = new URL("sw.js", scopeUrl).href;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloadingForSw || !userRequestedUpdate) return;
      reloadingForSw = true;
      window.location.reload();
    });
    window.__peSwHadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker
      .register(swUrl, { scope: scopeUrl })
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateToast(reg.waiting);
        }
        if (reg.active) {
          swState = "ready";
          updateStatusUI();
        }
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed") {
              if (navigator.serviceWorker.controller) {
                showUpdateToast(nw);
              } else {
                swState = "ready";
                updateStatusUI();
              }
            } else if (nw.state === "activated") {
              swState = "ready";
              updateStatusUI();
            }
          });
        });
        return navigator.serviceWorker.ready;
      })
      .then(() => {
        swState = "ready";
        updateStatusUI();
      })
      .catch(() => {
        swState = "unsupported";
        updateStatusUI();
      });
  }

  function init() {
    const root = document.documentElement;
    const body = document.body;
    const appId = body ? body.getAttribute("data-pwa-app") : null;
    const rootRel = (body && body.getAttribute("data-pwa-root")) || "./";

    // Sync initial attributes & meta theme-color
    const initTheme = root.getAttribute("data-standalone-theme") || getPreferredTheme();
    updateMetaThemeColor(initTheme);
    if (!root.getAttribute("data-reading-font")) {
      root.setAttribute("data-reading-font", getPreferredFont());
    }
    const initScale = getPreferredScale();

    if (appId) {
      safeSet(LAST_APP_KEY, appId);
      mountTopbar(appId, rootRel);
    }

    // Bind A/A+ scale toggles & install buttons (works on both Hub and sub-apps)
    applyScale(initScale, false);
    document.querySelectorAll("[data-pwa-scale-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cur = root.getAttribute("data-text-scale") === "large" ? "large" : "normal";
        applyScale(cur === "large" ? "normal" : "large", true);
      });
    });
    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      btn.addEventListener("click", triggerInstall);
    });

    // Observe theme, font & text scale attribute changes made by sub-apps' own toggles
    new MutationObserver((muts) => {
      let changed = false;
      for (const m of muts) {
        if (m.attributeName === "data-standalone-theme") {
          const mode = root.getAttribute("data-standalone-theme");
          if (mode === "light" || mode === "dark") { persistTheme(mode); changed = true; }
        } else if (m.attributeName === "data-reading-font") {
          const f = root.getAttribute("data-reading-font");
          if (f === "sans" || f === "serif") { persistFont(f); changed = true; }
        } else if (m.attributeName === "data-text-scale") {
          changed = true;
        }
      }
      if (changed) syncDisplayMenuUI();
    }).observe(root, {
      attributes: true,
      attributeFilter: ["data-standalone-theme", "data-reading-font", "data-text-scale"]
    });

    // Keyboard navigation for WAI-ARIA tablists
    wireTablistKeyboard();

    // Sync offline/online badges
    window.addEventListener("online", updateStatusUI);
    window.addEventListener("offline", updateStatusUI);
    updateStatusUI();

    // Capture Android Chrome install prompt
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallButtons();
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      updateInstallButtons();
    });

    // Register Service Worker
    registerSW(rootRel);

    // Repaint canvases cleanly once bundled WOFF2 fonts finish loading (no themechange side-effect)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        try { window.dispatchEvent(new Event("resize")); } catch (_) {}
      });
    }
  }

  window.PE_PWA = {
    getPreferredTheme,
    getPreferredFont,
    getPreferredScale,
    persistTheme,
    persistFont,
    applyScale,
    updateMetaThemeColor
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
