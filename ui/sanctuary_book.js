/* STORM READER - PC-Only Photorealistic 3D Horizontal Tabletop Reading Room (Screenshot 3 Spec)
 * Y=0 walnut tabletop with real PBR normal/roughness maps, PCFSoftShadowMap, ACES Filmic, PMREM IBL
 * Back-edge 3D wainscoted wall, raised timber windowsill, recessed leaded-mullion animated weather window
 * CPU-baked arched 3D open hardcover book with leather boards, sculpted layered page-block skirts,
 * 3D draped crimson silk bookmark ribbon, woven headbands, and 3D physics turning leaf
 * Full BookCanvasPaginator (1120x1540), real covers/illustrations, PDF/comic, verso bleed-through,
 * persistent raycasted ink annotations, undo/redo, TOC, smooth zoom, optical magnifier, audio sync,
 * 3D procedural PBR desk props, dynamic parrot perch, and grounded SanctuaryPetRig (cat/dog/parrot).
 */
import * as THREE from "/vendor/three.module.min.js";
import { INTERIORS, getInteriorById } from "/sanctuary_interiors.js";
import { SanctuaryPetRig, PET_BREEDS } from "/sanctuary_pets.js";
import { PROP_DEFS, PLANT_SPECIES, MULTI_PLANT_SLOTS, syncMultiPlants, buildAllDeskProps3D, buildParrotPerch3D, updateDeskProps3D, findSupportZone, resetPropLayout, stepPropPhysics, auditPropOverlaps, warmUpBotanicalAssets } from "/sanctuary_props_3d.js";

const IS_MOBILE_SANCTUARY =
  typeof window !== "undefined" &&
  (Boolean(window.STORM_SANCTUARY_MOBILE) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test((typeof navigator !== "undefined" && navigator.userAgent) || "") ||
    (Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches) && (window.innerWidth || 0) <= 1024) ||
    ((window.innerWidth || 0) > 0 && window.innerWidth <= 820 && ("ontouchstart" in window || ((typeof navigator !== "undefined" && navigator.maxTouchPoints) || 0) > 1)));

function _logBookCatch(tag, err) {
  if (typeof window !== "undefined" && window.__STORM_DEBUG_LOG && typeof console !== "undefined") {
    console.debug("[SanctuaryBook:" + tag + "]", err);
  }
}

const BOOK_TEX_CACHE_MAX = 48;

function getGlobalBookSessionTexCache() {
  if (typeof window === "undefined") return new Map();
  if (!(window.__STORM_SANCTUARY_BOOK_TEX_CACHE instanceof Map)) {
    window.__STORM_SANCTUARY_BOOK_TEX_CACHE = new Map();
  }
  return window.__STORM_SANCTUARY_BOOK_TEX_CACHE;
}

function touchBookTexCacheLRU(cache, key, entry) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, entry);
  while (cache.size > BOOK_TEX_CACHE_MAX) {
    const oldestKey = cache.keys().next().value;
    const oldestVal = cache.get(oldestKey);
    cache.delete(oldestKey);
    Promise.resolve(oldestVal).then((tx) => {
      if (tx && typeof tx.dispose === "function") tx.dispose();
    }).catch((err) => {
      _logBookCatch("texCacheEvict", err);
    });
  }
}

function evictBookSessionTexCache(keepSet = null) {
  const cache = getGlobalBookSessionTexCache();
  for (const [key, val] of Array.from(cache.entries())) {
    if (keepSet && keepSet.has(val)) continue;
    cache.delete(key);
    Promise.resolve(val).then((tx) => {
      if (tx && (!keepSet || !keepSet.has(tx)) && typeof tx.dispose === "function") tx.dispose();
    }).catch((err) => {
      _logBookCatch("texCacheTrim", err);
    });
  }
}

function acquireSharedSanctuaryRenderer(antialias = true) {
  if (typeof window === "undefined") {
    return new THREE.WebGLRenderer({ antialias: Boolean(antialias), powerPreference: "high-performance", alpha: false, preserveDrawingBuffer: false });
  }
  let r = window.__STORM_SANCTUARY_SHARED_RENDERER || null;
  if (r) {
    try {
      const gl = typeof r.getContext === "function" ? r.getContext() : null;
      if (!gl || (typeof gl.isContextLost === "function" && gl.isContextLost())) {
        r = null;
        window.__STORM_SANCTUARY_SHARED_RENDERER = null;
      }
    } catch (err) {
      _logBookCatch("sharedRendererCheck", err);
      r = null;
      window.__STORM_SANCTUARY_SHARED_RENDERER = null;
    }
  }
  if (!r) {
    r = new THREE.WebGLRenderer({
      antialias: Boolean(antialias),
      powerPreference: "high-performance",
      alpha: false,
      preserveDrawingBuffer: false,
    });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;
    window.__STORM_SANCTUARY_SHARED_RENDERER = r;
  }
  const dom = r.domElement;
  if (dom && dom.parentNode) {
    dom.parentNode.removeChild(dom);
  }
  return r;
}

function disposeSharedSanctuaryRenderer() {
  if (typeof window === "undefined") return;
  const shared = window.__STORM_SANCTUARY_SHARED_CACHE;
  const pmremEnv = window.__STORM_SANCTUARY_PMREM_ENV;
  const disposedRts = new Set();
  if (shared && shared.envRT) {
    try { shared.envRT.dispose(); } catch (err) { _logBookCatch("disposeSharedEnvRT", err); }
    disposedRts.add(shared.envRT);
    shared.envRT = null;
    shared.envRenderer = null;
  }
  if (pmremEnv && pmremEnv.envRT && !disposedRts.has(pmremEnv.envRT)) {
    try { pmremEnv.envRT.dispose(); } catch (err) { _logBookCatch("disposePmremEnvRT", err); }
  }
  window.__STORM_SANCTUARY_PMREM_ENV = null;
  const r = window.__STORM_SANCTUARY_SHARED_RENDERER;
  if (r) {
    const dom = r.domElement;
    if (dom && dom.parentNode) {
      try { dom.parentNode.removeChild(dom); } catch (err) { _logBookCatch("detachCanvasOnTrim", err); }
    }
    try { if (r.renderLists) r.renderLists.dispose(); } catch (err) { _logBookCatch("disposeRenderLists", err); }
    try { if (typeof r.forceContextLoss === "function") r.forceContextLoss(); } catch (err) { _logBookCatch("forceContextLoss", err); }
    try { r.dispose(); } catch (err) { _logBookCatch("disposeRenderer", err); }
    window.__STORM_SANCTUARY_SHARED_RENDERER = null;
  }
}

const PAGE_W = IS_MOBILE_SANCTUARY ? 768 : 1120;
const PAGE_H = IS_MOBILE_SANCTUARY ? 1056 : 1540;
const UI_SCALE = PAGE_W / 1024;
const BOOK_PW = 1.96;
const BOOK_PH = 2.64;
const BOOK_Z = 0.12;
const BOARD_T = 0.032;
const BOARD_PAD_X = 0.045;
const BOARD_PAD_Z = 0.045;
const PAGE_SEGS_X = 40;
const PAGE_SEGS_Z = 24;

const MARGIN_TOP = Math.round(112 * (PAGE_H / 1440));
const MARGIN_BOT = Math.round(96 * (PAGE_H / 1440));
const MARGIN_INNER = Math.round(108 * UI_SCALE);
const MARGIN_OUTER = Math.round(92 * UI_SCALE);
const SAFE_W = PAGE_W - MARGIN_INNER - MARGIN_OUTER;
const SAFE_H = PAGE_H - MARGIN_TOP - MARGIN_BOT;

const CAM_FOV = 34;
const CAM_NEAR = 0.25;
const CAM_FAR = 55;
const BASE_CAM_POS = new THREE.Vector3(0.0, 4.15, 4.68);
const BASE_CAM_LOOK = new THREE.Vector3(0.0, 0.08, -0.34);
const WIN_CAM_POS_LEFT = new THREE.Vector3(-1.35, 1.88, -0.55);
const WIN_CAM_LOOK_LEFT = new THREE.Vector3(-5.55, 1.82, -1.15);
const WIN_CAM_POS_BAY = new THREE.Vector3(-1.15, 1.62, -0.25);
const WIN_CAM_LOOK_BAY = new THREE.Vector3(-3.55, 1.50, -2.95);

const DEFAULT_DESK_ITEMS = ["coffee", "candle", "pocket_watch", "spectacles"];
const PERCH_POS = { x: 2.86, z: -1.24 };
const PET_REST_POS = { x: 2.62, z: -1.10 };
const PET_OTTOMAN_POS = { x: 2.66, z: -2.55, r: 0.96, topY: -0.42 };

const SEATING_OPTIONS = [
  { id: "chair", nameKey: "sanc_seat_chair", posOffset: [0.0, 0.20, -0.18], lookOffset: [0.0, 0.04, -0.06], fovDelta: -0.6, rockAmp: 0.0, rockFreq: 0.0, drift: 0.006 },
  { id: "armchair", nameKey: "sanc_seat_armchair", posOffset: [0.0, 0.0, 0.10], lookOffset: [0.0, 0.04, -0.05], fovDelta: 0.3, rockAmp: 0.0, rockFreq: 0.0, drift: 0.011 },
  { id: "rocking_chair", nameKey: "sanc_seat_rocking", posOffset: [0.0, -0.05, 0.15], lookOffset: [0.0, 0.04, -0.06], fovDelta: 0.6, rockAmp: 0.022, rockFreq: 0.92, drift: 0.013 },
  { id: "sofa", nameKey: "sanc_seat_sofa", posOffset: [0.0, -0.10, 0.20], lookOffset: [0.0, 0.05, -0.06], fovDelta: 1.1, rockAmp: 0.0, rockFreq: 0.0, drift: 0.013 },
  { id: "bed", nameKey: "sanc_seat_bed", posOffset: [0.0, 0.0, 0.0], lookOffset: [0.0, 0.0, 0.0], fovDelta: 0.0, rockAmp: 0.0, rockFreq: 0.0, drift: 0.012 },
  { id: "window_seat", nameKey: "sanc_seat_window", posOffset: [0.36, -0.22, 0.26], lookOffset: [-0.28, 0.22, -0.26], fovDelta: 1.8, rockAmp: 0.0, rockFreq: 0.0, drift: 0.010 },
  { id: "hearth_rug", nameKey: "sanc_seat_rug", posOffset: [0.12, -0.46, 0.32], lookOffset: [-0.08, 0.24, -0.32], fovDelta: 1.8, rockAmp: 0.0, rockFreq: 0.0, drift: 0.014 },
];

const CAMERA_VIEWS = [
  { id: "wide", nameKey: "sanc_view_wide", pos: [0.0, 4.45, 5.45], look: [0.0, 0.16, -0.45], fov: 37 },
  { id: "standard", nameKey: "sanc_view_standard", pos: [0.0, 4.05, 4.55], look: [0.0, 0.08, -0.34], fov: 34 },
  { id: "closeup", nameKey: "sanc_view_closeup", pos: [0.0, 3.05, 2.75], look: [0.0, 0.06, -0.12], fov: 31 },
  { id: "top", nameKey: "sanc_view_top", pos: [0.0, 4.75, 1.35], look: [0.0, 0.02, -0.08], fov: 32 },
];

const SURFACE_OPTIONS = [
  { id: "desk", nameKey: "sanc_surf_desk", bookScale: 0.84, tilt: 0.0, liftY: 0.0, camDistMul: 0.86 },
  { id: "side_table", nameKey: "sanc_surf_sidetable", bookScale: 0.70, tilt: 0.0, liftY: 0.0, camDistMul: 0.76 },
  {
    id: "on_bed",
    nameKey: "sanc_surf_bed",
    bookScale: 0.62,
    tilt: 0.0,
    liftY: 0.0,
    camBase: { pos: [0.0, 3.65, 4.15], look: [0.0, 0.14, -0.45], fov: 35 },
  },
  {
    id: "in_hands",
    nameKey: "sanc_surf_hands",
    bookScale: 0.66,
    tilt: 0.32,
    liftY: 0.62,
    camBase: { pos: [0.0, 2.95, 3.05], look: [0.0, 0.54, -0.06], fov: 33 },
  },
];

const PBR_TEX_SPECS = {
  duvetAlb: { url: "/sanctuary/tex/pbr_duvet_alb.webp", srgb: true, clamp: false },
  duvetNrm: { url: "/sanctuary/tex/pbr_duvet_nrm.webp", srgb: false, clamp: false },
  duvetRgh: { url: "/sanctuary/tex/pbr_duvet_rgh.webp", srgb: false, clamp: false },
  pillowAlb: { url: "/sanctuary/tex/pbr_pillow_alb.webp", srgb: true, clamp: false },
  pillowNrm: { url: "/sanctuary/tex/pbr_pillow_nrm.webp", srgb: false, clamp: false },
  pillowRgh: { url: "/sanctuary/tex/pbr_pillow_rgh.webp", srgb: false, clamp: false },
  bookcaseAlb: { url: "/sanctuary/tex/pbr_bookcase_alb.webp", srgb: true, clamp: false },
  bookcaseNrm: { url: "/sanctuary/tex/pbr_bookcase_nrm.webp", srgb: false, clamp: false },
  bookcaseRgh: { url: "/sanctuary/tex/pbr_bookcase_rgh.webp", srgb: false, clamp: false },
  stoneAlb: { url: "/sanctuary/tex/pbr_stone_alb.webp", srgb: true, clamp: false },
  stoneNrm: { url: "/sanctuary/tex/pbr_stone_nrm.webp", srgb: false, clamp: false },
  stoneRgh: { url: "/sanctuary/tex/pbr_stone_rgh.webp", srgb: false, clamp: false },
  rugAlb: { url: "/sanctuary/tex/pbr_rug_alb.webp", srgb: true, clamp: true },
  rugNrm: { url: "/sanctuary/tex/pbr_rug_nrm.webp", srgb: false, clamp: true },
  rugRgh: { url: "/sanctuary/tex/pbr_rug_rgh.webp", srgb: false, clamp: true },
  paintingsAlb: { url: "/sanctuary/tex/pbr_paintings_alb.webp", srgb: true, clamp: true },
};

function getGlobalPbrCache() {
  if (typeof window === "undefined") return new Map();
  if (!(window.__STORM_SANCTUARY_PBR_MAP_CACHE instanceof Map)) {
    window.__STORM_SANCTUARY_PBR_MAP_CACHE = new Map();
  }
  return window.__STORM_SANCTUARY_PBR_MAP_CACHE;
}

const PAPER_STYLES = [
  { id: "book_wove", nameKey: "sanc_paper_wove", bg: "#f4efe4", ink: "#241d16", bleed: 0.048, tex: "", tint: "#f6f1e6" },
  { id: "cotton_cream", nameKey: "sanc_paper_cotton", bg: "#f7f1e1", ink: "#271f17", bleed: 0.038, tex: "", tint: "#faf4e6" },
  { id: "parchment", nameKey: "sanc_paper_parchment", bg: "#eadbc0", ink: "#2b1d10", bleed: 0.062, tex: "/papers/parchment.jpg", tint: "#eddcc0" },
  { id: "vintage", nameKey: "sanc_paper_vintage", bg: "#e6d4b0", ink: "#2d1f11", bleed: 0.072, tex: "/papers/vintage.jpg", tint: "#e8d5b2" },
  { id: "newspaper", nameKey: "sanc_paper_news", bg: "#dedad0", ink: "#22211e", bleed: 0.085, tex: "/papers/newspaper.jpg", tint: "#e1ddd4" },
  { id: "magazine", nameKey: "sanc_paper_mag", bg: "#f8f8f6", ink: "#18181b", bleed: 0.022, tex: "/papers/magazine.jpg", tint: "#ffffff" },
  { id: "crumpled_book", nameKey: "sanc_paper_crumpled", bg: "#efe5cf", ink: "#261c12", bleed: 0.056, tex: "/papers/crumpled_book.jpg", tint: "#f1e7d2" },
  { id: "night_ink", nameKey: "sanc_paper_night", bg: "#1c2028", ink: "#d6d0c4", bleed: 0.018, tex: "", tint: "#232833" },
];

const PEN_COLORS = ["#24180e", "#111827", "#1e3a8a", "#991b1b", "#14532d"];
const MARKER_COLORS = ["#fde047", "#f9a8d4", "#86efac", "#93c5fd", "#fdba74"];

// ==================== BOOK ARCH GEOMETRY HELPERS ====================

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function sbHash2D(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function sbDrawStrokeSegment(ctx, tool, color, width, p0, p1, p2, vel, isDarkPaper, pageW, pageH, uiScale) {
  const x0 = p0[0] * pageW;
  const y0 = p0[1] * pageH;
  const x1 = p1[0] * pageW;
  const y1 = p1[1] * pageH;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (tool === "pencil") {
    const baseW = (width || 3.2) * uiScale;
    ctx.globalCompositeOperation = isDarkPaper ? "source-over" : "multiply";
    ctx.fillStyle = color || (isDarkPaper ? "#d6d0c4" : "#3b3530");
    const mx0 = x0;
    const my0 = y0;
    const mx1 = p2 ? (x1 + p2[0] * pageW) * 0.5 : x1;
    const my1 = p2 ? (y1 + p2[1] * pageH) * 0.5 : y1;
    const dist = Math.hypot(mx1 - mx0, my1 - my0);
    const steps = Math.max(1, Math.ceil(dist / 2.2));
    const dabBaseAlpha = isDarkPaper ? 0.52 : 0.58;
    for (let st = 0; st <= steps; st++) {
      const t = steps > 0 ? st / steps : 0;
      const omt = 1.0 - t;
      const px = p2 ? (omt * omt * mx0 + 2 * omt * t * x1 + t * t * mx1) : (mx0 + (mx1 - mx0) * t);
      const py = p2 ? (omt * omt * my0 + 2 * omt * t * y1 + t * t * my1) : (my0 + (my1 - my0) * t);
      const gX = Math.floor(px * 0.35);
      const gY = Math.floor(py * 0.35);
      const tooth = sbHash2D(gX, gY);
      if (tooth > 0.22) {
        const jx = (sbHash2D(gX + 17, gY + 3) - 0.5) * baseW * 0.75;
        const jy = (sbHash2D(gX + 5, gY + 29) - 0.5) * baseW * 0.75;
        const r = Math.max(0.65, baseW * (0.32 + 0.28 * tooth));
        ctx.globalAlpha = dabBaseAlpha * (0.34 + 0.58 * tooth);
        ctx.beginPath();
        ctx.arc(px + jx, py + jy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      const tooth2 = sbHash2D(gX + 7, gY + 11);
      if (tooth2 > 0.48) {
        const jx2 = (sbHash2D(gX + 41, gY + 13) - 0.5) * baseW * 1.15;
        const jy2 = (sbHash2D(gX + 19, gY + 53) - 0.5) * baseW * 1.15;
        ctx.globalAlpha = dabBaseAlpha * 0.38 * tooth2;
        ctx.beginPath();
        ctx.arc(px + jx2, py + jy2, Math.max(0.55, baseW * 0.24), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (tool === "highlighter" || tool === "highlighter2") {
    ctx.globalCompositeOperation = isDarkPaper ? "screen" : "multiply";
    ctx.globalAlpha = isDarkPaper ? 0.36 : 0.32;
    ctx.strokeStyle = color || "#fde047";
    ctx.lineWidth = (width || 26) * 1.08 * uiScale;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (p2) {
      ctx.quadraticCurveTo(x1, y1, (x1 + p2[0] * pageW) * 0.5, (y1 + p2[1] * pageH) * 0.5);
    } else {
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  } else {
    const speedFactor = Math.max(0.65, Math.min(1.25, 1.22 - (Number(vel) || 0.25) * 0.35));
    ctx.globalCompositeOperation = isDarkPaper ? "screen" : "multiply";
    ctx.globalAlpha = isDarkPaper ? 0.88 : 0.86;
    ctx.strokeStyle = color || (isDarkPaper ? "#e8e2d4" : "#24180e");
    ctx.lineWidth = (width || 4.0) * speedFactor * uiScale;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (p2) {
      ctx.quadraticCurveTo(x1, y1, (x1 + p2[0] * pageW) * 0.5, (y1 + p2[1] * pageH) * 0.5);
    } else {
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function sbDrawFullStroke(ctx, s, isDarkPaper, pageW, pageH, uiScale) {
  const pts = s && s.pts;
  if (!Array.isArray(pts) || pts.length === 0) return;
  const tool = s.tool || "pen";
  if (pts.length === 1) {
    sbDrawStrokeSegment(ctx, tool, s.color, s.width, pts[0], pts[0], null, 0.2, isDarkPaper, pageW, pageH, uiScale);
    return;
  }
  if (tool === "highlighter" || tool === "highlighter2") {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = isDarkPaper ? "screen" : "multiply";
    ctx.globalAlpha = isDarkPaper ? 0.36 : 0.32;
    ctx.strokeStyle = s.color || "#fde047";
    ctx.lineWidth = (s.width || 26) * 1.08 * uiScale;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * pageW, pts[0][1] * pageH);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const mx = (prev[0] + cur[0]) * 0.5 * pageW;
      const my = (prev[1] + cur[1]) * 0.5 * pageH;
      ctx.quadraticCurveTo(prev[0] * pageW, prev[1] * pageH, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * pageW, last[1] * pageH);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const vels = Array.isArray(s.vels) ? s.vels : null;
  let curStart = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const mid = [(prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5];
    const vel = vels && typeof vels[i] === "number"
      ? vels[i]
      : Math.min(1.6, Math.hypot((cur[0] - prev[0]) * pageW, (cur[1] - prev[1]) * pageH) * 0.04);
    sbDrawStrokeSegment(ctx, tool, s.color, s.width, curStart, prev, cur, vel, isDarkPaper, pageW, pageH, uiScale);
    curStart = mid;
  }
  const last = pts[pts.length - 1];
  const lastVel = vels && typeof vels[pts.length - 1] === "number" ? vels[pts.length - 1] : 0.25;
  sbDrawStrokeSegment(ctx, tool, s.color, s.width, curStart, last, null, lastVel, isDarkPaper, pageW, pageH, uiScale);
}

function bookArchY(s, arch) {
  const cs = clamp01(s);
  return Math.sin(Math.pow(cs, 0.72) * Math.PI) * arch * 0.52
       + (1.0 - Math.pow(1.0 - cs, 2.6)) * arch * 0.24;
}

function bookPageY(s, arch, thick, gutterY) {
  const cs = clamp01(s);
  const endY = BOARD_T + thick;
  return gutterY + (endY - gutterY) * Math.pow(cs, 0.45) + bookArchY(cs, arch);
}

function isSolidForAudit(obj) {
  if (!obj || !obj.isMesh || !obj.geometry || !obj.geometry.attributes.position) return false;
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur.userData && (cur.userData.isContactAO || cur.userData.isFX || cur.userData.ignoreGrounding)) return false;
    cur = cur.parent;
  }
  return true;
}

function computeSolidMinY(root) {
  if (!root) return null;
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let minY = Infinity;
  let found = false;
  root.traverse((obj) => {
    if (!isSolidForAudit(obj)) return;
    const pos = obj.geometry.attributes.position;
    const mw = obj.matrixWorld;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw);
      if (v.y < minY) minY = v.y;
      found = true;
    }
  });
  return found ? Number(minY.toFixed(4)) : null;
}

function buildArchedPageGeometry(side, arch, thick, gutterY) {
  const geo = new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, PAGE_SEGS_X, PAGE_SEGS_Z);
  geo.rotateX(-Math.PI / 2);
  updateArchedPageVertices(geo, side, arch, thick, gutterY);
  return geo;
}

function updateArchedPageVertices(geo, side, arch, thick, gutterY) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ux = uv.getX(i);
    const s = side < 0 ? (1.0 - ux) : ux;
    pos.setY(i, bookPageY(s, arch, thick, gutterY));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

function buildPageSkirtsGeometry(side, arch, thick, gutterY) {
  // side: -1 left (local x in [-BOOK_PW, 0]), +1 right (local x in [0, BOOK_PW])
  // z in [-BOOK_PH/2, +BOOK_PH/2], bottom = BOARD_T, top = bookPageY(s, arch, thick, gutterY)
  const positions = [];
  const uvs = [];
  const indices = [];
  let vBase = 0;

  const halfPH = BOOK_PH * 0.5;
  const pushQuad = (a, b, c, d, u0, u1, vBot, vTop) => {
    positions.push(
      a[0], a[1], a[2],
      b[0], b[1], b[2],
      c[0], c[1], c[2],
      d[0], d[1], d[2]
    );
    uvs.push(u0, vBot, u1, vBot, u1, vTop, u0, vTop);
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  };

  // Front (+Z) & Back (-Z) contoured skirts following exact arch profile
  for (let i = 0; i < PAGE_SEGS_X; i++) {
    const t0 = i / PAGE_SEGS_X;
    const t1 = (i + 1) / PAGE_SEGS_X;
    const x0 = side < 0 ? (-BOOK_PW * (1 - t0)) : (BOOK_PW * t0);
    const x1 = side < 0 ? (-BOOK_PW * (1 - t1)) : (BOOK_PW * t1);
    const s0 = side < 0 ? (1 - t0) : t0;
    const s1 = side < 0 ? (1 - t1) : t1;
    const y0 = bookPageY(s0, arch, thick, gutterY);
    const y1 = bookPageY(s1, arch, thick, gutterY);

    // Front (+Z) face CCW: BL, BR, TR, TL
    pushQuad(
      [x0, BOARD_T, halfPH],
      [x1, BOARD_T, halfPH],
      [x1, y1, halfPH],
      [x0, y0, halfPH],
      t0 * 2.0, t1 * 2.0, 0, 1
    );
    // Back (-Z) face CCW: BR, BL, TL, TR
    pushQuad(
      [x1, BOARD_T, -halfPH],
      [x0, BOARD_T, -halfPH],
      [x0, y0, -halfPH],
      [x1, y1, -halfPH],
      t1 * 2.0, t0 * 2.0, 0, 1
    );
  }

  // Outer vertical edge skirt (s = 1)
  const outerX = side < 0 ? -BOOK_PW : BOOK_PW;
  const outerY = bookPageY(1.0, arch, thick, gutterY);
  if (side > 0) {
    // +X outward face
    pushQuad(
      [outerX, BOARD_T, halfPH],
      [outerX, BOARD_T, -halfPH],
      [outerX, outerY, -halfPH],
      [outerX, outerY, halfPH],
      0, 2.8, 0, 1
    );
  } else {
    // -X outward face
    pushQuad(
      [outerX, BOARD_T, -halfPH],
      [outerX, BOARD_T, halfPH],
      [outerX, outerY, halfPH],
      [outerX, outerY, -halfPH],
      0, 2.8, 0, 1
    );
  }

  // Inner spine cap along s = 0 down to BOARD_T so no pinhole ever peeks from front/back
  const innerY = bookPageY(0.0, arch, thick, gutterY);
  if (side > 0) {
    pushQuad(
      [0, BOARD_T, -halfPH],
      [0, BOARD_T, halfPH],
      [0, innerY, halfPH],
      [0, innerY, -halfPH],
      0, 1, 0, 0.5
    );
  } else {
    pushQuad(
      [0, BOARD_T, halfPH],
      [0, BOARD_T, -halfPH],
      [0, innerY, -halfPH],
      [0, innerY, halfPH],
      0, 1, 0, 0.5
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildSilkRibbonGeometry(gutterY) {
  const halfPH = BOOK_PH * 0.5;
  const pts = [
    new THREE.Vector3(0.008, gutterY + 0.004, -halfPH + 0.02),
    new THREE.Vector3(0.010, gutterY + 0.006, -halfPH * 0.45),
    new THREE.Vector3(0.012, gutterY + 0.007, 0.0),
    new THREE.Vector3(0.016, gutterY + 0.008, halfPH * 0.55),
    new THREE.Vector3(0.022, gutterY + 0.007, halfPH - 0.02),
    new THREE.Vector3(0.028, gutterY - 0.004, halfPH + 0.028),
    new THREE.Vector3(0.036, Math.max(0.022, BOARD_T * 0.85), halfPH + 0.068),
    new THREE.Vector3(0.052, 0.009, halfPH + 0.135),
    new THREE.Vector3(0.088, 0.0065, halfPH + 0.255),
    new THREE.Vector3(0.138, 0.0062, halfPH + 0.390),
    new THREE.Vector3(0.185, 0.0060, halfPH + 0.500),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.35);
  const segs = 44;
  const halfW = 0.032;
  const positions = [];
  const uvs = [];
  const indices = [];

  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3();
  const side = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPoint(t, p);
    curve.getTangent(t, fwd);
    // Keep ribbon cross-width horizontal across X
    side.set(fwd.z, 0, -fwd.x);
    if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
    else side.normalize();
    if (side.x < 0) side.negate();

    const wScale = 1.0 + Math.sin(t * Math.PI) * 0.08;
    const hw = halfW * wScale;
    const ySafe = Math.max(0.0055, p.y);
    positions.push(
      p.x - side.x * hw, ySafe, p.z - side.z * hw,
      p.x + side.x * hw, ySafe, p.z + side.z * hw
    );
    uvs.push(0, t * 4.0, 1, t * 4.0);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  // Swallowtail notch tip extending cleanly past the last row
  const endP = curve.getPoint(1.0);
  const endT = curve.getTangent(1.0);
  const endS = new THREE.Vector3(endT.z, 0, -endT.x);
  if (endS.lengthSq() < 0.0001) endS.set(1, 0, 0);
  else endS.normalize();
  if (endS.x < 0) endS.negate();
  const tipL = endP.clone().addScaledVector(endS, -halfW * 1.04).addScaledVector(endT, 0.085);
  const tipR = endP.clone().addScaledVector(endS, halfW * 1.04).addScaledVector(endT, 0.085);
  const tipM = endP.clone().addScaledVector(endT, 0.025);
  const lastRow = segs * 2;
  const idxL = positions.length / 3;
  positions.push(
    tipL.x, 0.0058, tipL.z,
    tipM.x, 0.0058, tipM.z,
    tipR.x, 0.0058, tipR.z
  );
  uvs.push(0, 4.2, 0.5, 4.05, 1, 4.2);
  indices.push(lastRow, idxL, idxL + 1, lastRow, idxL + 1, lastRow + 1, lastRow + 1, idxL + 1, idxL + 2);

  void up;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ==================== GLSL SHADERS ====================

const BASIC_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Outdoor weather plane behind real 3D recessed beveled leaded wood muntins!
// 100% 7-mode Bookshelf parity: 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night, 6=hail
// Uses locked per-interior vista texture transformed live by atmospheric GLSL!
const OUTDOOR_WIN_FRAG = `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uMode; // 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night, 6=hail
uniform float uIntensity;
uniform float uLightning;
uniform vec2 uParallax;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 pUv = (vUv - 0.5) * 0.90 + 0.5 + uParallax;
  float breeze = (uMode > 2.5 && uMode < 3.5) ? 0.008 * uIntensity : ((uMode > 1.5 && uMode < 2.5) || uMode > 5.5 ? 0.0045 * uIntensity : 0.002);
  pUv.x += sin(uTime * 1.35 + pUv.y * 4.4) * breeze * smoothstep(0.25, 0.90, pUv.y);
  pUv = clamp(pUv, 0.003, 0.997);

  vec3 fallbackSky = mix(vec3(0.24, 0.30, 0.38), vec3(0.56, 0.64, 0.72), pUv.y);
  vec3 bg = uHasMap > 0.5 ? texture2D(uMap, pUv).rgb : fallbackSky;

  // 7-mode atmospheric grade matching 3D Bookshelf
  if (uMode < 0.5) {
    bg *= vec3(1.04, 0.99, 0.92);
  } else if (uMode < 1.5) {
    bg *= vec3(1.12, 1.06, 0.93);
    float sunBloom = exp(-length((vUv - vec2(0.68, 0.78)) * vec2(1.1, 1.4)) * 2.5);
    bg += vec3(1.0, 0.90, 0.62) * sunBloom * 0.28;
  } else if (uMode < 2.5) {
    bg *= vec3(0.74, 0.82, 0.92);
  } else if (uMode < 3.5) {
    bg *= vec3(0.48, 0.56, 0.72);
  } else if (uMode < 4.5) {
    bg = mix(bg * vec3(0.94, 0.98, 1.08), vec3(0.90, 0.95, 1.0), 0.14 * uIntensity);
  } else if (uMode < 5.5) {
    bg *= vec3(0.22, 0.30, 0.52);
  } else {
    bg *= vec3(0.62, 0.70, 0.84);
  }

  // Mid-depth drifting exterior clouds / mist / sunbeams / night stars
  vec2 cUv = (vUv - 0.5) * 0.88 + 0.5 + uParallax * 1.55;
  float cloudSpeed = (uMode > 2.5 && uMode < 3.5) ? 0.068 : (uMode > 5.5 ? 0.056 : (uMode > 1.5 && uMode < 2.5 ? 0.036 : 0.018));
  float c1 = fbm(vec2(cUv.x * 3.4 + uTime * cloudSpeed, cUv.y * 2.2));
  float c2 = fbm(vec2(cUv.x * 5.8 - uTime * cloudSpeed * 0.7, cUv.y * 3.6 + 4.1));
  float skyMask = smoothstep(0.28, 0.82, cUv.y);

  if (uMode < 1.5) {
    float beam = sin((cUv.x * 4.4 - cUv.y * 2.8) + uTime * 0.14) * 0.5 + 0.5;
    beam = pow(beam, 2.8) * smoothstep(0.16, 0.92, cUv.y) * smoothstep(0.98, 0.10, cUv.x);
    float bAmt = uMode > 0.5 ? 0.22 : 0.11;
    bg += vec3(1.0, 0.92, 0.72) * (beam * bAmt + c1 * skyMask * 0.08);
  } else if (uMode > 4.5 && uMode < 5.5) {
    vec2 sg = cUv * vec2(52.0, 42.0);
    vec2 sid = floor(sg);
    float sr = hash21(sid + 13.7);
    if (sr > 0.964) {
      float sd = length(fract(sg) - 0.5);
      float tw = 0.55 + 0.45 * sin(uTime * (1.8 + fract(sr * 19.3) * 2.8) + sr * 40.0);
      float star = smoothstep(0.18, 0.02, sd) * tw * smoothstep(0.42, 0.80, cUv.y);
      bg += vec3(0.84, 0.91, 1.0) * star * 0.92;
    }
    float moonD = length((cUv - vec2(0.72, 0.78)) * vec2(1.4, 1.0));
    bg += vec3(0.60, 0.74, 1.0) * exp(-moonD * moonD * 16.0) * 0.36;
    bg += vec3(0.28, 0.38, 0.60) * smoothstep(0.46, 0.84, c1) * skyMask * 0.20;
  } else {
    vec3 cloudCol = (uMode > 3.5 && uMode < 4.5) ? vec3(0.88, 0.93, 1.0) : (uMode > 2.5 && uMode < 3.5 ? vec3(0.32, 0.38, 0.50) : vec3(0.52, 0.60, 0.72));
    float cloudAmt = smoothstep(0.40, 0.82, c1 * 0.65 + c2 * 0.35) * skyMask * (0.22 + 0.22 * uIntensity);
    bg = mix(bg, cloudCol, cloudAmt);
    float lowMist = smoothstep(0.42, 0.02, cUv.y) * (0.14 + 0.18 * uIntensity) * (0.65 + 0.35 * c2);
    bg = mix(bg, cloudCol * 0.94, lowMist);
  }

  if (uLightning > 0.01) {
    float lCloud = smoothstep(0.30, 0.78, c1) * smoothstep(0.25, 0.85, cUv.y);
    bg = mix(bg, vec3(0.90, 0.95, 1.0), clamp(uLightning * (0.45 + 0.45 * lCloud), 0.0, 0.88));
  }

  gl_FragColor = vec4(clamp(bg, 0.0, 1.0), 1.0);
}
`;

// Recessed window glass pane overlay: sliding raindrops, hail impact rings, snow frost, moonlit sheen
const BOOK_GLASS_FRAG = `
uniform float uTime;
uniform float uMode; // 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night, 6=hail
uniform float uIntensity;
uniform float uLightning;
varying vec2 vUv;

float gHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

void main() {
  vec3 col = vec3(0.85, 0.92, 1.0);
  float alpha = 0.0;

  float diag = smoothstep(0.42, 0.0, abs((vUv.x - 0.32) - (1.0 - vUv.y) * 0.45));
  alpha += diag * 0.030;

  if (uMode > 1.5 && uMode < 3.5) {
    // Rain & Storm: sliding droplets + vertical condensation streaks
    for (int layer = 0; layer < 2; layer++) {
      float sx = layer == 0 ? 12.0 : 20.0;
      float sy = layer == 0 ? 7.5 : 13.0;
      vec2 g = vUv * vec2(sx, sy);
      g.y += uTime * (layer == 0 ? 0.18 : 0.32) * (0.65 + 0.45 * uIntensity);
      vec2 cid = floor(g);
      float rnd = gHash(cid + float(layer) * 37.3);
      if (rnd > (layer == 0 ? 0.54 : 0.60)) {
        vec2 lf = fract(g) - 0.5;
        vec2 off = vec2(gHash(cid + 5.1) - 0.5, gHash(cid + 17.7) - 0.5) * 0.46;
        vec2 d = (lf - off) * vec2(1.0, 0.78);
        float rad = mix(0.08, 0.17, fract(rnd * 13.3));
        float dist = length(d);
        float bead = smoothstep(rad, rad * 0.35, dist);
        float spec = smoothstep(rad * 0.48, rad * 0.08, length(d - vec2(-rad * 0.26, rad * 0.28)));
        float trail = smoothstep(rad * 0.42, 0.0, abs(d.x)) * smoothstep(0.0, 0.44, -d.y) * smoothstep(0.56, 0.05, -d.y) * 0.24;
        alpha += (bead * 0.15 + spec * 0.36 + trail) * uIntensity;
        col = mix(col, vec3(0.92, 0.96, 1.0), spec);
      }
    }
    alpha += smoothstep(0.24, 0.0, vUv.y) * 0.16 * uIntensity;
  } else if (uMode > 3.5 && uMode < 4.5) {
    // Snow: crystalline winter frost framing glass corners & perimeter
    float edgeX = min(vUv.x, 1.0 - vUv.x);
    float edgeY = min(vUv.y, 1.0 - vUv.y);
    float rim = smoothstep(0.24, 0.0, min(edgeX, edgeY));
    float crystal = gHash(floor(vUv * vec2(96.0, 64.0)));
    alpha += rim * (0.24 + 0.18 * crystal) * (0.55 + 0.45 * uIntensity);
    col = vec3(0.90, 0.96, 1.0);
  } else if (uMode > 5.5) {
    // Hail: circular glistening ice impacts + expanding concentric glass splash rings
    vec2 hGrid = vUv * vec2(15.0, 11.0);
    vec2 hId = floor(hGrid);
    vec2 hGv = fract(hGrid) - 0.5;
    float hSeed = gHash(hId);
    float cycle = fract(uTime * (1.4 + hSeed * 1.5) + hSeed * 17.0);
    vec2 hOff = (vec2(gHash(hId + 3.1), gHash(hId + 7.7)) - 0.5) * 0.52;
    float dist = length(hGv - hOff);
    float core = smoothstep(0.11, 0.02, dist) * (1.0 - smoothstep(0.0, 0.35, cycle));
    float ringR = mix(0.04, 0.32, cycle);
    float ring = smoothstep(0.045, 0.008, abs(dist - ringR)) * (1.0 - cycle) * 0.85;
    float activeCell = step(0.58 - uIntensity * 0.24, gHash(hId + floor(uTime * (1.4 + hSeed * 1.5) + hSeed * 17.0)));
    float impact = (core + ring) * activeCell * (0.65 + 0.45 * uIntensity);
    col = mix(vec3(0.80, 0.91, 1.0), vec3(0.98, 1.0, 1.0), clamp(core + ring * 0.5, 0.0, 1.0));
    alpha += impact * 0.52 + 0.06 * uIntensity;
  } else if (uMode > 0.5 && uMode < 1.5) {
    // Sun: warm sunlit golden glass glow
    float beam = smoothstep(0.05, 0.42, sin(vUv.x * 8.5 + vUv.y * 5.0 + uTime * 0.14) * 0.5 + 0.5);
    col = vec3(1.0, 0.94, 0.78);
    alpha += beam * 0.075;
  } else if (uMode > 4.5 && uMode < 5.5) {
    // Night: subtle moonlit glass reflection
    col = vec3(0.76, 0.86, 1.0);
    alpha += diag * 0.045;
  }

  if (uLightning > 0.01) {
    alpha += uLightning * 0.10;
    col = vec3(0.94, 0.97, 1.0);
  }

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.58));
}
`;

// Branching exterior lightning bolt strictly behind glass during storm flashes
const BOOK_LIGHTNING_FRAG = `
uniform float uFlash;
uniform float uSeed;
varying vec2 vUv;
float lHash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  if (uFlash < 0.02) discard;
  float y = 1.0 - vUv.y;
  float jag = sin(y * 19.0 + uSeed * 11.0) * 0.055 + sin(y * 47.0 + uSeed * 23.0) * 0.022;
  float cx = 0.48 + (lHash(uSeed) - 0.5) * 0.30 + jag;
  float d = abs(vUv.x - cx);
  float core = exp(-d * 135.0);
  float halo = exp(-d * 22.0) * 0.55;
  vec3 col = vec3(0.80, 0.90, 1.0) * (core * 2.4 + halo) * uFlash;
  gl_FragColor = vec4(col, clamp((core + halo) * uFlash, 0.0, 1.0));
}
`;

// Multi-layer 3D Fireplace GLSL animated licking flames (rich crimson->orange->gold)
const HEARTH_FLAME_FRAG = `
uniform float uTime;
uniform float uFireOn;
uniform float uSeed;
varying vec2 vUv;

float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float fNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x),
    mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * fNoise(p);
    p = p * 2.04 + vec2(1.9, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  if (uFireOn < 0.01) discard;
  vec2 uv = vUv;
  float tx = (uv.x - 0.5) * 2.0;
  float adv1 = fFbm(vec2(uv.x * 5.2 + uSeed, uv.y * 4.2 - uTime * 2.3));
  float adv2 = fFbm(vec2(uv.x * 8.4 + 3.1 - uSeed, uv.y * 6.2 - uTime * 3.5));
  float warpX = (adv1 - 0.5) * 0.44 + (adv2 - 0.5) * 0.24;

  float tL = exp(-pow((tx + 0.42 + warpX * 0.92 + sin(uTime * 2.4 + uv.y * 6.0 + uSeed) * 0.08) / mix(0.24, 0.065, uv.y), 2.0));
  float tC = exp(-pow((tx - 0.02 + warpX * 1.12 + sin(uTime * 2.8 + uv.y * 7.2 + 1.1 + uSeed) * 0.09) / mix(0.30, 0.082, uv.y), 2.0));
  float tR = exp(-pow((tx - 0.40 + warpX * 0.94 + cos(uTime * 2.6 + uv.y * 6.3 + uSeed) * 0.08) / mix(0.22, 0.062, uv.y), 2.0));
  float tongues = tL * 0.85 + tC * 1.08 + tR * 0.82;

  float lick = fFbm(vec2((tx + warpX * 1.1) * 6.2 + uSeed, uv.y * 5.2 - uTime * 3.7));
  float carve = smoothstep(0.22, 0.78, lick);
  float vEnv = smoothstep(0.02, 0.20, uv.y) * (1.0 - smoothstep(0.34, 0.94, uv.y));
  float flame = clamp(tongues * carve * vEnv * 1.55 - 0.05, 0.0, 1.0);
  if (flame < 0.015) discard;

  vec3 fCol = mix(vec3(0.62, 0.06, 0.005), vec3(0.98, 0.28, 0.02), smoothstep(0.04, 0.36, flame));
  fCol = mix(fCol, vec3(1.0, 0.58, 0.08), smoothstep(0.36, 0.70, flame));
  fCol = mix(fCol, vec3(1.0, 0.90, 0.48), smoothstep(0.74, 0.98, flame));
  float blueBase = smoothstep(0.24, 0.08, uv.y) * smoothstep(0.03, 0.16, uv.y) * smoothstep(0.18, 0.60, flame) * 0.45;
  fCol = mix(fCol, vec3(0.24, 0.42, 0.96), blueBase);

  float flick = 0.90 + 0.06 * sin(uTime * 2.1 + uSeed) + 0.04 * sin(uTime * 3.7);
  float alpha = clamp(flame * 1.12 * uFireOn, 0.0, 0.96);
  gl_FragColor = vec4(fCol * flick * 1.28 * alpha, alpha);
}
`;

// Glowing pulsing coal & ember bed inside 3D fireplace
const HEARTH_EMBER_FRAG = `
uniform float uTime;
uniform float uFireOn;
varying vec2 vUv;

float eHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float eNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(eHash(i), eHash(i + vec2(1.0, 0.0)), f.x),
    mix(eHash(i + vec2(0.0, 1.0)), eHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 c = (vUv - 0.5) * 2.0;
  float r = length(c * vec2(1.0, 1.25));
  float mask = smoothstep(1.02, 0.42, r);
  float n1 = eNoise(vUv * 18.0 + vec2(0.0, uTime * 0.08));
  float n2 = eNoise(vUv * 36.0 - vec2(uTime * 0.05, 0.0));
  float coal = n1 * 0.65 + n2 * 0.35;
  float pulse = 0.72 + 0.28 * sin(uTime * 2.6 + coal * 9.0 + vUv.x * 7.0);
  vec3 ash = vec3(0.05, 0.035, 0.028) * (0.65 + 0.6 * coal);
  vec3 hot = mix(vec3(0.42, 0.05, 0.005), vec3(1.0, 0.48, 0.06), smoothstep(0.30, 0.76, coal)) * pulse * 1.45;
  vec3 col = mix(ash, hot, uFireOn * mask * smoothstep(0.24, 0.72, coal));
  gl_FragColor = vec4(col, 1.0);
}
`;

// GPU-driven rising glowing fireplace sparks
const HEARTH_SPARK_VERT = `
attribute vec3 aSeed;
attribute float aSize;
uniform float uTime;
uniform float uFireOn;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float life = fract(aSeed.x + uTime * aSeed.y);
  vec3 p = position;
  p.y += life * 1.24;
  p.x += sin(uTime * 2.6 + aSeed.z + life * 6.0) * 0.14 * (0.3 + life);
  p.z += cos(uTime * 2.1 + aSeed.z + life * 4.5) * 0.06 * life;
  float cool = pow(1.0 - life, 0.75);
  vColor = vec3(1.0, 0.86 - life * 0.62, max(0.02, 0.28 - life * 0.25)) * cool;
  vAlpha = 0.92 * uFireOn * smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.74, 1.0, life));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aSize * uPixelRatio * (7.5 / max(1.5, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;

const HEARTH_SPARK_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vAlpha < 0.01) discard;
  float glow = exp(-d * d * 18.0);
  gl_FragColor = vec4(vColor * 1.5, glow * vAlpha);
}
`;

// GPU-driven 3D outdoor rain streaks (strictly outside window glass pane)
const BOOK_RAIN_VERT = `
attribute vec3 aOffset;
attribute float aSpeed;
attribute float aSeed;
uniform float uTime;
uniform float uWind;
uniform float uHeight;
varying float vAlpha;
varying vec2 vUv;
void main() {
  vUv = uv;
  float t = fract(aSeed + uTime * aSpeed);
  vec3 pos = aOffset;
  pos.y = (0.5 - t) * uHeight;
  pos.x += (t - 0.5) * uWind * uHeight;
  float tilt = atan(uWind, 1.0);
  float c = cos(tilt);
  float s = sin(tilt);
  vec2 r = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vec3 worldPos = pos + vec3(r.x, r.y, 0.0);
  vAlpha = smoothstep(0.0, 0.10, t) * smoothstep(1.0, 0.88, t);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
`;

const BOOK_RAIN_FRAG = `
uniform float uOpacity;
uniform float uLightning;
varying float vAlpha;
varying vec2 vUv;
void main() {
  float core = smoothstep(0.5, 0.05, abs(vUv.x - 0.5));
  float taper = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
  vec3 col = mix(vec3(0.76, 0.87, 0.98), vec3(0.96, 0.98, 1.0), uLightning * 0.7);
  gl_FragColor = vec4(col, core * taper * vAlpha * uOpacity);
}
`;

// GPU-driven 3D depth-sorted drifting snowflakes
const BOOK_SNOW_VERT = `
attribute float aSize;
attribute float aSpeed;
attribute float aPhase;
uniform float uTime;
uniform float uPixelRatio;
uniform float uHeight;
varying float vAlpha;
varying float vDepth;
void main() {
  float t = fract(aPhase + uTime * aSpeed);
  vec3 p = position;
  p.y = (0.5 - t) * uHeight;
  p.x += sin(uTime * 0.95 + aPhase * 12.5 + p.y * 1.1) * 0.16;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = clamp((-mv.z - 2.4) / 3.2, 0.0, 1.0);
  vAlpha = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.86, t) * mix(0.95, 0.48, vDepth);
  gl_PointSize = aSize * uPixelRatio * (5.2 / max(1.5, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;

const BOOK_SNOW_FRAG = `
uniform float uOpacity;
varying float vAlpha;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float soft = smoothstep(0.5, 0.10, d);
  float core = smoothstep(0.28, 0.0, d);
  vec3 col = mix(vec3(0.96, 0.99, 1.0), vec3(0.80, 0.89, 0.98), vDepth * 0.5);
  gl_FragColor = vec4(col, (soft * 0.68 + core * 0.32) * vAlpha * uOpacity);
}
`;

// GPU-driven 3D glossy faceted tumbling hailstones (IcosahedronGeometry, zero blocky flat squares)
const BOOK_HAIL_VERT = `
attribute vec3 aOffset;
attribute float aSpeed;
attribute float aSeed;
attribute float aScale;
uniform float uTime;
uniform float uWind;
uniform float uHeight;
varying vec3 vNormal;
varying float vAlpha;
void main() {
  float t = fract(aSeed + uTime * aSpeed);
  float a = uTime * (4.2 + aSeed * 5.0) + aSeed * 19.0;
  float ca = cos(a), sa = sin(a);
  float cb = cos(a * 0.73), sb = sin(a * 0.73);
  vec3 p = position * aScale;
  p = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
  p = vec3(p.x, p.y * cb - p.z * sb, p.y * sb + p.z * cb);
  vec3 n = normal;
  n = vec3(n.x * ca - n.z * sa, n.y, n.x * sa + n.z * ca);
  n = vec3(n.x, n.y * cb - n.z * sb, n.y * sb + n.z * cb);
  vec3 cPos = aOffset;
  cPos.y = (0.5 - t) * uHeight;
  cPos.x += (t - 0.5) * uWind * uHeight;
  vNormal = normalize(normalMatrix * n);
  vAlpha = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.90, t);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(cPos + p, 1.0);
}
`;

const BOOK_HAIL_FRAG = `
uniform float uOpacity;
varying vec3 vNormal;
varying float vAlpha;
void main() {
  vec3 lDir = normalize(vec3(-0.4, 0.75, 0.55));
  float diff = max(0.0, dot(normalize(vNormal), lDir));
  float spec = pow(max(0.0, dot(reflect(-lDir, normalize(vNormal)), vec3(0.0, 0.0, 1.0))), 18.0);
  vec3 col = mix(vec3(0.58, 0.72, 0.86), vec3(0.95, 0.99, 1.0), diff * 0.78 + 0.22) + vec3(0.95, 0.98, 1.0) * spec * 0.85;
  gl_FragColor = vec4(col, vAlpha * uOpacity);
}
`;

// ==================== HIGH-DPI REAL BOOK PAGINATOR (1120x1540) ====================

class BookCanvasPaginator {
  constructor(book, content, paperDef, fontSize, onAsyncAsset, opts = {}) {
    this.book = book || { id: "", title: "", authors: [], has_cover: false };
    this.content = content || { mode: "reflow", chapters: [] };
    this.paperDef = paperDef || PAPER_STYLES[0];
    this.fontSize = Math.max(14, Math.min(28, Number(fontSize) || 18));
    this.onAsyncAsset = onAsyncAsset;
    this.onPaginationProgress = (opts && typeof opts.onPaginationProgress === "function") ? opts.onPaginationProgress : null;
    this.pages = [];
    this.imgCache = new Map();
    this.coverImg = null;
    this._pagIdleHandle = 0;
    this._pagIdleIsRic = false;
    this._pagState = null;
    this._pagDone = true;
    this._destroyed = false;
    this._loadCover();
    const initialTarget = (opts && Number.isFinite(opts.initialTargetPages)) ? Math.max(6, opts.initialTargetPages) : 10;
    this.paginate(initialTarget);
  }

  _loadCover() {
    if (!this.book || !this.book.id || !this.book.has_cover) return;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      this.coverImg = im;
      if (this.onAsyncAsset) this.onAsyncAsset(0);
    };
    im.onerror = () => {
      const im2 = new Image();
      im2.onload = () => { this.coverImg = im2; if (this.onAsyncAsset) this.onAsyncAsset(0); };
      im2.src = `/api/cover/${encodeURIComponent(this.book.id)}`;
    };
    im.src = `/api/cover-hd/${encodeURIComponent(this.book.id)}`;
  }

  _getImg(src) {
    if (!src) return null;
    if (this.imgCache.has(src)) return this.imgCache.get(src);
    const rec = { img: new Image(), loaded: false, failed: false };
    rec.img.crossOrigin = "anonymous";
    rec.img.onload = () => {
      rec.loaded = true;
      if (this.onAsyncAsset) this.onAsyncAsset(-1);
    };
    rec.img.onerror = () => { rec.failed = true; };
    rec.img.src = src;
    this.imgCache.set(src, rec);
    return rec;
  }

  _measureCtx() {
    if (!this._mCv) {
      this._mCv = document.createElement("canvas");
      this._mCv.width = 16;
      this._mCv.height = 16;
      this._mCtx = this._mCv.getContext("2d");
    }
    return this._mCtx;
  }

  _wrapLines(ctx, text, maxW, firstIndent = 0) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = [];
    let curW = 0;
    const spW = ctx.measureText(" ").width;
    let avail = maxW - firstIndent;

    for (let i = 0; i < words.length; i++) {
      let w = words[i];
      let ww = ctx.measureText(w).width;
      if (ww > avail && cur.length === 0) {
        let part = "";
        for (const ch of w) {
          const nw = ctx.measureText(part + ch).width;
          if (nw > avail && part.length > 0) {
            lines.push({ words: [part], isLast: false, indent: lines.length === 0 ? firstIndent : 0 });
            avail = maxW;
            part = ch;
          } else {
            part += ch;
          }
        }
        w = part;
        ww = ctx.measureText(w).width;
      }

      const addW = cur.length ? spW + ww : ww;
      if (cur.length && curW + addW > avail) {
        lines.push({ words: cur, isLast: false, indent: lines.length === 0 ? firstIndent : 0 });
        cur = [w];
        curW = ww;
        avail = maxW;
      } else {
        cur.push(w);
        curW += addW;
      }
    }
    if (cur.length) {
      lines.push({ words: cur, isLast: true, indent: lines.length === 0 ? firstIndent : 0 });
    }
    return lines;
  }

  _extractBlocks(html) {
    const blocks = [];
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const walk = (node) => {
      if (!node || !node.childNodes) return;
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          const txt = (child.nodeValue || "").trim();
          if (txt) blocks.push({ type: "p", text: txt });
          continue;
        }
        if (child.nodeType !== 1) continue;
        const tag = child.tagName.toLowerCase();
        if (tag === "script" || tag === "style") continue;
        if (tag === "figure") {
          const img = child.querySelector("img");
          const cap = child.querySelector("figcaption");
          if (img && img.getAttribute("src")) {
            blocks.push({
              type: "img",
              src: img.getAttribute("src"),
              caption: cap ? cap.textContent.trim() : (img.getAttribute("alt") || "").trim(),
            });
          } else if (cap) {
            blocks.push({ type: "p", text: cap.textContent.trim(), italic: true });
          }
          continue;
        }
        if (tag === "img") {
          const src = child.getAttribute("src");
          if (src) blocks.push({ type: "img", src, caption: (child.getAttribute("alt") || "").trim() });
          continue;
        }
        if (/^h[1-6]$/.test(tag)) {
          const txt = child.textContent.trim();
          if (txt) blocks.push({ type: "h", level: Number(tag[1]), text: txt });
          continue;
        }
        if (tag === "hr") {
          blocks.push({ type: "hr" });
          continue;
        }
        if (tag === "blockquote") {
          const txt = child.textContent.replace(/\s+/g, " ").trim();
          if (txt) blocks.push({ type: "quote", text: txt });
          continue;
        }
        if (tag === "p" || tag === "li") {
          if (child.querySelector("img")) {
            walk(child);
            continue;
          }
          const txt = child.textContent.replace(/\s+/g, " ").trim();
          if (txt) blocks.push({ type: "p", text: (tag === "li" ? "- " : "") + txt });
          continue;
        }
        walk(child);
      }
    };
    walk(doc.body);
    return blocks;
  }

  _cancelLazyPaginate() {
    if (!this._pagIdleHandle) return;
    try {
      if (this._pagIdleIsRic && typeof cancelIdleCallback === "function") {
        cancelIdleCallback(this._pagIdleHandle);
      } else {
        clearTimeout(this._pagIdleHandle);
      }
    } catch (err) {
      _logBookCatch("cancelLazyPaginate", err);
    }
    this._pagIdleHandle = 0;
    this._pagIdleIsRic = false;
  }

  _finalizePaginationTail() {
    if (!this._pagState || this._pagDone) return;
    const chs = this._pagState.chs || [];
    if (this._pagState.curItems.length) {
      this.pages.push({
        type: "flow",
        chIdx: this._pagState.curChIdx,
        chTitle: this._pagState.curChTitle,
        items: this._pagState.curItems,
      });
      this._pagState.curItems = [];
    }
    if (this.pages.length < 4) {
      while (this.pages.length < 4) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
    }
    if (this.pages.length % 2 === 1) {
      this.pages.push({ type: "blank", chIdx: Math.max(0, chs.length - 1), chTitle: "" });
    }
    this._pagDone = true;
    this._pagState = null;
    this._cancelLazyPaginate();
    if (this.onPaginationProgress) {
      try { this.onPaginationProgress(this.pages.length, true); } catch (err) { _logBookCatch("paginationDoneCb", err); }
    }
  }

  _stepPaginationWork(targetPages = Infinity, budgetMs = 4.5, stopAfterChapter = -1) {
    const st = this._pagState;
    if (!st || this._pagDone || this._destroyed) return true;
    const t0 = performance.now();
    const { chs, ctx, bodySz, bodyLH, paraGap, indentPx, maxY } = st;

    const flushPage = () => {
      if (st.curItems.length) {
        this.pages.push({ type: "flow", chIdx: st.curChIdx, chTitle: st.curChTitle, items: st.curItems });
        st.curItems = [];
        st.y = 0;
      }
    };

    while (st.chIdx < chs.length) {
      if (st.blocks === null) {
        const ci = st.chIdx;
        const ch = chs[ci];
        const chTitle = (ch && ch.title) || `${ci + 1}`;
        const blocks = this._extractBlocks(ch ? ch.html : "");
        if (!blocks.length) {
          st.chIdx++;
          if (performance.now() - t0 >= budgetMs && this.pages.length >= targetPages && (stopAfterChapter < 0 || st.chIdx > stopAfterChapter)) {
            return false;
          }
          continue;
        }
        // Skip duplicate cover-only first chapter (already displayed on Page 2 cover_plate)
        if (ci === 0) {
          const chT = String((ch && ch.title) || "").trim().toLowerCase();
          const isCoverTitle = /^(обложка|cover|titlepage|титул|chapter\s*1)$/i.test(chT);
          const imgCount = blocks.filter((b) => b.type === "img").length;
          const proseLen = blocks.filter((b) => b.type === "p" || b.type === "quote").reduce((a, b) => a + (b.text || "").length, 0);
          if (imgCount >= 1 && proseLen < 90 && (isCoverTitle || blocks.length <= 3)) {
            st.chIdx++;
            continue;
          }
        }
        st.blocks = blocks;
        st.blkIdx = 0;
        st.curChIdx = ci;
        st.curChTitle = chTitle;
        st.curItems = [];
        st.y = 0;

        const firstIsH = blocks[0] && blocks[0].type === "h";
        if (!firstIsH && chTitle && chTitle !== this.book.title) {
          const hSz = Math.round(38 * Math.min(1.2, this.fontSize / 18.0) * UI_SCALE);
          ctx.font = `700 ${hSz}px Georgia, 'Times New Roman', serif`;
          const hLines = this._wrapLines(ctx, chTitle, SAFE_W - Math.round(20 * UI_SCALE), 0);
          st.curItems.push({ kind: "heading", lines: hLines, size: hSz, lh: Math.round(hSz * 1.25), y: Math.round(26 * UI_SCALE) });
          st.y = Math.round(26 * UI_SCALE) + hLines.length * Math.round(hSz * 1.25) + Math.round(36 * UI_SCALE);
        }
      }

      const blocks = st.blocks;
      while (st.blkIdx < blocks.length) {
        const blk = blocks[st.blkIdx++];
        if (blk.type === "hr") {
          const step = Math.round(52 * UI_SCALE);
          if (st.y + step > maxY) flushPage();
          st.curItems.push({ kind: "hr", y: st.y + Math.round(20 * UI_SCALE) });
          st.y += step;
        } else if (blk.type === "h") {
          const hSz = Math.round((blk.level <= 2 ? 38 : 31) * Math.min(1.2, this.fontSize / 18.0) * UI_SCALE);
          const hLH = Math.round(hSz * 1.24);
          ctx.font = `700 ${hSz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W - Math.round(12 * UI_SCALE), 0);
          const need = lines.length * hLH + Math.round(36 * UI_SCALE);
          if (st.y > Math.round(80 * UI_SCALE) && st.y + need + bodyLH * 2 > maxY) flushPage();
          st.curItems.push({ kind: "heading", lines, size: hSz, lh: hLH, y: st.y + Math.round(18 * UI_SCALE) });
          st.y += Math.round(18 * UI_SCALE) + lines.length * hLH + Math.round(26 * UI_SCALE);
        } else if (blk.type === "quote") {
          const qSz = Math.round(bodySz * 0.94);
          const qLH = Math.round(qSz * 1.44);
          ctx.font = `italic 400 ${qSz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W - Math.round(88 * UI_SCALE), 0);
          for (let li = 0; li < lines.length; li++) {
            if (st.y + qLH > maxY) flushPage();
            st.curItems.push({ kind: "quote_line", line: lines[li], size: qSz, lh: qLH, y: st.y, isFirst: li === 0, isLast: li === lines.length - 1 });
            st.y += qLH;
          }
          st.y += paraGap + Math.round(14 * UI_SCALE);
        } else if (blk.type === "img") {
          this._getImg(blk.src);
          const capSz = Math.round(21 * Math.min(1.1, this.fontSize / 18.0) * UI_SCALE);
          ctx.font = `400 ${capSz}px Georgia, 'Times New Roman', serif`;
          const capLines = blk.caption ? this._wrapLines(ctx, blk.caption, SAFE_W - Math.round(60 * UI_SCALE), 0) : [];
          const capH = capLines.length ? capLines.length * Math.round(capSz * 1.32) + Math.round(18 * UI_SCALE) : 0;
          const slotH = Math.round(440 * UI_SCALE);
          const totalH = slotH + capH + Math.round(34 * UI_SCALE);
          if (st.y > Math.round(24 * UI_SCALE) && st.y + totalH > maxY) flushPage();
          const finalH = Math.min(slotH, Math.max(Math.round(240 * UI_SCALE), maxY - st.y - capH - Math.round(36 * UI_SCALE)));
          st.curItems.push({
            kind: "img",
            src: blk.src,
            slotH: finalH,
            capLines,
            capSize: capSz,
            capLH: Math.round(capSz * 1.32),
            y: st.y + Math.round(14 * UI_SCALE),
          });
          st.y += Math.round(14 * UI_SCALE) + finalH + capH + Math.round(26 * UI_SCALE);
        } else {
          ctx.font = `400 ${bodySz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W, indentPx);
          for (let li = 0; li < lines.length; li++) {
            if (st.y + bodyLH > maxY) flushPage();
            st.curItems.push({ kind: "line", line: lines[li], size: bodySz, lh: bodyLH, y: st.y });
            st.y += bodyLH;
          }
          st.y += paraGap;
        }

        if ((st.blkIdx & 3) === 0 && this.pages.length >= targetPages && (stopAfterChapter < 0 || st.chIdx > stopAfterChapter)) {
          if (performance.now() - t0 >= budgetMs) {
            return false;
          }
        }
      }

      flushPage();
      st.blocks = null;
      st.blkIdx = 0;
      st.chIdx++;

      if (this.pages.length >= targetPages && (stopAfterChapter < 0 || st.chIdx > stopAfterChapter)) {
        if (budgetMs <= 0 || performance.now() - t0 >= budgetMs) {
          return false;
        }
      }
    }

    this._finalizePaginationTail();
    return true;
  }

  _scheduleIdlePagination() {
    if (this._pagDone || this._destroyed || this._pagIdleHandle) return;
    const runSlice = (deadline) => {
      this._pagIdleHandle = 0;
      this._pagIdleIsRic = false;
      if (this._pagDone || this._destroyed) return;
      const avail = (deadline && typeof deadline.timeRemaining === "function")
        ? Math.min(4.8, Math.max(2.0, deadline.timeRemaining() - 1.0))
        : 4.5;
      const prevCount = this.pages.length;
      const done = this._stepPaginationWork(prevCount + 1, avail, -1);
      if (!done && this.pages.length !== prevCount && this.onPaginationProgress) {
        try { this.onPaginationProgress(this.pages.length, false); } catch (err) { _logBookCatch("paginationStepCb", err); }
      }
      if (!done && !this._destroyed) {
        this._scheduleIdlePagination();
      }
    };
    if (typeof requestIdleCallback === "function") {
      this._pagIdleIsRic = true;
      this._pagIdleHandle = requestIdleCallback(runSlice, { timeout: 140 });
    } else {
      this._pagIdleIsRic = false;
      this._pagIdleHandle = setTimeout(() => runSlice(null), 0);
    }
  }

  ensurePaginatedUpTo(targetPageIdx) {
    if (this._pagDone || this._destroyed) return;
    const need = Math.max(4, Number(targetPageIdx) + 4);
    if (this.pages.length >= need) return;
    this._cancelLazyPaginate();
    const done = this._stepPaginationWork(need, 180, -1);
    if (!done) this._scheduleIdlePagination();
  }

  ensureAllPaginated() {
    if (this._pagDone || this._destroyed) return;
    this._cancelLazyPaginate();
    while (!this._pagDone && !this._destroyed) {
      this._stepPaginationWork(Infinity, 500, Infinity);
    }
  }

  ensureChapterPaginated(chIdx) {
    if (this._pagDone || this._destroyed) return;
    if (this.pages.some((p) => p.type === "flow" && p.chIdx === chIdx)) return;
    this._cancelLazyPaginate();
    const done = this._stepPaginationWork(0, 260, chIdx);
    if (!done) this._scheduleIdlePagination();
  }

  paginate(initialTargetPages = 10) {
    this._cancelLazyPaginate();
    this.pages = [];
    this._pagDone = false;
    this._pagState = null;

    // Spread 0: Page 1 (Left) = Empty flyleaf, Page 2 (Right) = Book Cover
    // Spread 1: Page 3 (Left) = Empty verso page, Page 4 (Right) = Annotation / Start of Book
    this.pages.push({ type: "endpaper", chIdx: 0, chTitle: this.book.title || "" });
    this.pages.push({ type: "cover_plate", chIdx: 0, chTitle: this.book.title || "" });
    this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });

    const mode = this.content && this.content.mode;
    if (mode === "pdf" && this.content.raw_url) {
      this._initPdf(this.content.raw_url);
      const totalPdf = Math.max(2, Number(this.content.total_pages) || 2);
      for (let i = 1; i <= totalPdf; i++) {
        this.pages.push({ type: "pdf", pdfPage: i, chIdx: 0, chTitle: `${i} / ${totalPdf}` });
      }
      if (this.pages.length % 2 === 1) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
      this._pagDone = true;
      return;
    }
    if (mode === "comic") {
      const cpages = this.content.comic_pages || [];
      for (let i = 0; i < cpages.length; i++) {
        this.pages.push({
          type: "comic",
          src: cpages[i].url,
          chIdx: 0,
          chTitle: `${i + 1} / ${cpages.length}`,
        });
      }
      if (this.pages.length % 2 === 1) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
      this._pagDone = true;
      return;
    }

    const chs = (this.content && this.content.chapters) || [];
    const ctx = this._measureCtx();
    const scale = (this.fontSize / 18.0) * UI_SCALE;
    const bodySz = Math.round(27 * scale);
    const bodyLH = Math.round(bodySz * 1.48);
    const paraGap = Math.round(bodySz * 0.28);
    const indentPx = Math.round(38 * UI_SCALE);
    const maxY = SAFE_H;

    this._pagState = {
      chs,
      ctx,
      bodySz,
      bodyLH,
      paraGap,
      indentPx,
      maxY,
      chIdx: 0,
      blocks: null,
      blkIdx: 0,
      curChIdx: 0,
      curChTitle: "",
      curItems: [],
      y: 0,
    };

    const syncTarget = Math.max(6, Number(initialTargetPages) || 10);
    const done = this._stepPaginationWork(syncTarget, 16.0, -1);
    if (!done) {
      // Ensure at least 4 valid pages immediately so Spread 0/1 can always render on frame 1
      if (this.pages.length < 4 && !this._pagDone) {
        this._stepPaginationWork(4, 16.0, -1);
      }
      this._scheduleIdlePagination();
    }
  }

  _t(key, fallback) {
    if (window.STORM_APP && typeof window.STORM_APP.t === "function") {
      const v = window.STORM_APP.t(key);
      if (v && v !== key) return v;
    }
    return fallback;
  }

  clearPdfCache() {
    if (this._pdfCache) {
      for (const rec of this._pdfCache.values()) {
        if (rec && rec.cv) { rec.cv.width = 0; rec.cv.height = 0; }
      }
      this._pdfCache.clear();
    }
  }

  destroy() {
    this._destroyed = true;
    this._cancelLazyPaginate();
    this._pagState = null;
    this._pdfDestroyed = true;
    this._pdfLoading = false;
    this.clearPdfCache();
    if (this._pdfDoc) {
      try {
        if (typeof this._pdfDoc.destroy === "function") this._pdfDoc.destroy();
      } catch (err) {
        _logBookCatch("paginatorPdfDestroy", err);
      }
      this._pdfDoc = null;
    }
    if (this.imgCache) this.imgCache.clear();
  }

  _initPdf(url) {
    if (this._pdfLoading || this._pdfDoc) return;
    this._pdfLoading = true;
    this._pdfError = false;
    this._pdfDestroyed = false;
    this._pdfDoc = null;
    this._pdfCache = new Map();
    import("/vendor/pdf.min.mjs").then(async (pdfjs) => {
      try {
        if (this._pdfDestroyed) return;
        if (pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
        const doc = await pdfjs.getDocument({ url }).promise;
        if (this._pdfDestroyed) {
          if (doc && typeof doc.destroy === "function") doc.destroy().catch((e) => _logBookCatch("pdfDestroy", e));
          return;
        }
        this._pdfDoc = doc;
        this._pdfLoading = false;
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      } catch (err) {
        this._pdfLoading = false;
        this._pdfError = true;
        console.warn("SanctuaryBook PDF init failed:", err);
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      }
    }).catch((err) => {
      this._pdfLoading = false;
      this._pdfError = true;
      console.warn("SanctuaryBook PDF module load failed:", err);
      if (this.onAsyncAsset) this.onAsyncAsset(-1);
    });
  }

  _getPdfPage(n) {
    if (this._pdfError || this._pdfDestroyed || !this._pdfDoc) return null;
    if (!this._pdfCache) this._pdfCache = new Map();
    if (this._pdfCache.has(n)) {
      const existing = this._pdfCache.get(n);
      this._pdfCache.delete(n);
      this._pdfCache.set(n, existing);
      return existing;
    }
    while (this._pdfCache.size >= 12) {
      const oldKey = this._pdfCache.keys().next().value;
      if (oldKey === undefined) break;
      const oldRec = this._pdfCache.get(oldKey);
      this._pdfCache.delete(oldKey);
      if (oldRec && oldRec.cv) {
        oldRec.cv.width = 0;
        oldRec.cv.height = 0;
      }
    }
    const rec = { cv: document.createElement("canvas"), loaded: false, failed: false };
    this._pdfCache.set(n, rec);
    this._pdfDoc.getPage(n).then(async (pg) => {
      try {
        if (this._pdfDestroyed) return;
        const vp0 = pg.getViewport({ scale: 1.0 });
        const sc = Math.min((PAGE_W - 78) / vp0.width, (PAGE_H - 128) / vp0.height);
        const vp = pg.getViewport({ scale: sc });
        rec.cv.width = Math.max(1, Math.round(vp.width));
        rec.cv.height = Math.max(1, Math.round(vp.height));
        await pg.render({ canvasContext: rec.cv.getContext("2d"), viewport: vp }).promise;
        rec.loaded = true;
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      } catch (err) {
        rec.failed = true;
        console.warn("SanctuaryBook PDF page render failed:", n, err);
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      }
    }).catch((err) => {
      rec.failed = true;
      console.warn("SanctuaryBook PDF getPage failed:", n, err);
      if (this.onAsyncAsset) this.onAsyncAsset(-1);
    });
    return rec;
  }

  getChapterStartPage(chIdx) {
    this.ensureChapterPaginated(chIdx);
    const idx = this.pages.findIndex((p) => p.type === "flow" && p.chIdx === chIdx);
    return idx >= 0 ? idx : 2;
  }

  renderPageToCanvas(pageIdx, canvas, side, sketches) {
    this.renderBasePageToCanvas(pageIdx, canvas, side);
    if (canvas) this._drawSketches(canvas.getContext("2d"), sketches);
  }

  renderBasePageToCanvas(pageIdx, canvas, side) {
    if (!canvas) return;
    if (canvas.width !== PAGE_W) canvas.width = PAGE_W;
    if (canvas.height !== PAGE_H) canvas.height = PAGE_H;
    const g = canvas.getContext("2d");
    const pd = this.paperDef;

    g.fillStyle = pd.bg;
    g.fillRect(0, 0, PAGE_W, PAGE_H);

    const p = this.pages[pageIdx];
    if (!p || p.type === "blank") {
      this._drawRunningFooter(g, pageIdx);
      return;
    }

    const leftX = side === "left" ? MARGIN_OUTER : MARGIN_INNER;

    if (p.type === "endpaper") {
      // Strictly empty clean flyleaf / Page 1 as requested (zero box or logo)
      return;
    }

    if (p.type === "cover_plate") {
      const boxX = leftX + Math.round(66 * UI_SCALE);
      const boxW = SAFE_W - Math.round(132 * UI_SCALE);
      const boxY = Math.round(148 * (PAGE_H / 1440));
      const boxH = Math.round(880 * (PAGE_H / 1440));
      if (this.coverImg && this.coverImg.naturalWidth > 0) {
        const iw = this.coverImg.naturalWidth;
        const ih = this.coverImg.naturalHeight;
        const sc = Math.min(boxW / iw, boxH / ih);
        const dw = iw * sc;
        const dh = ih * sc;
        const dx = boxX + (boxW - dw) * 0.5;
        const dy = boxY + (boxH - dh) * 0.5;
        g.save();
        g.shadowColor = "rgba(0,0,0,0.28)";
        g.shadowBlur = 24;
        g.shadowOffsetY = 8;
        g.drawImage(this.coverImg, dx, dy, dw, dh);
        g.restore();
      } else {
        g.strokeStyle = pd.ink;
        g.globalAlpha = 0.28;
        g.strokeRect(boxX + 40, boxY + 60, boxW - 80, boxH - 120);
        g.globalAlpha = 1;
      }
      g.fillStyle = pd.ink;
      g.textAlign = "center";
      g.font = `700 ${Math.round(36 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
      const tLines = this._wrapLines(g, this.book.title || "", SAFE_W - Math.round(60 * UI_SCALE), 0).slice(0, 3);
      let ty = Math.round(1096 * (PAGE_H / 1440));
      for (const ln of tLines) {
        g.fillText(ln.words.join(" "), leftX + SAFE_W * 0.5, ty);
        ty += Math.round(46 * UI_SCALE);
      }
      const auth = (this.book.authors || []).join(", ");
      if (auth) {
        g.font = `italic 400 ${Math.round(26 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
        g.globalAlpha = 0.72;
        g.fillText(auth.slice(0, 60), leftX + SAFE_W * 0.5, ty + Math.round(16 * UI_SCALE));
        g.globalAlpha = 1;
      }
      return;
    }

    if (p.type === "pdf") {
      const rec = this._getPdfPage(p.pdfPage);
      if (this._pdfError || (rec && rec.failed)) {
        const boxW = Math.round(PAGE_W * 0.72);
        const boxH = Math.round(180 * UI_SCALE);
        const boxX = (PAGE_W - boxW) * 0.5;
        const boxY = (PAGE_H - boxH) * 0.5;
        g.save();
        g.strokeStyle = pd.ink;
        g.globalAlpha = 0.35;
        g.lineWidth = 2;
        g.strokeRect(boxX, boxY, boxW, boxH);
        g.globalAlpha = 0.88;
        g.fillStyle = pd.ink;
        g.textAlign = "center";
        g.font = `700 ${Math.round(30 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
        const errMsg = this._t("err_load_book", "Failed to load PDF");
        const errLines = this._wrapLines(g, errMsg, boxW - 48, 0).slice(0, 3);
        let ey = boxY + Math.round(78 * UI_SCALE);
        for (const ln of errLines) {
          g.fillText(ln.words.join(" "), PAGE_W * 0.5, ey);
          ey += Math.round(38 * UI_SCALE);
        }
        g.globalAlpha = 0.56;
        g.font = `italic 400 ${Math.round(22 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
        g.fillText("PDF", PAGE_W * 0.5, boxY + boxH - Math.round(28 * UI_SCALE));
        g.restore();
      } else if (rec && rec.loaded) {
        g.drawImage(rec.cv, (PAGE_W - rec.cv.width) * 0.5, (PAGE_H - rec.cv.height) * 0.5);
      } else {
        g.save();
        g.fillStyle = pd.ink;
        g.globalAlpha = 0.45;
        g.textAlign = "center";
        g.font = `italic 400 ${Math.round(26 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
        g.fillText(this._t("loading_pdf", "Loading PDF..."), PAGE_W * 0.5, PAGE_H * 0.5);
        g.restore();
      }
      this._drawRunningFooter(g, pageIdx);
      return;
    }

    if (p.type === "comic") {
      const rec = this._getImg(p.src);
      if (rec && rec.loaded) {
        const iw = rec.img.naturalWidth || 1;
        const ih = rec.img.naturalHeight || 1;
        const sc = Math.min((PAGE_W - 52) / iw, (PAGE_H - 104) / ih);
        const dw = iw * sc;
        const dh = ih * sc;
        g.drawImage(rec.img, (PAGE_W - dw) * 0.5, (PAGE_H - dh) * 0.5, dw, dh);
      }
      this._drawRunningFooter(g, pageIdx);
      return;
    }

    // Running header
    g.fillStyle = pd.ink;
    g.globalAlpha = 0.62;
    g.font = `400 ${Math.round(20 * UI_SCALE)}px Georgia, 'Times New Roman', serif`;
    const dispNum = String(pageIdx - 1);
    const fitHeader = (txt, maxPx) => {
      const s = String(txt || "").trim();
      if (g.measureText(s).width <= maxPx) return s;
      const ws = s.split(/\s+/);
      let acc = "";
      for (const w of ws) {
        const nxt = acc ? acc + " " + w : w;
        if (g.measureText(nxt + "...").width <= maxPx) acc = nxt;
        else break;
      }
      if (acc) return acc + "...";
      let cut = s;
      while (cut.length > 1 && g.measureText(cut + "...").width > maxPx) cut = cut.slice(0, -1);
      return cut + "...";
    };
    const hdrMaxW = SAFE_W - Math.round(140 * UI_SCALE);
    const hdrY = Math.round(74 * (PAGE_H / 1440));
    if (side === "left") {
      g.textAlign = "left";
      g.fillText(dispNum, leftX, hdrY);
      g.textAlign = "center";
      g.fillText(fitHeader(this.book.title || "", hdrMaxW), leftX + SAFE_W * 0.5, hdrY);
    } else {
      g.textAlign = "center";
      g.fillText(fitHeader(p.chTitle || this.book.title || "", hdrMaxW), leftX + SAFE_W * 0.5, hdrY);
      g.textAlign = "right";
      g.fillText(dispNum, leftX + SAFE_W, hdrY);
    }
    g.globalAlpha = 1;

    g.save();
    g.beginPath();
    g.rect(leftX - 8, MARGIN_TOP - 8, SAFE_W + 16, SAFE_H + 24);
    g.clip();
    g.fillStyle = pd.ink;
    g.textBaseline = "top";

    for (const it of p.items || []) {
      const py = MARGIN_TOP + it.y;
      if (it.kind === "hr") {
        g.globalAlpha = 0.35;
        g.textAlign = "center";
        g.font = `400 ${Math.round(24 * UI_SCALE)}px Georgia, serif`;
        g.fillText("* * *", leftX + SAFE_W * 0.5, py);
        g.globalAlpha = 1;
      } else if (it.kind === "heading") {
        g.font = `700 ${it.size}px Georgia, 'Times New Roman', serif`;
        g.textAlign = "center";
        it.lines.forEach((ln, idx) => {
          g.fillText(ln.words.join(" "), leftX + SAFE_W * 0.5, py + idx * it.lh);
        });
      } else if (it.kind === "quote_line") {
        g.globalAlpha = 0.85;
        g.fillStyle = pd.ink;
        g.fillRect(leftX + Math.round(18 * UI_SCALE), py - 2, Math.max(3, Math.round(3 * UI_SCALE)), it.lh + 2);
        g.font = `italic 400 ${it.size}px Georgia, 'Times New Roman', serif`;
        g.textAlign = "left";
        g.fillText(it.line.words.join(" "), leftX + Math.round(42 * UI_SCALE), py);
        g.globalAlpha = 1;
      } else if (it.kind === "line") {
        g.font = `400 ${it.size}px Georgia, 'Times New Roman', serif`;
        g.textAlign = "left";
        const words = it.line.words;
        const startX = leftX + (it.line.indent || 0);
        const availW = SAFE_W - (it.line.indent || 0);
        if (!it.line.isLast && words.length > 1) {
          let totalWW = 0;
          for (const w of words) totalWW += g.measureText(w).width;
          const gap = (availW - totalWW) / (words.length - 1);
          if (gap > 0 && gap < 42 * UI_SCALE) {
            let cx = startX;
            for (const w of words) {
              g.fillText(w, cx, py);
              cx += g.measureText(w).width + gap;
            }
            continue;
          }
        }
        g.fillText(words.join(" "), startX, py);
      } else if (it.kind === "img") {
        const rec = this._getImg(it.src);
        const padX = Math.round(22 * UI_SCALE);
        const boxW = SAFE_W - padX * 2;
        const boxH = it.slotH;
        const boxX = leftX + padX;
        if (rec && rec.loaded && rec.img.naturalWidth > 0) {
          const iw = rec.img.naturalWidth;
          const ih = rec.img.naturalHeight;
          const sc = Math.min(boxW / iw, boxH / ih);
          const dw = iw * sc;
          const dh = ih * sc;
          const dx = boxX + (boxW - dw) * 0.5;
          const dy = py + (boxH - dh) * 0.5;
          g.save();
          g.shadowColor = "rgba(0,0,0,0.18)";
          g.shadowBlur = 10;
          g.shadowOffsetY = 3;
          g.drawImage(rec.img, dx, dy, dw, dh);
          g.restore();
          g.strokeStyle = "rgba(60,42,24,0.28)";
          g.lineWidth = 2;
          g.strokeRect(dx, dy, dw, dh);
        } else if (!rec || !rec.failed) {
          g.strokeStyle = "rgba(60,42,24,0.18)";
          g.strokeRect(boxX + 36, py + 12, boxW - 72, boxH - 24);
        }
        if (it.capLines && it.capLines.length) {
          g.font = `italic 400 ${it.capSize}px Georgia, 'Times New Roman', serif`;
          g.textAlign = "center";
          g.globalAlpha = 0.78;
          it.capLines.forEach((ln, idx) => {
            g.fillText(ln.words.join(" "), leftX + SAFE_W * 0.5, py + boxH + Math.round(16 * UI_SCALE) + idx * it.capLH);
          });
          g.globalAlpha = 1;
        }
      }
    }
    g.restore();

    this._drawRunningFooter(g, pageIdx);
  }

  _drawRunningFooter(g, pageIdx) {
    if (pageIdx <= 1) return;
    g.fillStyle = this.paperDef.ink;
    g.globalAlpha = 0.42;
    g.font = `400 ${Math.round(19 * UI_SCALE)}px Georgia, serif`;
    g.textAlign = "center";
    g.fillText(String(pageIdx - 1), PAGE_W * 0.5, PAGE_H - Math.round(46 * (PAGE_H / 1440)));
    g.globalAlpha = 1;
  }

  _drawSketches(g, strokes) {
    if (!Array.isArray(strokes) || !strokes.length) return;
    const isDarkPaper = this.paperDef && this.paperDef.id === "night_ink";
    for (const s of strokes) {
      sbDrawFullStroke(g, s, isDarkPaper, PAGE_W, PAGE_H, UI_SCALE);
    }
  }
}

// ==================== 3D PHOTOREALISTIC TABLETOP BOOK ENGINE ====================

class SanctuaryBookEngine {
  constructor() {
    this.active = false;
    this._paused = false;
    this._mountSeq = 0;
    this.container = null;
    this.host = null;
    this.app = null;
    this.book = null;
    this.content = null;
    this.settings = {};
    this.meta = null;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.rafId = 0;
    this._resizeObs = null;
    this._hudResizeObs = null;
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.texCache = getGlobalBookSessionTexCache();
    this.envRT = null;
    this.whiteTex = null;
    this.coverTex = null;
    this.curPaperTex = null;
    this.curOutdoorTex = null;
    this.maxAniso = 8;

    this.disposedGeos = new Set();
    this.disposedMats = new Set();
    this.disposedTexs = new Set();

    // Lighting rig
    this.ambientLight = null;
    this.hemiLight = null;
    this.keyLight = null;
    this.hearthLight = null;
    this.fillLight = null;
    this.bounceLight = null;
    this.wallWashLight = null;

    // 3D Architecture
    this.surfaceGroup = null;
    this.surfaceMats = {};
    this.surfaceMeshes = {};
    this.floorMat = null;
    this.rugMat = null;
    this.wallGroup = null;
    this.wallMat = null;
    this.woodTrimMat = null;
    this.outdoorMat = null;
    this.outdoorMesh = null;
    this.sunbeamGroup = null;
    this.sunbeamMats = [];
    this._roomTexCache = new Map();
    this._paperBumpTex = null;

    // 3D Open Hardcover Book
    this.bookRoot = null;
    this.boardL = null;
    this.boardR = null;
    this.spineBridge = null;
    this.jacketFlapL = null;
    this.jacketFlapR = null;
    this.skirtL = null;
    this.skirtR = null;
    this.edgeMat = null;
    this.headbandTop = null;
    this.headbandBot = null;
    this.ribbonMesh = null;
    this.pageLeftMesh = null;
    this.pageRightMesh = null;
    this.pageUniformsL = null;
    this.pageUniformsR = null;
    this.matL = null;
    this.matR = null;
    this.turningGroup = null;
    this.turningFrontMesh = null;
    this.turningBackMesh = null;
    this.turningFrontMat = null;
    this.turningBackMat = null;

    this.canvasL = document.createElement("canvas");
    this.canvasR = document.createElement("canvas");
    this._baseCanvasL = document.createElement("canvas");
    this._baseCanvasR = document.createElement("canvas");
    this._preStrokeCanvas = document.createElement("canvas");
    this._cachedPageL = -1;
    this._cachedPageR = -1;
    this.canvasTurnF = document.createElement("canvas");
    this.canvasTurnB = document.createElement("canvas");
    this.texL = null;
    this.texR = null;
    this.texTurnF = null;
    this.texTurnB = null;

    // Book geometric state
    this.curArch = 0.13;
    this.curTL = 0.045;
    this.curTR = 0.13;
    this.curGutterY = BOARD_T + 0.030;

    // 3D Props, Perch, Seating Rig & Pet
    this.props3d = null;
    this.propsGroup = null;
    this.propNodes = new Map();
    this.deskPerch = null;
    this.hourglassFlipped = false;
    this.propDrag = null;
    this.seatRig = null;
    this.seatGroups = {};
    this.seatingWorldGroup = null;
    this.seatingWorlds = {};
    this.sofaCoffeeTable = null;
    this.hearthFlameMats = [];
    this.hearthEmberMat = null;
    this.hearthSparkPts = null;
    this.hearthSparkMat = null;
    this.windowRig = null;
    this.lightningMesh = null;
    this.lightningMat = null;
    this.lightningSeed = 1.0;
    this.seatBounce = 0.0;
    this.seatBouncePhase = 0.0;
    this.petRig = null;
    this.parrotBubbleEl = null;
    this._parrotBubbleTimer = 0;
    this._parrotBubbleVisible = false;

    this._dragNormal = new THREE.Vector3(0, 1, 0);
    this._dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._dragHit = new THREE.Vector3();
    this._draftPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._draftHit = new THREE.Vector3();

    this.mouseWorldX = 0;
    this.mouseWorldZ = 0;
    this.mouseWorldVx = 0;
    this.mouseWorldVz = 0;
    this._lastMouseWorldAt = 0;
    this.pageGustX = 0;
    this.pageGustZ = 0;
    this.dustMotes = null;
    this.dustData = [];

    // Paginator & reading state
    this.paginator = null;
    this.spreadLeftIdx = 0;
    this.flipAnim = null;

    this.sketches = {};
    this.undoStack = [];
    this.redoStack = [];
    this.activeTool = "cursor";
    this.penColor = PEN_COLORS[0];
    this.markerColor = MARKER_COLORS[0];
    this.marker2Color = MARKER_COLORS[1];
    this.strokeWidth = 4;
    this.drawingState = null;
    this._saveSketchTimer = 0;

    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.panDrag = null;
    this.magnifierOn = false;
    this.magCanvas = null;
    this.magEl = null;

    this.openPopover = null;
    this.viewMode = "book";
    this.mouseNdc = new THREE.Vector2(0, 0);
    this.raycaster = new THREE.Raycaster();
    this.lightningFlash = 0;
    this.lightningTimer = 4.5;
    this.rockPhase = 0;
    this.readyPromise = Promise.resolve();
    this.onBackToShelf = null;

    // Reusable scratch vectors & colors (zero per-frame heap allocations)
    this._tmpCamPos = new THREE.Vector3();
    this._tmpCamLook = new THREE.Vector3();
    this._tmpLookCur = new THREE.Vector3().copy(BASE_CAM_LOOK);
    this._tmpOffset = new THREE.Vector3();
    this._tmpLightningCol = new THREE.Color(0xdbeafe);
    this._hearthMix = 1.0;
    this._lastTurnT = null;
    this._lastOutdoorParticleMode = null;
    this.windowHitPlane = null;
    this.outdoorGlassMesh = null;
    this.outdoorGlassMat = null;
    this.outdoorParticles = null;
    this.outdoorParticlesMat = null;
    this.tooltipEl = null;
    this._dprCap = IS_MOBILE_SANCTUARY ? 1.15 : 1.5;
    this._curDpr = this._dprCap;
    this._avgFrameMs = 16.0;
    this._lastFrameTs = 0;
    this._dprCheckCount = 0;

    // Performance & zero-GC state
    this._shadowsDirtyFrames = 2;
    this._cachedRect = { left: 0, top: 0, width: 1280, height: 720 };
    this._pointerDirty = false;
    this._hoverClientX = 0;
    this._hoverClientY = 0;
    this._fontSzTimer = 0;
    this._colorCommitTimer = 0;
    this._prefetchIdleHandle = 0;
    this._prefetchIdleIsRic = false;
    this._preCanvasNextL = document.createElement("canvas");
    this._preCanvasNextR = document.createElement("canvas");
    this._preSpreadLeftIdx = -1;
    this._petLightArg = {
      ambientGain: 0.56,
      ambientTint: "#e8e4de",
      fireColor: "#ff9b42",
      fireAmt: 0.42,
      fireDirX: -1.0,
      winColor: "#ffe6ba",
      winAmt: 0.34,
      groundTint: "#3a2518",
      contactAO: 0.42,
      shadowColor: "#120a05",
      shadowOpacity: 0.90,
    };
    this._surfShared = null;
    this._seatShared = null;
    this.petOttomanMesh = null;
    this._parrotMicState = "idle";
    this._parrotMicStatusMsg = "";
    this._parrotMicTimer = 0;
    this._parrotMicStartedAt = 0;
    this._unsubParrotMem = null;
    this._bootJsMs = 0;
    this._bootSyncBuildMs = 0;
  }

  _markShadowsDirty(frames = 2) {
    this._shadowsDirtyFrames = Math.max(this._shadowsDirtyFrames || 0, frames);
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _refreshCachedRect() {
    const el = (this.renderer && this.renderer.domElement) || this.container;
    if (!el || typeof el.getBoundingClientRect !== "function") return this._cachedRect;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      this._cachedRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    return this._cachedRect;
  }

  _getCurrentLang() {
    if (this.app && typeof this.app.lang === "function") {
      const l = String(this.app.lang() || "").trim();
      if (l) return l;
    }
    const sLang = this.app && this.app.state && this.app.state.settings && this.app.state.settings.language;
    return String(sLang || "ru").trim() || "ru";
  }

  _harmonizeSeatingAndSurface(seating, surface, changedBy = "seating") {
    let seat = seating === "rocker" ? "rocking_chair" : (seating || "armchair");
    let surf = surface || "desk";
    if (!SEATING_OPTIONS.some((x) => x.id === seat)) seat = "armchair";
    if (!SURFACE_OPTIONS.some((x) => x.id === surf)) surf = "desk";

    if (changedBy === "surface") {
      if (surf === "on_bed") {
        seat = "bed";
      } else if (surf === "desk") {
        if (seat !== "chair" && seat !== "armchair") {
          seat = "chair";
        }
      } else if (surf === "side_table") {
        if (seat === "bed") {
          seat = "armchair";
        }
      }
      // surf === "in_hands" works coherently with all 7 seats (including bed + in_hands)
    } else {
      if (seat === "bed") {
        if (surf !== "on_bed" && surf !== "in_hands") {
          surf = "on_bed";
        }
      } else if (seat === "hearth_rug" || seat === "window_seat" || seat === "sofa" || seat === "rocking_chair") {
        if (surf === "on_bed" || surf === "desk") {
          surf = "side_table";
        }
      } else if (seat === "armchair") {
        if (surf === "on_bed") {
          surf = "side_table";
        }
      } else if (seat === "chair") {
        if (surf === "on_bed") {
          surf = "desk";
        }
      }
    }
    return { seating: seat, surface: surf };
  }

  _trackGeo(g) { if (g) this.disposedGeos.add(g); return g; }
  _trackMat(m) { if (m) this.disposedMats.add(m); return m; }
  _trackTex(t) { if (t) this.disposedTexs.add(t); return t; }

  isActive() { return this.active; }
  whenReady() { return this.readyPromise; }

  t(key) {
    return this.app ? this.app.t(key) : key;
  }

  tf(key, fallback) {
    const v = this.t(key);
    return (!v || v === key) ? fallback : v;
  }

  _showTooltip(title, hint, clientX, clientY) {
    if (!this.tooltipEl || !this.container) return;
    // Support canonical (title, hint, clientX, clientY) and defend against swapped (clientX, clientY, title, hint) calls
    if (typeof title === "number" && typeof hint === "number" && typeof clientX === "string") {
      const tmpX = title;
      const tmpY = hint;
      title = clientX;
      hint = typeof clientY === "string" ? clientY : "";
      clientX = tmpX;
      clientY = tmpY;
    }
    const rect = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this._refreshCachedRect();
    const rectW = Number.isFinite(rect && rect.width) && rect.width > 0 ? rect.width : 1280;
    const rectH = Number.isFinite(rect && rect.height) && rect.height > 0 ? rect.height : 720;
    const rectL = Number.isFinite(rect && rect.left) ? rect.left : 0;
    const rectT = Number.isFinite(rect && rect.top) ? rect.top : 0;
    const hudTopEl = this.hudLayer && this.hudLayer.querySelector(".sanc-hud-top");
    let minTop = 66;
    if (hudTopEl) {
      const hudRect = hudTopEl.getBoundingClientRect();
      if (hudRect && Number.isFinite(hudRect.bottom) && hudRect.height > 0) {
        minTop = Math.max(66, Math.ceil(hudRect.bottom - rectT + 8));
      }
    }
    const rawX = Number(clientX);
    const rawY = Number(clientY);
    const safeClientX = Number.isFinite(rawX) ? rawX : (rectL + rectW * 0.5);
    const safeClientY = Number.isFinite(rawY) ? rawY : (rectT + minTop + 12);
    const maxX = Math.max(14, rectW - 280);
    const maxY = Math.max(minTop, rectH - 76);
    const x = Math.min(Math.max(14, safeClientX - rectL + 16), maxX);
    const y = Math.min(Math.max(minTop, safeClientY - rectT - 12), maxY);
    this.tooltipEl.textContent = "";
    const strongEl = document.createElement("strong");
    strongEl.textContent = String(title == null ? "" : title);
    this.tooltipEl.appendChild(strongEl);
    if (hint) {
      const hintEl = document.createElement("div");
      hintEl.className = "sanc-tt-hint";
      hintEl.textContent = String(hint);
      this.tooltipEl.appendChild(hintEl);
    }
    this.tooltipEl.style.left = `${Math.round(Number.isFinite(x) ? x : 14)}px`;
    this.tooltipEl.style.top = `${Math.round(Number.isFinite(y) ? y : minTop)}px`;
    this.tooltipEl.classList.remove("hidden");
  }

  _hideTooltip() {
    if (this.tooltipEl) this.tooltipEl.classList.add("hidden");
  }

  _getPropTooltipInfo(propId) {
    const ps = this.settings.prop_states || {};
    const dragHint = this.tf("sanc_prop_drag_hint", "перетянуть - переставить");
    if (propId === "candle") {
      const lit = ps.candle_lit !== false;
      return {
        title: `${this.tf("sanc_prop_candle", "Свеча")} (${lit ? this.tf("sanc_state_lit", "горит") : this.tf("sanc_state_out", "погашена")})`,
        hint: `${lit ? this.tf("sanc_click_snuff", "Клик - задуть") : this.tf("sanc_click_light", "Клик - зажечь")}, ${dragHint}`,
      };
    }
    if (propId === "lampada") {
      const lit = ps.lampada_lit !== false;
      return {
        title: `${this.tf("sanc_prop_lampada", "Лампада")} (${lit ? this.tf("sanc_state_lit", "горит") : this.tf("sanc_state_out", "погашена")})`,
        hint: `${lit ? this.tf("sanc_click_snuff", "Клик - погасить") : this.tf("sanc_click_light", "Клик - зажечь")}, ${dragHint}`,
      };
    }
    if (propId === "lamp") {
      const on = this.settings.light_lamp !== false && ps.lamp_on !== false;
      return {
        title: `${this.tf("sanc_prop_lamp", "Настольная лампа")} (${on ? this.tf("sanc_state_on", "вкл.") : this.tf("sanc_state_off", "выкл.")})`,
        hint: `${on ? this.tf("sanc_click_off", "Клик - выключить") : this.tf("sanc_click_on", "Клик - включить")}, ${dragHint}`,
      };
    }
    if (propId === "coffee") {
      const hot = ps.coffee_steam !== false;
      return {
        title: this.tf("sanc_prop_coffee", "Чашка кофе"),
        hint: `${hot ? this.tf("sanc_click_cool", "Клик - убрать пар") : this.tf("sanc_click_warm", "Клик - подогреть")}, ${dragHint}`,
      };
    }
    if (propId === "tea") {
      const hot = ps.tea_steam !== false;
      return {
        title: this.tf("sanc_prop_tea", "Чашка чая"),
        hint: `${hot ? this.tf("sanc_click_cool", "Клик - убрать пар") : this.tf("sanc_click_warm", "Клик - подогреть")}, ${dragHint}`,
      };
    }
    if (propId === "hourglass") {
      return {
        title: this.tf("sanc_prop_hourglass", "Песочные часы"),
        hint: `${this.tf("sanc_click_flip", "Клик - перевернуть")}, ${dragHint}`,
      };
    }
    if (propId === "pocket_watch") {
      const open = ps.watch_open !== false;
      return {
        title: this.tf("sanc_prop_watch", "Карманные часы"),
        hint: `${open ? this.tf("sanc_click_close_lid", "Клик - закрыть крышку") : this.tf("sanc_click_open_lid", "Клик - открыть крышку")}, ${dragHint}`,
      };
    }
    if (propId === "spectacles") {
      const folded = Boolean(ps.glasses_folded);
      return {
        title: this.tf("sanc_prop_glasses", "Очки"),
        hint: `${folded ? this.tf("sanc_click_unfold", "Клик - разложить") : this.tf("sanc_click_fold", "Клик - сложить")}, ${dragHint}`,
      };
    }
    if (propId === "inkwell") {
      return {
        title: this.tf("sanc_prop_inkwell", "Чернильница с пером"),
        hint: `${this.tf("sanc_click_dip", "Клик - обмакнуть перо")}, ${dragHint}`,
      };
    }
    if (propId && propId.startsWith("plant_")) {
      return {
        title: this.tf("sanc_prop_plant", "Комнатное растение"),
        hint: `${this.tf("sanc_click_water", "Клик - полить")}, ${dragHint}`,
      };
    }
    return {
      title: this.tf("sanc_prop_item", "Предмет"),
      hint: dragHint,
    };
  }

  esc(s) {
    return this.app ? this.app.esc(s) : String(s ?? "");
  }

  getInteriorDef() {
    const id = (this.settings && this.settings.interior) || "walnut_study";
    return getInteriorById(id);
  }

  getSeatDef() {
    let id = this.settings.seating || "armchair";
    if (id === "rocker") id = "rocking_chair";
    return SEATING_OPTIONS.find((x) => x.id === id) || SEATING_OPTIONS[1];
  }

  getSurfDef() {
    const id = this.settings.surface || "desk";
    return SURFACE_OPTIONS.find((x) => x.id === id) || SURFACE_OPTIONS[0];
  }

  getPaperDef() {
    const id = this.settings.paper_style || "book_wove";
    return PAPER_STYLES.find((x) => x.id === id) || PAPER_STYLES[0];
  }

  async mount(container, app, book, opts = {}) {
    this.unmount();
    const seq = ++this._mountSeq;
    this.active = true;
    this.container = container;
    if (this.container) this.container.classList.remove("hidden");
    this.app = app;
    this.book = book || { id: "", title: "", authors: [], has_cover: false };
    this.onBackToShelf = typeof opts.onBack === "function" ? opts.onBack : null;

    const rawSanc = (app && app.state && app.state.settings && app.state.settings.sanctuary) || {};
    this.settings = Object.assign({
      interior: "walnut_study",
      wall_color: "",
      wood_color: "",
      light_lamp: true,
      light_fire: true,
      light_window: "warm",
      light_level: 1.0,
      weather_intensity: 0.65,
      sound_enabled: true,
      ambient_volume: 0.55,
      seating: "armchair",
      surface: "desk",
      book_binding: "sewn",
      book_condition: "new",
      book_cover_style: "dust_jacket",
      paper_style: "book_wove",
      book_zoom: 1.0,
      book_font_size: 18,
      desk_items: DEFAULT_DESK_ITEMS.slice(),
      prop_positions: {},
      prop_states: {},
      plants: ["fern"],
      camera_view: "standard",
      pet_enabled: true,
      pet_species: "cat",
      pet_breed: "ginger_tabby",
      pet_color: "",
    }, rawSanc);

    if (!Array.isArray(this.settings.desk_items)) {
      this.settings.desk_items = DEFAULT_DESK_ITEMS.slice();
    }
    if (!this.settings.prop_states || typeof this.settings.prop_states !== "object" || Array.isArray(this.settings.prop_states)) {
      this.settings.prop_states = {};
    } else {
      this.settings.prop_states = Object.assign({}, this.settings.prop_states);
    }
    if (!Array.isArray(this.settings.plants)) {
      this.settings.plants = this.settings.desk_items.includes("plant") ? ["fern"] : [];
    } else {
      this.settings.plants = this.settings.plants.filter((id) => PLANT_SPECIES.some((sp) => sp.id === id)).slice(0, 6);
    }
    if (!CAMERA_VIEWS.some((v) => v.id === this.settings.camera_view)) {
      this.settings.camera_view = "standard";
    }
    if (!this.settings.prop_positions || typeof this.settings.prop_positions !== "object" || Array.isArray(this.settings.prop_positions)) {
      this.settings.prop_positions = {};
    } else {
      const clonedPos = {};
      Object.keys(this.settings.prop_positions).forEach((sk) => {
        const map = this.settings.prop_positions[sk];
        if (map && typeof map === "object" && !Array.isArray(map)) {
          clonedPos[sk] = Object.assign({}, map);
        }
      });
      this.settings.prop_positions = clonedPos;
    }

    const harmonizedInit = this._harmonizeSeatingAndSurface(this.settings.seating, this.settings.surface, "seating");
    this.settings.seating = harmonizedInit.seating;
    this.settings.surface = harmonizedInit.surface;

    this.zoom = Math.max(0.55, Math.min(1.80, Number(this.settings.book_zoom) || 1.0));
    this.panX = 0;
    this.panY = 0;
    this.viewMode = "book";
    this.openPopover = null;
    this.activeTool = "cursor";
    this.magnifierOn = false;
    this.hourglassFlipped = false;
    this.waterPulse = 0;
    this.pageJumpOpen = false;
    this._pinchDist = 0;

    container.innerHTML = `<div class="sanc-book-canvas sanctuary-canvas-host" id="sancBookHost" style="position:absolute;inset:0;width:100%;height:100%;overflow:hidden;touch-action:none;"></div>
      <div class="sanc-mag-lens hidden" id="sancMagLens"><canvas width="210" height="210"></canvas></div>
      <div class="sanc-tooltip hidden" id="sancBookTooltip"></div>
      <div id="sancParrotBubble" style="position:absolute;z-index:9400;max-width:260px;padding:8px 12px;border-radius:8px;background:var(--surface-solid,rgba(24,20,34,0.94));color:var(--text,#fff);border:1.5px solid var(--accent,#8b5cf6);box-shadow:0 10px 26px rgba(0,0,0,0.42);font-size:12.5px;font-weight:700;line-height:1.35;pointer-events:none;opacity:0;transform:translate(-50%,-100%);transition:opacity 0.22s ease;display:none;"></div>
      <div class="sanctuary-hud-layer" id="sancBookHud"></div>`;
    this.host = container.querySelector("#sancBookHost");
    if (this.host) {
      this.host.style.position = "absolute";
      this.host.style.inset = "0";
      this.host.style.width = "100%";
      this.host.style.height = "100%";
      this.host.style.overflow = "hidden";
      this.host.style.touchAction = "none";
    }
    this.hudLayer = container.querySelector("#sancBookHud");
    this.tooltipEl = container.querySelector("#sancBookTooltip");
    this.parrotBubbleEl = container.querySelector("#sancParrotBubble");
    this.magEl = container.querySelector("#sancMagLens");
    this.magCanvas = this.magEl ? this.magEl.querySelector("canvas") : null;

    try {
      this.renderer = acquireSharedSanctuaryRenderer(!IS_MOBILE_SANCTUARY);
    } catch (err) {
      _logBookCatch("acquireRenderer", err);
      container.innerHTML = `<div class="sanc-fallback">${this.esc(this.t("sanc_webgl_missing"))}</div>`;
      return;
    }

    const parentEl = this.host ? this.host.parentElement : null;
    let initW = (this.host && this.host.clientWidth) || 0;
    let initH = (this.host && this.host.clientHeight) || 0;
    if (initW < 320) initW = (parentEl && parentEl.clientWidth >= 320 ? parentEl.clientWidth : 0) || (container.clientWidth >= 320 ? container.clientWidth : 0) || window.innerWidth || 1280;
    if (initH < 240) initH = (parentEl && parentEl.clientHeight >= 240 ? parentEl.clientHeight : 0) || (container.clientHeight >= 240 ? container.clientHeight : 0) || (window.innerHeight - 40) || 720;
    const w = Math.max(320, Math.round(initW));
    const h = Math.max(240, Math.round(initH));
    warmUpBotanicalAssets();
    this._dprCap = Math.min(window.devicePixelRatio || 1, IS_MOBILE_SANCTUARY ? 1.15 : 1.5);
    this._curDpr = this._dprCap;
    this._avgFrameMs = 16.0;
    this._lastFrameTs = 0;
    this._dprCheckCount = 0;
    this._hearthMix = this.settings.light_fire !== false ? 1.0 : 0.0;
    this.renderer.setPixelRatio(this._curDpr);
    this.renderer.setSize(w, h, false);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.maxAniso = Math.min(IS_MOBILE_SANCTUARY ? 4 : 16, this.renderer.capabilities.getMaxAnisotropy());
    this.host.appendChild(this.renderer.domElement);
    this._refreshCachedRect();
    this._contextLost = false;
    this._onCtxLost = (ev) => { ev.preventDefault(); this._contextLost = true; };
    this._onCtxRestored = () => {
      this._contextLost = false;
      if (!this.active || seq !== this._mountSeq || !this.renderer || !this.scene) return;
      if (this.envRT) {
        try { this.envRT.dispose(); } catch (err) { _logBookCatch("ctxRestoreEnvRT", err); }
        this.envRT = null;
        this.scene.environment = null;
      }
      if (typeof window !== "undefined") {
        window.__STORM_SANCTUARY_PMREM_ENV = null;
        if (window.__STORM_SANCTUARY_SHARED_CACHE) {
          window.__STORM_SANCTUARY_SHARED_CACHE.envRT = null;
          window.__STORM_SANCTUARY_SHARED_CACHE.envRenderer = null;
        }
      }
      const sessCache = getGlobalBookSessionTexCache();
      sessCache.forEach((p) => {
        Promise.resolve(p).then((tx) => { if (tx) tx.needsUpdate = true; }).catch((err) => _logBookCatch("ctxRestoreTex", err));
      });
      this._loadEnvironmentIBL(seq).then(() => {
        if (!this.active || seq !== this._mountSeq) return;
        this._cachedPageL = -1;
        this._cachedPageR = -1;
        [
          this.texL, this.texR, this.texTurnF, this.texTurnB,
          this.whiteTex, this.coverTex, this.curPaperTex, this.curOutdoorTex, this._paperBumpTex,
        ].forEach((tx) => { if (tx) tx.needsUpdate = true; });
        if (this.scene) {
          this.scene.traverse((obj) => {
            if (!obj || !obj.material) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (!m) continue;
              if (m.map) m.map.needsUpdate = true;
              if (m.normalMap) m.normalMap.needsUpdate = true;
              if (m.roughnessMap) m.roughnessMap.needsUpdate = true;
              if (m.bumpMap) m.bumpMap.needsUpdate = true;
              m.needsUpdate = true;
            }
          });
        }
        this._refreshSpreadTextures();
        this._syncBookStyle();
        this._applyLighting();
      });
    };
    this.renderer.domElement.addEventListener("webglcontextlost", this._onCtxLost, false);
    this.renderer.domElement.addEventListener("webglcontextrestored", this._onCtxRestored, false);
    this._paused = Boolean(document.hidden);
    this._onVisChange = () => {
      if (!this.active) return;
      if (document.hidden) this.pause();
      else this.resume();
    };
    document.addEventListener("visibilitychange", this._onVisChange);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#140f0c");
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, w / h, CAM_NEAR, CAM_FAR);
    this.camera.position.copy(BASE_CAM_POS);
    this._tmpLookCur.copy(BASE_CAM_LOOK);
    this.camera.lookAt(this._tmpLookCur);
    this.scene.add(this.camera);

    // 1x1 white DataTexture fallback so WebGL never logs null sampler warnings
    const whiteData = new Uint8Array([255, 255, 255, 255]);
    this.whiteTex = this._trackTex(new THREE.DataTexture(whiteData, 1, 1, THREE.RGBAFormat));
    this.whiteTex.colorSpace = THREE.SRGBColorSpace;
    this.whiteTex.needsUpdate = true;

    this._setupLightingRig();

    this.clock.start();
    this.bindEvents(this.renderer.domElement);
    this.renderHud();

    this.readyPromise = this._bootAsync(this.book, opts, seq).catch((err) => {
      console.error("SanctuaryBook boot error:", err);
    });
    if (!this._paused) this._startLoop();
  }

  _startLoop() {
    if (!this.active || this._paused || this.rafId) return;
    this._loop();
  }

  pause() {
    this._paused = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.stopAmbient();
    }
    this.flushSketchesNow();
  }

  resume() {
    if (!this.active) return;
    this._paused = false;
    this.clock.getDelta();
    this._startLoop();
    if (this.settings && this.settings.sound_enabled !== false) {
      this._syncAudio(false);
    }
  }

  onTrimMemory() {
    if (this.paginator && typeof this.paginator.clearPdfCache === "function") {
      this.paginator.clearPdfCache();
      this._cachedPageL = -1;
      this._cachedPageR = -1;
      if (this.active && !this._paused) {
        this._refreshSpreadTextures();
      }
    }
    if (!this.active && this.paginator && typeof this.paginator.destroy === "function") {
      this.paginator.destroy();
    }
    if (this.renderer && this.renderer.renderLists) {
      this.renderer.renderLists.dispose();
    }
    const keepSet = this.active ? new Set([this.coverTex, this.curPaperTex, this.curOutdoorTex].filter(Boolean)) : null;
    evictBookSessionTexCache(keepSet);
    const shelfActive = Boolean(typeof window !== "undefined" && window.STORM_SANCTUARY && typeof window.STORM_SANCTUARY.isActive === "function" && window.STORM_SANCTUARY.isActive());
    if (!this.active && !shelfActive) {
      disposeSharedSanctuaryRenderer();
    }
  }

  _setupLightingRig() {
    this.ambientLight = new THREE.AmbientLight(0xf6eadc, 0.36);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xd6e2f5, 0x5c402e, 0.68);
    this.scene.add(this.hemiLight);

    const shadowSz = IS_MOBILE_SANCTUARY ? 512 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xe4eeff, 1.85);
    this.keyLight.position.set(-5.2, 4.4, -1.2);
    this.keyLight.target.position.set(0, 0, 0.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadowSz, shadowSz);
    this.keyLight.shadow.camera.left = -4.8;
    this.keyLight.shadow.camera.right = 4.8;
    this.keyLight.shadow.camera.top = 4.8;
    this.keyLight.shadow.camera.bottom = -4.8;
    this.keyLight.shadow.camera.near = 0.4;
    this.keyLight.shadow.camera.far = 15;
    this.keyLight.shadow.bias = -0.00025;
    this.keyLight.shadow.normalBias = 0.008;
    this.keyLight.shadow.radius = 2.6;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hearthLight = new THREE.PointLight(0xff8e36, 1.65, 16, 1.5);
    this.hearthLight.position.set(5.2, 2.0, 0.4);
    this.hearthLight.castShadow = false;
    this.scene.add(this.hearthLight);

    this.bounceLight = new THREE.PointLight(0xffdfb8, 0.48, 16, 1.4);
    this.bounceLight.position.set(0.4, 1.15, 2.1);
    this.bounceLight.castShadow = false;
    this.scene.add(this.bounceLight);

    this.wallWashLight = new THREE.PointLight(0xffdfba, 1.35, 15, 1.4);
    this.wallWashLight.position.set(0.4, 2.3, -1.8);
    this.wallWashLight.castShadow = false;
    this.scene.add(this.wallWashLight);

    this.fillLight = new THREE.DirectionalLight(0xffe6cc, 0.44);
    this.fillLight.position.set(4.5, 3.2, 5.0);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);
  }

  _loadEnvironmentIBL(seq = this._mountSeq) {
    return new Promise((resolve) => {
      if (!this.active || seq !== this._mountSeq || !this.renderer || !this.scene) { resolve(); return; }
      const curGl = this.renderer.getContext();
      const glAlive = !curGl || !curGl.isContextLost || !curGl.isContextLost();
      const cached = (typeof window !== "undefined") ? window.__STORM_SANCTUARY_PMREM_ENV : null;
      if (cached && cached.envRT && cached.gl === curGl && glAlive) {
        this.envRT = cached.envRT;
        this.scene.environment = cached.envRT.texture;
        this.scene.environmentIntensity = 0.65;
        resolve();
        return;
      }
      const sharedShelf = (typeof window !== "undefined") ? window.__STORM_SANCTUARY_SHARED_CACHE : null;
      if (sharedShelf && sharedShelf.envRT && sharedShelf.envRenderer === this.renderer && glAlive) {
        this.envRT = sharedShelf.envRT;
        this.scene.environment = sharedShelf.envRT.texture;
        this.scene.environmentIntensity = 0.65;
        if (typeof window !== "undefined") {
          window.__STORM_SANCTUARY_PMREM_ENV = { envRT: sharedShelf.envRT, gl: curGl, texture: sharedShelf.envRT.texture };
        }
        resolve();
        return;
      }

      const convolveFromTex = (tx) => {
        if (!this.active || seq !== this._mountSeq || !this.renderer || !this.scene) { resolve(); return; }
        tx.mapping = THREE.EquirectangularReflectionMapping;
        tx.colorSpace = THREE.SRGBColorSpace;
        try {
          if (cached && cached.envRT && cached.gl !== curGl) {
            try { cached.envRT.dispose(); } catch (err) { _logBookCatch("disposeOldPmrem", err); }
          }
          const pmrem = new THREE.PMREMGenerator(this.renderer);
          pmrem.compileEquirectangularShader();
          const rt = pmrem.fromEquirectangular(tx);
          pmrem.dispose();
          this.envRT = rt;
          this.scene.environment = rt.texture;
          this.scene.environmentIntensity = 0.65;
          if (typeof window !== "undefined") {
            window.__STORM_SANCTUARY_PMREM_ENV = { envRT: rt, gl: curGl, texture: rt.texture };
            if (window.__STORM_SANCTUARY_SHARED_CACHE) {
              window.__STORM_SANCTUARY_SHARED_CACHE.envRT = rt;
              window.__STORM_SANCTUARY_SHARED_CACHE.envRenderer = this.renderer;
            }
          }
        } catch (err) {
          _logBookCatch("convolveIBL", err);
        }
        resolve();
      };

      const pbrCache = getGlobalPbrCache();
      const envKey = "ibl:study_env";
      if (pbrCache.has(envKey)) {
        Promise.resolve(pbrCache.get(envKey)).then((cachedTx) => {
          if (cachedTx) convolveFromTex(cachedTx);
          else resolve();
        });
        return;
      }

      const loader = new THREE.TextureLoader();
      const envPromise = new Promise((res) => {
        loader.load(
          "/sanctuary/tex/study_env.jpg",
          (tx) => {
            tx.mapping = THREE.EquirectangularReflectionMapping;
            tx.colorSpace = THREE.SRGBColorSpace;
            res(tx);
          },
          undefined,
          () => res(null)
        );
      });
      pbrCache.set(envKey, envPromise);
      envPromise.then((tx) => {
        if (tx) convolveFromTex(tx);
        else resolve();
      });
    });
  }

  _updatePageLabelInPlace() {
    if (!this.hudLayer || this.pageJumpOpen) return;
    const lbl = this.hudLayer.querySelector("#sbPageLbl");
    if (!lbl) return;
    const total = this.paginator ? this.paginator.pages.length : 4;
    const dispL = Math.max(0, this.spreadLeftIdx);
    const dispR = Math.min(total - 1, dispL + 1);
    const contentTotal = Math.max(1, total - 3);
    let pageRangeLabel;
    if (dispL === 0) {
      pageRangeLabel = this.t("sanc_cover_spread");
    } else if (dispL === 2) {
      pageRangeLabel = `1 / ${contentTotal}`;
    } else {
      const pL = Math.max(1, dispL - 2);
      const pR = Math.min(contentTotal, Math.max(pL, dispR - 2));
      pageRangeLabel = pL === pR ? `${pL} / ${contentTotal}` : `${pL}-${pR} / ${contentTotal}`;
    }
    lbl.textContent = pageRangeLabel;
  }

  async _bootAsync(book, opts, seq = this._mountSeq) {
    const tBootStart = (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : Date.now();
    const safeBook = book || { id: "", title: "", authors: [], has_cover: false };
    const bookIdEnc = safeBook.id ? encodeURIComponent(safeBook.id) : "";
    const [metaRes, contentRes, sketchRes] = await Promise.all([
      fetch("/sanctuary/tex/props_pets_meta.json").then((r) => r.ok ? r.json() : {}).catch(() => ({})),
      bookIdEnc ? fetch(`/api/book/${bookIdEnc}/content`).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
      bookIdEnc ? fetch(`/api/book/${bookIdEnc}/sketches`).then((r) => r.ok ? r.json() : {}).catch(() => ({})) : Promise.resolve({}),
    ]);
    if (!this.active || seq !== this._mountSeq) return;

    this.meta = metaRes || {};
    if (contentRes && contentRes.mode === "djvu" && this.app && this.app.openClassicBook) {
      this.app.openClassicBook(safeBook);
      return;
    }
    const rawChapters = contentRes && Array.isArray(contentRes.chapters) ? contentRes.chapters : [];
    this.content = contentRes
      ? Object.assign({}, contentRes, { chapters: rawChapters })
      : { mode: "reflow", chapters: [{ index: 0, title: safeBook.title || "", html: "<p></p>" }] };
    this.sketches = (sketchRes && typeof sketchRes === "object") ? sketchRes : {};

    await Promise.all([
      this._loadEnvironmentIBL(seq),
      this._preloadCoreTextures(seq),
      this._loadRealCoverTex(safeBook, seq),
      this._loadPaperTex(this.getPaperDef(), seq),
      this._loadInteriorVistaTex(this.getInteriorDef().id, seq),
    ]);
    if (!this.active || seq !== this._mountSeq) return;
    const tJsBuildStart = (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : Date.now();

    this._initSurfaceGroup();
    this._buildBackWallAndWindow();
    this._initSeatingWorldGroup();
    // Lazy construction: build ONLY active surface (1/4) and active seating world (1/7) on boot
    const activeSurfId = this.getSurfDef().id;
    const activeSeatId = this.getSeatDef().id;
    this._ensureSurfaceBuilt((activeSurfId === "in_hands" && activeSeatId === "bed") ? "on_bed" : activeSurfId);
    this._ensureSeatingWorldBuilt(activeSeatId);

    this._buildBookRig();
    this._buildPropsAndPerch();
    this._buildPetRig();
    this._buildSeatingRig();
    this._buildDustMotes();

    const wantStartSpread = (typeof opts.startSpread === "number")
      ? Math.max(0, opts.startSpread - (opts.startSpread % 2))
      : (opts.openText ? 2 : 0);
    const savedPageHint = (typeof opts.startSpread !== "number" && safeBook.progress > 0.02 && Number(safeBook.page) > 2)
      ? Math.max(4, Number(safeBook.page) + 4)
      : 0;
    const initialTargetPages = Math.max(wantStartSpread + 6, savedPageHint > 0 ? Math.min(savedPageHint, 28) : 6);
    this._pendingProgressJump = (typeof opts.startSpread !== "number" && safeBook.progress > 0.02 && !savedPageHint)
      ? Number(safeBook.progress)
      : 0;
    this._userNavigated = false;

    this.paginator = new BookCanvasPaginator(
      safeBook,
      this.content,
      this.getPaperDef(),
      this.settings.book_font_size,
      () => { if (this.active && seq === this._mountSeq) this._refreshSpreadTextures(); },
      {
        initialTargetPages,
        onPaginationProgress: (_count, done) => {
          if (!this.active || seq !== this._mountSeq) return;
          if (done && this._pendingProgressJump > 0.02 && !this._userNavigated && this.paginator && this.paginator.pages.length > 4) {
            const tot = this.paginator.pages.length;
            const approx = Math.floor(this._pendingProgressJump * tot);
            this.spreadLeftIdx = Math.max(0, Math.min(tot - 2, approx - (approx % 2)));
            this._pendingProgressJump = 0;
            this._refreshSpreadTextures();
          }
          this._updatePageLabelInPlace();
        },
      }
    );

    const totalPages = Math.max(2, (this.paginator && this.paginator.pages) ? this.paginator.pages.length : 2);
    if (typeof opts.startSpread === "number") {
      this.paginator.ensurePaginatedUpTo(wantStartSpread + 2);
      const tNow = Math.max(2, this.paginator.pages.length);
      this.spreadLeftIdx = Math.max(0, Math.min(tNow - 2, wantStartSpread));
    } else if (savedPageHint > 0 && totalPages > 2) {
      const approx = Math.min(totalPages - 2, Math.max(0, Number(safeBook.page) - 1));
      this.spreadLeftIdx = Math.max(0, approx - (approx % 2));
    } else if (safeBook.progress > 0.02 && this.paginator._pagDone && totalPages > 2) {
      const approx = Math.floor(safeBook.progress * totalPages);
      this.spreadLeftIdx = Math.max(0, Math.min(totalPages - 2, approx - (approx % 2)));
      this._pendingProgressJump = 0;
    } else {
      this.spreadLeftIdx = opts.openText ? Math.min(2, totalPages - 2) : 0;
    }

    if (window.STORM_PARROT_MEMORY && typeof window.STORM_PARROT_MEMORY.onChange === "function") {
      if (this._unsubParrotMem) { try { this._unsubParrotMem(); } catch (err) { _logBookCatch("unsubParrotMemBoot", err); } }
      this._unsubParrotMem = window.STORM_PARROT_MEMORY.onChange(() => {
        if (this.active && this.openPopover === "pet") this._renderParrotMemoryListInPlace();
      });
    }

    this._refreshSpreadTextures();
    this._syncBookStyle();
    this._applySurfaceVisibility();
    this._applySeatingWorld();
    this._applyLighting();
    this._snapCameraToTarget();
    this._markShadowsDirty(3);
    this._syncAudio(false);
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookOpen();
    this.renderHud();
    const tBootEnd = (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : Date.now();
    this._bootJsMs = Number(Math.max(0, tBootEnd - tBootStart).toFixed(1));
    this._bootSyncBuildMs = Number(Math.max(0, tBootEnd - tJsBuildStart).toFixed(1));
  }

  _loadCachedPbrTex(url, isSrgb = true, clamp = false) {
    const cache = getGlobalPbrCache();
    const key = `${isSrgb ? "srgb" : "lin"}:${clamp ? "cl" : "rep"}:${url}`;
    if (cache.has(key)) return Promise.resolve(cache.get(key));
    const loader = new THREE.TextureLoader();
    const aniso = Math.min(IS_MOBILE_SANCTUARY ? 4 : 8, this.maxAniso || 8);
    const p = new Promise((resolve) => {
      loader.load(
        url,
        (tx) => {
          tx.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tx.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
          tx.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
          tx.minFilter = THREE.LinearMipmapLinearFilter;
          tx.magFilter = THREE.LinearFilter;
          tx.anisotropy = aniso;
          tx.needsUpdate = true;
          cache.set(key, tx);
          resolve(tx);
        },
        undefined,
        () => {
          cache.delete(key);
          resolve(null);
        }
      );
    });
    cache.set(key, p);
    return p;
  }

  _getCachedPbrView(baseKey, srcTex, rx = 1, ry = 1, ox = 0, oy = 0, isSrgb = true, clamp = false) {
    if (!srcTex) return null;
    const cache = getGlobalPbrCache();
    const key = `view:${baseKey}:${rx}:${ry}:${ox}:${oy}:${isSrgb ? 1 : 0}:${clamp ? 1 : 0}`;
    if (cache.has(key)) return cache.get(key);
    const tx = srcTex.clone();
    tx.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tx.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tx.repeat.set(rx, ry);
    tx.offset.set(ox, oy);
    tx.anisotropy = Math.min(IS_MOBILE_SANCTUARY ? 4 : 8, this.maxAniso || 8);
    tx.needsUpdate = true;
    cache.set(key, tx);
    return tx;
  }

  _getPaintingQuadrantTex(quadIdx = 0) {
    const tb = this.texBank || {};
    if (!tb.paintingsAlb) return null;
    const q = ((Number(quadIdx) || 0) % 4 + 4) % 4;
    // 0: [0..0.5, 0.5..1] autumn lake | 1: [0.5..1, 0.5..1] tall ship | 2: [0..0.5, 0..0.5] moonlit courtyard | 3: [0.5..1, 0..0.5] floral still life
    const ox = (q === 1 || q === 3) ? 0.5 : 0.0;
    const oy = (q === 0 || q === 1) ? 0.5 : 0.0;
    return this._getCachedPbrView(`paint_q${q}`, tb.paintingsAlb, 0.5, 0.5, ox, oy, true, true);
  }

  async _preloadCoreTextures(seq = this._mountSeq) {
    const pbrKeys = Object.keys(PBR_TEX_SPECS);
    const coreLoads = [
      this._loadCachedPbrTex("/sanctuary/tex/surf_walnut_planks.jpg", true, false),
      this._loadCachedPbrTex("/sanctuary/tex/surf_walnut_planks_nrm.jpg", false, false),
      this._loadCachedPbrTex("/sanctuary/tex/surf_walnut_planks_rough.jpg", false, false),
      this._loadCachedPbrTex("/sanctuary/tex/surf_sidetable.jpg", true, true),
      this._loadCachedPbrTex("/sanctuary/tex/surf_sidetable_nrm.jpg", false, true),
      this._loadCachedPbrTex("/sanctuary/tex/leather_grain.jpg", true, false),
      this._loadCachedPbrTex("/sanctuary/tex/leather_grain_nrm.jpg", false, false),
      ...pbrKeys.map((k) => {
        const sp = PBR_TEX_SPECS[k];
        return this._loadCachedPbrTex(sp.url, sp.srgb, sp.clamp);
      }),
    ];
    const results = await Promise.all(coreLoads);
    if (!this.active || seq !== this._mountSeq) return;
    const bank = {
      wAlb: results[0],
      wNrm: results[1],
      wRgh: results[2],
      sAlb: results[3],
      sNrm: results[4],
      leatherAlb: results[5],
      leatherNrm: results[6],
    };
    for (let i = 0; i < pbrKeys.length; i++) {
      bank[pbrKeys[i]] = results[7 + i];
    }
    this.texBank = bank;
  }

  _loadTex(url, repeat = false) {
    const cache = getGlobalBookSessionTexCache();
    this.texCache = cache;
    const key = (repeat ? "rep:" : "sr:") + url;
    if (cache.has(key)) {
      const existing = cache.get(key);
      touchBookTexCacheLRU(cache, key, existing);
      return existing;
    }
    const maxAniso = this.maxAniso || 8;
    const loader = new THREE.TextureLoader();
    const p = new Promise((resolve) => {
      loader.load(url, (tx) => {
        tx.colorSpace = THREE.SRGBColorSpace;
        tx.minFilter = THREE.LinearMipmapLinearFilter;
        tx.magFilter = THREE.LinearFilter;
        tx.anisotropy = maxAniso;
        if (repeat) {
          tx.wrapS = THREE.RepeatWrapping;
          tx.wrapT = THREE.RepeatWrapping;
        }
        resolve(tx);
      }, undefined, () => {
        if (cache.get(key) === p) cache.delete(key);
        resolve(null);
      });
    });
    touchBookTexCacheLRU(cache, key, p);
    return p;
  }

  _loadLinearTex(url, repeat = false) {
    const cache = getGlobalBookSessionTexCache();
    this.texCache = cache;
    const key = (repeat ? "linrep:" : "lin:") + url;
    if (cache.has(key)) {
      const existing = cache.get(key);
      touchBookTexCacheLRU(cache, key, existing);
      return existing;
    }
    const maxAniso = Math.min(8, this.maxAniso || 8);
    const loader = new THREE.TextureLoader();
    const p = new Promise((resolve) => {
      loader.load(url, (tx) => {
        tx.colorSpace = THREE.NoColorSpace;
        tx.minFilter = THREE.LinearMipmapLinearFilter;
        tx.magFilter = THREE.LinearFilter;
        tx.anisotropy = maxAniso;
        if (repeat) {
          tx.wrapS = THREE.RepeatWrapping;
          tx.wrapT = THREE.RepeatWrapping;
        }
        resolve(tx);
      }, undefined, () => {
        if (cache.get(key) === p) cache.delete(key);
        resolve(null);
      });
    });
    touchBookTexCacheLRU(cache, key, p);
    return p;
  }

  async _loadRealCoverTex(book, seq = this._mountSeq) {
    if (!book || !book.id || !book.has_cover) { this.coverTex = null; return; }
    let tx = await this._loadTex(`/api/cover-hd/${encodeURIComponent(book.id)}`, false);
    if (!this.active || seq !== this._mountSeq) return;
    if (!tx) tx = await this._loadTex(`/api/cover/${encodeURIComponent(book.id)}`, false);
    if (!this.active || seq !== this._mountSeq) return;
    this.coverTex = tx;
  }

  async _loadPaperTex(pd, seq = this._mountSeq) {
    if (!pd || !pd.tex) { this.curPaperTex = null; return; }
    const tx = await this._loadTex(pd.tex, false);
    if (!this.active || seq !== this._mountSeq) return;
    this.curPaperTex = tx;
  }

  // Exact 12 per-interior vistas locked across all 7 weather states (100% Bookshelf parity!)
  async _loadInteriorVistaTex(interiorId, seq = this._mountSeq) {
    const def = getInteriorById(interiorId);
    const id = def ? def.id : String(interiorId || "walnut_study");
    const assetUrl = (def && def.vistaAssetUrl) || `/api/sanctuary/asset/vista_${encodeURIComponent(id)}.webp`;
    const texUrl = (def && def.vistaUrl) || `/sanctuary/tex/vista_${encodeURIComponent(id)}.webp`;
    let tx = await this._loadTex(assetUrl, false);
    if (!this.active || seq !== this._mountSeq) return;
    if (!tx) {
      tx = await this._loadTex(texUrl, false);
      if (!this.active || seq !== this._mountSeq) return;
    }
    if (!tx) {
      tx = await this._loadTex("/sanctuary/tex/out_garden_day.jpg", false);
      if (!this.active || seq !== this._mountSeq) return;
    }
    this.curOutdoorTex = tx;
    this._loadedVistaInteriorId = id;
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uMap.value = this.curOutdoorTex || this.whiteTex;
      this.outdoorMat.uniforms.uHasMap.value = this.curOutdoorTex ? 1.0 : 0.0;
    }
  }

  _cloneRepeatedTex(srcTex, rx = 1, ry = 1, isSrgb = true) {
    if (!srcTex) return null;
    const tx = srcTex.clone();
    tx.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.wrapS = THREE.RepeatWrapping;
    tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(rx, ry);
    tx.needsUpdate = true;
    return this._trackTex(tx);
  }

  _getPaperMicroBumpTex() {
    if (this._paperBumpTex) return this._paperBumpTex;
    const sz = 256;
    const cv = document.createElement("canvas");
    cv.width = sz;
    cv.height = sz;
    const g = cv.getContext("2d");
    const img = g.createImageData(sz, sz);
    const d = img.data;
    for (let y = 0; y < sz; y++) {
      const laid = Math.sin((y / sz) * Math.PI * 32) * 8;
      for (let x = 0; x < sz; x++) {
        const fiber = (sbHash2D(x, y) - 0.5) * 44 + (sbHash2D(Math.floor(x * 0.5), Math.floor(y * 0.5)) - 0.5) * 28;
        const chain = Math.sin((x / sz) * Math.PI * 8) * 5;
        const v = Math.max(0, Math.min(255, Math.round(128 + laid + chain + fiber)));
        const idx = (y * sz + x) * 4;
        d[idx] = v;
        d[idx + 1] = v;
        d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tx = this._trackTex(new THREE.CanvasTexture(cv));
    tx.colorSpace = THREE.NoColorSpace;
    tx.wrapS = THREE.RepeatWrapping;
    tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(3.2, 4.2);
    tx.anisotropy = Math.min(8, this.maxAniso);
    this._paperBumpTex = tx;
    return tx;
  }

  _getWallThemeCategory(intDef) {
    const id = (intDef && intDef.id) || "walnut_study";
    if (id === "gothic_castle" || id === "midnight_observatory") return "gothic";
    if (id === "japanese_zen") return "zen";
    if (id === "pine_cabin" || id === "cozy_attic") return "cabin";
    if (id === "scandi_oak" || id === "ivory_loft") return "scandi";
    return "victorian";
  }

  _buildNormalAndRoughFromHeight(heightBuf, roughBuf, sz, strength = 2.4, rx = 1, ry = 1) {
    const nCv = document.createElement("canvas");
    nCv.width = sz;
    nCv.height = sz;
    const ng = nCv.getContext("2d");
    const nImg = ng.createImageData(sz, sz);
    const nd = nImg.data;

    const rCv = document.createElement("canvas");
    rCv.width = sz;
    rCv.height = sz;
    const rg = rCv.getContext("2d");
    const rImg = rg.createImageData(sz, sz);
    const rd = rImg.data;

    for (let y = 0; y < sz; y++) {
      const ym = (y - 1 + sz) % sz;
      const yp = (y + 1) % sz;
      for (let x = 0; x < sz; x++) {
        const xm = (x - 1 + sz) % sz;
        const xp = (x + 1) % sz;
        const hL = heightBuf[y * sz + xm];
        const hR = heightBuf[y * sz + xp];
        const hU = heightBuf[ym * sz + x];
        const hD = heightBuf[yp * sz + x];
        const dx = (hL - hR) * strength;
        const dy = (hU - hD) * strength;
        const dz = 1.0;
        const inv = 1.0 / Math.hypot(dx, dy, dz);
        const idx = (y * sz + x) * 4;
        nd[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nd[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nd[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nd[idx + 3] = 255;
        const rv = Math.max(0, Math.min(255, Math.round(roughBuf[y * sz + x] * 255)));
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }
    ng.putImageData(nImg, 0, 0);
    rg.putImageData(rImg, 0, 0);

    const nrm = this._trackTex(new THREE.CanvasTexture(nCv));
    nrm.colorSpace = THREE.NoColorSpace;
    nrm.wrapS = THREE.RepeatWrapping;
    nrm.wrapT = THREE.RepeatWrapping;
    nrm.repeat.set(rx, ry);
    nrm.anisotropy = Math.min(8, this.maxAniso);

    const rgh = this._trackTex(new THREE.CanvasTexture(rCv));
    rgh.colorSpace = THREE.NoColorSpace;
    rgh.wrapS = THREE.RepeatWrapping;
    rgh.wrapT = THREE.RepeatWrapping;
    rgh.repeat.set(rx, ry);
    rgh.anisotropy = Math.min(8, this.maxAniso);

    return { normalMap: nrm, roughnessMap: rgh };
  }

  _getRoomWallTextureSet(category, wallHex, woodHex) {
    const key = `wall:${category}:${wallHex}:${woodHex}`;
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 512;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);

    const baseCol = new THREE.Color(wallHex || "#4b382a");
    const baseLum = baseCol.r * 0.299 + baseCol.g * 0.587 + baseCol.b * 0.114;
    if (baseLum < 0.38) {
      baseCol.lerp(new THREE.Color(0xf4eadc), 0.20);
    }
    const wCol = new THREE.Color(woodHex || "#5c3c24");
    const wLum = wCol.r * 0.299 + wCol.g * 0.587 + wCol.b * 0.114;
    if (wLum < 0.32) {
      wCol.lerp(new THREE.Color(0xe6d3bc), 0.16);
    }
    const br = Math.round(baseCol.r * 255);
    const bg = Math.round(baseCol.g * 255);
    const bb = Math.round(baseCol.b * 255);

    const img = g.createImageData(sz, sz);
    const d = img.data;

    if (category === "gothic") {
      const rows = 8;
      const cols = 4;
      const rowH = sz / rows;
      const colW = sz / cols;
      for (let y = 0; y < sz; y++) {
        const row = Math.floor(y / rowH);
        const ly = (y % rowH) / rowH;
        const offset = (row % 2) * (colW * 0.5);
        for (let x = 0; x < sz; x++) {
          const sx = (x + offset) % sz;
          const col = Math.floor(sx / colW);
          const lx = (sx % colW) / colW;
          const mortarX = Math.min(lx, 1.0 - lx) * colW;
          const mortarY = Math.min(ly, 1.0 - ly) * rowH;
          const edgeDist = Math.min(mortarX, mortarY);
          const isMortar = edgeDist < 3.2;
          const bevel = Math.min(1.0, Math.max(0.0, (edgeDist - 3.2) / 9.0));
          const blkSeed = sbHash2D(col + row * 13, row * 7 + 3);
          const blkTone = 0.78 + blkSeed * 0.36;
          const grain = (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.16 + (sbHash2D(x >> 3, y >> 3) - 0.5) * 0.22;
          const moss = Math.max(0, sbHash2D((x >> 4) + 19, (y >> 4) + 23) - 0.68) * 1.4;
          const soot = (1.0 - bevel) * 0.24;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          if (isMortar) {
            const mTone = 0.42 + sbHash2D(x, y) * 0.10;
            d[idx] = Math.round(br * mTone + 18);
            d[idx + 1] = Math.round(bg * mTone + 17);
            d[idx + 2] = Math.round(bb * mTone + 15);
            hBuf[i1] = 0.08 + sbHash2D(x, y) * 0.06;
            rBuf[i1] = 0.96;
          } else {
            const shade = blkTone * (0.94 + bevel * 0.20 + grain) * (1.0 - soot * 0.85);
            d[idx] = Math.max(28, Math.min(255, Math.round(br * shade + 16 * (1.0 - moss))));
            d[idx + 1] = Math.max(28, Math.min(255, Math.round(bg * shade + 16 + moss * 26)));
            d[idx + 2] = Math.max(26, Math.min(255, Math.round(bb * shade + 14)));
            hBuf[i1] = 0.26 + bevel * 0.55 + grain * 0.22;
            rBuf[i1] = Math.max(0.68, Math.min(0.95, 0.84 - grain * 0.18 + soot * 0.15));
          }
          d[idx + 3] = 255;
        }
      }
    } else if (category === "victorian") {
      for (let y = 0; y < sz; y++) {
        const ny = (y / sz) * Math.PI * 4.0;
        for (let x = 0; x < sz; x++) {
          const nx = (x / sz) * Math.PI * 4.0;
          const u = ((x % 128) / 128) * 2.0 - 1.0;
          const v = ((y % 128) / 128) * 2.0 - 1.0;
          const r = Math.hypot(u, v);
          const ang = Math.atan2(v, u);
          const petal = Math.cos(ang * 4.0) * 0.22 + Math.cos(ang * 8.0) * 0.12;
          const medallion = Math.exp(-Math.pow((r - 0.42 - petal * 0.35) * 4.6, 2.0)) + Math.exp(-r * r * 12.0) * 0.85;
          const stripe = 0.5 + 0.5 * Math.cos(nx * 2.0);
          const motif = Math.min(1.0, Math.max(0.0, medallion * 0.85 + Math.sin(nx) * Math.sin(ny) * 0.15));
          const weave = (sbHash2D(x, y) - 0.5) * 0.06;
          const shade = 0.84 + motif * 0.36 + stripe * 0.08 + weave;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          d[idx] = Math.max(22, Math.min(255, Math.round(br * shade + motif * 16)));
          d[idx + 1] = Math.max(20, Math.min(255, Math.round(bg * shade + motif * 12)));
          d[idx + 2] = Math.max(18, Math.min(255, Math.round(bb * shade + motif * 10)));
          d[idx + 3] = 255;
          hBuf[i1] = 0.35 + motif * 0.48 + weave * 0.25;
          rBuf[i1] = 0.88 - motif * 0.30 + weave * 0.2;
        }
      }
    } else if (category === "scandi") {
      for (let y = 0; y < sz; y++) {
        for (let x = 0; x < sz; x++) {
          const t1 = Math.sin((x * 0.032 + y * 0.018)) * 0.5 + Math.cos((x * 0.014 - y * 0.029)) * 0.5;
          const speckle = (sbHash2D(x, y) - 0.5) * 0.08 + (sbHash2D(x >> 2, y >> 2) - 0.5) * 0.07;
          const shade = 0.92 + t1 * 0.07 + speckle;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          d[idx] = Math.max(12, Math.min(255, Math.round(br * shade)));
          d[idx + 1] = Math.max(12, Math.min(255, Math.round(bg * shade)));
          d[idx + 2] = Math.max(12, Math.min(255, Math.round(bb * shade)));
          d[idx + 3] = 255;
          hBuf[i1] = 0.5 + t1 * 0.24 + speckle * 0.6;
          rBuf[i1] = 0.78 + t1 * 0.08 + speckle * 0.3;
        }
      }
    } else if (category === "zen") {
      const wr = Math.round(wCol.r * 255);
      const wg = Math.round(wCol.g * 255);
      const wb = Math.round(wCol.b * 255);
      for (let y = 0; y < sz; y++) {
        const py = y % 128;
        const isHFrame = py < 10 || py > 118;
        for (let x = 0; x < sz; x++) {
          const px = x % 128;
          const isVFrame = px < 10 || px > 118;
          const fiber = (sbHash2D(x, y >> 1) - 0.5) * 0.08 + (sbHash2D(x >> 2, y) - 0.5) * 0.06;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          if (isHFrame || isVFrame) {
            const wgGrain = 0.85 + Math.sin(x * 0.12 + y * 0.03) * 0.08 + fiber;
            d[idx] = Math.max(10, Math.min(255, Math.round(wr * wgGrain)));
            d[idx + 1] = Math.max(10, Math.min(255, Math.round(wg * wgGrain)));
            d[idx + 2] = Math.max(10, Math.min(255, Math.round(wb * wgGrain)));
            hBuf[i1] = 0.82 + fiber * 0.2;
            rBuf[i1] = 0.68;
          } else {
            const sh = 0.94 + fiber;
            d[idx] = Math.max(10, Math.min(255, Math.round(br * sh)));
            d[idx + 1] = Math.max(10, Math.min(255, Math.round(bg * sh)));
            d[idx + 2] = Math.max(10, Math.min(255, Math.round(bb * sh)));
            hBuf[i1] = 0.38 + fiber * 0.35;
            rBuf[i1] = 0.88;
          }
          d[idx + 3] = 255;
        }
      }
    } else {
      // Cabin / Cozy Timber Planks
      const planks = 6;
      const plankH = sz / planks;
      for (let y = 0; y < sz; y++) {
        const pIdx = Math.floor(y / plankH);
        const ly = (y % plankH) / plankH;
        const seam = Math.min(ly, 1.0 - ly) * plankH;
        const isSeam = seam < 2.8;
        const bevel = Math.min(1.0, Math.max(0.0, (seam - 2.8) / 8.0));
        const pTone = 0.84 + sbHash2D(pIdx, 9) * 0.26;
        for (let x = 0; x < sz; x++) {
          const grain = Math.sin(y * 0.42 + Math.sin(x * 0.025 + pIdx * 2.1) * 3.4) * 0.11
                      + (sbHash2D(x >> 1, y) - 0.5) * 0.07;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          if (isSeam) {
            d[idx] = Math.round(br * 0.34);
            d[idx + 1] = Math.round(bg * 0.34);
            d[idx + 2] = Math.round(bb * 0.34);
            hBuf[i1] = 0.10;
            rBuf[i1] = 0.94;
          } else {
            const sh = pTone * (0.96 + bevel * 0.18 + grain);
            d[idx] = Math.max(24, Math.min(255, Math.round(br * sh)));
            d[idx + 1] = Math.max(20, Math.min(255, Math.round(bg * sh)));
            d[idx + 2] = Math.max(16, Math.min(255, Math.round(bb * sh)));
            hBuf[i1] = 0.35 + bevel * 0.48 + grain * 0.35;
            rBuf[i1] = 0.66 - grain * 0.22;
          }
          d[idx + 3] = 255;
        }
      }
    }

    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3.2, 2.4);
    map.anisotropy = Math.min(8, this.maxAniso);

    const { normalMap, roughnessMap } = this._buildNormalAndRoughFromHeight(
      hBuf, rBuf, sz,
      category === "gothic" ? 3.2 : (category === "victorian" ? 1.8 : 2.1),
      3.2, 2.4
    );
    const bundle = { map, normalMap, roughnessMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _getRoomFloorTextureSet(category) {
    const key = `floor:${category}`;
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 512;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);
    const img = g.createImageData(sz, sz);
    const d = img.data;

    if (category === "gothic") {
      // Slate / stone flagstones
      const rows = 4;
      const cols = 4;
      const rH = sz / rows;
      const cW = sz / cols;
      for (let y = 0; y < sz; y++) {
        const row = Math.floor(y / rH);
        const ly = (y % rH) / rH;
        const off = (row % 2) * (cW * 0.5);
        for (let x = 0; x < sz; x++) {
          const sx = (x + off) % sz;
          const col = Math.floor(sx / cW);
          const lx = (sx % cW) / cW;
          const edge = Math.min(Math.min(lx, 1 - lx) * cW, Math.min(ly, 1 - ly) * rH);
          const isMortar = edge < 3.0;
          const bev = Math.min(1.0, Math.max(0.0, (edge - 3.0) / 8.0));
          const tone = 0.72 + sbHash2D(col * 5 + row, row * 11) * 0.28;
          const grain = (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.14;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          if (isMortar) {
            d[idx] = 28; d[idx + 1] = 29; d[idx + 2] = 31;
            hBuf[i1] = 0.1; rBuf[i1] = 0.96;
          } else {
            const v = tone * (0.82 + bev * 0.18 + grain);
            d[idx] = Math.round(62 * v);
            d[idx + 1] = Math.round(64 * v);
            d[idx + 2] = Math.round(68 * v);
            hBuf[i1] = 0.35 + bev * 0.45 + grain * 0.25;
            rBuf[i1] = 0.78 - grain * 0.15;
          }
          d[idx + 3] = 255;
        }
      }
    } else {
      // Rich hardwood oak/walnut planks
      const rows = 6;
      const rH = sz / rows;
      const cW = 256;
      for (let y = 0; y < sz; y++) {
        const row = Math.floor(y / rH);
        const ly = (y % rH) / rH;
        const off = (row % 3) * 85;
        for (let x = 0; x < sz; x++) {
          const sx = (x + off) % sz;
          const col = Math.floor(sx / cW);
          const lx = (sx % cW) / cW;
          const edge = Math.min(Math.min(lx, 1 - lx) * cW, Math.min(ly, 1 - ly) * rH);
          const isGap = edge < 2.2;
          const pSeed = sbHash2D(col + row * 17, row * 23);
          const pTone = 0.78 + pSeed * 0.32;
          const grain = Math.sin(y * 0.55 + Math.sin(x * 0.03 + row * 1.7) * 4.2) * 0.12
                      + (sbHash2D(x >> 1, y) - 0.5) * 0.08;
          const idx = (y * sz + x) * 4;
          const i1 = y * sz + x;
          if (isGap) {
            d[idx] = 22; d[idx + 1] = 14; d[idx + 2] = 9;
            hBuf[i1] = 0.12; rBuf[i1] = 0.94;
          } else {
            const sh = pTone * (0.90 + grain);
            const warm = category === "zen" ? [142, 108, 68] : (category === "scandi" ? [138, 106, 74] : [92, 58, 34]);
            d[idx] = Math.max(8, Math.min(255, Math.round(warm[0] * sh)));
            d[idx + 1] = Math.max(8, Math.min(255, Math.round(warm[1] * sh)));
            d[idx + 2] = Math.max(8, Math.min(255, Math.round(warm[2] * sh)));
            hBuf[i1] = 0.55 + grain * 0.35;
            rBuf[i1] = 0.56 - grain * 0.20;
          }
          d[idx + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6.5, 5.0);
    map.anisotropy = Math.min(8, this.maxAniso);

    const { normalMap, roughnessMap } = this._buildNormalAndRoughFromHeight(hBuf, rBuf, sz, 2.2, 6.5, 5.0);
    const bundle = { map, normalMap, roughnessMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _getSideTableMarquetryTexSet() {
    const key = "sidetable:marquetry";
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 512;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);
    const img = g.createImageData(sz, sz);
    const d = img.data;
    const half = sz * 0.5;
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const wedge = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12);
        const isInlayRing = (r > 0.78 && r < 0.815) || (r > 0.86 && r < 0.875) || (r > 0.22 && r < 0.24);
        const radialGrain = Math.sin(r * 130.0 + Math.sin(ang * 6.0) * 2.5 + wedge * 1.1) * 0.09
                          + (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.06;
        const wTone = (wedge % 2 === 0 ? 1.0 : 0.86) + (sbHash2D(wedge, 3) - 0.5) * 0.08;
        const idx = (y * sz + x) * 4;
        const i1 = y * sz + x;
        if (isInlayRing) {
          d[idx] = 204; d[idx + 1] = 166; d[idx + 2] = 98;
          hBuf[i1] = 0.62; rBuf[i1] = 0.36;
        } else {
          const sh = (r > 0.815 ? 0.78 : wTone) * (0.94 + radialGrain);
          d[idx] = Math.max(12, Math.min(255, Math.round(118 * sh)));
          d[idx + 1] = Math.max(10, Math.min(255, Math.round(64 * sh)));
          d[idx + 2] = Math.max(8, Math.min(255, Math.round(36 * sh)));
          hBuf[i1] = 0.50 + radialGrain * 0.40;
          rBuf[i1] = 0.46 - radialGrain * 0.14;
        }
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, this.maxAniso);
    const { normalMap, roughnessMap } = this._buildNormalAndRoughFromHeight(hBuf, rBuf, sz, 1.8, 1, 1);
    const bundle = { map, normalMap, roughnessMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _getRugTextureSet() {
    const key = "room:rug";
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 512;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);
    const img = g.createImageData(sz, sz);
    const d = img.data;
    for (let y = 0; y < sz; y++) {
      const v = Math.abs((y / sz) * 2.0 - 1.0);
      for (let x = 0; x < sz; x++) {
        const u = Math.abs((x / sz) * 2.0 - 1.0);
        const edge = Math.max(u, v);
        const weave = (((x % 3 === 0) ? 0.06 : -0.04) + ((y % 3 === 0) ? 0.06 : -0.04)) + (sbHash2D(x, y) - 0.5) * 0.08;
        let col = [98, 34, 32]; // deep Persian crimson
        if (edge > 0.90) {
          col = [42, 30, 26]; // outer dark trim
        } else if (edge > 0.80) {
          const mot = Math.sin(u * 60.0) * Math.sin(v * 60.0) > 0;
          col = mot ? [178, 142, 88] : [48, 56, 74]; // gold/navy border
        } else if (edge > 0.76) {
          col = [184, 150, 94]; // gold pinline
        } else {
          const dmd = Math.abs((u * 8) % 1 - 0.5) + Math.abs((v * 8) % 1 - 0.5);
          if (dmd < 0.36) col = [128, 54, 42];
        }
        const sh = 0.92 + weave;
        const idx = (y * sz + x) * 4;
        const i1 = y * sz + x;
        d[idx] = Math.max(8, Math.min(255, Math.round(col[0] * sh)));
        d[idx + 1] = Math.max(8, Math.min(255, Math.round(col[1] * sh)));
        d[idx + 2] = Math.max(8, Math.min(255, Math.round(col[2] * sh)));
        d[idx + 3] = 255;
        hBuf[i1] = 0.45 + weave * 0.65;
        rBuf[i1] = 0.92;
      }
    }
    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, this.maxAniso);
    const { normalMap } = this._buildNormalAndRoughFromHeight(hBuf, rBuf, sz, 2.0, 1, 1);
    const bundle = { map, normalMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _getCurtainTextureSet(tintHex) {
    const key = `curtain:${tintHex}`;
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 256;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);
    const c = new THREE.Color(tintHex || "#3e2624");
    const br = Math.round(c.r * 255);
    const bg = Math.round(c.g * 255);
    const bb = Math.round(c.b * 255);
    const img = g.createImageData(sz, sz);
    const d = img.data;
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const pleat = Math.sin((x / sz) * Math.PI * 10.0) * 0.16;
        const weave = (sbHash2D(x, y) - 0.5) * 0.08 + ((y % 2 === 0) ? 0.03 : -0.03);
        const sh = 0.86 + pleat + weave;
        const idx = (y * sz + x) * 4;
        const i1 = y * sz + x;
        d[idx] = Math.max(8, Math.min(255, Math.round(br * sh)));
        d[idx + 1] = Math.max(8, Math.min(255, Math.round(bg * sh)));
        d[idx + 2] = Math.max(8, Math.min(255, Math.round(bb * sh)));
        d[idx + 3] = 255;
        hBuf[i1] = 0.5 + pleat * 1.4 + weave * 0.4;
        rBuf[i1] = 0.86 - pleat * 0.18;
      }
    }
    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);
    const { normalMap } = this._buildNormalAndRoughFromHeight(hBuf, rBuf, sz, 2.2, 2, 2);
    const bundle = { map, normalMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _getProceduralFabricTexSet(kind, baseHex, accentHex = "") {
    const key = `fab:${kind}:${baseHex}:${accentHex}`;
    if (this._roomTexCache.has(key)) return this._roomTexCache.get(key);
    const sz = 512;
    const dCv = document.createElement("canvas");
    dCv.width = sz;
    dCv.height = sz;
    const g = dCv.getContext("2d");
    const hBuf = new Float32Array(sz * sz);
    const rBuf = new Float32Array(sz * sz);
    const img = g.createImageData(sz, sz);
    const d = img.data;
    const cBase = new THREE.Color(baseHex || "#ddd4c4");
    const cAcc = new THREE.Color(accentHex || "#9a8268");
    const br = cBase.r * 255, bg = cBase.g * 255, bb = cBase.b * 255;
    const ar = cAcc.r * 255, ag = cAcc.g * 255, ab = cAcc.b * 255;

    for (let y = 0; y < sz; y++) {
      const ny = y / sz;
      for (let x = 0; x < sz; x++) {
        const nx = x / sz;
        const idx = (y * sz + x) * 4;
        const i1 = y * sz + x;
        const micro = (sbHash2D(x, y) - 0.5) * 0.06;

        if (kind === "quilted_duvet") {
          // Single seamless diamond-quilted linen duvet (1:1 UV, ZERO duplicated seams!)
          const u1 = ((nx * 8.0 + ny * 8.0) % 1 + 1) % 1;
          const u2 = ((nx * 8.0 - ny * 8.0) % 1 + 1) % 1;
          const d1 = Math.min(u1, 1.0 - u1);
          const d2 = Math.min(u2, 1.0 - u2);
          const stitchDist = Math.min(d1, d2);
          const crease = 1.0 - Math.exp(-Math.pow(stitchDist * 14.0, 2.0));
          const puff = 0.86 + 0.16 * crease;
          const linen = ((x % 3 === 0) ? 0.024 : -0.014) + ((y % 3 === 0) ? 0.024 : -0.014);
          const fold = Math.sin(nx * Math.PI * 2.0 + Math.sin(ny * 4.0) * 0.6) * 0.035;
          const sh = puff + linen + fold + micro;
          d[idx] = Math.max(12, Math.min(255, Math.round(br * sh)));
          d[idx + 1] = Math.max(12, Math.min(255, Math.round(bg * sh)));
          d[idx + 2] = Math.max(12, Math.min(255, Math.round(bb * sh)));
          hBuf[i1] = 0.25 + 0.62 * crease + linen * 1.4 + micro;
          rBuf[i1] = 0.90 - crease * 0.05;
        } else if (kind === "herringbone_wool") {
          // Fine seamless herringbone wool lap blanket (1:1 UV, zero armchair duplication!)
          const stripe = Math.floor(x / 16) % 2;
          const diag = stripe === 0 ? ((x + y) % 16) : ((x - y + 512) % 16);
          const twill = Math.sin((diag / 16) * Math.PI * 2.0) * 0.095;
          const yarn = (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.08 + micro;
          const mixA = twill > 0 ? 0.22 : 0.0;
          const rC = br * (1 - mixA) + ar * mixA;
          const gC = bg * (1 - mixA) + ag * mixA;
          const bC = bb * (1 - mixA) + ab * mixA;
          const sh = 0.92 + twill + yarn;
          d[idx] = Math.max(10, Math.min(255, Math.round(rC * sh)));
          d[idx + 1] = Math.max(10, Math.min(255, Math.round(gC * sh)));
          d[idx + 2] = Math.max(10, Math.min(255, Math.round(bC * sh)));
          hBuf[i1] = 0.48 + twill * 2.4 + yarn * 1.2;
          rBuf[i1] = 0.94;
        } else if (kind === "knit_throw") {
          // Chunky cable-knit throw blanket
          const col = (x % 24) / 24;
          const row = (y % 16) / 16;
          const cable = Math.sin(col * Math.PI * 2.0 + Math.sin(row * Math.PI * 2.0) * 0.8) * 0.14;
          const rib = Math.cos(row * Math.PI * 2.0) * 0.08;
          const sh = 0.90 + cable + rib + micro;
          d[idx] = Math.max(10, Math.min(255, Math.round(br * sh)));
          d[idx + 1] = Math.max(10, Math.min(255, Math.round(bg * sh)));
          d[idx + 2] = Math.max(10, Math.min(255, Math.round(bb * sh)));
          hBuf[i1] = 0.48 + cable * 2.2 + rib * 1.6;
          rBuf[i1] = 0.95;
        } else if (kind === "braided_rug") {
          // Concentric oval braided country rug
          const dx = (nx - 0.5) * 2.0;
          const dy = (ny - 0.5) * 2.0;
          const r = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const band = Math.floor(r * 16.0);
          const braid = Math.sin(ang * (22.0 + band * 4.0) + (band % 2) * 1.5) * 0.10;
          const seam = Math.sin(r * 16.0 * Math.PI * 2.0) * 0.08;
          const palette = [
            [148, 86, 54],
            [184, 152, 108],
            [92, 108, 82],
            [126, 58, 48],
            [168, 134, 88],
          ];
          const pCol = palette[band % palette.length];
          const sh = 0.90 + braid + seam + micro;
          d[idx] = Math.max(12, Math.min(255, Math.round(pCol[0] * sh)));
          d[idx + 1] = Math.max(12, Math.min(255, Math.round(pCol[1] * sh)));
          d[idx + 2] = Math.max(12, Math.min(255, Math.round(pCol[2] * sh)));
          hBuf[i1] = 0.50 + braid * 2.0 + seam * 2.2;
          rBuf[i1] = 0.95;
        } else if (kind === "limestone_mantel") {
          // Carved warm limestone/marble fireplace stone
          const vein = Math.sin(nx * 14.0 + Math.sin(ny * 9.0) * 2.4) * 0.055 + Math.cos(ny * 22.0 - nx * 7.0) * 0.035;
          const grain = (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.08 + micro;
          const sh = 0.94 + vein + grain;
          d[idx] = Math.max(18, Math.min(255, Math.round(br * sh)));
          d[idx + 1] = Math.max(18, Math.min(255, Math.round(bg * sh)));
          d[idx + 2] = Math.max(18, Math.min(255, Math.round(bb * sh)));
          hBuf[i1] = 0.52 + vein * 1.4 + grain * 1.8;
          rBuf[i1] = 0.72 - vein * 0.35;
        } else if (kind === "brick_firebox") {
          // Dark soot-aged firebox masonry bricks
          const rows = 12, cols = 6;
          const rH = sz / rows, cW = sz / cols;
          const row = Math.floor(y / rH);
          const ly = (y % rH) / rH;
          const off = (row % 2) * (cW * 0.5);
          const sx = (x + off) % sz;
          const col = Math.floor(sx / cW);
          const lx = (sx % cW) / cW;
          const edge = Math.min(Math.min(lx, 1 - lx) * cW, Math.min(ly, 1 - ly) * rH);
          const isMortar = edge < 2.8;
          const tone = 0.72 + sbHash2D(col + row * 11, row * 7) * 0.34;
          const soot = 0.52 + 0.48 * Math.min(1.0, Math.hypot(nx - 0.5, ny - 0.35) * 1.35);
          if (isMortar) {
            d[idx] = 20; d[idx + 1] = 17; d[idx + 2] = 15;
            hBuf[i1] = 0.14; rBuf[i1] = 0.96;
          } else {
            const sh = tone * soot + micro;
            d[idx] = Math.max(14, Math.min(160, Math.round(br * sh)));
            d[idx + 1] = Math.max(10, Math.min(120, Math.round(bg * sh)));
            d[idx + 2] = Math.max(8, Math.min(95, Math.round(bb * sh)));
            hBuf[i1] = 0.62 + micro * 2.0; rBuf[i1] = 0.90;
          }
        } else {
          // Soft matte woven upholstery (natural micro-fiber noise, ZERO checker grid!)
          const f1 = (sbHash2D(x >> 1, y >> 1) - 0.5) * 0.055;
          const f2 = (sbHash2D(x >> 3, y >> 3) - 0.5) * 0.038;
          const nap = f1 + f2 + micro * 0.85;
          const sh = 0.95 + nap;
          d[idx] = Math.max(10, Math.min(255, Math.round(br * sh)));
          d[idx + 1] = Math.max(10, Math.min(255, Math.round(bg * sh)));
          d[idx + 2] = Math.max(10, Math.min(255, Math.round(bb * sh)));
          hBuf[i1] = 0.50 + nap * 1.8;
          rBuf[i1] = 0.92 - nap * 0.12;
        }
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const map = this._trackTex(new THREE.CanvasTexture(dCv));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, this.maxAniso);
    const { normalMap, roughnessMap } = this._buildNormalAndRoughFromHeight(hBuf, rBuf, sz, kind === "brick_firebox" ? 3.0 : 1.9, 1, 1);
    const bundle = { map, normalMap, roughnessMap };
    this._roomTexCache.set(key, bundle);
    return bundle;
  }

  _initSurfaceGroup() {
    if (this.surfaceGroup) this.scene.remove(this.surfaceGroup);
    this.surfaceGroup = new THREE.Group();
    this.surfaceGroup.name = "reading_surfaces";
    this.scene.add(this.surfaceGroup);
    this.surfaceMeshes = {};
    this.surfaceMats = {};

    const tb = this.texBank || {};
    const cat = this._getWallThemeCategory(this.getInteriorDef());
    const floorTex = this._getRoomFloorTextureSet(cat);
    const fallbackRug = (!tb.rugAlb) ? this._getRugTextureSet() : null;

    // Textured hardwood / stone flagstone room floor at exact y = -1.600
    this.floorMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex.map,
      normalMap: floorTex.normalMap,
      normalScale: new THREE.Vector2(0.70, 0.70),
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    }));
    const floor = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(24, 18)), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -1.600, 0.5);
    floor.receiveShadow = true;
    this.surfaceGroup.add(floor);

    // Physical 3D hand-knotted Persian wool carpet sitting cleanly atop floor (y = -1.600..-1.572 -> ZERO Z-fighting)
    this.rugMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tb.rugAlb || (fallbackRug && fallbackRug.map) || null,
      normalMap: tb.rugNrm || (fallbackRug && fallbackRug.normalMap) || null,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tb.rugRgh || null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }));
    this.mainStudyRug = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(11.4, 0.028, 8.2)), this.rugMat);
    this.mainStudyRug.position.set(0, -1.586, 0.15);
    this.mainStudyRug.receiveShadow = true;
    this.surfaceGroup.add(this.mainStudyRug);

    const deskAlb = this._getCachedPbrView("desk_wAlb", tb.wAlb, 3.5, 2.0, 0, 0, true, false);
    const deskNrm = this._getCachedPbrView("desk_wNrm", tb.wNrm, 3.5, 2.0, 0, 0, false, false);
    const deskRgh = this._getCachedPbrView("desk_wRgh", tb.wRgh, 3.5, 2.0, 0, 0, false, false);
    const slabMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x2b190f,
      map: deskAlb || null,
      normalMap: deskNrm || null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.72,
      metalness: 0.04,
    }));
    const lipMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd4b698,
      map: deskAlb || null,
      normalMap: deskNrm || null,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughness: 0.58,
      metalness: 0.05,
    }));
    const nsTrimMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x3b2214,
      map: deskAlb || null,
      normalMap: deskNrm || null,
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughness: 0.62,
      metalness: 0.04,
    }));
    this._nsTrimMat = nsTrimMat;
    this._surfShared = { deskAlb, deskNrm, deskRgh, slabMat, lipMat, nsTrimMat };

    // Shared tufted velvet reading ottoman built around local origin and positioned dynamically per surface/seat
    const velvetTex = this._getProceduralFabricTexSet("tufted_velvet", "#354a40");
    const ottGroup = new THREE.Group();
    ottGroup.name = "shared_pet_ottoman";
    const initOtt = this._getPetOttomanCoords(this.getSurfDef().id, this.getSeatDef().id);
    const orad = initOtt.r;
    const cushionMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b6458,
      map: tb.pillowAlb || velvetTex.map,
      normalMap: tb.pillowNrm || velvetTex.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: tb.pillowRgh || null,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.30,
    }));
    const cush = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(orad, orad + 0.04, 0.24, 36)), cushionMat);
    cush.position.set(0, initOtt.topY - 0.12, 0);
    cush.castShadow = true;
    cush.receiveShadow = true;
    ottGroup.add(cush);

    const frame = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(orad + 0.05, orad - 0.02, 0.14, 36)), slabMat);
    frame.position.set(0, initOtt.topY - 0.31, 0);
    frame.castShadow = true;
    frame.receiveShadow = true;
    ottGroup.add(frame);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) * 0.5 + Math.PI * 0.25;
      const leg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.062, 0.036, 0.82, 12)), slabMat);
      leg.position.set(Math.cos(ang) * (orad * 0.76), -1.19, Math.sin(ang) * (orad * 0.76));
      leg.castShadow = true;
      leg.receiveShadow = true;
      ottGroup.add(leg);
    }
    ottGroup.position.set(initOtt.x, 0, initOtt.z);
    this.petOttomanMesh = ottGroup;
    this.surfaceGroup.add(ottGroup);
  }

  _buildSculptedBedDuvetMesh(mat) {
    // 36x36 subdivided sculpted Belgian linen duvet cloth top (5.40 x 5.40 queen bed, z in [-2.10, +3.30], draped overhang)
    const spanW = 5.48;
    const spanD = 5.48;
    const segs = 36;
    const geo = new THREE.PlaneGeometry(spanW, spanD, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const halfW = 2.70;
    const halfD = 2.70;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wz = lz + 0.60;
      // Keep book footprint strictly flat at y = 0.000 so open book rests flush without floating or clipping
      const bookDx = Math.max(0, Math.abs(lx) - 1.28);
      const bookDz = Math.max(0, Math.abs(wz - BOOK_Z) - 0.88);
      const bookFlat = clamp01(Math.hypot(bookDx, bookDz) / 0.55);

      // Gentle organic linen wave folds & subtle creases across the mattress top
      const fold1 = Math.sin(lx * 2.15 + Math.cos(wz * 1.45) * 0.85) * 0.011;
      const fold2 = Math.cos(wz * 2.65 - lx * 0.95) * 0.008;
      const puff = Math.sin(lx * 4.4 + wz * 3.8) * 0.003;
      let y = (fold1 + fold2 + puff) * bookFlat;

      // Graceful draped cloth overhang along outer left, right, and front bed edges
      const edgeX = Math.max(0, (Math.abs(lx) - (halfW - 0.28)) / 0.32);
      const edgeFront = Math.max(0, (lz - (halfD - 0.28)) / 0.32);
      const edgeBack = Math.max(0, (-lz - (halfD - 0.24)) / 0.28);
      const drapeEdge = Math.max(edgeX, edgeFront);
      if (drapeEdge > 0) {
        const t = Math.min(1.0, drapeEdge);
        const ripple = Math.sin(wz * 5.2 + lx * 4.6) * 0.014 * t;
        y -= t * t * 0.36 + ripple;
      } else if (edgeBack > 0) {
        const tb = Math.min(1.0, edgeBack);
        y -= tb * tb * 0.08;
      }
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(this._trackGeo(geo), mat);
    mesh.position.set(0.0, 0.0, 0.60);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  _buildContouredBedThrowMesh(mat) {
    // 24x12 contoured curved woven wool throw cleanly ABOVE the duvet (y = +0.024 crest, ZERO Z-fighting!)
    const w = 5.56;
    const d = 1.04;
    const geo = new THREE.PlaneGeometry(w, d, 24, 12);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const halfW = 2.70;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const edgeZ = Math.abs(lz) / (d * 0.5);
      // Soft folded blanket profile sitting strictly at y >= +0.024 across top center, tucking smoothly at front/back hem
      const topArch = 0.024 + (1.0 - edgeZ * edgeZ) * 0.016 + Math.sin(lx * 3.1 + lz * 4.0) * 0.005;
      const edgeX = Math.max(0, (Math.abs(lx) - (halfW - 0.24)) / 0.32);
      let y = topArch;
      if (edgeX > 0) {
        const t = Math.min(1.0, edgeX);
        y -= t * t * 0.38 - 0.012;
      }
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(this._trackGeo(geo), mat);
    mesh.position.set(0.0, 0.0, 2.58);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  _buildSculptedPlushPillow(px, py, pz, rotX, rotY, pw, ph, pd, pillowMat, pipingMat) {
    // Single-piece closed smooth superellipsoid pillow (p = 2.6) deformed from SphereGeometry(1, 32, 24)
    // with explicit planar top-down UVs, pinched soft tapered seam along y = 0, gentle center hollow, and matching piping cord
    const geo = new THREE.SphereGeometry(1, 32, 24);
    const pos = geo.attributes.position;
    const uvAttr = geo.attributes.uv;
    const halfW = pw * 0.5;
    const halfH = ph * 0.5;
    const halfD = pd * 0.5;
    const p = 2.6;

    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i);
      const sy = pos.getY(i);
      const sz = pos.getZ(i);

      const cLat = Math.sqrt(Math.max(0.0, 1.0 - sy * sy));
      let nx = 0.0;
      let nz = 0.0;
      if (cLat > 1e-6) {
        const ca = sx / cLat;
        const sa = sz / cLat;
        const sNorm = Math.pow(Math.pow(Math.abs(ca), p) + Math.pow(Math.abs(sa), p), -1.0 / p);
        const rLat = Math.pow(cLat, 0.86);
        nx = ca * sNorm * rLat;
        nz = sa * sNorm * rLat;
      }

      const signY = sy >= 0.0 ? 1.0 : -1.0;
      const absY = Math.abs(sy);
      // Pinched soft tapered seam along y = 0 so pillow edges close softly into the piping cord
      const pinch = Math.pow(absY, 1.38);
      const r2 = nx * nx + nz * nz;
      const hollow = (signY > 0.0 ? -0.11 : -0.04) * Math.exp(-r2 * 4.5) * pinch;
      const softRipple = Math.sin(nx * 4.2 + nz * 2.4) * 0.015 * pinch * (1.0 - Math.min(1.0, r2) * 0.5);
      const yScale = signY > 0.0 ? 1.0 : 0.78;

      const x = nx * halfW;
      const z = nz * halfD;
      const y = signY * halfH * yScale * Math.max(0.0, pinch + hollow + softRipple);

      pos.setXYZ(i, x, y, z);
      // Explicit clean planar top-down UVs (zero polar spokes, zero checker artifacts)
      uvAttr.setXY(i, x / pw + 0.5, z / pd + 0.5);
    }
    pos.needsUpdate = true;
    uvAttr.needsUpdate = true;
    geo.computeVertexNormals();

    const grp = new THREE.Group();
    const body = new THREE.Mesh(this._trackGeo(geo), pillowMat);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    // Tailored perimeter piping cord tracing the exact p = 2.6 superellipse equator at y = 0
    const seamPts = [];
    const pSegs = 48;
    for (let i = 0; i < pSegs; i++) {
      const t = (i / pSegs) * Math.PI * 2.0;
      const ca = Math.cos(t);
      const sa = Math.sin(t);
      const sNorm = Math.pow(Math.pow(Math.abs(ca), p) + Math.pow(Math.abs(sa), p), -1.0 / p);
      seamPts.push(new THREE.Vector3(ca * sNorm * halfW * 1.004, 0.0, sa * sNorm * halfD * 1.004));
    }
    const seamCurve = new THREE.CatmullRomCurve3(seamPts, true);
    const seamMesh = new THREE.Mesh(this._trackGeo(new THREE.TubeGeometry(seamCurve, 52, 0.010, 6, true)), pipingMat);
    grp.add(seamMesh);

    grp.position.set(px, py, pz);
    grp.rotation.set(rotX, rotY, 0);
    return grp;
  }

  _ensureSurfaceBuilt(surfaceId) {
    if (!this.surfaceGroup) this._initSurfaceGroup();
    const id = surfaceId || "desk";
    if (this.surfaceMeshes[id]) return this.surfaceMeshes[id];

    const tb = this.texBank || {};
    const { deskAlb, deskNrm, deskRgh, slabMat, lipMat, nsTrimMat } = this._surfShared;

    if (id === "desk") {
      // 1. DESK: grand executive library desk (9.2 x 4.6) with NON-OVERLAPPING walnut surround + inlaid leather blotter
      const deskGroup = new THREE.Group();
      const walnutMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xffffff),
        map: deskAlb || null,
        normalMap: deskNrm || null,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: deskRgh || null,
        roughness: 0.80,
        metalness: 0.02,
      }));
      const blotterAlb = this._getCachedPbrView("desk_blotterAlb", tb.leatherAlb, 2.2, 1.6, 0, 0, true, false);
      const blotterNrm = this._getCachedPbrView("desk_blotterNrm", tb.leatherNrm, 2.2, 1.6, 0, 0, false, false);
      const blotterMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0x21352b,
        map: blotterAlb || null,
        normalMap: blotterNrm || null,
        normalScale: new THREE.Vector2(0.48, 0.48),
        roughness: 0.72,
        metalness: 0.04,
      }));
      const deskBrassMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xcba14f,
        roughness: 0.28,
        metalness: 0.88,
      }));

      const addDeskTopPiece = (w, d, cx, cz, mat) => {
        const m = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(w, 0.042, d)), mat);
        m.position.set(cx, -0.021, cz);
        m.receiveShadow = true;
        m.castShadow = true;
        deskGroup.add(m);
      };
      addDeskTopPiece(2.38, 4.60, -3.41, 0.45, walnutMat);
      addDeskTopPiece(2.38, 4.60,  3.41, 0.45, walnutMat);
      addDeskTopPiece(4.44, 0.47,  0.00, -1.615, walnutMat);
      addDeskTopPiece(4.44, 1.11,  0.00,  2.195, walnutMat);
      addDeskTopPiece(4.44, 3.02,  0.00,  0.130, blotterMat);

      const slab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(9.12, 0.11, 4.52)), slabMat);
      slab.position.set(0, -0.099, 0.45);
      slab.castShadow = true;
      slab.receiveShadow = true;
      deskGroup.add(slab);

      const lip = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(9.36, 0.072, 0.11)), lipMat);
      lip.position.set(0, 0.022, -1.87);
      lip.castShadow = true;
      lip.receiveShadow = true;
      deskGroup.add(lip);

      const railPostGeo = this._trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.14, 10));
      for (let gx = -4.2; gx <= 4.21; gx += 1.4) {
        const post = new THREE.Mesh(railPostGeo, deskBrassMat);
        post.position.set(gx, 0.12, -1.86);
        deskGroup.add(post);
        const finial = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.022, 10, 8)), deskBrassMat);
        finial.position.set(gx, 0.20, -1.86);
        deskGroup.add(finial);
      }
      const galleryBar = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 8.44, 10)), deskBrassMat);
      galleryBar.rotation.z = Math.PI / 2;
      galleryBar.position.set(0, 0.165, -1.86);
      deskGroup.add(galleryBar);

      for (const sx of [-1, 1]) {
        const sideTrim = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.09, 0.155, 4.72)), lipMat);
        sideTrim.position.set(sx * 4.64, -0.072, 0.45);
        sideTrim.castShadow = true;
        sideTrim.receiveShadow = true;
        deskGroup.add(sideTrim);
      }

      // Executive desk drawer pedestals (z in [-1.20..+2.40] so enlarged pet ottoman at z = -2.52 never clips)
      for (const sx of [-1, 1]) {
        const pedX = sx * 3.74;
        const pedBody = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.42, 1.38, 3.60)), slabMat);
        pedBody.position.set(pedX, -0.85, 0.60);
        pedBody.castShadow = true;
        pedBody.receiveShadow = true;
        deskGroup.add(pedBody);

        const plinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.50, 0.12, 3.68)), lipMat);
        plinth.position.set(pedX, -1.54, 0.60);
        plinth.receiveShadow = true;
        deskGroup.add(plinth);

        for (const dy of [-0.34, -0.78, -1.22]) {
          const dFace = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.22, 0.36, 0.04)), lipMat);
          dFace.position.set(pedX, dy, 2.42);
          deskGroup.add(dFace);
          const pull = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 10)), deskBrassMat);
          pull.rotation.z = Math.PI / 2;
          pull.position.set(pedX, dy, 2.455);
          deskGroup.add(pull);
        }
      }

      this.surfaceGroup.add(deskGroup);
      this.surfaceMeshes.desk = deskGroup;
      this.surfaceMats.desk = walnutMat;
      return deskGroup;
    }

    if (id === "side_table") {
      // 2. SIDE TABLE: round inlaid mahogany table centered at local (0, 0) with default r = 2.46
      //    Dynamically repositioned / scaled in _applySurfaceVisibility for hearth_rug (r=1.92 at 0,0.28) & window_seat (x=0.40)
      const sideGroup = new THREE.Group();
      const marq = this._getSideTableMarquetryTexSet();
      const sideMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: marq.map,
        normalMap: marq.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: marq.roughnessMap,
        roughness: 0.44,
        metalness: 0.05,
      }));
      const baseR = 2.46;
      const sideTop = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(baseR, baseR, 0.14, 72)), sideMat);
      sideTop.position.set(0, -0.07, 0);
      sideTop.receiveShadow = true;
      sideTop.castShadow = true;
      sideGroup.add(sideTop);

      const brassRimMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xc2994a,
        roughness: 0.30,
        metalness: 0.88,
      }));
      const sideRim = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(baseR, 0.030, 14, 84)), brassRimMat);
      sideRim.rotation.x = Math.PI / 2;
      sideRim.position.set(0, -0.016, 0);
      sideGroup.add(sideRim);

      const woodSkirtRing = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(baseR - 0.10, 0.046, 12, 72)), slabMat);
      woodSkirtRing.rotation.x = Math.PI / 2;
      woodSkirtRing.position.set(0, -0.118, 0);
      woodSkirtRing.castShadow = true;
      sideGroup.add(woodSkirtRing);

      const pedPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.52, 0.0),
        new THREE.Vector2(0.44, 0.14),
        new THREE.Vector2(0.24, 0.32),
        new THREE.Vector2(0.32, 0.62),
        new THREE.Vector2(0.20, 0.96),
        new THREE.Vector2(0.28, 1.24),
        new THREE.Vector2(0.40, 1.44),
        new THREE.Vector2(0.0, 1.44),
      ];
      const pedGeo = this._trackGeo(new THREE.LatheGeometry(pedPts, 28));
      const pedestal = new THREE.Mesh(pedGeo, slabMat);
      pedestal.position.set(0, -1.58, 0);
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      sideGroup.add(pedestal);

      for (let fi = 0; fi < 4; fi++) {
        const ang = (fi * Math.PI) * 0.5 + Math.PI * 0.25;
        const foot = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 0.14, 1.08)), slabMat);
        foot.position.set(Math.sin(ang) * 0.58, -1.53, Math.cos(ang) * 0.58);
        foot.rotation.y = ang;
        foot.castShadow = true;
        foot.receiveShadow = true;
        sideGroup.add(foot);
      }

      sideGroup.position.set(0, 0, 0.35);
      this.surfaceGroup.add(sideGroup);
      this.surfaceMeshes.side_table = sideGroup;
      this.surfaceMats.side_table = sideMat;
      return sideGroup;
    }

    if (id === "on_bed") {
      // 3. ON BED: widened 5.40x5.40 queen bed (x in [-2.70,+2.70], z in [-2.10,+3.30]),
      //    sculpted 36x36 Belgian linen duvet cloth top, contoured 24x12 woven throw at y=+0.024,
      //    planar-UV sculpted plush flax linen pillows (w=1.86), nightstands outward at x=+-3.62!
      const bedGroup = new THREE.Group();
      const duvetAlb = this._getCachedPbrView("bed_duvetAlb", tb.duvetAlb, 2.2, 2.2, 0, 0, true, false);
      const duvetNrm = this._getCachedPbrView("bed_duvetNrm", tb.duvetNrm, 2.2, 2.2, 0, 0, false, false);
      const duvetRgh = this._getCachedPbrView("bed_duvetRgh", tb.duvetRgh, 2.2, 2.2, 0, 0, false, false);
      const pillowAlb = this._getCachedPbrView("bed_pillowAlb", tb.pillowAlb, 1.6, 1.2, 0, 0, true, false);
      const pillowNrm = this._getCachedPbrView("bed_pillowNrm", tb.pillowNrm, 1.6, 1.2, 0, 0, false, false);
      const pillowRgh = this._getCachedPbrView("bed_pillowRgh", tb.pillowRgh, 1.6, 1.2, 0, 0, false, false);
      const fallbackDuvet = (!duvetAlb) ? this._getProceduralFabricTexSet("quilted_duvet", "#e6dfd3") : null;
      const knitTex = this._getProceduralFabricTexSet("knit_throw", "#8a6852");

      const bedMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xf4efe8,
        map: duvetAlb || (fallbackDuvet && fallbackDuvet.map) || null,
        normalMap: duvetNrm || (fallbackDuvet && fallbackDuvet.normalMap) || null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: duvetRgh || (fallbackDuvet && fallbackDuvet.roughnessMap) || null,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.35,
      }));
      const mattressSkirtMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xe6dfd4,
        map: pillowAlb || null,
        normalMap: pillowNrm || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: pillowRgh || null,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.28,
      }));
      const pillowMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xf6f1e8,
        map: pillowAlb || null,
        normalMap: pillowNrm || null,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: pillowRgh || null,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.28,
      }));
      const accentPillowMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xdccfc0,
        map: pillowAlb || null,
        normalMap: pillowNrm || null,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: pillowRgh || null,
        roughness: 0.95,
        metalness: 0.0,
        envMapIntensity: 0.28,
      }));
      const pipingMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xc8bba8,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.25,
      }));
      const knitThrowMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: knitTex.map,
        normalMap: knitTex.normalMap,
        normalScale: new THREE.Vector2(0.88, 0.88),
        roughnessMap: knitTex.roughnessMap,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.25,
        side: THREE.DoubleSide,
      }));
      const intDef = this.getInteriorDef();
      const headboardWoodMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.settings.wood_color || intDef.wood || "#5c3622"),
        map: deskAlb || null,
        normalMap: deskNrm || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.58,
        metalness: 0.04,
      }));
      const headboardUphMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0x8a7969,
        map: pillowAlb || null,
        normalMap: pillowNrm || null,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: pillowRgh || null,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.30,
      }));
      this._headboardWoodMat = headboardWoodMat;

      // Solid inner mattress carcass strictly below sculpted duvet top (top y = -0.065, zero Z-fighting)
      const mattressBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(5.32, 0.78, 5.32)), mattressSkirtMat);
      mattressBase.position.set(0.0, -0.455, 0.60);
      mattressBase.receiveShadow = true;
      mattressBase.castShadow = true;
      bedGroup.add(mattressBase);

      // Sculpted 36x36 Belgian linen duvet cloth top with organic folds & draped edges
      bedGroup.add(this._buildSculptedBedDuvetMesh(bedMat));

      // Contoured 24x12 woven wool throw cleanly ABOVE the duvet (y = +0.024 crest)
      bedGroup.add(this._buildContouredBedThrowMesh(knitThrowMat));

      // Widened carved wooden headboard at z = -2.18 for the 5.40 queen bed
      const hbFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(5.64, 1.38, 0.16)), headboardWoodMat);
      hbFrame.position.set(0.0, 0.28, -2.18);
      hbFrame.castShadow = true;
      hbFrame.receiveShadow = true;
      bedGroup.add(hbFrame);

      const hbCrest = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(5.80, 0.11, 0.22)), headboardWoodMat);
      hbCrest.position.set(0.0, 0.99, -2.18);
      hbCrest.castShadow = true;
      bedGroup.add(hbCrest);

      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.078, 0.088, 2.70, 14)), headboardWoodMat);
        post.position.set(sx * 2.83, -0.24, -2.18);
        post.castShadow = true;
        bedGroup.add(post);
        const finial = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.098, 14, 12)), headboardWoodMat);
        finial.position.set(sx * 2.83, 1.16, -2.18);
        bedGroup.add(finial);
      }

      const hbPanel = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(5.18, 0.96, 0.06)), headboardUphMat);
      hbPanel.position.set(0.0, 0.30, -2.08);
      hbPanel.receiveShadow = true;
      bedGroup.add(hbPanel);

      // Planar-UV sculpted soft plush pillows proportioned cleanly for the 5.40 queen bed (width ~ 1.86)
      bedGroup.add(this._buildSculptedPlushPillow(-1.32, 0.28, -1.72, 0.44, 0.05, 1.86, 0.34, 0.88, pillowMat, pipingMat));
      bedGroup.add(this._buildSculptedPlushPillow( 1.18, 0.28, -1.74, 0.42, -0.05, 1.86, 0.34, 0.88, pillowMat, pipingMat));
      bedGroup.add(this._buildSculptedPlushPillow(-1.05, 0.16, -1.36, 0.18, 0.10, 1.32, 0.26, 0.66, accentPillowMat, pipingMat));

      const bedFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(5.48, 0.76, 5.44)), slabMat);
      bedFrame.position.set(0.0, -1.22, 0.60);
      bedFrame.receiveShadow = true;
      bedGroup.add(bedFrame);

      // Matching 3D wooden bedside nightstands cleanly outward at cx = +-3.62 ([-4.40..-2.84] & [+2.84..+4.40], top Y = 0.220)
      const nsWalnutMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xdcc0a0),
        map: deskAlb || null,
        normalMap: deskNrm || null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: deskRgh || null,
        roughness: 0.72,
        metalness: 0.03,
      }));
      const nsBrassMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xcfa452,
        roughness: 0.28,
        metalness: 0.90,
      }));
      this._nsWalnutMat = nsWalnutMat;

      const buildNightstand = (sideSign) => {
        const ng = new THREE.Group();
        const cx = sideSign * 3.62;
        const cz = -0.25;
        ng.name = sideSign < 0 ? "nightstandL" : "nightstandR";

        const topSlab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.56, 0.08, 3.20)), nsWalnutMat);
        topSlab.position.set(cx, 0.180, cz);
        topSlab.castShadow = true;
        topSlab.receiveShadow = true;
        ng.add(topSlab);

        const topMolding = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.48, 0.035, 3.12)), nsTrimMat);
        topMolding.position.set(cx, 0.125, cz);
        topMolding.castShadow = true;
        topMolding.receiveShadow = true;
        ng.add(topMolding);

        const body = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.40, 1.09, 3.00)), nsTrimMat);
        body.position.set(cx, -0.405, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        ng.add(body);

        const drawerZ = cz + 1.50;
        for (const dy of [-0.14, -0.64]) {
          const face = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.18, 0.42, 0.045)), nsWalnutMat);
          face.position.set(cx, dy, drawerZ + 0.015);
          face.castShadow = true;
          face.receiveShadow = true;
          ng.add(face);

          const rosette = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.042, 0.048, 0.016, 16)), nsBrassMat);
          rosette.rotation.x = Math.PI / 2;
          rosette.position.set(cx, dy, drawerZ + 0.048);
          ng.add(rosette);

          const knob = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.038, 16, 12)), nsBrassMat);
          knob.scale.set(1.0, 1.0, 0.78);
          knob.position.set(cx, dy, drawerZ + 0.074);
          knob.castShadow = true;
          ng.add(knob);
        }

        for (const lx of [-0.58, 0.58]) {
          for (const lz of [-1.34, 1.34]) {
            const leg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.056, 0.034, 0.65, 12)), nsTrimMat);
            leg.position.set(cx + lx, -1.275, cz + lz);
            leg.castShadow = true;
            leg.receiveShadow = true;
            ng.add(leg);
          }
        }
        return ng;
      };
      bedGroup.add(buildNightstand(-1));
      bedGroup.add(buildNightstand(1));

      this.surfaceGroup.add(bedGroup);
      this.surfaceMeshes.on_bed = bedGroup;
      this.surfaceMats.on_bed = bedMat;
      return bedGroup;
    }

    // 4. IN HANDS: clean herringbone wool lap blanket + flanking dark-walnut end tables
    //    (handTableL hides automatically for window_seat + in_hands; entire in_hands hides for bed + in_hands!)
    const lapGroup = new THREE.Group();
    const lapTex = this._getProceduralFabricTexSet("herringbone_wool", "#887966", "#5e4e3e");
    const lapMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: lapTex.map,
      normalMap: lapTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: lapTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.30,
    }));
    const lapBox = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.12, 0.52, 4.50)), lapMat);
    lapBox.position.set(0.0, -0.68, 0.55);
    lapBox.receiveShadow = true;
    lapBox.castShadow = true;
    lapGroup.add(lapBox);

    for (const sx of [-1, 1]) {
      const hem = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 4.46, 12)), lapMat);
      hem.rotation.x = Math.PI / 2;
      hem.position.set(sx * 2.04, -0.46, 0.55);
      hem.receiveShadow = true;
      lapGroup.add(hem);
    }

    const htMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xba9978,
      map: deskAlb || null,
      normalMap: deskNrm || null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: deskRgh || null,
      roughness: 0.74,
      metalness: 0.03,
    }));
    const legPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.032, 0.0),
      new THREE.Vector2(0.028, 0.08),
      new THREE.Vector2(0.044, 0.24),
      new THREE.Vector2(0.036, 0.62),
      new THREE.Vector2(0.056, 0.94),
      new THREE.Vector2(0.046, 1.12),
      new THREE.Vector2(0.060, 1.28),
      new THREE.Vector2(0.058, 1.46),
      new THREE.Vector2(0.0, 1.46),
    ];
    const turnedLegGeo = this._trackGeo(new THREE.LatheGeometry(legPts, 14));
    const buildHandTable = (sideSign) => {
      const tg = new THREE.Group();
      const cx = sideSign * 3.20;
      const cz = 0.05; // z in [-1.25..+1.35] cleanly clear of enlarged pet ottoman at z = -2.52!
      tg.name = sideSign < 0 ? "handTableL" : "handTableR";

      const topSlab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.56, 0.07, 2.60)), htMat);
      topSlab.position.set(cx, -0.035, cz);
      topSlab.castShadow = true;
      topSlab.receiveShadow = true;
      tg.add(topSlab);

      const apron = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.40, 0.14, 2.40)), nsTrimMat);
      apron.position.set(cx, -0.14, cz);
      apron.castShadow = true;
      apron.receiveShadow = true;
      tg.add(apron);

      for (const lx of [-0.58, 0.58]) {
        for (const lz of [-1.06, 1.06]) {
          const leg = new THREE.Mesh(turnedLegGeo, nsTrimMat);
          leg.position.set(cx + lx, -1.60, cz + lz);
          leg.castShadow = true;
          leg.receiveShadow = true;
          tg.add(leg);
        }
      }
      return tg;
    };
    const handTableL = buildHandTable(-1);
    const handTableR = buildHandTable(1);
    lapGroup.add(handTableL);
    lapGroup.add(handTableR);
    lapGroup.userData.handTableL = handTableL;
    lapGroup.userData.handTableR = handTableR;

    this.surfaceGroup.add(lapGroup);
    this.surfaceMeshes.in_hands = lapGroup;
    this.surfaceMats.in_hands = lapMat;
    return lapGroup;
  }

  _buildSurfaces() {
    this._initSurfaceGroup();
    const activeSurfId = this.getSurfDef().id;
    const activeSeatId = this.getSeatDef().id;
    this._ensureSurfaceBuilt((activeSurfId === "in_hands" && activeSeatId === "bed") ? "on_bed" : activeSurfId);
  }

  _getSurfaceLayout(surfaceId) {
    const id = surfaceId || this.getSurfDef().id;
    const seatId = this.getSeatDef().id;
    const isBedInHands = (id === "in_hands" && seatId === "bed");
    const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const isParrot = petOn && this.settings.pet_species === "parrot";
    const placement = this._getPetSurfacePlacement(id);
    const activePlants = Array.isArray(this.settings.plants) ? this.settings.plants : [];

    let zones;
    let bookBox;
    let slotBank;
    if (id === "side_table") {
      if (seatId === "sofa") {
        zones = [{ id: "sofa_coffee_table", kind: "rect", minX: -2.32, maxX: 2.32, minZ: -2.02, maxZ: 2.14, surfaceY: 0.0 }];
        bookBox = { minX: -1.44, maxX: 1.44, minZ: BOOK_Z - 0.98, maxZ: BOOK_Z + 0.98, surfaceY: 0.0, plantClearX: 0.56, lampClearZ: 0.34 };
      } else if (seatId === "hearth_rug") {
        zones = [{ id: "side_table", kind: "circle", cx: 0.0, cz: 0.28, radius: 2.18, maxCenterR: 1.94, surfaceY: 0.0 }];
        bookBox = { minX: -1.36, maxX: 1.36, minZ: BOOK_Z - 0.94, maxZ: BOOK_Z + 0.94, surfaceY: 0.0, plantClearX: 0.56, lampClearZ: 0.34 };
      } else if (seatId === "window_seat") {
        zones = [{ id: "side_table", kind: "circle", cx: 0.40, cz: 0.35, radius: 2.44, maxCenterR: 2.14, surfaceY: 0.0 }];
        bookBox = { minX: 0.40 - 1.44, maxX: 0.40 + 1.44, minZ: BOOK_Z - 0.98, maxZ: BOOK_Z + 0.98, surfaceY: 0.0, plantClearX: 0.56, lampClearZ: 0.34 };
      } else {
        zones = [{ id: "side_table", kind: "circle", cx: 0.0, cz: 0.35, radius: 2.44, maxCenterR: 2.14, surfaceY: 0.0 }];
        bookBox = { minX: -1.44, maxX: 1.44, minZ: BOOK_Z - 0.98, maxZ: BOOK_Z + 0.98, surfaceY: 0.0, plantClearX: 0.56, lampClearZ: 0.34 };
      }
      slotBank = MULTI_PLANT_SLOTS.side_table;
    } else if (id === "on_bed" || isBedInHands) {
      zones = [
        { id: "nightstandL", kind: "rect", minX: -4.36, maxX: -2.88, minZ: -1.80, maxZ: 1.30, surfaceY: 0.22 },
        { id: "nightstandR", kind: "rect", minX: 2.88, maxX: 4.36, minZ: -1.80, maxZ: 1.30, surfaceY: 0.22 },
      ];
      bookBox = isBedInHands ? null : { minX: -1.26, maxX: 1.26, minZ: BOOK_Z - 0.86, maxZ: BOOK_Z + 0.86, surfaceY: 0.0 };
      slotBank = MULTI_PLANT_SLOTS.flank;
    } else if (id === "in_hands") {
      zones = seatId === "window_seat"
        ? [{ id: "handTableR", kind: "rect", minX: 2.46, maxX: 3.94, minZ: -1.20, maxZ: 1.30, surfaceY: 0.0 }]
        : [
            { id: "handTableL", kind: "rect", minX: -3.94, maxX: -2.46, minZ: -1.20, maxZ: 1.30, surfaceY: 0.0 },
            { id: "handTableR", kind: "rect", minX: 2.46, maxX: 3.94, minZ: -1.20, maxZ: 1.30, surfaceY: 0.0 },
          ];
      bookBox = null;
      slotBank = MULTI_PLANT_SLOTS.flank;
    } else {
      zones = [{ id: "desk", kind: "rect", minX: -4.22, maxX: 4.22, minZ: -1.70, maxZ: 2.45, surfaceY: 0.0 }];
      bookBox = { minX: -1.72, maxX: 1.72, minZ: BOOK_Z - 1.18, maxZ: BOOK_Z + 1.18, surfaceY: 0.0 };
      slotBank = MULTI_PLANT_SLOTS.desk;
    }

    // Register parrot perch AND every active plant slot in layout.obstacles with >= 0.22 world clearance
    const obstacles = [];
    if (isParrot) {
      obstacles.push({
        id: "parrot_perch",
        x: placement.perchX,
        z: placement.perchZ,
        r: 0.34,
        clearance: 0.22,
        surfaceY: placement.perchY,
      });
    }
    activePlants.forEach((spId, idx) => {
      const key = `plant_${spId}`;
      const node = this.propNodes && this.propNodes.get(key);
      const slot = slotBank[idx % slotBank.length];
      const px = (node && node.phys && Number.isFinite(node.phys.x)) ? node.phys.x : slot[0];
      const pz = (node && node.phys && Number.isFinite(node.phys.z)) ? node.phys.z : slot[1];
      const zn = findSupportZone(px, pz, zones);
      const sy = (zn && Number.isFinite(zn.surfaceY)) ? zn.surfaceY : 0.0;
      obstacles.push({
        id: key,
        ownerId: key,
        x: px,
        z: pz,
        r: 0.34,
        clearance: 0.22,
        surfaceY: sy,
      });
    });

    return { zones, bookBox, obstacles };
  }

  _getPetOttomanCoords(surfaceId, seatId) {
    const id = surfaceId || this.getSurfDef().id;
    const seat = seatId || this.getSeatDef().id;
    if (id === "side_table") {
      if (seat === "hearth_rug") {
        return { x: 2.68, z: -2.62, r: PET_OTTOMAN_POS.r, topY: PET_OTTOMAN_POS.topY };
      }
      if (seat === "window_seat") {
        return { x: 2.66, z: -2.55, r: PET_OTTOMAN_POS.r, topY: PET_OTTOMAN_POS.topY };
      }
      return { x: 2.66, z: -2.35, r: PET_OTTOMAN_POS.r, topY: PET_OTTOMAN_POS.topY };
    }
    // desk and non-bed in_hands: cleanly inside camera right third, clear of desk back edge (-1.87) & floorLamp (-3.90)
    return { x: 2.95, z: -2.35, r: PET_OTTOMAN_POS.r, topY: PET_OTTOMAN_POS.topY };
  }

  _computeSolidBox3(root) {
    if (!root) return null;
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    let hasSolid = false;
    const tmpBox = new THREE.Box3();
    root.traverse((o) => {
      if (!o || !o.isMesh || !o.visible) return;
      if (o.isLight || (o.userData && (o.userData.isFX || o.userData.isContactAO || o.userData.ignoreFlightBox))) return;
      // Skip hidden ancestors
      let cur = o;
      while (cur) {
        if (!cur.visible) return;
        cur = cur.parent;
      }
      if (!o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (!o.geometry.boundingBox) return;
      tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      if (!Number.isFinite(tmpBox.min.x) || !Number.isFinite(tmpBox.max.x)) return;
      if (!hasSolid) {
        box.copy(tmpBox);
        hasSolid = true;
      } else {
        box.union(tmpBox);
      }
    });
    return hasSolid ? box : null;
  }

  _buildLiveDesk3DPerches(id, seatId, standH, perchX, perchY, perchZ) {
    const isBedInHands = (id === "in_hands" && seatId === "bed");
    const isBedSurf = (id === "on_bed" || isBedInHands);
    const primaryId = isBedSurf ? "nightstand_stand" : (id === "in_hands" ? "hand_table_r" : (id === "side_table" ? "table_perch" : "desk_perch"));
    const baseSurfaceY = Number.isFinite(perchY) ? perchY : 0.0;
    const minTailBarY = baseSurfaceY + 0.46;
    const perches = [
      {
        id: primaryId,
        x: perchX,
        barY: Math.max(minTailBarY, baseSurfaceY + standH),
        z: perchZ + 0.036,
        hopHalfW: 0.14,
        obstacleId: "parrot_perch",
      },
    ];

    // Live Banker's Lamp Top Crest perch (ONLY when lamp is visible and not actively dragged)
    const lampNode = this.propNodes && this.propNodes.get("lamp");
    const draggingLamp = Boolean(this.propDrag && this.propDrag.id === "lamp");
    if (lampNode && lampNode.grp && lampNode.grp.visible && !draggingLamp) {
      const lampBox = this._computeSolidBox3(lampNode.grp);
      if (lampBox) {
        const lx = lampNode.phys && Number.isFinite(lampNode.phys.x) ? lampNode.phys.x : lampNode.grp.position.x;
        const ly = lampNode.phys && Number.isFinite(lampNode.phys.surfaceY) ? lampNode.phys.surfaceY : lampNode.grp.position.y;
        const lz = lampNode.phys && Number.isFinite(lampNode.phys.z) ? lampNode.phys.z : lampNode.grp.position.z;
        // Exact emerald shade top ridge center from buildLampProp shadeGrp (local 0.502, 1.055, 0.264)
        // Project slightly forward along the desk camera ray to lampBox.max.z + 0.02 so claws sit
        // visually dead-center on the curved green crest with zero Z-buffer clipping on the tail.
        const ax = lx + 0.502;
        const ay = ly + 1.055;
        const az = lz + 0.264;
        const pz = Math.max(az + 0.24, lampBox.max.z + 0.02);
        const rt = Math.max(0.0, Math.min(0.10, (pz - az) / Math.max(1.0, 4.75 - az)));
        const px = ax + rt * (0.0 - ax);
        const py = ay + rt * (2.95 - ay);
        const inSafeZone = (px >= -3.95 && px <= 3.95 && pz >= -2.15 && pz <= 1.25 && (py - ly) >= 0.50);
        if (inSafeZone) {
          const pMinX = px - 0.30; const pMaxX = px + 0.30;
          const pMinY = py - 0.42; const pMaxY = py + 0.72;
          const pMinZ = pz - 0.18; const pMaxZ = pz + 0.18;
          let blocked = false;
          this.propNodes.forEach((n, oid) => {
            if (blocked || oid === "lamp" || !n || !n.grp || !n.grp.visible) return;
            const b = this._computeSolidBox3(n.grp);
            if (!b) return;
            const hit = (pMaxX > b.min.x && pMinX < b.max.x)
              && (pMaxY > b.min.y && pMinY < b.max.y)
              && (pMaxZ > b.min.z && pMinZ < b.max.z);
            if (hit) blocked = true;
          });
          if (!blocked) {
            perches.push({
              id: "lamp_crest",
              x: px,
              barY: py,
              z: pz,
              hopHalfW: 0.04,
              obstacleId: "lamp",
            });
          }
        }
      }
    }

    // Carved wooden bed headboard crest perches (clear above pillows & front face of headboard)
    if (isBedSurf) {
      perches.push(
        { id: "headboard_left", x: -1.65, barY: 1.045, z: -2.01, hopHalfW: 0.14, obstacleId: "headboard" },
        { id: "headboard_right", x: 1.65, barY: 1.045, z: -2.01, hopHalfW: 0.14, obstacleId: "headboard" }
      );
    }

    return perches;
  }

  _collectDesk3DFlightObstacles(id, seatId, placement) {
    const isBedInHands = (id === "in_hands" && seatId === "bed");
    const isBedSurf = (id === "on_bed" || isBedInHands);
    const obstacles = [];
    const addBox = (obsId, box, pad = 0.0) => {
      if (!box) return;
      obstacles.push({
        id: obsId,
        minX: box.min.x - pad,
        maxX: box.max.x + pad,
        minY: box.min.y,
        maxY: box.max.y + pad * 0.5,
        minZ: box.min.z - pad,
        maxZ: box.max.z + pad,
      });
    };

    if (this.propNodes) {
      this.propNodes.forEach((node, pid) => {
        if (!node || !node.grp || !node.grp.visible) return;
        const b = this._computeSolidBox3(node.grp);
        if (b) addBox(pid, b, 0.02);
      });
    }
    if (this.deskPerch && this.deskPerch.visible) {
      addBox("parrot_perch", this._computeSolidBox3(this.deskPerch), 0.02);
    }
    if (this.bookRoot && this.bookRoot.visible) {
      const bb = this._computeSolidBox3(this.bookRoot);
      if (bb) addBox("open_book", bb, 0.04);
    }
    if (isBedSurf) {
      obstacles.push({
        id: "headboard",
        minX: -2.92,
        maxX: 2.92,
        minY: -0.2,
        maxY: 1.03,
        minZ: -2.30,
        maxZ: -2.04,
      });
    }

    let minZ = -2.55;
    if (isBedSurf) minZ = -2.02;
    else if (seatId === "chair" || seatId === "armchair") minZ = -3.15;
    else if (seatId === "hearth_rug") minZ = -2.88;

    const roomBox = {
      minX: -4.45,
      maxX: 4.65,
      minY: isBedSurf ? 0.52 : 0.50,
      maxY: 2.35,
      minZ,
      maxZ: 1.45,
    };
    return { obstacles, roomBox };
  }

  _getPetSurfacePlacement(surfaceId, speciesOverride) {
    const id = surfaceId || this.getSurfDef().id;
    const seatId = this.getSeatDef().id;
    const isBedInHands = (id === "in_hands" && seatId === "bed");
    const sp = speciesOverride || this.settings.pet_species || "cat";
    const standH = Number(this.deskPerch && this.deskPerch.userData && this.deskPerch.userData.perchBarY) || 0.78;
    const ott = this._getPetOttomanCoords(id, seatId);
    const ox = ott.x;
    const oz = ott.z;
    const ottY = ott.topY;
    const ottSpan = Math.max(0.75, ott.r - 0.06);
    const ottBounds = { minX: ox - ottSpan, maxX: ox + ottSpan, minZ: oz - ottSpan, maxZ: oz + ottSpan };

    if (id === "on_bed" || isBedInHands) {
      const perchX = 3.62;
      const perchY = 0.22;
      const perchZ = -1.35;
      return {
        petX: 1.68, petY: 0.0, petZ: -1.08, petSize: 1.15,
        surfaceContext: {
          surface: "on_bed",
          seatY: 0.0,
          sinkY: -0.028,
          pitchRad: -0.54,
          allowSurfaceWalk: true,
          avoidBox: isBedInHands ? null : { minX: -1.32, maxX: 1.32, minZ: BOOK_Z - 0.92, maxZ: BOOK_Z + 0.92 },
          bounds: { minX: -2.56, maxX: 2.56, minZ: -1.92, maxZ: 2.85 },
        },
        perchX, perchY, perchZ,
        perches: this._buildLiveDesk3DPerches(id, seatId, standH, perchX, perchY, perchZ),
      };
    }
    if (id === "in_hands") {
      const perchX = 3.50;
      const perchY = 0.0;
      const perchZ = -0.95;
      const perches = this._buildLiveDesk3DPerches(id, seatId, standH, perchX, perchY, perchZ);
      if (sp === "cat") {
        return {
          petX: 1.48, petY: -0.42, petZ: 0.96, petSize: 1.15,
          surfaceContext: {
            surface: "in_hands",
            seatY: -0.42,
            sinkY: -0.022,
            pitchRad: -0.50,
            bounds: { minX: -1.96, maxX: 1.96, minZ: -1.50, maxZ: 2.30 },
          },
          perchX, perchY, perchZ,
          perches,
        };
      }
      return {
        petX: ox, petY: ottY, petZ: oz, petSize: 1.38,
        surfaceContext: {
          surface: "in_hands",
          seatY: ottY,
          sinkY: -0.022,
          pitchRad: -0.50,
          bounds: ottBounds,
        },
        perchX, perchY, perchZ,
        perches,
      };
    }
    if (id === "side_table") {
      const tableOffX = seatId === "window_seat" ? 0.40 : 0.0;
      const perchX = seatId === "hearth_rug" ? 1.42 : (1.84 + tableOffX);
      const perchY = 0.0;
      const perchZ = seatId === "hearth_rug" ? -0.78 : -0.88;
      return {
        petX: ox, petY: ottY, petZ: oz, petSize: 1.38,
        surfaceContext: {
          surface: "side_table",
          seatY: ottY,
          sinkY: -0.022,
          pitchRad: -0.50,
          bounds: ottBounds,
        },
        perchX, perchY, perchZ,
        perches: this._buildLiveDesk3DPerches(id, seatId, standH, perchX, perchY, perchZ),
      };
    }
    return {
      petX: ox, petY: ottY, petZ: oz, petSize: 1.38,
      surfaceContext: {
        surface: "desk",
        seatY: ottY,
        sinkY: -0.022,
        pitchRad: -0.50,
        bounds: ottBounds,
      },
      perchX: PERCH_POS.x, perchY: 0.0, perchZ: PERCH_POS.z,
      perches: this._buildLiveDesk3DPerches(id, seatId, standH, PERCH_POS.x, 0.0, PERCH_POS.z),
    };
  }

  _syncPropVisibility() {
    if (!this.propNodes) return;
    const enabled = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
    if (this.props3d && typeof this.props3d.syncEnabledProps === "function") {
      this.props3d.syncEnabledProps(enabled);
    }
    const ps = this.settings.prop_states || {};
    this.propNodes.forEach((node, id) => {
      if (id === "plant" || id.startsWith("plant_")) return;
      const on = enabled.has(id);
      if (node.grp) node.grp.visible = on;
      if (node.light) {
        if (!on) {
          node.light.visible = false;
          node._litMix = 0;
        } else {
          let lit = true;
          if (id === "candle") lit = ps.candle_lit !== false;
          else if (id === "lampada") lit = ps.lampada_lit !== false;
          else if (id === "lamp") lit = this.settings.light_lamp !== false && ps.lamp_on !== false;
          if (lit) node.light.visible = true;
        }
      }
    });
    if (this.props3d) {
      const surfId = this.getSurfDef().id;
      syncMultiPlants(this.props3d, this.settings.plants || [], surfId, this.settings.prop_positions, this._getSurfaceLayout(surfId));
    }
    if (this.petRig && this.petRig.species === "parrot" && !this._inSyncPerchAnchor) {
      this._syncPerchAnchor();
    }
    this._markShadowsDirty(2);
  }

  _applySurfaceVisibility() {
    const id = this.getSurfDef().id;
    const seatId = this.getSeatDef().id;
    const isBedInHands = (id === "in_hands" && seatId === "bed");
    const effectiveMeshKey = isBedInHands ? "on_bed" : id;
    const useSofaCoffee = (id === "side_table" && seatId === "sofa");
    if (useSofaCoffee) {
      this._ensureSeatingWorldBuilt("sofa");
    } else {
      this._ensureSurfaceBuilt(effectiveMeshKey);
    }

    Object.keys(this.surfaceMeshes).forEach((k) => {
      if (this.surfaceMeshes[k]) {
        this.surfaceMeshes[k].visible = (k === effectiveMeshKey) && !(k === "side_table" && useSofaCoffee);
      }
    });

    // Dynamic side_table placement & radius scaling for hearth_rug (r=2.18 at 0,0.28) & window_seat (x=0.40)
    const sideMesh = this.surfaceMeshes.side_table;
    if (sideMesh && sideMesh.visible) {
      if (seatId === "hearth_rug") {
        const sc = 2.18 / 2.46;
        sideMesh.scale.set(sc, 1.0, sc);
        sideMesh.position.set(0.0, 0.0, 0.28);
      } else if (seatId === "window_seat") {
        sideMesh.scale.set(1.0, 1.0, 1.0);
        sideMesh.position.set(0.40, 0.0, 0.35);
      } else {
        sideMesh.scale.set(1.0, 1.0, 1.0);
        sideMesh.position.set(0.0, 0.0, 0.35);
      }
    }

    // Hide handTableL when window_seat + in_hands so zero bench-table clipping
    const inHandsMesh = this.surfaceMeshes.in_hands;
    if (inHandsMesh && inHandsMesh.userData && inHandsMesh.userData.handTableL) {
      inHandsMesh.userData.handTableL.visible = (seatId !== "window_seat");
    }

    // Show velvet pet ottoman on desk, side_table, and non-bed in_hands at exact in-frame world coords
    if (this.petOttomanMesh) {
      const ott = this._getPetOttomanCoords(id, seatId);
      this.petOttomanMesh.position.set(ott.x, 0, ott.z);
      this.petOttomanMesh.visible = (id !== "on_bed" && !isBedInHands);
    }

    if (this.sofaCoffeeTable) {
      this.sofaCoffeeTable.visible = useSofaCoffee;
    }
    this._syncSeatingFgArmsVisibility();
    if (this.wallGroup) {
      this.wallGroup.visible = true;
    }
    this._syncBookTransform();
    if (this.props3d) {
      this._syncPropVisibility();
      resetPropLayout(this.props3d.nodes, id, this.settings.prop_positions, this._getSurfaceLayout(id));
    }
    this._syncPerchAnchor();
    if (this.petRig && typeof this.petRig.clearParticles === "function") {
      this.petRig.clearParticles();
    }
    this._markShadowsDirty(2);
  }

  _syncSeatingFgArmsVisibility() {
    if (!this.seatingWorlds) return;
    const isDesk = this.getSurfDef().id === "desk";
    Object.keys(this.seatingWorlds).forEach((k) => {
      const w = this.seatingWorlds[k];
      if (w && w.userData && w.userData.fgArms) {
        w.userData.fgArms.visible = !isDesk;
      }
    });
  }

  _syncBookTransform() {
    if (!this.bookRoot) return;
    const sd = this.getSurfDef();
    const seatId = this.getSeatDef().id;
    const bookOffX = (sd.id === "side_table" && seatId === "window_seat") ? 0.40 : 0.0;
    this.bookRoot.scale.setScalar(sd.bookScale);
    if (sd.id !== "in_hands") {
      this.bookRoot.position.set(bookOffX, 0.0, BOOK_Z);
      this.bookRoot.rotation.set(0, 0, 0);
    } else {
      this.bookRoot.position.set(0, sd.liftY, BOOK_Z + 0.08);
      this.bookRoot.rotation.set(sd.tilt, 0, 0);
    }
  }

  _getWindowLookCamera() {
    const isBay = this.getSeatDef().id === "window_seat";
    return isBay
      ? { pos: WIN_CAM_POS_BAY, look: WIN_CAM_LOOK_BAY }
      : { pos: WIN_CAM_POS_LEFT, look: WIN_CAM_LOOK_LEFT };
  }

  _syncWindowRigPlacement() {
    if (!this.windowRig) return;
    const isBay = this.getSeatDef().id === "window_seat";
    if (isBay) {
      // Recessed scenic bay-window alcove pushed cleanly clear of side_table & handTable!
      this.windowRig.position.set(-3.55, -0.25, -2.95);
      this.windowRig.rotation.set(0, 0.45, 0);
    } else {
      // Off dead-center along the LEFT WALL so window NEVER slams in reader's face behind the open book
      this.windowRig.position.set(-5.60, 0.0, -1.15);
      this.windowRig.rotation.set(0, Math.PI * 0.5, 0);
    }
    if (this.leftWallSolidMask) {
      this.leftWallSolidMask.visible = isBay;
    }
    if (this.leftWallWithOpening) {
      this.leftWallWithOpening.visible = !isBay;
    }
    if (this.sunbeamGroup) {
      if (isBay) {
        this.sunbeamGroup.position.set(-2.72, -0.22, -2.08);
        this.sunbeamGroup.rotation.set(0, 0.45, 0);
      } else {
        this.sunbeamGroup.position.set(-4.55, 0.0, -1.15);
        this.sunbeamGroup.rotation.set(0, Math.PI * 0.5, 0);
      }
    }
  }

  _buildBackWallAndWindow() {
    if (this.wallGroup) this.scene.remove(this.wallGroup);
    this.wallGroup = new THREE.Group();
    this.wallGroup.name = "study_walls_and_side_window";
    this.scene.add(this.wallGroup);
    this.sunbeamMats = [];

    const tb = this.texBank || {};
    const intDef = this.getInteriorDef();
    const rk = intDef.roomKey || "walnut";
    const category = this._getWallThemeCategory(intDef);
    const isGothic = rk === "gothic";
    const isScandi = rk === "scandi";
    const isVictorian = rk === "victorian";
    const isZen = intDef.id === "japanese_zen";

    const wallHex = this.settings.wall_color || intDef.wall;
    const woodHex = this.settings.wood_color || intDef.wood;
    this._lastBuiltInteriorKey = `${intDef.id}:${this.settings.wall_color || ""}:${this.settings.wood_color || ""}`;
    const wallTex = this._getRoomWallTextureSet(category, wallHex, woodHex);
    const trimAlb = this._getCachedPbrView("trim_wAlb", tb.wAlb, 2.2, 1.4, 0, 0, true, false);
    const trimNrm = this._getCachedPbrView("trim_wNrm", tb.wNrm, 2.2, 1.4, 0, 0, false, false);

    if (this.floorMat) {
      const fTex = this._getRoomFloorTextureSet(category);
      this.floorMat.map = fTex.map;
      this.floorMat.normalMap = fTex.normalMap;
      this.floorMat.roughnessMap = fTex.roughnessMap;
      this.floorMat.needsUpdate = true;
    }

    this.wallMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex.map,
      normalMap: wallTex.normalMap,
      normalScale: new THREE.Vector2(isGothic ? 1.15 : 0.72, isGothic ? 1.15 : 0.72),
      roughnessMap: wallTex.roughnessMap,
      roughness: isGothic ? 0.90 : (isScandi ? 0.84 : 0.78),
      metalness: 0.02,
    }));

    this.woodTrimMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(woodHex),
      map: isGothic ? wallTex.map : (trimAlb || null),
      normalMap: isGothic ? wallTex.normalMap : (trimNrm || null),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: isGothic ? 0.86 : 0.60,
      metalness: 0.05,
    }));

    const darkMuntinMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(isScandi ? woodHex : (isGothic ? "#2c2e33" : "#1f1611")),
      roughness: isGothic ? 0.82 : 0.56,
      metalness: isVictorian ? 0.22 : 0.08,
    }));

    // SOLID BACK WALL at z = -3.80 (NO glaring window slammed dead-center behind the open book!)
    const wallFrontZ = -3.80;
    const backWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(15.2, 11.0, 0.22)), this.wallMat);
    backWall.position.set(0, 3.90, wallFrontZ - 0.11);
    backWall.receiveShadow = true;
    this.wallGroup.add(backWall);

    // Back-wall carved baseboards, chair rail, wainscoting panels & crown molding (strictly proud >= 0.035 -> ZERO Z-fighting!)
    const backBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(15.0, 0.24, 0.08)), darkMuntinMat);
    backBase.position.set(0, -1.48, wallFrontZ + 0.04);
    backBase.receiveShadow = true;
    this.wallGroup.add(backBase);

    const backChair = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(15.0, 0.12, 0.09)), this.woodTrimMat);
    backChair.position.set(0, 0.18, wallFrontZ + 0.045);
    backChair.receiveShadow = true;
    this.wallGroup.add(backChair);

    const backCrown = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(15.0, 0.22, 0.14)), this.woodTrimMat);
    backCrown.position.set(0, 6.45, wallFrontZ + 0.07);
    this.wallGroup.add(backCrown);

    for (let px = -6.0; px <= 6.0; px += 1.50) {
      const panel = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.18, 1.38, 0.036)), this.woodTrimMat);
      panel.position.set(px, -0.62, wallFrontZ + 0.028);
      panel.receiveShadow = true;
      this.wallGroup.add(panel);
      // Crisp recessed 3D bevel trim molding rails around each wainscoting panel (zero coplanar overlap)
      const railTop = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.04, 0.055, 0.024)), darkMuntinMat);
      railTop.position.set(px, -0.04, wallFrontZ + 0.054);
      this.wallGroup.add(railTop);
      const railBot = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.04, 0.055, 0.024)), darkMuntinMat);
      railBot.position.set(px, -1.20, wallFrontZ + 0.054);
      this.wallGroup.add(railBot);
      for (const sx of [-1, 1]) {
        const stile = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.055, 1.11, 0.024)), darkMuntinMat);
        stile.position.set(px + sx * 0.492, -0.62, wallFrontZ + 0.054);
        this.wallGroup.add(stile);
      }
    }

    // RIGHT WALL at x = +6.40 (solid architectural wainscot wall)
    const rightWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 11.0, 14.0)), this.wallMat);
    rightWall.position.set(6.51, 3.90, 1.60);
    rightWall.receiveShadow = true;
    this.wallGroup.add(rightWall);

    const rBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, 0.24, 14.0)), darkMuntinMat);
    rBase.position.set(6.36, -1.48, 1.60);
    this.wallGroup.add(rBase);

    const rChair = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.09, 0.12, 14.0)), this.woodTrimMat);
    rChair.position.set(6.36, 0.18, 1.60);
    this.wallGroup.add(rChair);

    // LEFT WALL at x = -5.60: built with real architectural opening for the tall side window (z in [-3.15, +0.85], y in [0.24, 3.34])
    const wWidth = 4.00;
    const wHeight = 3.10;
    const wBot = 0.24;
    const wTop = wBot + wHeight; // 3.34
    const wCy = (wBot + wTop) * 0.5; // 1.79
    const wCenterZ = -1.15;

    this.leftWallWithOpening = new THREE.Group();
    const lwBack = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 11.0, 3.0)), this.wallMat);
    lwBack.position.set(-5.71, 3.90, -4.65);
    lwBack.receiveShadow = true;
    this.leftWallWithOpening.add(lwBack);

    const lwFront = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 11.0, 8.0)), this.wallMat);
    lwFront.position.set(-5.71, 3.90, 4.85);
    lwFront.receiveShadow = true;
    this.leftWallWithOpening.add(lwFront);

    const lwDado = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 1.84, wWidth)), this.wallMat);
    lwDado.position.set(-5.71, -0.68, wCenterZ);
    lwDado.receiveShadow = true;
    this.leftWallWithOpening.add(lwDado);

    const lwHeader = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 6.10, wWidth)), this.wallMat);
    lwHeader.position.set(-5.71, wTop + 3.05, wCenterZ);
    lwHeader.receiveShadow = true;
    this.leftWallWithOpening.add(lwHeader);
    this.wallGroup.add(this.leftWallWithOpening);

    // Solid left wall segment used only when window_seat shifts the scenic window into the front-left bay alcove
    this.leftWallSolidMask = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 11.0, 14.0)), this.wallMat);
    this.leftWallSolidMask.position.set(-5.71, 3.90, 1.60);
    this.leftWallSolidMask.visible = false;
    this.wallGroup.add(this.leftWallSolidMask);

    // Ceiling
    const ceiling = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(16.0, 14.0)), this.wallMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 6.60, 1.60);
    this.wallGroup.add(ceiling);

    // Self-contained Reusable Architectural Window Unit (local +Z faces into room, local -Z faces outdoors!)
    // Strict >= 0.055 depth separation between muntins (z=0), glass (z=-0.055), particles (z=-0.24..-0.48),
    // lightning bolt (z=-0.54), and locked interior vista backdrop (z=-0.72) -> ZERO Z-fighting!
    this.windowRig = new THREE.Group();
    this.windowRig.name = "architectural_scenic_window";
    this.wallGroup.add(this.windowRig);

    const jambDepth = 0.28;
    const leftJamb = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.14, wHeight + 0.14, jambDepth)), darkMuntinMat);
    leftJamb.position.set(-wWidth * 0.5 - 0.05, wCy, -0.04);
    this.windowRig.add(leftJamb);

    const rightJamb = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.14, wHeight + 0.14, jambDepth)), darkMuntinMat);
    rightJamb.position.set(wWidth * 0.5 + 0.05, wCy, -0.04);
    this.windowRig.add(rightJamb);

    const topJamb = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(wWidth + 0.26, 0.14, jambDepth)), darkMuntinMat);
    topJamb.position.set(0, wTop + 0.05, -0.04);
    this.windowRig.add(topJamb);

    const sill = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(wWidth + 0.44, 0.09, 0.36)), this.woodTrimMat);
    sill.position.set(0, wBot - 0.03, 0.02);
    sill.castShadow = true;
    sill.receiveShadow = true;
    this.windowRig.add(sill);

    const sillLip = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(wWidth + 0.48, 0.08, 0.08)), darkMuntinMat);
    sillLip.position.set(0, wBot - 0.03, 0.18);
    this.windowRig.add(sillLip);

    // Interior-authentic muntins at local z = 0.0
    const addBar = (bw, bh, bd, x, y, z) => {
      const bar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(bw, bh, bd)), darkMuntinMat);
      bar.position.set(x, y, z);
      bar.receiveShadow = true;
      this.windowRig.add(bar);
    };
    addBar(0.11, wHeight, 0.075, -wWidth * 0.5 + 0.055, wCy, 0.0);
    addBar(0.11, wHeight, 0.075,  wWidth * 0.5 - 0.055, wCy, 0.0);
    addBar(wWidth, 0.11, 0.075, 0, wBot + 0.055, 0.0);
    addBar(wWidth, 0.11, 0.075, 0, wTop - 0.055, 0.0);
    addBar(0.08, wHeight, 0.07, -wWidth * 0.165, wCy, 0.0);
    addBar(0.08, wHeight, 0.07,  wWidth * 0.165, wCy, 0.0);
    addBar(wWidth, 0.068, 0.065, 0, wBot + wHeight * 0.34, 0.0);
    addBar(wWidth, 0.068, 0.065, 0, wBot + wHeight * 0.68, 0.0);

    if (isGothic) {
      const stoneArchMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: wallTex.map,
        normalMap: wallTex.normalMap,
        roughness: 0.90,
      }));
      for (let i = 0; i < 3; i++) {
        const ax = -wWidth * 0.5 + (i + 0.5) * (wWidth / 3);
        const archRing = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(wWidth / 6, 0.058, 8, 20, Math.PI)), stoneArchMat);
        archRing.position.set(ax, wTop - 0.52, 0.03);
        this.windowRig.add(archRing);
      }
    } else if (isZen) {
      for (let sy = wBot + 0.44; sy < wTop - 0.2; sy += 0.44) {
        addBar(wWidth, 0.026, 0.026, 0, sy, 0.01);
      }
    } else if (isVictorian) {
      const brassMat = this._trackMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(intDef.brass), roughness: 0.30, metalness: 0.80 }));
      const cornice = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(wWidth + 0.55, 0.09, 0.16)), brassMat);
      cornice.position.set(0, wTop + 0.16, 0.12);
      this.windowRig.add(cornice);
    }

    // Draped curtains + brass rod flanking the window
    const curtCol = isScandi ? "#cfc8bc" : (isGothic ? "#2c242b" : (isVictorian ? "#4c1c24" : "#3a2921"));
    const curtTex = this._getCurtainTextureSet(curtCol);
    const curtMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: curtTex.map,
      normalMap: curtTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }));
    const rodBrassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(intDef.brass || "#c19448"),
      roughness: 0.28,
      metalness: 0.88,
    }));
    const rod = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.026, 0.026, wWidth + 1.35, 14)), rodBrassMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, wTop + 0.22, 0.18);
    this.windowRig.add(rod);
    for (const fx of [-wWidth * 0.5 - 0.68, wWidth * 0.5 + 0.68]) {
      const finial = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.054, 14, 12)), rodBrassMat);
      finial.position.set(fx, wTop + 0.22, 0.18);
      this.windowRig.add(finial);
    }
    const buildPleatedCurtain = (cx) => {
      const cg = this._trackGeo(new THREE.PlaneGeometry(0.82, wHeight + 1.15, 16, 8));
      const pos = cg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const ny = (py + (wHeight + 1.15) * 0.5) / (wHeight + 1.15);
        const pinch = 0.72 + 0.28 * Math.sin(ny * Math.PI);
        pos.setZ(i, Math.sin(px * 16.0) * 0.068 * pinch);
        pos.setX(i, px * (0.85 + 0.15 * (1.0 - ny)));
      }
      pos.needsUpdate = true;
      cg.computeVertexNormals();
      const mesh = new THREE.Mesh(cg, curtMat);
      mesh.position.set(cx, wCy - 0.28, 0.20);
      return mesh;
    };
    this.windowRig.add(buildPleatedCurtain(-wWidth * 0.5 - 0.22));
    this.windowRig.add(buildPleatedCurtain(wWidth * 0.5 + 0.22));

    // Locked 12-interior outdoor vista backdrop strictly behind glass & particles at local z = -0.72
    this.outdoorMat = this._trackMat(new THREE.ShaderMaterial({
      vertexShader: BASIC_VERT,
      fragmentShader: OUTDOOR_WIN_FRAG,
      uniforms: {
        uMap: { value: this.curOutdoorTex || this.whiteTex },
        uHasMap: { value: this.curOutdoorTex ? 1.0 : 0.0 },
        uTime: { value: 0 },
        uMode: { value: 0 },
        uIntensity: { value: Number(this.settings.weather_intensity ?? 0.65) },
        uLightning: { value: 0 },
        uParallax: { value: new THREE.Vector2(0, 0) },
      },
    }));
    this.outdoorMesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(8.4, 6.2)), this.outdoorMat);
    this.outdoorMesh.position.set(0, wCy, -0.72);
    this.windowRig.add(this.outdoorMesh);

    // Storm branching lightning bolt at local z = -0.56 (strictly outside glass)
    this.lightningMat = this._trackMat(new THREE.ShaderMaterial({
      vertexShader: BASIC_VERT,
      fragmentShader: BOOK_LIGHTNING_FRAG,
      uniforms: { uFlash: { value: 0 }, uSeed: { value: 1.0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.lightningMesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(wWidth * 1.1, wHeight * 1.1)), this.lightningMat);
    this.lightningMesh.position.set(0, wCy, -0.56);
    this.lightningMesh.renderOrder = 1;
    this.lightningMesh.userData.ignoreRaycast = true;
    this.lightningMesh.userData.isFX = true;
    this.windowRig.add(this.lightningMesh);

    // Recessed window glass droplet/frost/hail overlay at local z = -0.058 (>= 0.055 separation!)
    this.outdoorGlassMat = this._trackMat(new THREE.ShaderMaterial({
      vertexShader: BASIC_VERT,
      fragmentShader: BOOK_GLASS_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uMode: { value: 0 },
        uIntensity: { value: Number(this.settings.weather_intensity ?? 0.65) },
        uLightning: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    }));
    this.outdoorGlassMesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(wWidth, wHeight)), this.outdoorGlassMat);
    this.outdoorGlassMesh.position.set(0, wCy, -0.058);
    this.outdoorGlassMesh.renderOrder = 2;
    this.outdoorGlassMesh.userData.ignoreRaycast = true;
    this.outdoorGlassMesh.userData.isFX = true;
    this.windowRig.add(this.outdoorGlassMesh);

    // Direct-mouse window hitbox at local z = +0.06
    const winHitMat = this._trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }));
    this.windowHitPlane = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(wWidth, wHeight)), winHitMat);
    this.windowHitPlane.position.set(0, wCy, 0.06);
    this.windowHitPlane.userData.isWindowHit = true;
    this.windowHitPlane.userData.ignoreRaycast = true;
    this.windowHitPlane.userData.ignoreGrounding = true;
    this.windowRig.add(this.windowHitPlane);

    this._windowBounds = { wCx: 0, wCy, wWidth, wHeight, paneZ: 0 };
    this._lastOutdoorParticleMode = null;
    this._rebuildOutdoorParticles();

    // Soft volumetric sunbeams angling cleanly from the side window across the study (depthWrite: false, renderOrder: 4)
    this.sunbeamGroup = new THREE.Group();
    this.sunbeamGroup.name = "window_sunbeam_shafts";
    const beamVert = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;
    const beamFrag = `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float edgeFade = sin(vUv.x * 3.14159265);
        edgeFade = pow(max(0.0, edgeFade), 1.6);
        float lenFade = smoothstep(0.0, 0.22, 1.0 - vUv.y) * smoothstep(0.0, 0.72, vUv.y);
        float shimmer = 0.88 + 0.12 * sin(vUv.x * 11.0 + uTime * 0.45);
        gl_FragColor = vec4(uColor, edgeFade * lenFade * uOpacity * shimmer);
      }
    `;
    const beamSpecs = [
      { x: -0.95, y: 1.55, z: 1.25, w: 1.55, len: 5.2, rotX: -0.68, rotY: 0.12, rotZ: -0.10 },
      { x:  0.15, y: 1.62, z: 1.35, w: 1.85, len: 5.4, rotX: -0.70, rotY: 0.08, rotZ: -0.06 },
      { x:  1.10, y: 1.50, z: 1.25, w: 1.45, len: 5.0, rotX: -0.68, rotY: 0.04, rotZ: -0.04 },
    ];
    beamSpecs.forEach((sp) => {
      const bm = this._trackMat(new THREE.ShaderMaterial({
        vertexShader: beamVert,
        fragmentShader: beamFrag,
        uniforms: {
          uColor: { value: new THREE.Color(0xffebd0) },
          uOpacity: { value: 0.06 },
          uTime: { value: 0.0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }));
      const mesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(sp.w, sp.len)), bm);
      mesh.position.set(sp.x, sp.y, sp.z);
      mesh.rotation.set(sp.rotX, sp.rotY, sp.rotZ);
      mesh.renderOrder = 4;
      mesh.userData.ignoreRaycast = true;
      mesh.userData.isFX = true;
      this.sunbeamGroup.add(mesh);
      this.sunbeamMats.push(bm);
    });
    this.wallGroup.add(this.sunbeamGroup);
    this._syncWindowRigPlacement();
  }

  // ==================== ALL 7 REAL 3D ARCHITECTURAL SEATING WORLDS (LAZY) ====================
  _initSeatingWorldGroup() {
    if (this.seatingWorldGroup) {
      this.scene.remove(this.seatingWorldGroup);
    }
    this.seatingWorldGroup = new THREE.Group();
    this.seatingWorldGroup.name = "seating_architectural_worlds";
    this.scene.add(this.seatingWorldGroup);
    this.seatingWorlds = {};
    this.sofaCoffeeTable = null;
    this.rockerFurnitureRig = null;
    this.hearthFlameMats = [];
    this.hearthEmberMat = null;
    this.hearthSparkPts = null;
    this.hearthSparkMat = null;

    const tb = this.texBank || {};
    const intDef = this.getInteriorDef();
    const woodHex = this.settings.wood_color || intDef.wood;
    const brassHex = intDef.brass || "#c89f4e";
    const isLightWall = new THREE.Color(this.settings.wall_color || intDef.wall).getHSL({}).l > 0.55;

    const woodAlb = this._getCachedPbrView("seat_wAlb", tb.wAlb, 2.0, 2.0, 0, 0, true, false);
    const woodNrm = this._getCachedPbrView("seat_wNrm", tb.wNrm, 2.0, 2.0, 0, 0, false, false);
    const woodMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(woodHex).lerp(new THREE.Color(0xffffff), 0.12),
      map: woodAlb || null,
      normalMap: woodNrm || null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.52,
      metalness: 0.04,
    }));
    const darkWoodMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(woodHex).multiplyScalar(0.68),
      map: woodAlb || null,
      normalMap: woodNrm || null,
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughness: 0.56,
      metalness: 0.04,
    }));
    const brassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(brassHex),
      roughness: 0.26,
      metalness: 0.90,
    }));
    const ironMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x202024,
      roughness: 0.62,
      metalness: 0.72,
    }));
    const leatherMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x62261c,
      map: tb.leatherAlb || null,
      normalMap: tb.leatherNrm || null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.44,
      metalness: 0.05,
    }));
    const velvetMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(isLightWall ? "#38564c" : "#1d4a3c"),
      map: tb.pillowAlb || null,
      normalMap: tb.pillowNrm || null,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: tb.pillowRgh || null,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }));
    const bolsterMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xe6dccb,
      map: tb.pillowAlb || null,
      normalMap: tb.pillowNrm || null,
      normalScale: new THREE.Vector2(0.64, 0.64),
      roughnessMap: tb.pillowRgh || null,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }));
    const throwMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xb68b6b,
      map: tb.duvetAlb || null,
      normalMap: tb.duvetNrm || null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tb.duvetRgh || null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.28,
      side: THREE.DoubleSide,
    }));

    this._seatShared = {
      woodAlb, woodNrm, woodMat, darkWoodMat, brassMat, ironMat,
      leatherMat, velvetMat, bolsterMat, throwMat, intDef, isLightWall,
    };
  }

  _buildFramedPainting(width, height, quadIdx, outerFrameMat, innerFilletMat) {
    const grp = new THREE.Group();
    const tb = this.texBank || {};
    const rail = Math.max(0.08, Math.min(0.14, width * 0.055));
    const depth = 0.09;

    // 4-piece beveled outer picture frame rails
    const topRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width, rail, depth)), outerFrameMat);
    topRail.position.set(0, height * 0.5 - rail * 0.5, 0);
    const botRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width, rail, depth)), outerFrameMat);
    botRail.position.set(0, -height * 0.5 + rail * 0.5, 0);
    const leftRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(rail, height - rail * 2, depth)), outerFrameMat);
    leftRail.position.set(-width * 0.5 + rail * 0.5, 0, 0);
    const rightRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(rail, height - rail * 2, depth)), outerFrameMat);
    rightRail.position.set(width * 0.5 - rail * 0.5, 0, 0);
    grp.add(topRail, botRail, leftRail, rightRail);

    // Subtle gilded inner bevel slip
    const innerW = width - rail * 2;
    const innerH = height - rail * 2;
    const slip = 0.028;
    const slipTop = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(innerW, slip, 0.055)), innerFilletMat);
    slipTop.position.set(0, innerH * 0.5 - slip * 0.5, 0.004);
    const slipBot = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(innerW, slip, 0.055)), innerFilletMat);
    slipBot.position.set(0, -innerH * 0.5 + slip * 0.5, 0.004);
    const slipL = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(slip, innerH - slip * 2, 0.055)), innerFilletMat);
    slipL.position.set(-innerW * 0.5 + slip * 0.5, 0, 0.004);
    const slipR = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(slip, innerH - slip * 2, 0.055)), innerFilletMat);
    slipR.position.set(innerW * 0.5 - slip * 0.5, 0, 0.004);
    grp.add(slipTop, slipBot, slipL, slipR);

    // Fine-art museum oil painting canvas (UV-cropped quadrant from pbr_paintings_alb.webp)
    const artTex = this._getPaintingQuadrantTex(quadIdx);
    const canvasMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: artTex ? 0xffffff : 0x4b584e,
      map: artTex || null,
      bumpMap: tb.pillowNrm || null,
      bumpScale: 0.008,
      roughness: 0.65,
      metalness: 0.02,
      envMapIntensity: 0.42,
    }));
    const artMesh = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(innerW - slip * 1.6, innerH - slip * 1.6)),
      canvasMat
    );
    artMesh.position.set(0, 0, 0.018);
    grp.add(artMesh);

    // Solid frame backing so wall never peeks through edges
    const backing = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(innerW, innerH, 0.02)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.92 }))
    );
    backing.position.set(0, 0, -0.025);
    grp.add(backing);
    return grp;
  }

  _buildDrapedArmThrow(archR, dropH, depth, mat) {
    // Smooth 20x12 curved cloth sheet draping naturally over an armrest cylinder/rail
    const segU = 20;
    const segV = 12;
    const geo = new THREE.PlaneGeometry(1.0, depth, segU, segV);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + 0.5;
      const z = pos.getY(i);
      const zn = z / (depth * 0.5);
      let x = 0;
      let y = 0;
      if (u < 0.30) {
        const t = (0.30 - u) / 0.30;
        const sway = Math.sin(zn * 5.2 + t * 2.4) * 0.022 * t;
        x = -(archR + 0.026) - t * 0.035 + sway;
        y = -t * dropH;
      } else if (u > 0.70) {
        const t = (u - 0.70) / 0.30;
        const sway = Math.sin(zn * 5.0 - t * 2.2) * 0.020 * t;
        x = (archR + 0.026) + t * 0.032 + sway;
        y = -t * (dropH * 0.88);
      } else {
        const a = ((u - 0.30) / 0.40) * Math.PI;
        const r = archR + 0.026 + Math.sin(zn * 4.5 + a * 2.0) * 0.008;
        x = -Math.cos(a) * r;
        y = Math.sin(a) * (r * 0.92);
      }
      const hemTaper = 1.0 - Math.max(0, Math.abs(u - 0.5) - 0.32) * 0.16;
      pos.setXYZ(i, x, y, z * hemTaper);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(this._trackGeo(geo), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildBackWallBookcase(cx, cz, width, height) {
    const { woodMat, darkWoodMat, brassMat } = this._seatShared;
    const tb = this.texBank || {};
    const bc = new THREE.Group();
    bc.position.set(cx, -1.60, cz);

    // Sculpted walnut library carcass: recessed dark back, thick side jambs, base plinth, stepped crown cornice
    const back = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width - 0.06, height, 0.07)), darkWoodMat);
    back.position.set(0, height * 0.5, -0.22);
    back.receiveShadow = true;
    bc.add(back);

    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.15, height, 0.50)), woodMat);
      side.position.set(sx * (width * 0.5 - 0.075), height * 0.5, 0.0);
      side.castShadow = true;
      side.receiveShadow = true;
      bc.add(side);

      const pilaster = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, height - 0.24, 0.04)), darkWoodMat);
      pilaster.position.set(sx * (width * 0.5 - 0.075), height * 0.5, 0.26);
      bc.add(pilaster);
    }

    const plinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width + 0.06, 0.28, 0.54)), darkWoodMat);
    plinth.position.set(0, 0.14, 0.01);
    plinth.receiveShadow = true;
    bc.add(plinth);

    const crownSub = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width + 0.14, 0.10, 0.56)), darkWoodMat);
    crownSub.position.set(0, height - 0.04, 0.02);
    bc.add(crownSub);

    const crown = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width + 0.26, 0.14, 0.62)), woodMat);
    crown.position.set(0, height + 0.07, 0.04);
    crown.castShadow = true;
    bc.add(crown);

    if (width >= 5.0) {
      const midDiv = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.12, height - 0.26, 0.48)), woodMat);
      midDiv.position.set(0, height * 0.5 + 0.04, 0.0);
      midDiv.castShadow = true;
      midDiv.receiveShadow = true;
      bc.add(midDiv);
    }

    // Photorealistic antique leather-bound spine rows via pbr_bookcase_alb/nrm/rgh.webp on recessed plane (10x fewer draw calls!)
    const repX = Math.max(1.0, Number((width / 2.25).toFixed(2)));
    const repY = Math.max(1.0, Number(((height - 0.52) / 3.10).toFixed(2)));
    const bcAlb = this._getCachedPbrView(`bc_alb_${repX}_${repY}`, tb.bookcaseAlb, repX, repY, 0, 0, true, false);
    const bcNrm = this._getCachedPbrView(`bc_nrm_${repX}_${repY}`, tb.bookcaseNrm, repX, repY, 0, 0, false, false);
    const bcRgh = this._getCachedPbrView(`bc_rgh_${repX}_${repY}`, tb.bookcaseRgh, repX, repY, 0, 0, false, false);

    const spinePlaneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: bcAlb ? 0xffffff : 0x5c3a28,
      map: bcAlb || null,
      normalMap: bcNrm || null,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: bcRgh || null,
      roughness: 0.74,
      metalness: 0.06,
      envMapIntensity: 0.48,
    }));

    const innerW = width - 0.28;
    const innerH = height - 0.42;
    const bookPlane = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(innerW, innerH)), spinePlaneMat);
    bookPlane.position.set(0, 0.30 + innerH * 0.5, -0.08);
    bookPlane.receiveShadow = true;
    bc.add(bookPlane);

    // Crisp 3D walnut horizontal shelf planks + shadow-box lip strips aligned with bookcase rows
    const shelfCount = 4;
    const stepH = innerH / shelfCount;
    const shadowLipMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x160e0a,
      roughness: 0.96,
      metalness: 0.0,
    }));
    const accentLeatherCols = [0x6b222a, 0x1e4a3a, 0x243458, 0x7c4a22, 0x4a2c40];

    for (let r = 0; r < shelfCount; r++) {
      const sy = 0.30 + r * stepH;
      const shelf = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(width - 0.16, 0.065, 0.48)), woodMat);
      shelf.position.set(0, sy, 0.02);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      bc.add(shelf);

      const shadowBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(innerW, 0.028, 0.04)), shadowLipMat);
      shadowBar.position.set(0, sy - 0.044, -0.055);
      bc.add(shadowBar);

      if (r >= 1 && r <= 3) {
        const ax = (r % 2 === 0 ? -1 : 1) * (width * 0.24) + (r - 2) * 0.18;
        const bh = Math.min(stepH * 0.68, 0.48 + (r % 2) * 0.08);
        const accentMat = this._trackMat(new THREE.MeshStandardMaterial({
          color: accentLeatherCols[(r * 2 + Math.round(Math.abs(cx))) % accentLeatherCols.length],
          map: tb.leatherAlb || null,
          normalMap: tb.leatherNrm || null,
          normalScale: new THREE.Vector2(0.65, 0.65),
          roughness: 0.62,
          metalness: 0.08,
        }));
        const vol = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.11, bh, 0.30)), accentMat);
        vol.position.set(ax, sy + 0.032 + bh * 0.5, 0.04);
        vol.rotation.z = (r % 2 === 0 ? 0.04 : -0.06);
        vol.castShadow = true;
        vol.receiveShadow = true;
        bc.add(vol);

        const band = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.114, 0.018, 0.014)), brassMat);
        band.position.set(0, bh * 0.26, 0.151);
        vol.add(band);
      }
    }
    return bc;
  }

  _ensureSeatingWorldBuilt(seatId) {
    if (!this.seatingWorldGroup || !this._seatShared) this._initSeatingWorldGroup();
    const id = seatId || "armchair";
    if (this.seatingWorlds[id]) return this.seatingWorlds[id];

    const tb = this.texBank || {};
    const {
      woodAlb, woodNrm, woodMat, darkWoodMat, brassMat, ironMat,
      leatherMat, velvetMat, bolsterMat, throwMat, intDef, isLightWall,
    } = this._seatShared;
    const isDarkStone = intDef.id === "gothic_castle" || intDef.id === "midnight_observatory";

    const markArch = (root) => {
      root.traverse((o) => {
        if (!o.userData) o.userData = {};
        o.userData.ignoreRaycast = true;
        o.userData.ignoreGrounding = true;
      });
    };

    // 1. HEARTH_RUG: Carved Stone Fireplace (pbr_stone + pbr_rug + framed painting + enriched embers, pushed back to z = -3.45)
    if (id === "hearth_rug") {
      const hearthWorld = new THREE.Group();
      hearthWorld.name = "world_hearth_rug";
      this.hearthFlameMats = [];

      const stoneTintHex = isDarkStone
        ? "#92969f"
        : (intDef.id === "pine_cabin" || intDef.id === "cozy_attic")
          ? "#dac4a8"
          : (intDef.id === "japanese_zen")
            ? "#e4ded4"
            : (isLightWall ? "#f2ebde" : "#e8dcc8");
      const stoneAlb = this._getCachedPbrView("fp_stoneAlb", tb.stoneAlb, 2.0, 2.0, 0, 0, true, false);
      const stoneNrm = this._getCachedPbrView("fp_stoneNrm", tb.stoneNrm, 2.0, 2.0, 0, 0, false, false);
      const stoneRgh = this._getCachedPbrView("fp_stoneRgh", tb.stoneRgh, 2.0, 2.0, 0, 0, false, false);
      const fallbackStone = (!stoneAlb) ? this._getProceduralFabricTexSet("limestone_mantel", stoneTintHex) : null;
      const stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: new THREE.Color(stoneTintHex),
        map: stoneAlb || (fallbackStone && fallbackStone.map) || null,
        normalMap: stoneNrm || (fallbackStone && fallbackStone.normalMap) || null,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: stoneRgh || (fallbackStone && fallbackStone.roughnessMap) || null,
        roughness: 0.85,
        metalness: 0.02,
        envMapIntensity: 0.32,
      }));
      const brickTex = this._getProceduralFabricTexSet("brick_firebox", "#5c3022");
      const brickMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: brickTex.map,
        normalMap: brickTex.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.92,
      }));
      const barkMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0x3b2618,
        map: woodAlb || null,
        normalMap: woodNrm || null,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.92,
      }));
      const splitWoodMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xc29e72,
        roughness: 0.86,
      }));

      // Pushed back cleanly to z = -3.62 so hearthSlab front sits at z = -2.47 (zero clipping with r=2.18 floor table)
      const fp = new THREE.Group();
      fp.position.set(-0.35, -1.60, -3.62);
      const hRise = 0.96;

      const plinthBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.80, hRise - 0.14, 1.38)), stoneMat);
      plinthBase.position.set(0, (hRise - 0.14) * 0.5, 0.30);
      plinthBase.receiveShadow = true;
      plinthBase.castShadow = true;
      fp.add(plinthBase);

      const hearthSlab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.06, 0.14, 1.54)), stoneMat);
      hearthSlab.position.set(0, hRise - 0.07, 0.38);
      hearthSlab.receiveShadow = true;
      hearthSlab.castShadow = true;
      fp.add(hearthSlab);

      for (const sx of [-1, 1]) {
        const pilaster = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.84, 2.18, 0.80)), stoneMat);
        pilaster.position.set(sx * 1.34, hRise + 1.09, 0.02);
        pilaster.castShadow = true;
        pilaster.receiveShadow = true;
        fp.add(pilaster);

        const trimCol = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.22, 1.98, 0.12)), stoneMat);
        trimCol.position.set(sx * 1.04, hRise + 1.06, 0.43);
        fp.add(trimCol);
      }
      const lintel = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.52, 0.62, 0.84)), stoneMat);
      lintel.position.set(0, hRise + 2.02, 0.03);
      lintel.castShadow = true;
      lintel.receiveShadow = true;
      fp.add(lintel);

      const mantelCorbel = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.78, 0.12, 0.96)), woodMat);
      mantelCorbel.position.set(0, hRise + 2.34, 0.08);
      fp.add(mantelCorbel);

      const mantelShelf = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.02, 0.14, 1.08)), woodMat);
      mantelShelf.position.set(0, hRise + 2.46, 0.12);
      mantelShelf.castShadow = true;
      mantelShelf.receiveShadow = true;
      fp.add(mantelShelf);

      const chimney = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.22, 5.2, 0.64)), stoneMat);
      chimney.position.set(0, hRise + 5.10, -0.06);
      chimney.receiveShadow = true;
      fp.add(chimney);

      // Framed museum fine-art oil painting (Quadrant 0: autumn lake) above mantel shelf
      const mantelPainting = this._buildFramedPainting(1.88, 1.30, 0, brassMat, brassMat);
      mantelPainting.position.set(0, hRise + 3.28, 0.28);
      fp.add(mantelPainting);

      for (const sx of [-1, 1]) {
        const cs = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.05, 0.11, 0.34, 14)), brassMat);
        cs.position.set(sx * 1.48, hRise + 2.70, 0.32);
        fp.add(cs);
        const cw = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.042, 0.044, 0.24, 12)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf4ead6, roughness: 0.5 })));
        cw.position.set(sx * 1.48, hRise + 2.99, 0.32);
        fp.add(cw);
      }

      const fbBack = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.90, 1.76, 0.08)), brickMat);
      fbBack.position.set(0, hRise + 0.88, -0.34);
      fp.add(fbBack);
      for (const sx of [-1, 1]) {
        const fbSide = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, 1.76, 0.78)), brickMat);
        fbSide.position.set(sx * 0.91, hRise + 0.88, 0.02);
        fp.add(fbSide);
      }

      // Enriched glowing animated pulsing ember bed + sculpted ash/coal mound inside firebox
      this.hearthEmberMat = this._trackMat(new THREE.ShaderMaterial({
        vertexShader: BASIC_VERT,
        fragmentShader: HEARTH_EMBER_FRAG,
        uniforms: { uTime: { value: 0 }, uFireOn: { value: this._hearthMix } },
      }));
      const emberBed = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.66, 0.08, 0.68)), this.hearthEmberMat);
      emberBed.position.set(0, hRise + 0.05, 0.04);
      fp.add(emberBed);

      const emberMound = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.56, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), this.hearthEmberMat);
      emberMound.scale.set(1.25, 0.22, 0.52);
      emberMound.position.set(0, hRise + 0.08, 0.04);
      fp.add(emberMound);

      for (let gi = -3; gi <= 3; gi++) {
        const bar = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.60, 8)), ironMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(gi * 0.21, hRise + 0.14, 0.05);
        fp.add(bar);
      }
      const frontRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.52, 0.045, 0.045)), ironMat);
      frontRail.position.set(0, hRise + 0.15, 0.32);
      fp.add(frontRail);
      for (const sx of [-1, 1]) {
        const andiron = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.032, 0.048, 0.44, 10)), brassMat);
        andiron.position.set(sx * 0.75, hRise + 0.24, 0.36);
        fp.add(andiron);
        const aBall = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.068, 12, 10)), brassMat);
        aBall.position.set(sx * 0.75, hRise + 0.48, 0.36);
        fp.add(aBall);
      }

      const logSpecs = [
        { x: -0.20, y: hRise + 0.22, z: 0.08, rz: 1.48, ry: 0.22, len: 1.16, r: 0.100 },
        { x:  0.20, y: hRise + 0.24, z: 0.00, rz: 1.62, ry: -0.26, len: 1.12, r: 0.095 },
        { x:  0.00, y: hRise + 0.36, z: 0.06, rz: 1.54, ry: 0.06, len: 1.06, r: 0.092 },
        { x: -0.14, y: hRise + 0.45, z: -0.04, rz: 1.28, ry: 0.34, len: 0.90, r: 0.078 },
        { x:  0.15, y: hRise + 0.44, z: 0.10, rz: 1.82, ry: -0.32, len: 0.88, r: 0.076 },
      ];
      logSpecs.forEach((ls) => {
        const logGrp = new THREE.Group();
        const cyl = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(ls.r, ls.r * 1.06, ls.len, 10)), [barkMat, splitWoodMat, splitWoodMat]);
        logGrp.add(cyl);
        logGrp.position.set(ls.x, ls.y, ls.z);
        logGrp.rotation.set(0, ls.ry, ls.rz);
        fp.add(logGrp);
      });

      const flamePlanes = [
        { z: 0.08, ry: 0.0, w: 1.54, h: 1.42, seed: 0.0 },
        { z: 0.00, ry: 0.32, w: 1.38, h: 1.32, seed: 2.7 },
        { z: 0.03, ry: -0.30, w: 1.34, h: 1.28, seed: 5.4 },
      ];
      flamePlanes.forEach((fpSpec) => {
        const fMat = this._trackMat(new THREE.ShaderMaterial({
          vertexShader: BASIC_VERT,
          fragmentShader: HEARTH_FLAME_FRAG,
          uniforms: { uTime: { value: 0 }, uFireOn: { value: this._hearthMix }, uSeed: { value: fpSpec.seed } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }));
        const fMesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(fpSpec.w, fpSpec.h)), fMat);
        fMesh.position.set(0, hRise + 0.24 + fpSpec.h * 0.48, fpSpec.z);
        fMesh.rotation.y = fpSpec.ry;
        fMesh.renderOrder = 3;
        fMesh.userData.isFX = true;
        fp.add(fMesh);
        this.hearthFlameMats.push(fMat);
      });

      const spCount = 54;
      const spPos = new Float32Array(spCount * 3);
      const spSeed = new Float32Array(spCount * 3);
      const spSz = new Float32Array(spCount);
      for (let i = 0; i < spCount; i++) {
        spPos[i * 3] = (Math.random() - 0.5) * 1.22;
        spPos[i * 3 + 1] = hRise + 0.28 + Math.random() * 0.25;
        spPos[i * 3 + 2] = (Math.random() - 0.5) * 0.34;
        spSeed[i * 3] = Math.random();
        spSeed[i * 3 + 1] = 0.34 + Math.random() * 0.45;
        spSeed[i * 3 + 2] = Math.random() * Math.PI * 2;
        spSz[i] = 3.2 + Math.random() * 5.0;
      }
      const spGeo = this._trackGeo(new THREE.BufferGeometry());
      spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
      spGeo.setAttribute("aSeed", new THREE.BufferAttribute(spSeed, 3));
      spGeo.setAttribute("aSize", new THREE.BufferAttribute(spSz, 1));
      this.hearthSparkMat = this._trackMat(new THREE.ShaderMaterial({
        vertexShader: HEARTH_SPARK_VERT,
        fragmentShader: HEARTH_SPARK_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uFireOn: { value: this._hearthMix },
          uPixelRatio: { value: this._curDpr || 1.25 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      this.hearthSparkPts = new THREE.Points(spGeo, this.hearthSparkMat);
      this.hearthSparkPts.renderOrder = 4;
      this.hearthSparkPts.userData.isFX = true;
      fp.add(this.hearthSparkPts);

      const toolStand = new THREE.Group();
      toolStand.position.set(1.62, hRise, 0.72);
      const stBase = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.16, 0.20, 0.06, 18)), brassMat);
      stBase.position.y = 0.03;
      toolStand.add(stBase);
      const stPole = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 1.05, 10)), brassMat);
      stPole.position.y = 0.56;
      toolStand.add(stPole);
      const stRing = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(0.075, 0.012, 8, 16)), brassMat);
      stRing.rotation.x = Math.PI / 2;
      stRing.position.y = 0.96;
      toolStand.add(stRing);
      for (let ti = 0; ti < 3; ti++) {
        const ta = (ti / 3) * Math.PI * 2 + 0.4;
        const tRod = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.88, 8)), ironMat);
        tRod.position.set(Math.cos(ta) * 0.065, 0.50, Math.sin(ta) * 0.065);
        toolStand.add(tRod);
        const tHandle = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.018, 0.014, 0.14, 10)), brassMat);
        tHandle.position.set(Math.cos(ta) * 0.065, 0.96, Math.sin(ta) * 0.065);
        toolStand.add(tHandle);
      }
      fp.add(toolStand);
      hearthWorld.add(fp);

      // Hand-knotted Persian wool carpet on hearth floor via pbr_rug_alb/nrm/rgh.webp
      const hFallbackRug = (!tb.rugAlb) ? this._getRugTextureSet() : null;
      const hRugMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tb.rugAlb || (hFallbackRug && hFallbackRug.map) || null,
        normalMap: tb.rugNrm || (hFallbackRug && hFallbackRug.normalMap) || null,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: tb.rugRgh || null,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.28,
      }));
      const hRug = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(7.8, 0.032, 6.0)), hRugMat);
      hRug.position.set(-0.2, -1.584, 0.65);
      hRug.receiveShadow = true;
      hearthWorld.add(hRug);

      for (const sx of [-1, 1]) {
        const fCush = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.68, 0.74, 0.28, 24)), sx < 0 ? velvetMat : bolsterMat);
        fCush.position.set(sx * 2.65, -1.44, 2.35);
        fCush.castShadow = true;
        hearthWorld.add(fCush);
      }
      markArch(hearthWorld);
      this.seatingWorldGroup.add(hearthWorld);
      this.seatingWorlds.hearth_rug = hearthWorld;
      return hearthWorld;
    }

    // 2. ARMCHAIR: Sculpted winged leather armchair (|x| = 2.78 clear of r=2.46 side_table) + curved cloth throw + photoreal bookcase
    if (id === "armchair") {
      const armWorld = new THREE.Group();
      armWorld.name = "world_armchair";
      armWorld.add(this._buildBackWallBookcase(0.0, -3.52, 6.2, 4.6));
      const armFgArms = new THREE.Group();
      for (const sx of [-1, 1]) {
        const armBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.42, 1.82, 1.65)), leatherMat);
        armBase.position.set(sx * 2.78, -0.69, 2.52);
        armBase.rotation.y = sx * -0.10;
        armBase.castShadow = true;
        armFgArms.add(armBase);

        const armRoll = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 1.72, 20)), leatherMat);
        armRoll.rotation.x = Math.PI / 2;
        armRoll.rotation.z = sx * -0.10;
        armRoll.position.set(sx * 2.76, 0.26, 2.52);
        armRoll.castShadow = true;
        armFgArms.add(armRoll);

        const knuckle = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.22, 16, 12)), woodMat);
        knuckle.scale.set(1.0, 0.92, 0.52);
        knuckle.position.set(sx * 2.68, 0.26, 1.72);
        armFgArms.add(knuckle);

        for (let ti = 0; ti < 7; ti++) {
          const a = -0.25 * Math.PI + (ti / 6) * 1.5 * Math.PI;
          const stud = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.020, 8, 6)), brassMat);
          stud.position.set(sx * 2.68 + Math.cos(a) * 0.17, 0.26 + Math.sin(a) * 0.16, 1.62);
          armFgArms.add(stud);
        }

        const wing = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.28, 1.55, 0.65)), leatherMat);
        wing.position.set(sx * 2.94, 0.85, 3.22);
        wing.rotation.y = sx * -0.22;
        armFgArms.add(wing);
      }
      const armThrow = this._buildDrapedArmThrow(0.235, 0.58, 0.82, throwMat);
      armThrow.position.set(-2.76, 0.26, 2.28);
      armThrow.rotation.y = 0.10;
      armFgArms.add(armThrow);
      armWorld.add(armFgArms);
      armWorld.userData.fgArms = armFgArms;
      markArch(armWorld);
      this.seatingWorldGroup.add(armWorld);
      this.seatingWorlds.armchair = armWorld;
      return armWorld;
    }

    // 3. ROCKING_CHAIR: Curved bentwood rocker arms at |x| = 2.72 + curved throw + braided oval rug + stool at (-4.65, -2.75)
    if (id === "rocking_chair") {
      const rockWorld = new THREE.Group();
      rockWorld.name = "world_rocking_chair";

      const braidTex = this._getProceduralFabricTexSet("braided_rug", "#a6825c");
      const braidMat = this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: braidTex.map,
        normalMap: braidTex.normalMap,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughness: 0.95,
      }));
      const ovalRug = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(3.4, 3.4, 0.032, 48)), braidMat);
      ovalRug.scale.set(1.28, 1.0, 0.86);
      ovalRug.position.set(0, -1.584, 0.65);
      ovalRug.receiveShadow = true;
      rockWorld.add(ovalRug);

      this.rockerFurnitureRig = new THREE.Group();
      this.rockerFurnitureRig.position.set(0, -1.58, 2.72);
      for (const sx of [-1, 1]) {
        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 2.76, 1.78, 0.65),
          new THREE.Vector3(sx * 2.73, 1.90, 0.00),
          new THREE.Vector3(sx * 2.72, 1.92, -0.68),
          new THREE.Vector3(sx * 2.72, 1.76, -1.00),
          new THREE.Vector3(sx * 2.72, 1.15, -0.88),
        ]);
        this.rockerFurnitureRig.add(new THREE.Mesh(this._trackGeo(new THREE.TubeGeometry(armCurve, 22, 0.085, 12, false)), woodMat));

        const runCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 2.72, 0.24, -1.25),
          new THREE.Vector3(sx * 2.72, 0.04, -0.40),
          new THREE.Vector3(sx * 2.72, 0.02, 0.35),
          new THREE.Vector3(sx * 2.72, 0.28, 1.35),
        ]);
        this.rockerFurnitureRig.add(new THREE.Mesh(this._trackGeo(new THREE.TubeGeometry(runCurve, 24, 0.055, 10, false)), darkWoodMat));

        for (let si = 0; si < 3; si++) {
          const sp = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 1.68, 10)), woodMat);
          sp.position.set(sx * 2.72, 0.96, -0.72 + si * 0.48);
          this.rockerFurnitureRig.add(sp);
        }
        const backStile = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.048, 0.056, 2.55, 12)), woodMat);
        backStile.position.set(sx * 2.80, 1.52, 0.68);
        backStile.rotation.x = -0.16;
        this.rockerFurnitureRig.add(backStile);
      }
      const rockThrow = this._buildDrapedArmThrow(0.11, 0.56, 0.74, throwMat);
      rockThrow.position.set(2.72, 1.90, -0.32);
      this.rockerFurnitureRig.add(rockThrow);
      rockWorld.add(this.rockerFurnitureRig);
      rockWorld.userData.fgArms = this.rockerFurnitureRig;

      const stool = new THREE.Group();
      stool.position.set(-4.65, -1.60, -2.75);
      const stoolTop = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.54, 0.52, 0.10, 24)), woodMat);
      stoolTop.position.y = 0.88;
      stoolTop.castShadow = true;
      stool.add(stoolTop);
      for (let li = 0; li < 4; li++) {
        const a = (li * Math.PI) * 0.5 + 0.4;
        const leg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.042, 0.030, 0.88, 10)), darkWoodMat);
        leg.position.set(Math.cos(a) * 0.34, 0.44, Math.sin(a) * 0.34);
        leg.rotation.z = -Math.cos(a) * 0.12;
        leg.rotation.x = Math.sin(a) * 0.12;
        stool.add(leg);
      }
      rockWorld.add(stool);
      markArch(rockWorld);
      this.seatingWorldGroup.add(rockWorld);
      this.seatingWorlds.rocking_chair = rockWorld;
      return rockWorld;
    }

    // 4. SOFA: Wide tufted sofa + bolsters + walnut coffee table + framed fine-art painting + floor lamp at (-3.90, -3.05)
    if (id === "sofa") {
      const sofaWorld = new THREE.Group();
      sofaWorld.name = "world_sofa";

      this.sofaCoffeeTable = new THREE.Group();
      this.sofaCoffeeTable.name = "sofa_coffee_table";
      const ctTop = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.92, 0.14, 4.48)), woodMat);
      ctTop.position.set(0, -0.07, 0.06);
      ctTop.receiveShadow = true;
      ctTop.castShadow = true;
      this.sofaCoffeeTable.add(ctTop);

      const ctApron = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.62, 0.18, 4.18)), darkWoodMat);
      ctApron.position.set(0, -0.22, 0.06);
      ctApron.castShadow = true;
      this.sofaCoffeeTable.add(ctApron);

      for (let si = -4; si <= 4; si++) {
        const slat = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.36, 0.045, 0.24)), darkWoodMat);
        slat.position.set(0, -1.08, 0.06 + si * 0.36);
        slat.receiveShadow = true;
        this.sofaCoffeeTable.add(slat);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.082, 0.052, 1.48, 12)), darkWoodMat);
          leg.position.set(sx * 2.18, -0.86, 0.06 + sz * 1.96);
          leg.castShadow = true;
          this.sofaCoffeeTable.add(leg);
          const cap = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.055, 0.050, 0.12, 12)), brassMat);
          cap.position.set(sx * 2.18, -1.54, 0.06 + sz * 1.96);
          this.sofaCoffeeTable.add(cap);
        }
      }
      sofaWorld.add(this.sofaCoffeeTable);

      const sofaFgArms = new THREE.Group();
      for (const sx of [-1, 1]) {
        const sArm = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 1.85, 22)), velvetMat);
        sArm.rotation.x = Math.PI / 2;
        sArm.position.set(sx * 2.86, 0.26, 2.68);
        sArm.castShadow = true;
        sofaFgArms.add(sArm);

        const sBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.52, 1.82, 1.82)), velvetMat);
        sBase.position.set(sx * 2.86, -0.69, 2.68);
        sofaFgArms.add(sBase);

        const bolster = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.86, 20)), bolsterMat);
        bolster.rotation.x = Math.PI / 2;
        bolster.rotation.z = sx * 0.14;
        bolster.position.set(sx * 2.66, 0.26, 2.02);
        bolster.castShadow = true;
        sofaFgArms.add(bolster);
      }
      sofaWorld.add(sofaFgArms);
      sofaWorld.userData.fgArms = sofaFgArms;

      const sofaPainting = this._buildFramedPainting(3.40, 2.00, isDarkStone ? 2 : 1, brassMat, brassMat);
      sofaPainting.position.set(0.0, 2.15, -3.72);
      sofaWorld.add(sofaPainting);

      const floorLamp = new THREE.Group();
      floorLamp.position.set(-3.90, -1.60, -3.05);
      floorLamp.add(new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.08, 22)), brassMat));
      const flPole = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 3.65, 12)), brassMat);
      flPole.position.y = 1.84;
      floorLamp.add(flPole);
      const flShade = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.34, 0.56, 0.62, 24, 1, true)), this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xf4e4c4,
        emissive: 0xffcf7a,
        emissiveIntensity: 0.45,
        roughness: 0.75,
        side: THREE.DoubleSide,
      })));
      flShade.position.y = 3.58;
      floorLamp.add(flShade);
      sofaWorld.add(floorLamp);
      markArch(sofaWorld);
      this.seatingWorldGroup.add(sofaWorld);
      this.seatingWorlds.sofa = sofaWorld;
      return sofaWorld;
    }

    // 5. BED: Bedroom ambiance frame (wall sconces + framed fine-art oil painting)
    if (id === "bed") {
      const bedWorld = new THREE.Group();
      bedWorld.name = "world_bed";
      for (const sx of [-1, 1]) {
        const sconceBack = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16)), brassMat);
        sconceBack.rotation.x = Math.PI / 2;
        sconceBack.position.set(sx * 3.45, 1.85, -3.76);
        bedWorld.add(sconceBack);
        const sconceShade = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.12, 0.20, 0.28, 16, 1, true)), this._trackMat(new THREE.MeshStandardMaterial({
          color: 0xfaedd4,
          emissive: 0xffd288,
          emissiveIntensity: 0.52,
          roughness: 0.72,
          side: THREE.DoubleSide,
        })));
        sconceShade.position.set(sx * 3.45, 2.04, -3.56);
        bedWorld.add(sconceShade);
      }
      const bedPainting = this._buildFramedPainting(2.48, 1.42, isDarkStone ? 2 : 3, woodMat, brassMat);
      bedPainting.position.set(0.0, 2.25, -3.73);
      bedWorld.add(bedPainting);
      markArch(bedWorld);
      this.seatingWorldGroup.add(bedWorld);
      this.seatingWorlds.bed = bedWorld;
      return bedWorld;
    }

    // 6. CHAIR: Photorealistic built-in library bookcases + carved chair arms widened to |x| = 2.26 & tagged fgArms
    if (id === "chair") {
      const chairWorld = new THREE.Group();
      chairWorld.name = "world_chair";
      chairWorld.add(this._buildBackWallBookcase(-2.45, -3.52, 4.2, 5.2));
      chairWorld.add(this._buildBackWallBookcase( 2.45, -3.52, 4.2, 5.2));
      const chairFgArms = new THREE.Group();
      for (const sx of [-1, 1]) {
        const cArm = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.16, 0.11, 1.35)), woodMat);
        cArm.position.set(sx * 2.28, -0.58, 2.82);
        cArm.rotation.y = sx * -0.08;
        chairFgArms.add(cArm);
        const cPost = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.064, 0.078, 0.96, 12)), darkWoodMat);
        cPost.position.set(sx * 2.26, -1.08, 2.24);
        chairFgArms.add(cPost);
        const cFinial = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.080, 12, 10)), woodMat);
        cFinial.scale.set(1.0, 0.72, 1.0);
        cFinial.position.set(sx * 2.26, -0.54, 2.22);
        chairFgArms.add(cFinial);
      }
      chairWorld.add(chairFgArms);
      chairWorld.userData.fgArms = chairFgArms;
      markArch(chairWorld);
      this.seatingWorldGroup.add(chairWorld);
      this.seatingWorlds.chair = chairWorld;
      return chairWorld;
    }

    // 7. WINDOW_SEAT: Deep recessed wooden bay-window alcove pushed cleanly to (-3.55, -1.85, -2.95) rotY = 0.45
    const winSeatWorld = new THREE.Group();
    winSeatWorld.name = "world_window_seat";
    const alcove = new THREE.Group();
    alcove.position.set(-3.55, -1.85, -2.95);
    alcove.rotation.y = 0.45;

    const benchBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.36, 1.48, 1.48)), woodMat);
    benchBase.position.set(0, 0.74, 0.62);
    benchBase.receiveShadow = true;
    benchBase.castShadow = true;
    alcove.add(benchBase);

    for (const sx of [-1, 1]) {
      const bayCheek = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.28, 6.4, 1.56)), woodMat);
      bayCheek.position.set(sx * 2.24, 3.20, 0.56);
      bayCheek.receiveShadow = true;
      alcove.add(bayCheek);
    }
    const baySoffit = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.76, 0.28, 1.62)), woodMat);
    baySoffit.position.set(0, 5.18, 0.56);
    alcove.add(baySoffit);

    const seatCush = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(4.12, 0.26, 1.38)), velvetMat);
    seatCush.position.set(0, 1.61, 0.62);
    seatCush.receiveShadow = true;
    seatCush.castShadow = true;
    alcove.add(seatCush);

    for (let bi = -3; bi <= 3; bi++) {
      const tuftBtn = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.032, 10, 8)), brassMat);
      tuftBtn.scale.set(1.0, 0.4, 1.0);
      tuftBtn.position.set(bi * 0.54, 1.742, 0.62);
      alcove.add(tuftBtn);
    }
    const bayBolsterGeo = (() => {
      const w = 1.18, h = 0.28, d = 0.26;
      const geo = new THREE.BoxGeometry(w, h, d, 14, 8, 10);
      const pos = geo.attributes.position;
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const p = 2.6;
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i) / hw;
        const ny = pos.getY(i) / hh;
        const nz = pos.getZ(i) / hd;
        const s = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(ny), p) + Math.pow(Math.abs(nz), p), 1.0 / p);
        const k = s > 1e-5 ? (1.0 / s) : 1.0;
        pos.setXYZ(i, nx * k * hw, ny * k * hh, nz * k * hd);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return this._trackGeo(geo);
    })();
    for (const sx of [-1, 1]) {
      const bayBolster = new THREE.Mesh(bayBolsterGeo, bolsterMat);
      bayBolster.rotation.set(0, 0, 0);
      bayBolster.position.set(sx * 1.12, 1.87, 0.16);
      bayBolster.castShadow = true;
      bayBolster.receiveShadow = true;
      alcove.add(bayBolster);
    }

    const sideLedge = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.86, 0.08, 1.32)), darkWoodMat);
    sideLedge.position.set(2.58, 1.60, 0.62);
    sideLedge.castShadow = true;
    sideLedge.receiveShadow = true;
    alcove.add(sideLedge);

    winSeatWorld.add(alcove);
    markArch(winSeatWorld);
    this.seatingWorldGroup.add(winSeatWorld);
    this.seatingWorlds.window_seat = winSeatWorld;
    return winSeatWorld;
  }

  _buildSeatingWorlds() {
    this._initSeatingWorldGroup();
    this._ensureSeatingWorldBuilt(this.getSeatDef().id);
    this._applySeatingWorld();
  }

  _applySeatingWorld() {
    const seatId = this.getSeatDef().id;
    const surfId = this.getSurfDef().id;
    this._ensureSeatingWorldBuilt(seatId);
    Object.keys(this.seatingWorlds).forEach((k) => {
      if (this.seatingWorlds[k]) this.seatingWorlds[k].visible = (k === seatId);
    });
    const useSofaCoffee = (surfId === "side_table" && seatId === "sofa" && !!this.sofaCoffeeTable);
    if (this.sofaCoffeeTable) {
      this.sofaCoffeeTable.visible = useSofaCoffee;
    }
    if (this.surfaceMeshes && this.surfaceMeshes.side_table) {
      this.surfaceMeshes.side_table.visible = (surfId === "side_table" && !useSofaCoffee);
    }
    this._syncSeatingFgArmsVisibility();
    if (this.mainStudyRug) {
      // Hide default square study rug when rocking_chair shows its braided oval rug or hearth_rug shows its Persian hearth rug
      this.mainStudyRug.visible = (seatId !== "rocking_chair" && seatId !== "hearth_rug");
    }
    if (this.hearthLight) {
      if (seatId === "hearth_rug") {
        this.hearthLight.position.set(-0.35, 0.30, -2.82);
      } else {
        this.hearthLight.position.set(5.2, 2.0, 0.4);
      }
    }
    this._syncWindowRigPlacement();
    this._applySeatingVisual();
    this._markShadowsDirty(2);
  }
  _rebuildOutdoorParticles() {
    const hostGrp = this.windowRig || this.wallGroup;
    if (!hostGrp || !this._windowBounds) return;
    const mode = this.settings.light_window || "warm";
    if (this._lastOutdoorParticleMode === mode && this.outdoorParticles) return;
    this._lastOutdoorParticleMode = mode;

    if (this.outdoorParticles) {
      if (this.outdoorParticles.parent) this.outdoorParticles.parent.remove(this.outdoorParticles);
      if (this.outdoorParticles.geometry) this.outdoorParticles.geometry.dispose();
      if (this.outdoorParticles.material) this.outdoorParticles.material.dispose();
      this.outdoorParticles = null;
      this.outdoorParticlesMat = null;
    }

    const { wCx, wCy, wWidth, wHeight } = this._windowBounds;
    const inten = Number(this.settings.weather_intensity ?? 0.65);
    const spanW = wWidth + 1.2;
    const spanH = wHeight + 0.9;

    if (mode === "rain" || mode === "storm") {
      const count = mode === "storm" ? 260 : 170;
      const base = new THREE.PlaneGeometry(0.011, mode === "storm" ? 0.34 : 0.25);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      geo.attributes.position = base.attributes.position;
      geo.attributes.uv = base.attributes.uv;
      const offs = new Float32Array(count * 3);
      const speeds = new Float32Array(count);
      const seeds = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        offs[i * 3] = (Math.random() - 0.5) * spanW;
        offs[i * 3 + 1] = 0;
        offs[i * 3 + 2] = -0.08 - Math.random() * 0.22;
        speeds[i] = (mode === "storm" ? 1.55 : 1.05) + Math.random() * 0.85;
        seeds[i] = Math.random();
      }
      geo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offs, 3));
      geo.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speeds, 1));
      geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
      base.dispose();

      const mat = new THREE.ShaderMaterial({
        vertexShader: BOOK_RAIN_VERT,
        fragmentShader: BOOK_RAIN_FRAG,
        uniforms: {
          uTime: { value: this.elapsed || 0 },
          uWind: { value: mode === "storm" ? -0.26 : -0.14 },
          uHeight: { value: spanH },
          uOpacity: { value: Math.max(0.18, inten * 0.72) },
          uLightning: { value: this.lightningFlash || 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wCx, wCy, -0.26);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.userData.ignoreRaycast = true;
      mesh.userData.isFX = true;
      this.outdoorParticles = mesh;
      this.outdoorParticlesMat = mat;
      hostGrp.add(mesh);
    } else if (mode === "snow") {
      const count = 210;
      const pos = new Float32Array(count * 3);
      const sz = new Float32Array(count);
      const sp = new Float32Array(count);
      const ph = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * spanW;
        pos[i * 3 + 1] = 0;
        pos[i * 3 + 2] = -0.06 - Math.random() * 0.24;
        sz[i] = 4.5 + Math.random() * 6.5;
        sp[i] = 0.14 + Math.random() * 0.20;
        ph[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
      geo.setAttribute("aSpeed", new THREE.BufferAttribute(sp, 1));
      geo.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: BOOK_SNOW_VERT,
        fragmentShader: BOOK_SNOW_FRAG,
        uniforms: {
          uTime: { value: this.elapsed || 0 },
          uPixelRatio: { value: this._curDpr || 1.25 },
          uHeight: { value: spanH },
          uOpacity: { value: Math.max(0.24, inten * 0.88) },
        },
        transparent: true,
        depthWrite: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.position.set(wCx, wCy, -0.26);
      pts.frustumCulled = false;
      pts.renderOrder = 1;
      pts.userData.ignoreRaycast = true;
      pts.userData.isFX = true;
      this.outdoorParticles = pts;
      this.outdoorParticlesMat = mat;
      hostGrp.add(pts);
    } else if (mode === "hail") {
      // Glossy faceted 3D IcosahedronGeometry tumbling hailstones (no blocky flat squares)
      const count = 115;
      const base = new THREE.IcosahedronGeometry(0.032, 0);
      const geo = new THREE.InstancedBufferGeometry();
      if (base.index) geo.index = base.index;
      geo.attributes.position = base.attributes.position;
      geo.attributes.normal = base.attributes.normal;
      const offs = new Float32Array(count * 3);
      const speeds = new Float32Array(count);
      const seeds = new Float32Array(count);
      const scales = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        offs[i * 3] = (Math.random() - 0.5) * spanW;
        offs[i * 3 + 1] = 0;
        offs[i * 3 + 2] = -0.08 - Math.random() * 0.22;
        speeds[i] = 1.45 + Math.random() * 0.95;
        seeds[i] = Math.random();
        scales[i] = 0.65 + Math.random() * 0.85;
      }
      geo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offs, 3));
      geo.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speeds, 1));
      geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
      geo.setAttribute("aScale", new THREE.InstancedBufferAttribute(scales, 1));
      base.dispose();

      const mat = new THREE.ShaderMaterial({
        vertexShader: BOOK_HAIL_VERT,
        fragmentShader: BOOK_HAIL_FRAG,
        uniforms: {
          uTime: { value: this.elapsed || 0 },
          uWind: { value: -0.22 },
          uHeight: { value: spanH },
          uOpacity: { value: Math.max(0.32, inten * 0.92) },
        },
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wCx, wCy, -0.26);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.userData.ignoreRaycast = true;
      mesh.userData.isFX = true;
      this.outdoorParticles = mesh;
      this.outdoorParticlesMat = mat;
      hostGrp.add(mesh);
    }
  }

  _makePageEdgeTexture() {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const g = cv.getContext("2d");
    g.fillStyle = "#e6dac2";
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const n = Math.sin(y * 1.73) * 0.5 + Math.sin(y * 4.91) * 0.35 + Math.sin(y * 0.42) * 0.15;
      const v = Math.round(218 + n * 18);
      g.fillStyle = `rgb(${v},${v - 11},${v - 27})`;
      g.fillRect(0, y, 256, 1);
    }
    // Very faint vertical deckle variation
    for (let x = 0; x < 256; x += 6) {
      g.fillStyle = x % 12 === 0 ? "rgba(70,48,26,0.035)" : "rgba(255,250,238,0.04)";
      g.fillRect(x, 0, 3, 256);
    }
    const tx = this._trackTex(new THREE.CanvasTexture(cv));
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = THREE.RepeatWrapping;
    tx.wrapT = THREE.ClampToEdgeWrapping;
    tx.anisotropy = Math.min(8, this.maxAniso);
    return tx;
  }

  _makeHeadbandTexture() {
    const cv = document.createElement("canvas");
    cv.width = 96;
    cv.height = 24;
    const g = cv.getContext("2d");
    for (let x = 0; x < 96; x += 8) {
      g.fillStyle = (x / 8) % 2 === 0 ? "#8a2b2b" : "#ede2c8";
      g.fillRect(x, 0, 8, 24);
    }
    const tx = this._trackTex(new THREE.CanvasTexture(cv));
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  _createBookPageMaterial(mainTex, bleedTex, sideVal) {
    const uniforms = {
      uSide: { value: sideVal },
      uBleedTex: { value: bleedTex },
      uBleedAmt: { value: this.getPaperDef().bleed },
      uPaperTex: { value: this.curPaperTex || this.whiteTex },
      uHasPaperTex: { value: this.curPaperTex ? 1.0 : 0.0 },
      uAged: { value: this.settings.book_condition === "aged" ? 1.0 : 0.0 },
      uGutterAO: { value: 0.28 },
      uFlipShadow: { value: 0.0 },
      uDarkInk: { value: this.getPaperDef().id === "night_ink" ? 1.0 : 0.0 },
    };

    const mat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mainTex,
      bumpMap: this._getPaperMicroBumpTex(),
      bumpScale: 0.012,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.FrontSide,
    }));
    mat.customProgramCacheKey = () => `sanctuary_page_pbr_v2_${sideVal < 0 ? "L" : "R"}`;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>
        uniform float uSide;
        uniform sampler2D uBleedTex;
        uniform float uBleedAmt;
        uniform sampler2D uPaperTex;
        uniform float uHasPaperTex;
        uniform float uAged;
        uniform float uGutterAO;
        uniform float uFlipShadow;
        uniform float uDarkInk;
        float sbHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 pUv = vMapUv;
        float vGut = uSide < 0.0 ? (1.0 - pUv.x) : pUv.x;

        // Subtle physical paper grain texture (or micro-fiber noise)
        if (uHasPaperTex > 0.5) {
          vec3 grainS = texture2D(uPaperTex, pUv).rgb;
          float gLum = dot(grainS, vec3(0.299, 0.587, 0.114));
          vec3 normGrain = clamp(grainS / max(0.35, gLum) * (0.94 + gLum * 0.11), 0.78, 1.10);
          diffuseColor.rgb *= mix(vec3(1.0), normGrain, 0.42);
        } else {
          float pn = sbHash21(floor(pUv * vec2(660.0, 900.0)));
          diffuseColor.rgb *= (0.972 + 0.042 * pn);
        }

        // Authentic verso bleed-through (mirrored reverse page ghost)
        if (uBleedAmt > 0.005) {
          vec2 revUv = vec2(1.0 - pUv.x, pUv.y);
          vec3 revS = texture2D(uBleedTex, revUv).rgb;
          float revLum = dot(revS, vec3(0.299, 0.587, 0.114));
          float ghost = smoothstep(0.84, 0.25, revLum);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.83, 0.79, 0.72), ghost * uBleedAmt);
        }

        // Aged patina: warm sepia margins + organic circular foxing specks
        if (uAged > 0.01 && uDarkInk < 0.5) {
          float edgeDist = min(min(pUv.x, 1.0 - pUv.x), min(pUv.y, 1.0 - pUv.y));
          float edgeWear = 1.0 - smoothstep(0.0, 0.20, edgeDist);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.87, 0.72), (0.24 + 0.42 * edgeWear) * uAged);
          vec2 fCell = pUv * vec2(26.0, 36.0);
          vec2 fId = floor(fCell);
          vec2 fLocal = fract(fCell) - vec2(0.5);
          float rnd = sbHash21(fId);
          float rnd2 = sbHash21(fId + vec2(13.7, 7.1));
          vec2 ctr = vec2(rnd - 0.5, rnd2 - 0.5) * 0.48;
          float dotMask = smoothstep(0.28, 0.04, length(fLocal - ctr)) * step(0.90, rnd) * smoothstep(0.05, 0.45, edgeWear);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.21, 0.09), dotMask * 0.28 * uAged);
        }

        // Soft curved spine gutter ambient occlusion + gentle arch directional shading + turning-leaf shadow
        float gutterRamp = smoothstep(0.0, 0.155, vGut);
        float gShade = mix(1.0 - uGutterAO, 1.0, pow(gutterRamp, 0.65));
        float archSlope = uSide < 0.0 ? (0.985 + 0.03 * sin(vGut * 3.14159)) : (0.97 + 0.03 * cos(vGut * 3.14159));
        float fShade = 1.0 - uFlipShadow * (1.0 - smoothstep(0.0, 0.50, vGut)) * 0.42;
        diffuseColor.rgb *= (gShade * archSlope * fShade);
        `
      );
    };

    return { mat, uniforms };
  }

  _buildBookRig() {
    if (this.bookRoot) this.scene.remove(this.bookRoot);
    this.bookRoot = new THREE.Group();
    this.bookRoot.name = "open_hardcover_book";
    this.bookRoot.position.set(0, 0.0, BOOK_Z);
    this.scene.add(this.bookRoot);

    const tb = this.texBank || {};

    // Hardcover Leather Boards resting strictly flush at y = 0.000..0.032
    const boardMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x4a2022),
      map: tb.leatherAlb || null,
      normalMap: tb.leatherNrm || null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.78,
      metalness: 0.06,
    }));

    const boardW = BOOK_PW + BOARD_PAD_X;
    const boardD = BOOK_PH + BOARD_PAD_Z * 2;
    const spineHalf = 0.09;
    const leafBoardW = boardW - spineHalf;
    // Separate boardL [-boardW, -0.09], boardR [+0.09, +boardW], and spineBridge [-0.09, +0.09] cleanly (ZERO coplanar Z-fighting!)
    this.boardL = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(leafBoardW, BOARD_T, boardD)), boardMat);
    this.boardL.position.set(-(spineHalf + leafBoardW * 0.5), BOARD_T * 0.5, 0);
    this.boardL.castShadow = true;
    this.boardL.receiveShadow = true;

    this.boardR = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(leafBoardW, BOARD_T, boardD)), boardMat);
    this.boardR.position.set(+(spineHalf + leafBoardW * 0.5), BOARD_T * 0.5, 0);
    this.boardR.castShadow = true;
    this.boardR.receiveShadow = true;

    // Central spine bridge sitting y = 0.002..0.026 (0.002 bottom clearance from y = 0 so zero coplanar faces fight)
    this.spineBridge = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(spineHalf * 2.0, 0.024, boardD + 0.01)), boardMat);
    this.spineBridge.position.set(0, 0.014, 0);
    this.spineBridge.castShadow = true;
    this.spineBridge.receiveShadow = true;

    this.bookRoot.add(this.boardL, this.boardR, this.spineBridge);

    // Optional real-cover dust jacket folded edge flaps (0.002 bottom clearance from y = 0)
    const djMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: this.coverTex ? 0xffffff : 0x5a3222,
      map: this.coverTex || null,
      roughness: 0.56,
      metalness: 0.04,
    }));
    const flapH = BOARD_T + 0.004;
    const flapGeo = this._trackGeo(new THREE.BoxGeometry(0.055, flapH, boardD + 0.018));
    this.jacketFlapL = new THREE.Mesh(flapGeo, djMat);
    this.jacketFlapL.position.set(-boardW + 0.015, 0.002 + flapH * 0.5, 0);
    this.jacketFlapL.castShadow = true;
    this.jacketFlapL.receiveShadow = true;

    this.jacketFlapR = new THREE.Mesh(flapGeo, djMat);
    this.jacketFlapR.position.set(boardW - 0.015, 0.002 + flapH * 0.5, 0);
    this.jacketFlapR.castShadow = true;
    this.jacketFlapR.receiveShadow = true;
    this.bookRoot.add(this.jacketFlapL, this.jacketFlapR);

    // Sculpted layered page-block edge skirts
    const edgeTex = this._makePageEdgeTexture();
    this.edgeMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xf4ead8,
      map: edgeTex,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }));

    this.skirtL = new THREE.Mesh(buildPageSkirtsGeometry(-1, this.curArch, this.curTL, this.curGutterY), this.edgeMat);
    this.skirtL.castShadow = true;
    this.skirtL.receiveShadow = true;
    this.skirtR = new THREE.Mesh(buildPageSkirtsGeometry(1, this.curArch, this.curTR, this.curGutterY), this.edgeMat);
    this.skirtR.castShadow = true;
    this.skirtR.receiveShadow = true;
    this.bookRoot.add(this.skirtL, this.skirtR);

    // Woven striped headbands at top & bottom spine (sewn binding)
    const hbMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._makeHeadbandTexture(),
      roughness: 0.82,
      metalness: 0.0,
    }));
    const hbGeo = this._trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12));
    hbGeo.rotateZ(Math.PI / 2);
    this.headbandTop = new THREE.Mesh(hbGeo, hbMat);
    this.headbandTop.position.set(0, this.curGutterY - 0.008, -BOOK_PH * 0.5 - 0.005);
    this.headbandTop.castShadow = true;
    this.headbandBot = new THREE.Mesh(hbGeo, hbMat);
    this.headbandBot.position.set(0, this.curGutterY - 0.008, BOOK_PH * 0.5 + 0.005);
    this.headbandBot.castShadow = true;
    this.bookRoot.add(this.headbandTop, this.headbandBot);

    // 3D draped crimson silk bookmark ribbon resting flush on walnut tabletop
    const ribMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x7d1925,
      roughness: 0.42,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }));
    this.ribbonMesh = new THREE.Mesh(buildSilkRibbonGeometry(this.curGutterY), ribMat);
    this.ribbonMesh.castShadow = true;
    this.ribbonMesh.receiveShadow = true;
    this.bookRoot.add(this.ribbonMesh);

    // High-DPI live canvas textures: crisp mipmapped + 8x aniso on static reading pages, non-mipmapped on transient turn leaves
    this.texL = this._trackTex(new THREE.CanvasTexture(this.canvasL));
    this.texR = this._trackTex(new THREE.CanvasTexture(this.canvasR));
    this.texTurnF = this._trackTex(new THREE.CanvasTexture(this.canvasTurnF));
    this.texTurnB = this._trackTex(new THREE.CanvasTexture(this.canvasTurnB));
    [this.texL, this.texR].forEach((tx) => {
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.generateMipmaps = true;
      tx.minFilter = THREE.LinearMipmapLinearFilter;
      tx.magFilter = THREE.LinearFilter;
      tx.anisotropy = Math.min(8, this.maxAniso || 8);
    });
    [this.texTurnF, this.texTurnB].forEach((tx) => {
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.generateMipmaps = false;
      tx.minFilter = THREE.LinearFilter;
      tx.magFilter = THREE.LinearFilter;
      tx.anisotropy = Math.min(4, this.maxAniso || 4);
    });

    const pL = this._createBookPageMaterial(this.texL, this.texR, -1.0);
    const pR = this._createBookPageMaterial(this.texR, this.texL, 1.0);
    this.matL = pL.mat;
    this.pageUniformsL = pL.uniforms;
    this.matR = pR.mat;
    this.pageUniformsR = pR.uniforms;

    // CPU-baked arched horizontal open pages (receiveShadow only -> zero curved self-shadow acne!)
    this.pageLeftMesh = new THREE.Mesh(buildArchedPageGeometry(-1, this.curArch, this.curTL, this.curGutterY), this.matL);
    this.pageLeftMesh.position.set(-BOOK_PW * 0.5, 0, 0);
    this.pageLeftMesh.userData.side = "left";
    this.pageLeftMesh.receiveShadow = true;
    this.pageLeftMesh.castShadow = false;

    this.pageRightMesh = new THREE.Mesh(buildArchedPageGeometry(1, this.curArch, this.curTR, this.curGutterY), this.matR);
    this.pageRightMesh.position.set(BOOK_PW * 0.5, 0, 0);
    this.pageRightMesh.userData.side = "right";
    this.pageRightMesh.receiveShadow = true;
    this.pageRightMesh.castShadow = false;
    this.bookRoot.add(this.pageLeftMesh, this.pageRightMesh);

    // 3D Physics Turning Leaf pivoting around spine (0, gutterY, 0) in tabletop XZ space
    this.turningGroup = new THREE.Group();
    this.turningGroup.position.set(0, this.curGutterY + 0.003, 0);
    this.turningGroup.visible = false;
    this.bookRoot.add(this.turningGroup);

    const turnFrontGeo = this._trackGeo(new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 32, 16));
    turnFrontGeo.rotateX(-Math.PI / 2);
    turnFrontGeo.translate(BOOK_PW * 0.5, 0, 0);

    const turnBackGeo = this._trackGeo(new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 32, 16));
    turnBackGeo.rotateX(-Math.PI / 2);
    turnBackGeo.translate(BOOK_PW * 0.5, 0, 0);
    // Mirror U on back side so when leaf rotates +PI around +Z, text reads left-to-right!
    const bUv = turnBackGeo.attributes.uv;
    for (let i = 0; i < bUv.count; i++) bUv.setX(i, 1.0 - bUv.getX(i));
    bUv.needsUpdate = true;

    this.turningFrontMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.texTurnF,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }));
    this.turningBackMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.texTurnB,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.BackSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }));
    this.turningFrontMesh = new THREE.Mesh(turnFrontGeo, this.turningFrontMat);
    this.turningFrontMesh.castShadow = true;
    this.turningFrontMesh.receiveShadow = true;
    this.turningBackMesh = new THREE.Mesh(turnBackGeo, this.turningBackMat);
    // Front face casts leaf shadow; back face offset slightly to eliminate coplanar shadow-acne & Z-fighting
    this.turningBackMesh.castShadow = false;
    this.turningBackMesh.receiveShadow = true;
    this.turningGroup.add(this.turningFrontMesh, this.turningBackMesh);
  }

  _rebuildBookContour() {
    if (!this.pageLeftMesh || !this.pageRightMesh) return;
    updateArchedPageVertices(this.pageLeftMesh.geometry, -1, this.curArch, this.curTL, this.curGutterY);
    updateArchedPageVertices(this.pageRightMesh.geometry, 1, this.curArch, this.curTR, this.curGutterY);

    if (this.skirtL) {
      this.skirtL.geometry.dispose();
      this.skirtL.geometry = buildPageSkirtsGeometry(-1, this.curArch, this.curTL, this.curGutterY);
    }
    if (this.skirtR) {
      this.skirtR.geometry.dispose();
      this.skirtR.geometry = buildPageSkirtsGeometry(1, this.curArch, this.curTR, this.curGutterY);
    }
    if (this.ribbonMesh) {
      this.ribbonMesh.geometry.dispose();
      this.ribbonMesh.geometry = buildSilkRibbonGeometry(this.curGutterY);
    }
    if (this.headbandTop) this.headbandTop.position.y = Math.max(BOARD_T + 0.018, this.curGutterY - 0.008);
    if (this.headbandBot) this.headbandBot.position.y = Math.max(BOARD_T + 0.018, this.curGutterY - 0.008);
    if (this.turningGroup) this.turningGroup.position.y = this.curGutterY + 0.003;
  }

  _buildPropsAndPerch() {
    if (this.props3d) {
      this.scene.remove(this.props3d.group);
      this.props3d.dispose();
      this.props3d = null;
    }
    if (this.deskPerch) {
      this.scene.remove(this.deskPerch);
      if (this.deskPerch.userData && this.deskPerch.userData.dispose) this.deskPerch.userData.dispose();
      this.deskPerch = null;
    }

    const enabledSet = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
    this.props3d = buildAllDeskProps3D(enabledSet);
    this.propsGroup = this.props3d.group;
    this.propsGroup.position.set(0, 0, 0);
    this.scene.add(this.propsGroup);
    this.propNodes = this.props3d.nodes;

    this._syncPropVisibility();

    // Dynamic 3D parrot T-perch visible ONLY when pet is enabled and species === "parrot"
    this.deskPerch = buildParrotPerch3D({ height: 0.78, radius: 0.26, barWidth: 0.62 });
    this.deskPerch.name = "desk_parrot_perch";
    const placement = this._getPetSurfacePlacement(this.getSurfDef().id);
    this.deskPerch.position.set(placement.perchX, placement.perchY, placement.perchZ);
    this.deskPerch.visible = (this.settings.pet_enabled !== false && this.settings.pet_species === "parrot");
    this.scene.add(this.deskPerch);

    const surfId = this.getSurfDef().id;
    resetPropLayout(this.props3d.nodes, surfId, this.settings.prop_positions, this._getSurfaceLayout(surfId));
  }

  _buildSeatingRig() {
    if (this.seatRig && this.camera) {
      this.camera.remove(this.seatRig);
    }
    this.seatRig = new THREE.Group();
    this.seatRig.name = "camera_seating_rig";
    this.seatGroups = {};

    const tb = this.texBank || {};
    const markSeatObj = (root) => {
      root.traverse((obj) => {
        if (!obj.userData) obj.userData = {};
        obj.userData.ignoreRaycast = true;
        obj.userData.ignoreGrounding = true;
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
    };

    const oakMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x3b2517,
      map: tb.wAlb || null,
      normalMap: tb.wNrm || null,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.54,
      metalness: 0.04,
    }));
    const darkWalnutMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b2a19,
      map: tb.wAlb || null,
      normalMap: tb.wNrm || null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.42,
      metalness: 0.06,
    }));
    const leatherMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x6b281c,
      map: tb.leatherAlb || null,
      normalMap: tb.leatherNrm || null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.46,
      metalness: 0.04,
    }));
    const brassTackMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd4a955,
      roughness: 0.24,
      metalness: 0.92,
    }));
    const velvetMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x164438,
      roughness: 0.88,
      metalness: 0.04,
    }));
    const sagePillowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xc2bea8,
      map: tb.pillowAlb || null,
      normalMap: tb.pillowNrm || null,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tb.pillowRgh || null,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.30,
    }));
    const bolsterMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xdfd3be,
      map: tb.pillowAlb || null,
      normalMap: tb.pillowNrm || null,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: tb.pillowRgh || null,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.30,
    }));
    const throwMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xa6947c,
      map: tb.duvetAlb || null,
      normalMap: tb.duvetNrm || null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tb.duvetRgh || null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.32,
    }));

    // At z = -2.0, fov = 34 deg, 16:9: halfH = 0.611, halfW = 1.087.
    // Outer lower corners span |x| ~ 0.88..1.25, y ~ -0.50..-0.72 (zero overlap with book/props/toolbar!)

    // 1. CHAIR: upright dark carved oak/walnut straight arm posts (pushed past near plane z <= -2.26)
    const chairG = new THREE.Group();
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.118, 0.072, 0.84)), oakMat);
      arm.position.set(sx * 1.12, -0.585, -2.32);
      arm.rotation.set(0.10, sx * -0.14, 0.0);
      chairG.add(arm);
      const post = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.044, 0.052, 0.34, 12)), oakMat);
      post.position.set(sx * 1.07, -0.74, -2.46);
      chairG.add(post);
      const cap = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.062, 12, 10)), oakMat);
      cap.scale.set(1.0, 0.62, 1.15);
      cap.position.set(sx * 1.07, -0.565, -2.48);
      chairG.add(cap);
    }
    markSeatObj(chairG);
    this.seatRig.add(chairG);
    this.seatGroups.chair = chairG;

    // 2. ARMCHAIR: rolled tufted cognac-burgundy leather wingback armrests with gleaming brass tack studs
    const armG = new THREE.Group();
    for (const sx of [-1, 1]) {
      const roll = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.115, 0.125, 0.88, 20)), leatherMat);
      roll.rotation.set(Math.PI / 2 - 0.08, 0, sx * -0.16);
      roll.position.set(sx * 1.12, -0.625, -2.26);
      armG.add(roll);
      const frontCap = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.118, 18, 14)), leatherMat);
      frontCap.scale.set(1.0, 0.94, 0.72);
      frontCap.position.set(sx * 1.07, -0.615, -2.54);
      armG.add(frontCap);
      const faceBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.17, 0.26, 0.80)), leatherMat);
      faceBase.position.set(sx * 1.15, -0.76, -2.28);
      faceBase.rotation.y = sx * -0.16;
      armG.add(faceBase);
      // Brass upholstery tack stud arc along front face
      for (let i = 0; i < 9; i++) {
        const ang = -0.35 * Math.PI + (i / 8) * 1.45 * Math.PI;
        const stud = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.011, 8, 8)), brassTackMat);
        stud.position.set(
          sx * 1.07 + Math.cos(ang) * 0.094,
          -0.615 + Math.sin(ang) * 0.090,
          -2.615
        );
        armG.add(stud);
      }
    }
    markSeatObj(armG);
    this.seatRig.add(armG);
    this.seatGroups.armchair = armG;

    // 3. ROCKING CHAIR: graceful curved dark-walnut bentwood arms swaying in rhythm (pushed past near plane)
    const rockG = new THREE.Group();
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 1.28, -0.68, -1.98),
        new THREE.Vector3(sx * 1.18, -0.59, -2.20),
        new THREE.Vector3(sx * 1.09, -0.55, -2.38),
        new THREE.Vector3(sx * 1.08, -0.61, -2.50),
        new THREE.Vector3(sx * 1.10, -0.82, -2.44),
      ]);
      const armTube = new THREE.Mesh(this._trackGeo(new THREE.TubeGeometry(curve, 22, 0.048, 12, false)), darkWalnutMat);
      rockG.add(armTube);
      // Delicate turned spindle beneath curved arm
      const spindle = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.020, 0.024, 0.30, 10)), darkWalnutMat);
      spindle.position.set(sx * 1.14, -0.74, -2.28);
      rockG.add(spindle);
    }
    markSeatObj(rockG);
    this.seatRig.add(rockG);
    this.seatGroups.rocking_chair = rockG;

    // 4. SOFA: deep-emerald velvet Chesterfield rolled sofa arms + cream/sage linen throw pillow corners
    const sofaG = new THREE.Group();
    for (const sx of [-1, 1]) {
      const armRoll = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.175, 0.175, 1.04, 20)), velvetMat);
      armRoll.rotation.set(Math.PI / 2 - 0.06, 0, sx * -0.18);
      armRoll.position.set(sx * 1.22, -0.64, -2.24);
      sofaG.add(armRoll);
      const scrollFront = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.168, 0.168, 0.12, 20)), velvetMat);
      scrollFront.rotation.x = Math.PI / 2;
      scrollFront.position.set(sx * 1.17, -0.625, -2.52);
      sofaG.add(scrollFront);
      // Subtle sage/cream throw pillow tucked on outer sofa corner
      const pillow = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.20, 16, 12)), sagePillowMat);
      pillow.scale.set(0.92, 0.94, 0.56);
      pillow.position.set(sx * 1.05, -0.69, -2.32);
      pillow.rotation.set(-0.22, sx * -0.45, sx * 0.36);
      sofaG.add(pillow);
    }
    markSeatObj(sofaG);
    this.seatRig.add(sofaG);
    this.seatGroups.sofa = sofaG;

    // 5. BED: plush superellipsoid rounded pillows (zero SphereGeometry UV poles / pinch spokes!)
    const makeRoundedPillowGeo = (w, h, d) => {
      const geo = new THREE.BoxGeometry(w, h, d, 14, 8, 14);
      const pos = geo.attributes.position;
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const p = 2.6;
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i) / hw;
        const ny = pos.getY(i) / hh;
        const nz = pos.getZ(i) / hd;
        const s = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(ny), p) + Math.pow(Math.abs(nz), p), 1.0 / p);
        const k = s > 1e-5 ? (1.0 / s) : 1.0;
        const px = nx * k;
        const py = ny * k;
        const pz = nz * k;
        // Gentle plump dome thickening toward center
        const centerPlump = 1.0 + 0.14 * (1.0 - Math.min(1.0, px * px * 0.65 + pz * pz * 0.65));
        pos.setXYZ(i, px * hw, py * hh * centerPlump, pz * hd);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return this._trackGeo(geo);
    };
    const bedSeatG = new THREE.Group();
    const pillowGeo = makeRoundedPillowGeo(0.62, 0.24, 0.48);
    const throwGeo = makeRoundedPillowGeo(0.66, 0.18, 0.52);
    for (const sx of [-1, 1]) {
      const pillow = new THREE.Mesh(pillowGeo, bolsterMat);
      pillow.position.set(sx * 1.18, -0.69, -2.44);
      pillow.rotation.set(0.18, sx * -0.30, sx * 0.14);
      bedSeatG.add(pillow);
      const cornerThrow = new THREE.Mesh(throwGeo, throwMat);
      cornerThrow.position.set(sx * 1.32, -0.77, -2.36);
      cornerThrow.rotation.set(0.14, sx * -0.24, sx * 0.10);
      bedSeatG.add(cornerThrow);
    }
    markSeatObj(bedSeatG);
    this.seatRig.add(bedSeatG);
    this.seatGroups.bed = bedSeatG;

    this.camera.add(this.seatRig);
    this._applySeatingVisual();
  }

  _applySeatingVisual() {
    if (!this.seatRig) return;
    // World-space 3D seating worlds (this.seatingWorlds) replace floating camera-glued overlays!
    this.seatRig.visible = false;
  }

  _buildDustMotes() {
    if (this.dustMotes) {
      this.scene.remove(this.dustMotes);
      this.dustMotes.geometry.dispose();
      this.dustMotes.material.dispose();
      this.dustMotes = null;
    }
    this.dustData = [];
    const count = 36;
    const pos = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const al = new Float32Array(count);
    const phSp = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -3.4 + Math.random() * 6.4;
      pos[i * 3 + 1] = 0.40 + Math.random() * 2.35;
      pos[i * 3 + 2] = -3.1 + Math.random() * 4.5;
      sz[i] = 3.2 + Math.random() * 5.6;
      al[i] = 0.09 + Math.random() * 0.17;
      phSp[i * 2] = Math.random() * Math.PI * 2;
      phSp[i * 2 + 1] = 0.22 + Math.random() * 0.28;
    }
    const geo = this._trackGeo(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(al, 1));
    geo.setAttribute("aPhaseSpeed", new THREE.BufferAttribute(phSp, 2));
    const mat = this._trackMat(new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec2 aPhaseSpeed;
        varying float vAlpha;
        uniform float uPixelRatio;
        uniform float uTime;
        void main() {
          vAlpha = aAlpha;
          vec3 p = position;
          p.x += sin(uTime * aPhaseSpeed.y + aPhaseSpeed.x) * 0.22;
          p.y += cos(uTime * aPhaseSpeed.y * 0.8 + aPhaseSpeed.x) * 0.14;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * uPixelRatio * (8.0 / max(2.2, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float soft = exp(-d * d * 12.0) * smoothstep(0.5, 0.1, d);
          gl_FragColor = vec4(1.0, 0.92, 0.78, soft * vAlpha);
        }
      `,
      uniforms: {
        uPixelRatio: { value: this._curDpr || (this.renderer ? this.renderer.getPixelRatio() : 1) },
        uTime: { value: this.elapsed || 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.dustMotes = new THREE.Points(geo, mat);
    this.dustMotes.renderOrder = 4;
    this.scene.add(this.dustMotes);
  }

  _buildPetRig() {
    if (this.petRig) {
      this.scene.remove(this.petRig.group);
      this.petRig.dispose();
      this.petRig = null;
    }

    const placement = this._getPetSurfacePlacement(this.getSurfDef().id);
    const spInit = this.settings.pet_species || "cat";
    const effSize = spInit === "parrot" ? 1.15 : (placement.petSize || 1.55);
    this.petRig = new SanctuaryPetRig({
      mode: "desk3d",
      size: effSize,
      surfaceContext: placement.surfaceContext || null,
      bounds: {
        minX: -4.2,
        maxX: 4.5,
        baseY: placement.petY,
        restX: placement.petX,
        restZ: placement.petZ,
        z: placement.petZ,
        exitOffset: 2.6,
      },
      onGone: () => {
        if (this.deskPerch && this.settings.pet_enabled === false) this.deskPerch.visible = false;
        if (this.active && this.openPopover === "pet") this.renderHud();
      },
    });
    if (typeof this.petRig.setMeta === "function") this.petRig.setMeta(this.meta);
    this._syncPerchAnchor();
    this.scene.add(this.petRig.group);

    if (this.settings.pet_enabled !== false && this.settings.pet_species !== "none") {
      const sp = this.settings.pet_species || "cat";
      this.petRig.configure({
        enabled: true,
        species: sp,
        breed: this.settings.pet_breed || (PET_BREEDS[sp] && PET_BREEDS[sp][0].id) || "ginger_tabby",
        color: this.settings.pet_color || "",
        immediateRest: true,
        startX: sp === "parrot" ? placement.perchX : placement.petX,
        surfaceContext: placement.surfaceContext || null,
      });
      this._syncPerchAnchor();
    }
  }

  _syncPerchAnchor() {
    if (this._inSyncPerchAnchor) return;
    this._inSyncPerchAnchor = true;
    try {
      const isParrot = this.settings.pet_enabled !== false && this.settings.pet_species === "parrot";
      const surfId = this.getSurfDef().id;
      const seatId = this.getSeatDef().id;
      const placement = this._getPetSurfacePlacement(surfId);
      if (this.deskPerch) {
        const parrotLeaving = Boolean(this.petRig && this.petRig.species === "parrot" && this.petRig.state === "leaving");
        this.deskPerch.visible = isParrot || parrotLeaving;
        this.deskPerch.position.set(placement.perchX, placement.perchY, placement.perchZ);
      }
      if (this.petRig) {
        this.petRig.bounds.baseY = placement.petY;
        this.petRig.bounds.restX = placement.petX;
        this.petRig.bounds.restZ = placement.petZ;
        this.petRig.bounds.z = placement.petZ;
        this.petRig.size = isParrot ? 1.15 : (placement.petSize || 1.55);
        if (typeof this.petRig.setFlightObstacles === "function") {
          const obsData = this._collectDesk3DFlightObstacles(surfId, seatId, placement);
          this.petRig.setFlightObstacles(obsData.obstacles, obsData.roomBox);
        }
        if (Array.isArray(placement.perches) && placement.perches.length && typeof this.petRig.setPerchPoints === "function") {
          this.petRig.setPerchPoints(placement.perches);
        }
        if (Array.isArray(placement.perches) && placement.perches[0] && typeof this.petRig.setPerchAnchor === "function") {
          const p0 = placement.perches[0];
          this.petRig.setPerchAnchor(p0.x, p0.barY, p0.z);
        } else if (this.deskPerch && typeof this.petRig.setPerchAnchor === "function") {
          const localBarY = Number(this.deskPerch.userData && this.deskPerch.userData.perchBarY) || 0.78;
          this.petRig.setPerchAnchor(placement.perchX, placement.perchY + localBarY, placement.perchZ + 0.036);
        }
        if (placement.surfaceContext && typeof this.petRig.setSurfaceContext === "function") {
          this.petRig.setSurfaceContext(Object.assign({}, placement.surfaceContext, {
            x: placement.petX,
            z: placement.petZ,
            size: isParrot ? 1.15 : (placement.petSize || 1.55),
          }));
        } else if (!isParrot && this.petRig.state !== "entering" && this.petRig.state !== "leaving" && this.petRig.state !== "gone") {
          this.petRig.x = placement.petX;
          this.petRig.y = placement.petY;
          this.petRig.z = placement.petZ;
          if (typeof this.petRig._applyPoseTexture === "function") this.petRig._applyPoseTexture();
          if (typeof this.petRig._syncPosition === "function") this.petRig._syncPosition();
        }
      }
    } finally {
      this._inSyncPerchAnchor = false;
    }
  }

  _compositeSketchesOnly(side) {
    if (!this.paginator) return;
    const isLeft = side === "left";
    const pageIdx = isLeft ? this.spreadLeftIdx : this.spreadLeftIdx + 1;
    const baseCv = isLeft ? this._baseCanvasL : this._baseCanvasR;
    const dstCv = isLeft ? this.canvasL : this.canvasR;
    const tex = isLeft ? this.texL : this.texR;
    if (!dstCv) return;
    if (dstCv.width !== PAGE_W) dstCv.width = PAGE_W;
    if (dstCv.height !== PAGE_H) dstCv.height = PAGE_H;
    const cachedIdx = isLeft ? this._cachedPageL : this._cachedPageR;
    if (cachedIdx !== pageIdx || baseCv.width !== PAGE_W || baseCv.height !== PAGE_H) {
      this.paginator.renderBasePageToCanvas(pageIdx, baseCv, side);
      if (isLeft) this._cachedPageL = pageIdx;
      else this._cachedPageR = pageIdx;
    }
    const ctx = dstCv.getContext("2d");
    ctx.clearRect(0, 0, PAGE_W, PAGE_H);
    ctx.drawImage(baseCv, 0, 0);
    const strokes = this.sketches[`p_${pageIdx}`] || [];
    const isDarkPaper = this.getPaperDef().id === "night_ink";
    for (const s of strokes) {
      sbDrawFullStroke(ctx, s, isDarkPaper, PAGE_W, PAGE_H, UI_SCALE);
    }
    if (tex) tex.needsUpdate = true;
  }

  _renderSpread() {
    return this._refreshSpreadTextures();
  }

  _cancelPrefetchNextSpread() {
    if (!this._prefetchIdleHandle) return;
    try {
      if (this._prefetchIdleIsRic && typeof cancelIdleCallback === "function") {
        cancelIdleCallback(this._prefetchIdleHandle);
      } else {
        clearTimeout(this._prefetchIdleHandle);
      }
    } catch (err) {
      _logBookCatch("cancelPrefetch", err);
    }
    this._prefetchIdleHandle = 0;
    this._prefetchIdleIsRic = false;
  }

  _schedulePrefetchNextSpread() {
    this._cancelPrefetchNextSpread();
    if (!this.active || !this.paginator || !Array.isArray(this.paginator.pages)) return;
    const nextLeft = this.spreadLeftIdx + 2;
    if (nextLeft >= this.paginator.pages.length) return;
    if (this._preSpreadLeftIdx === nextLeft) return;
    const seq = this._mountSeq;
    const run = () => {
      this._prefetchIdleHandle = 0;
      this._prefetchIdleIsRic = false;
      if (!this.active || seq !== this._mountSeq || !this.paginator || this.flipAnim) return;
      if (nextLeft >= this.paginator.pages.length) return;
      const nextRight = Math.min(this.paginator.pages.length - 1, nextLeft + 1);
      this.paginator.renderBasePageToCanvas(nextLeft, this._preCanvasNextL, "left");
      this.paginator.renderBasePageToCanvas(nextRight, this._preCanvasNextR, "right");
      this._preSpreadLeftIdx = nextLeft;
    };
    if (typeof requestIdleCallback === "function") {
      this._prefetchIdleIsRic = true;
      this._prefetchIdleHandle = requestIdleCallback(run, { timeout: 240 });
    } else {
      this._prefetchIdleIsRic = false;
      this._prefetchIdleHandle = setTimeout(run, 60);
    }
  }

  _refreshSpreadTextures() {
    if (!this.active || !this.paginator || !Array.isArray(this.paginator.pages) || this.paginator.pages.length < 2) return;
    const maxLeft = Math.max(0, this.paginator.pages.length - 2);
    this.spreadLeftIdx = Math.max(0, Math.min(maxLeft, this.spreadLeftIdx - (this.spreadLeftIdx % 2)));
    const leftIdx = this.spreadLeftIdx;
    const rightIdx = Math.min(this.paginator.pages.length - 1, leftIdx + 1);
    if (this._preSpreadLeftIdx === leftIdx && this._preCanvasNextL.width === PAGE_W && this._preCanvasNextR.width === PAGE_W) {
      if (this._baseCanvasL.width !== PAGE_W) this._baseCanvasL.width = PAGE_W;
      if (this._baseCanvasL.height !== PAGE_H) this._baseCanvasL.height = PAGE_H;
      if (this._baseCanvasR.width !== PAGE_W) this._baseCanvasR.width = PAGE_W;
      if (this._baseCanvasR.height !== PAGE_H) this._baseCanvasR.height = PAGE_H;
      this._baseCanvasL.getContext("2d").drawImage(this._preCanvasNextL, 0, 0);
      this._baseCanvasR.getContext("2d").drawImage(this._preCanvasNextR, 0, 0);
    } else {
      this.paginator.renderBasePageToCanvas(leftIdx, this._baseCanvasL, "left");
      this.paginator.renderBasePageToCanvas(rightIdx, this._baseCanvasR, "right");
    }
    this._cachedPageL = leftIdx;
    this._cachedPageR = rightIdx;
    this._compositeSketchesOnly("left");
    this._compositeSketchesOnly("right");

    // Update page-block stack thickness & rebuild CPU arch geometry + skirts + ribbon
    const total = Math.max(2, this.paginator.pages.length);
    const prog = Math.max(0.06, Math.min(0.94, leftIdx / total));
    const maxThick = 0.16;
    this.curTL = Math.max(0.036, prog * maxThick);
    this.curTR = Math.max(0.036, (1.0 - prog) * maxThick);
    this.curGutterY = BOARD_T + Math.min(this.curTL, this.curTR) * 0.52;
    this._rebuildBookContour();
    this._markShadowsDirty(2);
    this._schedulePrefetchNextSpread();

    if (this.app && this.book) {
      const chIdx = (this.paginator.pages[leftIdx] && this.paginator.pages[leftIdx].chIdx) || 0;
      this.app.ipc("save_progress", {
        book_id: this.book.id,
        progress: Number((leftIdx / Math.max(1, total - 2)).toFixed(4)),
        chapter: chIdx,
        page: Math.max(1, leftIdx + 1),
        total_pages: total,
        scroll_ratio: 0,
        session_secs: 0,
        pages_delta: 1,
      });
    }
  }

  _syncBookStyle() {
    const sewn = this.settings.book_binding !== "glued";
    const aged = this.settings.book_condition === "aged";
    const jacket = this.settings.book_cover_style !== "regular";
    const pd = this.getPaperDef();

    this.curArch = sewn ? 0.13 : 0.21;
    const gAO = sewn ? 0.24 : 0.36;
    const paperVal = this.curPaperTex || this.whiteTex;
    const hasPaperVal = this.curPaperTex ? 1.0 : 0.0;

    [this.pageUniformsL, this.pageUniformsR].forEach((u) => {
      if (!u) return;
      u.uGutterAO.value = gAO;
      u.uAged.value = aged ? 1.0 : 0.0;
      u.uBleedAmt.value = pd.bleed;
      u.uDarkInk.value = pd.id === "night_ink" ? 1.0 : 0.0;
      u.uPaperTex.value = paperVal;
      u.uHasPaperTex.value = hasPaperVal;
    });

    if (this.jacketFlapL) this.jacketFlapL.visible = jacket;
    if (this.jacketFlapR) this.jacketFlapR.visible = jacket;
    if (this.headbandTop) this.headbandTop.visible = sewn;
    if (this.headbandBot) this.headbandBot.visible = sewn;
    if (this.edgeMat) {
      this.edgeMat.color.set(pd.id === "night_ink" ? "#454a54" : (aged ? "#d4b888" : "#f5ece0"));
    }

    this._rebuildBookContour();
    this._markShadowsDirty(2);
  }

  _applyFastColorTint() {
    // O(1) zero-hitch material tint update for live color picker dragging (zero wall/world geometry rebuild!)
    const intDef = this.getInteriorDef();
    const wallHex = (this.settings.wall_color || "").trim() || intDef.wall;
    const woodHex = (this.settings.wood_color || "").trim() || intDef.wood;
    const baseWall = new THREE.Color(intDef.wall || "#4b382a");
    const targetWall = new THREE.Color(wallHex);
    if (this.wallMat) {
      const rr = baseWall.r > 0.06 ? Math.min(2.2, targetWall.r / baseWall.r) : (0.5 + targetWall.r);
      const rg = baseWall.g > 0.06 ? Math.min(2.2, targetWall.g / baseWall.g) : (0.5 + targetWall.g);
      const rb = baseWall.b > 0.06 ? Math.min(2.2, targetWall.b / baseWall.b) : (0.5 + targetWall.b);
      this.wallMat.color.setRGB(rr, rg, rb);
    }
    const wCol = new THREE.Color(woodHex);
    if (this.woodTrimMat) this.woodTrimMat.color.copy(wCol).multiplyScalar(0.88);
    if (this._headboardWoodMat) this._headboardWoodMat.color.copy(wCol);
    if (this._nsWalnutMat) this._nsWalnutMat.color.copy(wCol).lerp(new THREE.Color(0xffffff), 0.25);
    if (this._nsTrimMat) this._nsTrimMat.color.copy(wCol).multiplyScalar(0.66);
    if (this._seatShared) {
      if (this._seatShared.woodMat) this._seatShared.woodMat.color.copy(wCol).lerp(new THREE.Color(0xffffff), 0.12);
      if (this._seatShared.darkWoodMat) this._seatShared.darkWoodMat.color.copy(wCol).multiplyScalar(0.68);
    }
    if (this.surfaceMats && this.surfaceMats.desk) {
      this.surfaceMats.desk.color.copy(new THREE.Color(0xffffff)).lerp(wCol, 0.35);
    }
  }

  _applyLighting() {
    const bright = Math.max(0.4, Math.min(1.45, Number(this.settings.light_level ?? 1.0)));
    const win = this.settings.light_window || "warm";
    const intDef = this.getInteriorDef();
    const enabled = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
    const hasFire = this.settings.light_fire !== false;

    const winPreset = {
      warm:  { key: "#ffe8c6", kI: 1.72, hemiSky: "#d8dfed", hI: 0.54, wc: "#ffe6ba", wa: 0.34, ambTint: "#f2e6d6" },
      sun:   { key: "#fff5dc", kI: 2.30, hemiSky: "#e4edff", hI: 0.68, wc: "#fff8e2", wa: 0.58, ambTint: "#fbf4e6" },
      rain:  { key: "#b8cfe8", kI: 1.60, hemiSky: "#b8cae0", hI: 0.54, wc: "#a8c0dc", wa: 0.44, ambTint: "#c8d6e8" },
      storm: { key: "#88a4c8", kI: 1.12, hemiSky: "#8498b8", hI: 0.40, wc: "#7892b4", wa: 0.36, ambTint: "#a6b8d2" },
      hail:  { key: "#a8c0d8", kI: 1.42, hemiSky: "#a6bcd4", hI: 0.48, wc: "#9cb8d4", wa: 0.40, ambTint: "#bdd0e4" },
      snow:  { key: "#d4e4fa", kI: 1.85, hemiSky: "#c4d8f4", hI: 0.52, wc: "#d8e8ff", wa: 0.58, ambTint: "#cad8ec" },
      night: { key: "#506ba0", kI: 0.68, hemiSky: "#445880", hI: 0.28, wc: "#48629c", wa: 0.26, ambTint: "#7c92ba" },
    };
    const wp = winPreset[win] || winPreset.warm;
    this._winPresetCur = wp;

    if (this.ambientLight) {
      this.ambientLight.color.set(wp.ambTint);
      this.ambientLight.intensity = (win === "night" ? 0.20 : 0.36) * bright;
    }
    if (this.hemiLight) {
      this.hemiLight.color.set(wp.hemiSky);
      this.hemiLight.intensity = (wp.hI + 0.10) * bright;
    }
    if (this.keyLight) {
      this.keyLight.color.set(wp.key);
      this.keyLight.intensity = wp.kI * bright;
      this._baseKeyIntensity = wp.kI * bright;
      this._baseKeyColor = new THREE.Color(wp.key);
    }
    if (this.hearthLight) {
      this.hearthLight.visible = hasFire;
      this.hearthLight.intensity = hasFire ? (1.4 * bright) : 0.0;
    }
    if (this.fillLight) {
      this.fillLight.intensity = 0.44 * bright;
    }
    if (this.bounceLight) {
      this.bounceLight.color.set(wp.ambTint);
      this.bounceLight.intensity = (win === "night" ? 0.24 : 0.48) * bright;
    }
    if (this.wallWashLight) {
      this.wallWashLight.color.copy(new THREE.Color(0xffdfba)).lerp(new THREE.Color(wp.ambTint), 0.30);
      this.wallWashLight.intensity = (win === "night" ? 0.68 : 1.35) * bright;
    }

    // Tint desk wood & rebuild procedural wall textures ONLY when interior theme or committed wall/wood colors change
    const tintCol = new THREE.Color(intDef.tint);
    if (this.surfaceMats.desk) {
      this.surfaceMats.desk.color.copy(new THREE.Color(0xffffff)).lerp(tintCol, 0.38);
    }
    const intKey = `${intDef.id}:${this.settings.wall_color || ""}:${this.settings.wood_color || ""}`;
    if (this._lastBuiltInteriorKey !== intKey) {
      const prevIntId = (this._lastBuiltInteriorKey || "").split(":")[0];
      this._lastBuiltInteriorKey = intKey;
      this._buildBackWallAndWindow();
      if (prevIntId && prevIntId !== intDef.id) {
        this._buildSeatingWorlds();
      } else {
        this._applyFastColorTint();
      }
      if (this._headboardWoodMat) {
        this._headboardWoodMat.color.set(this.settings.wood_color || intDef.wood);
      }
      if (this._loadedVistaInteriorId !== intDef.id) {
        this._loadInteriorVistaTex(intDef.id, this._mountSeq);
      }
      this._markShadowsDirty(2);
    }
    if (this.wallMat) {
      this.wallMat.color.setHex(0xffffff);
    }
    if (this.woodTrimMat) {
      this.woodTrimMat.color.set(this.settings.wood_color || intDef.wood).multiplyScalar(0.88);
    }
    if (this.sunbeamMats && this.sunbeamMats.length) {
      const beamOpMap = { sun: 0.095, warm: 0.068, snow: 0.052, rain: 0.032, hail: 0.030, storm: 0.022, night: 0.038 };
      const bOp = (beamOpMap[win] ?? 0.06) * bright;
      this._baseBeamOpacity = bOp;
      this.sunbeamMats.forEach((bm) => {
        bm.uniforms.uColor.value.set(wp.wc);
        bm.uniforms.uOpacity.value = bOp;
      });
    }

    // Ensure prop lights obey visibility & smooth fade via updateDeskProps3D
    if (this.props3d && this.props3d.lights) {
      const lights = this.props3d.lights;
      const ps = this.settings.prop_states || {};
      if (lights.candle) {
        if (!enabled.has("candle")) lights.candle.visible = false;
        else if (ps.candle_lit !== false) lights.candle.visible = true;
      }
      if (lights.lampada) {
        if (!enabled.has("lampada")) lights.lampada.visible = false;
        else if (ps.lampada_lit !== false) lights.lampada.visible = true;
      }
      if (lights.lamp) {
        if (!enabled.has("lamp")) lights.lamp.visible = false;
        else if (this.settings.light_lamp !== false && ps.lamp_on !== false) lights.lamp.visible = true;
      }
    }

    if (this.petRig && typeof this.petRig.setLighting === "function") {
      const pa = this._petLightArg;
      const surfNow = this.getSurfDef().id;
      pa.ambientGain = (surfNow === "on_bed" ? 0.54 : 0.58) * bright;
      pa.ambientTint = wp.ambTint || "#e8e4de";
      pa.fireColor = "#ff9b48";
      pa.fireAmt = hasFire ? 0.42 : 0.08;
      pa.winColor = wp.wc;
      pa.winAmt = wp.wa * 0.85;
      this.petRig.setLighting(pa);
    }

    const mMap = { warm: 0, sun: 1, rain: 2, storm: 3, snow: 4, night: 5, hail: 6 };
    const modeNum = mMap[win] ?? 0;
    const wInten = Number(this.settings.weather_intensity ?? 0.65);
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uMode.value = modeNum;
      this.outdoorMat.uniforms.uIntensity.value = wInten;
    }
    if (this.outdoorGlassMat) {
      this.outdoorGlassMat.uniforms.uMode.value = modeNum;
      this.outdoorGlassMat.uniforms.uIntensity.value = wInten;
    }
    this._rebuildOutdoorParticles();
    if (this.outdoorParticlesMat && this.outdoorParticlesMat.uniforms && this.outdoorParticlesMat.uniforms.uOpacity) {
      const scale = win === "snow" ? 0.88 : (win === "hail" ? 0.92 : 0.72);
      this.outdoorParticlesMat.uniforms.uOpacity.value = Math.max(0.20, wInten * scale);
    }
  }

  _syncAudio(forceStart) {
    if (!window.STORM_SANCTUARY_AUDIO) return;
    const enabledItems = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS;
    window.STORM_SANCTUARY_AUDIO.setAmbient({
      enabled: this.settings.sound_enabled !== false,
      volume: Number(this.settings.ambient_volume ?? 0.55),
      fire: this.settings.light_fire !== false,
      windowMode: this.settings.light_window || "warm",
      weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
      seating: this.settings.seating || "armchair",
      hasPocketWatch: enabledItems.includes("pocket_watch"),
      forceStart: Boolean(forceStart),
    });
  }

  turnPage(dir) {
    if (!this.paginator || this.flipAnim) return;
    this._userNavigated = true;
    const targetLeft = this.spreadLeftIdx + (dir > 0 ? 2 : -2);
    if (dir > 0 && typeof this.paginator.ensurePaginatedUpTo === "function") {
      this.paginator.ensurePaginatedUpTo(targetLeft + 2);
    }
    const total = this.paginator.pages.length;
    if (targetLeft < 0 || targetLeft >= total) return;

    if (dir > 0) {
      this.paginator.renderPageToCanvas(this.spreadLeftIdx + 1, this.canvasTurnF, "right", this.sketches[`p_${this.spreadLeftIdx + 1}`] || []);
      if (this._preSpreadLeftIdx === targetLeft && this._preCanvasNextL.width === PAGE_W && this._preCanvasNextR.width === PAGE_W) {
        if (this.canvasTurnB.width !== PAGE_W) this.canvasTurnB.width = PAGE_W;
        if (this.canvasTurnB.height !== PAGE_H) this.canvasTurnB.height = PAGE_H;
        const gB = this.canvasTurnB.getContext("2d");
        gB.clearRect(0, 0, PAGE_W, PAGE_H);
        gB.drawImage(this._preCanvasNextL, 0, 0);
        this.paginator._drawSketches(gB, this.sketches[`p_${targetLeft}`] || []);

        if (this.canvasR.width !== PAGE_W) this.canvasR.width = PAGE_W;
        if (this.canvasR.height !== PAGE_H) this.canvasR.height = PAGE_H;
        const gR = this.canvasR.getContext("2d");
        gR.clearRect(0, 0, PAGE_W, PAGE_H);
        gR.drawImage(this._preCanvasNextR, 0, 0);
        this.paginator._drawSketches(gR, this.sketches[`p_${targetLeft + 1}`] || []);
      } else {
        this.paginator.renderPageToCanvas(targetLeft, this.canvasTurnB, "left", this.sketches[`p_${targetLeft}`] || []);
        this.paginator.renderPageToCanvas(targetLeft + 1, this.canvasR, "right", this.sketches[`p_${targetLeft + 1}`] || []);
      }
      this.texR.needsUpdate = true;
    } else {
      this.paginator.renderPageToCanvas(targetLeft + 1, this.canvasTurnF, "right", this.sketches[`p_${targetLeft + 1}`] || []);
      this.paginator.renderPageToCanvas(this.spreadLeftIdx, this.canvasTurnB, "left", this.sketches[`p_${this.spreadLeftIdx}`] || []);
      this.paginator.renderPageToCanvas(targetLeft, this.canvasL, "left", this.sketches[`p_${targetLeft}`] || []);
      this.texL.needsUpdate = true;
    }
    this.texTurnF.needsUpdate = true;
    this.texTurnB.needsUpdate = true;
    this.turningGroup.visible = true;
    this._lastTurnT = null;
    this.flipAnim = { dir: dir > 0 ? 1 : -1, t: dir > 0 ? 0.0 : 1.0, targetLeft, frozen: false };
    this._markShadowsDirty(2);
    // Realistic air gust sweeping across candle flame & steam during page flip
    this.pageGustX = dir > 0 ? -1.45 : 1.35;
    this.pageGustZ = 0.25;
    if (this.petRig && typeof this.petRig.triggerAlert === "function") this.petRig.triggerAlert(0.65);
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playPageTurn(dir, this.settings.book_condition || "new");
    }
  }

  previewFlipFrame(progress = 0.42) {
    if (!this.paginator || this.spreadLeftIdx + 3 >= this.paginator.pages.length) return;
    const targetLeft = this.spreadLeftIdx + 2;
    this.paginator.renderPageToCanvas(this.spreadLeftIdx + 1, this.canvasTurnF, "right", this.sketches[`p_${this.spreadLeftIdx + 1}`] || []);
    this.paginator.renderPageToCanvas(targetLeft, this.canvasTurnB, "left", this.sketches[`p_${targetLeft}`] || []);
    this.paginator.renderPageToCanvas(targetLeft + 1, this.canvasR, "right", this.sketches[`p_${targetLeft + 1}`] || []);
    this.texR.needsUpdate = true;
    this.texTurnF.needsUpdate = true;
    this.texTurnB.needsUpdate = true;
    this.turningGroup.visible = true;
    this._lastTurnT = null;
    this.flipAnim = { dir: 1, t: Math.max(0.05, Math.min(0.95, progress)), targetLeft, frozen: true };
    this._applyTurnMesh(this.flipAnim.t);
  }

  _applyTurnMesh(t) {
    if (this._lastTurnT !== null && Math.abs(t - this._lastTurnT) < 0.0004) return;
    this._lastTurnT = t;
    // Rotate +PI around +Z: (x > 0, y = 0) arcs UP through +Y at t = 0.5 and lands at (-x, y = 0) at t = 1.0
    const theta = Math.PI * t;
    this.turningGroup.rotation.z = theta;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const fPos = this.turningFrontMesh.geometry.attributes.position;
    const bPos = this.turningBackMesh.geometry.attributes.position;
    const dirSign = (this.flipAnim && this.flipAnim.dir < 0) ? -1.0 : 1.0;
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i);
      const s = clamp01(x / BOOK_PW);
      // Matches exact right page height at t=0, trails naturally opposite travel direction at t=0.5, lands exact on left page at t=1
      const stackLift = ((1.0 - t) * (BOARD_T + this.curTR - this.curGutterY)
                       + t * (BOARD_T + this.curTL - this.curGutterY)) * Math.pow(s, 0.45);
      const ly = (stackLift + bookArchY(s, this.curArch)) * cosT - Math.pow(s, 1.55) * 0.28 * sinT * dirSign;
      fPos.setY(i, ly);
      bPos.setY(i, ly - 0.006);
    }
    fPos.needsUpdate = true;
    bPos.needsUpdate = true;
    this.turningFrontMesh.geometry.computeVertexNormals();
    const fNrm = this.turningFrontMesh.geometry.attributes.normal;
    const bNrm = this.turningBackMesh.geometry.attributes.normal;
    if (fNrm && bNrm && fNrm.array.length === bNrm.array.length) {
      const fa = fNrm.array;
      const ba = bNrm.array;
      for (let i = 0; i < fa.length; i++) ba[i] = fa[i];
      bNrm.needsUpdate = true;
    } else {
      this.turningBackMesh.geometry.computeVertexNormals();
    }
    if (this.pageUniformsL) this.pageUniformsL.uFlipShadow.value = t > 0.5 ? sinT : 0.0;
    if (this.pageUniformsR) this.pageUniformsR.uFlipShadow.value = t <= 0.5 ? sinT : 0.0;
  }

  setZoom(nextZoom) {
    this.zoom = Math.max(0.55, Math.min(1.80, Number(nextZoom) || 1.0));
    if (this.zoom <= 1.02) { this.panX = 0; this.panY = 0; }
    this.settings.book_zoom = this.zoom;
    this.app && this.app.updateSanctuarySettings({ book_zoom: this.zoom }, true);
    const pct = `${Math.round(this.zoom * 100)}%`;
    const zp = this.hudLayer && this.hudLayer.querySelector("#sancZoomPct");
    if (zp) zp.textContent = pct;
    const zp2 = this.hudLayer && this.hudLayer.querySelector("#sbToolZoomPct");
    if (zp2) zp2.textContent = pct;
  }

  _computeCalibratedCameraTarget(outPos, outLook, rockSway = 0, breathY = 0, bounceDipY = 0) {
    const surf = this.getSurfDef();
    const seat = this.getSeatDef();
    const posOff = seat.posOffset || [0, 0, 0];
    const lookOff = seat.lookOffset || [0, 0, 0];
    const camViewId = this.settings.camera_view || "standard";
    const camViewDef = CAMERA_VIEWS.find((v) => v.id === camViewId) || CAMERA_VIEWS[1];
    const aspect = (this.camera && this.camera.aspect) ? this.camera.aspect : 1.6;
    const narrowScale = aspect < 1.35 ? Math.min(2.15, 1.35 / Math.max(0.45, aspect)) : 1.0;
    const narrowFovBoost = narrowScale > 1.0 ? Math.min(16, (narrowScale - 1.0) * 14) : 0.0;
    const narrowDistScale = narrowScale > 1.0 ? Math.pow(narrowScale, 0.58) : 1.0;

    if (this.viewMode === "window") {
      const wc = this._getWindowLookCamera();
      outPos.copy(wc.pos);
      outLook.copy(wc.look);
      return CAM_FOV;
    }

    let vpX; let vpY; let vpZ;
    let vlX; let vlY; let vlZ;
    let baseFov;
    const bookOffX = (surf.id === "side_table" && seat.id === "window_seat") ? 0.40 : 0.0;

    if (surf.camBase) {
      // Exact calibrated base camera for on_bed & in_hands, scaled smoothly across wide/standard/closeup/top presets
      const bp = surf.camBase.pos;
      const bl = surf.camBase.look;
      baseFov = surf.camBase.fov || 32;
      vlX = bl[0] + bookOffX;
      vlY = bl[1];
      vlZ = bl[2];
      let ox = bp[0] - bl[0];
      let oy = bp[1] - bl[1];
      let oz = bp[2] - bl[2];
      if (camViewId === "wide") {
        ox *= 1.18; oy *= 1.18; oz *= 1.22; baseFov += 3;
      } else if (camViewId === "closeup") {
        ox *= 0.72; oy *= 0.72; oz *= 0.72; baseFov -= 2;
      } else if (camViewId === "top") {
        oy *= 1.32; oz *= 0.34;
      }
      vpX = vlX + ox;
      vpY = vlY + oy;
      vpZ = vlZ + oz;
    } else {
      const distMul = Number(surf.camDistMul) || 1.0;
      const vp = camViewDef.pos;
      const vl = camViewDef.look;
      baseFov = camViewDef.fov || CAM_FOV;
      vlX = vl[0] + bookOffX;
      vlY = vl[1];
      vlZ = vl[2];
      vpX = vlX + (vp[0] - vl[0]) * distMul;
      vpY = vlY + (vp[1] - vl[1]) * distMul;
      vpZ = vlZ + (vp[2] - vl[2]) * distMul;
    }

    const effZoom = Math.max(0.55, Math.min(1.80, Number(this.zoom) || 1.0));
    const distFactor = Math.pow(effZoom, -0.82) * narrowDistScale;
    this._tmpOffset.set(
      (vpX - vlX) * distFactor,
      Math.max(1.15, (vpY - vlY) * distFactor),
      Math.max(0.55, (vpZ - vlZ) * distFactor)
    );
    const seatScale = Math.max(0.15, 1.0 - Math.max(0, effZoom - 1.0) * 0.85);
    outLook.set(
      vlX + this.panX + lookOff[0] * seatScale,
      vlY + lookOff[1] * seatScale + bounceDipY * 0.22 + rockSway * 1.1,
      vlZ + this.panY + lookOff[2] * seatScale
    );
    outPos.copy(outLook).add(this._tmpOffset);
    outPos.x += posOff[0] * seatScale + this.mouseNdc.x * 0.045 * seatScale + rockSway * 0.45;
    outPos.y += posOff[1] * seatScale + this.mouseNdc.y * 0.025 * seatScale + breathY + bounceDipY + Math.abs(rockSway) * 0.35;
    outPos.z += posOff[2] * seatScale + rockSway * 1.45;

    return Math.max(24, Math.min(54, baseFov + (seat.fovDelta || 0) * 0.6 + narrowFovBoost));
  }

  _snapCameraToTarget() {
    if (!this.camera) return;
    const targetFov = this._computeCalibratedCameraTarget(this._tmpCamPos, this._tmpCamLook, 0, 0, 0);
    this.camera.fov = targetFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this._tmpCamPos);
    this._tmpLookCur.copy(this._tmpCamLook);
    this.camera.lookAt(this._tmpLookCur);
  }

  setCameraView(viewId) {
    const def = CAMERA_VIEWS.find((v) => v.id === viewId) || CAMERA_VIEWS[1];
    this.settings.camera_view = def.id;
    this.viewMode = "book";
    this.panX = 0;
    this.panY = 0;
    this.app && this.app.updateSanctuarySettings({ camera_view: def.id }, true);
    this.renderHud();
  }

  cycleCameraView() {
    const idx = CAMERA_VIEWS.findIndex((v) => v.id === (this.settings.camera_view || "standard"));
    const next = CAMERA_VIEWS[(idx + 1 + CAMERA_VIEWS.length) % CAMERA_VIEWS.length];
    this.setCameraView(next.id);
  }

  setPropState(key, val) {
    if (!this.settings.prop_states || typeof this.settings.prop_states !== "object") {
      this.settings.prop_states = {};
    }
    this.settings.prop_states[key] = val;
    const patch = { prop_states: Object.assign({}, this.settings.prop_states) };
    if (key === "lamp_on") {
      this.settings.light_lamp = Boolean(val);
      patch.light_lamp = Boolean(val);
    }
    this._syncPropVisibility();
    this._applyLighting();
    this._syncAudio(false);
    this.app && this.app.updateSanctuarySettings(patch, true);
    if (this.openPopover === "props") this._updatePropsHudInPlace();
    else this.renderHud();
  }

  togglePropState(key, defVal = true) {
    const ps = this.settings.prop_states || {};
    const cur = (typeof ps[key] === "boolean") ? ps[key] : defVal;
    this.setPropState(key, !cur);
  }

  waterPlants() {
    this.waterPulse = 1.0;
    if (window.STORM_SANCTUARY_AUDIO && typeof window.STORM_SANCTUARY_AUDIO.playPropPlace === "function") {
      window.STORM_SANCTUARY_AUDIO.playPropPlace("glass");
    }
  }

  clearCurrentSpreadNotes() {
    const kL = `p_${this.spreadLeftIdx}`;
    const kR = `p_${this.spreadLeftIdx + 1}`;
    if ((this.sketches[kL] && this.sketches[kL].length) || (this.sketches[kR] && this.sketches[kR].length)) {
      this._pushUndo();
      delete this.sketches[kL];
      delete this.sketches[kR];
      this._compositeSketchesOnly("left");
      this._compositeSketchesOnly("right");
      this._scheduleSaveSketches();
    }
  }

  getGroundingAudit() {
    const surfaceId = this.getSurfDef().id;
    const layout = this._getSurfaceLayout(surfaceId);
    const placement = this._getPetSurfacePlacement(surfaceId);
    const props = {};
    const propZones = {};
    const checks = [];
    if (this.propNodes) {
      this.propNodes.forEach((node, id) => {
        if (node && node.grp && node.grp.visible) {
          const minY = computeSolidMinY(node.grp);
          const zn = findSupportZone(node.grp.position.x, node.grp.position.z, layout.zones);
          const expectedY = (node.phys && Number.isFinite(node.phys.surfaceY))
            ? node.phys.surfaceY
            : (zn && Number.isFinite(zn.surfaceY) ? zn.surfaceY : 0.0);
          props[id] = minY;
          propZones[id] = expectedY;
          if (typeof minY === "number") checks.push(Math.abs(minY - expectedY) <= 0.015);
        }
      });
    }
    const bookMinY = computeSolidMinY(this.bookRoot);
    const perchMinY = (this.deskPerch && this.deskPerch.visible) ? computeSolidMinY(this.deskPerch) : null;
    const pet = (this.petRig && typeof this.petRig.getGroundingInfo === "function" && this.petRig.group && this.petRig.group.visible)
      ? this.petRig.getGroundingInfo()
      : null;

    if (surfaceId !== "in_hands" && typeof bookMinY === "number") checks.push(Math.abs(bookMinY) <= 0.015);
    if (typeof perchMinY === "number") checks.push(Math.abs(perchMinY - placement.perchY) <= 0.015);
    if (pet && pet.species !== "parrot" && typeof pet.bottomWorldY === "number") {
      checks.push(Math.abs(pet.bottomWorldY - placement.petY) <= 0.015);
    }

    return {
      surface: surfaceId,
      bookRoot: bookMinY,
      props,
      propZones,
      deskPerch: perchMinY,
      pet,
      allGrounded: checks.every(Boolean),
    };
  }

  getPhysicsAudit() {
    const surfId = this.getSurfDef().id;
    const layout = this._getSurfaceLayout(surfId);
    const propAudit = this.props3d
      ? auditPropOverlaps(this.props3d.nodes, layout)
      : { ok: true, overlaps: [], outOfBounds: [], groundingDeltas: {} };
    const cNode = this.propNodes && this.propNodes.get("candle");
    const lNode = this.propNodes && this.propNodes.get("lampada");
    const pet = (this.petRig && typeof this.petRig.getGroundingInfo === "function" && this.petRig.group && this.petRig.group.visible)
      ? this.petRig.getGroundingInfo()
      : null;
    return {
      surface: surfId,
      seat: this.getSeatDef().id,
      propAudit,
      flameTilt: {
        candle: cNode && cNode.phys ? [Number(cNode.phys.tiltX.toFixed(4)), Number(cNode.phys.tiltZ.toFixed(4))] : [0, 0],
        lampada: lNode && lNode.phys ? [Number(lNode.phys.tiltX.toFixed(4)), Number(lNode.phys.tiltZ.toFixed(4))] : [0, 0],
      },
      grounding: this.getGroundingAudit(),
      pet,
      petState: (this.petRig && typeof this.petRig.getDebugState === "function") ? this.petRig.getDebugState() : null,
      pageGust: [Number(this.pageGustX.toFixed(4)), Number(this.pageGustZ.toFixed(4))],
    };
  }

  _scheduleSaveSketches() {
    if (this._saveSketchTimer) clearTimeout(this._saveSketchTimer);
    this._saveSketchTimer = setTimeout(() => this.flushSketchesNow(), 350);
  }

  flushSketchesNow() {
    if (!this.book) return;
    if (this._saveSketchTimer) { clearTimeout(this._saveSketchTimer); this._saveSketchTimer = 0; }
    const tok = window.STORM_APP && window.STORM_APP.getSessionToken ? window.STORM_APP.getSessionToken() : "";
    const headers = { "Content-Type": "application/json" };
    if (tok) headers["X-Storm-Token"] = tok;
    fetch(`/api/book/${encodeURIComponent(this.book.id)}/sketches`, {
      method: "POST",
      headers,
      body: JSON.stringify(this.sketches),
    }).catch((e) => _logBookCatch("flushSketchesNow", e));
  }

  _pushUndo() {
    this.undoStack.push(JSON.stringify(this.sketches));
    if (this.undoStack.length > 24) this.undoStack.shift();
    this.redoStack = [];
  }

  undoSketch() {
    if (!this.undoStack.length) return;
    this.redoStack.push(JSON.stringify(this.sketches));
    this.sketches = JSON.parse(this.undoStack.pop());
    this._compositeSketchesOnly("left");
    this._compositeSketchesOnly("right");
    this._scheduleSaveSketches();
  }

  redoSketch() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify(this.sketches));
    this.sketches = JSON.parse(this.redoStack.pop());
    this._compositeSketchesOnly("left");
    this._compositeSketchesOnly("right");
    this._scheduleSaveSketches();
  }

  _updateMagnifier(ev) {
    if (!this.magnifierOn || !this.magEl || !this.magCanvas || !this.renderer) {
      if (this.magEl) this.magEl.classList.add("hidden");
      return;
    }
    const rect = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this._refreshCachedRect();
    const cx = ev.clientX - rect.left;
    const cy = ev.clientY - rect.top;
    this.magEl.style.left = `${cx - 105}px`;
    this.magEl.style.top = `${cy - 105}px`;
    this.magEl.classList.remove("hidden");

    const gl = this.renderer.domElement;
    const sx = (cx / Math.max(1, rect.width)) * gl.width;
    const sy = (cy / Math.max(1, rect.height)) * gl.height;
    const g = this.magCanvas.getContext("2d");
    const zoom = 2.15;
    const sw = 210 / zoom;
    const sh = 210 / zoom;
    g.clearRect(0, 0, 210, 210);
    g.save();
    g.beginPath();
    g.arc(105, 105, 98, 0, Math.PI * 2);
    g.clip();
    // On-demand render right before readback so preserveDrawingBuffer stays false
    if (this.scene && this.camera && !this._contextLost) {
      this.renderer.render(this.scene, this.camera);
    }
    g.drawImage(gl, sx - sw * 0.5, sy - sh * 0.5, sw, sh, 0, 0, 210, 210);
    const sheen = g.createRadialGradient(70, 60, 4, 105, 105, 104);
    sheen.addColorStop(0.0, "rgba(255,255,255,0.22)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0.0)");
    sheen.addColorStop(1.0, "rgba(30,22,12,0.22)");
    g.fillStyle = sheen;
    g.fillRect(0, 0, 210, 210);
    g.restore();
  }

  animate() {
    return this._loop();
  }

  _loop() {
    if (!this.active || this._paused || !this.renderer || !this.scene || !this.camera) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(() => this._loop());
    if (document.hidden || this._contextLost) return;
    const nowPerf = performance.now();
    if (this._lastFrameTs > 0) {
      const fMs = Math.min(80, Math.max(4, nowPerf - this._lastFrameTs));
      this._avgFrameMs = this._avgFrameMs * 0.92 + fMs * 0.08;
      this._dprCheckCount++;
      if (this._dprCheckCount >= 45 && this.renderer) {
        this._dprCheckCount = 0;
        let nextDpr = this._curDpr;
        if (this._avgFrameMs > 20.5 && this._curDpr > 0.85) {
          nextDpr = Math.max(0.85, Number((this._curDpr - 0.15).toFixed(2)));
        } else if (this._avgFrameMs < 13.5 && this._curDpr < this._dprCap) {
          nextDpr = Math.min(this._dprCap, Number((this._curDpr + 0.10).toFixed(2)));
        }
        if (Math.abs(nextDpr - this._curDpr) > 0.02) {
          this._curDpr = nextDpr;
          this.renderer.setPixelRatio(this._curDpr);
          if (this.dustMotes && this.dustMotes.material && this.dustMotes.material.uniforms) {
            this.dustMotes.material.uniforms.uPixelRatio.value = this._curDpr;
          }
          if (this.outdoorParticlesMat && this.outdoorParticlesMat.uniforms && this.outdoorParticlesMat.uniforms.uPixelRatio) {
            this.outdoorParticlesMat.uniforms.uPixelRatio.value = this._curDpr;
          }
        }
      }
    }
    this._lastFrameTs = nowPerf;

    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    const t = this.elapsed;

    // Storm lightning scheduler
    if (this.settings.light_window === "storm") {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.85 + Math.random() * 0.15;
        this.lightningSeed = Math.random() * 100.0;
        this.lightningTimer = 4.2 + Math.random() * 6.5;
        if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playThunder();
        if (this.petRig && typeof this.petRig.triggerAlert === "function") this.petRig.triggerAlert(0.95);
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 1.9);
    } else {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.0);
    }

    // Smooth low-pass organic firelight (0.9..2.8 Hz, zero harsh high-freq strobing)
    const flick = 0.90 + 0.055 * Math.sin(t * 1.15) + 0.032 * Math.sin(t * 1.95 + 1.4) + 0.018 * Math.sin(t * 2.75 + 2.9);
    const bright = Math.max(0.4, Math.min(1.45, Number(this.settings.light_level ?? 1.0)));

    // Smoothly lerp hearth intensity ON/OFF
    const targetHearth = this.settings.light_fire !== false ? 1.0 : 0.0;
    this._hearthMix += (targetHearth - this._hearthMix) * (1 - Math.exp(-dt * 6.5));

    // Decay tabletop mouse air-wake & page-turn gust smoothly
    this.mouseWorldVx *= Math.exp(-dt * 9.5);
    this.mouseWorldVz *= Math.exp(-dt * 9.5);
    this.pageGustX *= Math.exp(-dt * 4.2);
    this.pageGustZ *= Math.exp(-dt * 4.2);
    const stormDraft = (this.settings.light_window === "storm" || this.settings.light_window === "hail")
      ? (Math.sin(t * 1.9) * 0.55 + Math.sin(t * 4.3) * 0.25) * Number(this.settings.weather_intensity ?? 0.65)
      : 0;

    const inHearth = this.getSeatDef().id === "hearth_rug";
    if (this.hearthLight) {
      this.hearthLight.visible = this._hearthMix > 0.005;
      const baseHI = inHearth ? 2.65 : 1.35;
      this.hearthLight.intensity = (baseHI + 0.42 * (flick - 0.90)) * bright * this._hearthMix;
    }
    if (this.hearthFlameMats && this.hearthFlameMats.length) {
      for (let i = 0; i < this.hearthFlameMats.length; i++) {
        this.hearthFlameMats[i].uniforms.uTime.value = t;
        this.hearthFlameMats[i].uniforms.uFireOn.value = this._hearthMix;
      }
    }
    if (this.hearthEmberMat) {
      this.hearthEmberMat.uniforms.uTime.value = t;
      this.hearthEmberMat.uniforms.uFireOn.value = this._hearthMix;
    }
    if (this.hearthSparkMat) {
      this.hearthSparkMat.uniforms.uTime.value = t;
      this.hearthSparkMat.uniforms.uFireOn.value = this._hearthMix;
    }
    if (this.lightningMat) {
      this.lightningMat.uniforms.uFlash.value = this.settings.light_window === "storm" ? this.lightningFlash : 0.0;
      this.lightningMat.uniforms.uSeed.value = this.lightningSeed;
    }
    if (this.keyLight && typeof this._baseKeyIntensity === "number") {
      this.keyLight.intensity = this._baseKeyIntensity + this.lightningFlash * 2.2;
      if (this._baseKeyColor) {
        this.keyLight.color.copy(this._baseKeyColor).lerp(this._tmpLightningCol, this.lightningFlash * 0.65);
      }
    }
    const parX = ((this.camera ? this.camera.position.x : 0) * -0.0085) + (this.mouseNdc.x * 0.012);
    const parY = ((this.camera ? (this.camera.position.y - 2.2) : 0) * -0.0065) + (this.mouseNdc.y * 0.009);
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uTime.value = t;
      this.outdoorMat.uniforms.uLightning.value = this.lightningFlash;
      this.outdoorMat.uniforms.uParallax.value.set(parX, parY);
    }
    if (this.outdoorGlassMat) {
      this.outdoorGlassMat.uniforms.uTime.value = t;
      this.outdoorGlassMat.uniforms.uLightning.value = this.lightningFlash;
    }
    if (this.outdoorParticlesMat && this.outdoorParticlesMat.uniforms) {
      this.outdoorParticlesMat.uniforms.uTime.value = t;
      if (this.outdoorParticlesMat.uniforms.uLightning) {
        this.outdoorParticlesMat.uniforms.uLightning.value = this.lightningFlash;
      }
    }
    if (this.sunbeamMats && this.sunbeamMats.length) {
      const baseOp = typeof this._baseBeamOpacity === "number" ? this._baseBeamOpacity : 0.06;
      const boost = this.lightningFlash * 0.14;
      for (let i = 0; i < this.sunbeamMats.length; i++) {
        this.sunbeamMats[i].uniforms.uTime.value = t;
        this.sunbeamMats[i].uniforms.uOpacity.value = baseOp + boost;
      }
    }

    // Step 2D rigid-body prop physics & motion/air-draft reactive springs
    const surf = this.getSurfDef();
    if (this.props3d) {
      const activeDrag = (this.propDrag && this.propDrag.moved) ? this.propDrag : null;
      const envDraft = {
        mouseX: this.mouseWorldX,
        mouseZ: this.mouseWorldZ,
        mouseVx: this.mouseWorldVx,
        mouseVz: this.mouseWorldVz,
        gustX: this.pageGustX,
        gustZ: this.pageGustZ,
        stormDraft,
      };
      stepPropPhysics(
        this.props3d.nodes,
        dt,
        this._getSurfaceLayout(surf.id),
        activeDrag,
        (a, b, spd) => {
          if (window.STORM_SANCTUARY_AUDIO) {
            const nodeA = this.propNodes && this.propNodes.get(a);
            const nodeB = this.propNodes && this.propNodes.get(b);
            const mat = (nodeA && nodeA.def && nodeA.def.mat) || (nodeB && nodeB.def && nodeB.def.mat) || "wood";
            window.STORM_SANCTUARY_AUDIO.playPropBump(mat, spd);
          }
        },
        envDraft
      );
      if (this.waterPulse > 0) this.waterPulse = Math.max(0, this.waterPulse - dt * 1.35);
      const psLoop = this.settings.prop_states || {};
      const lampOn = this.settings.light_lamp !== false && psLoop.lamp_on !== false;
      updateDeskProps3D(this.propNodes, t, dt, {
        fireScale: bright,
        lampOn,
        lampScale: lampOn ? bright : 0.0,
        hourglassFlipped: this.hourglassFlipped,
        propStates: psLoop,
        waterPulse: this.waterPulse,
      });
    }

    // Update living pet lighting (zero-GC preallocated _petLightArg, ambientGain 0.54..0.60) & AI
    if (this.petRig) {
      const wp = this._winPresetCur || { wc: "#ffe6ba", wa: 0.36, ambTint: "#f2e6d6" };
      const psPet = this.settings.prop_states || {};
      const itemsPet = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS;
      const candleOn = (itemsPet.includes("candle") && psPet.candle_lit !== false) ||
        (itemsPet.includes("lampada") && psPet.lampada_lit !== false);
      const isBedSurf = surf.id === "on_bed" || (surf.id === "in_hands" && this.getSeatDef().id === "bed");
      const pa = this._petLightArg;
      pa.ambientGain = (isBedSurf ? 0.54 : 0.58) * bright;
      pa.ambientTint = wp.ambTint || "#e8e4de";
      pa.fireColor = "#ff9b42";
      pa.fireAmt = candleOn ? (0.48 * (0.86 + 0.14 * flick)) : 0.12;
      pa.fireDirX = -1.0;
      pa.winColor = wp.wc;
      pa.winAmt = wp.wa * 0.85 + this.lightningFlash * 0.55;
      pa.groundTint = isBedSurf ? "#d6cec0" : (surf.id === "in_hands" ? "#7a6f62" : "#3a2518");
      pa.contactAO = isBedSurf ? 0.44 : 0.40;
      pa.shadowColor = isBedSurf ? "#262c38" : "#120a05";
      pa.shadowOpacity = isBedSurf ? 0.88 : 0.94;
      this.petRig.setLighting(pa);
      this.petRig.update(dt, t);
    }

    // GPU-driven drifting atmospheric dust motes (zero per-frame CPU buffer uploads)
    if (this.dustMotes) {
      this.dustMotes.visible = (this.viewMode !== "window");
      if (this.dustMotes.visible && this.dustMotes.material && this.dustMotes.material.uniforms) {
        this.dustMotes.material.uniforms.uTime.value = t;
      }
    }

    // Subtle in-hands breath lift & tiny wrist micro-roll on lifted book
    if (surf.id === "in_hands" && this.bookRoot) {
      this.bookRoot.position.y = surf.liftY + Math.sin(t * 1.45) * 0.016;
      this.bookRoot.rotation.x = surf.tilt + Math.sin(t * 1.05) * 0.008;
      this.bookRoot.rotation.z = Math.sin(t * 0.72) * 0.006;
    }

    // Calibrated camera rig across all 4 surfaces + 7 seated postures + rocking pendulum + cushion-settle bounce
    const seat = this.getSeatDef();
    const rockFreq = seat.rockFreq > 0 ? seat.rockFreq : 1.15;
    this.rockPhase += dt * rockFreq;
    const rockSway = seat.rockAmp > 0 ? Math.sin(this.rockPhase) * seat.rockAmp : 0;
    const breathY = Math.sin(t * 0.9) * seat.drift * 0.35;

    let bounceDipY = 0;
    if (this.seatBounce > 0.001) {
      this.seatBouncePhase += dt * 11.5;
      bounceDipY = -Math.sin(this.seatBouncePhase) * this.seatBounce * 0.14;
      this.seatBounce *= Math.exp(-dt * 4.8);
    } else {
      this.seatBounce = 0;
      this.seatBouncePhase = 0;
    }

    const targetFov = this._computeCalibratedCameraTarget(this._tmpCamPos, this._tmpCamLook, rockSway, breathY, bounceDipY);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 6.5));
      this.camera.updateProjectionMatrix();
    }

    const lerpK = 1 - Math.exp(-dt * 7.5);
    this.camera.position.lerp(this._tmpCamPos, lerpK);
    this._tmpLookCur.lerp(this._tmpCamLook, lerpK);
    this.camera.lookAt(this._tmpLookCur);

    if (this.rockerFurnitureRig && seat.id === "rocking_chair") {
      this.rockerFurnitureRig.rotation.x = rockSway * 1.15;
    }
    this._updateParrotBubblePosition();

    // Coalesced once-per-RAF hover raycast (skipped while dragging/flipping/panning/drawing)
    if (this._pointerDirty) {
      this._pointerDirty = false;
      if (!this.propDrag && !this.panDrag && !this.drawingState && !this.flipAnim) {
        this._processCoalescedHover();
      }
    }

    // Physics page-flip animation
    if (this.flipAnim && !this.flipAnim.frozen) {
      const spd = 2.15;
      this.flipAnim.t += this.flipAnim.dir * dt * spd;
      if ((this.flipAnim.dir > 0 && this.flipAnim.t >= 1.0) || (this.flipAnim.dir < 0 && this.flipAnim.t <= 0.0)) {
        this.spreadLeftIdx = this.flipAnim.targetLeft;
        this.turningGroup.visible = false;
        this.flipAnim = null;
        if (this.pageUniformsL) this.pageUniformsL.uFlipShadow.value = 0.0;
        if (this.pageUniformsR) this.pageUniformsR.uFlipShadow.value = 0.0;
        this._refreshSpreadTextures();
        this._markShadowsDirty(2);
        this.renderHud();
      } else {
        this._applyTurnMesh(this.flipAnim.t);
      }
    }

    const isParrot = this.settings.pet_enabled !== false && this.settings.pet_species === "parrot";
    if (this.deskPerch) {
      const parrotLeaving = Boolean(this.petRig && this.petRig.species === "parrot" && this.petRig.state === "leaving");
      this.deskPerch.visible = isParrot || parrotLeaving;
    }

    // Dirty-flagged shadow map update (autoUpdate = false -> near-zero idle shadow cost)
    const physMoving = Boolean(this.props3d && typeof this.props3d.isPhysicsSettled === "function" && !this.props3d.isPhysicsSettled());
    if (this._shadowsDirtyFrames > 0 || this.flipAnim || (this.propDrag && this.propDrag.moved) || physMoving) {
      this.renderer.shadowMap.needsUpdate = true;
      if (this._shadowsDirtyFrames > 0) this._shadowsDirtyFrames--;
    }

    this.renderer.render(this.scene, this.camera);
  }

  _processCoalescedHover() {
    if (!this.camera || !this._dom) return;
    const dom = this._dom;
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);

    // Track tabletop mouse world coords & velocity for flame air-wake + pet cursor look
    if (this.raycaster.ray.intersectPlane(this._draftPlane, this._draftHit)) {
      const nowMs = performance.now();
      const dSec = this._lastMouseWorldAt > 0 ? Math.max(0.008, Math.min(0.1, (nowMs - this._lastMouseWorldAt) / 1000)) : 0.016;
      if (this._lastMouseWorldAt > 0) {
        this.mouseWorldVx = Math.max(-10, Math.min(10, (this._draftHit.x - this.mouseWorldX) / dSec));
        this.mouseWorldVz = Math.max(-10, Math.min(10, (this._draftHit.z - this.mouseWorldZ) / dSec));
        const cNode = this.propNodes && this.propNodes.get("candle");
        if (cNode && cNode.grp && cNode.grp.visible && window.STORM_SANCTUARY_AUDIO) {
          const distC = Math.hypot(this._draftHit.x - cNode.grp.position.x, this._draftHit.z - cNode.grp.position.z);
          const spdM = Math.hypot(this.mouseWorldVx, this.mouseWorldVz);
          if (distC < 1.05 && spdM > 2.2) {
            window.STORM_SANCTUARY_AUDIO.playFlameWhoosh(Math.min(1.0, (spdM - 1.5) / 6.0));
          }
        }
      }
      this.mouseWorldX = this._draftHit.x;
      this.mouseWorldZ = this._draftHit.z;
      this._lastMouseWorldAt = nowMs;

      if (this.petRig && typeof this.petRig.setCursorLook === "function" && this.petRig.group.visible) {
        const distP = Math.hypot(this.mouseWorldX - this.petRig.x, this.mouseWorldZ - this.petRig.z);
        const near = Math.max(0, Math.min(1, 1.0 - (distP - 0.8) / 2.6));
        this.petRig.setCursorLook(this.mouseNdc.x, this.mouseNdc.y, near);
      }
    }

    if (this.viewMode === "window") {
      dom.style.cursor = "zoom-out";
      this._showTooltip(
        this.tf("sanc_window_title", "Окно кабинета"),
        this.tf("sanc_window_back_hint", "Клик - вернуться к книге"),
        this._hoverClientX,
        this._hoverClientY
      );
      return;
    }

    if (this.activeTool === "cursor") {
      const ph = this._hitProp(this.raycaster);
      if (ph) {
        dom.style.cursor = "grab";
        const tip = this._getPropTooltipInfo(ph.id);
        this._showTooltip(tip.title, tip.hint, this._hoverClientX, this._hoverClientY);
        return;
      }
      if (this._hitVisiblePet(this.raycaster)) {
        dom.style.cursor = "pointer";
        this._showTooltip(
          this.tf("sanc_pet_title", "Питомец"),
          this.tf("sanc_pet_hint", "Клик - погладить"),
          this._hoverClientX,
          this._hoverClientY
        );
        return;
      }
    }

    const hit = this._hitPage(this.raycaster);
    if (this.activeTool !== "cursor" && hit) {
      this._hideTooltip();
      dom.style.cursor = "crosshair";
    } else if (hit && ((hit.side === "right" && hit.u > 0.62) || (hit.side === "left" && hit.u < 0.38))) {
      this._hideTooltip();
      dom.style.cursor = "pointer";
    } else if (this.activeTool === "cursor" && !hit && this._hitWindow(this.raycaster)) {
      dom.style.cursor = "zoom-in";
      this._showTooltip(
        this.tf("sanc_window_title", "Окно кабинета"),
        this.tf("sanc_window_look_hint", "Клик - посмотреть в окно"),
        this._hoverClientX,
        this._hoverClientY
      );
    } else {
      this._hideTooltip();
      dom.style.cursor = "default";
    }
  }

  _hitPage(rc) {
    if (!this.pageLeftMesh || !this.pageRightMesh) return null;
    const hits = rc.intersectObjects([this.pageLeftMesh, this.pageRightMesh], false);
    if (!hits.length || !hits[0].uv) return null;
    const side = hits[0].object.userData.side;
    return {
      side,
      pageIdx: side === "left" ? this.spreadLeftIdx : this.spreadLeftIdx + 1,
      u: hits[0].uv.x,
      v: 1.0 - hits[0].uv.y,
    };
  }

  _hitProp(rc) {
    if (!this.props3d || !this.props3d.group || !this.propNodes) return null;
    const visChildren = [];
    const ch = this.props3d.group.children;
    for (let i = 0; i < ch.length; i++) {
      if (ch[i] && ch[i].visible) visChildren.push(ch[i]);
    }
    if (!visChildren.length) return null;
    const hits = rc.intersectObjects(visChildren, true);
    for (let i = 0; i < hits.length; i++) {
      let cur = hits[i].object;
      let skip = false;
      let propId = null;
      while (cur && cur !== this.props3d.group) {
        if (!cur.visible) { skip = true; break; }
        const ud = cur.userData || {};
        if (ud.ignoreRaycast || ud.isFX || ud.isContactAO) { skip = true; break; }
        if (!propId && ud.propId) propId = ud.propId;
        cur = cur.parent;
      }
      if (skip || !propId) continue;
      const node = this.propNodes.get(propId);
      if (node && node.grp && node.grp.visible) {
        return { id: propId, node, point: hits[i].point, distance: hits[i].distance };
      }
    }
    return null;
  }

  _collectVisibleRaycastRoots(includeWall = true) {
    const out = [];
    if (this.bookRoot && this.bookRoot.visible) out.push(this.bookRoot);
    if (this.surfaceGroup && this.surfaceGroup.visible) {
      const ch = this.surfaceGroup.children;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i] && ch[i].visible) out.push(ch[i]);
      }
    }
    if (includeWall && this.wallGroup && this.wallGroup.visible) out.push(this.wallGroup);
    return out;
  }

  _hitVisiblePet(rc) {
    if (!this.petRig || typeof this.petRig.hitTest !== "function") return null;
    const petHit = this.petRig.hitTest(rc);
    if (!petHit) return null;
    const petDist = (typeof petHit === "object" && typeof petHit.distance === "number") ? petHit.distance : Infinity;
    if (!Number.isFinite(petDist)) return petHit;
    const roots = this._collectVisibleRaycastRoots(true);
    if (roots.length) {
      const occHits = rc.intersectObjects(roots, true);
      for (let i = 0; i < occHits.length; i++) {
        let cur = occHits[i].object;
        let visible = true;
        let ignore = false;
        while (cur) {
          if (!cur.visible) { visible = false; break; }
          if (cur.userData && (cur.userData.ignoreRaycast || cur.userData.isFX || cur.userData.isContactAO)) {
            ignore = true;
            break;
          }
          cur = cur.parent;
        }
        if (!visible || ignore) continue;
        if (occHits[i].distance < petDist - 0.05) return null;
        break;
      }
    }
    return petHit;
  }

  _hitWindow(rc) {
    if (!this.windowHitPlane || !this.wallGroup || !this.wallGroup.visible) return null;
    const hits = rc.intersectObject(this.windowHitPlane, false);
    if (!hits.length) return null;
    const winDist = hits[0].distance;
    const occluders = this._collectVisibleRaycastRoots(false);
    if (occluders.length) {
      const occ = rc.intersectObjects(occluders, true);
      for (let i = 0; i < occ.length; i++) {
        let cur = occ[i].object;
        let vis = true;
        let ign = false;
        while (cur) {
          if (!cur.visible) { vis = false; break; }
          if (cur.userData && (cur.userData.ignoreRaycast || cur.userData.isFX || cur.userData.isContactAO)) {
            ign = true;
            break;
          }
          cur = cur.parent;
        }
        if (!vis || ign) continue;
        if (occ[i].distance < winDist - 0.05) return null;
        break;
      }
    }
    return hits[0];
  }

  bindEvents(dom) {
    this._dom = dom;
    this._onResize = () => {
      if (!this.active || !this.renderer || !this.camera) return;
      const host = this.host || this.container;
      if (!host) return;
      const parent = host.parentElement;
      let rawW = host.clientWidth || 0;
      let rawH = host.clientHeight || 0;
      if (rawW < 320) rawW = (parent && parent.clientWidth >= 320 ? parent.clientWidth : 0) || (this.container && this.container.clientWidth >= 320 ? this.container.clientWidth : 0) || window.innerWidth || 1280;
      if (rawH < 240) rawH = (parent && parent.clientHeight >= 240 ? parent.clientHeight : 0) || (this.container && this.container.clientHeight >= 240 ? this.container.clientHeight : 0) || (window.innerHeight - 40) || 720;
      const w = Math.max(320, Math.round(rawW));
      const h = Math.max(240, Math.round(rawH));
      this._dprCap = Math.min(window.devicePixelRatio || 1, IS_MOBILE_SANCTUARY ? 1.15 : 1.5);
      this._curDpr = Math.min(this._curDpr || this._dprCap, this._dprCap);
      this.renderer.setPixelRatio(this._curDpr);
      this.renderer.setSize(w, h, false);
      const canvasEl = this.renderer.domElement;
      if (canvasEl) {
        canvasEl.style.width = "100%";
        canvasEl.style.height = "100%";
        canvasEl.style.display = "block";
      }
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this._refreshCachedRect();
      this._positionPopovers();
    };
    window.addEventListener("resize", this._onResize);
    if (typeof ResizeObserver === "function" && (this.host || this.container)) {
      if (this._resizeObs) this._resizeObs.disconnect();
      this._resizeObs = new ResizeObserver(() => this._onResize());
      this._resizeObs.observe(this.host || this.container);
    }

    const updNdc = (ev) => {
      const r = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this._refreshCachedRect();
      this.mouseNdc.x = ((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      this.mouseNdc.y = -((ev.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    };

    this._onPointerDown = (ev) => {
      if (ev.button === 1 || (ev.button === 0 && ev.shiftKey)) {
        this.panDrag = { x: ev.clientX, y: ev.clientY, px: this.panX, py: this.panY };
        return;
      }
      if (ev.button !== 0 || !this.camera) return;
      updNdc(ev);
      if (this.openPopover && this.openPopover !== "toc") {
        this.openPopover = null;
        this.renderHud();
      }
      if (this.viewMode === "window") {
        this.viewMode = "book";
        this._applySeatingVisual();
        this._hideTooltip();
        this.renderHud();
        return;
      }

      if (window.STORM_SANCTUARY_AUDIO) {
        const items = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS;
        window.STORM_SANCTUARY_AUDIO.unlock({
          enabled: this.settings.sound_enabled !== false,
          volume: Number(this.settings.ambient_volume ?? 0.55),
          fire: this.settings.light_fire !== false,
          windowMode: this.settings.light_window || "warm",
          weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
          seating: this.settings.seating || "armchair",
          hasPocketWatch: items.includes("pocket_watch"),
        });
      }

      this.raycaster.setFromCamera(this.mouseNdc, this.camera);

      // Interactive 3D prop drag-and-drop FIRST (props always take priority over occluded/behind pets!)
      if (this.activeTool === "cursor") {
        const ph = this._hitProp(this.raycaster);
        if (ph) {
          this._hideTooltip();
          const px = ph.node.phys ? ph.node.phys.x : ph.node.grp.position.x;
          const pz = ph.node.phys ? ph.node.phys.z : ph.node.grp.position.z;
          const planeY = ph.node.phys ? ph.node.phys.surfaceY : 0.0;
          this._dragPlane.set(this._dragNormal, -planeY);
          let grabOffX = 0;
          let grabOffZ = 0;
          if (this.raycaster.ray.intersectPlane(this._dragPlane, this._dragHit)) {
            grabOffX = px - this._dragHit.x;
            grabOffZ = pz - this._dragHit.z;
          }
          if (ph.id === "lamp" && this.petRig && this.petRig.species === "parrot" && this.petRig.activePerchId === "lamp_crest") {
            this.petRig.flyToNextPerch(0);
          }
          this.propDrag = {
            id: ph.id,
            node: ph.node,
            startX: ev.clientX,
            startY: ev.clientY,
            moved: false,
            targetX: px,
            targetZ: pz,
            planeY,
            grabOffX,
            grabOffZ,
          };
          return;
        }

        // Interactive petting ONLY when no prop was hit AND pet is not occluded behind furniture
        if (this._hitVisiblePet(this.raycaster)) {
          this._hideTooltip();
          this.petRig.stroke(0.18);
          return;
        }
      }

      const hit = this._hitPage(this.raycaster);
      if (!hit) {
        // Direct-mouse click on 3D window opens window look view
        if (this.activeTool === "cursor" && this._hitWindow(this.raycaster)) {
          this.viewMode = "window";
          this._applySeatingVisual();
          this._hideTooltip();
          this.renderHud();
        }
        return;
      }

      if (this.activeTool === "cursor") {
        if (hit.side === "right" && hit.u > 0.62) this.turnPage(1);
        else if (hit.side === "left" && hit.u < 0.38) this.turnPage(-1);
        return;
      }

      if (this.activeTool === "eraser") {
        this._pushUndo();
        this.drawingState = { tool: "eraser", pageIdx: hit.pageIdx, side: hit.side };
        this._eraseAt(hit.pageIdx, hit.u, hit.v, hit.side);
        return;
      }

      this._pushUndo();
      const key = `p_${hit.pageIdx}`;
      if (!this.sketches[key]) this.sketches[key] = [];
      const col = this.activeTool === "highlighter" ? this.markerColor : (this.activeTool === "highlighter2" ? this.marker2Color : this.penColor);
      const wid = this.activeTool.startsWith("highlighter") ? 26 : (this.activeTool === "pencil" ? 3.2 : this.strokeWidth);
      const pt0 = [Number(hit.u.toFixed(4)), Number(hit.v.toFixed(4))];
      const stroke = { tool: this.activeTool, color: col, width: wid, pts: [pt0], vels: [0.25] };
      this.sketches[key].push(stroke);

      const isLeft = hit.side === "left";
      const dstCv = isLeft ? this.canvasL : this.canvasR;
      const tex = isLeft ? this.texL : this.texR;
      const isDarkPaper = this.getPaperDef().id === "night_ink";
      if (this.activeTool.startsWith("highlighter") && dstCv) {
        if (this._preStrokeCanvas.width !== PAGE_W) this._preStrokeCanvas.width = PAGE_W;
        if (this._preStrokeCanvas.height !== PAGE_H) this._preStrokeCanvas.height = PAGE_H;
        const pctx = this._preStrokeCanvas.getContext("2d");
        pctx.clearRect(0, 0, PAGE_W, PAGE_H);
        pctx.drawImage(dstCv, 0, 0);
      }
      if (dstCv) {
        if (tex) {
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
        }
        const ctx = dstCv.getContext("2d");
        sbDrawStrokeSegment(ctx, this.activeTool, col, wid, pt0, pt0, null, 0.25, isDarkPaper, PAGE_W, PAGE_H, UI_SCALE);
        if (tex) tex.needsUpdate = true;
      }
      this.drawingState = {
        tool: this.activeTool,
        pageIdx: hit.pageIdx,
        side: hit.side,
        stroke,
        lastTs: performance.now(),
        lastMid: pt0,
        lastVel: 0.25,
      };
    };

    this._onPointerMove = (ev) => {
      if (!this.camera) return;
      updNdc(ev);
      this._hoverClientX = ev.clientX;
      this._hoverClientY = ev.clientY;
      if (this.magnifierOn) this._updateMagnifier(ev);

      if (this.panDrag) {
        const dx = (ev.clientX - this.panDrag.x) * 0.005 / this.zoom;
        const dy = (ev.clientY - this.panDrag.y) * 0.005 / this.zoom;
        this.panX = Math.max(-2.4, Math.min(2.4, this.panDrag.px - dx));
        this.panY = Math.max(-1.6, Math.min(1.6, this.panDrag.py - dy));
        return;
      }

      if (this.propDrag) {
        const d = this.propDrag;
        if (!d.moved && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) >= 6) {
          d.moved = true;
          this._markShadowsDirty(3);
        }
        if (d.moved) {
          dom.style.cursor = "grabbing";
          this.raycaster.setFromCamera(this.mouseNdc, this.camera);
          this._dragPlane.set(this._dragNormal, -d.planeY);
          if (this.raycaster.ray.intersectPlane(this._dragPlane, this._dragHit)) {
            const candX = this._dragHit.x + d.grabOffX;
            const candZ = this._dragHit.z + d.grabOffZ;
            const layout = this._getSurfaceLayout(this.getSurfDef().id);
            const zn = findSupportZone(candX, candZ, layout.zones);
            if (zn && Number.isFinite(zn.surfaceY) && Math.abs(zn.surfaceY - d.planeY) > 0.01) {
              d.planeY = zn.surfaceY;
              this._dragPlane.set(this._dragNormal, -d.planeY);
              if (this.raycaster.ray.intersectPlane(this._dragPlane, this._dragHit)) {
                d.targetX = this._dragHit.x + d.grabOffX;
                d.targetZ = this._dragHit.z + d.grabOffZ;
              }
            } else {
              d.targetX = candX;
              d.targetZ = candZ;
            }
          }
          if (window.STORM_SANCTUARY_AUDIO) {
            window.STORM_SANCTUARY_AUDIO.playPropSlide(d.node.def.mat);
          }
        }
        return;
      }

      if (this.drawingState) {
        this._hideTooltip();
        this.raycaster.setFromCamera(this.mouseNdc, this.camera);
        const hit = this._hitPage(this.raycaster);
        if (hit && hit.pageIdx === this.drawingState.pageIdx) {
          if (this.drawingState.tool === "eraser") {
            this._eraseAt(hit.pageIdx, hit.u, hit.v, hit.side);
          } else {
            const ds = this.drawingState;
            const pts = ds.stroke.pts;
            const prev = pts[pts.length - 1];
            const dist = Math.hypot(hit.u - prev[0], hit.v - prev[1]);
            if (dist > 0.0025) {
              const nowTs = performance.now();
              const dtMs = Math.max(4, nowTs - (ds.lastTs || nowTs));
              const rawVel = (dist * PAGE_W) / (dtMs * 0.06);
              const vel = Number((ds.lastVel * 0.55 + Math.min(1.6, rawVel) * 0.45).toFixed(3));
              ds.lastTs = nowTs;
              ds.lastVel = vel;
              const pt = [Number(hit.u.toFixed(4)), Number(hit.v.toFixed(4))];
              pts.push(pt);
              if (Array.isArray(ds.stroke.vels)) ds.stroke.vels.push(vel);

              const isLeft = ds.side === "left";
              const dstCv = isLeft ? this.canvasL : this.canvasR;
              const tex = isLeft ? this.texL : this.texR;
              const isDarkPaper = this.getPaperDef().id === "night_ink";
              if (dstCv) {
                const ctx = dstCv.getContext("2d");
                if (ds.tool.startsWith("highlighter")) {
                  ctx.clearRect(0, 0, PAGE_W, PAGE_H);
                  ctx.drawImage(this._preStrokeCanvas, 0, 0);
                  sbDrawFullStroke(ctx, ds.stroke, isDarkPaper, PAGE_W, PAGE_H, UI_SCALE);
                } else {
                  const mid = [(prev[0] + pt[0]) * 0.5, (prev[1] + pt[1]) * 0.5];
                  sbDrawStrokeSegment(
                    ctx, ds.tool, ds.stroke.color, ds.stroke.width,
                    ds.lastMid || prev, prev, pt, vel, isDarkPaper, PAGE_W, PAGE_H, UI_SCALE
                  );
                  ds.lastMid = mid;
                }
                if (tex) tex.needsUpdate = true;
              }
              if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playDrawScratch(ds.tool);
            }
          }
        }
        return;
      }

      // Coalesce hover raycasting cleanly to at most once per RAF frame
      this._pointerDirty = true;
    };

    this._onPointerUp = () => {
      this.panDrag = null;
      if (this.propDrag) {
        const d = this.propDrag;
        this.propDrag = null;
        if (d.moved) {
          const surfId = this.getSurfDef().id;
          if (!this.settings.prop_positions || typeof this.settings.prop_positions !== "object") {
            this.settings.prop_positions = {};
          }
          if (!this.settings.prop_positions[surfId] || typeof this.settings.prop_positions[surfId] !== "object") {
            this.settings.prop_positions[surfId] = {};
          }
          const savedMap = this.settings.prop_positions[surfId];
          if (this.propNodes) {
            this.propNodes.forEach((n, id) => {
              if (!n || !n.grp || !n.grp.visible || !n.phys) return;
              const defCoords = (n.def && n.def.defaults && (
                surfId === "side_table" ? n.def.defaults.side_table
                  : ((surfId === "on_bed" || surfId === "in_hands") ? n.def.defaults.flank : n.def.defaults.desk)
              )) || [n.def.x || 0, n.def.z || 0];
              const nx = Number(n.phys.x.toFixed(3));
              const nz = Number(n.phys.z.toFixed(3));
              const distDef = Math.hypot(nx - defCoords[0], nz - defCoords[1]);
              if (id === d.id || savedMap[id] || distDef > 0.008) {
                savedMap[id] = [nx, nz];
              }
            });
          }
          this.app && this.app.updateSanctuarySettings({ prop_positions: this.settings.prop_positions }, true);
          this._syncPerchAnchor();
          if (window.STORM_SANCTUARY_AUDIO) {
            window.STORM_SANCTUARY_AUDIO.playPropPlace(d.node.def.mat);
          }
          if (this._dom) this._dom.style.cursor = "grab";
        } else {
          const aud = window.STORM_SANCTUARY_AUDIO;
          if (d.id === "hourglass") {
            this.hourglassFlipped = !this.hourglassFlipped;
            if (aud) aud.playPropPlace("glass");
            this.renderHud();
          } else if (d.id === "candle") {
            this.togglePropState("candle_lit", true);
            if (aud) aud.playFlameWhoosh(0.55);
          } else if (d.id === "lampada") {
            this.togglePropState("lampada_lit", true);
            if (aud) aud.playFlameWhoosh(0.50);
          } else if (d.id === "lamp") {
            const curLamp = this.settings.light_lamp !== false && (this.settings.prop_states || {}).lamp_on !== false;
            this.setPropState("lamp_on", !curLamp);
            if (aud) aud.playPropPlace("brass");
          } else if (d.id === "coffee") {
            this.togglePropState("coffee_steam", true);
            if (aud) aud.playPropPlace("ceramic");
          } else if (d.id === "tea") {
            this.togglePropState("tea_steam", true);
            if (aud) aud.playPropPlace("ceramic");
          } else if (d.id === "spectacles") {
            this.togglePropState("glasses_folded", false);
            if (aud) aud.playPropPlace("brass");
          } else if (d.id === "pocket_watch") {
            this.togglePropState("watch_open", true);
            if (aud) aud.playPropPlace("brass");
          } else if (d.id === "inkwell") {
            this.togglePropState("inkwell_dipped", true);
            if (aud) aud.playPropPlace("glass");
          } else if (d.id.startsWith("plant_")) {
            this.waterPlants();
            if (aud) aud.playPropPlace("ceramic");
          }
        }
      }
      if (this.drawingState) {
        const ds = this.drawingState;
        if (ds.tool && ds.tool !== "eraser" && !ds.tool.startsWith("highlighter") && ds.stroke && ds.stroke.pts.length >= 2) {
          const pts = ds.stroke.pts;
          const last = pts[pts.length - 1];
          const isLeft = ds.side === "left";
          const dstCv = isLeft ? this.canvasL : this.canvasR;
          const tex = isLeft ? this.texL : this.texR;
          if (dstCv && ds.lastMid) {
            const ctx = dstCv.getContext("2d");
            sbDrawStrokeSegment(
              ctx, ds.tool, ds.stroke.color, ds.stroke.width,
              ds.lastMid, last, null, ds.lastVel || 0.25, this.getPaperDef().id === "night_ink", PAGE_W, PAGE_H, UI_SCALE
            );
            if (tex) tex.needsUpdate = true;
          }
        }
        const finTex = ds.side === "left" ? this.texL : this.texR;
        if (finTex) {
          finTex.generateMipmaps = true;
          finTex.minFilter = THREE.LinearMipmapLinearFilter;
          finTex.anisotropy = Math.min(8, this.maxAniso || 8);
          finTex.needsUpdate = true;
        }
        this.drawingState = null;
        this._scheduleSaveSketches();
      }
      for (const pageTex of [this.texL, this.texR]) {
        if (pageTex && (!pageTex.generateMipmaps || pageTex.minFilter !== THREE.LinearMipmapLinearFilter)) {
          pageTex.generateMipmaps = true;
          pageTex.minFilter = THREE.LinearMipmapLinearFilter;
          pageTex.anisotropy = Math.min(8, this.maxAniso || 8);
          pageTex.needsUpdate = true;
        }
      }
      this._markShadowsDirty(2);
    };

    this._onWheel = (ev) => {
      if (ev.ctrlKey) {
        ev.preventDefault();
        this.setZoom(this.zoom + (ev.deltaY < 0 ? 0.14 : -0.14));
      } else if (this.activeTool === "cursor" && this.viewMode === "book") {
        if (Math.abs(ev.deltaY) > 16) this.turnPage(ev.deltaY > 0 ? 1 : -1);
      }
    };

    this._onKeyDown = (ev) => {
      if (!this.active) return;
      if (ev.target && /^(input|textarea|select)$/i.test(ev.target.tagName)) return;
      if (ev.ctrlKey && (ev.key === "z" || ev.key === "Z")) {
        ev.preventDefault();
        if (ev.shiftKey) this.redoSketch(); else this.undoSketch();
      } else if (ev.ctrlKey && (ev.key === "y" || ev.key === "Y")) {
        ev.preventDefault();
        this.redoSketch();
      } else if (ev.ctrlKey && (ev.key === "+" || ev.key === "=")) {
        ev.preventDefault();
        this.setZoom(this.zoom + 0.16);
      } else if (ev.ctrlKey && (ev.key === "-" || ev.key === "_")) {
        ev.preventDefault();
        this.setZoom(this.zoom - 0.16);
      } else if (this.viewMode === "book" && (ev.key === "ArrowRight" || ev.key === "PageDown")) {
        this.turnPage(1);
      } else if (this.viewMode === "book" && (ev.key === "ArrowLeft" || ev.key === "PageUp")) {
        this.turnPage(-1);
      }
    };
    window.addEventListener("keydown", this._onKeyDown);
    this._onFirstInteract = () => {
      if (this.settings.sound_enabled !== false && window.STORM_SANCTUARY_AUDIO) {
        const items = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS;
        window.STORM_SANCTUARY_AUDIO.unlock({
          enabled: true,
          volume: Number(this.settings.ambient_volume ?? 0.55),
          fire: this.settings.light_fire !== false,
          windowMode: this.settings.light_window || "warm",
          weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
          seating: this.settings.seating || "armchair",
          hasPocketWatch: items.includes("pocket_watch"),
        });
      }
    };
    window.addEventListener("pointerdown", this._onFirstInteract, { once: true, passive: true });
    window.addEventListener("keydown", this._onFirstInteract, { once: true, passive: true });
    this._onTouchStart = (ev) => {
      if (ev.touches && ev.touches.length === 2) {
        const dx = ev.touches[0].clientX - ev.touches[1].clientX;
        const dy = ev.touches[0].clientY - ev.touches[1].clientY;
        this._pinchDist = Math.hypot(dx, dy);
      }
    };
    this._onTouchMove = (ev) => {
      if (ev.touches && ev.touches.length === 2 && this._pinchDist > 12) {
        ev.preventDefault();
        const dx = ev.touches[0].clientX - ev.touches[1].clientX;
        const dy = ev.touches[0].clientY - ev.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / this._pinchDist;
        this._pinchDist = dist;
        if (Math.abs(ratio - 1.0) > 0.008) {
          this.setZoom(this.zoom * ratio);
        }
      }
    };
    this._onTouchEnd = () => { this._pinchDist = 0; };
    this._onPointerCancel = () => {
      this._pinchDist = 0;
      this.panDrag = null;
      this.propDrag = null;
      if (this.drawingState) {
        const finTex = this.drawingState.side === "left" ? this.texL : this.texR;
        if (finTex) {
          finTex.generateMipmaps = true;
          finTex.minFilter = THREE.LinearMipmapLinearFilter;
          finTex.anisotropy = Math.min(8, this.maxAniso || 8);
          finTex.needsUpdate = true;
        }
        this.drawingState = null;
        this._scheduleSaveSketches();
      }
      for (const pageTex of [this.texL, this.texR]) {
        if (pageTex && (!pageTex.generateMipmaps || pageTex.minFilter !== THREE.LinearMipmapLinearFilter)) {
          pageTex.generateMipmaps = true;
          pageTex.minFilter = THREE.LinearMipmapLinearFilter;
          pageTex.anisotropy = Math.min(8, this.maxAniso || 8);
          pageTex.needsUpdate = true;
        }
      }
      if (this._dom) this._dom.style.cursor = "default";
    };
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointercancel", this._onPointerCancel);
    dom.addEventListener("wheel", this._onWheel, { passive: false });
    dom.addEventListener("touchstart", this._onTouchStart, { passive: true });
    dom.addEventListener("touchmove", this._onTouchMove, { passive: false });
    dom.addEventListener("touchend", this._onTouchEnd, { passive: true });
    dom.addEventListener("touchcancel", this._onTouchEnd, { passive: true });
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerCancel);
  }

  _eraseAt(pageIdx, u, v, side = null) {
    const key = `p_${pageIdx}`;
    const arr = this.sketches[key];
    if (!Array.isArray(arr) || !arr.length) return;
    const before = arr.length;
    this.sketches[key] = arr.filter((s) => !(s.pts || []).some((pt) => Math.hypot(pt[0] - u, pt[1] - v) < 0.045));
    if (this.sketches[key].length !== before) {
      const targetSide = side || (pageIdx === this.spreadLeftIdx ? "left" : "right");
      this._compositeSketchesOnly(targetSide);
      if (!this.drawingState) this._scheduleSaveSketches();
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playDrawScratch("eraser");
    }
  }

  renderHud() {
    if (!this.hudLayer) return;
    const total = this.paginator ? this.paginator.pages.length : 4;
    const dispL = Math.max(0, this.spreadLeftIdx);
    const dispR = Math.min(total - 1, dispL + 1);
    const contentTotal = Math.max(1, total - 3);
    let pageRangeLabel;
    if (dispL === 0) {
      pageRangeLabel = this.t("sanc_cover_spread");
    } else if (dispL === 2) {
      pageRangeLabel = `1 / ${contentTotal}`;
    } else {
      const pL = Math.max(1, dispL - 2);
      const pR = Math.min(contentTotal, Math.max(pL, dispR - 2));
      pageRangeLabel = pL === pR ? `${pL} / ${contentTotal}` : `${pL}-${pR} / ${contentTotal}`;
    }
    const curContentPage = dispL === 0 ? 0 : (dispL === 2 ? 1 : Math.max(1, dispL - 2));

    const enabledItems = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
    const activePlants = Array.isArray(this.settings.plants) ? this.settings.plants : [];
    const ps = this.settings.prop_states || {};
    const soundOn = this.settings.sound_enabled !== false;
    const win = this.settings.light_window || "warm";
    const brightPct = Math.round(Number(this.settings.light_level ?? 1.0) * 100);
    const wiPct = Math.round(Number(this.settings.weather_intensity ?? 0.65) * 100);
    const volPct = Math.round(Number(this.settings.ambient_volume ?? 0.55) * 100);
    const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const petSp = this.settings.pet_species === "dog"
      ? "dog"
      : (this.settings.pet_species === "parrot" ? "parrot" : "cat");
    const breeds = PET_BREEDS[petSp] || PET_BREEDS.cat;
    const activeBreed = breeds.some((b) => b.id === this.settings.pet_breed)
      ? this.settings.pet_breed
      : (breeds[0] ? breeds[0].id : "");
    const intDef = this.getInteriorDef();
    const wallVal = (this.settings.wall_color || "").trim() || intDef.wall;
    const woodVal = (this.settings.wood_color || "").trim() || intDef.wood;
    const camView = CAMERA_VIEWS.find((v) => v.id === (this.settings.camera_view || "standard")) || CAMERA_VIEWS[1];
    const closeSvg = '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg>';

    // Build live interactive action controls for EVERY currently active item on table/desk
    const activeControls = [];
    if (enabledItems.has("candle")) {
      const lit = ps.candle_lit !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${lit ? "active" : ""}" data-sb-act="candle">${this.esc(this.t(lit ? "sanc_act_candle_off" : "sanc_act_candle_on"))}</button>`);
    }
    if (enabledItems.has("lamp")) {
      const on = this.settings.light_lamp !== false && ps.lamp_on !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${on ? "active" : ""}" data-sb-act="lamp">${this.esc(this.t(on ? "sanc_act_lamp_off" : "sanc_act_lamp_on"))}</button>`);
    }
    if (enabledItems.has("lampada")) {
      const lit = ps.lampada_lit !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${lit ? "active" : ""}" data-sb-act="lampada">${this.esc(this.t(lit ? "sanc_act_lampada_off" : "sanc_act_lampada_on"))}</button>`);
    }
    if (enabledItems.has("coffee")) {
      const st = ps.coffee_steam !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${st ? "active" : ""}" data-sb-act="coffee">${this.esc(this.t("sanc_prop_coffee"))}: ${this.esc(this.t(st ? "sanc_act_steam_off" : "sanc_act_steam_on"))}</button>`);
    }
    if (enabledItems.has("tea")) {
      const st = ps.tea_steam !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${st ? "active" : ""}" data-sb-act="tea">${this.esc(this.t("sanc_prop_tea"))}: ${this.esc(this.t(st ? "sanc_act_steam_off" : "sanc_act_steam_on"))}</button>`);
    }
    if (enabledItems.has("spectacles")) {
      const folded = Boolean(ps.glasses_folded);
      activeControls.push(`<button type="button" class="sanc-chip ${!folded ? "active" : ""}" data-sb-act="spectacles">${this.esc(this.t(folded ? "sanc_act_glasses_open" : "sanc_act_glasses_fold"))}</button>`);
    }
    if (enabledItems.has("hourglass")) {
      activeControls.push(`<button type="button" class="sanc-chip" data-sb-act="hourglass">${this.esc(this.t("sanc_act_hourglass_flip"))}</button>`);
    }
    if (enabledItems.has("pocket_watch")) {
      const open = ps.watch_open !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${open ? "active" : ""}" data-sb-act="pocket_watch">${this.esc(this.t(open ? "sanc_act_watch_close" : "sanc_act_watch_open"))}</button>`);
    }
    if (enabledItems.has("inkwell")) {
      const dipped = ps.inkwell_dipped !== false;
      activeControls.push(`<button type="button" class="sanc-chip ${dipped ? "active" : ""}" data-sb-act="inkwell">${this.esc(this.t(dipped ? "sanc_act_quill_rest" : "sanc_act_quill_dip"))}</button>`);
    }
    if (activePlants.length > 0) {
      activeControls.push(`<button type="button" class="sanc-chip active" data-sb-act="water_plants">${this.esc(this.t("sanc_act_water_plants"))}</button>`);
    }

    const nonPlantProps = PROP_DEFS.filter((p) => p.id !== "plant");

    this.hudLayer.innerHTML = `
      <div class="sanc-hud-top">
        <div class="sanc-pill">
          <button class="sanc-btn" id="sbBackShelf" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" stroke="var(--ico-violet)"/><line x1="9" y1="12" x2="20" y2="12" stroke="var(--ico-indigo)"/></svg>
            <span>${this.esc(this.t("sanc_back_shelf_short"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "toc" ? "active" : ""}" id="sbBtnToc" type="button" title="${this.esc(this.t("reader_toc"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6" stroke="var(--ico-sky)"/><line x1="8" y1="12" x2="21" y2="12" stroke="var(--ico-cyan)"/><line x1="8" y1="18" x2="21" y2="18" stroke="var(--ico-sky)"/><circle cx="4" cy="6" r="1.2" fill="var(--ico-violet)" stroke="none"/><circle cx="4" cy="12" r="1.2" fill="var(--ico-violet)" stroke="none"/><circle cx="4" cy="18" r="1.2" fill="var(--ico-violet)" stroke="none"/></svg>
          </button>
          <button class="sanc-btn" id="sbBtn2d" type="button" title="${this.esc(this.t("sanc_open_2d"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><line x1="8" y1="8" x2="16" y2="8" stroke="var(--ico-teal)"/><line x1="8" y1="12" x2="16" y2="12" stroke="var(--ico-indigo)"/><line x1="8" y1="16" x2="13" y2="16" stroke="var(--ico-teal)"/></svg><span>2D</span></button>
          <button class="sanc-btn ${this.viewMode === "window" ? "active" : ""}" id="sbBtnWin" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.22" stroke="var(--ico-sky)"/><line x1="12" y1="3" x2="12" y2="21" stroke="var(--ico-cyan)"/><line x1="3" y1="12" x2="21" y2="12" stroke="var(--ico-cyan)"/></svg>
            <span>${this.esc(this.t(this.viewMode === "window" ? "sanc_back_book" : "sanc_window_view"))}</span>
          </button>
        </div>

        <div class="sanc-pill sanc-title-pill">
          <span class="sanc-book-title">${this.esc(this.book ? this.book.title : "")}</span>
        </div>

        <div class="sanc-pill">
          <button class="sanc-btn ${this.openPopover === "book" ? "active" : ""}" id="sbBtnBook" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4h6A3.5 3.5 0 0 1 12 7.5v13a3 3 0 0 0-3-3H2.5z" fill="var(--ico-violet)" fill-opacity="0.24" stroke="var(--ico-violet)"/><path d="M21.5 4h-6A3.5 3.5 0 0 0 12 7.5v13a3 3 0 0 1 3-3h6.5z" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/></svg>
            <span>${this.esc(this.t("sanc_tab_book"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "seat" ? "active" : ""}" id="sbBtnSeat" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><polyline points="9 21 9 13 15 13 15 21" stroke="var(--ico-amber)"/></svg>
            <span>${this.esc(this.t("sanc_tab_seat"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "props" ? "active" : ""}" id="sbBtnProps" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1" stroke="var(--ico-orange)"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="6" y1="2" x2="6" y2="5" stroke="var(--ico-cyan)"/><line x1="10" y1="2" x2="10" y2="5" stroke="var(--ico-cyan)"/><line x1="14" y1="2" x2="14" y2="5" stroke="var(--ico-cyan)"/></svg>
            <span>${this.esc(this.t("sanc_tab_props"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "atmo" ? "active" : ""}" id="sbBtnAtmo" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" fill="var(--ico-amber)" fill-opacity="0.32" stroke="var(--ico-amber)"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" stroke="var(--ico-orange)"/></svg>
            <span>${this.esc(this.t("sanc_light_btn"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "pet" ? "active" : ""}" id="sbBtnPet" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="18" cy="8" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="20" cy="16" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/></svg>
            <span>${this.esc(this.t("sanc_tab_pet"))}</span>
          </button>
          <button class="sanc-btn sanc-sq-sound ${soundOn ? "" : "muted"}" id="sbBtnSound" type="button" title="${this.esc(this.t(soundOn ? "sanc_sound_on" : "sanc_sound_off"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${soundOn ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" stroke="var(--ico-cyan)"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke="var(--ico-teal)"/>' : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="var(--ico-rose)" fill-opacity="0.20" stroke="var(--ico-rose)"/><line x1="23" y1="9" x2="17" y2="15" stroke="var(--ico-orange)"/><line x1="17" y1="9" x2="23" y2="15" stroke="var(--ico-orange)"/>'}</svg>
          </button>
        </div>
      </div>

      ${this.openPopover === "toc" ? `<div class="sanc-popover sanc-pop-left sanc-toc-pop">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title"><span>${this.esc(this.t("reader_toc"))}</span></div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-toc-list">
            <button type="button" data-toc-page="0">${this.esc(this.t("sanc_cover_spread"))}</button>
            ${((this.content && this.content.chapters) || []).map((c, idx) => `<button type="button" data-toc-ch="${idx}">${this.esc(c.title || `${idx + 1}`)}</button>`).join("")}
          </div>
        </div>
      </div>` : ""}

      ${this.openPopover === "book" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4h6A3.5 3.5 0 0 1 12 7.5v13a3 3 0 0 0-3-3H2.5z" fill="var(--ico-violet)" fill-opacity="0.24" stroke="var(--ico-violet)"/><path d="M21.5 4h-6A3.5 3.5 0 0 0 12 7.5v13a3 3 0 0 1 3-3h6.5z" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/></svg>
            <span>${this.esc(this.t("sanc_tab_book"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_binding_lbl"))}</div>
          <div class="sanc-grid-2">
            <button type="button" class="sanc-chip ${this.settings.book_binding !== "glued" ? "active" : ""}" data-sb-bind="sewn">${this.esc(this.t("sanc_bind_sewn"))}</button>
            <button type="button" class="sanc-chip ${this.settings.book_binding === "glued" ? "active" : ""}" data-sb-bind="glued">${this.esc(this.t("sanc_bind_glued"))}</button>
          </div>
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_cond_lbl"))}</div>
          <div class="sanc-grid-2">
            <button type="button" class="sanc-chip ${this.settings.book_condition !== "aged" ? "active" : ""}" data-sb-cond="new">${this.esc(this.t("sanc_cond_new"))}</button>
            <button type="button" class="sanc-chip ${this.settings.book_condition === "aged" ? "active" : ""}" data-sb-cond="aged">${this.esc(this.t("sanc_cond_aged"))}</button>
          </div>
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_cover_lbl"))}</div>
          <div class="sanc-grid-2">
            <button type="button" class="sanc-chip ${this.settings.book_cover_style !== "regular" ? "active" : ""}" data-sb-cov="dust_jacket">${this.esc(this.t("sanc_cov_jacket"))}</button>
            <button type="button" class="sanc-chip ${this.settings.book_cover_style === "regular" ? "active" : ""}" data-sb-cov="regular">${this.esc(this.t("sanc_cov_regular"))}</button>
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_paper_lbl"))}</div>
          <div class="sanc-paper-grid">
            ${PAPER_STYLES.map((psIt) => `<button type="button" class="sanc-chip ${this.settings.paper_style === psIt.id ? "active" : ""}" data-sb-paper="${psIt.id}">${this.esc(this.t(psIt.nameKey))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_cam_view_lbl"))}</div>
          <div class="sanc-grid-2">
            ${CAMERA_VIEWS.map((cv) => `<button type="button" class="sanc-chip ${camView.id === cv.id ? "active" : ""}" data-sb-camview="${cv.id}">${this.esc(this.t(cv.nameKey))}</button>`).join("")}
          </div>
          <div class="sanc-slider-row">
            <span>${this.esc(this.t("sanc_font_sz"))}</span>
            <input class="st-range" type="range" id="sbFontSz" min="14" max="26" value="${Math.round(this.settings.book_font_size || 18)}"/>
            <span class="tabular">${Math.round(this.settings.book_font_size || 18)}</span>
          </div>
        </div>
      </div>` : ""}

      ${this.openPopover === "seat" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><polyline points="9 21 9 13 15 13 15 21" stroke="var(--ico-amber)"/></svg>
            <span>${this.esc(this.t("sanc_tab_seat"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_seat_lbl"))}</div>
          <div class="sanc-grid-2">
            ${SEATING_OPTIONS.map((s) => `<button type="button" class="sanc-chip ${this.settings.seating === s.id ? "active" : ""}" data-sb-seat="${s.id}">${this.esc(this.t(s.nameKey))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_surf_lbl"))}</div>
          <div class="sanc-grid-2">
            ${SURFACE_OPTIONS.map((s) => `<button type="button" class="sanc-chip ${this.settings.surface === s.id ? "active" : ""}" data-sb-surf="${s.id}">${this.esc(this.t(s.nameKey))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_interior_btn"))}</div>
          <div class="sanc-interior-grid">
            ${INTERIORS.map((it) => `<button type="button" class="sanc-interior-card ${it.id === intDef.id ? "active" : ""}" data-sb-int="${it.id}">
              <span class="sanc-swatches"><i style="background:${it.wall}"></i><i style="background:${it.wood}"></i></span>
              <span>${this.esc(this.t(it.nameKey))}</span>
            </button>`).join("")}
          </div>
          <div class="sanc-color-row">
            <label>${this.esc(this.t("sanc_wall_color"))} <input type="color" id="sbWallColor" value="${wallVal}"/></label>
            <label>${this.esc(this.t("sanc_wood_color"))} <input type="color" id="sbWoodColor" value="${woodVal}"/></label>
            <button type="button" class="sanc-mini-btn" id="sbColorReset">${this.esc(this.t("sanc_color_reset"))}</button>
          </div>
        </div>
      </div>` : ""}

      ${this.openPopover === "props" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1" stroke="var(--ico-orange)"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="6" y1="2" x2="6" y2="5" stroke="var(--ico-cyan)"/><line x1="10" y1="2" x2="10" y2="5" stroke="var(--ico-cyan)"/><line x1="14" y1="2" x2="14" y2="5" stroke="var(--ico-cyan)"/></svg>
            <span>${this.esc(this.t("sanc_tab_props"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_tab_props"))}</div>
          <div class="sanc-prop-grid">
            ${nonPlantProps.map((p) => `<label class="sanc-prop-item"><input type="checkbox" data-sb-prop="${p.id}" ${enabledItems.has(p.id) ? "checked" : ""}/> <span>${this.esc(this.t(p.nameKey))}</span></label>`).join("")}
          </div>
        </div>
        <div class="sanc-section" id="sbActiveControlsWrap" ${activeControls.length ? "" : 'style="display:none"'}>
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_prop_controls_lbl"))}</div>
          <div class="sanc-ctrl-grid" id="sbActiveControlsGrid">${activeControls.join("")}</div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">
            <span>${this.esc(this.t("sanc_plants_lbl"))}</span>
            <span class="tabular" id="sbPlantCounter">${activePlants.length} / 6</span>
          </div>
          <div class="sanc-plant-grid">
            ${PLANT_SPECIES.map((sp) => {
              const on = activePlants.includes(sp.id);
              return `<button type="button" class="sanc-chip ${on ? "active" : ""}" data-sb-plant="${sp.id}">
                <span class="sanc-swatches"><i style="background:${sp.leafColor}"></i><i style="background:${sp.accentColor}"></i></span>
                <span>${this.esc(this.t(sp.nameKey))}</span>
              </button>`;
            }).join("")}
          </div>
          <div class="sanc-tt-hint">${this.esc(this.t("sanc_plants_hint"))}</div>
          <button type="button" class="sanc-mini-btn" id="sbResetProps">${this.esc(this.t("sanc_props_reset"))}</button>
        </div>
      </div>` : ""}

      ${this.openPopover === "atmo" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" fill="var(--ico-amber)" fill-opacity="0.32" stroke="var(--ico-amber)"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" stroke="var(--ico-orange)"/></svg>
            <span>${this.esc(this.t("sanc_light_btn"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-toggle-row">
            <label><input type="checkbox" id="sbChkFire" ${this.settings.light_fire !== false ? "checked" : ""}/> ${this.esc(this.t("sanc_fire_label"))}</label>
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_window_label"))}</div>
          <div class="sanc-grid-3">
            ${["warm", "sun", "rain", "storm", "hail", "snow", "night"].map((w) => `<button type="button" class="sanc-chip ${win === w ? "active" : ""}" data-sb-win="${w}">${this.esc(this.t("sanc_win_" + w))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_brightness"))}</span><input class="st-range" type="range" id="sbBright" min="40" max="145" value="${brightPct}"/><span class="tabular">${brightPct}%</span></div>
          <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_weather_int"))}</span><input class="st-range" type="range" id="sbWInt" min="10" max="100" value="${wiPct}"/><span class="tabular">${wiPct}%</span></div>
          <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_volume"))}</span><input class="st-range" type="range" id="sbVol" min="0" max="100" value="${volPct}"/><span class="tabular">${volPct}%</span></div>
        </div>
      </div>` : ""}

      ${this.openPopover === "pet" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="18" cy="8" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="20" cy="16" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/></svg>
            <span>${this.esc(this.t("sanc_tab_pet"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sb-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-grid-4">
            <button type="button" class="sanc-chip ${petOn && petSp === "cat" ? "active" : ""}" data-sb-petsp="cat">${this.esc(this.t("sanc_pet_cat"))}</button>
            <button type="button" class="sanc-chip ${petOn && petSp === "dog" ? "active" : ""}" data-sb-petsp="dog">${this.esc(this.t("sanc_pet_dog"))}</button>
            <button type="button" class="sanc-chip ${petOn && petSp === "parrot" ? "active" : ""}" data-sb-petsp="parrot">${this.esc(this.t("sanc_pet_parrot"))}</button>
            <button type="button" class="sanc-chip ${!petOn ? "active" : ""}" data-sb-petsp="none">${this.esc(this.t("sanc_pet_remove"))}</button>
          </div>
        </div>
        ${petOn ? `<div class="sanc-section">
          <div class="sanc-pop-sub"><span>${this.esc(this.t("sanc_pet_breed"))}</span><span class="tabular">${breeds.length}</span></div>
          <div class="sanc-plant-grid">
            ${breeds.map((b) => `<button type="button" class="sanc-chip ${activeBreed === b.id ? "active" : ""}" data-sb-breed="${b.id}">${this.esc(this.t(b.nameKey))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          ${petSp === "parrot" ? `<button type="button" class="sanc-chip active" id="sbBtnParrotFly" style="width:100%">${this.esc(this.t("sanc_act_parrot_fly"))}</button>
          ${this._canCurrentParrotTalk() ? `<div class="sanc-parrot-talk">
            <div class="sanc-pop-sub">${this.esc(this.tf("sanc_parrot_quick", "Быстрые фразы"))}</div>
            <div class="sanc-parrot-quick-grid" id="sbParrotQuickGrid"></div>
            <div class="sanc-pop-sub">${this.esc(this.tf("sanc_parrot_talk_lbl", "Говорящий попугай"))}</div>
            <input type="text" id="sbParrotPhrase" maxlength="120" placeholder="${this.esc(this.tf("sanc_parrot_placeholder", "Сказать попугаю..."))}"/>
            <div class="sanc-grid-2">
              <button type="button" class="sanc-chip active" id="sbBtnParrotSpeak">${this.esc(this.tf("sanc_parrot_speak", "Сказать"))}</button>
              <button type="button" class="sanc-chip" id="sbBtnParrotQuote">${this.esc(this.tf("sanc_parrot_quote", "Цитата из книги"))}</button>
            </div>
            <div class="sanc-parrot-mic-row">
              <button type="button" class="sanc-parrot-mic-btn ${this._isParrotMicActive() ? "recording" : ""}" id="sbBtnParrotMic">
                <svg class="storm-ico sanc-ico-inline" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3" fill="var(--ico-violet, var(--ico-accent, #a78bfa))" fill-opacity="0.26" stroke="var(--ico-violet, var(--ico-accent, #a78bfa))"/><path d="M5 10a7 7 0 0 0 14 0" stroke="var(--ico-rose, #f43f5e)"/><line x1="12" y1="17" x2="12" y2="22" stroke="var(--ico-amber, var(--ico-gold, #fbbf24))"/><line x1="8" y1="22" x2="16" y2="22" stroke="var(--ico-amber, var(--ico-gold, #fbbf24))"/></svg>
                <span id="sbParrotMicLbl">${this.esc(this._isParrotMicActive() ? this.tf("sanc_parrot_listening", "Слушаю...") : this.tf("sanc_parrot_listen", "Слушать меня"))}</span>
              </button>
              <button type="button" class="sanc-mini-btn" id="sbBtnParrotMicStop" style="${this._isParrotMicActive() ? "" : "display:none"}">${this.esc(this.tf("sanc_parrot_stop_listen", "Стоп"))}</button>
            </div>
            <div class="sanc-tt-hint" id="sbParrotMicStatus" style="${this._parrotMicStatusMsg ? "" : "display:none"}"></div>
            <p class="sanc-parrot-privacy">${this.esc(this.tf("sanc_parrot_privacy", "Микрофон работает только локально на устройстве"))}</p>
            <div class="sanc-pop-sub">
              <span>${this.esc(this.tf("sanc_parrot_memory", "Память попугая"))}</span>
              <span class="tabular" id="sbParrotMemCount">0</span>
            </div>
            <div class="sanc-grid-2">
              <button type="button" class="sanc-chip" id="sbBtnParrotRemember">${this.esc(this.tf("sanc_parrot_remember", "Запомнить"))}</button>
              <button type="button" class="sanc-chip" id="sbBtnParrotRecall">${this.esc(this.tf("sanc_parrot_recall", "Повторить из памяти"))}</button>
            </div>
            <div class="sanc-parrot-mem-list" id="sbParrotMemList"></div>
            <button type="button" class="sanc-parrot-clear-btn" id="sbBtnParrotClearMem">${this.esc(this.tf("sanc_parrot_clear_mem", "Очистить память"))}</button>
          </div>` : ""}` : ""}
          <div class="sanc-color-row">
            <label>${this.esc(this.t("sanc_pet_color"))} <input type="color" id="sbPetColor" value="${this.settings.pet_color || "#c88a55"}"/></label>
            <button type="button" class="sanc-mini-btn" id="sbPetColorReset">${this.esc(this.t("sanc_color_reset"))}</button>
          </div>
          <div class="sanc-tt-hint">${this.esc(this.t("sanc_pet_hint"))}</div>
        </div>` : ""}
      </div>` : ""}

      ${this.activeTool !== "cursor" && this.activeTool !== "eraser" ? `<div class="sanc-ink-bar">
        ${(this.activeTool.startsWith("highlighter") ? MARKER_COLORS : PEN_COLORS).map((c) => {
          const cur = this.activeTool === "highlighter" ? this.markerColor : (this.activeTool === "highlighter2" ? this.marker2Color : this.penColor);
          return `<button type="button" class="sanc-swatch-dot ${cur === c ? "active" : ""}" style="background:${c}" data-sb-col="${c}"></button>`;
        }).join("")}
      </div>` : ""}

      <div class="sanc-tool-bar">
        <div class="sanc-tool-group">
          <button class="sanc-tool-btn" id="sbFirst" type="button" title="${this.esc(this.t("sanc_page_first"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7" stroke="var(--ico-sky)"/><polyline points="18 17 13 12 18 7" stroke="var(--ico-teal)"/></svg>
          </button>
          <button class="sanc-tool-btn" id="sbPrev" type="button" title="${this.esc(this.t("reader_prev"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" stroke="var(--ico-cyan)"/><line x1="9" y1="12" x2="19" y2="12" stroke="var(--ico-sky)"/></svg>
          </button>
          ${this.pageJumpOpen
            ? `<input type="number" class="sanc-page-jump-inp tabular" id="sbPageJumpInp" min="0" max="${contentTotal}" value="${curContentPage}" title="${this.esc(this.t("sanc_page_jump"))}"/>`
            : `<button class="sanc-page-lbl tabular" id="sbPageLbl" type="button" title="${this.esc(this.t("sanc_page_jump"))}">${this.esc(pageRangeLabel)}</button>`}
          <button class="sanc-tool-btn" id="sbNext" type="button" title="${this.esc(this.t("reader_next"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" stroke="var(--ico-cyan)"/><line x1="5" y1="12" x2="15" y2="12" stroke="var(--ico-sky)"/></svg>
          </button>
          <button class="sanc-tool-btn" id="sbLast" type="button" title="${this.esc(this.t("sanc_page_last"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 17 18 12 13 7" stroke="var(--ico-sky)"/><polyline points="6 17 11 12 6 7" stroke="var(--ico-teal)"/></svg>
          </button>
        </div>

        <div class="sanc-tool-group">
          <button class="sanc-tool-btn ${this.activeTool === "cursor" ? "active" : ""}" data-sb-tool="cursor" type="button" title="${this.esc(this.t("sanc_tool_turn"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l14 9-7 2-3 7-4-18z" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><circle cx="15" cy="15" r="1.3" fill="var(--ico-cyan)" stroke="none"/></svg>
          </button>
          <button class="sanc-tool-btn ${this.activeTool === "pen" ? "active" : ""}" data-sb-tool="pen" type="button" title="${this.esc(this.t("sanc_tool_pen"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z" fill="var(--ico-violet)" fill-opacity="0.26" stroke="var(--ico-violet)"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" fill="var(--ico-indigo)" fill-opacity="0.22" stroke="var(--ico-indigo)"/></svg>
          </button>
          <button class="sanc-tool-btn ${this.activeTool === "pencil" ? "active" : ""}" data-sb-tool="pencil" type="button" title="${this.esc(this.t("sanc_tool_pencil"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" fill="var(--ico-amber)" fill-opacity="0.26" stroke="var(--ico-amber)"/><line x1="15" y1="5" x2="19" y2="9" stroke="var(--ico-orange)"/></svg>
          </button>
          <button class="sanc-tool-btn ${this.activeTool === "highlighter" ? "active" : ""}" data-sb-tool="highlighter" type="button" title="${this.esc(this.t("sanc_tool_marker"))}" style="color:${this.markerColor}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="12" rx="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M8 16h8l-1.5 5h-5z" fill="var(--ico-orange)" fill-opacity="0.30" stroke="var(--ico-orange)"/></svg>
          </button>
          <button class="sanc-tool-btn ${this.activeTool === "highlighter2" ? "active" : ""}" data-sb-tool="highlighter2" type="button" title="${this.esc(this.t("sanc_tool_marker2"))}" style="color:${this.marker2Color}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17L15 7l4 4-10 10H5v-4z" fill="var(--ico-pink)" fill-opacity="0.28" stroke="var(--ico-pink)"/><path d="M13 9l4-4 3 3-4 4" fill="var(--ico-violet)" fill-opacity="0.28" stroke="var(--ico-violet)"/><line x1="4" y1="21" x2="14" y2="21" stroke="var(--ico-amber)"/></svg>
          </button>
          <button class="sanc-tool-btn ${this.activeTool === "eraser" ? "active" : ""}" data-sb-tool="eraser" type="button" title="${this.esc(this.t("sanc_tool_eraser"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7L3 16c-.6-.6-.6-1.5 0-2.1l10-10c.6-.6 1.5-.6 2.1 0l5 5c.6.6.6 1.5 0 2.1L11 20" fill="var(--ico-rose)" fill-opacity="0.24" stroke="var(--ico-rose)"/><line x1="9" y1="10" x2="15" y2="16" stroke="var(--ico-pink)"/></svg>
          </button>
          <button class="sanc-tool-btn" id="sbUndo" type="button" title="${this.esc(this.t("sanc_tool_undo"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" stroke="var(--ico-teal)"/></svg>
          </button>
          <button class="sanc-tool-btn" id="sbClearNotes" type="button" title="${this.esc(this.t("sanc_tool_clear"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" stroke="var(--ico-amber)"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" fill="var(--ico-rose)" fill-opacity="0.24" stroke="var(--ico-rose)"/><path d="M10 11v6M14 11v6" stroke="var(--ico-pink)"/></svg>
          </button>
        </div>

        <div class="sanc-tool-group">
          <button class="sanc-tool-btn ${this.magnifierOn ? "active" : ""}" id="sbMag" type="button" title="${this.esc(this.t("sanc_tool_magnifier"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-orange)" stroke-width="2.2"/></svg>
          </button>
          <button class="sanc-tool-btn" id="sbToolZoomOut" type="button" title="-">-</button>
          <button class="sanc-tool-btn wide tabular" id="sbToolZoomPct" type="button" title="100%">${Math.round(this.zoom * 100)}%</button>
          <button class="sanc-tool-btn" id="sbToolZoomIn" type="button" title="+">+</button>
        </div>
      </div>
    `;

    this._bindHudEvents();
    this._positionPopovers();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => this._positionPopovers());
    }
    if (this._hudResizeObs) {
      this._hudResizeObs.disconnect();
      this._hudResizeObs = null;
    }
    const hudTopEl = this.hudLayer.querySelector(".sanc-hud-top");
    if (typeof ResizeObserver === "function" && hudTopEl) {
      this._hudResizeObs = new ResizeObserver(() => this._positionPopovers());
      this._hudResizeObs.observe(hudTopEl);
    }
  }

  _positionPopovers() {
    if (!this.hudLayer) return;
    const hudTop = this.hudLayer.querySelector(".sanc-hud-top");
    const pop = this.hudLayer.querySelector(".sanc-popover");
    if (!hudTop || !pop) return;
    const hudRect = this.hudLayer.getBoundingClientRect();
    const topRect = hudTop.getBoundingClientRect();
    if (topRect.height > 0) {
      const topPx = Math.max(44, Math.round(topRect.bottom - hudRect.top + 8));
      pop.style.top = `${topPx}px`;
      const availH = (hudRect.height || window.innerHeight) - topPx - 78;
      if (availH >= 140) pop.style.maxHeight = `${Math.round(availH)}px`;
    }
  }

  handleEscape() {
    if (!this.active) return false;
    if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.isListening === "function" && window.STORM_PARROT_MIC.isListening()) {
      this._stopParrotMic(true, "escape");
      return true;
    }
    if (this.pageJumpOpen) {
      this.pageJumpOpen = false;
      this.renderHud();
      return true;
    }
    if (this.openPopover) {
      this.openPopover = null;
      this.renderHud();
      return true;
    }
    if (this.viewMode === "window") {
      this.viewMode = "book";
      this._applySeatingVisual();
      this.renderHud();
      return true;
    }
    if (this.magnifierOn) {
      this.magnifierOn = false;
      if (this.magEl) this.magEl.classList.add("hidden");
      this.renderHud();
      return true;
    }
    this.flushSketchesNow();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookClose();
    const cb = this.onBackToShelf;
    this.unmount();
    if (cb) cb();
    else if (this.app) this.app.openSanctuary();
    return true;
  }

  _bindHudEvents() {
    const q = (id) => this.hudLayer.querySelector(id);
    const togglePop = (p) => { this.openPopover = this.openPopover === p ? null : p; this.renderHud(); };

    this.hudLayer.querySelectorAll("[data-sb-close]").forEach((b) => {
      b.onclick = () => { this.openPopover = null; this.renderHud(); };
    });

    if (q("#sbBackShelf")) q("#sbBackShelf").onclick = () => {
      this.flushSketchesNow();
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookClose();
      const cb = this.onBackToShelf;
      this.unmount();
      if (cb) cb();
      else if (this.app) this.app.openSanctuary();
    };
    if (q("#sbBtnToc")) q("#sbBtnToc").onclick = () => togglePop("toc");
    if (q("#sbBtn2d")) q("#sbBtn2d").onclick = () => {
      const bk = this.book;
      this.flushSketchesNow();
      this.unmount();
      if (bk && this.app) this.app.openClassicBook(bk);
    };
    if (q("#sbBtnWin")) q("#sbBtnWin").onclick = () => {
      this.viewMode = this.viewMode === "window" ? "book" : "window";
      this.openPopover = null;
      this._applySeatingVisual();
      this.renderHud();
    };
    if (q("#sbToolZoomOut")) q("#sbToolZoomOut").onclick = () => this.setZoom(this.zoom - 0.16);
    if (q("#sbToolZoomIn")) q("#sbToolZoomIn").onclick = () => this.setZoom(this.zoom + 0.16);
    if (q("#sbToolZoomPct")) q("#sbToolZoomPct").onclick = () => this.setZoom(1.0);

    if (q("#sbBtnBook")) q("#sbBtnBook").onclick = () => togglePop("book");
    if (q("#sbBtnSeat")) q("#sbBtnSeat").onclick = () => togglePop("seat");
    if (q("#sbBtnProps")) q("#sbBtnProps").onclick = () => togglePop("props");
    if (q("#sbBtnAtmo")) q("#sbBtnAtmo").onclick = () => togglePop("atmo");
    if (q("#sbBtnPet")) q("#sbBtnPet").onclick = () => {
      togglePop("pet");
      if (this.openPopover === "pet") this._syncPetPopover();
    };
    if (q("#sbBtnSound")) q("#sbBtnSound").onclick = () => {
      const next = !(this.settings.sound_enabled !== false);
      this.settings.sound_enabled = next;
      this._syncAudio(next);
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ sound_enabled: next }, true);
    };

    if (q("#sbFirst")) q("#sbFirst").onclick = () => {
      this._userNavigated = true;
      this.spreadLeftIdx = 0;
      this._refreshSpreadTextures();
      this.renderHud();
    };
    if (q("#sbLast")) q("#sbLast").onclick = () => {
      this._userNavigated = true;
      if (this.paginator && typeof this.paginator.ensureAllPaginated === "function") {
        this.paginator.ensureAllPaginated();
      }
      const tot = this.paginator ? this.paginator.pages.length : 2;
      const lastEven = Math.max(0, tot - 2 - ((tot - 2) % 2));
      this.spreadLeftIdx = lastEven;
      this._refreshSpreadTextures();
      this.renderHud();
    };
    if (q("#sbPrev")) q("#sbPrev").onclick = () => this.turnPage(-1);
    if (q("#sbNext")) q("#sbNext").onclick = () => this.turnPage(1);
    if (q("#sbPageLbl")) q("#sbPageLbl").onclick = () => {
      this.pageJumpOpen = true;
      this.renderHud();
      const inp = this.hudLayer.querySelector("#sbPageJumpInp");
      if (inp) { inp.focus(); inp.select(); }
    };
    const jumpInp = q("#sbPageJumpInp");
    if (jumpInp) {
      const commitJump = () => {
        const val = parseInt(jumpInp.value, 10);
        this.pageJumpOpen = false;
        if (Number.isFinite(val) && this.paginator) {
          this._userNavigated = true;
          if (val > 0 && typeof this.paginator.ensurePaginatedUpTo === "function") {
            this.paginator.ensurePaginatedUpTo(val + 4);
          }
          const tot = this.paginator.pages.length;
          if (val <= 0) {
            this.spreadLeftIdx = 0;
          } else {
            const rawIdx = Math.min(tot - 1, Math.max(2, val + 2));
            this.spreadLeftIdx = Math.max(0, Math.min(tot - 2, rawIdx - (rawIdx % 2)));
          }
          this._refreshSpreadTextures();
        }
        this.renderHud();
      };
      jumpInp.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); commitJump(); }
        else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          this.pageJumpOpen = false;
          this.renderHud();
        }
      };
      jumpInp.onblur = () => commitJump();
    }

    if (q("#sbUndo")) q("#sbUndo").onclick = () => this.undoSketch();
    if (q("#sbClearNotes")) q("#sbClearNotes").onclick = () => this.clearCurrentSpreadNotes();
    if (q("#sbMag")) q("#sbMag").onclick = () => {
      this.magnifierOn = !this.magnifierOn;
      if (!this.magnifierOn && this.magEl) this.magEl.classList.add("hidden");
      this.renderHud();
    };

    this.hudLayer.querySelectorAll("[data-sb-tool]").forEach((b) => {
      b.onclick = () => { this.activeTool = b.dataset.sbTool; this.renderHud(); };
    });
    this.hudLayer.querySelectorAll("[data-sb-col]").forEach((b) => {
      b.onclick = () => {
        if (this.activeTool === "highlighter") this.markerColor = b.dataset.sbCol;
        else if (this.activeTool === "highlighter2") this.marker2Color = b.dataset.sbCol;
        else this.penColor = b.dataset.sbCol;
        this.renderHud();
      };
    });

    this.hudLayer.querySelectorAll("[data-toc-page]").forEach((b) => {
      b.onclick = () => { this.spreadLeftIdx = Number(b.dataset.tocPage) || 0; this.openPopover = null; this._refreshSpreadTextures(); this.renderHud(); };
    });
    this.hudLayer.querySelectorAll("[data-toc-ch]").forEach((b) => {
      b.onclick = () => {
        if (!this.paginator) return;
        const p = this.paginator.getChapterStartPage(Number(b.dataset.tocCh));
        this.spreadLeftIdx = p - (p % 2);
        this.openPopover = null;
        this._refreshSpreadTextures();
        this.renderHud();
      };
    });

    this.hudLayer.querySelectorAll("[data-sb-bind]").forEach((b) => {
      b.onclick = () => { this.settings.book_binding = b.dataset.sbBind; this._syncBookStyle(); this.renderHud(); this.app && this.app.updateSanctuarySettings({ book_binding: this.settings.book_binding }, true); };
    });
    this.hudLayer.querySelectorAll("[data-sb-cond]").forEach((b) => {
      b.onclick = () => { this.settings.book_condition = b.dataset.sbCond; this._syncBookStyle(); this.renderHud(); this.app && this.app.updateSanctuarySettings({ book_condition: this.settings.book_condition }, true); };
    });
    this.hudLayer.querySelectorAll("[data-sb-cov]").forEach((b) => {
      b.onclick = () => { this.settings.book_cover_style = b.dataset.sbCov; this._syncBookStyle(); this.renderHud(); this.app && this.app.updateSanctuarySettings({ book_cover_style: this.settings.book_cover_style }, true); };
    });
    this.hudLayer.querySelectorAll("[data-sb-camview]").forEach((b) => {
      b.onclick = () => this.setCameraView(b.dataset.sbCamview);
    });
    this.hudLayer.querySelectorAll("[data-sb-paper]").forEach((b) => {
      b.onclick = async () => {
        const seq = this._mountSeq;
        this.settings.paper_style = b.dataset.sbPaper;
        this._preSpreadLeftIdx = -1;
        const pd = this.getPaperDef();
        await this._loadPaperTex(pd, seq);
        if (!this.active || seq !== this._mountSeq) return;
        if (this.paginator) { this.paginator.paperDef = pd; this._refreshSpreadTextures(); }
        this._syncBookStyle();
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ paper_style: this.settings.paper_style }, true);
      };
    });
    if (window.stormSyncAllRanges && this.hudLayer) window.stormSyncAllRanges(this.hudLayer);
    if (q("#sbFontSz")) q("#sbFontSz").oninput = (e) => {
      const nextSz = Number(e.target.value);
      this.settings.book_font_size = nextSz;
      if (e.target.nextElementSibling) e.target.nextElementSibling.textContent = String(nextSz);
      if (this._fontSzTimer) clearTimeout(this._fontSzTimer);
      this._fontSzTimer = setTimeout(() => {
        this._fontSzTimer = 0;
        if (!this.active || !this.paginator) return;
        this._preSpreadLeftIdx = -1;
        this.paginator.fontSize = this.settings.book_font_size;
        this.paginator.paginate(Math.max(10, this.spreadLeftIdx + 6));
        this.spreadLeftIdx = Math.min(this.spreadLeftIdx, Math.max(0, this.paginator.pages.length - 2));
        this._refreshSpreadTextures();
        this._updatePageLabelInPlace();
        this.app && this.app.updateSanctuarySettings({ book_font_size: this.settings.book_font_size }, true);
      }, 150);
    };

    this.hudLayer.querySelectorAll("[data-sb-seat]").forEach((b) => {
      b.onclick = () => {
        const prevSeat = this.settings.seating;
        const prevSurf = this.settings.surface;
        const harmonized = this._harmonizeSeatingAndSurface(b.dataset.sbSeat, prevSurf, "seating");
        this.settings.seating = harmonized.seating;
        this.settings.surface = harmonized.surface;
        const patch = { seating: harmonized.seating, surface: harmonized.surface };
        this.seatBounce = 1.0;
        this.seatBouncePhase = 0.0;
        this._applySeatingWorld();
        if (prevSurf !== harmonized.surface || prevSeat !== harmonized.seating) {
          this._applySurfaceVisibility();
        }
        if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playSeatSettle(this.settings.seating);
        this._syncAudio(false);
        this.renderHud();
        this.app && this.app.updateSanctuarySettings(patch, true);
      };
    });
    this.hudLayer.querySelectorAll("[data-sb-surf]").forEach((b) => {
      b.onclick = () => {
        const prevSeat = this.settings.seating;
        const harmonized = this._harmonizeSeatingAndSurface(prevSeat, b.dataset.sbSurf, "surface");
        this.settings.seating = harmonized.seating;
        this.settings.surface = harmonized.surface;
        const patch = { seating: harmonized.seating, surface: harmonized.surface };
        if (prevSeat !== harmonized.seating) {
          this.seatBounce = 0.85;
          this.seatBouncePhase = 0.0;
        }
        this._applySeatingWorld();
        this._applySurfaceVisibility();
        if (prevSeat !== harmonized.seating && window.STORM_SANCTUARY_AUDIO) {
          window.STORM_SANCTUARY_AUDIO.playSeatSettle(this.settings.seating);
        }
        this._syncAudio(false);
        this.renderHud();
        this.app && this.app.updateSanctuarySettings(patch, true);
      };
    });

    this.hudLayer.querySelectorAll("[data-sb-prop]").forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.sbProp;
        const cur = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
        cur.delete("plant");
        if (chk.checked) cur.add(id);
        else cur.delete(id);
        this.settings.desk_items = Array.from(cur);
        if (this.propNodes) {
          this._syncPropVisibility();
          if (chk.checked && this.props3d) {
            const surfId = this.getSurfDef().id;
            resetPropLayout(this.props3d.nodes, surfId, this.settings.prop_positions, this._getSurfaceLayout(surfId));
          }
        }
        this._applyLighting();
        this._syncAudio(false);
        this._updatePropsHudInPlace();
        this.app && this.app.updateSanctuarySettings({ desk_items: this.settings.desk_items }, true);
      };
    });

    this._bindPropActionButtons();

    this.hudLayer.querySelectorAll("[data-sb-plant]").forEach((btn) => {
      btn.onclick = () => {
        const spId = btn.dataset.sbPlant;
        const list = Array.isArray(this.settings.plants) ? this.settings.plants.slice() : [];
        const idx = list.indexOf(spId);
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          if (list.length >= 6) list.shift();
          list.push(spId);
        }
        this.settings.plants = list;
        this._syncPropVisibility();
        // Update chips, counter badge & controls strictly IN-PLACE (ZERO full HUD teardown or canvas resize!)
        this._updatePropsHudInPlace();
        this.app && this.app.updateSanctuarySettings({ plants: list }, true);
      };
    });

    if (q("#sbResetProps")) q("#sbResetProps").onclick = () => {
      const surfId = this.getSurfDef().id;
      if (!this.settings.prop_positions || typeof this.settings.prop_positions !== "object") {
        this.settings.prop_positions = {};
      }
      delete this.settings.prop_positions[surfId];
      if (this.props3d) {
        this._syncPropVisibility();
        resetPropLayout(this.props3d.nodes, surfId, this.settings.prop_positions, this._getSurfaceLayout(surfId));
      }
      this._syncPerchAnchor();
      this.app && this.app.updateSanctuarySettings({ prop_positions: this.settings.prop_positions }, true);
    };

    this.hudLayer.querySelectorAll("[data-sb-int]").forEach((b) => {
      b.onclick = async () => {
        const seq = this._mountSeq;
        this.settings.interior = b.dataset.sbInt;
        this.settings.wall_color = "";
        this.settings.wood_color = "";
        await this._loadInteriorVistaTex(this.settings.interior, seq);
        if (!this.active || seq !== this._mountSeq) return;
        this._applyLighting();
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ interior: this.settings.interior, wall_color: "", wood_color: "" }, true);
      };
    });
    const scheduleColorCommit = (patch) => {
      if (this._colorCommitTimer) clearTimeout(this._colorCommitTimer);
      this._colorCommitTimer = setTimeout(() => {
        this._colorCommitTimer = 0;
        if (!this.active) return;
        this._applyLighting();
        this._markShadowsDirty(2);
        this.app && this.app.updateSanctuarySettings(patch, true);
      }, 150);
    };
    if (q("#sbWallColor")) {
      q("#sbWallColor").oninput = (e) => {
        this.settings.wall_color = e.target.value;
        this._applyFastColorTint();
      };
      q("#sbWallColor").onchange = (e) => {
        this.settings.wall_color = e.target.value;
        this._applyFastColorTint();
        scheduleColorCommit({ wall_color: e.target.value });
      };
    }
    if (q("#sbWoodColor")) {
      q("#sbWoodColor").oninput = (e) => {
        this.settings.wood_color = e.target.value;
        this._applyFastColorTint();
      };
      q("#sbWoodColor").onchange = (e) => {
        this.settings.wood_color = e.target.value;
        this._applyFastColorTint();
        scheduleColorCommit({ wood_color: e.target.value });
      };
    }
    if (q("#sbColorReset")) q("#sbColorReset").onclick = () => {
      this.settings.wall_color = "";
      this.settings.wood_color = "";
      this._applyLighting();
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ wall_color: "", wood_color: "" }, true);
    };

    if (q("#sbChkFire")) q("#sbChkFire").onchange = (e) => { this.settings.light_fire = e.target.checked; this._applyLighting(); this._syncAudio(true); this.app && this.app.updateSanctuarySettings({ light_fire: e.target.checked }, true); };
    this.hudLayer.querySelectorAll("[data-sb-win]").forEach((b) => {
      b.onclick = () => {
        this.settings.light_window = b.dataset.sbWin;
        this._applyLighting();
        this._syncAudio(true);
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ light_window: this.settings.light_window }, true);
      };
    });
    if (window.stormSyncAllRanges && this.hudLayer) window.stormSyncAllRanges(this.hudLayer);
    if (q("#sbBright")) q("#sbBright").oninput = (e) => {
      this.settings.light_level = Number(e.target.value) / 100;
      e.target.nextElementSibling.textContent = `${e.target.value}%`;
      this._applyLighting();
      this.app && this.app.updateSanctuarySettings({ light_level: this.settings.light_level }, true);
    };
    if (q("#sbWInt")) q("#sbWInt").oninput = (e) => {
      this.settings.weather_intensity = Number(e.target.value) / 100;
      e.target.nextElementSibling.textContent = `${e.target.value}%`;
      this._applyLighting();
      this._syncAudio(false);
      this.app && this.app.updateSanctuarySettings({ weather_intensity: this.settings.weather_intensity }, true);
    };
    if (q("#sbVol")) q("#sbVol").oninput = (e) => {
      this.settings.ambient_volume = Number(e.target.value) / 100;
      e.target.nextElementSibling.textContent = `${e.target.value}%`;
      this._syncAudio(false);
      this.app && this.app.updateSanctuarySettings({ ambient_volume: this.settings.ambient_volume }, true);
    };

    this.hudLayer.querySelectorAll("[data-sb-petsp]").forEach((b) => {
      b.onclick = () => {
        const sp = b.dataset.sbPetsp;
        if (sp === "none") {
          this.settings.pet_enabled = false;
          const parrotActive = Boolean(this.petRig && this.petRig.species === "parrot" && this.petRig.state !== "gone");
          if (this.deskPerch && !parrotActive) this.deskPerch.visible = false;
          if (this.petRig) this.petRig.dismiss();
          this.app && this.app.updateSanctuarySettings({ pet_enabled: false }, true);
        } else {
          const wasGone = !this.settings.pet_enabled || !this.petRig || this.petRig.state === "gone" || this.petRig.state === "leaving";
          this.settings.pet_enabled = true;
          this.settings.pet_species = sp;
          const defB = (PET_BREEDS[sp] || PET_BREEDS.cat)[0].id;
          this.settings.pet_breed = defB;
          this._syncPerchAnchor();
          if (this.props3d) {
            const surfId = this.getSurfDef().id;
            resetPropLayout(this.props3d.nodes, surfId, this.settings.prop_positions, this._getSurfaceLayout(surfId));
          }
          if (this.petRig) {
            const placement = this._getPetSurfacePlacement(this.getSurfDef().id);
            this.petRig.configure({
              enabled: true,
              species: sp,
              breed: defB,
              color: this.settings.pet_color || "",
              immediateRest: !wasGone,
              startX: sp === "parrot" ? placement.perchX : placement.petX,
              surfaceContext: placement.surfaceContext || null,
            });
          }
          this.app && this.app.updateSanctuarySettings({ pet_enabled: true, pet_species: sp, pet_breed: defB }, true);
        }
        this.renderHud();
      };
    });
    this.hudLayer.querySelectorAll("[data-sb-breed]").forEach((b) => {
      b.onclick = () => {
        this.settings.pet_breed = b.dataset.sbBreed;
        this._syncPerchAnchor();
        if (this.petRig) {
          this.petRig.configure({ enabled: true, species: this.settings.pet_species, breed: this.settings.pet_breed, color: this.settings.pet_color || "" });
        }
        this.renderHud();
        this._syncPetPopover();
        this.app && this.app.updateSanctuarySettings({ pet_breed: this.settings.pet_breed }, true);
      };
    });
    if (q("#sbBtnParrotFly")) q("#sbBtnParrotFly").onclick = () => {
      if (this.petRig && typeof this.petRig.flyToNextPerch === "function") {
        this.petRig.flyToNextPerch();
      }
    };
    if (q("#sbBtnParrotSpeak")) q("#sbBtnParrotSpeak").onclick = () => {
      const inp = q("#sbParrotPhrase");
      const phrase = inp ? String(inp.value || "").trim() : "";
      this._speakParrot(phrase || this.tf("sanc_parrot_default_phrase", "Привет! Приятного чтения!"));
    };
    if (q("#sbBtnParrotQuote")) q("#sbBtnParrotQuote").onclick = () => {
      const quote = this._extractCurrentSpreadQuote();
      const inp = q("#sbParrotPhrase");
      if (inp) inp.value = quote;
      this._speakParrot(quote);
    };
    if (q("#sbParrotPhrase")) {
      q("#sbParrotPhrase").onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const phrase = String(e.target.value || "").trim();
          if (phrase) this._speakParrot(phrase);
        }
      };
    }
    if (q("#sbBtnParrotMic")) q("#sbBtnParrotMic").onclick = () => {
      if (this._isParrotMicActive()) {
        this._stopParrotMic(false, "manual_stop");
      } else {
        this._startParrotMic();
      }
    };
    if (q("#sbBtnParrotMicStop")) q("#sbBtnParrotMicStop").onclick = () => {
      this._stopParrotMic(false, "manual_stop");
    };
    if (q("#sbBtnParrotRemember")) q("#sbBtnParrotRemember").onclick = () => {
      const inp = q("#sbParrotPhrase");
      const phrase = inp ? String(inp.value || "").trim() : "";
      if (!phrase) return;
      const mem = window.STORM_PARROT_MEMORY;
      if (mem && typeof mem.addTextPhrase === "function") {
        mem.addTextPhrase(phrase, {
          breed: this.settings.pet_breed || "african_grey",
          lang: this._getCurrentLang(),
        });
        this._renderParrotMemoryListInPlace();
      }
    };
    if (q("#sbBtnParrotRecall")) q("#sbBtnParrotRecall").onclick = () => {
      const mem = window.STORM_PARROT_MEMORY;
      if (!mem || typeof mem.pickRecallEntry !== "function") return;
      const entry = mem.pickRecallEntry(this.settings.pet_breed || "african_grey");
      if (entry && entry.text) {
        const inp = q("#sbParrotPhrase");
        if (inp) inp.value = entry.text;
        this._speakParrot(entry.text, {
          breed: this.settings.pet_breed || entry.breed || "african_grey",
          lang: entry.lang || this._getCurrentLang(),
          memoryId: entry.id,
        });
      }
    };
    if (q("#sbBtnParrotClearMem")) q("#sbBtnParrotClearMem").onclick = async () => {
      const mem = window.STORM_PARROT_MEMORY;
      if (mem && typeof mem.clearAll === "function") {
        await mem.clearAll();
        this._parrotMicStatusMsg = "";
        this._updateParrotMicUiInPlace();
        this._renderParrotMemoryListInPlace();
      }
    };
    if (this.openPopover === "pet") {
      this._syncPetPopover();
    }
    if (q("#sbPetColor")) q("#sbPetColor").oninput = (e) => {
      this.settings.pet_color = e.target.value;
      if (this.petRig) this.petRig.configure({ enabled: true, species: this.settings.pet_species, breed: this.settings.pet_breed, color: e.target.value });
      this.app && this.app.updateSanctuarySettings({ pet_color: e.target.value }, true);
    };
    if (q("#sbPetColorReset")) q("#sbPetColorReset").onclick = () => {
      this.settings.pet_color = "";
      if (this.petRig) this.petRig.configure({ enabled: true, species: this.settings.pet_species, breed: this.settings.pet_breed, color: "" });
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ pet_color: "" }, true);
    };
  }

  _syncPetPopover() {
    if (!this.hudLayer || this.openPopover !== "pet") return;
    const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const petSp = this.settings.pet_species === "dog"
      ? "dog"
      : (this.settings.pet_species === "parrot" ? "parrot" : "cat");
    const breeds = PET_BREEDS[petSp] || PET_BREEDS.cat;
    const activeBreed = breeds.some((b) => b.id === this.settings.pet_breed)
      ? this.settings.pet_breed
      : (breeds[0] ? breeds[0].id : "");
    this.hudLayer.querySelectorAll("[data-sb-petsp]").forEach((btn) => {
      const sp = btn.dataset.sbPetsp;
      btn.classList.toggle("active", sp === "none" ? !petOn : (petOn && petSp === sp));
    });
    let matchedOne = false;
    this.hudLayer.querySelectorAll("[data-sb-breed]").forEach((btn) => {
      const isMatch = !matchedOne && btn.dataset.sbBreed === activeBreed;
      if (isMatch) matchedOne = true;
      btn.classList.toggle("active", isMatch);
      if (!isMatch && typeof document !== "undefined" && document.activeElement === btn && typeof btn.blur === "function") {
        btn.blur();
      }
    });
    if (petOn && petSp === "parrot" && this._canCurrentParrotTalk()) {
      this._renderParrotQuickChipsInPlace();
      this._renderParrotMemoryListInPlace();
      this._updateParrotMicUiInPlace();
    }
  }
  _bindPropActionButtons() {
    if (!this.hudLayer) return;
    this.hudLayer.querySelectorAll("[data-sb-act]").forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.sbAct;
        if (act === "candle") this.togglePropState("candle_lit", true);
        else if (act === "lamp") {
          const on = this.settings.light_lamp !== false && (this.settings.prop_states || {}).lamp_on !== false;
          this.setPropState("lamp_on", !on);
        } else if (act === "lampada") this.togglePropState("lampada_lit", true);
        else if (act === "coffee") this.togglePropState("coffee_steam", true);
        else if (act === "tea") this.togglePropState("tea_steam", true);
        else if (act === "spectacles") this.togglePropState("glasses_folded", false);
        else if (act === "hourglass") { this.hourglassFlipped = !this.hourglassFlipped; this._updatePropsHudInPlace(); }
        else if (act === "pocket_watch") this.togglePropState("watch_open", true);
        else if (act === "inkwell") this.togglePropState("inkwell_dipped", true);
        else if (act === "water_plants") this.waterPlants();
      };
    });
  }

  _updatePropsHudInPlace() {
    if (!this.hudLayer) return;
    const activePlants = Array.isArray(this.settings.plants) ? this.settings.plants : [];
    const enabledItems = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS);
    const ps = this.settings.prop_states || {};

    // Update plant chips .active & counter badge strictly in-place (ZERO DOM teardown!)
    this.hudLayer.querySelectorAll("[data-sb-plant]").forEach((el) => {
      el.classList.toggle("active", activePlants.includes(el.dataset.sbPlant));
    });
    const cntEl = this.hudLayer.querySelector("#sbPlantCounter");
    if (cntEl) cntEl.textContent = `${activePlants.length} / 6`;

    // Rebuild only the inner active controls chips cleanly in-place
    const wrap = this.hudLayer.querySelector("#sbActiveControlsWrap");
    const grid = this.hudLayer.querySelector("#sbActiveControlsGrid");
    if (wrap && grid) {
      const ctrls = [];
      if (enabledItems.has("candle")) {
        const lit = ps.candle_lit !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${lit ? "active" : ""}" data-sb-act="candle">${this.esc(this.t(lit ? "sanc_act_candle_off" : "sanc_act_candle_on"))}</button>`);
      }
      if (enabledItems.has("lamp")) {
        const on = this.settings.light_lamp !== false && ps.lamp_on !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${on ? "active" : ""}" data-sb-act="lamp">${this.esc(this.t(on ? "sanc_act_lamp_off" : "sanc_act_lamp_on"))}</button>`);
      }
      if (enabledItems.has("lampada")) {
        const lit = ps.lampada_lit !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${lit ? "active" : ""}" data-sb-act="lampada">${this.esc(this.t(lit ? "sanc_act_lampada_off" : "sanc_act_lampada_on"))}</button>`);
      }
      if (enabledItems.has("coffee")) {
        const st = ps.coffee_steam !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${st ? "active" : ""}" data-sb-act="coffee">${this.esc(this.t("sanc_prop_coffee"))}: ${this.esc(this.t(st ? "sanc_act_steam_off" : "sanc_act_steam_on"))}</button>`);
      }
      if (enabledItems.has("tea")) {
        const st = ps.tea_steam !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${st ? "active" : ""}" data-sb-act="tea">${this.esc(this.t("sanc_prop_tea"))}: ${this.esc(this.t(st ? "sanc_act_steam_off" : "sanc_act_steam_on"))}</button>`);
      }
      if (enabledItems.has("spectacles")) {
        const folded = Boolean(ps.glasses_folded);
        ctrls.push(`<button type="button" class="sanc-chip ${!folded ? "active" : ""}" data-sb-act="spectacles">${this.esc(this.t(folded ? "sanc_act_glasses_open" : "sanc_act_glasses_fold"))}</button>`);
      }
      if (enabledItems.has("hourglass")) {
        ctrls.push(`<button type="button" class="sanc-chip" data-sb-act="hourglass">${this.esc(this.t("sanc_act_hourglass_flip"))}</button>`);
      }
      if (enabledItems.has("pocket_watch")) {
        const open = ps.watch_open !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${open ? "active" : ""}" data-sb-act="pocket_watch">${this.esc(this.t(open ? "sanc_act_watch_close" : "sanc_act_watch_open"))}</button>`);
      }
      if (enabledItems.has("inkwell")) {
        const dipped = ps.inkwell_dipped !== false;
        ctrls.push(`<button type="button" class="sanc-chip ${dipped ? "active" : ""}" data-sb-act="inkwell">${this.esc(this.t(dipped ? "sanc_act_quill_rest" : "sanc_act_quill_dip"))}</button>`);
      }
      if (activePlants.length > 0) {
        ctrls.push(`<button type="button" class="sanc-chip active" data-sb-act="water_plants">${this.esc(this.t("sanc_act_water_plants"))}</button>`);
      }
      wrap.style.display = ctrls.length ? "" : "none";
      grid.innerHTML = ctrls.join("");
      this._bindPropActionButtons();
    }
  }

  _extractCurrentSpreadQuote() {
    if (this.paginator && Array.isArray(this.paginator.pages)) {
      const candidates = [this.spreadLeftIdx, this.spreadLeftIdx + 1];
      for (const idx of candidates) {
        const pg = this.paginator.pages[idx];
        if (!pg || pg.type !== "flow" || !Array.isArray(pg.items)) continue;
        const lines = [];
        for (const it of pg.items) {
          if (it.kind === "line" && it.line && Array.isArray(it.line.words)) {
            lines.push(it.line.words.join(" "));
          } else if (it.kind === "quote_line" && it.line && Array.isArray(it.line.words)) {
            lines.push(it.line.words.join(" "));
          }
          if (lines.join(" ").length >= 160) break;
        }
        const joined = lines.join(" ").replace(/\s+/g, " ").trim();
        if (joined.length >= 18) {
          const sent = joined.match(/^[^.!?]{12,125}[.!?]/);
          return sent ? sent[0].trim() : (joined.slice(0, 112).trim() + "...");
        }
      }
    }
    const title = this.book && this.book.title ? String(this.book.title).trim() : "";
    if (title) return `"${title}"`;
    return this.tf("sanc_parrot_default_phrase", "Прекрасная книга!");
  }

  _canCurrentParrotTalk() {
    const br = this.settings.pet_breed || "african_grey";
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio || null;
    if (audio && typeof audio.canParrotTalk === "function") {
      return Boolean(audio.canParrotTalk(br));
    }
    return br !== "cockatiel" && br !== "lovebird" && br !== "lorikeet";
  }

  _isParrotMicActive() {
    if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.isListening === "function") {
      return Boolean(window.STORM_PARROT_MIC.isListening());
    }
    return this._parrotMicState === "arming" || this._parrotMicState === "calibrating" || this._parrotMicState === "listening" || this._parrotMicState === "speech";
  }

  _updateParrotMicUiInPlace() {
    if (!this.hudLayer) return;
    const btn = this.hudLayer.querySelector("#sbBtnParrotMic");
    const lbl = this.hudLayer.querySelector("#sbParrotMicLbl");
    const stopBtn = this.hudLayer.querySelector("#sbBtnParrotMicStop");
    const statusEl = this.hudLayer.querySelector("#sbParrotMicStatus");
    const active = this._isParrotMicActive();
    if (btn) btn.classList.toggle("recording", active);
    if (stopBtn) stopBtn.style.display = active ? "" : "none";
    if (lbl) {
      if (active) {
        const maxMs = (window.STORM_PARROT_MIC && window.STORM_PARROT_MIC.MAX_MIC_DURATION_MS) || 7000;
        const leftSec = Math.max(0.1, (maxMs - Math.max(0, performance.now() - (this._parrotMicStartedAt || performance.now()))) / 1000);
        lbl.textContent = `${this.tf("sanc_parrot_listening", "Слушаю...")} ${leftSec.toFixed(1)}s`;
      } else {
        lbl.textContent = this.tf("sanc_parrot_listen", "Слушать меня");
      }
    }
    if (statusEl) {
      if (this._parrotMicStatusMsg) {
        statusEl.textContent = this._parrotMicStatusMsg;
        statusEl.style.display = "";
      } else {
        statusEl.textContent = "";
        statusEl.style.display = "none";
      }
    }
  }

  _startParrotMic() {
    const mic = window.STORM_PARROT_MIC;
    if (!mic || typeof mic.startListening !== "function") {
      this._parrotMicStatusMsg = this.tf("sanc_parrot_mic_denied", "Нет доступа к микрофону");
      this._updateParrotMicUiInPlace();
      return;
    }
    const breed = this.settings.pet_breed || "african_grey";
    const lang = this._getCurrentLang();
    this._parrotMicStartedAt = performance.now();
    this._parrotMicState = "arming";
    this._parrotMicStatusMsg = "";
    this._updateParrotMicUiInPlace();

    if (this._parrotMicTimer) clearInterval(this._parrotMicTimer);
    this._parrotMicTimer = setInterval(() => {
      if (!this.active || !this._isParrotMicActive()) {
        if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
      }
      this._updateParrotMicUiInPlace();
    }, 140);

    mic.startListening({
      breed,
      lang,
      speakViaCallback: true,
      onState: (st) => {
        this._parrotMicState = st || "idle";
        if (st === "idle") {
          if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
        }
        this._updateParrotMicUiInPlace();
      },
      onHeard: (info) => {
        if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
        this._parrotMicState = "idle";
        this._parrotMicStatusMsg = this.tf("sanc_parrot_mic_heard", "Попугай запомнил и повторяет!");
        this._updateParrotMicUiInPlace();
        this._renderParrotMemoryListInPlace();
        const spokenText = (info && (info.text || (info.entry && info.entry.text))) || "";
        const inp = this.hudLayer && this.hudLayer.querySelector("#sbParrotPhrase");
        if (inp && spokenText) inp.value = spokenText;
        if (spokenText) {
          this._speakParrot(spokenText, {
            breed,
            lang,
            memoryId: info && info.entry ? info.entry.id : "",
            memoryAudioBuffer: info ? info.audioBuffer : null,
          });
        }
        return { handledSpeech: true };
      },
      onError: () => {
        if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
        this._parrotMicState = "idle";
        this._parrotMicStatusMsg = this.tf("sanc_parrot_mic_denied", "Нет доступа к микрофону");
        this._updateParrotMicUiInPlace();
      },
    });
  }

  _stopParrotMic(discard = false, reason = "stop") {
    if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
    this._parrotMicState = "idle";
    const mic = window.STORM_PARROT_MIC;
    if (mic && typeof mic.isListening === "function" && mic.isListening() && typeof mic.stopListening === "function") {
      try { mic.stopListening({ discard: Boolean(discard), reason }); } catch (err) { _logBookCatch("stopParrotMic", err); }
    }
    this._updateParrotMicUiInPlace();
  }

  _renderParrotQuickChipsInPlace() {
    if (!this.hudLayer) return;
    const grid = this.hudLayer.querySelector("#sbParrotQuickGrid");
    if (!grid) return;
    grid.textContent = "";
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio || null;
    const lang = this._getCurrentLang();
    const rawList = (audio && typeof audio.getSignatureParrotPhrases === "function")
      ? audio.getSignatureParrotPhrases(lang)
      : [];
    const fallbackRu = ["КЕША ДУРРРРАААК!", "КРРРАСАВЧИК!", "ПРИВЕЕЕТ! КТО ПРИШЁЛ?", "ДАЙ ОРРРЕШЕК! ДАЙ!"];
    let picked = [];
    if (Array.isArray(rawList) && rawList.length) {
      const preferredIds = ["parrot_say_kesha_durak", "parrot_say_krasavchik", "parrot_say_privet", "parrot_say_oreshek"];
      for (let k = 0; k < preferredIds.length; k++) {
        const hit = rawList.find((c) => c && typeof c === "object" && c.id === preferredIds[k]);
        if (hit && hit.text) picked.push(String(hit.text));
      }
      if (picked.length < 4) {
        picked = rawList.slice(0, 4).map((c) => (typeof c === "string" ? c : String(c && c.text || ""))).filter(Boolean);
      }
    }
    const phrases = picked.length ? picked : fallbackRu;
    for (let i = 0; i < phrases.length; i++) {
      const text = phrases[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sanc-chip";
      btn.textContent = text;
      btn.title = text;
      btn.onclick = () => {
        const inp = this.hudLayer && this.hudLayer.querySelector("#sbParrotPhrase");
        if (inp) inp.value = text;
        this._speakParrot(text, { breed: this.settings.pet_breed || "african_grey", lang });
      };
      grid.appendChild(btn);
    }
  }

  _renderParrotMemoryListInPlace() {
    if (!this.hudLayer) return;
    const listEl = this.hudLayer.querySelector("#sbParrotMemList");
    const cntEl = this.hudLayer.querySelector("#sbParrotMemCount");
    const clearBtn = this.hudLayer.querySelector("#sbBtnParrotClearMem");
    if (!listEl) return;

    const mem = window.STORM_PARROT_MEMORY;
    const entries = (mem && typeof mem.getEntries === "function") ? mem.getEntries() : [];
    if (cntEl) cntEl.textContent = String(entries.length);
    if (clearBtn) clearBtn.disabled = entries.length === 0;

    // Strictly XSS-safe DOM construction via createElement + textContent (ZERO innerHTML interpolation!)
    listEl.textContent = "";
    if (!entries.length) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "sanc-parrot-mem-empty";
      emptyEl.textContent = this.tf("sanc_parrot_mem_empty", "Пока нет запомненных фраз");
      listEl.appendChild(emptyEl);
      return;
    }

    const breed = this.settings.pet_breed || "african_grey";
    const curLang = this._getCurrentLang();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.text) continue;
      const row = document.createElement("div");
      row.className = "sanc-parrot-mem-item";

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "sanc-parrot-mem-play";
      playBtn.title = entry.text;

      if (entry.has_audio) {
        const svgNs = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNs, "svg");
        svg.setAttribute("class", "storm-ico sanc-ico-inline");
        svg.setAttribute("width", "14");
        svg.setAttribute("height", "14");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        const rect = document.createElementNS(svgNs, "rect");
        rect.setAttribute("x", "9");
        rect.setAttribute("y", "2");
        rect.setAttribute("width", "6");
        rect.setAttribute("height", "11");
        rect.setAttribute("rx", "3");
        rect.setAttribute("fill", "var(--ico-rose)");
        rect.setAttribute("fill-opacity", "0.24");
        rect.setAttribute("stroke", "var(--ico-rose)");
        const path = document.createElementNS(svgNs, "path");
        path.setAttribute("d", "M5 10a7 7 0 0 0 14 0");
        path.setAttribute("stroke", "var(--ico-orange)");
        svg.appendChild(rect);
        svg.appendChild(path);
        playBtn.appendChild(svg);
      }

      const textSpan = document.createElement("span");
      textSpan.className = "sanc-parrot-mem-text";
      textSpan.textContent = entry.text;
      playBtn.appendChild(textSpan);

      playBtn.onclick = () => {
        const inp = this.hudLayer && this.hudLayer.querySelector("#sbParrotPhrase");
        if (inp) inp.value = entry.text;
        this._speakParrot(entry.text, {
          breed,
          lang: entry.lang || curLang,
          memoryId: entry.id,
        });
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "sanc-parrot-mem-del";
      delBtn.textContent = "x";
      delBtn.title = this.tf("delete", "Удалить");
      delBtn.onclick = async (ev) => {
        ev.stopPropagation();
        if (mem && typeof mem.deleteEntry === "function") {
          await mem.deleteEntry(entry.id);
          this._renderParrotMemoryListInPlace();
        }
      };

      row.appendChild(playBtn);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    }
  }

  _speakParrot(rawText, opts = {}) {
    const phrase = String(rawText || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!phrase) return;
    const breed = (opts && opts.breed) || this.settings.pet_breed || "african_grey";
    const lang = (opts && opts.lang) || this._getCurrentLang();
    const memoryId = (opts && opts.memoryId) ? String(opts.memoryId) : "";
    const memoryAudioBuffer = (opts && opts.memoryAudioBuffer) || null;
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio || null;

    if (audio && this.settings.sound_enabled !== false && typeof audio.unlock === "function") {
      const items = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : DEFAULT_DESK_ITEMS;
      audio.unlock({
        enabled: true,
        volume: Number(this.settings.ambient_volume ?? 0.55),
        fire: this.settings.light_fire !== false,
        windowMode: this.settings.light_window || "warm",
        weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
        seating: this.settings.seating || "armchair",
        hasPocketWatch: items.includes("pocket_watch"),
      });
    }

    // Delegate cleanly to petRig.speak -> Wave A2 STORM_SANCTUARY_AUDIO.speakParrot 4-tier raspy syrinx DSP (ZERO robotic speechSynthesis collision!)
    if (this.petRig && typeof this.petRig.speak === "function") {
      this.petRig.speak(phrase, { breed, lang, memoryId, memoryAudioBuffer });
    } else if (audio && typeof audio.speakParrot === "function") {
      audio.speakParrot(phrase, { breed, lang, memoryId, memoryAudioBuffer });
    }

    if (this.parrotBubbleEl) {
      this.parrotBubbleEl.textContent = phrase;
      this.parrotBubbleEl.style.display = "block";
      this.parrotBubbleEl.style.opacity = "1";
      this._parrotBubbleVisible = true;
      this._updateParrotBubblePosition();
      if (this._parrotBubbleTimer) clearTimeout(this._parrotBubbleTimer);
      this._parrotBubbleTimer = setTimeout(() => {
        this._parrotBubbleVisible = false;
        if (this.parrotBubbleEl) {
          this.parrotBubbleEl.style.opacity = "0";
          setTimeout(() => {
            if (!this._parrotBubbleVisible && this.parrotBubbleEl) {
              this.parrotBubbleEl.style.display = "none";
            }
          }, 240);
        }
      }, 5200);
    }
  }

  async _debugSetState(seating, surface, interior) {
    if (!this.active) return null;
    const curSeat = this.settings.seating || "armchair";
    const curSurf = this.settings.surface || "desk";
    const nextSeat = (typeof seating === "string" && seating) ? seating : curSeat;
    const nextSurf = (typeof surface === "string" && surface) ? surface : curSurf;
    const changedBy = (typeof surface === "string" && surface === "on_bed")
      ? "surface"
      : ((typeof seating === "string" && seating) ? "seating" : "surface");
    const harmonized = this._harmonizeSeatingAndSurface(nextSeat, nextSurf, changedBy);
    this.settings.seating = harmonized.seating;
    this.settings.surface = harmonized.surface;
    if (typeof interior === "string" && interior) {
      this.settings.interior = interior;
      this.settings.wall_color = "";
      this.settings.wood_color = "";
      await this._loadInteriorVistaTex(interior, this._mountSeq);
    }
    this._applySeatingWorld();
    this._applySurfaceVisibility();
    this._applyLighting();
    this._snapCameraToTarget();
    this._markShadowsDirty(2);
    if (this.renderer && this.scene && this.camera && !this._contextLost) {
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.render(this.scene, this.camera);
    }
    this.renderHud();
    return this._debugGetMetrics();
  }

  _debugGetMetrics() {
    const surf = this.getSurfDef();
    const seat = this.getSeatDef();
    const intDef = this.getInteriorDef();
    const pbrCache = getGlobalPbrCache();
    return {
      active: this.active,
      seating: seat.id,
      surface: surf.id,
      interior: intDef.id,
      bookScale: surf.bookScale,
      camera: this.camera ? {
        pos: [
          Number(this.camera.position.x.toFixed(3)),
          Number(this.camera.position.y.toFixed(3)),
          Number(this.camera.position.z.toFixed(3)),
        ],
        look: [
          Number(this._tmpLookCur.x.toFixed(3)),
          Number(this._tmpLookCur.y.toFixed(3)),
          Number(this._tmpLookCur.z.toFixed(3)),
        ],
        fov: Number(this.camera.fov.toFixed(2)),
        zoom: Number(this.zoom.toFixed(3)),
      } : null,
      builtSurfaces: Object.keys(this.surfaceMeshes || {}),
      builtSeatingWorlds: Object.keys(this.seatingWorlds || {}),
      shadowAutoUpdate: this.renderer ? Boolean(this.renderer.shadowMap.autoUpdate) : null,
      shadowMapSize: (this.keyLight && this.keyLight.shadow) ? [this.keyLight.shadow.mapSize.x, this.keyLight.shadow.mapSize.y] : null,
      drawCalls: (this.renderer && this.renderer.info && this.renderer.info.render) ? this.renderer.info.render.calls : 0,
      triangles: (this.renderer && this.renderer.info && this.renderer.info.render) ? this.renderer.info.render.triangles : 0,
      pageCanvasSize: [PAGE_W, PAGE_H],
      pbrCacheSize: pbrCache.size,
      paginatorPages: this.paginator ? this.paginator.pages.length : 0,
      paginatorDone: this.paginator ? Boolean(this.paginator._pagDone) : true,
      bootJsMs: Number(this._bootJsMs || 0),
      bootSyncBuildMs: Number(this._bootSyncBuildMs || 0),
      petBounds: (this.petRig && this.petRig.surfaceCtx) ? Object.assign({}, this.petRig.surfaceCtx) : null,
      petGrounding: (this.petRig && typeof this.petRig.getGroundingInfo === "function") ? this.petRig.getGroundingInfo() : null,
      petDebug: (this.petRig && typeof this.petRig.getDebugState === "function") ? this.petRig.getDebugState() : null,
      grounding: this.getGroundingAudit(),
    };
  }

  _updateParrotBubblePosition() {
    if (!this._parrotBubbleVisible || !this.parrotBubbleEl || !this.petRig || !this.camera || !this.container) return;
    const rect = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this._refreshCachedRect();
    if (!rect.width || !rect.height) return;
    const pos = this._tmpOffset.set(
      this.petRig.x || 0,
      (this.petRig.y || 0) + (this.petRig.size || 1.15) * 0.92,
      this.petRig.z || 0
    );
    pos.project(this.camera);
    const sx = Math.max(130, Math.min(rect.width - 130, (pos.x * 0.5 + 0.5) * rect.width));
    const sy = Math.max(72, Math.min(rect.height - 96, (-pos.y * 0.5 + 0.5) * rect.height));
    this.parrotBubbleEl.style.left = `${Math.round(sx)}px`;
    this.parrotBubbleEl.style.top = `${Math.round(sy)}px`;
  }

  unmount() {
    this._mountSeq = (this._mountSeq || 0) + 1;
    this.active = false;
    this._paused = false;
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
    if (this._parrotBubbleTimer) { clearTimeout(this._parrotBubbleTimer); this._parrotBubbleTimer = 0; }
    if (this._fontSzTimer) { clearTimeout(this._fontSzTimer); this._fontSzTimer = 0; }
    if (this._colorCommitTimer) { clearTimeout(this._colorCommitTimer); this._colorCommitTimer = 0; }
    if (this._parrotMicTimer) { clearInterval(this._parrotMicTimer); this._parrotMicTimer = 0; }
    this._cancelPrefetchNextSpread();
    this._stopParrotMic(true, "unmount");
    if (this._unsubParrotMem) {
      try { this._unsubParrotMem(); } catch (err) { _logBookCatch("unsubParrotMemUnmount", err); }
      this._unsubParrotMem = null;
    }
    this._parrotBubbleVisible = false;
    this._pointerDirty = false;
    this.flushSketchesNow();
    if (window.STORM_SANCTUARY_AUDIO) {
      if (typeof window.STORM_SANCTUARY_AUDIO.stopParrotSpeech === "function") {
        window.STORM_SANCTUARY_AUDIO.stopParrotSpeech();
      }
      window.STORM_SANCTUARY_AUDIO.stopAmbient();
    }
    if (this._resizeObs) { this._resizeObs.disconnect(); this._resizeObs = null; }
    if (this._hudResizeObs) { this._hudResizeObs.disconnect(); this._hudResizeObs = null; }
    if (this._onResize) window.removeEventListener("resize", this._onResize);
    if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
    if (this._onPointerUp) window.removeEventListener("pointerup", this._onPointerUp);
    if (this._onPointerCancel) window.removeEventListener("pointercancel", this._onPointerCancel);
    if (this._onFirstInteract) {
      window.removeEventListener("pointerdown", this._onFirstInteract);
      window.removeEventListener("keydown", this._onFirstInteract);
      this._onFirstInteract = null;
    }
    this.dustMotes = null;
    this.dustData = [];
    if (this.outdoorParticles) {
      if (this.outdoorParticles.geometry) this.outdoorParticles.geometry.dispose();
      if (this.outdoorParticles.material) this.outdoorParticles.material.dispose();
      this.outdoorParticles = null;
      this.outdoorParticlesMat = null;
    }
    this.outdoorGlassMesh = null;
    this.outdoorGlassMat = null;
    this.windowHitPlane = null;
    this._windowBounds = null;
    this._lastOutdoorParticleMode = null;
    this.tooltipEl = null;
    if (this._dom) {
      if (this._onPointerDown) this._dom.removeEventListener("pointerdown", this._onPointerDown);
      if (this._onPointerMove) this._dom.removeEventListener("pointermove", this._onPointerMove);
      if (this._onPointerCancel) this._dom.removeEventListener("pointercancel", this._onPointerCancel);
      if (this._onWheel) this._dom.removeEventListener("wheel", this._onWheel);
      if (this._onTouchStart) this._dom.removeEventListener("touchstart", this._onTouchStart);
      if (this._onTouchMove) this._dom.removeEventListener("touchmove", this._onTouchMove);
      if (this._onTouchEnd) {
        this._dom.removeEventListener("touchend", this._onTouchEnd);
        this._dom.removeEventListener("touchcancel", this._onTouchEnd);
      }
    }
    if (this._pdfDoc && typeof this._pdfDoc.destroy === "function") {
      try { this._pdfDoc.destroy(); } catch (err) { _logBookCatch("pdfDocDestroy", err); }
      this._pdfDoc = null;
    }
    if (this.paginator) {
      if (this.paginator._pdfDoc && typeof this.paginator._pdfDoc.destroy === "function") {
        try { this.paginator._pdfDoc.destroy(); } catch (err) { _logBookCatch("paginatorPdfDestroyUnmount", err); }
        this.paginator._pdfDoc = null;
      }
      if (typeof this.paginator.destroy === "function") this.paginator.destroy();
      this.paginator = null;
    }
    this._dom = null;

    this.propDrag = null;
    if (this.seatRig && this.camera) {
      this.camera.remove(this.seatRig);
    }
    this.seatRig = null;
    this.seatGroups = {};
    if (this.petRig) { this.petRig.dispose(); this.petRig = null; }
    if (this.props3d) {
      this.props3d.dispose();
      this.props3d = null;
      this.propsGroup = null;
      this.propNodes = new Map();
    }
    if (this.deskPerch && this.deskPerch.userData && this.deskPerch.userData.dispose) {
      this.deskPerch.userData.dispose();
      this.deskPerch = null;
    }

    if (this.pageLeftMesh && this.pageLeftMesh.geometry) this.pageLeftMesh.geometry.dispose();
    if (this.pageRightMesh && this.pageRightMesh.geometry) this.pageRightMesh.geometry.dispose();
    if (this.skirtL && this.skirtL.geometry) this.skirtL.geometry.dispose();
    if (this.skirtR && this.skirtR.geometry) this.skirtR.geometry.dispose();
    if (this.ribbonMesh && this.ribbonMesh.geometry) this.ribbonMesh.geometry.dispose();

    this.disposedGeos.forEach((g) => g.dispose());
    this.disposedGeos.clear();
    this.disposedMats.forEach((m) => m.dispose());
    this.disposedMats.clear();
    this.disposedTexs.forEach((t) => t.dispose());
    this.disposedTexs.clear();

    // Preserve window.__STORM_SANCTUARY_BOOK_TEX_CACHE (LRU cap 48) across Shelf <-> Book transitions!
    if (this._roomTexCache) this._roomTexCache.clear();
    this._paperBumpTex = null;
    this.sunbeamGroup = null;
    this.sunbeamMats = [];
    this.seatingWorldGroup = null;
    this.seatingWorlds = {};
    this.sofaCoffeeTable = null;
    this.rockerFurnitureRig = null;
    this.hearthFlameMats = [];
    this.hearthEmberMat = null;
    this.hearthSparkPts = null;
    this.hearthSparkMat = null;
    this.windowRig = null;
    this.leftWallWithOpening = null;
    this.leftWallSolidMask = null;
    this.lightningMesh = null;
    this.lightningMat = null;
    this.mainStudyRug = null;
    this.floorMat = null;
    this.rugMat = null;
    this._headboardWoodMat = null;
    this._nsWalnutMat = null;
    this._nsTrimMat = null;
    this._lastBuiltInteriorKey = "";
    this._loadedVistaInteriorId = "";
    this._cachedPageL = -1;
    this._cachedPageR = -1;
    this.texBank = null;
    this.coverTex = null;
    this.curPaperTex = null;
    this.curOutdoorTex = null;
    this.texL = null;
    this.texR = null;
    this.texTurnF = null;
    this.texTurnB = null;
    this.whiteTex = null;
    this.parrotBubbleEl = null;
    this._surfShared = null;
    this._seatShared = null;
    this.petOttomanMesh = null;
    this._preSpreadLeftIdx = -1;

    // Keep global window.__STORM_SANCTUARY_PMREM_ENV & window.__STORM_SANCTUARY_PBR_MAP_CACHE alive (never dispose on unmount!)
    this.envRT = null;
    if (this.scene) {
      this.scene.environment = null;
      this.scene = null;
    }
    this.camera = null;
    if (this._onVisChange) {
      document.removeEventListener("visibilitychange", this._onVisChange);
      this._onVisChange = null;
    }
    this._onResize = null;
    this._onKeyDown = null;
    this._onPointerDown = null;
    this._onPointerMove = null;
    this._onPointerUp = null;
    this._onPointerCancel = null;
    this._onWheel = null;
    this._onTouchStart = null;
    this._onTouchMove = null;
    this._onTouchEnd = null;
    if (this.renderer) {
      const glCanvas = this.renderer.domElement;
      if (this._onCtxLost && glCanvas) glCanvas.removeEventListener("webglcontextlost", this._onCtxLost);
      if (this._onCtxRestored && glCanvas) glCanvas.removeEventListener("webglcontextrestored", this._onCtxRestored);
      this._onCtxLost = null;
      this._onCtxRestored = null;
      try {
        if (this.renderer.renderLists) this.renderer.renderLists.dispose();
      } catch (err) {
        _logBookCatch("unmountRenderLists", err);
      }
      if (glCanvas && glCanvas.parentNode) {
        try { glCanvas.parentNode.removeChild(glCanvas); } catch (err) { _logBookCatch("detachCanvasUnmount", err); }
      }
      this.renderer = null;
    }
    this.host = null;
    if (this.container) {
      this.container.innerHTML = "";
      this.container.classList.add("hidden");
      this.container = null;
    }
  }
}

window.STORM_SANCTUARY_BOOK = new SanctuaryBookEngine();
window.__STORM_BOOK_DEBUG = {
  getInstance() {
    const book = window.STORM_SANCTUARY_BOOK;
    if (!book) return null;
    return {
      book,
      petRig: book.petRig || null,
      scene: book.scene || null,
      camera: book.camera || null,
      setState(seating, surface, interior) {
        return book._debugSetState(seating, surface, interior);
      },
      getMetrics() {
        return book._debugGetMetrics();
      },
    };
  },
};
(function registerBookLifecycle() {
  const prevPause = window.__stormOnAppPause;
  window.__stormOnAppPause = function () {
    if (typeof prevPause === "function") prevPause();
    if (window.STORM_SANCTUARY_BOOK && window.STORM_SANCTUARY_BOOK.isActive()) {
      window.STORM_SANCTUARY_BOOK.pause();
    }
  };
  const prevResume = window.__stormOnAppResume;
  window.__stormOnAppResume = function () {
    if (typeof prevResume === "function") prevResume();
    if (window.STORM_SANCTUARY_BOOK && window.STORM_SANCTUARY_BOOK.isActive()) {
      window.STORM_SANCTUARY_BOOK.resume();
    }
  };
  const prevTrim = window.__stormOnTrimMemory;
  window.__stormOnTrimMemory = function () {
    if (typeof prevTrim === "function") prevTrim();
    if (window.STORM_SANCTUARY_BOOK) {
      window.STORM_SANCTUARY_BOOK.onTrimMemory();
    }
  };
  if (!window.__STORM_SANCTUARY_UNLOAD_WIRED) {
    window.__STORM_SANCTUARY_UNLOAD_WIRED = true;
    window.addEventListener("beforeunload", () => {
      evictBookSessionTexCache(null);
      disposeSharedSanctuaryRenderer();
    });
  }
})();
