use std::convert::Infallible;
use std::io::SeekFrom;
use std::net::SocketAddr;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path as AxumPath, Query, Request, State};
use axum::http::header::{
    ACCEPT_RANGES, CACHE_CONTROL, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, COOKIE, HOST, RANGE,
    SET_COOKIE,
};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use bytes::Bytes;
use futures_util::StreamExt;
use rand::Rng;
use serde::Deserialize;
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::sync::broadcast;

use crate::formats;
use crate::ipc::{handle_ipc, AppController, IpcMessage};
use crate::library::LibraryEngine;
use crate::models::UserEvent;
use crate::storage;

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const UI_INDEX_HTML: &str = include_str!("../ui/index.html");
const UI_HYPER_VELVET_CSS: &str = include_str!("../ui/storm_hyper_velvet.css");
const UI_STORM_PRISM_JS: &str = include_str!("../ui/storm_prism.js");
const UI_UNIFORM_ICON_GRID_JS: &str = include_str!("../ui/storm_uniform_icon_grid.js");
const UI_ASSET_ETAG: &str = concat!("W/\"sr-", env!("CARGO_PKG_VERSION"), "\"");

fn asset_matches_etag(headers: &axum::http::HeaderMap, etag: &str) -> bool {
    headers
        .get(axum::http::header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .map(|val| val.split(',').any(|t| t.trim() == etag || t.trim() == "*"))
        .unwrap_or(false)
}

fn serve_cached_text_asset(
    headers: &axum::http::HeaderMap,
    content_type: &'static str,
    body: &'static str,
) -> Response {
    if asset_matches_etag(headers, UI_ASSET_ETAG) {
        return (
            StatusCode::NOT_MODIFIED,
            [
                (axum::http::header::ETAG, UI_ASSET_ETAG),
                (CACHE_CONTROL, "public, max-age=3600, must-revalidate"),
            ],
        )
            .into_response();
    }
    (
        [
            (CONTENT_TYPE, content_type),
            (axum::http::header::ETAG, UI_ASSET_ETAG),
            (CACHE_CONTROL, "public, max-age=3600, must-revalidate"),
        ],
        body,
    )
        .into_response()
}
const UI_STYLES_CSS: &str = include_str!("../ui/styles.css");
const UI_I18N_JS: &str = include_str!("../ui/i18n.js");
const UI_GUIDE_JS: &str = include_str!("../ui/guide.js");
const UI_SOUNDSCAPE_JS: &str = include_str!("../ui/soundscape.js");
const UI_TTS_PROSODY_JS: &str = include_str!("../ui/tts_prosody.js");
const UI_TTS_ENGINE_JS: &str = include_str!("../ui/tts_engine.js");
const UI_TTS_WORKER_JS: &str = include_str!("../ui/tts_worker.js");
const UI_READER_JS: &str = include_str!("../ui/reader.js");
const UI_APP_JS: &str = include_str!("../ui/app.js");
const VENDOR_PDF_MJS: &[u8] = include_bytes!("../ui/vendor/pdf.min.mjs");
const VENDOR_PDF_WORKER_MJS: &[u8] = include_bytes!("../ui/vendor/pdf.worker.min.mjs");
const VENDOR_DJVU_JS: &[u8] = include_bytes!("../ui/vendor/djvu.js");
const VENDOR_THREE_MJS: &[u8] = include_bytes!("../ui/vendor/three.module.min.js");
const UI_SANCTUARY_AUDIO_JS: &str = include_str!("../ui/sanctuary_audio.js");
const UI_SANCTUARY_INTERIORS_JS: &str = include_str!("../ui/sanctuary_interiors.js");
const UI_SANCTUARY_SHELF_JS: &str = include_str!("../ui/sanctuary_shelf.js");
const UI_SANCTUARY_PETS_JS: &str = include_str!("../ui/sanctuary_pets.js");
const UI_SANCTUARY_PROPS_3D_JS: &str = include_str!("../ui/sanctuary_props_3d.js");
const UI_SANCTUARY_BOOK_JS: &str = include_str!("../ui/sanctuary_book.js");
const PARROT_MIC_WORKLET_JS: &str = r#"class StormParrotMicProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const inp = inputs && inputs[0] && inputs[0][0];
    if (inp && inp.length > 0) {
      const copy = new Float32Array(inp.length);
      copy.set(inp);
      this.port.postMessage(copy.buffer, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor("storm-parrot-mic", StormParrotMicProcessor);
"#;
const GUIDE_LIB_PNG: &[u8] = include_bytes!("../assets/guide/library.png");
const GUIDE_READER_PNG: &[u8] = include_bytes!("../assets/guide/reader.png");
const GUIDE_PUBLISH_PNG: &[u8] = include_bytes!("../assets/guide/publish.png");
const GUIDE_SETTINGS_PNG: &[u8] = include_bytes!("../assets/guide/settings.png");
const PAPER_NEWSPAPER_JPG: &[u8] = include_bytes!("../assets/papers/newspaper.jpg");
const PAPER_MAGAZINE_JPG: &[u8] = include_bytes!("../assets/papers/magazine.jpg");
const PAPER_PARCHMENT_JPG: &[u8] = include_bytes!("../assets/papers/parchment.jpg");
const PAPER_VINTAGE_JPG: &[u8] = include_bytes!("../assets/papers/vintage.jpg");
const PAPER_SAGE_JPG: &[u8] = include_bytes!("../assets/papers/sage.jpg");
const PAPER_SLATE_JPG: &[u8] = include_bytes!("../assets/papers/slate.jpg");
const PAPER_CRUMPLED_NEWSPAPER_JPG: &[u8] = include_bytes!("../assets/papers/crumpled_newspaper.jpg");
const PAPER_CRUMPLED_BOOK_JPG: &[u8] = include_bytes!("../assets/papers/crumpled_book.jpg");
const PAPER_CRUMPLED_MAGAZINE_JPG: &[u8] = include_bytes!("../assets/papers/crumpled_magazine.jpg");

const MAX_RANGE_CHUNK: u64 = 8 * 1024 * 1024;
const MAX_IMPORT_BYTES: u64 = 250 * 1024 * 1024;
const MAX_FONT_UPLOAD_BYTES: u64 = 15 * 1024 * 1024;
const INDEX_CSP: &str = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none';";

pub type EventCallback = Arc<dyn Fn(UserEvent) + Send + Sync>;

#[derive(Clone)]
pub struct WebState {
    pub library: LibraryEngine,
    pub on_event: Option<EventCallback>,
    pub ctrl: Arc<Mutex<Option<AppController>>>,
    pub events_tx: broadcast::Sender<String>,
    pub session_token: String,
    pub expected_host: String,
}

#[derive(Deserialize)]
struct SearchQuery {
    #[serde(default)]
    q: String,
}

#[derive(Deserialize)]
struct TokenQuery {
    #[serde(default)]
    token: String,
}

#[derive(Deserialize)]
struct ImportUploadQuery {
    #[serde(default)]
    name: String,
    #[serde(default)]
    open: String,
}

#[derive(Deserialize)]
struct SelfPubTagsQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    genres: String,
}

#[derive(Deserialize)]
struct FontUploadQuery {
    #[serde(default)]
    name: String,
}

#[derive(Deserialize)]
struct OpenArgBody {
    #[serde(default)]
    path: String,
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rng().fill(&mut bytes);
    let mut hex = String::with_capacity(64);
    for b in bytes {
        hex.push_str(&format!("{b:02x}"));
    }
    hex
}

fn ct_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn has_valid_header_token(headers: &HeaderMap, expected: &str) -> bool {
    if let Some(hv) = headers.get("x-storm-token").and_then(|v| v.to_str().ok()) {
        if ct_eq(hv.trim(), expected) {
            return true;
        }
    }
    false
}

fn has_valid_token(headers: &HeaderMap, expected: &str) -> bool {
    if has_valid_header_token(headers, expected) {
        return true;
    }
    if let Some(ck) = headers.get(COOKIE).and_then(|v| v.to_str().ok()) {
        for part in ck.split(';') {
            if let Some((k, v)) = part.trim().split_once('=') {
                if k.trim() == "storm_sid" && ct_eq(v.trim(), expected) {
                    return true;
                }
            }
        }
    }
    false
}

fn has_valid_query_token(raw_query: Option<&str>, expected: &str) -> bool {
    let Some(q) = raw_query else {
        return false;
    };
    for pair in q.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "token" && ct_eq(v.trim(), expected) {
                return true;
            }
        }
    }
    false
}

