#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod formats;
mod library;
mod models;
mod selfpub;
mod selfpub_meta;
mod storage;
mod taskbar;
mod tray;
mod updater;
mod web;

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{json, Value};
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::platform::windows::WindowExtWindows;
use tao::window::{Icon, ResizeDirection, Window, WindowBuilder};
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HWND, LPARAM};
use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows_sys::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
};
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::System::Threading::CreateMutexW;
use windows_sys::Win32::UI::HiDpi::{
    SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    ChangeWindowMessageFilterEx, EnumWindows, GetWindowTextW, IsIconic, SetForegroundWindow,
    ShowWindow, MSGFLT_ALLOW, SW_RESTORE, SW_SHOW,
};
use wry::{DragDropEvent, WebContext, WebViewBuilder};

use crate::library::LibraryEngine;
use crate::models::{
    AnnotationRecord, AppSettings, AppStatePayload, SelfPubPushOptions, UpdateInfo, UserEvent,
};
use crate::selfpub::SelfPubClient;

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const WM_COPYGLOBALDATA_MSG: u32 = 0x0049;
const WM_COPYDATA_MSG: u32 = 0x004A;
const WM_DROPFILES_MSG: u32 = 0x0233;
const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;

#[derive(Debug, Deserialize)]
struct IpcMessage {
    cmd: String,
    #[serde(default)]
    payload: Value,
}

#[derive(Clone)]
struct AppController {
    library: LibraryEngine,
    selfpub: SelfPubClient,
    http: reqwest::Client,
    rt: Arc<tokio::runtime::Runtime>,
    proxy: EventLoopProxy<UserEvent>,
    update_info: Arc<Mutex<Option<UpdateInfo>>>,
    server_port: u16,
}

impl AppController {
    fn snapshot_payload(&self) -> AppStatePayload {
        let (settings, books, collections, annotations, stats) = self.library.read(|s| {
            (
                s.settings.clone(),
                s.books.clone(),
                s.collections.clone(),
                s.annotations.clone(),
                s.stats.clone(),
            )
        });
        let update_info = self.update_info.lock().unwrap_or_else(|e| e.into_inner()).clone();
        AppStatePayload {
            version: env!("CARGO_PKG_VERSION").to_string(),
            settings,
            books,
            collections,
            annotations,
            stats,
            update_info,
            selfpub: self.selfpub.status(),
            server_port: self.server_port,
            data_dir: storage::data_dir().to_string_lossy().to_string(),
            is_portable: storage::is_portable(),
        }
    }

    fn push_state(&self) {
        let payload = self.snapshot_payload();
        let _ = self.proxy.send_event(UserEvent::PushState(Box::new(payload)));
    }

    fn toast(&self, kind: &str, text: &str) {
        let _ = self.proxy.send_event(UserEvent::ToastMessage {
            kind: kind.to_string(),
            text: text.to_string(),
        });
    }

    fn toast_key(&self, kind: &str, key: &str, arg: &str) {
        let _ = self.proxy.send_event(UserEvent::ToastKey {
            kind: kind.to_string(),
            key: key.to_string(),
            arg: arg.to_string(),
        });
    }

    fn save_settings_async(&self, s: AppSettings) {
        self.rt.spawn_blocking(move || {
            let _ = storage::save_settings(&s);
        });
    }

    fn save_books_async(&self, books: Vec<crate::models::BookRecord>) {
        self.rt.spawn_blocking(move || {
            let _ = storage::save_books(&books);
        });
    }

    fn eval_js(&self, js: String) {
        let _ = self.proxy.send_event(UserEvent::EvalJs(js));
    }

    fn spawn_import_paths(&self, paths: Vec<PathBuf>, open_first: bool) {
        let specs: Vec<(PathBuf, bool)> = paths.into_iter().map(|p| (p, true)).collect();
        self.spawn_import_specs(specs, open_first);
    }

    fn spawn_import_specs(&self, specs: Vec<(PathBuf, bool)>, open_first: bool) {
        if specs.is_empty() {
            return;
        }
        let ctrl = self.clone();
        self.rt.spawn(async move {
            let _ = ctrl.proxy.send_event(UserEvent::ImportProgress {
                done: 0,
                total: specs.len(),
                label: "__scanning__".to_string(),
            });
            let lib = ctrl.library.clone();
            let specs_c = specs.clone();
            let proxy_cb = ctrl.proxy.clone();
            let summary = tokio::task::spawn_blocking(move || {
                let cb = |done: usize, total: usize, label: &str| {
                    let _ = proxy_cb.send_event(UserEvent::ImportProgress {
                        done,
                        total,
                        label: label.to_string(),
                    });
                };
                lib.import_paths_with_options(&specs_c, true, Some(&cb))
            })
            .await
            .unwrap_or(crate::models::ImportSummary {
                added: 0,
                skipped_duplicates: 0,
                failed: 1,
                added_ids: Vec::new(),
                errors: vec!["Import worker panic".to_string()],
            });
            let _ = ctrl.proxy.send_event(UserEvent::ImportProgress {
                done: specs.len(),
                total: specs.len(),
                label: String::new(),
            });
            ctrl.push_state();
            if summary.added > 0 {
                ctrl.toast_key(
                    "success",
                    "toast_imported",
                    &format!("{}|{}", summary.added, summary.skipped_duplicates),
                );
                let msg_json = serde_json::to_string(&summary).unwrap_or_else(|_| "{}".to_string());
                ctrl.eval_js(format!(
                    "window.__stormOnImportDone && window.__stormOnImportDone({msg_json}, {});",
                    if open_first { "true" } else { "false" }
                ));
            } else if summary.skipped_duplicates > 0 {
                ctrl.toast_key("info", "toast_dups_skipped", &summary.skipped_duplicates.to_string());
                if open_first && specs.len() == 1 {
                    let target_lower = specs[0].0.to_string_lossy().to_ascii_lowercase();
                    if let Some(existing_id) = ctrl.library.read(|s| {
                        s.books
                            .iter()
                            .find(|b| b.file_path.to_ascii_lowercase() == target_lower)
                            .map(|b| b.id.clone())
                    }) {
                        ctrl.eval_js(format!(
                            "window.__stormOpenBook && window.__stormOpenBook({});",
                            serde_json::to_string(&existing_id).unwrap()
                        ));
                    }
                }
            } else if summary.failed > 0 {
                ctrl.toast("error", &summary.errors.join("; "));
            }
        });
    }

