use std::collections::{BTreeMap, BTreeSet};
use std::error::Error as StdError;
use std::io::Cursor;
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chrono::Utc;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::GenericImageView;
use rand::Rng;
use regex::Regex;
use reqwest::header::{
    HeaderMap, HeaderValue, ACCEPT, CONNECTION, CONTENT_TYPE, COOKIE, ORIGIN, REFERER, SET_COOKIE,
    USER_AGENT,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::formats;
use crate::models::{
    BookContent, SelfPubBookStatus, SelfPubPreview, SelfPubPreviewChapter, SelfPubPushOptions,
    SelfPubPushResult, SelfPubRemoteBook, SelfPubStatus,
};
use crate::selfpub_meta::{
    self, SelfPubAutoMeta, SelfPubGenreEntry, SelfPubTagEntry, SelfPubVerifyItem,
    SelfPubVerifyReport, AUDIOBOOK_NONE, PROOF_CHOICE_OWNER_ARCHIVE,
};
use crate::storage;

const SELFPUB_ORIGIN: &str = "https://selfpub.ru";
const ACCOUNT_DEFAULT_AUTHOR_EMAIL_SHA256: &str =
    "c78480a1b0e3d67de0d8246962d8b62feea397819639cca655e762b32497a225";
const MAX_IMAGE_BYTES: usize = 4_800_000;
const TARGET_IMG_W: u32 = 1280;
const TARGET_IMG_H: u32 = 720;
fn escape_xml_text(raw: &str) -> String {
    strip_xml_control_chars(raw)
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub(crate) fn sanitize_selfpub_diag_text(raw: &str) -> String {
    static RE_EMAIL: OnceLock<Regex> = OnceLock::new();
    static RE_COOKIE_HDR: OnceLock<Regex> = OnceLock::new();
    static RE_AUTH_HDR: OnceLock<Regex> = OnceLock::new();
    static RE_SECRET: OnceLock<Regex> = OnceLock::new();
    let re_email = RE_EMAIL.get_or_init(|| {
        Regex::new(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}").expect("valid email regex")
    });
    let re_cookie_hdr = RE_COOKIE_HDR.get_or_init(|| {
        Regex::new(r#"(?i)\b(set-cookie|cookie)\s*[:=]\s*[^\r\n]+"#).expect("valid cookie hdr regex")
    });
    let re_auth_hdr = RE_AUTH_HDR.get_or_init(|| {
        Regex::new(r#"(?i)\b(authorization)\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+(?:\s+[A-Za-z0-9._~+/=\-]+)?)"#)
            .expect("valid auth hdr regex")
    });
    let re_secret = RE_SECRET.get_or_init(|| {
        Regex::new(
            r#"(?i)(?:["'])?\b(x-csrftoken|csrf(?:token)?|sessionid|sp_session|token)\b(?:["'])?\s*[:=]\s*(?:(?:bearer|basic|token)\s+)?(?:"[^"]*"|'[^']*'|[^\s,;}"']+)|\b(bearer|basic)\s+[A-Za-z0-9._~+/=\-]+"#,
        )
        .expect("valid secret regex")
    });
    let mut cleaned = String::with_capacity(raw.len().min(400));
    for ch in raw.chars() {
        match ch {
            '\u{2012}' | '\u{2013}' | '\u{2014}' | '\u{2015}' => cleaned.push('-'),
            '\u{2026}' => cleaned.push_str("..."),
            '\r' | '\n' | '\t' => cleaned.push(' '),
            c if c.is_control() => {}
            c => cleaned.push(c),
        }
    }
    let step1 = re_email.replace_all(&cleaned, "[EMAIL]");
    let step2 = re_auth_hdr.replace_all(&step1, |c: &regex::Captures| {
        format!("{}=[REDACTED]", &c[1])
    });
    let step3 = re_cookie_hdr.replace_all(&step2, |c: &regex::Captures| {
        format!("{}=[REDACTED]", &c[1])
    });
    let step4 = re_secret.replace_all(&step3, |c: &regex::Captures| {
        if let Some(k) = c.get(1) {
            format!("{}=[REDACTED]", k.as_str())
        } else if let Some(b) = c.get(2) {
            format!("{} [REDACTED]", b.as_str())
        } else {
            "[REDACTED]".to_string()
        }
    });
    let s = step4.trim();
    if s.chars().count() > 400 {
        let mut cut: String = s.chars().take(397).collect();
        cut.push_str("...");
        cut
    } else {
        s.to_string()
    }
}

fn selfpub_diag_enabled() -> bool {
    if cfg!(test) {
        return false;
    }
    for key in ["STORM_READER_TEST_MODE", "IS_TEST_RUN", "STORM_READER_NO_DIAG_LOG"] {
        if let Ok(v) = std::env::var(key) {
            let trimmed = v.trim();
            if !trimmed.is_empty() && trimmed != "0" && !trimmed.eq_ignore_ascii_case("false") {
                return false;
            }
        }
    }
    true
}

fn reset_selfpub_diag_log() {
    if !selfpub_diag_enabled() {
        return;
    }
    let path = crate::storage::data_dir().join("selfpub_last_push.log");
    let header = format!(
        "=== STORM READER SelfPub push {} ===\n",
        Utc::now().to_rfc3339()
    );
    if let Err(e) = std::fs::write(&path, header) {
        eprintln!("[SelfPub] diag log reset failed: {e}");
    }
}

fn append_selfpub_diag_line(line: &str) {
    if !selfpub_diag_enabled() {
        return;
    }
    const MAX_DIAG_BYTES: u64 = 64 * 1024;
    let path = crate::storage::data_dir().join("selfpub_last_push.log");
    let safe = sanitize_selfpub_diag_text(line);
    if safe.is_empty() {
        return;
    }
    let ts = Utc::now().format("%H:%M:%S%.3f");
    let entry = format!("[{ts}] {safe}\n");
    let cur_len = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if cur_len + (entry.len() as u64) > MAX_DIAG_BYTES {
        let trunc = format!("[{ts}] [log truncated at 64KB]\n{entry}");
        if let Err(e) = std::fs::write(&path, trunc) {
            eprintln!("[SelfPub] diag log rotate failed: {e}");
        }
        return;
    }
    match std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        Ok(mut f) => {
            use std::io::Write;
            if let Err(e) = f.write_all(entry.as_bytes()) {
                eprintln!("[SelfPub] diag log write failed: {e}");
            }
        }
        Err(e) => eprintln!("[SelfPub] diag log open failed: {e}"),
    }
}

pub(crate) fn build_init_fb2_xml(title: &str) -> String {
    let cleaned = strip_xml_control_chars(title);
    let trimmed = cleaned.trim();
    let effective = if trimmed.is_empty() {
        "Новая книга"
    } else {
        trimmed
    };
    let escaped = escape_xml_text(effective);
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\" xmlns:xlink=\"http://www.w3.org/1999/xlink\">\n\
          <description>\n\
           <title-info>\n\
            <book-title>{escaped}</book-title>\n\
            <lang>ru</lang>\n\
           </title-info>\n\
          </description>\n\
          <body>\n\
           <title><p>{escaped}</p></title>\n\
           <section>\n\
            <p>&#160;</p>\n\
           </section>\n\
          </body>\n\
         </FictionBook>"
    )
}

pub(crate) fn build_empty_chapter_fb2_xml() -> String {
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
     <FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\" xmlns:xlink=\"http://www.w3.org/1999/xlink\">\n\
      <description>\n\
      </description>\n\
      <body>\n\
       <section>\n\
        <p></p>\n\
       </section>\n\
      </body>\n\
     </FictionBook>"
        .to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct StoredSelfPubSession {
    cookies: BTreeMap<String, String>,
    email: String,
    author_name: String,
    user_id: Option<u64>,
    updated_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SelfPubTarget {
    pub book_id: u64,
    pub chapter_id: Option<u64>,
    pub editor_url: String,
    pub master_url: String,
}

#[derive(Debug, Clone)]
pub struct DraftChapterInfo {
    pub id: u64,
    pub name: String,
    pub is_published: bool,
    pub status: String,
}

pub(crate) fn is_chapter_status_validating(status: &str) -> bool {
    status.trim().eq_ignore_ascii_case("VALIDATING_FILE")
}

pub(crate) fn is_chapter_status_invalid(status: &str) -> bool {
    status.trim().eq_ignore_ascii_case("FILE_INVALID")
}

pub(crate) fn parse_book_file_converting_status(json: &Value) -> String {
    json.pointer("/result/status")
        .or_else(|| json.get("status"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase()
}

pub(crate) fn is_book_file_converting_pending(status: &str) -> bool {
    matches!(
        status.trim().to_ascii_uppercase().as_str(),
        "NEW" | "CONVERTING" | "VALIDATING_FILE" | "IN_PROCESS" | "PROCESSING"
    )
}

pub(crate) fn is_book_file_converting_failed(status: &str) -> bool {
    matches!(
        status.trim().to_ascii_uppercase().as_str(),
        "ERROR" | "INVALID" | "FILE_INVALID" | "FAILED"
    )
}

#[derive(Debug, Clone)]
pub enum PlannedBlock {
    Header {
        id: String,
        level: u8,
        text: String,
    },
    Paragraph {
        id: String,
        text: String,
    },
    Epigraph {
        id: String,
        main_text: String,
        secondary_text: String,
    },
    Poem {
        id: String,
        main_text: String,
        secondary_text: String,
    },
    Quote {
        id: String,
        main_text: String,
        secondary_text: String,
    },
    Image {
        id: String,
        source_ref: String,
        #[allow(dead_code)]
        caption: String,
    },
    TrialEnd {
        id: String,
    },
}

pub struct EditorJsPlan {
    pub blocks: Vec<PlannedBlock>,
    pub chapters: Vec<SelfPubPreviewChapter>,
    pub total_chapters: usize,
    pub total_paragraphs: usize,
    pub total_images: usize,
    pub total_chars: usize,
    pub warnings: Vec<String>,
}

#[derive(Clone)]
pub struct SelfPubClient {
    http: reqwest::Client,
    session: Arc<Mutex<StoredSelfPubSession>>,
}

impl SelfPubClient {
    pub fn new(http: reqwest::Client) -> Self {
        let loaded = storage::load_selfpub_session_raw()
            .and_then(|raw| serde_json::from_str::<StoredSelfPubSession>(&raw).ok())
            .unwrap_or_default();
        Self {
            http,
            session: Arc::new(Mutex::new(loaded)),
        }
    }

    pub fn status(&self) -> SelfPubStatus {
        let s = self.session.lock().unwrap_or_else(|e| e.into_inner());
        let has_auth = s.cookies.contains_key("sessionid") || s.cookies.contains_key("SP_SESSION");
        SelfPubStatus {
            authenticated: has_auth,
            email: s.email.clone(),
            author_name: s.author_name.clone(),
            user_id: s.user_id,
            updated_at: s.updated_at.clone(),
        }
    }

    fn persist(&self) -> Result<(), String> {
        let raw = {
            let s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            serde_json::to_string(&*s).map_err(|e| e.to_string())?
        };
        storage::save_selfpub_session_raw(&raw)
    }

    fn absorb_cookies(&self, headers: &HeaderMap) {
        let mut auth_changed = false;
        {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            for val in headers.get_all(SET_COOKIE).iter() {
                if let Ok(text) = val.to_str() {
                    if let Some(pair) = text.split(';').next() {
                        if let Some((k, v)) = pair.split_once('=') {
                            let key = k.trim();
                            let value = v.trim();
                            if !key.is_empty() {
                                let is_auth_key = matches!(key, "sessionid" | "SP_SESSION" | "csrftoken");
                                if value.is_empty() || text.to_ascii_lowercase().contains("max-age=0") {
                                    if s.cookies.remove(key).is_some() && is_auth_key {
                                        auth_changed = true;
                                    }
                                } else {
                                    let prev = s.cookies.insert(key.to_string(), value.to_string());
                                    if is_auth_key && prev.as_deref() != Some(value) {
                                        auth_changed = true;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        if auth_changed && self.status().authenticated {
            let _ = self.persist();
        }
    }

    fn cookie_header_value(&self) -> String {
        let s = self.session.lock().unwrap_or_else(|e| e.into_inner());
        s.cookies
            .iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    fn csrf_token(&self) -> String {
        let s = self.session.lock().unwrap_or_else(|e| e.into_inner());
        s.cookies.get("csrftoken").cloned().unwrap_or_default()
    }

    fn build_headers(&self, referer: &str, json_ct: bool, csrf: bool) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert(ACCEPT, HeaderValue::from_static("application/json"));
        h.insert(
            USER_AGENT,
            HeaderValue::from_static("Mozilla/5.0 (Windows NT 10.0; Win64; x64) STORM-READER/1.0"),
        );
        h.insert(ORIGIN, HeaderValue::from_static(SELFPUB_ORIGIN));
        if let Ok(rv) = HeaderValue::from_str(referer) {
            h.insert(REFERER, rv);
        }
        let ck = self.cookie_header_value();
        if !ck.is_empty() {
            if let Ok(cv) = HeaderValue::from_str(&ck) {
                h.insert(COOKIE, cv);
            }
        }
        if json_ct {
            h.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        }
        if csrf {
            let tok = self.csrf_token();
            if !tok.is_empty() {
                if let Ok(tv) = HeaderValue::from_str(&tok) {
                    h.insert("X-CSRFToken", tv);
                }
            }
        }
        h
    }

    pub async fn ensure_csrf(&self) -> Result<String, String> {
        let existing = self.csrf_token();
        if !existing.is_empty() {
            return Ok(existing);
        }
        let resp = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/account/csrftoken/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/account/login/"), false, false))
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| format!("SelfPub CSRF request failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let json: Value = resp.json().await.unwrap_or(Value::Null);
        if let Some(tok) = json.pointer("/result/token").and_then(|v| v.as_str()) {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            s.cookies.insert("csrftoken".to_string(), tok.to_string());
            return Ok(tok.to_string());
        }
        Ok(self.csrf_token())
    }

    async fn refresh_csrf(&self) -> Result<String, String> {
        {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            s.cookies.remove("csrftoken");
        }
        self.ensure_csrf().await
    }

    pub async fn fetch_my_info(&self) -> Result<SelfPubStatus, String> {
        let resp = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/account/info/my/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| format!("SelfPub account info failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        if !resp.status().is_success() {
            if matches!(
                resp.status(),
                reqwest::StatusCode::UNAUTHORIZED | reqwest::StatusCode::FORBIDDEN
            ) {
                let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
                *s = StoredSelfPubSession::default();
                storage::delete_selfpub_session();
            }
            return Err("ERR:err_sp_not_auth".to_string());
        }
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid account JSON: {e}"))?;
        let res = json.get("result").unwrap_or(&json);
        let email = res
            .get("email")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let first = res.get("first_name").and_then(|v| v.as_str()).unwrap_or("");
        let last = res.get("last_name").and_then(|v| v.as_str()).unwrap_or("");
        let full = [first, last]
            .into_iter()
            .filter(|p| !p.trim().is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let author_name = if full.is_empty() {
            res.get("nickname")
                .or_else(|| res.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or(&email)
                .to_string()
        } else {
            full
        };
        let user_id = res.get("id").and_then(|v| v.as_u64());
        {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            s.email = email;
            s.author_name = author_name;
            s.user_id = user_id;
            s.updated_at = Some(Utc::now().to_rfc3339());
        }
        let _ = self.persist();
        Ok(self.status())
    }

    pub async fn login(&self, email: &str, password: &str) -> Result<SelfPubStatus, String> {
        let email = email.trim();
        if email.is_empty() || password.is_empty() {
            return Err("ERR:err_sp_creds_required".to_string());
        }
        self.ensure_csrf().await?;
        let body = json!({ "email": email, "password": password }).to_string();
        let resp = self
            .http
            .post(format!("{SELFPUB_ORIGIN}/api/account/login/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/account/login/"), true, true))
            .body(body)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("SelfPub login failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            let msg = extract_api_errors(&text).unwrap_or_else(|| format!("Login HTTP {status}"));
            return Err(msg);
        }
        if let Some(err) = extract_api_errors(&text) {
            return Err(err);
        }
        self.fetch_my_info().await
    }

    pub async fn login_with_cookie_header(&self, raw_cookie: &str) -> Result<SelfPubStatus, String> {
        let trimmed = raw_cookie.trim();
        if trimmed.is_empty() {
            return Err("ERR:err_sp_empty_cookie".to_string());
        }
        {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            s.cookies.clear();
            for part in trimmed.split(';') {
                if let Some((k, v)) = part.split_once('=') {
                    let key = k.trim();
                    let val = v.trim();
                    if !key.is_empty() && !val.is_empty() {
                        s.cookies.insert(key.to_string(), val.to_string());
                    }
                }
            }
        }
        let _ = self.ensure_csrf().await;
        match self.fetch_my_info().await {
            Ok(st) => Ok(st),
            Err(e) => {
                {
                    let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
                    *s = StoredSelfPubSession::default();
                }
                storage::delete_selfpub_session();
                Err(format!("Cookie rejected by SelfPub: {e}"))
            }
        }
    }

    pub async fn logout(&self) -> SelfPubStatus {
        let _ = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/account/logout/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
            .timeout(Duration::from_secs(10))
            .send()
            .await;
        {
            let mut s = self.session.lock().unwrap_or_else(|e| e.into_inner());
            *s = StoredSelfPubSession::default();
        }
        storage::delete_selfpub_session();
        self.status()
    }

    pub async fn list_my_books(&self, state: &str) -> Result<Vec<SelfPubRemoteBook>, String> {
        let st = match state {
            "published" | "moderation" | "unpublished" => state,
            _ => "unpublished",
        };
        let referer = format!("{SELFPUB_ORIGIN}/books/ebooks/?state={st}");
        let mut next_url: Option<String> =
            Some(format!("{SELFPUB_ORIGIN}/api/books/my_books/texts/?state={st}"));
        let mut visited: BTreeSet<String> = BTreeSet::new();
        let mut all_items: Vec<Value> = Vec::new();

        const MAX_PAGES: usize = 10;
        for _ in 0..MAX_PAGES {
            let Some(url) = next_url.take() else {
                break;
            };
            if !visited.insert(url.clone()) {
                break;
            }
            let resp = self
                .http
                .get(&url)
                .headers(self.build_headers(&referer, false, false))
                .timeout(Duration::from_secs(20))
                .send()
                .await
                .map_err(|e| format!("Failed to fetch SelfPub books: {e}"))?;
            self.absorb_cookies(resp.headers());
            if !resp.status().is_success() {
                return Err(format!("SelfPub returned HTTP {}", resp.status()));
            }
            let json: Value = resp.json().await.map_err(|e| e.to_string())?;
            let page_arr = json
                .get("result")
                .and_then(|v| v.as_array())
                .or_else(|| json.get("results").and_then(|v| v.as_array()))
                .or_else(|| json.as_array())
                .cloned()
                .unwrap_or_default();
            all_items.extend(page_arr);

            next_url = resolve_selfpub_next_page_url(&json);
        }

        Ok(filter_remote_books_for_state(&all_items, st))
    }

    pub async fn create_book(&self, name: &str, is_draft: bool) -> Result<SelfPubTarget, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("ERR:err_sp_title_required".to_string());
        }
        self.ensure_csrf().await?;
        let body = json!({
            "is_draft": is_draft,
            "name": trimmed,
            "is_free_fanfic": false,
        })
        .to_string();

        const BACKOFF_MS: [u64; 2] = [700, 1800];
        let mut last_err = String::new();
        let mut created_json: Option<Value> = None;

        for attempt in 0..3usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                }
            }
            let mut h = self.build_headers(&format!("{SELFPUB_ORIGIN}/books/new"), true, true);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .post(format!("{SELFPUB_ORIGIN}/api/books/my_books/"))
                .headers(h)
                .body(body.clone())
                .timeout(Duration::from_secs(20))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 2 {
                        let _ = self.refresh_csrf().await;
                        last_err =
                            api_err.unwrap_or_else(|| format!("Create book HTTP {status}"));
                        eprintln!(
                            "[SelfPub] create_book attempt={}/3 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        continue;
                    }
                    if !status.is_success() {
                        let err =
                            api_err.unwrap_or_else(|| format!("Create book HTTP {status}"));
                        if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 2
                        {
                            eprintln!(
                                "[SelfPub] create_book attempt={}/3 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        if is_retryable_selfpub_error(&err) && attempt < 2 {
                            eprintln!(
                                "[SelfPub] create_book attempt={}/3 status={} retryable_api_err",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    let parsed: Value =
                        serde_json::from_str(&text).map_err(|e| format!("create_book JSON error: {e}"))?;
                    created_json = Some(parsed);
                    break;
                }
                Err(e) => {
                    last_err = format!("Failed to create book: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] create_book attempt={}/3 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }

        let json = created_json.ok_or_else(|| {
            if last_err.is_empty() {
                "Failed to create book".to_string()
            } else {
                last_err
            }
        })?;
        let book_id = json
            .pointer("/result/id")
            .or_else(|| json.get("id"))
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "SelfPub create_book response missing book id".to_string())?;
        let is_chapter_draft = json
            .pointer("/result/is_chapter_draft")
            .or_else(|| json.get("is_chapter_draft"))
            .and_then(|v| v.as_bool())
            .unwrap_or(is_draft);

        // Initialize valid UTF-8 FB2 manuscript and wait for SelfPub import/editor readiness
        if !is_chapter_draft {
            self.init_empty_book_file(book_id, trimmed, false).await?;
            if let Err(e) = self.wait_for_book_editor_ready(book_id, false).await {
                eprintln!("[SelfPub] create_book book={book_id} readiness warning: {e}");
            }
        } else {
            let existing = self.list_draft_chapters(book_id).await.unwrap_or_default();
            if existing.is_empty() {
                let known = BTreeSet::new();
                if let Err(chap_err) = self.create_draft_chapter(book_id, &known).await {
                    eprintln!(
                        "[SelfPub] create_book book={book_id} initial chapter create failed ({chap_err}), trying init_empty_book_file"
                    );
                    self.init_empty_book_file(book_id, trimmed, true).await?;
                }
            }
            if let Err(e) = self.wait_for_book_editor_ready(book_id, true).await {
                eprintln!("[SelfPub] create_book book={book_id} chapter-draft readiness warning: {e}");
            }
        }

        Ok(SelfPubTarget {
            book_id,
            chapter_id: None,
            editor_url: format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?"),
            master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
        })
    }

    pub async fn init_empty_book_file(
        &self,
        book_id: u64,
        title: &str,
        is_draft: bool,
    ) -> Result<(), String> {
        const BACKOFF_MS: [u64; 3] = [800, 1800, 3500];
        self.ensure_csrf().await?;
        let fb2_xml = build_init_fb2_xml(title);
        let file_name = format!("book_{book_id}.fb2");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        let url = format!("{SELFPUB_ORIGIN}/api/books/file/{book_id}/");
        let mut last_err = String::new();

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                }
            }
            let boundary = format!("----StormReader{}", gen_block_id());
            let mut body = Vec::with_capacity(fb2_xml.len() + 384);
            append_multipart_field(
                &mut body,
                &boundary,
                "is_draft",
                if is_draft { "true" } else { "false" },
            );
            append_multipart_field(&mut body, &boundary, "file_name", &file_name);
            append_multipart_file(
                &mut body,
                &boundary,
                "content",
                "newbook.fb2",
                "text/xml",
                fb2_xml.as_bytes(),
            );
            body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());

            let mut h = self.build_headers(&referer, false, true);
            if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                h.insert(CONTENT_TYPE, ct);
            }
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .put(&url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(30))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        let _ = self.refresh_csrf().await;
                        last_err = api_err
                            .unwrap_or_else(|| format!("init_empty_book_file HTTP {status}"));
                        eprintln!(
                            "[SelfPub] init_empty_book_file book={book_id} attempt={}/4 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        continue;
                    }
                    if !status.is_success() {
                        let err = api_err
                            .unwrap_or_else(|| format!("init_empty_book_file HTTP {status}"));
                        if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 3
                        {
                            eprintln!(
                                "[SelfPub] init_empty_book_file book={book_id} attempt={}/4 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        if is_retryable_selfpub_error(&err) && attempt < 3 {
                            eprintln!(
                                "[SelfPub] init_empty_book_file book={book_id} attempt={}/4 status={} retryable_api_err",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    return Ok(());
                }
                Err(e) => {
                    last_err = format!("init_empty_book_file failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] init_empty_book_file book={book_id} attempt={}/4 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    async fn wait_for_book_meta_not_importing(
        &self,
        book_id: u64,
        on_progress: Option<&(dyn Fn(&str, &str) + Send + Sync)>,
    ) -> Result<(Value, SelfPubBookStatus), String> {
        const BACKOFF_MS: [u64; 6] = [700, 1200, 2000, 3000, 4000, 5000];
        for attempt in 0..=BACKOFF_MS.len() {
            let meta = self.get_book_meta(book_id).await?;
            let st = parse_book_edit_status(book_id, &meta);
            if !is_transient_import_lock(&st) {
                return Ok((meta, st));
            }
            if attempt >= BACKOFF_MS.len() {
                return Ok((meta, st));
            }
            let wait_ms = BACKOFF_MS[attempt];
            eprintln!(
                "[SelfPub] wait_for_book_not_importing book={book_id} attempt={}/{} status=importing wait_ms={wait_ms}",
                attempt + 1,
                BACKOFF_MS.len() + 1
            );
            if let Some(cb) = on_progress {
                cb("prepare", "importing");
            }
            tokio::time::sleep(Duration::from_millis(wait_ms)).await;
        }
        let meta = self.get_book_meta(book_id).await?;
        let st = parse_book_edit_status(book_id, &meta);
        Ok((meta, st))
    }

    async fn wait_for_book_not_importing(
        &self,
        book_id: u64,
        on_progress: Option<&(dyn Fn(&str, &str) + Send + Sync)>,
    ) -> Result<SelfPubBookStatus, String> {
        self.wait_for_book_meta_not_importing(book_id, on_progress)
            .await
            .map(|(_, st)| st)
    }

    async fn wait_for_book_file_ready(&self, book_id: u64) -> Result<(), String> {
        const BACKOFF_MS: [u64; 5] = [600, 1000, 1600, 2400, 3200];
        let url = format!("{SELFPUB_ORIGIN}/api/books/file/{book_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        for attempt in 0..=BACKOFF_MS.len() {
            let mut h = self.build_headers(&referer, false, false);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .get(&url)
                .headers(h)
                .timeout(Duration::from_secs(20))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    if matches!(status_u16, 404 | 405 | 501) {
                        return Ok(());
                    }
                    let text = resp.text().await.unwrap_or_default();
                    if !status.is_success() {
                        if status == reqwest::StatusCode::UNAUTHORIZED {
                            return Err("ERR:err_sp_not_auth".to_string());
                        }
                        if attempt < BACKOFF_MS.len() && is_transient_http_status(status) {
                            tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt])).await;
                            continue;
                        }
                        append_selfpub_diag_line(&format!(
                            "wait_for_book_file_ready book={book_id} http={status_u16} non_fatal"
                        ));
                        return Ok(());
                    }
                    let parsed: Value = match serde_json::from_str(&text) {
                        Ok(v) => v,
                        Err(_) => return Ok(()),
                    };
                    let conv_status = parse_book_file_converting_status(&parsed);
                    append_selfpub_diag_line(&format!(
                        "wait_for_book_file_ready book={book_id} attempt={} status={conv_status}",
                        attempt + 1
                    ));
                    if is_book_file_converting_failed(&conv_status) {
                        return Err(format!(
                            "SelfPub book file conversion failed (status={conv_status})"
                        ));
                    }
                    if is_book_file_converting_pending(&conv_status) {
                        if attempt < BACKOFF_MS.len() {
                            tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt])).await;
                            continue;
                        }
                        return Ok(());
                    }
                    return Ok(());
                }
                Err(e) => {
                    append_selfpub_diag_line(&format!(
                        "wait_for_book_file_ready book={book_id} net_err={}",
                        format_error_chain(&e)
                    ));
                    if attempt < BACKOFF_MS.len() {
                        tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt])).await;
                        continue;
                    }
                    return Ok(());
                }
            }
        }
        Ok(())
    }

    async fn wait_for_chapters_not_validating(
        &self,
        book_id: u64,
        target_cid: Option<u64>,
    ) -> Result<Vec<DraftChapterInfo>, String> {
        const BACKOFF_MS: [u64; 8] = [500, 800, 1100, 1400, 1800, 2200, 2600, 3000];
        let mut last_list = Vec::new();
        for attempt in 0..=BACKOFF_MS.len() {
            let list = self.list_draft_chapters(book_id).await?;
            let any_validating = list.iter().any(|c| is_chapter_status_validating(&c.status));
            let missing_target = target_cid
                .map(|cid| !list.iter().any(|c| c.id == cid))
                .unwrap_or(false)
                && attempt < 3;
            let status_summary = if let Some(cid) = target_cid {
                list.iter()
                    .find(|c| c.id == cid)
                    .map(|c| c.status.clone())
                    .unwrap_or_else(|| "MISSING".to_string())
            } else {
                list.iter()
                    .filter(|c| is_chapter_status_validating(&c.status))
                    .count()
                    .to_string()
            };
            last_list = list;
            if !any_validating && !missing_target {
                if attempt > 0 {
                    append_selfpub_diag_line(&format!(
                        "chapters_settled book={book_id} target={target_cid:?} attempts={} status={status_summary}",
                        attempt + 1
                    ));
                }
                return Ok(last_list);
            }
            if attempt >= BACKOFF_MS.len() {
                append_selfpub_diag_line(&format!(
                    "chapters_wait_timeout book={book_id} target={target_cid:?} status={status_summary}"
                ));
                return Ok(last_list);
            }
            let wait_ms = BACKOFF_MS[attempt];
            eprintln!(
                "[SelfPub] wait_for_chapters_not_validating book={book_id} target={target_cid:?} attempt={}/{} status={status_summary} wait_ms={wait_ms}",
                attempt + 1,
                BACKOFF_MS.len() + 1
            );
            append_selfpub_diag_line(&format!(
                "chapters_validating book={book_id} target={target_cid:?} attempt={} status={status_summary} wait_ms={wait_ms}",
                attempt + 1
            ));
            tokio::time::sleep(Duration::from_millis(wait_ms)).await;
        }
        Ok(last_list)
    }

    async fn wait_for_book_editor_ready(
        &self,
        book_id: u64,
        is_chapter_draft: bool,
    ) -> Result<(), String> {
        let st = self.wait_for_book_not_importing(book_id, None).await?;
        if !st.can_edit {
            return Err(book_status_error_code(&st));
        }
        if is_chapter_draft {
            if let Err(e) = self.wait_for_chapters_not_validating(book_id, None).await {
                if e == "ERR:err_sp_not_auth" {
                    return Err(e);
                }
                append_selfpub_diag_line(&format!(
                    "wait_for_book_editor_ready book={book_id} chapters_wait_warn={e}"
                ));
            }
        } else {
            self.wait_for_book_file_ready(book_id).await?;
        }

        const PROBE_BACKOFF_MS: [u64; 4] = [600, 1200, 2000, 3000];
        let mut last_err = String::new();
        for attempt in 0..=PROBE_BACKOFF_MS.len() {
            if is_chapter_draft {
                match self.list_draft_chapters_once(book_id, attempt > 0).await {
                    Ok(chs) if !chs.is_empty() => {
                        let cid = chs[0].id;
                        let chap_target = SelfPubTarget {
                            book_id,
                            chapter_id: Some(cid),
                            editor_url: format!(
                                "{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={cid}"
                            ),
                            master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
                        };
                        match self.get_editor_blocks_once(&chap_target, attempt > 0).await {
                            Ok(_) => return Ok(()),
                            Err((status, err)) => {
                                if err != "ERR:err_sp_not_auth"
                                    && (status == 0 || is_retryable_chapter_op_error(status, &err))
                                    && attempt < PROBE_BACKOFF_MS.len()
                                {
                                    eprintln!(
                                        "[SelfPub] wait_for_book_editor_ready book={book_id} ch={cid} attempt={}/{} status={status} waiting",
                                        attempt + 1,
                                        PROBE_BACKOFF_MS.len() + 1
                                    );
                                    last_err = err;
                                    tokio::time::sleep(Duration::from_millis(
                                        PROBE_BACKOFF_MS[attempt],
                                    ))
                                    .await;
                                    continue;
                                }
                                return Err(err);
                            }
                        }
                    }
                    Ok(_) => {
                        if attempt < PROBE_BACKOFF_MS.len() {
                            tokio::time::sleep(Duration::from_millis(PROBE_BACKOFF_MS[attempt]))
                                .await;
                            continue;
                        }
                        return Ok(());
                    }
                    Err((status, err)) => {
                        if err != "ERR:err_sp_not_auth"
                            && (status == 0 || is_retryable_chapter_op_error(status, &err))
                            && attempt < PROBE_BACKOFF_MS.len()
                        {
                            eprintln!(
                                "[SelfPub] wait_for_book_editor_ready book={book_id} chapters attempt={}/{} status={status} waiting",
                                attempt + 1,
                                PROBE_BACKOFF_MS.len() + 1
                            );
                            last_err = err;
                            tokio::time::sleep(Duration::from_millis(PROBE_BACKOFF_MS[attempt]))
                                .await;
                            continue;
                        }
                        return Err(err);
                    }
                }
            } else {
                let target = SelfPubTarget {
                    book_id,
                    chapter_id: None,
                    editor_url: format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?"),
                    master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
                };
                match self.get_editor_blocks_once(&target, attempt > 0).await {
                    Ok(blocks) if !blocks.is_empty() => return Ok(()),
                    Ok(_) => {
                        if attempt < PROBE_BACKOFF_MS.len() {
                            eprintln!(
                                "[SelfPub] wait_for_book_editor_ready book={book_id} attempt={}/{} blocks=0 waiting",
                                attempt + 1,
                                PROBE_BACKOFF_MS.len() + 1
                            );
                            tokio::time::sleep(Duration::from_millis(PROBE_BACKOFF_MS[attempt]))
                                .await;
                            continue;
                        }
                        return Ok(());
                    }
                    Err((status, err)) => {
                        if err != "ERR:err_sp_not_auth"
                            && (status == 0 || is_retryable_chapter_op_error(status, &err))
                            && attempt < PROBE_BACKOFF_MS.len()
                        {
                            eprintln!(
                                "[SelfPub] wait_for_book_editor_ready book={book_id} attempt={}/{} status={status} waiting",
                                attempt + 1,
                                PROBE_BACKOFF_MS.len() + 1
                            );
                            last_err = err;
                            tokio::time::sleep(Duration::from_millis(PROBE_BACKOFF_MS[attempt]))
                                .await;
                            continue;
                        }
                        return Err(err);
                    }
                }
            }
        }
        if last_err.is_empty() {
            Ok(())
        } else {
            Err(last_err)
        }
    }

    pub async fn get_book_meta(&self, book_id: u64) -> Result<Value, String> {
        const BACKOFF_MS: [u64; 2] = [600, 1500];
        let url = format!("{SELFPUB_ORIGIN}/api/books/master/meta/{book_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        let mut last_err = String::new();

        for attempt in 0..3usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
            }
            let mut h = self.build_headers(&referer, false, false);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .get(&url)
                .headers(h)
                .timeout(Duration::from_secs(15))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    if matches!(
                        status,
                        reqwest::StatusCode::UNAUTHORIZED | reqwest::StatusCode::FORBIDDEN
                    ) {
                        return Err("ERR:err_sp_not_auth".to_string());
                    }
                    let api_err = extract_api_errors(&text);
                    if !status.is_success() {
                        let err = api_err
                            .unwrap_or_else(|| format!("get_book_meta HTTP {status}"));
                        if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 2
                        {
                            eprintln!(
                                "[SelfPub] get_book_meta book={book_id} attempt={}/3 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        if err != "ERR:err_sp_not_auth"
                            && is_retryable_selfpub_error(&err)
                            && attempt < 2
                        {
                            eprintln!(
                                "[SelfPub] get_book_meta book={book_id} attempt={}/3 status={} retryable_api_err",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    let json: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
                    return Ok(json.get("result").cloned().unwrap_or(json));
                }
                Err(e) => {
                    last_err = format!("get_book_meta failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] get_book_meta book={book_id} attempt={}/3 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    pub async fn get_book_edit_status(&self, book_id: u64) -> Result<SelfPubBookStatus, String> {
        if !self.status().authenticated {
            return Err("ERR:err_sp_not_auth".to_string());
        }
        let meta = self.get_book_meta(book_id).await?;
        Ok(parse_book_edit_status(book_id, &meta))
    }

    pub async fn update_book_meta(&self, book_id: u64, title: Option<&str>, annotation: Option<&str>) -> Result<Value, String> {
        self.ensure_csrf().await?;
        let mut obj = serde_json::Map::new();
        if let Some(t) = title {
            if !t.trim().is_empty() {
                obj.insert("title".to_string(), json!(t.trim()));
            }
        }
        if let Some(a) = annotation {
            obj.insert("annotation".to_string(), json!(a.trim()));
        }
        let resp = self
            .http
            .patch(format!("{SELFPUB_ORIGIN}/api/books/master/meta/{book_id}/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/{book_id}"), true, true))
            .body(Value::Object(obj).to_string())
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("update_book_meta failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("update_book_meta HTTP {status}")));
        }
        Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
    }

    pub async fn publish_book(&self, book_id: u64) -> Result<Value, String> {
        self.ensure_csrf().await?;
        let resp = self
            .http
            .post(format!("{SELFPUB_ORIGIN}/api/books/master/meta/{book_id}/publication/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/{book_id}"), true, true))
            .body("{}")
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("publish_book failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("Publish HTTP {status}")));
        }
        if let Some(err) = extract_api_errors(&text) {
            return Err(err);
        }
        Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
    }

    async fn get_editor_blocks_once(
        &self,
        target: &SelfPubTarget,
        close_conn: bool,
    ) -> Result<Vec<Value>, (u16, String)> {
        let url = match target.chapter_id {
            Some(cid) => format!(
                "{SELFPUB_ORIGIN}/api/editor/{}/?chapterId={cid}",
                target.book_id
            ),
            None => format!("{SELFPUB_ORIGIN}/api/editor/{}/", target.book_id),
        };
        let mut h = self.build_headers(&target.editor_url, false, false);
        if close_conn {
            h.insert(CONNECTION, HeaderValue::from_static("close"));
        }
        match self
            .http
            .get(&url)
            .headers(h)
            .timeout(Duration::from_secs(30))
            .send()
            .await
        {
            Ok(resp) => {
                self.absorb_cookies(resp.headers());
                let status = resp.status();
                let status_u16 = status.as_u16();
                let text = resp.text().await.unwrap_or_default();
                let api_err = extract_api_errors(&text);
                if !status.is_success() {
                    let err =
                        api_err.unwrap_or_else(|| format!("GET editor HTTP {status}"));
                    return Err((status_u16, err));
                }
                if let Some(err) = api_err {
                    return Err((status_u16, err));
                }
                let json: Value = serde_json::from_str(&text)
                    .map_err(|e| (status_u16, format!("Editor JSON error: {e}")))?;
                Ok(json
                    .get("result")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default())
            }
            Err(e) => Err((0, format!("GET editor blocks failed: {}", format_error_chain(&e)))),
        }
    }

    async fn get_editor_blocks(&self, target: &SelfPubTarget) -> Result<Vec<Value>, String> {
        const BACKOFF_MS: [u64; 3] = [600, 1400, 2800];
        let mut last_err = String::new();

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
            }
            match self.get_editor_blocks_once(target, attempt > 0).await {
                Ok(blocks) => return Ok(blocks),
                Err((status, err)) => {
                    if err == "ERR:err_sp_not_auth" || status == 401 {
                        return Err(err);
                    }
                    if attempt < 3 && (status == 0 || is_retryable_chapter_op_error(status, &err)) {
                        if status == 403 {
                            let _ = self.refresh_csrf().await;
                        }
                        eprintln!(
                            "[SelfPub] get_editor_blocks book={} ch={:?} attempt={}/4 status={} retryable",
                            target.book_id,
                            target.chapter_id,
                            attempt + 1,
                            status
                        );
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
            }
        }
        Err(last_err)
    }

    async fn list_draft_chapters_once(
        &self,
        book_id: u64,
        close_conn: bool,
    ) -> Result<Vec<DraftChapterInfo>, (u16, String)> {
        let url = format!("{SELFPUB_ORIGIN}/api/books/{book_id}/chapters/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?");
        let mut h = self.build_headers(&referer, false, false);
        if close_conn {
            h.insert(CONNECTION, HeaderValue::from_static("close"));
        }
        let resp = self
            .http
            .get(&url)
            .headers(h)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| (0, format!("list_draft_chapters failed: {}", format_error_chain(&e))))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let status_u16 = status.as_u16();
        let text = resp.text().await.unwrap_or_default();
        let api_err = extract_api_errors(&text);
        if !status.is_success() {
            let err =
                api_err.unwrap_or_else(|| format!("list_draft_chapters HTTP {status}"));
            return Err((status_u16, err));
        }
        if let Some(err) = api_err {
            return Err((status_u16, err));
        }
        let json: Value = serde_json::from_str(&text)
            .map_err(|e| (status_u16, format!("Chapters JSON error: {e}")))?;
        let arr = json
            .get("result")
            .and_then(|v| v.as_array())
            .or_else(|| json.as_array())
            .cloned()
            .unwrap_or_default();
        let mut out = Vec::with_capacity(arr.len());
        for item in arr {
            let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
                continue;
            };
            let name = item
                .get("name")
                .or_else(|| item.get("title"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let is_published = item
                .get("is_published")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let status = item
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            out.push(DraftChapterInfo {
                id,
                name,
                is_published,
                status,
            });
        }
        Ok(out)
    }

    pub async fn list_draft_chapters(&self, book_id: u64) -> Result<Vec<DraftChapterInfo>, String> {
        const BACKOFF_MS: [u64; 2] = [600, 1500];
        let mut last_err = String::new();
        for attempt in 0..3usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
            }
            match self.list_draft_chapters_once(book_id, attempt > 0).await {
                Ok(chs) => return Ok(chs),
                Err((status, err)) => {
                    if err == "ERR:err_sp_not_auth" || status == 401 {
                        return Err(err);
                    }
                    if attempt < 2 && (status == 0 || is_retryable_chapter_op_error(status, &err)) {
                        if status == 403 {
                            let _ = self.refresh_csrf().await;
                        }
                        eprintln!(
                            "[SelfPub] list_draft_chapters book={book_id} attempt={}/3 status={status} retryable",
                            attempt + 1
                        );
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
            }
        }
        Err(last_err)
    }

    pub async fn create_draft_chapter(
        &self,
        book_id: u64,
        known_ids: &BTreeSet<u64>,
    ) -> Result<u64, String> {
        let empty_chap_xml = build_empty_chapter_fb2_xml();
        self.create_draft_chapter_with_fb2(book_id, known_ids, &empty_chap_xml, "newChapter.fb2")
            .await
    }

    async fn create_draft_chapter_with_fb2(
        &self,
        book_id: u64,
        known_ids: &BTreeSet<u64>,
        fb2_xml: &str,
        file_name: &str,
    ) -> Result<u64, String> {
        const BACKOFF_MS: [u64; 4] = [1000, 2500, 4500, 7500];
        let url = format!("{SELFPUB_ORIGIN}/api/books/{book_id}/chapters/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?");
        self.ensure_csrf().await?;
        let mut last_err = String::new();
        let mut check_adopted_chapter = false;

        for attempt in 0..5usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if check_adopted_chapter {
                    check_adopted_chapter = false;
                    if let Ok(current) = self.list_draft_chapters(book_id).await {
                        if let Some(adopted) = current
                            .iter()
                            .filter(|c| !known_ids.contains(&c.id))
                            .max_by_key(|c| c.id)
                        {
                            eprintln!(
                                "[SelfPub] create_draft_chapter book={book_id} adopted chapter={} on retry={}",
                                adopted.id,
                                attempt + 1
                            );
                            append_selfpub_diag_line(&format!(
                                "create_chapter_adopted book={book_id} ch={} file={file_name} attempt={}",
                                adopted.id,
                                attempt + 1
                            ));
                            return Ok(adopted.id);
                        }
                    }
                }
                if self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                }
            }
            let boundary = format!("----StormChap{}", gen_block_id());
            let mut body = Vec::with_capacity(fb2_xml.len() + 256);
            append_multipart_file(
                &mut body,
                &boundary,
                "file",
                file_name,
                "text/xml",
                fb2_xml.as_bytes(),
            );
            body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
            let mut h = self.build_headers(&referer, false, true);
            if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                h.insert(CONTENT_TYPE, ct);
            }
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .post(&url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(60))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 4 {
                        let _ = self.refresh_csrf().await;
                        last_err = api_err
                            .unwrap_or_else(|| format!("create_draft_chapter HTTP {status}"));
                        eprintln!(
                            "[SelfPub] create_draft_chapter book={book_id} attempt={}/5 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        continue;
                    }
                    if !status.is_success() {
                        let err = api_err
                            .unwrap_or_else(|| format!("create_draft_chapter HTTP {status}"));
                        append_selfpub_diag_line(&format!(
                            "create_chapter_err book={book_id} file={file_name} attempt={} http={status_u16} err={err}",
                            attempt + 1
                        ));
                        if err != "ERR:err_sp_not_auth"
                            && is_retryable_chapter_op_error(status_u16, &err)
                            && attempt < 4
                        {
                            check_adopted_chapter = status.is_server_error()
                                || status == reqwest::StatusCode::REQUEST_TIMEOUT;
                            eprintln!(
                                "[SelfPub] create_draft_chapter book={book_id} attempt={}/5 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        append_selfpub_diag_line(&format!(
                            "create_chapter_api_err book={book_id} file={file_name} attempt={} http={status_u16} err={err}",
                            attempt + 1
                        ));
                        if err != "ERR:err_sp_not_auth"
                            && is_retryable_chapter_op_error(status_u16, &err)
                            && attempt < 4
                        {
                            eprintln!(
                                "[SelfPub] create_draft_chapter book={book_id} attempt={}/5 status={} retryable_api_err",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    let json: Value = serde_json::from_str(&text)
                        .map_err(|e| format!("create_draft_chapter JSON error: {e}"))?;
                    if let Some(cid) = json
                        .pointer("/result/id")
                        .or_else(|| json.get("id"))
                        .and_then(|v| v.as_u64())
                    {
                        append_selfpub_diag_line(&format!(
                            "create_chapter_ok book={book_id} ch={cid} file={file_name} bytes={} attempt={}",
                            fb2_xml.len(),
                            attempt + 1
                        ));
                        return Ok(cid);
                    }
                    return Err("create_draft_chapter response missing id".to_string());
                }
                Err(e) => {
                    last_err = format!("create_draft_chapter failed: {}", format_error_chain(&e));
                    check_adopted_chapter = true;
                    append_selfpub_diag_line(&format!(
                        "create_chapter_net_err book={book_id} file={file_name} attempt={} err={last_err}",
                        attempt + 1
                    ));
                    eprintln!(
                        "[SelfPub] create_draft_chapter book={book_id} attempt={}/5 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    async fn upload_draft_chapter_file(
        &self,
        book_id: u64,
        chapter_id: u64,
        fb2_xml: &str,
        file_name: &str,
    ) -> Result<(), String> {
        const BACKOFF_MS: [u64; 3] = [900, 2000, 4000];
        self.ensure_csrf().await?;
        let url = format!("{SELFPUB_ORIGIN}/api/books/{book_id}/chapters/{chapter_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={chapter_id}");
        let mut last_err = String::new();
        let mut need_csrf_refresh = false;

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                    need_csrf_refresh = false;
                }
            }
            let boundary = format!("----StormChapFb2{}", gen_block_id());
            // SelfPub DRF saveDraftChapter enforces XOR: send strictly ONLY file here.
            // Chapter name is updated separately via save_draft_chapter_name.
            let body = build_chapter_file_patch_multipart(&boundary, file_name, fb2_xml);
            let mut h = self.build_headers(&referer, false, true);
            if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                h.insert(CONTENT_TYPE, ct);
            }
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .patch(&url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(60))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status.is_success() && api_err.is_none() {
                        append_selfpub_diag_line(&format!(
                            "upload_chapter_fb2_ok book={book_id} ch={chapter_id} file={file_name} bytes={} attempt={}",
                            fb2_xml.len(),
                            attempt + 1
                        ));
                        return Ok(());
                    }
                    let err = api_err
                        .unwrap_or_else(|| format!("upload_draft_chapter_file HTTP {status}"));
                    append_selfpub_diag_line(&format!(
                        "upload_chapter_fb2_err book={book_id} ch={chapter_id} file={file_name} attempt={} http={status_u16} err={err}",
                        attempt + 1
                    ));
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        need_csrf_refresh = true;
                        last_err = err;
                        continue;
                    }
                    if err != "ERR:err_sp_not_auth"
                        && is_retryable_chapter_op_error(status_u16, &err)
                        && attempt < 3
                    {
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
                Err(e) => {
                    last_err = format!("upload_draft_chapter_file failed: {}", format_error_chain(&e));
                    append_selfpub_diag_line(&format!(
                        "upload_chapter_fb2_net_err book={book_id} ch={chapter_id} file={file_name} attempt={} err={last_err}",
                        attempt + 1
                    ));
                }
            }
        }
        Err(last_err)
    }

    pub async fn save_draft_chapter_name(
        &self,
        book_id: u64,
        chapter_id: u64,
        name: &str,
    ) -> Result<(), String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Ok(());
        }
        const BACKOFF_MS: [u64; 3] = [700, 1600, 3200];
        self.ensure_csrf().await?;
        let url = format!("{SELFPUB_ORIGIN}/api/books/{book_id}/chapters/{chapter_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={chapter_id}");
        let mut last_err = String::new();
        let mut need_csrf_refresh = false;

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                    need_csrf_refresh = false;
                }
            }
            let boundary = format!("----StormChapName{}", gen_block_id());
            let mut body = Vec::with_capacity(trimmed.len() + 192);
            append_multipart_field(&mut body, &boundary, "name", trimmed);
            body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
            let mut h = self.build_headers(&referer, false, true);
            if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                h.insert(CONTENT_TYPE, ct);
            }
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .patch(&url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(20))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status.is_success() {
                        if let Some(err) = api_err {
                            if err != "ERR:err_sp_not_auth"
                                && is_retryable_chapter_op_error(status_u16, &err)
                                && attempt < 3
                            {
                                eprintln!(
                                    "[SelfPub] save_draft_chapter_name book={book_id} ch={chapter_id} attempt={}/4 status={} retryable_api_err",
                                    attempt + 1,
                                    status_u16
                                );
                                last_err = err;
                                continue;
                            }
                            return Err(err);
                        }
                        return Ok(());
                    }
                    let err = api_err
                        .unwrap_or_else(|| format!("save_draft_chapter_name HTTP {status}"));
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        need_csrf_refresh = true;
                        eprintln!(
                            "[SelfPub] save_draft_chapter_name book={book_id} ch={chapter_id} attempt={}/4 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        last_err = err;
                        continue;
                    }
                    if err != "ERR:err_sp_not_auth"
                        && is_retryable_chapter_op_error(status_u16, &err)
                        && attempt < 3
                    {
                        eprintln!(
                            "[SelfPub] save_draft_chapter_name book={book_id} ch={chapter_id} attempt={}/4 status={} retryable",
                            attempt + 1,
                            status_u16
                        );
                        last_err = err;
                        continue;
                    }

                    // JSON fallback if multipart is rejected
                    let mut jh = self.build_headers(&referer, true, true);
                    if attempt > 0 {
                        jh.insert(CONNECTION, HeaderValue::from_static("close"));
                    }
                    match self
                        .http
                        .patch(&url)
                        .headers(jh)
                        .body(json!({ "name": trimmed }).to_string())
                        .timeout(Duration::from_secs(20))
                        .send()
                        .await
                    {
                        Ok(json_resp) => {
                            self.absorb_cookies(json_resp.headers());
                            let jstatus = json_resp.status();
                            let jstatus_u16 = jstatus.as_u16();
                            let jtext = json_resp.text().await.unwrap_or_default();
                            let japi_err = extract_api_errors(&jtext);
                            if jstatus.is_success() {
                                if let Some(jerr) = japi_err {
                                    if jerr != "ERR:err_sp_not_auth"
                                        && is_retryable_chapter_op_error(jstatus_u16, &jerr)
                                        && attempt < 3
                                    {
                                        last_err = jerr;
                                        continue;
                                    }
                                    return Err(jerr);
                                }
                                return Ok(());
                            }
                            let jerr = japi_err.unwrap_or_else(|| {
                                format!("save_draft_chapter_name HTTP {jstatus}")
                            });
                            if jstatus == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                                need_csrf_refresh = true;
                                last_err = jerr;
                                continue;
                            }
                            if jerr != "ERR:err_sp_not_auth"
                                && is_retryable_chapter_op_error(jstatus_u16, &jerr)
                                && attempt < 3
                            {
                                last_err = jerr;
                                continue;
                            }
                            return Err(jerr);
                        }
                        Err(e) => {
                            last_err = format!(
                                "save_draft_chapter_name JSON failed: {}",
                                format_error_chain(&e)
                            );
                            eprintln!(
                                "[SelfPub] save_draft_chapter_name book={book_id} ch={chapter_id} attempt={}/4 json_net_err={last_err}",
                                attempt + 1
                            );
                        }
                    }
                }
                Err(e) => {
                    last_err = format!(
                        "save_draft_chapter_name failed: {}",
                        format_error_chain(&e)
                    );
                    eprintln!(
                        "[SelfPub] save_draft_chapter_name book={book_id} ch={chapter_id} attempt={}/4 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    pub async fn delete_draft_chapter(&self, book_id: u64, chapter_id: u64) -> Result<(), String> {
        self.ensure_csrf().await?;
        let url = format!("{SELFPUB_ORIGIN}/api/books/{book_id}/chapters/{chapter_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?");
        let resp = self
            .http
            .delete(&url)
            .headers(self.build_headers(&referer, false, true))
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("delete_draft_chapter failed: {}", format_error_chain(&e)))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text)
                .unwrap_or_else(|| format!("delete_draft_chapter HTTP {status}")));
        }
        if let Some(err) = extract_api_errors(&text) {
            return Err(err);
        }
        Ok(())
    }

    async fn upload_image(&self, target: &SelfPubTarget, filename: &str, mime: &str, bytes: &[u8]) -> Result<String, String> {
        const BACKOFF_MS: [u64; 3] = [600, 1500, 3000];
        let url = format!("{SELFPUB_ORIGIN}/api/books_content/images/{}/create_editor_image/", target.book_id);
        let mut last_err = String::new();

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                }
            }
            let boundary = format!("----StormImg{}", gen_block_id());
            let body = build_multipart_image(&boundary, filename, mime, bytes);
            let mut h = self.build_headers(&target.editor_url, false, true);
            if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                h.insert(CONTENT_TYPE, ct);
            }
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .post(&url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(60))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        let _ = self.refresh_csrf().await;
                        last_err = api_err
                            .unwrap_or_else(|| format!("Image upload HTTP {status}"));
                        eprintln!(
                            "[SelfPub] upload_image book={} attempt={}/4 status=403 csrf_refresh=true",
                            target.book_id,
                            attempt + 1
                        );
                        continue;
                    }
                    if !status.is_success() {
                        let err = api_err
                            .unwrap_or_else(|| format!("Image upload HTTP {status}"));
                        if err != "ERR:err_sp_not_auth"
                            && (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 3
                        {
                            eprintln!(
                                "[SelfPub] upload_image book={} attempt={}/4 status={} retryable",
                                target.book_id,
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        if err != "ERR:err_sp_not_auth"
                            && is_retryable_selfpub_error(&err)
                            && attempt < 3
                        {
                            eprintln!(
                                "[SelfPub] upload_image book={} attempt={}/4 status={} retryable_api_err",
                                target.book_id,
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    let json: Value = serde_json::from_str(&text)
                        .map_err(|e| format!("Image response JSON error: {e}"))?;
                    return ["/file/url", "/result/file/url", "/url", "/result/url"]
                        .iter()
                        .filter_map(|ptr| json.pointer(ptr).and_then(|v| v.as_str()))
                        .map(|s| s.trim())
                        .find(|s| !s.is_empty())
                        .map(|s| s.to_string())
                        .ok_or_else(|| "Image upload response missing file.url".to_string());
                }
                Err(e) => {
                    last_err = format!("Image upload failed: {}", format_error_chain(&e));
                    eprintln!("[SelfPub] upload_image attempt {}/4 failed: {last_err}", attempt + 1);
                }
            }
        }
        eprintln!("[SelfPub] upload_image exhausted 4 attempts: {last_err}");
        Err(last_err)
    }

    pub async fn get_book_cover(&self, book_id: u64) -> Result<Value, String> {
        let resp = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/books/cover/{book_id}/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/{book_id}"), false, false))
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| format!("get_book_cover failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        if !resp.status().is_success() {
            return Err(format!("get_book_cover HTTP {}", resp.status()));
        }
        let json: Value = resp.json().await.map_err(|e| e.to_string())?;
        Ok(json.get("result").cloned().unwrap_or(json))
    }

    pub async fn fetch_catalog_genres(&self) -> Vec<SelfPubGenreEntry> {
        if let Ok(resp) = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/catalog/genres/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
            .timeout(Duration::from_secs(15))
            .send()
            .await
        {
            self.absorb_cookies(resp.headers());
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<Value>().await {
                    let mut out = Vec::new();
                    let mut seen = std::collections::BTreeSet::new();
                    if let Some(groups) = json.get("result").and_then(|v| v.as_array()) {
                        for grp in groups {
                            let cat = grp.get("label").and_then(|v| v.as_str()).unwrap_or("").trim();
                            if cat == "Популярные жанры" {
                                continue;
                            }
                            if let Some(opts) = grp.get("options").and_then(|v| v.as_array()) {
                                for o in opts {
                                    let Some(id) = o.get("value").and_then(|v| v.as_u64()) else {
                                        continue;
                                    };
                                    let name = o.get("label").and_then(|v| v.as_str()).unwrap_or("").trim();
                                    if !name.is_empty() && seen.insert(id) {
                                        out.push(SelfPubGenreEntry {
                                            id,
                                            name: name.to_string(),
                                            cat: cat.to_string(),
                                        });
                                    }
                                }
                            }
                        }
                    }
                    if out.len() >= 100 {
                        return out;
                    }
                }
            }
        }
        selfpub_meta::bundled_genres().to_vec()
    }

    pub async fn search_tags(&self, term: &str, genre_ids: &[u64]) -> Vec<SelfPubTagEntry> {
        let mut out: BTreeMap<u64, SelfPubTagEntry> = BTreeMap::new();
        let trimmed = term.trim();

        if !trimmed.is_empty() {
            let encoded: String = url::form_urlencoded::byte_serialize(trimmed.as_bytes()).collect();
            let url = format!("{SELFPUB_ORIGIN}/api/books/tags/?term={encoded}&page=1&page_size=40");
            if let Ok(resp) = self
                .http
                .get(&url)
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(10))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        let arr = json
                            .pointer("/result/results")
                            .or_else(|| json.get("result"))
                            .and_then(|v| v.as_array());
                        if let Some(items) = arr {
                            for item in items {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    let n = name.trim();
                                    if !n.is_empty() {
                                        out.entry(id).or_insert_with(|| SelfPubTagEntry {
                                            id,
                                            name: n.to_string(),
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if !genre_ids.is_empty() {
            let gids: String = genre_ids
                .iter()
                .take(3)
                .map(|g| g.to_string())
                .collect::<Vec<_>>()
                .join(",");
            if let Ok(resp) = self
                .http
                .get(format!("{SELFPUB_ORIGIN}/api/tags/?genres={gids}&limit=60"))
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(10))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        if let Some(arr) = json.get("result").and_then(|v| v.as_array()) {
                            let ql = trimmed.to_lowercase();
                            for item in arr {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    let n = name.trim();
                                    if !n.is_empty() && (ql.is_empty() || n.to_lowercase().contains(&ql)) {
                                        out.entry(id).or_insert_with(|| SelfPubTagEntry {
                                            id,
                                            name: n.to_string(),
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else if trimmed.is_empty() {
            if let Ok(resp) = self
                .http
                .get(format!("{SELFPUB_ORIGIN}/api/books/tags/?page=1&page_size=60"))
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(10))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        let arr = json
                            .pointer("/result/results")
                            .or_else(|| json.get("result"))
                            .and_then(|v| v.as_array());
                        if let Some(items) = arr {
                            for item in items {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    let n = name.trim();
                                    if !n.is_empty() {
                                        out.entry(id).or_insert_with(|| SelfPubTagEntry {
                                            id,
                                            name: n.to_string(),
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        let mut list: Vec<SelfPubTagEntry> = out.into_values().collect();
        if list.is_empty() {
            list = selfpub_meta::search_local_tags(trimmed, 60);
        } else {
            let existing: std::collections::BTreeSet<String> =
                list.iter().map(|t| t.name.to_lowercase()).collect();
            for local in selfpub_meta::search_local_tags(trimmed, 60) {
                if !existing.contains(&local.name.to_lowercase()) && list.len() < 80 {
                    list.push(local);
                }
            }
        }
        list.truncate(80);
        list
    }

    pub async fn resolve_five_tags(
        &self,
        genres: &[SelfPubGenreEntry],
        candidates: &[String],
        title: &str,
        annotation: &str,
        full_text_lower: &str,
    ) -> Result<Vec<SelfPubTagEntry>, String> {
        let mut pool: BTreeMap<u64, (i64, SelfPubTagEntry)> = BTreeMap::new();
        let title_l = title.to_lowercase();
        let ann_l = annotation.to_lowercase();

        let register_tag = |pool: &mut BTreeMap<u64, (i64, SelfPubTagEntry)>,
                            id: u64,
                            name: &str,
                            bonus: i64| {
            let trimmed = name.trim();
            if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("самиздат") {
                return;
            }
            let nl = trimmed.to_lowercase();
            let mut sc = bonus;
            if title_l.contains(&nl) {
                sc += 35;
            }
            if ann_l.contains(&nl) {
                sc += 25;
            }
            for cand in candidates {
                let cl = cand.to_lowercase();
                if nl == cl {
                    sc += 40;
                } else if nl.contains(&cl) || cl.contains(&nl) {
                    sc += 18;
                }
            }
            for g in genres {
                let gl = g.name.to_lowercase();
                if nl == gl || nl.contains(&gl) {
                    sc += 20;
                }
            }
            if nl.len() >= 4 && full_text_lower.contains(&nl) {
                sc += 12;
            }
            if let Some(existing) = pool.get_mut(&id) {
                existing.0 = existing.0.max(sc) + 4;
            } else {
                pool.insert(
                    id,
                    (
                        sc,
                        SelfPubTagEntry {
                            id,
                            name: trimmed.to_string(),
                        },
                    ),
                );
            }
        };

        // 1. Recommended tags for the selected genre IDs
        let gids: String = genres
            .iter()
            .map(|g| g.id.to_string())
            .collect::<Vec<_>>()
            .join(",");
        if !gids.is_empty() {
            if let Ok(resp) = self
                .http
                .get(format!("{SELFPUB_ORIGIN}/api/tags/?genres={gids}&limit=60"))
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(15))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        if let Some(arr) = json.get("result").and_then(|v| v.as_array()) {
                            for (idx, item) in arr.iter().enumerate() {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    let rank_bonus = (60i64 - idx as i64).max(5) / 2;
                                    register_tag(&mut pool, id, name, rank_bonus);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 2. Term autocomplete searches for top candidate keywords
        for kw in candidates.iter().take(8) {
            let encoded: String = url::form_urlencoded::byte_serialize(kw.as_bytes()).collect();
            let url = format!("{SELFPUB_ORIGIN}/api/books/tags/?term={encoded}&page=1&page_size=20");
            if let Ok(resp) = self
                .http
                .get(&url)
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(12))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        let arr = json
                            .pointer("/result/results")
                            .or_else(|| json.get("result"))
                            .and_then(|v| v.as_array());
                        if let Some(items) = arr {
                            for item in items {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    register_tag(&mut pool, id, name, 15);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. Fallback general tag page if still fewer than 5 unique tags
        if pool.len() < 5 {
            if let Ok(resp) = self
                .http
                .get(format!("{SELFPUB_ORIGIN}/api/books/tags/?page=1&page_size=40"))
                .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/"), false, false))
                .timeout(Duration::from_secs(12))
                .send()
                .await
            {
                self.absorb_cookies(resp.headers());
                if resp.status().is_success() {
                    if let Ok(json) = resp.json::<Value>().await {
                        let arr = json
                            .pointer("/result/results")
                            .or_else(|| json.get("result"))
                            .and_then(|v| v.as_array());
                        if let Some(items) = arr {
                            for item in items {
                                if let (Some(id), Some(name)) = (
                                    item.get("id").and_then(|v| v.as_u64()),
                                    item.get("name").and_then(|v| v.as_str()),
                                ) {
                                    register_tag(&mut pool, id, name, 1);
                                }
                            }
                        }
                    }
                }
            }
        }

        let mut ranked: Vec<(i64, SelfPubTagEntry)> = pool.into_values().collect();
        ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.id.cmp(&b.1.id)));
        let chosen: Vec<SelfPubTagEntry> = ranked.into_iter().take(5).map(|(_, e)| e).collect();
        if chosen.len() < 5 {
            return Err(format!("ERR:err_sp_tags_count|{}", chosen.len()));
        }
        Ok(chosen)
    }

    async fn get_json_with_retry(&self, url: &str, referer: &str) -> Option<Value> {
        const BACKOFF_MS: [u64; 2] = [500, 1200];
        for attempt in 0..3usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
            }
            let mut h = self.build_headers(referer, false, false);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .get(url)
                .headers(h)
                .timeout(Duration::from_secs(15))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    if status.is_success() {
                        if let Ok(json) = resp.json::<Value>().await {
                            return Some(json);
                        }
                        return None;
                    }
                    if is_transient_http_status(status) && attempt < 2 {
                        eprintln!(
                            "[SelfPub] get_json_with_retry attempt={}/3 status={} retryable",
                            attempt + 1,
                            status.as_u16()
                        );
                        continue;
                    }
                    return None;
                }
                Err(e) => {
                    eprintln!(
                        "[SelfPub] get_json_with_retry attempt={}/3 net_err={}",
                        attempt + 1,
                        format_error_chain(&e)
                    );
                }
            }
        }
        None
    }

    pub async fn upload_cover_and_set_source(
        &self,
        book_id: u64,
        cover_jpeg: Option<&[u8]>,
    ) -> Result<Value, String> {
        const BACKOFF_MS: [u64; 3] = [800, 1800, 3500];
        self.ensure_csrf().await?;
        let url = format!("{SELFPUB_ORIGIN}/api/books/cover/{book_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");

        if let Some(bytes) = cover_jpeg {
            let mut last_err = String::new();
            let mut need_csrf_refresh = false;
            let mut cover_ok = false;

            for attempt in 0..4usize {
                if attempt > 0 {
                    tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                    if need_csrf_refresh || self.csrf_token().is_empty() {
                        let _ = self.refresh_csrf().await;
                        need_csrf_refresh = false;
                    }
                }
                let boundary = format!("----StormCov{}", gen_block_id());
                let mut body = Vec::with_capacity(bytes.len() * 2 + 1024);
                append_multipart_file(&mut body, &boundary, "user_image", "cover.jpeg", "image/jpeg", bytes);
                append_multipart_file(
                    &mut body,
                    &boundary,
                    "user_background_image",
                    "cover.jpeg",
                    "image/jpeg",
                    bytes,
                );
                append_multipart_field(&mut body, &boundary, "name", "cover.jpeg");
                append_multipart_field(&mut body, &boundary, "is_constructor", "false");
                body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());

                let mut h = self.build_headers(&referer, false, true);
                if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
                    h.insert(CONTENT_TYPE, ct);
                }
                if attempt > 0 {
                    h.insert(CONNECTION, HeaderValue::from_static("close"));
                }
                match self
                    .http
                    .patch(&url)
                    .headers(h)
                    .body(body)
                    .timeout(Duration::from_secs(60))
                    .send()
                    .await
                {
                    Ok(resp) => {
                        self.absorb_cookies(resp.headers());
                        let status = resp.status();
                        let status_u16 = status.as_u16();
                        let text = resp.text().await.unwrap_or_default();
                        let api_err = extract_api_errors(&text);
                        if status.is_success() && api_err.is_none() {
                            cover_ok = true;
                            break;
                        }
                        let err = api_err
                            .unwrap_or_else(|| format!("Cover upload HTTP {status}"));
                        if err == "ERR:err_sp_not_auth" || status == reqwest::StatusCode::UNAUTHORIZED {
                            return Err(err);
                        }
                        if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                            need_csrf_refresh = true;
                            eprintln!(
                                "[SelfPub] upload_cover book={book_id} attempt={}/4 status=403 csrf_refresh=true",
                                attempt + 1
                            );
                            last_err = err;
                            continue;
                        }
                        if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR
                            || is_file_content_backend_error(&err)
                        {
                            if let Ok(st) = self.get_book_edit_status(book_id).await {
                                if is_transient_import_lock(&st) {
                                    let st2 = self
                                        .wait_for_book_not_importing(book_id, None)
                                        .await
                                        .unwrap_or(st);
                                    if !st2.can_edit && !is_transient_import_lock(&st2) {
                                        return Err(book_status_error_code(&st2));
                                    }
                                } else if !st.can_edit {
                                    return Err(book_status_error_code(&st));
                                }
                            }
                        }
                        if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 3
                        {
                            eprintln!(
                                "[SelfPub] upload_cover book={book_id} attempt={}/4 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    Err(e) => {
                        last_err = format!("Cover upload failed: {}", format_error_chain(&e));
                        eprintln!(
                            "[SelfPub] upload_cover book={book_id} attempt={}/4 net_err={last_err}",
                            attempt + 1
                        );
                    }
                }
            }
            if !cover_ok {
                return Err(last_err);
            }
        }

        // Always set proof_choice = OWNER_ARCHIVE ("Нарисовал сам или фото из личного архива")
        let body = json!({ "proof_choice": PROOF_CHOICE_OWNER_ARCHIVE }).to_string();
        let mut last_err = String::new();
        let mut need_csrf_refresh = false;
        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                    need_csrf_refresh = false;
                }
            }
            let mut h = self.build_headers(&referer, true, true);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .patch(&url)
                .headers(h)
                .body(body.clone())
                .timeout(Duration::from_secs(20))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status.is_success() && api_err.is_none() {
                        return Ok(serde_json::from_str(&text).unwrap_or(Value::Null));
                    }
                    let err = api_err
                        .unwrap_or_else(|| format!("proof_choice HTTP {status}"));
                    if err == "ERR:err_sp_not_auth" || status == reqwest::StatusCode::UNAUTHORIZED {
                        return Err(err);
                    }
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        need_csrf_refresh = true;
                        eprintln!(
                            "[SelfPub] proof_choice book={book_id} attempt={}/4 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        last_err = err;
                        continue;
                    }
                    if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR
                        || is_file_content_backend_error(&err)
                    {
                        if let Ok(st) = self.get_book_edit_status(book_id).await {
                            if is_transient_import_lock(&st) {
                                let st2 = self
                                    .wait_for_book_not_importing(book_id, None)
                                    .await
                                    .unwrap_or(st);
                                if !st2.can_edit && !is_transient_import_lock(&st2) {
                                    return Err(book_status_error_code(&st2));
                                }
                            } else if !st.can_edit {
                                return Err(book_status_error_code(&st));
                            }
                        }
                    }
                    if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                        && attempt < 3
                    {
                        eprintln!(
                            "[SelfPub] proof_choice book={book_id} attempt={}/4 status={} retryable",
                            attempt + 1,
                            status_u16
                        );
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
                Err(e) => {
                    last_err = format!("proof_choice PATCH failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] proof_choice book={book_id} attempt={}/4 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    pub async fn patch_book_master_full(&self, book_id: u64, payload: &Value) -> Result<Value, String> {
        const BACKOFF_MS: [u64; 3] = [800, 1800, 3500];
        self.ensure_csrf().await?;
        let url = format!("{SELFPUB_ORIGIN}/api/books/master/meta/{book_id}/");
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        let body = payload.to_string();
        let mut last_err = String::new();
        let mut need_csrf_refresh = false;

        for attempt in 0..4usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                    need_csrf_refresh = false;
                }
            }
            let mut h = self.build_headers(&referer, true, true);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .patch(&url)
                .headers(h)
                .body(body.clone())
                .timeout(Duration::from_secs(30))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status.is_success() && api_err.is_none() {
                        return Ok(serde_json::from_str(&text).unwrap_or(Value::Null));
                    }
                    let err = api_err.unwrap_or_else(|| {
                        if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR {
                            "ERR:err_sp_patch_500".to_string()
                        } else {
                            format!("Master meta HTTP {status}")
                        }
                    });
                    if err == "ERR:err_sp_not_auth" || status == reqwest::StatusCode::UNAUTHORIZED {
                        return Err(err);
                    }
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 3 {
                        need_csrf_refresh = true;
                        eprintln!(
                            "[SelfPub] patch_book_master_full book={book_id} attempt={}/4 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        last_err = err;
                        continue;
                    }
                    if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR
                        || is_file_content_backend_error(&err)
                    {
                        if let Ok(st) = self.get_book_edit_status(book_id).await {
                            if is_transient_import_lock(&st) {
                                let st2 = self
                                    .wait_for_book_not_importing(book_id, None)
                                    .await
                                    .unwrap_or(st);
                                if !st2.can_edit && !is_transient_import_lock(&st2) {
                                    return Err(book_status_error_code(&st2));
                                }
                            } else if !st.can_edit {
                                return Err(book_status_error_code(&st));
                            }
                        }
                    }
                    if (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                        && attempt < 3
                    {
                        eprintln!(
                            "[SelfPub] patch_book_master_full book={book_id} attempt={}/4 status={} retryable",
                            attempt + 1,
                            status_u16
                        );
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
                Err(e) => {
                    last_err = format!("Master meta PATCH failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] patch_book_master_full book={book_id} attempt={}/4 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    async fn create_selfpub_employee(
        &self,
        book_id: u64,
        first_name: &str,
        last_name: &str,
    ) -> Result<u64, String> {
        const BACKOFF_MS: [u64; 2] = [700, 1800];
        self.ensure_csrf().await?;
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        let body = json!({
            "first_name": first_name.trim(),
            "middle_name": "",
            "last_name": last_name.trim(),
        })
        .to_string();

        let mut last_err = String::new();
        let mut need_csrf_refresh = false;
        for attempt in 0..3usize {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                    need_csrf_refresh = false;
                }
            }
            let mut h = self.build_headers(&referer, true, true);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .post(format!("{SELFPUB_ORIGIN}/api/authors/employees/"))
                .headers(h)
                .body(body.clone())
                .timeout(Duration::from_secs(20))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);
                    if status == reqwest::StatusCode::FORBIDDEN && attempt < 2 {
                        need_csrf_refresh = true;
                        last_err = api_err
                            .unwrap_or_else(|| format!("create_selfpub_employee HTTP {status}"));
                        eprintln!(
                            "[SelfPub] create_selfpub_employee book={book_id} attempt={}/3 status=403 csrf_refresh=true",
                            attempt + 1
                        );
                        continue;
                    }
                    if !status.is_success() {
                        let err = api_err
                            .unwrap_or_else(|| format!("create_selfpub_employee HTTP {status}"));
                        if err != "ERR:err_sp_not_auth"
                            && (is_transient_http_status(status) || is_retryable_selfpub_error(&err))
                            && attempt < 2
                        {
                            eprintln!(
                                "[SelfPub] create_selfpub_employee book={book_id} attempt={}/3 status={} retryable",
                                attempt + 1,
                                status_u16
                            );
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    if let Some(err) = api_err {
                        if err != "ERR:err_sp_not_auth"
                            && is_retryable_selfpub_error(&err)
                            && attempt < 2
                        {
                            last_err = err;
                            continue;
                        }
                        return Err(err);
                    }
                    let json: Value = serde_json::from_str(&text)
                        .map_err(|e| format!("create_selfpub_employee JSON error: {e}"))?;
                    return json
                        .pointer("/result/id")
                        .and_then(json_u64)
                        .or_else(|| json.pointer("/result/employee_id").and_then(json_u64))
                        .or_else(|| json.get("id").and_then(json_u64))
                        .or_else(|| json.get("employee_id").and_then(json_u64))
                        .ok_or_else(|| "create_selfpub_employee response missing employee id".to_string());
                }
                Err(e) => {
                    last_err = format!("create_selfpub_employee failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] create_selfpub_employee book={book_id} attempt={}/3 net_err={last_err}",
                        attempt + 1
                    );
                }
            }
        }
        Err(last_err)
    }

    async fn resolve_author_employees_payload(
        &self,
        book_id: u64,
        first_name: &str,
        last_name: &str,
    ) -> Result<Vec<Value>, String> {
        let referer = format!("{SELFPUB_ORIGIN}/books/{book_id}");
        let remote_meta = self.get_book_meta(book_id).await.ok();
        let existing_employees = remote_meta
            .as_ref()
            .and_then(|m| m.get("employees"))
            .and_then(|v| v.as_array())
            .map(|a| a.as_slice());

        // 1. Resolve "author" role type_id
        let mut author_type_id: Option<u64> = None;
        for url in [
            format!("{SELFPUB_ORIGIN}/api/authors/types/"),
            format!("{SELFPUB_ORIGIN}/api/authors/employees/roles/"),
        ] {
            if let Some(json) = self.get_json_with_retry(&url, &referer).await {
                if let Some(tid) = parse_author_role_type_id(&json) {
                    author_type_id = Some(tid);
                    break;
                }
            }
        }
        if author_type_id.is_none() {
            author_type_id = parse_author_type_id_from_employees(existing_employees);
        }
        let author_type_id = author_type_id
            .ok_or_else(|| "SelfPub author role type_id not found".to_string())?;

        // 2. Look up existing employee in user's SelfPub account
        let mut employee_id: Option<u64> = None;

        let book_authors_url = format!(
            "{SELFPUB_ORIGIN}/api/authors/?art_id={book_id}&type_id={author_type_id}&art_type=book"
        );
        if let Some(json) = self.get_json_with_retry(&book_authors_url, &referer).await {
            employee_id = find_matching_employee_id(&json, first_name, last_name);
        }

        if employee_id.is_none() {
            let mut next_url: Option<String> =
                Some(format!("{SELFPUB_ORIGIN}/api/authors/employees/"));
            let mut visited: BTreeSet<String> = BTreeSet::new();
            for _ in 0..5usize {
                let Some(url) = next_url.take() else {
                    break;
                };
                if !visited.insert(url.clone()) {
                    break;
                }
                let Some(json) = self.get_json_with_retry(&url, &referer).await else {
                    break;
                };
                if let Some(eid) = find_matching_employee_id(&json, first_name, last_name) {
                    employee_id = Some(eid);
                    break;
                }
                next_url = resolve_selfpub_next_page_url(&json)
                    .or_else(|| json.get("result").and_then(resolve_selfpub_next_page_url));
            }
        }

        if employee_id.is_none() {
            if let Some(arr) = existing_employees {
                employee_id =
                    find_matching_employee_id(&Value::Array(arr.to_vec()), first_name, last_name);
            }
        }

        // 3. Create employee ONLY if not found in user's SelfPub account
        let employee_id = match employee_id {
            Some(id) => id,
            None => {
                self.create_selfpub_employee(book_id, first_name, last_name)
                    .await?
            }
        };

        // 4. Merge into existing employees list preserving non-author participants
        Ok(merge_author_into_employees(
            existing_employees,
            employee_id,
            author_type_id,
        ))
    }

    pub async fn verify_book_master_and_cover(
        &self,
        book_id: u64,
        meta: &SelfPubAutoMeta,
        opts: &SelfPubPushOptions,
        uploaded_cover: bool,
        expected_author: Option<(&str, &str)>,
    ) -> Result<SelfPubVerifyReport, String> {
        let remote_meta = self.get_book_meta(book_id).await?;
        let remote_cover = if opts.sync_cover {
            Some(self.get_book_cover(book_id).await?)
        } else {
            None
        };
        let mut items = Vec::new();

        if opts.sync_annotation {
            let actual_raw = remote_meta.get("annotation").and_then(|v| v.as_str()).unwrap_or("");
            let actual_plain = selfpub_meta::clean_plain_text(actual_raw);
            let exp_plain = selfpub_meta::clean_plain_text(&meta.annotation);
            let ok = actual_plain.chars().count() >= 70
                && (actual_plain == exp_plain
                    || actual_plain.starts_with(&exp_plain.chars().take(60).collect::<String>()));
            items.push(SelfPubVerifyItem {
                field: "annotation".to_string(),
                label: None,
                ok,
                expected: format!("{} chars", exp_plain.chars().count()),
                actual: format!("{} chars", actual_plain.chars().count()),
            });
        }

        if opts.sync_genres_tags {
            if !meta.genres.is_empty() {
                let remote_genres: Vec<u64> = remote_meta
                    .get("genres")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|x| x.get("id").and_then(|v| v.as_u64()).or_else(|| x.as_u64()))
                            .collect()
                    })
                    .unwrap_or_default();
                let expected_gids: Vec<u64> = meta.genres.iter().map(|g| g.id).collect();
                let g_ok = expected_gids.len() <= 3
                    && remote_genres.len() == expected_gids.len()
                    && expected_gids.iter().all(|id| remote_genres.contains(id));
                items.push(SelfPubVerifyItem {
                    field: "genres".to_string(),
                    label: None,
                    ok: g_ok,
                    expected: format!("{}/3", expected_gids.len()),
                    actual: format!("{}/3", remote_genres.len()),
                });
            }

            if !meta.tags.is_empty() {
                let remote_tags: Vec<u64> = remote_meta
                    .get("tags")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|x| x.get("id").and_then(|v| v.as_u64()).or_else(|| x.as_u64()))
                            .collect()
                    })
                    .unwrap_or_default();
                let expected_tids: Vec<u64> = meta.tags.iter().map(|t| t.id).collect();
                let t_ok = expected_tids.len() <= 5
                    && remote_tags.len() == expected_tids.len()
                    && expected_tids.iter().all(|id| remote_tags.contains(id));
                items.push(SelfPubVerifyItem {
                    field: "tags".to_string(),
                    label: None,
                    ok: t_ok,
                    expected: format!("{}/5", expected_tids.len()),
                    actual: format!("{}/5", remote_tags.len()),
                });
            }
        }

        if opts.sync_ratings_flags {
            let actual_obs = remote_meta
                .get("obscene_language")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let actual_lgbt = remote_meta
                .get("lgbt_mark")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let actual_age = remote_meta
                .get("age")
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as u8;
            let expected_age = if meta.obscene_language || meta.lgbt_mark {
                18
            } else {
                meta.age
            };
            items.push(SelfPubVerifyItem {
                field: "obscene_language".to_string(),
                label: None,
                ok: actual_obs == meta.obscene_language,
                expected: meta.obscene_language.to_string(),
                actual: actual_obs.to_string(),
            });
            items.push(SelfPubVerifyItem {
                field: "lgbt_mark".to_string(),
                label: None,
                ok: actual_lgbt == meta.lgbt_mark,
                expected: meta.lgbt_mark.to_string(),
                actual: actual_lgbt.to_string(),
            });
            items.push(SelfPubVerifyItem {
                field: "age".to_string(),
                label: None,
                ok: actual_age == expected_age && (!actual_obs && !actual_lgbt || actual_age == 18),
                expected: format!("{expected_age}+"),
                actual: format!("{actual_age}+"),
            });
        }

        // Audiobook MUST always be without_audiobook / create_audiobook=false
        let actual_ab = remote_meta
            .get("audiobook_type")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let actual_cab = remote_meta
            .get("create_audiobook")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        items.push(SelfPubVerifyItem {
            field: "audiobook".to_string(),
            label: None,
            ok: actual_ab == AUDIOBOOK_NONE && !actual_cab,
            expected: format!("{AUDIOBOOK_NONE} / false"),
            actual: format!("{actual_ab} / {actual_cab}"),
        });

        // Cover & proof_choice verified when sync_cover is enabled
        if opts.sync_cover {
            if let Some(ref rc) = remote_cover {
                let cover_exists = rc
                    .get("is_cover_exist")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if uploaded_cover {
                    items.push(SelfPubVerifyItem {
                        field: "cover".to_string(),
                        label: None,
                        ok: cover_exists,
                        expected: "true".to_string(),
                        actual: cover_exists.to_string(),
                    });
                } else {
                    items.push(SelfPubVerifyItem {
                        field: "cover".to_string(),
                        label: None,
                        ok: false,
                        expected: "true".to_string(),
                        actual: "missing_local_cover".to_string(),
                    });
                }
                let actual_proof = rc
                    .get("proof_choice")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                items.push(SelfPubVerifyItem {
                    field: "proof_choice".to_string(),
                    label: None,
                    ok: actual_proof == PROOF_CHOICE_OWNER_ARCHIVE,
                    expected: PROOF_CHOICE_OWNER_ARCHIVE.to_string(),
                    actual: actual_proof.to_string(),
                });
            }
        }

        if let Some((exp_first, exp_last)) = expected_author {
            let remote_employees = remote_meta
                .get("employees")
                .and_then(|v| v.as_array())
                .map(|a| a.as_slice());
            let (ok, actual) = verify_author_in_employees(remote_employees, exp_first, exp_last);
            items.push(SelfPubVerifyItem {
                field: "employees".to_string(),
                label: Some("Автор и участники".to_string()),
                ok,
                expected: format!("{exp_first} {exp_last}"),
                actual,
            });
        }

        let all_verified = items.iter().all(|it| it.ok);
        Ok(SelfPubVerifyReport {
            all_verified,
            items,
        })
    }

    pub async fn sync_book_master_card(
        &self,
        book_id: u64,
        book_path: &Path,
        book_format: &str,
        book_local_id: &str,
        book_title: &str,
        book_desc: Option<&str>,
        meta_genres: &[String],
        content: &BookContent,
        opts: &SelfPubPushOptions,
    ) -> Result<(SelfPubAutoMeta, SelfPubVerifyReport), String> {
        if !self.status().authenticated {
            return Err("ERR:err_sp_not_auth".to_string());
        }
        if let Ok(st) = self.wait_for_book_not_importing(book_id, None).await {
            if !st.can_edit {
                return Err(book_status_error_code(&st));
            }
        }
        let catalog = self.fetch_catalog_genres().await;
        let cover_path_fallback = storage::cover_path_for(book_local_id);
        let cover_raw = match formats::extract_original_cover(book_path, book_format) {
            Some(b) => Some(b),
            None => match tokio::fs::read(&cover_path_fallback).await {
                Ok(b) => Some(b),
                Err(_) => extract_cover_from_chapters(book_path, book_format, content),
            },
        };
        let prepared_cover = match cover_raw.as_deref() {
            Some(b) => prepare_selfpub_cover(b).ok(),
            None => None,
        };

        let mut effective_meta_genres: Vec<String> = meta_genres.to_vec();
        let fmt_low = book_format.trim().to_ascii_lowercase();
        let file_age = if fmt_low == "epub" {
            formats::epub::extract_opf_age_rating(book_path)
        } else if fmt_low == "fb2" || fmt_low == "fb2.zip" || fmt_low == "fbz" {
            formats::fb2::extract_fb2_age_rating(book_path)
        } else {
            None
        };
        if let Some(age) = file_age {
            let marker = format!("{age}+");
            if !effective_meta_genres.contains(&marker) {
                effective_meta_genres.push(marker);
            }
        }

        let mut auto_meta = selfpub_meta::analyze_book(
            book_title,
            book_desc,
            &effective_meta_genres,
            content,
            &catalog,
            prepared_cover.is_some(),
        );

        // Apply optional manual overrides from UI (1..=3 genres, 1..=5 tags)
        if let Some(ref ov_ann) = opts.override_annotation {
            let clean = selfpub_meta::clean_plain_text_multiline(ov_ann);
            if clean.chars().count() >= 70 {
                auto_meta.annotation = selfpub_meta::trim_at_sentence_or_word(&clean, 990);
            }
        }
        if let Some(ref ov_gids) = opts.override_genres {
            if ov_gids.is_empty() {
                auto_meta.genres.clear();
            } else {
                let mut seen_g = std::collections::BTreeSet::new();
                let picked: Vec<SelfPubGenreEntry> = ov_gids
                    .iter()
                    .filter(|id| seen_g.insert(**id))
                    .filter_map(|id| catalog.iter().find(|g| g.id == *id).cloned())
                    .take(3)
                    .collect();
                if !picked.is_empty() {
                    auto_meta.genres = picked;
                }
            }
        }
        if let Some(obs) = opts.override_obscene {
            auto_meta.obscene_language = obs;
        }
        if let Some(lgbt) = opts.override_lgbt {
            auto_meta.lgbt_mark = lgbt;
        }
        if auto_meta.obscene_language || auto_meta.lgbt_mark {
            auto_meta.age = 18;
        } else if let Some(age) = opts.override_age {
            if matches!(age, 0 | 6 | 12 | 16 | 18) {
                auto_meta.age = age;
            }
        }

        // Resolve up to 5 valid server-side tags only when genres/tags sync is enabled
        let mut resolved_tags: Vec<SelfPubTagEntry> = Vec::new();
        if opts.sync_genres_tags {
            let full_text_lower = selfpub_meta::collect_full_plain_text(content).to_lowercase();
            let mut seen_tids: std::collections::BTreeSet<u64> = std::collections::BTreeSet::new();

            if let Some(ref ov_tids) = opts.override_tags {
            let names_opt = opts.override_tag_names.as_deref().unwrap_or(&[]);
            for (idx, &tid) in ov_tids.iter().take(5).enumerate() {
                if tid > 0 && seen_tids.insert(tid) {
                    let name = names_opt
                        .get(idx)
                        .filter(|s| !s.trim().is_empty())
                        .cloned()
                        .unwrap_or_else(|| format!("#{tid}"));
                    resolved_tags.push(SelfPubTagEntry { id: tid, name });
                }
            }
        }
        if let Some(ref ov_names) = opts.override_tag_names {
            for raw_name in ov_names.iter() {
                if resolved_tags.len() >= 5 {
                    break;
                }
                let clean_n = raw_name.trim();
                if clean_n.is_empty() {
                    continue;
                }
                let already = resolved_tags
                    .iter()
                    .any(|t| t.name.eq_ignore_ascii_case(clean_n));
                if already {
                    continue;
                }
                let hits = self.search_tags(clean_n, &[]).await;
                if let Some(exact) = hits
                    .iter()
                    .find(|t| t.id > 0 && t.name.to_lowercase() == clean_n.to_lowercase())
                    .or_else(|| hits.iter().find(|t| t.id > 0))
                {
                    if seen_tids.insert(exact.id) {
                        resolved_tags.push(exact.clone());
                    }
                }
            }
        }
        let explicit_empty_tags = opts
            .override_tag_names
            .as_ref()
            .map(|v| v.is_empty())
            .unwrap_or(false)
            && opts.override_tags.as_deref().unwrap_or(&[]).is_empty();
        if resolved_tags.is_empty() && !explicit_empty_tags {
            resolved_tags = self
                .resolve_five_tags(
                    &auto_meta.genres,
                    &auto_meta.tag_candidates,
                    &auto_meta.title,
                    &auto_meta.annotation,
                    &full_text_lower,
                )
                .await?;
        }
            resolved_tags.truncate(5);
        }
        auto_meta.tags = resolved_tags;

        let mut obj = build_master_card_patch_payload(&auto_meta, opts);
        let mut session_email = self.status().email;
        if session_email.trim().is_empty() {
            if let Ok(st) = self.fetch_my_info().await {
                session_email = st.email;
            }
        }
        let default_author = account_default_author(&session_email);
        if let Some((first_name, last_name)) = default_author {
            match self
                .resolve_author_employees_payload(book_id, first_name, last_name)
                .await
            {
                Ok(emp_vec) if !emp_vec.is_empty() => {
                    obj.insert("employees".to_string(), Value::Array(emp_vec));
                }
                Ok(_) => {
                    eprintln!(
                        "[SelfPub] resolve_author_employees_payload returned empty list for book {book_id}"
                    );
                }
                Err(e) => {
                    eprintln!(
                        "[SelfPub] resolve_author_employees_payload failed for book {book_id}: {e}"
                    );
                }
            }
        }
        self.patch_book_master_full(book_id, &Value::Object(obj)).await?;

        let mut uploaded_cover = false;
        if opts.sync_cover {
            if let Some(cov_bytes) = prepared_cover.as_deref() {
                self.upload_cover_and_set_source(book_id, Some(cov_bytes)).await?;
                uploaded_cover = true;
            }
        }

        let verify = self
            .verify_book_master_and_cover(book_id, &auto_meta, opts, uploaded_cover, default_author)
            .await?;
        Ok((auto_meta, verify))
    }

    async fn patch_editor_blocks(
        &self,
        target: &SelfPubTarget,
        mut title_l1_block: Option<Value>,
        blocks: &[PlannedBlock],
        uploaded_urls: &BTreeMap<String, String>,
        existing_was_empty: bool,
        book_title_for_recovery: &str,
    ) -> Result<PatchBlocksOutcome, String> {
        let patch_url = match target.chapter_id {
            Some(cid) => format!("{SELFPUB_ORIGIN}/api/editor/{}/?chapterId={cid}", target.book_id),
            None => format!("{SELFPUB_ORIGIN}/api/editor/{}/", target.book_id),
        };
        const MAX_ATTEMPTS: usize = 7;
        const BACKOFF_MS: [u64; 6] = [1200, 2200, 3800, 5200, 6800, 8500];
        let mut last_err = String::new();
        let mut fallback_level: u8 = 0;
        let mut need_csrf_refresh = false;
        let mut did_single_doc_init_recovery = false;

        for attempt in 0..MAX_ATTEMPTS {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(BACKOFF_MS[attempt - 1])).await;
                if need_csrf_refresh || self.csrf_token().is_empty() {
                    let _ = self.refresh_csrf().await;
                }
            }
            let (final_blocks, chapters_count, paragraphs_count, images_count) =
                build_editor_payload_blocks(
                    title_l1_block.as_ref(),
                    blocks,
                    uploaded_urls,
                    target.chapter_id.is_none(),
                    fallback_level,
                );
            let body = json!({ "blocks": final_blocks }).to_string();
            let mut h = self.build_headers(&target.editor_url, true, true);
            if attempt > 0 {
                h.insert(CONNECTION, HeaderValue::from_static("close"));
            }
            match self
                .http
                .patch(&patch_url)
                .headers(h)
                .body(body)
                .timeout(Duration::from_secs(120))
                .send()
                .await
            {
                Ok(resp) => {
                    self.absorb_cookies(resp.headers());
                    let status = resp.status();
                    let status_u16 = status.as_u16();
                    let text = resp.text().await.unwrap_or_default();
                    let api_err = extract_api_errors(&text);

                    if status.is_success() && api_err.is_none() {
                        let returned_blocks = serde_json::from_str::<Value>(&text)
                            .ok()
                            .and_then(|j| j.get("result").and_then(|v| v.as_array()).cloned());
                        return Ok(PatchBlocksOutcome {
                            chapters_count,
                            paragraphs_count,
                            images_count,
                            total_blocks: final_blocks.len(),
                            fallback_level,
                            retries_used: attempt as u32,
                            returned_blocks,
                        });
                    }

                    let err = api_err.unwrap_or_else(|| {
                        if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR {
                            "ERR:err_sp_patch_500".to_string()
                        } else {
                            format!("PATCH editor HTTP {status}")
                        }
                    });

                    if status == reqwest::StatusCode::INTERNAL_SERVER_ERROR
                        || is_file_content_backend_error(&err)
                    {
                        append_selfpub_diag_line(&format!(
                            "patch_backend_err book={} ch={:?} attempt={} http={status_u16} fb={fallback_level} has_l1={} blocks={} imgs={} err={err}",
                            target.book_id,
                            target.chapter_id,
                            attempt + 1,
                            title_l1_block.is_some(),
                            final_blocks.len(),
                            images_count
                        ));
                        if let Ok(st) = self.get_book_edit_status(target.book_id).await {
                            if is_transient_import_lock(&st) {
                                let st2 = self
                                    .wait_for_book_not_importing(target.book_id, None)
                                    .await
                                    .unwrap_or(st);
                                if !st2.can_edit && !is_transient_import_lock(&st2) {
                                    return Err(book_status_error_code(&st2));
                                }
                            } else if !st.can_edit {
                                return Err(book_status_error_code(&st));
                            }
                        }
                        if let Some(cid) = target.chapter_id {
                            if let Err(we) = self.wait_for_chapters_not_validating(target.book_id, Some(cid)).await {
                                if we == "ERR:err_sp_not_auth" {
                                    return Err(we);
                                }
                                append_selfpub_diag_line(&format!(
                                    "patch_wait_chapters_warn book={} ch={cid} err={we}",
                                    target.book_id
                                ));
                            }
                            if title_l1_block.is_none() && attempt <= 2 {
                                match self.get_editor_blocks(target).await {
                                    Ok(fresh_blocks) => {
                                        title_l1_block = extract_chapter_l1_block(
                                            &fresh_blocks,
                                            book_title_for_recovery,
                                            false,
                                        );
                                        append_selfpub_diag_line(&format!(
                                            "patch_refresh_l1 book={} ch={cid} fresh_len={} has_l1={}",
                                            target.book_id,
                                            fresh_blocks.len(),
                                            title_l1_block.is_some()
                                        ));
                                    }
                                    Err(ge) => {
                                        append_selfpub_diag_line(&format!(
                                            "patch_refresh_l1_err book={} ch={cid} err={ge}",
                                            target.book_id
                                        ));
                                    }
                                }
                            }
                        }
                    }

                    if target.chapter_id.is_none()
                        && attempt == 1
                        && existing_was_empty
                        && !did_single_doc_init_recovery
                        && is_file_content_backend_error(&err)
                    {
                        did_single_doc_init_recovery = true;
                        let chs = self
                            .list_draft_chapters(target.book_id)
                            .await
                            .unwrap_or_default();
                        if chs.is_empty() {
                            eprintln!(
                                "[SelfPub] patch_editor_blocks book={} single-doc empty recovery via init_empty_book_file",
                                target.book_id
                            );
                            if self
                                .init_empty_book_file(target.book_id, book_title_for_recovery, false)
                                .await
                                .is_ok()
                            {
                                let _ = self
                                    .wait_for_book_editor_ready(target.book_id, false)
                                    .await;
                            }
                        }
                    }

                    let (should_retry, next_fb, csrf_flag) = decide_patch_retry(
                        status_u16,
                        &err,
                        attempt,
                        MAX_ATTEMPTS,
                        fallback_level,
                    );
                    if should_retry {
                        eprintln!(
                            "[SelfPub] patch_editor_blocks book={} ch={:?} attempt={}/{} status={} fallback={}->{} csrf_refresh={}",
                            target.book_id,
                            target.chapter_id,
                            attempt + 1,
                            MAX_ATTEMPTS,
                            status_u16,
                            fallback_level,
                            next_fb,
                            csrf_flag
                        );
                        fallback_level = next_fb;
                        need_csrf_refresh = csrf_flag;
                        last_err = err;
                        continue;
                    }
                    return Err(err);
                }
                Err(e) => {
                    last_err = format!("PATCH editor failed: {}", format_error_chain(&e));
                    eprintln!(
                        "[SelfPub] patch_editor_blocks book={} ch={:?} attempt={}/{} net_err={} fallback={}",
                        target.book_id,
                        target.chapter_id,
                        attempt + 1,
                        MAX_ATTEMPTS,
                        last_err,
                        fallback_level
                    );
                    need_csrf_refresh = false;
                }
            }
        }
        Err(last_err)
    }

    async fn push_chapter_drafts_and_verify(
        &self,
        book_id: u64,
        book_path: &Path,
        book_format: &str,
        content: &BookContent,
        plan: &EditorJsPlan,
        uploaded_urls: &BTreeMap<String, String>,
        existing_chapters: Vec<DraftChapterInfo>,
        opts: &SelfPubPushOptions,
        warnings: &mut Vec<String>,
        progress_cb: &Arc<impl Fn(String, usize, usize, String) + Send + Sync + 'static>,
    ) -> Result<PushEditorOutcome, String> {
        if opts.insert_trial_end_after_chapter.is_some()
            && plan
                .blocks
                .iter()
                .any(|b| matches!(b, PlannedBlock::TrialEnd { .. }))
        {
            warnings.push("ERR:warn_sp_trial_end_chapter_draft".to_string());
        }

        let groups = split_blocks_into_chapters(&plan.blocks);
        if groups.is_empty() {
            return Err("ERR:err_sp_empty_content".to_string());
        }

        append_selfpub_diag_line(&format!(
            "chapter_draft_start book={book_id} groups={} existing={}",
            groups.len(),
            existing_chapters.len()
        ));

        let mut known_ids: BTreeSet<u64> = existing_chapters.iter().map(|c| c.id).collect();
        let mut cids: Vec<u64> = Vec::with_capacity(groups.len());
        let mut adaptive_cooldown_ms: u64 = 650;

        let mut total_chapters = 0usize;
        let mut total_paragraphs = 0usize;
        let mut total_images_included = 0usize;
        let mut total_blocks = 0usize;
        let mut max_fallback_level = 0u8;
        let mut patch_returned_blocks: Vec<Option<Vec<Value>>> = Vec::with_capacity(groups.len());

        for (idx, (chap_title, chap_blocks)) in groups.iter().enumerate() {
            let chap_num = idx + 1;
            let chap_total = groups.len();
            let fb2_fname = format!("chapter_{chap_num}.fb2");
            progress_cb(
                "patch".to_string(),
                chap_num,
                chap_total,
                format!("{chap_num}/{chap_total}"),
            );

            if idx > 0 {
                if let Err(we) = self.wait_for_chapters_not_validating(book_id, None).await {
                    if we == "ERR:err_sp_not_auth" {
                        return Err(we);
                    }
                    append_selfpub_diag_line(&format!(
                        "pre_chapter_wait_warn book={book_id} ch_idx={chap_num} err={we}"
                    ));
                }
            }

            let ex_is_published = existing_chapters.get(idx).map(|c| c.is_published).unwrap_or(false);
            let can_recreate_in_order = !ex_is_published
                && (existing_chapters.get(idx).is_none() || idx + 1 >= existing_chapters.len());
            let mut uploaded_via_fb2 = false;
            let mut cid = if let Some(ex) = existing_chapters.get(idx) {
                ex.id
            } else {
                match self.create_draft_chapter(book_id, &known_ids).await {
                    Ok(new_cid) => {
                        known_ids.insert(new_cid);
                        new_cid
                    }
                    Err(create_err) if is_file_content_backend_error(&create_err) => {
                        append_selfpub_diag_line(&format!(
                            "create_stub_backend_err book={book_id} ch={chap_num}/{chap_total} trying_direct_fb2 err={create_err}"
                        ));
                        let rich_fb2 = build_chapter_fb2_xml(
                            chap_title,
                            chap_blocks,
                            Some(book_path),
                            book_format,
                            opts.include_images,
                            false,
                        );
                        let new_cid = self
                            .create_draft_chapter_with_fb2(book_id, &known_ids, &rich_fb2, &fb2_fname)
                            .await
                            .map_err(|fb2_err| {
                                if fb2_err == "ERR:err_sp_not_auth" {
                                    fb2_err
                                } else {
                                    format!(
                                        "Глава {chap_num}/{chap_total} (создание главы): {fb2_err} | заглушка: {create_err}"
                                    )
                                }
                            })?;
                        known_ids.insert(new_cid);
                        uploaded_via_fb2 = true;
                        new_cid
                    }
                    Err(create_err) => {
                        return Err(format!(
                            "Глава {chap_num}/{chap_total} (создание главы): {create_err}"
                        ));
                    }
                }
            };

            let mut settled = match self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                Ok(v) => v,
                Err(we) => {
                    if we == "ERR:err_sp_not_auth" {
                        return Err(we);
                    }
                    append_selfpub_diag_line(&format!(
                        "chapter_wait_warn book={book_id} ch={cid} err={we}"
                    ));
                    Vec::new()
                }
            };
            let mut cid_status = settled
                .iter()
                .find(|c| c.id == cid)
                .map(|c| c.status.clone())
                .unwrap_or_default();

            if is_chapter_status_invalid(&cid_status) && !uploaded_via_fb2 {
                if can_recreate_in_order {
                    append_selfpub_diag_line(&format!(
                        "chapter_file_invalid book={book_id} ch={cid} recreating=true"
                    ));
                    if let Err(de) = self.delete_draft_chapter(book_id, cid).await {
                        if de == "ERR:err_sp_not_auth" {
                            return Err(de);
                        }
                        append_selfpub_diag_line(&format!(
                            "chapter_invalid_delete_warn book={book_id} ch={cid} err={de}"
                        ));
                    }
                    match self.create_draft_chapter(book_id, &known_ids).await {
                        Ok(new_cid) => {
                            cid = new_cid;
                            known_ids.insert(cid);
                        }
                        Err(create_err) if is_file_content_backend_error(&create_err) => {
                            let rich_fb2 = build_chapter_fb2_xml(
                                chap_title,
                                chap_blocks,
                                Some(book_path),
                                book_format,
                                opts.include_images,
                                false,
                            );
                            cid = self
                                .create_draft_chapter_with_fb2(book_id, &known_ids, &rich_fb2, &fb2_fname)
                                .await
                                .map_err(|fb2_err| {
                                    if fb2_err == "ERR:err_sp_not_auth" {
                                        fb2_err
                                    } else {
                                        format!(
                                            "Глава {chap_num}/{chap_total} (валидация файла FILE_INVALID): {fb2_err}"
                                        )
                                    }
                                })?;
                            known_ids.insert(cid);
                            uploaded_via_fb2 = true;
                        }
                        Err(create_err) => {
                            return Err(format!(
                                "Глава {chap_num}/{chap_total} (валидация файла FILE_INVALID): {create_err}"
                            ));
                        }
                    }
                    settled = match self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                        Ok(v) => v,
                        Err(we) => {
                            if we == "ERR:err_sp_not_auth" {
                                return Err(we);
                            }
                            append_selfpub_diag_line(&format!(
                                "chapter_recreate_wait_warn book={book_id} ch={cid} err={we}"
                            ));
                            Vec::new()
                        }
                    };
                    cid_status = settled
                        .iter()
                        .find(|c| c.id == cid)
                        .map(|c| c.status.clone())
                        .unwrap_or_default();
                } else {
                    append_selfpub_diag_line(&format!(
                        "chapter_file_invalid book={book_id} ch={cid} recreating=false in_place_fb2=true published={ex_is_published}"
                    ));
                    let rich_fb2 = build_chapter_fb2_xml(
                        chap_title,
                        chap_blocks,
                        Some(book_path),
                        book_format,
                        opts.include_images,
                        false,
                    );
                    let mut inplace_ok = false;
                    let mut inplace_rich_err = String::new();
                    match self
                        .upload_draft_chapter_file(book_id, cid, &rich_fb2, &fb2_fname)
                        .await
                    {
                        Ok(()) => {
                            settled = match self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                                Ok(v) => v,
                                Err(we) => {
                                    if we == "ERR:err_sp_not_auth" {
                                        return Err(we);
                                    }
                                    append_selfpub_diag_line(&format!(
                                        "chapter_inplace_rich_wait_warn book={book_id} ch={cid} err={we}"
                                    ));
                                    Vec::new()
                                }
                            };
                            cid_status = settled
                                .iter()
                                .find(|c| c.id == cid)
                                .map(|c| c.status.clone())
                                .unwrap_or_default();
                            if is_chapter_status_invalid(&cid_status) {
                                inplace_rich_err = "FILE_INVALID (rich FB2)".to_string();
                            } else {
                                inplace_ok = true;
                            }
                        }
                        Err(ue) => {
                            if ue == "ERR:err_sp_not_auth" {
                                return Err(ue);
                            }
                            inplace_rich_err = ue;
                        }
                    }
                    if !inplace_ok {
                        let plain_fb2 = build_chapter_fb2_xml(
                            chap_title,
                            chap_blocks,
                            Some(book_path),
                            book_format,
                            false,
                            true,
                        );
                        self.upload_draft_chapter_file(book_id, cid, &plain_fb2, &fb2_fname)
                            .await
                            .map_err(|pe| {
                                if pe == "ERR:err_sp_not_auth" {
                                    pe
                                } else {
                                    format!(
                                        "Глава {chap_num}/{chap_total} (валидация файла FILE_INVALID): {pe} (rich: {inplace_rich_err})"
                                    )
                                }
                            })?;
                        settled = match self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                            Ok(v) => v,
                            Err(we) => {
                                if we == "ERR:err_sp_not_auth" {
                                    return Err(we);
                                }
                                append_selfpub_diag_line(&format!(
                                    "chapter_inplace_plain_wait_warn book={book_id} ch={cid} err={we}"
                                ));
                                Vec::new()
                            }
                        };
                        cid_status = settled
                            .iter()
                            .find(|c| c.id == cid)
                            .map(|c| c.status.clone())
                            .unwrap_or_default();
                        if is_chapter_status_invalid(&cid_status) {
                            return Err(format!(
                                "Глава {chap_num}/{chap_total} (валидация файла FILE_INVALID)"
                            ));
                        }
                    }
                    uploaded_via_fb2 = true;
                }
            }

            cids.push(cid);

            let mut chap_target = SelfPubTarget {
                book_id,
                chapter_id: Some(cid),
                editor_url: format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={cid}"),
                master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
            };

            let retries_used: u32;

            if uploaded_via_fb2 {
                if is_chapter_status_invalid(&cid_status) {
                    let plain_fb2 = build_chapter_fb2_xml(
                        chap_title,
                        chap_blocks,
                        Some(book_path),
                        book_format,
                        false,
                        true,
                    );
                    self.upload_draft_chapter_file(book_id, cid, &plain_fb2, &fb2_fname)
                        .await
                        .map_err(|e| {
                            if e == "ERR:err_sp_not_auth" {
                                e
                            } else {
                                format!(
                                    "Глава {chap_num}/{chap_total} (резервная FB2-загрузка): {e}"
                                )
                            }
                        })?;
                    settled = match self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                        Ok(v) => v,
                        Err(we) => {
                            if we == "ERR:err_sp_not_auth" {
                                return Err(we);
                            }
                            append_selfpub_diag_line(&format!(
                                "chapter_fb2_plain_wait_warn book={book_id} ch={cid} err={we}"
                            ));
                            Vec::new()
                        }
                    };
                    cid_status = settled
                        .iter()
                        .find(|c| c.id == cid)
                        .map(|c| c.status.clone())
                        .unwrap_or_default();
                    if is_chapter_status_invalid(&cid_status) {
                        return Err(format!(
                            "Глава {chap_num}/{chap_total} (валидация файла FILE_INVALID)"
                        ));
                    }
                }
                let rb = self.get_editor_blocks(&chap_target).await.map_err(|e| {
                    if e == "ERR:err_sp_not_auth" {
                        e
                    } else {
                        format!("Глава {chap_num}/{chap_total} (чтение редактора): {e}")
                    }
                })?;
                let (vch, vp, vi) = count_verified_editor_blocks(&rb);
                if vp == 0 && vi == 0 {
                    return Err(format!(
                        "Глава {chap_num}/{chap_total} (резервная FB2-загрузка): сервер вернул пустую главу"
                    ));
                }
                total_chapters += vch.max(1);
                total_paragraphs += vp;
                total_images_included += vi;
                total_blocks += rb.len();
                max_fallback_level = max_fallback_level.max(3);
                patch_returned_blocks.push(Some(rb));
                retries_used = 1;
            } else {
                let mut existing_chap_blocks = Vec::new();
                let mut read_err = None;
                for read_try in 0..3usize {
                    if read_try > 0 {
                        if let Err(we) = self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                            if we == "ERR:err_sp_not_auth" {
                                return Err(we);
                            }
                            append_selfpub_diag_line(&format!(
                                "chapter_read_retry_wait_warn book={book_id} ch={cid} err={we}"
                            ));
                        }
                        tokio::time::sleep(Duration::from_millis(600 * read_try as u64)).await;
                    }
                    match self.get_editor_blocks(&chap_target).await {
                        Ok(b) => {
                            existing_chap_blocks = b;
                            read_err = None;
                            break;
                        }
                        Err(e) => {
                            if e == "ERR:err_sp_not_auth" {
                                return Err(e);
                            }
                            read_err = Some(e);
                        }
                    }
                }

                let existing_empty = existing_chap_blocks.is_empty();
                let title_l1_block = extract_chapter_l1_block(
                    &existing_chap_blocks,
                    &content.title,
                    opts.update_title_block && idx == 0,
                );
                let l1_len = title_l1_block
                    .as_ref()
                    .and_then(|v| v.pointer("/data/text").and_then(|t| t.as_str()))
                    .map(|s| s.chars().count())
                    .unwrap_or(0);
                append_selfpub_diag_line(&format!(
                    "chapter_prepare book={book_id} ch={chap_num}/{chap_total} id={cid} status={cid_status} existing_blocks={} has_l1={} l1_len={l1_len} read_err={}",
                    existing_chap_blocks.len(),
                    title_l1_block.is_some(),
                    read_err.as_deref().unwrap_or("none")
                ));

                let patch_res = if let Some(re_msg) = read_err {
                    if is_file_content_backend_error(&re_msg) {
                        Err(re_msg)
                    } else {
                        return Err(format!(
                            "Глава {chap_num}/{chap_total} (чтение редактора): {re_msg}"
                        ));
                    }
                } else {
                    self.patch_editor_blocks(
                        &chap_target,
                        title_l1_block,
                        chap_blocks,
                        uploaded_urls,
                        existing_empty,
                        &content.title,
                    )
                    .await
                };

                match patch_res {
                    Ok(patch_out) => {
                        total_chapters += patch_out.chapters_count.max(1);
                        total_paragraphs += patch_out.paragraphs_count;
                        total_images_included += patch_out.images_count;
                        total_blocks += patch_out.total_blocks;
                        max_fallback_level = max_fallback_level.max(patch_out.fallback_level);
                        retries_used = patch_out.retries_used;
                        patch_returned_blocks.push(patch_out.returned_blocks);
                    }
                    Err(e) if is_file_content_backend_error(&e) => {
                        append_selfpub_diag_line(&format!(
                            "chapter_patch_failed_trying_fb2 book={book_id} ch={chap_num}/{chap_total} id={cid} err={e}"
                        ));
                        let rich_fb2 = build_chapter_fb2_xml(
                            chap_title,
                            chap_blocks,
                            Some(book_path),
                            book_format,
                            opts.include_images,
                            false,
                        );
                        let mut fb2_ok = false;
                        let mut fb2_last_err = String::new();
                        let mut plain_last_err = String::new();
                        match self
                            .upload_draft_chapter_file(book_id, cid, &rich_fb2, &fb2_fname)
                            .await
                        {
                            Ok(()) => {
                                let st_after = match self
                                    .wait_for_chapters_not_validating(book_id, Some(cid))
                                    .await
                                {
                                    Ok(v) => v,
                                    Err(we) => {
                                        if we == "ERR:err_sp_not_auth" {
                                            return Err(we);
                                        }
                                        append_selfpub_diag_line(&format!(
                                            "chapter_fb2_rich_wait_warn book={book_id} ch={cid} err={we}"
                                        ));
                                        Vec::new()
                                    }
                                };
                                let s = st_after
                                    .iter()
                                    .find(|c| c.id == cid)
                                    .map(|c| c.status.as_str())
                                    .unwrap_or("");
                                if is_chapter_status_invalid(s) {
                                    fb2_last_err = "FILE_INVALID (rich FB2)".to_string();
                                } else {
                                    fb2_ok = true;
                                }
                            }
                            Err(up_err) => {
                                if up_err == "ERR:err_sp_not_auth" {
                                    return Err(up_err);
                                }
                                fb2_last_err = up_err;
                            }
                        }

                        let plain_fb2 = if !fb2_ok {
                            build_chapter_fb2_xml(
                                chap_title,
                                chap_blocks,
                                Some(book_path),
                                book_format,
                                false,
                                true,
                            )
                        } else {
                            String::new()
                        };

                        if !fb2_ok {
                            match self
                                .upload_draft_chapter_file(book_id, cid, &plain_fb2, &fb2_fname)
                                .await
                            {
                                Ok(()) => {
                                    let st_after = match self
                                        .wait_for_chapters_not_validating(book_id, Some(cid))
                                        .await
                                    {
                                        Ok(v) => v,
                                        Err(we) => {
                                            if we == "ERR:err_sp_not_auth" {
                                                return Err(we);
                                            }
                                            append_selfpub_diag_line(&format!(
                                                "chapter_fb2_fallback_plain_wait_warn book={book_id} ch={cid} err={we}"
                                            ));
                                            Vec::new()
                                        }
                                    };
                                    let s = st_after
                                        .iter()
                                        .find(|c| c.id == cid)
                                        .map(|c| c.status.as_str())
                                        .unwrap_or("");
                                    if is_chapter_status_invalid(s) {
                                        plain_last_err = "FILE_INVALID (plain FB2)".to_string();
                                    } else {
                                        fb2_ok = true;
                                    }
                                }
                                Err(plain_err) => {
                                    if plain_err == "ERR:err_sp_not_auth" {
                                        return Err(plain_err);
                                    }
                                    plain_last_err = plain_err;
                                }
                            }
                        }

                        if !fb2_ok && can_recreate_in_order {
                            append_selfpub_diag_line(&format!(
                                "chapter_fb2_patch_failed_recreating book={book_id} ch={chap_num}/{chap_total} id={cid} rich_err={fb2_last_err} plain_err={plain_last_err}"
                            ));
                            if let Err(de) = self.delete_draft_chapter(book_id, cid).await {
                                if de == "ERR:err_sp_not_auth" {
                                    return Err(de);
                                }
                                append_selfpub_diag_line(&format!(
                                    "chapter_fb2_recreate_delete_warn book={book_id} ch={cid} err={de}"
                                ));
                            }
                            let create_res = self
                                .create_draft_chapter_with_fb2(book_id, &known_ids, &rich_fb2, &fb2_fname)
                                .await;
                            let mut recreated_is_plain = false;
                            let new_cid = match create_res {
                                Ok(nc) => Ok(nc),
                                Err(re_err) => {
                                    if re_err == "ERR:err_sp_not_auth" {
                                        return Err(re_err);
                                    }
                                    recreated_is_plain = true;
                                    self.create_draft_chapter_with_fb2(
                                        book_id,
                                        &known_ids,
                                        &plain_fb2,
                                        &fb2_fname,
                                    )
                                    .await
                                    .map_err(|pe| {
                                        if pe == "ERR:err_sp_not_auth" {
                                            pe
                                        } else {
                                            format!("{pe} (rich create: {re_err})")
                                        }
                                    })
                                }
                            };
                            match new_cid {
                                Ok(nc) => {
                                    cid = nc;
                                    known_ids.insert(cid);
                                    if let Some(last) = cids.last_mut() {
                                        *last = cid;
                                    }
                                    chap_target.chapter_id = Some(cid);
                                    chap_target.editor_url = format!(
                                        "{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={cid}"
                                    );
                                    let st_after = match self
                                        .wait_for_chapters_not_validating(book_id, Some(cid))
                                        .await
                                    {
                                        Ok(v) => v,
                                        Err(we) => {
                                            if we == "ERR:err_sp_not_auth" {
                                                return Err(we);
                                            }
                                            append_selfpub_diag_line(&format!(
                                                "chapter_fb2_recreate_wait_warn book={book_id} ch={cid} err={we}"
                                            ));
                                            Vec::new()
                                        }
                                    };
                                    let s = st_after
                                        .iter()
                                        .find(|c| c.id == cid)
                                        .map(|c| c.status.as_str())
                                        .unwrap_or("");
                                    if is_chapter_status_invalid(s) && !recreated_is_plain {
                                        if let Err(pe) = self
                                            .upload_draft_chapter_file(book_id, cid, &plain_fb2, &fb2_fname)
                                            .await
                                        {
                                            if pe == "ERR:err_sp_not_auth" {
                                                return Err(pe);
                                            }
                                            plain_last_err = format!("recreate plain patch: {pe}");
                                        } else {
                                            let st2 = match self
                                                .wait_for_chapters_not_validating(book_id, Some(cid))
                                                .await
                                            {
                                                Ok(v) => v,
                                                Err(we) => {
                                                    if we == "ERR:err_sp_not_auth" {
                                                        return Err(we);
                                                    }
                                                    append_selfpub_diag_line(&format!(
                                                        "chapter_fb2_recreate_plain_wait_warn book={book_id} ch={cid} err={we}"
                                                    ));
                                                    Vec::new()
                                                }
                                            };
                                            let s2 = st2
                                                .iter()
                                                .find(|c| c.id == cid)
                                                .map(|c| c.status.as_str())
                                                .unwrap_or("");
                                            if is_chapter_status_invalid(s2) {
                                                plain_last_err = "FILE_INVALID (recreate plain FB2)".to_string();
                                            } else {
                                                fb2_ok = true;
                                            }
                                        }
                                    } else if is_chapter_status_invalid(s) {
                                        plain_last_err = "FILE_INVALID (recreate plain FB2)".to_string();
                                    } else {
                                        fb2_ok = true;
                                    }
                                    if fb2_ok {
                                        append_selfpub_diag_line(&format!(
                                            "chapter_fb2_recreate_ok book={book_id} ch={chap_num}/{chap_total} id={cid}"
                                        ));
                                    }
                                }
                                Err(recreate_err) => {
                                    if recreate_err == "ERR:err_sp_not_auth" {
                                        return Err(recreate_err);
                                    }
                                    plain_last_err = format!("{plain_last_err} | recreate: {recreate_err}");
                                }
                            }
                        }

                        if !fb2_ok {
                            return Err(format!(
                                "Глава {chap_num}/{chap_total} (резервная FB2-загрузка): {plain_last_err} (rich: {fb2_last_err}) | исходная ошибка редактора: {e}"
                            ));
                        }

                        let rb = self.get_editor_blocks(&chap_target).await.map_err(|re| {
                            if re == "ERR:err_sp_not_auth" {
                                re
                            } else {
                                format!(
                                    "Глава {chap_num}/{chap_total} (резервная FB2-загрузка, чтение редактора): {re} | исходная ошибка редактора: {e}"
                                )
                            }
                        })?;
                        let (vch, vp, vi) = count_verified_editor_blocks(&rb);
                        if vp == 0 && vi == 0 {
                            return Err(format!(
                                "Глава {chap_num}/{chap_total} (резервная FB2-загрузка): сервер вернул пустую главу | исходная ошибка редактора: {e}"
                            ));
                        }
                        append_selfpub_diag_line(&format!(
                            "chapter_fb2_fallback_ok book={book_id} ch={chap_num}/{chap_total} id={cid} vch={vch} vp={vp} vi={vi}"
                        ));
                        total_chapters += vch.max(1);
                        total_paragraphs += vp;
                        total_images_included += vi;
                        total_blocks += rb.len();
                        max_fallback_level = max_fallback_level.max(3);
                        patch_returned_blocks.push(Some(rb));
                        retries_used = 1;
                    }
                    Err(e) => {
                        return Err(format!(
                            "Глава {chap_num}/{chap_total} (сохранение в редактор): {e}"
                        ));
                    }
                }
            }

            // Always save chapter name in its own separate PATCH (SelfPub DRF XOR rule).
            tokio::time::sleep(Duration::from_millis(300)).await;
            if let Err(e) = self.save_draft_chapter_name(book_id, cid, chap_title).await {
                if e == "ERR:err_sp_not_auth" {
                    return Err(e);
                }
                warnings.push(format!(
                    "ERR:warn_sp_chap_name|Глава {chap_num}/{chap_total}: {e}"
                ));
            }

            if let Err(we) = self.wait_for_chapters_not_validating(book_id, Some(cid)).await {
                if we == "ERR:err_sp_not_auth" {
                    return Err(we);
                }
                append_selfpub_diag_line(&format!(
                    "post_chapter_wait_warn book={book_id} ch={cid} err={we}"
                ));
            }

            adaptive_cooldown_ms =
                next_adaptive_chapter_cooldown(adaptive_cooldown_ms, retries_used);
            if idx + 1 < groups.len() {
                tokio::time::sleep(Duration::from_millis(adaptive_cooldown_ms)).await;
            }
        }

        let used_cids: BTreeSet<u64> = cids.iter().copied().collect();
        let fresh_chapters = self
            .list_draft_chapters(book_id)
            .await
            .unwrap_or_else(|_| existing_chapters.clone());
        for ex in fresh_chapters.iter().filter(|c| !used_cids.contains(&c.id)) {
            if ex.is_published {
                warnings.push(format!(
                    "Глава '{}' (id {}) уже опубликована и не удалена",
                    ex.name, ex.id
                ));
            } else if let Err(e) = self.delete_draft_chapter(book_id, ex.id).await {
                warnings.push(format!("ERR:warn_sp_chap_del|{e}"));
            }
        }

        // Full 100% GET readback verification of ALL chapter-draft chapters
        let verified_list = self.list_draft_chapters(book_id).await.unwrap_or_default();
        let verified_chapters = verified_list.len();

        let mut verified_paragraphs = 0usize;
        let mut verified_images = 0usize;
        let mut verified_chapters_ok = 0usize;
        for (idx, &cid) in cids.iter().enumerate() {
            if idx > 0 {
                tokio::time::sleep(Duration::from_millis(80)).await;
            }
            progress_cb(
                "verify".to_string(),
                idx + 1,
                cids.len(),
                format!("{}/{}", idx + 1, cids.len()),
            );
            let chap_target = SelfPubTarget {
                book_id,
                chapter_id: Some(cid),
                editor_url: format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={cid}"),
                master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
            };
            match self.get_editor_blocks(&chap_target).await {
                Ok(rb) => {
                    let (_, vp, vi) = count_verified_editor_blocks(&rb);
                    verified_paragraphs += vp;
                    verified_images += vi;
                    verified_chapters_ok += 1;
                }
                Err(e) => {
                    warnings.push(format!("GET readback chapter {} failed: {e}", idx + 1));
                    if let Some(rb) = patch_returned_blocks.get(idx).and_then(|v| v.as_ref()) {
                        let (_, vp, vi) = count_verified_editor_blocks(rb);
                        verified_paragraphs += vp;
                        verified_images += vi;
                        verified_chapters_ok += 1;
                    }
                }
            }
        }
        let verified_all_chapters = verified_chapters_ok == cids.len();

        if total_paragraphs == 0 && total_images_included == 0 {
            return Err("ERR:err_sp_empty_content".to_string());
        }
        if (total_paragraphs > 0 && verified_paragraphs == 0)
            || (total_paragraphs == 0 && total_images_included > 0 && verified_images == 0)
        {
            return Err("ERR:err_sp_editor_verify_empty".to_string());
        }

        let first_cid = cids[0];
        let editor_url = format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={first_cid}");
        Ok(PushEditorOutcome {
            chapter_id: Some(first_cid),
            editor_url,
            chapters_count: total_chapters,
            paragraphs_count: total_paragraphs,
            images_included: total_images_included,
            total_blocks,
            verified_chapters,
            verified_paragraphs,
            verified_images,
            verified_all_chapters,
            max_fallback_level,
        })
    }

    pub async fn push_book_to_editor<F>(
        &self,
        editor_url_input: &str,
        book_path: &Path,
        book_format: &str,
        book_local_id: &str,
        book_desc: Option<&str>,
        meta_genres: &[String],
        content: &BookContent,
        opts: &SelfPubPushOptions,
        on_progress: F,
    ) -> Result<SelfPubPushResult, String>
    where
        F: Fn(String, usize, usize, String) + Send + Sync + 'static,
    {
        if !self.status().authenticated {
            return Err("ERR:err_sp_not_auth".to_string());
        }
        let target = parse_editor_url(editor_url_input)?;
        let plan = build_editorjs_plan(content, opts);
        validate_editorjs_plan_non_empty(&plan)?;

        self.ensure_csrf().await?;
        reset_selfpub_diag_log();
        append_selfpub_diag_line(&format!(
            "push_start book={} chapter_id={:?} format={book_format}",
            target.book_id, target.chapter_id
        ));

        let progress_cb = Arc::new(on_progress);
        progress_cb("prepare".to_string(), 0, 1, String::new());

        let prog_for_wait = Arc::clone(&progress_cb);
        let wait_cb = move |stage: &str, detail: &str| {
            prog_for_wait(stage.to_string(), 0, 1, detail.to_string());
        };
        let (meta, st) = self
            .wait_for_book_meta_not_importing(target.book_id, Some(&wait_cb))
            .await?;
        if !st.can_edit {
            return Err(book_status_error_code(&st));
        }

        let meta_is_chapter_draft = meta.get("is_chapter_draft").and_then(|v| v.as_bool());
        let existing_chapters =
            if target.chapter_id.is_none() && meta_is_chapter_draft != Some(false) {
                match self.list_draft_chapters(target.book_id).await {
                    Ok(chs) => chs,
                    Err(e) if meta_is_chapter_draft == Some(true) => return Err(e),
                    Err(e) => {
                        eprintln!(
                            "[SelfPub] push_book_to_editor book={} list_draft_chapters probe err={e}",
                            target.book_id
                        );
                        Vec::new()
                    }
                }
            } else {
                Vec::new()
            };
        let use_chapter_draft =
            should_use_chapter_draft(&meta, target.chapter_id, existing_chapters.len());

        let mut warnings = plan.warnings.clone();

        let mut image_refs: Vec<String> = Vec::new();
        for blk in &plan.blocks {
            if let PlannedBlock::Image { source_ref, .. } = blk {
                let sr_low = source_ref.trim().to_ascii_lowercase();
                if !sr_low.starts_with("http://")
                    && !sr_low.starts_with("https://")
                    && !image_refs.contains(source_ref)
                {
                    image_refs.push(source_ref.clone());
                }
            }
        }

        let mut uploaded_urls: BTreeMap<String, String> = BTreeMap::new();
        let mut images_uploaded = 0usize;
        let total_imgs = image_refs.len();
        if total_imgs > 0 {
            for (idx, src_ref) in image_refs.into_iter().enumerate() {
                if idx > 0 {
                    tokio::time::sleep(Duration::from_millis(180)).await;
                }
                let raw = resolve_image_bytes(book_path, book_format, &src_ref);
                let res = match raw {
                    Ok(Some((raw_bytes, _mime))) => match prepare_selfpub_image(&raw_bytes) {
                        Ok(Some((fname, out_mime, out_bytes))) => {
                            self.upload_image(&target, &fname, &out_mime, &out_bytes).await
                        }
                        Ok(None) => Err("skip_tiny".to_string()),
                        Err(e) => Err(e),
                    },
                    Ok(None) => Err(format!("Image not found: {src_ref}")),
                    Err(e) => Err(e),
                };
                match res {
                    Ok(url) => {
                        uploaded_urls.insert(src_ref, url);
                        images_uploaded += 1;
                    }
                    Err(e) if e == "skip_tiny" => {}
                    Err(e) => warnings.push(format!("ERR:warn_sp_skip_img|{e}")),
                }
                progress_cb(
                    "upload_images".to_string(),
                    idx + 1,
                    total_imgs,
                    format!("{}/{total_imgs}", idx + 1),
                );
            }
        }

        let editor_out = if use_chapter_draft {
            self.push_chapter_drafts_and_verify(
                target.book_id,
                book_path,
                book_format,
                content,
                &plan,
                &uploaded_urls,
                existing_chapters,
                opts,
                &mut warnings,
                &progress_cb,
            )
            .await?
        } else {
            let existing_blocks = match self.get_editor_blocks(&target).await {
                Ok(b) if !b.is_empty() || target.chapter_id.is_some() => b,
                Ok(_) | Err(_) if target.chapter_id.is_none() => {
                    eprintln!(
                        "[SelfPub] push_book_to_editor book={} single-doc empty/unreadable, initializing FB2 stub",
                        target.book_id
                    );
                    self.init_empty_book_file(target.book_id, &content.title, false)
                        .await?;
                    if let Err(e) = self.wait_for_book_editor_ready(target.book_id, false).await {
                        eprintln!(
                            "[SelfPub] push_book_to_editor book={} readiness warning after init: {e}",
                            target.book_id
                        );
                    }
                    self.get_editor_blocks(&target).await?
                }
                Ok(b) => b,
                Err(e) => return Err(e),
            };
            let existing_empty = existing_blocks.is_empty();
            let title_l1_block = if target.chapter_id.is_some() {
                extract_chapter_l1_block(&existing_blocks, &content.title, opts.update_title_block)
            } else {
                Some(extract_l1_title_block(
                    &existing_blocks,
                    &content.title,
                    opts.update_title_block,
                ))
            };

            progress_cb("patch".to_string(), 1, 1, String::new());
            let patch_out = self
                .patch_editor_blocks(
                    &target,
                    title_l1_block,
                    &plan.blocks,
                    &uploaded_urls,
                    existing_empty,
                    &content.title,
                )
                .await?;

            // Mandatory GET readback verification for single-doc mode
            let (readback, readback_ok) = match self.get_editor_blocks(&target).await {
                Ok(rb) => (rb, true),
                Err(e) => {
                    warnings.push(format!("GET readback failed: {e}"));
                    if let Some(rb) = patch_out.returned_blocks {
                        (rb, true)
                    } else {
                        (Vec::new(), false)
                    }
                }
            };
            if target.chapter_id.is_none() && readback.len() <= 1 && patch_out.paragraphs_count > 0 {
                let probe_chapters = self.list_draft_chapters(target.book_id).await.unwrap_or_default();
                if !probe_chapters.is_empty() {
                    self.push_chapter_drafts_and_verify(
                        target.book_id,
                        book_path,
                        book_format,
                        content,
                        &plan,
                        &uploaded_urls,
                        probe_chapters,
                        opts,
                        &mut warnings,
                        &progress_cb,
                    )
                    .await?
                } else {
                    return Err("ERR:err_sp_editor_verify_empty".to_string());
                }
            } else {
                let (vh2, vp, vi) = count_verified_editor_blocks(&readback);
                if patch_out.paragraphs_count == 0 && patch_out.images_count == 0 {
                    return Err("ERR:err_sp_empty_content".to_string());
                }
                if (patch_out.paragraphs_count > 0 && vp == 0)
                    || (patch_out.paragraphs_count == 0 && patch_out.images_count > 0 && vi == 0)
                {
                    return Err("ERR:err_sp_editor_verify_empty".to_string());
                }
                let vch = if vh2 > 0 {
                    vh2
                } else if vp > 0 || vi > 0 {
                    1
                } else {
                    0
                };
                PushEditorOutcome {
                    chapter_id: target.chapter_id,
                    editor_url: target.editor_url.clone(),
                    chapters_count: patch_out.chapters_count,
                    paragraphs_count: patch_out.paragraphs_count,
                    images_included: patch_out.images_count,
                    total_blocks: patch_out.total_blocks,
                    verified_chapters: vch,
                    verified_paragraphs: vp,
                    verified_images: vi,
                    verified_all_chapters: readback_ok,
                    max_fallback_level: patch_out.fallback_level,
                }
            }
        };

        let result_chapter_id = editor_out.chapter_id;
        let result_editor_url = editor_out.editor_url;
        let chapters_count = editor_out.chapters_count;
        let paragraphs_count = editor_out.paragraphs_count;
        let total_images_included = editor_out.images_included;
        let total_blocks = editor_out.total_blocks;
        let verified_chapters = editor_out.verified_chapters;
        let verified_paragraphs = editor_out.verified_paragraphs;
        let verified_images = editor_out.verified_images;
        let verified_all_chapters = editor_out.verified_all_chapters;
        let max_fallback_level = editor_out.max_fallback_level;

        if images_uploaded > 0 && total_images_included < images_uploaded {
            warnings.push(format!(
                "Не удалось включить часть иллюстраций в блоки редактора: {total_images_included}/{images_uploaded}"
            ));
        }
        if max_fallback_level > 0 {
            warnings.push("ERR:warn_sp_patch_fallback".to_string());
        }

        let expected_images = total_images_included.max(images_uploaded);
        let editor_verify_items = build_editor_verify_items(
            chapters_count,
            paragraphs_count,
            verified_chapters,
            verified_paragraphs,
            expected_images,
            verified_images,
            verified_all_chapters,
        );
        let editor_all_ok = editor_verify_items.iter().all(|it| it.ok);

        // Sync master card (cover, annotation, up to 3 genres, up to 5 tags, age, obscene, lgbt, OWNER_ARCHIVE, without_audiobook) + 100% GET verify
        let mut meta_summary = None;
        let mut verification = None;
        if opts.sync_cover || opts.sync_annotation || opts.sync_genres_tags || opts.sync_ratings_flags {
            tokio::time::sleep(Duration::from_millis(450)).await;
            progress_cb("verify".to_string(), 1, 1, String::new());
            match self
                .sync_book_master_card(
                    target.book_id,
                    book_path,
                    book_format,
                    book_local_id,
                    &content.title,
                    book_desc,
                    meta_genres,
                    content,
                    opts,
                )
                .await
            {
                Ok((m, mut v)) => {
                    let card_all_ok = v.items.iter().all(|it| it.ok);
                    v.items.extend(editor_verify_items.clone());
                    v.all_verified = card_all_ok && editor_all_ok;
                    if !card_all_ok {
                        warnings.push("ERR:err_sp_verify_mismatch".to_string());
                    }
                    if !editor_all_ok {
                        warnings.push("ERR:err_sp_editor_verify_mismatch".to_string());
                    }
                    meta_summary = Some(m);
                    verification = Some(v);
                }
                Err(e) => {
                    warnings.push(format!("ERR:warn_sp_meta_sync|{e}"));
                }
            }
        }
        if verification.is_none() {
            if !editor_all_ok {
                warnings.push("ERR:err_sp_editor_verify_mismatch".to_string());
            }
            verification = Some(SelfPubVerifyReport {
                all_verified: editor_all_ok,
                items: editor_verify_items,
            });
        }

        progress_cb("done".to_string(), 1, 1, String::new());
        Ok(SelfPubPushResult {
            book_id: target.book_id,
            chapter_id: result_chapter_id,
            title: content.title.clone(),
            editor_url: result_editor_url,
            master_url: target.master_url,
            chapters_count,
            paragraphs_count,
            images_uploaded,
            total_blocks,
            total_chars: plan.total_chars,
            warnings,
            meta_summary,
            verification,
        })
    }
}

pub fn parse_book_edit_status(book_id: u64, meta: &Value) -> SelfPubBookStatus {
    let title = meta
        .get("title")
        .or_else(|| meta.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let book_status = meta
        .get("book_status")
        .or_else(|| meta.pointer("/statuses/ebook_status"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let is_published = meta
        .get("is_published")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let is_on_postmoderation = meta
        .get("is_on_postmoderation_and_published")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        || meta
            .get("is_on_postmoderation")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
    let api_can_edit = meta.get("can_edit").and_then(|v| v.as_bool());

    let (can_edit, lock_reason) = if is_on_postmoderation || (is_published && book_status == "in_progress") {
        (false, Some("postmoderation".to_string()))
    } else if book_status == "in_progress" {
        (false, Some("moderation".to_string()))
    } else if book_status == "unpublishing" {
        (false, Some("unpublishing".to_string()))
    } else if book_status == "importing" {
        (false, Some("importing".to_string()))
    } else if api_can_edit == Some(false) {
        (
            false,
            Some(if is_published { "postmoderation" } else { "locked" }.to_string()),
        )
    } else {
        (true, None)
    };

    SelfPubBookStatus {
        book_id,
        title,
        book_status,
        is_published,
        is_on_postmoderation,
        can_edit,
        lock_reason,
    }
}

pub fn book_status_error_code(st: &SelfPubBookStatus) -> String {
    match st.lock_reason.as_deref() {
        Some("postmoderation") => "ERR:err_sp_postmoderation".to_string(),
        Some("moderation") => "ERR:err_sp_in_moderation".to_string(),
        _ => "ERR:err_sp_edit_locked".to_string(),
    }
}

pub(crate) fn is_transient_import_lock(st: &SelfPubBookStatus) -> bool {
    st.lock_reason.as_deref() == Some("importing")
}

pub fn parse_editor_url(input: &str) -> Result<SelfPubTarget, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("ERR:err_sp_url_required".to_string());
    }
    static RE_ID: OnceLock<Regex> = OnceLock::new();
    static RE_CH: OnceLock<Regex> = OnceLock::new();
    let re_id = RE_ID.get_or_init(|| Regex::new(r"(?i)(?:selfpub\.ru/(?:books(?:/new-master)?)/(\d+)|^(\d+)$)").expect("valid url regex"));
    let cap = re_id
        .captures(trimmed)
        .ok_or_else(|| "ERR:err_sp_url_invalid".to_string())?;
    let id_str = cap.get(1).or_else(|| cap.get(2)).map(|m| m.as_str()).unwrap_or("");
    let book_id = id_str
        .parse::<u64>()
        .map_err(|_| "ERR:err_sp_url_invalid".to_string())?;
    let re_ch = RE_CH.get_or_init(|| Regex::new(r"(?i)[?&]chapterId=(\d+)").expect("valid ch regex"));
    let chapter_id = re_ch
        .captures(trimmed)
        .and_then(|c| c.get(1))
        .and_then(|m| m.as_str().parse::<u64>().ok());

    let editor_url = match chapter_id {
        Some(cid) => format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?chapterId={cid}"),
        None => format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?"),
    };
    Ok(SelfPubTarget {
        book_id,
        chapter_id,
        editor_url,
        master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
    })
}

pub fn gen_block_id() -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let mut rng = rand::rng();
    (0..10)
        .map(|_| CHARS[rng.random_range(0..CHARS.len())] as char)
        .collect()
}

fn format_error_chain(err: &dyn StdError) -> String {
    let mut parts = vec![err.to_string()];
    let mut cur = err.source();
    while let Some(src) = cur {
        let s = src.to_string();
        if !s.is_empty() && parts.last().map(|p| p != &s).unwrap_or(true) {
            parts.push(s);
        }
        cur = src.source();
    }
    parts.join(" -> ")
}

fn is_transient_http_status(status: reqwest::StatusCode) -> bool {
    matches!(
        status,
        reqwest::StatusCode::REQUEST_TIMEOUT
            | reqwest::StatusCode::TOO_MANY_REQUESTS
            | reqwest::StatusCode::INTERNAL_SERVER_ERROR
            | reqwest::StatusCode::BAD_GATEWAY
            | reqwest::StatusCode::SERVICE_UNAVAILABLE
            | reqwest::StatusCode::GATEWAY_TIMEOUT
    )
}

pub fn classify_remote_book_state(item: &Value) -> &'static str {
    let is_published = item
        .get("is_published")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let is_on_postmoderation = item
        .get("is_on_postmoderation")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        || item
            .get("is_on_postmoderation_and_published")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
    let ebook_status = item
        .pointer("/statuses/ebook_status")
        .or_else(|| item.get("book_status"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let printed_status = item
        .pointer("/statuses/printed_status")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let in_ebukva = item
        .get("in_ebukva")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let item_state = item
        .get("state")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();

    if is_on_postmoderation
        || matches!(
            ebook_status.as_str(),
            "in_progress"
                | "moderation"
                | "on_moderation"
                | "premoderation"
                | "postmoderation"
                | "importing"
                | "unpublishing"
        )
        || item_state == "moderation"
    {
        "moderation"
    } else if is_published
        || in_ebukva
        || matches!(ebook_status.as_str(), "published" | "remote_published")
        || printed_status == "remote_published"
        || item_state == "published"
    {
        "published"
    } else {
        "unpublished"
    }
}

pub fn filter_remote_books_for_state(arr: &[Value], requested_state: &str) -> Vec<SelfPubRemoteBook> {
    let st = match requested_state {
        "published" | "moderation" | "unpublished" => requested_state,
        _ => "unpublished",
    };
    let mut seen_ids: BTreeSet<u64> = BTreeSet::new();
    let mut books = Vec::new();
    for item in arr {
        let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
            continue;
        };
        if !seen_ids.insert(id) {
            continue;
        }
        let classified = classify_remote_book_state(item);
        if classified != st {
            continue;
        }
        let name = item
            .get("name")
            .or_else(|| item.get("title"))
            .and_then(|v| v.as_str())
            .unwrap_or("Untitled")
            .to_string();
        let is_published = item
            .get("is_published")
            .and_then(|v| v.as_bool())
            .unwrap_or(classified == "published");
        let is_chapter_draft = item
            .get("is_chapter_draft")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let text_volume = item
            .get("text_volume")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let cover_url = item
            .get("cover")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let ebook_status = item
            .pointer("/statuses/ebook_status")
            .or_else(|| item.get("book_status"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let ebook_status_lc = ebook_status.trim().to_ascii_lowercase();
        let is_on_postmoderation = item
            .get("is_on_postmoderation")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
            || item
                .get("is_on_postmoderation_and_published")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        let actions_edit = item
            .pointer("/actions/edit")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        let printed_status = item
            .pointer("/statuses/printed_status")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        let in_ebukva = item
            .get("in_ebukva")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let can_edit = actions_edit
            && !is_on_postmoderation
            && classified != "moderation"
            && !matches!(
                ebook_status_lc.as_str(),
                "in_progress"
                    | "unpublishing"
                    | "importing"
                    | "moderation"
                    | "on_moderation"
                    | "premoderation"
                    | "postmoderation"
            )
            && printed_status != "remote_published"
            && !in_ebukva;
        books.push(SelfPubRemoteBook {
            id,
            name,
            state: classified.to_string(),
            is_published,
            is_chapter_draft,
            text_volume,
            cover_url,
            editor_url: format!("{SELFPUB_ORIGIN}/books/{id}/editor-concept/?"),
            master_url: format!("{SELFPUB_ORIGIN}/books/{id}"),
            ebook_status,
            is_on_postmoderation,
            can_edit,
        });
    }
    books
}

fn resolve_selfpub_next_page_url(json: &Value) -> Option<String> {
    let raw = json
        .get("next")
        .or_else(|| json.pointer("/pagination/next"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())?;
    let origin_prefix = format!("{SELFPUB_ORIGIN}/");
    if raw.starts_with(&origin_prefix) {
        Some(raw.to_string())
    } else if raw.starts_with('/') && !raw.starts_with("//") {
        Some(format!("{SELFPUB_ORIGIN}{raw}"))
    } else {
        None
    }
}

pub fn is_retryable_selfpub_error(err: &str) -> bool {
    let lc = err.to_lowercase();
    lc.contains("selfpub_backend_errors")
        || lc.contains("обновлении содержимого файла")
        || lc.contains("попробуйте позже")
        || lc.contains("try again later")
        || lc.contains("temporarily")
        || lc.contains("502")
        || lc.contains("503")
        || lc.contains("504")
        || lc.contains("429")
}

fn is_file_content_backend_error(err: &str) -> bool {
    let lc = err.to_lowercase();
    lc.contains("selfpub_backend_errors")
        || lc.contains("обновлении содержимого файла")
        || lc.contains("попробуйте позже")
}

pub(crate) fn is_retryable_chapter_op_error(status: u16, err: &str) -> bool {
    let transient_code = reqwest::StatusCode::from_u16(status)
        .map(is_transient_http_status)
        .unwrap_or(false);
    status == 403 || transient_code || is_retryable_selfpub_error(err)
}

pub(crate) fn next_adaptive_chapter_cooldown(cur_ms: u64, retries_used: u32) -> u64 {
    if retries_used > 0 {
        (cur_ms.max(1200) + 600).min(3000)
    } else {
        cur_ms.saturating_sub(250).max(650)
    }
}

pub(crate) fn decide_patch_retry(
    status: u16,
    err: &str,
    attempt: usize,
    max_attempts: usize,
    cur_fallback: u8,
) -> (bool, u8, bool) {
    if attempt + 1 >= max_attempts {
        return (false, cur_fallback, false);
    }
    if err == "ERR:err_sp_not_auth" || status == 401 {
        return (false, cur_fallback, false);
    }
    if status == 403 {
        return (true, cur_fallback, true);
    }
    if is_file_content_backend_error(err) {
        let next_fb = match attempt {
            0..=2 => cur_fallback,
            3 => cur_fallback.max(1),
            4 => cur_fallback.max(2),
            _ => cur_fallback.max(3),
        };
        return (true, next_fb, false);
    }
    let transient_code = reqwest::StatusCode::from_u16(status)
        .map(is_transient_http_status)
        .unwrap_or(false);
    if transient_code || is_retryable_selfpub_error(err) {
        return (true, cur_fallback, false);
    }
    (false, cur_fallback, false)
}

pub fn extract_chapter_l1_block(
    existing_blocks: &[Value],
    book_title: &str,
    update_title_block: bool,
) -> Option<Value> {
    let first = existing_blocks.first()?;
    let is_l1 = first.get("type").and_then(|v| v.as_str()) == Some("header")
        && first.pointer("/data/level").and_then(|v| v.as_u64()) == Some(1);
    if !is_l1 {
        return None;
    }
    let existing_text = first
        .pointer("/data/text")
        .and_then(|v| v.as_str())
        .map(sanitize_header_text)
        .unwrap_or_default();
    if !update_title_block || existing_text.is_empty() {
        return Some(first.clone());
    }
    let clean_title = sanitize_header_text(book_title);
    if clean_title.is_empty() {
        return Some(first.clone());
    }
    let id = first
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(gen_block_id);
    Some(json!({
        "id": id,
        "type": "header",
        "data": { "text": clean_title, "level": 1 }
    }))
}

pub(crate) fn extract_l1_title_block(
    existing_blocks: &[Value],
    book_title: &str,
    update_title_block: bool,
) -> Value {
    let clean_book_title = sanitize_header_text(book_title);
    let fallback_title = if clean_book_title.is_empty() {
        "Без названия".to_string()
    } else {
        clean_book_title
    };

    if let Some(first) = existing_blocks.first() {
        let is_l1 = first.get("type").and_then(|v| v.as_str()) == Some("header")
            && first.pointer("/data/level").and_then(|v| v.as_u64()) == Some(1);
        if is_l1 {
            let preserved_id = first
                .get("id")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string())
                .unwrap_or_else(gen_block_id);
            let existing_text = first
                .pointer("/data/text")
                .and_then(|v| v.as_str())
                .map(sanitize_header_text)
                .unwrap_or_default();
            let final_text = if !update_title_block && !existing_text.is_empty() {
                existing_text
            } else {
                fallback_title
            };
            return json!({
                "id": preserved_id,
                "type": "header",
                "data": { "text": final_text, "level": 1 }
            });
        }
    }

    json!({
        "id": gen_block_id(),
        "type": "header",
        "data": { "text": fallback_title, "level": 1 }
    })
}

fn sanitize_payload_inline(raw: &str, fallback_level: u8, preserve_br: bool) -> String {
    match fallback_level {
        0 => balance_selfpub_inline_tags(raw),
        1 => strip_complex_inline_keep_bi(raw),
        _ => plain_xml_text_fallback(raw, preserve_br),
    }
}

struct PatchBlocksOutcome {
    chapters_count: usize,
    paragraphs_count: usize,
    images_count: usize,
    total_blocks: usize,
    fallback_level: u8,
    retries_used: u32,
    returned_blocks: Option<Vec<Value>>,
}

struct PushEditorOutcome {
    chapter_id: Option<u64>,
    editor_url: String,
    chapters_count: usize,
    paragraphs_count: usize,
    images_included: usize,
    total_blocks: usize,
    verified_chapters: usize,
    verified_paragraphs: usize,
    verified_images: usize,
    verified_all_chapters: bool,
    max_fallback_level: u8,
}

pub fn should_use_chapter_draft(
    meta: &Value,
    target_chapter_id: Option<u64>,
    existing_chapters_count: usize,
) -> bool {
    if target_chapter_id.is_some() {
        return false;
    }
    match meta.get("is_chapter_draft").and_then(|v| v.as_bool()) {
        Some(true) => true,
        Some(false) => false,
        None => existing_chapters_count > 0,
    }
}

fn is_selfpub_hosted_url(url_lc: &str) -> bool {
    let Some(rest) = url_lc
        .strip_prefix("https://")
        .or_else(|| url_lc.strip_prefix("http://"))
    else {
        return false;
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    host == "selfpub.ru" || host.ends_with(".selfpub.ru")
}

pub fn resolve_editor_image_url<'a>(
    source_ref: &'a str,
    uploaded_urls: &'a BTreeMap<String, String>,
) -> Option<&'a str> {
    resolve_editor_image_url_with_policy(source_ref, uploaded_urls, true)
}

pub(crate) fn resolve_editor_image_url_with_policy<'a>(
    source_ref: &'a str,
    uploaded_urls: &'a BTreeMap<String, String>,
    allow_external_un_uploaded: bool,
) -> Option<&'a str> {
    if let Some(uploaded) = uploaded_urls.get(source_ref) {
        let trimmed = uploaded.trim();
        if trimmed.is_empty()
            || trimmed.contains('\\')
            || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
        {
            return None;
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("https://")
            || lower.starts_with("http://")
            || trimmed.starts_with('/')
        {
            return Some(trimmed);
        }
        return None;
    }
    let trimmed = source_ref.trim();
    if trimmed.is_empty()
        || trimmed.contains('\\')
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("https://") || lower.starts_with("http://") {
        if allow_external_un_uploaded || is_selfpub_hosted_url(&lower) {
            return Some(trimmed);
        }
    }
    None
}

fn build_editor_payload_blocks(
    title_l1_block: Option<&Value>,
    blocks: &[PlannedBlock],
    uploaded_urls: &BTreeMap<String, String>,
    include_trial_end: bool,
    fallback_level: u8,
) -> (Vec<Value>, usize, usize, usize) {
    let mut final_blocks: Vec<Value> = Vec::with_capacity(blocks.len() + 1);
    if let Some(l1) = title_l1_block {
        let raw_text = l1
            .pointer("/data/text")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let clean_l1 = sanitize_header_text(raw_text);
        let id = l1
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(gen_block_id);
        final_blocks.push(json!({
            "id": id,
            "type": "header",
            "data": { "text": clean_l1, "level": 1 }
        }));
    }
    let mut paragraphs_count = 0usize;
    let mut chapters_count = 0usize;
    let mut images_count = 0usize;
    let mut seen_l2_header = false;
    let allow_external_un_uploaded = fallback_level < 3;

    for blk in blocks {
        match blk {
            PlannedBlock::Header { id, level, text } => {
                let clean_h = sanitize_header_text(text);
                if clean_h.is_empty() {
                    continue;
                }
                let eff_level = if fallback_level >= 3 && *level == 3 && !seen_l2_header {
                    2
                } else {
                    *level
                };
                if eff_level == 2 {
                    seen_l2_header = true;
                    chapters_count += 1;
                }
                final_blocks.push(json!({
                    "id": id,
                    "type": "header",
                    "data": { "text": clean_h, "level": eff_level }
                }));
            }
            PlannedBlock::Paragraph { id, text } => {
                let clean_p = sanitize_payload_inline(text, fallback_level, false);
                if formats::strip_html_tags(&clean_p).trim().is_empty() {
                    continue;
                }
                paragraphs_count += 1;
                final_blocks.push(json!({
                    "id": id,
                    "type": "paragraph",
                    "data": { "text": clean_p }
                }));
            }
            PlannedBlock::Epigraph {
                id,
                main_text,
                secondary_text,
            } => {
                if fallback_level >= 3 {
                    let clean_main = plain_xml_text_fallback(main_text, false);
                    if clean_main.trim().is_empty() {
                        continue;
                    }
                    let clean_sec = plain_xml_text_fallback(secondary_text, false);
                    let combined = if clean_sec.is_empty() {
                        clean_main
                    } else {
                        format!("{clean_main} - {clean_sec}")
                    };
                    paragraphs_count += 1;
                    final_blocks.push(json!({
                        "id": id,
                        "type": "paragraph",
                        "data": { "text": combined }
                    }));
                } else {
                    let clean_main = sanitize_payload_inline(main_text, fallback_level, true);
                    if formats::strip_html_tags(&clean_main).trim().is_empty() {
                        continue;
                    }
                    paragraphs_count += 1;
                    let clean_sec = sanitize_payload_inline(secondary_text, fallback_level, false);
                    final_blocks.push(json!({
                        "id": id,
                        "type": "epigraph",
                        "data": { "mainText": clean_main, "secondaryText": clean_sec }
                    }));
                }
            }
            PlannedBlock::Poem {
                id,
                main_text,
                secondary_text,
            } => {
                if fallback_level >= 3 {
                    let clean_main = plain_xml_text_fallback(main_text, false);
                    if clean_main.trim().is_empty() {
                        continue;
                    }
                    let clean_sec = plain_xml_text_fallback(secondary_text, false);
                    let combined = if clean_sec.is_empty() {
                        clean_main
                    } else {
                        format!("{clean_main} - {clean_sec}")
                    };
                    paragraphs_count += 1;
                    final_blocks.push(json!({
                        "id": id,
                        "type": "paragraph",
                        "data": { "text": combined }
                    }));
                } else {
                    let clean_main = sanitize_payload_inline(main_text, fallback_level, true);
                    if formats::strip_html_tags(&clean_main).trim().is_empty() {
                        continue;
                    }
                    paragraphs_count += 1;
                    let clean_sec = sanitize_payload_inline(secondary_text, fallback_level, false);
                    final_blocks.push(json!({
                        "id": id,
                        "type": "poem",
                        "data": { "mainText": clean_main, "secondaryText": clean_sec }
                    }));
                }
            }
            PlannedBlock::Quote {
                id,
                main_text,
                secondary_text,
            } => {
                if fallback_level >= 3 {
                    let clean_main = plain_xml_text_fallback(main_text, false);
                    if clean_main.trim().is_empty() {
                        continue;
                    }
                    let clean_sec = plain_xml_text_fallback(secondary_text, false);
                    let combined = if clean_sec.is_empty() {
                        clean_main
                    } else {
                        format!("{clean_main} - {clean_sec}")
                    };
                    paragraphs_count += 1;
                    final_blocks.push(json!({
                        "id": id,
                        "type": "paragraph",
                        "data": { "text": combined }
                    }));
                } else {
                    let clean_main = sanitize_payload_inline(main_text, fallback_level, true);
                    if formats::strip_html_tags(&clean_main).trim().is_empty() {
                        continue;
                    }
                    paragraphs_count += 1;
                    let clean_sec = sanitize_payload_inline(secondary_text, fallback_level, false);
                    final_blocks.push(json!({
                        "id": id,
                        "type": "quote",
                        "data": { "mainText": clean_main, "secondaryText": clean_sec }
                    }));
                }
            }
            PlannedBlock::Image { id, source_ref, .. } => {
                if let Some(resolved_url) = resolve_editor_image_url_with_policy(
                    source_ref,
                    uploaded_urls,
                    allow_external_un_uploaded,
                ) {
                    images_count += 1;
                    final_blocks.push(json!({
                        "id": id,
                        "type": "image",
                        "data": {
                            "file": { "url": resolved_url },
                            "caption": "",
                            "withBorder": false,
                            "stretched": false,
                            "withBackground": false
                        }
                    }));
                }
            }
            PlannedBlock::TrialEnd { id } => {
                if include_trial_end {
                    final_blocks.push(json!({ "id": id, "type": "trialFragmentEnd", "data": {} }));
                }
            }
        }
    }
    (final_blocks, chapters_count, paragraphs_count, images_count)
}

fn count_verified_editor_blocks(blocks: &[Value]) -> (usize, usize, usize) {
    let mut chapters = 0usize;
    let mut paras = 0usize;
    let mut imgs = 0usize;
    for b in blocks {
        let btype = b.get("type").and_then(|v| v.as_str()).unwrap_or("");
        match btype {
            "header" => {
                if b.pointer("/data/level").and_then(|v| v.as_u64()) == Some(2) {
                    chapters += 1;
                }
            }
            "paragraph" => {
                let txt = b.pointer("/data/text").and_then(|v| v.as_str()).unwrap_or("");
                if !txt.trim().is_empty() {
                    paras += 1;
                }
            }
            "epigraph" | "poem" | "quote" => {
                let txt = b.pointer("/data/mainText").and_then(|v| v.as_str()).unwrap_or("");
                if !txt.trim().is_empty() {
                    paras += 1;
                }
            }
            "image" | "picture" | "img" => {
                let has_url = ["/data/file/url", "/data/url", "/data/src", "/data/file"]
                    .iter()
                    .filter_map(|ptr| b.pointer(ptr).and_then(|v| v.as_str()))
                    .any(|s| !s.trim().is_empty());
                if has_url {
                    imgs += 1;
                }
            }
            _ => {}
        }
    }
    (chapters, paras, imgs)
}

pub fn split_blocks_into_chapters(blocks: &[PlannedBlock]) -> Vec<(String, Vec<PlannedBlock>)> {
    let mut groups: Vec<(String, Vec<PlannedBlock>)> = Vec::new();
    let mut leading_epigraphs: Vec<PlannedBlock> = Vec::new();
    let mut leading_other: Vec<PlannedBlock> = Vec::new();

    for blk in blocks {
        match blk {
            PlannedBlock::TrialEnd { .. } => {}
            PlannedBlock::Header { level: 2, text, .. } => {
                let title = if text.trim().is_empty() {
                    format!("Глава {}", groups.len() + 1)
                } else {
                    text.trim().to_string()
                };
                if groups.is_empty() {
                    let mut chap_blocks = Vec::new();
                    chap_blocks.append(&mut leading_epigraphs);
                    chap_blocks.push(blk.clone());
                    chap_blocks.append(&mut leading_other);
                    groups.push((title, chap_blocks));
                } else {
                    groups.push((title, vec![blk.clone()]));
                }
            }
            _ => {
                if let Some(last) = groups.last_mut() {
                    last.1.push(blk.clone());
                } else if matches!(blk, PlannedBlock::Epigraph { .. }) {
                    leading_epigraphs.push(blk.clone());
                } else {
                    leading_other.push(blk.clone());
                }
            }
        }
    }

    if groups.is_empty() && (!leading_epigraphs.is_empty() || !leading_other.is_empty()) {
        let mut chap_blocks = Vec::new();
        chap_blocks.append(&mut leading_epigraphs);
        chap_blocks.push(PlannedBlock::Header {
            id: gen_block_id(),
            level: 2,
            text: "Глава 1".to_string(),
        });
        chap_blocks.append(&mut leading_other);
        groups.push(("Глава 1".to_string(), chap_blocks));
    }

    groups
}

fn decode_xml_core_entities(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    static RE_NUM_ENT: OnceLock<Regex> = OnceLock::new();
    let re_num = RE_NUM_ENT.get_or_init(|| {
        Regex::new(r"&#(x[0-9A-Fa-f]{1,6}|[0-9]{1,7});").expect("valid numeric entity regex")
    });
    let with_nums = re_num.replace_all(s, |c: &regex::Captures| {
        let body = &c[1];
        let cp_opt = if let Some(hex) = body.strip_prefix('x').or_else(|| body.strip_prefix('X')) {
            u32::from_str_radix(hex, 16).ok()
        } else {
            body.parse::<u32>().ok()
        };
        if let Some(cp) = cp_opt {
            if cp == 0xA0 {
                return " ".to_string();
            }
            if let Some(ch) = char::from_u32(cp) {
                if !is_stripped_xml_control(ch) {
                    return ch.to_string();
                }
                return String::new();
            }
        }
        String::new()
    });
    with_nums
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

pub(crate) fn html_inline_to_fb2_xml(raw: &str, plain_only: bool) -> String {
    static RE_BR: OnceLock<Regex> = OnceLock::new();
    static RE_ANY_TAG: OnceLock<Regex> = OnceLock::new();
    static RE_NON_BI_TAG: OnceLock<Regex> = OnceLock::new();
    static RE_STRONG_O: OnceLock<Regex> = OnceLock::new();
    static RE_STRONG_C: OnceLock<Regex> = OnceLock::new();
    static RE_EM_O: OnceLock<Regex> = OnceLock::new();
    static RE_EM_C: OnceLock<Regex> = OnceLock::new();
    static RE_B_O: OnceLock<Regex> = OnceLock::new();
    static RE_B_C: OnceLock<Regex> = OnceLock::new();
    static RE_I_O: OnceLock<Regex> = OnceLock::new();
    static RE_I_C: OnceLock<Regex> = OnceLock::new();

    let re_br = RE_BR.get_or_init(|| Regex::new(r"(?i)<br\s*/?>").expect("valid br regex"));
    let step_br = re_br.replace_all(raw, " ");

    if plain_only {
        let re_any = RE_ANY_TAG.get_or_init(|| {
            Regex::new(r#"(?is)</?[a-z][a-z0-9]*(?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?>"#)
                .expect("valid any tag regex")
        });
        let no_tags = re_any.replace_all(&step_br, "");
        let decoded_html = decode_common_html_entities(&no_tags);
        let decoded_xml = decode_xml_core_entities(&decoded_html);
        let compact = strip_xml_control_chars(&decoded_xml)
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        return escape_xml_text(&compact);
    }

    let re_strong_o = RE_STRONG_O.get_or_init(|| Regex::new(r"(?i)<strong\b[^>]*>").expect("r"));
    let re_strong_c = RE_STRONG_C.get_or_init(|| Regex::new(r"(?i)</strong>").expect("r"));
    let re_em_o = RE_EM_O.get_or_init(|| Regex::new(r"(?i)<em\b[^>]*>").expect("r"));
    let re_em_c = RE_EM_C.get_or_init(|| Regex::new(r"(?i)</em>").expect("r"));
    let re_non_bi = RE_NON_BI_TAG.get_or_init(|| {
        Regex::new(r#"(?is)</?(?:span|a|s|del|u|sub|sup|small|mark|font|p|div|h[1-6])(?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?>"#)
            .expect("valid non-bi tag regex")
    });
    let re_b_o = RE_B_O.get_or_init(|| Regex::new(r"(?i)<b(?:\s+[^>]*)?>").expect("r"));
    let re_b_c = RE_B_C.get_or_init(|| Regex::new(r"(?i)</b>").expect("r"));
    let re_i_o = RE_I_O.get_or_init(|| Regex::new(r"(?i)<i(?:\s+[^>]*)?>").expect("r"));
    let re_i_c = RE_I_C.get_or_init(|| Regex::new(r"(?i)</i>").expect("r"));

    let norm_bi = re_strong_o.replace_all(&step_br, "<b>");
    let norm_bi = re_strong_c.replace_all(&norm_bi, "</b>");
    let norm_bi = re_em_o.replace_all(&norm_bi, "<i>");
    let norm_bi = re_em_c.replace_all(&norm_bi, "</i>");
    let norm_bi = re_non_bi.replace_all(&norm_bi, "");
    let norm_bi = re_b_o.replace_all(&norm_bi, "<b>");
    let norm_bi = re_b_c.replace_all(&norm_bi, "</b>");
    let norm_bi = re_i_o.replace_all(&norm_bi, "<i>");
    let norm_bi = re_i_c.replace_all(&norm_bi, "</i>");
    let keep_nbsp = norm_bi
        .replace("&nbsp;", "&#160;")
        .replace("&NBSP;", "&#160;");
    let decoded_html = decode_common_html_entities(&keep_nbsp);
    let balanced = balance_selfpub_inline_tags(&decoded_html);

    balanced
        .replace("<b>", "<strong>")
        .replace("</b>", "</strong>")
        .replace("<i>", "<emphasis>")
        .replace("</i>", "</emphasis>")
}

pub(crate) fn build_chapter_fb2_xml(
    chap_title: &str,
    chap_blocks: &[PlannedBlock],
    book_path: Option<&Path>,
    book_format: &str,
    include_images: bool,
    plain_only: bool,
) -> String {
    static RE_BR_SPLIT: OnceLock<Regex> = OnceLock::new();
    let re_br = RE_BR_SPLIT.get_or_init(|| Regex::new(r"(?i)<br\s*/?>").expect("valid br split"));

    let mut out = String::with_capacity(chap_blocks.len() * 128 + 512);
    out.push_str(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\" xmlns:l=\"http://www.w3.org/1999/xlink\">\n\
          <description>\n\
          </description>\n\
          <body>\n\
           <section>\n",
    );

    let first_h2 = chap_blocks.iter().find_map(|b| match b {
        PlannedBlock::Header { level: 2, text, .. } => {
            let t = html_inline_to_fb2_xml(text, true);
            if t.is_empty() { None } else { Some(t) }
        }
        _ => None,
    });
    let eff_title = first_h2.unwrap_or_else(|| {
        let t = html_inline_to_fb2_xml(chap_title, true);
        if t.is_empty() { "Глава".to_string() } else { t }
    });
    out.push_str(&format!("    <title><p>{eff_title}</p></title>\n"));

    let mut emitted_title_header = false;
    let mut has_body = false;
    let mut binaries: Vec<(String, String, String)> = Vec::new();

    for blk in chap_blocks {
        match blk {
            PlannedBlock::TrialEnd { .. } => {}
            PlannedBlock::Header { level, text, .. } => {
                if *level == 2 && !emitted_title_header {
                    emitted_title_header = true;
                    continue;
                }
                let t = html_inline_to_fb2_xml(text, true);
                if t.is_empty() {
                    continue;
                }
                has_body = true;
                if plain_only {
                    out.push_str(&format!("    <p>{t}</p>\n"));
                } else {
                    out.push_str(&format!("    <subtitle>{t}</subtitle>\n"));
                }
            }
            PlannedBlock::Paragraph { text, .. } => {
                let p = html_inline_to_fb2_xml(text, plain_only);
                if formats::strip_html_tags(&p).trim().is_empty() {
                    continue;
                }
                has_body = true;
                out.push_str(&format!("    <p>{p}</p>\n"));
            }
            PlannedBlock::Epigraph {
                main_text,
                secondary_text,
                ..
            } => {
                let lines: Vec<String> = re_br
                    .split(main_text)
                    .map(|l| html_inline_to_fb2_xml(l, plain_only))
                    .filter(|l| !formats::strip_html_tags(l).trim().is_empty())
                    .collect();
                if lines.is_empty() {
                    continue;
                }
                let sec = html_inline_to_fb2_xml(secondary_text, plain_only);
                if plain_only {
                    has_body = true;
                    for line in lines {
                        out.push_str(&format!("    <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("    <p>{sec}</p>\n"));
                    }
                } else if !has_body {
                    out.push_str("    <epigraph>\n");
                    for line in lines {
                        out.push_str(&format!("     <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("     <text-author>{sec}</text-author>\n"));
                    }
                    out.push_str("    </epigraph>\n");
                } else {
                    out.push_str("    <cite>\n");
                    for line in lines {
                        out.push_str(&format!("     <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("     <text-author>{sec}</text-author>\n"));
                    }
                    out.push_str("    </cite>\n");
                }
            }
            PlannedBlock::Quote {
                main_text,
                secondary_text,
                ..
            } => {
                let lines: Vec<String> = re_br
                    .split(main_text)
                    .map(|l| html_inline_to_fb2_xml(l, plain_only))
                    .filter(|l| !formats::strip_html_tags(l).trim().is_empty())
                    .collect();
                if lines.is_empty() {
                    continue;
                }
                let sec = html_inline_to_fb2_xml(secondary_text, plain_only);
                has_body = true;
                if plain_only {
                    for line in lines {
                        out.push_str(&format!("    <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("    <p>{sec}</p>\n"));
                    }
                } else {
                    out.push_str("    <cite>\n");
                    for line in lines {
                        out.push_str(&format!("     <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("     <text-author>{sec}</text-author>\n"));
                    }
                    out.push_str("    </cite>\n");
                }
            }
            PlannedBlock::Poem {
                main_text,
                secondary_text,
                ..
            } => {
                let lines: Vec<String> = re_br
                    .split(main_text)
                    .map(|l| html_inline_to_fb2_xml(l, plain_only))
                    .filter(|l| !formats::strip_html_tags(l).trim().is_empty())
                    .collect();
                if lines.is_empty() {
                    continue;
                }
                let sec = html_inline_to_fb2_xml(secondary_text, plain_only);
                has_body = true;
                if plain_only {
                    for line in lines {
                        out.push_str(&format!("    <p>{line}</p>\n"));
                    }
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("    <p>{sec}</p>\n"));
                    }
                } else {
                    out.push_str("    <poem>\n     <stanza>\n");
                    for line in lines {
                        out.push_str(&format!("      <v>{line}</v>\n"));
                    }
                    out.push_str("     </stanza>\n");
                    if !formats::strip_html_tags(&sec).trim().is_empty() {
                        out.push_str(&format!("     <text-author>{sec}</text-author>\n"));
                    }
                    out.push_str("    </poem>\n");
                }
            }
            PlannedBlock::Image { source_ref, .. } => {
                if !include_images || plain_only {
                    continue;
                }
                let Some(path) = book_path else {
                    continue;
                };
                match resolve_image_bytes(path, book_format, source_ref) {
                    Ok(Some((raw_bytes, _))) => match prepare_selfpub_image(&raw_bytes) {
                        Ok(Some((_fname, out_mime, out_bytes))) => {
                            let img_id = format!("img_{}", binaries.len());
                            has_body = true;
                            out.push_str(&format!("    <image l:href=\"#{img_id}\"/>\n"));
                            binaries.push((img_id, out_mime, B64.encode(&out_bytes)));
                        }
                        Ok(None) => {}
                        Err(e) => {
                            append_selfpub_diag_line(&format!(
                                "fb2_image_prepare_skip err={e}"
                            ));
                        }
                    },
                    Ok(None) => {}
                    Err(e) => {
                        append_selfpub_diag_line(&format!(
                            "fb2_image_resolve_skip err={e}"
                        ));
                    }
                }
            }
        }
    }

    if !has_body {
        out.push_str("    <p>&#160;</p>\n");
    }
    out.push_str("   </section>\n  </body>\n");
    for (id, mime, b64) in binaries {
        let safe_mime = escape_xml_text(&mime);
        out.push_str(&format!(
            "  <binary id=\"{id}\" content-type=\"{safe_mime}\">{b64}</binary>\n"
        ));
    }
    out.push_str("</FictionBook>");
    out
}

fn normalize_title_for_compare(s: &str) -> String {
    static RE_EDITION: OnceLock<Regex> = OnceLock::new();
    let re_ed = RE_EDITION.get_or_init(|| {
        Regex::new(
            r"(?i)(?:\s*[\(\[]\s*(?:\d+-?е\s+изд(?:ание)?|изд(?:ание)?\.?\s*\d*|черновик|draft|edition\s*\d*|ред(?:акция)?\.?[^)\]]*|полная\s+версия|испр\.?[^)\]]*)\s*[\)\]]\s*|\s*-\s*(?:\d+-?е\s+изд(?:ание)?|черновик|draft)\s*)$",
        )
        .expect("valid edition regex")
    });
    let mut work = s
        .replace('\u{2012}', "-")
        .replace('\u{2013}', "-")
        .replace('\u{2014}', "-")
        .replace('\u{2015}', "-")
        .trim()
        .to_string();
    loop {
        let trimmed = re_ed.replace(&work, "").trim().to_string();
        if trimmed == work {
            break;
        }
        work = trimmed;
    }
    let mut cleaned = String::with_capacity(work.len());
    for ch in work.chars() {
        let low = match ch {
            'Ё' | 'ё' => 'е',
            c => c,
        };
        if low.is_alphanumeric() {
            for lc in low.to_lowercase() {
                cleaned.push(lc);
            }
        } else {
            cleaned.push(' ');
        }
    }
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn titles_differ(local_title: &str, remote_title: &str) -> bool {
    normalize_title_for_compare(local_title) != normalize_title_for_compare(remote_title)
}

fn extract_api_errors(body: &str) -> Option<String> {
    let trimmed = body.trim_start();
    let lower_prefix: String = trimmed
        .chars()
        .take(32)
        .collect::<String>()
        .to_ascii_lowercase();
    if lower_prefix.starts_with("<!doctype") || lower_prefix.starts_with("<html") {
        return Some("ERR:err_sp_not_auth".to_string());
    }
    let v: Value = serde_json::from_str(trimmed).ok()?;
    if let Some(errs) = v.get("errors").and_then(|e| e.as_array()) {
        if !errs.is_empty() {
            let mut parts = Vec::new();
            for e in errs {
                if let Some(s) = e.as_str() {
                    parts.push(s.to_string());
                } else if let Some(msgs) = e.get("messages").and_then(|m| m.as_array()) {
                    let field = e.get("field").and_then(|f| f.as_str()).unwrap_or("");
                    let joined = msgs
                        .iter()
                        .filter_map(|m| m.as_str())
                        .collect::<Vec<_>>()
                        .join(", ");
                    if !joined.is_empty() {
                        if field.is_empty() {
                            parts.push(joined);
                        } else {
                            parts.push(format!("{field}: {joined}"));
                        }
                    }
                }
            }
            if !parts.is_empty() {
                return Some(parts.join("; "));
            }
        }
    }
    if let Some(errs_obj) = v.get("errors").and_then(|e| e.as_object()) {
        let mut parts = Vec::new();
        for (field, val) in errs_obj {
            if let Some(s) = val.as_str() {
                if !s.trim().is_empty() {
                    parts.push(format!("{field}: {}", s.trim()));
                }
            } else if let Some(arr) = val.as_array() {
                let joined = arr
                    .iter()
                    .filter_map(|m| m.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .collect::<Vec<_>>()
                    .join(", ");
                if !joined.is_empty() {
                    parts.push(format!("{field}: {joined}"));
                }
            }
        }
        if !parts.is_empty() {
            return Some(parts.join("; "));
        }
    }
    if let Some(be) = v.get("selfpub_backend_errors") {
        if let Some(s) = be.as_str() {
            if !s.trim().is_empty() {
                return Some(format!("selfpub_backend_errors: {}", s.trim()));
            }
        } else if let Some(arr) = be.as_array() {
            let joined = arr
                .iter()
                .filter_map(|m| m.as_str())
                .filter(|s| !s.trim().is_empty())
                .collect::<Vec<_>>()
                .join(", ");
            if !joined.is_empty() {
                return Some(format!("selfpub_backend_errors: {joined}"));
            }
        }
    }
    if v.get("status").and_then(|s| s.as_str()) == Some("error") {
        let msg = v
            .get("message")
            .or_else(|| v.get("error"))
            .or_else(|| v.get("detail"))
            .and_then(|m| m.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("SelfPub API returned status=error");
        return Some(msg.to_string());
    }
    if let Some(detail) = v.get("detail").and_then(|d| d.as_str()) {
        let dt = detail.trim();
        if !dt.is_empty() {
            return Some(dt.to_string());
        }
    }
    None
}

fn append_multipart_field(buf: &mut Vec<u8>, boundary: &str, name: &str, value: &str) {
    buf.extend_from_slice(
        format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n")
            .as_bytes(),
    );
}

fn append_multipart_file(
    buf: &mut Vec<u8>,
    boundary: &str,
    field: &str,
    filename: &str,
    mime: &str,
    bytes: &[u8],
) {
    buf.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\nContent-Type: {mime}\r\n\r\n"
        )
        .as_bytes(),
    );
    buf.extend_from_slice(bytes);
    buf.extend_from_slice(b"\r\n");
}

pub fn build_multipart_image(boundary: &str, filename: &str, mime: &str, bytes: &[u8]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(bytes.len() + 256);
    append_multipart_file(&mut buf, boundary, "image", filename, mime, bytes);
    buf.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    buf
}

pub(crate) fn build_chapter_file_patch_multipart(
    boundary: &str,
    file_name: &str,
    fb2_xml: &str,
) -> Vec<u8> {
    let mut body = Vec::with_capacity(fb2_xml.len() + 256);
    append_multipart_file(
        &mut body,
        boundary,
        "file",
        file_name,
        "text/xml",
        fb2_xml.as_bytes(),
    );
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    body
}

pub fn prepare_selfpub_cover(raw_bytes: &[u8]) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(raw_bytes).map_err(|e| format!("Decode cover failed: {e}"))?;
    let (w, h) = img.dimensions();
    if w == 0 || h == 0 {
        return Err("ERR:err_sp_cover_empty".to_string());
    }
    let mut work = img;
    // SelfPub requires >= 500x625 px
    if w < 500 || h < 625 {
        let sx = 500.0 / w as f64;
        let sy = 625.0 / h as f64;
        let scale = sx.max(sy);
        let nw = (w as f64 * scale).ceil().max(500.0) as u32;
        let nh = (h as f64 * scale).ceil().max(625.0) as u32;
        work = work.resize_exact(nw, nh, FilterType::Lanczos3);
    }
    let (cw, ch) = work.dimensions();
    if cw > 2400 || ch > 2400 {
        work = work.resize(2400, 2400, FilterType::Lanczos3);
    }
    let rgb = work.to_rgb8();
    const MAX_COVER_BYTES: usize = 19_500_000;
    for quality in [92u8, 86, 78, 68, 56] {
        let mut out = Vec::new();
        {
            let mut cursor = Cursor::new(&mut out);
            let mut enc = JpegEncoder::new_with_quality(&mut cursor, quality);
            enc.encode_image(&rgb)
                .map_err(|e| format!("Cover JPEG encode failed: {e}"))?;
        }
        if out.len() <= MAX_COVER_BYTES {
            return Ok(out);
        }
    }
    Err("ERR:err_sp_cover_too_big".to_string())
}

pub fn prepare_selfpub_image(raw_bytes: &[u8]) -> Result<Option<(String, String, Vec<u8>)>, String> {
    let img = image::load_from_memory(raw_bytes).map_err(|e| format!("Decode image failed: {e}"))?;
    let (w, h) = img.dimensions();
    if w < 24 || h < 24 {
        return Ok(None); // skip tiny decorative spacers/glyphs
    }

    let ar = w as f64 / h as f64;
    let target_ar = TARGET_IMG_W as f64 / TARGET_IMG_H as f64;

    if (ar - target_ar).abs() <= 0.10 {
        let fixed = if w == TARGET_IMG_W && h == TARGET_IMG_H {
            img
        } else {
            img.resize_exact(TARGET_IMG_W, TARGET_IMG_H, FilterType::Lanczos3)
        };
        let rgb = fixed.to_rgb8();
        for quality in [88u8, 80, 72, 62] {
            let mut out = Vec::new();
            {
                let mut cursor = Cursor::new(&mut out);
                let mut enc = JpegEncoder::new_with_quality(&mut cursor, quality);
                enc.encode_image(&rgb)
                    .map_err(|e| format!("JPEG encode failed: {e}"))?;
            }
            if out.len() <= MAX_IMAGE_BYTES {
                return Ok(Some(("illustration.jpg".to_string(), "image/jpeg".to_string(), out)));
            }
        }
        let mut out = Vec::new();
        {
            let mut cursor = Cursor::new(&mut out);
            let mut enc = JpegEncoder::new_with_quality(&mut cursor, 52);
            enc.encode_image(&rgb)
                .map_err(|e| format!("Final JPEG encode failed: {e}"))?;
        }
        return Ok(Some(("illustration.jpg".to_string(), "image/jpeg".to_string(), out)));
    }

    // Non-16:9 illustration: fit proportionally centered on a fixed 1280x720 canvas (zero crop, zero distortion)
    let scaled = img.resize(TARGET_IMG_W, TARGET_IMG_H, FilterType::Lanczos3);
    let (sw, sh) = scaled.dimensions();
    let ox = ((TARGET_IMG_W.saturating_sub(sw)) / 2) as i64;
    let oy = ((TARGET_IMG_H.saturating_sub(sh)) / 2) as i64;

    let scaled_rgba = scaled.to_rgba8();
    let has_transparency = img.color().has_alpha() && scaled_rgba.pixels().any(|p| p[3] < 250);

    if has_transparency {
        let mut rgba_canvas = image::RgbaImage::from_pixel(TARGET_IMG_W, TARGET_IMG_H, image::Rgba([0, 0, 0, 0]));
        image::imageops::overlay(&mut rgba_canvas, &scaled_rgba, ox, oy);
        let mut png_bytes = Vec::new();
        image::DynamicImage::ImageRgba8(rgba_canvas)
            .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .map_err(|e| format!("PNG encode failed: {e}"))?;
        if png_bytes.len() <= MAX_IMAGE_BYTES {
            return Ok(Some(("illustration.png".to_string(), "image/png".to_string(), png_bytes)));
        }
    }

    // Opaque non-16:9 (or PNG overflow fallback): composite onto clean white 1280x720 RGB JPEG
    let mut white_canvas = image::RgbaImage::from_pixel(TARGET_IMG_W, TARGET_IMG_H, image::Rgba([255, 255, 255, 255]));
    image::imageops::overlay(&mut white_canvas, &scaled_rgba, ox, oy);
    let rgb = image::DynamicImage::ImageRgba8(white_canvas).to_rgb8();
    for quality in [86u8, 78, 70, 58] {
        let mut out = Vec::new();
        {
            let mut cursor = Cursor::new(&mut out);
            let mut enc = JpegEncoder::new_with_quality(&mut cursor, quality);
            enc.encode_image(&rgb)
                .map_err(|e| format!("JPEG encode failed: {e}"))?;
        }
        if out.len() <= MAX_IMAGE_BYTES {
            return Ok(Some(("illustration.jpg".to_string(), "image/jpeg".to_string(), out)));
        }
    }
    Err("ERR:err_sp_img_too_big".to_string())
}

fn resolve_image_bytes(book_path: &Path, book_format: &str, source_ref: &str) -> Result<Option<(Vec<u8>, String)>, String> {
    if let Some(rest) = source_ref.strip_prefix("data:") {
        if let Some((meta, data_part)) = rest.split_once(',') {
            let mime = meta.split(';').next().unwrap_or("image/png").to_string();
            if meta.contains(";base64") {
                let bytes = B64.decode(data_part.trim()).map_err(|e| e.to_string())?;
                return Ok(Some((bytes, mime)));
            }
        }
        return Ok(None);
    }
    let res_path = if let Some(pos) = source_ref.find("/res/") {
        &source_ref[pos + 5..]
    } else {
        source_ref
    };
    Ok(formats::load_resource(book_path, book_format, res_path).map(|(m, b)| (b, m)))
}

fn is_stripped_xml_control(ch: char) -> bool {
    let cp = ch as u32;
    matches!(
        cp,
        0x00..=0x08 | 0x0B | 0x0C | 0x0E..=0x1F | 0x7F..=0x9F | 0xFEFF | 0xFFFE | 0xFFFF
    )
}

fn strip_xml_control_chars(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\t' | '\n' | '\r' | '\u{00A0}' => out.push(' '),
            c if is_stripped_xml_control(c) => {}
            c => out.push(c),
        }
    }
    out
}

fn normalize_text(s: &str, normalize_hyphens: bool) -> String {
    let mut out = strip_xml_control_chars(s);
    if normalize_hyphens {
        out = out
            .replace('\u{2014}', "-")
            .replace('\u{2013}', "-")
            .replace('\u{2012}', "-")
            .replace('\u{2015}', "-");
    }
    out
}

fn escape_tooltip_attr(raw: &str, normalize_hyphens: bool) -> String {
    normalize_text(raw, normalize_hyphens)
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn decode_common_html_entities(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    s.replace("&nbsp;", " ")
        .replace("&NBSP;", " ")
        .replace("&shy;", "")
        .replace("&thinsp;", " ")
        .replace("&ensp;", " ")
        .replace("&emsp;", " ")
        .replace("&laquo;", "\u{00AB}")
        .replace("&raquo;", "\u{00BB}")
        .replace("&mdash;", "\u{2014}")
        .replace("&ndash;", "\u{2013}")
        .replace("&hellip;", "...")
        .replace("&copy;", "\u{00A9}")
        .replace("&reg;", "\u{00AE}")
        .replace("&trade;", "\u{2122}")
        .replace("&deg;", "\u{00B0}")
        .replace("&plusmn;", "\u{00B1}")
        .replace("&times;", "\u{00D7}")
        .replace("&minus;", "-")
        .replace("&lsquo;", "'")
        .replace("&rsquo;", "'")
        .replace("&ldquo;", "\"")
        .replace("&rdquo;", "\"")
        .replace("&bdquo;", "\u{201E}")
}

fn parse_xml_entity_at(s: &str) -> Option<(usize, Option<&'static str>)> {
    if !s.starts_with('&') {
        return None;
    }
    let bytes = s.as_bytes();
    let max_scan = bytes.len().min(16);
    let mut semi = None;
    for idx in 1..max_scan {
        let b = bytes[idx];
        if b == b';' {
            semi = Some(idx);
            break;
        }
        if !(b.is_ascii_alphanumeric() || b == b'#') {
            return None;
        }
    }
    let semi_idx = semi?;
    if semi_idx <= 1 {
        return None;
    }
    let body = &s[1..semi_idx];
    let total_len = semi_idx + 1;
    if body.eq_ignore_ascii_case("nbsp") {
        return Some((total_len, Some(" ")));
    }
    if matches!(body, "amp" | "lt" | "gt" | "quot" | "apos") {
        return Some((total_len, None));
    }
    if let Some(num) = body.strip_prefix('#') {
        let cp = if let Some(hex) = num.strip_prefix('x').or_else(|| num.strip_prefix('X')) {
            if hex.is_empty() || hex.len() > 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            u32::from_str_radix(hex, 16).ok()?
        } else {
            if num.is_empty() || num.len() > 7 || !num.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            num.parse::<u32>().ok()?
        };
        if matches!(cp, 0x09 | 0x0A | 0x0D) {
            return Some((total_len, Some(" ")));
        }
        if matches!(
            cp,
            0x20..=0x7E | 0xA0..=0xD7FF | 0xE000..=0xFFFD | 0x10000..=0x10FFFF
        ) && cp != 0xFEFF
        {
            return Some((total_len, None));
        }
        return Some((total_len, Some("")));
    }
    None
}

fn escape_selfpub_text_segment(seg: &str) -> String {
    let mut out = String::with_capacity(seg.len());
    let mut i = 0usize;
    while i < seg.len() {
        let Some(ch) = seg[i..].chars().next() else {
            break;
        };
        match ch {
            '<' => {
                out.push_str("&lt;");
                i += 1;
            }
            '>' => {
                out.push_str("&gt;");
                i += 1;
            }
            '&' => {
                if let Some((consumed, replacement)) = parse_xml_entity_at(&seg[i..]) {
                    match replacement {
                        Some(rep) => out.push_str(rep),
                        None => out.push_str(&seg[i..i + consumed]),
                    }
                    i += consumed;
                } else {
                    out.push_str("&amp;");
                    i += 1;
                }
            }
            '\t' | '\n' | '\r' | '\u{00A0}' => {
                out.push(' ');
                i += ch.len_utf8();
            }
            c if is_stripped_xml_control(c) => {
                i += c.len_utf8();
            }
            c => {
                out.push(c);
                i += c.len_utf8();
            }
        }
    }
    out
}

fn find_tag_end(s: &str) -> Option<usize> {
    let bytes = s.as_bytes();
    if bytes.first() != Some(&b'<') {
        return None;
    }
    let mut in_quote: Option<u8> = None;
    let mut i = 1usize;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = in_quote {
            if b == q {
                in_quote = None;
            }
        } else {
            match b {
                b'"' | b'\'' => in_quote = Some(b),
                b'<' => return None,
                b'>' => return Some(i + 1),
                _ => {}
            }
        }
        i += 1;
    }
    None
}

enum AllowedInlineTag {
    Br,
    Open {
        name: &'static str,
        open_html: String,
    },
    Close(&'static str),
}

fn parse_allowed_inline_tag(s: &str) -> Option<(AllowedInlineTag, usize)> {
    let end = find_tag_end(s)?;
    let inner = &s[1..end - 1];
    if let Some(rest) = inner.strip_prefix('/') {
        let name = rest.trim();
        if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphabetic()) {
            return None;
        }
        let canon = match name.to_ascii_lowercase().as_str() {
            "b" => "b",
            "i" => "i",
            "s" => "s",
            "sub" => "sub",
            "sup" => "sup",
            "a" => "a",
            "span" => "span",
            _ => return None,
        };
        return Some((AllowedInlineTag::Close(canon), end));
    }

    let name_len = inner
        .bytes()
        .take_while(|b| b.is_ascii_alphanumeric())
        .count();
    if name_len == 0 || !inner.as_bytes()[0].is_ascii_alphabetic() {
        return None;
    }
    let tag_name = inner[..name_len].to_ascii_lowercase();
    let attrs = &inner[name_len..];
    if !attrs.is_empty() {
        let first_attr_byte = attrs.as_bytes()[0];
        if !first_attr_byte.is_ascii_whitespace() && first_attr_byte != b'/' {
            return None;
        }
    }

    match tag_name.as_str() {
        "br" => {
            let trimmed = attrs.trim();
            if trimmed.is_empty() || trimmed == "/" {
                Some((AllowedInlineTag::Br, end))
            } else {
                None
            }
        }
        "b" | "i" | "s" | "sub" | "sup" => {
            if attrs.trim().is_empty() {
                let canon = match tag_name.as_str() {
                    "b" => "b",
                    "i" => "i",
                    "s" => "s",
                    "sub" => "sub",
                    _ => "sup",
                };
                Some((
                    AllowedInlineTag::Open {
                        name: canon,
                        open_html: format!("<{canon}>"),
                    },
                    end,
                ))
            } else {
                None
            }
        }
        "a" => {
            static RE_HREF: OnceLock<Regex> = OnceLock::new();
            let re_href = RE_HREF.get_or_init(|| {
                Regex::new(r#"(?i)\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')"#)
                    .expect("valid href regex")
            });
            let cap = re_href.captures(attrs)?;
            let raw_url = cap
                .get(1)
                .or_else(|| cap.get(2))
                .map(|m| m.as_str())
                .unwrap_or("");
            let decoded = strip_xml_control_chars(&formats::html_unescape(raw_url));
            let trimmed = decoded.trim();
            if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
                return None;
            }
            let safe_url = formats::html_escape(trimmed);
            Some((
                AllowedInlineTag::Open {
                    name: "a",
                    open_html: format!(r#"<a href="{safe_url}">"#),
                },
                end,
            ))
        }
        "span" => {
            static RE_CLS: OnceLock<Regex> = OnceLock::new();
            static RE_TT: OnceLock<Regex> = OnceLock::new();
            let re_cls = RE_CLS.get_or_init(|| {
                Regex::new(r#"(?is)\bclass\s*=\s*(?:"[^"]*\bcdx-tooltip\b[^"]*"|'[^']*\bcdx-tooltip\b[^']*')"#)
                    .expect("valid class regex")
            });
            if !re_cls.is_match(attrs) {
                return None;
            }
            let re_tt = RE_TT.get_or_init(|| {
                Regex::new(r#"(?is)\bdata-tooltip\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
                    .expect("valid tooltip regex")
            });
            let cap = re_tt.captures(attrs)?;
            let raw_val = cap
                .get(1)
                .or_else(|| cap.get(2))
                .map(|m| m.as_str())
                .unwrap_or("");
            let decoded = formats::html_unescape(raw_val);
            let safe = escape_tooltip_attr(&decoded, false);
            Some((
                AllowedInlineTag::Open {
                    name: "span",
                    open_html: format!(r#"<span class="cdx-tooltip" data-tooltip="{safe}">"#),
                },
                end,
            ))
        }
        _ => None,
    }
}

struct OpenTagEntry {
    name: &'static str,
    open_html: String,
    extra_opens: usize,
}

pub fn balance_selfpub_inline_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    let mut stack: Vec<OpenTagEntry> = Vec::new();
    let mut pending_reopen: Vec<(&'static str, String)> = Vec::new();

    let flush_pending = |out: &mut String,
                         stack: &mut Vec<OpenTagEntry>,
                         pending: &mut Vec<(&'static str, String)>| {
        while let Some((name, open_html)) = pending.pop() {
            out.push_str(&open_html);
            stack.push(OpenTagEntry {
                name,
                open_html,
                extra_opens: 0,
            });
        }
    };

    let emit_text = |seg: &str,
                     out: &mut String,
                     stack: &mut Vec<OpenTagEntry>,
                     pending: &mut Vec<(&'static str, String)>| {
        if seg.is_empty() {
            return;
        }
        let escaped = escape_selfpub_text_segment(seg);
        if !escaped.is_empty() {
            flush_pending(out, stack, pending);
            out.push_str(&escaped);
        }
    };

    let bytes = input.as_bytes();
    let mut i = 0usize;
    let mut text_start = 0usize;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            if let Some((tag, consumed)) = parse_allowed_inline_tag(&input[i..]) {
                emit_text(&input[text_start..i], &mut out, &mut stack, &mut pending_reopen);
                match tag {
                    AllowedInlineTag::Br => {
                        out.push_str("<br>");
                    }
                    AllowedInlineTag::Open { name, open_html } => {
                        flush_pending(&mut out, &mut stack, &mut pending_reopen);
                        if matches!(name, "a" | "span") {
                            if let Some(pos) = stack.iter().rposition(|e| e.name == name) {
                                let mut to_reopen = Vec::new();
                                while stack.len() > pos + 1 {
                                    if let Some(top) = stack.pop() {
                                        out.push_str("</");
                                        out.push_str(top.name);
                                        out.push('>');
                                        to_reopen.push((top.name, top.open_html));
                                    }
                                }
                                if let Some(prev) = stack.pop() {
                                    out.push_str("</");
                                    out.push_str(prev.name);
                                    out.push('>');
                                }
                                while let Some((rn, rh)) = to_reopen.pop() {
                                    out.push_str(&rh);
                                    stack.push(OpenTagEntry {
                                        name: rn,
                                        open_html: rh,
                                        extra_opens: 0,
                                    });
                                }
                            }
                            out.push_str(&open_html);
                            stack.push(OpenTagEntry {
                                name,
                                open_html,
                                extra_opens: 0,
                            });
                        } else if let Some(existing) =
                            stack.iter_mut().rev().find(|e| e.name == name)
                        {
                            existing.extra_opens += 1;
                        } else {
                            out.push_str(&open_html);
                            stack.push(OpenTagEntry {
                                name,
                                open_html,
                                extra_opens: 0,
                            });
                        }
                    }
                    AllowedInlineTag::Close(name) => {
                        if let Some(ppos) = pending_reopen.iter().position(|(n, _)| *n == name) {
                            pending_reopen.remove(ppos);
                        } else if let Some(pos) = stack.iter().rposition(|e| e.name == name) {
                            if stack[pos].extra_opens > 0 {
                                stack[pos].extra_opens -= 1;
                            } else {
                                while stack.len() > pos + 1 {
                                    if let Some(top) = stack.pop() {
                                        out.push_str("</");
                                        out.push_str(top.name);
                                        out.push('>');
                                        pending_reopen.push((top.name, top.open_html));
                                    }
                                }
                                if let Some(matched) = stack.pop() {
                                    out.push_str("</");
                                    out.push_str(matched.name);
                                    out.push('>');
                                }
                            }
                        }
                    }
                }
                i += consumed;
                text_start = i;
                continue;
            }
        }
        i += 1;
    }

    emit_text(&input[text_start..], &mut out, &mut stack, &mut pending_reopen);

    pending_reopen.clear();
    while let Some(top) = stack.pop() {
        out.push_str("</");
        out.push_str(top.name);
        out.push('>');
    }
    out
}

fn sanitize_header_text(raw: &str) -> String {
    static RE_BR: OnceLock<Regex> = OnceLock::new();
    static RE_INLINE_TAG: OnceLock<Regex> = OnceLock::new();
    static RE_ANY_HTML_TAG: OnceLock<Regex> = OnceLock::new();
    let re_br = RE_BR.get_or_init(|| Regex::new(r"(?i)<br\s*/?>").expect("valid br regex"));
    let re_inline = RE_INLINE_TAG.get_or_init(|| {
        Regex::new(r#"(?is)</?(?:b|i|s|strong|em|del|u|sub|sup|span|a|small|mark|font)(?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?>"#)
            .expect("valid inline tag regex")
    });
    let re_any = RE_ANY_HTML_TAG.get_or_init(|| {
        Regex::new(r#"(?is)</?[a-z][a-z0-9]*(?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?>"#)
            .expect("valid html tag regex")
    });
    let step1 = re_br.replace_all(raw, " ");
    let step2 = re_inline.replace_all(&step1, "");
    let step3 = re_any.replace_all(&step2, " ");
    let decoded = decode_common_html_entities(&step3);
    let escaped = escape_selfpub_text_segment(&decoded);
    escaped.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_complex_inline_keep_bi(raw: &str) -> String {
    static RE_COMPLEX: OnceLock<Regex> = OnceLock::new();
    let re_complex = RE_COMPLEX.get_or_init(|| {
        Regex::new(r#"(?is)</?(?:span|a|s|sub|sup)(?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?>"#)
            .expect("valid complex inline regex")
    });
    let stripped = re_complex.replace_all(raw, "");
    balance_selfpub_inline_tags(&stripped)
}

fn plain_xml_text_fallback(raw: &str, preserve_br: bool) -> String {
    if !preserve_br {
        return sanitize_header_text(raw);
    }
    static RE_BR_SPLIT: OnceLock<Regex> = OnceLock::new();
    let re_br = RE_BR_SPLIT.get_or_init(|| Regex::new(r"(?i)<br\s*/?>").expect("valid br split"));
    re_br
        .split(raw)
        .map(sanitize_header_text)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join("<br>")
}

fn sanitize_selfpub_inline(
    html: &str,
    footnotes: &BTreeMap<String, String>,
    include_footnotes: bool,
    normalize_hyphens: bool,
) -> String {
    let mut s = html.to_string();

    // Strip HTML comments before tag/text sanitization
    static RE_COMMENT: OnceLock<Regex> = OnceLock::new();
    let re_comment = RE_COMMENT.get_or_init(|| Regex::new(r"(?s)<!--.*?-->").expect("valid comment regex"));
    s = re_comment.replace_all(&s, "").into_owned();

    // Convert FB2 / DOCX footnote links into SelfPub cdx-tooltip spans
    static RE_FN: OnceLock<Regex> = OnceLock::new();
    let re_fn = RE_FN.get_or_init(|| Regex::new(
        r#"(?is)<a[^>]*data-footnote-id=["']([^"']+)["'][^>]*>(.*?)</a>"#,
    ).expect("valid fn regex"));
    s = re_fn
        .replace_all(&s, |c: &regex::Captures| {
            let fid = c[1].trim();
            let inner = formats::strip_html_tags(&c[2]).trim().to_string();
            let inner_esc = formats::html_escape(&inner);
            if include_footnotes {
                if let Some(note) = footnotes.get(fid) {
                    let clean_note = escape_tooltip_attr(note, normalize_hyphens);
                    let label = if inner_esc.is_empty() { "*" } else { &inner_esc };
                    return format!(r#"<span class="cdx-tooltip" data-tooltip="{clean_note}">{label}</span>"#);
                }
            }
            if inner_esc.is_empty() {
                String::new()
            } else {
                inner_esc
            }
        })
        .into_owned();

    // Normalize <strong> -> <b>, <em> -> <i>, <del> -> <s>
    static RE_STRONG_O: OnceLock<Regex> = OnceLock::new();
    static RE_STRONG_C: OnceLock<Regex> = OnceLock::new();
    static RE_EM_O: OnceLock<Regex> = OnceLock::new();
    static RE_EM_C: OnceLock<Regex> = OnceLock::new();
    static RE_DEL_O: OnceLock<Regex> = OnceLock::new();
    static RE_DEL_C: OnceLock<Regex> = OnceLock::new();
    let re_strong_o = RE_STRONG_O.get_or_init(|| Regex::new(r"(?i)<strong\b[^>]*>").expect("r"));
    let re_strong_c = RE_STRONG_C.get_or_init(|| Regex::new(r"(?i)</strong>").expect("r"));
    let re_em_o = RE_EM_O.get_or_init(|| Regex::new(r"(?i)<em\b[^>]*>").expect("r"));
    let re_em_c = RE_EM_C.get_or_init(|| Regex::new(r"(?i)</em>").expect("r"));
    let re_del_o = RE_DEL_O.get_or_init(|| Regex::new(r"(?i)<del\b[^>]*>").expect("r"));
    let re_del_c = RE_DEL_C.get_or_init(|| Regex::new(r"(?i)</del>").expect("r"));
    s = re_strong_o.replace_all(&s, "<b>").into_owned();
    s = re_strong_c.replace_all(&s, "</b>").into_owned();
    s = re_em_o.replace_all(&s, "<i>").into_owned();
    s = re_em_c.replace_all(&s, "</i>").into_owned();
    s = re_del_o.replace_all(&s, "<s>").into_owned();
    s = re_del_c.replace_all(&s, "</s>").into_owned();

    // Strip disallowed HTML tags while keeping b, i, s, sub, sup, br, a, span.cdx-tooltip
    static RE_TAG: OnceLock<Regex> = OnceLock::new();
    let re_tag = RE_TAG.get_or_init(|| {
        Regex::new(r#"(?is)<(/?)([a-z0-9]+)((?:[\s/]+(?:[^>"']|"[^"]*"|'[^']*')*)?)>"#).expect("r")
    });
    s = re_tag
        .replace_all(&s, |c: &regex::Captures| {
            let closing = &c[1];
            let tag = c[2].to_ascii_lowercase();
            let attrs = c.get(3).map(|m| m.as_str()).unwrap_or("");
            match tag.as_str() {
                "b" | "i" | "s" | "sub" | "sup" => format!("<{closing}{tag}>"),
                "br" => "<br>".to_string(),
                "a" => {
                    if !closing.is_empty() {
                        "</a>".to_string()
                    } else {
                        static RE_H: OnceLock<Regex> = OnceLock::new();
                        let re_h = RE_H.get_or_init(|| Regex::new(r#"(?i)href\s*=\s*["'](https?://[^"']+)["']"#).expect("r"));
                        if let Some(hc) = re_h.captures(attrs) {
                            let decoded = strip_xml_control_chars(&formats::html_unescape(&hc[1]));
                            let safe_url = formats::html_escape(decoded.trim());
                            format!(r#"<a href="{safe_url}">"#)
                        } else {
                            String::new()
                        }
                    }
                }
                "span" => {
                    if !closing.is_empty() {
                        if attrs.trim().is_empty() { "</span>".to_string() } else { String::new() }
                    } else {
                        static RE_CLS: OnceLock<Regex> = OnceLock::new();
                        let re_cls = RE_CLS.get_or_init(|| {
                            Regex::new(r#"(?is)\bclass\s*=\s*(?:"[^"]*\bcdx-tooltip\b[^"]*"|'[^']*\bcdx-tooltip\b[^']*')"#)
                                .expect("valid class regex")
                        });
                        if re_cls.is_match(attrs) {
                            static RE_TOOLTIP: OnceLock<Regex> = OnceLock::new();
                            let re_tt = RE_TOOLTIP.get_or_init(|| {
                                Regex::new(r#"(?is)\bdata-tooltip\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
                                    .expect("valid tooltip regex")
                            });
                            if let Some(tc) = re_tt.captures(attrs) {
                                let raw_val = tc.get(1).or_else(|| tc.get(2)).map(|m| m.as_str()).unwrap_or("");
                                let decoded = formats::html_unescape(raw_val);
                                let safe = escape_tooltip_attr(&decoded, normalize_hyphens);
                                format!(r#"<span class="cdx-tooltip" data-tooltip="{safe}">"#)
                            } else {
                                String::new()
                            }
                        } else {
                            String::new()
                        }
                    }
                }
                _ => String::new(),
            }
        })
        .into_owned();

    let s = decode_common_html_entities(&s);
    let s = normalize_text(&s, normalize_hyphens);
    let s = balance_selfpub_inline_tags(&s);

    // Collapse newlines/multiple spaces while preserving <br>
    static RE_WS: OnceLock<Regex> = OnceLock::new();
    let re_ws = RE_WS.get_or_init(|| Regex::new(r"[\r\n\t ]+").expect("r"));
    re_ws.replace_all(s.trim(), " ").into_owned()
}

fn norm_match_text(s: &str) -> String {
    formats::strip_html_tags(s)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn is_explicit_annotation_title(title: &str) -> bool {
    let tl = title.trim().trim_end_matches(':').trim().to_lowercase();
    matches!(
        tl.as_str(),
        "аннотация" | "annotation" | "титульный лист" | "титульная страница" | "титул"
            | "title page" | "titlepage" | "о книге" | "синопсис" | "synopsis" | "abstract"
    ) || tl.starts_with("аннотация ")
        || tl.starts_with("annotation ")
}

fn is_story_chapter_title(title: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?i)^(глава|пролог|эпилог|часть|книга|том|chapter|prologue|epilogue|part|[IVXLCDM]+\.\s|\d+\.\s)").expect("r"));
    re.is_match(title.trim())
}

pub fn is_cover_chapter(href: &str, title: &str, html: &str, word_count: usize) -> bool {
    let hl = href.to_ascii_lowercase();
    let tl = title.trim().to_lowercase();
    let hlow = html.to_ascii_lowercase();
    if hl.contains("cover.") || hl.ends_with("/cover") || hl == "cover"
        || (hl.contains("cover") && word_count <= 12 && !is_story_chapter_title(title))
        || tl == "обложка" || tl == "cover"
        || hlow.contains(r#"epub:type="cover""#)
        || hlow.contains(r#"epub:type='cover'"#)
        || hlow.contains(r#"id="cover""#)
        || hlow.contains(r#"class="cover""#)
        || hlow.contains(r#"class="cover-container""#)
    {
        return true;
    }
    let has_img = hlow.contains("<img");
    if has_img && word_count <= 8 && !hlow.contains("<h2") && !hlow.contains("<h1") {
        return true;
    }
    false
}

fn is_cover_chapter_for_book(ch: &crate::models::BookChapter) -> bool {
    if is_cover_chapter(&ch.href, &ch.title, &ch.html, ch.word_count) {
        return true;
    }
    let idl = ch.id.to_ascii_lowercase();
    (idl == "cover" || idl == "coverpage" || idl == "cover-page") && ch.word_count <= 12
}

pub fn has_cover_in_chapters(content: &BookContent) -> bool {
    static RE_IMG: OnceLock<Regex> = OnceLock::new();
    let re_img = RE_IMG.get_or_init(|| Regex::new(r#"(?is)<img[^>]+src=["']([^"']+)["'][^>]*>"#).expect("r"));
    content
        .chapters
        .iter()
        .take(3)
        .any(|ch| is_cover_chapter_for_book(ch) && re_img.is_match(&ch.html))
}

fn extract_cover_from_chapters(book_path: &Path, book_format: &str, content: &BookContent) -> Option<Vec<u8>> {
    static RE_IMG: OnceLock<Regex> = OnceLock::new();
    let re_img = RE_IMG.get_or_init(|| Regex::new(r#"(?is)<img[^>]+src=["']([^"']+)["'][^>]*>"#).expect("r"));
    for ch in content.chapters.iter().take(3) {
        if is_cover_chapter_for_book(ch) {
            if let Some(cap) = re_img.captures(&ch.html) {
                let src = cap[1].trim();
                if let Ok(Some((bytes, _))) = resolve_image_bytes(book_path, book_format, src) {
                    if bytes.len() > 256 {
                        return Some(bytes);
                    }
                }
            }
        }
    }
    None
}

const MAX_ANNOTATION_WORDS: usize = 350;

fn chapter_effective_word_count(ch: &crate::models::BookChapter) -> usize {
    let html_wc = formats::count_words(&formats::strip_html_tags(&ch.html));
    ch.word_count.max(html_wc)
}

fn chapter_has_body_paragraph(html: &str) -> bool {
    static RE_BODY_P: OnceLock<Regex> = OnceLock::new();
    let re = RE_BODY_P.get_or_init(|| {
        Regex::new(r#"(?is)<(p|li|blockquote)\b([^>]*)>(.*?)</(?:p|li|blockquote)>"#).expect("r")
    });
    for cap in re.captures_iter(html) {
        let attrs = cap.get(2).map(|m| m.as_str()).unwrap_or("").to_ascii_lowercase();
        if attrs.contains("caption") || attrs.contains("figcaption") {
            continue;
        }
        if let Some(inner) = cap.get(3) {
            if !formats::strip_html_tags(inner.as_str()).trim().is_empty() {
                return true;
            }
        }
    }
    false
}

fn is_annotation_chapter_for_book(
    ch: &crate::models::BookChapter,
    book_title: &str,
    book_desc: Option<&str>,
    total_chapters: usize,
    is_cover: bool,
    has_remaining_body: bool,
    seen_annotation: bool,
) -> bool {
    if is_cover || seen_annotation || total_chapters <= 1 || !has_remaining_body {
        return false;
    }
    let effective_wc = chapter_effective_word_count(ch);
    if effective_wc > MAX_ANNOTATION_WORDS {
        return false;
    }
    if is_annotation_chapter(&ch.href, &ch.title, &ch.html, book_desc) {
        return true;
    }
    if ch.index <= 2 && !is_story_chapter_title(&ch.title) {
        static RE_STORY_H: OnceLock<Regex> = OnceLock::new();
        let re_story_h = RE_STORY_H.get_or_init(|| {
            Regex::new(r"(?is)<h[1-6][^>]*>\s*(?:глава|пролог|эпилог|часть|chapter|prologue|epilogue|part)\b")
                .expect("r")
        });
        if !re_story_h.is_match(&ch.html) {
            let bt = norm_match_text(book_title);
            let ct = norm_match_text(&ch.title);
            if !bt.is_empty() && ct == bt {
                return true;
            }
            let idl = ch.id.to_ascii_lowercase();
            if matches!(idl.as_str(), "title" | "titlepage" | "annotation" | "synopsis") {
                return true;
            }
        }
    }
    false
}

pub fn is_annotation_chapter(href: &str, title: &str, html: &str, book_desc: Option<&str>) -> bool {
    let hl = href.to_ascii_lowercase();
    let hlow = html.to_ascii_lowercase();
    let plain_words = formats::count_words(&formats::strip_html_tags(html));
    if hl.contains("titlepage")
        || hl.contains("/title.")
        || hl == "title.xhtml"
        || hl == "title.htm"
        || hl.contains("annot")
        || hl.contains("abstract")
        || hl.contains("synopsis")
        || hl.contains("about.xhtml")
    {
        return true;
    }
    if is_explicit_annotation_title(title) {
        return true;
    }
    if plain_words > MAX_ANNOTATION_WORDS {
        return false;
    }
    static RE_ANN_ATTR: OnceLock<Regex> = OnceLock::new();
    static RE_STORY_H: OnceLock<Regex> = OnceLock::new();
    static RE_ANN_H: OnceLock<Regex> = OnceLock::new();
    let re_ann_attr = RE_ANN_ATTR.get_or_init(|| Regex::new(r#"(?i)(?:epub:type\s*=\s*["']titlepage["']|(?:class|id)\s*=\s*["'][^"']*(?:title-page|titlepage|book-annotation|titlepage-annotation|annotation)[^"']*["'])"#).expect("r"));
    if re_ann_attr.is_match(html) {
        return true;
    }
    let re_story_h = RE_STORY_H.get_or_init(|| Regex::new(r"(?is)<h[1-6][^>]*>\s*(?:глава|пролог|эпилог|часть|chapter|prologue|epilogue|part)\b").expect("r"));
    let re_ann_h = RE_ANN_H.get_or_init(|| Regex::new(r"(?is)<h[1-6][^>]*>\s*(?:аннотация|annotation|о книге|синопсис)\s*:?\s*</h[1-6]>").expect("r"));
    if re_ann_h.is_match(html) && !is_story_chapter_title(title) && !re_story_h.is_match(html) {
        return true;
    }
    if let Some(desc) = book_desc {
        let d_norm = norm_match_text(desc);
        if d_norm.chars().count() >= 40 {
            let prefix: String = d_norm.chars().take(60).collect();
            let p_norm = norm_match_text(html);
            if p_norm.contains(&prefix) && !hlow.contains("глава 1") && !hlow.contains("chapter 1") {
                return true;
            }
        }
    }
    false
}

pub fn is_frontmatter_chapter(href: &str, title: &str, html: &str, word_count: usize) -> bool {
    if is_cover_chapter(href, title, html, word_count) {
        return true;
    }
    if is_annotation_chapter(href, title, html, None) {
        return true;
    }
    let hl = href.to_ascii_lowercase();
    let tl = title.trim().to_lowercase();
    let hlow = html.to_ascii_lowercase();
    if hl.contains("copyright")
        || hl.contains("colophon")
        || hl.ends_with("nav.xhtml")
        || hl.ends_with("toc.xhtml")
        || matches!(tl.as_str(), "содержание" | "оглавление" | "выходные данные" | "copyright" | "contents")
        || hlow.contains(r#"epub:type="frontmatter""#)
        || hlow.contains(r#"epub:type="copyright-page""#)
    {
        return true;
    }
    false
}

fn find_matching_close_tag(html: &str, open_end: usize, tag: &str) -> Option<usize> {
    static RE_DIV: OnceLock<Regex> = OnceLock::new();
    static RE_SEC: OnceLock<Regex> = OnceLock::new();
    let re = match tag {
        "div" => RE_DIV.get_or_init(|| Regex::new(r"(?is)<(/?)div\b[^>]*>").expect("r")),
        "section" => RE_SEC.get_or_init(|| Regex::new(r"(?is)<(/?)section\b[^>]*>").expect("r")),
        _ => return None,
    };
    let mut depth = 1usize;
    for m in re.find_iter(&html[open_end..]) {
        let s = m.as_str();
        if s.starts_with("</") {
            depth -= 1;
            if depth == 0 {
                return Some(open_end + m.end());
            }
        } else if !s.ends_with("/>") {
            depth += 1;
        }
    }
    None
}

fn has_meaningful_content(html: &str) -> bool {
    let plain = formats::strip_html_tags(html);
    plain.split_whitespace().count() >= 2 || html.to_ascii_lowercase().contains("<img")
}

fn trim_inline_frontmatter_and_annotation(html: &str, book_desc: Option<&str>) -> String {
    let mut work = html.to_string();

    // 1. Strip opening <section>/<div class="...title-page/annotation..."> container if in first 40%
    static RE_CONT: OnceLock<Regex> = OnceLock::new();
    let re_cont = RE_CONT.get_or_init(|| Regex::new(
        r#"(?is)<(section|div)\b[^>]*(?:epub:type\s*=\s*["']titlepage["']|(?:class|id)\s*=\s*["'][^"']*(?:title-page|titlepage|book-annotation|titlepage-annotation|annotation)[^"']*["'])[^>]*>"#,
    ).expect("r"));
    let max_open = ((work.len() as f64) * 0.40) as usize;
    if let Some(m) = re_cont.captures(&work) {
        if let (Some(whole), Some(tag_m)) = (m.get(0), m.get(1)) {
            let tag = tag_m.as_str();
            if whole.start() <= max_open {
                if let Some(end_pos) = find_matching_close_tag(&work, whole.end(), tag) {
                    let rest = work[end_pos..].to_string();
                    if has_meaningful_content(&rest) {
                        work = rest;
                    }
                }
            }
        }
    }

    // 2. Strip inline heading/paragraph annotation block in opening region
    static RE_TOK: OnceLock<Regex> = OnceLock::new();
    let re_tok = RE_TOK.get_or_init(|| Regex::new(
        r#"(?is)<figure\b[^>]*>.*?</figure>|<hr\b[^>]*/?>|<(h[1-6]|p)\b[^>]*>(.*?)</(?:h[1-6]|p)>"#,
    ).expect("r"));
    let toks: Vec<(usize, usize, String, String)> = re_tok
        .captures_iter(&work)
        .take(25)
        .filter_map(|c| {
            let m = c.get(0)?;
            let raw = m.as_str().to_string();
            let tag = if raw.to_ascii_lowercase().starts_with("<figure") {
                "figure".to_string()
            } else if raw.to_ascii_lowercase().starts_with("<hr") {
                "hr".to_string()
            } else {
                c.get(1).map(|x| x.as_str().to_ascii_lowercase()).unwrap_or_default()
            };
            let inner = c.get(2).map(|x| x.as_str().to_string()).unwrap_or_default();
            Some((m.start(), m.end(), tag, inner))
        })
        .collect();

    let desc_norm = book_desc.map(norm_match_text).filter(|d| d.chars().count() >= 40);
    let desc_prefix: Option<String> = desc_norm.as_ref().map(|d| d.chars().take(55).collect());

    let mut cut_at: Option<usize> = None;

    // 2a. Explicit "Аннотация" / "Annotation" / "О книге" / "Синопсис" marker
    for (idx, (_, end, tag, inner)) in toks.iter().enumerate() {
        if tag == "figure" || tag == "hr" {
            continue;
        }
        let plain = norm_match_text(inner).trim_end_matches(':').trim().to_string();
        if matches!(plain.as_str(), "аннотация" | "annotation" | "о книге" | "синопсис" | "synopsis") {
            let mut end_cut = *end;
            let mut consumed_desc = 0usize;
            for (next_idx, (_, nend, ntag, ninner)) in toks.iter().enumerate().skip(idx + 1) {
                if ntag.starts_with('h') || ntag == "hr" {
                    if ntag == "hr" {
                        end_cut = *nend;
                    }
                    break;
                }
                let nplain = norm_match_text(ninner);
                if nplain.is_empty() {
                    end_cut = *nend;
                    continue;
                }
                if is_story_chapter_title(&nplain) {
                    break;
                }
                if let Some(ref dn) = desc_norm {
                    if dn.contains(&nplain) || consumed_desc < dn.chars().count() {
                        end_cut = *nend;
                        consumed_desc += nplain.chars().count() + 1;
                        continue;
                    }
                    break;
                } else if next_idx - idx <= 6 {
                    end_cut = *nend;
                } else {
                    break;
                }
            }
            if has_meaningful_content(&work[end_cut..]) {
                cut_at = Some(end_cut);
            }
            break;
        }
    }

    // 2b. Fallback: match book description prefix in opening 15 blocks
    if cut_at.is_none() {
        if let (Some(ref dn), Some(ref pref)) = (&desc_norm, &desc_prefix) {
            for (idx, (_, end, tag, inner)) in toks.iter().take(15).enumerate() {
                if tag == "figure" || tag == "hr" {
                    continue;
                }
                let pnorm = norm_match_text(inner);
                let p_short: String = pnorm.chars().take(55).collect();
                if pnorm.chars().count() >= 25 && (pnorm.contains(pref) || dn.starts_with(&p_short)) {
                    let mut end_cut = *end;
                    let mut consumed = pnorm.chars().count();
                    for (_, nend, ntag, ninner) in toks.iter().skip(idx + 1) {
                        if ntag.starts_with('h') || ntag == "hr" {
                            break;
                        }
                        let nplain = norm_match_text(ninner);
                        if nplain.is_empty() {
                            end_cut = *nend;
                            continue;
                        }
                        let nshort: String = nplain.chars().take(40).collect();
                        if consumed < dn.chars().count() && dn.contains(&nshort) {
                            end_cut = *nend;
                            consumed += nplain.chars().count() + 1;
                        } else {
                            break;
                        }
                    }
                    if has_meaningful_content(&work[end_cut..]) {
                        cut_at = Some(end_cut);
                    }
                    break;
                }
            }
        }
    }

    if let Some(pos) = cut_at {
        work = work[pos..].to_string();
    }

    // 3. Strip leading cover <figure>/<p>/<div> containing <img src="...cover..."> before first story text
    static RE_LEAD_COVER: OnceLock<Regex> = OnceLock::new();
    let re_lead_cover = RE_LEAD_COVER.get_or_init(|| Regex::new(r#"(?is)^\s*<(figure|p|div)\b[^>]*>\s*(?:<[^>]+>\s*)*<img[^>]+src=["'][^"']*cover[^"']*["'][^>]*>\s*(?:</[^>]+>\s*)*</(?:figure|p|div)>"#).expect("r"));
    while let Some(m) = re_lead_cover.find(&work) {
        let rest = work[m.end()..].to_string();
        if has_meaningful_content(&rest) {
            work = rest;
        } else {
            break;
        }
    }

    work
}

pub fn build_master_card_patch_payload(
    auto_meta: &SelfPubAutoMeta,
    opts: &SelfPubPushOptions,
) -> serde_json::Map<String, Value> {
    let mut obj = serde_json::Map::new();
    if opts.sync_annotation {
        obj.insert(
            "annotation".to_string(),
            json!(format_selfpub_annotation_html(&auto_meta.annotation)),
        );
    }
    if opts.sync_genres_tags {
        if !auto_meta.genres.is_empty() {
            let gids: Vec<u64> = auto_meta.genres.iter().map(|g| g.id).collect();
            obj.insert("genres".to_string(), json!(gids));
        }
        if !auto_meta.tags.is_empty() {
            let tids: Vec<u64> = auto_meta.tags.iter().map(|t| t.id).collect();
            obj.insert("tags".to_string(), json!(tids));
        }
    }
    if opts.sync_ratings_flags {
        obj.insert("obscene_language".to_string(), json!(auto_meta.obscene_language));
        obj.insert("lgbt_mark".to_string(), json!(auto_meta.lgbt_mark));
        obj.insert("age".to_string(), json!(auto_meta.age));
    }
    obj.insert("audiobook_type".to_string(), json!(AUDIOBOOK_NONE));
    obj.insert("create_audiobook".to_string(), json!(false));
    obj.insert("audiobook_license".to_string(), Value::Null);
    obj.insert("audiobook_gender_voice".to_string(), json!("any"));
    obj.insert("audiobook_glossary".to_string(), json!(""));
    obj
}

pub fn default_author_for_account_email_with_hash(
    email: Option<&str>,
    target_sha256: &str,
) -> Option<(&'static str, &'static str)> {
    let raw = email?;
    let norm = raw.trim().to_ascii_lowercase();
    if norm.is_empty() {
        return None;
    }
    let target = target_sha256.trim();
    if target.len() != 64 {
        return None;
    }
    let digest = Sha256::digest(norm.as_bytes());
    let mut hex = String::with_capacity(64);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    if hex.eq_ignore_ascii_case(target) {
        Some(("Станислав", "Рубинов"))
    } else {
        None
    }
}

pub fn default_author_for_account_email(email: Option<&str>) -> Option<(&'static str, &'static str)> {
    default_author_for_account_email_with_hash(email, ACCOUNT_DEFAULT_AUTHOR_EMAIL_SHA256)
}

pub fn account_default_author(email: &str) -> Option<(&'static str, &'static str)> {
    default_author_for_account_email(Some(email))
}

fn json_u64(v: &Value) -> Option<u64> {
    v.as_u64()
        .or_else(|| v.as_i64().and_then(|n| u64::try_from(n).ok()))
        .or_else(|| v.as_str().and_then(|s| s.trim().parse::<u64>().ok()))
        .filter(|&id| id > 0)
}

fn is_role_author_object(item: &Value, allow_name_field: bool) -> bool {
    let slug_match = ["slug", "type_slug", "role_slug", "code"]
        .iter()
        .filter_map(|k| item.get(*k).and_then(|v| v.as_str()))
        .any(|s| s.trim().eq_ignore_ascii_case("author"));
    if slug_match {
        return true;
    }
    let mut name_keys: Vec<&str> = vec!["type_name", "role_name"];
    if allow_name_field {
        name_keys.push("name");
        name_keys.push("title");
    }
    let name_match = name_keys
        .iter()
        .filter_map(|k| item.get(*k).and_then(|v| v.as_str()))
        .any(|s| {
            let low = s.trim().to_lowercase();
            low == "автор" || low == "author"
        });
    if name_match {
        return true;
    }
    if let Some(role_obj) = item
        .get("type")
        .or_else(|| item.get("role"))
        .filter(|v| v.is_object())
    {
        return is_role_author_object(role_obj, true);
    }
    false
}

fn extract_role_id_from_role_entry(item: &Value) -> Option<u64> {
    item.get("type_id")
        .and_then(json_u64)
        .or_else(|| item.get("id").and_then(json_u64))
        .or_else(|| item.get("role_id").and_then(json_u64))
        .or_else(|| {
            item.get("type")
                .or_else(|| item.get("role"))
                .and_then(|obj| obj.get("id").and_then(json_u64))
        })
}

fn extract_employee_type_id(item: &Value) -> Option<u64> {
    item.get("type_id")
        .and_then(json_u64)
        .or_else(|| item.get("role_id").and_then(json_u64))
        .or_else(|| {
            item.get("type")
                .or_else(|| item.get("role"))
                .and_then(|obj| obj.get("id").and_then(json_u64))
        })
}

fn parse_author_type_id_from_employees(employees: Option<&[Value]>) -> Option<u64> {
    let arr = employees?;
    for item in arr {
        if is_role_author_object(item, false) {
            if let Some(tid) = extract_employee_type_id(item) {
                return Some(tid);
            }
        }
    }
    None
}

pub fn parse_author_role_type_id(json: &Value) -> Option<u64> {
    let root = json.get("result").unwrap_or(json);

    // 1. Direct object key: { result: { author: { id } } } or { author: { id } }
    for container in [root, json] {
        if let Some(author_val) = container.get("author") {
            if let Some(id) = json_u64(author_val)
                .or_else(|| author_val.get("id").and_then(json_u64))
                .or_else(|| author_val.get("type_id").and_then(json_u64))
            {
                return Some(id);
            }
        }
    }

    // 2. Array shapes: { result: [...] }, { result: { results: [...] } }, { results: [...] }, [...]
    let arr_opt = root
        .as_array()
        .or_else(|| root.get("results").and_then(|v| v.as_array()))
        .or_else(|| json.get("results").and_then(|v| v.as_array()))
        .or_else(|| json.as_array());
    if let Some(arr) = arr_opt {
        for item in arr {
            if is_role_author_object(item, true) {
                if let Some(id) = extract_role_id_from_role_entry(item) {
                    return Some(id);
                }
            }
        }
    }

    // 3. Map values fallback: { result: { "key": { id, slug: "author" } } }
    if let Some(map) = root.as_object() {
        for (k, v) in map {
            if k.trim().eq_ignore_ascii_case("author") || is_role_author_object(v, true) {
                if let Some(id) = json_u64(v).or_else(|| extract_role_id_from_role_entry(v)) {
                    return Some(id);
                }
            }
        }
    }

    None
}

fn normalize_person_token(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn extract_employee_id(item: &Value) -> Option<u64> {
    item.get("employee_id")
        .and_then(json_u64)
        .or_else(|| {
            item.get("employee")
                .and_then(|e| e.get("id").and_then(json_u64))
        })
        .or_else(|| item.get("id").and_then(json_u64))
}

fn extract_employee_first_last(item: &Value) -> (String, String) {
    let emp_obj = item
        .get("employee")
        .filter(|v| v.is_object())
        .unwrap_or(item);
    let first = emp_obj
        .get("first_name")
        .or_else(|| item.get("first_name"))
        .and_then(|v| v.as_str())
        .map(normalize_person_token)
        .unwrap_or_default();
    let last = emp_obj
        .get("last_name")
        .or_else(|| item.get("last_name"))
        .and_then(|v| v.as_str())
        .map(normalize_person_token)
        .unwrap_or_default();
    (first, last)
}

fn employee_name_matches(item: &Value, first_name: &str, last_name: &str) -> bool {
    let exp_first = normalize_person_token(first_name);
    let exp_last = normalize_person_token(last_name);
    if exp_first.is_empty() || exp_last.is_empty() {
        return false;
    }
    let (first, last) = extract_employee_first_last(item);
    if !first.is_empty() || !last.is_empty() {
        return first == exp_first && last == exp_last;
    }
    let emp_obj = item
        .get("employee")
        .filter(|v| v.is_object())
        .unwrap_or(item);
    let full = emp_obj
        .get("full_name")
        .or_else(|| emp_obj.get("name"))
        .or_else(|| item.get("full_name"))
        .or_else(|| item.get("name"))
        .and_then(|v| v.as_str())
        .map(normalize_person_token)
        .unwrap_or_default();
    full == format!("{exp_first} {exp_last}") || full == format!("{exp_last} {exp_first}")
}

fn format_employee_display_name(item: &Value) -> Option<String> {
    let emp_obj = item
        .get("employee")
        .filter(|v| v.is_object())
        .unwrap_or(item);
    let first = emp_obj
        .get("first_name")
        .or_else(|| item.get("first_name"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let last = emp_obj
        .get("last_name")
        .or_else(|| item.get("last_name"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let joined = [first, last]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if !joined.is_empty() {
        return Some(joined);
    }
    emp_obj
        .get("full_name")
        .or_else(|| emp_obj.get("name"))
        .or_else(|| item.get("full_name"))
        .or_else(|| item.get("name"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

pub fn find_matching_employee_id(json: &Value, first_name: &str, last_name: &str) -> Option<u64> {
    let root = json.get("result").unwrap_or(json);
    let arr = root
        .as_array()
        .or_else(|| root.get("results").and_then(|v| v.as_array()))
        .or_else(|| json.get("results").and_then(|v| v.as_array()))
        .or_else(|| json.as_array())?;
    for item in arr {
        if employee_name_matches(item, first_name, last_name) {
            if let Some(id) = extract_employee_id(item) {
                return Some(id);
            }
        }
    }
    None
}

pub fn merge_author_into_employees(
    existing: Option<&[Value]>,
    author_employee_id: u64,
    author_type_id: u64,
) -> Vec<Value> {
    let mut seen: BTreeSet<(u64, u64)> = BTreeSet::new();
    let mut out: Vec<Value> = Vec::new();
    if author_employee_id > 0 && author_type_id > 0 {
        seen.insert((author_employee_id, author_type_id));
        out.push(json!({
            "employee_id": author_employee_id,
            "type_id": author_type_id,
        }));
    }
    if let Some(arr) = existing {
        for item in arr {
            let Some(emp_id) = extract_employee_id(item) else {
                continue;
            };
            let Some(tid) = extract_employee_type_id(item) else {
                continue;
            };
            if tid == author_type_id || is_role_author_object(item, false) {
                continue;
            }
            if seen.insert((emp_id, tid)) {
                out.push(json!({
                    "employee_id": emp_id,
                    "type_id": tid,
                }));
            }
        }
    }
    out
}

pub fn verify_author_in_employees(
    employees: Option<&[Value]>,
    first_name: &str,
    last_name: &str,
) -> (bool, String) {
    let Some(arr) = employees else {
        return (false, "-".to_string());
    };
    if arr.is_empty() {
        return (false, "-".to_string());
    }
    let mut found_names: Vec<String> = Vec::new();
    for item in arr {
        let role_slug = [
            item.get("slug"),
            item.get("type_slug"),
            item.get("role_slug"),
            item.pointer("/type/slug"),
            item.pointer("/role/slug"),
        ]
        .into_iter()
        .flatten()
        .filter_map(|v| v.as_str())
        .map(str::trim)
        .find(|s| !s.is_empty());
        let is_author_role_or_unspecified = match role_slug {
            Some(s) => s.eq_ignore_ascii_case("author"),
            None => true,
        };
        if is_author_role_or_unspecified && employee_name_matches(item, first_name, last_name) {
            return (true, format!("{} {}", first_name.trim(), last_name.trim()));
        }
        if let Some(name) = format_employee_display_name(item) {
            if !found_names.iter().any(|n| n == &name) {
                found_names.push(name);
            }
        }
    }
    let actual = if found_names.is_empty() {
        "-".to_string()
    } else {
        found_names.join(", ")
    };
    (false, actual)
}

pub fn format_selfpub_annotation_html(raw: &str) -> String {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let escape = |s: &str| {
        s.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let paras: Vec<String> = normalized
        .split('\n')
        .map(|line| line.trim())
        .filter(|line| !line.is_empty())
        .map(|line| format!("<p>{}</p>", escape(line)))
        .collect();
    if paras.is_empty() {
        format!("<p>{}</p>", escape(normalized.trim()))
    } else {
        paras.join("")
    }
}

pub fn validate_editorjs_plan_non_empty(plan: &EditorJsPlan) -> Result<(), String> {
    let has_body_content = plan.blocks.iter().any(|b| {
        matches!(
            b,
            PlannedBlock::Paragraph { .. }
                | PlannedBlock::Epigraph { .. }
                | PlannedBlock::Poem { .. }
                | PlannedBlock::Quote { .. }
                | PlannedBlock::Image { .. }
        )
    });
    if plan.blocks.is_empty()
        || (!has_body_content && plan.total_paragraphs == 0 && plan.total_images == 0)
    {
        return Err("ERR:err_sp_empty_content".to_string());
    }
    Ok(())
}

pub fn build_editor_verify_items(
    chapters_count: usize,
    paragraphs_count: usize,
    verified_chapters: usize,
    verified_paragraphs: usize,
    expected_images: usize,
    verified_images: usize,
    verified_all_chapters: bool,
) -> Vec<SelfPubVerifyItem> {
    let has_expected_content = paragraphs_count > 0 || expected_images > 0;
    let has_verified_content = verified_paragraphs > 0 || verified_images > 0;
    let chapters_ok = if chapters_count > 0 {
        verified_chapters >= chapters_count
    } else {
        has_verified_content
    };
    let paragraphs_ok = if paragraphs_count > 0 {
        verified_paragraphs >= paragraphs_count
    } else {
        has_verified_content
    };
    let content_ok = verified_all_chapters
        && has_expected_content
        && has_verified_content
        && chapters_ok
        && paragraphs_ok;

    let mut items = vec![SelfPubVerifyItem {
        field: "editor_content".to_string(),
        label: Some("Текст и главы".to_string()),
        ok: content_ok,
        expected: format!("{chapters_count} гл., {paragraphs_count} абз."),
        actual: format!("{verified_chapters} гл., {verified_paragraphs} абз."),
    }];
    if expected_images > 0 {
        items.push(SelfPubVerifyItem {
            field: "editor_images".to_string(),
            label: Some("Иллюстрации".to_string()),
            ok: verified_all_chapters && verified_images >= expected_images,
            expected: format!("{expected_images}"),
            actual: format!("{verified_images}"),
        });
    }
    items
}

struct ParsedChapterPlan {
    ch_index: usize,
    orig_title: String,
    is_cover: bool,
    is_ann: bool,
    skipped_default: bool,
    selected: bool,
    effective_wc: usize,
    ch_blocks: Vec<PlannedBlock>,
    ch_paras: usize,
    ch_imgs: usize,
    ch_chars: usize,
}

fn ensure_chapter_leading_header(
    blocks: &mut Vec<PlannedBlock>,
    chars: &mut usize,
    title: &str,
    normalize_hyphens: bool,
) {
    let has_leading_header = blocks
        .iter()
        .take(2)
        .take_while(|b| !matches!(b, PlannedBlock::Paragraph { .. }))
        .any(|b| matches!(b, PlannedBlock::Header { .. }));
    if !has_leading_header && !title.trim().is_empty() && !blocks.is_empty() {
        let ht = normalize_text(title.trim(), normalize_hyphens);
        *chars += ht.chars().count();
        blocks.insert(
            0,
            PlannedBlock::Header {
                id: gen_block_id(),
                level: 2,
                text: ht,
            },
        );
    }
}

pub fn build_editorjs_plan(content: &BookContent, opts: &SelfPubPushOptions) -> EditorJsPlan {
    let mut blocks: Vec<PlannedBlock> = Vec::new();
    let mut preview_chapters: Vec<SelfPubPreviewChapter> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    if content.mode != "reflow" {
        warnings.push(format!(
            "Format '{}' is fixed-layout ({}). Only reflowable books (EPUB, FB2, MOBI, DOCX, ODT, RTF, TXT, MD, HTML) can be pushed cleanly into SelfPub editor-concept.",
            content.format.to_uppercase(),
            content.mode
        ));
        return EditorJsPlan {
            blocks,
            chapters: preview_chapters,
            total_chapters: 0,
            total_paragraphs: 0,
            total_images: 0,
            total_chars: 0,
            warnings,
        };
    }

    static RE_BLOCK: OnceLock<Regex> = OnceLock::new();
    static RE_IMG: OnceLock<Regex> = OnceLock::new();
    let re_block = RE_BLOCK.get_or_init(|| Regex::new(
        r#"(?is)<figure\b[^>]*>(.*?)</figure>|<blockquote\b([^>]*)>(.*?)</blockquote>|<div\b[^>]*class=["'][^"']*fb2-poem[^"']*["'][^>]*>(.*?)</div>|<(h[1-6]|p|li)\b([^>]*)>(.*?)</(?:h[1-6]|p|li)>"#,
    ).expect("r"));
    let re_img = RE_IMG.get_or_init(|| Regex::new(r#"(?is)<img[^>]+src=["']([^"']+)["'][^>]*>"#).expect("r"));

    let ch_total = content.chapters.len();
    let is_cover_flags: Vec<bool> = content
        .chapters
        .iter()
        .map(is_cover_chapter_for_book)
        .collect();
    let effective_wcs: Vec<usize> = content
        .chapters
        .iter()
        .map(chapter_effective_word_count)
        .collect();
    let has_body_para_flags: Vec<bool> = content
        .chapters
        .iter()
        .map(|ch| chapter_has_body_paragraph(&ch.html))
        .collect();

    // Allow AT MOST ONE annotation chapter per book (seen_annotation tracking)
    let mut is_ann_flags: Vec<bool> = Vec::with_capacity(ch_total);
    let mut seen_annotation = false;
    for (i, ch) in content.chapters.iter().enumerate() {
        let has_remaining_body = (i + 1..ch_total)
            .any(|j| !is_cover_flags[j] && (effective_wcs[j] >= 25 || has_body_para_flags[j]));
        let is_ann = is_annotation_chapter_for_book(
            ch,
            &content.title,
            content.description.as_deref(),
            ch_total,
            is_cover_flags[i],
            has_remaining_body,
            seen_annotation,
        );
        if is_ann {
            seen_annotation = true;
        }
        is_ann_flags.push(is_ann);
    }

    // Detect chapter-level annotation cutoff within opening chapters (index <= 5)
    let mut last_annotation_idx: Option<usize> = None;
    let mut hit_story = false;
    for (i, ch) in content.chapters.iter().enumerate() {
        if ch.index > 5 {
            break;
        }
        let is_cov = is_cover_flags[i];
        let is_ann = is_ann_flags[i];
        if is_ann && (!hit_story || is_explicit_annotation_title(&ch.title)) {
            last_annotation_idx = Some(ch.index);
        } else if !is_cov && is_story_chapter_title(&ch.title) && !is_ann {
            hit_story = true;
        }
    }
    // Never skip every chapter in the book
    if let Some(ann_idx) = last_annotation_idx {
        if ann_idx + 1 >= ch_total {
            last_annotation_idx = None;
        }
    }

    let mut did_inline_trim = false;
    let mut parsed_chapters: Vec<ParsedChapterPlan> = Vec::with_capacity(ch_total);

    for (i, ch) in content.chapters.iter().enumerate() {
        let is_cover = is_cover_flags[i];
        let is_ann = is_ann_flags[i];
        let skipped_default = if ch_total <= 1 {
            false
        } else if is_cover || is_ann {
            true
        } else if let Some(ann_idx) = last_annotation_idx {
            ch.index <= ann_idx
        } else {
            is_frontmatter_chapter(&ch.href, &ch.title, &ch.html, ch.word_count)
        };
        let selected = if ch_total > 1 && (is_cover || is_ann) {
            // Cover & Annotation belong strictly in SelfPub Book Card metadata, never in EditorJS body
            false
        } else {
            match &opts.selected_chapters {
                Some(list) => list.contains(&ch.index),
                None => !(opts.skip_cover_and_titlepage && skipped_default),
            }
        };

        let effective_html = if !skipped_default
            && last_annotation_idx.is_none()
            && !did_inline_trim
        {
            did_inline_trim = true;
            trim_inline_frontmatter_and_annotation(&ch.html, content.description.as_deref())
        } else {
            ch.html.clone()
        };

        let mut ch_paras = 0usize;
        let mut ch_imgs = 0usize;
        let mut ch_chars = 0usize;
        let mut ch_blocks: Vec<PlannedBlock> = Vec::new();

        for cap in re_block.captures_iter(&effective_html) {
            // Figure (illustration ONLY - strictly ZERO captions pushed to LitRes Authors)
            if let Some(fig_inner) = cap.get(1) {
                if opts.include_images {
                    if let Some(ic) = re_img.captures(fig_inner.as_str()) {
                        let src = ic[1].trim().to_string();
                        if !src.is_empty() {
                            ch_imgs += 1;
                            ch_blocks.push(PlannedBlock::Image {
                                id: gen_block_id(),
                                source_ref: src,
                                caption: String::new(),
                            });
                        }
                    }
                }
                continue;
            }
            // Blockquote / epigraph
            if let Some(bq_inner) = cap.get(3) {
                let attrs = cap.get(2).map(|m| m.as_str()).unwrap_or("");
                let txt = sanitize_selfpub_inline(
                    bq_inner.as_str(),
                    &content.footnotes,
                    opts.include_footnotes,
                    opts.normalize_hyphens,
                );
                if !txt.trim().is_empty() {
                    ch_chars += formats::strip_html_tags(&txt).chars().count();
                    ch_paras += 1;
                    if attrs.to_ascii_lowercase().contains("epigraph") {
                        ch_blocks.push(PlannedBlock::Epigraph {
                            id: gen_block_id(),
                            main_text: txt,
                            secondary_text: String::new(),
                        });
                    } else {
                        ch_blocks.push(PlannedBlock::Quote {
                            id: gen_block_id(),
                            main_text: txt,
                            secondary_text: String::new(),
                        });
                    }
                }
                continue;
            }
            // Poem
            if let Some(poem_inner) = cap.get(4) {
                static RE_LINE: OnceLock<Regex> = OnceLock::new();
                let re_line = RE_LINE.get_or_init(|| Regex::new(r"(?is)<p[^>]*>(.*?)</p>").expect("r"));
                let lines: Vec<String> = re_line
                    .captures_iter(poem_inner.as_str())
                    .map(|c| {
                        sanitize_selfpub_inline(
                            &c[1],
                            &content.footnotes,
                            opts.include_footnotes,
                            opts.normalize_hyphens,
                        )
                    })
                    .filter(|l| !l.trim().is_empty())
                    .collect();
                if !lines.is_empty() {
                    let joined = lines.join("<br>");
                    ch_chars += formats::strip_html_tags(&joined).chars().count();
                    ch_paras += lines.len();
                    ch_blocks.push(PlannedBlock::Poem {
                        id: gen_block_id(),
                        main_text: joined,
                        secondary_text: String::new(),
                    });
                }
                continue;
            }
            // Heading, paragraph, or list item
            if let (Some(tag_m), Some(attrs_m), Some(inner_m)) = (cap.get(5), cap.get(6), cap.get(7)) {
                let tag = tag_m.as_str().to_ascii_lowercase();
                let attrs = attrs_m.as_str().to_ascii_lowercase();
                // Skip caption spacers and all illustration caption paragraphs
                if attrs.contains("caption") || attrs.contains("figcaption") {
                    continue;
                }
                let inner_raw = inner_m.as_str();
                // Inline <img> inside a <p>
                if opts.include_images && inner_raw.to_ascii_lowercase().contains("<img") {
                    for ic in re_img.captures_iter(inner_raw) {
                        let src = ic[1].trim().to_string();
                        if !src.is_empty() {
                            ch_imgs += 1;
                            ch_blocks.push(PlannedBlock::Image {
                                id: gen_block_id(),
                                source_ref: src,
                                caption: String::new(),
                            });
                        }
                    }
                }
                let txt = sanitize_selfpub_inline(
                    inner_raw,
                    &content.footnotes,
                    opts.include_footnotes,
                    opts.normalize_hyphens,
                );
                let plain = formats::strip_html_tags(&txt);
                if plain.trim().is_empty() {
                    continue;
                }
                ch_chars += plain.trim().chars().count();
                match tag.as_str() {
                    "h1" | "h2" => {
                        let clean_h = plain.trim().to_string();
                        ch_blocks.push(PlannedBlock::Header {
                            id: gen_block_id(),
                            level: 2,
                            text: normalize_text(&clean_h, opts.normalize_hyphens),
                        });
                    }
                    "h3" | "h4" | "h5" | "h6" => {
                        let clean_h = plain.trim().to_string();
                        ch_blocks.push(PlannedBlock::Header {
                            id: gen_block_id(),
                            level: 3,
                            text: normalize_text(&clean_h, opts.normalize_hyphens),
                        });
                    }
                    _ => {
                        ch_paras += 1;
                        ch_blocks.push(PlannedBlock::Paragraph {
                            id: gen_block_id(),
                            text: txt,
                        });
                    }
                }
            }
        }

        // Prevent duplicate chapter header if HTML already starts with a heading (even inside a wrapper div)
        if !skipped_default && !is_cover && !is_ann {
            ensure_chapter_leading_header(
                &mut ch_blocks,
                &mut ch_chars,
                &ch.title,
                opts.normalize_hyphens,
            );
        }

        parsed_chapters.push(ParsedChapterPlan {
            ch_index: ch.index,
            orig_title: ch.title.clone(),
            is_cover,
            is_ann,
            skipped_default,
            selected,
            effective_wc: effective_wcs[i],
            ch_blocks,
            ch_paras,
            ch_imgs,
            ch_chars,
        });
    }

    // Hard safety invariant: if filtering covers/annotations left ZERO selected body chapters,
    // unflag the longest/last substantive non-cover chapter allowed by selection so its full
    // body text + illustrations are ALWAYS included with its real title (never "Аннотация").
    let has_selected_body = parsed_chapters
        .iter()
        .any(|p| p.selected && !p.ch_blocks.is_empty());
    if !has_selected_body {
        let best_idx = parsed_chapters
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                let allowed = match &opts.selected_chapters {
                    Some(list) => list.contains(&p.ch_index),
                    None => true,
                };
                !p.is_cover
                    && allowed
                    && (p.ch_paras > 0 || p.ch_imgs > 0 || !p.ch_blocks.is_empty())
            })
            .max_by_key(|(_, p)| (p.ch_chars, p.effective_wc, p.ch_index))
            .map(|(idx, _)| idx);

        if let Some(idx) = best_idx {
            let p = &mut parsed_chapters[idx];
            p.is_ann = false;
            p.skipped_default = false;
            p.selected = true;
            if p.orig_title.trim().is_empty() || is_explicit_annotation_title(&p.orig_title) {
                let fallback_title = content.title.trim();
                if !fallback_title.is_empty() && !is_explicit_annotation_title(fallback_title) {
                    p.orig_title = fallback_title.to_string();
                } else {
                    p.orig_title = format!("Глава {}", p.ch_index + 1);
                }
            }
            ensure_chapter_leading_header(
                &mut p.ch_blocks,
                &mut p.ch_chars,
                &p.orig_title,
                opts.normalize_hyphens,
            );
        }
    }

    let mut total_chapters = 0usize;
    let mut total_paragraphs = 0usize;
    let mut total_images = 0usize;
    let mut total_chars = 0usize;

    for p in parsed_chapters {
        let preview_title = if p.is_cover {
            "Обложка".to_string()
        } else if p.is_ann {
            "Аннотация".to_string()
        } else {
            p.orig_title
        };
        preview_chapters.push(SelfPubPreviewChapter {
            index: p.ch_index,
            title: preview_title,
            paragraphs: p.ch_paras,
            images: p.ch_imgs,
            chars: p.ch_chars,
            skipped_by_default: p.skipped_default,
            is_cover: p.is_cover,
            is_annotation: p.is_ann,
        });

        if p.selected && !p.ch_blocks.is_empty() {
            total_chapters += 1;
            total_paragraphs += p.ch_paras;
            total_images += p.ch_imgs;
            total_chars += p.ch_chars;
            blocks.extend(p.ch_blocks);
            if opts.insert_trial_end_after_chapter == Some(p.ch_index) {
                blocks.push(PlannedBlock::TrialEnd { id: gen_block_id() });
            }
        }
    }

    EditorJsPlan {
        blocks,
        chapters: preview_chapters,
        total_chapters,
        total_paragraphs,
        total_images,
        total_chars,
        warnings,
    }
}

pub fn build_preview(content: &BookContent, opts: &SelfPubPushOptions) -> SelfPubPreview {
    let plan = build_editorjs_plan(content, opts);
    SelfPubPreview {
        book_id: content.book_id.clone(),
        book_title: content.title.clone(),
        chapters: plan.chapters,
        total_chapters: plan.total_chapters,
        total_paragraphs: plan.total_paragraphs,
        total_images: plan.total_images,
        total_chars: plan.total_chars,
        warnings: plan.warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::BookChapter;

    #[test]
    fn parse_editor_urls_correctly() {
        let t1 = parse_editor_url("https://selfpub.ru/books/123456/editor-concept/?").unwrap();
        assert_eq!(t1.book_id, 123456);
        assert_eq!(t1.chapter_id, None);
        assert_eq!(t1.master_url, "https://selfpub.ru/books/123456");

        let t2 = parse_editor_url("https://selfpub.ru/books/123456/editor-concept/?chapterId=777").unwrap();
        assert_eq!(t2.book_id, 123456);
        assert_eq!(t2.chapter_id, Some(777));

        let t3 = parse_editor_url("123456").unwrap();
        assert_eq!(t3.book_id, 123456);

        assert!(parse_editor_url("https://example.com/books/123").is_err());
    }

    #[test]
    fn editorjs_plan_skips_cover_and_annotation_drops_captions_and_dedups_headers() {
        let mut footnotes = BTreeMap::new();
        footnotes.insert("n1".to_string(), "Explanation note".to_string());
        let content = BookContent {
            book_id: "b1".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Sleeping Herbarium".to_string(),
            authors: vec!["Author".to_string()],
            description: Some("A quiet botanical mystery unfolds inside an old glasshouse.".to_string()),
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Обложка".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<figure><img src="/api/book/b1/res/cover.jpg"/></figure>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "title".to_string(),
                    title: "Аннотация".to_string(),
                    href: "OEBPS/titlepage.xhtml".to_string(),
                    html: r#"<section epub:type="titlepage"><h1>Sleeping Herbarium</h1><p>A quiet botanical mystery unfolds inside an old glasshouse.</p></section>"#.to_string(),
                    word_count: 10,
                },
                BookChapter {
                    index: 2,
                    id: "ch1".to_string(),
                    title: "Глава 1".to_string(),
                    href: "OEBPS/chapter01.xhtml".to_string(),
                    html: r#"<div class="chapter-header"><h1>Глава 1</h1></div><figure><img src="/api/book/b1/res/fig1.png"/><figcaption>DO NOT PUSH CAPTION</figcaption></figure><p class="caption-spacer">&#160;</p><p class="img-caption">Second caption</p><p>Hello <strong>world</strong> \u{2014} test <a data-footnote-id="n1">[1]</a></p><blockquote class="fb2-epigraph"><p>Epigraph line</p></blockquote>"#.replace("\\u{2014}", "\u{2014}"),
                    word_count: 12,
                },
                BookChapter {
                    index: 3,
                    id: "ch2".to_string(),
                    title: "Глава 2".to_string(),
                    href: "OEBPS/chapter02.xhtml".to_string(),
                    html: r#"<h2>Глава 2</h2><p>Next chapter text.</p>"#.to_string(),
                    word_count: 5,
                },
            ],
            toc: Vec::new(),
            footnotes,
            comic_pages: Vec::new(),
            total_pages: 2,
            word_count: 27,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };

        let opts = SelfPubPushOptions {
            insert_trial_end_after_chapter: Some(2),
            ..Default::default()
        };
        let plan = build_editorjs_plan(&content, &opts);
        assert_eq!(plan.total_chapters, 2);
        assert_eq!(plan.total_images, 1);
        assert!(plan.chapters[0].skipped_by_default);
        assert!(plan.chapters[1].skipped_by_default);
        assert!(!plan.chapters[2].skipped_by_default);
        assert!(!plan.chapters[3].skipped_by_default);
        let ch1_headers = plan.blocks.iter().filter(|b| matches!(b, PlannedBlock::Header { level: 2, text, .. } if text == "Глава 1")).count();
        assert_eq!(ch1_headers, 1);
        assert!(plan.blocks.iter().all(|b| match b {
            PlannedBlock::Image { caption, .. } => caption.is_empty(),
            PlannedBlock::Paragraph { text, .. } => !text.contains("DO NOT PUSH CAPTION") && !text.contains("Second caption"),
            _ => true,
        }));
        assert!(!plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Paragraph { text, .. } if text.contains("botanical mystery"))));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Paragraph { text, .. } if text.contains("<b>world</b>") && text.contains(" - ") && text.contains("cdx-tooltip"))));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Epigraph { .. })));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::TrialEnd { .. })));
    }

    #[test]
    fn inline_annotation_trimmer_keeps_post_annotation_story_and_images() {
        let content = BookContent {
            book_id: "b2".to_string(),
            format: "docx".to_string(),
            mode: "reflow".to_string(),
            title: "Book".to_string(),
            authors: vec!["Author".to_string()],
            description: Some("Long book summary text that should be skipped before the story begins.".to_string()),
            chapters: vec![BookChapter {
                index: 0,
                id: "docx-0".to_string(),
                title: "Book".to_string(),
                href: "docx-0".to_string(),
                html: r#"<figure><img src="/api/book/b2/res/cover.jpg"/></figure><h1>Book</h1><h2>Аннотация</h2><p>Long book summary text that should be skipped before the story begins.</p><h2>Глава 1</h2><figure><img src="/api/book/b2/res/scene1.png"/><figcaption>Skip me</figcaption></figure><p class="caption">Also skip</p><p>The actual story begins right here.</p>"#.to_string(),
                word_count: 30,
            }],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 1,
            word_count: 30,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };
        let opts = SelfPubPushOptions::default();
        let plan = build_editorjs_plan(&content, &opts);
        assert_eq!(plan.total_chapters, 1);
        assert_eq!(plan.total_images, 1);
        assert!(!plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Paragraph { text, .. } if text.contains("summary text") || text.contains("Skip me") || text.contains("Also skip"))));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Paragraph { text, .. } if text.contains("actual story begins"))));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Image { source_ref, caption, .. } if source_ref.contains("scene1.png") && caption.is_empty())));
    }

    #[test]
    fn multipart_and_fixed_1280x720_image_prep() {
        let mut sq = image::RgbaImage::new(64, 64);
        sq.put_pixel(10, 10, image::Rgba([0, 200, 255, 255]));
        let mut sq_png = Vec::new();
        image::DynamicImage::ImageRgba8(sq)
            .write_to(&mut Cursor::new(&mut sq_png), image::ImageFormat::Png)
            .unwrap();
        let (fname, mime, bytes) = prepare_selfpub_image(&sq_png).unwrap().unwrap();
        assert_eq!(fname, "illustration.png");
        assert_eq!(mime, "image/png");
        let decoded_sq = image::load_from_memory(&bytes).unwrap();
        assert_eq!(decoded_sq.dimensions(), (TARGET_IMG_W, TARGET_IMG_H));

        let wide = image::RgbImage::from_pixel(1920, 1080, image::Rgb([32, 48, 80]));
        let mut wide_jpg = Vec::new();
        image::DynamicImage::ImageRgb8(wide)
            .write_to(&mut Cursor::new(&mut wide_jpg), image::ImageFormat::Jpeg)
            .unwrap();
        let (wf, wm, wb) = prepare_selfpub_image(&wide_jpg).unwrap().unwrap();
        assert_eq!(wf, "illustration.jpg");
        assert_eq!(wm, "image/jpeg");
        let decoded_w = image::load_from_memory(&wb).unwrap();
        assert_eq!(decoded_w.dimensions(), (TARGET_IMG_W, TARGET_IMG_H));

        let mp = build_multipart_image("BOUND123", &fname, &mime, &bytes);
        let mp_str = String::from_utf8_lossy(&mp);
        assert!(mp_str.contains("name=\"image\""));
        assert!(mp_str.contains("--BOUND123--"));

        let tiny = image::RgbaImage::new(8, 8);
        let mut tpng = Vec::new();
        image::DynamicImage::ImageRgba8(tiny)
            .write_to(&mut Cursor::new(&mut tpng), image::ImageFormat::Png)
            .unwrap();
        assert!(prepare_selfpub_image(&tpng).unwrap().is_none());
    }

    #[test]
    fn parse_book_edit_status_detects_postmoderation_and_moderation_locks() {
        let pm = json!({
            "title": "Test Book",
            "book_status": "published_draft",
            "is_published": true,
            "is_on_postmoderation_and_published": true,
            "can_edit": true
        });
        let st_pm = parse_book_edit_status(1228215, &pm);
        assert!(!st_pm.can_edit);
        assert!(st_pm.is_on_postmoderation);
        assert_eq!(st_pm.lock_reason.as_deref(), Some("postmoderation"));
        assert_eq!(book_status_error_code(&st_pm), "ERR:err_sp_postmoderation");

        let pm2 = json!({
            "name": "Pending Book",
            "is_on_postmoderation": true
        });
        let st_pm2 = parse_book_edit_status(2, &pm2);
        assert!(!st_pm2.can_edit);
        assert_eq!(st_pm2.lock_reason.as_deref(), Some("postmoderation"));

        let mod_j = json!({
            "title": "Moderation Book",
            "book_status": "in_progress",
            "is_published": false
        });
        let st_mod = parse_book_edit_status(3, &mod_j);
        assert!(!st_mod.can_edit);
        assert_eq!(st_mod.lock_reason.as_deref(), Some("moderation"));
        assert_eq!(book_status_error_code(&st_mod), "ERR:err_sp_in_moderation");

        let locked_pub = json!({
            "title": "Locked Published",
            "book_status": "remote_published",
            "is_published": true,
            "can_edit": false
        });
        let st_lp = parse_book_edit_status(4, &locked_pub);
        assert!(!st_lp.can_edit);
        assert_eq!(st_lp.lock_reason.as_deref(), Some("postmoderation"));

        let editable = json!({
            "title": "Editable Book",
            "book_status": "draft",
            "is_published": false,
            "can_edit": true
        });
        let st_ok = parse_book_edit_status(5, &editable);
        assert!(st_ok.can_edit);
        assert_eq!(st_ok.lock_reason, None);
    }

    #[test]
    fn selfpub_preset_genres_exist_in_bundled_catalog() {
        let catalog = selfpub_meta::bundled_genres();
        let expected: &[(u64, &str)] = &[
            (1130, "Детская фантастика"),
            (1132, "Детские приключения"),
            (1904, "Современная русская литература"),
            (1906, "Мистика"),
            (1907, "Ужасы"),
            (1920, "Боевое фэнтези"),
            (1921, "Героическое фэнтези"),
            (1913, "Космическая фантастика"),
        ];
        for (id, name) in expected {
            assert!(
                catalog.iter().any(|g| g.id == *id && g.name == *name),
                "Missing preset genre ({id}, {name}) in bundled catalog"
            );
        }
    }

    #[test]
    fn editorjs_plan_never_inserts_cover_or_annotation_into_body_even_when_selected() {
        let content = BookContent {
            book_id: "b_ann_fix".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Test Book".to_string(),
            authors: vec!["Author".to_string()],
            description: Some("A secret annotation that must only live in the SelfPub book card metadata field.".to_string()),
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Обложка".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<figure><img src="/api/book/b_ann_fix/res/cover.jpg"/></figure>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "title".to_string(),
                    title: "Аннотация".to_string(),
                    href: "OEBPS/titlepage.xhtml".to_string(),
                    html: r#"<section epub:type="titlepage"><h1>Test Book</h1><p>A secret annotation that must only live in the SelfPub book card metadata field.</p></section>"#.to_string(),
                    word_count: 16,
                },
                BookChapter {
                    index: 2,
                    id: "ch1".to_string(),
                    title: "Глава 1".to_string(),
                    href: "OEBPS/chapter01.xhtml".to_string(),
                    html: r#"<h2>Глава 1</h2><p>First body paragraph of chapter one.</p>"#.to_string(),
                    word_count: 8,
                },
                BookChapter {
                    index: 3,
                    id: "ch2".to_string(),
                    title: "Глава 2".to_string(),
                    href: "OEBPS/chapter02.xhtml".to_string(),
                    html: r#"<h2>Глава 2</h2><p>Second chapter text.</p>"#.to_string(),
                    word_count: 5,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 2,
            word_count: 29,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };
        let opts = SelfPubPushOptions {
            selected_chapters: Some(vec![0, 1, 2, 3]),
            skip_cover_and_titlepage: false,
            ..Default::default()
        };
        let plan = build_editorjs_plan(&content, &opts);
        assert!(plan.chapters[0].is_cover);
        assert!(!plan.chapters[0].is_annotation);
        assert!(plan.chapters[1].is_annotation);
        assert!(!plan.chapters[1].is_cover);
        assert_eq!(plan.total_chapters, 2);
        assert!(!plan.blocks.iter().any(|b| match b {
            PlannedBlock::Paragraph { text, .. } => text.contains("secret annotation"),
            PlannedBlock::Header { text, .. } => text == "Test Book" || text == "Аннотация",
            PlannedBlock::Image { source_ref, .. } => source_ref.contains("cover.jpg"),
            _ => false,
        }));
    }

    #[test]
    fn format_selfpub_annotation_html_escapes_and_wraps_paragraphs() {
        let html = format_selfpub_annotation_html("First <line> & \"test\".\n\nSecond > line.");
        assert_eq!(
            html,
            "<p>First &lt;line&gt; &amp; \"test\".</p><p>Second &gt; line.</p>"
        );
        assert_eq!(format_selfpub_annotation_html("Single line"), "<p>Single line</p>");
    }

    #[test]
    fn preview_relabels_chapter1_cover_and_duplicate_title_annotation_and_excludes_from_editorjs() {
        let content = BookContent {
            book_id: "b_pyr".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Обратная пирамида".to_string(),
            authors: vec!["Автор".to_string()],
            description: Some("После редкой песчаной бури в глухой впадине из-под дюн проступают три ступенчатые пирамиды из черного камня, не отмеченные на карте.".to_string()),
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Chapter 1".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<div class="cover-container"><img class="cover" src="/api/book/b_pyr/res/OEBPS/cover.jpg" alt="Обратная пирамида"/></div>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "title".to_string(),
                    title: "Обратная пирамида".to_string(),
                    href: "OEBPS/title.xhtml".to_string(),
                    html: r#"<section epub:type="titlepage" class="title-page"><div class="book-header"><div class="genre-label">ХОРРОР</div><h1 class="book-title">Обратная пирамида</h1><div class="author-name">Автор</div></div><p class="book-annotation">После редкой песчаной бури в глухой впадине из-под дюн проступают три ступенчатые пирамиды из черного камня, не отмеченные на карте.</p></section>"#.to_string(),
                    word_count: 25,
                },
                BookChapter {
                    index: 2,
                    id: "chapter01".to_string(),
                    title: "Глава 1. Три клина".to_string(),
                    href: "OEBPS/chapter01.xhtml".to_string(),
                    html: r#"<section epub:type="chapter"><h2 class="chapter-title">Глава 1. Три клина</h2><p>Ветер стих перед самым рассветом, оставив тяжелое небо.</p></section>"#.to_string(),
                    word_count: 10,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 2,
            word_count: 35,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };

        let opts = SelfPubPushOptions {
            selected_chapters: Some(vec![0, 1, 2]),
            skip_cover_and_titlepage: false,
            ..Default::default()
        };
        let plan = build_editorjs_plan(&content, &opts);
        assert_eq!(plan.chapters.len(), 3);
        assert!(plan.chapters[0].is_cover);
        assert!(!plan.chapters[0].is_annotation);
        assert_eq!(plan.chapters[0].title, "Обложка");
        assert!(plan.chapters[1].is_annotation);
        assert!(!plan.chapters[1].is_cover);
        assert_eq!(plan.chapters[1].title, "Аннотация");
        assert!(!plan.chapters[2].is_cover && !plan.chapters[2].is_annotation);
        assert_eq!(plan.chapters[2].title, "Глава 1. Три клина");
        // Strictly excluded from EditorJS book text body
        assert_eq!(plan.total_chapters, 1);
        assert!(!plan.blocks.iter().any(|b| match b {
            PlannedBlock::Paragraph { text, .. } => text.contains("песчаной бури"),
            PlannedBlock::Header { text, .. } => text == "Обратная пирамида" || text == "Chapter 1" || text == "Обложка" || text == "Аннотация",
            PlannedBlock::Image { source_ref, .. } => source_ref.contains("cover.jpg"),
            _ => false,
        }));
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Paragraph { text, .. } if text.contains("Ветер стих"))));
    }

    #[test]
    fn duplicate_title_frontmatter_without_titlepage_attr_still_maps_to_annotation() {
        let content = BookContent {
            book_id: "b_dup".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Забытый тоннель".to_string(),
            authors: vec!["Автор".to_string()],
            description: None,
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "p0".to_string(),
                    title: "Chapter 1".to_string(),
                    href: "OEBPS/page00.xhtml".to_string(),
                    html: r#"<div><img src="/api/book/b_dup/res/OEBPS/img0.jpg"/></div>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "p1".to_string(),
                    title: "Забытый тоннель".to_string(),
                    href: "OEBPS/page01.xhtml".to_string(),
                    html: r#"<h1>Забытый тоннель</h1><p>История о подземной станции, которая открывается раз в десятилетие для случайных путников и исследователей древних архивов.</p>"#.to_string(),
                    word_count: 19,
                },
                BookChapter {
                    index: 2,
                    id: "p2".to_string(),
                    title: "Глава 1".to_string(),
                    href: "OEBPS/page02.xhtml".to_string(),
                    html: r#"<h2>Глава 1</h2><p>Настоящий текст первой главы начинается здесь.</p>"#.to_string(),
                    word_count: 8,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 1,
            word_count: 27,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };
        let preview = build_preview(&content, &SelfPubPushOptions::default());
        assert!(preview.chapters[0].is_cover);
        assert_eq!(preview.chapters[0].title, "Обложка");
        assert!(preview.chapters[1].is_annotation);
        assert_eq!(preview.chapters[1].title, "Аннотация");
        assert_eq!(preview.total_chapters, 1);
    }

    #[test]
    fn master_card_patch_payload_replaces_annotation_only_when_sync_annotation_enabled() {
        let meta = SelfPubAutoMeta {
            title: "Test".to_string(),
            annotation: "Первая строка аннотации для страницы публикации книги.\nВторая строка для проверки HTML-разметки.".to_string(),
            genres: vec![SelfPubGenreEntry { id: 1906, name: "Мистика".to_string(), cat: String::new() }],
            tag_candidates: vec![],
            tags: vec![SelfPubTagEntry { id: 15533, name: "Классика ужасов".to_string() }],
            age: 16,
            age_reason: String::new(),
            obscene_language: false,
            obscene_matches: vec![],
            lgbt_mark: false,
            lgbt_matches: vec![],
            cover_available: true,
            proof_choice: PROOF_CHOICE_OWNER_ARCHIVE.to_string(),
            audiobook_type: AUDIOBOOK_NONE.to_string(),
        };

        let opts_on = SelfPubPushOptions::default();
        assert!(opts_on.sync_cover);
        assert!(opts_on.sync_annotation);
        let p_on = build_master_card_patch_payload(&meta, &opts_on);
        assert_eq!(
            p_on.get("annotation").and_then(|v| v.as_str()),
            Some("<p>Первая строка аннотации для страницы публикации книги.</p><p>Вторая строка для проверки HTML-разметки.</p>")
        );
        assert_eq!(p_on.get("audiobook_type").and_then(|v| v.as_str()), Some(AUDIOBOOK_NONE));

        let opts_off = SelfPubPushOptions {
            sync_annotation: false,
            sync_genres_tags: false,
            sync_ratings_flags: false,
            ..Default::default()
        };
        let p_off = build_master_card_patch_payload(&meta, &opts_off);
        assert!(!p_off.contains_key("annotation"));
        assert!(!p_off.contains_key("genres"));
        assert!(!p_off.contains_key("tags"));
        assert!(!p_off.contains_key("age"));
    }

    #[test]
    fn split_blocks_into_chapters_handles_multichapter_epigraph_fallback_and_strips_trial_end() {
        let blocks = vec![
            PlannedBlock::Epigraph {
                id: "e1".to_string(),
                main_text: "Opening epigraph".to_string(),
                secondary_text: String::new(),
            },
            PlannedBlock::Header {
                id: "h1".to_string(),
                level: 2,
                text: "Глава 1".to_string(),
            },
            PlannedBlock::Paragraph {
                id: "p1".to_string(),
                text: "First paragraph".to_string(),
            },
            PlannedBlock::TrialEnd {
                id: "t1".to_string(),
            },
            PlannedBlock::Header {
                id: "h2".to_string(),
                level: 2,
                text: "Глава 2".to_string(),
            },
            PlannedBlock::Paragraph {
                id: "p2".to_string(),
                text: "Second paragraph".to_string(),
            },
        ];
        let groups = split_blocks_into_chapters(&blocks);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].0, "Глава 1");
        assert_eq!(groups[1].0, "Глава 2");
        assert!(matches!(groups[0].1[0], PlannedBlock::Epigraph { .. }));
        assert!(matches!(groups[0].1[1], PlannedBlock::Header { level: 2, .. }));
        assert!(!groups
            .iter()
            .flat_map(|(_, b)| b.iter())
            .any(|b| matches!(b, PlannedBlock::TrialEnd { .. })));

        // 0-H2 fallback creates single chapter titled "Глава 1" and strips trialFragmentEnd
        let no_h2 = vec![
            PlannedBlock::Paragraph {
                id: "p0".to_string(),
                text: "Orphan paragraph".to_string(),
            },
            PlannedBlock::TrialEnd {
                id: "t0".to_string(),
            },
        ];
        let fb = split_blocks_into_chapters(&no_h2);
        assert_eq!(fb.len(), 1);
        assert_eq!(fb[0].0, "Глава 1");
        assert!(matches!(fb[0].1[0], PlannedBlock::Header { level: 2, ref text, .. } if text == "Глава 1"));
        assert!(matches!(fb[0].1[1], PlannedBlock::Paragraph { .. }));
        assert_eq!(fb[0].1.len(), 2);
    }

    #[test]
    fn titles_differ_normalizes_whitespace_case_quotes_punctuation_and_edition() {
        assert!(!titles_differ("Белый зазор", "  белый   зазор "));
        assert!(!titles_differ("«Старый маяк»", "\"Старый маяк!\""));
        assert!(!titles_differ("Обратная пирамида", "Обратная пирамида (2-е издание)"));
        assert!(!titles_differ("Обратная пирамида", "Обратная пирамида (черновик)"));
        assert!(!titles_differ("Тайна - ключ", "Тайна\u{2014}ключ"));
        assert!(titles_differ("Белый зазор", "Черный обелиск"));
        assert!(titles_differ("Книга 1", "Книга 2"));
    }

    #[test]
    fn sanitize_selfpub_inline_escapes_notes_and_strips_xss_span_attrs() {
        let mut footnotes = BTreeMap::new();
        footnotes.insert("n1".to_string(), "A & <B> \"q\" 's'".to_string());
        let input = r#"Text <a data-footnote-id="n1">[1]</a> and <span class="cdx-tooltip" onclick="alert(1)" data-tooltip="Tip & <xss> 'q'">[2]</span>"#;
        let out = sanitize_selfpub_inline(input, &footnotes, true, true);
        assert!(out.contains(r#"<span class="cdx-tooltip" data-tooltip="A &amp; &lt;B&gt; &quot;q&quot; &#39;s&#39;">[1]</span>"#));
        assert!(out.contains(r#"<span class="cdx-tooltip" data-tooltip="Tip &amp; &lt;xss&gt; &#39;q&#39;">[2]</span>"#));
        assert!(!out.contains("onclick"));
        assert!(!out.contains("alert(1)"));
    }

    #[test]
    fn extract_api_errors_detects_html_login_redirect_status_error_and_detail() {
        assert_eq!(
            extract_api_errors("<!DOCTYPE html><html><body>Login</body></html>").as_deref(),
            Some("ERR:err_sp_not_auth")
        );
        assert_eq!(
            extract_api_errors("  <html><head></head></html>").as_deref(),
            Some("ERR:err_sp_not_auth")
        );
        assert_eq!(
            extract_api_errors(r#"{"errors":[{"field":"title","messages":["Too short"]}]}"#).as_deref(),
            Some("title: Too short")
        );
        assert_eq!(
            extract_api_errors(r#"{"status":"error","message":"Bad request"}"#).as_deref(),
            Some("Bad request")
        );
        assert_eq!(
            extract_api_errors(r#"{"detail":"Authentication credentials were not provided."}"#).as_deref(),
            Some("Authentication credentials were not provided.")
        );
        assert_eq!(extract_api_errors(r#"{"result":[]}"#), None);
    }

    #[test]
    fn prepare_selfpub_image_encodes_opaque_non_16_9_as_compact_jpeg_and_keeps_transparent_png() {
        let opaque = image::RgbImage::from_fn(600, 900, |x, y| {
            image::Rgb([((x * 3) % 255) as u8, ((y * 5) % 255) as u8, 120])
        });
        let mut opaque_png = Vec::new();
        image::DynamicImage::ImageRgb8(opaque)
            .write_to(&mut Cursor::new(&mut opaque_png), image::ImageFormat::Png)
            .unwrap();
        let (fname, mime, bytes) = prepare_selfpub_image(&opaque_png).unwrap().unwrap();
        assert_eq!(fname, "illustration.jpg");
        assert_eq!(mime, "image/jpeg");
        assert!(bytes.len() < 500_000, "Opaque JPEG should be compact, got {} bytes", bytes.len());
        let decoded = image::load_from_memory(&bytes).unwrap();
        assert_eq!(decoded.dimensions(), (TARGET_IMG_W, TARGET_IMG_H));

        let mut transp = image::RgbaImage::from_pixel(400, 400, image::Rgba([0, 0, 0, 0]));
        transp.put_pixel(100, 100, image::Rgba([255, 80, 40, 255]));
        let mut transp_png = Vec::new();
        image::DynamicImage::ImageRgba8(transp)
            .write_to(&mut Cursor::new(&mut transp_png), image::ImageFormat::Png)
            .unwrap();
        let (tf, tm, tb) = prepare_selfpub_image(&transp_png).unwrap().unwrap();
        assert_eq!(tf, "illustration.png");
        assert_eq!(tm, "image/png");
        let tdec = image::load_from_memory(&tb).unwrap();
        assert_eq!(tdec.dimensions(), (TARGET_IMG_W, TARGET_IMG_H));
    }

    #[test]
    fn sanitize_selfpub_inline_blocks_slash_tags_and_escapes_footnote_inner() {
        let mut fns = BTreeMap::new();
        fns.insert("n1".to_string(), "Safe note".to_string());

        let svg_xss = sanitize_selfpub_inline(
            r#"Hello <svg/onload=alert(1)> world <img/src=x/onerror=alert(2)>"#,
            &fns,
            true,
            false,
        );
        assert!(!svg_xss.contains("svg"));
        assert!(!svg_xss.contains("onload"));
        assert!(!svg_xss.contains("onerror"));
        assert_eq!(svg_xss, "Hello world");

        let span_xss = sanitize_selfpub_inline(
            r#"<span/class="cdx-tooltip"/onclick="alert(1)"/data-tooltip="Tip">ref</span>"#,
            &fns,
            true,
            false,
        );
        assert!(!span_xss.contains("onclick"));
        assert_eq!(span_xss, r#"<span class="cdx-tooltip" data-tooltip="Tip">ref</span>"#);

        let fn_xss = sanitize_selfpub_inline(
            r#"<a data-footnote-id="n1">1 &lt; 2 &amp; "q"</a>"#,
            &fns,
            true,
            false,
        );
        assert!(fn_xss.starts_with(r#"<span class="cdx-tooltip" data-tooltip="Safe note">"#));
        assert!(!fn_xss.contains("1 < 2"));

        let fn_raw_lt = sanitize_selfpub_inline(
            r#"<a data-footnote-id="missing">a<b</a>"#,
            &fns,
            false,
            false,
        );
        assert!(!fn_raw_lt.contains('<'));
    }

    #[test]
    fn classify_and_filter_remote_books_mutually_exclusive_states() {
        let draft_item = json!({
            "id": 101,
            "name": "Chapter Draft",
            "is_chapter_draft": true,
            "is_published": false,
            "statuses": { "ebook_status": "draft" }
        });
        let plain_unpub = json!({
            "id": 106,
            "name": "Plain Unpublished",
            "is_chapter_draft": false,
            "is_published": false,
            "statuses": { "ebook_status": "" }
        });
        let mod_item = json!({
            "id": 102,
            "name": "In Moderation",
            "is_published": false,
            "statuses": { "ebook_status": "in_progress" }
        });
        let postmod_item = json!({
            "id": 103,
            "name": "On Postmoderation",
            "is_published": true,
            "is_on_postmoderation": true,
            "statuses": { "ebook_status": "published" }
        });
        let pub_item = json!({
            "id": 104,
            "name": "Published Book",
            "is_published": true,
            "is_on_postmoderation": false,
            "statuses": { "ebook_status": "published" }
        });
        let ebukva_item = json!({
            "id": 105,
            "name": "In Ebukva",
            "is_published": false,
            "in_ebukva": true,
            "statuses": { "ebook_status": "remote_published" }
        });

        assert_eq!(classify_remote_book_state(&draft_item), "unpublished");
        assert_eq!(classify_remote_book_state(&plain_unpub), "unpublished");
        assert_eq!(classify_remote_book_state(&mod_item), "moderation");
        assert_eq!(classify_remote_book_state(&postmod_item), "moderation");
        assert_eq!(classify_remote_book_state(&pub_item), "published");
        assert_eq!(classify_remote_book_state(&ebukva_item), "published");

        let five = vec![
            draft_item.clone(),
            mod_item.clone(),
            postmod_item.clone(),
            pub_item.clone(),
            ebukva_item.clone(),
        ];

        let drafts = filter_remote_books_for_state(&five, "unpublished");
        assert_eq!(drafts.len(), 1);
        assert_eq!(drafts[0].id, 101);
        assert_eq!(drafts[0].state, "unpublished");
        assert!(drafts[0].can_edit);

        let mods = filter_remote_books_for_state(&five, "moderation");
        assert_eq!(mods.len(), 2);
        assert_eq!(mods[0].id, 102);
        assert_eq!(mods[1].id, 103);
        assert!(mods.iter().all(|b| b.state == "moderation" && !b.can_edit));

        let pubs = filter_remote_books_for_state(&five, "published");
        assert_eq!(pubs.len(), 2);
        assert_eq!(pubs[0].id, 104);
        assert_eq!(pubs[1].id, 105);
        assert!(pubs.iter().all(|b| b.state == "published"));

        // Plain unpublished is also returned strictly under "unpublished"
        let with_plain = vec![plain_unpub, pub_item];
        let unpub_only = filter_remote_books_for_state(&with_plain, "unpublished");
        assert_eq!(unpub_only.len(), 1);
        assert_eq!(unpub_only[0].id, 106);

        // Pagination same-origin URL resolver
        assert_eq!(
            resolve_selfpub_next_page_url(&json!({ "next": "https://selfpub.ru/api/books/my_books/texts/?page=2" })).as_deref(),
            Some("https://selfpub.ru/api/books/my_books/texts/?page=2")
        );
        assert_eq!(
            resolve_selfpub_next_page_url(&json!({ "next": "/api/books/my_books/texts/?page=2" })).as_deref(),
            Some("https://selfpub.ru/api/books/my_books/texts/?page=2")
        );
        assert_eq!(
            resolve_selfpub_next_page_url(&json!({ "next": "https://evil.example/leak" })),
            None
        );
        assert_eq!(
            resolve_selfpub_next_page_url(&json!({ "next": "//evil.example/leak" })),
            None
        );
    }

    #[test]
    fn sanitize_and_balance_selfpub_inline_fixes_stray_tags_crossed_tags_entities_and_controls() {
        let fns = BTreeMap::new();

        // Non-tooltip dropcap span: zero stray </span>
        assert_eq!(
            sanitize_selfpub_inline(r#"<span class="dropcap">В</span>етер"#, &fns, true, true),
            "Ветер"
        );
        // Dropcap span followed by real tooltip span: keeps tooltip closing tag intact
        assert_eq!(
            sanitize_selfpub_inline(
                r#"<span class="dropcap">В</span>етер <span class="cdx-tooltip" data-tooltip="Примечание">1</span>"#,
                &fns,
                true,
                true
            ),
            r#"Ветер <span class="cdx-tooltip" data-tooltip="Примечание">1</span>"#
        );
        // Preserved balanced tooltip span
        assert_eq!(
            sanitize_selfpub_inline(
                r#"<span class="cdx-tooltip" data-tooltip="Примечание">1</span>"#,
                &fns,
                true,
                true
            ),
            r#"<span class="cdx-tooltip" data-tooltip="Примечание">1</span>"#
        );
        // Unclosed opening tag auto-closed in LIFO order
        assert_eq!(balance_selfpub_inline_tags("<b>текст"), "<b>текст</b>");
        assert_eq!(balance_selfpub_inline_tags("<b><i>текст"), "<b><i>текст</i></b>");
        // Crossed tags repaired cleanly
        assert_eq!(balance_selfpub_inline_tags("<b><i>x</b></i>"), "<b><i>x</i></b>");
        assert_eq!(balance_selfpub_inline_tags("<b><i>x</b>y</i>"), "<b><i>x</i></b><i>y</i>");
        // Stray closing tags stripped
        assert_eq!(balance_selfpub_inline_tags("текст</span></b></i></a>"), "текст");
        // &nbsp; converted to plain space, bare & escaped, valid XML entities preserved
        assert_eq!(
            balance_selfpub_inline_tags("A&nbsp;B & C &amp; &lt;D&gt; &#160; &#x2014;"),
            "A B &amp; C &amp; &lt;D&gt; &#160; &#x2014;"
        );
        // Bare < and > escaped
        assert_eq!(
            balance_selfpub_inline_tags("1 < 2 && 3 > 1"),
            "1 &lt; 2 &amp;&amp; 3 &gt; 1"
        );
        // Control characters stripped
        assert_eq!(
            balance_selfpub_inline_tags("a\x00\x01\x07\x1fb\x7f\u{feff}\u{fffe}\u{ffff}c"),
            "abc"
        );
    }

    #[test]
    fn extract_chapter_l1_block_only_preserves_existing_l1_header() {
        let empty: Vec<Value> = Vec::new();
        assert!(extract_chapter_l1_block(&empty, "My Book", false).is_none());
        assert!(extract_chapter_l1_block(&empty, "My Book", true).is_none());

        let starts_with_l2 = vec![
            json!({ "id": "H2", "type": "header", "data": { "text": "Глава 1", "level": 2 } }),
            json!({ "id": "P1", "type": "paragraph", "data": { "text": "Текст" } }),
        ];
        assert!(extract_chapter_l1_block(&starts_with_l2, "My Book", false).is_none());
        assert!(extract_chapter_l1_block(&starts_with_l2, "My Book", true).is_none());

        let starts_with_l1 = vec![
            json!({ "id": "L1ID", "type": "header", "data": { "text": "Old Title", "level": 1 } }),
            json!({ "id": "H2", "type": "header", "data": { "text": "Глава 1", "level": 2 } }),
        ];
        let kept = extract_chapter_l1_block(&starts_with_l1, "New Title", false).unwrap();
        assert_eq!(kept.pointer("/data/text").and_then(|v| v.as_str()), Some("Old Title"));
        assert_eq!(kept.pointer("/data/level").and_then(|v| v.as_u64()), Some(1));

        let updated = extract_chapter_l1_block(&starts_with_l1, "New Title", true).unwrap();
        assert_eq!(updated.get("id").and_then(|v| v.as_str()), Some("L1ID"));
        assert_eq!(updated.pointer("/data/text").and_then(|v| v.as_str()), Some("New Title"));
        assert_eq!(updated.pointer("/data/level").and_then(|v| v.as_u64()), Some(1));
    }

    #[test]
    fn is_retryable_selfpub_error_matches_backend_file_and_transient_errors() {
        assert!(is_retryable_selfpub_error(
            "selfpub_backend_errors: Ошибка при обновлении содержимого файла. Пожалуйста, попробуйте позже"
        ));
        assert!(is_retryable_selfpub_error("Ошибка при обновлении содержимого файла."));
        assert!(is_retryable_selfpub_error("Пожалуйста, попробуйте позже"));
        assert!(is_retryable_selfpub_error("Please try again later"));
        assert!(is_retryable_selfpub_error("Service temporarily unavailable"));
        assert!(is_retryable_selfpub_error("PATCH editor HTTP 502 Bad Gateway"));
        assert!(is_retryable_selfpub_error("PATCH editor HTTP 503"));
        assert!(is_retryable_selfpub_error("PATCH editor HTTP 504"));
        assert!(is_retryable_selfpub_error("PATCH editor HTTP 429 Too Many Requests"));
        assert!(!is_retryable_selfpub_error("ERR:err_sp_not_auth"));
        assert!(!is_retryable_selfpub_error("title: Too short"));
    }

    #[test]
    fn build_editor_payload_blocks_validates_headers_paragraphs_images_and_fallbacks() {
        let mut uploaded = BTreeMap::new();
        uploaded.insert("img_ok".to_string(), "https://cdn.selfpub.ru/img1.jpg".to_string());
        uploaded.insert("img_rel".to_string(), "/media/editor/img1.jpg".to_string());

        let blocks = vec![
            PlannedBlock::Header {
                id: "h_empty".to_string(),
                level: 2,
                text: "  <br> &nbsp; ".to_string(),
            },
            PlannedBlock::Header {
                id: "h_ok".to_string(),
                level: 2,
                text: "<b>Глава 1</b><br>Начало".to_string(),
            },
            PlannedBlock::Paragraph {
                id: "p_empty".to_string(),
                text: "   &nbsp;  ".to_string(),
            },
            PlannedBlock::Paragraph {
                id: "p_rich".to_string(),
                text: r#"<b>Текст</b> и <span class="cdx-tooltip" data-tooltip="Заметка">1</span> и <a href="https://example.com">ссылка</a>"#.to_string(),
            },
            PlannedBlock::Image {
                id: "i_ok".to_string(),
                source_ref: "img_ok".to_string(),
                caption: String::new(),
            },
            PlannedBlock::Image {
                id: "i_rel".to_string(),
                source_ref: "img_rel".to_string(),
                caption: String::new(),
            },
            PlannedBlock::Image {
                id: "i_un_uploaded_local".to_string(),
                source_ref: "/api/book/b1/res/missing.jpg".to_string(),
                caption: String::new(),
            },
        ];

        let (b0, ch0, p0, img0) = build_editor_payload_blocks(None, &blocks, &uploaded, false, 0);
        assert_eq!(ch0, 1);
        assert_eq!(p0, 1);
        assert_eq!(img0, 2);
        assert_eq!(b0.len(), 4); // h_ok, p_rich, i_ok, i_rel (empty header/para & un-uploaded local path dropped)
        assert_eq!(b0[0].pointer("/data/text").and_then(|v| v.as_str()), Some("Глава 1 Начало"));
        assert!(b0[1].pointer("/data/text").and_then(|v| v.as_str()).unwrap().contains("cdx-tooltip"));
        assert_eq!(b0[2].pointer("/data/file/url").and_then(|v| v.as_str()), Some("https://cdn.selfpub.ru/img1.jpg"));
        assert_eq!(b0[3].pointer("/data/file/url").and_then(|v| v.as_str()), Some("/media/editor/img1.jpg"));

        // Fallback level 1 strips <span>/<a> while preserving <b>/<i>
        let (b1, _, _, img1) = build_editor_payload_blocks(None, &blocks, &uploaded, false, 1);
        let p1_text = b1[1].pointer("/data/text").and_then(|v| v.as_str()).unwrap();
        assert!(p1_text.contains("<b>Текст</b>"));
        assert!(!p1_text.contains("<span"));
        assert!(!p1_text.contains("<a "));
        assert!(p1_text.contains("ссылка"));
        assert_eq!(img1, 2);

        // Fallback level 2 strips all inline tags to clean XML plain text while keeping images
        let (b2, _, _, img2) = build_editor_payload_blocks(None, &blocks, &uploaded, false, 2);
        let p2_text = b2[1].pointer("/data/text").and_then(|v| v.as_str()).unwrap();
        assert!(!p2_text.contains('<'));
        assert!(p2_text.contains("Текст"));
        assert_eq!(img2, 2);
        assert_eq!(b2.len(), 4);
    }

    #[test]
    fn build_editor_payload_blocks_preserves_relative_server_image_urls_and_blocks_local_paths() {
        let mut uploaded = BTreeMap::new();
        uploaded.insert("rel_media".to_string(), "/media/editor/pic1.jpg".to_string());
        uploaded.insert("rel_bc".to_string(), " /books_content/images/pic2.jpg ".to_string());
        uploaded.insert("proto_rel".to_string(), "//cdn.selfpub.ru/pic3.jpg".to_string());
        uploaded.insert("abs_https".to_string(), "https://cdn.selfpub.ru/pic4.jpg".to_string());
        uploaded.insert("bad_js".to_string(), "javascript:alert(1)".to_string());
        uploaded.insert("bad_js_mixed".to_string(), "JavaScript:alert(1)".to_string());
        uploaded.insert("bad_data".to_string(), "data:image/png;base64,AAAA".to_string());
        uploaded.insert("bad_data_svg".to_string(), "DATA:image/svg+xml,<svg/>".to_string());
        uploaded.insert("bad_vbs".to_string(), "vbscript:msgbox(1)".to_string());
        uploaded.insert("bad_vbs_mixed".to_string(), "VBScript:foo".to_string());
        uploaded.insert("bad_file".to_string(), "file:///C:/secret.png".to_string());
        uploaded.insert("bad_blob".to_string(), "blob:https://example.com/1".to_string());
        uploaded.insert("bad_unc".to_string(), r"\\evil\share\a.png".to_string());
        uploaded.insert("bad_crlf".to_string(), "https://evil.com/a\r\nb".to_string());
        uploaded.insert("bad_ws".to_string(), "/media/has space.jpg".to_string());
        uploaded.insert("bad_ctrl".to_string(), "/media/a\nb.jpg".to_string());

        assert_eq!(resolve_editor_image_url("rel_media", &uploaded), Some("/media/editor/pic1.jpg"));
        assert_eq!(resolve_editor_image_url("rel_bc", &uploaded), Some("/books_content/images/pic2.jpg"));
        assert_eq!(resolve_editor_image_url("proto_rel", &uploaded), Some("//cdn.selfpub.ru/pic3.jpg"));
        assert_eq!(resolve_editor_image_url("abs_https", &uploaded), Some("https://cdn.selfpub.ru/pic4.jpg"));
        assert_eq!(resolve_editor_image_url("bad_js", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_js_mixed", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_data", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_data_svg", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_vbs", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_vbs_mixed", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_file", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_blob", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_unc", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_crlf", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_ws", &uploaded), None);
        assert_eq!(resolve_editor_image_url("bad_ctrl", &uploaded), None);

        // Un-uploaded refs: allow only http(s), strictly block local/relative/dangerous paths
        assert_eq!(resolve_editor_image_url("https://example.com/ok.jpg", &uploaded), Some("https://example.com/ok.jpg"));
        assert_eq!(resolve_editor_image_url("HTTPS://example.com/ok.jpg", &uploaded), Some("HTTPS://example.com/ok.jpg"));
        assert_eq!(resolve_editor_image_url("http://example.com/ok.jpg", &uploaded), Some("http://example.com/ok.jpg"));
        assert_eq!(resolve_editor_image_url("https://evil.com/a\r\nb", &uploaded), None);
        assert_eq!(resolve_editor_image_url(r"https://evil.com/a\b.jpg", &uploaded), None);
        assert_eq!(resolve_editor_image_url(r"\\evil\share\a.png", &uploaded), None);
        assert_eq!(resolve_editor_image_url("vbscript:msgbox(1)", &uploaded), None);
        assert_eq!(resolve_editor_image_url("file:///C:/secret.png", &uploaded), None);
        assert_eq!(resolve_editor_image_url("/api/book/b1/res/img.jpg", &uploaded), None);
        assert_eq!(resolve_editor_image_url("/media/not_uploaded.jpg", &uploaded), None);
        assert_eq!(resolve_editor_image_url("images/ch1.jpg", &uploaded), None);

        // Full 12-chapter x (1 L1 + 1 H2 + 60 P + 1 Img) with server-returned relative URLs
        let mut chapter_uploads = BTreeMap::new();
        for ch in 1..=12usize {
            chapter_uploads.insert(
                format!("/api/book/b1/res/ch{ch}.jpg"),
                format!("/media/editor/book42/ch{ch}.jpg"),
            );
        }
        let l1 = json!({
            "id": "l1_title",
            "type": "header",
            "data": { "text": "Книга", "level": 1 }
        });

        let mut total_blocks_all = 0usize;
        let mut total_chapters_all = 0usize;
        let mut total_paragraphs_all = 0usize;
        let mut total_images_all = 0usize;
        for ch in 1..=12usize {
            let mut ch_blocks = Vec::with_capacity(62);
            ch_blocks.push(PlannedBlock::Header {
                id: format!("h_{ch}"),
                level: 2,
                text: format!("Глава {ch}"),
            });
            for p in 1..=60usize {
                ch_blocks.push(PlannedBlock::Paragraph {
                    id: format!("p_{ch}_{p}"),
                    text: format!("Абзац {p} главы {ch}."),
                });
            }
            ch_blocks.push(PlannedBlock::Image {
                id: format!("img_{ch}"),
                source_ref: format!("/api/book/b1/res/ch{ch}.jpg"),
                caption: String::new(),
            });
            let (out, c, p, i) = build_editor_payload_blocks(Some(&l1), &ch_blocks, &chapter_uploads, false, 0);
            assert_eq!(out.len(), 63); // 1 L1 + 1 H2 + 60 P + 1 Img
            assert_eq!(c, 1);
            assert_eq!(p, 60);
            assert_eq!(i, 1);
            assert_eq!(
                out.last().and_then(|v| v.pointer("/data/file/url")).and_then(|v| v.as_str()),
                Some(format!("/media/editor/book42/ch{ch}.jpg").as_str())
            );
            total_blocks_all += out.len();
            total_chapters_all += c;
            total_paragraphs_all += p;
            total_images_all += i;
        }
        assert_eq!(total_blocks_all, 12 * 63);
        assert_eq!(total_chapters_all, 12);
        assert_eq!(total_paragraphs_all, 720);
        assert_eq!(total_images_all, 12);
    }

    #[test]
    fn count_verified_editor_blocks_counts_all_image_shapes_and_text_parity() {
        let shape_blocks = vec![
            json!({ "type": "image", "data": { "file": { "url": "/media/editor/1.jpg" } } }),
            json!({ "type": "image", "data": { "file": { "url": "https://cdn.selfpub.ru/2.jpg" } } }),
            json!({ "type": "image", "data": { "url": "/books_content/3.jpg" } }),
            json!({ "type": "picture", "data": { "src": "/media/4.jpg" } }),
            json!({ "type": "img", "data": { "file": "/media/5.jpg" } }),
            json!({ "type": "image", "data": { "file": { "url": "   " } } }),
        ];
        let (sc, sp, si) = count_verified_editor_blocks(&shape_blocks);
        assert_eq!(sc, 0);
        assert_eq!(sp, 0);
        assert_eq!(si, 5);

        let mut uploaded = BTreeMap::new();
        uploaded.insert("/api/book/b1/res/fig1.jpg".to_string(), "/media/editor/fig1.jpg".to_string());
        let planned = vec![
            PlannedBlock::Header {
                id: "h1".to_string(),
                level: 2,
                text: "Глава 1".to_string(),
            },
            PlannedBlock::Paragraph {
                id: "p1".to_string(),
                text: "Обычный абзац.".to_string(),
            },
            PlannedBlock::Epigraph {
                id: "e1".to_string(),
                main_text: "Текст эпиграфа.".to_string(),
                secondary_text: "Автор".to_string(),
            },
            PlannedBlock::Poem {
                id: "po1".to_string(),
                main_text: "Строка стиха<br>Вторая строка".to_string(),
                secondary_text: String::new(),
            },
            PlannedBlock::Quote {
                id: "q1".to_string(),
                main_text: "Цитата героя.".to_string(),
                secondary_text: "Дневник".to_string(),
            },
            PlannedBlock::Image {
                id: "i1".to_string(),
                source_ref: "/api/book/b1/res/fig1.jpg".to_string(),
                caption: String::new(),
            },
        ];

        let (payload, built_ch, built_p, built_img) =
            build_editor_payload_blocks(None, &planned, &uploaded, false, 0);
        let (ver_ch, ver_p, ver_img) = count_verified_editor_blocks(&payload);
        assert_eq!(built_ch, 1);
        assert_eq!(built_p, 4);
        assert_eq!(built_img, 1);
        assert_eq!((built_ch, built_p, built_img), (ver_ch, ver_p, ver_img));
    }

    #[test]
    fn should_use_chapter_draft_matches_selfpub_is_chapter_draft_rules() {
        assert!(should_use_chapter_draft(
            &json!({ "is_chapter_draft": true }),
            None,
            0
        ));
        assert!(!should_use_chapter_draft(
            &json!({ "is_chapter_draft": false, "is_draft_book": true }),
            None,
            5
        ));
        assert!(!should_use_chapter_draft(
            &json!({ "is_draft_book": true }),
            None,
            0
        ));
        assert!(should_use_chapter_draft(
            &json!({ "is_draft_book": true }),
            None,
            3
        ));
        assert!(!should_use_chapter_draft(
            &json!({ "is_chapter_draft": true }),
            Some(999),
            3
        ));
    }

    #[test]
    fn split_blocks_into_chapters_preserves_all_12_chapters_and_12_images() {
        let mut blocks = Vec::new();
        for ch in 1..=12usize {
            blocks.push(PlannedBlock::Header {
                id: format!("h_{ch}"),
                level: 2,
                text: format!("Глава {ch}"),
            });
            for p in 1..=5usize {
                blocks.push(PlannedBlock::Paragraph {
                    id: format!("p_{ch}_{p}"),
                    text: format!("Текст главы {ch}, абзац {p}"),
                });
            }
            blocks.push(PlannedBlock::Image {
                id: format!("img_{ch}"),
                source_ref: format!("/api/book/b1/res/ch{ch}.jpg"),
                caption: String::new(),
            });
            if ch == 2 {
                blocks.push(PlannedBlock::TrialEnd {
                    id: "trial_end".to_string(),
                });
            }
        }

        let groups = split_blocks_into_chapters(&blocks);
        assert_eq!(groups.len(), 12);
        for (idx, (title, g_blocks)) in groups.iter().enumerate() {
            let ch = idx + 1;
            assert_eq!(title, &format!("Глава {ch}"));
            assert!(g_blocks.iter().any(|b| matches!(b, PlannedBlock::Header { level: 2, .. })));
            assert_eq!(
                g_blocks.iter().filter(|b| matches!(b, PlannedBlock::Paragraph { .. })).count(),
                5
            );
            assert_eq!(
                g_blocks.iter().filter(|b| matches!(b, PlannedBlock::Image { source_ref, .. } if source_ref == &format!("/api/book/b1/res/ch{ch}.jpg"))).count(),
                1
            );
            assert!(!g_blocks.iter().any(|b| matches!(b, PlannedBlock::TrialEnd { .. })));
        }
    }

    #[test]
    fn account_default_author_matches_only_target_account_hash() {
        let synthetic_email = "reader-test@example.com";
        let digest = Sha256::digest(synthetic_email.as_bytes());
        let mut synthetic_hash = String::with_capacity(64);
        for byte in digest {
            use std::fmt::Write as _;
            let _ = write!(&mut synthetic_hash, "{byte:02x}");
        }

        assert_eq!(
            default_author_for_account_email_with_hash(None, &synthetic_hash),
            None
        );
        assert_eq!(
            default_author_for_account_email_with_hash(Some(""), &synthetic_hash),
            None
        );
        assert_eq!(
            default_author_for_account_email_with_hash(Some("   "), &synthetic_hash),
            None
        );
        assert_eq!(
            default_author_for_account_email_with_hash(Some("other@example.com"), &synthetic_hash),
            None
        );
        assert_eq!(
            default_author_for_account_email_with_hash(Some(synthetic_email), &synthetic_hash),
            Some(("Станислав", "Рубинов"))
        );
        assert_eq!(
            default_author_for_account_email_with_hash(
                Some("  Reader-Test@EXAMPLE.COM  "),
                &synthetic_hash
            ),
            Some(("Станислав", "Рубинов"))
        );
        assert_eq!(
            default_author_for_account_email_with_hash(
                Some("reader-test2@example.com"),
                &synthetic_hash
            ),
            None
        );
        assert_eq!(
            default_author_for_account_email_with_hash(Some(synthetic_email), "invalid"),
            None
        );

        assert!(default_author_for_account_email(Some("other@example.com")).is_none());
        assert!(default_author_for_account_email(None).is_none());
        assert!(default_author_for_account_email(Some("")).is_none());
        assert!(account_default_author("other@example.com").is_none());
        assert!(account_default_author("").is_none());
    }

    #[test]
    fn parse_author_role_type_id_supports_object_and_array_shapes() {
        assert_eq!(
            parse_author_role_type_id(&json!({ "result": { "author": { "id": 1 } } })),
            Some(1)
        );
        assert_eq!(
            parse_author_role_type_id(&json!({ "author": { "id": 3 } })),
            Some(3)
        );
        assert_eq!(
            parse_author_role_type_id(&json!({
                "result": [
                    { "id": 4, "slug": "illustrator" },
                    { "id": 7, "slug": "author" }
                ]
            })),
            Some(7)
        );
        assert_eq!(
            parse_author_role_type_id(&json!({
                "result": [
                    { "id": 8, "type_slug": "author" }
                ]
            })),
            Some(8)
        );
        assert_eq!(
            parse_author_role_type_id(&json!({
                "result": [
                    { "id": 9, "name": "Автор" }
                ]
            })),
            Some(9)
        );
        assert_eq!(
            parse_author_role_type_id(&json!({
                "result": [
                    { "id": 4, "slug": "illustrator", "name": "Иллюстратор" }
                ]
            })),
            None
        );
        let fallback_emps = vec![
            json!({ "id": 500, "type_id": 2, "slug": "author" }),
            json!({ "id": 501, "type_id": 3, "slug": "illustrator" }),
        ];
        assert_eq!(
            parse_author_type_id_from_employees(Some(&fallback_emps)),
            Some(2)
        );
    }

    #[test]
    fn find_matching_employee_id_and_merge_preserves_non_authors() {
        let flat_resp = json!({
            "result": [
                { "id": 10, "first_name": "Иван", "last_name": "Петров" },
                { "id": 42, "first_name": "  станислав ", "last_name": "РУБИНОВ" }
            ]
        });
        assert_eq!(
            find_matching_employee_id(&flat_resp, "Станислав", "Рубинов"),
            Some(42)
        );

        let paged_resp = json!({
            "result": {
                "results": [
                    { "employee_id": 77, "first_name": "Станислав", "last_name": "Рубинов" }
                ]
            }
        });
        assert_eq!(
            find_matching_employee_id(&paged_resp, "Станислав", "Рубинов"),
            Some(77)
        );

        // Merge into empty list
        let merged_empty = merge_author_into_employees(Some(&[]), 42, 1);
        assert_eq!(
            merged_empty,
            vec![json!({ "employee_id": 42, "type_id": 1 })]
        );

        // Replace old author while preserving illustrator & translator and deduplicating
        let existing = vec![
            json!({ "id": 10, "type_id": 1, "slug": "author", "first_name": "Профиль", "last_name": "Юзер" }),
            json!({ "id": 20, "type_id": 3, "slug": "illustrator" }),
            json!({ "employee_id": 20, "type_id": 3, "slug": "illustrator" }),
            json!({ "employee_id": 30, "type_id": 4, "type_slug": "translator" }),
            json!({ "employee_id": 11, "type_id": 99, "type_slug": "author" }),
        ];
        let merged = merge_author_into_employees(Some(&existing), 42, 1);
        assert_eq!(
            merged,
            vec![
                json!({ "employee_id": 42, "type_id": 1 }),
                json!({ "employee_id": 20, "type_id": 3 }),
                json!({ "employee_id": 30, "type_id": 4 }),
            ]
        );
    }

    #[test]
    fn verify_author_in_employees_detects_present_and_missing_author() {
        let present = vec![
            json!({ "id": 42, "type_id": 1, "slug": "author", "first_name": "Станислав", "last_name": "Рубинов" }),
            json!({ "id": 20, "type_id": 3, "slug": "illustrator", "first_name": "Анна", "last_name": "Художник" }),
        ];
        assert_eq!(
            verify_author_in_employees(Some(&present), "Станислав", "Рубинов"),
            (true, "Станислав Рубинов".to_string())
        );

        let present_no_slug = vec![json!({
            "employee_id": 42,
            "first_name": "  станислав",
            "last_name": "рубинов "
        })];
        assert_eq!(
            verify_author_in_employees(Some(&present_no_slug), "Станислав", "Рубинов"),
            (true, "Станислав Рубинов".to_string())
        );

        let wrong_role = vec![json!({
            "id": 42,
            "slug": "illustrator",
            "first_name": "Станислав",
            "last_name": "Рубинов"
        })];
        assert_eq!(
            verify_author_in_employees(Some(&wrong_role), "Станислав", "Рубинов"),
            (false, "Станислав Рубинов".to_string())
        );

        assert_eq!(
            verify_author_in_employees(None, "Станислав", "Рубинов"),
            (false, "-".to_string())
        );
        assert_eq!(
            verify_author_in_employees(Some(&[]), "Станислав", "Рубинов"),
            (false, "-".to_string())
        );

        let different_author = vec![json!({
            "id": 10,
            "type_id": 1,
            "type_slug": "author",
            "first_name": "Иван",
            "last_name": "Петров"
        })];
        assert_eq!(
            verify_author_in_employees(Some(&different_author), "Станислав", "Рубинов"),
            (false, "Иван Петров".to_string())
        );
    }

    #[test]
    fn chapterless_three_spine_story_keeps_body_and_never_duplicates_annotation() {
        let mut story_paras = Vec::new();
        for i in 1..=20 {
            story_paras.push(format!(
                "<p>В старой усадьбе Вересковый Ключ царил зловещий мрак и леденящий ужас (абзац {i}). Черное зеркало в коридоре отражало призрак без лица, шепот теней полз по холодным стенам склепа, страх сковывал дыхание, и мрачная мистика поглощала старый дом, где дедушка когда-то спрятал ключ и карту проклятой комнаты.</p>"
            ));
        }
        let story_html = format!(
            "<h1>Дом чёрного зеркала</h1><figure><img src=\"/api/book/b_mirror/res/OEBPS/mirror.jpg\"/></figure>{}",
            story_paras.join("")
        );
        let story_wc = formats::count_words(&formats::strip_html_tags(&story_html));
        assert!(story_wc >= 550, "expected >= 550 words, got {story_wc}");

        let ann_text = "Старая усадьба Вересковый Ключ хранит страшную тайну. Когда наследник находит черное зеркало, ночной ужас и призраки прошлого просыпаются в пустых комнатах.";
        let content = BookContent {
            book_id: "b_mirror".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Дом чёрного зеркала".to_string(),
            authors: vec!["Станислав Рубинов".to_string()],
            description: Some(ann_text.to_string()),
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Обложка".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<div class="cover-container"><img src="/api/book/b_mirror/res/OEBPS/cover.jpg"/></div>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "annotation".to_string(),
                    title: "Аннотация".to_string(),
                    href: "OEBPS/annotation.xhtml".to_string(),
                    html: format!("<section><h2>Аннотация</h2><p>{ann_text}</p></section>"),
                    word_count: 24,
                },
                BookChapter {
                    index: 2,
                    id: "story".to_string(),
                    title: "Дом чёрного зеркала".to_string(),
                    href: "OEBPS/story.xhtml".to_string(),
                    html: story_html,
                    word_count: story_wc,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 5,
            word_count: story_wc + 24,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };

        let opts = SelfPubPushOptions::default();
        let plan = build_editorjs_plan(&content, &opts);
        let preview = build_preview(&content, &opts);

        assert_eq!(plan.chapters.len(), 3);
        assert_eq!(plan.chapters.iter().filter(|c| c.is_cover).count(), 1);
        assert_eq!(plan.chapters.iter().filter(|c| c.is_annotation).count(), 1);

        assert!(plan.chapters[0].is_cover);
        assert_eq!(plan.chapters[0].title, "Обложка");
        assert!(plan.chapters[1].is_annotation);
        assert_eq!(plan.chapters[1].title, "Аннотация");

        // Chapter 2 is the real story body: selected, never labeled "Аннотация"
        assert!(!plan.chapters[2].is_cover);
        assert!(!plan.chapters[2].is_annotation);
        assert!(!plan.chapters[2].skipped_by_default);
        assert_ne!(plan.chapters[2].title, "Аннотация");
        assert_eq!(plan.chapters[2].title, "Дом чёрного зеркала");
        assert_eq!(preview.chapters[2].title, "Дом чёрного зеркала");

        assert_eq!(plan.total_chapters, 1);
        assert_eq!(plan.total_paragraphs, 20);
        assert_eq!(plan.total_images, 1);
        assert!(validate_editorjs_plan_non_empty(&plan).is_ok());

        let pushed_paras = plan
            .blocks
            .iter()
            .filter(|b| matches!(b, PlannedBlock::Paragraph { .. }))
            .count();
        assert_eq!(pushed_paras, 20);
        assert!(plan.blocks.iter().any(|b| matches!(b, PlannedBlock::Image { source_ref, .. } if source_ref.contains("mirror.jpg"))));

        // Age rating for atmospheric horror story must be 16+, never 6+
        let auto_meta = selfpub_meta::analyze_book(
            &content.title,
            content.description.as_deref(),
            &[],
            &content,
            selfpub_meta::bundled_genres(),
            true,
        );
        assert_eq!(auto_meta.age, 16, "Gothic horror must be 16+, got {}+ (genres: {:?})", auto_meta.age, auto_meta.genres);
        assert!(
            auto_meta.genres.iter().any(|g| [1906, 1907, 1114].contains(&g.id)),
            "Expected horror/mysticism/thriller genre, got {:?}",
            auto_meta.genres
        );
    }

    #[test]
    fn hard_safety_invariant_rescues_sole_non_cover_body_chapter() {
        let content = BookContent {
            book_id: "b_rescue".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Ночной смотритель".to_string(),
            authors: vec!["Автор".to_string()],
            description: None,
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Обложка".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<div><img src="/api/book/b_rescue/res/cover.jpg"/></div>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "front".to_string(),
                    title: "Аннотация".to_string(),
                    href: "OEBPS/copyright.xhtml".to_string(),
                    html: r#"<p>Единственный текст короткого рассказа внутри странного файла.</p><figure><img src="/api/book/b_rescue/res/scene.jpg"/></figure>"#.to_string(),
                    word_count: 10,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 1,
            word_count: 10,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };
        let plan = build_editorjs_plan(&content, &SelfPubPushOptions::default());
        assert_eq!(plan.total_chapters, 1);
        assert_eq!(plan.total_paragraphs, 1);
        assert_eq!(plan.total_images, 1);
        assert!(!plan.chapters[1].is_annotation);
        assert!(!plan.chapters[1].skipped_by_default);
        assert_eq!(plan.chapters[1].title, "Ночной смотритель");
        assert!(validate_editorjs_plan_non_empty(&plan).is_ok());
    }

    #[test]
    fn empty_plan_and_zero_verified_editor_blocks_fail_closed() {
        let content = BookContent {
            book_id: "b_empty".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Пустой черновик".to_string(),
            authors: vec!["Автор".to_string()],
            description: None,
            chapters: vec![BookChapter {
                index: 0,
                id: "cover".to_string(),
                title: "Обложка".to_string(),
                href: "OEBPS/cover.xhtml".to_string(),
                html: r#"<div class="cover-container"><img src="/api/book/b_empty/res/cover.jpg"/></div>"#.to_string(),
                word_count: 0,
            }],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 0,
            word_count: 0,
            drm_protected: false,
            warning: None,
            raw_url: None,
        };
        let plan = build_editorjs_plan(&content, &SelfPubPushOptions::default());
        assert!(plan.blocks.is_empty());
        assert_eq!(
            validate_editorjs_plan_non_empty(&plan).unwrap_err(),
            "ERR:err_sp_empty_content"
        );

        // User explicitly selecting zero chapters also fails closed
        let explicit_empty_opts = SelfPubPushOptions {
            selected_chapters: Some(vec![]),
            ..Default::default()
        };
        let content_with_text = BookContent {
            chapters: vec![BookChapter {
                index: 0,
                id: "ch1".to_string(),
                title: "Глава 1".to_string(),
                href: "ch1.xhtml".to_string(),
                html: "<p>Текст главы.</p>".to_string(),
                word_count: 2,
            }],
            ..content
        };
        let plan_empty_sel = build_editorjs_plan(&content_with_text, &explicit_empty_opts);
        assert_eq!(
            validate_editorjs_plan_non_empty(&plan_empty_sel).unwrap_err(),
            "ERR:err_sp_empty_content"
        );

        // Post-save verification NEVER marks empty or zero-readback pushes as ok
        let v_zero = build_editor_verify_items(0, 0, 0, 0, 0, 0, true);
        assert!(!v_zero[0].ok, "0 chapters / 0 paragraphs must NEVER be ok: true");

        let v_lost = build_editor_verify_items(1, 20, 1, 0, 0, 0, true);
        assert!(!v_lost[0].ok, "expected_paragraphs > 0 && verified_paragraphs == 0 must NEVER be ok: true");

        let v_ok = build_editor_verify_items(1, 20, 1, 20, 1, 1, true);
        assert!(v_ok.iter().all(|it| it.ok));
    }

    #[test]
    fn build_init_fb2_xml_is_valid_utf8_fb2_with_escaped_title_and_no_fake_author() {
        let xml = build_init_fb2_xml("Дом & <Зеркало> \"Тест\" '1'");
        assert!(xml.starts_with(r#"<?xml version="1.0" encoding="UTF-8"?>"#));
        assert!(!xml.contains(r#"encoding="utf8""#));
        assert!(xml.contains(r#"<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0""#));
        assert!(xml.contains("<book-title>Дом &amp; &lt;Зеркало&gt; &quot;Тест&quot; &apos;1&apos;</book-title>"));
        assert!(xml.contains("<lang>ru</lang>"));
        assert!(xml.contains("<title><p>Дом &amp; &lt;Зеркало&gt; &quot;Тест&quot; &apos;1&apos;</p></title>"));
        assert!(xml.contains("<section>\n   <p>&#160;</p>\n  </section>") || xml.contains("<p>&#160;</p>"));
        assert!(!xml.contains("<author"));

        let fallback_xml = build_init_fb2_xml("   \x00\x07  ");
        assert!(fallback_xml.contains("<book-title>Новая книга</book-title>"));
        assert!(fallback_xml.contains("<title><p>Новая книга</p></title>"));
        assert!(!fallback_xml.contains("<author"));

        let chap_xml = build_empty_chapter_fb2_xml();
        assert!(chap_xml.starts_with(r#"<?xml version="1.0" encoding="UTF-8"?>"#));
        assert!(!chap_xml.contains(r#"encoding="utf8""#));
        assert!(chap_xml.contains("<description>"));
        assert!(chap_xml.contains("</description>"));
        assert!(chap_xml.contains("<section>"));
        assert!(chap_xml.contains("<p></p>"));
        assert!(!chap_xml.contains("<book-title>"));
        assert!(!chap_xml.contains("<author"));
    }

    #[test]
    fn extract_l1_title_block_never_drops_empty_existing_l1_and_preserves_id() {
        let existing_empty_l1 = vec![
            json!({ "id": "SRV_L1_ID", "type": "header", "data": { "text": "", "level": 1 } }),
            json!({ "id": "P1", "type": "paragraph", "data": { "text": " " } }),
        ];
        let fixed = extract_l1_title_block(&existing_empty_l1, "Моя новая книга", false);
        assert_eq!(fixed.get("id").and_then(|v| v.as_str()), Some("SRV_L1_ID"));
        assert_eq!(fixed.pointer("/data/level").and_then(|v| v.as_u64()), Some(1));
        assert_eq!(fixed.pointer("/data/text").and_then(|v| v.as_str()), Some("Моя новая книга"));

        // Payload builder must NOT drop the recovered L1 block
        let (payload, _, _, _) = build_editor_payload_blocks(Some(&fixed), &[], &BTreeMap::new(), false, 0);
        assert_eq!(payload.len(), 1);
        assert_eq!(payload[0].get("id").and_then(|v| v.as_str()), Some("SRV_L1_ID"));
        assert_eq!(payload[0].pointer("/data/text").and_then(|v| v.as_str()), Some("Моя новая книга"));

        // Empty existing L1 + empty book_title falls back to "Без названия" preserving id
        let existing_nbsp_l1 = vec![
            json!({ "id": "SRV_L2_ID", "type": "header", "data": { "text": "  &nbsp; ", "level": 1 } }),
        ];
        let fallback = extract_l1_title_block(&existing_nbsp_l1, "   ", false);
        assert_eq!(fallback.get("id").and_then(|v| v.as_str()), Some("SRV_L2_ID"));
        assert_eq!(fallback.pointer("/data/text").and_then(|v| v.as_str()), Some("Без названия"));

        // update_title_block=true preserves server L1 id while updating text
        let existing_named = vec![
            json!({ "id": "SRV_L3_ID", "type": "header", "data": { "text": "Старое", "level": 1 } }),
        ];
        let updated = extract_l1_title_block(&existing_named, "Новое", true);
        assert_eq!(updated.get("id").and_then(|v| v.as_str()), Some("SRV_L3_ID"));
        assert_eq!(updated.pointer("/data/text").and_then(|v| v.as_str()), Some("Новое"));

        // update_title_block=false keeps non-empty existing text and id
        let kept = extract_l1_title_block(&existing_named, "Новое", false);
        assert_eq!(kept.get("id").and_then(|v| v.as_str()), Some("SRV_L3_ID"));
        assert_eq!(kept.pointer("/data/text").and_then(|v| v.as_str()), Some("Старое"));
    }

    #[test]
    fn retry_policy_matches_http_400_selfpub_backend_errors_and_preserves_formatting_on_early_retries() {
        let be = "selfpub_backend_errors: Ошибка при обновлении содержимого файла. Пожалуйста, попробуйте позже";
        // Attempts 0, 1, 2 keep fallback=0 (preserve rich formatting during transient locks)
        assert_eq!(decide_patch_retry(400, be, 0, 7, 0), (true, 0, false));
        assert_eq!(decide_patch_retry(400, be, 1, 7, 0), (true, 0, false));
        assert_eq!(decide_patch_retry(400, be, 2, 7, 0), (true, 0, false));
        // Escalates to fallback 1 -> 2 -> 3 on attempts 3, 4, 5
        assert_eq!(decide_patch_retry(400, be, 3, 7, 0), (true, 1, false));
        assert_eq!(decide_patch_retry(400, be, 4, 7, 1), (true, 2, false));
        assert_eq!(decide_patch_retry(400, be, 5, 7, 2), (true, 3, false));
        // Final attempt stops retrying
        assert_eq!(decide_patch_retry(400, be, 6, 7, 3), (false, 3, false));

        // 403 triggers CSRF refresh only
        assert_eq!(decide_patch_retry(403, "CSRF failed", 0, 7, 0), (true, 0, true));
        // 503 retries without CSRF refresh or fallback downgrade
        assert_eq!(decide_patch_retry(503, "Service Unavailable", 1, 7, 0), (true, 0, false));
        // Non-retryable validation error / 401 fails fast
        assert_eq!(decide_patch_retry(400, "title: Too short", 0, 7, 0), (false, 0, false));
        assert_eq!(decide_patch_retry(401, "ERR:err_sp_not_auth", 0, 7, 0), (false, 0, false));
    }

    #[test]
    fn create_draft_chapter_retry_classifier_retries_400_selfpub_backend_errors() {
        assert!(is_retryable_chapter_op_error(
            400,
            "selfpub_backend_errors: Ошибка при обновлении содержимого файла. Пожалуйста, попробуйте позже"
        ));
        assert!(is_retryable_chapter_op_error(
            200,
            "selfpub_backend_errors: Пожалуйста, попробуйте позже"
        ));
        assert!(is_retryable_chapter_op_error(403, "Forbidden"));
        assert!(is_retryable_chapter_op_error(429, "Too Many Requests"));
        assert!(is_retryable_chapter_op_error(500, "Internal Server Error"));
        assert!(is_retryable_chapter_op_error(502, "Bad Gateway"));
        assert!(is_retryable_chapter_op_error(503, "Service Unavailable"));
        assert!(is_retryable_chapter_op_error(504, "Gateway Timeout"));
        assert!(!is_retryable_chapter_op_error(400, "file: Unsupported format"));
        assert!(!is_retryable_chapter_op_error(401, "ERR:err_sp_not_auth"));
    }

    #[test]
    fn build_editor_payload_blocks_fallback_level_3_flattens_complex_blocks_and_blocks_external_urls() {
        let mut uploaded = BTreeMap::new();
        uploaded.insert("local_img".to_string(), "/media/editor/uploaded.jpg".to_string());

        let blocks = vec![
            PlannedBlock::Header {
                id: "h3_orphan".to_string(),
                level: 3,
                text: "Пролог".to_string(),
            },
            PlannedBlock::Header {
                id: "h2_main".to_string(),
                level: 2,
                text: "Глава 1".to_string(),
            },
            PlannedBlock::Header {
                id: "h3_sub".to_string(),
                level: 3,
                text: "Часть 1".to_string(),
            },
            PlannedBlock::Epigraph {
                id: "ep1".to_string(),
                main_text: "<i>Строка эпиграфа</i> &amp; тест".to_string(),
                secondary_text: "Автор".to_string(),
            },
            PlannedBlock::Poem {
                id: "pm1".to_string(),
                main_text: "Первая строка<br>Вторая строка".to_string(),
                secondary_text: String::new(),
            },
            PlannedBlock::Quote {
                id: "qt1".to_string(),
                main_text: "<b>Цитата</b>".to_string(),
                secondary_text: "Дневник".to_string(),
            },
            PlannedBlock::Image {
                id: "img_up".to_string(),
                source_ref: "local_img".to_string(),
                caption: String::new(),
            },
            PlannedBlock::Image {
                id: "img_sp".to_string(),
                source_ref: "https://cdn.selfpub.ru/already.jpg".to_string(),
                caption: String::new(),
            },
            PlannedBlock::Image {
                id: "img_ext".to_string(),
                source_ref: "https://external.example.com/hotlink.jpg".to_string(),
                caption: String::new(),
            },
        ];

        // Level 0 preserves complex block types, orphan H3, and external URL
        let (b0, ch0, p0, img0) = build_editor_payload_blocks(None, &blocks, &uploaded, false, 0);
        assert_eq!(ch0, 1);
        assert_eq!(p0, 3);
        assert_eq!(img0, 3);
        assert_eq!(b0[0].pointer("/data/level").and_then(|v| v.as_u64()), Some(3));
        assert!(b0.iter().any(|b| b.get("type").and_then(|v| v.as_str()) == Some("epigraph")));
        assert!(b0.iter().any(|b| b.get("type").and_then(|v| v.as_str()) == Some("poem")));
        assert!(b0.iter().any(|b| b.get("type").and_then(|v| v.as_str()) == Some("quote")));

        // Level 3 flattens Epigraph/Poem/Quote -> paragraph, promotes orphan H3 -> H2, strips external URL
        let (b3, ch3, p3, img3) = build_editor_payload_blocks(None, &blocks, &uploaded, false, 3);
        assert_eq!(ch3, 2); // promoted orphan h3 + h2_main
        assert_eq!(p3, 3);
        assert_eq!(img3, 2); // uploaded + SelfPub URL kept; external non-SelfPub URL stripped
        assert_eq!(b3[0].pointer("/data/level").and_then(|v| v.as_u64()), Some(2));
        assert_eq!(b3[1].pointer("/data/level").and_then(|v| v.as_u64()), Some(2));
        assert_eq!(b3[2].pointer("/data/level").and_then(|v| v.as_u64()), Some(3));
        assert!(!b3.iter().any(|b| matches!(
            b.get("type").and_then(|v| v.as_str()),
            Some("epigraph" | "poem" | "quote")
        )));
        for blk in b3.iter().filter(|b| b.get("type").and_then(|v| v.as_str()) == Some("paragraph")) {
            let txt = blk.pointer("/data/text").and_then(|v| v.as_str()).unwrap_or("");
            assert!(!txt.contains('<'), "level 3 paragraph must not contain HTML tags: {txt}");
        }
        assert!(b3.iter().any(|b| b.pointer("/data/file/url").and_then(|v| v.as_str()) == Some("/media/editor/uploaded.jpg")));
        assert!(b3.iter().any(|b| b.pointer("/data/file/url").and_then(|v| v.as_str()) == Some("https://cdn.selfpub.ru/already.jpg")));
        assert!(!b3.iter().any(|b| b.pointer("/data/file/url").and_then(|v| v.as_str()) == Some("https://external.example.com/hotlink.jpg")));
    }

    #[test]
    fn book_edit_status_distinguishes_transient_importing_from_permanent_locks() {
        let importing = parse_book_edit_status(
            10,
            &json!({ "title": "New", "book_status": "importing", "is_published": false }),
        );
        assert!(!importing.can_edit);
        assert_eq!(importing.lock_reason.as_deref(), Some("importing"));
        assert!(is_transient_import_lock(&importing));

        let moderation = parse_book_edit_status(
            11,
            &json!({ "title": "Mod", "book_status": "in_progress", "is_published": false }),
        );
        assert!(!moderation.can_edit);
        assert!(!is_transient_import_lock(&moderation));

        let postmod = parse_book_edit_status(
            12,
            &json!({ "title": "Post", "is_on_postmoderation": true, "is_published": true }),
        );
        assert!(!postmod.can_edit);
        assert!(!is_transient_import_lock(&postmod));

        let unpub = parse_book_edit_status(
            13,
            &json!({ "title": "Unpub", "book_status": "unpublishing", "is_published": false }),
        );
        assert!(!unpub.can_edit);
        assert!(!is_transient_import_lock(&unpub));

        let locked = parse_book_edit_status(
            14,
            &json!({ "title": "Locked", "book_status": "draft", "can_edit": false }),
        );
        assert!(!locked.can_edit);
        assert!(!is_transient_import_lock(&locked));

        let editable = parse_book_edit_status(
            15,
            &json!({ "title": "Ready", "book_status": "draft", "can_edit": true }),
        );
        assert!(editable.can_edit);
        assert!(!is_transient_import_lock(&editable));
    }

    #[test]
    fn adaptive_chapter_pacing_escalates_on_retries_and_decays_on_clean_chapters() {
        let mut cd = 650u64;
        // Clean chapter stays at floor 650ms
        cd = next_adaptive_chapter_cooldown(cd, 0);
        assert_eq!(cd, 650);
        // First retry jumps to 1800ms
        cd = next_adaptive_chapter_cooldown(cd, 1);
        assert_eq!(cd, 1800);
        // Repeated retries escalate up to 3000ms cap
        cd = next_adaptive_chapter_cooldown(cd, 2);
        assert_eq!(cd, 2400);
        cd = next_adaptive_chapter_cooldown(cd, 1);
        assert_eq!(cd, 3000);
        cd = next_adaptive_chapter_cooldown(cd, 3);
        assert_eq!(cd, 3000);
        // Clean chapters decay smoothly back down to 650ms floor
        cd = next_adaptive_chapter_cooldown(cd, 0);
        assert_eq!(cd, 2750);
        for _ in 0..20 {
            cd = next_adaptive_chapter_cooldown(cd, 0);
        }
        assert_eq!(cd, 650);
    }

    #[test]
    fn build_editor_payload_blocks_preserves_empty_server_l1_header_for_chapter_drafts() {
        let ch2_existing = vec![
            json!({ "id": "CH2_L1", "type": "header", "data": { "text": "", "level": 1 } }),
            json!({ "id": "OLD_P", "type": "paragraph", "data": { "text": "" } }),
        ];
        let l1_false = extract_chapter_l1_block(&ch2_existing, "Book Title", false).expect("must keep L1");
        let l1_true = extract_chapter_l1_block(&ch2_existing, "Book Title", true).expect("must keep empty L1");
        assert_eq!(l1_false.get("id").and_then(|v| v.as_str()), Some("CH2_L1"));
        assert_eq!(l1_false.pointer("/data/text").and_then(|v| v.as_str()), Some(""));
        assert_eq!(l1_true.get("id").and_then(|v| v.as_str()), Some("CH2_L1"));
        assert_eq!(l1_true.pointer("/data/text").and_then(|v| v.as_str()), Some(""));

        let blocks = vec![
            PlannedBlock::Header { id: "h2".to_string(), level: 2, text: "Глава 2".to_string() },
            PlannedBlock::Paragraph { id: "p1".to_string(), text: "Текст второй главы.".to_string() },
        ];
        for fb in 0..=3u8 {
            let (payload, ch_cnt, p_cnt, _) =
                build_editor_payload_blocks(Some(&l1_false), &blocks, &BTreeMap::new(), false, fb);
            assert_eq!(ch_cnt, 1);
            assert_eq!(p_cnt, 1);
            assert_eq!(payload.len(), 3, "fallback {fb} must retain empty server L1 block");
            assert_eq!(payload[0].get("id").and_then(|v| v.as_str()), Some("CH2_L1"));
            assert_eq!(payload[0].get("type").and_then(|v| v.as_str()), Some("header"));
            assert_eq!(payload[0].pointer("/data/level").and_then(|v| v.as_u64()), Some(1));
            assert_eq!(payload[0].pointer("/data/text").and_then(|v| v.as_str()), Some(""));
        }
    }

    #[test]
    fn chapter_and_book_file_status_helpers_classify_validating_invalid_and_converting() {
        assert!(is_chapter_status_validating("VALIDATING_FILE"));
        assert!(is_chapter_status_validating(" validating_file "));
        assert!(!is_chapter_status_validating("FILE_UPLOADED"));
        assert!(is_chapter_status_invalid("FILE_INVALID"));
        assert!(is_chapter_status_invalid("file_invalid"));
        assert!(!is_chapter_status_invalid("PUBLISHED"));

        assert_eq!(parse_book_file_converting_status(&json!({"result":{"status":"converting"}})), "CONVERTING");
        assert_eq!(parse_book_file_converting_status(&json!({"status":"ok"})), "OK");
        assert!(is_book_file_converting_pending("NEW"));
        assert!(is_book_file_converting_pending("CONVERTING"));
        assert!(is_book_file_converting_pending("VALIDATING_FILE"));
        assert!(is_book_file_converting_pending("IN_PROCESS"));
        assert!(!is_book_file_converting_pending("OK"));
        assert!(is_book_file_converting_failed("ERROR"));
        assert!(is_book_file_converting_failed("INVALID"));
        assert!(is_book_file_converting_failed("FILE_INVALID"));
        assert!(!is_book_file_converting_failed("OK"));
    }

    #[test]
    fn html_inline_to_fb2_xml_prevents_double_escaping_and_replaces_nbsp() {
        let rich = r#"<b>Жирный</b> и <i>курсив</i> &amp; &lt;тег&gt;&nbsp;&mdash; <span class="cdx-tooltip" data-tooltip="Примечание">1</span>"#;
        let xml_rich = html_inline_to_fb2_xml(rich, false);
        assert!(xml_rich.contains("<strong>Жирный</strong>"));
        assert!(xml_rich.contains("<emphasis>курсив</emphasis>"));
        assert!(!xml_rich.contains("&amp;amp;"));
        assert!(!xml_rich.contains("&nbsp;"));
        assert!(xml_rich.contains("&#160;"));
        assert!(!xml_rich.contains("<span"));
        assert!(xml_rich.contains("&amp;"));
        assert!(xml_rich.contains("&lt;тег&gt;"));

        let plain = html_inline_to_fb2_xml(r#"<b>A &amp; B</b> &lt;C&gt; &nbsp; &quot;D&quot;"#, true);
        assert_eq!(plain, "A &amp; B &lt;C&gt; &quot;D&quot;");
    }

    #[test]
    fn build_chapter_fb2_xml_generates_valid_fb2_with_xsd_order_inline_tags_and_binary_images() {
        let mut img_buf = image::RgbaImage::new(64, 64);
        for px in img_buf.pixels_mut() {
            *px = image::Rgba([40, 120, 200, 255]);
        }
        let mut png_bytes = Vec::new();
        image::DynamicImage::ImageRgba8(img_buf)
            .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
            .expect("encode sample png");
        let data_uri = format!("data:image/png;base64,{}", B64.encode(&png_bytes));
        let dummy_path = Path::new("synthetic_book.fb2");

        let blocks = vec![
            PlannedBlock::Epigraph {
                id: "ep1".to_string(),
                main_text: "<i>Эпиграф</i> &amp; тень".to_string(),
                secondary_text: "Автор".to_string(),
            },
            PlannedBlock::Header { id: "h2".to_string(), level: 2, text: "Глава 2 & <Мост>".to_string() },
            PlannedBlock::Header { id: "h3".to_string(), level: 3, text: "Подзаголовок".to_string() },
            PlannedBlock::Paragraph {
                id: "p1".to_string(),
                text: "<b>Привет</b>, &nbsp;мир &amp; \"тест\"!".to_string(),
            },
            PlannedBlock::Epigraph {
                id: "ep2".to_string(),
                main_text: "Второй эпиграф".to_string(),
                secondary_text: "Хроника".to_string(),
            },
            PlannedBlock::Poem {
                id: "pm1".to_string(),
                main_text: "Строка один<br>Строка два".to_string(),
                secondary_text: "Поэт".to_string(),
            },
            PlannedBlock::Image {
                id: "im1".to_string(),
                source_ref: data_uri,
                caption: String::new(),
            },
        ];

        let rich_xml = build_chapter_fb2_xml("Глава 2", &blocks, Some(dummy_path), "fb2", true, false);
        let title_pos = rich_xml.find("<title>").expect("title");
        let epi_pos = rich_xml.find("<epigraph>").expect("leading epigraph");
        let sub_pos = rich_xml.find("<subtitle>").expect("subtitle");
        let p_pos = rich_xml.find("<p><strong>Привет</strong>").expect("strong paragraph");
        let cite_pos = rich_xml.find("<cite>").expect("mid-chapter epigraph -> cite");
        let poem_pos = rich_xml.find("<poem>").expect("poem");
        let img_pos = rich_xml.find(r##"<image l:href="#img_0"/>"##).expect("image tag");
        let bin_pos = rich_xml.find(r#"<binary id="img_0" content-type="#).expect("binary image");
        assert!(title_pos < epi_pos && epi_pos < sub_pos && sub_pos < p_pos && p_pos < cite_pos && cite_pos < poem_pos && poem_pos < img_pos && img_pos < bin_pos);
        assert!(!rich_xml.contains("&nbsp;"));
        assert!(rich_xml.contains("&#160;"));

        let plain_xml = build_chapter_fb2_xml("Глава 2", &blocks, Some(dummy_path), "fb2", false, true);
        assert!(plain_xml.contains("<title><p>Глава 2 &amp; &lt;Мост&gt;</p></title>"));
        assert!(plain_xml.contains("<p>Привет, мир &amp; &quot;тест&quot;!</p>"));
        assert!(!plain_xml.contains("<epigraph>"));
        assert!(!plain_xml.contains("<poem>"));
        assert!(!plain_xml.contains("<binary"));
    }

    #[test]
    fn build_chapter_fb2_xml_parses_cleanly_with_quick_xml() {
        use quick_xml::events::Event;
        use quick_xml::Reader;

        let blocks = vec![
            PlannedBlock::Epigraph {
                id: "ep".to_string(),
                main_text: "Тишина &amp; <i>ночь</i>".to_string(),
                secondary_text: "Неизвестный".to_string(),
            },
            PlannedBlock::Header { id: "h2".to_string(), level: 2, text: "Глава 2".to_string() },
            PlannedBlock::Paragraph {
                id: "p1".to_string(),
                text: "<b>Абзац</b> &nbsp;с &lt;данными&gt; и \"кавычками\" '1'.".to_string(),
            },
            PlannedBlock::Poem {
                id: "pm".to_string(),
                main_text: "Первая<br>Вторая".to_string(),
                secondary_text: String::new(),
            },
            PlannedBlock::Quote {
                id: "q".to_string(),
                main_text: "Цитата <b>внутри</b>".to_string(),
                secondary_text: "Дневник".to_string(),
            },
        ];

        for plain_only in [false, true] {
            let xml = build_chapter_fb2_xml("Глава 2", &blocks, None, "fb2", false, plain_only);
            let mut reader = Reader::from_str(&xml);
            let mut stack: Vec<String> = Vec::new();
            let mut buf = Vec::new();
            loop {
                match reader.read_event_into(&mut buf) {
                    Ok(Event::Start(e)) => {
                        stack.push(String::from_utf8_lossy(e.name().as_ref()).to_string());
                    }
                    Ok(Event::End(e)) => {
                        let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                        assert_eq!(stack.pop().as_deref(), Some(name.as_str()), "unbalanced XML tag in plain_only={plain_only}: {xml}");
                    }
                    Ok(Event::Eof) => break,
                    Ok(_) => {}
                    Err(err) => panic!("quick_xml parse error (plain_only={plain_only}): {err}\n{xml}"),
                }
                buf.clear();
            }
            assert!(stack.is_empty(), "unclosed XML tags: {stack:?}");
        }
    }

    #[test]
    fn sanitize_selfpub_diag_text_redacts_secrets_and_diag_disabled_in_tests() {
        assert!(!selfpub_diag_enabled(), "diag log must be disabled under #[cfg(test)]");
        let raw = "user=author@example.com cookie=sessionid=abc123; csrf=xyz987 Authorization: Bearer secret.jwt.val token=tok_999";
        let safe = sanitize_selfpub_diag_text(raw);
        assert!(!safe.contains("author@example.com"));
        assert!(!safe.contains("abc123"));
        assert!(!safe.contains("xyz987"));
        assert!(!safe.contains("secret.jwt.val"));
        assert!(!safe.contains("tok_999"));
        assert!(safe.contains("[EMAIL]"));
        assert!(safe.contains("[REDACTED]"));

        // Negative cases from Team 106 P1-SEC-001
        let json_raw = r#"{"csrf":"q_csrf_1","token":"q_tok_2","sessionid":"q_sid_3","sp_session":"q_sp_4"}"#;
        let json_safe = sanitize_selfpub_diag_text(json_raw);
        for leak in ["q_csrf_1", "q_tok_2", "q_sid_3", "q_sp_4"] {
            assert!(!json_safe.contains(leak), "JSON leak {leak} in {json_safe}");
        }
        let quoted_attr = sanitize_selfpub_diag_text(r#"csrf="attr_csrf_val""#);
        assert!(!quoted_attr.contains("attr_csrf_val"), "quoted attr leak: {quoted_attr}");

        let multi_cookie = sanitize_selfpub_diag_text("Cookie: a=1; SP_SESSION=real_sp_secret_xyz");
        assert!(!multi_cookie.contains("real_sp_secret_xyz"), "multi-cookie leak: {multi_cookie}");

        let basic_auth = sanitize_selfpub_diag_text("Authorization: Basic dXNlcjpwYXNz");
        assert!(!basic_auth.contains("dXNlcjpwYXNz"), "basic auth leak: {basic_auth}");

        assert!(sanitize_selfpub_diag_text("a\u{2014}b").contains("a-b"));
        assert_eq!(sanitize_selfpub_diag_text(&"x".repeat(500)).chars().count(), 400);
    }

    #[test]
    fn build_chapter_file_patch_multipart_sends_only_file_never_name() {
        let xml = build_empty_chapter_fb2_xml();
        let boundary = "----StormUnitChapBoundary";
        let body = build_chapter_file_patch_multipart(boundary, "chapter_2.fb2", &xml);
        let text = String::from_utf8(body).expect("utf-8 multipart body");
        assert!(text.contains(
            "Content-Disposition: form-data; name=\"file\"; filename=\"chapter_2.fb2\""
        ));
        assert!(text.contains("Content-Type: text/xml"));
        assert!(text.contains(&xml));
        assert!(text.ends_with(&format!("--{boundary}--\r\n")));
        assert!(!text.contains("name=\"name\""));
        assert!(!text.contains("name=\"is_free\""));
        assert!(!text.contains("name=\"publication_date\""));
    }
}
