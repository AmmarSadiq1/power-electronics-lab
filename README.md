# Power Electronics & DAB Lab — Offline-First PWA Suite

A single, installable, offline-first Progressive Web App unifying interactive Power Electronics and Dual Active Bridge (DAB) learning labs with crisp high-DPI canvases, self-hosted fonts, and high-contrast Antigravity-matched Dark & Light palettes tuned for Android Chrome and desktop browsers.

## Included Labs

| Lab | Modules | Lessons | Live Canvases | Path |
|-----|---------|---------|---------------|------|
| **Part I — Foundations & Single-Phase DAB** | M1–M4 | 24 | 49 | `apps/basic-dab/index.html` |
| **Part II — 3-Phase & Isolated Matrix DAB** | M5–M8 | 24 | 48 | `apps/advanced-dab/index.html` |

## What Was Fixed vs Standalone HTMLs

1. **Zero external runtime dependencies**: Removed the blocked/online `tailwindcss.min.js` CDN script and replaced it with static local CSS (`shared/lab-utilities.css` + `shared/lab-core.css`). Also eliminated the `.hidden` probe bug that prevented offline CSS fallback from activating.
2. **Sharp, vivid Android Chrome rendering**:
   - Self-hosted variable WOFF2 subsets (`latin`, `latin-ext`, `greek`) for **Inter**, **JetBrains Mono**, and **Source Serif 4** under `assets/fonts/`.
   - Higher-contrast obsidian Dark (`#0b0e14` / `#121722` / `#171d29`) and crisp Paper Light (`#eef2f8` / `#f5f7fc` / `#ffffff`) palettes matching Antigravity's visual clarity.
   - `-webkit-text-size-adjust: 100%` to block Android Font Boosting distortions, plus an `A / A+` reading scale toggle.
   - Theme-specific font smoothing (antialiased dark, auto light).
   - Canvas backing resolution raised from `min(dpr, 2)` to `min(dpr, 3)` for sharp waveforms on modern OLED Android screens, plus automatic repaint after bundled fonts finish loading.
3. **100% Offline-First PWA & Subpath-Safe Routing**:
   - Relative paths everywhere (`./`, `../../`) so the suite works cleanly on GitHub Pages subpaths (`https://ammars.me/power-electronics-lab/`).
   - Auto-generated versioned Service Worker (`sw.js`) precaching the Hub, both labs, CSS, JS, fonts, and icons.
   - Unified top switcher bar, quick-resume card, combined quiz mastery tracker, and live offline/update status pill.

## Installing on Android Chrome

1. Open the HTTPS deployment URL once while online.
2. Wait for the status pill to show **Offline ready**.
3. Tap **Install App** (or Chrome `⋮` → **Add to Home screen / Install app**).
4. Once installed, all lessons, simulations, canvases, quizzes, and fonts work offline in airplane mode. *(External IEEE/TI/Infineon/Wolfspeed PDF reference links still require internet.)*

## Adding Future Labs (3 Steps)

1. Place the new lab under `apps/<slug>/index.html`, referencing `../../shared/fonts.css`, `../../shared/lab-theme.css`, `../../shared/lab-utilities.css`, `../../shared/lab-core.css`, `../../shared/apps-registry.js`, and `../../shared/pwa-shell.js` (with `<body data-pwa-app="<slug>" data-pwa-root="../../">`).
2. Add an entry for `<slug>` in `shared/apps-registry.js`.
3. Rebuild the Service Worker precache manifest and verify:
   ```bash
   python3 scripts/build-pwa-assets.py
   node scripts/verify-pwa.mjs
   ```

## Local Development & Verification

Serve the **parent** directory so you test the exact subpath routing used on GitHub Pages:

```bash
python3 -m http.server 8765 --directory /home/antigravity
# Open http://localhost:8765/power-electronics-lab/
```