    fn spawn_check_updates(&self, notify_if_current: bool) {
        let ctrl = self.clone();
        self.rt.spawn(async move {
            let info = updater::check_for_updates(&ctrl.http).await;
            {
                let mut ui = ctrl.update_info.lock().unwrap_or_else(|e| e.into_inner());
                *ui = Some(info.clone());
            }
            let _ = ctrl.proxy.send_event(UserEvent::UpdateCheckDone(info.clone()));
            if notify_if_current && !info.has_update {
                ctrl.eval_js(format!(
                    "window.__stormOnUpdateChecked && window.__stormOnUpdateChecked({});",
                    serde_json::to_string(&info).unwrap_or_else(|_| "{}".to_string())
                ));
            }
            ctrl.push_state();
        });
    }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

fn extract_cli_file_arg() -> Option<String> {
    for raw in std::env::args().skip(1) {
        let t = raw.trim();
        if t.is_empty() || t.starts_with('-') {
            continue;
        }
        let p = Path::new(t);
        if p.exists() {
            return Some(
                std::fs::canonicalize(p)
                    .unwrap_or_else(|_| p.to_path_buf())
                    .to_string_lossy()
                    .to_string(),
            );
        }
    }
    None
}

fn activate_existing_instance(cli_arg: Option<&str>) -> bool {
    unsafe {
        let name = to_wide("Local\\STORM_READER_SINGLE_INSTANCE_V1");
        let _mutex = CreateMutexW(ptr::null(), 1, name.as_ptr());
        if GetLastError() == ERROR_ALREADY_EXISTS {
            if let Some((port, tok)) = storage::read_runtime_endpoint() {
                if let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() {
                    let client = reqwest::Client::builder()
                        .timeout(Duration::from_secs(2))
                        .build()
                        .ok();
                    if let Some(c) = client {
                        let url = format!("http://127.0.0.1:{port}/api/open-arg");
                        let body = json!({ "path": cli_arg.unwrap_or("") });
                        let _ = rt.block_on(async {
                            c.post(&url)
                                .header("X-Storm-Token", &tok)
                                .json(&body)
                                .send()
                                .await
                        });
                    }
                }
            }
            unsafe extern "system" fn enum_proc(hwnd: HWND, _lp: LPARAM) -> BOOL {
                let mut buf = [0u16; 128];
                let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
                if len > 0 {
                    let title = String::from_utf16_lossy(&buf[..len as usize]);
                    if title.starts_with("STORM READER")
                        && !title.ends_with("Tray")
                        && !title.ends_with("Menu")
                    {
                        if IsIconic(hwnd) != 0 {
                            ShowWindow(hwnd, SW_RESTORE);
                        } else {
                            ShowWindow(hwnd, SW_SHOW);
                        }
                        SetForegroundWindow(hwnd);
                        return 0;
                    }
                }
                1
            }
            EnumWindows(Some(enum_proc), 0);
            return true;
        }
    }
    false
}

fn load_window_icon() -> Option<Icon> {
    let img = image::load_from_memory(ICON_PNG_BYTES).ok()?.into_rgba8();
    let (w, h) = img.dimensions();
    Icon::from_rgba(img.into_raw(), w, h).ok()
}

fn compute_normal_geometry(window: &Window) -> (LogicalSize<f64>, Option<LogicalPosition<f64>>) {
    let monitor = window.current_monitor().or_else(|| window.primary_monitor());
    if let Some(m) = monitor {
        let scale = m.scale_factor();
        let phys = m.size();
        let lw = phys.width as f64 / scale;
        let lh = phys.height as f64 / scale;
        let w = (lw * 0.90).clamp(1140.0, 1440.0);
        let h = (lh * 0.88).clamp(680.0, 860.0);
        let pos = m.position();
        let x = (pos.x as f64 / scale) + (lw - w) / 2.0;
        let y = (pos.y as f64 / scale) + (lh - h) / 2.0;
        return (
            LogicalSize::new(w, h),
            Some(LogicalPosition::new(x.max(0.0), y.max(0.0))),
        );
    }
    (LogicalSize::new(1440.0, 860.0), None)
}

fn apply_compact_mode(window: &Window, compact: bool, always_on_top: bool) {
    window.set_always_on_top(always_on_top || compact);
    if compact {
        let _ = window.set_maximized(false);
        window.set_min_inner_size(Some(LogicalSize::new(420.0, 540.0)));
        window.set_inner_size(LogicalSize::new(480.0, 720.0));
    } else {
        window.set_min_inner_size(Some(LogicalSize::new(1140.0, 680.0)));
        let (sz, pos) = compute_normal_geometry(window);
        window.set_inner_size(sz);
        if let Some(p) = pos {
            window.set_outer_position(p);
        }
    }
}

fn copy_text_to_clipboard(text: &str) -> Result<(), String> {
    const CF_UNICODETEXT: u32 = 13;
    let wide: Vec<u16> = OsStr::new(text).encode_wide().chain(std::iter::once(0)).collect();
    let bytes_len = wide.len() * std::mem::size_of::<u16>();
    unsafe {
        if OpenClipboard(ptr::null_mut()) == 0 {
            return Err("OpenClipboard failed".to_string());
        }
        EmptyClipboard();
        let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes_len);
        if hmem.is_null() {
            CloseClipboard();
            return Err("GlobalAlloc failed".to_string());
        }
        let locked = GlobalLock(hmem) as *mut u16;
        if locked.is_null() {
            CloseClipboard();
            return Err("GlobalLock failed".to_string());
        }
        ptr::copy_nonoverlapping(wide.as_ptr(), locked, wide.len());
        GlobalUnlock(hmem);
        SetClipboardData(CF_UNICODETEXT, hmem);
        CloseClipboard();
    }
    Ok(())
}

fn parse_resize_dir(s: &str) -> Option<ResizeDirection> {
    match s {
        "n" => Some(ResizeDirection::North),
        "s" => Some(ResizeDirection::South),
        "e" => Some(ResizeDirection::East),
        "w" => Some(ResizeDirection::West),
        "ne" => Some(ResizeDirection::NorthEast),
        "nw" => Some(ResizeDirection::NorthWest),
        "se" => Some(ResizeDirection::SouthEast),
        "sw" => Some(ResizeDirection::SouthWest),
        _ => None,
    }
}

fn run_self_test() -> Result<(), String> {
    // 1. DPAPI test
    let enc = storage::dpapi_encrypt("storm_self_test_secret")?;
    let dec = storage::dpapi_decrypt(&enc)?;
    if dec != "storm_self_test_secret" {
        return Err("DPAPI roundtrip mismatch".to_string());
    }

    // 2. Semver updater test
    if updater::is_newer_version("1.0.0", "1.0.0") {
        return Err("Updater must not self-update 1.0.0 -> 1.0.0".to_string());
    }
    if !updater::is_newer_version("1.0.1", "1.0.0") {
        return Err("Updater must detect 1.0.1 > 1.0.0".to_string());
    }

    // 3. SelfPub URL parsing test
    let tgt = selfpub::parse_editor_url("https://selfpub.ru/books/123456/editor-concept/?")?;
    if tgt.book_id != 123456 {
        return Err("SelfPub URL parse mismatch".to_string());
    }

    // 4. Local Axum server + token auth + vendor assets + guide assets test
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?;
    rt.block_on(async {
        let lib = LibraryEngine::load();
        let (port, token, handle) = web::start_local_server(lib, None).await?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .map_err(|e| e.to_string())?;
        // Verify unauthenticated /api/ returns 401
        let unauth = client
            .get(format!("http://127.0.0.1:{port}/api/book/x/content"))
            .send()
            .await
            .map_err(|e| format!("Unauth check failed: {e}"))?;
        if unauth.status().as_u16() != 401 {
            return Err(format!("Expected 401 on unauth /api/, got {}", unauth.status()));
        }
        for route in [
            "/",
            "/styles.css",
            "/i18n.js",
            "/guide.js",
            "/reader.js",
            "/app.js",
            "/icon.png",
            "/guide/library.png",
            "/guide/reader.png",
            "/guide/publish.png",
            "/guide/settings.png",
            "/vendor/pdf.min.mjs",
            "/vendor/pdf.worker.min.mjs",
            "/vendor/djvu.js",
        ] {
            let r = client
                .get(format!("http://127.0.0.1:{port}{route}"))
                .header("X-Storm-Token", &token)
                .send()
                .await
                .map_err(|e| format!("GET {route} failed: {e}"))?;
            if !r.status().is_success() {
                return Err(format!("GET {route} returned {}", r.status()));
            }
            let len = r.bytes().await.map_err(|e| e.to_string())?.len();
            if len == 0 {
                return Err(format!("GET {route} returned empty body"));
            }
        }
        handle.abort();
        Ok::<(), String>(())
    })?;
    if selfpub_meta::bundled_genres().len() != 911 {
        return Err("SelfPub genre catalog count != 911".to_string());
    }
    println!("STORM READER {} self-test OK", env!("CARGO_PKG_VERSION"));
    Ok(())
}

