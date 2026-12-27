// Procedural 3D PBR Desk Props & Parrot T-Perch for STORM READER Sanctuary
// Three.js r170 ES Module - strictly procedural CanvasTextures + GLSL FX
// Grounding invariant: every prop's exact lowest solid vertex sits at local y = 0.000
// Zero-overlap 2D rigid-body physics across desk, side_table, and flank layouts

import * as THREE from "/vendor/three.module.min.js";

export const PROP_DEFS = [
  {
    id: "coffee",
    nameKey: "sanc_prop_coffee",
    group: "drink",
    r: 0.29,
    mass: 1.1,
    mat: "ceramic",
    x: 1.06,
    z: -1.58,
    defaults: {
      desk: [1.06, -1.58],
      side_table: [0.92, -1.58],
      flank: [2.62, -1.28],
    },
  },
  {
    id: "tea",
    nameKey: "sanc_prop_tea",
    group: "drink",
    r: 0.27,
    mass: 0.9,
    mat: "ceramic",
    x: 1.74,
    z: -1.58,
    defaults: {
      desk: [1.74, -1.58],
      side_table: [1.56, -1.58],
      flank: [3.22, -1.24],
    },
  },
  {
    id: "candle",
    nameKey: "sanc_prop_candle",
    r: 0.28,
    mass: 1.1,
    mat: "brass",
    x: -2.34,
    z: -0.26,
    defaults: {
      desk: [-2.34, -0.26],
      side_table: [-2.22, 0.14],
      flank: [-2.54, 0.14],
    },
  },
  {
    id: "lampada",
    nameKey: "sanc_prop_lampada",
    r: 0.25,
    mass: 1.0,
    mat: "glass",
    x: -2.44,
    z: -1.48,
    defaults: {
      desk: [-2.44, -1.48],
      side_table: [-2.20, -0.50],
      flank: [-2.54, -1.02],
    },
  },
  {
    id: "lamp",
    nameKey: "sanc_prop_lamp",
    r: 0.34,
    mass: 2.4,
    mat: "brass",
    x: -3.08,
    z: -1.50,
    defaults: {
      desk: [-3.08, -1.50],
      side_table: [-2.58, -1.14],
      flank: [-3.10, -1.36],
    },
  },
  {
    id: "spectacles",
    nameKey: "sanc_prop_specs",
    r: 0.26,
    mass: 0.35,
    mat: "glass",
    x: -2.38,
    z: 0.42,
    defaults: {
      desk: [-2.38, 0.42],
      side_table: [-1.96, 1.12],
      flank: [-2.62, 0.72],
    },
  },
  {
    id: "hourglass",
    nameKey: "sanc_prop_hourglass",
    r: 0.23,
    mass: 1.2,
    mat: "glass",
    x: 2.36,
    z: 0.24,
    defaults: {
      desk: [2.36, 0.24],
      side_table: [2.34, 0.16],
      flank: [3.16, -0.42],
    },
  },
  {
    id: "pocket_watch",
    nameKey: "sanc_prop_watch",
    r: 0.23,
    mass: 0.6,
    mat: "brass",
    x: 2.18,
    z: 1.00,
    defaults: {
      desk: [2.18, 1.00],
      side_table: [2.18, 0.88],
      flank: [2.60, -0.28],
    },
  },
  {
    id: "inkwell",
    nameKey: "sanc_prop_inkwell",
    r: 0.23,
    mass: 0.8,
    mat: "glass",
    x: 2.52,
    z: 0.56,
    defaults: {
      desk: [2.52, 0.56],
      side_table: [2.46, 0.52],
      flank: [2.62, 0.44],
    },
  },
  {
    id: "plant",
    nameKey: "sanc_prop_plant",
    r: 0.36,
    mass: 1.6,
    mat: "ceramic",
    x: -2.78,
    z: -0.84,
    defaults: {
      desk: [-2.78, -0.84],
      side_table: [-2.42, 0.82],
      flank: [-2.88, -0.52],
    },
  },
];

const DEFAULT_FALLBACK_LAYOUT = {
  zones: [
    { id: "desk", kind: "rect", minX: -3.9, maxX: 3.9, minZ: -1.96, maxZ: 1.60, surfaceY: 0 },
  ],
  bookBox: { minX: -2.04, maxX: 2.04, minZ: -1.24, maxZ: 1.48, surfaceY: 0 },
  obstacles: [{ x: 2.86, z: -0.78, r: 0.72, surfaceY: 0 }],
};

const _physicsStateMap = new WeakMap();

// ---------------------------------------------------------------------------
// Deterministic PRNG & noise helpers
// ---------------------------------------------------------------------------

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash2(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x, y, seed, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2(x * freq, y * freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return v / norm;
}

// ---------------------------------------------------------------------------
// Resource registry for clean disposal
// ---------------------------------------------------------------------------

function createTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  return {
    geo(g) {
      if (g) geometries.add(g);
      return g;
    },
    mat(m) {
      if (m) materials.add(m);
      return m;
    },
    tex(t) {
      if (t) textures.add(t);
      return t;
    },
    dispose() {
      for (const t of textures) t.dispose();
      for (const m of materials) m.dispose();
      for (const g of geometries) g.dispose();
      textures.clear();
      materials.clear();
      geometries.clear();
    },
  };
}

// ---------------------------------------------------------------------------
// Grounding helper (measures solid vertices only, pins minY === 0.000)
// ---------------------------------------------------------------------------

function isSolidMeshForGrounding(obj) {
  if (!obj || !obj.isMesh || !obj.geometry || !obj.geometry.attributes.position) {
    return false;
  }
  let cur = obj;
  while (cur) {
    if (cur.userData && (cur.userData.isContactAO || cur.userData.isFX || cur.userData.ignoreGrounding)) {
      return false;
    }
    cur = cur.parent;
  }
  return true;
}

export function getPropGroundingHelper(group) {
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  const box = new THREE.Box3();

  group.traverse((obj) => {
    if (!isSolidMeshForGrounding(obj)) return;
    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    const pos = obj.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(relMat);
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      box.expandByPoint(v);
    }
  });

  let shiftY = 0;
  if (Number.isFinite(minY)) {
    shiftY = -minY;
    for (const child of group.children) {
      if (child.userData && child.userData.isContactAO) continue;
      child.position.y += shiftY;
    }
    group.updateMatrixWorld(true);
    // Snap exact bounding box verification via Box3.setFromObject
    const checkBox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    group.traverse((obj) => {
      if (!isSolidMeshForGrounding(obj)) return;
      tmpBox.setFromObject(obj);
      checkBox.union(tmpBox);
    });
    box.translate(new THREE.Vector3(0, shiftY, 0));
    minY = checkBox.isEmpty() ? 0 : checkBox.min.y - group.matrixWorld.elements[13];
  }

  return { minY, maxY: Number.isFinite(maxY) ? maxY + shiftY : 0, shiftY, box };
}

function setShadowFlags(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function finishTexture(canvas, tr, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = opts.wrapS ?? THREE.RepeatWrapping;
  tex.wrapT = opts.wrapT ?? THREE.RepeatWrapping;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.needsUpdate = true;
  return tr.tex(tex);
}

// ---------------------------------------------------------------------------
// Procedural Studio CanvasTextures
// ---------------------------------------------------------------------------

function makeContactAOTexture(tr) {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0.0, "rgba(10, 6, 3, 0.56)");
  g.addColorStop(0.45, "rgba(12, 8, 4, 0.34)");
  g.addColorStop(0.76, "rgba(14, 9, 5, 0.11)");
  g.addColorStop(1.0, "rgba(14, 9, 5, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 1,
  });
}

function makeContactAODisc(tr, aoTex, rx, rz = rx, opacity = 0.85, x = 0, z = 0) {
  const geo = tr.geo(new THREE.CircleGeometry(1, 32));
  geo.rotateX(-Math.PI / 2);
  const mat = tr.mat(
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(rx, 1, rz);
  mesh.position.set(x, 0.002, z);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.isContactAO = true;
  return mesh;
}

function makeBrushedBrassTextures(tr) {
  const w = 512;
  const h = 512;
  const cc = makeCanvas(w, h);
  const rc = makeCanvas(w, h);
  const bc = makeCanvas(w, h);
  const cCtx = cc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const cImg = cCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const rng = makeRng(1041);

  for (let y = 0; y < h; y++) {
    const band = (fbm2(0.5, y * 0.08, 11, 3) - 0.5) * 0.25;
    const fineStreak = (rng() - 0.5) * 0.14;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const micro = fbm2(x * 0.014, y * 0.28, 29, 3);
      const patina = fbm2(x * 0.02, y * 0.02, 71, 4);
      const brush = 0.5 + (micro - 0.5) * 0.55 + band + fineStreak * (0.4 + 0.6 * micro);
      const tarnish = clamp((patina - 0.56) * 2.2, 0, 0.42);
      const r = clamp((196 + (brush - 0.5) * 44) * (1 - tarnish * 0.44), 60, 240);
      const g = clamp((154 + (brush - 0.5) * 38) * (1 - tarnish * 0.48), 46, 204);
      const b = clamp((76 + (brush - 0.5) * 24) * (1 - tarnish * 0.42), 24, 128);
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const rough = clamp(72 + (1 - brush) * 48 + tarnish * 82, 42, 195);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (brush - 0.5) * 110 - tarnish * 30, 0, 255);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    roughnessMap: finishTexture(rc, tr, {}),
    bumpMap: finishTexture(bc, tr, {}),
  };
}

function makeCorkTextures(tr) {
  const s = 256;
  const cc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const rImg = rCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n1 = fbm2(x * 0.055, y * 0.055, 203, 4);
      const n2 = valueNoise2(x * 0.19, y * 0.19, 307);
      const cell = fbm2(x * 0.11, y * 0.14, 419, 2);
      const pit = cell < 0.34 ? (0.34 - cell) * 2.9 : 0;
      const r = clamp(174 + (n1 - 0.5) * 46 + (n2 - 0.5) * 22 - pit * 88, 44, 214);
      const g = clamp(128 + (n1 - 0.5) * 38 + (n2 - 0.5) * 18 - pit * 72, 30, 174);
      const b = clamp(82 + (n1 - 0.5) * 28 + (n2 - 0.5) * 14 - pit * 54, 18, 128);
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const rough = clamp(212 + pit * 38 + (n2 - 0.5) * 24, 195, 250);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(150 - pit * 135 + (n2 - 0.5) * 36, 10, 240);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Add subtle natural dark cork pores
  const rng = makeRng(2199);
  for (let i = 0; i < 340; i++) {
    const px = rng() * s;
    const py = rng() * s;
    const rw = 1.5 + rng() * 4.5;
    const rh = 1.0 + rng() * 2.8;
    const rot = rng() * Math.PI;
    cCtx.save();
    cCtx.translate(px, py);
    cCtx.rotate(rot);
    cCtx.fillStyle = `rgba(62, 36, 18, ${0.25 + rng() * 0.45})`;
    cCtx.beginPath();
    cCtx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();

    bCtx.save();
    bCtx.translate(px, py);
    bCtx.rotate(rot);
    bCtx.fillStyle = `rgba(25, 25, 25, ${0.4 + rng() * 0.45})`;
    bCtx.beginPath();
    bCtx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  return {
    map: finishTexture(cc, tr, { srgb: true }),
    roughnessMap: finishTexture(rc, tr, {}),
    bumpMap: finishTexture(bc, tr, {}),
  };
}

function makeStonewareTextures(tr) {
  const s = 512;
  const cc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const rImg = rCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / (s - 1);
    const wheel = Math.sin(v * Math.PI * 34) * 0.5 + 0.5;
    // Slight warm kiln lip near top (v near 0.08..0.2) and darker glazed body
    const rimShade = v < 0.08 ? 1.15 : 1.0;
    const baseBand = clamp((v - 0.88) / 0.12, 0, 1);
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const glaze = fbm2(x * 0.018, y * 0.032, 509, 4);
      const speck = hash2(x, y, 613);
      const isFleck = speck > 0.992 ? 1 : 0;
      let r = 46 + (glaze - 0.5) * 20 + wheel * 4;
      let g = 39 + (glaze - 0.5) * 16 + wheel * 3;
      let b = 36 + (glaze - 0.5) * 14 + wheel * 2;
      r = r * rimShade * (1 - baseBand) + 92 * baseBand + isFleck * 46;
      g = g * rimShade * (1 - baseBand) + 74 * baseBand + isFleck * 34;
      b = b * rimShade * (1 - baseBand) + 58 * baseBand + isFleck * 22;
      cImg.data[idx] = clamp(r, 18, 175);
      cImg.data[idx + 1] = clamp(g, 15, 148);
      cImg.data[idx + 2] = clamp(b, 14, 126);
      cImg.data[idx + 3] = 255;

      const rough = clamp(128 + (glaze - 0.5) * 34 + baseBand * 88 + isFleck * 25, 86, 238);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (wheel - 0.5) * 28 + (glaze - 0.5) * 38 + isFleck * 45, 0, 255);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    roughnessMap: finishTexture(rc, tr, {}),
    bumpMap: finishTexture(bc, tr, {}),
  };
}

function makeCoffeeCremaTexture(tr) {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s * 0.48, s * 0.46, 12, s * 0.5, s * 0.5, s * 0.5);
  g.addColorStop(0.0, "#140a05");
  g.addColorStop(0.70, "#1b0e07");
  g.addColorStop(0.87, "#3a1e0c");
  g.addColorStop(0.95, "#78441e");
  g.addColorStop(1.0, "#9c6230");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const rng = makeRng(808);
  for (let i = 0; i < 65; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = s * (0.40 + rng() * 0.085);
    ctx.fillStyle = `rgba(176, 118, 66, ${0.12 + rng() * 0.22})`;
    ctx.beginPath();
    ctx.arc(s * 0.5 + Math.cos(ang) * rad, s * 0.5 + Math.sin(ang) * rad, 1.0 + rng() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
}

function makePorcelainTextures(tr) {
  const s = 256;
  const cc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const grad = cCtx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, "#f5efe3");
  grad.addColorStop(0.07, "#f0e7d6");
  grad.addColorStop(0.11, "#d8b45c");
  grad.addColorStop(0.13, "#f2eadb");
  grad.addColorStop(0.88, "#eae0ce");
  grad.addColorStop(1.0, "#ddd0b8");
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, s, s);
  const rng = makeRng(912);
  for (let i = 0; i < 240; i++) {
    cCtx.fillStyle = `rgba(255, 250, 240, ${rng() * 0.08})`;
    cCtx.fillRect(rng() * s, rng() * s, 2 + rng() * 8, 1);
  }
  return {
    map: finishTexture(cc, tr, { srgb: true }),
  };
}

function makeBeeswaxTextures(tr) {
  const s = 256;
  const cc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);
  const rImg = rCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / (s - 1);
    const warmPool = Math.pow(clamp(1 - v * 2.6, 0, 1), 1.8);
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n = fbm2(x * 0.04, y * 0.02, 1117, 4);
      const streak = fbm2(x * 0.14, y * 0.025, 1223, 3);
      const r = clamp(234 + (n - 0.5) * 20 + warmPool * 18 - (1 - streak) * 14, 180, 255);
      const g = clamp(208 + (n - 0.5) * 24 + warmPool * 8 - (1 - streak) * 20, 148, 240);
      const b = clamp(150 + (n - 0.5) * 26 - warmPool * 24 - (1 - streak) * 24, 92, 198);
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const bump = clamp(128 + (n - 0.5) * 60 + (streak - 0.5) * 50, 0, 255);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      const rough = clamp(122 + (1 - warmPool) * 32 + (n - 0.5) * 30, 82, 178);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    bumpMap: finishTexture(bc, tr, {}),
    roughnessMap: finishTexture(rc, tr, {}),
  };
}

function makeWalnutTextures(tr) {
  const s = 512;
  const cc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const rImg = rCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const warp = fbm2(x * 0.012, y * 0.032, 1409, 4) * 9.0;
      const rings = Math.sin((x * 0.085 + warp) * 1.45) * 0.5 + 0.5;
      const grain = fbm2(x * 0.075, y * 0.015, 1511, 3);
      const tone = 0.55 * rings + 0.45 * grain;
      const r = clamp(56 + tone * 52, 32, 128);
      const g = clamp(32 + tone * 32, 18, 82);
      const b = clamp(20 + tone * 19, 10, 52);
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const rough = clamp(104 + (1 - grain) * 48, 82, 175);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (tone - 0.5) * 95, 25, 230);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    roughnessMap: finishTexture(rc, tr, {}),
    bumpMap: finishTexture(bc, tr, {}),
  };
}

function makeBarkTextures(tr) {
  const s = 256;
  const cc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const ridge = fbm2(x * 0.16, y * 0.045, 1723, 4);
      const furrow = ridge < 0.44 ? (0.44 - ridge) * 2.1 : 0;
      const lichen = fbm2(x * 0.09, y * 0.09, 1801, 2) > 0.72 ? 1 : 0;
      let r = 92 + (ridge - 0.5) * 48 - furrow * 44;
      let g = 68 + (ridge - 0.5) * 38 - furrow * 34;
      let b = 48 + (ridge - 0.5) * 28 - furrow * 25;
      if (lichen) {
        r = r * 0.72 + 126 * 0.28;
        g = g * 0.72 + 132 * 0.28;
        b = b * 0.72 + 98 * 0.28;
      }
      cImg.data[idx] = clamp(r, 24, 152);
      cImg.data[idx + 1] = clamp(g, 18, 140);
      cImg.data[idx + 2] = clamp(b, 12, 114);
      cImg.data[idx + 3] = 255;

      const bump = clamp(148 - furrow * 130 + (ridge - 0.5) * 70, 5, 250);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    bumpMap: finishTexture(bc, tr, {}),
  };
}

function makeWatchDialTexture(tr) {
  const s = 512;
  const cx = s * 0.5;
  const cy = s * 0.5;
  const c = makeCanvas(s, s);
  const ctx = c.getContext("2d");

  // Warm antique porcelain enamel disc with subtle edge vignette
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, s * 0.5);
  bg.addColorStop(0.0, "#fbf6ea");
  bg.addColorStop(0.76, "#f4ebd7");
  bg.addColorStop(0.92, "#e5d7bd");
  bg.addColorStop(1.0, "#cbb795");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, s, s);

  // Outer brass-tinted bezel shadow ring
  ctx.strokeStyle = "#8a6d3f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.stroke();

  // Railroad minute track
  const rOuter = 234;
  const rInner = 216;
  ctx.strokeStyle = "#1d1814";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
  ctx.stroke();

  for (let m = 0; m < 60; m++) {
    const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const isFive = m % 5 === 0;
    ctx.strokeStyle = "#1a1512";
    ctx.lineWidth = isFive ? 3.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + ca * rInner, cy + sa * rInner);
    ctx.lineTo(cx + ca * rOuter, cy + sa * rOuter);
    ctx.stroke();

    if (isFive) {
      ctx.fillStyle = "#b08942";
      ctx.beginPath();
      ctx.arc(cx + ca * (rInner - 10), cy + sa * (rInner - 10), 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle gold inner rosette filigree
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "rgba(176, 134, 62, 0.34)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, -86, 11, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Roman numerals (XII, I..XI)
  const numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  ctx.fillStyle = "#191512";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 36px Georgia, 'Times New Roman', serif";
  for (let i = 0; i < 12; i++) {
    if (i === 6) continue; // Keep space crisp for sub-seconds dial + petite VI below
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const rad = 169;
    const nx = cx + Math.cos(a) * rad;
    const ny = cy + Math.sin(a) * rad;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(numerals[i], 0, 0);
    ctx.restore();
  }
  // Small crisp VI at bottom edge beneath sub-seconds ring
  ctx.font = "bold 20px Georgia, 'Times New Roman', serif";
  ctx.fillText("VI", cx, cy + 196);

  // Recessed sub-seconds ring at 6 o'clock
  const sy = cy + 114;
  const sr = 54;
  const sg = ctx.createRadialGradient(cx, sy - 6, 4, cx, sy, sr);
  sg.addColorStop(0.0, "#f5ecd8");
  sg.addColorStop(0.84, "#e9dcc0");
  sg.addColorStop(1.0, "#cfbe9d");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(cx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#3a3126";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, sy, sr, 0, Math.PI * 2);
  ctx.stroke();
  for (let sIdx = 0; sIdx < 60; sIdx++) {
    const a = (sIdx / 60) * Math.PI * 2 - Math.PI / 2;
    const major = sIdx % 5 === 0;
    ctx.lineWidth = major ? 1.8 : 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (major ? sr - 10 : sr - 6), sy + Math.sin(a) * (major ? sr - 10 : sr - 6));
    ctx.lineTo(cx + Math.cos(a) * (sr - 2), sy + Math.sin(a) * (sr - 2));
    ctx.stroke();
  }
  ctx.fillStyle = "#2b241d";
  ctx.font = "bold 12px Georgia, serif";
  ctx.fillText("60", cx, sy - 31);
  ctx.fillText("15", cx + 31, sy);
  ctx.fillText("30", cx, sy + 32);
  ctx.fillText("45", cx - 31, sy);

  // Subtle watchmaker inscription
  ctx.fillStyle = "#2c241b";
  ctx.font = "italic 18px Georgia, serif";
  ctx.fillText("Storm", cx, cy - 82);
  ctx.font = "11px Georgia, serif";
  ctx.fillText("GENEVE - CHRONOMETRE", cx, cy - 61);

  return finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 8,
  });
}

