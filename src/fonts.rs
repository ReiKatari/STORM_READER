#[cfg(target_os = "windows")]
use std::collections::BTreeSet;
use std::path::PathBuf;

use serde::Serialize;

use crate::storage;

const MAX_FONT_BYTES: u64 = 15 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
pub struct CustomFontInfo {
    pub file: String,
    pub family: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FontsListPayload {
    pub system: Vec<String>,
    pub custom: Vec<CustomFontInfo>,
}

pub fn fonts_dir() -> PathBuf {
    let dir = storage::data_dir().join("fonts");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn is_safe_font_filename(name: &str) -> bool {
    if name.is_empty()
        || name.len() > 140
        || name.contains("..")
        || name.contains('/')
        || name.contains('\\')
        || name.contains('\0')
    {
        return false;
    }
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".ttf") || lower.ends_with(".otf") || lower.ends_with(".woff2")
}

pub fn sanitize_font_filename(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("font.ttf");
    let cleaned: String = base
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(*c, '.' | '-' | '_' | ' '))
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.');
    if is_safe_font_filename(trimmed) {
        trimmed.to_string()
    } else {
        "custom_font.ttf".to_string()
    }
}

pub fn list_custom_fonts() -> Vec<CustomFontInfo> {
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(fonts_dir()) else {
        return out;
    };
    for ent in rd.flatten() {
        let p = ent.path();
        if !p.is_file() {
            continue;
        }
        let Some(fname) = p.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !is_safe_font_filename(fname) {
            continue;
        }
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(fname);
        let family = stem.replace('_', " ").replace('-', " ").trim().to_string();
        out.push(CustomFontInfo {
            file: fname.to_string(),
            family: if family.is_empty() { fname.to_string() } else { family },
            url: format!("/api/fonts/{}", fname.replace(' ', "%20")),
        });
    }
    out.sort_by(|a, b| a.family.to_lowercase().cmp(&b.family.to_lowercase()));
    out
}

pub fn save_custom_font(filename: &str, bytes: &[u8]) -> Result<CustomFontInfo, String> {
    if bytes.is_empty() || (bytes.len() as u64) > MAX_FONT_BYTES {
        return Err("ERR:err_font_invalid_size".to_string());
    }
    let clean = sanitize_font_filename(filename);
    if !is_safe_font_filename(&clean) {
        return Err("ERR:err_font_invalid_ext".to_string());
    }
    let dest = fonts_dir().join(&clean);
    storage::write_atomic_bytes(&dest, bytes)?;
    let stem = std::path::Path::new(&clean)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean);
    Ok(CustomFontInfo {
        file: clean.clone(),
        family: stem.replace('_', " ").replace('-', " ").trim().to_string(),
        url: format!("/api/fonts/{}", clean.replace(' ', "%20")),
    })
}

pub fn custom_font_path(filename: &str) -> Option<(PathBuf, &'static str)> {
    let decoded = url::form_urlencoded::parse(format!("f={filename}").as_bytes())
        .find(|(k, _)| k == "f")
        .map(|(_, v)| v.into_owned())
        .unwrap_or_else(|| filename.to_string());
    let candidate = if is_safe_font_filename(&decoded) {
        decoded
    } else if is_safe_font_filename(filename) {
        filename.to_string()
    } else {
        return None;
    };
    let lower = candidate.to_ascii_lowercase();
    let mime = if lower.ends_with(".woff2") {
        "font/woff2"
    } else if lower.ends_with(".otf") {
        "font/otf"
    } else {
        "font/ttf"
    };
    let path = fonts_dir().join(&candidate);
    if path.is_file() {
        Some((path, mime))
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn should_skip_font_family(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.starts_with('@') {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    [
        "segoe ui icons",
        "segoe mdl2",
        "segoe fluent",
        "hololens mdl2",
        "symbol",
        "wingdings",
        "webdings",
        "marlett",
        "mt extra",
        "bookshelf symbol",
        "ms outlook",
        "ms reference specialty",
    ]
    .iter()
    .any(|bad| lower.contains(bad))
}

#[cfg(target_os = "windows")]
pub fn enumerate_system_fonts() -> Vec<String> {
    use windows_sys::Win32::Graphics::Gdi::{
        EnumFontFamiliesExW, GetDC, ReleaseDC, DEFAULT_CHARSET, LOGFONTW,
    };

    unsafe extern "system" fn enum_proc(
        lpelfe: *const LOGFONTW,
        _lpntme: *const windows_sys::Win32::Graphics::Gdi::TEXTMETRICW,
        _font_type: u32,
        lparam: isize,
    ) -> i32 {
        if lpelfe.is_null() || lparam == 0 {
            return 1;
        }
        let set = &mut *(lparam as *mut BTreeSet<String>);
        let face = &(*lpelfe).lfFaceName;
        let len = face.iter().position(|&c| c == 0).unwrap_or(face.len());
        if len > 0 {
            let name = String::from_utf16_lossy(&face[..len]);
            if !should_skip_font_family(&name) {
                set.insert(name);
            }
        }
        1
    }

    let mut set: BTreeSet<String> = BTreeSet::new();
    unsafe {
        let hdc = GetDC(std::ptr::null_mut());
        if !hdc.is_null() {
            let mut lf: LOGFONTW = std::mem::zeroed();
            lf.lfCharSet = DEFAULT_CHARSET;
            EnumFontFamiliesExW(
                hdc,
                &lf,
                Some(enum_proc),
                (&mut set as *mut BTreeSet<String>) as isize,
                0,
            );
            ReleaseDC(std::ptr::null_mut(), hdc);
        }
    }
    let mut list: Vec<String> = set.into_iter().collect();
    list.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    list
}

#[cfg(not(target_os = "windows"))]
pub fn enumerate_system_fonts() -> Vec<String> {
    let mut list: Vec<String> = [
        "Roboto",
        "Roboto Serif",
        "Noto Serif",
        "Noto Sans",
        "Droid Serif",
        "Droid Sans",
        "Cutive Mono",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    list.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    list
}

pub fn list_all_fonts() -> FontsListPayload {
    FontsListPayload {
        system: enumerate_system_fonts(),
        custom: list_custom_fonts(),
    }
}
