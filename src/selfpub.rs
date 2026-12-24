use std::collections::BTreeMap;
use std::io::Cursor;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chrono::Utc;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::GenericImageView;
use rand::Rng;
use regex::Regex;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, CONTENT_TYPE, COOKIE, ORIGIN, REFERER, SET_COOKIE, USER_AGENT};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::Semaphore;

use crate::formats;
use crate::models::{
    BookContent, SelfPubPreview, SelfPubPreviewChapter, SelfPubPushOptions, SelfPubPushResult,
    SelfPubRemoteBook, SelfPubStatus,
};
use crate::storage;

const SELFPUB_ORIGIN: &str = "https://selfpub.ru";
const MAX_IMAGE_BYTES: usize = 4_800_000;
const TARGET_IMG_W: u32 = 1280;
const TARGET_IMG_H: u32 = 720;
const EMPTY_FB2_XML: &str = r#"<?xml version="1.0" encoding="utf8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:xlink="http://www.w3.org/1999/xlink">
 <description>
 </description>
 <body>
  <section>
   <p></p>
  </section>
 </body>
</FictionBook>"#;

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
        let s = self.session.lock().unwrap();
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
            let s = self.session.lock().unwrap();
            serde_json::to_string(&*s).map_err(|e| e.to_string())?
        };
        storage::save_selfpub_session_raw(&raw)
    }

    fn absorb_cookies(&self, headers: &HeaderMap) {
        let mut s = self.session.lock().unwrap();
        for val in headers.get_all(SET_COOKIE).iter() {
            if let Ok(text) = val.to_str() {
                if let Some(pair) = text.split(';').next() {
                    if let Some((k, v)) = pair.split_once('=') {
                        let key = k.trim();
                        let value = v.trim();
                        if !key.is_empty() {
                            if value.is_empty() || text.to_ascii_lowercase().contains("max-age=0") {
                                s.cookies.remove(key);
                            } else {
                                s.cookies.insert(key.to_string(), value.to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    fn cookie_header_value(&self) -> String {
        let s = self.session.lock().unwrap();
        s.cookies
            .iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    fn csrf_token(&self) -> String {
        let s = self.session.lock().unwrap();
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
            let mut s = self.session.lock().unwrap();
            s.cookies.insert("csrftoken".to_string(), tok.to_string());
            return Ok(tok.to_string());
        }
        Ok(self.csrf_token())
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
            return Err(format!("HTTP {} - session is not authenticated", resp.status()));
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
            let mut s = self.session.lock().unwrap();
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
            return Err("Email and password are required".to_string());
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
            return Err("Cookie string is empty".to_string());
        }
        {
            let mut s = self.session.lock().unwrap();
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
                let mut s = self.session.lock().unwrap();
                s.cookies.clear();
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
            let mut s = self.session.lock().unwrap();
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
        let url = format!("{SELFPUB_ORIGIN}/api/books/my_books/texts/?state={st}");
        let resp = self
            .http
            .get(&url)
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/ebooks/?state={st}"), false, false))
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("Failed to fetch SelfPub books: {e}"))?;
        self.absorb_cookies(resp.headers());
        if !resp.status().is_success() {
            return Err(format!("SelfPub returned HTTP {}", resp.status()));
        }
        let json: Value = resp.json().await.map_err(|e| e.to_string())?;
        let arr = json
            .get("result")
            .and_then(|v| v.as_array())
            .or_else(|| json.as_array())
            .cloned()
            .unwrap_or_default();

        let mut books = Vec::new();
        for item in arr {
            let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
                continue;
            };
            let name = item
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Untitled")
                .to_string();
            let is_published = item
                .get("is_published")
                .and_then(|v| v.as_bool())
                .unwrap_or(st == "published");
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
            books.push(SelfPubRemoteBook {
                id,
                name,
                state: st.to_string(),
                is_published,
                is_chapter_draft,
                text_volume,
                cover_url,
                editor_url: format!("{SELFPUB_ORIGIN}/books/{id}/editor-concept/?"),
                master_url: format!("{SELFPUB_ORIGIN}/books/{id}"),
            });
        }
        Ok(books)
    }

    pub async fn create_book(&self, name: &str, is_draft: bool) -> Result<SelfPubTarget, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("Book title is required".to_string());
        }
        self.ensure_csrf().await?;
        let body = json!({
            "is_draft": is_draft,
            "name": trimmed,
            "is_free_fanfic": false,
        })
        .to_string();
        let resp = self
            .http
            .post(format!("{SELFPUB_ORIGIN}/api/books/my_books/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/new"), true, true))
            .body(body)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("Failed to create book: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("Create book HTTP {status}")));
        }
        let json: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let book_id = json
            .pointer("/result/id")
            .or_else(|| json.get("id"))
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "SelfPub create_book response missing book id".to_string())?;

        // Initialize empty FB2 manuscript so editor-concept is immediately ready
        let _ = self.init_empty_book_file(book_id, is_draft).await;

        Ok(SelfPubTarget {
            book_id,
            chapter_id: None,
            editor_url: format!("{SELFPUB_ORIGIN}/books/{book_id}/editor-concept/?"),
            master_url: format!("{SELFPUB_ORIGIN}/books/{book_id}"),
        })
    }

    pub async fn init_empty_book_file(&self, book_id: u64, is_draft: bool) -> Result<(), String> {
        self.ensure_csrf().await?;
        let boundary = format!("----StormReader{}", gen_block_id());
        let mut body = Vec::new();
        append_multipart_field(&mut body, &boundary, "is_draft", if is_draft { "true" } else { "false" });
        append_multipart_field(&mut body, &boundary, "file_name", &format!("book_{book_id}"));
        append_multipart_file(
            &mut body,
            &boundary,
            "content",
            "newbook.fb2",
            "text/xml",
            EMPTY_FB2_XML.as_bytes(),
        );
        body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());

        let mut h = self.build_headers(&format!("{SELFPUB_ORIGIN}/books/{book_id}"), false, true);
        if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
            h.insert(CONTENT_TYPE, ct);
        }
        let resp = self
            .http
            .put(format!("{SELFPUB_ORIGIN}/api/books/file/{book_id}/"))
            .headers(h)
            .body(body)
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("init_empty_book_file failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        if !resp.status().is_success() {
            return Err(format!("init_empty_book_file HTTP {}", resp.status()));
        }
        Ok(())
    }

    #[allow(dead_code)]
    pub async fn get_book_meta(&self, book_id: u64) -> Result<Value, String> {
        let resp = self
            .http
            .get(format!("{SELFPUB_ORIGIN}/api/books/master/meta/{book_id}/"))
            .headers(self.build_headers(&format!("{SELFPUB_ORIGIN}/books/{book_id}"), false, false))
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| format!("get_book_meta failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        if !resp.status().is_success() {
            return Err(format!("get_book_meta HTTP {}", resp.status()));
        }
        let json: Value = resp.json().await.map_err(|e| e.to_string())?;
        Ok(json.get("result").cloned().unwrap_or(json))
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

    async fn get_editor_blocks(&self, target: &SelfPubTarget) -> Result<Vec<Value>, String> {
        let url = match target.chapter_id {
            Some(cid) => format!("{SELFPUB_ORIGIN}/api/editor/{}/?chapterId={cid}", target.book_id),
            None => format!("{SELFPUB_ORIGIN}/api/editor/{}/", target.book_id),
        };
        let resp = self
            .http
            .get(&url)
            .headers(self.build_headers(&target.editor_url, false, false))
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("GET editor blocks failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("GET editor HTTP {status}")));
        }
        let json: Value = serde_json::from_str(&text).map_err(|e| format!("Editor JSON error: {e}"))?;
        Ok(json
            .get("result")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default())
    }

    async fn upload_image(&self, target: &SelfPubTarget, filename: &str, mime: &str, bytes: &[u8]) -> Result<String, String> {
        let boundary = format!("----StormImg{}", gen_block_id());
        let body = build_multipart_image(&boundary, filename, mime, bytes);
        let mut h = self.build_headers(&target.editor_url, false, true);
        if let Ok(ct) = HeaderValue::from_str(&format!("multipart/form-data; boundary={boundary}")) {
            h.insert(CONTENT_TYPE, ct);
        }
        let url = format!("{SELFPUB_ORIGIN}/api/books_content/images/{}/create_editor_image/", target.book_id);
        let resp = self
            .http
            .post(&url)
            .headers(h)
            .body(body)
            .timeout(Duration::from_secs(60))
            .send()
            .await
            .map_err(|e| format!("Image upload failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("Image upload HTTP {status}")));
        }
        let json: Value = serde_json::from_str(&text).map_err(|e| format!("Image response JSON error: {e}"))?;
        json.pointer("/file/url")
            .or_else(|| json.pointer("/result/file/url"))
            .or_else(|| json.get("url"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| "Image upload response missing file.url".to_string())
    }

    pub async fn push_book_to_editor<F>(
        &self,
        editor_url_input: &str,
        book_path: &Path,
        book_format: &str,
        content: &BookContent,
        opts: &SelfPubPushOptions,
        on_progress: F,
    ) -> Result<SelfPubPushResult, String>
    where
        F: Fn(String, usize, usize, String) + Send + Sync + 'static,
    {
        if !self.status().authenticated {
            return Err("Not authenticated in SelfPub (ЛитРес Авторы). Please sign in first.".to_string());
        }
        let target = parse_editor_url(editor_url_input)?;
        self.ensure_csrf().await?;

        on_progress("prepare".to_string(), 0, 1, "Reading existing editor state...".to_string());
        let mut existing_blocks = match self.get_editor_blocks(&target).await {
            Ok(b) => b,
            Err(_) if target.chapter_id.is_none() => {
                // If brand-new book has no initialized file yet, seed minimal FB2 and retry
                let _ = self.init_empty_book_file(target.book_id, false).await;
                self.get_editor_blocks(&target).await?
            }
            Err(e) => return Err(e),
        };

        // CRITICAL LEVEL-1 INVARIANT (verified from SelfPub editor-concept bundle)
        let title_l1_block = if target.chapter_id.is_none() {
            if let Some(first) = existing_blocks.first() {
                let is_l1 = first.get("type").and_then(|v| v.as_str()) == Some("header")
                    && first.pointer("/data/level").and_then(|v| v.as_u64()) == Some(1);
                if is_l1 && !opts.update_title_block {
                    Some(first.clone())
                } else {
                    Some(json!({
                        "id": gen_block_id(),
                        "type": "header",
                        "data": { "text": content.title.trim(), "level": 1 }
                    }))
                }
            } else {
                Some(json!({
                    "id": gen_block_id(),
                    "type": "header",
                    "data": { "text": content.title.trim(), "level": 1 }
                }))
            }
        } else {
            None
        };
        existing_blocks.clear();

        let plan = build_editorjs_plan(content, opts);
        let mut warnings = plan.warnings;

        // Collect unique image sources needing upload
        let mut image_refs: Vec<String> = Vec::new();
        for blk in &plan.blocks {
            if let PlannedBlock::Image { source_ref, .. } = blk {
                if !source_ref.starts_with("http://") && !source_ref.starts_with("https://") && !image_refs.contains(source_ref) {
                    image_refs.push(source_ref.clone());
                }
            }
        }

        let mut uploaded_urls: BTreeMap<String, String> = BTreeMap::new();
        let total_imgs = image_refs.len();
        if total_imgs > 0 {
            let sem = Arc::new(Semaphore::new(3));
            let progress_cb = Arc::new(on_progress);
            let done_counter = Arc::new(std::sync::atomic::AtomicUsize::new(0));
            let mut tasks = Vec::new();

            for src_ref in image_refs {
                let client = self.clone();
                let tgt = target.clone();
                let bp = book_path.to_path_buf();
                let fmt = book_format.to_string();
                let sem_c = Arc::clone(&sem);
                let cb = Arc::clone(&progress_cb);
                let dc = Arc::clone(&done_counter);

                tasks.push(tokio::spawn(async move {
                    let _permit = sem_c.acquire().await.ok()?;
                    let raw = resolve_image_bytes(&bp, &fmt, &src_ref);
                    let result = match raw {
                        Ok(Some((raw_bytes, _mime))) => match prepare_selfpub_image(&raw_bytes) {
                            Ok(Some((fname, out_mime, out_bytes))) => {
                                client.upload_image(&tgt, &fname, &out_mime, &out_bytes).await
                            }
                            Ok(None) => Err("skip_tiny".to_string()),
                            Err(e) => Err(e),
                        },
                        Ok(None) => Err(format!("Image not found: {src_ref}")),
                        Err(e) => Err(e),
                    };
                    let d = dc.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
                    cb("upload_images".to_string(), d, total_imgs, format!("Uploading illustration {d}/{total_imgs}"));
                    Some((src_ref, result))
                }));
            }

            let mut images_uploaded = 0usize;
            for t in tasks {
                if let Ok(Some((src_ref, res))) = t.await {
                    match res {
                        Ok(url) => {
                            uploaded_urls.insert(src_ref, url);
                            images_uploaded += 1;
                        }
                        Err(e) if e == "skip_tiny" => {}
                        Err(e) => warnings.push(format!("Skipped image: {e}")),
                    }
                }
            }
            // Assemble final Editor.js blocks array
            let mut final_blocks: Vec<Value> = Vec::with_capacity(plan.blocks.len() + 1);
            if let Some(l1) = title_l1_block {
                final_blocks.push(l1);
            }
            let mut paragraphs_count = 0usize;
            let mut chapters_count = 0usize;
            for blk in &plan.blocks {
                match blk {
                    PlannedBlock::Header { id, level, text } => {
                        if *level == 2 {
                            chapters_count += 1;
                        }
                        final_blocks.push(json!({ "id": id, "type": "header", "data": { "text": text, "level": level } }));
                    }
                    PlannedBlock::Paragraph { id, text } => {
                        paragraphs_count += 1;
                        final_blocks.push(json!({ "id": id, "type": "paragraph", "data": { "text": text } }));
                    }
                    PlannedBlock::Epigraph { id, main_text, secondary_text } => {
                        final_blocks.push(json!({ "id": id, "type": "epigraph", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                    }
                    PlannedBlock::Poem { id, main_text, secondary_text } => {
                        final_blocks.push(json!({ "id": id, "type": "poem", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                    }
                    PlannedBlock::Quote { id, main_text, secondary_text } => {
                        final_blocks.push(json!({ "id": id, "type": "quote", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                    }
                    PlannedBlock::Image { id, source_ref, .. } => {
                        let maybe_url = if source_ref.starts_with("http://") || source_ref.starts_with("https://") {
                            Some(source_ref.as_str())
                        } else {
                            uploaded_urls.get(source_ref).map(|s| s.as_str())
                        };
                        if let Some(url) = maybe_url {
                            final_blocks.push(json!({
                                "id": id,
                                "type": "image",
                                "data": {
                                    "file": { "url": url },
                                    "caption": "",
                                    "withBorder": false,
                                    "stretched": false,
                                    "withBackground": false
                                }
                            }));
                        }
                    }
                    PlannedBlock::TrialEnd { id } => {
                        if target.chapter_id.is_none() {
                            final_blocks.push(json!({ "id": id, "type": "trialFragmentEnd", "data": {} }));
                        }
                    }
                }
            }

            progress_cb("patch".to_string(), 1, 1, "Saving full book to SelfPub editor...".to_string());
            let patch_url = match target.chapter_id {
                Some(cid) => format!("{SELFPUB_ORIGIN}/api/editor/{}/?chapterId={cid}", target.book_id),
                None => format!("{SELFPUB_ORIGIN}/api/editor/{}/", target.book_id),
            };
            let body = json!({ "blocks": final_blocks }).to_string();
            let resp = self
                .http
                .patch(&patch_url)
                .headers(self.build_headers(&target.editor_url, true, true))
                .body(body)
                .timeout(Duration::from_secs(120))
                .send()
                .await
                .map_err(|e| format!("PATCH editor failed: {e}"))?;
            self.absorb_cookies(resp.headers());
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            if !status.is_success() {
                return Err(extract_api_errors(&text).unwrap_or_else(|| format!("PATCH editor HTTP {status}")));
            }
            if let Some(err) = extract_api_errors(&text) {
                return Err(err);
            }

            progress_cb("done".to_string(), 1, 1, "Book pushed to SelfPub editor!".to_string());
            return Ok(SelfPubPushResult {
                book_id: target.book_id,
                chapter_id: target.chapter_id,
                title: content.title.clone(),
                editor_url: target.editor_url,
                master_url: target.master_url,
                chapters_count,
                paragraphs_count,
                images_uploaded,
                total_blocks: final_blocks.len(),
                total_chars: plan.total_chars,
                warnings,
            });
        }

        // No images case
        let mut final_blocks: Vec<Value> = Vec::with_capacity(plan.blocks.len() + 1);
        if let Some(l1) = title_l1_block {
            final_blocks.push(l1);
        }
        let mut paragraphs_count = 0usize;
        let mut chapters_count = 0usize;
        for blk in &plan.blocks {
            match blk {
                PlannedBlock::Header { id, level, text } => {
                    if *level == 2 {
                        chapters_count += 1;
                    }
                    final_blocks.push(json!({ "id": id, "type": "header", "data": { "text": text, "level": level } }));
                }
                PlannedBlock::Paragraph { id, text } => {
                    paragraphs_count += 1;
                    final_blocks.push(json!({ "id": id, "type": "paragraph", "data": { "text": text } }));
                }
                PlannedBlock::Epigraph { id, main_text, secondary_text } => {
                    final_blocks.push(json!({ "id": id, "type": "epigraph", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                }
                PlannedBlock::Poem { id, main_text, secondary_text } => {
                    final_blocks.push(json!({ "id": id, "type": "poem", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                }
                PlannedBlock::Quote { id, main_text, secondary_text } => {
                    final_blocks.push(json!({ "id": id, "type": "quote", "data": { "mainText": main_text, "secondaryText": secondary_text } }));
                }
                PlannedBlock::TrialEnd { id } => {
                    if target.chapter_id.is_none() {
                        final_blocks.push(json!({ "id": id, "type": "trialFragmentEnd", "data": {} }));
                    }
                }
                PlannedBlock::Image { .. } => {}
            }
        }

        on_progress("patch".to_string(), 1, 1, "Saving full book to SelfPub editor...".to_string());
        let patch_url = match target.chapter_id {
            Some(cid) => format!("{SELFPUB_ORIGIN}/api/editor/{}/?chapterId={cid}", target.book_id),
            None => format!("{SELFPUB_ORIGIN}/api/editor/{}/", target.book_id),
        };
        let body = json!({ "blocks": final_blocks }).to_string();
        let resp = self
            .http
            .patch(&patch_url)
            .headers(self.build_headers(&target.editor_url, true, true))
            .body(body)
            .timeout(Duration::from_secs(120))
            .send()
            .await
            .map_err(|e| format!("PATCH editor failed: {e}"))?;
        self.absorb_cookies(resp.headers());
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(extract_api_errors(&text).unwrap_or_else(|| format!("PATCH editor HTTP {status}")));
        }
        if let Some(err) = extract_api_errors(&text) {
            return Err(err);
        }

        on_progress("done".to_string(), 1, 1, "Book pushed to SelfPub editor!".to_string());
        Ok(SelfPubPushResult {
            book_id: target.book_id,
            chapter_id: target.chapter_id,
            title: content.title.clone(),
            editor_url: target.editor_url,
            master_url: target.master_url,
            chapters_count,
            paragraphs_count,
            images_uploaded: 0,
            total_blocks: final_blocks.len(),
            total_chars: plan.total_chars,
            warnings,
        })
    }
}

pub fn parse_editor_url(input: &str) -> Result<SelfPubTarget, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Enter a SelfPub editor URL or book ID".to_string());
    }
    let re_id = Regex::new(r"(?i)(?:selfpub\.ru/(?:books(?:/new-master)?)/(\d+)|^(\d+)$)").unwrap();
    let cap = re_id
        .captures(trimmed)
        .ok_or_else(|| "Unrecognized SelfPub URL. Example: https://selfpub.ru/books/1241648/editor-concept/?".to_string())?;
    let id_str = cap.get(1).or_else(|| cap.get(2)).map(|m| m.as_str()).unwrap_or("");
    let book_id = id_str
        .parse::<u64>()
        .map_err(|_| "Invalid SelfPub book ID".to_string())?;
    let re_ch = Regex::new(r"(?i)[?&]chapterId=(\d+)").unwrap();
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

fn extract_api_errors(body: &str) -> Option<String> {
    let v: Value = serde_json::from_str(body).ok()?;
    let errs = v.get("errors")?.as_array()?;
    if errs.is_empty() {
        return None;
    }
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
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("; "))
    }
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

    let mut rgba_canvas = image::RgbaImage::from_pixel(TARGET_IMG_W, TARGET_IMG_H, image::Rgba([0, 0, 0, 0]));
    image::imageops::overlay(&mut rgba_canvas, &scaled.to_rgba8(), ox, oy);
    let mut png_bytes = Vec::new();
    image::DynamicImage::ImageRgba8(rgba_canvas)
        .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
        .map_err(|e| format!("PNG encode failed: {e}"))?;
    if png_bytes.len() <= MAX_IMAGE_BYTES {
        return Ok(Some(("illustration.png".to_string(), "image/png".to_string(), png_bytes)));
    }

    // Fallback when PNG exceeds 4.8 MB: composite onto clean white 1280x720 RGB JPEG
    let mut white_canvas = image::RgbaImage::from_pixel(TARGET_IMG_W, TARGET_IMG_H, image::Rgba([255, 255, 255, 255]));
    image::imageops::overlay(&mut white_canvas, &scaled.to_rgba8(), ox, oy);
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
    Err("Image exceeds SelfPub 5 MB limit even after compression".to_string())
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

fn normalize_text(s: &str, normalize_hyphens: bool) -> String {
    let mut out = s.replace('\u{00A0}', " ");
    if normalize_hyphens {
        out = out
            .replace('\u{2014}', "-")
            .replace('\u{2013}', "-")
            .replace('\u{2012}', "-")
            .replace('\u{2015}', "-");
    }
    out
}

fn sanitize_selfpub_inline(
    html: &str,
    footnotes: &BTreeMap<String, String>,
    include_footnotes: bool,
    normalize_hyphens: bool,
) -> String {
    let mut s = html.to_string();

    // Convert FB2 / DOCX footnote links into SelfPub cdx-tooltip spans
    let re_fn = Regex::new(
        r#"(?is)<a[^>]*data-footnote-id=["']([^"']+)["'][^>]*>(.*?)</a>"#,
    )
    .unwrap();
    s = re_fn
        .replace_all(&s, |c: &regex::Captures| {
            let fid = c[1].trim();
            let inner = formats::strip_html_tags(&c[2]).trim().to_string();
            if include_footnotes {
                if let Some(note) = footnotes.get(fid) {
                    let clean_note = normalize_text(note, normalize_hyphens)
                        .replace('"', "&quot;")
                        .replace('<', "&lt;")
                        .replace('>', "&gt;");
                    let label = if inner.is_empty() { "*" } else { &inner };
                    return format!(r#"<span class="cdx-tooltip" data-tooltip="{clean_note}">{label}</span>"#);
                }
            }
            if inner.is_empty() {
                String::new()
            } else {
                inner
            }
        })
        .into_owned();

    // Normalize <strong> -> <b>, <em> -> <i>, <del> -> <s>
    let re_strong_o = Regex::new(r"(?i)<strong\b[^>]*>").unwrap();
    let re_strong_c = Regex::new(r"(?i)</strong>").unwrap();
    let re_em_o = Regex::new(r"(?i)<em\b[^>]*>").unwrap();
    let re_em_c = Regex::new(r"(?i)</em>").unwrap();
    let re_del_o = Regex::new(r"(?i)<del\b[^>]*>").unwrap();
    let re_del_c = Regex::new(r"(?i)</del>").unwrap();
    s = re_strong_o.replace_all(&s, "<b>").into_owned();
    s = re_strong_c.replace_all(&s, "</b>").into_owned();
    s = re_em_o.replace_all(&s, "<i>").into_owned();
    s = re_em_c.replace_all(&s, "</i>").into_owned();
    s = re_del_o.replace_all(&s, "<s>").into_owned();
    s = re_del_c.replace_all(&s, "</s>").into_owned();

    // Strip disallowed HTML tags while keeping b, i, s, sub, sup, br, a, span.cdx-tooltip
    let re_tag = Regex::new(r#"(?is)<(/?)([a-z0-9]+)(\s[^>]*)?>"#).unwrap();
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
                        let re_h = Regex::new(r#"(?i)href\s*=\s*["'](https?://[^"']+)["']"#).unwrap();
                        if let Some(hc) = re_h.captures(attrs) {
                            format!(r#"<a href="{}">"#, &hc[1])
                        } else {
                            String::new()
                        }
                    }
                }
                "span" => {
                    if !closing.is_empty() {
                        if attrs.is_empty() { "</span>".to_string() } else { String::new() }
                    } else if attrs.contains("cdx-tooltip") {
                        format!("<span{attrs}>")
                    } else {
                        String::new()
                    }
                }
                _ => String::new(),
            }
        })
        .into_owned();

    // Remove orphan </span> left after stripped non-tooltip spans if unbalanced
    let open_spans = s.matches(r#"<span class="cdx-tooltip""#).count();
    let close_spans = s.matches("</span>").count();
    if close_spans > open_spans {
        let mut excess = close_spans - open_spans;
        while excess > 0 {
            if let Some(pos) = s.rfind("</span>") {
                s.replace_range(pos..pos + 7, "");
                excess -= 1;
            } else {
                break;
            }
        }
    }

    let s = normalize_text(&s, normalize_hyphens);
    // Collapse newlines/multiple spaces while preserving <br>
    let re_ws = Regex::new(r"[\r\n\t ]+").unwrap();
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
    let re = Regex::new(r"(?i)^(глава|пролог|эпилог|часть|книга|том|chapter|prologue|epilogue|part|[IVXLCDM]+\.\s|\d+\.\s)").unwrap();
    re.is_match(title.trim())
}

pub fn is_cover_chapter(href: &str, title: &str, html: &str, word_count: usize) -> bool {
    let hl = href.to_ascii_lowercase();
    let tl = title.trim().to_lowercase();
    let hlow = html.to_ascii_lowercase();
    if hl.contains("cover.") || hl.ends_with("/cover") || hl == "cover"
        || tl == "обложка" || tl == "cover"
        || hlow.contains(r#"epub:type="cover""#)
        || hlow.contains(r#"epub:type='cover'"#)
        || hlow.contains(r#"id="cover""#)
        || hlow.contains(r#"class="cover""#)
    {
        return true;
    }
    let has_img = hlow.contains("<img");
    if has_img && word_count <= 8 && !hlow.contains("<h2") && !hlow.contains("<h1") {
        return true;
    }
    false
}

pub fn is_annotation_chapter(href: &str, title: &str, html: &str, book_desc: Option<&str>) -> bool {
    let hl = href.to_ascii_lowercase();
    let hlow = html.to_ascii_lowercase();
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
    let re_ann_attr = Regex::new(r#"(?i)(?:epub:type\s*=\s*["']titlepage["']|(?:class|id)\s*=\s*["'][^"']*(?:title-page|titlepage|book-annotation|titlepage-annotation|annotation)[^"']*["'])"#).unwrap();
    if re_ann_attr.is_match(html) {
        return true;
    }
    let re_story_h = Regex::new(r"(?is)<h[1-6][^>]*>\s*(?:глава|пролог|эпилог|часть|chapter|prologue|epilogue|part)\b").unwrap();
    let re_ann_h = Regex::new(r"(?is)<h[1-6][^>]*>\s*(?:аннотация|annotation|о книге|синопсис)\s*:?\s*</h[1-6]>").unwrap();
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
    let re = Regex::new(&format!(r"(?is)<(/?){}\b[^>]*>", regex::escape(tag))).ok()?;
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
    let re_cont = Regex::new(
        r#"(?is)<(section|div)\b[^>]*(?:epub:type\s*=\s*["']titlepage["']|(?:class|id)\s*=\s*["'][^"']*(?:title-page|titlepage|book-annotation|titlepage-annotation|annotation)[^"']*["'])[^>]*>"#,
    )
    .unwrap();
    let max_open = ((work.len() as f64) * 0.40) as usize;
    if let Some(m) = re_cont.captures(&work) {
        let whole = m.get(0).unwrap();
        let tag = m.get(1).unwrap().as_str();
        if whole.start() <= max_open {
            if let Some(end_pos) = find_matching_close_tag(&work, whole.end(), tag) {
                let rest = work[end_pos..].to_string();
                if has_meaningful_content(&rest) {
                    work = rest;
                }
            }
        }
    }

    // 2. Strip inline heading/paragraph annotation block in opening region
    let re_tok = Regex::new(
        r#"(?is)<figure\b[^>]*>.*?</figure>|<hr\b[^>]*/?>|<(h[1-6]|p)\b[^>]*>(.*?)</(?:h[1-6]|p)>"#,
    )
    .unwrap();
    let toks: Vec<(usize, usize, String, String)> = re_tok
        .captures_iter(&work)
        .take(25)
        .map(|c| {
            let m = c.get(0).unwrap();
            let raw = m.as_str().to_string();
            let tag = if raw.to_ascii_lowercase().starts_with("<figure") {
                "figure".to_string()
            } else if raw.to_ascii_lowercase().starts_with("<hr") {
                "hr".to_string()
            } else {
                c.get(1).map(|x| x.as_str().to_ascii_lowercase()).unwrap_or_default()
            };
            let inner = c.get(2).map(|x| x.as_str().to_string()).unwrap_or_default();
            (m.start(), m.end(), tag, inner)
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

    // 3. Strip leading cover <figure>/<p> containing <img src="...cover..."> before first story text
    let re_lead_cover = Regex::new(r#"(?is)^\s*<(figure|p)\b[^>]*>\s*(?:<[^>]+>\s*)*<img[^>]+src=["'][^"']*cover[^"']*["'][^>]*>\s*(?:</[^>]+>\s*)*</(?:figure|p)>"#).unwrap();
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

    let re_block = Regex::new(
        r#"(?is)<figure\b[^>]*>(.*?)</figure>|<blockquote\b([^>]*)>(.*?)</blockquote>|<div\b[^>]*class=["'][^"']*fb2-poem[^"']*["'][^>]*>(.*?)</div>|<(h[1-6]|p|li)\b([^>]*)>(.*?)</(?:h[1-6]|p|li)>"#,
    )
    .unwrap();
    let re_img = Regex::new(r#"(?is)<img[^>]+src=["']([^"']+)["'][^>]*>"#).unwrap();

    // Detect chapter-level annotation cutoff within opening chapters (index <= 5)
    let mut last_annotation_idx: Option<usize> = None;
    let mut hit_story = false;
    for ch in &content.chapters {
        if ch.index > 5 {
            break;
        }
        let is_ann = is_annotation_chapter(&ch.href, &ch.title, &ch.html, content.description.as_deref());
        if is_ann && (!hit_story || is_explicit_annotation_title(&ch.title)) {
            last_annotation_idx = Some(ch.index);
        } else if is_story_chapter_title(&ch.title) && !is_ann {
            hit_story = true;
        }
    }
    // Never skip every chapter in the book
    if let Some(ann_idx) = last_annotation_idx {
        if ann_idx + 1 >= content.chapters.len() {
            last_annotation_idx = None;
        }
    }

    let mut total_chapters = 0usize;
    let mut total_paragraphs = 0usize;
    let mut total_images = 0usize;
    let mut total_chars = 0usize;
    let mut did_inline_trim = false;

    for ch in &content.chapters {
        let skipped_default = if content.chapters.len() <= 1 {
            false
        } else if let Some(ann_idx) = last_annotation_idx {
            ch.index <= ann_idx
        } else {
            is_frontmatter_chapter(&ch.href, &ch.title, &ch.html, ch.word_count)
        };
        let selected = match &opts.selected_chapters {
            Some(list) => list.contains(&ch.index),
            None => !(opts.skip_cover_and_titlepage && skipped_default),
        };

        let effective_html = if !skipped_default
            && opts.skip_cover_and_titlepage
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
                let re_line = Regex::new(r"(?is)<p[^>]*>(.*?)</p>").unwrap();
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
        let has_leading_header = ch_blocks
            .iter()
            .take(2)
            .take_while(|b| !matches!(b, PlannedBlock::Paragraph { .. }))
            .any(|b| matches!(b, PlannedBlock::Header { .. }));
        if !has_leading_header && !ch.title.trim().is_empty() && !skipped_default && !ch_blocks.is_empty() {
            let ht = normalize_text(ch.title.trim(), opts.normalize_hyphens);
            ch_chars += ht.chars().count();
            ch_blocks.insert(
                0,
                PlannedBlock::Header {
                    id: gen_block_id(),
                    level: 2,
                    text: ht,
                },
            );
        }

        preview_chapters.push(SelfPubPreviewChapter {
            index: ch.index,
            title: ch.title.clone(),
            paragraphs: ch_paras,
            images: ch_imgs,
            chars: ch_chars,
            skipped_by_default: skipped_default,
        });

        if selected && !ch_blocks.is_empty() {
            total_chapters += 1;
            total_paragraphs += ch_paras;
            total_images += ch_imgs;
            total_chars += ch_chars;
            blocks.extend(ch_blocks);
            if opts.insert_trial_end_after_chapter == Some(ch.index) {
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
        let t1 = parse_editor_url("https://selfpub.ru/books/1241648/editor-concept/?").unwrap();
        assert_eq!(t1.book_id, 1241648);
        assert_eq!(t1.chapter_id, None);
        assert_eq!(t1.master_url, "https://selfpub.ru/books/1241648");

        let t2 = parse_editor_url("https://selfpub.ru/books/1241648/editor-concept/?chapterId=777").unwrap();
        assert_eq!(t2.book_id, 1241648);
        assert_eq!(t2.chapter_id, Some(777));

        let t3 = parse_editor_url("1241648").unwrap();
        assert_eq!(t3.book_id, 1241648);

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
}
