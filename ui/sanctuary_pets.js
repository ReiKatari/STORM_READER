/* STORM READER - PC-Only Photorealistic Animated Living Pets Module (Stage 4)
 * 6 cat breeds + 6 dog breeds on studio-photographic chroma-matted plates
 * + GLSL stride/breath/tail/ear/blink/petting-arch animation
 * + Autonomous life cycle AI + guaranteed animated walk-away on remove!
 */
import * as THREE from "/vendor/three.module.min.js";

export const PET_BREEDS = {
  cat: [
    { id: "ginger_tabby", nameKey: "sanc_breed_ginger", pack: "pet_cat_tabby", tint: "", blend: 0.0 },
    { id: "british_blue", nameKey: "sanc_breed_british", pack: "pet_cat_fluffy", tint: "#7a8698", blend: 0.36 },
    { id: "maine_coon", nameKey: "sanc_breed_maine", pack: "pet_cat_fluffy", tint: "#8c694a", blend: 0.34 },
    { id: "siamese", nameKey: "sanc_breed_siamese", pack: "pet_cat_sleek", tint: "", blend: 0.0 },
    { id: "black_cat", nameKey: "sanc_breed_black_cat", pack: "pet_cat_sleek", tint: "#1a1b24", blend: 0.80 },
    { id: "calico", nameKey: "sanc_breed_calico", pack: "pet_cat_tabby", tint: "#d2b494", blend: 0.28 },
  ],
  dog: [
    { id: "corgi", nameKey: "sanc_breed_corgi", pack: "pet_dog_corgi", tint: "", blend: 0.0 },
    { id: "golden_retriever", nameKey: "sanc_breed_golden", pack: "pet_dog_retriever", tint: "", blend: 0.0 },
    { id: "husky", nameKey: "sanc_breed_husky", pack: "pet_dog_husky", tint: "", blend: 0.0 },
    { id: "dachshund", nameKey: "sanc_breed_dachshund", pack: "pet_dog_dachshund", tint: "", blend: 0.0 },
    { id: "shiba_inu", nameKey: "sanc_breed_shiba", pack: "pet_dog_corgi", tint: "#cf7d3e", blend: 0.38 },
    { id: "french_bulldog", nameKey: "sanc_breed_frenchie", pack: "pet_dog_frenchie", tint: "", blend: 0.0 },
  ],
};

export function findBreedDef(species, breedId) {
  const sp = species === "dog" ? "dog" : "cat";
  const list = PET_BREEDS[sp];
  return list.find((b) => b.id === breedId) || list[0];
}

