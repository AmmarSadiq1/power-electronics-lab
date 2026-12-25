#!/usr/bin/env python3
"""Reproducible PWA build pipeline for Power Electronics & DAB Lab.

1. Transforms uploaded source HTML labs into offline-first PWA sub-apps under apps/<slug>/index.html:
   - Removes external tailwindcss.min.js CDN dependency.
   - Replaces massive inline <style> with shared static stylesheets (fonts, theme, utilities, core).
   - Replaces broken checkTailwind() bootstrap with zero-flash theme/font/scale/HTTPS bootstrap.
   - Upgrades THEME_PALETTES, canvas fallback colors, font stacks (Inter / JetBrains Mono), and DPR cap (2 -> 3).
   - Injects unified PWA shell metadata + shared/apps-registry.js + shared/pwa-shell.js.
2. Scans all deployable files and generates sw.js with an exact, relative, versioned precache manifest.
"""

import hashlib
import json
import os
import re
from pathlib import Path

ROOT = Path("/home/antigravity/power-electronics-lab")
UPLOAD_DIR = Path("/home/antigravity/upload")

DARK_PALETTE = {
    "--background": "#0b0e14",
    "--content": "#121722",
    "--card": "#182030",
    "--sidebar": "#1c2434",
    "--m3-surface-high": "#202a3e",
    "--m3-surface-highest": "#2b3750",
    "--border": "#414e68",
    "--card-border": "#2c364b",
    "--m3-outline": "#7c8aa6",
    "--foreground": "#f3f6fc",
    "--muted-foreground": "#b8c4da",
    "--placeholder": "#7c8aa6",
    "--code-foreground": "#e2eaff",
    "--primary": "#6ea8ff",
    "--primary-foreground": "#051733",
    "--m3-primary-container": "#123166",
    "--m3-on-primary-container": "#e3eeff",
    "--secondary": "#222c40",
    "--secondary-foreground": "#e6eefc",
    "--accent": "#093e4a",
    "--m3-tertiary": "#5eead4",
    "--m3-tertiary-container": "#0b3c46",
    "--m3-on-tertiary-container": "#d2fbf5",
    "--link": "#7cb8ff",
    "--success": "#4ade80",
    "--warning": "#fbbf24",
    "--error": "#fb7185",
    "--chart-1": "#60a5fa",
    "--chart-2": "#2dd4bf",
    "--chart-3": "#fbbf24",
    "--chart-4": "#fb7185",
    "--chart-5": "#38bdf8",
    "--chart-6": "#4ade80",
}

LIGHT_PALETTE = {
    "--background": "#eef2f8",
    "--content": "#f5f7fc",
    "--card": "#ffffff",
    "--sidebar": "#e3e9f4",
    "--m3-surface-high": "#dde4f0",
    "--m3-surface-highest": "#d2dbe9",
    "--border": "#94a3b8",
    "--card-border": "#cbd5e1",
    "--m3-outline": "#64748b",
    "--foreground": "#0f172a",
    "--muted-foreground": "#334155",
    "--placeholder": "#64748b",
    "--code-foreground": "#0f172a",
    "--primary": "#1d4ed8",
    "--primary-foreground": "#ffffff",
    "--m3-primary-container": "#dbeafe",
    "--m3-on-primary-container": "#0c2359",
    "--secondary": "#e2e8f0",
    "--secondary-foreground": "#0f172a",
    "--accent": "#ccfbf1",
    "--m3-tertiary": "#0f766e",
    "--m3-tertiary-container": "#ccfbf1",
    "--m3-on-tertiary-container": "#042f2e",
    "--link": "#1d4ed8",
    "--success": "#15803d",
    "--warning": "#b45309",
    "--error": "#be123c",
    "--chart-1": "#1d4ed8",
    "--chart-2": "#0f766e",
    "--chart-3": "#b45309",
    "--chart-4": "#be123c",
    "--chart-5": "#0369a1",
    "--chart-6": "#15803d",
}

