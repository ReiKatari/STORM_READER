/* STORM READER - PC-Only Photorealistic 3D Living Study (Stage 1 v3)
 * Studio-photographic architectural rooms + Semantic RGBA/L relighting shader
 * + Real outdoor weather world STRICTLY BEHIND leaded window glass (raindrops/frost/lightning)
 * + Interactive "Look Out the Window" camera zoom
 * + Real user book covers (/api/cover + /api/cover-hd) on sculpted 3D hardcovers
 * + Face-out featured covers + Shadow-catcher shelves + 360-degree drag-to-inspect
 */
import * as THREE from "/vendor/three.module.min.js";
import { SanctuaryPetRig, PET_BREEDS } from "/sanctuary_pets.js";
import { buildParrotPerch3D } from "/sanctuary_props_3d.js";

const INTERIORS = [
  {
    id: "walnut_study",
    nameKey: "sanc_int_walnut",
    roomKey: "walnut",
    wall: "#2c1f17",
    wood: "#4a2c1a",
    brass: "#c19448",
    bg: "#0b0705",
    lampGlow: "#ffd48a",
    lampColor: "#9ee2aa",
    envIntensity: 0.65,
    exposure: 1.03,
    tintWall: "",
    tintWood: "",
    grade: "#fff0dc",
  },
  {
    id: "scandi_oak",
    nameKey: "sanc_int_scandi",
    roomKey: "scandi",
    wall: "#dfd9ce",
    wood: "#c39b6e",
    brass: "#b69458",
    bg: "#c9c1b5",
    lampGlow: "#fff1d0",
    lampColor: "#fff0cf",
    envIntensity: 0.85,
    exposure: 1.00,
    tintWall: "",
    tintWood: "",
    grade: "#fffaf2",
  },
  {
    id: "gothic_castle",
    nameKey: "sanc_int_gothic",
    roomKey: "gothic",
    wall: "#56585b",
    wood: "#3a291f",
    brass: "#9f8754",
    bg: "#0c0f14",
    lampGlow: "#ffc67e",
    lampColor: "#ffd89c",
    envIntensity: 0.72,
    exposure: 1.06,
    tintWall: "",
    tintWood: "",
    grade: "#e2eaf6",
  },
  {
    id: "pine_cabin",
    nameKey: "sanc_int_cabin",
    roomKey: "walnut",
    wall: "#5c3c24",
    wood: "#8c572b",
    brass: "#cda155",
    bg: "#1b1008",
    lampGlow: "#ffd498",
    lampColor: "#ffdba2",
    envIntensity: 0.70,
    exposure: 1.05,
    tintWall: "#7d5333",
    tintWood: "#a46a36",
    grade: "#ffe6c4",
  },
  {
    id: "victorian_velvet",
    nameKey: "sanc_int_victorian",
    roomKey: "victorian",
    wall: "#642630",
    wood: "#4a2518",
    brass: "#d0a856",
    bg: "#13070a",
    lampGlow: "#ffd08a",
    lampColor: "#ffb972",
    envIntensity: 0.72,
    exposure: 1.05,
    tintWall: "",
    tintWood: "",
    grade: "#ffe8d6",
  },
  {
    id: "botanical_emerald",
    nameKey: "sanc_int_botanical",
    roomKey: "victorian",
    wall: "#1e4235",
    wood: "#4f321c",
    brass: "#cca454",
    bg: "#0a1511",
    lampGlow: "#ffe0a4",
    lampColor: "#ffdca0",
    envIntensity: 0.74,
    exposure: 1.05,
    tintWall: "#235442",
    tintWood: "#5e3c22",
    grade: "#eef6e8",
  },
  {
    id: "ivory_loft",
    nameKey: "sanc_int_loft",
    roomKey: "scandi",
    wall: "#ebe9e4",
    wood: "#8f8a82",
    brass: "#b69c6e",
    bg: "#d4d0c8",
    lampGlow: "#fff4de",
    lampColor: "#fff6e5",
    envIntensity: 0.88,
    exposure: 1.00,
    tintWall: "#eceae6",
    tintWood: "#989288",
    grade: "#f8f9fc",
  },
  {
    id: "midnight_observatory",
    nameKey: "sanc_int_observatory",
    roomKey: "gothic",
    wall: "#202e4a",
    wood: "#282e44",
    brass: "#cca050",
    bg: "#070a14",
    lampGlow: "#ffdf9e",
    lampColor: "#ffdf9c",
    envIntensity: 0.72,
    exposure: 1.08,
    tintWall: "#243659",
    tintWood: "#2d3550",
    grade: "#d4e2ff",
  },
  {
    id: "autumn_manor",
    nameKey: "sanc_int_autumn",
    roomKey: "walnut",
    wall: "#5a3222",
    wood: "#6c3f24",
    brass: "#d49a4c",
    bg: "#160a06",
    lampGlow: "#ffd18a",
    lampColor: "#ffc880",
    envIntensity: 0.70,
    exposure: 1.05,
    tintWall: "#6e3a24",
    tintWood: "#824926",
    grade: "#ffebd0",
  },
  {
    id: "moonlit_salon",
    nameKey: "sanc_int_moonlit",
    roomKey: "victorian",
    wall: "#2a3346",
    wood: "#36333a",
    brass: "#bfc6d4",
    bg: "#0a0e16",
    lampGlow: "#e2eaff",
    lampColor: "#d8e4ff",
    envIntensity: 0.76,
    exposure: 1.06,
    tintWall: "#2d384f",
    tintWood: "#3c3842",
    grade: "#dce6f8",
  },
  {
    id: "japanese_zen",
    nameKey: "sanc_int_zen",
    roomKey: "scandi",
    wall: "#e2dccb",
    wood: "#8f653c",
    brass: "#b68c4a",
    light: "#fff2d8",
    ambient: "#d9cdb8",
    bgTint: [1.02, 0.96, 0.86],
    wallTint: [1.04, 0.98, 0.88],
    woodTint: [0.82, 0.64, 0.44],
    fireStrength: 0.45,
  },
  {
    id: "cozy_attic",
    nameKey: "sanc_int_attic",
    roomKey: "walnut",
    wall: "#4e3322",
    wood: "#6a4225",
    brass: "#d2a252",
    light: "#ffdba6",
    ambient: "#9c724c",
    bgTint: [1.06, 0.90, 0.74],
    wallTint: [1.08, 0.88, 0.70],
    woodTint: [1.04, 0.84, 0.64],
    fireStrength: 1.15,
  },
];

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
  return tex;
}

function makeSpineTextureSet(book, baseColor, hasBands, seriesNum) {
  const W = 192;
  const H = 768;
  const albCv = document.createElement("canvas");
  albCv.width = W; albCv.height = H;
  const g = albCv.getContext("2d");
  const metCv = document.createElement("canvas");
  metCv.width = W; metCv.height = H;
  const mg = metCv.getContext("2d");
  mg.fillStyle = "#080808"; mg.fillRect(0, 0, W, H);
  const rghCv = document.createElement("canvas");
  rghCv.width = W; rghCv.height = H;
  const rg = rghCv.getContext("2d");
  rg.fillStyle = "#aeaeae"; rg.fillRect(0, 0, W, H);

  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0.0, shadeHex(baseColor, -0.18));
  grad.addColorStop(0.22, baseColor);
  grad.addColorStop(0.5, shadeHex(baseColor, 0.08));
  grad.addColorStop(0.78, baseColor);
  grad.addColorStop(1.0, shadeHex(baseColor, -0.18));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const vGrad = g.createLinearGradient(0, 0, 0, H);
  vGrad.addColorStop(0, "rgba(0,0,0,0.28)");
  vGrad.addColorStop(0.09, "rgba(0,0,0,0)");
  vGrad.addColorStop(0.91, "rgba(0,0,0,0)");
  vGrad.addColorStop(1, "rgba(0,0,0,0.34)");
  g.fillStyle = vGrad;
  g.fillRect(0, 0, W, H);

  const foil = isDarkHex(baseColor) ? "#e8c46e" : "#24160a";
  const drawFoil = (fn) => {
    g.fillStyle = foil; g.strokeStyle = foil; fn(g);
    if (isDarkHex(baseColor)) {
      mg.fillStyle = "#e6e6e6"; mg.strokeStyle = "#e6e6e6"; fn(mg);
      rg.fillStyle = "#3c3c3c"; rg.strokeStyle = "#3c3c3c"; fn(rg);
    }
  };

  const bandYs = hasBands ? [76, 168, 600, 692] : [48, 720];
  drawFoil((ctx) => {
    for (const y of bandYs) {
      ctx.fillRect(14, y - 4, W - 28, 3);
      ctx.fillRect(14, y + 4, W - 28, 3);
    }
    if (hasBands) {
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 192, W - 40, 384);
    }
  });

  const maxTitleLen = hasBands ? 316 : 540;
  let title = String(book.title || "Untitled").trim();
  const titleCY = 384;
  g.save(); mg.save(); rg.save();
  g.translate(W * 0.5, titleCY); mg.translate(W * 0.5, titleCY); rg.translate(W * 0.5, titleCY);
  g.rotate(-Math.PI * 0.5); mg.rotate(-Math.PI * 0.5); rg.rotate(-Math.PI * 0.5);
  let fs = 30;
  g.font = `700 ${fs}px Georgia, "Times New Roman", serif`;
  while (g.measureText(title).width > maxTitleLen && fs > 18) {
    fs -= 2;
    g.font = `700 ${fs}px Georgia, "Times New Roman", serif`;
  }
  if (g.measureText(title).width > maxTitleLen) {
    while (title.length > 2 && g.measureText(title + "...").width > maxTitleLen) title = title.slice(0, -1);
    title += "...";
  }
  drawFoil((ctx) => {
    ctx.font = `700 ${fs}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(title, 0, 0);
  });
  g.restore(); mg.restore(); rg.restore();

  const badge = (seriesNum !== null && seriesNum !== undefined && String(seriesNum).trim())
    ? String(seriesNum).trim()
    : (book.format ? String(book.format).toUpperCase() : "");
  if (badge) {
    const by = hasBands ? 646 : 676;
    drawFoil((ctx) => {
      ctx.font = `700 ${seriesNum ? 28 : 20}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(badge, W * 0.5, by);
    });
  }

  const map = new THREE.CanvasTexture(albCv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const metalnessMap = new THREE.CanvasTexture(metCv); metalnessMap.colorSpace = THREE.NoColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rghCv); roughnessMap.colorSpace = THREE.NoColorSpace;
  return { map, metalnessMap, roughnessMap };
}