fn build_resp(status: StatusCode, headers: &[(&'static str, &str)], body: Body) -> Response {
    let mut b = Response::builder().status(status);
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    b.body(body)
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

async fn security_middleware(
    State(st): State<Arc<WebState>>,
    req: Request,
    next: Next,
) -> Response {
    let host_ok = req
        .headers()
        .get(HOST)
        .and_then(|v| v.to_str().ok())
        .map(|h| h.trim() == st.expected_host)
        .unwrap_or(false);
    if !host_ok {
        return StatusCode::FORBIDDEN.into_response();
    }

    let path = req.uri().path();
    if path.starts_with("/api/") {
        let is_mutating = !matches!(
            *req.method(),
            axum::http::Method::GET | axum::http::Method::HEAD | axum::http::Method::OPTIONS
        );
        let ok = if is_mutating {
            // Mutating POST/PUT/PATCH/DELETE endpoints strictly require X-Storm-Token header (anti-CSRF)
            has_valid_header_token(req.headers(), &st.session_token)
        } else {
            has_valid_token(req.headers(), &st.session_token)
                || (path == "/api/events"
                    && has_valid_query_token(req.uri().query(), &st.session_token))
        };
        if !ok {
            let cl = req
                .headers()
                .get(axum::http::header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<usize>().ok())
                .unwrap_or(0);
            if cl > 0 && cl <= 4096 {
                let _ = axum::body::to_bytes(req.into_body(), 4096).await;
            }
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }

    let mut resp = next.run(req).await;
    let h = resp.headers_mut();
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    h.insert("x-frame-options", HeaderValue::from_static("DENY"));
    h.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), geolocation=(), payment=(), usb=(), microphone=(self)"),
    );
    h.insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"),
    );
    resp
}

pub struct ServerHandle {
    pub port: u16,
    pub token: String,
    pub events_tx: broadcast::Sender<String>,
    pub ctrl_slot: Arc<Mutex<Option<AppController>>>,
    pub join: tokio::task::JoinHandle<()>,
}

pub async fn start_local_server(
    library: LibraryEngine,
    on_event: Option<EventCallback>,
) -> Result<ServerHandle, String> {
    start_local_server_on(library, on_event, 0).await
}

async fn start_local_server_on(
    library: LibraryEngine,
    on_event: Option<EventCallback>,
    bind_port: u16,
) -> Result<ServerHandle, String> {
    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], bind_port)))
        .await
        .map_err(|e| format!("Failed to bind local server: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let session_token = generate_session_token();
    let (events_tx, _) = broadcast::channel::<String>(128);
    let ctrl_slot = Arc::new(Mutex::new(None));
    let state = Arc::new(WebState {
        library,
        on_event,
        ctrl: Arc::clone(&ctrl_slot),
        events_tx: events_tx.clone(),
        session_token: session_token.clone(),
        expected_host: format!("127.0.0.1:{port}"),
    });

    let upload_routes = Router::new()
        .route("/api/import-upload", post(handle_import_upload))
        .route("/api/backup-upload", post(handle_backup_upload))
        .route("/api/fonts/upload", post(handle_font_upload))
        .layer(DefaultBodyLimit::disable());

    let standard_routes = Router::new()
        .route("/", get(serve_index))
        .route("/index.html", get(serve_index))
        .route("/fonts.css", get(serve_fonts_css))
        .route("/fonts/{file}", get(serve_embedded_font))
        .route("/assets/fonts/woff2/{file}", get(serve_embedded_font))
        .route("/storm_hyper_velvet.css", get(serve_hyper_velvet_css))
        .route("/storm_prism.js", get(serve_storm_prism_js))
        .route("/storm_uniform_icon_grid.js", get(serve_uniform_icon_grid_js))
        .route("/styles.css", get(serve_css))
        .route("/i18n.js", get(serve_i18n))
        .route("/guide.js", get(serve_guide_js))
        .route("/soundscape.js", get(serve_soundscape_js))
        .route("/tts_prosody.js", get(serve_tts_prosody_js))
        .route("/tts_engine.js", get(serve_tts_engine_js))
        .route("/tts_worker.js", get(serve_tts_worker_js))
        .route("/reader.js", get(serve_reader))
        .route("/app.js", get(serve_app))
        .route("/icon.png", get(serve_icon))
        .route("/favicon.ico", get(serve_icon))
        .route("/guide/library.png", get(serve_guide_lib))
        .route("/guide/reader.png", get(serve_guide_reader))
        .route("/guide/publish.png", get(serve_guide_publish))
        .route("/guide/settings.png", get(serve_guide_settings))
        .route("/papers/newspaper.jpg", get(serve_paper_newspaper))
        .route("/papers/magazine.jpg", get(serve_paper_magazine))
        .route("/papers/parchment.jpg", get(serve_paper_parchment))
        .route("/papers/vintage.jpg", get(serve_paper_vintage))
        .route("/papers/sage.jpg", get(serve_paper_sage))
        .route("/papers/slate.jpg", get(serve_paper_slate))
        .route("/papers/crumpled_newspaper.jpg", get(serve_paper_crumpled_newspaper))
        .route("/papers/crumpled_book.jpg", get(serve_paper_crumpled_book))
        .route("/papers/crumpled_magazine.jpg", get(serve_paper_crumpled_magazine))
        .route("/vendor/pdf.min.mjs", get(serve_pdf_mjs))
        .route("/vendor/pdf.worker.min.mjs", get(serve_pdf_worker_mjs))
        .route("/vendor/djvu.js", get(serve_djvu_js))
        .route("/vendor/three.module.min.js", get(serve_three_mjs))
        .route("/sanctuary_audio.js", get(serve_sanctuary_audio_js))
        .route("/sanctuary_interiors.js", get(serve_sanctuary_interiors_js))
        .route("/sanctuary_shelf.js", get(serve_sanctuary_shelf_js))
        .route("/sanctuary_pets.js", get(serve_sanctuary_pets_js))
        .route("/sanctuary_props_3d.js", get(serve_sanctuary_props_3d_js))
        .route("/sanctuary_book.js", get(serve_sanctuary_book_js))
        .route("/parrot_mic_worklet.js", get(serve_parrot_mic_worklet))
        .route("/sanctuary/tex/{file}", get(serve_sanctuary_tex))
        .route("/sanctuary/audio/{*file}", get(serve_sanctuary_audio))
        .route("/api/sanctuary/asset/{file}", get(serve_sanctuary_tex))
        .route("/api/ipc", post(handle_api_ipc))
        .route("/api/folders/sync", post(handle_folders_sync))
        .route("/api/events", get(handle_api_events))
        .route("/api/system-fonts", get(serve_system_fonts))
        .route("/api/fonts/{file}", get(serve_custom_font))
        .route("/api/selfpub/genres", get(serve_selfpub_genres))
        .route("/api/selfpub/tags", get(serve_selfpub_tags))
        .route("/api/tts/status", get(serve_tts_status))
        .route("/api/tts/runtime/{file}", get(serve_tts_runtime))
        .route("/api/tts/voices/{id}/{file}", get(serve_tts_voice_file))
        .route("/api/cover/{id}", get(serve_cover))
        .route("/api/cover-hd/{id}", get(serve_cover_hd))
        .route("/api/book/{id}/content", get(serve_book_content))
        .route("/api/book/{id}/res/{*path}", get(serve_book_resource))
        .route("/api/book/{id}/comic/{idx}", get(serve_comic_page))
        .route("/api/book/{id}/raw", get(serve_book_raw))
        .route("/api/book/{id}/cover-snapshot", post(upload_cover_snapshot))
        .route("/api/book/{id}/cover-upload", post(upload_cover_snapshot))
        .route("/api/book/{id}/search", get(search_book))
        .route("/api/book/{id}/sketches", get(serve_book_sketches).post(save_book_sketches_api))
        .route("/api/open-arg", post(handle_open_arg))
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024));

    let app = standard_routes
        .merge(upload_routes)
        .layer(middleware::from_fn_with_state(Arc::clone(&state), security_middleware))
        .with_state(state);

    let join = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    Ok(ServerHandle {
        port,
        token: session_token,
        events_tx,
        ctrl_slot,
        join,
    })
}

async fn handle_api_ipc(
    State(st): State<Arc<WebState>>,
    Json(msg): Json<IpcMessage>,
) -> Response {
    let maybe_ctrl = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let Some(ctrl) = maybe_ctrl else {
        return (StatusCode::SERVICE_UNAVAILABLE, Json(json!({ "error": "Controller not ready" })))
            .into_response();
    };
    handle_ipc(&ctrl, msg);
    Json(json!({ "ok": true })).into_response()
}

async fn handle_api_events(State(st): State<Arc<WebState>>) -> impl IntoResponse {
    let rx = st.events_tx.subscribe();
    let st_c = Arc::clone(&st);
    let stream = futures_util::stream::unfold((rx, st_c), |(mut rx, st)| async move {
        loop {
            match rx.recv().await {
                Ok(payload) => {
                    return Some((Ok::<Event, Infallible>(Event::default().data(payload)), (rx, st)));
                }
                Err(broadcast::error::RecvError::Lagged(_)) => {
                    // Resync client state when broadcast channel overflows
                    let maybe_ctrl = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone();
                    if let Some(ctrl) = maybe_ctrl {
                        let snap = ctrl.snapshot_payload();
                        if let Ok(val) = serde_json::to_value(&snap) {
                            let resync = json!({ "fn": "__stormOnState", "args": [val] }).to_string();
                            return Some((Ok::<Event, Infallible>(Event::default().data(resync)), (rx, st)));
                        }
                    }
                    continue;
                }
                Err(broadcast::error::RecvError::Closed) => return None,
            }
        }
    });
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)).text("ka"))
}