const PET_VERT = `
uniform float uTime;
uniform float uBreath;
uniform float uWalkPhase;
uniform float uMoving;
uniform float uTailWag;
uniform float uPetHappy;
uniform float uFlipX;
uniform float uIsDog;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 pos = position;
  float ux = uv.x;
  float vy = uv.y;

  // Breathing rise across ribcage & belly when resting/sleeping
  float ribMask = smoothstep(0.18, 0.52, vy) * (1.0 - smoothstep(0.76, 0.96, vy))
                * smoothstep(0.18, 0.45, ux) * (1.0 - smoothstep(0.72, 0.95, ux));
  pos.y += sin(uTime * (uIsDog > 0.5 ? 2.1 : 1.55)) * 0.022 * uBreath * ribMask;
  pos.x += sin(uTime * (uIsDog > 0.5 ? 2.1 : 1.55)) * 0.010 * uBreath * ribMask * (ux - 0.5);

  // Subtle walking leg stride & gentle spine bob when walking/entering/leaving
  float legMask = (1.0 - smoothstep(0.22, 0.44, vy));
  float frontBack = step(0.48, ux) * 2.0 - 1.0;
  float stride = sin(uWalkPhase + (frontBack > 0.0 ? 0.0 : 3.14159)) * 0.055 * uMoving * legMask;
  pos.x += stride;
  pos.y += abs(sin(uWalkPhase)) * 0.032 * uMoving;

  // Tail wag / gentle sway along tail region (left edge in right-facing profile)
  float tailRegion = (1.0 - smoothstep(0.06, 0.30, ux)) * smoothstep(0.25, 0.72, vy);
  float tailRate = mix(2.2, 8.8, uPetHappy);
  float tailAmp = mix(0.024, 0.068, uPetHappy) * uTailWag;
  pos.y += sin(uTime * tailRate) * tailAmp * tailRegion;
  pos.x += cos(uTime * tailRate * 0.85) * tailAmp * 0.5 * tailRegion;

  // Subtle ear twitch near top-right head region
  float earTwitch = pow(max(0.0, sin(uTime * 0.75 + 1.3)), 18.0);
  float earMask = smoothstep(0.55, 0.82, ux) * smoothstep(0.70, 0.96, vy);
  pos.x += sin(uTime * 34.0) * 0.016 * earTwitch * earMask;

  // Happy upward arch when petted by mouse
  float archMask = smoothstep(0.25, 0.65, ux) * (1.0 - smoothstep(0.75, 0.98, ux)) * smoothstep(0.28, 0.85, vy);
  pos.y += uPetHappy * 0.048 * archMask;

  // Flip X horizontally for walk direction (source walk sprites face RIGHT!)
  if (uFlipX < 0.0) {
    pos.x = -pos.x;
  }

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const PET_FRAG = `
uniform sampler2D uMap;
uniform vec3 uCoatTint;
uniform float uTintBlend;
uniform float uOpacity;
uniform float uLightGain;
uniform vec3 uFireColor;
uniform float uFireAmt;
uniform vec3 uWinColor;
uniform float uWinAmt;
uniform float uBlink;
uniform float uPetHappy;
uniform vec2 uEyeUv;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.04) discard;
  vec3 col = tex.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));

  // Coat tint preserves dark glossy eyes, pupils, nose, and bright white catchlights!
  if (uTintBlend > 0.01) {
    float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
    float eyePreserve = smoothstep(0.06, 0.18, lum) * (1.0 - smoothstep(0.78, 0.96, lum));
    float mask = eyePreserve * (1.0 - smoothstep(0.45, 0.85, sat) * 0.25);
    vec3 tinted = mix(vec3(lum) * uCoatTint * 1.45, col * (uCoatTint * 1.35 + vec3(0.22)), 0.45);
    col = mix(col, clamp(tinted, 0.0, 1.0), uTintBlend * mask);
  }

  // Gentle blinking / cozy closed-eye squint when sleeping or petted
  float eyeDist = length((vUv - uEyeUv) * vec2(1.0, 1.8));
  float blinkAmt = max(uBlink, uPetHappy * 0.55);
  if (blinkAmt > 0.05 && eyeDist < 0.075) {
    float lid = (1.0 - smoothstep(0.015, 0.065, eyeDist)) * blinkAmt * 0.45;
    col = mix(col, col * vec3(0.42, 0.36, 0.34), lid);
  }

  // Dynamic room lighting harmonization (warm hearth right, cool/warm window left)
  float rightW = smoothstep(0.15, 0.95, vUv.x);
  float leftW = 1.0 - rightW;
  vec3 roomEnv = vec3(uLightGain * 0.86)
    + uFireColor * (uFireAmt * (0.28 + 0.55 * rightW))
    + uWinColor * (uWinAmt * (0.22 + 0.45 * leftW));
  col *= clamp(roomEnv, vec3(0.28), vec3(1.42));

  // Subtle warm rim sheen when happy/petted
  float topRim = smoothstep(0.55, 0.95, vUv.y) * uPetHappy * 0.12;
  col += vec3(1.0, 0.86, 0.68) * topRim;

  gl_FragColor = vec4(col, tex.a * uOpacity);
}
`;

function makeShadowTex() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 64;
  const g = cv.getContext("2d");
  const gr = g.createRadialGradient(64, 32, 6, 64, 32, 58);
  gr.addColorStop(0.0, "rgba(0,0,0,0.58)");
  gr.addColorStop(0.55, "rgba(0,0,0,0.22)");
  gr.addColorStop(1.0, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 64);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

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
    this.bounds = opts.bounds || { minX: -2.4, maxX: 2.4, baseY: -1.6, z: -0.35, exitOffset: 2.8 };
    this.size = opts.size || 1.48;
    this.onGone = typeof opts.onGone === "function" ? opts.onGone : null;
    this.group = new THREE.Group();
    this.group.visible = false;

    this.texCache = new Map();
    this.meta = null;
    this.loader = new THREE.TextureLoader();

    // Shared shadow plane beneath pet paws/belly
    const shMat = new THREE.MeshBasicMaterial({
      map: makeShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(this.size * 0.96, this.size * 0.28), shMat);
    this.shadowMesh.position.set(0, -this.size * 0.34, -0.02);
    this.group.add(this.shadowMesh);

    // Subdivided pet mesh for organic GLSL breathing, stride, wag, ear twitch
    this.uniforms = {
      uMap: { value: null },
      uTime: { value: 0 },
      uBreath: { value: 1.0 },
      uWalkPhase: { value: 0 },
      uMoving: { value: 0 },
      uTailWag: { value: 1.0 },
      uPetHappy: { value: 0 },
      uFlipX: { value: 1.0 },
      uIsDog: { value: 0 },
      uCoatTint: { value: new THREE.Color("#ffffff") },
      uTintBlend: { value: 0 },
      uOpacity: { value: 1.0 },
      uLightGain: { value: 1.0 },
      uFireColor: { value: new THREE.Color("#ff9c4e") },
      uFireAmt: { value: 0.35 },
      uWinColor: { value: new THREE.Color("#d8e6ff") },
      uWinAmt: { value: 0.25 },
      uBlink: { value: 0 },
      uEyeUv: { value: new THREE.Vector2(0.62, 0.72) },
    };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PET_VERT,
      fragmentShader: PET_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.size, this.size, 24, 24), this.mat);
    this.mesh.userData.isPet = true;
    this.group.add(this.mesh);

    // Floating heart & zzz particles
    this.heartTex = makeHeartTex();
    this.zzzTex = makeZzzTex();
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.group.add(this.particleGroup);

    // AI state machine
    this.enabled = false;
    this.species = "cat";
    this.breedId = "ginger_tabby";
    this.coatColor = "";
    this.pack = "pet_cat_tabby";
    this.state = "gone"; // "gone" | "entering" | "walking" | "sitting" | "lying" | "sleeping" | "petted" | "leaving"
    this.stateTimer = 0;
    this.x = this.bounds.minX;
    this.targetX = 0;
    this.walkDir = 1;
    this.walkPhase = 0;
    this.happyLevel = 0;
    this.petCooldown = 0;
    this.blinkTimer = 2.6;
    this.blinkAmt = 0;
    this.heartTimer = 0;
    this.zzzTimer = 0;
    this.voiceCooldown = 0;
    this.restTex = null;
    this.walkTex = null;
    this.readyPromise = Promise.resolve();
    this.loadSeq = 0;
  }

  setMeta(meta) {
    this.meta = meta || null;
  }

  _loadTex(file) {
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

  configure(cfg = {}) {
    const wantEnabled = cfg.enabled !== false && cfg.species !== "none";
    const species = cfg.species === "dog" ? "dog" : "cat";
    const breedDef = findBreedDef(species, cfg.breed);
    const coatColor = (cfg.color || "").trim();

    if (!wantEnabled) {
      if (this.state !== "gone" && this.state !== "leaving") {
        this.dismiss();
      }
      return this.readyPromise;
    }

    const packChanged = this.pack !== breedDef.pack || this.species !== species;
    const wasGone = !this.enabled || this.state === "gone" || this.state === "leaving";
    this.enabled = true;
    this.species = species;
    this.breedId = breedDef.id;
    this.coatColor = coatColor;
    this.pack = breedDef.pack;
    this.uniforms.uIsDog.value = species === "dog" ? 1.0 : 0.0;

    if (coatColor && /^#[0-9a-fA-F]{6}$/.test(coatColor)) {
      this.uniforms.uCoatTint.value.set(coatColor);
      this.uniforms.uTintBlend.value = 0.62;
    } else if (breedDef.tint) {
      this.uniforms.uCoatTint.value.set(breedDef.tint);
      this.uniforms.uTintBlend.value = breedDef.blend || 0.35;
    } else {
      this.uniforms.uCoatTint.value.set("#ffffff");
      this.uniforms.uTintBlend.value = 0.0;
    }

    if (packChanged || !this.restTex || !this.walkTex) {
      const seq = ++this.loadSeq;
      this.readyPromise = Promise.all([
        this._loadTex(`${breedDef.pack}_rest.png`),
        this._loadTex(`${breedDef.pack}_walk.png`),
      ]).then(([rt, wt]) => {
        if (seq !== this.loadSeq) return;
        this.restTex = rt || wt;
        this.walkTex = wt || rt;
        this._applyPoseTexture();
        if (this.restTex && this.meta && this.meta.pets && this.meta.pets[`${breedDef.pack}_rest`]) {
          const pm = this.meta.pets[`${breedDef.pack}_rest`];
          if (pm.eye_uv) this.uniforms.uEyeUv.value.set(pm.eye_uv[0], 1.0 - pm.eye_uv[1]);
        }
        if (wasGone && this.enabled) {
          if (cfg.immediateRest) {
            this.x = typeof cfg.startX === "number" ? cfg.startX : (this.bounds.minX + this.bounds.maxX) * 0.5;
            this.state = "lying";
            this.stateTimer = 8.0 + Math.random() * 8.0;
            this.group.visible = true;
            this._applyPoseTexture();
            this._syncPosition();
          } else {
            this.spawnEnter();
          }
        }
      });
    } else if (wasGone) {
      if (cfg.immediateRest) {
        this.x = typeof cfg.startX === "number" ? cfg.startX : (this.bounds.minX + this.bounds.maxX) * 0.5;
        this.state = "lying";
        this.stateTimer = 8.0;
        this.group.visible = true;
        this._applyPoseTexture();
        this._syncPosition();
      } else {
        this.spawnEnter();
      }
    }
    return this.readyPromise;
  }

  spawnEnter() {
    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    this.walkDir = Math.random() < 0.5 ? 1 : -1;
    this.x = this.walkDir > 0 ? this.bounds.minX - 0.9 : this.bounds.maxX + 0.9;
    this.targetX = mid + (Math.random() - 0.5) * (this.bounds.maxX - this.bounds.minX) * 0.45;
    this.state = "entering";
    this.stateTimer = 0;
    this.group.visible = true;
    this._applyPoseTexture();
    this._syncPosition();
  }

  dismiss() {
    this.enabled = false;
    if (this.state === "gone" || !this.group.visible) {
      this.state = "gone";
      this.group.visible = false;
      if (this.onGone) this.onGone();
      return;
    }
    const mid = (this.bounds.minX + this.bounds.maxX) * 0.5;
    this.walkDir = this.x >= mid ? 1 : -1;
    this.targetX = this.walkDir > 0 ? this.bounds.maxX + this.bounds.exitOffset : this.bounds.minX - this.bounds.exitOffset;
    this.state = "leaving";
    this.stateTimer = 0;
    this.happyLevel = Math.max(0, this.happyLevel - 0.3);
    this._applyPoseTexture();
    if (window.STORM_SANCTUARY_AUDIO) {
      window.STORM_SANCTUARY_AUDIO.playPetSound(this.species, "paw");
    }
  }

  _applyPoseTexture() {
    const isMoving = this.state === "entering" || this.state === "walking" || this.state === "leaving";
    const tx = isMoving ? this.walkTex : this.restTex;
    if (tx) {
      this.uniforms.uMap.value = tx;
      const img = tx.image;
      const aspect = img && img.width && img.height ? img.width / img.height : 1.0;
      const w = this.size * Math.max(0.75, Math.min(1.45, aspect));
      this.mesh.scale.set(w / this.size, 1.0, 1.0);
      this.shadowMesh.scale.set((w / this.size) * 0.92, isMoving ? 0.72 : 1.0, 1.0);
    }
    this.uniforms.uFlipX.value = isMoving ? (this.walkDir >= 0 ? 1.0 : -1.0) : 1.0;
  }

  _syncPosition() {
    this.group.position.set(this.x, this.bounds.baseY, this.bounds.z);
  }

  setLighting(opts = {}) {
    if (typeof opts.lightGain === "number") this.uniforms.uLightGain.value = opts.lightGain;
    if (opts.fireColor) this.uniforms.uFireColor.value.set(opts.fireColor);
    if (typeof opts.fireAmt === "number") this.uniforms.uFireAmt.value = opts.fireAmt;
    if (opts.winColor) this.uniforms.uWinColor.value.set(opts.winColor);
    if (typeof opts.winAmt === "number") this.uniforms.uWinAmt.value = opts.winAmt;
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
    this.happyLevel = Math.min(1.0, this.happyLevel + dt * 2.8);
    this.petCooldown = 0.75;
    if (this.state === "walking" || this.state === "entering") {
      this.state = "petted";
      this._applyPoseTexture();
    } else if (this.state !== "petted") {
      this.state = "petted";
    }
    this.heartTimer -= dt;
    if (this.heartTimer <= 0) {
      this.heartTimer = 0.36 + Math.random() * 0.25;
      this._spawnParticle("heart");
    }
    if (window.STORM_SANCTUARY_AUDIO) {
      if (this.species === "cat") {
        window.STORM_SANCTUARY_AUDIO.playPetSound("cat", "purr");
        if (this.voiceCooldown <= 0) {
          this.voiceCooldown = 4.5 + Math.random() * 3.0;
          window.STORM_SANCTUARY_AUDIO.playPetSound("cat", "meow");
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

  _spawnParticle(kind) {
    const isHeart = kind === "heart";
    const mat = new THREE.SpriteMaterial({
      map: isHeart ? this.heartTex : this.zzzTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
    });
    const sp = new THREE.Sprite(mat);
    const sc = isHeart ? (0.16 + Math.random() * 0.09) : (0.14 + Math.random() * 0.06);
    sp.scale.set(sc, sc, 1);
    sp.position.set(
      (Math.random() - 0.5) * this.size * 0.48 + (isHeart ? 0.14 : 0.24),
      this.size * (isHeart ? 0.24 : 0.20),
      0.06
    );
    this.particleGroup.add(sp);
    this.particles.push({
      sprite: sp,
      vx: (Math.random() - 0.5) * 0.20 + (isHeart ? 0.04 : 0.16),
      vy: isHeart ? (0.48 + Math.random() * 0.22) : (0.28 + Math.random() * 0.10),
      age: 0,
      life: isHeart ? 1.4 : 2.3,
    });
  }

  update(dt, t) {
    if (this.state === "gone") return;
    this.uniforms.uTime.value = t;
    if (this.voiceCooldown > 0) this.voiceCooldown = Math.max(0, this.voiceCooldown - dt);

    // Blinking scheduler
    if (this.state === "sleeping") {
      this.blinkAmt += (1.0 - this.blinkAmt) * Math.min(1, dt * 3);
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkAmt = 1.0;
        this.blinkTimer = 2.6 + Math.random() * 4.2;
      } else {
        this.blinkAmt = Math.max(0, this.blinkAmt - dt * 6.5);
      }
    }
    this.uniforms.uBlink.value = this.blinkAmt;

    // Petted relaxation decay
    if (this.petCooldown > 0) {
      this.petCooldown -= dt;
    } else {
      this.happyLevel = Math.max(0, this.happyLevel - dt * 0.65);
      if (this.state === "petted" && this.happyLevel <= 0.08) {
        this.state = "lying";
        this.stateTimer = 5.0 + Math.random() * 6.0;
      }
    }
    this.uniforms.uPetHappy.value = this.happyLevel;

    // State machine motion
    const walkSpeed = this.species === "dog" ? 1.02 : 0.74;
    let moving = 0;
    if (this.state === "entering" || this.state === "walking" || this.state === "leaving") {
      moving = 1;
      const spd = this.state === "leaving" ? walkSpeed * 1.18 : walkSpeed;
      const dx = this.targetX - this.x;
      if (Math.abs(dx) <= spd * dt * 1.2) {
        this.x = this.targetX;
        if (this.state === "leaving") {
          this.state = "gone";
          this.group.visible = false;
          this._clearParticles();
          if (this.onGone) this.onGone();
          return;
        }
        this.state = Math.random() < 0.68 ? "lying" : "sleeping";
        this.stateTimer = 6.5 + Math.random() * 9.0;
        this._applyPoseTexture();
      } else {
        this.walkDir = dx >= 0 ? 1 : -1;
        this.x += this.walkDir * spd * dt;
        this.walkPhase += dt * (this.species === "dog" ? 9.5 : 7.2);
        this.uniforms.uFlipX.value = this.walkDir >= 0 ? 1.0 : -1.0;
        if (window.STORM_SANCTUARY_AUDIO && Math.sin(this.walkPhase) > 0.96) {
          window.STORM_SANCTUARY_AUDIO.playPetSound(this.species, "paw");
        }
      }
      this._syncPosition();
    } else if (this.state === "lying" || this.state === "sleeping") {
      this.stateTimer -= dt;
      if (this.state === "sleeping") {
        this.zzzTimer -= dt;
        if (this.zzzTimer <= 0) {
          this.zzzTimer = 1.7 + Math.random() * 1.1;
          this._spawnParticle("zzz");
        }
      }
      if (this.stateTimer <= 0 && !this.petCooldown) {
        if (this.state === "lying" && Math.random() < 0.36) {
          this.state = "sleeping";
          this.stateTimer = 8.0 + Math.random() * 7.0;
        } else {
          // Stroll casually to another spot on the rug/desk
          const span = this.bounds.maxX - this.bounds.minX;
          this.targetX = this.bounds.minX + Math.random() * span;
          if (Math.abs(this.targetX - this.x) < span * 0.16) {
            this.stateTimer = 6.0;
          } else {
            this.walkDir = this.targetX >= this.x ? 1 : -1;
            this.state = "walking";
            this._applyPoseTexture();
          }
        }
      }
    }

    this.uniforms.uMoving.value += (moving - this.uniforms.uMoving.value) * Math.min(1, dt * 8);
    this.uniforms.uWalkPhase.value = this.walkPhase;
    this.uniforms.uBreath.value = moving ? 0.3 : (this.state === "sleeping" ? 1.4 : 1.0);
    this.uniforms.uTailWag.value = this.state === "sleeping" ? 0.25 : 1.0;

    // Update floating particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particleGroup.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
      } else {
        const k = p.age / p.life;
        p.sprite.position.x += p.vx * dt + Math.sin(p.age * 4.5) * 0.004;
        p.sprite.position.y += p.vy * dt;
        p.sprite.material.opacity = (1.0 - k * k) * 0.92;
      }
    }
  }

  _clearParticles() {
    for (const p of this.particles) {
      this.particleGroup.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.particles = [];
  }

  getDebugState() {
    return {
      state: this.state,
      species: this.species,
      breed: this.breedId,
      x: Number(this.x.toFixed(3)),
      targetX: Number(this.targetX.toFixed(3)),
      happy: Number(this.happyLevel.toFixed(2)),
      visible: this.group.visible,
    };
  }

  dispose() {
    this._clearParticles();
    this.texCache.forEach((p) => p.then((tx) => tx && tx.dispose()));
    this.texCache.clear();
    if (this.heartTex) this.heartTex.dispose();
    if (this.zzzTex) this.zzzTex.dispose();
    if (this.shadowMesh.material.map) this.shadowMesh.material.map.dispose();
    this.shadowMesh.material.dispose();
    this.shadowMesh.geometry.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
