/* STORM READER - Offline Procedural Web Audio Composer for PC Sanctuary Mode (zero external audio files) */
(function () {
  "use strict";

  let ctx = null;
  let noiseBuf = null;
  let whiteBuf = null;
  let crackleBuf = null;
  let ambientNodes = null;
  let masterGain = null;
  let purrOsc = null;
  let purrLfo = null;
  let purrGain = null;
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
  let tickPhase = 0;
  let activeMode = false;
  let ducked = false;
  let limiterNode = null;
  let visibilityBound = false;

  function effectiveMasterVolume() {
    if (!enabled) return 0;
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

  function ensureContext() {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = effectiveMasterVolume();
        limiterNode = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
        if (limiterNode) {
          limiterNode.threshold.value = -4.0;
          limiterNode.knee.value = 8.0;
          limiterNode.ratio.value = 10.0;
          limiterNode.attack.value = 0.004;
          limiterNode.release.value = 0.16;
          masterGain.connect(limiterNode);
          limiterNode.connect(ctx.destination);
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
        } else if (activeMode && enabled) {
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

  function clamp01(v) {
    return Math.max(0, Math.min(1, typeof v === "number" && !Number.isNaN(v) ? v : 0.55));
  }

  function playBookHover() {
    if (!enabled) return;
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
    if (!enabled) return;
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
    if (!enabled) return;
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
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      // Soft heavy cover board thump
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

      // Gentle fan of pages opening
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
    if (!enabled) return;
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
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || !whiteBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const aged = condition === "aged";
      const fwd = direction >= 0;

      // Layer 1: delicate finger lift crisp rustle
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

      // Layer 2: full fibrous page sweep arc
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

      // Layer 3: soft page settle pat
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
    if (!enabled) return;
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

  function ensurePurrNodes() {
    const ac = ensureContext();
    if (!ac) return null;
    if (purrOsc && purrGain) return { purrOsc, purrGain, purrLfo };
    try {
      purrOsc = ac.createOscillator();
      purrOsc.type = "sawtooth";
      purrOsc.frequency.value = 26.5;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 148;
      const modGain = ac.createGain();
      modGain.gain.value = 0.55;
      purrLfo = ac.createOscillator();
      purrLfo.type = "sine";
      purrLfo.frequency.value = 0.52;
      const lfoDepth = ac.createGain();
      lfoDepth.gain.value = 0.35;
      purrLfo.connect(lfoDepth);
      lfoDepth.connect(modGain.gain);
      purrGain = ac.createGain();
      purrGain.gain.value = 0;
      purrOsc.connect(lp);
      lp.connect(modGain);
      modGain.connect(purrGain);
      purrGain.connect(masterGain);
      purrOsc.start();
      purrLfo.start();
      return { purrOsc, purrGain, purrLfo };
    } catch {
      return null;
    }
  }

  function withRunningContext(fn) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === "running") {
      fn(ac);
    } else if (ac.state === "suspended") {
      ac.resume().then(() => {
        if (enabled && ctx && ctx.state === "running") {
          fn(ctx);
        }
      }).catch(() => {});
    }
  }

  function playPetSfx(kind, species) {
    if (!enabled) return;
    const nowMs = Date.now();
    if (kind === "paw") {
      if (nowMs - lastPawAt < 105) return;
      lastPawAt = nowMs;
      withRunningContext((ac) => {
        try {
          const t = ac.currentTime;
          pawSide = 1 - pawSide;
          const isDog = species === "dog";
          const pitchJitter = 0.90 + Math.random() * 0.22 + (pawSide ? 0.05 : -0.04);
          const peak = (isDog ? 0.155 : 0.135) * (0.92 + Math.random() * 0.16);

          // Layer 1: warm padded stone/wood floor thud
          const osc = ac.createOscillator();
          osc.type = "triangle";
          const f0 = (isDog ? 168 : 196) * pitchJitter;
          osc.frequency.setValueAtTime(f0, t);
          osc.frequency.exponentialRampToValueAtTime(f0 * 0.42, t + 0.048);
          const og = ac.createGain();
          og.gain.setValueAtTime(0.0001, t);
          og.gain.linearRampToValueAtTime(peak, t + 0.005);
          og.gain.exponentialRampToValueAtTime(0.0001, t + 0.056);
          osc.connect(og);
          og.connect(masterGain);
          osc.start(t);
          osc.stop(t + 0.064);

          // Layer 2: crisp subtle paw/claw surface tap
          if (noiseBuf) {
            const src = ac.createBufferSource();
            src.buffer = noiseBuf;
            const bp = ac.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime((isDog ? 920 : 1140) * pitchJitter, t);
            bp.Q.value = 1.75;
            const ng = ac.createGain();
            ng.gain.setValueAtTime(0.0001, t);
            ng.gain.linearRampToValueAtTime(peak * 0.72, t + 0.004);
            ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.044);
            src.connect(bp);
            bp.connect(ng);
            ng.connect(masterGain);
            src.start(t, Math.random() * 1.4, 0.052);
          }
        } catch {}
      });
      return;
    }

    if (kind === "flutter") {
      if (nowMs - lastFlutterAt < 105) return;
      lastFlutterAt = nowMs;
      withRunningContext((ac) => {
        try {
          if (!noiseBuf) return;
          const t = ac.currentTime;
          const jitter = 0.90 + Math.random() * 0.20;
          const peak = 0.18 * (0.90 + Math.random() * 0.14);

          // Layer 1: deep low-mid aerodynamic wingbeat air whoosh
          const src1 = ac.createBufferSource();
          src1.buffer = noiseBuf;
          const bp1 = ac.createBiquadFilter();
          bp1.type = "bandpass";
          bp1.frequency.setValueAtTime(240 * jitter, t);
          bp1.frequency.exponentialRampToValueAtTime(560 * jitter, t + 0.042);
          bp1.frequency.exponentialRampToValueAtTime(210 * jitter, t + 0.125);
          bp1.Q.setValueAtTime(1.15, t);
          const g1 = ac.createGain();
          g1.gain.setValueAtTime(0.0001, t);
          g1.gain.linearRampToValueAtTime(peak, t + 0.024);
          g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.132);
          src1.connect(bp1);
          bp1.connect(g1);
          g1.connect(masterGain);
          src1.start(t, Math.random() * 1.1, 0.145);

          // Layer 2: crisp feather rustle & wingtip sweep
          const src2 = ac.createBufferSource();
          src2.buffer = whiteBuf || noiseBuf;
          const bp2 = ac.createBiquadFilter();
          bp2.type = "bandpass";
          bp2.frequency.setValueAtTime(1450 * jitter, t + 0.006);
          bp2.frequency.exponentialRampToValueAtTime(2350 * jitter, t + 0.036);
          bp2.frequency.exponentialRampToValueAtTime(1080 * jitter, t + 0.092);
          bp2.Q.setValueAtTime(1.55, t + 0.006);
          const g2 = ac.createGain();
          g2.gain.setValueAtTime(0.0001, t + 0.006);
          g2.gain.linearRampToValueAtTime(peak * 0.68, t + 0.024);
          g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.098);
          src2.connect(bp2);
          bp2.connect(g2);
          g2.connect(masterGain);
          src2.start(t + 0.006, Math.random() * 0.9, 0.105);
        } catch {}
      });
    }
  }

  function playPetVoice(species, kind) {
    if (!enabled) return;
    withRunningContext((ac) => {
      const t = ac.currentTime;
      try {
        if (kind === "farewell") {
          if (species === "cat") {
            // Warm descending farewell purr-meow
            const osc = ac.createOscillator();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(610, t);
            osc.frequency.exponentialRampToValueAtTime(550, t + 0.12);
            osc.frequency.exponentialRampToValueAtTime(345, t + 0.46);
            const bp = ac.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(1180, t);
            bp.frequency.exponentialRampToValueAtTime(690, t + 0.44);
            bp.Q.value = 2.5;
            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.145, t + 0.06);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.50);
            osc.connect(bp);
            bp.connect(g);
            g.connect(masterGain);
            osc.start(t);
            osc.stop(t + 0.52);

            const p = ensurePurrNodes();
            if (p) {
              p.purrGain.gain.cancelScheduledValues(t);
              p.purrGain.gain.setTargetAtTime(0.16, t, 0.08);
              p.purrGain.gain.setTargetAtTime(0.0, t + 0.55, 0.22);
            }
            return;
          }
          if (species === "dog") {
            // Warm friendly soft farewell double-yip
            [0, 0.175].forEach((off, idx) => {
              const s0 = t + off;
              const baseF = idx === 0 ? 430 : 375;
              const osc = ac.createOscillator();
              osc.type = "sawtooth";
              osc.frequency.setValueAtTime(baseF, s0);
              osc.frequency.exponentialRampToValueAtTime(baseF * 1.38, s0 + 0.036);
              osc.frequency.exponentialRampToValueAtTime(baseF * 0.64, s0 + 0.125);
              const bp = ac.createBiquadFilter();
              bp.type = "bandpass";
              bp.frequency.setValueAtTime(810, s0);
              bp.Q.value = 2.1;
              const g = ac.createGain();
              g.gain.setValueAtTime(0.0001, s0);
              g.gain.linearRampToValueAtTime(idx === 0 ? 0.15 : 0.13, s0 + 0.018);
              g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.145);
              osc.connect(bp);
              bp.connect(g);
              g.connect(masterGain);
              osc.start(s0);
              osc.stop(s0 + 0.155);
            });
            return;
          }
          if (species === "parrot") {
            // Melodic farewell double-chirp + gentle trailing squawk
            const notes = [
              { off: 0.0, type: "triangle", f0: 1920, f1: 2640, f2: 2160, dur: 0.125, peak: 0.11 },
              { off: 0.135, type: "sine", f0: 2240, f1: 2820, f2: 2340, dur: 0.125, peak: 0.10 },
              { off: 0.275, type: "triangle", f0: 2080, f1: 1720, f2: 1460, dur: 0.145, peak: 0.095 },
            ];
            notes.forEach((n) => {
              const s0 = t + n.off;
              const osc = ac.createOscillator();
              osc.type = n.type;
              osc.frequency.setValueAtTime(n.f0, s0);
              osc.frequency.exponentialRampToValueAtTime(n.f1, s0 + n.dur * 0.42);
              osc.frequency.exponentialRampToValueAtTime(n.f2, s0 + n.dur);
              const mod = ac.createOscillator();
              mod.type = "sine";
              mod.frequency.setValueAtTime(32, s0);
              const modG = ac.createGain();
              modG.gain.setValueAtTime(70, s0);
              mod.connect(modG);
              modG.connect(osc.frequency);
              const g = ac.createGain();
              g.gain.setValueAtTime(0.0001, s0);
              g.gain.linearRampToValueAtTime(n.peak, s0 + 0.016);
              g.gain.exponentialRampToValueAtTime(0.0001, s0 + n.dur);
              osc.connect(g);
              g.connect(masterGain);
              osc.start(s0);
              mod.start(s0);
              osc.stop(s0 + n.dur + 0.015);
              mod.stop(s0 + n.dur + 0.015);
            });
            return;
          }
        }

        if (species === "cat" && kind === "purr") {
          const p = ensurePurrNodes();
          if (p) {
            p.purrGain.gain.cancelScheduledValues(t);
            p.purrGain.gain.setTargetAtTime(0.24, t, 0.14);
            p.purrGain.gain.setTargetAtTime(0.0, t + 1.35, 0.35);
          }
          return;
        }

        if (species === "cat" && kind === "groom" && noiseBuf) {
          const s0 = t;
          const src = ac.createBufferSource();
          src.buffer = noiseBuf;
          const bp = ac.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1850, s0);
          bp.frequency.exponentialRampToValueAtTime(2550, s0 + 0.08);
          bp.frequency.exponentialRampToValueAtTime(1650, s0 + 0.17);
          bp.Q.value = 1.9;
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, s0);
          g.gain.linearRampToValueAtTime(0.026, s0 + 0.035);
          g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.19);
          src.connect(bp);
          bp.connect(g);
          g.connect(masterGain);
          src.start(s0, Math.random() * 1.1, 0.21);
          const p = ensurePurrNodes();
          if (p) {
            p.purrGain.gain.cancelScheduledValues(t);
            p.purrGain.gain.setTargetAtTime(0.075, t, 0.18);
            p.purrGain.gain.setTargetAtTime(0.0, t + 0.85, 0.35);
          }
          return;
        }

        if (species === "cat" && kind === "meow") {
          const osc = ac.createOscillator();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(490, t);
          osc.frequency.exponentialRampToValueAtTime(790, t + 0.14);
          osc.frequency.exponentialRampToValueAtTime(460, t + 0.42);
          const bp = ac.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1050, t);
          bp.frequency.exponentialRampToValueAtTime(1550, t + 0.16);
          bp.frequency.exponentialRampToValueAtTime(860, t + 0.42);
          bp.Q.value = 3.2;
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.11, t + 0.08);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
          osc.connect(bp);
          bp.connect(g);
          g.connect(masterGain);
          osc.start(t);
          osc.stop(t + 0.48);
          return;
        }

        if (species === "dog" && (kind === "yip" || kind === "bark")) {
          [0, 0.19].forEach((off, idx) => {
            const osc = ac.createOscillator();
            osc.type = "sawtooth";
            const s0 = t + off;
            const baseF = idx === 0 ? 390 : 420;
            osc.frequency.setValueAtTime(baseF, s0);
            osc.frequency.exponentialRampToValueAtTime(baseF * 1.48, s0 + 0.04);
            osc.frequency.exponentialRampToValueAtTime(baseF * 0.68, s0 + 0.12);
            const bp = ac.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(760, s0);
            bp.Q.value = 2.4;
            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, s0);
            g.gain.linearRampToValueAtTime(0.13, s0 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.14);
            osc.connect(bp);
            bp.connect(g);
            g.connect(masterGain);
            osc.start(s0);
            osc.stop(s0 + 0.15);
          });
          return;
        }

        if (species === "dog" && kind === "pant" && noiseBuf) {
          for (let k = 0; k < 2; k++) {
            const s0 = t + k * 0.16;
            const src = ac.createBufferSource();
            src.buffer = noiseBuf;
            const bp = ac.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.value = 1150;
            bp.Q.value = 1.4;
            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, s0);
            g.gain.linearRampToValueAtTime(0.055, s0 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.12);
            src.connect(bp);
            bp.connect(g);
            g.connect(masterGain);
            src.start(s0, Math.random() * 0.8, 0.14);
          }
          return;
        }

        if (species === "parrot" && kind === "chirp") {
          // Playful melodic two-note FM warble (sine/triangle 1850->2650->2200 Hz, gain <= 0.09)
          const notes = [
            { off: 0.0, type: "triangle", f0: 1850, f1: 2650, f2: 2200, dur: 0.125, peak: 0.082 },
            { off: 0.145, type: "sine", f0: 2050, f1: 2680, f2: 2320, dur: 0.135, peak: 0.072 },
          ];
          notes.forEach((n) => {
            const s0 = t + n.off;
            const osc = ac.createOscillator();
            osc.type = n.type;
            osc.frequency.setValueAtTime(n.f0, s0);
            osc.frequency.exponentialRampToValueAtTime(n.f1, s0 + n.dur * 0.42);
            osc.frequency.exponentialRampToValueAtTime(n.f2, s0 + n.dur);

            const mod = ac.createOscillator();
            mod.type = "sine";
            mod.frequency.setValueAtTime(34, s0);
            const modG = ac.createGain();
            modG.gain.setValueAtTime(75, s0);
            mod.connect(modG);
            modG.connect(osc.frequency);

            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, s0);
            g.gain.linearRampToValueAtTime(n.peak, s0 + 0.018);
            g.gain.exponentialRampToValueAtTime(0.0001, s0 + n.dur);

            osc.connect(g);
            g.connect(masterGain);
            osc.start(s0);
            mod.start(s0);
            osc.stop(s0 + n.dur + 0.015);
            mod.stop(s0 + n.dur + 0.015);
          });
          return;
        }

        if (species === "parrot" && kind === "whistle") {
          // Cheerful cockatiel whistle glide (sine 1420->2180->1780->2340 Hz, gain <= 0.08)
          const osc = ac.createOscillator();
          osc.type = "sine";
          osc.frequency.setValueAtTime(1420, t);
          osc.frequency.exponentialRampToValueAtTime(2180, t + 0.12);
          osc.frequency.exponentialRampToValueAtTime(1780, t + 0.25);
          osc.frequency.exponentialRampToValueAtTime(2340, t + 0.40);

          const vib = ac.createOscillator();
          vib.type = "sine";
          vib.frequency.setValueAtTime(5.8, t);
          const vibG = ac.createGain();
          vibG.gain.setValueAtTime(16, t);
          vib.connect(vibG);
          vibG.connect(osc.frequency);

          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.075, t + 0.035);
          g.gain.setValueAtTime(0.068, t + 0.36);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.50);

          osc.connect(g);
          g.connect(masterGain);
          osc.start(t);
          vib.start(t);
          osc.stop(t + 0.52);
          vib.stop(t + 0.52);
        }
      } catch {}
    });
  }

  function playPetSound(species, kind) {
    if (!enabled) return;
    if (kind === "paw" || kind === "flutter") {
      playPetSfx(kind, species);
      return;
    }
    playPetVoice(species, kind);
  }

  function playHailTap() {
    if (!enabled || !activeMode) return;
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
    if (!enabled || !activeMode) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      osc.type = "sawtooth";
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
    if (!enabled || !activeMode) return;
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
    if (!enabled) return;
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
    if (!enabled || !activeMode || currentOpts.fire === false) return;
    const ac = ensureContext();
    if (!ac || !noiseBuf || ac.state !== "running") return;
    try {
      const t = ac.currentTime;
      const r = Math.random();
      if (r < 0.55) {
        // Archetype 1 (55%): dry twig tick (ultra-crisp 4-9ms highpass burst)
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
        // Archetype 2 (32%): snappy pine resin pop (double-impulse woody snap)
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
        // Archetype 3 (13%): deep oak log crack / settle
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
    if (!enabled || !activeMode || currentOpts.fire === false) return;
    const delay = 55 + Math.round(Math.random() * 325);
    fireCrackleTimer = setTimeout(() => {
      fireCrackleTimer = 0;
      if (!enabled || !activeMode || currentOpts.fire === false) return;
      playFireCrackleEvent();
      // Occasional rapid cluster burst (tracked for clean stopAmbient cancellation)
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
    if (!enabled) return;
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
    if (!enabled || !activeMode) return;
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
      // Layer 1: delicate continuous glowing ember sizzle/hiss (2600-5400 Hz)
      const fireSrc = ac.createBufferSource();
      fireSrc.buffer = whiteBuf || noiseBuf;
      fireSrc.loop = true;
      const fireBp = ac.createBiquadFilter();
      fireBp.type = "bandpass";
      fireBp.frequency.value = 3900;
      fireBp.Q.value = 0.85;
      const firePan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (firePan) firePan.pan.value = 0.42; // Fireplace sits on right side of room
      const fireGain = ac.createGain();
      fireGain.gain.value = 0;
      fireSrc.connect(fireBp);
      fireBp.connect(fireGain);
      if (firePan) { fireGain.connect(firePan); firePan.connect(masterGain); }
      else fireGain.connect(masterGain);
      fireSrc.start();

      // Layer 2: warm chimney draft roar (dual-LFO modulated 95-210 Hz)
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
      if (windowPan) windowPan.pan.value = -0.42; // Window sits on left side of room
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
    if (!enabled) {
      clearFxTimers();
      if (purrGain && ctx) purrGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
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
    ensureContext();
    setAmbient(Object.assign({}, opts || {}, { forceStart: true }));
  }

  function stopAmbient() {
    activeMode = false;
    clearFxTimers();
    if (purrGain && ctx) {
      try { purrGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08); } catch {}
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

  let lastSlideAt = 0;

  function playPropSlide(mat) {
    if (!enabled) return;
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
    if (!enabled) return;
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
    if (!enabled) return;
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
    if (!enabled) return;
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

  window.STORM_SANCTUARY_AUDIO = {
    playBookHover,
    playBookPick,
    playBookPlace,
    playBookOpen,
    playBookClose,
    playPageTurn,
    playDrawScratch,
    playPetSound,
    playPetVoice,
    playPetSfx,
    playPropSlide,
    playPropPlace,
    playPropBump,
    playSeatSettle,
    playFlameWhoosh,
    playRockingCreak,
    playWatchTick,
    playThunder,
    setAmbient,
    setVolume,
    setDucking,
    unlock,
    stopAmbient,
  };
})();