function makeTerracottaTextures(tr) {
  const s = 256;
  const cc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const cImg = cCtx.createImageData(s, s);
  const bImg = bCtx.createImageData(s, s);
  const rImg = rCtx.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const v = y / (s - 1);
    const mineral = Math.pow(clamp(1 - Math.abs(v - 0.14) * 5, 0, 1), 1.4);
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n = fbm2(x * 0.06, y * 0.06, 2111, 4);
      const grain = valueNoise2(x * 0.25, y * 0.25, 2221);
      const bloom = mineral * clamp((n - 0.42) * 1.9, 0, 0.45);
      const r = clamp(178 + (n - 0.5) * 32 + (grain - 0.5) * 16 + bloom * 44, 96, 226);
      const g = clamp(96 + (n - 0.5) * 24 + (grain - 0.5) * 12 + bloom * 56, 52, 185);
      const b = clamp(62 + (n - 0.5) * 18 + (grain - 0.5) * 10 + bloom * 62, 32, 160);
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const bump = clamp(128 + (grain - 0.5) * 90 + (n - 0.5) * 40, 20, 240);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      const rough = clamp(216 + (grain - 0.5) * 28, 194, 246);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: finishTexture(cc, tr, { srgb: true }),
    bumpMap: finishTexture(bc, tr, {}),
    roughnessMap: finishTexture(rc, tr, {}),
  };
}

function makeSoilTexture(tr) {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#261a12";
  ctx.fillRect(0, 0, s, s);
  const rng = makeRng(2503);
  for (let i = 0; i < 1600; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 0.8 + rng() * 2.8;
    const t = rng();
    if (t > 0.965) {
      ctx.fillStyle = "rgba(176, 158, 132, 0.72)";
    } else if (t > 0.65) {
      ctx.fillStyle = `rgba(68, 46, 30, ${0.4 + rng() * 0.45})`;
    } else {
      ctx.fillStyle = `rgba(22, 14, 9, ${0.5 + rng() * 0.4})`;
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture(c, tr, { srgb: true });
}

function makeFernFrondTexture(tr) {
  const w = 512;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.5;
  // Rachis stem (base at x=16, tip at x=496)
  const stemGrad = ctx.createLinearGradient(16, midY, 496, midY);
  stemGrad.addColorStop(0.0, "#314a1e");
  stemGrad.addColorStop(0.65, "#466e2a");
  stemGrad.addColorStop(1.0, "#649438");
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(12, midY);
  ctx.lineTo(494, midY);
  ctx.stroke();

  const pairs = 19;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const x = 44 + t * 432;
    // Envelope width peaking around t=0.28 and tapering smoothly to base and tip
    const env = Math.pow(Math.sin(clamp(t * 0.94 + 0.06, 0, 1) * Math.PI), 0.72) * (1 - t * 0.36);
    const pinnaLen = 14 + env * 94;
    const pinnaW = 7 + env * 13;

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(x + side * 2, midY);
      ctx.rotate(side * (-1.12 - t * 0.16));
      const g = ctx.createLinearGradient(0, 0, pinnaLen, 0);
      g.addColorStop(0.0, "#2f5722");
      g.addColorStop(0.55, t > 0.7 ? "#5f9838" : "#44782b");
      g.addColorStop(1.0, t > 0.7 ? "#7eb249" : "#5e9138");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -pinnaW * 0.38);
      ctx.quadraticCurveTo(pinnaLen * 0.42, -pinnaW * 0.92, pinnaLen, 0);
      ctx.quadraticCurveTo(pinnaLen * 0.42, pinnaW * 0.85, 0, pinnaW * 0.38);
      ctx.closePath();
      ctx.fill();

      // Delicate mid-vein
      ctx.strokeStyle = "rgba(138, 184, 92, 0.42)";
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(pinnaLen * 0.86, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  return finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

function makeFeatherTexture(tr) {
  const w = 512;
  const h = 128;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.52;
  // Barbules
  const rng = makeRng(2909);
  for (let i = 0; i < 190; i++) {
    const t = i / 189;
    const x = 90 + t * 404;
    const env = Math.sin(clamp(t, 0, 1) * Math.PI);
    const topSpan = env * (46 + (t < 0.3 ? 10 : 0));
    const botSpan = env * 34;
    const gap = rng() > 0.94 ? 0.55 : 1.0;
    const tipShade = t > 0.68 ? clamp((t - 0.68) / 0.32, 0, 1) : 0;
    const r = Math.round(244 - tipShade * 102);
    const g = Math.round(237 - tipShade * 124);
    const b = Math.round(220 - tipShade * 144);

    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.88 * gap})`;
    ctx.lineWidth = 2.0 + rng() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, midY);
    ctx.quadraticCurveTo(x + 12, midY - topSpan * 0.6, x + 22, midY - topSpan * gap);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, midY);
    ctx.quadraticCurveTo(x + 10, midY + botSpan * 0.6, x + 19, midY + botSpan * gap);
    ctx.stroke();
  }

  // Tapered cream quill rachis
  ctx.strokeStyle = "#f2ead8";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(10, midY);
  ctx.lineTo(496, midY);
  ctx.stroke();

  return finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

function makeTortoiseTexture(tr) {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#5c2e12";
  ctx.fillRect(0, 0, s, s);
  const rng = makeRng(3119);
  for (let i = 0; i < 120; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 8 + rng() * 28;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const amber = rng() > 0.45;
    if (amber) {
      g.addColorStop(0, "rgba(196, 118, 36, 0.65)");
      g.addColorStop(1, "rgba(120, 62, 16, 0.0)");
    } else {
      g.addColorStop(0, "rgba(26, 12, 6, 0.85)");
      g.addColorStop(1, "rgba(26, 12, 6, 0.0)");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture(c, tr, { srgb: true });
}

// ---------------------------------------------------------------------------
// GLSL FX Shaders (Volumetric-look crossed flames & rising soft steam)
// ---------------------------------------------------------------------------

function makeFlameMaterial(tr, palette, planeYaw = 0) {
  const isRuby = palette === "ruby";
  return tr.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: true,
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: isRuby ? 3.7 : 0.4 },
        uWindTilt: { value: new THREE.Vector2(0, 0) },
        uPlaneYaw: { value: planeYaw },
        uOuter: { value: new THREE.Color(isRuby ? 0xff3b18 : 0xff7b14) },
        uMid: { value: new THREE.Color(isRuby ? 0xff8a24 : 0xffbe38) },
        uCore: { value: new THREE.Color(0xfff4c8) },
        uBaseBlue: { value: new THREE.Color(isRuby ? 0x991844 : 0x3b6aff) },
        uGain: { value: isRuby ? 1.55 : 1.72 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSeed;
        void main() {
          vUv = uv;
          vec3 p = position;
          float h = clamp(uv.y, 0.0, 1.0);
          float sway = sin(uTime * 6.8 + h * 4.2 + uSeed) * 0.011
                     + sin(uTime * 11.7 + h * 7.5 + uSeed * 2.1) * 0.005;
          p.x += sway * h * h;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSeed;
        uniform vec2 uWindTilt;
        uniform float uPlaneYaw;
        uniform vec3 uOuter;
        uniform vec3 uMid;
        uniform vec3 uCore;
        uniform vec3 uBaseBlue;
        uniform float uGain;

        void main() {
          vec2 p = vec2((vUv.x - 0.5) * 2.0 * 1.75, vUv.y);
          float windMag = length(uWindTilt);
          float localTilt = uWindTilt.x * cos(uPlaneYaw) - uWindTilt.y * sin(uPlaneYaw);
          float lickRate = 1.0 + clamp(windMag, 0.0, 1.0) * 1.65;
          float lick = sin(uTime * 9.5 * lickRate + p.y * 8.0 + uSeed) * (0.06 + windMag * 0.04)
                     + sin(uTime * 15.2 * lickRate - p.y * 12.0 + uSeed * 1.9) * (0.035 + windMag * 0.03);
          p.x += lick * p.y * (1.0 - p.y * 0.22);
          // Smooth S-curve aerodynamic tip curl when disturbed by drag or air wake
          float bendPow = pow(clamp(vUv.y, 0.0, 1.0), 1.38);
          float sCurve = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265) * 0.14 * localTilt;
          p.x -= localTilt * bendPow * 1.32 - sCurve;
          p.y /= (1.0 + clamp(windMag, 0.0, 1.0) * 0.18);

          // Teardrop width profile
          float width = sin(clamp(p.y, 0.0, 1.0) * 3.14159265) * mix(1.05, 0.34, p.y);
          width = max(width, 0.001);
          float nx = abs(p.x) / width;

          float body = smoothstep(1.0, 0.12, nx) * smoothstep(0.0, 0.09, p.y) * smoothstep(1.0, 0.60, p.y);
          float coreD = length(vec2(p.x * 2.55, (p.y - 0.26) * 1.95));
          float core = smoothstep(0.58, 0.04, coreD);
          float blueBand = smoothstep(0.24, 0.04, p.y) * smoothstep(0.85, 0.1, nx);
          float wickEmber = smoothstep(0.11, 0.01, p.y) * smoothstep(0.65, 0.08, abs(p.x));

          vec3 col = mix(uOuter, uMid, smoothstep(0.85, 0.24, nx));
          col = mix(col, uCore, core * 0.96);
          col = mix(col, uBaseBlue, blueBand * 0.56);
          col = mix(col, vec3(1.0, 0.34, 0.06), wickEmber * 0.65);

          // Soft halo edge falloff
          float halo = smoothstep(1.25, 0.25, length(vec2(p.x * 1.25, (p.y - 0.36) * 1.35)));
          float flicker = 0.92 + 0.08 * sin(uTime * 13.0 + uSeed) + 0.04 * sin(uTime * 23.4)
                        + windMag * 0.18 * sin(uTime * 27.0 + uSeed);
          float alpha = clamp(body * 0.96 + halo * 0.24, 0.0, 1.0) * flicker;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * uGain * alpha, alpha);
        }
      `,
    })
  );
}

function makeSteamMaterial(tr, seed, strength = 0.24, planeYaw = 0) {
  return tr.mat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: seed },
        uWindTilt: { value: new THREE.Vector2(0, 0) },
        uPlaneYaw: { value: planeYaw },
        uStrength: { value: strength },
        uColor: { value: new THREE.Color(0xf4ece0) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSeed;
        void main() {
          vUv = uv;
          vec3 p = position;
          float h = clamp(uv.y, 0.0, 1.0);
          p.x += sin(uTime * 1.4 + h * 4.5 + uSeed) * 0.026 * h;
          p.z += cos(uTime * 1.1 + h * 3.8 + uSeed * 1.4) * 0.018 * h;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSeed;
        uniform vec2 uWindTilt;
        uniform float uPlaneYaw;
        uniform float uStrength;
        uniform vec3 uColor;

        float sHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float sNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i + vec2(0.0, 0.0)), sHash(i + vec2(1.0, 0.0)), u.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float sFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * sNoise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float h = vUv.y;
          float localTilt = uWindTilt.x * cos(uPlaneYaw) - uWindTilt.y * sin(uPlaneYaw);
          float drift = localTilt * pow(clamp(h, 0.0, 1.0), 1.2) * 0.65;
          float sx = (vUv.x - 0.5) * 1.75 - drift;
          float w = mix(0.28, 0.88, pow(h, 0.72));
          float side = abs(sx) * 2.0;
          float edgeMask = smoothstep(w, w * 0.16, side);
          float vertMask = smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.28, h);

          float flow = uTime * 0.42;
          float n1 = sFbm(vec2(sx * 3.4 + sin(h * 5.0 - flow + uSeed) * 0.35, h * 3.2 - flow + uSeed));
          float n2 = sFbm(vec2(sx * 5.8 - uSeed, h * 5.1 - flow * 1.45));
          float wisp = smoothstep(0.30, 0.78, n1 * 0.68 + n2 * 0.32);

          float alpha = edgeMask * vertMask * wisp * uStrength;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })
  );
}

