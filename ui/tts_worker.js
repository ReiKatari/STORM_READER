/* STORM READER - Offline Neural TTS Web Worker (Piper VITS ONNX + WASM Phonemizer) */
"use strict";

let runtimeLoaded = false;
let phonemizerWasmBytes = null;
let phonemizerWasmModule = null;
let phonemizerWasmBlobUrl = null;
let phonemizerDataBlobUrl = null;
const sessions = new Map(); // voiceId -> { session, config } (LRU order)

async function ensureRuntime() {
  if (runtimeLoaded && self.ort && self.createPiperPhonemize) return;
  importScripts("/api/tts/runtime/ort.wasm.min.js");
  importScripts("/api/tts/runtime/piper_phonemize.js");
  self.ort.env.wasm.wasmPaths = "/api/tts/runtime/";
  self.ort.env.wasm.numThreads = 1;
  self.ort.env.wasm.simd = true;
  self.ort.env.wasm.proxy = false;

  const [wasmRes, dataRes] = await Promise.all([
    fetch("/api/tts/runtime/piper_phonemize.wasm"),
    fetch("/api/tts/runtime/piper_phonemize.data"),
  ]);
  if (!wasmRes.ok || !dataRes.ok) {
    throw new Error("TTS runtime assets missing");
  }
  phonemizerWasmBytes = await wasmRes.arrayBuffer();
  const dataBytes = await dataRes.arrayBuffer();
  // Pre-compile WASM module once and keep stable Blob URLs (zero per-sentence recompilation/Blob churn)
  try {
    phonemizerWasmModule = await WebAssembly.compile(phonemizerWasmBytes);
  } catch {
    phonemizerWasmModule = null;
  }
  phonemizerWasmBlobUrl = URL.createObjectURL(new Blob([phonemizerWasmBytes], { type: "application/wasm" }));
  phonemizerDataBlobUrl = URL.createObjectURL(new Blob([dataBytes], { type: "application/octet-stream" }));
  runtimeLoaded = true;
}

async function ensureVoice(voiceId) {
  if (sessions.has(voiceId)) {
    // True LRU touch
    const existing = sessions.get(voiceId);
    sessions.delete(voiceId);
    sessions.set(voiceId, existing);
    return existing;
  }
  await ensureRuntime();

  const [cfgRes, modelRes] = await Promise.all([
    fetch(`/api/tts/voices/${encodeURIComponent(voiceId)}/config.json`),
    fetch(`/api/tts/voices/${encodeURIComponent(voiceId)}/model.onnx`),
  ]);
  if (!cfgRes.ok || !modelRes.ok) {
    throw new Error(`Voice not installed: ${voiceId}`);
  }
  const config = await cfgRes.json();
  const modelBuf = await modelRes.arrayBuffer();
  const session = await self.ort.InferenceSession.create(new Uint8Array(modelBuf), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  // Keep at most 2 cached sessions (narrator + optional dialogue voice) and release evicted WASM memory
  if (sessions.size >= 2) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey) {
      const oldEntry = sessions.get(oldestKey);
      sessions.delete(oldestKey);
      if (oldEntry && oldEntry.session && typeof oldEntry.session.release === "function") {
        try { await oldEntry.session.release(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    }
  }
  const entry = { session, config };
  sessions.set(voiceId, entry);
  return entry;
}

async function phonemizeText(text, espeakVoice) {
  const input = JSON.stringify([{ text: String(text || "").trim() }]);
  return await new Promise((resolve, reject) => {
    let resolved = false;
    const opts = {
      print: (data) => {
        try {
          const parsed = JSON.parse(data);
          if (!resolved && Array.isArray(parsed.phoneme_ids)) {
            resolved = true;
            resolve(parsed.phoneme_ids);
          }
        } catch (err) {
          if (!resolved) {
            resolved = true;
            reject(err);
          }
        }
      },
      printErr: (msg) => {
        if (!resolved && msg && String(msg).toLowerCase().includes("error")) {
          resolved = true;
          reject(new Error(String(msg)));
        }
      },
      locateFile: (url) => {
        if (url.endsWith(".wasm")) return phonemizerWasmBlobUrl;
        if (url.endsWith(".data")) return phonemizerDataBlobUrl;
        return url;
      },
    };
    if (phonemizerWasmModule) {
      opts.instantiateWasm = (imports, successCallback) => {
        WebAssembly.instantiate(phonemizerWasmModule, imports)
          .then((instance) => successCallback(instance, phonemizerWasmModule))
          .catch((err) => {
            if (!resolved) {
              resolved = true;
              reject(err);
            }
          });
        return {};
      };
    }
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        reject(new Error("Phonemizer timeout"));
      }
    }, 15000);
    const doneResolve = (v) => { if (!resolved) { resolved = true; clearTimeout(timer); resolve(v); } };
    const doneReject = (e) => { if (!resolved) { resolved = true; clearTimeout(timer); reject(e); } };
    self.createPiperPhonemize(opts).then((mod) => {
      try {
        mod.callMain([
          "-l",
          espeakVoice || "ru",
          "--input",
          input,
          "--espeak_data",
          "/espeak-ng-data",
        ]);
        // If callMain exited synchronously without emitting phoneme_ids, resolve empty instead of hanging forever
        setTimeout(() => { if (!resolved) doneResolve([]); }, 80);
      } catch (err) {
        doneReject(err);
      }
    }).catch((err) => {
      doneReject(err);
    });
  });
}

