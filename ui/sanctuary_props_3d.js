// Procedural 3D PBR Desk Props, 22 Botanical Plants & Parrot T-Perch for STORM READER Sanctuary
// Three.js r170 ES Module - cached procedural PBR CanvasTextures + volumetric camera-aligned GLSL FX
// Grounding invariant: every prop's exact lowest solid vertex sits at local y = 0.000
// Zero-overlap 2D rigid-body physics across desk, side_table, and flank layouts

import * as THREE from "/vendor/three.module.min.js";

function _logPropsCatch(tag, err) {
  if (typeof window !== "undefined" && window.__STORM_DEBUG_LOG && typeof console !== "undefined") {
    console.debug("[SanctuaryProps3D:" + tag + "]", err);
  }
}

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
      side_table: [0.78, -1.52],
      flank: [2.78, -1.42],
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
      side_table: [1.48, -1.52],
      flank: [3.48, -0.78],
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
      side_table: [-1.24, -1.16],
      flank: [-2.78, 0.18],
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
      side_table: [-1.54, -1.48],
      flank: [-2.78, -1.02],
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
      side_table: [-0.36, -1.52],
      flank: [-3.46, -1.38],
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
      side_table: [-1.42, 1.86],
      flank: [-2.82, 0.92],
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
      side_table: [2.22, -0.10],
      flank: [3.48, 0.08],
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
      side_table: [1.52, 1.76],
      flank: [2.78, -0.36],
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
      side_table: [2.22, 0.72],
      flank: [2.78, 0.56],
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
      side_table: [-2.02, 0.42],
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

const _GLOBAL_ROOT = typeof window !== "undefined" ? window : globalThis;
const _physicsStateMap = new WeakMap();
const _PBR_CACHE =
  _GLOBAL_ROOT.__STORM_PROPS_PBR_CACHE instanceof Map
    ? _GLOBAL_ROOT.__STORM_PROPS_PBR_CACHE
    : (_GLOBAL_ROOT.__STORM_PROPS_PBR_CACHE = new Map());
const _PLANT_PBR_CACHE =
  _GLOBAL_ROOT.__STORM_PLANT_PBR_CACHE instanceof Map
    ? _GLOBAL_ROOT.__STORM_PLANT_PBR_CACHE
    : (_GLOBAL_ROOT.__STORM_PLANT_PBR_CACHE = new Map());
const _plantAssetCache =
  _GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE &&
  _GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE.geos instanceof Map &&
  _GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE.mats instanceof Map &&
  _GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE.prototypes instanceof Map
    ? _GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE
    : (_GLOBAL_ROOT.__STORM_PLANT_ASSET_CACHE = {
        geos: new Map(),
        mats: new Map(),
        prototypes: new Map(),
      });
const _propAssetCache =
  _GLOBAL_ROOT.__STORM_PROP_ASSET_CACHE &&
  _GLOBAL_ROOT.__STORM_PROP_ASSET_CACHE.geos instanceof Map &&
  _GLOBAL_ROOT.__STORM_PROP_ASSET_CACHE.mats instanceof Map
    ? _GLOBAL_ROOT.__STORM_PROP_ASSET_CACHE
    : (_GLOBAL_ROOT.__STORM_PROP_ASSET_CACHE = {
        geos: new Map(),
        mats: new Map(),
      });
let _botanicalWarmupScheduled = false;

function isMobileSanctuaryPBR() {
  if (typeof window === "undefined") return false;
  if (window.STORM_SANCTUARY_MOBILE) return true;
  const nav = typeof navigator !== "undefined" ? navigator : null;
  return Boolean(nav && nav.maxTouchPoints > 0 && window.innerWidth <= 960);
}

function getPBRTextureSize(desktopSize = 512) {
  return isMobileSanctuaryPBR() ? Math.min(desktopSize, 256) : desktopSize;
}

function markPackCached(pack) {
  if (!pack) return pack;
  if (pack.isTexture) {
    pack.userData = Object.assign(pack.userData || {}, { _stormCached: true });
    return pack;
  }
  if (typeof pack === "object") {
    for (const k of Object.keys(pack)) {
      const v = pack[k];
      if (v && v.isTexture) {
        v.userData = Object.assign(v.userData || {}, { _stormCached: true });
      }
    }
  }
  return pack;
}
const _TZ_OFFSET_MS = new Date().getTimezoneOffset() * 60000;
const _scratchInvRoot = new THREE.Matrix4();
const _scratchRelMat = new THREE.Matrix4();
const _scratchVec = new THREE.Vector3();
const _scratchShiftVec = new THREE.Vector3();
const _scratchCheckBox = new THREE.Box3();
const _scratchTmpBox = new THREE.Box3();
const _scratchPhysEntries = [];
const _scratchPairImpacts = new Map();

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
// Resource registry for clean disposal (cached singleton textures stay alive)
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
      for (const t of textures) if (!t.userData || !t.userData._stormCached) t.dispose();
      for (const m of materials) if (!m.userData || !m.userData._stormCached) m.dispose();
      for (const g of geometries) if (!g.userData || !g.userData._stormCached) g.dispose();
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
  _scratchInvRoot.copy(group.matrixWorld).invert();
  let minY = Infinity;
  let maxY = -Infinity;
  const box = new THREE.Box3();

  group.traverse((obj) => {
    if (!isSolidMeshForGrounding(obj)) return;
    _scratchRelMat.multiplyMatrices(_scratchInvRoot, obj.matrixWorld);
    const pos = obj.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _scratchVec.fromBufferAttribute(pos, i).applyMatrix4(_scratchRelMat);
      if (_scratchVec.y < minY) minY = _scratchVec.y;
      if (_scratchVec.y > maxY) maxY = _scratchVec.y;
      box.expandByPoint(_scratchVec);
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
    _scratchCheckBox.makeEmpty();
    group.traverse((obj) => {
      if (!isSolidMeshForGrounding(obj)) return;
      _scratchTmpBox.setFromObject(obj);
      _scratchCheckBox.union(_scratchTmpBox);
    });
    _scratchShiftVec.set(0, shiftY, 0);
    box.translate(_scratchShiftVec);
    minY = _scratchCheckBox.isEmpty() ? 0 : _scratchCheckBox.min.y - group.matrixWorld.elements[13];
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

function buildCanvasTex(canvas, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = opts.wrapS ?? THREE.RepeatWrapping;
  tex.wrapT = opts.wrapT ?? THREE.RepeatWrapping;
  const baseAniso = opts.anisotropy ?? 4;
  tex.anisotropy = isMobileSanctuaryPBR() ? Math.min(baseAniso, 2) : baseAniso;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

function finishTexture(canvas, tr, opts = {}) {
  const tex = buildCanvasTex(canvas, opts);
  return tr ? tr.tex(tex) : tex;
}

const _PLANT_PBR_KEYS = new Set([
  "terracotta",
  "ceramicGlaze",
  "soil",
  "leafBroad",
  "leafMonstera",
  "leafFern",
  "leafSnake",
  "leafSpider",
  "leafDracaena",
  "leafAloe",
  "leafCalathea",
  "leafNeedle",
  "leafIvy",
  "leafBamboo",
  "flowerOrchid",
  "flowerLavender",
  "flowerBloom",
  "flowerPeaceLily",
]);

function getCachedPack(key, builderFn, targetCache = _PBR_CACHE) {
  const fullKey = isMobileSanctuaryPBR() ? `${key}_256` : key;
  if (targetCache.has(fullKey)) return targetCache.get(fullKey);
  const pack = markPackCached(builderFn());
  targetCache.set(fullKey, pack);
  return pack;
}

function getCachedPlantGeo(key, factory) {
  if (_plantAssetCache.geos.has(key)) return _plantAssetCache.geos.get(key);
  const g = factory();
  if (g) g.userData = Object.assign(g.userData || {}, { _stormCached: true });
  _plantAssetCache.geos.set(key, g);
  return g;
}

function getCachedPlantMat(key, factory) {
  const fullKey = isMobileSanctuaryPBR() ? `${key}_256` : key;
  if (_plantAssetCache.mats.has(fullKey)) return _plantAssetCache.mats.get(fullKey);
  const m = factory();
  if (m) m.userData = Object.assign(m.userData || {}, { _stormCached: true });
  _plantAssetCache.mats.set(fullKey, m);
  return m;
}

function getCachedPropGeo(key, factory) {
  if (_propAssetCache.geos.has(key)) return _propAssetCache.geos.get(key);
  const g = factory();
  if (g) g.userData = Object.assign(g.userData || {}, { _stormCached: true });
  _propAssetCache.geos.set(key, g);
  return g;
}

const _PBR_BUILDERS = {
  contactAO: () => buildContactAOTexture(),
  brass: () => buildBrushedBrassPack(),
  cork: () => buildCorkPack(),
  stoneware: () => buildStonewarePack(),
  ceramicGlaze: () => buildCeramicGlazePack(),
  coffeeCrema: () => buildCoffeeCremaTexture(),
  porcelain: () => buildPorcelainPack(),
  beeswax: () => buildBeeswaxPack(),
  walnut: () => buildWalnutPack(),
  bark: () => buildBarkPack(),
  watchDial: () => buildWatchDialTexture(),
  clockDial: () => buildClockDialTexture(),
  terracotta: () => buildTerracottaPack(),
  soil: () => buildSoilPack(),
  sand: () => buildSandPack(),
  feather: () => buildFeatherTexture(),
  tortoise: () => buildTortoiseTexture(),
  felt: () => buildFeltPack(),
  leather: () => buildLeatherPack(),
  leafBroad: () => buildBroadLeafPack(),
  leafMonstera: () => buildMonsteraLeafPack(),
  leafFern: () => buildFernFrondPack(),
  leafSnake: () => buildStrapLeafPack("snake"),
  leafSpider: () => buildStrapLeafPack("spider"),
  leafDracaena: () => buildStrapLeafPack("dracaena"),
  leafAloe: () => buildStrapLeafPack("aloe"),
  leafCalathea: () => buildStrapLeafPack("calathea"),
  leafNeedle: () => buildNeedleLeafPack(),
  leafIvy: () => buildIvyLeafPack(),
  leafBamboo: () => buildBambooLeafPack(),
  flowerOrchid: () => buildOrchidFlowerPack(),
  flowerLavender: () => buildLavenderFlowerPack(),
  flowerBloom: () => buildBloomFlowerPack(),
  flowerPeaceLily: () => buildPeaceLilyFlowerPack(),
};

export function getPack(name) {
  const fn = _PBR_BUILDERS[name];
  if (!fn) return null;
  const cache = _PLANT_PBR_KEYS.has(name) ? _PLANT_PBR_CACHE : _PBR_CACHE;
  return getCachedPack(name, fn, cache);
}

function hasCachedPack(name) {
  const cache = _PLANT_PBR_KEYS.has(name) ? _PLANT_PBR_CACHE : _PBR_CACHE;
  const fullKey = isMobileSanctuaryPBR() ? `${name}_256` : name;
  return cache.has(fullKey);
}

let _lazyPbrAccessor = null;

export function getCachedPBRTextures() {
  if (_lazyPbrAccessor) return _lazyPbrAccessor;
  const obj = {
    getPack,
    hasPack: hasCachedPack,
  };
  for (const prop of Object.keys(_PBR_BUILDERS)) {
    Object.defineProperty(obj, prop, {
      enumerable: true,
      get() {
        return getPack(prop);
      },
    });
  }
  _lazyPbrAccessor = obj;
  return obj;
}

const _BOTANICAL_WARMUP_KEYS = [
  "terracotta",
  "ceramicGlaze",
  "soil",
  "bark",
  "leafFern",
  "leafBroad",
  "leafMonstera",
  "leafSnake",
  "leafSpider",
  "leafDracaena",
  "leafAloe",
  "leafCalathea",
  "leafNeedle",
  "leafIvy",
  "leafBamboo",
  "flowerOrchid",
  "flowerLavender",
  "flowerBloom",
  "flowerPeaceLily",
];

// Strictly on-demand: never eagerly burn CPU/VRAM generating unused botanical packs at boot
export function warmUpBotanicalAssets(packKeys = null) {
  if (!Array.isArray(packKeys) || packKeys.length === 0) return;
  if (_botanicalWarmupScheduled || typeof window === "undefined" || isMobileSanctuaryPBR()) return;
  const filtered = packKeys.filter((k) => _BOTANICAL_WARMUP_KEYS.includes(k) && !hasCachedPack(k));
  if (filtered.length === 0) return;
  _botanicalWarmupScheduled = true;
  let idx = 0;
  const scheduleNext = (cb) => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(cb, { timeout: 600 });
    } else {
      window.setTimeout(cb, 48);
    }
  };
  const step = () => {
    while (idx < filtered.length) {
      const prop = filtered[idx++];
      if (hasCachedPack(prop)) continue;
      try {
        getPack(prop);
      } catch (err) {
        _logPropsCatch("warmup", err);
      }
      break;
    }
    if (idx < filtered.length) {
      scheduleNext(step);
    } else {
      _botanicalWarmupScheduled = false;
    }
  };
  scheduleNext(step);
}

// Exported helper for Wave 4B tabletop & furniture seamless tiled wood PBR
export function getTiledWalnutTextures(repeatX = 3, repeatY = 2, tr = null) {
  const base = getPack("walnut");
  const cloneWithRepeat = (src) => {
    const t = src.clone();
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.needsUpdate = true;
    return tr ? tr.tex(t) : t;
  };
  return {
    map: cloneWithRepeat(base.map),
    roughnessMap: cloneWithRepeat(base.roughnessMap),
    bumpMap: cloneWithRepeat(base.bumpMap),
  };
}

// ---------------------------------------------------------------------------
// Cached Surface & Prop PBR Texture Generators (256-512px)
// ---------------------------------------------------------------------------

function buildContactAOTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0.0, "rgba(10, 6, 3, 0.56)");
  g.addColorStop(0.45, "rgba(12, 8, 4, 0.34)");
  g.addColorStop(0.76, "rgba(14, 9, 5, 0.11)");
  g.addColorStop(1.0, "rgba(14, 9, 5, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return buildCanvasTex(c, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 1,
  });
}

