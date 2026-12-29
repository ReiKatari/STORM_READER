/* STORM READER - PC-Only Photorealistic Animated Living Pets Module (v4)
 * 14 cat breeds + 14 dog breeds + 8 parrot breeds on studio chroma-matted plates
 * + Rigid-head skeletal skinning (ZERO cheek warping), ear-tip flicks, hinged tail wag/swish
 * + Real fur-sampled almond eyelid blinking, 4-tap alpha-contour rim relighting
 * + Silhouette-projected contact shadows (PET_SHADOW_FRAG) + subtle dark-wood floor reflection (PET_REFL_FRAG)
 * + Autonomous living idle behaviors (relaxed, alert_look, tail_play, drowsy, sleeping) + cursor/alert reactivity
 * + Bottom-paw (minY=0) & perch-claw (claws_v) grounding + floor2d/desk3d modes
 */
import * as THREE from "/vendor/three.module.min.js";

// Verified built-in pet sprites present on disk before props_pets_meta.json arrives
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

const PARROT_FALLBACK_ORDER = [
  "pet_parrot_macaw_perch",
  "pet_parrot_cockatiel_perch",
  "pet_parrot_budgie_perch",
  "pet_parrot_grey_perch",
  "pet_parrot_cockatoo_perch",
  "pet_parrot_lovebird_perch",
  "pet_parrot_amazon_perch",
  "pet_parrot_lorikeet_perch",
];

// All 36 breeds map to their OWN dedicated photorealistic studio plate + accurate real-world sizeScale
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
    { id: "macaw", nameKey: "sanc_breed_macaw", optPack: "pet_parrot_macaw_perch", pack: "pet_parrot_macaw_perch", tint: "", blend: 0.0, sizeScale: 0.82 },
    { id: "cockatiel", nameKey: "sanc_breed_cockatiel", optPack: "pet_parrot_cockatiel_perch", pack: "pet_parrot_cockatiel_perch", tint: "", blend: 0.0, sizeScale: 0.58 },
    { id: "budgie", nameKey: "sanc_breed_budgie", optPack: "pet_parrot_budgie_perch", pack: "pet_parrot_budgie_perch", tint: "", blend: 0.0, sizeScale: 0.50 },
    { id: "african_grey", nameKey: "sanc_breed_african_grey", optPack: "pet_parrot_grey_perch", pack: "pet_parrot_grey_perch", tint: "", blend: 0.0, sizeScale: 0.68 },
    { id: "cockatoo", nameKey: "sanc_breed_cockatoo", optPack: "pet_parrot_cockatoo_perch", pack: "pet_parrot_cockatoo_perch", tint: "", blend: 0.0, sizeScale: 0.76 },
    { id: "lovebird", nameKey: "sanc_breed_lovebird", optPack: "pet_parrot_lovebird_perch", pack: "pet_parrot_lovebird_perch", tint: "", blend: 0.0, sizeScale: 0.54 },
    { id: "amazon", nameKey: "sanc_breed_amazon", optPack: "pet_parrot_amazon_perch", pack: "pet_parrot_amazon_perch", tint: "", blend: 0.0, sizeScale: 0.68 },
    { id: "lorikeet", nameKey: "sanc_breed_lorikeet", optPack: "pet_parrot_lorikeet_perch", pack: "pet_parrot_lorikeet_perch", tint: "", blend: 0.0, sizeScale: 0.62 },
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

// ZERO-WARP ANATOMICAL SKELETAL SKINNING VERTEX SHADER
// Pose modes:
//   0.0 = rest_floor   (rigid head bone, ear flicks, gentle vertical chest breath, optional free tail)
//   1.0 = walk_floor   (4-leg articulated kinematic pendulum gait, natural cadence bob, tail balance)
//   2.0 = rest_desk    (curled desk sleeping pose, rigid head lift/breath, zero belly shear)
//   3.0 = parrot_perch (claws 100% locked at uClawsV, rigid head nod/tilt, tail bob)
//   4.0 = parrot_fly   (articulated shoulder-pivoted wingbeat + aerodynamic body lift bob)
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