self.onmessage = async (ev) => {
  const { id, type, voiceId, text, prosody } = ev.data || {};
  if (type === "preload") {
    try {
      await ensureVoice(voiceId);
      self.postMessage({ id, ok: true });
    } catch (e) {
      self.postMessage({ id, ok: false, error: String((e && e.message) || e) });
    }
    return;
  }
  if (type === "synthesize") {
    try {
      const { session, config } = await ensureVoice(voiceId);
      const espeakVoice = (config.espeak && config.espeak.voice) || "ru";
      const ids = await phonemizeText(text, espeakVoice);
      if (!ids || !ids.length) {
        self.postMessage({ id, ok: true, pcm: new Float32Array(0), sampleRate: (config.audio && config.audio.sample_rate) || 22050 });
        return;
      }
      const p = prosody || {};
      const noiseScale = Number(p.noiseScale ?? (config.inference && config.inference.noise_scale) ?? 0.667);
      const lengthScale = Number(p.lengthScale ?? (config.inference && config.inference.length_scale) ?? 1.0);
      const noiseW = Number(p.noiseW ?? (config.inference && config.inference.noise_w) ?? 0.8);

      const bigIds = BigInt64Array.from(ids, (n) => BigInt(n));
      const feeds = {
        input: new self.ort.Tensor("int64", bigIds, [1, bigIds.length]),
        input_lengths: new self.ort.Tensor("int64", BigInt64Array.from([BigInt(bigIds.length)])),
        scales: new self.ort.Tensor("float32", new Float32Array([noiseScale, lengthScale, noiseW])),
      };
      if (config.speaker_id_map && Object.keys(config.speaker_id_map).length > 0) {
        const maxSid = Math.max(0, Object.keys(config.speaker_id_map).length - 1);
        const sid = Math.max(0, Math.min(maxSid, Number(p.speakerId || 0)));
        feeds.sid = new self.ort.Tensor("int64", BigInt64Array.from([BigInt(sid)]));
      }

      const out = await session.run(feeds);
      const rawData = out.output && out.output.data ? out.output.data : new Float32Array(0);
      const pcm = rawData instanceof Float32Array ? rawData.slice() : new Float32Array(rawData);
      try {
        Object.values(feeds).forEach((t) => t && typeof t.dispose === "function" && t.dispose());
        Object.values(out).forEach((t) => t && typeof t.dispose === "function" && t.dispose());
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      const sampleRate = (config.audio && config.audio.sample_rate) || 22050;
      self.postMessage({ id, ok: true, pcm, sampleRate }, [pcm.buffer]);
    } catch (e) {
      self.postMessage({ id, ok: false, error: String((e && e.message) || e) });
    }
  }
};
