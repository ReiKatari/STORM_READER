/* STORM READER - PC-Only Photorealistic 3D Open Book & Study Reading Room (Stages 2-4)
 * Real user book content + real embedded illustrations (/api/book/{id}/content & /res/...)
 * Real user covers (/api/cover-hd/{id}) + sewn/glued binding + new/aged wear + dust jacket
 * 8 paper stocks with authentic verso bleed-through + physics curved page-flip + paper audio
 * Smooth zoom + optical brass magnifier + persistent pen/pencil/highlighter/eraser annotations
 * 4 studio reading surfaces, 5 seating postures (incl. live rocking chair), 10 toggleable props,
 * living animated pets, and Look-Out-the-Window outdoor weather (rain/storm/hail/snow/sun)!
 */
import * as THREE from "/vendor/three.module.min.js";
import { SanctuaryPetRig, PET_BREEDS } from "/sanctuary_pets.js";

const PAGE_W = 1024;
const PAGE_H = 1440;
const BOOK_PW = 2.04;
const BOOK_PH = 2.86;
const MARGIN_TOP = 112;
const MARGIN_BOT = 96;
const MARGIN_INNER = 108;
const MARGIN_OUTER = 92;
const SAFE_W = PAGE_W - MARGIN_INNER - MARGIN_OUTER; // 824px
const SAFE_H = PAGE_H - MARGIN_TOP - MARGIN_BOT;     // 1232px
const SURFACE_Z = -0.35;
const CAM_FOV = 34;

const INTERIORS = [
  { id: "walnut_study", nameKey: "sanc_int_walnut", roomKey: "walnut", wall: "#2c1f17", wood: "#4a2c1a", brass: "#c19448", tint: "#d8c4ae" },
  { id: "scandi_oak", nameKey: "sanc_int_scandi", roomKey: "scandi", wall: "#dfd9ce", wood: "#c39b6e", brass: "#b69458", tint: "#f2ece2" },
  { id: "gothic_castle", nameKey: "sanc_int_gothic", roomKey: "gothic", wall: "#56585b", wood: "#3a291f", brass: "#9f8754", tint: "#c8cdd6" },
  { id: "pine_cabin", nameKey: "sanc_int_cabin", roomKey: "walnut", wall: "#5c3c24", wood: "#8c572b", brass: "#cda155", tint: "#e6c9a2" },
  { id: "victorian_velvet", nameKey: "sanc_int_victorian", roomKey: "victorian", wall: "#642630", wood: "#4a2518", brass: "#d0a856", tint: "#e2bfb6" },
  { id: "botanical_emerald", nameKey: "sanc_int_botanical", roomKey: "victorian", wall: "#1e4235", wood: "#4f321c", brass: "#cca454", tint: "#bfd2c4" },
  { id: "ivory_loft", nameKey: "sanc_int_loft", roomKey: "scandi", wall: "#ebe9e4", wood: "#8f8a82", brass: "#b69c6e", tint: "#edece8" },
  { id: "midnight_observatory", nameKey: "sanc_int_observatory", roomKey: "gothic", wall: "#202e4a", wood: "#282e44", brass: "#cca050", tint: "#b7c6de" },
  { id: "autumn_manor", nameKey: "sanc_int_autumn", roomKey: "walnut", wall: "#5a3222", wood: "#6c3f24", brass: "#d49a4c", tint: "#e8c49a" },
  { id: "moonlit_salon", nameKey: "sanc_int_moonlit", roomKey: "victorian", wall: "#2a3346", wood: "#36333a", brass: "#bfc6d4", tint: "#c4d0e4" },
];

const SEATING_OPTIONS = [
  { id: "chair", nameKey: "sanc_seat_chair", camZ: 6.72, tiltX: -0.02, rockAmp: 0, drift: 0.008 },
  { id: "armchair", nameKey: "sanc_seat_armchair", camZ: 6.86, tiltX: -0.04, rockAmp: 0, drift: 0.015 },
  { id: "rocking_chair", nameKey: "sanc_seat_rocking", camZ: 6.92, tiltX: -0.05, rockAmp: 0.024, drift: 0.016 },
  { id: "sofa", nameKey: "sanc_seat_sofa", camZ: 6.96, tiltX: -0.04, rockAmp: 0, drift: 0.014 },
  { id: "bed", nameKey: "sanc_seat_bed", camZ: 6.82, tiltX: -0.06, rockAmp: 0, drift: 0.020 },
];

const SURFACE_OPTIONS = [
  { id: "desk", nameKey: "sanc_surf_desk", plate: "surf_desk.jpg", nrm: "surf_desk_nrm.jpg", bookY: -0.08, bookScale: 1.0, tilt: 0.04 },
  { id: "side_table", nameKey: "sanc_surf_sidetable", plate: "surf_sidetable.jpg", nrm: "surf_sidetable_nrm.jpg", bookY: -0.10, bookScale: 0.96, tilt: 0.05 },
  { id: "on_bed", nameKey: "sanc_surf_bed", plate: "surf_bed.jpg", nrm: "surf_bed_nrm.jpg", bookY: -0.12, bookScale: 0.98, tilt: 0.08 },
  { id: "in_hands", nameKey: "sanc_surf_hands", plate: "surf_lap.jpg", nrm: "surf_lap_nrm.jpg", bookY: -0.02, bookScale: 1.05, tilt: 0.14 },
];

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

const PROP_DEFS = [
  { id: "coffee", file: "prop_coffee.png", nameKey: "sanc_prop_coffee", x: -2.92, y: -0.34, z: 0.14, size: 1.04, fx: "steam", group: "drink" },
  { id: "tea", file: "prop_tea.png", nameKey: "sanc_prop_tea", x: -2.92, y: -0.32, z: 0.14, size: 0.98, fx: "steam", group: "drink" },
  { id: "candle", file: "prop_candle.png", nameKey: "sanc_prop_candle", x: -2.84, y: 0.72, z: 0.18, size: 0.98, fx: "flame" },
  { id: "lampada", file: "prop_lampada.png", nameKey: "sanc_prop_lampada", x: -2.82, y: 0.72, z: 0.18, size: 1.04, fx: "ruby_flame" },
  { id: "lamp", file: "prop_lamp.png", nameKey: "sanc_prop_lamp", x: -3.52, y: 1.06, z: 0.22, size: 1.40, fx: "lamp" },
  { id: "spectacles", file: "prop_spectacles.png", nameKey: "sanc_prop_specs", x: -2.90, y: -1.16, z: 0.08, size: 0.96 },
  { id: "hourglass", file: "prop_hourglass.png", nameKey: "sanc_prop_hourglass", x: 3.00, y: 0.96, z: 0.16, size: 1.06, fx: "sand" },
  { id: "pocket_watch", file: "prop_watch.png", nameKey: "sanc_prop_watch", x: 2.86, y: 0.02, z: 0.10, size: 0.88, fx: "watch" },
  { id: "inkwell", file: "prop_inkwell.png", nameKey: "sanc_prop_inkwell", x: 3.48, y: 0.22, z: 0.12, size: 0.96 },
  { id: "plant", file: "prop_plant.png", nameKey: "sanc_prop_plant", x: 3.58, y: 1.12, z: 0.14, size: 1.08 },
];

const PEN_COLORS = ["#24180e", "#111827", "#1e3a8a", "#991b1b", "#14532d"];
const MARKER_COLORS = ["#fde047", "#f9a8d4", "#86efac", "#93c5fd", "#fdba74"];

// ==================== GLSL SHADERS ====================

const SURFACE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SURFACE_FRAG = `
uniform sampler2D uMap;
uniform sampler2D uNormal;
uniform vec3 uTint;
uniform float uLightGain;
uniform float uLampOn;
uniform vec3 uLampColor;
uniform float uFireOn;
uniform float uFireFlicker;
uniform float uCandleAmt;
uniform vec2 uCandlePos;
uniform vec3 uCandleColor;
uniform vec3 uWinColor;
uniform float uWinAmt;
uniform float uLightning;
varying vec2 vUv;

void main() {
  vec3 albedo = texture2D(uMap, vUv).rgb * uTint;
  vec3 nrm = normalize(texture2D(uNormal, vUv).xyz * 2.0 - 1.0);

  vec3 base = albedo * (0.24 + 0.42 * uLightGain);

  // Window wash coming from upper-left
  vec3 lWin = normalize(vec3(-0.72, 0.48, 0.56));
  float dWin = max(0.0, dot(nrm, lWin));
  float winGrad = smoothstep(0.95, 0.0, vUv.x) * 0.72 + 0.28;
  base += albedo * uWinColor * (dWin * 0.55 + 0.35) * uWinAmt * winGrad;

  // Lightning flash from left window
  if (uLightning > 0.01) {
    base += albedo * vec3(0.75, 0.86, 1.0) * (0.45 + 0.55 * winGrad) * uLightning * 0.72;
  }

  // Banker's lamp warm pool (upper-left quadrant)
  if (uLampOn > 0.01) {
    float dl = length((vUv - vec2(0.18, 0.68)) * vec2(1.0, 1.35));
    float att = smoothstep(0.68, 0.0, dl);
    vec3 lDir = normalize(vec3(0.18 - vUv.x, 0.68 - vUv.y, 0.32));
    base += albedo * uLampColor * att * (0.52 + 0.58 * max(0.0, dot(nrm, lDir))) * uLampOn * 0.92;
  }

  // Live candle / lampada flicker pool (luminance-guarded so cream linen stays natural!)
  float aLum = dot(albedo, vec3(0.299, 0.587, 0.114));
  float warmScale = mix(1.0, 0.42, smoothstep(0.38, 0.78, aLum));
  if (uCandleAmt > 0.01) {
    float dc = length((vUv - uCandlePos) * vec2(1.0, 1.25));
    float att = smoothstep(0.48, 0.0, dc);
    base += albedo * uCandleColor * att * uCandleAmt * warmScale * (0.65 + 0.18 * uFireFlicker);
  }

  // Distant warm fireplace hearth wash from right edge
  if (uFireOn > 0.01) {
    float df = length((vUv - vec2(1.02, 0.58)) * vec2(0.85, 1.05));
    float att = smoothstep(0.78, 0.0, df);
    base += albedo * vec3(1.0, 0.62, 0.28) * att * warmScale * (0.34 + 0.14 * uFireFlicker) * uFireOn;
  }

  // Subtle soft vignette focusing gaze on the open book
  float vig = smoothstep(0.98, 0.32, length((vUv - vec2(0.5, 0.48)) * vec2(0.96, 1.12)));
  base *= mix(0.64, 1.06, vig);

  gl_FragColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}
`;

const BOOK_PAGE_VERT = `
uniform float uSide; // -1.0 left, +1.0 right
uniform float uArch;
uniform float uLift;
varying vec2 vUv;
varying vec3 vNorm;
varying float vGutter;

void main() {
  vUv = uv;
  vec3 p = position;
  // s = 0 at binding spine gutter, 1 at outer page edge
  float s = uSide < 0.0 ? (1.0 - uv.x) : uv.x;
  float dome = sin(pow(s, 0.72) * 3.14159265) * uArch * 0.52
             + (1.0 - exp(-s * 5.2)) * uArch * 0.36;
  p.z += dome + uLift * s * 0.06;

  // Approximate analytical slope derivative for realistic paper shading
  float ds = 0.01;
  float s2 = min(1.0, s + ds);
  float d2 = sin(pow(s2, 0.72) * 3.14159265) * uArch * 0.52
           + (1.0 - exp(-s2 * 5.2)) * uArch * 0.36;
  float slope = ((d2 - dome) / ds) / 2.04 * (uSide < 0.0 ? -1.0 : 1.0);
  vNorm = normalize(vec3(-slope, 0.0, 1.0));
  vGutter = s;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const BOOK_PAGE_FRAG = `
