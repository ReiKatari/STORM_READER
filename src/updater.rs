use std::io::Write;
use std::path::PathBuf;
use std::time::Duration;

use chrono::Utc;
use futures_util::StreamExt;
use serde_json::Value;

use crate::models::UpdateInfo;

const SGW_LATEST_URL: &str =
    "https://stormgamesworld.ru/api/programs/releases?repo=STORM_READER&latest=1";
const GITHUB_LATEST_URL: &str =
    "https://api.github.com/repos/ReiKatari/STORM_READER/releases/latest";

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn normalize_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let cleaned = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let core = cleaned
        .split(['-', '+', ' '])
        .next()
        .unwrap_or(cleaned)
        .trim();
    let mut parts = core.split('.').filter(|s| !s.is_empty());
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    Some((major, minor, patch))
}

pub fn is_newer_version(remote: &str, current: &str) -> bool {
    let Some(r) = normalize_semver(remote) else {
        return false;
    };
    let Some(c) = normalize_semver(current) else {
        return false;
    };
    r > c
}

fn find_setup_asset(assets: &[Value]) -> (String, String) {
    #[cfg_attr(target_os = "android", allow(unused_mut))]
    let mut fallback = (String::new(), String::new());
    for a in assets {
        let name = a
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let url = a
            .get("browser_download_url")
            .or_else(|| a.get("download_url"))
            .or_else(|| a.get("url"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if url.is_empty() || name.is_empty() {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        #[cfg(target_os = "android")]
        {
            if lower.ends_with(".apk") {
                return (name, url);
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            if lower.ends_with("_setup.exe") || lower.ends_with("setup.exe") {
                return (name, url);
            }
            if fallback.0.is_empty() && lower.ends_with(".exe") {
                fallback = (name, url);
            }
        }
    }
    fallback
}

fn parse_release_json(json: &Value, source: &str) -> Option<UpdateInfo> {
    let rel = json.get("release").unwrap_or(json);
    let tag = rel
        .get("tag_name")
        .or_else(|| rel.get("version"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .to_string();
    if tag.is_empty() {
        return None;
    }
    let current = current_version().to_string();
    let has_update = is_newer_version(&tag, &current);
    let title = rel
        .get("name")
        .or_else(|| rel.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or(&format!("STORM READER {tag}"))
        .to_string();
    let notes = rel
        .get("body")
        .or_else(|| rel.get("notes"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let assets = rel
        .get("assets")
        .and_then(|v| v.as_array())
        .map(|v| v.as_slice())
        .unwrap_or(&[]);
    let (asset_name, download_url) = find_setup_asset(assets);

    Some(UpdateInfo {
        current_version: current,
        latest_version: tag,
        has_update,
        title,
        notes,
        download_url,
        source: source.to_string(),
        asset_name,
        checked_at: Utc::now().to_rfc3339(),
    })
}

pub async fn check_for_updates(client: &reqwest::Client) -> UpdateInfo {
    let cur = current_version().to_string();
    let fallback_info = UpdateInfo {
        current_version: cur.clone(),
        latest_version: cur,
        has_update: false,
        title: String::new(),
        notes: String::new(),
        download_url: String::new(),
        source: "offline".to_string(),
        asset_name: String::new(),
        checked_at: Utc::now().to_rfc3339(),
    };

    // Primary: autonomous STORM GAMES WORLD endpoint
    if let Ok(resp) = client
        .get(SGW_LATEST_URL)
        .timeout(Duration::from_secs(7))
        .header("User-Agent", format!("STORM-READER/{}", current_version()))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(info) = parse_release_json(&json, "stormgamesworld") {
                    return info;
                }
            }
        }
    }

    // Fallback: GitHub Releases API
    if let Ok(resp) = client
        .get(GITHUB_LATEST_URL)
        .timeout(Duration::from_secs(7))
        .header("User-Agent", format!("STORM-READER/{}", current_version()))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(info) = parse_release_json(&json, "github") {
                    return info;
                }
            }
        }
    }

    fallback_info
}

pub fn is_allowed_download_url(raw_url: &str) -> bool {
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
        "stormgamesworld.ru"
            | "github.com"
            | "api.github.com"
            | "objects.githubusercontent.com"
            | "release-assets.githubusercontent.com"
    )
}

pub fn extract_expected_sha256(notes: &str, asset_name: &str) -> Option<String> {
    let target = asset_name.to_ascii_lowercase();
    for line in notes.lines() {
        let lower = line.to_ascii_lowercase();
        if !target.is_empty() && !lower.contains(&target) {
            continue;
        }
        for tok in line.split(|c: char| !c.is_ascii_hexdigit()) {
            if tok.len() == 64 {
                return Some(tok.to_ascii_lowercase());
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn verify_authenticode(path: &std::path::Path) -> bool {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Security::WinTrust::{
        WinVerifyTrust, WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_DATA_0,
        WINTRUST_FILE_INFO, WTD_CHOICE_FILE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE,
        WTD_STATEACTION_VERIFY, WTD_UI_NONE,
    };
    let wide: Vec<u16> = OsStr::new(path).encode_wide().chain(Some(0)).collect();
    let mut file_info = WINTRUST_FILE_INFO {
        cbStruct: std::mem::size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: wide.as_ptr(),
        hFile: std::ptr::null_mut(),
        pgKnownSubject: std::ptr::null_mut(),
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    let mut trust_data = WINTRUST_DATA {
        cbStruct: std::mem::size_of::<WINTRUST_DATA>() as u32,
        pPolicyCallbackData: std::ptr::null_mut(),
        pSIPClientData: std::ptr::null_mut(),
        dwUIChoice: WTD_UI_NONE,
        fdwRevocationChecks: WTD_REVOKE_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 { pFile: &mut file_info },
        dwStateAction: WTD_STATEACTION_VERIFY,
        hWVTStateData: std::ptr::null_mut(),
        pwszURLReference: std::ptr::null_mut(),
        dwProvFlags: 0,
        dwUIContext: 0,
        pSignatureSettings: std::ptr::null_mut(),
    };
    let status = unsafe {
        WinVerifyTrust(
            std::ptr::null_mut(),
            &mut action,
            &mut trust_data as *mut _ as *mut _,
        )
    };
    trust_data.dwStateAction = WTD_STATEACTION_CLOSE;
    unsafe {
        let _ = WinVerifyTrust(
            std::ptr::null_mut(),
            &mut action,
            &mut trust_data as *mut _ as *mut _,
        );
    }
    status == 0
}

#[cfg(not(target_os = "windows"))]
fn verify_authenticode(_path: &std::path::Path) -> bool {
    true
}

pub async fn download_installer<F>(
    client: &reqwest::Client,
    info: &UpdateInfo,
    mut on_progress: F,
) -> Result<PathBuf, String>
where
    F: FnMut(u64, u64, u8),
{
    let url = info.download_url.trim();
    if !is_allowed_download_url(url) {
        return Err("Blocked untrusted update download URL".to_string());
    }
    let asset_name = info.asset_name.as_str();
    let safe_name = if asset_name.trim().is_empty() {
        #[cfg(target_os = "android")]
        {
            "STORM_READER_update.apk".to_string()
        }
        #[cfg(not(target_os = "android"))]
        {
            "STORM_READER_Setup.exe".to_string()
        }
    } else {
        asset_name
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(*c, '_' | '-' | '.'))
            .collect()
    };
    let dest = crate::storage::updates_dir().join(safe_name);

    let resp = client
        .get(url)
        .timeout(Duration::from_secs(300))
        .header("User-Agent", format!("STORM-READER/{}", current_version()))
        .send()
        .await
        .map_err(|e| format!("Download request failed: {e}"))?;

    if !is_allowed_download_url(resp.url().as_str()) {
        return Err("Blocked redirect to untrusted update host".to_string());
    }

    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }

    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    let total = resp.content_length().unwrap_or(0);
    let mut file = std::fs::File::create(&dest).map_err(|e| format!("Cannot create update file: {e}"))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 255;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Stream error: {e}"))?;
        if downloaded.saturating_add(bytes.len() as u64) > 300 * 1024 * 1024 {
            let _ = std::fs::remove_file(&dest);
            return Err("Update package exceeds 300 MB safety cap".to_string());
        }
        hasher.update(&bytes);
        file.write_all(&bytes)
            .map_err(|e| format!("Write error: {e}"))?;
        downloaded += bytes.len() as u64;
        let pct = if total > 0 {
            ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8
        } else {
            0
        };
        if pct != last_pct {
            last_pct = pct;
            on_progress(downloaded, total, pct);
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);

    let actual_hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if let Some(expected_hex) = extract_expected_sha256(&info.notes, &info.asset_name) {
        if actual_hex != expected_hex {
            let _ = std::fs::remove_file(&dest);
            return Err("SHA-256 verification failed for downloaded update".to_string());
        }
    }
    if !verify_authenticode(&dest) {
        let _ = std::fs::remove_file(&dest);
        return Err("Authenticode signature verification failed for downloaded update".to_string());
    }

    on_progress(downloaded, total.max(downloaded), 100);
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_normalization_never_self_updates() {
        assert_eq!(normalize_semver("1.0.0"), Some((1, 0, 0)));
        assert_eq!(normalize_semver("v1.0.0"), Some((1, 0, 0)));
        assert_eq!(normalize_semver("1.0.0.0"), Some((1, 0, 0)));
        assert!(!is_newer_version("1.0.0", "1.0.0"));
        assert!(!is_newer_version("v1.0.0", "1.0.0"));
        assert!(!is_newer_version("1.0.0.0", "1.0.0"));
        assert!(!is_newer_version("0.9.9", "1.0.0"));
        assert!(is_newer_version("1.0.1", "1.0.0"));
        assert!(is_newer_version("v1.2.0", "1.0.0"));
        assert!(is_newer_version("2.0.0", "1.9.9"));
    }

    #[test]
    fn allowlist_and_sha256_extraction() {
        assert!(is_allowed_download_url("https://stormgamesworld.ru/files/a.exe"));
        assert!(is_allowed_download_url("https://github.com/ReiKatari/STORM_READER/releases/download/1.0.2/STORM_READER_1.0.2_Setup.exe"));
        assert!(!is_allowed_download_url("http://github.com/a.exe"));
        assert!(!is_allowed_download_url("https://evil.example/STORM_READER_1.0.2_Setup.exe"));
        let sha = "a".repeat(64);
        let notes = format!("- `STORM_READER_1.0.2_Setup.exe`: `{sha}`\n");
        assert_eq!(extract_expected_sha256(&notes, "STORM_READER_1.0.2_Setup.exe"), Some(sha));
    }
}
