/* STORM READER - PC-Only Photorealistic Animated Living Pets Module (v5 Wave 4)
 * 14 cat breeds + 14 dog breeds + 8 parrot breeds on studio chroma-matted plates
 * + Species-locked flight plates for ALL 8 parrot breeds (ZERO Macaw fallback mutation!)
 * + Flat wooden floor & hearth apron bounds clamping + 2D floor depth & perspective scaling
 * + Two-layer silhouette-projected paw contact AO + directional cast shadow (PET_SHADOW_FRAG)
 * + Room atmosphere lighting integration (window key + fireplace flank rim/bounce + shadow side)
 * + 2-segment knee/hock bending, spine sway, per-breed wingbeat dihedral + glide-vs-flap
 * + Talking parrot live beak chatter, crest raise & STORM MONOLITH glass speech bubble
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

const BUILTIN_BOBTAIL_BREEDS = new Set(["corgi", "french_bulldog"]);
const BUILTIN_FLOPPY_EAR_BREEDS = new Set(["golden_retriever", "labrador", "beagle", "dachshund", "poodle", "dalmatian"]);
const BUILTIN_FOLDED_EAR_BREEDS = new Set(["scottish_fold"]);
const BUILTIN_PARROT_RIG = {
  macaw: { clawsFlyV: 0.140, bodyCenterV: 0.387, flapHz: 3.8, glideRatio: 0.42, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  cockatiel: { clawsFlyV: 0.327, bodyCenterV: 0.513, flapHz: 5.6, glideRatio: 0.24, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  budgie: { clawsFlyV: 0.244, bodyCenterV: 0.512, flapHz: 6.8, glideRatio: 0.14, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  african_grey: { clawsFlyV: 0.241, bodyCenterV: 0.415, flapHz: 4.8, glideRatio: 0.30, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  cockatoo: { clawsFlyV: 0.236, bodyCenterV: 0.435, flapHz: 4.2, glideRatio: 0.36, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  lovebird: { clawsFlyV: 0.155, bodyCenterV: 0.475, flapHz: 6.4, glideRatio: 0.16, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  amazon: { clawsFlyV: 0.231, bodyCenterV: 0.440, flapHz: 4.9, glideRatio: 0.28, perchFacing: -1, flapSignL: 1.0, flapSignR: -1.0 },
  lorikeet: { clawsFlyV: 0.262, bodyCenterV: 0.454, flapHz: 5.8, glideRatio: 0.22, perchFacing: 1, flapSignL: 1.0, flapSignR: -1.0 },
};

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

// Expanded interactive action catalog for 3D Bookshelf & 3D Reading Room Pet HUD
export const PET_ACTIONS = {
  cat: [
    { id: "pet", labelKey: "sanc_pact_pet", icon: "heart" },
    { id: "walk", labelKey: "sanc_pact_walk", icon: "pet" },
    { id: "play", labelKey: "sanc_pact_play", icon: "sparkles" },
    { id: "groom", labelKey: "sanc_pact_groom", icon: "star" },
    { id: "stretch", labelKey: "sanc_pact_stretch", icon: "lamp" },
    { id: "shake", labelKey: "sanc_pact_shake", icon: "sync" },
    { id: "voice", labelKey: "sanc_pact_voice", icon: "volume" },
    { id: "sleep", labelKey: "sanc_pact_sleep", icon: "moon_star" },
  ],
  dog: [
    { id: "pet", labelKey: "sanc_pact_pet", icon: "heart" },
    { id: "walk", labelKey: "sanc_pact_walk", icon: "pet" },
    { id: "play", labelKey: "sanc_pact_play", icon: "sparkles" },
    { id: "hop", labelKey: "sanc_pact_hop", icon: "play" },
    { id: "stretch", labelKey: "sanc_pact_stretch", icon: "lamp" },
    { id: "shake", labelKey: "sanc_pact_shake", icon: "sync" },
    { id: "voice", labelKey: "sanc_pact_voice", icon: "volume" },
    { id: "sleep", labelKey: "sanc_pact_sleep", icon: "moon_star" },
  ],
  parrot: [
    { id: "fly", labelKey: "sanc_pact_fly", icon: "sparkles" },
    { id: "pet", labelKey: "sanc_pact_pet", icon: "heart" },
    { id: "turn", labelKey: "sanc_pact_turn", icon: "sync" },
    { id: "dance", labelKey: "sanc_pact_dance", icon: "music" },
    { id: "wings", labelKey: "sanc_pact_wings", icon: "lamp" },
    { id: "preen", labelKey: "sanc_pact_preen", icon: "star" },
    { id: "hop", labelKey: "sanc_pact_hop", icon: "play" },
    { id: "sleep", labelKey: "sanc_pact_sleep", icon: "moon_star" },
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

// ZERO-WARP ANATOMICAL SKELETAL SKINNING VERTEX SHADER (40x36 biomechanical rig)
// Pose modes:
//   0.0 = rest_floor   (rigid head bone, ear flicks, gentle vertical chest breath, optional free tail)
//   1.0 = walk_floor   (per-breed leg mask, asymmetric stance/swing legCycle, carpus vs stifle/hock flex, cat/dog gait split)
//   2.0 = rest_desk    (curled desk sleeping pose, rigid head lift/breath, zero belly shear)
//   3.0 = parrot_perch (claws 100% locked at uClawsV, rigid head nod/tilt, beak chatter & crest raise, tail bob)
//   4.0 = parrot_fly   (asymmetric avian wingbeat, upstroke wrist-fold tuck, primary aero-flex, true V-dihedral glide, landing flare)
const PET_VERT = `
uniform float uBaseSize;
uniform float uAspect;
uniform float uSpecies;
uniform float uGaitBlend;
uniform float uLegTopV;
uniform vec2 uHipUv;
uniform vec2 uShoulderUv;
uniform vec4 uLegSplits;
uniform vec2 uLegMidU;
uniform float uStrideNorm;
uniform float uEarFlopAmt;
uniform float uTurnSquashX;
uniform float uTurnBridge;
uniform float uLandingFlare;
uniform vec2 uWingFlapSigns;
uniform float uPerchFacing;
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
uniform float uWingSpreadAmt;
uniform float uYawnAmt;
uniform float uShakeAmt;
uniform float uShakePhase;
uniform float uPounceAmt;
uniform float uCurlAmt;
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

// Asymmetric stance/swing quadruped foot cycle:
// Returns vec3(sweepNorm in [-1..+1], liftY >= 0, swingAmt in [0..1])
// Stance (t < duty): linear backward ground sweep (+1 -> -1), lift = 0.0
// Swing (t >= duty): smooth forward recovery with parabolic paw-lift arc
vec3 legCycle(float ph, float duty, float legTopV) {
  float t = fract(ph / 6.28318530718);
  float d = clamp(duty, 0.35, 0.80);
  if (t < d) {
    float st = t / d;
    return vec3(1.0 - 2.0 * st, 0.0, 0.0);
  }
  float sw = (t - d) / max(0.05, 1.0 - d);
  float swSmooth = sw * sw * (3.0 - 2.0 * sw);
  float lift = pow(sin(3.14159265 * sw), 1.3) * 0.055 * clamp(legTopV * 2.2, 0.55, 1.05);
  return vec3(-1.0 + 2.0 * swSmooth, lift, sin(3.14159265 * sw));
}

void main() {
  vUv = uv;
  vec3 pos = position;
  float ux = uv.x;
  float vy = uv.y;
  float asp = max(0.28, uAspect);

  if (uPoseMode > 3.5) {
    // 4.0 = parrot_fly
    float glide = clamp(uGlideFactor, 0.0, 1.0);
    float flare = clamp(uLandingFlare, 0.0, 1.0);
    if (uFlyFallbackFlap > 0.5) {
      // Species-locked gentle wing-flap shader on the bird's OWN perch plate (NEVER mutates into another species!)
      float bodyBand = smoothstep(0.22, 0.42, vy) * (1.0 - smoothstep(0.68, 0.86, vy));
      float outerSide = smoothstep(0.10, 0.34, abs(ux - 0.50));
      float sideSign = ux < 0.50 ? -1.0 : 1.0;
      float rawF = sin(uWingPhase) + 0.28 * sin(2.0 * uWingPhase - 0.55);
      float flapWave = clamp(rawF * 0.85, -1.15, 1.15) * mix(1.0, 0.22, glide);
      float wingFlare = bodyBand * outerSide;
      pos.x += (sideSign * (0.045 + 0.055 * (0.5 + 0.5 * flapWave)) / asp) * wingFlare * uBaseSize;
      pos.y += (-flapWave * 0.044 + glide * 0.032) * wingFlare * uBaseSize;
      pos.y += (sin(uWingPhase - 0.45) * 0.028 * (1.0 - 0.72 * glide)) * (1.0 - wingFlare * 0.5) * uBaseSize;
      float tailBand = (1.0 - smoothstep(0.18, 0.34, vy));
      pos.x += (sin(uWingPhase - 0.6) * 0.018 / asp) * tailBand * uBaseSize;
      pos.y -= 0.045 * flare * tailBand * uBaseSize;
    } else {
      // Per-breed articulated avian kinematics: asymmetric wingbeat, upstroke wrist-fold tuck,
      // primary aero-flex, true upward V-dihedral on glide, lift surge & landing deceleration airbrake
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
      float wingL = wInfoL.x * smoothstep(wInfoR.x - 0.08, wInfoR.x + 0.12, wInfoL.x + 0.05) * (1.0 - headProt * 0.92);
      float wingR = wInfoR.x * smoothstep(wInfoL.x - 0.08, wInfoL.x + 0.12, wInfoR.x + 0.05) * (1.0 - headProt * 0.92);
      float wProjL = clamp(wInfoL.y, 0.0, 1.25);
      float wProjR = clamp(wInfoR.y, 0.0, 1.25);

      // Asymmetric avian waveform (stronger power downstroke, snappy recovery upstroke)
      float flapScale = mix(1.0, 0.18, glide);
      float phL = uWingPhase + 0.10 - pow(wProjL, 1.35) * 0.42;
      float phR = uWingPhase - pow(wProjR, 1.35) * 0.42;
      float rawL = sin(phL) + 0.28 * sin(2.0 * phL - 0.55);
      float rawR = sin(phR) + 0.28 * sin(2.0 * phR - 0.55);
      float strokeL = clamp(rawL * 0.85, -1.15, 1.15) * flapScale;
      float strokeR = clamp(rawR * 0.85, -1.15, 1.15) * flapScale;

      // Guaranteed downstroke pushes BOTH wings downward, glide lifts BOTH wings UPWARD into true V-dihedral!
      float angL = (uWingFlapSigns.x * strokeL * 0.42 - uWingFlapSigns.x * 0.18 * glide) * (0.42 + 0.58 * wProjL);
      float angR = (uWingFlapSigns.y * strokeR * 0.40 - uWingFlapSigns.y * 0.18 * glide) * (0.42 + 0.58 * wProjR);
      vec2 dL = rotatePivotAspect(uv, shL, asp, angL);
      vec2 dR = rotatePivotAspect(uv, shR, asp, angR);

      // Upstroke wrist-fold tuck: retract wing vertices inward toward shoulder during upstroke
      float upMaskL = smoothstep(0.0, 0.85, -strokeL);
      float upMaskR = smoothstep(0.0, 0.85, -strokeR);
      vec2 tuckL = (shL - uv) * (0.18 * upMaskL * pow(wProjL, 1.2)) * wingL;
      vec2 tuckR = (shR - uv) * (0.18 * upMaskR * pow(wProjR, 1.2)) * wingR;

      // Primary feather aero-flex: tip lag + upward primary flex under downstroke lift load
      float downLoadL = max(0.0, strokeL);
      float downLoadR = max(0.0, strokeR);
      float aeroFlexL = pow(wProjL, 2.2) * (cos(phL) * 0.055 + downLoadL * 0.028) * flapScale * wingL;
      float aeroFlexR = pow(wProjR, 2.2) * (cos(phR) * 0.055 + downLoadR * 0.028) * flapScale * wingR;

      float sweepL = cos(phL) * 0.022 * flapScale * wingL * wProjL;
      float sweepR = cos(phR) * 0.020 * flapScale * wingR * wProjR;
      float airSpread = clamp(uWingSpreadAmt, 0.0, 1.0);
      float bankSpreadX = (airSpread * 0.048 * (wingR * wProjR - wingL * wProjL)) / asp;
      float bankLiftY = airSpread * 0.036 * (wingL * wProjL + wingR * wProjR);

      pos.x += (dL.x * wingL + dR.x * wingR + tuckL.x + tuckR.x + (sweepL + sweepR) / asp + bankSpreadX) * uBaseSize;
      pos.y += (dL.y * wingL + dR.y * wingR + tuckL.y + tuckR.y
             + aeroFlexL + aeroFlexR + bankLiftY
             - strokeL * 0.032 * wingL * wProjL
             - strokeR * 0.030 * wingR * wProjR
             + glide * 0.026 * (wingL * wProjL + wingR * wProjR)) * uBaseSize;

      // Vertical lift surge: torso rises right after mid-downstroke; head gaze stays stabilized
      float wingAny = clamp(max(wingL, wingR), 0.0, 1.0);
      float liftBob = sin(uWingPhase - 0.45) * 0.034 * (1.0 - 0.72 * glide);
      pos.y += liftBob * (1.0 - wingAny * 0.85) * uBaseSize;

      // Stabilized head focus during flight
      vec2 hDeltaF = rotatePivotAspect(uv, uHeadCenter, asp, uHeadTilt * 0.35);
      pos.x += hDeltaF.x * headProt * uBaseSize;
      pos.y += (hDeltaF.y - liftBob * 0.78) * headProt * uBaseSize;

      // Per-breed hinged tail balance + landing flare airbrake spread & drop
      if (uTailWidth > 0.001) {
        vec2 tVecF = uTailTip - uTailPivot;
        float tLen2F = max(0.0004, dot(tVecF, tVecF));
        float tProjF = clamp(dot(uv - uTailPivot, tVecF) / tLen2F, 0.0, 1.25);
        vec2 tCloseF = uTailPivot + tVecF * clamp(tProjF, 0.0, 1.0);
        float tMaskF = (1.0 - smoothstep(uTailWidth * 0.55, uTailWidth * 1.15, length(uv - tCloseF)))
                     * smoothstep(0.06, 0.28, tProjF) * (1.0 - wingAny) * (1.0 - headProt);
        float tailPitch = sin(uWingPhase - 0.62) * 0.020 * flapScale * pow(tProjF, 1.15);
        pos.y += (tailPitch - 0.045 * flare * pow(tProjF, 1.05)) * tMaskF * uBaseSize;
        pos.x += (uv.x - uTailPivot.x) * 0.24 * flare * tMaskF * uBaseSize;
      }

      // Landing flare: lower belly & talons reach forward to meet perch bar
      if (flare > 0.005) {
        float clawReachMask = (1.0 - smoothstep(0.18, 0.44, vy))
                            * smoothstep(0.30, 0.48, ux) * (1.0 - smoothstep(0.70, 0.88, ux))
                            * (1.0 - wingAny) * (1.0 - headProt);
        pos.x += (0.04 * flare / asp) * clawReachMask * uBaseSize;
        pos.y += (-0.03 * flare) * clawReachMask * uBaseSize;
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
      // Per-breed leg mask using exact rig leg_top_v & inter-leg splits -> ZERO belly slicing or shin tearing!
      float legTop = clamp(uLegTopV, 0.20, 0.56);
      float legVert = (1.0 - smoothstep(legTop * 0.72, legTop * 1.12, vy))
                    * (1.0 - headMask * 0.92)
                    * (1.0 - tailMask);

      // Tight rear/front pair masks centered inside exact inter-leg gaps (+-0.035)
      float rearBand = smoothstep(uLegSplits.x - 0.035, uLegSplits.x + 0.035, ux)
                     * (1.0 - smoothstep(uLegMidU.x - 0.025, uLegMidU.x + 0.025, ux));
      float rearSplit = smoothstep(uLegSplits.y - 0.035, uLegSplits.y + 0.035, ux);
      float rearL = rearBand * (1.0 - rearSplit) * legVert;
      float rearR = rearBand * rearSplit * legVert;

      float frontBand = smoothstep(uLegMidU.y - 0.025, uLegMidU.y + 0.025, ux)
                      * (1.0 - smoothstep(uLegSplits.w - 0.035, uLegSplits.w + 0.035, ux));
      float frontSplit = smoothstep(uLegSplits.z - 0.035, uLegSplits.z + 0.035, ux);
      float frontL = frontBand * (1.0 - frontSplit) * legVert;
      float frontR = frontBand * frontSplit * legVert;

      // Species biomechanics split: Cats (4-beat lateral walk) vs Dogs (4-beat amble -> 2-beat diagonal trot)
      bool isCat = (uSpecies < 0.5);
      float gBlend = clamp(uGaitBlend, 0.0, 1.0);
      float duty = isCat ? 0.68 : mix(0.62, 0.50, gBlend);

      float phRL = uWalkPhase;
      float phFL = isCat ? (uWalkPhase + 1.5707963) : (uWalkPhase + mix(1.45, 3.14159265, gBlend));
      float phRR = uWalkPhase + 3.14159265;
      float phFR = isCat ? (uWalkPhase + 4.7123889) : (uWalkPhase + mix(4.59, 6.2831853, gBlend));

      vec3 cRL = legCycle(phRL, duty, legTop);
      vec3 cRR = legCycle(phRR, duty, legTop);
      vec3 cFL = legCycle(phFL, duty, legTop);
      vec3 cFR = legCycle(phFR, duty, legTop);

      vec2 rearPivot = vec2(uHipUv.x, max(0.22, uHipUv.y));
      vec2 frontPivot = vec2(uShoulderUv.x, max(0.22, uShoulderUv.y));

      // Smoothly attenuate directional stride asymmetry during volumetric 3/4 turnaround (0.0px flip pop!)
      float walkMotionFade = 1.0 - smoothstep(0.35, 0.92, clamp(uTurnBridge, 0.0, 1.0));
      // Distance-locked horizontal paw sweep: planted paw matches -bodySpeed cleanly during stance
      float sweepHalf = duty * max(0.12, uStrideNorm) * uMoving * walkMotionFade;
      float angRL = asin(clamp((cRL.x * sweepHalf) / rearPivot.y, -0.78, 0.78));
      float angRR = asin(clamp((cRR.x * sweepHalf) / rearPivot.y, -0.78, 0.78));
      float angFL = asin(clamp((cFL.x * sweepHalf) / frontPivot.y, -0.78, 0.78));
      float angFR = asin(clamp((cFR.x * sweepHalf) / frontPivot.y, -0.78, 0.78));

      vec2 dRL = rotatePivotAspect(uv, rearPivot, asp, angRL);
      vec2 dRR = rotatePivotAspect(uv, rearPivot, asp, angRR);
      vec2 dFL = rotatePivotAspect(uv, frontPivot, asp, angFL);
      vec2 dFR = rotatePivotAspect(uv, frontPivot, asp, angFR);

      // Cancel pendulum vertical arc drop at vy=0 during stance -> 100% flat planted paw, ZERO bounce!
      float stanceArcKeep = smoothstep(0.0, max(0.15, legTop * 0.95), vy);
      float liftEnv = 1.0 - smoothstep(legTop * 0.55, legTop * 1.05, vy);
      float dyRL = dRL.y * mix(stanceArcKeep, 1.0, cRL.z) + cRL.y * liftEnv * uMoving;
      float dyRR = dRR.y * mix(stanceArcKeep, 1.0, cRR.z) + cRR.y * liftEnv * uMoving;
      float dyFL = dFL.y * mix(stanceArcKeep, 1.0, cFL.z) + cFL.y * liftEnv * uMoving;
      float dyFR = dFR.y * mix(stanceArcKeep, 1.0, cFR.z) + cFR.y * liftEnv * uMoving;

      // Anatomical 2-segment joint flex (0 at vy=0 so planted paw NEVER drifts):
      // Front carpus bends backward (-x) during swing lift; rear stifle bends forward (+x upper) & hock extends backward (-x lower)
      float legFrac = clamp(vy / max(0.15, legTop), 0.0, 1.0);
      float midShin = sin(legFrac * 3.14159265);
      float stifleMask = sin(clamp((legFrac - 0.42) / 0.58, 0.0, 1.0) * 3.14159265);
      float hockMask = sin(clamp(legFrac / 0.58, 0.0, 1.0) * 3.14159265);
      float rearJointX = (stifleMask * 0.036 - hockMask * 0.038) * (cRL.z * rearL + cRR.z * rearR) * uMoving * walkMotionFade;
      float frontCarpusX = (-0.044 * midShin) * (cFL.z * frontL + cFR.z * frontR) * uMoving * walkMotionFade;

      pos.x += (dRL.x * rearL + dRR.x * rearR + dFL.x * frontL + dFR.x * frontR + ((rearJointX + frontCarpusX) / asp)) * uBaseSize;
      pos.y += (dyRL * rearL + dyRR * rearR + dyFL * frontL + dyFR * frontR) * uBaseSize;

      // Upper-body biomechanics strictly masked by upperMask so vy=0 NEVER bounces!
      float upperMask = smoothstep(legTop * 0.45, legTop * 1.15, vy);
      float bodyBob = abs(sin(uWalkPhase)) * (isCat ? 0.008 : mix(0.020, 0.032, gBlend)) * uMoving * upperMask;
      float weightSurge = cos(uWalkPhase * 2.0) * (isCat ? 0.006 : 0.009) * uMoving * upperMask;
      float spineWave = sin(uWalkPhase * 2.0 - ux * 3.0) * (isCat ? 0.012 : 0.008) * uMoving * upperMask * (1.0 - headMask * 0.85);

      // Cat alternating shoulder-blade undulation over planted forelimb (+-0.016)
      float shUndul = 0.0;
      if (isCat) {
        vec2 shTop = vec2(frontPivot.x, frontPivot.y + 0.16);
        float shZone = exp(-dot((uv - shTop) / vec2(0.14, 0.16), (uv - shTop) / vec2(0.14, 0.16)))
                     * upperMask * (1.0 - headMask * 0.65);
        shUndul = sin(uWalkPhase + 1.5707963) * 0.016 * uMoving * shZone;
      }

      pos.y += (bodyBob + spineWave + shUndul) * uBaseSize;
      pos.x += ((uBodyLeanX * 0.022 + weightSurge) * walkMotionFade / asp) * upperMask * uBaseSize;

      // Head kinematics: 90% gyro-stabilized predatory gaze for cats; cheerful nod for dogs
      float dogNodY = isCat ? 0.0 : (sin(uWalkPhase * 2.0 - 0.35) * mix(0.010, 0.018, gBlend) * uMoving);
      float dogNodTilt = isCat ? 0.0 : (cos(uWalkPhase * 2.0) * 0.042 * uMoving);
      float headStabY = isCat ? (-(bodyBob + spineWave) * 0.90) : (-bodyBob * 0.32 + dogNodY);
      float sniffY = sin(uSniffPhase) * 0.009 * uSniffAmt - 0.014 * uSniffAmt;
      float sniffX = cos(uSniffPhase * 0.5) * 0.008 * uSniffAmt;
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, (uHeadTilt * 0.72 + dogNodTilt) * walkMotionFade);
      pos.x += (hDelta.x + ((uHeadLookX + sniffX) * walkMotionFade / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + headStabY + sniffY) * headMask * uBaseSize;

      // Floppy/alert ear bounce out of phase with stride (-0.5 rad) scaled by uEarFlopAmt
      float earStride = sin(uWalkPhase * 2.0 - 0.5) * uMoving * uEarFlopAmt;
      if (uEarL.x > 0.01) {
        float el = exp(-dot((uv - uEarL) / 0.085, (uv - uEarL) / 0.085));
        pos.y += (earStride * (isCat ? 0.007 : 0.024) + uEarFlickL * 0.004) * el * uBaseSize;
        pos.x += (earStride * (isCat ? -0.003 : -0.010) / asp) * el * uBaseSize;
      }
      if (uEarR.x > 0.01) {
        float er = exp(-dot((uv - uEarR) / 0.085, (uv - uEarR) / 0.085));
        pos.y += (earStride * (isCat ? 0.007 : 0.024) + uEarFlickR * 0.004) * er * uBaseSize;
        pos.x += (earStride * (isCat ? -0.003 : -0.010) / asp) * er * uBaseSize;
      }

      // Free walking tail ONLY when uTailWidth > 0.001 (ZERO bobtail hindquarters wag on Corgi & Frenchie!)
      if (tailMask > 0.001) {
        vec2 tDir = normalize(vec2(tVec.x * asp, tVec.y));
        vec2 tPerp = vec2(-tDir.y, tDir.x);
        float wag = isCat
          ? (sin(uTailPhase - proj * 2.6) * max(0.026, uTailAmp * 1.40) * uTailWag * pow(proj, 1.25))
          : (sin(uTailPhase) * max(0.028, uTailAmp * 1.45) * uTailWag * pow(proj, 1.15));
        pos.x += (tPerp.x * wag / asp) * tailMask * uBaseSize;
        pos.y += (tPerp.y * wag) * tailMask * uBaseSize;
      }

      float bodyMask = (1.0 - headMask) * (1.0 - tailMask) * smoothstep(legTop * 0.85, legTop * 1.55, vy);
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

        vec2 beakPos = vec2(uHeadCenter.x + 0.06 * uPerchFacing, uHeadCenter.y - 0.04);
        float beakMask = exp(-dot((uv - beakPos) / vec2(0.08, 0.06), (uv - beakPos) / vec2(0.08, 0.06))) * headMask;
        float chatter = (0.5 - 0.5 * cos(uTalkPhase * 11.5)) * 0.012 * uTalkAmt;
        pos.y -= chatter * beakMask * uBaseSize;
      }

      // Subtle feather preen shimmer, majestic wing-spread flare, shake ripple & cozy roost curl (strictly above claws)
      float rufWave = sin(uRufflePhase * 3.0) * 0.010 * uRuffleAmt * perchUpper;
      float flankMask = smoothstep(0.10, 0.34, abs(ux - 0.50)) * perchUpper * (1.0 - headMask * 0.65);
      float wingSide = ux < 0.50 ? -1.0 : 1.0;
      float spreadAmt = clamp(uWingSpreadAmt, 0.0, 1.0);
      float shakeP = clamp(uShakeAmt, 0.0, 1.0);
      float shakeWaveP = sin(uShakePhase - vy * 5.0) * 0.022 * shakeP * perchUpper;
      float curlP = clamp(uCurlAmt, 0.0, 1.0);
      pos.x += (rufWave / asp) * (ux - 0.5) * 1.6 * uBaseSize;
      pos.x += ((wingSide * 0.068 * spreadAmt * flankMask + shakeWaveP) / asp) * uBaseSize;
      pos.y += (0.042 * spreadAmt * flankMask - 0.022 * curlP * perchUpper) * uBaseSize;
      pos.x -= (ux - 0.50) * 0.045 * curlP * perchUpper * uBaseSize;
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
      float breath = clamp(0.5 - 0.5 * cos(uBreathPhase) + 0.12 * sin(2.0 * uBreathPhase - 0.6), 0.0, 1.15);
      float pantBounce = sin(uPantPhase) * 0.006 * uPantAmt;
      float purrWave = 0.5 - 0.5 * cos(uHappyPhase);
      float yawnChest = clamp(uYawnAmt, 0.0, 1.0) * 0.024;
      pos.y += (breath * 0.0075 * min(1.15, uBreath) + pantBounce + purrWave * 0.0055 * uPetHappy + yawnChest) * chestMask * uBaseSize;

      // Expressive vertical posture kinematics (zero lateral stomach distortion)
      float upperMask = smoothstep(0.10, 0.34, vy);
      float archFactor = sin(clamp(ux, 0.0, 1.0) * 3.14159265);
      pos.y += uStretchAmt * 0.038 * archFactor * upperMask * uBaseSize;

      // Dog play-bow: front chest dips gently while rear stays lifted
      float frontBow = 1.0 - smoothstep(0.32, 0.68, ux);
      pos.y += uPlayBowAmt * (-0.036 * frontBow + 0.020 * (1.0 - frontBow)) * upperMask * uBaseSize;

      // Cat pounce-play: front crouch + excited rear wiggle
      float pounceAmt = clamp(uPounceAmt, 0.0, 1.0);
      float rearWiggle = sin(uHappyPhase * 4.5) * 0.022 * pounceAmt * (1.0 - frontBow);
      pos.y += pounceAmt * (-0.030 * frontBow + 0.018 * (1.0 - frontBow)) * upperMask * uBaseSize;
      pos.x += (rearWiggle / asp) * upperMask * uBaseSize;

      // Damped head-to-tail fur shake ripple
      float shakeAmt = clamp(uShakeAmt, 0.0, 1.0);
      if (shakeAmt > 0.001) {
        float shakeWave = sin(uShakePhase - ux * 5.2) * 0.024 * shakeAmt;
        pos.x += (shakeWave / asp) * upperMask * uBaseSize;
        pos.y += abs(shakeWave) * 0.25 * upperMask * uBaseSize;
      }

      // Cozy curled nap/rest posture
      float curlAmt = clamp(uCurlAmt, 0.0, 1.0);
      pos.y -= curlAmt * 0.020 * upperMask * uBaseSize;
      pos.x -= (ux - 0.50) * 0.036 * curlAmt * upperMask * uBaseSize;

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
      float yawnAmt = clamp(uYawnAmt, 0.0, 1.0);
      float yawnTilt = -0.14 * yawnAmt;
      float yawnLift = 0.026 * yawnAmt;
      float totTilt = uHeadTilt + gTilt + yawnTilt;
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, totTilt);
      pos.x += (hDelta.x + ((uHeadLookX + sniffX) / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + gBobY + pNodY + sniffY + yawnLift + purrWave * 0.006 * uPetHappy) * headMask * uBaseSize;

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

  // Volumetric 3/4 pivot turn relief: width NEVER collapses paper-thin (min 0.94x width)
  if (uTurnSquashX > 0.001) {
    float tAmt = clamp(uTurnSquashX, 0.0, 1.0);
    pos.x *= mix(1.0, 0.94, tAmt);
    float midCurve = sin(clamp(ux, 0.0, 1.0) * 3.14159265);
    pos.y += tAmt * 0.015 * midCurve * smoothstep(0.08, 0.30, vy) * uBaseSize;
  }

  // Flip X horizontally for travel direction (walk/fly sprites face RIGHT)
  if (uFlipX < 0.0) {
    pos.x = -pos.x;
  }

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

// Photorealistic Room-Integrated Fragment Shader (flat FXC-safe graph: instant compile, zero context loss!)
const PET_FRAG = `
uniform sampler2D uMap;
uniform sampler2D uBlinkMap;
uniform float uHasBlinkMap;
uniform sampler2D uAltMap;
uniform float uAltBlend;
uniform float uAltMirrorMatch;
uniform float uTurnShade;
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
  float inB = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
  return texture2D(tex, clamp(p, vec2(0.0), vec2(1.0))) * inB;
}

void main() {
  vec2 restUv = mapAspectUv(vUv, uRestAspect, uQuadAspect);
  vec2 altBaseUv = uAltMirrorMatch < 0.0 ? vec2(1.0 - vUv.x, vUv.y) : vUv;
  vec2 altUv = mapAspectUv(altBaseUv, uAltAspect, uQuadAspect);

  vec4 texA = sampleInBounds(uMap, restUv);
  vec4 texB = sampleInBounds(uAltMap, altUv);
  float rawAlt = clamp(uAltBlend, 0.0, 1.0);
  vec4 tex = mix(texA, texB, rawAlt);
  if (tex.a < 0.08) discard;
  float softAlpha = smoothstep(0.08, 0.45, tex.a);

  // Unified closest-eye photographic/anatomical blink (flat unconditional samples -> zero FXC stall)
  vec3 colA = texA.rgb;
  float blinkAmt = clamp(max(uBlink, uPetHappy * 0.22), 0.0, 1.0);
  float doBlink = step(0.5, uCanBlink) * step(0.01, blinkAmt) * step(0.5, max(step(rawAlt, 0.5), step(0.92, blinkAmt)));

  vec2 radBase = max(uEyeSize, vec2(0.017, 0.017));
  float dL = uEyeL.x >= 0.01 ? length((restUv - uEyeL) / radBase) : 99.0;
  float dR = uEyeR.x >= 0.01 ? length((restUv - uEyeR) / radBase) : 99.0;
  vec2 eyeC = dL <= dR ? uEyeL : uEyeR;
  float hasEye = step(0.01, eyeC.x);

  vec4 shutSample = sampleInBounds(uBlinkMap, restUv);
  vec2 rad2 = max(uEyeSize * 1.48, vec2(0.026, 0.026));
  vec4 sOuter = sampleInBounds(uMap, clamp(eyeC + vec2(-rad2.x * 1.16, -rad2.y * 0.12), vec2(0.004), vec2(0.996)));
  vec4 sInner = sampleInBounds(uMap, clamp(eyeC + vec2( rad2.x * 1.16, -rad2.y * 0.12), vec2(0.004), vec2(0.996)));
  vec4 sLower = sampleInBounds(uMap, clamp(eyeC + vec2((restUv.x - eyeC.x) * 0.30, -rad2.y * 1.16), vec2(0.004), vec2(0.996)));
  vec4 sUpper = sampleInBounds(uMap, clamp(eyeC + vec2((restUv.x - eyeC.x) * 0.25,  rad2.y * 1.02), vec2(0.004), vec2(0.996)));

  if (doBlink > 0.5 && hasEye > 0.5) {
    if (uHasBlinkMap > 0.5) {
      vec2 rad1 = max(uEyeSize * 1.18, vec2(0.020, 0.020));
      vec2 e1 = (restUv - eyeC) / rad1;
      float ed1 = length(vec2(e1.x * 0.78, e1.y * 0.86));
      if (ed1 <= 1.62) {
        float b = smoothstep(0.0, 0.95, blinkAmt);
        float seamY = -0.18 + 0.16 * e1.x * e1.x;
        float upperY = mix(1.22, seamY - 0.24, b);
        float lowerY = mix(-1.22, seamY + 0.24, b * 0.72);
        float upperClosed = smoothstep(upperY - 0.16, upperY + 0.14, e1.y);
        float lowerClosed = 1.0 - smoothstep(lowerY - 0.14, lowerY + 0.16, e1.y);
        float fullShut = smoothstep(0.90, 0.97, blinkAmt);
        float lidAmt = clamp(max(max(upperClosed, lowerClosed), fullShut), 0.0, 1.0);
        float orbitMask = 1.0 - smoothstep(0.95, 1.58, ed1);
        float openZone = (1.0 - upperClosed) * (1.0 - lowerClosed) * (1.0 - fullShut);
        float shadowDist = clamp((upperY - e1.y) / 0.34, 0.0, 1.0);
        float midFade = smoothstep(0.06, 0.28, blinkAmt) * (1.0 - smoothstep(0.84, 0.96, blinkAmt));
        float cornealShade = mix(1.0, 0.72 + 0.28 * shadowDist, openZone * orbitMask * midFade);
        vec3 shutCol = shutSample.a > 0.20 ? shutSample.rgb : colA;
        colA = mix(colA * cornealShade, shutCol, lidAmt * orbitMask);
      }
    } else {
      vec2 e2 = (restUv - eyeC) / rad2;
      float ed2 = length(vec2(e2.x * 0.86, e2.y * 0.94));
      if (ed2 <= 1.42) {
        float b = smoothstep(0.0, 0.94, blinkAmt);
        float seamY = -0.18 + 0.16 * e2.x * e2.x;
        float upperY = mix(1.18, seamY - 0.22, b);
        float lowerY = mix(-1.18, seamY + 0.22, b * 0.65);
        float eyeOrbit = 1.0 - smoothstep(0.90, 1.38, ed2);
        float upperClosed = smoothstep(upperY - 0.16, upperY + 0.12, e2.y);
        float lowerClosed = 1.0 - smoothstep(lowerY - 0.12, lowerY + 0.16, e2.y);
        float fullShut = smoothstep(0.90, 0.97, blinkAmt);
        float lidMask = clamp(max(max(upperClosed, lowerClosed), fullShut), 0.0, 1.0) * eyeOrbit;
        float wO = step(0.35, sOuter.a);
        float wI = step(0.35, sInner.a);
        vec3 outerCorner = (wO + wI > 0.5)
          ? (sOuter.rgb * wO + sInner.rgb * wI) / (wO + wI)
          : (sLower.a > 0.35 ? sLower.rgb : colA);
        vec3 lowerLid = sLower.a > 0.35 ? sLower.rgb : outerCorner;
        vec3 furColor = 0.5 * (outerCorner + lowerLid);
        if (sUpper.a > 0.35) furColor = mix(furColor, sUpper.rgb, 0.20);
        float lidShade = mix(0.84, 0.96, smoothstep(-0.75, 0.55, e2.y))
                       * mix(1.0, 0.88, smoothstep(0.55, 1.05, e2.y));
        vec3 lidColor = furColor * lidShade;
        float openZone = (1.0 - upperClosed) * (1.0 - lowerClosed) * (1.0 - fullShut);
        float belowLid = smoothstep(upperY - 0.48, upperY - 0.04, e2.y)
                       * openZone * eyeOrbit * smoothstep(0.08, 0.32, blinkAmt) * (1.0 - smoothstep(0.82, 0.95, blinkAmt));
        vec3 outCol = mix(colA, colA * 0.76, belowLid * 0.65);
        outCol = mix(outCol, lidColor, lidMask);
        float hFade = 1.0 - smoothstep(0.58, 1.02, abs(e2.x));
        float activeLash = (1.0 - smoothstep(0.0, 0.20, abs(e2.y - upperY))) * hFade * eyeOrbit
                         * smoothstep(0.10, 0.35, blinkAmt) * (1.0 - smoothstep(0.74, 0.92, blinkAmt));
        float seamFade = smoothstep(0.72, 0.92, blinkAmt);
        float seamLine = (1.0 - smoothstep(0.0, 0.16, abs(e2.y - seamY))) * hFade * eyeOrbit * seamFade;
        float lashMask = clamp(max(activeLash * 0.72, seamLine * 0.92), 0.0, 1.0);
        vec3 seamDark = min(furColor * 0.26, vec3(0.14, 0.11, 0.10));
        colA = mix(outCol, seamDark, lashMask);
      }
    }
  }

  float altMix = rawAlt * (1.0 - smoothstep(0.92, 0.98, blinkAmt));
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

  // Fast 4-tap unconditional contour rim normal (zero dynamic sampler branching!)
  float r1 = 0.022;
  float useAlt = step(0.80, altMix);
  vec2 rimUv = mix(restUv, altUv, useAlt);
  float aR1 = mix(sampleInBounds(uMap, rimUv + vec2(r1, 0.0)).a, sampleInBounds(uAltMap, rimUv + vec2(r1, 0.0)).a, useAlt);
  float aL1 = mix(sampleInBounds(uMap, rimUv - vec2(r1, 0.0)).a, sampleInBounds(uAltMap, rimUv - vec2(r1, 0.0)).a, useAlt);
  float aU1 = mix(sampleInBounds(uMap, rimUv + vec2(0.0, r1)).a, sampleInBounds(uAltMap, rimUv + vec2(0.0, r1)).a, useAlt);
  float aD1 = mix(sampleInBounds(uMap, rimUv - vec2(0.0, r1)).a, sampleInBounds(uAltMap, rimUv - vec2(0.0, r1)).a, useAlt);
  vec2 grad = vec2(aL1 - aR1, aD1 - aU1);
  float gLen = length(grad);
  vec2 edgeN = gLen > 0.001 ? grad / gLen : vec2(0.0, 1.0);
  float minNeigh = min(min(aR1, aL1), min(aU1, aD1));
  float rimBand = (1.0 - smoothstep(0.14, 0.92, minNeigh)) * smoothstep(0.42, 0.95, tex.a) * 0.82;

  // Volumetric cylindrical room shading: world-space flank normal facing window vs fireplace
  float worldU = uFlipX < 0.0 ? (1.0 - vUv.x) : vUv.x;
  float surfNx = clamp((worldU - 0.5) * 2.0 + uTurnShade, -1.0, 1.0);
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
  if (uPoseMode < 2.5) {
    float isDesk = step(1.5, uPoseMode);
    float aoBand = mix(0.24, 0.30, isDesk);
    float gBounce = 1.0 - smoothstep(0.0, 0.25, vUv.y);
    col = mix(col, col * 0.78 + uGroundTint * 0.22, gBounce * mix(0.68, 0.76, isDesk));
    float minAO = clamp(uContactAO * mix(0.90, 0.84, isDesk), 0.22, 0.72);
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
uniform float uAltMirrorMatch;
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
  float rIn = step(0.0, rUv.x) * step(rUv.x, 1.0) * step(0.0, rUv.y) * step(rUv.y, 1.0);
  float aA = texture2D(uMap, clamp(rUv, vec2(0.0), vec2(1.0))).a * rIn;
  vec2 qAlt = vec2((uFlipX * uAltMirrorMatch) < 0.0 ? (1.0 - p.x) : p.x, p.y);
  vec2 aUv = mapAspectUv(qAlt, uAltAspect, uQuadAspect);
  float aIn = step(0.0, aUv.x) * step(aUv.x, 1.0) * step(0.0, aUv.y) * step(aUv.y, 1.0);
  float aB = texture2D(uAltMap, clamp(aUv, vec2(0.0), vec2(1.0))).a * aIn;
  return mix(aA, aB, clamp(uAltBlend, 0.0, 1.0));
}

float sampleBlurAlpha(vec2 p, float spread) {
  return sampleTexAlpha(p) * 0.50
    + sampleTexAlpha(p + vec2(spread, 0.0)) * 0.25
    + sampleTexAlpha(p - vec2(spread, 0.0)) * 0.25;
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

function makeNoteTex() {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, 64, 64);
  g.shadowColor = "rgba(0,0,0,0.40)";
  g.shadowBlur = 4;
  const gr = g.createLinearGradient(16, 10, 48, 54);
  gr.addColorStop(0, "#ffe48a");
  gr.addColorStop(1, "#f59e0b");
  g.fillStyle = gr;
  g.strokeStyle = gr;
  g.lineWidth = 4.2;
  g.lineCap = "round";
  g.beginPath();
  g.ellipse(22, 46, 8.5, 6.2, -0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(44, 41, 8.5, 6.2, -0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(29, 44);
  g.lineTo(29, 17);
  g.lineTo(51, 12);
  g.lineTo(51, 39);
  g.stroke();
  g.beginPath();
  g.moveTo(29, 24);
  g.lineTo(51, 19);
  g.stroke();
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

function makeSparkleTex() {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, 64, 64);
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 28);
  gr.addColorStop(0, "#ffffff");
  gr.addColorStop(0.35, "#fde68a");
  gr.addColorStop(1, "rgba(251,191,36,0.0)");
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(32, 4);
  g.quadraticCurveTo(36, 28, 60, 32);
  g.quadraticCurveTo(36, 36, 32, 60);
  g.quadraticCurveTo(28, 36, 4, 32);
  g.quadraticCurveTo(28, 28, 32, 4);
  g.closePath();
  g.fill();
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

function detectMonolithBubbleTheme() {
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

  const { isDark, accent } = detectMonolithBubbleTheme();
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

  // STORM MONOLITH frosted glass card (<= 8px logical radius = 14px at 2x DPI, ZERO capsules)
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

  // Crisp 1px STORM MONOLITH bevel border + subtle accent top highlight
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
      uAltMirrorMatch: { value: 1.0 },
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

    // Bottom-anchored geometry: local y=0.000 is exact bottom paw edge (40x36 biomechanical tessellation)
    const geo = new THREE.PlaneGeometry(this._baseSize, this._baseSize, 40, 36);
    geo.translate(0, this._baseSize * 0.5, 0);

    this.uniforms = {
      uMap: { value: null },
      uBlinkMap: { value: null },
      uHasBlinkMap: { value: 0.0 },
      uAltMap: { value: null },
      uAltBlend: { value: 0.0 },
      uAltMirrorMatch: { value: 1.0 },
      uTurnShade: { value: 0.0 },
      uRestAspect: { value: 1.4 },
      uAltAspect: { value: 1.4 },
      uQuadAspect: { value: 1.4 },
      uBaseSize: { value: this._baseSize },
      uAspect: { value: 1.4 },
      uSpecies: { value: 0.0 },
      uGaitBlend: { value: 0.0 },
      uLegTopV: { value: 0.34 },
      uHipUv: { value: new THREE.Vector2(0.30, 0.44) },
      uShoulderUv: { value: new THREE.Vector2(0.70, 0.43) },
      uLegSplits: { value: new THREE.Vector4(0.10, 0.28, 0.68, 0.90) },
      uLegMidU: { value: new THREE.Vector2(0.49, 0.51) },
      uStrideNorm: { value: 0.25 },
      uEarFlopAmt: { value: 0.35 },
      uTurnSquashX: { value: 0.0 },
      uTurnBridge: { value: 0.0 },
      uLandingFlare: { value: 0.0 },
      uWingFlapSigns: { value: new THREE.Vector2(1.0, -1.0) },
      uPerchFacing: { value: -1.0 },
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
      uWingSpreadAmt: { value: 0.0 },
      uYawnAmt: { value: 0.0 },
      uShakeAmt: { value: 0.0 },
      uShakePhase: { value: 0.0 },
      uPounceAmt: { value: 0.0 },
      uCurlAmt: { value: 0.0 },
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
    this.mesh.renderOrder = isFloor2d ? 32 : 5;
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

    // Floating heart, zzz, note & sparkle particles
    this.heartTex = makeHeartTex();
    this.zzzTex = makeZzzTex();
    this.noteTex = makeNoteTex();
    this.sparkleTex = makeSparkleTex();
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.group.add(this.particleGroup);

    // Talking parrot STORM MONOLITH frosted-glass speech bubble sprite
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
      allowSurfaceWalk: false,
      avoidBox: null,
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
    this.activePerchId = "";
    this.activePerchHopHalfW = 0.095;
    this.flightObstacles = [];
    this.flightRoomBox = null;
    this.flightArc = null;
    this.flightPhase = "none";
    this.flightPhaseTimer = 0.0;
    this.flightDepthScale = 1.0;
    this.landingFlare = 0.0;
    this.takeoffDur = 0.26;
    this.touchdownDur = 0.30;
    this.clawsPerchV = 0.30;
    this.clawsFlyV = 0.24;
    this.bodyCenterFlyV = 0.45;
    this.perchFacing = -1;
    this.flapHz = 5.0;
    this.glideRatio = 0.26;
    this.flapSignL = 1.0;
    this.flapSignR = -1.0;
    this.rigLegTopV = 0.34;
    this.rigStrideWorld = 0.38;
    this.rigEarStyle = "prick";
    this.gaitBlend = 0.0;
    this.targetGaitBlend = 0.0;
    this.turnSquashX = 0.0;
    this.turnBridge = 0.0;
    this.turnBridgeVisFlip = 1.0;
    this.turnShade = 0.0;
    this.turnDur = 0.44;
    this.turnTargetDir = 1;
    this.turnFlipped = false;
    this.turnResumeAction = "none";
    this.perchLookOverride = 0;
    this._birdTurn = { active: false, timer: 0.0, dur: 0.36, targetFlip: 1.0, flipped: false, mode: "perch" };
    this.poseCrossfadeBlend = 0.0;
    this.poseCrossfadeDir = 0; // +1: rest->walk, -1: walk->rest, +2: volumetric 3/4 turn bridge, 0: inactive
    this.walkPauseTimer = 0.0;
    this.walkPauseKind = "none";
    this.dismissAccelTimer = 0.0;
    this._lastStepDist = 0.0;
    this._lastStepDt = 0.016;
    this._lastWalkPhaseDelta = 0.0;
    this._lastEffStride = 0.38;
    this._lastEffSize = this._baseSize;
    this._walkPath = {
      active: false,
      mode: "floor2d",
      sx: 0, sd: 0.56, sz: 0,
      cx: 0, cd: 0.56, cz: 0,
      ex: 0, ed: 0.56, ez: 0,
      u: 0, dur: 1.0,
      isTrot: false,
      pauseAtU: -1,
      pausedDone: false,
    };
    this._flightCurve = {
      active: false,
      isEntering: false,
      isDismiss: false,
      targetIdx: 0,
      p0x: 0, p0y: 0, p0z: 0,
      p1x: 0, p1y: 0, p1z: 0,
      p2x: 0, p2y: 0, p2z: 0,
      p3x: 0, p3y: 0, p3z: 0,
      u: 0, dur: 1.2,
      yMatchOffset: 0,
      prevVx: 0, prevVy: 0,
    };
    this._hopState = {
      active: false,
      hopsLeft: 0,
      phase: "crouch",
      timer: 0,
      startX: 0,
      targetX: 0,
      liftY: 0,
    };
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
    this.curWingSpread = 0.0;
    this.tgtWingSpread = 0.0;
    this.curYawnAmt = 0.0;
    this.tgtYawnAmt = 0.0;
    this.curShakeAmt = 0.0;
    this.tgtShakeAmt = 0.0;
    this.shakePhase = 0.0;
    this.curPounceAmt = 0.0;
    this.tgtPounceAmt = 0.0;
    this.curCurlAmt = 0.0;
    this.tgtCurlAmt = 0.0;
    this.actionParticleTimer = 0.0;
    this.lastActionId = "idle";
    this.walkScaleFactor = 1.0;
    this.curOpacity = 1.0;
    this.perchHopOffsetX = 0.0;
    this.perchHopLiftY = 0.0;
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
    this.dismissPrepareDur = 0.36;
    this.dismissPrepareSwapped = false;
    this.dismissStartX = 0;
    this.dismissStartY = 0;
    this.dismissStartZ = 0;
    this.dismissArc = null;
    this.transitionStage = "none";
    this.transitionTimer = 0;
    this.pendingWalkTargetX = 0;
    this.pendingWalkTargetDepthT = 0.56;
    this.pendingWalkTargetZ = 0;
    this.pendingWalkTrot = false;
    this.pendingWalkAllowPause = true;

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
    const zBack = this.floorDepthRange ? Math.max(-0.36, this.floorDepthRange.zBack) : -0.34;
    const zFront = this.floorDepthRange ? Math.min(0.0, this.floorDepthRange.zFront) : -0.06;
    this.floorZ = zBack + (zFront - zBack) * t;
    // Apply smooth 3D perspective depth along wooden floorboards
    this.z = this.floorZ;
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
    if (typeof ctx.allowSurfaceWalk === "boolean") {
      this.surfaceCtx.allowSurfaceWalk = ctx.allowSurfaceWalk;
    } else if (typeof ctx.surface === "string") {
      this.surfaceCtx.allowSurfaceWalk = ctx.surface === "on_bed";
    }
    if (ctx.avoidBox && typeof ctx.avoidBox === "object") {
      this.surfaceCtx.avoidBox = {
        minX: Number(ctx.avoidBox.minX),
        maxX: Number(ctx.avoidBox.maxX),
        minZ: Number(ctx.avoidBox.minZ),
        maxZ: Number(ctx.avoidBox.maxZ),
      };
    } else if (ctx.avoidBox === null) {
      this.surfaceCtx.avoidBox = null;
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
      if (this.species !== "parrot" && this.state !== "entering" && this.state !== "leaving" && this.state !== "walking") {
        this.x = ctx.x;
      }
    }
    if (typeof ctx.z === "number" && Number.isFinite(ctx.z)) {
      this.bounds.restZ = ctx.z;
      this.bounds.z = ctx.z;
      if (this.species !== "parrot" && this.state !== "entering" && this.state !== "leaving" && this.state !== "walking") {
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
    const roomHalfW = Math.max(Number(this.bounds.roomHalfW) || 0, (Number(this.bounds.roomW) || 0) * 0.5, estHalfW);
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
      if (this.mode === "desk3d") {
        this.z = this.bounds.restZ ?? this.bounds.z ?? 0.0;
      }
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
    if (this.species === "parrot" && this.state !== "entering" && this.state !== "leaving" && this.state !== "flying") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, this.perchAnchor.z) : this.perchAnchor.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  setFlightObstacles(obstacles = [], roomBox = null) {
    this.flightObstacles = Array.isArray(obstacles)
      ? obstacles
        .filter((o) => o && Number.isFinite(o.minX) && Number.isFinite(o.maxX) && Number.isFinite(o.minY) && Number.isFinite(o.maxY) && Number.isFinite(o.minZ) && Number.isFinite(o.maxZ))
        .map((o) => ({
          id: String(o.id || ""),
          minX: Number(o.minX),
          maxX: Number(o.maxX),
          minY: Number(o.minY),
          maxY: Number(o.maxY),
          minZ: Number(o.minZ),
          maxZ: Number(o.maxZ),
        }))
      : [];
    if (roomBox && typeof roomBox === "object") {
      this.flightRoomBox = {
        minX: Number.isFinite(roomBox.minX) ? Number(roomBox.minX) : -4.45,
        maxX: Number.isFinite(roomBox.maxX) ? Number(roomBox.maxX) : 4.65,
        minY: Number.isFinite(roomBox.minY) ? Number(roomBox.minY) : 0.48,
        maxY: Number.isFinite(roomBox.maxY) ? Number(roomBox.maxY) : 2.35,
        minZ: Number.isFinite(roomBox.minZ) ? Number(roomBox.minZ) : -3.15,
        maxZ: Number.isFinite(roomBox.maxZ) ? Number(roomBox.maxZ) : 1.45,
      };
    } else if (roomBox === null) {
      this.flightRoomBox = null;
    }
  }

  getFlightCollisionReport(samples = 32) {
    const fc = this._flightCurve;
    if (!fc || !fc.active) return { active: false, collisions: [], sampleCount: 0 };
    const n = Math.max(8, Math.min(64, Number(samples) || 32));
    const effSize = this._getEffSizeForKey(this.hasDedicatedFlyTex && this.resolvedKeys.fly ? this.resolvedKeys.fly : this.resolvedKeys.rest);
    const wingDropMargin = Math.max(0.26, (this.clawsFlyV + 0.14) * effSize);
    const wingHalfW = Math.max(0.26, effSize * 0.42);
    const topPad = effSize * 0.56;
    const zPad = 0.18;
    const collisions = [];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const pt = this._evalCubicBezier(fc, t);
      for (const obs of (this.flightObstacles || [])) {
        if ((t <= 0.12 && obs.id === fc.srcObsId) || (t >= 0.88 && obs.id === fc.dstObsId)) continue;
        const hitX = (pt.x + wingHalfW > obs.minX) && (pt.x - wingHalfW < obs.maxX);
        const hitY = (pt.y + topPad > obs.minY) && (pt.y - wingDropMargin < obs.maxY);
        const hitZ = (pt.z + zPad > obs.minZ) && (pt.z - zPad < obs.maxZ);
        if (hitX && hitY && hitZ) {
          collisions.push({
            t: Number(t.toFixed(3)),
            obsId: obs.id,
            pt: [Number(pt.x.toFixed(3)), Number(pt.y.toFixed(3)), Number(pt.z.toFixed(3))],
            obsMaxY: Number(obs.maxY.toFixed(3)),
            obsMaxZ: Number(obs.maxZ.toFixed(3)),
          });
        }
      }
    }
    return {
      active: true,
      sampleCount: n - 1,
      srcObsId: fc.srcObsId || "",
      dstObsId: fc.dstObsId || "",
      collisions,
    };
  }

  setPerchPoints(points = []) {
    if (!Array.isArray(points) || !points.length) {
      this.perchPoints = [];
      return;
    }
    const prevId = this.activePerchId || (this.perchPoints[this.activePerchIdx] && this.perchPoints[this.activePerchIdx].id) || "";
    const prevX = this.perchAnchor.x;
    const prevY = this.perchAnchor.barY;
    const prevZ = this.perchAnchor.z;
    this.perchPoints = points.map((pt, idx) => {
      const rawZ = pt.z !== undefined ? Number(pt.z) : this.perchAnchor.z;
      const p = this._projectFloor2dCoords(Number(pt.x) || 0, Number(pt.barY ?? pt.y) || 0, rawZ);
      const rawHop = Number(pt.hopHalfW);
      return {
        id: pt.id || `perch_${idx}`,
        x: p.x,
        barY: p.y,
        z: p.z,
        hopHalfW: Number.isFinite(rawHop) ? Math.max(0.025, Math.min(0.14, rawHop)) : 0.095,
        obstacleId: pt.obstacleId ? String(pt.obstacleId) : "",
      };
    });
    const matchedIdx = prevId ? this.perchPoints.findIndex((pt) => pt.id === prevId) : -1;
    if (this.species === "parrot" && this.state === "flying" && this._flightCurve && this._flightCurve.active && !this._flightCurve.isDismiss && !this._flightCurve.isEntering) {
      const tgtId = this._flightCurve.dstPerchId || "";
      const newTgtIdx = tgtId ? this.perchPoints.findIndex((pt) => pt.id === tgtId) : -1;
      if (newTgtIdx >= 0) {
        this._flightCurve.targetIdx = newTgtIdx;
      } else {
        this._startFlightTo(this.perchPoints[0], 0);
      }
      return;
    }
    if (matchedIdx >= 0) {
      this.activePerchIdx = matchedIdx;
      const cur = this.perchPoints[matchedIdx];
      const movedDist = Math.hypot(cur.x - prevX, cur.barY - prevY, cur.z - prevZ);
      this.activePerchId = cur.id;
      this.activePerchHopHalfW = cur.hopHalfW;
      if (this.species === "parrot" && this.state !== "flying" && this.state !== "entering" && this.state !== "leaving") {
        if (movedDist > 0.18 && matchedIdx !== 0) {
          this._startFlightTo(this.perchPoints[0], 0);
        } else {
          this.perchAnchor = { x: cur.x, barY: cur.barY, z: cur.z };
          this.x = cur.x;
          this.y = cur.barY;
          this.z = this.mode === "floor2d" ? Math.max(-0.06, cur.z) : cur.z;
          this._syncPosition();
          this._applyPoseTexture();
        }
      }
      return;
    }
    this.activePerchIdx = 0;
    const primary = this.perchPoints[0];
    if (this.species === "parrot" && prevId && (this.state === "perched" || this.state === "sleeping")) {
      this.activePerchId = primary.id;
      this.activePerchHopHalfW = primary.hopHalfW;
      this._startFlightTo(primary, 0);
      return;
    }
    this.activePerchId = primary.id;
    this.activePerchHopHalfW = primary.hopHalfW;
    if (primary && this.species === "parrot" && this.state !== "flying" && this.state !== "entering" && this.state !== "leaving") {
      this.perchAnchor = { x: primary.x, barY: primary.barY, z: primary.z };
      this.x = primary.x;
      this.y = primary.barY;
      this.z = this.mode === "floor2d" ? Math.max(-0.06, primary.z) : primary.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  _computeInwardPerchFlipX() {
    if (this.perchLookOverride === 1 || this.perchLookOverride === -1) {
      return this.perchLookOverride;
    }
    // Face inward toward room center (x=0), respecting species perch_facing (+1 Lorikeet, -1 others)
    const desiredDir = this.x >= 0.0 ? -1.0 : 1.0;
    const pf = this.perchFacing >= 0 ? 1.0 : -1.0;
    return desiredDir * pf;
  }

  _getPerchTorsoV() {
    const pm = this.meta && this.meta.pets && this.resolvedKeys.rest
      ? this.meta.pets[this.resolvedKeys.rest]
      : null;
    const hcV = pm && Array.isArray(pm.head_center) && pm.head_center.length >= 2
      ? (1.0 - Number(pm.head_center[1]))
      : 0.72;
    return Math.max(this.clawsPerchV + 0.08, (this.clawsPerchV + hcV) * 0.5);
  }

  _getEffSizeForKey(key) {
    const headroomComp = this._computeHeadroomComp(key);
    return this.size * (this.breedSizeScale || 1.0) * headroomComp;
  }

  _computeParrotYMatchOffset() {
    if (!this.hasDedicatedFlyTex || !this.resolvedKeys.fly) return 0.0;
    const perchEff = this._getEffSizeForKey(this.resolvedKeys.rest);
    const flyEff = this._getEffSizeForKey(this.resolvedKeys.fly);
    const perchTorsoAboveBar = (this._getPerchTorsoV() - this.clawsPerchV) * perchEff;
    const flyTorsoAboveClaw = (this.bodyCenterFlyV - this.clawsFlyV) * flyEff;
    return perchTorsoAboveBar - flyTorsoAboveClaw;
  }

  _buildParrotCubicFlight(sx, sy, sz, ex, ey, ez, opts = {}) {
    const fc = this._flightCurve;
    const effSize = this._getEffSizeForKey(this.hasDedicatedFlyTex && this.resolvedKeys.fly ? this.resolvedKeys.fly : this.resolvedKeys.rest);
    const { roomHalfH } = this._getExitFrustumBounds();
    const maxApexY = roomHalfH - effSize * 0.58;
    const dx = ex - sx;
    const dy = ey - sy;
    const dist = Math.hypot(dx, dy);
    const speedDiv = this.flapHz ? (1.8 + this.flapHz * 0.14) : 2.4;
    const dur = opts.dur || Math.max(0.95, Math.min(2.55, dist / speedDiv + 0.52));
    const flyZDefault = this.mode === "floor2d" ? 0.18 : (sz + ez) * 0.5;
    const endZ = this.mode === "floor2d" ? Math.max(-0.06, ez) : ez;

    const srcPerch = this.perchPoints && this.perchPoints[this.activePerchIdx];
    const dstIdx = typeof opts.targetIdx === "number" ? opts.targetIdx : this.activePerchIdx;
    const dstPerch = this.perchPoints && this.perchPoints[dstIdx];
    const srcObsId = opts.srcObsId || (!opts.isEntering && srcPerch ? (srcPerch.obstacleId || "") : "");
    const dstObsId = opts.dstObsId || (!opts.isDismiss && dstPerch ? (dstPerch.obstacleId || "") : "");

    let p1x;
    let p1y;
    let p1z = flyZDefault;
    let p2x;
    let p2y;
    let p2z = flyZDefault;

    if (this.mode === "desk3d") {
      const wingDropMargin = Math.max(0.30, (this.clawsFlyV + 0.16) * effSize);
      const wingHalfW = Math.max(0.32, effSize * 0.46);
      const topPad = effSize * 0.58;
      const zPad = 0.20;
      const rb = this.flightRoomBox || { minX: -4.45, maxX: 4.65, minY: 0.48, maxY: 2.35, minZ: -3.15, maxZ: 1.45 };
      const safeMinX = rb.minX + wingHalfW;
      const safeMaxX = rb.maxX - wingHalfW;
      const safeCruiseMaxY = Math.min(rb.maxY, 1.88);

      if (opts.isEntering) {
        p1x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.34));
        p1y = Math.min(rb.maxY, Math.max(sy, ey + 0.65));
        p2x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.78));
        p2y = Math.min(rb.maxY, ey + 0.32);
        p1z = Math.max(rb.minZ, Math.min(rb.maxZ, Math.max(sz, ez + 0.35)));
        p2z = Math.max(rb.minZ, Math.min(rb.maxZ, ez + 0.18));
      } else if (opts.isDismiss) {
        p1x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.25));
        p1y = sy + 1.15;
        p1z = Math.max(rb.minZ, Math.min(rb.maxZ, sz + 0.45));
        p2x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.68));
        p2y = Math.max(ey - 0.45, sy + 2.25);
        p2z = Math.max(rb.minZ, Math.min(rb.maxZ, ez));
      } else {
        const openZ = Math.max(Math.max(sz, ez) + 0.42, -0.45);
        const flyZ = Math.max(rb.minZ, Math.min(0.45, openZ));
        p1x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.24));
        p2x = Math.max(safeMinX, Math.min(safeMaxX, sx + dx * 0.76));
        p1z = Math.max(sz, flyZ);
        p2z = Math.max(ez, flyZ);
        const hiY = Math.max(sy, ey);
        p1y = Math.min(safeCruiseMaxY, Math.max(sy + 0.34, hiY + Math.min(0.55, 0.28 + dist * 0.08)));
        p2y = Math.min(safeCruiseMaxY, Math.max(ey + 0.34, hiY + Math.min(0.58, 0.30 + dist * 0.08)));

        // 8-pass 16-sample 3D AABB collision clearance solver
        const obstacles = this.flightObstacles || [];
        const tmpCurve = { p0x: sx, p0y: sy, p0z: sz, p1x, p1y, p1z, p2x, p2y, p2z, p3x: ex, p3y: ey, p3z: endZ };
        const maxLiftY = rb.maxY + 0.25;
        for (let pass = 0; pass < 8; pass++) {
          let adjusted = false;
          tmpCurve.p1x = p1x; tmpCurve.p1y = p1y; tmpCurve.p1z = p1z;
          tmpCurve.p2x = p2x; tmpCurve.p2y = p2y; tmpCurve.p2z = p2z;
          for (let i = 1; i <= 15; i++) {
            const t = i / 16;
            const pt = this._evalCubicBezier(tmpCurve, t);
            if (pt.y < rb.minY) {
              const lift = Math.max(0.08, (rb.minY - pt.y) * 1.4);
              p1y = Math.min(maxLiftY, p1y + lift * (1.0 - t));
              p2y = Math.min(maxLiftY, p2y + lift * t);
              adjusted = true;
            }
            for (const obs of obstacles) {
              if ((t <= 0.10 && obs.id === srcObsId) || (t >= 0.90 && obs.id === dstObsId)) continue;
              const hitX = (pt.x + wingHalfW > obs.minX) && (pt.x - wingHalfW < obs.maxX);
              const hitY = (pt.y + topPad > obs.minY) && (pt.y - wingDropMargin < obs.maxY);
              const hitZ = (pt.z + zPad > obs.minZ) && (pt.z - zPad < obs.maxZ);
              if (!hitX || !hitY || !hitZ) continue;
              const reqY = obs.maxY + wingDropMargin + 0.08;
              if (pt.y < reqY && reqY <= maxLiftY) {
                const lift = Math.max(0.10, (reqY - pt.y) * 1.35);
                p1y = Math.min(maxLiftY, p1y + lift * (1.0 - t));
                p2y = Math.min(maxLiftY, p2y + lift * t);
                adjusted = true;
              }
              const reqZ = obs.maxZ + zPad + 0.10;
              if (pt.z < obs.maxZ + zPad + 0.06 && reqZ <= rb.maxZ) {
                const nudge = Math.max(0.08, (reqZ - pt.z) * 1.25);
                p1z = Math.min(rb.maxZ, p1z + nudge * (1.0 - t));
                p2z = Math.min(rb.maxZ, p2z + nudge * t);
                adjusted = true;
              }
            }
          }
          p1x = Math.max(safeMinX, Math.min(safeMaxX, p1x));
          p2x = Math.max(safeMinX, Math.min(safeMaxX, p2x));
          if (!adjusted) break;
        }
      }
    } else if (opts.isEntering) {
      // Swooping curved approach from upper entry edge down into smooth landing flare (never dips below ey)
      p1x = sx + dx * 0.35;
      p1y = Math.min(maxApexY, Math.max(sy, ey + 0.45));
      p2x = sx + dx * 0.78;
      p2y = Math.min(maxApexY, ey + 0.05);
    } else if (opts.isDismiss) {
      p1x = sx + dx * 0.25;
      p1y = sy + Math.max(0.75, (ey - sy) * 0.55);
      p2x = sx + dx * 0.70;
      p2y = Math.max(ey - 0.35, sy + 1.45);
    } else {
      // Check if flying between two high crown perches -> curve gracefully in a downward swoop valley
      const bothHigh = Math.min(sy, ey) > roomHalfH * 0.38 || (Math.max(sy, ey) + 0.42 > maxApexY);
      if (bothHigh) {
        const floorMinY = (this.bounds.baseY || -3.8) + effSize * 0.75;
        const valleyY = Math.max(floorMinY, Math.min(sy, ey) - 0.55);
        p1x = sx + dx * 0.30;
        p1y = Math.min(maxApexY, Math.max(floorMinY, sy - 0.36));
        p2x = sx + dx * 0.72;
        p2y = Math.min(maxApexY, valleyY);
      } else {
        const arcLift = Math.min(1.30, 0.42 + dist * 0.22);
        const hiY = Math.max(sy, ey);
        p1x = sx + dx * 0.28;
        p1y = Math.min(maxApexY, hiY + arcLift * 0.85);
        p2x = sx + dx * 0.74;
        p2y = Math.min(maxApexY, hiY + arcLift * 0.92);
      }
    }

    fc.active = true;
    fc.isEntering = Boolean(opts.isEntering);
    fc.isDismiss = Boolean(opts.isDismiss);
    fc.targetIdx = dstIdx;
    fc.srcObsId = srcObsId;
    fc.dstObsId = dstObsId;
    fc.dstPerchId = dstPerch ? dstPerch.id : "";
    fc.p0x = sx; fc.p0y = sy; fc.p0z = this.mode === "floor2d" ? 0.18 : sz;
    fc.p1x = p1x; fc.p1y = p1y; fc.p1z = p1z;
    fc.p2x = p2x; fc.p2y = p2y; fc.p2z = p2z;
    fc.p3x = ex; fc.p3y = ey; fc.p3z = endZ;
    fc.u = 0.0;
    fc.dur = dur;
    fc.yMatchOffset = this._computeParrotYMatchOffset();
    fc.prevVx = dx;
    fc.prevVy = dy;
    this.flightArc = fc;
    return fc;
  }

  _startFlightTo(dst, targetIdx = -1) {
    if (!dst || this.species !== "parrot") return false;
    if (this.state === "gone" || this.state === "leaving") return false;
    this._unlockAudioSafe();
    this.forcedBehavior = null;
    this._hopState.active = false;
    this.perchHopOffsetX = 0.0;
    this.perchHopLiftY = 0.0;
    this.blinkPhase = -1;
    this.blinkAmt = 0.0;

    const ex = Number(dst.x);
    const ey = Number(dst.barY !== undefined ? dst.barY : dst.y);
    const ez = Number(dst.z !== undefined ? dst.z : this.perchAnchor.z);
    const alreadyAirborne = this.state === "flying" && (this.flightPhase === "climb" || this.flightPhase === "cruise" || this.flightPhase === "landing_flare");
    this._buildParrotCubicFlight(this.x, this.y, this.z, ex, ey, ez, {
      targetIdx: targetIdx >= 0 ? targetIdx : this.activePerchIdx,
      isEntering: false,
      isDismiss: false,
    });
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;
    this.landingFlare = 0.0;
    this.walkDir = ex >= this.x ? 1 : -1;
    this.state = "flying";
    this.idleState = "relaxed";
    if (alreadyAirborne) {
      this.flightPhase = "climb";
      this.flightPhaseTimer = 0.0;
      this.animState = "parrot_fly";
    } else {
      // Full takeoff anticipation crouch (0.26s) before explosive push-off!
      this.flightPhase = "takeoff";
      this.flightPhaseTimer = 0.0;
      this.takeoffDur = 0.26;
      this.flightDepthScale = 1.0;
      this.animState = "parrot_takeoff";
    }
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    return true;
  }

  _startBirdTurn(targetFlip, mode = "perch") {
    if (this.species !== "parrot") return false;
    const f = targetFlip < 0 ? -1.0 : 1.0;
    const curFlip = this.uniforms && this.uniforms.uFlipX ? (this.uniforms.uFlipX.value < 0 ? -1.0 : 1.0) : 1.0;
    if (mode === "perch" && f === curFlip && !this._birdTurn.active) {
      this.perchLookOverride = -f;
    } else if (mode === "perch") {
      this.perchLookOverride = f;
    }
    const tgt = mode === "perch" ? (this.perchLookOverride || f) : f;
    this._birdTurn.active = true;
    this._birdTurn.timer = 0.0;
    this._birdTurn.dur = mode === "flight" ? 0.32 : 0.36;
    this._birdTurn.targetFlip = tgt;
    this._birdTurn.flipped = false;
    this._birdTurn.mode = mode;
    this.turnSquashX = 0.0;
    this.turnShade = 0.0;
    this._playPetSfx("flutter");
    return true;
  }

  flyToNextPerch(preferredIdx = -1) {
    if (this.species !== "parrot") return false;
    if (this.state === "gone" || this.state === "leaving") return false;
    if (!this.perchPoints || this.perchPoints.length < 2) {
      // Graceful scenic swoop loop around room back to current perch when only 1 perch exists
      const px = this.perchAnchor.x;
      const py = this.perchAnchor.barY;
      const pz = this.perchAnchor.z;
      const side = px >= 0 ? -1 : 1;
      const fc = this._flightCurve;
      fc.active = true;
      fc.isEntering = false;
      fc.isDismiss = false;
      fc.targetIdx = this.activePerchIdx;
      fc.srcObsId = "";
      fc.dstObsId = "";
      fc.dstPerchId = this.activePerchId || "";
      fc.p0x = this.x; fc.p0y = this.y; fc.p0z = this.mode === "floor2d" ? 0.18 : this.z;
      fc.p1x = px + side * 2.1; fc.p1y = py + 1.45; fc.p1z = this.mode === "floor2d" ? 0.18 : pz + 0.45;
      fc.p2x = px - side * 1.1; fc.p2y = py + 1.30; fc.p2z = this.mode === "floor2d" ? 0.18 : pz + 0.35;
      fc.p3x = px; fc.p3y = py; fc.p3z = this.mode === "floor2d" ? Math.max(-0.06, pz) : pz;
      fc.u = 0.0;
      fc.dur = 1.95;
      fc.yMatchOffset = this._computeParrotYMatchOffset();
      fc.prevVx = side;
      fc.prevVy = 0.5;
      this.flightArc = fc;
      this.state = "flying";
      this.idleState = "relaxed";
      this.flightPhase = "takeoff";
      this.flightPhaseTimer = 0.0;
      this.takeoffDur = 0.24;
      this.flightCycleTime = 0.0;
      this.glideFactor = 0.0;
      this.landingFlare = 0.0;
      this.walkDir = side;
      this.animState = "parrot_takeoff";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      return true;
    }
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
    return this._startFlightTo(dst, nextIdx);
  }

  _advanceDistanceLockedWalk(actualDx, actualDy, dt, isTrot) {
    const effSize = this._getEffectiveSize();
    const effStride = Math.max(0.14, (this.rigStrideWorld || 0.38) * (effSize / this._baseSize) * (isTrot ? 1.22 : 1.0));
    const stepDist = Math.hypot(actualDx, actualDy * 0.65);
    const dPhase = (stepDist / effStride) * Math.PI;
    const prevStepIdx = Math.floor(this.walkPhase / Math.PI);
    this.walkPhase += dPhase;
    const nextStepIdx = Math.floor(this.walkPhase / Math.PI);
    if (nextStepIdx !== prevStepIdx && stepDist > 1e-4) {
      this._playPetSfx("paw");
    }
    const strideNorm = Math.max(0.14, Math.min(0.46, effStride / Math.max(0.25, effSize)));
    this.uniforms.uStrideNorm.value = strideNorm;
    this._lastStepDist = stepDist;
    this._lastStepDt = Math.max(1e-4, dt);
    this._lastWalkPhaseDelta = dPhase;
    this._lastEffStride = effStride;
    this._lastEffSize = effSize;
  }

  _computeStancePawSpeedRatio() {
    if (
      this.species === "parrot" ||
      !this._isWalkPoseActive() ||
      this.transitionStage !== "none" ||
      this.walkPauseTimer > 0 ||
      this._lastStepDist <= 1e-5 ||
      this._lastStepDt <= 1e-5
    ) {
      return 0.0;
    }
    const bodySpeed = this._lastStepDist / this._lastStepDt;
    const omega = this._lastWalkPhaseDelta / this._lastStepDt;
    const duty = this.species === "dog"
      ? (0.62 + (0.50 - 0.62) * this.gaitBlend)
      : 0.68;
    const strideNorm = Number(this.uniforms.uStrideNorm.value) || 0.25;
    const effSize = this._lastEffSize || this._getEffectiveSize();
    const pivotV = Math.max(0.22, Number(this.uniforms.uHipUv.value.y) || (this.rigLegTopV + 0.10));
    const movingFactor = Math.max(0.0, Math.min(1.0, Number(this.uniforms.uMoving.value) || 0.0));
    const rawSweepHalf = duty * strideNorm * movingFactor;
    const actualSweepHalf = Math.min(rawSweepHalf, pivotV * 0.78);
    const vPawLocal = (omega / Math.PI) * (actualSweepHalf * effSize / Math.max(0.20, duty));
    return bodySpeed > 1e-4 ? Math.abs(bodySpeed - vPawLocal) / bodySpeed : 0.0;
  }

  _isDeskPathClear(sx, sz, ex, ez) {
    const b = this.surfaceCtx && this.surfaceCtx.bounds;
    const ab = this.surfaceCtx && this.surfaceCtx.avoidBox;
    const padX = 0.42;
    const padZ = 0.28;
    if (b) {
      if (Number.isFinite(b.minX) && Number.isFinite(b.maxX)) {
        if (ex < b.minX + padX || ex > b.maxX - padX) return false;
      }
      if (Number.isFinite(b.minZ) && Number.isFinite(b.maxZ)) {
        if (ez < b.minZ + padZ || ez > b.maxZ - padZ) return false;
      }
    }
    if (ab && Number.isFinite(ab.minX) && Number.isFinite(ab.maxX) && Number.isFinite(ab.minZ) && Number.isFinite(ab.maxZ)) {
      const mX = 0.34;
      const mZ = 0.24;
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const px = sx + (ex - sx) * t;
        const pz = sz + (ez - sz) * t;
        if (px > ab.minX - mX && px < ab.maxX + mX && pz > ab.minZ - mZ && pz < ab.maxZ + mZ) {
          return false;
        }
      }
    }
    return true;
  }

  _pickBedWalkTarget() {
    if (this.mode !== "desk3d" || !this.surfaceCtx || this.surfaceCtx.surface !== "on_bed" || !this.surfaceCtx.allowSurfaceWalk) {
      return null;
    }
    const candidates = [
      { x: 1.74, z: -1.12 },
      { x: 0.15, z: -1.32 },
      { x: -1.68, z: -1.14 },
      { x: 1.84, z: 0.22 },
      { x: -1.82, z: 0.18 },
      { x: 1.62, z: -0.45 },
    ];
    const valid = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (Math.hypot(c.x - this.x, c.z - this.z) < 0.55) continue;
      if (this._isDeskPathClear(this.x, this.z, c.x, c.z)) {
        valid.push(c);
      }
    }
    if (!valid.length) return null;
    return valid[Math.floor(Math.random() * valid.length)];
  }

  _startPivotTurn(newDir, resumeAction) {
    this.transitionStage = "turning";
    this.transitionTimer = 0.0;
    this.turnDur = 0.44;
    this.turnTargetDir = newDir >= 0 ? 1 : -1;
    this.turnBridgeVisFlip = this.walkDir >= 0 ? 1.0 : -1.0;
    this.turnFlipped = false;
    this.turnSquashX = 0.0;
    this.turnBridge = 0.0;
    this.turnShade = 0.0;
    this.poseCrossfadeDir = 2;
    this.poseCrossfadeBlend = 0.0;
    this.turnResumeAction = resumeAction || "walk";
    this.animState = "turning";
  }

  _launchWalkPath(targetX, targetDepthOrZ, opts = {}) {
    const wp = this._walkPath;
    const isDesk = this.mode === "desk3d";
    const isTrot = Boolean(opts.isTrot);
    const baseSpeed = this.species === "dog" ? (isTrot ? 1.62 : 1.18) : 0.90;

    if (isDesk) {
      const ex = targetX;
      const ez = Number.isFinite(targetDepthOrZ) ? targetDepthOrZ : this.z;
      const dist = Math.hypot(ex - this.x, ez - this.z);
      wp.active = true;
      wp.mode = "desk3d";
      wp.sx = this.x; wp.sz = this.z; wp.sd = this.floorDepthT;
      wp.ex = ex; wp.ez = ez; wp.ed = this.floorDepthT;
      wp.cx = (this.x + ex) * 0.5;
      wp.cz = (this.z + ez) * 0.5;
      wp.cd = this.floorDepthT;
      wp.u = 0.0;
      wp.dur = Math.max(0.55, Math.min(4.8, dist / Math.max(0.45, baseSpeed)));
      wp.isTrot = isTrot;
      wp.pauseAtU = -1;
      wp.pausedDone = true;
      this.targetX = ex;
    } else {
      const ex = opts.allowOffscreen ? targetX : this._clampFloorX(targetX);
      const ed = Number.isFinite(targetDepthOrZ) ? Math.max(0.14, Math.min(0.94, targetDepthOrZ)) : this.floorDepthT;
      const bandY = (this.floorDepthRange && typeof this.floorDepthRange.bandY === "number") ? this.floorDepthRange.bandY : (this.size * 0.22);
      const dist = Math.hypot(ex - this.x, (ed - this.floorDepthT) * bandY);
      const curveArc = opts.straight ? 0.0 : ((Math.random() - 0.5) * 0.16);
      wp.active = true;
      wp.mode = "floor2d";
      wp.sx = this.x; wp.sd = this.floorDepthT; wp.sz = this.z;
      wp.ex = ex; wp.ed = ed; wp.ez = this.z;
      wp.cx = (this.x + ex) * 0.5;
      wp.cd = Math.max(0.16, Math.min(0.92, (this.floorDepthT + ed) * 0.5 + curveArc));
      wp.cz = this.z;
      wp.u = 0.0;
      wp.dur = Math.max(0.50, Math.min(5.6, dist / Math.max(0.45, baseSpeed)));
      wp.isTrot = isTrot;
      const allowPause = opts.allowPause !== false && !opts.isEntering && dist > 1.25;
      wp.pauseAtU = (allowPause && Math.random() < 0.35) ? (0.38 + Math.random() * 0.26) : -1;
      wp.pausedDone = wp.pauseAtU < 0;
      this.targetX = ex;
      this.targetDepthT = ed;
    }

    this.walkPauseTimer = 0.0;
    this.walkPauseKind = "none";
    this.targetGaitBlend = (this.species === "dog" && isTrot) ? 1.0 : 0.0;
    this.walkScaleFactor = this._computeWalkMassComp();
    this.state = opts.isEntering ? "entering" : "walking";
    this.animState = opts.isEntering ? "enter" : (isTrot ? "trot" : "walk");
    this.uniforms.uMoving.value = 1.0;
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
  }

  // Public locomotion command API (P2-612): commands quadruped walk/trot or parrot flight cleanly
  setTarget(x, depthOrZ, opts = {}) {
    if (this.state === "gone" || this.state === "leaving") return false;
    this.forcedBehavior = null;
    this.blinkPhase = -1;
    this.blinkAmt = 0.0;
    this.idleState = "relaxed";

    if (this.species === "parrot") {
      const tx = Number.isFinite(x) ? x : this.perchAnchor.x;
      const ty = Number.isFinite(opts.barY)
        ? opts.barY
        : (Number.isFinite(opts.y) ? opts.y : (Number.isFinite(depthOrZ) ? depthOrZ : this.perchAnchor.barY));
      const tz = Number.isFinite(opts.z) ? opts.z : this.perchAnchor.z;
      return this._startFlightTo({ x: tx, barY: ty, z: tz }, typeof opts.perchIdx === "number" ? opts.perchIdx : -1);
    }

    const isDesk = this.mode === "desk3d";
    let tgtX = Number.isFinite(x) ? x : this.x;
    let tgtDepth = this.floorDepthT;
    let tgtZ = this.z;
    if (isDesk) {
      tgtZ = Number.isFinite(depthOrZ) ? depthOrZ : this.z;
      const b = this.surfaceCtx && this.surfaceCtx.bounds;
      if (b) {
        if (Number.isFinite(b.minX) && Number.isFinite(b.maxX)) {
          tgtX = Math.max(b.minX + 0.42, Math.min(b.maxX - 0.42, tgtX));
        }
        if (Number.isFinite(b.minZ) && Number.isFinite(b.maxZ)) {
          tgtZ = Math.max(b.minZ + 0.28, Math.min(b.maxZ - 0.28, tgtZ));
        }
      }
      if (!this._isDeskPathClear(this.x, this.z, tgtX, tgtZ) && !opts.ignoreObstacles) {
        return false;
      }
    } else {
      tgtX = this._clampFloorX(tgtX);
      tgtDepth = Number.isFinite(depthOrZ) ? Math.max(0.14, Math.min(0.94, depthOrZ)) : this.floorDepthT;
    }

    const dx = tgtX - this.x;
    const newDir = Math.abs(dx) > 0.02 ? (dx >= 0 ? 1 : -1) : this.walkDir;
    const wantTrot = opts.trot !== undefined
      ? Boolean(opts.trot)
      : (opts.gait === "trot" ? true : (opts.gait === "walk" ? false : (this.species === "dog" && Math.abs(dx) > 1.8)));

    this.pendingWalkTargetX = tgtX;
    this.pendingWalkTargetDepthT = tgtDepth;
    this.pendingWalkTargetZ = tgtZ;
    this.pendingWalkTrot = wantTrot;
    this.pendingWalkAllowPause = Boolean(opts.allowPause);

    if (this.state === "walking" || this.state === "entering") {
      this.walkPauseTimer = 0.0;
      this.walkPauseKind = "none";
      if (Math.abs(dx) > 0.04 && newDir !== this.walkDir) {
        this._startPivotTurn(newDir, "walk");
      } else {
        this.walkDir = newDir;
        this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        this._launchWalkPath(tgtX, isDesk ? tgtZ : tgtDepth, {
          isTrot: wantTrot,
          allowPause: Boolean(opts.allowPause),
          straight: Boolean(opts.straight),
        });
      }
      return true;
    }

    // Currently resting: stand_up (0.42s crossfade) -> turning (if reversing) -> curved walk -> sit_down
    this.transitionStage = "stand_up";
    this.transitionTimer = 0.0;
    this.poseCrossfadeBlend = 0.0;
    this.poseCrossfadeDir = 1;
    this.turnTargetDir = newDir;
    this.animState = "stand_up";
    return true;
  }

  getLocomotionDebug() {
    const activeKey = this._currentTexKey();
    const effSize = this._getEffectiveSize();
    const isMovingParrot = this.species === "parrot" && this._isWalkPoseActive();
    let visualY;
    if (this.species === "parrot") {
      const torsoV = isMovingParrot ? this.bodyCenterFlyV : this._getPerchTorsoV();
      visualY = this.group.position.y + (this.mesh ? this.mesh.position.y : 0.0) + torsoV * effSize;
    } else {
      visualY = this.group.position.y + (this.mesh ? this.mesh.position.y : 0.0) + 0.5 * effSize;
    }
    const subState = this.state === "leaving"
      ? this.dismissStage
      : (this.flightPhase !== "none"
        ? this.flightPhase
        : (this.transitionStage !== "none"
          ? this.transitionStage
          : (this.walkPauseTimer > 0 ? this.walkPauseKind : this.idleState)));
    return {
      state: this.state,
      subState,
      species: this.species,
      breed: this.breedId,
      walkPhase: Number(this.walkPhase.toFixed(4)),
      gaitBlend: Number(this.gaitBlend.toFixed(4)),
      turnSquashX: Number(this.turnSquashX.toFixed(4)),
      turnWidthFactor: Number((1.0 - 0.06 * Math.max(0.0, Math.min(1.0, this.turnSquashX))).toFixed(4)),
      turnBridge: Number(this.turnBridge.toFixed(4)),
      birdTurning: Boolean(this._birdTurn && this._birdTurn.active),
      lastActionId: this.lastActionId || "idle",
      landingFlare: Number(this.landingFlare.toFixed(4)),
      glideFactor: Number(this.glideFactor.toFixed(4)),
      visualY: Number(visualY.toFixed(4)),
      meshLocalY: Number((this.mesh ? this.mesh.position.y : 0.0).toFixed(4)),
      footSkatingRatio: Number(this._computeStancePawSpeedRatio().toFixed(4)),
      walkDir: this.walkDir,
      flipX: Number(this.uniforms.uFlipX.value),
      perchFacing: this.perchFacing,
      activeKey,
      x: Number(this.x.toFixed(4)),
      y: Number(this.y.toFixed(4)),
      z: Number(this.z.toFixed(4)),
      floorDepthT: Number(this.floorDepthT.toFixed(4)),
      floorZ: Number(this.floorZ.toFixed(4)),
    };
  }

  // Talking Parrot live speech, beak chatter, crest raise & STORM MONOLITH speech bubble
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

    // Show 3D STORM MONOLITH glass speech bubble synchronously so callers detect speechSprite.visible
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

  // Unified interactive action dispatcher for Cats, Dogs & Parrots (3D Bookshelf & 3D Reading Room)
  performAction(actionId, opts = {}) {
    if (this.state === "gone" || this.state === "leaving") return false;
    this._unlockAudioSafe();
    const act = String(actionId || "").trim().toLowerCase();
    const audio = getSanctuaryAudio();
    this.forcedBehavior = null;
    this.lastActionId = act || "idle";

    if (act === "sleep") {
      if (this.state === "sleeping" || this.idleState === "sleeping") {
        this.state = this.species === "parrot" ? "perched" : "lying";
        this.idleState = "alert_look";
        this.animState = "alert";
        this.idleTimer = 2.8;
        this.stateTimer = 7.0;
        this.blinkAmt = 0.0;
        this.blinkPhase = -1;
        this.tgtCurlAmt = 0.0;
        this._playPetVoice("greeting");
      } else {
        this.transitionStage = "none";
        this.poseCrossfadeDir = 0;
        this.poseCrossfadeBlend = 0.0;
        this.turnBridge = 0.0;
        this.turnSquashX = 0.0;
        this.walkPauseTimer = 0.0;
        this._walkPath.active = false;
        this.flightPhase = "none";
        this.flightPhaseTimer = 0.0;
        this.glideFactor = 0.0;
        this.landingFlare = 0.0;
        this.flightPitch = 0.0;
        this.flightDepthScale = 1.0;
        if (this._flightCurve) this._flightCurve.active = false;
        this.flightArc = null;
        this._enterSleepingState(14.0 + Math.random() * 8.0);
        this._spawnParticle("zzz");
      }
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      return true;
    }

    // Any active command wakes a sleeping pet first
    if (this.state === "sleeping" || this.idleState === "sleeping") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.blinkAmt = 0.0;
      this.blinkPhase = -1;
      this.tgtCurlAmt = 0.0;
    }

    if (act === "pet") {
      if (this.species === "parrot") {
        this.flightPhase = "none";
        this.flightPhaseTimer = 0.0;
        this.glideFactor = 0.0;
        this.landingFlare = 0.0;
        this.flightPitch = 0.0;
        this.flightDepthScale = 1.0;
        if (this._flightCurve) this._flightCurve.active = false;
        this.flightArc = null;
        this._syncMetaMetrics(this._currentTexKey());
        this._applyPoseTexture();
      }
      this.stroke(0.32);
      this._spawnParticle("heart");
      return true;
    }

    if (this.species === "parrot") {
      if (act === "fly") {
        return this.flyToNextPerch();
      }
      if (act === "turn") {
        const curFlip = this.uniforms && this.uniforms.uFlipX ? (this.uniforms.uFlipX.value < 0 ? -1.0 : 1.0) : 1.0;
        return this._startBirdTurn(-curFlip, this._isWalkPoseActive() ? "flight" : "perch");
      }
      // Reset any active/stale flight phase cleanly when switching to a perched action
      this.flightPhase = "none";
      this.flightPhaseTimer = 0.0;
      this.glideFactor = 0.0;
      this.landingFlare = 0.0;
      this.flightPitch = 0.0;
      this.flightDepthScale = 1.0;
      if (this._flightCurve) this._flightCurve.active = false;
      this.flightArc = null;
      if (act === "dance") {
        this.state = "perched";
        this.idleState = "sing_dance";
        this.animState = "sing_dance";
        this.idleTimer = 4.6;
        this.stateTimer = 8.5;
        this.actionParticleTimer = 0.05;
        this._spawnParticle("note");
        this._syncMetaMetrics(this._currentTexKey());
        this._applyPoseTexture();
        if (audio && !this.isSpeaking) {
          this.voiceCooldown = 2.6;
          audio.playPetSound("parrot", Math.random() < 0.5 ? "whistle" : "chirp", this.breedId);
        }
        return true;
      }
      if (act === "wings") {
        this.state = "perched";
        this.idleState = "wing_stretch";
        this.animState = "wing_stretch";
        this.idleTimer = 3.2;
        this.stateTimer = 7.5;
        this._spawnParticle("sparkle");
        this._playPetSfx("flutter");
        return true;
      }
      if (act === "preen") {
        this.state = "perched";
        this.idleState = "feather_ruffle";
        this.animState = "parrot_preen";
        this.idleTimer = 3.4;
        this.stateTimer = 7.5;
        this._spawnParticle("sparkle");
        this._playPetSfx("flutter");
        return true;
      }
      if (act === "hop") {
        this.state = "perched";
        this.idleState = "perch_hop";
        this.animState = "parrot_hop";
        this._hopState.active = false;
        this.idleTimer = 3.2;
        this.stateTimer = 7.5;
        this._playPetSfx("paw");
        return true;
      }
      if (act === "shake") {
        this.state = "perched";
        this.idleState = "feather_shake";
        this.animState = "feather_shake";
        this.idleTimer = 2.4;
        this.stateTimer = 6.5;
        this._playPetSfx("flutter");
        return true;
      }
      if (act === "voice") {
        this.speak();
        return true;
      }
      return false;
    }

    // Quadrupeds (cats & dogs)
    if (act === "walk") {
      if (this.mode === "desk3d" && this.surfaceCtx && this.surfaceCtx.surface === "on_bed" && this.surfaceCtx.allowSurfaceWalk) {
        const bedTgt = this._pickBedWalkTarget();
        if (bedTgt) return this.setTarget(bedTgt.x, bedTgt.z, { trot: false, allowPause: false });
      }
      if (this.mode === "floor2d") {
        const safeMin = this._clampFloorX(this.bounds.minX);
        const safeMax = this._clampFloorX(this.bounds.maxX);
        const mid = (safeMin + safeMax) * 0.5;
        // Walk noticeably across the floor (reversing direction to showcase volumetric turning!)
        const goRight = this.x <= mid;
        const tgtX = this._clampFloorX(goRight
          ? safeMax - Math.random() * Math.max(0.25, (safeMax - safeMin) * 0.18)
          : safeMin + Math.random() * Math.max(0.25, (safeMax - safeMin) * 0.18));
        const tgtD = 0.24 + Math.random() * 0.58;
        return this.setTarget(tgtX, tgtD, {
          trot: this.species === "dog" && Math.abs(tgtX - this.x) > 1.4,
          allowPause: true,
        });
      }
      // Desk/ottoman where walking isn't free: perform graceful volumetric turn-in-place
      this.transitionStage = "none";
      this._startPivotTurn(-this.walkDir, "rest");
      this._playPetSfx("paw");
      return true;
    }
    if (act === "play") {
      this.state = "lying";
      this.idleState = this.species === "dog" ? "play_bow" : "pounce_play";
      this.animState = this.idleState;
      this.idleTimer = 3.6;
      this.stateTimer = 8.0;
      this.happyLevel = Math.max(this.happyLevel, 0.72);
      this.actionParticleTimer = 0.2;
      this._spawnParticle("sparkle");
      if (audio) audio.playPetSound(this.species, this.species === "dog" ? "bark" : "chirp", this.breedId);
      return true;
    }
    if (act === "groom" && this.species === "cat") {
      this.state = "lying";
      this.idleState = this.groomTex ? "grooming" : "kneading";
      this.animState = "groom";
      this.idleTimer = 4.8;
      this.stateTimer = 8.5;
      if (audio) audio.playPetSound("cat", "groom", this.breedId);
      return true;
    }
    if (act === "hop") {
      this.state = "lying";
      this.idleState = "excited_hop";
      this.animState = "excited_hop";
      this.idleTimer = 3.2;
      this.stateTimer = 7.5;
      this.happyLevel = Math.max(this.happyLevel, 0.85);
      this._spawnParticle("sparkle");
      if (audio) audio.playPetSound(this.species, this.species === "dog" ? "yip" : "chirp", this.breedId);
      return true;
    }
    if (act === "stretch") {
      this.state = "lying";
      this.idleState = "yawn_stretch";
      this.animState = "yawn_stretch";
      this.idleTimer = 3.6;
      this.stateTimer = 8.0;
      if (audio) audio.playPetSound(this.species, this.species === "dog" ? "whine" : "purr", this.breedId);
      return true;
    }
    if (act === "shake") {
      this.state = "lying";
      this.idleState = "fur_shake";
      this.animState = "fur_shake";
      this.idleTimer = 2.4;
      this.stateTimer = 7.0;
      this._spawnParticle("sparkle");
      this._playPetSfx("paw");
      return true;
    }
    if (act === "voice") {
      this.state = "lying";
      this.idleState = this.species === "dog" ? "voice_bark" : "alert_look";
      this.animState = this.idleState;
      this.idleTimer = 2.6;
      this.stateTimer = 7.0;
      this.happyLevel = Math.max(this.happyLevel, 0.55);
      if (audio) {
        this.voiceCooldown = 1.6;
        audio.playPetSound(this.species, this.species === "dog" ? "bark" : "meow", this.breedId);
      }
      return true;
    }
    if (act === "turn") {
      this._startPivotTurn(-this.walkDir, "rest");
      this._playPetSfx("paw");
      return true;
    }
    return false;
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
    } else if (name === "wing_stretch") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "wing_stretch";
      this.curWingSpread = this.tgtWingSpread = 1.0;
      this.curHeadLift = this.tgtHeadLift = 0.022;
      this.curTailAmp = this.tgtTailAmp = 0.055;
    } else if (name === "sing_dance") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "sing_dance";
      this.curHeadTilt = this.tgtHeadTilt = 0.14;
      this.curBounceY = 0.032;
      this.talkAmt = 0.85;
      this._spawnParticle("note");
    } else if (name === "yawn_stretch") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = "yawn_stretch";
      this.curYawnAmt = this.tgtYawnAmt = 0.95;
      this.curStretch = this.tgtStretch = 0.65;
      this.blinkAmt = 0.65;
    } else if (name === "fur_shake" || name === "feather_shake") {
      this.state = this.species === "parrot" ? "perched" : "lying";
      this.idleState = name;
      this.curShakeAmt = this.tgtShakeAmt = 1.0;
      this.shakePhase = typeof opts.shakePhase === "number" ? opts.shakePhase : 1.1;
    } else if (name === "pounce_play") {
      this.state = "lying";
      this.idleState = "pounce_play";
      this.curPounceAmt = this.tgtPounceAmt = 0.92;
      this.curTailAmp = this.tgtTailAmp = 0.095;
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
    if (this.species === "parrot") {
      if (this.state === "flying") {
        return this.flightPhase !== "takeoff" && this.flightPhase !== "touchdown";
      }
      if (this.state === "entering") {
        return this.flightPhase !== "touchdown";
      }
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") return this.dismissPrepareSwapped;
        return true;
      }
      return false;
    }
    if (this.state === "entering" || this.state === "walking") return true;
    if (this.state === "leaving") {
      if (this.dismissStage === "prepare") return this.dismissPrepareSwapped;
      return true;
    }
    if (this.transitionStage === "turning") return true;
    if (this.transitionStage === "stand_up") return this.transitionTimer >= 0.30;
    if (this.transitionStage === "sit_down") return this.transitionTimer < 0.32;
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
    } catch (err) {
      _logPetCatch("alphaBitmap", err);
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
            tx.image.decode().catch((err) => {
              _logPetCatch("texDecode", err);
            });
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
    const petsDict = this.meta && this.meta.pets ? this.meta.pets : null;
    const pm = petsDict && key ? petsDict[key] : null;
    const spCode = this.species === "parrot" ? 2.0 : (this.species === "dog" ? 1.0 : 0.0);
    this.uniforms.uSpecies.value = spCode;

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
      this.uniforms.uTailWidth.value = typeof pm.tail_width === "number"
        ? pm.tail_width
        : (BUILTIN_BOBTAIL_BREEDS.has(this.breedId) ? 0.0 : 0.14);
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
      this.uniforms.uEarL.value.set(0.68, 0.70);
      this.uniforms.uEarR.value.set(0.74, 0.69);
      this.uniforms.uTailPivot.value.set(0.25, 0.48);
      this.uniforms.uTailTip.value.set(0.11, 0.58);
      this.uniforms.uTailWidth.value = BUILTIN_BOBTAIL_BREEDS.has(this.breedId) ? 0.0 : 0.14;
      this.tailStyle = BUILTIN_BOBTAIL_BREEDS.has(this.breedId) ? "none" : (this.species === "dog" ? "wag" : "swish");
      this.canBlink = false;
      this.uniforms.uCanBlink.value = 0.0;
    } else {
      this.canBlink = !key || !key.endsWith("_desk");
      this.uniforms.uCanBlink.value = this.canBlink ? 1.0 : 0.0;
      this.tailStyle = this.species === "dog" ? "wag" : (this.species === "parrot" ? "bob" : "swish");
    }

    // Populate biomechanical quadruped & avian rig uniforms from meta.rig + safe breed defaults
    if (this.species === "parrot") {
      const perchMeta = petsDict && this.resolvedKeys.rest ? petsDict[this.resolvedKeys.rest] : null;
      const flyMeta = petsDict && this.resolvedKeys.fly ? petsDict[this.resolvedKeys.fly] : null;
      const flyRig = flyMeta && flyMeta.rig && typeof flyMeta.rig === "object" ? flyMeta.rig : null;
      const builtinP = BUILTIN_PARROT_RIG[this.breedId] || BUILTIN_PARROT_RIG.macaw;

      this.clawsPerchV = this._resolveClawsV(this.resolvedKeys.rest, perchMeta || pm);
      this.clawsFlyV = flyRig && typeof flyRig.claws_fly_v === "number" ? flyRig.claws_fly_v : builtinP.clawsFlyV;
      this.bodyCenterFlyV = flyRig && typeof flyRig.body_center_v === "number" ? flyRig.body_center_v : builtinP.bodyCenterV;
      this.flapHz = flyRig && typeof flyRig.flap_hz === "number" ? flyRig.flap_hz : builtinP.flapHz;
      this.glideRatio = flyRig && typeof flyRig.glide_ratio === "number" ? flyRig.glide_ratio : builtinP.glideRatio;
      this.flapSignL = flyRig && typeof flyRig.flap_sign_l === "number" ? flyRig.flap_sign_l : builtinP.flapSignL;
      this.flapSignR = flyRig && typeof flyRig.flap_sign_r === "number" ? flyRig.flap_sign_r : builtinP.flapSignR;
      const pfPerch = perchMeta && typeof perchMeta.perch_facing === "number" ? perchMeta.perch_facing : null;
      const pfFly = flyRig && typeof flyRig.perch_facing === "number" ? flyRig.perch_facing : null;
      this.perchFacing = pfPerch !== null ? pfPerch : (pfFly !== null ? pfFly : builtinP.perchFacing);

      this.clawsV = this.clawsPerchV;
      this.uniforms.uClawsV.value = this.clawsPerchV;
      this.uniforms.uWingFlapSigns.value.set(this.flapSignL, this.flapSignR);
      this.uniforms.uPerchFacing.value = this.perchFacing >= 0 ? 1.0 : -1.0;
    } else {
      const walkMeta = petsDict && this.resolvedKeys.walk ? petsDict[this.resolvedKeys.walk] : pm;
      const rig = (pm && pm.rig && typeof pm.rig === "object")
        ? pm.rig
        : (walkMeta && walkMeta.rig && typeof walkMeta.rig === "object" ? walkMeta.rig : null);

      const legTop = rig && typeof rig.leg_top_v === "number" ? rig.leg_top_v : (this.species === "dog" ? 0.36 : 0.30);
      const hipUv = rig && Array.isArray(rig.hip_uv) && rig.hip_uv.length >= 2 ? rig.hip_uv : [0.30, legTop + 0.10];
      const shUv = rig && Array.isArray(rig.shoulder_uv) && rig.shoulder_uv.length >= 2 ? rig.shoulder_uv : [0.70, legTop + 0.09];
      const rearRng = rig && Array.isArray(rig.rear_range_u) && rig.rear_range_u.length >= 2 ? rig.rear_range_u : [0.10, 0.49];
      const frontRng = rig && Array.isArray(rig.front_range_u) && rig.front_range_u.length >= 2 ? rig.front_range_u : [0.51, 0.90];
      const rearSplit = rig && typeof rig.rear_split_u === "number" ? rig.rear_split_u : 0.29;
      const frontSplit = rig && typeof rig.front_split_u === "number" ? rig.front_split_u : 0.69;
      const earStyle = rig && typeof rig.ear_style === "string"
        ? rig.ear_style
        : (BUILTIN_FLOPPY_EAR_BREEDS.has(this.breedId) ? "floppy" : (BUILTIN_FOLDED_EAR_BREEDS.has(this.breedId) ? "folded" : "prick"));

      this.rigLegTopV = legTop;
      this.rigStrideWorld = rig && typeof rig.stride_world_len === "number" ? rig.stride_world_len : (this.species === "dog" ? 0.42 : 0.37);
      this.rigEarStyle = earStyle;
      const earFlopAmt = earStyle === "floppy" ? 1.0 : (earStyle === "folded" ? 0.25 : 0.35);

      this.uniforms.uLegTopV.value = legTop;
      this.uniforms.uHipUv.value.set(Number(hipUv[0]), Number(hipUv[1]));
      this.uniforms.uShoulderUv.value.set(Number(shUv[0]), Number(shUv[1]));
      this.uniforms.uLegSplits.value.set(Number(rearRng[0]), Number(rearSplit), Number(frontSplit), Number(frontRng[1]));
      this.uniforms.uLegMidU.value.set(Number(rearRng[1]), Number(frontRng[0]));
      this.uniforms.uEarFlopAmt.value = earFlopAmt;
      this.uniforms.uStrideNorm.value = Math.max(0.14, Math.min(0.46, this.rigStrideWorld / Math.max(0.5, this._baseSize)));
      this.clawsV = 0.0;
      this.uniforms.uClawsV.value = 0.0;
    }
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
      this.poseCrossfadeBlend = 0.0;
      this.poseCrossfadeDir = 0;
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
    this.flightPhase = "none";
    this.flightPhaseTimer = 0.0;
    this.flightDepthScale = 1.0;
    this.landingFlare = 0.0;
    this.turnSquashX = 0.0;
    this.turnBridge = 0.0;
    this.turnShade = 0.0;
    this.perchLookOverride = 0;
    this._birdTurn.active = false;
    this.poseCrossfadeBlend = 0.0;
    this.poseCrossfadeDir = 0;
    this.walkPauseTimer = 0.0;
    this.walkPauseKind = "none";
    this._walkPath.active = false;
    this._flightCurve.active = false;
    this._hopState.active = false;
    this.flightArc = null;
    this.dismissArc = null;
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.curSquashY = this.tgtSquashY = 0.0;
    this.curRiseAmt = this.tgtRiseAmt = 0.0;
    this.curPlayBow = this.tgtPlayBow = 0.0;
    this.curSniffAmt = 0.0;
    this.walkScaleFactor = 1.0;
    this.perchHopOffsetX = 0.0;
    this.perchHopLiftY = 0.0;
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
      this.x = this.mode === "desk3d" ? compStartX : this._clampFloorX(compStartX);
      this.floorDepthT = 0.56;
      this.targetDepthT = 0.56;
      this._syncFloorDepthMetrics();
      if (this.mode === "desk3d") {
        this.z = this.bounds.restZ ?? this.bounds.z ?? 0.0;
      }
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

    // Strictly honor cfg.immediateRest when newly summoned from "none"/gone so walk-in/fly-in runs cleanly!
    const wantImmediate = wasGone
      ? Boolean(cfg.immediateRest)
      : (cfg.immediateRest !== undefined ? Boolean(cfg.immediateRest) : speciesChanged);

    if (assetsChanged || !this.restTex || !this.walkTex) {
      return this._loadPlan(
        plan,
        breedDef,
        (wasGone || speciesChanged || cfg.immediateRest !== undefined)
          ? { immediateRest: wantImmediate, startX: cfg.startX }
          : null
      );
    }

    this._syncMetaMetrics(this._currentTexKey());
    if (wasGone) {
      if (wantImmediate) {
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
    this.flightPhase = "none";
    this.flightPhaseTimer = 0.0;
    this.flightDepthScale = 1.0;
    this.landingFlare = 0.0;
    this.turnSquashX = 0.0;
    this.turnBridge = 0.0;
    this.turnShade = 0.0;
    this.perchLookOverride = 0;
    this._birdTurn.active = false;
    this.poseCrossfadeBlend = 0.0;
    this.poseCrossfadeDir = 0;
    this.walkPauseTimer = 0.0;
    this.walkPauseKind = "none";
    this._walkPath.active = false;
    this._flightCurve.active = false;
    this._hopState.active = false;
    this.dismissArc = null;
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.curSquashY = this.tgtSquashY = 0.0;
    this.curRiseAmt = this.tgtRiseAmt = 0.0;
    this.curPlayBow = this.tgtPlayBow = 0.0;
    this.curSniffAmt = 0.0;
    this.perchHopOffsetX = 0.0;
    this.perchHopLiftY = 0.0;
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;
    this.blinkPhase = -1;
    this.blinkAmt = 0.0;

    if (this.species === "parrot") {
      // Smooth Cubic Bezier swooping entry arc into landing flare & touchdown (inside walls in desk3d)
      const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
      this.walkDir = this.perchAnchor.x >= 0 ? 1 : -1;
      const sx = this.mode === "desk3d"
        ? Math.max(-3.4, Math.min(3.4, this.perchAnchor.x - this.walkDir * 2.6))
        : (this.perchAnchor.x - this.walkDir * Math.max(3.2, roomHalfW * 0.52));
      const sy = this.mode === "desk3d"
        ? Math.min(2.35, Math.max(1.85, this.perchAnchor.barY + 1.15))
        : Math.min(roomHalfH - 0.65, this.perchAnchor.barY + 1.55);
      const sz = this.mode === "desk3d"
        ? Math.max(-1.4, Math.min(0.45, this.perchAnchor.z + 0.50))
        : 0.18;
      this.x = sx;
      this.y = sy;
      this.z = sz;
      this.targetX = this.perchAnchor.x;
      this.targetY = this.perchAnchor.barY;
      this.flightPitch = 0.0;
      this.state = "entering";
      this.flightPhase = "climb";
      this.flightPhaseTimer = 0.0;
      this.animState = "enter";
      this.stateTimer = 0;
      this.group.visible = true;
      this._syncMetaMetrics(this._currentTexKey());
      this._buildParrotCubicFlight(sx, sy, sz, this.perchAnchor.x, this.perchAnchor.barY, this.perchAnchor.z, {
        isEntering: true,
        targetIdx: this.activePerchIdx,
      });
      this._applyPoseTexture();
      this._syncPosition();
      this._playPetSfx("flutter");
      return;
    }

    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    if (this.mode === "desk3d") {
      const restX = typeof this.bounds.restX === "number" ? this.bounds.restX : mid;
      const restZ = this.bounds.restZ ?? this.bounds.z ?? 0.0;
      if (this.surfaceCtx && this.surfaceCtx.surface === "on_bed" && this.surfaceCtx.bounds) {
        // Approach cleanly from outer right duvet edge clear of lamps/book
        const edgeX = Math.min(this.surfaceCtx.bounds.maxX - 0.25, restX + 0.68);
        this.x = edgeX;
        this.z = restZ;
        this.y = this.bounds.baseY;
        this.walkDir = restX >= this.x ? 1 : -1;
        this.group.visible = true;
        this._launchWalkPath(restX, restZ, { isEntering: true, isTrot: false, allowPause: false, straight: true });
        this._syncPosition();
        return;
      }
      // On narrow desk/ottoman/side_table, settle softly in place without clipping desk or lamps
      this._placeAtRest(restX);
      this.curSquashY = -0.06;
      return;
    }

    this.walkDir = 1;
    const { roomHalfW } = this._getExitFrustumBounds();
    this.x = -(roomHalfW + this.size * 1.05);
    const rawTgt = typeof this.bounds.restX === "number"
      ? this.bounds.restX
      : (mid + (Math.random() - 0.5) * (this.bounds.maxX - this.bounds.minX) * 0.4);
    const tgtX = this._clampFloorX(rawTgt);
    this.floorDepthT = 0.64;
    this.targetDepthT = 0.56;
    this._syncFloorDepthMetrics();
    this.targetY = this.bounds.baseY;
    this.group.visible = true;
    this._launchWalkPath(tgtX, 0.56, {
      isEntering: true,
      isTrot: this.species === "dog",
      allowPause: false,
      allowOffscreen: false,
    });
    this._syncPosition();
  }

  dismiss() {
    this._unlockAudioSafe();
    this.enabled = false;
    this.forcedBehavior = null;
    this.transitionStage = "none";
    this.flightPhase = "none";
    this.flightPhaseTimer = 0.0;
    this.landingFlare = 0.0;
    this.turnSquashX = 0.0;
    this.turnBridge = 0.0;
    this.turnShade = 0.0;
    this.perchLookOverride = 0;
    this._birdTurn.active = false;
    this.poseCrossfadeBlend = 0.0;
    this.poseCrossfadeDir = 0;
    this.walkPauseTimer = 0.0;
    this.walkPauseKind = "none";
    this._walkPath.active = false;
    this._hopState.active = false;
    this.perchHopLiftY = 0.0;
    this.flightArc = null;
    this._flightCurve.active = false;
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
    this.blinkPhase = -1;
    this.blinkAmt = 0.0;
    this.curOpacity = 1.0;
    this.uniforms.uOpacity.value = 1.0;
    this.flightPitch = 0.0;
    this.flightCycleTime = 0.0;
    this.glideFactor = 0.0;
    this.dismissAccelTimer = 0.0;

    // Warm natural farewell vocalization immediately on dismiss
    this._playPetVoice("farewell");

    const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
    const effSize = this._getEffectiveSize();

    if (this.species === "parrot") {
      if (this.mode === "desk3d") {
        this.walkDir = this.x >= 0 ? -1 : 1;
        this.dismissStartX = this.x;
        this.dismissStartY = this.y;
        this.dismissStartZ = this.z;
        this.targetX = Math.max(-3.1, Math.min(3.1, this.x + this.walkDir * 1.15));
        this.targetY = Math.max(4.6, this.y + 3.1);
        const exitZ = Math.max(-1.2, Math.min(1.1, this.z + 0.75));
        const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
        const dur = Math.max(1.55, Math.min(2.35, dist / 4.4));
        this._buildParrotCubicFlight(this.x, this.y, this.dismissStartZ, this.targetX, this.targetY, exitZ, {
          isDismiss: true,
          dur,
        });
      } else {
        this.walkDir = -1;
        this.dismissStartX = this.x;
        this.dismissStartY = this.y;
        this.dismissStartZ = 0.20;
        this.targetX = this.walkDir * (roomHalfW + effSize * 1.75);
        this.targetY = roomHalfH + effSize * 1.45;
        const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
        const dur = Math.max(1.65, Math.min(2.55, dist / 5.2));
        this._buildParrotCubicFlight(this.x, this.y, this.dismissStartZ, this.targetX, this.targetY, this.dismissStartZ, {
          isDismiss: true,
          dur,
        });
      }
      this.dismissArc = this._flightCurve;
      this.state = "leaving";
      this.dismissStage = "prepare";
      this.dismissPrepareDur = 0.26;
      this.dismissTimer = 0;
      this.dismissPrepareSwapped = false;
      this.animState = "dismiss_prepare";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      return;
    }

    if (this.mode === "desk3d") {
      this.walkDir = this.x >= 0 ? 1 : -1;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.95);
    } else {
      // Exit cleanly LEFT across open foreground floor (away from right hearth & never clipping books)
      this.walkDir = -1;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.95);
      this.targetDepthT = 0.78;
    }
    this.targetY = this.bounds.baseY;
    this.dismissStartX = this.x;
    this.dismissStartY = this.y;
    this.dismissStartZ = this.z;
    const alreadyWalking = (this.state === "walking" || this.state === "entering");
    this.state = "leaving";
    if (alreadyWalking) {
      this.dismissStage = "exit";
      this.dismissPrepareSwapped = true;
      this.dismissTimer = 0;
      this.dismissAccelTimer = 0.0;
      this.animState = "dismiss_walk";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._playPetSfx("paw");
    } else {
      // 0.36s dismiss_prepare with smooth 0.18s _rest -> _walk crossfade
      this.dismissStage = "prepare";
      this.dismissPrepareDur = 0.36;
      this.dismissTimer = 0;
      this.dismissPrepareSwapped = false;
      this.poseCrossfadeBlend = 0.0;
      this.poseCrossfadeDir = 1;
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

    // Pose crossfade (_rest <-> _walk) and volumetric 3/4 turn bridge (poseCrossfadeDir === 2)
    const isPoseCrossfade = this.species !== "parrot" && this.poseCrossfadeDir !== 0 && this.poseCrossfadeBlend > 0.004;
    let altTex = null;
    let effAltBlend = 0.0;
    let altMirrorMatch = 1.0;
    if (isPoseCrossfade) {
      if (this.poseCrossfadeDir === 2) {
        altTex = this.restTex;
        const curFlip = this.walkDir >= 0 ? 1.0 : -1.0;
        altMirrorMatch = (this.turnBridgeVisFlip * curFlip) < 0.0 ? -1.0 : 1.0;
      } else {
        altTex = this.poseCrossfadeDir > 0 ? this.walkTex : this.restTex;
      }
      effAltBlend = this.poseCrossfadeBlend;
    } else if (!isMoving) {
      altTex = this.altMode === "tongue" ? this.tongueTex : (this.altMode === "groom" ? this.groomTex : null);
      effAltBlend = altTex ? this.altBlend : 0.0;
    }

    let altAspect = restAspect;
    if (altTex && altTex.image && altTex.image.width && altTex.image.height) {
      altAspect = Math.max(0.28, Math.min(2.10, altTex.image.width / altTex.image.height));
      if (isPoseCrossfade && this.poseCrossfadeDir === 2) {
        altAspect = Math.min(altAspect * 1.15, Math.max(altAspect, restAspect * 0.84));
      }
      this.uniforms.uAltMap.value = altTex;
      this.shadowUniforms.uAltMap.value = altTex;
    } else if (!this.uniforms.uAltMap.value && tx) {
      this.uniforms.uAltMap.value = tx;
      this.shadowUniforms.uAltMap.value = tx;
    }
    const showAlt = Boolean(altTex) && effAltBlend > 0.004;
    const quadAspect = showAlt ? Math.max(restAspect, altAspect) : restAspect;
    const depthMul = (this.species === "parrot" && isMoving) ? (this.flightDepthScale || 1.0) : 1.0;
    let bridgeScaleMul = 1.0;
    if (isPoseCrossfade && this.poseCrossfadeDir === 2 && this.resolvedKeys.rest) {
      const walkHC = Math.max(0.5, this._computeHeadroomComp(activeKey));
      const restHC = Math.max(0.5, this._computeHeadroomComp(this.resolvedKeys.rest));
      const targetMul = Math.max(0.76, Math.min(1.16, restHC / walkHC));
      bridgeScaleMul = 1.0 + (targetMul - 1.0) * effAltBlend;
    }
    this.mesh.scale.set(quadAspect * sizeScale * depthMul * bridgeScaleMul, sizeScale * depthMul * bridgeScaleMul, 1.0);
    const aspectScale = quadAspect;
    this.uniforms.uRestAspect.value = restAspect;
    this.uniforms.uAltAspect.value = altAspect;
    this.uniforms.uQuadAspect.value = quadAspect;
    this.uniforms.uAspect.value = restAspect;
    this.uniforms.uBaseSize.value = this._baseSize;
    this.uniforms.uBlinkMap.value = this.blinkTex || tx;
    this.uniforms.uHasBlinkMap.value = (!isMoving && !isPoseCrossfade && this.blinkTex) ? 1.0 : 0.0;
    this.uniforms.uAltBlend.value = effAltBlend;
    this.uniforms.uAltMirrorMatch.value = altMirrorMatch;
    this.shadowUniforms.uAltBlend.value = effAltBlend;
    this.shadowUniforms.uAltMirrorMatch.value = altMirrorMatch;

    // Sync silhouette shadow uniforms
    this.shadowUniforms.uRestAspect.value = restAspect;
    this.shadowUniforms.uAltAspect.value = altAspect;
    this.shadowUniforms.uQuadAspect.value = quadAspect;
    this.shadowUniforms.uBottomGap.value = bottomGap;

    // Keep real 3D PCFSoftShadowMap depth material synced in desk3d
    if (this.depthMat) {
      const depthTx = (showAlt && effAltBlend > 0.5 && altTex) ? altTex : tx;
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
        // Zero takeoff/landing Y teleport: interpolate smoothly from perch claws -> clawsFlyV -> perch claws!
        const fc = this._flightCurve;
        const u = fc && fc.active ? Math.max(0.0, Math.min(1.0, fc.u)) : 0.5;
        let matchEnv = 0.0;
        if (fc && fc.active) {
          if (u < 0.25 && !fc.isEntering) {
            const t0 = u / 0.25;
            matchEnv = 1.0 - (t0 * t0 * (3.0 - 2.0 * t0));
          } else if (u > 0.72 && !fc.isDismiss) {
            const t1 = (u - 0.72) / 0.28;
            matchEnv = t1 * t1 * (3.0 - 2.0 * t1);
          }
        }
        const flyAnchorY = -(this.hasDedicatedFlyTex ? this.clawsFlyV : this.clawsPerchV) * effSize;
        const yMatch = fc && fc.active ? (fc.yMatchOffset * matchEnv) : 0.0;
        this.mesh.position.x = 0.0;
        this.mesh.position.y = flyAnchorY + yMatch;
        const baseBank = this.hasDedicatedFlyTex ? -0.05 * this.walkDir : -0.12 * this.walkDir;
        this.mesh.rotation.set(0, 0, baseBank + (this.flightPitch || 0.0));
        this.floorReflMesh.visible = false;

        // Soft altitude-faded ground shadow beneath flying parrots during takeoff/landing!
        const groundY = (this.mode === "desk3d")
          ? ((this.surfaceCtx && this.surfaceCtx.surface === "on_bed") ? 0.0 : Math.max(0.0, (this.surfaceCtx && Number.isFinite(this.surfaceCtx.seatY)) ? this.surfaceCtx.seatY : 0.0))
          : (Number.isFinite(this.bounds.baseY) ? this.bounds.baseY : -3.8);
        const altitude = Math.max(0.0, this.y - groundY);
        const airOpacity = Math.exp(-altitude * 0.9) * 0.42 * this.curOpacity;
        if (tx && airOpacity > 0.015) {
          this.contactShadowMesh.visible = true;
          this.shadowUniforms.uOpacity.value = airOpacity;
          if (this.mode === "desk3d") {
            this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
            this.contactShadowMesh.position.set(0.0, groundY - this.y + 0.006, 0.0);
            const sc = (0.58 + altitude * 0.16) * sizeScale;
            this.contactShadowMesh.scale.set(sc, sc * 0.72, 1.0);
          } else {
            this.contactShadowMesh.rotation.set(0, 0, 0);
            this.contactShadowMesh.position.set(0.0, groundY - this.y + 0.02, -0.004);
            this.contactShadowMesh.scale.set((0.46 + altitude * 0.14) * sizeScale, (0.12 + altitude * 0.03) * sizeScale, 1.0);
          }
        } else {
          this.contactShadowMesh.visible = false;
        }
        if (!this._birdTurn.active) {
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        }
      } else {
        this.mesh.position.x = this.perchHopOffsetX;
        this.mesh.position.y = -this.clawsPerchV * effSize + this.perchHopLiftY;
        this.mesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.visible = Boolean(tx);
        this.floorReflMesh.visible = false;
        this.contactShadowMesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.position.set(this.perchHopOffsetX, -0.005 * sizeScale, -0.003);
        const hopShadowFade = 1.0 - Math.min(0.65, this.perchHopLiftY * 8.0);
        this.contactShadowMesh.scale.set(0.24 * sizeScale, 0.032 * sizeScale, 1.0);
        this.shadowUniforms.uOpacity.value = this.baseShadowOpacity * 0.42 * this.curOpacity * hopShadowFade;
        if (!this._birdTurn.active) {
          this._setFlipX(this._computeInwardPerchFlipX());
        }
      }
      this._layoutSpeechBubble();
      return;
    }

    // Quadrupeds: anchor bottom paws flush with surface (+ optional plush cushion sinkY in desk3d)
    const activeSinkY = (this.mode === "desk3d" && !isMoving && this.surfaceCtx)
      ? (Number(this.surfaceCtx.sinkY) || 0.0)
      : 0.0;
    const walkShadowPulse = isMoving ? (1.0 + 0.06 * Math.abs(Math.sin(this.walkPhase))) : 1.0;
    const turnShadowScale = 1.0 - 0.10 * Math.max(0.0, Math.min(1.0, this.turnSquashX));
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
      this.contactShadowMesh.scale.set(
        aspectScale * sizeScale * 1.48 * walkShadowPulse * turnShadowScale,
        sizeScale * (isMoving ? 0.98 : 1.24),
        1.0
      );
      this.floorReflMesh.visible = false;
      this._applySurfaceBoundsClamp();
    } else {
      // Two-layer silhouette-projected paw contact AO + directional cast shadow on floorboards
      this.mesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.rotation.set(0, 0, 0);
      // pawLineV = 0.32 on shadow quad (height = 0.54 * effSize) -> center at y = +0.0972 * effSize puts pawLineV at y = 0.000!
      const shadowH = 0.54 * sizeScale;
      this.contactShadowMesh.position.set(0.0, 0.0972 * effSize, -0.004);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.46 * walkShadowPulse * turnShadowScale, shadowH, 1.0);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && Boolean(tx) && !isMoving && !isPoseCrossfade;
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
      if (this.happyLevel > 0.80 && Math.random() < 0.35) {
        this._spawnParticle(this.species === "parrot" ? "note" : "sparkle");
      }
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
    const isNote = kind === "note";
    const isSparkle = kind === "sparkle";
    const tex = isHeart ? this.heartTex : (isNote ? this.noteTex : (isSparkle ? this.sparkleTex : this.zzzTex));
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: this.mode !== "floor2d",
      depthWrite: false,
      opacity: 0.95,
    });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = (this._renderOrderBase || 32) + 1;
    const sc = (isHeart ? (0.16 + Math.random() * 0.09)
      : (isNote ? (0.17 + Math.random() * 0.06)
      : (isSparkle ? (0.15 + Math.random() * 0.07) : (0.14 + Math.random() * 0.06)))) * (this.size / this._baseSize);
    sp.scale.set(sc, sc, 1);
    const baseHeadY = this.mesh.position.y + this.size * (this.species === "parrot" ? 0.80 : 0.72);
    sp.position.set(
      (Math.random() - 0.5) * this.size * (isSparkle ? 0.58 : 0.42) + (isHeart ? -0.10 : (isNote ? 0.10 : 0.14)),
      baseHeadY,
      0.06
    );
    this.particleGroup.add(sp);
    this.particles.push({
      sprite: sp,
      vx: (Math.random() - 0.5) * (isSparkle ? 0.28 : 0.18) + (isHeart ? 0.03 : (isNote ? 0.08 : 0.14)),
      vy: isHeart ? (0.48 + Math.random() * 0.22) : (isNote ? (0.38 + Math.random() * 0.18) : (isSparkle ? (0.32 + Math.random() * 0.20) : (0.28 + Math.random() * 0.10))),
      age: 0,
      life: isHeart ? 1.4 : (isNote ? 1.8 : (isSparkle ? 1.05 : 2.3)),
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
    const effAlt = (this.species !== "parrot" && this.poseCrossfadeDir !== 0 && this.poseCrossfadeBlend > 0.004)
      ? this.poseCrossfadeBlend
      : this.altBlend;
    this.uniforms.uAltBlend.value = effAlt;
    this.shadowUniforms.uAltBlend.value = effAlt;
    this.uniforms.uGaitBlend.value = this.gaitBlend;
    this.uniforms.uTurnSquashX.value = this.turnSquashX;
    this.uniforms.uTurnBridge.value = this.turnBridge;
    this.uniforms.uTurnShade.value = this.turnShade;
    this.uniforms.uLandingFlare.value = this.landingFlare;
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
    this.uniforms.uWingSpreadAmt.value = this.curWingSpread;
    this.uniforms.uYawnAmt.value = this.curYawnAmt;
    this.uniforms.uShakeAmt.value = this.curShakeAmt;
    this.uniforms.uShakePhase.value = this.shakePhase;
    this.uniforms.uPounceAmt.value = this.curPounceAmt;
    this.uniforms.uCurlAmt.value = this.curCurlAmt;
    this.uniforms.uOpacity.value = this.curOpacity;
    this.uniforms.uPoseMode.value = this._computePoseMode();
  }

  _evalCubicBezier(fc, t) {
    const e = Math.max(0.0, Math.min(1.0, t));
    const inv = 1.0 - e;
    const inv2 = inv * inv;
    const e2 = e * e;
    const x = inv2 * inv * fc.p0x + 3.0 * inv2 * e * fc.p1x + 3.0 * inv * e2 * fc.p2x + e2 * e * fc.p3x;
    const y = inv2 * inv * fc.p0y + 3.0 * inv2 * e * fc.p1y + 3.0 * inv * e2 * fc.p2y + e2 * e * fc.p3y;
    const z = inv2 * inv * fc.p0z + 3.0 * inv2 * e * fc.p1z + 3.0 * inv * e2 * fc.p2z + e2 * e * fc.p3z;
    const vx = 3.0 * inv2 * (fc.p1x - fc.p0x) + 6.0 * inv * e * (fc.p2x - fc.p1x) + 3.0 * e2 * (fc.p3x - fc.p2x);
    const vy = 3.0 * inv2 * (fc.p1y - fc.p0y) + 6.0 * inv * e * (fc.p2y - fc.p1y) + 3.0 * e2 * (fc.p3y - fc.p2y);
    return { x, y, z, vx, vy };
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
            if (r < 0.14) { this.idleState = "head_bob"; this.animState = "parrot_hop"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else if (r < 0.28) { this.idleState = "feather_ruffle"; this.animState = "parrot_preen"; this.idleTimer = 2.6 + Math.random() * 1.8; }
            else if (r < 0.42) { this.idleState = "perch_hop"; this.animState = "parrot_hop"; this.idleTimer = 2.2 + Math.random() * 1.6; }
            else if (r < 0.54) { this.idleState = "wing_stretch"; this.animState = "wing_stretch"; this.idleTimer = 2.8 + Math.random() * 1.4; this._playPetSfx("flutter"); }
            else if (r < 0.66) { this.idleState = "sing_dance"; this.animState = "sing_dance"; this.idleTimer = 3.8 + Math.random() * 1.8; this.actionParticleTimer = 0.2; }
            else if (r < 0.76) { this.idleState = "feather_shake"; this.animState = "feather_shake"; this.idleTimer = 2.1 + Math.random() * 0.8; this._playPetSfx("flutter"); }
            else if (r < 0.84) {
              const curF = this.uniforms.uFlipX.value < 0 ? -1.0 : 1.0;
              this._startBirdTurn(-curF, "perch");
              this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 2.6 + Math.random() * 1.8;
            }
            else if (r < 0.93) {
              this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.2 + Math.random() * 2.4;
              if (audio && this.voiceCooldown <= 0 && !this.isSpeaking) {
                this.voiceCooldown = 5.0;
                audio.playPetSound("parrot", Math.random() < 0.5 ? "chirp" : "whistle", this.breedId);
              }
            }
            else { this.idleState = "drowsy"; this.animState = "sleep_deep"; this.idleTimer = 4.0 + Math.random() * 3.0; }
          } else if (this.species === "dog") {
            if (this.tongueTex && r < 0.16) { this.idleState = "tongue_pant"; this.animState = "pant"; this.idleTimer = 4.0 + Math.random() * 2.4; }
            else if (r < 0.28) { this.idleState = "play_bow"; this.animState = "play_bow"; this.idleTimer = 2.8 + Math.random() * 1.6; }
            else if (r < 0.39) { this.idleState = "sniff"; this.animState = "sniff"; this.idleTimer = 3.0 + Math.random() * 1.8; }
            else if (r < 0.50) { this.idleState = "yawn_stretch"; this.animState = "yawn_stretch"; this.idleTimer = 3.2 + Math.random() * 1.5; }
            else if (r < 0.60) { this.idleState = "fur_shake"; this.animState = "fur_shake"; this.idleTimer = 2.2 + Math.random() * 0.8; this._playPetSfx("paw"); }
            else if (r < 0.70) { this.idleState = "excited_hop"; this.animState = "excited_hop"; this.idleTimer = 2.6 + Math.random() * 1.2; }
            else if (r < 0.82) { this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else if (r < 0.91) { this.idleState = "tail_play"; this.animState = "idle"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else { this.idleState = "drowsy"; this.animState = "sleep_deep"; this.idleTimer = 4.5 + Math.random() * 3.0; }
          } else {
            if (this.groomTex && r < 0.18) { this.idleState = "grooming"; this.animState = "groom"; this.idleTimer = 4.6 + Math.random() * 2.4; }
            else if (r < 0.30) { this.idleState = "yawn_stretch"; this.animState = "yawn_stretch"; this.idleTimer = 3.4 + Math.random() * 1.5; }
            else if (r < 0.42) { this.idleState = "pounce_play"; this.animState = "pounce_play"; this.idleTimer = 3.0 + Math.random() * 1.4; }
            else if (r < 0.52) { this.idleState = "fur_shake"; this.animState = "fur_shake"; this.idleTimer = 2.1 + Math.random() * 0.8; this._playPetSfx("paw"); }
            else if (r < 0.63) { this.idleState = "sniff"; this.animState = "sniff"; this.idleTimer = 3.0 + Math.random() * 1.8; }
            else if (r < 0.74) { this.idleState = "kneading"; this.animState = "groom"; this.idleTimer = 3.2 + Math.random() * 2.0; }
            else if (r < 0.84) { this.idleState = "alert_look"; this.animState = "alert"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else if (r < 0.92) { this.idleState = "tail_play"; this.animState = "idle"; this.idleTimer = 3.2 + Math.random() * 2.2; }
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
    this.tgtWingSpread = 0.0;
    this.tgtYawnAmt = 0.0;
    this.tgtShakeAmt = 0.0;
    this.tgtPounceAmt = 0.0;
    this.tgtCurlAmt = 0.0;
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
    } else if (this.species === "parrot" && this.flightPhase === "takeoff") {
      const p = Math.min(1.0, this.flightPhaseTimer / Math.max(0.05, this.takeoffDur));
      this.tgtSquashY = -0.14 * Math.sin(p * Math.PI);
      this.tgtBodyLeanX = 0.22 * this.walkDir;
      tgtBounce = -0.02 * Math.sin(p * Math.PI);
      this.tgtHeadLift = 0.020 * (1.0 - p);
      this.tgtHeadLookX = 0.020 * this.walkDir;
      this.tgtTailAmp = 0.045;
    } else if (this.species === "parrot" && this.flightPhase === "touchdown") {
      const p = Math.min(1.0, this.flightPhaseTimer / Math.max(0.05, this.touchdownDur));
      this.tgtSquashY = -0.10 * (1.0 - p);
      this.tgtHeadLift = 0.014 * (1.0 - p);
      this.tgtTailAmp = 0.038 * (1.0 - p * 0.5);
    } else if (this.transitionStage === "turning") {
      this.tgtHeadLookX = 0.022 * this.turnTargetDir;
      this.tgtBodyLeanX = 0.14 * this.turnTargetDir;
      this.tgtTailAmp = isDog ? 0.052 : 0.036;
    } else if (this.transitionStage === "stand_up") {
      const p = Math.min(1.0, this.transitionTimer / 0.42);
      const springOut = 1.0 - Math.pow(1.0 - p, 3);
      this.tgtSquashY = p < 0.30 ? -0.06 : 0.05 * springOut;
      this.tgtRiseAmt = 1.0 - Math.abs(p - 0.5) * 2.0;
      this.tgtHeadLift = 0.024;
      this.tgtHeadLookX = 0.020 * this.walkDir;
      this.tgtBodyLeanX = 0.20 * this.walkDir;
      this.tgtTailAmp = isDog ? 0.065 : 0.045;
    } else if (this.transitionStage === "sit_down") {
      const p = Math.min(1.0, this.transitionTimer / 0.42);
      this.tgtSquashY = -0.06 * Math.sin(p * Math.PI);
      this.tgtHeadLift = 0.008 * (1.0 - p);
      this.tgtTailAmp = isDog ? 0.048 : 0.035;
    } else if (this.walkPauseTimer > 0 && this.walkPauseKind !== "none") {
      if (this.walkPauseKind === "sniff") {
        tgtSniff = 0.85;
        this.tgtHeadLift = -0.014;
        this.tgtHeadTilt = Math.sin(this.sniffPhase * 0.4) * 0.05;
        this.tgtHeadLookX = 0.014 * this.walkDir;
      } else {
        this.tgtHeadLookX = 0.025 * this.walkDir;
        this.tgtHeadTilt = 0.08 * this.walkDir;
        this.tgtHeadLift = 0.018;
      }
      this.tgtTailAmp = isDog ? 0.050 : 0.030;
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
    } else if (this.idleState === "yawn_stretch") {
      this.tgtYawnAmt = 0.95;
      this.tgtStretch = 0.68;
      this.tgtHeadLift = isDog ? 0.018 : 0.026;
      this.tgtHeadTilt = -0.09;
      this.tgtTailAmp = isDog ? 0.044 : 0.036;
      if (this.state !== "sleeping") this.blinkAmt = Math.max(this.blinkAmt, 0.58);
    } else if (this.idleState === "pounce_play") {
      this.tgtPounceAmt = 0.92;
      this.tgtHeadLift = -0.010;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.8) * 0.09;
      this.tgtTailAmp = 0.095;
      tgtBounce = Math.max(0, Math.sin(this.happyPhase * 2.6)) * 0.036;
      this.actionParticleTimer -= stepDt;
      if (this.actionParticleTimer <= 0) {
        this.actionParticleTimer = 1.1;
        this._spawnParticle("sparkle");
      }
    } else if (this.idleState === "fur_shake" || this.idleState === "feather_shake") {
      this.tgtShakeAmt = 1.0;
      this.tgtWingSpread = isParrot ? 0.45 : 0.0;
      tgtRuffle = isParrot ? 0.85 : 0.0;
      this.tgtHeadTilt = Math.sin(this.shakePhase * 1.2) * 0.11;
      this.earFlickL = Math.sin(this.shakePhase * 1.4) * 0.9;
      this.earFlickR = -Math.sin(this.shakePhase * 1.4) * 0.9;
      this.tgtTailAmp = isDog ? 0.088 : 0.056;
    } else if (this.idleState === "voice_bark") {
      this.tgtHeadLift = 0.034;
      this.tgtHeadTilt = -0.06;
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 2.8)) * 0.030;
      this.tgtTailAmp = 0.118;
    } else if (this.idleState === "wing_stretch") {
      this.tgtWingSpread = 1.0;
      this.tgtHeadLift = 0.022;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 0.8) * 0.08;
      this.tgtTailAmp = 0.058;
      tgtRuffle = 0.45;
    } else if (this.idleState === "sing_dance") {
      this.tgtHeadLift = Math.sin(this.happyPhase * 3.0) * 0.028;
      this.tgtHeadTilt = Math.sin(this.happyPhase * 1.5) * 0.16;
      this.tgtBodyLeanX = Math.sin(this.happyPhase * 1.5) * 0.34;
      tgtBounce = Math.abs(Math.sin(this.happyPhase * 3.0)) * 0.034;
      this.tgtWingSpread = 0.25 + 0.18 * Math.abs(Math.sin(this.happyPhase * 1.5));
      this.tgtTailAmp = 0.060;
      this.talkAmt = Math.max(this.talkAmt, 0.72);
      this.talkPhase += stepDt * 4.6;
      this.actionParticleTimer -= stepDt;
      if (this.actionParticleTimer <= 0) {
        this.actionParticleTimer = 0.72;
        this._spawnParticle("note");
      }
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
      if (isParrot && !this._isWalkPoseActive()) {
        const hs = this._hopState;
        const hopHalf = Math.max(0.025, Math.min(0.14, this.activePerchHopHalfW || 0.095));
        if (!hs.active) {
          const hopDelta = (Math.random() < 0.5 ? 1 : -1) * hopHalf * (0.45 + Math.random() * 0.45);
          hs.active = true;
          hs.hopsLeft = 2 + (Math.random() < 0.5 ? 1 : 0);
          hs.phase = "crouch";
          hs.timer = 0.0;
          hs.startX = this.perchHopOffsetX;
          hs.targetX = Math.max(-hopHalf, Math.min(hopHalf, this.perchHopOffsetX + hopDelta));
          hs.liftY = 0.0;
        }
        hs.timer += stepDt;
        if (hs.phase === "crouch") {
          this.tgtSquashY = -0.08;
          hs.liftY = 0.0;
          if (hs.timer >= 0.14) {
            hs.phase = "airborne";
            hs.timer = 0.0;
          }
        } else if (hs.phase === "airborne") {
          const p = Math.min(1.0, hs.timer / 0.20);
          nextHopOffsetX = hs.startX + (hs.targetX - hs.startX) * p;
          hs.liftY = Math.sin(p * Math.PI) * 0.085;
          this.tgtSquashY = 0.04;
          if (hs.timer >= 0.20) {
            hs.phase = "settle";
            hs.timer = 0.0;
            hs.liftY = 0.0;
            this._playPetSfx("paw");
          }
        } else {
          const p = Math.min(1.0, hs.timer / 0.14);
          nextHopOffsetX = hs.targetX;
          hs.liftY = 0.0;
          this.tgtSquashY = -0.05 * (1.0 - p);
          if (hs.timer >= 0.14) {
            hs.hopsLeft -= 1;
            if (hs.hopsLeft > 0) {
              const hopDelta = (Math.random() < 0.5 ? 1 : -1) * hopHalf * (0.45 + Math.random() * 0.45);
              hs.phase = "crouch";
              hs.timer = 0.0;
              hs.startX = nextHopOffsetX;
              hs.targetX = Math.max(-hopHalf, Math.min(hopHalf, nextHopOffsetX + hopDelta));
            } else {
              hs.active = false;
              this.idleState = "relaxed";
              this.idleTimer = 2.0 + Math.random() * 1.8;
            }
          }
        }
        this.tgtBodyLeanX = (hs.targetX - hs.startX) * 3.2;
        this.tgtHeadLift = 0.018;
        this.tgtHeadTilt = (hs.targetX >= hs.startX ? 1 : -1) * 0.08;
        this.tgtHeadLookX = 0.0;
        this.tgtTailAmp = 0.040;
      } else {
        this._hopState.active = false;
        this._hopState.liftY = 0.0;
      }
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
      this.tgtCurlAmt = 0.92;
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
    this.curYawnAmt += (this.tgtYawnAmt - this.curYawnAmt) * (1.0 - Math.exp(-stepDt * 5.0));
    this.curShakeAmt += (this.tgtShakeAmt - this.curShakeAmt) * (1.0 - Math.exp(-stepDt * 10.0));
    this.shakePhase += stepDt * (this.tgtShakeAmt > 0.1 ? 24.0 : 4.0);
    this.curPounceAmt += (this.tgtPounceAmt - this.curPounceAmt) * (1.0 - Math.exp(-stepDt * 8.0));
    this.curCurlAmt += (this.tgtCurlAmt - this.curCurlAmt) * (1.0 - Math.exp(-stepDt * 3.8));
    // Smooth avian perch hop-pivot & aerial wing-bank turn (width ALWAYS >= 0.90!)
    if (isParrot && this._birdTurn && this._birdTurn.active) {
      this._birdTurn.timer += stepDt;
      const bp = Math.min(1.0, this._birdTurn.timer / Math.max(0.05, this._birdTurn.dur));
      this.turnSquashX = Math.sin(bp * Math.PI) * 0.72;
      this.turnShade = Math.sin(bp * Math.PI * 2.0) * this._birdTurn.targetFlip * 0.40;
      this.tgtWingSpread = Math.max(this.tgtWingSpread, Math.sin(bp * Math.PI) * 0.88);
      if (this._birdTurn.mode === "perch" && !this._isWalkPoseActive()) {
        this.perchHopLiftY = Math.max(this.perchHopLiftY, Math.sin(bp * Math.PI) * 0.055);
      }
      if (bp >= 0.5 && !this._birdTurn.flipped) {
        this._birdTurn.flipped = true;
        if (this._birdTurn.mode === "flight") {
          this.walkDir = this._birdTurn.targetFlip >= 0 ? 1 : -1;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        } else {
          this._setFlipX(this._birdTurn.targetFlip);
        }
      }
      if (bp >= 1.0) {
        this._birdTurn.active = false;
        this.turnSquashX = 0.0;
        this.turnShade = 0.0;
        if (this._birdTurn.mode === "perch") {
          this.perchHopLiftY = 0.0;
          this._playPetSfx("paw");
        }
      }
      this._applyPoseTexture();
    }
    this.curWingSpread += (this.tgtWingSpread - this.curWingSpread) * (1.0 - Math.exp(-stepDt * 7.5));
    this.curSquashY += (this.tgtSquashY - this.curSquashY) * (1.0 - Math.exp(-stepDt * 11.0));
    this.curRiseAmt += (this.tgtRiseAmt - this.curRiseAmt) * (1.0 - Math.exp(-stepDt * 10.0));
    this.curBounceY += (tgtBounce - this.curBounceY) * (1.0 - Math.exp(-stepDt * 12.0));
    this.curRuffleAmt += (tgtRuffle - this.curRuffleAmt) * (1.0 - Math.exp(-stepDt * 6.5));
    this.curBodyLeanX += (this.tgtBodyLeanX - this.curBodyLeanX) * (1.0 - Math.exp(-stepDt * 5.0));
    this.rufflePhase += stepDt * (tgtRuffle > 0.1 ? 10.5 : 3.0);

    if (isParrot && !this._isWalkPoseActive()) {
      const prevHopX = this.perchHopOffsetX;
      const prevHopY = this.perchHopLiftY;
      if (this.idleState === "perch_hop" && this._hopState.active) {
        if (this._hopState.phase === "airborne") {
          this.perchHopOffsetX = nextHopOffsetX;
        } else if (this._hopState.phase === "settle") {
          this.perchHopOffsetX = this._hopState.targetX;
        }
        this.perchHopLiftY = this._hopState.liftY;
      } else {
        this._hopState.active = false;
        this._hopState.liftY = 0.0;
        const hopEase = 1.0 - Math.exp(-stepDt * 10.0);
        this.perchHopOffsetX += (0.0 - this.perchHopOffsetX) * hopEase;
        this.perchHopLiftY += (0.0 - this.perchHopLiftY) * hopEase;
        if (Math.abs(this.perchHopOffsetX) < 0.0004) this.perchHopOffsetX = 0.0;
        if (Math.abs(this.perchHopLiftY) < 0.0004) this.perchHopLiftY = 0.0;
      }
      if (Math.abs(this.perchHopOffsetX - prevHopX) > 0.0005 || Math.abs(this.perchHopLiftY - prevHopY) > 0.0005) {
        this._applyPoseTexture();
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
    let tgtFlare = 0.0;

    if (this.species === "parrot") {
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") {
          this.animState = "dismiss_prepare";
          this.dismissTimer += stepDt;
          const hopP = Math.min(1.0, this.dismissTimer / Math.max(0.05, this.dismissPrepareDur));
          if (hopP >= 0.55 && !this.dismissPrepareSwapped) {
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
          const fc = this._flightCurve;
          if (fc && fc.active) {
            fc.u = Math.min(1.0, fc.u + stepDt / Math.max(0.2, fc.dur));
            const e = Math.min(1.0, Math.pow(fc.u, 1.15));
            const pt = this._evalCubicBezier(fc, e);
            const nz = this.mode === "floor2d" ? 0.20 : pt.z;
            if (Math.abs(pt.vx) > 0.02) this.walkDir = pt.vx >= 0 ? 1 : -1;
            const slope = Math.max(-0.26, Math.min(0.34, Math.atan2(pt.vy, Math.max(0.2, Math.abs(pt.vx))) * 0.42));
            this.flightPitch = slope * this.walkDir;
            tgtGlide = (fc.u > 0.44 && fc.u < 0.68) ? 0.65 : 0.0;
            tgtFlare = 0.0;
            this.flightDepthScale = 1.0 - 0.08 * fc.u;
            this.x = pt.x;
            this.y = pt.y;
            this.z = nz;
            this.curOpacity = 1.0;
            this._applyPoseTexture();
            this._syncPosition();
            const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
            const effSize = this._getEffectiveSize();
            const offScreen = this.mode === "desk3d"
              ? (this.y > 4.2 || fc.u >= 1.0)
              : (Math.abs(this.x) > (roomHalfW + effSize * 1.5) || this.y > (roomHalfH + effSize * 1.3));
            if (offScreen || fc.u >= 1.0) {
              fc.active = false;
              this.flightArc = null;
              this.dismissArc = null;
              this.state = "gone";
              this.animState = "idle";
              this.dismissStage = "none";
              this.flightPhase = "none";
              this.flightPitch = 0.0;
              this.flightDepthScale = 1.0;
              this.group.visible = false;
              this._clearParticles();
              if (this.onGone) this.onGone();
              return;
            }
          }
        }
      } else if (this.state === "flying" || this.state === "entering") {
        if (this.flightPhase === "takeoff") {
          this.flightPhaseTimer += stepDt;
          this.animState = "parrot_takeoff";
          if (this.flightPhaseTimer >= this.takeoffDur) {
            this.flightPhase = "climb";
            this.flightPhaseTimer = 0.0;
            this.animState = "parrot_fly";
            this._playPetSfx("flutter");
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
          }
        } else if (this.flightPhase === "touchdown") {
          this.flightPhaseTimer += stepDt;
          this.animState = "parrot_touchdown";
          tgtFlare = 0.0;
          this.flightPitch = 0.0;
          this.flightDepthScale = 1.0;
          if (this.flightPhaseTimer >= this.touchdownDur) {
            this.state = "perched";
            this.flightPhase = "none";
            this.flightPhaseTimer = 0.0;
            this.idleState = "head_bob";
            this.animState = "idle";
            this.idleTimer = 2.4;
            this.stateTimer = 7.5 + Math.random() * 7.5;
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
          }
        } else {
          moving = 1;
          flying = 1;
          this.animState = this.state === "entering" ? "enter" : "parrot_fly";
          const fc = this._flightCurve;
          if (fc && fc.active) {
            fc.u = Math.min(1.0, fc.u + stepDt / Math.max(0.2, fc.dur));
            const e = fc.u < 0.5 ? 2.0 * fc.u * fc.u : 1.0 - Math.pow(-2.0 * fc.u + 2.0, 2.0) / 2.0;
            if (fc.u < 0.30) {
              this.flightPhase = "climb";
              tgtGlide = 0.0;
              tgtFlare = 0.0;
            } else if (fc.u < 0.72) {
              this.flightPhase = "cruise";
              const glideEnd = 0.36 + Math.max(0.14, this.glideRatio || 0.26) * 1.1;
              tgtGlide = (fc.u > 0.36 && fc.u < glideEnd) ? 0.88 : 0.0;
              tgtFlare = 0.0;
            } else {
              this.flightPhase = "landing_flare";
              tgtGlide = 0.0;
              tgtFlare = Math.min(1.0, (fc.u - 0.72) / 0.24);
            }
            const pt = this._evalCubicBezier(fc, e);
            const endZ = this.mode === "floor2d" ? Math.max(-0.06, fc.p3z) : fc.p3z;
            if (Math.abs(pt.vx) > 0.08) {
              const nextFlightDir = pt.vx >= 0 ? 1 : -1;
              if (nextFlightDir !== this.walkDir && (!this._birdTurn || !this._birdTurn.active)) {
                this._startBirdTurn(nextFlightDir, "flight");
              }
            }
            const baseSlope = Math.max(-0.24, Math.min(0.28, Math.atan2(pt.vy, Math.max(0.2, Math.abs(pt.vx))) * 0.38)) * this.walkDir;
            const flarePitch = 0.24 * this.landingFlare * this.walkDir;
            this.flightPitch = baseSlope * (1.0 - this.landingFlare * 0.65) + flarePitch;
            this.flightDepthScale = 1.0 + 0.05 * Math.sin(Math.PI * fc.u);
            this.x = pt.x;
            this.y = pt.y;
            this.z = this.mode === "floor2d" ? 0.18 : pt.z;
            if (fc.u >= 1.0) {
              this.activePerchIdx = Math.max(0, Math.min(fc.targetIdx, Math.max(0, (this.perchPoints || []).length - 1)));
              const landedPt = this.perchPoints && this.perchPoints[this.activePerchIdx];
              if (landedPt) {
                this.activePerchId = landedPt.id || "";
                this.activePerchHopHalfW = landedPt.hopHalfW || 0.095;
              }
              this.perchAnchor = { x: fc.p3x, barY: fc.p3y, z: endZ };
              this.x = fc.p3x;
              this.y = fc.p3y;
              this.z = endZ;
              fc.active = false;
              this.flightArc = null;
              this.perchLookOverride = 0;
              this._birdTurn.active = false;
              this.turnSquashX = 0.0;
              this.turnShade = 0.0;
              this.flightPhase = "touchdown";
              this.flightPhaseTimer = 0.0;
              this.glideFactor = 0.0;
              this.flightPitch = 0.0;
              this.flightDepthScale = 1.0;
              this.animState = "parrot_touchdown";
              this._playPetSfx("paw");
              this._syncMetaMetrics(this._currentTexKey());
            }
            this._applyPoseTexture();
            this._syncPosition();
          }
        }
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
      this.gaitBlend += (this.targetGaitBlend - this.gaitBlend) * (1.0 - Math.exp(-stepDt * 6.0));
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") {
          this.animState = "dismiss_prepare";
          this.dismissTimer += stepDt;
          this.poseCrossfadeDir = 1;
          this.poseCrossfadeBlend = Math.min(1.0, this.dismissTimer / 0.18);
          this._applyPoseTexture();
          if (!this.dismissPrepareSwapped && this.dismissTimer >= 0.18) {
            this.dismissPrepareSwapped = true;
            this.poseCrossfadeDir = 0;
            this.poseCrossfadeBlend = 0.0;
            this.walkScaleFactor = this._computeWalkMassComp();
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
          }
          if (this.dismissTimer >= this.dismissPrepareDur) {
            this.dismissStage = "exit";
            this.dismissAccelTimer = 0.0;
            this.poseCrossfadeDir = 0;
            this.poseCrossfadeBlend = 0.0;
            this.animState = "dismiss_walk";
            this._playPetSfx("paw");
          }
        } else {
          moving = 1;
          this.animState = "dismiss_walk";
          this.dismissAccelTimer += stepDt;
          const ramp = Math.min(1.0, this.dismissAccelTimer / 0.35);
          const trotSpeed = (isDog ? 2.85 : 2.30) * (0.42 + 0.58 * ramp);
          this.targetGaitBlend = isDog ? 1.0 : 0.0;
          if (this.walkDir !== 1 && this.walkDir !== -1) {
            this.walkDir = (this.targetX - this.x) >= 0 ? 1 : -1;
          }
          const prevX = this.x;
          const prevY = this.y;
          this.x += this.walkDir * trotSpeed * stepDt;
          if (this.mode === "floor2d") {
            this.z = Math.max(-0.06, this.dismissStartZ);
            this.floorDepthT += (this.targetDepthT - this.floorDepthT) * Math.min(1, stepDt * 2.2);
            this._syncFloorDepthMetrics();
          }
          this._advanceDistanceLockedWalk(this.x - prevX, this.y - prevY, stepDt, isDog);
          this.curOpacity = 1.0;
          this.shadowUniforms.uOpacity.value = this.baseShadowOpacity;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          this._applyPoseTexture();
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
        const prevT = this.transitionTimer;
        this.transitionTimer += stepDt;
        if (this.transitionTimer >= 0.16 && prevT < 0.30) {
          this.poseCrossfadeDir = 1;
          this.poseCrossfadeBlend = Math.min(1.0, (this.transitionTimer - 0.16) / 0.14);
          this._applyPoseTexture();
        }
        if (prevT < 0.30 && this.transitionTimer >= 0.30) {
          this.poseCrossfadeDir = 0;
          this.poseCrossfadeBlend = 0.0;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
        if (this.transitionTimer >= 0.42) {
          this.transitionStage = "none";
          this.poseCrossfadeDir = 0;
          this.poseCrossfadeBlend = 0.0;
          if (this.turnTargetDir !== this.walkDir) {
            this._startPivotTurn(this.turnTargetDir, "walk");
          } else {
            this._launchWalkPath(
              this.pendingWalkTargetX,
              this.mode === "desk3d" ? this.pendingWalkTargetZ : this.pendingWalkTargetDepthT,
              { isTrot: this.pendingWalkTrot, allowPause: this.pendingWalkAllowPause }
            );
          }
        }
      } else if (this.transitionStage === "turning") {
        this.animState = "turning";
        this.transitionTimer += stepDt;
        const p = Math.min(1.0, this.transitionTimer / Math.max(0.05, this.turnDur));
        // Volumetric 3/4 plateau bridge: 100% 3/4 restTex across p=[0.40..0.60] -> 0.0px flip pop, NEVER paper-thin!
        const s0 = (a, b, x) => {
          const t = Math.max(0.0, Math.min(1.0, (x - a) / (b - a)));
          return t * t * (3.0 - 2.0 * t);
        };
        const bridge = p < 0.22 ? s0(0.0, 0.22, p) : (p > 0.78 ? 1.0 - s0(0.78, 1.0, p) : 1.0);
        this.poseCrossfadeDir = 2;
        this.poseCrossfadeBlend = bridge;
        this.turnBridge = bridge;
        this.turnSquashX = Math.sin(p * Math.PI) * 0.85;
        this.turnShade = Math.sin(p * Math.PI * 2.0) * (this.turnTargetDir >= 0 ? 1.0 : -1.0) * 0.42;
        this.walkPhase += stepDt * 3.6 * (1.0 - bridge * 0.55);
        if (p >= 0.5 && !this.turnFlipped) {
          this.turnFlipped = true;
          this.walkDir = this.turnTargetDir;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        }
        this._applyPoseTexture();
        if (p >= 1.0) {
          this.turnSquashX = 0.0;
          this.turnBridge = 0.0;
          this.turnShade = 0.0;
          this.poseCrossfadeDir = 0;
          this.poseCrossfadeBlend = 0.0;
          this.transitionStage = "none";
          if (this.turnResumeAction === "rest") {
            this.state = "lying";
            this.idleState = "alert_look";
            this.animState = "idle";
            this.idleTimer = 2.6;
            this.stateTimer = 7.0;
            this._syncMetaMetrics(this._currentTexKey());
            this._applyPoseTexture();
          } else {
            moving = 1;
            this._launchWalkPath(
              this.pendingWalkTargetX,
              this.mode === "desk3d" ? this.pendingWalkTargetZ : this.pendingWalkTargetDepthT,
              { isTrot: this.pendingWalkTrot, allowPause: this.pendingWalkAllowPause }
            );
          }
        }
      } else if (this.transitionStage === "sit_down") {
        this.animState = "sit_down";
        const prevT = this.transitionTimer;
        this.transitionTimer += stepDt;
        if (this.transitionTimer >= 0.14 && prevT < 0.32) {
          this.poseCrossfadeDir = -1;
          this.poseCrossfadeBlend = Math.min(1.0, (this.transitionTimer - 0.14) / 0.18);
          this._applyPoseTexture();
        }
        if (prevT < 0.32 && this.transitionTimer >= 0.32) {
          this.poseCrossfadeDir = 0;
          this.poseCrossfadeBlend = 0.0;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
        if (this.transitionTimer >= 0.42) {
          this.transitionStage = "none";
          this.poseCrossfadeDir = 0;
          this.poseCrossfadeBlend = 0.0;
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
        if (this.walkPauseTimer > 0) {
          moving = 0;
          this.walkPauseTimer -= stepDt;
          this.targetGaitBlend = 0.0;
          if (this.walkPauseKind === "sniff") {
            this.curSniffAmt += (0.85 - this.curSniffAmt) * (1.0 - Math.exp(-stepDt * 6.0));
          }
          if (this.walkPauseTimer <= 0) {
            this.walkPauseTimer = 0.0;
            this.walkPauseKind = "none";
          }
        } else if (this._walkPath && this._walkPath.active) {
          moving = 1;
          const wp = this._walkPath;
          const uNorm = wp.u;
          const speedMul = uNorm < 0.15
            ? (0.45 + 0.55 * (uNorm / 0.15))
            : (uNorm > 0.82 ? Math.max(0.38, (1.0 - uNorm) / 0.18) : 1.0);
          wp.u = Math.min(1.0, wp.u + (stepDt / Math.max(0.2, wp.dur)) * speedMul);
          if (!wp.pausedDone && wp.pauseAtU > 0 && wp.u >= wp.pauseAtU) {
            wp.pausedDone = true;
            this.walkPauseTimer = 0.70 + Math.random() * 0.60;
            this.walkPauseKind = Math.random() < 0.55 ? "sniff" : "look";
          }
          const t = wp.u;
          const inv = 1.0 - t;
          const nx = inv * inv * wp.sx + 2.0 * inv * t * wp.cx + t * t * wp.ex;
          const prevX = this.x;
          const prevY = this.y;
          if (wp.mode === "desk3d") {
            const nz = inv * inv * wp.sz + 2.0 * inv * t * wp.cz + t * t * wp.ez;
            this.x = nx;
            this.z = nz;
            this.y = this.bounds.baseY;
          } else {
            const nd = inv * inv * wp.sd + 2.0 * inv * t * wp.cd + t * t * wp.ed;
            this.x = nx;
            this.floorDepthT = Math.max(0.14, Math.min(0.94, nd));
            this._syncFloorDepthMetrics();
          }
          const actualDx = this.x - prevX;
          const actualDy = this.y - prevY;
          if (Math.abs(actualDx) > 1e-4) {
            this.walkDir = actualDx >= 0 ? 1 : -1;
            this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          }
          this.targetGaitBlend = (isDog && wp.isTrot && speedMul > 0.65) ? 1.0 : 0.0;
          this._advanceDistanceLockedWalk(actualDx, actualDy, stepDt, wp.isTrot);
          this._applyPoseTexture();
          this._syncPosition();
          if (wp.u >= 1.0) {
            this.x = wp.ex;
            if (wp.mode === "desk3d") {
              this.z = wp.ez;
              this.y = this.bounds.baseY;
            } else {
              this.floorDepthT = wp.ed;
              this._syncFloorDepthMetrics();
            }
            wp.active = false;
            this._lastStepDist = 0.0;
            this.targetGaitBlend = 0.0;
            this.transitionStage = "sit_down";
            this.transitionTimer = 0.0;
            this.poseCrossfadeBlend = 0.0;
            this.poseCrossfadeDir = -1;
            this.animState = "sit_down";
            this._applyPoseTexture();
            this._syncPosition();
          }
        }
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
            if (this.surfaceCtx && this.surfaceCtx.surface === "on_bed" && this.surfaceCtx.allowSurfaceWalk && Math.random() < 0.35) {
              const bedTgt = this._pickBedWalkTarget();
              if (bedTgt) {
                this.setTarget(bedTgt.x, bedTgt.z, { trot: false, allowPause: false });
              } else {
                this.stateTimer = 8.0 + Math.random() * 6.0;
              }
            } else if (Math.random() < 0.35) {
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
              this.pendingWalkTrot = (isDog && Math.random() < 0.48);
              this.pendingWalkAllowPause = true;
              this.turnTargetDir = nextX >= this.x ? 1 : -1;
              this.transitionStage = "stand_up";
              this.transitionTimer = 0.0;
              this.poseCrossfadeBlend = 0.0;
              this.poseCrossfadeDir = 1;
              this.animState = "stand_up";
            }
          }
        }
      }
    }

    // Smooth glide-vs-flap transition, landing flare & monotonic phase integration
    this.glideFactor += (tgtGlide - this.glideFactor) * (1.0 - Math.exp(-stepDt * 6.5));
    this.landingFlare += (tgtFlare - this.landingFlare) * (1.0 - Math.exp(-stepDt * 10.0));
    const tailFreq = this.tailStyle === "wag" ? (3.2 + 5.2 * this.happyLevel + (this.idleState === "tail_play" || this.idleState === "play_bow" ? 2.6 : 0))
                   : (this.tailStyle === "bob" ? (1.8 + 1.8 * this.happyLevel) : (1.9 + 2.6 * this.happyLevel + (this.idleState === "tail_play" ? 1.5 : 0)));
    this.breathPhase += stepDt * (isDog ? 1.88 : (isParrot ? 2.38 : 1.6336));
    this.tailPhase += stepDt * tailFreq;
    this.happyPhase += stepDt * (3.2 + 1.8 * this.happyLevel);
    if (flying) {
      this.flightCycleTime += stepDt;
      const prevWingPhase = this.wingPhase;
      const flapBoost = (this.flightPhase === "climb" || this.flightPhase === "landing_flare" || this.animState === "dismiss_fly") ? 1.14 : 1.0;
      const flapRate = (this.flapHz || 5.0) * 6.2831853 * flapBoost * (1.0 - this.glideFactor * 0.65);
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
      gaitBlend: Number(this.gaitBlend.toFixed(4)),
      turnSquashX: Number(this.turnSquashX.toFixed(4)),
      turnWidthFactor: Number((1.0 - 0.06 * Math.max(0.0, Math.min(1.0, this.turnSquashX))).toFixed(4)),
      turnBridge: Number(this.turnBridge.toFixed(4)),
      birdTurning: Boolean(this._birdTurn && this._birdTurn.active),
      lastActionId: this.lastActionId || "idle",
      landingFlare: Number(this.landingFlare.toFixed(4)),
      flightPhase: this.flightPhase,
      footSkatingRatio: Number(this._computeStancePawSpeedRatio().toFixed(4)),
      subState: this.state === "leaving"
        ? this.dismissStage
        : (this.flightPhase !== "none"
          ? this.flightPhase
          : (this.transitionStage !== "none"
            ? this.transitionStage
            : (this.walkPauseTimer > 0 ? this.walkPauseKind : this.idleState))),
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
    if (this.noteTex) this.noteTex.dispose();
    if (this.sparkleTex) this.sparkleTex.dispose();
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