uniform sampler2D uPageTex;
uniform sampler2D uBleedTex;
uniform sampler2D uPaperTex;
uniform float uHasPaperTex;
uniform float uHasBleed;
uniform float uBleedAmt;
uniform float uAged;
uniform float uSide;
uniform float uLightGain;
uniform vec3 uWinColor;
uniform float uWinAmt;
uniform vec3 uWarmColor;
uniform float uWarmAmt;
uniform float uFireFlicker;
uniform float uLightning;
uniform float uFlipShadow;
uniform float uGutterAO;
uniform float uDarkInk;
varying vec2 vUv;
varying vec3 vNorm;
varying float vGutter;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 pageCol = texture2D(uPageTex, vUv).rgb;

  // Subtle physical paper grain texture blend
  if (uHasPaperTex > 0.5) {
    vec3 grain = texture2D(uPaperTex, vUv * vec2(1.0, 1.0)).rgb;
    float gLum = dot(grain, vec3(0.299, 0.587, 0.114));
    pageCol *= mix(vec3(1.0), clamp(grain / max(0.35, gLum) * (0.94 + gLum * 0.12), 0.72, 1.12), 0.42);
  } else {
    float n = hash21(floor(vUv * vec2(620.0, 860.0)));
    pageCol *= (0.975 + 0.04 * n);
  }

  // Authentic verso bleed-through (mirrored reverse page faint ghosting!)
  if (uHasBleed > 0.5 && uBleedAmt > 0.005) {
    vec2 revUv = vec2(1.0 - vUv.x, vUv.y);
    float revLum = dot(texture2D(uBleedTex, revUv).rgb, vec3(0.299, 0.587, 0.114));
    float ghost = smoothstep(0.84, 0.25, revLum);
    pageCol = mix(pageCol, pageCol * vec3(0.84, 0.80, 0.74), ghost * uBleedAmt);
  }

  // Aged book patina: soft warm ivory-sepia margins + organic circular foxing specks (zero blocky squares!)
  if (uAged > 0.01 && uDarkInk < 0.5) {
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float edgeWear = (1.0 - smoothstep(0.0, 0.20, edgeDist));
    pageCol = mix(pageCol, pageCol * vec3(0.96, 0.90, 0.78), (0.24 + 0.42 * edgeWear) * uAged);
    // Smooth organic multi-scale soft foxing dots
    vec2 fCell = vUv * vec2(26.0, 36.0);
    vec2 fId = floor(fCell);
    vec2 fLocal = fract(fCell) - vec2(0.5);
    float rnd = hash21(fId);
    float rnd2 = hash21(fId + vec2(13.7, 7.1));
    vec2 center = vec2(rnd - 0.5, rnd2 - 0.5) * 0.48;
    float dotMask = smoothstep(0.28, 0.04, length(fLocal - center)) * step(0.90, rnd) * smoothstep(0.05, 0.45, edgeWear);
    pageCol = mix(pageCol, vec3(0.62, 0.46, 0.28), dotMask * 0.28 * uAged);
    float mottle = hash21(vec2(sin(vUv.x * 12.0), cos(vUv.y * 16.0)));
    pageCol *= (1.0 - 0.03 * mottle * edgeWear * uAged);
  }

  // Soft curved binding gutter shadow
  float gutter = smoothstep(0.0, 0.145, vGutter);
  float gShade = mix(1.0 - uGutterAO, 1.0, pow(gutter, 0.65));

  // Optional sweeping shadow cast by the turning leaf
  float fSh = 1.0 - uFlipShadow * (1.0 - smoothstep(0.0, 0.48, vGutter)) * 0.42;

  // Dynamic room lighting matching curved paper normals
  vec3 lLeft = normalize(vec3(-0.55, 0.36, 0.85));
  vec3 lRight = normalize(vec3(0.58, 0.28, 0.82));
  float ndlL = max(0.0, dot(vNorm, lLeft));
  float ndlR = max(0.0, dot(vNorm, lRight));

  vec3 lightCol = vec3(0.68 + 0.28 * uLightGain)
    + uWinColor * (ndlL * 0.26 * uWinAmt)
    + uWarmColor * ((ndlL * 0.14 + ndlR * 0.24) * uWarmAmt * (0.9 + 0.12 * uFireFlicker))
    + vec3(0.75, 0.85, 1.0) * (uLightning * 0.32);

  // Subtle rim highlight along crest of curved page arch
  float crest = exp(-pow((vGutter - 0.34) * 3.8, 2.0)) * 0.045 * (uDarkInk > 0.5 ? 0.3 : 1.0);
  vec3 col = pageCol * clamp(lightCol, vec3(0.45), vec3(1.24)) * gShade * fSh + vec3(crest);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const FLAME_FRAG = `
uniform float uTime;
uniform float uRuby;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 uv = vUv;
  float sway = sin(uTime * 5.2) * 0.055 + sin(uTime * 11.7) * 0.025;
  float dx = (uv.x - 0.5 - sway * uv.y) * mix(2.2, 4.4, uv.y);
  float dy = (uv.y - 0.14) * 1.3;
  float n = noise(vec2(uv.x * 4.5, uv.y * 5.0 - uTime * 6.2));
  float shape = 1.0 - smoothstep(0.08, 0.42, length(vec2(dx, dy - 0.25)) - n * 0.14 * uv.y);
  float core = 1.0 - smoothstep(0.0, 0.22, length(vec2(dx * 1.5, dy - 0.16)));
  vec3 outerC = uRuby > 0.5 ? vec3(1.0, 0.24, 0.06) : vec3(1.0, 0.48, 0.08);
  vec3 midC = uRuby > 0.5 ? vec3(1.0, 0.62, 0.20) : vec3(1.0, 0.84, 0.34);
  vec3 col = mix(outerC, midC, clamp(shape * 1.15, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.98, 0.88), core * 0.92);
  float halo = exp(-pow(length((uv - vec2(0.5, 0.36)) * vec2(1.7, 1.35)) * 2.5, 2.0)) * 0.45;
  vec3 haloCol = uRuby > 0.5 ? vec3(1.0, 0.18, 0.12) : vec3(1.0, 0.62, 0.22);
  float a = max(shape * smoothstep(0.02, 0.14, uv.y) * (1.0 - smoothstep(0.82, 0.99, uv.y)), halo);
  gl_FragColor = vec4(mix(haloCol, col, shape), a * 0.96);
}
`;

const STEAM_FRAG = `
uniform float uTime;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 uv = vUv;
  float drift = sin(uv.y * 5.0 - uTime * 1.4) * 0.09 * uv.y;
  float n1 = noise(vec2((uv.x + drift) * 4.2, uv.y * 3.6 - uTime * 0.68));
  float n2 = noise(vec2((uv.x - drift * 0.7) * 6.5, uv.y * 5.2 - uTime * 0.92));
  float envX = 1.0 - smoothstep(0.06, 0.46, abs(uv.x - 0.5 + drift));
  float envY = smoothstep(0.02, 0.24, uv.y) * (1.0 - smoothstep(0.55, 0.98, uv.y));
  float wisp = smoothstep(0.32, 0.78, n1 * 0.6 + n2 * 0.4) * envX * envY;
  gl_FragColor = vec4(vec3(0.96, 0.94, 0.90), wisp * 0.34);
}
`;

const OUTDOOR_WIN_FRAG = `
uniform sampler2D uMap;
uniform float uTime;
uniform float uMode; // 0 warm/sun, 1 rain, 2 storm, 3 snow, 4 night, 5 hail
uniform float uIntensity;
uniform float uLightning;
varying vec2 vUv;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec3 bg = texture2D(uMap, vUv).rgb;
  // Color grade per weather
  if (uMode > 1.5 && uMode < 2.5) bg *= vec3(0.46, 0.52, 0.64);
  else if (uMode > 0.5 && uMode < 1.5) bg *= vec3(0.68, 0.74, 0.84);
  else if (uMode > 3.5 && uMode < 4.5) bg *= vec3(0.24, 0.30, 0.48);
  else if (uMode > 4.5) bg *= vec3(0.56, 0.64, 0.74);

  // Subtle falling streaks / flakes / hail pellets inside window view
  if (uMode > 0.5 && uMode < 2.5) {
    // Rain / storm streaks
    vec2 ruv = vUv * vec2(26.0, 6.0);
    ruv.x += ruv.y * 0.25;
    ruv.y += uTime * (uMode > 1.5 ? 6.5 : 4.2);
    float id = hash21(floor(ruv));
    vec2 f = fract(ruv);
    float drop = smoothstep(0.08, 0.0, abs(f.x - id)) * smoothstep(0.0, 0.35, f.y) * smoothstep(1.0, 0.55, f.y);
    bg += vec3(0.76, 0.86, 1.0) * drop * uIntensity * 0.55;
  } else if (uMode > 2.5 && uMode < 3.5) {
    // Snowflakes
    for (int k = 0; k < 2; k++) {
      float sc = k == 0 ? 18.0 : 30.0;
      vec2 suv = vUv * sc;
      suv.x += sin(uTime * 0.6 + float(k) * 2.0 + suv.y * 0.4) * 0.35;
      suv.y += uTime * (k == 0 ? 1.8 : 1.1);
      float id = hash21(floor(suv) + float(k) * 19.0);
      if (id > 0.48) {
        vec2 f = fract(suv) - vec2(0.5);
        float fl = smoothstep(0.18, 0.04, length(f));
        bg += vec3(0.95, 0.97, 1.0) * fl * uIntensity * 0.75;
      }
    }
  } else if (uMode > 4.5) {
    // Realistic multi-layer hail ice pellets with randomized positions, sizes & slanted speed streaks!
    for (int k = 0; k < 2; k++) {
      float densityX = k == 0 ? 18.0 : 28.0;
      float densityY = k == 0 ? 10.0 : 15.0;
      float spd = k == 0 ? 7.4 : 5.2;
      vec2 huv = vUv * vec2(densityX, densityY);
      huv.x += huv.y * 0.24;
      huv.y += uTime * spd;
      vec2 cid = floor(huv);
      float r1 = hash21(cid + float(k) * 31.7);
      float r2 = hash21(cid * 1.7 + float(k) * 11.3);
      if (r1 > (k == 0 ? 0.54 : 0.62)) {
        vec2 f = fract(huv) - vec2(0.5);
        vec2 off = vec2(r2 - 0.5, fract(r1 * 7.3) - 0.5) * 0.62;
        vec2 d = (f - off) * vec2(1.9, 0.72);
        float sz = mix(0.07, 0.16, fract(r1 * 13.1));
        float pel = smoothstep(sz, sz * 0.22, length(d));
        float tail = smoothstep(0.04, 0.0, abs(d.x)) * smoothstep(0.45, 0.0, abs(d.y - 0.16));
        vec3 iceCol = k == 0 ? vec3(0.92, 0.97, 1.0) : vec3(0.76, 0.86, 0.96);
        bg += iceCol * (pel * 0.88 + tail * 0.24) * uIntensity;
      }
    }
    // Delicate frosted condensation along window pane edges
    float edgeFx = smoothstep(0.28, 0.0, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    bg = mix(bg, bg + vec3(0.14, 0.18, 0.24), edgeFx * 0.42);
  }

  // Lightning flash
  if (uLightning > 0.01) {
    bg = mix(bg, vec3(0.90, 0.94, 1.0), clamp(uLightning * 0.78, 0.0, 0.85));
  }

  // Crisp 100%-opaque beveled dark-walnut leaded window muntin bars (zero hail/rain/snow ever drawn over frame!)
  float mx = min(abs(vUv.x - 0.33), min(abs(vUv.x - 0.66), min(vUv.x, 1.0 - vUv.x)));
  float my = min(abs(vUv.y - 0.34), min(abs(vUv.y - 0.68), min(vUv.y, 1.0 - vUv.y)));
  float frameDist = min(mx, my);
  float outerDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float frame = smoothstep(0.015, 0.011, frameDist);
  float outer = smoothstep(0.032, 0.025, outerDist);
  float barMask = max(frame, outer);
  // Subtle wood highlight bevel on frame edge facing glass
  float bevel = smoothstep(0.018, 0.014, frameDist) * (1.0 - smoothstep(0.011, 0.008, frameDist));
  vec3 woodBase = vec3(0.09, 0.062, 0.044) + vec3(0.06, 0.04, 0.025) * bevel;
  bg = mix(bg, woodBase, barMask);

  gl_FragColor = vec4(clamp(bg, 0.0, 1.0), 1.0);
}
`;

// ==================== HIGH-DPI REAL BOOK PAGINATOR ====================

class BookCanvasPaginator {
  constructor(book, content, paperDef, fontSize, onAsyncAsset) {
    this.book = book;
    this.content = content;
    this.paperDef = paperDef;
    this.fontSize = Math.max(14, Math.min(28, Number(fontSize) || 18));
    this.onAsyncAsset = onAsyncAsset;
    this.pages = []; // array of page descriptors
    this.imgCache = new Map();
    this.coverImg = null;
    this._loadCover();
    this.paginate();
  }