function makeContactAODisc(tr, aoTex, rx, rz = rx, opacity = 0.85, x = 0, z = 0) {
  const geo = getCachedPropGeo("unit_contact_ao_disc", () => {
    const g = new THREE.CircleGeometry(1, 32);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const opKey = `contact_ao_mat:${opacity.toFixed(2)}`;
  const mat = _propAssetCache.mats.has(opKey)
    ? _propAssetCache.mats.get(opKey)
    : (() => {
        const m = new THREE.MeshBasicMaterial({
          map: aoTex,
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        m.userData._stormCached = true;
        _propAssetCache.mats.set(opKey, m);
        return m;
      })();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(rx, 1, rz);
  mesh.position.set(x, 0.002, z);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.isContactAO = true;
  return mesh;
}

function buildBrushedBrassPack() {
  const w = getPBRTextureSize(512);
  const h = w;
  const sc = 512 / w;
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
    const sy = y * sc;
    const band = (fbm2(0.5, sy * 0.08, 11, 3) - 0.5) * 0.25;
    const fineStreak = (rng() - 0.5) * 0.14;
    for (let x = 0; x < w; x++) {
      const sx = x * sc;
      const idx = (y * w + x) * 4;
      const micro = fbm2(sx * 0.014, sy * 0.28, 29, 3);
      const patina = fbm2(sx * 0.02, sy * 0.02, 71, 4);
      const brush = 0.5 + (micro - 0.5) * 0.55 + band + fineStreak * (0.4 + 0.6 * micro);
      const tarnish = clamp((patina - 0.55) * 2.3, 0, 0.45);
      cImg.data[idx] = clamp((198 + (brush - 0.5) * 44) * (1 - tarnish * 0.44), 56, 244);
      cImg.data[idx + 1] = clamp((156 + (brush - 0.5) * 38) * (1 - tarnish * 0.48), 44, 206);
      cImg.data[idx + 2] = clamp((78 + (brush - 0.5) * 24) * (1 - tarnish * 0.42), 22, 130);
      cImg.data[idx + 3] = 255;

      const rough = clamp(68 + (1 - brush) * 48 + tarnish * 86, 40, 198);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (brush - 0.5) * 114 - tarnish * 30, 0, 255);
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
    map: buildCanvasTex(cc, { srgb: true }),
    roughnessMap: buildCanvasTex(rc, {}),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildCorkPack() {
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
      cImg.data[idx] = clamp(174 + (n1 - 0.5) * 46 + (n2 - 0.5) * 22 - pit * 88, 44, 214);
      cImg.data[idx + 1] = clamp(128 + (n1 - 0.5) * 38 + (n2 - 0.5) * 18 - pit * 72, 30, 174);
      cImg.data[idx + 2] = clamp(82 + (n1 - 0.5) * 28 + (n2 - 0.5) * 14 - pit * 54, 18, 128);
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
    map: buildCanvasTex(cc, { srgb: true }),
    roughnessMap: buildCanvasTex(rc, {}),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildStonewarePack() {
  const s = getPBRTextureSize(512);
  const sc = 512 / s;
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
    const sy = y * sc;
    const v = y / (s - 1);
    const wheel = Math.sin(v * Math.PI * 34) * 0.5 + 0.5;
    const rimShade = v < 0.08 ? 1.15 : 1.0;
    const baseBand = clamp((v - 0.88) / 0.12, 0, 1);
    for (let x = 0; x < s; x++) {
      const sx = x * sc;
      const idx = (y * s + x) * 4;
      const glaze = fbm2(sx * 0.018, sy * 0.032, 509, 4);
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
    map: buildCanvasTex(cc, { srgb: true }),
    roughnessMap: buildCanvasTex(rc, {}),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

// Neutral speckled glaze so species.potColor tints it into celadon, cobalt, porcelain, charcoal, etc.
function buildCeramicGlazePack() {
  const s = getPBRTextureSize(512);
  const sc = 512 / s;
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
    const sy = y * sc;
    const v = y / (s - 1);
    const wheel = Math.sin(v * Math.PI * 44) * 0.5 + 0.5;
    const kilnRim = Math.exp(-Math.pow((v - 0.08) / 0.14, 2));
    const footUnglazed = clamp((v - 0.89) / 0.11, 0, 1);
    for (let x = 0; x < s; x++) {
      const sx = x * sc;
      const idx = (y * s + x) * 4;
      const drip = fbm2(sx * 0.032, sy * 0.012, 701, 4);
      const glaze = fbm2(sx * 0.02, sy * 0.028, 733, 3);
      const fleck = hash2(x, y, 797) > 0.991 ? 1 : 0;

      const base = 204 + (glaze - 0.5) * 24 + (wheel - 0.5) * 8 - kilnRim * 16 + kilnRim * (drip - 0.45) * 20;
      const val = clamp(base * (1 - footUnglazed * 0.18) - fleck * 74, 96, 222);
      cImg.data[idx] = val;
      cImg.data[idx + 1] = clamp(val - 3 - fleck * 8, 92, 218);
      cImg.data[idx + 2] = clamp(val - 7 - fleck * 14, 88, 212);
      cImg.data[idx + 3] = 255;

      const rough = clamp(56 + (glaze - 0.5) * 34 + footUnglazed * 135 + fleck * 45, 34, 224);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (wheel - 0.5) * 26 + (glaze - 0.5) * 32 - fleck * 34, 16, 240);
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
    map: buildCanvasTex(cc, { srgb: true }),
    roughnessMap: buildCanvasTex(rc, {}),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildCoffeeCremaTexture() {
  const s = 256;
  const c = makeCanvas(s, s);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s * 0.48, s * 0.46, 12, s * 0.5, s * 0.5, s * 0.5);
  g.addColorStop(0.0, "#140a05");
  g.addColorStop(0.68, "#1b0e07");
  g.addColorStop(0.85, "#42220d");
  g.addColorStop(0.94, "#854c22");
  g.addColorStop(1.0, "#a86b35");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const rng = makeRng(808);
  for (let i = 0; i < 85; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = s * (0.37 + rng() * 0.11);
    ctx.fillStyle = `rgba(192, 134, 78, ${0.14 + rng() * 0.24})`;
    ctx.beginPath();
    ctx.arc(s * 0.5 + Math.cos(ang) * rad, s * 0.5 + Math.sin(ang) * rad, 0.9 + rng() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return buildCanvasTex(c, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
}

function buildPorcelainPack() {
  const s = 256;
  const cc = makeCanvas(s, s);
  const rc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const rCtx = rc.getContext("2d");
  const grad = cCtx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, "#f7f1e6");
  grad.addColorStop(0.07, "#f0e7d6");
  grad.addColorStop(0.11, "#d8b45c");
  grad.addColorStop(0.13, "#f4ede0");
  grad.addColorStop(0.88, "#ece2d0");
  grad.addColorStop(1.0, "#dfd2ba");
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, s, s);
  const rng = makeRng(912);
  for (let i = 0; i < 240; i++) {
    cCtx.fillStyle = `rgba(255, 250, 240, ${rng() * 0.08})`;
    cCtx.fillRect(rng() * s, rng() * s, 2 + rng() * 8, 1);
  }
  rCtx.fillStyle = "#2c2c2c";
  rCtx.fillRect(0, 0, s, s);
  for (let i = 0; i < 180; i++) {
    const v = 35 + Math.floor(rng() * 24);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect(rng() * s, rng() * s, 4 + rng() * 14, 2);
  }
  return {
    map: buildCanvasTex(cc, { srgb: true }),
    roughnessMap: buildCanvasTex(rc, {}),
  };
}

function buildBeeswaxPack() {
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
      const streak = fbm2(x * 0.14, y * 0.022, 1223, 3);
      cImg.data[idx] = clamp(236 + (n - 0.5) * 20 + warmPool * 18 - (1 - streak) * 14, 180, 255);
      cImg.data[idx + 1] = clamp(210 + (n - 0.5) * 24 + warmPool * 10 - (1 - streak) * 20, 148, 244);
      cImg.data[idx + 2] = clamp(152 + (n - 0.5) * 26 - warmPool * 24 - (1 - streak) * 24, 92, 198);
      cImg.data[idx + 3] = 255;

      const bump = clamp(128 + (n - 0.5) * 64 + (streak - 0.5) * 56, 0, 255);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      const rough = clamp(118 + (1 - warmPool) * 34 + (n - 0.5) * 30, 74, 178);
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
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
    roughnessMap: buildCanvasTex(rc, {}),
  };
}

function buildWalnutPack() {
  const s = getPBRTextureSize(512);
  const sc = 512 / s;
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
    const sy = y * sc;
    for (let x = 0; x < s; x++) {
      const sx = x * sc;
      const idx = (y * s + x) * 4;
      const warp = fbm2(sx * 0.012, sy * 0.032, 1409, 4) * 9.5;
      const rings = Math.sin((sx * 0.088 + warp) * 1.45) * 0.5 + 0.5;
      const grain = fbm2(sx * 0.075, sy * 0.015, 1511, 3);
      const pore = hash2(x, y >> 2, 1607) > 0.94 ? 0.18 : 0.0;
      const tone = 0.55 * rings + 0.45 * grain - pore;
      cImg.data[idx] = clamp(58 + tone * 54, 28, 132);
      cImg.data[idx + 1] = clamp(34 + tone * 34, 16, 86);
      cImg.data[idx + 2] = clamp(21 + tone * 20, 10, 54);
      cImg.data[idx + 3] = 255;

      const rough = clamp(98 + (1 - grain) * 52 + pore * 120, 76, 192);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const bump = clamp(128 + (tone - 0.5) * 105 - pore * 110, 18, 236);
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
    map: buildCanvasTex(cc, { srgb: true, repeat: [2, 2] }),
    roughnessMap: buildCanvasTex(rc, { repeat: [2, 2] }),
    bumpMap: buildCanvasTex(bc, { repeat: [2, 2] }),
  };
}

function buildBarkPack() {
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
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildDialCanvas(isClock = false) {
  const physSize = getPBRTextureSize(512);
  const s = 512;
  const cx = s * 0.5;
  const cy = s * 0.5;
  const c = makeCanvas(physSize, physSize);
  const ctx = c.getContext("2d");
  if (physSize !== s) {
    ctx.scale(physSize / s, physSize / s);
  }

  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, s * 0.5);
  bg.addColorStop(0.0, "#fbf6ea");
  bg.addColorStop(0.76, "#f4ebd7");
  bg.addColorStop(0.92, "#e5d7bd");
  bg.addColorStop(1.0, "#cbb795");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, s, s);

  ctx.strokeStyle = "#8a6d3f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.stroke();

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

  const numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  ctx.fillStyle = "#191512";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 36px Georgia, 'Times New Roman', serif";
  for (let i = 0; i < 12; i++) {
    if (!isClock && i === 6) continue;
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const rad = 169;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(numerals[i], 0, 0);
    ctx.restore();
  }

  if (!isClock) {
    ctx.font = "bold 20px Georgia, 'Times New Roman', serif";
    ctx.fillText("VI", cx, cy + 196);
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
  }

  ctx.fillStyle = "#2c241b";
  ctx.font = "italic 18px Georgia, serif";
  ctx.fillText("Storm", cx, cy - 82);
  ctx.font = "11px Georgia, serif";
  ctx.fillText(isClock ? "LONDON - HORLOGERIE" : "GENEVE - CHRONOMETRE", cx, cy - 61);

  return buildCanvasTex(c, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 8,
  });
}

function buildWatchDialTexture() {
  return buildDialCanvas(false);
}

function buildClockDialTexture() {
  return buildDialCanvas(true);
}

function buildTerracottaPack() {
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
    const wheel = Math.sin(v * Math.PI * 28) * 0.5 + 0.5;
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const n = fbm2(x * 0.06, y * 0.06, 2111, 4);
      const grain = valueNoise2(x * 0.25, y * 0.25, 2221);
      const bloom = mineral * clamp((n - 0.42) * 1.9, 0, 0.48);
      cImg.data[idx] = clamp(180 + (n - 0.5) * 32 + (grain - 0.5) * 16 + bloom * 44, 96, 228);
      cImg.data[idx + 1] = clamp(98 + (n - 0.5) * 24 + (grain - 0.5) * 12 + bloom * 56, 52, 186);
      cImg.data[idx + 2] = clamp(64 + (n - 0.5) * 18 + (grain - 0.5) * 10 + bloom * 62, 32, 162);
      cImg.data[idx + 3] = 255;

      const bump = clamp(128 + (grain - 0.5) * 96 + (n - 0.5) * 42 + (wheel - 0.5) * 16, 16, 242);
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
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
    roughnessMap: buildCanvasTex(rc, {}),
  };
}

function buildSoilPack() {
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
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const clod = fbm2(x * 0.08, y * 0.08, 2503, 4);
      const grit = valueNoise2(x * 0.28, y * 0.28, 2549);
      const t = clod * 0.65 + grit * 0.35;
      cImg.data[idx] = clamp(28 + t * 44, 14, 88);
      cImg.data[idx + 1] = clamp(19 + t * 30, 10, 62);
      cImg.data[idx + 2] = clamp(13 + t * 20, 7, 44);
      cImg.data[idx + 3] = 255;

      const bVal = clamp(65 + t * 165, 10, 245);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clamp(210 + (1 - t) * 40, 185, 252);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const rng = makeRng(2591);
  for (let i = 0; i < 620; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 0.9 + rng() * 2.8;
    const t = rng();
    if (t > 0.955) {
      // White-cream perlite mineral grain
      cCtx.fillStyle = "rgba(196, 180, 154, 0.78)";
      bCtx.fillStyle = "rgb(235, 235, 235)";
    } else if (t > 0.72) {
      // Warm shredded pine bark piece
      cCtx.fillStyle = `rgba(92, 58, 34, ${0.48 + rng() * 0.42})`;
      bCtx.fillStyle = "rgb(198, 198, 198)";
    } else {
      cCtx.fillStyle = `rgba(18, 11, 7, ${0.52 + rng() * 0.4})`;
      bCtx.fillStyle = "rgb(36, 36, 36)";
    }
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }
  return {
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
    roughnessMap: buildCanvasTex(rc, {}),
  };
}

function buildSandPack() {
  const s = 256;
  const cc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  cCtx.fillStyle = "#d9ae5a";
  cCtx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, s, s);
  const rng = makeRng(2777);
  for (let i = 0; i < 2400; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 0.6 + rng() * 1.4;
    const shade = rng();
    cCtx.fillStyle = shade > 0.85
      ? "rgba(248, 224, 152, 0.72)"
      : (shade > 0.3 ? "rgba(196, 146, 66, 0.55)" : "rgba(154, 108, 42, 0.52)");
    cCtx.fillRect(x, y, r, r);
    const bv = Math.floor(70 + shade * 170);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, r, r);
  }
  return {
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildFeatherTexture() {
  const physW = getPBRTextureSize(512);
  const physH = Math.max(64, Math.round((physW / 512) * 128));
  const w = 512;
  const h = 128;
  const c = makeCanvas(physW, physH);
  const ctx = c.getContext("2d");
  if (physW !== w || physH !== h) {
    ctx.scale(physW / w, physH / h);
  }
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.52;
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

  ctx.strokeStyle = "#f2ead8";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(10, midY);
  ctx.lineTo(496, midY);
  ctx.stroke();

  return buildCanvasTex(c, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

function buildTortoiseTexture() {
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
    if (rng() > 0.45) {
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
  return buildCanvasTex(c, { srgb: true });
}

function buildFeltPack() {
  const s = 128;
  const cc = makeCanvas(s, s);
  const bc = makeCanvas(s, s);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  cCtx.fillStyle = "#163b22";
  cCtx.fillRect(0, 0, s, s);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, s, s);
  const rng = makeRng(3313);
  for (let i = 0; i < 900; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const a = rng() * Math.PI;
    cCtx.strokeStyle = rng() > 0.5 ? "rgba(38, 92, 52, 0.35)" : "rgba(10, 28, 15, 0.38)";
    cCtx.lineWidth = 1;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
    cCtx.stroke();
    const bv = 90 + Math.floor(rng() * 80);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
    bCtx.stroke();
  }
  return {
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
  };
}

function buildLeatherPack() {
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
    for (let x = 0; x < s; x++) {
      const idx = (y * s + x) * 4;
      const pebble = fbm2(x * 0.22, y * 0.22, 3407, 3);
      const wear = fbm2(x * 0.03, y * 0.03, 3457, 3);
      const tone = pebble * 0.55 + wear * 0.45;
      cImg.data[idx] = clamp(56 + tone * 34, 34, 108);
      cImg.data[idx + 1] = clamp(24 + tone * 18, 14, 58);
      cImg.data[idx + 2] = clamp(18 + tone * 14, 10, 42);
      cImg.data[idx + 3] = 255;

      const bump = clamp(96 + pebble * 130, 20, 240);
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      const rough = clamp(142 + (1 - wear) * 46, 108, 210);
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
    map: buildCanvasTex(cc, { srgb: true }),
    bumpMap: buildCanvasTex(bc, {}),
    roughnessMap: buildCanvasTex(rc, {}),
  };
}

// ---------------------------------------------------------------------------
// Cached Botanical Foliage & Petal Alpha-Cutout PBR Texture Pack (256-512px)
// Note: Vertical leaves draw base at y=h (UV v=0) and tip at y=0 (UV v=1).
// ---------------------------------------------------------------------------

function makeBotanicalMaps(w, h) {
  const aw = isMobileSanctuaryPBR() ? Math.min(w, 256) : w;
  const ah = isMobileSanctuaryPBR() ? Math.min(h, 256) : h;
  const cc = makeCanvas(aw, ah);
  const bc = makeCanvas(aw, ah);
  const rc = makeCanvas(aw, ah);
  const cCtx = cc.getContext("2d");
  const bCtx = bc.getContext("2d");
  const rCtx = rc.getContext("2d");
  if (aw !== w || ah !== h) {
    const sx = aw / w;
    const sy = ah / h;
    cCtx.scale(sx, sy);
    bCtx.scale(sx, sy);
    rCtx.scale(sx, sy);
  }
  cCtx.clearRect(0, 0, w, h);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = "#767676";
  rCtx.fillRect(0, 0, w, h);
  return { cc, bc, rc, cCtx, bCtx, rCtx };
}

function finalizeBotanicalMaps({ cc, bc, rc }, clampEdge = true) {
  const wrap = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  return {
    map: buildCanvasTex(cc, { srgb: true, wrapS: wrap, wrapT: wrap, anisotropy: 4 }),
    bumpMap: buildCanvasTex(bc, { wrapS: wrap, wrapT: wrap, anisotropy: 4 }),
    roughnessMap: buildCanvasTex(rc, { wrapS: wrap, wrapT: wrap, anisotropy: 4 }),
  };
}

function buildBroadLeafPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;

  // Outline silhouette (base at y=246, tip at y=10)
  const drawOutline = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(cx, 244);
    ctx.bezierCurveTo(cx - 102, 212, cx - 108, 92, cx, 12);
    ctx.bezierCurveTo(cx + 108, 92, cx + 102, 212, cx, 244);
    ctx.closePath();
  };

  cCtx.save();
  drawOutline(cCtx);
  const g = cCtx.createLinearGradient(0, 244, 0, 12);
  g.addColorStop(0.0, "#8fb07a");
  g.addColorStop(0.25, "#b6d49a");
  g.addColorStop(0.75, "#cce6ac");
  g.addColorStop(1.0, "#e2f2be");
  cCtx.fillStyle = g;
  cCtx.fill();
  cCtx.clip();

  // Subtle organic chlorophyll mottling
  const rng = makeRng(4101);
  for (let i = 0; i < 60; i++) {
    cCtx.fillStyle = rng() > 0.5 ? "rgba(255,255,220,0.06)" : "rgba(20,55,18,0.08)";
    cCtx.beginPath();
    cCtx.ellipse(rng() * s, rng() * s, 10 + rng() * 24, 6 + rng() * 14, rng() * Math.PI, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Central midrib & 7 pairs of curved lateral veins
  cCtx.strokeStyle = "rgba(225, 244, 175, 0.72)";
  cCtx.lineWidth = 4.5;
  cCtx.lineCap = "round";
  cCtx.beginPath();
  cCtx.moveTo(cx, 248);
  cCtx.quadraticCurveTo(cx + 2, 130, cx, 18);
  cCtx.stroke();

  bCtx.strokeStyle = "rgb(218, 218, 218)";
  bCtx.lineWidth = 5.0;
  bCtx.lineCap = "round";
  bCtx.beginPath();
  bCtx.moveTo(cx, 248);
  bCtx.lineTo(cx, 18);
  bCtx.stroke();

  rCtx.fillStyle = "#545454";
  drawOutline(rCtx);
  rCtx.fill();

  for (let v = 0; v < 7; v++) {
    const t = 0.16 + v * 0.11;
    const y0 = 238 - t * 204;
    const span = Math.sin(t * Math.PI) * 84;
    for (const side of [-1, 1]) {
      cCtx.strokeStyle = "rgba(218, 238, 168, 0.48)";
      cCtx.lineWidth = 2.0 - t * 0.8;
      cCtx.beginPath();
      cCtx.moveTo(cx, y0);
      cCtx.quadraticCurveTo(cx + side * span * 0.55, y0 - 14, cx + side * span * 0.92, y0 - 38);
      cCtx.stroke();

      bCtx.strokeStyle = "rgb(176, 176, 176)";
      bCtx.lineWidth = 2.4;
      bCtx.beginPath();
      bCtx.moveTo(cx, y0);
      bCtx.quadraticCurveTo(cx + side * span * 0.55, y0 - 14, cx + side * span * 0.92, y0 - 38);
      bCtx.stroke();

      rCtx.strokeStyle = "#888888";
      rCtx.lineWidth = 2.0;
      rCtx.beginPath();
      rCtx.moveTo(cx, y0);
      rCtx.quadraticCurveTo(cx + side * span * 0.55, y0 - 14, cx + side * span * 0.92, y0 - 38);
      rCtx.stroke();
    }
  }
  cCtx.restore();

  return finalizeBotanicalMaps(maps);
}

function buildMonsteraLeafPack() {
  const s = 512;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;

  const drawHeart = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(cx, 442);
    ctx.bezierCurveTo(cx - 72, 488, cx - 224, 438, cx - 216, 260);
    ctx.bezierCurveTo(cx - 208, 128, cx - 102, 42, cx, 18);
    ctx.bezierCurveTo(cx + 102, 42, cx + 208, 128, cx + 216, 260);
    ctx.bezierCurveTo(cx + 224, 438, cx + 72, 488, cx, 442);
    ctx.closePath();
  };

  cCtx.save();
  drawHeart(cCtx);
  const g = cCtx.createRadialGradient(cx, 250, 24, cx, 250, 238);
  g.addColorStop(0.0, "#2f8544");
  g.addColorStop(0.65, "#1f6833");
  g.addColorStop(1.0, "#154f25");
  cCtx.fillStyle = g;
  cCtx.fill();
  cCtx.clip();

  // Midrib + veins
  cCtx.strokeStyle = "rgba(134, 198, 102, 0.78)";
  cCtx.lineWidth = 8;
  cCtx.lineCap = "round";
  cCtx.beginPath();
  cCtx.moveTo(cx, 496);
  cCtx.lineTo(cx, 26);
  cCtx.stroke();

  bCtx.strokeStyle = "rgb(232, 232, 232)";
  bCtx.lineWidth = 9;
  bCtx.beginPath();
  bCtx.moveTo(cx, 496);
  bCtx.lineTo(cx, 26);
  bCtx.stroke();

  rCtx.fillStyle = "#3a3a3a";
  drawHeart(rCtx);
  rCtx.fill();

  const veinHeights = [372, 304, 236, 170, 110];
  for (let i = 0; i < veinHeights.length; i++) {
    const y0 = veinHeights[i];
    const span = 188 - i * 24;
    for (const side of [-1, 1]) {
      cCtx.strokeStyle = "rgba(116, 184, 88, 0.56)";
      cCtx.lineWidth = 4.2 - i * 0.4;
      cCtx.beginPath();
      cCtx.moveTo(cx, y0);
      cCtx.quadraticCurveTo(cx + side * span * 0.52, y0 - 20, cx + side * span, y0 - 44);
      cCtx.stroke();

      bCtx.strokeStyle = "rgb(190, 190, 190)";
      bCtx.lineWidth = 4.5;
      bCtx.beginPath();
      bCtx.moveTo(cx, y0);
      bCtx.quadraticCurveTo(cx + side * span * 0.52, y0 - 20, cx + side * span, y0 - 44);
      bCtx.stroke();
    }
  }
  cCtx.restore();

  // Iconic Monstera fenestration cutouts (alpha = 0!)
  cCtx.save();
  cCtx.globalCompositeOperation = "destination-out";
  cCtx.fillStyle = "#000000";
  const splitRows = [338, 270, 204, 140];
  for (let i = 0; i < splitRows.length; i++) {
    const y = splitRows[i];
    const innerX = 56 + (3 - i) * 6;
    const hCut = 18 - i * 1.5;
    for (const side of [-1, 1]) {
      cCtx.beginPath();
      cCtx.moveTo(cx + side * innerX, y);
      cCtx.quadraticCurveTo(cx + side * 145, y - hCut * 1.3, cx + side * 240, y - 34);
      cCtx.lineTo(cx + side * 240, y - 34 + hCut * 1.6);
      cCtx.quadraticCurveTo(cx + side * 140, y + hCut * 0.5, cx + side * innerX, y);
      cCtx.closePath();
      cCtx.fill();
    }
  }
  // Inner oval fenestration holes near midrib
  for (const [hx, hy, rx, ry, rot] of [
    [-46, 294, 14, 24, -0.35],
    [48, 240, 13, 22, 0.35],
    [-42, 184, 11, 18, -0.3],
  ]) {
    cCtx.save();
    cCtx.translate(cx + hx, hy);
    cCtx.rotate(rot);
    cCtx.beginPath();
    cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }
  cCtx.restore();

  return finalizeBotanicalMaps(maps);
}

function buildFernFrondPack() {
  const w = 512;
  const h = 256;
  const maps = makeBotanicalMaps(w, h);
  const { cCtx, bCtx, rCtx } = maps;
  const midY = h * 0.5;

  const stemGrad = cCtx.createLinearGradient(16, midY, 496, midY);
  stemGrad.addColorStop(0.0, "#314a1e");
  stemGrad.addColorStop(0.65, "#466e2a");
  stemGrad.addColorStop(1.0, "#649438");
  cCtx.strokeStyle = stemGrad;
  cCtx.lineWidth = 4.6;
  cCtx.lineCap = "round";
  cCtx.beginPath();
  cCtx.moveTo(10, midY);
  cCtx.lineTo(496, midY);
  cCtx.stroke();

  bCtx.strokeStyle = "rgb(225, 225, 225)";
  bCtx.lineWidth = 5.2;
  bCtx.beginPath();
  bCtx.moveTo(10, midY);
  bCtx.lineTo(496, midY);
  bCtx.stroke();

  const pairs = 25;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const x = 36 + t * 448;
    const env = Math.pow(Math.sin(clamp(t * 0.94 + 0.06, 0, 1) * Math.PI), 0.72) * (1 - t * 0.34);
    const pinnaLen = 12 + env * 94;
    const pinnaW = 5.5 + env * 11.5;

    for (const side of [-1, 1]) {
      cCtx.save();
      cCtx.translate(x + side * 1.5, midY);
      cCtx.rotate(side * (-1.12 - t * 0.16));
      const g = cCtx.createLinearGradient(0, 0, pinnaLen, 0);
      g.addColorStop(0.0, "#2f5722");
      g.addColorStop(0.55, t > 0.7 ? "#5f9838" : "#44782b");
      g.addColorStop(1.0, t > 0.7 ? "#86bd50" : "#5e9138");
      cCtx.fillStyle = g;
      cCtx.beginPath();
      cCtx.moveTo(0, -pinnaW * 0.38);
      cCtx.quadraticCurveTo(pinnaLen * 0.42, -pinnaW * 0.95, pinnaLen, 0);
      cCtx.quadraticCurveTo(pinnaLen * 0.42, pinnaW * 0.88, 0, pinnaW * 0.38);
      cCtx.closePath();
      cCtx.fill();

      cCtx.strokeStyle = "rgba(148, 194, 98, 0.46)";
      cCtx.lineWidth = 1.0;
      cCtx.beginPath();
      cCtx.moveTo(2, 0);
      cCtx.lineTo(pinnaLen * 0.86, 0);
      cCtx.stroke();
      cCtx.restore();

      bCtx.save();
      bCtx.translate(x + side * 1.5, midY);
      bCtx.rotate(side * (-1.12 - t * 0.16));
      bCtx.fillStyle = "rgb(174, 174, 174)";
      bCtx.beginPath();
      bCtx.moveTo(0, -pinnaW * 0.36);
      bCtx.quadraticCurveTo(pinnaLen * 0.42, -pinnaW * 0.90, pinnaLen, 0);
      bCtx.quadraticCurveTo(pinnaLen * 0.42, pinnaW * 0.84, 0, pinnaW * 0.36);
      bCtx.closePath();
      bCtx.fill();
      bCtx.restore();

      rCtx.save();
      rCtx.translate(x + side * 1.5, midY);
      rCtx.rotate(side * (-1.12 - t * 0.16));
      rCtx.fillStyle = "#7a7a7a";
      rCtx.beginPath();
      rCtx.ellipse(pinnaLen * 0.5, 0, pinnaLen * 0.48, pinnaW * 0.65, 0, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    }
  }
  return finalizeBotanicalMaps(maps);
}

function buildStrapLeafPack(variant) {
  const w = 256;
  const h = 512;
  const maps = makeBotanicalMaps(w, h);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = w * 0.5;

  const isWide = variant === "calathea" || variant === "snake";
  const maxHalfW = variant === "calathea" ? 104 : (variant === "snake" ? 72 : (variant === "aloe" ? 56 : 42));

  const drawBlade = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(cx - maxHalfW * 0.42, 504);
    ctx.bezierCurveTo(cx - maxHalfW * 1.15, 340, cx - maxHalfW * 0.86, 136, cx, 10);
    ctx.bezierCurveTo(cx + maxHalfW * 0.86, 136, cx + maxHalfW * 1.15, 340, cx + maxHalfW * 0.42, 504);
    ctx.closePath();
  };

  cCtx.save();
  drawBlade(cCtx);
  cCtx.clip();

  if (variant === "snake") {
    // Sansevieria mottled horizontal tiger bands + golden outer margin
    cCtx.fillStyle = "#d4d85e";
    cCtx.fillRect(0, 0, w, h);
    cCtx.fillStyle = "#245834";
    cCtx.beginPath();
    cCtx.moveTo(cx - maxHalfW * 0.34, 504);
    cCtx.bezierCurveTo(cx - maxHalfW * 0.96, 340, cx - maxHalfW * 0.72, 136, cx, 24);
    cCtx.bezierCurveTo(cx + maxHalfW * 0.72, 136, cx + maxHalfW * 0.96, 340, cx + maxHalfW * 0.34, 504);
    cCtx.closePath();
    cCtx.fill();

    const rng = makeRng(4311);
    for (let y = 32; y < 490; y += 22) {
      cCtx.fillStyle = "rgba(136, 182, 126, 0.44)";
      cCtx.beginPath();
      for (let x = 20; x <= w - 20; x += 16) {
        const yy = y + (rng() - 0.5) * 14;
        if (x === 20) cCtx.moveTo(x, yy);
        else cCtx.lineTo(x, yy);
      }
      for (let x = w - 20; x >= 20; x -= 16) {
        cCtx.lineTo(x, y + 10 + (rng() - 0.5) * 10);
      }
      cCtx.closePath();
      cCtx.fill();
    }
  } else if (variant === "spider") {
    // Fresh emerald border + wide creamy-white central variegation stripe
    cCtx.fillStyle = "#367d3c";
    cCtx.fillRect(0, 0, w, h);
    cCtx.fillStyle = "#eef6d2";
    cCtx.beginPath();
    cCtx.moveTo(cx - maxHalfW * 0.20, 504);
    cCtx.bezierCurveTo(cx - maxHalfW * 0.46, 340, cx - maxHalfW * 0.34, 136, cx, 18);
    cCtx.bezierCurveTo(cx + maxHalfW * 0.34, 136, cx + maxHalfW * 0.46, 340, cx + maxHalfW * 0.20, 504);
    cCtx.closePath();
    cCtx.fill();
  } else if (variant === "dracaena") {
    // Crimson-edged sword blade with deep olive-jade interior
    cCtx.fillStyle = "#b5333d";
    cCtx.fillRect(0, 0, w, h);
    cCtx.fillStyle = "#265830";
    cCtx.beginPath();
    cCtx.moveTo(cx - maxHalfW * 0.34, 504);
    cCtx.bezierCurveTo(cx - maxHalfW * 0.94, 340, cx - maxHalfW * 0.68, 136, cx, 26);
    cCtx.bezierCurveTo(cx + maxHalfW * 0.68, 136, cx + maxHalfW * 0.94, 340, cx + maxHalfW * 0.34, 504);
    cCtx.closePath();
    cCtx.fill();
  } else if (variant === "aloe") {
    // Fleshy sage-green with pale frosted spots & tiny tooth highlights
    const g = cCtx.createLinearGradient(0, 504, 0, 12);
    g.addColorStop(0.0, "#3a734c");
    g.addColorStop(0.7, "#509062");
    g.addColorStop(1.0, "#7ab882");
    cCtx.fillStyle = g;
    cCtx.fillRect(0, 0, w, h);
    const rng = makeRng(4493);
    for (let i = 0; i < 80; i++) {
      cCtx.fillStyle = `rgba(218, 240, 206, ${0.22 + rng() * 0.32})`;
      cCtx.beginPath();
      cCtx.ellipse(cx + (rng() - 0.5) * maxHalfW * 1.4, 40 + rng() * 430, 2 + rng() * 3.5, 4 + rng() * 7, 0, 0, Math.PI * 2);
      cCtx.fill();
    }
  } else {
    // Calathea: deep velvety emerald + pale lime herringbone feathering + maroon border
    cCtx.fillStyle = "#1a4d30";
    cCtx.fillRect(0, 0, w, h);
    cCtx.strokeStyle = "rgba(146, 56, 86, 0.72)";
    cCtx.lineWidth = 10;
    drawBlade(cCtx);
    cCtx.stroke();
    for (let v = 0; v < 9; v++) {
      const y0 = 448 - v * 46;
      const span = 78 - v * 4;
      for (const side of [-1, 1]) {
        cCtx.fillStyle = v % 2 === 0 ? "rgba(182, 224, 134, 0.68)" : "rgba(116, 178, 92, 0.45)";
        cCtx.beginPath();
        cCtx.moveTo(cx, y0);
        cCtx.quadraticCurveTo(cx + side * span * 0.5, y0 - 10, cx + side * span, y0 - 34);
        cCtx.quadraticCurveTo(cx + side * span * 0.48, y0 - 24, cx, y0 - 16);
        cCtx.closePath();
        cCtx.fill();
      }
    }
  }

  // Central longitudinal ridge / midrib
  cCtx.strokeStyle = "rgba(235, 248, 205, 0.36)";
  cCtx.lineWidth = isWide ? 4 : 3;
  cCtx.beginPath();
  cCtx.moveTo(cx, 504);
  cCtx.lineTo(cx, 16);
  cCtx.stroke();

  bCtx.strokeStyle = "rgb(210, 210, 210)";
  bCtx.lineWidth = 5;
  bCtx.beginPath();
  bCtx.moveTo(cx, 504);
  bCtx.lineTo(cx, 16);
  bCtx.stroke();

  rCtx.fillStyle = variant === "aloe" ? "#727272" : "#565656";
  drawBlade(rCtx);
  rCtx.fill();
  cCtx.restore();

  // Aloe marginal teeth outside main blade edge
  if (variant === "aloe") {
    for (let y = 70; y < 470; y += 28) {
      const t = (504 - y) / 494;
      const hw = maxHalfW * Math.sin(t * Math.PI * 0.88 + 0.14) * 0.96;
      for (const side of [-1, 1]) {
        cCtx.fillStyle = "#cde6bd";
        cCtx.beginPath();
        cCtx.moveTo(cx + side * (hw - 4), y + 4);
        cCtx.lineTo(cx + side * (hw + 9), y - 4);
        cCtx.lineTo(cx + side * (hw - 4), y - 8);
        cCtx.closePath();
        cCtx.fill();
      }
    }
  }

  return finalizeBotanicalMaps(maps);
}

function buildNeedleLeafPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;
  const rng = makeRng(4723);

  // Woody central twiglet
  cCtx.strokeStyle = "#5c432a";
  cCtx.lineWidth = 5;
  cCtx.lineCap = "round";
  cCtx.beginPath();
  cCtx.moveTo(cx, 246);
  cCtx.quadraticCurveTo(cx - 8, 145, cx + 4, 48);
  cCtx.stroke();

  // Dense layered pine/juniper/rosemary needles
  for (let i = 0; i < 96; i++) {
    const t = i / 95;
    const baseY = 232 - t * 182;
    const baseX = cx + Math.sin(t * 4.2) * 8;
    const side = i % 2 === 0 ? -1 : 1;
    const ang = side * (0.35 + rng() * 0.88) - Math.PI * 0.5;
    const len = 34 + (1 - Math.abs(t - 0.5)) * 46 + rng() * 18;
    const ex = baseX + Math.cos(ang) * len;
    const ey = baseY + Math.sin(ang) * len;

    const bright = t > 0.65 || rng() > 0.65;
    cCtx.strokeStyle = bright ? "#96c478" : (rng() > 0.4 ? "#5b8f48" : "#3a6932");
    cCtx.lineWidth = 3.2 + rng() * 1.4;
    cCtx.beginPath();
    cCtx.moveTo(baseX, baseY);
    cCtx.quadraticCurveTo((baseX + ex) * 0.5, (baseY + ey) * 0.5 - 6, ex, ey);
    cCtx.stroke();

    bCtx.strokeStyle = bright ? "rgb(205,205,205)" : "rgb(155,155,155)";
    bCtx.lineWidth = 3.2;
    bCtx.beginPath();
    bCtx.moveTo(baseX, baseY);
    bCtx.lineTo(ex, ey);
    bCtx.stroke();

    rCtx.strokeStyle = "#888888";
    rCtx.lineWidth = 3.2;
    rCtx.beginPath();
    rCtx.moveTo(baseX, baseY);
    rCtx.lineTo(ex, ey);
    rCtx.stroke();
  }
  return finalizeBotanicalMaps(maps);
}

function buildIvyLeafPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;

  const drawIvy = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(cx, 224);
    ctx.bezierCurveTo(cx - 56, 246, cx - 116, 198, cx - 98, 148);
    ctx.lineTo(cx - 114, 118);
    ctx.lineTo(cx - 64, 108);
    ctx.lineTo(cx - 56, 62);
    ctx.lineTo(cx - 24, 72);
    ctx.lineTo(cx, 12);
    ctx.lineTo(cx + 24, 72);
    ctx.lineTo(cx + 56, 62);
    ctx.lineTo(cx + 64, 108);
    ctx.lineTo(cx + 114, 118);
    ctx.lineTo(cx + 98, 148);
    ctx.bezierCurveTo(cx + 116, 198, cx + 56, 246, cx, 224);
    ctx.closePath();
  };

  cCtx.save();
  drawIvy(cCtx);
  const g = cCtx.createRadialGradient(cx, 152, 8, cx, 136, 116);
  g.addColorStop(0.0, "#4f8d42");
  g.addColorStop(0.6, "#2c642a");
  g.addColorStop(1.0, "#1d4a1e");
  cCtx.fillStyle = g;
  cCtx.fill();
  cCtx.clip();

  // Palmate pale veins radiating from base (cx, 206)
  const tips = [
    [cx, 20],
    [cx - 54, 68],
    [cx + 54, 68],
    [cx - 104, 124],
    [cx + 104, 124],
  ];
  for (const [tx, ty] of tips) {
    cCtx.strokeStyle = "rgba(196, 226, 144, 0.72)";
    cCtx.lineWidth = 3.2;
    cCtx.beginPath();
    cCtx.moveTo(cx, 210);
    cCtx.lineTo(tx, ty);
    cCtx.stroke();

    bCtx.strokeStyle = "rgb(218, 218, 218)";
    bCtx.lineWidth = 3.6;
    bCtx.beginPath();
    bCtx.moveTo(cx, 210);
    bCtx.lineTo(tx, ty);
    bCtx.stroke();
  }
  rCtx.fillStyle = "#525252";
  drawIvy(rCtx);
  rCtx.fill();
  cCtx.restore();

  return finalizeBotanicalMaps(maps);
}

function buildBambooLeafPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;
  const blades = [
    { ang: -0.58, len: 162, w: 18 },
    { ang: -0.20, len: 214, w: 21 },
    { ang: 0.16, len: 224, w: 21 },
    { ang: 0.55, len: 158, w: 17 },
  ];
  for (const bl of blades) {
    cCtx.save();
    cCtx.translate(cx, 242);
    cCtx.rotate(bl.ang);
    const g = cCtx.createLinearGradient(0, 0, 0, -bl.len);
    g.addColorStop(0.0, "#3b762c");
    g.addColorStop(0.65, "#64a440");
    g.addColorStop(1.0, "#94cc5a");
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.moveTo(0, 0);
    cCtx.quadraticCurveTo(-bl.w, -bl.len * 0.42, 0, -bl.len);
    cCtx.quadraticCurveTo(bl.w, -bl.len * 0.42, 0, 0);
    cCtx.closePath();
    cCtx.fill();
    cCtx.strokeStyle = "rgba(210, 240, 150, 0.5)";
    cCtx.lineWidth = 1.6;
    cCtx.beginPath();
    cCtx.moveTo(0, -4);
    cCtx.lineTo(0, -bl.len * 0.9);
    cCtx.stroke();
    cCtx.restore();

    bCtx.save();
    bCtx.translate(cx, 242);
    bCtx.rotate(bl.ang);
    bCtx.fillStyle = "rgb(185,185,185)";
    bCtx.beginPath();
    bCtx.moveTo(0, 0);
    bCtx.quadraticCurveTo(-bl.w, -bl.len * 0.42, 0, -bl.len);
    bCtx.quadraticCurveTo(bl.w, -bl.len * 0.42, 0, 0);
    bCtx.closePath();
    bCtx.fill();
    bCtx.restore();

    rCtx.save();
    rCtx.translate(cx, 242);
    rCtx.rotate(bl.ang);
    rCtx.fillStyle = "#5c5c5c";
    rCtx.beginPath();
    rCtx.ellipse(0, -bl.len * 0.5, bl.w * 0.7, bl.len * 0.48, 0, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }
  return finalizeBotanicalMaps(maps);
}

function buildOrchidFlowerPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;
  const cy = s * 0.5;

  const drawPetal = (ang, rx, ry, colA, colB, spots) => {
    cCtx.save();
    cCtx.translate(cx, cy);
    cCtx.rotate(ang);
    const g = cCtx.createRadialGradient(0, -ry * 0.35, 6, 0, -ry * 0.5, ry * 1.1);
    g.addColorStop(0.0, colA);
    g.addColorStop(1.0, colB);
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.ellipse(0, -ry * 0.75, rx, ry, 0, 0, Math.PI * 2);
    cCtx.fill();
    if (spots) {
      const rng = makeRng(5113 + Math.round(ang * 100));
      for (let i = 0; i < 16; i++) {
        cCtx.fillStyle = "rgba(182, 34, 114, 0.55)";
        cCtx.beginPath();
        cCtx.arc((rng() - 0.5) * rx * 1.1, -ry * (0.25 + rng() * 0.85), 2 + rng() * 3.5, 0, Math.PI * 2);
        cCtx.fill();
      }
    }
    cCtx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(ang);
    bCtx.fillStyle = "rgb(185,185,185)";
    bCtx.beginPath();
    bCtx.ellipse(0, -ry * 0.75, rx, ry, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  };

  // 3 narrow outer sepals
  drawPetal(0, 28, 62, "#fff9fc", "#f6d8ea", true);
  drawPetal(2.42, 26, 60, "#fff9fc", "#f6d8ea", true);
  drawPetal(-2.42, 26, 60, "#fff9fc", "#f6d8ea", true);
  // 2 broad lateral moth petals
  drawPetal(1.38, 48, 56, "#ffffff", "#f2b8da", true);
  drawPetal(-1.38, 48, 56, "#ffffff", "#f2b8da", true);

  // Ornate crimson-gold labellum lip
  const lg = cCtx.createRadialGradient(cx, cy + 8, 4, cx, cy + 12, 34);
  lg.addColorStop(0.0, "#ffd84d");
  lg.addColorStop(0.55, "#c41e72");
  lg.addColorStop(1.0, "#7c0a42");
  cCtx.fillStyle = lg;
  cCtx.beginPath();
  cCtx.ellipse(cx, cy + 12, 24, 30, 0, 0, Math.PI * 2);
  cCtx.fill();

  rCtx.fillStyle = "#6c6c6c";
  rCtx.fillRect(0, 0, s, s);
  return finalizeBotanicalMaps(maps);
}

function buildLavenderFlowerPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;
  const rng = makeRng(5321);

  // Silvery-green lower stem
  cCtx.strokeStyle = "#7a9a7e";
  cCtx.lineWidth = 4.5;
  cCtx.beginPath();
  cCtx.moveTo(cx, 248);
  cCtx.lineTo(cx, 30);
  cCtx.stroke();

  // Whorled clusters of purple-violet lavender buds
  for (let row = 0; row < 12; row++) {
    const t = row / 11;
    const y = 178 - t * 144;
    const spread = (1 - t * 0.45) * 26;
    const count = 4 + (row < 8 ? 2 : 0);
    for (let k = 0; k < count; k++) {
      const ox = (rng() - 0.5) * spread * 2;
      const oy = (rng() - 0.5) * 14;
      const rx = 7 + rng() * 5;
      const ry = 10 + rng() * 5;
      const rot = (ox / 30) * 0.45;
      cCtx.save();
      cCtx.translate(cx + ox, y + oy);
      cCtx.rotate(rot);
      const g = cCtx.createLinearGradient(0, ry, 0, -ry);
      g.addColorStop(0.0, "#5c3d94");
      g.addColorStop(0.55, "#8b66cc");
      g.addColorStop(1.0, "#bea6f2");
      cCtx.fillStyle = g;
      cCtx.beginPath();
      cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();

      bCtx.save();
      bCtx.translate(cx + ox, y + oy);
      bCtx.rotate(rot);
      bCtx.fillStyle = "rgb(208,208,208)";
      bCtx.beginPath();
      bCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }
  }
  rCtx.fillStyle = "#8c8c8c";
  rCtx.fillRect(0, 0, s, s);
  return finalizeBotanicalMaps(maps);
}

function buildBloomFlowerPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;
  const cy = s * 0.5;

  // Neutral blush-ivory layered petals so accentColor tints richly
  for (let ring = 0; ring < 2; ring++) {
    const cnt = ring === 0 ? 7 : 6;
    const rad = ring === 0 ? 54 : 34;
    const pRx = ring === 0 ? 34 : 24;
    const pRy = ring === 0 ? 48 : 34;
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + ring * 0.42;
      cCtx.save();
      cCtx.translate(cx, cy);
      cCtx.rotate(a);
      const g = cCtx.createRadialGradient(0, -rad * 0.5, 4, 0, -rad, pRy * 1.2);
      g.addColorStop(0.0, "#ffffff");
      g.addColorStop(0.65, "#f0dce2");
      g.addColorStop(1.0, "#d8b4c0");
      cCtx.fillStyle = g;
      cCtx.beginPath();
      cCtx.ellipse(0, -rad, pRx, pRy, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();

      bCtx.save();
      bCtx.translate(cx, cy);
      bCtx.rotate(a);
      bCtx.fillStyle = ring === 0 ? "rgb(176,176,176)" : "rgb(212,212,212)";
      bCtx.beginPath();
      bCtx.ellipse(0, -rad, pRx, pRy, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }
  }
  const cg = cCtx.createRadialGradient(cx, cy, 2, cx, cy, 22);
  cg.addColorStop(0.0, "#fff0a8");
  cg.addColorStop(1.0, "#e6a832");
  cCtx.fillStyle = cg;
  cCtx.beginPath();
  cCtx.arc(cx, cy, 20, 0, Math.PI * 2);
  cCtx.fill();
  rCtx.fillStyle = "#7a7a7a";
  rCtx.fillRect(0, 0, s, s);
  return finalizeBotanicalMaps(maps);
}

function buildPeaceLilyFlowerPack() {
  const s = 256;
  const maps = makeBotanicalMaps(s, s);
  const { cCtx, bCtx, rCtx } = maps;
  const cx = s * 0.5;

  const g = cCtx.createLinearGradient(0, 240, 0, 14);
  g.addColorStop(0.0, "#dbe4cc");
  g.addColorStop(0.25, "#f6f5ef");
  g.addColorStop(0.85, "#ffffff");
  g.addColorStop(1.0, "#e2ebd6");
  cCtx.fillStyle = g;
  cCtx.beginPath();
  cCtx.moveTo(cx, 244);
  cCtx.bezierCurveTo(cx - 88, 204, cx - 82, 82, cx, 12);
  cCtx.bezierCurveTo(cx + 82, 82, cx + 88, 204, cx, 244);
  cCtx.closePath();
  cCtx.fill();

  // Central cream-gold textured spadix
  const sg = cCtx.createLinearGradient(cx - 12, 0, cx + 12, 0);
  sg.addColorStop(0.0, "#c8a958");
  sg.addColorStop(0.5, "#f2dfa0");
  sg.addColorStop(1.0, "#b89642");
  cCtx.fillStyle = sg;
  cCtx.beginPath();
  cCtx.ellipse(cx, 134, 12, 54, 0, 0, Math.PI * 2);
  cCtx.fill();

  bCtx.fillStyle = "rgb(200,200,200)";
  bCtx.beginPath();
  bCtx.ellipse(cx, 134, 13, 55, 0, 0, Math.PI * 2);
  bCtx.fill();
  rCtx.fillStyle = "#5a5a5a";
  rCtx.fillRect(0, 0, s, s);
  return finalizeBotanicalMaps(maps);
}

// ---------------------------------------------------------------------------
// Camera-Aligned Volumetric GLSL Shaders (Zero Crossed Planes From Any Angle)
// ---------------------------------------------------------------------------

function makeFlameMaterial(tr, palette) {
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
        uOuter: { value: new THREE.Color(isRuby ? 0xff3814 : 0xff7814) },
        uMid: { value: new THREE.Color(isRuby ? 0xff8a24 : 0xffc23c) },
        uCore: { value: new THREE.Color(0xfff6d2) },
        uBaseBlue: { value: new THREE.Color(isRuby ? 0xa0184a : 0x3b6dff) },
        uGain: { value: isRuby ? 1.55 : 1.78 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vScreenTilt;
        uniform float uTime;
        uniform float uSeed;
        uniform vec2 uWindTilt;
        void main() {
          vUv = uv;
          float h = clamp(uv.y, 0.0, 1.0);
          vec3 baseV = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 upAxisV = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float topDown = 1.0 - clamp(length(upAxisV.xy), 0.0, 1.0);
          vec3 billUpV = normalize(mix(upAxisV, vec3(0.0, 1.0, 0.0), 0.36 + 0.50 * topDown));
          vec3 billRightV = vec3(1.0, 0.0, 0.0);
          vec3 windV = (modelViewMatrix * vec4(uWindTilt.x, 0.0, uWindTilt.y, 0.0)).xyz;
          vScreenTilt = clamp(windV.x, -1.0, 1.0);
          float sway = sin(uTime * 6.8 + h * 4.2 + uSeed) * 0.010
                     + sin(uTime * 11.7 + h * 7.5 + uSeed * 2.1) * 0.0045;
          vec3 posV = baseV
            + billRightV * (position.x + sway * h * h)
            + billUpV * position.y
            + windV * (pow(h, 1.38) * 0.14);
          gl_Position = projectionMatrix * vec4(posV, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vScreenTilt;
        uniform float uTime;
        uniform float uSeed;
        uniform vec2 uWindTilt;
        uniform vec3 uOuter;
        uniform vec3 uMid;
        uniform vec3 uCore;
        uniform vec3 uBaseBlue;
        uniform float uGain;

        void main() {
          vec2 p = vec2((vUv.x - 0.5) * 2.0 * 1.68, vUv.y);
          float windMag = length(uWindTilt);
          float lickRate = 1.0 + clamp(windMag, 0.0, 1.0) * 1.55;
          float shimmer = sin(uTime * 18.0 + p.y * 19.0 + uSeed) * 0.016 * smoothstep(0.45, 0.95, p.y);
          float lick = sin(uTime * 9.2 * lickRate + p.y * 8.2 + uSeed) * (0.055 + windMag * 0.035)
                     + sin(uTime * 15.1 * lickRate - p.y * 12.0 + uSeed * 1.9) * (0.03 + windMag * 0.025);
          p.x += (lick + shimmer) * p.y * (1.0 - p.y * 0.20);
          float bendPow = pow(clamp(vUv.y, 0.0, 1.0), 1.38);
          float sCurve = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265) * 0.12 * vScreenTilt;
          p.x -= vScreenTilt * bendPow * 0.92 - sCurve;
          p.y /= (1.0 + clamp(windMag, 0.0, 1.0) * 0.16);

          float width = sin(clamp(p.y, 0.0, 0.86) * (3.14159265 / 0.86)) * mix(1.04, 0.30, p.y);
          width = max(width, 0.001);
          float nx = abs(p.x) / width;

          float body = smoothstep(1.0, 0.10, nx) * smoothstep(0.0, 0.08, p.y) * smoothstep(0.88, 0.50, p.y);
          float coreD = length(vec2(p.x * 2.45, (p.y - 0.24) * 2.05));
          float core = smoothstep(0.56, 0.04, coreD);
          float blueBand = smoothstep(0.22, 0.04, p.y) * smoothstep(0.82, 0.10, nx);
          float wickEmber = smoothstep(0.10, 0.01, p.y) * smoothstep(0.62, 0.08, abs(p.x));

          // Tiny rising floating spark embers above the flame tip
          float sparks = 0.0;
          for (int i = 0; i < 3; i++) {
            float fi = float(i);
            float phase = fract(uTime * (0.42 + fi * 0.13) + fi * 0.37 + uSeed * 0.2);
            float sy = 0.42 + phase * 0.54;
            float sx = sin(phase * 9.0 + fi * 2.7 + uTime * 2.2) * (0.14 + windMag * 0.12)
                     - vScreenTilt * phase * 0.55;
            float sd = length(vec2((p.x - sx) * 1.4, (p.y - sy) * 0.9));
            float life = smoothstep(0.0, 0.18, phase) * smoothstep(1.0, 0.35, phase);
            sparks += smoothstep(0.046, 0.006, sd) * life;
          }

          vec3 col = mix(uOuter, uMid, smoothstep(0.86, 0.22, nx));
          col = mix(col, uCore, core * 0.96);
          col = mix(col, uBaseBlue, blueBand * 0.56);
          col = mix(col, vec3(1.0, 0.36, 0.06), wickEmber * 0.65);
          col += vec3(1.0, 0.72, 0.28) * sparks * 1.25;

          float halo = smoothstep(1.25, 0.22, length(vec2(p.x * 1.25, (p.y - 0.32) * 1.38)));
          float flicker = 0.92 + 0.08 * sin(uTime * 13.0 + uSeed) + 0.04 * sin(uTime * 23.4)
                        + windMag * 0.16 * sin(uTime * 27.0 + uSeed);
          float alpha = clamp(body * 0.96 + halo * 0.22 + sparks * 0.85, 0.0, 1.0) * flicker;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * uGain * alpha, alpha);
        }
      `,
    })
  );
}

function makeSteamMaterial(tr, seed, strength = 0.24) {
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
        uStrength: { value: strength },
        uColor: { value: new THREE.Color(0xf6efe4) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vScreenTilt;
        uniform float uTime;
        uniform float uSeed;
        uniform vec2 uWindTilt;
        void main() {
          vUv = uv;
          float h = clamp(uv.y, 0.0, 1.0);
          vec3 baseV = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 upAxisV = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float topDown = 1.0 - clamp(length(upAxisV.xy), 0.0, 1.0);
          vec3 billUpV = normalize(mix(upAxisV, vec3(0.0, 1.0, 0.0), 0.34 + 0.52 * topDown));
          vec3 billRightV = vec3(1.0, 0.0, 0.0);
          vec3 windV = (modelViewMatrix * vec4(uWindTilt.x, 0.0, uWindTilt.y, 0.0)).xyz;
          vScreenTilt = clamp(windV.x, -1.0, 1.0);
          float sway = sin(uTime * 1.45 + h * 4.5 + uSeed) * 0.024 * h;
          vec3 posV = baseV
            + billRightV * (position.x + sway)
            + billUpV * position.y
            + windV * (pow(h, 1.25) * 0.20);
          gl_Position = projectionMatrix * vec4(posV, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vScreenTilt;
        uniform float uTime;
        uniform float uSeed;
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
          float drift = vScreenTilt * pow(clamp(h, 0.0, 1.0), 1.2) * 0.45;
          float sx = (vUv.x - 0.5) * 1.85 - drift;
          float w = mix(0.28, 0.92, pow(h, 0.72));
          float side = abs(sx) * 2.0;
          float edgeMask = smoothstep(w, w * 0.14, side);
          float vertMask = smoothstep(0.0, 0.18, h) * smoothstep(1.0, 0.22, h);

          float flow = uTime * 0.44;
          float curl = sin(h * 5.5 - flow * 1.6 + uSeed) * 0.26;
          float n1 = sFbm(vec2(sx * 3.1 + curl, h * 3.0 - flow + uSeed));
          float n2 = sFbm(vec2(sx * 5.4 - curl * 0.7 - uSeed, h * 4.8 - flow * 1.45));
          float wisp = smoothstep(0.28, 0.76, n1 * 0.64 + n2 * 0.36);

          float alpha = edgeMask * vertMask * wisp * uStrength;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })
  );
}

function makeFlameBloomSprite(tr, colorHex = 0xffa848, scale = 0.52, yPos = 0.46) {
  const tex = getCachedPack(`bloom_${colorHex}`, () => {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    const col = new THREE.Color(colorHex);
    const r = Math.round(col.r * 255);
    const gr = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    g.addColorStop(0.0, "rgba(255, 240, 200, 0.72)");
    g.addColorStop(0.22, `rgba(${r}, ${gr}, ${b}, 0.36)`);
    g.addColorStop(0.55, `rgba(${r}, ${Math.round(gr * 0.55)}, ${Math.round(b * 0.25)}, 0.11)`);
    g.addColorStop(1.0, `rgba(${r}, 0, 0, 0.0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return buildCanvasTex(c, {
      srgb: true,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      anisotropy: 1,
    });
  });
  const mat = tr.mat(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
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
  const h = height * 1.18;
  const geo = tr.geo(new THREE.PlaneGeometry(width * 1.95, h, 4, 14));
  geo.translate(0, h * 0.5, 0);
  const mat = makeFlameMaterial(tr, palette);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.isFX = true;
  holder.add(mesh);
  return { holder, flameMats: [mat] };
}

function makeSteamPlume(tr, yBase, height, width, seed, strength) {
  const holder = new THREE.Group();
  holder.position.y = yBase;
  holder.userData.isFX = true;
  const geo = tr.geo(new THREE.PlaneGeometry(width * 1.95, height, 4, 16));
  geo.translate(0, height * 0.5, 0);
  const mat = makeSteamMaterial(tr, seed, strength * 1.18);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.isFX = true;
  holder.add(mesh);
  return { holder, steamMats: [mat] };
}

// ---------------------------------------------------------------------------
// Shared Small Detail Builders (Teaspoon, Pebbles)
// ---------------------------------------------------------------------------

function buildTeaspoonMesh(tr, mat, scale = 1.0) {
  const spoonGrp = new THREE.Group();
  const bowlGeo = tr.geo(new THREE.SphereGeometry(0.022 * scale, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45));
  bowlGeo.scale(0.75, 0.38, 1.25);
  const bowl = setShadowFlags(new THREE.Mesh(bowlGeo, mat));
  bowl.position.set(0, 0.008 * scale, -0.056 * scale);
  spoonGrp.add(bowl);

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.006 * scale, -0.032 * scale),
    new THREE.Vector3(0, 0.011 * scale, 0.018 * scale),
    new THREE.Vector3(0, 0.009 * scale, 0.072 * scale),
  ]);
  spoonGrp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(handleCurve, 12, 0.0038 * scale, 6, false)), mat)));

  const tipGeo = tr.geo(new THREE.SphereGeometry(0.007 * scale, 8, 6));
  tipGeo.scale(1.1, 0.45, 1.4);
  const tip = setShadowFlags(new THREE.Mesh(tipGeo, mat));
  tip.position.set(0, 0.009 * scale, 0.074 * scale);
  spoonGrp.add(tip);
  return spoonGrp;
}

