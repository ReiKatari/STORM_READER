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
        if lower.ends_with("_setup.exe") || lower.ends_with("setup.exe") {
            return (name, url);
        }
        if fallback.0.is_empty() && lower.ends_with(".exe") {
            fallback = (name, url);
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

pub async fn download_installer<F>(
    client: &reqwest::Client,
    url: &str,
    asset_name: &str,
    mut on_progress: F,
) -> Result<PathBuf, String>
where
    F: FnMut(u64, u64, u8),
{
    let safe_name = if asset_name.trim().is_empty() {
        "STORM_READER_Setup.exe".to_string()
    } else {
        asset_name
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(*c, '_' | '-' | '.'))
            .collect()
    };
    let dest = std::env::temp_dir().join(safe_name);

    let resp = client
        .get(url)
        .timeout(Duration::from_secs(300))
        .header("User-Agent", format!("STORM-READER/{}", current_version()))
        .send()
        .await
        .map_err(|e| format!("Download request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut file = std::fs::File::create(&dest).map_err(|e| format!("Cannot create temp file: {e}"))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 255;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Stream error: {e}"))?;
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
}
