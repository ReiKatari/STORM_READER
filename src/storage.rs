use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock, RwLock};

use image::imageops::FilterType;
use serde::{de::DeserializeOwned, Serialize};
use sha2::{Digest, Sha256};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::models::{AnnotationRecord, AppSettings, BookRecord, CollectionRecord, ReadingStats};

static DATA_DIR_OVERRIDE: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();
static PRIVATE_DIR_OVERRIDE: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();
static OS_LANG_OVERRIDE: OnceLock<RwLock<Option<String>>> = OnceLock::new();
static STORAGE_IO_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

pub fn io_lock() -> &'static Mutex<()> {
    STORAGE_IO_LOCK.get_or_init(|| Mutex::new(()))
}

pub fn file_mtime_millis(path: &Path) -> Option<i64> {
    let meta = fs::metadata(path).ok()?;
    let mod_t = meta.modified().ok()?;
    let dur = mod_t.duration_since(std::time::UNIX_EPOCH).ok()?;
    Some(dur.as_millis() as i64)
}

fn append_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut os = path.as_os_str().to_os_string();
    os.push(suffix);
    PathBuf::from(os)
}

pub fn normalize_language_code(raw: &str) -> String {
    match raw.trim() {
        "auto" | "" => "auto".to_string(),
        "de" | "en" | "es" | "fr" | "it" | "pt-BR" | "vi" | "be" | "ru" | "uk" | "ur" | "ar"
        | "hi" | "bn" | "ja" | "zh" => raw.trim().to_string(),
        "pt" | "pt-PT" | "pt_BR" => "pt-BR".to_string(),
        _ => "en".to_string(),
    }
}

pub fn resolve_effective_language(raw: &str) -> String {
    let norm = normalize_language_code(raw);
    if norm == "auto" {
        detect_os_language()
    } else {
        norm
    }
}

pub fn map_win32_lang_id(lang_id: u16) -> &'static str {
    let primary = lang_id & 0x03FF;
    match primary {
        0x01 => "ar",
        0x04 => "zh",
        0x07 => "de",
        0x09 => "en",
        0x0A => "es",
        0x0C => "fr",
        0x10 => "it",
        0x11 => "ja",
        0x16 => "pt-BR",
        0x19 => "ru",
        0x20 => "ur",
        0x22 => "uk",
        0x23 => "be",
        0x2A => "vi",
        0x39 => "hi",
        0x45 => "bn",
        _ => "en",
    }
}

pub fn normalize_font_name(raw: &str) -> String {
    match raw.trim() {
        "" | "century_gothic" | "Century Gothic" => "Century Gothic".to_string(),
        "inter" | "Inter" | "Inter Variable" => "Inter".to_string(),
        "jakarta" | "Plus Jakarta Sans" => "Plus Jakarta Sans".to_string(),
        "geist" | "Geist" | "Geist Sans" => "Geist".to_string(),
        "manrope" | "Manrope" => "Manrope".to_string(),
        "outfit" | "Outfit" => "Outfit".to_string(),
        "montserrat" | "Montserrat" => "Montserrat".to_string(),
        "rubik" | "Rubik" => "Rubik".to_string(),
        "orbitron" | "rajdhani" | "Rajdhani" => "Rajdhani".to_string(),
        "jetbrains" | "JetBrains Mono" => "JetBrains Mono".to_string(),
        "cascadia" | "Cascadia Code" => "Cascadia Code".to_string(),
        other => other.to_string(),
    }
}

pub fn set_data_dir_override(path: PathBuf) {
    let lock = DATA_DIR_OVERRIDE.get_or_init(|| RwLock::new(None));
    if let Ok(mut g) = lock.write() {
        *g = Some(path);
    }
}

#[cfg(test)]
pub fn test_data_dir_lock() -> std::sync::MutexGuard<'static, ()> {
    static TEST_DATA_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    TEST_DATA_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

#[cfg(test)]
pub fn clear_data_dir_override() {
    if let Some(lock) = DATA_DIR_OVERRIDE.get() {
        if let Ok(mut g) = lock.write() {
            *g = None;
        }
    }
}

pub fn set_private_dir_override(path: PathBuf) {
    let lock = PRIVATE_DIR_OVERRIDE.get_or_init(|| RwLock::new(None));
    if let Ok(mut g) = lock.write() {
        *g = Some(path);
    }
}

pub fn set_os_language_override(lang: String) {
    let lock = OS_LANG_OVERRIDE.get_or_init(|| RwLock::new(None));
    if let Ok(mut g) = lock.write() {
        *g = Some(lang);
    }
}

pub fn detect_os_language() -> String {
    if let Some(lock) = OS_LANG_OVERRIDE.get() {
        if let Ok(g) = lock.read() {
            if let Some(ref lang) = *g {
                if !lang.trim().is_empty() {
                    return lang.clone();
                }
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Globalization::{GetSystemDefaultUILanguage, GetUserDefaultUILanguage};
        let user_lang = unsafe { GetUserDefaultUILanguage() };
        let lang_id = if user_lang != 0 {
            user_lang
        } else {
            unsafe { GetSystemDefaultUILanguage() }
        };
        return map_win32_lang_id(lang_id).to_string();
    }
    #[cfg(not(target_os = "windows"))]
    {
        "en".to_string()
    }
}

pub fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

pub fn is_portable() -> bool {
    exe_dir().join(".portable").exists()
}

pub fn data_dir() -> PathBuf {
    if let Some(lock) = DATA_DIR_OVERRIDE.get() {
        if let Ok(g) = lock.read() {
            if let Some(ref p) = *g {
                let _ = fs::create_dir_all(p);
                return p.clone();
            }
        }
    }
    #[cfg(test)]
    {
        let dir = std::env::temp_dir().join(format!(
            "storm_reader_test_default_{}",
            std::process::id()
        ));
        let _ = fs::create_dir_all(&dir);
        dir
    }
    #[cfg(not(test))]
    {
        let dir = if is_portable() {
            exe_dir().join("data")
        } else if let Ok(appdata) = std::env::var("APPDATA") {
            PathBuf::from(appdata).join("STORM READER")
        } else {
            exe_dir().join("data")
        };
        let _ = fs::create_dir_all(&dir);
        dir
    }
}

pub fn private_dir() -> PathBuf {
    if let Some(lock) = PRIVATE_DIR_OVERRIDE.get() {
        if let Ok(g) = lock.read() {
            if let Some(ref p) = *g {
                let _ = fs::create_dir_all(p);
                return p.clone();
            }
        }
    }
    data_dir()
}

pub fn books_dir() -> PathBuf {
    let d = data_dir().join("books");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn exports_dir() -> PathBuf {
    let d = data_dir().join("exports");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn covers_dir() -> PathBuf {
    let d = data_dir().join("covers");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn webview_data_dir() -> PathBuf {
    let d = data_dir().join("webview_data");
    let _ = fs::create_dir_all(&d);
    d
}

#[allow(dead_code)]
pub fn backups_dir() -> PathBuf {
    let d = data_dir().join("backups");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn runtime_port_path() -> PathBuf {
    data_dir().join("runtime_port.txt")
}

pub fn fallback_runtime_port_path() -> PathBuf {
    std::env::temp_dir().join("storm_reader_instance.txt")
}

pub fn parse_runtime_endpoint(raw: &str) -> Option<(u16, String, u32, isize)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let parts: Vec<&str> = trimmed.split(':').collect();
    match parts.as_slice() {
        [p] => {
            let port = p.parse::<u16>().ok()?;
            Some((port, String::new(), 0, 0))
        }
        [p, tok] => {
            let port = p.parse::<u16>().ok()?;
            Some((port, (*tok).to_string(), 0, 0))
        }
        [p, tok, pid_s, hwnd_s] => {
            let port = p.parse::<u16>().ok()?;
            let pid = pid_s.parse::<u32>().unwrap_or(0);
            let hwnd = hwnd_s.parse::<isize>().unwrap_or(0);
            Some((port, (*tok).to_string(), pid, hwnd))
        }
        _ => {
            let port = parts[0].parse::<u16>().ok()?;
            Some((port, parts[1].to_string(), 0, 0))
        }
    }
}

pub fn write_runtime_endpoint_full(port: u16, token: &str, pid: u32, hwnd: isize) {
    let payload = format!("{port}:{token}:{pid}:{hwnd}");
    let primary = runtime_port_path();
    let _ = write_atomic_bytes(&primary, payload.as_bytes());
    // Never write session_token into shared %TEMP%; purge any legacy file
    let _ = fs::remove_file(fallback_runtime_port_path());
}

pub fn write_runtime_endpoint(port: u16, token: &str) {
    write_runtime_endpoint_full(port, token, std::process::id(), 0);
}

pub fn read_runtime_endpoint_full() -> Option<(u16, String, u32, isize)> {
    if let Ok(raw) = fs::read_to_string(runtime_port_path()) {
        if let Some(parsed) = parse_runtime_endpoint(&raw) {
            return Some(parsed);
        }
    }
    None
}

pub fn read_runtime_endpoint() -> Option<(u16, String)> {
    read_runtime_endpoint_full().map(|(p, t, _, _)| (p, t))
}

pub fn clear_runtime_port() {
    let _ = fs::remove_file(runtime_port_path());
    let _ = fs::remove_file(fallback_runtime_port_path());
}

static ATOMIC_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

pub fn write_atomic_bytes(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create dir: {e}"))?;
    }
    let seq = ATOMIC_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = append_suffix(path, &format!(".tmp.{}.{seq}", std::process::id()));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("Create tmp failed: {e}"))?;
        f.write_all(data)
            .map_err(|e| format!("Write tmp failed: {e}"))?;
        f.flush().map_err(|e| format!("Flush tmp failed: {e}"))?;
        let _ = f.sync_all();
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::{
            GetLastError, ERROR_ACCESS_DENIED, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION,
        };
        use windows_sys::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };
        let src_w: Vec<u16> = tmp.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
        let dst_w: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
        const BACKOFF_MS: [u64; 6] = [15, 30, 60, 100, 150, 220];
        let mut last_err = 0u32;
        for attempt in 0..=BACKOFF_MS.len() {
            let ok = unsafe {
                MoveFileExW(
                    src_w.as_ptr(),
                    dst_w.as_ptr(),
                    MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
                )
            };
            if ok != 0 {
                return Ok(());
            }
            last_err = unsafe { GetLastError() };
            let retryable = matches!(
                last_err,
                ERROR_ACCESS_DENIED | ERROR_SHARING_VIOLATION | ERROR_LOCK_VIOLATION
            );
            if retryable && attempt < BACKOFF_MS.len() {
                std::thread::sleep(std::time::Duration::from_millis(BACKOFF_MS[attempt]));
                continue;
            }
            break;
        }
        let _ = fs::remove_file(&tmp);
        let msg = format!(
            "MoveFileExW failed for {} with error {last_err}",
            path.display()
        );
        eprintln!("[STORM storage] {msg}");
        return Err(msg);
    }
    #[cfg(not(target_os = "windows"))]
    {
        fs::rename(&tmp, path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            let msg = format!("Rename tmp failed for {}: {e}", path.display());
            eprintln!("[STORM storage] {msg}");
            msg
        })
    }
}