// ---------------------------------------------------------------------------
// Photorealistic Individual Desk Prop Builders
// ---------------------------------------------------------------------------

function buildCandleProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_candle";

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
      sp.setY(i, y + Math.sin(ang * 18) * 0.0045 * clamp((r - 0.175) / 0.065, 0, 1));
    }
  }
  saucerGeo.computeVertexNormals();
  grp.add(setShadowFlags(new THREE.Mesh(saucerGeo, mats.brass)));

  const loopGeo = tr.geo(new THREE.TorusGeometry(0.066, 0.011, 14, 30, Math.PI * 1.62));
  loopGeo.rotateZ(Math.PI * 0.42);
  loopGeo.translate(-0.278, 0.072, 0);
  grp.add(setShadowFlags(new THREE.Mesh(loopGeo, mats.brass)));

  const loopTabGeo = tr.geo(new THREE.BoxGeometry(0.048, 0.018, 0.026));
  loopTabGeo.translate(-0.228, 0.052, 0);
  grp.add(setShadowFlags(new THREE.Mesh(loopTabGeo, mats.brass)));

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

  // Sculpted melted-wax cylinder with recessed top pool & organic drip rim
  const waxH = 0.34;
  const waxGeo = tr.geo(new THREE.CylinderGeometry(0.072, 0.076, waxH, 32, 14));
  const wp = waxGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i);
    const y = wp.getY(i);
    const z = wp.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    if (y > waxH * 0.44) {
      const crater = r < 0.058 ? -0.028 * (1 - (r / 0.058) ** 2) : Math.sin(ang * 5 + 0.4) * 0.010;
      wp.setY(i, y + crater);
    } else if (r > 0.05) {
      const bulge = Math.sin(ang * 7 + y * 22) * 0.0024;
      wp.setX(i, x + Math.cos(ang) * bulge);
      wp.setZ(i, z + Math.sin(ang) * bulge);
    }
  }
  waxGeo.computeVertexNormals();

  const waxMat = tr.mat(mats.beeswax.clone());
  waxMat.emissive = new THREE.Color(0x522808);
  waxMat.emissiveIntensity = 0.30;
  const waxMesh = setShadowFlags(new THREE.Mesh(waxGeo, waxMat));
  waxMesh.position.y = 0.032 + waxH * 0.5;
  grp.add(waxMesh);

  // Glossy liquid melted-wax pool inside the top crater
  const waxPoolMat = tr.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8b458,
      emissive: 0x8a4208,
      emissiveIntensity: 0.48,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    })
  );
  const poolGeo = tr.geo(new THREE.CircleGeometry(0.054, 24));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMesh = new THREE.Mesh(poolGeo, waxPoolMat);
  poolMesh.position.y = 0.354;
  poolMesh.receiveShadow = true;
  grp.add(poolMesh);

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
    const run = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(d.w * 0.65, d.w * 0.85, d.len, 10)), mats.beeswax));
    run.position.set(sx, 0.365 - d.len * 0.5, sz);
    grp.add(run);

    const beadGeo = tr.geo(new THREE.SphereGeometry(d.w * 1.18, 10, 8));
    beadGeo.scale(1.0, 1.35, 1.0);
    const bead = setShadowFlags(new THREE.Mesh(beadGeo, mats.beeswax));
    bead.position.set(sx * 1.02, 0.365 - d.len, sz * 1.02);
    grp.add(bead);
  }
  const puddle = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.036, 0.042, 0.011, 14)), mats.beeswax));
  puddle.position.set(0.095, 0.024, 0.068);
  grp.add(puddle);

  // Curved braided wick + glowing orange ember tip
  const wickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.345, 0),
    new THREE.Vector3(0.003, 0.376, -0.002),
    new THREE.Vector3(0.010, 0.402, 0.002),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(wickCurve, 10, 0.0042, 6, false)), mats.wick), false, false));

  const emberMat = tr.mat(
    new THREE.MeshStandardMaterial({
      color: 0xff7018,
      emissive: 0xff5a0a,
      emissiveIntensity: 2.2,
      roughness: 0.4,
    })
  );
  const wickEmber = new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.0062, 8, 6)), emberMat);
  wickEmber.position.set(0.010, 0.402, 0.002);
  grp.add(wickEmber);

  const { holder: flameHolder, flameMats } = makeCrossedFlame(tr, "amber", 0.105, 0.185, 0.392);
  grp.add(flameHolder);
  const bloom = makeFlameBloomSprite(tr, 0xffa43c, 0.58, 0.48);
  grp.add(bloom.sprite);

  const light = new THREE.PointLight(0xffa448, 1.55, 6.2, 1.65);
  light.position.set(0, 0.49, 0);
  light.castShadow = false;
  grp.add(light);

  grp.add(makeContactAODisc(tr, aoTex, 0.295, 0.295, 0.86, -0.015, 0));
  getPropGroundingHelper(grp);
  return {
    grp,
    light,
    flameMats,
    flameGroup: flameHolder,
    bloom,
    waxMat,
    waxPoolMat,
    wickEmber,
    baseLightPos: light.position.clone(),
  };
}

function buildCoffeeProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_coffee";

  const coasterPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.252, 0.0),
    new THREE.Vector2(0.26, 0.007),
    new THREE.Vector2(0.26, 0.038),
    new THREE.Vector2(0.252, 0.045),
    new THREE.Vector2(0.0, 0.045),
  ];
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(coasterPts, 44)), mats.cork)));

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

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.178, 0.318, 0),
    new THREE.Vector3(0.268, 0.324, 0),
    new THREE.Vector3(0.304, 0.236, 0),
    new THREE.Vector3(0.272, 0.142, 0),
    new THREE.Vector3(0.176, 0.126, 0),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(handleCurve, 28, 0.022, 12, false)), mats.stoneware)));

  // Resting brass teaspoon on the cork coaster edge
  const spoon = buildTeaspoonMesh(tr, mats.polishedGold, 1.0);
  spoon.position.set(-0.08, 0.045, 0.195);
  spoon.rotation.y = 1.15;
  grp.add(spoon);

  const liqGeo = tr.geo(new THREE.CircleGeometry(0.166, 40));
  liqGeo.rotateX(-Math.PI / 2);
  const liq = setShadowFlags(new THREE.Mesh(liqGeo, mats.coffeeLiquid), false, true);
  liq.position.y = 0.342;
  grp.add(liq);

  const { holder: steamHolder, steamMats } = makeSteamPlume(tr, 0.35, 0.56, 0.32, 1.3, 0.26);
  grp.add(steamHolder);

  grp.add(makeContactAODisc(tr, aoTex, 0.31, 0.30, 0.88, 0.015, 0));
  getPropGroundingHelper(grp);
  return { grp, steamMats, steamGroup: steamHolder, liquidMesh: liq };
}

function buildTeaProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_tea";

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

  const saucerRimGeo = tr.geo(new THREE.TorusGeometry(0.211, 0.0042, 8, 48));
  saucerRimGeo.rotateX(Math.PI / 2);
  const saucerRim = setShadowFlags(new THREE.Mesh(saucerRimGeo, mats.polishedGold));
  saucerRim.position.y = 0.050;
  grp.add(saucerRim);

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

  const cupRimGeo = tr.geo(new THREE.TorusGeometry(0.142, 0.0046, 8, 44));
  cupRimGeo.rotateX(Math.PI / 2);
  const cupRim = setShadowFlags(new THREE.Mesh(cupRimGeo, mats.polishedGold));
  cupRim.position.y = 0.218;
  grp.add(cupRim);

  const hCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.138, 0.186, 0),
    new THREE.Vector3(0.205, 0.194, 0),
    new THREE.Vector3(0.218, 0.142, 0),
    new THREE.Vector3(0.180, 0.094, 0),
    new THREE.Vector3(0.114, 0.088, 0),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(hCurve, 24, 0.0115, 10, false)), mats.porcelain)));

  // Delicate brass teaspoon resting cleanly on top of the curved porcelain saucer rim
  const spoon = buildTeaspoonMesh(tr, mats.polishedGold, 0.92);
  spoon.position.set(-0.015, 0.052, 0.168);
  spoon.rotation.set(0.0, 1.42, -0.18);
  grp.add(spoon);

  const teaGeo = tr.geo(new THREE.CircleGeometry(0.133, 36));
  teaGeo.rotateX(-Math.PI / 2);
  const teaMesh = setShadowFlags(new THREE.Mesh(teaGeo, mats.teaLiquid), false, true);
  teaMesh.position.y = 0.192;
  grp.add(teaMesh);

  const { holder: steamHolder, steamMats } = makeSteamPlume(tr, 0.20, 0.44, 0.25, 5.1, 0.18);
  grp.add(steamHolder);

  grp.add(makeContactAODisc(tr, aoTex, 0.255, 0.25, 0.80, 0.01, 0));
  getPropGroundingHelper(grp);
  return { grp, steamMats, steamGroup: steamHolder, liquidMesh: teaMesh };
}

function buildLampadaProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_lampada";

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

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3 + 0.35;
    const lug = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TorusGeometry(0.028, 0.0052, 8, 18)), mats.polishedGold));
    lug.position.set(Math.cos(ang) * 0.146, 0.258, Math.sin(ang) * 0.146);
    lug.rotation.y = -ang + Math.PI / 2;
    grp.add(lug);
  }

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
  rubyGlass.renderOrder = 4;
  grp.add(rubyGlass);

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

  const oilGeo = tr.geo(new THREE.CircleGeometry(0.102, 24));
  oilGeo.rotateX(-Math.PI / 2);
  const oil = new THREE.Mesh(oilGeo, mats.lampadaOil);
  oil.position.y = 0.390;
  oil.castShadow = false;
  oil.receiveShadow = false;
  grp.add(oil);

  const { holder: flameHolder, flameMats } = makeCrossedFlame(tr, "ruby", 0.088, 0.145, 0.405);
  grp.add(flameHolder);
  const bloom = makeFlameBloomSprite(tr, 0xff5428, 0.48, 0.47);
  grp.add(bloom.sprite);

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

  // Dark green baize felt pad underside
  const feltGeo = tr.geo(new THREE.CylinderGeometry(0.222, 0.224, 0.007, 40));
  const felt = setShadowFlags(new THREE.Mesh(feltGeo, mats.felt), false, true);
  felt.position.y = 0.0035;
  grp.add(felt);

  // Weighted fluted stepped brass banker's base
  const bPts = [
    new THREE.Vector2(0.0, 0.005),
    new THREE.Vector2(0.228, 0.005),
    new THREE.Vector2(0.234, 0.026),
    new THREE.Vector2(0.205, 0.050),
    new THREE.Vector2(0.168, 0.070),
    new THREE.Vector2(0.152, 0.100),
    new THREE.Vector2(0.098, 0.120),
    new THREE.Vector2(0.056, 0.134),
    new THREE.Vector2(0.0, 0.134),
  ];
  const baseGeo = tr.geo(new THREE.LatheGeometry(bPts, 48));
  const bp = baseGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.10 && y > 0.03 && y < 0.115) {
      const ang = Math.atan2(z, x);
      const flute = Math.sin(ang * 24) * 0.0032;
      bp.setX(i, x + Math.cos(ang) * flute);
      bp.setZ(i, z + Math.sin(ang) * flute);
    }
  }
  baseGeo.computeVertexNormals();
  grp.add(setShadowFlags(new THREE.Mesh(baseGeo, mats.brass)));

  const knop = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.046, 0.054, 0.055, 24)), mats.brass));
  knop.position.y = 0.154;
  grp.add(knop);

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.165, 0.0),
    new THREE.Vector3(-0.02, 0.50, -0.02),
    new THREE.Vector3(0.04, 0.88, 0.03),
    new THREE.Vector3(0.20, 1.07, 0.14),
    new THREE.Vector3(0.39, 1.04, 0.25),
    new THREE.Vector3(0.46, 0.94, 0.29),
  ]);
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(armCurve, 36, 0.021, 14, false)), mats.brass)));

  const shadeGrp = new THREE.Group();
  shadeGrp.position.set(0.46, 0.92, 0.29);
  shadeGrp.rotation.y = Math.atan2(0.29, 0.46) + Math.PI * 0.5;
  shadeGrp.rotation.x = 0.34;

  const joint = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.038, 0.038, 0.088, 20)), mats.brass));
  joint.position.y = 0.042;
  shadeGrp.add(joint);

  const yoke = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TorusGeometry(0.156, 0.011, 10, 28, Math.PI)), mats.brass));
  yoke.rotation.y = Math.PI / 2;
  yoke.position.y = -0.02;
  shadeGrp.add(yoke);

  const shadeLen = 0.52;
  const shadeR = 0.148;
  const outerGeo = tr.geo(new THREE.CylinderGeometry(shadeR, shadeR, shadeLen, 32, 1, true, 0, Math.PI));
  outerGeo.rotateZ(Math.PI / 2);
  const outerGlass = setShadowFlags(new THREE.Mesh(outerGeo, mats.emeraldOuter), true, true);
  outerGlass.renderOrder = 4;
  shadeGrp.add(outerGlass);

  const innerGeo = tr.geo(new THREE.CylinderGeometry(shadeR - 0.008, shadeR - 0.008, shadeLen - 0.006, 32, 1, true, 0, Math.PI));
  innerGeo.rotateZ(Math.PI / 2);
  const innerMesh = new THREE.Mesh(innerGeo, mats.emeraldInner);
  innerMesh.castShadow = false;
  innerMesh.receiveShadow = false;
  shadeGrp.add(innerMesh);

  const capShape = new THREE.Shape();
  capShape.absarc(0, 0, shadeR + 0.010, 0, Math.PI, false);
  capShape.lineTo(-(shadeR + 0.010), 0);
  const capGeo = tr.geo(new THREE.ShapeGeometry(capShape, 24));
  for (const sx of [-1, 1]) {
    const cap = setShadowFlags(new THREE.Mesh(capGeo, mats.brass));
    cap.position.x = sx * (shadeLen * 0.5);
    cap.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    shadeGrp.add(cap);

    const screw = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.017, 0.017, 0.024, 12)), mats.polishedGold));
    screw.rotation.z = Math.PI / 2;
    screw.position.set(sx * (shadeLen * 0.5 + 0.012), 0.018, 0);
    shadeGrp.add(screw);
  }
  const railGeo = tr.geo(new THREE.CylinderGeometry(0.007, 0.007, shadeLen + 0.012, 8));
  railGeo.rotateZ(Math.PI / 2);
  for (const sz of [-1, 1]) {
    const rail = setShadowFlags(new THREE.Mesh(railGeo, mats.brass));
    // Clear of outerGlass (r = 0.148) so guard rails never Z-fight or intersect emerald shade
    rail.position.set(0, 0.002, sz * 0.158);
    shadeGrp.add(rail);
  }

  // Translucent frosted glass bulb + glowing inner tungsten filament coil
  const bulb = new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.056, 16, 12)), mats.lampBulb);
  bulb.position.set(0, 0.045, 0);
  bulb.castShadow = false;
  bulb.receiveShadow = false;
  shadeGrp.add(bulb);

  const filamentMat = tr.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffb848,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const filGeo = tr.geo(new THREE.TorusGeometry(0.019, 0.0032, 6, 18, Math.PI * 1.4));
  const filament = new THREE.Mesh(filGeo, filamentMat);
  filament.position.set(0, 0.046, 0);
  shadeGrp.add(filament);

  grp.add(shadeGrp);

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
      lampFilament: filamentMat,
    },
  };
}

function buildSpectaclesProp(tr, mats, aoTex) {
  const grp = new THREE.Group();
  grp.name = "prop_spectacles";

  const rig = new THREE.Group();
  const lensR = 0.104;
  const sepX = 0.132;
  const frameThickness = 0.011;

  for (const sx of [-1, 1]) {
    const rimGeo = tr.geo(new THREE.TorusGeometry(lensR, frameThickness, 14, 36));
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.scale(1.06, 1.0, 0.92);
    rimGeo.translate(sx * sepX, frameThickness, 0);
    rig.add(setShadowFlags(new THREE.Mesh(rimGeo, mats.tortoise)));

    const wireGeo = tr.geo(new THREE.TorusGeometry(lensR - 0.008, 0.0038, 8, 36));
    wireGeo.rotateX(Math.PI / 2);
    wireGeo.scale(1.06, 1.0, 0.92);
    wireGeo.translate(sx * sepX, frameThickness, 0);
    rig.add(setShadowFlags(new THREE.Mesh(wireGeo, mats.brass)));

    // Refractive studio crystal glass lens
    const lensGeo = tr.geo(new THREE.CircleGeometry(lensR - 0.007, 32));
    lensGeo.rotateX(-Math.PI / 2);
    lensGeo.scale(1.06, 1.0, 0.92);
    lensGeo.translate(sx * sepX, frameThickness, 0);
    const lens = new THREE.Mesh(lensGeo, mats.spectacleLens);
    lens.castShadow = false;
    lens.receiveShadow = false;
    lens.renderOrder = 4;
    rig.add(lens);

    // Delicate brass nose pad arm + pad
    const padGeo = tr.geo(new THREE.SphereGeometry(0.012, 8, 6));
    padGeo.scale(0.65, 0.35, 1.25);
    const pad = setShadowFlags(new THREE.Mesh(padGeo, mats.porcelain));
    pad.position.set(sx * 0.025, frameThickness - 0.003, -0.008);
    rig.add(pad);

    const lugGeo = tr.geo(new THREE.BoxGeometry(0.022, 0.014, 0.020));
    lugGeo.translate(sx * (sepX + lensR * 1.08), frameThickness + 0.002, -0.016);
    rig.add(setShadowFlags(new THREE.Mesh(lugGeo, mats.brass)));
  }

  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.026, frameThickness + 0.002, -0.020),
    new THREE.Vector3(0.0, frameThickness + 0.018, -0.036),
    new THREE.Vector3(0.026, frameThickness + 0.002, -0.020),
  ]);
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TubeGeometry(bridgeCurve, 14, 0.0055, 8, false)), mats.brass)));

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

  const gPts = [];
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * 0.70;
    const ay = Math.abs(y) / 0.35;
    let r = 0.016;
    if (ay < 0.08) {
      r = 0.016 + (ay / 0.08) * 0.014;
    } else {
      const t = (ay - 0.08) / 0.92;
      r = 0.030 + Math.sin(t * Math.PI * 0.88) * 0.106;
    }
    gPts.push(new THREE.Vector2(r, y));
  }
  const glassMesh = new THREE.Mesh(tr.geo(new THREE.LatheGeometry(gPts, 40)), mats.clearGlass);
  glassMesh.castShadow = false;
  glassMesh.receiveShadow = false;
  glassMesh.renderOrder = 4;
  flipPivot.add(glassMesh);

  const waistRingGeo = tr.geo(new THREE.TorusGeometry(0.024, 0.0045, 8, 24));
  waistRingGeo.rotateX(Math.PI / 2);
  flipPivot.add(setShadowFlags(new THREE.Mesh(waistRingGeo, mats.brass)));

  const topSandGeo = tr.geo(new THREE.ConeGeometry(0.114, 0.24, 24));
  topSandGeo.rotateX(Math.PI);
  topSandGeo.translate(0, 0.12, 0);
  const sandTop = setShadowFlags(new THREE.Mesh(topSandGeo, mats.sand), true, true);
  sandTop.position.y = 0.014;
  flipPivot.add(sandTop);

  const botSandGeo = tr.geo(new THREE.ConeGeometry(0.116, 0.23, 24));
  botSandGeo.translate(0, 0.115, 0);
  const sandBot = setShadowFlags(new THREE.Mesh(botSandGeo, mats.sand), true, true);
  sandBot.position.y = -0.348;
  flipPivot.add(sandBot);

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

  const rig = new THREE.Group();
  rig.rotation.y = -0.32;

  const casePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.165, 0.0),
    new THREE.Vector2(0.194, 0.012),
    new THREE.Vector2(0.198, 0.044),
    new THREE.Vector2(0.190, 0.056),
    new THREE.Vector2(0.168, 0.056),
    new THREE.Vector2(0.166, 0.036),
    new THREE.Vector2(0.0, 0.036),
  ];
  rig.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(casePts, 48)), mats.brass)));

  const bezelGeo = tr.geo(new THREE.TorusGeometry(0.184, 0.0085, 10, 48));
  bezelGeo.rotateX(Math.PI / 2);
  const bezel = setShadowFlags(new THREE.Mesh(bezelGeo, mats.polishedGold));
  bezel.position.y = 0.053;
  rig.add(bezel);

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

  const hingeY = 0.048;
  const hingeZ = -0.194;
  const hingeBarrel = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.011, 0.011, 0.072, 12)), mats.polishedGold));
  hingeBarrel.rotation.z = Math.PI / 2;
  hingeBarrel.position.set(0, hingeY, hingeZ);
  rig.add(hingeBarrel);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, hingeY, hingeZ);
  lidPivot.rotation.x = -((108 * Math.PI) / 180);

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

  // Widened vertical Y stack (>= 0.0035 step each) to eliminate grazing-angle Z-fighting
  const dialGeo = tr.geo(new THREE.CircleGeometry(0.167, 48));
  dialGeo.rotateX(-Math.PI / 2);
  const dial = setShadowFlags(new THREE.Mesh(dialGeo, mats.watchDial), false, true);
  dial.position.y = 0.040;
  rig.add(dial);

  const hourGroup = new THREE.Group();
  hourGroup.position.y = 0.044;
  const hShaft = tr.geo(new THREE.BoxGeometry(0.012, 0.0022, 0.088));
  hShaft.translate(0, 0, -0.036);
  hourGroup.add(setShadowFlags(new THREE.Mesh(hShaft, mats.bluedSteel), false, false));
  const hSpade = tr.geo(new THREE.CircleGeometry(0.012, 10));
  hSpade.rotateX(-Math.PI / 2);
  hSpade.translate(0, 0.0014, -0.068);
  hourGroup.add(new THREE.Mesh(hSpade, mats.bluedSteel));
  rig.add(hourGroup);

  const minGroup = new THREE.Group();
  minGroup.position.y = 0.048;
  const mShaft = tr.geo(new THREE.BoxGeometry(0.0085, 0.0020, 0.132));
  mShaft.translate(0, 0, -0.058);
  minGroup.add(setShadowFlags(new THREE.Mesh(mShaft, mats.bluedSteel), false, false));
  rig.add(minGroup);

  const secGroup = new THREE.Group();
  secGroup.position.y = 0.052;
  const sShaft = tr.geo(new THREE.BoxGeometry(0.0038, 0.0016, 0.168));
  sShaft.translate(0, 0, -0.062);
  secGroup.add(new THREE.Mesh(sShaft, mats.crimsonHand));
  const sCounter = tr.geo(new THREE.CircleGeometry(0.008, 12));
  sCounter.rotateX(-Math.PI / 2);
  sCounter.translate(0, 0.0035, 0.022);
  secGroup.add(new THREE.Mesh(sCounter, mats.crimsonHand));
  rig.add(secGroup);

  const pinCap = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.011, 0.013, 0.018, 14)), mats.polishedGold), false, false);
  pinCap.position.y = 0.049;
  rig.add(pinCap);

  const glassDomeGeo = tr.geo(new THREE.SphereGeometry(0.285, 32, 12, 0, Math.PI * 2, 0, 0.64));
  glassDomeGeo.scale(1.0, 0.18, 1.0);
  const glassDome = new THREE.Mesh(glassDomeGeo, mats.watchCrystal);
  glassDome.position.y = 0.021;
  glassDome.castShadow = false;
  glassDome.receiveShadow = false;
  glassDome.renderOrder = 4;
  rig.add(glassDome);

  grp.add(rig);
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

  const inkGeo = tr.geo(new THREE.CylinderGeometry(0.106, 0.112, 0.115, 48));
  const ink = setShadowFlags(new THREE.Mesh(inkGeo, mats.indigoInk));
  ink.position.y = 0.076;
  grp.add(ink);

  const bPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.126, 0.0),
    new THREE.Vector2(0.138, 0.009),
    new THREE.Vector2(0.142, 0.022),
    new THREE.Vector2(0.142, 0.136),
    new THREE.Vector2(0.134, 0.156),
    new THREE.Vector2(0.102, 0.194),
    new THREE.Vector2(0.064, 0.210),
    new THREE.Vector2(0.056, 0.220),
    new THREE.Vector2(0.054, 0.252),
    new THREE.Vector2(0.036, 0.252),
    new THREE.Vector2(0.038, 0.205),
    new THREE.Vector2(0.116, 0.140),
    new THREE.Vector2(0.116, 0.018),
    new THREE.Vector2(0.0, 0.018),
  ];
  const bottle = new THREE.Mesh(tr.geo(new THREE.LatheGeometry(bPts, 48)), mats.clearGlass);
  bottle.castShadow = false;
  bottle.receiveShadow = true;
  bottle.renderOrder = 4;
  grp.add(bottle);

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
  grp.add(setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(neckPts, 48)), mats.brass)));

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
  const cap = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.LatheGeometry(capPts, 48)), mats.brass));
  cap.position.set(capX, 0, capZ);
  grp.add(cap);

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

  const segU = 14;
  const vaneGeo = tr.geo(new THREE.PlaneGeometry(1, 0.155, segU, 2));
  const vp = vaneGeo.attributes.position;
  const p = new THREE.Vector3();
  const tang = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < vp.count; i++) {
    const u = vp.getX(i) + 0.5;
    const v = vp.getY(i);
    const ct = 0.28 + u * 0.72;
    quillCurve.getPointAt(ct, p);
    quillCurve.getTangentAt(ct, tang);
    side.crossVectors(tang, upVec).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    const curl = Math.abs(v) * 0.16;
    vp.setXYZ(i, p.x + side.x * v, p.y + side.y * v - curl, p.z + side.z * v);
  }
  vaneGeo.computeVertexNormals();
  quillPivot.add(setShadowFlags(new THREE.Mesh(vaneGeo, mats.feather), true, false));
  grp.add(quillPivot);

  grp.add(makeContactAODisc(tr, aoTex, 0.195, 0.195, 0.85, 0, 0));
  grp.add(makeContactAODisc(tr, aoTex, 0.088, 0.088, 0.75, capX, capZ));
  getPropGroundingHelper(grp);
  return { grp, quillPivot };
}

// Exported studio builders for Leather Notebook & Ornate Mantel Clock (ready for scene placement)
export function buildNotebookProp3D(opts = {}) {
  const tr = opts.tr || createTracker();
  const pbr = getCachedPBRTextures();
  const aoTex = opts.aoTex || pbr.contactAO;
  const leatherMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.leather.map,
      bumpMap: pbr.leather.bumpMap,
      bumpScale: 0.006,
      roughnessMap: pbr.leather.roughnessMap,
      roughness: 0.58,
      metalness: 0.04,
    })
  );
  const paperMat = tr.mat(new THREE.MeshStandardMaterial({ color: 0xf0e6cf, roughness: 0.86 }));
  const brassMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.brass.map,
      roughnessMap: pbr.brass.roughnessMap,
      bumpMap: pbr.brass.bumpMap,
      bumpScale: 0.003,
      metalness: 0.88,
      roughness: 0.28,
    })
  );
  const bandMat = tr.mat(new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.78 }));

  const grp = new THREE.Group();
  grp.name = "prop_notebook";

  const w = 0.34;
  const d = 0.46;
  const h = 0.048;

  // Lower cover, cream page block, upper cover with gold embossed corner trim
  const botCover = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(w, 0.008, d)), leatherMat));
  botCover.position.y = 0.004;
  grp.add(botCover);

  const pages = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(w - 0.020, h - 0.016, d - 0.022)), paperMat));
  pages.position.set(0.006, h * 0.5, 0);
  grp.add(pages);

  const topCover = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(w, 0.009, d)), leatherMat));
  topCover.position.y = h - 0.0045;
  grp.add(topCover);

  const spine = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(h * 0.52, h * 0.52, d, 14, 1, false, Math.PI * 0.5, Math.PI)), leatherMat));
  spine.rotation.x = Math.PI / 2;
  spine.position.set(-w * 0.5, h * 0.5, 0);
  grp.add(spine);

  // Gold-embossed border frame on top cover
  const borderGeo = tr.geo(new THREE.BoxGeometry(w - 0.045, 0.002, 0.004));
  for (const sz of [-1, 1]) {
    const b = setShadowFlags(new THREE.Mesh(borderGeo, brassMat), false, false);
    b.position.set(0, h + 0.0005, sz * (d * 0.5 - 0.028));
    grp.add(b);
  }

  // Elastic closure band + tucked brass fountain pen
  const band = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(0.016, h + 0.005, d + 0.006)), bandMat));
  band.position.set(w * 0.34, h * 0.5, 0);
  grp.add(band);

  const penBody = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.011, 0.010, 0.34, 14)), brassMat));
  penBody.rotation.x = Math.PI / 2;
  penBody.position.set(w * 0.34, h + 0.011, 0.02);
  grp.add(penBody);

  const penTip = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.ConeGeometry(0.010, 0.036, 12)), brassMat));
  penTip.rotation.x = Math.PI / 2;
  penTip.position.set(w * 0.34, h + 0.011, 0.208);
  grp.add(penTip);

  grp.add(makeContactAODisc(tr, aoTex, 0.28, 0.32, 0.80));
  getPropGroundingHelper(grp);
  if (!opts.tr) grp.userData.dispose = () => tr.dispose();
  return { grp };
}

export function buildAntiqueClockProp3D(opts = {}) {
  const tr = opts.tr || createTracker();
  const pbr = getCachedPBRTextures();
  const aoTex = opts.aoTex || pbr.contactAO;

  const walnutMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.walnut.map,
      roughnessMap: pbr.walnut.roughnessMap,
      bumpMap: pbr.walnut.bumpMap,
      bumpScale: 0.005,
      roughness: 0.40,
      metalness: 0.04,
    })
  );
  const brassMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.brass.map,
      roughnessMap: pbr.brass.roughnessMap,
      bumpMap: pbr.brass.bumpMap,
      bumpScale: 0.003,
      metalness: 0.90,
      roughness: 0.26,
    })
  );
  const dialMat = tr.mat(new THREE.MeshStandardMaterial({ map: pbr.clockDial, roughness: 0.22 }));
  const glassMat = tr.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2fa,
      transparent: true,
      opacity: 0.26,
      roughness: 0.05,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.2,
      depthWrite: false,
    })
  );
  const handMat = tr.mat(new THREE.MeshStandardMaterial({ color: 0x162238, metalness: 0.85, roughness: 0.24 }));

  const grp = new THREE.Group();
  grp.name = "prop_antique_clock";

  // Stepped walnut plinth + arched mantel case + brass feet
  const base = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(0.42, 0.055, 0.19)), walnutMat));
  base.position.y = 0.036;
  grp.add(base);

  for (const [fx, fz] of [[-0.17, -0.07], [0.17, -0.07], [-0.17, 0.07], [0.17, 0.07]]) {
    const foot = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.SphereGeometry(0.016, 10, 8)), brassMat));
    foot.position.set(fx, 0.012, fz);
    grp.add(foot);
  }

  const body = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.BoxGeometry(0.36, 0.32, 0.16)), walnutMat));
  body.position.y = 0.22;
  grp.add(body);

  const arch = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 28, 1, false, 0, Math.PI)), walnutMat));
  arch.rotation.z = Math.PI / 2;
  arch.rotation.y = Math.PI / 2;
  arch.position.y = 0.38;
  grp.add(arch);

  const dialY = 0.37;
  const dialZ = 0.083;
  const bezel = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.TorusGeometry(0.128, 0.011, 12, 36)), brassMat));
  bezel.position.set(0, dialY, dialZ);
  grp.add(bezel);

  const dial = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CircleGeometry(0.124, 36)), dialMat), false, true);
  dial.position.set(0, dialY, dialZ + 0.002);
  grp.add(dial);

  const hourHand = new THREE.Group();
  hourHand.position.set(0, dialY, dialZ + 0.006);
  const hhMesh = new THREE.Mesh(tr.geo(new THREE.BoxGeometry(0.010, 0.068, 0.003)), handMat);
  hhMesh.position.y = 0.026;
  hourHand.add(hhMesh);
  grp.add(hourHand);

  const minHand = new THREE.Group();
  minHand.position.set(0, dialY, dialZ + 0.008);
  const mhMesh = new THREE.Mesh(tr.geo(new THREE.BoxGeometry(0.007, 0.098, 0.003)), handMat);
  mhMesh.position.y = 0.042;
  minHand.add(mhMesh);
  grp.add(minHand);

  const glass = new THREE.Mesh(tr.geo(new THREE.CircleGeometry(0.125, 32)), glassMat);
  glass.position.set(0, dialY, dialZ + 0.014);
  glass.renderOrder = 4;
  grp.add(glass);

  // Swinging brass pendulum in recessed lower arch window
  const pendulumPivot = new THREE.Group();
  pendulumPivot.position.set(0, 0.23, 0.084);
  const rod = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 8)), brassMat));
  rod.position.y = -0.055;
  pendulumPivot.add(rod);
  const bob = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.010, 20)), brassMat));
  bob.rotation.x = Math.PI / 2;
  bob.position.y = -0.112;
  pendulumPivot.add(bob);
  grp.add(pendulumPivot);

  grp.add(makeContactAODisc(tr, aoTex, 0.27, 0.16, 0.85));
  getPropGroundingHelper(grp);
  if (!opts.tr) grp.userData.dispose = () => tr.dispose();
  return { grp, clockHands: { hour: hourHand, minute: minHand }, pendulumPivot };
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
  const pbr = getCachedPBRTextures();
  const aoTex = pbr.contactAO;

  const walnutMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.walnut.map,
      roughnessMap: pbr.walnut.roughnessMap,
      bumpMap: pbr.walnut.bumpMap,
      bumpScale: 0.005,
      roughness: 0.44,
      metalness: 0.04,
    })
  );
  const brassMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.brass.map,
      roughnessMap: pbr.brass.roughnessMap,
      bumpMap: pbr.brass.bumpMap,
      bumpScale: 0.003,
      metalness: 0.88,
      roughness: 0.34,
    })
  );
  const barkMat = tr.mat(
    new THREE.MeshStandardMaterial({
      map: pbr.bark.map,
      bumpMap: pbr.bark.bumpMap,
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

  const stemR = height > 1.0 ? 0.030 : 0.021;
  const collarH = baseH * 0.55;
  const collar = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(stemR * 1.48, stemR * 1.85, collarH, 24)), brassMat));
  collar.position.y = baseH + collarH * 0.42;
  group.add(collar);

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

  const saddle = setShadowFlags(new THREE.Mesh(tr.geo(new THREE.CylinderGeometry(barR * 1.26, barR * 1.26, 0.068, 20)), brassMat));
  saddle.rotation.z = Math.PI / 2;
  saddle.position.y = barCenterY;
  group.add(saddle);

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
// 22 Distinct Botanical Plant Species & Multi-Plant 3D Builder
// ---------------------------------------------------------------------------

