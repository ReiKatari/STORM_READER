/* STORM READER - PC-Only Photorealistic Animated Living Pets Module (v5 Wave 4)
 * 14 cat breeds + 14 dog breeds + 8 parrot breeds on studio chroma-matted plates
 * + Species-locked flight plates for ALL 8 parrot breeds (ZERO Macaw fallback mutation!)
 * + Flat wooden floor & hearth apron bounds clamping + 2D floor depth & perspective scaling
 * + Two-layer silhouette-projected paw contact AO + directional cast shadow (PET_SHADOW_FRAG)
 * + Room atmosphere lighting integration (window key + fireplace flank rim/bounce + shadow side)
 * + 2-segment knee/hock bending, spine sway, per-breed wingbeat dihedral + glide-vs-flap
 * + Talking parrot live beak chatter, crest raise & STORM HYPERION 2026 glass speech bubble
 */
import * as THREE from "/vendor/three.module.min.js";

function _logPetCatch(tag, err) {
  if (typeof window !== "undefined" && window.__STORM_DEBUG_LOG && typeof console !== "undefined") {
    console.debug("[SanctuaryPets:" + tag + "]", err);
  }
}

// Verified built-in .webp pet sprites present on disk before props_pets_meta.json arrives
const BUILTIN_WEBP_KEYS = new Set([
  "pet_cat_mainecoon_rest",
  "pet_cat_british_rest",
  "pet_cat_scottish_rest",
  "pet_cat_ragdoll_rest",
  "pet_cat_persian_rest",
  "pet_cat_russianblue_rest",
  "pet_cat_sphynx_rest",
  "pet_cat_black_rest",
  "pet_cat_bengal_rest",
  "pet_cat_calico_rest",
  "pet_dog_shiba_rest",
  "pet_dog_pomeranian_rest",
  "pet_dog_yorkie_rest",
  "pet_dog_labrador_rest",
  "pet_dog_dalmatian_rest",
  "pet_dog_shepherd_rest",
  "pet_dog_samoyed_rest",
  "pet_dog_beagle_rest",
  "pet_parrot_cockatoo_perch",
  "pet_parrot_lovebird_perch",
  "pet_parrot_amazon_perch",
  "pet_parrot_lorikeet_perch",
  // 7 dedicated species-locked parrot _fly.webp plates (Macaw uses pet_parrot_fly.png)
  "pet_parrot_cockatoo_fly",
  "pet_parrot_grey_fly",
  "pet_parrot_cockatiel_fly",
  "pet_parrot_budgie_fly",
  "pet_parrot_amazon_fly",
  "pet_parrot_lovebird_fly",
  "pet_parrot_lorikeet_fly",
  // 20 dedicated breed _walk.webp side-profile sprites
  "pet_cat_siberian_walk",
  "pet_cat_sib_maine_walk",
  "pet_cat_mainecoon_walk",
  "pet_cat_british_walk",
  "pet_cat_scottish_walk",
  "pet_cat_persian_walk",
  "pet_cat_ragdoll_walk",
  "pet_cat_russianblue_walk",
  "pet_cat_sphynx_walk",
  "pet_cat_black_walk",
  "pet_cat_bengal_walk",
  "pet_cat_calico_walk",
  "pet_dog_beagle_walk",
  "pet_dog_shiba_walk",
  "pet_dog_pomeranian_walk",
  "pet_dog_yorkie_walk",
  "pet_dog_labrador_walk",
  "pet_dog_dalmatian_walk",
  "pet_dog_shepherd_walk",
  "pet_dog_samoyed_walk",
]);

// All 29 quadruped standing/walking side-profile assets (20 .webp + 9 .png)
const _KNOWN_WALK_ASSETS = new Set([
  "pet_cat_fluffy_walk",
  "pet_cat_sleek_walk",
  "pet_cat_tabby_walk",
  "pet_cat_siberian_walk",
  "pet_cat_sib_maine_walk",
  "pet_cat_mainecoon_walk",
  "pet_cat_british_walk",
  "pet_cat_scottish_walk",
  "pet_cat_persian_walk",
  "pet_cat_ragdoll_walk",
  "pet_cat_russianblue_walk",
  "pet_cat_sphynx_walk",
  "pet_cat_black_walk",
  "pet_cat_bengal_walk",
  "pet_cat_calico_walk",
  "pet_dog_corgi_walk",
  "pet_dog_dachshund_walk",
  "pet_dog_frenchie_walk",
  "pet_dog_husky_walk",
  "pet_dog_poodle_walk",
  "pet_dog_retriever_walk",
  "pet_dog_beagle_walk",
  "pet_dog_shiba_walk",
  "pet_dog_pomeranian_walk",
  "pet_dog_yorkie_walk",
  "pet_dog_labrador_walk",
  "pet_dog_dalmatian_walk",
  "pet_dog_shepherd_walk",
  "pet_dog_samoyed_walk",
]);

const BUILTIN_EXISTING_KEYS = new Set([
  "pet_cat_fluffy_groom",
  "pet_cat_fluffy_rest",
  "pet_cat_sib_maine_blink",
  "pet_cat_sib_maine_groom",
  "pet_cat_sib_maine_rest",
  "pet_cat_siberian_blink",
  "pet_cat_siberian_desk",
  "pet_cat_siberian_groom",
  "pet_cat_siberian_rest",
  "pet_cat_sleek_groom",
  "pet_cat_sleek_rest",
  "pet_cat_tabby_blink",
  "pet_cat_tabby_desk",
  "pet_cat_tabby_groom",
  "pet_cat_tabby_rest",
  "pet_dog_corgi_blink",
  "pet_dog_corgi_rest",
  "pet_dog_corgi_tongue",
  "pet_dog_dachshund_rest",
  "pet_dog_dachshund_tongue",
  "pet_dog_frenchie_rest",
  "pet_dog_frenchie_tongue",
  "pet_dog_husky_rest",
  "pet_dog_husky_tongue",
  "pet_dog_poodle_blink",
  "pet_dog_poodle_rest",
  "pet_dog_poodle_tongue",
  "pet_dog_retriever_rest",
  "pet_dog_retriever_tongue",
  "pet_parrot_budgie_perch",
  "pet_parrot_cockatiel_perch",
  "pet_parrot_fly",
  "pet_parrot_grey_perch",
  "pet_parrot_macaw_perch",
  ..._KNOWN_WALK_ASSETS,
  ...BUILTIN_WEBP_KEYS,
]);

export const CAN_TALK_BREEDS = new Set(["african_grey", "macaw", "cockatoo", "amazon", "budgie"]);

// All 36 breeds map to their OWN dedicated photorealistic studio plate + accurate real-world sizeScale
// Every parrot species carries its OWN locked flyKey & flyUrl (NEVER falling back to Macaw!)
export const PET_BREEDS = {
  cat: [
    { id: "siberian", nameKey: "sanc_breed_siberian", optPack: "pet_cat_siberian", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 1.00, walkFallback: "pet_cat_fluffy_walk" },
    { id: "siberian_mainecoon", nameKey: "sanc_breed_sib_maine", optPack: "pet_cat_sib_maine", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 1.08, walkFallback: "pet_cat_fluffy_walk" },
    { id: "ginger_tabby", nameKey: "sanc_breed_ginger", optPack: "pet_cat_tabby", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.92, walkFallback: "pet_cat_tabby_walk" },
    { id: "maine_coon", nameKey: "sanc_breed_maine", optPack: "pet_cat_mainecoon", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 1.12, walkFallback: "pet_cat_fluffy_walk" },
    { id: "british_blue", nameKey: "sanc_breed_british", optPack: "pet_cat_british", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.96, walkFallback: "pet_cat_fluffy_walk" },
    { id: "scottish_fold", nameKey: "sanc_breed_scottish", optPack: "pet_cat_scottish", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.92, walkFallback: "pet_cat_fluffy_walk" },
    { id: "siamese", nameKey: "sanc_breed_siamese", optPack: "pet_cat_sleek", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.88, walkFallback: "pet_cat_sleek_walk" },
    { id: "ragdoll", nameKey: "sanc_breed_ragdoll", optPack: "pet_cat_ragdoll", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 1.04, walkFallback: "pet_cat_fluffy_walk" },
    { id: "bengal", nameKey: "sanc_breed_bengal", optPack: "pet_cat_bengal", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.96, walkFallback: "pet_cat_tabby_walk" },
    { id: "russian_blue", nameKey: "sanc_breed_russian_blue", optPack: "pet_cat_russianblue", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.90, walkFallback: "pet_cat_sleek_walk" },
    { id: "persian", nameKey: "sanc_breed_persian", optPack: "pet_cat_persian", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.94, walkFallback: "pet_cat_fluffy_walk" },
    { id: "sphynx", nameKey: "sanc_breed_sphynx", optPack: "pet_cat_sphynx", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.86, walkFallback: "pet_cat_sleek_walk" },
    { id: "black_cat", nameKey: "sanc_breed_black_cat", optPack: "pet_cat_black", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.90, walkFallback: "pet_cat_sleek_walk" },
    { id: "calico", nameKey: "sanc_breed_calico", optPack: "pet_cat_calico", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.92, walkFallback: "pet_cat_tabby_walk" },
  ],
  dog: [
    { id: "poodle", nameKey: "sanc_breed_poodle", optPack: "pet_dog_poodle", pack: "pet_dog_poodle", tint: "", blend: 0.0, sizeScale: 1.10, walkFallback: "pet_dog_poodle_walk" },
    { id: "corgi", nameKey: "sanc_breed_corgi", optPack: "pet_dog_corgi", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.98, walkFallback: "pet_dog_corgi_walk" },
    { id: "golden_retriever", nameKey: "sanc_breed_golden", optPack: "pet_dog_retriever", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.32, walkFallback: "pet_dog_retriever_walk" },
    { id: "husky", nameKey: "sanc_breed_husky", optPack: "pet_dog_husky", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.26, walkFallback: "pet_dog_husky_walk" },
    { id: "dachshund", nameKey: "sanc_breed_dachshund", optPack: "pet_dog_dachshund", pack: "pet_dog_dachshund", tint: "", blend: 0.0, sizeScale: 0.86, walkFallback: "pet_dog_dachshund_walk" },
    { id: "shiba_inu", nameKey: "sanc_breed_shiba", optPack: "pet_dog_shiba", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 1.06, walkFallback: "pet_dog_corgi_walk" },
    { id: "french_bulldog", nameKey: "sanc_breed_frenchie", optPack: "pet_dog_frenchie", pack: "pet_dog_frenchie", tint: "", blend: 0.0, sizeScale: 0.95, walkFallback: "pet_dog_frenchie_walk" },
    { id: "german_shepherd", nameKey: "sanc_breed_shepherd", optPack: "pet_dog_shepherd", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.38, walkFallback: "pet_dog_husky_walk" },
    { id: "pomeranian", nameKey: "sanc_breed_pomeranian", optPack: "pet_dog_pomeranian", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.80, walkFallback: "pet_dog_corgi_walk" },
    { id: "samoyed", nameKey: "sanc_breed_samoyed", optPack: "pet_dog_samoyed", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.24, walkFallback: "pet_dog_husky_walk" },
    { id: "labrador", nameKey: "sanc_breed_labrador", optPack: "pet_dog_labrador", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.28, walkFallback: "pet_dog_retriever_walk" },
    { id: "beagle", nameKey: "sanc_breed_beagle", optPack: "pet_dog_beagle", pack: "pet_dog_dachshund", tint: "", blend: 0.0, sizeScale: 1.02, walkFallback: "pet_dog_dachshund_walk" },
    { id: "yorkshire", nameKey: "sanc_breed_yorkshire", optPack: "pet_dog_yorkie", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.76, walkFallback: "pet_dog_corgi_walk" },
    { id: "dalmatian", nameKey: "sanc_breed_dalmatian", optPack: "pet_dog_dalmatian", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.22, walkFallback: "pet_dog_retriever_walk" },
  ],
  parrot: [
    { id: "macaw", nameKey: "sanc_breed_macaw", optPack: "pet_parrot_macaw_perch", pack: "pet_parrot_macaw_perch", flyKey: "pet_parrot_fly", flyUrl: "/sanctuary/tex/pet_parrot_fly.png", tint: "", blend: 0.0, sizeScale: 0.82 },
    { id: "cockatiel", nameKey: "sanc_breed_cockatiel", optPack: "pet_parrot_cockatiel_perch", pack: "pet_parrot_cockatiel_perch", flyKey: "pet_parrot_cockatiel_fly", flyUrl: "/sanctuary/tex/pet_parrot_cockatiel_fly.webp", tint: "", blend: 0.0, sizeScale: 0.58 },
    { id: "budgie", nameKey: "sanc_breed_budgie", optPack: "pet_parrot_budgie_perch", pack: "pet_parrot_budgie_perch", flyKey: "pet_parrot_budgie_fly", flyUrl: "/sanctuary/tex/pet_parrot_budgie_fly.webp", tint: "", blend: 0.0, sizeScale: 0.50 },
    { id: "african_grey", nameKey: "sanc_breed_african_grey", optPack: "pet_parrot_grey_perch", pack: "pet_parrot_grey_perch", flyKey: "pet_parrot_grey_fly", flyUrl: "/sanctuary/tex/pet_parrot_grey_fly.webp", tint: "", blend: 0.0, sizeScale: 0.68 },
    { id: "cockatoo", nameKey: "sanc_breed_cockatoo", optPack: "pet_parrot_cockatoo_perch", pack: "pet_parrot_cockatoo_perch", flyKey: "pet_parrot_cockatoo_fly", flyUrl: "/sanctuary/tex/pet_parrot_cockatoo_fly.webp", tint: "", blend: 0.0, sizeScale: 0.76 },
    { id: "lovebird", nameKey: "sanc_breed_lovebird", optPack: "pet_parrot_lovebird_perch", pack: "pet_parrot_lovebird_perch", flyKey: "pet_parrot_lovebird_fly", flyUrl: "/sanctuary/tex/pet_parrot_lovebird_fly.webp", tint: "", blend: 0.0, sizeScale: 0.54 },
    { id: "amazon", nameKey: "sanc_breed_amazon", optPack: "pet_parrot_amazon_perch", pack: "pet_parrot_amazon_perch", flyKey: "pet_parrot_amazon_fly", flyUrl: "/sanctuary/tex/pet_parrot_amazon_fly.webp", tint: "", blend: 0.0, sizeScale: 0.68 },
    { id: "lorikeet", nameKey: "sanc_breed_lorikeet", optPack: "pet_parrot_lorikeet_perch", pack: "pet_parrot_lorikeet_perch", flyKey: "pet_parrot_lorikeet_fly", flyUrl: "/sanctuary/tex/pet_parrot_lorikeet_fly.webp", tint: "", blend: 0.0, sizeScale: 0.62 },
  ],
};

function normalizeSpecies(species) {
  if (species === "dog") return "dog";
  if (species === "parrot") return "parrot";
  return "cat";
}

export function findBreedDef(species, breedId) {
  const sp = normalizeSpecies(species);
  const list = PET_BREEDS[sp];
  return list.find((b) => b.id === breedId) || list[0];
}

// Convert top-down UV [u, v_top] -> GL bottom-up UV [u, 1 - v_top]
function glUv(arr, fallbackX, fallbackY) {
  if (Array.isArray(arr) && arr.length >= 2) {
    const u = Number(arr[0]);
    const vt = Number(arr[1]);
    if (u <= 0.001 && vt <= 0.001) return [0.0, 0.0];
    return [u, 1.0 - vt];
  }
  return [fallbackX, fallbackY];
}

function getSanctuaryAudio() {
  if (typeof window === "undefined") return null;
  return window.StormSanctuaryAudio || window.STORM_SANCTUARY_AUDIO || null;
}

function getGlobalPetCache() {
  if (typeof window === "undefined") return null;
  if (!window.__STORM_SANCTUARY_PET_CACHE) {
    window.__STORM_SANCTUARY_PET_CACHE = {
      textures: new Map(),
      alphaBitmaps: new WeakMap(),
    };
  }
  return window.__STORM_SANCTUARY_PET_CACHE;
}

function getLiveSpeechAmplitude(audio) {
  if (typeof window !== "undefined") {
    const a1 = window.STORM_SANCTUARY_AUDIO;
    if (a1 && typeof a1.getSpeechAmplitude === "function") {
      const v = Number(a1.getSpeechAmplitude());
      if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
    }
  }
  if (audio && typeof audio.getSpeechAmplitude === "function") {
    const v = Number(audio.getSpeechAmplitude());
    if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
  }
  return -1;
}

