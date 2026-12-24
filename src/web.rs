use std::io::SeekFrom;
use std::net::SocketAddr;
use std::path::Path;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path as AxumPath, Query, State};
use axum::http::header::{ACCEPT_RANGES, CACHE_CONTROL, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use bytes::Bytes;
use serde::Deserialize;
use serde_json::json;
use tao::event_loop::EventLoopProxy;
use tokio::io::{AsyncReadExt, AsyncSeekExt};

use crate::formats;
use crate::library::LibraryEngine;
use crate::models::UserEvent;
use crate::storage;

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const UI_INDEX_HTML: &str = include_str!("../ui/index.html");
const UI_STYLES_CSS: &str = include_str!("../ui/styles.css");
const UI_I18N_JS: &str = include_str!("../ui/i18n.js");
const UI_READER_JS: &str = include_str!("../ui/reader.js");
const UI_APP_JS: &str = include_str!("../ui/app.js");
const VENDOR_PDF_MJS: &[u8] = include_bytes!("../ui/vendor/pdf.min.mjs");
const VENDOR_PDF_WORKER_MJS: &[u8] = include_bytes!("../ui/vendor/pdf.worker.min.mjs");
const VENDOR_DJVU_JS: &[u8] = include_bytes!("../ui/vendor/djvu.js");

#[derive(Clone)]
pub struct WebState {
    pub library: LibraryEngine,
    pub proxy: Option<EventLoopProxy<UserEvent>>,
}

#[derive(Deserialize)]
struct SearchQuery {
    #[serde(default)]
    q: String,
}

#[derive(Deserialize)]
struct OpenArgBody {
    #[serde(default)]
    path: String,
}

pub async fn start_local_server(
    library: LibraryEngine,
    proxy: Option<EventLoopProxy<UserEvent>>,
) -> Result<(u16, tokio::task::JoinHandle<()>), String> {
    let state = Arc::new(WebState { library, proxy });
    let app = Router::new()
        .route("/", get(serve_index))
        .route("/index.html", get(serve_index))
        .route("/styles.css", get(serve_css))
        .route("/i18n.js", get(serve_i18n))
        .route("/reader.js", get(serve_reader))
        .route("/app.js", get(serve_app))
        .route("/icon.png", get(serve_icon))
        .route("/vendor/pdf.min.mjs", get(serve_pdf_mjs))
        .route("/vendor/pdf.worker.min.mjs", get(serve_pdf_worker_mjs))
        .route("/vendor/djvu.js", get(serve_djvu_js))
        .route("/api/cover/{id}", get(serve_cover))
        .route("/api/book/{id}/content", get(serve_book_content))
        .route("/api/book/{id}/res/{*path}", get(serve_book_resource))
        .route("/api/book/{id}/comic/{idx}", get(serve_comic_page))
        .route("/api/book/{id}/raw", get(serve_book_raw))
        .route("/api/book/{id}/cover-snapshot", post(upload_cover_snapshot))
        .route("/api/book/{id}/search", get(search_book))
        .route("/api/open-arg", post(handle_open_arg))
        .layer(DefaultBodyLimit::max(12 * 1024 * 1024))
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))
        .await
        .map_err(|e| format!("Failed to bind local server: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    Ok((port, handle))
}

async fn serve_index() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "text/html; charset=utf-8")],
        UI_INDEX_HTML,
    )
}
async fn serve_css() -> impl IntoResponse {
    ([(CONTENT_TYPE, "text/css; charset=utf-8")], UI_STYLES_CSS)
}
async fn serve_i18n() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8")],
        UI_I18N_JS,
    )
}
async fn serve_reader() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8")],
        UI_READER_JS,
    )
}
async fn serve_app() -> impl IntoResponse {
    (
        [(CONTENT_TYPE, "application/javascript; charset=utf-8")],
        UI_APP_JS,
    )
}
async fn serve_icon() -> impl IntoResponse {
    ([(CONTENT_TYPE, "image/png")], ICON_PNG_BYTES)
}
async fn serve_pdf_mjs() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (CACHE_CONTROL, "public, max-age=86400"),
        ],
        VENDOR_PDF_MJS,
    )
}
async fn serve_pdf_worker_mjs() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (CACHE_CONTROL, "public, max-age=86400"),
        ],
        VENDOR_PDF_WORKER_MJS,
    )
}
async fn serve_djvu_js() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (CACHE_CONTROL, "public, max-age=86400"),
        ],
        VENDOR_DJVU_JS,
    )
}