function makeFlameBloomSprite(tr, colorHex = 0xffa848, scale = 0.52, yPos = 0.46) {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const gr = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  g.addColorStop(0.0, `rgba(255, 240, 200, 0.72)`);
  g.addColorStop(0.22, `rgba(${r}, ${gr}, ${b}, 0.36)`);
  g.addColorStop(0.55, `rgba(${r}, ${Math.round(gr * 0.55)}, ${Math.round(b * 0.25)}, 0.11)`);
  g.addColorStop(1.0, `rgba(${r}, 0, 0, 0.0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = finishTexture(c, tr, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 1,
  });
  const mat = tr.mat(new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const sp = new THREE.Sprite(mat);
  sp.position.set(0, yPos, 0);
  sp.scale.set(scale, scale, 1);
  sp.renderOrder = 5;
  sp.userData.isFX = true;
  return { sprite: sp, mat, baseScale: scale, basePos: sp.position.clone() };
}

function makeCrossedFlame(tr, palette, width, height, yBase) {
  const holder = new THREE.Group();
  holder.position.y = yBase;
  holder.userData.isFX = true;
  const geo = tr.geo(new THREE.PlaneGeometry(width * 1.75, height, 4, 10));
  const flameMats = [];

  for (let i = 0; i < 3; i++) {
    const yaw = (i * Math.PI) / 3;
    const mat = makeFlameMaterial(tr, palette, yaw);
    flameMats.push(mat);
    const plane = new THREE.Mesh(geo, mat);
    plane.position.y = height * 0.5;
    plane.rotation.y = yaw;
    plane.renderOrder = 6;
    plane.castShadow = false;
    plane.receiveShadow = false;
    plane.userData.isFX = true;
    holder.add(plane);
  }
  return { holder, flameMats };
}

function makeSteamPlume(tr, yBase, height, width, seed, strength) {
  const holder = new THREE.Group();
  holder.position.y = yBase;
  holder.userData.isFX = true;
  const steamMats = [];
  const geo = tr.geo(new THREE.PlaneGeometry(width * 1.75, height, 4, 14));

  for (let i = 0; i < 3; i++) {
    const yaw = (i * Math.PI) / 3 + 0.2;
    const m = makeSteamMaterial(tr, seed + i * 2.3, strength * (i === 0 ? 1.0 : 0.78), yaw);
    steamMats.push(m);
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.y = yaw;
    mesh.position.set(Math.sin(i * 2.1) * 0.018, height * 0.5, Math.cos(i * 2.1) * 0.018);
    mesh.renderOrder = 5;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.isFX = true;
    holder.add(mesh);
  }
  return { holder, steamMats };
}

// ---------------------------------------------------------------------------
// Individual Desk Prop Builders
// ---------------------------------------------------------------------------

function buildCandleProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_candle";

  // Scalloped brass saucer (radius 0.24)
  const saucerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.165, 0.008),
    new THREE.Vector2(0.215, 0.032),
    new THREE.Vector2(0.24, 0.056),
    new THREE.Vector2(0.232, 0.062),
    new THREE.Vector2(0.206, 0.041),
    new THREE.Vector2(0.148, 0.020),
    new THREE.Vector2(0.088, 0.018),
    new THREE.Vector2(0.0, 0.018),
  ];
  const saucerGeo = tr.geo(new THREE.LatheGeometry(saucerPts, 48));
  const sp = saucerGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    const z = sp.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.175 && y > 0.016) {
      const ang = Math.atan2(z, x);
      const wave = Math.sin(ang * 18) * 0.0045 * clamp((r - 0.175) / 0.065, 0, 1);
      sp.setY(i, y + wave);
    }
  }
  saucerGeo.computeVertexNormals();
  grp.add(setShadowFlags(new THREE.Mesh(saucerGeo, mats.brass)));

  // Curved brass finger-loop ring on left (-x) edge
  const loopGeo = tr.geo(new THREE.TorusGeometry(0.066, 0.011, 14, 30, Math.PI * 1.62));
  loopGeo.rotateZ(Math.PI * 0.42);
  loopGeo.translate(-0.278, 0.072, 0);
  grp.add(setShadowFlags(new THREE.Mesh(loopGeo, mats.brass)));

  const loopTabGeo = tr.geo(new THREE.BoxGeometry(0.048, 0.018, 0.026));
  loopTabGeo.translate(-0.228, 0.052, 0);
  grp.add(setShadowFlags(new THREE.Mesh(loopTabGeo, mats.brass)));

  // Inner beaded brass candle cup
  const cupPts = [
    new THREE.Vector2(0.0, 0.016),
    new THREE.Vector2(0.095, 0.016),
    new THREE.Vector2(0.088, 0.042),
    new THREE.Vector2(0.094, 0.072),
    new THREE.Vector2(0.112, 0.086),
    new THREE.Vector2(0.104, 0.092),
    new THREE.Vector2(0.076, 0.078),
    new THREE.Vector2(0.072, 0.024),
    new THREE.Vector2(0.0, 0.024),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(cupPts, 32)), mats.brass)));

  // Beeswax pillar with gently melted top crater
  const waxH = 0.34;
  const waxGeo = tr.geo(new THREE.CylinderGeometry(0.072, 0.076, waxH, 28, 12));
  const wp = waxGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i);
    const y = wp.getY(i);
    const z = wp.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    if (y > waxH * 0.44) {
      const crater = r < 0.058 ? -0.024 * (1 - (r / 0.058) ** 2) : Math.sin(ang * 5 + 0.4) * 0.009;
      wp.setY(i, y + crater);
    } else if (r > 0.05) {
      const bulge = Math.sin(ang * 7 + y * 22) * 0.0022;
      wp.setX(i, x + Math.cos(ang) * bulge);
      wp.setZ(i, z + Math.sin(ang) * bulge);
    }
  }
  waxGeo.computeVertexNormals();
  // Subtle warm subsurface translucency glow on melted beeswax top rim
  const waxMat = tr.mat(mats.beeswax.clone());
  waxMat.emissive = new THREE.Color(0x4a2408);
  waxMat.emissiveIntensity = 0.28;
  const waxMesh = setShadowFlags(new THREE.Mesh(waxGeo, waxMat));
  waxMesh.position.y = 0.032 + waxH * 0.5;
  grp.add(waxMesh);

  // Sculpted organic wax drips down sides & tiny saucer puddles
  const dripSpecs = [
    { a: 0.35, len: 0.16, w: 0.011 },
    { a: 1.45, len: 0.21, w: 0.013 },
    { a: 2.38, len: 0.11, w: 0.010 },
    { a: 3.62, len: 0.18, w: 0.012 },
    { a: 4.55, len: 0.13, w: 0.010 },
    { a: 5.50, len: 0.24, w: 0.012 },
  ];
  for (const d of dripSpecs) {
    const sx = Math.cos(d.a) * 0.073;
    const sz = Math.sin(d.a) * 0.073;
    const runGeo = tr.geo(new THREE.CylinderGeometry(d.w * 0.65, d.w * 0.85, d.len, 10));
    const run = setShadowFlags(new THREE.Mesh(runGeo, mats.beeswax));
    run.position.set(sx, 0.365 - d.len * 0.5, sz);
    grp.add(run);

    const beadGeo = tr.geo(new THREE.SphereGeometry(d.w * 1.18, 10, 8));
    beadGeo.scale(1.0, 1.35, 1.0);
    const bead = setShadowFlags(new THREE.Mesh(beadGeo, mats.beeswax));
    bead.position.set(sx * 1.02, 0.365 - d.len, sz * 1.02);
    grp.add(bead);
  }
  const puddleGeo = tr.geo(new THREE.CylinderGeometry(0.036, 0.042, 0.011, 14));
  const puddle = setShadowFlags(new THREE.Mesh(puddleGeo, mats.beeswax));
  puddle.position.set(0.095, 0.024, 0.068);
  grp.add(puddle);

  // Charred curved wick
  const wickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.345, 0),
    new THREE.Vector3(0.003, 0.376, -0.002),
    new THREE.Vector3(0.010, 0.402, 0.002),
  ]);
  const wickMesh = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(wickCurve, 10, 0.0042, 6, false)), mats.wick), false, false);
  grp.add(wickMesh);

  // Crossed 3-plane GLSL flame + soft warm additive bloom halo
  const { holder: flameHolder, flameMats } = makeCrossedFlame(tr, "amber", 0.105, 0.185, 0.388);
  grp.add(flameHolder);
  const bloom = makeFlameBloomSprite(tr, 0xffa43c, 0.58, 0.48);
  grp.add(bloom.sprite);

  // Warm PointLight at flame height
  const light = new THREE.PointLight(0xffa448, 1.55, 6.2, 1.65);
  light.position.set(0, 0.49, 0);
  light.castShadow = false;
  grp.add(light);

  grp.add(makeContactAODisc(tr, aoTex, 0.295, 0.295, 0.86, -0.015, 0));
  getPropGroundingHelper(grp);
  return { grp, light, flameMats, flameGroup: flameHolder, bloom, waxMat, baseLightPos: light.position.clone() };
}

function buildCoffeeProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_coffee";

  // Thick beveled circular cork coaster (r = 0.26, h = 0.045)
  const coasterPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.252, 0.0),
    new THREE.Vector2(0.26, 0.007),
    new THREE.Vector2(0.26, 0.038),
    new THREE.Vector2(0.252, 0.045),
    new THREE.Vector2(0.0, 0.045),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(coasterPts, 44)), mats.cork)));

  // Hollow dark charcoal-espresso stoneware mug (y = 0.045 .. 0.385)
  const mugPts = [
    new THREE.Vector2(0.0, 0.045),
    new THREE.Vector2(0.148, 0.045),
    new THREE.Vector2(0.160, 0.056),
    new THREE.Vector2(0.182, 0.108),
    new THREE.Vector2(0.194, 0.205),
    new THREE.Vector2(0.191, 0.312),
    new THREE.Vector2(0.188, 0.376),
    new THREE.Vector2(0.182, 0.386),
    new THREE.Vector2(0.168, 0.385),
    new THREE.Vector2(0.163, 0.372),
    new THREE.Vector2(0.165, 0.220),
    new THREE.Vector2(0.150, 0.105),
    new THREE.Vector2(0.118, 0.072),
    new THREE.Vector2(0.0, 0.072),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(mugPts, 48)), mats.stoneware)));

  // Smooth C-handle pointing +x (away from book)
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.178, 0.318, 0),
    new THREE.Vector3(0.268, 0.324, 0),
    new THREE.Vector3(0.304, 0.236, 0),
    new THREE.Vector3(0.272, 0.142, 0),
    new THREE.Vector3(0.176, 0.126, 0),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(handleCurve, 28, 0.022, 12, false)), mats.stoneware)));

  // Glossy dark espresso coffee meniscus with crema edge
  const liqGeo = tr.geo(new THREE.CircleGeometry(0.166, 40));
  liqGeo.rotateX(-Math.PI / 2);
  const liq = setShadowFlags(new THREE.Mesh(liqGeo, mats.coffeeLiquid), false, true);
  liq.position.y = 0.342;
  grp.add(liq);

  // Rising soft GLSL steam wisps
  const { holder: steamHolder, steamMats } = makeSteamPlume(tr, 0.35, 0.56, 0.32, 1.3, 0.26);
  grp.add(steamHolder);

  grp.add(makeContactAODisc(tr, aoTex, 0.31, 0.30, 0.88, 0.015, 0));
  getPropGroundingHelper(grp);
  return { grp, steamMats, steamGroup: steamHolder, liquidMesh: liq };
}

function buildTeaProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_tea";

  // Fluted ivory bone-china saucer (radius 0.215 clears book corner & coffee when offset!)
  const sPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.098, 0.0),
    new THREE.Vector2(0.112, 0.008),
    new THREE.Vector2(0.184, 0.028),
    new THREE.Vector2(0.215, 0.048),
    new THREE.Vector2(0.209, 0.054),
    new THREE.Vector2(0.178, 0.036),
    new THREE.Vector2(0.106, 0.020),
    new THREE.Vector2(0.0, 0.020),
  ];
  const saucerGeo = tr.geo(new THREE.LatheGeometry(sPts, 48));
  const sp = saucerGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    const z = sp.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.145 && y > 0.018) {
      const ang = Math.atan2(z, x);
      sp.setY(i, y + Math.sin(ang * 16) * 0.0028 * clamp((r - 0.145) / 0.07, 0, 1));
    }
  }
  saucerGeo.computeVertexNormals();
  grp.add(setShadowFlags(new THREE.Mesh(saucerGeo, mats.porcelain)));

  // Gold saucer rim band
  const saucerRimGeo = tr.geo(new THREE.TorusGeometry(0.211, 0.0042, 8, 48));
  saucerRimGeo.rotateX(Math.PI / 2);
  const saucerRim = setShadowFlags(new THREE.Mesh(saucerRimGeo, mats.polishedGold));
  saucerRim.position.y = 0.050;
  grp.add(saucerRim);

  // Delicate bell-profile porcelain teacup sitting in saucer well
  const cPts = [
    new THREE.Vector2(0.0, 0.020),
    new THREE.Vector2(0.072, 0.020),
    new THREE.Vector2(0.080, 0.030),
    new THREE.Vector2(0.105, 0.068),
    new THREE.Vector2(0.132, 0.136),
    new THREE.Vector2(0.148, 0.212),
    new THREE.Vector2(0.144, 0.220),
    new THREE.Vector2(0.135, 0.218),
    new THREE.Vector2(0.120, 0.140),
    new THREE.Vector2(0.095, 0.074),
    new THREE.Vector2(0.065, 0.040),
    new THREE.Vector2(0.0, 0.040),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(cPts, 44)), mats.porcelain)));

  // Thin gold teacup rim accent
  const cupRimGeo = tr.geo(new THREE.TorusGeometry(0.142, 0.0046, 8, 44));
  cupRimGeo.rotateX(Math.PI / 2);
  const cupRim = setShadowFlags(new THREE.Mesh(cupRimGeo, mats.polishedGold));
  cupRim.position.y = 0.218;
  grp.add(cupRim);

  // Delicate ear-shaped handle (+x)
  const hCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.138, 0.186, 0),
    new THREE.Vector3(0.205, 0.194, 0),
    new THREE.Vector3(0.218, 0.142, 0),
    new THREE.Vector3(0.180, 0.094, 0),
    new THREE.Vector3(0.114, 0.088, 0),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(hCurve, 24, 0.0115, 10, false)), mats.porcelain)));

  // Translucent warm amber tea meniscus
  const teaGeo = tr.geo(new THREE.CircleGeometry(0.133, 36));
  teaGeo.rotateX(-Math.PI / 2);
  const teaMesh = setShadowFlags(new THREE.Mesh(teaGeo, mats.teaLiquid), false, true);
  teaMesh.position.y = 0.192;
  grp.add(teaMesh);

  // Delicate steam wisps
  const { holder: steamHolder, steamMats } = makeSteamPlume(tr, 0.20, 0.44, 0.25, 5.1, 0.18);
  grp.add(steamHolder);

  grp.add(makeContactAODisc(tr, aoTex, 0.255, 0.25, 0.80, 0.01, 0));
  getPropGroundingHelper(grp);
  return { grp, steamMats, steamGroup: steamHolder, liquidMesh: teaMesh };
}

function buildLampadaProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_lampada";

  // Ornate tiered Orthodox brass pedestal base
  const pPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.190, 0.0),
    new THREE.Vector2(0.196, 0.016),
    new THREE.Vector2(0.174, 0.036),
    new THREE.Vector2(0.128, 0.056),
    new THREE.Vector2(0.068, 0.078),
    new THREE.Vector2(0.044, 0.106),
    new THREE.Vector2(0.068, 0.132),
    new THREE.Vector2(0.040, 0.160),
    new THREE.Vector2(0.072, 0.192),
    new THREE.Vector2(0.118, 0.228),
    new THREE.Vector2(0.134, 0.262),
    new THREE.Vector2(0.124, 0.270),
    new THREE.Vector2(0.095, 0.236),
    new THREE.Vector2(0.0, 0.222),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pPts, 36)), mats.brass)));

  // Three miniature decorative brass ring loops at 120 deg intervals
  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3 + 0.35;
    const lug = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TorusGeometry(0.028, 0.0052, 8, 18)), mats.polishedGold));
    lug.position.set(Math.cos(ang) * 0.146, 0.258, Math.sin(ang) * 0.146);
    lug.rotation.y = -ang + Math.PI / 2;
    grp.add(lug);
  }

  // Faceted translucent ruby-red glass vigil cup (12-sided for sparkle)
  const gPts = [
    new THREE.Vector2(0.0, 0.232),
    new THREE.Vector2(0.066, 0.232),
    new THREE.Vector2(0.108, 0.268),
    new THREE.Vector2(0.128, 0.336),
    new THREE.Vector2(0.118, 0.418),
    new THREE.Vector2(0.136, 0.456),
    new THREE.Vector2(0.126, 0.464),
    new THREE.Vector2(0.106, 0.416),
    new THREE.Vector2(0.114, 0.336),
    new THREE.Vector2(0.094, 0.274),
    new THREE.Vector2(0.056, 0.244),
    new THREE.Vector2(0.0, 0.244),
  ];
  const rubyGlass = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(gPts, 12)), mats.rubyGlass), true, false);
  grp.add(rubyGlass);

  // Brass upper decorative oil ring + floating cross-wire + wick float
  const oilRingGeo = tr.geo(new THREE.TorusGeometry(0.104, 0.0058, 8, 28));
  oilRingGeo.rotateX(Math.PI / 2);
  const oilRing = setShadowFlags(new THREE.Mesh(oilRingGeo, mats.polishedGold));
  oilRing.position.y = 0.398;
  grp.add(oilRing);

  const wireGeo = tr.geo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.20, 6));
  wireGeo.rotateZ(Math.PI / 2);
  const w1 = setShadowFlags(new THREE.Mesh(wireGeo, mats.polishedGold));
  w1.position.y = 0.398;
  grp.add(w1);
  const w2 = w1.clone();
  w2.rotation.y = Math.PI / 2;
  grp.add(w2);

  const wickMesh = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.008, 0.011, 0.026, 8)), mats.wick), false, false);
  wickMesh.position.y = 0.402;
  grp.add(wickMesh);

  // Glowing ruby oil surface inside
  const oilGeo = tr.geo(new THREE.CircleGeometry(0.102, 24));
  oilGeo.rotateX(-Math.PI / 2);
  const oil = new THREE.Mesh(oilGeo, mats.lampadaOil);
  oil.position.y = 0.390;
  oil.castShadow = false;
  oil.receiveShadow = false;
  grp.add(oil);

  // Ruby GLSL flame + soft ruby bloom halo
  const { holder: flameHolder, flameMats } = makeCrossedFlame(tr, "ruby", 0.088, 0.145, 0.405);
  grp.add(flameHolder);
  const bloom = makeFlameBloomSprite(tr, 0xff5428, 0.48, 0.47);
  grp.add(bloom.sprite);

  // Warm ruby PointLight
  const light = new THREE.PointLight(0xff5a36, 1.45, 5.6, 1.68);
  light.position.set(0, 0.45, 0);
  light.castShadow = false;
  grp.add(light);

  grp.add(makeContactAODisc(tr, aoTex, 0.24, 0.24, 0.88));
  getPropGroundingHelper(grp);
  return { grp, light, flameMats, flameGroup: flameHolder, bloom, baseLightPos: light.position.clone() };
}

function buildLampProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_lamp";

  // Heavy stepped antique brass banker's base
  const bPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.228, 0.0),
    new THREE.Vector2(0.232, 0.024),
    new THREE.Vector2(0.205, 0.048),
    new THREE.Vector2(0.168, 0.068),
    new THREE.Vector2(0.152, 0.098),
    new THREE.Vector2(0.098, 0.118),
    new THREE.Vector2(0.056, 0.132),
    new THREE.Vector2(0.0, 0.132),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(bPts, 40)), mats.brass)));

  // Decorative base collar knop
  const knopGeo = tr.geo(new THREE.CylinderGeometry(0.046, 0.054, 0.055, 24));
  const knop = setShadowFlags(new THREE.Mesh(knopGeo, mats.brass));
  knop.position.y = 0.152;
  grp.add(knop);

  // Graceful curved gooseneck brass arm reaching toward (+x, +z) book upper-left edge
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.165, 0.0),
    new THREE.Vector3(-0.02, 0.50, -0.02),
    new THREE.Vector3(0.04, 0.88, 0.03),
    new THREE.Vector3(0.20, 1.07, 0.14),
    new THREE.Vector3(0.39, 1.04, 0.25),
    new THREE.Vector3(0.46, 0.94, 0.29),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(armCurve, 36, 0.021, 14, false)), mats.brass)));

  // Shade pivot group oriented toward book center-left
  const shadeGrp = new THREE.Group();
  shadeGrp.position.set(0.46, 0.92, 0.29);
  shadeGrp.rotation.y = Math.atan2(0.29, 0.46) + Math.PI * 0.5;
  shadeGrp.rotation.x = 0.34;

  // Brass pivot joint & side bracket forks
  const joint = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.038, 0.038, 0.088, 20)), mats.brass));
  joint.position.y = 0.042;
  shadeGrp.add(joint);

  const yokeGeo = tr.geo(new THREE.TorusGeometry(0.156, 0.011, 10, 28, Math.PI));
  const yoke = setShadowFlags(new THREE.Mesh(yokeGeo, mats.brass));
  yoke.rotation.y = Math.PI / 2;
  yoke.position.y = -0.02;
  shadeGrp.add(yoke);

  // Curved emerald cased-glass half-cylinder shade (arch curves over +Y, opens downward)
  const shadeLen = 0.52;
  const shadeR = 0.148;
  const outerGeo = tr.geo(new THREE.CylinderGeometry(shadeR, shadeR, shadeLen, 32, 1, true, 0, Math.PI));
  outerGeo.rotateZ(Math.PI / 2);
  shadeGrp.add(setShadowFlags(new THREE.Mesh(outerGeo, mats.emeraldOuter), true, true));

  // Cream milk-glass interior reflector
  const innerGeo = tr.geo(new THREE.CylinderGeometry(shadeR - 0.008, shadeR - 0.008, shadeLen - 0.006, 32, 1, true, 0, Math.PI));
  innerGeo.rotateZ(Math.PI / 2);
  const innerMesh = new THREE.Mesh(innerGeo, mats.emeraldInner);
  innerMesh.castShadow = false;
  innerMesh.receiveShadow = false;
  shadeGrp.add(innerMesh);

  // Brass rolled end-caps framing arched glass ends + brass bottom edge rails
  const capShape = new THREE.Shape();
  capShape.absarc(0, 0, shadeR + 0.006, 0, Math.PI, false);
  capShape.lineTo(-(shadeR + 0.006), 0);
  const capGeo = tr.geo(new THREE.ShapeGeometry(capShape, 24));
  for (const sx of [-1, 1]) {
    const cap = setShadowFlags(new THREE.Mesh(capGeo, mats.brass));
    cap.position.x = sx * (shadeLen * 0.5);
    cap.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    shadeGrp.add(cap);

    const screw = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 12)), mats.polishedGold));
    screw.rotation.z = Math.PI / 2;
    screw.position.set(sx * (shadeLen * 0.5 + 0.012), 0.018, 0);
    shadeGrp.add(screw);
  }
  // Longitudinal brass trim rails along lower shade edges
  const railGeo = tr.geo(new THREE.CylinderGeometry(0.007, 0.007, shadeLen + 0.012, 8));
  railGeo.rotateZ(Math.PI / 2);
  for (const sz of [-1, 1]) {
    const rail = setShadowFlags(new THREE.Mesh(railGeo, mats.brass));
    rail.position.set(0, 0.002, sz * shadeR);
    shadeGrp.add(rail);
  }

  // Glowing warm frosted bulb tucked inside shade
  const bulb = new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.056, 16, 12)), mats.lampBulb);
  bulb.position.set(0, 0.045, 0);
  bulb.castShadow = false;
  bulb.receiveShadow = false;
  shadeGrp.add(bulb);

  grp.add(shadeGrp);

  // Delicate brass pull-chain with acorn tip hanging straight down from shade neck (pendulum pivot)
  const chainX = 0.44;
  const chainZ = 0.25;
  const chainTopY = 0.85;
  const pullChainPivot = new THREE.Group();
  pullChainPivot.position.set(chainX, chainTopY, chainZ);
  const beadGeo = tr.geo(new THREE.SphereGeometry(0.0062, 8, 6));
  for (let i = 0; i < 12; i++) {
    const bead = new THREE.Mesh(beadGeo, mats.polishedGold);
    bead.position.set(0, -i * 0.017, 0);
    bead.castShadow = true;
    bead.receiveShadow = false;
    pullChainPivot.add(bead);
  }
  const acornPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.010, 0.006),
    new THREE.Vector2(0.014, 0.022),
    new THREE.Vector2(0.011, 0.036),
    new THREE.Vector2(0.0, 0.042),
  ];
  const acorn = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(acornPts, 14)), mats.polishedGold));
  acorn.position.set(0, -12 * 0.017 - 0.036, 0);
  pullChainPivot.add(acorn);
  grp.add(pullChainPivot);

  // Downward warm banker's light illuminating desk & left page
  const light = new THREE.PointLight(0xffd288, 2.15, 6.8, 1.65);
  light.position.set(0.56, 0.78, 0.36);
  light.castShadow = false;
  grp.add(light);

  grp.add(makeContactAODisc(tr, aoTex, 0.285, 0.285, 0.90));
  getPropGroundingHelper(grp);
  return {
    grp,
    light,
    pullChainPivot,
    lampMats: {
      emeraldOuter: mats.emeraldOuter,
      emeraldInner: mats.emeraldInner,
      lampBulb: mats.lampBulb,
    },
  };
}

function buildSpectaclesProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_spectacles";

  // Bake frames lying gracefully flat on the desk plane (rotated inside local group)
  const rig = new THREE.Group();
  const lensR = 0.104;
  const sepX = 0.132;
  const frameThickness = 0.011;

  for (const sx of [-1, 1]) {
    // Round-oval tortoiseshell outer rim lying flat in XZ plane
    const rimGeo = tr.geo(new THREE.TorusGeometry(lensR, frameThickness, 14, 36));
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.scale(1.06, 1.0, 0.92);
    rimGeo.translate(sx * sepX, frameThickness, 0);
    rig.add(setShadowFlags(new THREE.Mesh(rimGeo, mats.tortoise)));

    // Thin antique-brass inner eyewire accent
    const wireGeo = tr.geo(new THREE.TorusGeometry(lensR - 0.008, 0.0038, 8, 36));
    wireGeo.rotateX(Math.PI / 2);
    wireGeo.scale(1.06, 1.0, 0.92);
    wireGeo.translate(sx * sepX, frameThickness, 0);
    rig.add(setShadowFlags(new THREE.Mesh(wireGeo, mats.brass)));

    // Faint tinted crystal glass lens
    const lensGeo = tr.geo(new THREE.CircleGeometry(lensR - 0.007, 32));
    lensGeo.rotateX(-Math.PI / 2);
    lensGeo.scale(1.06, 1.0, 0.92);
    lensGeo.translate(sx * sepX, frameThickness, 0);
    const lens = new THREE.Mesh(lensGeo, mats.spectacleLens);
    lens.castShadow = false;
    lens.receiveShadow = false;
    rig.add(lens);

    // Brass hinge lug
    const lugGeo = tr.geo(new THREE.BoxGeometry(0.022, 0.014, 0.020));
    lugGeo.translate(sx * (sepX + lensR * 1.08), frameThickness + 0.002, -0.016);
    rig.add(setShadowFlags(new THREE.Mesh(lugGeo, mats.brass)));
  }

  // Arched brass nose bridge
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.026, frameThickness + 0.002, -0.020),
    new THREE.Vector3(0.0, frameThickness + 0.018, -0.036),
    new THREE.Vector3(0.026, frameThickness + 0.002, -0.020),
  ]);
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(bridgeCurve, 14, 0.0055, 8, false)), mats.brass)));

  // Slender folded/resting temples angled naturally along desk surface
  const tLeftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-(sepX + lensR * 1.12), frameThickness + 0.002, -0.016),
    new THREE.Vector3(-0.18, frameThickness + 0.010, -0.14),
    new THREE.Vector3(-0.04, frameThickness + 0.006, -0.25),
    new THREE.Vector3(0.09, frameThickness + 0.002, -0.29),
    new THREE.Vector3(0.14, 0.007, -0.26),
  ]);
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(tLeftCurve, 24, 0.0065, 8, false)), mats.tortoise)));

  const tRightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(sepX + lensR * 1.12, frameThickness + 0.002, -0.016),
    new THREE.Vector3(0.16, frameThickness + 0.018, -0.13),
    new THREE.Vector3(0.02, frameThickness + 0.016, -0.22),
    new THREE.Vector3(-0.13, frameThickness + 0.008, -0.25),
    new THREE.Vector3(-0.19, 0.008, -0.22),
  ]);
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(tRightCurve, 24, 0.0065, 8, false)), mats.tortoise)));

  rig.rotation.y = 0.44;
  grp.add(rig);

  // Compact elongated AO beneath spectacles
  const ao = makeContactAODisc(tr, aoTex, 0.29, 0.21, 0.56, 0, -0.06);
  ao.rotation.y = 0.44;
  grp.add(ao);

  getPropGroundingHelper(grp);
  return { grp };
}

function buildHourglassProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_hourglass";

  const HALF_H = 0.405;
  const flipPivot = new THREE.Group();
  flipPivot.position.y = HALF_H;
  grp.add(flipPivot);

  // Ornate stepped walnut+brass top & bottom caps (symmetric about y = 0!)
  const capProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.188, 0.0),
    new THREE.Vector2(0.205, 0.012),
    new THREE.Vector2(0.205, 0.044),
    new THREE.Vector2(0.188, 0.056),
    new THREE.Vector2(0.0, 0.056),
  ];
  const capGeo = tr.geo(new THREE.LatheGeometry(capProfile, 28));
  const rimBandGeo = tr.geo(new THREE.TorusGeometry(0.206, 0.0075, 10, 32));
  rimBandGeo.rotateX(Math.PI / 2);
  const plateGeo = tr.geo(new THREE.CylinderGeometry(0.155, 0.155, 0.008, 28));

  const botCapPts = [
    new THREE.Vector2(0.0, -HALF_H),
    new THREE.Vector2(0.188, -HALF_H),
    new THREE.Vector2(0.205, -HALF_H + 0.012),
    new THREE.Vector2(0.205, -HALF_H + 0.044),
    new THREE.Vector2(0.188, -HALF_H + 0.056),
    new THREE.Vector2(0.0, -HALF_H + 0.056),
  ];
  const botCapGeo = tr.geo(new THREE.LatheGeometry(botCapPts, 28));

  for (const sy of [-1, 1]) {
    if (sy < 0) {
      flipPivot.add(setShadowFlags(new THREE.Mesh(botCapGeo, mats.walnut)));
    } else {
      const cap = setShadowFlags(new THREE.Mesh(capGeo, mats.walnut));
      cap.position.y = HALF_H - 0.056;
      flipPivot.add(cap);
    }

    const b1 = setShadowFlags(new THREE.Mesh(rimBandGeo, mats.brass));
    b1.position.y = sy * (HALF_H - 0.028);
    flipPivot.add(b1);

    const plate = setShadowFlags(new THREE.Mesh(plateGeo, mats.brass));
    plate.position.y = sy * (HALF_H - 0.004);
    flipPivot.add(plate);
  }

  // 4 slender turned brass spacer columns
  const colPts = [
    new THREE.Vector2(0.0, -0.352),
    new THREE.Vector2(0.016, -0.352),
    new THREE.Vector2(0.016, -0.312),
    new THREE.Vector2(0.0095, -0.22),
    new THREE.Vector2(0.011, -0.06),
    new THREE.Vector2(0.017, 0.0),
    new THREE.Vector2(0.011, 0.06),
    new THREE.Vector2(0.0095, 0.22),
    new THREE.Vector2(0.016, 0.312),
    new THREE.Vector2(0.016, 0.352),
    new THREE.Vector2(0.0, 0.352),
  ];
  const colGeo = tr.geo(new THREE.LatheGeometry(colPts, 14));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const col = setShadowFlags(new THREE.Mesh(colGeo, mats.brass));
    col.position.set(Math.cos(a) * 0.168, 0, Math.sin(a) * 0.168);
    flipPivot.add(col);
  }

  // Smooth symmetric double-bulb blown glass vessel
  const gPts = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * 0.70; // -0.35 .. +0.35
    const ay = Math.abs(y) / 0.35; // 0 at waist, 1 at caps
    let r = 0.016;
    if (ay < 0.08) {
      r = 0.016 + (ay / 0.08) * 0.014;
    } else {
      const t = (ay - 0.08) / 0.92;
      r = 0.030 + Math.sin(t * Math.PI * 0.88) * 0.106;
    }
    gPts.push(new THREE.Vector2(r, y));
  }
  const glassMesh = new THREE.Mesh(tr.geo(new THREE.LatheGeometry(gPts, 36)), mats.clearGlass);
  glassMesh.castShadow = false;
  glassMesh.receiveShadow = false;
  glassMesh.renderOrder = 4;
  flipPivot.add(glassMesh);

  // Brass waist collar ring
  const waistRingGeo = tr.geo(new THREE.TorusGeometry(0.024, 0.0045, 8, 24));
  waistRingGeo.rotateX(Math.PI / 2);
  flipPivot.add(setShadowFlags(new THREE.Mesh(waistRingGeo, mats.brass)));

  // Golden sand cones inside upper (+y) and lower (-y) bulbs
  // Upper cone points down toward waist
  const topSandGeo = tr.geo(new THREE.ConeGeometry(0.114, 0.24, 24));
  topSandGeo.rotateX(Math.PI);
  topSandGeo.translate(0, 0.12, 0);
  const sandTop = setShadowFlags(new THREE.Mesh(topSandGeo, mats.sand), true, true);
  sandTop.position.y = 0.014;
  flipPivot.add(sandTop);

  // Lower sand pile grows upward from -0.344
  const botSandGeo = tr.geo(new THREE.ConeGeometry(0.116, 0.23, 24));
  botSandGeo.translate(0, 0.115, 0);
  const sandBot = setShadowFlags(new THREE.Mesh(botSandGeo, mats.sand), true, true);
  sandBot.position.y = -0.348;
  flipPivot.add(sandBot);

  // Thin falling sand stream along central axis
  const streamGeo = tr.geo(new THREE.CylinderGeometry(0.0042, 0.0052, 0.30, 8));
  const sandStream = new THREE.Mesh(streamGeo, mats.sand);
  sandStream.position.y = -0.15;
  sandStream.castShadow = false;
  sandStream.receiveShadow = false;
  flipPivot.add(sandStream);

  grp.add(makeContactAODisc(tr, aoTex, 0.255, 0.255, 0.88));
  getPropGroundingHelper(grp);

  const flipState = {
    flipped: false,
    prevFlipped: false,
    angle: 0,
    targetAngle: 0,
    progress: 0.28,
    flowing: true,
    pivot: flipPivot,
  };
  return { grp, sandTop, sandBot, sandStream, flipState };
}

function buildPocketWatchProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_pocket_watch";

  // Subtle turn so Roman numerals & open lid present gracefully to the 39-deg camera
  const rig = new THREE.Group();
  rig.rotation.y = -0.32;

  // Lower hunter case body with milled outer bevel resting flat at y = 0
  const casePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.165, 0.0),
    new THREE.Vector2(0.194, 0.012),
    new THREE.Vector2(0.198, 0.044),
    new THREE.Vector2(0.190, 0.056),
    new THREE.Vector2(0.168, 0.056),
    new THREE.Vector2(0.166, 0.040),
    new THREE.Vector2(0.0, 0.040),
  ];
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(casePts, 48)), mats.brass)));

  // Fine milled bezel ring
  const bezelGeo = tr.geo(new THREE.TorusGeometry(0.184, 0.0085, 10, 48));
  bezelGeo.rotateX(Math.PI / 2);
  const bezel = setShadowFlags(new THREE.Mesh(bezelGeo, mats.polishedGold));
  bezel.position.y = 0.053;
  rig.add(bezel);

  // Winding stem + knurled crown + top pendant bow ring at 12 o'clock (-z)
  const stem = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.020, 0.022, 0.046, 16)), mats.brass));
  stem.rotation.x = Math.PI / 2;
  stem.position.set(0, 0.032, -0.212);
  rig.add(stem);

  const crown = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 18)), mats.polishedGold));
  crown.rotation.x = Math.PI / 2;
  crown.position.set(0, 0.032, -0.244);
  rig.add(crown);

  const bowGeo = tr.geo(new THREE.TorusGeometry(0.056, 0.0072, 10, 28, Math.PI * 1.48));
  bowGeo.rotateX(Math.PI / 2);
  bowGeo.rotateY(Math.PI * 0.74);
  const bow = setShadowFlags(new THREE.Mesh(bowGeo, mats.polishedGold));
  bow.position.set(0, 0.032, -0.264);
  rig.add(bow);

  // Hinge knuckle barrel at 12 o'clock rear edge & hinged lid opened ~108 deg
  const hingeY = 0.048;
  const hingeZ = -0.194;
  const hingeBarrel = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.011, 0.011, 0.072, 12)), mats.polishedGold));
  hingeBarrel.rotation.z = Math.PI / 2;
  hingeBarrel.position.set(0, hingeY, hingeZ);
  rig.add(hingeBarrel);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, hingeY, hingeZ);
  // Rotate upward & slightly back (~108 deg so golden interior catches warm light!)
  lidPivot.rotation.x = -((108 * Math.PI) / 180);

  // Concave inner gold lid + subtly domed outer hunter lid centered at z = +0.194 from hinge
  const lidOuterGeo = tr.geo(new THREE.SphereGeometry(0.295, 36, 14, 0, Math.PI * 2, 0, 0.70));
  lidOuterGeo.scale(1.0, 0.36, 1.0);
  const lidOuter = setShadowFlags(new THREE.Mesh(lidOuterGeo, mats.brass));
  lidOuter.position.set(0, -0.095, 0.194);
  lidPivot.add(lidOuter);

  const lidInnerGeo = tr.geo(new THREE.CircleGeometry(0.184, 40));
  lidInnerGeo.rotateX(Math.PI / 2);
  const lidInner = setShadowFlags(new THREE.Mesh(lidInnerGeo, mats.polishedGold));
  lidInner.position.set(0, -0.002, 0.194);
  lidPivot.add(lidInner);

  const lidLipGeo = tr.geo(new THREE.TorusGeometry(0.188, 0.009, 10, 44));
  lidLipGeo.rotateX(Math.PI / 2);
  const lidLip = setShadowFlags(new THREE.Mesh(lidLipGeo, mats.brass));
  lidLip.position.set(0, 0.004, 0.194);
  lidPivot.add(lidLip);

  rig.add(lidPivot);

  // Crisp 512x512 antique porcelain Roman-numeral dial (XII at -z winding stem!)
  const dialGeo = tr.geo(new THREE.CircleGeometry(0.167, 48));
  dialGeo.rotateX(-Math.PI / 2);
  const dial = setShadowFlags(new THREE.Mesh(dialGeo, mats.watchDial), false, true);
  dial.position.y = 0.0415;
  rig.add(dial);

  // Live 3D hands (hour, minute, crimson second) pointing along -z at 0 rad!
  const hourGroup = new THREE.Group();
  hourGroup.position.y = 0.045;
  const hShaft = tr.geo(new THREE.BoxGeometry(0.012, 0.003, 0.088));
  hShaft.translate(0, 0, -0.036);
  hourGroup.add(setShadowFlags(new THREE.Mesh(hShaft, mats.bluedSteel), false, false));
  const hSpade = tr.geo(new THREE.CircleGeometry(0.012, 10));
  hSpade.rotateX(-Math.PI / 2);
  hSpade.translate(0, 0.001, -0.068);
  hourGroup.add(new THREE.Mesh(hSpade, mats.bluedSteel));
  rig.add(hourGroup);

  const minGroup = new THREE.Group();
  minGroup.position.y = 0.048;
  const mShaft = tr.geo(new THREE.BoxGeometry(0.0085, 0.0028, 0.132));
  mShaft.translate(0, 0, -0.058);
  minGroup.add(setShadowFlags(new THREE.Mesh(mShaft, mats.bluedSteel), false, false));
  rig.add(minGroup);

  const secGroup = new THREE.Group();
  secGroup.position.y = 0.051;
  const sShaft = tr.geo(new THREE.BoxGeometry(0.0038, 0.0022, 0.168));
  sShaft.translate(0, 0, -0.062);
  secGroup.add(new THREE.Mesh(sShaft, mats.crimsonHand));
  const sCounter = tr.geo(new THREE.CircleGeometry(0.008, 12));
  sCounter.rotateX(-Math.PI / 2);
  sCounter.translate(0, 0.0005, 0.022);
  secGroup.add(new THREE.Mesh(sCounter, mats.crimsonHand));
  rig.add(secGroup);

  // Center brass pinion cap
  const pinCap = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.011, 0.013, 0.011, 14)), mats.polishedGold), false, false);
  pinCap.position.y = 0.049;
  rig.add(pinCap);

  // Faint domed crystal glass overlay
  const glassDomeGeo = tr.geo(new THREE.SphereGeometry(0.285, 32, 12, 0, Math.PI * 2, 0, 0.64));
  glassDomeGeo.scale(1.0, 0.18, 1.0);
  const glassDome = new THREE.Mesh(glassDomeGeo, mats.watchCrystal);
  glassDome.position.y = 0.016;
  glassDome.castShadow = false;
  glassDome.receiveShadow = false;
  glassDome.renderOrder = 4;
  rig.add(glassDome);

  grp.add(rig);

  // Soft contact AO disc beneath watch base
  grp.add(makeContactAODisc(tr, aoTex, 0.245, 0.255, 0.85, 0, -0.015));
  getPropGroundingHelper(grp);

  return {
    grp,
    watchHands: { hour: hourGroup, minute: minGroup, second: secGroup },
  };
}

function buildInkwellProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_inkwell";

  // Solid dark indigo ink pool block inside faceted crystal bottle
  const inkGeo = tr.geo(new THREE.CylinderGeometry(0.106, 0.112, 0.115, 8));
  const ink = setShadowFlags(new THREE.Mesh(inkGeo, mats.indigoInk));
  ink.position.y = 0.072;
  grp.add(ink);

  // Heavy faceted octagonal crystal bottle (outer glass shell)
  const bPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.128, 0.0),
    new THREE.Vector2(0.142, 0.018),
    new THREE.Vector2(0.142, 0.142),
    new THREE.Vector2(0.102, 0.194),
    new THREE.Vector2(0.056, 0.214),
    new THREE.Vector2(0.054, 0.252),
    new THREE.Vector2(0.036, 0.252),
    new THREE.Vector2(0.038, 0.205),
    new THREE.Vector2(0.116, 0.140),
    new THREE.Vector2(0.116, 0.018),
    new THREE.Vector2(0.0, 0.018),
  ];
  const bottle = new THREE.Mesh(tr.geo(new THREE.LatheGeometry(bPts, 8)), mats.clearGlass);
  bottle.castShadow = false;
  bottle.receiveShadow = true;
  bottle.renderOrder = 4;
  grp.add(bottle);

  // Antique brass threaded neck collar
  const neckPts = [
    new THREE.Vector2(0.044, 0.208),
    new THREE.Vector2(0.068, 0.208),
    new THREE.Vector2(0.068, 0.222),
    new THREE.Vector2(0.060, 0.228),
    new THREE.Vector2(0.064, 0.238),
    new THREE.Vector2(0.060, 0.248),
    new THREE.Vector2(0.066, 0.256),
    new THREE.Vector2(0.060, 0.264),
    new THREE.Vector2(0.042, 0.264),
    new THREE.Vector2(0.042, 0.208),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(neckPts, 24)), mats.brass)));

  // Detached brass cap resting cleanly beside the bottle
  const capX = 0.178;
  const capZ = 0.118;
  const capPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.060, 0.012),
    new THREE.Vector2(0.058, 0.046),
    new THREE.Vector2(0.046, 0.056),
    new THREE.Vector2(0.0, 0.056),
  ];
  const cap = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(capPts, 20)), mats.brass));
  cap.position.set(capX, 0, capZ);
  grp.add(cap);

  // Gracefully curved quill shaft + bronze nib + feather vane in a pivot seated inside bottle neck
  const quillPivotY = 0.215;
  const quillPivot = new THREE.Group();
  quillPivot.position.set(0, quillPivotY, 0);

  const quillCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.012, 0.125 - quillPivotY, 0.008),
    new THREE.Vector3(0.012, 0.255 - quillPivotY, -0.006),
    new THREE.Vector3(0.095, 0.445 - quillPivotY, -0.068),
    new THREE.Vector3(0.225, 0.625 - quillPivotY, -0.155),
    new THREE.Vector3(0.365, 0.745 - quillPivotY, -0.225),
  ]);
  quillPivot.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(quillCurve, 28, 0.0072, 8, false)), mats.quillShaft)));

  const nib = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.ConeGeometry(0.010, 0.048, 8)), mats.brass));
  const nibDir = quillCurve.getTangentAt(0).negate().normalize();
  nib.position.copy(quillCurve.getPointAt(0)).addScaledVector(nibDir, 0.012);
  nib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nibDir);
  quillPivot.add(nib);

  // Curved feather vane ribbon hugging upper portion of quillCurve
  const segU = 14;
  const vaneGeo = tr.geo(new THREE.PlaneGeometry(1, 0.155, segU, 2));
  const vp = vaneGeo.attributes.position;
  const p = new THREE.Vector3();
  const tang = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < vp.count; i++) {
    const u = vp.getX(i) + 0.5; // 0..1 along feather vane
    const v = vp.getY(i); // across width
    const ct = 0.28 + u * 0.72;
    quillCurve.getPointAt(ct, p);
    quillCurve.getTangentAt(ct, tang);
    side.crossVectors(tang, upVec).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    const curl = Math.abs(v) * 0.16;
    vp.setXYZ(
      i,
      p.x + side.x * v + 0.0,
      p.y + side.y * v - curl,
      p.z + side.z * v
    );
  }
  vaneGeo.computeVertexNormals();
  const vane = setShadowFlags(new THREE.Mesh(vaneGeo, mats.feather), true, false);
  quillPivot.add(vane);
  grp.add(quillPivot);

  grp.add(makeContactAODisc(tr, aoTex, 0.195, 0.195, 0.85, 0, 0));
  grp.add(makeContactAODisc(tr, aoTex, 0.088, 0.088, 0.75, capX, capZ));
  getPropGroundingHelper(grp);
  return { grp, quillPivot };
}

function buildPlantProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_plant";

  // Tapered matte terracotta pot with thick rolled rim (hollow lip)
  const pPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.156, 0.018),
    new THREE.Vector2(0.214, 0.228),
    new THREE.Vector2(0.236, 0.242),
    new THREE.Vector2(0.252, 0.258),
    new THREE.Vector2(0.255, 0.296),
    new THREE.Vector2(0.242, 0.312),
    new THREE.Vector2(0.214, 0.310),
    new THREE.Vector2(0.206, 0.285),
    new THREE.Vector2(0.188, 0.252),
    new THREE.Vector2(0.0, 0.252),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pPts, 36)), mats.terracotta)));

  // Dark rich potting soil mound
  const soilGeo = tr.geo(new THREE.SphereGeometry(0.198, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.45));
  soilGeo.scale(1.0, 0.28, 1.0);
  const soil = setShadowFlags(new THREE.Mesh(soilGeo, mats.soil));
  soil.position.y = 0.245;
  grp.add(soil);

  // 14 gracefully arched curved 3D fern frond ribbons in two organic tiers
  const fernFronds = [];
  const rng = makeRng(4441);
  const frondSpecs = [];
  for (let i = 0; i < 5; i++) {
    frondSpecs.push({
      ang: (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.35,
      len: 0.42 + rng() * 0.10,
      width: 0.22 + rng() * 0.04,
      pitch: 0.88 + rng() * 0.18,
      droop: 0.52 + rng() * 0.16,
    });
  }
  for (let i = 0; i < 9; i++) {
    frondSpecs.push({
      ang: (i / 9) * Math.PI * 2 + 0.3 + (rng() - 0.5) * 0.28,
      len: 0.56 + rng() * 0.14,
      width: 0.25 + rng() * 0.05,
      pitch: 0.46 + rng() * 0.22,
      droop: 0.78 + rng() * 0.22,
    });
  }

  for (let idx = 0; idx < frondSpecs.length; idx++) {
    const f = frondSpecs[idx];
    const geo = tr.geo(new THREE.PlaneGeometry(f.len, f.width, 10, 2));
    const fp = geo.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const lx = Math.max(0, fp.getX(i) + f.len * 0.5); // 0..len
      const lz = fp.getY(i); // -w/2 .. +w/2
      const u = clamp(lx / f.len, 0, 1);
      // Graceful outward parabolic arch + slight V-fold along midrib
      const archY = Math.sin(u * Math.PI * 0.76) * f.len * 0.34 - Math.pow(u, 2.2) * f.len * 0.30 * f.droop;
      const vFold = Math.abs(lz) * 0.18;
      fp.setXYZ(i, lx, archY + vFold, lz);
    }
    geo.computeVertexNormals();

    const frondPivot = new THREE.Group();
    frondPivot.position.set(Math.cos(f.ang) * 0.032, 0.278, Math.sin(f.ang) * 0.032);
    frondPivot.rotation.order = "YXZ";
    frondPivot.rotation.y = f.ang;
    frondPivot.rotation.z = f.pitch;

    const mesh = setShadowFlags(new THREE.Mesh(geo, idx % 3 === 0 ? mats.fernLight : mats.fern), true, true);
    frondPivot.add(mesh);
    grp.add(frondPivot);
    fernFronds.push({
      pivot: frondPivot,
      baseZ: f.pitch,
      baseX: 0,
      phase: idx * 0.92,
      amp: 0.018 + (idx >= 5 ? 0.014 : 0.008),
    });
  }

  grp.add(makeContactAODisc(tr, aoTex, 0.245, 0.245, 0.88));
  getPropGroundingHelper(grp);
  return { grp, fernFronds };
}

// ---------------------------------------------------------------------------
// 22 Distinct Botanical Plant Species & Multi-Plant 3D Builder
// ---------------------------------------------------------------------------

export const PLANT_SPECIES = [
  { id: "fern", nameKey: "sanc_plant_fern", form: "fern", potColor: "#b85c38", leafColor: "#2f6b34", accentColor: "#63a34e", potStyle: "terracotta" },
  { id: "monstera", nameKey: "sanc_plant_monstera", form: "broad", potColor: "#e6dfd3", leafColor: "#1d5c32", accentColor: "#2f7d46", potStyle: "ceramic" },
  { id: "ficus", nameKey: "sanc_plant_ficus", form: "tree", potColor: "#c8beb0", leafColor: "#286432", accentColor: "#488f46", potStyle: "ceramic" },
  { id: "succulent", nameKey: "sanc_plant_succulent", form: "rosette", potColor: "#d9c8b4", leafColor: "#588b6e", accentColor: "#8fbda0", potStyle: "bowl" },
  { id: "cactus", nameKey: "sanc_plant_cactus", form: "cactus", potColor: "#c26b44", leafColor: "#2f7044", accentColor: "#e85d75", potStyle: "terracotta" },
  { id: "bonsai", nameKey: "sanc_plant_bonsai", form: "bonsai", potColor: "#2e3540", leafColor: "#2b5e2e", accentColor: "#4c8a42", potStyle: "bonsai" },
  { id: "orchid", nameKey: "sanc_plant_orchid", form: "orchid", potColor: "#f2eee8", leafColor: "#2b6335", accentColor: "#e888b8", potStyle: "ceramic" },
  { id: "lavender", nameKey: "sanc_plant_lavender", form: "spikes", potColor: "#b89f86", leafColor: "#5d7a64", accentColor: "#8b66c4", potStyle: "terracotta" },
  { id: "rosemary", nameKey: "sanc_plant_rosemary", form: "herb", potColor: "#b2633f", leafColor: "#3e6b48", accentColor: "#759b78", potStyle: "terracotta" },
  { id: "spider_plant", nameKey: "sanc_plant_spider_plant", form: "spider", potColor: "#eae5dc", leafColor: "#3a8540", accentColor: "#e8f2c8", potStyle: "ceramic" },
  { id: "zz_plant", nameKey: "sanc_plant_zz_plant", form: "upright", potColor: "#262a32", leafColor: "#1a4d28", accentColor: "#36783e", potStyle: "ceramic" },
  { id: "snake_plant", nameKey: "sanc_plant_snake_plant", form: "snake", potColor: "#d6d1c7", leafColor: "#2a643d", accentColor: "#c4d16b", potStyle: "tall" },
  { id: "calathea", nameKey: "sanc_plant_calathea", form: "broad", potColor: "#4c6660", leafColor: "#1d5438", accentColor: "#9c4868", potStyle: "ceramic" },
  { id: "aloe", nameKey: "sanc_plant_aloe", form: "aloe", potColor: "#bf6640", leafColor: "#46855c", accentColor: "#7cb88a", potStyle: "terracotta" },
  { id: "ivy", nameKey: "sanc_plant_ivy", form: "ivy", potColor: "#8c6d52", leafColor: "#265c2c", accentColor: "#468240", potStyle: "bowl" },
  { id: "begonia", nameKey: "sanc_plant_begonia", form: "flower_bush", potColor: "#e8dfd5", leafColor: "#2a5738", accentColor: "#d94f64", potStyle: "ceramic" },
  { id: "dracaena", nameKey: "sanc_plant_dracaena", form: "dracaena", potColor: "#3a3836", leafColor: "#2a6134", accentColor: "#b84048", potStyle: "tall" },
  { id: "peace_lily", nameKey: "sanc_plant_peace_lily", form: "peace_lily", potColor: "#edeae4", leafColor: "#1c542c", accentColor: "#faf8f2", potStyle: "ceramic" },
  { id: "peperomia", nameKey: "sanc_plant_peperomia", form: "rosette", potColor: "#d49a6a", leafColor: "#2e6e3e", accentColor: "#6fb878", potStyle: "bowl" },
  { id: "jade_plant", nameKey: "sanc_plant_jade_plant", form: "tree", potColor: "#637a72", leafColor: "#3b7548", accentColor: "#69a66c", potStyle: "bowl" },
  { id: "olive_tree", nameKey: "sanc_plant_olive_tree", form: "tree", potColor: "#c8b296", leafColor: "#627d58", accentColor: "#92ad82", potStyle: "tall" },
  { id: "lucky_bamboo", nameKey: "sanc_plant_lucky_bamboo", form: "bamboo", potColor: "#28363d", leafColor: "#4c8a38", accentColor: "#86bf52", potStyle: "bowl" },
];

const MULTI_PLANT_SLOTS = {
  desk: [[-3.18, 0.35], [3.18, 0.32], [-2.98, -1.25], [2.98, -1.20], [-3.42, -0.45], [3.42, -0.42]],
  side_table: [[-2.58, 0.52], [2.58, 0.48], [-2.35, -0.82], [2.35, -0.78], [-2.68, -0.18], [2.68, -0.16]],
  flank: [[-2.94, 0.72], [2.94, 0.72], [-2.94, -1.18], [2.94, -1.18], [-2.68, 0.12], [2.68, 0.12]],
};

function buildSpeciesPlantProp(tr, mats, aoTex, speciesId) {
  const sp = PLANT_SPECIES.find((x) => x.id === speciesId) || PLANT_SPECIES[0];
  if (sp.id === "fern") {
    const base = buildPlantProp(tr, mats, aoTex);
    base.grp.name = "prop_plant_fern";
    base.speciesId = "fern";
    return base;
  }

  const grp = new THREE.Group();
  grp.name = `prop_plant_${sp.id}`;
  const rng = makeRng(sp.id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 137));

  const potMat = tr.mat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(sp.potColor),
    roughness: sp.potStyle === "terracotta" ? 0.84 : (sp.potStyle === "bonsai" ? 0.52 : 0.34),
    metalness: sp.potStyle === "bonsai" ? 0.12 : 0.04,
  }));
  const leafMat = tr.mat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(sp.leafColor),
    roughness: 0.46,
    metalness: 0.02,
    side: THREE.DoubleSide,
  }));
  const accentMat = tr.mat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(sp.accentColor),
    roughness: 0.42,
    metalness: 0.02,
    side: THREE.DoubleSide,
  }));
  const trunkMat = tr.mat(new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.88, metalness: 0.02 }));

  // Planter pot tailored to potStyle
  let potTopY = 0.28;
  let potR = 0.21;
  if (sp.potStyle === "bonsai") {
    potTopY = 0.14; potR = 0.25;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.22, 0), new THREE.Vector2(0.26, 0.12), new THREE.Vector2(0.27, 0.145), new THREE.Vector2(0.23, 0.145), new THREE.Vector2(0.21, 0.11), new THREE.Vector2(0, 0.11)];
    grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pts, 28)), potMat)));
  } else if (sp.potStyle === "bowl") {
    potTopY = 0.20; potR = 0.22;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.14, 0), new THREE.Vector2(0.23, 0.12), new THREE.Vector2(0.22, 0.205), new THREE.Vector2(0.19, 0.205), new THREE.Vector2(0.18, 0.16), new THREE.Vector2(0, 0.16)];
    grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pts, 28)), potMat)));
  } else if (sp.potStyle === "tall") {
    potTopY = 0.34; potR = 0.18;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.13, 0), new THREE.Vector2(0.185, 0.32), new THREE.Vector2(0.195, 0.345), new THREE.Vector2(0.165, 0.345), new THREE.Vector2(0.155, 0.29), new THREE.Vector2(0, 0.29)];
    grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pts, 28)), potMat)));
  } else {
    potTopY = 0.27; potR = 0.20;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.135, 0), new THREE.Vector2(0.205, 0.24), new THREE.Vector2(0.22, 0.275), new THREE.Vector2(0.19, 0.275), new THREE.Vector2(0.175, 0.225), new THREE.Vector2(0, 0.225)];
    grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(pts, 28)), potMat)));
  }

  const soilGeo = tr.geo(new THREE.SphereGeometry(potR * 0.88, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.45));
  soilGeo.scale(1, 0.26, 1);
  const soil = setShadowFlags(new THREE.Mesh(soilGeo, mats.soil));
  soil.position.y = potTopY - 0.045;
  grp.add(soil);

  const fernFronds = [];
  const addSwayLeaf = (mesh, px, py, pz, ry, rz, rx, amp) => {
    const pv = new THREE.Group();
    pv.position.set(px, py, pz);
    pv.rotation.order = "YXZ";
    pv.rotation.set(rx, ry, rz);
    pv.add(setShadowFlags(mesh, true, true));
    grp.add(pv);
    fernFronds.push({ pivot: pv, baseZ: rz, baseX: rx, phase: rng() * Math.PI * 2, amp });
  };

  if (sp.form === "cactus") {
    const body = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.105, 0.095, 0.36, 12)), leafMat));
    body.position.y = potTopY + 0.16;
    grp.add(body);
    const cap = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.105, 12, 8)), leafMat));
    cap.position.y = potTopY + 0.34;
    grp.add(cap);
    for (const sx of [-1, 1]) {
      const arm = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.048, 0.052, 0.18, 10)), leafMat));
      arm.position.set(sx * 0.125, potTopY + 0.22 + (sx > 0 ? 0.04 : 0), 0);
      arm.rotation.z = sx * -0.45;
      grp.add(arm);
    }
    const bloom = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.DodecahedronGeometry(0.052, 0)), accentMat));
    bloom.position.set(0, potTopY + 0.44, 0);
    grp.add(bloom);
  } else if (sp.form === "rosette" || sp.form === "aloe") {
    const isAloe = sp.form === "aloe";
    const rings = isAloe ? [5, 8] : [5, 8, 11];
    rings.forEach((cnt, rIdx) => {
      for (let i = 0; i < cnt; i++) {
        const ang = (i / cnt) * Math.PI * 2 + rIdx * 0.45;
        const len = isAloe ? (0.28 + rIdx * 0.08) : (0.10 + rIdx * 0.045);
        const geo = isAloe
          ? tr.geo(new THREE.ConeGeometry(0.036, len, 6))
          : tr.geo(new THREE.SphereGeometry(len * 0.58, 10, 8));
        if (!isAloe) geo.scale(1.1, 0.42, 0.85);
        const m = new THREE.Mesh(geo, (rIdx === 0 || i % 3 === 0) ? accentMat : leafMat);
        m.position.y = isAloe ? len * 0.5 : 0.02;
        const pitch = isAloe ? (0.28 + rIdx * 0.38) : (0.22 + rIdx * 0.42);
        addSwayLeaf(m, Math.cos(ang) * (0.02 + rIdx * 0.042), potTopY - 0.01, Math.sin(ang) * (0.02 + rIdx * 0.042), ang, pitch, 0, 0.008);
      }
    });
  } else if (sp.form === "snake" || sp.form === "dracaena") {
    const cnt = sp.form === "snake" ? 9 : 14;
    for (let i = 0; i < cnt; i++) {
      const ang = (i / cnt) * Math.PI * 2 + rng() * 0.3;
      const h = (sp.form === "snake" ? 0.42 : 0.36) + rng() * 0.22;
      const w = sp.form === "snake" ? 0.072 : 0.052;
      const geo = tr.geo(new THREE.ConeGeometry(w, h, 4));
      geo.scale(1.0, 1.0, 0.22);
      const m = new THREE.Mesh(geo, i % 3 === 0 ? accentMat : leafMat);
      m.position.y = h * 0.5;
      addSwayLeaf(m, Math.cos(ang) * (0.03 + rng() * 0.06), potTopY - 0.02, Math.sin(ang) * (0.03 + rng() * 0.06), ang, (sp.form === "snake" ? 0.06 : 0.32) + rng() * 0.16, 0, 0.014);
    }
  } else if (sp.form === "bonsai" || sp.form === "tree") {
    const isBonsai = sp.form === "bonsai";
    const trunkH = isBonsai ? 0.34 : 0.40;
    const trunk = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.022, isBonsai ? 0.055 : 0.036, trunkH, 10)), trunkMat));
    trunk.position.set(isBonsai ? -0.02 : 0, potTopY + trunkH * 0.46, 0);
    trunk.rotation.z = isBonsai ? -0.22 : 0.04;
    grp.add(trunk);
    const pads = isBonsai ? 5 : 8;
    for (let i = 0; i < pads; i++) {
      const ang = (i / pads) * Math.PI * 2;
      const r = isBonsai ? (0.11 + rng() * 0.05) : (0.095 + rng() * 0.045);
      const g = tr.geo(new THREE.IcosahedronGeometry(r, 1));
      g.scale(1.25, isBonsai ? 0.55 : 0.85, 1.15);
      const m = new THREE.Mesh(g, i % 2 === 0 ? leafMat : accentMat);
      const px = Math.cos(ang) * (isBonsai ? 0.12 : 0.09) + (isBonsai ? 0.03 : 0);
      const py = potTopY + trunkH * (0.72 + (i % 3) * 0.18);
      const pz = Math.sin(ang) * (isBonsai ? 0.09 : 0.08);
      addSwayLeaf(m, px, py, pz, ang, 0, 0, 0.012);
    }
  } else if (sp.form === "bamboo") {
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const h = 0.38 + (i % 3) * 0.12;
      const stalk = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.022, 0.025, h, 8)), leafMat));
      stalk.position.set(Math.cos(ang) * 0.055, potTopY + h * 0.46, Math.sin(ang) * 0.055);
      grp.add(stalk);
      for (let l = 0; l < 3; l++) {
        const lg = tr.geo(new THREE.PlaneGeometry(0.16, 0.042));
        const lm = new THREE.Mesh(lg, accentMat);
        lm.position.x = 0.08;
        addSwayLeaf(lm, Math.cos(ang) * 0.055, potTopY + h * 0.86, Math.sin(ang) * 0.055, ang + l * 2.0, 0.42, 0, 0.018);
      }
    }
  } else if (sp.form === "orchid" || sp.form === "spikes" || sp.form === "peace_lily" || sp.form === "flower_bush") {
    // Lush base leaves + distinct colorful blossoms
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const g = tr.geo(new THREE.SphereGeometry(0.11, 8, 6));
      g.scale(1.4, 0.18, 0.72);
      const m = new THREE.Mesh(g, leafMat);
      m.position.x = 0.10;
      addSwayLeaf(m, Math.cos(ang) * 0.03, potTopY + 0.02, Math.sin(ang) * 0.03, ang, 0.35 + rng() * 0.25, 0, 0.015);
    }
    const stems = sp.form === "spikes" ? 9 : (sp.form === "orchid" ? 3 : 5);
    for (let s = 0; s < stems; s++) {
      const ang = (s / stems) * Math.PI * 2 + 0.2;
      const sh = (sp.form === "orchid" ? 0.48 : 0.34) + rng() * 0.14;
      const st = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.009, 0.012, sh, 6)), leafMat));
      st.position.y = sh * 0.5;
      const flGeo = sp.form === "spikes"
        ? tr.geo(new THREE.ConeGeometry(0.028, 0.14, 7))
        : (sp.form === "peace_lily" ? tr.geo(new THREE.ConeGeometry(0.052, 0.13, 8)) : tr.geo(new THREE.DodecahedronGeometry(0.048, 0)));
      const fl = new THREE.Mesh(flGeo, accentMat);
      fl.position.y = sh;
      const stemGrp = new THREE.Group();
      stemGrp.add(st);
      stemGrp.add(fl);
      addSwayLeaf(stemGrp, Math.cos(ang) * 0.05, potTopY - 0.01, Math.sin(ang) * 0.05, ang, 0.14 + rng() * 0.22, 0, 0.020);
    }
  } else {
    // Broad / Monstera / Calathea / Spider / Ivy / Herb / ZZ lush foliage
    const cnt = sp.form === "spider" || sp.form === "ivy" ? 13 : 9;
    for (let i = 0; i < cnt; i++) {
      const ang = (i / cnt) * Math.PI * 2 + rng() * 0.25;
      const len = (sp.form === "broad" ? 0.28 : 0.34) + rng() * 0.12;
      const wid = sp.form === "broad" ? 0.19 : (sp.form === "spider" ? 0.048 : 0.095);
      const geo = tr.geo(new THREE.PlaneGeometry(len, wid, 6, 2));
      const fp = geo.attributes.position;
      const droop = sp.form === "ivy" ? 1.35 : (sp.form === "spider" ? 1.15 : 0.55);
      for (let k = 0; k < fp.count; k++) {
        const lx = Math.max(0, fp.getX(k) + len * 0.5);
        const lz = fp.getY(k);
        const u = clamp(lx / len, 0, 1);
        const archY = Math.sin(u * Math.PI * 0.72) * len * 0.36 - Math.pow(u, 2.0) * len * 0.34 * droop;
        fp.setXYZ(k, lx, archY + Math.abs(lz) * 0.12, lz);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, i % 3 === 0 ? accentMat : leafMat);
      addSwayLeaf(m, Math.cos(ang) * 0.035, potTopY + 0.01, Math.sin(ang) * 0.035, ang, 0.45 + rng() * 0.35, 0, 0.018);
    }
  }

  grp.add(makeContactAODisc(tr, aoTex, potR * 1.15, potR * 1.15, 0.85));
  getPropGroundingHelper(grp);
  return { grp, fernFronds, speciesId: sp.id };
}

export function syncMultiPlants(props3d, plantIds, surfaceId = "desk", customPositions = null, layout = null) {
  if (!props3d || !props3d.nodes || !props3d._tr) return;
  const want = Array.isArray(plantIds)
    ? [...new Set(plantIds.filter((id) => PLANT_SPECIES.some((s) => s.id === id)))].slice(0, 6)
    : [];

  // Hide legacy single "plant" node whenever multi-plant list is managed
  const legacyPlant = props3d.nodes.get("plant");
  if (legacyPlant && legacyPlant.grp) legacyPlant.grp.visible = false;

  // Hide unselected dynamic plant nodes
  for (const [key, node] of props3d.nodes) {
    if (!key.startsWith("plant_")) continue;
    const spId = key.slice(6);
    if (!want.includes(spId) && node.grp) {
      node.grp.visible = false;
    }
  }

  // Create or reveal every active plant species (up to 6 simultaneously!)
  const slotBank = surfaceId === "side_table"
    ? MULTI_PLANT_SLOTS.side_table
    : ((surfaceId === "on_bed" || surfaceId === "in_hands") ? MULTI_PLANT_SLOTS.flank : MULTI_PLANT_SLOTS.desk);

  want.forEach((spId, idx) => {
    const key = `plant_${spId}`;
    let node = props3d.nodes.get(key);
    const slot = slotBank[idx % slotBank.length];
    const def = {
      id: key,
      nameKey: `sanc_plant_${spId}`,
      r: 0.27,
      mass: 1.1,
      mat: "ceramic",
      x: slot[0],
      z: slot[1],
      defaults: {
        desk: MULTI_PLANT_SLOTS.desk[idx % MULTI_PLANT_SLOTS.desk.length],
        side_table: MULTI_PLANT_SLOTS.side_table[idx % MULTI_PLANT_SLOTS.side_table.length],
        flank: MULTI_PLANT_SLOTS.flank[idx % MULTI_PLANT_SLOTS.flank.length],
      },
    };
    if (!node) {
      const built = buildSpeciesPlantProp(props3d._tr, props3d._mats, props3d._aoTex, spId);
      built.grp.position.set(slot[0], 0, slot[1]);
      built.grp.traverse((obj) => {
        if (!obj.userData) obj.userData = {};
        obj.userData.propId = key;
      });
      props3d.group.add(built.grp);
      const phys = makeInitialPhys(slot[0], slot[1], 0, 0);
      node = { ...built, def, phys };
      props3d.nodes.set(key, node);
    } else {
      node.def = def;
    }
    node.grp.visible = true;
  });

  if (want.length) {
    resetPropLayout(props3d.nodes, surfaceId, customPositions, layout);
  }
}

// ---------------------------------------------------------------------------
// Public API: buildAllDeskProps3D
// ---------------------------------------------------------------------------

export function buildAllDeskProps3D() {
  const tr = createTracker();
  const aoTex = makeContactAOTexture(tr);
  const brassTex = makeBrushedBrassTextures(tr);
  const corkTex = makeCorkTextures(tr);
  const stoneTex = makeStonewareTextures(tr);
  const cremaTex = makeCoffeeCremaTexture(tr);
  const porcelainTex = makePorcelainTextures(tr);
  const waxTex = makeBeeswaxTextures(tr);
  const walnutTex = makeWalnutTextures(tr);
  const watchDialTex = makeWatchDialTexture(tr);
  const terraTex = makeTerracottaTextures(tr);
  const soilTex = makeSoilTexture(tr);
  const fernTex = makeFernFrondTexture(tr);
  const featherTex = makeFeatherTexture(tr);
  const tortoiseTex = makeTortoiseTexture(tr);

  const mats = {
    brass: tr.mat(
      new THREE.MeshStandardMaterial({
        map: brassTex.map,
        roughnessMap: brassTex.roughnessMap,
        bumpMap: brassTex.bumpMap,
        bumpScale: 0.0035,
        metalness: 0.88,
        roughness: 0.34,
      })
    ),
    polishedGold: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xe8be62,
        roughnessMap: brassTex.roughnessMap,
        metalness: 0.94,
        roughness: 0.20,
      })
    ),
    cork: tr.mat(
      new THREE.MeshStandardMaterial({
        map: corkTex.map,
        roughnessMap: corkTex.roughnessMap,
        bumpMap: corkTex.bumpMap,
        bumpScale: 0.008,
        metalness: 0.0,
        roughness: 0.90,
      })
    ),
    stoneware: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xc2b0a0,
        map: stoneTex.map,
        roughnessMap: stoneTex.roughnessMap,
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.004,
        metalness: 0.06,
        roughness: 0.42,
        emissive: new THREE.Color(0x1e1814),
        emissiveIntensity: 0.25,
      })
    ),
    coffeeLiquid: tr.mat(
      new THREE.MeshPhysicalMaterial({
        map: cremaTex,
        roughness: 0.05,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        reflectivity: 0.9,
      })
    ),
    porcelain: tr.mat(
      new THREE.MeshPhysicalMaterial({
        map: porcelainTex.map,
        roughness: 0.16,
        metalness: 0.02,
        clearcoat: 0.72,
        clearcoatRoughness: 0.10,
      })
    ),
    teaLiquid: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0x823608,
        emissive: 0x2c1002,
        emissiveIntensity: 0.22,
        roughness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        transmission: 0.34,
        transparent: true,
        opacity: 0.92,
      })
    ),
    beeswax: tr.mat(
      new THREE.MeshStandardMaterial({
        map: waxTex.map,
        roughnessMap: waxTex.roughnessMap,
        bumpMap: waxTex.bumpMap,
        bumpScale: 0.005,
        emissive: 0x663d12,
        emissiveIntensity: 0.18,
        metalness: 0.0,
        roughness: 0.48,
      })
    ),
    wick: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0x161210,
        emissive: 0x662208,
        emissiveIntensity: 0.45,
        roughness: 0.92,
      })
    ),
    rubyGlass: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xb80e18,
        emissive: 0xb0141c,
        emissiveIntensity: 0.72,
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transmission: 0.56,
        thickness: 0.12,
        transparent: true,
        opacity: 0.90,
      })
    ),
    lampadaOil: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0x5c140a,
        emissive: 0xd93818,
        emissiveIntensity: 0.55,
        roughness: 0.08,
      })
    ),
    emeraldOuter: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b6e35,
        emissive: 0x085224,
        emissiveIntensity: 0.56,
        roughness: 0.10,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        side: THREE.FrontSide,
      })
    ),
    emeraldInner: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3d0,
        emissive: 0xffd57c,
        emissiveIntensity: 1.05,
        roughness: 0.28,
        side: THREE.BackSide,
      })
    ),
    lampBulb: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xfff6dc,
        emissive: 0xffd888,
        emissiveIntensity: 1.9,
        roughness: 0.15,
      })
    ),
    tortoise: tr.mat(
      new THREE.MeshPhysicalMaterial({
        map: tortoiseTex,
        roughness: 0.22,
        metalness: 0.04,
        clearcoat: 0.78,
        clearcoatRoughness: 0.14,
      })
    ),
    spectacleLens: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6f2f4,
        transparent: true,
        opacity: 0.22,
        roughness: 0.04,
        metalness: 0.05,
        clearcoat: 1.0,
        depthWrite: false,
      })
    ),
    walnut: tr.mat(
      new THREE.MeshStandardMaterial({
        map: walnutTex.map,
        roughnessMap: walnutTex.roughnessMap,
        bumpMap: walnutTex.bumpMap,
        bumpScale: 0.005,
        metalness: 0.04,
        roughness: 0.44,
      })
    ),
    clearGlass: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xeaf4f8,
        transparent: true,
        opacity: 0.30,
        roughness: 0.04,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        depthWrite: false,
      })
    ),
    watchCrystal: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf4fbff,
        transparent: true,
        opacity: 0.16,
        roughness: 0.03,
        metalness: 0.05,
        clearcoat: 1.0,
        depthWrite: false,
      })
    ),
    sand: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xdcb05c,
        emissive: 0x3b2708,
        emissiveIntensity: 0.08,
        roughness: 0.90,
        metalness: 0.02,
      })
    ),
    watchDial: tr.mat(
      new THREE.MeshStandardMaterial({
        map: watchDialTex,
        roughness: 0.22,
        metalness: 0.02,
      })
    ),
    bluedSteel: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0x162238,
        metalness: 0.85,
        roughness: 0.24,
      })
    ),
    crimsonHand: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xb01e1c,
        metalness: 0.45,
        roughness: 0.28,
      })
    ),
    indigoInk: tr.mat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0a0d22,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      })
    ),
    quillShaft: tr.mat(
      new THREE.MeshStandardMaterial({
        color: 0xeee4cf,
        roughness: 0.42,
        metalness: 0.02,
      })
    ),
    feather: tr.mat(
      new THREE.MeshStandardMaterial({
        map: featherTex,
        alphaTest: 0.28,
        side: THREE.DoubleSide,
        roughness: 0.68,
        metalness: 0.0,
      })
    ),
    terracotta: tr.mat(
      new THREE.MeshStandardMaterial({
        map: terraTex.map,
        roughnessMap: terraTex.roughnessMap,
        bumpMap: terraTex.bumpMap,
        bumpScale: 0.006,
        roughness: 0.88,
        metalness: 0.0,
      })
    ),
    soil: tr.mat(
      new THREE.MeshStandardMaterial({
        map: soilTex,
        roughness: 0.96,
        metalness: 0.0,
      })
    ),
    fern: tr.mat(
      new THREE.MeshStandardMaterial({
        map: fernTex,
        alphaTest: 0.30,
        side: THREE.DoubleSide,
        roughness: 0.62,
        metalness: 0.0,
      })
    ),
    fernLight: tr.mat(
      new THREE.MeshStandardMaterial({
        map: fernTex,
        color: 0xdff2b8,
        alphaTest: 0.30,
        side: THREE.DoubleSide,
        roughness: 0.58,
        metalness: 0.0,
      })
    ),
  };

  const builders = {
    coffee: () => buildCoffeeProp(tr, mats, aoTex),
    tea: () => buildTeaProp(tr, mats, aoTex),
    candle: () => buildCandleProp(tr, mats, aoTex),
    lampada: () => buildLampadaProp(tr, mats, aoTex),
    lamp: () => buildLampProp(tr, mats, aoTex),
    spectacles: () => buildSpectaclesProp(tr, mats, aoTex),
    hourglass: () => buildHourglassProp(tr, mats, aoTex),
    pocket_watch: () => buildPocketWatchProp(tr, mats, aoTex),
    inkwell: () => buildInkwellProp(tr, mats, aoTex),
    plant: () => buildPlantProp(tr, mats, aoTex),
  };

  const group = new THREE.Group();
  group.name = "sanctuary_desk_props_3d";
  const nodes = new Map();
  const lights = { candle: null, lampada: null, lamp: null };

  for (const def of PROP_DEFS) {
    const built = builders[def.id]();
    const startX = def.defaults && def.defaults.desk ? def.defaults.desk[0] : def.x;
    const startZ = def.defaults && def.defaults.desk ? def.defaults.desk[1] : def.z;
    built.grp.position.set(startX, 0, startZ);
    built.grp.traverse((obj) => {
      if (!obj.userData) obj.userData = {};
      obj.userData.propId = def.id;
    });
    group.add(built.grp);
    const phys = makeInitialPhys(startX, startZ, 0, 0);
    nodes.set(def.id, { ...built, def, phys });
    if (def.id === "candle") lights.candle = built.light;
    if (def.id === "lampada") lights.lampada = built.light;
    if (def.id === "lamp") lights.lamp = built.light;
  }

  return {
    group,
    nodes,
    lights,
    _tr: tr,
    _mats: mats,
    _aoTex: aoTex,
    dispose() {
      tr.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Public API: buildParrotPerch3D
// ---------------------------------------------------------------------------

export function buildParrotPerch3D(opts = {}) {
  const height = Number.isFinite(opts.height) ? opts.height : 0.62;
  const radius = Number.isFinite(opts.radius) ? opts.radius : 0.24;
  const barWidth = Number.isFinite(opts.barWidth) ? opts.barWidth : 0.56;
  const barR = height > 1.0 ? 0.032 : 0.025;

  const tr = createTracker();
  const aoTex = makeContactAOTexture(tr);
  const walnutTex = makeWalnutTextures(tr);
  const brassTex = makeBrushedBrassTextures(tr);
  const barkTex = makeBarkTextures(tr);

  const walnutMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: walnutTex.map,
      roughnessMap: walnutTex.roughnessMap,
      bumpMap: walnutTex.bumpMap,
      bumpScale: 0.005,
      roughness: 0.44,
      metalness: 0.04,
    })
  );
  const brassMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: brassTex.map,
      roughnessMap: brassTex.roughnessMap,
      bumpMap: brassTex.bumpMap,
      bumpScale: 0.003,
      metalness: 0.88,
      roughness: 0.34,
    })
  );
  const barkMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.012,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const seedMat = tr.mat(
    new THREE.MeshStandardMaterial({
      color: 0xc8a464,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const group = new THREE.Group();
  group.name = height > 1.0 ? "parrot_perch_floor_3d" : "parrot_perch_desk_3d";

  // Heavy turned dark walnut circular base sitting flat at local y = 0.000
  const baseH = height > 1.0 ? 0.11 : 0.072;
  const bPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius, 0.0),
    new THREE.Vector2(radius, baseH * 0.24),
    new THREE.Vector2(radius * 0.90, baseH * 0.42),
    new THREE.Vector2(radius * 0.82, baseH * 0.56),
    new THREE.Vector2(radius * 0.62, baseH * 0.78),
    new THREE.Vector2(radius * 0.30, baseH),
    new THREE.Vector2(0.0, baseH),
  ];
  group.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(bPts, 40)), walnutMat)));

  // Decorative brass collar ring at walnut socket
  const stemR = height > 1.0 ? 0.030 : 0.021;
  const collarH = baseH * 0.55;
  const collarGeo = tr.geo(new THREE.CylinderGeometry(stemR * 1.48, stemR * 1.85, collarH, 24));
  const collar = setShadowFlags(new THREE.Mesh(collarGeo, brassMat));
  collar.position.y = baseH + collarH * 0.42;
  group.add(collar);

  // Turned walnut lower stem baluster + vertical brushed brass shaft
  const barCenterY = height - barR;
  const walnutStemH = (barCenterY - baseH) * 0.34;
  const wsPts = [
    new THREE.Vector2(0.0, baseH),
    new THREE.Vector2(stemR * 1.25, baseH),
    new THREE.Vector2(stemR * 1.42, baseH + walnutStemH * 0.28),
    new THREE.Vector2(stemR * 1.02, baseH + walnutStemH * 0.58),
    new THREE.Vector2(stemR * 1.28, baseH + walnutStemH * 0.82),
    new THREE.Vector2(stemR * 1.12, baseH + walnutStemH),
    new THREE.Vector2(0.0, baseH + walnutStemH),
  ];
  group.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(wsPts, 24)), walnutMat)));

  const midRing = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TorusGeometry(stemR * 1.15, stemR * 0.22, 10, 22)), brassMat));
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = baseH + walnutStemH;
  group.add(midRing);

  const shaftTopY = barCenterY - barR * 0.6;
  const shaftBotY = baseH + walnutStemH * 0.92;
  const shaftH = Math.max(0.08, shaftTopY - shaftBotY);
  const shaft = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(stemR * 0.78, stemR * 0.92, shaftH, 20)), brassMat));
  shaft.position.y = shaftBotY + shaftH * 0.5;
  group.add(shaft);

  // Brass T-junction saddle clamping the horizontal bark bar
  const saddle = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(barR * 1.26, barR * 1.26, 0.068, 20)), brassMat));
  saddle.rotation.z = Math.PI / 2;
  saddle.position.y = barCenterY;
  group.add(saddle);

  // Horizontal rough bark dowel bar with subtle organic displacement
  const barGeo = tr.geo(new THREE.CylinderGeometry(barR, barR * 1.02, barWidth, 20, 8));
  barGeo.rotateZ(Math.PI / 2);
  const bp = barGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const rad = Math.hypot(y, z);
    if (rad > barR * 0.6) {
      const ang = Math.atan2(z, y);
      const bump = (fbm2(x * 16.0 + 4.1, ang * 2.2, 5501, 2) - 0.5) * 0.0045;
      bp.setY(i, y + Math.cos(ang) * bump);
      bp.setZ(i, z + Math.sin(ang) * bump);
    }
  }
  barGeo.computeVertexNormals();
  const barkBar = setShadowFlags(new THREE.Mesh(barGeo, barkMat));
  barkBar.position.y = barCenterY;
  group.add(barkBar);

  // Two turned brass end finials
  const finPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(barR * 1.16, 0.0),
    new THREE.Vector2(barR * 1.22, 0.014),
    new THREE.Vector2(barR * 0.88, 0.026),
    new THREE.Vector2(barR * 1.02, 0.044),
    new THREE.Vector2(barR * 0.52, 0.062),
    new THREE.Vector2(0.0, 0.068),
  ];
  const finGeo = tr.geo(new THREE.LatheGeometry(finPts, 18));
  for (const sx of [-1, 1]) {
    const fin = setShadowFlags(new THREE.Mesh(finGeo, brassMat));
    fin.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    fin.position.set(sx * (barWidth * 0.5), barCenterY, 0);
    group.add(fin);
  }

  // Small brass seed cup mounted on a slim side bracket
  const cupOffX = barWidth * 0.34;
  const cupOffY = barCenterY - barR * 2.55;
  const cupOffZ = barR * 2.35;
  const brkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cupOffX, barCenterY - barR * 0.65, 0),
    new THREE.Vector3(cupOffX, cupOffY + 0.012, barR * 0.8),
    new THREE.Vector3(cupOffX, cupOffY + 0.008, cupOffZ - 0.036),
  ]);
  group.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(brkCurve, 12, 0.006, 8, false)), brassMat)));

  const cupPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.034, 0.0),
    new THREE.Vector2(0.048, 0.018),
    new THREE.Vector2(0.056, 0.052),
    new THREE.Vector2(0.050, 0.054),
    new THREE.Vector2(0.042, 0.022),
    new THREE.Vector2(0.0, 0.014),
  ];
  const seedCup = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(cupPts, 20)), brassMat));
  seedCup.position.set(cupOffX, cupOffY - 0.024, cupOffZ);
  group.add(seedCup);

  const seedMound = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.043, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), seedMat));
  seedMound.scale.set(1, 0.38, 1);
  seedMound.position.set(cupOffX, cupOffY + 0.014, cupOffZ);
  group.add(seedMound);

  // Tight contact AO disc pinned at y = 0.002
  group.add(makeContactAODisc(tr, aoTex, radius * 1.22, radius * 1.22, 0.88));

  const grounded = getPropGroundingHelper(group);
  const actualTopBarY = barCenterY + barR + grounded.shiftY;

  group.userData.perchBarY = actualTopBarY;
  group.userData.perchBarZ = 0;
  group.userData.perchBarX = 0;
  group.userData.barWidth = barWidth;
  group.userData.dispose = () => tr.dispose();

  return group;
}

// ---------------------------------------------------------------------------
// 2D Rigid-Body Prop Collision Physics & Motion-Reactive FX Helpers
// ---------------------------------------------------------------------------

function makeInitialPhys(x, z, zoneIdx = 0, surfaceY = 0) {
  return {
    x,
    z,
    vx: 0,
    vz: 0,
    prevVx: 0,
    prevVz: 0,
    tiltX: 0,
    tiltZ: 0,
    tiltVx: 0,
    tiltVz: 0,
    sloshX: 0,
    sloshZ: 0,
    sloshVx: 0,
    sloshVz: 0,
    chainX: 0,
    chainZ: 0,
    chainVx: 0,
    chainVz: 0,
    airSpeed: 0,
    zoneIdx,
    surfaceY,
  };
}

function getZoneList(layout) {
  if (layout && Array.isArray(layout.zones) && layout.zones.length > 0) {
    return layout.zones;
  }
  return DEFAULT_FALLBACK_LAYOUT.zones;
}

function getSurfaceDefaultCoords(def, surfaceId) {
  if (def && def.defaults) {
    if (surfaceId === "side_table" && Array.isArray(def.defaults.side_table)) {
      return def.defaults.side_table;
    }
    if ((surfaceId === "on_bed" || surfaceId === "in_hands" || surfaceId === "flank") && Array.isArray(def.defaults.flank)) {
      return def.defaults.flank;
    }
    if (Array.isArray(def.defaults.desk)) {
      return def.defaults.desk;
    }
  }
  return [def.x || 0, def.z || 0];
}

function zoneCenter(z) {
  if (z.kind === "circle") return [z.cx || 0, z.cz || 0];
  return [((z.minX ?? 0) + (z.maxX ?? 0)) * 0.5, ((z.minZ ?? 0) + (z.maxZ ?? 0)) * 0.5];
}

function isInsideZone(x, z, zone) {
  if (zone.kind === "circle") {
    return Math.hypot(x - (zone.cx || 0), z - (zone.cz || 0)) <= (zone.radius || 0);
  }
  return x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ;
}

function findSupportZoneIndex(x, z, zones) {
  if (!Array.isArray(zones) || zones.length === 0) return 0;
  let bestInsideIdx = -1;
  let bestInsideDist = Infinity;
  let bestNearIdx = 0;
  let bestNearDist = Infinity;

  for (let i = 0; i < zones.length; i++) {
    const zn = zones[i];
    const [cx, cz] = zoneCenter(zn);
    const dCenter = Math.hypot(x - cx, z - cz);
    if (isInsideZone(x, z, zn)) {
      if (dCenter < bestInsideDist) {
        bestInsideDist = dCenter;
        bestInsideIdx = i;
      }
    }
    if (dCenter < bestNearDist) {
      bestNearDist = dCenter;
      bestNearIdx = i;
    }
  }
  return bestInsideIdx >= 0 ? bestInsideIdx : bestNearIdx;
}

export function findSupportZone(x, z, zones) {
  if (!Array.isArray(zones) || zones.length === 0) {
    return DEFAULT_FALLBACK_LAYOUT.zones[0];
  }
  return zones[findSupportZoneIndex(x, z, zones)];
}

function clampToZone(p, r, zone, bounceVel = false) {
  if (zone.kind === "circle") {
    const cx = zone.cx || 0;
    const cz = zone.cz || 0;
    const maxR = Math.max(0.01, (zone.radius || 0.01) - r);
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    if (d > maxR && d > 1e-6) {
      const nx = dx / d;
      const nz = dz / d;
      p.x = cx + nx * maxR;
      p.z = cz + nz * maxR;
      if (bounceVel) {
        const vn = p.vx * nx + p.vz * nz;
        if (vn > 0) {
          p.vx -= 1.2 * vn * nx;
          p.vz -= 1.2 * vn * nz;
        }
      }
    }
    return;
  }

  const minX = zone.minX + r;
  const maxX = zone.maxX - r;
  const minZ = zone.minZ + r;
  const maxZ = zone.maxZ - r;

  if (minX > maxX) {
    p.x = (zone.minX + zone.maxX) * 0.5;
    if (bounceVel) p.vx = 0;
  } else if (p.x < minX) {
    p.x = minX;
    if (bounceVel && p.vx < 0) p.vx *= -0.2;
  } else if (p.x > maxX) {
    p.x = maxX;
    if (bounceVel && p.vx > 0) p.vx *= -0.2;
  }

  if (minZ > maxZ) {
    p.z = (zone.minZ + zone.maxZ) * 0.5;
    if (bounceVel) p.vz = 0;
  } else if (p.z < minZ) {
    p.z = minZ;
    if (bounceVel && p.vz < 0) p.vz *= -0.2;
  } else if (p.z > maxZ) {
    p.z = maxZ;
    if (bounceVel && p.vz > 0) p.vz *= -0.2;
  }
}

function resolveCircleBox(p, r, box, bounceVel = false) {
  const cx = clamp(p.x, box.minX, box.maxX);
  const cz = clamp(p.z, box.minZ, box.maxZ);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;

  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const nz = dz / d;
    const push = r - d;
    p.x += nx * push;
    p.z += nz * push;
    if (bounceVel) {
      const vn = p.vx * nx + p.vz * nz;
      if (vn < 0) {
        p.vx -= 1.18 * vn * nx;
        p.vz -= 1.18 * vn * nz;
      }
    }
    return true;
  }

  // Center strictly inside box: push out through nearest face
  const dLeft = p.x - box.minX;
  const dRight = box.maxX - p.x;
  const dTop = p.z - box.minZ;
  const dBot = box.maxZ - p.z;
  const minEdge = Math.min(dLeft, dRight, dTop, dBot);
  if (minEdge === dLeft) {
    p.x = box.minX - r;
    if (bounceVel && p.vx > 0) p.vx *= -0.2;
  } else if (minEdge === dRight) {
    p.x = box.maxX + r;
    if (bounceVel && p.vx < 0) p.vx *= -0.2;
  } else if (minEdge === dTop) {
    p.z = box.minZ - r;
    if (bounceVel && p.vz > 0) p.vz *= -0.2;
  } else {
    p.z = box.maxZ + r;
    if (bounceVel && p.vz < 0) p.vz *= -0.2;
  }
  return true;
}

function resolveCircleObstacle(p, r, obs, bounceVel = false) {
  const minDist = r + (obs.r || 0);
  const dx = p.x - obs.x;
  const dz = p.z - obs.z;
  const d = Math.hypot(dx, dz);
  if (d >= minDist) return false;

  const nx = d > 1e-6 ? dx / d : 1;
  const nz = d > 1e-6 ? dz / d : 0;
  const push = minDist - d;
  p.x += nx * push;
  p.z += nz * push;
  if (bounceVel) {
    const vn = p.vx * nx + p.vz * nz;
    if (vn < 0) {
      p.vx -= 1.18 * vn * nx;
      p.vz -= 1.18 * vn * nz;
    }
  }
  return true;
}

function applyNodeMotionFX(node, p) {
  if (node.flameMats) {
    for (let i = 0; i < node.flameMats.length; i++) {
      if (node.flameMats[i].uniforms.uWindTilt) {
        node.flameMats[i].uniforms.uWindTilt.value.set(p.tiltX, p.tiltZ);
      }
    }
  }
  if (node.flameGroup) {
    node.flameGroup.rotation.z = -p.tiltX * 0.42;
    node.flameGroup.rotation.x = p.tiltZ * 0.42;
  }
  if (node.light && node.baseLightPos) {
    const mag = Math.hypot(p.tiltX, p.tiltZ);
    node.light.position.set(
      node.baseLightPos.x + p.tiltX * 0.08,
      node.baseLightPos.y - Math.min(0.03, mag * 0.025),
      node.baseLightPos.z + p.tiltZ * 0.08
    );
  }
  if (node.steamMats) {
    for (let i = 0; i < node.steamMats.length; i++) {
      if (node.steamMats[i].uniforms.uWindTilt) {
        node.steamMats[i].uniforms.uWindTilt.value.set(p.tiltX, p.tiltZ);
      }
    }
  }
  if (node.steamGroup) {
    node.steamGroup.rotation.z = -p.tiltX * 0.32;
    node.steamGroup.rotation.x = p.tiltZ * 0.32;
  }
  if (node.liquidMesh) {
    node.liquidMesh.rotation.z = clamp(p.sloshZ, -0.14, 0.14);
    node.liquidMesh.rotation.x = clamp(p.sloshX, -0.14, 0.14);
  }
  if (node.pullChainPivot) {
    node.pullChainPivot.rotation.z = clamp(p.chainZ, -0.55, 0.55);
    node.pullChainPivot.rotation.x = clamp(p.chainX, -0.55, 0.55);
  }
  if (node.quillPivot) {
    node.quillPivot.rotation.z = -p.tiltX * 0.24;
    node.quillPivot.rotation.x = p.tiltZ * 0.24;
  }
}

function measureSolidMinYWorld(group) {
  group.updateMatrixWorld(true);
  const checkBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  group.traverse((obj) => {
    if (!isSolidMeshForGrounding(obj)) return;
    tmpBox.setFromObject(obj);
    checkBox.union(tmpBox);
  });
  return checkBox.isEmpty() ? 0 : checkBox.min.y;
}

export function resetPropLayout(nodes, surfaceId = "desk", customPositions = null, layout = null) {
  if (!nodes) return;
  const zones = getZoneList(layout);
  const bookBox = layout && layout.bookBox ? layout.bookBox : null;
  const obstacles = layout && Array.isArray(layout.obstacles) ? layout.obstacles : [];
  const entries = [];

  for (const [id, node] of nodes) {
    if (!node || !node.def || !node.grp) continue;
    const custom = customPositions && customPositions[surfaceId] && customPositions[surfaceId][id];
    let x;
    let z;
    if (Array.isArray(custom) && Number.isFinite(custom[0]) && Number.isFinite(custom[1])) {
      x = custom[0];
      z = custom[1];
    } else {
      const dft = getSurfaceDefaultCoords(node.def, surfaceId);
      x = dft[0];
      z = dft[1];
    }
    const zi = findSupportZoneIndex(x, z, zones);
    const sy = Number.isFinite(zones[zi].surfaceY) ? zones[zi].surfaceY : 0;
    if (!node.phys) {
      node.phys = makeInitialPhys(x, z, zi, sy);
    } else {
      Object.assign(node.phys, makeInitialPhys(x, z, zi, sy));
    }
    entries.push({ id, node, p: node.phys, r: node.def.r || 0.25, mass: node.def.mass || 1.0, visible: Boolean(node.grp.visible) });
  }

  // 12 iterative constraint relaxation passes
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 0; i < entries.length; i++) {
      const A = entries[i];
      if (!A.visible) continue;
      for (let j = i + 1; j < entries.length; j++) {
        const B = entries[j];
        if (!B.visible) continue;
        if (A.isDragged || B.isDragged) continue;
        if (Math.abs(A.p.surfaceY - B.p.surfaceY) >= 0.12) continue;
        const minDist = A.r + B.r;
        const dx = B.p.x - A.p.x;
        const dz = B.p.z - A.p.z;
        const d = Math.hypot(dx, dz);
        if (d < minDist) {
          const ang = d > 1e-6 ? Math.atan2(dz, dx) : ((i * 1.7 + j * 2.3) % (Math.PI * 2));
          const nx = d > 1e-6 ? dx / d : Math.cos(ang);
          const nz = d > 1e-6 ? dz / d : Math.sin(ang);
          const overlap = minDist - d + 0.004;
          const invA = 1 / Math.max(0.05, A.mass);
          const invB = 1 / Math.max(0.05, B.mass);
          const invSum = invA + invB;
          A.p.x -= nx * overlap * (invA / invSum);
          A.p.z -= nz * overlap * (invA / invSum);
          B.p.x += nx * overlap * (invB / invSum);
          B.p.z += nz * overlap * (invB / invSum);
        }
      }
    }

    for (let i = 0; i < entries.length; i++) {
      const E = entries[i];
      const zone = zones[clamp(E.p.zoneIdx, 0, zones.length - 1)];
      if (bookBox && Math.abs(E.p.surfaceY - (Number.isFinite(bookBox.surfaceY) ? bookBox.surfaceY : 0)) < 0.12) {
        resolveCircleBox(E.p, E.r, bookBox, false);
      }
      for (let k = 0; k < obstacles.length; k++) {
        const obs = obstacles[k];
        if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) continue;
        if (Math.abs(E.p.surfaceY - (Number.isFinite(obs.surfaceY) ? obs.surfaceY : 0)) < 0.12) {
          resolveCircleObstacle(E.p, E.r, obs, false);
        }
      }
      clampToZone(E.p, E.r, zone, false);
    }
  }

  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    E.node.grp.position.set(E.p.x, E.p.surfaceY, E.p.z);
    applyNodeMotionFX(E.node, E.p);
  }
}

export function stepPropPhysics(nodes, dt = 0.016, layout = null, dragState = null, onBump = null, envDraft = null) {
  if (!nodes) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.05);
  if (safeDt <= 0) return;

  let st = _physicsStateMap.get(nodes);
  if (!st) {
    st = { clock: 0, bumpTimes: new Map() };
    _physicsStateMap.set(nodes, st);
  }
  st.clock += safeDt;

  const zones = getZoneList(layout);
  const bookBox = layout && layout.bookBox ? layout.bookBox : null;
  const obstacles = layout && Array.isArray(layout.obstacles) ? layout.obstacles : [];
  const dragId = dragState && dragState.id && nodes.has(dragState.id) ? dragState.id : null;
  const rawTx = dragState && Number.isFinite(dragState.targetX) ? dragState.targetX : (dragState && Number.isFinite(dragState.x) ? dragState.x : null);
  const rawTz = dragState && Number.isFinite(dragState.targetZ) ? dragState.targetZ : (dragState && Number.isFinite(dragState.z) ? dragState.z : null);
  const hasDragTarget = dragId !== null && rawTx !== null && rawTz !== null;

  const entries = [];
  for (const [id, node] of nodes) {
    if (!node || !node.def || !node.grp || !node.grp.visible) continue;
    if (!node.phys) {
      const zi = findSupportZoneIndex(node.grp.position.x, node.grp.position.z, zones);
      const sy = Number.isFinite(zones[zi].surfaceY) ? zones[zi].surfaceY : 0;
      node.phys = makeInitialPhys(node.grp.position.x, node.grp.position.z, zi, sy);
    }
    const p = node.phys;
    p.prevVx = p.vx;
    p.prevVz = p.vz;

    if (id === dragId && hasDragTarget) {
      const zi = findSupportZoneIndex(rawTx, rawTz, zones);
      p.zoneIdx = zi;
      p.surfaceY = Number.isFinite(zones[zi].surfaceY) ? zones[zi].surfaceY : 0;
      const dx = rawTx - p.x;
      const dz = rawTz - p.z;
      const springK = 165.0;
      const springC = 21.0;
      p.vx += (dx * springK - p.vx * springC) * safeDt;
      p.vz += (dz * springK - p.vz * springC) * safeDt;
      const spd = Math.hypot(p.vx, p.vz);
      if (spd > 14.0) {
        p.vx = (p.vx / spd) * 14.0;
        p.vz = (p.vz / spd) * 14.0;
      }
      p.x += p.vx * safeDt;
      p.z += p.vz * safeDt;
    } else {
      const damp = Math.exp(-9.5 * safeDt);
      p.vx *= damp;
      p.vz *= damp;
      if (Math.hypot(p.vx, p.vz) < 0.002) {
        p.vx = 0;
        p.vz = 0;
      }
      p.x += p.vx * safeDt;
      p.z += p.vz * safeDt;
    }

    entries.push({
      id,
      node,
      p,
      r: node.def.r || 0.25,
      mass: Math.max(0.05, node.def.mass || 1.0),
      isDragged: id === dragId && hasDragTarget,
    });
  }

  const pairImpacts = new Map();

  // 6 iterative constraint relaxation passes
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < entries.length; i++) {
      const A = entries[i];
      for (let j = i + 1; j < entries.length; j++) {
        const B = entries[j];
        if (Math.abs(A.p.surfaceY - B.p.surfaceY) >= 0.12) continue;
        const minDist = A.r + B.r;
        const dx = B.p.x - A.p.x;
        const dz = B.p.z - A.p.z;
        const d = Math.hypot(dx, dz);
        if (d < minDist) {
          const ang = d > 1e-6 ? Math.atan2(dz, dx) : ((i * 1.7 + j * 2.3) % (Math.PI * 2));
          const nx = d > 1e-6 ? dx / d : Math.cos(ang);
          const nz = d > 1e-6 ? dz / d : Math.sin(ang);
          const overlap = minDist - d;
          const invA = (A.isDragged ? 0.15 : 1.0) / A.mass;
          const invB = (B.isDragged ? 0.15 : 1.0) / B.mass;
          const invSum = invA + invB;

          A.p.x -= nx * overlap * (invA / invSum);
          A.p.z -= nz * overlap * (invA / invSum);
          B.p.x += nx * overlap * (invB / invSum);
          B.p.z += nz * overlap * (invB / invSum);

          const rvx = B.p.vx - A.p.vx;
          const rvz = B.p.vz - A.p.vz;
          const velAlongN = rvx * nx + rvz * nz;
          if (velAlongN < 0) {
            const impactSpeed = -velAlongN;
            // Suppress micro-bounce jitter at low resting contact speeds
            const restitution = impactSpeed < 0.08 ? 0.0 : 0.20;
            const impulse = (-(1 + restitution) * velAlongN) / invSum;
            A.p.vx -= impulse * invA * nx;
            A.p.vz -= impulse * invA * nz;
            B.p.vx += impulse * invB * nx;
            B.p.vz += impulse * invB * nz;
            if (typeof onBump === "function" && impactSpeed > 0.18) {
              const key = A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`;
              const prev = pairImpacts.get(key);
              if (!prev || impactSpeed > prev.speed) {
                pairImpacts.set(key, { a: A.id, b: B.id, speed: impactSpeed });
              }
            }
          }
        }
      }
    }

    for (let i = 0; i < entries.length; i++) {
      const E = entries[i];
      const zone = zones[clamp(E.p.zoneIdx, 0, zones.length - 1)];
      // Lift dragged props & plants UP and OVER the open book instead of getting stuck against the book edge!
      if (!E.isDragged && bookBox && Math.abs(E.p.surfaceY - (Number.isFinite(bookBox.surfaceY) ? bookBox.surfaceY : 0)) < 0.12) {
        resolveCircleBox(E.p, E.r, bookBox, true);
      }
      for (let k = 0; k < obstacles.length; k++) {
        const obs = obstacles[k];
        if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) continue;
        if (Math.abs(E.p.surfaceY - (Number.isFinite(obs.surfaceY) ? obs.surfaceY : 0)) < 0.12) {
          resolveCircleObstacle(E.p, E.r, obs, true);
        }
      }
      clampToZone(E.p, E.r, zone, true);
    }
  }

  // Emit throttled bump callbacks (one per pair per 0.14s)
  if (typeof onBump === "function" && pairImpacts.size > 0) {
    for (const [key, info] of pairImpacts) {
      const last = st.bumpTimes.get(key) ?? -Infinity;
      if (st.clock - last >= 0.14) {
        st.bumpTimes.set(key, st.clock);
        onBump(info.a, info.b, info.speed);
      }
    }
  }

  // Underdamped springs for flame wind tilt, steam trail, liquid slosh, chain pendulum, quill flex, fern sway
  const invDt = 1 / Math.max(0.004, safeDt);
  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    const p = E.p;
    const ax = clamp((p.vx - p.prevVx) * invDt, -45, 45);
    const az = clamp((p.vz - p.prevVz) * invDt, -45, 45);

    const targetTiltXBase = -p.vx * 0.24 - ax * 0.018;
    const targetTiltZBase = -p.vz * 0.24 - az * 0.018;
    let draftX = 0;
    let draftZ = 0;
    if (envDraft && (E.id === "candle" || E.id === "lampada" || E.id === "coffee" || E.id === "tea")) {
      if (Number.isFinite(envDraft.gustX)) draftX += envDraft.gustX * (E.id === "candle" || E.id === "lampada" ? 0.65 : 0.48);
      if (Number.isFinite(envDraft.gustZ)) draftZ += envDraft.gustZ * (E.id === "candle" || E.id === "lampada" ? 0.65 : 0.48);
      if (Number.isFinite(envDraft.mouseX) && Number.isFinite(envDraft.mouseZ) && Number.isFinite(envDraft.mouseVx) && Number.isFinite(envDraft.mouseVz)) {
        const md = Math.hypot(p.x - envDraft.mouseX, p.z - envDraft.mouseZ);
        if (md < 1.55) {
          const w = Math.pow(1.0 - md / 1.55, 1.6) * 0.48;
          draftX += envDraft.mouseVx * w;
          draftZ += envDraft.mouseVz * w;
        }
      }
      if (Number.isFinite(envDraft.stormDraft)) {
        draftX += envDraft.stormDraft * 0.14;
      }
    }
    const targetTiltX = clamp(targetTiltXBase + draftX, -0.95, 0.95);
    const targetTiltZ = clamp(targetTiltZBase + draftZ, -0.95, 0.95);
    p.tiltVx += ((targetTiltX - p.tiltX) * 62.0 - p.tiltVx * 7.2) * safeDt;
    p.tiltVz += ((targetTiltZ - p.tiltZ) * 62.0 - p.tiltVz * 7.2) * safeDt;
    p.tiltX = clamp(p.tiltX + p.tiltVx * safeDt, -1.0, 1.0);
    p.tiltZ = clamp(p.tiltZ + p.tiltVz * safeDt, -1.0, 1.0);
    p.airSpeed = Math.hypot(p.tiltX, p.tiltZ);

    const sloshTargetZ = clamp(-ax * 0.0065 - p.vx * 0.018, -0.14, 0.14);
    const sloshTargetX = clamp(az * 0.0065 + p.vz * 0.018, -0.14, 0.14);
    p.sloshVz += ((sloshTargetZ - p.sloshZ) * 48.0 - p.sloshVz * 4.6) * safeDt;
    p.sloshVx += ((sloshTargetX - p.sloshX) * 48.0 - p.sloshVx * 4.6) * safeDt;
    p.sloshZ = clamp(p.sloshZ + p.sloshVz * safeDt, -0.14, 0.14);
    p.sloshX = clamp(p.sloshX + p.sloshVx * safeDt, -0.14, 0.14);

    const chainTargetZ = clamp(-ax * 0.022 - p.vx * 0.06, -0.55, 0.55);
    const chainTargetX = clamp(az * 0.022 + p.vz * 0.06, -0.55, 0.55);
    p.chainVz += ((chainTargetZ - p.chainZ) * 36.0 - p.chainVz * 3.2) * safeDt;
    p.chainVx += ((chainTargetX - p.chainX) * 36.0 - p.chainVx * 3.2) * safeDt;
    p.chainZ = clamp(p.chainZ + p.chainVz * safeDt, -0.55, 0.55);
    p.chainX = clamp(p.chainX + p.chainVx * safeDt, -0.55, 0.55);

    const targetLift = E.isDragged ? 0.78 : 0.0;
    p.liftY = (typeof p.liftY === "number" ? p.liftY : 0.0);
    p.liftY += (targetLift - p.liftY) * (1.0 - Math.exp(-safeDt * 14.0));
    if (!E.isDragged && p.liftY < 0.003) p.liftY = 0.0;
    E.node.grp.position.set(p.x, p.surfaceY + p.liftY, p.z);
    applyNodeMotionFX(E.node, p);
  }
}