pub fn load_json_or_default<T: DeserializeOwned + Default>(path: &Path) -> T {
    let Ok(bytes) = fs::read(path) else {
        return T::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

pub fn save_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| format!("JSON serialize error: {e}"))?;
    write_atomic_bytes(path, &bytes)
}

pub fn settings_path() -> PathBuf {
    data_dir().join("settings.json")
}
pub fn library_path() -> PathBuf {
    data_dir().join("library.json")
}
pub fn collections_path() -> PathBuf {
    data_dir().join("collections.json")
}
pub fn annotations_path() -> PathBuf {
    data_dir().join("annotations.json")
}
pub fn stats_path() -> PathBuf {
    data_dir().join("stats.json")
}
pub fn sketches_dir() -> PathBuf {
    let d = data_dir().join("sketches");
    let _ = fs::create_dir_all(&d);
    d
}
pub fn sanitize_book_id_filename(book_id: &str) -> String {
    let s: String = book_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(120)
        .collect();
    if s.is_empty() {
        "book".to_string()
    } else {
        s
    }
}
pub fn sketch_path_for(book_id: &str) -> PathBuf {
    sketches_dir().join(format!("{}.json", sanitize_book_id_filename(book_id)))
}
pub fn load_book_sketches_in_dir(root_dir: &Path, book_id: &str) -> String {
    let p = root_dir
        .join("sketches")
        .join(format!("{}.json", sanitize_book_id_filename(book_id)));
    match fs::read_to_string(&p) {
        Ok(s) if !s.trim().is_empty() => s,
        _ => "{}".to_string(),
    }
}
pub fn save_book_sketches_in_dir(root_dir: &Path, book_id: &str, raw_json: &[u8]) -> Result<(), String> {
    const MAX_SKETCH_BYTES: usize = 8 * 1024 * 1024;
    if raw_json.len() > MAX_SKETCH_BYTES {
        return Err("Sketch payload exceeds 8 MB limit".to_string());
    }
    let _: serde_json::Value =
        serde_json::from_slice(raw_json).map_err(|e| format!("Invalid sketch JSON: {e}"))?;
    let dir = root_dir.join("sketches");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let target = dir.join(format!("{}.json", sanitize_book_id_filename(book_id)));
    write_atomic_bytes(&target, raw_json)
}
pub fn load_book_sketches(book_id: &str) -> String {
    load_book_sketches_in_dir(&data_dir(), book_id)
}
pub fn save_book_sketches(book_id: &str, raw_json: &[u8]) -> Result<(), String> {
    save_book_sketches_in_dir(&data_dir(), book_id, raw_json)
}
pub fn selfpub_session_path() -> PathBuf {
    private_dir().join("selfpub_session.json")
}

pub fn load_selfpub_session_raw() -> Option<String> {
    let p = selfpub_session_path();
    let enc = fs::read_to_string(p).ok()?;
    let trimmed = enc.trim();
    if trimmed.is_empty() {
        return None;
    }
    dpapi_decrypt(trimmed).ok()
}

pub fn save_selfpub_session_raw(plain_json: &str) -> Result<(), String> {
    let enc = dpapi_encrypt(plain_json)?;
    write_atomic_bytes(&selfpub_session_path(), enc.as_bytes())
}

pub fn delete_selfpub_session() {
    let _ = fs::remove_file(selfpub_session_path());
}

pub fn dpapi_encrypt(plain: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use base64::engine::general_purpose::STANDARD as B64;
        use base64::Engine;
        use std::ptr;
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::Security::Cryptography::{
            CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        };

        if plain.is_empty() {
            return Ok(String::new());
        }
        let mut bytes = plain.as_bytes().to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: bytes.len() as u32,
            pbData: bytes.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            return Err("DPAPI CryptProtectData failed".to_string());
        }
        let encoded = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let s = B64.encode(slice);
            LocalFree(out_blob.pbData as _);
            s
        };
        return Ok(encoded);
    }
    #[cfg(not(target_os = "windows"))]
    {
        use base64::engine::general_purpose::STANDARD as B64;
        use base64::Engine;
        use rand::Rng;

        if plain.is_empty() {
            return Ok(String::new());
        }
        let key = load_or_create_private_key()?;
        let mut nonce = [0u8; 16];
        rand::rng().fill(&mut nonce);
        let cipher = sha256_ctr_xor(&key, &nonce, plain.as_bytes());
        let tag = hmac_sha256(&key, &[nonce.as_slice(), cipher.as_slice()]);
        let mut out = Vec::with_capacity(1 + 16 + 32 + cipher.len());
        out.push(0x01);
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&tag);
        out.extend_from_slice(&cipher);
        Ok(B64.encode(&out))
    }
}

#[cfg(not(target_os = "windows"))]
fn load_or_create_private_key() -> Result<[u8; 32], String> {
    use rand::Rng;
    let kp = private_dir().join(".session_key");
    if let Ok(bytes) = fs::read(&kp) {
        if bytes.len() == 32 {
            let mut key = [0u8; 32];
            key.copy_from_slice(&bytes);
            return Ok(key);
        }
    }
    let mut key = [0u8; 32];
    rand::rng().fill(&mut key);
    write_atomic_bytes(&kp, &key)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&kp, fs::Permissions::from_mode(0o600));
    }
    Ok(key)
}

#[cfg(not(target_os = "windows"))]
fn sha256_ctr_xor(key: &[u8; 32], nonce: &[u8; 16], data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len());
    let mut counter: u64 = 0;
    for chunk in data.chunks(32) {
        let mut h = Sha256::new();
        h.update(b"STORM_ENC_V1");
        h.update(key);
        h.update(nonce);
        h.update(counter.to_le_bytes());
        let stream = h.finalize();
        for (i, b) in chunk.iter().enumerate() {
            out.push(b ^ stream[i]);
        }
        counter += 1;
    }
    out
}

#[cfg(not(target_os = "windows"))]
fn hmac_sha256(key: &[u8; 32], parts: &[&[u8]]) -> [u8; 32] {
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for (i, &kb) in key.iter().enumerate() {
        ipad[i] ^= kb;
        opad[i] ^= kb;
    }
    let mut inner = Sha256::new();
    inner.update(ipad);
    for p in parts {
        inner.update(p);
    }
    let ih = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(ih);
    let mut tag = [0u8; 32];
    tag.copy_from_slice(&outer.finalize());
    tag
}

#[cfg(not(target_os = "windows"))]
fn ct_eq_bytes(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut d = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        d |= x ^ y;
    }
    d == 0
}

pub fn dpapi_decrypt(encoded: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use base64::engine::general_purpose::STANDARD as B64;
        use base64::Engine;
        use std::ptr;
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::Security::Cryptography::{
            CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        };

        if encoded.trim().is_empty() {
            return Ok(String::new());
        }
        let mut cipher = B64
            .decode(encoded.trim())
            .map_err(|e| format!("Base64 decode failed: {e}"))?;
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: cipher.len() as u32,
            pbData: cipher.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            return Err("DPAPI CryptUnprotectData failed".to_string());
        }
        let res = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let s = String::from_utf8(slice.to_vec())
                .map_err(|e| format!("UTF-8 decode failed: {e}"));
            LocalFree(out_blob.pbData as _);
            s
        };
        return res;
    }
    #[cfg(not(target_os = "windows"))]
    {
        use base64::engine::general_purpose::STANDARD as B64;
        use base64::Engine;
        if encoded.trim().is_empty() {
            return Ok(String::new());
        }
        let raw = B64
            .decode(encoded.trim())
            .map_err(|e| format!("Base64 decode failed: {e}"))?;
        if raw.len() < 49 || raw[0] != 0x01 {
            return Err("Invalid encrypted session format".to_string());
        }
        let key = load_or_create_private_key()?;
        let mut nonce = [0u8; 16];
        nonce.copy_from_slice(&raw[1..17]);
        let tag = &raw[17..49];
        let cipher = &raw[49..];
        let expected = hmac_sha256(&key, &[nonce.as_slice(), cipher]);
        if !ct_eq_bytes(tag, &expected) {
            return Err("Encrypted session authentication failed".to_string());
        }
        let plain = sha256_ctr_xor(&key, &nonce, cipher);
        String::from_utf8(plain).map_err(|e| format!("UTF-8 decode failed: {e}"))
    }
}