fn sanitize_upload_filename(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("book");
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(*c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.');
    if trimmed.is_empty() {
        "imported_book.epub".to_string()
    } else {
        trimmed.chars().take(160).collect()
    }
}

async fn stream_body_to_file(
    body: Body,
    dest: &Path,
    max_bytes: u64,
) -> Result<u64, String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| e.to_string())?;
    }
    static UPLOAD_PART_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let seq = UPLOAD_PART_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = dest.with_extension(format!("part.{}.{seq}", std::process::id()));
    let mut file = tokio::fs::File::create(&tmp)
        .await
        .map_err(|e| format!("Create upload failed: {e}"))?;
    let mut stream = body.into_data_stream();
    let mut written: u64 = 0;
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Upload stream failed: {e}"))?;
        written = written.saturating_add(chunk.len() as u64);
        if written > max_bytes {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err("Upload exceeds safety cap".to_string());
        }
        if file.write_all(&chunk).await.is_err() {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err("Upload write failed".to_string());
        }
    }
    let _ = file.flush().await;
    drop(file);
    tokio::fs::rename(&tmp, dest).await.map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
    Ok(written)
}

async fn handle_import_upload(
    State(st): State<Arc<WebState>>,
    Query(q): Query<ImportUploadQuery>,
    body: Body,
) -> Response {
    let fname = sanitize_upload_filename(&q.name);
    let dest = storage::books_dir().join(&fname);
    if let Err(e) = stream_body_to_file(body, &dest, MAX_IMPORT_BYTES).await {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response();
    }
    let open_first = q.open == "1" || q.open.eq_ignore_ascii_case("true");
    if let Some(ctrl) = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone() {
        ctrl.spawn_import_paths(vec![dest.clone()], open_first);
    }
    Json(json!({ "ok": true, "path": dest.to_string_lossy() })).into_response()
}

async fn handle_backup_upload(State(st): State<Arc<WebState>>, body: Body) -> Response {
    let tmp_zip = storage::data_dir().join(format!("restore_{}.zip", std::process::id()));
    if let Err(e) = stream_body_to_file(body, &tmp_zip, 128 * 1024 * 1024).await {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response();
    }
    let lib = st.library.clone();
    let tmp_c = tmp_zip.clone();
    let restored = tokio::task::spawn_blocking(move || {
        let res = storage::import_backup_zip(&tmp_c, &storage::data_dir());
        let _ = std::fs::remove_file(&tmp_c);
        res
    })
    .await;
    match restored {
        Ok(Ok(n)) => {
            lib.reload_from_disk();
            if let Some(ctrl) = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone() {
                ctrl.push_state();
                ctrl.toast_key("success", "toast_backup_restored", &n.to_string());
            }
            Json(json!({ "ok": true, "restored": n })).into_response()
        }
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))).into_response(),
    }
}

async fn serve_index(
    State(st): State<Arc<WebState>>,
    Query(q): Query<TokenQuery>,
    headers: HeaderMap,
) -> Response {
    let mut b = Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "text/html; charset=utf-8")
        .header("content-security-policy", INDEX_CSP)
        .header(CACHE_CONTROL, "no-store");
    if ct_eq(q.token.trim(), &st.session_token) || has_valid_token(&headers, &st.session_token) {
        let cookie = format!(
            "storm_sid={}; HttpOnly; SameSite=Strict; Path=/",
            st.session_token
        );
        b = b.header(SET_COOKIE, cookie);
    }
    b.body(Body::from(UI_INDEX_HTML))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

