#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use storm_reader_core::ipc::{handle_ipc, AppController, HostBridge, IpcMessage};
use storm_reader_core::library::LibraryEngine;
use storm_reader_core::models::{self, UserEvent};
use storm_reader_core::selfpub::SelfPubClient;
use storm_reader_core::{selfpub, selfpub_meta, storage, taskbar, tray, updater, web};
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
use windows_sys::Win32::System::Threading::{AttachThreadInput, CreateMutexW, GetCurrentThreadId};
use windows_sys::Win32::UI::HiDpi::{
    SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows_sys::Win32::UI::Shell::{
    SHChangeNotify, SetCurrentProcessExplicitAppUserModelID, SHCNE_ASSOCCHANGED, SHCNF_IDLIST,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, BringWindowToTop, ChangeWindowMessageFilterEx, EnumWindows,
    GetClassNameW, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
    IsZoomed,
    IsWindow, SetForegroundWindow, SetWindowPos, ShowWindow, HWND_NOTOPMOST, HWND_TOPMOST,
    MSGFLT_ALLOW, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_MAXIMIZE, SW_RESTORE, SW_SHOW,
};
use wry::{DragDropEvent, WebContext, WebViewBuilder};

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const WM_COPYGLOBALDATA_MSG: u32 = 0x0049;
const WM_COPYDATA_MSG: u32 = 0x004A;
const WM_DROPFILES_MSG: u32 = 0x0233;
const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;

#[derive(Clone)]
struct WindowDialogState {
    owner_hwnd: Arc<AtomicIsize>,
    maximized: Arc<AtomicBool>,
    fullscreen: Arc<AtomicBool>,
    dialog_open: Arc<AtomicBool>,
}

impl WindowDialogState {
    fn new() -> Self {
        Self {
            owner_hwnd: Arc::new(AtomicIsize::new(0)),
            maximized: Arc::new(AtomicBool::new(false)),
            fullscreen: Arc::new(AtomicBool::new(false)),
            dialog_open: Arc::new(AtomicBool::new(false)),
        }
    }

    fn begin_dialog(&self) -> (bool, bool) {
        self.dialog_open.store(true, Ordering::SeqCst);
        let hwnd = self.owner_hwnd.load(Ordering::SeqCst);
        let zoomed = if hwnd != 0 {
            unsafe { IsZoomed(hwnd as HWND) != 0 }
        } else {
            false
        };
        let was_max = self.maximized.load(Ordering::SeqCst) || zoomed;
        let was_fs = self.fullscreen.load(Ordering::SeqCst);
        (was_max, was_fs)
    }

    fn end_dialog(&self, proxy: &EventLoopProxy<UserEvent>, was_max: bool, was_fs: bool) {
        self.dialog_open.store(false, Ordering::SeqCst);
        if was_max || was_fs {
            let _ = proxy.send_event(UserEvent::RestoreWindowState {
                maximized: was_max,
                fullscreen: was_fs,
            });
        }
    }
}

struct WindowsHostBridge {
    proxy: EventLoopProxy<UserEvent>,
    win_state: WindowDialogState,
}

impl HostBridge for WindowsHostBridge {
    fn platform(&self) -> &'static str {
        "windows"
    }

    fn emit_event(&self, event: UserEvent) {
        let _ = self.proxy.send_event(event);
    }

    fn pick_books(&self, ctrl: AppController) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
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
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(files) = picked {
                ctrl.spawn_import_paths(files, false);
            }
        });
    }

    fn pick_folder(&self, ctrl: AppController, add_watch: bool, recursive: bool) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let picked = tokio::task::spawn_blocking(|| rfd::FileDialog::new().pick_folder())
                .await
                .ok()
                .flatten();
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(folder) = picked {
                if add_watch {
                    let fstr = folder.to_string_lossy().to_string();
                    let s_snap = ctrl.library.write(|s| {
                        if let Some(existing) =
                            s.settings.watch_folders.iter_mut().find(|w| w.path == fstr)
                        {
                            existing.recursive = recursive;
                        } else {
                            s.settings.watch_folders.push(models::WatchFolder {
                                path: fstr,
                                recursive,
                            });
                        }
                        s.settings.scan_recursive_default = recursive;
                        s.settings.device_watch_folders.insert(
                            storage::current_device_id(),
                            s.settings.watch_folders.clone(),
                        );
                        s.settings.clone()
                    });
                    ctrl.save_settings_async(s_snap);
                }
                ctrl.spawn_import_specs(vec![(folder, recursive)], false);
            }
        });
    }

    fn pick_book_cover(&self, ctrl: AppController, bid: String) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let picked = tokio::task::spawn_blocking(|| {
                rfd::FileDialog::new()
                    .add_filter("Images", &["png", "jpg", "jpeg", "webp", "bmp"])
                    .pick_file()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(img_path) = picked {
                if let Ok(bytes) = tokio::fs::read(&img_path).await {
                    if storage::save_cover_thumbnail(&bid, &bytes).is_ok() {
                        ctrl.library.set_book_has_cover(&bid, true);
                        ctrl.push_state();
                    }
                }
            }
        });
    }

    fn export_catalog(&self, ctrl: AppController, fmt: String) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let books = ctrl.library.read(|s| s.books.clone());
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
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(p) = saved {
                ctrl.toast_key("success", "toast_exported", &p.display().to_string());
            }
        });
    }

    fn save_quote_card(&self, ctrl: AppController, bytes: Vec<u8>) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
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
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(p) = saved {
                ctrl.toast_key("success", "toast_quote_card_saved", &p.display().to_string());
            }
        });
    }

    fn export_annotations(&self, ctrl: AppController, book_id: Option<String>) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let md = ctrl.library.export_annotations_markdown(book_id.as_deref());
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
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(p) = saved {
                ctrl.toast_key("success", "toast_exported", &p.display().to_string());
            }
        });
    }

    fn export_backup(&self, ctrl: AppController) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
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
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(p) = saved {
                ctrl.toast_key("success", "toast_backup_saved", &p.display().to_string());
            }
        });
    }

    fn import_backup(&self, ctrl: AppController) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let restored = tokio::task::spawn_blocking(|| {
                let src = rfd::FileDialog::new()
                    .add_filter("ZIP Backup", &["zip"])
                    .pick_file()?;
                storage::import_backup_zip(&src, &storage::data_dir()).ok()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(n) = restored {
                ctrl.library.reload_from_disk();
                ctrl.push_state();
                ctrl.toast_key("success", "toast_backup_restored", &n.to_string());
            }
        });
    }

    fn show_in_explorer(&self, path: String) {
        if path.is_empty() || path.chars().any(|c| c.is_control()) {
            return;
        }
        let raw_p = std::path::Path::new(&path);
        let Ok(canon) = std::fs::canonicalize(raw_p) else {
            return;
        };
        let clean = canon.to_string_lossy().trim_start_matches(r"\\?\").to_string();
        let mut cmd = std::process::Command::new("explorer.exe");
        if canon.is_dir() {
            cmd.arg(&clean);
        } else {
            cmd.arg(format!("/select,{clean}"));
        }
        let _ = cmd.spawn();
    }

    fn copy_text(&self, text: String) {
        let _ = copy_text_to_clipboard(&text);
    }

    fn open_url(&self, url: String) {
        let _ = open::that(url);
    }

    fn associate_book_formats(&self, ctrl: AppController) {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            let exe = std::env::current_exe().unwrap_or_default();
            let exe_str = exe.to_string_lossy().to_string();
            let mut ok = true;
            for ext in [".epub", ".fb2", ".pdf", ".djvu", ".mobi", ".azw3", ".cbz"] {
                let s1 = std::process::Command::new("reg.exe")
                    .creation_flags(CREATE_NO_WINDOW)
                    .args([
                        "add",
                        &format!(r"HKCU\Software\Classes\{ext}"),
                        "/ve",
                        "/d",
                        "STORM.READER.Book",
                        "/f",
                    ])
                    .output()
                    .map(|o| o.status.success())
                    .unwrap_or(false);
                ok = ok && s1;
            }
            let s2 = std::process::Command::new("reg.exe")
                .creation_flags(CREATE_NO_WINDOW)
                .args([
                    "add",
                    r"HKCU\Software\Classes\STORM.READER.Book\shell\open\command",
                    "/ve",
                    "/d",
                    &format!("\"{exe_str}\" \"%1\""),
                    "/f",
                ])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false);
            let _ = std::process::Command::new("reg.exe")
                .creation_flags(CREATE_NO_WINDOW)
                .args([
                    "add",
                    r"HKCU\Software\Classes\STORM.READER.Book\DefaultIcon",
                    "/ve",
                    "/d",
                    &format!("\"{exe_str}\",0"),
                    "/f",
                ])
                .output();
            unsafe {
                SHChangeNotify(SHCNE_ASSOCCHANGED as i32, SHCNF_IDLIST, ptr::null(), ptr::null());
            }
            if ok && s2 {
                ctrl.toast_key("success", "toast_assoc_ok", "");
            } else {
                ctrl.toast_key("error", "toast_assoc_err", "");
            }
        });
    }

    fn launch_update(&self, ctrl: AppController, installer_path: PathBuf) {
        if let Err(e) = open::that(&installer_path) {
            ctrl.toast("error", &format!("Failed to launch update installer: {e}"));
            return;
        }
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn(async move {
            tokio::time::sleep(Duration::from_millis(600)).await;
            ctrl.host.emit_event(UserEvent::ExitApp);
        });
    }

    fn pick_custom_font(&self, ctrl: AppController) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs) = ws.begin_dialog();
            let picked = tokio::task::spawn_blocking(|| {
                rfd::FileDialog::new()
                    .add_filter("Fonts", &["ttf", "otf", "woff2"])
                    .pick_file()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs);
            if let Some(fp) = picked {
                let fname = fp
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("custom.ttf")
                    .to_string();
                match tokio::fs::read(&fp).await {
                    Ok(bytes) => match storm_reader_core::fonts::save_custom_font(&fname, &bytes) {
                        Ok(info) => {
                            let all = storm_reader_core::fonts::list_all_fonts();
                            let lv = serde_json::to_value(&all).unwrap_or_else(|_| json!({}));
                            ctrl.call_ui("__stormOnFontsUpdated", vec![lv, json!(info.family)]);
                            ctrl.toast_key("success", "font_imported", &info.family);
                        }
                        Err(e) => ctrl.toast("error", &e),
                    },
                    Err(e) => ctrl.toast("error", &e.to_string()),
                }
            }
        });
    }

    fn parse_and_resize(&self, dir_s: &str) {
        if let Some(dir) = parse_resize_dir(dir_s) {
            let _ = self.proxy.send_event(UserEvent::DragResizeWindow(dir));
        }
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

unsafe fn restore_and_focus_window(hwnd: HWND, keep_topmost: bool) {
    if hwnd.is_null() || IsWindow(hwnd) == 0 {
        return;
    }
    if IsIconic(hwnd) != 0 {
        ShowWindow(hwnd, SW_RESTORE);
    } else {
        ShowWindow(hwnd, SW_SHOW);
    }
    let fg = GetForegroundWindow();
    let fg_tid = if !fg.is_null() {
        GetWindowThreadProcessId(fg, ptr::null_mut())
    } else {
        0
    };
    let cur_tid = GetCurrentThreadId();
    let attached = fg_tid != 0 && fg_tid != cur_tid && AttachThreadInput(cur_tid, fg_tid, 1) != 0;
    BringWindowToTop(hwnd);
    SetWindowPos(
        hwnd,
        HWND_TOPMOST,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
    );
    if !keep_topmost {
        SetWindowPos(
            hwnd,
            HWND_NOTOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
        );
    }
    SetForegroundWindow(hwnd);
    if attached {
        AttachThreadInput(cur_tid, fg_tid, 0);
    }
}

fn activate_existing_instance(cli_arg: Option<&str>) -> bool {
    unsafe {
        let name = to_wide("Local\\STORM_READER_SINGLE_INSTANCE_V1");
        let _mutex = CreateMutexW(ptr::null(), 1, name.as_ptr());
        if GetLastError() == ERROR_ALREADY_EXISTS {
            AllowSetForegroundWindow(0xFFFF_FFFF);
            let mut http_ok = false;
            let mut saved_hwnd: isize = 0;
            if let Some((port, tok, pid, hwnd)) = storage::read_runtime_endpoint_full() {
                saved_hwnd = hwnd;
                if pid != 0 {
                    AllowSetForegroundWindow(pid);
                }
                if let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() {
                    let client = reqwest::Client::builder()
                        .timeout(Duration::from_secs(2))
                        .build()
                        .ok();
                    if let Some(c) = client {
                        let url = format!("http://127.0.0.1:{port}/api/open-arg");
                        let body = json!({ "path": cli_arg.unwrap_or("") });
                        let res = rt.block_on(async {
                            c.post(&url)
                                .header("X-Storm-Token", &tok)
                                .json(&body)
                                .send()
                                .await
                        });
                        if let Ok(resp) = res {
                            http_ok = resp.status().is_success();
                        }
                    }
                }
            }
            if !http_ok {
                if saved_hwnd != 0 && IsWindow(saved_hwnd as HWND) != 0 {
                    restore_and_focus_window(saved_hwnd as HWND, false);
                } else {
                    unsafe extern "system" fn enum_proc(hwnd: HWND, _lp: LPARAM) -> BOOL {
                        let mut owner_pid: u32 = 0;
                        GetWindowThreadProcessId(hwnd, &mut owner_pid);
                        if owner_pid == std::process::id() {
                            return 1;
                        }
                        let mut tbuf = [0u16; 128];
                        let tlen = GetWindowTextW(hwnd, tbuf.as_mut_ptr(), tbuf.len() as i32);
                        if tlen <= 0 {
                            return 1;
                        }
                        let title = String::from_utf16_lossy(&tbuf[..tlen as usize]);
                        if title != "STORM READER" {
                            return 1;
                        }
                        let mut cbuf = [0u16; 128];
                        let clen = GetClassNameW(hwnd, cbuf.as_mut_ptr(), cbuf.len() as i32);
                        let cls = if clen > 0 {
                            String::from_utf16_lossy(&cbuf[..clen as usize])
                        } else {
                            String::new()
                        };
                        if matches!(
                            cls.as_str(),
                            "CabinetWClass"
                                | "ExploreWClass"
                                | "Chrome_WidgetWin_1"
                                | "MozillaWindowClass"
                                | "ApplicationFrameWindow"
                        ) {
                            return 1;
                        }
                        restore_and_focus_window(hwnd, false);
                        0
                    }
                    EnumWindows(Some(enum_proc), 0);
                }
            }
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
        let min_w = (lw - 48.0).clamp(1024.0, 1280.0);
        let min_h = (lh - 72.0).clamp(680.0, 800.0);
        let max_w = (lw - 48.0).max(min_w);
        let max_h = (lh - 72.0).max(min_h);
        let w = (lw * 0.92).clamp(min_w, 1720.0).min(max_w);
        let h = (lh * 0.90).clamp(min_h, 980.0).min(max_h);
        let pos = m.position();
        let x = (pos.x as f64 / scale) + (lw - w) / 2.0;
        let y = (pos.y as f64 / scale) + (lh - h) / 2.0;
        return (
            LogicalSize::new(w, h),
            Some(LogicalPosition::new(x.max(0.0), y.max(0.0))),
        );
    }
    (LogicalSize::new(1680.0, 940.0), None)
}

fn apply_compact_mode(window: &Window, compact: bool, was_compact: bool, always_on_top: bool) {
    window.set_always_on_top(always_on_top || compact);
    if compact {
        let _ = window.set_maximized(false);
        window.set_min_inner_size(Some(LogicalSize::new(420.0, 540.0)));
        window.set_inner_size(LogicalSize::new(480.0, 720.0));
    } else {
        window.set_min_inner_size(Some(LogicalSize::new(1140.0, 680.0)));
        // Never shrink or unmaximize an already normal/maximized/fullscreen window
        if was_compact && !window.is_maximized() && window.fullscreen().is_none() {
            let (sz, pos) = compute_normal_geometry(window);
            window.set_inner_size(sz);
            if let Some(p) = pos {
                window.set_outer_position(p);
            }
        }
    }
}

fn apply_initial_window_geometry(window: &Window, settings: &models::AppSettings) {
    if settings.compact_mode {
        apply_compact_mode(window, true, false, settings.always_on_top);
        return;
    }
    window.set_always_on_top(settings.always_on_top);
    window.set_min_inner_size(Some(LogicalSize::new(1140.0, 680.0)));
    let (def_sz, def_pos) = compute_normal_geometry(window);
    let mut target_sz = def_sz;
    if let (Some(sw), Some(sh)) = (settings.window_w, settings.window_h) {
        if sw >= 1140 && sh >= 680 && sw <= 7680 && sh <= 4320 {
            target_sz = LogicalSize::new(sw as f64, sh as f64);
        }
    }
    let mut target_pos = def_pos;
    if let (Some(sx), Some(sy)) = (settings.window_x, settings.window_y) {
        let mut on_any_monitor = false;
        for m in window.available_monitors() {
            let sc = m.scale_factor().max(1.0);
            let mp = m.position();
            let ms = m.size();
            let mx0 = mp.x as f64 / sc;
            let my0 = mp.y as f64 / sc;
            let mx1 = mx0 + (ms.width as f64 / sc);
            let my1 = my0 + (ms.height as f64 / sc);
            let wx0 = sx as f64;
            let wy0 = sy as f64;
            let wx1 = wx0 + target_sz.width;
            let wy1 = wy0 + target_sz.height;
            // Require at least 120x60 logical px visible on an active monitor
            let inter_w = wx1.min(mx1) - wx0.max(mx0);
            let inter_h = wy1.min(my1) - wy0.max(my0);
            if inter_w >= 120.0 && inter_h >= 60.0 {
                on_any_monitor = true;
                break;
            }
        }
        if on_any_monitor {
            target_pos = Some(LogicalPosition::new(sx as f64, sy as f64));
        }
    }
    window.set_inner_size(target_sz);
    if let Some(p) = target_pos {
        window.set_outer_position(p);
    }
    if settings.window_maximized {
        window.set_maximized(true);
    }
}

fn capture_window_geometry(window: &Window, ctrl: &AppController, persist_now: bool) -> bool {
    if window.is_minimized() || window.fullscreen().is_some() {
        return false;
    }
    let compact = ctrl.library.read(|s| s.settings.compact_mode);
    if compact {
        return false;
    }
    let is_max = window.is_maximized();
    let scale = window.scale_factor().max(1.0);
    let inner = window.inner_size().to_logical::<f64>(scale);
    let outer_pos = window.outer_position().ok().map(|p| p.to_logical::<f64>(scale));
    let mut changed = false;
    let snapshot = ctrl.library.write(|s| {
        if s.settings.window_maximized != is_max {
            s.settings.window_maximized = is_max;
            changed = true;
        }
        if !is_max && inner.width >= 1140.0 && inner.height >= 680.0 {
            let nw = inner.width.round() as u32;
            let nh = inner.height.round() as u32;
            if s.settings.window_w != Some(nw) || s.settings.window_h != Some(nh) {
                s.settings.window_w = Some(nw);
                s.settings.window_h = Some(nh);
                changed = true;
            }
            if let Some(op) = outer_pos {
                let nx = op.x.round() as i32;
                let ny = op.y.round() as i32;
                if nx > -30000 && ny > -30000 && (s.settings.window_x != Some(nx) || s.settings.window_y != Some(ny)) {
                    s.settings.window_x = Some(nx);
                    s.settings.window_y = Some(ny);
                    changed = true;
                }
            }
        }
        if changed || persist_now {
            Some(s.settings.clone())
        } else {
            None
        }
    });
    if persist_now {
        if let Some(s) = snapshot {
            ctrl.save_settings_async(s);
        }
    }
    changed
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
    // Isolate --self-test completely from real %APPDATA%\STORM READER profile
    let tmp_dir = std::env::temp_dir().join(format!("storm_reader_selftest_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp_dir);
    let _ = std::fs::create_dir_all(&tmp_dir);
    storage::set_data_dir_override(tmp_dir.clone());
    storage::set_private_dir_override(tmp_dir.clone());
    let res = run_self_test_inner();
    let _ = std::fs::remove_dir_all(&tmp_dir);
    res
}

fn run_self_test_inner() -> Result<(), String> {
    let enc = storage::dpapi_encrypt("storm_self_test_secret")?;
    let dec = storage::dpapi_decrypt(&enc)?;
    if dec != "storm_self_test_secret" {
        return Err("DPAPI roundtrip mismatch".to_string());
    }
    if updater::is_newer_version("1.0.0", "1.0.0") {
        return Err("Updater must not self-update 1.0.0 -> 1.0.0".to_string());
    }
    if !updater::is_newer_version("1.0.1", "1.0.0") {
        return Err("Updater must detect 1.0.1 > 1.0.0".to_string());
    }
    let tgt = selfpub::parse_editor_url("https://selfpub.ru/books/123456/editor-concept/?")?;
    if tgt.book_id != 123456 {
        return Err("SelfPub URL parse mismatch".to_string());
    }

    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?;
    rt.block_on(async {
        let lib = LibraryEngine::load();
        let srv = web::start_local_server(lib, None).await?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .map_err(|e| e.to_string())?;
        let unauth = client
            .get(format!("http://127.0.0.1:{}/api/book/x/content", srv.port))
            .send()
            .await
            .map_err(|e| format!("Unauth check failed: {e}"))?;
        if unauth.status().as_u16() != 401 {
            return Err(format!("Expected 401 on unauth /api/, got {}", unauth.status()));
        }
        let bad_host = client
            .get(format!("http://127.0.0.1:{}/", srv.port))
            .header(reqwest::header::HOST, "evil.local:80")
            .send()
            .await
            .map_err(|e| format!("Host check failed: {e}"))?;
        if bad_host.status().as_u16() != 403 {
            return Err(format!("Expected 403 on foreign Host, got {}", bad_host.status()));
        }
        let csrf_ipc = client
            .post(format!("http://127.0.0.1:{}/api/ipc", srv.port))
            .header(reqwest::header::COOKIE, format!("storm_sid={}", srv.token))
            .json(&json!({ "cmd": "ui_ready", "payload": {} }))
            .send()
            .await
            .map_err(|e| format!("CSRF check failed: {e}"))?;
        if csrf_ipc.status().as_u16() != 401 {
            return Err(format!("Expected 401 on cookie-only POST /api/ipc, got {}", csrf_ipc.status()));
        }
        let fonts_ok = client
            .get(format!("http://127.0.0.1:{}/api/system-fonts", srv.port))
            .header("X-Storm-Token", &srv.token)
            .send()
            .await
            .map_err(|e| format!("System fonts check failed: {e}"))?;
        if !fonts_ok.status().is_success() {
            return Err(format!("Expected 200 on /api/system-fonts, got {}", fonts_ok.status()));
        }
        for route in [
            "/",
            "/storm_hyper_velvet.css",
            "/storm_uniform_icon_grid.js",
            "/styles.css",
            "/i18n.js",
            "/guide.js",
            "/soundscape.js",
            "/reader.js",
            "/app.js",
            "/icon.png",
            "/guide/library.png",
            "/guide/reader.png",
            "/guide/publish.png",
            "/guide/settings.png",
            "/papers/newspaper.jpg",
            "/papers/magazine.jpg",
            "/papers/parchment.jpg",
            "/papers/vintage.jpg",
            "/papers/sage.jpg",
            "/papers/slate.jpg",
            "/papers/crumpled_newspaper.jpg",
            "/papers/crumpled_book.jpg",
            "/papers/crumpled_magazine.jpg",
            "/vendor/pdf.min.mjs",
            "/vendor/pdf.worker.min.mjs",
            "/vendor/djvu.js",
            "/vendor/three.module.min.js",
            "/sanctuary_audio.js",
            "/sanctuary_shelf.js",
            "/sanctuary_pets.js",
            "/sanctuary_book.js",
            "/sanctuary/tex/room_walnut.jpg",
            "/sanctuary/tex/rooms_meta.json",
            "/sanctuary/tex/props_pets_meta.json",
            "/sanctuary/tex/surf_desk.jpg",
            "/sanctuary/tex/study_env.jpg",
        ] {
            let r = client
                .get(format!("http://127.0.0.1:{}{route}", srv.port))
                .header("X-Storm-Token", &srv.token)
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
        srv.join.abort();
        Ok::<(), String>(())
    })?;
    if selfpub_meta::bundled_genres().len() != 911 {
        return Err("SelfPub genre catalog count != 911".to_string());
    }
    println!("STORM READER {} self-test OK", env!("CARGO_PKG_VERSION"));
    Ok(())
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

    let ev_proxy = proxy.clone();
    let on_event: web::EventCallback = Arc::new(move |ev| {
        let _ = ev_proxy.send_event(ev);
    });
    let srv = rt
        .block_on(web::start_local_server(library.clone(), Some(on_event)))
        .expect("Failed to start local HTTP server");
    let server_port = srv.port;
    let session_token = srv.token.clone();
    storage::write_runtime_endpoint(server_port, &session_token);

    let eff_lang = storage::resolve_effective_language(&settings.language);
    let tray_handle = tray::spawn_tray(
        proxy.clone(),
        &settings.theme,
        &settings.accent,
        &eff_lang,
    );

    let win_state = WindowDialogState::new();
    let host: Arc<dyn HostBridge> = Arc::new(WindowsHostBridge {
        proxy: proxy.clone(),
        win_state: win_state.clone(),
    });
    let ctrl = AppController {
        library: library.clone(),
        selfpub,
        http,
        rt: Arc::clone(&rt),
        host,
        update_info: Arc::new(Mutex::new(None)),
        server_port,
    };
    if let Ok(mut slot) = srv.ctrl_slot.lock() {
        *slot = Some(ctrl.clone());
    }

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
    storage::write_runtime_endpoint_full(server_port, &session_token, std::process::id(), win_hwnd);
    unsafe {
        let dark: i32 = if matches!(settings.theme.as_str(), "day" | "dream" | "elements" | "city") { 0 } else { 1 };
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
    apply_initial_window_geometry(&window, &settings);
    win_state.owner_hwnd.store(win_hwnd, Ordering::SeqCst);
    win_state.maximized.store(window.is_maximized(), Ordering::SeqCst);
    win_state.fullscreen.store(window.fullscreen().is_some(), Ordering::SeqCst);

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
            let existing_specs: Vec<(PathBuf, bool)> = watch_folders
                .into_iter()
                .filter_map(|w| {
                    let p = PathBuf::from(&w.path);
                    if p.is_dir() {
                        Some((p, w.recursive))
                    } else {
                        None
                    }
                })
                .collect();
            if !existing_specs.is_empty() {
                init_ctrl.spawn_import_specs(existing_specs, false);
            }
        }
        if auto_upd {
            tokio::time::sleep(Duration::from_secs(2)).await;
            init_ctrl.spawn_check_updates(false);
        }
    });

    let mut shown_once = false;
    let mut last_geom_save = Instant::now();
    let mut geom_dirty = false;
    let mut last_compact_mode = settings.compact_mode;
    let ev_win_state = win_state.clone();
    event_loop.run(move |event, _, control_flow| {
        let _ = &web_context;
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::Moved(_) | WindowEvent::Resized(_),
                ..
            } => {
                if shown_once && !ev_win_state.dialog_open.load(Ordering::SeqCst) {
                    ev_win_state.maximized.store(window.is_maximized(), Ordering::SeqCst);
                    ev_win_state.fullscreen.store(window.fullscreen().is_some(), Ordering::SeqCst);
                    let due = last_geom_save.elapsed() >= Duration::from_millis(900);
                    let changed = capture_window_geometry(&window, &ctrl, due);
                    if changed {
                        if due {
                            last_geom_save = Instant::now();
                            geom_dirty = false;
                        } else {
                            geom_dirty = true;
                        }
                    } else if geom_dirty && due {
                        capture_window_geometry(&window, &ctrl, true);
                        last_geom_save = Instant::now();
                        geom_dirty = false;
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if shown_once {
                    capture_window_geometry(&window, &ctrl, true);
                    geom_dirty = false;
                }
                if ctrl.library.read(|s| s.settings.close_to_tray) {
                    window.set_visible(false);
                } else {
                    let _ = webview.evaluate_script(
                        "window.__stormRequestExit && window.__stormRequestExit();",
                    );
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
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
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
                    ev_win_state.maximized.store(is_max, Ordering::SeqCst);
                    if shown_once {
                        capture_window_geometry(&window, &ctrl, true);
                        last_geom_save = Instant::now();
                        geom_dirty = false;
                    }
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormOnMaxState && window.__stormOnMaxState({});",
                        if is_max { "true" } else { "false" }
                    ));
                }
                UserEvent::SetFullscreen(on) => {
                    ev_win_state.fullscreen.store(on, Ordering::SeqCst);
                    window.set_fullscreen(if on {
                        Some(tao::window::Fullscreen::Borderless(None))
                    } else {
                        None
                    });
                }
                UserEvent::ToggleCompact => {
                    let (was_compact, compact, top) = ctrl.library.write(|s| {
                        let prev = s.settings.compact_mode;
                        s.settings.compact_mode = !prev;
                        let _ = storage::save_settings(&s.settings);
                        (prev, s.settings.compact_mode, s.settings.always_on_top)
                    });
                    apply_compact_mode(&window, compact, was_compact, top);
                    last_compact_mode = compact;
                    ctrl.push_state();
                }
                UserEvent::DragWindow => {
                    let _ = window.drag_window();
                }
                UserEvent::DragResizeWindow(dir) => {
                    let _ = window.drag_resize_window(dir);
                }
                UserEvent::PushState(payload) => {
                    let eff_lang = storage::resolve_effective_language(&payload.settings.language);
                    tray_handle.update_theme(
                        &payload.settings.theme,
                        &payload.settings.accent,
                        &eff_lang,
                    );
                    unsafe {
                        let dark: i32 = if matches!(payload.settings.theme.as_str(), "day" | "dream" | "elements" | "city") { 0 } else { 1 };
                        let _ = DwmSetWindowAttribute(
                            win_hwnd as HWND,
                            DWMWA_USE_IMMERSIVE_DARK_MODE,
                            &dark as *const i32 as *const _,
                            std::mem::size_of::<i32>() as u32,
                        );
                    }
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
                UserEvent::UpdateCheckDone { info, manual } => {
                    if let Ok(j) = serde_json::to_string(&info) {
                        let m = if manual { "true" } else { "false" };
                        let _ = webview.evaluate_script(&format!(
                            "window.__stormOnUpdateChecked && window.__stormOnUpdateChecked({j}, {m});"
                        ));
                    }
                }
                UserEvent::UpdateDownloadError(msg) => {
                    let j = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormUpdateDownloadError && window.__stormUpdateDownloadError({j});"
                    ));
                }
                UserEvent::ApplyWindowMode { compact, always_on_top } => {
                    let was_c = last_compact_mode;
                    apply_compact_mode(&window, compact, was_c, always_on_top);
                    last_compact_mode = compact;
                }
                UserEvent::RequestExit => {
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
                    let _ = webview.evaluate_script(
                        "window.__stormRequestExit && window.__stormRequestExit();",
                    );
                }
                UserEvent::OpenAbout => {
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
                    let _ = webview.evaluate_script(
                        "window.__stormOpenAbout && window.__stormOpenAbout();",
                    );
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
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
                    ctrl.spawn_import_paths(vec![PathBuf::from(fp)], true);
                }
                UserEvent::TriggerImportFromTray => {
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
                    handle_ipc(
                        &ctrl,
                        IpcMessage {
                            cmd: "pick_books".to_string(),
                            payload: Value::Null,
                        },
                    );
                }
                UserEvent::TriggerUpdateCheckFromTray => {
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe { restore_and_focus_window(win_hwnd as HWND, keep_top); }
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
                UserEvent::TtsProgress {
                    stage,
                    voice_id,
                    percent,
                    error,
                } => {
                    let sj = serde_json::to_string(&stage).unwrap_or_else(|_| "\"\"".to_string());
                    let vj = serde_json::to_string(&voice_id).unwrap_or_else(|_| "\"\"".to_string());
                    let ej = serde_json::to_string(&error).unwrap_or_else(|_| "null".to_string());
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormTtsProgress && window.__stormTtsProgress({sj}, {vj}, {percent}, {ej});"
                    ));
                }
                UserEvent::EvalJs(script) => {
                    let _ = webview.evaluate_script(&script);
                }
                UserEvent::RestoreWindowState { maximized, fullscreen } => {
                    ev_win_state.dialog_open.store(false, Ordering::SeqCst);
                    if fullscreen {
                        window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
                        ev_win_state.fullscreen.store(true, Ordering::SeqCst);
                    } else if maximized {
                        unsafe {
                            let _ = ShowWindow(win_hwnd as HWND, SW_MAXIMIZE);
                        }
                        if !window.is_maximized() {
                            window.set_maximized(true);
                        }
                        ev_win_state.maximized.store(true, Ordering::SeqCst);
                        let _ = webview.evaluate_script(
                            "window.__stormOnMaxState && window.__stormOnMaxState(true);",
                        );
                    }
                    window.set_focus();
                }
                UserEvent::ExitApp => {
                    if shown_once {
                        capture_window_geometry(&window, &ctrl, false);
                        let snap = ctrl.library.read(|s| s.settings.clone());
                        let _ = storage::save_settings(&snap);
                    }
                    ctrl.library.flush_pending_saves();
                    storage::clear_runtime_port();
                    tray_handle.shutdown();
                    *control_flow = ControlFlow::Exit;
                }
            },
            _ => {}
        }
    });
}