export const PLANT_SPECIES = [
  { id: "fern", nameKey: "sanc_plant_fern", form: "fern", potColor: "#b85c38", leafColor: "#2f6b34", accentColor: "#63a34e", potStyle: "terracotta" },
  { id: "monstera", nameKey: "sanc_plant_monstera", form: "monstera", potColor: "#586f60", leafColor: "#1d5c32", accentColor: "#2f7d46", potStyle: "ceramic" },
  { id: "ficus", nameKey: "sanc_plant_ficus", form: "ficus", potColor: "#9c8b76", leafColor: "#286432", accentColor: "#488f46", potStyle: "ceramic" },
  { id: "succulent", nameKey: "sanc_plant_succulent", form: "succulent", potColor: "#b59a7d", leafColor: "#588b6e", accentColor: "#9dc4a6", potStyle: "bowl" },
  { id: "cactus", nameKey: "sanc_plant_cactus", form: "cactus", potColor: "#b8633e", leafColor: "#2f7044", accentColor: "#e85d75", potStyle: "terracotta" },
  { id: "bonsai", nameKey: "sanc_plant_bonsai", form: "bonsai", potColor: "#2e3844", leafColor: "#2b5e2e", accentColor: "#549448", potStyle: "bonsai" },
  { id: "orchid", nameKey: "sanc_plant_orchid", form: "orchid", potColor: "#c2b39c", leafColor: "#2b6335", accentColor: "#e888b8", potStyle: "ceramic" },
  { id: "lavender", nameKey: "sanc_plant_lavender", form: "lavender", potColor: "#a88d74", leafColor: "#5d7a64", accentColor: "#8b66c4", potStyle: "terracotta" },
  { id: "rosemary", nameKey: "sanc_plant_rosemary", form: "rosemary", potColor: "#a85d3b", leafColor: "#3e6b48", accentColor: "#7ea682", potStyle: "terracotta" },
  { id: "spider_plant", nameKey: "sanc_plant_spider_plant", form: "spider", potColor: "#6c7f6e", leafColor: "#3a8540", accentColor: "#e8f2c8", potStyle: "ceramic" },
  { id: "zz_plant", nameKey: "sanc_plant_zz_plant", form: "zz", potColor: "#262a32", leafColor: "#1a4d28", accentColor: "#36783e", potStyle: "ceramic" },
  { id: "snake_plant", nameKey: "sanc_plant_snake_plant", form: "snake", potColor: "#9a9386", leafColor: "#2a643d", accentColor: "#c4d16b", potStyle: "tall" },
  { id: "calathea", nameKey: "sanc_plant_calathea", form: "calathea", potColor: "#4c6660", leafColor: "#1d5438", accentColor: "#9c4868", potStyle: "ceramic" },
  { id: "aloe", nameKey: "sanc_plant_aloe", form: "aloe", potColor: "#b45f3c", leafColor: "#46855c", accentColor: "#7cb88a", potStyle: "terracotta" },
  { id: "ivy", nameKey: "sanc_plant_ivy", form: "ivy", potColor: "#8c6d52", leafColor: "#265c2c", accentColor: "#4a8a44", potStyle: "bowl" },
  { id: "begonia", nameKey: "sanc_plant_begonia", form: "begonia", potColor: "#a86f58", leafColor: "#2a5738", accentColor: "#d94f64", potStyle: "ceramic" },
  { id: "dracaena", nameKey: "sanc_plant_dracaena", form: "dracaena", potColor: "#3a3836", leafColor: "#2a6134", accentColor: "#b84048", potStyle: "tall" },
  { id: "peace_lily", nameKey: "sanc_plant_peace_lily", form: "peace_lily", potColor: "#b8b0a0", leafColor: "#1c542c", accentColor: "#faf8f2", potStyle: "ceramic" },
  { id: "peperomia", nameKey: "sanc_plant_peperomia", form: "peperomia", potColor: "#b88256", leafColor: "#2e6e3e", accentColor: "#6fb878", potStyle: "bowl" },
  { id: "jade_plant", nameKey: "sanc_plant_jade_plant", form: "jade", potColor: "#637a72", leafColor: "#3b7548", accentColor: "#69a66c", potStyle: "bowl" },
  { id: "olive_tree", nameKey: "sanc_plant_olive_tree", form: "olive", potColor: "#b39c80", leafColor: "#627d58", accentColor: "#92ad82", potStyle: "tall" },
  { id: "lucky_bamboo", nameKey: "sanc_plant_lucky_bamboo", form: "bamboo", potColor: "#28363d", leafColor: "#4c8a38", accentColor: "#86bf52", potStyle: "bowl" },
];

const PLANT_SPECIES_ALIASES = {
  spider: "spider_plant",
  zz: "zz_plant",
  snake: "snake_plant",
  jade: "jade_plant",
  bamboo: "lucky_bamboo",
  pothos: "ivy",
  palm: "fern",
  pilea: "peperomia",
};

export function resolvePlantSpecies(speciesId) {
  const raw = String(speciesId || "fern");
  const canonical = PLANT_SPECIES_ALIASES[raw] || raw;
  const found = PLANT_SPECIES.find((x) => x.id === canonical) || PLANT_SPECIES[0];
  if (raw === "pothos") {
    return Object.assign({}, found, { id: "pothos", form: "pothos", potColor: "#c8b79e", leafColor: "#2d7838", accentColor: "#c9e06e", potStyle: "porcelain" });
  }
  if (raw === "palm") {
    return Object.assign({}, found, { id: "palm", form: "palm", potColor: "#9c7c5c", leafColor: "#246632", accentColor: "#589e48", potStyle: "tall" });
  }
  if (raw === "pilea") {
    return Object.assign({}, found, { id: "pilea", form: "pilea", potColor: "#d8cfc2", leafColor: "#2d703e", accentColor: "#78c07c", potStyle: "porcelain" });
  }
  return found;
}

export const MULTI_PLANT_SLOTS = {
  desk: [[-3.52, 0.78], [3.52, 0.78], [-3.48, -0.34], [3.48, -0.18], [-3.45, -1.32], [3.45, 1.56]],
  side_table: [[-2.02, 0.42], [2.02, 0.38], [-1.86, -0.86], [0.02, -1.90], [-0.94, 1.96], [0.96, 1.94]],
  flank: [[-3.22, 0.94], [3.22, 0.94], [-3.22, -0.26], [3.22, -0.14], [-3.22, -1.32], [2.72, 0.48]],
};

// Tapered curved 3D stem / petiole geometry (organic botanical taper from r0 to r1)
function makeTaperedStemGeo(curve, tubularSegs = 10, r0 = 0.009, r1 = 0.0045, radialSegs = 6) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, p);
    const r = r0 + (r1 - r0) * Math.pow(u, 0.85);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      n.set(ca * N.x + sa * B.x, ca * N.y + sa * B.y, ca * N.z + sa * B.z).normalize();
      v.copy(p).addScaledVector(n, r);
      positions.push(v.x, v.y, v.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(j / radialSegs, u);
    }
  }
  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Sculpted volumetric 3D leaf blade with midrib V-fold, transverse cupping, tip curl & edge wave