async fn serve_fonts_css() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "text/css; charset=utf-8"),
            (CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        crate::embedded_fonts::UI_FONTS_CSS,
    )
}
async fn serve_embedded_font(AxumPath(file): AxumPath<String>) -> Response {
    let key = format!("/fonts/{file}");
    if let Some(bytes) = crate::embedded_fonts::get_font(&key) {
        return (
            [
                (CONTENT_TYPE, "font/woff2"),
                (CACHE_CONTROL, "public, max-age=31536000, immutable"),
            ],
            bytes,
        )
            .into_response();
    }
    StatusCode::NOT_FOUND.into_response()
}
async fn serve_hyper_velvet_css(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "text/css; charset=utf-8", UI_HYPER_VELVET_CSS)
}
async fn serve_storm_prism_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_STORM_PRISM_JS)
}
async fn serve_uniform_icon_grid_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_UNIFORM_ICON_GRID_JS)
}
async fn serve_css(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "text/css; charset=utf-8", UI_STYLES_CSS)
}
async fn serve_i18n(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_I18N_JS)
}
async fn serve_guide_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_GUIDE_JS)
}
async fn serve_soundscape_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SOUNDSCAPE_JS)
}
async fn serve_tts_prosody_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_TTS_PROSODY_JS)
}
async fn serve_tts_engine_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_TTS_ENGINE_JS)
}
async fn serve_tts_worker_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_TTS_WORKER_JS)
}
async fn serve_three_mjs() -> Response {
    (
        [
            (CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        VENDOR_THREE_MJS,
    )
        .into_response()
}
async fn serve_sanctuary_audio_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_AUDIO_JS)
}
async fn serve_sanctuary_interiors_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_INTERIORS_JS)
}
async fn serve_sanctuary_shelf_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_SHELF_JS)
}
async fn serve_sanctuary_pets_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_PETS_JS)
}
async fn serve_sanctuary_props_3d_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_PROPS_3D_JS)
}
async fn serve_sanctuary_book_js(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_SANCTUARY_BOOK_JS)
}
async fn serve_parrot_mic_worklet() -> Response {
    (
        [
            (CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (CACHE_CONTROL, "no-cache"),
            (axum::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        PARROT_MIC_WORKLET_JS,
    )
        .into_response()
}
#[cfg(not(target_os = "android"))]
async fn serve_sanctuary_tex(AxumPath(file): AxumPath<String>) -> Response {
    let entry: Option<(&'static str, &'static [u8])> = match file.as_str() {
        "room_walnut.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_walnut.jpg"))),
        "room_walnut_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_walnut_nrm.jpg"))),
        "room_walnut_mask.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_walnut_mask.png"))),
        "room_walnut_fire.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_walnut_fire.png"))),
        "room_scandi.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_scandi.jpg"))),
        "room_scandi_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_scandi_nrm.jpg"))),
        "room_scandi_mask.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_scandi_mask.png"))),
        "room_scandi_fire.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_scandi_fire.png"))),
        "room_gothic.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_gothic.jpg"))),
        "room_gothic_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_gothic_nrm.jpg"))),
        "room_gothic_mask.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_gothic_mask.png"))),
        "room_gothic_fire.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_gothic_fire.png"))),
        "room_victorian.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_victorian.jpg"))),
        "room_victorian_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/room_victorian_nrm.jpg"))),
        "room_victorian_mask.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_victorian_mask.png"))),
        "room_victorian_fire.png" => Some(("image/png", include_bytes!("../assets/sanctuary/room_victorian_fire.png"))),
        "out_garden_day.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/out_garden_day.jpg"))),
        "out_forest_storm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/out_forest_storm.jpg"))),
        "out_winter_snow.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/out_winter_snow.jpg"))),
        "rooms_meta.json" => Some(("application/json; charset=utf-8", include_bytes!("../assets/sanctuary/rooms_meta.json"))),
        "leather_grain.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/leather_grain.jpg"))),
        "leather_grain_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/leather_grain_nrm.jpg"))),
        "linen_cloth.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/linen_cloth.jpg"))),
        "linen_cloth_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/linen_cloth_nrm.jpg"))),
        "study_env.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/study_env.jpg"))),
        "props_pets_meta.json" => Some(("application/json; charset=utf-8", include_bytes!("../assets/sanctuary/props_pets_meta.json"))),
        "surf_desk.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_desk.jpg"))),
        "surf_desk_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_desk_nrm.jpg"))),
        "surf_sidetable.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_sidetable.jpg"))),
        "surf_sidetable_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_sidetable_nrm.jpg"))),
        "surf_bed.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_bed.jpg"))),
        "surf_bed_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_bed_nrm.jpg"))),
        "surf_lap.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_lap.jpg"))),
        "surf_lap_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_lap_nrm.jpg"))),
        "surf_walnut_planks.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_walnut_planks.jpg"))),
        "surf_walnut_planks_nrm.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_walnut_planks_nrm.jpg"))),
        "surf_walnut_planks_rough.jpg" => Some(("image/jpeg", include_bytes!("../assets/sanctuary/surf_walnut_planks_rough.jpg"))),
        "prop_coffee.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_coffee.png"))),
        "prop_tea.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_tea.png"))),
        "prop_candle.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_candle.png"))),
        "prop_lampada.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_lampada.png"))),
        "prop_lamp.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_lamp.png"))),
        "prop_watch.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_watch.png"))),
        "prop_hourglass.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_hourglass.png"))),
        "prop_spectacles.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_spectacles.png"))),
        "prop_inkwell.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_inkwell.png"))),
        "prop_plant.png" => Some(("image/png", include_bytes!("../assets/sanctuary/prop_plant.png"))),
        "pet_cat_tabby_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_tabby_rest.png"))),
        "pet_cat_tabby_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_tabby_walk.png"))),
        "pet_cat_fluffy_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_fluffy_rest.png"))),
        "pet_cat_fluffy_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_fluffy_walk.png"))),
        "pet_cat_sleek_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sleek_rest.png"))),
        "pet_cat_sleek_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sleek_walk.png"))),
        "pet_dog_corgi_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_corgi_rest.png"))),
        "pet_dog_corgi_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_corgi_walk.png"))),
        "pet_dog_retriever_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_retriever_rest.png"))),
        "pet_dog_retriever_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_retriever_walk.png"))),
        "pet_dog_husky_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_husky_rest.png"))),
        "pet_dog_husky_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_husky_walk.png"))),
        "pet_dog_dachshund_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_dachshund_rest.png"))),
        "pet_dog_dachshund_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_dachshund_walk.png"))),
        "pet_dog_frenchie_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_frenchie_rest.png"))),
        "pet_dog_frenchie_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_frenchie_walk.png"))),
        "pet_cat_tabby_desk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_tabby_desk.png"))),
        "pet_cat_siberian_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_siberian_rest.png"))),
        "pet_cat_siberian_desk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_siberian_desk.png"))),
        "pet_cat_sib_maine_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sib_maine_rest.png"))),
        "pet_dog_poodle_rest.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_poodle_rest.png"))),
        "pet_dog_poodle_walk.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_poodle_walk.png"))),
        "pet_parrot_macaw_perch.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_parrot_macaw_perch.png"))),
        "pet_parrot_cockatiel_perch.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_parrot_cockatiel_perch.png"))),
        "pet_parrot_budgie_perch.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_parrot_budgie_perch.png"))),
        "pet_parrot_grey_perch.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_parrot_grey_perch.png"))),
        "pet_parrot_fly.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_parrot_fly.png"))),
        "pet_dog_poodle_blink.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_poodle_blink.png"))),
        "pet_cat_siberian_blink.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_siberian_blink.png"))),
        "pet_cat_sib_maine_blink.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sib_maine_blink.png"))),
        "pet_cat_tabby_blink.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_tabby_blink.png"))),
        "pet_dog_corgi_blink.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_corgi_blink.png"))),
        "pet_dog_poodle_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_poodle_tongue.png"))),
        "pet_dog_corgi_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_corgi_tongue.png"))),
        "pet_dog_retriever_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_retriever_tongue.png"))),
        "pet_dog_husky_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_husky_tongue.png"))),
        "pet_dog_dachshund_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_dachshund_tongue.png"))),
        "pet_dog_frenchie_tongue.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_dog_frenchie_tongue.png"))),
        "pet_cat_siberian_groom.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_siberian_groom.png"))),
        "pet_cat_sib_maine_groom.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sib_maine_groom.png"))),
        "pet_cat_tabby_groom.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_tabby_groom.png"))),
        "pet_cat_fluffy_groom.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_fluffy_groom.png"))),
        "pet_cat_sleek_groom.png" => Some(("image/png", include_bytes!("../assets/sanctuary/pet_cat_sleek_groom.png"))),
        "pet_cat_mainecoon_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_mainecoon_rest.webp"))),
        "pet_cat_british_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_british_rest.webp"))),
        "pet_cat_scottish_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_scottish_rest.webp"))),
        "pet_cat_ragdoll_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_ragdoll_rest.webp"))),
        "pet_cat_persian_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_persian_rest.webp"))),
        "pet_cat_russianblue_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_russianblue_rest.webp"))),
        "pet_cat_sphynx_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_sphynx_rest.webp"))),
        "pet_cat_black_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_black_rest.webp"))),
        "pet_cat_bengal_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_bengal_rest.webp"))),
        "pet_cat_calico_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_calico_rest.webp"))),
        "pet_dog_shiba_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_shiba_rest.webp"))),
        "pet_dog_pomeranian_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_pomeranian_rest.webp"))),
        "pet_dog_yorkie_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_yorkie_rest.webp"))),
        "pet_dog_labrador_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_labrador_rest.webp"))),
        "pet_dog_dalmatian_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_dalmatian_rest.webp"))),
        "pet_dog_shepherd_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_shepherd_rest.webp"))),
        "pet_dog_samoyed_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_samoyed_rest.webp"))),
        "pet_dog_beagle_rest.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_beagle_rest.webp"))),
        "pet_parrot_cockatoo_perch.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_cockatoo_perch.webp"))),
        "pet_parrot_lovebird_perch.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_lovebird_perch.webp"))),
        "pet_parrot_amazon_perch.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_amazon_perch.webp"))),
        "pet_parrot_lorikeet_perch.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_lorikeet_perch.webp"))),
        "pet_dog_beagle_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_beagle_walk.webp"))),
        "pet_dog_shiba_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_shiba_walk.webp"))),
        "pet_dog_pomeranian_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_pomeranian_walk.webp"))),
        "pet_dog_yorkie_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_yorkie_walk.webp"))),
        "pet_dog_labrador_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_labrador_walk.webp"))),
        "pet_dog_dalmatian_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_dalmatian_walk.webp"))),
        "pet_dog_shepherd_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_shepherd_walk.webp"))),
        "pet_dog_samoyed_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_dog_samoyed_walk.webp"))),
        "pet_cat_siberian_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_siberian_walk.webp"))),
        "pet_cat_sib_maine_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_sib_maine_walk.webp"))),
        "pet_cat_mainecoon_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_mainecoon_walk.webp"))),
        "pet_cat_british_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_british_walk.webp"))),
        "pet_cat_scottish_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_scottish_walk.webp"))),
        "pet_cat_persian_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_persian_walk.webp"))),
        "pet_cat_ragdoll_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_ragdoll_walk.webp"))),
        "pet_cat_russianblue_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_russianblue_walk.webp"))),
        "pet_cat_sphynx_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_sphynx_walk.webp"))),
        "pet_cat_black_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_black_walk.webp"))),
        "pet_cat_bengal_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_bengal_walk.webp"))),
        "pet_cat_calico_walk.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_cat_calico_walk.webp"))),
        "vista_walnut_study.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_walnut_study.webp"))),
        "vista_scandi_oak.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_scandi_oak.webp"))),
        "vista_gothic_castle.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_gothic_castle.webp"))),
        "vista_pine_cabin.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_pine_cabin.webp"))),
        "vista_victorian_velvet.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_victorian_velvet.webp"))),
        "vista_botanical_emerald.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_botanical_emerald.webp"))),
        "vista_ivory_loft.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_ivory_loft.webp"))),
        "vista_midnight_observatory.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_midnight_observatory.webp"))),
        "vista_autumn_manor.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_autumn_manor.webp"))),
        "vista_moonlit_salon.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_moonlit_salon.webp"))),
        "vista_japanese_zen.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_japanese_zen.webp"))),
        "vista_cozy_attic.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/vista_cozy_attic.webp"))),
        "pet_parrot_cockatoo_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_cockatoo_fly.webp"))),
        "pet_parrot_grey_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_grey_fly.webp"))),
        "pet_parrot_cockatiel_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_cockatiel_fly.webp"))),
        "pet_parrot_budgie_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_budgie_fly.webp"))),
        "pet_parrot_amazon_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_amazon_fly.webp"))),
        "pet_parrot_lovebird_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_lovebird_fly.webp"))),
        "pet_parrot_lorikeet_fly.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pet_parrot_lorikeet_fly.webp"))),
        "pbr_bookcase_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_bookcase_alb.webp"))),
        "pbr_bookcase_nrm.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_bookcase_nrm.webp"))),
        "pbr_bookcase_rgh.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_bookcase_rgh.webp"))),
        "pbr_duvet_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_duvet_alb.webp"))),
        "pbr_duvet_nrm.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_duvet_nrm.webp"))),
        "pbr_duvet_rgh.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_duvet_rgh.webp"))),
        "pbr_paintings_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_paintings_alb.webp"))),
        "pbr_pillow_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_pillow_alb.webp"))),
        "pbr_pillow_nrm.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_pillow_nrm.webp"))),
        "pbr_pillow_rgh.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_pillow_rgh.webp"))),
        "pbr_rug_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_rug_alb.webp"))),
        "pbr_rug_nrm.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_rug_nrm.webp"))),
        "pbr_rug_rgh.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_rug_rgh.webp"))),
        "pbr_stone_alb.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_stone_alb.webp"))),
        "pbr_stone_nrm.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_stone_nrm.webp"))),
        "pbr_stone_rgh.webp" => Some(("image/webp", include_bytes!("../assets/sanctuary/pbr_stone_rgh.webp"))),
        _ => None,
    };
    match entry {
        Some((mime, data)) => (
            [
                (CONTENT_TYPE, mime),
                (CACHE_CONTROL, "public, max-age=86400"),
                (axum::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            ],
            data,
        )
            .into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}
#[cfg(target_os = "android")]
async fn serve_sanctuary_tex(AxumPath(_file): AxumPath<String>) -> Response {
    StatusCode::NOT_FOUND.into_response()
}
#[cfg(not(target_os = "android"))]
async fn serve_sanctuary_audio(AxumPath(file): AxumPath<String>) -> Response {
    let key = file.trim_start_matches('/');
    let entry: Option<(&'static str, &'static [u8])> = match key {
        "voice_packs_manifest.json" => Some(("application/json; charset=utf-8", include_bytes!("../assets/sanctuary/audio/voice_packs_manifest.json"))),
        "cat_meow_bright_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_bright_01.ogg"))),
        "cat_meow_deep_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_deep_01.ogg"))),
        "cat_meow_play_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_play_01.ogg"))),
        "cat_meow_siamese_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_siamese_01.ogg"))),
        "cat_meow_soft_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_soft_01.ogg"))),
        "cat_meow_warm_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_warm_01.ogg"))),
        "cat_meow_warm_02.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_meow_warm_02.ogg"))),
        "cat_purr_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_purr_01.ogg"))),
        "cat_purr_02.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/cat_purr_02.ogg"))),
        "dog_bark_large_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_bark_large_01.ogg"))),
        "dog_bark_med_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_bark_med_01.ogg"))),
        "dog_bark_small_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_bark_small_01.ogg"))),
        "dog_bark_yip_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_bark_yip_01.ogg"))),
        "dog_howl_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_howl_01.ogg"))),
        "dog_talk_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/dog_talk_01.ogg"))),
        "parrot_amazon_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_amazon_01.ogg"))),
        "parrot_budgie_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_budgie_01.ogg"))),
        "parrot_cockatiel_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_cockatiel_01.ogg"))),
        "parrot_cockatoo_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_cockatoo_01.ogg"))),
        "parrot_grey_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_grey_01.ogg"))),
        "parrot_grey_02.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_grey_02.ogg"))),
        "parrot_lovebird_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_lovebird_01.ogg"))),
        "parrot_macaw_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_macaw_01.ogg"))),
        "parrot_ringneck_01.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_ringneck_01.ogg"))),
        "parrot_say_goodbook.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_goodbook.ogg"))),
        "parrot_say_hello.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_hello.ogg"))),
        "parrot_say_horoshiy.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_horoshiy.ogg"))),
        "parrot_say_kesha_durak.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_kesha_durak.ogg"))),
        "parrot_say_kniga.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_kniga.ogg"))),
        "parrot_say_krasavchik.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_krasavchik.ogg"))),
        "parrot_say_oreshek.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_oreshek.ogg"))),
        "parrot_say_poglad.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_poglad.ogg"))),
        "parrot_say_polly.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_polly.ogg"))),
        "parrot_say_pretty.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_pretty.ogg"))),
        "parrot_say_privet.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_privet.ogg"))),
        "parrot_say_umnitsa.ogg" => Some(("audio/ogg", include_bytes!("../assets/sanctuary/audio/parrot_say_umnitsa.ogg"))),
        _ => None,
    };
    match entry {
        Some((mime, data)) => (
            [
                (CONTENT_TYPE, mime),
                (CACHE_CONTROL, "public, max-age=31536000, immutable"),
                (axum::http::header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            ],
            data,
        )
            .into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}
#[cfg(target_os = "android")]
async fn serve_sanctuary_audio(AxumPath(_file): AxumPath<String>) -> Response {
    StatusCode::NOT_FOUND.into_response()
}
async fn serve_system_fonts() -> impl IntoResponse {
    let list = tokio::task::spawn_blocking(crate::fonts::list_all_fonts)
        .await
        .unwrap_or(crate::fonts::FontsListPayload {
            system: Vec::new(),
            custom: Vec::new(),
        });
    Json(list)
}
async fn serve_custom_font(AxumPath(file): AxumPath<String>) -> Response {
    let Some((path, mime)) = crate::fonts::custom_font_path(&file) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    stream_static_file(&path, mime, "public, max-age=86400").await
}
async fn handle_font_upload(
    State(st): State<Arc<WebState>>,
    Query(q): Query<FontUploadQuery>,
    body: Body,
) -> Response {
    let clean = crate::fonts::sanitize_font_filename(&q.name);
    let dest = crate::fonts::fonts_dir().join(&clean);
    if let Err(e) = stream_body_to_file(body, &dest, MAX_FONT_UPLOAD_BYTES).await {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response();
    }
    let list = tokio::task::spawn_blocking(crate::fonts::list_all_fonts)
        .await
        .unwrap_or(crate::fonts::FontsListPayload {
            system: Vec::new(),
            custom: Vec::new(),
        });
    if let Some(ctrl) = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone() {
        let lv = serde_json::to_value(&list).unwrap_or_else(|_| json!({}));
        ctrl.call_ui("__stormOnFontsUpdated", vec![lv]);
    }
    Json(list).into_response()
}
async fn serve_selfpub_genres() -> impl IntoResponse {
    Json(crate::selfpub_meta::bundled_genres())
}
async fn serve_selfpub_tags(
    State(st): State<Arc<WebState>>,
    Query(q): Query<SelfPubTagsQuery>,
) -> Response {
    let gids: Vec<u64> = q
        .genres
        .split(',')
        .filter_map(|s| s.trim().parse::<u64>().ok())
        .take(3)
        .collect();
    let maybe_ctrl = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some(ctrl) = maybe_ctrl {
        let sp = ctrl.selfpub.clone();
        if sp.status().authenticated {
            let hits = sp.search_tags(&q.q, &gids).await;
            return Json(hits).into_response();
        }
    }
    Json(crate::selfpub_meta::search_local_tags(&q.q, 60)).into_response()
}
async fn serve_tts_status() -> impl IntoResponse {
    Json(crate::tts::status_payload())
}
async fn serve_tts_runtime(AxumPath(file): AxumPath<String>) -> Response {
    let Some((path, mime)) = crate::tts::runtime_file_path(&file) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    stream_static_file(&path, mime, "public, max-age=86400").await
}
async fn serve_tts_voice_file(
    AxumPath((id, file)): AxumPath<(String, String)>,
) -> Response {
    let Some((path, mime)) = crate::tts::voice_file_path(&id, &file) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    stream_static_file(&path, mime, "public, max-age=86400").await
}
async fn stream_static_file(path: &Path, mime: &'static str, cache: &'static str) -> Response {
    let Ok(file) = tokio::fs::File::open(path).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let len = file.metadata().await.map(|m| m.len()).unwrap_or(0);
    let stream = futures_util::stream::unfold(file, |mut f| async move {
        let mut chunk = vec![0u8; 64 * 1024];
        match f.read(&mut chunk).await {
            Ok(0) | Err(_) => None,
            Ok(n) => {
                chunk.truncate(n);
                Some((Ok::<Bytes, std::io::Error>(Bytes::from(chunk)), f))
            }
        }
    });
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, mime)
        .header(CACHE_CONTROL, cache)
        .header(CONTENT_LENGTH, len.to_string())
        .body(Body::from_stream(stream))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}
