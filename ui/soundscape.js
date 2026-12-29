/* STORM READER - Offline Procedural Web Audio Soundscape Studio (zero network, zero audio assets) */
(function () {
  "use strict";

  const STORAGE_KEY = "storm_reader_soundscape_v1";
  const PRESETS = {
    cozy: { rain: 0.42, fireplace: 0.65, ocean: 0.0, wind: 0.14, cosmos: 0.0 },
    storm: { rain: 0.80, fireplace: 0.22, ocean: 0.35, wind: 0.58, cosmos: 0.0 },
    focus: { rain: 0.30, fireplace: 0.0, ocean: 0.25, wind: 0.0, cosmos: 0.48 },
    night: { rain: 0.15, fireplace: 0.25, ocean: 0.52, wind: 0.12, cosmos: 0.34 },
  };

  const DEFAULT_STATE = {
    master: 0.62,
    duckTts: true,
    layers: { rain: 0.42, fireplace: 0.65, ocean: 0.0, wind: 0.14, cosmos: 0.0 },
    preset: "cozy",
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          master: typeof parsed.master === "number" ? Math.max(0, Math.min(1, parsed.master)) : DEFAULT_STATE.master,
          duckTts: parsed.duckTts !== false,
          preset: parsed.preset || "",
          layers: {
            rain: Number(parsed.layers && parsed.layers.rain) || 0,
            fireplace: Number(parsed.layers && parsed.layers.fireplace) || 0,
            ocean: Number(parsed.layers && parsed.layers.ocean) || 0,
            wind: Number(parsed.layers && parsed.layers.wind) || 0,
            cosmos: Number(parsed.layers && parsed.layers.cosmos) || 0,
          },
        };
      }
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function makeNoiseBuffer(ctx, mode, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (mode === "pink") {
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = (b0 + b1 + b2 + w * 0.18) * 0.7;
        } else if (mode === "brown") {
          last = (last + 0.025 * w) / 1.025;
          data[i] = Math.max(-1, Math.min(1, last * 2.8));
        } else if (mode === "crackle") {
          data[i] = Math.random() > 0.9986 ? (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6) : 0;
        } else {
          data[i] = w * 0.45;
        }
      }
    }
    return buf;
  }

  const ENGINE = {
    state: loadState(),
    playing: false,
    ducked: false,
    ctx: null,
    masterGain: null,
    layerGains: {},
    nodes: [],
    listeners: new Set(),

    save() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    onChange(fn) {
      if (typeof fn === "function") this.listeners.add(fn);
    },

    notify() {
      this.listeners.forEach((fn) => {
        try { fn(this.playing, this.state); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      });
    },

    targetMasterGain() {
      const m = this.state.master;
      const mult = this.ducked && this.state.duckTts ? 0.32 : 1.0;
      return this.playing ? m * mult * 0.85 : 0.0;
    },

    ensureGraph() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const makeLayerGain = (name, scale) => {
        const g = ctx.createGain();
        g.gain.value = (this.state.layers[name] || 0) * scale;
        g.connect(master);
        this.layerGains[name] = { node: g, scale };
        return g;
      };

      const startLoop = (buf, dest) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(dest);
        src.start();
        this.nodes.push(src);
        return src;
      };

      // 1. Rain: layered pink noise + gentle droplet shimmer
      const rainOut = makeLayerGain("rain", 0.52);
      const rainHp = ctx.createBiquadFilter();
      rainHp.type = "highpass";
      rainHp.frequency.value = 520;
      const rainLp = ctx.createBiquadFilter();
      rainLp.type = "lowpass";
      rainLp.frequency.value = 4200;
      rainHp.connect(rainLp);
      rainLp.connect(rainOut);
      startLoop(makeNoiseBuffer(ctx, "pink", 4), rainHp);

      // 2. Fireplace: warm brown rumble + sparse crackle bursts
      const fireOut = makeLayerGain("fireplace", 0.65);
      const fireLp = ctx.createBiquadFilter();
      fireLp.type = "lowpass";
      fireLp.frequency.value = 210;
      fireLp.connect(fireOut);
      startLoop(makeNoiseBuffer(ctx, "brown", 4), fireLp);
      const crackBp = ctx.createBiquadFilter();
      crackBp.type = "bandpass";
      crackBp.frequency.value = 2400;
      crackBp.Q.value = 1.4;
      const crackG = ctx.createGain();
      crackG.gain.value = 0.42;
      crackBp.connect(crackG);
      crackG.connect(fireOut);
      startLoop(makeNoiseBuffer(ctx, "crackle", 5), crackBp);

      // 3. Ocean: slow LFO surf wave over pink/brown noise
      const oceanOut = makeLayerGain("ocean", 0.55);
      const oceanLp = ctx.createBiquadFilter();
      oceanLp.type = "lowpass";
      oceanLp.frequency.value = 680;
      const surfMod = ctx.createGain();
      surfMod.gain.value = 0.55;
      oceanLp.connect(surfMod);
      surfMod.connect(oceanOut);
      const surfLfo = ctx.createOscillator();
      surfLfo.frequency.value = 0.11;
      const surfAmp = ctx.createGain();
      surfAmp.gain.value = 0.38;
      surfLfo.connect(surfAmp);
      surfAmp.connect(surfMod.gain);
      surfLfo.start();
      this.nodes.push(surfLfo);
      startLoop(makeNoiseBuffer(ctx, "pink", 5), oceanLp);

      // 4. Wind: gentle resonant forest breeze
      const windOut = makeLayerGain("wind", 0.44);
      const windBp = ctx.createBiquadFilter();
      windBp.type = "bandpass";
      windBp.frequency.value = 460;
      windBp.Q.value = 2.6;
      const windLfo = ctx.createOscillator();
      windLfo.frequency.value = 0.08;
      const windAmp = ctx.createGain();
      windAmp.gain.value = 240;
      windLfo.connect(windAmp);
      windAmp.connect(windBp.frequency);
      windLfo.start();
      this.nodes.push(windLfo);
      windBp.connect(windOut);
      startLoop(makeNoiseBuffer(ctx, "pink", 4), windBp);

      // 5. Cosmos: warm low harmonic ambient pad
      const cosOut = makeLayerGain("cosmos", 0.16);
      const cosLp = ctx.createBiquadFilter();
      cosLp.type = "lowpass";
      cosLp.frequency.value = 540;
      cosLp.connect(cosOut);
      [110, 164.81, 220.4].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i === 1 ? "triangle" : "sine";
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = i === 0 ? 0.52 : 0.28;
        osc.connect(g);
        g.connect(cosLp);
        osc.start();
        this.nodes.push(osc);
      });
      const cosLfo = ctx.createOscillator();
      cosLfo.frequency.value = 0.06;
      const cosAmp = ctx.createGain();
      cosAmp.gain.value = 180;
      cosLfo.connect(cosAmp);
      cosAmp.connect(cosLp.frequency);
      cosLfo.start();
      this.nodes.push(cosLfo);
    },

    rampMaster(sec) {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const target = this.targetMasterGain();
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(target, now + (sec || 0.28));
      } catch {
        this.masterGain.gain.value = target;
      }
    },

    start() {
      this.ensureGraph();
      if (!this.ctx) return false;
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.playing = true;
      this.rampMaster(0.35);
      this.notify();
      return true;
    },

    stop() {
      this.playing = false;
      this.rampMaster(0.25);
      this.notify();
    },

    toggle() {
      if (this.playing) this.stop();
      else this.start();
      return this.playing;
    },

    setMaster(val) {
      this.state.master = Math.max(0, Math.min(1, Number(val) || 0));
      this.save();
      this.rampMaster(0.12);
    },

    setLayer(name, val) {
      const v = Math.max(0, Math.min(1, Number(val) || 0));
      this.state.layers[name] = v;
      this.state.preset = "";
      this.save();
      const lg = this.layerGains[name];
      if (lg && this.ctx) {
        const now = this.ctx.currentTime;
        try {
          lg.node.gain.cancelScheduledValues(now);
          lg.node.gain.setValueAtTime(lg.node.gain.value, now);
          lg.node.gain.linearRampToValueAtTime(v * lg.scale, now + 0.1);
        } catch {
          lg.node.gain.value = v * lg.scale;
        }
      }
    },

    applyPreset(id) {
      const p = PRESETS[id];
      if (!p) return;
      this.state.preset = id;
      Object.keys(p).forEach((k) => {
        this.state.layers[k] = p[k];
        const lg = this.layerGains[k];
        if (lg && this.ctx) {
          const now = this.ctx.currentTime;
          try {
            lg.node.gain.cancelScheduledValues(now);
            lg.node.gain.setValueAtTime(lg.node.gain.value, now);
            lg.node.gain.linearRampToValueAtTime(p[k] * lg.scale, now + 0.25);
          } catch {
            lg.node.gain.value = p[k] * lg.scale;
          }
        }
      });
      this.save();
      this.notify();
    },

    setDuckTts(on) {
      this.state.duckTts = Boolean(on);
      this.save();
      this.rampMaster(0.2);
    },

    setDucking(active) {
      this.ducked = Boolean(active);
      if (this.playing) this.rampMaster(0.25);
    },
  };

  window.STORM_SOUNDSCAPE = ENGINE;
})();
