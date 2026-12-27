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
]);

const BUILTIN_EXISTING_KEYS = new Set([
  "pet_cat_fluffy_groom",
  "pet_cat_fluffy_rest",
  "pet_cat_fluffy_walk",
  "pet_cat_sib_maine_blink",
  "pet_cat_sib_maine_groom",
  "pet_cat_sib_maine_rest",
  "pet_cat_siberian_blink",
  "pet_cat_siberian_desk",
  "pet_cat_siberian_groom",
  "pet_cat_siberian_rest",
  "pet_cat_sleek_groom",
  "pet_cat_sleek_rest",
  "pet_cat_sleek_walk",
  "pet_cat_tabby_blink",
  "pet_cat_tabby_desk",
  "pet_cat_tabby_groom",
  "pet_cat_tabby_rest",
  "pet_cat_tabby_walk",
  "pet_dog_corgi_blink",
  "pet_dog_corgi_rest",
  "pet_dog_corgi_tongue",
  "pet_dog_corgi_walk",
  "pet_dog_dachshund_rest",
  "pet_dog_dachshund_tongue",
  "pet_dog_dachshund_walk",
  "pet_dog_frenchie_rest",
  "pet_dog_frenchie_tongue",
  "pet_dog_frenchie_walk",
  "pet_dog_husky_rest",
  "pet_dog_husky_tongue",
  "pet_dog_husky_walk",
  "pet_dog_poodle_blink",
  "pet_dog_poodle_rest",
  "pet_dog_poodle_tongue",
  "pet_dog_poodle_walk",
  "pet_dog_retriever_rest",
  "pet_dog_retriever_tongue",
  "pet_dog_retriever_walk",
  "pet_parrot_budgie_perch",
  "pet_parrot_cockatiel_perch",
  "pet_parrot_fly",
  "pet_parrot_grey_perch",
  "pet_parrot_macaw_perch",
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
    { id: "siberian", nameKey: "sanc_breed_siberian", optPack: "pet_cat_siberian", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.78, walkFallback: "pet_cat_fluffy_walk" },
    { id: "siberian_mainecoon", nameKey: "sanc_breed_sib_maine", optPack: "pet_cat_sib_maine", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.88, walkFallback: "pet_cat_fluffy_walk" },
    { id: "ginger_tabby", nameKey: "sanc_breed_ginger", optPack: "pet_cat_tabby", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.70 },
    { id: "maine_coon", nameKey: "sanc_breed_maine", optPack: "pet_cat_mainecoon", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.90, walkFallback: "pet_cat_fluffy_walk" },
    { id: "british_blue", nameKey: "sanc_breed_british", optPack: "pet_cat_british", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.74, walkFallback: "pet_cat_fluffy_walk" },
    { id: "scottish_fold", nameKey: "sanc_breed_scottish", optPack: "pet_cat_scottish", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.68, walkFallback: "pet_cat_fluffy_walk" },
    { id: "siamese", nameKey: "sanc_breed_siamese", optPack: "pet_cat_sleek", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.62 },
    { id: "ragdoll", nameKey: "sanc_breed_ragdoll", optPack: "pet_cat_ragdoll", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.82, walkFallback: "pet_cat_fluffy_walk" },
    { id: "bengal", nameKey: "sanc_breed_bengal", optPack: "pet_cat_bengal", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.72, walkFallback: "pet_cat_tabby_walk" },
    { id: "russian_blue", nameKey: "sanc_breed_russian_blue", optPack: "pet_cat_russianblue", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.66, walkFallback: "pet_cat_sleek_walk" },
    { id: "persian", nameKey: "sanc_breed_persian", optPack: "pet_cat_persian", pack: "pet_cat_fluffy", tint: "", blend: 0.0, sizeScale: 0.72, walkFallback: "pet_cat_fluffy_walk" },
    { id: "sphynx", nameKey: "sanc_breed_sphynx", optPack: "pet_cat_sphynx", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.58, walkFallback: "pet_cat_sleek_walk" },
    { id: "black_cat", nameKey: "sanc_breed_black_cat", optPack: "pet_cat_black", pack: "pet_cat_sleek", tint: "", blend: 0.0, sizeScale: 0.68, walkFallback: "pet_cat_sleek_walk" },
    { id: "calico", nameKey: "sanc_breed_calico", optPack: "pet_cat_calico", pack: "pet_cat_tabby", tint: "", blend: 0.0, sizeScale: 0.68, walkFallback: "pet_cat_tabby_walk" },
  ],
  dog: [
    { id: "poodle", nameKey: "sanc_breed_poodle", optPack: "pet_dog_poodle", pack: "pet_dog_poodle", tint: "", blend: 0.0, sizeScale: 0.86 },
    { id: "corgi", nameKey: "sanc_breed_corgi", optPack: "pet_dog_corgi", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.70 },
    { id: "golden_retriever", nameKey: "sanc_breed_golden", optPack: "pet_dog_retriever", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.18 },
    { id: "husky", nameKey: "sanc_breed_husky", optPack: "pet_dog_husky", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.14 },
    { id: "dachshund", nameKey: "sanc_breed_dachshund", optPack: "pet_dog_dachshund", pack: "pet_dog_dachshund", tint: "", blend: 0.0, sizeScale: 0.56 },
    { id: "shiba_inu", nameKey: "sanc_breed_shiba", optPack: "pet_dog_shiba", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.80, walkFallback: "pet_dog_corgi_walk" },
    { id: "french_bulldog", nameKey: "sanc_breed_frenchie", optPack: "pet_dog_frenchie", pack: "pet_dog_frenchie", tint: "", blend: 0.0, sizeScale: 0.66 },
    { id: "german_shepherd", nameKey: "sanc_breed_shepherd", optPack: "pet_dog_shepherd", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.24, walkFallback: "pet_dog_husky_walk" },
    { id: "pomeranian", nameKey: "sanc_breed_pomeranian", optPack: "pet_dog_pomeranian", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.48, walkFallback: "pet_dog_corgi_walk" },
    { id: "samoyed", nameKey: "sanc_breed_samoyed", optPack: "pet_dog_samoyed", pack: "pet_dog_husky", tint: "", blend: 0.0, sizeScale: 1.12, walkFallback: "pet_dog_husky_walk" },
    { id: "labrador", nameKey: "sanc_breed_labrador", optPack: "pet_dog_labrador", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.16, walkFallback: "pet_dog_retriever_walk" },
    { id: "beagle", nameKey: "sanc_breed_beagle", optPack: "pet_dog_beagle", pack: "pet_dog_dachshund", tint: "", blend: 0.0, sizeScale: 0.72, walkFallback: "pet_dog_dachshund_walk" },
    { id: "yorkshire", nameKey: "sanc_breed_yorkshire", optPack: "pet_dog_yorkie", pack: "pet_dog_corgi", tint: "", blend: 0.0, sizeScale: 0.44, walkFallback: "pet_dog_corgi_walk" },
    { id: "dalmatian", nameKey: "sanc_breed_dalmatian", optPack: "pet_dog_dalmatian", pack: "pet_dog_retriever", tint: "", blend: 0.0, sizeScale: 1.12, walkFallback: "pet_dog_retriever_walk" },
  ],
  parrot: [
    { id: "macaw", nameKey: "sanc_breed_macaw", optPack: "pet_parrot_macaw_perch", pack: "pet_parrot_macaw_perch", tint: "", blend: 0.0, sizeScale: 0.62 },
    { id: "cockatiel", nameKey: "sanc_breed_cockatiel", optPack: "pet_parrot_cockatiel_perch", pack: "pet_parrot_cockatiel_perch", tint: "", blend: 0.0, sizeScale: 0.36 },
    { id: "budgie", nameKey: "sanc_breed_budgie", optPack: "pet_parrot_budgie_perch", pack: "pet_parrot_budgie_perch", tint: "", blend: 0.0, sizeScale: 0.28 },
    { id: "african_grey", nameKey: "sanc_breed_african_grey", optPack: "pet_parrot_grey_perch", pack: "pet_parrot_grey_perch", tint: "", blend: 0.0, sizeScale: 0.44 },
    { id: "cockatoo", nameKey: "sanc_breed_cockatoo", optPack: "pet_parrot_cockatoo_perch", pack: "pet_parrot_cockatoo_perch", tint: "", blend: 0.0, sizeScale: 0.52 },
    { id: "lovebird", nameKey: "sanc_breed_lovebird", optPack: "pet_parrot_lovebird_perch", pack: "pet_parrot_lovebird_perch", tint: "", blend: 0.0, sizeScale: 0.30 },
    { id: "amazon", nameKey: "sanc_breed_amazon", optPack: "pet_parrot_amazon_perch", pack: "pet_parrot_amazon_perch", tint: "", blend: 0.0, sizeScale: 0.46 },
    { id: "lorikeet", nameKey: "sanc_breed_lorikeet", optPack: "pet_parrot_lorikeet_perch", pack: "pet_parrot_lorikeet_perch", tint: "", blend: 0.0, sizeScale: 0.38 },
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
//   0.0 = rest_floor   (rigid head bone, ear flicks, hinged tail swish/wag, torso breath)
//   1.0 = walk_floor   (leg stride vy<0.32, subtle bob, tail wag, gentle head bob)
//   2.0 = rest_desk    (38-deg curled desk sleeping pose, rigid head lift/breath, tail swish)
//   3.0 = parrot_perch (claws 100% locked <= uClawsV+0.06, rigid head nod/tilt, tail bob)
//   4.0 = parrot_fly   (smooth wing flutter + flight bob)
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
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;
  float ux = uv.x;
  float vy = uv.y;
  float asp = max(0.28, uAspect);

  if (uPoseMode > 3.5) {
    // 4.0 = parrot_fly
    float wingSpan = smoothstep(0.18, 0.46, abs(ux - 0.5));
    float wingZone = wingSpan * smoothstep(0.28, 0.64, vy);
    float wingWave = sin(uWingPhase);
    pos.y += wingWave * 0.088 * wingZone;
    pos.x += cos(uWingPhase) * 0.018 * wingZone * sign(ux - 0.5);
    pos.y += wingWave * 0.016 * (1.0 - wingZone);
  } else {
    // Wide rigid head+ears bone mask (1.0 out to 1.15 -> ZERO ear-tip shearing or clipping!)
    vec2 hRad = max(uHeadRadius, vec2(0.24, 0.28));
    float hDist = length((uv - uHeadCenter) / hRad);
    float headLockLow = (uPoseMode > 2.5 && uPoseMode < 3.5)
      ? smoothstep(uClawsV + 0.05, uClawsV + 0.15, vy)
      : smoothstep(0.06, 0.20, vy);
    float headMask = (1.0 - smoothstep(1.12, 1.58, hDist)) * headLockLow;

    // Hinged tail projection along uTailPivot -> uTailTip
    vec2 tVec = uTailTip - uTailPivot;
    float tLen2 = max(0.0004, dot(tVec, tVec));
    float proj = clamp(dot(uv - uTailPivot, tVec) / tLen2, 0.0, 1.25);
    vec2 closest = uTailPivot + tVec * clamp(proj, 0.0, 1.0);
    float tDist = length(uv - closest);
    float tBaseRamp = smoothstep(0.04, 0.26, proj);
    float tailMask = (1.0 - smoothstep(uTailWidth * 0.55, uTailWidth * 1.18, tDist))
                   * tBaseRamp
                   * (1.0 - headMask);
    if (uPoseMode > 2.5 && uPoseMode < 3.5) {
      // Keep perch claws locked completely
      tailMask *= (1.0 - smoothstep(uClawsV - 0.02, uClawsV + 0.08, vy));
    }

    if (uPoseMode > 0.5 && uPoseMode < 1.5) {
      // 1.0 = walk_floor (side profile, head RIGHT, tail LEFT)
      float legMask = 1.0 - smoothstep(0.18, 0.32, vy);
      float frontBack = step(0.48, ux) * 2.0 - 1.0;
      float stride = sin(uWalkPhase + (frontBack > 0.0 ? 0.0 : 3.14159265)) * 0.048 * uMoving * legMask;
      pos.x += stride;
      pos.y += abs(sin(uWalkPhase)) * 0.026 * uMoving;

      vec2 tDir = normalize(vec2(tVec.x * asp, tVec.y));
      vec2 tPerp = vec2(-tDir.y, tDir.x);
      float wag = sin(uTailPhase) * max(0.022, uTailAmp * 1.35) * uTailWag * pow(proj, 1.2);
      pos.x += (tPerp.x * wag / asp) * tailMask * uBaseSize;
      pos.y += (tPerp.y * wag) * tailMask * uBaseSize;

      float bodyMask = (1.0 - headMask) * (1.0 - tailMask) * smoothstep(0.32, 0.72, vy);
      pos.y += sin(uBreathPhase) * 0.008 * uBreath * bodyMask;
    } else if (uPoseMode > 2.5 && uPoseMode < 3.5) {
      // 3.0 = parrot_perch: CLAWS 100% LOCKED
      float perchUpper = smoothstep(uClawsV + 0.06, uClawsV + 0.22, vy);
      float chestMask = perchUpper * (1.0 - headMask) * (1.0 - tailMask);
      pos.y += sin(uBreathPhase) * 0.011 * min(1.12, uBreath) * chestMask * uBaseSize;
      pos.x += sin(uBreathPhase) * 0.004 * min(1.12, uBreath) * chestMask * (ux - 0.5) * uBaseSize;

      // Rigid curious head lift + tilt around neck pivot
      vec2 rel = vec2((uv.x - uHeadPivot.x) * asp, uv.y - uHeadPivot.y);
      float ct = cos(uHeadTilt);
      float st = sin(uHeadTilt);
      vec2 rot = vec2(rel.x * ct - rel.y * st, rel.x * st + rel.y * ct);
      vec2 delta = rot - rel;
      pos.x += ((delta.x / asp) + (uHeadLookX / asp)) * headMask * uBaseSize;
      pos.y += (delta.y + uHeadLiftY + sin(uHappyPhase) * 0.014 * uPetHappy) * headMask * uBaseSize;

      // Parrot feather ruffle shake & rhythmic head-bob dance (claws remain locked!)
      float rufWave = sin(uRufflePhase * 3.0) * 0.016 * uRuffleAmt * perchUpper;
      pos.x += (rufWave / asp) * (ux - 0.5) * 2.2 * uBaseSize;
      pos.y += (abs(sin(uRufflePhase)) * 0.022 * uRuffleAmt + uBounceY) * perchUpper * uBaseSize;
      pos.x += (uBodyLeanX * 0.045 / asp) * perchUpper * uBaseSize;

      // Gentle tail bob below perch bar
      float tBob = sin(uTailPhase) * uTailAmp * pow(proj, 1.25) * uTailWag;
      pos.x += (tBob / asp) * tailMask * uBaseSize;
      pos.y += abs(tBob) * -0.15 * tailMask * uBaseSize;
    } else {
      // 0.0 = rest_floor and 2.0 = rest_desk
      // 1) Mid-torso breathing (strictly outside rigid head and tail)
      float torsoMask = (1.0 - headMask) * (1.0 - tailMask)
                      * smoothstep(0.16, 0.34, vy)
                      * (1.0 - smoothstep(0.76, 0.94, vy));
      float bw = sin(uBreathPhase);
      float bAmp = 0.014 * min(1.16, uBreath);
      float pantBounce = sin(uPantPhase) * 0.009 * uPantAmt;
      pos.y += (bw * bAmp + pantBounce) * torsoMask * uBaseSize;
      pos.x += (bw * (bAmp * 0.35 / asp) + sin(uGroomPhase) * 0.005 * uGroomAmt / asp) * torsoMask * (ux - 0.52) * uBaseSize;
      float purrWave = 0.5 + 0.5 * sin(uHappyPhase);
      pos.y += purrWave * 0.011 * uPetHappy * torsoMask * uBaseSize;

      // Expressive cat arch / dog play-bow stretch + happy bounce + gentle weight lean
      float upperMask = smoothstep(0.08, 0.30, vy);
      float archFactor = sin(clamp(ux, 0.0, 1.0) * 3.14159265);
      pos.y += uStretchAmt * 0.048 * archFactor * upperMask * uBaseSize;
      pos.x += uStretchAmt * (ux - 0.5) * 0.065 * upperMask * uBaseSize;
      pos.y += uBounceY * upperMask * uBaseSize;
      pos.x += (uBodyLeanX * 0.036 / asp) * upperMask * uBaseSize;
      pos.x += sin(uRufflePhase * 2.4) * 0.008 * uRuffleAmt * upperMask * uBaseSize;

      // 2) Hinged tail wag / swish (perpendicular to tailPivot -> tailTip in aspect space)
      vec2 tDir = normalize(vec2(tVec.x * asp, tVec.y));
      vec2 tPerp = vec2(-tDir.y, tDir.x);
      float tailSway = sin(uTailPhase) * uTailAmp * uTailWag * pow(proj, 1.05);
      pos.x += (tPerp.x * tailSway / asp) * tailMask * uBaseSize;
      pos.y += (tPerp.y * tailSway) * tailMask * uBaseSize;

      // 3) Rigid head lift / tilt / look around neck pivot (ZERO cheek distortion!)
      // Adds subtle rhythmic panting nod (dogs) and paw-licking sweep (cats)
      float gTilt = sin(uGroomPhase) * 0.055 * uGroomAmt;
      float gBobY = (0.5 - 0.5 * cos(uGroomPhase)) * -0.020 * uGroomAmt;
      float pNodY = sin(uPantPhase) * 0.008 * uPantAmt;
      vec2 rel = vec2((uv.x - uHeadPivot.x) * asp, uv.y - uHeadPivot.y);
      float totTilt = uHeadTilt + gTilt;
      float ct = cos(totTilt);
      float st = sin(totTilt);
      vec2 rot = vec2(rel.x * ct - rel.y * st, rel.x * st + rel.y * ct);
      vec2 delta = rot - rel;
      pos.x += ((delta.x / asp) + (uHeadLookX / asp)) * headMask * uBaseSize;
      pos.y += (delta.y + uHeadLiftY + gBobY + pNodY + purrWave * 0.008 * uPetHappy) * headMask * uBaseSize;

      // 4) Gentle non-folding ear-tip flicks (strictly outward/upward, zero inward pinch!)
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

// Tier 2 (fallback for non-hero breeds): Anatomical UV-pinch eyelid closure (ZERO cloned patch!)
vec3 applyUvPinchBlink(vec3 col, sampler2D tex, vec2 uv, vec2 eyeC, vec2 eyeR, float blink) {
  if (eyeC.x < 0.01 || blink < 0.015) return col;
  vec2 rad = max(eyeR, vec2(0.012));
  vec2 e = (uv - eyeC) / rad;
  float ed = length(vec2(e.x * 0.88, e.y * 0.96));
  if (ed > 1.24) return col;

  float seamY = -0.18 + 0.18 * e.x * e.x;
  float hMask = 1.0 - smoothstep(0.56, 1.12, abs(e.x));
  float vMask = 1.0 - smoothstep(0.65, 1.22, abs(e.y));
  float pinchMask = hMask * vMask;

  // Compress open iris vertically into seam while gently pulling real upper/lower fur inward
  float offsetFromSeam = e.y - seamY;
  float srcY = seamY + offsetFromSeam * (1.0 + blink * 2.15 * pinchMask);
  // Subtle natural lid curve pull from brow above
  float pull = blink * 0.42 * pinchMask * step(0.0, offsetFromSeam);
  vec2 warpedUv = vec2(uv.x, clamp(eyeC.y + (srcY + pull) * rad.y, 0.0, 1.0));
  vec3 pinched = sampleInBounds(tex, warpedUv).rgb;
  // Softly blend orbital deformation into real surrounding fur
  float soft = smoothstep(1.22, 0.42, ed);
  vec3 outCol = mix(col, pinched, soft * pinchMask);

  // Delicate, corner-feathered natural dark lash crease right at seamY when closing
  float creaseHalfW = max(0.06, 0.20 - 0.08 * blink);
  float crease = (1.0 - smoothstep(0.0, creaseHalfW, abs(e.y - seamY))) * hMask;
  float lashFade = smoothstep(0.32, 0.86, blink);
  return mix(outCol, outCol * 0.22 + vec3(0.03, 0.02, 0.02), crease * lashFade * 0.68);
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
      colA = applyUvPinchBlink(colA, uMap, restUv, uEyeL, uEyeSize, blinkAmt);
      colA = applyUvPinchBlink(colA, uMap, restUv, uEyeR, uEyeSize, blinkAmt);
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
    // 0.0 = floor2d wooden study floor shadow stretching LEFT away from fireplace!
    // Plane runs vertically slightly below paw baseline: y_uv=1.0 is back paw line, y_uv=0.0 is foreground
    float down = 1.0 - vUv.y;
    vec2 petUv = vec2((vUv.x - 0.5) * 1.38 + 0.5, down * 1.25);

    // Tight pitch-dark paw-floor contact line at down in [0..0.28]
    float pawAO = sampleBlurAlpha(vec2(petUv.x, 0.06 + down * 0.24), 0.024)
                * exp(-down * 5.2) * 0.86;

    // Flattened silhouette cast shadow stretching leftward away from right-side fireplace
    vec2 castUv = vec2(petUv.x - uLightSkew.x * down * 1.15, clamp(down * 0.95, 0.0, 1.0));
    float castSil = sampleBlurAlpha(castUv, 0.042) * exp(-down * 2.4) * 0.46;

    alpha = clamp(max(pawAO, castSil), 0.0, 0.90);
  }
  alpha *= uOpacity;
  if (alpha < 0.01) discard;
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
    this.bounds = Object.assign(
      {
        minX: -2.4,
        maxX: 2.4,
        baseY: this.mode === "desk3d" ? 0.0 : -1.6,
        z: -0.35,
        restZ: 0.0,
        exitOffset: 2.8,
        darkWoodFloor: true,
      },
      opts.bounds || {}
    );
    this._baseSize = opts.size || 1.48;
    this.size = this._baseSize;
    this.onGone = typeof opts.onGone === "function" ? opts.onGone : null;
    this.group = new THREE.Group();
    this.group.visible = false;

    this.texCache = new Map();
    this.meta = null;
    this.loader = new THREE.TextureLoader();

    // Real GLSL silhouette-projected contact shadow
    this.shadowUniforms = {
      uMap: { value: null },
      uAltMap: { value: null },
      uAltBlend: { value: 0.0 },
      uMode: { value: this.mode === "desk3d" ? 1.0 : 0.0 },
      uLightSkew: { value: new THREE.Vector2(this.mode === "desk3d" ? 0.14 : -0.34, this.mode === "desk3d" ? 0.44 : 0.0) },
      uOpacity: { value: 0.94 },
      uShadowColor: { value: new THREE.Color("#140c06") },
      uFlipX: { value: 1.0 },
    };
    this.shadowMat = new THREE.ShaderMaterial({
      vertexShader: PET_SHADOW_VERT,
      fragmentShader: PET_SHADOW_FRAG,
      uniforms: this.shadowUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this._baseSize, this._baseSize),
      this.shadowMat
    );
    this.contactShadowMesh.renderOrder = 1;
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
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.floorReflMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this._baseSize, this._baseSize * 0.55),
      this.reflMat
    );
    this.floorReflMesh.renderOrder = 2;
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
      uEyeL: { value: new THREE.Vector2(0.20, 0.70) },
      uEyeR: { value: new THREE.Vector2(0.32, 0.70) },
      uEyeSize: { value: new THREE.Vector2(0.032, 0.038) },
    };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PET_VERT,
      fragmentShader: PET_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 3;
    this.mesh.userData.isPet = true;
    this.group.add(this.mesh);

    // Floating heart & zzz particles
    this.heartTex = makeHeartTex();
    this.zzzTex = makeZzzTex();
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.group.add(this.particleGroup);

    // Core state
    this.enabled = false;
    this.species = "cat";
    this.breedId = "ginger_tabby";
    this.breedSizeScale = 0.70;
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
    this.pack = "pet_cat_tabby";
    this.resolvedKeys = { rest: "pet_cat_tabby_rest", walk: "pet_cat_tabby_walk", fly: null, blink: null, tongue: null, groom: null };
    this.hasDedicatedFlyTex = false;
    this.isFallbackNonParrot = false;
    this.clawsV = 0.30;
    this.canBlink = true;
    this.state = "gone"; // "gone" | "entering" | "walking" | "sitting" | "lying" | "sleeping" | "perched" | "petted" | "leaving"
    this.stateTimer = 0;

    // Rich autonomous idle animation state
    this.idleState = "relaxed"; // "relaxed" | "alert_look" | "tail_play" | "tongue_pant" | "grooming" | "drowsy" | "sleeping"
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
    this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : (this.bounds.z ?? -0.35);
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
    if (this.meta && this.meta.pets && typeof this.meta.pets === "object") {
      return Object.prototype.hasOwnProperty.call(this.meta.pets, key);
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
        walkKey: fallbackWalk,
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
    // Keep breed identity strictly consistent when walking (use own rest sprite with stride kinematics if no breed-exact walk plate!)
    const walkKey = this._hasAssetKey(`${basePack}_walk`) ? `${basePack}_walk` : restKey;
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

  setFloorBounds(nextBounds = {}) {
    if (typeof nextBounds.size === "number" && nextBounds.size > 0.1) {
      this.size = nextBounds.size;
    }
    const keys = ["minX", "maxX", "baseY", "z", "restZ", "exitOffset", "restX", "perchX", "perchY", "perchZ", "darkWoodFloor"];
    for (const k of keys) {
      if (nextBounds[k] !== undefined) {
        this.bounds[k] = nextBounds[k];
      }
    }
    if (typeof nextBounds.perchX === "number") this.perchAnchor.x = nextBounds.perchX;
    if (typeof nextBounds.perchY === "number") this.perchAnchor.barY = nextBounds.perchY;
    if (typeof nextBounds.perchZ === "number") this.perchAnchor.z = nextBounds.perchZ;

    if (this.species !== "parrot") {
      if (this.state === "lying" || this.state === "sleeping" || this.state === "sitting" || this.state === "petted") {
        if (typeof nextBounds.restX === "number") {
          this.x = nextBounds.restX;
        } else {
          this.x = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, this.x));
        }
        this.y = this.bounds.baseY;
        this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : (this.bounds.z ?? -0.35);
      } else {
        this.y = this.bounds.baseY;
        this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : (this.bounds.z ?? -0.35);
      }
    } else if (this.state === "perched" || this.state === "sleeping" || this.state === "petted") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.perchAnchor.z;
    }

    this._layoutShadows();
    this._applyPoseTexture();
    this._syncPosition();
  }

  setPerchAnchor(x, barY, z) {
    if (typeof x === "number") { this.perchAnchor.x = x; this.bounds.perchX = x; }
    if (typeof barY === "number") { this.perchAnchor.barY = barY; this.bounds.perchY = barY; }
    if (typeof z === "number") { this.perchAnchor.z = z; this.bounds.perchZ = z; }
    if (this.species === "parrot" && this.state !== "entering" && this.state !== "leaving") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.perchAnchor.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  setPerchPoints(points = []) {
    if (!Array.isArray(points) || !points.length) {
      this.perchPoints = [];
      return;
    }
    this.perchPoints = points.map((pt, idx) => ({
      id: pt.id || `perch_${idx}`,
      x: Number(pt.x) || 0,
      barY: Number(pt.barY ?? pt.y) || 0,
      z: Number(pt.z) ?? this.perchAnchor.z,
    }));
    if (this.activePerchIdx >= this.perchPoints.length) this.activePerchIdx = 0;
    const cur = this.perchPoints[this.activePerchIdx];
    if (cur && this.species === "parrot" && this.state !== "flying" && this.state !== "entering" && this.state !== "leaving") {
      this.perchAnchor = { x: cur.x, barY: cur.barY, z: cur.z };
      this.x = cur.x;
      this.y = cur.barY;
      this.z = cur.z;
      this._syncPosition();
      this._applyPoseTexture();
    }
  }

  flyToNextPerch(preferredIdx = -1) {
    if (this.species !== "parrot" || !this.perchPoints || this.perchPoints.length < 2) return false;
    if (this.state === "gone" || this.state === "leaving") return false;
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
    this.flightArc = {
      sx: this.x, sy: this.y, sz: this.z,
      ex: dst.x, ey: dst.barY, ez: dst.z,
      cx: (this.x + dst.x) * 0.5, cy: apexY, cz: (this.z + dst.z) * 0.5,
      t: 0, dur, targetIdx: nextIdx,
    };
    this.walkDir = dst.x >= this.x ? 1 : -1;
    this.state = "flying";
    this.idleState = "relaxed";
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", "flutter");
    }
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

  _layoutShadows() {
    const s = (this.size * (this.breedSizeScale || 1.0)) / this._baseSize;
    if (this.mode === "desk3d") {
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      this.contactShadowMesh.position.set(0.02 * s, 0.0025, 0.02 * s);
      this.floorReflMesh.visible = false;
      this.shadowUniforms.uMode.value = 1.0;
      this.shadowUniforms.uLightSkew.value.set(0.14, 0.44);
    } else {
      this.contactShadowMesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.position.set(-0.04 * s, -0.08 * s, -0.020);
      this.floorReflMesh.position.set(0, -0.25 * s, -0.015);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && this.species !== "parrot";
      this.shadowUniforms.uMode.value = 0.0;
      this.shadowUniforms.uLightSkew.value.set(-0.34, 0.0);
    }
  }

  _loadTex(key) {
    let file = key;
    if (!/\.(png|webp|jpg|jpeg)$/i.test(file)) {
      file = BUILTIN_WEBP_KEYS.has(key) ? `${key}.webp` : `${key}.png`;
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
    const isMoving = this.state === "entering" || this.state === "walking" || this.state === "flying" || this.state === "leaving";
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
    } else {
      this.canBlink = !key || !key.endsWith("_desk");
      this.uniforms.uCanBlink.value = this.canBlink ? 1.0 : 0.0;
      this.tailStyle = this.species === "dog" ? "wag" : (this.species === "parrot" ? "bob" : "swish");
    }

    if (this.species === "parrot") {
      if (pm && typeof pm.claws_v === "number" && pm.claws_v > 0.0 && pm.claws_v < 0.85) {
        this.clawsV = pm.claws_v;
      } else if (this.isFallbackNonParrot) {
        this.clawsV = 0.06;
      } else {
        this.clawsV = 0.30;
      }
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
    if (this.species === "parrot") {
      this.x = this.perchAnchor.x;
      this.y = this.perchAnchor.barY;
      this.z = this.perchAnchor.z;
      this.state = "perched";
      this.stateTimer = 8.0 + Math.random() * 8.0;
    } else {
      const defaultRestX = typeof this.bounds.restX === "number"
        ? this.bounds.restX
        : (this.bounds.minX + this.bounds.maxX) * 0.5;
      this.x = typeof startX === "number" ? startX : defaultRestX;
      this.y = this.bounds.baseY;
      this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : (this.bounds.z ?? -0.35);
      this.state = "lying";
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
    if (this.species === "parrot") {
      this.walkDir = Math.random() < 0.5 ? 1 : -1;
      this.x = this.perchAnchor.x - this.walkDir * 2.6;
      this.y = this.perchAnchor.barY + 1.45;
      this.z = this.perchAnchor.z;
      this.targetX = this.perchAnchor.x;
      this.targetY = this.perchAnchor.barY;
      this.state = "entering";
      this.stateTimer = 0;
      this.group.visible = true;
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      this._syncPosition();
      if (window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", "flutter");
      }
      return;
    }

    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    if (this.mode === "desk3d") {
      this.walkDir = -1;
      this.x = this.bounds.maxX + 1.1;
      this.targetX = typeof this.bounds.restX === "number" ? this.bounds.restX : mid;
    } else {
      this.walkDir = Math.random() < 0.5 ? 1 : -1;
      this.x = this.walkDir > 0 ? this.bounds.minX - 0.9 : this.bounds.maxX + 0.9;
      this.targetX = typeof this.bounds.restX === "number"
        ? this.bounds.restX
        : (mid + (Math.random() - 0.5) * (this.bounds.maxX - this.bounds.minX) * 0.4);
    }
    this.y = this.bounds.baseY;
    this.targetY = this.bounds.baseY;
    this.z = this.mode === "desk3d" ? (this.bounds.restZ ?? this.bounds.z ?? 0.0) : (this.bounds.z ?? -0.35);
    this.state = "entering";
    this.stateTimer = 0;
    this.group.visible = true;
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    this._syncPosition();
  }

  dismiss() {
    this.enabled = false;
    this.forcedBehavior = null;
    if (this.state === "gone" || !this.group.visible) {
      this.state = "gone";
      this.group.visible = false;
      if (this.onGone) this.onGone();
      return;
    }
    this.happyLevel = Math.max(0, this.happyLevel - 0.3);
    this.stateTimer = 0;

    if (this.species === "parrot") {
      this.walkDir = this.x >= 0 ? 1 : -1;
      this.targetX = this.perchAnchor.x + this.walkDir * (this.bounds.exitOffset + 2.2);
      this.targetY = this.perchAnchor.barY + 2.15;
      this.state = "leaving";
      this._syncMetaMetrics(this._currentTexKey());
      this._applyPoseTexture();
      if (window.STORM_SANCTUARY_AUDIO) {
        window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", "flutter");
      }
      return;
    }

    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    if (this.mode === "desk3d") {
      this.walkDir = 1;
      this.targetX = this.bounds.maxX + this.bounds.exitOffset;
    } else {
      this.walkDir = this.x >= mid ? 1 : -1;
      this.targetX = this.walkDir > 0 ? this.bounds.maxX + this.bounds.exitOffset : this.bounds.minX - this.bounds.exitOffset;
    }
    this.targetY = this.bounds.baseY;
    this.state = "leaving";
    this._syncMetaMetrics(this._currentTexKey());
    this._applyPoseTexture();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playPetSound(this.species, "paw");
    }
  }

  _computePoseMode() {
    const isMoving = this.state === "entering" || this.state === "walking" || this.state === "flying" || this.state === "leaving";
    if (this.species === "parrot") {
      return isMoving ? 4.0 : 3.0;
    }
    if (isMoving) return 1.0;
    return this.mode === "desk3d" ? 2.0 : 0.0;
  }

  _applyPoseTexture() {
    const isMoving = this.state === "entering" || this.state === "walking" || this.state === "flying" || this.state === "leaving";
    const poseMode = this._computePoseMode();
    this.uniforms.uPoseMode.value = poseMode;

    const tx = this.species === "parrot"
      ? (isMoving && this.flyTex ? this.flyTex : this.restTex)
      : (isMoving ? this.walkTex : this.restTex);

    const effSize = this.size * (this.breedSizeScale || 1.0);
    const sizeScale = effSize / this._baseSize;
    let restAspect = 1.0;
    if (tx) {
      this.uniforms.uMap.value = tx;
      this.shadowUniforms.uMap.value = tx;
      this.reflUniforms.uMap.value = tx;
      const img = tx.image;
      const aspect = img && img.width && img.height ? img.width / img.height : 1.0;
      restAspect = Math.max(0.28, Math.min(1.90, aspect));
    }
    const altTex = !isMoving
      ? (this.altMode === "tongue" ? this.tongueTex : (this.altMode === "groom" ? this.groomTex : null))
      : null;
    let altAspect = restAspect;
    if (altTex && altTex.image && altTex.image.width && altTex.image.height) {
      altAspect = Math.max(0.28, Math.min(1.90, altTex.image.width / altTex.image.height));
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
        this.mesh.position.y = 0.0;
        this.mesh.rotation.set(0, 0, this.hasDedicatedFlyTex ? -0.06 * this.walkDir : -0.18 * this.walkDir);
        this.contactShadowMesh.visible = false;
        this.floorReflMesh.visible = false;
      } else {
        this.mesh.position.y = -this.clawsV * effSize;
        this.mesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.visible = true;
        this.floorReflMesh.visible = false;
        this.contactShadowMesh.rotation.set(0, 0, 0);
        this.contactShadowMesh.position.set(0, -0.015 * sizeScale, -0.015);
        this.contactShadowMesh.scale.set(0.32 * sizeScale, 0.16 * sizeScale, 1.0);
      }
      this._setFlipX(isMoving ? (this.walkDir >= 0 ? 1.0 : -1.0) : 1.0);
      return;
    }

    this.mesh.position.y = 0.0;
    this.contactShadowMesh.visible = Boolean(tx);
    if (this.mode === "desk3d") {
      this.mesh.rotation.set(isMoving ? -0.12 : -0.34, 0, 0);
      this.contactShadowMesh.rotation.set(-Math.PI * 0.5, 0, 0);
      this.contactShadowMesh.position.set(0.02 * sizeScale, 0.0025, 0.04 * sizeScale);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.42, sizeScale * (isMoving ? 0.96 : 1.18), 1.0);
      this.floorReflMesh.visible = false;
    } else {
      this.mesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.rotation.set(0, 0, 0);
      this.contactShadowMesh.position.set(-0.08 * sizeScale, -0.04 * sizeScale, -0.022);
      this.contactShadowMesh.scale.set(aspectScale * sizeScale * 1.42, sizeScale * 0.42, 1.0);
      this.floorReflMesh.visible = Boolean(this.bounds.darkWoodFloor) && Boolean(tx) && !isMoving;
      this.floorReflMesh.position.set(0, -0.19 * sizeScale, -0.016);
      this.floorReflMesh.scale.set(aspectScale * sizeScale, 0.68 * sizeScale, 1.0);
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
    if (typeof opts.shadowOpacity === "number") this.shadowUniforms.uOpacity.value = opts.shadowOpacity;
    if (typeof opts.reflOpacity === "number") this.reflUniforms.uOpacity.value = opts.reflOpacity;
  }

  hitTest(raycaster) {
    if (!this.group.visible || this.state === "gone" || this.state === "leaving") return false;
    const hits = raycaster.intersectObject(this.mesh, false);
    if (!hits.length) return false;
    const uv = hits[0].uv;
    if (!uv) return true;
    return uv.x > 0.08 && uv.x < 0.92 && uv.y > 0.08 && uv.y < 0.92;
  }

  stroke(dt = 0.016) {
    if (this.state === "gone" || this.state === "leaving") return;
    this.forcedBehavior = null;
    this.happyLevel = Math.min(1.0, this.happyLevel + dt * 2.8);
    this.petCooldown = 1.05;
    if (this.state === "walking" || this.state === "entering") {
      this.state = "petted";
      this._applyPoseTexture();
    } else if (this.state !== "petted") {
      this.state = "petted";
    }
    this.idleState = "tail_play";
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
      depthWrite: false,
      opacity: 0.96,
    });
    const sp = new THREE.Sprite(mat);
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
      depthWrite: false,
      opacity: 0.95,
    });
    const sp = new THREE.Sprite(mat);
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
        this.idleTimer = 3.6 + Math.random() * 3.0;
        this.stateTimer = 6.0 + Math.random() * 6.0;
      }
    }

    // Rich species-specific autonomous idle animation engine
    const isRestingPose = (this.state === "lying" || this.state === "perched" || this.state === "sleeping");
    if (isRestingPose && !this.petCooldown) {
      this.idleTimer -= stepDt;
      if (this.idleTimer <= 0) {
        const r = Math.random();
        if (this.idleState === "relaxed") {
          if (this.species === "parrot") {
            if (r < 0.24) { this.idleState = "head_bob"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else if (r < 0.46) { this.idleState = "feather_ruffle"; this.idleTimer = 2.6 + Math.random() * 1.8; }
            else if (r < 0.66) { this.idleState = "perch_hop"; this.idleTimer = 2.0 + Math.random() * 1.6; }
            else if (r < 0.84) {
              this.idleState = "alert_look"; this.idleTimer = 3.2 + Math.random() * 2.4;
              if (window.STORM_SANCTUARY_AUDIO && this.voiceCooldown <= 0) {
                this.voiceCooldown = 5.0;
                window.STORM_SANCTUARY_AUDIO.playPetSound("parrot", Math.random() < 0.5 ? "chirp" : "whistle");
              }
            }
            else { this.idleState = "drowsy"; this.idleTimer = 4.0 + Math.random() * 3.0; }
          } else if (this.species === "dog") {
            if (this.tongueTex && r < 0.22) { this.idleState = "tongue_pant"; this.idleTimer = 4.2 + Math.random() * 2.6; }
            else if (r < 0.38) { this.idleState = "stretching"; this.idleTimer = 2.8 + Math.random() * 1.5; }
            else if (r < 0.54) { this.idleState = "excited_hop"; this.idleTimer = 2.4 + Math.random() * 1.6; }
            else if (r < 0.72) { this.idleState = "alert_look"; this.idleTimer = 3.4 + Math.random() * 2.4; }
            else if (r < 0.86) { this.idleState = "tail_play"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else { this.idleState = "drowsy"; this.idleTimer = 4.5 + Math.random() * 3.0; }
          } else {
            // Cat behaviors: stretch, grooming, kneading, curious_sniff, alert_look, tail_play, drowsy
            if (this.groomTex && r < 0.20) { this.idleState = "grooming"; this.idleTimer = 4.6 + Math.random() * 2.6; }
            else if (r < 0.38) { this.idleState = "stretching"; this.idleTimer = 3.0 + Math.random() * 1.6; }
            else if (r < 0.54) { this.idleState = "kneading"; this.idleTimer = 3.2 + Math.random() * 2.0; }
            else if (r < 0.72) { this.idleState = "alert_look"; this.idleTimer = 3.2 + Math.random() * 2.4; }
            else if (r < 0.86) { this.idleState = "tail_play"; this.idleTimer = 3.2 + Math.random() * 2.2; }
            else { this.idleState = "drowsy"; this.idleTimer = 4.2 + Math.random() * 3.0; }
          }
        } else {
          this.idleState = "relaxed";
          this.idleTimer = 2.4 + Math.random() * 3.0;
        }
      }
    }

    // Smooth crossfade for dog tongue-out panting & cat paw-licking/grooming
    const isMovingNow = this.state === "entering" || this.state === "walking" || this.state === "leaving";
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
    const blendEase = 1.0 - Math.exp(-stepDt * 9.5); // ~0.28s crossfade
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
    if (this.groomAmt > 0.01) this.groomPhase += stepDt * 11.6; // ~1.85 Hz paw lick cycle

    // Target head pose, tail wag & full-body expressive kinematics (headLift safely bounded inside 18% top headroom!)
    const isDog = this.species === "dog";
    const isParrot = this.species === "parrot";
    this.tgtStretch = 0.0;
    this.tgtBodyLeanX = this.cursorNdcX * 0.16 * this.cursorNear;
    let tgtBounce = 0.0;
    let tgtRuffle = 0.0;
    if (this.state === "petted") {
      this.tgtHeadLift = 0.018 + this.happyLevel * 0.012;
      this.tgtHeadTilt = -0.068 * this.happyLevel + Math.sin(this.happyPhase * 0.65) * 0.030;
      this.tgtHeadLookX = this.cursorNdcX * 0.018;
      this.tgtTailAmp = isDog ? 0.115 : (isParrot ? 0.042 : 0.084);
      tgtBounce = isDog ? Math.abs(Math.sin(this.happyPhase * 1.3)) * 0.034 * this.happyLevel : Math.sin(this.happyPhase * 0.8) * 0.010 * this.happyLevel;
      this.tgtBodyLeanX = Math.sin(this.happyPhase * 0.6) * 0.22 * this.happyLevel;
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
      this.tgtBodyLeanX = Math.sin(this.happyPhase * 1.3) * 0.52;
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
    this.curBounceY += (tgtBounce - this.curBounceY) * (1.0 - Math.exp(-stepDt * 12.0));
    this.curRuffleAmt += (tgtRuffle - this.curRuffleAmt) * (1.0 - Math.exp(-stepDt * 6.5));
    this.curBodyLeanX += (this.tgtBodyLeanX - this.curBodyLeanX) * (1.0 - Math.exp(-stepDt * 5.0));
    this.rufflePhase += stepDt * (tgtRuffle > 0.1 ? 10.5 : 3.0);

    // State machine locomotion
    let moving = 0;
    let flying = 0;

    if (this.species === "parrot") {
      if (this.state === "flying" && this.flightArc) {
        moving = 1;
        flying = 1;
        const fa = this.flightArc;
        fa.t += stepDt / fa.dur;
        if (fa.t >= 1.0) {
          this.activePerchIdx = fa.targetIdx;
          this.perchAnchor = { x: fa.ex, barY: fa.ey, z: fa.ez };
          this.x = fa.ex;
          this.y = fa.ey;
          this.z = fa.ez;
          this.flightArc = null;
          this.state = "perched";
          this.idleState = "head_bob";
          this.idleTimer = 2.6;
          this.stateTimer = 7.5 + Math.random() * 7.5;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          // Smooth quadratic Bezier flight arc with easing
          const u = fa.t;
          const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          const inv = 1 - e;
          const nx = inv * inv * fa.sx + 2 * inv * e * fa.cx + e * e * fa.ex;
          const ny = inv * inv * fa.sy + 2 * inv * e * fa.cy + e * e * fa.ey;
          const nz = inv * inv * fa.sz + 2 * inv * e * fa.cz + e * e * fa.ez;
          if (Math.abs(nx - this.x) > 0.001) this.walkDir = nx >= this.x ? 1 : -1;
          this.x = nx;
          this.y = ny;
          this.z = nz;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        }
        this._syncPosition();
      } else if (this.state === "entering" || this.state === "leaving") {
        moving = 1;
        flying = 1;
        const speed = this.state === "leaving" ? 2.15 : 1.75;
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= speed * stepDt * 1.25) {
          this.x = this.targetX;
          this.y = this.targetY;
          if (this.state === "leaving") {
            this.state = "gone";
            this.group.visible = false;
            this._clearParticles();
            if (this.onGone) this.onGone();
            return;
          }
          this.state = "perched";
          this.stateTimer = 7.0 + Math.random() * 6.5;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          this.walkDir = dx >= 0 ? 1 : -1;
          this.x += (dx / dist) * speed * stepDt;
          this.y += (dy / dist) * speed * stepDt;
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
        }
        this._syncPosition();
      } else if (this.state === "perched" || this.state === "sleeping") {
        this.stateTimer -= stepDt;
        if (this.state === "sleeping" || this.idleState === "sleeping") {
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
            this.stateTimer = 6.5 + Math.random() * 6.0;
          }
        }
      }
    } else {
      const walkSpeed = this.species === "dog" ? 1.02 : 0.74;
      if (this.state === "entering" || this.state === "walking" || this.state === "leaving") {
        moving = 1;
        const spd = this.state === "leaving" ? walkSpeed * 1.18 : walkSpeed;
        const dx = this.targetX - this.x;
        if (Math.abs(dx) <= spd * stepDt * 1.2) {
          this.x = this.targetX;
          if (this.state === "leaving") {
            this.state = "gone";
            this.group.visible = false;
            this._clearParticles();
            if (this.onGone) this.onGone();
            return;
          }
          this.state = Math.random() < 0.78 ? "lying" : "sleeping";
          this.idleState = this.state === "sleeping" ? "sleeping" : "relaxed";
          this.stateTimer = 5.5 + Math.random() * 6.0;
          this._syncMetaMetrics(this._currentTexKey());
          this._applyPoseTexture();
        } else {
          this.walkDir = dx >= 0 ? 1 : -1;
          this.x += this.walkDir * spd * stepDt;
          this.walkPhase += stepDt * (this.species === "dog" ? 9.5 : 7.2);
          this._setFlipX(this.walkDir >= 0 ? 1.0 : -1.0);
          if (window.STORM_SANCTUARY_AUDIO && Math.sin(this.walkPhase) > 0.96) {
            window.STORM_SANCTUARY_AUDIO.playPetSound(this.species, "paw");
          }
        }
        this._syncPosition();
      } else if (this.state === "lying" || this.state === "sleeping") {
        this.stateTimer -= stepDt;
        if (this.state === "sleeping" || this.idleState === "sleeping") {
          this.zzzTimer -= stepDt;
          if (this.zzzTimer <= 0) {
            this.zzzTimer = 1.9 + Math.random() * 1.1;
            this._spawnParticle("zzz");
          }
        }
        if (this.stateTimer <= 0 && !this.petCooldown) {
          if (this.mode === "desk3d") {
            this.state = Math.random() < 0.35 ? "sleeping" : "lying";
            this.stateTimer = 9.0 + Math.random() * 8.0;
          } else if (this.state === "lying" && Math.random() < 0.32) {
            this.state = "sleeping";
            this.idleState = "sleeping";
            this.stateTimer = 8.5 + Math.random() * 7.0;
          } else {
            const span = this.bounds.maxX - this.bounds.minX;
            this.targetX = this.bounds.minX + Math.random() * span;
            if (Math.abs(this.targetX - this.x) < span * 0.16) {
              this.stateTimer = 6.5;
            } else {
              this.walkDir = this.targetX >= this.x ? 1 : -1;
              this.state = "walking";
              this._syncMetaMetrics(this._currentTexKey());
              this._applyPoseTexture();
            }
          }
        }
      }
    }

    // Integrate smooth monotonic phase accumulators in JS
    const tailFreq = this.tailStyle === "wag" ? (3.2 + 5.2 * this.happyLevel + (this.idleState === "tail_play" ? 2.4 : 0))
                   : (this.tailStyle === "bob" ? (1.8 + 1.8 * this.happyLevel) : (1.9 + 2.6 * this.happyLevel + (this.idleState === "tail_play" ? 1.5 : 0)));
    this.breathPhase += stepDt * (isDog ? 2.0 : (isParrot ? 2.6 : 1.55));
    this.tailPhase += stepDt * tailFreq;
    this.happyPhase += stepDt * (3.2 + 1.8 * this.happyLevel);
    if (flying) this.wingPhase += stepDt * 16.0;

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
      idleState: this.idleState,
      species: this.species,
      breed: this.breedId,
      mode: this.mode,
      x: Number(this.x.toFixed(3)),
      y: Number(this.y.toFixed(3)),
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
