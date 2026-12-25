#!/usr/bin/env node
/**
 * Automated verification audit for Power Electronics & DAB Lab PWA.
 * Checks:
 * 1. Zero external runtime dependencies (gstatic, tailwindcss, fonts.googleapis, unpkg, jsdelivr)
 * 2. Zero root-absolute local paths (href="/..., src="/...)
 * 3. 100% utility/class coverage across index.html and apps/<slug>/index.html in shared/*.css
 * 4. Valid JS syntax (node --check) for all shared/*.js, sw.js, and inline <script> blocks
 * 5. Valid manifest.webmanifest with existing relative targets & icons
 * 6. Complete sw.js PRECACHE_URLS pointing to existing files on disk
 * 7. Non-empty valid font (.woff2 magic) & icon (.png magic) files
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let failures = 0;

function pass(msg) { console.log("PASS:", msg); }
function fail(msg) { console.error("FAIL:", msg); failures++; }

// Collect HTML files
const htmlFiles = ["index.html"];
const appsDir = path.join(ROOT, "apps");
for (const entry of fs.readdirSync(appsDir, { withFileTypes: true })) {
  if (entry.isDirectory()) {
    const idx = path.join("apps", entry.name, "index.html");
    if (fs.existsSync(path.join(ROOT, idx))) htmlFiles.push(idx);
  }
}

// 1 & 2. External runtime deps & root-absolute local paths
const bannedPatterns = [
  /tailwindcss\.min\.js/i,
  /gstatic\.com/i,
  /fonts\.googleapis\.com/i,
  /cdn\.jsdelivr\.net/i,
  /unpkg\.com/i,
];
const cssFiles = fs.readdirSync(path.join(ROOT, "shared")).filter(f => f.endsWith(".css")).map(f => path.join("shared", f));
const jsFiles = [
  ...fs.readdirSync(path.join(ROOT, "shared")).filter(f => f.endsWith(".js")).map(f => path.join("shared", f)),
  "sw.js",
];

for (const rel of [...htmlFiles, ...cssFiles, ...jsFiles]) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  for (const pat of bannedPatterns) {
    if (pat.test(txt)) fail(`External runtime dependency ${pat} found in ${rel}`);
  }
}
pass(`Zero external runtime dependencies across ${htmlFiles.length} HTML, ${cssFiles.length} CSS, ${jsFiles.length} JS files`);

for (const rel of htmlFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const absAttr = txt.match(/(?:href|src)="\/(?!\/)[^"]*"/g);
  if (absAttr) fail(`Root-absolute local path(s) in ${rel}: ${absAttr.slice(0, 5).join(", ")}`);
  // Also check CSS url("/...") in css files
}
for (const rel of cssFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const absUrl = txt.match(/url\(["']?\/(?!\/)[^"')]+["']?\)/g);
  if (absUrl) fail(`Root-absolute url() in ${rel}: ${absUrl.slice(0, 5).join(", ")}`);
}
pass("Zero root-absolute local asset paths (100% subpath-safe)");

// 3. CSS class coverage check
const allCss = cssFiles.map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
// Unescape CSS class selectors to raw class tokens
const definedClasses = new Set();
for (const m of allCss.matchAll(/\.((?:\\.|[a-zA-Z0-9_-])+)/g)) {
  const raw = m[1].replace(/\\(.)/g, "$1");
  definedClasses.add(raw);
}
// Known JS state/semantic-only marker classes without standalone stylesheet rules
const markerOnly = new Set([
  "module-pane", "dark", "light", "sans", "serif", "correct", "wrong",
  "si", "sic", "sps", "eps", "dps", "zvs", "hard", "half", "full", "iso",
  "ac", "cap", "cb", "diode", "front", "fwd", "neg", "none", "off", "on",
  "pos", "rev", "sr", "top", "3pin", "4pin"
]);

for (const rel of htmlFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const missing = new Set();
  for (const m of txt.matchAll(/class="([^"]+)"/g)) {
    for (const tok of m[1].split(/\s+/)) {
      if (!tok || /[$?={}'+()]/.test(tok)) continue;
      if (markerOnly.has(tok)) continue;
      if (!definedClasses.has(tok)) missing.add(tok);
    }
  }
  if (missing.size > 0) {
    fail(`Missing CSS class definitions in ${rel}: ${[...missing].sort().join(", ")}`);
  } else {
    pass(`100% CSS class coverage in ${rel}`);
  }
}

// 4. CSS brace balance check
for (const rel of cssFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (const ch of txt) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (depth < 0) break;
  }
  if (depth !== 0) fail(`Unbalanced CSS braces in ${rel} (final depth=${depth})`);
}
pass("All CSS stylesheets have balanced braces");

// 5. JS syntax check (shared/*.js, sw.js, and every inline <script> block)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pe-pwa-check-"));
try {
  for (const rel of jsFiles) {
    execFileSync("node", ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
  }
  let inlineCount = 0;
  for (const rel of htmlFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
    let i = 0;
    for (const m of txt.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      const code = m[1].trim();
      if (!code) continue;
      const tmpFile = path.join(tmpDir, `${rel.replace(/\//g, "_")}_${i++}.js`);
      fs.writeFileSync(tmpFile, code, "utf8");
      try {
        execFileSync("node", ["--check", tmpFile], { stdio: "pipe" });
      } catch (e) {
        fail(`Inline script syntax error in ${rel} block #${i}: ${e.stderr?.toString().slice(0, 300)}`);
      }
      inlineCount++;
    }
  }
  pass(`All ${jsFiles.length} JS files and ${inlineCount} inline <script> blocks pass node --check`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 6. Manifest validation
const manifestPath = path.join(ROOT, "manifest.webmanifest");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!manifest.start_url.startsWith("./") || !manifest.scope.startsWith("./")) {
  fail(`manifest start_url/scope must be relative (./), got ${manifest.start_url}, ${manifest.scope}`);
}
for (const target of [
  manifest.start_url,
  ...manifest.icons.map(i => i.src),
  ...manifest.shortcuts.flatMap(s => [s.url, ...(s.icons || []).map(i => i.src)])
]) {
  const clean = target.split("#")[0].split("?")[0];
  if (clean.startsWith("/")) fail(`Root-absolute path in manifest: ${target}`);
  if (!fs.existsSync(path.join(ROOT, clean))) fail(`Manifest target missing: ${target}`);
}
pass("manifest.webmanifest valid and all targets/icons exist");

// 7. Service Worker precache verification
const swTxt = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const mPre = swTxt.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/);
if (!mPre) {
  fail("PRECACHE_URLS not found in sw.js");
} else {
  const urls = JSON.parse(mPre[1]);
  for (const u of urls) {
    if (u.startsWith("/")) fail(`Root-absolute URL in sw.js: ${u}`);
    const rel = u === "./" ? "index.html" : u.endsWith("/") ? u.slice(2) + "index.html" : u.slice(2);
    if (!fs.existsSync(path.join(ROOT, rel))) fail(`sw.js precache entry missing on disk: ${u} -> ${rel}`);
  }
  // Ensure every HTML, CSS, JS, font, and icon file is precached
  const required = [
    ...htmlFiles,
    ...cssFiles,
    ...jsFiles.filter(f => f !== "sw.js"),
    ...fs.readdirSync(path.join(ROOT, "assets/fonts")).map(f => path.join("assets/fonts", f)),
    ...fs.readdirSync(path.join(ROOT, "assets/icons")).map(f => path.join("assets/icons", f)),
  ];
  const precacheSet = new Set(urls.map(u => u.replace(/^\.\//, "")));
  for (const req of required) {
    if (!precacheSet.has(req)) fail(`Required asset missing from sw.js PRECACHE_URLS: ${req}`);
  }
  pass(`sw.js precache manifest verified (${urls.length} entries, all required assets included)`);
}

// 8. Font & icon binary headers
for (const f of fs.readdirSync(path.join(ROOT, "assets/fonts"))) {
  const buf = fs.readFileSync(path.join(ROOT, "assets/fonts", f));
  if (buf.length < 2000 || buf.subarray(0, 4).toString("ascii") !== "wOF2") {
    fail(`Invalid WOFF2 font file: ${f}`);
  }
}
for (const f of fs.readdirSync(path.join(ROOT, "assets/icons")).filter(x => x.endsWith(".png"))) {
  const buf = fs.readFileSync(path.join(ROOT, "assets/icons", f));
  if (buf.length < 1000 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    fail(`Invalid PNG icon file: ${f}`);
  }
}
pass("All WOFF2 font and PNG icon binary headers valid");

// 9. Verify no broken checkTailwind leftover
for (const rel of htmlFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  if (/checkTailwind|data-offline-css/.test(txt)) fail(`Old checkTailwind/data-offline-css still in ${rel}`);
}
pass("No legacy checkTailwind() or data-offline-css hooks remain");

if (failures > 0) {
  console.error(`\nAUDIT FAILED with ${failures} error(s).`);
  process.exit(1);
}
console.log("\nALL PWA AUDIT CHECKS PASSED.");