// ZERO-WARP ANATOMICAL SKELETAL SKINNING VERTEX SHADER
// Pose modes:
//   0.0 = rest_floor   (rigid head bone, ear flicks, gentle vertical chest breath, optional free tail)
//   1.0 = walk_floor   (4-leg 2-segment knee/hock bending gait, weight transfer, spine sway, tail balance)
//   2.0 = rest_desk    (curled desk sleeping pose, rigid head lift/breath, zero belly shear)
//   3.0 = parrot_perch (claws 100% locked at uClawsV, rigid head nod/tilt, beak chatter & crest raise, tail bob)
//   4.0 = parrot_fly   (per-breed shoulder/wingtip articulated dihedral + glide-vs-flap OR own-plate fallback flap)
const PET_VERT = `
uniform float uBaseSize;
uniform float uAspect;
uniform vec2 uHeadCenter;
uniform vec2 uHeadPivot;
uniform vec2 uHeadRadius;
uniform float uHeadLiftY;
uniform float uHeadLookX;
uniform float uHeadTilt;
uniform vec2 uEarL;
uniform vec2 uEarR;
uniform float uEarFlickL;
uniform float uEarFlickR;
uniform vec2 uTailPivot;
uniform vec2 uTailTip;
uniform float uTailWidth;
uniform float uTailAmp;
uniform vec2 uShoulderL;
uniform vec2 uShoulderR;
uniform vec2 uWingTipL;
uniform vec2 uWingTipR;
uniform float uFlyFallbackFlap;
uniform float uGlideFactor;
uniform float uTalkPhase;
uniform float uTalkAmt;
uniform float uBreathPhase;
uniform float uTailPhase;
uniform float uHappyPhase;
uniform float uWalkPhase;
uniform float uWingPhase;
uniform float uPoseMode;
uniform float uBreath;
uniform float uMoving;
uniform float uTailWag;
uniform float uPetHappy;
uniform float uFlipX;
uniform float uClawsV;
uniform float uPantPhase;
uniform float uPantAmt;
uniform float uGroomPhase;
uniform float uGroomAmt;
uniform float uStretchAmt;
uniform float uBounceY;
uniform float uRufflePhase;
uniform float uRuffleAmt;
uniform float uBodyLeanX;
uniform float uSquashY;
uniform float uRiseAmt;
uniform float uPlayBowAmt;
uniform float uSniffPhase;
uniform float uSniffAmt;
varying vec2 vUv;

vec2 rotatePivotAspect(vec2 uvPt, vec2 pivot, float asp, float angle) {
  vec2 rel = vec2((uvPt.x - pivot.x) * asp, uvPt.y - pivot.y);
  float c = cos(angle);
  float s = sin(angle);
  vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
  vec2 d = rot - rel;
  return vec2(d.x / asp, d.y);
}

// Compute bone projection weight [0..1] along shoulder -> wingtip segment in aspect-corrected space
vec2 wingBoneWeight(vec2 p, vec2 sh, vec2 tip, float asp, float width) {
  vec2 seg = vec2((tip.x - sh.x) * asp, tip.y - sh.y);
  float len2 = max(0.001, dot(seg, seg));
  vec2 rel = vec2((p.x - sh.x) * asp, p.y - sh.y);
  float proj = clamp(dot(rel, seg) / len2, 0.0, 1.35);
  vec2 closest = seg * clamp(proj, 0.0, 1.15);
  float perpD = length(rel - closest);
  float w = smoothstep(0.06, 0.30, proj) * (1.0 - smoothstep(width * 0.45, width * 1.15, perpD));
  return vec2(w, proj);
}

void main() {
  vUv = uv;
  vec3 pos = position;
  float ux = uv.x;
  float vy = uv.y;
  float asp = max(0.28, uAspect);

  if (uPoseMode > 3.5) {
    // 4.0 = parrot_fly
    if (uFlyFallbackFlap > 0.5) {
      // Species-locked gentle wing-flap shader on the bird's OWN perch plate (NEVER mutates into another species!)
      float bodyBand = smoothstep(0.22, 0.42, vy) * (1.0 - smoothstep(0.68, 0.86, vy));
      float outerSide = smoothstep(0.10, 0.34, abs(ux - 0.50));
      float sideSign = ux < 0.50 ? -1.0 : 1.0;
      float flapWave = sin(uWingPhase) * mix(1.0, 0.28, clamp(uGlideFactor, 0.0, 1.0));
      float wingFlare = bodyBand * outerSide;
      pos.x += (sideSign * (0.045 + 0.055 * (0.5 + 0.5 * flapWave)) / asp) * wingFlare * uBaseSize;
      pos.y += (-flapWave * 0.042 + uGlideFactor * 0.022) * wingFlare * uBaseSize;
      pos.y += (-sin(uWingPhase) * 0.024) * (1.0 - wingFlare * 0.5) * uBaseSize;
      float tailBand = (1.0 - smoothstep(0.18, 0.34, vy));
      pos.x += (sin(uWingPhase - 0.6) * 0.018 / asp) * tailBand * uBaseSize;
    } else {
      // Per-breed articulated wingbeat dihedral + glide-vs-flap cycle using species shoulder/wingtip uniforms
      vec2 shL = uShoulderL;
      vec2 shR = uShoulderR;
      vec2 tipL = uWingTipL;
      vec2 tipR = uWingTipR;

      // Protect head & beak from wing deformation
      vec2 hRadF = max(uHeadRadius, vec2(0.16, 0.18));
      float hDistF = length((uv - uHeadCenter) / hRadF);
      float headProt = 1.0 - smoothstep(0.68, 1.05, hDistF);

      // Wing bone projection weights along species-specific shoulders -> wingtips
      vec2 wInfoL = wingBoneWeight(uv, shL, tipL, asp, 0.34);
      vec2 wInfoR = wingBoneWeight(uv, shR, tipR, asp, 0.32);
      // Disambiguate inner overlap by whichever wing bone is stronger
      float wingL = wInfoL.x * smoothstep(wInfoR.x - 0.08, wInfoR.x + 0.12, wInfoL.x + 0.05) * (1.0 - headProt * 0.92);
      float wingR = wInfoR.x * smoothstep(wInfoL.x - 0.08, wInfoL.x + 0.12, wInfoR.x + 0.05) * (1.0 - headProt * 0.92);
      float wProjL = wInfoL.y;
      float wProjR = wInfoR.y;

      // Smooth glide-vs-flap modulation + natural feather-tip phase lag + aerodynamic dihedral
      float glide = clamp(uGlideFactor, 0.0, 1.0);
      float flapScale = mix(1.0, 0.22, glide);
      float dihedral = glide * 0.15;
      float phL = uWingPhase + 0.14 - pow(wProjL, 1.35) * 0.48;
      float phR = uWingPhase - pow(wProjR, 1.35) * 0.48;
      float strokeL = sin(phL) * flapScale;
      float strokeR = sin(phR) * flapScale;

      float angL = (-strokeL * 0.44 + dihedral) * (0.45 + 0.55 * wProjL);
      float angR = (strokeR * 0.40 - dihedral) * (0.45 + 0.55 * wProjR);
      vec2 dL = rotatePivotAspect(uv, shL, asp, angL);
      vec2 dR = rotatePivotAspect(uv, shR, asp, angR);
      float sweepL = cos(phL) * 0.026 * flapScale * wingL * wProjL;
      float sweepR = cos(phR) * 0.024 * flapScale * wingR * wProjR;

      pos.x += (dL.x * wingL + dR.x * wingR + (sweepL + sweepR) / asp) * uBaseSize;
      pos.y += (dL.y * wingL + dR.y * wingR
             - strokeL * 0.044 * wingL * wProjL
             - strokeR * 0.040 * wingR * wProjR) * uBaseSize;

      // Aerodynamic torso lift on downstroke + stabilized head + trailing tail pitch balance
      float wingAny = clamp(max(wingL, wingR), 0.0, 1.0);
      float liftBob = (-sin(uWingPhase) * 0.026 * flapScale + sin(uWingPhase * 0.5) * 0.008 * glide);
      pos.y += liftBob * (1.0 - wingAny * 0.85) * uBaseSize;

      // Stabilized head focus during flight
      vec2 hDeltaF = rotatePivotAspect(uv, uHeadCenter, asp, uHeadTilt * 0.35);
      pos.x += hDeltaF.x * headProt * uBaseSize;
      pos.y += (hDeltaF.y - liftBob * 0.35) * headProt * uBaseSize;

      // Per-breed hinged tail balance
      if (uTailWidth > 0.001) {
        vec2 tVecF = uTailTip - uTailPivot;
        float tLen2F = max(0.0004, dot(tVecF, tVecF));
        float tProjF = clamp(dot(uv - uTailPivot, tVecF) / tLen2F, 0.0, 1.25);
        vec2 tCloseF = uTailPivot + tVecF * clamp(tProjF, 0.0, 1.0);
        float tMaskF = (1.0 - smoothstep(uTailWidth * 0.55, uTailWidth * 1.15, length(uv - tCloseF)))
                     * smoothstep(0.06, 0.28, tProjF) * (1.0 - wingAny) * (1.0 - headProt);
        pos.y += sin(uWingPhase - 0.62) * 0.022 * flapScale * pow(tProjF, 1.15) * tMaskF * uBaseSize;
      }
    }
  } else {
    // Wide rigid head+ears bone mask (1.0 out to 1.12 -> ZERO ear-tip shearing or clipping)
    vec2 hRad = max(uHeadRadius, vec2(0.24, 0.28));
    float hDist = length((uv - uHeadCenter) / hRad);
    float headLockLow = (uPoseMode > 2.5 && uPoseMode < 3.5)
      ? smoothstep(uClawsV + 0.04, uClawsV + 0.15, vy)
      : smoothstep(0.06, 0.20, vy);
    float headMask = (1.0 - smoothstep(1.12, 1.56, hDist)) * headLockLow;

    // Hinged tail projection along uTailPivot -> uTailTip (strictly disabled when uTailWidth <= 0.001)
    vec2 tVec = uTailTip - uTailPivot;
    float proj = 0.0;
    float tailMask = 0.0;
    if (uTailWidth > 0.001) {
      float tLen2 = max(0.0004, dot(tVec, tVec));
      proj = clamp(dot(uv - uTailPivot, tVec) / tLen2, 0.0, 1.25);
      vec2 closest = uTailPivot + tVec * clamp(proj, 0.0, 1.0);
      float tDist = length(uv - closest);
      float tBaseRamp = smoothstep(0.06, 0.28, proj);
      tailMask = (1.0 - smoothstep(uTailWidth * 0.52, uTailWidth * 1.14, tDist))
               * tBaseRamp
               * (1.0 - headMask);
      if (uPoseMode > 2.5 && uPoseMode < 3.5) {
        // Keep perch claws locked completely
        tailMask *= (1.0 - smoothstep(uClawsV - 0.04, uClawsV + 0.04, vy));
      }
    }

    if (uPoseMode > 0.5 && uPoseMode < 1.5) {
      // 1.0 = walk_floor / trot (side profile facing RIGHT, tail LEFT)
      // Upgraded 2-segment articulated knee/hock bending + weight transfer & spine sway!
      float legVert = (1.0 - smoothstep(0.28, 0.50, vy)) * (1.0 - headMask * 0.90) * (1.0 - tailMask);
      float kneeBend = pow(clamp(1.0 - vy / 0.46, 0.0, 1.0), 1.5) * legVert;
      float pawMask = (1.0 - smoothstep(0.14, 0.40, vy)) * legVert;

      // Rear legs band (ux ~ 0.10..0.50) split into trailing (rearA) & leading (rearB)
      float rearBand = smoothstep(0.08, 0.18, ux) * (1.0 - smoothstep(0.45, 0.53, ux));
      float rearSplit = smoothstep(0.26, 0.36, ux);
      float rearA = rearBand * (1.0 - rearSplit) * legVert;
      float rearB = rearBand * rearSplit * legVert;

      // Front legs band (ux ~ 0.48..0.92) split into trailing (frontA) & leading (frontB)
      float frontBand = smoothstep(0.46, 0.54, ux) * (1.0 - smoothstep(0.86, 0.96, ux));
      float frontSplit = smoothstep(0.62, 0.72, ux);
      float frontA = frontBand * (1.0 - frontSplit) * legVert;
      float frontB = frontBand * frontSplit * legVert;

      float strideAmp = 0.25 * uMoving;
      // Diagonal quadruped gait coupling: (frontB + rearA) vs (frontA + rearB)
      float phA = uWalkPhase;
      float phB = uWalkPhase + 3.14159265;
      vec2 rearPivot = vec2(0.32, 0.48);
      vec2 frontPivot = vec2(0.66, 0.46);

      // Upper limb swing around hip & shoulder
      vec2 dRearA = rotatePivotAspect(uv, rearPivot, asp, sin(phA) * strideAmp);
      vec2 dRearB = rotatePivotAspect(uv, rearPivot, asp, sin(phB) * strideAmp);
      vec2 dFrontA = rotatePivotAspect(uv, frontPivot, asp, sin(phB) * strideAmp);
      vec2 dFrontB = rotatePivotAspect(uv, frontPivot, asp, sin(phA) * strideAmp);

      // 2-segment lower limb knee/hock articulation (tucks during swing lift, extends on push-off)
      float swingRA = max(0.0, cos(phA));
      float swingRB = max(0.0, cos(phB));
      float swingFA = max(0.0, cos(phB));
      float swingFB = max(0.0, cos(phA));

      float hockX = (
        (-swingRA * 0.036 + max(0.0, -sin(phA)) * 0.014) * rearBand * (1.0 - rearSplit)
        + (-swingRB * 0.036 + max(0.0, -sin(phB)) * 0.014) * rearBand * rearSplit
        + (-swingFA * 0.042 + max(0.0, sin(phB)) * 0.012) * frontBand * (1.0 - frontSplit)
        + (-swingFB * 0.042 + max(0.0, sin(phA)) * 0.012) * frontBand * frontSplit
      ) * kneeBend * uMoving;

      float liftY = (
        swingRA * 0.036 * rearBand * (1.0 - rearSplit)
        + swingRB * 0.036 * rearBand * rearSplit
        + swingFA * 0.040 * frontBand * (1.0 - frontSplit)
        + swingFB * 0.040 * frontBand * frontSplit
      ) * (0.45 * pawMask + 0.55 * kneeBend) * uMoving;

      pos.x += (dRearA.x * rearA + dRearB.x * rearB + dFrontA.x * frontA + dFrontB.x * frontB + (hockX / asp)) * uBaseSize;
      pos.y += (dRearA.y * rearA + dRearB.y * rearB + dFrontA.y * frontA + dFrontB.y * frontB + liftY) * uBaseSize;

      // Natural whole-body gait cadence bob, forward weight transfer surge & undulating spine sway
      float upperMask = smoothstep(0.24, 0.52, vy);
      float bodyBob = abs(sin(uWalkPhase)) * 0.020 * uMoving * uBaseSize;
      pos.y += bodyBob * (0.40 + 0.60 * upperMask);
      float weightSurge = cos(uWalkPhase * 2.0) * 0.008 * uMoving * upperMask;
      float spineWave = sin(uWalkPhase * 2.0 + ux * 2.3) * 0.010 * uMoving * upperMask;
      pos.y += spineWave * uBaseSize;
      pos.x += ((uBodyLeanX * 0.022 + weightSurge) / asp) * upperMask * uBaseSize;

      // Stabilized rigid head focus while walking/trotting
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, uHeadTilt * 0.65);
      float headStabY = -abs(sin(uWalkPhase)) * 0.008 * uMoving;
      pos.x += (hDelta.x + (uHeadLookX / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + headStabY) * headMask * uBaseSize;

      // Natural balance sway on free walking tail
      if (tailMask > 0.001) {
        vec2 tDir = normalize(vec2(tVec.x * asp, tVec.y));
        vec2 tPerp = vec2(-tDir.y, tDir.x);
        float wag = sin(uTailPhase) * max(0.024, uTailAmp * 1.35) * uTailWag * pow(proj, 1.15);
        pos.x += (tPerp.x * wag / asp) * tailMask * uBaseSize;
        pos.y += (tPerp.y * wag) * tailMask * uBaseSize;
      }

      float bodyMask = (1.0 - headMask) * (1.0 - tailMask) * smoothstep(0.36, 0.72, vy);
      pos.y += (0.5 - 0.5 * cos(uBreathPhase)) * 0.005 * uBreath * bodyMask * uBaseSize;
      pos.y *= clamp(1.0 + uSquashY, 0.88, 1.12);
    } else if (uPoseMode > 2.5 && uPoseMode < 3.5) {
      // 3.0 = parrot_perch: CLAWS 100% LOCKED AT uClawsV
      float perchUpper = smoothstep(uClawsV + 0.04, uClawsV + 0.20, vy);
      float chestMask = perchUpper * (1.0 - headMask) * (1.0 - tailMask);
      float breath = 0.5 - 0.5 * cos(uBreathPhase);
      pos.y += breath * 0.0075 * min(1.12, uBreath) * chestMask * uBaseSize;

      // Talking parrot joyful head-bob, crest-raise & rhythmic beak chatter
      float talkBobY = sin(uTalkPhase * 2.4) * 0.018 * uTalkAmt;
      float talkTilt = sin(uTalkPhase * 1.2) * 0.11 * uTalkAmt;

      // Rigid curious head lift + tilt around neck pivot
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, uHeadTilt + talkTilt);
      pos.x += (hDelta.x + (uHeadLookX / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + talkBobY + sin(uHappyPhase) * 0.012 * uPetHappy) * headMask * uBaseSize;

      // Crest-raise on top crown & subtle beak-chatter pulse while speaking
      if (uTalkAmt > 0.01) {
        float crestZone = smoothstep(uHeadCenter.y + 0.03, uHeadCenter.y + 0.13, vy) * headMask;
        float crestLift = (0.015 + 0.010 * abs(sin(uTalkPhase * 3.0))) * uTalkAmt;
        pos.y += crestLift * crestZone * uBaseSize;

        vec2 beakPos = vec2(uHeadCenter.x - 0.06, uHeadCenter.y - 0.04);
        float beakMask = exp(-dot((uv - beakPos) / vec2(0.08, 0.06), (uv - beakPos) / vec2(0.08, 0.06))) * headMask;
        float chatter = (0.5 - 0.5 * cos(uTalkPhase * 11.5)) * 0.012 * uTalkAmt;
        pos.y -= chatter * beakMask * uBaseSize;
      }

      // Subtle feather preen shimmer & head-bob dance (strictly above claws)
      float rufWave = sin(uRufflePhase * 3.0) * 0.010 * uRuffleAmt * perchUpper;
      pos.x += (rufWave / asp) * (ux - 0.5) * 1.6 * uBaseSize;
      pos.y += (abs(sin(uRufflePhase)) * 0.018 * uRuffleAmt + uBounceY) * perchUpper * uBaseSize;
      pos.x += (uBodyLeanX * 0.038 / asp) * perchUpper * uBaseSize;

      // Gentle tail bob strictly below perch bar
      if (tailMask > 0.001) {
        float tBob = sin(uTailPhase) * uTailAmp * pow(proj, 1.25) * uTailWag;
        pos.x += (tBob / asp) * tailMask * uBaseSize;
        pos.y += abs(tBob) * -0.14 * tailMask * uBaseSize;
      }

      // Pivot squash cleanly around claws baseline so talons NEVER drift off the perch bar
      float clawsLocalY = uClawsV * uBaseSize;
      pos.y = clawsLocalY + (pos.y - clawsLocalY) * clamp(1.0 + uSquashY, 0.88, 1.12);
    } else {
      // 0.0 = rest_floor and 2.0 = rest_desk
      // 1) Gentle organic vertical chest/shoulder rise ONLY (ZERO lateral belly shear!)
      float chestMask = (1.0 - headMask) * (1.0 - tailMask)
                      * smoothstep(0.24, 0.48, vy)
                      * (1.0 - smoothstep(0.76, 0.94, vy));
      float breath = 0.5 - 0.5 * cos(uBreathPhase);
      float pantBounce = sin(uPantPhase) * 0.006 * uPantAmt;
      float purrWave = 0.5 - 0.5 * cos(uHappyPhase);
      pos.y += (breath * 0.0065 * min(1.15, uBreath) + pantBounce + purrWave * 0.0055 * uPetHappy) * chestMask * uBaseSize;

      // Expressive vertical posture kinematics (zero lateral stomach distortion)
      float upperMask = smoothstep(0.10, 0.34, vy);
      float archFactor = sin(clamp(ux, 0.0, 1.0) * 3.14159265);
      pos.y += uStretchAmt * 0.036 * archFactor * upperMask * uBaseSize;

      // Dog play-bow: front chest dips gently while rear stays lifted
      float frontBow = 1.0 - smoothstep(0.32, 0.68, ux);
      pos.y += uPlayBowAmt * (-0.036 * frontBow + 0.020 * (1.0 - frontBow)) * upperMask * uBaseSize;

      // Stand-up / dismiss anticipation & gentle weight shift
      pos.y += uRiseAmt * 0.040 * upperMask * uBaseSize;
      pos.y += uBounceY * upperMask * uBaseSize;
      pos.x += (uBodyLeanX * 0.024 / asp) * upperMask * uBaseSize;

      // 2) Hinged tail wag ONLY for pets with a free protruding tail (uTailWidth > 0.001)
      if (tailMask > 0.001) {
        vec2 tDir = normalize(vec2(tVec.x * asp, tVec.y));
        vec2 tPerp = vec2(-tDir.y, tDir.x);
        float tailSway = sin(uTailPhase) * uTailAmp * uTailWag * pow(proj, 1.15);
        pos.x += (tPerp.x * tailSway / asp) * tailMask * uBaseSize;
        pos.y += (tPerp.y * tailSway) * tailMask * uBaseSize;
      }

      // 3) Rigid head sway / nod / tilt / groom around neck pivot (ZERO cheek distortion)
      float gTilt = sin(uGroomPhase) * 0.050 * uGroomAmt;
      float gBobY = (0.5 - 0.5 * cos(uGroomPhase)) * -0.018 * uGroomAmt;
      float pNodY = sin(uPantPhase) * 0.006 * uPantAmt;
      float sniffY = sin(uSniffPhase) * 0.009 * uSniffAmt - 0.010 * uSniffAmt;
      float sniffX = cos(uSniffPhase * 0.5) * 0.008 * uSniffAmt;
      float totTilt = uHeadTilt + gTilt;
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, totTilt);
      pos.x += (hDelta.x + ((uHeadLookX + sniffX) / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + gBobY + pNodY + sniffY + purrWave * 0.006 * uPetHappy) * headMask * uBaseSize;

      // 4) Gentle non-folding ear-tip flicks (outward/upward only)
      float earZone = smoothstep(uHeadCenter.y + 0.06, uHeadCenter.y + 0.14, vy);
      if (uEarL.x > 0.01 && abs(uEarFlickL) > 0.001) {
        float el = exp(-dot((uv - uEarL) / 0.095, (uv - uEarL) / 0.095)) * earZone;
        pos.x += (uEarFlickL * 0.008 / asp) * el * uBaseSize;
        pos.y += (uEarFlickL * 0.003) * el * uBaseSize;
      }
      if (uEarR.x > 0.01 && abs(uEarFlickR) > 0.001) {
        float er = exp(-dot((uv - uEarR) / 0.095, (uv - uEarR) / 0.095)) * earZone;
        pos.x += (uEarFlickR * 0.008 / asp) * er * uBaseSize;
        pos.y += (uEarFlickR * 0.003) * er * uBaseSize;
      }
      pos.y *= clamp(1.0 + uSquashY, 0.88, 1.12);
    }
  }

  // Flip X horizontally for travel direction (walk/fly sprites face RIGHT)
  if (uFlipX < 0.0) {
    pos.x = -pos.x;
  }

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

// Photorealistic Room-Integrated Fragment Shader (directional window key + warm orange fireplace rim/bounce + shadow side + ambient room tint)
const PET_FRAG = `
uniform sampler2D uMap;
uniform sampler2D uBlinkMap;
uniform float uHasBlinkMap;
uniform sampler2D uAltMap;
uniform float uAltBlend;
uniform float uRestAspect;
uniform float uAltAspect;
uniform float uQuadAspect;
uniform vec3 uCoatTint;
uniform float uTintBlend;
uniform float uOpacity;
uniform float uAmbientGain;
uniform vec3 uAmbientTint;
uniform vec3 uFireColor;
uniform float uFireAmt;
uniform float uFireDirX;
uniform vec3 uWinColor;
uniform float uWinAmt;
uniform vec3 uGroundTint;
uniform float uContactAO;
uniform float uDepthTint;
uniform float uBlink;
uniform float uCanBlink;
uniform float uPetHappy;
uniform float uPoseMode;
uniform vec2 uEyeL;
uniform vec2 uEyeR;
uniform vec2 uEyeSize;
uniform float uFlipX;
varying vec2 vUv;

// Bottom-center anchored UV mapping so crossfading sprites NEVER stretch or lift paws
vec2 mapAspectUv(vec2 qUv, float sprAspect, float quadAspect) {
  float sx = quadAspect / max(0.05, sprAspect);
  return vec2((qUv.x - 0.5) * sx + 0.5, qUv.y);
}

vec4 sampleInBounds(sampler2D tex, vec2 p) {
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return vec4(0.0);
  return texture2D(tex, p);
}

// Tier 1: Real ECC-aligned photographic closed-eye plate sweep with full overlap at blink >= 0.92
vec3 applyRealBlinkCurtain(vec3 openCol, sampler2D blinkTex, vec2 uv, vec2 eyeC, vec2 eyeR, float blink) {
  if (eyeC.x < 0.01 || blink < 0.01) return openCol;
  vec2 rad = max(eyeR * 1.18, vec2(0.020, 0.020));
  vec2 e = (uv - eyeC) / rad;
  float ed = length(vec2(e.x * 0.78, e.y * 0.86));
  if (ed > 1.62) return openCol;

  float b = smoothstep(0.0, 0.95, blink);
  float seamY = -0.18 + 0.16 * e.x * e.x;
  float upperY = mix(1.22, seamY - 0.24, b);
  float lowerY = mix(-1.22, seamY + 0.24, b * 0.72);

  float upperClosed = smoothstep(upperY - 0.16, upperY + 0.14, e.y);
  float lowerClosed = 1.0 - smoothstep(lowerY - 0.14, lowerY + 0.16, e.y);
  float fullShut = smoothstep(0.90, 0.97, blink);
  float lidAmt = clamp(max(max(upperClosed, lowerClosed), fullShut), 0.0, 1.0);
  float orbitMask = 1.0 - smoothstep(0.95, 1.58, ed);

  float openZone = (1.0 - upperClosed) * (1.0 - lowerClosed) * (1.0 - fullShut);
  float shadowDist = clamp((upperY - e.y) / 0.34, 0.0, 1.0);
  float midFade = smoothstep(0.06, 0.28, blink) * (1.0 - smoothstep(0.84, 0.96, blink));
  float cornealShade = mix(1.0, 0.72 + 0.28 * shadowDist, openZone * orbitMask * midFade);

  vec4 shutSample = sampleInBounds(blinkTex, uv);
  vec3 shutCol = shutSample.a > 0.20 ? shutSample.rgb : openCol;
  vec3 shadedOpen = openCol * cornealShade;
  return mix(shadedOpen, shutCol, lidAmt * orbitMask);
}

// Tier 2: Universal anatomical overlapping eyelid closure (all 31 procedural cat, dog & parrot breeds)
vec3 applyAnatomicalEyelidBlink(vec3 col, sampler2D tex, vec2 uv, vec2 eyeC, vec2 eyeR, float blink) {
  if (eyeC.x < 0.01 || blink < 0.01) return col;
  vec2 rad = max(eyeR * 1.48, vec2(0.026, 0.026));
  vec2 e = (uv - eyeC) / rad;
  float ed = length(vec2(e.x * 0.86, e.y * 0.94));
  if (ed > 1.42) return col;

  float b = smoothstep(0.0, 0.94, blink);
  float seamY = -0.18 + 0.16 * e.x * e.x;
  float upperY = mix(1.18, seamY - 0.22, b);
  float lowerY = mix(-1.18, seamY + 0.22, b * 0.65);

  float eyeOrbit = 1.0 - smoothstep(0.90, 1.38, ed);
  float upperClosed = smoothstep(upperY - 0.16, upperY + 0.12, e.y);
  float lowerClosed = 1.0 - smoothstep(lowerY - 0.12, lowerY + 0.16, e.y);
  float fullShut = smoothstep(0.90, 0.97, blink);
  float lidMask = clamp(max(max(upperClosed, lowerClosed), fullShut), 0.0, 1.0) * eyeOrbit;

  // Sample natural eyelid fur/skin from orbital ring beside inner/outer corners & lower lid (NEVER forehead stripe)
  vec4 sOuter = sampleInBounds(tex, clamp(eyeC + vec2(-rad.x * 1.16, -rad.y * 0.12), vec2(0.004), vec2(0.996)));
  vec4 sInner = sampleInBounds(tex, clamp(eyeC + vec2( rad.x * 1.16, -rad.y * 0.12), vec2(0.004), vec2(0.996)));
  vec4 sLower = sampleInBounds(tex, clamp(eyeC + vec2((uv.x - eyeC.x) * 0.30, -rad.y * 1.16), vec2(0.004), vec2(0.996)));
  vec4 sUpper = sampleInBounds(tex, clamp(eyeC + vec2((uv.x - eyeC.x) * 0.25,  rad.y * 1.02), vec2(0.004), vec2(0.996)));

  float wO = step(0.35, sOuter.a);
  float wI = step(0.35, sInner.a);
  vec3 outerCorner = (wO + wI > 0.5)
    ? (sOuter.rgb * wO + sInner.rgb * wI) / (wO + wI)
    : (sLower.a > 0.35 ? sLower.rgb : col);
  vec3 lowerLid = sLower.a > 0.35 ? sLower.rgb : outerCorner;
  vec3 furColor = 0.5 * (outerCorner + lowerLid);
  if (sUpper.a > 0.35) {
    furColor = mix(furColor, sUpper.rgb, 0.20);
  }
  float lidShade = mix(0.84, 0.96, smoothstep(-0.75, 0.55, e.y))
                 * mix(1.0, 0.88, smoothstep(0.55, 1.05, e.y));
  vec3 lidColor = furColor * lidShade;

  float openZone = (1.0 - upperClosed) * (1.0 - lowerClosed) * (1.0 - fullShut);
  float belowLid = smoothstep(upperY - 0.48, upperY - 0.04, e.y)
                 * openZone * eyeOrbit * smoothstep(0.08, 0.32, blink) * (1.0 - smoothstep(0.82, 0.95, blink));
  vec3 outCol = mix(col, col * 0.76, belowLid * 0.65);
  outCol = mix(outCol, lidColor, lidMask);

  // Leading lash crease while blinking + crisp curved dark lash line along e.y == seamY when closed (blink > 0.72)
  float hFade = 1.0 - smoothstep(0.58, 1.02, abs(e.x));
  float activeLash = (1.0 - smoothstep(0.0, 0.20, abs(e.y - upperY))) * hFade * eyeOrbit
                   * smoothstep(0.10, 0.35, blink) * (1.0 - smoothstep(0.74, 0.92, blink));
  float seamFade = smoothstep(0.72, 0.92, blink);
  float seamLine = (1.0 - smoothstep(0.0, 0.16, abs(e.y - seamY))) * hFade * eyeOrbit * seamFade;
  float lashMask = clamp(max(activeLash * 0.72, seamLine * 0.92), 0.0, 1.0);
  vec3 seamDark = min(furColor * 0.26, vec3(0.14, 0.11, 0.10));
  return mix(outCol, seamDark, lashMask);
}

void main() {
  vec2 restUv = mapAspectUv(vUv, uRestAspect, uQuadAspect);
  vec2 altUv = mapAspectUv(vUv, uAltAspect, uQuadAspect);

  vec4 texA = sampleInBounds(uMap, restUv);
  vec4 texB = uAltBlend > 0.005 ? sampleInBounds(uAltMap, altUv) : texA;
  vec4 tex = mix(texA, texB, clamp(uAltBlend, 0.0, 1.0));
  if (tex.a < 0.08) discard;
  float softAlpha = smoothstep(0.08, 0.45, tex.a);

  vec3 colA = texA.rgb;
  float blinkAmt = clamp(max(uBlink, uPetHappy * 0.22), 0.0, 1.0);
  if (uCanBlink > 0.5 && blinkAmt > 0.01 && (uAltBlend < 0.5 || blinkAmt > 0.92)) {
    if (uHasBlinkMap > 0.5) {
      colA = applyRealBlinkCurtain(colA, uBlinkMap, restUv, uEyeL, uEyeSize, blinkAmt);
      colA = applyRealBlinkCurtain(colA, uBlinkMap, restUv, uEyeR, uEyeSize, blinkAmt);
    } else {
      colA = applyAnatomicalEyelidBlink(colA, uMap, restUv, uEyeL, uEyeSize, blinkAmt);
      colA = applyAnatomicalEyelidBlink(colA, uMap, restUv, uEyeR, uEyeSize, blinkAmt);
    }
  }
  float altMix = clamp(uAltBlend, 0.0, 1.0) * (1.0 - smoothstep(0.92, 0.98, blinkAmt));
  vec3 col = mix(colA, texB.rgb, altMix);

  // Chroma edge despill (kills green-screen rim spill) & dark-room white halo suppression
  float edgeM = 1.0 - smoothstep(0.35, 0.92, tex.a);
  col.g = mix(col.g, min(col.g, max(col.r, col.b) * 1.04), edgeM);
  float edgeLum = dot(col, vec3(0.299, 0.587, 0.114));
  float ambLum = dot(uAmbientTint * uAmbientGain, vec3(0.299, 0.587, 0.114));
  float darkBgFactor = 1.0 - smoothstep(0.32, 0.72, ambLum);
  float whiteFringe = edgeM * smoothstep(0.55, 0.92, edgeLum) * darkBgFactor;
  col = mix(col, col * 0.62 + uGroundTint * 0.14, whiteFringe * 0.78);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));

  // Coat tint preserves dark glossy eyes, pupils, nose, wet pink tongue, and bright white catchlights
  if (uTintBlend > 0.01) {
    float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
    float pinkGuard = smoothstep(0.08, 0.24, col.r - col.g) * smoothstep(0.02, 0.16, col.b - col.g * 0.72) * (1.0 - smoothstep(0.75, 0.95, lum));
    float eyePreserve = smoothstep(0.06, 0.18, lum) * (1.0 - smoothstep(0.78, 0.96, lum));
    float mask = eyePreserve * (1.0 - smoothstep(0.45, 0.85, sat) * 0.25) * (1.0 - pinkGuard * 0.65);
    vec3 tinted = mix(vec3(lum) * uCoatTint * 1.45, col * (uCoatTint * 1.35 + vec3(0.22)), 0.45);
    col = mix(col, clamp(tinted, 0.0, 1.0), uTintBlend * mask);
  }

  // 8-tap inward-feathered fur contour normal for directional room rim lighting
  vec2 rimUv = altMix > 0.80 ? altUv : restUv;
  float r1 = 0.016;
  float r2 = 0.032;
  float aR1 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(r1, 0.0)).a : sampleInBounds(uMap, rimUv + vec2(r1, 0.0)).a;
  float aL1 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(r1, 0.0)).a : sampleInBounds(uMap, rimUv - vec2(r1, 0.0)).a;
  float aU1 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(0.0, r1)).a : sampleInBounds(uMap, rimUv + vec2(0.0, r1)).a;
  float aD1 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(0.0, r1)).a : sampleInBounds(uMap, rimUv - vec2(0.0, r1)).a;
  float aR2 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(r2, 0.0)).a : sampleInBounds(uMap, rimUv + vec2(r2, 0.0)).a;
  float aL2 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(r2, 0.0)).a : sampleInBounds(uMap, rimUv - vec2(r2, 0.0)).a;
  float aU2 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(0.0, r2)).a : sampleInBounds(uMap, rimUv + vec2(0.0, r2)).a;
  float aD2 = altMix > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(0.0, r2)).a : sampleInBounds(uMap, rimUv - vec2(0.0, r2)).a;
  vec2 grad = vec2((aL1 - aR1) * 0.6 + (aL2 - aR2) * 0.4, (aD1 - aU1) * 0.6 + (aD2 - aU2) * 0.4);
  float gLen = length(grad);
  vec2 edgeN = gLen > 0.001 ? grad / gLen : vec2(0.0, 1.0);
  float minNeigh = min(min(aR2, aL2), min(aU2, aD2));
  float rimBand = (1.0 - smoothstep(0.14, 0.92, minNeigh)) * smoothstep(0.42, 0.95, tex.a) * 0.82;

  // Volumetric cylindrical room shading: world-space flank normal facing window vs fireplace
  float worldU = uFlipX < 0.0 ? (1.0 - vUv.x) : vUv.x;
  float surfNx = clamp((worldU - 0.5) * 2.0, -1.0, 1.0);
  float worldNx = edgeN.x * (uFlipX < 0.0 ? -1.0 : 1.0);

  // 1) Directional window key light (left window in shelf rooms, opposite fireplace)
  float winFace = clamp(-surfNx * uFireDirX * 0.68 + 0.34, 0.0, 1.0);
  float topCatch = smoothstep(0.18, 0.92, vUv.y);
  vec3 windowKey = uWinColor * (uWinAmt * (0.14 + 0.52 * winFace * (0.65 + 0.35 * topCatch)));

  // 2) Warm orange fireplace flank bounce (wraps warmly around hearth-facing side, strongest low/mid)
  float fireFace = clamp(surfNx * uFireDirX * 0.84 + 0.22, 0.0, 1.0);
  float hearthHeight = 1.0 - smoothstep(0.30, 0.98, vUv.y) * 0.35;
  vec3 fireBounce = uFireColor * (uFireAmt * (0.12 + 0.64 * pow(fireFace, 1.25) * hearthHeight));

  // 3) Subtle opposite-side shadow darkening + volumetric underside wrap so pet never looks pasted-on
  float domDir = clamp(uFireDirX * (uFireAmt * 0.95 - uWinAmt * 0.85), -1.0, 1.0);
  float awayFromKey = clamp(-surfNx * domDir, 0.0, 1.0);
  float shadowSide = mix(1.04, 0.78, awayFromKey * clamp(max(uFireAmt, uWinAmt), 0.15, 1.0));
  float underWrap = mix(0.86, 1.0, smoothstep(0.0, 0.28, vUv.y));

  // 4) Combine warm ambient room atmosphere + natural shaded ceiling (prevents bright sticker glow)
  vec3 roomEnv = ((uAmbientGain * uAmbientTint) + windowKey + fireBounce) * shadowSide * underWrap * uDepthTint;
  col *= clamp(roomEnv, vec3(0.20), vec3(1.02));

  // Subtle colored ambient fill in deep shadows matching room/hearth tone (kills sterile black studio shadows)
  float darkShadowMask = 1.0 - smoothstep(0.06, 0.34, lum);
  vec3 roomFill = mix(uAmbientTint * 0.12, uFireColor * 0.16, clamp(uFireAmt * 0.8, 0.0, 1.0));
  col += roomFill * darkShadowMask * (0.18 * uAmbientGain);

  // Silky directional fur silhouette rim highlights (warm orange hearth rim + cool/golden window rim)
  float fireRim = clamp(worldNx * uFireDirX * 0.90 + edgeN.y * 0.22, 0.0, 1.0) * rimBand;
  float winRim = clamp(-worldNx * uFireDirX * 0.76 + edgeN.y * 0.58, 0.0, 1.0) * rimBand;
  col += mix(col * 0.78 + vec3(0.16), vec3(1.0), 0.38) * uFireColor * (fireRim * uFireAmt * 0.44);
  col += mix(col * 0.78 + vec3(0.14), vec3(1.0), 0.30) * uWinColor * (winRim * uWinAmt * 0.30);

  // Deepened & broadened underside belly/haunch contact AO + surface bounce tint (mattress/rug/wood)
  bool isGroundedPose = (uPoseMode < 2.5);
  if (isGroundedPose) {
    bool isDeskRest = (uPoseMode > 1.5 && uPoseMode < 2.5);
    float aoBand = isDeskRest ? 0.30 : 0.24;
    float gBounce = 1.0 - smoothstep(0.0, 0.25, vUv.y);
    col = mix(col, col * 0.78 + uGroundTint * 0.22, gBounce * (isDeskRest ? 0.76 : 0.68));
    float minAO = clamp(uContactAO * (isDeskRest ? 0.84 : 0.90), 0.22, 0.72);
    float footAO = mix(minAO, 1.0, smoothstep(0.0, aoBand, vUv.y));
    float bellyTuck = mix(0.84, 1.0, smoothstep(0.0, 0.12, vUv.y));
    col *= footAO * bellyTuck;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.08), softAlpha * uOpacity);
}
`;

// Real GLSL silhouette-projected contact AO + directional cast shadow (floor2d & desk3d)
const PET_SHADOW_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PET_SHADOW_FRAG = `
uniform sampler2D uMap;
uniform sampler2D uAltMap;
uniform float uAltBlend;
uniform float uRestAspect;
uniform float uAltAspect;
uniform float uQuadAspect;
uniform float uBottomGap;
uniform float uMode; // 0 = floor2d, 1 = desk3d
uniform float uIsPerch; // 1 = parrot perch talon contact strip
uniform vec2 uLightSkew;
uniform float uOpacity;
uniform vec3 uShadowColor;
uniform float uFlipX;
varying vec2 vUv;