fn quarantine_corrupt_file(path: &Path, stem: &str) -> Option<PathBuf> {
    let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let dst = path.with_file_name(format!("{stem}.corrupt.{ts}.json"));
    if fs::rename(path, &dst).is_ok() {
        Some(dst)
    } else {
        None
    }
}

pub fn current_device_id() -> String {
    #[cfg(target_os = "android")]
    {
        return "android-local".to_string();
    }
    #[cfg(not(target_os = "android"))]
    {
        let raw = std::env::var("COMPUTERNAME")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "desktop-local".to_string());
        let clean: String = raw
            .trim()
            .chars()
            .map(|c| {
                let lc = c.to_ascii_lowercase();
                if lc.is_ascii_alphanumeric() || lc == '-' || lc == '_' {
                    lc
                } else {
                    '-'
                }
            })
            .collect();
        let trimmed = clean.trim_matches('-').to_string();
        if trimmed.is_empty() {
            "desktop-local".to_string()
        } else {
            trimmed
        }
    }
}

pub fn sync_device_watch_folders_on_load(s: &mut AppSettings) -> bool {
    let dev = current_device_id();
    if let Some(dev_list) = s.device_watch_folders.get(&dev).cloned() {
        if s.watch_folders != dev_list {
            s.watch_folders = dev_list;
            return true;
        }
        return false;
    }
    if !s.device_watch_folders.is_empty() {
        // Settings came from another device; do not inherit foreign watch folders
        let had_active = !s.watch_folders.is_empty();
        s.watch_folders.clear();
        s.device_watch_folders.insert(dev, Vec::new());
        return had_active || true;
    }
    if !s.watch_folders.is_empty() {
        let filtered: Vec<crate::models::WatchFolder> = s
            .watch_folders
            .iter()
            .filter(|wf| Path::new(&wf.path).is_dir())
            .cloned()
            .collect();
        s.watch_folders = filtered.clone();
        s.device_watch_folders.insert(dev, filtered);
        return true;
    }
    false
}

pub fn normalize_loaded_settings(parsed: &mut AppSettings) -> bool {
    let mut changed = false;
    let norm_lang = normalize_language_code(&parsed.language);
    if parsed.language != norm_lang {
        parsed.language = norm_lang;
        changed = true;
    }
    let norm_font = normalize_font_name(&parsed.font);
    if parsed.font != norm_font {
        parsed.font = norm_font;
        changed = true;
    }
    if !parsed.font_default_v2_migrated {
        if parsed.font.trim().is_empty() || parsed.font == "Inter" {
            parsed.font = "Century Gothic".to_string();
        }
        parsed.font_default_v2_migrated = true;
        changed = true;
    }
    for placement in parsed.sanctuary.shelf_placements.values_mut() {
        if !placement.x_norm.is_finite() {
            placement.x_norm = 0.0;
            changed = true;
        }
        if !placement.z_off.is_finite() {
            placement.z_off = 0.0;
            changed = true;
        }
        if !placement.yaw.is_finite() {
            placement.yaw = 0.0;
            changed = true;
        }
        if !placement.pitch.is_finite() {
            placement.pitch = 0.0;
            changed = true;
        }
        if !placement.roll.is_finite() {
            placement.roll = 0.0;
            changed = true;
        }
        if !placement.stack_y.is_finite() {
            placement.stack_y = 0.0;
            changed = true;
        }
        if placement.pose.trim().is_empty() {
            placement.pose = "stand".to_string();
            changed = true;
        }
    }
    let prev_pm = parsed.sanctuary.parrot_memory.clone();
    crate::models::sanitize_parrot_memory(&mut parsed.sanctuary.parrot_memory);
    if parsed.sanctuary.parrot_memory != prev_pm {
        changed = true;
    }
    let clamped_blur = parsed.glass_blur.min(28);
    if parsed.glass_blur != clamped_blur {
        parsed.glass_blur = clamped_blur;
        changed = true;
    }
    let norm_pack = crate::models::normalize_icon_pack(&parsed.icon_pack);
    if parsed.icon_pack != norm_pack {
        parsed.icon_pack = norm_pack;
        changed = true;
    }
    changed
}

fn load_settings_in_dir(dir: &Path) -> AppSettings {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = dir.join("settings.json");
    let tmp = append_suffix(&path, ".tmp");
    let bak = append_suffix(&path, ".bak");

    if let Ok(bytes) = fs::read(&path) {
        if let Ok(mut parsed) = serde_json::from_slice::<AppSettings>(&bytes) {
            let norm_changed = normalize_loaded_settings(&mut parsed);
            let dev_changed = sync_device_watch_folders_on_load(&mut parsed);
            if norm_changed || dev_changed {
                let _ = save_json(&path, &parsed);
            }
            if !bak.exists() {
                let _ = save_json(&bak, &parsed);
            }
            return parsed;
        }
    }

    let existed_corrupt = path.exists();
    if existed_corrupt {
        let _ = quarantine_corrupt_file(&path, "settings");
    }

    for candidate in [&tmp, &bak] {
        if let Ok(bytes) = fs::read(candidate) {
            if let Ok(mut parsed) = serde_json::from_slice::<AppSettings>(&bytes) {
                normalize_loaded_settings(&mut parsed);
                sync_device_watch_folders_on_load(&mut parsed);
                let _ = save_json(&path, &parsed);
                return parsed;
            }
        }
    }

    let def = AppSettings::default();
    let _ = save_json(&path, &def);
    let _ = save_json(&bak, &def);
    def
}

const VALID_ECOSYSTEM_THEMES: [&str; 18] = [
    "day",
    "night",
    "midnight",
    "dream",
    "elements",
    "gothic",
    "energy",
    "blade",
    "electro",
    "fantasy",
    "cyberpunk_2077",
    "warhammer_40k",
    "city",
    "dark",
    "cyberpunk",
    "warhammer",
    "elemental",
    "storm",
];

pub fn ecosystem_profile_path() -> PathBuf {
    #[cfg(test)]
    {
        data_dir().join("ecosystem_profile.json")
    }
    #[cfg(not(test))]
    {
        // Keep --self-test and --startup-smoke-test strictly isolated when DATA_DIR_OVERRIDE is active
        if DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone())
            .is_some()
        {
            return data_dir().join("ecosystem_profile.json");
        }
        #[cfg(target_os = "windows")]
        {
            if let Ok(appdata) = std::env::var("APPDATA") {
                let p = PathBuf::from(appdata).join("STORM");
                if fs::create_dir_all(&p).is_ok() {
                    return p.join("ecosystem_profile.json");
                }
            }
            return data_dir().join("ecosystem_profile.json");
        }
        #[cfg(target_os = "android")]
        {
            let shared = PathBuf::from("/storage/emulated/0/STORM");
            if shared.is_dir() || fs::create_dir_all(&shared).is_ok() {
                return shared.join("ecosystem_profile.json");
            }
            return data_dir().join("ecosystem_profile.json");
        }
        #[cfg(not(any(target_os = "windows", target_os = "android")))]
        {
            data_dir().join("ecosystem_profile.json")
        }
    }
}