  _loadCover() {
    if (!this.book || !this.book.has_cover) return;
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
      // Split absurdly long unspaced tokens cleanly so text NEVER overflows page edge!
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
          // If paragraph contains inline images, split cleanly around them!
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

  paginate() {
    this.pages = [];
    // Opening Spread: Page 0 = decorative bookplate/endpaper, Page 1 = Real Book Cover Plate!
    this.pages.push({ type: "endpaper", chIdx: 0, chTitle: this.book.title || "" });
    this.pages.push({ type: "cover_plate", chIdx: 0, chTitle: this.book.title || "" });

    const mode = this.content && this.content.mode;
    if (mode === "pdf" && this.content.raw_url) {
      this._initPdf(this.content.raw_url);
      const totalPdf = Math.max(2, Number(this.content.total_pages) || 2);
      for (let i = 1; i <= totalPdf; i++) {
        this.pages.push({ type: "pdf", pdfPage: i, chIdx: 0, chTitle: `${i} / ${totalPdf}` });
      }
      if (this.pages.length % 2 === 1) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
      return;
    }
    if (mode === "comic") {
      const cpages = (this.content.comic_pages || []);
      for (let i = 0; i < cpages.length; i++) {
        this.pages.push({
          type: "comic",
          src: cpages[i].url,
          chIdx: 0,
          chTitle: `${i + 1} / ${cpages.length}`,
        });
      }
      if (this.pages.length % 2 === 1) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
      return;
    }

    const chs = (this.content && this.content.chapters) || [];
    const ctx = this._measureCtx();
    const scale = this.fontSize / 18.0;
    const bodySz = Math.round(27 * scale);
    const bodyLH = Math.round(bodySz * 1.48);
    const paraGap = Math.round(bodySz * 0.28);
    const indentPx = 38;
    const maxY = SAFE_H;

    for (let ci = 0; ci < chs.length; ci++) {
      const ch = chs[ci];
      const chTitle = ch.title || `${ci + 1}`;
      const blocks = this._extractBlocks(ch.html);
      if (!blocks.length) continue;

      let curItems = [];
      let y = 0;
      const flushPage = () => {
        if (curItems.length) {
          this.pages.push({ type: "flow", chIdx: ci, chTitle, items: curItems });
          curItems = [];
          y = 0;
        }
      };

      // Start each new chapter cleanly on a new page (except if previous chapter had zero pages)
      if (ci > 0 && curItems.length > 0) flushPage();

      // Add chapter title header if first block isn't already a matching heading
      const firstIsH = blocks[0] && blocks[0].type === "h";
      if (!firstIsH && chTitle && chTitle !== this.book.title) {
        const hSz = Math.round(38 * Math.min(1.2, scale));
        ctx.font = `700 ${hSz}px Georgia, 'Times New Roman', serif`;
        const hLines = this._wrapLines(ctx, chTitle, SAFE_W - 20, 0);
        curItems.push({ kind: "heading", lines: hLines, size: hSz, lh: Math.round(hSz * 1.25), y: 26 });
        y = 26 + hLines.length * Math.round(hSz * 1.25) + 36;
      }

      for (const blk of blocks) {
        if (blk.type === "hr") {
          if (y + 52 > maxY) flushPage();
          curItems.push({ kind: "hr", y: y + 20 });
          y += 52;
        } else if (blk.type === "h") {
          const hSz = Math.round((blk.level <= 2 ? 38 : 31) * Math.min(1.2, scale));
          const hLH = Math.round(hSz * 1.24);
          ctx.font = `700 ${hSz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W - 12, 0);
          const need = lines.length * hLH + 36;
          if (y > 80 && y + need + bodyLH * 2 > maxY) flushPage();
          curItems.push({ kind: "heading", lines, size: hSz, lh: hLH, y: y + 18 });
          y += 18 + lines.length * hLH + 26;
        } else if (blk.type === "quote") {
          const qSz = Math.round(bodySz * 0.94);
          const qLH = Math.round(qSz * 1.44);
          ctx.font = `italic 400 ${qSz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W - 88, 0);
          for (let li = 0; li < lines.length; li++) {
            if (y + qLH > maxY) flushPage();
            curItems.push({ kind: "quote_line", line: lines[li], size: qSz, lh: qLH, y, isFirst: li === 0, isLast: li === lines.length - 1 });
            y += qLH;
          }
          y += paraGap + 14;
        } else if (blk.type === "img") {
          this._getImg(blk.src);
          const capSz = Math.round(21 * Math.min(1.1, scale));
          ctx.font = `400 ${capSz}px Georgia, 'Times New Roman', serif`;
          const capLines = blk.caption ? this._wrapLines(ctx, blk.caption, SAFE_W - 60, 0) : [];
          const capH = capLines.length ? capLines.length * Math.round(capSz * 1.32) + 18 : 0;
          const slotH = 430;
          const totalH = slotH + capH + 34;
          if (y > 24 && y + totalH > maxY) flushPage();
          curItems.push({
            kind: "img",
            src: blk.src,
            slotH: Math.min(slotH, Math.max(240, maxY - y - capH - 36)),
            capLines,
            capSize: capSz,
            capLH: Math.round(capSz * 1.32),
            y: y + 14,
          });
          y += 14 + Math.min(slotH, Math.max(240, maxY - y - capH - 36)) + capH + 26;
        } else {
          ctx.font = `400 ${bodySz}px Georgia, 'Times New Roman', serif`;
          const lines = this._wrapLines(ctx, blk.text, SAFE_W, indentPx);
          for (let li = 0; li < lines.length; li++) {
            if (y + bodyLH > maxY) flushPage();
            curItems.push({ kind: "line", line: lines[li], size: bodySz, lh: bodyLH, y });
            y += bodyLH;
          }
          y += paraGap;
        }
      }
      flushPage();
    }

    if (this.pages.length < 4) {
      while (this.pages.length < 4) this.pages.push({ type: "blank", chIdx: 0, chTitle: "" });
    }
    if (this.pages.length % 2 === 1) {
      this.pages.push({ type: "blank", chIdx: Math.max(0, chs.length - 1), chTitle: "" });
    }
  }

  _initPdf(url) {
    if (this._pdfLoading) return;
    this._pdfLoading = true;
    this._pdfDoc = null;
    this._pdfCache = new Map();
    import("/vendor/pdf.min.mjs").then(async (pdfjs) => {
      try {
        if (pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
        this._pdfDoc = await pdfjs.getDocument({ url }).promise;
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      } catch (_e) {}
    }).catch(() => {});
  }

  _getPdfPage(n) {
    if (!this._pdfDoc) return null;
    if (!this._pdfCache) this._pdfCache = new Map();
    if (this._pdfCache.has(n)) return this._pdfCache.get(n);
    const rec = { cv: document.createElement("canvas"), loaded: false };
    this._pdfCache.set(n, rec);
    this._pdfDoc.getPage(n).then(async (pg) => {
      try {
        const vp0 = pg.getViewport({ scale: 1.0 });
        const sc = Math.min((PAGE_W - 72) / vp0.width, (PAGE_H - 120) / vp0.height);
        const vp = pg.getViewport({ scale: sc });
        rec.cv.width = Math.max(1, Math.round(vp.width));
        rec.cv.height = Math.max(1, Math.round(vp.height));
        await pg.render({ canvasContext: rec.cv.getContext("2d"), viewport: vp }).promise;
        rec.loaded = true;
        if (this.onAsyncAsset) this.onAsyncAsset(-1);
      } catch (_e) {}
    }).catch(() => {});
    return rec;
  }

  getChapterStartPage(chIdx) {
    const idx = this.pages.findIndex((p) => p.type === "flow" && p.chIdx === chIdx);
    return idx >= 0 ? idx : 2;
  }

  renderPageToCanvas(pageIdx, canvas, side, sketches) {
    if (!canvas) return;
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const g = canvas.getContext("2d");
    const pd = this.paperDef;

    // 1. Clean warm paper background
    g.fillStyle = pd.bg;
    g.fillRect(0, 0, PAGE_W, PAGE_H);

    const p = this.pages[pageIdx];
    if (!p || p.type === "blank") {
      this._drawRunningFooter(g, pageIdx, side);
      return;
    }

    const leftX = side === "left" ? MARGIN_OUTER : MARGIN_INNER;

    if (p.type === "endpaper") {
      // Subtle classic ex-libris bookplate frame
      g.strokeStyle = pd.ink;
      g.globalAlpha = 0.22;
      g.lineWidth = 3;
      g.strokeRect(leftX + 90, 320, SAFE_W - 180, 740);
      g.lineWidth = 1.2;
      g.strokeRect(leftX + 104, 334, SAFE_W - 208, 712);
      g.globalAlpha = 0.65;
      g.fillStyle = pd.ink;
      g.textAlign = "center";
      g.font = "700 26px Georgia, 'Times New Roman', serif";
      g.fillText("STORM READER", leftX + SAFE_W * 0.5, 620);
      g.font = "italic 400 24px Georgia, 'Times New Roman', serif";
      g.globalAlpha = 0.45;
      const auth = (this.book.authors || []).join(", ");
      if (auth) g.fillText(auth.slice(0, 48), leftX + SAFE_W * 0.5, 676);
      g.globalAlpha = 1;
      return;
    }

    if (p.type === "cover_plate") {
      // REAL book cover displayed crisply inside classic printed title frame!
      const boxX = leftX + 66;
      const boxW = SAFE_W - 132;
      const boxY = 148;
      const boxH = 880;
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
        g.shadowBlur = 22;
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
      g.font = "700 36px Georgia, 'Times New Roman', serif";
      const tLines = this._wrapLines(g, this.book.title || "", SAFE_W - 60, 0).slice(0, 3);
      let ty = 1096;
      for (const ln of tLines) {
        g.fillText(ln.words.join(" "), leftX + SAFE_W * 0.5, ty);
        ty += 46;
      }
      const auth = (this.book.authors || []).join(", ");
      if (auth) {
        g.font = "italic 400 26px Georgia, 'Times New Roman', serif";
        g.globalAlpha = 0.72;
        g.fillText(auth.slice(0, 60), leftX + SAFE_W * 0.5, ty + 16);
        g.globalAlpha = 1;
      }
      return;
    }

    if (p.type === "pdf") {
      const rec = this._getPdfPage(p.pdfPage);
      if (rec && rec.loaded) {
        g.drawImage(rec.cv, (PAGE_W - rec.cv.width) * 0.5, (PAGE_H - rec.cv.height) * 0.5);
      }
      this._drawRunningFooter(g, pageIdx, side);
      this._drawSketches(g, sketches);
      return;
    }

    if (p.type === "comic") {
      const rec = this._getImg(p.src);
      if (rec && rec.loaded) {
        const iw = rec.img.naturalWidth || 1;
        const ih = rec.img.naturalHeight || 1;
        const sc = Math.min((PAGE_W - 48) / iw, (PAGE_H - 96) / ih);
        const dw = iw * sc, dh = ih * sc;
        g.drawImage(rec.img, (PAGE_W - dw) * 0.5, (PAGE_H - dh) * 0.5, dw, dh);
      }
      this._drawRunningFooter(g, pageIdx, side);
      this._drawSketches(g, sketches);
      return;
    }

    // Running header matching reference book spread (`<num>  <Title>` | `<Chapter>  <num>`) with full safe width!
    g.fillStyle = pd.ink;
    g.globalAlpha = 0.62;
    g.font = "400 20px Georgia, 'Times New Roman', serif";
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
    const hdrMaxW = SAFE_W - 140;
    if (side === "left") {
      g.textAlign = "left";
      g.fillText(dispNum, leftX, 74);
      g.textAlign = "center";
      g.fillText(fitHeader(this.book.title || "", hdrMaxW), leftX + SAFE_W * 0.5, 74);
    } else {
      g.textAlign = "center";
      g.fillText(fitHeader(p.chTitle || this.book.title || "", hdrMaxW), leftX + SAFE_W * 0.5, 74);
      g.textAlign = "right";
      g.fillText(dispNum, leftX + SAFE_W, 74);
    }
    g.globalAlpha = 1;

    // Render structured content blocks strictly inside safe margins!
    g.save();
    g.beginPath();
    g.rect(leftX - 8, MARGIN_TOP - 8, SAFE_W + 16, SAFE_H + 22);
    g.clip();
    g.fillStyle = pd.ink;
    g.textBaseline = "top";

    for (const it of p.items || []) {
      const py = MARGIN_TOP + it.y;
      if (it.kind === "hr") {
        g.globalAlpha = 0.35;
        g.textAlign = "center";
        g.font = "400 24px Georgia, serif";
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
        g.fillRect(leftX + 18, py - 2, 3, it.lh + 2);
        g.font = `italic 400 ${it.size}px Georgia, 'Times New Roman', serif`;
        g.textAlign = "left";
        g.fillText(it.line.words.join(" "), leftX + 42, py);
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
          if (gap > 0 && gap < 38) {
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
        const boxW = SAFE_W - 44;
        const boxH = it.slotH;
        const boxX = leftX + 22;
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
            g.fillText(ln.words.join(" "), leftX + SAFE_W * 0.5, py + boxH + 16 + idx * it.capLH);
          });
          g.globalAlpha = 1;
        }
      }
    }
    g.restore();

    // Persistent user pen/pencil/highlighter annotations curving with the 3D page!
    this._drawSketches(g, sketches);
  }

  _drawRunningFooter(g, pageIdx, side) {
    if (pageIdx <= 1) return;
    g.fillStyle = this.paperDef.ink;
    g.globalAlpha = 0.42;
    g.font = "400 19px Georgia, serif";
    g.textAlign = "center";
    g.fillText(String(pageIdx - 1), PAGE_W * 0.5, PAGE_H - 46);
    g.globalAlpha = 1;
  }

  _drawSketches(g, strokes) {
    if (!Array.isArray(strokes) || !strokes.length) return;
    g.save();
    for (const s of strokes) {
      const pts = s.pts || [];
      if (pts.length < 2) continue;
      g.beginPath();
      g.lineCap = "round";
      g.lineJoin = "round";
      if (s.tool === "highlighter" || s.tool === "highlighter2") {
        g.globalCompositeOperation = "multiply";
        g.globalAlpha = 0.44;
        g.strokeStyle = s.color || "#fde047";
        g.lineWidth = (s.width || 24) * 1.1;
      } else if (s.tool === "pencil") {
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 0.72;
        g.strokeStyle = s.color || "#3b3530";
        g.lineWidth = s.width || 3.4;
      } else {
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 0.94;
        g.strokeStyle = s.color || "#24180e";
        g.lineWidth = s.width || 4.0;
      }
      g.moveTo(pts[0][0] * PAGE_W, pts[0][1] * PAGE_H);
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const cur = pts[i];
        const mx = (prev[0] + cur[0]) * 0.5 * PAGE_W;
        const my = (prev[1] + cur[1]) * 0.5 * PAGE_H;
        g.quadraticCurveTo(prev[0] * PAGE_W, prev[1] * PAGE_H, mx, my);
      }
      const last = pts[pts.length - 1];
      g.lineTo(last[0] * PAGE_W, last[1] * PAGE_H);
      g.stroke();
    }
    g.restore();
  }
}

// ==================== 3D OPEN BOOK ENGINE ====================

class SanctuaryBookEngine {
  constructor() {
    this.active = false;
    this.container = null;
    this.app = null;
    this.book = null;
    this.content = null;
    this.settings = {};
    this.meta = null;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.rafId = 0;
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.texCache = new Map();
    this.paperTexCache = new Map();
    this.roomEnv = null;
    this.coverTex = null;

    this.surfaceMesh = null;
    this.surfaceMat = null;
    this.bookRoot = null;
    this.pageLeftMesh = null;
    this.pageRightMesh = null;
    this.turningGroup = null;
    this.turningMesh = null;
    this.turningFrontMat = null;
    this.turningBackMat = null;
    this.stackL = null;
    this.stackR = null;
    this.boardL = null;
    this.boardR = null;
    this.jacketFlapL = null;
    this.jacketFlapR = null;
    this.headbandTop = null;
    this.headbandBot = null;

    this.canvasL = document.createElement("canvas");
    this.canvasR = document.createElement("canvas");
    this.canvasTurnF = document.createElement("canvas");
    this.canvasTurnB = document.createElement("canvas");
    this.texL = null;
    this.texR = null;
    this.texTurnF = null;
    this.texTurnB = null;

    this.paginator = null;
    this.spreadLeftIdx = 0; // even index: left page = spreadLeftIdx, right page = spreadLeftIdx + 1
    this.flipAnim = null;   // { dir: +1|-1, t: 0..1, target: 0|1, dragging: bool }

    this.sketches = {};     // { "p_0": [ { tool, color, width, pts } ] }
    this.undoStack = [];
    this.redoStack = [];
    this.activeTool = "cursor"; // cursor | pen | pencil | highlighter | highlighter2 | eraser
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

    this.openPopover = null; // null | "book" | "seat" | "props" | "atmo" | "pet" | "toc"
    this.viewMode = "book";  // "book" | "window"
    this.windowGroup = null;
    this.outdoorMat = null;

    this.propsGroup = null;
    this.propNodes = new Map();
    this.watchHands = null;
    this.hourglassFlipped = false;
    this.petRig = null;
    this.mouseNdc = new THREE.Vector2(0, 0);
    this.raycaster = new THREE.Raycaster();
    this.lightningFlash = 0;
    this.lightningTimer = 4.5;
    this.rockPhase = 0;
    this.readyPromise = Promise.resolve();
    this.onBackToShelf = null;
  }