async fn serve_reader(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_READER_JS)
}
async fn serve_app(headers: axum::http::HeaderMap) -> Response {
    serve_cached_text_asset(&headers, "application/javascript; charset=utf-8", UI_APP_JS)
}
async fn serve_icon() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png")], ICON_PNG_BYTES)
}
async fn serve_guide_lib() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png"), (CACHE_CONTROL, "public, max-age=86400")], GUIDE_LIB_PNG)
}
async fn serve_guide_reader() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png"), (CACHE_CONTROL, "public, max-age=86400")], GUIDE_READER_PNG)
}
async fn serve_guide_publish() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png"), (CACHE_CONTROL, "public, max-age=86400")], GUIDE_PUBLISH_PNG)
}
async fn serve_guide_settings() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png"), (CACHE_CONTROL, "public, max-age=86400")], GUIDE_SETTINGS_PNG)
}
async fn serve_paper_newspaper() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_NEWSPAPER_JPG)
}
async fn serve_paper_magazine() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_MAGAZINE_JPG)
}
async fn serve_paper_parchment() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_PARCHMENT_JPG)
}
async fn serve_paper_vintage() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_VINTAGE_JPG)
}
async fn serve_paper_sage() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_SAGE_JPG)
}
async fn serve_paper_slate() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_SLATE_JPG)
}
async fn serve_paper_crumpled_newspaper() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_CRUMPLED_NEWSPAPER_JPG)
}
async fn serve_paper_crumpled_book() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_CRUMPLED_BOOK_JPG)
}
async fn serve_paper_crumpled_magazine() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, "public, max-age=31536000, immutable")], PAPER_CRUMPLED_MAGAZINE_JPG)
}
async fn serve_pdf_mjs() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8"), (CACHE_CONTROL, "public, max-age=86400")],
        VENDOR_PDF_MJS,
    )
}
async fn serve_pdf_worker_mjs() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8"), (CACHE_CONTROL, "public, max-age=86400")],
        VENDOR_PDF_WORKER_MJS,
    )
}
async fn serve_djvu_js() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8"), (CACHE_CONTROL, "public, max-age=86400")],
        VENDOR_DJVU_JS,
    )
}