void main() {
  vUv = uv;
  vec3 pos = position;
  float ux = uv.x;
  float vy = uv.y;
  float asp = max(0.28, uAspect);

  if (uPoseMode > 3.5) {
    // 4.0 = parrot_fly: articulated shoulder-pivoted left & right wingbeat + aerodynamic lift bob
    vec2 shL = vec2(0.58, 0.48);
    vec2 shR = vec2(0.64, 0.48);
    float distL = length(vec2((ux - shL.x) * asp, vy - shL.y));
    float distR = length(vec2((ux - shR.x) * asp, vy - shR.y));
    float wingL = smoothstep(0.05, 0.34, distL)
                * smoothstep(0.38, 0.56, vy)
                * (1.0 - smoothstep(0.54, 0.65, ux));
    float wingR = smoothstep(0.05, 0.32, distR)
                * smoothstep(0.42, 0.58, vy)
                * smoothstep(0.55, 0.66, ux);

    float strokeL = sin(uWingPhase + 0.16);
    float strokeR = sin(uWingPhase);
    // Downstroke sweeps wingtips forcefully downward and forward; upstroke lifts cleanly
    vec2 dL = rotatePivotAspect(uv, shL, asp, -strokeL * 0.42);
    vec2 dR = rotatePivotAspect(uv, shR, asp, strokeR * 0.38);
    float sweepL = cos(uWingPhase + 0.16) * 0.030 * wingL;
    float sweepR = cos(uWingPhase) * 0.028 * wingR;
    pos.x += (dL.x * wingL + dR.x * wingR + (sweepL + sweepR) / asp) * uBaseSize;
    pos.y += (dL.y * wingL + dR.y * wingR - strokeL * 0.048 * wingL - strokeR * 0.044 * wingR) * uBaseSize;

    // Aerodynamic body lift rises smoothly on wing downstroke; tail balances pitch
    float wingAny = clamp(max(wingL, wingR), 0.0, 1.0);
    pos.y += (-strokeR * 0.026) * (1.0 - wingAny) * uBaseSize;
    float tailFly = (1.0 - smoothstep(0.38, 0.54, ux)) * (1.0 - smoothstep(0.28, 0.44, vy));
    pos.y += sin(uWingPhase - 0.55) * 0.018 * tailFly * uBaseSize;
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
      // Articulated 4-leg kinematic pendulum gait pivoting cleanly at hips & shoulders
      float legVert = (1.0 - smoothstep(0.26, 0.48, vy)) * (1.0 - headMask * 0.90) * (1.0 - tailMask);
      float pawMask = (1.0 - smoothstep(0.14, 0.42, vy)) * legVert;

      // Rear legs band (ux ~ 0.12..0.48) split cleanly into trailing (rearA) & leading (rearB)
      float rearBand = smoothstep(0.08, 0.18, ux) * (1.0 - smoothstep(0.45, 0.53, ux));
      float rearSplit = smoothstep(0.26, 0.36, ux);
      float rearA = rearBand * (1.0 - rearSplit) * legVert;
      float rearB = rearBand * rearSplit * legVert;

      // Front legs band (ux ~ 0.48..0.90) split cleanly into trailing (frontA) & leading (frontB)
      float frontBand = smoothstep(0.46, 0.54, ux) * (1.0 - smoothstep(0.86, 0.96, ux));
      float frontSplit = smoothstep(0.62, 0.72, ux);
      float frontA = frontBand * (1.0 - frontSplit) * legVert;
      float frontB = frontBand * frontSplit * legVert;

      float strideAmp = 0.27 * uMoving;
      // Diagonal quadruped gait coupling: (frontB + rearA) vs (frontA + rearB)
      float phA = uWalkPhase;
      float phB = uWalkPhase + 3.14159265;
      vec2 rearPivot = vec2(0.32, 0.48);
      vec2 frontPivot = vec2(0.66, 0.46);

      vec2 dRearA = rotatePivotAspect(uv, rearPivot, asp, sin(phA) * strideAmp);
      vec2 dRearB = rotatePivotAspect(uv, rearPivot, asp, sin(phB) * strideAmp);
      vec2 dFrontA = rotatePivotAspect(uv, frontPivot, asp, sin(phB) * strideAmp);
      vec2 dFrontB = rotatePivotAspect(uv, frontPivot, asp, sin(phA) * strideAmp);

      float liftRearA = max(0.0, cos(phA)) * 0.032 * uMoving * pawMask * rearBand * (1.0 - rearSplit);
      float liftRearB = max(0.0, cos(phB)) * 0.032 * uMoving * pawMask * rearBand * rearSplit;
      float liftFrontA = max(0.0, cos(phB)) * 0.034 * uMoving * pawMask * frontBand * (1.0 - frontSplit);
      float liftFrontB = max(0.0, cos(phA)) * 0.034 * uMoving * pawMask * frontBand * frontSplit;

      pos.x += (dRearA.x * rearA + dRearB.x * rearB + dFrontA.x * frontA + dFrontB.x * frontB) * uBaseSize;
      pos.y += (dRearA.y * rearA + dRearB.y * rearB + dFrontA.y * frontA + dFrontB.y * frontB
             + liftRearA + liftRearB + liftFrontA + liftFrontB) * uBaseSize;

      // Natural whole-body gait cadence bob + subtle forward lean & spine pitch
      float upperMask = smoothstep(0.24, 0.50, vy);
      float bodyBob = abs(sin(uWalkPhase)) * 0.022 * uMoving * uBaseSize;
      pos.y += bodyBob * (0.45 + 0.55 * upperMask);
      float spinePitch = sin(uWalkPhase * 2.0) * 0.008 * uMoving * (ux - 0.5) * upperMask;
      pos.y += spinePitch * uBaseSize;
      pos.x += (uBodyLeanX * 0.022 / asp) * upperMask * uBaseSize;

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

      // Rigid curious head lift + tilt around neck pivot
      vec2 hDelta = rotatePivotAspect(uv, uHeadPivot, asp, uHeadTilt);
      pos.x += (hDelta.x + (uHeadLookX / asp)) * headMask * uBaseSize;
      pos.y += (hDelta.y + uHeadLiftY + sin(uHappyPhase) * 0.012 * uPetHappy) * headMask * uBaseSize;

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

// Tier 1: Real ECC-aligned photographic closed-eye plate sweep with thin corneal lid shadow
vec3 applyRealBlinkCurtain(vec3 openCol, sampler2D blinkTex, vec2 uv, vec2 eyeC, vec2 eyeR, float blink) {
  if (eyeC.x < 0.01 || blink < 0.015) return openCol;
  vec2 rad = max(eyeR, vec2(0.012));
  vec2 e = (uv - eyeC) / rad;
  float ed = length(vec2(e.x * 0.80, e.y * 0.90));
  if (ed > 1.38) return openCol;

  float seamY = -0.22 + 0.16 * e.x * e.x;
  float upperY = mix(1.12, seamY, blink);
  float lowerY = mix(-1.12, seamY, blink * 0.28);

  float upperClosed = smoothstep(upperY - 0.18, upperY + 0.16, e.y);
  float lowerClosed = 1.0 - smoothstep(lowerY - 0.16, lowerY + 0.18, e.y);
  float lidAmt = clamp(max(upperClosed, lowerClosed), 0.0, 1.0);
  float orbitMask = 1.0 - smoothstep(0.76, 1.32, ed);

  // Subtle thin corneal shadow directly beneath moving upper eyelid during mid-blink
  float openZone = (1.0 - upperClosed) * (1.0 - lowerClosed);
  float shadowDist = clamp((upperY - e.y) / 0.34, 0.0, 1.0);
  float midFade = smoothstep(0.06, 0.28, blink) * (1.0 - smoothstep(0.84, 0.99, blink));
  float cornealShade = mix(1.0, 0.72 + 0.28 * shadowDist, openZone * orbitMask * midFade);

  vec3 shutCol = sampleInBounds(blinkTex, uv).rgb;
  vec3 shadedOpen = openCol * cornealShade;
  return mix(shadedOpen, shutCol, lidAmt * orbitMask);
}

// Tier 2 (universal anatomical upper-eyelid sweep - ZERO UV stretching or texture tearing!)
vec3 applyAnatomicalEyelidBlink(vec3 col, sampler2D tex, vec2 uv, vec2 eyeC, vec2 eyeR, float blink) {
  if (eyeC.x < 0.01 || blink < 0.015) return col;
  vec2 rad = max(eyeR, vec2(0.014));
  vec2 e = (uv - eyeC) / rad;
  float ed = length(vec2(e.x * 0.88, e.y * 0.98));
  if (ed > 1.28) return col;

  // Curved natural upper eyelid margin sweeping smoothly downward from +1.05 to -0.85
  float archCurve = 0.18 * e.x * e.x;
  float lidEdgeY = mix(1.05, -0.85, blink) + archCurve;
  float eyeOrbit = 1.0 - smoothstep(0.78, 1.18, ed);
  float lidMask = smoothstep(lidEdgeY - 0.18, lidEdgeY + 0.14, e.y) * eyeOrbit;

  // Smoothly sample natural forehead/brow fur directly above this eye (3-tap silky blend)
  vec2 browBase = vec2(eyeC.x + (uv.x - eyeC.x) * 0.35, clamp(eyeC.y + rad.y * 1.35, 0.0, 1.0));
  vec3 furC = sampleInBounds(tex, browBase).rgb;
  vec3 furL = sampleInBounds(tex, browBase - vec2(rad.x * 0.35, 0.0)).rgb;
  vec3 furR = sampleInBounds(tex, browBase + vec2(rad.x * 0.35, 0.0)).rgb;
  vec3 furColor = furC * 0.50 + (furL + furR) * 0.25;
  float lidShade = mix(0.87, 0.93, smoothstep(-0.75, 0.95, e.y));
  vec3 lidColor = furColor * lidShade;

  // Delicate corneal shadow just beneath the advancing eyelid over open eye
  float belowLid = (1.0 - smoothstep(lidEdgeY - 0.14, lidEdgeY + 0.08, e.y))
                 * smoothstep(lidEdgeY - 0.52, lidEdgeY - 0.04, e.y)
                 * eyeOrbit * smoothstep(0.08, 0.35, blink) * (1.0 - smoothstep(0.88, 1.0, blink));
  vec3 outCol = mix(col, col * 0.78, belowLid * 0.62);
  outCol = mix(outCol, lidColor, lidMask);

  // Thin soft dark lash crease along the moving bottom edge of the eyelid
  float hFade = 1.0 - smoothstep(0.58, 1.06, abs(e.x));
  float lashBand = (1.0 - smoothstep(0.0, 0.22, abs(e.y - lidEdgeY))) * hFade * eyeOrbit * smoothstep(0.10, 0.36, blink);
  return mix(outCol, furColor * 0.38, lashBand * 0.85);
}

void main() {
  vec2 restUv = mapAspectUv(vUv, uRestAspect, uQuadAspect);
  vec2 altUv = mapAspectUv(vUv, uAltAspect, uQuadAspect);

  vec4 texA = sampleInBounds(uMap, restUv);
  vec4 texB = uAltBlend > 0.005 ? sampleInBounds(uAltMap, altUv) : texA;
  vec4 tex = mix(texA, texB, clamp(uAltBlend, 0.0, 1.0));
  if (tex.a < 0.04) discard;

  vec3 colA = texA.rgb;
  // Apply realistic blinking strictly onto rest sprite before crossfade
  float blinkAmt = clamp(max(uBlink, uPetHappy * 0.22), 0.0, 1.0);
  if (uCanBlink > 0.5 && blinkAmt > 0.015 && uAltBlend < 0.85) {
    if (uHasBlinkMap > 0.5) {
      colA = applyRealBlinkCurtain(colA, uBlinkMap, restUv, uEyeL, uEyeSize, blinkAmt);
      colA = applyRealBlinkCurtain(colA, uBlinkMap, restUv, uEyeR, uEyeSize, blinkAmt);
    } else {
      colA = applyAnatomicalEyelidBlink(colA, uMap, restUv, uEyeL, uEyeSize, blinkAmt);
      colA = applyAnatomicalEyelidBlink(colA, uMap, restUv, uEyeR, uEyeSize, blinkAmt);
    }
  }
  vec3 col = mix(colA, texB.rgb, clamp(uAltBlend, 0.0, 1.0));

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

  // Stable inward-feathered fur rim lighting (ZERO lighting jump when petting or blinking!)
  vec2 rimUv = uAltBlend > 0.80 ? altUv : restUv;
  float r1 = 0.016;
  float r2 = 0.032;
  float aR1 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(r1, 0.0)).a : sampleInBounds(uMap, rimUv + vec2(r1, 0.0)).a;
  float aL1 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(r1, 0.0)).a : sampleInBounds(uMap, rimUv - vec2(r1, 0.0)).a;
  float aU1 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(0.0, r1)).a : sampleInBounds(uMap, rimUv + vec2(0.0, r1)).a;
  float aD1 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(0.0, r1)).a : sampleInBounds(uMap, rimUv - vec2(0.0, r1)).a;
  float aR2 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(r2, 0.0)).a : sampleInBounds(uMap, rimUv + vec2(r2, 0.0)).a;
  float aL2 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(r2, 0.0)).a : sampleInBounds(uMap, rimUv - vec2(r2, 0.0)).a;
  float aU2 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv + vec2(0.0, r2)).a : sampleInBounds(uMap, rimUv + vec2(0.0, r2)).a;
  float aD2 = uAltBlend > 0.80 ? sampleInBounds(uAltMap, rimUv - vec2(0.0, r2)).a : sampleInBounds(uMap, rimUv - vec2(0.0, r2)).a;
  vec2 grad = vec2((aL1 - aR1) * 0.6 + (aL2 - aR2) * 0.4, (aD1 - aU1) * 0.6 + (aD2 - aU2) * 0.4);
  float gLen = length(grad);
  vec2 edgeN = gLen > 0.001 ? grad / gLen : vec2(0.0, 1.0);
  float minNeigh = min(min(aR2, aL2), min(aU2, aD2));
  float rimBand = (1.0 - smoothstep(0.15, 0.92, minNeigh)) * smoothstep(0.42, 0.95, tex.a) * 0.72;

  // Scene-matched exposure & directional side lighting
  float fireSideW = smoothstep(0.15, 0.92, uFireDirX > 0.0 ? vUv.x : (1.0 - vUv.x));
  float winSideW = 1.0 - fireSideW;
  vec3 roomEnv = (uAmbientGain * uAmbientTint)
    + uFireColor * (uFireAmt * (0.14 + 0.56 * fireSideW))
    + uWinColor * (uWinAmt * (0.12 + 0.42 * winSideW));
  col *= clamp(roomEnv, vec3(0.24), vec3(1.34));

  float worldNx = edgeN.x * (uFlipX < 0.0 ? -1.0 : 1.0);
  float fireRim = clamp(worldNx * uFireDirX * 0.85 + edgeN.y * 0.25, 0.0, 1.0) * rimBand;
  float winRim = clamp(-worldNx * uFireDirX * 0.7 + edgeN.y * 0.60, 0.0, 1.0) * rimBand;
  col += mix(col * 0.8 + vec3(0.15), vec3(1.0), 0.35) * uFireColor * (fireRim * uFireAmt * 0.36);
  col += mix(col * 0.8 + vec3(0.12), vec3(1.0), 0.28) * uWinColor * (winRim * uWinAmt * 0.26);

  // Preserve exact room lighting during petting (zero harsh sheen or brightness shift!)

  // Ground-contact bounce color & deep bottom occlusion (kills floating sticker cutout look!)
  bool isGroundedPose = (uPoseMode < 0.5 || (uPoseMode > 1.5 && uPoseMode < 2.5));
  if (isGroundedPose) {
    float gBounce = 1.0 - smoothstep(0.0, 0.16, vUv.y);
    col = mix(col, col * 0.85 + uGroundTint * 0.15, gBounce * 0.72);
    float footAO = mix(uContactAO, 1.0, smoothstep(0.0, 0.13, vUv.y));
    col *= footAO;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.35), tex.a * uOpacity);
}
`;

// Real GLSL silhouette-projected contact shadow + directional cast shadow + cushion dip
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
uniform float uMode; // 0 = floor2d, 1 = desk3d
uniform vec2 uLightSkew;
uniform float uOpacity;
uniform vec3 uShadowColor;
uniform float uFlipX;
varying vec2 vUv;

float sampleTexAlpha(vec2 p) {
  vec2 q = vec2(uFlipX < 0.0 ? (1.0 - p.x) : p.x, p.y);
  vec2 c = clamp(q, vec2(0.0), vec2(1.0));
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  float aA = texture2D(uMap, c).a;
  if (uAltBlend <= 0.01) return aA;
  float aB = texture2D(uAltMap, c).a;
  return mix(aA, aB, clamp(uAltBlend, 0.0, 1.0));
}

float sampleBlurAlpha(vec2 p, float spread) {
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0;
  float a = sampleTexAlpha(p) * 0.36;
  a += sampleTexAlpha(p + vec2(spread, 0.0)) * 0.16;
  a += sampleTexAlpha(p - vec2(spread, 0.0)) * 0.16;
  a += sampleTexAlpha(p + vec2(0.0, spread)) * 0.16;
  a += sampleTexAlpha(p - vec2(0.0, spread)) * 0.16;
  return a;
}

void main() {
  float alpha = 0.0;
  if (uMode > 0.5) {
    // 1.0 = desk3d horizontal shadow plane hugging exact pet paws & body!
    // Map plane uv -> pet sprite coordinates slightly inset so blurred cast stays unclipped
    vec2 sp = vec2((vUv.x - 0.5) * 1.40 + 0.5, (vUv.y - 0.5) * 1.24 + 0.5);

    // (a) Tight dark paw/belly contact AO strictly near bottom pet contour
    vec2 contactUv = vec2(sp.x, sp.y * 0.55 + 0.02);
    float rawContact = sampleBlurAlpha(contactUv, 0.028);
    float bandFade = smoothstep(0.0, 0.22, sp.y) * (1.0 - smoothstep(0.38, 0.90, sp.y));
    float contact = rawContact * bandFade * 0.88;

    // (b) Directional projected silhouette cast shadow skewed away from candle/window
    vec2 castUv = vec2(sp.x - uLightSkew.x * (sp.y - 0.18), (sp.y - 0.04) * 0.88 + 0.02);
    float castSil = sampleBlurAlpha(castUv - vec2(uLightSkew.x * 0.12, uLightSkew.y * 0.12), 0.048);
    float castMask = castSil * smoothstep(0.0, 0.14, sp.y) * (1.0 - smoothstep(0.75, 1.05, sp.y)) * 0.42;

    // (c) Soft cushion/mattress weight depression pool beneath curled body
    vec2 d = (vUv - vec2(0.5, 0.48)) * vec2(2.05, 2.35);
    float pool = exp(-dot(d, d) * 2.2) * 0.24;

    alpha = max(contact, castMask);
    alpha = clamp(alpha + pool * (1.0 - alpha), 0.0, 0.92);
  } else {
    // 0.0 = floor2d soft flat elliptical floor contact AO strictly at the pet's paw baseline
    // Zero vertical floating shadow disc; fades smoothly to 0.0 well before quad edges
    vec2 d = (vUv - vec2(0.50, 0.52)) * vec2(2.08, 2.38);
    float r2 = dot(d, d);
    float edgeFade = smoothstep(1.0, 0.42, sqrt(r2));
    float core = exp(-r2 * 4.2) * 0.58;
    float penumbra = exp(-r2 * 1.45) * 0.34;
    alpha = clamp((core + penumbra) * edgeFade, 0.0, 0.86);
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
  // vUv.y = 1.0 touches paw baseline, vUv.y = 0.0 fades down into dark wood floor
  float down = 1.0 - vUv.y;
  float rx = uFlipX < 0.0 ? (1.0 - vUv.x) : vUv.x;
  vec2 refUv = vec2(rx, clamp(down * 0.82, 0.0, 1.0));
  vec4 c = texture2D(uMap, refUv);
  // Subtle horizontal polish blur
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

export class SanctuaryPetRig {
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

    this.texCache = new Map();
    this.meta = null;
    this.loader = new THREE.TextureLoader();

    // Soft elliptical floor contact shadow (floor2d) / silhouette cast (desk3d)
    this.shadowUniforms = {
      uMap: { value: null },
      uAltMap: { value: null },
      uAltBlend: { value: 0.0 },
      uMode: { value: this.mode === "desk3d" ? 1.0 : 0.0 },
      uLightSkew: { value: new THREE.Vector2(this.mode === "desk3d" ? 0.14 : -0.34, this.mode === "desk3d" ? 0.44 : 0.0) },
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
    this.group.add(this.mesh);

    // Floating heart & zzz particles
    this.heartTex = makeHeartTex();
    this.zzzTex = makeZzzTex();
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.group.add(this.particleGroup);
    if (isFloor2d) {
      this.setRenderOrder(32);
    }

    // Offscreen 64x64 alpha bitmap cache for pixel-accurate hitTest
    this.alphaBitmapCache = new WeakMap();
    this._hitCanvas = null;
    this._hitCtx = null;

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
    this.resolvedKeys = { rest: "pet_cat_tabby_rest", walk: "pet_cat_tabby_walk", fly: null, blink: null, tongue: null, groom: null };
    this.hasDedicatedFlyTex = false;
    this.isFallbackNonParrot = false;
    this.clawsV = 0.30;
    this.canBlink = true;
    this.state = "gone"; // "gone" | "entering" | "walking" | "flying" | "lying" | "sleeping" | "perched" | "petted" | "leaving"
    this.animState = "idle"; // enter | idle | stand_up | walk | trot | sit_down | groom | stretch | play_bow | sniff | alert | pant | sleep_deep | purr_pet | parrot_hop | parrot_preen | parrot_fly | dismiss_prepare | dismiss_walk | dismiss_fly
    this.stateTimer = 0;

    // Multi-stage locomotion & dismiss state
    this.dismissStage = "none"; // "none" | "prepare" | "exit"
    this.dismissTimer = 0;
    this.dismissPrepareDur = 0.38;
    this.dismissPrepareSwapped = false;
    this.dismissStartX = 0;
    this.dismissStartY = 0;
    this.dismissStartZ = 0;
    this.dismissArc = null;
    this.transitionStage = "none"; // "none" | "stand_up" | "sit_down"
    this.transitionTimer = 0;
    this.pendingWalkTargetX = 0;
    this.pendingWalkTrot = false;

    // Rich autonomous idle animation state
    this.idleState = "relaxed"; // "relaxed" | "alert_look" | "tail_play" | "tongue_pant" | "grooming" | "drowsy" | "sleeping" | "stretching" | "play_bow" | "sniff" | "kneading" | "excited_hop" | "head_bob" | "feather_ruffle" | "perch_hop"
    this.idleTimer = 3.2;
    this.altBlend = 0.0;
    this.altTargetBlend = 0.0;
    this.altMode = "none"; // "none" | "tongue" | "groom"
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
    this.blinkPhase = -1; // >=0 active blink pulse
    this.blinkDur = 0.24;
    this.doubleBlinkQueued = false;
    this.blinkAmt = 0;

    // External cursor / alert triggers
    this.cursorNdcX = 0;
    this.cursorNdcY = 0;
    this.cursorNear = 0; // 0..1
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

    this._layoutShadows();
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

  _findAnyParrotPerchKey() {
    for (const k of PARROT_FALLBACK_ORDER) {
      if (this._hasAssetKey(k)) return k;
    }
    if (this.meta && this.meta.pets) {
      for (const k of Object.keys(this.meta.pets)) {
        if (/^pet_parrot_.*_perch$/.test(k)) return k;
      }
    }
    return null;
  }

  _resolveSpritePlan(species, breedDef) {
    const fallbackRest = `${breedDef.pack}_rest`;
    const fallbackWalk = `${breedDef.pack}_walk`;

    if (species === "parrot") {
      let perchKey = null;
      let usedOpt = false;
      if (breedDef.optPack && this._hasAssetKey(breedDef.optPack)) {
        perchKey = breedDef.optPack;
        usedOpt = true;
      } else {
        perchKey = this._findAnyParrotPerchKey();
      }
      if (perchKey) {
        const flyCandidate = perchKey.replace(/_perch$/, "_fly");
        const resolvedFlyKey = this._hasAssetKey(flyCandidate)
          ? flyCandidate
          : (this._hasAssetKey("pet_parrot_fly") ? "pet_parrot_fly" : null);
        return {
          restKey: perchKey,
          walkKey: resolvedFlyKey || perchKey,
          flyKey: resolvedFlyKey,
          blinkKey: null,
          tongueKey: null,
          groomKey: null,
          usedOpt,
          usedDeskOpt: false,
          isFallbackNonParrot: false,
        };
      }
      return {
        restKey: fallbackRest,
        walkKey: this._hasAssetKey(fallbackWalk) ? fallbackWalk : fallbackRest,
        flyKey: null,
        blinkKey: null,
        tongueKey: null,
        groomKey: null,
        usedOpt: false,
        usedDeskOpt: false,
        isFallbackNonParrot: true,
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

    // Resolve dedicated breed _walk first, then breed walkFallback, then pack walk (never lying _rest when walking!)
    const ownWalkKey = `${basePack}_walk`;
    let walkKey = restKey;
    if (this._hasAssetKey(ownWalkKey)) {
      walkKey = ownWalkKey;
    } else if (breedDef.walkFallback && this._hasAssetKey(breedDef.walkFallback)) {
      walkKey = breedDef.walkFallback;
    } else if (this._hasAssetKey(fallbackWalk)) {
      walkKey = fallbackWalk;
    }
    const usedDeskOpt = false;

    // Bind blink/tongue/groom STRICTLY to matching basePack so one breed NEVER morphs into another breed!
    const blinkKey = this._hasAssetKey(`${basePack}_blink`) ? `${basePack}_blink` : null;
    const tongueKey = (species === "dog" && this._hasAssetKey(`${basePack}_tongue`)) ? `${basePack}_tongue` : null;
    const groomKey = (species === "cat" && this._hasAssetKey(`${basePack}_groom`)) ? `${basePack}_groom` : null;
    return {
      restKey,
      walkKey,
      flyKey: null,
      blinkKey,
      tongueKey,
      groomKey,
      usedOpt,
      usedDeskOpt,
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
  }

  _unlockAudioSafe() {
    if (typeof window !== "undefined" && window.STORM_SANCTUARY_AUDIO && typeof window.STORM_SANCTUARY_AUDIO.unlock === "function") {
      try {
        window.STORM_SANCTUARY_AUDIO.unlock();
      } catch (_e) {}
    }
  }

  _playPetVoice(kind) {
    if (typeof window === "undefined" || !window.STORM_SANCTUARY_AUDIO) return;
    const audio = window.STORM_SANCTUARY_AUDIO;
    if (typeof audio.playPetVoice === "function") {
      audio.playPetVoice(this.species, kind);
    } else if (typeof audio.playPetSound === "function") {
      audio.playPetSound(this.species, kind);
    }
  }

  _playPetSfx(kind) {
    if (typeof window === "undefined" || !window.STORM_SANCTUARY_AUDIO) return;
    const audio = window.STORM_SANCTUARY_AUDIO;
    if (typeof audio.playPetSfx === "function") {
      audio.playPetSfx(kind, this.species);
    } else if (typeof audio.playPetSound === "function") {
      audio.playPetSound(this.species, kind);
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

  _getEffectiveSize() {
    const activeKey = this._currentTexKey();
    const headroomComp = this._computeHeadroomComp(activeKey);
    const massComp = (this.species !== "parrot" && this._isWalkPoseActive()) ? this.walkScaleFactor : 1.0;
    return this.size * (this.breedSizeScale || 1.0) * headroomComp * massComp;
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
    const keys = ["minX", "maxX", "baseY", "z", "restZ", "exitOffset", "restX", "perchX", "perchY", "perchZ", "darkWoodFloor", "roomHalfW", "roomHalfH"];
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
      }
      this.setRenderOrder(this._renderOrderBase || 32);
    }
    if (typeof this.bounds.perchX === "number") this.perchAnchor.x = this.bounds.perchX;
    if (typeof nextBounds.perchY === "number") this.perchAnchor.barY = nextBounds.perchY * (this.mode === "floor2d" ? this._floorZComp : 1.0);
    if (typeof nextBounds.perchZ === "number") this.perchAnchor.z = this.mode === "floor2d" ? Math.max(-0.06, nextBounds.perchZ) : nextBounds.perchZ;

    if (this.species !== "parrot") {
      if (this.state === "lying" || this.state === "sleeping" || this.state === "sitting" || this.state === "petted") {
        if (typeof this.bounds.restX === "number") {
          this.x = this.bounds.restX;
        } else {
          this.x = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, this.x));
        }
        this.y = this.bounds.baseY;
        this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
      } else {
        this.y = this.bounds.baseY;
        this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : Math.max(-0.06, this.bounds.z ?? -0.06);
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
    const dur = Math.max(0.85, Math.min(2.4, dist / 2.2 + 0.45));
    const apexY = Math.max(this.y, dst.barY) + Math.min(1.4, 0.42 + dist * 0.24);
    const flyZ = this.mode === "floor2d" ? 0.18 : (this.z + dst.z) * 0.5;
    const endZ = this.mode === "floor2d" ? Math.max(-0.06, dst.z) : dst.z;
    this.flightArc = {
      sx: this.x, sy: this.y, sz: this.mode === "floor2d" ? 0.18 : this.z,
      ex: dst.x, ey: dst.barY, ez: endZ,
      cx: (this.x + dst.x) * 0.5, cy: apexY, cz: flyZ,
      t: 0, dur, targetIdx: nextIdx,
    };
    this.walkDir = dst.x >= this.x ? 1 : -1;
    this.state = "flying";
    this.idleState = "relaxed";
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    this._playPetSfx("flutter");
    return true;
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
    return m && typeof m.bottom_gap === "number" ? Math.max(0.0, Math.min(0.15, m.bottom_gap)) : 0.0;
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
      // Exact bottom-up GL UV (0.0 = image bottom, 1.0 = image top)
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
    const comp = this._computeHeadroomComp(this._currentTexKey());
    const s = (this.size * (this.breedSizeScale || 1.0) * comp) / this._baseSize;
    if (this.mode === "desk3d") {
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      this.contactShadowMesh.position.set(0.02 * s, 0.0025, 0.02 * s);
      this.floorReflMesh.visible = false;
      this.shadowUniforms.uMode.value = 1.0;
      this.shadowUniforms.uLightSkew.value.set(0.14, 0.44);
    } else {
      this.contactShadowMesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.position.set(0.0, 0.012 * s, -0.004);
      this.floorReflMesh.position.set(0.0, -0.18 * s, -0.003);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && this.species !== "parrot";
      this.shadowUniforms.uMode.value = 0.0;
      this.shadowUniforms.uLightSkew.value.set(-0.20, 0.0);
    }
  }

  _loadTex(key) {
    let file = key;
    if (!/\.(png|webp|jpg|jpeg)$/i.test(file)) {
      const m = this._getSpriteMetric(key);
      const isWebp = BUILTIN_WEBP_KEYS.has(key) || (m && m.ext === "webp");
      file = isWebp ? `${key}.webp` : `${key}.png`;
    }
    if (this.texCache.has(file)) return this.texCache.get(file);
    const p = new Promise((resolve) => {
      this.loader.load(
        `/sanctuary/tex/${file}`,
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
        () => resolve(null)
      );
    });
    this.texCache.set(file, p);
    return p;
  }

  _currentTexKey() {
    const isMoving = this._isWalkPoseActive();
    if (this.species === "parrot") {
      return isMoving && this.resolvedKeys.fly ? this.resolvedKeys.fly : this.resolvedKeys.rest;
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
      const hp = glUv(pm.head_pivot, 0.26, 0.50);
      const hr = Array.isArray(pm.head_r) && pm.head_r.length >= 2 ? pm.head_r : [0.18, 0.24];
      const earl = glUv(pm.ear_l, 0.0, 0.0);
      const earr = glUv(pm.ear_r, 0.0, 0.0);
      const tp = glUv(pm.tail_pivot, 0.90, 0.26);
      const tt = glUv(pm.tail_tip, 0.60, 0.14);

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
      this.tailStyle = pm.tail_style || (this.species === "dog" ? "wag" : (this.species === "parrot" ? "bob" : "swish"));
      this.canBlink = pm.can_blink !== false;
      this.uniforms.uCanBlink.value = this.canBlink ? 1.0 : 0.0;
    } else if (key && key.endsWith("_walk")) {
      // Standardized side-profile walk rig (head RIGHT, tail LEFT) for all 20 _walk.webp plates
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
      blink: plan.blinkKey || null,
      tongue: plan.tongueKey || null,
      groom: plan.groomKey || null,
    };
    this.hasDedicatedFlyTex = Boolean(plan.flyKey);
    this.isFallbackNonParrot = Boolean(plan.isFallbackNonParrot);

    // Preload BOTH rest and walk (or perch and fly) textures simultaneously for instant transitions
    const loads = [this._loadTex(plan.restKey)];
    loads.push(plan.walkKey && plan.walkKey !== plan.restKey ? this._loadTex(plan.walkKey) : loads[0]);
    loads.push(plan.blinkKey ? this._loadTex(plan.blinkKey) : Promise.resolve(null));
    loads.push(plan.tongueKey ? this._loadTex(plan.tongueKey) : Promise.resolve(null));
    loads.push(plan.groomKey ? this._loadTex(plan.groomKey) : Promise.resolve(null));

    this.readyPromise = Promise.all(loads).then(([rt, wt, bt, tt, gt]) => {
      if (seq !== this.loadSeq) return;
      this.restTex = rt || wt;
      this.walkTex = wt || rt;
      this.flyTex = this.species === "parrot" ? (wt || rt) : null;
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
      this.x = compStartX;
      this.y = this.bounds.baseY;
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

    this.enabled = true;
    this.species = species;
    this.breedId = breedDef.id;
    this.breedSizeScale = typeof breedDef.sizeScale === "number" ? breedDef.sizeScale : 1.0;
    this.coatColor = coatColor;
    this.pack = breedDef.pack;
    this._applyCoatTint(breedDef, coatColor, plan);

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
      this.targetX = typeof this.bounds.restX === "number"
        ? this.bounds.restX
        : (mid + (Math.random() - 0.5) * (this.bounds.maxX - this.bounds.minX) * 0.4);
    }
    this.y = this.bounds.baseY;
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

    // Warm natural farewell vocalization immediately on dismiss
    this._playPetVoice("farewell");

    const { roomHalfW, roomHalfH } = this._getExitFrustumBounds();
    const effSize = this._getEffectiveSize();

    if (this.species === "parrot") {
      if (this.mode === "desk3d") {
        this.walkDir = this.x >= 0 ? 1 : -1;
      } else {
        // Exit smoothly across the foreground room toward upper-left (away from right hearth)
        this.walkDir = -1;
      }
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
      // Fireplace sits on the right side in all 4 rooms: exit LEFT across open foreground floor past left frustum edge
      this.walkDir = -1;
      this.targetX = this.walkDir * (roomHalfW + effSize * 1.55);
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
      // Brief 0.22s stand-up/turn transition -> clean swap to breed _walk sprite -> brisk foreground exit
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
    const tx = this.species === "parrot"
      ? (isMoving && this.flyTex ? this.flyTex : this.restTex)
      : (isMoving ? this.walkTex : this.restTex);

    const headroomComp = this._computeHeadroomComp(activeKey);
    const bottomGap = this._computeBottomGap(activeKey);
    const massComp = (this.species !== "parrot" && isMoving) ? this.walkScaleFactor : 1.0;
    const effSize = this.size * (this.breedSizeScale || 1.0) * headroomComp * massComp;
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

    // Grounding & shadow/reflection sizing
    if (this.species === "parrot") {
      if (isMoving) {
        this.mesh.position.x = 0.0;
        this.mesh.position.y = 0.0;
        const baseBank = this.hasDedicatedFlyTex ? -0.06 * this.walkDir : -0.14 * this.walkDir;
        this.mesh.rotation.set(0, 0, baseBank + (this.flightPitch || 0.0));
        // Hide floating mid-air shadow disc when parrot is flying high across the room
        this.contactShadowMesh.visible = false;
        this.floorReflMesh.visible = false;
      } else {
        this.mesh.position.x = this.perchHopOffsetX;
        this.mesh.position.y = -this.clawsV * effSize;
        this.mesh.rotation.set(0, 0, 0);
        // Subtle tight talon contact strip right along top of wooden perch bar (no vertical disc)
        this.contactShadowMesh.visible = Boolean(tx);
        this.floorReflMesh.visible = false;
        this.contactShadowMesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.position.set(this.perchHopOffsetX, -0.005 * sizeScale, -0.003);
        this.contactShadowMesh.scale.set(0.24 * sizeScale, 0.032 * sizeScale, 1.0);
        this.shadowUniforms.uOpacity.value = this.baseShadowOpacity * 0.42 * this.curOpacity;
      }
      this._setFlipX(isMoving ? (this.walkDir >= 0 ? 1.0 : -1.0) : 1.0);
      return;
    }

    // Quadrupeds: anchor bottom paws flush with baseY using bottom_gap compensation
    this.mesh.position.x = 0.0;
    this.mesh.position.y = -bottomGap * effSize;
    this.contactShadowMesh.visible = Boolean(tx);
    this.shadowUniforms.uOpacity.value = this.baseShadowOpacity * this.curOpacity;
    if (this.mode === "desk3d") {
      this.mesh.rotation.set(isMoving ? -0.12 : -0.34, 0, 0);
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      this.contactShadowMesh.position.set(0.02 * sizeScale, 0.0025, 0.04 * sizeScale);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.42, sizeScale * (isMoving ? 0.96 : 1.18), 1.0);
      this.floorReflMesh.visible = false;
    } else {
      // Proper soft flat elliptical floor contact shadow strictly at pet's paw baseline
      this.mesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.position.set(0.0, 0.012 * sizeScale, -0.004);
      const walkSquish = isMoving ? (1.0 - Math.abs(Math.sin(this.walkPhase)) * 0.08) : 1.0;
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 0.94 * walkSquish, sizeScale * 0.16, 1.0);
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
    this.group.position.set(this.x, this.y, this.z);
  }

  setLighting(opts = {}) {
    if (typeof opts.ambientGain === "number") this.uniforms.uAmbientGain.value = opts.ambientGain;
    else if (typeof opts.lightGain === "number") this.uniforms.uAmbientGain.value = opts.lightGain * (this.mode === "desk3d" ? 0.78 : 0.56);
    if (opts.ambientTint) this.uniforms.uAmbientTint.value.set(opts.ambientTint);
    if (opts.fireColor) this.uniforms.uFireColor.value.set(opts.fireColor);
    if (typeof opts.fireAmt === "number") this.uniforms.uFireAmt.value = opts.fireAmt;
    if (typeof opts.fireDirX === "number") this.uniforms.uFireDirX.value = opts.fireDirX;
    if (opts.winColor) this.uniforms.uWinColor.value.set(opts.winColor);
    if (typeof opts.winAmt === "number") this.uniforms.uWinAmt.value = opts.winAmt;
    if (opts.groundTint) {
      this.uniforms.uGroundTint.value.set(opts.groundTint);
      this.reflUniforms.uFloorTint.value.set(opts.groundTint);
    }
    if (typeof opts.contactAO === "number") this.uniforms.uContactAO.value = opts.contactAO;
    if (opts.shadowColor) this.shadowUniforms.uShadowColor.value.set(opts.shadowColor);
    if (typeof opts.shadowOpacity === "number") {
      this.baseShadowOpacity = opts.shadowOpacity;
      this.shadowUniforms.uOpacity.value = opts.shadowOpacity * this.curOpacity;
    }
    if (typeof opts.reflOpacity === "number") this.reflUniforms.uOpacity.value = opts.reflOpacity;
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
    if (window.STORM_SANCTUARY_AUDIO) {
      if (this.species === "cat") {
        window.STORM_SANCTUARY_AUDIO.playPetSound("cat", "purr");
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 4.5 + Math.random() * 3.0;
          window.STORM_SANCTUARY_AUDIO.playPetSound("cat", "meow");
        }
      } else if (this.species === "parrot") {
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 1.4 + Math.random() * 1.2;
          const kind = (this.parrotAltVoice++ % 2 === 0) ? "chirp" : "whistle";
          window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", kind);
          if (this.perchPoints && this.perchPoints.length > 1 && this.happyLevel > 0.75 && this.state !== "flying") {
            this.flyToNextPerch();
          }
        }
      } else {
        window.STORM_SANCTUARY_AUDIO.playPetSound("dog", "pant");
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 3.2 + Math.random() * 2.5;
          window.STORM_SANCTUARY_AUDIO.playPetSound("dog", "yip");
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
    if (this.alertTimer > 0) {
      this.alertTimer = Math.max(0, this.alertTimer - stepDt);
      if (this.alertTimer <= 0) this.alertStrength = 0;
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

    // Natural almond eyelid blink scheduler (with occasional double-blinks!)
    if (this.state === "sleeping" || this.idleState === "sleeping") {
      this.blinkAmt += (0.94 - this.blinkAmt) * Math.min(1, stepDt * 3.2);
      this.blinkPhase = -1;
    } else if (this.idleState === "drowsy") {
      this.blinkAmt += (0.58 - this.blinkAmt) * Math.min(1, stepDt * 2.5);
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

    // Rich species-specific autonomous idle animation engine (cycles naturally every 4-9s)
    const isRestingPose = (this.state === "lying" || this.state === "perched" || this.state === "sleeping") &&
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
              if (window.STORM_SANCTUARY_AUDIO && this.voiceCooldown <= 0) {
                this.voiceCooldown = 5.0;
                window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", Math.random() < 0.5 ? "chirp" : "whistle");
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
            // Cat behaviors: groom, stretch, sniff, kneading, alert_look, tail_play, drowsy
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

    // Smooth crossfade for dog tongue-out panting & cat paw-licking/grooming
    const isMovingNow = this._isWalkPoseActive();
    const wantTongue = !isMovingNow && this.species === "dog" && Boolean(this.tongueTex) &&
      (this.idleState === "tongue_pant" || (this.state === "petted" && this.happyLevel > 0.35));
    const wantGroom = !isMovingNow && this.species === "cat" && Boolean(this.groomTex) &&
      this.idleState === "grooming" && this.state !== "sleeping";
    if (wantTongue) {
      if (this.altMode !== "tongue") { this.altMode = "tongue"; this._applyPoseTexture(); }
      this.altTargetBlend = 1.0;
      this.exprSoundTimer -= stepDt;
      if (this.exprSoundTimer <= 0 && window.STORM_SANCTUARY_AUDIO) {
        this.exprSoundTimer = 2.2 + Math.random() * 1.4;
        window.STORM_SANCTUARY_AUDIO.playPetSound("dog", "pant");
      }
    } else if (wantGroom) {
      if (this.altMode !== "groom") { this.altMode = "groom"; this._applyPoseTexture(); }
      this.altTargetBlend = 1.0;
      this.exprSoundTimer -= stepDt;
      if (this.exprSoundTimer <= 0 && window.STORM_SANCTUARY_AUDIO) {
        this.exprSoundTimer = 2.4 + Math.random() * 1.4;
        window.STORM_SANCTUARY_AUDIO.playPetSound("cat", "groom");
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

    // Target head pose, tail wag & full-body expressive kinematics (strictly within safe headroom!)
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
        // Crouch anticipation then upward hop launch
        this.tgtSquashY = p < 0.55 ? -0.09 * Math.sin((p / 0.55) * Math.PI) : 0.08 * ((p - 0.55) / 0.45);
        tgtBounce = p < 0.5 ? -0.03 * p : 0.05 * ((p - 0.5) * 2.0);
        tgtRuffle = 0.85;
        this.tgtHeadLift = 0.025;
        this.tgtHeadTilt = -0.10 * this.walkDir;
        this.tgtHeadLookX = 0.020 * this.walkDir;
      } else {
        // Quadruped stand-up spring anticipation before turning to trot away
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

    if (this.species === "parrot") {
      if (this.state === "leaving") {
        if (this.dismissStage === "prepare") {
          this.animState = "dismiss_prepare";
          this.dismissTimer += stepDt;
          // Initial upward launch hop off perch before spreading wings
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
            this.x = nx;
            this.y = ny;
            this.z = nz;
            // Full opacity until completely past the camera frustum edge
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
          this.state = "perched";
          this.idleState = "head_bob";
          this.animState = "parrot_hop";
          this.idleTimer = 2.6;
          this.stateTimer = 7.5 + Math.random() * 7.5;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          // Smooth quadratic Bezier flight arc in front of all books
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
        }
        if (this.stateTimer <= 0 && !this.petCooldown) {
          if (this.perchPoints && this.perchPoints.length > 1 && Math.random() < 0.72) {
            this.flyToNextPerch();
          } else {
            this.state = (this.state === "perched" && Math.random() < 0.22) ? "sleeping" : "perched";
            this.animState = this.state === "sleeping" ? "sleep_deep" : "idle";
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
          // Strictly stay in front of all 3D shelf books (NEVER retreat backward in Z!)
          if (this.mode === "floor2d") {
            this.z = Math.max(-0.06, this.dismissStartZ);
          }
          const prevWalkPhase = this.walkPhase;
          this.walkPhase += stepDt * (this.species === "dog" ? 12.2 : 9.8);
          // Full opacity until completely past the camera frustum edge
          this.curOpacity = 1.0;
          this.shadowUniforms.uOpacity.value = this.baseShadowOpacity;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          // Trigger crisp paw tap strictly on EVERY stride phase zero-crossing (left/right strikes)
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
          this.targetX = this.pendingWalkTargetX;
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
          } else {
            this.state = Math.random() < 0.78 ? "lying" : "sleeping";
            this.idleState = this.state === "sleeping" ? "sleeping" : "relaxed";
            this.animState = this.state === "sleeping" ? "sleep_deep" : "idle";
            this.idleTimer = 2.8 + Math.random() * 2.4;
          }
          this.stateTimer = 5.5 + Math.random() * 6.0;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        }
      } else if (this.state === "entering" || this.state === "walking") {
        moving = 1;
        const isTrot = this.animState === "trot";
        const spd = isTrot ? baseSpeed * 1.24 : baseSpeed;
        const dx = this.targetX - this.x;
        // Smooth deceleration near destination
        const distLeft = Math.abs(dx);
        const decel = distLeft < 0.35 ? Math.max(0.45, distLeft / 0.35) : 1.0;
        if (distLeft <= spd * decel * stepDt * 1.25) {
          this.x = this.targetX;
          this.transitionStage = "sit_down";
          this.transitionTimer = 0;
          this.animState = "sit_down";
        } else {
          this.walkDir = dx >= 0 ? 1 : -1;
          this.x += this.walkDir * spd * decel * stepDt;
          if (this.mode === "floor2d") {
            this.z = Math.max(-0.06, this.bounds.z ?? -0.06);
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
            this.state = Math.random() < 0.35 ? "sleeping" : "lying";
            this.animState = this.state === "sleeping" ? "sleep_deep" : "idle";
            this.stateTimer = 9.0 + Math.random() * 8.0;
          } else if (this.state === "lying" && Math.random() < 0.28) {
            this.state = "sleeping";
            this.idleState = "sleeping";
            this.animState = "sleep_deep";
            this.stateTimer = 8.5 + Math.random() * 7.0;
          } else {
            const span = this.bounds.maxX - this.bounds.minX;
            const nextX = this.bounds.minX + Math.random() * span;
            if (Math.abs(nextX - this.x) < span * 0.16) {
              this.stateTimer = 6.5;
            } else {
              this.pendingWalkTargetX = nextX;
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

    // Integrate smooth monotonic phase accumulators in JS (0.26 Hz smooth cosine breathing for cats)
    const tailFreq = this.tailStyle === "wag" ? (3.2 + 5.2 * this.happyLevel + (this.idleState === "tail_play" || this.idleState === "play_bow" ? 2.6 : 0))
                   : (this.tailStyle === "bob" ? (1.8 + 1.8 * this.happyLevel) : (1.9 + 2.6 * this.happyLevel + (this.idleState === "tail_play" ? 1.5 : 0)));
    this.breathPhase += stepDt * (isDog ? 1.88 : (isParrot ? 2.38 : 1.6336));
    this.tailPhase += stepDt * tailFreq;
    this.happyPhase += stepDt * (3.2 + 1.8 * this.happyLevel);
    if (flying) {
      const prevWingPhase = this.wingPhase;
      this.wingPhase += stepDt * (this.animState === "dismiss_fly" ? 21.0 : 17.5);
      // Trigger layered aerodynamic wingbeat whoosh on EVERY wing downstroke until off-screen
      if (Math.floor((prevWingPhase + Math.PI * 0.5) / (Math.PI * 2)) !== Math.floor((this.wingPhase + Math.PI * 0.5) / (Math.PI * 2))) {
        this._playPetSfx("flutter");
      }
    }

    this.uniforms.uMoving.value += (moving - this.uniforms.uMoving.value) * Math.min(1, stepDt * 8);
    this.uniforms.uBreath.value = moving ? 0.3 : (this.state === "sleeping" ? 1.12 : 1.0);
    this.uniforms.uTailWag.value = (this.state === "sleeping" || this.idleState === "sleeping") ? 0.25 : 1.0;
    this._pushUniforms();
  }

  _clearParticles() {
    for (const p of this.particles) {
      this.particleGroup.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.particles = [];
  }

  getGroundingInfo() {
    return {
      species: this.species,
      breed: this.breedId,
      state: this.state,
      animState: this.animState,
      mode: this.mode,
      bottomWorldY: Number((this.group.position.y + this.mesh.position.y).toFixed(4)),
      groupY: Number(this.group.position.y.toFixed(4)),
      meshLocalY: Number(this.mesh.position.y.toFixed(4)),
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
      opacity: Number(this.curOpacity.toFixed(3)),
      targetX: Number(this.targetX.toFixed(3)),
      happy: Number(this.happyLevel.toFixed(2)),
      poseMode: this.uniforms.uPoseMode.value,
      headLift: Number(this.curHeadLift.toFixed(4)),
      headTilt: Number(this.curHeadTilt.toFixed(4)),
      blink: Number(this.blinkAmt.toFixed(3)),
      canBlink: this.canBlink,
      hasBlinkMap: Boolean(this.blinkTex),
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
      clawsV: Number(this.clawsV.toFixed(3)),
      restKey: this.resolvedKeys.rest,
      walkKey: this.resolvedKeys.walk,
      blinkKey: this.resolvedKeys.blink,
      tongueKey: this.resolvedKeys.tongue,
      groomKey: this.resolvedKeys.groom,
      visible: this.group.visible,
    };
  }

  dispose() {
    this._clearParticles();
    this.texCache.forEach((p) => p.then((tx) => tx && tx.dispose()));
    this.texCache.clear();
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