fn handle_ipc(ctrl: &AppController, msg: IpcMessage) {
    match msg.cmd.as_str() {
        "ui_ready" => {
            ctrl.push_state();
            let _ = ctrl.proxy.send_event(UserEvent::UiReady);
        }
        "win_min" => {
            let _ = ctrl.proxy.send_event(UserEvent::MinimizeWindow);
        }
        "win_max" => {
            let _ = ctrl.proxy.send_event(UserEvent::ToggleMaximizeWindow);
        }
        "win_close" => {
            let close_to_tray = ctrl.library.read(|s| s.settings.close_to_tray);
            if close_to_tray {
                let _ = ctrl.proxy.send_event(UserEvent::HideToTray);
            } else {
                let _ = ctrl.proxy.send_event(UserEvent::ExitApp);
            }
        }
        "win_drag" => {
            let _ = ctrl.proxy.send_event(UserEvent::DragWindow);
        }
        "win_resize" => {
            if let Some(dir_s) = msg.payload.get("dir").and_then(|v| v.as_str()) {
                if let Some(dir) = parse_resize_dir(dir_s) {
                    let _ = ctrl.proxy.send_event(UserEvent::DragResizeWindow(dir));
                }
            }
        }
        "win_fullscreen" => {
            let on = msg.payload.get("on").and_then(|v| v.as_bool()).unwrap_or(false);
            let _ = ctrl.proxy.send_event(UserEvent::SetFullscreen(on));
        }
        "win_compact" => {
            let _ = ctrl.proxy.send_event(UserEvent::ToggleCompact);
        }
        "get_state" => ctrl.push_state(),
        "update_settings" => {
            if let Ok(new_s) = serde_json::from_value::<AppSettings>(msg.payload) {
                ctrl.library.write(|s| s.settings = new_s.clone());
                ctrl.save_settings_async(new_s);
                ctrl.push_state();
            }
        }
        "associate_book_formats" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn_blocking(move || {
                let exe = std::env::current_exe().unwrap_or_default();
                let exe_str = exe.to_string_lossy().to_string();
                let mut ok = true;
                for ext in [".epub", ".fb2", ".pdf", ".djvu", ".mobi", ".azw3", ".cbz"] {
                    let s1 = std::process::Command::new("reg.exe")
                        .args(["add", &format!(r"HKCU\Software\Classes\{ext}"), "/ve", "/d", "STORM.READER.Book", "/f"])
                        .output()
                        .map(|o| o.status.success())
                        .unwrap_or(false);
                    ok = ok && s1;
                }
                let s2 = std::process::Command::new("reg.exe")
                    .args(["add", r"HKCU\Software\Classes\STORM.READER.Book\shell\open\command", "/ve", "/d", &format!("\"{exe_str}\" \"%1\""), "/f"])
                    .output()
                    .map(|o| o.status.success())
                    .unwrap_or(false);
                let _ = std::process::Command::new("reg.exe")
                    .args(["add", r"HKCU\Software\Classes\STORM.READER.Book\DefaultIcon", "/ve", "/d", &format!("\"{exe_str}\",0"), "/f"])
                    .output();
                if ok && s2 {
                    ctrl_c.toast_key("success", "toast_assoc_ok", "");
                } else {
                    ctrl_c.toast_key("error", "toast_assoc_err", "");
                }
            });
        }
        "pick_books" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let picked = tokio::task::spawn_blocking(|| {
                    rfd::FileDialog::new()
                        .add_filter(
                            "Books",
                            &[
                                "epub", "fb2", "zip", "pdf", "djvu", "djv", "mobi", "azw", "azw3",
                                "prc", "docx", "odt", "rtf", "cbz", "cbt", "txt", "md", "html", "htm",
                            ],
                        )
                        .pick_files()
                })
                .await
                .ok()
                .flatten();
                if let Some(files) = picked {
                    ctrl_c.spawn_import_paths(files, false);
                }
            });
        }
        "pick_folder" => {
            let add_watch = msg.payload.get("watch").and_then(|v| v.as_bool()).unwrap_or(false);
            let default_rec = ctrl.library.read(|s| s.settings.scan_recursive_default);
            let recursive = msg
                .payload
                .get("recursive")
                .and_then(|v| v.as_bool())
                .unwrap_or(default_rec);
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let picked = tokio::task::spawn_blocking(|| rfd::FileDialog::new().pick_folder())
                    .await
                    .ok()
                    .flatten();
                if let Some(folder) = picked {
                    if add_watch {
                        let fstr = folder.to_string_lossy().to_string();
                        let s_snap = ctrl_c.library.write(|s| {
                            if let Some(existing) = s.settings.watch_folders.iter_mut().find(|w| w.path == fstr) {
                                existing.recursive = recursive;
                            } else {
                                s.settings.watch_folders.push(crate::models::WatchFolder {
                                    path: fstr,
                                    recursive,
                                });
                            }
                            s.settings.scan_recursive_default = recursive;
                            s.settings.clone()
                        });
                        ctrl_c.save_settings_async(s_snap);
                    }
                    ctrl_c.spawn_import_specs(vec![(folder, recursive)], false);
                }
            });
        }
        "remove_watch_folder" => {
            if let Some(folder) = msg.payload.get("path").and_then(|v| v.as_str()) {
                let s_snap = ctrl.library.write(|s| {
                    s.settings.watch_folders.retain(|x| x.path != folder);
                    s.settings.clone()
                });
                ctrl.save_settings_async(s_snap);
                ctrl.push_state();
            }
        }
        "toggle_watch_folder_recursive" => {
            if let Some(folder) = msg.payload.get("path").and_then(|v| v.as_str()) {
                let s_snap = ctrl.library.write(|s| {
                    if let Some(w) = s.settings.watch_folders.iter_mut().find(|x| x.path == folder) {
                        w.recursive = !w.recursive;
                    }
                    s.settings.clone()
                });
                ctrl.save_settings_async(s_snap);
                ctrl.push_state();
            }
        }
        "scan_single_watch_folder" => {
            if let Some(folder) = msg.payload.get("path").and_then(|v| v.as_str()) {
                let rec = ctrl
                    .library
                    .read(|s| {
                        s.settings
                            .watch_folders
                            .iter()
                            .find(|x| x.path == folder)
                            .map(|x| x.recursive)
                            .unwrap_or(s.settings.scan_recursive_default)
                    });
                ctrl.spawn_import_specs(vec![(PathBuf::from(folder), rec)], false);
            }
        }
        "rescan_watch_folders" => {
            let specs: Vec<(PathBuf, bool)> = ctrl.library.read(|s| {
                s.settings
                    .watch_folders
                    .iter()
                    .map(|w| (PathBuf::from(&w.path), w.recursive))
                    .collect()
            });
            if !specs.is_empty() {
                ctrl.spawn_import_specs(specs, false);
            }
        }
        "save_progress" => {
            let bid = msg.payload.get("book_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if !bid.is_empty() {
                let progress = msg.payload.get("progress").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let chapter = msg.payload.get("chapter").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let page = msg.payload.get("page").and_then(|v| v.as_u64()).unwrap_or(1) as usize;
                let total_pages = msg.payload.get("total_pages").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let scroll_ratio = msg.payload.get("scroll_ratio").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let secs = msg.payload.get("session_secs").and_then(|v| v.as_u64()).unwrap_or(0);
                let pdelta = msg.payload.get("pages_delta").and_then(|v| v.as_u64()).unwrap_or(0);
                let lib = ctrl.library.clone();
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn_blocking(move || {
                    lib.update_progress(&bid, progress, chapter, page, total_pages, scroll_ratio, secs, pdelta, true);
                    let stats = lib.read(|s| s.stats.clone());
                    let stats_j = serde_json::to_string(&stats).unwrap_or_else(|_| "{}".to_string());
                    let bid_j = serde_json::to_string(&bid).unwrap_or_else(|_| "\"\"".to_string());
                    ctrl_c.eval_js(format!(
                        "window.__stormOnBookProgress && window.__stormOnBookProgress({bid_j}, {progress}, {chapter}, {page}, {total_pages}, {scroll_ratio}, {stats_j});"
                    ));
                });
            }
        }
        "update_book_meta" => {
            let bid = msg.payload.get("id").and_then(|v| v.as_str()).unwrap_or("");
            if !bid.is_empty() {
                let snap = ctrl.library.write(|s| {
                    if let Some(b) = s.books.iter_mut().find(|x| x.id == bid) {
                        if let Some(t) = msg.payload.get("title").and_then(|v| v.as_str()) {
                            if !t.trim().is_empty() {
                                b.title = t.trim().to_string();
                            }
                        }
                        if let Some(a) = msg.payload.get("authors").and_then(|v| v.as_array()) {
                            b.authors = a.iter().filter_map(|x| x.as_str().map(|s| s.trim().to_string())).filter(|s| !s.is_empty()).collect();
                        }
                        if let Some(ser) = msg.payload.get("series").and_then(|v| v.as_str()) {
                            b.series = if ser.trim().is_empty() { None } else { Some(ser.trim().to_string()) };
                        }
                        if let Some(si) = msg.payload.get("series_index") {
                            b.series_index = si.as_f64();
                        }
                        if let Some(d) = msg.payload.get("description").and_then(|v| v.as_str()) {
                            b.description = if d.trim().is_empty() { None } else { Some(d.trim().to_string()) };
                        }
                        if let Some(st) = msg.payload.get("status").and_then(|v| v.as_str()) {
                            b.status = st.to_string();
                        }
                        if let Some(fav) = msg.payload.get("favorite").and_then(|v| v.as_bool()) {
                            b.favorite = fav;
                        }
                        if let Some(rat) = msg.payload.get("rating").and_then(|v| v.as_u64()) {
                            b.rating = rat.min(5) as u8;
                        }
                        if let Some(tags) = msg.payload.get("tags").and_then(|v| v.as_array()) {
                            b.tags = tags.iter().filter_map(|x| x.as_str().map(|s| s.trim().to_string())).filter(|s| !s.is_empty()).collect();
                        }
                        if let Some(cids) = msg.payload.get("collection_ids").and_then(|v| v.as_array()) {
                            b.collection_ids = cids.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect();
                        }
                    }
                    s.books.clone()
                });
                ctrl.save_books_async(snap);
                ctrl.push_state();
            }
        }
        "pick_book_cover" => {
            let bid = msg.payload.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if !bid.is_empty() {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    let picked = tokio::task::spawn_blocking(|| {
                        rfd::FileDialog::new()
                            .add_filter("Images", &["png", "jpg", "jpeg", "webp", "bmp"])
                            .pick_file()
                    })
                    .await
                    .ok()
                    .flatten();
                    if let Some(img_path) = picked {
                        if let Ok(bytes) = tokio::fs::read(&img_path).await {
                            if storage::save_cover_thumbnail(&bid, &bytes).is_ok() {
                                ctrl_c.library.set_book_has_cover(&bid, true);
                                ctrl_c.push_state();
                            }
                        }
                    }
                });
            }
        }
        "delete_books" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect())
                .unwrap_or_default();
            let permanent = msg.payload.get("permanent").and_then(|v| v.as_bool()).unwrap_or(false);
            let disk = msg.payload.get("delete_disk").and_then(|v| v.as_bool()).unwrap_or(false);
            ctrl.library.delete_books(&ids, permanent, disk, false);
            let (books_snap, anns_snap) = ctrl.library.read(|s| (s.books.clone(), s.annotations.clone()));
            ctrl.rt.spawn_blocking(move || {
                let _ = storage::save_books(&books_snap);
                let _ = storage::save_annotations(&anns_snap);
            });
            ctrl.push_state();
        }
        "empty_trash" => {
            let disk = msg.payload.get("delete_disk").and_then(|v| v.as_bool()).unwrap_or(false);
            let count = ctrl.library.empty_trash(disk, false);
            let (books_snap, anns_snap) = ctrl.library.read(|s| (s.books.clone(), s.annotations.clone()));
            ctrl.rt.spawn_blocking(move || {
                let _ = storage::save_books(&books_snap);
                let _ = storage::save_annotations(&anns_snap);
            });
            ctrl.push_state();
            ctrl.toast_key("success", "toast_trash_emptied", &count.to_string());
        }
        "restore_books" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect())
                .unwrap_or_default();
            ctrl.library.restore_books(&ids, false);
            let snap = ctrl.library.read(|s| s.books.clone());
            ctrl.save_books_async(snap);
            ctrl.push_state();
        }
        "batch_status" => {
            let ids: Vec<String> = msg.payload.get("ids").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let status = msg.payload.get("status").and_then(|v| v.as_str()).unwrap_or("unread");
            let id_set: std::collections::HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
            let snap = ctrl.library.write(|s| {
                for b in &mut s.books {
                    if id_set.contains(b.id.as_str()) {
                        b.status = status.to_string();
                    }
                }
                s.books.clone()
            });
            ctrl.save_books_async(snap);
            ctrl.push_state();
        }
        "batch_favorite" => {
            let ids: Vec<String> = msg.payload.get("ids").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let fav = msg.payload.get("favorite").and_then(|v| v.as_bool()).unwrap_or(true);
            let snap = ctrl.library.batch_favorite(&ids, fav, false);
            ctrl.save_books_async(snap);
            ctrl.push_state();
        }
        "batch_add_tag" => {
            let ids: Vec<String> = msg.payload.get("ids").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let tag = msg.payload.get("tag").and_then(|v| v.as_str()).unwrap_or("");
            let snap = ctrl.library.batch_add_tag(&ids, tag, false);
            ctrl.save_books_async(snap);
            ctrl.push_state();
        }
        "batch_collection" => {
            let ids: Vec<String> = msg.payload.get("ids").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            let cid = msg.payload.get("collection_id").and_then(|v| v.as_str()).unwrap_or("");
            let assign = msg.payload.get("assign").and_then(|v| v.as_bool()).unwrap_or(true);
            for id in ids {
                ctrl.library.toggle_book_collection(&id, cid, assign, false);
            }
            let snap = ctrl.library.read(|s| s.books.clone());
            ctrl.save_books_async(snap);
            ctrl.push_state();
        }
        "scan_missing_files" => {
            let lib = ctrl.library.clone();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn_blocking(move || {
                let (missing, total) = lib.scan_missing_files();
                ctrl_c.push_state();
                ctrl_c.toast_key("info", "toast_missing_scan", &format!("{missing}/{total}"));
            });
        }
        "remove_missing_books" => {
            let removed = ctrl.library.remove_missing_books(false);
            let (books_snap, anns_snap) = ctrl.library.read(|s| (s.books.clone(), s.annotations.clone()));
            ctrl.rt.spawn_blocking(move || {
                let _ = storage::save_books(&books_snap);
                let _ = storage::save_annotations(&anns_snap);
            });
            ctrl.push_state();
            ctrl.toast_key("success", "toast_missing_removed", &removed.to_string());
        }
        "find_duplicates" => {
            let groups = ctrl.library.find_duplicate_groups();
            let cnt = groups.len();
            ctrl.toast_key("info", "toast_dups_found", &cnt.to_string());
            if let Ok(gj) = serde_json::to_string(&groups) {
                ctrl.eval_js(format!(
                    "window.__stormOnDuplicatesFound && window.__stormOnDuplicatesFound({gj});"
                ));
            }
        }
        "export_catalog" => {
            let fmt = msg.payload.get("format").and_then(|v| v.as_str()).unwrap_or("csv").to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let books = ctrl_c.library.read(|s| s.books.clone());
                let data = if fmt == "json" {
                    storage::export_catalog_json(&books).unwrap_or_default()
                } else {
                    storage::export_catalog_csv(&books)
                };
                let ext = if fmt == "json" { "json" } else { "csv" };
                let label = if fmt == "json" { "JSON" } else { "CSV" };
                let saved = tokio::task::spawn_blocking(move || {
                    let ts = chrono::Local::now().format("%Y%m%d");
                    let dest = rfd::FileDialog::new()
                        .set_file_name(&format!("STORM_READER_Catalog_{ts}.{ext}"))
                        .add_filter(label, &[ext])
                        .save_file()?;
                    std::fs::write(&dest, data.as_bytes()).ok()?;
                    Some(dest)
                })
                .await
                .ok()
                .flatten();
                if let Some(p) = saved {
                    ctrl_c.toast_key("success", "toast_exported", &p.display().to_string());
                }
            });
        }
        "save_quote_card" => {
            let b64 = msg.payload.get("data_url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let payload_b64 = b64.strip_prefix("data:image/png;base64,").unwrap_or(&b64).to_string();
            if !payload_b64.is_empty() && payload_b64.len() <= 12 * 1024 * 1024 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    use base64::Engine;
                    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(payload_b64.trim()) else {
                        return;
                    };
                    if bytes.len() > 8 * 1024 * 1024 {
                        return;
                    }
                    let saved = tokio::task::spawn_blocking(move || {
                        let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
                        let dest = rfd::FileDialog::new()
                            .set_file_name(&format!("STORM_READER_Quote_{ts}.png"))
                            .add_filter("PNG Image", &["png"])
                            .save_file()?;
                        std::fs::write(&dest, &bytes).ok()?;
                        Some(dest)
                    })
                    .await
                    .ok()
                    .flatten();
                    if let Some(p) = saved {
                        ctrl_c.toast_key("success", "toast_quote_card_saved", &p.display().to_string());
                    }
                });
            }
        }
        "create_collection" => {
            let name = msg.payload.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let desc = msg.payload.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let color = msg.payload.get("color").and_then(|v| v.as_str()).unwrap_or("#8b5cf6").to_string();
            let icon = msg.payload.get("icon").and_then(|v| v.as_str()).unwrap_or("folder").to_string();
            let assign_book = msg.payload.get("assign_book_id").and_then(|v| v.as_str()).map(|s| s.to_string());
            if !name.trim().is_empty() {
                let col = ctrl.library.create_collection(name, desc, color, icon, true);
                if let Some(bid) = assign_book {
                    ctrl.library.toggle_book_collection(&bid, &col.id, true, true);
                }
                ctrl.push_state();
            }
        }
        "update_collection" => {
            let id = msg.payload.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let name = msg.payload.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let desc = msg.payload.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let color = msg.payload.get("color").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let icon = msg.payload.get("icon").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if !id.is_empty() {
                ctrl.library.update_collection(id, name, desc, color, icon, true);
                ctrl.push_state();
            }
        }
        "delete_collection" => {
            if let Some(id) = msg.payload.get("id").and_then(|v| v.as_str()) {
                ctrl.library.delete_collection(id, true);
                ctrl.push_state();
            }
        }
        "toggle_book_collection" => {
            let bid = msg.payload.get("book_id").and_then(|v| v.as_str()).unwrap_or("");
            let cid = msg.payload.get("collection_id").and_then(|v| v.as_str()).unwrap_or("");
            let assign = msg.payload.get("assign").and_then(|v| v.as_bool()).unwrap_or(true);
            if !bid.is_empty() && !cid.is_empty() {
                ctrl.library.toggle_book_collection(bid, cid, assign, true);
                ctrl.push_state();
            }
        }
        "add_annotation" => {
            if let Ok(ann) = serde_json::from_value::<AnnotationRecord>(msg.payload) {
                ctrl.library.add_annotation(ann, true);
                ctrl.push_state();
            }
        }
        "delete_annotation" => {
            if let Some(id) = msg.payload.get("id").and_then(|v| v.as_str()) {
                ctrl.library.delete_annotation(id, true);
                ctrl.push_state();
            }
        }
        "export_annotations" => {
            let book_id = msg.payload.get("book_id").and_then(|v| v.as_str()).map(|s| s.to_string());
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let md = ctrl_c.library.export_annotations_markdown(book_id.as_deref());
                let saved = tokio::task::spawn_blocking(move || {
                    let path = rfd::FileDialog::new()
                        .set_file_name("storm_reader_notes.md")
                        .add_filter("Markdown", &["md", "txt"])
                        .save_file()?;
                    std::fs::write(&path, md.as_bytes()).ok()?;
                    Some(path)
                })
                .await
                .ok()
                .flatten();
                if let Some(p) = saved {
                    ctrl_c.toast_key("success", "toast_exported", &p.display().to_string());
                }
            });
        }
        "export_backup" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let saved = tokio::task::spawn_blocking(|| {
                    let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
                    let dest = rfd::FileDialog::new()
                        .set_file_name(&format!("STORM READER Backup {ts}.zip"))
                        .add_filter("ZIP Backup", &["zip"])
                        .save_file()?;
                    storage::export_backup_zip(&dest, &storage::data_dir()).ok()?;
                    Some(dest)
                })
                .await
                .ok()
                .flatten();
                if let Some(p) = saved {
                    ctrl_c.toast_key("success", "toast_backup_saved", &p.display().to_string());
                }
            });
        }
        "import_backup" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let restored = tokio::task::spawn_blocking(|| {
                    let src = rfd::FileDialog::new()
                        .add_filter("ZIP Backup", &["zip"])
                        .pick_file()?;
                    storage::import_backup_zip(&src, &storage::data_dir()).ok()
                })
                .await
                .ok()
                .flatten();
                if let Some(n) = restored {
                    ctrl_c.library.reload_from_disk();
                    ctrl_c.push_state();
                    ctrl_c.toast_key("success", "toast_backup_restored", &n.to_string());
                }
            });
        }
        "show_in_explorer" => {
            if let Some(p) = msg.payload.get("path").and_then(|v| v.as_str()) {
                #[cfg(target_os = "windows")]
                {
                    let _ = std::process::Command::new("explorer.exe")
                        .arg(format!("/select,{p}"))
                        .spawn();
                }
            }
        }
        "copy_text" => {
            if let Some(txt) = msg.payload.get("text").and_then(|v| v.as_str()) {
                let _ = copy_text_to_clipboard(txt);
            }
        }
        "open_url" => {
            if let Some(u) = msg.payload.get("url").and_then(|v| v.as_str()) {
                if u.starts_with("https://") || u.starts_with("http://") {
                    let _ = open::that(u);
                }
            }
        }
        "check_updates" => ctrl.spawn_check_updates(true),
        "download_update" => {
            // Security (Law #45): NEVER trust arbitrary URL from IPC; use only verified update_info
            let maybe_info = ctrl.update_info.lock().unwrap_or_else(|e| e.into_inner()).clone();
            if let Some(info) = maybe_info {
                if !info.download_url.is_empty() && info.has_update {
                    let ctrl_c = ctrl.clone();
                    ctrl.rt.spawn(async move {
                        let proxy = ctrl_c.proxy.clone();
                        let res = updater::download_installer(&ctrl_c.http, &info, |d, t, pct| {
                            let _ = proxy.send_event(UserEvent::UpdateDownloadProgress {
                                downloaded: d,
                                total: t,
                                percent: pct,
                                status: "downloading".to_string(),
                            });
                        })
                        .await;
                        match res {
                            Ok(installer_path) => {
                                let _ = ctrl_c.proxy.send_event(UserEvent::UpdateDownloadProgress {
                                    downloaded: 0,
                                    total: 0,
                                    percent: 100,
                                    status: "launching".to_string(),
                                });
                                let _ = open::that(&installer_path);
                                tokio::time::sleep(Duration::from_millis(600)).await;
                                let _ = ctrl_c.proxy.send_event(UserEvent::ExitApp);
                            }
                            Err(e) => {
                                ctrl_c.toast("error", &e);
                            }
                        }
                    });
                }
            }
        }
        // ==================== SELFPUB (LitRes Authors) ====================
        "selfpub_login" => {
            let email = msg.payload.get("email").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let password = msg.payload.get("password").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let res = ctrl_c.selfpub.login(&email, &password).await;
                match res {
                    Ok(st) => {
                        let j = serde_json::to_string(&st).unwrap_or_else(|_| "{}".to_string());
                        ctrl_c.eval_js(format!("window.__stormSelfPubAuth && window.__stormSelfPubAuth(true, {j});"));
                        ctrl_c.push_state();
                    }
                    Err(e) => {
                        let ej = serde_json::to_string(&e).unwrap_or_else(|_| "\"Error\"".to_string());
                        ctrl_c.eval_js(format!("window.__stormSelfPubAuth && window.__stormSelfPubAuth(false, {ej});"));
                    }
                }
            });
        }
        "selfpub_login_cookie" => {
            let cookie = msg.payload.get("cookie").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.login_with_cookie_header(&cookie).await {
                    Ok(st) => {
                        let j = serde_json::to_string(&st).unwrap_or_else(|_| "{}".to_string());
                        ctrl_c.eval_js(format!("window.__stormSelfPubAuth && window.__stormSelfPubAuth(true, {j});"));
                        ctrl_c.push_state();
                    }
                    Err(e) => {
                        let ej = serde_json::to_string(&e).unwrap_or_else(|_| "\"Error\"".to_string());
                        ctrl_c.eval_js(format!("window.__stormSelfPubAuth && window.__stormSelfPubAuth(false, {ej});"));
                    }
                }
            });
        }
        "selfpub_logout" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _ = ctrl_c.selfpub.logout().await;
                ctrl_c.push_state();
            });
        }
        "selfpub_check_session" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _ = ctrl_c.selfpub.fetch_my_info().await;
                ctrl_c.push_state();
            });
        }
        "selfpub_list_books" => {
            let state = msg.payload.get("state").and_then(|v| v.as_str()).unwrap_or("unpublished").to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.list_my_books(&state).await {
                    Ok(books) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubBooksLoaded { state, books });
                    }
                    Err(e) => ctrl_c.toast("error", &e),
                }
            });
        }
        "selfpub_create_book" => {
            let title = msg.payload.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let is_draft = msg.payload.get("is_draft").and_then(|v| v.as_bool()).unwrap_or(false);
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.create_book(&title, is_draft).await {
                    Ok(target) => {
                        let tj = json!({
                            "book_id": target.book_id,
                            "editor_url": target.editor_url,
                            "master_url": target.master_url
                        });
                        ctrl_c.eval_js(format!("window.__stormSelfPubCreated && window.__stormSelfPubCreated({tj});"));
                    }
                    Err(e) => ctrl_c.toast("error", &e),
                }
            });
        }
        "selfpub_preview" => {
            let bid = msg.payload.get("book_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let opts: SelfPubPushOptions = msg
                .payload
                .get("options")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let Some(book) = ctrl_c.library.get_book(&bid) else {
                    return;
                };
                let lib = ctrl_c.library.clone();
                let bid_c = bid.clone();
                let res = tokio::task::spawn_blocking(move || {
                    let content = lib.load_content_cached(&bid_c)?;
                    let preview = selfpub::build_preview(&content, &opts);
                    let has_cov = formats::extract_original_cover(Path::new(&book.file_path), &book.format).is_some()
                        || storage::cover_path_for(&book.id).exists();
                    let auto_meta = selfpub_meta::analyze_book(
                        &book.title,
                        book.description.as_deref(),
                        &book.genres,
                        &content,
                        selfpub_meta::bundled_genres(),
                        has_cov,
                    );
                    Ok::<_, String>((preview, auto_meta))
                })
                .await;
                if let Ok(Ok((preview, auto_meta))) = res {
                    let pj = serde_json::to_string(&preview).unwrap_or_else(|_| "{}".to_string());
                    let mj = serde_json::to_string(&auto_meta).unwrap_or_else(|_| "{}".to_string());
                    ctrl_c.eval_js(format!(
                        "window.__stormSelfPubPreview && window.__stormSelfPubPreview({pj}); window.__stormSelfPubAutoMeta && window.__stormSelfPubAutoMeta({mj});"
                    ));
                } else if let Ok(Err(e)) = res {
                    ctrl_c.toast("error", &e);
                }
            });
        }
        "selfpub_sync_meta" => {
            let bid = msg.payload.get("book_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let url = msg.payload.get("editor_url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let opts: SelfPubPushOptions = msg
                .payload
                .get("options")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let Some(book) = ctrl_c.library.get_book(&bid) else {
                    let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubMetaSyncDone(Err("Book not found".to_string())));
                    return;
                };
                let target = match selfpub::parse_editor_url(&url) {
                    Ok(t) => t,
                    Err(e) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubMetaSyncDone(Err(e)));
                        return;
                    }
                };
                let lib = ctrl_c.library.clone();
                let bid_c = bid.clone();
                let content = match tokio::task::spawn_blocking(move || lib.load_content_cached(&bid_c)).await {
                    Ok(Ok(c)) => c,
                    Ok(Err(e)) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubMetaSyncDone(Err(e)));
                        return;
                    }
                    Err(e) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubMetaSyncDone(Err(e.to_string())));
                        return;
                    }
                };
                let res = ctrl_c
                    .selfpub
                    .sync_book_master_card(
                        target.book_id,
                        Path::new(&book.file_path),
                        &book.format,
                        &book.id,
                        &book.title,
                        book.description.as_deref(),
                        &book.genres,
                        &content,
                        &opts,
                    )
                    .await;
                let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubMetaSyncDone(res));
            });
        }
        "selfpub_push" => {
            let bid = msg.payload.get("book_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let url = msg.payload.get("editor_url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let opts: SelfPubPushOptions = msg
                .payload
                .get("options")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let Some(book) = ctrl_c.library.get_book(&bid) else {
                    let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubPushDone(Err("Book not found".to_string())));
                    return;
                };
                let lib = ctrl_c.library.clone();
                let bid_c = bid.clone();
                let content = match tokio::task::spawn_blocking(move || lib.load_content_cached(&bid_c)).await {
                    Ok(Ok(c)) => c,
                    Ok(Err(e)) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubPushDone(Err(e)));
                        return;
                    }
                    Err(e) => {
                        let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubPushDone(Err(e.to_string())));
                        return;
                    }
                };
                let proxy = ctrl_c.proxy.clone();
                let res = ctrl_c
                    .selfpub
                    .push_book_to_editor(
                        &url,
                        Path::new(&book.file_path),
                        &book.format,
                        &book.id,
                        book.description.as_deref(),
                        &book.genres,
                        &content,
                        &opts,
                        move |stage, done, total, message| {
                            let _ = proxy.send_event(UserEvent::SelfPubProgress {
                                stage,
                                done,
                                total,
                                message,
                            });
                        },
                    )
                    .await;
                let _ = ctrl_c.proxy.send_event(UserEvent::SelfPubPushDone(res));
            });
        }
        "selfpub_publish" => {
            let book_id = msg.payload.get("book_id").and_then(|v| v.as_u64()).unwrap_or(0);
            if book_id > 0 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    match ctrl_c.selfpub.publish_book(book_id).await {
                        Ok(_) => {
                            ctrl_c.eval_js(format!("window.__stormSelfPubPublished && window.__stormSelfPubPublished(true, {book_id});"));
                        }
                        Err(e) => {
                            let ej = serde_json::to_string(&e).unwrap_or_else(|_| "\"Error\"".to_string());
                            ctrl_c.eval_js(format!("window.__stormSelfPubPublished && window.__stormSelfPubPublished(false, {ej});"));
                        }
                    }
                });
            }
        }
        "selfpub_update_meta" => {
            let book_id = msg.payload.get("book_id").and_then(|v| v.as_u64()).unwrap_or(0);
            let title = msg.payload.get("title").and_then(|v| v.as_str()).map(|s| s.to_string());
            let ann = msg.payload.get("annotation").and_then(|v| v.as_str()).map(|s| s.to_string());
            if book_id > 0 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    match ctrl_c.selfpub.update_book_meta(book_id, title.as_deref(), ann.as_deref()).await {
                        Ok(_) => ctrl_c.toast("success", "SelfPub metadata updated"),
                        Err(e) => ctrl_c.toast("error", &e),
                    }
                });
            }
        }
        _ => {}
    }
}

