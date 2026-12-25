/* Single source of truth for all labs in the Power Electronics & DAB Lab PWA.
 * To add a future lab:
 *   1. Drop apps/<slug>/index.html in the repo (using ../../shared/* CSS/JS).
 *   2. Append its metadata object to `apps` below.
 *   3. Re-run `python3 scripts/build-pwa-assets.py` to refresh sw.js precache manifest.
 */
(function () {
  "use strict";

  const apps = [
    {
      id: "basic-dab",
      shortLabel: "Part I · M1–M4",
      compactLabel: "M1–M4",
      partBadge: "Part I · Modules 1–4",
      title: "Foundations & Single-Phase DAB",
      description:
        "Power MOSFET device physics, half-bridge dead-time and gate drive, soft switching (ZVS, ZCS, LLC, PSFB), and Single-Phase Dual Active Bridge modulation and flux balancing.",
      entry: "apps/basic-dab/index.html",
      modulesCount: 4,
      lessonsCount: 24,
      canvasesCount: 49,
      storageSolved: "pe-lab-solved",
      storageLocation: "pe-lab-location",
      moduleOffset: 1,
      modules: [
        {
          code: "M1",
          title: "MOSFET Switch",
          topics: "VDMOS · Miller · 4-Quad",
          hash: "#m1",
          lessons: [
            "VDMOS Anatomy",
            "Switch Regions",
            "Parasitics & Diode",
            "Miller Plateau",
            "Losses & Thermal",
            "4-Quadrant Switches"
          ]
        },
        {
          code: "M2",
          title: "Half-Bridge & Drive",
          topics: "Dead-Time · Boot · Loop",
          hash: "#m2",
          lessons: [
            "Half-Bridge Leg",
            "Dead-Time & Shoot",
            "Coss Charge Share",
            "Miller Turn-On",
            "Bootstrap Drive",
            "Loop & Kelvin Pin"
          ]
        },
        {
          code: "M3",
          title: "Soft Switching",
          topics: "ZVS · ZCS · LLC · PSFB",
          hash: "#m3",
          lessons: [
            "Switching Trajectories",
            "ZVS Energy & Timing",
            "TCM / QSW ZVS",
            "Zero-Current (ZCS)",
            "LLC Resonant Tank",
            "PSFB & Topology Map"
          ]
        },
        {
          code: "M4",
          title: "Dual Active Bridge",
          topics: "SPS · ZVS Map · TPS · Flux",
          hash: "#m4",
          lessons: [
            "Architecture & SPS",
            "ZVS Boundaries & M",
            "Reactive Backflow",
            "EPS & DPS Control",
            "Optimal TPS",
            "Hardware & DC Bias"
          ]
        }
      ]
    },
    {
      id: "advanced-dab",
      shortLabel: "Part II · M5–M8",
      compactLabel: "M5–M8",
      partBadge: "Part II · Modules 5–8",
      title: "3-Phase & Isolated Matrix DAB",
      description:
        "Synchronous-machine DAB electrodynamics, Clarke/Park dq frames and VOC/FOC duality, Three-Phase DAB with HF dq control, 12-switch 3-to-1 Matrix DAB, 4-step commutation, and hardware sizing.",
      entry: "apps/advanced-dab/index.html",
      modulesCount: 4,
      lessonsCount: 24,
      canvasesCount: 48,
      storageSolved: "pe-adv-lab-solved",
      storageLocation: "pe-adv-lab-location",
      moduleOffset: 5,
      modules: [
        {
          code: "M5",
          title: "Electrodynamics & 3Φ AFE",
          topics: "Sync-DAB · dq · SVM · VOC",
          hash: "#m5",
          lessons: [
            "Sync-Machine DAB",
            "Clarke & Park dq",
            "SVM & 60° Sectors",
            "FOC vs. VOC",
            "3Φ Active Front-End",
            "Architecture Map"
          ]
        },
        {
          code: "M6",
          title: "Three-Phase DAB",
          topics: "6-Step · Y-Δ · Hybrid · ICC",
          hash: "#m6",
          lessons: [
            "12-Switch 3Φ-DAB",
            "Y-Y / Y-Δ / Δ-Δ",
            "2D ZVS Map & M",
            "Light-Load Hybrid",
            "HF dq & ICC",
            "1Φ vs 3Φ Scaling"
          ]
        },
        {
          code: "M7",
          title: "3-to-1 Matrix DAB",
          topics: "12-Switch · Single-Stage · ZVS",
          hash: "#m7",
          lessons: [
            "3×2 Matrix & 4Q",
            "2-Step HF Wave",
            "CSVM & Open PFC",
            "Varying M & Q",
            "ZCS + ZVS Map",
            "Motor vs Grid"
          ]
        },
        {
          code: "M8",
          title: "Hardware & Sizing",
          topics: "4-Step · Magnetics · WBG",
          hash: "#m8",
          lessons: [
            "4-Step Commut.",
            "LC Filter & Clamp",
            "HF Magnetics",
            "WBG Devices",
            "DSP + FPGA Loop",
            "Design Workbench"
          ]
        }
      ]
    }
  ];

  function resolveFromRoot(rootRel, path) {
    const base = new URL(rootRel || "./", window.location.href);
    return new URL(path, base).href;
  }

  function getAppById(id) {
    return apps.find((a) => a.id === id) || null;
  }

  function readSolvedCount(app) {
    try {
      const raw = localStorage.getItem(app.storageSolved);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr) : new Set();
    } catch (_) {
      return new Set();
    }
  }

  function readLocation(app) {
    try {
      const raw = localStorage.getItem(app.storageLocation);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && typeof obj.mod === "number") return obj;
    } catch (_) {}
    return null;
  }

  window.PE_PWA_CONFIG = {
    version: "1.1.0",
    suiteName: "Power Electronics & DAB Lab",
    apps,
    resolveFromRoot,
    getAppById,
    readSolvedCount,
    readLocation
  };
})();