function makeMinimalLeatherCoverTexture(book, baseColor, isBack = false) {
  const W = 512;
  const H = 768;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, shadeHex(baseColor, 0.10));
  grad.addColorStop(0.5, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, -0.16));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const foil = isDarkHex(baseColor) ? "#e8c474" : "#26180a";
  g.strokeStyle = foil;
  g.lineWidth = 3;
  g.strokeRect(36, 36, W - 72, H - 72);
  g.lineWidth = 1.2;
  g.strokeRect(48, 48, W - 96, H - 96);

  const safeW = W - 150;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = isDarkHex(baseColor) ? "#f9ecc8" : "#201308";

  if (isBack) {
    const wrapped = wrapTextClamped(g, book.title || "", safeW, 3, 30, 18, 'Georgia, "Times New Roman", serif');
    g.font = `700 ${wrapped.size}px Georgia, "Times New Roman", serif`;
    wrapped.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, 220 + i * wrapped.size * 1.28));

    const metaLines = [];
    if (Array.isArray(book.authors) && book.authors.length) metaLines.push(book.authors.join(", "));
    if (book.series) metaLines.push(book.series + (book.series_index ? ` #${book.series_index}` : ""));
    if (book.format) metaLines.push(`${String(book.format).toUpperCase()} - ${book.total_pages || "?"} p.`);
    g.fillStyle = foil;
    g.fillRect(W * 0.5 - 56, 340, 112, 2);
    g.fillStyle = isDarkHex(baseColor) ? "rgba(249,236,200,0.82)" : "rgba(32,19,8,0.8)";
    let my = 398;
    for (const ml of metaLines) {
      const w = wrapTextClamped(g, ml, safeW, 2, 22, 15, 'Georgia, "Times New Roman", serif');
      g.font = `500 ${w.size}px Georgia, "Times New Roman", serif`;
      w.lines.forEach((ln) => { g.fillText(ln, W * 0.5, my); my += w.size * 1.32; });
      my += 12;
    }
    g.font = `600 13px "Century Gothic", sans-serif`;
    g.globalAlpha = 0.55;
    g.fillText("STORM READER", W * 0.5, H - 78);
    g.globalAlpha = 1;
  } else {
    const wrapped = wrapTextClamped(g, book.title || "Untitled", safeW, 4, 40, 20, 'Georgia, "Times New Roman", serif');
    g.font = `700 ${wrapped.size}px Georgia, "Times New Roman", serif`;
    const lh = wrapped.size * 1.28;
    const sy = 310 - ((wrapped.lines.length - 1) * lh) * 0.5;
    wrapped.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, sy + i * lh));

    g.fillStyle = foil;
    g.fillRect(W * 0.5 - 58, 495, 116, 2);
    const auth = Array.isArray(book.authors) && book.authors.length ? book.authors[0] : "";
    if (auth) {
      const aw = wrapTextClamped(g, auth, safeW, 2, 24, 16, 'Georgia, "Times New Roman", serif');
      g.font = `500 ${aw.size}px Georgia, "Times New Roman", serif`;
      aw.lines.forEach((ln, i) => g.fillText(ln, W * 0.5, 558 + i * aw.size * 1.24));
    }
    decoratePhysicalCover(g, W, H);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makePlaqueTexture(label, brassHex) {
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 72;
  const g = cv.getContext("2d");
  const base = shadeHex(brassHex, -0.05);
  const grad = g.createLinearGradient(0, 0, 0, 72);
  grad.addColorStop(0, shadeHex(base, 0.14));
  grad.addColorStop(0.5, base);
  grad.addColorStop(1, shadeHex(base, -0.14));
  g.fillStyle = grad; g.fillRect(0, 0, 512, 72);
  g.strokeStyle = "rgba(24,14,4,0.88)"; g.lineWidth = 4; g.strokeRect(4, 4, 504, 64);
  g.strokeStyle = "rgba(255,232,174,0.34)"; g.lineWidth = 1.5; g.strokeRect(9, 9, 494, 54);
  let txt = String(label || "").trim();
  if (txt.length > 26) txt = txt.slice(0, 24) + "...";
  let fs = 30;
  g.font = `700 ${fs}px Georgia, "Times New Roman", serif`;
  while (g.measureText(txt).width > 432 && fs > 18) { fs -= 2; g.font = `700 ${fs}px Georgia, "Times New Roman", serif`; }
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "rgba(255,240,198,0.28)"; g.fillText(txt, 256, 38);
  g.fillStyle = "#160b03"; g.fillText(txt, 256, 36);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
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
  uniform float uBrightness;
  uniform float uWeatherMode; // 0=warm, 1=sun, 2=rain, 3=storm, 4=snow, 5=night
  uniform float uLightning;
  uniform vec2 uLampUv;
  uniform vec2 uHearthUv;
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
    for (int i = 0; i < 4; i++) {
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
      // Subtle heat-shimmer ripple on back-wall soot above active flames
      if (uFireOn > 0.01 && hl.y > 0.35) {
        float shimmer = sin(hl.y * 28.0 - uTime * 9.5 + hl.x * 12.0) * 0.0022 * uFireOn;
        vec3 backWarm = texture2D(tRoom, clamp(vUv + vec2(shimmer, 0.0), 0.002, 0.998)).rgb;
        cavity = mix(cavity, backWarm * 0.24, 0.42);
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
        float flick = 0.86 + 0.09 * sin(uTime * 7.3) + 0.06 * sin(uTime * 19.1) + 0.04 * sin(uTime * 31.4);
        // 3-layer domain-warped turbulent licking flames (sculpted crimson->orange->gold, NO blown white blob!)
        float tx = (hl.x - 0.5) * 2.0;
        float adv1 = fbm(vec2(hl.x * 5.2, hl.y * 4.4 - uTime * 3.1));
        float adv2 = fbm(vec2(hl.x * 8.6 + 4.3, hl.y * 6.4 - uTime * 5.0));
        float warpX = (adv1 - 0.5) * 0.44 + (adv2 - 0.5) * 0.24;

        // 3 distinct separated swirling flame tongues curling gracefully upward
        float tL = exp(-pow((tx + 0.40 + warpX * 0.95 + sin(uTime * 5.4 + hl.y * 6.8) * 0.08) / mix(0.22, 0.065, hl.y), 2.0));
        float tC = exp(-pow((tx - 0.02 + warpX * 1.15 + sin(uTime * 6.8 + hl.y * 8.2 + 1.1) * 0.09) / mix(0.28, 0.080, hl.y), 2.0));
        float tR = exp(-pow((tx - 0.38 + warpX * 0.95 + cos(uTime * 5.9 + hl.y * 7.0) * 0.08) / mix(0.21, 0.060, hl.y), 2.0));
        float tongues = tL * 0.85 + tC * 1.05 + tR * 0.80;

        // High-frequency carved negative-space licks so flames look sharp & photographic
        float lick = fbm(vec2((tx + warpX * 1.1) * 6.4, hl.y * 5.2 - uTime * 6.0));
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
      float flick = 0.84 + 0.12 * sin(uTime * 7.3) + 0.07 * sin(uTime * 19.1) + 0.04 * sin(uTime * 31.4);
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
      float emberWave = 0.86 + 0.14 * sin(uTime * 4.8 + vUv.x * 13.0);
      lit += (col * 0.78 + vec3(0.16, 0.055, 0.012)) * vec3(1.0, 0.52, 0.16) * floorPool * emberWave * 0.54;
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
  uniform float uWeatherMode;
  uniform float uLightning;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec2 uv = vUv;
    // Subtle breeze sway in upper foliage!
    float breeze = (uWeatherMode > 2.5 && uWeatherMode < 3.5) ? 0.008 * uIntensity : 0.0025;
    uv.x += sin(uTime * 1.3 + uv.y * 4.2) * breeze * smoothstep(0.25, 0.9, uv.y);
    vec3 col = texture2D(tOut, clamp(uv, 0.002, 0.998)).rgb;

    if (uWeatherMode < 0.5) {
      col *= vec3(1.02, 0.97, 0.90);
    } else if (uWeatherMode < 1.5) {
      col *= vec3(1.12, 1.06, 0.92);
    } else if (uWeatherMode < 2.5) {
      col *= vec3(0.76, 0.84, 0.94);
    } else if (uWeatherMode < 3.5) {
      col *= vec3(0.56, 0.65, 0.78);
    } else if (uWeatherMode < 4.5) {
      col *= vec3(0.95, 0.99, 1.08);
    } else if (uWeatherMode < 5.5) {
      col *= vec3(0.26, 0.34, 0.55);
    } else {
      col *= vec3(0.68, 0.76, 0.88);
    }
    if (uLightning > 0.01) {
      float skyMask = smoothstep(0.32, 0.85, vUv.y);
      col += vec3(0.55, 0.72, 1.0) * uLightning * (0.35 + 0.85 * skyMask);
    }
    gl_FragColor = vec4(col, 1.0);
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
      // Crisp sliding raindrops & glistening condensation streaks strictly on the glass panes!
      float r1 = rainDropLayer(vUv * vec2(1.78, 1.0), uTime * (0.5 + uIntensity * 0.5), 30.0);
      float r2 = rainDropLayer(vUv * vec2(1.78, 1.0) + 17.3, uTime * (0.75 + uIntensity * 0.65), 48.0);
      float r3 = rainDropLayer(vUv * vec2(1.78, 1.0) + 5.7, uTime * (0.35 + uIntensity * 0.4), 72.0);
      float drops = clamp(r1 + r2 * 0.82 + r3 * 0.55, 0.0, 1.0) * (0.7 + 0.5 * uIntensity);
      vec3 dropCol = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 1.0, 1.0), uLightning * 0.85);
      sheen += dropCol * drops * 1.15;
      alpha = drops * 0.66;
      // Faint cool mist veil on cold window glass
      alpha += 0.08 * uIntensity;
      sheen += vec3(0.56, 0.68, 0.86) * 0.08 * uIntensity;
    } else if (uWeatherMode > 3.5 && uWeatherMode < 4.5) {
      // Delicate icy crystalline frost rim near outer window pane edges
      vec2 edge = abs(vUv - vec2(0.16, 0.55));
      float n = hash21(floor(vUv * vec2(320.0, 180.0)));
      float frost = smoothstep(0.04, 0.22, edge.x * 0.8 + edge.y * 0.45) * (0.55 + 0.45 * n) * 0.42 * uIntensity;
      sheen = vec3(0.84, 0.92, 1.0);
      alpha = frost;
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
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = fract(sin(dot(instanceMatrix[3].xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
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
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.72);
    this.lightningTimer = 4.5;
    this.lightningFlash = 0;
    this.lightningSeed = 1.0;

    this.edgeTex = null;
    this.aoStripTex = null;
    this.contactShadowTex = null;
    this.readyPromise = Promise.resolve();
  }

  getInteriorDef() {
    const id = (this.settings && this.settings.interior) || "walnut_study";
    return INTERIORS.find((x) => x.id === id) || INTERIORS[0];
  }

  t(k) {
    return this.app ? this.app.t(k) : k;
  }

  isActive() {
    return this.active;
  }

  whenReady() {
    return Promise.all([this.readyPromise, Promise.allSettled(this._pendingLoads.slice())]);
  }

  mount(container, app) {
    this.unmount();
    this.container = container;
    this.app = app;
    this.active = true;
    this.books = (app.state.books || []).filter((b) => b.status !== "trash");
    this.collections = app.state.collections || [];
    this.settings = Object.assign({}, app.state.settings.sanctuary || {});

    this.container.innerHTML = "";
    const canvasHost = document.createElement("div");
    canvasHost.className = "sanctuary-canvas-host";
    this.host = canvasHost;
    this.container.appendChild(canvasHost);

    this.hudLayer = document.createElement("div");
    this.hudLayer.className = "sanctuary-hud-layer";
    this.container.appendChild(this.hudLayer);

    this.tooltipEl = document.createElement("div");
    this.tooltipEl.className = "sanc-tooltip hidden";
    this.container.appendChild(this.tooltipEl);

    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: false });
    } catch (err) {
      canvasHost.innerHTML = `<div class="sanc-fallback">WebGL unavailable: ${String(err)}</div>`;
      this.renderHud();
      return;
    }

    const isMobile = Boolean((this.app && this.app.isAndroid && this.app.isAndroid()) || window.innerWidth <= 820);
    const w = Math.max(320, canvasHost.clientWidth || container.clientWidth || window.innerWidth);
    const h = Math.max(240, canvasHost.clientHeight || container.clientHeight || window.innerHeight - 40);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    canvasHost.appendChild(this.renderer.domElement);
    this._contextLost = false;
    this._onCtxLost = (ev) => { ev.preventDefault(); this._contextLost = true; };
    this._onCtxRestored = () => { this._contextLost = false; if (this.active) this.rebuildScene(); };
    this.renderer.domElement.addEventListener("webglcontextlost", this._onCtxLost, false);
    this.renderer.domElement.addEventListener("webglcontextrestored", this._onCtxRestored, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, w / h, 0.1, 80);
    this.computeCameraFit(w, h);
    this.camera.position.set(0, 0, this.baseCamZ);

    this.edgeTex = makePageEdgeTexture();
    this.aoStripTex = makeUnderShelfAOTexture();
    this.contactShadowTex = makeContactShadowTexture();

    this.scene.add(this.outdoorGroup);
    this.scene.add(this.roomGroup);
    this.scene.add(this.shadowGroup);
    this.scene.add(this.plaquesGroup);
    this.scene.add(this.booksGroup);
    if (this.floorPerch) {
      this.scene.remove(this.floorPerch);
      if (this.floorPerch.userData && typeof this.floorPerch.userData.dispose === 'function') this.floorPerch.userData.dispose();
      this.floorPerch = null;
    }
    this.floorPerch = buildParrotPerch3D({ height: 1.56, radius: 0.36, barWidth: 0.84 });
    this.floorPerch.visible = false;
    this.scene.add(this.floorPerch);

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
    this.petRig.group.renderOrder = 25;
    if (this.petRig.mesh) this.petRig.mesh.renderOrder = 26;
    this.scene.add(this.petRig.group);
    fetch('/sanctuary/tex/props_pets_meta.json').then((r) => r.ok ? r.json() : null).then((pm) => {
      if (this.petRig && pm) {
        this.petRig.setMeta(pm);
        this._syncShelfPetConfig(true);
      }
    }).catch(() => {});
    this._syncShelfPetConfig(true);

    this.buildLights();
    this.buildDropMarker();
    this.bindEvents(this.renderer.domElement);
    this.renderHud();
    this.syncAudio(false);

    // Load rooms_meta.json + core PBR/IBL textures + active room textures
    this.readyPromise = this.bootstrapAssets().then(() => {
      if (!this.active) return;
      this.rebuildScene();
    });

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
    for (const [bookId, entry] of this.coverCache.entries()) {
      const isTaken = this.takenBook && this.takenBook.userData && this.takenBook.userData.bookId === bookId;
      if (entry && entry.hdTex && !isTaken) {
        entry.hdTex.dispose();
        entry.hdTex = null;
      }
    }
    if (!this.active) {
      for (const entry of this.coverCache.values()) {
        if (entry.thumbTex) entry.thumbTex.dispose();
        if (entry.hdTex) entry.hdTex.dispose();
      }
      this.coverCache.clear();
      for (const tex of this.texCache.values()) tex.dispose();
      this.texCache.clear();
    }
    if (this.renderer && this.renderer.renderLists) {
      this.renderer.renderLists.dispose();
    }
  }

  computeCameraFit(w, h) {
    const vpAspect = Math.max(0.45, w / Math.max(1, h));
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
    const dRef = 15.1;
    this.H_room = 2 * dRef * tanHalf;
    this.W_room = this.H_room * ROOM_ASPECT;
    const dH = (this.H_room * 0.5) / tanHalf;
    // Contain/safe-fit clamp: never crop top/bottom on ultrawide and keep shelf/pet/hearth framed on portrait/narrow
    const safeW = this.W_room * 0.84;
    const dSafeW = (safeW * 0.5) / (tanHalf * vpAspect);
    const fitDist = Math.max(dH * 0.99, Math.min(dSafeW, dH * 1.95));
    this.baseCamZ = PLANE_Z + fitDist;
  }

  _loadTex(name, isColor = true) {
    if (this.texCache.has(name)) return Promise.resolve(this.texCache.get(name));
    return new Promise((resolve) => {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("same-origin");
      loader.load(
        `/sanctuary/tex/${name}`,
        (tex) => {
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = 4;
          if (name.startsWith("leather_") || name.startsWith("linen_")) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          if (!this.active || !this.renderer || !this.scene) {
            tex.dispose();
            resolve(null);
            return;
          }
          if (name === "study_env.jpg") {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            try {
              const pmrem = new THREE.PMREMGenerator(this.renderer);
              pmrem.compileEquirectangularShader();
              if (this.envRT) this.envRT.dispose();
              this.envRT = pmrem.fromEquirectangular(tex);
              this.scene.environment = this.envRT.texture;
              pmrem.dispose();
            } catch (_e) {}
          }
          this.texCache.set(name, tex);
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  async bootstrapAssets() {
    const metaResp = await fetch("/sanctuary/tex/rooms_meta.json").then((r) => r.json()).catch(() => null);
    this.roomsMeta = metaResp;
    const intDef = this.getInteriorDef();
    await Promise.all([
      this._loadTex("study_env.jpg", true),
      this._loadTex("leather_grain.jpg", true),
      this._loadTex("leather_grain_nrm.jpg", false),
      this._loadTex("linen_cloth.jpg", true),
      this._loadTex("linen_cloth_nrm.jpg", false),
      this._loadRoomAssets(intDef.roomKey),
      this._loadOutdoorAsset(this._outdoorFileForWeather(this.settings.light_window || "warm")),
    ]);
  }

  _loadRoomAssets(roomKey) {
    return Promise.all([
      this._loadTex(`room_${roomKey}.jpg`, true),
      this._loadTex(`room_${roomKey}_nrm.jpg`, false),
      this._loadTex(`room_${roomKey}_mask.png`, false),
      this._loadTex(`room_${roomKey}_fire.png`, false),
    ]);
  }

  _outdoorFileForWeather(win) {
    if (win === "snow") return "out_winter_snow.jpg";
    if (win === "rain" || win === "storm" || win === "hail" || win === "night") return "out_forest_storm.jpg";
    return "out_garden_day.jpg";
  }

  _loadOutdoorAsset(fname) {
    return this._loadTex(fname, true);
  }

  unmount() {
    this.active = false;
    this._paused = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.unbindEvents();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.stopAmbient();
    this.clearGroup(this.outdoorGroup);
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.shadowGroup);
    this.clearGroup(this.plaquesGroup);
    this.clearGroup(this.booksGroup);
    this.bookMeshes = [];
    this.hitProxies = [];
    this.bookById.clear();
    this.shelfDefs = [];
    this.hoveredBook = null;
    this.dragState = null;
    this.inspectDrag = null;
    this.takenBook = null;
    this.openPopover = null;
    this._pendingLoads = [];

    for (const tex of this.texCache.values()) tex.dispose();
    this.texCache.clear();
    if (this.envRT) { this.envRT.dispose(); this.envRT = null; }
    for (const entry of this.coverCache.values()) {
      if (entry.thumbTex) entry.thumbTex.dispose();
      if (entry.hdTex) entry.hdTex.dispose();
    }
    this.coverCache.clear();
    if (this.edgeTex) { this.edgeTex.dispose(); this.edgeTex = null; }
    if (this.aoStripTex) { this.aoStripTex.dispose(); this.aoStripTex = null; }
    if (this.contactShadowTex) { this.contactShadowTex.dispose(); this.contactShadowTex = null; }
    if (this.floorPerch) {
      this.scene.remove(this.floorPerch);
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
    if (this.renderer) {
      if (this._onCtxLost) this.renderer.domElement.removeEventListener("webglcontextlost", this._onCtxLost);
      if (this._onCtxRestored) this.renderer.domElement.removeEventListener("webglcontextrestored", this._onCtxRestored);
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.host = null;
    if (this.container) this.container.innerHTML = "";
  }

  clearGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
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
    if (tex === this.edgeTex || tex === this.aoStripTex || tex === this.contactShadowTex) return true;
    for (const v of this.texCache.values()) if (v === tex) return true;
    for (const e of this.coverCache.values()) if (e.thumbTex === tex || e.hdTex === tex) return true;
    return false;
  }

  buildLights() {
    this.ambientLight = new THREE.AmbientLight(0xffe8cc, 0.72);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xfff0d8, 0x2a1c14, 0.55);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffebc8, 1.35);
    this.keyLight.position.set(-4.5, 4.8, 7.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -9.5;
    this.keyLight.shadow.camera.right = 9.5;
    this.keyLight.shadow.camera.top = 6.5;
    this.keyLight.shadow.camera.bottom = -6.5;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.firePointLight = new THREE.PointLight(0xff8a30, 16, 18, 1.5);
    this.firePointLight.position.set(6.2, -1.8, 2.2);
    this.scene.add(this.firePointLight);

    this.showcaseKey = new THREE.PointLight(0xfff2da, 0, 14, 1.2);
    this.showcaseKey.position.set(-1.6, 1.2, 12.2);
    this.scene.add(this.showcaseKey);

    this.showcaseRim = new THREE.PointLight(0xffca82, 0, 12, 1.3);
    this.showcaseRim.position.set(2.2, 0.9, 8.0);
    this.scene.add(this.showcaseRim);
  }

  buildDropMarker() {
    const geo = new THREE.BoxGeometry(0.036, 1.12, 0.56);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 });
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

    this.books = (books || []).filter((b) => b.status !== "trash");
    this.collections = collections || [];
    this.settings = Object.assign({}, this.settings, sanctuarySettings || {});

    const needRebuild = prevInt !== this.settings.interior || prevMode !== this.settings.shelf_mode || prevLen !== this.books.length;
    if (needRebuild) {
      const intDef = this.getInteriorDef();
      this.readyPromise = this._loadRoomAssets(intDef.roomKey).then(() => {
        if (this.active) this.rebuildScene();
      });
    } else if (prevWin !== this.settings.light_window) {
      this.readyPromise = this._loadOutdoorAsset(this._outdoorFileForWeather(this.settings.light_window || "warm")).then(() => {
        if (this.active) {
          this.rebuildOutdoorWeather();
          this.applyRoomUniforms();
        }
      });
    } else if (prevWall !== this.settings.wall_color || prevWood !== this.settings.wood_color) {
      this.applyRoomUniforms();
    }
    this.applyRoomUniforms();
    this.syncAudio(false);
    this.renderHud();
  }

  rebuildScene() {
    if (!this.roomsMeta || !this.roomsMeta.rooms) return;
    const intDef = this.getInteriorDef();
    const rk = intDef.roomKey;
    const meta = this.roomsMeta.rooms[rk];
    if (!meta) return;

    this.clearGroup(this.outdoorGroup);
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.shadowGroup);
    this.clearGroup(this.plaquesGroup);
    this.clearGroup(this.booksGroup);
    this.bookMeshes = [];
    this.hitProxies = [];
    this.bookById.clear();

    this.scene.background = new THREE.Color(intDef.bg);
    if (this.envRT) {
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = intDef.envIntensity;
    }
    this.renderer.toneMappingExposure = intDef.exposure;

    const roomTex = this.texCache.get(`room_${rk}.jpg`);
    const nrmTex = this.texCache.get(`room_${rk}_nrm.jpg`);
    const maskTex = this.texCache.get(`room_${rk}_mask.png`);
    const fireTex = this.texCache.get(`room_${rk}_fire.png`);
    this.windowRect = meta.window;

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
        uLampOn: { value: 1 },
        uFireOn: { value: 1 },
        uBrightness: { value: 1 },
        uWeatherMode: { value: 0 },
        uLightning: { value: 0 },
        uLampUv: { value: new THREE.Vector2(meta.lamp.cx, 1.0 - meta.lamp.cy) },
        uHearthUv: { value: new THREE.Vector2(meta.hearth.cx, 1.0 - meta.hearth.cy) },
        uHearthRect: { value: new THREE.Vector4(meta.hearth.x0, 1.0 - meta.hearth.y1, meta.hearth.x1, 1.0 - meta.hearth.y0) },
        uWinUv: { value: new THREE.Vector2((meta.window.x0 + meta.window.x1) * 0.5, 1.0 - (meta.window.y0 + meta.window.y1) * 0.5) },
        uTintWood: { value: new THREE.Color(intDef.wood) },
        uHasTintWood: { value: 0 },
        uTintWall: { value: new THREE.Color(intDef.wall) },
        uHasTintWall: { value: 0 },
        uGrade: { value: new THREE.Color(intDef.grade) },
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
    const count = 55;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const life = Math.random();
      const sx = x0 + (x1 - x0) * (0.16 + Math.random() * 0.68);
      const sy = yBot + (yTop - yBot) * (0.10 + life * 0.85);
      pos[i * 3] = sx;
      pos[i * 3 + 1] = sy;
      pos[i * 3 + 2] = PLANE_Z + 0.045;
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.82 * (1.0 - life * 0.65);
      col[i * 3 + 2] = 0.25 * (1.0 - life * 0.85);
      sz[i] = 3.2 + Math.random() * 4.8;
      this.hearthSparkData.push({
        x0, x1, yBot, yTop,
        baseX: sx,
        life,
        speed: 0.35 + Math.random() * 0.45,
        swirl: Math.random() * Math.PI * 2,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 aColor; attribute float aSize;
        varying vec3 vColor; varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vAlpha = 0.92;
          gl_PointSize = aSize * uPixelRatio * (12.0 / max(4.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = exp(-d * d * 18.0);
          gl_FragColor = vec4(vColor * 1.45, glow * vAlpha);
        }
      `,
      uniforms: { uPixelRatio: { value: this.renderer ? this.renderer.getPixelRatio() : 1 } },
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
    const count = 64;
    const pos = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Bias slightly more motes into the left-to-center diagonal window sunbeam zone
      const inBeam = i < 40;
      const u = inBeam ? (0.08 + Math.random() * 0.58) : (0.06 + Math.random() * 0.88);
      const v = inBeam ? (0.14 + Math.random() * 0.72) : (0.10 + Math.random() * 0.82);
      const px = (u - 0.5) * this.W_room * 0.94;
      const py = (0.5 - v) * this.H_room * 0.92;
      const pz = PLANE_Z + 0.22 + Math.random() * 0.82;
      pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz;
      sz[i] = inBeam ? (3.2 + Math.random() * 6.8) : (2.6 + Math.random() * 5.2);
      alpha[i] = inBeam ? (0.12 + Math.random() * 0.24) : (0.06 + Math.random() * 0.14);
      const ph = Math.random() * Math.PI * 2;
      phase[i] = ph;
      this.dustData.push({
        baseX: px, baseY: py, z: pz,
        ph,
        sp: 0.13 + Math.random() * 0.24,
        driftY: 0.03 + Math.random() * 0.05,
        rangeY: this.H_room * 0.88,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute float aPhase;
        varying float vAlpha; varying float vWarm;
        uniform float uPixelRatio; uniform float uTime; uniform float uSunBoost;
        void main() {
          float tw = 0.68 + 0.32 * sin(uTime * 1.15 + aPhase * 3.1);
          vAlpha = aAlpha * tw * uSunBoost;
          vWarm = 0.5 + 0.5 * sin(aPhase * 2.3);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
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
        uPixelRatio: { value: this.renderer ? this.renderer.getPixelRatio() : 1 },
        uTime: { value: 0 },
        uSunBoost: { value: 1.0 },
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
    this.petRig.group.renderOrder = 25;
    if (this.petRig.mesh) this.petRig.mesh.renderOrder = 26;
    const fl = (meta && meta.floor) || { floorY: 0.954, hearthRestU: 0.725, walkMinU: 0.24, walkMaxU: 0.745, perchU: 0.725, petScale: 1.0, darkWoodFloor: true };
    const petZ = -0.35;
    const camDistPlane = Math.max(1.0, this.baseCamZ - PLANE_Z);
    const zProj = Math.max(0.85, (this.baseCamZ - petZ) / camDistPlane);
    const floorWorldY = (0.5 - fl.floorY) * this.H_room * zProj;
    const walkMinU = Math.min(fl.walkMinU ?? 0.24, 0.23);
    const walkMaxU = Math.max(fl.walkMaxU ?? 0.745, 0.775);
    const restX = ((fl.hearthRestU ?? 0.725) - 0.5) * this.W_room * zProj;
    const minX = (walkMinU - 0.5) * this.W_room * zProj;
    const maxX = (walkMaxU - 0.5) * this.W_room * zProj;
    const perchX = ((fl.perchU ?? 0.725) - 0.5) * this.W_room * zProj;
    const petSize = Math.max(1.36, Math.min(1.72, (fl.petScale || 1.0) * 1.52 * (this.H_room / 9.233)));

    if (typeof this.petRig.setFloorBounds === 'function') {
      this.petRig.setFloorBounds({
        minX, maxX, baseY: floorWorldY, z: petZ, exitOffset: 3.4,
        size: petSize, restX, perchX, darkWoodFloor: Boolean(fl.darkWoodFloor),
      });
    } else {
      this.petRig.size = petSize;
      this.petRig.bounds = { minX, maxX, baseY: floorWorldY, z: petZ, exitOffset: 3.4, restX, perchX, darkWoodFloor: Boolean(fl.darkWoodFloor) };
      this.petRig.x = restX;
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
            toPerchWorld("mantel_edge", 0.778, 0.514, -0.34),
            toPerchWorld("window_sill", 0.210, 0.642, -0.36),
          ],
          scandi: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.377, 0.110, -0.32),
            toPerchWorld("shelf_right_crown", 0.621, 0.110, -0.32),
            toPerchWorld("banker_lamp", 0.094, 0.575, -0.34),
            toPerchWorld("desk_corner", 0.190, 0.706, -0.34),
            toPerchWorld("mantel_edge", 0.905, 0.626, -0.34),
            toPerchWorld("window_sill", 0.168, 0.666, -0.36),
          ],
          gothic: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.395, 0.146, -0.32),
            toPerchWorld("shelf_right_crown", 0.608, 0.146, -0.32),
            toPerchWorld("banker_lamp", 0.102, 0.568, -0.34),
            toPerchWorld("chair_backrest", 0.118, 0.705, -0.34),
            toPerchWorld("mantel_edge", 0.855, 0.525, -0.34),
            toPerchWorld("window_sill", 0.188, 0.624, -0.36),
          ],
          victorian: [
            { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
            toPerchWorld("shelf_left_crown", 0.404, 0.118, -0.32),
            toPerchWorld("shelf_right_crown", 0.599, 0.118, -0.32),
            toPerchWorld("banker_lamp", 0.150, 0.608, -0.34),
            toPerchWorld("desk_corner", 0.195, 0.732, -0.34),
            toPerchWorld("mantel_edge", 0.874, 0.605, -0.34),
            toPerchWorld("window_sill", 0.195, 0.692, -0.36),
          ],
        };
        const perches = ROOM_PERCHES[rk] || [
          { id: "floor_stand", x: perchX, barY: barY, z: -0.36 },
          toPerchWorld("shelf_left_crown", (bays[0].x0 + bays[0].x1) * 0.50, Math.max(0.11, bays[0].yTop - 0.02), -0.32),
          toPerchWorld("shelf_right_crown", (bays[1].x0 + bays[1].x1) * 0.50, Math.max(0.11, bays[1].yTop - 0.02), -0.32),
          toPerchWorld("banker_lamp", lm.cx, Math.max(0.45, lm.cy - 0.02), -0.34),
          toPerchWorld("mantel_edge", hr.x0 + 0.02, Math.max(0.42, hr.y0 - 0.08), -0.34),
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
    const fl = (meta && meta.floor) || { hearthRestU: 0.725 };
    const zProj = Math.max(0.85, (this.baseCamZ - (-0.35)) / Math.max(1.0, this.baseCamZ - PLANE_Z));
    const startX = ((fl.hearthRestU ?? 0.725) - 0.5) * this.W_room * zProj;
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
    if (!this.windowRect) return;

    const win = this.settings.light_window || "warm";
    const outFile = this._outdoorFileForWeather(win);
    const outTex = this.texCache.get(outFile);

    // Scale outdoor image generously around the window opening so zoomed-in "Look Out Window" never hits edges!
    const dOut = this.baseCamZ - OUTDOOR_Z;
    const dPlane = this.baseCamZ - PLANE_Z;
    const sp = dOut / dPlane;
    const wxCenter = ((this.windowRect.x0 + this.windowRect.x1) * 0.5 - 0.5) * this.W_room * sp;
    const wyCenter = (0.5 - (this.windowRect.y0 + this.windowRect.y1) * 0.5) * this.H_room * sp;
    const winW = (this.windowRect.x1 - this.windowRect.x0) * this.W_room * sp * 1.48;
    const winH = (this.windowRect.y1 - this.windowRect.y0) * this.H_room * sp * 1.42;
    const bgH = Math.max(winH, winW * 1.5);
    const bgW = bgH / 1.5;

    this.outdoorMat = new THREE.ShaderMaterial({
      vertexShader: ROOM_VERT,
      fragmentShader: OUTDOOR_FRAG,
      uniforms: {
        tOut: { value: outTex },
        uTime: { value: 0 },
        uWeatherMode: { value: this._weatherCode(win) },
        uLightning: { value: 0 },
        uIntensity: { value: Number(this.settings.weather_intensity ?? 0.65) },
      },
    });
    const bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(bgW, bgH), this.outdoorMat);
    bgPlane.position.set(wxCenter, wyCenter, OUTDOOR_Z);
    this.outdoorGroup.add(bgPlane);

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
      bolt.position.set(wxCenter, wyCenter + bgH * 0.08, OUTDOOR_Z + 0.12);
      this.outdoorGroup.add(bolt);
    }

    // ALL precipitation strictly confined between z = -3.3 and z = -1.45 (BEHIND the opaque room wall!)
    if (win === "rain" || win === "storm" || win === "hail") {
      const count = win === "storm" ? 180 : (win === "hail" ? 135 : 110);
      const geo = win === "hail"
        ? new THREE.OctahedronGeometry(0.036, 1)
        : new THREE.PlaneGeometry(0.022, win === "storm" ? 0.92 : 0.65);
      const mat = new THREE.ShaderMaterial({
        vertexShader: RAIN_VERT,
        fragmentShader: RAIN_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(win === "hail" ? "#eaf4ff" : (win === "storm" ? "#b6d2ff" : "#a8c6ea")) },
          uOpacity: { value: win === "hail" ? 0.88 : (win === "storm" ? 0.56 : 0.42) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const inst = new THREE.InstancedMesh(geo, mat, count);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const d = {
          x: wxCenter + (Math.random() - 0.5) * bgW * 0.95,
          y: wyCenter + (Math.random() - 0.5) * bgH * 0.95,
          z: -3.25 + Math.random() * 1.65,
          speed: (win === "hail" ? 11.8 : (win === "storm" ? 9.5 : 6.4)) + Math.random() * 3.0,
          xmin: wxCenter - bgW * 0.5,
          xmax: wxCenter + bgW * 0.5,
          ymin: wyCenter - bgH * 0.5,
          ymax: wyCenter + bgH * 0.5,
        };
        this.weatherData.push(d);
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.z = win === "storm" ? -0.22 : -0.10;
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      this.weatherObj = inst;
      this.outdoorGroup.add(inst);
    } else if (win === "snow") {
      const count = 175;
      const pos = new Float32Array(count * 3);
      const sz = new Float32Array(count);
      const ph = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = wxCenter + (Math.random() - 0.5) * bgW * 0.95;
        pos[i * 3 + 1] = wyCenter + (Math.random() - 0.5) * bgH * 0.95;
        pos[i * 3 + 2] = -3.3 + Math.random() * 1.75;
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
            p.x += sin(uTime * 0.8 + aPhase) * 0.25;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vAlpha = mix(0.35, 0.92, fract(aPhase * 1.7));
            gl_PointSize = aSize * uPixelRatio * (14.0 / max(2.0, -mv.z));
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float soft = exp(-d * d * 12.0) * smoothstep(0.5, 0.08, d);
            gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), soft * vAlpha);
          }
        `,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: this.renderer.getPixelRatio() },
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
    const lampOn = this.settings.light_lamp !== false ? 1.0 : 0.0;
    const fireOn = this.settings.light_fire !== false ? 1.0 : 0.0;
    const wCode = this._weatherCode(this.settings.light_window || "warm");
    const wi = Math.max(0.1, Math.min(1.0, Number(this.settings.weather_intensity ?? 0.65)));

    const customWood = (this.settings.wood_color || "").trim() || intDef.tintWood || "";
    const customWall = (this.settings.wall_color || "").trim() || intDef.tintWall || "";

    if (this.roomMat) {
      this.roomMat.uniforms.uLampOn.value = lampOn;
      this.roomMat.uniforms.uFireOn.value = fireOn;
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
      this.roomMat.uniforms.uGrade.value.set(intDef.grade);
    }
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uWeatherMode.value = wCode;
      this.outdoorMat.uniforms.uIntensity.value = wi;
    }
    if (this.glassMat) {
      this.glassMat.uniforms.uWeatherMode.value = wCode;
      this.glassMat.uniforms.uIntensity.value = wi;
    }

    // Sync 3D book lighting with room weather (deeper shadows inside dark shelves!)
    const isLight = !isDarkHex(intDef.wall);
    let ambI = isLight ? 0.80 : 0.34;
    let keyI = 1.28;
    if (wCode === 1) { ambI *= 1.12; keyI = 1.55; this.keyLight.color.set(0xffe6b8); }
    else if (wCode === 2) { ambI *= 0.82; keyI = 0.95; this.keyLight.color.set(0xb6cff0); }
    else if (wCode === 3) { ambI *= 0.68; keyI = 0.72; this.keyLight.color.set(0x98b6e6); }
    else if (wCode === 4) { ambI *= 0.95; keyI = 1.25; this.keyLight.color.set(0xdbeaff); }
    else if (wCode === 5) { ambI *= 0.56; keyI = 0.55; this.keyLight.color.set(0x88a2d8); }
    else { this.keyLight.color.set(0xffebd0); }
    this.ambientLight.intensity = ambI * bright;
    this.keyLight.intensity = keyI * bright;
    if (this.firePointLight) this.firePointLight.intensity = fireOn * 14 * bright;
  }

  computeShelfDefs(rawBays) {
    const byId = new Map(this.books.map((b) => [b.id, b]));
    const mode = this.settings.shelf_mode || "auto";
    const savedSlots = this.settings.shelf_slots || {};
    const bookZCenter = PLANE_Z + 0.34;
    const scaleP = (this.baseCamZ - bookZCenter) / (this.baseCamZ - PLANE_Z);

    const defs = rawBays.map((b) => {
      const x0 = (b.x0 - 0.5) * this.W_room * scaleP;
      const x1 = (b.x1 - 0.5) * this.W_room * scaleP;
      const yTop = (0.5 - b.yTop) * this.H_room * scaleP;
      const yBottom = (0.5 - b.yBottom) * this.H_room * scaleP;
      return {
        id: b.id,
        row: b.row,
        bay: b.bay,
        x0: x0 + 0.08,
        x1: x1 - 0.08,
        rawX0: x0,
        rawX1: x1,
        cx: (x0 + x1) * 0.5,
        y: yBottom,
        yTop,
        h: yTop - yBottom,
        w: (x1 - x0) - 0.16,
        zCenter: bookZCenter,
        label: "",
        items: [],
      };
    });

    if (mode === "custom" && Object.keys(savedSlots).length > 0) {
      const placed = new Set();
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
    const shFloorMat = new THREE.ShadowMaterial({ opacity: 0.36 });
    const aoMat = new THREE.MeshBasicMaterial({ map: this.aoStripTex, transparent: true, opacity: 0.24, depthWrite: false });
    const brassDark = new THREE.MeshStandardMaterial({ color: shadeHex(intDef.brass, -0.22), roughness: 0.55, metalness: 0.5, envMapIntensity: 0.35 });

    for (const sd of this.shelfDefs) {
      const hasBooks = Array.isArray(sd.items) && sd.items.length > 0;
      // Only place subtle contact shadow catchers on shelves with actual books (ZERO gray boxes on empty bays!)
      if (hasBooks) {
        const ledge = new THREE.Mesh(new THREE.PlaneGeometry(sd.rawX1 - sd.rawX0, 0.72), shFloorMat);
        ledge.rotation.x = -Math.PI * 0.5;
        ledge.position.set(sd.cx, sd.y + 0.002, sd.zCenter);
        ledge.receiveShadow = true;
        this.shadowGroup.add(ledge);

        const aoH = Math.min(0.16, sd.h * 0.16);
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(sd.rawX1 - sd.rawX0, aoH), aoMat);
        ao.position.set(sd.cx, sd.yTop - aoH * 0.5, PLANE_Z + 0.025);
        this.shadowGroup.add(ao);
      }

      // Subtle compact engraved bronze plaque centered along bottom shelf lip
      if (sd.label) {
        const pw = Math.min(1.12, sd.w * 0.44);
        const ph = 0.14;
        const pMat = new THREE.MeshStandardMaterial({
          map: makePlaqueTexture(sd.label, intDef.brass),
          roughness: 0.68,
          metalness: 0.34,
          envMapIntensity: 0.22,
        });
        const frame = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.04, ph + 0.03, 0.022), brassDark);
        frame.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.26);
        this.plaquesGroup.add(frame);
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.028), pMat);
        plaque.position.set(sd.cx, sd.y - ph * 0.5 - 0.012, sd.zCenter + 0.262);
        this.plaquesGroup.add(plaque);
      }
    }
  }

  createBookGroup(bk, baseColor, bookThick, bookH, bookDepth, isClassic, seriesNum) {
    const group = new THREE.Group();
    const nrm = this.texCache.get(isClassic ? "leather_grain_nrm.jpg" : "linen_cloth_nrm.jpg");
    const bt = Math.max(0.012, bookThick * 0.09);
    const ov = Math.max(0.014, bookH * 0.019);
    const arcBulge = Math.min(0.046, bookThick * 0.26);
    const halfChord = bookThick * 0.5;
    const spineR = (halfChord * halfChord + arcBulge * arcBulge) / (2 * arcBulge);
    const halfAng = Math.asin(Math.min(0.99, halfChord / spineR));
    const spineZ = bookDepth * 0.5 - spineR;
    const boardLen = bookDepth - arcBulge;

    // 1. Curved rounded spine
    const spTex = makeSpineTextureSet(bk, baseColor, isClassic, seriesNum);
    const spineMat = new THREE.MeshStandardMaterial({
      map: spTex.map,
      normalMap: nrm,
      normalScale: new THREE.Vector2(isClassic ? 0.75 : 0.5, isClassic ? 0.75 : 0.5),
      metalnessMap: spTex.metalnessMap,
      metalness: 0.90,
      roughnessMap: spTex.roughnessMap,
      roughness: 0.94,
      envMapIntensity: 0.45,
    });
    const spineMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(spineR, spineR, bookH, 14, 1, true, -halfAng, halfAng * 2),
      spineMat
    );
    spineMesh.position.set(0, 0, spineZ);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    group.add(spineMesh);

    // Subtle 3D raised spine hubs for classic/series volumes
    if (isClassic) {
      const ribMat = new THREE.MeshStandardMaterial({ color: shadeHex(baseColor, -0.05), roughness: 0.55, metalness: 0.14 });
      const ribGeo = new THREE.CylinderGeometry(spineR + 0.007, spineR + 0.007, 0.016, 12, 1, true, -halfAng * 0.96, halfAng * 1.92);
      for (const frac of [0.39, 0.28, -0.28, -0.39]) {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        rib.position.set(0, bookH * frac, spineZ);
        group.add(rib);
      }
    }

    // 2. Front (+X) & Back (-X) Overhanging Hardcover Boards
    const cached = this.coverCache.get(bk.id);
    const coverTex = (cached && (cached.hdTex || cached.thumbTex)) || makeMinimalLeatherCoverTexture(bk, baseColor, false);
    const backTex = makeMinimalLeatherCoverTexture(bk, baseColor, true);

    const sideMat = new THREE.MeshStandardMaterial({
      color: shadeHex(baseColor, -0.05),
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.60,
      envMapIntensity: 0.4,
    });
    const coverMat = new THREE.MeshPhysicalMaterial({
      map: coverTex,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.46,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.40,
      envMapIntensity: 0.38,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      normalMap: nrm,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.56,
      envMapIntensity: 0.42,
    });

    const boardGeo = new THREE.BoxGeometry(bt, bookH, boardLen);
    const frontBoard = new THREE.Mesh(boardGeo, [coverMat, sideMat, sideMat, sideMat, sideMat, sideMat]);
    frontBoard.position.set(bookThick * 0.5 - bt * 0.5, 0, -arcBulge * 0.5);
    frontBoard.castShadow = true;
    frontBoard.receiveShadow = true;
    group.add(frontBoard);

    const backBoard = new THREE.Mesh(boardGeo, [sideMat, backMat, sideMat, sideMat, sideMat, sideMat]);
    backBoard.position.set(-bookThick * 0.5 + bt * 0.5, 0, -arcBulge * 0.5);
    backBoard.castShadow = true;
    backBoard.receiveShadow = true;
    group.add(backBoard);

    // 3. Recessed Cream Striated Paper Block
    const pageMat = new THREE.MeshStandardMaterial({ map: this.edgeTex, roughness: 0.94, envMapIntensity: 0.15 });
    const pageBlock = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.05, bookThick - bt * 2.02), bookH - ov * 2.0, boardLen - ov * 0.92),
      pageMat
    );
    pageBlock.position.set(0, 0, -arcBulge * 0.5 + ov * 0.42);
    group.add(pageBlock);

    // 4. Woven Headband & Tailband
    const hbMat = new THREE.MeshStandardMaterial({ map: makeHeadbandTexture(baseColor), roughness: 0.85 });
    const hbGeo = new THREE.CylinderGeometry(spineR - 0.009, spineR - 0.009, 0.018, 10, 1, true, -halfAng * 0.85, halfAng * 1.7);
    for (const sgn of [1, -1]) {
      const hb = new THREE.Mesh(hbGeo, hbMat);
      hb.position.set(0, sgn * (bookH * 0.5 - ov + 0.007), spineZ - 0.003);
      group.add(hb);
    }

    // 5. Shelf contact shadow under book
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(bookThick * 1.65, bookDepth * 1.15),
      new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, opacity: 0.52, depthWrite: false })
    );
    sh.rotation.x = -Math.PI * 0.5;
    sh.position.set(0, -bookH * 0.5 + 0.003, 0);
    group.add(sh);

    // 6. Soft hover glow + raycast hitbox
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0, side: THREE.BackSide });
    group.add(new THREE.Mesh(new THREE.BoxGeometry(bookThick + 0.025, bookH + 0.025, bookDepth + 0.025), rimMat));
    const hit = new THREE.Mesh(new THREE.BoxGeometry(bookThick + 0.02, bookH + 0.02, bookDepth + 0.02), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.ownerBook = group;
    group.add(hit);
    this.hitProxies.push(hit);

    return { group, coverMat, spineMat, backMat, rimMat, spTex };
  }

  buildRealBooks() {
    const byId = new Map(this.books.map((b) => [b.id, b]));
    const seriesColorMap = new Map();
    let sIdx = 0;
    for (const bk of this.books) {
      const ser = (bk.series || "").trim().toLowerCase();
      if (ser && !seriesColorMap.has(ser)) {
        seriesColorMap.set(ser, SERIES_PALETTE[sIdx % SERIES_PALETTE.length]);
        sIdx++;
      }
    }

    for (const sd of this.shelfDefs) {
      const items = sd.items.map((id) => byId.get(id)).filter(Boolean);
      if (!items.length) continue;

      // Decide whether the rightmost book gets displayed FACE-OUT showing its REAL cover!
      const estStandWidth = items.slice(0, -1).length * 0.20 + 0.22;
      const faceOutIdx = (items.length >= 2 && items.length <= 7 && sd.w - estStandWidth >= 0.72) ? (items.length - 1) : -1;

      const maxH = sd.h * 0.84;
      const minH = sd.h * 0.68;
      let xCursor = sd.x0;

      // Auto-compress thickness slightly if many books share a narrow bay (zero overflow outside bay walls!)
      const rawTotal = items.reduce((acc, bk, idx) => {
        if (idx === faceOutIdx) return acc + 0.72;
        const pages = Math.max(80, Math.min(900, Number(bk.total_pages) || 280));
        return acc + Math.max(0.13, Math.min(0.24, 0.12 + pages / 4800)) + 0.012;
      }, 0);
      const squeeze = rawTotal > sd.w ? (sd.w / rawTotal) : 1.0;

      items.forEach((bk, slotIdx) => {
        const isFaceOut = slotIdx === faceOutIdx;
        const serKey = (bk.series || "").trim().toLowerCase();
        const isSeries = Boolean(serKey);
        const hSeed = hashStr(bk.id);
        const cached = this.coverCache.get(bk.id);
        const fallbackColor = isSeries
          ? seriesColorMap.get(serKey)
          : (bk.cover_color && /^#[0-9a-f]{6}$/i.test(bk.cover_color)
              ? bk.cover_color
              : SERIES_PALETTE[hSeed % SERIES_PALETTE.length]);
        const spineColor = (cached && cached.spineColor) || fallbackColor;

        const bookH = Math.min(maxH, isSeries ? (sd.h * 0.79) : (minH + ((hSeed % 13) / 13) * (maxH - minH)));
        const pages = Math.max(80, Math.min(900, Number(bk.total_pages) || 280));
        const bookThick = Math.max(0.10, Math.min(0.24, (0.12 + pages / 4800) * squeeze));
        const bookDepth = Math.min(0.68, bookH * 0.67);
        const serNum = bk.series_index ? String(bk.series_index) : "";
        const isClassic = isSeries || (hSeed % 3 === 0);

        const { group, coverMat, spineMat, backMat, rimMat } = this.createBookGroup(bk, spineColor, bookThick, bookH, bookDepth, isClassic, serNum);

        let homeX, homeY, homeZ, homeRot;
        if (isFaceOut) {
          // Display REAL book cover facing 3/4 forward on right side of shelf bay!
          homeX = Math.min(sd.x1 - bookDepth * 0.45, Math.max(xCursor + bookDepth * 0.46, sd.x1 - bookDepth * 0.56));
          homeY = sd.y + bookH * 0.5;
          homeZ = sd.zCenter + 0.06;
          homeRot = new THREE.Euler(-0.08, -Math.PI * 0.5 + 0.28, 0);
        } else {
          homeX = xCursor + bookThick * 0.5;
          homeY = sd.y + bookH * 0.5;
          homeZ = sd.zCenter + ((hSeed % 9) / 9 - 0.5) * 0.04;
          homeRot = new THREE.Euler(0, 0, (slotIdx === items.length - 1 && items.length < 6 && faceOutIdx === -1) ? -0.07 : 0);
          xCursor += bookThick + 0.014 * squeeze;
        }

        group.position.set(homeX, homeY, homeZ);
        group.rotation.copy(homeRot);
        group.userData = {
          bookId: bk.id,
          book: bk,
          shelfId: sd.id,
          slotIdx,
          bookThick,
          bookH,
          bookDepth,
          homePos: new THREE.Vector3(homeX, homeY, homeZ),
          targetPos: new THREE.Vector3(homeX, homeY, homeZ),
          homeRot: homeRot.clone(),
          targetRot: homeRot.clone(),
          rimMat,
          coverMat,
          spineMat,
          backMat,
          isClassic,
          serNum,
        };

        this.booksGroup.add(group);
        this.bookMeshes.push(group);
        this.bookById.set(bk.id, group);

        // Load REAL cover artwork from /api/cover/{id} and harmonize spine color!
        if (bk.has_cover && !(cached && cached.thumbTex)) {
          this.loadRealCover(bk, group, false);
        }
      });
    }
  }

  loadRealCover(bk, group, useHd = false) {
    const url = useHd ? `/api/cover-hd/${encodeURIComponent(bk.id)}` : `/api/cover/${encodeURIComponent(bk.id)}`;
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "same-origin";
      img.onload = () => {
        if (!this.active) { resolve(false); return; }
        const W = useHd ? 1024 : 512;
        const H = useHd ? 1536 : 768;
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const g = cv.getContext("2d");
        drawCoverFit(g, img, 0, 0, W, H);
        decoratePhysicalCover(g, W, H);

        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;

        const prev = this.coverCache.get(bk.id) || {};
        const spineCol = prev.spineColor || extractSpineColorFromImage(img, bk.cover_color || "#3d2618");
        if (useHd) {
          if (prev.hdTex) prev.hdTex.dispose();
          prev.hdTex = tex;
        } else {
          if (prev.thumbTex) prev.thumbTex.dispose();
          prev.thumbTex = tex;
        }
        prev.spineColor = spineCol;
        // Touch LRU order and enforce strict 48-entry GPU texture cap
        this.coverCache.delete(bk.id);
        this.coverCache.set(bk.id, prev);
        while (this.coverCache.size > 48) {
          const oldKey = this.coverCache.keys().next().value;
          if (!oldKey || oldKey === bk.id) break;
          const oldEntry = this.coverCache.get(oldKey);
          this.coverCache.delete(oldKey);
          if (oldEntry) {
            if (oldEntry.thumbTex) oldEntry.thumbTex.dispose();
            if (oldEntry.hdTex) oldEntry.hdTex.dispose();
          }
        }

        const ud = group.userData;
        if (ud && ud.coverMat) {
          ud.coverMat.map = tex;
          ud.coverMat.needsUpdate = true;
        }
        if (ud && ud.spineMat && !useHd) {
          const sp = makeSpineTextureSet(bk, spineCol, ud.isClassic, ud.serNum);
          if (ud.spineMat.map && !this._isSharedTex(ud.spineMat.map)) ud.spineMat.map.dispose();
          if (ud.spineMat.metalnessMap) ud.spineMat.metalnessMap.dispose();
          if (ud.spineMat.roughnessMap) ud.spineMat.roughnessMap.dispose();
          ud.spineMat.map = sp.map;
          ud.spineMat.metalnessMap = sp.metalnessMap;
          ud.spineMat.roughnessMap = sp.roughnessMap;
          ud.spineMat.needsUpdate = true;
          if (ud.backMat) {
            if (ud.backMat.map && !this._isSharedTex(ud.backMat.map)) ud.backMat.map.dispose();
            ud.backMat.map = makeMinimalLeatherCoverTexture(bk, spineCol, true);
            ud.backMat.needsUpdate = true;
          }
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
    const fireOn = this.settings.light_fire !== false;
    const fireFlicker = 0.84 + 0.14 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 19.1) + 0.05 * Math.sin(t * 31.4);

    if (this.roomMat) {
      this.roomMat.uniforms.uTime.value = t;
      this.roomMat.uniforms.uLightning.value = pulse * wi;
    }
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uTime.value = t;
      this.outdoorMat.uniforms.uLightning.value = pulse * wi;
    }
    if (this.glassMat) {
      this.glassMat.uniforms.uTime.value = t;
      this.glassMat.uniforms.uLightning.value = pulse * wi;
    }
    if (this.lightningMat) {
      this.lightningMat.uniforms.uFlash.value = pulse * wi;
      this.lightningMat.uniforms.uSeed.value = this.lightningSeed;
    }
    if (this.firePointLight && fireOn) {
      this.firePointLight.intensity = 15 * bright * fireFlicker;
    }

    // Animate rising fireplace ember sparks strictly inside firebox opening
    if (this.hearthSparks) {
      this.hearthSparks.visible = fireOn && this.viewMode !== "window";
      if (this.hearthSparks.visible && this.hearthSparkData.length) {
        const pArr = this.hearthSparks.geometry.attributes.position.array;
        const cArr = this.hearthSparks.geometry.attributes.aColor.array;
        for (let i = 0; i < this.hearthSparkData.length; i++) {
          const d = this.hearthSparkData[i];
          d.life += dt * d.speed;
          if (d.life >= 1.0) {
            d.life = 0.0;
            d.baseX = d.x0 + (d.x1 - d.x0) * (0.18 + Math.random() * 0.64);
          }
          const ly = d.yBot + (d.yTop - d.yBot) * (0.08 + d.life * 0.88);
          const lx = d.baseX + Math.sin(t * 2.8 + d.swirl + d.life * 6.0) * 0.12 * (0.3 + d.life);
          pArr[i * 3] = Math.max(d.x0 + 0.04, Math.min(d.x1 - 0.04, lx));
          pArr[i * 3 + 1] = ly;
          const cool = Math.pow(1.0 - d.life, 0.75);
          cArr[i * 3] = 1.0 * cool;
          cArr[i * 3 + 1] = (0.86 - d.life * 0.62) * cool;
          cArr[i * 3 + 2] = (0.28 - d.life * 0.25) * cool;
        }
        this.hearthSparks.geometry.attributes.position.needsUpdate = true;
        this.hearthSparks.geometry.attributes.aColor.needsUpdate = true;
      }
    }

    // Animate backlit floating study dust motes
    if (this.dustMotes) {
      this.dustMotes.visible = this.viewMode !== "window";
      if (this.dustMotes.visible && this.dustData.length) {
        const winMode = this.settings.light_window || "warm";
        const sunBoost = (winMode === "sun" ? 1.35 : (winMode === "warm" ? 1.0 : (winMode === "night" ? 0.52 : 0.72))) * bright;
        if (this.dustMotes.material && this.dustMotes.material.uniforms) {
          this.dustMotes.material.uniforms.uTime.value = t;
          this.dustMotes.material.uniforms.uSunBoost.value = sunBoost;
        }
        const dArr = this.dustMotes.geometry.attributes.position.array;
        for (let i = 0; i < this.dustData.length; i++) {
          const d = this.dustData[i];
          const halfH = d.rangeY * 0.5;
          const wrapY = (((d.baseY + t * d.driftY + halfH) % d.rangeY) + d.rangeY) % d.rangeY - halfH;
          dArr[i * 3] = d.baseX + Math.sin(t * d.sp + d.ph) * 0.28 + Math.cos(t * d.sp * 0.41 + d.ph) * 0.12;
          dArr[i * 3 + 1] = wrapY + Math.cos(t * d.sp * 0.72 + d.ph) * 0.16;
        }
        this.dustMotes.geometry.attributes.position.needsUpdate = true;
      }
    }

    // Animate outdoor precipitation STRICTLY behind window glass!
    if (this.weatherObj) {
      const mode = this.settings.light_window;
      if (mode === "snow") {
        this.weatherObj.material.uniforms.uTime.value = t * (0.65 + wi * 0.75);
      } else if (this.weatherData.length && this.weatherObj.isInstancedMesh) {
        const dummy = new THREE.Object3D();
        const wind = mode === "storm" ? -2.2 * wi : -0.8 * wi;
        for (let i = 0; i < this.weatherData.length; i++) {
          const d = this.weatherData[i];
          d.y -= d.speed * dt * (0.65 + wi * 0.5);
          d.x += wind * dt;
          if (d.y < d.ymin) { d.y = d.ymax; d.x = d.xmin + Math.random() * (d.xmax - d.xmin); }
          if (d.x < d.xmin) d.x = d.xmax;
          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.z = mode === "storm" ? -0.22 : -0.10;
          dummy.updateMatrix();
          this.weatherObj.setMatrixAt(i, dummy.matrix);
        }
        this.weatherObj.instanceMatrix.needsUpdate = true;
      }
    }

    // Smooth camera glide: Full Study View vs "Look Out the Window" View!
    let tCamX = this.mouseNdc.x * 0.14;
    let tCamY = this.mouseNdc.y * 0.09;
    let tCamZ = this.baseCamZ;
    let tLookX = 0, tLookY = 0, tLookZ = PLANE_Z;

    if (this.viewMode === "window" && this.windowRect) {
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5));
      const wcx = ((this.windowRect.x0 + this.windowRect.x1) * 0.5 - 0.5) * this.W_room;
      const wcy = (0.5 - (this.windowRect.y0 + this.windowRect.y1) * 0.5) * this.H_room;
      const wSpanY = (this.windowRect.y1 - this.windowRect.y0) * this.H_room;
      const zoomD = Math.max(3.6, (wSpanY * 0.58) / tanHalf);
      const visHalfH = zoomD * tanHalf;
      const visHalfW = visHalfH * (this.camera.aspect || ROOM_ASPECT);
      const minX = -this.W_room * 0.495 + visHalfW;
      const maxX = this.W_room * 0.495 - visHalfW;
      const minY = -this.H_room * 0.495 + visHalfH;
      const maxY = this.H_room * 0.495 - visHalfH;
      const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, wcx)) : 0;
      const clampedY = minY <= maxY ? Math.max(minY, Math.min(maxY, wcy)) : 0;
      tCamX = clampedX + this.mouseNdc.x * 0.08;
      tCamY = clampedY + this.mouseNdc.y * 0.06;
      tCamZ = PLANE_Z + zoomD;
      tLookX = clampedX; tLookY = clampedY; tLookZ = OUTDOOR_Z;
    }

    const cs = Math.min(1, dt * 4.5);
    this.camera.position.x += (tCamX - this.camera.position.x) * cs;
    this.camera.position.y += (tCamY - this.camera.position.y) * cs;
    this.camera.position.z += (tCamZ - this.camera.position.z) * cs;
    this.camera.lookAt(tLookX, tLookY, tLookZ);

    // Animate all real 3D books + 360-degree lifted hero inspection
    const sp = Math.min(1, dt * 11);
    for (const grp of this.bookMeshes) {
      const ud = grp.userData;
      const isTaken = this.takenBook === grp;
      const isDragged = this.dragState && this.dragState.mesh === grp;
      const isHovered = !this.dragState && !isTaken && this.hoveredBook === grp && this.viewMode === "room";

      if (isTaken) {
        // Scale lifted book cleanly (~62% viewport height, zero top/bottom HUD clipping!)
        const targetScale = 1.98 / Math.max(0.5, ud.bookH);
        grp.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), sp);
        ud.targetPos.set(0, 0.08 + Math.sin(t * 1.1) * 0.02, this.baseCamZ - 5.2);
        ud.targetRot.set(this.takenRotX, this.takenRotY, 0);
        ud.rimMat.opacity += (0.0 - ud.rimMat.opacity) * sp;
      } else {
        grp.scale.lerp(new THREE.Vector3(1, 1, 1), sp);
        if (isDragged) {
          ud.rimMat.opacity += (0.85 - ud.rimMat.opacity) * sp;
        } else if (isHovered) {
          ud.targetPos.set(ud.homePos.x, ud.homePos.y + 0.05, ud.homePos.z + 0.25);
          ud.targetRot.set(0.02, 0.12, 0);
          ud.rimMat.opacity += (0.52 - ud.rimMat.opacity) * sp;
        } else {
          ud.targetPos.copy(ud.homePos);
          ud.targetRot.copy(ud.homeRot);
          ud.rimMat.opacity += (0.0 - ud.rimMat.opacity) * sp;
        }
      }

      grp.position.lerp(ud.targetPos, isDragged ? 0.36 : sp);
      grp.rotation.x += (ud.targetRot.x - grp.rotation.x) * sp;
      grp.rotation.y += (ud.targetRot.y - grp.rotation.y) * sp;
      grp.rotation.z += (ud.targetRot.z - grp.rotation.z) * sp;
    }

    const showMix = this.takenBook ? 1.0 : 0.0;
    this.showcaseKey.position.set(-1.6, 1.4, this.baseCamZ - 1.2);
    this.showcaseKey.intensity += (showMix * 18 - this.showcaseKey.intensity) * Math.min(1, dt * 6);
    this.showcaseRim.position.set(2.2, 0.8, this.baseCamZ - 6.0);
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
      this.petRig.setLighting({
        ambientGain: (isDark ? 0.50 : 0.80) * bright,
        ambientTint: ambTint,
        fireColor: "#ff923a",
        fireAmt: fireOn ? (0.94 * fireFlicker) : 0.05,
        fireDirX: 1.0,
        winColor: winCol,
        winAmt: (winMode === "sun" ? 0.44 : 0.30) + pulse * 0.48,
        groundTint,
        contactAO: 0.44,
        shadowColor: intDef.roomKey === "scandi" ? "#3a3228" : "#0e0804",
        shadowOpacity: isDark ? 0.96 : 0.72,
        reflOpacity: (intDef.roomKey === "scandi" || intDef.roomKey === "gothic") ? 0.0 : 0.14,
      });
      this.petRig.group.visible = this.viewMode !== 'window' && this.petRig.state !== 'gone';
      if (this.floorPerch) {
        const showParrotPerch = this.petRig.species === 'parrot' && (this.settings.pet_enabled !== false || this.petRig.state === 'leaving');
        this.floorPerch.visible = this.viewMode !== 'window' && showParrotPerch && this.petRig.state !== 'gone';
      }
      this.petRig.update(dt, t);
    }
    this.renderer.render(this.scene, this.camera);
  }

  _pickBook(rc) {
    const hits = rc.intersectObjects(this.hitProxies, false);
    return hits.length ? (hits[0].object.userData.ownerBook || null) : null;
  }

  _hitWindow(rc) {
    if (!this.roomPlane || !this.windowRect) return false;
    const hits = rc.intersectObject(this.roomPlane, false);
    if (!hits.length || !hits[0].uv) return false;
    const u = hits[0].uv.x;
    const yn = 1.0 - hits[0].uv.y;
    const wr = this.windowRect;
    return u >= wr.x0 && u <= wr.x1 && yn >= wr.y0 && yn <= wr.y1;
  }

  bindEvents(dom) {
    this._onResize = () => {
      if (!this.active || !this.renderer || !this.camera) return;
      const host = this.host || this.container;
      if (!host) return;
      const w = Math.max(320, host.clientWidth || window.innerWidth);
      const h = Math.max(240, host.clientHeight || window.innerHeight - 40);
      const isMobile = Boolean((this.app && this.app.isAndroid && this.app.isAndroid()) || window.innerWidth <= 820);
      const pr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
      this.renderer.setPixelRatio(pr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.computeCameraFit(w, h);
      this.renderer.setSize(w, h, false);
      if (this.viewMode === "room") {
        this.camera.position.z = this.baseCamZ;
      }
      if (this.hearthSparks && this.hearthSparks.material && this.hearthSparks.material.uniforms && this.hearthSparks.material.uniforms.uPixelRatio) {
        this.hearthSparks.material.uniforms.uPixelRatio.value = pr;
      }
      if (this.dustMotes && this.dustMotes.material && this.dustMotes.material.uniforms && this.dustMotes.material.uniforms.uPixelRatio) {
        this.dustMotes.material.uniforms.uPixelRatio.value = pr;
      }
      this._positionPopovers();
    };
    window.addEventListener("resize", this._onResize);
    if (typeof ResizeObserver === "function" && (this.host || this.container)) {
      if (this._resizeObs) this._resizeObs.disconnect();
      this._resizeObs = new ResizeObserver(() => this._onResize());
      this._resizeObs.observe(this.host || this.container);
    }

    const updateNdc = (ev) => {
      const rect = dom.getBoundingClientRect();
      this.mouseNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.mouseNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    this._onPointerMove = (ev) => {
      if (!this.camera) return;
      updateNdc(ev);

      if (this.inspectDrag && this.takenBook) {
        const dx = ev.clientX - this.inspectDrag.x;
        const dy = ev.clientY - this.inspectDrag.y;
        this.inspectDrag.x = ev.clientX;
        this.inspectDrag.y = ev.clientY;
        this.takenRotY += dx * 0.0085;
        this.takenRotX = Math.max(-0.65, Math.min(0.65, this.takenRotX + dy * 0.006));
        dom.style.cursor = "grabbing";
        return;
      }

      this.raycaster.setFromCamera(this.mouseNdc, this.camera);
      if (this.dragState) {
        if (!this.dragState.moved && Math.hypot(ev.clientX - this.dragState.startX, ev.clientY - this.dragState.startY) > 6) {
          this.dragState.moved = true;
          this.hideTooltip();
          if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPick();
        }
        if (this.dragState.moved) {
          const hitPt = new THREE.Vector3();
          if (this.raycaster.ray.intersectPlane(this.dragPlane, hitPt)) {
            this.dragState.mesh.userData.targetPos.set(hitPt.x, hitPt.y, -0.45);
            this.updateDropTarget(hitPt);
          }
          dom.style.cursor = "grabbing";
        }
        return;
      }

      if (this.takenBook) {
        dom.style.cursor = this._pickBook(this.raycaster) === this.takenBook ? "grab" : "default";
        this.hideTooltip();
        return;
      }

      if (this.viewMode === "window") {
        dom.style.cursor = "zoom-out";
        this.hideTooltip();
        return;
      }

      if (this.petRig && typeof this.petRig.setCursorLook === "function") {
        const hitPt = new THREE.Vector3();
        this.raycaster.ray.intersectPlane(this.dragPlane, hitPt);
        const distPet = Math.hypot(hitPt.x - this.petRig.x, hitPt.y - (this.petRig.y + 0.65));
        const near = Math.max(0, Math.min(1, 1.0 - (distPet - 0.55) / 2.2));
        this.petRig.setCursorLook(this.mouseNdc.x, this.mouseNdc.y, near);
      }
      if (this.petRig && this.petRig.hitTest(this.raycaster)) {
        dom.style.cursor = 'grab';
        this.hideTooltip();
        return;
      }
      const nextHover = this._pickBook(this.raycaster);
      if (nextHover !== this.hoveredBook) {
        this.hoveredBook = nextHover;
        if (nextHover && window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookHover();
      }
      if (nextHover) {
        dom.style.cursor = "grab";
        this.showTooltip(nextHover.userData.book, ev.clientX, ev.clientY);
      } else if (this._hitWindow(this.raycaster)) {
        dom.style.cursor = "zoom-in";
        this.hideTooltip();
      } else {
        dom.style.cursor = "default";
        this.hideTooltip();
      }
    };

    this._onPointerDown = (ev) => {
      if (ev.button !== 0 || !this.camera) return;
      updateNdc(ev);
      if (this.openPopover) { this.openPopover = null; this.renderHud(); }
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);

      if (this.viewMode === "window") {
        this.setViewMode("room");
        return;
      }

      if (!this.takenBook && this.petRig && this.petRig.hitTest(this.raycaster)) {
        this.petRig.stroke(0.22);
        return;
      }
      const grp = this._pickBook(this.raycaster);
      if (this.takenBook) {
        if (grp === this.takenBook) {
          this.inspectDrag = { x: ev.clientX, y: ev.clientY };
          return;
        }
        this.putBackBook();
        if (!grp) return;
      }

      if (!grp) {
        if (this._hitWindow(this.raycaster)) {
          this.setViewMode("window");
        }
        return;
      }

      this.dragState = { mesh: grp, startX: ev.clientX, startY: ev.clientY, moved: false, targetShelf: null, targetSlot: 0 };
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

    this._onPointerUp = () => {
      if (this.inspectDrag) { this.inspectDrag = null; dom.style.cursor = "default"; return; }
      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      this.dropMarker.visible = false;
      dom.style.cursor = "default";
      if (ds.moved && ds.targetShelf) {
        this.commitBookMove(ds.mesh.userData.bookId, ds.targetShelf.id, ds.targetSlot);
      } else if (!ds.moved) {
        this.takeBook(ds.mesh);
      }
    };

    this._onDblClick = (ev) => {
      if (!this.camera) return;
      updateNdc(ev);
      this.raycaster.setFromCamera(this.mouseNdc, this.camera);
      const grp = this._pickBook(this.raycaster);
      if (grp && this.takenBook === grp && this.app) {
        if (this.app.openSanctuaryBook) this.app.openSanctuaryBook(grp.userData.book); else this.app.openBook(grp.userData.book.id);
      }
    };

    this._onPointerCancel = () => {
      this.inspectDrag = null;
      this.dragState = null;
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
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("dblclick", this._onDblClick);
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
    if (this._onPointerUp) window.removeEventListener("pointerup", this._onPointerUp);
    if (this._onPointerCancel) window.removeEventListener("pointercancel", this._onPointerCancel);
    if (this._onFirstInteract) {
      window.removeEventListener("pointerdown", this._onFirstInteract);
      window.removeEventListener("keydown", this._onFirstInteract);
      this._onFirstInteract = null;
    }
    if (this._domRef) {
      if (this._onPointerMove) this._domRef.removeEventListener("pointermove", this._onPointerMove);
      if (this._onPointerDown) this._domRef.removeEventListener("pointerdown", this._onPointerDown);
      if (this._onDblClick) this._domRef.removeEventListener("dblclick", this._onDblClick);
      if (this._onPointerCancel) this._domRef.removeEventListener("pointercancel", this._onPointerCancel);
    }
    this._domRef = null;
  }

  setViewMode(mode) {
    this.viewMode = mode === "window" ? "window" : "room";
    if (this.viewMode === "window") {
      this.takenBook = null;
      this.openPopover = null;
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
    if (!bestShelf || bestDist > 1.2) {
      this.dropMarker.visible = false;
      this.dragState.targetShelf = null;
      return;
    }
    const ids = bestShelf.items.filter((id) => id !== this.dragState.mesh.userData.bookId);
    let bestSlot = ids.length;
    let markerX = bestShelf.x0 + 0.1;
    for (let i = 0; i < ids.length; i++) {
      const m = this.bookById.get(ids[i]);
      if (!m) continue;
      if (hitPt.x < m.userData.homePos.x) {
        bestSlot = i;
        markerX = m.userData.homePos.x - m.userData.bookThick * 0.5 - 0.012;
        break;
      }
      markerX = m.userData.homePos.x + m.userData.bookThick * 0.5 + 0.012;
    }
    this.dragState.targetShelf = bestShelf;
    this.dragState.targetSlot = bestSlot;
    this.dropMarker.position.set(markerX, bestShelf.y + bestShelf.h * 0.44, bestShelf.zCenter + 0.1);
    this.dropMarker.visible = true;
  }

  commitBookMove(bookId, targetShelfId, targetSlot) {
    const slots = {};
    for (const sd of this.shelfDefs) slots[sd.id] = sd.items.filter((id) => id !== bookId);
    if (!slots[targetShelfId]) slots[targetShelfId] = [];
    slots[targetShelfId].splice(Math.max(0, Math.min(slots[targetShelfId].length, targetSlot)), 0, bookId);
    this.settings.shelf_mode = "custom";
    this.settings.shelf_slots = slots;
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
    this.rebuildScene();
    this.renderHud();
    if (this.app) this.app.updateSanctuarySettings({ shelf_mode: "custom", shelf_slots: slots }, true);
  }

  takeBook(grp) {
    this.viewMode = "room";
    this.takenBook = grp;
    this.takenRotY = -Math.PI * 0.5 + 0.38;
    this.takenRotX = 0.04;
    this.hideTooltip();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPick();
    const bk = grp.userData.book;
    if (bk.has_cover) {
      const c = this.coverCache.get(bk.id);
      if (!c || !c.hdTex) {
        this.loadRealCover(bk, grp, true);
      }
    }
    this.renderHud();
  }

  putBackBook() {
    if (!this.takenBook) return;
    this.takenBook = null;
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookPlace();
    this.renderHud();
  }

  focusBook(bookId) {
    const grp = this.bookById.get(bookId);
    if (grp) this.takeBook(grp);
  }

  showTooltip(bk, cx, cy) {
    if (!this.tooltipEl || !this.container) return;
    const rect = this.container.getBoundingClientRect();
    const x = Math.min(rect.width - 260, Math.max(12, cx - rect.left + 16));
    const y = Math.min(rect.height - 110, Math.max(58, cy - rect.top + 14));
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
            <input type="range" id="sancLightLevel" min="40" max="145" value="${brightPct}"/>
            <span class="tabular">${brightPct}%</span>
          </div>
          <div class="sanc-slider-row">
            <span>${this.esc(this.t("sanc_weather_int"))}</span>
            <input type="range" id="sancWeatherInt" min="10" max="100" value="${weatherPct}"/>
            <span class="tabular">${weatherPct}%</span>
          </div>
        </div>
      </div>` : ""}

      ${(() => {
        if (this.openPopover !== "pet") return "";
        const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
        const petSp = this.settings.pet_species === "dog" ? "dog" : (this.settings.pet_species === "parrot" ? "parrot" : "cat");
        const breeds = PET_BREEDS[petSp] || PET_BREEDS.cat;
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
              ${breeds.map((b) => `<button type="button" class="sanc-chip ${this.settings.pet_breed === b.id ? "active" : ""}" data-sanc-breed="${b.id}">${this.esc(this.t(b.nameKey))}</button>`).join("")}
            </div>
          </div>
          <div class="sanc-section">
            ${petSp === "parrot" ? `<button type="button" class="sanc-chip active" id="sancBtnParrotFly">${this.esc(this.t("sanc_act_parrot_fly"))}</button>` : ""}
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
    if (this.takenBook) {
      this.putBackBook();
      return true;
    }
    if (this.viewMode === "window") {
      this.setViewMode("room");
      return true;
    }
    if (this.app && typeof this.app.closeSanctuary === "function") {
      this.app.closeSanctuary();
    } else {
      this.unmount();
    }
    return true;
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
    if (autoBtn) autoBtn.onclick = () => {
      this.settings.shelf_mode = "auto";
      this.settings.shelf_slots = {};
      this.rebuildScene();
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ shelf_mode: "auto", shelf_slots: {} }, true);
    };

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
          this.settings.pet_enabled = true;
          this.settings.pet_species = sp;
          const defB = (PET_BREEDS[sp] || PET_BREEDS.cat)[0].id;
          this.settings.pet_breed = defB;
          this._syncShelfPetConfig(true);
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
        this.settings.interior = btn.dataset.sancInt;
        this.settings.wall_color = "";
        this.settings.wood_color = "";
        const intDef = this.getInteriorDef();
        this.readyPromise = this._loadRoomAssets(intDef.roomKey).then(() => {
          if (this.active) { this.rebuildScene(); this.renderHud(); }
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
      this.app && this.app.updateSanctuarySettings({ light_lamp: e.target.checked }, true);
    };
    const chkFire = q("#sancChkFire");
    if (chkFire) chkFire.onchange = (e) => {
      this.settings.light_fire = e.target.checked;
      this.applyRoomUniforms();
      this.syncAudio(true);
      this.app && this.app.updateSanctuarySettings({ light_fire: e.target.checked }, true);
    };
    this.hudLayer.querySelectorAll("[data-sanc-win]").forEach((btn) => {
      btn.onclick = () => {
        this.settings.light_window = btn.dataset.sancWin;
        this.readyPromise = this._loadOutdoorAsset(this._outdoorFileForWeather(this.settings.light_window)).then(() => {
          if (this.active) {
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
})();
