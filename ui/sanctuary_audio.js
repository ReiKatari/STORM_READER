/* STORM READER - Offline Procedural Multi-Formant Web Audio & Talking Parrots Engine
 * Zero external audio files. Soft-knee -4dB master limiter, STORM_QA_SILENT_BG guard,
 * per-breed multi-formant cat/dog/parrot vocal tract synthesis, and talking parrot engine.
 */
(function () {
  "use strict";

  let ctx = null;
  let noiseBuf = null;
  let whiteBuf = null;
  let crackleBuf = null;
  let ambientNodes = null;
  let masterGain = null;
  let limiterNode = null;
  let shaperNode = null;
  let purrState = null;
  let enabled = true;
  let currentOpts = {
    enabled: true,
    fire: true,
    windowMode: "warm",
    weatherIntensity: 0.55,
    volume: 0.55,
    seating: "armchair",
    hasPocketWatch: false,
  };
  let lastHoverAt = 0;
  let lastScratchAt = 0;
  let lastPawAt = 0;
  let lastFlutterAt = 0;
  let pawSide = 0;
  let hailTimer = 0;
  let rockTimer = 0;
  let tickTimer = 0;
  let fireCrackleTimer = 0;
  let fireCrackleBurstTimer = 0;
  let lastWhooshAt = 0;
  let lastSlideAt = 0;
  let tickPhase = 0;
  let activeMode = false;
  let ducked = false;
  let visibilityBound = false;
  let activeSpeechSeq = 0;
  let speechCleanupTimer = 0;
  let speechFallbackTimer = 0;
  let speechNodes = [];

  const CAN_TALK_BREEDS = new Set(["african_grey", "macaw", "cockatoo", "amazon", "budgie"]);

  // Per-breed cat voice profiles (all 14 breeds + aliases)
  const CAT_VOICES = {
    maine_coon:         { f0: 385, formantScale: 0.87, sizeScale: 1.15, subGain: 0.24, nasalQ: 4.0, purrHz: 25.0, chestHz: 48 },
    siberian_mainecoon: { f0: 400, formantScale: 0.89, sizeScale: 1.12, subGain: 0.22, nasalQ: 4.1, purrHz: 25.2, chestHz: 49 },
    siberian:           { f0: 420, formantScale: 0.91, sizeScale: 1.06, subGain: 0.20, nasalQ: 4.2, purrHz: 25.5, chestHz: 51 },
    ragdoll:            { f0: 435, formantScale: 0.92, sizeScale: 1.08, subGain: 0.20, nasalQ: 3.8, purrHz: 25.4, chestHz: 50 },
    british_blue:       { f0: 465, formantScale: 0.96, sizeScale: 1.00, subGain: 0.17, nasalQ: 3.9, purrHz: 25.8, chestHz: 52 },
    scottish_fold:      { f0: 515, formantScale: 1.02, sizeScale: 0.94, subGain: 0.15, nasalQ: 4.0, purrHz: 26.2, chestHz: 54 },
    persian:            { f0: 480, formantScale: 0.97, sizeScale: 0.97, subGain: 0.17, nasalQ: 3.7, purrHz: 25.7, chestHz: 52 },
    ginger_tabby:       { f0: 505, formantScale: 1.00, sizeScale: 0.95, subGain: 0.16, nasalQ: 4.3, purrHz: 26.0, chestHz: 53 },
    calico:             { f0: 530, formantScale: 1.03, sizeScale: 0.93, subGain: 0.15, nasalQ: 4.4, purrHz: 26.1, chestHz: 53 },
    russian_blue:       { f0: 520, formantScale: 1.02, sizeScale: 0.92, subGain: 0.15, nasalQ: 4.4, purrHz: 26.2, chestHz: 54 },
    black_cat:          { f0: 490, formantScale: 0.99, sizeScale: 0.94, subGain: 0.17, nasalQ: 4.2, purrHz: 25.9, chestHz: 52 },
    bengal:             { f0: 565, formantScale: 1.08, sizeScale: 0.96, subGain: 0.14, nasalQ: 5.2, purrHz: 26.4, chestHz: 54 },
    siamese:            { f0: 625, formantScale: 1.13, sizeScale: 0.88, subGain: 0.12, nasalQ: 5.8, purrHz: 26.7, chestHz: 56 },
    sphynx:             { f0: 590, formantScale: 1.11, sizeScale: 0.86, subGain: 0.12, nasalQ: 5.1, purrHz: 26.8, chestHz: 56 },
  };

  // Per-breed dog voice profiles (large deep 130-210Hz, medium warm 210-330Hz, small bright 360-520Hz)
  const DOG_VOICES = {
    german_shepherd:  { tier: "large",  f0: 140, formantScale: 0.78, sizeScale: 1.38, chestHz: 84,  bright: 0.25 },
    labrador:         { tier: "large",  f0: 155, formantScale: 0.81, sizeScale: 1.28, chestHz: 90,  bright: 0.30 },
    golden_retriever: { tier: "large",  f0: 162, formantScale: 0.82, sizeScale: 1.32, chestHz: 94,  bright: 0.32 },
    husky:            { tier: "large",  f0: 176, formantScale: 0.85, sizeScale: 1.26, chestHz: 100, bright: 0.42 },
    samoyed:          { tier: "large",  f0: 186, formantScale: 0.87, sizeScale: 1.24, chestHz: 106, bright: 0.44 },
    dalmatian:        { tier: "large",  f0: 196, formantScale: 0.89, sizeScale: 1.22, chestHz: 110, bright: 0.46 },
    french_bulldog:   { tier: "medium", f0: 222, formantScale: 0.94, sizeScale: 0.96, chestHz: 122, bright: 0.40 },
    beagle:           { tier: "medium", f0: 248, formantScale: 0.99, sizeScale: 1.02, chestHz: 132, bright: 0.56 },
    poodle:           { tier: "medium", f0: 268, formantScale: 1.02, sizeScale: 1.10, chestHz: 142, bright: 0.58 },
    shiba_inu:        { tier: "medium", f0: 288, formantScale: 1.04, sizeScale: 1.06, chestHz: 148, bright: 0.62 },
    corgi:            { tier: "medium", f0: 312, formantScale: 1.07, sizeScale: 0.98, chestHz: 158, bright: 0.66 },
    dachshund:        { tier: "small",  f0: 372, formantScale: 1.18, sizeScale: 0.86, chestHz: 186, bright: 0.72 },
    pomeranian:       { tier: "small",  f0: 445, formantScale: 1.28, sizeScale: 0.80, chestHz: 218, bright: 0.82 },
    yorkshire:        { tier: "small",  f0: 492, formantScale: 1.35, sizeScale: 0.76, chestHz: 236, bright: 0.88 },
  };

  // Per-breed parrot voice & speech synthesis profiles (all 8 species)
  const PARROT_VOICES = {
    african_grey: { canTalk: true,  pitch: 1.38, rate: 1.05, wingLow: 195, wingHigh: 370, fShift: 1.44, baseF0: 340, timbre: "clear" },
    macaw:        { canTalk: true,  pitch: 1.28, rate: 0.98, wingLow: 165, wingHigh: 320, fShift: 1.32, baseF0: 290, timbre: "warm" },
    cockatoo:     { canTalk: true,  pitch: 1.55, rate: 1.12, wingLow: 180, wingHigh: 345, fShift: 1.52, baseF0: 375, timbre: "bright" },
    amazon:       { canTalk: true,  pitch: 1.48, rate: 1.08, wingLow: 200, wingHigh: 375, fShift: 1.48, baseF0: 355, timbre: "musical" },
    budgie:       { canTalk: true,  pitch: 1.85, rate: 1.28, wingLow: 265, wingHigh: 455, fShift: 1.76, baseF0: 495, timbre: "bubbly" },
    cockatiel:    { canTalk: false, pitch: 1.70, rate: 1.18, wingLow: 240, wingHigh: 425, fShift: 1.66, baseF0: 440, timbre: "whistle" },
    lovebird:     { canTalk: false, pitch: 1.78, rate: 1.22, wingLow: 255, wingHigh: 445, fShift: 1.72, baseF0: 470, timbre: "chirp" },
    lorikeet:     { canTalk: false, pitch: 1.74, rate: 1.20, wingLow: 235, wingHigh: 420, fShift: 1.68, baseF0: 455, timbre: "sparkle" },
  };

  // Rich localized parrot phrases & musical non-talking reactions
  const PARROT_PHRASES = {
    ru: {
      common: [
        "Привет! Почитаем?",
        "Отличная книга!",
        "Уютный вечер!",
        "Ещё одну страничку!",
        "Птичка любит книги!",
        "Дай орешек!",
        "Ого, как интересно!",
        "Привет, дружок!",
        "Какая красивая история!",
        "Умная птичка!",
      ],
      byBreed: {
        african_grey: [
          "Очень любопытная глава!",
          "Жако всё запомнит!",
          "Почитай мне вслух!",
          "Тихо, идёт чтение!",
        ],
        macaw: [
          "Вперёд к приключениям!",
          "Яркая история, как мои перья!",
          "Ара обожает сказки!",
          "Какой тёплый камин!",
        ],
        cockatoo: [
          "Погладь мой хохолок!",
          "Привет-привет, читатель!",
          "Какаду так рад тебе!",
          "Давай ещё главу!",
        ],
        amazon: [
          "Браво, отличный выбор!",
          "Мелодия страниц чудесна!",
          "Амазон слушает внимательно!",
          "Прекрасный вечер для книги!",
        ],
        budgie: [
          "Чик-чирик, привет!",
          "Кеша хороший!",
          "Кеша любит читать!",
          "Весёлая книжка!",
        ],
      },
      nonTalk: {
        cockatiel: [
          "*весёлый мелодичный свист!*",
          "*насвистывает уютную песенку*",
          "*радостно кивает в такт*",
        ],
        lovebird: [
          "*нежный звонкий чирик!*",
          "*приветливо чирикает дважды*",
          "*ласково жмурится и щебечет*",
        ],
        lorikeet: [
          "*искристая весёлая трель!*",
          "*звонко переливается от радости*",
          "*порхает хохолком и щебечет*",
        ],
      },
    },
    en: {
      common: [
        "Hello! Let's read!",
        "What a great book!",
        "Such a cozy evening!",
        "One more page!",
        "Pretty bird loves books!",
        "Got a little treat?",
        "Ooh, fascinating chapter!",
        "Hello, dear friend!",
        "What a lovely story!",
        "Clever bird!",
      ],
      byBreed: {
        african_grey: [
          "Quite an intriguing chapter!",
          "Read a little aloud to me!",
          "Quiet now, story time!",
          "Remarkable vocabulary!",
        ],
        macaw: [
          "Onward to adventure!",
          "Warm hearth, bold tale!",
          "Bright feathers, brighter story!",
          "Splendid choice!",
        ],
        cockatoo: [
          "Scratch my crest, please!",
          "Hello, hello, reader!",
          "So happy to see you!",
          "Let's turn the page!",
        ],
        amazon: [
          "Bravo, wonderful pick!",
          "What a charming evening!",
          "Listening closely!",
          "Sweet music of turning pages!",
        ],
        budgie: [
          "Chirp-chirp, hello!",
          "Pretty bird, good bird!",
          "Tiny bird loves big books!",
          "Happy reading!",
        ],
      },
      nonTalk: {
        cockatiel: [
          "*sweet melodic whistle!*",
          "*whistles a cheerful little tune*",
          "*bobs crest happily*",
        ],
        lovebird: [
          "*bright affectionate twin chirp!*",
          "*chirps cheerfully twice*",
          "*fluffs feathers warmly*",
        ],
        lorikeet: [
          "*sparkling joyful trill!*",
          "*sings a crisp ascending trill*",
          "*hops excitedly with a chime*",
        ],
      },
    },
  };

  function clamp01(v) {
    return Math.max(0, Math.min(1, typeof v === "number" && !Number.isNaN(v) ? v : 0.55));
  }

  function isSilentHeadless() {
    if (typeof window === "undefined") return true;
    if (window.STORM_QA_SILENT_BG || window.__STORM_QA_SILENT_BG__) return true;
    if (window.STORM_QA_HIDDEN || window.__STORM_QA_HIDDEN__) return true;
    if (window.STORM_AUDIO_MUTED) return true;
    try {
      if (typeof document !== "undefined" && document.documentElement) {
        const ds = document.documentElement.dataset;
        if (ds && (ds.qaSilent === "1" || ds.stormQaSilent === "1")) return true;
      }
      const qs = window.location && window.location.search ? window.location.search : "";
      if (/[?&](silent|qa_silent|storm_qa_silent_bg)=1/i.test(qs)) return true;
      if (typeof navigator !== "undefined" && navigator.webdriver && !window.__STORM_ALLOW_WEBDRIVER_AUDIO__) {
        return true;
      }
    } catch {}
    return false;
  }

  function normalizeCatBreed(breed) {
    const b = String(breed || "ginger_tabby").toLowerCase().trim();
    if (CAT_VOICES[b]) return b;
    if (b.includes("sib_maine") || b.includes("siberian_maine")) return "siberian_mainecoon";
    if (b.includes("maine")) return "maine_coon";
    if (b.includes("siberian")) return "siberian";
    if (b.includes("ragdoll")) return "ragdoll";
    if (b.includes("british")) return "british_blue";
    if (b.includes("scottish")) return "scottish_fold";
    if (b.includes("persian")) return "persian";
    if (b.includes("russian")) return "russian_blue";
    if (b.includes("black")) return "black_cat";
    if (b.includes("bengal")) return "bengal";
    if (b.includes("siamese") || b.includes("sleek")) return "siamese";
    if (b.includes("sphynx")) return "sphynx";
    if (b.includes("calico")) return "calico";
    return "ginger_tabby";
  }

  function normalizeDogBreed(breed) {
    const b = String(breed || "golden_retriever").toLowerCase().trim();
    if (DOG_VOICES[b]) return b;
    if (b.includes("shepherd")) return "german_shepherd";
    if (b.includes("labrador")) return "labrador";
    if (b.includes("retriever") || b.includes("golden")) return "golden_retriever";
    if (b.includes("husky")) return "husky";
    if (b.includes("samoyed")) return "samoyed";
    if (b.includes("dalmatian")) return "dalmatian";
    if (b.includes("frenchie") || b.includes("french")) return "french_bulldog";
    if (b.includes("beagle")) return "beagle";
    if (b.includes("poodle")) return "poodle";
    if (b.includes("shiba")) return "shiba_inu";
    if (b.includes("corgi")) return "corgi";
    if (b.includes("dachshund")) return "dachshund";
    if (b.includes("pomeranian")) return "pomeranian";
    if (b.includes("york")) return "yorkshire";
    return "golden_retriever";
  }

  function normalizeParrotBreed(breed) {
    const b = String(breed || "macaw").toLowerCase().trim();
    if (PARROT_VOICES[b]) return b;
    if (b.includes("grey") || b.includes("gray") || b.includes("jaco") || b.includes("jako")) return "african_grey";
    if (b.includes("cockatoo")) return "cockatoo";
    if (b.includes("cockatiel")) return "cockatiel";
    if (b.includes("budgie")) return "budgie";
    if (b.includes("amazon")) return "amazon";
    if (b.includes("lovebird")) return "lovebird";
    if (b.includes("lorikeet")) return "lorikeet";
    return "macaw";
  }

  function canParrotTalk(breed) {
    return CAN_TALK_BREEDS.has(normalizeParrotBreed(breed));
  }

  function detectLang(explicitLang, sampleText) {
    if (explicitLang) {
      return String(explicitLang).toLowerCase().startsWith("ru") ? "ru" : "en";
    }
    if (sampleText && /[\u0400-\u04FF]/.test(String(sampleText))) {
      return "ru";
    }
    try {
      const docLang = (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) || "";
      if (docLang) return docLang.toLowerCase().startsWith("ru") ? "ru" : "en";
      const navLang = (typeof navigator !== "undefined" && navigator.language) || "ru";
      return navLang.toLowerCase().startsWith("ru") ? "ru" : "en";
    } catch {
      return "ru";
    }
  }

  function getParrotPhrase(breed, lang, bookQuote) {
    if (bookQuote && typeof bookQuote === "string" && bookQuote.trim().length > 0) {
      const clean = bookQuote.trim().replace(/\s+/g, " ");
      return clean.length > 76 ? clean.slice(0, 73).trim() + "..." : clean;
    }
    const br = normalizeParrotBreed(breed);
    const lng = detectLang(lang, "");
    const bank = PARROT_PHRASES[lng] || PARROT_PHRASES.ru;
    if (!canParrotTalk(br)) {
      const list = (bank.nonTalk && bank.nonTalk[br]) || bank.nonTalk.cockatiel;
      return list[Math.floor(Math.random() * list.length)];
    }
    const pool = [].concat(bank.byBreed[br] || [], bank.common || []);
    return pool[Math.floor(Math.random() * pool.length)] || (lng === "ru" ? "Привет!" : "Hello!");
  }

  function effectiveMasterVolume() {
    if (!enabled || isSilentHeadless()) return 0;
    const base = clamp01(currentOpts.volume);
    return ducked ? base * 0.22 : base;
  }

  function applyMasterGain(timeConstant) {
    if (masterGain && ctx) {
      try {
        masterGain.gain.setTargetAtTime(effectiveMasterVolume(), ctx.currentTime, timeConstant || 0.12);
      } catch {}
    }
  }

  function buildSoftCeilingCurve() {
    // Smooth soft-knee ceiling at -4dB (linear ~0.631) so zero digital clipping ever occurs
    const n = 2048;
    const curve = new Float32Array(n);
    const ceiling = 0.631; // 10^(-4/20)
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = ceiling * Math.tanh(x / ceiling);
    }
    return curve;
  }

  function ensureContext() {
    if (typeof window === "undefined" || isSilentHeadless()) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = effectiveMasterVolume();

        // Soft-knee -4dB master limiter + soft saturation guard (zero clipping)
        limiterNode = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
        shaperNode = ctx.createWaveShaper ? ctx.createWaveShaper() : null;
        if (shaperNode) {
          shaperNode.curve = buildSoftCeilingCurve();
          shaperNode.oversample = "2x";
        }
        if (limiterNode) {
          limiterNode.threshold.value = -4.0;
          limiterNode.knee.value = 10.0;
          limiterNode.ratio.value = 12.0;
          limiterNode.attack.value = 0.003;
          limiterNode.release.value = 0.14;
          masterGain.connect(limiterNode);
          if (shaperNode) {
            limiterNode.connect(shaperNode);
            shaperNode.connect(ctx.destination);
          } else {
            limiterNode.connect(ctx.destination);
          }
        } else if (shaperNode) {
          masterGain.connect(shaperNode);
          shaperNode.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }
      } catch {
        return null;
      }
    }
    if (!visibilityBound && typeof document !== "undefined") {
      visibilityBound = true;
      document.addEventListener("visibilitychange", () => {
        if (!ctx) return;
        if (document.hidden) {
          clearFxTimers();
          if (ctx.state === "running") ctx.suspend().catch(() => {});
        } else if (activeMode && enabled && !isSilentHeadless()) {
          if (ctx.state === "suspended") ctx.resume().catch(() => {});
          syncFxTimers();
        }
      });
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuf && ctx) {
      const len = Math.floor(ctx.sampleRate * 3.0);
      noiseBuf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = noiseBuf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.996 * b0 + w * 0.032;
          b1 = 0.985 * b1 + w * 0.034;
          b2 = 0.945 * b2 + w * 0.048;
          d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.16) * 0.65));
        }
      }
    }
    if (!whiteBuf && ctx) {
      const len = Math.floor(ctx.sampleRate * 1.6);
      whiteBuf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = whiteBuf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.72;
      }
    }
    if (!crackleBuf && ctx) {
      const len = Math.floor(ctx.sampleRate * 3.2);
      crackleBuf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = crackleBuf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const r = Math.random();
          d[i] = r > 0.9988 ? (Math.random() * 2 - 1) * (0.35 + Math.random() * 0.65) : 0;
        }
      }
    }
    return ctx;
  }

  function withRunningContext(fn) {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === "running") {
      fn(ac);
    } else if (ac.state === "suspended") {
      ac.resume().then(() => {
        if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
          fn(ctx);
        }
      }).catch(() => {});
    }
  }

  // =========================================================================
  // MULTI-FORMANT VOCAL TRACT BUILDING BLOCKS (ZERO RAW STATIC / ZERO BUZZ)
  // =========================================================================

  function createGlottalSource(ac, t, dur, opts) {
    // Warm physiological glottal excitation: tilted saw + triangle + harmonic + sub-octave
    const out = ac.createGain();
    out.gain.value = 1.0;

    const f0 = opts.f0 || 440;
    const pitchPoints = opts.pitchPoints || [[0, f0], [dur, f0]];
    const subGainAmt = typeof opts.subGain === "number" ? opts.subGain : 0.16;
    const sawGainAmt = typeof opts.sawGain === "number" ? opts.sawGain : 0.34;
    const triGainAmt = typeof opts.triGain === "number" ? opts.triGain : 0.56;
    const h2GainAmt = typeof opts.h2Gain === "number" ? opts.h2Gain : 0.18;
    const vibHz = opts.vibHz || 5.4;
    const vibDepth = opts.vibDepth || 0.016;
    const breathGainAmt = Math.min(0.028, typeof opts.breathGain === "number" ? opts.breathGain : 0.016);

    function applyPitchCurve(param, mult) {
      const startF = Math.max(25, pitchPoints[0][1] * mult);
      param.setValueAtTime(startF, t);
      for (let i = 1; i < pitchPoints.length; i++) {
        const ptTime = t + Math.max(0.004, pitchPoints[i][0]);
        const ptVal = Math.max(25, pitchPoints[i][1] * mult);
        param.exponentialRampToValueAtTime(ptVal, ptTime);
      }
    }

    // Warm spectral tilt lowpass removes harsh digital sawtooth buzz while keeping vocal richness
    const tiltLp = ac.createBiquadFilter();
    tiltLp.type = "lowpass";
    tiltLp.frequency.setValueAtTime(Math.min(2800, Math.max(900, f0 * 3.4)), t);
    tiltLp.Q.value = 0.65;
    tiltLp.connect(out);

    const oscTri = ac.createOscillator();
    oscTri.type = "triangle";
    applyPitchCurve(oscTri.frequency, 1.0);
    const gTri = ac.createGain();
    gTri.gain.value = triGainAmt;
    oscTri.connect(gTri);
    gTri.connect(tiltLp);

    const oscSaw = ac.createOscillator();
    oscSaw.type = "sawtooth";
    applyPitchCurve(oscSaw.frequency, 1.0);
    const gSaw = ac.createGain();
    gSaw.gain.value = sawGainAmt;
    oscSaw.connect(gSaw);
    gSaw.connect(tiltLp);

    const oscH2 = ac.createOscillator();
    oscH2.type = "sine";
    applyPitchCurve(oscH2.frequency, 2.0);
    const gH2 = ac.createGain();
    gH2.gain.value = h2GainAmt;
    oscH2.connect(gH2);
    gH2.connect(tiltLp);

    const oscSub = ac.createOscillator();
    oscSub.type = "sine";
    applyPitchCurve(oscSub.frequency, 0.5);
    const gSub = ac.createGain();
    gSub.gain.value = subGainAmt;
    oscSub.connect(gSub);
    gSub.connect(out);

    // Subtle organic vocal vibrato
    const vibOsc = ac.createOscillator();
    vibOsc.type = "sine";
    vibOsc.frequency.setValueAtTime(vibHz, t);
    const vibGain = ac.createGain();
    vibGain.gain.setValueAtTime(f0 * vibDepth, t);
    vibOsc.connect(vibGain);
    vibGain.connect(oscTri.frequency);
    vibGain.connect(oscSaw.frequency);
    vibGain.connect(oscH2.frequency);

    const stopAt = t + dur + 0.04;
    oscTri.start(t); oscTri.stop(stopAt);
    oscSaw.start(t); oscSaw.stop(stopAt);
    oscH2.start(t);  oscH2.stop(stopAt);
    oscSub.start(t); oscSub.stop(stopAt);
    vibOsc.start(t); vibOsc.stop(stopAt);

    // Ultra-subtle glottal breath aspiration strictly <= 0.028 gain
    if (breathGainAmt > 0.001 && noiseBuf) {
      const bSrc = ac.createBufferSource();
      bSrc.buffer = noiseBuf;
      const bBp = ac.createBiquadFilter();
      bBp.type = "bandpass";
      bBp.frequency.setValueAtTime(Math.min(2600, Math.max(700, f0 * 2.5)), t);
      bBp.Q.value = 1.6;
      const bG = ac.createGain();
      bG.gain.value = breathGainAmt;
      bSrc.connect(bBp);
      bBp.connect(bG);
      bG.connect(out);
      bSrc.start(t, Math.random() * 1.4, dur + 0.03);
    }

    return out;
  }

  function routeThroughFormantBank(ac, sourceNode, t, dur, formants, envPoints, peakGain) {
    // 3-formant parallel resonator bank (F1, F2, F3) with vowel trajectory envelopes
    const sumGain = ac.createGain();
    sumGain.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < envPoints.length; i++) {
      const pt = envPoints[i];
      const when = t + Math.max(0.002, pt[0]);
      const val = Math.max(0.0001, pt[1] * peakGain);
      if (pt[2] === "exp") {
        sumGain.gain.exponentialRampToValueAtTime(val, when);
      } else {
        sumGain.gain.linearRampToValueAtTime(val, when);
      }
    }
    sumGain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);

    // Gentle warmth post-filter to polish upper air without any harshness
    const warmthLp = ac.createBiquadFilter();
    warmthLp.type = "lowpass";
    warmthLp.frequency.setValueAtTime(4200, t);
    warmthLp.Q.value = 0.6;

    for (let k = 0; k < formants.length; k++) {
      const fm = formants[k];
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = fm.q || 4.0;
      const pts = fm.freqs;
      bp.frequency.setValueAtTime(Math.max(120, pts[0][1]), t);
      for (let j = 1; j < pts.length; j++) {
        bp.frequency.exponentialRampToValueAtTime(Math.max(120, pts[j][1]), t + Math.max(0.004, pts[j][0]));
      }
      const fg = ac.createGain();
      fg.gain.value = fm.gain || 0.5;
      sourceNode.connect(bp);
      bp.connect(fg);
      fg.connect(sumGain);
    }

    sumGain.connect(warmthLp);
    warmthLp.connect(masterGain);
    return sumGain;
  }

  // =========================================================================
  // CAT SYNTHESIS (Multi-Formant Meow, Dual-Phase Sinusoidal Purr, Chirp, Groom)
  // =========================================================================

  function playCatMeow(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const jitterF = 0.95 + Math.random() * 0.10;
        const jitterD = 0.93 + Math.random() * 0.14;
        const f0 = vp.f0 * jitterF;
        const fs = vp.formantScale;

        const moods = ["greeting", "petted", "curious", "stretch", "calling"];
        const activeMood = mood && typeof mood === "string"
          ? mood
          : moods[Math.floor(Math.random() * moods.length)];

        let dur = 0.48 * jitterD;
        let peak = 0.155;
        let pitchArc;
        if (activeMood === "greeting") {
          dur = 0.42 * jitterD;
          pitchArc = [
            [0.0, f0 * 0.94],
            [dur * 0.28, f0 * 1.28],
            [dur * 0.68, f0 * 1.10],
            [dur, f0 * 1.22],
          ];
        } else if (activeMood === "petted") {
          dur = 0.52 * jitterD;
          peak = 0.135;
          pitchArc = [
            [0.0, f0 * 0.92],
            [dur * 0.30, f0 * 1.16],
            [dur * 0.72, f0 * 0.96],
            [dur, f0 * 0.78],
          ];
        } else if (activeMood === "curious") {
          dur = 0.31 * jitterD;
          peak = 0.13;
          pitchArc = [
            [0.0, f0 * 0.98],
            [dur * 0.42, f0 * 1.38],
            [dur, f0 * 1.24],
          ];
        } else if (activeMood === "stretch") {
          dur = 0.62 * jitterD;
          peak = 0.125;
          pitchArc = [
            [0.0, f0 * 1.02],
            [dur * 0.32, f0 * 1.18],
            [dur * 0.75, f0 * 0.86],
            [dur, f0 * 0.70],
          ];
        } else if (activeMood === "farewell") {
          dur = 0.52 * jitterD;
          peak = 0.14;
          pitchArc = [
            [0.0, f0 * 1.06],
            [dur * 0.24, f0 * 0.98],
            [dur * 0.72, f0 * 0.82],
            [dur, f0 * 0.66],
          ];
        } else {
          // calling / classic expressive meow
          dur = 0.56 * jitterD;
          peak = 0.16;
          pitchArc = [
            [0.0, f0 * 0.90],
            [dur * 0.26, f0 * 1.34],
            [dur * 0.65, f0 * 1.12],
            [dur, f0 * 0.86],
          ];
        }

        const src = createGlottalSource(ac, t, dur, {
          f0,
          pitchPoints: pitchArc,
          subGain: vp.subGain,
          sawGain: 0.30,
          triGain: 0.58,
          h2Gain: 0.20,
          vibHz: 5.5 + (Math.random() - 0.5) * 0.8,
          vibDepth: 0.018,
          breathGain: 0.016,
        });

        // Vowel trajectory: /m/ (0%) -> /i/ (24%) -> /a/ (58%) -> /u/ (100%)
        const formants = [
          {
            gain: 0.95,
            q: 3.6,
            freqs: [
              [0.0, 320 * fs],
              [dur * 0.22, 430 * fs],
              [dur * 0.56, 820 * fs],
              [dur, 380 * fs],
            ],
          },
          {
            gain: 0.76,
            q: vp.nasalQ,
            freqs: [
              [0.0, 1150 * fs],
              [dur * 0.24, 2240 * fs],
              [dur * 0.58, 1460 * fs],
              [dur, 880 * fs],
            ],
          },
          {
            gain: 0.34,
            q: 5.2,
            freqs: [
              [0.0, 2450 * fs],
              [dur * 0.26, 3020 * fs],
              [dur * 0.60, 2620 * fs],
              [dur, 2200 * fs],
            ],
          },
        ];

        const env = [
          [dur * 0.11, 0.72, "lin"],
          [dur * 0.34, 1.00, "lin"],
          [dur * 0.76, 0.66, "lin"],
          [dur, 0.02, "exp"],
        ];

        routeThroughFormantBank(ac, src, t, dur, formants, env, peak);

        if (activeMood === "farewell") {
          playCatPurr(br, 1.15);
        }
      } catch {}
    });
  }

  function ensurePurrNodes(breed) {
    const ac = ensureContext();
    if (!ac) return null;
    const br = normalizeCatBreed(breed);
    const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;

    if (!purrState) {
      try {
        // Authentic dual-phase sinusoidal chest purr: 52Hz, 78Hz, 104Hz harmonics AM by 25-27Hz
        // ZERO sawtooth buzz, ZERO static noise!
        const chestMix = ac.createGain();
        chestMix.gain.value = 1.0;

        const h1 = ac.createOscillator();
        h1.type = "sine";
        h1.frequency.value = vp.chestHz;
        const g1 = ac.createGain();
        g1.gain.value = 0.58;
        h1.connect(g1); g1.connect(chestMix);

        const h2 = ac.createOscillator();
        h2.type = "sine";
        h2.frequency.value = vp.chestHz * 1.5;
        const g2 = ac.createGain();
        g2.gain.value = 0.30;
        h2.connect(g2); g2.connect(chestMix);

        const h3 = ac.createOscillator();
        h3.type = "sine";
        h3.frequency.value = vp.chestHz * 2.0;
        const g3 = ac.createGain();
        g3.gain.value = 0.14;
        h3.connect(g3); g3.connect(chestMix);

        // 25-27Hz gentle rumble amplitude modulator
        const amCarrier = ac.createGain();
        amCarrier.gain.value = 0.58;
        const amLfo = ac.createOscillator();
        amLfo.type = "sine";
        amLfo.frequency.value = vp.purrHz;
        const amDepth = ac.createGain();
        amDepth.gain.value = 0.40;
        amLfo.connect(amDepth);
        amDepth.connect(amCarrier.gain);

        // Dual-phase breathing envelope: ~2.4s cycle (1.1s inhale + 1.3s exhale)
        const breathGain = ac.createGain();
        breathGain.gain.value = 0.72;
        const breathLfo = ac.createOscillator();
        breathLfo.type = "sine";
        breathLfo.frequency.value = 1.0 / 2.4;
        const breathDepth = ac.createGain();
        breathDepth.gain.value = 0.24;
        breathLfo.connect(breathDepth);
        breathDepth.connect(breathGain.gain);

        const softLp = ac.createBiquadFilter();
        softLp.type = "lowpass";
        softLp.frequency.value = 185;
        softLp.Q.value = 0.7;

        const outGain = ac.createGain();
        outGain.gain.value = 0.0;

        chestMix.connect(amCarrier);
        amCarrier.connect(breathGain);
        breathGain.connect(softLp);
        softLp.connect(outGain);
        outGain.connect(masterGain);

        h1.start(); h2.start(); h3.start(); amLfo.start(); breathLfo.start();
        purrState = { h1, h2, h3, amLfo, breathLfo, outGain };
      } catch {
        return null;
      }
    } else {
      try {
        const t = ac.currentTime;
        purrState.h1.frequency.setTargetAtTime(vp.chestHz, t, 0.12);
        purrState.h2.frequency.setTargetAtTime(vp.chestHz * 1.5, t, 0.12);
        purrState.h3.frequency.setTargetAtTime(vp.chestHz * 2.0, t, 0.12);
        purrState.amLfo.frequency.setTargetAtTime(vp.purrHz, t, 0.12);
      } catch {}
    }
    return purrState;
  }

  function playCatPurr(breed, durationSec) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      const p = ensurePurrNodes(breed);
      if (!p) return;
      try {
        const t = ac.currentTime;
        const dur = Math.max(0.8, Math.min(4.2, Number(durationSec) || 2.4));
        const g = p.outGain.gain;
        g.cancelScheduledValues(t);
        // Smooth dual-phase inhale (1.1s) / exhale (1.3s) breath contour
        g.setTargetAtTime(0.24, t, 0.16);
        g.setTargetAtTime(0.18, t + Math.min(1.1, dur * 0.46), 0.20);
        g.setTargetAtTime(0.22, t + Math.min(1.5, dur * 0.62), 0.22);
        g.setTargetAtTime(0.0, t + dur, 0.36);
      } catch {}
    });
  }

  function playCatChirp(breed) {
    // Soft melodic cat trill/chirp ("mrrp!") on petting/greeting
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const dur = 0.24 + Math.random() * 0.05;
        const f0 = vp.f0 * 0.78 * (0.95 + Math.random() * 0.10);
        const fs = vp.formantScale;

        const osc = ac.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.56, t + dur * 0.68);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.78, t + dur);

        // Gentle 27Hz throat-roll FM trill for authentic "mrrp!" texture
        const trill = ac.createOscillator();
        trill.type = "sine";
        trill.frequency.setValueAtTime(27.5, t);
        const trillG = ac.createGain();
        trillG.gain.setValueAtTime(f0 * 0.055, t);
        trillG.gain.exponentialRampToValueAtTime(Math.max(4, f0 * 0.012), t + dur);
        trill.connect(trillG);
        trillG.connect(osc.frequency);

        const osc2 = ac.createOscillator();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(f0 * 2.0, t);
        osc2.frequency.exponentialRampToValueAtTime(f0 * 3.2, t + dur);
        const g2 = ac.createGain();
        g2.gain.value = 0.24;

        const mix = ac.createGain();
        mix.gain.value = 1.0;
        osc.connect(mix);
        osc2.connect(g2);
        g2.connect(mix);

        const formants = [
          { gain: 0.90, q: 3.4, freqs: [[0, 340 * fs], [dur * 0.6, 520 * fs], [dur, 620 * fs]] },
          { gain: 0.70, q: 4.2, freqs: [[0, 1080 * fs], [dur * 0.6, 1780 * fs], [dur, 2150 * fs]] },
          { gain: 0.28, q: 4.8, freqs: [[0, 2300 * fs], [dur, 2750 * fs]] },
        ];
        const env = [
          [dur * 0.16, 0.95, "lin"],
          [dur * 0.72, 0.84, "lin"],
          [dur, 0.02, "exp"],
        ];

        routeThroughFormantBank(ac, mix, t, dur, formants, env, 0.145);
        osc.start(t); osc.stop(t + dur + 0.04);
        osc2.start(t); osc2.stop(t + dur + 0.04);
        trill.start(t); trill.stop(t + dur + 0.04);
      } catch {}
    });
  }

  function playCatGroom(breed) {
    // Natural soft rhythmic tongue-lick: gentle low-passed wet tap + soft fur brush (NO white-noise static)
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const strokes = [0.0, 0.30];
        for (let i = 0; i < strokes.length; i++) {
          const s0 = t + strokes[i];
          // Soft wet tongue contact resonance (low-mid rounded bubble sweep)
          const tap = ac.createOscillator();
          tap.type = "sine";
          tap.frequency.setValueAtTime(290 / vp.sizeScale, s0);
          tap.frequency.exponentialRampToValueAtTime(520 / vp.sizeScale, s0 + 0.045);
          tap.frequency.exponentialRampToValueAtTime(260 / vp.sizeScale, s0 + 0.12);
          const tapG = ac.createGain();
          tapG.gain.setValueAtTime(0.0001, s0);
          tapG.gain.linearRampToValueAtTime(0.022, s0 + 0.018);
          tapG.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.125);
          tap.connect(tapG);
          tapG.connect(masterGain);
          tap.start(s0);
          tap.stop(s0 + 0.14);

          // Ultra-soft low-passed fur stroke (strictly <= 0.018 gain, warm low-mid, zero static)
          if (noiseBuf) {
            const src = ac.createBufferSource();
            src.buffer = noiseBuf;
            const lp = ac.createBiquadFilter();
            lp.type = "lowpass";
            lp.frequency.setValueAtTime(780, s0);
            lp.frequency.exponentialRampToValueAtTime(1120, s0 + 0.06);
            lp.frequency.exponentialRampToValueAtTime(520, s0 + 0.15);
            lp.Q.value = 0.8;
            const ng = ac.createGain();
            ng.gain.setValueAtTime(0.0001, s0);
            ng.gain.linearRampToValueAtTime(0.018, s0 + 0.032);
            ng.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.155);
            src.connect(lp);
            lp.connect(ng);
            ng.connect(masterGain);
            src.start(s0, Math.random() * 1.2, 0.17);
          }
        }
        // Subtle content chest purr during grooming
        const p = ensurePurrNodes(br);
        if (p) {
          p.outGain.gain.cancelScheduledValues(t);
          p.outGain.gain.setTargetAtTime(0.09, t, 0.18);
          p.outGain.gain.setTargetAtTime(0.0, t + 0.95, 0.32);
        }
      } catch {}
    });
  }

  // =========================================================================
  // DOG SYNTHESIS (Percussive Glottal Bark by Breed Size, Whine, Soft Pant, Paw)
  // =========================================================================

  function triggerSingleDogBark(ac, s0, vp, pitchMult, ampMult, durMult) {
    const f0 = vp.f0 * pitchMult * (0.95 + Math.random() * 0.10);
    const fs = vp.formantScale;
    const isLarge = vp.tier === "large";
    const isSmall = vp.tier === "small";
    const dur = (isLarge ? 0.185 : (isSmall ? 0.125 : 0.155)) * durMult;

    // Layer 1: Brief percussive chest-cavity thump
    const thump = ac.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(vp.chestHz * 1.15, s0);
    thump.frequency.exponentialRampToValueAtTime(Math.max(42, vp.chestHz * 0.48), s0 + 0.068);
    const thumpG = ac.createGain();
    const thumpPeak = (isLarge ? 0.18 : (isSmall ? 0.075 : 0.125)) * ampMult;
    thumpG.gain.setValueAtTime(0.0001, s0);
    thumpG.gain.linearRampToValueAtTime(thumpPeak, s0 + 0.008);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.074);
    thump.connect(thumpG);
    thumpG.connect(masterGain);
    thump.start(s0);
    thump.stop(s0 + 0.085);

    // Layer 2: 3-formant vocal tract burst (/w/->/u/->/f/ for deep woof, /a/->/r/->/f/ for bright arf/yip)
    const pitchArc = [
      [0.0, f0 * 0.86],
      [dur * 0.24, f0 * (isSmall ? 1.32 : 1.22)],
      [dur * 0.62, f0 * 0.94],
      [dur, f0 * 0.68],
    ];
    const src = createGlottalSource(ac, s0, dur, {
      f0,
      pitchPoints: pitchArc,
      subGain: isLarge ? 0.34 : (isSmall ? 0.10 : 0.22),
      sawGain: isLarge ? 0.42 : 0.34,
      triGain: 0.54,
      h2Gain: isSmall ? 0.24 : 0.16,
      vibHz: isSmall ? 7.2 : 5.2,
      vibDepth: 0.014,
      breathGain: 0.022,
    });

    const formants = isLarge
      ? [
          // Deep warm /w/ -> /u/ -> /f/ "WOOF!"
          { gain: 1.00, q: 2.8, freqs: [[0, 310 * fs], [dur * 0.32, 480 * fs], [dur, 340 * fs]] },
          { gain: 0.72, q: 3.4, freqs: [[0, 680 * fs], [dur * 0.35, 920 * fs], [dur, 700 * fs]] },
          { gain: 0.28, q: 4.2, freqs: [[0, 2050 * fs], [dur * 0.40, 2250 * fs], [dur, 1780 * fs]] },
        ]
      : [
          // Expressive /a/ -> /r/ -> /f/ "arf-woof!" / "yip-arf!"
          { gain: 0.95, q: 3.1, freqs: [[0, 620 * fs], [dur * 0.36, 520 * fs], [dur, 370 * fs]] },
          { gain: 0.78, q: 3.8, freqs: [[0, 1180 * fs], [dur * 0.38, 1440 * fs], [dur, 1020 * fs]] },
          { gain: 0.34, q: 4.6, freqs: [[0, 2380 * fs], [dur * 0.42, 2180 * fs], [dur, 1850 * fs]] },
        ];

    const env = [
      [dur * 0.12, 1.00, "lin"],
      [dur * 0.48, 0.78, "lin"],
      [dur, 0.02, "exp"],
    ];
    routeThroughFormantBank(ac, src, s0, dur, formants, env, 0.175 * ampMult);

    // Layer 3: Gentle mouth-release puff at /f/ tail (strictly <= 0.024 gain)
    if (noiseBuf) {
      const puffT = s0 + dur * 0.62;
      const pSrc = ac.createBufferSource();
      pSrc.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1050 * fs, puffT);
      bp.Q.value = 1.6;
      const pg = ac.createGain();
      pg.gain.setValueAtTime(0.0001, puffT);
      pg.gain.linearRampToValueAtTime(0.022 * ampMult, puffT + 0.012);
      pg.gain.exponentialRampToValueAtTime(0.0001, puffT + 0.052);
      pSrc.connect(bp);
      bp.connect(pg);
      pg.connect(masterGain);
      pSrc.start(puffT, Math.random() * 1.2, 0.06);
    }
  }

  function playDogBark(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeDogBreed(breed);
        const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
        const m = String(mood || "greeting").toLowerCase();

        if (m === "playful" || m === "single") {
          triggerSingleDogBark(ac, t, vp, 1.04, 1.0, 1.0);
        } else if (m === "petted") {
          triggerSingleDogBark(ac, t, vp, 1.08, 0.76, 0.85);
        } else if (m === "farewell") {
          const gap = vp.tier === "large" ? 0.22 : (vp.tier === "small" ? 0.145 : 0.18);
          triggerSingleDogBark(ac, t, vp, 1.02, 0.86, 0.96);
          triggerSingleDogBark(ac, t + gap, vp, 0.88, 0.72, 0.92);
        } else {
          // Happy greeting double-bark
          const gap = vp.tier === "large" ? 0.23 : (vp.tier === "small" ? 0.15 : 0.185);
          triggerSingleDogBark(ac, t, vp, 0.98, 0.95, 0.98);
          triggerSingleDogBark(ac, t + gap, vp, 1.10, 0.84, 0.90);
        }
      } catch {}
    });
  }

  function playDogWhine(breed) {
    // Affectionate soft sigh/whine
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeDogBreed(breed);
        const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
        const f0 = Math.max(230, vp.f0 * 1.48) * (0.95 + Math.random() * 0.10);
        const fs = vp.formantScale;
        const dur = 0.42;

        const src = createGlottalSource(ac, t, dur, {
          f0,
          pitchPoints: [
            [0, f0 * 1.14],
            [dur * 0.35, f0 * 1.02],
            [dur, f0 * 0.76],
          ],
          subGain: 0.08,
          sawGain: 0.14,
          triGain: 0.68,
          h2Gain: 0.16,
          vibHz: 5.8,
          vibDepth: 0.015,
          breathGain: 0.014,
        });

        const formants = [
          { gain: 0.92, q: 3.4, freqs: [[0, 380 * fs], [dur, 310 * fs]] },
          { gain: 0.62, q: 4.0, freqs: [[0, 980 * fs], [dur, 760 * fs]] },
          { gain: 0.22, q: 4.5, freqs: [[0, 2100 * fs], [dur, 1800 * fs]] },
        ];
        const env = [
          [dur * 0.16, 0.92, "lin"],
          [dur * 0.68, 0.68, "lin"],
          [dur, 0.02, "exp"],
        ];
        routeThroughFormantBank(ac, src, t, dur, formants, env, 0.105);
      } catch {}
    });
  }

  function playDogPant(breed) {
    // Gentle soft formant-filtered breathing pant (NEVER harsh static!)
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        if (!noiseBuf) return;
        const t = ac.currentTime;
        const br = normalizeDogBreed(breed);
        const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
        const fs = vp.formantScale;
        const step = vp.tier === "large" ? 0.19 : (vp.tier === "small" ? 0.135 : 0.16);
        for (let k = 0; k < 2; k++) {
          const s0 = t + k * step;
          const src = ac.createBufferSource();
          src.buffer = noiseBuf;

          // Two gentle vocal-cavity formants shaped softly
          const f1 = ac.createBiquadFilter();
          f1.type = "bandpass";
          f1.frequency.setValueAtTime((k === 0 ? 540 : 620) * fs, s0);
          f1.Q.value = 2.6;
          const g1 = ac.createGain();
          g1.gain.value = 0.65;

          const f2 = ac.createBiquadFilter();
          f2.type = "bandpass";
          f2.frequency.setValueAtTime((k === 0 ? 1180 : 1320) * fs, s0);
          f2.Q.value = 2.8;
          const g2 = ac.createGain();
          g2.gain.value = 0.35;

          const envG = ac.createGain();
          envG.gain.setValueAtTime(0.0001, s0);
          envG.gain.linearRampToValueAtTime(0.028, s0 + step * 0.28);
          envG.gain.exponentialRampToValueAtTime(0.0001, s0 + step * 0.85);

          src.connect(f1); f1.connect(g1); g1.connect(envG);
          src.connect(f2); f2.connect(g2); g2.connect(envG);
          envG.connect(masterGain);
          src.start(s0, Math.random() * 1.1, step * 0.92);
        }
      } catch {}
    });
  }

  function playDogPaw(breed) {
    playPetSfx("paw", "dog", breed);
  }

  // =========================================================================
  // PARROT SYNTHESIS (All 8 Species Calls, Soft Wing Flap & Talking Parrots)
  // =========================================================================

  function scheduleMelodicTone(ac, s0, cfg) {
    const dur = cfg.dur || 0.14;
    const osc = ac.createOscillator();
    osc.type = cfg.type || "sine";
    osc.frequency.setValueAtTime(cfg.f0, s0);
    if (cfg.f1) osc.frequency.exponentialRampToValueAtTime(cfg.f1, s0 + dur * (cfg.midFrac || 0.48));
    if (cfg.f2) osc.frequency.exponentialRampToValueAtTime(cfg.f2, s0 + dur);

    let mod = null;
    if (cfg.vibHz && cfg.vibDepth) {
      mod = ac.createOscillator();
      mod.type = "sine";
      mod.frequency.setValueAtTime(cfg.vibHz, s0);
      const mg = ac.createGain();
      mg.gain.setValueAtTime(cfg.vibDepth, s0);
      mod.connect(mg);
      mg.connect(osc.frequency);
    }

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, s0);
    g.gain.linearRampToValueAtTime(cfg.peak || 0.075, s0 + Math.min(0.025, dur * 0.22));
    g.gain.setValueAtTime((cfg.peak || 0.075) * 0.88, s0 + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, s0 + dur);

    let target = g;
    if (cfg.formantHz) {
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(cfg.formantHz, s0);
      bp.Q.value = cfg.formantQ || 2.2;
      osc.connect(bp);
      bp.connect(g);
    } else {
      osc.connect(g);
    }
    target.connect(masterGain);

    osc.start(s0);
    osc.stop(s0 + dur + 0.02);
    if (mod) {
      mod.start(s0);
      mod.stop(s0 + dur + 0.02);
    }
  }

  function playParrotCall(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeParrotBreed(breed);
        const m = String(mood || "greeting").toLowerCase();
        const isFarewell = m === "farewell";
        const j = 0.96 + Math.random() * 0.08;

        if (br === "african_grey") {
          // Clear melodic two-note human-like flute whistle + playful tongue click
          scheduleMelodicTone(ac, t, {
            type: "sine", f0: 1320 * j, f1: 1790 * j, f2: 1720 * j,
            dur: 0.16, peak: 0.082, vibHz: 5.5, vibDepth: 14,
          });
          scheduleMelodicTone(ac, t + 0.18, {
            type: "sine", f0: (isFarewell ? 1760 : 1860) * j, f1: (isFarewell ? 1420 : 1490) * j, f2: (isFarewell ? 1310 : 1560) * j,
            dur: 0.18, peak: 0.076, vibHz: 5.2, vibDepth: 12,
          });
          // Crisp playful beak/tongue click
          const clickT = t + 0.39;
          const clk = ac.createOscillator();
          clk.type = "triangle";
          clk.frequency.setValueAtTime(1180, clickT);
          clk.frequency.exponentialRampToValueAtTime(2450, clickT + 0.014);
          const cg = ac.createGain();
          cg.gain.setValueAtTime(0.0001, clickT);
          cg.gain.linearRampToValueAtTime(0.068, clickT + 0.003);
          cg.gain.exponentialRampToValueAtTime(0.0001, clickT + 0.020);
          clk.connect(cg); cg.connect(masterGain);
          clk.start(clickT); clk.stop(clickT + 0.026);
          return;
        }

        if (br === "cockatoo") {
          // Expressive resonant crest-call + cheerful bouncy vocal chirp
          const dur1 = 0.21;
          const src = createGlottalSource(ac, t, dur1, {
            f0: 880 * j,
            pitchPoints: [[0, 860 * j], [dur1 * 0.45, 1340 * j], [dur1, (isFarewell ? 920 : 1080) * j]],
            subGain: 0.05, sawGain: 0.22, triGain: 0.65, h2Gain: 0.22, vibHz: 18, vibDepth: 0.022, breathGain: 0.012,
          });
          routeThroughFormantBank(ac, src, t, dur1, [
            { gain: 0.85, q: 3.4, freqs: [[0, 1120], [dur1 * 0.5, 1520], [dur1, 1180]] },
            { gain: 0.55, q: 4.2, freqs: [[0, 2280], [dur1, 2450]] },
          ], [[0.03, 0.92, "lin"], [dur1 * 0.72, 0.76, "lin"], [dur1, 0.02, "exp"]], 0.092);
          scheduleMelodicTone(ac, t + 0.24, {
            type: "triangle", f0: 1580 * j, f1: 2220 * j, f2: 1880 * j,
            dur: 0.13, peak: 0.072, vibHz: 24, vibDepth: 36,
          });
          return;
        }

        if (br === "macaw") {
          // Rich warm harmonic tropical call (smooth formant-shaped, pleasant, never harsh)
          const dur1 = 0.26;
          const src = createGlottalSource(ac, t, dur1, {
            f0: 660 * j,
            pitchPoints: [[0, 640 * j], [dur1 * 0.38, 1020 * j], [dur1, (isFarewell ? 680 : 790) * j]],
            subGain: 0.10, sawGain: 0.24, triGain: 0.64, h2Gain: 0.24, vibHz: 14, vibDepth: 0.020, breathGain: 0.014,
          });
          routeThroughFormantBank(ac, src, t, dur1, [
            { gain: 0.92, q: 3.2, freqs: [[0, 920], [dur1 * 0.45, 1260], [dur1, 960]] },
            { gain: 0.62, q: 3.8, freqs: [[0, 1780], [dur1 * 0.5, 2120], [dur1, 1720]] },
            { gain: 0.24, q: 4.5, freqs: [[0, 2680], [dur1, 2450]] },
          ], [[0.035, 0.95, "lin"], [dur1 * 0.70, 0.78, "lin"], [dur1, 0.02, "exp"]], 0.095);
          if (!isFarewell) {
            scheduleMelodicTone(ac, t + 0.28, {
              type: "triangle", f0: 980 * j, f1: 1290 * j, f2: 1080 * j,
              dur: 0.14, peak: 0.068, formantHz: 1480, formantQ: 2.2,
            });
          }
          return;
        }

        if (br === "cockatiel") {
          // Sweet melodic 4-note whistling tune
          const melody = isFarewell
            ? [[0.0, 2280, 2020, 0.12], [0.13, 2040, 1820, 0.12], [0.26, 1850, 1620, 0.14], [0.42, 1660, 1480, 0.16]]
            : [[0.0, 1680, 2120, 0.11], [0.12, 2100, 1880, 0.11], [0.24, 1920, 2380, 0.13], [0.39, 2160, 2480, 0.15]];
          melody.forEach((n) => {
            scheduleMelodicTone(ac, t + n[0], {
              type: "sine", f0: n[1] * j, f1: n[2] * j, f2: n[2] * 0.98 * j,
              dur: n[3], peak: 0.072, vibHz: 5.8, vibDepth: 16,
            });
          });
          return;
        }

        if (br === "budgie") {
          // Lively rapid bubbly warbling chatter (5-6 bouncing chirplets)
          const notes = [1960, 2580, 2240, 2860, 2380, isFarewell ? 2020 : 2980];
          notes.forEach((freq, idx) => {
            scheduleMelodicTone(ac, t + idx * 0.062, {
              type: idx % 2 === 0 ? "sine" : "triangle",
              f0: freq * 0.88 * j,
              f1: freq * 1.12 * j,
              f2: freq * 0.96 * j,
              dur: 0.058,
              peak: 0.064,
              vibHz: 38,
              vibDepth: 55,
            });
          });
          return;
        }

        if (br === "amazon") {
          // Bright musical double-note trill
          scheduleMelodicTone(ac, t, {
            type: "triangle", f0: 1280 * j, f1: 1740 * j, f2: 1580 * j,
            dur: 0.165, peak: 0.078, vibHz: 22, vibDepth: 48, formantHz: 1850, formantQ: 2.0,
          });
          scheduleMelodicTone(ac, t + 0.18, {
            type: "sine", f0: 1560 * j, f1: (isFarewell ? 1360 : 1980) * j, f2: (isFarewell ? 1240 : 1860) * j,
            dur: 0.175, peak: 0.074, vibHz: 19, vibDepth: 34,
          });
          return;
        }

        if (br === "lovebird") {
          // Sweet crisp twin chirps
          [0.0, 0.125].forEach((off, idx) => {
            const mult = idx === 0 ? 1.0 : (isFarewell ? 0.92 : 1.08);
            scheduleMelodicTone(ac, t + off, {
              type: "sine",
              f0: 2380 * mult * j,
              f1: 3060 * mult * j,
              f2: 2620 * mult * j,
              dur: 0.088,
              peak: 0.066,
              vibHz: 30,
              vibDepth: 32,
            });
          });
          return;
        }

        // lorikeet: sparkly cheerful ascending trill
        const steps = isFarewell ? [2820, 2480, 2140, 1820] : [1760, 2140, 2540, 2960];
        steps.forEach((f, idx) => {
          scheduleMelodicTone(ac, t + idx * 0.068, {
            type: "sine",
            f0: f * 0.94 * j,
            f1: f * 1.08 * j,
            f2: f * j,
            dur: 0.074,
            peak: 0.065,
            vibHz: 26,
            vibDepth: 28,
          });
        });
      } catch {}
    });
  }

  function playParrotWingFlap(breed) {
    // Soft feathered aerodynamic wing-whoosh (180-420Hz low-mid flutter envelope, zero harsh static)
    if (!enabled || isSilentHeadless()) return;
    const nowMs = Date.now();
    if (nowMs - lastFlutterAt < 100) return;
    lastFlutterAt = nowMs;
    withRunningContext((ac) => {
      try {
        if (!noiseBuf) return;
        const t = ac.currentTime;
        const br = normalizeParrotBreed(breed);
        const vp = PARROT_VOICES[br] || PARROT_VOICES.macaw;
        const j = 0.92 + Math.random() * 0.16;

        // Primary low-mid feather air displacement envelope
        const src1 = ac.createBufferSource();
        src1.buffer = noiseBuf;
        const bp1 = ac.createBiquadFilter();
        bp1.type = "bandpass";
        bp1.frequency.setValueAtTime(vp.wingLow * j, t);
        bp1.frequency.exponentialRampToValueAtTime(vp.wingHigh * j, t + 0.044);
        bp1.frequency.exponentialRampToValueAtTime(vp.wingLow * 0.92 * j, t + 0.13);
        bp1.Q.value = 1.35;
        const g1 = ac.createGain();
        g1.gain.setValueAtTime(0.0001, t);
        g1.gain.linearRampToValueAtTime(0.145, t + 0.028);
        g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.135);
        src1.connect(bp1);
        bp1.connect(g1);
        g1.connect(masterGain);
        src1.start(t, Math.random() * 1.2, 0.15);

        // Ultra-soft feather-tip sweep (strictly gentle mid-band <= 0.024 gain)
        const src2 = ac.createBufferSource();
        src2.buffer = noiseBuf;
        const bp2 = ac.createBiquadFilter();
        bp2.type = "bandpass";
        bp2.frequency.setValueAtTime(880 * j, t + 0.008);
        bp2.frequency.exponentialRampToValueAtTime(1180 * j, t + 0.045);
        bp2.frequency.exponentialRampToValueAtTime(640 * j, t + 0.10);
        bp2.Q.value = 1.8;
        const g2 = ac.createGain();
        g2.gain.setValueAtTime(0.0001, t + 0.008);
        g2.gain.linearRampToValueAtTime(0.022, t + 0.032);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
        src2.connect(bp2);
        bp2.connect(g2);
        g2.connect(masterGain);
        src2.start(t + 0.008, Math.random() * 1.1, 0.115);
      } catch {}
    });
  }

  function playParrotIntroChirp(breed) {
    // Brief 135ms species signature intro chirp before speaking
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeParrotBreed(breed);
        const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;
        const base = 1350 * (vp.fShift / 1.44);
        scheduleMelodicTone(ac, t, {
          type: br === "macaw" ? "triangle" : "sine",
          f0: base * 0.88,
          f1: base * 1.24,
          f2: base * 1.06,
          dur: 0.125,
          peak: 0.068,
          vibHz: 24,
          vibDepth: 28,
        });
      } catch {}
    });
  }

  function stopParrotSpeech() {
    activeSpeechSeq += 1;
    if (speechCleanupTimer) { clearTimeout(speechCleanupTimer); speechCleanupTimer = 0; }
    if (speechFallbackTimer) { clearTimeout(speechFallbackTimer); speechFallbackTimer = 0; }
    try {
      if (typeof window !== "undefined" && window.speechSynthesis && typeof window.speechSynthesis.cancel === "function") {
        window.speechSynthesis.cancel();
      }
    } catch {}
    for (let i = 0; i < speechNodes.length; i++) {
      try { speechNodes[i].stop(); } catch {}
    }
    speechNodes = [];
  }

  function parseSpeechSyllables(text) {
    const clean = String(text || "").toLowerCase();
    const vowelRe = /[аяоёуюиыэеaeiouy]/g;
    const syllables = [];
    let m;
    while ((m = vowelRe.exec(clean)) !== null) {
      syllables.push({ ch: m[0], idx: m.index });
      if (syllables.length >= 14) break;
    }
    if (!syllables.length) {
      return [{ ch: "a", idx: 0 }, { ch: "e", idx: 1 }, { ch: "o", idx: 2 }];
    }
    return syllables;
  }

  function vowelFormants(ch) {
    if ("аяa".indexOf(ch) >= 0) return [760, 1320, 2520];
    if ("оёo".indexOf(ch) >= 0) return [520, 920, 2380];
    if ("уюu".indexOf(ch) >= 0) return [360, 820, 2240];
    if ("иыiy".indexOf(ch) >= 0) return [340, 2260, 2980];
    return [540, 1840, 2620]; // е/э/e
  }

  function playParrotSyllabicSpeech(text, breed, seq, onStart, onEnd) {
    // Offline WebAudio syllabic parrot-formant vocalizer fallback
    const br = normalizeParrotBreed(breed);
    const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;
    const syls = parseSpeechSyllables(text);
    const isQuestion = String(text || "").indexOf("?") >= 0;
    const isExcited = String(text || "").indexOf("!") >= 0;
    const sylDur = Math.max(0.11, Math.min(0.17, 0.145 / vp.rate));
    const totalMs = Math.max(950, Math.round((syls.length * (sylDur + 0.032) + 0.28) * 1000));

    if (typeof onStart === "function") {
      try { onStart(text, { engine: "formant", durationMs: totalMs, breed: br }); } catch {}
    }

    if (enabled && !isSilentHeadless()) {
      withRunningContext((ac) => {
        if (seq !== activeSpeechSeq) return;
        try {
          const baseT = ac.currentTime + 0.02;
          let cursor = baseT;
          for (let i = 0; i < syls.length; i++) {
            const s = syls[i];
            const frac = syls.length > 1 ? i / (syls.length - 1) : 0.5;
            const accented = (i === 0 || i === syls.length - 1 || i % 3 === 1);
            const dur = sylDur * (accented ? 1.12 : 0.88);
            let contour = 1.0 + Math.sin(frac * Math.PI) * 0.14;
            if (isQuestion && i === syls.length - 1) contour *= 1.28;
            if (isExcited && accented) contour *= 1.10;
            const f0 = vp.baseF0 * contour * (0.96 + Math.random() * 0.08);
            const vf = vowelFormants(s.ch);
            const fs = vp.fShift;

            const src = createGlottalSource(ac, cursor, dur, {
              f0,
              pitchPoints: [
                [0, f0 * 0.94],
                [dur * 0.45, f0 * (isQuestion && i === syls.length - 1 ? 1.24 : 1.08)],
                [dur, f0 * (isQuestion && i === syls.length - 1 ? 1.32 : 0.92)],
              ],
              subGain: 0.04,
              sawGain: 0.26,
              triGain: 0.62,
              h2Gain: 0.24,
              vibHz: 11.5,
              vibDepth: 0.018,
              breathGain: 0.012,
            });

            routeThroughFormantBank(
              ac,
              src,
              cursor,
              dur,
              [
                { gain: 0.92, q: 4.0, freqs: [[0, vf[0] * fs], [dur, vf[0] * fs * 1.04]] },
                { gain: 0.80, q: 4.8, freqs: [[0, vf[1] * fs], [dur, vf[1] * fs * 0.97]] },
                { gain: 0.36, q: 5.5, freqs: [[0, Math.min(4400, vf[2] * fs)], [dur, Math.min(4400, vf[2] * fs)]] },
              ],
              [
                [dur * 0.18, 0.95, "lin"],
                [dur * 0.72, 0.80, "lin"],
                [dur, 0.02, "exp"],
              ],
              accented ? 0.115 : 0.085
            );
            cursor += dur + 0.030;
          }
        } catch {}
      });
    }

    if (speechCleanupTimer) clearTimeout(speechCleanupTimer);
    speechCleanupTimer = setTimeout(() => {
      if (seq !== activeSpeechSeq) return;
      speechCleanupTimer = 0;
      if (typeof onEnd === "function") {
        try { onEnd(text, { engine: "formant", breed: br }); } catch {}
      }
    }, totalMs);
  }

  function pickSpeechVoice(voices, lang) {
    if (!Array.isArray(voices) || !voices.length) return null;
    const prefix = lang === "ru" ? "ru" : "en";
    const matching = voices.filter((v) => String(v.lang || "").toLowerCase().startsWith(prefix));
    if (!matching.length) return voices[0];
    // Prefer natural local voices if available
    const local = matching.find((v) => v.localService);
    return local || matching[0];
  }

  function speakParrot(text, breedOrOpts, onStartOrOpts, maybeOnEnd) {
    let rawBreed = breedOrOpts;
    let optsObj = onStartOrOpts;
    let onStart = null;
    let onEnd = null;
    let explicitLang = null;
    let volumeMul = 1.0;

    if (breedOrOpts && typeof breedOrOpts === "object") {
      rawBreed = breedOrOpts.breed || "african_grey";
      optsObj = breedOrOpts;
    }

    const br = normalizeParrotBreed(rawBreed);
    const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;

    if (typeof optsObj === "function") {
      onStart = optsObj;
      onEnd = typeof maybeOnEnd === "function" ? maybeOnEnd : null;
    } else if (optsObj && typeof optsObj === "object") {
      onStart = typeof optsObj.onStart === "function" ? optsObj.onStart : null;
      onEnd = typeof optsObj.onEnd === "function" ? optsObj.onEnd : null;
      explicitLang = optsObj.lang || null;
      if (typeof optsObj.volume === "number") volumeMul = clamp01(optsObj.volume);
    }

    const lang = detectLang(explicitLang, text);
    const spokenText = (typeof text === "string" && text.trim().length > 0)
      ? text.trim()
      : getParrotPhrase(br, lang);

    stopParrotSpeech();
    const seq = ++activeSpeechSeq;

    // Non-talking parrots respond with cheerful species musical whistle + cute subtitle reaction
    if (!vp.canTalk) {
      const displayText = (typeof text === "string" && text.trim().length > 0)
        ? text.trim()
        : getParrotPhrase(br, lang);
      const durationMs = 1550;
      if (typeof onStart === "function") {
        try { onStart(displayText, { engine: "whistle", canTalk: false, durationMs, breed: br }); } catch {}
      }
      playParrotCall(br, "whistle");
      speechCleanupTimer = setTimeout(() => {
        if (seq !== activeSpeechSeq) return;
        speechCleanupTimer = 0;
        if (typeof onEnd === "function") {
          try { onEnd(displayText, { engine: "whistle", canTalk: false, breed: br }); } catch {}
        }
      }, durationMs);
      return { text: displayText, canTalk: false, breed: br };
    }

    // Talking breeds: brief 140ms species intro chirp, then SpeechSynthesis or offline formant fallback
    playParrotIntroChirp(br);

    const canTryTts = enabled && !isSilentHeadless() &&
      typeof window !== "undefined" &&
      window.speechSynthesis &&
      typeof window.SpeechSynthesisUtterance === "function";

    const startSpeechAfterIntro = () => {
      if (seq !== activeSpeechSeq) return;
      if (!canTryTts) {
        playParrotSyllabicSpeech(spokenText, br, seq, onStart, onEnd);
        return;
      }

      let voices = [];
      try {
        voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      } catch {
        voices = [];
      }
      if (!voices || voices.length === 0) {
        playParrotSyllabicSpeech(spokenText, br, seq, onStart, onEnd);
        return;
      }

      let started = false;
      let finished = false;
      const finishOnce = (engineTag) => {
        if (finished || seq !== activeSpeechSeq) return;
        finished = true;
        if (speechCleanupTimer) { clearTimeout(speechCleanupTimer); speechCleanupTimer = 0; }
        if (speechFallbackTimer) { clearTimeout(speechFallbackTimer); speechFallbackTimer = 0; }
        if (typeof onEnd === "function") {
          try { onEnd(spokenText, { engine: engineTag, canTalk: true, breed: br }); } catch {}
        }
      };

      try {
        const utt = new window.SpeechSynthesisUtterance(spokenText);
        const voice = pickSpeechVoice(voices, lang);
        if (voice) utt.voice = voice;
        utt.lang = lang === "ru" ? "ru-RU" : "en-US";
        utt.pitch = vp.pitch;
        utt.rate = vp.rate;
        utt.volume = Math.max(0.15, Math.min(1.0, effectiveMasterVolume() * 1.15 * volumeMul));

        utt.onstart = () => {
          if (seq !== activeSpeechSeq || started) return;
          started = true;
          if (speechFallbackTimer) { clearTimeout(speechFallbackTimer); speechFallbackTimer = 0; }
          if (typeof onStart === "function") {
            try { onStart(spokenText, { engine: "tts", canTalk: true, breed: br }); } catch {}
          }
        };
        utt.onend = () => finishOnce("tts");
        utt.onerror = () => {
          if (seq !== activeSpeechSeq || finished) return;
          if (!started) {
            started = true;
            if (speechFallbackTimer) { clearTimeout(speechFallbackTimer); speechFallbackTimer = 0; }
            playParrotSyllabicSpeech(spokenText, br, seq, onStart, onEnd);
          } else {
            finishOnce("tts");
          }
        };

        window.speechSynthesis.speak(utt);

        // If TTS doesn't kick off within 320ms (offline / sandboxed WebView), fall back smoothly
        speechFallbackTimer = setTimeout(() => {
          speechFallbackTimer = 0;
          if (seq !== activeSpeechSeq || started || finished) return;
          started = true;
          try { window.speechSynthesis.cancel(); } catch {}
          playParrotSyllabicSpeech(spokenText, br, seq, onStart, onEnd);
        }, 320);

        // Absolute safety guard so speech bubble & beak chatter NEVER stick open
        const estMaxMs = Math.max(2600, Math.min(9500, spokenText.length * 140 + 1800));
        speechCleanupTimer = setTimeout(() => finishOnce("tts"), estMaxMs);
      } catch {
        playParrotSyllabicSpeech(spokenText, br, seq, onStart, onEnd);
      }
    };

    if (enabled && !isSilentHeadless()) {
      setTimeout(startSpeechAfterIntro, 140);
    } else {
      startSpeechAfterIntro();
    }

    return { text: spokenText, canTalk: true, breed: br };
  }

  // =========================================================================
  // UNIFIED PET ROUTING & BACKWARDS-COMPATIBLE ALIASES
  // =========================================================================

  function playPetSfx(kind, species, breed) {
    if (!enabled || isSilentHeadless()) return;
    const nowMs = Date.now();
    if (kind === "paw") {
      if (nowMs - lastPawAt < 105) return;
      lastPawAt = nowMs;
      withRunningContext((ac) => {
        try {
          const t = ac.currentTime;
          pawSide = 1 - pawSide;
          const isDog = species === "dog";
          const sizeScale = isDog
            ? (DOG_VOICES[normalizeDogBreed(breed)] || DOG_VOICES.golden_retriever).sizeScale
            : (CAT_VOICES[normalizeCatBreed(breed)] || CAT_VOICES.ginger_tabby).sizeScale;
          const pitchJitter = (0.92 + Math.random() * 0.18 + (pawSide ? 0.04 : -0.04)) / Math.sqrt(Math.max(0.7, sizeScale));
          const peak = (isDog ? 0.135 : 0.095) * Math.min(1.25, Math.max(0.72, sizeScale * 0.92));

          // Layer 1: Warm padded wooden floor thud
          const osc = ac.createOscillator();
          osc.type = "triangle";
          const f0 = (isDog ? 158 : 190) * pitchJitter;
          osc.frequency.setValueAtTime(f0, t);
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, f0 * 0.42), t + 0.046);
          const og = ac.createGain();
          og.gain.setValueAtTime(0.0001, t);
          og.gain.linearRampToValueAtTime(peak, t + 0.005);
          og.gain.exponentialRampToValueAtTime(0.0001, t + 0.054);
          osc.connect(og);
          og.connect(masterGain);
          osc.start(t);
          osc.stop(t + 0.062);

          // Layer 2: Soft low-mid pad/nail floor touch (strictly gentle, no harsh click)
          if (noiseBuf) {
            const src = ac.createBufferSource();
            src.buffer = noiseBuf;
            const bp = ac.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime((isDog ? 840 : 1020) * pitchJitter, t);
            bp.Q.value = 1.9;
            const ng = ac.createGain();
            ng.gain.setValueAtTime(0.0001, t);
            ng.gain.linearRampToValueAtTime(Math.min(0.055, peak * 0.48), t + 0.004);
            ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
            src.connect(bp);
            bp.connect(ng);
            ng.connect(masterGain);
            src.start(t, Math.random() * 1.4, 0.045);
          }
        } catch {}
      });
      return;
    }

    if (kind === "flutter" || kind === "wing") {
      playParrotWingFlap(breed);
    }
  }

  function playPetVoice(species, kind, breed) {
    if (!enabled || isSilentHeadless()) return;
    const sp = String(species || "cat").toLowerCase();
    const k = String(kind || "greeting").toLowerCase();

    if (sp === "cat") {
      if (k === "purr") return playCatPurr(breed);
      if (k === "groom") return playCatGroom(breed);
      if (k === "chirp" || k === "trill") return playCatChirp(breed);
      if (k === "farewell") return playCatMeow(breed, "farewell");
      return playCatMeow(breed, k === "meow" ? undefined : k);
    }
    if (sp === "dog") {
      if (k === "pant") return playDogPant(breed);
      if (k === "whine" || k === "sigh") return playDogWhine(breed);
      if (k === "paw") return playDogPaw(breed);
      if (k === "farewell") return playDogBark(breed, "farewell");
      if (k === "yip") return playDogBark(breed, "greeting");
      return playDogBark(breed, k === "bark" ? "playful" : k);
    }
    if (sp === "parrot") {
      if (k === "flutter" || k === "wing") return playParrotWingFlap(breed);
      return playParrotCall(breed, k);
    }
  }

  function playPetSound(species, kind, breed) {
    if (!enabled || isSilentHeadless()) return;
    if (kind === "paw" || kind === "flutter" || kind === "wing") {
      playPetSfx(kind, species, breed);
      return;
    }
    playPetVoice(species, kind, breed);
  }

  function playCatSound(kind, breed) {
    playPetSound("cat", kind || "meow", breed);
  }

  function playDogSound(kind, breed) {
    playPetSound("dog", kind || "bark", breed);
  }

  function playParrotSound(kind, breed) {
    playPetSound("parrot", kind || "chirp", breed);
  }

  // =========================================================================
  // ROOM, BOOK, PAGE, PROP & WEATHER AMBIENT AUDIO
  // =========================================================================

  function playBookHover() {
    if (!enabled || isSilentHeadless()) return;
    const nowMs = Date.now();
    if (nowMs - lastHoverAt < 90) return;
    lastHoverAt = nowMs;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const filt = ac.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(1600, t);
      filt.frequency.exponentialRampToValueAtTime(2800, t + 0.05);
      filt.Q.value = 1.6;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.032, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      src.connect(filt);
      filt.connect(g);
      g.connect(masterGain);
      src.start(t, Math.random() * 1.5, 0.065);
    } catch {}
  }

  function playBookPick() {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const filt = ac.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(850, t);
      filt.frequency.exponentialRampToValueAtTime(2200, t + 0.14);
      filt.Q.value = 1.1;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      src.connect(filt);
      filt.connect(g);
      g.connect(masterGain);
      src.start(t, Math.random() * 1.0, 0.18);
    } catch {}
  }

  function playBookPlace() {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(142, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.095);
      const og = ac.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.26, t + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.115);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.13);

      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const filt = ac.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.setValueAtTime(1400, t);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.09, t + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(masterGain);
      src.start(t, Math.random() * 1.2, 0.13);
    } catch {}
  }

  function playBookOpen() {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(118, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.11);
      const og = ac.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.18, t + 0.01);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.14);

      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1100, t + 0.03);
      bp.frequency.exponentialRampToValueAtTime(3000, t + 0.21);
      bp.frequency.exponentialRampToValueAtTime(950, t + 0.36);
      bp.Q.value = 0.85;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.03);
      g.gain.linearRampToValueAtTime(0.22, t + 0.11);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      src.start(t + 0.03, Math.random() * 1.1, 0.42);
    } catch {}
  }

  function playBookClose() {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(106, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.15);
      const og = ac.createGain();
      og.gain.setValueAtTime(0.0001, t + 0.05);
      og.gain.linearRampToValueAtTime(0.24, t + 0.06);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(t + 0.05);
      osc.stop(t + 0.19);
    } catch {}
  }

  function playPageTurn(direction, condition) {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || !whiteBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const aged = condition === "aged";
      const fwd = direction >= 0;

      const s1 = ac.createBufferSource();
      s1.buffer = whiteBuf;
      const hp = ac.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.setValueAtTime(aged ? 3400 : 2400, t);
      hp.frequency.exponentialRampToValueAtTime(aged ? 4600 : 3300, t + 0.09);
      hp.Q.value = aged ? 1.8 : 1.1;
      const g1 = ac.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.linearRampToValueAtTime(aged ? 0.11 : 0.075, t + 0.028);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      s1.connect(hp);
      hp.connect(g1);
      g1.connect(masterGain);
      s1.start(t, Math.random() * 0.7, 0.14);

      const s2 = ac.createBufferSource();
      s2.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      const f0 = fwd ? 920 : 1120;
      const f1 = aged ? 3850 : 2950;
      bp.frequency.setValueAtTime(f0, t + 0.02);
      bp.frequency.exponentialRampToValueAtTime(f1, t + 0.20);
      bp.frequency.exponentialRampToValueAtTime(1050, t + 0.42);
      bp.Q.value = aged ? 1.25 : 0.75;
      const g2 = ac.createGain();
      g2.gain.setValueAtTime(0.0001, t + 0.02);
      g2.gain.linearRampToValueAtTime(aged ? 0.24 : 0.19, t + 0.14);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
      s2.connect(bp);
      bp.connect(g2);
      g2.connect(masterGain);
      s2.start(t + 0.02, Math.random() * 1.1, 0.46);

      const s3 = ac.createBufferSource();
      s3.buffer = noiseBuf;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(760, t + 0.34);
      const g3 = ac.createGain();
      g3.gain.setValueAtTime(0.0001, t + 0.34);
      g3.gain.linearRampToValueAtTime(0.085, t + 0.36);
      g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
      s3.connect(lp);
      lp.connect(g3);
      g3.connect(masterGain);
      s3.start(t + 0.34, Math.random() * 1.0, 0.14);
    } catch {}
  }

  function playDrawScratch(tool) {
    if (!enabled || isSilentHeadless()) return;
    const nowMs = Date.now();
    const minGap = tool === "highlighter" ? 110 : 58;
    if (nowMs - lastScratchAt < minGap) return;
    lastScratchAt = nowMs;
    const ac = ensureContext();
    if (!ac || !whiteBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = whiteBuf;
      const filt = ac.createBiquadFilter();
      filt.type = "bandpass";
      let freq = 3200, q = 2.0, gain = 0.032, dur = 0.045;
      if (tool === "pencil") { freq = 4200; q = 1.6; gain = 0.042; dur = 0.05; }
      else if (tool === "highlighter" || tool === "highlighter2") { freq = 1350; q = 0.8; gain = 0.024; dur = 0.095; }
      else if (tool === "eraser") { freq = 620; q = 0.7; gain = 0.05; dur = 0.075; }
      filt.frequency.setValueAtTime(freq + (Math.random() - 0.5) * 420, t);
      filt.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(masterGain);
      src.start(t, Math.random() * 0.9, dur + 0.015);
    } catch {}
  }

  function playHailTap() {
    if (!enabled || !activeMode || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const wi = clamp01(currentOpts.weatherIntensity);
      const osc = ac.createOscillator();
      osc.type = "sine";
      const f = 2200 + Math.random() * 3100;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.025);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((0.025 + Math.random() * 0.045) * wi, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.04);
    } catch {}
  }

  function playRockingCreak() {
    if (!enabled || !activeMode || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(132, t + 0.18);
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(340, t);
      bp.Q.value = 5.5;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
      osc.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.23);
    } catch {}
  }

  function playWatchTick() {
    if (!enabled || !activeMode || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      tickPhase = 1 - tickPhase;
      const osc = ac.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(tickPhase ? 2900 : 2450, t);
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = tickPhase ? 3000 : 2500;
      bp.Q.value = 4.0;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.015, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      osc.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.018);
    } catch {}
  }

  function playThunder() {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(220, t);
      lp.frequency.exponentialRampToValueAtTime(55, t + 2.1);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
      src.connect(lp);
      lp.connect(g);
      g.connect(masterGain);
      src.start(t, 0, 2.4);
    } catch {}
  }

  function clearFxTimers() {
    if (hailTimer) { clearInterval(hailTimer); hailTimer = 0; }
    if (rockTimer) { clearInterval(rockTimer); rockTimer = 0; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
    if (fireCrackleTimer) { clearTimeout(fireCrackleTimer); fireCrackleTimer = 0; }
    if (fireCrackleBurstTimer) { clearTimeout(fireCrackleBurstTimer); fireCrackleBurstTimer = 0; }
  }

  function playFireCrackleEvent() {
    if (!enabled || !activeMode || currentOpts.fire === false || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const r = Math.random();
      if (r < 0.55) {
        const dur = 0.004 + Math.random() * 0.005;
        const src = ac.createBufferSource();
        src.buffer = whiteBuf || noiseBuf;
        const hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(3200 + Math.random() * 3200, t);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.055 + Math.random() * 0.055, t + 0.001);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.004);
        src.connect(hp); hp.connect(g); g.connect(masterGain);
        src.start(t, Math.random() * 0.8, dur + 0.01);
      } else if (r < 0.87) {
        const offsets = [0, 0.006 + Math.random() * 0.012];
        offsets.forEach((off, idx) => {
          const s0 = t + off;
          const src = ac.createBufferSource();
          src.buffer = whiteBuf || noiseBuf;
          const bp = ac.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1500 + Math.random() * 1900, s0);
          bp.Q.value = 3.2 + Math.random() * 1.8;
          const g = ac.createGain();
          const peak = (idx === 0 ? 0.13 : 0.085) * (0.65 + Math.random() * 0.45);
          g.gain.setValueAtTime(0.0001, s0);
          g.gain.linearRampToValueAtTime(peak, s0 + 0.0015);
          g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.018);
          src.connect(bp); bp.connect(g); g.connect(masterGain);
          src.start(s0, Math.random() * 0.7, 0.025);
        });
      } else {
        const osc = ac.createOscillator();
        osc.type = "triangle";
        const f0 = 260 + Math.random() * 320;
        osc.frequency.setValueAtTime(f0, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.42, t + 0.045);
        const og = ac.createGain();
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.085 + Math.random() * 0.045, t + 0.002);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        osc.connect(og); og.connect(masterGain);
        osc.start(t); osc.stop(t + 0.065);

        const src = ac.createBufferSource();
        src.buffer = whiteBuf || noiseBuf;
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(2200 + Math.random() * 1600, t);
        bp.Q.value = 2.0;
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(0.11, t + 0.0015);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
        src.connect(bp); bp.connect(ng); ng.connect(masterGain);
        src.start(t, Math.random() * 0.8, 0.03);
      }
    } catch {}
  }

  function scheduleFireCrackle() {
    if (fireCrackleTimer) { clearTimeout(fireCrackleTimer); fireCrackleTimer = 0; }
    if (!enabled || !activeMode || currentOpts.fire === false || isSilentHeadless()) return;
    const delay = 55 + Math.round(Math.random() * 325);
    fireCrackleTimer = setTimeout(() => {
      fireCrackleTimer = 0;
      if (!enabled || !activeMode || currentOpts.fire === false || isSilentHeadless()) return;
      playFireCrackleEvent();
      if (Math.random() < 0.24) {
        if (fireCrackleBurstTimer) clearTimeout(fireCrackleBurstTimer);
        fireCrackleBurstTimer = setTimeout(() => {
          fireCrackleBurstTimer = 0;
          playFireCrackleEvent();
        }, 18 + Math.round(Math.random() * 36));
      }
      scheduleFireCrackle();
    }, delay);
  }

  function playFlameWhoosh(intensity) {
    if (!enabled || isSilentHeadless()) return;
    const now = performance.now();
    if (now - lastWhooshAt < 220) return;
    lastWhooshAt = now;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const amp = Math.min(0.035, Math.max(0.006, (Number(intensity) || 0.5) * 0.032));
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(320, t);
      bp.frequency.exponentialRampToValueAtTime(680, t + 0.042);
      bp.frequency.exponentialRampToValueAtTime(340, t + 0.095);
      bp.Q.value = 1.4;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.032);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
      src.connect(bp); bp.connect(g); g.connect(masterGain);
      src.start(t, Math.random() * 1.2, 0.12);
    } catch {}
  }

  function syncFxTimers() {
    clearFxTimers();
    if (!enabled || !activeMode || isSilentHeadless()) return;
    if (currentOpts.fire !== false) {
      scheduleFireCrackle();
    }
    const win = String(currentOpts.windowMode || "warm");
    if (win === "hail") {
      const wi = clamp01(currentOpts.weatherIntensity);
      const interval = Math.max(90, Math.round(280 - wi * 165));
      hailTimer = setInterval(() => {
        if (Math.random() < 0.78) playHailTap();
      }, interval);
    }
    if (currentOpts.seating === "rocking_chair") {
      rockTimer = setInterval(() => {
        if (Math.random() < 0.65) playRockingCreak();
      }, 3600);
    }
    if (currentOpts.hasPocketWatch) {
      tickTimer = setInterval(playWatchTick, 1000);
    }
  }

  function ensureAmbient() {
    const ac = ensureContext();
    if (!ac || !noiseBuf || !crackleBuf) return null;
    if (ambientNodes) return ambientNodes;
    try {
      const fireSrc = ac.createBufferSource();
      fireSrc.buffer = whiteBuf || noiseBuf;
      fireSrc.loop = true;
      const fireBp = ac.createBiquadFilter();
      fireBp.type = "bandpass";
      fireBp.frequency.value = 3900;
      fireBp.Q.value = 0.85;
      const firePan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (firePan) firePan.pan.value = 0.42;
      const fireGain = ac.createGain();
      fireGain.gain.value = 0;
      fireSrc.connect(fireBp);
      fireBp.connect(fireGain);
      if (firePan) { fireGain.connect(firePan); firePan.connect(masterGain); }
      else fireGain.connect(masterGain);
      fireSrc.start();

      const rumbleSrc = ac.createBufferSource();
      rumbleSrc.buffer = noiseBuf;
      rumbleSrc.loop = true;
      const rumbleLp = ac.createBiquadFilter();
      rumbleLp.type = "lowpass";
      rumbleLp.frequency.value = 152;
      const rumbleLfo1 = ac.createOscillator();
      rumbleLfo1.type = "sine";
      rumbleLfo1.frequency.value = 0.23;
      const rumbleLfo1G = ac.createGain();
      rumbleLfo1G.gain.value = 38;
      rumbleLfo1.connect(rumbleLfo1G);
      rumbleLfo1G.connect(rumbleLp.frequency);
      rumbleLfo1.start();

      const rumbleLfo2 = ac.createOscillator();
      rumbleLfo2.type = "sine";
      rumbleLfo2.frequency.value = 0.59;
      const rumbleLfo2G = ac.createGain();
      rumbleLfo2G.gain.value = 19;
      rumbleLfo2.connect(rumbleLfo2G);
      rumbleLfo2G.connect(rumbleLp.frequency);
      rumbleLfo2.start();

      const rumbleGain = ac.createGain();
      rumbleGain.gain.value = 0;
      rumbleSrc.connect(rumbleLp);
      rumbleLp.connect(rumbleGain);
      rumbleGain.connect(masterGain);
      rumbleSrc.start();

      const rainSrc = ac.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainLp = ac.createBiquadFilter();
      rainLp.type = "bandpass";
      rainLp.frequency.value = 1100;
      rainLp.Q.value = 0.45;
      const windowPan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (windowPan) windowPan.pan.value = -0.42;
      const rainGain = ac.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainLp);
      rainLp.connect(rainGain);
      if (windowPan) { rainGain.connect(windowPan); windowPan.connect(masterGain); }
      else rainGain.connect(masterGain);
      rainSrc.start();

      const windSrc = ac.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windLp = ac.createBiquadFilter();
      windLp.type = "lowpass";
      windLp.frequency.value = 260;
      const windGain = ac.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windLp);
      windLp.connect(windGain);
      windGain.connect(masterGain);
      windSrc.start();

      ambientNodes = { fireSrc, fireGain, rumbleSrc, rumbleGain, rainSrc, rainGain, windSrc, windGain, rainLp };
      return ambientNodes;
    } catch {
      return null;
    }
  }

  function setAmbient(opts) {
    const o = opts || {};
    currentOpts = Object.assign({}, currentOpts, o);
    enabled = currentOpts.enabled !== false;
    activeMode = true;
    applyMasterGain(0.12);
    if (!enabled || isSilentHeadless()) {
      clearFxTimers();
      if (purrState && purrState.outGain && ctx) purrState.outGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      if (ambientNodes && ctx) {
        ambientNodes.fireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
        ambientNodes.rumbleGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
        ambientNodes.rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
        ambientNodes.windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      }
      return;
    }
    syncFxTimers();
    if (!ctx && !o.forceStart) return;
    const nodes = ensureAmbient();
    if (!nodes || !ctx) return;
    const wi = clamp01(currentOpts.weatherIntensity);
    const win = String(currentOpts.windowMode || "warm");
    const fireOn = currentOpts.fire !== false;
    nodes.fireGain.gain.setTargetAtTime(fireOn ? 0.042 : 0, ctx.currentTime, 0.22);
    nodes.rumbleGain.gain.setTargetAtTime(fireOn ? 0.14 : 0, ctx.currentTime, 0.25);
    const rainTarget = win === "storm" ? 0.30 * wi : (win === "hail" ? 0.24 * wi : (win === "rain" ? 0.22 * wi : 0));
    nodes.rainGain.gain.setTargetAtTime(rainTarget, ctx.currentTime, 0.25);
    nodes.rainLp.frequency.setTargetAtTime(win === "hail" ? 1950 : (win === "storm" ? 1450 : 1050), ctx.currentTime, 0.25);
    const windTarget = win === "storm" ? 0.24 * wi : (win === "hail" ? 0.20 * wi : (win === "snow" ? 0.16 * wi : (win === "night" ? 0.08 : 0.02)));
    nodes.windGain.gain.setTargetAtTime(windTarget, ctx.currentTime, 0.25);
  }

  function unlock(opts) {
    if (isSilentHeadless()) return;
    ensureContext();
    setAmbient(Object.assign({}, opts || {}, { forceStart: true }));
  }

  function stopAmbient() {
    activeMode = false;
    clearFxTimers();
    stopParrotSpeech();
    if (purrState && purrState.outGain && ctx) {
      try { purrState.outGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08); } catch {}
    }
    if (ambientNodes && ctx) {
      try {
        ambientNodes.fireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.rumbleGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      } catch {}
    }
    if (ctx && ctx.state === "running") {
      setTimeout(() => {
        if (!activeMode && ctx && ctx.state === "running") {
          try { ctx.suspend(); } catch {}
        }
      }, 260);
    }
  }

  function playPropSlide(mat) {
    if (!enabled || isSilentHeadless()) return;
    const now = performance.now();
    if (now - lastSlideAt < 180) return;
    lastSlideAt = now;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = mat === "glass" ? 1900 : (mat === "brass" ? 1350 : (mat === "ceramic" ? 950 : 620));
      bp.Q.value = mat === "wood" ? 1.8 : 2.6;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      src.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      src.start(t, Math.random() * 1.1, 0.11);
    } catch {}
  }

  function playPropPlace(mat) {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      if (mat === "brass" || mat === "glass") {
        const osc = ac.createOscillator();
        osc.type = "sine";
        const f = mat === "glass" ? 2150 : 880;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.88, t + 0.09);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(mat === "glass" ? 0.045 : 0.055, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.12);
      }
      if (noiseBuf) {
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = mat === "ceramic" ? 520 : 340;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(mat === "ceramic" ? 0.095 : 0.065, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        src.connect(lp);
        lp.connect(g);
        g.connect(masterGain);
        src.start(t, Math.random() * 0.8, 0.08);
      }
    } catch {}
  }

  function playPropBump(mat, intensity) {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    const amp = clamp01((Number(intensity) || 0.35) * 0.85);
    if (amp < 0.05) return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "triangle";
      const baseF = mat === "glass" ? 2650 : (mat === "brass" ? 1120 : (mat === "ceramic" ? 1480 : 420));
      osc.frequency.setValueAtTime(baseF * (0.94 + Math.random() * 0.12), t);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.72, t + 0.065);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055 * amp, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.1);
    } catch {}
  }

  function playSeatSettle(seatId) {
    if (!enabled || isSilentHeadless()) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      if (seatId === "chair" || seatId === "rocking_chair") {
        playRockingCreak();
        return;
      }
      if (noiseBuf) {
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        const lp = ac.createBiquadFilter();
        lp.type = "bandpass";
        lp.frequency.setValueAtTime(seatId === "bed" ? 560 : 420, t);
        lp.Q.value = 0.7;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(seatId === "bed" ? 0.085 : 0.07, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        src.connect(lp);
        lp.connect(g);
        g.connect(masterGain);
        src.start(t, Math.random() * 0.9, 0.36);
      }
    } catch {}
  }

  function setDucking(active) {
    ducked = Boolean(active);
    applyMasterGain(0.18);
  }

  function setVolume(vol) {
    currentOpts.volume = clamp01(vol);
    applyMasterGain(0.08);
  }

  const audioApi = {
    // Core room / book / prop SFX
    playBookHover,
    playBookPick,
    playBookPlace,
    playBookOpen,
    playBookClose,
    playPageTurn,
    playDrawScratch,
    playPropSlide,
    playPropPlace,
    playPropBump,
    playSeatSettle,
    playFlameWhoosh,
    playRockingCreak,
    playWatchTick,
    playThunder,
    // Upgraded multi-formant per-breed animal & talking parrot engine
    playCatMeow,
    playCatPurr,
    playCatChirp,
    playCatGroom,
    playCatSound,
    playDogBark,
    playDogPant,
    playDogWhine,
    playDogPaw,
    playDogSound,
    playParrotCall,
    playParrotWingFlap,
    playParrotSound,
    speakParrot,
    stopParrotSpeech,
    getParrotPhrase,
    canParrotTalk,
    CAN_TALK_BREEDS,
    PARROT_PHRASES,
    // Backwards-compatible unified pet aliases
    playPetSound,
    playPetVoice,
    playPetSfx,
    // Ambient & mixer controls
    setAmbient,
    setVolume,
    setDucking,
    unlock,
    stopAmbient,
    isSilentHeadless,
  };

  window.STORM_SANCTUARY_AUDIO = audioApi;
  window.StormSanctuaryAudio = audioApi;
})();