  isActive() { return this.active; }
  whenReady() { return this.readyPromise; }

  t(key) {
    return this.app ? this.app.t(key) : key;
  }

  esc(s) {
    return this.app ? this.app.esc(s) : String(s ?? "");
  }

  getInteriorDef() {
    const id = this.settings.interior || "walnut_study";
    return INTERIORS.find((x) => x.id === id) || INTERIORS[0];
  }

  getSeatDef() {
    const id = this.settings.seating || "armchair";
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
    this.active = true;
    this.container = container;
    this.app = app;
    this.book = book;
    this.onBackToShelf = typeof opts.onBack === "function" ? opts.onBack : null;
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
      desk_items: ["coffee", "candle", "pocket_watch", "spectacles"],
      pet_enabled: true,
      pet_species: "cat",
      pet_breed: "ginger_tabby",
      pet_color: "",
    }, (app && app.state && app.state.settings && app.state.settings.sanctuary) || {});

    this.zoom = Math.max(0.55, Math.min(2.2, Number(this.settings.book_zoom) || 1.0));
    this.panX = 0;
    this.panY = 0;
    this.viewMode = "book";
    this.openPopover = null;
    this.activeTool = "cursor";
    this.magnifierOn = false;

    container.innerHTML = `<div class="sanc-book-canvas" id="sancBookHost"></div>
      <div class="sanc-mag-lens hidden" id="sancMagLens"><canvas width="210" height="210"></canvas></div>
      <div class="sanctuary-hud-layer" id="sancBookHud"></div>`;
    this.host = container.querySelector("#sancBookHost");
    this.hudLayer = container.querySelector("#sancBookHud");
    this.magEl = container.querySelector("#sancMagLens");
    this.magCanvas = this.magEl ? this.magEl.querySelector("canvas") : null;

    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
    } catch (_e) {
      container.innerHTML = `<div class="sanc-fallback">${this.esc(this.t("sanc_webgl_missing"))}</div>`;
      return;
    }
    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight - 40);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#140f0c");
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, w / h, 0.1, 40);
    this.camera.position.set(0, 0, this.getSeatDef().camZ);

    this.clock.start();
    this.bindEvents(this.renderer.domElement);
    this.renderHud();

    this.readyPromise = this._bootAsync(book, opts).catch((err) => {
      console.error("SanctuaryBook boot error:", err);
    });
    this._loop();
  }

  async _bootAsync(book, opts) {
    // Load metadata, real book content, saved sketches, real cover, and surface plate in parallel!
    const [metaRes, contentRes, sketchRes] = await Promise.all([
      fetch("/sanctuary/tex/props_pets_meta.json").then((r) => r.ok ? r.json() : {}).catch(() => ({})),
      fetch(`/api/book/${encodeURIComponent(book.id)}/content`).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(`/api/book/${encodeURIComponent(book.id)}/sketches`).then((r) => r.ok ? r.json() : {}).catch(() => ({})),
    ]);
    if (!this.active) return;

    this.meta = metaRes || {};
    this.content = contentRes || { mode: "reflow", chapters: [{ index: 0, title: book.title || "", html: "<p></p>" }] };
    this.sketches = (sketchRes && typeof sketchRes === "object") ? sketchRes : {};

    await Promise.all([
      this._ensureSurfacePlate(this.getSurfDef()),
      this._loadRealCoverTex(book),
      this._loadPaperTex(this.getPaperDef()),
      this._loadOutdoorTex(this._outdoorFile(this.settings.light_window)),
    ]);
    if (!this.active) return;

    this._buildSurfaceMesh();
    this._buildWindowOverlay();
    this._buildBookRig();
    this._buildPropsLayer();
    this._buildPetRig();

    // Paginate real book content & jump to reading progress (or explicit startSpread)
    this.paginator = new BookCanvasPaginator(
      book,
      this.content,
      this.getPaperDef(),
      this.settings.book_font_size,
      () => { if (this.active) this._refreshSpreadTextures(); }
    );

    if (typeof opts.startSpread === "number") {
      this.spreadLeftIdx = Math.max(0, Math.min(this.paginator.pages.length - 2, opts.startSpread - (opts.startSpread % 2)));
    } else if (book.progress > 0.02 && this.paginator.pages.length > 2) {
      const approx = Math.floor(book.progress * this.paginator.pages.length);
      this.spreadLeftIdx = Math.max(0, Math.min(this.paginator.pages.length - 2, approx - (approx % 2)));
    } else {
      // Open cleanly on Cover Plate spread (0-1) or first text spread if requested
      this.spreadLeftIdx = opts.openText ? 2 : 0;
    }

    this._refreshSpreadTextures();
    this._syncBookStyle();
    this._applyLighting();
    this._syncAudio(false);
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playBookOpen();
    this.renderHud();
  }

  _loadTex(url) {
    if (this.texCache.has(url)) return this.texCache.get(url);
    const loader = new THREE.TextureLoader();
    const p = new Promise((resolve) => {
      loader.load(url, (tx) => {
        tx.colorSpace = THREE.SRGBColorSpace;
        tx.minFilter = THREE.LinearMipmapLinearFilter;
        tx.magFilter = THREE.LinearFilter;
        tx.anisotropy = 4;
        resolve(tx);
      }, undefined, () => resolve(null));
    });
    this.texCache.set(url, p);
    return p;
  }

  _loadLinearTex(url) {
    const key = "lin:" + url;
    if (this.texCache.has(key)) return this.texCache.get(key);
    const loader = new THREE.TextureLoader();
    const p = new Promise((resolve) => {
      loader.load(url, (tx) => {
        tx.colorSpace = THREE.NoColorSpace;
        tx.minFilter = THREE.LinearFilter;
        tx.magFilter = THREE.LinearFilter;
        resolve(tx);
      }, undefined, () => resolve(null));
    });
    this.texCache.set(key, p);
    return p;
  }

  async _ensureSurfacePlate(sd) {
    const [alb, nrm] = await Promise.all([
      this._loadTex(`/sanctuary/tex/${sd.plate}`),
      this._loadLinearTex(`/sanctuary/tex/${sd.nrm}`),
    ]);
    this.curSurfAlb = alb;
    this.curSurfNrm = nrm;
  }

  async _loadRealCoverTex(book) {
    if (!book || !book.has_cover) { this.coverTex = null; return; }
    let tx = await this._loadTex(`/api/cover-hd/${encodeURIComponent(book.id)}`);
    if (!tx) tx = await this._loadTex(`/api/cover/${encodeURIComponent(book.id)}`);
    this.coverTex = tx;
  }

  async _loadPaperTex(pd) {
    if (!pd || !pd.tex) { this.curPaperTex = null; return; }
    this.curPaperTex = await this._loadTex(pd.tex);
  }

  _outdoorFile(mode) {
    if (mode === "snow") return "out_winter_snow.jpg";
    if (mode === "rain" || mode === "storm" || mode === "hail" || mode === "night") return "out_forest_storm.jpg";
    return "out_garden_day.jpg";
  }

  async _loadOutdoorTex(file) {
    this.curOutdoorTex = await this._loadTex(`/sanctuary/tex/${file}`);
    if (this.outdoorMat && this.curOutdoorTex) this.outdoorMat.uniforms.uMap.value = this.curOutdoorTex;
  }

  _buildSurfaceMesh() {
    const sd = this.getSurfDef();
    if (this.surfaceMesh) {
      this.scene.remove(this.surfaceMesh);
      this.surfaceMesh.geometry.dispose();
    }
    this.surfaceMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms: {
        uMap: { value: this.curSurfAlb },
        uNormal: { value: this.curSurfNrm || this.curSurfAlb },
        uTint: { value: new THREE.Color(this.getInteriorDef().tint) },
        uLightGain: { value: 1.0 },
        uLampOn: { value: 0.6 },
        uLampColor: { value: new THREE.Color("#ffd892") },
        uFireOn: { value: 0.5 },
        uFireFlicker: { value: 1.0 },
        uCandleAmt: { value: 0.5 },
        uCandlePos: { value: new THREE.Vector2(0.18, 0.62) },
        uCandleColor: { value: new THREE.Color("#ffae52") },
        uWinColor: { value: new THREE.Color("#d8e6ff") },
        uWinAmt: { value: 0.4 },
        uLightning: { value: 0.0 },
      },
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 6.52), this.surfaceMat);
    plane.position.set(0, 0, SURFACE_Z);
    this.scene.add(plane);
    this.surfaceMesh = plane;
    if (this.bookRoot) this.bookRoot.position.y = sd.bookY;
  }

  _buildWindowOverlay() {
    if (this.windowGroup) this.scene.remove(this.windowGroup);
    this.windowGroup = new THREE.Group();
    this.windowGroup.visible = false;
    this.outdoorMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: OUTDOOR_WIN_FRAG,
      uniforms: {
        uMap: { value: this.curOutdoorTex },
        uTime: { value: 0 },
        uMode: { value: 0 },
        uIntensity: { value: 0.65 },
        uLightning: { value: 0 },
      },
    });
    const wp = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 5.4), this.outdoorMat);
    wp.position.set(0, 0, 1.2);
    this.windowGroup.add(wp);
    this.scene.add(this.windowGroup);
  }

  _buildBookRig() {
    if (this.bookRoot) this.scene.remove(this.bookRoot);
    const sd = this.getSurfDef();
    this.bookRoot = new THREE.Group();
    this.bookRoot.position.set(0, sd.bookY, 0);
    this.bookRoot.scale.setScalar(sd.bookScale);
    this.bookRoot.rotation.x = -sd.tilt;
    this.scene.add(this.bookRoot);

    // Ambient soft contact shadow under entire open book
    const shCv = document.createElement("canvas");
    shCv.width = 256; shCv.height = 192;
    const sg = shCv.getContext("2d");
    const sr = sg.createRadialGradient(128, 96, 40, 128, 96, 122);
    sr.addColorStop(0.0, "rgba(0,0,0,0.72)");
    sr.addColorStop(0.72, "rgba(0,0,0,0.44)");
    sr.addColorStop(1.0, "rgba(0,0,0,0.0)");
    sg.fillStyle = sr;
    sg.fillRect(0, 0, 256, 192);
    const shTx = new THREE.CanvasTexture(shCv);
    shTx.colorSpace = THREE.SRGBColorSpace;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(BOOK_PW * 2.38, BOOK_PH * 1.28),
      new THREE.MeshBasicMaterial({ map: shTx, transparent: true, depthWrite: false, opacity: 0.78 })
    );
    shadow.position.set(0, -0.06, -0.18);
    this.bookRoot.add(shadow);

    // Outer hardcover boards strictly BELOW page stacks!
    const boardMat = new THREE.MeshBasicMaterial({ color: "#311e14" });
    this.boardL = new THREE.Mesh(new THREE.BoxGeometry(BOOK_PW + 0.14, BOOK_PH + 0.14, 0.05), boardMat);
    this.boardL.position.set(-BOOK_PW * 0.5 - 0.02, 0, -0.22);
    this.boardR = new THREE.Mesh(new THREE.BoxGeometry(BOOK_PW + 0.14, BOOK_PH + 0.14, 0.05), boardMat);
    this.boardR.position.set(BOOK_PW * 0.5 + 0.02, 0, -0.22);
    this.bookRoot.add(this.boardL, this.boardR);

    // Dust jacket overhanging flaps along outer edges
    const djMat = new THREE.MeshBasicMaterial({
      color: this.coverTex ? "#ffffff" : "#5a3222",
      map: this.coverTex || null,
      transparent: true,
      opacity: 0.92,
    });
    this.jacketFlapL = new THREE.Mesh(new THREE.PlaneGeometry(0.11, BOOK_PH + 0.22), djMat);
    this.jacketFlapL.position.set(-BOOK_PW - 0.08, 0, -0.19);
    this.jacketFlapR = new THREE.Mesh(new THREE.PlaneGeometry(0.11, BOOK_PH + 0.22), djMat);
    this.jacketFlapR.position.set(BOOK_PW + 0.08, 0, -0.19);
    this.bookRoot.add(this.jacketFlapL, this.jacketFlapR);

    // Dynamic stacked page blocks (always sit STRICTLY BELOW z=0.008 so zero poke-through!)
    const edgeCv = document.createElement("canvas");
    edgeCv.width = 64; edgeCv.height = 256;
    const eg = edgeCv.getContext("2d");
    eg.fillStyle = "#e6dac2"; eg.fillRect(0, 0, 64, 256);
    for (let x = 0; x < 64; x++) {
      const v = 212 + Math.round(Math.sin(x * 1.9) * 14);
      eg.fillStyle = `rgb(${v},${v - 12},${v - 30})`;
      eg.fillRect(x, 0, 1, 256);
    }
    const edgeTx = new THREE.CanvasTexture(edgeCv);
    edgeTx.colorSpace = THREE.SRGBColorSpace;
    this.edgeMat = new THREE.MeshBasicMaterial({ map: edgeTx, color: "#f3ead9" });
    this.stackL = new THREE.Mesh(new THREE.BoxGeometry(BOOK_PW + 0.05, BOOK_PH + 0.02, 0.14), this.edgeMat);
    this.stackL.position.set(-BOOK_PW * 0.5 - 0.015, 0, -0.09);
    this.stackR = new THREE.Mesh(new THREE.BoxGeometry(BOOK_PW + 0.05, BOOK_PH + 0.02, 0.14), this.edgeMat);
    this.stackR.position.set(BOOK_PW * 0.5 + 0.015, 0, -0.09);
    this.bookRoot.add(this.stackL, this.stackR);

    // Striped silk headbands (visible on sewn binding)
    const hbCv = document.createElement("canvas");
    hbCv.width = 64; hbCv.height = 12;
    const hg = hbCv.getContext("2d");
    for (let x = 0; x < 64; x += 8) {
      hg.fillStyle = (x / 8) % 2 === 0 ? "#8a2b2b" : "#ede2c8";
      hg.fillRect(x, 0, 8, 12);
    }
    const hbTx = new THREE.CanvasTexture(hbCv);
    hbTx.colorSpace = THREE.SRGBColorSpace;
    const hbMat = new THREE.MeshBasicMaterial({ map: hbTx });
    this.headbandTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.065), hbMat);
    this.headbandTop.position.set(0, BOOK_PH * 0.5 + 0.01, -0.02);
    this.headbandBot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.065), hbMat);
    this.headbandBot.position.set(0, -BOOK_PH * 0.5 - 0.01, -0.02);
    this.bookRoot.add(this.headbandTop, this.headbandBot);

    // Crimson silk bookmark ribbon tucked from top gutter
    const rib = new THREE.Mesh(
      new THREE.PlaneGeometry(0.06, 0.52),
      new THREE.MeshBasicMaterial({ color: "#7f1d28", side: THREE.DoubleSide })
    );
    rib.position.set(0.03, -BOOK_PH * 0.5 - 0.16, -0.02);
    rib.rotation.z = 0.06;
    this.bookRoot.add(rib);

    // Live high-DPI canvas textures
    this.texL = new THREE.CanvasTexture(this.canvasL);
    this.texR = new THREE.CanvasTexture(this.canvasR);
    this.texTurnF = new THREE.CanvasTexture(this.canvasTurnF);
    this.texTurnB = new THREE.CanvasTexture(this.canvasTurnB);
    [this.texL, this.texR, this.texTurnF, this.texTurnB].forEach((tx) => {
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.minFilter = THREE.LinearMipmapLinearFilter;
      tx.magFilter = THREE.LinearFilter;
      tx.anisotropy = 8;
    });

    const mkPageMat = (tex, bleedTex, sideVal) => new THREE.ShaderMaterial({
      vertexShader: BOOK_PAGE_VERT,
      fragmentShader: BOOK_PAGE_FRAG,
      uniforms: {
        uSide: { value: sideVal },
        uArch: { value: 0.15 },
        uLift: { value: 0.0 },
        uPageTex: { value: tex },
        uBleedTex: { value: bleedTex },
        uPaperTex: { value: this.curPaperTex },
        uHasPaperTex: { value: this.curPaperTex ? 1.0 : 0.0 },
        uHasBleed: { value: 1.0 },
        uBleedAmt: { value: this.getPaperDef().bleed },
        uAged: { value: this.settings.book_condition === "aged" ? 1.0 : 0.0 },
        uLightGain: { value: 1.0 },
        uWinColor: { value: new THREE.Color("#dbe8ff") },
        uWinAmt: { value: 0.35 },
        uWarmColor: { value: new THREE.Color("#ffbf70") },
        uWarmAmt: { value: 0.45 },
        uFireFlicker: { value: 1.0 },
        uLightning: { value: 0.0 },
        uFlipShadow: { value: 0.0 },
        uGutterAO: { value: 0.24 },
        uDarkInk: { value: this.getPaperDef().id === "night_ink" ? 1.0 : 0.0 },
      },
      side: THREE.DoubleSide,
    });

    this.matL = mkPageMat(this.texL, this.texR, -1.0);
    this.matR = mkPageMat(this.texR, this.texL, 1.0);
    this.pageLeftMesh = new THREE.Mesh(new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 32, 16), this.matL);
    this.pageLeftMesh.position.set(-BOOK_PW * 0.5, 0, 0.02);
    this.pageLeftMesh.userData.side = "left";
    this.pageRightMesh = new THREE.Mesh(new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 32, 16), this.matR);
    this.pageRightMesh.position.set(BOOK_PW * 0.5, 0, 0.02);
    this.pageRightMesh.userData.side = "right";
    this.bookRoot.add(this.pageLeftMesh, this.pageRightMesh);

    // Real-time turning leaf mesh (pivots around spine x = 0!)
    this.turningGroup = new THREE.Group();
    this.turningGroup.position.set(0, 0, 0.03);
    this.turningGroup.visible = false;
    this.bookRoot.add(this.turningGroup);

    const turnGeo = new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 28, 12);
    turnGeo.translate(BOOK_PW * 0.5, 0, 0);
    const turnBackGeo = new THREE.PlaneGeometry(BOOK_PW, BOOK_PH, 28, 12);
    turnBackGeo.translate(BOOK_PW * 0.5, 0, 0);
    const bUv = turnBackGeo.attributes.uv;
    for (let i = 0; i < bUv.count; i++) bUv.setX(i, 1.0 - bUv.getX(i));
    bUv.needsUpdate = true;
    this.turningFrontMat = new THREE.MeshBasicMaterial({ map: this.texTurnF, side: THREE.FrontSide });
    this.turningBackMat = new THREE.MeshBasicMaterial({ map: this.texTurnB, side: THREE.BackSide });
    this.turningFrontMesh = new THREE.Mesh(turnGeo, this.turningFrontMat);
    this.turningBackMesh = new THREE.Mesh(turnBackGeo, this.turningBackMat);
    this.turningGroup.add(this.turningFrontMesh, this.turningBackMesh);
  }

  _buildPropsLayer() {
    if (this.propsGroup) this.scene.remove(this.propsGroup);
    this.propsGroup = new THREE.Group();
    this.scene.add(this.propsGroup);
    this.propNodes.clear();
    this.watchHands = null;

    const enabled = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : []);
    for (const def of PROP_DEFS) {
      this._loadTex(`/sanctuary/tex/${def.file}`).then((tx) => {
        if (!this.active || !tx || !this.propsGroup) return;
        const grp = new THREE.Group();
        const img = tx.image;
        const aspect = img && img.width && img.height ? img.width / img.height : 1.0;
        const h = def.size;
        const w = h * aspect;

        // Soft contact shadow directly under prop
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(w * 0.94, h * 0.42),
          new THREE.MeshBasicMaterial({
            map: this._makeRadialShadow(),
            transparent: true,
            depthWrite: false,
            opacity: 0.62,
          })
        );
        sh.position.set(0.06, -h * 0.24, -0.02);
        grp.add(sh);

        const mat = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        mesh.userData.propId = def.id;
        grp.add(mesh);

        // Live animated shaders per prop type
        if (def.fx === "flame" || def.fx === "ruby_flame") {
          const pm = this.meta && this.meta.props && (this.meta.props[`prop_${def.id}`] || this.meta.props[def.id]);
          const wx = pm && pm.wick_uv ? (pm.wick_uv[0] - 0.5) * w : 0;
          const wy = pm && pm.wick_uv ? (0.5 - pm.wick_uv[1]) * h : h * 0.26;
          const fMat = new THREE.ShaderMaterial({
            vertexShader: SURFACE_VERT,
            fragmentShader: FLAME_FRAG,
            uniforms: { uTime: { value: 0 }, uRuby: { value: def.fx === "ruby_flame" ? 1.0 : 0.0 } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const fMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.58), fMat);
          fMesh.position.set(wx, wy + 0.16, 0.04);
          grp.add(fMesh);
          grp.userData.flameMat = fMat;
        } else if (def.fx === "steam") {
          const sMat = new THREE.ShaderMaterial({
            vertexShader: SURFACE_VERT,
            fragmentShader: STEAM_FRAG,
            uniforms: { uTime: { value: 0 } },
            transparent: true,
            depthWrite: false,
          });
          const sMesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.65, h * 0.95), sMat);
          sMesh.position.set(-0.02, h * 0.54, 0.05);
          grp.add(sMesh);
          grp.userData.steamMat = sMat;
        } else if (def.fx === "watch") {
          const dialCv = document.createElement("canvas");
          dialCv.width = 160; dialCv.height = 160;
          const dialTx = new THREE.CanvasTexture(dialCv);
          dialTx.colorSpace = THREE.SRGBColorSpace;
          const dm = new THREE.Mesh(
            new THREE.PlaneGeometry(w * 0.44, w * 0.44),
            new THREE.MeshBasicMaterial({ map: dialTx, transparent: true, depthWrite: false })
          );
          const pm = this.meta && this.meta.props && this.meta.props.pocket_watch;
          const dx = pm && pm.dial_uv ? (pm.dial_uv[0] - 0.5) * w : 0.06;
          const dy = pm && pm.dial_uv ? (0.5 - pm.dial_uv[1]) * h : -0.08;
          dm.position.set(dx, dy, 0.03);
          grp.add(dm);
          this.watchHands = { cv: dialCv, tx: dialTx, lastSec: -1 };
        }

        grp.position.set(def.x, def.y, def.z);
        grp.visible = enabled.has(def.id);
        this.propsGroup.add(grp);
        this.propNodes.set(def.id, { grp, def, mat });
      });
    }
  }

  _makeRadialShadow() {
    if (this._radShTx) return this._radShTx;
    const cv = document.createElement("canvas");
    cv.width = 96; cv.height = 96;
    const g = cv.getContext("2d");
    const gr = g.createRadialGradient(48, 48, 4, 48, 48, 44);
    gr.addColorStop(0.0, "rgba(0,0,0,0.65)");
    gr.addColorStop(0.6, "rgba(0,0,0,0.20)");
    gr.addColorStop(1.0, "rgba(0,0,0,0.0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 96, 96);
    this._radShTx = new THREE.CanvasTexture(cv);
    this._radShTx.colorSpace = THREE.SRGBColorSpace;
    return this._radShTx;
  }

  _buildPetRig() {
    if (this.petRig) {
      this.scene.remove(this.petRig.group);
      this.petRig.dispose();
    }
    this.petRig = new SanctuaryPetRig({
      size: 1.32,
      bounds: { minX: -4.2, maxX: 4.1, baseY: -1.12, z: 0.28, exitOffset: 2.4 },
      onGone: () => {
        if (this.active && this.openPopover === "pet") this.renderHud();
      },
    });
    this.petRig.setMeta(this.meta);
    this.scene.add(this.petRig.group);
    if (this.settings.pet_enabled !== false && this.settings.pet_species !== "none") {
      this.petRig.configure({
        enabled: true,
        species: this.settings.pet_species || "cat",
        breed: this.settings.pet_breed || "ginger_tabby",
        color: this.settings.pet_color || "",
        immediateRest: true,
        startX: 3.12,
      });
    }
  }

  _refreshSpreadTextures() {
    if (!this.paginator) return;
    const leftIdx = this.spreadLeftIdx;
    const rightIdx = leftIdx + 1;
    const skL = this.sketches[`p_${leftIdx}`] || [];
    const skR = this.sketches[`p_${rightIdx}`] || [];
    this.paginator.renderPageToCanvas(leftIdx, this.canvasL, "left", skL);
    this.paginator.renderPageToCanvas(rightIdx, this.canvasR, "right", skR);
    this.texL.needsUpdate = true;
    this.texR.needsUpdate = true;

    // Scale left & right stacked page blocks STRICTLY BELOW curved page meshes (top face <= -0.005!)
    const total = Math.max(2, this.paginator.pages.length);
    const prog = Math.max(0.05, Math.min(0.95, leftIdx / total));
    const maxThick = 0.18;
    const tL = Math.max(0.024, prog * maxThick);
    const tR = Math.max(0.024, (1.0 - prog) * maxThick);
    if (this.stackL) { this.stackL.scale.z = tL / 0.14; this.stackL.position.z = -0.006 - tL * 0.5; }
    if (this.stackR) { this.stackR.scale.z = tR / 0.14; this.stackR.position.z = -0.006 - tR * 0.5; }

    // Sync reading progress back to STORM READER library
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

    const arch = sewn ? 0.14 : 0.22;
    const gAO = sewn ? 0.22 : 0.34;
    if (this.matL) {
      this.matL.uniforms.uArch.value = arch;
      this.matL.uniforms.uGutterAO.value = gAO;
      this.matL.uniforms.uAged.value = aged ? 1.0 : 0.0;
      this.matL.uniforms.uBleedAmt.value = pd.bleed;
      this.matL.uniforms.uDarkInk.value = pd.id === "night_ink" ? 1.0 : 0.0;
      this.matL.uniforms.uPaperTex.value = this.curPaperTex;
      this.matL.uniforms.uHasPaperTex.value = this.curPaperTex ? 1.0 : 0.0;
    }
    if (this.matR) {
      this.matR.uniforms.uArch.value = arch;
      this.matR.uniforms.uGutterAO.value = gAO;
      this.matR.uniforms.uAged.value = aged ? 1.0 : 0.0;
      this.matR.uniforms.uBleedAmt.value = pd.bleed;
      this.matR.uniforms.uDarkInk.value = pd.id === "night_ink" ? 1.0 : 0.0;
      this.matR.uniforms.uPaperTex.value = this.curPaperTex;
      this.matR.uniforms.uHasPaperTex.value = this.curPaperTex ? 1.0 : 0.0;
    }
    if (this.jacketFlapL) this.jacketFlapL.visible = jacket;
    if (this.jacketFlapR) this.jacketFlapR.visible = jacket;
    if (this.headbandTop) this.headbandTop.visible = sewn;
    if (this.headbandBot) this.headbandBot.visible = sewn;
    if (this.edgeMat) {
      this.edgeMat.color.set(pd.id === "night_ink" ? "#454a54" : (aged ? "#d4b888" : "#f5ece0"));
    }
  }

  _applyLighting() {
    const bright = Math.max(0.4, Math.min(1.45, Number(this.settings.light_level ?? 1.0)));
    const win = this.settings.light_window || "warm";
    const enabled = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : []);
    const hasLamp = enabled.has("lamp") || this.settings.light_lamp !== false;
    const hasCandle = enabled.has("candle") || enabled.has("lampada");
    const isLampada = !enabled.has("candle") && enabled.has("lampada");
    const hasFire = this.settings.light_fire !== false;

    const winColors = {
      warm: ["#ffe6ba", 0.36],
      sun: ["#fff8e2", 0.62],
      rain: ["#a8c0dc", 0.42],
      storm: ["#7892b4", 0.34],
      hail: ["#9cb8d4", 0.40],
      snow: ["#dbe8fa", 0.56],
      night: ["#48629c", 0.24],
    };
    const [wc, wa] = winColors[win] || winColors.warm;

    if (this.surfaceMat) {
      this.surfaceMat.uniforms.uTint.value.set(this.getInteriorDef().tint);
      this.surfaceMat.uniforms.uLightGain.value = bright;
      this.surfaceMat.uniforms.uLampOn.value = hasLamp ? 0.68 : 0.0;
      this.surfaceMat.uniforms.uFireOn.value = hasFire ? 0.58 : 0.0;
      this.surfaceMat.uniforms.uCandleAmt.value = hasCandle ? 0.72 : 0.0;
      this.surfaceMat.uniforms.uCandleColor.value.set(isLampada ? "#ff6b4a" : "#ffb054");
      this.surfaceMat.uniforms.uWinColor.value.set(wc);
      this.surfaceMat.uniforms.uWinAmt.value = wa * bright;
    }

    const warmCol = isLampada ? "#ff7a52" : "#ffba68";
    const warmAmt = (hasCandle ? 0.48 : 0.14) + (hasFire ? 0.28 : 0.0) + (hasLamp ? 0.20 : 0.0);
    [this.matL, this.matR].forEach((m) => {
      if (!m) return;
      m.uniforms.uLightGain.value = bright;
      m.uniforms.uWinColor.value.set(wc);
      m.uniforms.uWinAmt.value = wa;
      m.uniforms.uWarmColor.value.set(warmCol);
      m.uniforms.uWarmAmt.value = Math.min(0.85, warmAmt);
    });

    if (this.petRig) {
      this.petRig.setLighting({
        lightGain: bright,
        fireColor: "#ff9b48",
        fireAmt: hasFire ? 0.42 : 0.06,
        winColor: wc,
        winAmt: wa * 0.85,
      });
    }

    if (this.outdoorMat) {
      const mMap = { warm: 0, sun: 0, rain: 1, storm: 2, snow: 3, night: 4, hail: 5 };
      this.outdoorMat.uniforms.uMode.value = mMap[win] ?? 0;
      this.outdoorMat.uniforms.uIntensity.value = Number(this.settings.weather_intensity ?? 0.65);
    }
  }

  _syncAudio(forceStart) {
    if (!window.STORM_SANCTUARY_AUDIO) return;
    const enabledItems = Array.isArray(this.settings.desk_items) ? this.settings.desk_items : [];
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
    const total = this.paginator.pages.length;
    const targetLeft = this.spreadLeftIdx + (dir > 0 ? 2 : -2);
    if (targetLeft < 0 || targetLeft >= total) return;

    if (dir > 0) {
      // Right page turns over to the left revealing targetLeft+1 underneath!
      this.paginator.renderPageToCanvas(this.spreadLeftIdx + 1, this.canvasTurnF, "right", this.sketches[`p_${this.spreadLeftIdx + 1}`] || []);
      this.paginator.renderPageToCanvas(targetLeft, this.canvasTurnB, "left", this.sketches[`p_${targetLeft}`] || []);
      this.paginator.renderPageToCanvas(targetLeft + 1, this.canvasR, "right", this.sketches[`p_${targetLeft + 1}`] || []);
      this.texR.needsUpdate = true;
    } else {
      // Left page turns over to the right revealing targetLeft underneath!
      this.paginator.renderPageToCanvas(targetLeft + 1, this.canvasTurnF, "right", this.sketches[`p_${targetLeft + 1}`] || []);
      this.paginator.renderPageToCanvas(this.spreadLeftIdx, this.canvasTurnB, "left", this.sketches[`p_${this.spreadLeftIdx}`] || []);
      this.paginator.renderPageToCanvas(targetLeft, this.canvasL, "left", this.sketches[`p_${targetLeft}`] || []);
      this.texL.needsUpdate = true;
    }
    this.texTurnF.needsUpdate = true;
    this.texTurnB.needsUpdate = true;
    this.turningGroup.visible = true;
    this.flipAnim = { dir: dir > 0 ? 1 : -1, t: dir > 0 ? 0.0 : 1.0, targetLeft, frozen: false };
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playPageTurn(dir, this.settings.book_condition || "new");
    }
  }

  // Deterministic preview helper for QA screenshots of mid-flip turning leaf!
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
    this.flipAnim = { dir: 1, t: Math.max(0.05, Math.min(0.95, progress)), targetLeft, frozen: true };
    this._applyTurnMesh(this.flipAnim.t);
  }

  _applyTurnMesh(t) {
    const angle = -Math.PI * t;
    this.turningGroup.rotation.y = angle;
    const curl = Math.sin(t * Math.PI);
    const pos = this.turningFrontMesh.geometry.attributes.position;
    const bpos = this.turningBackMesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const s = Math.max(0, Math.min(1, x / BOOK_PW));
      const arch = Math.sin(s * Math.PI) * 0.16 * (1.0 - curl * 0.4) + Math.pow(s, 1.8) * 0.34 * curl;
      pos.setZ(i, arch);
      bpos.setZ(i, arch - 0.002);
    }
    pos.needsUpdate = true;
    bpos.needsUpdate = true;
    if (this.matL) this.matL.uniforms.uFlipShadow.value = t > 0.5 ? curl : 0.0;
    if (this.matR) this.matR.uniforms.uFlipShadow.value = t <= 0.5 ? curl : 0.0;
  }

  setZoom(nextZoom) {
    this.zoom = Math.max(0.55, Math.min(2.2, Number(nextZoom) || 1.0));
    if (this.zoom <= 1.02) { this.panX = 0; this.panY = 0; }
    this.settings.book_zoom = this.zoom;
    this.app && this.app.updateSanctuarySettings({ book_zoom: this.zoom }, true);
    const zp = this.hudLayer && this.hudLayer.querySelector("#sancZoomPct");
    if (zp) zp.textContent = `${Math.round(this.zoom * 100)}%`;
  }

  _scheduleSaveSketches() {
    if (this._saveSketchTimer) clearTimeout(this._saveSketchTimer);
    this._saveSketchTimer = setTimeout(() => this.flushSketchesNow(), 350);
  }

  flushSketchesNow() {
    if (!this.book) return;
    if (this._saveSketchTimer) { clearTimeout(this._saveSketchTimer); this._saveSketchTimer = 0; }
    fetch(`/api/book/${encodeURIComponent(this.book.id)}/sketches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(this.sketches),
    }).catch(() => {});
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
    this._refreshSpreadTextures();
    this._scheduleSaveSketches();
  }

  redoSketch() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify(this.sketches));
    this.sketches = JSON.parse(this.redoStack.pop());
    this._refreshSpreadTextures();
    this._scheduleSaveSketches();
  }

  _updateWatchDial() {
    if (!this.watchHands) return;
    const now = new Date();
    const sec = now.getSeconds();
    if (sec === this.watchHands.lastSec) return;
    this.watchHands.lastSec = sec;
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    const g = this.watchHands.cv.getContext("2d");
    g.clearRect(0, 0, 160, 160);
    const hand = (ang, len, wid, col) => {
      g.save();
      g.translate(80, 80);
      g.rotate(ang);
      g.strokeStyle = col;
      g.lineWidth = wid;
      g.lineCap = "round";
      g.beginPath(); g.moveTo(0, 12); g.lineTo(0, -len); g.stroke();
      g.restore();
    };
    hand(hr * Math.PI / 6, 40, 5.5, "#1a1410");
    hand(min * Math.PI / 30, 56, 3.8, "#1a1410");
    hand(sec * Math.PI / 30, 62, 1.8, "#8c1d18");
    g.fillStyle = "#c89d4c";
    g.beginPath(); g.arc(80, 80, 5, 0, Math.PI * 2); g.fill();
    this.watchHands.tx.needsUpdate = true;
  }

  _updateMagnifier(ev) {
    if (!this.magnifierOn || !this.magEl || !this.magCanvas || !this.renderer) {
      if (this.magEl) this.magEl.classList.add("hidden");
      return;
    }
    const rect = this.container.getBoundingClientRect();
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
    g.drawImage(gl, sx - sw * 0.5, sy - sh * 0.5, sw, sh, 0, 0, 210, 210);
    // Subtle optical glass sheen
    const sheen = g.createRadialGradient(70, 60, 4, 105, 105, 104);
    sheen.addColorStop(0.0, "rgba(255,255,255,0.22)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0.0)");
    sheen.addColorStop(1.0, "rgba(30,22,12,0.22)");
    g.fillStyle = sheen;
    g.fillRect(0, 0, 210, 210);
    g.restore();
  }

  _loop() {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(() => this._loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    const t = this.elapsed;

    // Storm lightning scheduler
    if (this.settings.light_window === "storm") {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.85 + Math.random() * 0.15;
        this.lightningTimer = 4.2 + Math.random() * 6.5;
        if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playThunder();
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 1.9);
    } else {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.0);
    }
    const flick = 0.86 + 0.12 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 17.9);
    if (this.surfaceMat) {
      this.surfaceMat.uniforms.uFireFlicker.value = flick;
      this.surfaceMat.uniforms.uLightning.value = this.lightningFlash;
    }
    if (this.matL) {
      this.matL.uniforms.uFireFlicker.value = flick;
      this.matL.uniforms.uLightning.value = this.lightningFlash;
    }
    if (this.matR) {
      this.matR.uniforms.uFireFlicker.value = flick;
      this.matR.uniforms.uLightning.value = this.lightningFlash;
    }
    if (this.outdoorMat) {
      this.outdoorMat.uniforms.uTime.value = t;
      this.outdoorMat.uniforms.uLightning.value = this.lightningFlash;
    }

    // Animate flames & steam on props
    this.propNodes.forEach((node) => {
      if (node.grp.userData.flameMat) node.grp.userData.flameMat.uniforms.uTime.value = t;
      if (node.grp.userData.steamMat) node.grp.userData.steamMat.uniforms.uTime.value = t;
    });
    this._updateWatchDial();

    // Update living pet AI & animations
    if (this.petRig) this.petRig.update(dt, t);

    // Update seating physics (live gentle rocking chair sway + subtle hand-held breathing!)
    const seat = this.getSeatDef();
    const surf = this.getSurfDef();
    const isHands = surf.id === "in_hands";
    this.rockPhase += dt * 1.18;
    const rockSway = seat.rockAmp > 0 ? Math.sin(this.rockPhase) * seat.rockAmp : 0;
    const breathY = isHands ? Math.sin(t * 1.55) * 0.028 : Math.sin(t * 0.9) * seat.drift * 0.45;

    const targetZ = seat.camZ / this.zoom;
    const camX = this.panX + this.mouseNdc.x * 0.08 + rockSway * 1.8;
    const camY = this.panY + this.mouseNdc.y * 0.05 + breathY + rockSway * 1.2;
    this.camera.position.x += (camX - this.camera.position.x) * Math.min(1, dt * 8);
    this.camera.position.y += (camY - this.camera.position.y) * Math.min(1, dt * 8);
    this.camera.position.z += (targetZ - this.camera.position.z) * Math.min(1, dt * 8);
    this.camera.lookAt(this.panX, this.panY + seat.tiltX * 1.4, 0);

    // Physics page-flip animation
    if (this.flipAnim && !this.flipAnim.frozen) {
      const spd = 2.15;
      this.flipAnim.t += this.flipAnim.dir * dt * spd;
      if ((this.flipAnim.dir > 0 && this.flipAnim.t >= 1.0) || (this.flipAnim.dir < 0 && this.flipAnim.t <= 0.0)) {
        this.spreadLeftIdx = this.flipAnim.targetLeft;
        this.turningGroup.visible = false;
        this.flipAnim = null;
        if (this.matL) this.matL.uniforms.uFlipShadow.value = 0.0;
        if (this.matR) this.matR.uniforms.uFlipShadow.value = 0.0;
        this._refreshSpreadTextures();
        this.renderHud();
      } else {
        this._applyTurnMesh(this.flipAnim.t);
      }
    }

    // Window View vs Open Book visibility
    if (this.windowGroup) this.windowGroup.visible = this.viewMode === "window";
    if (this.bookRoot) this.bookRoot.visible = this.viewMode !== "window";
    if (this.propsGroup) this.propsGroup.visible = this.viewMode !== "window";
    if (this.petRig) this.petRig.group.visible = this.viewMode !== "window" && this.petRig.state !== "gone";

    this.renderer.render(this.scene, this.camera);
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

  bindEvents(dom) {
    this._dom = dom;
    this._onResize = () => {
      if (!this.container || !this.renderer || !this.camera) return;
      const w = Math.max(320, this.container.clientWidth || window.innerWidth);
      const h = Math.max(240, this.container.clientHeight || window.innerHeight - 40);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener("resize", this._onResize);

    const updNdc = (ev) => {
      const r = dom.getBoundingClientRect();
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
        this.renderHud();
        return;
      }

      if (window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.unlock({
          enabled: this.settings.sound_enabled !== false,
          volume: Number(this.settings.ambient_volume ?? 0.55),
          fire: this.settings.light_fire !== false,
          windowMode: this.settings.light_window || "warm",
          weatherIntensity: Number(this.settings.weather_intensity ?? 0.65),
          seating: this.settings.seating || "armchair",
          hasPocketWatch: (this.settings.desk_items || []).includes("pocket_watch"),
        });
      }

      this.raycaster.setFromCamera(this.mouseNdc, this.camera);

      // Interactive Petting check
      if (this.petRig && this.petRig.hitTest(this.raycaster)) {
        this.petRig.stroke(0.18);
        return;
      }

      // Click hourglass to flip it gently
      if (this.propNodes.has("hourglass")) {
        const hg = this.propNodes.get("hourglass").grp;
        if (hg.visible && this.raycaster.intersectObject(hg, true).length) {
          this.hourglassFlipped = !this.hourglassFlipped;
          hg.rotation.z = this.hourglassFlipped ? Math.PI : 0;
          return;
        }
      }

      const hit = this._hitPage(this.raycaster);
      if (!hit) return;

      if (this.activeTool === "cursor") {
        if (hit.side === "right" && hit.u > 0.62) this.turnPage(1);
        else if (hit.side === "left" && hit.u < 0.38) this.turnPage(-1);
        return;
      }

      if (this.activeTool === "eraser") {
        this._pushUndo();
        this._eraseAt(hit.pageIdx, hit.u, hit.v);
        this.drawingState = { tool: "eraser", pageIdx: hit.pageIdx };
        return;
      }

      // Start drawing stroke directly onto 3D curved page!
      this._pushUndo();
      const key = `p_${hit.pageIdx}`;
      if (!this.sketches[key]) this.sketches[key] = [];
      const col = this.activeTool === "highlighter" ? this.markerColor : (this.activeTool === "highlighter2" ? this.marker2Color : this.penColor);
      const wid = this.activeTool.startsWith("highlighter") ? 26 : (this.activeTool === "pencil" ? 3.2 : this.strokeWidth);
      const stroke = { tool: this.activeTool, color: col, width: wid, pts: [[Number(hit.u.toFixed(4)), Number(hit.v.toFixed(4))]] };
      this.sketches[key].push(stroke);
      this.drawingState = { tool: this.activeTool, pageIdx: hit.pageIdx, stroke };
      this._refreshSpreadTextures();
    };

    this._onPointerMove = (ev) => {
      if (!this.camera) return;
      updNdc(ev);
      if (this.magnifierOn) this._updateMagnifier(ev);

      if (this.panDrag) {
        const dx = (ev.clientX - this.panDrag.x) * 0.005 / this.zoom;
        const dy = (ev.clientY - this.panDrag.y) * 0.005 / this.zoom;
        this.panX = Math.max(-2.4, Math.min(2.4, this.panDrag.px - dx));
        this.panY = Math.max(-1.6, Math.min(1.6, this.panDrag.py + dy));
        return;
      }

      this.raycaster.setFromCamera(this.mouseNdc, this.camera);

      // Gentle cursor petting when hovering pet with mouse
      if (this.activeTool === "cursor" && this.petRig && this.petRig.hitTest(this.raycaster)) {
        dom.style.cursor = "grab";
        this.petRig.stroke(0.06);
        return;
      }

      if (this.drawingState) {
        const hit = this._hitPage(this.raycaster);
        if (hit && hit.pageIdx === this.drawingState.pageIdx) {
          if (this.drawingState.tool === "eraser") {
            this._eraseAt(hit.pageIdx, hit.u, hit.v);
          } else {
            const pts = this.drawingState.stroke.pts;
            const prev = pts[pts.length - 1];
            if (Math.hypot(hit.u - prev[0], hit.v - prev[1]) > 0.004) {
              pts.push([Number(hit.u.toFixed(4)), Number(hit.v.toFixed(4))]);
              this._refreshSpreadTextures();
              if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playDrawScratch(this.drawingState.tool);
            }
          }
        }
        return;
      }

      const hit = this._hitPage(this.raycaster);
      if (this.activeTool !== "cursor" && hit) dom.style.cursor = "crosshair";
      else if (hit && ((hit.side === "right" && hit.u > 0.62) || (hit.side === "left" && hit.u < 0.38))) dom.style.cursor = "pointer";
      else dom.style.cursor = "default";
    };

    this._onPointerUp = () => {
      this.panDrag = null;
      if (this.drawingState) {
        this.drawingState = null;
        this._scheduleSaveSketches();
      }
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
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("wheel", this._onWheel, { passive: false });
    window.addEventListener("pointerup", this._onPointerUp);
  }

  _eraseAt(pageIdx, u, v) {
    const key = `p_${pageIdx}`;
    const arr = this.sketches[key];
    if (!Array.isArray(arr) || !arr.length) return;
    const before = arr.length;
    this.sketches[key] = arr.filter((s) => !(s.pts || []).some((pt) => Math.hypot(pt[0] - u, pt[1] - v) < 0.045));
    if (this.sketches[key].length !== before) {
      this._refreshSpreadTextures();
      this._scheduleSaveSketches();
      if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.playDrawScratch("eraser");
    }
  }

  renderHud() {
    if (!this.hudLayer) return;
    const total = this.paginator ? this.paginator.pages.length : 2;
    const dispL = Math.max(0, this.spreadLeftIdx);
    const dispR = Math.min(total - 1, dispL + 1);
    const totalBody = Math.max(1, total - 2);
    const pageRangeLabel = dispL === 0 ? this.t("sanc_cover_spread") : `${dispL - 1}-${dispR - 1} / ${totalBody}`;
    const enabledItems = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : []);
    const soundOn = this.settings.sound_enabled !== false;
    const win = this.settings.light_window || "warm";
    const brightPct = Math.round(Number(this.settings.light_level ?? 1.0) * 100);
    const wiPct = Math.round(Number(this.settings.weather_intensity ?? 0.65) * 100);
    const volPct = Math.round(Number(this.settings.ambient_volume ?? 0.55) * 100);
    const petOn = this.settings.pet_enabled !== false && this.settings.pet_species !== "none";
    const petSp = this.settings.pet_species === "dog" ? "dog" : "cat";
    const breeds = PET_BREEDS[petSp] || PET_BREEDS.cat;

    this.hudLayer.innerHTML = `
      <div class="sanc-hud-top">
        <div class="sanc-pill">
          <button class="sanc-btn" id="sbBackShelf" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>
            <span>${this.esc(this.t("sanc_back_shelf_short"))}</span>
          </button>
          <button class="sanc-btn ${this.openPopover === "toc" ? "active" : ""}" id="sbBtnToc" type="button" title="${this.esc(this.t("reader_toc"))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
          </button>
          <button class="sanc-btn" id="sbBtn2d" type="button" title="${this.esc(this.t("sanc_open_2d"))}"><span>2D</span></button>
          <button class="sanc-btn ${this.viewMode === "window" ? "active" : ""}" id="sbBtnWin" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="3" y1="12" x2="21" y2="12"/></svg>
            <span>${this.esc(this.t(this.viewMode === "window" ? "sanc_back_book" : "sanc_window_view"))}</span>
          </button>
        </div>

        <div class="sanc-pill sanc-title-pill">
          <span class="sanc-book-title">${this.esc(this.book ? this.book.title : "")}</span>
          <span class="sanc-sep"></span>
          <button class="sanc-mini-icon" id="sbZoomOut" type="button" title="-">-</button>
          <span class="sanc-zoom-lbl tabular" id="sancZoomPct">${Math.round(this.zoom * 100)}%</span>
          <button class="sanc-mini-icon" id="sbZoomIn" type="button" title="+">+</button>
        </div>

        <div class="sanc-pill">
          <button class="sanc-btn ${this.openPopover === "book" ? "active" : ""}" id="sbBtnBook" type="button">${this.esc(this.t("sanc_tab_book"))}</button>
          <button class="sanc-btn ${this.openPopover === "seat" ? "active" : ""}" id="sbBtnSeat" type="button">${this.esc(this.t("sanc_tab_seat"))}</button>
          <button class="sanc-btn ${this.openPopover === "props" ? "active" : ""}" id="sbBtnProps" type="button">${this.esc(this.t("sanc_tab_props"))}</button>
          <button class="sanc-btn ${this.openPopover === "atmo" ? "active" : ""}" id="sbBtnAtmo" type="button">${this.esc(this.t("sanc_light_btn"))}</button>
          <button class="sanc-btn ${this.openPopover === "pet" ? "active" : ""}" id="sbBtnPet" type="button">${this.esc(this.t("sanc_tab_pet"))}</button>
          <button class="sanc-btn ${soundOn ? "active" : ""}" id="sbBtnSound" type="button" title="${this.esc(this.t(soundOn ? "sanc_sound_on" : "sanc_sound_off"))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${soundOn ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'}</svg>
          </button>
        </div>
      </div>

      ${this.openPopover === "toc" ? `<div class="sanc-popover sanc-pop-left sanc-toc-pop">
        <div class="sanc-pop-title">${this.esc(this.t("reader_toc"))}</div>
        <div class="sanc-toc-list">
          <button type="button" data-toc-page="0">${this.esc(this.t("sanc_cover_spread"))}</button>
          ${((this.content && this.content.chapters) || []).map((c, idx) => `<button type="button" data-toc-ch="${idx}">${this.esc(c.title || `${idx + 1}`)}</button>`).join("")}
        </div>
      </div>` : ""}

      ${this.openPopover === "book" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-title">${this.esc(this.t("sanc_tab_book"))}</div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_binding_lbl"))}</div>
        <div class="sanc-chip-row">
          <button type="button" class="sanc-chip ${this.settings.book_binding !== "glued" ? "active" : ""}" data-sb-bind="sewn">${this.esc(this.t("sanc_bind_sewn"))}</button>
          <button type="button" class="sanc-chip ${this.settings.book_binding === "glued" ? "active" : ""}" data-sb-bind="glued">${this.esc(this.t("sanc_bind_glued"))}</button>
        </div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_cond_lbl"))}</div>
        <div class="sanc-chip-row">
          <button type="button" class="sanc-chip ${this.settings.book_condition !== "aged" ? "active" : ""}" data-sb-cond="new">${this.esc(this.t("sanc_cond_new"))}</button>
          <button type="button" class="sanc-chip ${this.settings.book_condition === "aged" ? "active" : ""}" data-sb-cond="aged">${this.esc(this.t("sanc_cond_aged"))}</button>
        </div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_cover_lbl"))}</div>
        <div class="sanc-chip-row">
          <button type="button" class="sanc-chip ${this.settings.book_cover_style !== "regular" ? "active" : ""}" data-sb-cov="dust_jacket">${this.esc(this.t("sanc_cov_jacket"))}</button>
          <button type="button" class="sanc-chip ${this.settings.book_cover_style === "regular" ? "active" : ""}" data-sb-cov="regular">${this.esc(this.t("sanc_cov_regular"))}</button>
        </div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_paper_lbl"))}</div>
        <div class="sanc-paper-grid">
          ${PAPER_STYLES.map((ps) => `<button type="button" class="sanc-chip ${this.settings.paper_style === ps.id ? "active" : ""}" data-sb-paper="${ps.id}">${this.esc(this.t(ps.nameKey))}</button>`).join("")}
        </div>
        <div class="sanc-slider-row">
          <span>${this.esc(this.t("sanc_font_sz"))}</span>
          <input type="range" id="sbFontSz" min="14" max="26" value="${Math.round(this.settings.book_font_size || 18)}"/>
          <span class="tabular">${Math.round(this.settings.book_font_size || 18)}</span>
        </div>
      </div>` : ""}

      ${this.openPopover === "seat" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-title">${this.esc(this.t("sanc_tab_seat"))}</div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_seat_lbl"))}</div>
        <div class="sanc-chip-row">
          ${SEATING_OPTIONS.map((s) => `<button type="button" class="sanc-chip ${this.settings.seating === s.id ? "active" : ""}" data-sb-seat="${s.id}">${this.esc(this.t(s.nameKey))}</button>`).join("")}
        </div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_surf_lbl"))}</div>
        <div class="sanc-chip-row">
          ${SURFACE_OPTIONS.map((s) => `<button type="button" class="sanc-chip ${this.settings.surface === s.id ? "active" : ""}" data-sb-surf="${s.id}">${this.esc(this.t(s.nameKey))}</button>`).join("")}
        </div>
      </div>` : ""}

      ${this.openPopover === "props" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-title">${this.esc(this.t("sanc_tab_props"))}</div>
        <div class="sanc-prop-grid">
          ${PROP_DEFS.map((p) => `<label class="sanc-prop-item"><input type="checkbox" data-sb-prop="${p.id}" ${enabledItems.has(p.id) ? "checked" : ""}/> <span>${this.esc(this.t(p.nameKey))}</span></label>`).join("")}
        </div>
      </div>` : ""}

      ${this.openPopover === "atmo" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-title">${this.esc(this.t("sanc_light_btn"))}</div>
        <div class="sanc-interior-grid">
          ${INTERIORS.slice(0, 6).map((it) => `<button type="button" class="sanc-interior-card ${it.id === this.getInteriorDef().id ? "active" : ""}" data-sb-int="${it.id}">
            <span class="sanc-swatches"><i style="background:${it.wall}"></i><i style="background:${it.wood}"></i></span>
            <span>${this.esc(this.t(it.nameKey))}</span>
          </button>`).join("")}
        </div>
        <div class="sanc-toggle-row">
          <label><input type="checkbox" id="sbChkLamp" ${this.settings.light_lamp !== false ? "checked" : ""}/> ${this.esc(this.t("sanc_lamp_label"))}</label>
          <label><input type="checkbox" id="sbChkFire" ${this.settings.light_fire !== false ? "checked" : ""}/> ${this.esc(this.t("sanc_fire_label"))}</label>
        </div>
        <div class="sanc-pop-sub">${this.esc(this.t("sanc_window_label"))}</div>
        <div class="sanc-chip-row">
          ${["warm", "sun", "rain", "storm", "hail", "snow", "night"].map((w) => `<button type="button" class="sanc-chip ${win === w ? "active" : ""}" data-sb-win="${w}">${this.esc(this.t("sanc_win_" + w))}</button>`).join("")}
        </div>
        <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_brightness"))}</span><input type="range" id="sbBright" min="40" max="145" value="${brightPct}"/><span class="tabular">${brightPct}%</span></div>
        <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_weather_int"))}</span><input type="range" id="sbWInt" min="10" max="100" value="${wiPct}"/><span class="tabular">${wiPct}%</span></div>
        <div class="sanc-slider-row"><span>${this.esc(this.t("sanc_volume"))}</span><input type="range" id="sbVol" min="0" max="100" value="${volPct}"/><span class="tabular">${volPct}%</span></div>
      </div>` : ""}

      ${this.openPopover === "pet" ? `<div class="sanc-popover sanc-pop-right">
        <div class="sanc-pop-title">${this.esc(this.t("sanc_tab_pet"))}</div>
        <div class="sanc-chip-row">
          <button type="button" class="sanc-chip ${petOn && petSp === "cat" ? "active" : ""}" data-sb-petsp="cat">${this.esc(this.t("sanc_pet_cat"))}</button>
          <button type="button" class="sanc-chip ${petOn && petSp === "dog" ? "active" : ""}" data-sb-petsp="dog">${this.esc(this.t("sanc_pet_dog"))}</button>
          <button type="button" class="sanc-chip ${!petOn ? "active" : ""}" data-sb-petsp="none">${this.esc(this.t("sanc_pet_remove"))}</button>
        </div>
        ${petOn ? `<div class="sanc-pop-sub">${this.esc(this.t("sanc_pet_breed"))}</div>
        <div class="sanc-chip-row">
          ${breeds.map((b) => `<button type="button" class="sanc-chip ${this.settings.pet_breed === b.id ? "active" : ""}" data-sb-breed="${b.id}">${this.esc(this.t(b.nameKey))}</button>`).join("")}
        </div>
        <div class="sanc-color-row">
          <label>${this.esc(this.t("sanc_pet_color"))} <input type="color" id="sbPetColor" value="${this.settings.pet_color || "#c88a55"}"/></label>
          <button type="button" class="sanc-mini-btn" id="sbPetColorReset">${this.esc(this.t("sanc_color_reset"))}</button>
        </div>
        <div class="sanc-tt-hint">${this.esc(this.t("sanc_pet_hint"))}</div>` : ""}
      </div>` : ""}

      ${this.activeTool !== "cursor" && this.activeTool !== "eraser" ? `<div class="sanc-ink-bar">
        ${(this.activeTool.startsWith("highlighter") ? MARKER_COLORS : PEN_COLORS).map((c) => {
          const cur = this.activeTool === "highlighter" ? this.markerColor : (this.activeTool === "highlighter2" ? this.marker2Color : this.penColor);
          return `<button type="button" class="sanc-swatch-dot ${cur === c ? "active" : ""}" style="background:${c}" data-sb-col="${c}"></button>`;
        }).join("")}
      </div>` : ""}

      <div class="sanc-tool-bar">
        <button class="sanc-tool-btn" id="sbPrev" type="button" title="<">&lt;</button>
        <span class="sanc-page-lbl tabular">${this.esc(pageRangeLabel)}</span>
        <button class="sanc-tool-btn" id="sbNext" type="button" title=">">&gt;</button>
        <span class="sanc-sep"></span>
        <button class="sanc-tool-btn ${this.activeTool === "cursor" ? "active" : ""}" data-sb-tool="cursor" type="button" title="${this.esc(this.t("sanc_tool_turn"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 3l14 9-7 2-3 7-4-18z"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.activeTool === "pen" ? "active" : ""}" data-sb-tool="pen" type="button" title="${this.esc(this.t("sanc_tool_pen"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.activeTool === "pencil" ? "active" : ""}" data-sb-tool="pencil" type="button" title="${this.esc(this.t("sanc_tool_pencil"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.activeTool === "highlighter" ? "active" : ""}" data-sb-tool="highlighter" type="button" title="${this.esc(this.t("sanc_tool_marker"))}" style="color:${this.markerColor}">
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="rgba(0,0,0,0.45)" stroke-width="1"><rect x="7" y="4" width="10" height="14" rx="2"/><path d="M8 18h8l-1 4H9z"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.activeTool === "highlighter2" ? "active" : ""}" data-sb-tool="highlighter2" type="button" title="${this.esc(this.t("sanc_tool_marker2"))}" style="color:${this.marker2Color}">
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="rgba(0,0,0,0.45)" stroke-width="1"><rect x="7" y="4" width="10" height="14" rx="2"/><path d="M8 18h8l-1 4H9z"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.activeTool === "eraser" ? "active" : ""}" data-sb-tool="eraser" type="button" title="${this.esc(this.t("sanc_tool_eraser"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 20H7L3 16c-.6-.6-.6-1.5 0-2.1l10-10c.6-.6 1.5-.6 2.1 0l5 5c.6.6.6 1.5 0 2.1L11 20"/></svg>
        </button>
        <button class="sanc-tool-btn" id="sbUndo" type="button" title="${this.esc(this.t("sanc_tool_undo"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>
        </button>
        <button class="sanc-tool-btn ${this.magnifierOn ? "active" : ""}" id="sbMag" type="button" title="${this.esc(this.t("sanc_tool_magnifier"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </button>
      </div>
    `;

    this._bindHudEvents();
  }

  _bindHudEvents() {
    const q = (id) => this.hudLayer.querySelector(id);
    const togglePop = (p) => { this.openPopover = this.openPopover === p ? null : p; this.renderHud(); };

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
      this.renderHud();
    };
    if (q("#sbZoomOut")) q("#sbZoomOut").onclick = () => this.setZoom(this.zoom - 0.16);
    if (q("#sbZoomIn")) q("#sbZoomIn").onclick = () => this.setZoom(this.zoom + 0.16);
    if (q("#sbBtnBook")) q("#sbBtnBook").onclick = () => togglePop("book");
    if (q("#sbBtnSeat")) q("#sbBtnSeat").onclick = () => togglePop("seat");
    if (q("#sbBtnProps")) q("#sbBtnProps").onclick = () => togglePop("props");
    if (q("#sbBtnAtmo")) q("#sbBtnAtmo").onclick = () => togglePop("atmo");
    if (q("#sbBtnPet")) q("#sbBtnPet").onclick = () => togglePop("pet");
    if (q("#sbBtnSound")) q("#sbBtnSound").onclick = () => {
      const next = !(this.settings.sound_enabled !== false);
      this.settings.sound_enabled = next;
      this._syncAudio(next);
      this.renderHud();
      this.app && this.app.updateSanctuarySettings({ sound_enabled: next }, true);
    };

    if (q("#sbPrev")) q("#sbPrev").onclick = () => this.turnPage(-1);
    if (q("#sbNext")) q("#sbNext").onclick = () => this.turnPage(1);
    if (q("#sbUndo")) q("#sbUndo").onclick = () => this.undoSketch();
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
    this.hudLayer.querySelectorAll("[data-sb-paper]").forEach((b) => {
      b.onclick = async () => {
        this.settings.paper_style = b.dataset.sbPaper;
        const pd = this.getPaperDef();
        await this._loadPaperTex(pd);
        if (this.paginator) { this.paginator.paperDef = pd; this._refreshSpreadTextures(); }
        this._syncBookStyle();
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ paper_style: this.settings.paper_style }, true);
      };
    });
    if (q("#sbFontSz")) q("#sbFontSz").oninput = (e) => {
      this.settings.book_font_size = Number(e.target.value);
      e.target.nextElementSibling.textContent = e.target.value;
      if (this.paginator) {
        this.paginator.fontSize = this.settings.book_font_size;
        this.paginator.paginate();
        this.spreadLeftIdx = Math.min(this.spreadLeftIdx, Math.max(0, this.paginator.pages.length - 2));
        this._refreshSpreadTextures();
      }
      this.app && this.app.updateSanctuarySettings({ book_font_size: this.settings.book_font_size }, true);
    };

    this.hudLayer.querySelectorAll("[data-sb-seat]").forEach((b) => {
      b.onclick = () => { this.settings.seating = b.dataset.sbSeat; this._syncAudio(false); this.renderHud(); this.app && this.app.updateSanctuarySettings({ seating: this.settings.seating }, true); };
    });
    this.hudLayer.querySelectorAll("[data-sb-surf]").forEach((b) => {
      b.onclick = async () => {
        this.settings.surface = b.dataset.sbSurf;
        const sd = this.getSurfDef();
        await this._ensureSurfacePlate(sd);
        if (this.surfaceMat) { this.surfaceMat.uniforms.uMap.value = this.curSurfAlb; this.surfaceMat.uniforms.uNormal.value = this.curSurfNrm || this.curSurfAlb; }
        if (this.bookRoot) { this.bookRoot.position.y = sd.bookY; this.bookRoot.scale.setScalar(sd.bookScale); this.bookRoot.rotation.x = -sd.tilt; }
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ surface: this.settings.surface }, true);
      };
    });

    this.hudLayer.querySelectorAll("[data-sb-prop]").forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.sbProp;
        const cur = new Set(Array.isArray(this.settings.desk_items) ? this.settings.desk_items : []);
        if (chk.checked) {
          // Enforce sensible swap for drink slot if both checked? Allow both freely!
          cur.add(id);
        } else {
          cur.delete(id);
        }
        this.settings.desk_items = Array.from(cur);
        this.propNodes.forEach((n, k) => { n.grp.visible = cur.has(k); });
        this._applyLighting();
        this._syncAudio(false);
        this.app && this.app.updateSanctuarySettings({ desk_items: this.settings.desk_items }, true);
      };
    });

    this.hudLayer.querySelectorAll("[data-sb-int]").forEach((b) => {
      b.onclick = () => { this.settings.interior = b.dataset.sbInt; this._applyLighting(); this.renderHud(); this.app && this.app.updateSanctuarySettings({ interior: this.settings.interior }, true); };
    });
    if (q("#sbChkLamp")) q("#sbChkLamp").onchange = (e) => { this.settings.light_lamp = e.target.checked; this._applyLighting(); this.app && this.app.updateSanctuarySettings({ light_lamp: e.target.checked }, true); };
    if (q("#sbChkFire")) q("#sbChkFire").onchange = (e) => { this.settings.light_fire = e.target.checked; this._applyLighting(); this._syncAudio(true); this.app && this.app.updateSanctuarySettings({ light_fire: e.target.checked }, true); };
    this.hudLayer.querySelectorAll("[data-sb-win]").forEach((b) => {
      b.onclick = async () => {
        this.settings.light_window = b.dataset.sbWin;
        await this._loadOutdoorTex(this._outdoorFile(this.settings.light_window));
        this._applyLighting();
        this._syncAudio(true);
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ light_window: this.settings.light_window }, true);
      };
    });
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
          if (this.petRig) this.petRig.dismiss();
          this.app && this.app.updateSanctuarySettings({ pet_enabled: false }, true);
        } else {
          this.settings.pet_enabled = true;
          this.settings.pet_species = sp;
          const defB = (PET_BREEDS[sp] || PET_BREEDS.cat)[0].id;
          this.settings.pet_breed = defB;
          if (this.petRig) this.petRig.configure({ enabled: true, species: sp, breed: defB, color: this.settings.pet_color || "" });
          this.app && this.app.updateSanctuarySettings({ pet_enabled: true, pet_species: sp, pet_breed: defB }, true);
        }
        this.renderHud();
      };
    });
    this.hudLayer.querySelectorAll("[data-sb-breed]").forEach((b) => {
      b.onclick = () => {
        this.settings.pet_breed = b.dataset.sbBreed;
        if (this.petRig) this.petRig.configure({ enabled: true, species: this.settings.pet_species, breed: this.settings.pet_breed, color: this.settings.pet_color || "" });
        this.renderHud();
        this.app && this.app.updateSanctuarySettings({ pet_breed: this.settings.pet_breed }, true);
      };
    });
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

  unmount() {
    this.active = false;
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
    this.flushSketchesNow();
    if (window.STORM_SANCTUARY_AUDIO) window.STORM_SANCTUARY_AUDIO.stopAmbient();
    if (this._onResize) window.removeEventListener("resize", this._onResize);
    if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
    if (this._onPointerUp) window.removeEventListener("pointerup", this._onPointerUp);
    if (this._dom) {
      if (this._onPointerDown) this._dom.removeEventListener("pointerdown", this._onPointerDown);
      if (this._onPointerMove) this._dom.removeEventListener("pointermove", this._onPointerMove);
      if (this._onWheel) this._dom.removeEventListener("wheel", this._onWheel);
    }
    this._dom = null;
    if (this.petRig) { this.petRig.dispose(); this.petRig = null; }
    this.texCache.forEach((p) => p.then((tx) => tx && tx.dispose()));
    this.texCache.clear();
    if (this.texL) { this.texL.dispose(); this.texL = null; }
    if (this.texR) { this.texR.dispose(); this.texR = null; }
    if (this.texTurnF) { this.texTurnF.dispose(); this.texTurnF = null; }
    if (this.texTurnB) { this.texTurnB.dispose(); this.texTurnB = null; }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    if (this.container) {
      this.container.innerHTML = "";
      this.container.classList.add("hidden");
    }
  }
}

window.STORM_SANCTUARY_BOOK = new SanctuaryBookEngine();