pub fn apply_ecosystem_profile_to_settings(s: &mut AppSettings) -> bool {
    if !s.sync_ecosystem_profile {
        return false;
    }
    let path = ecosystem_profile_path();
    let Ok(bytes) = fs::read(&path) else {
        // Strictly read-only (DEF-013): never auto-create ecosystem_profile.json on load.
        return false;
    };
    let Ok(prof) = serde_json::from_slice::<crate::models::EcosystemProfile>(&bytes) else {
        return false;
    };
    let cs = prof.change_source.trim();
    let is_explicit_user = cs.eq_ignore_ascii_case("user_appearance");
    let is_valid_legacy = cs.is_empty()
        && prof
            .source_app
            .trim()
            .to_ascii_uppercase()
            .starts_with("STORM");
    if !is_explicit_user && !is_valid_legacy {
        return false;
    }

    let mut changed = false;
    let th_raw = prof.theme.trim().to_ascii_lowercase();
    if VALID_ECOSYSTEM_THEMES.contains(&th_raw.as_str()) {
        let th = crate::models::normalize_theme_name(&th_raw);
        if s.theme != th {
            s.theme = th;
            changed = true;
        }
    }
    let acc = prof.accent.trim();
    if acc.len() == 7 && acc.starts_with('#') && acc[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        let acc_lo = acc.to_ascii_lowercase();
        if s.accent.to_ascii_lowercase() != acc_lo {
            s.accent = acc_lo;
            changed = true;
        }
    }
    if !prof.font.trim().is_empty() {
        let norm_f = normalize_font_name(&prof.font);
        if s.font != norm_f {
            s.font = norm_f;
            changed = true;
        }
    }
    if !prof.language.trim().is_empty() {
        let norm_l = normalize_language_code(&prof.language);
        if s.language != norm_l {
            s.language = norm_l;
            changed = true;
        }
    }
    let resolved_scale = if prof.ui_scale == 0.0 || (0.70..=2.10).contains(&prof.ui_scale) {
        if prof.ui_scale > 0.0 {
            Some(prof.ui_scale)
        } else if prof.scale.trim().eq_ignore_ascii_case("auto") {
            Some(0.0)
        } else if let Ok(v) = prof.scale.trim().trim_end_matches('%').parse::<f64>() {
            let scaled = if v > 10.0 { v / 100.0 } else { v };
            if (0.70..=2.10).contains(&scaled) {
                Some(scaled)
            } else {
                None
            }
        } else {
            None
        }
    } else {
        None
    };
    if let Some(sc) = resolved_scale {
        if (s.ui_scale - sc).abs() > 0.005 {
            s.ui_scale = sc;
            changed = true;
        }
    }
    if is_explicit_user {
        if s.reduced_motion != prof.reduced_motion {
            s.reduced_motion = prof.reduced_motion;
            changed = true;
        }
        let ns = prof.nav_structure.trim().to_ascii_lowercase();
        if matches!(ns.as_str(), "s1" | "s2" | "s3" | "s4" | "s5") && s.nav_structure != ns {
            s.nav_structure = ns;
            changed = true;
        }
        let ip_raw = prof.icon_pack.trim();
        if !ip_raw.is_empty() {
            let ip = crate::models::normalize_icon_pack(ip_raw);
            if s.icon_pack != ip {
                s.icon_pack = ip;
                changed = true;
            }
        }
        let lv = prof.layout_view.trim().to_ascii_lowercase();
        if !lv.is_empty() && s.layout_view != lv {
            s.layout_view = lv;
            changed = true;
        }
        if s.icon_only_nav != prof.icon_only_nav {
            s.icon_only_nav = prof.icon_only_nav;
            changed = true;
        }
        if let Some(gb) = prof.glass_blur {
            let clamped = gb.min(28);
            if s.glass_blur != clamped {
                s.glass_blur = clamped;
                changed = true;
            }
        }
        if let Some(ge) = prof.glass_enabled {
            if s.glass_enabled != ge {
                s.glass_enabled = ge;
                changed = true;
            }
        }
        if let Some(dg) = prof.dot_grid_enabled {
            if s.dot_grid_enabled != dg {
                s.dot_grid_enabled = dg;
                changed = true;
            }
        }
    }
    changed
}

pub fn save_ecosystem_profile_from_user_action(s: &AppSettings) -> Result<(), String> {
    if !s.sync_ecosystem_profile {
        return Ok(());
    }
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = ecosystem_profile_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let mut obj = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default();
    let prev_rev = obj
        .get("appearance_rev")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let now_iso = chrono::Utc::now().to_rfc3339();
    let scale_str = if s.ui_scale <= 0.01 {
        "auto".to_string()
    } else {
        format!("{}", (s.ui_scale * 100.0).round() as i64)
    };
    obj.insert(
        "theme".to_string(),
        serde_json::json!(crate::models::normalize_theme_name(&s.theme)),
    );
    obj.insert("accent".to_string(), serde_json::json!(s.accent.to_ascii_lowercase()));
    obj.insert("font".to_string(), serde_json::json!(normalize_font_name(&s.font)));
    obj.insert(
        "language".to_string(),
        serde_json::json!(normalize_language_code(&s.language)),
    );
    obj.insert("scale".to_string(), serde_json::json!(scale_str));
    obj.insert("ui_scale".to_string(), serde_json::json!(s.ui_scale));
    obj.insert("reduced_motion".to_string(), serde_json::json!(s.reduced_motion));
    obj.insert("nav_structure".to_string(), serde_json::json!(s.nav_structure));
    obj.insert("icon_pack".to_string(), serde_json::json!(s.icon_pack));
    obj.insert("layout_view".to_string(), serde_json::json!(s.layout_view));
    obj.insert("icon_only_nav".to_string(), serde_json::json!(s.icon_only_nav));
    obj.insert("glass_blur".to_string(), serde_json::json!(s.glass_blur.min(28)));
    obj.insert("glass_enabled".to_string(), serde_json::json!(s.glass_enabled));
    obj.insert("dot_grid_enabled".to_string(), serde_json::json!(s.dot_grid_enabled));
    obj.insert("design_system".to_string(), serde_json::json!("STORM PRISM"));
    obj.insert("design_system_version".to_string(), serde_json::json!("5.0.0"));
    obj.insert("change_source".to_string(), serde_json::json!("user_appearance"));
    obj.insert(
        "appearance_rev".to_string(),
        serde_json::json!(prev_rev.saturating_add(1)),
    );
    obj.insert("appearance_changed_at".to_string(), serde_json::json!(now_iso));
    obj.insert("source_app".to_string(), serde_json::json!("STORM READER"));
    obj.insert("updated_by".to_string(), serde_json::json!("STORM READER"));
    obj.insert("updated_at".to_string(), serde_json::json!(now_iso));
    let bytes = serde_json::to_vec_pretty(&serde_json::Value::Object(obj)).map_err(|e| e.to_string())?;
    write_atomic_bytes(&path, &bytes)
}

fn save_settings_in_dir_locked(dir: &Path, s: &AppSettings) -> Result<(), String> {
    let path = dir.join("settings.json");
    let bak = append_suffix(&path, ".bak");
    if let Ok(existing_bytes) = fs::read(&path) {
        if serde_json::from_slice::<AppSettings>(&existing_bytes).is_ok() {
            let _ = write_atomic_bytes(&bak, &existing_bytes);
        }
    }
    let mut to_save = s.clone();
    to_save
        .device_watch_folders
        .insert(current_device_id(), to_save.watch_folders.clone());
    save_json(&path, &to_save)?;
    if !bak.exists() {
        let _ = save_json(&bak, &to_save);
    }
    Ok(())
}

fn save_settings_in_dir(dir: &Path, s: &AppSettings) -> Result<(), String> {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    save_settings_in_dir_locked(dir, s)
}

pub fn load_settings() -> AppSettings {
    let dir = data_dir();
    let mut s = load_settings_in_dir(&dir);
    if apply_ecosystem_profile_to_settings(&mut s) {
        let _ = save_settings_in_dir(&dir, &s);
    }
    s
}

pub fn save_settings(s: &AppSettings) -> Result<(), String> {
    // DEF-013: save_settings NEVER touches ecosystem_profile.json
    save_settings_in_dir(&data_dir(), s)
}

pub fn save_settings_if_latest(
    s: &AppSettings,
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    if seq_counter.load(Ordering::Acquire) != expected_seq {
        return Ok(false);
    }
    save_settings_in_dir_locked(&data_dir(), s)?;
    Ok(true)
}

pub fn load_json_with_backup<T: DeserializeOwned + Serialize + Default>(path: &Path, stem: &str) -> T {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    let bak = append_suffix(path, ".bak");
    let bak2 = append_suffix(path, ".bak2");
    if let Ok(bytes) = fs::read(path) {
        if let Ok(parsed) = serde_json::from_slice::<T>(&bytes) {
            if !bak.exists() {
                let _ = write_atomic_bytes(&bak, &bytes);
            }
            if !bak2.exists() {
                let _ = write_atomic_bytes(&bak2, &bytes);
            }
            return parsed;
        }
    }
    if path.exists() {
        let _ = quarantine_corrupt_file(path, stem);
    }
    for candidate in [&bak, &bak2] {
        if let Ok(bytes) = fs::read(candidate) {
            if let Ok(parsed) = serde_json::from_slice::<T>(&bytes) {
                let _ = write_atomic_bytes(path, &bytes);
                if candidate == &bak2 {
                    let _ = write_atomic_bytes(&bak, &bytes);
                }
                return parsed;
            }
        }
    }
    T::default()
}

fn save_json_with_backup_locked<T: Serialize + DeserializeOwned>(
    path: &Path,
    value: &T,
) -> Result<(), String> {
    let bak = append_suffix(path, ".bak");
    let bak2 = append_suffix(path, ".bak2");
    if let Ok(existing) = fs::read(path) {
        if serde_json::from_slice::<T>(&existing).is_ok() {
            if let Ok(prev_bak) = fs::read(&bak) {
                if serde_json::from_slice::<T>(&prev_bak).is_ok() {
                    let _ = write_atomic_bytes(&bak2, &prev_bak);
                }
            }
            let _ = write_atomic_bytes(&bak, &existing);
        }
    }
    save_json(path, value)?;
    if !bak.exists() {
        let _ = save_json(&bak, value);
    }
    if !bak2.exists() {
        let _ = save_json(&bak2, value);
    }
    Ok(())
}

pub fn save_json_with_backup<T: Serialize + DeserializeOwned>(path: &Path, value: &T) -> Result<(), String> {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    save_json_with_backup_locked(path, value)
}

pub fn save_json_with_backup_if_latest<T: Serialize + DeserializeOwned>(
    path: &Path,
    value: &T,
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    if seq_counter.load(Ordering::Acquire) != expected_seq {
        return Ok(false);
    }
    save_json_with_backup_locked(path, value)?;
    Ok(true)
}

pub static BOOKS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);

pub fn next_books_save_seq() -> u64 {
    BOOKS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel) + 1
}

pub fn load_books() -> Vec<BookRecord> {
    load_json_with_backup(&library_path(), "library")
}

pub fn save_books(books: &[BookRecord]) -> Result<(), String> {
    BOOKS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel);
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    save_json_with_backup_locked::<Vec<BookRecord>>(&library_path(), &books.to_vec())
}