fn main() {
    if std::env::args().any(|a| a == "--self-test") {
        if let Err(e) = run_self_test() {
            eprintln!("Self-test failed: {e}");
            std::process::exit(1);
        }
        return;
    }

    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let aumid = to_wide("STORM.READER");
        let _ = SetCurrentProcessExplicitAppUserModelID(aumid.as_ptr());
    }

    let cli_file = extract_cli_file_arg();
    if activate_existing_instance(cli_file.as_deref()) {
        return;
    }

    let rt = Arc::new(
        tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .worker_threads(3)
            .build()
            .expect("Failed to start Tokio runtime"),
    );

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .expect("Failed to create HTTP client");

    let library = LibraryEngine::load();
    let selfpub = SelfPubClient::new(http.clone());
    let settings = library.read(|s| s.settings.clone());

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let (server_port, session_token, _srv_handle) = rt
        .block_on(web::start_local_server(library.clone(), Some(proxy.clone())))
        .expect("Failed to start local HTTP server");
    storage::write_runtime_endpoint(server_port, &session_token);

    let tray_handle = tray::spawn_tray(
        proxy.clone(),
        &settings.theme,
        &settings.accent,
        &settings.language,
    );

    let ctrl = AppController {
        library: library.clone(),
        selfpub,
        http,
        rt: Arc::clone(&rt),
        proxy: proxy.clone(),
        update_info: Arc::new(Mutex::new(None)),
        server_port,
    };

    // Law #33: Strictly clean ALL CAPS title without version or counters in OS window/taskbar/tray
    let clean_title = "STORM READER";
    let mut wb = WindowBuilder::new()
        .with_title(clean_title)
        .with_decorations(false)
        .with_transparent(false)
        .with_visible(false);
    if let Some(icon) = load_window_icon() {
        wb = wb.with_window_icon(Some(icon));
    }
    let window = wb.build(&event_loop).expect("Failed to create window");
    let win_hwnd = window.hwnd();
    unsafe {
        let dark: i32 = if settings.theme == "day" { 0 } else { 1 };
        let _ = DwmSetWindowAttribute(
            win_hwnd as HWND,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_DROPFILES_MSG, MSGFLT_ALLOW, ptr::null_mut());
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_COPYDATA_MSG, MSGFLT_ALLOW, ptr::null_mut());
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_COPYGLOBALDATA_MSG, MSGFLT_ALLOW, ptr::null_mut());
    }
    apply_compact_mode(&window, settings.compact_mode, settings.always_on_top);

    let taskbar_ctrl = taskbar::TaskbarController::new();
    taskbar_ctrl.set_thumbnail_tooltip(win_hwnd, clean_title);

    let ipc_ctrl = ctrl.clone();
    let dnd_ctrl = ctrl.clone();
    let dnd_proxy = proxy.clone();
    let allowed_origin = format!("http://127.0.0.1:{server_port}/");
    let allowed_origin_nav = allowed_origin.clone();
    let mut web_context = WebContext::new(Some(storage::webview_data_dir()));
    let wv_builder = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_background_color(models::theme_bg_rgba(&settings.theme))
        .with_url(format!("http://127.0.0.1:{server_port}/?token={session_token}"))
        .with_navigation_handler(move |url| {
            url.starts_with(&allowed_origin_nav) || url == "about:blank"
        })
        .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
        .with_ipc_handler(move |req| {
            if let Ok(msg) = serde_json::from_str::<IpcMessage>(req.body()) {
                handle_ipc(&ipc_ctrl, msg);
            }
        })
        .with_drag_drop_handler(move |ev| {
            match ev {
                DragDropEvent::Enter { .. } => {
                    let _ = dnd_proxy.send_event(UserEvent::EvalJs(
                        "window.__stormDragOverlay && window.__stormDragOverlay(true);".to_string(),
                    ));
                }
                DragDropEvent::Leave => {
                    let _ = dnd_proxy.send_event(UserEvent::EvalJs(
                        "window.__stormDragOverlay && window.__stormDragOverlay(false);".to_string(),
                    ));
                }
                DragDropEvent::Drop { paths, .. } => {
                    let _ = dnd_proxy.send_event(UserEvent::EvalJs(
                        "window.__stormDragOverlay && window.__stormDragOverlay(false);".to_string(),
                    ));
                    dnd_ctrl.spawn_import_paths(paths, false);
                }
                _ => {}
            }
            true
        });
    #[cfg(not(debug_assertions))]
    let wv_builder = wv_builder.with_devtools(false);
    let webview = wv_builder.build(&window).expect("Failed to initialize WebView2");

    // Safety fallback reveal + startup background tasks
    let init_proxy = proxy.clone();
    let init_ctrl = ctrl.clone();
    let auto_scan = settings.auto_scan_on_start;
    let watch_folders = settings.watch_folders.clone();
    let auto_upd = settings.auto_check_updates;
    rt.spawn(async move {
        tokio::time::sleep(Duration::from_millis(2200)).await;
        let _ = init_proxy.send_event(UserEvent::UiReady);
        if let Some(fp) = cli_file {
            init_ctrl.spawn_import_paths(vec![PathBuf::from(fp)], true);
        }
        if auto_scan && !watch_folders.is_empty() {
            init_ctrl.spawn_import_specs(
                watch_folders
                    .into_iter()
                    .map(|w| (PathBuf::from(w.path), w.recursive))
                    .collect(),
                false,
            );
        }
        if auto_upd {
            tokio::time::sleep(Duration::from_secs(2)).await;
            init_ctrl.spawn_check_updates(false);
        }
    });

    let mut shown_once = false;
    event_loop.run(move |event, _, control_flow| {
        let _ = &web_context;
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                // Laws #1 & #34: configurable Close-to-Tray
                if ctrl.library.read(|s| s.settings.close_to_tray) {
                    window.set_visible(false);
                } else {
                    storage::clear_runtime_port();
                    tray_handle.shutdown();
                    *control_flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(ue) => match ue {
                UserEvent::UiReady => {
                    if !shown_once {
                        shown_once = true;
                        window.set_visible(true);
                        window.set_focus();
                    }
                }
                UserEvent::ShowWindow => {
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    window.set_focus();
                }
                UserEvent::HideToTray => {
                    window.set_visible(false);
                }
                UserEvent::MinimizeWindow => {
                    window.set_minimized(true);
                }
                UserEvent::ToggleMaximizeWindow => {
                    window.set_maximized(!window.is_maximized());
                    let is_max = window.is_maximized();
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormOnMaxState && window.__stormOnMaxState({});",
                        if is_max { "true" } else { "false" }
                    ));
                }
                UserEvent::SetFullscreen(on) => {
                    window.set_fullscreen(if on {
                        Some(tao::window::Fullscreen::Borderless(None))
                    } else {
                        None
                    });
                }
                UserEvent::ToggleCompact => {
                    let (compact, top) = ctrl.library.write(|s| {
                        s.settings.compact_mode = !s.settings.compact_mode;
                        let _ = storage::save_settings(&s.settings);
                        (s.settings.compact_mode, s.settings.always_on_top)
                    });
                    apply_compact_mode(&window, compact, top);
                    ctrl.push_state();
                }
                UserEvent::DragWindow => {
                    let _ = window.drag_window();
                }
                UserEvent::DragResizeWindow(dir) => {
                    let _ = window.drag_resize_window(dir);
                }
                UserEvent::PushState(payload) => {
                    tray_handle.update_theme(
                        &payload.settings.theme,
                        &payload.settings.accent,
                        &payload.settings.language,
                    );
                    unsafe {
                        let dark: i32 = if payload.settings.theme == "day" { 0 } else { 1 };
                        let _ = DwmSetWindowAttribute(
                            win_hwnd as HWND,
                            DWMWA_USE_IMMERSIVE_DARK_MODE,
                            &dark as *const i32 as *const _,
                            std::mem::size_of::<i32>() as u32,
                        );
                    }
                    // Law #33: strictly clean name in tray and taskbar tooltips (no version, no counter)
                    tray_handle.update_tooltip("STORM READER");
                    taskbar_ctrl.set_thumbnail_tooltip(win_hwnd, "STORM READER");
                    if let Ok(json_str) = serde_json::to_string(&*payload) {
                        let _ = webview.evaluate_script(&format!(
                            "window.__stormOnState && window.__stormOnState({json_str});"
                        ));
                    }
                }
                UserEvent::ToastMessage { kind, text } => {
                    let kj = serde_json::to_string(&kind).unwrap_or_else(|_| "\"info\"".to_string());
                    let tj = serde_json::to_string(&text).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormToast && window.__stormToast({kj}, {tj});"
                    ));
                }
                UserEvent::ToastKey { kind, key, arg } => {
                    let kj = serde_json::to_string(&kind).unwrap_or_else(|_| "\"info\"".to_string());
                    let keyj = serde_json::to_string(&key).unwrap_or_else(|_| "\"\"".to_string());
                    let aj = serde_json::to_string(&arg).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormToastKey && window.__stormToastKey({kj}, {keyj}, {aj});"
                    ));
                }
                UserEvent::ImportProgress { done, total, label } => {
                    taskbar_ctrl.set_progress(win_hwnd, done as u64, total as u64);
                    let lj = serde_json::to_string(&label).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormImportProgress && window.__stormImportProgress({done}, {total}, {lj});"
                    ));
                }
                UserEvent::UpdateCheckDone(info) => {
                    if let Ok(j) = serde_json::to_string(&info) {
                        let _ = webview.evaluate_script(&format!(
                            "window.__stormOnUpdateChecked && window.__stormOnUpdateChecked({j});"
                        ));
                    }
                }
                UserEvent::UpdateDownloadProgress {
                    downloaded,
                    total,
                    percent,
                    status,
                } => {
                    taskbar_ctrl.set_progress(win_hwnd, percent as u64, 100);
                    let sj = serde_json::to_string(&status).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormUpdateDownload && window.__stormUpdateDownload({downloaded}, {total}, {percent}, {sj});"
                    ));
                }
                UserEvent::OpenFileFromExternal(fp) => {
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    window.set_focus();
                    ctrl.spawn_import_paths(vec![PathBuf::from(fp)], true);
                }
                UserEvent::TriggerImportFromTray => {
                    shown_once = true;
                    window.set_visible(true);
                    window.set_focus();
                    handle_ipc(
                        &ctrl,
                        IpcMessage {
                            cmd: "pick_books".to_string(),
                            payload: Value::Null,
                        },
                    );
                }
                UserEvent::TriggerUpdateCheckFromTray => {
                    shown_once = true;
                    window.set_visible(true);
                    window.set_focus();
                    ctrl.spawn_check_updates(true);
                }
                UserEvent::TaskbarProgress { done, total } => {
                    taskbar_ctrl.set_progress(win_hwnd, done, total);
                }
                UserEvent::SelfPubProgress {
                    stage,
                    done,
                    total,
                    message,
                } => {
                    let sj = serde_json::to_string(&stage).unwrap_or_else(|_| "\"\"".to_string());
                    let mj = serde_json::to_string(&message).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormSelfPubProgress && window.__stormSelfPubProgress({sj}, {done}, {total}, {mj});"
                    ));
                }
                UserEvent::SelfPubPushDone(res) => {
                    let js = match res {
                        Ok(r) => {
                            let j = serde_json::to_string(&r).unwrap_or_else(|_| "{}".to_string());
                            format!("window.__stormSelfPubDone && window.__stormSelfPubDone(true, {j});")
                        }
                        Err(e) => {
                            let j = serde_json::to_string(&e).unwrap_or_else(|_| "\"Error\"".to_string());
                            format!("window.__stormSelfPubDone && window.__stormSelfPubDone(false, {j});")
                        }
                    };
                    let _ = webview.evaluate_script(&js);
                }
                UserEvent::SelfPubMetaSyncDone(res) => {
                    let js = match res {
                        Ok((meta, verify)) => {
                            let mj = serde_json::to_string(&meta).unwrap_or_else(|_| "{}".to_string());
                            let vj = serde_json::to_string(&verify).unwrap_or_else(|_| "{}".to_string());
                            format!("window.__stormSelfPubMetaSyncDone && window.__stormSelfPubMetaSyncDone(true, {mj}, {vj});")
                        }
                        Err(e) => {
                            let j = serde_json::to_string(&e).unwrap_or_else(|_| "\"Error\"".to_string());
                            format!("window.__stormSelfPubMetaSyncDone && window.__stormSelfPubMetaSyncDone(false, {j});")
                        }
                    };
                    let _ = webview.evaluate_script(&js);
                }
                UserEvent::SelfPubBooksLoaded { state, books } => {
                    let sj = serde_json::to_string(&state).unwrap_or_else(|_| "\"\"".to_string());
                    let bj = serde_json::to_string(&books).unwrap_or_else(|_| "[]".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormSelfPubBooks && window.__stormSelfPubBooks({sj}, {bj});"
                    ));
                }
                UserEvent::EvalJs(script) => {
                    let _ = webview.evaluate_script(&script);
                }
                UserEvent::ExitApp => {
                    storage::clear_runtime_port();
                    tray_handle.shutdown();
                    *control_flow = ControlFlow::Exit;
                }
            },
            _ => {}
        }
    });
}
