/* STORM READER - Unified Expressive Neural TTS Engine (Piper VITS ONNX + Enhanced System Fallback) */
(function () {
  "use strict";

  const EQ_PRESETS = {
    audiobook: { lowGain: 2.0, lowFreq: 180, midGain: 1.5, midFreq: 2800, highGain: -1.5, highFreq: 7200 },
    warm:      { lowGain: 4.0, lowFreq: 210, midGain: -0.5, midFreq: 2600, highGain: -2.8, highFreq: 6800 },
    clear:     { lowGain: -1.5, lowFreq: 160, midGain: 3.5, midFreq: 3200, highGain: 1.5, highFreq: 7500 },
    night:     { lowGain: -3.5, lowFreq: 180, midGain: 1.0, midFreq: 2400, highGain: -4.5, highFreq: 6000 },
    flat:      { lowGain: 0, lowFreq: 200, midGain: 0, midFreq: 2800, highGain: 0, highFreq: 7000 },
  };

  const TtsEngine = {
    status: { runtime_ready: false, voices: [] },
    downloadState: { active: false, voiceId: "", stage: "", percent: 0, error: "" },
    worker: null,
    workerReqSeq: 1,
    workerPending: new Map(),
    audioCtx: null,
    activeSource: null,
    gainNode: null,
    eqLow: null,
    eqMid: null,
    eqHigh: null,

    playing: false,
    paused: false,
    queue: [],
    currentIdx: 0,
    prefetchCache: new Map(), // idx -> Promise<{ pcm, sampleRate }>
    pauseTimer: 0,
    sleepTimer: 0,
    sleepEndsAt: 0,
    sleepChapterEnd: false,
    pendingAutoPlay: "",
    activeHighlightEl: null,
    onUiUpdate: null,

    settings() {
      return (window.STORM_APP && window.STORM_APP.state && window.STORM_APP.state.settings.reader) || {};
    },

    emitUi() {
      if (typeof this.onUiUpdate === "function") this.onUiUpdate();
    },

    async refreshStatus() {
      try {
        const res = await fetch("/api/tts/status");
        if (res.ok) {
          this.status = await res.json();
          this.emitUi();
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      if (window.STORM_APP) window.STORM_APP.ipc("tts_get_status");
    },

    onStatusPush(payload) {
      if (!payload || !Array.isArray(payload.voices)) return;
      this.status = payload;
      this.downloadState.active = false;
      const autoVoice = this.pendingAutoPlay;
      this.pendingAutoPlay = "";
      this.emitUi();
      if (autoVoice && this.isVoiceInstalled(autoVoice)) {
        this.startReading();
      }
    },

    onDownloadProgress(stage, voiceId, percent, error) {
      if (stage === "error") {
        this.downloadState = { active: false, voiceId, stage: "error", percent: 0, error: error || "" };
        this.pendingAutoPlay = "";
      } else if (stage === "done") {
        this.downloadState = { active: false, voiceId, stage: "done", percent: 100, error: "" };
      } else {
        this.downloadState = { active: true, voiceId, stage, percent: Number(percent || 0), error: "" };
      }
      this.emitUi();
    },

    isVoiceInstalled(voiceId) {
      return Boolean((this.status.voices || []).find((v) => v.id === voiceId && v.installed));
    },

    pickDefaultNeuralVoice(lang) {
      const target = (lang || (window.STORM_APP && window.STORM_APP.lang()) || "ru").split("-")[0];
      const list = this.status.voices || [];
      return (
        list.find((v) => v.installed && v.lang.split("-")[0] === target) ||
        list.find((v) => v.lang.split("-")[0] === target) ||
        list.find((v) => v.installed) ||
        list[0] ||
        null
      );
    },

    activeVoiceId() {
      const rs = this.settings();
      if (rs.tts_neural_voice && (this.status.voices || []).some((v) => v.id === rs.tts_neural_voice)) {
        return rs.tts_neural_voice;
      }
      const def = this.pickDefaultNeuralVoice();
      return def ? def.id : "ru_RU-dmitri-medium";
    },

    ensureWorker() {
      if (this.worker) return this.worker;
      const w = new Worker("/tts_worker.js");
      w.onmessage = (ev) => {
        const msg = ev.data || {};
        const p = this.workerPending.get(msg.id);
        if (!p) return;
        this.workerPending.delete(msg.id);
        if (msg.ok) p.resolve(msg);
        else p.reject(new Error(msg.error || "TTS worker error"));
      };
      w.onerror = (err) => {
        for (const p of this.workerPending.values()) {
          p.reject(new Error(String((err && err.message) || "TTS worker crash")));
        }
        this.workerPending.clear();
        this.worker = null;
      };
      this.worker = w;
      return w;
    },

    workerCall(payload) {
      return new Promise((resolve, reject) => {
        const id = this.workerReqSeq++;
        this.workerPending.set(id, { resolve, reject });
        this.ensureWorker().postMessage(Object.assign({ id }, payload));
      });
    },

    ensureAudioGraph() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx) {
        this.audioCtx = new Ctx();
        this.eqLow = this.audioCtx.createBiquadFilter();
        this.eqLow.type = "lowshelf";
        this.eqMid = this.audioCtx.createBiquadFilter();
        this.eqMid.type = "peaking";
        this.eqMid.Q.value = 1.1;
        this.eqHigh = this.audioCtx.createBiquadFilter();
        this.eqHigh.type = "highshelf";
        this.gainNode = this.audioCtx.createGain();
        this.limiter = this.audioCtx.createDynamicsCompressor();
        this.limiter.threshold.value = -3.0;
        this.limiter.knee.value = 6.0;
        this.limiter.ratio.value = 12.0;
        this.limiter.attack.value = 0.003;
        this.limiter.release.value = 0.15;
        this.eqLow.connect(this.eqMid);
        this.eqMid.connect(this.eqHigh);
        this.eqHigh.connect(this.gainNode);
        this.gainNode.connect(this.limiter);
        this.limiter.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      this.applyEqAndVolume();
    },

    applyEqAndVolume() {
      if (!this.audioCtx || !this.eqLow) return;
      const rs = this.settings();
      const preset = EQ_PRESETS[rs.tts_eq_preset || "audiobook"] || EQ_PRESETS.audiobook;
      this.eqLow.frequency.value = preset.lowFreq;
      this.eqLow.gain.value = preset.lowGain;
      this.eqMid.frequency.value = preset.midFreq;
      this.eqMid.gain.value = preset.midGain;
      this.eqHigh.frequency.value = preset.highFreq;
      this.eqHigh.gain.value = preset.highGain;
      const vol = Math.max(0.05, Math.min(1.0, Number(rs.tts_volume ?? 1.0)));
      if (this.gainNode) this.gainNode.gain.value = vol;
    },

    collectReaderBlocks() {
      const root = document.getElementById("rCols") || document.getElementById("rProse");
      const blocks = [];
      if (root) {
        const nodes = root.querySelectorAll("h1, h2, h3, h4, p, blockquote, li");
        nodes.forEach((el) => {
          if ((el.closest("blockquote") || el.closest("li")) && el.tagName === "P") return;
          const txt = (el.innerText || el.textContent || "").trim();
          if (!txt) return;
          blocks.push({
            text: txt,
            isHeading: /^H[1-4]$/.test(el.tagName),
            isPoetry: el.classList.contains("fb2-poem") || Boolean(el.closest(".fb2-poem")),
            element: el,
          });
        });
      }
      return blocks;
    },

    clearHighlight() {
      if (this.activeHighlightEl) {
        this.activeHighlightEl.classList.remove("tts-speaking");
        this.activeHighlightEl = null;
      }
    },

    highlightItem(item) {
      this.clearHighlight();
      if (!item || !item.element || !document.body.contains(item.element)) return;
      item.element.classList.add("tts-speaking");
      this.activeHighlightEl = item.element;
      const rs = this.settings();
      if (rs.tts_auto_follow === false) return;
      const scrollBox = document.getElementById("rScrollBox");
      if (scrollBox) {
        item.element.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const pagedBox = document.getElementById("rPagedBox");
      const cols = document.getElementById("rCols");
      if (pagedBox && cols && window.STORM_READER) {
        const tab = window.STORM_READER.getActive();
        if (!tab) return;
        const boxRect = pagedBox.getBoundingClientRect();
        const elRect = item.element.getBoundingClientRect();
        const relLeft = elRect.left - boxRect.left;
        if (relLeft < 0 || elRect.right > boxRect.right + 12) {
          const cs = getComputedStyle(pagedBox);
          const innerW = pagedBox.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          const stride = Math.max(1, innerW + 56);
          const deltaPages = Math.floor(relLeft / stride);
          const next = Math.max(0, Math.min(tab.totalChPages - 1, tab.pageIdx + deltaPages));
          if (next !== tab.pageIdx) {
            tab.pageIdx = next;
            window.STORM_READER.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
          }
        }
      }
    },

    voiceForItem(item) {
      const rs = this.settings();
      const baseVid = this.activeVoiceId();
      if (item && item.prosody && item.prosody.isDialogue && rs.tts_dialogue_voice && this.isVoiceInstalled(rs.tts_dialogue_voice)) {
        return rs.tts_dialogue_voice;
      }
      return baseVid;
    },

    prefetchFrom(startIdx) {
      const rs = this.settings();
      if ((rs.tts_engine || "neural") !== "neural") return;
      for (let k = startIdx; k <= startIdx + 2 && k < this.queue.length; k++) {
        if (this.prefetchCache.has(k)) continue;
        const item = this.queue[k];
        const voiceId = this.voiceForItem(item);
        const promise = this.workerCall({
          type: "synthesize",
          voiceId,
          text: item.spoken,
          prosody: item.prosody,
        });
        promise.catch(() => {});
        this.prefetchCache.set(k, promise);
      }
      // Evict older buffers
      for (const key of this.prefetchCache.keys()) {
        if (key < startIdx - 1) this.prefetchCache.delete(key);
      }
    },

    async startReading(customText) {
      this.stop(true);
      const rs = this.settings();
      const engine = rs.tts_engine || "neural";
      const prosody = window.STORM_TTS_PROSODY;

      if (engine === "neural") {
        const vid = this.activeVoiceId();
        if (!this.status.runtime_ready || !this.isVoiceInstalled(vid)) {
          this.pendingAutoPlay = vid;
          this.downloadState = { active: true, voiceId: vid, stage: "runtime", percent: 2, error: "" };
          this.emitUi();
          if (window.STORM_APP) {
            window.STORM_APP.ipc("tts_download_voice", { voice_id: vid });
          }
          return;
        }
      }

      if (customText) {
        const blocks = [{ text: String(customText), isHeading: false, isPoetry: false, element: null }];
        this.queue = prosody ? prosody.analyzeBlocks(blocks, rs) : blocks.map((b, i) => ({ index: i, display: b.text, spoken: b.text, systemText: b.text, prosody: { rate: 1, pitch: 1, lengthScale: 1, noiseScale: 0.66, noiseW: 0.8, gainMul: 1, pauseMs: 280 } }));
      } else {
        const blocks = this.collectReaderBlocks();
        this.queue = prosody ? prosody.analyzeBlocks(blocks, rs) : [];
      }

      if (!this.queue.length) {
        window.__stormToast && window.__stormToast("info", window.STORM_READER ? window.STORM_READER.t("rsvp_no_text") : "No text");
        return;
      }

      this.currentIdx = 0;
      this.playing = true;
      this.paused = false;
      this.prefetchCache.clear();
      this.syncDucking();
      this.emitUi();
      this.playStep();
    },

    async previewVoice(voiceId) {
      const rs = this.settings();
      const vDef = (this.status.voices || []).find((v) => v.id === voiceId);
      const lang = (vDef && vDef.lang) || "ru";
      const samples = {
        ru: "Старинный замок стоял на скале. Тише... Слышишь, как звучит живой голос?",
        en: "The old lighthouse stood against the evening storm. Listen closely - every word comes alive.",
        de: "Das alte Schloss stand auf dem Felsen. Hörst du, wie lebendig diese Stimme klingt?",
        fr: "Le vieux château veillait sur la mer. Écoutez comme cette voix est naturelle.",
        es: "El antiguo faro brillaba sobre las olas. Escucha qué natural suena esta voz.",
        it: "Il vecchio faro illuminava il mare. Ascolta quanto è naturale questa voce.",
        "pt-BR": "O antigo farol brilhava sobre as ondas. Ouça como esta voz soa natural.",
        uk: "Старовинний замок стояв на скелі. Чуєш, як живо звучить цей голос?",
        vi: "Ngọn hải đăng cổ kính đứng trước cơn bão. Hãy lắng nghe giọng đọc tự nhiên này.",
        be: "Старажытны замак стаяў на скале. Чуеш, як жыва гучыць гэты голас?",
        ur: "پرانا قلعہ چٹان پر کھڑا تھا۔ سنو یہ آواز کتنی قدرتی اور زندہ ہے۔",
        ar: "كان القصر القديم يقف فوق الصخرة. استمع إلى هذا الصوت الحي والطبيعي.",
        hi: "पुराना किला समुद्र के किनारे खड़ा था। सुनिए यह आवाज़ कितनी जीवंत है।",
        bn: "পুরনো বাতিঘরটি ঝড়ের মুখে দাঁড়িয়ে ছিল। শুনুন এই কণ্ঠটি কত স্বাভাবিক।",
        ja: "古い灯台が夕暮れの海を見守っていた。自然な声の響きを聴いてみてください。",
        zh: "古老的灯塔矗立在海岸边。听一听这个自然生动的声音。",
      };
      const text = samples[lang] || samples[lang.split("-")[0]] || samples.en;
      const prevVoice = rs.tts_neural_voice;
      if ((rs.tts_engine || "neural") === "neural" && this.isVoiceInstalled(voiceId)) {
        try {
          this.stop(true);
          this.ensureAudioGraph();
          const spoken = window.STORM_TTS_PROSODY ? window.STORM_TTS_PROSODY.prepareTextForSpeech(text, rs) : text;
          const res = await this.workerCall({
            type: "synthesize",
            voiceId,
            text: spoken,
            prosody: { noiseScale: 0.72, lengthScale: 1.0 / (rs.tts_rate || 1.0), noiseW: 0.85, speakerId: 0 },
          });
          this.playPcmBuffer(res.pcm, res.sampleRate, 1.0, () => {});
        } catch (e) {
          window.__stormToast && window.__stormToast("error", String((e && e.message) || e));
        }
      } else {
        this.speakSystemText(text, rs);
      }
      if (prevVoice !== voiceId) return;
    },

    playPcmBuffer(pcm, sampleRate, gainMul, onDone) {
      if (!pcm || !pcm.length) {
        onDone();
        return;
      }
      this.ensureAudioGraph();
      const buf = this.audioCtx.createBuffer(1, pcm.length, sampleRate);
      buf.copyToChannel(pcm, 0);
      const src = this.audioCtx.createBufferSource();
      src.buffer = buf;
      const rs = this.settings();
      const pitch = Math.max(0.75, Math.min(1.25, Number(rs.tts_pitch || 1.0)));
      // Apply gentle playback pitch shift in cents without ruining natural speed
      if (Math.abs(pitch - 1.0) > 0.01) {
        src.detune.value = Math.round(1200 * Math.log2(pitch));
      }
      const itemGain = this.audioCtx.createGain();
      const targetVol = Math.max(0.1, Math.min(1.15, gainMul || 1.0));
      const now = this.audioCtx.currentTime;
      itemGain.gain.setValueAtTime(0.001, now);
      itemGain.gain.linearRampToValueAtTime(targetVol, now + 0.018);
      const endTime = now + buf.duration;
      if (buf.duration > 0.05) {
        itemGain.gain.setValueAtTime(targetVol, Math.max(now + 0.02, endTime - 0.02));
        itemGain.gain.linearRampToValueAtTime(0.001, endTime);
      }
      src.connect(itemGain);
      itemGain.connect(this.eqLow);
      this.activeSource = src;
      src.onended = () => {
        if (this.activeSource === src) this.activeSource = null;
        onDone();
      };
      src.start();
    },

    speakSystemText(text, rs, itemProsody, onDone) {
      if (!window.speechSynthesis) {
        if (onDone) onDone();
        return;
      }
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      const p = itemProsody || {};
      utt.rate = Math.max(0.5, Math.min(2.2, Number(p.rate || rs.tts_rate || 1.0)));
      utt.pitch = Math.max(0.5, Math.min(1.8, Number(p.pitch || rs.tts_pitch || 1.0)));
      utt.volume = Math.max(0.05, Math.min(1.0, Number(rs.tts_volume ?? 1.0)));
      const voices = window.speechSynthesis.getVoices() || [];
      const chosen = voices.find((v) => v.name === rs.tts_voice);
      if (chosen) utt.voice = chosen;
      utt.onend = () => onDone && onDone();
      utt.onerror = () => onDone && onDone();
      window.speechSynthesis.speak(utt);
    },

    async playStep() {
      if (!this.playing || this.paused) return;
      const mySeq = (this._playSeq = (this._playSeq || 0) + 1);
      if (this.sleepEndsAt > 0 && Date.now() >= this.sleepEndsAt) {
        this.clearSleepTimer();
        this.stop();
        window.__stormToast && window.__stormToast("info", window.STORM_READER ? window.STORM_READER.t("timer_done") : "Sleep timer finished");
        return;
      }
      if (this.currentIdx >= this.queue.length) {
        const rs = this.settings();
        if (this.sleepChapterEnd) {
          this.clearSleepTimer();
          this.stop();
          return;
        }
        if (rs.tts_auto_next_chapter !== false && window.STORM_READER) {
          const tab = window.STORM_READER.getActive();
          if (tab && tab.content && tab.content.mode === "reflow" && tab.chapterIdx + 1 < (tab.content.chapters || []).length) {
            tab.chapterIdx += 1;
            tab.pageIdx = 0;
            await window.STORM_READER.renderActive();
            if (mySeq !== this._playSeq || !this.playing || this.paused) return;
            if (this.chapterAdvanceTimer) clearTimeout(this.chapterAdvanceTimer);
            this.chapterAdvanceTimer = setTimeout(() => {
              this.chapterAdvanceTimer = 0;
              if (mySeq === this._playSeq && this.playing && !this.paused) this.startReading();
            }, 160);
            return;
          }
        }
        this.stop();
        return;
      }

      const item = this.queue[this.currentIdx];
      this.highlightItem(item);
      this.emitUi();

      const rs = this.settings();
      const engine = rs.tts_engine || "neural";

      const advance = () => {
        if (mySeq !== this._playSeq || !this.playing || this.paused) return;
        const delay = (item.prosody && item.prosody.pauseMs) || 320;
        this.pauseTimer = setTimeout(() => {
          if (mySeq !== this._playSeq || !this.playing || this.paused) return;
          this.currentIdx += 1;
          this.playStep();
        }, delay);
      };

      if (engine === "neural") {
        this.prefetchFrom(this.currentIdx);
        try {
          const res = await this.prefetchCache.get(this.currentIdx);
          if (mySeq !== this._playSeq || !this.playing || this.paused) return;
          this.playPcmBuffer(res.pcm, res.sampleRate, item.prosody ? item.prosody.gainMul : 1.0, advance);
        } catch (err) {
          // Graceful fallback to enhanced system TTS if ONNX synthesis fails
          window.__stormToast && window.__stormToast("error", String((err && err.message) || err));
          this.speakSystemText(item.systemText, rs, item.prosody, advance);
        }
      } else {
        this.speakSystemText(item.systemText, rs, item.prosody, advance);
      }
    },

    syncDucking() {
      const active = Boolean(this.playing && !this.paused);
      if (window.STORM_SOUNDSCAPE && window.STORM_SOUNDSCAPE.setDucking) {
        window.STORM_SOUNDSCAPE.setDucking(active);
      }
      if (window.STORM_SANCTUARY_AUDIO && window.STORM_SANCTUARY_AUDIO.setDucking) {
        window.STORM_SANCTUARY_AUDIO.setDucking(active);
      }
    },

    pause() {
      if (!this.playing) return;
      this.paused = true;
      this._playSeq = (this._playSeq || 0) + 1;
      if (this.pauseTimer) { clearTimeout(this.pauseTimer); this.pauseTimer = 0; }
      if (this.chapterAdvanceTimer) { clearTimeout(this.chapterAdvanceTimer); this.chapterAdvanceTimer = 0; }
      if (this.activeSource) {
        try { this.activeSource.onended = null; this.activeSource.stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        this.activeSource = null;
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this.syncDucking();
      this.emitUi();
    },

    resume() {
      if (!this.playing || !this.paused) return;
      this.paused = false;
      this.syncDucking();
      this.emitUi();
      this.playStep();
    },

    togglePlayPause() {
      if (!this.playing) this.startReading();
      else if (this.paused) this.resume();
      else this.pause();
    },

    jumpSentence(delta) {
      if (!this.queue.length) return;
      const wasPlaying = this.playing && !this.paused;
      if (this.pauseTimer) { clearTimeout(this.pauseTimer); this.pauseTimer = 0; }
      if (this.activeSource) {
        try { this.activeSource.onended = null; this.activeSource.stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        this.activeSource = null;
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this.currentIdx = Math.max(0, Math.min(this.queue.length - 1, this.currentIdx + delta));
      this.highlightItem(this.queue[this.currentIdx]);
      this.emitUi();
      if (wasPlaying) this.playStep();
    },

    jumpParagraph(delta) {
      if (!this.queue.length) return;
      const curBlk = (this.queue[this.currentIdx] && this.queue[this.currentIdx].blockIndex) || 0;
      const targetBlk = curBlk + delta;
      let targetIdx = this.currentIdx;
      if (delta > 0) {
        const found = this.queue.findIndex((it, i) => i > this.currentIdx && it.blockIndex >= targetBlk);
        targetIdx = found >= 0 ? found : this.queue.length - 1;
      } else {
        for (let i = this.currentIdx - 1; i >= 0; i--) {
          if (this.queue[i].blockIndex <= targetBlk) {
            targetIdx = i;
            // Jump to start of that block
            while (targetIdx > 0 && this.queue[targetIdx - 1].blockIndex === this.queue[i].blockIndex) {
              targetIdx--;
            }
            break;
          }
          targetIdx = 0;
        }
      }
      this.jumpSentence(targetIdx - this.currentIdx);
    },

    setSleepMode(mode) {
      this.clearSleepTimer();
      if (mode === "chapter") {
        this.sleepChapterEnd = true;
      } else {
        const mins = Number(mode || 0);
        if (mins > 0) {
          this.sleepEndsAt = Date.now() + mins * 60000;
          this.sleepTimer = setInterval(() => {
            if (Date.now() >= this.sleepEndsAt) {
              this.clearSleepTimer();
              this.stop();
              window.__stormToast && window.__stormToast("info", window.STORM_READER ? window.STORM_READER.t("timer_done") : "Sleep timer");
            }
            this.emitUi();
          }, 10000);
        }
      }
      this.emitUi();
    },

    clearSleepTimer() {
      if (this.sleepTimer) { clearInterval(this.sleepTimer); this.sleepTimer = 0; }
      this.sleepEndsAt = 0;
      this.sleepChapterEnd = false;
    },

    stop(keepQueue) {
      this.playing = false;
      this.paused = false;
      this._playSeq = (this._playSeq || 0) + 1;
      if (this.pauseTimer) { clearTimeout(this.pauseTimer); this.pauseTimer = 0; }
      if (this.chapterAdvanceTimer) { clearTimeout(this.chapterAdvanceTimer); this.chapterAdvanceTimer = 0; }
      if (!keepQueue) this.clearSleepTimer();
      if (this.activeSource) {
        try { this.activeSource.onended = null; this.activeSource.stop(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        this.activeSource = null;
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this.clearHighlight();
      if (!keepQueue) {
        this.queue = [];
        this.currentIdx = 0;
        this.prefetchCache.clear();
      }
      this.syncDucking();
      this.emitUi();
    },
  };

  window.STORM_TTS = TtsEngine;
  window.__stormTtsStatus = function (payload) {
    TtsEngine.onStatusPush(payload);
  };
  window.__stormTtsProgress = function (stage, voiceId, percent, error) {
    TtsEngine.onDownloadProgress(stage, voiceId, percent, error);
  };
})();