HEAD_BOOTSTRAP = """  <script>
    (function () {
      try {
        if (
          location.protocol === "http:" &&
          (location.hostname === "ammars.me" ||
            location.hostname.endsWith(".ammars.me") ||
            location.hostname.endsWith(".github.io"))
        ) {
          location.replace(location.href.replace(/^http:/, "https:"));
          return;
        }
      } catch (_) {}
      var root = document.documentElement;
      var savedFont = null;
      try {
        var f = localStorage.getItem("pe-pwa-font") || localStorage.getItem("pe-adv-lab-font") || localStorage.getItem("mosfet-lab-font");
        if (f === "serif" || f === "sans") savedFont = f;
      } catch (_) {}
      root.setAttribute("data-reading-font", savedFont || "sans");

      var savedScale = null;
      try {
        if (localStorage.getItem("pe-pwa-scale") === "large") savedScale = "large";
      } catch (_) {}
      root.setAttribute("data-text-scale", savedScale || "normal");

      var mode = null;
      try {
        var saved = localStorage.getItem("pe-pwa-theme") || localStorage.getItem("pe-adv-lab-theme") || localStorage.getItem("mosfet-lab-theme");
        if (saved === "light" || saved === "dark") mode = saved;
      } catch (_) {}
      if (!mode) {
        var prefersDark = true;
        try {
          if (window.matchMedia) {
            prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          }
        } catch (_) {}
        mode = prefersDark ? "dark" : "light";
      }
      root.setAttribute("data-standalone-theme", mode);
      root.classList.toggle("light", mode === "light");
      root.classList.toggle("dark", mode === "dark");
      var tc = document.querySelector('meta[name="theme-color"]');
      if (tc) tc.setAttribute("content", mode === "light" ? "#eef2f8" : "#0b0e14");
    })();
  </script>"""

NEW_FONT_SANS = 'const FONT_SANS = \'"Inter", "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "Liberation Sans", sans-serif\';'
NEW_FONT_MONO = 'const FONT_MONO = \'"JetBrains Mono", "Cascadia Mono", "SF Mono", Consolas, "Liberation Mono", monospace\';'

# Map old fallback hex literals used in readTheme() / getTheme() to the new high-contrast palette
FALLBACK_HEX_MAP = [
    ('isLight ? "#f8f9fd" : "#111318"', 'isLight ? "#eef2f8" : "#0b0e14"'),
    ('isLight ? "#eff1f8" : "#191c20"', 'isLight ? "#f5f7fc" : "#121722"'),
    ('isLight ? "#ffffff" : "#1e2025"', 'isLight ? "#ffffff" : "#171d29"'),
    ('isLight ? "#c4c7d0" : "#43474e"', 'isLight ? "#94a3b8" : "#414e68"'),
    ('isLight ? "#d8dce6" : "#32363e"', 'isLight ? "#cbd5e1" : "#2c364b"'),
    ('isLight ? "#191c20" : "#e3e2e6"', 'isLight ? "#0f172a" : "#f3f6fc"'),
    ('isLight ? "#43474e" : "#c4c6d0"', 'isLight ? "#334155" : "#b8c4da"'),
    ('isLight ? "#1a56c4" : "#adc6ff"', 'isLight ? "#1d4ed8" : "#6ea8ff"'),
    ('isLight ? "#ffffff" : "#002e69"', 'isLight ? "#ffffff" : "#051733"'),
    ('isLight ? "#146c2e" : "#6dd58c"', 'isLight ? "#15803d" : "#4ade80"'),
    ('isLight ? "#9a5b00" : "#ffb951"', 'isLight ? "#b45309" : "#fbbf24"'),
    ('isLight ? "#ba1a1a" : "#ffb4ab"', 'isLight ? "#be123c" : "#fb7185"'),
    ('isLight ? "#1a56c4" : "#7cb3ff"', 'isLight ? "#1d4ed8" : "#60a5fa"'),
    ('isLight ? "#006a60" : "#4fd8c4"', 'isLight ? "#0f766e" : "#2dd4bf"'),
    ('isLight ? "#b45309" : "#ffb951"', 'isLight ? "#b45309" : "#fbbf24"'),
    ('isLight ? "#c81e45" : "#ff7a90"', 'isLight ? "#be123c" : "#fb7185"'),
    ('isLight ? "#0277bd" : "#66ccff"', 'isLight ? "#0369a1" : "#38bdf8"'),
]