vec2 mapAspectUv(vec2 qUv, float sprAspect, float quadAspect) {
  float sx = quadAspect / max(0.05, sprAspect);
  return vec2((qUv.x - 0.5) * sx + 0.5, qUv.y);
}

float sampleTexAlpha(vec2 p) {
  vec2 q = vec2(uFlipX < 0.0 ? (1.0 - p.x) : p.x, p.y);
  vec2 rUv = mapAspectUv(q, uRestAspect, uQuadAspect);
  float aA = (rUv.x >= 0.0 && rUv.x <= 1.0 && rUv.y >= 0.0 && rUv.y <= 1.0)
    ? texture2D(uMap, rUv).a
    : 0.0;
  if (uAltBlend <= 0.01) return aA;
  vec2 aUv = mapAspectUv(q, uAltAspect, uQuadAspect);
  float aB = (aUv.x >= 0.0 && aUv.x <= 1.0 && aUv.y >= 0.0 && aUv.y <= 1.0)
    ? texture2D(uAltMap, aUv).a
    : 0.0;
  return mix(aA, aB, clamp(uAltBlend, 0.0, 1.0));
}

float sampleBlurAlpha(vec2 p, float spread) {
  float a = sampleTexAlpha(p) * 0.36;
  a += sampleTexAlpha(p + vec2(spread, 0.0)) * 0.16;
  a += sampleTexAlpha(p - vec2(spread, 0.0)) * 0.16;
  a += sampleTexAlpha(p + vec2(0.0, spread)) * 0.16;
  a += sampleTexAlpha(p - vec2(0.0, spread)) * 0.16;
  return a;
}