export function auditPropOverlaps(nodes, layout = null) {
  const zones = getZoneList(layout);
  const bookBox = layout && layout.bookBox ? layout.bookBox : null;
  const obstacles = layout && Array.isArray(layout.obstacles) ? layout.obstacles : [];
  const overlaps = [];
  const outOfBounds = [];
  const groundingDeltas = {};
  const entries = [];

  if (nodes) {
    for (const [id, node] of nodes) {
      if (!node || !node.def || !node.grp || !node.grp.visible) continue;
      const x = node.phys ? node.phys.x : node.grp.position.x;
      const z = node.phys ? node.phys.z : node.grp.position.z;
      const zi = node.phys && Number.isInteger(node.phys.zoneIdx)
        ? clamp(node.phys.zoneIdx, 0, zones.length - 1)
        : findSupportZoneIndex(x, z, zones);
      const zone = zones[zi];
      const surfaceY = Number.isFinite(zone.surfaceY) ? zone.surfaceY : 0;
      entries.push({ id, node, x, z, r: node.def.r || 0.25, zone, surfaceY });
    }
  }

  for (let i = 0; i < entries.length; i++) {
    const A = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const B = entries[j];
      if (Math.abs(A.surfaceY - B.surfaceY) >= 0.12) continue;
      const dist = Math.hypot(A.x - B.x, A.z - B.z);
      const minDist = A.r + B.r;
      if (dist < minDist - 0.005) {
        overlaps.push({
          a: A.id,
          b: B.id,
          dist: Number(dist.toFixed(4)),
          minDist: Number(minDist.toFixed(4)),
        });
      }
    }

    if (bookBox && Math.abs(A.surfaceY - (Number.isFinite(bookBox.surfaceY) ? bookBox.surfaceY : 0)) < 0.12) {
      const cx = clamp(A.x, bookBox.minX, bookBox.maxX);
      const cz = clamp(A.z, bookBox.minZ, bookBox.maxZ);
      const dist = Math.hypot(A.x - cx, A.z - cz);
      if (dist < A.r - 0.005) {
        overlaps.push({
          a: A.id,
          b: "__book__",
          dist: Number(dist.toFixed(4)),
          minDist: Number(A.r.toFixed(4)),
        });
      }
    }

    for (let k = 0; k < obstacles.length; k++) {
      const obs = obstacles[k];
      if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) continue;
      if (Math.abs(A.surfaceY - (Number.isFinite(obs.surfaceY) ? obs.surfaceY : 0)) >= 0.12) continue;
      const dist = Math.hypot(A.x - obs.x, A.z - obs.z);
      const minDist = A.r + (obs.r || 0);
      if (dist < minDist - 0.005) {
        overlaps.push({
          a: A.id,
          b: `__obstacle_${k}__`,
          dist: Number(dist.toFixed(4)),
          minDist: Number(minDist.toFixed(4)),
        });
      }
    }

    const zn = A.zone;
    if (zn.kind === "circle") {
      const d = Math.hypot(A.x - (zn.cx || 0), A.z - (zn.cz || 0));
      if (d > (zn.radius || 0) - A.r + 0.015) {
        outOfBounds.push({ id: A.id, zoneId: zn.id, reason: "outside_circle" });
      }
    } else {
      if (A.x < zn.minX + A.r - 0.015) outOfBounds.push({ id: A.id, zoneId: zn.id, reason: "minX" });
      else if (A.x > zn.maxX - A.r + 0.015) outOfBounds.push({ id: A.id, zoneId: zn.id, reason: "maxX" });
      else if (A.z < zn.minZ + A.r - 0.015) outOfBounds.push({ id: A.id, zoneId: zn.id, reason: "minZ" });
      else if (A.z > zn.maxZ - A.r + 0.015) outOfBounds.push({ id: A.id, zoneId: zn.id, reason: "maxZ" });
    }

    const solidMinY = measureSolidMinYWorld(A.node.grp);
    groundingDeltas[A.id] = Number((solidMinY - A.surfaceY).toFixed(4));
  }

  const allGrounded = Object.values(groundingDeltas).every((d) => Math.abs(d) <= 0.015);
  return {
    ok: overlaps.length === 0 && outOfBounds.length === 0 && allGrounded,
    overlaps,
    outOfBounds,
    groundingDeltas,
  };
}