def format_theme_palettes_js() -> str:
    return (
        "const THEME_PALETTES = {\n"
        f"      dark: {json.dumps(DARK_PALETTE, indent=8).replace(chr(10), chr(10) + '      ')},\n"
        f"      light: {json.dumps(LIGHT_PALETTE, indent=8).replace(chr(10), chr(10) + '      ')}\n"
        "    };"
    )


def transform_lab_html(src_path: Path, dst_path: Path, app_id: str, theme_desc: str) -> None:
    text = src_path.read_text(encoding="utf-8")

    # 1. Extract title and optional meta description
    m_title = re.search(r"<title>(.*?)</title>", text, re.S | re.I)
    title_html = m_title.group(1).strip() if m_title else "Power Electronics Lab"
    m_desc = re.search(r'<meta\s+name="description"\s+content="([^"]*)"\s*/?>', text, re.I)
    desc_tag = f'\n  <meta name="description" content="{m_desc.group(1)}" />' if m_desc else f'\n  <meta name="description" content="{theme_desc}" />'

    new_head = f"""<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>{title_html}</title>{desc_tag}
  <meta name="theme-color" content="#0b0e14" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <link rel="manifest" href="../../manifest.webmanifest" />
  <link rel="icon" type="image/svg+xml" href="../../assets/icons/icon.svg" />
  <link rel="apple-touch-icon" href="../../assets/icons/apple-touch-icon.png" />
  <link rel="stylesheet" href="../../shared/fonts.css" />
  <link rel="stylesheet" href="../../shared/lab-theme.css" />
  <link rel="stylesheet" href="../../shared/lab-utilities.css" />
  <link rel="stylesheet" href="../../shared/lab-core.css" />
{HEAD_BOOTSTRAP}
</head>"""

    m_head = re.search(r"<head[^>]*>.*?</head>", text, re.S | re.I)
    assert m_head, f"Could not find <head> in {src_path}"
    text = text[:m_head.start()] + new_head + text[m_head.end():]

    # 2. Tag <body> with PWA app metadata so pwa-shell.js mounts the top switcher bar
    m_body = re.search(r"<body([^>]*)>", text, re.I)
    assert m_body, f"Could not find <body> in {src_path}"
    body_attrs = m_body.group(1)
    if "data-pwa-app=" not in body_attrs:
        body_tag = f'<body data-pwa-app="{app_id}" data-pwa-root="../../"{body_attrs}>'
        text = text[:m_body.start()] + body_tag + text[m_body.end():]

    # 3. Replace THEME_PALETTES object
    m_tp = re.search(r"const THEME_PALETTES\s*=\s*\{.*?\n\s*\};", text, re.S)
    assert m_tp, f"THEME_PALETTES not found in {src_path}"
    text = text[:m_tp.start()] + format_theme_palettes_js() + text[m_tp.end():]

    # 4. Update canvas theme fallback hex values
    for old, new in FALLBACK_HEX_MAP:
        text = text.replace(old, new)

    # 5. Update grid / gridZero contrast (in Part II AdvLab)
    text = text.replace(
        'grid: isLight ? "rgba(25,28,32,0.10)" : "rgba(227,226,230,0.11)"',
        'grid: isLight ? "rgba(15,23,42,0.12)" : "rgba(226,232,240,0.13)"',
    )
    text = text.replace(
        'gridZero: isLight ? "rgba(25,28,32,0.34)" : "rgba(227,226,230,0.36)"',
        'gridZero: isLight ? "rgba(15,23,42,0.38)" : "rgba(226,232,240,0.40)"',
    )

    # 6. Upgrade FONT_SANS and FONT_MONO declarations to lead with self-hosted Inter & JetBrains Mono
    text, n_sans = re.subn(r"const FONT_SANS = '[^']*';", NEW_FONT_SANS, text)
    text, n_mono = re.subn(r"const FONT_MONO = '[^']*';", NEW_FONT_MONO, text)
    assert n_sans >= 1 and n_mono >= 1, f"Expected FONT_SANS/FONT_MONO in {src_path}, got {n_sans}/{n_mono}"

    # 7. Upgrade devicePixelRatio cap from 2 -> 3 for sharp waveforms on high-DPI Android OLED screens
    text, n_dpr = re.subn(
        r"Math\.min\(window\.devicePixelRatio\s*\|\|\s*1,\s*2\)",
        "Math.min(window.devicePixelRatio || 1, 3)",
        text,
    )
    assert n_dpr >= 1, f"Expected devicePixelRatio cap in {src_path}"

    # 8. Also persist canonical PWA keys when app toggles are clicked (defense in depth alongside MutationObserver)
    text = text.replace(
        'try { localStorage.setItem("mosfet-lab-theme", next); } catch (_) {}',
        'try { localStorage.setItem("mosfet-lab-theme", next); localStorage.setItem("pe-pwa-theme", next); } catch (_) {}',
    )
    text = text.replace(
        'try { localStorage.setItem("mosfet-lab-font", next); } catch (_) {}',
        'try { localStorage.setItem("mosfet-lab-font", next); localStorage.setItem("pe-pwa-font", next); } catch (_) {}',
    )
    text = text.replace(
        'try { localStorage.setItem("pe-adv-lab-theme", next); } catch (_) {}',
        'try { localStorage.setItem("pe-adv-lab-theme", next); localStorage.setItem("pe-pwa-theme", next); } catch (_) {}',
    )
    text = text.replace(
        'try { localStorage.setItem("pe-adv-lab-font", next); } catch (_) {}',
        'try { localStorage.setItem("pe-adv-lab-font", next); localStorage.setItem("pe-pwa-font", next); } catch (_) {}',
    )

    # 9. Inject shared/apps-registry.js and shared/pwa-shell.js right before </body>
    pwa_scripts = (
        '\n  <script src="../../shared/apps-registry.js"></script>\n'
        '  <script src="../../shared/pwa-shell.js"></script>\n'
    )
    if "shared/pwa-shell.js" not in text:
        idx = text.rfind("</body>")
        assert idx != -1, f"Could not find </body> in {src_path}"
        text = text[:idx] + pwa_scripts + text[idx:]

    # Sanity check: Tailwind CDN script must be completely gone
    assert "tailwindcss.min.js" not in text, f"tailwindcss.min.js still present in {dst_path}"
    assert "gstatic.com" not in text, f"gstatic.com still present in {dst_path}"

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    dst_path.write_text(text, encoding="utf-8")
    print(f"Built {dst_path.relative_to(ROOT)}: {len(text):,} bytes (FONT_SANS={n_sans}, FONT_MONO={n_mono}, DPR={n_dpr})")


