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

fn find_setup_asset(assets: &[Value]) -> (String, String, u64) {
    #[cfg_attr(target_os = "android", allow(unused_mut))]
    let mut fallback = (String::new(), String::new(), 0u64);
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
        let size = a
            .get("size")
            .or_else(|| a.get("sizeBytes"))
            .or_else(|| a.get("size_bytes"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        if url.is_empty() || name.is_empty() {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        #[cfg(target_os = "android")]
        {
            if lower.ends_with(".apk") {
                return (name, url, size);
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            if lower.ends_with("_setup.exe") || lower.ends_with("setup.exe") {
                return (name, url, size);
            }
            if fallback.0.is_empty() && lower.ends_with(".exe") {
                fallback = (name, url, size);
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
    let published_at = rel
        .get("published_at")
        .or_else(|| rel.get("createdAt"))
        .or_else(|| rel.get("created_at"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let default_url = if source == "github" {
        format!("https://github.com/ReiKatari/STORM_READER/releases/tag/{tag}")
    } else {
        "https://stormgamesworld.ru/programs?repo=STORM_READER".to_string()
    };
    let release_url = rel
        .get("html_url")
        .and_then(|v| v.as_str())
        .filter(|s| s.starts_with("https://"))
        .map(|s| {
            if s.contains("0.0.0.0") {
                default_url.clone()
            } else {
                s.to_string()
            }
        })
        .unwrap_or(default_url);
    let assets = rel
        .get("assets")
        .and_then(|v| v.as_array())
        .map(|v| v.as_slice())
        .unwrap_or(&[]);
    let (asset_name, download_url, asset_size) = find_setup_asset(assets);

    let (sgw_download_url, sgw_asset_name, sgw_asset_size, sgw_release_url) = if source == "stormgamesworld" {
        (download_url.clone(), asset_name.clone(), asset_size, release_url.clone())
    } else {
        (String::new(), String::new(), 0, String::new())
    };
    let (github_download_url, github_asset_name, github_asset_size, github_release_url) = if source == "github" {
        (download_url.clone(), asset_name.clone(), asset_size, release_url.clone())
    } else {
        (String::new(), String::new(), 0, String::new())
    };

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
        published_at,
        asset_size,
        release_url,
        sgw_download_url,
        sgw_asset_name,
        sgw_asset_size,
        sgw_release_url,
        github_download_url,
        github_asset_name,
        github_asset_size,
        github_release_url,
        error: String::new(),
    })
}

async fn fetch_mirror(client: &reqwest::Client, url: &str, source: &str) -> Option<UpdateInfo> {
    let mut req = client
        .get(url)
        .timeout(Duration::from_secs(7))
        .header("User-Agent", format!("STORM-READER/{}", current_version()));
    if source == "github" {
        req = req.header("Accept", "application/vnd.github+json");
    }
    let resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json = resp.json::<Value>().await.ok()?;
    parse_release_json(&json, source)
}

pub async fn check_for_updates(client: &reqwest::Client) -> UpdateInfo {
    let cur = current_version().to_string();
    let (sgw_opt, gh_opt) = tokio::join!(
        fetch_mirror(client, SGW_LATEST_URL, "stormgamesworld"),
        fetch_mirror(client, GITHUB_LATEST_URL, "github")
    );

    let mut chosen = match (sgw_opt.as_ref(), gh_opt.as_ref()) {
        (Some(s), Some(g)) => {
            let sv = normalize_semver(&s.latest_version).unwrap_or((0, 0, 0));
            let gv = normalize_semver(&g.latest_version).unwrap_or((0, 0, 0));
            if gv > sv {
                g.clone()
            } else {
                s.clone()
            }
        }
        (Some(s), None) => s.clone(),
        (None, Some(g)) => g.clone(),
        (None, None) => {
            return UpdateInfo {
                current_version: cur.clone(),
                latest_version: cur,
                has_update: false,
                title: String::new(),
                notes: String::new(),
                download_url: String::new(),
                source: "error".to_string(),
                asset_name: String::new(),
                checked_at: Utc::now().to_rfc3339(),
                published_at: String::new(),
                asset_size: 0,
                release_url: String::new(),
                sgw_download_url: String::new(),
                sgw_asset_name: String::new(),
                sgw_asset_size: 0,
                sgw_release_url: String::new(),
                github_download_url: String::new(),
                github_asset_name: String::new(),
                github_asset_size: 0,
                github_release_url: String::new(),
                error: "ERR:update_error_default".to_string(),
            };
        }
    };

    populate_matching_mirrors(&mut chosen, sgw_opt, gh_opt);
    chosen
}

fn populate_matching_mirrors(chosen: &mut UpdateInfo, sgw_opt: Option<UpdateInfo>, gh_opt: Option<UpdateInfo>) {
    let target_ver = normalize_semver(&chosen.latest_version);
    chosen.sgw_download_url.clear();
    chosen.sgw_asset_name.clear();
    chosen.sgw_asset_size = 0;
    chosen.sgw_release_url.clear();
    chosen.github_download_url.clear();
    chosen.github_asset_name.clear();
    chosen.github_asset_size = 0;
    chosen.github_release_url.clear();
    if let Some(s) = sgw_opt {
        if normalize_semver(&s.latest_version) == target_ver {
            chosen.sgw_download_url = s.download_url;
            chosen.sgw_asset_name = s.asset_name;
            chosen.sgw_asset_size = s.asset_size;
            chosen.sgw_release_url = s.release_url;
            if chosen.published_at.is_empty() {
                chosen.published_at = s.published_at;
            }
        }
    }
    if let Some(g) = gh_opt {
        if normalize_semver(&g.latest_version) == target_ver {
            chosen.github_download_url = g.download_url;
            chosen.github_asset_name = g.asset_name;
            chosen.github_asset_size = g.asset_size;
            chosen.github_release_url = g.release_url;
            if chosen.published_at.is_empty() {
                chosen.published_at = g.published_at;
            }
        }
    }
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

pub const STORM_CERT_THUMBPRINT_SHA1: &str = "D996584B7CA0B17D2A348D321D06F1071CA46E58";

#[cfg(target_os = "windows")]
fn verify_embedded_signer_thumbprint(wide_path: &[u16], expected_sha1_hex: &str) -> bool {
    use windows_sys::Win32::Security::Cryptography::{
        CertCloseStore, CertEnumCertificatesInStore, CertFreeCertificateContext,
        CertGetCertificateContextProperty, CryptMsgClose, CryptQueryObject,
        CERT_QUERY_CONTENT_FLAG_PKCS7_SIGNED_EMBED, CERT_QUERY_FORMAT_FLAG_BINARY,
        CERT_QUERY_OBJECT_FILE, CERT_SHA1_HASH_PROP_ID,
    };
    let mut enc_type: u32 = 0;
    let mut content_type: u32 = 0;
    let mut format_type: u32 = 0;
    let mut h_store: *mut core::ffi::c_void = std::ptr::null_mut();
    let mut h_msg: *mut core::ffi::c_void = std::ptr::null_mut();
    let ok = unsafe {
        CryptQueryObject(
            CERT_QUERY_OBJECT_FILE,
            wide_path.as_ptr() as *const core::ffi::c_void,
            CERT_QUERY_CONTENT_FLAG_PKCS7_SIGNED_EMBED,
            CERT_QUERY_FORMAT_FLAG_BINARY,
            0,
            &mut enc_type,
            &mut content_type,
            &mut format_type,
            &mut h_store,
            &mut h_msg,
            std::ptr::null_mut(),
        )
    };
    if ok == 0 || h_store.is_null() {
        if !h_msg.is_null() {
            unsafe { CryptMsgClose(h_msg); }
        }
        return false;
    }

    let mut matched = false;
    let mut prev = std::ptr::null();
    loop {
        let cert = unsafe { CertEnumCertificatesInStore(h_store, prev) };
        if cert.is_null() {
            break;
        }
        let mut hash_buf = [0u8; 20];
        let mut hash_len: u32 = hash_buf.len() as u32;
        let got = unsafe {
            CertGetCertificateContextProperty(
                cert,
                CERT_SHA1_HASH_PROP_ID,
                hash_buf.as_mut_ptr() as *mut core::ffi::c_void,
                &mut hash_len,
            )
        };
        if got != 0 && hash_len == 20 {
            let hex: String = hash_buf.iter().map(|b| format!("{b:02X}")).collect();
            if hex.eq_ignore_ascii_case(expected_sha1_hex) {
                matched = true;
                unsafe { CertFreeCertificateContext(cert); }
                break;
            }
        }
        prev = cert;
    }
    unsafe {
        CertCloseStore(h_store, 0);
        if !h_msg.is_null() {
            CryptMsgClose(h_msg);
        }
    }
    matched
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
    status == 0 && verify_embedded_signer_thumbprint(&wide, STORM_CERT_THUMBPRINT_SHA1)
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
    // Fail-closed: mandatory SHA-256 checksum in release notes on every platform
    let Some(expected_hex) = extract_expected_sha256(&info.notes, &info.asset_name) else {
        return Err("Update release notes missing mandatory SHA-256 checksum".to_string());
    };

    let updates_dir = crate::storage::updates_dir();
    let dest = updates_dir.join(&safe_name);
    let part = updates_dir.join(format!("{safe_name}.part.{}", std::process::id()));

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
    use tokio::io::AsyncWriteExt;
    let mut hasher = Sha256::new();
    let total = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&part)
        .await
        .map_err(|e| format!("Cannot create update file: {e}"))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 255;

    let download_res: Result<(), String> = async {
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| format!("Stream error: {e}"))?;
            if downloaded.saturating_add(bytes.len() as u64) > 300 * 1024 * 1024 {
                return Err("Update package exceeds 300 MB safety cap".to_string());
            }
            hasher.update(&bytes);
            file.write_all(&bytes)
                .await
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
        file.flush().await.map_err(|e| e.to_string())?;
        let _ = file.sync_all().await;
        Ok(())
    }
    .await;
    drop(file);
    if let Err(e) = download_res {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(e);
    }

    let actual_hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if actual_hex != expected_hex {
        let _ = tokio::fs::remove_file(&part).await;
        return Err("SHA-256 verification failed for downloaded update".to_string());
    }
    let part_for_verify = part.clone();
    let sig_ok = tokio::task::spawn_blocking(move || verify_authenticode(&part_for_verify))
        .await
        .map_err(|e| format!("Authenticode task failed: {e}"))?;
    if !sig_ok {
        let _ = tokio::fs::remove_file(&part).await;
        return Err("Authenticode signature verification failed for downloaded update".to_string());
    }

    if tokio::fs::try_exists(&dest).await.unwrap_or(false) {
        let _ = tokio::fs::remove_file(&dest).await;
    }
    if let Err(e) = tokio::fs::rename(&part, &dest).await {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(format!("Failed to finalize update file: {e}"));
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

    #[test]
    fn parse_release_populates_dual_mirror_metadata() {
        let raw = serde_json::json!({
            "release": {
                "version": "9.9.9",
                "title": "STORM READER 9.9.9",
                "notes": "> *Тестовый релиз.*",
                "createdAt": "2026-12-24T12:00:00Z",
                "html_url": "https://0.0.0.0:4000/programs/STORM_READER?tab=releases",
                "assets": [
                    {
                        "name": "STORM_READER_9.9.9_Setup.exe",
                        "download_url": "https://stormgamesworld.ru/files/STORM_READER_9.9.9_Setup.exe",
                        "sizeBytes": 58000000
                    }
                ]
            }
        });
        let info = parse_release_json(&raw, "stormgamesworld").expect("parsed");
        assert!(info.has_update);
        assert_eq!(info.published_at, "2026-12-24T12:00:00Z");
        assert_eq!(info.sgw_release_url, "https://stormgamesworld.ru/programs?repo=STORM_READER");
        assert!(!info.sgw_download_url.is_empty());
        assert_eq!(info.sgw_asset_size, 58000000);
    }

    #[test]
    fn mirror_version_mismatch_is_filtered_out() {
        let sgw = UpdateInfo {
            latest_version: "1.0.14".to_string(),
            download_url: "https://stormgamesworld.ru/files/old.exe".to_string(),
            asset_name: "old.exe".to_string(),
            asset_size: 100,
            release_url: "https://stormgamesworld.ru/programs?repo=STORM_READER".to_string(),
            ..Default::default()
        };
        let gh = UpdateInfo {
            latest_version: "1.0.15".to_string(),
            download_url: "https://github.com/ReiKatari/STORM_READER/releases/download/1.0.15/new.exe".to_string(),
            asset_name: "new.exe".to_string(),
            asset_size: 200,
            release_url: "https://github.com/ReiKatari/STORM_READER/releases/tag/1.0.15".to_string(),
            ..Default::default()
        };
        let mut chosen = gh.clone();
        populate_matching_mirrors(&mut chosen, Some(sgw), Some(gh));
        assert!(chosen.sgw_download_url.is_empty());
        assert!(chosen.sgw_release_url.is_empty());
        assert_eq!(chosen.github_asset_name, "new.exe");
        assert_eq!(chosen.github_asset_size, 200);
    }

    #[tokio::test]
    async fn download_installer_fails_closed_without_sha256() {
        let client = reqwest::Client::new();
        let info = UpdateInfo {
            latest_version: "9.9.9".to_string(),
            download_url: "https://github.com/ReiKatari/STORM_READER/releases/download/9.9.9/STORM_READER_9.9.9_Setup.exe".to_string(),
            asset_name: "STORM_READER_9.9.9_Setup.exe".to_string(),
            notes: "Release notes without checksum".to_string(),
            ..Default::default()
        };
        let err = download_installer(&client, &info, |_, _, _| {}).await.unwrap_err();
        assert!(err.contains("SHA-256"), "unexpected err: {err}");
    }
}
