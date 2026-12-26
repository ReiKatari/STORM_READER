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
  let hailTimer = 0;
  let rockTimer = 0;
  let tickTimer = 0;
  let tickPhase = 0;
  let activeMode = false;

  function ensureContext() {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = enabled ? clamp01(currentOpts.volume) : 0;
        masterGain.connect(ctx.destination);
      } catch {
        return null;
      }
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
    if (!ac || !noiseBuf) return;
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
    if (!ac || !noiseBuf) return;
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
    if (!ac || !noiseBuf) return;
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
    if (!ac || !noiseBuf) return;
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
    if (!ac || !noiseBuf || !whiteBuf) return;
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

  function playPetSound(species, kind) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac || ac.state !== "running") return;
    const t = ac.currentTime;
    try {
      if (kind === "paw") {
        const nowMs = Date.now();
        if (nowMs - lastPawAt < 260) return;
        lastPawAt = nowMs;
        if (!noiseBuf) return;
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 420;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        src.connect(lp);
        lp.connect(g);
        g.connect(masterGain);
        src.start(t, Math.random() * 1.2, 0.09);
        return;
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
      }
    } catch {}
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
  }

  function syncFxTimers() {
    clearFxTimers();
    if (!enabled || !activeMode) return;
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
      fireSrc.buffer = crackleBuf;
      fireSrc.loop = true;
      const fireBp = ac.createBiquadFilter();
      fireBp.type = "bandpass";
      fireBp.frequency.value = 1850;
      fireBp.Q.value = 0.75;
      const fireGain = ac.createGain();
      fireGain.gain.value = 0;
      fireSrc.connect(fireBp);
      fireBp.connect(fireGain);
      fireGain.connect(masterGain);
      fireSrc.start();

      const rumbleSrc = ac.createBufferSource();
      rumbleSrc.buffer = noiseBuf;
      rumbleSrc.loop = true;
      const rumbleLp = ac.createBiquadFilter();
      rumbleLp.type = "lowpass";
      rumbleLp.frequency.value = 165;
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
      const rainGain = ac.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainLp);
      rainLp.connect(rainGain);
      rainGain.connect(masterGain);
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
    if (masterGain && ctx) {
      const targetMaster = enabled ? clamp01(currentOpts.volume) : 0;
      masterGain.gain.setTargetAtTime(targetMaster, ctx.currentTime, 0.12);
    }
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
    nodes.fireGain.gain.setTargetAtTime(fireOn ? 0.25 : 0, ctx.currentTime, 0.2);
    nodes.rumbleGain.gain.setTargetAtTime(fireOn ? 0.12 : 0, ctx.currentTime, 0.25);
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
    playRockingCreak,
    playWatchTick,
    playThunder,
    setAmbient,
    unlock,
    stopAmbient,
  };
})();