async fn serve_cover(AxumPath(id): AxumPath<String>) -> Response {
    let p = storage::cover_path_for(&id);
    match tokio::fs::read(&p).await {
        Ok(bytes) => Response::builder()
            .status(StatusCode::OK)
            .header(CONTENT_TYPE, "image/png")
            .header(CACHE_CONTROL, "no-cache")
            .body(Body::from(bytes))
            .unwrap(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn serve_book_content(
    State(st): State<Arc<WebState>>,
    AxumPath(id): AxumPath<String>,
) -> Response {
    let lib = st.library.clone();
    let res = tokio::task::spawn_blocking(move || lib.load_content_cached(&id)).await;
    match res {
        Ok(Ok(content)) => Json((*content).clone()).into_response(),
        Ok(Err(err)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": err }))).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))).into_response(),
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
        Ok(Some((mime, bytes))) => Response::builder()
            .status(StatusCode::OK)
            .header(CONTENT_TYPE, mime)
            .header(CACHE_CONTROL, "public, max-age=3600")
            .body(Body::from(bytes))
            .unwrap(),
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
    let res = tokio::task::spawn_blocking(move || formats::comic::load_comic_page(Path::new(&file_path), idx)).await;
    match res {
        Ok(Some((mime, bytes))) => Response::builder()
            .status(StatusCode::OK)
            .header(CONTENT_TYPE, mime)
            .header(CACHE_CONTROL, "public, max-age=3600")
            .body(Body::from(bytes))
            .unwrap(),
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
            let start = start_str.parse::<u64>().unwrap_or(0);
            let mut end = if end_str.is_empty() {
                (start + 1024 * 1024 - 1).min(total.saturating_sub(1))
            } else {
                end_str.parse::<u64>().unwrap_or(total.saturating_sub(1))
            };
            if start >= total {
                return Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(CONTENT_RANGE, format!("bytes */{total}"))
                    .body(Body::empty())
                    .unwrap();
            }
            end = end.min(total.saturating_sub(1));
            let len = end - start + 1;
            let mut buf = vec![0u8; len as usize];
            if file.seek(SeekFrom::Start(start)).await.is_err() || file.read_exact(&mut buf).await.is_err() {
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            }
            return Response::builder()
                .status(StatusCode::PARTIAL_CONTENT)
                .header(CONTENT_TYPE, mime)
                .header(ACCEPT_RANGES, "bytes")
                .header(CONTENT_RANGE, format!("bytes {start}-{end}/{total}"))
                .header(CONTENT_LENGTH, len.to_string())
                .body(Body::from(buf))
                .unwrap();
        }
    }

    let mut all = Vec::new();
    if file.read_to_end(&mut all).await.is_err() {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    }
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, mime)
        .header(ACCEPT_RANGES, "bytes")
        .header(CONTENT_LENGTH, total.to_string())
        .body(Body::from(all))
        .unwrap()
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
        storage::save_cover_thumbnail(&id, &body)?;
        lib.set_book_has_cover(&id, true);
        Ok::<(), String>(())
    })
    .await;
    match res {
        Ok(Ok(())) => Json(json!({ "ok": true })).into_response(),
        Ok(Err(e)) => (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))).into_response(),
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
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))).into_response(),
    }
}

async fn handle_open_arg(
    State(st): State<Arc<WebState>>,
    Json(body): Json<OpenArgBody>,
) -> Response {
    if let Some(ref proxy) = st.proxy {
        if !body.path.trim().is_empty() {
            let _ = proxy.send_event(UserEvent::OpenFileFromExternal(body.path));
        } else {
            let _ = proxy.send_event(UserEvent::ShowWindow);
        }
    }
    Json(json!({ "ok": true })).into_response()
}