function getCachedSculptedLeafGeo(len, width, arch = 0.24, droop = 0.36, vFold = 0.18, twist = 0.0, opts = {}) {
  const cup = opts.cup ?? 0.08;
  const tipCurl = opts.tipCurl ?? 0.12;
  const waveAmp = opts.waveAmp ?? 0.012;
  const waveFreq = opts.waveFreq ?? 10.0;
  const segsLen = opts.segsLen ?? 9;
  const segsW = opts.segsW ?? 6;
  const centerOrigin = Boolean(opts.centerOrigin);
  const key = `leaf3d:${len.toFixed(3)}:${width.toFixed(3)}:${arch.toFixed(2)}:${droop.toFixed(2)}:${vFold.toFixed(2)}:${twist.toFixed(2)}:${cup.toFixed(2)}:${tipCurl.toFixed(2)}:${waveAmp.toFixed(3)}:${segsLen}:${segsW}:${centerOrigin ? 1 : 0}`;
  return getCachedPlantGeo(key, () => {
    const geo = new THREE.PlaneGeometry(width, len, segsW, segsLen);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const u = clamp((py + len * 0.5) / len, 0, 1);
      const wNorm = px / Math.max(1e-5, width * 0.5);
      const absW = Math.abs(wNorm);
      // Longitudinal arch + organic reflexed tip curl
      let lx = u * len;
      let ly = Math.sin(u * Math.PI * 0.78) * len * arch
        - Math.pow(u, 2.15) * len * droop
        - Math.pow(Math.max(0, u - 0.62) / 0.38, 2.0) * len * tipCurl;
      // Distinct central midrib V-channel fold + cupped cross-section + organic margin undulation
      const midribGroove = Math.pow(absW, 1.25) * width * vFold * Math.sin(clamp(u * 0.92 + 0.08, 0, 1) * Math.PI);
      const camber = -(wNorm * wNorm) * width * cup * Math.sin(u * Math.PI);
      const edgeWave = Math.sin(u * waveFreq + (wNorm > 0 ? 0.5 : -0.5)) * width * waveAmp * absW * Math.sin(u * Math.PI);
      ly += midribGroove + camber + edgeWave;
      let lz = px;
      if (twist !== 0) {
        const a = twist * u;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ny = ly * ca - lz * sa;
        const nz = ly * sa + lz * ca;
        ly = ny;
        lz = nz;
      }
      if (centerOrigin) lx -= len * 0.5;
      pos.setXYZ(i, lx, ly, lz);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

// Sculpted volumetric 3D arched fern frond blade (horizontal texture: base u=0 -> x=0, tip u=1 -> x=len)
function getCachedFrond3DGeo(len, width, arch = 0.36, droop = 0.66, vFold = 0.22) {
  const key = `frond3d:${len.toFixed(3)}:${width.toFixed(3)}:${arch.toFixed(2)}:${droop.toFixed(2)}:${vFold.toFixed(2)}`;
  return getCachedPlantGeo(key, () => {
    const geo = new THREE.PlaneGeometry(len, width, 12, 4);
    const fp = geo.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const lx = Math.max(0, fp.getX(i) + len * 0.5);
      const lz = fp.getY(i);
      const u = clamp(lx / len, 0, 1);
      const wNorm = lz / Math.max(1e-5, width * 0.5);
      const archY = Math.sin(u * Math.PI * 0.76) * len * arch
        - Math.pow(u, 2.25) * len * 0.34 * droop
        - Math.pow(Math.max(0, u - 0.68) / 0.32, 2.0) * len * 0.08;
      const vFoldY = Math.pow(Math.abs(wNorm), 1.2) * width * 0.5 * vFold;
      const pinnaWave = Math.sin(u * 26.0) * 0.005 * Math.abs(wNorm);
      fp.setXYZ(i, lx, archY + vFoldY + pinnaWave, lz);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

// True 3D closed fleshy volumetric leaf/petal (for succulents, jade pads, aloe blades, 3D orchid petals)
function getCachedFleshyLeafGeo(len, width, thick, arch = 0.14, cup = 0.22, taperExp = 0.68) {
  const key = `fleshy3d:${len.toFixed(3)}:${width.toFixed(3)}:${thick.toFixed(3)}:${arch.toFixed(2)}:${cup.toFixed(2)}:${taperExp.toFixed(2)}`;
  return getCachedPlantGeo(key, () => {
    const geo = new THREE.SphereGeometry(1, 12, 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i); // -1..+1 along width
      const sy = pos.getY(i); // -1..+1 along thickness
      const sz = pos.getZ(i); // -1..+1 along length
      const u = (sz + 1.0) * 0.5; // 0 base .. 1 tip
      const widthEnv = Math.pow(Math.sin(clamp(u * 0.92 + 0.06, 0, 1) * Math.PI), taperExp) * (1.0 - Math.pow(u, 3.2) * 0.35);
      const thickEnv = (1.0 - u * 0.72) * Math.sin(clamp(u * 0.95 + 0.05, 0, 1) * Math.PI * 0.85);
      const lx = u * len;
      const lz = sx * width * 0.5 * widthEnv;
      // Plump rounded underside + slightly cupped upper face + gentle inward arch
      const faceY = sy > 0 ? sy * thick * 0.38 * thickEnv : sy * thick * 0.72 * thickEnv;
      const cupY = (sx * sx) * width * cup * widthEnv * 0.35;
      const archY = Math.sin(u * Math.PI * 0.85) * len * arch - Math.pow(u, 2.4) * len * 0.08;
      pos.setXYZ(i, lx, faceY + cupY + archY, lz);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

// Cached waxy botanical material with warm subsurface chlorophyll glow & sheen
function getCachedBotanicalMat(key, pack, tintHex = 0xffffff, opts = {}) {
  const fullKey = `botmat:${key}:${tintHex}:${opts.roughness ?? 0.44}:${opts.clearcoat ?? 0.22}`;
  return getCachedPlantMat(fullKey, () => {
    const col = new THREE.Color(tintHex);
    const subCol = opts.subsurfaceColor
      ? new THREE.Color(opts.subsurfaceColor)
      : col.clone().lerp(new THREE.Color(0x3a6e1c), 0.55).multiplyScalar(0.18);
    return new THREE.MeshStandardMaterial({
      color: col,
      map: pack ? pack.map : null,
      bumpMap: pack ? pack.bumpMap : null,
      bumpScale: opts.bumpScale ?? 0.0045,
      roughnessMap: pack ? pack.roughnessMap : null,
      roughness: Math.max(0.18, (opts.roughness ?? 0.44) - (opts.clearcoat ?? 0.22) * 0.16),
      metalness: 0.02,
      envMapIntensity: 1.15 + (opts.clearcoat ?? 0.22) * 0.55,
      alphaTest: pack ? (opts.alphaTest ?? 0.34) : 0.0,
      side: pack ? THREE.DoubleSide : THREE.FrontSide,
      emissive: subCol,
      emissiveIntensity: opts.subsurfaceIntensity ?? 0.16,
    });
  });
}

// Shared handcrafted lathe-turned pot + thickened beveled rim + rim AO + saucer + organic soil/pebbles/moss
function buildBotanicalPot(pbr, sp, rng) {
  const grp = new THREE.Group();
  const isTerra = sp.potStyle === "terracotta";
  const isPorcelain = sp.potStyle === "porcelain";
  const isBonsai = sp.potStyle === "bonsai";

  const potMatKey = `potmat:${sp.potStyle}:${sp.potColor}`;
  const potMat = getCachedPlantMat(potMatKey, () => {
    if (isTerra) {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(sp.potColor).lerp(new THREE.Color(0xffffff), 0.12),
        map: pbr.terracotta.map,
        bumpMap: pbr.terracotta.bumpMap,
        bumpScale: 0.0065,
        roughnessMap: pbr.terracotta.roughnessMap,
        roughness: 0.86,
        metalness: 0.0,
      });
    }
    if (isPorcelain) {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(sp.potColor),
        map: pbr.ceramicGlaze.map,
        bumpMap: pbr.ceramicGlaze.bumpMap,
        bumpScale: 0.0025,
        roughnessMap: pbr.ceramicGlaze.roughnessMap,
        roughness: 0.14,
        metalness: 0.06,
        envMapIntensity: 1.45,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(sp.potColor).lerp(new THREE.Color(0x4c4034), 0.12),
      map: pbr.ceramicGlaze.map,
      bumpMap: pbr.ceramicGlaze.bumpMap,
      bumpScale: 0.0042,
      roughnessMap: pbr.ceramicGlaze.roughnessMap,
      roughness: isBonsai ? 0.30 : 0.24,
      metalness: isBonsai ? 0.08 : 0.04,
      envMapIntensity: 1.25,
    });
  });

  const rimAOMat = getCachedPlantMat(`potrimao:${sp.potColor}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(sp.potColor).lerp(new THREE.Color(0x18120c), 0.62),
    roughness: 0.82,
    metalness: 0.02,
  }));

  const soilMat = getCachedPlantMat("shared_potting_soil", () => new THREE.MeshStandardMaterial({
    map: pbr.soil.map,
    bumpMap: pbr.soil.bumpMap,
    bumpScale: 0.016,
    roughnessMap: pbr.soil.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
  }));

  let potTopY = 0.278;
  let potR = 0.205;
  let saucerR = 0.214;

  if (isBonsai) {
    potTopY = 0.152;
    potR = 0.244;
    saucerR = 0.252;
    const trayGeo = getCachedPlantGeo("pot_geo_bonsai", () => new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.024),
      new THREE.Vector2(0.196, 0.024),
      new THREE.Vector2(0.244, 0.114),
      new THREE.Vector2(0.264, 0.128),
      new THREE.Vector2(0.268, 0.148),
      new THREE.Vector2(0.260, 0.154),
      new THREE.Vector2(0.228, 0.154),
      new THREE.Vector2(0.212, 0.115),
      new THREE.Vector2(0.0, 0.112),
    ], 36));
    grp.add(setShadowFlags(new THREE.Mesh(trayGeo, potMat)));
    const footGeo = getCachedPlantGeo("pot_bonsai_foot", () => new THREE.BoxGeometry(0.044, 0.026, 0.044));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const foot = setShadowFlags(new THREE.Mesh(footGeo, potMat));
      foot.position.set(Math.cos(a) * 0.162, 0.013, Math.sin(a) * 0.162);
      foot.rotation.y = a;
      grp.add(foot);
    }
  } else {
    const styleKey = sp.potStyle === "bowl" ? "bowl" : (sp.potStyle === "tall" ? "tall" : (isPorcelain ? "porcelain" : "classic"));
    if (styleKey === "bowl") {
      potTopY = 0.210;
      potR = 0.212;
      saucerR = 0.202;
    } else if (styleKey === "tall") {
      potTopY = 0.344;
      potR = 0.184;
      saucerR = 0.202;
    } else {
      potTopY = 0.278;
      potR = 0.204;
      saucerR = 0.214;
    }

    const potGeo = getCachedPlantGeo(`pot_geo_${styleKey}`, () => {
      let pts;
      if (styleKey === "bowl") {
        pts = [
          new THREE.Vector2(0.0, 0.016),
          new THREE.Vector2(0.132, 0.016),
          new THREE.Vector2(0.216, 0.098),
          new THREE.Vector2(0.230, 0.168),
          new THREE.Vector2(0.228, 0.194),
          new THREE.Vector2(0.218, 0.210),
          new THREE.Vector2(0.190, 0.210),
          new THREE.Vector2(0.180, 0.162),
          new THREE.Vector2(0.0, 0.162),
        ];
      } else if (styleKey === "tall") {
        pts = [
          new THREE.Vector2(0.0, 0.016),
          new THREE.Vector2(0.128, 0.016),
          new THREE.Vector2(0.180, 0.284),
          new THREE.Vector2(0.198, 0.298),
          new THREE.Vector2(0.202, 0.336),
          new THREE.Vector2(0.194, 0.344),
          new THREE.Vector2(0.166, 0.344),
          new THREE.Vector2(0.158, 0.292),
          new THREE.Vector2(0.0, 0.292),
        ];
      } else {
        // Thickened beveled terracotta / stoneware collar lip
        pts = [
          new THREE.Vector2(0.0, 0.016),
          new THREE.Vector2(0.134, 0.016),
          new THREE.Vector2(0.192, 0.214),
          new THREE.Vector2(0.220, 0.230),
          new THREE.Vector2(0.226, 0.268),
          new THREE.Vector2(0.218, 0.278),
          new THREE.Vector2(0.188, 0.278),
          new THREE.Vector2(0.176, 0.228),
          new THREE.Vector2(0.0, 0.228),
        ];
      }
      const g = new THREE.LatheGeometry(pts, 40);
      if (styleKey === "bowl") {
        const pp = g.attributes.position;
        for (let i = 0; i < pp.count; i++) {
          const x = pp.getX(i);
          const y = pp.getY(i);
          const z = pp.getZ(i);
          const r = Math.hypot(x, z);
          if (r > 0.16 && y > 0.03 && y < 0.196) {
            const ang = Math.atan2(z, x);
            const rib = Math.sin(ang * 22) * 0.0042;
            pp.setX(i, x + Math.cos(ang) * rib);
            pp.setZ(i, z + Math.sin(ang) * rib);
          }
        }
        g.computeVertexNormals();
      }
      return g;
    });
    grp.add(setShadowFlags(new THREE.Mesh(potGeo, potMat)));

    // Sculpted matching drip saucer sitting cleanly at y = 0.000
    const saucerGeo = getCachedPlantGeo(`pot_saucer_${saucerR.toFixed(3)}`, () => new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(saucerR * 0.74, 0.0),
      new THREE.Vector2(saucerR * 0.96, 0.018),
      new THREE.Vector2(saucerR, 0.038),
      new THREE.Vector2(saucerR - 0.012, 0.040),
      new THREE.Vector2(saucerR * 0.74, 0.016),
      new THREE.Vector2(0.0, 0.016),
    ], 36));
    grp.add(setShadowFlags(new THREE.Mesh(saucerGeo, potMat)));
  }

  // Subtle dark inner rim AO shadow collar inside pot top
  const rimGeo = getCachedPlantGeo(`pot_rimao_${potR.toFixed(3)}`, () => {
    const g = new THREE.TorusGeometry(potR * 0.89, 0.015, 10, 36);
    g.rotateX(Math.PI / 2);
    return g;
  });
  const rimMesh = setShadowFlags(new THREE.Mesh(rimGeo, rimAOMat), false, true);
  rimMesh.position.y = potTopY - 0.011;
  grp.add(rimMesh);

  // Dark granular organic potting soil mound
  const soilGeo = getCachedPlantGeo(`pot_soil_${potR.toFixed(3)}`, () => {
    const g = new THREE.SphereGeometry(potR * 0.89, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    g.scale(1.0, 0.29, 1.0);
    return g;
  });
  const soilY = potTopY - 0.046;
  const soil = setShadowFlags(new THREE.Mesh(soilGeo, soilMat), false, true);
  soil.position.y = soilY;
  grp.add(soil);

  // Scattered organic pebbles + velvety moss tufts on soil surface
  const hasMoss = sp.form === "bonsai" || sp.form === "orchid" || sp.form === "fern" || sp.form === "monstera" || sp.form === "peace_lily";
  const pebbleMat = getCachedPlantMat(hasMoss ? "soil_moss_mat" : "soil_pebble_mat", () => new THREE.MeshStandardMaterial({
    color: hasMoss ? 0x3b632a : 0x8b8072,
    roughness: hasMoss ? 0.96 : 0.82,
    metalness: 0.02,
  }));
  const stoneMat = getCachedPlantMat("soil_riverstone_mat", () => new THREE.MeshStandardMaterial({
    color: 0x776e62,
    roughness: 0.78,
    metalness: 0.04,
  }));
  const pebbleGeo = getCachedPlantGeo("soil_pebble_unit", () => {
    const g = new THREE.DodecahedronGeometry(1.0, 1);
    g.scale(1.22, 0.50, 0.92);
    return g;
  });
  const pebbleCount = sp.form === "bamboo" ? 11 : 6;
  for (let i = 0; i < pebbleCount; i++) {
    const a = rng() * Math.PI * 2;
    const rad = potR * (0.26 + rng() * 0.50);
    const pr = 0.013 + rng() * 0.018;
    const pb = setShadowFlags(new THREE.Mesh(pebbleGeo, (hasMoss && i % 2 === 0) ? pebbleMat : stoneMat), true, true);
    pb.scale.setScalar(pr);
    pb.position.set(Math.cos(a) * rad, soilY + potR * 0.14, Math.sin(a) * rad);
    pb.rotation.set(rng() * 0.4, rng() * Math.PI, rng() * 0.4);
    grp.add(pb);
  }

  return { grp, potTopY, potR, saucerR, soilY: soilY + potR * 0.16 };
}

// Sculpted 3D volumetric multi-petal orchid bloom (3 sepals + 2 broad moth petals + 3D crimson-gold lip)
function build3DOrchidBloom(petalMat, lipMat, centerMat, scale = 1.0) {
  const fl = new THREE.Group();
  const sepalGeo = getCachedFleshyLeafGeo(0.056, 0.024, 0.0045, 0.16, 0.24, 0.62);
  const petalGeo = getCachedFleshyLeafGeo(0.052, 0.044, 0.0045, 0.14, 0.26, 0.52);
  const lipGeo = getCachedFleshyLeafGeo(0.032, 0.026, 0.009, 0.24, 0.55, 0.58);
  const colGeo = getCachedPlantGeo("orchid_col_unit", () => new THREE.SphereGeometry(0.0085, 8, 6));

  // Dorsal & two lateral sepals
  for (const ang of [Math.PI * 0.5, -Math.PI * 0.18, -Math.PI * 0.82]) {
    const s = setShadowFlags(new THREE.Mesh(sepalGeo, petalMat), true, true);
    s.rotation.z = ang;
    s.rotation.y = -0.22;
    fl.add(s);
  }
  // Broad left & right moth petals
  for (const ang of [0.18, Math.PI - 0.18]) {
    const p = setShadowFlags(new THREE.Mesh(petalGeo, petalMat), true, true);
    p.rotation.z = ang;
    p.rotation.y = -0.10;
    p.position.z = 0.003;
    fl.add(p);
  }
  // Protruding cupped labellum lip
  const lip = setShadowFlags(new THREE.Mesh(lipGeo, lipMat), true, true);
  lip.rotation.z = -Math.PI * 0.5;
  lip.rotation.x = 0.45;
  lip.position.set(0, -0.004, 0.008);
  fl.add(lip);

  const col = setShadowFlags(new THREE.Mesh(colGeo, centerMat), false, false);
  col.position.set(0, 0.002, 0.011);
  fl.add(col);
  fl.scale.setScalar(scale);
  return fl;
}

// Sculpted 3D multi-ring flower blossom (for cactus crown & begonia blooms)
function build3DRosetteBloom(petalMat, centerMat, radius = 0.044, rings = 2) {
  const fl = new THREE.Group();
  const petalGeo = getCachedFleshyLeafGeo(radius, radius * 0.62, 0.0045, 0.24, 0.34, 0.56);
  const centerGeo = getCachedPlantGeo("rosette_bloom_center", () => new THREE.SphereGeometry(0.012, 10, 8));
  for (let r = 0; r < rings; r++) {
    const cnt = r === 0 ? 7 : 5;
    const pitch = r === 0 ? 0.36 : 0.72;
    const sc = r === 0 ? 1.0 : 0.72;
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + r * 0.45;
      const pv = new THREE.Group();
      pv.rotation.y = a;
      const pm = setShadowFlags(new THREE.Mesh(petalGeo, petalMat), true, true);
      pm.scale.setScalar(sc);
      pm.rotation.z = pitch;
      pv.add(pm);
      fl.add(pv);
    }
  }
  const ctr = setShadowFlags(new THREE.Mesh(centerGeo, centerMat), false, false);
  ctr.scale.set(1.0, 0.68, 1.0);
  ctr.position.y = 0.008;
  fl.add(ctr);
  return fl;
}

// Clone a compiled cached species prototype cleanly (0ms runtime stall, shared geometries & materials)
function clonePlantPrototype(proto) {
  const clonedRoot = proto.root.clone(true);
  const fernFronds = [];
  clonedRoot.traverse((obj) => {
    if (obj.userData && obj.userData._swayMeta) {
      const m = obj.userData._swayMeta;
      fernFronds.push({
        pivot: obj,
        baseZ: m.baseZ,
        baseX: m.baseX,
        phase: m.phase,
        amp: m.amp,
      });
    }
  });
  return {
    grp: clonedRoot,
    fernFronds,
    speciesId: proto.speciesId,
  };
}

function buildSpeciesPlantPrototype(pbr, aoTex, sp) {
  const rng = makeRng(sp.id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 137));
  const potBuilt = buildBotanicalPot(pbr, sp, rng);
  const grp = potBuilt.grp;
  grp.name = `prop_plant_${sp.id}`;
  const { potTopY, potR, saucerR, soilY } = potBuilt;

  const addSwayPart = (obj, px, py, pz, ry, rz, rx = 0, amp = 0.015) => {
    const pv = new THREE.Group();
    pv.position.set(px, py, pz);
    pv.rotation.order = "YXZ";
    pv.rotation.set(rx, ry, rz);
    pv.userData._swayMeta = { baseZ: rz, baseX: rx, phase: rng() * Math.PI * 2, amp };
    pv.add(obj);
    grp.add(pv);
    return pv;
  };

  const trunkMat = getCachedPlantMat(`trunk:${sp.form === "olive" ? "olive" : "wood"}`, () => new THREE.MeshStandardMaterial({
    color: sp.form === "olive" ? 0x8d8272 : 0x67492e,
    map: pbr.bark.map,
    bumpMap: pbr.bark.bumpMap,
    bumpScale: 0.009,
    roughness: 0.90,
    metalness: 0.0,
  }));

  const greenStemMat = getCachedPlantMat(`gstem:${sp.leafColor}`, () => new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(sp.leafColor).multiplyScalar(0.86),
    roughness: 0.48,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
  }));

  if (sp.form === "fern" || sp.form === "palm") {
    const isPalm = sp.form === "palm";
    const mMain = getCachedBotanicalMat(`${sp.form}_main`, pbr.leafFern, isPalm ? 0xd0f0a8 : 0xffffff, { sheenColor: 0x9de062, clearcoat: isPalm ? 0.28 : 0.16 });
    const mLight = getCachedBotanicalMat(`${sp.form}_light`, pbr.leafFern, 0xe4f8be, { sheenColor: 0xbef282, clearcoat: 0.20 });
    const specs = [];
    const innerCnt = isPalm ? 5 : 7;
    const outerCnt = isPalm ? 8 : 11;
    for (let i = 0; i < innerCnt; i++) {
      specs.push({
        ang: (i / innerCnt) * Math.PI * 2 + (rng() - 0.5) * 0.28,
        len: (isPalm ? 0.46 : 0.323) + rng() * (isPalm ? 0.10 : 0.085),
        w: (isPalm ? 0.22 : 0.18) + rng() * 0.036,
        pitch: (isPalm ? 1.04 : 0.96) + rng() * 0.18,
        droop: isPalm ? 0.52 : 0.45,
        light: true,
      });
    }
    for (let i = 0; i < outerCnt; i++) {
      specs.push({
        ang: (i / outerCnt) * Math.PI * 2 + 0.30 + (rng() - 0.5) * 0.22,
        len: (isPalm ? 0.56 : 0.442) + rng() * (isPalm ? 0.13 : 0.11),
        w: (isPalm ? 0.25 : 0.21) + rng() * 0.036,
        pitch: (isPalm ? 0.42 : 0.48) + rng() * 0.24,
        droop: isPalm ? 0.80 : 0.72,
        light: i % 3 === 0,
      });
    }
    for (const f of specs) {
      const holder = new THREE.Group();
      // Tapered arched 3D central rachis stem underneath frond blade
      const rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(f.len * 0.45, f.len * 0.34, 0),
        new THREE.Vector3(f.len * 0.88, f.len * (0.20 - 0.24 * f.droop), 0),
      ]);
      holder.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(rCurve, 8, 0.0055, 0.0018, 5), greenStemMat), true, false));
      const geo = getCachedFrond3DGeo(f.len, f.w, 0.36, f.droop, 0.22);
      holder.add(setShadowFlags(new THREE.Mesh(geo, f.light ? mLight : mMain), true, true));
      addSwayPart(holder, Math.cos(f.ang) * 0.030, soilY, Math.sin(f.ang) * 0.030, f.ang, f.pitch, 0, 0.017);
    }
  } else if (sp.form === "monstera") {
    const mLeaf = getCachedBotanicalMat("monstera_main", pbr.leafMonstera, 0xffffff, { clearcoat: 0.36, roughness: 0.30, sheenColor: 0x8ad668 });
    const mYoung = getCachedBotanicalMat("monstera_young", pbr.leafMonstera, 0xcdf4ae, { clearcoat: 0.32, roughness: 0.34 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.26;
      const tier = i < 4 ? 1 : 0;
      const h = (tier ? 0.34 : 0.20) + rng() * 0.10;
      const reach = (tier ? 0.12 : 0.20) + rng() * 0.05;
      const petCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.025, soilY - 0.01, Math.sin(ang) * 0.025),
        new THREE.Vector3(Math.cos(ang) * (reach * 0.52), soilY + h * 0.68, Math.sin(ang) * (reach * 0.52)),
        new THREE.Vector3(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach),
      ]);
      const pNode = new THREE.Group();
      pNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(petCurve, 10, 0.009, 0.0055, 6), greenStemMat), true, true));
      const leafSize = (tier ? 0.22 : 0.27) + rng() * 0.04;
      const lGeo = getCachedSculptedLeafGeo(leafSize, leafSize * 0.94, 0.20, 0.36, 0.18, (rng() - 0.5) * 0.18, { cup: 0.12, tipCurl: 0.16, waveAmp: 0.022, segsLen: 9, segsW: 6 });
      const lMesh = setShadowFlags(new THREE.Mesh(lGeo, tier ? mYoung : mLeaf), true, true);
      lMesh.position.set(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach);
      lMesh.rotation.order = "YXZ";
      lMesh.rotation.set(0, -ang, -0.34 - tier * 0.14);
      pNode.add(lMesh);
      addSwayPart(pNode, 0, 0, 0, 0, 0, 0, 0.016);
    }
    for (let r = 0; r < 4; r++) {
      const a = r * 1.62 + 0.3;
      const rc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.04, soilY + 0.15, Math.sin(a) * 0.04),
        new THREE.Vector3(Math.cos(a) * 0.09, soilY + 0.06, Math.sin(a) * 0.09),
        new THREE.Vector3(Math.cos(a) * 0.12, soilY - 0.01, Math.sin(a) * 0.12),
      ]);
      grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(rc, 8, 0.0045, 0.0028, 5), trunkMat)));
    }
  } else if (sp.form === "ficus" || sp.form === "olive" || sp.form === "jade") {
    const isOlive = sp.form === "olive";
    const isJade = sp.form === "jade";
    const pack = isOlive ? pbr.leafBamboo : pbr.leafBroad;
    const mMain = getCachedBotanicalMat(`${sp.form}_main`, isJade ? null : pack, isOlive ? 0xaec498 : (isJade ? 0x468852 : 0x528f48), { clearcoat: isJade ? 0.42 : 0.26, roughness: isJade ? 0.30 : 0.38 });
    const mYoung = getCachedBotanicalMat(`${sp.form}_young`, isJade ? null : pack, isOlive ? 0xc8dab2 : (isJade ? 0x6db06a : 0x7bc260), { clearcoat: 0.34, roughness: 0.32 });
    const mDeep = getCachedBotanicalMat(`${sp.form}_deep`, isJade ? null : pack, isOlive ? 0x7b9268 : (isJade ? 0x2f633c : 0x386934), { clearcoat: 0.22 });

    const trunkH = isJade ? 0.24 : 0.40;
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, soilY - 0.02, 0),
      new THREE.Vector3(0.018, soilY + trunkH * 0.42, -0.012),
      new THREE.Vector3(-0.012, soilY + trunkH * 0.88, 0.014),
    ]);
    grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(tCurve, 12, isJade ? 0.028 : 0.023, isJade ? 0.018 : 0.012, 8), trunkMat)));

    const branchCount = 6;
    for (let b = 0; b < branchCount; b++) {
      const ba = (b / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.32;
      const bStart = tCurve.getPointAt(0.42 + (b % 3) * 0.24);
      const bMid = new THREE.Vector3(bStart.x + Math.cos(ba) * 0.075, bStart.y + 0.075, bStart.z + Math.sin(ba) * 0.075);
      const bEnd = new THREE.Vector3(bStart.x + Math.cos(ba) * 0.155, bStart.y + 0.150 + rng() * 0.06, bStart.z + Math.sin(ba) * 0.155);
      const bCurve = new THREE.CatmullRomCurve3([bStart, bMid, bEnd]);
      grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(bCurve, 10, isJade ? 0.014 : 0.0095, isJade ? 0.007 : 0.004, 6), trunkMat)));

      const leafPerBranch = isOlive ? 8 : (isJade ? 8 : 7);
      for (let l = 0; l < leafPerBranch; l++) {
        const lt = 0.28 + (l / (leafPerBranch - 1)) * 0.72;
        const pt = bCurve.getPointAt(lt);
        const la = ba + (l % 2 === 0 ? 1 : -1) * (0.58 + rng() * 0.62) + (rng() - 0.5) * 0.28;
        const mat = lt > 0.80 ? mYoung : (lt < 0.48 ? mDeep : mMain);
        const geo = isJade
          ? getCachedFleshyLeafGeo(0.062, 0.044, 0.016, 0.08, 0.18, 0.52)
          : getCachedSculptedLeafGeo(isOlive ? 0.118 : 0.128, isOlive ? 0.050 : 0.076, 0.22, 0.30, 0.18, (rng() - 0.5) * 0.42, { cup: 0.10, tipCurl: 0.14 });
        const lMesh = setShadowFlags(new THREE.Mesh(geo, mat), true, true);
        addSwayPart(lMesh, pt.x, pt.y, pt.z, -la, 0.20 + rng() * 0.55, (rng() - 0.5) * 0.28, 0.015);
      }
    }
    if (isOlive) {
      const oliveMat = getCachedPlantMat("olive_fruit_mat", () => new THREE.MeshPhysicalMaterial({ color: 0x526b2e, roughness: 0.26, clearcoat: 0.65 }));
      const olGeo = getCachedPlantGeo("olive_fruit_geo", () => {
        const g = new THREE.SphereGeometry(0.014, 8, 6);
        g.scale(0.85, 1.25, 0.85);
        return g;
      });
      for (let o = 0; o < 6; o++) {
        const oa = o * 1.05 + 0.3;
        const ol = setShadowFlags(new THREE.Mesh(olGeo, oliveMat));
        ol.position.set(Math.cos(oa) * 0.115, soilY + 0.34 + (o % 2) * 0.05, Math.sin(oa) * 0.115);
        grp.add(ol);
      }
    }
  } else if (sp.form === "cactus") {
    const cMat = getCachedPlantMat("cactus_skin_mat", () => new THREE.MeshPhysicalMaterial({
      color: 0x2d7444,
      roughness: 0.66,
      clearcoat: 0.12,
      sheen: 0.28,
      sheenColor: new THREE.Color(0x8bc98a),
      bumpMap: pbr.terracotta.bumpMap,
      bumpScale: 0.004,
    }));
    const bodyGeo = getCachedPlantGeo("cactus_fluted_body", () => {
      const g = new THREE.CylinderGeometry(0.096, 0.088, 0.34, 30, 10);
      const bp = g.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        const x = bp.getX(i);
        const y = bp.getY(i);
        const z = bp.getZ(i);
        const r = Math.hypot(x, z);
        if (r > 0.02) {
          const ang = Math.atan2(z, x);
          const rib = Math.pow(Math.abs(Math.cos(ang * 5)), 1.6) * 0.019;
          const dome = y > 0.11 ? Math.cos(clamp((y - 0.11) / 0.06, 0, 1) * Math.PI * 0.45) : 1.0;
          const scale = (r + rib * dome) / r;
          bp.setX(i, x * scale);
          bp.setZ(i, z * scale);
        }
      }
      g.computeVertexNormals();
      return g;
    });
    const body = setShadowFlags(new THREE.Mesh(bodyGeo, cMat));
    body.position.y = soilY + 0.16;
    grp.add(body);

    const capGeo = getCachedPlantGeo("cactus_fluted_cap", () => {
      const g = new THREE.SphereGeometry(0.097, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const cp = g.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i);
        const z = cp.getZ(i);
        const r = Math.hypot(x, z);
        if (r > 0.015) {
          const ang = Math.atan2(z, x);
          const rib = Math.pow(Math.abs(Math.cos(ang * 5)), 1.6) * 0.017 * clamp(r / 0.09, 0, 1);
          cp.setX(i, x * ((r + rib) / r));
          cp.setZ(i, z * ((r + rib) / r));
        }
      }
      g.computeVertexNormals();
      return g;
    });
    const cap = setShadowFlags(new THREE.Mesh(capGeo, cMat));
    cap.position.y = soilY + 0.33;
    grp.add(cap);

    const tipSphereGeo = getCachedPlantGeo("cactus_arm_tip", () => new THREE.SphereGeometry(0.044, 12, 8));
    for (const sx of [-1, 1]) {
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.078, soilY + 0.17 + (sx > 0 ? 0.04 : 0), 0),
        new THREE.Vector3(sx * 0.155, soilY + 0.20 + (sx > 0 ? 0.04 : 0), 0),
        new THREE.Vector3(sx * 0.165, soilY + 0.30 + (sx > 0 ? 0.04 : 0), 0),
      ]);
      grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(armCurve, 12, 0.045, 0.042, 10), cMat)));
      const aTip = setShadowFlags(new THREE.Mesh(tipSphereGeo, cMat));
      aTip.position.copy(armCurve.getPointAt(1));
      grp.add(aTip);
    }

    const spineMat = getCachedPlantMat("cactus_spine_mat", () => new THREE.MeshStandardMaterial({ color: 0xf0e0b6, roughness: 0.65 }));
    const spineGeo = getCachedPlantGeo("cactus_spine_geo", () => new THREE.ConeGeometry(0.0024, 0.024, 4));
    for (let rib = 0; rib < 10; rib++) {
      const a = (rib / 10) * Math.PI * 2;
      for (let row = 0; row < 4; row++) {
        const sy = soilY + 0.08 + row * 0.075;
        const spMesh = new THREE.Mesh(spineGeo, spineMat);
        spMesh.position.set(Math.cos(a) * 0.114, sy, Math.sin(a) * 0.114);
        spMesh.rotation.z = -Math.PI / 2;
        spMesh.rotation.y = -a;
        grp.add(spMesh);
      }
    }

    // True 3D sculpted desert crown flower
    const flMat = getCachedBotanicalMat("cactus_bloom", null, 0xf25c7c, { roughness: 0.42, clearcoat: 0.18, sheenColor: 0xffb8cc, subsurfaceColor: 0x6a1428 });
    const ctrMat = getCachedPlantMat("cactus_bloom_ctr", () => new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.48 }));
    const crownBloom = build3DRosetteBloom(flMat, ctrMat, 0.048, 2);
    crownBloom.position.set(0, soilY + 0.428, 0);
    grp.add(crownBloom);
  } else if (sp.form === "bonsai") {
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.045, soilY - 0.015, 0.015),
      new THREE.Vector3(-0.078, soilY + 0.085, -0.022),
      new THREE.Vector3(0.036, soilY + 0.195, 0.020),
      new THREE.Vector3(-0.026, soilY + 0.305, -0.012),
      new THREE.Vector3(0.016, soilY + 0.390, 0.0),
    ]);
    grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(trunkCurve, 22, 0.034, 0.014, 10), trunkMat)));

    // Exposed gnarled root flare (nebari)
    for (let r = 0; r < 5; r++) {
      const ra = (r / 5) * Math.PI * 2 + 0.3;
      const rc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.045, soilY + 0.030, 0.015),
        new THREE.Vector3(-0.045 + Math.cos(ra) * 0.065, soilY + 0.010, 0.015 + Math.sin(ra) * 0.065),
        new THREE.Vector3(-0.045 + Math.cos(ra) * 0.115, soilY - 0.012, 0.015 + Math.sin(ra) * 0.115),
      ]);
      grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(rc, 8, 0.014, 0.006, 6), trunkMat)));
    }

    const mNeedle = getCachedBotanicalMat("bonsai_needle", pbr.leafNeedle, 0xffffff, { roughness: 0.60, sheenColor: 0x8fd06c });
    const mNeedleTip = getCachedBotanicalMat("bonsai_needle_tip", pbr.leafNeedle, 0xdaf4b8, { roughness: 0.56, sheenColor: 0xb6ea80 });
    const mCanopyCore = getCachedBotanicalMat("bonsai_canopy_core", null, 0x224d24, { roughness: 0.78, clearcoat: 0.05 });
    const padCoreGeo = getCachedPlantGeo("bonsai_pad_core", () => {
      const g = new THREE.DodecahedronGeometry(1.0, 1);
      g.scale(1.25, 0.44, 1.12);
      return g;
    });
    const padCenters = [
      { pt: new THREE.Vector3(-0.145, soilY + 0.225, 0.045), rad: 0.095 },
      { pt: new THREE.Vector3(0.148, soilY + 0.275, -0.042), rad: 0.098 },
      { pt: new THREE.Vector3(-0.085, soilY + 0.345, -0.092), rad: 0.088 },
      { pt: new THREE.Vector3(0.088, soilY + 0.388, 0.084), rad: 0.088 },
      { pt: new THREE.Vector3(0.012, soilY + 0.452, 0.0), rad: 0.112 },
    ];
    for (const pad of padCenters) {
      const bStart = trunkCurve.getPointAt(clamp((pad.pt.y - soilY) / 0.44, 0.2, 0.98));
      const bMid = bStart.clone().lerp(pad.pt, 0.52);
      bMid.y += 0.018;
      const brC = new THREE.CatmullRomCurve3([bStart, bMid, pad.pt]);
      grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(brC, 8, 0.012, 0.006, 6), trunkMat)));

      // Soft inner volumetric foliage core so canopies feel lush and three-dimensional from every angle
      const coreMesh = setShadowFlags(new THREE.Mesh(padCoreGeo, mCanopyCore), true, true);
      coreMesh.scale.setScalar(pad.rad * 0.56);
      addSwayPart(coreMesh, pad.pt.x, pad.pt.y, pad.pt.z, rng() * Math.PI, 0, 0, 0.008);

      for (let k = 0; k < 9; k++) {
        const ka = (k / 9) * Math.PI * 2 + rng() * 0.35;
        const geo = getCachedSculptedLeafGeo(pad.rad * 1.48, pad.rad * 1.18, 0.22, 0.10, 0.16, 0.0, { cup: 0.14 });
        const m = setShadowFlags(new THREE.Mesh(geo, k % 2 === 0 ? mNeedle : mNeedleTip), true, true);
        addSwayPart(m, pad.pt.x, pad.pt.y + (k % 3 - 1) * 0.012, pad.pt.z, -ka, 0.06 + rng() * 0.30, (rng() - 0.5) * 0.24, 0.012);
      }
    }
  } else if (sp.form === "succulent") {
    // True thick volumetric fleshy echeveria rosette petals in Fibonacci spiral tiers
    const mInner = getCachedBotanicalMat("succ_inner", null, 0x8cc29e, { clearcoat: 0.28, roughness: 0.42, sheenColor: 0xd8f2d8 });
    const mMid = getCachedBotanicalMat("succ_mid", null, 0x5c9674, { clearcoat: 0.26, roughness: 0.44, sheenColor: 0xbce2c2 });
    const mOuter = getCachedBotanicalMat("succ_outer", null, 0x4b7f64, { clearcoat: 0.22, roughness: 0.48, sheenColor: 0xd69ba8 });
    const totalPetals = 26;
    for (let i = 0; i < totalPetals; i++) {
      const t = i / (totalPetals - 1);
      const ang = i * 2.39996;
      const len = 0.048 + t * 0.095;
      const wid = len * 0.72;
      const thick = 0.014 + (1 - t) * 0.008;
      const geo = getCachedFleshyLeafGeo(len, wid, thick, 0.16 - t * 0.08, 0.34, 0.56);
      const mat = t < 0.28 ? mInner : (t < 0.68 ? mMid : mOuter);
      const m = setShadowFlags(new THREE.Mesh(geo, mat), true, true);
      const rad = 0.008 + t * 0.056;
      const pitch = 1.24 - t * 0.94;
      addSwayPart(m, Math.cos(ang) * rad, soilY + (1 - t) * 0.036, Math.sin(ang) * rad, -ang, pitch, 0, 0.006);
    }
  } else if (sp.form === "peperomia" || sp.form === "pilea") {
    const isPilea = sp.form === "pilea";
    const mLeaf = getCachedBotanicalMat(`${sp.form}_main`, isPilea ? null : pbr.leafBroad, isPilea ? 0x3b864c : 0x5ca466, { clearcoat: 0.36, roughness: 0.30 });
    const mTip = getCachedBotanicalMat(`${sp.form}_tip`, isPilea ? null : pbr.leafBroad, isPilea ? 0x62aa68 : 0x84cc84, { clearcoat: 0.38, roughness: 0.28 });
    const coinGeo = isPilea ? getCachedFleshyLeafGeo(0.088, 0.086, 0.007, 0.06, 0.22, 0.45) : null;
    const count = isPilea ? 16 : 22;
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996;
      const tier = i / count;
      const h = 0.09 + (1 - tier) * 0.14 + rng() * 0.04;
      const reach = 0.04 + tier * 0.13;
      const pCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.015, soilY - 0.01, Math.sin(ang) * 0.015),
        new THREE.Vector3(Math.cos(ang) * reach * 0.55, soilY + h * 0.72, Math.sin(ang) * reach * 0.55),
        new THREE.Vector3(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach),
      ]);
      const pNode = new THREE.Group();
      pNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(pCurve, 8, 0.0048, 0.003, 5), greenStemMat)));
      const lGeo = isPilea
        ? coinGeo
        : getCachedSculptedLeafGeo(0.095 + tier * 0.035, 0.088 + tier * 0.030, 0.20, 0.26, 0.20, 0.0, { cup: 0.14 });
      const lm = setShadowFlags(new THREE.Mesh(lGeo, tier < 0.35 ? mTip : mLeaf), true, true);
      lm.position.set(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach);
      lm.rotation.order = "YXZ";
      lm.rotation.set(0, -ang, isPilea ? -0.18 : (0.32 - tier * 0.22));
      pNode.add(lm);
      addSwayPart(pNode, 0, 0, 0, 0, 0, 0, 0.014);
    }
  } else if (sp.form === "aloe") {
    // True thick sculpted fleshy 3D succulent aloe blades with pale marginal teeth
    const mAloe = getCachedBotanicalMat("aloe_3d_fleshy", pbr.leafAloe, 0xffffff, { clearcoat: 0.30, roughness: 0.34, sheenColor: 0x9cd8a4 });
    const mAloeInner = getCachedBotanicalMat("aloe_3d_inner", pbr.leafAloe, 0xd4f4d0, { clearcoat: 0.32, roughness: 0.32 });
    const cnt = 18;
    for (let i = 0; i < cnt; i++) {
      const ang = i * 2.39996 + (rng() - 0.5) * 0.14;
      const tier = i / (cnt - 1);
      const len = 0.20 + tier * 0.17;
      const wid = 0.056 + tier * 0.018;
      const thick = 0.024 + tier * 0.008;
      const geo = getCachedFleshyLeafGeo(len, wid, thick, -0.06, 0.36, 0.72);
      const m = setShadowFlags(new THREE.Mesh(geo, tier < 0.3 ? mAloeInner : mAloe), true, true);
      const rad = 0.014 + tier * 0.052;
      const pitch = 1.24 - tier * 0.66;
      addSwayPart(m, Math.cos(ang) * rad, soilY, Math.sin(ang) * rad, -ang, pitch, 0, 0.010);
    }
  } else if (sp.form === "snake" || sp.form === "dracaena" || sp.form === "spider") {
    const pack = sp.form === "snake" ? pbr.leafSnake : (sp.form === "dracaena" ? pbr.leafDracaena : pbr.leafSpider);
    const mBlade = getCachedBotanicalMat(`${sp.form}_blade`, pack, 0xffffff, { clearcoat: 0.28, roughness: 0.34 });
    const cnt = sp.form === "snake" ? 13 : (sp.form === "spider" ? 26 : 22);
    if (sp.form === "dracaena") {
      const caneGeo = getCachedPlantGeo("dracaena_cane", () => new THREE.CylinderGeometry(0.023, 0.030, 0.25, 12));
      const cane = setShadowFlags(new THREE.Mesh(caneGeo, trunkMat));
      cane.position.y = soilY + 0.115;
      grp.add(cane);
    }
    const baseRise = sp.form === "dracaena" ? soilY + 0.21 : soilY;
    for (let i = 0; i < cnt; i++) {
      const ang = i * 2.39996 + (rng() - 0.5) * 0.16;
      const tier = i / cnt;
      let len = 0.34 + rng() * 0.10;
      let wid = 0.068;
      let arch = 0.16;
      let droop = 0.22;
      let pitch = 0.85;
      let twist = (rng() - 0.5) * 0.35;
      if (sp.form === "snake") {
        len = 0.38 + (1 - tier) * 0.22;
        wid = 0.090;
        arch = 0.06;
        droop = 0.04;
        pitch = 1.40 - tier * 0.22;
        twist = (i % 2 === 0 ? 1 : -1) * (0.28 + rng() * 0.24);
      } else if (sp.form === "spider") {
        len = 0.28 + tier * 0.10;
        wid = 0.052;
        arch = 0.38;
        droop = 0.58;
        pitch = 1.00 - tier * 0.38;
      } else {
        len = 0.27 + tier * 0.09;
        wid = 0.060;
        arch = 0.28;
        droop = 0.54;
        pitch = 1.08 - tier * 0.64;
      }
      const geo = getCachedSculptedLeafGeo(len, wid, arch, droop, 0.24, twist, { cup: 0.12, tipCurl: 0.15, segsLen: 10, segsW: 4 });
      const m = setShadowFlags(new THREE.Mesh(geo, mBlade), true, true);
      const rad = sp.form === "dracaena" ? 0.014 : 0.02 + tier * 0.062;
      addSwayPart(m, Math.cos(ang) * rad, baseRise, Math.sin(ang) * rad, -ang, pitch, 0, 0.017);
    }
    if (sp.form === "spider") {
      for (let s = 0; s < 3; s++) {
        const sa = s * 2.1 + 0.4;
        const sc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(sa) * 0.04, soilY + 0.04, Math.sin(sa) * 0.04),
          new THREE.Vector3(Math.cos(sa) * 0.21, soilY + 0.17, Math.sin(sa) * 0.21),
          new THREE.Vector3(Math.cos(sa) * 0.29, Math.max(0.15, soilY - 0.04), Math.sin(sa) * 0.29),
        ]);
        grp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(sc, 12, 0.0045, 0.0028, 5), greenStemMat)));
        const tipPt = sc.getPointAt(1);
        for (let b = 0; b < 5; b++) {
          const ba = (b / 5) * Math.PI * 2;
          const bGeo = getCachedSculptedLeafGeo(0.095, 0.024, 0.26, 0.54, 0.16);
          const bm = setShadowFlags(new THREE.Mesh(bGeo, mBlade), true, true);
          addSwayPart(bm, tipPt.x, tipPt.y, tipPt.z, ba, 0.36, 0, 0.024);
        }
      }
    }
  } else if (sp.form === "calathea" || sp.form === "peace_lily" || sp.form === "zz") {
    const isCal = sp.form === "calathea";
    const isLily = sp.form === "peace_lily";
    const pack = isCal ? pbr.leafCalathea : pbr.leafBroad;
    const mLeaf = getCachedBotanicalMat(`${sp.form}_main`, pack, isCal ? 0xffffff : (isLily ? 0x387d45 : 0x2f743a), { clearcoat: 0.36, roughness: 0.30 });

    if (sp.form === "zz") {
      for (let s = 0; s < 7; s++) {
        const sa = (s / 7) * Math.PI * 2 + rng() * 0.3;
        const h = 0.35 + rng() * 0.12;
        const sCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(sa) * 0.02, soilY - 0.01, Math.sin(sa) * 0.02),
          new THREE.Vector3(Math.cos(sa) * 0.06, soilY + h * 0.56, Math.sin(sa) * 0.06),
          new THREE.Vector3(Math.cos(sa) * 0.135, soilY + h, Math.sin(sa) * 0.135),
        ]);
        const rNode = new THREE.Group();
        rNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(sCurve, 10, 0.012, 0.005, 6), greenStemMat)));
        for (let p = 0; p < 7; p++) {
          const pt = sCurve.getPointAt(0.24 + (p / 6) * 0.74);
          const side = p % 2 === 0 ? 1 : -1;
          const lGeo = getCachedSculptedLeafGeo(0.105, 0.068, 0.18, 0.18, 0.22, 0.0, { cup: 0.14 });
          const lm = setShadowFlags(new THREE.Mesh(lGeo, mLeaf), true, true);
          lm.position.copy(pt);
          lm.rotation.order = "YXZ";
          lm.rotation.set(0, -sa + side * 1.15, 0.32);
          rNode.add(lm);
        }
        addSwayPart(rNode, 0, 0, 0, 0, 0, 0, 0.015);
      }
    } else {
      const cnt = isCal ? 15 : 17;
      const calStemMat = isCal
        ? getCachedPlantMat("calathea_stem", () => new THREE.MeshStandardMaterial({ color: 0x703244, roughness: 0.56 }))
        : greenStemMat;
      for (let i = 0; i < cnt; i++) {
        const ang = (i / cnt) * Math.PI * 2 + (rng() - 0.5) * 0.24;
        const tier = i < 6 ? 1 : 0;
        const h = (tier ? 0.23 : 0.13) + rng() * 0.08;
        const reach = (tier ? 0.08 : 0.145) + rng() * 0.05;
        const pCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(ang) * 0.02, soilY - 0.01, Math.sin(ang) * 0.02),
          new THREE.Vector3(Math.cos(ang) * reach * 0.6, soilY + h * 0.65, Math.sin(ang) * reach * 0.6),
          new THREE.Vector3(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach),
        ]);
        const pNode = new THREE.Group();
        pNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(pCurve, 8, 0.0065, 0.004, 6), calStemMat)));
        const lGeo = getCachedSculptedLeafGeo(isCal ? 0.21 : 0.23, isCal ? 0.14 : 0.118, 0.24, 0.38, 0.20, (rng() - 0.5) * 0.22, { cup: 0.12, waveAmp: isCal ? 0.026 : 0.014 });
        const lm = setShadowFlags(new THREE.Mesh(lGeo, mLeaf), true, true);
        lm.position.set(Math.cos(ang) * reach, soilY + h, Math.sin(ang) * reach);
        lm.rotation.order = "YXZ";
        lm.rotation.set(0, -ang, 0.16 - tier * 0.10);
        pNode.add(lm);
        addSwayPart(pNode, 0, 0, 0, 0, 0, 0, 0.016);
      }
      if (isLily) {
        // Sculpted 3D cupped snow-white peace-lily spathe hoods wrapping golden-cream spadix cylinders
        const mSpathe = getCachedBotanicalMat("peace_lily_spathe3d", null, 0xfaf8f2, { roughness: 0.34, clearcoat: 0.24, sheenColor: 0xffffff, subsurfaceColor: 0x323a2c });
        const mSpadix = getCachedPlantMat("peace_lily_spadix", () => new THREE.MeshStandardMaterial({ color: 0xe6cb7a, roughness: 0.72, bumpMap: pbr.terracotta.bumpMap, bumpScale: 0.006 }));
        const hoodGeo = getCachedSculptedLeafGeo(0.135, 0.098, 0.26, 0.08, 0.42, 0.0, { cup: -0.32, tipCurl: 0.18, segsLen: 9, segsW: 6 });
        const spadixGeo = getCachedPlantGeo("peace_lily_spadix_geo", () => new THREE.CylinderGeometry(0.0085, 0.0095, 0.072, 10));
        for (let f = 0; f < 5; f++) {
          const fa = (f / 5) * Math.PI * 2 + 0.42;
          const fh = 0.34 + (f % 2) * 0.075;
          const fr = 0.085;
          const sc = new THREE.CatmullRomCurve3([
            new THREE.Vector3(Math.cos(fa) * 0.02, soilY - 0.01, Math.sin(fa) * 0.02),
            new THREE.Vector3(Math.cos(fa) * fr * 0.65, soilY + fh * 0.65, Math.sin(fa) * fr * 0.65),
            new THREE.Vector3(Math.cos(fa) * fr, soilY + fh, Math.sin(fa) * fr),
          ]);
          const fNode = new THREE.Group();
          fNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(sc, 8, 0.0065, 0.0045, 6), greenStemMat)));
          const hoodGrp = new THREE.Group();
          hoodGrp.position.set(Math.cos(fa) * fr, soilY + fh, Math.sin(fa) * fr);
          hoodGrp.rotation.order = "YXZ";
          hoodGrp.rotation.set(0, -fa, 0.92);
          hoodGrp.add(setShadowFlags(new THREE.Mesh(hoodGeo, mSpathe), true, true));
          const spad = setShadowFlags(new THREE.Mesh(spadixGeo, mSpadix), true, true);
          spad.rotation.z = -Math.PI * 0.5;
          spad.position.set(0.056, 0.026, 0);
          hoodGrp.add(spad);
          fNode.add(hoodGrp);
          addSwayPart(fNode, 0, 0, 0, 0, 0, 0, 0.018);
        }
      }
    }
  } else if (sp.form === "orchid") {
    const mBaseLeaf = getCachedBotanicalMat("orchid_base_leaf", pbr.leafBroad, 0x347440, { clearcoat: 0.34, roughness: 0.32 });
    const mPetal = getCachedBotanicalMat("orchid_petal3d", null, 0xfdf2f8, { roughness: 0.36, clearcoat: 0.22, sheenColor: 0xffcce8, subsurfaceColor: 0x5c2444 });
    const mLip = getCachedBotanicalMat("orchid_lip3d", null, 0xc82274, { roughness: 0.40, clearcoat: 0.26, sheenColor: 0xffd268, subsurfaceColor: 0x540a2a });
    const mCenter = getCachedPlantMat("orchid_center", () => new THREE.MeshStandardMaterial({ color: 0xffd44d, roughness: 0.45 }));
    const mBud = getCachedBotanicalMat("orchid_bud3d", null, 0xe8a4cc, { roughness: 0.38, clearcoat: 0.28 });

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const lGeo = getCachedSculptedLeafGeo(0.20, 0.088, 0.20, 0.32, 0.28, 0.0, { cup: 0.16 });
      const lm = setShadowFlags(new THREE.Mesh(lGeo, mBaseLeaf), true, true);
      addSwayPart(lm, Math.cos(a) * 0.025, soilY, Math.sin(a) * 0.025, -a, 0.44, 0, 0.010);
    }

    const stakeGeo = getCachedPlantGeo("orchid_stake", () => new THREE.CylinderGeometry(0.0045, 0.0058, 0.46, 6));
    const stake = setShadowFlags(new THREE.Mesh(stakeGeo, trunkMat));
    stake.position.set(0.02, soilY + 0.22, -0.02);
    grp.add(stake);

    const budGeo = getCachedPlantGeo("orchid_bud_geo", () => {
      const g = new THREE.SphereGeometry(0.013, 10, 8);
      g.scale(1.0, 1.25, 0.9);
      return g;
    });

    for (let s = 0; s < 2; s++) {
      const sa = s * 2.4 + 0.5;
      const sc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, soilY, 0),
        new THREE.Vector3(Math.cos(sa) * 0.04, soilY + 0.28, Math.sin(sa) * 0.04),
        new THREE.Vector3(Math.cos(sa) * 0.14, soilY + 0.49, Math.sin(sa) * 0.14),
        new THREE.Vector3(Math.cos(sa) * 0.23, soilY + 0.45, Math.sin(sa) * 0.23),
      ]);
      const spGrp = new THREE.Group();
      spGrp.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(sc, 16, 0.0065, 0.0032, 6), greenStemMat)));
      for (let b = 0; b < 4; b++) {
        const pt = sc.getPointAt(0.46 + b * 0.155);
        const bloom = build3DOrchidBloom(mPetal, mLip, mCenter, 1.0 - b * 0.08);
        bloom.position.copy(pt);
        bloom.rotation.order = "YXZ";
        bloom.rotation.set(0.28, -sa + Math.PI * 0.5 + (b % 2 === 0 ? 0.36 : -0.36), 0.12);
        spGrp.add(bloom);
      }
      const budPt = sc.getPointAt(0.98);
      const bud = setShadowFlags(new THREE.Mesh(budGeo, mBud));
      bud.position.copy(budPt);
      spGrp.add(bud);
      addSwayPart(spGrp, 0, 0, 0, 0, 0, 0, 0.020);
    }
  } else if (sp.form === "lavender" || sp.form === "rosemary") {
    const isLav = sp.form === "lavender";
    const mNeedle = getCachedBotanicalMat(`${sp.form}_needle`, pbr.leafNeedle, isLav ? 0xb4cab8 : 0x9ac098, { roughness: 0.62 });
    const cnt = isLav ? 18 : 28;
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + (rng() - 0.5) * 0.28;
      const tier = i / cnt;
      const len = (isLav ? 0.20 : 0.25) + rng() * 0.08;
      const lGeo = getCachedSculptedLeafGeo(len, isLav ? 0.11 : 0.135, 0.16, 0.12, 0.16);
      const lm = setShadowFlags(new THREE.Mesh(lGeo, mNeedle), true, true);
      addSwayPart(lm, Math.cos(a) * (0.02 + tier * 0.055), soilY, Math.sin(a) * (0.02 + tier * 0.055), -a, 1.05 - tier * 0.45, 0, 0.015);
    }
    if (isLav) {
      // Sculpted volumetric 3D lavender bud whorls along tall slender curved stems
      const mBudA = getCachedBotanicalMat("lav_bud_a", null, 0x7b56c4, { roughness: 0.58, sheenColor: 0xd0bcff, subsurfaceColor: 0x361e66 });
      const mBudB = getCachedBotanicalMat("lav_bud_b", null, 0xa27ee2, { roughness: 0.54, sheenColor: 0xe2d4ff, subsurfaceColor: 0x422678 });
      const budGeo = getCachedPlantGeo("lav_bud_unit", () => {
        const g = new THREE.SphereGeometry(0.0082, 7, 6);
        g.scale(0.85, 1.45, 0.85);
        return g;
      });
      for (let s = 0; s < 14; s++) {
        const a = (s / 14) * Math.PI * 2 + rng() * 0.3;
        const h = 0.25 + rng() * 0.12;
        const lean = 0.035 + rng() * 0.055;
        const sc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(lean * 0.45, h * 0.55, 0),
          new THREE.Vector3(lean, h, 0),
        ]);
        const stalk = new THREE.Group();
        stalk.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(sc, 8, 0.0036, 0.0020, 5), greenStemMat)));
        for (let row = 0; row < 6; row++) {
          const rt = 0.58 + (row / 5) * 0.40;
          const pt = sc.getPointAt(rt);
          const budsInRow = row < 4 ? 4 : 3;
          for (let k = 0; k < budsInRow; k++) {
            const ba = (k / budsInRow) * Math.PI * 2 + row * 0.7;
            const bm = setShadowFlags(new THREE.Mesh(budGeo, (row + k) % 2 === 0 ? mBudA : mBudB), true, false);
            bm.position.set(pt.x + Math.cos(ba) * 0.0085, pt.y, pt.z + Math.sin(ba) * 0.0085);
            bm.rotation.z = Math.cos(ba) * 0.25;
            stalk.add(bm);
          }
        }
        addSwayPart(stalk, Math.cos(a) * (0.02 + (s % 3) * 0.026), soilY + 0.01, Math.sin(a) * (0.02 + (s % 3) * 0.026), -a, 0.08 * (s % 3), 0, 0.024);
      }
    }
  } else if (sp.form === "ivy" || sp.form === "pothos" || sp.form === "begonia") {
    const isTrailing = sp.form === "ivy" || sp.form === "pothos";
    const pack = sp.form === "ivy" ? pbr.leafIvy : pbr.leafBroad;
    const tint = sp.form === "pothos" ? 0xd2f09a : (sp.form === "ivy" ? 0xffffff : 0x4c7e52);
    const mLeaf = getCachedBotanicalMat(`${sp.form}_main`, pack, tint, { clearcoat: 0.28, roughness: 0.34 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng() * 0.28;
      const len = 0.125 + rng() * 0.048;
      const lGeo = getCachedSculptedLeafGeo(len, len * 0.96, 0.22, 0.32, 0.18, 0.0, { cup: 0.12 });
      const lm = setShadowFlags(new THREE.Mesh(lGeo, mLeaf), true, true);
      addSwayPart(lm, Math.cos(a) * (0.02 + (i % 3) * 0.042), soilY + 0.02, Math.sin(a) * (0.02 + (i % 3) * 0.042), -a, 0.65 - (i % 3) * 0.22, 0, 0.015);
    }
    if (isTrailing) {
      // 7 lush cascading 3D trailing vines draping organically over the thickened pot rim
      for (let v = 0; v < 7; v++) {
        const va = (v / 7) * Math.PI * 2 + 0.22;
        const dropY = 0.072 + (v % 3) * 0.032;
        const vc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(va) * 0.06, soilY + 0.02, Math.sin(va) * 0.06),
          new THREE.Vector3(Math.cos(va) * (potR + 0.042), potTopY + 0.024, Math.sin(va) * (potR + 0.042)),
          new THREE.Vector3(Math.cos(va) * (potR + 0.072), dropY + 0.055, Math.sin(va) * (potR + 0.072)),
          new THREE.Vector3(Math.cos(va) * (potR + 0.060), dropY, Math.sin(va) * (potR + 0.060)),
        ]);
        const vNode = new THREE.Group();
        vNode.add(setShadowFlags(new THREE.Mesh(makeTaperedStemGeo(vc, 12, 0.0052, 0.0028, 5), greenStemMat)));
        for (let k = 0; k < 5; k++) {
          const pt = vc.getPointAt(0.22 + k * 0.19);
          const lGeo = getCachedSculptedLeafGeo(0.098, 0.094, 0.18, 0.28, 0.16, 0.0, { cup: 0.12 });
          const lm = setShadowFlags(new THREE.Mesh(lGeo, mLeaf), true, true);
          lm.position.copy(pt);
          lm.rotation.order = "YXZ";
          lm.rotation.set(0.36, -va + (k % 2 === 0 ? 0.48 : -0.48), -0.44);
          vNode.add(lm);
        }
        addSwayPart(vNode, 0, 0, 0, 0, 0, 0, 0.020);
      }
    } else {
      const mBloom = getCachedBotanicalMat("begonia_bloom3d", null, 0xe84866, { roughness: 0.44, clearcoat: 0.16, sheenColor: 0xffb6c8, subsurfaceColor: 0x5c1222 });
      const mCtr = getCachedPlantMat("begonia_ctr", () => new THREE.MeshStandardMaterial({ color: 0xffd25a, roughness: 0.50 }));
      for (let f = 0; f < 9; f++) {
        const fa = (f / 9) * Math.PI * 2 + 0.2;
        const fl = build3DRosetteBloom(mBloom, mCtr, 0.036, 2);
        addSwayPart(fl, Math.cos(fa) * (0.045 + (f % 2) * 0.045), soilY + 0.09 + (f % 3) * 0.032, Math.sin(fa) * (0.045 + (f % 2) * 0.045), -fa, 0.24, 0.18, 0.017);
      }
    }
  } else if (sp.form === "bamboo") {
    const culmMat = getCachedPlantMat("bamboo_culm", () => new THREE.MeshPhysicalMaterial({ color: 0x4e8d38, roughness: 0.30, clearcoat: 0.42 }));
    const nodeRingMat = getCachedPlantMat("bamboo_node_ring", () => new THREE.MeshStandardMaterial({ color: 0x7ebe54, roughness: 0.42 }));
    const tieMat = getCachedPlantMat("bamboo_tie", () => new THREE.MeshStandardMaterial({ color: 0xa41c26, roughness: 0.54 }));
    const mBamLeaf = getCachedBotanicalMat("bamboo_leaf", pbr.leafBamboo, 0xffffff, { clearcoat: 0.26, roughness: 0.34 });

    const tieGeo = getCachedPlantGeo("bamboo_tie_geo", () => {
      const g = new THREE.TorusGeometry(0.068, 0.0065, 8, 24);
      g.rotateX(Math.PI / 2);
      return g;
    });
    const tie = setShadowFlags(new THREE.Mesh(tieGeo, tieMat));
    tie.position.y = soilY + 0.16;
    grp.add(tie);

    const ringGeo = getCachedPlantGeo("bamboo_ring_geo", () => {
      const g = new THREE.TorusGeometry(0.021, 0.0038, 6, 14);
      g.rotateX(Math.PI / 2);
      return g;
    });
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const h = 0.35 + (i % 3) * 0.095;
      const px = Math.cos(ang) * 0.046;
      const pz = Math.sin(ang) * 0.046;
      const culmGeo = getCachedPlantGeo(`bamboo_culm_${h.toFixed(3)}`, () => new THREE.CylinderGeometry(0.019, 0.022, h, 10));
      const culm = setShadowFlags(new THREE.Mesh(culmGeo, culmMat));
      culm.position.set(px, soilY + h * 0.48, pz);
      grp.add(culm);

      for (let seg = 1; seg <= 3; seg++) {
        const ring = setShadowFlags(new THREE.Mesh(ringGeo, nodeRingMat));
        ring.position.set(px, soilY + (seg / 3.6) * h, pz);
        grp.add(ring);
      }

      for (let l = 0; l < 5; l++) {
        const la = ang + l * 1.25;
        const lGeo = getCachedSculptedLeafGeo(0.165, 0.118, 0.24, 0.44, 0.18);
        const lm = setShadowFlags(new THREE.Mesh(lGeo, mBamLeaf), true, true);
        addSwayPart(lm, px, soilY + h * (0.74 + (l % 2) * 0.16), pz, -la, 0.45 + rng() * 0.3, 0, 0.019);
      }
    }
  }

  grp.add(makeContactAODisc(null, aoTex, saucerR * 1.15, saucerR * 1.15, 0.85));
  getPropGroundingHelper(grp);
  return { root: grp, speciesId: sp.id };
}

export function buildSpeciesPlantProp(tr, mats, aoTex, speciesId) {
  const sp = resolvePlantSpecies(speciesId);
  const cacheKey = isMobileSanctuaryPBR() ? `${sp.id}_256` : sp.id;
  let proto = _plantAssetCache.prototypes.get(cacheKey);
  if (!proto) {
    const pbr = getCachedPBRTextures();
    proto = buildSpeciesPlantPrototype(pbr, aoTex || getPack("contactAO"), sp);
    _plantAssetCache.prototypes.set(cacheKey, proto);
  }
  return clonePlantPrototype(proto);
}

function buildPlantProp(tr, mats, aoTex) {
  return buildSpeciesPlantProp(tr, mats, aoTex, "fern");
}

export function syncMultiPlants(props3d, plantIds, surfaceId = "desk", customPositions = null, layout = null) {
  if (!props3d || !props3d.nodes || !props3d._tr) return;
  const want = Array.isArray(plantIds)
    ? [...new Set(plantIds.map((id) => resolvePlantSpecies(id).id).filter((id) => PLANT_SPECIES.some((s) => s.id === id) || ["pothos", "palm", "pilea"].includes(id)))].slice(0, 6)
    : [];

  let changed = false;

  const legacyPlant = props3d.nodes.get("plant");
  if (legacyPlant && legacyPlant.grp && legacyPlant.grp.visible) {
    legacyPlant.grp.visible = false;
    changed = true;
  }

  for (const [key, node] of props3d.nodes) {
    if (!key.startsWith("plant_")) continue;
    const spId = key.slice(6);
    if (!want.includes(spId) && node.grp && node.grp.visible) {
      node.grp.visible = false;
      changed = true;
    }
  }

  const isSideTable = surfaceId === "side_table";
  const plantSurfaceScale = isSideTable ? 0.78 : 1.0;
  const plantRadius = isSideTable ? 0.24 : 0.34;
  const slotBank = isSideTable
    ? MULTI_PLANT_SLOTS.side_table
    : ((surfaceId === "on_bed" || surfaceId === "in_hands") ? MULTI_PLANT_SLOTS.flank : MULTI_PLANT_SLOTS.desk);

  const surfaceChanged = props3d._lastPlantSurfaceId !== surfaceId;
  if (surfaceChanged) {
    props3d._lastPlantSurfaceId = surfaceId;
    if (want.length > 0) changed = true;
  }

  want.forEach((spId, idx) => {
    const key = `plant_${spId}`;
    let node = props3d.nodes.get(key);
    const slot = slotBank[idx % slotBank.length];
    const def = {
      id: key,
      nameKey: `sanc_plant_${spId}`,
      r: plantRadius,
      mass: 1.3,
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
      built.grp.scale.setScalar(plantSurfaceScale);
      built.grp.traverse((obj) => {
        if (!obj.userData) obj.userData = {};
        obj.userData.propId = key;
      });
      props3d.group.add(built.grp);
      const phys = makeInitialPhys(slot[0], slot[1], 0, 0);
      node = { ...built, def, phys, _built: true, _plantSlotIdx: idx, _surfaceScale: plantSurfaceScale };
      props3d.nodes.set(key, node);
      changed = true;
    } else {
      if (node._plantSlotIdx !== idx || surfaceChanged || node._surfaceScale !== plantSurfaceScale) {
        node.def = def;
        node._plantSlotIdx = idx;
        node._surfaceScale = plantSurfaceScale;
        node.grp.scale.setScalar(plantSurfaceScale);
        changed = true;
      }
      if (!node.grp.visible) {
        node.grp.visible = true;
        changed = true;
      }
    }
  });

  if (changed) {
    wakePropPhysics(props3d.nodes, 4);
    if (want.length) {
      resetPropLayout(props3d.nodes, surfaceId, customPositions, layout);
    }
  }
}

// ---------------------------------------------------------------------------
// Lazy On-Demand Material Registry (constructs PBR packs ONLY when a prop needs them)
// ---------------------------------------------------------------------------

function createLazyPropMaterials(tr, pbr) {
  const created = Object.create(null);
  const factories = {
    brass: () => {
      const pk = pbr.getPack("brass");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          bumpMap: pk.bumpMap,
          bumpScale: 0.0038,
          metalness: 0.88,
          roughness: 0.34,
        })
      );
    },
    polishedGold: () => {
      const pk = pbr.getPack("brass");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0xe8be62,
          roughnessMap: pk.roughnessMap,
          metalness: 0.94,
          roughness: 0.18,
        })
      );
    },
    felt: () => {
      const pk = pbr.getPack("felt");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          map: pk.map,
          bumpMap: pk.bumpMap,
          bumpScale: 0.006,
          roughness: 0.96,
          metalness: 0.0,
        })
      );
    },
    cork: () => {
      const pk = pbr.getPack("cork");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          bumpMap: pk.bumpMap,
          bumpScale: 0.008,
          metalness: 0.0,
          roughness: 0.90,
        })
      );
    },
    stoneware: () => {
      const pk = pbr.getPack("stoneware");
      return tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xc2b0a0,
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          bumpMap: pk.bumpMap,
          bumpScale: 0.004,
          metalness: 0.04,
          roughness: 0.38,
          clearcoat: 0.45,
          clearcoatRoughness: 0.22,
          emissive: new THREE.Color(0x1e1814),
          emissiveIntensity: 0.22,
        })
      );
    },
    coffeeLiquid: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          map: pbr.getPack("coffeeCrema"),
          roughness: 0.05,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 0.92,
        })
      ),
    porcelain: () => {
      const pk = pbr.getPack("porcelain");
      return tr.mat(
        new THREE.MeshPhysicalMaterial({
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          roughness: 0.16,
          metalness: 0.02,
          clearcoat: 0.78,
          clearcoatRoughness: 0.08,
        })
      );
    },
    teaLiquid: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0x8a3a08,
          emissive: 0x2c1002,
          emissiveIntensity: 0.20,
          transparent: true,
          opacity: 0.84,
          roughness: 0.04,
          metalness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 1.8,
        })
      ),
    beeswax: () => {
      const pk = pbr.getPack("beeswax");
      return tr.mat(
        new THREE.MeshPhysicalMaterial({
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          bumpMap: pk.bumpMap,
          bumpScale: 0.005,
          emissive: 0x663d12,
          emissiveIntensity: 0.18,
          metalness: 0.0,
          roughness: 0.42,
          clearcoat: 0.22,
          clearcoatRoughness: 0.35,
          sheen: 0.25,
          sheenColor: new THREE.Color(0xffd28c),
        })
      );
    },
    wick: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0x161210,
          emissive: 0x551c06,
          emissiveIntensity: 0.40,
          roughness: 0.92,
        })
      ),
    rubyGlass: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xc2121e,
          emissive: 0x9e1018,
          emissiveIntensity: 0.48,
          transparent: true,
          opacity: 0.72,
          roughness: 0.06,
          metalness: 0.10,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 2.0,
        })
      ),
    lampadaOil: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0x5c140a,
          emissive: 0xd93818,
          emissiveIntensity: 0.48,
          roughness: 0.08,
        })
      ),
    emeraldOuter: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0x0b7338,
          emissive: 0x085426,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.86,
          roughness: 0.06,
          metalness: 0.10,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 2.0,
          side: THREE.FrontSide,
        })
      ),
    emeraldInner: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3d0,
          emissive: 0xffd57c,
          emissiveIntensity: 0.95,
          roughness: 0.28,
          side: THREE.BackSide,
        })
      ),
    lampBulb: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xfff6dc,
          emissive: 0xffd888,
          emissiveIntensity: 1.2,
          roughness: 0.16,
          metalness: 0.05,
          clearcoat: 0.8,
          envMapIntensity: 1.6,
        })
      ),
    tortoise: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          map: pbr.getPack("tortoise"),
          roughness: 0.18,
          metalness: 0.04,
          clearcoat: 0.85,
          clearcoatRoughness: 0.10,
        })
      ),
    spectacleLens: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xe6f2fa,
          transparent: true,
          opacity: 0.26,
          roughness: 0.05,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 2.2,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      ),
    walnut: () => {
      const pk = pbr.getPack("walnut");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          map: pk.map,
          roughnessMap: pk.roughnessMap,
          bumpMap: pk.bumpMap,
          bumpScale: 0.005,
          metalness: 0.04,
          roughness: 0.42,
        })
      );
    },
    clearGlass: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xeaf4fb,
          transparent: true,
          opacity: 0.28,
          roughness: 0.05,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 2.2,
          depthWrite: false,
        })
      ),
    watchCrystal: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0xeff7fc,
          transparent: true,
          opacity: 0.24,
          roughness: 0.05,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          reflectivity: 1.0,
          envMapIntensity: 2.2,
          depthWrite: false,
        })
      ),
    sand: () => {
      const pk = pbr.getPack("sand");
      return tr.mat(
        new THREE.MeshStandardMaterial({
          map: pk.map,
          bumpMap: pk.bumpMap,
          bumpScale: 0.005,
          emissive: 0x3b2708,
          emissiveIntensity: 0.08,
          roughness: 0.88,
          metalness: 0.02,
        })
      );
    },
    watchDial: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          map: pbr.getPack("watchDial"),
          roughness: 0.22,
          metalness: 0.02,
        })
      ),
    bluedSteel: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0x162238,
          metalness: 0.85,
          roughness: 0.24,
        })
      ),
    crimsonHand: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0xb01e1c,
          metalness: 0.45,
          roughness: 0.28,
        })
      ),
    indigoInk: () =>
      tr.mat(
        new THREE.MeshPhysicalMaterial({
          color: 0x0a0d22,
          roughness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
        })
      ),
    quillShaft: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          color: 0xeee4cf,
          roughness: 0.42,
          metalness: 0.02,
        })
      ),
    feather: () =>
      tr.mat(
        new THREE.MeshStandardMaterial({
          map: pbr.getPack("feather"),
          alphaTest: 0.28,
          side: THREE.DoubleSide,
          roughness: 0.68,
          metalness: 0.0,
        })
      ),
  };

  const mats = {};
  for (const key of Object.keys(factories)) {
    Object.defineProperty(mats, key, {
      enumerable: true,
      get() {
        if (!created[key]) {
          created[key] = factories[key]();
        }
        return created[key];
      },
    });
  }
  return mats;
}

// ---------------------------------------------------------------------------
// Public API: buildAllDeskProps3D (lazy on-demand prop construction)
// ---------------------------------------------------------------------------

export function buildAllDeskProps3D(enabledIds = null) {
  const tr = createTracker();
  const pbr = getCachedPBRTextures();
  let _cachedAoTex = null;
  const getAoTex = () => _cachedAoTex || (_cachedAoTex = getPack("contactAO"));
  const mats = createLazyPropMaterials(tr, pbr);

  const builders = {
    coffee: () => buildCoffeeProp(tr, mats, getAoTex()),
    tea: () => buildTeaProp(tr, mats, getAoTex()),
    candle: () => buildCandleProp(tr, mats, getAoTex()),
    lampada: () => buildLampadaProp(tr, mats, getAoTex()),
    lamp: () => buildLampProp(tr, mats, getAoTex()),
    spectacles: () => buildSpectaclesProp(tr, mats, getAoTex()),
    hourglass: () => buildHourglassProp(tr, mats, getAoTex()),
    pocket_watch: () => buildPocketWatchProp(tr, mats, getAoTex()),
    inkwell: () => buildInkwellProp(tr, mats, getAoTex()),
    plant: () => buildPlantProp(tr, mats, getAoTex()),
  };

  const group = new THREE.Group();
  group.name = "sanctuary_desk_props_3d";
  const nodes = new Map();
  const lights = { candle: null, lampada: null, lamp: null };

  function ensurePropBuilt(id) {
    const node = nodes.get(id);
    if (!node || node._built) return node || null;
    const builder = builders[id];
    if (!builder) return node;
    const built = builder();
    const shellGrp = node.grp;
    while (built.grp.children.length > 0) {
      shellGrp.add(built.grp.children[0]);
    }
    shellGrp.traverse((obj) => {
      if (!obj.userData) obj.userData = {};
      obj.userData.propId = id;
    });
    for (const k of Object.keys(built)) {
      if (k === "grp") continue;
      node[k] = built[k];
    }
    if (id === "candle") lights.candle = built.light || null;
    if (id === "lampada") lights.lampada = built.light || null;
    if (id === "lamp") lights.lamp = built.light || null;
    node._built = true;
    if (shellGrp.parent !== group) {
      group.add(shellGrp);
    }
    wakePropPhysics(nodes, 4);
    return node;
  }

  for (const def of PROP_DEFS) {
    const startX = def.defaults && def.defaults.desk ? def.defaults.desk[0] : def.x;
    const startZ = def.defaults && def.defaults.desk ? def.defaults.desk[1] : def.z;
    const shellGrp = new THREE.Group();
    shellGrp.name = `prop_${def.id}`;
    shellGrp.userData.propId = def.id;
    shellGrp.position.set(startX, 0, startZ);
    const phys = makeInitialPhys(startX, startZ, 0, 0);
    const node = {
      grp: shellGrp,
      def,
      phys,
      light: null,
      _built: false,
      _litMix: 0,
    };

    let _visible = false;
    Object.defineProperty(shellGrp, "visible", {
      configurable: true,
      enumerable: true,
      get() {
        return _visible;
      },
      set(val) {
        const next = Boolean(val);
        if (next && !node._built) {
          ensurePropBuilt(def.id);
        }
        if (next !== _visible) {
          _visible = next;
          if (!next && node.light) {
            node.light.visible = false;
          }
          wakePropPhysics(nodes, 4);
        }
      },
    });

    nodes.set(def.id, node);
  }

  function syncEnabledProps(enabledSet) {
    const want = enabledSet instanceof Set
      ? enabledSet
      : new Set(Array.isArray(enabledSet) ? enabledSet : []);
    let changed = false;
    for (const [id, node] of nodes) {
      if (id === "plant" || id.startsWith("plant_")) continue;
      const on = want.has(id);
      if (on && !node._built) {
        ensurePropBuilt(id);
        changed = true;
      }
      if (node.grp && node.grp.visible !== on) {
        node.grp.visible = on;
        changed = true;
      }
    }
    if (changed) wakePropPhysics(nodes, 4);
    return changed;
  }

  const controller = {
    group,
    nodes,
    items: nodes,
    lights,
    _tr: tr,
    _mats: mats,
    get _aoTex() {
      return getAoTex();
    },
    ensurePropBuilt,
    syncEnabledProps,
    syncVisibleProps: syncEnabledProps,
    wakePhysics(frames = 4) {
      wakePropPhysics(nodes, frames);
    },
    startDrag() {
      wakePropPhysics(nodes, 4);
    },
    moveDrag() {
      wakePropPhysics(nodes, 4);
    },
    isPhysicsSettled() {
      const st = _physicsStateMap.get(nodes);
      return Boolean(st && st.settled);
    },
    syncMultiPlants(plantIds, surfaceId = "desk", customPositions = null, layout = null) {
      return syncMultiPlants(controller, plantIds, surfaceId, customPositions, layout);
    },
    resetPropLayout(surfaceId = "desk", customPositions = null, layout = null) {
      return resetPropLayout(nodes, surfaceId, customPositions, layout);
    },
    stepPropPhysics(dt = 0.016, layout = null, dragState = null, onBump = null, envDraft = null) {
      return stepPropPhysics(nodes, dt, layout, dragState, onBump, envDraft);
    },
    updateDeskProps3D(t = 0, dt = 0.016, state = null) {
      return updateDeskProps3D(nodes, t, dt, state);
    },
    dispose() {
      tr.dispose();
    },
  };

  if (enabledIds !== null && enabledIds !== undefined) {
    syncEnabledProps(enabledIds);
  }

  return controller;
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
    const baseMaxR = Math.max(0.01, (zone.radius || 0.01) - r);
    const maxR = Number.isFinite(zone.maxCenterR) ? Math.min(zone.maxCenterR, baseMaxR) : baseMaxR;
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
  const minDist = r + (obs.r || 0) + (Number.isFinite(obs.clearance) ? obs.clearance : 0);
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
    node.flameGroup.rotation.z = -p.tiltX * 0.14;
    node.flameGroup.rotation.x = p.tiltZ * 0.14;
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
    node.steamGroup.rotation.z = -p.tiltX * 0.12;
    node.steamGroup.rotation.x = p.tiltZ * 0.12;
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
  _scratchCheckBox.makeEmpty();
  group.traverse((obj) => {
    if (!isSolidMeshForGrounding(obj)) return;
    _scratchTmpBox.setFromObject(obj);
    _scratchCheckBox.union(_scratchTmpBox);
  });
  return _scratchCheckBox.isEmpty() ? 0 : _scratchCheckBox.min.y;
}

function getEffectiveBookBoxForProp(propId, r, baseBox, extraPad = 0) {
  if (!baseBox) return null;
  let padX = extraPad;
  let padMinZ = extraPad;
  let padMaxZ = extraPad;
  const isPlant = propId === "plant" || (typeof propId === "string" && propId.startsWith("plant_"));
  if (isPlant && Number.isFinite(baseBox.plantClearX)) {
    padX = Math.max(padX, Math.max(0, baseBox.plantClearX - r));
  }
  if (propId === "lamp" && Number.isFinite(baseBox.lampClearZ)) {
    padMinZ = Math.max(padMinZ, Math.max(0, baseBox.lampClearZ - r));
  }
  return {
    minX: baseBox.minX - padX,
    maxX: baseBox.maxX + padX,
    minZ: baseBox.minZ - padMinZ,
    maxZ: baseBox.maxZ + padMaxZ,
    surfaceY: baseBox.surfaceY,
  };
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

  for (let pass = 0; pass < 18; pass++) {
    for (let i = 0; i < entries.length; i++) {
      const A = entries[i];
      if (!A.visible) continue;
      for (let j = i + 1; j < entries.length; j++) {
        const B = entries[j];
        if (!B.visible) continue;
        if (A.isDragged || B.isDragged) continue;
        if (Math.abs(A.p.surfaceY - B.p.surfaceY) >= 0.12) continue;
        const minDist = A.r + B.r + 0.22;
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
      if (!E.visible) continue;
      const zone = zones[clamp(E.p.zoneIdx, 0, zones.length - 1)];
      if (bookBox && Math.abs(E.p.surfaceY - (Number.isFinite(bookBox.surfaceY) ? bookBox.surfaceY : 0)) < 0.12) {
        const effBox = getEffectiveBookBoxForProp(E.id, E.r, bookBox, 0.12);
        resolveCircleBox(E.p, E.r, effBox, false);
      }
      for (let k = 0; k < obstacles.length; k++) {
        const obs = obstacles[k];
        if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) continue;
        if (obs.ownerId && obs.ownerId === E.id) continue;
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
  wakePropPhysics(nodes, 2);
}

export function wakePropPhysics(nodes, frames = 2) {
  if (!nodes) return;
  let st = _physicsStateMap.get(nodes);
  if (!st) {
    st = {
      clock: 0,
      bumpTimes: new Map(),
      settled: false,
      wakeFrames: frames,
      lastVisibleSig: "",
      lastLayoutSig: "",
    };
    _physicsStateMap.set(nodes, st);
  } else {
    st.settled = false;
    if (frames > st.wakeFrames) st.wakeFrames = frames;
  }
  nodes._physicsSettled = false;
}

export function stepPropPhysics(nodes, dt = 0.016, layout = null, dragState = null, onBump = null, envDraft = null) {
  if (!nodes) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.05);
  if (safeDt <= 0) return;

  let st = _physicsStateMap.get(nodes);
  if (!st) {
    st = {
      clock: 0,
      bumpTimes: new Map(),
      settled: false,
      wakeFrames: 2,
      lastVisibleSig: "",
      lastLayoutSig: "",
    };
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

  const obs0 = obstacles.length > 0 ? obstacles[0] : null;
  const layoutSig = `${zones.length}:${zones[0] ? (zones[0].id || zones[0].surfaceY || 0) : 0}:${bookBox ? bookBox.minX : 0}:${obstacles.length}:${obs0 ? `${Math.round((obs0.x || 0) * 100)},${Math.round((obs0.z || 0) * 100)}` : ""}`;
  if (layoutSig !== st.lastLayoutSig) {
    st.lastLayoutSig = layoutSig;
    st.settled = false;
    if (st.wakeFrames < 2) st.wakeFrames = 2;
  }

  if (dragId !== null) {
    st.settled = false;
    if (st.wakeFrames < 4) st.wakeFrames = 4;
  }

  const entries = _scratchPhysEntries;
  entries.length = 0;
  let maxSpeedSq = 0;
  let maxLiftY = 0;
  let anySpringActive = false;
  let visibleSig = "";

  for (const [id, node] of nodes) {
    if (!node || !node.def || !node.grp || !node.grp.visible) continue;
    visibleSig += `${id}|`;
    if (!node.phys) {
      const zi = findSupportZoneIndex(node.grp.position.x, node.grp.position.z, zones);
      const sy = Number.isFinite(zones[zi].surfaceY) ? zones[zi].surfaceY : 0;
      node.phys = makeInitialPhys(node.grp.position.x, node.grp.position.z, zi, sy);
      st.settled = false;
    }
    const p = node.phys;
    const spdSq = p.vx * p.vx + p.vz * p.vz;
    if (spdSq > maxSpeedSq) maxSpeedSq = spdSq;
    const ly = typeof p.liftY === "number" ? p.liftY : 0;
    if (ly > maxLiftY) maxLiftY = ly;
    if (!anySpringActive) {
      if (
        Math.abs(p.tiltX) > 1e-4 || Math.abs(p.tiltZ) > 1e-4 ||
        Math.abs(p.tiltVx) > 1e-4 || Math.abs(p.tiltVz) > 1e-4 ||
        Math.abs(p.sloshX) > 1e-4 || Math.abs(p.sloshZ) > 1e-4 ||
        Math.abs(p.sloshVx) > 1e-4 || Math.abs(p.sloshVz) > 1e-4 ||
        Math.abs(p.chainX) > 1e-4 || Math.abs(p.chainZ) > 1e-4 ||
        Math.abs(p.chainVx) > 1e-4 || Math.abs(p.chainVz) > 1e-4
      ) {
        anySpringActive = true;
      }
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

  if (visibleSig !== st.lastVisibleSig) {
    st.lastVisibleSig = visibleSig;
    st.settled = false;
    if (st.wakeFrames < 2) st.wakeFrames = 2;
  }

  if (entries.length === 0) {
    st.settled = true;
    nodes._physicsSettled = true;
    return;
  }

  const needRigidBody = !st.settled || st.wakeFrames > 0 || hasDragTarget || maxSpeedSq >= 1e-6 || maxLiftY > 0.0005;

  const hasEnvDraft = Boolean(
    envDraft && (
      (Number.isFinite(envDraft.gustX) && Math.abs(envDraft.gustX) > 1e-4) ||
      (Number.isFinite(envDraft.gustZ) && Math.abs(envDraft.gustZ) > 1e-4) ||
      (Number.isFinite(envDraft.mouseVx) && Math.abs(envDraft.mouseVx) > 0.05) ||
      (Number.isFinite(envDraft.mouseVz) && Math.abs(envDraft.mouseVz) > 0.05) ||
      (Number.isFinite(envDraft.stormDraft) && Math.abs(envDraft.stormDraft) > 1e-4)
    )
  );

  // Sleep completely (0.00ms) while reading when all props & reactive springs are settled
  if (!needRigidBody && !anySpringActive && !hasEnvDraft) {
    nodes._physicsSettled = true;
    return;
  }

  let hadCollision = false;

  if (needRigidBody) {
    for (let i = 0; i < entries.length; i++) {
      const E = entries[i];
      const p = E.p;
      p.prevVx = p.vx;
      p.prevVz = p.vz;

      if (E.isDragged) {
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
        if (p.vx * p.vx + p.vz * p.vz < 1e-6) {
          p.vx = 0;
          p.vz = 0;
        }
        p.x += p.vx * safeDt;
        p.z += p.vz * safeDt;
      }
    }

    const pairImpacts = _scratchPairImpacts;
    pairImpacts.clear();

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
            hadCollision = true;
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
        const ox = E.p.x;
        const oz = E.p.z;
        if (!E.isDragged && bookBox && Math.abs(E.p.surfaceY - (Number.isFinite(bookBox.surfaceY) ? bookBox.surfaceY : 0)) < 0.12) {
          const effBox = getEffectiveBookBoxForProp(E.id, E.r, bookBox, 0);
          if (resolveCircleBox(E.p, E.r, effBox, true)) hadCollision = true;
        }
        for (let k = 0; k < obstacles.length; k++) {
          const obs = obstacles[k];
          if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.z)) continue;
          if (obs.ownerId && obs.ownerId === E.id) continue;
          if (Math.abs(E.p.surfaceY - (Number.isFinite(obs.surfaceY) ? obs.surfaceY : 0)) < 0.12) {
            if (resolveCircleObstacle(E.p, E.r, obs, true)) hadCollision = true;
          }
        }
        clampToZone(E.p, E.r, zone, true);
        if (Math.abs(E.p.x - ox) > 1e-6 || Math.abs(E.p.z - oz) > 1e-6) {
          hadCollision = true;
        }
      }
    }

    if (typeof onBump === "function" && pairImpacts.size > 0) {
      for (const [key, info] of pairImpacts) {
        const last = st.bumpTimes.get(key) ?? -Infinity;
        if (st.clock - last >= 0.14) {
          st.bumpTimes.set(key, st.clock);
          onBump(info.a, info.b, info.speed);
        }
      }
    }
  }

  const invDt = 1 / Math.max(0.004, safeDt);
  let postMaxSpeedSq = 0;
  let postMaxLiftY = 0;

  for (let i = 0; i < entries.length; i++) {
    const E = entries[i];
    const p = E.p;
    const ax = needRigidBody ? clamp((p.vx - p.prevVx) * invDt, -45, 45) : 0;
    const az = needRigidBody ? clamp((p.vz - p.prevVz) * invDt, -45, 45) : 0;

    const targetTiltXBase = -p.vx * 0.24 - ax * 0.018;
    const targetTiltZBase = -p.vz * 0.24 - az * 0.018;
    let draftX = 0;
    let draftZ = 0;
    const isPlant = E.id === "plant" || E.id.startsWith("plant_");
    if (envDraft && (E.id === "candle" || E.id === "lampada" || E.id === "coffee" || E.id === "tea" || isPlant)) {
      if (Number.isFinite(envDraft.gustX)) draftX += envDraft.gustX * (E.id === "candle" || E.id === "lampada" ? 0.65 : 0.45);
      if (Number.isFinite(envDraft.gustZ)) draftZ += envDraft.gustZ * (E.id === "candle" || E.id === "lampada" ? 0.65 : 0.45);
      if (Number.isFinite(envDraft.mouseX) && Number.isFinite(envDraft.mouseZ) && Number.isFinite(envDraft.mouseVx) && Number.isFinite(envDraft.mouseVz)) {
        const md = Math.hypot(p.x - envDraft.mouseX, p.z - envDraft.mouseZ);
        if (md < 1.55) {
          const w = Math.pow(1.0 - md / 1.55, 1.6) * 0.48;
          draftX += envDraft.mouseVx * w;
          draftZ += envDraft.mouseVz * w;
        }
      }
      if (Number.isFinite(envDraft.stormDraft)) {
        draftX += envDraft.stormDraft * (isPlant ? 0.22 : 0.14);
      }
    }
    const targetTiltX = clamp(targetTiltXBase + draftX, -0.95, 0.95);
    const targetTiltZ = clamp(targetTiltZBase + draftZ, -0.95, 0.95);
    p.tiltVx += ((targetTiltX - p.tiltX) * 62.0 - p.tiltVx * 7.2) * safeDt;
    p.tiltVz += ((targetTiltZ - p.tiltZ) * 62.0 - p.tiltVz * 7.2) * safeDt;
    p.tiltX = clamp(p.tiltX + p.tiltVx * safeDt, -1.0, 1.0);
    p.tiltZ = clamp(p.tiltZ + p.tiltVz * safeDt, -1.0, 1.0);
    if (Math.abs(targetTiltX) < 1e-5 && Math.abs(p.tiltX) < 1e-4 && Math.abs(p.tiltVx) < 1e-4) {
      p.tiltX = 0;
      p.tiltVx = 0;
    }
    if (Math.abs(targetTiltZ) < 1e-5 && Math.abs(p.tiltZ) < 1e-4 && Math.abs(p.tiltVz) < 1e-4) {
      p.tiltZ = 0;
      p.tiltVz = 0;
    }
    p.airSpeed = Math.hypot(p.tiltX, p.tiltZ);

    const sloshTargetZ = clamp(-ax * 0.0065 - p.vx * 0.018, -0.14, 0.14);
    const sloshTargetX = clamp(az * 0.0065 + p.vz * 0.018, -0.14, 0.14);
    p.sloshVz += ((sloshTargetZ - p.sloshZ) * 48.0 - p.sloshVz * 4.6) * safeDt;
    p.sloshVx += ((sloshTargetX - p.sloshX) * 48.0 - p.sloshVx * 4.6) * safeDt;
    p.sloshZ = clamp(p.sloshZ + p.sloshVz * safeDt, -0.14, 0.14);
    p.sloshX = clamp(p.sloshX + p.sloshVx * safeDt, -0.14, 0.14);
    if (Math.abs(sloshTargetZ) < 1e-5 && Math.abs(p.sloshZ) < 1e-4 && Math.abs(p.sloshVz) < 1e-4) {
      p.sloshZ = 0;
      p.sloshVz = 0;
    }
    if (Math.abs(sloshTargetX) < 1e-5 && Math.abs(p.sloshX) < 1e-4 && Math.abs(p.sloshVx) < 1e-4) {
      p.sloshX = 0;
      p.sloshVx = 0;
    }

    const chainTargetZ = clamp(-ax * 0.022 - p.vx * 0.06, -0.55, 0.55);
    const chainTargetX = clamp(az * 0.022 + p.vz * 0.06, -0.55, 0.55);
    p.chainVz += ((chainTargetZ - p.chainZ) * 36.0 - p.chainVz * 3.2) * safeDt;
    p.chainVx += ((chainTargetX - p.chainX) * 36.0 - p.chainVx * 3.2) * safeDt;
    p.chainZ = clamp(p.chainZ + p.chainVz * safeDt, -0.55, 0.55);
    p.chainX = clamp(p.chainX + p.chainVx * safeDt, -0.55, 0.55);
    if (Math.abs(chainTargetZ) < 1e-5 && Math.abs(p.chainZ) < 1e-4 && Math.abs(p.chainVz) < 1e-4) {
      p.chainZ = 0;
      p.chainVz = 0;
    }
    if (Math.abs(chainTargetX) < 1e-5 && Math.abs(p.chainX) < 1e-4 && Math.abs(p.chainVx) < 1e-4) {
      p.chainX = 0;
      p.chainVx = 0;
    }

    if (needRigidBody) {
      const targetLift = E.isDragged ? 0.78 : 0.0;
      p.liftY = typeof p.liftY === "number" ? p.liftY : 0.0;
      p.liftY += (targetLift - p.liftY) * (1.0 - Math.exp(-safeDt * 14.0));
      if (!E.isDragged && p.liftY < 0.003) p.liftY = 0.0;
      E.node.grp.position.set(p.x, p.surfaceY + p.liftY, p.z);
      const sSq = p.vx * p.vx + p.vz * p.vz;
      if (sSq > postMaxSpeedSq) postMaxSpeedSq = sSq;
      if (p.liftY > postMaxLiftY) postMaxLiftY = p.liftY;
    }
    applyNodeMotionFX(E.node, p);
  }

  if (needRigidBody) {
    if (st.wakeFrames > 0) st.wakeFrames -= 1;
    st.settled = !hasDragTarget && !hadCollision && st.wakeFrames <= 0 && postMaxSpeedSq < 1e-6 && postMaxLiftY <= 0.0005;
    nodes._physicsSettled = st.settled;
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
      if (obs.ownerId && obs.ownerId === A.id) continue;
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
      const baseMaxR = (zn.radius || 0) - A.r;
      const maxR = Number.isFinite(zn.maxCenterR) ? Math.min(zn.maxCenterR, baseMaxR) : baseMaxR;
      if (d > maxR + 0.015) {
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
  const lightEase = 1.0 - Math.exp(-safeDt * 9.5);

  const watchNode = nodes.get("pocket_watch");
  if (watchNode && watchNode.watchHands && watchNode.grp.visible) {
    const localMs = Date.now() - _TZ_OFFSET_MS;
    const daySec = (((localMs % 86400000) + 86400000) % 86400000) * 0.001;
    const nowSec = daySec % 60;
    const nowMin = (daySec / 60) % 60;
    const nowHr = (daySec / 3600) % 12;
    watchNode.watchHands.hour.rotation.y = -(nowHr / 12) * Math.PI * 2;
    watchNode.watchHands.minute.rotation.y = -(nowMin / 60) * Math.PI * 2;
    watchNode.watchHands.second.rotation.y = -(nowSec / 60) * Math.PI * 2;
  }

  const fireScale = state && typeof state.fireScale === "number" ? clamp(state.fireScale, 0.2, 2.0) : 1.0;

  for (const [id, node] of nodes) {
    if (!node || !node.grp || !node.grp.visible) continue;

    if (node.flameMats) {
      for (let i = 0; i < node.flameMats.length; i++) {
        node.flameMats[i].uniforms.uTime.value = time;
      }
    }
    if (node.light) {
      const ps = (state && state.propStates) || {};
      if (id === "candle") {
        const lit = ps.candle_lit !== false;
        const tgt = lit ? 1.0 : 0.0;
        node._litMix = typeof node._litMix === "number" ? node._litMix + (tgt - node._litMix) * lightEase : tgt;
        const mix = node._litMix;
        const vis = mix > 0.015;
        if (node.flameGroup) {
          node.flameGroup.visible = vis;
          if (vis) node.flameGroup.scale.setScalar(0.35 + 0.65 * mix);
        }
        if (node.bloom && node.bloom.sprite) node.bloom.sprite.visible = vis;
        if (node.wickEmber) node.wickEmber.visible = vis;
        node.light.visible = mix > 0.004;
        // Smooth organic low-pass flame breathing (0.9..2.8 Hz, zero jitter/strobe)
        const flick =
          Math.sin(time * 1.15) * 0.075 +
          Math.sin(time * 2.05 + 1.2) * 0.045 +
          Math.sin(time * 2.85 + 2.5) * 0.025;
        const airBoost = node.phys ? Math.min(0.24, node.phys.airSpeed * 0.22) : 0;
        node.light.intensity = mix * (1.55 + flick * 0.52) * fireScale;
        if (vis && node.bloom) {
          node.bloom.mat.opacity = clamp((0.26 + flick * 0.06 + airBoost * 0.10) * Math.min(1.3, fireScale) * mix, 0.0, 0.42);
          const sc = node.bloom.baseScale * (0.65 + 0.35 * mix) * (1.0 + flick * 0.08 + airBoost * 0.12);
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
          node.waxMat.emissiveIntensity = mix * (0.30 + flick * 0.14) * Math.min(1.3, fireScale);
        }
        if (node.waxPoolMat) {
          node.waxPoolMat.emissiveIntensity = mix * (0.48 + flick * 0.18) * Math.min(1.3, fireScale);
        }
      } else if (id === "lampada") {
        const lit = ps.lampada_lit !== false;
        const tgt = lit ? 1.0 : 0.0;
        node._litMix = typeof node._litMix === "number" ? node._litMix + (tgt - node._litMix) * lightEase : tgt;
        const mix = node._litMix;
        const vis = mix > 0.015;
        if (node.flameGroup) {
          node.flameGroup.visible = vis;
          if (vis) node.flameGroup.scale.setScalar(0.35 + 0.65 * mix);
        }
        if (node.bloom && node.bloom.sprite) node.bloom.sprite.visible = vis;
        node.light.visible = mix > 0.004;
        const flick =
          Math.sin(time * 1.05 + 0.8) * 0.065 +
          Math.sin(time * 2.15 + 2.9) * 0.038;
        node.light.intensity = mix * (1.45 + flick * 0.55) * fireScale;
        if (vis && node.bloom) {
          node.bloom.mat.opacity = clamp((0.24 + flick * 0.05) * Math.min(1.3, fireScale) * mix, 0.0, 0.38);
          const sc = node.bloom.baseScale * (0.65 + 0.35 * mix) * (1.0 + flick * 0.07);
          node.bloom.sprite.scale.set(sc, sc, 1);
        }
      } else if (id === "lamp") {
        const lampOn = !(state && state.lampOn === false) && !(state && typeof state.lampScale === "number" && state.lampScale <= 0.02);
        const lScale = state && typeof state.lampScale === "number" ? clamp(state.lampScale, 0.2, 2.0) : 1.0;
        const tgt = lampOn ? 1.0 : 0.0;
        node._litMix = typeof node._litMix === "number" ? node._litMix + (tgt - node._litMix) * lightEase : tgt;
        const mix = node._litMix;
        node.light.visible = mix > 0.004;
        const hum = mix * Math.sin(time * 1.4) * 0.03;
        node.light.intensity = mix * (2.15 + hum) * lScale;
        if (node.lampMats) {
          // Hard-capped emissives under ACES Filmic tonemapping to prevent white blowout
          const emScale = mix * Math.min(1.3, lScale);
          node.lampMats.emeraldOuter.emissiveIntensity = Math.min(0.45, 0.42 * emScale);
          node.lampMats.emeraldInner.emissiveIntensity = Math.min(0.95, 0.88 * emScale);
          node.lampMats.lampBulb.emissiveIntensity = Math.min(1.2, 1.12 * emScale);
          if (node.lampMats.lampFilament) {
            node.lampMats.lampFilament.emissiveIntensity = Math.min(2.2, 2.05 * emScale);
          }
        }
      }
    }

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
    // Gentle liquid thermal ripple shimmer on coffee & tea meniscus
    if (node.liquidMesh && (!node.phys || Math.hypot(node.phys.vx, node.phys.vz) < 0.05)) {
      node.liquidMesh.rotation.z = Math.sin(time * 2.1 + (id === "coffee" ? 0.4 : 1.9)) * 0.004;
      node.liquidMesh.rotation.x = Math.cos(time * 1.7 + (id === "coffee" ? 0.8 : 2.5)) * 0.004;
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

    // Botanical foliage gentle breeze/micro-sway + inertial bend from dragging
    if (node.fernFronds) {
      const tx = node.phys ? node.phys.tiltX : 0;
      const tz = node.phys ? node.phys.tiltZ : 0;
      const windGain = state && typeof state.windStrength === "number" ? clamp(state.windStrength, 0.4, 2.6) : 1.0;
      const waterBoost = (state && typeof state.waterPulse === "number" && state.waterPulse > 0) ? state.waterPulse : 0;
      const baseScale = (typeof node._surfaceScale === "number" && node._surfaceScale > 0) ? node._surfaceScale : 1.0;
      const wScale = baseScale * (1.0 + waterBoost * 0.06 * Math.sin(time * 9.0));
      node.grp.scale.set(wScale, baseScale * (1.0 + waterBoost * 0.08), wScale);
      const globalGust = 0.78 + 0.22 * Math.sin(time * 0.42 + (node.phys ? node.phys.x * 0.5 : 0));
      for (let i = 0; i < node.fernFronds.length; i++) {
        const f = node.fernFronds[i];
        const ang = f.pivot.rotation.y;
        const radial = Math.cos(ang) * tx + Math.sin(ang) * tz;
        const lateral = -Math.sin(ang) * tx + Math.cos(ang) * tz;
        const swayZ = (Math.sin(time * 1.12 + f.phase) + 0.34 * Math.sin(time * 2.18 + f.phase * 1.7)) * f.amp * windGain * globalGust;
        const swayX = (Math.cos(time * 0.86 + f.phase * 1.3) + 0.28 * Math.sin(time * 1.74 + f.phase * 0.8)) * (f.amp * 0.68 * windGain * globalGust);
        f.pivot.rotation.z = f.baseZ + swayZ - radial * 0.28;
        f.pivot.rotation.x = f.baseX + swayX + lateral * 0.22;
      }
    }
  }
}
