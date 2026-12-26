use std::path::{Path, PathBuf};
use std::time::Duration;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;

use crate::storage;

const MAX_DOWNLOAD_BYTES: u64 = 150 * 1024 * 1024;
const HF_VOICES_BASE: &str = "https://huggingface.co/rhasspy/piper-voices/resolve/main";
const PIPER_WASM_BASE: &str = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build";
const ORT_WASM_BASE: &str = "https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0";

const RUNTIME_FILES: &[(&str, &str)] = &[
    ("piper_phonemize.js", PIPER_WASM_BASE),
    ("piper_phonemize.wasm", PIPER_WASM_BASE),
    ("piper_phonemize.data", PIPER_WASM_BASE),
    ("ort.wasm.min.js", ORT_WASM_BASE),
    ("ort-wasm-simd.wasm", ORT_WASM_BASE),
];

#[derive(Debug, Clone, Serialize)]
pub struct NeuralVoiceInfo {
    pub id: String,
    pub name: String,
    pub lang: String,
    pub gender: String,
    pub quality: String,
    pub size_mb: u32,
    pub installed: bool,
    pub multi_emotion: bool,
    pub custom: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct TtsStatusPayload {
    pub runtime_ready: bool,
    pub voices: Vec<NeuralVoiceInfo>,
}

struct VoiceDef {
    id: &'static str,
    name: &'static str,
    lang: &'static str,
    gender: &'static str,
    quality: &'static str,
    size_mb: u32,
    multi_emotion: bool,
    rel_path: &'static str,
}

const NEURAL_VOICES: &[VoiceDef] = &[
    // Russian (ru)
    VoiceDef { id: "ru_RU-dmitri-medium", name: "Dmitri", lang: "ru", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium" },
    VoiceDef { id: "ru_RU-ruslan-medium", name: "Ruslan", lang: "ru", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ru/ru_RU/ruslan/medium/ru_RU-ruslan-medium" },
    VoiceDef { id: "ru_RU-irina-medium", name: "Irina", lang: "ru", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ru/ru_RU/irina/medium/ru_RU-irina-medium" },
    VoiceDef { id: "ru_RU-denis-medium", name: "Denis", lang: "ru", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ru/ru_RU/denis/medium/ru_RU-denis-medium" },
    VoiceDef { id: "ru_RU-natasha-medium", name: "Natasha", lang: "ru", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ru/ru_RU/natasha/medium/ru_RU-natasha-medium" },
    // English (en)
    VoiceDef { id: "en_US-lessac-medium", name: "Lessac (US)", lang: "en", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "en/en_US/lessac/medium/en_US-lessac-medium" },
    VoiceDef { id: "en_US-ryan-medium", name: "Ryan (US)", lang: "en", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "en/en_US/ryan/medium/en_US-ryan-medium" },
    VoiceDef { id: "en_US-amy-medium", name: "Amy (US)", lang: "en", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "en/en_US/amy/medium/en_US-amy-medium" },
    VoiceDef { id: "en_GB-cori-medium", name: "Cori (UK)", lang: "en", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "en/en_GB/cori/medium/en_GB-cori-medium" },
    VoiceDef { id: "en_GB-alba-medium", name: "Alba (UK)", lang: "en", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "en/en_GB/alba/medium/en_GB-alba-medium" },
    // German (de) - includes native 8-emotion model
    VoiceDef { id: "de_DE-thorsten_emotional-medium", name: "Thorsten Emotional", lang: "de", gender: "male", quality: "medium", size_mb: 73, multi_emotion: true, rel_path: "de/de_DE/thorsten_emotional/medium/de_DE-thorsten_emotional-medium" },
    VoiceDef { id: "de_DE-thorsten-medium", name: "Thorsten", lang: "de", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "de/de_DE/thorsten/medium/de_DE-thorsten-medium" },
    VoiceDef { id: "de_DE-kerstin-medium", name: "Kerstin", lang: "de", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "de/de_DE/kerstin/medium/de_DE-kerstin-medium" },
    // French (fr)
    VoiceDef { id: "fr_FR-siwis-medium", name: "Siwis", lang: "fr", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "fr/fr_FR/siwis/medium/fr_FR-siwis-medium" },
    VoiceDef { id: "fr_FR-tom-medium", name: "Tom", lang: "fr", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "fr/fr_FR/tom/medium/fr_FR-tom-medium" },
    // Spanish (es)
    VoiceDef { id: "es_ES-davefx-medium", name: "DaveFX", lang: "es", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "es/es_ES/davefx/medium/es_ES-davefx-medium" },
    VoiceDef { id: "es_ES-sharvard-medium", name: "Sharvard", lang: "es", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "es/es_ES/sharvard/medium/es_ES-sharvard-medium" },
    // Italian (it)
    VoiceDef { id: "it_IT-paola-medium", name: "Paola", lang: "it", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "it/it_IT/paola/medium/it_IT-paola-medium" },
    VoiceDef { id: "it_IT-serena-medium", name: "Serena", lang: "it", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "it/it_IT/serena/medium/it_IT-serena-medium" },
    // Portuguese (pt-BR)
    VoiceDef { id: "pt_BR-faber-medium", name: "Faber", lang: "pt-BR", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "pt/pt_BR/faber/medium/pt_BR-faber-medium" },
    VoiceDef { id: "pt_BR-cadu-medium", name: "Cadu", lang: "pt-BR", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "pt/pt_BR/cadu/medium/pt_BR-cadu-medium" },
    // Ukrainian (uk)
    VoiceDef { id: "uk_UA-ukrainian_tts-medium", name: "Ukrainian Studio", lang: "uk", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "uk/uk_UA/ukrainian_tts/medium/uk_UA-ukrainian_tts-medium" },
    VoiceDef { id: "uk_UA-lada-x_low", name: "Lada", lang: "uk", gender: "female", quality: "x_low", size_mb: 27, multi_emotion: false, rel_path: "uk/uk_UA/lada/x_low/uk_UA-lada-x_low" },
    // Vietnamese (vi)
    VoiceDef { id: "vi_VN-vais1000-medium", name: "VAIS 1000", lang: "vi", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium" },
    // Arabic (ar)
    VoiceDef { id: "ar_JO-kareem-medium", name: "Kareem", lang: "ar", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "ar/ar_JO/kareem/medium/ar_JO-kareem-medium" },
    // Hindi (hi)
    VoiceDef { id: "hi_IN-pratham-medium", name: "Pratham", lang: "hi", gender: "male", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "hi/hi_IN/pratham/medium/hi_IN-pratham-medium" },
    VoiceDef { id: "hi_IN-priyamvada-medium", name: "Priyamvada", lang: "hi", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium" },
    // Chinese (zh)
    VoiceDef { id: "zh_CN-huayan-medium", name: "Huayan", lang: "zh", gender: "female", quality: "medium", size_mb: 60, multi_emotion: false, rel_path: "zh/zh_CN/huayan/medium/zh_CN-huayan-medium" },
];

#[derive(Deserialize)]
struct MinimalVoiceConfig {
    #[serde(default)]
    espeak: MinimalEspeak,
    #[serde(default)]
    speaker_id_map: serde_json::Map<String, serde_json::Value>,
}

#[derive(Default, Deserialize)]
struct MinimalEspeak {
    #[serde(default)]
    voice: String,
}

pub fn tts_root_dir() -> PathBuf {
    let dir = storage::data_dir().join("tts");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn runtime_dir() -> PathBuf {
    let dir = tts_root_dir().join("runtime");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn voices_dir() -> PathBuf {
    let dir = tts_root_dir().join("voices");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn is_safe_segment(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 120
        && !s.contains("..")
        && !s.contains('/')
        && !s.contains('\\')
        && !s.contains('\0')
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

pub fn is_allowed_tts_url(raw_url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw_url.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    let Some(host) = parsed.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };
    matches!(
        host.as_str(),
        "huggingface.co"
            | "cdn-lfs.huggingface.co"
            | "cdn-lfs-us-1.huggingface.co"
            | "cdn-lfs-eu-1.huggingface.co"
            | "cas-bridge.xethub.hf.co"
            | "cdn.jsdelivr.net"
            | "cdnjs.cloudflare.com"
    )
}

pub fn is_runtime_ready() -> bool {
    let dir = runtime_dir();
    RUNTIME_FILES.iter().all(|(name, _)| {
        let p = dir.join(name);
        std::fs::metadata(p)
            .map(|m| m.is_file() && m.len() > 1024)
            .unwrap_or(false)
    })
}

pub fn voice_dir(voice_id: &str) -> Option<PathBuf> {
    if !is_safe_segment(voice_id) {
        return None;
    }
    Some(voices_dir().join(voice_id))
}

pub fn is_voice_installed(voice_id: &str) -> bool {
    let Some(dir) = voice_dir(voice_id) else {
        return false;
    };
    let model_ok = std::fs::metadata(dir.join("model.onnx"))
        .map(|m| m.is_file() && m.len() > 100_000)
        .unwrap_or(false);
    let cfg_ok = std::fs::metadata(dir.join("config.json"))
        .map(|m| m.is_file() && m.len() > 100)
        .unwrap_or(false);
    model_ok && cfg_ok
}

pub fn runtime_file_path(filename: &str) -> Option<(PathBuf, &'static str)> {
    if !is_safe_segment(filename) {
        return None;
    }
    let mime = match filename {
        "piper_phonemize.js" | "ort.wasm.min.js" => "application/javascript; charset=utf-8",
        "piper_phonemize.wasm" | "ort-wasm-simd.wasm" => "application/wasm",
        "piper_phonemize.data" => "application/octet-stream",
        _ => return None,
    };
    let path = runtime_dir().join(filename);
    if path.is_file() {
        Some((path, mime))
    } else {
        None
    }
}

pub fn voice_file_path(voice_id: &str, filename: &str) -> Option<(PathBuf, &'static str)> {
    let dir = voice_dir(voice_id)?;
    let mime = match filename {
        "model.onnx" => "application/octet-stream",
        "config.json" => "application/json; charset=utf-8",
        _ => return None,
    };
    let path = dir.join(filename);
    if path.is_file() {
        Some((path, mime))
    } else {
        None
    }
}

pub fn status_payload() -> TtsStatusPayload {
    let mut voices: Vec<NeuralVoiceInfo> = NEURAL_VOICES
        .iter()
        .map(|v| NeuralVoiceInfo {
            id: v.id.to_string(),
            name: v.name.to_string(),
            lang: v.lang.to_string(),
            gender: v.gender.to_string(),
            quality: v.quality.to_string(),
            size_mb: v.size_mb,
            installed: is_voice_installed(v.id),
            multi_emotion: v.multi_emotion,
            custom: false,
        })
        .collect();

    // Detect any imported custom voices in data_dir/tts/voices
    let known: std::collections::BTreeSet<&str> = NEURAL_VOICES.iter().map(|v| v.id).collect();
    if let Ok(entries) = std::fs::read_dir(voices_dir()) {
        for ent in entries.flatten() {
            let path = ent.path();
            if !path.is_dir() {
                continue;
            }
            let Some(id) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if known.contains(id) || !is_voice_installed(id) {
                continue;
            }
            let mut lang = "en".to_string();
            let mut multi = false;
            if let Ok(raw) = std::fs::read_to_string(path.join("config.json")) {
                if let Ok(cfg) = serde_json::from_str::<MinimalVoiceConfig>(&raw) {
                    if !cfg.espeak.voice.is_empty() {
                        lang = cfg.espeak.voice.split('-').next().unwrap_or("en").to_string();
                    }
                    multi = cfg.speaker_id_map.len() > 1;
                }
            }
            let size_mb = std::fs::metadata(path.join("model.onnx"))
                .map(|m| ((m.len() as f64) / (1024.0 * 1024.0)).ceil() as u32)
                .unwrap_or(0);
            voices.push(NeuralVoiceInfo {
                id: id.to_string(),
                name: id.replace('_', " ").replace('-', " "),
                lang,
                gender: "neutral".to_string(),
                quality: "custom".to_string(),
                size_mb,
                installed: true,
                multi_emotion: multi,
                custom: true,
            });
        }
    }

    TtsStatusPayload {
        runtime_ready: is_runtime_ready(),
        voices,
    }
}

pub fn delete_voice(voice_id: &str) -> Result<(), String> {
    let dir = voice_dir(voice_id).ok_or_else(|| "ERR:err_tts_invalid_voice".to_string())?;
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| format!("ERR:err_tts_delete|{e}"))?;
    }
    Ok(())
}

#[allow(dead_code)]
pub fn import_local_voice(onnx_path: &Path, json_path: &Path) -> Result<String, String> {
    let stem = onnx_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("custom_voice");
    let clean_id: String = stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .take(80)
        .collect();
    if !is_safe_segment(&clean_id) {
        return Err("ERR:err_tts_invalid_voice".to_string());
    }
    let dir = voices_dir().join(&clean_id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("ERR:err_tts_download|{e}"))?;
    let onnx_bytes = std::fs::read(onnx_path).map_err(|e| format!("ERR:err_tts_download|{e}"))?;
    let json_bytes = std::fs::read(json_path).map_err(|e| format!("ERR:err_tts_download|{e}"))?;
    if onnx_bytes.len() < 100_000 || (onnx_bytes.len() as u64) > MAX_DOWNLOAD_BYTES {
        return Err("ERR:err_tts_download|size".to_string());
    }
    let _cfg: serde_json::Value =
        serde_json::from_slice(&json_bytes).map_err(|_| "ERR:err_tts_download|json".to_string())?;
    storage::write_atomic_bytes(&dir.join("model.onnx"), &onnx_bytes)?;
    storage::write_atomic_bytes(&dir.join("config.json"), &json_bytes)?;
    Ok(clean_id)
}

async fn download_to_file<F>(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    mut on_pct: F,
) -> Result<(), String>
where
    F: FnMut(u64, u64),
{
    if !is_allowed_tts_url(url) {
        return Err("ERR:err_tts_blocked_url".to_string());
    }
    let resp = client
        .get(url)
        .timeout(Duration::from_secs(180))
        .header("User-Agent", format!("STORM-READER/{}", env!("CARGO_PKG_VERSION")))
        .send()
        .await
        .map_err(|e| format!("ERR:err_tts_download|{e}"))?;

    if !is_allowed_tts_url(resp.url().as_str()) {
        return Err("ERR:err_tts_blocked_url".to_string());
    }
    if !resp.status().is_success() {
        return Err(format!("ERR:err_tts_download|HTTP {}", resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    if total > MAX_DOWNLOAD_BYTES {
        return Err("ERR:err_tts_download|size".to_string());
    }
    if let Some(parent) = dest.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    static TTS_PART_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let seq = TTS_PART_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = dest.with_extension(format!("part.{}.{seq}", std::process::id()));
    let mut file = tokio::fs::File::create(&tmp)
        .await
        .map_err(|e| format!("ERR:err_tts_download|{e}"))?;
    let mut stream = resp.bytes_stream();
    let mut done: u64 = 0;
    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                let _ = tokio::fs::remove_file(&tmp).await;
                return Err(format!("ERR:err_tts_download|{e}"));
            }
        };
        done = done.saturating_add(chunk.len() as u64);
        if done > MAX_DOWNLOAD_BYTES {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err("ERR:err_tts_download|size".to_string());
        }
        if let Err(e) = file.write_all(&chunk).await {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err(format!("ERR:err_tts_download|{e}"));
        }
        on_pct(done, total);
    }
    let _ = file.flush().await;
    drop(file);
    tokio::fs::rename(&tmp, dest).await.map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("ERR:err_tts_download|{e}")
    })?;
    Ok(())
}

struct InflightVoiceGuard {
    key: String,
}

impl Drop for InflightVoiceGuard {
    fn drop(&mut self) {
        if let Some(set) = INFLIGHT_VOICES.get() {
            if let Ok(mut g) = set.lock() {
                g.remove(&self.key);
            }
        }
    }
}

static INFLIGHT_VOICES: std::sync::OnceLock<std::sync::Mutex<std::collections::HashSet<String>>> =
    std::sync::OnceLock::new();
static RUNTIME_DL_LOCK: std::sync::OnceLock<tokio::sync::Mutex<()>> = std::sync::OnceLock::new();

pub async fn download_voice_and_runtime<F>(
    client: &reqwest::Client,
    voice_id: &str,
    mut on_progress: F,
) -> Result<(), String>
where
    F: FnMut(&str, u8),
{
    let def = NEURAL_VOICES
        .iter()
        .find(|v| v.id == voice_id)
        .ok_or_else(|| "ERR:err_tts_invalid_voice".to_string())?;

    // Guard against parallel duplicate downloads of the same voice
    let _voice_guard = {
        let set = INFLIGHT_VOICES.get_or_init(|| std::sync::Mutex::new(std::collections::HashSet::new()));
        let mut g = set.lock().unwrap_or_else(|e| e.into_inner());
        if !g.insert(voice_id.to_string()) {
            return Err("ERR:err_tts_download|in_progress".to_string());
        }
        InflightVoiceGuard {
            key: voice_id.to_string(),
        }
    };

    // 1. Ensure WASM runtime files (~28 MB total, one-time download, serialized across tasks)
    {
        let _rt_guard = RUNTIME_DL_LOCK.get_or_init(|| tokio::sync::Mutex::new(())).lock().await;
        if !is_runtime_ready() {
        let rt_dir = runtime_dir();
        let count = RUNTIME_FILES.len();
        for (idx, (fname, base)) in RUNTIME_FILES.iter().enumerate() {
            let dest = rt_dir.join(fname);
            let exists_ok = std::fs::metadata(&dest)
                .map(|m| m.is_file() && m.len() > 1024)
                .unwrap_or(false);
            if exists_ok {
                continue;
            }
            let url = format!("{base}/{fname}");
            let base_pct = ((idx as f64 / count as f64) * 35.0) as u8;
            let span_pct = (35.0 / count as f64) as u8;
            on_progress("runtime", base_pct);
            download_to_file(client, &url, &dest, |d, t| {
                if t > 0 {
                    let sub = ((d as f64 / t as f64) * span_pct as f64) as u8;
                    on_progress("runtime", (base_pct + sub).min(35));
                }
            })
            .await?;
        }
        }
    }
    on_progress("voice", 36);

    // 2. Download voice ONNX model + config JSON
    let dir = voice_dir(voice_id).ok_or_else(|| "ERR:err_tts_invalid_voice".to_string())?;
    let _ = std::fs::create_dir_all(&dir);
    let cfg_path = dir.join("config.json");
    let model_path = dir.join("model.onnx");

    let cfg_url = format!("{HF_VOICES_BASE}/{}.onnx.json", def.rel_path);
    download_to_file(client, &cfg_url, &cfg_path, |_, _| {}).await?;
    on_progress("voice", 40);

    let model_url = format!("{HF_VOICES_BASE}/{}.onnx", def.rel_path);
    let mut last_pct: u8 = 40;
    download_to_file(client, &model_url, &model_path, |d, t| {
        if t > 0 {
            let pct = (40.0 + (d as f64 / t as f64) * 58.0).min(98.0) as u8;
            if pct >= last_pct + 2 || pct == 98 {
                last_pct = pct;
                on_progress("voice", pct);
            }
        }
    })
    .await?;

    on_progress("done", 100);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn neural_voice_ids_are_unique_and_safe() {
        let mut seen = BTreeSet::new();
        for v in NEURAL_VOICES {
            assert!(is_safe_segment(v.id), "unsafe id: {}", v.id);
            assert!(seen.insert(v.id), "duplicate id: {}", v.id);
            assert!(!v.rel_path.contains(".."));
            let url = format!("{HF_VOICES_BASE}/{}.onnx", v.rel_path);
            assert!(is_allowed_tts_url(&url), "blocked url: {url}");
        }
        assert!(NEURAL_VOICES.iter().filter(|v| v.lang == "ru").count() >= 5);
    }

    #[test]
    fn path_traversal_and_untrusted_urls_rejected() {
        assert!(!is_safe_segment("../evil"));
        assert!(!is_safe_segment("a/b"));
        assert!(!is_safe_segment("a\\b"));
        assert!(!is_safe_segment(""));
        assert!(is_safe_segment("ru_RU-dmitri-medium"));
        assert!(is_allowed_tts_url("https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.onnx"));
        assert!(is_allowed_tts_url("https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm"));
        assert!(is_allowed_tts_url("https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/ort-wasm-simd.wasm"));
        assert!(!is_allowed_tts_url("http://huggingface.co/file.onnx"));
        assert!(!is_allowed_tts_url("https://evil.example.com/model.onnx"));
    }
}