pub fn save_books_if_latest(
    books: &[BookRecord],
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    let _guard = io_lock().lock().unwrap_or_else(|e| e.into_inner());
    if seq_counter.load(Ordering::Acquire) != expected_seq {
        return Ok(false);
    }
    save_json_with_backup_locked::<Vec<BookRecord>>(&library_path(), &books.to_vec())?;
    Ok(true)
}

pub fn load_collections() -> Vec<CollectionRecord> {
    load_json_with_backup(&collections_path(), "collections")
}

pub fn save_collections(cols: &[CollectionRecord]) -> Result<(), String> {
    save_json_with_backup::<Vec<CollectionRecord>>(&collections_path(), &cols.to_vec())
}

pub fn save_collections_if_latest(
    cols: &[CollectionRecord],
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    save_json_with_backup_if_latest::<Vec<CollectionRecord>>(
        &collections_path(),
        &cols.to_vec(),
        seq_counter,
        expected_seq,
    )
}

pub fn load_annotations() -> Vec<AnnotationRecord> {
    load_json_with_backup(&annotations_path(), "annotations")
}

pub fn save_annotations(ann: &[AnnotationRecord]) -> Result<(), String> {
    save_json_with_backup::<Vec<AnnotationRecord>>(&annotations_path(), &ann.to_vec())
}

pub fn save_annotations_if_latest(
    ann: &[AnnotationRecord],
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    save_json_with_backup_if_latest::<Vec<AnnotationRecord>>(
        &annotations_path(),
        &ann.to_vec(),
        seq_counter,
        expected_seq,
    )
}

pub fn load_stats() -> ReadingStats {
    load_json_with_backup(&stats_path(), "stats")
}

pub fn save_stats(stats: &ReadingStats) -> Result<(), String> {
    save_json_with_backup(&stats_path(), stats)
}

pub fn save_stats_if_latest(
    stats: &ReadingStats,
    seq_counter: &AtomicU64,
    expected_seq: u64,
) -> Result<bool, String> {
    save_json_with_backup_if_latest(&stats_path(), stats, seq_counter, expected_seq)
}

pub fn cover_path_for(book_id: &str) -> PathBuf {
    let safe: String = book_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    covers_dir().join(format!("{safe}.png"))
}

pub fn save_cover_thumbnail(book_id: &str, raw_bytes: &[u8]) -> Result<PathBuf, String> {
    let img = image::load_from_memory(raw_bytes).map_err(|e| format!("Invalid cover image: {e}"))?;
    let max_dim = img.width().max(img.height());
    let filter = if max_dim > 1200 {
        FilterType::Triangle
    } else {
        FilterType::Lanczos3
    };
    let resized = img.resize(360, 540, filter);
    let out = cover_path_for(book_id);
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let has_alpha = resized.color().has_alpha() && resized.to_rgba8().pixels().any(|p| p[3] < 250);
    let mut buf = Vec::new();
    if has_alpha {
        let mut cursor = std::io::Cursor::new(&mut buf);
        resized
            .write_to(&mut cursor, image::ImageFormat::Png)
            .map_err(|e| format!("Encode cover PNG failed: {e}"))?;
    } else {
        let rgb = resized.to_rgb8();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 86);
        encoder
            .encode_image(&rgb)
            .map_err(|e| format!("Encode cover JPEG failed: {e}"))?;
    }
    write_atomic_bytes(&out, &buf)?;
    Ok(out)
}

fn csv_escape(s: &str) -> String {
    if s.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

pub fn export_catalog_csv(books: &[BookRecord]) -> String {
    let mut out = String::from("\u{FEFF}ID,Title,Authors,Series,SeriesIndex,Format,Status,Favorite,Rating,Progress,Pages,FileSize,Tags,FilePath\r\n");
    for b in books {
        let row = [
            csv_escape(&b.id),
            csv_escape(&b.title),
            csv_escape(&b.authors.join("; ")),
            csv_escape(b.series.as_deref().unwrap_or("")),
            b.series_index.map(|x| x.to_string()).unwrap_or_default(),
            csv_escape(&b.format),
            csv_escape(&b.status),
            if b.favorite { "1".to_string() } else { "0".to_string() },
            b.rating.to_string(),
            format!("{:.1}", (b.progress * 100.0).clamp(0.0, 100.0)),
            b.total_pages.to_string(),
            b.file_size.to_string(),
            csv_escape(&b.tags.join("; ")),
            csv_escape(&b.file_path),
        ];
        out.push_str(&row.join(","));
        out.push_str("\r\n");
    }
    out
}

pub fn export_catalog_json(books: &[BookRecord]) -> Result<String, String> {
    serde_json::to_string_pretty(books).map_err(|e| e.to_string())
}

pub fn delete_cover_thumbnail(book_id: &str) {
    let _ = fs::remove_file(cover_path_for(book_id));
}

pub fn sha256_file_fast(path: &Path) -> Result<(String, u64), String> {
    let mut file = fs::File::open(path).map_err(|e| format!("Cannot open file: {e}"))?;
    let meta = file.metadata().map_err(|e| format!("Metadata error: {e}"))?;
    let size = meta.len();
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];

    // Full hash for files <= 16 MB; sampled head + middle + tail + size for huge PDFs/CBZs
    if size <= 16 * 1024 * 1024 {
        loop {
            let n = file.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
    } else {
        use std::io::{Seek, SeekFrom};
        hasher.update(size.to_le_bytes());
        let chunk = 2 * 1024 * 1024usize;
        for pos in [0u64, size / 2, size.saturating_sub(chunk as u64)] {
            file.seek(SeekFrom::Start(pos)).map_err(|e| e.to_string())?;
            let mut rem = chunk;
            while rem > 0 {
                let to_read = rem.min(buf.len());
                let n = file.read(&mut buf[..to_read]).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
                rem -= n;
            }
        }
    }

    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        hex.push_str(&format!("{b:02x}"));
    }
    Ok((hex, size))
}

pub fn export_backup_zip(out_path: &Path, root_dir: &Path) -> Result<u64, String> {
    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = fs::File::create(out_path).map_err(|e| format!("Create backup failed: {e}"))?;
    let mut zw = ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let json_files = [
        "settings.json",
        "library.json",
        "collections.json",
        "annotations.json",
        "stats.json",
    ];
    for name in json_files {
        let p = root_dir.join(name);
        if p.exists() {
            let data = fs::read(&p).map_err(|e| e.to_string())?;
            zw.start_file(name, opts).map_err(|e| e.to_string())?;
            zw.write_all(&data).map_err(|e| e.to_string())?;
        }
    }

    let covers = root_dir.join("covers");
    if covers.is_dir() {
        if let Ok(rd) = fs::read_dir(&covers) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if let Some(fname) = p.file_name().and_then(|s| s.to_str()) {
                        let data = fs::read(&p).map_err(|e| e.to_string())?;
                        zw.start_file(format!("covers/{fname}"), opts)
                            .map_err(|e| e.to_string())?;
                        zw.write_all(&data).map_err(|e| e.to_string())?;
                    }
                }
            }
        }
    }

    let sketches = root_dir.join("sketches");
    if sketches.is_dir() {
        if let Ok(rd) = fs::read_dir(&sketches) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if let Some(fname) = p.file_name().and_then(|s| s.to_str()) {
                        if fname.ends_with(".json") {
                            let data = fs::read(&p).map_err(|e| e.to_string())?;
                            zw.start_file(format!("sketches/{fname}"), opts)
                                .map_err(|e| e.to_string())?;
                            zw.write_all(&data).map_err(|e| e.to_string())?;
                        }
                    }
                }
            }
        }
    }

    zw.finish().map_err(|e| e.to_string())?;
    let bytes = fs::metadata(out_path).map(|m| m.len()).unwrap_or(0);
    Ok(bytes)
}

pub fn updates_dir() -> PathBuf {
    let d = data_dir().join("updates");
    let _ = fs::create_dir_all(&d);
    d
}

fn is_safe_rel_path(name: &str) -> bool {
    if name.contains(':') || name.contains('\0') {
        return false;
    }
    let p = Path::new(name);
    if p.is_absolute() {
        return false;
    }
    for comp in p.components() {
        match comp {
            Component::Normal(_) => {}
            Component::CurDir => {}
            _ => return false,
        }
    }
    true
}