async fn serve_cover(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
) -> Response {
    let lib = st.library.clone();
    let res = tokio::task::spawn_blocking(move || lib.get_cover_cached(&id)).await;
    match res {
        Ok(Some((bytes, mime, etag))) => {
            if let Some(inm) = headers
                .get(axum::http::header::IF_NONE_MATCH)
                .and_then(|v| v.to_str().ok())
            {
                if inm.trim() == etag {
                    return Response::builder()
                        .status(StatusCode::NOT_MODIFIED)
                        .header(axum::http::header::ETAG, etag)
                        .header(CACHE_CONTROL, "public, max-age=3600")
                        .body(Body::empty())
                        .unwrap_or_else(|_| StatusCode::NOT_MODIFIED.into_response());
                }
            }
            Response::builder()
                .status(StatusCode::OK)
                .header(CONTENT_TYPE, mime)
                .header(axum::http::header::ETAG, etag)
                .header(CACHE_CONTROL, "public, max-age=3600")
                .body(Body::from(bytes))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

fn sniff_hd_cover_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else {
        "image/jpeg"
    }
}

async fn serve_cover_hd(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
) -> Response {
    let lib = st.library.clone();
    let res = tokio::task::spawn_blocking(move || {
        if let Some(book) = lib.get_book(&id) {
            let p = Path::new(&book.file_path);
            if p.exists() {
                if let Some(raw) = formats::extract_original_cover(p, &book.format) {
                    if raw.len() <= 10 * 1024 * 1024 {
                        let mime = sniff_hd_cover_mime(&raw);
                        return Some((Bytes::from(raw), mime.to_string()));
                    }
                }
            }
        }
        lib.get_cover_cached(&id).map(|(b, m, _)| (b, m.to_string()))
    })
    .await;
    match res {
        Ok(Some((bytes, mime))) => Response::builder()
            .status(StatusCode::OK)
            .header(CONTENT_TYPE, mime)
            .header(CACHE_CONTROL, "public, max-age=3600")
            .body(Body::from(bytes))
            .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response()),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn serve_book_content(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
) -> Response {
    if let Some(book) = st.library.get_book(&id) {
        if !Path::new(&book.file_path).exists() {
            let mut changed = false;
            let snap = st.library.write(|s| {
                if let Some(b) = s.books.iter_mut().find(|x| x.id == id) {
                    if !b.missing_file {
                        b.missing_file = true;
                        changed = true;
                    }
                }
                s.books.clone()
            });
            if changed && st.library.is_persist_enabled() {
                let _ = storage::save_books(&snap);
            }
            return build_resp(
                StatusCode::NOT_FOUND,
                &[
                    ("content-type", "text/plain; charset=utf-8"),
                    ("cache-control", "no-store"),
                ],
                Body::from("ERR:err_book_file_missing"),
            );
        }
    }
    let lib = st.library.clone();
    let res = tokio::task::spawn_blocking(move || lib.load_content_json_cached(&id)).await;
    match res {
        Ok(Ok(bytes)) => build_resp(
            StatusCode::OK,
            &[
                ("content-type", "application/json; charset=utf-8"),
                ("cache-control", "no-store"),
            ],
            Body::from(bytes),
        ),
        Ok(Err(err)) if err == "ERR:err_book_file_missing" => build_resp(
            StatusCode::NOT_FOUND,
            &[
                ("content-type", "text/plain; charset=utf-8"),
                ("cache-control", "no-store"),
            ],
            Body::from("ERR:err_book_file_missing"),
        ),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": err }))).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn serve_book_resource(
    State(st): State<Arc<WebState>>,
    AxumPath((id, res_path)): AxumPath<(String, String)>,
) -> Response {
    let Some(book) = st.library.get_book(&id) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let clean_path = res_path.trim_start_matches('/').to_string();
    let file_path = book.file_path.clone();
    let fmt = book.format.clone();
    let res = tokio::task::spawn_blocking(move || {
        formats::load_resource(Path::new(&file_path), &fmt, &clean_path)
    })
    .await;
    match res {
        Ok(Some((mime, bytes))) => {
            if mime == "image/svg+xml" {
                let raw = String::from_utf8_lossy(&bytes);
                let safe = formats::sanitize_svg(&raw);
                return build_resp(
                    StatusCode::OK,
                    &[
                        ("content-type", "image/svg+xml; charset=utf-8"),
                        (
                            "content-security-policy",
                            "default-src 'none'; style-src 'unsafe-inline'; sandbox",
                        ),
                        ("cache-control", "public, max-age=3600"),
                    ],
                    Body::from(safe),
                );
            }
            build_resp(
                StatusCode::OK,
                &[("content-type", &mime), ("cache-control", "public, max-age=3600")],
                Body::from(bytes),
            )
        }
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn serve_comic_page(
    State(st): State<Arc<WebState>>,
    AxumPath((id, idx)): AxumPath<(String, usize)>,
) -> Response {
    let Some(book) = st.library.get_book(&id) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let file_path = book.file_path.clone();
    let res = tokio::task::spawn_blocking(move || {
        formats::comic::load_comic_page(Path::new(&file_path), idx)
    })
    .await;
    match res {
        Ok(Some((mime, bytes))) => build_resp(
            StatusCode::OK,
            &[("content-type", &mime), ("cache-control", "public, max-age=3600")],
            Body::from(bytes),
        ),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn serve_book_raw(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
    headers: HeaderMap,
) -> Response {
    let Some(book) = st.library.get_book(&id) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(mut file) = tokio::fs::File::open(&book.file_path).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(meta) = file.metadata().await else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let total = meta.len();
    let mime = match book.format.as_str() {
        "pdf" => "application/pdf",
        "djvu" => "image/vnd.djvu",
        _ => "application/octet-stream",
    };

    if let Some(range_val) = headers.get(RANGE).and_then(|v| v.to_str().ok()) {
        if let Some(spec) = range_val.strip_prefix("bytes=") {
            let mut it = spec.split('-');
            let start_str = it.next().unwrap_or("").trim();
            let end_str = it.next().unwrap_or("").trim();
            let start = match start_str.parse::<u64>() {
                Ok(v) => v,
                Err(_) => {
                    return Response::builder()
                        .status(StatusCode::RANGE_NOT_SATISFIABLE)
                        .header(CONTENT_RANGE, format!("bytes */{total}"))
                        .body(Body::empty())
                        .unwrap_or_else(|_| StatusCode::RANGE_NOT_SATISFIABLE.into_response());
                }
            };
            if total == 0 || start >= total {
                return Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(CONTENT_RANGE, format!("bytes */{total}"))
                    .body(Body::empty())
                    .unwrap_or_else(|_| StatusCode::RANGE_NOT_SATISFIABLE.into_response());
            }
            let raw_end = if end_str.is_empty() {
                start.saturating_add(1024 * 1024 - 1)
            } else {
                match end_str.parse::<u64>() {
                    Ok(v) => v,
                    Err(_) => return StatusCode::RANGE_NOT_SATISFIABLE.into_response(),
                }
            };
            if raw_end < start {
                return Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(CONTENT_RANGE, format!("bytes */{total}"))
                    .body(Body::empty())
                    .unwrap_or_else(|_| StatusCode::RANGE_NOT_SATISFIABLE.into_response());
            }
            let end = raw_end
                .min(total.saturating_sub(1))
                .min(start.saturating_add(MAX_RANGE_CHUNK - 1));
            let len = end.saturating_sub(start).saturating_add(1);
            let mut buf = vec![0u8; len as usize];
            if file.seek(SeekFrom::Start(start)).await.is_err()
                || file.read_exact(&mut buf).await.is_err()
            {
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            }
            return Response::builder()
                .status(StatusCode::PARTIAL_CONTENT)
                .header(CONTENT_TYPE, mime)
                .header(ACCEPT_RANGES, "bytes")
                .header(CONTENT_RANGE, format!("bytes {start}-{end}/{total}"))
                .header(CONTENT_LENGTH, len.to_string())
                .body(Body::from(buf))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response());
        }
    }

    let stream = futures_util::stream::unfold(file, |mut f| async move {
        let mut chunk = vec![0u8; 64 * 1024];
        match f.read(&mut chunk).await {
            Ok(0) | Err(_) => None,
            Ok(n) => {
                chunk.truncate(n);
                Some((Ok::<Bytes, std::io::Error>(Bytes::from(chunk)), f))
            }
        }
    });
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, mime)
        .header(ACCEPT_RANGES, "bytes")
        .header(CONTENT_LENGTH, total.to_string())
        .body(Body::from_stream(stream))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

async fn upload_cover_snapshot(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
    body: Bytes,
) -> Response {
    if body.is_empty() {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let lib = st.library.clone();
    let res = tokio::task::spawn_blocking(move || {
        if lib.is_persist_enabled() {
            storage::save_cover_thumbnail(&id, &body)?;
        }
        lib.set_book_has_cover(&id, true);
        Ok::<(), String>(())
    })
    .await;
    match res {
        Ok(Ok(())) => Json(json!({ "ok": true })).into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn serve_book_sketches(AxumPath(id): AxumPath<String>) -> Response {
    let raw = tokio::task::spawn_blocking(move || storage::load_book_sketches(&id))
        .await
        .unwrap_or_else(|_| "{}".to_string());
    build_resp(
        StatusCode::OK,
        &[
            ("content-type", "application/json; charset=utf-8"),
            ("cache-control", "no-store"),
        ],
        Body::from(raw),
    )
}

async fn save_book_sketches_api(AxumPath(id): AxumPath<String>, body: Bytes) -> Response {
    let res = tokio::task::spawn_blocking(move || storage::save_book_sketches(&id, &body)).await;
    match res {
        Ok(Ok(())) => Json(json!({ "ok": true })).into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

async fn search_book(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
    Query(q): Query<SearchQuery>,
) -> Response {
    let lib = st.library.clone();
    let query = q.q;
    let res = tokio::task::spawn_blocking(move || {
        let content = lib.load_content_cached(&id)?;
        Ok::<_, String>(formats::search_in_content(&content, &query))
    })
    .await;
    match res {
        Ok(Ok(hits)) => Json(hits).into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

fn is_unc_path(p: &str) -> bool {
    let t = p.trim();
    t.starts_with(r"\\") || t.starts_with("//") || t.to_ascii_lowercase().starts_with(r"\\?\unc\")
}

async fn handle_folders_sync(
    State(st): State<Arc<WebState>>,
    body: Bytes,
) -> Response {
    let only_path = if body.is_empty() {
        None
    } else {
        serde_json::from_slice::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| {
                v.get("path")
                    .and_then(|p| p.as_str())
                    .map(|s| s.trim().to_string())
            })
            .filter(|s| !s.is_empty())
    };
    if let Some(ref p) = only_path {
        if is_unc_path(p) {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "ok": false, "error": "UNC paths blocked" })),
            )
                .into_response();
        }
    }
    let maybe_ctrl = st.ctrl.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let Some(ctrl) = maybe_ctrl else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "Controller not ready" })),
        )
            .into_response();
    };
    match ctrl.sync_watch_folders(only_path).await {
        Ok(res) => Json(json!({
            "ok": true,
            "added": res.added,
            "updated": res.updated,
            "skipped_duplicates": res.skipped_duplicates,
            "failed": res.failed,
            "missing_dirs": res.missing_dirs,
            "errors": res.errors,
        }))
        .into_response(),
        Err(e) => (
            StatusCode::CONFLICT,
            Json(json!({ "ok": false, "error": e })),
        )
            .into_response(),
    }
}

async fn handle_open_arg(
    State(st): State<Arc<WebState>>,
    Json(body): Json<OpenArgBody>,
) -> Response {
    let trimmed = body.path.trim();
    if !trimmed.is_empty() && is_unc_path(trimmed) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "UNC paths blocked" })),
        )
            .into_response();
    }
    if let Some(ref cb) = st.on_event {
        if !trimmed.is_empty() {
            cb(UserEvent::OpenFileFromExternal(trimmed.to_string()));
        } else {
            cb(UserEvent::ShowWindow);
        }
    }
    Json(json!({ "ok": true })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::LibraryEngine;
    use std::sync::atomic::{AtomicU16, Ordering};

    async fn start_test_server(lib: LibraryEngine) -> ServerHandle {
        static NEXT_PORT: AtomicU16 = AtomicU16::new(0);
        let base = 42100u16 + ((std::process::id() as u16) % 4000);
        for _ in 0..64 {
            let off = NEXT_PORT.fetch_add(1, Ordering::Relaxed) % 4000;
            let port = base + off;
            if let Ok(srv) = start_local_server_on(lib.clone(), None, port).await {
                return srv;
            }
        }
        start_local_server(lib, None).await.unwrap()
    }

    fn test_http_client() -> reqwest::Client {
        reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(5))
            .build()
            .unwrap()
    }

    #[tokio::test]
    async fn strict_host_and_mutating_header_token_enforcement() {
        let lib = LibraryEngine::empty_for_test();
        assert!(!lib.is_persist_enabled());
        let srv = start_test_server(lib).await;
        let client = test_http_client();

        // 1. Foreign Host header -> 403 Forbidden
        let bad_host = client
            .get(format!("http://127.0.0.1:{}/", srv.port))
            .header(HOST, "evil.example:80")
            .send()
            .await
            .unwrap();
        assert_eq!(bad_host.status(), StatusCode::FORBIDDEN);

        // 2. Wrong loopback port Host header -> 403 Forbidden
        let wrong_port = client
            .get(format!("http://127.0.0.1:{}/", srv.port))
            .header(HOST, format!("127.0.0.1:{}", srv.port.wrapping_add(1)))
            .send()
            .await
            .unwrap();
        assert_eq!(wrong_port.status(), StatusCode::FORBIDDEN);

        // 3. Exact Host on index -> 200 OK
        let ok_idx = client
            .get(format!("http://127.0.0.1:{}/", srv.port))
            .send()
            .await
            .unwrap();
        assert_eq!(ok_idx.status(), StatusCode::OK);

        // 4. Mutating POST /api/ipc with cookie-only storm_sid MUST be rejected 401 (anti-CSRF)
        let csrf_post = client
            .post(format!("http://127.0.0.1:{}/api/ipc", srv.port))
            .header(COOKIE, format!("storm_sid={}", srv.token))
            .json(&json!({ "cmd": "ui_ready", "payload": {} }))
            .send()
            .await
            .unwrap();
        assert_eq!(csrf_post.status(), StatusCode::UNAUTHORIZED);

        // 5. Mutating POST /api/ipc with X-Storm-Token header passes auth (503 since ctrl not bound)
        let ok_post = client
            .post(format!("http://127.0.0.1:{}/api/ipc", srv.port))
            .header("X-Storm-Token", &srv.token)
            .json(&json!({ "cmd": "ui_ready", "payload": {} }))
            .send()
            .await
            .unwrap();
        assert_eq!(ok_post.status(), StatusCode::SERVICE_UNAVAILABLE);

        // 6. GET /api/book/x/content with storm_sid cookie passes auth (400 missing book, not 401)
        let ok_get = client
            .get(format!("http://127.0.0.1:{}/api/book/x/content", srv.port))
            .header(COOKIE, format!("storm_sid={}", srv.token))
            .send()
            .await
            .unwrap();
        assert_ne!(ok_get.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(ok_get.status(), StatusCode::BAD_REQUEST);

        // 7. GET /api/system-fonts with storm_sid cookie -> 200 OK
        let fonts_get = client
            .get(format!("http://127.0.0.1:{}/api/system-fonts", srv.port))
            .header(COOKIE, format!("storm_sid={}", srv.token))
            .send()
            .await
            .unwrap();
        assert_eq!(fonts_get.status(), StatusCode::OK);

        // 8. POST /api/folders/sync with cookie-only or missing token -> 401 UNAUTHORIZED
        let sync_cookie_only = client
            .post(format!("http://127.0.0.1:{}/api/folders/sync", srv.port))
            .header(COOKIE, format!("storm_sid={}", srv.token))
            .json(&json!({}))
            .send()
            .await
            .unwrap();
        assert_eq!(sync_cookie_only.status(), StatusCode::UNAUTHORIZED);

        let sync_no_auth = client
            .post(format!("http://127.0.0.1:{}/api/folders/sync", srv.port))
            .json(&json!({}))
            .send()
            .await
            .unwrap();
        assert_eq!(sync_no_auth.status(), StatusCode::UNAUTHORIZED);

        // 9. POST /api/folders/sync with X-Storm-Token + UNC path -> 400 BAD_REQUEST
        let sync_unc = client
            .post(format!("http://127.0.0.1:{}/api/folders/sync", srv.port))
            .header("X-Storm-Token", &srv.token)
            .json(&json!({ "path": r"\\evil-host\share\books" }))
            .send()
            .await
            .unwrap();
        assert_eq!(sync_unc.status(), StatusCode::BAD_REQUEST);

        srv.join.abort();
    }

    #[tokio::test]
    async fn missing_book_file_returns_404_with_err_code() {
        let dir = std::env::temp_dir().join(format!("storm_web_miss_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("vanished.txt");
        std::fs::write(&f, "Chapter 1\nTemporary file.").unwrap();

        let lib = LibraryEngine::empty_for_test();
        assert!(!lib.is_persist_enabled());
        let sum = lib.import_paths(&[f.clone()], false);
        assert_eq!(sum.added, 1);
        let bid = sum.added_ids[0].clone();
        std::fs::remove_file(&f).unwrap();

        let srv = start_test_server(lib.clone()).await;
        let client = test_http_client();

        let resp = client
            .get(format!("http://127.0.0.1:{}/api/book/{bid}/content", srv.port))
            .header(COOKIE, format!("storm_sid={}", srv.token))
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::NOT_FOUND);
        assert_eq!(resp.text().await.unwrap(), "ERR:err_book_file_missing");
        assert!(lib.get_book(&bid).unwrap().missing_file);

        srv.join.abort();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(not(target_os = "android"))]
    #[tokio::test]
    async fn sanctuary_vistas_and_parrot_flight_assets_served_on_both_routes() {
        let lib = LibraryEngine::empty_for_test();
        let srv = start_test_server(lib).await;
        let client = test_http_client();
        let assets = [
            "vista_walnut_study.webp",
            "vista_scandi_oak.webp",
            "vista_gothic_castle.webp",
            "vista_pine_cabin.webp",
            "vista_victorian_velvet.webp",
            "vista_botanical_emerald.webp",
            "vista_ivory_loft.webp",
            "vista_midnight_observatory.webp",
            "vista_autumn_manor.webp",
            "vista_moonlit_salon.webp",
            "vista_japanese_zen.webp",
            "vista_cozy_attic.webp",
            "pet_parrot_cockatoo_fly.webp",
            "pet_parrot_grey_fly.webp",
            "pet_parrot_cockatiel_fly.webp",
            "pet_parrot_budgie_fly.webp",
            "pet_parrot_amazon_fly.webp",
            "pet_parrot_lovebird_fly.webp",
            "pet_parrot_lorikeet_fly.webp",
        ];
        for name in assets {
            let r1 = client
                .get(format!("http://127.0.0.1:{}/sanctuary/tex/{name}", srv.port))
                .send()
                .await
                .unwrap();
            assert_eq!(r1.status(), StatusCode::OK, "/sanctuary/tex/{name}");
            assert_eq!(r1.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()), Some("image/webp"));
            assert!(!r1.bytes().await.unwrap().is_empty());

            let r2 = client
                .get(format!("http://127.0.0.1:{}/api/sanctuary/asset/{name}", srv.port))
                .header(COOKIE, format!("storm_sid={}", srv.token))
                .send()
                .await
                .unwrap();
            assert_eq!(r2.status(), StatusCode::OK, "/api/sanctuary/asset/{name}");
            assert_eq!(r2.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()), Some("image/webp"));
            assert!(!r2.bytes().await.unwrap().is_empty());
        }
        srv.join.abort();
    }

    #[tokio::test]
    async fn sanctuary_interiors_module_served_as_javascript() {
        let lib = LibraryEngine::empty_for_test();
        let srv = start_test_server(lib).await;
        let client = test_http_client();
        let resp = client
            .get(format!("http://127.0.0.1:{}/sanctuary_interiors.js", srv.port))
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        assert_eq!(
            resp.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()),
            Some("application/javascript; charset=utf-8")
        );
        let body = resp.text().await.unwrap();
        assert!(body.contains("export const INTERIORS"));
        assert!(body.contains("export function getInteriorById"));
        assert!(body.contains("STORM_INTERIORS_CATALOG"));
        srv.join.abort();
    }

    #[cfg(not(target_os = "android"))]
    #[tokio::test]
    async fn sanctuary_audio_pbr_and_mic_worklet_routes_verified() {
        let lib = LibraryEngine::empty_for_test();
        let srv = start_test_server(lib).await;
        let client = test_http_client();

        let manifest = client
            .get(format!("http://127.0.0.1:{}/sanctuary/audio/voice_packs_manifest.json", srv.port))
            .send()
            .await
            .unwrap();
        assert_eq!(manifest.status(), StatusCode::OK);
        assert!(manifest
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .starts_with("application/json"));
        assert_eq!(
            manifest
                .headers()
                .get("x-content-type-options")
                .and_then(|v| v.to_str().ok()),
            Some("nosniff")
        );
        let manifest_bytes = manifest.bytes().await.unwrap();
        assert!(!manifest_bytes.is_empty());
        let _: serde_json::Value = serde_json::from_slice(&manifest_bytes).expect("valid manifest JSON");

        for audio_file in [
            "parrot_say_kesha_durak.ogg",
            "cat_meow_warm_01.ogg",
            "dog_bark_large_01.ogg",
        ] {
            let r = client
                .get(format!("http://127.0.0.1:{}/sanctuary/audio/{audio_file}", srv.port))
                .send()
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::OK, "/sanctuary/audio/{audio_file}");
            assert_eq!(
                r.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()),
                Some("audio/ogg")
            );
            assert_eq!(
                r.headers().get("x-content-type-options").and_then(|v| v.to_str().ok()),
                Some("nosniff")
            );
            assert!(!r.bytes().await.unwrap().is_empty());
        }

        for pbr_file in [
            "pbr_bookcase_alb.webp",
            "pbr_bookcase_nrm.webp",
            "pbr_bookcase_rgh.webp",
            "pbr_duvet_alb.webp",
            "pbr_duvet_nrm.webp",
            "pbr_duvet_rgh.webp",
            "pbr_paintings_alb.webp",
            "pbr_pillow_alb.webp",
            "pbr_pillow_nrm.webp",
            "pbr_pillow_rgh.webp",
            "pbr_rug_alb.webp",
            "pbr_rug_nrm.webp",
            "pbr_rug_rgh.webp",
            "pbr_stone_alb.webp",
            "pbr_stone_nrm.webp",
            "pbr_stone_rgh.webp",
        ] {
            let r = client
                .get(format!("http://127.0.0.1:{}/sanctuary/tex/{pbr_file}", srv.port))
                .send()
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::OK, "/sanctuary/tex/{pbr_file}");
            assert_eq!(
                r.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()),
                Some("image/webp")
            );
            assert!(!r.bytes().await.unwrap().is_empty());
        }

        let worklet = client
            .get(format!("http://127.0.0.1:{}/parrot_mic_worklet.js", srv.port))
            .send()
            .await
            .unwrap();
        assert_eq!(worklet.status(), StatusCode::OK);
        assert_eq!(
            worklet.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()),
            Some("application/javascript; charset=utf-8")
        );
        let worklet_body = worklet.text().await.unwrap();
        assert!(worklet_body.contains("StormParrotMicProcessor"));
        assert!(worklet_body.contains("storm-parrot-mic"));

        // Verify STORM PRISM asset route, ETag/304 caching, CSP & Permissions-Policy
        let prism = client
            .get(format!("http://127.0.0.1:{}/storm_prism.js", srv.port))
            .send()
            .await
            .unwrap();
        assert_eq!(prism.status(), StatusCode::OK);
        let etag = prism
            .headers()
            .get(axum::http::header::ETAG)
            .and_then(|v| v.to_str().ok())
            .expect("storm_prism.js must emit ETag")
            .to_string();
        assert!(
            prism.headers().get("content-security-policy").is_some(),
            "CSP header must be present"
        );
        assert!(
            prism.headers().get("permissions-policy").is_some(),
            "Permissions-Policy header must be present"
        );
        let prism_304 = client
            .get(format!("http://127.0.0.1:{}/storm_prism.js", srv.port))
            .header(axum::http::header::IF_NONE_MATCH, etag)
            .send()
            .await
            .unwrap();
        assert_eq!(prism_304.status(), StatusCode::NOT_MODIFIED);

        for bad_path in [
            "/sanctuary/audio/..%2Frooms_meta.json",
            "/sanctuary/audio/sub/cat_meow_warm_01.ogg",
            "/sanctuary/audio/does_not_exist.ogg",
            "/sanctuary/tex/..%2F..%2FCargo.toml",
        ] {
            let r = client
                .get(format!("http://127.0.0.1:{}{bad_path}", srv.port))
                .send()
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "traversal must 404: {bad_path}");
        }

        srv.join.abort();
    }
}
