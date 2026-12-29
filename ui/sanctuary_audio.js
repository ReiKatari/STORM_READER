/* STORM READER - Real Recorded Animal Voice Packs, ParrotSyrinxDSP, Persistent Parrot Memory & Mic Listener
 * Soft-knee -4dB master limiter, STORM_QA_SILENT_BG guard, LRU SampleVoiceBank across all 36 breeds,
 * 4-tier Talking Parrots (Memory Voice -> Signature Raspy Clips -> Offline Piper Syrinx -> Avian Chatter),
 * local-only IndexedDB ParrotMemoryStore & user-gesture ParrotMicListener.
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
  let samplePurrState = null;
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
  let micDucked = false;
  let visibilityBound = false;

  // Talking parrot speech state + live AnalyserNode for beak lip-sync
  let activeSpeechSeq = 0;
  let speechCleanupTimer = 0;
  let speechFallbackTimer = 0;
  let speechNodes = [];
  let activeSpeechAnalyser = null;
  let speechAnalyserFloat = null;
  let speechAnalyserBytes = null;
  let speechRmsSmoothed = 0;
  let isParrotSpeaking = false;
  const clipRoundRobin = new Map();
  const workletLoadedContexts = typeof WeakSet !== "undefined" ? new WeakSet() : null;

  const CAN_TALK_BREEDS = new Set(["african_grey", "macaw", "cockatoo", "amazon", "budgie"]);

  // =========================================================================
  // ALL 36 BREED VOICE PROFILES (14 CATS + 14 DOGS + 8 PARROTS)
  // Every breed has its OWN distinct real recorded sampleSpec + procedural fallback
  // =========================================================================

  const CAT_VOICES = {
    maine_coon: {
      f0: 385, formantScale: 0.87, sizeScale: 1.15, subGain: 0.24, nasalQ: 4.0, purrHz: 25.0, chestHz: 48,
      sampleSpec: { clips: ["cat_meow_deep_01.ogg", "cat_meow_warm_02.ogg"], purrClip: "cat_purr_02.ogg", playbackRate: 0.85, rateJitter: 0.04, formantHz: 580, formantDb: 4.5, formantQ: 1.6, lowpassHz: 3200, gain: 0.88 },
    },
    siberian_mainecoon: {
      f0: 400, formantScale: 0.89, sizeScale: 1.12, subGain: 0.22, nasalQ: 4.1, purrHz: 25.2, chestHz: 49,
      sampleSpec: { clips: ["cat_meow_deep_01.ogg", "cat_meow_warm_01.ogg"], purrClip: "cat_purr_02.ogg", playbackRate: 0.89, rateJitter: 0.04, formantHz: 650, formantDb: 3.8, formantQ: 1.8, lowpassHz: 3600, gain: 0.85 },
    },
    siberian: {
      f0: 420, formantScale: 0.91, sizeScale: 1.06, subGain: 0.20, nasalQ: 4.2, purrHz: 25.5, chestHz: 51,
      sampleSpec: { clips: ["cat_meow_warm_01.ogg", "cat_meow_soft_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 0.94, rateJitter: 0.04, formantHz: 780, formantDb: 3.2, formantQ: 1.9, lowpassHz: 4100, gain: 0.82 },
    },
    ragdoll: {
      f0: 435, formantScale: 0.92, sizeScale: 1.08, subGain: 0.20, nasalQ: 3.8, purrHz: 25.4, chestHz: 50,
      sampleSpec: { clips: ["cat_meow_soft_01.ogg", "cat_meow_warm_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 0.96, rateJitter: 0.035, formantHz: 860, formantDb: 2.8, formantQ: 1.5, lowpassHz: 3800, gain: 0.74 },
    },
    british_blue: {
      f0: 465, formantScale: 0.96, sizeScale: 1.00, subGain: 0.17, nasalQ: 3.9, purrHz: 25.8, chestHz: 52,
      sampleSpec: { clips: ["cat_meow_deep_01.ogg", "cat_meow_warm_02.ogg"], purrClip: "cat_purr_02.ogg", playbackRate: 0.92, rateJitter: 0.035, formantHz: 710, formantDb: 4.0, formantQ: 1.7, lowpassHz: 3450, gain: 0.80 },
    },
    scottish_fold: {
      f0: 515, formantScale: 1.02, sizeScale: 0.94, subGain: 0.15, nasalQ: 4.0, purrHz: 26.2, chestHz: 54,
      sampleSpec: { clips: ["cat_meow_soft_01.ogg", "cat_meow_bright_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.04, rateJitter: 0.04, formantHz: 1320, formantDb: 3.0, formantQ: 1.8, lowpassHz: 4500, gain: 0.76 },
    },
    persian: {
      f0: 480, formantScale: 0.97, sizeScale: 0.97, subGain: 0.17, nasalQ: 3.7, purrHz: 25.7, chestHz: 52,
      sampleSpec: { clips: ["cat_meow_soft_01.ogg", "cat_meow_warm_02.ogg"], purrClip: "cat_purr_02.ogg", playbackRate: 0.98, rateJitter: 0.035, formantHz: 940, formantDb: 2.5, formantQ: 1.4, lowpassHz: 3550, gain: 0.70 },
    },
    ginger_tabby: {
      f0: 505, formantScale: 1.00, sizeScale: 0.95, subGain: 0.16, nasalQ: 4.3, purrHz: 26.0, chestHz: 53,
      sampleSpec: { clips: ["cat_meow_warm_01.ogg", "cat_meow_play_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.02, rateJitter: 0.045, formantHz: 1180, formantDb: 3.8, formantQ: 2.1, lowpassHz: 4650, gain: 0.84 },
    },
    calico: {
      f0: 530, formantScale: 1.03, sizeScale: 0.93, subGain: 0.15, nasalQ: 4.4, purrHz: 26.1, chestHz: 53,
      sampleSpec: { clips: ["cat_meow_play_01.ogg", "cat_meow_bright_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.08, rateJitter: 0.045, formantHz: 1510, formantDb: 3.6, formantQ: 2.0, lowpassHz: 5100, gain: 0.83 },
    },
    russian_blue: {
      f0: 520, formantScale: 1.02, sizeScale: 0.92, subGain: 0.15, nasalQ: 4.4, purrHz: 26.2, chestHz: 54,
      sampleSpec: { clips: ["cat_meow_soft_01.ogg", "cat_meow_siamese_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.05, rateJitter: 0.035, formantHz: 1420, formantDb: 3.4, formantQ: 2.2, lowpassHz: 4850, gain: 0.75 },
    },
    black_cat: {
      f0: 490, formantScale: 0.99, sizeScale: 0.94, subGain: 0.17, nasalQ: 4.2, purrHz: 25.9, chestHz: 52,
      sampleSpec: { clips: ["cat_meow_warm_02.ogg", "cat_meow_play_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.00, rateJitter: 0.04, formantHz: 1080, formantDb: 3.5, formantQ: 2.0, lowpassHz: 4400, gain: 0.82 },
    },
    bengal: {
      f0: 565, formantScale: 1.08, sizeScale: 0.96, subGain: 0.14, nasalQ: 5.2, purrHz: 26.4, chestHz: 54,
      sampleSpec: { clips: ["cat_meow_play_01.ogg", "cat_meow_siamese_01.ogg"], purrClip: "cat_purr_02.ogg", playbackRate: 1.09, rateJitter: 0.05, formantHz: 1640, formantDb: 4.8, formantQ: 2.6, lowpassHz: 5400, gain: 0.87 },
    },
    siamese: {
      f0: 625, formantScale: 1.13, sizeScale: 0.88, subGain: 0.12, nasalQ: 5.8, purrHz: 26.7, chestHz: 56,
      sampleSpec: { clips: ["cat_meow_siamese_01.ogg", "cat_meow_bright_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.06, rateJitter: 0.04, formantHz: 1820, formantDb: 5.5, formantQ: 2.9, lowpassHz: 5800, gain: 0.86 },
    },
    sphynx: {
      f0: 590, formantScale: 1.11, sizeScale: 0.86, subGain: 0.12, nasalQ: 5.1, purrHz: 26.8, chestHz: 56,
      sampleSpec: { clips: ["cat_meow_bright_01.ogg", "cat_meow_play_01.ogg"], purrClip: "cat_purr_01.ogg", playbackRate: 1.12, rateJitter: 0.045, formantHz: 1740, formantDb: 4.2, formantQ: 2.4, lowpassHz: 5600, gain: 0.80 },
    },
  };

  const DOG_VOICES = {
    german_shepherd: {
      tier: "large", f0: 140, formantScale: 0.78, sizeScale: 1.38, chestHz: 84, bright: 0.25,
      sampleSpec: { clips: ["dog_bark_large_01.ogg"], playbackRate: 0.86, rateJitter: 0.04, formantHz: 420, formantDb: 4.8, formantQ: 1.5, lowpassHz: 2900, gain: 0.90 },
    },
    labrador: {
      tier: "large", f0: 155, formantScale: 0.81, sizeScale: 1.28, chestHz: 90, bright: 0.30,
      sampleSpec: { clips: ["dog_bark_large_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 0.98, rateJitter: 0.04, formantHz: 620, formantDb: 3.4, formantQ: 1.7, lowpassHz: 3750, gain: 0.88 },
    },
    golden_retriever: {
      tier: "large", f0: 162, formantScale: 0.82, sizeScale: 1.32, chestHz: 94, bright: 0.32,
      sampleSpec: { clips: ["dog_bark_large_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 0.95, rateJitter: 0.04, formantHz: 560, formantDb: 3.6, formantQ: 1.6, lowpassHz: 3500, gain: 0.86 },
    },
    husky: {
      tier: "large", f0: 176, formantScale: 0.85, sizeScale: 1.26, chestHz: 100, bright: 0.42,
      sampleSpec: { clips: ["dog_talk_01.ogg", "dog_howl_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 1.02, rateJitter: 0.05, formantHz: 780, formantDb: 4.2, formantQ: 2.1, lowpassHz: 4400, gain: 0.84 },
    },
    samoyed: {
      tier: "large", f0: 186, formantScale: 0.87, sizeScale: 1.24, chestHz: 106, bright: 0.44,
      sampleSpec: { clips: ["dog_howl_01.ogg", "dog_talk_01.ogg"], playbackRate: 1.10, rateJitter: 0.045, formantHz: 920, formantDb: 3.8, formantQ: 2.0, lowpassHz: 4700, gain: 0.82 },
    },
    dalmatian: {
      tier: "large", f0: 196, formantScale: 0.89, sizeScale: 1.22, chestHz: 110, bright: 0.46,
      sampleSpec: { clips: ["dog_bark_large_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 1.04, rateJitter: 0.04, formantHz: 740, formantDb: 3.5, formantQ: 1.8, lowpassHz: 4200, gain: 0.85 },
    },
    french_bulldog: {
      tier: "medium", f0: 222, formantScale: 0.94, sizeScale: 0.96, chestHz: 122, bright: 0.40,
      sampleSpec: { clips: ["dog_bark_med_01.ogg"], playbackRate: 0.90, rateJitter: 0.04, formantHz: 900, formantDb: 5.0, formantQ: 2.3, lowpassHz: 3100, gain: 0.82 },
    },
    beagle: {
      tier: "medium", f0: 248, formantScale: 0.99, sizeScale: 1.02, chestHz: 132, bright: 0.56,
      sampleSpec: { clips: ["dog_howl_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 1.05, rateJitter: 0.045, formantHz: 1020, formantDb: 4.4, formantQ: 2.2, lowpassHz: 4600, gain: 0.85 },
    },
    poodle: {
      tier: "medium", f0: 268, formantScale: 1.02, sizeScale: 1.10, chestHz: 142, bright: 0.58,
      sampleSpec: { clips: ["dog_bark_med_01.ogg", "dog_bark_small_01.ogg"], playbackRate: 1.12, rateJitter: 0.04, formantHz: 1180, formantDb: 3.6, formantQ: 2.0, lowpassHz: 4950, gain: 0.80 },
    },
    shiba_inu: {
      tier: "medium", f0: 288, formantScale: 1.04, sizeScale: 1.06, chestHz: 148, bright: 0.62,
      sampleSpec: { clips: ["dog_talk_01.ogg", "dog_bark_small_01.ogg"], playbackRate: 1.08, rateJitter: 0.045, formantHz: 1260, formantDb: 4.5, formantQ: 2.4, lowpassHz: 5100, gain: 0.81 },
    },
    corgi: {
      tier: "medium", f0: 312, formantScale: 1.07, sizeScale: 0.98, chestHz: 158, bright: 0.66,
      sampleSpec: { clips: ["dog_bark_small_01.ogg", "dog_bark_yip_01.ogg"], playbackRate: 1.06, rateJitter: 0.045, formantHz: 1340, formantDb: 4.0, formantQ: 2.1, lowpassHz: 5250, gain: 0.82 },
    },
    dachshund: {
      tier: "small", f0: 372, formantScale: 1.18, sizeScale: 0.86, chestHz: 186, bright: 0.72,
      sampleSpec: { clips: ["dog_bark_small_01.ogg", "dog_bark_med_01.ogg"], playbackRate: 1.00, rateJitter: 0.04, formantHz: 1080, formantDb: 4.6, formantQ: 2.2, lowpassHz: 4350, gain: 0.84 },
    },
    pomeranian: {
      tier: "small", f0: 445, formantScale: 1.28, sizeScale: 0.80, chestHz: 218, bright: 0.82,
      sampleSpec: { clips: ["dog_bark_yip_01.ogg", "dog_bark_small_01.ogg"], playbackRate: 1.19, rateJitter: 0.045, formantHz: 1620, formantDb: 4.2, formantQ: 2.3, lowpassHz: 5800, gain: 0.76 },
    },
    yorkshire: {
      tier: "small", f0: 492, formantScale: 1.35, sizeScale: 0.76, chestHz: 236, bright: 0.88,
      sampleSpec: { clips: ["dog_bark_yip_01.ogg"], playbackRate: 1.25, rateJitter: 0.045, formantHz: 1840, formantDb: 4.5, formantQ: 2.5, lowpassHz: 6200, gain: 0.74 },
    },
  };

  const PARROT_VOICES = {
    african_grey: {
      canTalk: true, pitch: 1.38, rate: 1.05, wingLow: 195, wingHigh: 370, fShift: 1.44, baseF0: 340, timbre: "clear",
      syrinxHumanRate: 1.30, syrinxSigRate: 1.00, raspHz: 32, formantScale: 1.00,
      sampleSpec: { clips: ["parrot_grey_01.ogg", "parrot_grey_02.ogg"], playbackRate: 1.00, rateJitter: 0.035, formantHz: 1480, formantDb: 3.4, formantQ: 2.1, lowpassHz: 5600, gain: 0.80 },
    },
    macaw: {
      canTalk: true, pitch: 1.28, rate: 0.98, wingLow: 165, wingHigh: 320, fShift: 1.32, baseF0: 290, timbre: "warm",
      syrinxHumanRate: 1.24, syrinxSigRate: 0.94, raspHz: 28, formantScale: 0.92,
      sampleSpec: { clips: ["parrot_macaw_01.ogg"], playbackRate: 0.94, rateJitter: 0.04, formantHz: 1120, formantDb: 4.2, formantQ: 1.9, lowpassHz: 4800, gain: 0.82 },
    },
    cockatoo: {
      canTalk: true, pitch: 1.55, rate: 1.12, wingLow: 180, wingHigh: 345, fShift: 1.52, baseF0: 375, timbre: "bright",
      syrinxHumanRate: 1.38, syrinxSigRate: 1.06, raspHz: 38, formantScale: 1.06,
      sampleSpec: { clips: ["parrot_cockatoo_01.ogg"], playbackRate: 1.04, rateJitter: 0.04, formantHz: 1660, formantDb: 3.8, formantQ: 2.2, lowpassHz: 5800, gain: 0.78 },
    },
    amazon: {
      canTalk: true, pitch: 1.48, rate: 1.08, wingLow: 200, wingHigh: 375, fShift: 1.48, baseF0: 355, timbre: "musical",
      syrinxHumanRate: 1.34, syrinxSigRate: 1.03, raspHz: 35, formantScale: 1.03,
      sampleSpec: { clips: ["parrot_amazon_01.ogg", "parrot_ringneck_01.ogg"], playbackRate: 1.02, rateJitter: 0.04, formantHz: 1540, formantDb: 3.6, formantQ: 2.0, lowpassHz: 5500, gain: 0.80 },
    },
    budgie: {
      canTalk: true, pitch: 1.85, rate: 1.28, wingLow: 265, wingHigh: 455, fShift: 1.76, baseF0: 495, timbre: "bubbly",
      syrinxHumanRate: 1.50, syrinxSigRate: 1.14, raspHz: 44, formantScale: 1.15,
      sampleSpec: { clips: ["parrot_budgie_01.ogg"], playbackRate: 1.08, rateJitter: 0.045, formantHz: 2240, formantDb: 3.8, formantQ: 2.4, lowpassHz: 6800, gain: 0.74 },
    },
    cockatiel: {
      canTalk: false, pitch: 1.70, rate: 1.18, wingLow: 240, wingHigh: 425, fShift: 1.66, baseF0: 440, timbre: "whistle",
      syrinxHumanRate: 1.44, syrinxSigRate: 1.10, raspHz: 40, formantScale: 1.10,
      sampleSpec: { clips: ["parrot_cockatiel_01.ogg"], playbackRate: 1.04, rateJitter: 0.035, formantHz: 2050, formantDb: 3.2, formantQ: 2.2, lowpassHz: 6500, gain: 0.74 },
    },
    lovebird: {
      canTalk: false, pitch: 1.78, rate: 1.22, wingLow: 255, wingHigh: 445, fShift: 1.72, baseF0: 470, timbre: "chirp",
      syrinxHumanRate: 1.48, syrinxSigRate: 1.12, raspHz: 42, formantScale: 1.13,
      sampleSpec: { clips: ["parrot_lovebird_01.ogg"], playbackRate: 1.10, rateJitter: 0.045, formantHz: 2420, formantDb: 3.6, formantQ: 2.4, lowpassHz: 6900, gain: 0.73 },
    },
    lorikeet: {
      canTalk: false, pitch: 1.74, rate: 1.20, wingLow: 235, wingHigh: 420, fShift: 1.68, baseF0: 455, timbre: "sparkle",
      syrinxHumanRate: 1.46, syrinxSigRate: 1.14, raspHz: 41, formantScale: 1.14,
      sampleSpec: { clips: ["parrot_lovebird_01.ogg", "parrot_ringneck_01.ogg"], playbackRate: 1.16, rateJitter: 0.05, formantHz: 2560, formantDb: 4.0, formantQ: 2.5, lowpassHz: 7000, gain: 0.75 },
    },
  };

  // 12 Pre-rendered expressive raspy talking parrot clips (matching voice_packs_manifest.json)
  const SIGNATURE_PARROT_CLIPS = [
    {
      id: "parrot_say_kesha_durak",
      file: "parrot_say_kesha_durak.ogg",
      lang: "ru",
      text: "КЕША ДУРРРРАААК!",
      duration_sec: 2.19,
      aliases: ["кеша дурак", "кеша дуррраак", "кеша дуррррааак", "дурак", "kesha durak"],
    },
    {
      id: "parrot_say_krasavchik",
      file: "parrot_say_krasavchik.ogg",
      lang: "ru",
      text: "КРРРАСАВЧИК!",
      duration_sec: 3.65,
      aliases: ["красавчик", "крррасавчик", "красавец"],
    },
    {
      id: "parrot_say_privet",
      file: "parrot_say_privet.ogg",
      lang: "ru",
      text: "ПРИВЕЕЕТ! КТО ПРИШЁЛ?",
      duration_sec: 2.23,
      aliases: ["привет", "привеет", "привееет", "привет кто пришел", "кто пришел", "привет дружок", "привет почитаем"],
    },
    {
      id: "parrot_say_horoshiy",
      file: "parrot_say_horoshiy.ogg",
      lang: "ru",
      text: "КЕША ХОРРРОШИЙ!",
      duration_sec: 3.40,
      aliases: ["кеша хороший", "кеша хоррроший", "хороший", "хорошая птичка"],
    },
    {
      id: "parrot_say_oreshek",
      file: "parrot_say_oreshek.ogg",
      lang: "ru",
      text: "ДАЙ ОРРРЕШЕК! ДАЙ!",
      duration_sec: 3.02,
      aliases: ["дай орешек", "дай орррешек", "дай орешек дай", "орешек", "хочу орешек"],
    },
    {
      id: "parrot_say_umnitsa",
      file: "parrot_say_umnitsa.ogg",
      lang: "ru",
      text: "ПОПУГАЙ УМНИЦА!",
      duration_sec: 2.35,
      aliases: ["попугай умница", "умница", "умная птичка", "молодец"],
    },
    {
      id: "parrot_say_kniga",
      file: "parrot_say_kniga.ogg",
      lang: "ru",
      text: "КАКАЯ КНИГА! ЧИТАЕМ!",
      duration_sec: 2.23,
      aliases: ["какая книга читаем", "какая книга", "читаем", "отличная книга", "почитаем"],
    },
    {
      id: "parrot_say_poglad",
      file: "parrot_say_poglad.ogg",
      lang: "ru",
      text: "ПОГЛАДЬ КЕШУ!",
      duration_sec: 2.30,
      aliases: ["погладь кешу", "погладь", "погладь меня", "погладь мой хохолок"],
    },
    {
      id: "parrot_say_polly",
      file: "parrot_say_polly.ogg",
      lang: "en",
      text: "POLLY WANTS A CRACKER!",
      duration_sec: 2.14,
      aliases: ["polly wants a cracker", "polly", "cracker", "want a cracker"],
    },
    {
      id: "parrot_say_pretty",
      file: "parrot_say_pretty.ogg",
      lang: "en",
      text: "PRETTY BIRD!",
      duration_sec: 1.81,
      aliases: ["pretty bird", "pretty", "good bird", "clever bird"],
    },
    {
      id: "parrot_say_hello",
      file: "parrot_say_hello.ogg",
      lang: "en",
      text: "HELLO FRIEND!",
      duration_sec: 2.92,
      aliases: ["hello friend", "hello", "hi friend", "hello lets read", "hello dear friend"],
    },
    {
      id: "parrot_say_goodbook",
      file: "parrot_say_goodbook.ogg",
      lang: "en",
      text: "GOOD BOOK!",
      duration_sec: 1.86,
      aliases: ["good book", "great book", "what a great book", "nice book"],
    },
  ];

  // Rich localized parrot phrases & musical non-talking reactions
  const PARROT_PHRASES = {
    ru: {
      signature: SIGNATURE_PARROT_CLIPS.filter((c) => c.lang === "ru").map((c) => c.text),
      common: [
        "КЕША ДУРРРРАААК!",
        "КРРРАСАВЧИК!",
        "ПРИВЕЕЕТ! КТО ПРИШЁЛ?",
        "КЕША ХОРРРОШИЙ!",
        "ДАЙ ОРРРЕШЕК! ДАЙ!",
        "ПОПУГАЙ УМНИЦА!",
        "КАКАЯ КНИГА! ЧИТАЕМ!",
        "ПОГЛАДЬ КЕШУ!",
        "Уютный вечер!",
        "Ещё одну страничку!",
        "Ого, как интересно!",
      ],
      byBreed: {
        african_grey: [
          "ПОПУГАЙ УМНИЦА!",
          "КАКАЯ КНИГА! ЧИТАЕМ!",
          "Очень любопытная глава!",
          "Жако всё запомнит!",
        ],
        macaw: [
          "КРРРАСАВЧИК!",
          "ПРИВЕЕЕТ! КТО ПРИШЁЛ?",
          "Вперёд к приключениям!",
          "Ара обожает сказки!",
        ],
        cockatoo: [
          "ПОГЛАДЬ КЕШУ!",
          "КРРРАСАВЧИК!",
          "Погладь мой хохолок!",
          "Какаду так рад тебе!",
        ],
        amazon: [
          "КАКАЯ КНИГА! ЧИТАЕМ!",
          "ДАЙ ОРРРЕШЕК! ДАЙ!",
          "Браво, отличный выбор!",
          "Амазон слушает внимательно!",
        ],
        budgie: [
          "КЕША ДУРРРРАААК!",
          "КЕША ХОРРРОШИЙ!",
          "ДАЙ ОРРРЕШЕК! ДАЙ!",
          "ПОГЛАДЬ КЕШУ!",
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
      signature: SIGNATURE_PARROT_CLIPS.filter((c) => c.lang === "en").map((c) => c.text),
      common: [
        "POLLY WANTS A CRACKER!",
        "PRETTY BIRD!",
        "HELLO FRIEND!",
        "GOOD BOOK!",
        "One more page!",
        "Such a cozy evening!",
        "Ooh, fascinating chapter!",
      ],
      byBreed: {
        african_grey: [
          "GOOD BOOK!",
          "HELLO FRIEND!",
          "Quite an intriguing chapter!",
          "Read a little aloud to me!",
        ],
        macaw: [
          "PRETTY BIRD!",
          "POLLY WANTS A CRACKER!",
          "Onward to adventure!",
          "Warm hearth, bold tale!",
        ],
        cockatoo: [
          "PRETTY BIRD!",
          "HELLO FRIEND!",
          "Scratch my crest, please!",
          "Let's turn the page!",
        ],
        amazon: [
          "GOOD BOOK!",
          "POLLY WANTS A CRACKER!",
          "Bravo, wonderful pick!",
          "Listening closely!",
        ],
        budgie: [
          "PRETTY BIRD!",
          "POLLY WANTS A CRACKER!",
          "HELLO FRIEND!",
          "GOOD BOOK!",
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    if (b.includes("pomeranian") || b.includes("spitz")) return "pomeranian";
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

  function looksLikeCatBreed(val) {
    if (typeof val !== "string") return false;
    const b = val.toLowerCase().trim();
    if (!b) return false;
    return Boolean(CAT_VOICES[b]) || /sib_maine|siberian|maine|ragdoll|british|scottish|persian|russian|black_cat|bengal|siamese|sphynx|calico|ginger|tabby/.test(b);
  }

  function looksLikeDogBreed(val) {
    if (typeof val !== "string") return false;
    const b = val.toLowerCase().trim();
    if (!b) return false;
    return Boolean(DOG_VOICES[b]) || /shepherd|labrador|retriever|golden|husky|samoyed|dalmatian|frenchie|french|beagle|poodle|shiba|corgi|dachshund|pomeranian|spitz|york/.test(b);
  }

  function looksLikeParrotBreed(val) {
    if (typeof val !== "string") return false;
    const b = val.toLowerCase().trim();
    if (!b) return false;
    return Boolean(PARROT_VOICES[b]) || /macaw|grey|gray|jaco|jako|cockatoo|cockatiel|budgie|amazon|lovebird|lorikeet/.test(b);
  }

  function canParrotTalk(breed) {
    return CAN_TALK_BREEDS.has(normalizeParrotBreed(breed));
  }

  function detectLang(explicitLang, sampleText) {
    if (explicitLang) {
      const lc = String(explicitLang).toLowerCase();
      if (lc.startsWith("ru") || lc.startsWith("be") || lc.startsWith("uk")) return "ru";
      return "en";
    }
    if (sampleText && /[\u0400-\u04FF]/.test(String(sampleText))) {
      return "ru";
    }
    try {
      if (typeof window !== "undefined" && window.STORM_APP && typeof window.STORM_APP.lang === "function") {
        const al = String(window.STORM_APP.lang() || "").toLowerCase();
        if (al) return (al.startsWith("ru") || al.startsWith("be") || al.startsWith("uk")) ? "ru" : "en";
      }
      const docLang = (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) || "";
      if (docLang) return (docLang.toLowerCase().startsWith("ru") || docLang.toLowerCase().startsWith("be") || docLang.toLowerCase().startsWith("uk")) ? "ru" : "en";
      const navLang = (typeof navigator !== "undefined" && navigator.language) || "ru";
      return navLang.toLowerCase().startsWith("ru") ? "ru" : "en";
    } catch {
      return "ru";
    }
  }

  function normalizeMatchText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/\u0451/g, "\u0435")
      .replace(/[^a-z\u0430-\u044f0-9\s]/g, " ")
      .replace(/([a-z\u0430-\u044f])\1{2,}/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function matchSignatureParrotClip(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    for (let i = 0; i < SIGNATURE_PARROT_CLIPS.length; i++) {
      if (SIGNATURE_PARROT_CLIPS[i].id === raw) return SIGNATURE_PARROT_CLIPS[i];
    }
    const norm = normalizeMatchText(raw);
    if (!norm) return null;
    // Pass 1: exact normalized match on canonical text or alias
    for (let i = 0; i < SIGNATURE_PARROT_CLIPS.length; i++) {
      const c = SIGNATURE_PARROT_CLIPS[i];
      if (normalizeMatchText(c.text) === norm) return c;
      for (let j = 0; j < c.aliases.length; j++) {
        if (normalizeMatchText(c.aliases[j]) === norm) return c;
      }
    }
    // Pass 2: short close match (e.g. extra punctuation or 1-word embellishment, never hijacking long custom sentences)
    for (let i = 0; i < SIGNATURE_PARROT_CLIPS.length; i++) {
      const c = SIGNATURE_PARROT_CLIPS[i];
      const nt = normalizeMatchText(c.text);
      if (nt.length >= 6 && norm.includes(nt) && norm.length <= nt.length + 6) return c;
      for (let j = 0; j < c.aliases.length; j++) {
        const na = normalizeMatchText(c.aliases[j]);
        if (na.length >= 6 && norm.includes(na) && norm.length <= na.length + 5) return c;
      }
    }
    return null;
  }

  function getSignatureParrotPhrases(lang) {
    if (lang === "all") {
      return SIGNATURE_PARROT_CLIPS.map((c) => ({
        id: c.id,
        file: c.file,
        lang: c.lang,
        text: c.text,
        duration_sec: c.duration_sec,
      }));
    }
    const lng = detectLang(lang, "");
    return SIGNATURE_PARROT_CLIPS
      .filter((c) => c.lang === lng)
      .map((c) => ({
        id: c.id,
        file: c.file,
        lang: c.lang,
        text: c.text,
        duration_sec: c.duration_sec,
      }));
  }

  function getParrotPhrase(arg1, arg2, arg3) {
    // Supports BOTH getParrotPhrase(lang, breed, bookQuote) AND legacy getParrotPhrase(breed, lang, bookQuote)
    let breed = "african_grey";
    let explicitLang = null;
    let bookQuote = null;

    if (arg1 && typeof arg1 === "object") {
      breed = arg1.breed || "african_grey";
      explicitLang = arg1.lang || null;
      bookQuote = arg1.bookQuote || null;
    } else if (looksLikeParrotBreed(arg1)) {
      breed = arg1;
      explicitLang = arg2 || null;
      bookQuote = arg3 || null;
    } else if (typeof arg1 === "string" && arg1.trim().length > 0 && arg1.trim().length <= 8) {
      explicitLang = arg1;
      breed = arg2 || "african_grey";
      bookQuote = arg3 || null;
    } else {
      breed = arg1 || "african_grey";
      explicitLang = arg2 || null;
      bookQuote = arg3 || null;
    }

    if (bookQuote && typeof bookQuote === "string" && bookQuote.trim().length > 0) {
      const clean = bookQuote.trim().replace(/\s+/g, " ");
      return clean.length > 76 ? clean.slice(0, 73).trim() + "..." : clean;
    }
    const br = normalizeParrotBreed(breed);
    const lng = detectLang(explicitLang, "");
    const bank = PARROT_PHRASES[lng] || PARROT_PHRASES.ru;
    if (!canParrotTalk(br)) {
      const list = (bank.nonTalk && bank.nonTalk[br]) || bank.nonTalk.cockatiel;
      return list[Math.floor(Math.random() * list.length)];
    }
    // 65% chance to pick one of the hilarious signature raspy phrases, 35% breed/book/memory pool
    if (bank.signature && bank.signature.length && Math.random() < 0.65) {
      return bank.signature[Math.floor(Math.random() * bank.signature.length)];
    }
    const pool = [].concat(bank.byBreed[br] || [], bank.common || []);
    return pool[Math.floor(Math.random() * pool.length)] || (lng === "ru" ? "ПРИВЕЕЕТ! КТО ПРИШЁЛ?" : "HELLO FRIEND!");
  }

  function effectiveMasterVolume() {
    if (!enabled || isSilentHeadless()) return 0;
    const base = clamp01(currentOpts.volume);
    if (micDucked) return Math.min(0.05, base);
    return ducked ? base * 0.22 : base;
  }

  function applyMasterGain(timeConstant) {
    if (masterGain && ctx) {
      try {
        masterGain.gain.setTargetAtTime(effectiveMasterVolume(), ctx.currentTime, timeConstant || 0.12);
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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

  function buildAsymmetricReedCurve(drive) {
    const n = 1024;
    const curve = new Float32Array(n);
    const d = Number(drive) || 1.65;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      // Asymmetric avian syrinx reed nonlinearity: stronger positive compression creates natural even+odd rasp harmonics
      const shifted = x + 0.14 * x * x;
      const posDrive = x >= 0 ? d * 1.18 : d * 0.86;
      curve[i] = Math.tanh(shifted * posDrive) * 0.92;
    }
    return curve;
  }

  let syrinxReedCurve = null;
  function getSyrinxReedCurve() {
    if (!syrinxReedCurve) syrinxReedCurve = buildAsymmetricReedCurve(1.65);
    return syrinxReedCurve;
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
  // SAMPLE VOICE BANK (Lazy /sanctuary/audio/<file>, LRU cap 40 AudioBuffers)
  // =========================================================================

  const SampleVoiceBank = {
    baseUrl: "/sanctuary/audio/",
    maxEntries: 40,
    cache: new Map(), // filename -> AudioBuffer (LRU order)
    inFlight: new Map(), // filename -> Promise<AudioBuffer|null>
    failed: new Set(),

    getCached(filename) {
      if (!filename || !this.cache.has(filename)) return null;
      const buf = this.cache.get(filename);
      // Touch LRU
      this.cache.delete(filename);
      this.cache.set(filename, buf);
      return buf;
    },

    _putCache(filename, buf) {
      if (!filename || !buf) return;
      if (this.cache.has(filename)) {
        this.cache.delete(filename);
      } else if (this.cache.size >= this.maxEntries) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      this.cache.set(filename, buf);
    },

    async load(ac, filename) {
      if (!filename || !ac || isSilentHeadless()) return null;
      if (typeof window !== "undefined" && window.location && window.location.protocol === "file:") {
        return null;
      }
      const hit = this.getCached(filename);
      if (hit) return hit;
      if (this.inFlight.has(filename)) {
        return this.inFlight.get(filename);
      }
      const p = (async () => {
        try {
          const url = this.baseUrl + encodeURIComponent(filename);
          const res = await fetch(url);
          if (!res.ok) {
            this.failed.add(filename);
            return null;
          }
          const arr = await res.arrayBuffer();
          if (!arr || arr.byteLength < 64) {
            this.failed.add(filename);
            return null;
          }
          const decoded = await ac.decodeAudioData(arr.slice(0));
          if (decoded && decoded.length > 0) {
            this.failed.delete(filename);
            this._putCache(filename, decoded);
            return decoded;
          }
          return null;
        } catch {
          this.failed.add(filename);
          return null;
        } finally {
          this.inFlight.delete(filename);
        }
      })();
      this.inFlight.set(filename, p);
      return p;
    },

    getBreedSpec(species, breed) {
      const sp = String(species || "cat").toLowerCase();
      if (sp === "cat") {
        const br = normalizeCatBreed(breed);
        return (CAT_VOICES[br] || CAT_VOICES.ginger_tabby).sampleSpec;
      }
      if (sp === "dog") {
        const br = normalizeDogBreed(breed);
        return (DOG_VOICES[br] || DOG_VOICES.golden_retriever).sampleSpec;
      }
      const br = normalizeParrotBreed(breed);
      return (PARROT_VOICES[br] || PARROT_VOICES.macaw).sampleSpec;
    },

    preloadBreed(species, breed) {
      if (!enabled || isSilentHeadless()) return;
      const ac = ensureContext();
      if (!ac) return;
      const spec = this.getBreedSpec(species, breed);
      if (!spec) return;
      const files = [].concat(spec.clips || []);
      if (spec.purrClip) files.push(spec.purrClip);
      for (let i = 0; i < files.length; i++) {
        if (!this.getCached(files[i]) && !this.inFlight.has(files[i])) {
          this.load(ac, files[i]).catch(() => {});
        }
      }
    },

    clear() {
      this.cache.clear();
      this.inFlight.clear();
      this.failed.clear();
    },
  };

  function pickClipForBreed(cacheKey, clips, preferred) {
    if (!Array.isArray(clips) || !clips.length) return null;
    if (preferred && clips.indexOf(preferred) >= 0) return preferred;
    const prev = clipRoundRobin.get(cacheKey) || 0;
    const idx = prev % clips.length;
    clipRoundRobin.set(cacheKey, prev + 1);
    return clips[idx];
  }

  function playSampleBuffer(ac, buffer, spec, opts) {
    if (!ac || !buffer || !masterGain) return null;
    const o = opts || {};
    const t = ac.currentTime + (o.delaySec || 0);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const jitter = (Math.random() * 2 - 1) * (typeof spec.rateJitter === "number" ? spec.rateJitter : 0.04);
    const baseRate = Number(spec.playbackRate || 1.0);
    const rate = Math.max(0.65, Math.min(1.65, baseRate * (1 + jitter) * (o.rateMul || 1.0)));
    src.playbackRate.setValueAtTime(rate, t);

    // Formant peaking filter -> lowpass filter -> smooth fade GainNode -> masterGain
    const formant = ac.createBiquadFilter();
    formant.type = "peaking";
    formant.frequency.setValueAtTime(Math.max(180, Number(spec.formantHz || 1000)), t);
    formant.gain.setValueAtTime(Number(spec.formantDb || 0), t);
    formant.Q.setValueAtTime(Math.max(0.5, Number(spec.formantQ || 1.8)), t);

    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.max(800, Number(o.lowpassHz || spec.lowpassHz || 4800)), t);
    lp.Q.value = 0.72;

    const fadeGain = ac.createGain();
    const peak = Math.max(0.05, Math.min(0.95, Number(spec.gain || 0.8) * Number(o.gainMul ?? 0.56)));
    const fadeIn = Math.max(0.006, Number(o.fadeInSec ?? 0.014));
    const fadeOut = Math.max(0.016, Number(o.fadeOutSec ?? 0.045));
    const offset = Math.max(0, Math.min(buffer.duration * 0.5, Number(o.offsetSec || 0)));
    const rawDur = (buffer.duration - offset) / rate;
    const playDur = o.maxDurSec ? Math.min(rawDur, Number(o.maxDurSec)) : rawDur;

    fadeGain.gain.setValueAtTime(0.0001, t);
    fadeGain.gain.linearRampToValueAtTime(peak, t + Math.min(fadeIn, playDur * 0.35));
    if (playDur > fadeIn + fadeOut + 0.01) {
      fadeGain.gain.setValueAtTime(peak, t + playDur - fadeOut);
    }
    fadeGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.025, playDur));

    src.connect(formant);
    formant.connect(lp);
    lp.connect(fadeGain);
    fadeGain.connect(masterGain);

    if (typeof o.onEnded === "function") {
      src.onended = o.onEnded;
    }

    if (o.maxDurSec && playDur < rawDur) {
      src.start(t, offset, playDur * rate);
    } else {
      src.start(t, offset);
    }
    return { src, gain: fadeGain, durationSec: playDur };
  }

  // =========================================================================
  // MULTI-FORMANT VOCAL TRACT BUILDING BLOCKS (Procedural Fallback Only)
  // =========================================================================

  function createGlottalSource(ac, t, dur, opts) {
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
  // CAT VOICES (SampleVoiceBank First + Real Looped Purr + Procedural Fallback)
  // =========================================================================

  function playCatMeowProcedural(ac, br, activeMood) {
    try {
      const t = ac.currentTime;
      const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
      const jitterF = 0.95 + Math.random() * 0.10;
      const jitterD = 0.93 + Math.random() * 0.14;
      const f0 = vp.f0 * jitterF;
      const fs = vp.formantScale;

      let dur = 0.48 * jitterD;
      let peak = 0.155;
      let pitchArc;
      if (activeMood === "greeting") {
        dur = 0.42 * jitterD;
        pitchArc = [[0.0, f0 * 0.94], [dur * 0.28, f0 * 1.28], [dur * 0.68, f0 * 1.10], [dur, f0 * 1.22]];
      } else if (activeMood === "petted") {
        dur = 0.52 * jitterD;
        peak = 0.135;
        pitchArc = [[0.0, f0 * 0.92], [dur * 0.30, f0 * 1.16], [dur * 0.72, f0 * 0.96], [dur, f0 * 0.78]];
      } else if (activeMood === "curious") {
        dur = 0.31 * jitterD;
        peak = 0.13;
        pitchArc = [[0.0, f0 * 0.98], [dur * 0.42, f0 * 1.38], [dur, f0 * 1.24]];
      } else if (activeMood === "stretch") {
        dur = 0.62 * jitterD;
        peak = 0.125;
        pitchArc = [[0.0, f0 * 1.02], [dur * 0.32, f0 * 1.18], [dur * 0.75, f0 * 0.86], [dur, f0 * 0.70]];
      } else if (activeMood === "farewell") {
        dur = 0.52 * jitterD;
        peak = 0.14;
        pitchArc = [[0.0, f0 * 1.06], [dur * 0.24, f0 * 0.98], [dur * 0.72, f0 * 0.82], [dur, f0 * 0.66]];
      } else {
        dur = 0.56 * jitterD;
        peak = 0.16;
        pitchArc = [[0.0, f0 * 0.90], [dur * 0.26, f0 * 1.34], [dur * 0.65, f0 * 1.12], [dur, f0 * 0.86]];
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

      const formants = [
        { gain: 0.95, q: 3.6, freqs: [[0.0, 320 * fs], [dur * 0.22, 430 * fs], [dur * 0.56, 820 * fs], [dur, 380 * fs]] },
        { gain: 0.76, q: vp.nasalQ, freqs: [[0.0, 1150 * fs], [dur * 0.24, 2240 * fs], [dur * 0.58, 1460 * fs], [dur, 880 * fs]] },
        { gain: 0.34, q: 5.2, freqs: [[0.0, 2450 * fs], [dur * 0.26, 3020 * fs], [dur * 0.60, 2620 * fs], [dur, 2200 * fs]] },
      ];
      const env = [[dur * 0.11, 0.72, "lin"], [dur * 0.34, 1.00, "lin"], [dur * 0.76, 0.66, "lin"], [dur, 0.02, "exp"]];
      routeThroughFormantBank(ac, src, t, dur, formants, env, peak);
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playCatMeow(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const spec = vp.sampleSpec;
        const moods = ["greeting", "petted", "curious", "stretch", "calling"];
        const activeMood = mood && typeof mood === "string" ? mood.toLowerCase() : moods[Math.floor(Math.random() * moods.length)];
        const rateMul = activeMood === "curious" ? 1.06 : (activeMood === "stretch" || activeMood === "farewell" ? 0.94 : (activeMood === "petted" ? 0.98 : 1.0));
        const gainMul = activeMood === "petted" ? 0.48 : 0.56;
        const clip = pickClipForBreed("cat:" + br, spec.clips);
        const cached = SampleVoiceBank.getCached(clip);
        if (cached) {
          playSampleBuffer(ac, cached, spec, { rateMul, gainMul });
        } else if (clip) {
          SampleVoiceBank.load(ac, clip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSampleBuffer(ctx, buf, spec, { rateMul, gainMul });
            else playCatMeowProcedural(ctx, br, activeMood);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playCatMeowProcedural(ctx, br, activeMood);
            }
          });
        } else {
          playCatMeowProcedural(ac, br, activeMood);
        }
        if (activeMood === "farewell") {
          playCatPurr(br, 1.35);
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function ensurePurrNodes(breed) {
    const ac = ensureContext();
    if (!ac) return null;
    const br = normalizeCatBreed(breed);
    const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;

    if (!purrState) {
      try {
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

        const amCarrier = ac.createGain();
        amCarrier.gain.value = 0.58;
        const amLfo = ac.createOscillator();
        amLfo.type = "sine";
        amLfo.frequency.value = vp.purrHz;
        const amDepth = ac.createGain();
        amDepth.gain.value = 0.40;
        amLfo.connect(amDepth);
        amDepth.connect(amCarrier.gain);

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
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
    return purrState;
  }

  function playCatPurrProcedural(ac, br, dur) {
    const p = ensurePurrNodes(br);
    if (!p) return;
    try {
      const t = ac.currentTime;
      const g = p.outGain.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.24, t, 0.16);
      g.setTargetAtTime(0.18, t + Math.min(1.1, dur * 0.46), 0.20);
      g.setTargetAtTime(0.22, t + Math.min(1.5, dur * 0.62), 0.22);
      g.setTargetAtTime(0.0, t + dur, 0.36);
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function stopCatPurr() {
    if (samplePurrState) {
      const st = samplePurrState;
      samplePurrState = null;
      if (st.stopTimer) { clearTimeout(st.stopTimer); st.stopTimer = 0; }
      try {
        if (ctx && st.gain) {
          const t = ctx.currentTime;
          st.gain.gain.cancelScheduledValues(t);
          st.gain.gain.setTargetAtTime(0.0001, t, 0.14);
        }
        setTimeout(() => {
          try { st.src.stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          try { st.src.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }, 420);
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
    if (purrState && purrState.outGain && ctx) {
      try { purrState.outGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.14); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
  }

  function playSamplePurrLoop(ac, buf, br, dur, loopIndefinite) {
    try {
      const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
      const spec = vp.sampleSpec;
      const t = ac.currentTime;
      const purrRate = Math.max(0.86, Math.min(1.12, 1.0 / Math.sqrt(Math.max(0.8, vp.sizeScale || 1.0))));
      const targetVol = Math.min(0.42, (spec.gain || 0.8) * 0.42);

      // If the same purr clip is already looping, smoothly extend it without restart glitch
      if (samplePurrState && samplePurrState.clip === spec.purrClip) {
        if (samplePurrState.stopTimer) { clearTimeout(samplePurrState.stopTimer); samplePurrState.stopTimer = 0; }
        samplePurrState.src.playbackRate.setTargetAtTime(purrRate, t, 0.15);
        samplePurrState.gain.gain.cancelScheduledValues(t);
        samplePurrState.gain.gain.setTargetAtTime(targetVol, t, 0.18);
        if (!loopIndefinite) {
          samplePurrState.gain.gain.setTargetAtTime(0.0001, t + dur, 0.28);
          const curSt = samplePurrState;
          curSt.stopTimer = setTimeout(() => {
            if (samplePurrState === curSt) stopCatPurr();
          }, Math.round((dur + 0.75) * 1000));
        }
        return;
      }

      stopCatPurr();

      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      // Loop inside steady interior of the recording to keep purring seamless
      if (buf.duration > 0.6) {
        src.loopStart = Math.min(0.18, buf.duration * 0.08);
        src.loopEnd = Math.max(src.loopStart + 0.35, buf.duration - 0.18);
      }
      src.playbackRate.setValueAtTime(purrRate, t);

      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1450, t);
      lp.Q.value = 0.7;

      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.setTargetAtTime(targetVol, t, 0.22);

      src.connect(lp);
      lp.connect(gain);
      gain.connect(masterGain);
      src.start(t, Math.random() * Math.max(0.05, buf.duration * 0.3));

      const st = { src, gain, clip: spec.purrClip, stopTimer: 0 };
      samplePurrState = st;

      if (!loopIndefinite) {
        gain.gain.setTargetAtTime(0.0001, t + dur, 0.28);
        st.stopTimer = setTimeout(() => {
          if (samplePurrState === st) stopCatPurr();
        }, Math.round((dur + 0.80) * 1000));
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playCatPurr(breed, durationSec, opts) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const spec = vp.sampleSpec;
        const loopIndefinite = Boolean(opts && opts.loop === true);
        const dur = Math.max(0.8, Math.min(8.0, Number(durationSec) || 2.6));
        const purrClip = spec.purrClip || "cat_purr_01.ogg";
        const cached = SampleVoiceBank.getCached(purrClip);
        if (cached) {
          playSamplePurrLoop(ac, cached, br, dur, loopIndefinite);
        } else {
          SampleVoiceBank.load(ac, purrClip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSamplePurrLoop(ctx, buf, br, dur, loopIndefinite);
            else playCatPurrProcedural(ctx, br, dur);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playCatPurrProcedural(ctx, br, dur);
            }
          });
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playCatChirpProcedural(ac, br) {
    try {
      const t = ac.currentTime;
      const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
      const dur = 0.24 + Math.random() * 0.05;
      const f0 = vp.f0 * 0.78 * (0.95 + Math.random() * 0.10);
      const fs = vp.formantScale;

      const osc = ac.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.56, t + dur * 0.68);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.78, t + dur);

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
      const env = [[dur * 0.16, 0.95, "lin"], [dur * 0.72, 0.84, "lin"], [dur, 0.02, "exp"]];

      routeThroughFormantBank(ac, mix, t, dur, formants, env, 0.145);
      osc.start(t); osc.stop(t + dur + 0.04);
      osc2.start(t); osc2.stop(t + dur + 0.04);
      trill.start(t); trill.stop(t + dur + 0.04);
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playCatChirp(breed) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const spec = vp.sampleSpec;
        const chirpClip = "cat_meow_play_01.ogg";
        const cached = SampleVoiceBank.getCached(chirpClip);
        if (cached) {
          playSampleBuffer(ac, cached, spec, { rateMul: 1.09, gainMul: 0.46, maxDurSec: 0.65 });
        } else {
          SampleVoiceBank.load(ac, chirpClip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSampleBuffer(ctx, buf, spec, { rateMul: 1.09, gainMul: 0.46, maxDurSec: 0.65 });
            else playCatChirpProcedural(ctx, br);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playCatChirpProcedural(ctx, br);
            }
          });
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playCatGroom(breed) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const t = ac.currentTime;
        const br = normalizeCatBreed(breed);
        const vp = CAT_VOICES[br] || CAT_VOICES.ginger_tabby;
        const strokes = [0.0, 0.30];
        for (let i = 0; i < strokes.length; i++) {
          const s0 = t + strokes[i];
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
        playCatPurr(br, 1.05);
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  // =========================================================================
  // DOG VOICES (SampleVoiceBank First across all 14 breeds + Procedural Fallback)
  // =========================================================================

  function triggerSingleDogBark(ac, s0, vp, pitchMult, ampMult, durMult) {
    const f0 = vp.f0 * pitchMult * (0.95 + Math.random() * 0.10);
    const fs = vp.formantScale;
    const isLarge = vp.tier === "large";
    const isSmall = vp.tier === "small";
    const dur = (isLarge ? 0.185 : (isSmall ? 0.125 : 0.155)) * durMult;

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

    const pitchArc = [[0.0, f0 * 0.86], [dur * 0.24, f0 * (isSmall ? 1.32 : 1.22)], [dur * 0.62, f0 * 0.94], [dur, f0 * 0.68]];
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
          { gain: 1.00, q: 2.8, freqs: [[0, 310 * fs], [dur * 0.32, 480 * fs], [dur, 340 * fs]] },
          { gain: 0.72, q: 3.4, freqs: [[0, 680 * fs], [dur * 0.35, 920 * fs], [dur, 700 * fs]] },
          { gain: 0.28, q: 4.2, freqs: [[0, 2050 * fs], [dur * 0.40, 2250 * fs], [dur, 1780 * fs]] },
        ]
      : [
          { gain: 0.95, q: 3.1, freqs: [[0, 620 * fs], [dur * 0.36, 520 * fs], [dur, 370 * fs]] },
          { gain: 0.78, q: 3.8, freqs: [[0, 1180 * fs], [dur * 0.38, 1440 * fs], [dur, 1020 * fs]] },
          { gain: 0.34, q: 4.6, freqs: [[0, 2380 * fs], [dur * 0.42, 2180 * fs], [dur, 1850 * fs]] },
        ];
    const env = [[dur * 0.12, 1.00, "lin"], [dur * 0.48, 0.78, "lin"], [dur, 0.02, "exp"]];
    routeThroughFormantBank(ac, src, s0, dur, formants, env, 0.175 * ampMult);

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

  function playDogBarkProcedural(ac, br, m) {
    try {
      const t = ac.currentTime;
      const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
      if (m === "playful" || m === "single") {
        triggerSingleDogBark(ac, t, vp, 1.04, 1.0, 1.0);
      } else if (m === "petted") {
        triggerSingleDogBark(ac, t, vp, 1.08, 0.76, 0.85);
      } else if (m === "farewell") {
        const gap = vp.tier === "large" ? 0.22 : (vp.tier === "small" ? 0.145 : 0.18);
        triggerSingleDogBark(ac, t, vp, 1.02, 0.86, 0.96);
        triggerSingleDogBark(ac, t + gap, vp, 0.88, 0.72, 0.92);
      } else {
        const gap = vp.tier === "large" ? 0.23 : (vp.tier === "small" ? 0.15 : 0.185);
        triggerSingleDogBark(ac, t, vp, 0.98, 0.95, 0.98);
        triggerSingleDogBark(ac, t + gap, vp, 1.10, 0.84, 0.90);
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playDogBark(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeDogBreed(breed);
        const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
        const spec = vp.sampleSpec;
        const m = String(mood || "greeting").toLowerCase();
        let preferred = null;
        if (m === "farewell" && spec.clips.indexOf("dog_howl_01.ogg") >= 0) preferred = "dog_howl_01.ogg";
        else if (m === "petted" && spec.clips.indexOf("dog_talk_01.ogg") >= 0) preferred = "dog_talk_01.ogg";
        const clip = pickClipForBreed("dog:" + br, spec.clips, preferred);
        const rateMul = m === "playful" ? 1.04 : (m === "farewell" ? 0.95 : 1.0);
        const gainMul = m === "petted" ? 0.44 : 0.54;
        const cached = SampleVoiceBank.getCached(clip);
        if (cached) {
          playSampleBuffer(ac, cached, spec, { rateMul, gainMul });
        } else if (clip) {
          SampleVoiceBank.load(ac, clip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSampleBuffer(ctx, buf, spec, { rateMul, gainMul });
            else playDogBarkProcedural(ctx, br, m);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playDogBarkProcedural(ctx, br, m);
            }
          });
        } else {
          playDogBarkProcedural(ac, br, m);
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playDogWhineProcedural(ac, br) {
    try {
      const t = ac.currentTime;
      const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
      const f0 = Math.max(230, vp.f0 * 1.48) * (0.95 + Math.random() * 0.10);
      const fs = vp.formantScale;
      const dur = 0.42;

      const src = createGlottalSource(ac, t, dur, {
        f0,
        pitchPoints: [[0, f0 * 1.14], [dur * 0.35, f0 * 1.02], [dur, f0 * 0.76]],
        subGain: 0.08, sawGain: 0.14, triGain: 0.68, h2Gain: 0.16, vibHz: 5.8, vibDepth: 0.015, breathGain: 0.014,
      });
      const formants = [
        { gain: 0.92, q: 3.4, freqs: [[0, 380 * fs], [dur, 310 * fs]] },
        { gain: 0.62, q: 4.0, freqs: [[0, 980 * fs], [dur, 760 * fs]] },
        { gain: 0.22, q: 4.5, freqs: [[0, 2100 * fs], [dur, 1800 * fs]] },
      ];
      const env = [[dur * 0.16, 0.92, "lin"], [dur * 0.68, 0.68, "lin"], [dur, 0.02, "exp"]];
      routeThroughFormantBank(ac, src, t, dur, formants, env, 0.105);
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playDogWhine(breed) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeDogBreed(breed);
        const vp = DOG_VOICES[br] || DOG_VOICES.golden_retriever;
        const spec = vp.sampleSpec;
        const clip = (br === "husky" || br === "samoyed" || br === "shiba_inu") ? "dog_talk_01.ogg" : "dog_howl_01.ogg";
        const cached = SampleVoiceBank.getCached(clip);
        if (cached) {
          playSampleBuffer(ac, cached, spec, { rateMul: 1.06, gainMul: 0.38, maxDurSec: 0.95 });
        } else {
          SampleVoiceBank.load(ac, clip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSampleBuffer(ctx, buf, spec, { rateMul: 1.06, gainMul: 0.38, maxDurSec: 0.95 });
            else playDogWhineProcedural(ctx, br);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playDogWhineProcedural(ctx, br);
            }
          });
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playDogPant(breed) {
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
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playDogPaw(breed) {
    playPetSfx("paw", "dog", breed);
  }

  // =========================================================================
  // PARROT CALLS, WING FLAP & REAL-TIME ParrotSyrinxDSP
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
    g.connect(masterGain);

    osc.start(s0);
    osc.stop(s0 + dur + 0.02);
    if (mod) {
      mod.start(s0);
      mod.stop(s0 + dur + 0.02);
    }
  }

  function playParrotCallProcedural(ac, br, m) {
    try {
      const t = ac.currentTime;
      const isFarewell = m === "farewell";
      const j = 0.96 + Math.random() * 0.08;

      if (br === "african_grey") {
        scheduleMelodicTone(ac, t, { type: "sine", f0: 1320 * j, f1: 1790 * j, f2: 1720 * j, dur: 0.16, peak: 0.082, vibHz: 5.5, vibDepth: 14 });
        scheduleMelodicTone(ac, t + 0.18, { type: "sine", f0: (isFarewell ? 1760 : 1860) * j, f1: (isFarewell ? 1420 : 1490) * j, f2: (isFarewell ? 1310 : 1560) * j, dur: 0.18, peak: 0.076, vibHz: 5.2, vibDepth: 12 });
        return;
      }
      if (br === "cockatoo") {
        const dur1 = 0.21;
        const src = createGlottalSource(ac, t, dur1, { f0: 880 * j, pitchPoints: [[0, 860 * j], [dur1 * 0.45, 1340 * j], [dur1, (isFarewell ? 920 : 1080) * j]], subGain: 0.05, sawGain: 0.22, triGain: 0.65, h2Gain: 0.22, vibHz: 18, vibDepth: 0.022, breathGain: 0.012 });
        routeThroughFormantBank(ac, src, t, dur1, [{ gain: 0.85, q: 3.4, freqs: [[0, 1120], [dur1 * 0.5, 1520], [dur1, 1180]] }, { gain: 0.55, q: 4.2, freqs: [[0, 2280], [dur1, 2450]] }], [[0.03, 0.92, "lin"], [dur1 * 0.72, 0.76, "lin"], [dur1, 0.02, "exp"]], 0.092);
        return;
      }
      if (br === "macaw") {
        const dur1 = 0.26;
        const src = createGlottalSource(ac, t, dur1, { f0: 660 * j, pitchPoints: [[0, 640 * j], [dur1 * 0.38, 1020 * j], [dur1, (isFarewell ? 680 : 790) * j]], subGain: 0.10, sawGain: 0.24, triGain: 0.64, h2Gain: 0.24, vibHz: 14, vibDepth: 0.020, breathGain: 0.014 });
        routeThroughFormantBank(ac, src, t, dur1, [{ gain: 0.92, q: 3.2, freqs: [[0, 920], [dur1 * 0.45, 1260], [dur1, 960]] }, { gain: 0.62, q: 3.8, freqs: [[0, 1780], [dur1 * 0.5, 2120], [dur1, 1720]] }], [[0.035, 0.95, "lin"], [dur1 * 0.70, 0.78, "lin"], [dur1, 0.02, "exp"]], 0.095);
        return;
      }
      if (br === "cockatiel") {
        const melody = isFarewell
          ? [[0.0, 2280, 2020, 0.12], [0.13, 2040, 1820, 0.12], [0.26, 1850, 1620, 0.14], [0.42, 1660, 1480, 0.16]]
          : [[0.0, 1680, 2120, 0.11], [0.12, 2100, 1880, 0.11], [0.24, 1920, 2380, 0.13], [0.39, 2160, 2480, 0.15]];
        melody.forEach((n) => scheduleMelodicTone(ac, t + n[0], { type: "sine", f0: n[1] * j, f1: n[2] * j, f2: n[2] * 0.98 * j, dur: n[3], peak: 0.072, vibHz: 5.8, vibDepth: 16 }));
        return;
      }
      if (br === "budgie") {
        const notes = [1960, 2580, 2240, 2860, 2380, isFarewell ? 2020 : 2980];
        notes.forEach((freq, idx) => scheduleMelodicTone(ac, t + idx * 0.062, { type: idx % 2 === 0 ? "sine" : "triangle", f0: freq * 0.88 * j, f1: freq * 1.12 * j, f2: freq * 0.96 * j, dur: 0.058, peak: 0.064, vibHz: 38, vibDepth: 55 }));
        return;
      }
      if (br === "amazon") {
        scheduleMelodicTone(ac, t, { type: "triangle", f0: 1280 * j, f1: 1740 * j, f2: 1580 * j, dur: 0.165, peak: 0.078, vibHz: 22, vibDepth: 48, formantHz: 1850, formantQ: 2.0 });
        scheduleMelodicTone(ac, t + 0.18, { type: "sine", f0: 1560 * j, f1: (isFarewell ? 1360 : 1980) * j, f2: (isFarewell ? 1240 : 1860) * j, dur: 0.175, peak: 0.074, vibHz: 19, vibDepth: 34 });
        return;
      }
      if (br === "lovebird") {
        [0.0, 0.125].forEach((off, idx) => {
          const mult = idx === 0 ? 1.0 : (isFarewell ? 0.92 : 1.08);
          scheduleMelodicTone(ac, t + off, { type: "sine", f0: 2380 * mult * j, f1: 3060 * mult * j, f2: 2620 * mult * j, dur: 0.088, peak: 0.066, vibHz: 30, vibDepth: 32 });
        });
        return;
      }
      const steps = isFarewell ? [2820, 2480, 2140, 1820] : [1760, 2140, 2540, 2960];
      steps.forEach((f, idx) => scheduleMelodicTone(ac, t + idx * 0.068, { type: "sine", f0: f * 0.94 * j, f1: f * 1.08 * j, f2: f * j, dur: 0.074, peak: 0.065, vibHz: 26, vibDepth: 28 }));
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function playParrotCall(breed, mood) {
    if (!enabled || isSilentHeadless()) return;
    withRunningContext((ac) => {
      try {
        const br = normalizeParrotBreed(breed);
        const vp = PARROT_VOICES[br] || PARROT_VOICES.macaw;
        const spec = vp.sampleSpec;
        const m = String(mood || "greeting").toLowerCase();
        const clip = pickClipForBreed("parrot:" + br, spec.clips);
        const rateMul = m === "farewell" ? 0.95 : (m === "whistle" ? 1.03 : 1.0);
        const gainMul = 0.50;
        const cached = SampleVoiceBank.getCached(clip);
        if (cached) {
          playSampleBuffer(ac, cached, spec, { rateMul, gainMul });
        } else if (clip) {
          SampleVoiceBank.load(ac, clip).then((buf) => {
            if (!enabled || isSilentHeadless() || !ctx || ctx.state !== "running") return;
            if (buf) playSampleBuffer(ctx, buf, spec, { rateMul, gainMul });
            else playParrotCallProcedural(ctx, br, m);
          }).catch(() => {
            if (enabled && !isSilentHeadless() && ctx && ctx.state === "running") {
              playParrotCallProcedural(ctx, br, m);
            }
          });
        } else {
          playParrotCallProcedural(ac, br, m);
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playParrotWingFlap(breed) {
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
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    });
  }

  function playParrotIntroSquawk(ac, br, seq) {
    // Quick 145ms real species parrot squawk preceding Tier 0 / Tier 2 / Tier 3 speech
    try {
      const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;
      const spec = vp.sampleSpec;
      const clip = (spec.clips && spec.clips[0]) || "parrot_ringneck_01.ogg";
      const cached = SampleVoiceBank.getCached(clip) || SampleVoiceBank.getCached("parrot_ringneck_01.ogg");
      if (cached && seq === activeSpeechSeq) {
        const res = playSampleBuffer(ac, cached, spec, { gainMul: 0.34, maxDurSec: 0.17, fadeOutSec: 0.04 });
        if (res && res.src) speechNodes.push(res.src);
        return 0.15;
      }
      // Subtle lightweight avian click-chirp while clip warms in background
      if (clip) SampleVoiceBank.load(ac, clip).catch(() => {});
      const t = ac.currentTime;
      const base = 1380 * (vp.fShift / 1.44);
      scheduleMelodicTone(ac, t, {
        type: br === "macaw" ? "triangle" : "sine",
        f0: base * 0.88,
        f1: base * 1.24,
        f2: base * 1.06,
        dur: 0.12,
        peak: 0.062,
        vibHz: 26,
        vibDepth: 30,
      });
      return 0.13;
    } catch {
      return 0.08;
    }
  }

  // Real-time WebAudio ParrotSyrinxDSP chain + live AnalyserNode for beak lip-sync
  function ParrotSyrinxDSP(ac, buffer, breed, opts) {
    const o = opts || {};
    const br = normalizeParrotBreed(breed);
    const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;
    const sourceType = String(o.sourceType || "human").toLowerCase();
    const isSignature = sourceType === "signature";
    const volMul = clamp01(typeof o.volume === "number" ? o.volume : 1.0);
    const startAt = ac.currentTime + Math.max(0, Number(o.delaySec || 0));

    const src = ac.createBufferSource();
    src.buffer = buffer;

    // Species-calibrated playbackRate
    const baseRate = isSignature
      ? Number(vp.syrinxSigRate || 1.0)
      : Number(vp.syrinxHumanRate || 1.30);
    const jitter = (Math.random() * 2 - 1) * (isSignature ? 0.015 : 0.025);
    const rate = Math.max(0.85, Math.min(1.62, baseRate * (1 + jitter) * Number(o.rateMul || 1.0)));
    src.playbackRate.setValueAtTime(rate, startAt);

    const playDur = Math.max(0.08, buffer.duration / rate);
    const fScale = Number(vp.formantScale || 1.0);

    const analyser = ac.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.55;

    const envGain = ac.createGain();
    const targetGain = (isSignature ? 0.72 : 0.62) * Math.max(0.15, volMul);
    const fadeIn = Math.min(0.016, playDur * 0.2);
    const fadeOut = Math.min(0.045, playDur * 0.25);
    envGain.gain.setValueAtTime(0.0001, startAt);
    envGain.gain.linearRampToValueAtTime(targetGain, startAt + fadeIn);
    if (playDur > fadeIn + fadeOut + 0.01) {
      envGain.gain.setValueAtTime(targetGain, startAt + playDur - fadeOut);
    }
    envGain.gain.exponentialRampToValueAtTime(0.0001, startAt + playDur);

    const startedNodes = [src];

    if (isSignature) {
      // Signature clips are pre-rendered raspy parrot voices: subtle species formant + pitch shift + AnalyserNode
      const speciesPeak = ac.createBiquadFilter();
      speciesPeak.type = "peaking";
      speciesPeak.frequency.setValueAtTime(Math.round(1450 * fScale), startAt);
      speciesPeak.gain.setValueAtTime(br === "macaw" ? 2.0 : (br === "budgie" ? 2.5 : 1.0), startAt);
      speciesPeak.Q.value = 1.6;

      src.connect(speciesPeak);
      speciesPeak.connect(envGain);
      envGain.connect(analyser);
      analyser.connect(masterGain);
    } else {
      // Full real-time ParrotSyrinxDSP chain:
      // HPF 320 Hz -> Peaking 1280 Hz (+7.5 dB, Q=2.3) -> Peaking 2580 Hz (+8.0 dB, Q=2.9)
      // -> LPF 5600 Hz (Q=0.7) -> Asymmetric reed WaveShaper (drive=1.65)
      // -> AM vocal-tract rasp GainNode (28..44 Hz LFO, depth=0.22) -> AnalyserNode -> masterGain
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(320, startAt);
      hp.Q.value = 0.72;

      const pk1 = ac.createBiquadFilter();
      pk1.type = "peaking";
      pk1.frequency.setValueAtTime(Math.round(1280 * fScale), startAt);
      pk1.gain.setValueAtTime(7.5, startAt);
      pk1.Q.value = 2.3;

      const pk2 = ac.createBiquadFilter();
      pk2.type = "peaking";
      pk2.frequency.setValueAtTime(Math.min(4600, Math.round(2580 * fScale)), startAt);
      pk2.gain.setValueAtTime(8.0, startAt);
      pk2.Q.value = 2.9;

      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(5600, startAt);
      lp.Q.value = 0.7;

      const reed = ac.createWaveShaper();
      reed.curve = getSyrinxReedCurve();
      reed.oversample = "2x";

      const raspGain = ac.createGain();
      raspGain.gain.setValueAtTime(0.88, startAt);
      const raspLfo = ac.createOscillator();
      raspLfo.type = "sine";
      const raspHz = Math.max(28, Math.min(44, Number(vp.raspHz || 34)));
      raspLfo.frequency.setValueAtTime(raspHz, startAt);
      const raspDepth = ac.createGain();
      raspDepth.gain.setValueAtTime(0.22, startAt);
      raspLfo.connect(raspDepth);
      raspDepth.connect(raspGain.gain);
      raspLfo.start(startAt);
      raspLfo.stop(startAt + playDur + 0.05);
      startedNodes.push(raspLfo);

      src.connect(hp);
      hp.connect(pk1);
      pk1.connect(pk2);
      pk2.connect(lp);
      lp.connect(reed);
      reed.connect(raspGain);
      raspGain.connect(envGain);
      envGain.connect(analyser);
      analyser.connect(masterGain);
    }

    activeSpeechAnalyser = analyser;
    speechAnalyserFloat = new Float32Array(analyser.fftSize);
    speechAnalyserBytes = new Uint8Array(analyser.fftSize);
    isParrotSpeaking = true;

    for (let i = 0; i < startedNodes.length; i++) {
      speechNodes.push(startedNodes[i]);
    }

    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      for (let i = 0; i < startedNodes.length; i++) {
        try { startedNodes[i].stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        try { startedNodes[i].disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      try { envGain.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      try { analyser.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      if (activeSpeechAnalyser === analyser) {
        activeSpeechAnalyser = null;
        speechRmsSmoothed = 0;
        isParrotSpeaking = false;
      }
    };

    src.onended = () => {
      if (activeSpeechAnalyser === analyser) {
        activeSpeechAnalyser = null;
        speechRmsSmoothed = 0;
        isParrotSpeaking = false;
      }
      if (typeof o.onEnded === "function") {
        try { o.onEnded(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    };

    src.start(startAt);
    return { source: src, analyser, durationSec: playDur, stop };
  }

  function getSpeechAmplitude() {
    if (!isParrotSpeaking || !activeSpeechAnalyser) {
      speechRmsSmoothed = 0;
      return 0;
    }
    try {
      let sumSq = 0;
      const n = activeSpeechAnalyser.fftSize;
      if (typeof activeSpeechAnalyser.getFloatTimeDomainData === "function") {
        if (!speechAnalyserFloat || speechAnalyserFloat.length !== n) {
          speechAnalyserFloat = new Float32Array(n);
        }
        activeSpeechAnalyser.getFloatTimeDomainData(speechAnalyserFloat);
        for (let i = 0; i < n; i++) {
          const s = speechAnalyserFloat[i];
          sumSq += s * s;
        }
      } else {
        if (!speechAnalyserBytes || speechAnalyserBytes.length !== n) {
          speechAnalyserBytes = new Uint8Array(n);
        }
        activeSpeechAnalyser.getByteTimeDomainData(speechAnalyserBytes);
        for (let i = 0; i < n; i++) {
          const s = (speechAnalyserBytes[i] - 128) / 128;
          sumSq += s * s;
        }
      }
      const rms = Math.sqrt(sumSq / n);
      const rawLevel = Math.max(0, Math.min(1, (rms - 0.010) * 5.6));
      speechRmsSmoothed = speechRmsSmoothed * 0.42 + rawLevel * 0.58;
      return speechRmsSmoothed;
    } catch {
      return 0;
    }
  }

  function stopParrotSpeech() {
    activeSpeechSeq += 1;
    isParrotSpeaking = false;
    activeSpeechAnalyser = null;
    speechRmsSmoothed = 0;
    if (speechCleanupTimer) { clearTimeout(speechCleanupTimer); speechCleanupTimer = 0; }
    if (speechFallbackTimer) { clearTimeout(speechFallbackTimer); speechFallbackTimer = 0; }
    try {
      if (typeof window !== "undefined" && window.speechSynthesis && typeof window.speechSynthesis.cancel === "function") {
        window.speechSynthesis.cancel();
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    for (let i = 0; i < speechNodes.length; i++) {
      try { speechNodes[i].stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      try { speechNodes[i].disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
    speechNodes = [];
  }

  function parseSpeechSyllables(text) {
    const clean = String(text || "").toLowerCase();
    const vowelRe = /[аяоёуюиыэеaeiouy]/g;
    const syllables = [];
    let m;
    while ((m = vowelRe.exec(clean)) !== null) {
      const prev = m.index > 0 ? clean[m.index - 1] : "";
      const next = m.index + 1 < clean.length ? clean[m.index + 1] : "";
      const hasRolledR = prev === "р" || prev === "r" || next === "р" || next === "r";
      const hasPlosive = "кптгбдkptgbdчцшщ".indexOf(prev) >= 0;
      syllables.push({ ch: m[0], idx: m.index, rolledR: hasRolledR, plosive: hasPlosive });
      if (syllables.length >= 14) break;
    }
    if (!syllables.length) {
      return [
        { ch: "a", idx: 0, rolledR: true, plosive: true },
        { ch: "e", idx: 1, rolledR: false, plosive: false },
        { ch: "o", idx: 2, rolledR: true, plosive: true },
      ];
    }
    return syllables;
  }

  function synthesizeAvianChatterBuffer(ac, text, breed) {
    // Tier 3 expressive avian syrinx chatter buffer: consonant bursts + rolled-R trills + melodic vowel chirps
    const br = normalizeParrotBreed(breed);
    const vp = PARROT_VOICES[br] || PARROT_VOICES.african_grey;
    const syls = parseSpeechSyllables(text);
    const sr = Math.min(48000, Math.max(22050, ac.sampleRate || 24000));
    const isQuestion = String(text || "").indexOf("?") >= 0;
    const isExcited = String(text || "").indexOf("!") >= 0;
    const baseSylDur = Math.max(0.095, Math.min(0.16, 0.135 / (vp.rate || 1.0)));

    // Pre-calculate exact duration
    let totalSec = 0.06;
    const plan = [];
    for (let i = 0; i < syls.length; i++) {
      const s = syls[i];
      const accented = i === 0 || i === syls.length - 1 || i % 3 === 1;
      const dur = baseSylDur * (accented ? 1.15 : 0.88) * (s.rolledR ? 1.22 : 1.0);
      const gap = (i % 4 === 3) ? 0.075 : 0.028;
      plan.push({ s, start: totalSec, dur, accented });
      totalSec += dur + gap;
    }
    totalSec += 0.08;

    const totalSamples = Math.max(1024, Math.ceil(totalSec * sr));
    const buf = ac.createBuffer(1, totalSamples, sr);
    const out = buf.getChannelData(0);

    let phase1 = 0;
    let phase2 = 0;
    for (let p = 0; p < plan.length; p++) {
      const item = plan[p];
      const frac = plan.length > 1 ? p / (plan.length - 1) : 0.5;
      let contour = 1.0 + Math.sin(frac * Math.PI) * 0.18;
      if (isQuestion && p === plan.length - 1) contour *= 1.32;
      if (isExcited && item.accented) contour *= 1.12;
      const f0Base = (vp.baseF0 || 340) * 0.92 * contour;
      const startIdx = Math.floor(item.start * sr);
      const len = Math.min(totalSamples - startIdx, Math.floor(item.dur * sr));
      const amp = item.accented ? 0.72 : 0.52;
      const vowelHarm = "иыiy".indexOf(item.s.ch) >= 0 ? 3.0 : ("аяa".indexOf(item.s.ch) >= 0 ? 2.0 : 2.5);

      for (let i = 0; i < len; i++) {
        const u = i / Math.max(1, len - 1);
        // Smooth attack/release envelope
        const attack = Math.min(1, u / 0.14);
        const release = Math.min(1, (1 - u) / 0.22);
        let env = attack * release;

        // Consonant plosive burst at onset (first 18ms)
        let burst = 0;
        if (item.s.plosive && i < sr * 0.018) {
          const bu = i / (sr * 0.018);
          burst = (Math.random() * 2 - 1) * (1 - bu) * 0.35;
        }

        // Rolled-R syrinx amplitude & pitch trill (~34 Hz)
        const trillHz = item.s.rolledR ? 34 : 13;
        const trillDepth = item.s.rolledR ? 0.42 : 0.08;
        const tSec = i / sr;
        const trillMod = 1.0 - trillDepth * (0.5 - 0.5 * Math.sin(2 * Math.PI * trillHz * tSec));

        // Pitch glide (avian inflection)
        const glide = (isQuestion && p === plan.length - 1)
          ? (0.94 + 0.38 * u)
          : (0.95 + 0.18 * Math.sin(u * Math.PI) - 0.08 * u);
        const freq = f0Base * glide * (1 + (item.s.rolledR ? 0.06 * Math.sin(2 * Math.PI * 34 * tSec) : 0));

        phase1 += (2 * Math.PI * freq) / sr;
        phase2 += (2 * Math.PI * freq * vowelHarm) / sr;

        // Saw-like bright glottal + avian upper formant tone
        const p1Norm = (phase1 / (2 * Math.PI)) % 1;
        const saw = (p1Norm * 2 - 1) * 0.45 + Math.sin(phase1) * 0.55;
        const h2 = Math.sin(phase2) * 0.36;
        const sample = (saw + h2 + burst) * env * trillMod * amp;
        out[startIdx + i] = Math.max(-0.98, Math.min(0.98, out[startIdx + i] + sample));
      }
    }
    return buf;
  }

  async function trySynthesizePiperBuffer(ac, text, lang) {
    const tts = typeof window !== "undefined" ? window.STORM_TTS : null;
    if (!tts || typeof tts.workerCall !== "function") return null;
    const st = tts.status || {};
    if (!st.runtime_ready || !Array.isArray(st.voices) || !st.voices.length) return null;
    const target = String(lang || "ru").split("-")[0].toLowerCase();
    const voice =
      st.voices.find((v) => v && v.installed && String(v.lang || "").split("-")[0].toLowerCase() === target) ||
      st.voices.find((v) => v && v.installed && (target === "be" || target === "uk") && String(v.lang || "").split("-")[0].toLowerCase() === "ru");
    if (!voice) return null;
    try {
      const res = await tts.workerCall({
        type: "synthesize",
        voiceId: voice.id,
        text: String(text || "").trim(),
        prosody: { lengthScale: 1.16, noiseScale: 0.72, noiseW: 0.85, speakerId: 0 },
      });
      if (!res || !res.pcm || !res.pcm.length) return null;
      const pcm = res.pcm instanceof Float32Array ? res.pcm : new Float32Array(res.pcm);
      const sr = Number(res.sampleRate || 22050);
      const buf = ac.createBuffer(1, pcm.length, sr);
      buf.copyToChannel(pcm, 0);
      return { buffer: buf, voiceId: voice.id };
    } catch {
      return null;
    }
  }

  function speakParrot(text, breedOrOpts, onStartOrOpts, maybeOnEnd) {
    let rawBreed = breedOrOpts;
    let optsObj = onStartOrOpts;
    let onStart = null;
    let onEnd = null;
    let explicitLang = null;
    let volumeMul = 1.0;
    let memoryAudioBuffer = null;
    let memoryId = null;
    let allowSystemTts = false;
    let skipIntroSquawk = false;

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
      if (optsObj.memoryAudioBuffer) memoryAudioBuffer = optsObj.memoryAudioBuffer;
      if (optsObj.memoryId) memoryId = String(optsObj.memoryId);
      if (optsObj.allowSystemTts === true) allowSystemTts = true;
      if (optsObj.skipIntroSquawk === true) skipIntroSquawk = true;
    }

    const lang = detectLang(explicitLang, text);
    const spokenText = (typeof text === "string" && text.trim().length > 0)
      ? text.trim()
      : getParrotPhrase(lang, br);

    stopParrotSpeech();
    const seq = ++activeSpeechSeq;

    const finishWith = (meta) => {
      if (seq !== activeSpeechSeq) return;
      isParrotSpeaking = false;
      activeSpeechAnalyser = null;
      speechRmsSmoothed = 0;
      if (speechCleanupTimer) { clearTimeout(speechCleanupTimer); speechCleanupTimer = 0; }
      if (typeof onEnd === "function") {
        try { onEnd(spokenText, Object.assign({ breed: br }, meta || {})); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    };

    // Non-talking breeds (cockatiel, lovebird, lorikeet) respond with cheerful real bird call
    if (!vp.canTalk && !memoryAudioBuffer && !memoryId) {
      const durationMs = 1500;
      if (typeof onStart === "function") {
        try { onStart(spokenText, { engine: "whistle", canTalk: false, durationMs, breed: br }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      playParrotCall(br, "whistle");
      speechCleanupTimer = setTimeout(() => finishWith({ engine: "whistle", canTalk: false }), durationMs);
      return { text: spokenText, canTalk: false, breed: br };
    }

    // Silent headless QA mode: never touches WebAudio/mic/speechSynthesis, still fires clean UI callbacks
    if (!enabled || isSilentHeadless()) {
      const sig = matchSignatureParrotClip(spokenText);
      const durationMs = 680;
      if (typeof onStart === "function") {
        try { onStart(spokenText, { engine: sig ? "signature_clip" : "avian_chatter", silent: true, canTalk: true, durationMs, breed: br }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      speechCleanupTimer = setTimeout(() => finishWith({ engine: sig ? "signature_clip" : "avian_chatter", silent: true, canTalk: true }), durationMs);
      return { text: spokenText, canTalk: true, breed: br };
    }

    // Run 4-tier async pipeline (Tier 0 -> Tier 1 -> Tier 2 -> Tier 3)
    withRunningContext((ac) => {
      (async () => {
        if (seq !== activeSpeechSeq) return;

        // Helper to play a decoded buffer through ParrotSyrinxDSP and manage lifecycle
        const runDsp = (buf, sourceType, engineName, tier, extraMeta, introDelaySec) => {
          if (seq !== activeSpeechSeq) return;
          const handle = ParrotSyrinxDSP(ac, buf, br, {
            sourceType,
            volume: volumeMul,
            delaySec: introDelaySec || 0,
            onEnded: () => finishWith(Object.assign({ engine: engineName, tier, canTalk: true }, extraMeta || {})),
          });
          const totalMs = Math.max(550, Math.round((handle.durationSec + (introDelaySec || 0) + 0.14) * 1000));
          if (typeof onStart === "function") {
            try { onStart(spokenText, Object.assign({ engine: engineName, tier, canTalk: true, durationMs: totalMs, breed: br }, extraMeta || {})); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          }
          if (speechCleanupTimer) clearTimeout(speechCleanupTimer);
          speechCleanupTimer = setTimeout(() => {
            finishWith(Object.assign({ engine: engineName, tier, canTalk: true }, extraMeta || {}));
          }, totalMs + 800);
        };

        // ---- TIER 0: Remembered User Voice Clip -> ParrotSyrinxDSP ----
        let memBuf = memoryAudioBuffer;
        let memEntryId = memoryId;
        if (!memBuf && window.STORM_PARROT_MEMORY) {
          if (memEntryId) {
            memBuf = await window.STORM_PARROT_MEMORY.getAudioBuffer(memEntryId, ac);
          } else {
            const matched = window.STORM_PARROT_MEMORY.findEntryByText(spokenText);
            if (matched && matched.has_audio) {
              memEntryId = matched.id;
              memBuf = await window.STORM_PARROT_MEMORY.getAudioBuffer(matched.id, ac);
            }
          }
        }
        if (seq !== activeSpeechSeq) return;
        if (memBuf && memBuf.length > 0) {
          const introDelay = skipIntroSquawk ? 0 : playParrotIntroSquawk(ac, br, seq);
          runDsp(memBuf, "human", "parrot_memory_voice", 0, { memoryId: memEntryId || "" }, introDelay);
          return;
        }

        // ---- TIER 1: Signature Raspy Parrot Clips (12 pre-rendered .ogg) ----
        const sigClip = matchSignatureParrotClip(spokenText);
        if (sigClip) {
          const sigBuf = await SampleVoiceBank.load(ac, sigClip.file);
          if (seq !== activeSpeechSeq) return;
          if (sigBuf && sigBuf.length > 0) {
            runDsp(sigBuf, "signature", "signature_clip", 1, { clipId: sigClip.id }, 0);
            return;
          }
        }

        // ---- TIER 2: Offline Piper Neural TTS PCM -> ParrotSyrinxDSP ----
        const piperRes = await trySynthesizePiperBuffer(ac, spokenText, lang);
        if (seq !== activeSpeechSeq) return;
        if (piperRes && piperRes.buffer && piperRes.buffer.length > 0) {
          const introDelay = skipIntroSquawk ? 0 : playParrotIntroSquawk(ac, br, seq);
          runDsp(piperRes.buffer, "piper", "piper_syrinx", 2, { voiceId: piperRes.voiceId }, introDelay);
          return;
        }

        // ---- Explicit opt-in System TTS ONLY if caller explicitly passes allowSystemTts: true ----
        if (allowSystemTts && typeof window !== "undefined" && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === "function") {
          try {
            const utt = new window.SpeechSynthesisUtterance(spokenText);
            utt.lang = lang === "ru" ? "ru-RU" : "en-US";
            utt.pitch = vp.pitch;
            utt.rate = vp.rate;
            utt.volume = Math.max(0.15, Math.min(1.0, effectiveMasterVolume() * volumeMul));
            utt.onstart = () => {
              if (seq !== activeSpeechSeq) return;
              if (typeof onStart === "function") {
                try { onStart(spokenText, { engine: "system_tts_optin", tier: 3, canTalk: true, breed: br }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
              }
            };
            utt.onend = () => finishWith({ engine: "system_tts_optin", tier: 3, canTalk: true });
            utt.onerror = () => finishWith({ engine: "system_tts_optin", tier: 3, canTalk: true });
            window.speechSynthesis.speak(utt);
            speechCleanupTimer = setTimeout(() => finishWith({ engine: "system_tts_optin", tier: 3, canTalk: true }), 8000);
            return;
          } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }

        // ---- TIER 3: Upgraded Expressive Avian Squawk-Chatter -> ParrotSyrinxDSP ----
        const introDelay = skipIntroSquawk ? 0 : playParrotIntroSquawk(ac, br, seq);
        const chatterBuf = synthesizeAvianChatterBuffer(ac, spokenText, br);
        runDsp(chatterBuf, "chatter", "avian_chatter", 3, {}, introDelay);
      })();
    });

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
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      });
      return;
    }

    if (kind === "flutter" || kind === "wing") {
      playParrotWingFlap(breed);
    }
  }

  function playPetVoice(species, arg2, arg3) {
    // Supports BOTH playPetVoice(species, breed, mood) AND legacy playPetVoice(species, kind, breed)
    if (!enabled || isSilentHeadless()) return;
    const sp = String(species || "cat").toLowerCase();
    let kind = "greeting";
    let breed = "";

    const isArg2Breed =
      (sp === "cat" && looksLikeCatBreed(arg2)) ||
      (sp === "dog" && looksLikeDogBreed(arg2)) ||
      (sp === "parrot" && looksLikeParrotBreed(arg2));

    if (isArg2Breed) {
      breed = arg2;
      kind = typeof arg3 === "string" && arg3.trim() ? arg3 : "greeting";
    } else {
      kind = typeof arg2 === "string" && arg2.trim() ? arg2 : "greeting";
      breed = typeof arg3 === "string" ? arg3 : "";
    }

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

  function preloadBreed(species, breed) {
    SampleVoiceBank.preloadBreed(species, breed);
  }

  // =========================================================================
  // IPC BRIDGE HELPER (Works across WebView2 postMessage, STORM_APP_IPC & HTTP)
  // =========================================================================

  function sendAppIpc(cmd, payload) {
    const pl = payload || {};
    try {
      if (typeof window !== "undefined" && typeof window.STORM_APP_IPC === "function") {
        return Promise.resolve(window.STORM_APP_IPC(cmd, pl));
      }
      if (typeof window !== "undefined" && window.STORM_APP && typeof window.STORM_APP.ipc === "function") {
        window.STORM_APP.ipc(cmd, pl);
        return Promise.resolve({ ok: true, via: "storm_app" });
      }
      if (typeof window !== "undefined" && window.ipc && typeof window.ipc.postMessage === "function") {
        window.ipc.postMessage(JSON.stringify({ cmd, payload: pl }));
        return Promise.resolve({ ok: true, via: "postMessage" });
      }
      if (typeof window !== "undefined" && window.location && window.location.protocol !== "file:") {
        const headers = { "Content-Type": "application/json" };
        if (window.STORM_APP && typeof window.STORM_APP.getSessionToken === "function") {
          const tok = window.STORM_APP.getSessionToken();
          if (tok) headers["X-Storm-Token"] = tok;
        }
        return fetch("/api/ipc", {
          method: "POST",
          headers,
          body: JSON.stringify({ cmd, payload: pl }),
        }).then((r) => ({ ok: r.ok, via: "http" })).catch(() => ({ ok: false, via: "http" }));
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    return Promise.resolve({ ok: false, via: "none" });
  }

  // =========================================================================
  // PERSISTENT PARROT MEMORY STORE (window.STORM_PARROT_MEMORY)
  // IndexedDB storm_parrot_memory_v1 / store "clips" + settings metadata sync
  // Caps: <= 32 entries, <= 120 chars/phrase (parity with src/models.rs), <= 24 audio clips, <= 4.5s (<= 144 KB) per clip, <= 3.5 MB total
  // =========================================================================

  const PARROT_MEM_DB_NAME = "storm_parrot_memory_v1";
  const PARROT_MEM_STORE = "clips";
  const PARROT_MEM_LS_KEY = "storm_parrot_memory_meta_v1";
  const PARROT_TARGET_SR = 16000;
  const PARROT_MAX_CLIPS = 24;
  const PARROT_MAX_CLIP_SEC = 4.5;
  const PARROT_MAX_CLIP_SAMPLES = Math.floor(PARROT_TARGET_SR * PARROT_MAX_CLIP_SEC); // 72000 samples = 144000 bytes
  const PARROT_MAX_CLIP_BYTES = PARROT_MAX_CLIP_SAMPLES * 2;
  const PARROT_MAX_TOTAL_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB
  const PARROT_MAX_ENTRIES = 32;
  const PARROT_MAX_TEXT_CHARS = 120;

  function capParrotText(raw) {
    return Array.from(String(raw || "").trim().replace(/\s+/g, " "))
      .slice(0, PARROT_MAX_TEXT_CHARS)
      .join("")
      .trim();
  }

  function trimAndPreparePcm16(float32, inputSampleRate) {
    if (!float32 || !float32.length) {
      return { pcm16: new Int16Array(0), sampleRate: PARROT_TARGET_SR, durationSec: 0 };
    }
    const srIn = Math.max(8000, Number(inputSampleRate || 48000));
    const n = float32.length;

    // Step 1: Trim leading & trailing silence (keep 45ms gentle head/tail margin)
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(float32[i]);
      if (a > peak) peak = a;
    }
    const thresh = Math.max(0.012, peak * 0.06);
    let start = 0;
    while (start < n && Math.abs(float32[start]) < thresh) start++;
    let end = n - 1;
    while (end > start && Math.abs(float32[end]) < thresh) end--;
    const margin = Math.floor(srIn * 0.045);
    start = Math.max(0, start - margin);
    end = Math.min(n - 1, end + margin);
    if (end <= start) {
      start = 0;
      end = n - 1;
    }
    const trimmedLen = end - start + 1;

    // Step 2: Downsample to 16 kHz with box-average anti-alias filter + linear interpolation
    const ratio = srIn / PARROT_TARGET_SR;
    const outLen = Math.min(PARROT_MAX_CLIP_SAMPLES, Math.max(1, Math.floor(trimmedLen / ratio)));
    const resampled = new Float32Array(outLen);
    let outPeak = 0;
    const winHalf = ratio > 1.5 ? Math.max(1, Math.floor(ratio * 0.5)) : 0;

    for (let i = 0; i < outLen; i++) {
      const srcPos = start + i * ratio;
      let val = 0;
      if (winHalf > 0) {
        const c = Math.round(srcPos);
        const lo = Math.max(start, c - winHalf);
        const hi = Math.min(end, c + winHalf);
        let sum = 0;
        let cnt = 0;
        for (let k = lo; k <= hi; k++) {
          sum += float32[k];
          cnt++;
        }
        val = cnt > 0 ? sum / cnt : 0;
      } else {
        const idx = Math.floor(srcPos);
        const frac = srcPos - idx;
        const s0 = float32[Math.min(end, idx)];
        const s1 = float32[Math.min(end, idx + 1)];
        val = s0 + (s1 - s0) * frac;
      }
      resampled[i] = val;
      const av = Math.abs(val);
      if (av > outPeak) outPeak = av;
    }

    // Step 3: Peak normalize to 0.90 + 12ms smooth fade-in/fade-out + Int16 quantization
    const gain = outPeak > 0.004 ? Math.min(18.0, 0.90 / outPeak) : 1.0;
    const fadeSamples = Math.min(Math.floor(outLen * 0.15), Math.floor(PARROT_TARGET_SR * 0.012));
    const pcm16 = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      let env = 1.0;
      if (i < fadeSamples) env = i / Math.max(1, fadeSamples);
      else if (i >= outLen - fadeSamples) env = (outLen - 1 - i) / Math.max(1, fadeSamples);
      const clamped = Math.max(-1, Math.min(1, resampled[i] * gain * env));
      pcm16[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
    return {
      pcm16,
      sampleRate: PARROT_TARGET_SR,
      durationSec: Number((outLen / PARROT_TARGET_SR).toFixed(2)),
    };
  }

  function createParrotMemoryStore() {
    let dbPromise = null;
    const memAudioFallback = new Map(); // id -> { id, pcm: ArrayBuffer, sampleRate, createdAt }
    const changeListeners = new Set();
    let settingsGetFn = null;
    let settingsSaveFn = null;
    let cachedMeta = null;
    let lastRecallId = "";

    function defaultMeta() {
      return {
        entries: [],
        listen_enabled: true,
        auto_repeat_on_hear: true,
        spontaneous_recall: true,
      };
    }

    function normalizeMeta(raw) {
      const base = defaultMeta();
      if (!raw || typeof raw !== "object") return base;
      const entries = Array.isArray(raw.entries)
        ? raw.entries
            .filter((e) => e && typeof e === "object" && typeof e.id === "string" && typeof e.text === "string")
            .map((e) => ({
              id: String(e.id),
              text: capParrotText(e.text),
              lang: String(e.lang || "ru"),
              breed: String(e.breed || "african_grey"),
              has_audio: Boolean(e.has_audio),
              duration_sec: Number(e.duration_sec || 0),
              created_at: Number(e.created_at || Date.now()),
              times_spoken: Number(e.times_spoken || 0),
            }))
            .slice(0, PARROT_MAX_ENTRIES)
        : [];
      return {
        entries,
        listen_enabled: raw.listen_enabled !== false,
        auto_repeat_on_hear: raw.auto_repeat_on_hear !== false,
        spontaneous_recall: raw.spontaneous_recall !== false,
      };
    }

    function readMeta() {
      try {
        if (typeof settingsGetFn === "function") {
          const got = settingsGetFn();
          if (got && typeof got === "object") {
            cachedMeta = normalizeMeta(got);
            return cachedMeta;
          }
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      try {
        const app = typeof window !== "undefined" ? window.STORM_APP : null;
        const pm = app && app.state && app.state.settings && app.state.settings.sanctuary && app.state.settings.sanctuary.parrot_memory;
        if (pm && typeof pm === "object") {
          cachedMeta = normalizeMeta(pm);
          return cachedMeta;
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      if (cachedMeta) return cachedMeta;
      try {
        if (typeof localStorage !== "undefined") {
          const raw = localStorage.getItem(PARROT_MEM_LS_KEY);
          if (raw) {
            cachedMeta = normalizeMeta(JSON.parse(raw));
            return cachedMeta;
          }
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      cachedMeta = defaultMeta();
      return cachedMeta;
    }

    function emitChange(meta) {
      for (const fn of changeListeners) {
        try { fn(meta); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    }

    function persistMeta(nextMeta) {
      const clean = normalizeMeta(nextMeta);
      cachedMeta = clean;
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(PARROT_MEM_LS_KEY, JSON.stringify(clean));
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      let savedViaAdapter = false;
      try {
        if (typeof settingsSaveFn === "function") {
          settingsSaveFn(clean);
          savedViaAdapter = true;
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      if (!savedViaAdapter) {
        try {
          const app = typeof window !== "undefined" ? window.STORM_APP : null;
          if (app && typeof app.updateSanctuarySettings === "function") {
            app.updateSanctuarySettings({ parrot_memory: clean }, true);
          } else if (app && app.state && app.state.settings) {
            if (!app.state.settings.sanctuary) app.state.settings.sanctuary = {};
            app.state.settings.sanctuary.parrot_memory = clean;
            sendAppIpc("update_settings", Object.assign({}, app.state.settings, { explicit_appearance: false }));
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      emitChange(clean);
      return clean;
    }

    function openDb() {
      if (dbPromise) return dbPromise;
      if (typeof indexedDB === "undefined") {
        return Promise.resolve(null);
      }
      dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(PARROT_MEM_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(PARROT_MEM_STORE)) {
              db.createObjectStore(PARROT_MEM_STORE, { keyPath: "id" });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return dbPromise;
    }

    async function idbGetAllRecords() {
      const db = await openDb();
      if (!db) return Array.from(memAudioFallback.values());
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(PARROT_MEM_STORE, "readonly");
          const st = tx.objectStore(PARROT_MEM_STORE);
          const req = st.getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve(Array.from(memAudioFallback.values()));
        } catch {
          resolve(Array.from(memAudioFallback.values()));
        }
      });
    }

    async function idbGetRecord(id) {
      if (memAudioFallback.has(id)) return memAudioFallback.get(id);
      const db = await openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(PARROT_MEM_STORE, "readonly");
          const req = tx.objectStore(PARROT_MEM_STORE).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    async function idbPutRecord(record) {
      memAudioFallback.set(record.id, record);
      const db = await openDb();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(PARROT_MEM_STORE, "readwrite");
          tx.objectStore(PARROT_MEM_STORE).put(record);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    async function idbDeleteRecord(id) {
      memAudioFallback.delete(id);
      const db = await openDb();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(PARROT_MEM_STORE, "readwrite");
          tx.objectStore(PARROT_MEM_STORE).delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    async function idbClearAll() {
      memAudioFallback.clear();
      const db = await openDb();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(PARROT_MEM_STORE, "readwrite");
          tx.objectStore(PARROT_MEM_STORE).clear();
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    async function enforceClipQuotas() {
      const records = await idbGetAllRecords();
      if (!records.length) return [];
      // Sort oldest first for LRU eviction
      records.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      let totalBytes = 0;
      for (let i = 0; i < records.length; i++) {
        totalBytes += records[i] && records[i].pcm ? records[i].pcm.byteLength : 0;
      }
      const evictedIds = [];
      while (records.length > PARROT_MAX_CLIPS || totalBytes > PARROT_MAX_TOTAL_BYTES) {
        const victim = records.shift();
        if (!victim) break;
        totalBytes -= victim.pcm ? victim.pcm.byteLength : 0;
        evictedIds.push(victim.id);
        await idbDeleteRecord(victim.id);
      }
      return evictedIds;
    }

    function genId(prefix) {
      return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    }

    function getVoiceClipLabel(lang, num) {
      try {
        if (typeof window !== "undefined" && typeof window.t === "function") {
          const fullLang = (window.STORM_APP && typeof window.STORM_APP.lang === "function")
            ? window.STORM_APP.lang()
            : (lang || "ru");
          const lbl = window.t(fullLang, "sanc_parrot_voice_clip");
          if (lbl && lbl !== "sanc_parrot_voice_clip") {
            return lbl + " #" + num;
          }
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      const lng = detectLang(lang, "");
      return (lng === "ru" ? "Голосовая фраза" : "Voice phrase") + " #" + num;
    }

    return {
      setSettingsAdapter(getFn, saveFn) {
        settingsGetFn = typeof getFn === "function" ? getFn : null;
        settingsSaveFn = typeof saveFn === "function" ? saveFn : null;
        cachedMeta = null;
        readMeta();
      },

      getLimits() {
        return {
          maxEntries: PARROT_MAX_ENTRIES,
          maxTextChars: PARROT_MAX_TEXT_CHARS,
          maxAudioClips: PARROT_MAX_CLIPS,
          maxClipSec: PARROT_MAX_CLIP_SEC,
          maxClipBytes: PARROT_MAX_CLIP_BYTES,
          maxTotalBytes: PARROT_MAX_TOTAL_BYTES,
          sampleRate: PARROT_TARGET_SR,
        };
      },

      getConfig() {
        const m = readMeta();
        return {
          listen_enabled: m.listen_enabled,
          auto_repeat_on_hear: m.auto_repeat_on_hear,
          spontaneous_recall: m.spontaneous_recall,
        };
      },

      updateConfig(partial) {
        const m = readMeta();
        const next = Object.assign({}, m, partial || {}, { entries: m.entries.slice() });
        return persistMeta(next);
      },

      getEntries() {
        return readMeta().entries.map((e) => Object.assign({}, e));
      },

      findEntryByText(text) {
        const norm = normalizeMatchText(text);
        if (!norm) return null;
        const entries = readMeta().entries;
        for (let i = 0; i < entries.length; i++) {
          if (normalizeMatchText(entries[i].text) === norm) {
            return Object.assign({}, entries[i]);
          }
        }
        return null;
      },

      addTextPhrase(text, opts) {
        const cleanText = capParrotText(text);
        if (!cleanText) return { ok: false, reason: "empty_text" };
        const o = opts || {};
        const lng = detectLang(o.lang, cleanText);
        const br = normalizeParrotBreed(o.breed || "african_grey");
        const m = readMeta();
        const norm = normalizeMatchText(cleanText);
        const entries = m.entries.slice();
        const existingIdx = entries.findIndex((e) => normalizeMatchText(e.text) === norm);
        let entry;
        if (existingIdx >= 0) {
          entry = Object.assign({}, entries[existingIdx], {
            text: cleanText,
            lang: lng,
            breed: br,
            created_at: Date.now(),
          });
          entries.splice(existingIdx, 1);
          entries.unshift(entry);
        } else {
          entry = {
            id: genId("pmt"),
            text: cleanText,
            lang: lng,
            breed: br,
            has_audio: false,
            duration_sec: 0,
            created_at: Date.now(),
            times_spoken: 0,
          };
          entries.unshift(entry);
        }
        if (entries.length > PARROT_MAX_ENTRIES) entries.length = PARROT_MAX_ENTRIES;
        persistMeta(Object.assign({}, m, { entries }));
        return { ok: true, entry };
      },

      async saveVoiceClip(opts) {
        const o = opts || {};
        const rawFloat = o.float32;
        if (!rawFloat || !rawFloat.length) {
          return { ok: false, reason: "empty_audio" };
        }
        const prepared = trimAndPreparePcm16(rawFloat, o.sampleRate || 48000);
        if (!prepared.pcm16.length || prepared.durationSec < 0.12) {
          return { ok: false, reason: "too_short" };
        }
        // Strict byte cap <= 144 KB (72000 Int16 samples)
        let pcm16 = prepared.pcm16;
        if (pcm16.byteLength > PARROT_MAX_CLIP_BYTES) {
          pcm16 = pcm16.slice(0, PARROT_MAX_CLIP_SAMPLES);
        }
        const m = readMeta();
        const voiceCount = m.entries.filter((e) => e.has_audio).length + 1;
        const lng = detectLang(o.lang, o.text || "");
        const br = normalizeParrotBreed(o.breed || "african_grey");
        const label = (o.text && String(o.text).trim().length > 0)
          ? capParrotText(o.text)
          : getVoiceClipLabel(lng, voiceCount);

        const id = genId("pmv");
        const now = Date.now();
        const pcmCopy = pcm16.buffer.slice(pcm16.byteOffset, pcm16.byteOffset + pcm16.byteLength);
        await idbPutRecord({
          id,
          pcm: pcmCopy,
          sampleRate: prepared.sampleRate,
          durationSec: prepared.durationSec,
          createdAt: now,
        });

        const evicted = await enforceClipQuotas();
        const evictedSet = new Set(evicted);

        const entry = {
          id,
          text: label,
          lang: lng,
          breed: br,
          has_audio: true,
          duration_sec: prepared.durationSec,
          created_at: now,
          times_spoken: 1,
        };

        const entries = m.entries
          .map((e) => (evictedSet.has(e.id) ? Object.assign({}, e, { has_audio: false }) : e))
          .filter((e) => !(evictedSet.has(e.id) && /^pmv_/.test(e.id)));
        entries.unshift(entry);
        if (entries.length > PARROT_MAX_ENTRIES) entries.length = PARROT_MAX_ENTRIES;
        persistMeta(Object.assign({}, m, { entries }));
        return { ok: true, entry, pcm16, sampleRate: prepared.sampleRate };
      },

      async getAudioBuffer(id, ac) {
        if (!id) return null;
        const audioCtx = ac || ensureContext();
        if (!audioCtx) return null;
        const rec = await idbGetRecord(String(id));
        if (!rec || !rec.pcm) return null;
        try {
          const sr = Number(rec.sampleRate || PARROT_TARGET_SR);
          const i16 = new Int16Array(rec.pcm);
          if (!i16.length) return null;
          const buf = audioCtx.createBuffer(1, i16.length, sr);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < i16.length; i++) {
            ch[i] = i16[i] < 0 ? i16[i] / 32768 : i16[i] / 32767;
          }
          return buf;
        } catch {
          return null;
        }
      },

      async deleteEntry(id) {
        const targetId = String(id || "");
        if (!targetId) return { ok: false };
        await idbDeleteRecord(targetId);
        const m = readMeta();
        const entries = m.entries.filter((e) => e.id !== targetId);
        persistMeta(Object.assign({}, m, { entries }));
        return { ok: true };
      },

      async clearAll() {
        // Atomically halt mic + speech, wipe memory + IndexedDB + persisted settings + notify backend IPC
        try {
          if (window.STORM_PARROT_MIC && window.STORM_PARROT_MIC.isListening()) {
            await window.STORM_PARROT_MIC.stopListening({ discard: true, reason: "clear_memory" });
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        stopParrotSpeech();
        await idbClearAll();
        lastRecallId = "";
        const m = readMeta();
        const next = Object.assign({}, m, { entries: [] });
        persistMeta(next);
        await sendAppIpc("clear_parrot_memory", {});
        return { ok: true };
      },

      pickRecallEntry(breed) {
        const m = readMeta();
        if (!m.entries.length) return null;
        const br = breed ? normalizeParrotBreed(breed) : "";
        // Avoid repeating the exact same entry twice in a row when multiple exist
        let candidates = m.entries.length > 1
          ? m.entries.filter((e) => e.id !== lastRecallId)
          : m.entries.slice();
        if (!candidates.length) candidates = m.entries.slice();

        // Weighted preference: audio voice clips first, then matching breed, then lower times_spoken
        const audioClips = candidates.filter((e) => e.has_audio);
        const pool = (audioClips.length && Math.random() < 0.72) ? audioClips : candidates;
        const breedMatch = br ? pool.filter((e) => e.breed === br) : [];
        const finalPool = (breedMatch.length && Math.random() < 0.65) ? breedMatch : pool;
        finalPool.sort((a, b) => (a.times_spoken || 0) - (b.times_spoken || 0));
        const topK = Math.min(3, finalPool.length);
        const picked = finalPool[Math.floor(Math.random() * topK)];
        if (!picked) return null;
        lastRecallId = picked.id;

        const updatedEntries = m.entries.map((e) =>
          e.id === picked.id ? Object.assign({}, e, { times_spoken: (e.times_spoken || 0) + 1 }) : e
        );
        persistMeta(Object.assign({}, m, { entries: updatedEntries }));
        return Object.assign({}, picked, { times_spoken: (picked.times_spoken || 0) + 1 });
      },

      onChange(fn) {
        if (typeof fn !== "function") return () => {};
        changeListeners.add(fn);
        return () => changeListeners.delete(fn);
      },
    };
  }

  const parrotMemoryStore = createParrotMemoryStore();

  // =========================================================================
  // LIVE USER-GESTURE PARROT MIC LISTENER (window.STORM_PARROT_MIC)
  // AudioWorkletNode("storm-parrot-mic") + ScriptProcessorNode(2048,1,1) fallback,
  // 350ms pre-roll, 250ms ambient calibration, VAD + 700ms trailing silence,
  // 7000ms hard cap, Esc/visibility/pagehide/pause cleanup, arm_mic_permission IPC
  // =========================================================================

  const MAX_MIC_DURATION_MS = 7000;
  const MIC_CALIBRATION_MS = 250;
  const MIC_PREROLL_SEC = 0.35;
  const MIC_TRAILING_SILENCE_MS = 700;
  const MIC_MIN_SPEECH_MS = 280;
  const MIC_MAX_SPEECH_SEC = 4.5;

  function createParrotMicListener() {
    let active = false;
    let stateName = "idle"; // idle | arming | calibrating | listening | speech | processing
    let sessionSeq = 0;
    let mediaStream = null;
    let sourceNode = null;
    let processorNode = null;
    let muteSinkGain = null;
    let hardTimer = 0;
    let speechRec = null;
    let recognizedText = "";
    let currentOpts = null;
    let activeAc = null;

    // Pre-roll ring buffer + captured speech buffers
    let preRollBuf = null;
    let preRollWrite = 0;
    let preRollFilled = 0;
    let speechChunks = [];
    let speechSampleCount = 0;
    let allChunks = [];
    let allSampleCount = 0;
    let startPerfMs = 0;
    let calibRmsSum = 0;
    let calibCount = 0;
    let noiseFloor = 0.014;
    let calibrated = false;
    let speechDetected = false;
    let speechStartMs = 0;
    let lastVoiceMs = 0;
    let consecutiveHot = 0;
    let lastEmitLevelMs = 0;

    let boundKeyHandler = null;
    let boundVisHandler = null;
    let boundHideHandler = null;

    function emitState(nextState, info) {
      stateName = nextState;
      if (currentOpts && typeof currentOpts.onState === "function") {
        try { currentOpts.onState(nextState, info || {}); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    }

    function emitError(code, err) {
      if (currentOpts && typeof currentOpts.onError === "function") {
        try { currentOpts.onError(code, err || null); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    }

    function unbindLifecycleListeners() {
      if (boundKeyHandler && typeof window !== "undefined") {
        window.removeEventListener("keydown", boundKeyHandler, true);
        boundKeyHandler = null;
      }
      if (boundVisHandler && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", boundVisHandler);
        boundVisHandler = null;
      }
      if (boundHideHandler && typeof window !== "undefined") {
        window.removeEventListener("pagehide", boundHideHandler);
        boundHideHandler = null;
      }
    }

    function releaseHardwareImmediate() {
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = 0; }
      unbindLifecycleListeners();

      if (speechRec) {
        try { speechRec.onresult = null; speechRec.onerror = null; speechRec.onend = null; speechRec.stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        speechRec = null;
      }
      if (processorNode) {
        try { if (processorNode.port) processorNode.port.onmessage = null; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        try { processorNode.onaudioprocess = null; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        try { processorNode.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        processorNode = null;
      }
      if (sourceNode) {
        try { sourceNode.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        sourceNode = null;
      }
      if (muteSinkGain) {
        try { muteSinkGain.disconnect(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        muteSinkGain = null;
      }
      if (mediaStream) {
        try {
          const tracks = mediaStream.getTracks();
          for (let i = 0; i < tracks.length; i++) {
            try { tracks[i].stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        mediaStream = null;
      }

      // Restore masterGain smoothly from ducked 0.05
      micDucked = false;
      applyMasterGain(0.14);
    }

    function pushPreRoll(chunk) {
      if (!preRollBuf) return;
      const cap = preRollBuf.length;
      for (let i = 0; i < chunk.length; i++) {
        preRollBuf[preRollWrite] = chunk[i];
        preRollWrite = (preRollWrite + 1) % cap;
        if (preRollFilled < cap) preRollFilled++;
      }
    }

    function dumpPreRoll() {
      if (!preRollBuf || preRollFilled <= 0) return null;
      const out = new Float32Array(preRollFilled);
      const cap = preRollBuf.length;
      const start = (preRollWrite - preRollFilled + cap) % cap;
      for (let i = 0; i < preRollFilled; i++) {
        out[i] = preRollBuf[(start + i) % cap];
      }
      return out;
    }

    function concatChunks(chunks, totalSamples) {
      const out = new Float32Array(totalSamples);
      let off = 0;
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        const copyLen = Math.min(c.length, totalSamples - off);
        if (copyLen <= 0) break;
        out.set(c.subarray(0, copyLen), off);
        off += copyLen;
      }
      return out;
    }

    function extractChunk(raw) {
      if (!raw) return null;
      if (raw instanceof Float32Array) return raw;
      if (raw instanceof ArrayBuffer) return new Float32Array(raw);
      if (raw.buffer instanceof ArrayBuffer && typeof raw.byteLength === "number") {
        return new Float32Array(raw.buffer, raw.byteOffset || 0, Math.floor(raw.byteLength / 4));
      }
      if (raw.samples instanceof Float32Array) return raw.samples;
      if (raw.chunk instanceof ArrayBuffer) return new Float32Array(raw.chunk);
      return null;
    }

    async function finalizeCapture(mySeq, discard, reason) {
      if (!active || mySeq !== sessionSeq) {
        return { ok: false, reason: reason || "not_active" };
      }
      active = false;
      const optsSnap = currentOpts || {};
      const acSnap = activeAc || ensureContext();
      const sr = (acSnap && acSnap.sampleRate) || 48000;
      const capturedText = String(recognizedText || "").trim();
      const useSpeech = speechDetected && speechSampleCount > 0;
      const rawChunks = useSpeech ? speechChunks : allChunks;
      const rawCount = useSpeech ? speechSampleCount : allSampleCount;

      // Immediately release ALL hardware MediaStreamTracks & restore masterGain before DSP/save
      releaseHardwareImmediate();

      speechChunks = [];
      allChunks = [];
      speechSampleCount = 0;
      allSampleCount = 0;
      preRollBuf = null;
      preRollFilled = 0;
      preRollWrite = 0;

      if (discard || rawCount < Math.floor(sr * 0.14)) {
        emitState("idle", { reason: discard ? (reason || "discarded") : "no_speech" });
        currentOpts = null;
        return { ok: false, reason: discard ? (reason || "discarded") : "no_speech" };
      }

      emitState("processing", { reason: reason || "completed" });
      const merged = concatChunks(rawChunks, rawCount);

      // Verify actual audible signal so pure room silence isn't saved on manual stop
      let peak = 0;
      for (let i = 0; i < merged.length; i++) {
        const a = Math.abs(merged[i]);
        if (a > peak) peak = a;
      }
      if (peak < Math.max(0.010, noiseFloor * 1.35) && !useSpeech) {
        emitState("idle", { reason: "too_quiet" });
        currentOpts = null;
        return { ok: false, reason: "too_quiet" };
      }

      const breed = normalizeParrotBreed(optsSnap.breed || "african_grey");
      const lang = detectLang(optsSnap.lang, capturedText);

      const saved = await parrotMemoryStore.saveVoiceClip({
        text: capturedText,
        float32: merged,
        sampleRate: sr,
        lang,
        breed,
      });

      if (!saved || !saved.ok || !saved.entry) {
        emitState("idle", { reason: (saved && saved.reason) || "save_failed" });
        currentOpts = null;
        return { ok: false, reason: (saved && saved.reason) || "save_failed" };
      }

      const audioBuffer = acSnap ? await parrotMemoryStore.getAudioBuffer(saved.entry.id, acSnap) : null;
      emitState("idle", { reason: "heard", entry: saved.entry });

      let callbackRes = null;
      if (typeof optsSnap.onHeard === "function") {
        try {
          callbackRes = optsSnap.onHeard({
            entry: saved.entry,
            audioBuffer,
            text: saved.entry.text,
            breed,
            lang,
          });
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }

      const cfg = parrotMemoryStore.getConfig();
      const shouldAutoRepeat =
        optsSnap.autoRepeat !== false &&
        cfg.auto_repeat_on_hear !== false &&
        !(callbackRes && callbackRes.handledSpeech === true) &&
        optsSnap.speakViaCallback !== true;

      if (shouldAutoRepeat && !isParrotSpeaking) {
        speakParrot(saved.entry.text, {
          breed,
          lang,
          memoryAudioBuffer: audioBuffer,
          memoryId: saved.entry.id,
        });
      }

      currentOpts = null;
      return { ok: true, entry: saved.entry, audioBuffer, text: saved.entry.text };
    }

    function handleAudioChunk(mySeq, chunk) {
      if (!active || mySeq !== sessionSeq || !chunk || !chunk.length) return;
      const now = performance.now();
      const elapsedMs = now - startPerfMs;
      const sr = (activeAc && activeAc.sampleRate) || 48000;

      // Compute chunk RMS
      let sumSq = 0;
      for (let i = 0; i < chunk.length; i++) {
        const s = chunk[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / chunk.length);
      const copy = new Float32Array(chunk.length);
      copy.set(chunk);

      // Keep rolling raw capture for manual stop fallback (capped at 5s)
      if (allSampleCount < sr * 5.2) {
        allChunks.push(copy);
        allSampleCount += copy.length;
      }

      // First 250ms: calibrate ambient noise floor while filling pre-roll ring buffer
      if (!calibrated) {
        calibRmsSum += rms;
        calibCount += 1;
        pushPreRoll(copy);
        if (elapsedMs >= MIC_CALIBRATION_MS) {
          calibrated = true;
          const avg = calibCount > 0 ? calibRmsSum / calibCount : 0.012;
          noiseFloor = Math.max(0.006, Math.min(0.055, avg));
          emitState("listening", { level: Math.min(1, rms * 8), noiseFloor, elapsedMs });
        }
        return;
      }

      const speechThresh = Math.max(0.018, noiseFloor * 2.55);
      const silenceThresh = Math.max(0.012, noiseFloor * 1.75);

      if (!speechDetected) {
        pushPreRoll(copy);
        if (rms >= speechThresh) {
          consecutiveHot += 1;
          if (consecutiveHot >= 2 || rms >= speechThresh * 1.38) {
            speechDetected = true;
            speechStartMs = now;
            lastVoiceMs = now;
            const pre = dumpPreRoll();
            if (pre && pre.length) {
              speechChunks.push(pre);
              speechSampleCount += pre.length;
            }
            emitState("speech", { level: Math.min(1, rms * 8), elapsedMs });
          }
        } else {
          consecutiveHot = 0;
          // Gentle adaptive floor drift during silence
          noiseFloor = noiseFloor * 0.96 + Math.min(0.055, rms) * 0.04;
        }
      } else {
        speechChunks.push(copy);
        speechSampleCount += copy.length;
        if (rms >= silenceThresh) {
          lastVoiceMs = now;
        }
        const speechDurMs = now - speechStartMs;
        const silenceDurMs = now - lastVoiceMs;
        if (speechSampleCount >= Math.floor(sr * MIC_MAX_SPEECH_SEC)) {
          finalizeCapture(mySeq, false, "max_speech_duration");
          return;
        }
        if (speechDurMs >= MIC_MIN_SPEECH_MS && silenceDurMs >= MIC_TRAILING_SILENCE_MS) {
          finalizeCapture(mySeq, false, "vad_silence");
          return;
        }
      }

      if (now - lastEmitLevelMs >= 80) {
        lastEmitLevelMs = now;
        emitState(speechDetected ? "speech" : "listening", {
          level: Math.max(0, Math.min(1, (rms - noiseFloor * 0.5) * 9.0)),
          speechDetected,
          elapsedMs,
        });
      }
    }

    function startOptionalSpeechRecognition(lang) {
      try {
        const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
        if (!SR) return null;
        const rec = new SR();
        const langMap = { ru: "ru-RU", en: "en-US", de: "de-DE", es: "es-ES", fr: "fr-FR", it: "it-IT", uk: "uk-UA", be: "be-BY", ja: "ja-JP", zh: "zh-CN" };
        const base = String(lang || "ru").split("-")[0].toLowerCase();
        rec.lang = langMap[base] || (base === "ru" ? "ru-RU" : "en-US");
        rec.continuous = false;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          try {
            let txt = "";
            for (let i = 0; i < ev.results.length; i++) {
              if (ev.results[i] && ev.results[i][0] && ev.results[i][0].transcript) {
                txt += ev.results[i][0].transcript + " ";
              }
            }
            if (txt.trim()) recognizedText = txt.trim();
          } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        };
        rec.onerror = () => {};
        rec.onend = () => {};
        rec.start();
        return rec;
      } catch {
        return null;
      }
    }

    async function setupCaptureNode(ac, stream, mySeq) {
      sourceNode = ac.createMediaStreamSource(stream);
      muteSinkGain = ac.createGain();
      muteSinkGain.gain.value = 0.0;

      // Preferred path: AudioWorkletNode("storm-parrot-mic") via /parrot_mic_worklet.js
      let usedWorklet = false;
      if (ac.audioWorklet && typeof AudioWorkletNode === "function") {
        try {
          if (!workletLoadedContexts || !workletLoadedContexts.has(ac)) {
            await ac.audioWorklet.addModule("/parrot_mic_worklet.js");
            if (workletLoadedContexts) workletLoadedContexts.add(ac);
          }
          if (!active || mySeq !== sessionSeq) return;
          const wn = new AudioWorkletNode(ac, "storm-parrot-mic", {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          wn.port.onmessage = (ev) => {
            const ch = extractChunk(ev && ev.data);
            if (ch) handleAudioChunk(mySeq, ch);
          };
          processorNode = wn;
          sourceNode.connect(wn);
          wn.connect(muteSinkGain);
          muteSinkGain.connect(ac.destination);
          usedWorklet = true;
        } catch {
          usedWorklet = false;
        }
      }

      // Automatic fallback: ScriptProcessorNode(2048, 1, 1)
      if (!usedWorklet && typeof ac.createScriptProcessor === "function") {
        const sp = ac.createScriptProcessor(2048, 1, 1);
        sp.onaudioprocess = (ev) => {
          try {
            const ch0 = ev.inputBuffer.getChannelData(0);
            handleAudioChunk(mySeq, ch0);
          } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        };
        processorNode = sp;
        sourceNode.connect(sp);
        sp.connect(muteSinkGain);
        muteSinkGain.connect(ac.destination);
      }
    }

    return {
      MAX_MIC_DURATION_MS,

      isListening() {
        return active;
      },

      getState() {
        return stateName;
      },

      async startListening(opts) {
        const o = opts || {};
        if (isSilentHeadless()) {
          return { ok: false, reason: "silent_headless" };
        }
        if (active) {
          return { ok: false, reason: "already_listening" };
        }
        if (typeof navigator === "undefined" || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
          if (typeof o.onError === "function") {
            try { o.onError("mic_unavailable", null); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          }
          return { ok: false, reason: "mic_unavailable" };
        }

        const mySeq = ++sessionSeq;
        active = true;
        currentOpts = o;
        recognizedText = "";
        speechChunks = [];
        allChunks = [];
        speechSampleCount = 0;
        allSampleCount = 0;
        calibRmsSum = 0;
        calibCount = 0;
        noiseFloor = 0.014;
        calibrated = false;
        speechDetected = false;
        consecutiveHot = 0;
        lastEmitLevelMs = 0;

        stopParrotSpeech();
        emitState("arming", {});

        // Step 1: Arm native Windows WebView2 localhost microphone permission strictly for this user gesture
        try {
          await sendAppIpc("arm_mic_permission", { duration_ms: MAX_MIC_DURATION_MS + 2000 });
          await new Promise((r) => setTimeout(r, 30));
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }

        if (!active || mySeq !== sessionSeq) {
          return { ok: false, reason: "cancelled" };
        }

        // Step 2: Ensure running AudioContext & duck masterGain to 0.05 to avoid acoustic feedback loops
        const ac = ensureContext();
        if (!ac) {
          active = false;
          emitError("audio_context_unavailable", null);
          emitState("idle", { reason: "audio_context_unavailable" });
          currentOpts = null;
          return { ok: false, reason: "audio_context_unavailable" };
        }
        activeAc = ac;
        if (ac.state === "suspended") {
          try { await ac.resume(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }
        micDucked = true;
        applyMasterGain(0.03);

        // Step 3: Request microphone stream
        let stream = null;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
            video: false,
          });
        } catch (err) {
          active = false;
          releaseHardwareImmediate();
          const code = (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError"))
            ? "mic_denied"
            : "mic_error";
          emitError(code, err);
          emitState("idle", { reason: code });
          currentOpts = null;
          return { ok: false, reason: code };
        }

        if (!active || mySeq !== sessionSeq) {
          try { stream.getTracks().forEach((tr) => tr.stop()); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          releaseHardwareImmediate();
          return { ok: false, reason: "cancelled" };
        }

        mediaStream = stream;
        startPerfMs = performance.now();
        preRollBuf = new Float32Array(Math.max(1024, Math.ceil(ac.sampleRate * MIC_PREROLL_SEC)));
        preRollWrite = 0;
        preRollFilled = 0;

        // Bind automatic safety cleanup listeners: Esc, visibilitychange(hidden), pagehide
        if (typeof window !== "undefined") {
          boundKeyHandler = (ev) => {
            if (ev && ev.key === "Escape" && active && mySeq === sessionSeq) {
              finalizeCapture(mySeq, true, "escape");
            }
          };
          window.addEventListener("keydown", boundKeyHandler, true);
          boundHideHandler = () => {
            if (active && mySeq === sessionSeq) {
              finalizeCapture(mySeq, true, "pagehide");
            }
          };
          window.addEventListener("pagehide", boundHideHandler);
        }
        if (typeof document !== "undefined") {
          boundVisHandler = () => {
            if (document.hidden && active && mySeq === sessionSeq) {
              finalizeCapture(mySeq, true, "visibility_hidden");
            }
          };
          document.addEventListener("visibilitychange", boundVisHandler);
        }

        // Step 4: Attach AudioWorkletNode("storm-parrot-mic") with ScriptProcessorNode fallback
        try {
          await setupCaptureNode(ac, stream, mySeq);
        } catch (err) {
          active = false;
          releaseHardwareImmediate();
          emitError("mic_capture_failed", err);
          emitState("idle", { reason: "mic_capture_failed" });
          currentOpts = null;
          return { ok: false, reason: "mic_capture_failed" };
        }

        if (!active || mySeq !== sessionSeq) {
          releaseHardwareImmediate();
          return { ok: false, reason: "cancelled" };
        }

        // Step 5: Optional parallel SpeechRecognition for text transcript (safe no-op if offline/unavailable)
        const lang = detectLang(o.lang, "");
        speechRec = startOptionalSpeechRecognition(lang);

        emitState("calibrating", { maxDurationMs: MAX_MIC_DURATION_MS });

        // Step 6: Hard 7s safety timeout
        hardTimer = setTimeout(() => {
          hardTimer = 0;
          if (active && mySeq === sessionSeq) {
            finalizeCapture(mySeq, false, "timeout");
          }
        }, MAX_MIC_DURATION_MS);

        return { ok: true, state: stateName };
      },

      async stopListening(opts) {
        const o = opts || {};
        if (!active) return { ok: false, reason: "not_listening" };
        return await finalizeCapture(sessionSeq, Boolean(o.discard), o.reason || "manual_stop");
      },
    };
  }

  const parrotMicListener = createParrotMicListener();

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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
      stopCatPurr();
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
    stopCatPurr();
    try {
      if (parrotMicListener.isListening()) {
        parrotMicListener.stopListening({ discard: true, reason: "stop_ambient" });
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    if (ambientNodes && ctx) {
      try {
        ambientNodes.fireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.rumbleGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        ambientNodes.windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
    if (ctx && ctx.state === "running") {
      setTimeout(() => {
        if (!activeMode && ctx && ctx.state === "running") {
          try { ctx.suspend(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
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
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
  }

  function setDucking(activeFlag) {
    ducked = Boolean(activeFlag);
    applyMasterGain(0.18);
  }

  function setVolume(vol) {
    currentOpts.volume = clamp01(vol);
    applyMasterGain(0.08);
  }

  // Chain onto window.__stormOnAppPause so mic & speech clean up immediately on app suspend/minimize
  (function registerAudioLifecycle() {
    if (typeof window === "undefined") return;
    const prevPause = window.__stormOnAppPause;
    window.__stormOnAppPause = function () {
      try { if (typeof prevPause === "function") prevPause(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      try {
        if (parrotMicListener.isListening()) {
          parrotMicListener.stopListening({ discard: true, reason: "app_pause" });
        }
        stopParrotSpeech();
        stopCatPurr();
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    };
  })();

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
    // Real recorded 36-breed SampleVoiceBank & animal voices
    SampleVoiceBank,
    preloadBreed,
    CAT_VOICES,
    DOG_VOICES,
    PARROT_VOICES,
    playCatMeow,
    playCatPurr,
    stopCatPurr,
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
    // Authentic raspy Talking Parrots & ParrotSyrinxDSP
    ParrotSyrinxDSP,
    speakParrot,
    stopParrotSpeech,
    getSpeechAmplitude,
    getSignatureParrotPhrases,
    getParrotPhrase,
    matchSignatureParrotClip,
    canParrotTalk,
    CAN_TALK_BREEDS,
    SIGNATURE_PARROT_CLIPS,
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
  window.STORM_PARROT_MEMORY = parrotMemoryStore;
  window.STORM_PARROT_MIC = parrotMicListener;
})();