// ---------------------------------------------------------------------------
// Public API: updateDeskProps3D
// ---------------------------------------------------------------------------

export function updateDeskProps3D(nodes, t = 0, dt = 0.016, state = null) {
  if (!nodes) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
  const time = Number.isFinite(t) ? t : 0;

  // Real-time wall clock for pocket watch hands
  let nowHr = null;
  let nowMin = null;
  let nowSec = null;
  const watchNode = nodes.get("pocket_watch");
  if (watchNode && watchNode.watchHands && watchNode.grp.visible) {
    const d = new Date();
    nowSec = d.getSeconds() + d.getMilliseconds() / 1000;
    nowMin = d.getMinutes() + nowSec / 60;
    nowHr = (d.getHours() % 12) + nowMin / 60;
    watchNode.watchHands.hour.rotation.y = -(nowHr / 12) * Math.PI * 2;
    watchNode.watchHands.minute.rotation.y = -(nowMin / 60) * Math.PI * 2;
    watchNode.watchHands.second.rotation.y = -(nowSec / 60) * Math.PI * 2;
  }

  const fireScale = state && typeof state.fireScale === "number" ? clamp(state.fireScale, 0.2, 2.0) : 1.0;

  for (const [id, node] of nodes) {
    if (!node || !node.grp || !node.grp.visible) continue;

    // Candle & lampada flame shader + warm flicker + bloom halo + subsurface wax glow
    if (node.flameMats) {
      for (let i = 0; i < node.flameMats.length; i++) {
        node.flameMats[i].uniforms.uTime.value = time;
      }
    }
    if (node.light) {
      const ps = (state && state.propStates) || {};
      if (id === "candle") {
        const lit = ps.candle_lit !== false;
        if (node.flameGroup) node.flameGroup.visible = lit;
        if (node.bloom && node.bloom.sprite) node.bloom.sprite.visible = lit;
        const flick =
          Math.sin(time * 7.2) * 0.14 +
          Math.sin(time * 13.7 + 1.1) * 0.08 +
          Math.sin(time * 22.3 + 2.4) * 0.04;
        const airBoost = node.phys ? Math.min(0.28, node.phys.airSpeed * 0.25) : 0;
        node.light.intensity = lit ? (1.55 + flick * 0.58) * fireScale : 0.0;
        if (lit && node.bloom) {
          node.bloom.mat.opacity = clamp((0.26 + flick * 0.07 + airBoost * 0.12) * Math.min(1.3, fireScale), 0.12, 0.42);
          const sc = node.bloom.baseScale * (1.0 + flick * 0.10 + airBoost * 0.14);
          node.bloom.sprite.scale.set(sc, sc, 1);
          if (node.phys) {
            node.bloom.sprite.position.set(
              node.bloom.basePos.x + node.phys.tiltX * 0.08,
              node.bloom.basePos.y - Math.min(0.03, node.phys.airSpeed * 0.025),
              node.bloom.basePos.z + node.phys.tiltZ * 0.08
            );
          }
        }
        if (node.waxMat) {
          node.waxMat.emissiveIntensity = lit ? (0.28 + flick * 0.18) * Math.min(1.3, fireScale) : 0.0;
        }
      } else if (id === "lampada") {
        const lit = ps.lampada_lit !== false;
        if (node.flameGroup) node.flameGroup.visible = lit;
        if (node.bloom && node.bloom.sprite) node.bloom.sprite.visible = lit;
        const flick =
          Math.sin(time * 6.4 + 0.8) * 0.11 +
          Math.sin(time * 12.1 + 2.9) * 0.07;
        node.light.intensity = lit ? (1.45 + flick * 0.65) * fireScale : 0.0;
        if (lit && node.bloom) {
          node.bloom.mat.opacity = clamp((0.24 + flick * 0.06) * Math.min(1.3, fireScale), 0.10, 0.38);
          const sc = node.bloom.baseScale * (1.0 + flick * 0.09);
          node.bloom.sprite.scale.set(sc, sc, 1);
        }
      } else if (id === "lamp") {
        const lampOn = !(state && state.lampOn === false) && !(state && typeof state.lampScale === "number" && state.lampScale <= 0.02);
        const lScale = lampOn ? (state && typeof state.lampScale === "number" ? clamp(state.lampScale, 0.2, 2.0) : 1.0) : 0.0;
        const hum = lampOn ? Math.sin(time * 1.6) * 0.04 : 0.0;
        node.light.intensity = lampOn ? (2.15 + hum) * lScale : 0.0;
        if (node.lampMats) {
          node.lampMats.emeraldOuter.emissiveIntensity = lampOn ? 0.56 * Math.min(1.3, lScale) : 0.0;
          node.lampMats.emeraldInner.emissiveIntensity = lampOn ? 1.05 * Math.min(1.3, lScale) : 0.0;
          node.lampMats.lampBulb.emissiveIntensity = lampOn ? 1.90 * Math.min(1.3, lScale) : 0.0;
        }
      }
    }

    // Rising coffee / tea steam wisps + interactive prop states (steam, glasses, pocket watch, inkwell quill, plant watering!)
    const psAll = (state && state.propStates) || {};
    if (node.steamGroup) {
      const steamOn = id === "coffee" ? (psAll.coffee_steam !== false) : (id === "tea" ? (psAll.tea_steam !== false) : true);
      node.steamGroup.visible = steamOn;
    }
    if (node.steamMats) {
      for (let i = 0; i < node.steamMats.length; i++) {
        node.steamMats[i].uniforms.uTime.value = time;
      }
    }
    if (id === "spectacles" && node.grp) {
      const folded = Boolean(psAll.glasses_folded);
      const tgtS = folded ? 0.68 : 1.0;
      const curS = node.grp.scale.z || 1.0;
      node.grp.scale.z = curS + (tgtS - curS) * (1.0 - Math.exp(-safeDt * 8.0));
    }
    if (id === "inkwell" && node.quillPivot) {
      const dipped = psAll.inkwell_dipped !== false;
      const tgtAng = dipped ? 0.0 : 0.85;
      node.quillPivot.rotation.z += (tgtAng - node.quillPivot.rotation.z) * (1.0 - Math.exp(-safeDt * 6.5));
    }
    if (id === "pocket_watch" && node.watchHands) {
      const open = psAll.watch_open !== false;
      if (node.watchHands.hour && node.watchHands.hour.parent) {
        node.watchHands.hour.parent.visible = open;
      }
    }

    // Hourglass 180-deg flip & falling sand simulation
    if (id === "hourglass" && node.flipState) {
      const fs = node.flipState;
      if (state && typeof state.hourglassFlipped === "boolean" && state.hourglassFlipped !== fs.flipped) {
        fs.flipped = state.hourglassFlipped;
      }
      if (fs.flipped !== fs.prevFlipped) {
        fs.prevFlipped = fs.flipped;
        fs.targetAngle = fs.flipped ? Math.PI : 0;
        fs.pendingInvert = true;
        fs.flowing = true;
      }

      const ease = 1 - Math.exp(-safeDt * 6.5);
      fs.angle += (fs.targetAngle - fs.angle) * ease;
      if (Math.abs(fs.targetAngle - fs.angle) < 0.001) fs.angle = fs.targetAngle;
      fs.pivot.rotation.z = fs.angle;

      // Switch bulb orientation strictly at actual 90-degree crossing (no instant sand teleportation!)
      const visuallyFlipped = Math.abs(fs.angle) >= Math.PI * 0.5;
      if (fs.pendingInvert && visuallyFlipped === fs.flipped) {
        fs.pendingInvert = false;
        fs.progress = clamp(1.0 - fs.progress, 0.02, 0.92);
      }

      const settled = Math.abs(fs.targetAngle - fs.angle) < 0.35;
      if (settled && fs.flowing) {
        fs.progress = clamp(fs.progress + safeDt / 60, 0, 1);
        if (fs.progress >= 0.999) fs.flowing = false;
      }

      const topAmt = clamp(1.0 - fs.progress, 0.02, 1.0);
      const botAmt = clamp(fs.progress, 0.02, 1.0);

      if (!visuallyFlipped) {
        // Normal upright: sandTop is physical upper bulb, sandBot is physical lower bulb
        if (node.sandTop) {
          node.sandTop.scale.set(0.35 + 0.65 * Math.sqrt(topAmt), topAmt, 0.35 + 0.65 * Math.sqrt(topAmt));
          node.sandTop.position.y = 0.014;
        }
        if (node.sandBot) {
          node.sandBot.scale.set(0.38 + 0.62 * Math.sqrt(botAmt), botAmt, 0.38 + 0.62 * Math.sqrt(botAmt));
          node.sandBot.position.y = -0.348;
        }
        if (node.sandStream) {
          node.sandStream.visible = settled && fs.flowing && topAmt > 0.03;
          node.sandStream.position.y = -0.15;
        }
      } else {
        // Flipped 180 deg around Z: local -Y is now UP, local +Y is now DOWN
        if (node.sandBot) {
          node.sandBot.scale.set(0.35 + 0.65 * Math.sqrt(topAmt), topAmt, 0.35 + 0.65 * Math.sqrt(topAmt));
          node.sandBot.position.y = -0.014 - topAmt * 0.23;
        }
        if (node.sandTop) {
          node.sandTop.scale.set(0.38 + 0.62 * Math.sqrt(botAmt), botAmt, 0.38 + 0.62 * Math.sqrt(botAmt));
          node.sandTop.position.y = 0.348 - botAmt * 0.24;
        }
        if (node.sandStream) {
          node.sandStream.visible = settled && fs.flowing && topAmt > 0.03;
          node.sandStream.position.y = 0.15;
        }
      }
    }

    // Potted fern fronds gentle micro-sway + inertial bend from dragging
    if (node.fernFronds) {
      const tx = node.phys ? node.phys.tiltX : 0;
      const tz = node.phys ? node.phys.tiltZ : 0;
      const waterBoost = (state && typeof state.waterPulse === "number" && state.waterPulse > 0) ? state.waterPulse : 0;
      const wScale = 1.0 + waterBoost * 0.06 * Math.sin(time * 9.0);
      node.grp.scale.set(wScale, 1.0 + waterBoost * 0.08, wScale);
      for (let i = 0; i < node.fernFronds.length; i++) {
        const f = node.fernFronds[i];
        const ang = f.pivot.rotation.y;
        const radial = Math.cos(ang) * tx + Math.sin(ang) * tz;
        const lateral = -Math.sin(ang) * tx + Math.cos(ang) * tz;
        f.pivot.rotation.z = f.baseZ + Math.sin(time * 1.15 + f.phase) * f.amp - radial * 0.28;
        f.pivot.rotation.x = f.baseX + Math.cos(time * 0.85 + f.phase * 1.3) * (f.amp * 0.65) + lateral * 0.22;
      }
    }
  }
}