pub fn import_backup_zip(zip_path: &Path, root_dir: &Path) -> Result<usize, String> {
    let file = fs::File::open(zip_path).map_err(|e| format!("Open backup failed: {e}"))?;
    let mut za = ZipArchive::new(file).map_err(|e| format!("Invalid backup zip: {e}"))?;
    fs::create_dir_all(root_dir).map_err(|e| e.to_string())?;

    let dev = current_device_id();
    let prev_settings: Option<AppSettings> = fs::read(root_dir.join("settings.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<AppSettings>(&b).ok());

    let mut restored = 0usize;
    for i in 0..za.len() {
        let entry = za.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().replace('\\', "/");
        if !is_safe_rel_path(&name) {
            continue;
        }
        let allowed = matches!(
            name.as_str(),
            "settings.json"
                | "library.json"
                | "collections.json"
                | "annotations.json"
                | "stats.json"
        ) || (name.starts_with("covers/") && name.ends_with(".png"))
            || (name.starts_with("sketches/") && name.ends_with(".json"));
        if !allowed {
            continue;
        }

        let target = root_dir.join(&name);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut data = Vec::new();
        const MAX_BAK_ENTRY: u64 = 32 * 1024 * 1024;
        entry
            .take(MAX_BAK_ENTRY + 1)
            .read_to_end(&mut data)
            .map_err(|e| e.to_string())?;
        if data.len() as u64 > MAX_BAK_ENTRY {
            continue;
        }
        if name == "settings.json" {
            if let Ok(mut imported) = serde_json::from_slice::<AppSettings>(&data) {
                let mut merged_map = imported.device_watch_folders.clone();
                if let Some(ref prev) = prev_settings {
                    for (k, v) in &prev.device_watch_folders {
                        merged_map.insert(k.clone(), v.clone());
                    }
                    let local_folders = prev
                        .device_watch_folders
                        .get(&dev)
                        .cloned()
                        .unwrap_or_else(|| {
                            prev.watch_folders
                                .iter()
                                .filter(|wf| Path::new(&wf.path).is_dir())
                                .cloned()
                                .collect()
                        });
                    merged_map.insert(dev.clone(), local_folders.clone());
                    imported.watch_folders = local_folders;
                } else {
                    let local_folders = imported
                        .device_watch_folders
                        .get(&dev)
                        .map(|list| {
                            list.iter()
                                .filter(|wf| Path::new(&wf.path).is_dir())
                                .cloned()
                                .collect::<Vec<_>>()
                        })
                        .unwrap_or_else(|| {
                            if imported.device_watch_folders.is_empty() {
                                imported
                                    .watch_folders
                                    .iter()
                                    .filter(|wf| Path::new(&wf.path).is_dir())
                                    .cloned()
                                    .collect()
                            } else {
                                Vec::new()
                            }
                        });
                    merged_map.insert(dev.clone(), local_folders.clone());
                    imported.watch_folders = local_folders;
                }
                imported.device_watch_folders = merged_map;
                crate::models::sanitize_parrot_memory(&mut imported.sanctuary.parrot_memory);
                if let Ok(serialized) = serde_json::to_vec_pretty(&imported) {
                    data = serialized;
                }
            }
        }
        write_atomic_bytes(&target, &data)?;
        restored += 1;
    }
    Ok(restored)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_roundtrip_and_zip_slip_guard() {
        let tmp_root = std::env::temp_dir().join(format!("storm_reader_bak_test_{}", std::process::id()));
        let src = tmp_root.join("src");
        let dst = tmp_root.join("dst");
        let zip_file = tmp_root.join("backup.zip");
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(src.join("covers")).unwrap();

        save_json(&src.join("collections.json"), &vec![CollectionRecord {
            id: "c1".to_string(),
            name: "Sci-Fi".to_string(),
            ..Default::default()
        }]).unwrap();
        fs::write(src.join("covers/b1.png"), b"\x89PNG\r\n\x1a\n").unwrap();

        let sz = export_backup_zip(&zip_file, &src).unwrap();
        assert!(sz > 0);
        let restored = import_backup_zip(&zip_file, &dst).unwrap();
        assert_eq!(restored, 2);
        let cols: Vec<CollectionRecord> = load_json_or_default(&dst.join("collections.json"));
        assert_eq!(cols.len(), 1);
        assert_eq!(cols[0].name, "Sci-Fi");

        assert!(!is_safe_rel_path("../evil.json"));
        assert!(!is_safe_rel_path("/etc/passwd"));
        assert!(is_safe_rel_path("covers/abc.png"));

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn dpapi_roundtrip() {
        let secret = r#"{"sessionid":"abc123","email":"author@example.com"}"#;
        let enc = dpapi_encrypt(secret).unwrap();
        assert_ne!(enc, secret);
        assert!(!enc.is_empty());
        let dec = dpapi_decrypt(&enc).unwrap();
        assert_eq!(dec, secret);
    }

    #[test]
    fn language_mapping_and_font_migration() {
        assert_eq!(map_win32_lang_id(0x0419), "ru");
        assert_eq!(map_win32_lang_id(0x0407), "de");
        assert_eq!(map_win32_lang_id(0x0401), "ar");
        assert_eq!(map_win32_lang_id(0x0804), "zh");
        assert_eq!(map_win32_lang_id(0x0416), "pt-BR");
        assert_eq!(map_win32_lang_id(0xFFFF), "en");

        assert_eq!(normalize_language_code(""), "auto");
        assert_eq!(normalize_language_code("auto"), "auto");
        assert_eq!(normalize_language_code("pt_BR"), "pt-BR");
        assert_eq!(normalize_language_code("unknown"), "en");

        set_os_language_override("uk".to_string());
        assert_eq!(resolve_effective_language("auto"), "uk");
        assert_eq!(resolve_effective_language("de"), "de");

        let mut legacy_inter = AppSettings {
            font: "inter".to_string(),
            font_default_v2_migrated: false,
            language: "".to_string(),
            ..Default::default()
        };
        assert!(normalize_loaded_settings(&mut legacy_inter));
        assert_eq!(legacy_inter.font, "Century Gothic");
        assert_eq!(legacy_inter.language, "auto");
        assert!(legacy_inter.font_default_v2_migrated);

        let mut legacy_rubik = AppSettings {
            font: "rubik".to_string(),
            font_default_v2_migrated: false,
            ..Default::default()
        };
        assert!(normalize_loaded_settings(&mut legacy_rubik));
        assert_eq!(legacy_rubik.font, "Rubik");
        assert_eq!(normalize_font_name("orbitron"), "Rajdhani");
    }

    #[test]
    fn settings_backup_recovery_and_default_auto_lang() {
        let tmp_root = std::env::temp_dir().join(format!("storm_reader_cfg_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(&tmp_root).unwrap();

        let fresh = load_settings_in_dir(&tmp_root);
        assert_eq!(fresh.language, "auto");
        assert_eq!(fresh.font, "Century Gothic");
        assert!(tmp_root.join("settings.json").exists());
        assert!(tmp_root.join("settings.json.bak").exists());

        let mut custom = fresh.clone();
        custom.font = "Rubik".to_string();
        custom.always_on_top = true;
        save_settings_in_dir(&tmp_root, &custom).unwrap();
        let mut custom2 = custom.clone();
        custom2.font = "Outfit".to_string();
        save_settings_in_dir(&tmp_root, &custom2).unwrap();

        fs::write(tmp_root.join("settings.json"), b"{corrupt json").unwrap();
        let recovered = load_settings_in_dir(&tmp_root);
        assert_eq!(recovered.font, "Rubik");
        assert!(recovered.always_on_top);
        let has_quarantine = fs::read_dir(&tmp_root)
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().starts_with("settings.corrupt."));
        assert!(has_quarantine);

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn runtime_endpoint_roundtrip_parses_pid_and_hwnd() {
        assert_eq!(
            parse_runtime_endpoint("45123:tok_abc:9876:131072"),
            Some((45123, "tok_abc".to_string(), 9876, 131072))
        );
        assert_eq!(
            parse_runtime_endpoint("45123:tok_xyz"),
            Some((45123, "tok_xyz".to_string(), 0, 0))
        );
        assert_eq!(
            parse_runtime_endpoint("45123"),
            Some((45123, String::new(), 0, 0))
        );
        assert_eq!(parse_runtime_endpoint(""), None);
        assert_eq!(parse_runtime_endpoint("notaport:tok"), None);
    }

    #[test]
    fn sketches_roundtrip_and_sanctuary_compat() {
        let tmp_root = std::env::temp_dir().join(format!("storm_reader_sk_test_{}", std::process::id()));
        let src = tmp_root.join("src");
        let dst = tmp_root.join("dst");
        let zip_file = tmp_root.join("bak_sk.zip");
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(&src).unwrap();

        let payload = br##"{"p_2":[{"tool":"pen","color":"#23180e","width":2.2,"pts":[[0.1,0.2],[0.3,0.4]]}]}"##;
        save_book_sketches_in_dir(&src, "bk_test/../../evil", payload).unwrap();
        let loaded = load_book_sketches_in_dir(&src, "bk_test/../../evil");
        assert!(loaded.contains("\"tool\":\"pen\""));
        assert_eq!(load_book_sketches_in_dir(&src, "missing_id"), "{}");

        export_backup_zip(&zip_file, &src).unwrap();
        let restored = import_backup_zip(&zip_file, &dst).unwrap();
        assert_eq!(restored, 1);
        let reloaded = load_book_sketches_in_dir(&dst, "bk_test/../../evil");
        assert!(reloaded.contains("\"tool\":\"pen\""));

        let legacy_sc: crate::models::SanctuarySettings =
            serde_json::from_str(r#"{"interior":"scandi_oak","light_window":"rain"}"#).unwrap();
        assert_eq!(legacy_sc.interior, "scandi_oak");
        assert_eq!(legacy_sc.light_window, "rain");
        assert!(legacy_sc.pet_enabled);
        assert!((legacy_sc.book_zoom - 1.0).abs() < 0.01);
        assert!((legacy_sc.ambient_volume - 0.55).abs() < 0.01);
        assert!(legacy_sc.prop_positions.is_empty());

        let with_pos: crate::models::SanctuarySettings = serde_json::from_str(
            r#"{"prop_positions":{"desk":{"candle":[-2.4,-0.5],"coffee":[1.3,-1.4]}}}"#,
        )
        .unwrap();
        let desk_map = with_pos.prop_positions.get("desk").unwrap();
        assert_eq!(desk_map.get("candle").unwrap(), &[-2.4, -0.5]);
        assert_eq!(desk_map.get("coffee").unwrap(), &[1.3, -1.4]);

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn json_backup_recovery_and_corrupt_quarantine() {
        let tmp = std::env::temp_dir().join(format!("storm_bak_w1_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let p = tmp.join("collections.json");
        let cols = vec![CollectionRecord {
            id: "c1".to_string(),
            name: "Sci-Fi".to_string(),
            ..Default::default()
        }];
        save_json_with_backup(&p, &cols).unwrap();
        // Corrupt primary file
        fs::write(&p, b"{ broken json").unwrap();
        let recovered: Vec<CollectionRecord> = load_json_with_backup(&p, "collections");
        assert_eq!(recovered.len(), 1);
        assert_eq!(recovered[0].name, "Sci-Fi");
        let has_quarantine = fs::read_dir(&tmp)
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| e.file_name().to_string_lossy().contains("collections.corrupt."));
        assert!(has_quarantine, "Corrupt file must be quarantined");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn ecosystem_profile_sync_roundtrip_and_isolation() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_eco_prof_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let ep = ecosystem_profile_path();
        assert_eq!(ep, tmp.join("ecosystem_profile.json"));

        // DEF-013: save_settings MUST NOT create or touch ecosystem_profile.json
        let mut s = AppSettings::default();
        s.theme = "energy".to_string();
        s.accent = "#06b6d4".to_string();
        s.font = "Geist Sans".to_string();
        s.language = "en".to_string();
        s.ui_scale = 1.15;
        save_settings(&s).unwrap();
        assert!(!ep.exists(), "save_settings must NOT create ecosystem_profile.json");

        // load_settings MUST NOT auto-create ecosystem_profile.json either
        let _ = load_settings();
        assert!(!ep.exists(), "load_settings must NOT create ecosystem_profile.json");

        // Explicit user appearance save stamps change_source == user_appearance and increments rev
        save_ecosystem_profile_from_user_action(&s).unwrap();
        assert!(ep.exists());
        let raw1: serde_json::Value = serde_json::from_str(&fs::read_to_string(&ep).unwrap()).unwrap();
        assert_eq!(raw1["change_source"], "user_appearance");
        assert_eq!(raw1["appearance_rev"], 1);
        assert_eq!(raw1["updated_by"], "STORM READER");
        assert!(raw1.get("sanctuary").is_none(), "DEF-013: ecosystem_profile must not contain sanctuary");
        assert!(raw1.get("parrot_memory").is_none(), "DEF-013: ecosystem_profile must not contain parrot_memory");

        save_ecosystem_profile_from_user_action(&s).unwrap();
        let raw2: serde_json::Value = serde_json::from_str(&fs::read_to_string(&ep).unwrap()).unwrap();
        assert_eq!(raw2["appearance_rev"], 2);

        // Overwrite local settings.json with midnight, verify explicit user_appearance profile merges back on load
        let mut stale = AppSettings::default();
        stale.theme = "midnight".to_string();
        stale.sync_ecosystem_profile = true;
        save_settings_in_dir(&tmp, &stale).unwrap();

        let loaded = load_settings();
        assert_eq!(loaded.theme, "energy");
        assert_eq!(loaded.accent, "#06b6d4");
        assert_eq!(loaded.font, "Geist");
        assert_eq!(loaded.language, "en");
        assert!((loaded.ui_scale - 1.15).abs() < 0.01);

        // Non-user change_source (e.g. startup) MUST be ignored
        fs::write(
            &ep,
            r#"{"theme":"gothic","change_source":"startup","source_app":"STORM OTHER","appearance_rev":3}"#,
        )
        .unwrap();
        let loaded_ignored = load_settings();
        assert_eq!(loaded_ignored.theme, "energy");

        // Cross-app legacy integer appearance_changed_at MUST still deserialize cleanly
        fs::write(
            &ep,
            r##"{"theme":"blade","accent":"#f59e0b","font":"Century Gothic","language":"ru","change_source":"user_appearance","source_app":"STORM READER Installer","appearance_rev":4,"appearance_changed_at":1735000000,"updated_at":1735000000}"##,
        )
        .unwrap();
        let loaded_int_ts = load_settings();
        assert_eq!(loaded_int_ts.theme, "blade");
        assert_eq!(loaded_int_ts.accent, "#f59e0b");

        // Sequence-serialized save skips stale sequence numbers inside io_lock
        let seq = AtomicU64::new(2);
        let mut s_stale = s.clone();
        s_stale.theme = "gothic".to_string();
        assert!(!save_settings_if_latest(&s_stale, &seq, 1).unwrap());
        assert!(save_settings_if_latest(&s, &seq, 2).unwrap());

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn device_watch_folders_isolation_and_backup_preserve() {
        let tmp_root = std::env::temp_dir().join(format!("storm_dev_wf_{}", std::process::id()));
        let real_dir = tmp_root.join("existing_books");
        let missing_dir = tmp_root.join("does_not_exist");
        let foreign_dir = tmp_root.join("foreign_dir");
        let cfg_dir = tmp_root.join("cfg");
        let bak_src = tmp_root.join("bak_src");
        let bak_dst = tmp_root.join("bak_dst");
        let bak_fresh = tmp_root.join("bak_fresh");
        let zip_file = tmp_root.join("bak.zip");
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(&real_dir).unwrap();
        fs::create_dir_all(&cfg_dir).unwrap();
        fs::create_dir_all(&bak_src).unwrap();
        fs::create_dir_all(&bak_dst).unwrap();
        fs::create_dir_all(&bak_fresh).unwrap();

        let dev = current_device_id();
        assert!(!dev.is_empty());
        assert_eq!(dev, dev.to_ascii_lowercase());

        // 1. Legacy migration: keeps only existing directories and binds to current device
        let legacy = AppSettings {
            watch_folders: vec![
                crate::models::WatchFolder {
                    path: real_dir.to_string_lossy().to_string(),
                    recursive: true,
                },
                crate::models::WatchFolder {
                    path: missing_dir.to_string_lossy().to_string(),
                    recursive: false,
                },
            ],
            ..Default::default()
        };
        save_json(&cfg_dir.join("settings.json"), &legacy).unwrap();
        let migrated = load_settings_in_dir(&cfg_dir);
        assert_eq!(migrated.watch_folders.len(), 1);
        assert_eq!(migrated.watch_folders[0].path, real_dir.to_string_lossy().to_string());
        assert_eq!(
            migrated.device_watch_folders.get(&dev).map(|v| v.len()),
            Some(1)
        );

        // 2. Foreign device isolation: settings from another device yield empty watch_folders locally
        let mut foreign = AppSettings::default();
        foreign.watch_folders = vec![crate::models::WatchFolder {
            path: real_dir.to_string_lossy().to_string(),
            recursive: true,
        }];
        foreign.device_watch_folders.insert(
            "foreign-device-only".to_string(),
            foreign.watch_folders.clone(),
        );
        save_json(&cfg_dir.join("settings.json"), &foreign).unwrap();
        let isolated = load_settings_in_dir(&cfg_dir);
        assert!(isolated.watch_folders.is_empty());

        // 3. Backup import preserves local device_watch_folders and drops foreign ones
        let mut src_s = AppSettings::default();
        src_s.watch_folders = vec![crate::models::WatchFolder {
            path: foreign_dir.to_string_lossy().to_string(),
            recursive: true,
        }];
        src_s.device_watch_folders.insert(
            "foreign-device-only".to_string(),
            src_s.watch_folders.clone(),
        );
        save_json(&bak_src.join("settings.json"), &src_s).unwrap();
        export_backup_zip(&zip_file, &bak_src).unwrap();

        let mut dst_s = AppSettings::default();
        dst_s.watch_folders = vec![crate::models::WatchFolder {
            path: real_dir.to_string_lossy().to_string(),
            recursive: false,
        }];
        save_settings_in_dir(&bak_dst, &dst_s).unwrap();
        import_backup_zip(&zip_file, &bak_dst).unwrap();
        let dst_after = load_settings_in_dir(&bak_dst);
        assert_eq!(dst_after.watch_folders.len(), 1);
        assert_eq!(dst_after.watch_folders[0].path, real_dir.to_string_lossy().to_string());

        // Fresh destination without prior settings must not inherit foreign watch_folders
        import_backup_zip(&zip_file, &bak_fresh).unwrap();
        let fresh_after = load_settings_in_dir(&bak_fresh);
        assert!(fresh_after.watch_folders.is_empty());

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn write_atomic_bytes_concurrent_threads_never_collide() {
        let tmp = std::env::temp_dir().join(format!("storm_atom_w1_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let p = tmp.join("race.json");
        std::thread::scope(|s| {
            for t in 0..4 {
                let p_ref = &p;
                s.spawn(move || {
                    for iter in 0..8 {
                        let data = format!(r#"{{"t":{t},"i":{iter}}}"#);
                        let _ = write_atomic_bytes(p_ref, data.as_bytes());
                    }
                });
            }
        });
        let raw = fs::read_to_string(&p).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert!(parsed.get("t").is_some());
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn shelf_placements_roundtrip_and_def013_no_ecosystem_touch() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_shelf_pl_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let ep = ecosystem_profile_path();
        assert!(!ep.exists());

        // 1. Old settings.json lacking shelf_placements loads cleanly
        fs::write(
            tmp.join("settings.json"),
            r#"{"theme":"day","sanctuary":{"interior":"walnut_study","shelf_mode":"auto"}}"#,
        )
        .unwrap();
        let legacy_loaded = load_settings();
        assert!(legacy_loaded.sanctuary.shelf_placements.is_empty());
        assert!(!ep.exists(), "load_settings must never touch ecosystem_profile.json");

        // 2. Saving shelf_placements persists cleanly and preserves DEF-013 isolation
        let mut updated = legacy_loaded.clone();
        updated.sanctuary.shelf_placements.insert(
            "bk_alpha".to_string(),
            crate::models::ShelfBookPlacement {
                shelf_id: 2,
                x_norm: 0.33,
                z_off: 0.02,
                yaw: 0.15,
                pitch: 0.0,
                roll: 0.08,
                pose: "flat".to_string(),
                stack_y: 0.12,
            },
        );
        save_settings(&updated).unwrap();
        assert!(
            !ep.exists(),
            "DEF-013: saving shelf_placements must not create or touch ecosystem_profile.json"
        );

        let reloaded = load_settings();
        let got = reloaded
            .sanctuary
            .shelf_placements
            .get("bk_alpha")
            .expect("bk_alpha placement must persist");
        assert_eq!(got.shelf_id, 2);
        assert!((got.x_norm - 0.33).abs() < 1e-5);
        assert!((got.z_off - 0.02).abs() < 1e-5);
        assert!((got.yaw - 0.15).abs() < 1e-5);
        assert!((got.roll - 0.08).abs() < 1e-5);
        assert_eq!(got.pose, "flat");
        assert!((got.stack_y - 0.12).abs() < 1e-5);

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn direct_save_books_supersedes_stale_async_snapshot() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_seq_books_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let stale_books = vec![BookRecord {
            id: "bk_old".to_string(),
            title: "Old Book".to_string(),
            status: "unread".to_string(),
            ..Default::default()
        }];
        let stale_seq = next_books_save_seq();

        let newer_books = vec![
            BookRecord {
                id: "bk_old".to_string(),
                title: "Old Book".to_string(),
                status: "reading".to_string(),
                favorite: true,
                ..Default::default()
            },
            BookRecord {
                id: "bk_new".to_string(),
                title: "New Book".to_string(),
                status: "finished".to_string(),
                ..Default::default()
            },
        ];
        save_books(&newer_books).unwrap();

        let wrote_stale = save_books_if_latest(&stale_books, &BOOKS_SAVE_SEQ, stale_seq).unwrap();
        assert!(!wrote_stale, "Stale async snapshot must be rejected after direct save_books");

        let loaded = load_books();
        assert_eq!(loaded.len(), 2);
        assert_eq!(loaded[0].id, "bk_old");
        assert_eq!(loaded[0].status, "reading");
        assert!(loaded[0].favorite);
        assert_eq!(loaded[1].id, "bk_new");
        assert_eq!(loaded[1].status, "finished");

        let fresh_seq = next_books_save_seq();
        let wrote_fresh = save_books_if_latest(&newer_books, &BOOKS_SAVE_SEQ, fresh_seq).unwrap();
        assert!(wrote_fresh, "Fresh sequence snapshot must succeed");

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn bak2_recovers_books_when_primary_and_bak_corrupted() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_bak2_books_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let v1 = vec![
            BookRecord {
                id: "bk_v1_a".to_string(),
                title: "Dune".to_string(),
                status: "reading".to_string(),
                favorite: true,
                ..Default::default()
            },
            BookRecord {
                id: "bk_v1_b".to_string(),
                title: "Hyperion".to_string(),
                status: "postponed".to_string(),
                ..Default::default()
            },
        ];
        let v2 = vec![BookRecord {
            id: "bk_v2".to_string(),
            title: "Foundation".to_string(),
            status: "finished".to_string(),
            ..Default::default()
        }];
        let v3 = vec![BookRecord {
            id: "bk_v3".to_string(),
            title: "Solaris".to_string(),
            status: "to_read".to_string(),
            ..Default::default()
        }];

        save_books(&v1).unwrap();
        save_books(&v2).unwrap();
        save_books(&v3).unwrap();

        let lib_path = library_path();
        let bak_path = append_suffix(&lib_path, ".bak");
        let bak2_path = append_suffix(&lib_path, ".bak2");
        assert!(bak_path.exists(), ".bak must exist");
        assert!(bak2_path.exists(), ".bak2 must exist");

        // Corrupt both primary library.json and .bak
        fs::write(&lib_path, b"{ corrupt primary json").unwrap();
        fs::write(&bak_path, b"{ corrupt bak json").unwrap();

        let recovered = load_books();
        assert_eq!(recovered.len(), 2);
        assert_eq!(recovered[0].id, "bk_v1_a");
        assert_eq!(recovered[0].status, "reading");
        assert!(recovered[0].favorite);
        assert_eq!(recovered[1].id, "bk_v1_b");
        assert_eq!(recovered[1].status, "postponed");

        // Verify primary and .bak were repaired from .bak2
        let reloaded = load_books();
        assert_eq!(reloaded.len(), 2);
        assert_eq!(reloaded[0].title, "Dune");

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn all_book_statuses_and_favorites_roundtrip_intact() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_statuses_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let cases = [
            ("bk_reading", "reading", false),
            ("bk_to_read", "to_read", false),
            ("bk_postponed", "postponed", true),
            ("bk_finished", "finished", true),
            ("bk_dropped", "dropped", false),
            ("bk_unread", "unread", false),
            ("bk_favorite_unread", "unread", true),
        ];
        let books: Vec<BookRecord> = cases
            .iter()
            .map(|(id, st, fav)| BookRecord {
                id: (*id).to_string(),
                title: format!("Title {st}"),
                status: (*st).to_string(),
                favorite: *fav,
                ..Default::default()
            })
            .collect();

        save_books(&books).unwrap();
        let loaded = load_books();
        assert_eq!(loaded.len(), cases.len());
        for ((id, st, fav), got) in cases.iter().zip(loaded.iter()) {
            assert_eq!(got.id, *id);
            assert_eq!(got.status, *st);
            assert_eq!(got.favorite, *fav);
        }

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_mode_data_dir_never_touches_real_appdata() {
        let _guard = test_data_dir_lock();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        clear_data_dir_override();

        let tmp_root = std::env::temp_dir();
        let resolved_data = data_dir();
        let resolved_eco = ecosystem_profile_path();
        assert!(
            resolved_data.starts_with(&tmp_root),
            "cfg(test) data_dir() must stay inside temp_dir, got: {}",
            resolved_data.display()
        );
        assert!(
            resolved_eco.starts_with(&tmp_root),
            "cfg(test) ecosystem_profile_path() must stay inside temp_dir, got: {}",
            resolved_eco.display()
        );
        assert_eq!(resolved_eco, resolved_data.join("ecosystem_profile.json"));
        if let Ok(appdata) = std::env::var("APPDATA") {
            let real_reader = PathBuf::from(&appdata).join("STORM READER");
            let real_storm = PathBuf::from(&appdata).join("STORM");
            assert!(
                !resolved_data.starts_with(&real_reader),
                "cfg(test) data_dir() must NEVER resolve to real %APPDATA%\\STORM READER"
            );
            assert!(
                !resolved_eco.starts_with(&real_storm),
                "cfg(test) ecosystem_profile_path() must NEVER resolve to real %APPDATA%\\STORM"
            );
        }

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir(&resolved_data);
    }

    #[test]
    fn monolith_glass_settings_and_ecosystem_sync_roundtrip() {
        let _test_guard = test_data_dir_lock();
        let tmp = std::env::temp_dir().join(format!("storm_monolith_eco_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let prev_override = DATA_DIR_OVERRIDE
            .get()
            .and_then(|l| l.read().ok())
            .and_then(|g| g.clone());
        set_data_dir_override(tmp.clone());

        let ep = ecosystem_profile_path();
        let mut s = AppSettings::default();
        assert_eq!(s.glass_blur, 18);
        assert!(s.glass_enabled);
        assert!(s.dot_grid_enabled);

        // Clamping on load: 99 -> 28
        s.glass_blur = 99;
        s.glass_enabled = false;
        s.dot_grid_enabled = false;
        save_settings(&s).unwrap();
        assert!(!ep.exists(), "DEF-013: save_settings must never touch ecosystem_profile.json");
        let reloaded = load_settings();
        assert_eq!(reloaded.glass_blur, 28);
        assert!(!reloaded.glass_enabled);
        assert!(!reloaded.dot_grid_enabled);

        // Explicit appearance sync stamps STORM PRISM 5.0.0 and material fields
        save_ecosystem_profile_from_user_action(&reloaded).unwrap();
        let raw: serde_json::Value = serde_json::from_str(&fs::read_to_string(&ep).unwrap()).unwrap();
        assert_eq!(raw["design_system"], "STORM PRISM");
        assert_eq!(raw["design_system_version"], "5.0.0");
        assert_eq!(raw["glass_blur"], 28);
        assert_eq!(raw["glass_enabled"], false);
        assert_eq!(raw["dot_grid_enabled"], false);

        // Fresh settings inherit explicit profile values
        let mut fresh = AppSettings::default();
        fresh.sync_ecosystem_profile = true;
        save_settings_in_dir(&tmp, &fresh).unwrap();
        let merged = load_settings();
        assert_eq!(merged.glass_blur, 28);
        assert!(!merged.glass_enabled);
        assert!(!merged.dot_grid_enabled);

        if let Some(lock) = DATA_DIR_OVERRIDE.get() {
            if let Ok(mut g) = lock.write() {
                *g = prev_override;
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }
}