def generate_sw() -> None:
    # Collect all deployable relative URLs from ROOT
    urls = ["./", "./index.html", "./manifest.webmanifest"]
    hasher = hashlib.sha256()

    def add_file(rel: str):
        p = ROOT / rel
        if not p.is_file():
            return
        entry = "./" + rel.replace(os.sep, "/")
        if entry not in urls:
            urls.append(entry)
        hasher.update(entry.encode("utf-8"))
        hasher.update(p.read_bytes())

    for root_file in ["index.html", "manifest.webmanifest"]:
        add_file(root_file)

    for folder in ["shared", "assets/fonts", "assets/icons"]:
        base = ROOT / folder
        if base.is_dir():
            for p in sorted(base.rglob("*")):
                if p.is_file() and not p.name.startswith("."):
                    add_file(str(p.relative_to(ROOT)))

    apps_dir = ROOT / "apps"
    if apps_dir.is_dir():
        for app_dir in sorted(apps_dir.iterdir()):
            if app_dir.is_dir():
                idx = app_dir / "index.html"
                if idx.is_file():
                    dir_url = f"./apps/{app_dir.name}/"
                    if dir_url not in urls:
                        urls.append(dir_url)
                    add_file(str(idx.relative_to(ROOT)))

    version = "1.1.0"
    reg_path = ROOT / "shared" / "apps-registry.js"
    if reg_path.is_file():
        m_ver = re.search(r'version:\s*"([^"]+)"', reg_path.read_text(encoding="utf-8"))
        if m_ver:
            version = m_ver.group(1)

    version_hash = hasher.hexdigest()[:10]
    cache_name = f"pe-dab-pwa-v{version}-{version_hash}"

    urls_json = json.dumps(urls, indent=2)
    sw_js = f"""/* Auto-generated by scripts/build-pwa-assets.py — do not edit PRECACHE_URLS manually. */
const CACHE_NAME = "{cache_name}";
const PRECACHE_URLS = {urls_json};

function toAbsolute(relUrl) {{
  return new URL(relUrl, self.registration.scope).href;
}}

self.addEventListener("install", (event) => {{
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {{
      const reqs = PRECACHE_URLS.map((u) => new Request(toAbsolute(u), {{ cache: "reload" }}));
      await cache.addAll(reqs);
    }}).then(() => self.skipWaiting())
  );
}});

self.addEventListener("activate", (event) => {{
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("pe-dab-pwa-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
}});

self.addEventListener("message", (event) => {{
  if (event.data && event.data.type === "SKIP_WAITING") {{
    self.skipWaiting();
  }}
}});

self.addEventListener("fetch", (event) => {{
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const scopeUrl = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scopeUrl.pathname)) return;

  event.respondWith(
    (async () => {{
      const cache = await caches.open(CACHE_NAME);

      // Normalize navigation requests (ignore query/hash, map trailing slash to index.html)
      if (req.mode === "navigate") {{
        let cleanPath = url.pathname;
        if (cleanPath.endsWith("/")) cleanPath += "index.html";
        const navKey = url.origin + cleanPath;
        const cachedNav = await cache.match(navKey);
        if (cachedNav) return cachedNav;
        const cachedRaw = await cache.match(url.origin + url.pathname);
        if (cachedRaw) return cachedRaw;
        try {{
          const netRes = await fetch(req);
          if (netRes && netRes.ok) cache.put(navKey, netRes.clone());
          return netRes;
        }} catch (_) {{
          return (await cache.match(toAbsolute("./index.html"))) || Response.error();
        }}
      }}

      // Static assets: cache-first, then network fallback & cache update
      const cached = await cache.match(req, {{ ignoreSearch: true }});
      if (cached) return cached;

      try {{
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {{
          cache.put(req, netRes.clone());
        }}
        return netRes;
      }} catch (_) {{
        return Response.error();
      }}
    }})()
  );
}});
"""
    sw_path = ROOT / "sw.js"
    sw_path.write_text(sw_js, encoding="utf-8")
    print(f"Generated sw.js: cache={cache_name}, precache entries={len(urls)}")


def main() -> None:
    import sys

    if "--sw-only" in sys.argv[1:]:
        generate_sw()
        return
    transform_lab_html(
        UPLOAD_DIR / "power_electronics_lab.html",
        ROOT / "apps" / "basic-dab" / "index.html",
        app_id="basic-dab",
        theme_desc="Interactive Power Electronics & Single-Phase DAB lab covering Modules 1–4: MOSFET switch physics, half-bridge dead-time, soft switching, and DAB control.",
    )
    transform_lab_html(
        UPLOAD_DIR / "advanced_ac_dc_lab.html",
        ROOT / "apps" / "advanced-dab" / "index.html",
        app_id="advanced-dab",
        theme_desc="Interactive graduate-level Power Electronics & DAB lab covering Modules 5–8: synchronous-machine DAB, dq/VOC/FOC, 3-Phase DAB, Matrix DAB, and sizing.",
    )
    generate_sw()


if __name__ == "__main__":
    main()