void main() {
  float alpha = 0.0;
  if (uIsPerch > 0.5) {
    // Tight subtle talon shadow right along the wooden perch bar
    vec2 dp = (vUv - vec2(0.50, 0.52)) * vec2(2.15, 2.50);
    float r2 = dot(dp, dp);
    alpha = exp(-r2 * 3.6) * smoothstep(1.0, 0.40, sqrt(r2)) * 0.72;
  } else if (uMode > 0.5) {
    // 1.0 = desk3d horizontal shadow plane centered directly under torso, paws & hindquarters
    vec2 sp = vec2((vUv.x - 0.5) * 1.44 + 0.5, (vUv.y - 0.5) * 1.18 + 0.5);

    // Densest ambient occlusion pool directly under resting body (paws -> belly -> haunches)
    vec2 contactUv = vec2(sp.x, clamp(sp.y * 0.66 + uBottomGap + 0.01, 0.0, 0.99));
    float rawContact = sampleBlurAlpha(contactUv, 0.028);
    float bandFade = smoothstep(0.06, 0.26, sp.y) * (1.0 - smoothstep(0.68, 0.98, sp.y));
    float contact = rawContact * bandFade * 0.92;

    // Directional cast shadow skewed along real 3D room keyLight/window/hearth direction (+X, +Z)
    vec2 castUv = vec2(
      sp.x - uLightSkew.x * (0.55 - sp.y) * 0.72 - uLightSkew.x * 0.14,
      clamp((sp.y + uLightSkew.y * 0.24) * 0.86 + uBottomGap, 0.0, 0.99)
    );
    float castSil = sampleBlurAlpha(castUv, 0.048);
    float castMask = castSil * smoothstep(0.0, 0.18, sp.y) * (1.0 - smoothstep(0.76, 1.04, sp.y)) * 0.44;

    // Soft cushion-indentation depression oval directly beneath body mass
    vec2 d = (vUv - vec2(0.50, 0.52)) * vec2(2.05, 2.25);
    float r2 = dot(d, d);
    float indentOval = exp(-r2 * 2.1) * (1.0 - smoothstep(0.25, 1.15, sqrt(r2))) * 0.36;

    float edgeFade = smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.90, 1.0, vUv.x))
                   * smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.90, 1.0, vUv.y));
    alpha = max(contact, castMask);
    alpha = clamp(alpha + indentOval * (1.0 - alpha * 0.72), 0.0, 0.94) * edgeFade;
  } else {
    // 0.0 = floor2d: Two-layer silhouette-projected paw contact AO + directional cast shadow!
    // Map wider shadow quad (1.46x) cleanly back into sprite U coordinates
    float spU = (vUv.x - 0.5) * 1.46 + 0.5;
    float pawLineV = 0.32;
    float relY = vUv.y - pawLineV;

    // Layer 1: Broadened paw & belly contact ambient occlusion pool spanning relY in [-0.14, +0.26]
    float baseV = clamp(uBottomGap, 0.0, 0.14);
    float s0 = sampleBlurAlpha(vec2(spU, baseV + 0.015), 0.010);
    float s1 = sampleBlurAlpha(vec2(spU, baseV + 0.055), 0.014);
    float s2 = sampleBlurAlpha(vec2(spU, baseV + 0.115), 0.020);
    float s3 = sampleBlurAlpha(vec2(spU, baseV + 0.190), 0.026);
    float baseContactSil = s0 * 0.44 + s1 * 0.30 + s2 * 0.17 + s3 * 0.09;
    float coreBand = exp(-pow((relY - 0.01) / 0.10, 2.0));
    float bodyPoolBand = smoothstep(-0.14, -0.02, relY) * (1.0 - smoothstep(0.10, 0.26, relY));
    float contactBand = clamp(max(coreBand * 0.95, bodyPoolBand * 0.82), 0.0, 1.0);
    float contactAO = clamp(baseContactSil * 1.62, 0.0, 1.0) * contactBand * 0.92;

    // Layer 2: Soft directional silhouette cast shadow sheared away from active window/fireplace light
    float dFloor = clamp((relY + 0.08) / 0.64, 0.0, 1.0);
    float castV = clamp(baseV + dFloor * (0.92 - baseV), 0.0, 0.99);
    float castU = spU - uLightSkew.x * dFloor * 0.58;
    float castBlur = 0.016 + dFloor * 0.044;
    float castSil = sampleBlurAlpha(vec2(castU, castV), castBlur);
    float heightFade = smoothstep(-0.10, 0.04, relY) * (1.0 - smoothstep(0.32, 0.94, dFloor));
    float castShadow = castSil * heightFade * 0.44;

    // Smooth quad-edge fade guarantees zero rectangular clipping artifacts
    float edgeFade = smoothstep(0.0, 0.11, vUv.x) * (1.0 - smoothstep(0.89, 1.0, vUv.x))
                   * smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
    alpha = clamp(max(contactAO, castShadow) + contactAO * castShadow * 0.18, 0.0, 0.92) * edgeFade;
  }
  alpha *= uOpacity;
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(uShadowColor, alpha);
}
`;

// Subtle dark polished hardwood floor reflection directly below resting pet paws
const PET_REFL_FRAG = `
uniform sampler2D uMap;
uniform float uOpacity;
uniform vec3 uFloorTint;
uniform float uFlipX;
varying vec2 vUv;
void main() {
  float down = 1.0 - vUv.y;
  float rx = uFlipX < 0.0 ? (1.0 - vUv.x) : vUv.x;
  vec2 refUv = vec2(rx, clamp(down * 0.82, 0.0, 1.0));
  vec4 c = texture2D(uMap, refUv);
  vec3 col = c.rgb * 0.50
    + texture2D(uMap, clamp(refUv + vec2(0.014, 0.0), vec2(0.0), vec2(1.0))).rgb * 0.25
    + texture2D(uMap, clamp(refUv - vec2(0.014, 0.0), vec2(0.0), vec2(1.0))).rgb * 0.25;
  float fade = exp(-down * 7.5) * smoothstep(1.0, 0.92, vUv.y);
  float alpha = c.a * fade * uOpacity;
  if (alpha < 0.005) discard;
  col = mix(col * 0.52, uFloorTint, 0.36);
  gl_FragColor = vec4(col, alpha);
}
`;

function makeHeartTex() {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext("2d");
  g.translate(32, 34);
  g.beginPath();
  g.moveTo(0, 18);
  g.bezierCurveTo(-24, 2, -26, -20, -10, -22);
  g.bezierCurveTo(-3, -22, 0, -15, 0, -12);
  g.bezierCurveTo(0, -15, 3, -22, 10, -22);
  g.bezierCurveTo(26, -20, 24, 2, 0, 18);
  g.closePath();
  const gr = g.createRadialGradient(-4, -8, 2, 0, -2, 26);
  gr.addColorStop(0, "#ffd4dc");
  gr.addColorStop(0.45, "#f4627e");
  gr.addColorStop(1, "rgba(218,62,92,0.85)");
  g.fillStyle = gr;
  g.fill();
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

function makeZzzTex() {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext("2d");
  g.font = "700 44px Georgia, serif";
  g.fillStyle = "rgba(244, 232, 206, 0.85)";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 4;
  g.fillText("z", 32, 34);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function detectHyperionBubbleTheme() {
  let isDark = true;
  let accent = "#4da3ff";
  try {
    if (typeof document !== "undefined" && document.documentElement) {
      const ds = document.documentElement.dataset || {};
      const theme = String(ds.theme || "").toLowerCase();
      if (theme === "day" || theme === "storm_day" || theme === "light") {
        isDark = false;
      }
      const cs = window.getComputedStyle ? window.getComputedStyle(document.documentElement) : null;
      if (cs) {
        const bg = cs.getPropertyValue("--bg") || cs.getPropertyValue("--surface") || "";
        const m = bg.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) {
          const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
          isDark = lum < 138;
        }
        const acc = (cs.getPropertyValue("--accent") || "").trim();
        if (acc) accent = acc;
      }
    }
  } catch (err) {
    _logPetCatch("theme", err);
  }
  return { isDark, accent };
}

function makeSpeechBubbleTexture(text, isReaction) {
  const cv = document.createElement("canvas");
  cv.width = 640;
  cv.height = 192;
  const g = cv.getContext("2d");
  if (!g) return { tex: null, aspect: 3.33 };

  const { isDark, accent } = detectHyperionBubbleTheme();
  const clean = String(text || "").trim().slice(0, 88);
  const fontStyle = isReaction ? "italic 600 28px 'Century Gothic', 'Segoe UI', sans-serif" : "600 30px 'Century Gothic', 'Segoe UI', sans-serif";
  g.font = fontStyle;

  // Word-wrap into 1 or 2 crisp lines
  const maxTextW = 540;
  const words = clean.split(/\s+/);
  const lines = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const test = cur ? (cur + " " + words[i]) : words[i];
    if (g.measureText(test).width <= maxTextW || !cur) {
      cur = test;
    } else {
      lines.push(cur);
      cur = words[i];
      if (lines.length >= 1) break;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) lines.length = 2;

  let widest = 0;
  for (let i = 0; i < lines.length; i++) {
    widest = Math.max(widest, g.measureText(lines[i]).width);
  }
  const padX = 36;
  const padY = 24;
  const lineH = 38;
  const boxW = Math.max(196, Math.min(608, Math.ceil(widest + padX * 2)));
  const boxH = Math.ceil(lines.length * lineH + padY * 2);
  const bx = Math.round((cv.width - boxW) * 0.5);
  const by = Math.round((cv.height - 24 - boxH) * 0.5);

  // Soft ambient glass drop shadow
  g.save();
  g.shadowColor = isDark ? "rgba(0, 0, 0, 0.55)" : "rgba(18, 24, 38, 0.24)";
  g.shadowBlur = 18;
  g.shadowOffsetY = 6;

  // STORM HYPERION 2026 frosted glass card (<= 8px logical radius = 14px at 2x DPI, ZERO capsules)
  drawRoundedRectPath(g, bx, by, boxW, boxH, 14);
  const grad = g.createLinearGradient(bx, by, bx, by + boxH);
  if (isDark) {
    grad.addColorStop(0, "rgba(22, 26, 36, 0.90)");
    grad.addColorStop(1, "rgba(14, 17, 24, 0.94)");
  } else {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.94)");
    grad.addColorStop(1, "rgba(242, 245, 250, 0.92)");
  }
  g.fillStyle = grad;
  g.fill();
  g.restore();

  // Bottom pointer caret
  const cx = cv.width * 0.5;
  const caretBaseY = by + boxH - 1;
  g.beginPath();
  g.moveTo(cx - 13, caretBaseY);
  g.lineTo(cx, caretBaseY + 15);
  g.lineTo(cx + 13, caretBaseY);
  g.closePath();
  g.fillStyle = isDark ? "rgba(14, 17, 24, 0.94)" : "rgba(242, 245, 250, 0.93)";
  g.fill();

  // Crisp 1px STORM HYPERION 2026 bevel border + subtle accent top highlight
  drawRoundedRectPath(g, bx + 1, by + 1, boxW - 2, boxH - 2, 13);
  g.strokeStyle = isDark ? "rgba(255, 255, 255, 0.22)" : "rgba(15, 23, 42, 0.18)";
  g.lineWidth = 2;
  g.stroke();

  g.beginPath();
  g.moveTo(bx + 16, by + 2);
  g.lineTo(bx + boxW - 16, by + 2);
  g.strokeStyle = accent;
  g.globalAlpha = isDark ? 0.55 : 0.45;
  g.lineWidth = 2.5;
  g.stroke();
  g.globalAlpha = 1.0;

  // High-contrast crisp text (#ffffff dark / #000000 light)
  g.font = fontStyle;
  g.fillStyle = isDark ? "#ffffff" : "#000000";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const textStartY = by + boxH * 0.5 - ((lines.length - 1) * lineH) * 0.5;
  for (let i = 0; i < lines.length; i++) {
    g.fillText(lines[i], cx, textStartY + i * lineH);
  }

  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.minFilter = THREE.LinearFilter;
  tx.magFilter = THREE.LinearFilter;
  tx.needsUpdate = true;
  return { tex: tx, aspect: cv.width / cv.height };
}

export class SanctuaryPetRig {
  static CAN_TALK_BREEDS = CAN_TALK_BREEDS;

  constructor(opts = {}) {
    this.mode = opts.mode === "desk3d" ? "desk3d" : "floor2d";
    const isFloor2d = this.mode === "floor2d";
    this._renderOrderBase = isFloor2d ? 32 : 3;
    this._floorZComp = 1.0;
    this.flightPitch = 0.0;
    this.bounds = Object.assign(
      {
        minX: -2.4,
        maxX: 2.4,
        baseY: this.mode === "desk3d" ? 0.0 : -1.6,
        z: isFloor2d ? -0.06 : 0.0,
        restZ: 0.0,
        exitOffset: 2.8,
        darkWoodFloor: true,
        floorWalk: null,
      },
      opts.bounds || {}
    );
    if (isFloor2d && typeof this.bounds.z === "number" && this.bounds.z < -0.06) {
      this._floorZComp = (14.0 - (-0.06)) / (14.0 - this.bounds.z);
      this.bounds.z = -0.06;
    }
    this._baseSize = opts.size || 1.48;
    this.size = this._baseSize;
    this.onGone = typeof opts.onGone === "function" ? opts.onGone : null;
    this.group = new THREE.Group();
    this.group.visible = false;

    // True 2D floor depth & perspective scaling state (0 = further back near bookcase, 1 = foreground)
    this.floorDepthT = 0.56;
    this.targetDepthT = 0.56;
    this.floorDepthRange = { zFront: -0.06, zBack: -0.34, bandY: 0.34 };
    this.floorZ = -0.18;

    const globalCache = getGlobalPetCache();
    this._usesGlobalCache = Boolean(globalCache);
    this.texCache = globalCache ? globalCache.textures : new Map();
    this.meta = null;
    this.loader = new THREE.TextureLoader();

    // Two-layer silhouette-projected paw contact AO + directional cast shadow (floor2d & desk3d)
    this.shadowUniforms = {
      uMap: { value: null },
      uAltMap: { value: null },
      uAltBlend: { value: 0.0 },
      uRestAspect: { value: 1.4 },
      uAltAspect: { value: 1.4 },
      uQuadAspect: { value: 1.4 },
      uBottomGap: { value: 0.0 },
      uMode: { value: this.mode === "desk3d" ? 1.0 : 0.0 },
      uIsPerch: { value: 0.0 },
      uLightSkew: { value: new THREE.Vector2(this.mode === "desk3d" ? 0.14 : -0.26, this.mode === "desk3d" ? 0.44 : 0.0) },
      uOpacity: { value: 0.90 },
      uShadowColor: { value: new THREE.Color("#180e07") },
      uFlipX: { value: 1.0 },
    };
    this.shadowMat = new THREE.ShaderMaterial({
      vertexShader: PET_SHADOW_VERT,
      fragmentShader: PET_SHADOW_FRAG,
      uniforms: this.shadowUniforms,
      transparent: true,
      depthTest: !isFloor2d,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this._baseSize, this._baseSize),
      this.shadowMat
    );
    this.contactShadowMesh.renderOrder = isFloor2d ? 28 : 1;
    this.contactShadowMesh.userData.isContactAO = true;
    this.group.add(this.contactShadowMesh);

    // Subtle dark polished hardwood floor reflection (floor2d only)
    this.reflUniforms = {
      uMap: { value: null },
      uOpacity: { value: 0.14 },
      uFloorTint: { value: new THREE.Color("#2b190f") },
      uFlipX: { value: 1.0 },
    };
    this.reflMat = new THREE.ShaderMaterial({
      vertexShader: PET_SHADOW_VERT,
      fragmentShader: PET_REFL_FRAG,
      uniforms: this.reflUniforms,
      transparent: true,
      depthTest: !isFloor2d,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.floorReflMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this._baseSize, this._baseSize * 0.55),
      this.reflMat
    );
    this.floorReflMesh.renderOrder = isFloor2d ? 29 : 2;
    this.floorReflMesh.visible = false;
    this.floorReflMesh.userData.isContactAO = true;
    this.group.add(this.floorReflMesh);

    // Bottom-anchored geometry: local y=0.000 is exact bottom paw edge
    const geo = new THREE.PlaneGeometry(this._baseSize, this._baseSize, 28, 28);
    geo.translate(0, this._baseSize * 0.5, 0);

    this.uniforms = {
      uMap: { value: null },
      uBlinkMap: { value: null },
      uHasBlinkMap: { value: 0.0 },
      uAltMap: { value: null },
      uAltBlend: { value: 0.0 },
      uRestAspect: { value: 1.4 },
      uAltAspect: { value: 1.4 },
      uQuadAspect: { value: 1.4 },
      uBaseSize: { value: this._baseSize },
      uAspect: { value: 1.4 },
      uHeadCenter: { value: new THREE.Vector2(0.25, 0.72) },
      uHeadPivot: { value: new THREE.Vector2(0.25, 0.52) },
      uHeadRadius: { value: new THREE.Vector2(0.18, 0.24) },
      uHeadLiftY: { value: 0.0 },
      uHeadLookX: { value: 0.0 },
      uHeadTilt: { value: 0.0 },
      uEarL: { value: new THREE.Vector2(0.0, 0.0) },
      uEarR: { value: new THREE.Vector2(0.0, 0.0) },
      uEarFlickL: { value: 0.0 },
      uEarFlickR: { value: 0.0 },
      uTailPivot: { value: new THREE.Vector2(0.90, 0.26) },
      uTailTip: { value: new THREE.Vector2(0.60, 0.14) },
      uTailWidth: { value: 0.14 },
      uTailAmp: { value: 0.022 },
      // Per-breed parrot flight wing & shoulder rig uniforms
      uShoulderL: { value: new THREE.Vector2(0.56, 0.48) },
      uShoulderR: { value: new THREE.Vector2(0.64, 0.48) },
      uWingTipL: { value: new THREE.Vector2(0.22, 0.78) },
      uWingTipR: { value: new THREE.Vector2(0.88, 0.74) },
      uFlyFallbackFlap: { value: 0.0 },
      uGlideFactor: { value: 0.0 },
      // Live talking parrot beak & crest animation
      uTalkPhase: { value: 0.0 },
      uTalkAmt: { value: 0.0 },
      uBreathPhase: { value: 0 },
      uTailPhase: { value: 0 },
      uHappyPhase: { value: 0 },
      uWalkPhase: { value: 0 },
      uWingPhase: { value: 0 },
      uPoseMode: { value: this.mode === "desk3d" ? 2.0 : 0.0 },
      uBreath: { value: 1.0 },
      uMoving: { value: 0 },
      uTailWag: { value: 1.0 },
      uPetHappy: { value: 0 },
      uFlipX: { value: 1.0 },
      uClawsV: { value: 0.30 },
      uCoatTint: { value: new THREE.Color("#ffffff") },
      uTintBlend: { value: 0 },
      uOpacity: { value: 1.0 },
      uAmbientGain: { value: this.mode === "desk3d" ? 0.80 : 0.54 },
      uAmbientTint: { value: new THREE.Color("#e8e4de") },
      uFireColor: { value: new THREE.Color("#ff9c4e") },
      uFireAmt: { value: 0.45 },
      uFireDirX: { value: this.mode === "desk3d" ? -1.0 : 1.0 },
      uWinColor: { value: new THREE.Color("#c8daf6") },
      uWinAmt: { value: 0.28 },
      uGroundTint: { value: new THREE.Color("#2b1c12") },
      uContactAO: { value: 0.42 },
      uDepthTint: { value: 1.0 },
      uBlink: { value: 0 },
      uCanBlink: { value: 1.0 },
      uPantPhase: { value: 0.0 },
      uPantAmt: { value: 0.0 },
      uGroomPhase: { value: 0.0 },
      uGroomAmt: { value: 0.0 },
      uStretchAmt: { value: 0.0 },
      uBounceY: { value: 0.0 },
      uRufflePhase: { value: 0.0 },
      uRuffleAmt: { value: 0.0 },
      uBodyLeanX: { value: 0.0 },
      uSquashY: { value: 0.0 },
      uRiseAmt: { value: 0.0 },
      uPlayBowAmt: { value: 0.0 },
      uSniffPhase: { value: 0.0 },
      uSniffAmt: { value: 0.0 },
      uEyeL: { value: new THREE.Vector2(0.20, 0.70) },
      uEyeR: { value: new THREE.Vector2(0.32, 0.70) },
      uEyeSize: { value: new THREE.Vector2(0.032, 0.038) },
    };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PET_VERT,
      fragmentShader: PET_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthTest: !isFloor2d,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = isFloor2d ? 32 : 3;
    this.mesh.userData.isPet = true;
    if (this.mode === "desk3d") {
      this.depthMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: null,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
      });
      this.mesh.customDepthMaterial = this.depthMat;
      this.mesh.castShadow = false;
    } else {
      this.depthMat = null;
    }
    this.group.add(this.mesh);

    // Floating heart & zzz particles
    this.heartTex = makeHeartTex();
    this.zzzTex = makeZzzTex();
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.group.add(this.particleGroup);

    // Talking parrot STORM HYPERION 2026 frosted-glass speech bubble sprite
    this.speechBubbleSprite = null;
    this.speechBubbleTex = null;
    this.speechBubbleOpacity = 0.0;
    this.speechBubbleTargetOpacity = 0.0;
    this.speechBubbleFadeTimer = 0.0;
    this.isSpeaking = false;
    this.currentSpeechText = "";
    this.talkPhase = 0.0;
    this.talkAmt = 0.0;
    this.speechCooldown = 0.0;
    this.glideFactor = 0.0;
    this.flightCycleTime = 0.0;

    if (isFloor2d) {
      this.setRenderOrder(32);
    }

    // Offscreen 64x64 alpha bitmap cache for pixel-accurate hitTest (shared in global cache)
    this.alphaBitmapCache = globalCache ? globalCache.alphaBitmaps : new WeakMap();
    this._hitCanvas = null;
    this._hitCtx = null;

    // 3D surface grounding context (duvet/cushion sink, camera pitch, exact surface bounds)
    this.surfaceCtx = {
      surface: null,
      seatY: null,
      sinkY: 0.0,
      pitchRad: -0.50,
      bounds: null,
    };

    // Preallocated dirty-check state for zero-GC setLighting()
    this._lastLightState = {
      ambientGain: NaN,
      ambientTint: "",
      fireColor: "",
      fireAmt: NaN,
      fireDirX: NaN,
      winColor: "",
      winAmt: NaN,
      groundTint: "",
      contactAO: NaN,
      shadowColor: "",
      shadowOpacity: NaN,
      reflOpacity: NaN,
    };
    this._sawLiveRms = false;
    this.recallTimer = 55.0 + Math.random() * 40.0;

    // Core state
    this.enabled = false;
    this.species = "cat";
    this.breedId = "ginger_tabby";
    this.breedSizeScale = 0.92;
    this.coatColor = "";
    this.perchPoints = [];
    this.activePerchIdx = 0;
    this.flightArc = null;
    this.curStretch = 0.0;
    this.tgtStretch = 0.0;
    this.curBounceY = 0.0;
    this.curRuffleAmt = 0.0;
    this.rufflePhase = 0.0;
    this.curBodyLeanX = 0.0;
    this.tgtBodyLeanX = 0.0;
    this.curSquashY = 0.0;
    this.tgtSquashY = 0.0;
    this.curRiseAmt = 0.0;
    this.tgtRiseAmt = 0.0;
    this.curPlayBow = 0.0;
    this.tgtPlayBow = 0.0;
    this.curSniffAmt = 0.0;
    this.sniffPhase = 0.0;
    this.walkScaleFactor = 1.0;
    this.curOpacity = 1.0;
    this.perchHopOffsetX = 0.0;
    this.baseShadowOpacity = 0.94;
    this.pack = "pet_cat_tabby";
    this.resolvedKeys = { rest: "pet_cat_tabby_rest", walk: "pet_cat_tabby_walk", fly: null, flyUrl: null, blink: null, tongue: null, groom: null };
    this.hasDedicatedFlyTex = false;
    this.isFallbackNonParrot = false;
    this.clawsV = 0.30;
    this.canBlink = true;
    this.state = "gone";
    this.animState = "idle";
    this.stateTimer = 0;

    // Multi-stage locomotion & dismiss state
    this.dismissStage = "none";
    this.dismissTimer = 0;
    this.dismissPrepareDur = 0.38;
    this.dismissPrepareSwapped = false;
    this.dismissStartX = 0;
    this.dismissStartY = 0;
    this.dismissStartZ = 0;
    this.dismissArc = null;
    this.transitionStage = "none";
    this.transitionTimer = 0;
    this.pendingWalkTargetX = 0;
    this.pendingWalkTargetDepthT = 0.56;
    this.pendingWalkTrot = false;

    // Rich autonomous idle animation state
    this.idleState = "relaxed";
    this.idleTimer = 3.2;
    this.altBlend = 0.0;
    this.altTargetBlend = 0.0;
    this.altMode = "none";
    this.pantPhase = 0.0;
    this.pantAmt = 0.0;
    this.groomPhase = 0.0;
    this.groomAmt = 0.0;
    this.exprSoundTimer = 0.0;
    this.curHeadLift = 0;
    this.tgtHeadLift = 0;
    this.curHeadLookX = 0;
    this.tgtHeadLookX = 0;
    this.curHeadTilt = 0;
    this.tgtHeadTilt = 0;
    this.curTailAmp = 0.022;
    this.tgtTailAmp = 0.022;
    this.tailStyle = "swish";

    // Ear-tip flick timers
    this.earTimer = 2.8;
    this.earFlickL = 0;
    this.earFlickR = 0;
    this.earFlickAge = 99;
    this.earFlickSide = 0;

    // Double-blink queue
    this.blinkTimer = 2.2;
    this.blinkPhase = -1;
    this.blinkDur = 0.24;
    this.doubleBlinkQueued = false;
    this.blinkAmt = 0;

    // External cursor / alert triggers
    this.cursorNdcX = 0;
    this.cursorNdcY = 0;
    this.cursorNear = 0;
    this.alertTimer = 0;
    this.alertStrength = 0;
    this.forcedBehavior = null;

    this.x = this.bounds.minX;
    this.y = this.bounds.baseY;
    this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
    this.targetX = 0;
    this.targetY = this.bounds.baseY;
    this.perchAnchor = {
      x: typeof this.bounds.perchX === "number" ? this.bounds.perchX : (this.bounds.minX + this.bounds.maxX) * 0.5,
      barY: typeof this.bounds.perchY === "number" ? this.bounds.perchY : this.bounds.baseY + this.size * 0.5,
      z: typeof this.bounds.perchZ === "number" ? this.bounds.perchZ : this.z,
    };

    this.walkDir = 1;
    this.breathPhase = 0;
    this.tailPhase = 0;
    this.happyPhase = 0;
    this.walkPhase = 0;
    this.wingPhase = 0;
    this.happyLevel = 0;
    this.petCooldown = 0;
    this.heartTimer = 0;
    this.zzzTimer = 0;
    this.voiceCooldown = 0;
    this.parrotAltVoice = 0;
    this.restTex = null;
    this.walkTex = null;
    this.flyTex = null;
    this.blinkTex = null;
    this.tongueTex = null;
    this.groomTex = null;
    this.readyPromise = Promise.resolve();
    this.loadSeq = 0;
    this.lastCfg = null;

    if (opts.bounds && opts.bounds.floorWalk) {
      this._applyFloorWalkConfig(opts.bounds.floorWalk, opts.bounds);
    }
    if (opts.surfaceContext && typeof opts.surfaceContext === "object") {
      this.setSurfaceContext(opts.surfaceContext);
    }
    this._layoutShadows();
  }

  get breed() {
    return this.breedId;
  }

  set breed(v) {
    this.breedId = v;
  }

  get speechSprite() {
    return this.speechBubbleSprite;
  }

  _hasAssetKey(key) {
    if (!key) return false;
    if (this.meta) {
      if (this.meta.pets && typeof this.meta.pets === "object" && Object.prototype.hasOwnProperty.call(this.meta.pets, key)) {
        return true;
      }
      if (this.meta.pet_sprite_metrics && typeof this.meta.pet_sprite_metrics === "object" && Object.prototype.hasOwnProperty.call(this.meta.pet_sprite_metrics, key)) {
        return true;
      }
    }
    return BUILTIN_EXISTING_KEYS.has(key);
  }

  _resolveSpritePlan(species, breedDef) {
    const fallbackRest = `${breedDef.pack}_rest`;
    const fallbackWalk = `${breedDef.pack}_walk`;

    if (species === "parrot") {
      // P0-409 STRICT SPECIES LOCK: EVERY parrot breed uses its OWN perch & flight plates!
      // NEVER fall back to pet_parrot_fly (Macaw) for any non-Macaw breed!
      const perchKey = breedDef.optPack || breedDef.pack;
      const ownFlyKey = breedDef.flyKey || (breedDef.id === "macaw" ? "pet_parrot_fly" : perchKey.replace(/_perch$/, "_fly"));
      const ownFlyUrl = breedDef.flyUrl || null;
      return {
        restKey: perchKey,
        walkKey: ownFlyKey,
        flyKey: ownFlyKey,
        flyUrl: ownFlyUrl,
        blinkKey: null,
        tongueKey: null,
        groomKey: null,
        usedOpt: true,
        usedDeskOpt: false,
        isFallbackNonParrot: false,
      };
    }

    let basePack = breedDef.pack;
    let usedOpt = false;
    if (breedDef.optPack && this._hasAssetKey(`${breedDef.optPack}_rest`)) {
      basePack = breedDef.optPack;
      usedOpt = true;
    }
    let restKey = `${basePack}_rest`;
    if (!this._hasAssetKey(restKey)) {
      restKey = fallbackRest;
    }

    // Resolve dedicated breed _walk first, then breed walkFallback, then pack walk
    const ownWalkKey = `${basePack}_walk`;
    let walkKey = restKey;
    if (this._hasAssetKey(ownWalkKey)) {
      walkKey = ownWalkKey;
    } else if (breedDef.walkFallback && this._hasAssetKey(breedDef.walkFallback)) {
      walkKey = breedDef.walkFallback;
    } else if (this._hasAssetKey(fallbackWalk)) {
      walkKey = fallbackWalk;
    }

    // Bind blink/tongue/groom STRICTLY to matching basePack so one breed NEVER morphs into another breed
    const blinkKey = this._hasAssetKey(`${basePack}_blink`) ? `${basePack}_blink` : null;
    const tongueKey = (species === "dog" && this._hasAssetKey(`${basePack}_tongue`)) ? `${basePack}_tongue` : null;
    const groomKey = (species === "cat" && this._hasAssetKey(`${basePack}_groom`)) ? `${basePack}_groom` : null;
    return {
      restKey,
      walkKey,
      flyKey: null,
      flyUrl: null,
      blinkKey,
      tongueKey,
      groomKey,
      usedOpt,
      usedDeskOpt: false,
      isFallbackNonParrot: false,
    };
  }

  _applyCoatTint(breedDef, coatColor, plan) {
    if (coatColor && /^#[0-9a-fA-F]{6}$/.test(coatColor)) {
      this.uniforms.uCoatTint.value.set(coatColor);
      this.uniforms.uTintBlend.value = 0.62;
    } else if (breedDef.tint && !(breedDef.optTintOnFallbackOnly && plan.usedOpt)) {
      this.uniforms.uCoatTint.value.set(breedDef.tint);
      this.uniforms.uTintBlend.value = breedDef.blend || 0.35;
    } else {
      this.uniforms.uCoatTint.value.set("#ffffff");
      this.uniforms.uTintBlend.value = 0.0;
    }
  }

  setMeta(meta) {
    this.reloadMeta(meta);
  }

  reloadMeta(meta) {
    this.meta = meta || null;
    if (!this.enabled || !this.lastCfg) return;
    const breedDef = findBreedDef(this.species, this.breedId);
    const plan = this._resolveSpritePlan(this.species, breedDef);
    this._applyCoatTint(breedDef, this.coatColor, plan);
    if (
      plan.restKey !== this.resolvedKeys.rest ||
      plan.walkKey !== this.resolvedKeys.walk ||
      plan.flyKey !== this.resolvedKeys.fly ||
      plan.blinkKey !== this.resolvedKeys.blink ||
      plan.tongueKey !== this.resolvedKeys.tongue ||
      plan.groomKey !== this.resolvedKeys.groom
    ) {
      this._loadPlan(plan, breedDef, false);
    } else {
      this._syncMetaMetrics(this._currentTexKey());
    }
  }

  setRenderOrder(base = 32) {
    const b = Number.isFinite(base) ? base : 32;
    this._renderOrderBase = b;
    this.group.renderOrder = b;
    if (this.contactShadowMesh) this.contactShadowMesh.renderOrder = b - 4;
    if (this.floorReflMesh) this.floorReflMesh.renderOrder = b - 3;
    if (this.mesh) this.mesh.renderOrder = b;
    if (this.particleGroup) this.particleGroup.renderOrder = b + 1;
    if (this.speechBubbleSprite) this.speechBubbleSprite.renderOrder = b + 4;
  }

  _unlockAudioSafe() {
    const audio = getSanctuaryAudio();
    if (audio && typeof audio.unlock === "function") {
      try {
        audio.unlock();
      } catch (err) {
        _logPetCatch("audioUnlock", err);
      }
    }
  }

  _playPetVoice(kind) {
    const audio = getSanctuaryAudio();
    if (!audio) return;
    if (typeof audio.playPetVoice === "function") {
      audio.playPetVoice(this.species, kind, this.breedId);
    } else if (typeof audio.playPetSound === "function") {
      audio.playPetSound(this.species, kind, this.breedId);
    }
  }

  _playPetSfx(kind) {
    const audio = getSanctuaryAudio();
    if (!audio) return;
    if (typeof audio.playPetSfx === "function") {
      audio.playPetSfx(kind, this.species, this.breedId);
    } else if (typeof audio.playPetSound === "function") {
      audio.playPetSound(this.species, kind, this.breedId);
    }
  }

  _projectFloor2dCoords(x, y, rawZ) {
    if (this.mode !== "floor2d") return { x, y, z: rawZ };
    const safeZ = Math.max(-0.06, typeof rawZ === "number" ? rawZ : -0.06);
    if (typeof rawZ === "number" && rawZ < safeZ) {
      const comp = (14.0 - safeZ) / (14.0 - rawZ);
      return { x: x * comp, y: y * comp, z: safeZ };
    }
    return { x, y, z: safeZ };
  }

  _getFloorPerspectiveScale() {
    if (this.mode !== "floor2d" || this.species === "parrot") return 1.0;
    // Perspective scaling along wooden floorboards: smaller further back (0.88x), larger near foreground (1.08x)
    return 0.88 + Math.max(0.0, Math.min(1.0, this.floorDepthT)) * 0.20;
  }

  _getFloorDepthYOffset() {
    if (this.mode !== "floor2d" || this.species === "parrot") return 0.0;
    // Back toward bookcase = higher screen Y along perspective floor; foreground = lower screen Y
    const bandY = (this.floorDepthRange && typeof this.floorDepthRange.bandY === "number")
      ? this.floorDepthRange.bandY
      : (this.size * 0.22);
    return (0.56 - Math.max(0.0, Math.min(1.0, this.floorDepthT))) * bandY;
  }

  _syncFloorDepthMetrics() {
    if (this.mode !== "floor2d" || this.species === "parrot") {
      this.uniforms.uDepthTint.value = 1.0;
      return;
    }
    const t = Math.max(0.0, Math.min(1.0, this.floorDepthT));
    const zBack = this.floorDepthRange ? this.floorDepthRange.zBack : -0.34;
    const zFront = this.floorDepthRange ? this.floorDepthRange.zFront : -0.06;
    this.floorZ = zBack + (zFront - zBack) * t;
    // Subtle atmospheric depth grading (slightly deeper ambient shade toward bookcase, warmer/clearer in foreground)
    this.uniforms.uDepthTint.value = 0.92 + t * 0.09;
    this.y = this.bounds.baseY + this._getFloorDepthYOffset();
  }

  _clampFloorX(rawX) {
    const minX = typeof this.bounds.minX === "number" ? this.bounds.minX : -3.5;
    let maxX = typeof this.bounds.maxX === "number" ? this.bounds.maxX : 3.5;
    if (typeof this.bounds.hearthApronX === "number") {
      // Strictly keep resting & walking paws on flat wooden floor, NEVER straddling raised stone hearth apron!
      const halfFootMargin = Math.max(0.32, this._getEffectiveSize() * 0.34);
      maxX = Math.min(maxX, this.bounds.hearthApronX - halfFootMargin);
    }
    if (maxX < minX + 0.4) maxX = minX + 0.4;
    return Math.max(minX, Math.min(maxX, rawX));
  }

  _applyFloorWalkConfig(fw, parentBounds) {
    if (!fw || typeof fw !== "object") return;
    this.bounds.floorWalk = Object.assign({}, fw);
    const zFront = typeof fw.zFront === "number" ? fw.zFront : -0.06;
    const zBack = typeof fw.zBack === "number" ? fw.zBack : -0.36;
    const spanZ = Math.abs(zFront - zBack);
    const bandY = typeof fw.bandY === "number"
      ? fw.bandY
      : Math.max(0.18, Math.min(0.48, spanZ * 0.95));
    this.floorDepthRange = { zFront, zBack, bandY };

    // Resolve normalized U coordinates [0..1] into world X whenever roomW or existing bounds let us map cleanly
    const roomW = typeof fw.roomW === "number"
      ? fw.roomW
      : (typeof parentBounds.roomW === "number"
        ? parentBounds.roomW
        : (typeof parentBounds.roomHalfW === "number" ? parentBounds.roomHalfW * 2.0 : null));
    const camZ = typeof fw.baseCamZ === "number" ? fw.baseCamZ : 14.0;
    const planeZ = typeof fw.planeZ === "number" ? fw.planeZ : -1.0;
    const zProj = Math.max(0.85, (camZ - Math.max(-0.06, zFront)) / Math.max(1.0, camZ - planeZ));

    if (roomW && roomW > 1.0) {
      const uToX = (u) => (u - 0.5) * roomW * zProj;
      const apronU = typeof fw.hearthApronU === "number" ? fw.hearthApronU : null;
      const rawMaxU = typeof fw.maxU === "number" ? fw.maxU : 0.74;
      const safeMaxU = apronU !== null ? Math.min(rawMaxU, apronU - 0.025) : rawMaxU;
      if (typeof fw.minU === "number") this.bounds.minX = uToX(fw.minU);
      this.bounds.maxX = uToX(safeMaxU);
      if (apronU !== null) this.bounds.hearthApronX = uToX(apronU);
      if (typeof fw.hearthRestU === "number") {
        const clampedRestU = apronU !== null ? Math.min(fw.hearthRestU, safeMaxU) : fw.hearthRestU;
        this.bounds.restX = uToX(clampedRestU);
      }
    } else if (typeof this.bounds.minX === "number" && typeof this.bounds.maxX === "number") {
      // Infer U -> X linear scale from existing minX..maxX if minU/maxU provided without roomW
      if (typeof fw.minU === "number" && typeof fw.maxU === "number" && fw.maxU > fw.minU + 0.05) {
        const scale = (this.bounds.maxX - this.bounds.minX) / (fw.maxU - fw.minU);
        const uToX = (u) => this.bounds.minX + (u - fw.minU) * scale;
        if (typeof this.bounds.hearthApronX !== "number" && typeof fw.hearthApronU === "number") {
          this.bounds.hearthApronX = uToX(fw.hearthApronU);
        }
        if (typeof this.bounds.hearthApronX === "number") {
          this.bounds.maxX = Math.min(this.bounds.maxX, this.bounds.hearthApronX - 0.35);
        }
        if (typeof parentBounds.restX !== "number" && typeof fw.hearthRestU === "number") {
          this.bounds.restX = this._clampFloorX(uToX(fw.hearthRestU));
        }
      }
    }
    if (typeof this.bounds.restX === "number") {
      this.bounds.restX = this._clampFloorX(this.bounds.restX);
    }
  }

  _getRawEffectiveSize() {
    const activeKey = this._currentTexKey();
    const headroomComp = this._computeHeadroomComp(activeKey);
    const massComp = (this.species !== "parrot" && this._isWalkPoseActive()) ? this.walkScaleFactor : 1.0;
    const perspComp = this._getFloorPerspectiveScale();
    return this.size * (this.breedSizeScale || 1.0) * headroomComp * massComp * perspComp;
  }

  _computeSurfaceScaleClamp() {
    if (this.mode !== "desk3d" || this.species === "parrot") return 1.0;
    const b = this.surfaceCtx && this.surfaceCtx.bounds;
    if (!b || !Number.isFinite(b.minX) || !Number.isFinite(b.maxX) || b.maxX <= b.minX + 0.2) {
      return 1.0;
    }
    const availW = Math.max(0.24, (b.maxX - 0.08) - (b.minX + 0.08));
    const activeKey = this._currentTexKey();
    const m = this._getSpriteMetric(activeKey);
    const tx = this._isWalkPoseActive() ? this.walkTex : this.restTex;
    const img = tx && tx.image;
    const aspect = (img && img.width && img.height)
      ? Math.max(0.28, Math.min(2.10, img.width / img.height))
      : ((m && m.aspect) || Number(this.uniforms.uRestAspect.value) || 1.35);
    const visWFrac = (m && typeof m.vis_w === "number") ? Math.max(0.25, Math.min(1.0, m.vis_w)) : 0.88;
    const rawEff = this._getRawEffectiveSize();
    const rawVisW = aspect * rawEff * visWFrac;
    if (rawVisW <= availW || rawVisW <= 0.001) return 1.0;
    return Math.max(0.35, Math.min(1.0, availW / rawVisW));
  }

  _getEffectiveSize() {
    return this._getRawEffectiveSize() * this._computeSurfaceScaleClamp();
  }

  _applySurfaceBoundsClamp() {
    if (this.mode !== "desk3d" || this.species === "parrot") return;
    if (this.state === "entering" || this.state === "leaving" || this.state === "gone") return;
    const b = this.surfaceCtx && this.surfaceCtx.bounds;
    if (!b) return;
    const activeKey = this._currentTexKey();
    const m = this._getSpriteMetric(activeKey);
    const effSize = this._getEffectiveSize();
    const tx = this._isWalkPoseActive() ? this.walkTex : this.restTex;
    const img = tx && tx.image;
    const aspect = (img && img.width && img.height)
      ? Math.max(0.28, Math.min(2.10, img.width / img.height))
      : ((m && m.aspect) || Number(this.uniforms.uRestAspect.value) || 1.35);
    const visWFrac = (m && typeof m.vis_w === "number") ? Math.max(0.25, Math.min(1.0, m.vis_w)) : 0.88;
    const visHFrac = (m && typeof m.vis_h === "number") ? Math.max(0.25, Math.min(1.0, m.vis_h)) : 0.85;
    const visW = aspect * effSize * visWFrac;
    const visH = effSize * visHFrac;
    const margin = 0.08;

    if (Number.isFinite(b.minX) && Number.isFinite(b.maxX) && b.maxX > b.minX + 0.16) {
      const halfW = visW * 0.5;
      const loX = b.minX + margin + halfW;
      const hiX = b.maxX - margin - halfW;
      if (loX <= hiX) {
        this.x = Math.max(loX, Math.min(hiX, this.x));
      } else {
        this.x = (b.minX + b.maxX) * 0.5;
      }
      if (typeof this.bounds.restX === "number") {
        this.bounds.restX = loX <= hiX
          ? Math.max(loX, Math.min(hiX, this.bounds.restX))
          : (b.minX + b.maxX) * 0.5;
      }
    }

    if (Number.isFinite(b.minZ) && Number.isFinite(b.maxZ) && b.maxZ > b.minZ + 0.16) {
      const restPitch = (this.surfaceCtx && typeof this.surfaceCtx.pitchRad === "number")
        ? Math.max(-0.58, Math.min(-0.18, this.surfaceCtx.pitchRad))
        : -0.50;
      const depthBack = Math.abs(Math.sin(restPitch)) * visH;
      const loZ = b.minZ + margin + depthBack;
      const hiZ = b.maxZ - margin;
      if (loZ <= hiZ) {
        this.z = Math.max(loZ, Math.min(hiZ, this.z));
      } else {
        this.z = Math.max(b.minZ + margin, Math.min(b.maxZ - margin, (b.minZ + b.maxZ) * 0.5));
      }
      if (typeof this.bounds.restZ === "number") {
        this.bounds.restZ = this.z;
      }
    }
  }

  setSurfaceContext(ctx = {}) {
    if (!ctx || typeof ctx !== "object") return;
    if (typeof ctx.surface === "string") {
      this.surfaceCtx.surface = ctx.surface;
    }
    if (typeof ctx.seatY === "number" && Number.isFinite(ctx.seatY)) {
      this.surfaceCtx.seatY = ctx.seatY;
      this.bounds.baseY = ctx.seatY;
      if (this.mode === "desk3d" && this.species !== "parrot" && this.state !== "entering" && this.state !== "leaving") {
        this.y = ctx.seatY;
      }
    }
    if (typeof ctx.sinkY === "number" && Number.isFinite(ctx.sinkY)) {
      this.surfaceCtx.sinkY = Math.max(-0.08, Math.min(0.02, ctx.sinkY));
    } else if (typeof ctx.surface === "string") {
      this.surfaceCtx.sinkY = (ctx.surface === "on_bed" || ctx.surface === "in_hands") ? -0.026 : 0.0;
    }
    if (typeof ctx.pitchRad === "number" && Number.isFinite(ctx.pitchRad)) {
      this.surfaceCtx.pitchRad = Math.max(-0.58, Math.min(-0.18, ctx.pitchRad));
    } else if (typeof ctx.surface === "string") {
      this.surfaceCtx.pitchRad = ctx.surface === "on_bed" ? -0.54 : -0.50;
    }
    const rawBounds = (ctx.bounds && typeof ctx.bounds === "object") ? ctx.bounds : (
      (ctx.minX !== undefined || ctx.maxX !== undefined || ctx.minZ !== undefined || ctx.maxZ !== undefined)
        ? { minX: ctx.minX, maxX: ctx.maxX, minZ: ctx.minZ, maxZ: ctx.maxZ }
        : null
    );
    if (rawBounds) {
      const nextB = Object.assign({}, this.surfaceCtx.bounds || {});
      if (Number.isFinite(rawBounds.minX)) nextB.minX = rawBounds.minX;
      if (Number.isFinite(rawBounds.maxX)) nextB.maxX = rawBounds.maxX;
      if (Number.isFinite(rawBounds.minZ)) nextB.minZ = rawBounds.minZ;
      if (Number.isFinite(rawBounds.maxZ)) nextB.maxZ = rawBounds.maxZ;
      this.surfaceCtx.bounds = nextB;
    } else if (ctx.bounds === null) {
      this.surfaceCtx.bounds = null;
    }
    if (typeof ctx.size === "number" && ctx.size > 0.1) {
      this.size = ctx.size;
    }
    if (typeof ctx.x === "number" && Number.isFinite(ctx.x)) {
      this.bounds.restX = ctx.x;
      if (this.species !== "parrot" && this.state !== "entering" && this.state !== "leaving") {
        this.x = ctx.x;
      }
    }
    if (typeof ctx.z === "number" && Number.isFinite(ctx.z)) {
      this.bounds.restZ = ctx.z;
      this.bounds.z = ctx.z;
      if (this.species !== "parrot" && this.state !== "entering" && this.state !== "leaving") {
        this.z = ctx.z;
      }
    }
    this._applySurfaceBoundsClamp();
    this._applyPoseTexture();
    this._syncPosition();
  }

  setDeskAnchor(ctx = {}) {
    this.setSurfaceContext(ctx);
  }

  _getExitFrustumBounds() {
    if (this.mode === "desk3d") {
      const halfW = Math.max(4.8, Math.abs(this.bounds.maxX || 4.5), Math.abs(this.bounds.minX || -4.2));
      const halfH = Math.max(3.2, Number(this.bounds.roomHalfH) || 3.2);
      return { roomHalfW: halfW, roomHalfH: halfH };
    }
    const baseHalfH = Math.max(4.62, Math.abs(this.bounds.baseY || -4.15) * 1.12);
    const vpAspect = (typeof window !== "undefined" && window.innerHeight > 0)
      ? Math.max(16 / 9, window.innerWidth / window.innerHeight)
      : (16 / 9);
    const estHalfW = Math.max(8.25, baseHalfH * vpAspect);
    const roomHalfW = Math.max(Number(this.bounds.roomHalfW) || 0, estHalfW);
    const roomHalfH = Math.max(Number(this.bounds.roomHalfH) || 0, baseHalfH);
    return { roomHalfW, roomHalfH };
  }

  setFloorBounds(nextBounds = {}) {
    if (typeof nextBounds.size === "number" && nextBounds.size > 0.1) {
      this.size = nextBounds.size;
    }
    const keys = [
      "minX", "maxX", "baseY", "z", "restZ", "exitOffset", "restX",
      "perchX", "perchY", "perchZ", "darkWoodFloor", "roomHalfW", "roomHalfH",
      "roomW", "hearthApronX", "floorWalk",
    ];
    for (const k of keys) {
      if (nextBounds[k] !== undefined) {
        this.bounds[k] = nextBounds[k];
      }
    }
    if (this.mode === "floor2d") {
      const rawZ = typeof nextBounds.z === "number" ? nextBounds.z : (this.bounds.z ?? -0.06);
      const safeZ = Math.max(-0.06, rawZ);
      const comp = rawZ < safeZ ? ((14.0 - safeZ) / (14.0 - rawZ)) : 1.0;
      this._floorZComp = comp;
      this.bounds.z = safeZ;
      if (comp !== 1.0) {
        if (typeof nextBounds.minX === "number") this.bounds.minX = nextBounds.minX * comp;
        if (typeof nextBounds.maxX === "number") this.bounds.maxX = nextBounds.maxX * comp;
        if (typeof nextBounds.baseY === "number") this.bounds.baseY = nextBounds.baseY * comp;
        if (typeof nextBounds.restX === "number") this.bounds.restX = nextBounds.restX * comp;
        if (typeof nextBounds.perchX === "number") this.bounds.perchX = nextBounds.perchX * comp;
        if (typeof nextBounds.hearthApronX === "number") this.bounds.hearthApronX = nextBounds.hearthApronX * comp;
      }
      this.setRenderOrder(this._renderOrderBase || 32);
    }

    // Apply explicit floorWalk config (or flat walkMinU/walkMaxU/hearthApronU/zFront/zBack fields)
    const fw = nextBounds.floorWalk || (
      (nextBounds.hearthApronU !== undefined || nextBounds.zFront !== undefined || nextBounds.zBack !== undefined)
        ? {
            minU: nextBounds.minU ?? nextBounds.walkMinU,
            maxU: nextBounds.maxU ?? nextBounds.walkMaxU,
            hearthRestU: nextBounds.hearthRestU,
            hearthApronU: nextBounds.hearthApronU,
            zFront: nextBounds.zFront,
            zBack: nextBounds.zBack,
            roomW: nextBounds.roomW,
          }
        : null
    );
    if (fw) {
      this._applyFloorWalkConfig(fw, nextBounds);
    }

    if (typeof this.bounds.perchX === "number") this.perchAnchor.x = this.bounds.perchX;
    if (typeof nextBounds.perchY === "number") this.perchAnchor.barY = nextBounds.perchY * (this.mode === "floor2d" ? this._floorZComp : 1.0);
    if (typeof nextBounds.perchZ === "number") this.perchAnchor.z = this.mode === "floor2d" ? Math.max(-0.06, nextBounds.perchZ) : nextBounds.perchZ;

    if (this.species !== "parrot") {
      if (this.state === "lying" || this.state === "sleeping" || this.state === "sitting" || this.state === "petted") {
        if (typeof this.bounds.restX === "number") {
          this.x = this._clampFloorX(this.bounds.restX);
        } else {
          this.x = this._clampFloorX(this.x);
        }
      }
      this._syncFloorDepthMetrics();
      this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
    } else if (this.state === "perched" || this.state === "sleeping" || this.state === "petted") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, this.perchAnchor.z) : this.perchAnchor.z;
    }

    this._layoutShadows();
    this._applyPoseTexture();
    this._syncPosition();
  }

  setPerchAnchor(x, barY, z) {
    const rawX = typeof x === "number" ? x : this.perchAnchor.x;
    const rawY = typeof barY === "number" ? barY : this.perchAnchor.barY;
    const rawZ = typeof z === "number" ? z : this.perchAnchor.z;
    const p = this._projectFloor2dCoords(rawX, rawY, rawZ);
    if (typeof x === "number") { this.perchAnchor.x = p.x; this.bounds.perchX = p.x; }
    if (typeof barY === "number") { this.perchAnchor.barY = p.y; this.bounds.perchY = p.y; }
    if (typeof z === "number") { this.perchAnchor.z = p.z; this.bounds.perchZ = p.z; }
    if (this.species === "parrot" && this.state !== "entering" && this.state !== "leaving") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, this.perchAnchor.z) : this.perchAnchor.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  setPerchPoints(points = []) {
    if (!Array.isArray(points) || !points.length) {
      this.perchPoints = [];
      return;
    }
    this.perchPoints = points.map((pt, idx) => {
      const rawZ = pt.z !== undefined ? Number(pt.z) : this.perchAnchor.z;
      const p = this._projectFloor2dCoords(Number(pt.x) || 0, Number(pt.barY ?? pt.y) || 0, rawZ);
      return {
        id: pt.id || `perch_${idx}`,
        x: p.x,
        barY: p.y,
        z: p.z,
      };
    });
    if (this.activePerchIdx >= this.perchPoints.length) this.activePerchIdx = 0;
    const cur = this.perchPoints[this.activePerchIdx];
    if (cur && this.species === "parrot" && this.state !== "flying" && this.state !== "entering" && this.state !== "leaving") {
      this.perchAnchor = { x: cur.x, barY: cur.barY, z: cur.z };
      this.x = cur.x;
      this.y = cur.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, cur.z) : cur.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  flyToNextPerch(preferredIdx = -1) {
    if (this.species !== "parrot" || !this.perchPoints || this.perchPoints.length < 2) return false;
    if (this.state === "gone" || this.state === "leaving") return false;
    this._unlockAudioSafe();
    let nextIdx = preferredIdx;
    if (nextIdx < 0 || nextIdx >= this.perchPoints.length || nextIdx === this.activePerchIdx) {
      const choices = [];
      for (let i = 0; i < this.perchPoints.length; i++) {
        if (i !== this.activePerchIdx) choices.push(i);
      }
      nextIdx = choices[Math.floor(Math.random() * choices.length)];
    }
    const dst = this.perchPoints[nextIdx];
    if (!dst) return false;
    const dist = Math.hypot(dst.x - this.x, dst.barY - this.y);
    const dur = Math.max(0.90, Math.min(2.45, dist / 2.2 + 0.45));
    const apexY = Math.max(this.y, dst.barY) + Math.min(1.4, 0.42 + dist * 0.24);
    const flyZ = this.mode === "floor2d" ? 0.18 : (this.z + dst.z) * 0.5;
    const endZ = this.mode === "floor2d" ? Math.max(-0.06, dst.z) : dst.z;
    this.flightArc = {
      sx: this.x, sy: this.y, sz: this.mode === "floor2d" ? 0.18 : this.z,
      ex: dst.x, ey: dst.barY, ez: endZ,
      cx: (this.x + dst.x) * 0.5, cy: apexY, cz: flyZ,
      t: 0, dur, targetIdx: nextIdx,
    };
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;
    this.walkDir = dst.x >= this.x ? 1 : -1;
    this.state = "flying";
    this.idleState = "relaxed";
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    this._playPetSfx("flutter");
    return true;
  }

  // Talking Parrot live speech, beak chatter, crest raise & STORM HYPERION 2026 speech bubble
  speak(text, opts = {}) {
    if (this.state === "gone" || this.state === "leaving") {
      return Promise.resolve({ spoken: false, reason: "inactive" });
    }
    this._unlockAudioSafe();
    const audio = getSanctuaryAudio();

    if (this.species !== "parrot") {
      this._playPetVoice("greeting");
      return Promise.resolve({ spoken: false, reason: "not_parrot" });
    }

    const activeBreed = (opts && opts.breed) ? opts.breed : this.breedId;
    const canTalk = CAN_TALK_BREEDS.has(activeBreed);
    const displayText = (typeof text === "string" && text.trim().length > 0)
      ? text.trim()
      : (audio && typeof audio.getParrotPhrase === "function"
        ? audio.getParrotPhrase(activeBreed, opts.lang, opts.bookQuote)
        : (canTalk ? "Привет!" : "*весёлый свист!*"));

    // Show 3D STORM HYPERION 2026 glass speech bubble synchronously so callers detect speechSprite.visible
    this.isSpeaking = true;
    this._sawLiveRms = false;
    this.currentSpeechText = displayText;
    this.talkPhase = 0.0;
    this.speechBubbleFadeTimer = 0.0;
    this.speechBubbleTargetOpacity = 1.0;
    this.idleState = "head_bob";
    this.idleTimer = Math.max(this.idleTimer, 2.8);
    this._showSpeechBubble(displayText, !canTalk);

    return new Promise((resolve) => {
      let resolved = false;
      const done = (meta) => {
        if (resolved) return;
        resolved = true;
        this.isSpeaking = false;
        this.speechBubbleFadeTimer = 0.85;
        resolve(Object.assign({ spoken: true, text: displayText, canTalk, breed: activeBreed }, meta || {}));
      };

      const startVisuals = (actualText) => {
        const txt = actualText || displayText;
        this.isSpeaking = true;
        this.talkPhase = 0.0;
        this.speechBubbleFadeTimer = 0.0;
        this.speechBubbleTargetOpacity = 1.0;
        if (txt !== this.currentSpeechText) {
          this.currentSpeechText = txt;
          this._showSpeechBubble(txt, !canTalk);
        }
      };

      if (audio && typeof audio.speakParrot === "function") {
        audio.speakParrot(displayText, activeBreed, {
          lang: opts.lang,
          volume: opts.volume,
          onStart: (tOut) => startVisuals(tOut),
          onEnd: (_tOut, info) => done(info),
        });
      } else {
        setTimeout(() => done({ engine: "visual_only" }), 1800);
      }
    });
  }

  _showSpeechBubble(text, isReaction = false) {
    if (typeof document === "undefined") return;
    try {
      const built = makeSpeechBubbleTexture(text, isReaction);
      if (!built || !built.tex) return;
      if (this.speechBubbleTex) {
        this.speechBubbleTex.dispose();
        this.speechBubbleTex = null;
      }
      this.speechBubbleTex = built.tex;
      if (!this.speechBubbleSprite) {
        const mat = new THREE.SpriteMaterial({
          map: this.speechBubbleTex,
          transparent: true,
          depthTest: this.mode !== "floor2d",
          depthWrite: false,
          opacity: 0.0,
        });
        this.speechBubbleSprite = new THREE.Sprite(mat);
        this.speechBubbleSprite.renderOrder = (this._renderOrderBase || 32) + 4;
        this.group.add(this.speechBubbleSprite);
      } else {
        this.speechBubbleSprite.material.map = this.speechBubbleTex;
        this.speechBubbleSprite.material.needsUpdate = true;
      }
      this.speechBubbleSprite.visible = true;
      this._layoutSpeechBubble();
    } catch (err) {
      _logPetCatch("speechBubble", err);
    }
  }

  _layoutSpeechBubble() {
    if (!this.speechBubbleSprite || !this.speechBubbleSprite.visible) return;
    const effSize = this._getEffectiveSize();
    const bw = Math.max(1.45, Math.min(2.35, effSize * 1.65));
    const bh = bw / 3.33;
    const popScale = 0.88 + 0.12 * this.speechBubbleOpacity;
    this.speechBubbleSprite.scale.set(bw * popScale, bh * popScale, 1.0);

    // Position cleanly above the parrot's head; clamp inward when perched near top crown or edges
    let offsetY = this.mesh.position.y + effSize * 1.06 + bh * 0.42;
    let offsetX = this.perchHopOffsetX;
    if (this.mode === "floor2d") {
      const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
      if (this.y + offsetY + bh * 0.5 > roomHalfH * 0.92) {
        offsetY = this.mesh.position.y + effSize * 0.62;
        offsetX += (this.x > 0 ? -bw * 0.56 : bw * 0.56);
      }
      if (this.x + offsetX + bw * 0.5 > roomHalfW * 0.94) {
        offsetX = roomHalfW * 0.94 - bw * 0.5 - this.x;
      } else if (this.x + offsetX - bw * 0.5 < -roomHalfW * 0.94) {
        offsetX = -roomHalfW * 0.94 + bw * 0.5 - this.x;
      }
    }
    this.speechBubbleSprite.position.set(offsetX, offsetY, 0.14);
    this.speechBubbleSprite.material.opacity = this.speechBubbleOpacity;
  }

  hideSpeechBubble() {
    this.isSpeaking = false;
    this.speechBubbleTargetOpacity = 0.0;
    this.speechBubbleFadeTimer = 0.0;
    this.speechBubbleOpacity = 0.0;
    if (this.speechBubbleSprite) {
      this.speechBubbleSprite.visible = false;
      this.speechBubbleSprite.material.opacity = 0.0;
    }
  }

  setCursorLook(ndcX, ndcY, nearDist = 0) {
    this.cursorNdcX = Math.max(-1, Math.min(1, Number(ndcX) || 0));
    this.cursorNdcY = Math.max(-1, Math.min(1, Number(ndcY) || 0));
    this.cursorNear = Math.max(0, Math.min(1, Number(nearDist) || 0));
    if (this.cursorNear > 0.35 && this.idleState === "relaxed") {
      this.idleState = "alert_look";
      this.idleTimer = Math.max(this.idleTimer, 2.2);
    }
  }

  triggerAlert(strength = 0.85) {
    const s = Math.max(0.2, Math.min(1.2, Number(strength) || 0.8));
    this.alertTimer = 1.6 + s * 0.6;
    this.alertStrength = s;
    this.earFlickSide = Math.random() < 0.5 ? 1 : -1;
    this.earFlickAge = 0.0;
    if (this.idleState === "relaxed" || this.idleState === "drowsy") {
      this.idleState = "alert_look";
      this.idleTimer = 3.2;
    }
    if (this.canBlink) {
      this.blinkPhase = 0.0;
      this.doubleBlinkQueued = true;
    }
  }

  // Deterministic helper for E2E animation comparison strips
  forceBehavior(name, opts = {}) {
    this.forcedBehavior = name ? { name, opts } : null;
    if (!name) return;
    if (name === "relaxed") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "relaxed";
      this.curHeadLift = this.tgtHeadLift = 0.0;
      this.curHeadTilt = this.tgtHeadTilt = 0.0;
      this.curHeadLookX = this.tgtHeadLookX = 0.0;
      this.blinkAmt = 0.0;
      this.earFlickL = 0.0;
      this.earFlickR = 0.0;
      this.happyLevel = 0.0;
      this.tailPhase = 0.0;
      this.curTailAmp = this.tgtTailAmp = 0.015;
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.pantAmt = 0.0;
      this.groomAmt = 0.0;
    } else if (name === "alert_look") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "alert_look";
      const lift = typeof opts.headLift === "number" ? opts.headLift : 0.068;
      const tilt = typeof opts.headTilt === "number" ? opts.headTilt : 0.145;
      this.curHeadLift = this.tgtHeadLift = lift;
      this.curHeadTilt = this.tgtHeadTilt = tilt;
      this.curHeadLookX = this.tgtHeadLookX = typeof opts.headLookX === "number" ? opts.headLookX : -0.022;
      this.blinkAmt = 0.0;
      this.earFlickL = 0.45;
      this.earFlickR = 0.20;
      this.happyLevel = 0.15;
      this.curTailAmp = this.tgtTailAmp = 0.036;
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.pantAmt = 0.0;
      this.groomAmt = 0.0;
    } else if (name === "blink") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "relaxed";
      this.curHeadLift = this.tgtHeadLift = 0.0;
      this.curHeadTilt = this.tgtHeadTilt = 0.0;
      this.curHeadLookX = this.tgtHeadLookX = 0.0;
      this.blinkAmt = typeof opts.blink === "number" ? Math.max(0, Math.min(1, opts.blink)) : 1.0;
      this.happyLevel = 0.0;
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.pantAmt = 0.0;
      this.groomAmt = 0.0;
    } else if (name === "tongue_pant") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "tongue_pant";
      this.curHeadLift = this.tgtHeadLift = 0.024;
      this.curHeadTilt = this.tgtHeadTilt = -0.045;
      this.curHeadLookX = this.tgtHeadLookX = 0.0;
      this.blinkAmt = 0.0;
      this.happyLevel = 0.45;
      this.tailPhase = typeof opts.tailPhase === "number" ? opts.tailPhase : 0.8;
      this.curTailAmp = this.tgtTailAmp = 0.095;
      if (this.tongueTex) {
        this.altMode = "tongue";
        this.altBlend = 1.0;
        this.altTargetBlend = 1.0;
        this.uniforms.uAltMap.value = this.tongueTex;
        this.shadowUniforms.uAltMap.value = this.tongueTex;
      }
      this.pantAmt = 1.0;
      this.pantPhase = typeof opts.pantPhase === "number" ? opts.pantPhase : 0.7;
      this.groomAmt = 0.0;
    } else if (name === "grooming") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "grooming";
      this.curHeadLift = this.tgtHeadLift = 0.0;
      this.curHeadTilt = this.tgtHeadTilt = -0.02;
      this.curHeadLookX = this.tgtHeadLookX = 0.0;
      this.blinkAmt = 0.0;
      this.happyLevel = 0.25;
      this.curTailAmp = this.tgtTailAmp = 0.025;
      if (this.groomTex) {
        this.altMode = "groom";
        this.altBlend = 1.0;
        this.altTargetBlend = 1.0;
        this.uniforms.uAltMap.value = this.groomTex;
        this.shadowUniforms.uAltMap.value = this.groomTex;
      }
      this.groomAmt = 1.0;
      this.groomPhase = typeof opts.groomPhase === "number" ? opts.groomPhase : 0.9;
      this.pantAmt = 0.0;
    } else if (name === "tail_play") {
      this.state = "petted";
      this.idleState = "tail_play";
      this.curHeadLift = this.tgtHeadLift = 0.038;
      this.curHeadTilt = this.tgtHeadTilt = -0.085;
      this.blinkAmt = 0.0;
      this.tailPhase = typeof opts.tailPhase === "number" ? opts.tailPhase : (Math.PI * 0.5);
      const defAmp = this.species === "dog" ? 0.155 : 0.105;
      this.curTailAmp = this.tgtTailAmp = typeof opts.tailAmp === "number" ? opts.tailAmp : defAmp;
      this.happyLevel = 0.85;
      this.petCooldown = 2.0;
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.pantAmt = 0.0;
      this.groomAmt = 0.0;
      if (opts.hearts !== false) {
        this.clearParticles();
        this._spawnHeartAt(0.20, 0.58);
        this._spawnHeartAt(0.32, 0.72);
      }
    }
    this._applyPoseTexture();
    this._pushUniforms();
  }

  _getSpriteMetric(key) {
    if (!key || !this.meta) return null;
    if (this.meta.pet_sprite_metrics && this.meta.pet_sprite_metrics[key]) {
      return this.meta.pet_sprite_metrics[key];
    }
    if (this.meta.pets && this.meta.pets[key]) {
      return this.meta.pets[key];
    }
    return null;
  }

  _computeHeadroomComp(key) {
    const m = this._getSpriteMetric(key);
    const visH = m && typeof m.vis_h === "number" ? m.vis_h : null;
    return visH ? (1.0 / Math.max(0.55, Math.min(0.95, visH))) : 1.25;
  }

  _computeBottomGap(key) {
    const m = this._getSpriteMetric(key);
    return m && typeof m.bottom_gap === "number" ? Math.max(0.0, Math.min(0.20, m.bottom_gap)) : 0.0;
  }

  _computeWalkMassComp() {
    const rm = this._getSpriteMetric(this.resolvedKeys.rest);
    const wm = this._getSpriteMetric(this.resolvedKeys.walk);
    const rImg = this.restTex && this.restTex.image;
    const wImg = this.walkTex && this.walkTex.image;
    const restAsp = (rm && rm.aspect) || (rImg && rImg.height ? rImg.width / rImg.height : 1.35);
    const walkAsp = (wm && wm.aspect) || (wImg && wImg.height ? wImg.width / wImg.height : 1.35);
    const ratio = restAsp / Math.max(0.45, walkAsp);
    return Math.max(0.88, Math.min(1.18, Math.pow(ratio, 0.28) * 1.04));
  }

  _resolveClawsV(key, pm) {
    const bottomGap = this._computeBottomGap(key);
    if (pm && typeof pm.claws_v === "number" && pm.claws_v > 0.0 && pm.claws_v < 0.95) {
      const cv = pm.claws_v_space === "top_down" ? (1.0 - pm.claws_v) : pm.claws_v;
      return Math.max(bottomGap, cv);
    }
    return this.isFallbackNonParrot ? 0.06 : Math.max(bottomGap, 0.25);
  }

  _isWalkPoseActive() {
    if (this.state === "entering" || this.state === "walking" || this.state === "flying") return true;
    if (this.state === "leaving") {
      if (this.dismissStage === "prepare") return this.dismissPrepareSwapped;
      return true;
    }
    if (this.transitionStage === "stand_up") return this.transitionTimer >= 0.14;
    if (this.transitionStage === "sit_down") return this.transitionTimer < 0.10;
    return false;
  }

  _getAlphaBitmap(tex) {
    if (!tex || !tex.image) return null;
    const cached = this.alphaBitmapCache.get(tex);
    if (cached) return cached;
    const img = tex.image;
    const iw = img.naturalWidth || img.width || 0;
    const ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih || typeof document === "undefined") return null;
    try {
      if (!this._hitCanvas) {
        this._hitCanvas = document.createElement("canvas");
        this._hitCanvas.width = 64;
        this._hitCanvas.height = 64;
        this._hitCtx = this._hitCanvas.getContext("2d", { willReadFrequently: true });
      }
      const ctx = this._hitCtx;
      if (!ctx) return null;
      ctx.clearRect(0, 0, 64, 64);
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      const bmp = new Uint8Array(64 * 64);
      for (let i = 0; i < 4096; i++) {
        bmp[i] = data[i * 4 + 3];
      }
      this.alphaBitmapCache.set(tex, bmp);
      return bmp;
    } catch (_e) {
      return null;
    }
  }

  _layoutShadows() {
    const effSize = this._getEffectiveSize();
    const s = effSize / this._baseSize;
    if (this.mode === "desk3d") {
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      this.contactShadowMesh.position.set(0.02 * s, 0.003, -0.24 * s);
      this.floorReflMesh.visible = false;
      this.shadowUniforms.uMode.value = 1.0;
      this._updateDirectionalShadowSkew();
    } else {
      this.contactShadowMesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.position.set(0.0, 0.097 * effSize, -0.004);
      this.floorReflMesh.position.set(0.0, -0.18 * s, -0.003);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && this.species !== "parrot";
      this.shadowUniforms.uMode.value = 0.0;
      this._updateDirectionalShadowSkew();
    }
  }

  _updateDirectionalShadowSkew() {
    const fireW = Math.max(0, Number(this.uniforms.uFireAmt.value) || 0);
    const winW = Math.max(0, Number(this.uniforms.uWinAmt.value) || 0);
    const dirX = this.uniforms.uFireDirX.value >= 0 ? 1.0 : -1.0;
    if (this.mode === "desk3d") {
      // Skew desk3d cast shadow cleanly along real 3D room keyLight/window/hearth direction (+X, +Z)
      const keySkewX = 0.22 + winW * 0.18;
      const fireSkewX = -dirX * fireW * 0.20;
      const skewX = Math.max(-0.42, Math.min(0.46, keySkewX * 0.65 + fireSkewX * 0.35));
      const skewZ = Math.max(0.14, Math.min(0.48, 0.24 + winW * 0.16 + fireW * 0.08));
      this.shadowUniforms.uLightSkew.value.set(skewX, skewZ);
      return;
    }
    // Shear floor2d cast shadow gently away from dominant active light source (window vs fireplace)
    const netLightX = dirX * (fireW * 0.95 - winW * 0.85);
    const skewX = Math.max(-0.42, Math.min(0.42, -netLightX * 0.42));
    this.shadowUniforms.uLightSkew.value.set(skewX, 0.0);
  }

  _loadTex(key, explicitUrl = null) {
    let url = explicitUrl;
    if (!url) {
      let file = key;
      if (!/\.(png|webp|jpg|jpeg)$/i.test(file)) {
        const m = this._getSpriteMetric(key);
        const isWebp = BUILTIN_WEBP_KEYS.has(key) || (m && m.ext === "webp");
        file = isWebp ? `${key}.webp` : `${key}.png`;
      }
      url = `/sanctuary/tex/${file}`;
    }
    if (this.texCache.has(url)) return this.texCache.get(url);
    const p = new Promise((resolve) => {
      this.loader.load(
        url,
        (tx) => {
          tx.colorSpace = THREE.SRGBColorSpace;
          tx.minFilter = THREE.LinearMipmapLinearFilter;
          tx.magFilter = THREE.LinearFilter;
          tx.anisotropy = 4;
          if (tx.image && typeof tx.image.decode === "function") {
            tx.image.decode().catch(() => {});
          }
          this._getAlphaBitmap(tx);
          resolve(tx);
        },
        undefined,
        () => {
          if (this.texCache.get(url) === p) {
            this.texCache.delete(url);
          }
          resolve(null);
        }
      );
    });
    this.texCache.set(url, p);
    return p;
  }

  _currentTexKey() {
    const isMoving = this._isWalkPoseActive();
    if (this.species === "parrot") {
      return (isMoving && this.hasDedicatedFlyTex && this.resolvedKeys.fly)
        ? this.resolvedKeys.fly
        : this.resolvedKeys.rest;
    }
    return isMoving ? this.resolvedKeys.walk : this.resolvedKeys.rest;
  }

  _syncMetaMetrics(key) {
    const pm = this.meta && this.meta.pets && key ? this.meta.pets[key] : null;
    if (pm) {
      const el = glUv(pm.eye_l || pm.eye_uv, 0.24, 0.70);
      const er = glUv(pm.eye_r, 0.0, 0.0);
      const es = Array.isArray(pm.eye_size) && pm.eye_size.length >= 2 ? pm.eye_size : [0.032, 0.038];
      const hc = glUv(pm.head_center, 0.26, 0.72);
      const hp = glUv(pm.head_pivot, hc[0], Math.max(0.12, hc[1] - 0.14));
      const hr = Array.isArray(pm.head_r) && pm.head_r.length >= 2 ? pm.head_r : [0.18, 0.24];
      const earl = glUv(pm.ear_l, 0.0, 0.0);
      const earr = glUv(pm.ear_r, 0.0, 0.0);
      const tp = glUv(pm.tail_pivot || pm.tail, 0.90, 0.26);
      const tt = glUv(pm.tail_tip || pm.tail, 0.60, 0.14);
      const shL = glUv(pm.shoulder_l, 0.48, 0.50);
      const shR = glUv(pm.shoulder_r, 0.64, 0.50);
      const wgL = glUv(pm.wing_l, 0.14, 0.74);
      const wgR = glUv(pm.wing_r, 0.88, 0.70);

      this.uniforms.uEyeL.value.set(el[0], el[1]);
      this.uniforms.uEyeR.value.set(er[0], er[1]);
      this.uniforms.uEyeSize.value.set(es[0], es[1]);
      this.uniforms.uHeadCenter.value.set(hc[0], hc[1]);
      this.uniforms.uHeadPivot.value.set(hp[0], hp[1]);
      this.uniforms.uHeadRadius.value.set(hr[0], hr[1]);
      this.uniforms.uEarL.value.set(earl[0], earl[1]);
      this.uniforms.uEarR.value.set(earr[0], earr[1]);
      this.uniforms.uTailPivot.value.set(tp[0], tp[1]);
      this.uniforms.uTailTip.value.set(tt[0], tt[1]);
      this.uniforms.uTailWidth.value = typeof pm.tail_width === "number" ? pm.tail_width : 0.14;
      this.uniforms.uShoulderL.value.set(shL[0], shL[1]);
      this.uniforms.uShoulderR.value.set(shR[0], shR[1]);
      this.uniforms.uWingTipL.value.set(wgL[0], wgL[1]);
      this.uniforms.uWingTipR.value.set(wgR[0], wgR[1]);
      this.tailStyle = pm.tail_style || (this.species === "dog" ? "wag" : (this.species === "parrot" ? "bob" : "swish"));
      this.canBlink = pm.can_blink !== false;
      this.uniforms.uCanBlink.value = this.canBlink ? 1.0 : 0.0;
    } else if (key && key.endsWith("_fly")) {
      // Balanced default flight rig for newly loading species plates (gl bottom-up)
      this.uniforms.uHeadCenter.value.set(0.62, 0.50);
      this.uniforms.uHeadPivot.value.set(0.56, 0.44);
      this.uniforms.uHeadRadius.value.set(0.18, 0.20);
      this.uniforms.uShoulderL.value.set(0.45, 0.50);
      this.uniforms.uShoulderR.value.set(0.64, 0.52);
      this.uniforms.uWingTipL.value.set(0.10, 0.76);
      this.uniforms.uWingTipR.value.set(0.92, 0.66);
      this.uniforms.uTailPivot.value.set(0.40, 0.34);
      this.uniforms.uTailTip.value.set(0.28, 0.22);
      this.uniforms.uTailWidth.value = 0.16;
      this.tailStyle = "bob";
      this.canBlink = false;
      this.uniforms.uCanBlink.value = 0.0;
    } else if (key && key.endsWith("_walk")) {
      this.uniforms.uEyeL.value.set(0.76, 0.64);
      this.uniforms.uEyeR.value.set(0.0, 0.0);
      this.uniforms.uEyeSize.value.set(0.024, 0.028);
      this.uniforms.uHeadCenter.value.set(0.73, 0.62);
      this.uniforms.uHeadPivot.value.set(0.64, 0.51);
      this.uniforms.uHeadRadius.value.set(0.28, 0.32);
      this.uniforms.uEarL.value.set(0.0, 0.0);
      this.uniforms.uEarR.value.set(0.0, 0.0);
      this.uniforms.uTailPivot.value.set(0.25, 0.48);
      this.uniforms.uTailTip.value.set(0.11, 0.58);
      this.uniforms.uTailWidth.value = 0.14;
      this.tailStyle = this.species === "dog" ? "wag" : "swish";
      this.canBlink = false;
      this.uniforms.uCanBlink.value = 0.0;
    } else {
      this.canBlink = !key || !key.endsWith("_desk");
      this.uniforms.uCanBlink.value = this.canBlink ? 1.0 : 0.0;
      this.tailStyle = this.species === "dog" ? "wag" : (this.species === "parrot" ? "bob" : "swish");
    }

    if (this.species === "parrot") {
      this.clawsV = this._resolveClawsV(key, pm);
    } else {
      this.clawsV = 0.0;
    }
    this.uniforms.uClawsV.value = this.clawsV;
  }

  _loadPlan(plan, breedDef, spawnBehavior = null) {
    const seq = ++this.loadSeq;
    this.resolvedKeys = {
      rest: plan.restKey,
      walk: plan.walkKey,
      fly: plan.flyKey,
      flyUrl: plan.flyUrl || null,
      blink: plan.blinkKey || null,
      tongue: plan.tongueKey || null,
      groom: plan.groomKey || null,
    };
    this.hasDedicatedFlyTex = false;
    this.isFallbackNonParrot = Boolean(plan.isFallbackNonParrot);

    // Preload BOTH rest and species-locked walk/fly textures simultaneously
    const restLoad = this._loadTex(plan.restKey);
    const secondLoad = this.species === "parrot"
      ? (plan.flyKey ? this._loadTex(plan.flyKey, plan.flyUrl) : Promise.resolve(null))
      : (plan.walkKey && plan.walkKey !== plan.restKey ? this._loadTex(plan.walkKey) : restLoad);
    const blinkLoad = plan.blinkKey ? this._loadTex(plan.blinkKey) : Promise.resolve(null);
    const tongueLoad = plan.tongueKey ? this._loadTex(plan.tongueKey) : Promise.resolve(null);
    const groomLoad = plan.groomKey ? this._loadTex(plan.groomKey) : Promise.resolve(null);

    this.readyPromise = Promise.all([restLoad, secondLoad, blinkLoad, tongueLoad, groomLoad]).then(([rt, wt, bt, tt, gt]) => {
      if (seq !== this.loadSeq) return;
      this.restTex = rt || wt;
      if (this.species === "parrot") {
        // Strictly species-locked: if THIS breed's own fly plate failed to load, flyTex stays null
        // and flight uses gentle wing-flap shader on THIS breed's own perch plate!
        this.flyTex = wt || null;
        this.hasDedicatedFlyTex = Boolean(wt);
        this.walkTex = this.flyTex || this.restTex;
      } else {
        this.walkTex = wt || rt;
        this.flyTex = null;
        this.hasDedicatedFlyTex = false;
      }
      this.blinkTex = bt || null;
      this.tongueTex = tt || null;
      this.groomTex = gt || null;
      this.uniforms.uBlinkMap.value = this.blinkTex;
      this.uniforms.uHasBlinkMap.value = this.blinkTex ? 1.0 : 0.0;
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.uniforms.uAltBlend.value = 0.0;
      this.shadowUniforms.uAltBlend.value = 0.0;
      this._syncMetaMetrics(this._currentTexKey());
      this._applyCoatTint(breedDef, this.coatColor, plan);

      if (spawnBehavior && this.enabled) {
        if (spawnBehavior.immediateRest) {
          this._placeAtRest(spawnBehavior.startX);
        } else {
          this.spawnEnter();
        }
      } else {
        this._applyPoseTexture();
        this._syncPosition();
      }
    });
    return this.readyPromise;
  }

  _placeAtRest(startX) {
    this.dismissStage = "none";
    this.transitionStage = "none";
    this.dismissArc = null;
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.curSquashY = this.tgtSquashY = 0.0;
    this.curRiseAmt = this.tgtRiseAmt = 0.0;
    this.curPlayBow = this.tgtPlayBow = 0.0;
    this.curSniffAmt = 0.0;
    this.walkScaleFactor = 1.0;
    this.perchHopOffsetX = 0.0;
    if (this.species === "parrot") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, this.perchAnchor.z) : this.perchAnchor.z;
      this.state = "perched";
      this.animState = "idle";
      this.stateTimer = 8.0 + Math.random() * 8.0;
    } else {
      const defaultRestX = typeof this.bounds.restX === "number"
        ? this.bounds.restX
        : (this.bounds.minX + this.bounds.maxX) * 0.5;
      const compStartX = typeof startX === "number"
        ? (this.mode === "floor2d" ? startX * this._floorZComp : startX)
        : defaultRestX;
      this.x = this._clampFloorX(compStartX);
      this.floorDepthT = 0.56;
      this.targetDepthT = 0.56;
      this._syncFloorDepthMetrics();
      this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
      this.state = "lying";
      this.animState = "idle";
      this.stateTimer = 9.0 + Math.random() * 8.0;
    }
    this.idleState = "relaxed";
    this.idleTimer = 3.2 + Math.random() * 2.5;
    this.group.visible = true;
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    this._syncPosition();
  }

  configure(cfg = {}) {
    this.lastCfg = Object.assign({}, cfg);
    if (cfg.surfaceContext && typeof cfg.surfaceContext === "object") {
      this.setSurfaceContext(cfg.surfaceContext);
    }
    const wantEnabled = cfg.enabled !== false && cfg.species !== "none";
    const species = normalizeSpecies(cfg.species);
    const breedDef = findBreedDef(species, cfg.breed);
    const coatColor = (cfg.color || "").trim();

    if (!wantEnabled) {
      if (this.state !== "gone" && this.state !== "leaving") {
        this.dismiss();
      }
      return this.readyPromise;
    }
    this._unlockAudioSafe();

    const plan = this._resolveSpritePlan(species, breedDef);
    const assetsChanged =
      this.species !== species ||
      this.resolvedKeys.rest !== plan.restKey ||
      this.resolvedKeys.walk !== plan.walkKey ||
      this.resolvedKeys.fly !== plan.flyKey ||
      this.resolvedKeys.blink !== (plan.blinkKey || null) ||
      this.resolvedKeys.tongue !== (plan.tongueKey || null) ||
      this.resolvedKeys.groom !== (plan.groomKey || null);
    const wasGone = !this.enabled || this.state === "gone" || this.state === "leaving";
    const speciesChanged = this.species !== species;

    if (speciesChanged || this.breedId !== breedDef.id) {
      this.hideSpeechBubble();
    }

    this.enabled = true;
    this.species = species;
    this.breedId = breedDef.id;
    this.breedSizeScale = typeof breedDef.sizeScale === "number" ? breedDef.sizeScale : 1.0;
    this.coatColor = coatColor;
    this.pack = breedDef.pack;
    this._applyCoatTint(breedDef, this.coatColor, plan);

    if (assetsChanged || !this.restTex || !this.walkTex) {
      return this._loadPlan(
        plan,
        breedDef,
        (wasGone || speciesChanged || cfg.immediateRest) ? { immediateRest: Boolean(cfg.immediateRest || speciesChanged), startX: cfg.startX } : null
      );
    }

    this._syncMetaMetrics(this._currentTexKey());
    if (wasGone) {
      if (cfg.immediateRest) {
        this._placeAtRest(cfg.startX);
      } else {
        this.spawnEnter();
      }
    } else {
      this._applyPoseTexture();
      this._syncPosition();
    }
    return this.readyPromise;
  }

  spawnEnter() {
    this.forcedBehavior = null;
    this.dismissStage = "none";
    this.transitionStage = "none";
    this.dismissArc = null;
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.curSquashY = this.tgtSquashY = 0.0;
    this.curRiseAmt = this.tgtRiseAmt = 0.0;
    this.curPlayBow = this.tgtPlayBow = 0.0;
    this.curSniffAmt = 0.0;
    this.perchHopOffsetX = 0.0;
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;
    if (this.species === "parrot") {
      this.walkDir = Math.random() < 0.5 ? 1 : -1;
      const { roomHalfW } = this._getExitFrustumBounds();
      this.x = this.perchAnchor.x - this.walkDir * Math.max(3.0, roomHalfW * 0.45);
      this.y = this.perchAnchor.barY + 1.55;
      this.z = this.mode === "floor2d" ? 0.18 : this.perchAnchor.z;
      this.targetX = this.perchAnchor.x;
      this.targetY = this.perchAnchor.barY;
      this.flightPitch = 0.0;
      this.state = "entering";
      this.animState = "enter";
      this.stateTimer = 0;
      this.group.visible = true;
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._syncPosition();
      this._playPetSfx("flutter");
      return;
    }

    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    if (this.mode === "desk3d") {
      this.walkDir = -1;
      this.x = this.bounds.maxX + 1.1;
      this.targetX = typeof this.bounds.restX === "number" ? this.bounds.restX : mid;
    } else {
      this.walkDir = 1;
      const { roomHalfW } = this._getExitFrustumBounds();
      this.x = -(roomHalfW + this.size * 1.1);
      const rawTgt = typeof this.bounds.restX === "number"
        ? this.bounds.restX
        : (mid + (Math.random() - 0.5) * (this.bounds.maxX - this.bounds.minX) * 0.4);
      this.targetX = this._clampFloorX(rawTgt);
    }
    this.floorDepthT = 0.62;
    this.targetDepthT = 0.56;
    this._syncFloorDepthMetrics();
    this.targetY = this.bounds.baseY;
    this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
    this.state = "entering";
    this.animState = "enter";
    this.stateTimer = 0;
    this.walkScaleFactor = this._computeWalkMassComp();
    this.group.visible = true;
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    this._syncPosition();
  }

  dismiss() {
    this._unlockAudioSafe();
    this.enabled = false;
    this.forcedBehavior = null;
    this.transitionStage = "none";
    this.flightArc = null;
    this.hideSpeechBubble();
    if (this.state === "gone" || !this.group.visible) {
      this.state = "gone";
      this.animState = "idle";
      this.group.visible = false;
      if (this.onGone) this.onGone();
      return;
    }
    if (this.state === "leaving") return;
    this.happyLevel = Math.max(0, this.happyLevel - 0.25);
    this.stateTimer = 0;
    this.altTargetBlend = 0.0;
    this.altBlend = 0.0;
    this.altMode = "none";
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.flightPitch = 0.0;
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;

    // Warm natural farewell vocalization immediately on dismiss
    this._playPetVoice("farewell");

    const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
    const effSize = this._getEffectiveSize();

    if (this.species === "parrot") {
      this.walkDir = this.mode === "desk3d" ? (this.x >= 0 ? 1 : -1) : -1;
      this.dismissStartX = this.x;
      this.dismissStartY = this.y;
      this.dismissStartZ = this.mode === "floor2d" ? 0.20 : this.z;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.75);
      this.targetY = roomHalfH + effSize * 1.45;
      const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
      const dur = Math.max(1.75, Math.min(2.65, dist / 5.4));
      const ctrlX = this.x + (this.targetX - this.x) * 0.45;
      const ctrlY = Math.max(this.y + 1.85, roomHalfH * 0.88);
      const flyZ = this.mode === "floor2d" ? 0.20 : this.z;
      this.dismissArc = {
        sx: this.x, sy: this.y, sz: flyZ,
        ex: this.targetX, ey: this.targetY, ez: flyZ,
        cx: ctrlX, cy: ctrlY, cz: flyZ,
        t: 0, dur,
      };
      this.state = "leaving";
      this.dismissStage = "prepare";
      this.dismissPrepareDur = 0.22;
      this.dismissTimer = 0;
      this.dismissPrepareSwapped = false;
      this.animState = "dismiss_prepare";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      return;
    }

    if (this.mode === "desk3d") {
      this.walkDir = this.x >= 0 ? 1 : -1;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.55);
    } else {
      // Exit cleanly LEFT across open foreground floor (away from right hearth & never clipping books)
      this.walkDir = -1;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.55);
      this.targetDepthT = 0.78;
    }
    this.targetY = this.bounds.baseY;
    this.dismissStartX = this.x;
    this.dismissStartY = this.y;
    this.dismissStartZ = this.mode === "floor2d" ? Math.max(-0.06, this.z) : this.z;
    this.z = this.dismissStartZ;
    const alreadyWalking = (this.state === "walking" || this.state === "entering");
    this.state = "leaving";
    if (alreadyWalking) {
      this.dismissStage = "exit";
      this.dismissPrepareSwapped = true;
      this.dismissTimer = 0;
      this.animState = "dismiss_walk";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._playPetSfx("paw");
    } else {
      this.dismissStage = "prepare";
      this.dismissPrepareDur = 0.22;
      this.dismissTimer = 0;
      this.dismissPrepareSwapped = false;
      this.animState = "dismiss_prepare";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
    }
  }

  _computePoseMode() {
    const isMoving = this._isWalkPoseActive();
    if (this.species === "parrot") {
      return isMoving ? 4.0 : 3.0;
    }
    if (isMoving) return 1.0;
    return this.mode === "desk3d" ? 2.0 : 0.0;
  }

  _applyPoseTexture() {
    const isMoving = this._isWalkPoseActive();
    const poseMode = this._computePoseMode();
    this.uniforms.uPoseMode.value = poseMode;

    const activeKey = this._currentTexKey();
    const usingOwnFlightFallback = this.species === "parrot" && isMoving && !this.hasDedicatedFlyTex;
    this.uniforms.uFlyFallbackFlap.value = usingOwnFlightFallback ? 1.0 : 0.0;

    const tx = this.species === "parrot"
      ? (isMoving && this.hasDedicatedFlyTex && this.flyTex ? this.flyTex : this.restTex)
      : (isMoving ? this.walkTex : this.restTex);

    const effSize = this._getEffectiveSize();
    const bottomGap = this._computeBottomGap(activeKey);
    const sizeScale = effSize / this._baseSize;
    let restAspect = 1.0;
    if (tx) {
      this.uniforms.uMap.value = tx;
      this.shadowUniforms.uMap.value = tx;
      this.reflUniforms.uMap.value = tx;
      const img = tx.image;
      const aspect = img && img.width && img.height ? img.width / img.height : 1.0;
      restAspect = Math.max(0.28, Math.min(2.10, aspect));
    }
    const altTex = !isMoving
      ? (this.altMode === "tongue" ? this.tongueTex : (this.altMode === "groom" ? this.groomTex : null))
      : null;
    let altAspect = restAspect;
    if (altTex && altTex.image && altTex.image.width && altTex.image.height) {
      altAspect = Math.max(0.28, Math.min(2.10, altTex.image.width / altTex.image.height));
      this.uniforms.uAltMap.value = altTex;
      this.shadowUniforms.uAltMap.value = altTex;
    } else if (!this.uniforms.uAltMap.value && tx) {
      this.uniforms.uAltMap.value = tx;
      this.shadowUniforms.uAltMap.value = tx;
    }
    const showAlt = !isMoving && altTex && this.altBlend > 0.004;
    const quadAspect = showAlt ? Math.max(restAspect, altAspect) : restAspect;
    this.mesh.scale.set(quadAspect * sizeScale, sizeScale, 1.0);
    const aspectScale = quadAspect;
    this.uniforms.uRestAspect.value = restAspect;
    this.uniforms.uAltAspect.value = altAspect;
    this.uniforms.uQuadAspect.value = quadAspect;
    this.uniforms.uAspect.value = restAspect;
    this.uniforms.uBaseSize.value = this._baseSize;
    this.uniforms.uBlinkMap.value = this.blinkTex || tx;
    this.uniforms.uHasBlinkMap.value = (!isMoving && this.blinkTex) ? 1.0 : 0.0;

    // Sync silhouette shadow uniforms
    this.shadowUniforms.uRestAspect.value = restAspect;
    this.shadowUniforms.uAltAspect.value = altAspect;
    this.shadowUniforms.uQuadAspect.value = quadAspect;
    this.shadowUniforms.uBottomGap.value = bottomGap;

    // Keep real 3D PCFSoftShadowMap depth material synced in desk3d
    if (this.depthMat) {
      const depthTx = (showAlt && this.altBlend > 0.5 && altTex) ? altTex : tx;
      if (this.depthMat.map !== (depthTx || null)) {
        this.depthMat.map = depthTx || null;
        this.depthMat.needsUpdate = true;
      }
      this.mesh.castShadow = Boolean(depthTx) && this.curOpacity > 0.25 && this.state !== "gone";
    }

    // Grounding & shadow/reflection sizing
    if (this.species === "parrot") {
      this.shadowUniforms.uIsPerch.value = 1.0;
      if (isMoving) {
        this.mesh.position.x = 0.0;
        this.mesh.position.y = 0.0;
        const baseBank = this.hasDedicatedFlyTex ? -0.06 * this.walkDir : -0.14 * this.walkDir;
        this.mesh.rotation.set(0, 0, baseBank + (this.flightPitch || 0.0));
        this.contactShadowMesh.visible = false;
        this.floorReflMesh.visible = false;
      } else {
        this.mesh.position.x = this.perchHopOffsetX;
        this.mesh.position.y = -this.clawsV * effSize;
        this.mesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.visible = Boolean(tx);
        this.floorReflMesh.visible = false;
        this.contactShadowMesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.position.set(this.perchHopOffsetX, -0.005 * sizeScale, -0.003);
        this.contactShadowMesh.scale.set(0.24 * sizeScale, 0.032 * sizeScale, 1.0);
        this.shadowUniforms.uOpacity.value = this.baseShadowOpacity * 0.42 * this.curOpacity;
      }
      this._setFlipX(isMoving ? (this.walkDir >= 0 ? 1.0 : -1.0) : 1.0);
      this._layoutSpeechBubble();
      return;
    }

    // Quadrupeds: anchor bottom paws flush with surface (+ optional plush cushion sinkY in desk3d)
    const activeSinkY = (this.mode === "desk3d" && !isMoving && this.surfaceCtx)
      ? (Number(this.surfaceCtx.sinkY) || 0.0)
      : 0.0;
    this.shadowUniforms.uIsPerch.value = 0.0;
    this.mesh.position.x = 0.0;
    this.mesh.position.y = -bottomGap * effSize + activeSinkY;
    this.contactShadowMesh.visible = Boolean(tx);
    this.shadowUniforms.uOpacity.value = this.baseShadowOpacity * this.curOpacity;
    if (this.mode === "desk3d") {
      const restPitch = (this.surfaceCtx && typeof this.surfaceCtx.pitchRad === "number")
        ? Math.max(-0.58, Math.min(-0.18, this.surfaceCtx.pitchRad))
        : -0.50;
      this.mesh.rotation.set(isMoving ? -0.14 : restPitch, 0, 0);
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      // Center contact shadow pool directly beneath tilted torso, paws & hindquarters
      const shadowZ = isMoving ? (-0.08 * sizeScale) : (-0.24 * sizeScale);
      this.contactShadowMesh.position.set(0.02 * sizeScale, 0.003, shadowZ);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.48, sizeScale * (isMoving ? 0.98 : 1.24), 1.0);
      this.floorReflMesh.visible = false;
      this._applySurfaceBoundsClamp();
    } else {
      // Two-layer silhouette-projected paw contact AO + directional cast shadow on floorboards
      this.mesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.rotation.set(0, 0, 0);
      // pawLineV = 0.32 on shadow quad (height = 0.54 * effSize) -> center at y = +0.0972 * effSize puts pawLineV at y = 0.000!
      const shadowH = 0.54 * sizeScale;
      this.contactShadowMesh.position.set(0.0, 0.0972 * effSize, -0.004);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.46, shadowH, 1.0);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && Boolean(tx) && !isMoving;
      this.floorReflMesh.position.set(0, -0.16 * sizeScale, -0.003);
      this.floorReflMesh.scale.set(aspectScale * sizeScale, 0.54 * sizeScale, 1.0);
    }
    this._setFlipX(isMoving ? (this.walkDir >= 0 ? 1.0 : -1.0) : 1.0);
  }

  _setFlipX(val) {
    const f = val < 0 ? -1.0 : 1.0;
    if (this.uniforms && this.uniforms.uFlipX) this.uniforms.uFlipX.value = f;
    if (this.shadowUniforms && this.shadowUniforms.uFlipX) this.shadowUniforms.uFlipX.value = f;
    if (this.reflUniforms && this.reflUniforms.uFlipX) this.reflUniforms.uFlipX.value = f;
  }

  _syncPosition() {
    if (this.mode === "desk3d" && this.species !== "parrot") {
      this._applySurfaceBoundsClamp();
    }
    this.group.position.set(this.x, this.y, this.z);
  }

  setLighting(opts) {
    if (!opts) return;
    const prev = this._lastLightState;
    let skewDirty = false;

    const ambGain = typeof opts.ambientGain === "number"
      ? opts.ambientGain
      : (typeof opts.lightGain === "number" ? opts.lightGain * (this.mode === "desk3d" ? 0.78 : 0.56) : NaN);
    if (!Number.isNaN(ambGain) && (Number.isNaN(prev.ambientGain) || Math.abs(ambGain - prev.ambientGain) > 1e-3)) {
      prev.ambientGain = ambGain;
      this.uniforms.uAmbientGain.value = ambGain;
    }

    if (opts.ambientTint !== undefined) {
      const k = typeof opts.ambientTint === "string"
        ? opts.ambientTint
        : (opts.ambientTint && typeof opts.ambientTint.getHex === "function" ? opts.ambientTint.getHex() : opts.ambientTint);
      if (k !== prev.ambientTint) {
        prev.ambientTint = k;
        this.uniforms.uAmbientTint.value.set(opts.ambientTint);
      }
    }
    if (opts.fireColor !== undefined) {
      const k = typeof opts.fireColor === "string"
        ? opts.fireColor
        : (opts.fireColor && typeof opts.fireColor.getHex === "function" ? opts.fireColor.getHex() : opts.fireColor);
      if (k !== prev.fireColor) {
        prev.fireColor = k;
        this.uniforms.uFireColor.value.set(opts.fireColor);
      }
    }
    if (typeof opts.fireAmt === "number" && (Number.isNaN(prev.fireAmt) || Math.abs(opts.fireAmt - prev.fireAmt) > 1e-3)) {
      prev.fireAmt = opts.fireAmt;
      this.uniforms.uFireAmt.value = opts.fireAmt;
      skewDirty = true;
    }
    if (typeof opts.fireDirX === "number" && (Number.isNaN(prev.fireDirX) || Math.abs(opts.fireDirX - prev.fireDirX) > 1e-3)) {
      prev.fireDirX = opts.fireDirX;
      this.uniforms.uFireDirX.value = opts.fireDirX;
      skewDirty = true;
    }
    if (opts.winColor !== undefined) {
      const k = typeof opts.winColor === "string"
        ? opts.winColor
        : (opts.winColor && typeof opts.winColor.getHex === "function" ? opts.winColor.getHex() : opts.winColor);
      if (k !== prev.winColor) {
        prev.winColor = k;
        this.uniforms.uWinColor.value.set(opts.winColor);
      }
    }
    if (typeof opts.winAmt === "number" && (Number.isNaN(prev.winAmt) || Math.abs(opts.winAmt - prev.winAmt) > 1e-3)) {
      prev.winAmt = opts.winAmt;
      this.uniforms.uWinAmt.value = opts.winAmt;
      skewDirty = true;
    }
    if (opts.groundTint !== undefined) {
      const k = typeof opts.groundTint === "string"
        ? opts.groundTint
        : (opts.groundTint && typeof opts.groundTint.getHex === "function" ? opts.groundTint.getHex() : opts.groundTint);
      if (k !== prev.groundTint) {
        prev.groundTint = k;
        this.uniforms.uGroundTint.value.set(opts.groundTint);
        this.reflUniforms.uFloorTint.value.set(opts.groundTint);
      }
    }
    if (typeof opts.contactAO === "number" && (Number.isNaN(prev.contactAO) || Math.abs(opts.contactAO - prev.contactAO) > 1e-3)) {
      prev.contactAO = opts.contactAO;
      this.uniforms.uContactAO.value = opts.contactAO;
    }
    if (opts.shadowColor !== undefined) {
      const k = typeof opts.shadowColor === "string"
        ? opts.shadowColor
        : (opts.shadowColor && typeof opts.shadowColor.getHex === "function" ? opts.shadowColor.getHex() : opts.shadowColor);
      if (k !== prev.shadowColor) {
        prev.shadowColor = k;
        this.shadowUniforms.uShadowColor.value.set(opts.shadowColor);
      }
    }
    if (typeof opts.shadowOpacity === "number" && (Number.isNaN(prev.shadowOpacity) || Math.abs(opts.shadowOpacity - prev.shadowOpacity) > 1e-3)) {
      prev.shadowOpacity = opts.shadowOpacity;
      this.baseShadowOpacity = opts.shadowOpacity;
      this.shadowUniforms.uOpacity.value = opts.shadowOpacity * this.curOpacity;
    }
    if (typeof opts.reflOpacity === "number" && (Number.isNaN(prev.reflOpacity) || Math.abs(opts.reflOpacity - prev.reflOpacity) > 1e-3)) {
      prev.reflOpacity = opts.reflOpacity;
      this.reflUniforms.uOpacity.value = opts.reflOpacity;
    }
    if (skewDirty) {
      this._updateDirectionalShadowSkew();
    }
  }

  hitTest(raycaster) {
    if (!this.group.visible || this.state === "gone" || this.state === "leaving") return null;
    const hits = raycaster.intersectObject(this.mesh, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const uv = hit.uv;
    if (!uv) return { hit: true, distance: hit.distance, point: hit.point.clone() };

    const flipX = this.uniforms.uFlipX.value < 0.0;
    const qUvX = flipX ? (1.0 - uv.x) : uv.x;
    const qUvY = uv.y;
    const useAlt = this.altBlend > 0.5 && this.uniforms.uAltMap.value;
    const activeTex = useAlt ? this.uniforms.uAltMap.value : this.uniforms.uMap.value;
    const sprAspect = useAlt ? this.uniforms.uAltAspect.value : this.uniforms.uRestAspect.value;
    const quadAspect = Math.max(0.05, this.uniforms.uQuadAspect.value || sprAspect || 1.0);
    const sx = quadAspect / Math.max(0.05, sprAspect || 1.0);
    const texU = (qUvX - 0.5) * sx + 0.5;
    const texV = qUvY;
    if (texU < 0.0 || texU > 1.0 || texV < 0.0 || texV > 1.0) return null;

    const bmp = this._getAlphaBitmap(activeTex);
    if (bmp) {
      const px = Math.max(0, Math.min(63, Math.floor(texU * 64)));
      const py = Math.max(0, Math.min(63, Math.floor((1.0 - texV) * 64)));
      if (bmp[py * 64 + px] <= 32) return null;
    } else if (texU < 0.10 || texU > 0.90 || texV < 0.05 || texV > 0.90) {
      return null;
    }
    return { hit: true, distance: hit.distance, point: hit.point.clone() };
  }

  stroke(dt = 0.016) {
    if (this.state === "gone" || this.state === "leaving") return;
    this._unlockAudioSafe();
    this.forcedBehavior = null;
    const wasMovingOrTrans = this.state === "walking" || this.state === "entering" || this.transitionStage !== "none";
    this.transitionStage = "none";
    this.happyLevel = Math.min(1.0, this.happyLevel + dt * 2.8);
    this.petCooldown = 1.05;
    this.state = "petted";
    this.animState = "purr_pet";
    this.idleState = "tail_play";
    if (wasMovingOrTrans) {
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
    }
    this.heartTimer -= dt;
    if (this.heartTimer <= 0) {
      this.heartTimer = 0.34 + Math.random() * 0.24;
      this._spawnParticle("heart");
    }
    const audio = getSanctuaryAudio();
    if (audio) {
      if (this.species === "cat") {
        audio.playPetSound("cat", "purr", this.breedId);
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 4.2 + Math.random() * 2.8;
          audio.playPetSound("cat", Math.random() < 0.45 ? "chirp" : "petted", this.breedId);
        }
      } else if (this.species === "parrot") {
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 1.8 + Math.random() * 1.4;
          if (!this.isSpeaking && this.speechCooldown <= 0 && this.happyLevel > 0.38) {
            this.speechCooldown = 5.5;
            this.speak();
          } else {
            const kind = (this.parrotAltVoice++ % 2 === 0) ? "chirp" : "whistle";
            audio.playPetSound("parrot", kind, this.breedId);
          }
          if (this.perchPoints && this.perchPoints.length > 1 && this.happyLevel > 0.80 && this.state !== "flying" && !this.isSpeaking) {
            this.flyToNextPerch();
          }
        }
      } else {
        audio.playPetSound("dog", "pant", this.breedId);
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 3.2 + Math.random() * 2.4;
          audio.playPetSound("dog", Math.random() < 0.30 ? "whine" : "petted", this.breedId);
        }
      }
    }
  }

  _spawnHeartAt(xFrac, yFrac) {
    const mat = new THREE.SpriteMaterial({
      map: this.heartTex,
      transparent: true,
      depthTest: this.mode !== "floor2d",
      depthWrite: false,
      opacity: 0.96,
    });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = (this._renderOrderBase || 32) + 1;
    const sc = 0.18 * (this.size / this._baseSize);
    sp.scale.set(sc, sc, 1);
    sp.position.set(xFrac * this.size, this.mesh.position.y + yFrac * this.size, 0.08);
    this.particleGroup.add(sp);
    this.particles.push({ sprite: sp, vx: 0.02, vy: 0.14, age: 0, life: 2.2 });
  }

  clearParticles() {
    this._clearParticles();
  }

  _spawnParticle(kind) {
    const isHeart = kind === "heart";
    const mat = new THREE.SpriteMaterial({
      map: isHeart ? this.heartTex : this.zzzTex,
      transparent: true,
      depthTest: this.mode !== "floor2d",
      depthWrite: false,
      opacity: 0.95,
    });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = (this._renderOrderBase || 32) + 1;
    const sc = (isHeart ? (0.16 + Math.random() * 0.09) : (0.14 + Math.random() * 0.06)) * (this.size / this._baseSize);
    sp.scale.set(sc, sc, 1);
    const baseHeadY = this.mesh.position.y + this.size * (this.species === "parrot" ? 0.80 : 0.72);
    sp.position.set(
      (Math.random() - 0.5) * this.size * 0.42 + (isHeart ? -0.10 : 0.14),
      baseHeadY,
      0.06
    );
    this.particleGroup.add(sp);
    this.particles.push({
      sprite: sp,
      vx: (Math.random() - 0.5) * 0.18 + (isHeart ? 0.03 : 0.14),
      vy: isHeart ? (0.48 + Math.random() * 0.22) : (0.28 + Math.random() * 0.10),
      age: 0,
      life: isHeart ? 1.4 : 2.3,
    });
  }

  _pushUniforms() {
    this.uniforms.uHeadLiftY.value = this.curHeadLift;
    this.uniforms.uHeadLookX.value = this.curHeadLookX;
    this.uniforms.uHeadTilt.value = this.curHeadTilt;
    this.uniforms.uEarFlickL.value = this.earFlickL;
    this.uniforms.uEarFlickR.value = this.earFlickR;
    this.uniforms.uTailAmp.value = this.curTailAmp;
    this.uniforms.uBlink.value = this.blinkAmt;
    this.uniforms.uPetHappy.value = this.happyLevel;
    this.uniforms.uBreathPhase.value = this.breathPhase;
    this.uniforms.uTailPhase.value = this.tailPhase;
    this.uniforms.uHappyPhase.value = this.happyPhase;
    this.uniforms.uWalkPhase.value = this.walkPhase;
    this.uniforms.uWingPhase.value = this.wingPhase;
    this.uniforms.uGlideFactor.value = this.glideFactor;
    this.uniforms.uTalkPhase.value = this.talkPhase;
    this.uniforms.uTalkAmt.value = this.talkAmt;
    this.uniforms.uAltBlend.value = this.altBlend;
    this.shadowUniforms.uAltBlend.value = this.altBlend;
    this.uniforms.uPantPhase.value = this.pantPhase;
    this.uniforms.uPantAmt.value = this.pantAmt;
    this.uniforms.uGroomPhase.value = this.groomPhase;
    this.uniforms.uGroomAmt.value = this.groomAmt;
    this.uniforms.uStretchAmt.value = this.curStretch;
    this.uniforms.uBounceY.value = this.curBounceY;
    this.uniforms.uRufflePhase.value = this.rufflePhase;
    this.uniforms.uRuffleAmt.value = this.curRuffleAmt;
    this.uniforms.uBodyLeanX.value = this.curBodyLeanX;
    this.uniforms.uSquashY.value = this.curSquashY;
    this.uniforms.uRiseAmt.value = this.curRiseAmt;
    this.uniforms.uPlayBowAmt.value = this.curPlayBow;
    this.uniforms.uSniffPhase.value = this.sniffPhase;
    this.uniforms.uSniffAmt.value = this.curSniffAmt;
    this.uniforms.uOpacity.value = this.curOpacity;
    this.uniforms.uPoseMode.value = this._computePoseMode();
  }

  update(dt, _t) {
    if (this.state === "gone") return;
    const stepDt = Math.max(0, Math.min(0.05, Number(dt) || 0.016));
    if (this.voiceCooldown > 0) this.voiceCooldown = Math.max(0, this.voiceCooldown - stepDt);
    if (this.speechCooldown > 0) this.speechCooldown = Math.max(0, this.speechCooldown - stepDt);
    if (this.alertTimer > 0) {
      this.alertTimer = Math.max(0, this.alertTimer - stepDt);
      if (this.alertTimer <= 0) this.alertStrength = 0;
    }

    const audio = getSanctuaryAudio();

    // Update live talking beak/crest animation driven by real speech RMS (with smooth decay fallback)
    const liveRms = getLiveSpeechAmplitude(audio);
    let talkTarget = 0.0;
    if (liveRms >= 0) {
      if (liveRms > 0.015) this._sawLiveRms = true;
      if (this.isSpeaking) {
        if (liveRms > 0.015) {
          talkTarget = Math.min(1.0, liveRms * 1.25);
        } else {
          talkTarget = this._sawLiveRms ? 0.08 : 0.78;
        }
      } else {
        talkTarget = liveRms > 0.04 ? Math.min(1.0, liveRms * 1.15) : 0.0;
      }
    } else {
      talkTarget = this.isSpeaking ? 1.0 : 0.0;
    }
    const talkRate = talkTarget > this.talkAmt ? 16.0 : 8.5;
    const talkEase = 1.0 - Math.exp(-stepDt * talkRate);
    this.talkAmt += (talkTarget - this.talkAmt) * talkEase;
    if (this.talkAmt < 0.004 && talkTarget === 0.0) this.talkAmt = 0.0;
    if (this.talkAmt > 0.01) {
      this.talkPhase += stepDt * (3.4 + this.talkAmt * 1.6);
    }
    if (!this.isSpeaking && this.speechBubbleFadeTimer > 0) {
      this.speechBubbleFadeTimer = Math.max(0, this.speechBubbleFadeTimer - stepDt);
      if (this.speechBubbleFadeTimer <= 0) {
        this.speechBubbleTargetOpacity = 0.0;
      }
    }
    if (this.speechBubbleSprite && (this.speechBubbleSprite.visible || this.speechBubbleTargetOpacity > 0)) {
      const bEase = 1.0 - Math.exp(-stepDt * 11.0);
      this.speechBubbleOpacity += (this.speechBubbleTargetOpacity - this.speechBubbleOpacity) * bEase;
      if (this.speechBubbleOpacity < 0.01 && this.speechBubbleTargetOpacity <= 0) {
        this.speechBubbleOpacity = 0.0;
        this.speechBubbleSprite.visible = false;
      } else {
        this.speechBubbleSprite.visible = true;
        this._layoutSpeechBubble();
      }
    }

    // Update floating particles even if behavior is forced for deterministic strip capture
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += stepDt;
      if (p.age >= p.life) {
        this.particleGroup.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
      } else {
        const k = p.age / p.life;
        p.sprite.position.x += p.vx * stepDt + Math.sin(p.age * 4.5) * 0.004;
        p.sprite.position.y += p.vy * stepDt;
        p.sprite.material.opacity = (1.0 - k * k) * 0.92;
      }
    }

    if (this.forcedBehavior) {
      this.breathPhase += stepDt * 1.6;
      this.happyPhase += stepDt * 3.0;
      this._pushUniforms();
      return;
    }

    // Natural almond eyelid blink scheduler (100% closed during sleep, drowsy 0.82, occasional double-blinks)
    if (this.state === "sleeping" || this.idleState === "sleeping") {
      this.blinkAmt += (1.0 - this.blinkAmt) * Math.min(1, stepDt * 3.8);
      if (1.0 - this.blinkAmt < 0.002) this.blinkAmt = 1.0;
      this.blinkPhase = -1;
    } else if (this.idleState === "drowsy") {
      this.blinkAmt += (0.82 - this.blinkAmt) * Math.min(1, stepDt * 2.8);
    } else if (this.canBlink) {
      if (this.blinkPhase >= 0) {
        this.blinkPhase += stepDt;
        const p = this.blinkPhase / this.blinkDur;
        if (p >= 1.0) {
          this.blinkAmt = 0.0;
          if (this.doubleBlinkQueued) {
            this.doubleBlinkQueued = false;
            this.blinkPhase = -0.10;
          } else {
            this.blinkPhase = -1;
            this.blinkTimer = 2.4 + Math.random() * 3.8;
          }
        } else {
          this.blinkAmt = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
        }
      } else if (this.blinkPhase < 0 && this.blinkPhase > -0.5) {
        this.blinkPhase += stepDt;
        if (this.blinkPhase >= 0) this.blinkPhase = 0.0;
      } else {
        this.blinkTimer -= stepDt;
        this.blinkAmt = Math.max(0, this.blinkAmt - stepDt * 8.0);
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0.0;
          this.doubleBlinkQueued = Math.random() < 0.25;
        }
      }
    } else {
      this.blinkAmt = 0.0;
    }

    // Ear-tip flick scheduler
    this.earFlickAge += stepDt;
    if (this.earFlickAge < 0.34) {
      const f = Math.sin((this.earFlickAge / 0.34) * Math.PI * 2.0) * Math.exp(-this.earFlickAge * 5.0);
      this.earFlickL = this.earFlickSide >= 0 ? f * 0.95 : f * 0.25;
      this.earFlickR = this.earFlickSide <= 0 ? -f * 0.95 : -f * 0.25;
    } else {
      this.earFlickL *= Math.exp(-stepDt * 12);
      this.earFlickR *= Math.exp(-stepDt * 12);
      this.earTimer -= stepDt;
      if (this.earTimer <= 0 && this.state !== "sleeping") {
        this.earTimer = 3.2 + Math.random() * 5.4;
        this.earFlickSide = Math.random() < 0.45 ? 1 : (Math.random() < 0.9 ? -1 : 0);
        this.earFlickAge = 0.0;
      }
    }

    // Petted relaxation decay
    if (this.petCooldown > 0) {
      this.petCooldown -= stepDt;
    } else {
      this.happyLevel = Math.max(0, this.happyLevel - stepDt * 0.65);
      if (this.state === "petted" && this.happyLevel <= 0.08) {
        this.state = this.species === "parrot" ? "perched" : "lying";
        this.idleState = "relaxed";
        this.animState = "idle";
        this.idleTimer = 3.6 + Math.random() * 3.0;
        this.stateTimer = 6.0 + Math.random() * 6.0;
      }
    }

    // Rich species-specific autonomous idle animation engine (strictly locked out while sleeping!)
    if (this.state === "sleeping") {
      this.idleState = "sleeping";
      this.altTargetBlend = 0.0;
    }
    const isRestingPose = (this.state === "lying" || this.state === "perched") &&
      this.transitionStage === "none";
    if (isRestingPose && !this.petCooldown) {
      this.idleTimer -= stepDt;
      if (this.idleTimer <= 0) {
        const r = Math.random();
        if (this.idleState === "relaxed") {
          if (this.species === "parrot") {
            if (r < 0.24) { this.idleState = "head_bob"; this.animState = "parrot_hop"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else if (r < 0.46) { this.idleState = "feather_ruffle"; this.animState = "parrot_preen"; this.idleTimer = 2.6 + Math.random() * 1.8; }
            else if (r < 0.68) { this.idleState = "perch_hop"; this.animState = "parrot_hop"; this.idleTimer = 2.2 + Math.random() * 1.6; }
            else if (r < 0.86) {
              this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.2 + Math.random() * 2.4;
              if (audio && this.voiceCooldown <= 0 && !this.isSpeaking) {
                this.voiceCooldown = 5.0;
                audio.playPetSound("parrot", Math.random() < 0.5 ? "chirp" : "whistle", this.breedId);
              }
            }
            else { this.idleState = "drowsy"; this.animState = "sleep_deep"; this.idleTimer = 4.0 + Math.random() * 3.0; }
          } else if (this.species === "dog") {
            if (this.tongueTex && r < 0.20) { this.idleState = "tongue_pant"; this.animState = "pant"; this.idleTimer = 4.2 + Math.random() * 2.6; }
            else if (r < 0.35) { this.idleState = "play_bow"; this.animState = "play_bow"; this.idleTimer = 2.8 + Math.random() * 1.6; }
            else if (r < 0.50) { this.idleState = "sniff"; this.animState = "sniff"; this.idleTimer = 3.0 + Math.random() * 1.8; }
            else if (r < 0.64) { this.idleState = "stretching"; this.animState = "stretch"; this.idleTimer = 2.8 + Math.random() * 1.5; }
            else if (r < 0.78) { this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.4 + Math.random() * 2.4; }
            else if (r < 0.90) { this.idleState = "tail_play"; this.animState = "idle"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else { this.idleState = "drowsy"; this.animState = "sleep_deep"; this.idleTimer = 4.5 + Math.random() * 3.0; }
          } else {
            if (this.groomTex && r < 0.22) { this.idleState = "grooming"; this.animState = "groom"; this.idleTimer = 4.6 + Math.random() * 2.6; }
            else if (r < 0.38) { this.idleState = "stretching"; this.animState = "stretch"; this.idleTimer = 3.0 + Math.random() * 1.6; }
            else if (r < 0.52) { this.idleState = "sniff"; this.animState = "sniff"; this.idleTimer = 3.0 + Math.random() * 1.8; }
            else if (r < 0.66) { this.idleState = "kneading"; this.animState = "groom"; this.idleTimer = 3.2 + Math.random() * 2.0; }
            else if (r < 0.80) { this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else if (r < 0.90) { this.idleState = "tail_play"; this.animState = "idle"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else { this.idleState = "drowsy"; this.animState = "sleep_deep"; this.idleTimer = 4.2 + Math.random() * 3.0; }
          }
        } else {
          this.idleState = "relaxed";
          this.animState = this.state === "sleeping" ? "sleep_deep" : "idle";
          this.idleTimer = 2.4 + Math.random() * 2.8;
        }
      }
    }

    // Smooth crossfade for dog tongue-out panting & cat paw-licking/grooming (NEVER while sleeping!)
    const isMovingNow = this._isWalkPoseActive();
    const isSleepingNow = this.state === "sleeping" || this.idleState === "sleeping";
    const wantTongue = !isMovingNow && !isSleepingNow && this.species === "dog" && Boolean(this.tongueTex) &&
      (this.idleState === "tongue_pant" || (this.state === "petted" && this.happyLevel > 0.35));
    const wantGroom = !isMovingNow && !isSleepingNow && this.species === "cat" && Boolean(this.groomTex) &&
      this.idleState === "grooming";
    if (wantTongue) {
      if (this.altMode !== "tongue") { this.altMode = "tongue"; this._applyPoseTexture(); }
      this.altTargetBlend = 1.0;
      this.exprSoundTimer -= stepDt;
      if (this.exprSoundTimer <= 0 && audio) {
        this.exprSoundTimer = 2.2 + Math.random() * 1.4;
        audio.playPetSound("dog", "pant", this.breedId);
      }
    } else if (wantGroom) {
      if (this.altMode !== "groom") { this.altMode = "groom"; this._applyPoseTexture(); }
      this.altTargetBlend = 1.0;
      this.exprSoundTimer -= stepDt;
      if (this.exprSoundTimer <= 0 && audio) {
        this.exprSoundTimer = 2.4 + Math.random() * 1.4;
        audio.playPetSound("cat", "groom", this.breedId);
      }
    } else {
      this.altTargetBlend = 0.0;
    }
    const prevBlend = this.altBlend;
    const blendEase = 1.0 - Math.exp(-stepDt * 9.5);
    this.altBlend += (this.altTargetBlend - this.altBlend) * blendEase;
    if (this.altBlend < 0.004 && this.altTargetBlend === 0.0) {
      this.altBlend = 0.0;
      if (this.altMode !== "none") {
        this.altMode = "none";
        this._applyPoseTexture();
      }
    } else if ((prevBlend <= 0.004 && this.altBlend > 0.004) || (prevBlend >= 0.996 && this.altBlend < 0.996)) {
      this._applyPoseTexture();
    }
    this.pantAmt += ((wantTongue ? 1.0 : 0.0) - this.pantAmt) * blendEase;
    this.groomAmt += ((wantGroom ? 1.0 : 0.0) - this.groomAmt) * blendEase;
    if (this.pantAmt > 0.01) this.pantPhase += stepDt * 12.5;
    if (this.groomAmt > 0.01) this.groomPhase += stepDt * 11.6;

    // Target head pose, tail wag & full-body expressive kinematics
    const isDog = this.species === "dog";
    const isParrot = this.species === "parrot";
    this.tgtStretch = 0.0;
    this.tgtPlayBow = 0.0;
    this.tgtSquashY = 0.0;
    this.tgtRiseAmt = 0.0;
    let tgtSniff = 0.0;
    this.tgtBodyLeanX = this.cursorNdcX * 0.16 * this.cursorNear;
    let tgtBounce = 0.0;
    let tgtRuffle = 0.0;
    let nextHopOffsetX = 0.0;

    if (this.state === "leaving" && this.dismissStage === "prepare") {
      const p = Math.min(1.0, this.dismissTimer / Math.max(0.05, this.dismissPrepareDur));
      if (isParrot) {
        this.tgtSquashY = p < 0.55 ? -0.09 * Math.sin((p / 0.55) * Math.PI) : 0.08 * ((p - 0.55) / 0.45);
        tgtBounce = p < 0.5 ? -0.03 * p : 0.05 * ((p - 0.5) * 2.0);
        tgtRuffle = 0.85;
        this.tgtHeadLift = 0.025;
        this.tgtHeadTilt = -0.10 * this.walkDir;
        this.tgtHeadLookX = 0.020 * this.walkDir;
      } else {
        const springOut = 1.0 - Math.pow(1.0 - p, 3);
        this.tgtSquashY = p < 0.25 ? -0.07 * Math.sin((p / 0.25) * Math.PI) : 0.06 * springOut;
        this.tgtRiseAmt = p < 0.5 ? springOut : (1.0 - (p - 0.5) * 2.0);
        this.tgtHeadLift = 0.028 * springOut;
        this.tgtHeadLookX = 0.026 * this.walkDir;
        this.tgtHeadTilt = -0.06 * this.walkDir;
        this.tgtBodyLeanX = 0.24 * this.walkDir;
        this.tgtTailAmp = isDog ? 0.075 : 0.055;
      }
    } else if (this.transitionStage === "stand_up") {
      const p = Math.min(1.0, this.transitionTimer / 0.26);
      const springOut = 1.0 - Math.pow(1.0 - p, 3);
      this.tgtSquashY = p < 0.30 ? -0.06 : 0.05 * springOut;
      this.tgtRiseAmt = 1.0 - Math.abs(p - 0.5) * 2.0;
      this.tgtHeadLift = 0.024;
      this.tgtHeadLookX = 0.020 * this.walkDir;
      this.tgtBodyLeanX = 0.20 * this.walkDir;
      this.tgtTailAmp = isDog ? 0.065 : 0.045;
    } else if (this.transitionStage === "sit_down") {
      const p = Math.min(1.0, this.transitionTimer / 0.26);
      this.tgtSquashY = -0.06 * Math.sin(p * Math.PI);
      this.tgtHeadLift = 0.008 * (1.0 - p);
      this.tgtTailAmp = isDog ? 0.048 : 0.035;
    } else if (this.state === "petted") {
      this.animState = "purr_pet";
      this.tgtHeadLift = 0.018 + this.happyLevel * 0.012;
      this.tgtHeadTilt = -0.068 * this.happyLevel + Math.sin(this.happyPhase * 0.65) * 0.030;
      this.tgtHeadLookX = this.cursorNdcX * 0.018;
      this.tgtTailAmp = isDog ? 0.115 : (isParrot ? 0.042 : 0.084);
      tgtBounce = isDog ? Math.abs(Math.sin(this.happyPhase * 1.3)) * 0.034 * this.happyLevel : Math.sin(this.happyPhase * 0.8) * 0.010 * this.happyLevel;
      this.tgtBodyLeanX = Math.sin(this.happyPhase * 0.6) * 0.22 * this.happyLevel;
    } else if (this.idleState === "play_bow") {
      this.tgtPlayBow = 0.95;
      this.tgtHeadLift = -0.012;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.2) * 0.08;
      this.tgtHeadLookX = this.cursorNdcX * 0.016;
      this.tgtTailAmp = 0.125;
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 2.0)) * 0.018;
    } else if (this.idleState === "sniff") {
      tgtSniff = 1.0;
      this.tgtHeadLift = -0.014;
      this.tgtHeadTilt = Math.sin(this.sniffPhase * 0.4) * 0.06;
      this.tgtHeadLookX = Math.cos(this.sniffPhase * 0.5) * 0.018;
      this.tgtTailAmp = isDog ? 0.062 : 0.038;
    } else if (this.idleState === "stretching") {
      this.tgtStretch = 0.88;
      this.tgtHeadLift = isDog ? -0.016 : 0.022;
      this.tgtHeadTilt = isDog ? 0.05 : -0.06;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.052;
    } else if (this.idleState === "excited_hop") {
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 2.2)) * 0.048;
      this.tgtHeadLift = 0.024;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.1) * 0.09;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.115;
    } else if (this.idleState === "kneading") {
      tgtRuffle = 0.55;
      this.tgtHeadLift = 0.012;
      this.tgtHeadTilt = Math.sin(this.rufflePhase * 0.9) * 0.05;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.046;
      this.tgtBodyLeanX = Math.sin(this.rufflePhase * 0.9) * 0.18;
    } else if (this.idleState === "head_bob") {
      this.tgtHeadLift = Math.sin(this.happyPhase * 2.4) * 0.026;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.2) * 0.13;
      this.tgtHeadLookX = Math.cos(this.happyPhase * 1.2) * 0.022;
      this.tgtTailAmp = 0.045;
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 2.4)) * 0.024;
    } else if (this.idleState === "feather_ruffle") {
      tgtRuffle = 1.0;
      this.tgtHeadLift = 0.014;
      this.tgtHeadTilt = Math.sin(this.rufflePhase * 2.2) * 0.08;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.055;
    } else if (this.idleState === "perch_hop") {
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 2.6)) * 0.052;
      nextHopOffsetX = Math.sin(this.happyPhase * 1.3) * 0.085;
      this.tgtBodyLeanX = Math.sin(this.happyPhase * 1.3) * 0.48;
      this.tgtHeadLift = 0.018;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.3) * 0.09;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.040;
    } else if (this.idleState === "tongue_pant") {
      this.tgtHeadLift = 0.022;
      this.tgtHeadTilt = -0.04;
      this.tgtHeadLookX = this.cursorNdcX * 0.012;
      this.tgtTailAmp = 0.072;
    } else if (this.idleState === "grooming") {
      this.tgtHeadLift = 0.0;
      this.tgtHeadTilt = -0.02;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.022;
    } else if (this.alertTimer > 0 || this.idleState === "alert_look") {
      const s = Math.max(0.65, this.alertStrength || 0.75);
      this.tgtHeadLift = 0.028 * s;
      this.tgtHeadTilt = Math.max(-0.15, Math.min(0.15, this.cursorNdcX * 0.14 + (this.alertTimer > 0 ? -0.06 : 0.09)));
      this.tgtHeadLookX = this.cursorNdcX * 0.024;
      this.tgtTailAmp = isDog ? 0.048 : (isParrot ? 0.026 : 0.036);
    } else if (this.idleState === "tail_play") {
      this.tgtHeadLift = 0.026;
      this.tgtHeadTilt = Math.sin(this.tailPhase * 0.45) * 0.045;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = isDog ? 0.072 : (isParrot ? 0.030 : 0.058);
    } else if (this.idleState === "drowsy") {
      this.tgtHeadLift = -0.018;
      this.tgtHeadTilt = 0.025;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.012;
    } else if (this.state === "sleeping" || this.idleState === "sleeping") {
      this.tgtHeadLift = -0.026;
      this.tgtHeadTilt = 0.032;
      this.tgtHeadLookX = 0.0;
      this.tgtTailAmp = 0.006;
    } else {
      this.tgtHeadLift = 0.008 + this.cursorNear * 0.032;
      this.tgtHeadTilt = this.cursorNdcX * 0.055 * (0.35 + this.cursorNear * 0.65);
      this.tgtHeadLookX = this.cursorNdcX * 0.012;
      this.tgtTailAmp = isDog ? 0.032 : (isParrot ? 0.018 : 0.028);
    }

    const headEase = 1.0 - Math.exp(-stepDt * 5.6);
    this.curHeadLift += (this.tgtHeadLift - this.curHeadLift) * headEase;
    this.curHeadTilt += (this.tgtHeadTilt - this.curHeadTilt) * headEase;
    this.curHeadLookX += (this.tgtHeadLookX - this.curHeadLookX) * headEase;
    this.curTailAmp += (this.tgtTailAmp - this.curTailAmp) * (1.0 - Math.exp(-stepDt * 4.8));
    this.curStretch += (this.tgtStretch - this.curStretch) * (1.0 - Math.exp(-stepDt * 3.8));
    this.curPlayBow += (this.tgtPlayBow - this.curPlayBow) * (1.0 - Math.exp(-stepDt * 5.2));
    this.curSniffAmt += (tgtSniff - this.curSniffAmt) * (1.0 - Math.exp(-stepDt * 6.0));
    this.sniffPhase += stepDt * (tgtSniff > 0.1 ? 14.0 : 3.0);
    this.curSquashY += (this.tgtSquashY - this.curSquashY) * (1.0 - Math.exp(-stepDt * 11.0));
    this.curRiseAmt += (this.tgtRiseAmt - this.curRiseAmt) * (1.0 - Math.exp(-stepDt * 10.0));
    this.curBounceY += (tgtBounce - this.curBounceY) * (1.0 - Math.exp(-stepDt * 12.0));
    this.curRuffleAmt += (tgtRuffle - this.curRuffleAmt) * (1.0 - Math.exp(-stepDt * 6.5));
    this.curBodyLeanX += (this.tgtBodyLeanX - this.curBodyLeanX) * (1.0 - Math.exp(-stepDt * 5.0));
    this.rufflePhase += stepDt * (tgtRuffle > 0.1 ? 10.5 : 3.0);

    if (isParrot && !this._isWalkPoseActive()) {
      const prevHop = this.perchHopOffsetX;
      this.perchHopOffsetX += (nextHopOffsetX - this.perchHopOffsetX) * (1.0 - Math.exp(-stepDt * 10.0));
      if (Math.abs(this.perchHopOffsetX - prevHop) > 0.0005) {
        this.mesh.position.x = this.perchHopOffsetX;
        this.contactShadowMesh.position.x = this.perchHopOffsetX;
        this._layoutSpeechBubble();
      }
    }

    // Smoothly interpolate walkScaleFactor for consistent physical mass across _rest <-> _walk
    const tgtWalkScale = (this.species !== "parrot" && this._isWalkPoseActive()) ? this._computeWalkMassComp() : 1.0;
    const prevWalkScale = this.walkScaleFactor;
    this.walkScaleFactor += (tgtWalkScale - this.walkScaleFactor) * (1.0 - Math.exp(-stepDt * 9.0));
    if (Math.abs(this.walkScaleFactor - prevWalkScale) > 0.001) {
      this._applyPoseTexture();
    }

    // State machine locomotion
    let moving = 0;
    let flying = 0;
    let tgtGlide = 0.0;

    if (this.species === "parrot") {
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") {
          this.animState = "dismiss_prepare";
          this.dismissTimer += stepDt;
          const hopP = Math.min(1.0, this.dismissTimer / Math.max(0.05, this.dismissPrepareDur));
          if (hopP > 0.55 && !this.dismissPrepareSwapped) {
            this.dismissPrepareSwapped = true;
            if (this.mode === "floor2d") this.z = 0.20;
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
            this._playPetSfx("flutter");
          }
          if (this.dismissTimer >= this.dismissPrepareDur) {
            this.dismissStage = "exit";
            this.dismissPrepareSwapped = true;
            this.animState = "dismiss_fly";
            if (this.mode === "floor2d") this.z = 0.20;
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
            this._playPetSfx("flutter");
          }
        } else {
          moving = 1;
          flying = 1;
          this.animState = "dismiss_fly";
          const da = this.dismissArc;
          if (da) {
            da.t += stepDt / da.dur;
            const u = Math.min(1.0, da.t);
            const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
            const inv = 1 - e;
            const nx = inv * inv * da.sx + 2 * inv * e * da.cx + e * e * da.ex;
            const ny = inv * inv * da.sy + 2 * inv * e * da.cy + e * e * da.ey;
            const nz = this.mode === "floor2d" ? 0.20 : (inv * inv * da.sz + 2 * inv * e * da.cz + e * e * da.ez);
            const dxStep = nx - this.x;
            const dyStep = ny - this.y;
            if (Math.abs(dxStep) > 0.001) this.walkDir = dxStep >= 0 ? 1 : -1;
            const slope = Math.hypot(dxStep, dyStep) > 0.0005
              ? Math.max(-0.24, Math.min(0.32, Math.atan2(dyStep, Math.abs(dxStep)) * 0.42))
              : 0.0;
            this.flightPitch = slope * this.walkDir;
            // Brief soar near top of exit arc
            tgtGlide = (u > 0.42 && u < 0.68) ? 0.72 : 0.0;
            this.x = nx;
            this.y = ny;
            this.z = nz;
            this.curOpacity = 1.0;
            this._applyPoseTexture();
            this._syncPosition();
            const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
            const effSize = this._getEffectiveSize();
            const offScreen = Math.abs(this.x) > (roomHalfW + effSize * 1.5) || this.y > (roomHalfH + effSize * 1.3);
            if (offScreen || da.t >= 1.0) {
              this.state = "gone";
              this.animState = "idle";
              this.dismissStage = "none";
              this.dismissArc = null;
              this.flightPitch = 0.0;
              this.group.visible = false;
              this._clearParticles();
              if (this.onGone) this.onGone();
              return;
            }
          }
        }
      } else if (this.state === "flying" && this.flightArc) {
        moving = 1;
        flying = 1;
        this.animState = "parrot_fly";
        const fa = this.flightArc;
        fa.t += stepDt / fa.dur;
        if (fa.t >= 1.0) {
          this.activePerchIdx = fa.targetIdx;
          const endZ = this.mode === "floor2d" ? Math.max(-0.06, fa.ez) : fa.ez;
          this.perchAnchor = { x: fa.ex, barY: fa.ey, z: endZ };
          this.x = fa.ex;
          this.y = fa.ey;
          this.z = endZ;
          this.flightArc = null;
          this.flightPitch = 0.0;
          this.glideFactor = 0.0;
          this.state = "perched";
          this.idleState = "head_bob";
          this.animState = "parrot_hop";
          this.idleTimer = 2.6;
          this.stateTimer = 7.5 + Math.random() * 7.5;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          const u = fa.t;
          const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          const inv = 1 - e;
          const nx = inv * inv * fa.sx + 2 * inv * e * fa.cx + e * e * fa.ex;
          const ny = inv * inv * fa.sy + 2 * inv * e * fa.cy + e * e * fa.ey;
          const nz = this.mode === "floor2d" ? 0.18 : (inv * inv * fa.sz + 2 * inv * e * fa.cz + e * e * fa.ez);
          const dxStep = nx - this.x;
          const dyStep = ny - this.y;
          if (Math.abs(dxStep) > 0.001) this.walkDir = dxStep >= 0 ? 1 : -1;
          const slope = Math.hypot(dxStep, dyStep) > 0.0005
            ? Math.max(-0.24, Math.min(0.28, Math.atan2(dyStep, Math.abs(dxStep)) * 0.38))
            : 0.0;
          this.flightPitch = slope * this.walkDir;
          // Natural flap-flap-glide-flare flight arc: climb beats -> mid-arc glide -> landing flare
          tgtGlide = (u > 0.36 && u < 0.68) ? 0.86 : 0.0;
          this.x = nx;
          this.y = ny;
          this.z = nz;
          this._applyPoseTexture();
        }
        this._syncPosition();
      } else if (this.state === "entering") {
        moving = 1;
        flying = 1;
        this.animState = "enter";
        const speed = 2.4;
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= speed * stepDt * 1.25) {
          this.x = this.targetX;
          this.y = this.targetY;
          this.z = this.mode === "floor2d" ? Math.max(-0.06, this.perchAnchor.z) : this.perchAnchor.z;
          this.flightPitch = 0.0;
          this.glideFactor = 0.0;
          this.state = "perched";
          this.animState = "idle";
          this.stateTimer = 7.0 + Math.random() * 6.5;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          this.walkDir = dx >= 0 ? 1 : -1;
          this.x += (dx / dist) * speed * stepDt;
          this.y += (dy / dist) * speed * stepDt;
          if (this.mode === "floor2d") this.z = 0.18;
          this.flightPitch = Math.max(-0.22, Math.min(0.22, Math.atan2(dy, Math.abs(dx)) * 0.35)) * this.walkDir;
          tgtGlide = dist > 1.2 && dist < 2.2 ? 0.65 : 0.0;
          this._applyPoseTexture();
        }
        this._syncPosition();
      } else if (this.state === "perched" || this.state === "sleeping") {
        this.stateTimer -= stepDt;
        if (this.state === "sleeping" || this.idleState === "sleeping") {
          this.animState = "sleep_deep";
          this.zzzTimer -= stepDt;
          if (this.zzzTimer <= 0) {
            this.zzzTimer = 2.0 + Math.random() * 1.1;
            this._spawnParticle("zzz");
          }
        } else if (this.state === "perched" && !this.petCooldown && !this.isSpeaking && this.idleState !== "drowsy") {
          // Gentle spontaneous parrot memory recall (55-95s) when perched & idle
          this.recallTimer -= stepDt;
          if (this.recallTimer <= 0) {
            this.recallTimer = 55.0 + Math.random() * 40.0;
            if (this._isSpontaneousRecallEnabled()) {
              try {
                const mem = typeof window !== "undefined" ? window.STORM_PARROT_MEMORY : null;
                const entry = mem && typeof mem.pickRecallEntry === "function"
                  ? mem.pickRecallEntry(this.breed)
                  : null;
                const phrase = typeof entry === "string"
                  ? entry
                  : (entry && typeof entry.text === "string"
                    ? entry.text
                    : (entry && typeof entry.phrase === "string" ? entry.phrase : ""));
                if (phrase && phrase.trim().length > 0) {
                  this.speak(phrase.trim(), { spontaneous: true, entry });
                }
              } catch (err) {
                _logPetCatch("spontaneousRecall", err);
              }
            }
          }
        }
        if (this.stateTimer <= 0 && !this.petCooldown && !this.isSpeaking) {
          if (this.perchPoints && this.perchPoints.length > 1 && Math.random() < 0.72) {
            this.flyToNextPerch();
          } else if (this.state === "perched" && Math.random() < 0.22) {
            this._enterSleepingState(6.5 + Math.random() * 6.0);
          } else {
            this.state = "perched";
            this.idleState = "relaxed";
            this.animState = "idle";
            this.idleTimer = 2.8 + Math.random() * 2.4;
            this.stateTimer = 6.5 + Math.random() * 6.0;
          }
        }
      }
    } else {
      const baseSpeed = this.species === "dog" ? 1.25 : 0.92;
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") {
          this.animState = "dismiss_prepare";
          this.dismissTimer += stepDt;
          if (!this.dismissPrepareSwapped && this.dismissTimer >= this.dismissPrepareDur * 0.45) {
            this.dismissPrepareSwapped = true;
            this.walkScaleFactor = this._computeWalkMassComp();
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
          }
          if (this.dismissTimer >= this.dismissPrepareDur) {
            this.dismissStage = "exit";
            this.animState = "dismiss_walk";
            this._playPetSfx("paw");
          }
        } else {
          moving = 1;
          this.animState = "dismiss_walk";
          const trotSpeed = this.species === "dog" ? 2.95 : 2.45;
          const dx = this.targetX - this.x;
          this.walkDir = dx >= 0 ? 1 : -1;
          this.x += this.walkDir * trotSpeed * stepDt;
          if (this.mode === "floor2d") {
            this.z = Math.max(-0.06, this.dismissStartZ);
            // Smoothly step slightly forward onto clear foreground floorboards during walk-out
            const prevD = this.floorDepthT;
            this.floorDepthT += (this.targetDepthT - this.floorDepthT) * Math.min(1, stepDt * 2.2);
            this._syncFloorDepthMetrics();
            if (Math.abs(this.floorDepthT - prevD) > 0.001) {
              this._applyPoseTexture();
            }
          }
          const prevWalkPhase = this.walkPhase;
          this.walkPhase += stepDt * (this.species === "dog" ? 12.2 : 9.8);
          this.curOpacity = 1.0;
          this.shadowUniforms.uOpacity.value = this.baseShadowOpacity;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          if (Math.floor(prevWalkPhase / Math.PI) !== Math.floor(this.walkPhase / Math.PI)) {
            this._playPetSfx("paw");
          }
          this._syncPosition();
          const { roomHalfW } = this._getExitFrustumBounds();
          const effSize = this._getEffectiveSize();
          if (Math.abs(this.x) > (roomHalfW + effSize * 1.4) && (this.walkDir * this.x) > 0) {
            this.state = "gone";
            this.animState = "idle";
            this.dismissStage = "none";
            this.group.visible = false;
            this._clearParticles();
            if (this.onGone) this.onGone();
            return;
          }
        }
      } else if (this.transitionStage === "stand_up") {
        this.animState = "stand_up";
        this.transitionTimer += stepDt;
        const swappedBefore = this.transitionTimer - stepDt >= 0.14;
        const swappedNow = this.transitionTimer >= 0.14;
        if (!swappedBefore && swappedNow) {
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
        if (this.transitionTimer >= 0.26) {
          this.transitionStage = "none";
          this.targetX = this._clampFloorX(this.pendingWalkTargetX);
          this.targetDepthT = Math.max(0.14, Math.min(0.94, this.pendingWalkTargetDepthT));
          this.walkDir = this.targetX >= this.x ? 1 : -1;
          this.state = "walking";
          this.animState = this.pendingWalkTrot ? "trot" : "walk";
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
      } else if (this.transitionStage === "sit_down") {
        this.animState = "sit_down";
        this.transitionTimer += stepDt;
        const swappedBefore = this.transitionTimer - stepDt >= 0.10;
        const swappedNow = this.transitionTimer >= 0.10;
        if (!swappedBefore && swappedNow) {
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
        if (this.transitionTimer >= 0.26) {
          this.transitionStage = "none";
          if (this.pendingWalkTrot && this.species === "dog") {
            this.state = "lying";
            this.idleState = "play_bow";
            this.animState = "play_bow";
            this.idleTimer = 2.6;
            this.stateTimer = 5.5 + Math.random() * 6.0;
          } else if (Math.random() < 0.78) {
            this.state = "lying";
            this.idleState = "relaxed";
            this.animState = "idle";
            this.idleTimer = 2.8 + Math.random() * 2.4;
            this.stateTimer = 5.5 + Math.random() * 6.0;
          } else {
            this._enterSleepingState(5.5 + Math.random() * 6.0);
          }
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
      } else if (this.state === "entering" || this.state === "walking") {
        moving = 1;
        const isTrot = this.animState === "trot";
        const spd = isTrot ? baseSpeed * 1.24 : baseSpeed;
        const clampedTargetX = this._clampFloorX(this.targetX);
        this.targetX = clampedTargetX;
        const dx = clampedTargetX - this.x;
        const dDepth = this.targetDepthT - this.floorDepthT;
        const distLeft = Math.abs(dx);
        const decel = distLeft < 0.35 ? Math.max(0.45, distLeft / 0.35) : 1.0;
        if (distLeft <= spd * decel * stepDt * 1.25 && Math.abs(dDepth) < 0.03) {
          this.x = clampedTargetX;
          this.floorDepthT = this.targetDepthT;
          this._syncFloorDepthMetrics();
          this._applyPoseTexture();
          this.transitionStage = "sit_down";
          this.transitionTimer = 0;
          this.animState = "sit_down";
        } else {
          if (distLeft > 0.01) {
            this.walkDir = dx >= 0 ? 1 : -1;
            const stepX = Math.min(distLeft, spd * decel * stepDt);
            this.x += this.walkDir * stepX;
          }
          if (this.mode === "floor2d") {
            this.z = Math.max(-0.06, this.bounds.z ?? -0.06);
            const prevD = this.floorDepthT;
            const depthStep = Math.sign(dDepth) * Math.min(Math.abs(dDepth), stepDt * 0.42);
            this.floorDepthT = Math.max(0.14, Math.min(0.94, this.floorDepthT + depthStep));
            this._syncFloorDepthMetrics();
            if (Math.abs(this.floorDepthT - prevD) > 0.0008) {
              this._applyPoseTexture();
            }
          }
          const prevWalkPhase = this.walkPhase;
          const freq = (this.species === "dog" ? 9.8 : 7.8) * (isTrot ? 1.18 : 1.0) * (0.65 + 0.35 * decel);
          this.walkPhase += stepDt * freq;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          if (Math.floor(prevWalkPhase / Math.PI) !== Math.floor(this.walkPhase / Math.PI)) {
            this._playPetSfx("paw");
          }
        }
        this._syncPosition();
      } else if (this.state === "lying" || this.state === "sleeping") {
        this.stateTimer -= stepDt;
        if (this.state === "sleeping" || this.idleState === "sleeping") {
          this.animState = "sleep_deep";
          this.zzzTimer -= stepDt;
          if (this.zzzTimer <= 0) {
            this.zzzTimer = 1.9 + Math.random() * 1.1;
            this._spawnParticle("zzz");
          }
        }
        if (this.stateTimer <= 0 && !this.petCooldown) {
          if (this.mode === "desk3d") {
            if (Math.random() < 0.35) {
              this._enterSleepingState(9.0 + Math.random() * 8.0);
            } else {
              this.state = "lying";
              this.idleState = "relaxed";
              this.animState = "idle";
              this.idleTimer = 2.8 + Math.random() * 2.4;
              this.stateTimer = 9.0 + Math.random() * 8.0;
            }
          } else if (this.state === "lying" && Math.random() < 0.28) {
            this._enterSleepingState(8.5 + Math.random() * 7.0);
          } else {
            const safeMin = this._clampFloorX(this.bounds.minX);
            const safeMax = this._clampFloorX(this.bounds.maxX);
            const span = Math.max(0.4, safeMax - safeMin);
            const nextX = this._clampFloorX(safeMin + Math.random() * span);
            const nextDepth = 0.18 + Math.random() * 0.74;
            if (Math.abs(nextX - this.x) < span * 0.15 && Math.abs(nextDepth - this.floorDepthT) < 0.16) {
              this.stateTimer = 6.5;
            } else {
              this.pendingWalkTargetX = nextX;
              this.pendingWalkTargetDepthT = nextDepth;
              this.pendingWalkTrot = (this.species === "dog" && Math.random() < 0.45);
              this.walkDir = nextX >= this.x ? 1 : -1;
              this.transitionStage = "stand_up";
              this.transitionTimer = 0;
              this.animState = "stand_up";
            }
          }
        }
      }
    }

    // Smooth glide-vs-flap transition and monotonic phase integration
    this.glideFactor += (tgtGlide - this.glideFactor) * (1.0 - Math.exp(-stepDt * 6.5));
    const tailFreq = this.tailStyle === "wag" ? (3.2 + 5.2 * this.happyLevel + (this.idleState === "tail_play" || this.idleState === "play_bow" ? 2.6 : 0))
                   : (this.tailStyle === "bob" ? (1.8 + 1.8 * this.happyLevel) : (1.9 + 2.6 * this.happyLevel + (this.idleState === "tail_play" ? 1.5 : 0)));
    this.breathPhase += stepDt * (isDog ? 1.88 : (isParrot ? 2.38 : 1.6336));
    this.tailPhase += stepDt * tailFreq;
    this.happyPhase += stepDt * (3.2 + 1.8 * this.happyLevel);
    if (flying) {
      this.flightCycleTime += stepDt;
      const prevWingPhase = this.wingPhase;
      const flapRate = (this.animState === "dismiss_fly" ? 21.0 : 17.5) * (1.0 - this.glideFactor * 0.55);
      this.wingPhase += stepDt * flapRate;
      if (this.glideFactor < 0.48 && Math.floor((prevWingPhase + Math.PI * 0.5) / (Math.PI * 2)) !== Math.floor((this.wingPhase + Math.PI * 0.5) / (Math.PI * 2))) {
        this._playPetSfx("flutter");
      }
    }

    this.uniforms.uMoving.value += (moving - this.uniforms.uMoving.value) * Math.min(1, stepDt * 8);
    this.uniforms.uBreath.value = moving ? 0.3 : (this.state === "sleeping" ? 1.12 : 1.0);
    this.uniforms.uTailWag.value = (this.state === "sleeping" || this.idleState === "sleeping") ? 0.25 : 1.0;
    this._pushUniforms();
  }

  _enterSleepingState(duration = 9.0) {
    this.state = "sleeping";
    this.idleState = "sleeping";
    this.animState = "sleep_deep";
    this.altTargetBlend = 0.0;
    this.stateTimer = duration;
  }

  _isSpontaneousRecallEnabled() {
    if (typeof window === "undefined") return false;
    const mem = window.STORM_PARROT_MEMORY;
    if (!mem || typeof mem.pickRecallEntry !== "function") return false;
    if (this.lastCfg && this.lastCfg.spontaneous_recall === false) return false;
    if (typeof mem.isSpontaneousRecallEnabled === "function") {
      return Boolean(mem.isSpontaneousRecallEnabled());
    }
    if (typeof mem.spontaneous_recall === "boolean") {
      return mem.spontaneous_recall;
    }
    if (mem.settings && typeof mem.settings.spontaneous_recall === "boolean") {
      return mem.settings.spontaneous_recall;
    }
    return true;
  }

  forceSleepForTest(on = true) {
    if (on) {
      this.forcedBehavior = null;
      this.transitionStage = "none";
      this.dismissStage = "none";
      this.flightArc = null;
      this.petCooldown = 0;
      this.happyLevel = 0;
      this.state = "sleeping";
      this.idleState = "sleeping";
      this.animState = "sleep_deep";
      this.altMode = "none";
      this.altBlend = 0.0;
      this.altTargetBlend = 0.0;
      this.pantAmt = 0.0;
      this.groomAmt = 0.0;
      this.blinkPhase = -1;
      this.doubleBlinkQueued = false;
      this.blinkAmt = 1.0;
      this.curHeadLift = this.tgtHeadLift = -0.026;
      this.curHeadTilt = this.tgtHeadTilt = 0.032;
      this.curHeadLookX = this.tgtHeadLookX = 0.0;
      this.curTailAmp = this.tgtTailAmp = 0.006;
      this.stateTimer = 9999.0;
      this.idleTimer = 9999.0;
      this.zzzTimer = 1.2;
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._pushUniforms();
    } else {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "relaxed";
      this.animState = "idle";
      this.blinkAmt = 0.0;
      this.blinkPhase = -1;
      this.stateTimer = 8.0;
      this.idleTimer = 3.2;
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._pushUniforms();
    }
    return this.getDebugState();
  }

  getVisualBoundsWorld() {
    const activeKey = this._currentTexKey();
    const m = this._getSpriteMetric(activeKey);
    const effSize = this._getEffectiveSize();
    const restAspect = Number(this.uniforms.uRestAspect.value) || (m && m.aspect) || 1.35;
    const visWFrac = (m && typeof m.vis_w === "number") ? Math.max(0.25, Math.min(1.0, m.vis_w)) : 0.88;
    const visHFrac = (m && typeof m.vis_h === "number") ? Math.max(0.25, Math.min(1.0, m.vis_h)) : 0.85;
    const bottomGap = this._computeBottomGap(activeKey);

    const visW = restAspect * effSize * visWFrac;
    const visH = effSize * visHFrac;
    const rotX = this.mesh ? this.mesh.rotation.x : 0.0;
    const centerX = this.group.position.x + (this.mesh ? this.mesh.position.x : 0.0);
    const baseWorldY = this.group.position.y + (this.mesh ? this.mesh.position.y : 0.0) + bottomGap * effSize;
    const topWorldY = baseWorldY + visH * Math.cos(rotX);
    const baseZ = this.group.position.z + (this.mesh ? this.mesh.position.z : 0.0);
    const topZ = baseZ + visH * Math.sin(rotX);

    const minX = centerX - visW * 0.5;
    const maxX = centerX + visW * 0.5;
    const minY = Math.min(baseWorldY, topWorldY);
    const maxY = Math.max(baseWorldY, topWorldY);
    const minZ = Math.min(baseZ, topZ);
    const maxZ = Math.max(baseZ, topZ);

    return {
      minX: Number(minX.toFixed(4)),
      maxX: Number(maxX.toFixed(4)),
      minY: Number(minY.toFixed(4)),
      maxY: Number(maxY.toFixed(4)),
      minZ: Number(minZ.toFixed(4)),
      maxZ: Number(maxZ.toFixed(4)),
      visW: Number(visW.toFixed(4)),
      visH: Number(visH.toFixed(4)),
      blinkAmt: Number(this.blinkAmt.toFixed(4)),
      state: this.state,
      idleState: this.idleState,
      species: this.species,
      breed: this.breedId,
    };
  }

  _clearParticles() {
    for (const p of this.particles) {
      this.particleGroup.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.particles = [];
  }

  getGroundingInfo() {
    const activeSinkY = (this.mode === "desk3d" && !this._isWalkPoseActive() && this.species !== "parrot" && this.surfaceCtx)
      ? (Number(this.surfaceCtx.sinkY) || 0.0)
      : 0.0;
    const rawBottom = this.group.position.y + this.mesh.position.y;
    return {
      species: this.species,
      breed: this.breedId,
      state: this.state,
      animState: this.animState,
      mode: this.mode,
      bottomWorldY: Number((rawBottom - activeSinkY).toFixed(4)),
      visualBottomWorldY: Number(rawBottom.toFixed(4)),
      sinkY: Number(activeSinkY.toFixed(4)),
      groupY: Number(this.group.position.y.toFixed(4)),
      meshLocalY: Number(this.mesh.position.y.toFixed(4)),
      floorDepthT: Number(this.floorDepthT.toFixed(3)),
      floorZ: Number(this.floorZ.toFixed(3)),
      perspectiveScale: Number(this._getFloorPerspectiveScale().toFixed(3)),
      clawsV: Number(this.clawsV.toFixed(4)),
      poseMode: this.uniforms.uPoseMode.value,
    };
  }

  getDebugState() {
    return {
      state: this.state,
      animState: this.animState,
      idleState: this.idleState,
      species: this.species,
      breed: this.breedId,
      mode: this.mode,
      x: Number(this.x.toFixed(3)),
      y: Number(this.y.toFixed(3)),
      z: Number(this.z.toFixed(3)),
      floorDepthT: Number(this.floorDepthT.toFixed(3)),
      floorZ: Number(this.floorZ.toFixed(3)),
      perspectiveScale: Number(this._getFloorPerspectiveScale().toFixed(3)),
      opacity: Number(this.curOpacity.toFixed(3)),
      targetX: Number(this.targetX.toFixed(3)),
      happy: Number(this.happyLevel.toFixed(2)),
      poseMode: this.uniforms.uPoseMode.value,
      headLift: Number(this.curHeadLift.toFixed(4)),
      headTilt: Number(this.curHeadTilt.toFixed(4)),
      blink: Number(this.blinkAmt.toFixed(3)),
      canBlink: this.canBlink,
      hasBlinkMap: Boolean(this.blinkTex),
      hasDedicatedFlyTex: Boolean(this.hasDedicatedFlyTex),
      isSpeaking: Boolean(this.isSpeaking),
      currentSpeechText: this.currentSpeechText || "",
      canTalk: CAN_TALK_BREEDS.has(this.breedId),
      altMode: this.altMode,
      altBlend: Number(this.altBlend.toFixed(3)),
      earFlickL: Number(this.earFlickL.toFixed(3)),
      earFlickR: Number(this.earFlickR.toFixed(3)),
      tailAmp: Number(this.curTailAmp.toFixed(4)),
      eyeL: [Number(this.uniforms.uEyeL.value.x.toFixed(3)), Number(this.uniforms.uEyeL.value.y.toFixed(3))],
      eyeR: [Number(this.uniforms.uEyeR.value.x.toFixed(3)), Number(this.uniforms.uEyeR.value.y.toFixed(3))],
      breathPhase: Number(this.breathPhase.toFixed(3)),
      tailPhase: Number(this.tailPhase.toFixed(3)),
      happyPhase: Number(this.happyPhase.toFixed(3)),
      walkPhase: Number(this.walkPhase.toFixed(3)),
      wingPhase: Number(this.wingPhase.toFixed(3)),
      glideFactor: Number(this.glideFactor.toFixed(3)),
      clawsV: Number(this.clawsV.toFixed(3)),
      restKey: this.resolvedKeys.rest,
      walkKey: this.resolvedKeys.walk,
      flyKey: this.resolvedKeys.fly,
      flyUrl: this.resolvedKeys.flyUrl,
      blinkKey: this.resolvedKeys.blink,
      tongueKey: this.resolvedKeys.tongue,
      groomKey: this.resolvedKeys.groom,
      visible: this.group.visible,
    };
  }

  dispose() {
    this._clearParticles();
    this.hideSpeechBubble();
    if (this.speechBubbleSprite) {
      this.group.remove(this.speechBubbleSprite);
      this.speechBubbleSprite.material.dispose();
      this.speechBubbleSprite = null;
    }
    if (this.speechBubbleTex) {
      this.speechBubbleTex.dispose();
      this.speechBubbleTex = null;
    }
    // Preserve globally cached pet textures across Shelf <-> Book switches (0ms reload!)
    if (!this._usesGlobalCache) {
      this.texCache.forEach((p) => p.then((tx) => tx && tx.dispose()));
      this.texCache.clear();
    }
    this.uniforms.uMap.value = null;
    this.uniforms.uBlinkMap.value = null;
    this.uniforms.uAltMap.value = null;
    this.shadowUniforms.uMap.value = null;
    this.shadowUniforms.uAltMap.value = null;
    this.reflUniforms.uMap.value = null;
    if (this.depthMat) {
      this.depthMat.map = null;
      this.depthMat.dispose();
      this.depthMat = null;
    }
    if (this.heartTex) this.heartTex.dispose();
    if (this.zzzTex) this.zzzTex.dispose();
    this.contactShadowMesh.geometry.dispose();
    this.shadowMat.dispose();
    this.floorReflMesh.geometry.dispose();
    this.reflMat.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// Export canonical PetActor alias (with static PetActor.CAN_TALK_BREEDS and speak(text))
export const PetActor = SanctuaryPetRig;
