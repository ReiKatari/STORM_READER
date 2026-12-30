/* STORM READER - PC-Only Photorealistic 3D Living Study (Stage 1 v3)
 * Studio-photographic architectural rooms + Semantic RGBA/L relighting shader
 * + Real outdoor weather world STRICTLY BEHIND leaded window glass (raindrops/frost/lightning)
 * + Interactive "Look Out the Window" camera zoom
 * + Real user book covers (/api/cover + /api/cover-hd) on sculpted 3D hardcovers
 * + Face-out featured covers + Shadow-catcher shelves + 360-degree drag-to-inspect
 */
import * as THREE from "/vendor/three.module.min.js";
import { INTERIORS, getInteriorById } from "/sanctuary_interiors.js";
import { SanctuaryPetRig, PET_BREEDS } from "/sanctuary_pets.js";
import { buildParrotPerch3D } from "/sanctuary_props_3d.js";

const SPEAKING_PARROT_BREEDS = new Set(["african_grey", "macaw", "cockatoo", "amazon", "budgie"]);

function canParrotBreedTalk(breed) {
  const audio = typeof window !== "undefined" ? (window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio) : null;
  if (audio && typeof audio.canParrotTalk === "function") return audio.canParrotTalk(breed);
  return SPEAKING_PARROT_BREEDS.has(String(breed || "").toLowerCase());
}

function _logShelfCatch(tag, err) {
  if (typeof window !== "undefined" && window.__STORM_DEBUG_LOG && typeof console !== "undefined") {
    console.debug("[SanctuaryShelf:" + tag + "]", err);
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
      _logShelfCatch("sharedRendererCheck", err);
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
    try { shared.envRT.dispose(); } catch (err) { _logShelfCatch("disposeSharedEnvRT", err); }
    disposedRts.add(shared.envRT);
    shared.envRT = null;
    shared.envRenderer = null;
  }
  if (pmremEnv && pmremEnv.envRT && !disposedRts.has(pmremEnv.envRT)) {
    try { pmremEnv.envRT.dispose(); } catch (err) { _logShelfCatch("disposePmremEnvRT", err); }
  }
  window.__STORM_SANCTUARY_PMREM_ENV = null;
  const r = window.__STORM_SANCTUARY_SHARED_RENDERER;
  if (r) {
    const dom = r.domElement;
    if (dom && dom.parentNode) {
      try { dom.parentNode.removeChild(dom); } catch (err) { _logShelfCatch("detachCanvasOnTrim", err); }
    }
    try { if (r.renderLists) r.renderLists.dispose(); } catch (err) { _logShelfCatch("disposeRenderLists", err); }
    try { if (typeof r.forceContextLoss === "function") r.forceContextLoss(); } catch (err) { _logShelfCatch("forceContextLoss", err); }
    try { r.dispose(); } catch (err) { _logShelfCatch("disposeRenderer", err); }
    window.__STORM_SANCTUARY_SHARED_RENDERER = null;
  }
}

function isMobileTier() {
  try {
    if (typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "")) return true;
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches && (window.innerWidth || 0) <= 1024) return true;
    if (typeof window !== "undefined" && window.innerWidth && window.innerWidth <= 820 && ("ontouchstart" in window || (navigator.maxTouchPoints || 0) > 1)) return true;
  } catch (err) {
    _logShelfCatch("isMobileTier", err);
  }
  return false;
}

function getSharedSanctuaryCache() {
  if (typeof window === "undefined") return null;
  if (!window.__STORM_SANCTUARY_SHARED_CACHE) {
    window.__STORM_SANCTUARY_SHARED_CACHE = {
      roomsMeta: null,
      roomsMetaPromise: null,
      propsPetsMeta: null,
      propsPetsMetaPromise: null,
      textures: new Map(),
      texPromises: new Map(),
      envRT: null,
      envRenderer: null,
      headbandPool: new Map(),
      plaquePool: new Map(),
      edgeTex: null,
      aoStripTex: null,
      contactShadowTex: null,
      candleBloomTex: null,
    };
  }
  return window.__STORM_SANCTUARY_SHARED_CACHE;
}

function getGlobalBookTexCache() {
  if (typeof window === "undefined") return new Map();
  if (!window.__STORM_SHELF_BOOK_TEX_CACHE) {
    window.__STORM_SHELF_BOOK_TEX_CACHE = new Map();
  }
  return window.__STORM_SHELF_BOOK_TEX_CACHE;
}

function quantizeHeadbandKey(baseColor) {
  const dark = isDarkHex(baseColor);
  const c = new THREE.Color(baseColor || "#4a2c1a");
  const hsl = {};
  c.getHSL(hsl);
  // Quantize to <= 12 pooled keys globally (6 hue buckets x light/dark)
  const hBucket = Math.floor(((hsl.h % 1) + 1) % 1 * 6) % 6;
  return `${dark ? "d" : "l"}_${hBucket}`;
}

const SERIES_PALETTE = [
  "#174c3c", "#5d1d28", "#1a2c50", "#472c1a", "#204952",
  "#4a2248", "#663b1b", "#2d4225", "#2d3544", "#6d2c1c",
];

const ROOM_ASPECT = 16 / 9;
const CAM_FOV = 34;
const PLANE_Z = -1.10;
const OUTDOOR_Z = -3.80;
const GLASS_Z = -1.135;

function hashStr(s) {
  let h = 2166136261 >>> 0;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function shadeHex(hex, amt) {
  const c = new THREE.Color(hex || "#4a2c1a");
  const hsl = {};
  c.getHSL(hsl);
  hsl.l = Math.max(0.03, Math.min(0.95, hsl.l + amt));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return "#" + c.getHexString();
}

function isDarkHex(hex) {
  const c = new THREE.Color(hex || "#222222");
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114 < 0.5;
}

function drawCoverFit(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width || w;
  const ih = img.naturalHeight || img.height || h;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) * 0.5;
  const sy = (ih - sh) * 0.5;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function extractSpineColorFromImage(img, fallbackHex) {
  try {
    const cv = document.createElement("canvas");
    cv.width = 16;
    cv.height = 16;
    const g = cv.getContext("2d");
    g.drawImage(img, 0, 0, 16, 16);
    // Sample upper-left cover edge purely in sRGB (avoid Three.js linear->sRGB double gamma!)
    const data = g.getImageData(0, 1, 5, 10).data;
    let rSum = 0, gSum = 0, bSum = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      rSum += data[i] / 255;
      gSum += data[i + 1] / 255;
      bSum += data[i + 2] / 255;
      n++;
    }
    if (!n) return fallbackHex;
    const r = rSum / n, gr = gSum / n, b = bSum / n;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
    let h = 0, s = 0, l = (max + min) * 0.5;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((gr - b) / d + (gr < b ? 6 : 0)) / 6;
      else if (max === gr) h = ((b - r) / d + 2) / 6;
      else h = ((r - gr) / d + 4) / 6;
    }
    // Deep, rich leather/cloth spine tones strictly in sRGB [0.14..0.30] lightness!
    l = Math.max(0.14, Math.min(0.30, l * 0.72));
    s = Math.max(0.26, Math.min(0.68, s * 1.15));
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const toHex = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0");
    return "#" + toHex(hue2rgb(h + 1 / 3)) + toHex(hue2rgb(h)) + toHex(hue2rgb(h - 1 / 3));
  } catch (_e) {
    return fallbackHex;
  }
}

function wrapTextClamped(ctx, text, maxW, maxLines, startSize, minSize, fontFamily) {
  const words = String(text || "Untitled").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: ["Untitled"], size: minSize };
  for (let sz = startSize; sz >= minSize; sz -= 2) {
    ctx.font = `700 ${sz}px ${fontFamily}`;
    const lines = [];
    let cur = "";
    let bad = false;
    for (const w of words) {
      if (ctx.measureText(w).width > maxW) { bad = true; break; }
      const nxt = cur ? cur + " " + w : w;
      if (ctx.measureText(nxt).width <= maxW) cur = nxt;
      else { if (cur) lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (!bad && lines.length <= maxLines) return { lines, size: sz };
  }
  ctx.font = `700 ${minSize}px ${fontFamily}`;
  const lines = [];
  let cur = "";
  for (const w of words) {
    const nxt = cur ? cur + " " + w : w;
    if (ctx.measureText(nxt).width <= maxW || !cur) cur = nxt;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, maxLines);
  for (let i = 0; i < out.length; i++) {
    let ln = out[i];
    if (ctx.measureText(ln).width > maxW) {
      while (ln.length > 1 && ctx.measureText(ln + "...").width > maxW) ln = ln.slice(0, -1);
      out[i] = ln + "...";
    }
  }
  return { lines: out, size: minSize };
}

function decoratePhysicalCover(ctx, W, H) {
  const hinge = ctx.createLinearGradient(0, 0, Math.round(W * 0.085), 0);
  hinge.addColorStop(0.0, "rgba(0,0,0,0.42)");
  hinge.addColorStop(0.32, "rgba(0,0,0,0.12)");
  hinge.addColorStop(0.55, "rgba(255,248,230,0.14)");
  hinge.addColorStop(0.76, "rgba(0,0,0,0.14)");
  hinge.addColorStop(1.0, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, Math.round(W * 0.085), H);

  const edgeR = ctx.createLinearGradient(W - 18, 0, W, 0);
  edgeR.addColorStop(0, "rgba(0,0,0,0)");
  edgeR.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = edgeR;
  ctx.fillRect(W - 18, 0, 18, H);
}

function makePageEdgeTexture() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 256;
  const g = cv.getContext("2d");
  g.fillStyle = "#e3d6bc";
  g.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 128; x++) {
    const wave = Math.sin(x * 1.9) * 10 + ((x * 29) % 20) - 10;
    const v = Math.max(176, Math.min(242, Math.round(218 + wave)));
    g.fillStyle = `rgb(${v},${v - 11},${v - 30})`;
    g.fillRect(x, 0, 1, 256);
  }
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "rgba(68,46,24,0.34)");
  grad.addColorStop(0.14, "rgba(68,46,24,0)");
  grad.addColorStop(0.86, "rgba(68,46,24,0)");
  grad.addColorStop(1, "rgba(68,46,24,0.34)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUnderShelfAOTexture() {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 128;
  const g = cv.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, "rgba(0,0,0,0.48)");
  grad.addColorStop(0.42, "rgba(0,0,0,0.14)");
  grad.addColorStop(1.0, "rgba(0,0,0,0.0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, "rgba(0,0,0,0.68)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.28)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHeadbandTexture(baseColor) {
  const shared = getSharedSanctuaryCache();
  const key = quantizeHeadbandKey(baseColor);
  if (shared && shared.headbandPool.has(key)) {
    return shared.headbandPool.get(key);
  }
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 16;
  const g = cv.getContext("2d");
  const c2 = isDarkHex(baseColor) ? "#d6b064" : "#7c2d2d";
  for (let x = 0; x < 64; x += 8) {
    g.fillStyle = (x / 8) % 2 === 0 ? c2 : "#ede2c8";
    g.fillRect(x, 0, 8, 16);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (shared) shared.headbandPool.set(key, tex);
  return tex;
}

function makeSpineTextureSet(book, baseColor, hasBands, seriesNum, opts = {}) {
  const mobile = Boolean(opts && opts.mobile);
  const W = (opts && opts.width) || (mobile ? 192 : 256);
  const H = (opts && opts.height) || (mobile ? 384 : 512);
  const dark = isDarkHex(baseColor);

  const albCv = document.createElement("canvas");
  albCv.width = W; albCv.height = H;
  const g = albCv.getContext("2d");

  let metCv = null, mg = null, rghCv = null, rg = null;
  if (dark) {
    metCv = document.createElement("canvas");
    metCv.width = W; metCv.height = H;
    mg = metCv.getContext("2d");
    mg.fillStyle = "#161616"; mg.fillRect(0, 0, W, H);
    rghCv = document.createElement("canvas");
    rghCv.width = W; rghCv.height = H;
    rg = rghCv.getContext("2d");
    rg.fillStyle = "#e6e6e6"; rg.fillRect(0, 0, W, H);
  }

  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0.0, shadeHex(baseColor, -0.20));
  grad.addColorStop(0.20, baseColor);
  grad.addColorStop(0.5, shadeHex(baseColor, 0.09));
  grad.addColorStop(0.80, baseColor);
  grad.addColorStop(1.0, shadeHex(baseColor, -0.20));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const vGrad = g.createLinearGradient(0, 0, 0, H);
  vGrad.addColorStop(0, "rgba(0,0,0,0.32)");
  vGrad.addColorStop(0.08, "rgba(0,0,0,0)");
  vGrad.addColorStop(0.92, "rgba(0,0,0,0)");
  vGrad.addColorStop(1, "rgba(0,0,0,0.36)");
  g.fillStyle = vGrad;
  g.fillRect(0, 0, W, H);

  const foil = dark ? "#f5d98a" : "#1c1108";
  const textFoil = dark ? "#fff3d1" : "#1a0f07";
  const embossStroke = dark ? "rgba(8,5,2,0.82)" : "rgba(255,248,232,0.55)";

  const drawFoil = (fn) => {
    g.fillStyle = foil; g.strokeStyle = foil; fn(g, false);
    if (dark && mg && rg) {
      mg.fillStyle = "#ffffff"; mg.strokeStyle = "#ffffff"; fn(mg, true);
      rg.fillStyle = "#969696"; rg.strokeStyle = "#969696"; fn(rg, true);
    }
  };

  const padX = Math.round(W * 0.07);
  const bandW = W - padX * 2;
  const lineH = Math.max(2, Math.round(H * 0.0045));
  const bandOff = Math.max(3, Math.round(H * 0.006));
  const bandYs = hasBands
    ? [Math.round(H * 0.09), Math.round(H * 0.178), Math.round(H * 0.822), Math.round(H * 0.91)]
    : [Math.round(H * 0.062), Math.round(H * 0.938)];
  drawFoil((ctx) => {
    for (const y of bandYs) {
      ctx.fillRect(padX, y - bandOff, bandW, lineH);
      ctx.fillRect(padX, y + bandOff, bandW, lineH);
    }
    if (hasBands) {
      ctx.lineWidth = Math.max(1.5, W * 0.008);
      ctx.strokeRect(padX + 4, Math.round(H * 0.201), bandW - 8, Math.round(H * 0.598));
    }
  });

  // Crisp 2-line auto-wrapped spine title along vertical axis (aspect-accurate!)
  const maxTitleLen = Math.round(H * (hasBands ? 0.55 : 0.71));
  const rawTitle = String(book.title || "Untitled").trim();
  const titleCY = Math.round(H * 0.492);
  const fontFam = 'Georgia, "Times New Roman", serif';
  const startSz = Math.max(18, Math.round(W * 0.145));
  const minSz = Math.max(11, Math.round(W * 0.085));

  const measureWrap2 = (ctx, text, maxW, maxLines, szHi, szLo) => {
    const words = text.split(/\s+/).filter(Boolean);
    if (!words.length) return { lines: ["Untitled"], size: szLo };
    for (let sz = szHi; sz >= szLo; sz -= 2) {
      ctx.font = `700 ${sz}px ${fontFam}`;
      if (ctx.measureText(text).width <= maxW) {
        return { lines: [text], size: sz };
      }
      if (maxLines >= 2 && words.length >= 2) {
        const lines = [];
        let cur = "";
        let ok = true;
        for (const w of words) {
          if (ctx.measureText(w).width > maxW) { ok = false; break; }
          const nxt = cur ? cur + " " + w : w;
          if (ctx.measureText(nxt).width <= maxW) cur = nxt;
          else { if (cur) lines.push(cur); cur = w; }
        }
        if (cur) lines.push(cur);
        if (ok && lines.length <= maxLines) return { lines, size: sz };
      }
    }
    ctx.font = `700 ${szLo}px ${fontFam}`;
    const lines = [];
    let cur = "";
    for (const w of words) {
      const nxt = cur ? cur + " " + w : w;
      if (ctx.measureText(nxt).width <= maxW || !cur) cur = nxt;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    const out = lines.slice(0, maxLines);
    for (let i = 0; i < out.length; i++) {
      let ln = out[i];
      if (ctx.measureText(ln).width > maxW) {
        while (ln.length > 2 && ctx.measureText(ln + "...").width > maxW) ln = ln.slice(0, -1);
        out[i] = ln + "...";
      }
    }
    return { lines: out, size: szLo };
  };

  const wrapped = measureWrap2(g, rawTitle, maxTitleLen, 2, startSz, minSz);
  const fs = wrapped.size;
  const lineStep = Math.round(fs * 1.18);

  const renderTitleTo = (ctx, isMask) => {
    ctx.save();
    ctx.translate(W * 0.5, titleCY);
    ctx.rotate(-Math.PI * 0.5);
    ctx.font = `700 ${fs}px ${fontFam}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const startY = -((wrapped.lines.length - 1) * lineStep) * 0.5;
    for (let i = 0; i < wrapped.lines.length; i++) {
      const ly = startY + i * lineStep;
      const ln = wrapped.lines[i];
      if (!isMask) {
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(2, Math.round(fs * 0.13));
        ctx.strokeStyle = embossStroke;
        ctx.strokeText(ln, 0, ly + 1);
        ctx.fillStyle = textFoil;
        ctx.fillText(ln, 0, ly);
      } else {
        ctx.fillText(ln, 0, ly);
      }
    }
    ctx.restore();
  };

  renderTitleTo(g, false);
  if (dark && mg && rg) {
    mg.fillStyle = "#ffffff";
    renderTitleTo(mg, true);
    rg.fillStyle = "#8c8c8c";
    renderTitleTo(rg, true);
  }

  const badge = (seriesNum !== null && seriesNum !== undefined && String(seriesNum).trim())
    ? String(seriesNum).trim()
    : (book.format ? String(book.format).toUpperCase() : "");
  if (badge) {
    const by = Math.round(H * (hasBands ? 0.865 : 0.887));
    const bfs = Math.max(12, Math.round(W * (seriesNum ? 0.125 : 0.095)));
    g.save();
    g.font = `700 ${bfs}px ${fontFam}`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = Math.max(2, Math.round(bfs * 0.12));
    g.strokeStyle = embossStroke;
    g.strokeText(badge, W * 0.5, by + 1);
    g.fillStyle = foil;
    g.fillText(badge, W * 0.5, by);
    g.restore();
    if (dark && mg && rg) {
      mg.fillStyle = "#ffffff"; mg.font = `700 ${bfs}px ${fontFam}`;
      mg.textAlign = "center"; mg.textBaseline = "middle";
      mg.fillText(badge, W * 0.5, by);
      rg.fillStyle = "#909090"; rg.font = `700 ${bfs}px ${fontFam}`;
      rg.textAlign = "center"; rg.textBaseline = "middle";
      rg.fillText(badge, W * 0.5, by);
    }
  }

  const map = new THREE.CanvasTexture(albCv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;

  let metalnessMap = null;
  let roughnessMap = null;
  if (dark && metCv && rghCv) {
    metalnessMap = new THREE.CanvasTexture(metCv);
    metalnessMap.colorSpace = THREE.NoColorSpace;
    metalnessMap.generateMipmaps = false;
    metalnessMap.minFilter = THREE.LinearFilter;
    metalnessMap.magFilter = THREE.LinearFilter;

    roughnessMap = new THREE.CanvasTexture(rghCv);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.generateMipmaps = false;
    roughnessMap.minFilter = THREE.LinearFilter;
    roughnessMap.magFilter = THREE.LinearFilter;
  }

  return { map, metalnessMap, roughnessMap };
}

function makeMinimalLeatherCoverTexture(book, baseColor, isBack = false, opts = {}) {
  const mobile = Boolean(opts && opts.mobile);
  const W = (opts && opts.width) || (mobile ? 192 : (isBack ? 256 : 384));
  const H = (opts && opts.height) || (mobile ? 384 : (isBack ? 384 : 512));
  const sc = Math.min(W / 512, H / 768);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, shadeHex(baseColor, 0.10));
  grad.addColorStop(0.5, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, -0.16));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const pad1 = Math.round(W * 0.07);
  const pad2 = Math.round(W * 0.095);
  const foil = isDarkHex(baseColor) ? "#e8c474" : "#26180a";
  g.strokeStyle = foil;
  g.lineWidth = Math.max(1.5, 3 * sc);
  g.strokeRect(pad1, pad1, W - pad1 * 2, H - pad1 * 2);
  g.lineWidth = Math.max(0.8, 1.2 * sc);
  g.strokeRect(pad2, pad2, W - pad2 * 2, H - pad2 * 2);

  const safeW = Math.max(60, W - pad2 * 2 - Math.round(W * 0.08));
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = isDarkHex(baseColor) ? "#f9ecc8" : "#201308";

  if (isBack) {
    const wrapped = wrapTextClamped(g, book.title || "", safeW, 3, Math.max(14, Math.round(30 * sc)), Math.max(10, Math.round(18 * sc)), 'Georgia, "Times New Roman", serif');
    g.font = `700 ${wrapped.size}px Georgia, "Times New Roman", serif`;
    wrapped.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, H * 0.28 + i * wrapped.size * 1.28));

    const metaLines = [];
    if (Array.isArray(book.authors) && book.authors.length) metaLines.push(book.authors.join(", "));
    if (book.series) metaLines.push(book.series + (book.series_index ? ` #${book.series_index}` : ""));
    if (book.format) metaLines.push(`${String(book.format).toUpperCase()} - ${book.total_pages || "?"} p.`);
    g.fillStyle = foil;
    const ruleW = Math.round(W * 0.22);
    g.fillRect(W * 0.5 - ruleW * 0.5, H * 0.44, ruleW, Math.max(1, Math.round(2 * sc)));
    g.fillStyle = isDarkHex(baseColor) ? "rgba(249,236,200,0.82)" : "rgba(32,19,8,0.8)";
    let my = H * 0.52;
    for (const ml of metaLines) {
      const w = wrapTextClamped(g, ml, safeW, 2, Math.max(11, Math.round(22 * sc)), Math.max(9, Math.round(15 * sc)), 'Georgia, "Times New Roman", serif');
      g.font = `500 ${w.size}px Georgia, "Times New Roman", serif`;
      w.lines.forEach((ln) => { g.fillText(ln, W * 0.5, my); my += w.size * 1.32; });
      my += Math.round(10 * sc);
    }
    g.font = `600 ${Math.max(8, Math.round(13 * sc))}px "Century Gothic", sans-serif`;
    g.globalAlpha = 0.55;
    g.fillText("STORM READER", W * 0.5, H - Math.round(H * 0.10));
    g.globalAlpha = 1;
  } else {
    const wrapped = wrapTextClamped(g, book.title || "Untitled", safeW, 4, Math.max(16, Math.round(40 * sc)), Math.max(11, Math.round(20 * sc)), 'Georgia, "Times New Roman", serif');
    g.font = `700 ${wrapped.size}px Georgia, "Times New Roman", serif`;
    const lh = wrapped.size * 1.28;
    const sy = H * 0.40 - ((wrapped.lines.length - 1) * lh) * 0.5;
    wrapped.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, sy + i * lh));

    g.fillStyle = foil;
    const ruleW = Math.round(W * 0.23);
    g.fillRect(W * 0.5 - ruleW * 0.5, H * 0.64, ruleW, Math.max(1, Math.round(2 * sc)));
    const auth = Array.isArray(book.authors) && book.authors.length ? book.authors[0] : "";
    if (auth) {
      const aw = wrapTextClamped(g, auth, safeW, 2, Math.max(12, Math.round(24 * sc)), Math.max(10, Math.round(16 * sc)), 'Georgia, "Times New Roman", serif');
      g.font = `500 ${aw.size}px Georgia, "Times New Roman", serif`;
      aw.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, H * 0.73 + i * aw.size * 1.24));
    }
    decoratePhysicalCover(g, W, H);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makePlaqueTexture(label, brassHex) {
  const shared = getSharedSanctuaryCache();
  const key = `${String(label || "").trim()}|${String(brassHex || "")}`;
  if (shared && shared.plaquePool.has(key)) {
    return shared.plaquePool.get(key);
  }
  const cv = document.createElement("canvas");
  cv.width = 384; cv.height = 56;
  const g = cv.getContext("2d");
  const base = shadeHex(brassHex, -0.05);
  const grad = g.createLinearGradient(0, 0, 0, 56);
  grad.addColorStop(0, shadeHex(base, 0.14));
  grad.addColorStop(0.5, base);
  grad.addColorStop(1, shadeHex(base, -0.14));
  g.fillStyle = grad; g.fillRect(0, 0, 384, 56);
  g.strokeStyle = "rgba(24,14,4,0.88)"; g.lineWidth = 3; g.strokeRect(3, 3, 378, 50);
  g.strokeStyle = "rgba(255,232,174,0.34)"; g.lineWidth = 1.2; g.strokeRect(7, 7, 370, 42);
  let txt = String(label || "").trim();
  if (txt.length > 26) txt = txt.slice(0, 24) + "...";
  let fs = 23;
  g.font = `700 ${fs}px Georgia, "Times New Roman", serif`;
  while (g.measureText(txt).width > 330 && fs > 14) { fs -= 2; g.font = `700 ${fs}px Georgia, "Times New Roman", serif`; }
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "rgba(255,240,198,0.28)"; g.fillText(txt, 192, 29);
  g.fillStyle = "#160b03"; g.fillText(txt, 192, 28);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (shared) shared.plaquePool.set(key, tex);
  return tex;
}

/* ---------- Custom GLSL Shaders (WebGL1 & WebGL2 compatible) ---------- */

const ROOM_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ROOM_FRAG = `
  uniform sampler2D tRoom;
  uniform sampler2D tNormal;
  uniform sampler2D tMask;
  uniform sampler2D tFire;
  uniform float uTime;
  uniform float uLampOn;
  uniform float uFireOn;
  uniform float uCandleOn;
  uniform float uBrightness;
  uniform float uWeatherMode; // 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night
  uniform float uLightning;
  uniform vec2 uLampUv;
  uniform vec2 uHearthUv;
  uniform vec2 uCandleUv;
  uniform vec2 uHoverUv;
  uniform float uHoverAmt;
  uniform vec4 uHearthRect; // x0, yBottomGL, x1, yTopGL
  uniform vec2 uWinUv;
  uniform vec3 uTintWood;
  uniform float uHasTintWood;
  uniform vec3 uTintWall;
  uniform float uHasTintWall;
  uniform vec3 uGrade;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  vec3 applyTint(vec3 col, vec3 tint, float amt) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 target = tint * clamp(lum * 2.15 + 0.05, 0.0, 2.2);
    return mix(col, target, amt);
  }

  void main() {
    vec3 col = texture2D(tRoom, vUv).rgb;
    vec3 mask = texture2D(tMask, vUv).rgb;
    float fireMask = texture2D(tFire, vUv).r;
    vec3 nrm = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;

    // 1. Cut window glass panes transparent cleanly (mullions & lamps stay 100% opaque!)
    float glassCut = smoothstep(0.18, 0.82, mask.b);
    float alpha = 1.0 - glassCut;
    if (alpha < 0.01) discard;

    // 2. Semantic custom wood & wall tinting (preserves photographic grain & carving shadows!)
    if (uHasTintWood > 0.5) {
      col = applyTint(col, uTintWood, mask.r * 0.72);
    }
    if (uHasTintWall > 0.5) {
      col = applyTint(col, uTintWall, mask.g * 0.82);
    }

    // 3. Weather-driven room ambient exposure
    float winAmbient = 1.0;
    vec3 winTint = vec3(1.0, 0.94, 0.84);
    if (uWeatherMode > 0.5 && uWeatherMode < 1.5) { winAmbient = 1.12; winTint = vec3(1.0, 0.93, 0.76); } // sun
    else if (uWeatherMode > 1.5 && uWeatherMode < 2.5) { winAmbient = 0.74; winTint = vec3(0.76, 0.86, 1.0); } // rain
    else if (uWeatherMode > 2.5 && uWeatherMode < 3.5) { winAmbient = 0.56; winTint = vec3(0.68, 0.80, 1.0); } // storm
    else if (uWeatherMode > 3.5 && uWeatherMode < 4.5) { winAmbient = 0.88; winTint = vec3(0.84, 0.92, 1.0); } // snow
    else if (uWeatherMode > 5.5) { winAmbient = 0.68; winTint = vec3(0.76, 0.86, 0.98); } // hail
    else if (uWeatherMode > 4.5) { winAmbient = 0.44; winTint = vec3(0.62, 0.74, 0.98); } // night

    vec3 lit = col * (0.48 + 0.52 * winAmbient) * mix(vec3(1.0), winTint, 0.25) * uGrade;

    // 4. Live Banker's lamp warm spill with normal relief
    if (uLampOn > 0.01) {
      vec2 dL = (vUv - uLampUv) * vec2(1.78, 1.0);
      float distL = length(dL);
      vec3 lDir = normalize(vec3(-dL, 0.35));
      float ndl = clamp(dot(nrm, lDir) * 0.5 + 0.5, 0.25, 1.0);
      float falloff = exp(-distL * 2.8) * uLampOn;
      lit += col * vec3(1.0, 0.78, 0.42) * falloff * ndl * 0.95;
      lit += vec3(0.16, 0.11, 0.04) * exp(-distL * 5.4) * uLampOn;
    }

    // 4b. Warm Candle / Lampada localized glow on mantel/desk hotspot
    if (uCandleOn > 0.01) {
      float cFlick = 0.92 + 0.045 * sin(uTime * 1.35 + 0.7) + 0.025 * sin(uTime * 2.45 + 2.1);
      vec2 dC = (vUv - uCandleUv) * vec2(1.78, 1.0);
      float distC = length(dC);
      vec3 lDirC = normalize(vec3(-dC, 0.25));
      float ndlC = clamp(dot(nrm, lDirC) * 0.5 + 0.5, 0.30, 1.0);
      float fallC = exp(-distC * 5.2) * cFlick * uCandleOn;
      lit += col * vec3(1.0, 0.72, 0.34) * fallC * ndlC * 0.92;
      lit += vec3(0.22, 0.13, 0.04) * exp(-distC * 11.5) * cFlick * uCandleOn;
    }

    // 5. Outdoor window daylight / subtle diagonal sunbeam shaft + lightning flash entering room from LEFT!
    vec2 dW = (vUv - uWinUv) * vec2(1.55, 0.9);
    float distW = length(dW);
    float winBounce = exp(-distW * 1.9);
    vec3 lDirW = normalize(vec3(uWinUv.x - vUv.x, uWinUv.y - vUv.y, 0.5));
    float ndlW = clamp(dot(nrm, lDirW) * 0.45 + 0.55, 0.3, 1.0);
    lit += col * winTint * winBounce * ndlW * (uWeatherMode > 0.5 && uWeatherMode < 1.5 ? 0.38 : 0.16);
    if (uWeatherMode < 1.5) {
      vec2 beamRel = (vUv - vec2(uWinUv.x - 0.04, uWinUv.y + 0.10)) * vec2(1.55, 1.0);
      vec2 beamDir = normalize(vec2(0.76, -0.65));
      float along = dot(beamRel, beamDir);
      float perp = abs(dot(beamRel, vec2(-beamDir.y, beamDir.x)));
      float coneW = mix(0.14, 0.36, clamp(along, 0.0, 1.0));
      float shaft = smoothstep(-0.04, 0.16, along) * (1.0 - smoothstep(0.65, 1.18, along)) * exp(-pow(perp / coneW, 2.0));
      float paneMod = 0.82 + 0.18 * sin(perp * 26.0 + uTime * 0.12);
      float beamStrength = (uWeatherMode > 0.5) ? 0.24 : 0.10;
      lit += (col * 0.55 + vec3(0.24, 0.19, 0.10)) * vec3(1.0, 0.93, 0.75) * shaft * paneMod * beamStrength;
    }
    if (uLightning > 0.01) {
      lit += (col * 1.2 + vec3(0.12, 0.18, 0.30)) * winBounce * uLightning * 0.95;
    }

    // 6. Live Roaring Hearth Firelight + Multi-Tongue GLSL Flames, Charred Logs & Ember Bed strictly inside fireMask!
    if (fireMask > 0.01) {
      vec2 hrSize = max(uHearthRect.zw - uHearthRect.xy, vec2(0.05));
      vec2 hl = clamp((vUv - uHearthRect.xy) / hrSize, 0.0, 1.0); // (0..1, 0=bottom, 1=top)

      // Darken baked photo fire into realistic soot/brick firebox cavity so OFF=cold ash, ON=crisp procedural flames
      vec3 cavity = mix(col * 0.16, vec3(0.025, 0.015, 0.010), 0.75);
      // Lightweight procedural heat-shimmer on back-wall soot above active flames (no nested texture fetch)
      if (uFireOn > 0.01 && hl.y > 0.35) {
        float shimmerAmt = 0.22 + 0.035 * sin(hl.y * 28.0 - uTime * 9.5 + hl.x * 12.0);
        cavity = mix(cavity, col * shimmerAmt, 0.42 * uFireOn);
      }

      // Crossed dark charred oak logs + iron grate bar across lower firebox
      float logY1 = 0.16 + (hl.x - 0.5) * 0.18;
      float logY2 = 0.17 - (hl.x - 0.5) * 0.16;
      float logMask1 = (1.0 - smoothstep(0.042, 0.068, abs(hl.y - logY1))) * smoothstep(0.10, 0.20, hl.x) * (1.0 - smoothstep(0.78, 0.88, hl.x));
      float logMask2 = (1.0 - smoothstep(0.040, 0.064, abs(hl.y - logY2))) * smoothstep(0.14, 0.24, hl.x) * (1.0 - smoothstep(0.82, 0.90, hl.x));
      float grateBar = (1.0 - smoothstep(0.010, 0.020, abs(hl.y - 0.11))) * smoothstep(0.06, 0.14, hl.x) * (1.0 - smoothstep(0.86, 0.94, hl.x));
      float logMask = max(logMask1, logMask2);

      float barkGrain = 0.65 + 0.55 * fbm(vec2(hl.x * 36.0, hl.y * 18.0 + 2.7));
      vec3 logCol = vec3(0.042, 0.025, 0.016) * barkGrain;
      float emberCrack = fbm(vec2(hl.x * 18.0, hl.y * 22.0 + 1.3));
      float pulseEmb = 0.72 + 0.28 * sin(uTime * 4.1 + emberCrack * 9.0);
      vec3 emberFissures = vec3(1.0, 0.28, 0.03) * smoothstep(0.58, 0.82, emberCrack) * (1.0 - smoothstep(0.0, 0.30, hl.y)) * pulseEmb * uFireOn;

      // Glowing coal/ember bed along firebox floor (rich orange-red coals with dark ash contrast)
      float bedMask = (1.0 - smoothstep(0.02, 0.24, hl.y)) * smoothstep(0.08, 0.20, hl.x) * (1.0 - smoothstep(0.80, 0.92, hl.x));
      float bedNoise = fbm(vec2(hl.x * 16.0, hl.y * 14.0 - uTime * 0.4));
      vec3 coalCol = mix(vec3(0.32, 0.05, 0.005), vec3(1.0, 0.42, 0.04), smoothstep(0.32, 0.76, bedNoise)) * (0.78 + 0.22 * sin(uTime * 3.4 + hl.x * 11.0));
      cavity = mix(cavity, coalCol * (0.14 + 1.15 * uFireOn), bedMask * 0.88);
      cavity = mix(cavity, logCol + emberFissures * 1.10, logMask * 0.94);
      cavity = mix(cavity, vec3(0.028, 0.024, 0.020), grateBar * 0.94);

      vec3 fireResult = cavity;
      if (uFireOn > 0.01) {
        float flick = 0.90 + 0.055 * sin(uTime * 1.15) + 0.032 * sin(uTime * 1.95 + 1.4) + 0.018 * sin(uTime * 2.75 + 2.9);
        // 3-layer domain-warped turbulent licking flames (sculpted crimson->orange->gold, NO blown white blob!)
        float tx = (hl.x - 0.5) * 2.0;
        float adv1 = fbm(vec2(hl.x * 5.2, hl.y * 4.4 - uTime * 2.2));
        float adv2 = fbm(vec2(hl.x * 8.6 + 4.3, hl.y * 6.4 - uTime * 3.4));
        float warpX = (adv1 - 0.5) * 0.44 + (adv2 - 0.5) * 0.24;

        // 3 distinct separated swirling flame tongues curling gracefully upward
        float tL = exp(-pow((tx + 0.40 + warpX * 0.95 + sin(uTime * 2.4 + hl.y * 6.2) * 0.08) / mix(0.22, 0.065, hl.y), 2.0));
        float tC = exp(-pow((tx - 0.02 + warpX * 1.15 + sin(uTime * 2.8 + hl.y * 7.4 + 1.1) * 0.09) / mix(0.28, 0.080, hl.y), 2.0));
        float tR = exp(-pow((tx - 0.38 + warpX * 0.95 + cos(uTime * 2.6 + hl.y * 6.4) * 0.08) / mix(0.21, 0.060, hl.y), 2.0));
        float tongues = tL * 0.85 + tC * 1.05 + tR * 0.80;

        // High-frequency carved negative-space licks so flames look sharp & photographic
        float lick = fbm(vec2((tx + warpX * 1.1) * 6.4, hl.y * 5.2 - uTime * 3.6));
        float carve = smoothstep(0.24, 0.80, lick);
        float vEnv = smoothstep(0.08, 0.26, hl.y) * (1.0 - smoothstep(0.36, 0.92, hl.y));
        float flame = clamp(tongues * carve * vEnv * 1.42 - 0.06, 0.0, 1.0);
        // Keep dark charred logs crisp across bottom front of flames for real depth!
        float frontLogOccl = logMask1 * smoothstep(0.28, 0.12, hl.y) * 0.72;
        flame *= (1.0 - frontLogOccl);

        // Balanced cinematic flame color ramp (ACES-friendly, keeps orange & crimson rich!)
        vec3 fCol = mix(vec3(0.55, 0.05, 0.005), vec3(0.95, 0.26, 0.02), smoothstep(0.06, 0.38, flame));
        fCol = mix(fCol, vec3(1.0, 0.56, 0.07), smoothstep(0.38, 0.72, flame));
        fCol = mix(fCol, vec3(1.0, 0.88, 0.42), smoothstep(0.76, 0.98, flame));
        float blueOxy = smoothstep(0.26, 0.13, hl.y) * smoothstep(0.10, 0.35, hl.y) * smoothstep(0.18, 0.65, flame) * 0.45;
        fCol = mix(fCol, vec3(0.22, 0.38, 0.92), blueOxy);

        // Warm inner firebox glow on soot bricks behind flames
        vec3 wallBounce = vec3(0.88, 0.30, 0.06) * exp(-length(vec2(tx * 0.95, (hl.y - 0.32) * 1.4)) * 1.85) * 0.44 * flick;
        fireResult = cavity + wallBounce + fCol * flame * (1.18 * flick);
      }
      lit = mix(lit, fireResult, clamp(fireMask * 1.15, 0.0, 1.0));
    }

    if (uFireOn > 0.01) {
      float flick = 0.90 + 0.055 * sin(uTime * 1.15) + 0.032 * sin(uTime * 1.95 + 1.4) + 0.018 * sin(uTime * 2.75 + 2.9);
      // Warm dancing hearth bounce onto stone mantel, floor & right carved pilaster
      vec2 dF = (vUv - uHearthUv) * vec2(1.68, 1.0);
      float distF = length(dF);
      float bounce = exp(-distF * 2.45) * flick * uFireOn;
      vec3 lDirF = normalize(vec3(-dF, 0.32));
      float ndlF = clamp(dot(nrm, lDirF) * 0.55 + 0.45, 0.25, 1.0);
      lit += col * vec3(1.0, 0.48, 0.14) * bounce * ndlF * 1.28;
      // Soft animated ember warmth pool across the foreground floor boards/stones in front of hearth
      float floorBand = 1.0 - smoothstep(0.0, 0.135, vUv.y);
      float floorPool = exp(-abs(vUv.x - uHearthUv.x) * 2.85) * floorBand * flick * uFireOn;
      float emberWave = 0.90 + 0.10 * sin(uTime * 2.2 + vUv.x * 11.0);
      lit += (col * 0.78 + vec3(0.16, 0.055, 0.012)) * vec3(1.0, 0.52, 0.16) * floorPool * emberWave * 0.54;
    }

    // Subtle interactive hotspot hover glow (lamp / hearth / candle)
    if (uHoverAmt > 0.01) {
      vec2 dH = (vUv - uHoverUv) * vec2(1.78, 1.0);
      float hDist = length(dH);
      float hGlow = exp(-hDist * 16.0) * 0.11 + smoothstep(0.095, 0.068, abs(hDist - 0.078)) * 0.03;
      lit += vec3(1.0, 0.88, 0.65) * hGlow * uHoverAmt;
    }

    // Subtle warm cinematic vignette around study frame edges
    vec2 vigUv = vUv - 0.5;
    float vig = 1.0 - dot(vigUv, vigUv) * 0.34;
    lit *= clamp(vig, 0.72, 1.0);

    lit *= uBrightness;
    gl_FragColor = vec4(lit, alpha);
  }
`;

const OUTDOOR_FRAG = `
  uniform sampler2D tOut;
  uniform float uTime;
  uniform float uWeatherMode; // 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night, 6=hail
  uniform float uLightning;
  uniform float uIntensity;
  uniform vec2 uParallax;
  varying vec2 vUv;

  float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
      mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(1.9, 7.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Locked per-interior vista with subtle parallax + weather-scaled breeze foliage sway
    vec2 uv = (vUv - 0.5) * 0.92 + 0.5 + uParallax;
    float breeze = 0.0022;
    if (uWeatherMode > 2.5 && uWeatherMode < 3.5) breeze = 0.0085 * (0.55 + 0.55 * uIntensity);
    else if (uWeatherMode > 5.5) breeze = 0.0062 * (0.55 + 0.55 * uIntensity);
    else if (uWeatherMode > 1.5 && uWeatherMode < 2.5) breeze = 0.0042 * (0.55 + 0.55 * uIntensity);
    else if (uWeatherMode > 0.5 && uWeatherMode < 1.5) breeze = 0.0028;
    else if (uWeatherMode > 3.5) breeze = 0.0014;
    float swayWave = sin(uTime * 1.45 + uv.y * 5.0 + uv.x * 2.2) * 0.72
                   + sin(uTime * 2.75 + uv.y * 9.5) * 0.28;
    uv.x += swayWave * breeze * smoothstep(0.20, 0.88, uv.y);
    vec2 sUv = clamp(uv, 0.002, 0.998);
    vec3 col = texture2D(tOut, sUv).rgb;
    vec3 colBelow = texture2D(tOut, clamp(sUv - vec2(0.0, 0.0075), 0.002, 0.998)).rgb;
    vec3 colAbove = texture2D(tOut, clamp(sUv + vec2(0.0, 0.0075), 0.002, 0.998)).rgb;

    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float blueDom = clamp((col.b - max(col.r, col.g)) * 2.4 + 0.35, 0.0, 1.0);
    float skyBand = smoothstep(0.42, 0.84, vUv.y);
    float skyMask = clamp(skyBand * smoothstep(0.20, 0.68, lum * 0.86 + blueDom * 0.34), 0.0, 1.0);

    if (uWeatherMode < 0.5) {
      // warm: rich golden-hour warmth & gentle sun shimmer
      float shim = 0.94 + 0.06 * sin(uTime * 0.95 + vUv.x * 4.2 + vUv.y * 2.6);
      col = mix(vec3(lum), col, 1.05) * vec3(1.07, 0.98, 0.86);
      float goldGlow = exp(-length((vUv - vec2(0.64, 0.74)) * vec2(1.0, 1.3)) * 2.4) * shim;
      col += vec3(1.0, 0.84, 0.54) * goldGlow * (0.16 + 0.14 * skyMask);
    } else if (uWeatherMode < 1.5) {
      // sun: bright vivid daylight, diagonal animated volumetric god-rays
      col = mix(vec3(lum), col, 1.12) * vec3(1.10, 1.06, 0.95);
      float rayCoord = vUv.x * 1.35 - vUv.y * 0.62;
      float rays = pow(0.5 + 0.5 * sin(rayCoord * 13.0 + uTime * 0.24), 3.0) * 0.65
                 + pow(0.5 + 0.5 * sin(rayCoord * 23.0 - uTime * 0.16 + 1.4), 3.0) * 0.35;
      float rayEnv = smoothstep(0.16, 0.86, vUv.y) * (0.42 + 0.58 * skyMask);
      float sunBloom = exp(-length((vUv - vec2(0.68, 0.80)) * vec2(1.1, 1.4)) * 2.7);
      col += vec3(1.0, 0.92, 0.66) * (sunBloom * 0.30 + rays * rayEnv * 0.24);
    } else if (uWeatherMode < 2.5) {
      // rain: overcast cool-slate grading, darker wet contrast, distant rain sheets
      col = mix(vec3(lum), col, 0.74);
      col = pow(max(col, vec3(0.001)), vec3(1.12)) * vec3(0.73, 0.82, 0.94);
      float overcast = fbm(vec2(vUv.x * 3.8 - uTime * 0.08, vUv.y * 2.8 + 1.1));
      col = mix(col, vec3(0.35, 0.42, 0.52) * (0.84 + 0.32 * overcast), skyMask * (0.28 + 0.20 * uIntensity));
      vec2 rainSheetUv = vec2(vUv.x * 26.0 + vUv.y * 4.2, vUv.y * 6.0 + uTime * (4.2 + uIntensity * 3.2));
      float farRain = smoothstep(0.70, 0.95, fbm(rainSheetUv)) * 0.11 * uIntensity;
      col += vec3(0.66, 0.78, 0.92) * farRain;
    } else if (uWeatherMode < 3.5) {
      // storm: deep turbulent thundercloud atmosphere + wet darkness
      col = mix(vec3(lum), col, 0.60);
      col = pow(max(col, vec3(0.001)), vec3(1.22)) * vec3(0.49, 0.58, 0.74);
      float tCloud = fbm(vec2(vUv.x * 4.4 - uTime * 0.18, vUv.y * 3.1 + 0.7));
      col = mix(col, vec3(0.14, 0.18, 0.27) * (0.72 + 0.56 * tCloud), skyMask * (0.48 + 0.24 * uIntensity));
      vec2 squallUv = vec2(vUv.x * 30.0 + vUv.y * 7.8, vUv.y * 5.2 + uTime * (6.2 + uIntensity * 4.0));
      float squall = smoothstep(0.66, 0.94, fbm(squallUv)) * 0.14 * uIntensity;
      col += vec3(0.62, 0.76, 0.96) * squall;
    } else if (uWeatherMode < 4.5) {
      // snow: procedural snow frosting/accumulation on upward edges & tree canopies (preserving landscape!)
      float lumBelow = dot(colBelow, vec3(0.299, 0.587, 0.114));
      float lumAbove = dot(colAbove, vec3(0.299, 0.587, 0.114));
      float topEdge = smoothstep(0.014, 0.135, lum - lumBelow) + smoothstep(0.012, 0.12, lumAbove - lum) * 0.42;
      float canopy = smoothstep(0.015, 0.16, col.g - col.r * 0.76);
      float snowNoise = fbm(sUv * vec2(18.0, 24.0) + vec2(3.1, 7.4));
      float microCrystal = vnoise(sUv * vec2(74.0, 102.0));
      float nonSky = 1.0 - skyMask * 0.88;
      float groundBand = 1.0 - smoothstep(0.16, 0.52, vUv.y);
      float snowCover = clamp((topEdge * 0.76 + canopy * 0.48 + groundBand * 0.40 + smoothstep(0.38, 0.80, lum) * 0.34) * (0.56 + 0.58 * snowNoise) * nonSky, 0.0, 0.88);
      snowCover *= (0.48 + 0.52 * uIntensity);
      vec3 frostWhite = mix(vec3(0.80, 0.88, 0.98), vec3(0.97, 0.99, 1.0), 0.52 + 0.48 * microCrystal);
      col = mix(vec3(lum), col, 0.72) * vec3(0.88, 0.94, 1.04);
      col = mix(col, frostWhite, snowCover * 0.76);
      col = mix(col, vec3(0.75, 0.83, 0.93), skyMask * (0.26 + 0.14 * uIntensity));
    } else if (uWeatherMode < 5.5) {
      // night: deep moonlit midnight blue, twinkling starfield, moon halo & distant warm fireflies/lights
      vec3 nightBase = mix(vec3(lum), col, 0.52);
      col = pow(max(nightBase, vec3(0.001)), vec3(1.18)) * vec3(0.20, 0.29, 0.52);
      vec3 nightSky = mix(vec3(0.05, 0.09, 0.20), vec3(0.02, 0.04, 0.11), smoothstep(0.46, 0.96, vUv.y));
      col = mix(col, nightSky, skyMask * 0.78);
      vec2 moonPos = vec2(0.34, 0.80);
      float mDist = length((vUv - moonPos) * vec2(1.0, 1.45));
      float moonDisc = (1.0 - smoothstep(0.026, 0.050, mDist)) * skyMask;
      float moonHalo = exp(-mDist * 4.5) * (0.35 + 0.65 * skyMask);
      col += vec3(0.84, 0.91, 1.0) * (moonDisc * 0.92 + moonHalo * 0.42);
      vec2 sg = vUv * vec2(58.0, 86.0);
      vec2 sid = floor(sg);
      vec2 sf = fract(sg) - 0.5;
      float sRand = h21(sid);
      float st = step(0.968, sRand) * (1.0 - smoothstep(0.03, 0.26, length(sf)));
      float tw = 0.52 + 0.48 * sin(uTime * (1.7 + h21(sid + 9.1) * 3.1) + sRand * 28.0);
      vec3 starTint = mix(vec3(0.80, 0.88, 1.0), vec3(1.0, 0.94, 0.82), fract(sRand * 17.3));
      col += starTint * st * tw * skyMask * 1.25;
      // Soft warm distant fireflies / lantern pinpricks in lower foliage & horizon
      vec2 fg = vUv * vec2(20.0, 28.0);
      vec2 fid = floor(fg);
      vec2 fDrift = vec2(
        sin(uTime * (0.65 + h21(fid) * 0.85) + h21(fid) * 12.0),
        cos(uTime * (0.55 + h21(fid + 3.7) * 0.75) + h21(fid) * 9.0)
      ) * 0.24;
      vec2 ff = fract(fg) - 0.5 - fDrift;
      float fDot = step(0.954, h21(fid + 5.2)) * (1.0 - smoothstep(0.02, 0.18, length(ff)));
      float fPulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.4 + h21(fid) * 2.1) + h21(fid) * 19.0), 2.0);
      float lowerMask = (1.0 - skyMask) * smoothstep(0.06, 0.22, vUv.y) * (1.0 - smoothstep(0.54, 0.74, vUv.y));
      col += vec3(1.0, 0.78, 0.36) * fDot * fPulse * lowerMask * 1.15;
    } else {
      // hail: dramatic cool storm sky + crisp icy contrast
      col = mix(vec3(lum), col, 0.66);
      col = pow(max(col, vec3(0.001)), vec3(1.16)) * vec3(0.62, 0.73, 0.88);
      float hCloud = fbm(vec2(vUv.x * 4.5 - uTime * 0.16, vUv.y * 3.2 + 2.1));
      col = mix(col, vec3(0.20, 0.27, 0.38) * (0.78 + 0.44 * hCloud), skyMask * (0.44 + 0.22 * uIntensity));
    }

    if (uLightning > 0.01) {
      float flashEnv = 0.38 + 0.90 * skyMask;
      col += (col * 0.75 + vec3(0.56, 0.74, 1.0)) * uLightning * flashEnv;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const OUTDOOR_ATMO_FRAG = `
  uniform float uTime;
  uniform float uWeatherMode;
  uniform float uLightning;
  uniform float uIntensity;
  uniform vec2 uParallax;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(2.1, 7.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv + uParallax;
    float windSpd = (uWeatherMode > 2.5 && uWeatherMode < 3.5) ? 0.14 : (uWeatherMode > 1.5 && uWeatherMode < 2.5 ? 0.075 : 0.032);
    float cloud = fbm(vec2(uv.x * 3.6 - uTime * windSpd, uv.y * 2.8 + 1.2));
    float mist = fbm(vec2(uv.x * 2.4 + uTime * windSpd * 0.45, uv.y * 3.2 - uTime * 0.02));
    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (uWeatherMode < 1.5) {
      // Soft sunlit diagonal garden sunbeams & wisps of fair-weather clouds
      float beamCoord = uv.x * 1.15 - uv.y * 0.55;
      float beam = pow(0.5 + 0.5 * sin(beamCoord * 11.0 + uTime * 0.16), 2.5);
      float upperFade = smoothstep(0.18, 0.85, uv.y);
      float cMask = smoothstep(0.52, 0.84, cloud) * smoothstep(0.55, 0.92, uv.y) * 0.22;
      float bStrength = uWeatherMode > 0.5 ? 0.24 : 0.12;
      col = mix(vec3(1.0, 0.93, 0.72), vec3(1.0, 0.98, 0.90), cMask);
      alpha = beam * upperFade * bStrength + cMask;
    } else if (uWeatherMode > 1.5 && uWeatherMode < 3.5) {
      // Rolling rain/storm clouds + atmospheric wet valley mist + distant lightning glow
      float cLayer = smoothstep(0.36, 0.78, cloud) * smoothstep(0.38, 0.90, uv.y);
      float mLayer = smoothstep(0.42, 0.82, mist) * (1.0 - smoothstep(0.15, 0.62, uv.y)) * 0.34;
      vec3 baseC = uWeatherMode > 2.5 ? vec3(0.24, 0.31, 0.44) : vec3(0.44, 0.52, 0.64);
      col = baseC + vec3(0.52, 0.68, 0.96) * uLightning * (0.4 + 0.8 * cLayer);
      alpha = clamp((cLayer * 0.34 + mLayer) * (0.55 + 0.55 * uIntensity) + uLightning * cLayer * 0.28, 0.0, 0.62);
    } else if (uWeatherMode > 3.5 && uWeatherMode < 4.5) {
      // Soft winter drifting mist & snow cloud veil
      float mLayer = smoothstep(0.38, 0.82, mist) * 0.26 * (0.5 + 0.5 * uIntensity);
      col = vec3(0.84, 0.90, 0.98);
      alpha = mLayer;
    } else if (uWeatherMode > 4.5 && uWeatherMode < 5.5) {
      // Drifting moonlit night clouds
      float cLayer = smoothstep(0.48, 0.84, cloud) * smoothstep(0.40, 0.95, uv.y) * 0.28;
      col = vec3(0.36, 0.48, 0.72);
      alpha = cLayer;
    } else {
      // Hail squall mist & dark clouds
      float cLayer = smoothstep(0.38, 0.78, cloud) * 0.30 * (0.5 + 0.5 * uIntensity);
      col = vec3(0.50, 0.60, 0.74);
      alpha = cLayer;
    }
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
  }
`;

const WINDOW_GLASS_FRAG = `
  uniform sampler2D tMask;
  uniform float uTime;
  uniform float uWeatherMode; // 2=rain, 3=storm, 4=snow, 6=hail
  uniform float uIntensity;
  uniform float uLightning;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float rainDropLayer(vec2 uv, float t, float scale) {
    vec2 st = uv * vec2(scale, scale * 0.45);
    vec2 id = floor(st);
    st.y += t * (0.55 + hash21(id) * 0.55);
    vec2 gv = fract(st) - 0.5;
    float n = hash21(floor(vec2(st.x, st.y)));
    float xOff = (n - 0.5) * 0.55;
    float w = sin(st.y * 6.2831 + n * 18.0) * 0.06;
    vec2 d = (gv - vec2(xOff + w, 0.0)) * vec2(1.0, 0.42);
    float drop = smoothstep(0.11, 0.025, length(d));
    // Thin vertical condensation trail above drop
    float trail = smoothstep(0.032, 0.005, abs(gv.x - xOff - w)) * smoothstep(0.0, 0.45, gv.y) * smoothstep(0.5, 0.12, gv.y);
    return clamp(drop + trail * 0.32, 0.0, 1.0) * step(0.45, n);
  }

  void main() {
    float glassMask = texture2D(tMask, vUv).b;
    if (glassMask < 0.08) discard;

    vec3 sheen = vec3(0.0);
    float alpha = 0.0;

    if (uWeatherMode > 1.5 && uWeatherMode < 3.5) {
      // Wet refractive raindrops & wavy rolling rivulets strictly on the glass panes!
      vec2 aspUv = vUv * vec2(1.78, 1.0);
      float r1 = rainDropLayer(aspUv, uTime * (0.52 + uIntensity * 0.52), 28.0);
      float r2 = rainDropLayer(aspUv + 17.3, uTime * (0.78 + uIntensity * 0.68), 46.0);
      float r3 = rainDropLayer(aspUv + 5.7, uTime * (0.36 + uIntensity * 0.42), 70.0);
      // Thin wandering rivulet streams rolling down the wet pane
      float rivX = aspUv.x * 16.0 + sin(aspUv.y * 14.0 + uTime * 0.45) * 0.28 + sin(aspUv.y * 29.0) * 0.12;
      float rivId = floor(rivX);
      float rivFrac = abs(fract(rivX) - 0.5);
      float rivActive = step(0.58, hash21(vec2(rivId, 3.7)));
      float rivPulse = 0.55 + 0.45 * sin(aspUv.y * 18.0 + uTime * (1.8 + hash21(vec2(rivId, 8.1)) * 1.6));
      float rivulet = (1.0 - smoothstep(0.012, 0.065, rivFrac)) * rivActive * rivPulse * 0.48;
      // Subtle top highlight / bottom refraction rim contrast
      float rHi = rainDropLayer(aspUv + vec2(0.0, 0.004), uTime * (0.52 + uIntensity * 0.52), 28.0);
      float meniscus = clamp((r1 - rHi) * 2.2, -0.35, 0.65);
      float drops = clamp(r1 + r2 * 0.84 + r3 * 0.58 + rivulet, 0.0, 1.0) * (0.72 + 0.50 * uIntensity);
      vec3 dropCol = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 1.0, 1.0), clamp(uLightning * 0.85 + max(0.0, meniscus), 0.0, 1.0));
      sheen += dropCol * drops * 1.18;
      alpha = clamp(drops * 0.68 + 0.08 * uIntensity, 0.0, 0.84);
      sheen += vec3(0.52, 0.64, 0.84) * 0.08 * uIntensity;
    } else if (uWeatherMode > 3.5 && uWeatherMode < 4.5) {
      // Delicate icy crystalline frost framing the window glass corners & pane rims
      vec2 edge = abs(vUv - vec2(0.16, 0.55));
      float n1 = hash21(floor(vUv * vec2(320.0, 180.0)));
      float n2 = hash21(floor(vUv * vec2(120.0, 72.0)));
      float cornerMask = smoothstep(0.03, 0.20, edge.x * 0.85 + edge.y * 0.50)
                       + smoothstep(0.08, 0.24, length(edge * vec2(1.25, 0.85))) * 0.55;
      float frost = clamp(cornerMask, 0.0, 1.0) * (0.48 + 0.34 * n1 + 0.24 * n2) * 0.50 * (0.55 + 0.45 * uIntensity);
      sheen = mix(vec3(0.82, 0.92, 1.0), vec3(0.96, 0.99, 1.0), n1);
      alpha = clamp(frost, 0.0, 0.66);
    } else if (uWeatherMode > 5.5) {
      // Realistic hail: circular glistening ice impacts + expanding concentric glass splash rings + icy sleet streaks (ZERO squares!)
      vec2 aspUv = vUv * vec2(1.78, 1.0);
      float h1 = rainDropLayer(aspUv, uTime * (0.95 + uIntensity * 0.75), 34.0);
      float h2 = rainDropLayer(aspUv + 11.4, uTime * (1.30 + uIntensity * 0.85), 54.0);
      vec2 hGrid = aspUv * 18.0;
      vec2 hId = floor(hGrid);
      vec2 hGv = fract(hGrid) - 0.5;
      float hSeed = hash21(hId);
      float cycle = fract(uTime * (1.4 + hSeed * 1.6) + hSeed * 17.0);
      vec2 hOff = (vec2(hash21(hId + 3.1), hash21(hId + 7.7)) - 0.5) * 0.55;
      float dist = length(hGv - hOff);
      float core = smoothstep(0.11, 0.02, dist) * (1.0 - smoothstep(0.0, 0.35, cycle));
      float ringR = mix(0.04, 0.34, cycle);
      float ring = smoothstep(0.045, 0.008, abs(dist - ringR)) * (1.0 - cycle) * 0.85;
      float activeCell = step(0.62 - uIntensity * 0.25, hash21(hId + floor(uTime * (1.4 + hSeed * 1.6) + hSeed * 17.0)));
      float impact = (core + ring) * activeCell;
      float total = clamp(h1 * 0.75 + h2 * 0.65 + impact * 1.05, 0.0, 1.0) * (0.68 + 0.48 * uIntensity);
      sheen = mix(vec3(0.78, 0.90, 1.0), vec3(0.98, 1.0, 1.0), clamp(core + ring * 0.5, 0.0, 1.0)) * (0.88 + total * 0.42);
      alpha = clamp(total * 0.68 + 0.07 * uIntensity, 0.0, 0.82);
    } else if (uWeatherMode > 0.5 && uWeatherMode < 1.5) {
      // Warm sunlit glass glow & diagonal golden light beams
      float beam = smoothstep(0.04, 0.38, sin(vUv.x * 9.5 + vUv.y * 5.2 + uTime * 0.15) * 0.5 + 0.5);
      sheen = vec3(1.0, 0.94, 0.76) * (0.14 + beam * 0.18);
      alpha = 0.08 + beam * 0.09;
    } else if (uWeatherMode > 4.5 && uWeatherMode < 5.5) {
      // Crisp moonlit night glass sheen + distant twinkling stars visible through panes
      vec2 sGrid = vUv * vec2(110.0, 62.0);
      vec2 sId = floor(sGrid);
      vec2 sGv = fract(sGrid) - 0.5;
      float st = step(0.988, hash21(sId)) * smoothstep(0.24, 0.03, length(sGv));
      float tw = 0.55 + 0.45 * sin(uTime * (2.2 + hash21(sId + 5.0) * 3.0) + hash21(sId) * 30.0);
      float gl = smoothstep(0.02, 0.16, abs(fract(vUv.x * 2.0 + vUv.y * 0.85) - 0.5));
      sheen = vec3(0.76, 0.86, 1.0) * ((1.0 - gl) * 0.08 + st * tw * 1.15);
      alpha = clamp((1.0 - gl) * 0.06 + st * tw * 0.65, 0.0, 0.75);
    } else {
      // Subtle diagonal architectural glass reflection
      float gl = smoothstep(0.02, 0.14, abs(fract(vUv.x * 2.2 + vUv.y * 0.9) - 0.5));
      sheen = vec3(1.0, 0.95, 0.84) * (1.0 - gl) * 0.08;
      alpha = (1.0 - gl) * 0.06;
    }

    gl_FragColor = vec4(sheen, alpha * glassMask);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RAIN_VERT = `
  attribute vec3 aOrigin;
  attribute vec4 aParams; // x=speed, y=seed, z=slant, w=scale
  uniform float uTime;
  uniform float uIntensity;
  uniform vec4 uBounds; // x=xmin, y=xmax, z=ymin, w=ymax
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = aParams.y;
    float spanX = max(0.5, uBounds.y - uBounds.x);
    float spanY = max(0.5, uBounds.w - uBounds.z);
    float fall = uTime * aParams.x * (0.65 + 0.50 * uIntensity);
    float py = uBounds.z + mod(aOrigin.y - uBounds.z - fall, spanY);
    float px = uBounds.x + mod(aOrigin.x - uBounds.x + fall * aParams.z * 0.25, spanX);
    float cs = cos(aParams.z);
    float sn = sin(aParams.z);
    vec3 lp = position * aParams.w;
    vec3 rp = vec3(lp.x * cs - lp.y * sn, lp.x * sn + lp.y * cs, lp.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(px, py, aOrigin.z) + rp, 1.0);
  }
`;

const RAIN_FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    float across = smoothstep(0.0, 0.44, vUv.x) * (1.0 - smoothstep(0.56, 1.0, vUv.x));
    float along = smoothstep(0.0, 0.72, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
    gl_FragColor = vec4(uColor, across * along * uOpacity * mix(0.45, 1.2, vSeed));
  }
`;

const HAIL_VERT = `
  attribute vec3 aOrigin;
  attribute vec4 aParams; // x=speed, y=seed, z=windSlant, w=scale
  uniform float uTime;
  uniform float uIntensity;
  uniform vec4 uBounds;
  varying vec3 vNormalV;
  varying float vSeed;
  void main() {
    vSeed = aParams.y;
    float spanX = max(0.5, uBounds.y - uBounds.x);
    float spanY = max(0.5, uBounds.w - uBounds.z);
    float fall = uTime * aParams.x * (0.68 + 0.48 * uIntensity);
    float py = uBounds.z + mod(aOrigin.y - uBounds.z - fall, spanY);
    float px = uBounds.x + mod(aOrigin.x - uBounds.x + fall * aParams.z * 0.22, spanX);
    float rx = uTime * (4.2 + aParams.y * 5.0) + aParams.y * 12.0;
    float ry = uTime * (3.6 + aParams.y * 4.5) + aParams.y * 7.0;
    float cx = cos(rx), sx = sin(rx);
    float cy = cos(ry), sy = sin(ry);
    vec3 p = position * aParams.w;
    vec3 n = normal;
    p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    n = vec3(n.x, n.y * cx - n.z * sx, n.y * sx + n.z * cx);
    n = vec3(n.x * cy + n.z * sy, n.y, -n.x * sy + n.z * cy);
    vNormalV = normalize(normalMatrix * n);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(px, py, aOrigin.z) + p, 1.0);
  }
`;

const HAIL_FRAG = `
  varying vec3 vNormalV;
  varying float vSeed;
  void main() {
    vec3 lDir = normalize(vec3(-0.35, 0.72, 0.60));
    float diff = max(0.28, dot(vNormalV, lDir));
    vec3 hVec = normalize(lDir + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(0.0, dot(vNormalV, hVec)), 18.0);
    vec3 iceCol = mix(vec3(0.68, 0.82, 0.96), vec3(0.96, 0.99, 1.0), diff) + vec3(0.85, 0.94, 1.0) * spec * 0.9;
    gl_FragColor = vec4(iceCol, mix(0.76, 0.95, vSeed));
  }
`;

const LIGHTNING_FRAG = `
  uniform float uFlash;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    if (uFlash < 0.02) discard;
    float y = 1.0 - vUv.y;
    float jag = sin(y * 19.0 + uSeed * 11.0) * 0.055 + sin(y * 47.0 + uSeed * 23.0) * 0.024;
    float cx = 0.48 + (hash(uSeed) - 0.5) * 0.28 + jag;
    float d = abs(vUv.x - cx);
    float core = exp(-d * 140.0);
    float halo = exp(-d * 24.0) * 0.55;
    vec3 col = vec3(0.78, 0.88, 1.0) * (core * 2.4 + halo) * uFlash;
    gl_FragColor = vec4(col, clamp((core + halo) * uFlash, 0.0, 1.0));
  }
`;

class LivingBookshelfEngine {
  constructor() {
    this.container = null;
    this.host = null;
    this.app = null;
    this.active = false;
    this._paused = false;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.rafId = 0;
    this._resizeObs = null;
    this._hudResizeObs = null;
    this.clock = new THREE.Clock();

    this.books = [];
    this.collections = [];
    this.settings = {};
    this.roomsMeta = null;
    this.texCache = new Map();
    this.envRT = null;
    this.coverCache = new Map(); // bookId -> { thumbTex, hdTex, spineColor }
    this._pendingLoads = [];

    this.roomGroup = new THREE.Group();
    this.outdoorGroup = new THREE.Group();
    this.booksGroup = new THREE.Group();
    this.plaquesGroup = new THREE.Group();
    this.shadowGroup = new THREE.Group();
    this.hearthSparks = null;
    this.hearthSparkData = [];
    this.dustMotes = null;
    this.dustData = [];

    this.roomMat = null;
    this.outdoorMat = null;
    this.glassMat = null;
    this.lightningMat = null;
    this.weatherObj = null;
    this.weatherData = [];
    this.roomPlane = null;
    this.W_room = 16;
    this.H_room = 9;
    this.baseCamZ = 14.0;
    this.windowRect = null;

    this.bookMeshes = [];
    this.hitProxies = [];
    this.bookById = new Map();
    this.shelfDefs = [];

    this.viewMode = "room"; // "room" | "window"
    this.hoveredBook = null;
    this.dragState = null;
    this.inspectDrag = null;
    this.takenBook = null;
    this.takenRotY = -Math.PI * 0.5 + 0.44;
    this.takenRotX = 0.05;
    this.dropMarker = null;
    this.openPopover = null;
    this.searchQuery = "";

    this.mouseNdc = new THREE.Vector2(0, 0);
    this.raycaster = new THREE.Raycaster();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.66);
    this.lightningTimer = 4.5;
    this.lightningFlash = 0;
    this.lightningSeed = 1.0;

    // Smooth real multi-source lighting state + hotspot interactivity
    this._lampMix = 1.0;
    this._fireMix = 1.0;
    this._candleMix = 1.0;
    this._hoverHotspot = null;
    this._hoverAmt = 0.0;
    this._hoverUv = new THREE.Vector2(0.5, 0.5);
    this.roomMetaCur = null;
    this.candleUv = { u: 0.80, v: 0.54 };
    this.candleGroup = null;
    this.candleHitMesh = null;
    this.candleFlameMesh = null;
    this.candleBloomSprite = null;
    this.outdoorAtmoMat = null;

    // Selected book, floating mini-bar & touch tap state
    this.selectedBook = null;
    this.miniBarEl = null;
    this._miniBarBook = null;
    this._miniBarHover = false;
    this._miniBarHideTimer = 0;
    this._savePlaceTimer = 0;
    this._lastTapBookId = null;
    this._lastTapTime = 0;
    this._mountSeq = 0;
    this.petActor = null;
    this.parrotBubbleEl = null;
    this._parrotBubbleTimer = 0;

    // Smooth camera zoom & pan state (P0-404)
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.panDrag = null;
    this._touchPointers = new Map();
    this._pinchState = null;
    this._camLook = new THREE.Vector3(0, 0, PLANE_Z);
    this.candleInnerFlameMesh = null;
    this.candleBlueFlameMesh = null;

    // Reusable scratch vectors & preallocated pet lighting struct (zero per-frame heap allocations!)
    this._tmpScaleVec = new THREE.Vector3(1, 1, 1);
    this._tmpUnitVec = new THREE.Vector3(1, 1, 1);
    this._tmpHitPt = new THREE.Vector3();
    this._tmpProjVec = new THREE.Vector3();
    this._petLightArg = {
      ambientGain: 0.5,
      ambientTint: "#efe0cc",
      fireColor: "#ff923a",
      fireAmt: 0.9,
      fireDirX: 1.0,
      winColor: "#ffe6bc",
      winAmt: 0.3,
      groundTint: "#2c1b10",
      contactAO: 0.44,
      shadowColor: "#0e0804",
      shadowOpacity: 0.96,
      reflOpacity: 0.14,
    };

    // Shared book geometries, pooled materials, streaming queue & adaptive DPR governor
    this._unitBoxGeo = null;
    this._unitPlaneGeo = null;
    this._spineGeoCache = new Map();
    this._sharedPageMat = null;
    this._sharedContactShadowMat = null;
    this._sharedHitMat = null;
    this._headbandMatPool = new Map();
    this._sideMatPool = new Map();
    this._ribMatPool = new Map();
    this._texStreamQueue = [];
    this._coverFetchQueue = [];
    this._inFlightCovers = 0;
    this._physicsDirty = false;
    this._shadowsDirty = true;
    this._pointerDirty = false;
    this._lastPointerClientX = 0;
    this._lastPointerClientY = 0;
    this._cachedRect = { left: 0, top: 0, width: 1280, height: 720 };
    this._cachedDomRect = { left: 0, top: 0, width: 1280, height: 720 };
    this._lastMiniBarPos = { x: -9999, y: -9999 };
    this._lastParrotBubblePos = { x: -9999, y: -9999 };
    this._miniBarSize = { w: 320, h: 38 };
    this._parrotBubbleSize = { w: 180, h: 34 };
    this._activeRoomKey = "";
    this._cachedIntDef = null;
    this._isMobile = false;
    this._mountStartTs = 0;
    this._micState = "idle";
    this._micCountdownStart = 0;
    this._micUiTimer = 0;
    this._micLevel = 0;
    this._micStatusMsg = "";
    this._micErrorMsg = "";
    this._unsubParrotMem = null;
    this._metrics = {
      mountToFirstSceneMs: 0,
      lastRebuildSceneMs: 0,
      lastInteriorSwitchMs: 0,
      rebuildSceneCount: 0,
      interiorInPlaceCount: 0,
      booksPaintedOnce: 0,
      bookCacheHits: 0,
    };

    this.maxAniso = 4;
    this._dprCap = 1.5;
    this._curDpr = 1.0;
    this._frameTimeEma = 16.0;
    this._slowFrames = 0;
    this._fastFrames = 0;
    this._lastFrameTs = 0;

    this.edgeTex = null;
    this.aoStripTex = null;
    this.contactShadowTex = null;
    this.candleBloomTex = null;
    this.readyPromise = Promise.resolve();
  }

  getInteriorDef() {
    const id = (this.settings && this.settings.interior) || "walnut_study";
    if (this._cachedIntDef && this._cachedIntDef.id === id) return this._cachedIntDef;
    this._cachedIntDef = getInteriorById(id);
    return this._cachedIntDef;
  }

  _getUiLang() {
    try {
      if (this.app && typeof this.app.lang === "function") return this.app.lang();
      if (this.app && this.app.state && this.app.state.settings && this.app.state.settings.language) return this.app.state.settings.language;
      if (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) return document.documentElement.lang;
    } catch (err) {
      _logShelfCatch("getUiLang", err);
    }
    return "ru";
  }

  _markShadowsDirty() {
    this._shadowsDirty = true;
    if (this.renderer && this.renderer.shadowMap) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _wakePhysics() {
    this._physicsDirty = true;
  }

  _refreshCachedRects() {
    if (this.container) {
      const r = this.container.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        this._cachedRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
    const dom = this._domRef || (this.renderer && this.renderer.domElement);
    if (dom) {
      const dr = dom.getBoundingClientRect();
      if (dr && dr.width > 0 && dr.height > 0) {
        this._cachedDomRect = { left: dr.left, top: dr.top, width: dr.width, height: dr.height };
      }
    }
  }

  _bindTexToRenderer(tex) {
    if (!tex || !this.renderer) return tex;
    if (!tex.userData) tex.userData = {};
    if (tex.userData._lastRenderer !== this.renderer) {
      tex.userData._lastRenderer = this.renderer;
      if (tex.image) tex.needsUpdate = true;
    }
    return tex;
  }

  _ensureEnvRT(studyEnvTex) {
    const shared = getSharedSanctuaryCache();
    const curGl = (this.renderer && typeof this.renderer.getContext === "function") ? this.renderer.getContext() : null;
    const glAlive = !this._contextLost && (!curGl || !curGl.isContextLost || !curGl.isContextLost());
    if (shared && shared.envRT && shared.envRenderer === this.renderer && glAlive) {
      this.envRT = shared.envRT;
      if (this.scene) this.scene.environment = this.envRT.texture;
      return this.envRT;
    }
    const globalPmrem = typeof window !== "undefined" ? window.__STORM_SANCTUARY_PMREM_ENV : null;
    if (globalPmrem && globalPmrem.envRT && globalPmrem.gl && globalPmrem.gl === curGl && glAlive) {
      this.envRT = globalPmrem.envRT;
      if (this.scene) this.scene.environment = this.envRT.texture;
      if (shared) {
        shared.envRT = this.envRT;
        shared.envRenderer = this.renderer;
      }
      return this.envRT;
    }
    const tex = studyEnvTex || (this.texCache && this.texCache.get("study_env.jpg"));
    if (!tex || !this.renderer || !this.scene) return null;
    try {
      this._bindTexToRenderer(tex);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(tex);
      pmrem.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      if (shared) {
        shared.envRT = rt;
        shared.envRenderer = this.renderer;
      }
      if (typeof window !== "undefined") {
        window.__STORM_SANCTUARY_PMREM_ENV = { envRT: rt, gl: curGl, texture: rt.texture };
      }
      return rt;
    } catch (err) {
      _logShelfCatch("ensureEnvRT", err);
      return null;
    }
  }

  getDebugMetrics() {
    const shared = getSharedSanctuaryCache();
    const bookCache = getGlobalBookTexCache();
    return {
      active: this.active,
      interior: (this.settings && this.settings.interior) || "walnut_study",
      roomKey: this._activeRoomKey || "",
      bookCount: this.bookMeshes.length,
      mountToFirstSceneMs: Number((this._metrics.mountToFirstSceneMs || 0).toFixed(2)),
      lastRebuildSceneMs: Number((this._metrics.lastRebuildSceneMs || 0).toFixed(2)),
      lastInteriorSwitchMs: Number((this._metrics.lastInteriorSwitchMs || 0).toFixed(2)),
      rebuildSceneCount: this._metrics.rebuildSceneCount,
      interiorInPlaceCount: this._metrics.interiorInPlaceCount,
      booksPaintedOnce: this._metrics.booksPaintedOnce,
      bookCacheHits: this._metrics.bookCacheHits,
      bookCacheSize: bookCache ? bookCache.size : 0,
      pendingTexQueue: this._texStreamQueue.length,
      pendingCoverFetches: this._coverFetchQueue.length + this._inFlightCovers,
      headbandPoolSize: shared ? shared.headbandPool.size : 0,
      sharedTexCacheSize: shared ? shared.textures.size : 0,
      hasSharedEnvRT: Boolean(shared && shared.envRT),
      physicsDirty: this._physicsDirty,
      shadowAutoUpdate: this.renderer ? this.renderer.shadowMap.autoUpdate : null,
      shadowMapSize: (this.keyLight && this.keyLight.shadow) ? this.keyLight.shadow.mapSize.width : null,
      dprCap: this._dprCap,
      curDpr: this._curDpr,
      isMobileTier: this._isMobile,
      rimColorHex: 0xe5b869,
      rimOpacityHover: 0.18,
      rimOpacityDrag: 0.32,
      pet: this.petRig ? {
        species: this.petRig.species,
        breed: this.petRig.breedId,
        state: this.petRig.state,
        idleState: this.petRig.idleState,
        x: Number((this.petRig.x || 0).toFixed(4)),
        y: Number((this.petRig.y || 0).toFixed(4)),
        z: Number((this.petRig.z || 0).toFixed(4)),
        baseY: this.petRig.bounds ? Number((this.petRig.bounds.baseY || 0).toFixed(4)) : null,
        groundedDelta: this.petRig.bounds ? Number(Math.abs((this.petRig.y || 0) - (this.petRig.bounds.baseY || 0)).toFixed(4)) : null,
        visible: Boolean(this.petRig.group && this.petRig.group.visible),
        isSpeaking: Boolean(this.petRig.isSpeaking),
      } : null,
    };
  }

  t(k) {
    return this.app ? this.app.t(k) : k;
  }

  tf(k, fallback) {
    const v = this.app && typeof this.app.t === "function" ? this.app.t(k) : "";
    return (v && v !== k) ? v : fallback;
  }

  _isCandleLit() {
    const ps = this.settings && this.settings.prop_states;
    if (ps && typeof ps.candle_lit === "boolean") return ps.candle_lit;
    return true;
  }

  isActive() {
    return this.active;
  }

  _ensureFloorPerch() {
    if (this.floorPerch) return this.floorPerch;
    if (!this.scene) return null;
    this.floorPerch = buildParrotPerch3D({ height: 1.56, radius: 0.36, barWidth: 0.84 });
    this.floorPerch.visible = false;
    this.floorPerch.renderOrder = 26;
    this.floorPerch.traverse((o) => { o.renderOrder = 26; });
    this.scene.add(this.floorPerch);
    return this.floorPerch;
  }

  _dismissInstantBackdrop() {
    const el = this._instantBackdropEl;
    if (!el) return;
    this._instantBackdropEl = null;
    el.classList.add("is-ready");
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 220);
  }

  whenReady() {
    return Promise.all([
      this.readyPromise,
      this._stage2Promise || Promise.resolve(),
      Promise.allSettled(this._pendingLoads.slice()),
    ]);
  }

  prewarm(sanctuarySettings) {
    try {
      const shared = getSharedSanctuaryCache();
      if (!shared) return Promise.resolve();
      const s = sanctuarySettings || (this.app && this.app.state && this.app.state.settings && this.app.state.settings.sanctuary) || {};
      const intDef = getInteriorById(s.interior || "walnut_study");
      const rk = intDef.roomKey;
      const tasks = [];
      if (!shared.roomsMeta && !shared.roomsMetaPromise) {
        shared.roomsMetaPromise = fetch("/sanctuary/tex/rooms_meta.json")
          .then((r) => (r.ok ? r.json() : null))
          .catch((err) => { _logShelfCatch("prewarmRoomsMeta", err); return null; })
          .then((data) => {
            shared.roomsMetaPromise = null;
            if (data) shared.roomsMeta = data;
            return data;
          });
      }
      if (shared.roomsMetaPromise) tasks.push(shared.roomsMetaPromise);
      if (!shared.propsPetsMeta && !shared.propsPetsMetaPromise) {
        shared.propsPetsMetaPromise = fetch("/sanctuary/tex/props_pets_meta.json")
          .then((r) => (r.ok ? r.json() : null))
          .catch((err) => { _logShelfCatch("prewarmPetsMeta", err); return null; })
          .then((data) => {
            shared.propsPetsMetaPromise = null;
            if (data) shared.propsPetsMeta = data;
            return data;
          });
      }
      if (shared.propsPetsMetaPromise) tasks.push(shared.propsPetsMetaPromise);
      const texNames = [
        [`room_${rk}.jpg`, true],
        [`room_${rk}_nrm.jpg`, false],
        [`room_${rk}_mask.png`, false],
        [`room_${rk}_fire.png`, false],
        [this._outdoorFileForInterior(intDef), true],
        ["study_env.jpg", true],
        ["leather_grain_nrm.jpg", false],
        ["linen_cloth_nrm.jpg", false],
      ];
      for (const [name, isCol] of texNames) {
        if (!name || shared.textures.has(name) || shared.texPromises.has(name)) continue;
        const p = new Promise((resolve) => {
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin("same-origin");
          loader.load(
            `/sanctuary/tex/${name}`,
            (tex) => {
              tex.colorSpace = isCol ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              if (name.startsWith("leather_") || name.startsWith("linen_")) {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
              }
              shared.textures.set(name, tex);
              shared.texPromises.delete(name);
              resolve(tex);
            },
            undefined,
            () => {
              shared.texPromises.delete(name);
              resolve(null);
            }
          );
        });
        shared.texPromises.set(name, p);
        tasks.push(p);
      }
      return Promise.allSettled(tasks);
    } catch (err) {
      _logShelfCatch("prewarm", err);
      return Promise.resolve();
    }
  }

  mount(container, app) {
    this.unmount();
    const mountSeq = ++this._mountSeq;
    this._mountStartTs = performance.now();
    this._metrics.mountToFirstSceneMs = 0;
    this._metrics.booksPaintedOnce = 0;
    this._metrics.bookCacheHits = 0;
    this.container = container;
    this.app = app;
    this.active = true;
    this._isMobile = isMobileTier();
    this._cachedIntDef = null;
    this._activeRoomKey = "";
    this._pointerDirty = false;
    this._physicsDirty = false;
    this._shadowsDirty = true;
    this._micState = "idle";
    this._micStatusMsg = "";
    this._micErrorMsg = "";
    this._lastMiniBarPos.x = -9999;
    this._lastMiniBarPos.y = -9999;
    this._lastParrotBubblePos.x = -9999;
    this._lastParrotBubblePos.y = -9999;
    this._stage2Ready = false;
    this._stage2Promise = null;
    this._firstFramePainted = false;
    this._petRevealCountdown = 2;
    this._envBuildPending = false;
    this._ctxLossTimes = [];
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.panDrag = null;
    this._touchPointers.clear();
    this._pinchState = null;
    this._camLook.set(0, 0, PLANE_Z);
    this.books = (app.state.books || []).filter((b) => b.status !== "trash");
    this.collections = app.state.collections || [];
    const rawSanc = (app.state.settings && app.state.settings.sanctuary) || {};
    this.settings = Object.assign({}, rawSanc);
    this.settings.prop_states = Object.assign({}, rawSanc.prop_states || {});
    this.settings.shelf_placements = Object.assign({}, rawSanc.shelf_placements || {});
    this._lampMix = this.settings.light_lamp !== false ? 1.0 : 0.0;
    this._fireMix = this.settings.light_fire !== false ? 1.0 : 0.0;
    this._candleMix = this._isCandleLit() ? 1.0 : 0.0;

    // Bind global shared sanctuary asset cache (never disposed on unmount!)
    const shared = getSharedSanctuaryCache();
    this.texCache = shared ? shared.textures : new Map();
    if (shared && shared.roomsMeta) this.roomsMeta = shared.roomsMeta;

    // Preserve any instant photographic backdrop injected by app.js (zero black/white flash!)
    let instantBg = this.container.querySelector(".sanc-instant-backdrop");
    if (instantBg) instantBg.remove();
    const initIntDef = this.getInteriorDef();
    if (!instantBg) {
      instantBg = document.createElement("div");
      instantBg.className = "sanc-instant-backdrop";
      instantBg.style.backgroundImage = `url("/sanctuary/tex/room_${initIntDef.roomKey}.jpg")`;
      instantBg.setAttribute("aria-hidden", "true");
    }
    this._instantBackdropEl = instantBg;

    this.container.innerHTML = "";
    const canvasHost = document.createElement("div");
    canvasHost.className = "sanctuary-canvas-host";
    this.host = canvasHost;
    this.container.appendChild(canvasHost);
    this.container.appendChild(instantBg);

    this.hudLayer = document.createElement("div");
    this.hudLayer.className = "sanctuary-hud-layer";
    this.container.appendChild(this.hudLayer);

    this.tooltipEl = document.createElement("div");
    this.tooltipEl.className = "sanc-tooltip hidden";
    this.container.appendChild(this.tooltipEl);

    this.parrotBubbleEl = document.createElement("div");
    this.parrotBubbleEl.className = "sanc-tooltip hidden";
    this.parrotBubbleEl.style.left = "0px";
    this.parrotBubbleEl.style.top = "0px";
    this.parrotBubbleEl.style.willChange = "transform";
    this.parrotBubbleEl.style.pointerEvents = "none";
    this.parrotBubbleEl.style.zIndex = "52";
    this.parrotBubbleEl.style.maxWidth = "240px";
    this.parrotBubbleEl.style.textAlign = "center";
    this.parrotBubbleEl.style.fontWeight = "700";
    this.parrotBubbleEl.style.transition = "opacity 0.22s ease";
    this.container.appendChild(this.parrotBubbleEl);

    this.miniBarEl = document.createElement("div");
    this.miniBarEl.className = "sanc-pill hidden";
    this.miniBarEl.style.position = "absolute";
    this.miniBarEl.style.left = "0px";
    this.miniBarEl.style.top = "0px";
    this.miniBarEl.style.willChange = "transform";
    this.miniBarEl.style.zIndex = "46";
    this.miniBarEl.style.padding = "4px 6px";
    this.miniBarEl.style.gap = "4px";
    this.miniBarEl.addEventListener("mouseenter", () => {
      this._miniBarHover = true;
      if (this._miniBarHideTimer) { clearTimeout(this._miniBarHideTimer); this._miniBarHideTimer = 0; }
    });
    this.miniBarEl.addEventListener("mouseleave", () => {
      this._miniBarHover = false;
      this._scheduleMiniBarHide(240);
    });
    this.container.appendChild(this.miniBarEl);

    try {
      this.renderer = acquireSharedSanctuaryRenderer(!this._isMobile);
    } catch (err) {
      canvasHost.innerHTML = `<div class="sanc-fallback">WebGL unavailable: ${String(err)}</div>`;
      this.renderHud();
      return;
    }

    const w = Math.max(320, canvasHost.clientWidth || container.clientWidth || window.innerWidth);
    const h = Math.max(240, canvasHost.clientHeight || container.clientHeight || window.innerHeight - 40);
    this._dprCap = Math.min(window.devicePixelRatio || 1, this._isMobile ? 1.15 : 1.5);
    this._curDpr = this._dprCap;
    this._frameTimeEma = 16.0;
    this._slowFrames = 0;
    this._fastFrames = 0;
    this._lastFrameTs = 0;
    this.renderer.setPixelRatio(this._curDpr);
    this.renderer.setSize(w, h, false);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.maxAniso = Math.min(this._isMobile ? 2 : 4, this.renderer.capabilities.getMaxAnisotropy());
    canvasHost.appendChild(this.renderer.domElement);
    this._contextLost = false;
    this._onCtxLost = (ev) => {
      ev.preventDefault();
      this._contextLost = true;
      const now = performance.now();
      this._ctxLossTimes = (this._ctxLossTimes || []).filter((ts) => now - ts < 30000);
      this._ctxLossTimes.push(now);
      if (this._ctxLossTimes.length >= 3) {
        this._paused = true;
        if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
        if (this._instantBackdropEl) {
          this._instantBackdropEl.classList.remove("is-ready");
        }
        if (this.host && !this.host.querySelector(".sanc-fallback")) {
          const fb = document.createElement("div");
          fb.className = "sanc-fallback";
          fb.textContent = this.tf("sanc_webgl_lost", "WebGL context lost. Reopen 3D Shelf to retry.");
          this.host.appendChild(fb);
        }
      }
    };
    this._onCtxRestored = () => {
      if ((this._ctxLossTimes || []).length >= 3) return;
      this._contextLost = false;
      if (!this.active || mountSeq !== this._mountSeq || !this.renderer || !this.scene) return;
      const sharedCache = getSharedSanctuaryCache();
      const disposedRts = new Set();
      if (this.envRT) {
        try { this.envRT.dispose(); } catch (err) { _logShelfCatch("ctxRestoreEnvRT", err); }
        disposedRts.add(this.envRT);
        this.envRT = null;
      }
      this.scene.environment = null;
      if (sharedCache) {
        if (sharedCache.envRT && !disposedRts.has(sharedCache.envRT)) {
          try { sharedCache.envRT.dispose(); } catch (err) { _logShelfCatch("ctxRestoreSharedEnvRT", err); }
          disposedRts.add(sharedCache.envRT);
        }
        sharedCache.envRT = null;
        sharedCache.envRenderer = null;
      }
      if (typeof window !== "undefined") {
        const pmremEnv = window.__STORM_SANCTUARY_PMREM_ENV;
        if (pmremEnv && pmremEnv.envRT && !disposedRts.has(pmremEnv.envRT)) {
          try { pmremEnv.envRT.dispose(); } catch (err) { _logShelfCatch("ctxRestorePmremEnvRT", err); }
        }
        window.__STORM_SANCTUARY_PMREM_ENV = null;
      }
      const markReupload = (tx) => {
        if (!tx) return;
        if (tx.userData) tx.userData._lastRenderer = null;
        if (tx.image) tx.needsUpdate = true;
      };
      if (this.texCache) this.texCache.forEach(markReupload);
      if (sharedCache) {
        sharedCache.headbandPool.forEach(markReupload);
        sharedCache.plaquePool.forEach(markReupload);
      }
      [this.edgeTex, this.aoStripTex, this.contactShadowTex, this.candleBloomTex].forEach(markReupload);
      getGlobalBookTexCache().forEach((e) => {
        if (!e) return;
        markReupload(e.spineMap);
        markReupload(e.spineMetalMap);
        markReupload(e.spineRoughMap);
        markReupload(e.coverTex);
        markReupload(e.backTex);
        markReupload(e.hdTex);
      });
      this.rebuildScene();
    };
    this.renderer.domElement.addEventListener("webglcontextlost", this._onCtxLost, false);
    this.renderer.domElement.addEventListener("webglcontextrestored", this._onCtxRestored, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, w / h, 0.1, 80);
    this.computeCameraFit(w, h);
    this.camera.position.set(0, 0, this.baseCamZ);

    if (shared) {
      if (!shared.edgeTex) shared.edgeTex = makePageEdgeTexture();
      if (!shared.aoStripTex) shared.aoStripTex = makeUnderShelfAOTexture();
      if (!shared.contactShadowTex) shared.contactShadowTex = makeContactShadowTexture();
      this.edgeTex = this._bindTexToRenderer(shared.edgeTex);
      this.aoStripTex = this._bindTexToRenderer(shared.aoStripTex);
      this.contactShadowTex = this._bindTexToRenderer(shared.contactShadowTex);
      if (shared.candleBloomTex) this.candleBloomTex = this._bindTexToRenderer(shared.candleBloomTex);
    } else {
      this.edgeTex = makePageEdgeTexture();
      this.aoStripTex = makeUnderShelfAOTexture();
      this.contactShadowTex = makeContactShadowTexture();
    }
    this._initSharedBookGeos();
    this._initPooledBookMats();

    this.scene.add(this.outdoorGroup);
    this.scene.add(this.roomGroup);
    this.scene.add(this.shadowGroup);
    this.scene.add(this.plaquesGroup);
    this.scene.add(this.booksGroup);
    // Lazy parrot perch: built ONLY when pet_species === "parrot" (saves ~340ms on cat/dog/off opens)
    if (this.floorPerch) {
      this.scene.remove(this.floorPerch);
      if (this.floorPerch.userData && typeof this.floorPerch.userData.dispose === 'function') this.floorPerch.userData.dispose();
      this.floorPerch = null;
    }
    if (this.settings.pet_species === "parrot" && this.settings.pet_enabled !== false) {
      this._ensureFloorPerch();
    }

    if (this.petRig) { this.petRig.dispose(); this.petRig = null; }
    const initZProj = Math.max(0.85, (this.baseCamZ - (-0.35)) / Math.max(1.0, this.baseCamZ - PLANE_Z));
    this.petRig = new SanctuaryPetRig({
      mode: 'floor2d',
      size: 1.52,
      bounds: {
        minX: -4.2 * initZProj,
        maxX: 4.5 * initZProj,
        baseY: (0.5 - 0.952) * this.H_room * initZProj,
        z: -0.35,
        exitOffset: 3.4,
        restX: 3.5 * initZProj,
        perchX: 3.5 * initZProj,
      },
      onGone: () => {
        if (this.floorPerch) this.floorPerch.visible = false;
        if (this.active && this.openPopover === 'pet') this.renderHud();
      },
    });
    if (typeof this.petRig.setRenderOrder === "function") {
      this.petRig.setRenderOrder(32);
    } else {
      this.petRig.group.renderOrder = 32;
      if (this.petRig.mesh) this.petRig.mesh.renderOrder = 32;
    }
    this.petRig.group.visible = false;
    this.petActor = this.petRig;
    this.scene.add(this.petRig.group);
    if (shared && shared.propsPetsMeta) {
      this.petRig.setMeta(shared.propsPetsMeta);
    }
    this._syncShelfPetConfig(true);

    if (window.STORM_PARROT_MEMORY && typeof window.STORM_PARROT_MEMORY.onChange === "function") {
      this._unsubParrotMem = window.STORM_PARROT_MEMORY.onChange(() => {
        if (this.active && this.openPopover === "pet") {
          this._renderParrotMemoryList();
        }
      });
    }

    this.buildLights();
    this.buildDropMarker();
    this.bindEvents(this.renderer.domElement);
    this._refreshCachedRects();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (this.active && mountSeq === this._mountSeq) this._refreshCachedRects();
      });
    }
    this.renderHud();
    this.syncAudio(false);

    // Stage 1: render room/shelves/books IMMEDIATELY once rooms_meta + room_<rk> arrive!
    // Stage 2 (vista/PMREM/normal maps/pet meta) completes in parallel without blocking Frame 1.
    this.readyPromise = this.bootstrapAssets(mountSeq);

    this._paused = Boolean(document.hidden);
    this.clock.start();
    this._onVisChange = () => {
      if (!this.active) return;
      if (document.hidden) this.pause();
      else this.resume();
    };
    document.addEventListener("visibilitychange", this._onVisChange);
    if (!this._paused) this._startLoop();
  }

  _startLoop() {
    if (!this.active || this._paused || this.rafId) return;
    const tick = () => {
      if (!this.active || this._paused) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden || this._contextLost) return;
      this.animate();
    };
    tick();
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
  }

  resume() {
    if (!this.active) return;
    this._paused = false;
    this.clock.getDelta();
    this._startLoop();
    if (this.settings && this.settings.sound_enabled !== false) {
      this.syncAudio(false);
    }
  }

  onTrimMemory() {
    const bookCache = getGlobalBookTexCache();
    for (const [key, entry] of bookCache.entries()) {
      const isTaken = this.takenBook && this.takenBook.userData && this.takenBook.userData.bookId === entry.bookId;
      if (entry && entry.hdTex && !isTaken) {
        entry.hdTex.dispose();
        entry.hdTex = null;
      }
    }
    for (const [bookId, entry] of this.coverCache.entries()) {
      const isTaken = this.takenBook && this.takenBook.userData && this.takenBook.userData.bookId === bookId;
      if (entry && entry.hdTex && !isTaken) {
        entry.hdTex.dispose();
        entry.hdTex = null;
      }
    }
    if (this.renderer && this.renderer.renderLists) {
      this.renderer.renderLists.dispose();
    }
    const bookActive = Boolean(typeof window !== "undefined" && window.STORM_SANCTUARY_BOOK && typeof window.STORM_SANCTUARY_BOOK.isActive === "function" && window.STORM_SANCTUARY_BOOK.isActive());
    if (!this.active && !bookActive) {
      disposeSharedSanctuaryRenderer();
    }
  }

  computeCameraFit(w, h) {
    const vpAspect = Math.max(0.45, w / Math.max(1, h));
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
    const dRef = 15.1;
    this.H_room = 2 * dRef * tanHalf;
    this.W_room = this.H_room * ROOM_ASPECT;
    // Cover-aware vertical fit (P1-403): fills 100% height cleanly with zero grey top/bottom letterbox bands
    const dH = (this.H_room * 0.5) / tanHalf;
    const dW = (this.W_room * 0.5) / (tanHalf * vpAspect);
    const fitDist = Math.min(dH, dW) * 0.985;
    this.baseCamZ = PLANE_Z + fitDist;
  }

  _clampPan(px, py, zoom = this.targetZoom) {
    const z = Math.max(1.0, Math.min(2.6, Number(zoom) || 1.0));
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
    const aspect = (this.camera && this.camera.aspect) ? this.camera.aspect : ROOM_ASPECT;
    if (this.viewMode === "window" && this.windowRect) {
      const wSpanX = (this.windowRect.x1 - this.windowRect.x0) * this.W_room;
      const wSpanY = (this.windowRect.y1 - this.windowRect.y0) * this.H_room;
      const maxX = Math.max(0, wSpanX * 0.34 * (1.0 - 1.0 / z));
      const maxY = Math.max(0, wSpanY * 0.34 * (1.0 - 1.0 / z));
      return {
        x: Math.max(-maxX, Math.min(maxX, Number(px) || 0)),
        y: Math.max(-maxY, Math.min(maxY, Number(py) || 0)),
        maxPanX: maxX,
        maxPanY: maxY,
      };
    }
    const baseDist = Math.max(1.0, this.baseCamZ - PLANE_Z);
    const dist = baseDist / z;
    const visHalfH = dist * tanHalf;
    const visHalfW = visHalfH * aspect;
    const swayPadX = 0.14 / z;
    const swayPadY = 0.09 / z;
    const maxPanX = Math.max(0, this.W_room * 0.498 - visHalfW - swayPadX);
    const maxPanY = Math.max(0, this.H_room * 0.498 - visHalfH - swayPadY);
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, Number(px) || 0)),
      y: Math.max(-maxPanY, Math.min(maxPanY, Number(py) || 0)),
      maxPanX,
      maxPanY,
    };
  }

  _updateZoomHudLabel() {
    if (!this.hudLayer) return;
    const pctEl = this.hudLayer.querySelector("#sancShelfZoomPct");
    if (pctEl) {
      const pct = Math.round(this.targetZoom * 100);
      pctEl.textContent = `${pct}%`;
      pctEl.classList.toggle("active", this.targetZoom > 1.02);
    }
  }

  setZoom(nextZoom, anchorNdcX = 0, anchorNdcY = 0) {
    const oldZ = Math.max(1.0, Math.min(2.6, Number(this.targetZoom) || 1.0));
    const newZ = Math.max(1.0, Math.min(2.6, Number(nextZoom) || 1.0));
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
    const aspect = (this.camera && this.camera.aspect) ? this.camera.aspect : ROOM_ASPECT;
    const baseDist = Math.max(1.0, this.baseCamZ - PLANE_Z);
    const oldDist = baseDist / oldZ;
    const newDist = baseDist / newZ;
    const ax = Math.max(-1, Math.min(1, Number(anchorNdcX) || 0));
    const ay = Math.max(-1, Math.min(1, Number(anchorNdcY) || 0));
    // Keep world point under cursor stationary while zooming in/out
    const wx = this.targetPanX + ax * (oldDist * tanHalf * aspect);
    const wy = this.targetPanY + ay * (oldDist * tanHalf);
    let nextPanX = wx - ax * (newDist * tanHalf * aspect);
    let nextPanY = wy - ay * (newDist * tanHalf);
    const cl = this._clampPan(nextPanX, nextPanY, newZ);
    this.targetZoom = newZ;
    if (newZ <= 1.005 && cl.maxPanX < 0.05 && cl.maxPanY < 0.05) {
      this.targetPanX = 0;
      this.targetPanY = 0;
    } else {
      this.targetPanX = cl.x;
      this.targetPanY = cl.y;
    }
    this._updateZoomHudLabel();
  }

  resetZoom() {
    this.targetZoom = 1.0;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this._updateZoomHudLabel();
  }

  _loadTexUrl(url, cacheKey, isColor = true, seq = this._mountSeq) {
    const shared = getSharedSanctuaryCache();
    if (cacheKey && this.texCache.has(cacheKey)) {
      const cached = this._bindTexToRenderer(this.texCache.get(cacheKey));
      if (cacheKey === "study_env.jpg" && this.active && seq === this._mountSeq) {
        this._ensureEnvRT(cached);
      }
      return Promise.resolve(cached);
    }
    if (shared && cacheKey && shared.texPromises.has(cacheKey)) {
      return shared.texPromises.get(cacheKey).then((tex) => {
        if (!tex || !this.active || seq !== this._mountSeq) return null;
        this._bindTexToRenderer(tex);
        if (cacheKey === "study_env.jpg") this._ensureEnvRT(tex);
        return tex;
      });
    }
    const p = new Promise((resolve) => {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("same-origin");
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = Math.min(4, Math.max(1, this.maxAniso || 2));
          if (cacheKey && (cacheKey.startsWith("leather_") || cacheKey.startsWith("linen_"))) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          if (cacheKey) this.texCache.set(cacheKey, tex);
          if (shared && cacheKey) shared.texPromises.delete(cacheKey);
          if (this.active && seq === this._mountSeq && this.renderer && this.scene) {
            this._bindTexToRenderer(tex);
            if (cacheKey === "study_env.jpg") this._ensureEnvRT(tex);
          }
          resolve(tex);
        },
        undefined,
        () => {
          if (shared && cacheKey) shared.texPromises.delete(cacheKey);
          resolve(null);
        }
      );
    });
    if (shared && cacheKey) shared.texPromises.set(cacheKey, p);
    return p;
  }

  _loadTex(name, isColor = true, seq = this._mountSeq) {
    return this._loadTexUrl(`/sanctuary/tex/${name}`, name, isColor, seq);
  }

  async bootstrapAssets(seq = this._mountSeq) {
    const shared = getSharedSanctuaryCache();
    const intDef = this.getInteriorDef();

    const metaPromise = (shared && shared.roomsMeta)
      ? Promise.resolve(shared.roomsMeta)
      : (shared && shared.roomsMetaPromise)
        ? shared.roomsMetaPromise
        : (function () {
            const p = fetch("/sanctuary/tex/rooms_meta.json")
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
              .then((data) => {
                if (shared) {
                  shared.roomsMetaPromise = null;
                  if (data) shared.roomsMeta = data;
                }
                return data;
              });
            if (shared) shared.roomsMetaPromise = p;
            return p;
          })();

    const petMetaPromise = (shared && shared.propsPetsMeta)
      ? Promise.resolve(shared.propsPetsMeta)
      : (shared && shared.propsPetsMetaPromise)
        ? shared.propsPetsMetaPromise
        : (function () {
            const p = fetch("/sanctuary/tex/props_pets_meta.json")
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
              .then((data) => {
                if (shared) {
                  shared.propsPetsMetaPromise = null;
                  if (data) shared.propsPetsMeta = data;
                }
                return data;
              });
            if (shared) shared.propsPetsMetaPromise = p;
            return p;
          })();

    // Stage 2 starts in parallel immediately (zero waterfall) without blocking Frame 1!
    const envPromise = this._loadTex("study_env.jpg", true, seq);
    const leatherPromise = this._loadTex("leather_grain_nrm.jpg", false, seq);
    const linenPromise = this._loadTex("linen_cloth_nrm.jpg", false, seq);
    const vistaPromise = this._loadVistaAsset(intDef, seq);

    // Stage 1 (Critical Path): rooms_meta.json + active room 4-pack -> render Frame 1 IMMEDIATELY!
    const [metaResp] = await Promise.all([
      metaPromise,
      this._loadRoomAssets(intDef.roomKey, seq),
    ]);
    if (!this.active || seq !== this._mountSeq) return;
    if (metaResp) this.roomsMeta = metaResp;
    this.rebuildScene({ deferHeavy: true });

    // Stage 2 (Non-blocking attach on arrival)
    this._stage2Promise = Promise.all([
      petMetaPromise,
      vistaPromise,
      envPromise,
      leatherPromise,
      linenPromise,
    ]).then(([petMetaResp, vistaTex, envTex, leatherTex, linenTex]) => {
      if (!this.active || seq !== this._mountSeq) return;
      if (vistaTex) {
        if (this.outdoorMat && this.outdoorMat.uniforms && this.outdoorMat.uniforms.tOut) {
          this.outdoorMat.uniforms.tOut.value = this._bindTexToRenderer(vistaTex);
          this.outdoorMat.needsUpdate = true;
        } else {
          this.rebuildOutdoorWeather();
        }
      }
      if (envTex) {
        this._envBuildPending = true;
      }
      if ((leatherTex || linenTex) && this._sideMatPool) {
        for (const [key, mat] of this._sideMatPool.entries()) {
          const isCl = key.endsWith("|c");
          const nt = isCl ? leatherTex : linenTex;
          if (nt && !mat.normalMap) {
            mat.normalMap = this._bindTexToRenderer(nt);
            mat.needsUpdate = true;
          }
        }
      }
      if (petMetaResp && this.petRig) {
        this.petRig.setMeta(petMetaResp);
        this._syncShelfPetConfig(true);
      }
      this._stage2Ready = true;
      this.applyRoomUniforms();
    });
    return this._stage2Promise;
  }

  _loadRoomAssets(roomKey, seq = this._mountSeq) {
    return Promise.all([
      this._loadTex(`room_${roomKey}.jpg`, true, seq),
      this._loadTex(`room_${roomKey}_nrm.jpg`, false, seq),
      this._loadTex(`room_${roomKey}_mask.png`, false, seq),
      this._loadTex(`room_${roomKey}_fire.png`, false, seq),
    ]);
  }

  _outdoorFileForInterior(intDef) {
    const def = intDef || this.getInteriorDef();
    return (def && def.vista) ? def.vista : `vista_${(def && def.id) || "walnut_study"}.webp`;
  }

  _outdoorFileForWeather(_win) {
    // P0-405: NEVER swap to an unrelated exterior photo when changing weather; keep active interior's vista locked!
    return this._outdoorFileForInterior(this.getInteriorDef());
  }

  async _loadVistaAsset(intDef, seq = this._mountSeq) {
    const def = intDef || this.getInteriorDef();
    const vistaFile = this._outdoorFileForInterior(def);
    const cacheKey = `vista:${def.id}`;
    if (this.texCache.has(cacheKey)) return this.texCache.get(cacheKey);
    // Primary sanctuary texture endpoint (/sanctuary/tex/vista_<id>.webp)
    let tex = await this._loadTexUrl(`/sanctuary/tex/${vistaFile}`, vistaFile, true, seq);
    if (!this.active || seq !== this._mountSeq) return null;
    // Alternate sanctuary asset endpoint (/api/sanctuary/asset/vista_<id>.webp)
    if (!tex && def.vistaAssetUrl) {
      tex = await this._loadTexUrl(def.vistaAssetUrl, vistaFile, true, seq);
      if (!this.active || seq !== this._mountSeq) return null;
    }
    // Safe fallback only if dedicated interior vista fails to load
    if (!tex) {
      tex = await this._loadTex("out_garden_day.jpg", true, seq);
      if (!this.active || seq !== this._mountSeq) return null;
    }
    if (tex) this.texCache.set(cacheKey, tex);
    return tex;
  }

  _loadOutdoorAsset(fname, seq = this._mountSeq) {
    if (!fname || fname.startsWith("vista_")) {
      return this._loadVistaAsset(this.getInteriorDef(), seq);
    }
    return this._loadTex(fname, true, seq);
  }

  _initSharedBookGeos() {
    if (!this._unitBoxGeo) this._unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    if (!this._unitPlaneGeo) {
      this._unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
      this._unitPlaneGeo.rotateX(-Math.PI * 0.5);
    }
  }

  _disposeSharedBookGeos() {
    if (this._unitBoxGeo) { this._unitBoxGeo.dispose(); this._unitBoxGeo = null; }
    if (this._unitPlaneGeo) { this._unitPlaneGeo.dispose(); this._unitPlaneGeo = null; }
    if (this._spineGeoCache) {
      for (const g of this._spineGeoCache.values()) g.dispose();
      this._spineGeoCache.clear();
    }
  }

  _isSharedGeo(geo) {
    if (!geo) return false;
    if (geo === this._unitBoxGeo || geo === this._unitPlaneGeo) return true;
    for (const g of this._spineGeoCache.values()) if (g === geo) return true;
    return false;
  }

  _getSharedSpineGeo(spineR, halfAng, segs = 10) {
    const key = `sp:${spineR.toFixed(3)}:${halfAng.toFixed(3)}:${segs}`;
    if (this._spineGeoCache.has(key)) return this._spineGeoCache.get(key);
    const geo = new THREE.CylinderGeometry(spineR, spineR, 1.0, segs, 1, true, -halfAng, halfAng * 2);
    this._spineGeoCache.set(key, geo);
    return geo;
  }

  _updateAdaptiveDpr(frameMs) {
    if (!this.renderer || !Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return;
    this._frameTimeEma = this._frameTimeEma * 0.90 + frameMs * 0.10;
    if (this._frameTimeEma > 20.5) {
      this._slowFrames++;
      this._fastFrames = 0;
      if (this._slowFrames >= 24 && this._curDpr > 0.85) {
        this._slowFrames = 0;
        const next = Math.max(0.85, Number((this._curDpr - 0.25).toFixed(2)));
        if (next !== this._curDpr) {
          this._curDpr = next;
          this.renderer.setPixelRatio(this._curDpr);
          this._syncPointPixelRatio(this._curDpr);
        }
      }
    } else if (this._frameTimeEma < 12.0) {
      this._fastFrames++;
      this._slowFrames = 0;
      if (this._fastFrames >= 90 && this._curDpr < this._dprCap) {
        this._fastFrames = 0;
        const next = Math.min(this._dprCap, Number((this._curDpr + 0.25).toFixed(2)));
        if (next !== this._curDpr) {
          this._curDpr = next;
          this.renderer.setPixelRatio(this._curDpr);
          this._syncPointPixelRatio(this._curDpr);
        }
      }
    } else {
      this._slowFrames = Math.max(0, this._slowFrames - 1);
      this._fastFrames = 0;
    }
  }

  _syncPointPixelRatio(pr) {
    if (this.hearthSparks && this.hearthSparks.material && this.hearthSparks.material.uniforms && this.hearthSparks.material.uniforms.uPixelRatio) {
      this.hearthSparks.material.uniforms.uPixelRatio.value = pr;
    }
    if (this.dustMotes && this.dustMotes.material && this.dustMotes.material.uniforms && this.dustMotes.material.uniforms.uPixelRatio) {
      this.dustMotes.material.uniforms.uPixelRatio.value = pr;
    }
    if (this.weatherObj && this.weatherObj.material && this.weatherObj.material.uniforms && this.weatherObj.material.uniforms.uPixelRatio) {
      this.weatherObj.material.uniforms.uPixelRatio.value = pr;
    }
  }

  _initPooledBookMats() {
    if (!this._sharedPageMat && this.edgeTex) {
      this._sharedPageMat = new THREE.MeshStandardMaterial({
        map: this.edgeTex,
        roughness: 0.94,
        envMapIntensity: 0.15,
      });
    }
    if (!this._sharedContactShadowMat && this.contactShadowTex) {
      this._sharedContactShadowMat = new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
    }
    if (!this._sharedHitMat) {
      this._sharedHitMat = new THREE.MeshBasicMaterial({ visible: false });
    }
  }

  _disposePooledBookMats() {
    if (this._sharedPageMat) { this._sharedPageMat.dispose(); this._sharedPageMat = null; }
    if (this._sharedContactShadowMat) { this._sharedContactShadowMat.dispose(); this._sharedContactShadowMat = null; }
    if (this._sharedHitMat) { this._sharedHitMat.dispose(); this._sharedHitMat = null; }
    for (const m of this._headbandMatPool.values()) m.dispose();
    this._headbandMatPool.clear();
    for (const m of this._sideMatPool.values()) m.dispose();
    this._sideMatPool.clear();
    for (const m of this._ribMatPool.values()) m.dispose();
    this._ribMatPool.clear();
  }

  _getPooledHeadbandMat(baseColor) {
    const key = quantizeHeadbandKey(baseColor);
    if (this._headbandMatPool.has(key)) return this._headbandMatPool.get(key);
    const tex = this._bindTexToRenderer(makeHeadbandTexture(baseColor));
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    this._headbandMatPool.set(key, mat);
    return mat;
  }

  _getPooledSideMat(baseColor, isClassic) {
    const colHex = shadeHex(baseColor || "#4a2c1a", -0.05);
    const key = `${colHex}|${isClassic ? "c" : "m"}`;
    if (this._sideMatPool.has(key)) return this._sideMatPool.get(key);
    const nrm = this.texCache.get(isClassic ? "leather_grain_nrm.jpg" : "linen_cloth_nrm.jpg");
    const mat = new THREE.MeshStandardMaterial({
      color: colHex,
      normalMap: nrm || null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.60,
      envMapIntensity: 0.38,
    });
    this._sideMatPool.set(key, mat);
    return mat;
  }

  _getPooledRibMat(baseColor) {
    const colHex = shadeHex(baseColor || "#4a2c1a", -0.05);
    if (this._ribMatPool.has(colHex)) return this._ribMatPool.get(colHex);
    const mat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.55, metalness: 0.14 });
    this._ribMatPool.set(colHex, mat);
    return mat;
  }

  _isSharedMat(mat) {
    if (!mat) return false;
    if (mat === this._sharedPageMat || mat === this._sharedContactShadowMat || mat === this._sharedHitMat) return true;
    for (const m of this._headbandMatPool.values()) if (m === mat) return true;
    for (const m of this._sideMatPool.values()) if (m === mat) return true;
    for (const m of this._ribMatPool.values()) if (m === mat) return true;
    return false;
  }

  unmount() {
    this._mountSeq++;
    this.active = false;
    this._paused = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    if (this._miniBarHideTimer) { clearTimeout(this._miniBarHideTimer); this._miniBarHideTimer = 0; }
    if (this._savePlaceTimer) { clearTimeout(this._savePlaceTimer); this._savePlaceTimer = 0; }
    if (this._parrotBubbleTimer) { clearTimeout(this._parrotBubbleTimer); this._parrotBubbleTimer = 0; }
    if (this._micUiTimer) { clearInterval(this._micUiTimer); this._micUiTimer = 0; }
    if (this._unsubParrotMem) {
      try { this._unsubParrotMem(); } catch (err) { _logShelfCatch("unsubParrotMem", err); }
      this._unsubParrotMem = null;
    }
    try {
      if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.isListening === "function" && window.STORM_PARROT_MIC.isListening()) {
        window.STORM_PARROT_MIC.stopListening({ discard: true, reason: "unmount" });
      }
    } catch (err) {
      _logShelfCatch("stopMicUnmount", err);
    }
    this._micState = "idle";
    this._texStreamQueue = [];
    this._coverFetchQueue = [];
    this._inFlightCovers = 0;
    this._pointerDirty = false;
    this._physicsDirty = false;

    this.unbindEvents();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.stopAmbient();
    this.clearGroup(this.outdoorGroup);
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.shadowGroup);
    this.clearGroup(this.plaquesGroup);
    this.clearGroup(this.booksGroup);
    this._disposeSharedBookGeos();
    this._disposePooledBookMats();
    this.bookMeshes = [];
    this.hitProxies = [];
    this.bookById.clear();
    this.shelfDefs = [];
    this.hoveredBook = null;
    this.selectedBook = null;
    this._miniBarBook = null;
    this.dragState = null;
    this.inspectDrag = null;
    this.panDrag = null;
    this._touchPointers.clear();
    this._pinchState = null;
    this.takenBook = null;
    this.openPopover = null;
    this.candleGroup = null;
    this.candleHitMesh = null;
    this.candleFlameMesh = null;
    this.candleInnerFlameMesh = null;
    this.candleBlueFlameMesh = null;
    this.candleBloomSprite = null;
    this.outdoorAtmoMat = null;
    this.roomMat = null;
    this.outdoorMat = null;
    this.glassMat = null;
    this.roomPlane = null;
    this._pendingLoads = [];

    // Preserve window.__STORM_SANCTUARY_SHARED_CACHE (envRT, room textures, study_env, pools) &
    // window.__STORM_SHELF_BOOK_TEX_CACHE across unmounts so remount is instant!
    this.envRT = null;
    this.coverCache.clear();
    this.edgeTex = null;
    this.aoStripTex = null;
    this.contactShadowTex = null;
    this.candleBloomTex = null;
    if (this.floorPerch) {
      if (this.scene) this.scene.remove(this.floorPerch);
      if (this.floorPerch.userData && typeof this.floorPerch.userData.dispose === 'function') this.floorPerch.userData.dispose();
      this.floorPerch = null;
    }
    if (this._onVisChange) {
      document.removeEventListener("visibilitychange", this._onVisChange);
      this._onVisChange = null;
    }
    if (this.dropMarker) {
      if (this.scene) this.scene.remove(this.dropMarker);
      if (this.dropMarker.geometry) this.dropMarker.geometry.dispose();
      if (this.dropMarker.material) this.dropMarker.material.dispose();
      this.dropMarker = null;
    }
    this._disposePoints("hearthSparks");
    this._disposePoints("dustMotes");
    if (this.petRig) { this.petRig.dispose(); this.petRig = null; }
    this.petActor = null;
    if (this.renderer) {
      const glCanvas = this.renderer.domElement;
      if (this._onCtxLost && glCanvas) glCanvas.removeEventListener("webglcontextlost", this._onCtxLost);
      if (this._onCtxRestored && glCanvas) glCanvas.removeEventListener("webglcontextrestored", this._onCtxRestored);
      try {
        if (this.renderer.renderLists) this.renderer.renderLists.dispose();
      } catch (err) {
        _logShelfCatch("unmountRenderLists", err);
      }
      if (glCanvas && glCanvas.parentNode) {
        try {
          glCanvas.parentNode.removeChild(glCanvas);
        } catch (err) {
          _logShelfCatch("detachCanvasUnmount", err);
        }
      }
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.host = null;
    this.miniBarEl = null;
    this.parrotBubbleEl = null;
    if (this.container) this.container.innerHTML = "";
  }

  clearGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      obj.traverse((child) => {
        if (child.geometry && !this._isSharedGeo(child.geometry)) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (this._isSharedMat(m)) return;
            if (m.map && !this._isSharedTex(m.map)) m.map.dispose();
            if (m.metalnessMap && !this._isSharedTex(m.metalnessMap)) m.metalnessMap.dispose();
            if (m.roughnessMap && !this._isSharedTex(m.roughnessMap)) m.roughnessMap.dispose();
            m.dispose();
          });
        }
      });
    }
  }

  _isSharedTex(tex) {
    if (!tex) return false;
    if (tex === this.edgeTex || tex === this.aoStripTex || tex === this.contactShadowTex || tex === this.candleBloomTex) return true;
    const shared = getSharedSanctuaryCache();
    if (shared) {
      if (tex === shared.edgeTex || tex === shared.aoStripTex || tex === shared.contactShadowTex || tex === shared.candleBloomTex) return true;
      for (const v of shared.textures.values()) if (v === tex) return true;
      for (const v of shared.headbandPool.values()) if (v === tex) return true;
      for (const v of shared.plaquePool.values()) if (v === tex) return true;
    }
    for (const v of this.texCache.values()) if (v === tex) return true;
    for (const e of this.coverCache.values()) if (e.thumbTex === tex || e.hdTex === tex) return true;
    const bookCache = getGlobalBookTexCache();
    for (const e of bookCache.values()) {
      if (e.spineMap === tex || e.spineMetalMap === tex || e.spineRoughMap === tex || e.coverTex === tex || e.backTex === tex || e.hdTex === tex) {
        return true;
      }
    }
    return false;
  }

  buildLights() {
    this.ambientLight = new THREE.AmbientLight(0xffe8cc, 0.56);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xfff0d8, 0x2a1c14, 0.52);
    this.scene.add(this.hemiLight);

    const shadowRes = this._isMobile ? 512 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xffebc8, 1.30);
    this.keyLight.position.set(-4.5, 4.8, 7.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.left = -9.5;
    this.keyLight.shadow.camera.right = 9.5;
    this.keyLight.shadow.camera.top = 6.5;
    this.keyLight.shadow.camera.bottom = -6.5;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    // Real 3D Desk Lamp warm tungsten PointLight illuminating nearby shelves & left books
    this.lampPointLight = new THREE.PointLight(0xffd288, 11, 18, 1.4);
    this.lampPointLight.position.set(-5.8, -0.6, 0.8);
    this.scene.add(this.lampPointLight);

    // Real 3D Fireplace warm amber PointLight illuminating shelves & right books
    this.firePointLight = new THREE.PointLight(0xff842c, 14, 20, 1.45);
    this.firePointLight.position.set(5.6, -2.0, 0.9);
    this.scene.add(this.firePointLight);

    // Real 3D Candle / Lampada soft warm PointLight on mantel/desk illuminating books & surroundings
    this.candlePointLight = new THREE.PointLight(0xffb452, 6.5, 13, 1.5);
    this.candlePointLight.position.set(4.5, -0.2, 0.2);
    this.scene.add(this.candlePointLight);

    this.showcaseKey = new THREE.PointLight(0xfff2da, 0, 14, 1.2);
    this.showcaseKey.position.set(-1.6, 1.2, 12.2);
    this.scene.add(this.showcaseKey);

    this.showcaseRim = new THREE.PointLight(0xffca82, 0, 12, 1.3);
    this.showcaseRim.position.set(2.2, 0.9, 8.0);
    this.scene.add(this.showcaseRim);
  }

  buildDropMarker() {
    const geo = new THREE.BoxGeometry(0.036, 1.12, 0.56);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe5b869, transparent: true, opacity: 0.45 });
    this.dropMarker = new THREE.Mesh(geo, mat);
    this.dropMarker.visible = false;
    this.scene.add(this.dropMarker);
  }

  syncData(books, collections, sanctuarySettings) {
    if (!this.active) return;
    const prevInt = this.settings.interior;
    const prevWall = this.settings.wall_color;
    const prevWood = this.settings.wood_color;
    const prevMode = this.settings.shelf_mode;
    const prevWin = this.settings.light_window;
    const prevLen = this.books.length;
    const prevPetEn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const prevPetSp = this.settings.pet_species || "cat";
    const prevPetBr = this.settings.pet_breed || "";
    const prevPetCol = this.settings.pet_color || "";

    this.books = (books || []).filter((b) => b.status !== "trash");
    this.collections = collections || [];
    this.settings = Object.assign({}, this.settings, sanctuarySettings || {});
    this._cachedIntDef = null;

    const nextPetEn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const nextPetSp = this.settings.pet_species || "cat";
    const nextPetBr = this.settings.pet_breed || "";
    const nextPetCol = this.settings.pet_color || "";
    const petChanged = prevPetEn !== nextPetEn || prevPetSp !== nextPetSp || prevPetBr !== nextPetBr || prevPetCol !== nextPetCol;

    const intChanged = prevInt !== this.settings.interior;
    const needRebuild = prevMode !== this.settings.shelf_mode || prevLen !== this.books.length;
    const seq = this._mountSeq;
    if (needRebuild) {
      const intDef = this.getInteriorDef();
      this.readyPromise = Promise.all([
        this._loadRoomAssets(intDef.roomKey, seq),
        this._loadVistaAsset(intDef, seq),
      ]).then(() => {
        if (this.active && seq === this._mountSeq) this.rebuildScene();
      });
    } else if (intChanged) {
      const nextIntId = this.settings.interior;
      const intDef = this.getInteriorDef();
      this.readyPromise = Promise.all([
        this._loadRoomAssets(intDef.roomKey, seq),
        this._loadVistaAsset(intDef, seq),
      ]).then(() => {
        if (this.active && seq === this._mountSeq) this._applyInteriorInPlace(nextIntId);
      });
    } else if (prevWin !== this.settings.light_window) {
      const intDef = this.getInteriorDef();
      this.readyPromise = this._loadVistaAsset(intDef, seq).then(() => {
        if (this.active && seq === this._mountSeq) {
          this.rebuildOutdoorWeather();
          this.applyRoomUniforms();
        }
      });
    } else if (prevWall !== this.settings.wall_color || prevWood !== this.settings.wood_color) {
      this.applyRoomUniforms();
    }
    if (!needRebuild && petChanged) {
      if (prevPetEn && !nextPetEn && this.petRig && this.petRig.state !== "gone") {
        this.petRig.dismiss();
      } else {
        this._syncShelfPetConfig(true);
      }
    }
    this.applyRoomUniforms();
    this.syncAudio(false);
    this.renderHud();
  }

  _computeCandleUvForMeta(rk, meta) {
    const candlePresets = {
      walnut: { u: 0.788, v: 0.513, zOff: 0.06, scale: 1.0 },
      scandi: { u: 0.822, v: 0.575, zOff: 0.06, scale: 1.0 },
      gothic: { u: 0.822, v: 0.538, zOff: 0.06, scale: 1.0 },
      victorian: { u: 0.835, v: 0.610, zOff: 0.06, scale: 1.0 },
    };
    const rawCandle = (meta && meta.candle) || candlePresets[rk] || {
      u: Math.min(0.92, Math.max(0.74, (meta.hearth.cx || 0.84) - 0.04)),
      v: Math.max(0.45, (meta.hearth.y0 || 0.60) - 0.085),
      zOff: 0.06,
      scale: 1.0,
    };
    return {
      u: Number(rawCandle.u),
      v: Number(rawCandle.v),
      zOff: Number.isFinite(Number(rawCandle.zOff)) ? Number(rawCandle.zOff) : 0.06,
      scale: Number.isFinite(Number(rawCandle.scale)) ? Number(rawCandle.scale) : 1.0,
    };
  }

  _anchorRoomPointLights(meta) {
    if (this.lampPointLight && meta.lamp) {
      this.lampPointLight.position.set(
        (meta.lamp.cx - 0.5) * this.W_room,
        (0.5 - meta.lamp.cy) * this.H_room + 0.15,
        PLANE_Z + 1.45
      );
    }
    if (this.firePointLight && meta.hearth) {
      this.firePointLight.position.set(
        (meta.hearth.cx - 0.5) * this.W_room,
        (0.5 - meta.hearth.cy) * this.H_room,
        PLANE_Z + 1.65
      );
    }
    if (this.candlePointLight && this.candleUv) {
      this.candlePointLight.position.set(
        (this.candleUv.u - 0.5) * this.W_room,
        (0.5 - this.candleUv.v) * this.H_room + 0.36,
        PLANE_Z + 0.58
      );
    }
  }

  _rebuildMantelCandleInPlace(intDef) {
    if (this.candleGroup) {
      const old = this.candleGroup;
      if (old.parent) old.parent.remove(old);
      old.traverse((child) => {
        if (child.geometry && !this._isSharedGeo(child.geometry)) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (this._isSharedMat(m)) return;
            if (m.map && !this._isSharedTex(m.map)) m.map.dispose();
            m.dispose();
          });
        }
      });
      this.candleGroup = null;
      this.candleHitMesh = null;
      this.candleFlameMesh = null;
      this.candleInnerFlameMesh = null;
      this.candleBlueFlameMesh = null;
      this.candleBloomSprite = null;
    }
    this.buildMantelCandle(intDef);
  }

  _refitExistingBooksToShelves() {
    if (!this.shelfDefs.length || !this.bookMeshes.length) return;
    const savedPlacements = (this.settings.shelf_placements && typeof this.settings.shelf_placements === "object")
      ? this.settings.shelf_placements
      : {};

    for (const sd of this.shelfDefs) {
      const groups = sd.items.map((id) => this.bookById.get(id)).filter(Boolean);
      if (!groups.length) continue;

      const maxH = sd.h * 0.84;
      const anySavedOnShelf = groups.some((g) => Boolean(savedPlacements[g.userData.bookId]));

      // Compute uniform shelf-height fit scale per book so books fit every bay cleanly without rebuilding meshes!
      const rawTotal = groups.reduce((acc, g) => {
        const ud = g.userData;
        const rH = ud.rawBookH || ud.bookH;
        const rT = ud.rawBookThick || ud.bookThick;
        const sc = Math.min(1.06, Math.max(0.68, maxH / Math.max(0.1, rH)));
        return acc + rT * sc + 0.014;
      }, 0);
      const squeeze = rawTotal > (sd.w - 0.06) ? ((sd.w - 0.06) / rawTotal) : 1.0;

      let flatStackStartIdx = -1;
      if (!anySavedOnShelf && groups.length >= 4 && groups.length <= 7) {
        const standEst = groups.slice(0, -2).reduce((acc, g) => {
          const ud = g.userData;
          const rH = ud.rawBookH || ud.bookH;
          const rT = ud.rawBookThick || ud.bookThick;
          const sc = Math.min(1.06, Math.max(0.68, maxH / Math.max(0.1, rH))) * squeeze;
          return acc + rT * sc + 0.014 * squeeze;
        }, 0);
        if (sd.w - standEst >= maxH + 0.14) {
          flatStackStartIdx = groups.length - 2;
        }
      }

      let xCursor = sd.x0 + 0.03;
      let flatStackY = 0.0;

      groups.forEach((grp, slotIdx) => {
        const ud = grp.userData;
        const rH = ud.rawBookH || ud.bookH;
        const rT = ud.rawBookThick || ud.bookThick;
        const rD = ud.rawBookDepth || ud.bookDepth;
        const fitSc = Math.min(1.06, Math.max(0.68, maxH / Math.max(0.1, rH))) * Math.min(1.0, squeeze);
        ud.baseScale = fitSc;
        ud.bookH = rH * fitSc;
        ud.bookThick = rT * fitSc;
        ud.bookDepth = rD * fitSc;
        ud.shelfId = sd.id;
        ud.shelfIdx = sd.idx;
        ud.slotIdx = slotIdx;

        const dimObj = { bookThick: ud.bookThick, bookH: ud.bookH, bookDepth: ud.bookDepth };
        const pl = savedPlacements[ud.bookId];
        const hSeed = hashStr(ud.bookId);

        let pose = "stand";
        let yaw = 0;
        let pitch = 0;
        let roll = 0;
        let stackY = 0;
        let homeX = xCursor + ud.bookThick * 0.5;
        let homeZ = sd.zCenter + ((hSeed % 9) / 9 - 0.5) * 0.03;

        if (pl && typeof pl === "object") {
          pose = (pl.pose === "flat" || pl.pose === "face") ? pl.pose : "stand";
          yaw = Number.isFinite(pl.yaw) ? pl.yaw : 0;
          pitch = Number.isFinite(pl.pitch) ? pl.pitch : 0;
          roll = Number.isFinite(pl.roll) ? pl.roll : (pose === "flat" ? Math.PI * 0.5 : 0);
          if (Math.abs(roll) > 0.65) { pose = "flat"; roll = Math.PI * 0.5; }
          stackY = Number.isFinite(pl.stack_y) ? Math.max(0, pl.stack_y) : 0;
          const xn = Number.isFinite(pl.x_norm) ? Math.max(0, Math.min(1, pl.x_norm)) : 0.25;
          homeX = sd.x0 + xn * sd.w;
          homeZ = sd.zCenter + (Number.isFinite(pl.z_off) ? Math.max(-0.18, Math.min(0.18, pl.z_off)) : 0);
        } else if (flatStackStartIdx >= 0 && slotIdx >= flatStackStartIdx) {
          pose = "flat";
          roll = Math.PI * 0.5;
          yaw = (slotIdx - flatStackStartIdx) * 0.04;
          pitch = 0;
          stackY = flatStackY;
          flatStackY += ud.bookThick;
          homeX = sd.x1 - ud.bookH * 0.5 - 0.05;
          homeZ = sd.zCenter + 0.02;
        } else {
          const isLastStand = (flatStackStartIdx === -1 && slotIdx === groups.length - 1 && groups.length >= 2 && groups.length <= 5);
          if (isLastStand && (xCursor + ud.bookThick + 0.16 < sd.x1)) {
            roll = -0.075;
            const fpLean = this._computeBookFootprint(dimObj, 0, roll, "stand");
            homeX = xCursor + fpLean.wEff * 0.5 + 0.015;
            xCursor += fpLean.wEff + 0.02;
          } else {
            homeX = xCursor + ud.bookThick * 0.5;
            xCursor += ud.bookThick + 0.014 * squeeze;
          }
        }

        const clamped = this._clampBookToShelf(sd, dimObj, homeX, homeZ, yaw, roll, pose);
        homeX = clamped.x;
        homeZ = clamped.z;
        const maxStack = Math.max(0, sd.h - clamped.fp.hEff - 0.02);
        stackY = Math.min(maxStack, Math.max(0, stackY));
        const homeY = sd.y + stackY + clamped.fp.hEff * 0.5;

        ud.pose = pose;
        ud.yaw = yaw;
        ud.pitch = pitch;
        ud.roll = roll;
        ud.stackY = stackY;
        ud.homePos.set(homeX, homeY, homeZ);
        ud.targetPos.set(homeX, homeY, homeZ);
        ud.homeRot.set(pitch, yaw, roll);
        ud.targetRot.set(pitch, yaw, roll);
        ud.phys.x = homeX;
        ud.phys.y = homeY;
        ud.phys.z = homeZ;
        ud.phys.vx = 0;
        ud.phys.vy = 0;
        ud.phys.settling = false;
        ud.phys.landedSoundPlayed = true;

        if (grp !== this.takenBook) {
          grp.position.set(homeX, homeY, homeZ);
          grp.rotation.copy(ud.homeRot);
          grp.scale.set(fitSc, fitSc, fitSc);
        }
        if (ud.shadowMesh) ud.shadowMesh.visible = (pose !== "flat" && stackY < 0.01);
      });

      this._resolveShelfCollisions(sd, null);
    }
    this._wakePhysics();
  }

  _applyInteriorInPlace(interiorId) {
    const t0 = performance.now();
    if (interiorId) {
      this.settings.interior = interiorId;
      this._cachedIntDef = null;
    }
    if (!this.roomsMeta || !this.roomsMeta.rooms) return false;
    // Fallback to initial build ONLY if scene plane hasn't been constructed yet
    if (!this.roomMat || !this.glassMat || !this.roomPlane) {
      this.rebuildScene();
      return true;
    }

    const intDef = this.getInteriorDef();
    const rk = intDef.roomKey;
    const meta = this.roomsMeta.rooms[rk];
    if (!meta) return false;

    const prevRoomKey = this._activeRoomKey;
    this._activeRoomKey = rk;

    if (this.scene.background && typeof this.scene.background.set === "function") {
      this.scene.background.set(intDef.bg);
    } else {
      this.scene.background = new THREE.Color(intDef.bg);
    }
    if (this.envRT) {
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = intDef.envIntensity;
    }
    if (this.renderer) {
      this.renderer.toneMappingExposure = intDef.exposure;
    }

    const roomTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}.jpg`));
    const nrmTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_nrm.jpg`));
    const maskTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_mask.png`));
    const fireTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_fire.png`));

    this.windowRect = meta.window;
    this.roomMetaCur = meta;
    this.candleUv = this._computeCandleUvForMeta(rk, meta);
    this._anchorRoomPointLights(meta);

    // Swap ONLY room + glass shader uniforms in-place (ZERO book rebuilds!)
    const u = this.roomMat.uniforms;
    if (roomTex) u.tRoom.value = roomTex;
    if (nrmTex) u.tNormal.value = nrmTex;
    if (maskTex) u.tMask.value = maskTex;
    if (fireTex) u.tFire.value = fireTex;
    u.uLampUv.value.set(meta.lamp.cx, 1.0 - meta.lamp.cy);
    u.uHearthUv.value.set(meta.hearth.cx, 1.0 - meta.hearth.cy);
    u.uCandleUv.value.set(this.candleUv.u, Math.min(0.98, 1.0 - this.candleUv.v + 0.032));
    u.uHearthRect.value.set(meta.hearth.x0, 1.0 - meta.hearth.y1, meta.hearth.x1, 1.0 - meta.hearth.y0);
    u.uWinUv.value.set((meta.window.x0 + meta.window.x1) * 0.5, 1.0 - (meta.window.y0 + meta.window.y1) * 0.5);
    u.uGrade.value.set(intDef.grade || "#fff0dc");

    if (maskTex && this.glassMat.uniforms.tMask) {
      this.glassMat.uniforms.tMask.value = maskTex;
    }

    // Swap lightweight mantel candle & outdoor vista
    this._rebuildMantelCandleInPlace(intDef);

    const vistaFile = this._outdoorFileForInterior(intDef);
    const outTex = this._bindTexToRenderer(
      this.texCache.get(`vista:${intDef.id}`) || this.texCache.get(vistaFile) || this.texCache.get("out_garden_day.jpg")
    );
    if (prevRoomKey === rk && this.outdoorMat) {
      if (outTex) this.outdoorMat.uniforms.tOut.value = outTex;
    } else {
      this.rebuildOutdoorWeather();
      this.buildHearthSparks(meta);
    }

    // If base room architecture changed, refit existing 3D books + ledges/plaques in place (100% of book meshes & textures preserved!)
    if (prevRoomKey !== rk) {
      this.computeShelfDefs(meta.bays);
      this.clearGroup(this.shadowGroup);
      this.clearGroup(this.plaquesGroup);
      this.buildShadowCatchersAndPlaques(intDef);
      this._refitExistingBooksToShelves();
    } else if (this.plaquesGroup && this.plaquesGroup.children.length > 0) {
      this.clearGroup(this.plaquesGroup);
      const brassDark = new THREE.MeshStandardMaterial({ color: shadeHex(intDef.brass, -0.22), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.35 });
      for (const sd of this.shelfDefs) {
        if (!sd.label) continue;
        const pw = Math.min(1.12, sd.w * 0.44);
        const ph = 0.14;
        const pMat = new THREE.MeshStandardMaterial({
          map: this._bindTexToRenderer(makePlaqueTexture(sd.label, intDef.brass)),
          roughness: 0.68,
          metalness: 0.34,
          envMapIntensity: 0.22,
        });
        const frame = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.04, ph + 0.03, 0.022), brassDark);
        frame.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.26);
        this.plaquesGroup.add(frame);
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.022), pMat);
        plaque.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.272);
        this.plaquesGroup.add(plaque);
      }
    }

    this._syncPetFloorGrounding(meta);
    this.applyRoomUniforms();
    this._markShadowsDirty();

    this._metrics.interiorInPlaceCount++;
    this._metrics.lastInteriorSwitchMs = performance.now() - t0;
    return true;
  }

  rebuildScene(opts = {}) {
    if (!this.roomsMeta || !this.roomsMeta.rooms) return;
    const deferHeavy = Boolean(opts && opts.deferHeavy);
    const t0 = performance.now();
    const intDef = this.getInteriorDef();
    const rk = intDef.roomKey;
    const meta = this.roomsMeta.rooms[rk];
    if (!meta) return;

    this._texStreamQueue = [];
    this._coverFetchQueue = [];
    this._activeRoomKey = rk;
    this.clearGroup(this.outdoorGroup);
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.shadowGroup);
    this.clearGroup(this.plaquesGroup);
    this.clearGroup(this.booksGroup);
    this.bookMeshes = [];
    this.hitProxies = [];
    this.bookById.clear();

    this.scene.background = new THREE.Color(intDef.bg);
    if (!deferHeavy) {
      this._ensureEnvRT();
      if (this.envRT) {
        this.scene.environment = this.envRT.texture;
        this.scene.environmentIntensity = intDef.envIntensity;
      }
    } else if (this.texCache && this.texCache.has("study_env.jpg")) {
      this._envBuildPending = true;
    }
    this.renderer.toneMappingExposure = intDef.exposure;

    const roomTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}.jpg`));
    const nrmTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_nrm.jpg`));
    const maskTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_mask.png`));
    const fireTex = this._bindTexToRenderer(this.texCache.get(`room_${rk}_fire.png`));
    this.windowRect = meta.window;
    this.roomMetaCur = meta;
    this.candleUv = this._computeCandleUvForMeta(rk, meta);
    this._anchorRoomPointLights(meta);

    // 1. Studio-Photographic Room Plane (alpha-cutout glass panes reveal real outdoor world!)
    this.roomMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VERT,
      fragmentShader: ROOM_FRAG,
      uniforms: {
        tRoom: { value: roomTex },
        tNormal: { value: nrmTex },
        tMask: { value: maskTex },
        tFire: { value: fireTex },
        uTime: { value: 0 },
        uLampOn: { value: this._lampMix },
        uFireOn: { value: this._fireMix },
        uCandleOn: { value: this._candleMix },
        uBrightness: { value: 1 },
        uWeatherMode: { value: 0 },
        uLightning: { value: 0 },
        uLampUv: { value: new THREE.Vector2(meta.lamp.cx, 1.0 - meta.lamp.cy) },
        uHearthUv: { value: new THREE.Vector2(meta.hearth.cx, 1.0 - meta.hearth.cy) },
        uCandleUv: { value: new THREE.Vector2(this.candleUv.u, Math.min(0.98, 1.0 - this.candleUv.v + 0.032)) },
        uHoverUv: { value: new THREE.Vector2(0.5, 0.5) },
        uHoverAmt: { value: 0 },
        uHearthRect: { value: new THREE.Vector4(meta.hearth.x0, 1.0 - meta.hearth.y1, meta.hearth.x1, 1.0 - meta.hearth.y0) },
        uWinUv: { value: new THREE.Vector2((meta.window.x0 + meta.window.x1) * 0.5, 1.0 - (meta.window.y0 + meta.window.y1) * 0.5) },
        uTintWood: { value: new THREE.Color(intDef.wood) },
        uHasTintWood: { value: 0 },
        uTintWall: { value: new THREE.Color(intDef.wall) },
        uHasTintWall: { value: 0 },
        uGrade: { value: new THREE.Color(intDef.grade || "#fff0dc") },
      },
      transparent: true,
      depthWrite: true,
    });
    this.roomPlane = new THREE.Mesh(new THREE.PlaneGeometry(this.W_room, this.H_room), this.roomMat);
    this.roomPlane.position.set(0, 0, PLANE_Z);
    this.roomGroup.add(this.roomPlane);

    // 2. Window Glass Raindrop / Frost Refraction Layer STRICTLY clipped to mask.b (right behind mullions!)
    this.glassMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VERT,
      fragmentShader: WINDOW_GLASS_FRAG,
      uniforms: {
        tMask: { value: maskTex },
        uTime: { value: 0 },
        uWeatherMode: { value: 0 },
        uIntensity: { value: 0.65 },
        uLightning: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    const glassPlane = new THREE.Mesh(new THREE.PlaneGeometry(this.W_room, this.H_room), this.glassMat);
    glassPlane.position.set(0, 0, GLASS_Z);
    this.roomGroup.add(glassPlane);

    // 2b. Clickable 3D Brass Candlestick & Glowing Flame on mantel/desk hotspot!
    this.buildMantelCandle(intDef);

    // 3. Outdoor Weather World STRICTLY BEHIND the opaque room wall!
    this.rebuildOutdoorWeather();

    // 4. Calibrate 8 exact shelf compartments + ShadowMaterial catchers + real 3D books!
    this.computeShelfDefs(meta.bays);
    this.buildShadowCatchersAndPlaques(intDef);
    this.buildRealBooks();
    this.buildHearthSparks(meta);
    this.buildDustMotes();
    this._syncPetFloorGrounding(meta);
    this.applyRoomUniforms();
    this._markShadowsDirty();

    const elapsed = performance.now() - t0;
    this._metrics.rebuildSceneCount++;
    this._metrics.lastRebuildSceneMs = elapsed;
    if (!this._metrics.mountToFirstSceneMs && this._mountStartTs > 0) {
      this._metrics.mountToFirstSceneMs = performance.now() - this._mountStartTs;
    }
  }

  buildMantelCandle(intDef) {
    this.candleGroup = null;
    this.candleHitMesh = null;
    this.candleFlameMesh = null;
    this.candleInnerFlameMesh = null;
    this.candleBlueFlameMesh = null;
    this.candleBloomSprite = null;
    if (!this.candleUv) return;

    // P0-403: Seat saucer base FLUSH on mantel surface candle.v at zOff=0.06 (zero floating, zero parallax drift!)
    const zOff = Number.isFinite(this.candleUv.zOff) ? this.candleUv.zOff : 0.06;
    const sc = Number.isFinite(this.candleUv.scale) ? this.candleUv.scale : 1.0;
    const zC = PLANE_Z + zOff;
    const scaleP = (this.baseCamZ - zC) / (this.baseCamZ - PLANE_Z);
    const cx = (this.candleUv.u - 0.5) * this.W_room * scaleP;
    const cy = (0.5 - this.candleUv.v) * this.H_room * scaleP;

    const grp = new THREE.Group();
    grp.position.set(cx, cy, zC);
    // Subtle bas-relief Z compression keeps entire candlestick radius strictly in front of PLANE_Z (zero wall clip!)
    const holderRig = new THREE.Group();
    holderRig.scale.set(sc, sc, sc * 0.36);
    holderRig.position.z = 0.004;
    grp.add(holderRig);

    const isLightCeramic = intDef.roomKey === "scandi" || intDef.id === "ivory_loft" || intDef.id === "japanese_zen";
    const holderMat = isLightCeramic
      ? new THREE.MeshStandardMaterial({
          color: 0xe6ddd0,
          metalness: 0.08,
          roughness: 0.46,
          envMapIntensity: 0.45,
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(intDef.brass || "#c89c4c"),
          metalness: 0.84,
          roughness: 0.28,
          envMapIntensity: 0.72,
        });
    const rimAccentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(intDef.brass || "#c89c4c"),
      metalness: 0.86,
      roughness: 0.26,
      envMapIntensity: 0.75,
    });
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0xf4e3be,
      emissive: 0x7a4210,
      emissiveIntensity: 0.28,
      roughness: 0.44,
      metalness: 0.0,
    });

    // Grounded soft contact shadow disc flush on mantel lip (y = 0.003)
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.075),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    contactShadow.position.set(0, 0.004, 0.02);
    contactShadow.renderOrder = 2;
    grp.add(contactShadow);

    // Turned candlestick base foot (bottom EXACTLY at y = 0.000 -> seated flush on candle.v!)
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.132, 0.018, 18), holderMat);
    foot.position.y = 0.009;
    holderRig.add(foot);

    // Curved saucer dish resting directly atop foot (y = 0.018..0.044)
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.106, 0.026, 20), holderMat);
    saucer.position.y = 0.031;
    holderRig.add(saucer);

    // Subtle brass lip ring & finger handle loop
    const saucerRim = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.008, 8, 22), rimAccentMat);
    saucerRim.rotation.x = Math.PI * 0.5;
    saucerRim.position.y = 0.044;
    holderRig.add(saucerRim);

    const handleLoop = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 16), rimAccentMat);
    handleLoop.position.set(0.156, 0.048, 0);
    holderRig.add(handleLoop);

    // Candle socket collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.088, 0.030, 16), rimAccentMat);
    collar.position.y = 0.056;
    holderRig.add(collar);

    // Warm beeswax pillar with soft melted top bevel
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.070, 0.255, 16), waxMat);
    pillar.position.y = 0.194;
    holderRig.add(pillar);

    const waxPool = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.010, 8, 16), waxMat);
    waxPool.rotation.x = Math.PI * 0.5;
    waxPool.position.y = 0.320;
    holderRig.add(waxPool);

    // Braided dark wick
    const wick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.008, 0.034, 6),
      new THREE.MeshBasicMaterial({ color: 0x1e140c })
    );
    wick.position.y = 0.338;
    holderRig.add(wick);

    // Animated layered glowing flame (outer warm amber + incandescent inner core + subtle blue base)
    const flameGeo = new THREE.ConeGeometry(0.036, 0.140, 12);
    flameGeo.translate(0, 0.062, 0);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffa834,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(0, 0.344 * sc, 0.012);
    flame.renderOrder = 7;
    grp.add(flame);

    const innerGeo = new THREE.ConeGeometry(0.019, 0.082, 10);
    innerGeo.translate(0, 0.038, 0);
    const innerFlame = new THREE.Mesh(
      innerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfff5d4,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerFlame.position.set(0, 0.008, 0.004);
    flame.add(innerFlame);

    const blueGeo = new THREE.SphereGeometry(0.018, 8, 8);
    const blueFlame = new THREE.Mesh(
      blueGeo,
      new THREE.MeshBasicMaterial({
        color: 0x4c82ff,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    blueFlame.position.set(0, 0.014, 0.004);
    flame.add(blueFlame);

    if (!this.candleBloomTex) {
      const shared = getSharedSanctuaryCache();
      if (shared && shared.candleBloomTex) {
        this.candleBloomTex = this._bindTexToRenderer(shared.candleBloomTex);
      } else {
        const cv = document.createElement("canvas");
        cv.width = 64; cv.height = 64;
        const g = cv.getContext("2d");
        const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
        rg.addColorStop(0.0, "rgba(255,244,205,0.88)");
        rg.addColorStop(0.28, "rgba(255,176,72,0.44)");
        rg.addColorStop(0.65, "rgba(255,112,32,0.12)");
        rg.addColorStop(1.0, "rgba(255,80,10,0.0)");
        g.fillStyle = rg;
        g.fillRect(0, 0, 64, 64);
        this.candleBloomTex = new THREE.CanvasTexture(cv);
        this.candleBloomTex.colorSpace = THREE.SRGBColorSpace;
        this.candleBloomTex.generateMipmaps = false;
        this.candleBloomTex.minFilter = THREE.LinearFilter;
        if (shared) shared.candleBloomTex = this.candleBloomTex;
      }
    }
    const bloomMat = new THREE.SpriteMaterial({
      map: this.candleBloomTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bloom = new THREE.Sprite(bloomMat);
    bloom.position.set(0, 0.415 * sc, 0.022);
    bloom.scale.set(0.76 * sc, 0.76 * sc, 1);
    bloom.renderOrder = 8;
    grp.add(bloom);

    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25 * sc, 0.25 * sc, 0.64 * sc, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(0, 0.29 * sc, 0.02);
    hit.userData.hotspotId = "candle";
    grp.add(hit);

    this.roomGroup.add(grp);
    this.candleGroup = grp;
    this.candleHitMesh = hit;
    this.candleFlameMesh = flame;
    this.candleInnerFlameMesh = innerFlame;
    this.candleBlueFlameMesh = blueFlame;
    this.candleBloomSprite = bloom;
    this.candleWaxMat = waxMat;
  }

  _disposePoints(propName) {
    const obj = this[propName];
    if (obj) {
      if (obj.parent) obj.parent.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
      this[propName] = null;
    }
  }

  buildHearthSparks(meta) {
    this._disposePoints("hearthSparks");
    this.hearthSparkData = [];
    if (!meta || !meta.hearth || !this.scene) return;
    const h = meta.hearth;
    const x0 = (h.x0 - 0.5) * this.W_room;
    const x1 = (h.x1 - 0.5) * this.W_room;
    const yBot = (0.5 - h.y1) * this.H_room;
    const yTop = (0.5 - h.y0) * this.H_room;
    const count = 48;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3); // x=lifeOff, y=speed, z=swirlPhase
    const sz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x0 + (x1 - x0) * (0.18 + Math.random() * 0.64);
      pos[i * 3 + 1] = yBot;
      pos[i * 3 + 2] = PLANE_Z + 0.045;
      seed[i * 3] = Math.random();
      seed[i * 3 + 1] = 0.32 + Math.random() * 0.40;
      seed[i * 3 + 2] = Math.random() * Math.PI * 2;
      sz[i] = 3.2 + Math.random() * 4.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 aSeed; attribute float aSize;
        varying vec3 vColor; varying float vAlpha;
        uniform float uPixelRatio; uniform float uTime; uniform float uFireOn;
        uniform vec4 uRect; // x0, x1, yBot, yTop
        void main() {
          float life = fract(aSeed.x + uTime * aSeed.y);
          float ly = mix(uRect.z + (uRect.w - uRect.z) * 0.08, uRect.w - 0.04, life);
          float lx = clamp(position.x + sin(uTime * 2.2 + aSeed.z + life * 5.2) * 0.11 * (0.3 + life), uRect.x + 0.04, uRect.y - 0.04);
          float cool = pow(1.0 - life, 0.78);
          vColor = vec3(1.0, 0.86 - life * 0.62, max(0.02, 0.28 - life * 0.25)) * cool;
          vAlpha = 0.90 * uFireOn * smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.75, 1.0, life));
          vec4 mv = modelViewMatrix * vec4(lx, ly, position.z, 1.0);
          gl_PointSize = aSize * uPixelRatio * (12.0 / max(4.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5 || vAlpha < 0.01) discard;
          float glow = exp(-d * d * 18.0);
          gl_FragColor = vec4(vColor * 1.45, glow * vAlpha);
        }
      `,
      uniforms: {
        uPixelRatio: { value: this._curDpr || 1 },
        uTime: { value: 0 },
        uFireOn: { value: this._fireMix },
        uRect: { value: new THREE.Vector4(x0, x1, yBot, yTop) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.hearthSparks = new THREE.Points(geo, mat);
    this.hearthSparks.renderOrder = 4;
    this.scene.add(this.hearthSparks);
  }

  buildDustMotes() {
    this._disposePoints("dustMotes");
    this.dustData = [];
    if (!this.scene) return;
    const count = 60;
    const pos = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const params = new Float32Array(count * 3); // x=phase, y=speed, z=driftY
    for (let i = 0; i < count; i++) {
      const inBeam = i < 38;
      const u = inBeam ? (0.08 + Math.random() * 0.58) : (0.06 + Math.random() * 0.88);
      const v = inBeam ? (0.14 + Math.random() * 0.72) : (0.10 + Math.random() * 0.82);
      pos[i * 3] = (u - 0.5) * this.W_room * 0.94;
      pos[i * 3 + 1] = (0.5 - v) * this.H_room * 0.92;
      pos[i * 3 + 2] = PLANE_Z + 0.24 + Math.random() * 0.76;
      sz[i] = inBeam ? (3.2 + Math.random() * 6.5) : (2.6 + Math.random() * 5.0);
      alpha[i] = inBeam ? (0.12 + Math.random() * 0.22) : (0.06 + Math.random() * 0.13);
      params[i * 3] = Math.random() * Math.PI * 2;
      params[i * 3 + 1] = 0.13 + Math.random() * 0.22;
      params[i * 3 + 2] = 0.028 + Math.random() * 0.048;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aParams", new THREE.BufferAttribute(params, 3));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute vec3 aParams;
        varying float vAlpha; varying float vWarm;
        uniform float uPixelRatio; uniform float uTime; uniform float uSunBoost; uniform float uRangeY;
        void main() {
          float ph = aParams.x;
          float sp = aParams.y;
          float driftY = aParams.z;
          float halfH = uRangeY * 0.5;
          float px = position.x + sin(uTime * sp + ph) * 0.26 + cos(uTime * sp * 0.41 + ph) * 0.11;
          float wrapY = mod(position.y + uTime * driftY + halfH, uRangeY) - halfH;
          float py = wrapY + cos(uTime * sp * 0.72 + ph) * 0.14;
          float tw = 0.68 + 0.32 * sin(uTime * 1.15 + ph * 3.1);
          vAlpha = aAlpha * tw * uSunBoost;
          vWarm = 0.5 + 0.5 * sin(ph * 2.3);
          vec4 mv = modelViewMatrix * vec4(px, py, position.z, 1.0);
          gl_PointSize = aSize * uPixelRatio * (12.0 / max(4.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlpha; varying float vWarm;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = exp(-d * d * 13.0) * smoothstep(0.5, 0.08, d);
          vec3 tint = mix(vec3(1.0, 0.92, 0.78), vec3(1.0, 0.85, 0.58), vWarm);
          gl_FragColor = vec4(tint, soft * vAlpha);
        }
      `,
      uniforms: {
        uPixelRatio: { value: this._curDpr || 1 },
        uTime: { value: 0 },
        uSunBoost: { value: 1.0 },
        uRangeY: { value: this.H_room * 0.88 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustMotes = new THREE.Points(geo, mat);
    this.dustMotes.renderOrder = 3;
    this.scene.add(this.dustMotes);
  }

  _syncPetFloorGrounding(meta) {
    if (!this.petRig) return;
    if (typeof this.petRig.setRenderOrder === "function") {
      this.petRig.setRenderOrder(32);
    } else {
      this.petRig.group.renderOrder = 32;
      if (this.petRig.mesh) this.petRig.mesh.renderOrder = 32;
    }
    const fl = (meta && meta.floor) || { floorY: 0.972, hearthRestU: 0.66, walkMinU: 0.14, walkMaxU: 0.69, perchU: 0.735, petScale: 0.82, darkWoodFloor: true };
    const fw = (meta && meta.floor_walk) || {};
    const walkMinU = Number.isFinite(fw.minU) ? fw.minU : (Number.isFinite(fl.walkMinU) ? fl.walkMinU : 0.14);
    const walkMaxU = Number.isFinite(fw.maxU) ? fw.maxU : (Number.isFinite(fl.walkMaxU) ? fl.walkMaxU : 0.70);
    const hearthRestU = Number.isFinite(fw.hearthRestU) ? fw.hearthRestU : (Number.isFinite(fl.hearthRestU) ? fl.hearthRestU : Math.min(walkMaxU - 0.03, 0.68));
    const hearthApronU = Number.isFinite(fw.hearthApronU) ? fw.hearthApronU : (walkMaxU + 0.045);
    const zFront = Number.isFinite(fw.zFront) ? fw.zFront : 0.0;
    const zBack = Number.isFinite(fw.zBack) ? fw.zBack : -0.22;

    const petZ = -0.35;
    const camDistPlane = Math.max(1.0, this.baseCamZ - PLANE_Z);
    const zProj = Math.max(0.85, (this.baseCamZ - petZ) / camDistPlane);
    const floorWorldY = (0.5 - (fl.floorY ?? 0.972)) * this.H_room * zProj;
    const restX = (hearthRestU - 0.5) * this.W_room * zProj;
    const minX = (walkMinU - 0.5) * this.W_room * zProj;
    const maxX = (walkMaxU - 0.5) * this.W_room * zProj;
    const hearthApronX = (hearthApronU - 0.5) * this.W_room * zProj;
    const perchU = Math.min(hearthApronU, fl.perchU ?? hearthRestU);
    const perchX = (perchU - 0.5) * this.W_room * zProj;
    const petSize = Math.max(1.36, Math.min(1.72, (fl.petScale || 1.0) * 1.52 * (this.H_room / 9.233)));

    const boundsPayload = {
      minX, maxX, baseY: floorWorldY, z: petZ, exitOffset: 3.4,
      size: petSize, restX, perchX, darkWoodFloor: Boolean(fl.darkWoodFloor),
      walkMinU, walkMaxU, hearthRestU, hearthApronU, hearthApronX,
      zFront, zBack,
      roomW: this.W_room,
      roomHalfH: this.H_room * 0.5,
    };
    if (typeof this.petRig.setFloorBounds === 'function') {
      this.petRig.setFloorBounds(boundsPayload);
    } else {
      this.petRig.size = petSize;
      this.petRig.bounds = boundsPayload;
      this.petRig.x = restX;
    }
    const wantParrot = (this.settings.pet_species === 'parrot' || this.petRig.species === 'parrot')
      && (this.settings.pet_enabled !== false || this.petRig.state === 'leaving');
    if (wantParrot) {
      this._ensureFloorPerch();
    }
    if (this.floorPerch) {
      this.floorPerch.position.set(perchX, floorWorldY, -0.40);
      const showParrotPerch = this.petRig.species === 'parrot' && (this.settings.pet_enabled !== false || this.petRig.state === 'leaving');
      this.floorPerch.visible = showParrotPerch && this.petRig.state !== 'gone' && this.viewMode !== 'window';
      const barY = floorWorldY + (this.floorPerch.userData.perchBarY || 1.56);
      if (this.settings.pet_enabled !== false && this.settings.pet_species === 'parrot' && typeof this.petRig.setPerchAnchor === 'function') {
        this.petRig.setPerchAnchor(perchX, barY, -0.36);
      }
      if (typeof this.petRig.setPerchPoints === 'function') {
        const toPerchWorld = (id, u, v, z = -0.34) => {
          const sp = Math.max(0.85, (this.baseCamZ - z) / camDistPlane);
          return { id, x: (u - 0.5) * this.W_room * sp, barY: (0.5 - v) * this.H_room * sp, z };
        };
        const rk = this.getInteriorDef().roomKey;
        const hr = (meta && meta.hearth) || { x0: 0.77, x1: 0.93, y0: 0.60 };
        const wr = (meta && meta.window) || { x0: 0.09, x1: 0.25, y1: 0.64 };
        const lm = (meta && meta.lamp) || { cx: 0.12, cy: 0.58 };
        const bays = (meta && Array.isArray(meta.bays) && meta.bays.length >= 2) ? meta.bays : [
          { x0: 0.32, x1: 0.49, yTop: 0.14 },
          { x0: 0.52, x1: 0.68, yTop: 0.14 },
        ];
        const ROOM_PERCHES = {
          walnut: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.406, 0.112, -0.32),
            toPerchWorld("shelf_right_crown", 0.596, 0.112, -0.32),
            toPerchWorld("banker_lamp", 0.118, 0.562, -0.34),
            toPerchWorld("desk_corner", 0.212, 0.680, -0.34),
            toPerchWorld("mantel_edge", 0.925, 0.513, -0.34),
            toPerchWorld("window_sill", 0.210, 0.642, -0.36),
          ],
          scandi: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.377, 0.110, -0.32),
            toPerchWorld("shelf_right_crown", 0.621, 0.110, -0.32),
            toPerchWorld("banker_lamp", 0.094, 0.575, -0.34),
            toPerchWorld("desk_corner", 0.190, 0.706, -0.34),
            toPerchWorld("mantel_edge", 0.920, 0.575, -0.34),
            toPerchWorld("window_sill", 0.168, 0.666, -0.36),
          ],
          gothic: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.395, 0.146, -0.32),
            toPerchWorld("shelf_right_crown", 0.608, 0.146, -0.32),
            toPerchWorld("banker_lamp", 0.102, 0.568, -0.34),
            toPerchWorld("chair_backrest", 0.118, 0.705, -0.34),
            toPerchWorld("mantel_edge", 0.910, 0.538, -0.34),
            toPerchWorld("window_sill", 0.188, 0.624, -0.36),
          ],
          victorian: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.404, 0.118, -0.32),
            toPerchWorld("shelf_right_crown", 0.599, 0.118, -0.32),
            toPerchWorld("banker_lamp", 0.150, 0.608, -0.34),
            toPerchWorld("desk_corner", 0.195, 0.732, -0.34),
            toPerchWorld("mantel_edge", 0.920, 0.610, -0.34),
            toPerchWorld("window_sill", 0.195, 0.692, -0.36),
          ],
        };
        const perches = ROOM_PERCHES[rk] || [
          { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
          toPerchWorld("shelf_left_crown", (bays[0].x0 + bays[0].x1) * 0.50, Math.max(0.11, bays[0].yTop - 0.02), -0.32),
          toPerchWorld("shelf_right_crown", (bays[1].x0 + bays[1].x1) * 0.50, Math.max(0.11, bays[1].yTop - 0.02), -0.32),
          toPerchWorld("banker_lamp", lm.cx, Math.max(0.45, lm.cy - 0.02), -0.34),
          toPerchWorld("mantel_edge", hr.x1 - 0.02, Math.max(0.42, hr.y0 - 0.08), -0.34),
          toPerchWorld("window_sill", (wr.x0 + wr.x1) * 0.65, wr.y1 - 0.005, -0.36),
        ];
        this.petRig.setPerchPoints(perches);
      }
    }
  }

  _syncShelfPetConfig(immediateRest = false) {
    if (!this.petRig) return;
    const enabled = this.settings.pet_enabled !== false && this.settings.pet_species !== 'none';
    const sp = this.settings.pet_species || 'cat';
    const rk = this.getInteriorDef().roomKey;
    const meta = this.roomsMeta && this.roomsMeta.rooms ? this.roomsMeta.rooms[rk] : null;
    this._syncPetFloorGrounding(meta);
    if (!enabled) {
      if (this.petRig.state !== 'leaving' && this.petRig.state !== 'gone') {
        this.petRig.configure({ enabled: false });
      } else if (this.petRig.state === 'gone' && this.floorPerch) {
        this.floorPerch.visible = false;
      }
      return;
    }
    const defB = ((PET_BREEDS[sp] || PET_BREEDS.cat)[0] || {}).id || 'ginger_tabby';
    const breed = this.settings.pet_breed || defB;
    const fw = (meta && meta.floor_walk) || {};
    const fl = (meta && meta.floor) || { hearthRestU: 0.68 };
    const restU = Number.isFinite(fw.hearthRestU) ? fw.hearthRestU : (fl.hearthRestU ?? 0.68);
    const zProj = Math.max(0.85, (this.baseCamZ - (-0.35)) / Math.max(1.0, this.baseCamZ - PLANE_Z));
    const startX = (restU - 0.5) * this.W_room * zProj;
    this.petRig.configure({
      enabled: true,
      species: sp,
      breed,
      color: this.settings.pet_color || '',
      immediateRest,
      startX,
    });
  }

  rebuildOutdoorWeather() {
    this.clearGroup(this.outdoorGroup);
    this.weatherObj = null;
    this.weatherData = [];
    this.lightningMat = null;
    this.outdoorAtmoMat = null;
    if (!this.windowRect) return;

    const intDef = this.getInteriorDef();
    const win = this.settings.light_window || "warm";
    const vistaFile = this._outdoorFileForInterior(intDef);
    const outTex = this.texCache.get(`vista:${intDef.id}`) || this.texCache.get(vistaFile) || this.texCache.get("out_garden_day.jpg");
    const wCode = this._weatherCode(win);
    const wi = Math.max(0.1, Math.min(1.0, Number(this.settings.weather_intensity ?? 0.65)));

    // Scale outdoor image generously around the window opening so zoomed-in "Look Out Window" never hits edges!
    const dOut = this.baseCamZ - OUTDOOR_Z;
    const dPlane = this.baseCamZ - PLANE_Z;
    const sp = dOut / dPlane;
    const wxCenter = ((this.windowRect.x0 + this.windowRect.x1) * 0.5 - 0.5) * this.W_room * sp;
    const wyCenter = (0.5 - (this.windowRect.y0 + this.windowRect.y1) * 0.5) * this.H_room * sp;
    const winW = (this.windowRect.x1 - this.windowRect.x0) * this.W_room * sp * 1.56;
    const winH = (this.windowRect.y1 - this.windowRect.y0) * this.H_room * sp * 1.50;
    const bgH = Math.max(winH, winW * 1.5);
    const bgW = bgH / 1.5;

    // Layer 0: Far crisp 832x1248 photorealistic exterior vista with parallax UV shift
    this.outdoorMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VERT,
      fragmentShader: OUTDOOR_FRAG,
      uniforms: {
        tOut: { value: outTex },
        uTime: { value: 0 },
        uWeatherMode: { value: wCode },
        uLightning: { value: 0 },
        uIntensity: { value: wi },
        uParallax: { value: new THREE.Vector2(0, 0) },
      },
    });
    const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(bgW, bgH), this.outdoorMat);
    bgPlane.position.set(wxCenter, wyCenter, OUTDOOR_Z);
    this.outdoorGroup.add(bgPlane);

    // Layer 1: Mid-depth drifting clouds, mist, diagonal sunbeams & storm glow (stronger parallax!)
    this.outdoorAtmoMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VERT,
      fragmentShader: OUTDOOR_ATMO_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uWeatherMode: { value: wCode },
        uLightning: { value: 0 },
        uIntensity: { value: wi },
        uParallax: { value: new THREE.Vector2(0, 0) },
      },
      transparent: true,
      depthWrite: false,
    });
    const atmoPlane = new THREE.Mesh(new THREE.PlaneGeometry(bgW * 0.96, bgH * 0.96), this.outdoorAtmoMat);
    atmoPlane.position.set(wxCenter, wyCenter, OUTDOOR_Z + 0.55);
    this.outdoorGroup.add(atmoPlane);

    // Storm multi-branch lightning bolt strictly in the outdoor sky behind the trees!
    if (win === "storm") {
      this.lightningMat = new THREE.ShaderMaterial({
        vertexShader: ROOM_VERT,
        fragmentShader: LIGHTNING_FRAG,
        uniforms: { uFlash: { value: 0 }, uSeed: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const bolt = new THREE.Mesh(new THREE.PlaneGeometry(bgW * 0.85, bgH * 0.85), this.lightningMat);
      bolt.position.set(wxCenter, wyCenter + bgH * 0.08, OUTDOOR_Z + 0.16);
      this.outdoorGroup.add(bolt);
    }

    // Layer 2: GPU-driven 3D weather particles strictly behind glass (z in [-3.25..-1.45], ZERO CPU loop!)
    const xmin = wxCenter - bgW * 0.5;
    const xmax = wxCenter + bgW * 0.5;
    const ymin = wyCenter - bgH * 0.5;
    const ymax = wyCenter + bgH * 0.5;

    if (win === "rain" || win === "storm") {
      const count = win === "storm" ? 190 : 120;
      const baseGeo = new THREE.PlaneGeometry(0.020, win === "storm" ? 0.92 : 0.64);
      const instGeo = new THREE.InstancedBufferGeometry();
      instGeo.index = baseGeo.index;
      instGeo.attributes.position = baseGeo.attributes.position;
      instGeo.attributes.uv = baseGeo.attributes.uv;
      instGeo.instanceCount = count;

      const origins = new Float32Array(count * 3);
      const params = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        origins[i * 3] = xmin + Math.random() * (xmax - xmin);
        origins[i * 3 + 1] = ymin + Math.random() * (ymax - ymin);
        origins[i * 3 + 2] = -3.20 + Math.random() * 1.65;
        params[i * 4] = (win === "storm" ? 9.6 : 6.5) + Math.random() * 3.2;
        params[i * 4 + 1] = Math.random();
        params[i * 4 + 2] = win === "storm" ? -0.22 : -0.10;
        params[i * 4 + 3] = 0.78 + Math.random() * 0.55;
      }
      instGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origins, 3));
      instGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(params, 4));
      baseGeo.dispose();

      const mat = new THREE.ShaderMaterial({
        vertexShader: RAIN_VERT,
        fragmentShader: RAIN_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: wi },
          uBounds: { value: new THREE.Vector4(xmin, xmax, ymin, ymax) },
          uColor: { value: new THREE.Color(win === "storm" ? "#bad4ff" : "#aac8ec") },
          uOpacity: { value: win === "storm" ? 0.58 : 0.44 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(instGeo, mat);
      mesh.frustumCulled = false;
      this.weatherObj = mesh;
      this.outdoorGroup.add(mesh);
    } else if (win === "hail") {
      // Glossy faceted 3D tumbling ice hailstones (IcosahedronGeometry - ZERO blocky flat squares!)
      const count = 135;
      const baseGeo = new THREE.IcosahedronGeometry(0.032, 0);
      const instGeo = new THREE.InstancedBufferGeometry();
      if (baseGeo.index) instGeo.index = baseGeo.index;
      instGeo.attributes.position = baseGeo.attributes.position;
      instGeo.attributes.normal = baseGeo.attributes.normal;
      instGeo.instanceCount = count;

      const origins = new Float32Array(count * 3);
      const params = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        origins[i * 3] = xmin + Math.random() * (xmax - xmin);
        origins[i * 3 + 1] = ymin + Math.random() * (ymax - ymin);
        origins[i * 3 + 2] = -3.15 + Math.random() * 1.60;
        params[i * 4] = 10.8 + Math.random() * 3.8;
        params[i * 4 + 1] = Math.random();
        params[i * 4 + 2] = -0.26;
        params[i * 4 + 3] = 0.72 + Math.random() * 0.78;
      }
      instGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origins, 3));
      instGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(params, 4));
      baseGeo.dispose();

      const mat = new THREE.ShaderMaterial({
        vertexShader: HAIL_VERT,
        fragmentShader: HAIL_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: wi },
          uBounds: { value: new THREE.Vector4(xmin, xmax, ymin, ymax) },
        },
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(instGeo, mat);
      mesh.frustumCulled = false;
      this.weatherObj = mesh;
      this.outdoorGroup.add(mesh);
    } else if (win === "snow") {
      const count = 185;
      const pos = new Float32Array(count * 3);
      const sz = new Float32Array(count);
      const ph = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = wxCenter + (Math.random() - 0.5) * bgW * 0.95;
        pos[i * 3 + 1] = wyCenter + (Math.random() - 0.5) * bgH * 0.95;
        pos[i * 3 + 2] = -3.28 + Math.random() * 1.72;
        sz[i] = 5.5 + Math.random() * 10.5;
        ph[i] = Math.random() * Math.PI * 2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
      geo.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: `
          attribute float aSize; attribute float aPhase;
          uniform float uTime; uniform float uPixelRatio; uniform float uMinY; uniform float uH;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.y = uMinY + mod(p.y - uMinY - uTime * (0.45 + fract(aPhase) * 0.35), uH);
            p.x += sin(uTime * 0.8 + aPhase) * 0.25 + cos(uTime * 0.45 + aPhase * 1.7) * 0.10;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float depthFade = clamp((-mv.z - 12.0) / 6.0, 0.25, 1.0);
            vAlpha = mix(0.38, 0.94, fract(aPhase * 1.7)) * depthFade;
            gl_PointSize = aSize * uPixelRatio * (14.0 / max(2.0, -mv.z));
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float soft = exp(-d * d * 12.0) * smoothstep(0.5, 0.08, d);
            gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), soft * vAlpha);
          }
        `,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: this._curDpr || 1 },
          uMinY: { value: wyCenter - bgH * 0.5 },
          uH: { value: bgH },
        },
        transparent: true,
        depthWrite: false,
      });
      this.weatherObj = new THREE.Points(geo, mat);
      this.outdoorGroup.add(this.weatherObj);
    }
  }

  _weatherCode(win) {
    return ({ warm: 0, sun: 1, rain: 2, storm: 3, snow: 4, night: 5, hail: 6 })[win] ?? 0;
  }

  applyRoomUniforms() {
    const intDef = this.getInteriorDef();
    const bright = Math.max(0.35, Math.min(1.5, Number(this.settings.light_level ?? 1.0)));
    const wCode = this._weatherCode(this.settings.light_window || "warm");
    const wi = Math.max(0.1, Math.min(1.0, Number(this.settings.weather_intensity ?? 0.65)));

    const customWood = (this.settings.wood_color || "").trim() || intDef.tintWood || "";
    const customWall = (this.settings.wall_color || "").trim() || intDef.tintWall || "";

    if (this.roomMat) {
      this.roomMat.uniforms.uBrightness.value = bright;
      this.roomMat.uniforms.uWeatherMode.value = wCode;
      if (customWood) {
        this.roomMat.uniforms.uTintWood.value.set(customWood);
        this.roomMat.uniforms.uHasTintWood.value = 1.0;
      } else {
        this.roomMat.uniforms.uHasTintWood.value = 0.0;
      }
      if (customWall) {
        this.roomMat.uniforms.uTintWall.value.set(customWall);
        this.roomMat.uniforms.uHasTintWall.value = 1.0;
      } else {
        this.roomMat.uniforms.uHasTintWall.value = 0.0;
      }
      this.roomMat.uniforms.uGrade.value.set(intDef.grade || "#fff0dc");
    }
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uWeatherMode.value = wCode;
      this.outdoorMat.uniforms.uIntensity.value = wi;
    }
    if (this.outdoorAtmoMat) {
      this.outdoorAtmoMat.uniforms.uWeatherMode.value = wCode;
      this.outdoorAtmoMat.uniforms.uIntensity.value = wi;
    }
    if (this.glassMat) {
      this.glassMat.uniforms.uWeatherMode.value = wCode;
      this.glassMat.uniforms.uIntensity.value = wi;
    }

    // Sync 3D book lighting (directional window light + hemisphere) with weather & time-of-day!
    const isLight = !isDarkHex(intDef.wall);
    let ambI = isLight ? 0.68 : 0.30;
    let hemiI = isLight ? 0.56 : 0.40;
    let keyI = 1.18;
    if (wCode === 1) {
      ambI *= 1.14; hemiI *= 1.18; keyI = 1.56;
      this.keyLight.color.set(0xffe2a8);
      if (this.hemiLight) this.hemiLight.color.set(0xfff1cc);
    } else if (wCode === 2) {
      ambI *= 0.80; hemiI *= 0.86; keyI = 0.88;
      this.keyLight.color.set(0xa4c4eb);
      if (this.hemiLight) this.hemiLight.color.set(0xb6cde8);
    } else if (wCode === 3) {
      ambI *= 0.62; hemiI *= 0.72; keyI = 0.66;
      this.keyLight.color.set(0x84a4dc);
      if (this.hemiLight) this.hemiLight.color.set(0x8ba2cc);
    } else if (wCode === 4) {
      ambI *= 0.94; hemiI *= 1.05; keyI = 1.24;
      this.keyLight.color.set(0xd4e8ff);
      if (this.hemiLight) this.hemiLight.color.set(0xddeaff);
    } else if (wCode === 5) {
      ambI *= 0.44; hemiI *= 0.52; keyI = 0.46;
      this.keyLight.color.set(0x6e8cd4);
      if (this.hemiLight) this.hemiLight.color.set(0x647db8);
    } else if (wCode === 6) {
      ambI *= 0.72; hemiI *= 0.80; keyI = 0.82;
      this.keyLight.color.set(0xa8c6e8);
      if (this.hemiLight) this.hemiLight.color.set(0xb4cce8);
    } else {
      this.keyLight.color.set(0xffebd0);
      if (this.hemiLight) this.hemiLight.color.set(0xfff0d8);
    }
    this._baseKeyIntensity = keyI * bright;
    this.ambientLight.intensity = ambI * bright;
    if (this.hemiLight) this.hemiLight.intensity = hemiI * bright;
    this.keyLight.intensity = this._baseKeyIntensity;
    this._markShadowsDirty();
  }

  _resolveShelfById(shelfId) {
    if (!this.shelfDefs || !this.shelfDefs.length) return null;
    if (typeof shelfId === "number" && Number.isFinite(shelfId)) {
      const idx = Math.max(0, Math.min(this.shelfDefs.length - 1, Math.round(shelfId)));
      return this.shelfDefs[idx] || null;
    }
    if (typeof shelfId === "string") {
      const byStr = this.shelfDefs.find((s) => s.id === shelfId);
      if (byStr) return byStr;
      const n = parseInt(shelfId, 10);
      if (Number.isFinite(n) && this.shelfDefs[n]) return this.shelfDefs[n];
    }
    return null;
  }

  computeShelfDefs(rawBays) {
    const byId = new Map(this.books.map((b) => [b.id, b]));
    const mode = this.settings.shelf_mode || "auto";
    const savedSlots = this.settings.shelf_slots || {};
    const savedPlacements = (this.settings.shelf_placements && typeof this.settings.shelf_placements === "object")
      ? this.settings.shelf_placements
      : {};
    const hasPlacements = Object.keys(savedPlacements).length > 0;
    const bookZCenter = PLANE_Z + 0.44;
    const scaleP = (this.baseCamZ - bookZCenter) / (this.baseCamZ - PLANE_Z);

    const defs = rawBays.map((b, idx) => {
      const x0 = (b.x0 - 0.5) * this.W_room * scaleP;
      const x1 = (b.x1 - 0.5) * this.W_room * scaleP;
      const yTop = (0.5 - b.yTop) * this.H_room * scaleP;
      const yBottom = (0.5 - b.yBottom) * this.H_room * scaleP;
      return {
        id: b.id,
        idx,
        row: b.row,
        bay: b.bay,
        x0: x0 + 0.06,
        x1: x1 - 0.06,
        rawX0: x0,
        rawX1: x1,
        cx: (x0 + x1) * 0.5,
        y: yBottom,
        yTop,
        h: yTop - yBottom,
        w: (x1 - x0) - 0.12,
        zCenter: bookZCenter,
        label: "",
        items: [],
      };
    });

    if (hasPlacements || (mode === "custom" && Object.keys(savedSlots).length > 0)) {
      const placed = new Set();
      if (hasPlacements) {
        const orderedEntries = Object.entries(savedPlacements)
          .filter(([bid]) => byId.has(bid))
          .sort((a, b) => ((a[1] && a[1].x_norm) || 0) - ((b[1] && b[1].x_norm) || 0));
        for (const [bid, pl] of orderedEntries) {
          if (!pl || placed.has(bid)) continue;
          let sd = null;
          if (typeof pl.shelf_id === "number" && Number.isFinite(pl.shelf_id)) {
            sd = defs[Math.max(0, Math.min(defs.length - 1, Math.round(pl.shelf_id)))];
          } else if (typeof pl.shelf_id === "string") {
            sd = defs.find((d) => d.id === pl.shelf_id) || defs[0];
          }
          if (sd) {
            sd.items.push(bid);
            placed.add(bid);
          }
        }
      }
      for (const sd of defs) {
        const arr = savedSlots[sd.id];
        if (Array.isArray(arr)) {
          for (const bid of arr) {
            if (byId.has(bid) && !placed.has(bid)) { sd.items.push(bid); placed.add(bid); }
          }
        }
      }
      for (const bk of this.books) {
        if (!placed.has(bk.id)) {
          const tgt = defs.find((s) => s.items.length < 10) || defs[defs.length - 1];
          tgt.items.push(bk.id);
          placed.add(bk.id);
        }
      }
      for (const sd of defs) {
        sd.label = this.inferShelfLabel(sd.items.map((id) => byId.get(id)).filter(Boolean));
      }
      this.shelfDefs = defs;
      return;
    }

    // Auto-group by Collection -> Series -> General across our 8 calibrated bays
    const buckets = [];
    const used = new Set();
    for (const col of this.collections) {
      const list = this.books
        .filter((b) => Array.isArray(b.collection_ids) && b.collection_ids.includes(col.id) && !used.has(b.id))
        .sort((a, b) => String(a.series || "").localeCompare(String(b.series || ""), "ru") || (a.series_index || 0) - (b.series_index || 0));
      if (list.length) {
        list.forEach((x) => used.add(x.id));
        buckets.push({ label: col.name, books: list });
      }
    }
    const seriesMap = new Map();
    for (const bk of this.books) {
      if (used.has(bk.id)) continue;
      const ser = (bk.series || "").trim();
      if (ser) {
        if (!seriesMap.has(ser)) seriesMap.set(ser, []);
        seriesMap.get(ser).push(bk);
      }
    }
    for (const [ser, list] of Array.from(seriesMap.entries()).sort((a, b) => b[1].length - a[1].length)) {
      list.sort((a, b) => (a.series_index || 999) - (b.series_index || 999) || String(a.title).localeCompare(String(b.title), "ru"));
      list.forEach((x) => used.add(x.id));
      buckets.push({ label: ser, books: list });
    }
    const rest = this.books.filter((b) => !used.has(b.id)).sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "ru"));
    if (rest.length) {
      // Evenly balance general books across remaining bays (zero orphan 1-book shelf!)
      const rem = Math.max(1, defs.length - buckets.length);
      const base = Math.floor(rest.length / rem);
      const extra = rest.length % rem;
      let off = 0;
      for (let i = 0; i < rem && off < rest.length; i++) {
        const takeN = Math.min(10, base + (i < extra ? 1 : 0));
        if (takeN > 0) {
          buckets.push({ label: i === 0 ? this.t("nav_all") : "", books: rest.slice(off, off + takeN) });
          off += takeN;
        }
      }
      while (off < rest.length) {
        buckets.push({ label: "", books: rest.slice(off, off + 10) });
        off += 10;
      }
    }

    let cursor = 0;
    for (const grp of buckets) {
      const ch = grp.books.slice();
      while (ch.length > 0 && cursor < defs.length) {
        const take = ch.splice(0, 10);
        defs[cursor].items.push(...take.map((x) => x.id));
        if (!defs[cursor].label) defs[cursor].label = grp.label;
        cursor++;
      }
    }
    // Overflow safety: if >80 books, append to last bay
    if (cursor >= defs.length) {
      for (const grp of buckets) {
        for (const bk of grp.books) {
          if (!defs.some((s) => s.items.includes(bk.id))) {
            defs[defs.length - 1].items.push(bk.id);
          }
        }
      }
    }
    this.shelfDefs = defs;
  }

  inferShelfLabel(items) {
    if (!items.length) return "";
    const sc = new Map();
    for (const b of items) {
      const s = (b.series || "").trim();
      if (s) sc.set(s, (sc.get(s) || 0) + 1);
    }
    let best = "", bn = 0;
    for (const [k, v] of sc.entries()) if (v > bn) { best = k; bn = v; }
    return bn >= 2 ? best : "";
  }

  buildShadowCatchersAndPlaques(intDef) {
    const shFloorMat = new THREE.ShadowMaterial({
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.aoStripTex,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const brassDark = new THREE.MeshStandardMaterial({ color: shadeHex(intDef.brass, -0.22), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.35 });

    for (const sd of this.shelfDefs) {
      const hasBooks = Array.isArray(sd.items) && sd.items.length > 0;
      if (hasBooks) {
        const ledge = new THREE.Mesh(new THREE.PlaneGeometry(sd.rawX1 - sd.rawX0, 0.74), shFloorMat);
        ledge.rotation.x = -Math.PI * 0.5;
        ledge.position.set(sd.cx, sd.y + 0.004, sd.zCenter);
        ledge.receiveShadow = true;
        this.shadowGroup.add(ledge);

        const aoH = Math.min(0.16, sd.h * 0.16);
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(sd.rawX1 - sd.rawX0, aoH), aoMat);
        ao.position.set(sd.cx, sd.yTop - aoH * 0.5, PLANE_Z + 0.016);
        this.shadowGroup.add(ao);
      }

      if (sd.label) {
        const pw = Math.min(1.12, sd.w * 0.44);
        const ph = 0.14;
        const pMat = new THREE.MeshStandardMaterial({
          map: this._bindTexToRenderer(makePlaqueTexture(sd.label, intDef.brass)),
          roughness: 0.68,
          metalness: 0.34,
          envMapIntensity: 0.22,
        });
        const frame = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.04, ph + 0.03, 0.022), brassDark);
        frame.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.26);
        this.plaquesGroup.add(frame);
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.022), pMat);
        plaque.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.272);
        this.plaquesGroup.add(plaque);
      }
    }
  }

  _computeBookFootprint(ud, yaw, roll, pose) {
    const isFlat = pose === "flat" || Math.abs(roll) > 0.65;
    const cY = Math.abs(Math.cos(yaw || 0));
    const sY = Math.abs(Math.sin(yaw || 0));
    if (isFlat) {
      return {
        wEff: ud.bookH * cY + ud.bookDepth * sY,
        dEff: ud.bookDepth * cY + ud.bookH * sY,
        hEff: ud.bookThick,
        isFlat: true,
      };
    }
    const cR = Math.abs(Math.cos(roll || 0));
    const sR = Math.abs(Math.sin(roll || 0));
    const effThick = ud.bookThick * cR + ud.bookH * sR;
    return {
      wEff: effThick * cY + ud.bookDepth * sY,
      dEff: ud.bookDepth * cY + effThick * sY,
      hEff: ud.bookH * cR + ud.bookThick * sR,
      isFlat: false,
    };
  }

  _clampBookToShelf(sd, ud, x, z, yaw, roll, pose) {
    const fp = this._computeBookFootprint(ud, yaw, roll, pose);
    const minX = sd.x0 + fp.wEff * 0.5 + 0.02;
    const maxX = sd.x1 - fp.wEff * 0.5 - 0.02;
    const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, x)) : sd.cx;
    const minZ = PLANE_Z + 0.05 + fp.dEff * 0.5;
    const maxZ = -0.14 - fp.dEff * 0.5;
    const clampedZ = minZ <= maxZ ? Math.max(minZ, Math.min(maxZ, z)) : Math.max(minZ, sd.zCenter);
    return { x: clampedX, z: clampedZ, fp };
  }

  _bookCacheKey(bk, isClassic, seriesNum) {
    const rev = bk.cover_rev || bk.updated_at || (bk.has_cover ? "1" : "0");
    const tier = this._isMobile ? "m" : "d";
    return `${bk.id}::${rev}::${isClassic ? "c" : "l"}::${seriesNum || ""}::${bk.title || ""}::${tier}`;
  }

  _putBookTexCache(key, entry) {
    const cache = getGlobalBookTexCache();
    cache.delete(key);
    entry.lastUsed = performance.now();
    cache.set(key, entry);
    // Keep up to 96 painted book entries across mounts so returning from 3D Book is instant 0ms!
    while (cache.size > 96) {
      const oldKey = cache.keys().next().value;
      if (!oldKey || oldKey === key) break;
      const oldEntry = cache.get(oldKey);
      cache.delete(oldKey);
      if (oldEntry) {
        if (oldEntry.spineMap) oldEntry.spineMap.dispose();
        if (oldEntry.spineMetalMap) oldEntry.spineMetalMap.dispose();
        if (oldEntry.spineRoughMap) oldEntry.spineRoughMap.dispose();
        if (oldEntry.coverTex) oldEntry.coverTex.dispose();
        if (oldEntry.backTex) oldEntry.backTex.dispose();
        if (oldEntry.hdTex) oldEntry.hdTex.dispose();
      }
    }
  }

  createBookGroup(bk, baseColor, bookThick, bookH, bookDepth, isClassic, seriesNum) {
    this._initSharedBookGeos();
    this._initPooledBookMats();
    const group = new THREE.Group();
    const nrm = this.texCache.get(isClassic ? "leather_grain_nrm.jpg" : "linen_cloth_nrm.jpg") || null;
    const bt = Math.max(0.012, bookThick * 0.09);
    const ov = Math.max(0.014, bookH * 0.019);
    const arcBulge = Math.min(0.046, bookThick * 0.26);
    const halfChord = bookThick * 0.5;
    const spineR = (halfChord * halfChord + arcBulge * arcBulge) / (2 * arcBulge);
    const halfAng = Math.asin(Math.min(0.99, halfChord / spineR));
    const spineZ = bookDepth * 0.5 - spineR;
    const boardLen = bookDepth - arcBulge;

    const cacheKey = this._bookCacheKey(bk, isClassic, seriesNum);
    const bookCache = getGlobalBookTexCache();
    const cachedEntry = bookCache.get(cacheKey) || null;
    const effColor = (cachedEntry && cachedEntry.spineColor) || baseColor;

    // 1. Curved rounded spine (instant global cache hit OR lightweight shared palette placeholder for <100ms frame 1!)
    let spineMat;
    if (cachedEntry && cachedEntry.spineMap) {
      this._metrics.bookCacheHits++;
      this._bindTexToRenderer(cachedEntry.spineMap);
      if (cachedEntry.spineMetalMap) this._bindTexToRenderer(cachedEntry.spineMetalMap);
      if (cachedEntry.spineRoughMap) this._bindTexToRenderer(cachedEntry.spineRoughMap);
      spineMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: cachedEntry.spineMap,
        normalMap: nrm,
        normalScale: new THREE.Vector2(isClassic ? 0.48 : 0.34, isClassic ? 0.48 : 0.34),
        metalnessMap: cachedEntry.spineMetalMap || null,
        metalness: cachedEntry.spineMetalMap ? 0.58 : 0.08,
        roughnessMap: cachedEntry.spineRoughMap || null,
        roughness: cachedEntry.spineRoughMap ? 0.34 : 0.72,
        envMapIntensity: 0.38,
      });
    } else {
      spineMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(effColor),
        normalMap: nrm,
        normalScale: new THREE.Vector2(isClassic ? 0.48 : 0.34, isClassic ? 0.48 : 0.34),
        metalness: 0.14,
        roughness: 0.58,
        envMapIntensity: 0.36,
      });
    }
    const spineMesh = new THREE.Mesh(this._getSharedSpineGeo(spineR, halfAng, 10), spineMat);
    spineMesh.scale.set(1, bookH, 1);
    spineMesh.position.set(0, 0, spineZ);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    group.add(spineMesh);

    const ribs = [];
    if (isClassic) {
      const ribMat = this._getPooledRibMat(effColor);
      const ribGeo = this._getSharedSpineGeo(spineR + 0.007, halfAng * 0.96, 10);
      for (const frac of [0.39, 0.28, -0.28, -0.39]) {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        rib.scale.set(1, 0.016, 1);
        rib.position.set(0, bookH * frac, spineZ);
        group.add(rib);
        ribs.push(rib);
      }
    }

    // 2. Front (+X) & Back (-X) Overhanging Hardcover Boards (pooled sideMat + cached or placeholder front/back!)
    const sideMat = this._getPooledSideMat(effColor, isClassic);
    const cachedCover = cachedEntry ? (cachedEntry.hdTex || cachedEntry.coverTex) : null;
    const cachedBack = cachedEntry ? cachedEntry.backTex : null;
    if (cachedCover) this._bindTexToRenderer(cachedCover);
    if (cachedBack) this._bindTexToRenderer(cachedBack);

    const coverMat = new THREE.MeshPhysicalMaterial({
      color: cachedCover ? 0xffffff : new THREE.Color(effColor),
      map: cachedCover || null,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.46,
      metalness: 0.04,
      clearcoat: 0.20,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.36,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: cachedBack ? 0xffffff : new THREE.Color(effColor),
      map: cachedBack || null,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.56,
      envMapIntensity: 0.40,
    });

    const frontBoard = new THREE.Mesh(this._unitBoxGeo, [coverMat, sideMat, sideMat, sideMat, sideMat, sideMat]);
    frontBoard.scale.set(bt, bookH, boardLen);
    frontBoard.position.set(bookThick * 0.5 - bt * 0.5, 0, -arcBulge * 0.5);
    frontBoard.castShadow = true;
    frontBoard.receiveShadow = true;
    group.add(frontBoard);

    const backBoard = new THREE.Mesh(this._unitBoxGeo, [sideMat, backMat, sideMat, sideMat, sideMat, sideMat]);
    backBoard.scale.set(bt, bookH, boardLen);
    backBoard.position.set(-bookThick * 0.5 + bt * 0.5, 0, -arcBulge * 0.5);
    backBoard.castShadow = true;
    backBoard.receiveShadow = true;
    group.add(backBoard);

    // 3. Recessed Cream Striated Paper Block (shared pooled pageMat!)
    const pageBlock = new THREE.Mesh(this._unitBoxGeo, this._sharedPageMat);
    pageBlock.scale.set(Math.max(0.05, bookThick - bt * 2.02), bookH - ov * 2.0, boardLen - ov * 0.92);
    pageBlock.position.set(0, 0, -arcBulge * 0.5 + ov * 0.42);
    group.add(pageBlock);

    // 4. Woven Headband & Tailband (globally pooled by quantized color key <= 12 textures total!)
    const hbMat = this._getPooledHeadbandMat(effColor);
    const hbGeo = this._getSharedSpineGeo(spineR - 0.009, halfAng * 0.85, 8);
    const headbands = [];
    for (const sgn of [1, -1]) {
      const hb = new THREE.Mesh(hbGeo, hbMat);
      hb.scale.set(1, 0.018, 1);
      hb.position.set(0, sgn * (bookH * 0.5 - ov + 0.007), spineZ - 0.003);
      group.add(hb);
      headbands.push(hb);
    }

    // 5. Shelf contact shadow under book (shared pooled contactShadowMat!)
    const sh = new THREE.Mesh(this._unitPlaneGeo, this._sharedContactShadowMat);
    sh.scale.set(bookThick * 1.65, 1, bookDepth * 1.15);
    sh.position.set(0, -bookH * 0.5 + 0.012, 0);
    group.add(sh);

    // 6. Subtle antique-gold hover rim glow + shared raycast hitbox (P1-514)
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xe5b869, transparent: true, opacity: 0, side: THREE.BackSide });
    const rimMesh = new THREE.Mesh(this._unitBoxGeo, rimMat);
    rimMesh.scale.set(bookThick + 0.014, bookH + 0.014, bookDepth + 0.014);
    group.add(rimMesh);

    const hit = new THREE.Mesh(this._unitBoxGeo, this._sharedHitMat);
    hit.scale.set(bookThick + 0.02, bookH + 0.02, bookDepth + 0.02);
    hit.userData.ownerBook = group;
    group.add(hit);
    this.hitProxies.push(hit);

    return {
      group,
      coverMat,
      spineMat,
      backMat,
      rimMat,
      shadowMesh: sh,
      frontBoard,
      backBoard,
      ribs,
      headbands,
      cacheKey,
      hasCachedTex: Boolean(cachedEntry && cachedEntry.spineMap && cachedEntry.coverTex),
    };
  }

  _enqueueBookTexJob(job) {
    if (!job || job.painted) return;
    if (job.bk.has_cover && !job.fetched) {
      this._coverFetchQueue.push(job);
      this._pumpCoverFetches();
    } else {
      this._texStreamQueue.push(job);
    }
  }

  _pumpCoverFetches() {
    const MAX_CONCURRENT = this._isMobile ? 4 : 6;
    while (this._inFlightCovers < MAX_CONCURRENT && this._coverFetchQueue.length > 0) {
      const job = this._coverFetchQueue.shift();
      if (!job || job.painted || job.seq !== this._mountSeq || !this.active) continue;
      this._inFlightCovers++;
      const url = `/api/cover/${encodeURIComponent(job.bk.id)}`;
      const p = new Promise((resolve) => {
        let done = false;
        const finish = (loadedImg) => {
          if (done) return;
          done = true;
          this._inFlightCovers = Math.max(0, this._inFlightCovers - 1);
          if (this.active && job.seq === this._mountSeq) {
            job.img = loadedImg || null;
            job.fetched = true;
            if (!job.painted) this._texStreamQueue.push(job);
            this._pumpCoverFetches();
          }
          resolve(Boolean(loadedImg));
        };
        const img = new Image();
        img.crossOrigin = "same-origin";
        img.onload = () => finish(img);
        img.onerror = () => finish(null);
        img.src = url;
      });
      this._pendingLoads.push(p);
    }
  }

  _paintBookJob(job) {
    if (!job || job.painted || !this.active || job.seq !== this._mountSeq) return false;
    job.painted = true;
    const { bk, group, cacheKey, fallbackColor, isClassic, serNum, img } = job;
    const ud = group && group.userData;
    if (!ud) return false;

    const bookCache = getGlobalBookTexCache();
    let entry = bookCache.get(cacheKey) || null;
    const needPaint = !entry || !entry.spineMap || !entry.coverTex || (img && !entry.hasRealCover);

    if (needPaint) {
      const mobile = this._isMobile;
      const spineColor = img ? extractSpineColorFromImage(img, fallbackColor) : fallbackColor;

      // Paint front cover ONCE (real cover if downloaded, else leather cover)
      let coverTex;
      if (img) {
        const W = mobile ? 192 : 384;
        const H = mobile ? 384 : 512;
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const g = cv.getContext("2d");
        drawCoverFit(g, img, 0, 0, W, H);
        decoratePhysicalCover(g, W, H);
        coverTex = new THREE.CanvasTexture(cv);
        coverTex.colorSpace = THREE.SRGBColorSpace;
        coverTex.generateMipmaps = false;
        coverTex.minFilter = THREE.LinearFilter;
        coverTex.magFilter = THREE.LinearFilter;
      } else {
        coverTex = makeMinimalLeatherCoverTexture(bk, spineColor, false, { mobile });
      }

      // Paint spine & back cover ONCE using final extracted spineColor!
      const sp = makeSpineTextureSet(bk, spineColor, isClassic, serNum, { mobile });
      const backTex = makeMinimalLeatherCoverTexture(bk, spineColor, true, { mobile });

      entry = {
        key: cacheKey,
        bookId: bk.id,
        spineColor,
        spineMap: sp.map,
        spineMetalMap: sp.metalnessMap,
        spineRoughMap: sp.roughnessMap,
        coverTex,
        backTex,
        hdTex: (entry && entry.hdTex) || null,
        hasRealCover: Boolean(img),
        lastUsed: performance.now(),
      };
      this._putBookTexCache(cacheKey, entry);
      this._metrics.booksPaintedOnce++;
    } else {
      this._metrics.bookCacheHits++;
    }

    // Apply textures cleanly onto book materials
    this._bindTexToRenderer(entry.spineMap);
    if (entry.spineMetalMap) this._bindTexToRenderer(entry.spineMetalMap);
    if (entry.spineRoughMap) this._bindTexToRenderer(entry.spineRoughMap);
    const activeCover = entry.hdTex || entry.coverTex;
    this._bindTexToRenderer(activeCover);
    this._bindTexToRenderer(entry.backTex);

    if (ud.spineMat) {
      ud.spineMat.color.setHex(0xffffff);
      ud.spineMat.map = entry.spineMap;
      ud.spineMat.metalnessMap = entry.spineMetalMap || null;
      ud.spineMat.metalness = entry.spineMetalMap ? 0.58 : 0.08;
      ud.spineMat.roughnessMap = entry.spineRoughMap || null;
      ud.spineMat.roughness = entry.spineRoughMap ? 0.34 : 0.72;
      ud.spineMat.needsUpdate = true;
    }
    if (ud.coverMat) {
      ud.coverMat.color.setHex(0xffffff);
      ud.coverMat.map = activeCover;
      ud.coverMat.needsUpdate = true;
    }
    if (ud.backMat) {
      ud.backMat.color.setHex(0xffffff);
      ud.backMat.map = entry.backTex;
      ud.backMat.needsUpdate = true;
    }
    if (entry.spineColor && entry.spineColor !== fallbackColor) {
      const sideMat = this._getPooledSideMat(entry.spineColor, isClassic);
      if (ud.frontBoard) ud.frontBoard.material = [ud.coverMat, sideMat, sideMat, sideMat, sideMat, sideMat];
      if (ud.backBoard) ud.backBoard.material = [sideMat, ud.backMat, sideMat, sideMat, sideMat, sideMat];
      if (ud.ribs && ud.ribs.length) {
        const ribMat = this._getPooledRibMat(entry.spineColor);
        for (let i = 0; i < ud.ribs.length; i++) ud.ribs[i].material = ribMat;
      }
      if (ud.headbands && ud.headbands.length) {
        const hbMat = this._getPooledHeadbandMat(entry.spineColor);
        for (let i = 0; i < ud.headbands.length; i++) ud.headbands[i].material = hbMat;
      }
    }
    return true;
  }

  _processBookTexQueue() {
    if (!this._texStreamQueue.length || !this.active) return;
    const t0 = performance.now();
    let count = 0;
    const MAX_PER_FRAME = 3;
    const MAX_MS = 4.0;
    while (this._texStreamQueue.length > 0 && count < MAX_PER_FRAME && (performance.now() - t0) < MAX_MS) {
      const job = this._texStreamQueue.shift();
      if (!job || job.painted || job.seq !== this._mountSeq) continue;
      if (this._paintBookJob(job)) count++;
    }
  }

  buildRealBooks() {
    const byId = new Map(this.books.map((b) => [b.id, b]));
    const savedPlacements = (this.settings.shelf_placements && typeof this.settings.shelf_placements === "object")
      ? this.settings.shelf_placements
      : {};
    const seriesColorMap = new Map();
    let sIdx = 0;
    for (const bk of this.books) {
      const ser = (bk.series || "").trim().toLowerCase();
      if (ser && !seriesColorMap.has(ser)) {
        seriesColorMap.set(ser, SERIES_PALETTE[sIdx % SERIES_PALETTE.length]);
        sIdx++;
      }
    }

    const seq = this._mountSeq;
    for (const sd of this.shelfDefs) {
      const items = sd.items.map((id) => byId.get(id)).filter(Boolean);
      if (!items.length) continue;

      const maxH = sd.h * 0.84;
      const minH = sd.h * 0.68;
      const anySavedOnShelf = items.some((bk) => Boolean(savedPlacements[bk.id]));

      const rawTotal = items.reduce((acc, bk) => {
        const pages = Math.max(80, Math.min(900, Number(bk.total_pages) || 280));
        return acc + Math.max(0.13, Math.min(0.24, 0.12 + pages / 4800)) + 0.014;
      }, 0);
      const squeeze = rawTotal > (sd.w - 0.06) ? ((sd.w - 0.06) / rawTotal) : 1.0;

      // Clean default layout: upright rows + optional neat 2-book horizontal stack on right (NO clipping lone face-out!)
      let flatStackStartIdx = -1;
      if (!anySavedOnShelf && items.length >= 4 && items.length <= 7) {
        const standEst = items.slice(0, -2).reduce((acc, bk) => {
          const pages = Math.max(80, Math.min(900, Number(bk.total_pages) || 280));
          return acc + Math.max(0.10, Math.min(0.24, (0.12 + pages / 4800) * squeeze)) + 0.014 * squeeze;
        }, 0);
        if (sd.w - standEst >= maxH + 0.14) {
          flatStackStartIdx = items.length - 2;
        }
      }

      let xCursor = sd.x0 + 0.03;
      let flatStackY = 0.0;

      items.forEach((bk, slotIdx) => {
        const serKey = (bk.series || "").trim().toLowerCase();
        const isSeries = Boolean(serKey);
        const hSeed = hashStr(bk.id);
        const fallbackColor = isSeries
          ? seriesColorMap.get(serKey)
          : (bk.cover_color && /^#[0-9a-f]{6}$/i.test(bk.cover_color)
              ? bk.cover_color
              : SERIES_PALETTE[hSeed % SERIES_PALETTE.length]);

        const bookH = Math.min(maxH, isSeries ? (sd.h * 0.79) : (minH + ((hSeed % 13) / 13) * (maxH - minH)));
        const pages = Math.max(80, Math.min(900, Number(bk.total_pages) || 280));
        const bookThick = Math.max(0.10, Math.min(0.24, (0.12 + pages / 4800) * squeeze));
        const bookDepth = Math.min(0.60, bookH * 0.62);
        const serNum = bk.series_index ? String(bk.series_index) : "";
        const isClassic = isSeries || (hSeed % 3 === 0);

        const built = this.createBookGroup(
          bk, fallbackColor, bookThick, bookH, bookDepth, isClassic, serNum
        );
        const { group, coverMat, spineMat, backMat, rimMat, shadowMesh, frontBoard, backBoard, ribs, headbands, cacheKey, hasCachedTex } = built;

        const dimObj = { bookThick, bookH, bookDepth };
        const pl = savedPlacements[bk.id];

        let pose = "stand";
        let yaw = 0;
        let pitch = 0;
        let roll = 0;
        let stackY = 0;
        let homeX = xCursor + bookThick * 0.5;
        let homeZ = sd.zCenter + ((hSeed % 9) / 9 - 0.5) * 0.03;

        if (pl && typeof pl === "object") {
          pose = (pl.pose === "flat" || pl.pose === "face") ? pl.pose : "stand";
          yaw = Number.isFinite(pl.yaw) ? pl.yaw : 0;
          pitch = Number.isFinite(pl.pitch) ? pl.pitch : 0;
          roll = Number.isFinite(pl.roll) ? pl.roll : (pose === "flat" ? Math.PI * 0.5 : 0);
          if (Math.abs(roll) > 0.65) { pose = "flat"; roll = Math.PI * 0.5; }
          stackY = Number.isFinite(pl.stack_y) ? Math.max(0, pl.stack_y) : 0;
          const xn = Number.isFinite(pl.x_norm) ? Math.max(0, Math.min(1, pl.x_norm)) : 0.25;
          homeX = sd.x0 + xn * sd.w;
          homeZ = sd.zCenter + (Number.isFinite(pl.z_off) ? Math.max(-0.18, Math.min(0.18, pl.z_off)) : 0);
        } else if (flatStackStartIdx >= 0 && slotIdx >= flatStackStartIdx) {
          pose = "flat";
          roll = Math.PI * 0.5;
          yaw = (slotIdx - flatStackStartIdx) * 0.04;
          pitch = 0;
          stackY = flatStackY;
          flatStackY += bookThick;
          homeX = sd.x1 - bookH * 0.5 - 0.05;
          homeZ = sd.zCenter + 0.02;
        } else {
          const isLastStand = (flatStackStartIdx === -1 && slotIdx === items.length - 1 && items.length >= 2 && items.length <= 5);
          if (isLastStand && (xCursor + bookThick + 0.16 < sd.x1)) {
            roll = -0.075;
            const fpLean = this._computeBookFootprint(dimObj, 0, roll, "stand");
            homeX = xCursor + fpLean.wEff * 0.5 + 0.015;
            xCursor += fpLean.wEff + 0.02;
          } else {
            homeX = xCursor + bookThick * 0.5;
            xCursor += bookThick + 0.014 * squeeze;
          }
        }

        const clamped = this._clampBookToShelf(sd, dimObj, homeX, homeZ, yaw, roll, pose);
        homeX = clamped.x;
        homeZ = clamped.z;
        const maxStack = Math.max(0, sd.h - clamped.fp.hEff - 0.02);
        stackY = Math.min(maxStack, Math.max(0, stackY));
        const homeY = sd.y + stackY + clamped.fp.hEff * 0.5;
        const homeRot = new THREE.Euler(pitch, yaw, roll);

        group.position.set(homeX, homeY, homeZ);
        group.rotation.copy(homeRot);
        if (shadowMesh) shadowMesh.visible = (pose !== "flat" && stackY < 0.01);

        const texJob = hasCachedTex ? null : {
          seq,
          bk,
          group,
          cacheKey,
          fallbackColor,
          isClassic,
          serNum,
          img: null,
          fetched: !bk.has_cover,
          painted: false,
        };

        group.userData = {
          bookId: bk.id,
          book: bk,
          shelfId: sd.id,
          shelfIdx: sd.idx,
          slotIdx,
          rawBookThick: bookThick,
          rawBookH: bookH,
          rawBookDepth: bookDepth,
          baseScale: 1.0,
          bookThick,
          bookH,
          bookDepth,
          pose,
          yaw,
          pitch,
          roll,
          stackY,
          homePos: new THREE.Vector3(homeX, homeY, homeZ),
          targetPos: new THREE.Vector3(homeX, homeY, homeZ),
          homeRot: homeRot.clone(),
          targetRot: homeRot.clone(),
          phys: {
            x: homeX,
            y: homeY,
            z: homeZ,
            vx: 0,
            vy: 0,
            settling: false,
            landedSoundPlayed: true,
          },
          rimMat,
          coverMat,
          spineMat,
          backMat,
          shadowMesh,
          frontBoard,
          backBoard,
          ribs,
          headbands,
          cacheKey,
          isClassic,
          serNum,
          _texJob: texJob,
        };

        this.booksGroup.add(group);
        this.bookMeshes.push(group);
        this.bookById.set(bk.id, group);

        if (texJob) {
          this._enqueueBookTexJob(texJob);
        }
      });

      this._resolveShelfCollisions(sd, null);
    }
    this._wakePhysics();
    this._markShadowsDirty();
  }

  _getBooksOnShelf(shelfId) {
    const out = [];
    for (let i = 0; i < this.bookMeshes.length; i++) {
      const grp = this.bookMeshes[i];
      if (grp.userData && grp.userData.shelfId === shelfId && grp !== this.takenBook) {
        out.push(grp);
      }
    }
    return out;
  }

  _computeSupportY(sd, grp, candX) {
    const ud = grp.userData;
    const fp = this._computeBookFootprint(ud, ud.yaw, ud.roll, ud.pose);
    let supportY = sd.y;
    const myMinX = candX - fp.wEff * 0.42;
    const myMaxX = candX + fp.wEff * 0.42;
    for (let i = 0; i < this.bookMeshes.length; i++) {
      const other = this.bookMeshes[i];
      if (other === grp || other === this.takenBook) continue;
      const oud = other.userData;
      if (!oud || oud.shelfId !== sd.id) continue;
      if (this.dragState && this.dragState.mesh === other) continue;
      const ofp = this._computeBookFootprint(oud, oud.yaw, oud.roll, oud.pose);
      if (!ofp.isFlat) continue;
      const ox = oud.phys ? oud.phys.x : oud.homePos.x;
      const oy = oud.phys ? oud.phys.y : oud.homePos.y;
      const oTop = oy + ofp.hEff * 0.5;
      const curY = ud.phys ? ud.phys.y : ud.homePos.y;
      if (oTop > curY + fp.hEff * 0.55) continue;
      const oMinX = ox - ofp.wEff * 0.45;
      const oMaxX = ox + ofp.wEff * 0.45;
      if (myMaxX > oMinX && myMinX < oMaxX) {
        if (oTop > supportY && (oTop + fp.hEff <= sd.yTop - 0.02)) {
          supportY = oTop;
        }
      }
    }
    return supportY;
  }

  _resolveShelfCollisions(sd, anchorGrp) {
    const list = this._getBooksOnShelf(sd.id);
    if (!list.length) return;
    list.sort((a, b) => a.userData.phys.x - b.userData.phys.x);

    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < list.length; i++) {
        const A = list[i];
        const aUd = A.userData;
        const aFp = this._computeBookFootprint(aUd, aUd.yaw, aUd.roll, aUd.pose);
        const aY = aUd.phys.y;
        const aMinY = aY - aFp.hEff * 0.46;
        const aMaxY = aY + aFp.hEff * 0.46;

        for (let j = i + 1; j < list.length; j++) {
          const B = list[j];
          const bUd = B.userData;
          const bFp = this._computeBookFootprint(bUd, bUd.yaw, bUd.roll, bUd.pose);
          const bY = bUd.phys.y;
          const bMinY = bY - bFp.hEff * 0.46;
          const bMaxY = bY + bFp.hEff * 0.46;
          if (aMaxY <= bMinY || bMaxY <= aMinY) continue;

          const minGap = (aFp.wEff + bFp.wEff) * 0.5 + 0.012;
          const dx = bUd.phys.x - aUd.phys.x;
          const absDx = Math.abs(dx);
          if (absDx < minGap) {
            const push = (minGap - absDx) + 0.002;
            const dir = dx >= 0 ? 1 : -1;
            const wA = (A === anchorGrp) ? 0.15 : ((B === anchorGrp) ? 0.85 : 0.5);
            const wB = 1.0 - wA;
            aUd.phys.x -= dir * push * wA;
            bUd.phys.x += dir * push * wB;
          }
        }
      }

      for (let i = 0; i < list.length; i++) {
        const G = list[i];
        const ud = G.userData;
        const cl = this._clampBookToShelf(sd, ud, ud.phys.x, ud.phys.z, ud.yaw, ud.roll, ud.pose);
        ud.phys.x = cl.x;
        ud.phys.z = cl.z;
        ud.homePos.set(cl.x, ud.phys.y, cl.z);
      }
    }
  }

  _wakeShelfStackAbove(sd) {
    const list = this._getBooksOnShelf(sd.id);
    for (let i = 0; i < list.length; i++) {
      const ud = list[i].userData;
      if (ud.stackY > 0.005 || ud.phys.y > sd.y + ud.bookH * 0.52) {
        ud.phys.settling = true;
      }
    }
    this._wakePhysics();
  }

  stepBookPhysics(dt) {
    if (!this._physicsDirty || !this.bookMeshes.length || !this.shelfDefs.length) return;
    const touchedShelves = new Set();
    let settlingCount = 0;

    for (let i = 0; i < this.bookMeshes.length; i++) {
      const grp = this.bookMeshes[i];
      const ud = grp.userData;
      if (!ud || !ud.phys) continue;
      if (grp === this.takenBook || (this.dragState && this.dragState.mesh === grp)) continue;
      const sd = this._resolveShelfById(ud.shelfId);
      if (!sd) continue;

      if (ud.pose === "flat" || Math.abs(ud.roll) > 0.65) {
        ud.pose = "flat";
        ud.roll = Math.PI * 0.5;
        ud.homeRot.set(ud.pitch, ud.yaw, ud.roll);
      }

      const cl = this._clampBookToShelf(sd, ud, ud.phys.x, ud.phys.z, ud.yaw, ud.roll, ud.pose);
      ud.phys.x = cl.x;
      ud.phys.z = cl.z;
      const fp = cl.fp;
      const supportY = this._computeSupportY(sd, grp, ud.phys.x);
      const restY = Math.min(sd.yTop - fp.hEff * 0.5 - 0.02, supportY + fp.hEff * 0.5);

      if (ud.phys.settling || Math.abs(ud.phys.y - restY) > 0.004) {
        ud.phys.settling = true;
        ud.phys.vy -= 15.5 * dt;
        ud.phys.y += ud.phys.vy * dt;
        if (ud.phys.y <= restY) {
          ud.phys.y = restY;
          if (!ud.phys.landedSoundPlayed && Math.abs(ud.phys.vy) > 0.45) {
            ud.phys.landedSoundPlayed = true;
            if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
          }
          if (Math.abs(ud.phys.vy) > 0.42) {
            ud.phys.vy = -ud.phys.vy * 0.22;
          } else {
            ud.phys.vy = 0;
            ud.phys.settling = false;
          }
        }
        if (ud.phys.settling) settlingCount++;
        ud.stackY = Math.max(0, restY - fp.hEff * 0.5 - sd.y);
        ud.homePos.set(ud.phys.x, ud.phys.y, ud.phys.z);
        touchedShelves.add(sd);
      } else {
        ud.phys.y = restY;
        ud.stackY = Math.max(0, restY - fp.hEff * 0.5 - sd.y);
        ud.homePos.set(ud.phys.x, restY, ud.phys.z);
      }

      if (ud.shadowMesh) {
        ud.shadowMesh.visible = (ud.pose !== "flat" && ud.stackY < 0.01 && !ud.phys.settling);
      }
    }

    if (touchedShelves.size > 0) {
      for (const sd of touchedShelves) {
        this._resolveShelfCollisions(sd, null);
      }
      this._markShadowsDirty();
    }

    if (settlingCount === 0) {
      this._physicsDirty = false;
    }
  }

  _persistBookPlacements(immediate = false) {
    const commit = () => {
      this._savePlaceTimer = 0;
      const slots = {};
      const placements = {};
      for (const sd of this.shelfDefs) slots[sd.id] = [];

      const sorted = this.bookMeshes.slice().sort((a, b) => a.userData.homePos.x - b.userData.homePos.x);
      for (const grp of sorted) {
        const ud = grp.userData;
        const sd = this._resolveShelfById(ud.shelfId) || this.shelfDefs[0];
        if (!sd) continue;
        if (!slots[sd.id]) slots[sd.id] = [];
        slots[sd.id].push(ud.bookId);
        const xNorm = Math.max(0, Math.min(1, (ud.homePos.x - sd.x0) / Math.max(0.01, sd.w)));
        const zOff = Math.max(-0.20, Math.min(0.20, ud.homePos.z - sd.zCenter));
        placements[ud.bookId] = {
          shelf_id: sd.idx,
          x_norm: Number(xNorm.toFixed(4)),
          z_off: Number(zOff.toFixed(4)),
          yaw: Number((ud.yaw || 0).toFixed(4)),
          pitch: Number((ud.pitch || 0).toFixed(4)),
          roll: Number((ud.roll || 0).toFixed(4)),
          pose: ud.pose || "stand",
          stack_y: Number(Math.max(0, ud.stackY || 0).toFixed(4)),
        };
      }
      for (const sd of this.shelfDefs) sd.items = slots[sd.id] || [];
      this.settings.shelf_mode = "custom";
      this.settings.shelf_slots = slots;
      this.settings.shelf_placements = placements;
      if (this.app) {
        this.app.updateSanctuarySettings({
          shelf_mode: "custom",
          shelf_slots: slots,
          shelf_placements: placements,
        }, true);
      }
    };
    if (this._savePlaceTimer) { clearTimeout(this._savePlaceTimer); this._savePlaceTimer = 0; }
    if (immediate) commit();
    else this._savePlaceTimer = setTimeout(commit, 180);
  }

  _rotateBookYaw(grp, deltaYaw) {
    if (!grp || !grp.userData) return;
    if (grp === this.takenBook) {
      this.takenRotY += deltaYaw;
      return;
    }
    const ud = grp.userData;
    const sd = this._resolveShelfById(ud.shelfId);
    if (!sd) return;
    const nextYaw = Math.max(-Math.PI * 0.5, Math.min(Math.PI * 0.5, (ud.yaw || 0) + deltaYaw));
    ud.yaw = nextYaw;
    if (ud.pose !== "flat") {
      ud.pose = Math.abs(nextYaw) > 0.75 ? "face" : "stand";
    }
    const cl = this._clampBookToShelf(sd, ud, ud.phys.x, ud.phys.z, ud.yaw, ud.roll, ud.pose);
    ud.phys.x = cl.x;
    ud.phys.z = cl.z;
    ud.homePos.set(cl.x, ud.phys.y, cl.z);
    ud.homeRot.set(ud.pitch, ud.yaw, ud.roll);
    this._resolveShelfCollisions(sd, grp);
    this._wakePhysics();
    this._markShadowsDirty();
    this._persistBookPlacements(false);
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookHover();
  }

  _cycleBookPose(grp) {
    if (!grp || !grp.userData || grp === this.takenBook) return;
    const ud = grp.userData;
    const sd = this._resolveShelfById(ud.shelfId);
    if (!sd) return;
    const prevFlat = ud.pose === "flat";
    if (ud.pose === "stand") {
      ud.pose = "face";
      ud.yaw = -Math.PI * 0.5 + 0.24;
      ud.pitch = -0.04;
      ud.roll = 0;
    } else if (ud.pose === "face") {
      ud.pose = "flat";
      ud.yaw = 0;
      ud.pitch = 0;
      ud.roll = Math.PI * 0.5;
    } else {
      ud.pose = "stand";
      ud.yaw = 0;
      ud.pitch = 0;
      ud.roll = 0;
    }
    const cl = this._clampBookToShelf(sd, ud, ud.phys.x, ud.phys.z, ud.yaw, ud.roll, ud.pose);
    ud.phys.x = cl.x;
    ud.phys.z = cl.z;
    ud.phys.settling = true;
    ud.phys.vy = -0.25;
    ud.phys.landedSoundPlayed = false;
    ud.homeRot.set(ud.pitch, ud.yaw, ud.roll);
    ud.homePos.set(cl.x, ud.phys.y, cl.z);
    if (prevFlat) this._wakeShelfStackAbove(sd);
    this._resolveShelfCollisions(sd, grp);
    this._wakePhysics();
    this._markShadowsDirty();
    this._persistBookPlacements(true);
    this._showMiniBar(grp);
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
  }

  _toggleBookLayFlat(grp) {
    if (!grp || !grp.userData || grp === this.takenBook) return;
    const ud = grp.userData;
    const sd = this._resolveShelfById(ud.shelfId);
    if (!sd) return;
    const wasFlat = ud.pose === "flat";
    if (wasFlat) {
      ud.pose = "stand";
      ud.yaw = 0;
      ud.pitch = 0;
      ud.roll = 0;
    } else {
      ud.pose = "flat";
      ud.yaw = 0;
      ud.pitch = 0;
      ud.roll = Math.PI * 0.5;
    }
    const cl = this._clampBookToShelf(sd, ud, ud.phys.x, ud.phys.z, ud.yaw, ud.roll, ud.pose);
    ud.phys.x = cl.x;
    ud.phys.z = cl.z;
    ud.phys.settling = true;
    ud.phys.vy = -0.25;
    ud.phys.landedSoundPlayed = false;
    ud.homeRot.set(ud.pitch, ud.yaw, ud.roll);
    ud.homePos.set(cl.x, ud.phys.y, cl.z);
    if (wasFlat) this._wakeShelfStackAbove(sd);
    this._resolveShelfCollisions(sd, grp);
    this._wakePhysics();
    this._markShadowsDirty();
    this._persistBookPlacements(true);
    this._showMiniBar(grp);
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
  }

  _getSignatureParrotPhrases() {
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio;
    const lang = this._getUiLang();
    if (audio && typeof audio.getSignatureParrotPhrases === "function") {
      const list = audio.getSignatureParrotPhrases(lang);
      if (Array.isArray(list) && list.length) return list;
    }
    return [];
  }

  _getRandomParrotPhrase(breed) {
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio;
    const lang = this._getUiLang();
    const br = breed || this.settings.pet_breed || "macaw";
    if (audio && typeof audio.getParrotPhrase === "function") {
      return audio.getParrotPhrase(lang, br);
    }
    return this.tf("sanc_parrot_default_phrase", "Привет! Приятного чтения!");
  }

  _speakParrotPhrase(rawText, extraOpts = null) {
    const breed = this.settings.pet_breed || "macaw";
    const lang = this._getUiLang();
    const txt = String(rawText || "").trim() || this._getRandomParrotPhrase(breed);
    const audio = window.STORM_SANCTUARY_AUDIO || window.StormSanctuaryAudio;
    if (audio && typeof audio.unlock === "function") {
      audio.unlock({
        enabled: this.settings.sound_enabled !== false,
        fire: this.settings.light_fire !== false,
        windowMode: this.settings.light_window || "warm",
        weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
        volume: Number(this.settings.ambient_volume ?? 0.55),
      });
    }
    const actor = this.petActor || this.petRig;
    const hasMemoryClip = Boolean(extraOpts && (extraOpts.memoryId || extraOpts.memoryAudioBuffer));
    if (hasMemoryClip && audio && typeof audio.speakParrot === "function") {
      // Exact memory voice clip playback through ParrotSyrinxDSP + synchronized 3D parrot beak/bubble!
      if (actor && actor.species === "parrot" && actor.state !== "gone" && actor.state !== "leaving") {
        actor.isSpeaking = true;
        actor._sawLiveRms = false;
        actor.currentSpeechText = txt;
        actor.talkPhase = 0.0;
        actor.speechBubbleFadeTimer = 0.0;
        actor.speechBubbleTargetOpacity = 1.0;
        actor.idleState = "head_bob";
        actor.idleTimer = Math.max(actor.idleTimer || 0, 2.8);
        if (typeof actor._showSpeechBubble === "function") actor._showSpeechBubble(txt, false);
      }
      audio.speakParrot(txt, {
        breed,
        lang,
        memoryId: extraOpts.memoryId || null,
        memoryAudioBuffer: extraOpts.memoryAudioBuffer || null,
        onEnd: () => {
          if (actor) {
            actor.isSpeaking = false;
            actor.speechBubbleFadeTimer = 0.85;
          }
        },
      });
    } else if (actor && typeof actor.speak === "function") {
      actor.speak(txt, { breed, lang });
    } else {
      if (audio && typeof audio.speakParrot === "function") {
        audio.speakParrot(txt, { breed, lang });
      } else if (audio && typeof audio.playPetVoice === "function") {
        audio.playPetVoice("parrot", breed, 1.0);
      }
      if (actor && typeof actor.triggerAlert === "function") {
        actor.triggerAlert(0.65);
      }
    }
    const own3dBubble = actor && (actor.speechBubbleSprite || actor.speechSprite);
    const hasOwn3dBubble = Boolean(own3dBubble && own3dBubble.visible);
    if (!hasOwn3dBubble) {
      this._showParrotBubble(txt);
    } else if (this.parrotBubbleEl) {
      this.parrotBubbleEl.classList.add("hidden");
    }
  }

  _showParrotBubble(text) {
    if (!this.parrotBubbleEl || !text) return;
    if (this._parrotBubbleTimer) { clearTimeout(this._parrotBubbleTimer); this._parrotBubbleTimer = 0; }
    this.parrotBubbleEl.textContent = `"${text}"`;
    this.parrotBubbleEl.classList.remove("hidden");
    this._parrotBubbleSize.w = Math.max(120, this.parrotBubbleEl.offsetWidth || 180);
    this._parrotBubbleSize.h = Math.max(30, this.parrotBubbleEl.offsetHeight || 34);
    this._lastParrotBubblePos.x = -9999;
    this._lastParrotBubblePos.y = -9999;
    this._positionParrotBubble();
    this._parrotBubbleTimer = setTimeout(() => {
      this._parrotBubbleTimer = 0;
      if (this.parrotBubbleEl) this.parrotBubbleEl.classList.add("hidden");
    }, 3600);
  }

  _positionParrotBubble() {
    if (!this.parrotBubbleEl || this.parrotBubbleEl.classList.contains("hidden") || !this.petRig || !this.camera || !this.container) return;
    if (this.viewMode === "window" || this.petRig.state === "gone") {
      this.parrotBubbleEl.classList.add("hidden");
      return;
    }
    const rect = this._cachedRect;
    const px = Number.isFinite(this.petRig.x) ? this.petRig.x : this.petRig.group.position.x;
    const py = (Number.isFinite(this.petRig.y) ? this.petRig.y : this.petRig.group.position.y) + (this.petRig.size || 1.4) * 0.92;
    const pz = Number.isFinite(this.petRig.z) ? this.petRig.z : this.petRig.group.position.z;
    this._tmpProjVec.set(px, py, pz);
    this._tmpProjVec.project(this.camera);
    const sx = (this._tmpProjVec.x * 0.5 + 0.5) * rect.width;
    const sy = (-this._tmpProjVec.y * 0.5 + 0.5) * rect.height;
    const bw = this._parrotBubbleSize.w || 180;
    const bh = this._parrotBubbleSize.h || 34;
    const tx = Math.max(12, Math.min(rect.width - bw - 12, sx - bw * 0.5));
    const ty = Math.max(58, Math.min(rect.height - bh - 56, sy - bh - 8));
    if (Math.abs(tx - this._lastParrotBubblePos.x) >= 0.5 || Math.abs(ty - this._lastParrotBubblePos.y) >= 0.5) {
      this._lastParrotBubblePos.x = tx;
      this._lastParrotBubblePos.y = ty;
      this.parrotBubbleEl.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    }
  }

  _resetShelfArrangement() {
    this.settings.shelf_mode = "auto";
    this.settings.shelf_slots = {};
    this.settings.shelf_placements = {};
    this._hideMiniBar();
    this.selectedBook = null;
    this.rebuildScene();
    this.renderHud();
    if (this.app) {
      this.app.updateSanctuarySettings({
        shelf_mode: "auto",
        shelf_slots: {},
        shelf_placements: {},
      }, true);
    }
  }

  _openShelfBook(grp) {
    if (!grp || !grp.userData || !this.app) return;
    const bk = grp.userData.book;
    if (this.app.openSanctuaryBook) this.app.openSanctuaryBook(bk);
    else this.app.openBook(bk.id);
  }

  _showMiniBar(grp) {
    if (!this.miniBarEl || !grp || !grp.userData || this.viewMode === "window" || this.takenBook) return;
    if (this._miniBarHideTimer) { clearTimeout(this._miniBarHideTimer); this._miniBarHideTimer = 0; }
    this._miniBarBook = grp;
    const ud = grp.userData;
    const poseLbl = ud.pose === "flat"
      ? this.tf("sanc_pose_stand", "Стоя")
      : (ud.pose === "face" ? this.tf("sanc_pose_flat", "Лёжа") : this.tf("sanc_pose_toggle", "Лёжа / Стоя"));
    this.miniBarEl.innerHTML = `
      <button type="button" class="sanc-btn" data-mb="rotL" title="${this.esc(this.tf("sanc_rot_left", "Повернуть влево (Q)"))}">↺</button>
      <button type="button" class="sanc-btn" data-mb="rotR" title="${this.esc(this.tf("sanc_rot_right", "Повернуть вправо (E)"))}">↻</button>
      <button type="button" class="sanc-btn" data-mb="pose" title="${this.esc(this.tf("sanc_pose_hint", "Сменить положение (R / L)"))}">${this.esc(poseLbl)}</button>
      <button type="button" class="sanc-btn" data-mb="open" title="${this.esc(this.tf("sanc_btn_read", "Открыть книгу"))}">${this.esc(this.tf("sanc_open_book_btn", "Открыть книгу"))}</button>
      <button type="button" class="sanc-btn" data-mb="reset" title="${this.esc(this.tf("sanc_arrange_auto", "Сброс расстановки"))}">${this.esc(this.tf("sanc_reset_layout", "Сброс расстановки"))}</button>
    `;
    this.miniBarEl.querySelectorAll("[data-mb]").forEach((btn) => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const act = btn.dataset.mb;
        const target = this._miniBarBook;
        if (!target) return;
        if (act === "rotL") this._rotateBookYaw(target, -0.26);
        else if (act === "rotR") this._rotateBookYaw(target, 0.26);
        else if (act === "pose") this._cycleBookPose(target);
        else if (act === "open") this._openShelfBook(target);
        else if (act === "reset") this._resetShelfArrangement();
      };
    });
    this.miniBarEl.classList.remove("hidden");
    this._miniBarSize.w = Math.max(240, this.miniBarEl.offsetWidth || 320);
    this._miniBarSize.h = Math.max(36, this.miniBarEl.offsetHeight || 38);
    this._lastMiniBarPos.x = -9999;
    this._lastMiniBarPos.y = -9999;
    this._positionMiniBar();
  }

  _positionMiniBar() {
    if (!this.miniBarEl || this.miniBarEl.classList.contains("hidden") || !this._miniBarBook || !this.camera || !this.container) return;
    const rect = this._cachedRect;
    const ud = this._miniBarBook.userData;
    this._tmpProjVec.copy(this._miniBarBook.position);
    this._tmpProjVec.y += (ud.pose === "flat" ? ud.bookThick : ud.bookH) * 0.5 + 0.14;
    this._tmpProjVec.project(this.camera);
    const sx = (this._tmpProjVec.x * 0.5 + 0.5) * rect.width;
    const sy = (-this._tmpProjVec.y * 0.5 + 0.5) * rect.height;
    const bw = this._miniBarSize.w || 320;
    const bh = this._miniBarSize.h || 38;
    const tx = Math.max(12, Math.min(rect.width - bw - 12, sx - bw * 0.5));
    const ty = Math.max(62, Math.min(rect.height - bh - 56, sy - bh - 8));
    if (Math.abs(tx - this._lastMiniBarPos.x) >= 0.5 || Math.abs(ty - this._lastMiniBarPos.y) >= 0.5) {
      this._lastMiniBarPos.x = tx;
      this._lastMiniBarPos.y = ty;
      this.miniBarEl.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    }
  }

  _scheduleMiniBarHide(delay = 260) {
    if (this._miniBarHideTimer) clearTimeout(this._miniBarHideTimer);
    this._miniBarHideTimer = setTimeout(() => {
      this._miniBarHideTimer = 0;
      if (!this._miniBarHover && !this.hoveredBook && !this.selectedBook) {
        this._hideMiniBar();
      }
    }, delay);
  }

  _hideMiniBar() {
    if (this._miniBarHideTimer) { clearTimeout(this._miniBarHideTimer); this._miniBarHideTimer = 0; }
    this._miniBarBook = null;
    if (this.miniBarEl) this.miniBarEl.classList.add("hidden");
  }

  loadRealCover(bk, group, useHd = false, seq = this._mountSeq) {
    const ud = group && group.userData;
    const cacheKey = (ud && ud.cacheKey) || this._bookCacheKey(bk, Boolean(ud && ud.isClassic), (ud && ud.serNum) || "");
    const bookCache = getGlobalBookTexCache();
    const existing = bookCache.get(cacheKey);
    if (!useHd && existing && existing.hasRealCover && existing.coverTex) {
      if (ud && ud.coverMat) {
        ud.coverMat.color.setHex(0xffffff);
        ud.coverMat.map = this._bindTexToRenderer(existing.hdTex || existing.coverTex);
        ud.coverMat.needsUpdate = true;
      }
      return Promise.resolve(true);
    }
    if (useHd && existing && existing.hdTex) {
      if (ud && ud.coverMat) {
        ud.coverMat.color.setHex(0xffffff);
        ud.coverMat.map = this._bindTexToRenderer(existing.hdTex);
        ud.coverMat.needsUpdate = true;
      }
      return Promise.resolve(true);
    }

    const url = useHd ? `/api/cover-hd/${encodeURIComponent(bk.id)}` : `/api/cover/${encodeURIComponent(bk.id)}`;
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "same-origin";
      img.onload = () => {
        if (!this.active || seq !== this._mountSeq) { resolve(false); return; }
        if (!useHd && ud && ud._texJob && !ud._texJob.painted) {
          // Coalesce into single-paint job so spine + cover + back are painted ONCE!
          ud._texJob.img = img;
          ud._texJob.fetched = true;
          this._texStreamQueue.push(ud._texJob);
          resolve(true);
          return;
        }
        const W = useHd ? (this._isMobile ? 512 : 768) : (this._isMobile ? 192 : 384);
        const H = useHd ? (this._isMobile ? 768 : 1152) : (this._isMobile ? 384 : 512);
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const g = cv.getContext("2d");
        drawCoverFit(g, img, 0, 0, W, H);
        decoratePhysicalCover(g, W, H);

        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;

        const prev = bookCache.get(cacheKey);
        if (prev) {
          if (useHd) {
            if (prev.hdTex && prev.hdTex !== tex) prev.hdTex.dispose();
            prev.hdTex = tex;
          } else {
            if (prev.coverTex && prev.coverTex !== tex) prev.coverTex.dispose();
            prev.coverTex = tex;
            prev.hasRealCover = true;
          }
          this._putBookTexCache(cacheKey, prev);
        }
        if (ud && ud.coverMat) {
          ud.coverMat.color.setHex(0xffffff);
          ud.coverMat.map = this._bindTexToRenderer(tex);
          ud.coverMat.needsUpdate = true;
        }
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = url;
    });
    this._pendingLoads.push(p);
    return p;
  }

  animate() {
    if (!this.renderer || !this.scene || !this.camera) return;
    const nowPerf = performance.now();
    if (this._lastFrameTs > 0) this._updateAdaptiveDpr(nowPerf - this._lastFrameTs);
    this._lastFrameTs = nowPerf;

    // Frame-budgeted book texture streaming (<= 3 books/frame, <= 4ms/frame)
    this._processBookTexQueue();

    // Coalesced hover raycast (at most ONCE per RAF frame instead of per mousemove!)
    if (this._pointerDirty && !this.dragState && !this.panDrag && !this.inspectDrag) {
      this._pointerDirty = false;
      this._runHoverRaycast();
    }

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const wi = Math.max(0.1, Math.min(1.0, Number(this.settings.weather_intensity ?? 0.65)));
    const bright = Math.max(0.35, Math.min(1.5, Number(this.settings.light_level ?? 1.0)));

    // Storm lightning strictly outdoors!
    if (this.settings.light_window === "storm") {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningSeed = Math.random() * 100.0;
        this.lightningTimer = 4.2 + Math.random() * 5.8;
        if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playThunder();
        if (this.petRig && typeof this.petRig.triggerAlert === "function") this.petRig.triggerAlert(0.9);
      }
      if (this.lightningFlash > 0) this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.5);
    } else {
      this.lightningFlash = 0;
    }
    const pulse = this.lightningFlash > 0.7 || (this.lightningFlash > 0.34 && this.lightningFlash < 0.5) ? this.lightningFlash : this.lightningFlash * 0.15;

    // Lively flame oscillation for 3D candle flame mesh & pet warm bounce (ROOM_FRAG has its own rich firelight)
    const fireFlicker = 0.90 + 0.055 * Math.sin(t * 1.15) + 0.032 * Math.sin(t * 1.95 + 1.4) + 0.018 * Math.sin(t * 2.75 + 2.9);
    const candleFlicker = 0.92 + 0.045 * Math.sin(t * 1.35 + 0.7) + 0.025 * Math.sin(t * 2.45 + 2.1);
    // P1-403: Clamp 3D point-light modulation to subtle +-2.5% low-frequency warmth (eliminates spine foil shimmer!)
    const fireLightMod = 1.0 + 0.016 * Math.sin(t * 0.72) + 0.009 * Math.sin(t * 1.18 + 1.3);
    const candleLightMod = 1.0 + 0.015 * Math.sin(t * 0.85 + 0.7) + 0.008 * Math.sin(t * 1.32 + 2.0);

    // Smoothly lerp ALL 3 room light sources (Lamp, Fireplace, Candle) + hover highlight
    const lEase = 1.0 - Math.exp(-dt * 7.5);
    const tgtLamp = this.settings.light_lamp !== false ? 1.0 : 0.0;
    const tgtFire = this.settings.light_fire !== false ? 1.0 : 0.0;
    const tgtCandle = this._isCandleLit() ? 1.0 : 0.0;
    this._lampMix += (tgtLamp - this._lampMix) * lEase;
    this._fireMix += (tgtFire - this._fireMix) * lEase;
    this._candleMix += (tgtCandle - this._candleMix) * lEase;
    const tgtHover = this._hoverHotspot ? 1.0 : 0.0;
    this._hoverAmt += (tgtHover - this._hoverAmt) * (1.0 - Math.exp(-dt * 12.0));

    // Sync ROOM_FRAG shader uniforms with real 3D lights
    if (this.roomMat) {
      this.roomMat.uniforms.uTime.value = t;
      this.roomMat.uniforms.uLightning.value = pulse * wi;
      this.roomMat.uniforms.uLampOn.value = this._lampMix;
      this.roomMat.uniforms.uFireOn.value = this._fireMix;
      this.roomMat.uniforms.uCandleOn.value = this._candleMix;
      this.roomMat.uniforms.uHoverAmt.value = this._hoverAmt;
      this.roomMat.uniforms.uHoverUv.value.copy(this._hoverUv);
    }

    // Drive real 3D multi-source lights illuminating ALL 3D shelf books (zero foil shimmer!)
    if (this.lampPointLight) {
      this.lampPointLight.intensity = 12.5 * bright * this._lampMix;
    }
    if (this.firePointLight) {
      this.firePointLight.intensity = 15.0 * bright * this._fireMix * fireLightMod;
    }
    if (this.candlePointLight) {
      this.candlePointLight.intensity = 7.2 * bright * this._candleMix * candleLightMod;
    }
    if (this.keyLight && typeof this._baseKeyIntensity === "number") {
      this.keyLight.intensity = this._baseKeyIntensity + pulse * wi * 2.2;
    }

    // Animate 3D mantel candle flame & glow
    if (this.candleGroup) {
      this.candleGroup.visible = this.viewMode !== "window";
      const cSc = (this.candleUv && this.candleUv.scale) ? this.candleUv.scale : 1.0;
      if (this.candleFlameMesh) {
        const cVis = this._candleMix > 0.02;
        this.candleFlameMesh.visible = cVis;
        if (cVis) {
          const s = (0.45 + 0.55 * this._candleMix) * candleFlicker * cSc;
          this.candleFlameMesh.scale.set(s, s * (0.94 + 0.12 * Math.sin(t * 2.6)), s);
          this.candleFlameMesh.rotation.z = Math.sin(t * 1.8) * 0.08;
        }
      }
      if (this.candleBloomSprite) {
        const cVis = this._candleMix > 0.02;
        this.candleBloomSprite.visible = cVis;
        if (cVis) {
          this.candleBloomSprite.material.opacity = 0.68 * this._candleMix * candleFlicker;
          const bs = 0.76 * cSc * (0.65 + 0.35 * this._candleMix) * candleFlicker;
          this.candleBloomSprite.scale.set(bs, bs, 1);
        }
      }
      if (this.candleWaxMat) {
        this.candleWaxMat.emissiveIntensity = 0.28 * this._candleMix * candleFlicker;
      }
    }

    // Multi-layer window parallax linked to camera sway/peek
    const parScale = this.viewMode === "window" ? 0.028 : 0.015;
    const parX = -this.mouseNdc.x * parScale;
    const parY = -this.mouseNdc.y * parScale * 0.75;
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uTime.value = t;
      this.outdoorMat.uniforms.uLightning.value = pulse * wi;
      this.outdoorMat.uniforms.uParallax.value.set(parX, parY);
    }
    if (this.outdoorAtmoMat) {
      this.outdoorAtmoMat.uniforms.uTime.value = t;
      this.outdoorAtmoMat.uniforms.uLightning.value = pulse * wi;
      this.outdoorAtmoMat.uniforms.uParallax.value.set(parX * 1.9, parY * 1.9);
    }
    if (this.glassMat) {
      this.glassMat.uniforms.uTime.value = t;
      this.glassMat.uniforms.uLightning.value = pulse * wi;
    }
    if (this.lightningMat) {
      this.lightningMat.uniforms.uFlash.value = pulse * wi;
      this.lightningMat.uniforms.uSeed.value = this.lightningSeed;
    }

    // GPU-driven rising fireplace sparks (ZERO CPU per-particle loop!)
    if (this.hearthSparks) {
      this.hearthSparks.visible = this._fireMix > 0.02 && this.viewMode !== "window";
      if (this.hearthSparks.visible && this.hearthSparks.material && this.hearthSparks.material.uniforms) {
        this.hearthSparks.material.uniforms.uTime.value = t;
        this.hearthSparks.material.uniforms.uFireOn.value = this._fireMix;
      }
    }

    // GPU-driven floating study dust motes (ZERO CPU per-particle loop!)
    if (this.dustMotes) {
      this.dustMotes.visible = this.viewMode !== "window";
      if (this.dustMotes.visible && this.dustMotes.material && this.dustMotes.material.uniforms) {
        const winMode = this.settings.light_window || "warm";
        const sunBoost = (winMode === "sun" ? 1.35 : (winMode === "warm" ? 1.0 : (winMode === "night" ? 0.52 : 0.72))) * bright;
        this.dustMotes.material.uniforms.uTime.value = t;
        this.dustMotes.material.uniforms.uSunBoost.value = sunBoost;
      }
    }

    // GPU-driven outdoor weather precipitation STRICTLY behind window glass!
    if (this.weatherObj && this.weatherObj.material && this.weatherObj.material.uniforms) {
      const mode = this.settings.light_window;
      const u = this.weatherObj.material.uniforms;
      if (mode === "snow") {
        u.uTime.value = t * (0.65 + wi * 0.75);
      } else {
        u.uTime.value = t;
        if (u.uIntensity) u.uIntensity.value = wi;
      }
    }

    // Smooth camera glide + P0-404 zoom/pan interpolation in BOTH "room" and "window" views!
    const zEase = 1.0 - Math.exp(-dt * 11.0);
    this.zoom += (this.targetZoom - this.zoom) * zEase;
    if (Math.abs(this.targetZoom - this.zoom) < 0.0005) this.zoom = this.targetZoom;
    this.panX += (this.targetPanX - this.panX) * zEase;
    this.panY += (this.targetPanY - this.panY) * zEase;

    const clampedPan = this._clampPan(this.panX, this.panY, this.zoom);
    this.panX = clampedPan.x;
    this.panY = clampedPan.y;

    const swayScale = 1.0 / Math.max(1.0, this.zoom);
    let tCamX = clampedPan.x + this.mouseNdc.x * 0.11 * swayScale;
    let tCamY = clampedPan.y + this.mouseNdc.y * 0.07 * swayScale;
    let tCamZ = PLANE_Z + (this.baseCamZ - PLANE_Z) / Math.max(1.0, this.zoom);
    let tLookX = clampedPan.x;
    let tLookY = clampedPan.y;
    let tLookZ = PLANE_Z;

    if (this.viewMode === "window" && this.windowRect) {
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
      const wcx = ((this.windowRect.x0 + this.windowRect.x1) * 0.5 - 0.5) * this.W_room;
      const wcy = (0.5 - (this.windowRect.y0 + this.windowRect.y1) * 0.5) * this.H_room;
      const wSpanY = (this.windowRect.y1 - this.windowRect.y0) * this.H_room;
      const baseWinD = Math.max(3.6, (wSpanY * 0.58) / tanHalf);
      const zoomD = Math.max(1.85, baseWinD / Math.max(1.0, this.zoom));
      const visHalfH = zoomD * tanHalf;
      const visHalfW = visHalfH * (this.camera.aspect || ROOM_ASPECT);
      const minX = -this.W_room * 0.495 + visHalfW;
      const maxX = this.W_room * 0.495 - visHalfW;
      const minY = -this.H_room * 0.495 + visHalfH;
      const maxY = this.H_room * 0.495 - visHalfH;
      const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, wcx + clampedPan.x)) : 0;
      const clampedY = minY <= maxY ? Math.max(minY, Math.min(maxY, wcy + clampedPan.y)) : 0;
      tCamX = clampedX + this.mouseNdc.x * 0.06 * swayScale;
      tCamY = clampedY + this.mouseNdc.y * 0.05 * swayScale;
      tCamZ = PLANE_Z + zoomD;
      tLookX = clampedX; tLookY = clampedY; tLookZ = OUTDOOR_Z;
    }

    const cs = 1.0 - Math.exp(-dt * (this.panDrag || this._pinchState ? 18.0 : 8.5));
    this.camera.position.x += (tCamX - this.camera.position.x) * cs;
    this.camera.position.y += (tCamY - this.camera.position.y) * cs;
    this.camera.position.z += (tCamZ - this.camera.position.z) * cs;
    this._camLook.x += (tLookX - this._camLook.x) * cs;
    this._camLook.y += (tLookY - this._camLook.y) * cs;
    this._camLook.z += (tLookZ - this._camLook.z) * cs;
    this.camera.lookAt(this._camLook);

    // Step real-time shelf gravity, stacking, tipping & collision physics (sleeps at 0 CPU when settled!)
    this.stepBookPhysics(dt);

    // Animate all real 3D books + 360-degree lifted hero inspection (ZERO per-frame Vector3 allocs!)
    const sp = Math.min(1, dt * 11);
    const heroCamDist = Math.min(5.2, Math.max(2.3, (this.camera.position.z - PLANE_Z) * 0.42));
    const heroScaleRatio = heroCamDist / 5.2;
    let anyBookMoved = false;
    for (let i = 0; i < this.bookMeshes.length; i++) {
      const grp = this.bookMeshes[i];
      const ud = grp.userData;
      const isTaken = this.takenBook === grp;
      const isDragged = this.dragState && this.dragState.mesh === grp;
      const isHovered = !this.dragState && !isTaken && (this.hoveredBook === grp || this.selectedBook === grp) && this.viewMode === "room";

      if (isTaken) {
        const rawH = ud.rawBookH || ud.bookH || 1.0;
        const targetScale = (1.98 / Math.max(0.5, rawH)) * heroScaleRatio;
        this._tmpScaleVec.set(targetScale, targetScale, targetScale);
        grp.scale.lerp(this._tmpScaleVec, sp);
        ud.targetPos.set(
          this._camLook.x,
          this._camLook.y + 0.08 * heroScaleRatio + Math.sin(t * 1.1) * 0.02 * heroScaleRatio,
          this.camera.position.z - heroCamDist
        );
        ud.targetRot.set(this.takenRotX, this.takenRotY, 0);
        ud.rimMat.opacity += (0.0 - ud.rimMat.opacity) * sp;
        if (ud.shadowMesh) ud.shadowMesh.visible = false;
        anyBookMoved = true;
      } else {
        const bs = ud.baseScale || 1.0;
        this._tmpUnitVec.set(bs, bs, bs);
        if (Math.abs(grp.scale.x - bs) > 0.001) {
          grp.scale.lerp(this._tmpUnitVec, sp);
          anyBookMoved = true;
        }
        if (isDragged) {
          ud.rimMat.opacity += (0.32 - ud.rimMat.opacity) * sp;
          if (ud.shadowMesh) ud.shadowMesh.visible = false;
          anyBookMoved = true;
        } else if (isHovered && !ud.phys.settling) {
          ud.targetPos.set(ud.homePos.x, ud.homePos.y + (ud.pose === "flat" ? 0.025 : 0.04), Math.min(-0.14, ud.homePos.z + 0.16));
          ud.targetRot.set(ud.homeRot.x + 0.015, ud.homeRot.y + (ud.pose === "stand" ? 0.08 : 0.0), ud.homeRot.z);
          ud.rimMat.opacity += (0.18 - ud.rimMat.opacity) * sp;
        } else {
          ud.targetPos.copy(ud.homePos);
          ud.targetRot.copy(ud.homeRot);
          ud.rimMat.opacity += (0.0 - ud.rimMat.opacity) * sp;
        }
      }

      const posDelta =
        Math.abs(ud.targetPos.x - grp.position.x) +
        Math.abs(ud.targetPos.y - grp.position.y) +
        Math.abs(ud.targetPos.z - grp.position.z);
      const rotDelta =
        Math.abs(ud.targetRot.x - grp.rotation.x) +
        Math.abs(ud.targetRot.y - grp.rotation.y) +
        Math.abs(ud.targetRot.z - grp.rotation.z);
      if (posDelta > 0.0008 || rotDelta > 0.0008) {
        grp.position.lerp(ud.targetPos, isDragged ? 0.36 : (ud.phys.settling ? 0.45 : sp));
        grp.rotation.x += (ud.targetRot.x - grp.rotation.x) * sp;
        grp.rotation.y += (ud.targetRot.y - grp.rotation.y) * sp;
        grp.rotation.z += (ud.targetRot.z - grp.rotation.z) * sp;
        if (posDelta > 0.003 || rotDelta > 0.003) anyBookMoved = true;
      }
    }

    if (anyBookMoved || this._physicsDirty || this.dragState) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this._miniBarBook) this._positionMiniBar();
    this._positionParrotBubble();

    const showMix = this.takenBook ? 1.0 : 0.0;
    this.showcaseKey.position.set(this._camLook.x - 1.6, this._camLook.y + 1.4, this.camera.position.z - 1.2);
    this.showcaseKey.intensity += (showMix * 18 - this.showcaseKey.intensity) * Math.min(1, dt * 6);
    this.showcaseRim.position.set(this._camLook.x + 2.2, this._camLook.y + 0.8, this.camera.position.z - 6.0);
    this.showcaseRim.intensity += (showMix * 14 - this.showcaseRim.intensity) * Math.min(1, dt * 6);

    if (this.petRig) {
      const intDef = this.getInteriorDef();
      const isDark = isDarkHex(intDef.wall);
      const winMode = this.settings.light_window || "warm";
      const ambTint = winMode === "rain" ? "#c2d0e4"
        : (winMode === "storm" || winMode === "hail" ? "#a8bad6"
        : (winMode === "snow" ? "#d4e0f2"
        : (winMode === "night" ? "#8ca2c8" : "#efe0cc")));
      const winCol = (winMode === "rain" || winMode === "storm" || winMode === "hail") ? "#9ab8e2"
        : (winMode === "snow" ? "#dce8ff" : (winMode === "night" ? "#6c86b8" : "#ffe6bc"));
      const groundTint = intDef.roomKey === "scandi" ? "#c2ad92"
        : (intDef.roomKey === "gothic" ? "#56524b" : "#2c1b10");
      // Preallocated _petLightArg (zero per-frame GC allocation!)
      const pl = this._petLightArg;
      pl.ambientGain = (isDark ? 0.50 : 0.80) * bright;
      pl.ambientTint = ambTint;
      pl.fireColor = "#ff923a";
      pl.fireAmt = 0.05 + 0.89 * this._fireMix * fireFlicker;
      pl.fireDirX = 1.0;
      pl.winColor = winCol;
      pl.winAmt = (winMode === "sun" ? 0.44 : 0.30) + pulse * 0.48;
      pl.groundTint = groundTint;
      pl.contactAO = 0.44;
      pl.shadowColor = intDef.roomKey === "scandi" ? "#3a3228" : "#0e0804";
      pl.shadowOpacity = isDark ? 0.96 : 0.72;
      pl.reflOpacity = (intDef.roomKey === "scandi" || intDef.roomKey === "gothic") ? 0.0 : 0.14;
      this.petRig.setLighting(pl);
      const allowPetShow = this._firstFramePainted && this._petRevealCountdown <= 0;
      this.petRig.group.visible = allowPetShow && this.viewMode !== 'window' && this.petRig.state !== 'gone';
      if (this.floorPerch) {
        const showParrotPerch = this.petRig.species === 'parrot' && (this.settings.pet_enabled !== false || this.petRig.state === 'leaving');
        this.floorPerch.visible = allowPetShow && this.viewMode !== 'window' && showParrotPerch && this.petRig.state !== 'gone';
      }
      if (allowPetShow) {
        this.petRig.update(dt, t);
      }
    }
    if (this._firstFramePainted && this._petRevealCountdown > 0) {
      this._petRevealCountdown--;
    }
    if (this._firstFramePainted && this._envBuildPending) {
      this._envBuildPending = false;
      this._ensureEnvRT();
      if (this.envRT && this.scene) {
        const envDef = this.getInteriorDef();
        this.scene.environment = this.envRT.texture;
        this.scene.environmentIntensity = envDef.envIntensity;
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (!this._firstFramePainted && this.roomMat) {
      this._firstFramePainted = true;
      this._dismissInstantBackdrop();
    }
  }

  _runHoverRaycast() {
    const dom = this._domRef || (this.renderer && this.renderer.domElement);
    if (!this.camera || !dom) return;
    const cx = this._lastPointerClientX;
    const cy = this._lastPointerClientY;
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);

    if (this.takenBook) {
      this._hoverHotspot = null;
      dom.style.cursor = this._pickBook(this.raycaster) === this.takenBook ? "grab" : "default";
      this.hideTooltip();
      return;
    }

    if (this.viewMode === "window") {
      this._hoverHotspot = null;
      dom.style.cursor = this.targetZoom > 1.03 ? "grab" : "zoom-out";
      this.showHotspotTooltip("window", cx, cy);
      return;
    }

    if (this.petRig && typeof this.petRig.setCursorLook === "function") {
      this.raycaster.ray.intersectPlane(this.dragPlane, this._tmpHitPt);
      const distPet = Math.hypot(this._tmpHitPt.x - this.petRig.x, this._tmpHitPt.y - (this.petRig.y + 0.65));
      const near = Math.max(0, Math.min(1, 1.0 - (distPet - 0.55) / 2.2));
      this.petRig.setCursorLook(this.mouseNdc.x, this.mouseNdc.y, near);
    }
    if (this.petRig && this.petRig.hitTest(this.raycaster)) {
      this._hoverHotspot = null;
      dom.style.cursor = "pointer";
      this.showHotspotTooltip("pet", cx, cy);
      return;
    }

    const nextHover = this._pickBook(this.raycaster);
    if (nextHover !== this.hoveredBook) {
      this.hoveredBook = nextHover;
      if (nextHover) {
        if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookHover();
        this._showMiniBar(nextHover);
      } else if (!this.selectedBook) {
        this._scheduleMiniBarHide(280);
      }
    }
    if (nextHover) {
      this._hoverHotspot = null;
      dom.style.cursor = "grab";
      this.showTooltip(nextHover.userData.book, cx, cy);
      return;
    }

    const hs = this._hitRoomHotspot(this.raycaster);
    if (hs) {
      this._hoverHotspot = hs.id === "window" ? null : hs.id;
      this._hoverUv.set(hs.u, hs.vGL);
      dom.style.cursor = hs.id === "window" ? "zoom-in" : "pointer";
      this.showHotspotTooltip(hs.id, cx, cy);
    } else {
      this._hoverHotspot = null;
      const bounds = this._clampPan(this.targetPanX, this.targetPanY, this.targetZoom);
      dom.style.cursor = (this.targetZoom > 1.03 || bounds.maxPanX > 0.05) ? "grab" : "default";
      this.hideTooltip();
    }
  }

  _pickBook(rc) {
    const hits = rc.intersectObjects(this.hitProxies, false);
    return hits.length ? (hits[0].object.userData.ownerBook || null) : null;
  }

  _hitRoomHotspot(rc) {
    if (this.candleHitMesh && this.candleGroup && this.candleGroup.visible) {
      const cHits = rc.intersectObject(this.candleHitMesh, false);
      if (cHits.length) {
        return { id: "candle", u: this.candleUv.u, vGL: 1.0 - this.candleUv.v };
      }
    }
    if (!this.roomPlane || !this.roomMetaCur) return null;
    const hits = rc.intersectObject(this.roomPlane, false);
    if (!hits.length || !hits[0].uv) return null;
    const u = hits[0].uv.x;
    const yn = 1.0 - hits[0].uv.y;
    const meta = this.roomMetaCur;

    if (this.candleUv && Math.hypot((u - this.candleUv.u) * 1.78, yn - this.candleUv.v) <= 0.068) {
      return { id: "candle", u: this.candleUv.u, vGL: 1.0 - this.candleUv.v };
    }
    if (meta.lamp && Math.hypot((u - meta.lamp.cx) * 1.78, yn - meta.lamp.cy) <= 0.115) {
      return { id: "lamp", u: meta.lamp.cx, vGL: 1.0 - meta.lamp.cy };
    }
    if (meta.hearth && u >= meta.hearth.x0 - 0.015 && u <= meta.hearth.x1 + 0.015 && yn >= meta.hearth.y0 - 0.015 && yn <= meta.hearth.y1 + 0.015) {
      return { id: "hearth", u: meta.hearth.cx, vGL: 1.0 - meta.hearth.cy };
    }
    if (this.windowRect && u >= this.windowRect.x0 && u <= this.windowRect.x1 && yn >= this.windowRect.y0 && yn <= this.windowRect.y1) {
      return {
        id: "window",
        u: (this.windowRect.x0 + this.windowRect.x1) * 0.5,
        vGL: 1.0 - (this.windowRect.y0 + this.windowRect.y1) * 0.5,
      };
    }
    return null;
  }

  _toggleLamp() {
    const next = !(this.settings.light_lamp !== false);
    this.settings.light_lamp = next;
    this.applyRoomUniforms();
    this.renderHud();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.unlock({ enabled: this.settings.sound_enabled !== false, fire: this.settings.light_fire !== false, windowMode: this.settings.light_window || "warm", weatherIntensity: Number(this.settings.weather_intensity ?? 0.65), volume: Number(this.settings.ambient_volume ?? 0.55) });
      window.STORM_SANCTUARY_AUDIO.playPropPlace("brass");
    }
    if (this.app) this.app.updateSanctuarySettings({ light_lamp: next }, true);
  }

  _toggleFire() {
    const next = !(this.settings.light_fire !== false);
    this.settings.light_fire = next;
    this.applyRoomUniforms();
    this.syncAudio(true);
    this.renderHud();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playFlameWhoosh(next ? 0.95 : 0.45);
    }
    if (this.app) this.app.updateSanctuarySettings({ light_fire: next }, true);
  }

  _toggleCandle() {
    if (!this.settings.prop_states || typeof this.settings.prop_states !== "object") {
      this.settings.prop_states = {};
    }
    const next = !this._isCandleLit();
    this.settings.prop_states.candle_lit = next;
    this.renderHud();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.unlock({ enabled: this.settings.sound_enabled !== false, fire: this.settings.light_fire !== false, windowMode: this.settings.light_window || "warm", weatherIntensity: Number(this.settings.weather_intensity ?? 0.65), volume: Number(this.settings.ambient_volume ?? 0.55) });
      window.STORM_SANCTUARY_AUDIO.playFlameWhoosh(next ? 0.85 : 0.40);
    }
    if (this.app) this.app.updateSanctuarySettings({ prop_states: Object.assign({}, this.settings.prop_states) }, true);
  }

  _getTooltipMinTop(rectTop) {
    let minTop = 58;
    const hudTopEl = this.hudLayer && this.hudLayer.querySelector(".sanc-hud-top");
    if (hudTopEl) {
      const hudRect = hudTopEl.getBoundingClientRect();
      if (hudRect && Number.isFinite(hudRect.bottom) && hudRect.height > 0) {
        minTop = Math.max(58, Math.ceil(hudRect.bottom - rectTop + 8));
      }
    }
    return minTop;
  }

  showHotspotTooltip(id, cx, cy) {
    if (!this.tooltipEl || !this.container) return;
    const rect = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this.container.getBoundingClientRect();
    const minTop = this._getTooltipMinTop(rect.top || 0);
    const x = Math.min(rect.width - 250, Math.max(12, cx - rect.left + 16));
    const y = Math.min(rect.height - 92, Math.max(minTop, cy - rect.top + 14));
    let title = "";
    let hint = "";
    if (id === "lamp") {
      const on = this.settings.light_lamp !== false;
      title = this.tf("sanc_lamp_label", "Настольная лампа");
      hint = on ? this.tf("sanc_act_lamp_off", "Выключить лампу") : this.tf("sanc_act_lamp_on", "Включить лампу");
    } else if (id === "hearth") {
      const on = this.settings.light_fire !== false;
      title = this.tf("sanc_fire_label", "Камин");
      hint = on ? this.tf("sanc_hearth_extinguish", "Потушить камин") : this.tf("sanc_hearth_ignite", "Разжечь камин");
    } else if (id === "candle") {
      const on = this._isCandleLit();
      title = this.tf("sanc_prop_candle", "Свеча");
      hint = on ? this.tf("sanc_act_candle_off", "Потушить свечу") : this.tf("sanc_act_candle_on", "Зажечь свечу");
    } else if (id === "window") {
      title = this.tf("sanc_window_view", "Окно");
      hint = this.viewMode === "window" ? this.tf("sanc_back_shelf", "Вернуться в кабинет") : this.tf("sanc_window_look_hint", "Выглянуть в окно");
    } else if (id === "pet") {
      title = this.tf("sanc_tab_pet", "Питомец");
      hint = this.tf("sanc_pet_click_hint", "Нажмите, чтобы погладить");
    }
    if (!title) { this.hideTooltip(); return; }
    this.tooltipEl.innerHTML = `<strong>${this.esc(title)}</strong><div class="sanc-tt-hint">${this.esc(hint)}</div>`;
    this.tooltipEl.style.left = x + "px";
    this.tooltipEl.style.top = y + "px";
    this.tooltipEl.classList.remove("hidden");
  }

  bindEvents(dom) {
    this._onResize = () => {
      if (!this.active || !this.renderer || !this.camera) return;
      const host = this.host || this.container;
      if (!host) return;
      const w = Math.max(320, host.clientWidth || window.innerWidth);
      const h = Math.max(240, host.clientHeight || window.innerHeight - 40);
      this._isMobile = isMobileTier();
      this._dprCap = Math.min(window.devicePixelRatio || 1, this._isMobile ? 1.15 : 1.5);
      this._curDpr = Math.min(this._curDpr, this._dprCap);
      this.renderer.setPixelRatio(this._curDpr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.computeCameraFit(w, h);
      this.renderer.setSize(w, h, false);
      this._refreshCachedRects();
      const cl = this._clampPan(this.targetPanX, this.targetPanY, this.targetZoom);
      this.targetPanX = cl.x;
      this.targetPanY = cl.y;
      this.panX = cl.x;
      this.panY = cl.y;
      if (this.viewMode === "room") {
        this.camera.position.z = PLANE_Z + (this.baseCamZ - PLANE_Z) / Math.max(1.0, this.zoom);
      }
      this._syncPointPixelRatio(this._curDpr);
      this._markShadowsDirty();
      this._positionPopovers();
      this._lastMiniBarPos.x = -9999;
      this._lastParrotBubblePos.x = -9999;
      this._positionMiniBar();
      this._positionParrotBubble();
    };
    window.addEventListener("resize", this._onResize);
    if (typeof ResizeObserver === "function" && (this.host || this.container)) {
      if (this._resizeObs) this._resizeObs.disconnect();
      this._resizeObs = new ResizeObserver(() => this._onResize());
      this._resizeObs.observe(this.host || this.container);
    }

    const updateNdc = (ev) => {
      const rect = this._cachedDomRect;
      this.mouseNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.mouseNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const getWorldPerPx = () => {
      const rect = this._cachedDomRect;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
      const dist = Math.max(1.0, this.camera ? (this.camera.position.z - PLANE_Z) : (this.baseCamZ - PLANE_Z));
      return (2 * dist * tanHalf) / Math.max(1, rect.height);
    };

    this._onPointerMove = (ev) => {
      if (!this.camera) return;
      updateNdc(ev);
      this._lastPointerClientX = ev.clientX;
      this._lastPointerClientY = ev.clientY;

      // 2-finger touch pinch-zoom + pan for Android / touchscreens (P0-404)
      if (ev.pointerType === "touch" && this._touchPointers.has(ev.pointerId)) {
        this._touchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (this._touchPointers.size >= 2) {
          const pts = Array.from(this._touchPointers.values());
          const dxP = pts[1].x - pts[0].x;
          const dyP = pts[1].y - pts[0].y;
          const dist = Math.max(12, Math.hypot(dxP, dyP));
          const midX = (pts[0].x + pts[1].x) * 0.5;
          const midY = (pts[0].y + pts[1].y) * 0.5;
          if (!this._pinchState) {
            this._pinchState = { dist, midX, midY };
          } else {
            const rect = this._cachedDomRect;
            const ancNdcX = ((midX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
            const ancNdcY = -((midY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
            const ratio = dist / Math.max(12, this._pinchState.dist);
            if (Math.abs(ratio - 1.0) > 0.002) {
              this.setZoom(this.targetZoom * ratio, ancNdcX, ancNdcY);
            }
            const panDx = midX - this._pinchState.midX;
            const panDy = midY - this._pinchState.midY;
            if (Math.abs(panDx) > 0.2 || Math.abs(panDy) > 0.2) {
              const wpp = getWorldPerPx();
              const cl = this._clampPan(this.targetPanX - panDx * wpp, this.targetPanY + panDy * wpp, this.targetZoom);
              this.targetPanX = cl.x;
              this.targetPanY = cl.y;
            }
            this._pinchState.dist = dist;
            this._pinchState.midX = midX;
            this._pinchState.midY = midY;
          }
          return;
        }
      }

      if (this.inspectDrag && this.takenBook) {
        const dx = ev.clientX - this.inspectDrag.x;
        const dy = ev.clientY - this.inspectDrag.y;
        this.inspectDrag.x = ev.clientX;
        this.inspectDrag.y = ev.clientY;
        if (Math.hypot(ev.clientX - this.inspectDrag.startX, ev.clientY - this.inspectDrag.startY) > 6) {
          this.inspectDrag.moved = true;
        }
        this.takenRotY += dx * 0.0085;
        this.takenRotX = Math.max(-0.65, Math.min(0.65, this.takenRotX + dy * 0.006));
        dom.style.cursor = "grabbing";
        return;
      }

      if (this.panDrag) {
        const movedDist = Math.hypot(ev.clientX - this.panDrag.startX, ev.clientY - this.panDrag.startY);
        const bounds = this._clampPan(this.targetPanX, this.targetPanY, this.targetZoom);
        const canPan = this.targetZoom > 1.03 || bounds.maxPanX > 0.05 || bounds.maxPanY > 0.05;
        if (canPan && movedDist > 5) {
          this.panDrag.moved = true;
          const dx = ev.clientX - this.panDrag.lastX;
          const dy = ev.clientY - this.panDrag.lastY;
          this.panDrag.lastX = ev.clientX;
          this.panDrag.lastY = ev.clientY;
          const wpp = getWorldPerPx();
          const cl = this._clampPan(this.targetPanX - dx * wpp, this.targetPanY + dy * wpp, this.targetZoom);
          this.targetPanX = cl.x;
          this.targetPanY = cl.y;
          this.hideTooltip();
          dom.style.cursor = "grabbing";
          return;
        }
        this.panDrag.lastX = ev.clientX;
        this.panDrag.lastY = ev.clientY;
        return;
      }

      if (this.dragState) {
        this.raycaster.setFromCamera(this.mouseNdc, this.camera);
        if (!this.dragState.moved && Math.hypot(ev.clientX - this.dragState.startX, ev.clientY - this.dragState.startY) > 6) {
          this.dragState.moved = true;
          this.hideTooltip();
          this._hideMiniBar();
          if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPick();
        }
        if (this.dragState.moved) {
          if (this.raycaster.ray.intersectPlane(this.dragPlane, this._tmpHitPt)) {
            this.dragState.mesh.userData.targetPos.set(this._tmpHitPt.x, this._tmpHitPt.y, -0.34);
            this.updateDropTarget(this._tmpHitPt);
          }
          dom.style.cursor = "grabbing";
        }
        return;
      }

      // Coalesce hover raycasting to at most ONCE per RAF frame (zero mousemove storm stalls!)
      this._pointerDirty = true;
    };

    this._onPointerLeave = () => {
      this._pointerDirty = false;
      this._hoverHotspot = null;
      if (this.hoveredBook) {
        this.hoveredBook = null;
        if (!this.selectedBook) this._scheduleMiniBarHide(240);
      }
      this.hideTooltip();
    };

    this._onPointerDown = (ev) => {
      if (!this.camera) return;
      if (ev.pointerType === "touch") {
        this._touchPointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (this._touchPointers.size >= 2) {
          this.dragState = null;
          this.panDrag = null;
          this.inspectDrag = null;
          if (this.dropMarker) this.dropMarker.visible = false;
          const pts = Array.from(this._touchPointers.values());
          this._pinchState = {
            dist: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
            midX: (pts[0].x + pts[1].x) * 0.5,
            midY: (pts[0].y + pts[1].y) * 0.5,
          };
          return;
        }
      }
      if (ev.button !== 0 && ev.pointerType !== "touch") return;
      updateNdc(ev);
      if (this.openPopover) { this.openPopover = null; this.renderHud(); }
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);

      if (this.viewMode === "window") {
        this.panDrag = {
          startX: ev.clientX,
          startY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          moved: false,
          hotspot: { id: "window_exit" },
        };
        return;
      }

      if (!this.takenBook && this.petRig && this.petRig.hitTest(this.raycaster)) {
        if (window.STORM_SANCTUARY_AUDIO) {
          window.STORM_SANCTUARY_AUDIO.unlock({
            enabled: this.settings.sound_enabled !== false,
            fire: this.settings.light_fire !== false,
            windowMode: this.settings.light_window || "warm",
            weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
            volume: Number(this.settings.ambient_volume ?? 0.55),
          });
        }
        this.petRig.stroke(0.24);
        return;
      }

      const grp = this._pickBook(this.raycaster);
      if (this.takenBook) {
        if (grp === this.takenBook) {
          this.inspectDrag = {
            x: ev.clientX,
            y: ev.clientY,
            startX: ev.clientX,
            startY: ev.clientY,
            moved: false,
            pointerType: ev.pointerType || "mouse",
          };
          return;
        }
        this.putBackBook();
        if (!grp) return;
      }

      if (!grp) {
        this.selectedBook = null;
        this._hideMiniBar();
        const hs = this._hitRoomHotspot(this.raycaster);
        this.panDrag = {
          startX: ev.clientX,
          startY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          moved: false,
          hotspot: hs,
        };
        return;
      }

      this.selectedBook = grp;
      this.dragState = {
        mesh: grp,
        startX: ev.clientX,
        startY: ev.clientY,
        moved: false,
        targetShelf: null,
        targetX: grp.userData.homePos.x,
        pointerType: ev.pointerType || "mouse",
      };
      if (window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.unlock({
          enabled: this.settings.sound_enabled !== false,
          fire: this.settings.light_fire !== false,
          windowMode: this.settings.light_window || "warm",
          weatherIntensity: this.settings.weather_intensity ?? 0.65,
          volume: Number(this.settings.ambient_volume ?? 0.55),
        });
      }
    };

    this._onPointerUp = (ev) => {
      if (ev && ev.pointerType === "touch") {
        this._touchPointers.delete(ev.pointerId);
        if (this._touchPointers.size < 2) {
          this._pinchState = null;
        }
      }
      if (this.panDrag) {
        const pd = this.panDrag;
        this.panDrag = null;
        dom.style.cursor = "default";
        if (!pd.moved && pd.hotspot) {
          const hid = pd.hotspot.id;
          if (hid === "window_exit") this.setViewMode("room");
          else if (hid === "lamp") this._toggleLamp();
          else if (hid === "hearth") this._toggleFire();
          else if (hid === "candle") this._toggleCandle();
          else if (hid === "window") this.setViewMode("window");
        }
        return;
      }
      if (this.inspectDrag) {
        const idrag = this.inspectDrag;
        this.inspectDrag = null;
        dom.style.cursor = "default";
        if (!idrag.moved && (idrag.pointerType === "touch" || idrag.pointerType === "pen") && this.takenBook) {
          this._openShelfBook(this.takenBook);
        }
        return;
      }
      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      this.dropMarker.visible = false;
      dom.style.cursor = "default";
      if (ds.moved && ds.targetShelf) {
        this.commitBookDrop(ds.mesh, ds.targetShelf, ds.targetX);
      } else if (!ds.moved) {
        const now = performance.now();
        const bid = ds.mesh.userData.bookId;
        if ((ds.pointerType === "touch" || ds.pointerType === "pen") && this._lastTapBookId === bid && (now - this._lastTapTime) < 420) {
          this._lastTapBookId = null;
          this._lastTapTime = 0;
          this._openShelfBook(ds.mesh);
        } else {
          this._lastTapBookId = bid;
          this._lastTapTime = now;
          this.takeBook(ds.mesh);
        }
      }
    };

    this._onDblClick = (ev) => {
      if (!this.camera) return;
      updateNdc(ev);
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);
      const grp = this._pickBook(this.raycaster);
      if (grp && this.takenBook === grp && this.app) {
        this._openShelfBook(grp);
      }
    };

    this._onContextMenu = (ev) => {
      if (!this.camera || this.viewMode !== "room") return;
      updateNdc(ev);
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);
      const grp = this._pickBook(this.raycaster);
      if (grp && grp !== this.takenBook) {
        ev.preventDefault();
        this.selectedBook = grp;
        this._showMiniBar(grp);
      }
    };

    this._onWheel = (ev) => {
      if (!this.active) return;
      updateNdc(ev);
      // P0-404: Alt + Wheel rotates book yaw; plain Wheel smoothly zooms room/window camera toward cursor!
      if (ev.altKey && this.viewMode === "room") {
        const target = (this.dragState && this.dragState.mesh) || this.hoveredBook || this.selectedBook || this.takenBook;
        if (!target) return;
        ev.preventDefault();
        const dir = ev.deltaY > 0 ? 1 : -1;
        this._rotateBookYaw(target, dir * 0.22);
        return;
      }
      if (this.viewMode === "room" || this.viewMode === "window") {
        ev.preventDefault();
        const mag = Math.min(1.6, Math.max(0.25, Math.abs(ev.deltaY) / 100));
        const factor = ev.deltaY < 0 ? Math.pow(1.15, mag) : Math.pow(1 / 1.15, mag);
        this.setZoom(this.targetZoom * factor, this.mouseNdc.x, this.mouseNdc.y);
      }
    };

    this._onKeyDown = (ev) => {
      if (!this.active) return;
      const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (ev.target && ev.target.isContentEditable)) return;

      // P0-404: Shelf camera zoom shortcuts (+ / =, -, 0) without Ctrl/Alt/Meta
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (ev.code === "Equal" || ev.code === "NumpadAdd") {
          ev.preventDefault();
          this.setZoom(this.targetZoom * 1.18, 0, 0);
          return;
        }
        if (ev.code === "Minus" || ev.code === "NumpadSubtract") {
          ev.preventDefault();
          this.setZoom(this.targetZoom / 1.18, 0, 0);
          return;
        }
        if (ev.code === "Digit0" || ev.code === "Numpad0") {
          ev.preventDefault();
          this.resetZoom();
          return;
        }
      }

      if (this.viewMode !== "room") return;
      const target = (this.dragState && this.dragState.mesh) || this.hoveredBook || this.selectedBook || this.takenBook;
      if (!target) return;
      if (ev.code === "KeyQ") {
        ev.preventDefault();
        this._rotateBookYaw(target, -0.22);
      } else if (ev.code === "KeyE") {
        ev.preventDefault();
        this._rotateBookYaw(target, 0.22);
      } else if (ev.code === "KeyR") {
        ev.preventDefault();
        this._cycleBookPose(target);
      } else if (ev.code === "KeyL") {
        // P2-402: Lay-flat shelf hotkey
        ev.preventDefault();
        this._toggleBookLayFlat(target);
      }
    };

    this._onPointerCancel = (ev) => {
      if (ev && ev.pointerType === "touch") {
        this._touchPointers.delete(ev.pointerId);
        if (this._touchPointers.size < 2) this._pinchState = null;
      }
      this.inspectDrag = null;
      this.dragState = null;
      this.panDrag = null;
      if (this.dropMarker) this.dropMarker.visible = false;
      dom.style.cursor = "default";
    };

    this._domRef = dom;
    this._onFirstInteract = () => {
      if (this.settings.sound_enabled !== false && window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.unlock({
          enabled: true,
          fire: this.settings.light_fire !== false,
          windowMode: this.settings.light_window || "warm",
          weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
          volume: Number(this.settings.ambient_volume ?? 0.55),
        });
      }
    };
    window.addEventListener("pointerdown", this._onFirstInteract, { once: true, passive: true });
    window.addEventListener("keydown", this._onFirstInteract, { once: true, passive: true });
    window.addEventListener("keydown", this._onKeyDown);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointerleave", this._onPointerLeave);
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("dblclick", this._onDblClick);
    dom.addEventListener("contextmenu", this._onContextMenu);
    dom.addEventListener("wheel", this._onWheel, { passive: false });
    dom.addEventListener("pointercancel", this._onPointerCancel);
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerCancel);
  }

  unbindEvents() {
    if (this._resizeObs) {
      this._resizeObs.disconnect();
      this._resizeObs = null;
    }
    if (this._hudResizeObs) {
      this._hudResizeObs.disconnect();
      this._hudResizeObs = null;
    }
    if (this._onResize) window.removeEventListener("resize", this._onResize);
    if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
    if (this._onPointerUp) window.removeEventListener("pointerup", this._onPointerUp);
    if (this._onPointerCancel) window.removeEventListener("pointercancel", this._onPointerCancel);
    if (this._onFirstInteract) {
      window.removeEventListener("pointerdown", this._onFirstInteract);
      window.removeEventListener("keydown", this._onFirstInteract);
      this._onFirstInteract = null;
    }
    if (this._domRef) {
      if (this._onPointerMove) this._domRef.removeEventListener("pointermove", this._onPointerMove);
      if (this._onPointerLeave) this._domRef.removeEventListener("pointerleave", this._onPointerLeave);
      if (this._onPointerDown) this._domRef.removeEventListener("pointerdown", this._onPointerDown);
      if (this._onDblClick) this._domRef.removeEventListener("dblclick", this._onDblClick);
      if (this._onContextMenu) this._domRef.removeEventListener("contextmenu", this._onContextMenu);
      if (this._onWheel) this._domRef.removeEventListener("wheel", this._onWheel);
      if (this._onPointerCancel) this._domRef.removeEventListener("pointercancel", this._onPointerCancel);
    }
    this._domRef = null;
  }

  setViewMode(mode) {
    this.viewMode = mode === "window" ? "window" : "room";
    this.resetZoom();
    if (this.viewMode === "window") {
      this.takenBook = null;
      this.selectedBook = null;
      this.openPopover = null;
      this._hoverHotspot = null;
      this._hideMiniBar();
      this.hideTooltip();
    }
    this.renderHud();
  }

  updateDropTarget(hitPt) {
    let bestShelf = null, bestDist = Infinity;
    for (const sd of this.shelfDefs) {
      if (hitPt.x < sd.x0 - 0.35 || hitPt.x > sd.x1 + 0.35) continue;
      const dy = Math.abs(hitPt.y - (sd.y + sd.h * 0.45));
      if (dy < bestDist) { bestDist = dy; bestShelf = sd; }
    }
    if (!bestShelf || bestDist > 1.25) {
      this.dropMarker.visible = false;
      this.dragState.targetShelf = null;
      return;
    }
    const grp = this.dragState.mesh;
    const ud = grp.userData;
    const cl = this._clampBookToShelf(bestShelf, ud, hitPt.x, bestShelf.zCenter, ud.yaw, ud.roll, ud.pose);
    const supportY = this._computeSupportY(bestShelf, grp, cl.x);
    this.dragState.targetShelf = bestShelf;
    this.dragState.targetX = cl.x;

    if (cl.fp.isFlat) {
      this.dropMarker.rotation.z = Math.PI * 0.5;
      this.dropMarker.scale.set(1.0, Math.max(0.4, cl.fp.wEff / 1.12), 1.0);
      this.dropMarker.position.set(cl.x, supportY + cl.fp.hEff * 0.5, bestShelf.zCenter + 0.14);
    } else {
      this.dropMarker.rotation.z = 0;
      this.dropMarker.scale.set(1.0, Math.max(0.5, cl.fp.hEff / 1.12), 1.0);
      this.dropMarker.position.set(cl.x, supportY + cl.fp.hEff * 0.5, bestShelf.zCenter + 0.14);
    }
    this.dropMarker.visible = true;
  }

  commitBookDrop(grp, targetShelf, dropX) {
    const ud = grp.userData;
    const prevShelf = this._resolveShelfById(ud.shelfId);
    const wasFlat = ud.pose === "flat";

    ud.shelfId = targetShelf.id;
    ud.shelfIdx = targetShelf.idx;
    const cl = this._clampBookToShelf(targetShelf, ud, dropX, targetShelf.zCenter, ud.yaw, ud.roll, ud.pose);

    ud.phys.x = cl.x;
    ud.phys.z = cl.z;
    ud.phys.y = Math.max(targetShelf.y + cl.fp.hEff * 0.5 + 0.08, grp.position.y);
    ud.phys.vy = -0.35;
    ud.phys.settling = true;
    ud.phys.landedSoundPlayed = false;
    ud.homePos.set(cl.x, ud.phys.y, cl.z);
    ud.homeRot.set(ud.pitch, ud.yaw, ud.roll);

    if (prevShelf && (prevShelf !== targetShelf || wasFlat)) {
      this._wakeShelfStackAbove(prevShelf);
    }
    this._resolveShelfCollisions(targetShelf, grp);
    this._wakePhysics();
    this._markShadowsDirty();
    this._persistBookPlacements(true);
    this.renderHud();
  }

  takeBook(grp) {
    this.viewMode = "room";
    this.takenBook = grp;
    this.selectedBook = grp;
    this.takenRotY = -Math.PI * 0.5 + 0.38;
    this.takenRotX = 0.04;
    this.hideTooltip();
    this._hideMiniBar();
    this._markShadowsDirty();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPick();
    const ud = grp.userData;
    const bk = ud.book;
    // Immediately paint lifted book if still waiting in the idle streaming queue
    if (ud && ud._texJob && !ud._texJob.painted) {
      this._paintBookJob(ud._texJob);
    }
    if (bk.has_cover) {
      const bookCache = getGlobalBookTexCache();
      const c = ud && ud.cacheKey ? bookCache.get(ud.cacheKey) : null;
      if (!c || !c.hdTex) {
        this.loadRealCover(bk, grp, true);
      }
    }
    this.renderHud();
  }

  putBackBook() {
    if (!this.takenBook) return;
    this.takenBook = null;
    this._wakePhysics();
    this._markShadowsDirty();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
    this.renderHud();
  }

  focusBook(bookId) {
    const grp = this.bookById.get(bookId);
    if (grp) this.takeBook(grp);
  }

  showTooltip(bk, cx, cy) {
    if (!this.tooltipEl || !this.container) return;
    const rect = (this._cachedRect && this._cachedRect.width > 0) ? this._cachedRect : this.container.getBoundingClientRect();
    const minTop = this._getTooltipMinTop(rect.top || 0);
    const x = Math.min(rect.width - 260, Math.max(12, cx - rect.left + 16));
    const y = Math.min(rect.height - 110, Math.max(minTop, cy - rect.top + 14));
    const auth = (bk.authors || []).join(", ");
    const pct = Math.round((Number(bk.progress) || 0) * 100);
    this.tooltipEl.innerHTML = `<strong>${this.esc(bk.title)}</strong>
      ${auth ? `<div class="sanc-tt-sub">${this.esc(auth)}</div>` : ""}
      <div class="sanc-tt-meta">${bk.series ? `<span>${this.esc(bk.series)}${bk.series_index ? ` #${bk.series_index}` : ""}</span>` : ""}<span>${String(bk.format || "").toUpperCase()} - ${pct}%</span></div>
      <div class="sanc-tt-hint">${this.esc(this.t("sanc_hint_drag"))}</div>`;
    this.tooltipEl.style.left = x + "px";
    this.tooltipEl.style.top = y + "px";
    this.tooltipEl.classList.remove("hidden");
  }

  hideTooltip() {
    if (this.tooltipEl) this.tooltipEl.classList.add("hidden");
  }

  esc(s) {
    return this.app ? this.app.esc(s) : String(s ?? "");
  }

  syncAudio(forceStart) {
    if (!window.STORM_SANCTUARY_AUDIO) return;
    window.STORM_SANCTUARY_AUDIO.setAmbient({
      enabled: this.settings.sound_enabled !== false,
      fire: this.settings.light_fire !== false,
      windowMode: this.settings.light_window || "warm",
      weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
      volume: Number(this.settings.ambient_volume ?? 0.55),
      forceStart: Boolean(forceStart),
    });
  }

  renderHud() {
    if (!this.hudLayer) return;
    const intDef = this.getInteriorDef();
    const soundOn = this.settings.sound_enabled !== false;
    const customOrder = this.settings.shelf_mode === "custom";
    const wallVal = (this.settings.wall_color || "").trim() || intDef.wall;
    const woodVal = (this.settings.wood_color || "").trim() || intDef.wood;
    const win = this.settings.light_window || "warm";
    const brightPct = Math.round(Number(this.settings.light_level ?? 1.0) * 100);
    const weatherPct = Math.round(Number(this.settings.weather_intensity ?? 0.65) * 100);

    const searchMatches = this.searchQuery.trim()
      ? this.books.filter((b) => String(b.title || "").toLowerCase().includes(this.searchQuery.trim().toLowerCase()) || (b.authors || []).join(" ").toLowerCase().includes(this.searchQuery.trim().toLowerCase())).slice(0, 8)
      : [];
    const takenBk = this.takenBook ? this.takenBook.userData.book : null;
    const closeSvg = '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg>';

    this.hudLayer.innerHTML = `
      <div class="sanc-hud-top">
        <div class="sanc-pill">
          <button class="sanc-btn" id="sancBtnBack" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" stroke="var(--ico-violet)"/><line x1="9" y1="12" x2="20" y2="12" stroke="var(--ico-indigo)"/></svg>
            <span>${this.esc(this.t("sanc_back_library"))}</span>
          </button>
          <div class="sanc-search-wrap">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>
            <input type="search" id="sancSearchInp" value="${this.esc(this.searchQuery)}" placeholder="${this.esc(this.t("sanc_search_ph"))}"/>
            ${searchMatches.length ? `<div class="sanc-search-drop">${searchMatches.map((b) => `<button type="button" data-sanc-pick="${b.id}">${this.esc(b.title)}</button>`).join("")}</div>` : ""}
          </div>
          ${customOrder ? `<button class="sanc-btn" id="sancBtnAuto" type="button"><span>${this.esc(this.t("sanc_arrange_auto"))}</span></button>` : ""}
        </div>

        <div class="sanc-pill">
          <button class="sanc-btn ${this.viewMode === "window" ? "active" : ""}" id="sancBtnWindow" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.22" stroke="var(--ico-sky)"/><line x1="12" y1="3" x2="12" y2="21" stroke="var(--ico-cyan)"/><line x1="3" y1="12" x2="21" y2="12" stroke="var(--ico-cyan)"/></svg>
            <span>${this.esc(this.t(this.viewMode === "window" ? "sanc_back_shelf" : "sanc_window_view"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "interior" ? "active" : ""}" id="sancBtnInterior" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill="var(--ico-violet)" fill-opacity="0.26" stroke="var(--ico-violet)"/><path d="M9.5 14.5a3 3 0 0 0 3 2.5" stroke="var(--ico-pink)"/></svg>
            <span>${this.esc(this.t("sanc_interior_btn"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "pet" ? "active" : ""}" id="sancBtnPet" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="18" cy="8" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="20" cy="16" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/></svg>
            <span>${this.esc(this.t("sanc_tab_pet"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "light" ? "active" : ""}" id="sancBtnLight" type="button">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" fill="var(--ico-amber)" fill-opacity="0.32" stroke="var(--ico-amber)"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" stroke="var(--ico-orange)"/></svg>
            <span>${this.esc(this.t("sanc_light_btn"))}</span>
          </button>
          <span class="sanc-sep" aria-hidden="true"></span>
          <button class="sanc-mini-icon" id="sancShelfZoomOut" type="button" title="${this.esc(this.tf("sanc_zoom_out", "Отдалить (-)"))}">-</button>
          <button class="sanc-mini-icon sanc-zoom-lbl tabular ${this.targetZoom > 1.02 ? "active" : ""}" id="sancShelfZoomPct" type="button" style="width:auto;min-width:46px;padding:0 6px;font-size:11.5px;" title="${this.esc(this.tf("sanc_zoom_reset", "Сбросить масштаб (0)"))}">${Math.round(this.targetZoom * 100)}%</button>
          <button class="sanc-mini-icon" id="sancShelfZoomIn" type="button" title="${this.esc(this.tf("sanc_zoom_in", "Приблизить (+)"))}">+</button>
          <span class="sanc-sep" aria-hidden="true"></span>
          <button class="sanc-btn sanc-sq-sound ${soundOn ? "" : "muted"}" id="sancBtnSound" type="button" title="${this.esc(this.t(soundOn ? "sanc_sound_on" : "sanc_sound_off"))}">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${soundOn ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" stroke="var(--ico-cyan)"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke="var(--ico-teal)"/>' : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="var(--ico-rose)" fill-opacity="0.20" stroke="var(--ico-rose)"/><line x1="23" y1="9" x2="17" y2="15" stroke="var(--ico-orange)"/><line x1="17" y1="9" x2="23" y2="15" stroke="var(--ico-orange)"/>'}</svg>
          </button>
        </div>
      </div>

      ${this.openPopover === "interior" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill="var(--ico-violet)" fill-opacity="0.26" stroke="var(--ico-violet)"/><path d="M9.5 14.5a3 3 0 0 0 3 2.5" stroke="var(--ico-pink)"/></svg>
            <span>${this.esc(this.t("sanc_interior_btn"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sanc-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_interior_btn"))}</div>
          <div class="sanc-interior-grid">
            ${INTERIORS.map((it) => `<button type="button" class="sanc-interior-card ${it.id === intDef.id ? "active" : ""}" data-sanc-int="${it.id}">
              <span class="sanc-swatches"><i style="background:${it.wall}"></i><i style="background:${it.wood}"></i><i style="background:${it.brass}"></i></span>
              <span>${this.esc(this.t(it.nameKey))}</span>
            </button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-color-row">
            <label>${this.esc(this.t("sanc_wall_color"))} <input type="color" id="sancWallColor" value="${wallVal}"/></label>
            <label>${this.esc(this.t("sanc_wood_color"))} <input type="color" id="sancWoodColor" value="${woodVal}"/></label>
            <button type="button" class="sanc-mini-btn" id="sancColorReset">${this.esc(this.t("sanc_color_reset"))}</button>
          </div>
        </div>
      </div>` : ""}

      ${this.openPopover === "light" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-head">
          <div class="sanc-pop-title">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" fill="var(--ico-amber)" fill-opacity="0.32" stroke="var(--ico-amber)"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" stroke="var(--ico-orange)"/></svg>
            <span>${this.esc(this.t("sanc_light_btn"))}</span>
          </div>
          <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sanc-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
        </div>
        <div class="sanc-section">
          <div class="sanc-toggle-row">
            <label><input type="checkbox" id="sancChkLamp" ${this.settings.light_lamp !== false ? "checked" : ""}/> ${this.esc(this.t("sanc_lamp_label"))}</label>
            <label><input type="checkbox" id="sancChkFire" ${this.settings.light_fire !== false ? "checked" : ""}/> ${this.esc(this.t("sanc_fire_label"))}</label>
            <label><input type="checkbox" id="sancChkCandle" ${this._isCandleLit() ? "checked" : ""}/> ${this.esc(this.tf("sanc_prop_candle", "Свеча"))}</label>
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-pop-sub">${this.esc(this.t("sanc_window_label"))}</div>
          <div class="sanc-grid-3">
            ${["warm", "sun", "rain", "storm", "hail", "snow", "night"].map((w) => `<button type="button" class="sanc-chip ${win === w ? "active" : ""}" data-sanc-win="${w}">${this.esc(this.t("sanc_win_" + w))}</button>`).join("")}
          </div>
        </div>
        <div class="sanc-section">
          <div class="sanc-slider-row">
            <span>${this.esc(this.t("sanc_brightness"))}</span>
            <input class="st-range" type="range" id="sancLightLevel" min="40" max="145" value="${brightPct}"/>
            <span class="tabular">${brightPct}%</span>
          </div>
          <div class="sanc-slider-row">
            <span>${this.esc(this.t("sanc_weather_int"))}</span>
            <input class="st-range" type="range" id="sancWeatherInt" min="10" max="100" value="${weatherPct}"/>
            <span class="tabular">${weatherPct}%</span>
          </div>
        </div>
      </div>` : ""}

      ${(() => {
        if (this.openPopover !== "pet") return "";
        const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
        const petSp = this.settings.pet_species === "dog" ? "dog" : (this.settings.pet_species === "parrot" ? "parrot" : "cat");
        const breeds = PET_BREEDS[petSp] || PET_BREEDS.cat;
        const activeBreed = breeds.some((b) => b.id === this.settings.pet_breed)
          ? this.settings.pet_breed
          : (breeds[0] ? breeds[0].id : "");
        return `<div class="sanc-popover sanc-pop-right">
          <div class="sanc-pop-head">
            <div class="sanc-pop-title">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="4" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="18" cy="8" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="20" cy="16" r="2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/></svg>
              <span>${this.esc(this.t("sanc_tab_pet"))}</span>
            </div>
            <button type="button" class="storm-sq-btn storm-sq-sm storm-sq-close" data-sanc-close title="${this.esc(this.t("close"))}">${closeSvg}</button>
          </div>
          <div class="sanc-section">
            <div class="sanc-grid-4">
              <button type="button" class="sanc-chip ${petOn && petSp === "cat" ? "active" : ""}" data-sanc-petsp="cat">${this.esc(this.t("sanc_pet_cat"))}</button>
              <button type="button" class="sanc-chip ${petOn && petSp === "dog" ? "active" : ""}" data-sanc-petsp="dog">${this.esc(this.t("sanc_pet_dog"))}</button>
              <button type="button" class="sanc-chip ${petOn && petSp === "parrot" ? "active" : ""}" data-sanc-petsp="parrot">${this.esc(this.t("sanc_pet_parrot"))}</button>
              <button type="button" class="sanc-chip ${!petOn ? "active" : ""}" data-sanc-petsp="none">${this.esc(this.t("sanc_pet_remove"))}</button>
            </div>
          </div>
          ${petOn ? `<div class="sanc-section">
            <div class="sanc-pop-sub"><span>${this.esc(this.t("sanc_pet_breed"))}</span><span class="tabular">${breeds.length}</span></div>
            <div class="sanc-plant-grid">
              ${breeds.map((b) => `<button type="button" class="sanc-chip ${activeBreed === b.id ? "active" : ""}" data-sanc-breed="${b.id}">${this.esc(this.t(b.nameKey))}</button>`).join("")}
            </div>
          </div>
          ${petSp === "parrot" ? (() => {
            const curBreed = activeBreed || "macaw";
            const isTalker = canParrotBreedTalk(curBreed);
            if (!isTalker) {
              return `<div class="sanc-section" id="sancParrotTalkBox">
                <div class="sanc-pop-sub"><span>${this.esc(this.tf("sanc_parrot_talk_title", "Говорящий попугай"))}</span><span>${this.esc(this.tf("sanc_parrot_mimic_badge", "Подражатель"))}</span></div>
                <button type="button" class="sanc-chip active" id="sancBtnParrotFly" style="width:100%">${this.esc(this.t("sanc_act_parrot_fly"))}</button>
                <button type="button" class="sanc-chip" id="sancBtnParrotRandom" style="width:100%">${this.esc(this.tf("sanc_parrot_random_btn", "Случайная фраза"))}</button>
              </div>`;
            }
            return `<div class="sanc-section sanc-parrot-talk" id="sancParrotTalkBox">
              <button type="button" class="sanc-chip active" id="sancBtnParrotFly" style="width:100%">${this.esc(this.t("sanc_act_parrot_fly"))}</button>
              <div class="sanc-pop-sub">
                <span>${this.esc(this.tf("sanc_parrot_quick", "Быстрые фразы"))}</span>
                <span>${this.esc(this.tf("sanc_parrot_speech_badge", "Речь"))}</span>
              </div>
              <div class="sanc-parrot-quick-grid" id="sancParrotQuickChips"></div>
              <div class="sanc-parrot-row">
                <input type="text" id="sancParrotPhraseInp" maxlength="120" placeholder="${this.esc(this.tf("sanc_parrot_phrase_ph", "Что сказать попугаю..."))}"/>
                <button type="button" class="sanc-chip active" id="sancBtnParrotSpeak" style="flex:0 0 auto;height:27px;padding:0 9px;">${this.esc(this.tf("sanc_parrot_say_btn", "Сказать"))}</button>
                <button type="button" class="sanc-chip" id="sancBtnParrotRemember" style="flex:0 0 auto;height:27px;padding:0 9px;">${this.esc(this.tf("sanc_parrot_remember", "Запомнить"))}</button>
              </div>
              <div id="sancParrotMicBox" style="display:flex;flex-direction:column;gap:4px;">
                <div class="sanc-parrot-mic-row">
                  <button type="button" class="sanc-parrot-mic-btn" id="sancBtnParrotListen">
                    <svg class="storm-ico sanc-ico-inline" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3" fill="var(--ico-violet, var(--ico-accent, #a78bfa))" fill-opacity="0.26" stroke="var(--ico-violet, var(--ico-accent, #a78bfa))"/><path d="M5 10a7 7 0 0 0 14 0" stroke="var(--ico-rose, #f43f5e)"/><line x1="12" y1="17" x2="12" y2="22" stroke="var(--ico-amber, var(--ico-gold, #fbbf24))"/><line x1="8" y1="22" x2="16" y2="22" stroke="var(--ico-amber, var(--ico-gold, #fbbf24))"/></svg>
                    <span id="sancParrotListenLbl">${this.esc(this.tf("sanc_parrot_listen", "Слушать меня"))}</span>
                    <span id="sancParrotMicTimer" class="tabular hidden" style="flex:0 0 auto;font-size:11px;">7.0s</span>
                  </button>
                  <button type="button" class="sanc-parrot-clear-btn hidden" id="sancBtnParrotStopListen" style="flex:0 0 auto;height:30px;">${this.esc(this.tf("sanc_parrot_stop_listen", "Стоп"))}</button>
                </div>
                <div id="sancParrotMicMeter" class="hidden" style="height:4px;border-radius:3px;background:var(--border);overflow:hidden;">
                  <div id="sancParrotMicBar" style="height:100%;width:8%;background:var(--ico-rose, #e11d48);transition:width 0.08s linear;"></div>
                </div>
                <div id="sancParrotMicFeedback" class="sanc-tt-hint hidden" style="font-weight:600;margin-top:0;"></div>
                <p class="sanc-parrot-privacy">${this.esc(this.tf("sanc_parrot_privacy", "Микрофон работает только локально на устройстве"))}</p>
              </div>
              <div class="sanc-grid-2">
                <button type="button" class="sanc-chip" id="sancBtnParrotRandom">${this.esc(this.tf("sanc_parrot_random_btn", "Случайная фраза"))}</button>
                <button type="button" class="sanc-chip" id="sancBtnParrotRecall">${this.esc(this.tf("sanc_parrot_recall", "Повторить из памяти"))}</button>
              </div>
              <div class="sanc-pop-sub">
                <span>${this.esc(this.tf("sanc_parrot_memory", "Память попугая"))}</span>
                <span class="tabular" id="sancParrotMemCount">0</span>
              </div>
              <div class="sanc-parrot-mem-list" id="sancParrotMemoryList"></div>
              <button type="button" class="sanc-parrot-clear-btn" id="sancBtnParrotClearMem" style="width:100%">${this.esc(this.tf("sanc_parrot_clear_mem", "Очистить память"))}</button>
            </div>`;
          })() : ""}
          <div class="sanc-section">
            <div class="sanc-color-row">
              <label>${this.esc(this.t("sanc_pet_color"))} <input type="color" id="sancPetColor" value="${this.settings.pet_color || "#c88a55"}"/></label>
              <button type="button" class="sanc-mini-btn" id="sancPetColorReset">${this.esc(this.t("sanc_color_reset"))}</button>
            </div>
            <div class="sanc-tt-hint">${this.esc(this.t("sanc_pet_hint"))}</div>
          </div>` : ""}
        </div>`;
      })()}

      ${!this.books.length ? `<div class="sanc-empty-pill">${this.esc(this.t("sanc_empty_shelf"))}</div>` : ""}

      ${takenBk ? `<div class="sanc-book-bar">
        <div class="sanc-bb-meta">
          <strong>${this.esc(takenBk.title)}</strong>
          <span>${this.esc((takenBk.authors || []).join(", ") || "-")} - ${this.esc(this.t("sanc_drag_rotate"))}</span>
        </div>
        <div class="sanc-bb-actions">
          <button type="button" class="btn-3d btn-sm btn-primary" id="sancBtnRead">${this.esc(this.t("sanc_btn_read"))}</button>
          <button type="button" class="btn-3d btn-sm btn-ghost" id="sancBtnRead2d" title="${this.esc(this.t("sanc_open_2d"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><line x1="8" y1="8" x2="16" y2="8" stroke="var(--ico-teal)"/><line x1="8" y1="12" x2="16" y2="12" stroke="var(--ico-indigo)"/><line x1="8" y1="16" x2="13" y2="16" stroke="var(--ico-teal)"/></svg><span>2D</span></button>
          <button type="button" class="btn-3d btn-sm btn-ghost" id="sancBtnDetails">${this.esc(this.t("sanc_btn_details"))}</button>
          <button type="button" class="btn-3d btn-sm btn-ghost" id="sancBtnPutBack">${this.esc(this.t("sanc_btn_put_back"))}</button>
        </div>
      </div>` : `<div class="sanc-bottom-hint">${this.esc(this.t(this.viewMode === "window" ? "sanc_back_shelf" : "sanc_hint_drag"))}</div>`}
    `;

    this.bindHudEvents();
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
    try {
      if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.isListening === "function" && window.STORM_PARROT_MIC.isListening()) {
        this._stopParrotMic(true, "escape");
        return true;
      }
    } catch (err) {
      _logShelfCatch("escapeStopMic", err);
    }
    const hasDrop = Boolean(
      (this.searchQuery && this.searchQuery.trim().length > 0)
      || (this.hudLayer && this.hudLayer.querySelector(".sanc-search-drop"))
    );
    if (hasDrop) {
      this.searchQuery = "";
      this.renderHud();
      return true;
    }
    if (this.openPopover) {
      this.openPopover = null;
      this.renderHud();
      return true;
    }
    if (this._miniBarBook) {
      this._hideMiniBar();
      this.selectedBook = null;
      return true;
    }
    if (this.takenBook) {
      this.putBackBook();
      return true;
    }
    if (this.viewMode === "window") {
      this.setViewMode("room");
      return true;
    }
    if (this.targetZoom > 1.02) {
      this.resetZoom();
      return true;
    }
    if (this.app && typeof this.app.closeSanctuary === "function") {
      this.app.closeSanctuary();
    } else {
      this.unmount();
    }
    return true;
  }

  _renderParrotQuickChips() {
    if (!this.hudLayer) return;
    const wrap = this.hudLayer.querySelector("#sancParrotQuickChips");
    if (!wrap) return;
    wrap.textContent = "";
    const allClips = this._getSignatureParrotPhrases();
    const preferredIds = ["parrot_say_kesha_durak", "parrot_say_krasavchik", "parrot_say_privet", "parrot_say_oreshek"];
    const picked = [];
    for (let k = 0; k < preferredIds.length; k++) {
      const hit = allClips.find((c) => c && c.id === preferredIds[k]);
      if (hit) picked.push(hit);
    }
    const clips = picked.length === 4 ? picked : allClips.slice(0, 4);
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const txt = String((clip && clip.text) || clip || "").trim();
      if (!txt) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sanc-chip";
      btn.title = txt;
      btn.textContent = txt;
      btn.onclick = () => {
        const inp = this.hudLayer && this.hudLayer.querySelector("#sancParrotPhraseInp");
        if (inp) inp.value = txt;
        this._speakParrotPhrase(txt);
      };
      wrap.appendChild(btn);
    }
  }

  _renderParrotMemoryList() {
    if (!this.hudLayer) return;
    const listEl = this.hudLayer.querySelector("#sancParrotMemoryList");
    const countEl = this.hudLayer.querySelector("#sancParrotMemCount");
    const clearBtn = this.hudLayer.querySelector("#sancBtnParrotClearMem");
    if (!listEl) return;
    const mem = window.STORM_PARROT_MEMORY;
    const entries = mem && typeof mem.getEntries === "function" ? mem.getEntries() : [];
    if (countEl) countEl.textContent = String(entries.length);
    if (clearBtn) clearBtn.disabled = entries.length === 0;
    listEl.textContent = "";

    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "sanc-parrot-mem-empty";
      empty.textContent = this.tf("sanc_parrot_mem_empty", "Пока нет запомненных фраз");
      listEl.appendChild(empty);
      return;
    }

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.id) continue;
      const row = document.createElement("div");
      row.className = "sanc-parrot-mem-item";

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "sanc-parrot-mem-play";
      playBtn.title = String(entry.text || "");

      const tag = document.createElement("small");
      tag.style.flex = "0 0 auto";
      tag.style.fontSize = "9.5px";
      tag.style.fontWeight = "800";
      tag.style.padding = "1px 4px";
      tag.style.borderRadius = "4px";
      tag.style.border = "1px solid var(--border)";
      tag.style.color = entry.has_audio ? "var(--ico-rose, #e11d48)" : "var(--ico-sky, #0284c7)";
      tag.textContent = entry.has_audio
        ? (entry.duration_sec > 0 ? `${Number(entry.duration_sec).toFixed(1)}s` : "MIC")
        : "TXT";

      const labelSpan = document.createElement("span");
      labelSpan.className = "sanc-parrot-mem-text";
      // STRICT XSS safety: ALWAYS use textContent for parrot_memory entries!
      labelSpan.textContent = String(entry.text || "");

      playBtn.appendChild(tag);
      playBtn.appendChild(labelSpan);
      playBtn.onclick = () => {
        this._speakParrotPhrase(entry.text, entry.has_audio ? { memoryId: entry.id } : null);
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "sanc-parrot-mem-del";
      delBtn.title = this.tf("delete", "Удалить");
      delBtn.textContent = "x";
      delBtn.onclick = (ev) => {
        ev.stopPropagation();
        if (mem && typeof mem.deleteEntry === "function") {
          mem.deleteEntry(entry.id).then(() => {
            if (this.active) this._renderParrotMemoryList();
          });
        }
      };

      row.appendChild(playBtn);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    }
  }

  _renderParrotMicStatus() {
    if (!this.hudLayer) return;
    const listenBtn = this.hudLayer.querySelector("#sancBtnParrotListen");
    const listenLbl = this.hudLayer.querySelector("#sancParrotListenLbl");
    const stopBtn = this.hudLayer.querySelector("#sancBtnParrotStopListen");
    const timerEl = this.hudLayer.querySelector("#sancParrotMicTimer");
    const meterEl = this.hudLayer.querySelector("#sancParrotMicMeter");
    const barEl = this.hudLayer.querySelector("#sancParrotMicBar");
    const fbEl = this.hudLayer.querySelector("#sancParrotMicFeedback");
    if (!listenBtn) return;

    const mic = window.STORM_PARROT_MIC;
    const isActive = this._micState !== "idle" && Boolean(mic && typeof mic.isListening === "function" && mic.isListening());
    const maxSec = (mic && mic.MAX_MIC_DURATION_MS ? mic.MAX_MIC_DURATION_MS : 7000) / 1000;

    listenBtn.disabled = isActive;
    listenBtn.classList.toggle("recording", isActive);
    if (stopBtn) stopBtn.classList.toggle("hidden", !isActive);
    if (timerEl) timerEl.classList.toggle("hidden", !isActive);
    if (meterEl) meterEl.classList.toggle("hidden", !isActive);

    if (isActive) {
      const elapsedSec = Math.max(0, (performance.now() - this._micCountdownStart) / 1000);
      const remSec = Math.max(0, maxSec - elapsedSec);
      if (listenLbl) {
        listenLbl.textContent = this.tf("sanc_parrot_listening", "Слушаю...");
      }
      if (timerEl) {
        timerEl.textContent = `${remSec.toFixed(1)}s`;
      }
      if (barEl) {
        const pct = Math.max(8, Math.min(100, Math.round(this._micLevel * 100)));
        barEl.style.width = `${pct}%`;
      }
    } else if (listenLbl) {
      listenLbl.textContent = this.tf("sanc_parrot_listen", "Слушать меня");
    }

    if (fbEl) {
      const msg = this._micErrorMsg || this._micStatusMsg || "";
      fbEl.textContent = msg;
      fbEl.classList.toggle("hidden", !msg);
      fbEl.style.color = this._micErrorMsg ? "var(--ico-rose, #e11d48)" : "var(--ico-emerald, #10b981)";
    }
  }

  _startParrotMic() {
    const mic = window.STORM_PARROT_MIC;
    if (!mic || typeof mic.startListening !== "function") {
      this._micErrorMsg = this.tf("sanc_parrot_mic_denied", "Нет доступа к микрофону");
      this._micStatusMsg = "";
      this._renderParrotMicStatus();
      return;
    }
    const breed = this.settings.pet_breed || "macaw";
    const lang = this._getUiLang();
    this._micErrorMsg = "";
    this._micStatusMsg = "";
    this._micCountdownStart = performance.now();
    this._micLevel = 0.08;
    this._micState = "arming";

    if (this._micUiTimer) { clearInterval(this._micUiTimer); this._micUiTimer = 0; }
    this._micUiTimer = setInterval(() => {
      if (!this.active || this._micState === "idle") {
        clearInterval(this._micUiTimer);
        this._micUiTimer = 0;
        return;
      }
      this._renderParrotMicStatus();
    }, 100);

    mic.startListening({
      breed,
      lang,
      speakViaCallback: true,
      onState: (st, info) => {
        this._micState = st || "idle";
        if (info && typeof info.level === "number") this._micLevel = info.level;
        if (st === "calibrating") this._micCountdownStart = performance.now();
        if (st === "idle") {
          if (this._micUiTimer) { clearInterval(this._micUiTimer); this._micUiTimer = 0; }
        }
        if (this.active) this._renderParrotMicStatus();
      },
      onHeard: (res) => {
        if (!this.active || !res || !res.entry) return { handledSpeech: false };
        this._micErrorMsg = "";
        this._micStatusMsg = this.tf("sanc_parrot_mic_heard", "Попугай запомнил и повторяет!");
        this._renderParrotMemoryList();
        this._renderParrotMicStatus();
        this._speakParrotPhrase(res.text || res.entry.text, {
          memoryId: res.entry.id,
          memoryAudioBuffer: res.audioBuffer || null,
        });
        return { handledSpeech: true };
      },
      onError: (code) => {
        this._micState = "idle";
        if (this._micUiTimer) { clearInterval(this._micUiTimer); this._micUiTimer = 0; }
        this._micStatusMsg = "";
        this._micErrorMsg = code === "mic_denied"
          ? this.tf("sanc_parrot_mic_denied", "Доступ к микрофону отклонён")
          : this.tf("sanc_parrot_mic_denied", "Нет доступа к микрофону");
        if (this.active) this._renderParrotMicStatus();
      },
    });
    this._renderParrotMicStatus();
  }

  _stopParrotMic(discard = false, reason = "user_stop") {
    if (this._micUiTimer) { clearInterval(this._micUiTimer); this._micUiTimer = 0; }
    this._micState = "idle";
    const mic = window.STORM_PARROT_MIC;
    if (mic && typeof mic.stopListening === "function" && mic.isListening()) {
      mic.stopListening({ discard: Boolean(discard), reason });
    }
    this._renderParrotMicStatus();
  }

  _renderParrotTalkContent() {
    this._renderParrotQuickChips();
    this._renderParrotMemoryList();
    this._renderParrotMicStatus();
  }

  bindHudEvents() {
    const q = (id) => this.hudLayer.querySelector(id);
    const back = q("#sancBtnBack");
    if (back) back.onclick = () => this.app && this.app.closeSanctuary();
    this.hudLayer.querySelectorAll("[data-sanc-close]").forEach((b) => {
      b.onclick = () => { this.openPopover = null; this.renderHud(); };
    });

    const winBtn = q("#sancBtnWindow");
    if (winBtn) winBtn.onclick = () => this.setViewMode(this.viewMode === "window" ? "room" : "window");
    const zOut = q("#sancShelfZoomOut");
    if (zOut) zOut.onclick = () => this.setZoom(this.targetZoom / 1.2, 0, 0);
    const zPct = q("#sancShelfZoomPct");
    if (zPct) zPct.onclick = () => this.resetZoom();
    const zIn = q("#sancShelfZoomIn");
    if (zIn) zIn.onclick = () => this.setZoom(this.targetZoom * 1.2, 0, 0);

    const sInp = q("#sancSearchInp");
    if (sInp) {
      sInp.oninput = (e) => {
        this.searchQuery = e.target.value;
        this.renderHud();
        const ni = this.hudLayer.querySelector("#sancSearchInp");
        if (ni) { ni.focus(); ni.setSelectionRange(ni.value.length, ni.value.length); }
      };
      sInp.onkeydown = (e) => {
        if (e.key === "Escape" && (this.searchQuery || (this.hudLayer && this.hudLayer.querySelector(".sanc-search-drop")))) {
          e.preventDefault();
          e.stopPropagation();
          this.searchQuery = "";
          this.renderHud();
        }
      };
    }
    this.hudLayer.querySelectorAll("[data-sanc-pick]").forEach((btn) => {
      btn.onclick = () => { this.searchQuery = ""; this.focusBook(btn.dataset.sancPick); };
    });

    const autoBtn = q("#sancBtnAuto");
    if (autoBtn) autoBtn.onclick = () => this._resetShelfArrangement();

    const intBtn = q("#sancBtnInterior");
    if (intBtn) intBtn.onclick = () => { this.openPopover = this.openPopover === "interior" ? null : "interior"; this.renderHud(); };
    const petBtn = q("#sancBtnPet");
    if (petBtn) petBtn.onclick = () => { this.openPopover = this.openPopover === "pet" ? null : "pet"; this.renderHud(); };
    this.hudLayer.querySelectorAll("[data-sanc-petsp]").forEach((btn) => {
      btn.onclick = () => {
        const sp = btn.dataset.sancPetsp;
        if (sp === "none") {
          this.settings.pet_enabled = false;
          if (this.petRig && this.petRig.state !== "gone") {
            this.petRig.dismiss();
          } else if (this.floorPerch) {
            this.floorPerch.visible = false;
          }
          this.app && this.app.updateSanctuarySettings({ pet_enabled: false }, true);
        } else {
          const wasGone = !this.settings.pet_enabled || !this.petRig || this.petRig.state === "gone" || this.petRig.state === "leaving";
          this.settings.pet_enabled = true;
          this.settings.pet_species = sp;
          const defB = (PET_BREEDS[sp] || PET_BREEDS.cat)[0].id;
          this.settings.pet_breed = defB;
          this._syncShelfPetConfig(!wasGone);
          this.app && this.app.updateSanctuarySettings({ pet_enabled: true, pet_species: sp, pet_breed: defB }, true);
        }
        this.renderHud();
      };
    });
    this.hudLayer.querySelectorAll("[data-sanc-breed]").forEach((btn) => {
      btn.onclick = () => {
        this.settings.pet_breed = btn.dataset.sancBreed;
        this._syncShelfPetConfig(true);
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ pet_breed: this.settings.pet_breed }, true);
      };
    });
    const flyBtn = q("#sancBtnParrotFly");
    if (flyBtn) flyBtn.onclick = () => {
      if (this.petRig && typeof this.petRig.flyToNextPerch === "function") {
        this.petRig.flyToNextPerch();
      }
    };
    const parrotInp = q("#sancParrotPhraseInp");
    const parrotSpeakBtn = q("#sancBtnParrotSpeak");
    const parrotRemBtn = q("#sancBtnParrotRemember");
    const parrotRandBtn = q("#sancBtnParrotRandom");
    const parrotRecallBtn = q("#sancBtnParrotRecall");
    const parrotClearBtn = q("#sancBtnParrotClearMem");
    const parrotListenBtn = q("#sancBtnParrotListen");
    const parrotStopBtn = q("#sancBtnParrotStopListen");

    if (parrotSpeakBtn) {
      parrotSpeakBtn.onclick = () => {
        const phrase = parrotInp ? parrotInp.value : "";
        this._speakParrotPhrase(phrase);
      };
    }
    if (parrotRemBtn) {
      parrotRemBtn.onclick = () => {
        const phrase = (parrotInp ? parrotInp.value : "").trim();
        if (!phrase) return;
        const mem = window.STORM_PARROT_MEMORY;
        if (mem && typeof mem.addTextPhrase === "function") {
          mem.addTextPhrase(phrase, { breed: this.settings.pet_breed || "macaw", lang: this._getUiLang() });
          this._renderParrotMemoryList();
        }
        this._speakParrotPhrase(phrase);
      };
    }
    if (parrotInp) {
      parrotInp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          this._speakParrotPhrase(parrotInp.value);
        }
      };
    }
    if (parrotRandBtn) {
      parrotRandBtn.onclick = () => {
        const pick = this._getRandomParrotPhrase(this.settings.pet_breed || "macaw");
        if (parrotInp) parrotInp.value = pick;
        this._speakParrotPhrase(pick);
      };
    }
    if (parrotRecallBtn) {
      parrotRecallBtn.onclick = () => {
        const mem = window.STORM_PARROT_MEMORY;
        const entry = mem && typeof mem.pickRecallEntry === "function"
          ? mem.pickRecallEntry(this.settings.pet_breed || "macaw")
          : null;
        if (entry) {
          if (parrotInp) parrotInp.value = entry.text;
          this._speakParrotPhrase(entry.text, entry.has_audio ? { memoryId: entry.id } : null);
        } else {
          const fallback = this._getRandomParrotPhrase(this.settings.pet_breed || "macaw");
          if (parrotInp) parrotInp.value = fallback;
          this._speakParrotPhrase(fallback);
        }
      };
    }
    if (parrotClearBtn) {
      parrotClearBtn.onclick = () => {
        const mem = window.STORM_PARROT_MEMORY;
        if (mem && typeof mem.clearAll === "function") {
          mem.clearAll().then(() => {
            this._micStatusMsg = "";
            this._micErrorMsg = "";
            if (this.active) {
              this._renderParrotMemoryList();
              this._renderParrotMicStatus();
            }
          });
        }
      };
    }
    if (parrotListenBtn) {
      parrotListenBtn.onclick = () => this._startParrotMic();
    }
    if (parrotStopBtn) {
      parrotStopBtn.onclick = () => this._stopParrotMic(false, "user_stop");
    }
    if (q("#sancParrotTalkBox")) {
      this._renderParrotTalkContent();
    }
    const pcInp = q("#sancPetColor");
    if (pcInp) pcInp.oninput = (e) => {
      this.settings.pet_color = e.target.value;
      this._syncShelfPetConfig(true);
      this.app && this.app.updateSanctuarySettings({ pet_color: e.target.value }, true);
    };
    const pcRes = q("#sancPetColorReset");
    if (pcRes) pcRes.onclick = () => {
      this.settings.pet_color = "";
      this._syncShelfPetConfig(true);
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ pet_color: "" }, true);
    };
    const lightBtn = q("#sancBtnLight");
    if (lightBtn) lightBtn.onclick = () => { this.openPopover = this.openPopover === "light" ? null : "light"; this.renderHud(); };
    const soundBtn = q("#sancBtnSound");
    if (soundBtn) soundBtn.onclick = () => {
      const next = !(this.settings.sound_enabled !== false);
      this.settings.sound_enabled = next;
      if (next && window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.unlock({ enabled: true, fire: this.settings.light_fire !== false, windowMode: this.settings.light_window || "warm", weatherIntensity: Number(this.settings.weather_intensity ?? 0.65) });
      } else { this.syncAudio(false); }
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ sound_enabled: next }, true);
    };

    this.hudLayer.querySelectorAll("[data-sanc-int]").forEach((btn) => {
      btn.onclick = () => {
        const nextInt = btn.dataset.sancInt;
        this.settings.interior = nextInt;
        this.settings.wall_color = "";
        this.settings.wood_color = "";
        this._cachedIntDef = null;
        const intDef = this.getInteriorDef();
        const seq = this._mountSeq;
        this.renderHud();
        this.readyPromise = Promise.all([
          this._loadRoomAssets(intDef.roomKey, seq),
          this._loadVistaAsset(intDef, seq),
        ]).then(() => {
          if (this.active && seq === this._mountSeq) {
            this._applyInteriorInPlace(nextInt);
          }
        });
        this.app && this.app.updateSanctuarySettings({ interior: this.settings.interior, wall_color: "", wood_color: "" }, true);
      };
    });
    const wallInp = q("#sancWallColor");
    if (wallInp) wallInp.oninput = (e) => {
      this.settings.wall_color = e.target.value;
      this.applyRoomUniforms();
      this.app && this.app.updateSanctuarySettings({ wall_color: e.target.value }, true);
    };
    const woodInp = q("#sancWoodColor");
    if (woodInp) woodInp.oninput = (e) => {
      this.settings.wood_color = e.target.value;
      this.applyRoomUniforms();
      this.app && this.app.updateSanctuarySettings({ wood_color: e.target.value }, true);
    };
    const resetCol = q("#sancColorReset");
    if (resetCol) resetCol.onclick = () => {
      this.settings.wall_color = "";
      this.settings.wood_color = "";
      this.applyRoomUniforms();
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ wall_color: "", wood_color: "" }, true);
    };

    const chkLamp = q("#sancChkLamp");
    if (chkLamp) chkLamp.onchange = (e) => {
      this.settings.light_lamp = e.target.checked;
      this.applyRoomUniforms();
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playPropPlace("brass");
      this.app && this.app.updateSanctuarySettings({ light_lamp: e.target.checked }, true);
    };
    const chkFire = q("#sancChkFire");
    if (chkFire) chkFire.onchange = (e) => {
      this.settings.light_fire = e.target.checked;
      this.applyRoomUniforms();
      this.syncAudio(true);
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playFlameWhoosh(e.target.checked ? 0.9 : 0.4);
      this.app && this.app.updateSanctuarySettings({ light_fire: e.target.checked }, true);
    };
    const chkCandle = q("#sancChkCandle");
    if (chkCandle) chkCandle.onchange = (e) => {
      if (!this.settings.prop_states || typeof this.settings.prop_states !== "object") this.settings.prop_states = {};
      this.settings.prop_states.candle_lit = e.target.checked;
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playFlameWhoosh(e.target.checked ? 0.85 : 0.4);
      this.app && this.app.updateSanctuarySettings({ prop_states: Object.assign({}, this.settings.prop_states) }, true);
    };
    this.hudLayer.querySelectorAll("[data-sanc-win]").forEach((btn) => {
      btn.onclick = () => {
        this.settings.light_window = btn.dataset.sancWin;
        const intDef = this.getInteriorDef();
        const seq = this._mountSeq;
        this.readyPromise = this._loadVistaAsset(intDef, seq).then(() => {
          if (this.active && seq === this._mountSeq) {
            this.rebuildOutdoorWeather();
            this.applyRoomUniforms();
            this.syncAudio(true);
            this.renderHud();
          }
        });
        this.app && this.app.updateSanctuarySettings({ light_window: this.settings.light_window }, true);
      };
    });
    const lvl = q("#sancLightLevel");
    if (window.stormSyncAllRanges && this.hudLayer) window.stormSyncAllRanges(this.hudLayer);
    if (lvl) lvl.oninput = (e) => {
      this.settings.light_level = Number(e.target.value) / 100;
      this.applyRoomUniforms();
      const valEl = e.target.nextElementSibling;
      if (valEl) valEl.textContent = `${e.target.value}%`;
      this.app && this.app.updateSanctuarySettings({ light_level: this.settings.light_level }, true);
    };
    const wInt = q("#sancWeatherInt");
    if (wInt) wInt.oninput = (e) => {
      this.settings.weather_intensity = Number(e.target.value) / 100;
      this.applyRoomUniforms();
      this.syncAudio(false);
      const valEl = e.target.nextElementSibling;
      if (valEl) valEl.textContent = `${e.target.value}%`;
      this.app && this.app.updateSanctuarySettings({ weather_intensity: this.settings.weather_intensity }, true);
    };

    const btnRead = q("#sancBtnRead");
    if (btnRead) btnRead.onclick = () => { if (this.takenBook && this.app) { if (this.app.openSanctuaryBook) this.app.openSanctuaryBook(this.takenBook.userData.book); else this.app.openBook(this.takenBook.userData.book.id); } };
    const btnRead2d = q("#sancBtnRead2d");
    if (btnRead2d) btnRead2d.onclick = () => { if (this.takenBook && this.app) { const bk = this.takenBook.userData.book; if (this.app.openClassicBook) this.app.openClassicBook(bk); else this.app.openBook(bk.id); } };
    const btnDetails = q("#sancBtnDetails");
    if (btnDetails) btnDetails.onclick = () => { if (this.takenBook && this.app) this.app.openBookDetailsModal(this.takenBook.userData.book); };
    const btnPutBack = q("#sancBtnPutBack");
    if (btnPutBack) btnPutBack.onclick = () => this.putBackBook();
  }
}

window.STORM_SANCTUARY = new LivingBookshelfEngine();
window.__STORM_SHELF_DEBUG = {
  get shelf() {
    return window.STORM_SANCTUARY;
  },
  get petRig() {
    return window.STORM_SANCTUARY ? window.STORM_SANCTUARY.petRig : null;
  },
  getMetrics() {
    return window.STORM_SANCTUARY ? window.STORM_SANCTUARY.getDebugMetrics() : null;
  },
};
(function registerShelfLifecycle() {
  const prevPause = window.__stormOnAppPause;
  window.__stormOnAppPause = function () {
    if (typeof prevPause === "function") prevPause();
    if (window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive()) {
      window.STORM_SANCTUARY.pause();
    }
  };
  const prevResume = window.__stormOnAppResume;
  window.__stormOnAppResume = function () {
    if (typeof prevResume === "function") prevResume();
    if (window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive()) {
      window.STORM_SANCTUARY.resume();
    }
  };
  const prevTrim = window.__stormOnTrimMemory;
  window.__stormOnTrimMemory = function () {
    if (typeof prevTrim === "function") prevTrim();
    if (window.STORM_SANCTUARY) {
      window.STORM_SANCTUARY.onTrimMemory();
    }
  };
  if (!window.__STORM_SANCTUARY_UNLOAD_WIRED) {
    window.__STORM_SANCTUARY_UNLOAD_WIRED = true;
    window.addEventListener("beforeunload", () => {
      disposeSharedSanctuaryRenderer();
    });
  }
})();
