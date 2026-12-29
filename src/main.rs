#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use storm_reader_core::ipc::{
    handle_ipc, AppController, HostBridge, IpcMessage, UI_READY_RECEIVED,
};
use storm_reader_core::library::LibraryEngine;
use storm_reader_core::models::{self, UserEvent};
use storm_reader_core::selfpub::SelfPubClient;
use storm_reader_core::{selfpub, selfpub_meta, storage, taskbar, tray, updater, web};
use tao::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use tao::event::{ElementState, Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::keyboard::{Key, KeyCode};
use tao::platform::windows::WindowExtWindows;
use tao::window::{Icon, ResizeDirection, Window, WindowBuilder};
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{
    GetLastError, ERROR_ALREADY_EXISTS, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM,
};
use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows_sys::Win32::Graphics::Gdi::{
    BeginPaint, EndPaint, GetMonitorInfoW, GetStockObject, MonitorFromRect, ScreenToClient,
    HBRUSH, MONITORINFO, MONITOR_DEFAULTTONEAREST, NULL_BRUSH, PAINTSTRUCT,
};
use windows_sys::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::System::Threading::{AttachThreadInput, CreateMutexW, GetCurrentThreadId};
use windows_sys::Win32::UI::HiDpi::{
    SetProcessDpiAwarenessContext, SetThreadDpiAwarenessContext,
    DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, VK_F11,
};
use windows_sys::Win32::UI::Shell::{
    SHChangeNotify, SetCurrentProcessExplicitAppUserModelID, SHCNE_ASSOCCHANGED, SHCNF_IDLIST,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, BringWindowToTop, CallWindowProcW, ChangeWindowMessageFilterEx,
    CreateWindowExW, DefWindowProcW, DestroyWindow, EnumChildWindows, EnumWindows, GetClassNameW,
    GetClientRect, GetForegroundWindow, GetParent, GetWindowLongPtrW, GetWindowLongW,
    GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsZoomed,
    LoadCursorW, RegisterClassExW, SendMessageTimeoutW, SendMessageW, SetCursor,
    SetForegroundWindow, SetWindowLongPtrW, SetWindowLongW, SetWindowPos, ShowWindow, CS_HREDRAW,
    CS_VREDRAW, GWLP_WNDPROC, GWL_STYLE, HTMAXBUTTON, HWND_NOTOPMOST, HWND_TOP, HWND_TOPMOST,
    IDC_HAND, MSGFLT_ALLOW, SIZE_MAXIMIZED, SIZE_RESTORED, SMTO_ABORTIFHUNG, SWP_FRAMECHANGED,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, SW_HIDE, SW_MAXIMIZE,
    SW_RESTORE, SW_SHOW, SW_SHOWNA, WM_ENDSESSION, WM_ERASEBKGND, WM_KEYDOWN, WM_MOVE,
    WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP,
    WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WM_NCPAINT, WM_NULL, WM_PAINT, WM_QUERYENDSESSION,
    WM_SETCURSOR, WM_SIZE, WM_WINDOWPOSCHANGED, WNDCLASSEXW, WS_CHILD, WS_CLIPSIBLINGS,
    WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_THICKFRAME, WS_VISIBLE,
};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2PermissionRequestedEventArgs2, COREWEBVIEW2_PERMISSION_KIND,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
    COREWEBVIEW2_PERMISSION_STATE_DENY,
};
use webview2_com::PermissionRequestedEventHandler;
use wry::{DragDropEvent, WebContext, WebViewBuilder, WebViewExtWindows};

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const WM_COPYGLOBALDATA_MSG: u32 = 0x0049;
const WM_COPYDATA_MSG: u32 = 0x004A;
const WM_DROPFILES_MSG: u32 = 0x0233;
const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;

struct RawHwndParent(std::num::NonZeroIsize);

impl tao::rwh_06::HasWindowHandle for RawHwndParent {
    fn window_handle(
        &self,
    ) -> Result<tao::rwh_06::WindowHandle<'_>, tao::rwh_06::HandleError> {
        let wh = tao::rwh_06::Win32WindowHandle::new(self.0);
        Ok(unsafe {
            tao::rwh_06::WindowHandle::borrow_raw(tao::rwh_06::RawWindowHandle::Win32(wh))
        })
    }
}

impl tao::rwh_06::HasDisplayHandle for RawHwndParent {
    fn display_handle(
        &self,
    ) -> Result<tao::rwh_06::DisplayHandle<'_>, tao::rwh_06::HandleError> {
        Ok(tao::rwh_06::DisplayHandle::windows())
    }
}

fn new_owned_file_dialog(owner_hwnd: isize) -> rfd::FileDialog {
    unsafe {
        let _ = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
    let dlg = rfd::FileDialog::new();
    if let Some(nz) = std::num::NonZeroIsize::new(owner_hwnd) {
        let parent = RawHwndParent(nz);
        dlg.set_parent(&parent)
    } else {
        dlg
    }
}

fn rect_drifted_gt(
    a: Option<(i32, i32, u32, u32)>,
    b: Option<(i32, i32, u32, u32)>,
    tol: i32,
) -> bool {
    match (a, b) {
        (Some((ax, ay, aw, ah)), Some((bx, by, bw, bh))) => {
            (ax - bx).abs() > tol
                || (ay - by).abs() > tol
                || (aw as i32 - bw as i32).abs() > tol
                || (ah as i32 - bh as i32).abs() > tol
        }
        _ => false,
    }
}

#[derive(Clone)]
struct WindowDialogState {
    owner_hwnd: Arc<AtomicIsize>,
    maximized: Arc<AtomicBool>,
    fullscreen: Arc<AtomicBool>,
    dialog_open: Arc<AtomicBool>,
    pre_dialog_rect: Arc<Mutex<Option<(i32, i32, u32, u32)>>>,
}

impl WindowDialogState {
    fn new() -> Self {
        Self {
            owner_hwnd: Arc::new(AtomicIsize::new(0)),
            maximized: Arc::new(AtomicBool::new(false)),
            fullscreen: Arc::new(AtomicBool::new(false)),
            dialog_open: Arc::new(AtomicBool::new(false)),
            pre_dialog_rect: Arc::new(Mutex::new(None)),
        }
    }

    fn owner_hwnd(&self) -> isize {
        self.owner_hwnd.load(Ordering::SeqCst)
    }

    fn begin_dialog(&self) -> (bool, bool, Option<(i32, i32, u32, u32)>) {
        self.dialog_open.store(true, Ordering::SeqCst);
        let hwnd = self.owner_hwnd.load(Ordering::SeqCst) as HWND;
        let valid_hwnd = !hwnd.is_null() && unsafe { IsWindow(hwnd) != 0 };
        let zoomed = if valid_hwnd {
            unsafe { IsZoomed(hwnd) != 0 }
        } else {
            false
        };
        let was_fs =
            IS_FULLSCREEN.load(Ordering::SeqCst) || self.fullscreen.load(Ordering::SeqCst);
        let was_max = !was_fs && (self.maximized.load(Ordering::SeqCst) || zoomed);
        let pre_rect = if valid_hwnd {
            unsafe { read_window_outer_rect(hwnd) }
        } else {
            None
        };
        if let Ok(mut g) = self.pre_dialog_rect.lock() {
            *g = pre_rect;
        }
        (was_max, was_fs, pre_rect)
    }

    fn end_dialog(
        &self,
        proxy: &EventLoopProxy<UserEvent>,
        was_max: bool,
        was_fs: bool,
        pre_rect: Option<(i32, i32, u32, u32)>,
    ) {
        self.dialog_open.store(false, Ordering::SeqCst);
        let hwnd = self.owner_hwnd.load(Ordering::SeqCst) as HWND;
        let valid_hwnd = !hwnd.is_null() && unsafe { IsWindow(hwnd) != 0 };
        let cur_rect = if valid_hwnd {
            unsafe { read_window_outer_rect(hwnd) }
        } else {
            None
        };
        let drifted = rect_drifted_gt(pre_rect, cur_rect, 4);
        let fs_disturbed = was_fs && (!IS_FULLSCREEN.load(Ordering::SeqCst) || drifted);
        let max_disturbed = was_max && valid_hwnd && unsafe { IsZoomed(hwnd) == 0 };
        let norm_disturbed = !was_fs && !was_max && valid_hwnd && drifted;
        if fs_disturbed || max_disturbed || norm_disturbed {
            if let Ok(mut g) = self.pre_dialog_rect.lock() {
                *g = pre_rect;
            }
            let _ = proxy.send_event(UserEvent::RestoreWindowState {
                maximized: was_max,
                fullscreen: was_fs,
            });
        } else if let Ok(mut g) = self.pre_dialog_rect.lock() {
            *g = None;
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let picked = tokio::task::spawn_blocking(move || {
                new_owned_file_dialog(owner_hwnd)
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
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let picked = tokio::task::spawn_blocking(move || {
                new_owned_file_dialog(owner_hwnd).pick_folder()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
            if let Some(folder) = picked {
                let s_snap = ctrl.library.write(|s| {
                    s.settings.scan_recursive_default = recursive;
                    if add_watch {
                        let fstr = folder.to_string_lossy().to_string();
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
                        s.settings.device_watch_folders.insert(
                            storage::current_device_id(),
                            s.settings.watch_folders.clone(),
                        );
                    }
                    s.settings.clone()
                });
                ctrl.save_settings_async(s_snap);
                ctrl.spawn_import_specs(vec![(folder, recursive)], false);
            }
        });
    }

    fn pick_book_cover(&self, ctrl: AppController, bid: String) {
        let rt = Arc::clone(&ctrl.rt);
        let ws = self.win_state.clone();
        let proxy = self.proxy.clone();
        rt.spawn(async move {
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let picked = tokio::task::spawn_blocking(move || {
                new_owned_file_dialog(owner_hwnd)
                    .add_filter("Images", &["png", "jpg", "jpeg", "webp", "bmp"])
                    .pick_file()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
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
                let dest = new_owned_file_dialog(owner_hwnd)
                    .set_file_name(&format!("STORM_READER_Catalog_{ts}.{ext}"))
                    .add_filter(label, &[ext])
                    .save_file()?;
                std::fs::write(&dest, data.as_bytes()).ok()?;
                Some(dest)
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let saved = tokio::task::spawn_blocking(move || {
                let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
                let dest = new_owned_file_dialog(owner_hwnd)
                    .set_file_name(&format!("STORM_READER_Quote_{ts}.png"))
                    .add_filter("PNG Image", &["png"])
                    .save_file()?;
                std::fs::write(&dest, &bytes).ok()?;
                Some(dest)
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let md = ctrl.library.export_annotations_markdown(book_id.as_deref());
            let saved = tokio::task::spawn_blocking(move || {
                let path = new_owned_file_dialog(owner_hwnd)
                    .set_file_name("storm_reader_notes.md")
                    .add_filter("Markdown", &["md", "txt"])
                    .save_file()?;
                std::fs::write(&path, md.as_bytes()).ok()?;
                Some(path)
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let saved = tokio::task::spawn_blocking(move || {
                let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
                let dest = new_owned_file_dialog(owner_hwnd)
                    .set_file_name(&format!("STORM READER Backup {ts}.zip"))
                    .add_filter("ZIP Backup", &["zip"])
                    .save_file()?;
                storage::export_backup_zip(&dest, &storage::data_dir()).ok()?;
                Some(dest)
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let restored = tokio::task::spawn_blocking(move || {
                let src = new_owned_file_dialog(owner_hwnd)
                    .add_filter("ZIP Backup", &["zip"])
                    .pick_file()?;
                storage::import_backup_zip(&src, &storage::data_dir()).ok()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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
            let (was_max, was_fs, pre_rect) = ws.begin_dialog();
            let owner_hwnd = ws.owner_hwnd();
            let picked = tokio::task::spawn_blocking(move || {
                new_owned_file_dialog(owner_hwnd)
                    .add_filter("Fonts", &["ttf", "otf", "woff2"])
                    .pick_file()
            })
            .await
            .ok()
            .flatten();
            ws.end_dialog(&proxy, was_max, was_fs, pre_rect);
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

fn post_open_arg_tcp(port: u16, token: &str, cli_arg: &str) -> bool {
    use std::io::{Read, Write};
    use std::net::{Ipv4Addr, SocketAddr, TcpStream};

    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let timeout = Duration::from_millis(1500);
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, timeout) else {
        return false;
    };
    let _ = stream.set_write_timeout(Some(timeout));
    let _ = stream.set_read_timeout(Some(timeout));
    let safe_tok = token.trim().replace(['\r', '\n'], "");
    let body = serde_json::to_string(&json!({ "path": cli_arg }))
        .unwrap_or_else(|_| r#"{"path":""}"#.to_string());
    let req = format!(
        "POST /api/open-arg HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Storm-Token: {safe_tok}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let _ = stream.flush();
    let mut resp_buf = [0u8; 256];
    let n = stream.read(&mut resp_buf).unwrap_or(0);
    if n == 0 {
        return false;
    }
    let head = String::from_utf8_lossy(&resp_buf[..n]);
    head.lines()
        .next()
        .map(|line| {
            line.starts_with("HTTP/1.1 200")
                || line.starts_with("HTTP/1.0 200")
                || line.starts_with("HTTP/1.1 2")
        })
        .unwrap_or(false)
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
                http_ok = post_open_arg_tcp(port, &tok, cli_arg.unwrap_or(""));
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

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct SnapMaxRect {
    visible: bool,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

impl SnapMaxRect {
    fn contains_client_point(&self, x: i32, y: i32) -> bool {
        self.visible
            && self.w > 0
            && self.h > 0
            && x >= self.x
            && x < self.x.saturating_add(self.w)
            && y >= self.y
            && y < self.y.saturating_add(self.h)
    }
}

#[inline]
fn decode_lparam_screen_pt(lparam: LPARAM) -> POINT {
    POINT {
        x: (lparam as u32 & 0xFFFF) as i16 as i32,
        y: ((lparam as u32 >> 16) & 0xFFFF) as i16 as i32,
    }
}

struct SubclassState {
    orig_wndproc: isize,
    proxy: EventLoopProxy<UserEvent>,
    snap_rect: Mutex<SnapMaxRect>,
    snap_overlay_hwnd: AtomicIsize,
    snap_hovered: AtomicBool,
    snap_pressed: AtomicBool,
}

static SUBCLASS_STATE: OnceLock<SubclassState> = OnceLock::new();
static PERSIST_LIBRARY: OnceLock<LibraryEngine> = OnceLock::new();
static SNAP_OVERLAY_CLASS_INIT: OnceLock<()> = OnceLock::new();
static IS_FULLSCREEN: AtomicBool = AtomicBool::new(false);
const SNAP_OVERLAY_CLASS_NAME: &str = "STORM_SNAP_MAX_OVERLAY";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct PreFullscreenState {
    was_maximized: bool,
    normal_rect: Option<(i32, i32, u32, u32)>,
}

#[derive(Debug, Default)]
struct FullscreenController {
    is_fullscreen: bool,
    pre_fullscreen: Option<PreFullscreenState>,
    last_normal_bounds: Option<(i32, i32, u32, u32)>,
}

impl FullscreenController {
    fn is_fullscreen(&self) -> bool {
        self.is_fullscreen
    }

    fn can_persist_bounds(&self) -> bool {
        !self.is_fullscreen
    }

    fn record_normal_bounds(&mut self, is_maximized: bool, x: i32, y: i32, w: u32, h: u32) {
        if self.is_fullscreen || is_maximized {
            return;
        }
        if w >= 420 && h >= 500 && x > -30000 && y > -30000 {
            self.last_normal_bounds = Some((x, y, w, h));
        }
    }

    fn enter_fullscreen(
        &mut self,
        was_maximized: bool,
        current_normal_rect: Option<(i32, i32, u32, u32)>,
    ) -> bool {
        if self.is_fullscreen {
            return false;
        }
        let normal_rect = if was_maximized {
            self.last_normal_bounds
        } else {
            current_normal_rect.or(self.last_normal_bounds)
        };
        self.pre_fullscreen = Some(PreFullscreenState {
            was_maximized,
            normal_rect,
        });
        self.is_fullscreen = true;
        true
    }

    fn exit_fullscreen(&mut self) -> Option<PreFullscreenState> {
        if !self.is_fullscreen {
            return None;
        }
        self.is_fullscreen = false;
        Some(self.pre_fullscreen.take().unwrap_or_default())
    }
}

unsafe fn read_window_outer_rect(hwnd: HWND) -> Option<(i32, i32, u32, u32)> {
    if hwnd.is_null() || IsWindow(hwnd) == 0 || IsIconic(hwnd) != 0 {
        return None;
    }
    let mut wr: RECT = std::mem::zeroed();
    if GetWindowRect(hwnd, &mut wr) == 0 {
        return None;
    }
    let w = wr.right - wr.left;
    let h = wr.bottom - wr.top;
    if w >= 420 && h >= 500 && wr.left > -30000 && wr.top > -30000 {
        Some((wr.left, wr.top, w as u32, h as u32))
    } else {
        None
    }
}

fn emit_snap_visual_state(sc: &SubclassState, state: &str) {
    let _ = sc.proxy.send_event(UserEvent::EvalJs(format!(
        "window.__stormSnapMaxState && window.__stormSnapMaxState('{state}');"
    )));
}

fn reset_snap_interaction(sc: &SubclassState) {
    let was_h = sc.snap_hovered.swap(false, Ordering::Relaxed);
    let was_p = sc.snap_pressed.swap(false, Ordering::Relaxed);
    if was_h || was_p {
        emit_snap_visual_state(sc, "idle");
    }
}

unsafe fn is_screen_point_in_max_btn(root_hwnd: HWND, lparam: LPARAM) -> bool {
    let Some(sc) = SUBCLASS_STATE.get() else {
        return false;
    };
    let rect = sc.snap_rect.lock().map(|g| *g).unwrap_or_default();
    if !rect.visible || rect.w <= 0 || rect.h <= 0 {
        return false;
    }
    let mut pt = decode_lparam_screen_pt(lparam);
    if ScreenToClient(root_hwnd, &mut pt) == 0 {
        return false;
    }
    rect.contains_client_point(pt.x, pt.y)
}

unsafe extern "system" fn snap_overlay_wndproc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_ERASEBKGND => return 1,
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let _ = BeginPaint(hwnd, &mut ps);
            let _ = EndPaint(hwnd, &ps);
            return 0;
        }
        WM_NCPAINT => return 0,
        WM_NCHITTEST => return HTMAXBUTTON as LRESULT,
        WM_SETCURSOR => {
            let cur = LoadCursorW(ptr::null_mut(), IDC_HAND);
            if !cur.is_null() {
                SetCursor(cur);
                return 1;
            }
        }
        WM_NCMOUSEMOVE => {
            if let Some(sc) = SUBCLASS_STATE.get() {
                let mut tme = TRACKMOUSEEVENT {
                    cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_NONCLIENT | TME_LEAVE,
                    hwndTrack: hwnd,
                    dwHoverTime: 0,
                };
                let _ = TrackMouseEvent(&mut tme);
                if !sc.snap_hovered.swap(true, Ordering::Relaxed) {
                    emit_snap_visual_state(sc, "hover");
                }
            }
        }
        WM_NCMOUSELEAVE => {
            if let Some(sc) = SUBCLASS_STATE.get() {
                reset_snap_interaction(sc);
            }
            return 0;
        }
        WM_NCLBUTTONDOWN => {
            if wparam == HTMAXBUTTON as usize {
                if let Some(sc) = SUBCLASS_STATE.get() {
                    sc.snap_pressed.store(true, Ordering::Relaxed);
                    emit_snap_visual_state(sc, "active");
                }
                return 0;
            }
        }
        WM_NCLBUTTONUP => {
            if wparam == HTMAXBUTTON as usize {
                if let Some(sc) = SUBCLASS_STATE.get() {
                    let was_pressed = sc.snap_pressed.swap(false, Ordering::Relaxed);
                    if was_pressed {
                        sc.snap_hovered.store(false, Ordering::Relaxed);
                        emit_snap_visual_state(sc, "idle");
                        let _ = sc.proxy.send_event(UserEvent::ToggleMaximizeWindow);
                    } else {
                        emit_snap_visual_state(sc, "hover");
                    }
                }
                return 0;
            }
        }
        WM_NCLBUTTONDBLCLK => {
            if wparam == HTMAXBUTTON as usize {
                if let Some(sc) = SUBCLASS_STATE.get() {
                    reset_snap_interaction(sc);
                    let _ = sc.proxy.send_event(UserEvent::ToggleMaximizeWindow);
                }
                return 0;
            }
        }
        WM_NCDESTROY => {
            if let Some(sc) = SUBCLASS_STATE.get() {
                let _ = sc.snap_overlay_hwnd.compare_exchange(
                    hwnd as isize,
                    0,
                    Ordering::Relaxed,
                    Ordering::Relaxed,
                );
            }
        }
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

fn ensure_snap_overlay_class() {
    SNAP_OVERLAY_CLASS_INIT.get_or_init(|| unsafe {
        let class_w = to_wide(SNAP_OVERLAY_CLASS_NAME);
        let hinst = GetModuleHandleW(ptr::null());
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(snap_overlay_wndproc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinst,
            hIcon: ptr::null_mut(),
            hCursor: LoadCursorW(ptr::null_mut(), IDC_HAND),
            hbrBackground: GetStockObject(NULL_BRUSH) as HBRUSH,
            lpszMenuName: ptr::null(),
            lpszClassName: class_w.as_ptr(),
            hIconSm: ptr::null_mut(),
        };
        let _ = RegisterClassExW(&wc);
    });
}

fn sync_snap_overlay_hwnd(root_hwnd: isize, rect: SnapMaxRect) {
    let Some(sc) = SUBCLASS_STATE.get() else {
        return;
    };
    let prev_rect = if let Ok(mut guard) = sc.snap_rect.lock() {
        let prev = *guard;
        *guard = rect;
        prev
    } else {
        SnapMaxRect::default()
    };

    let parent = root_hwnd as HWND;
    if parent.is_null() {
        return;
    }

    unsafe {
        let mut overlay = sc.snap_overlay_hwnd.load(Ordering::Relaxed) as HWND;
        if !overlay.is_null() && IsWindow(overlay) == 0 {
            sc.snap_overlay_hwnd.store(0, Ordering::Relaxed);
            overlay = ptr::null_mut();
        }

        if !rect.visible || rect.w <= 0 || rect.h <= 0 || IS_FULLSCREEN.load(Ordering::Relaxed) {
            if !overlay.is_null() {
                ShowWindow(overlay, SW_HIDE);
            }
            reset_snap_interaction(sc);
            return;
        }

        if overlay.is_null() {
            ensure_snap_overlay_class();
            let class_w = to_wide(SNAP_OVERLAY_CLASS_NAME);
            let hinst = GetModuleHandleW(ptr::null());
            overlay = CreateWindowExW(
                0,
                class_w.as_ptr(),
                ptr::null(),
                WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS,
                rect.x,
                rect.y,
                rect.w,
                rect.h,
                parent,
                ptr::null_mut(),
                hinst,
                ptr::null(),
            );
            if overlay.is_null() {
                return;
            }
            sc.snap_overlay_hwnd
                .store(overlay as isize, Ordering::Relaxed);
        }

        if (prev_rect.x - rect.x).abs() > 4 || (prev_rect.y - rect.y).abs() > 4 {
            reset_snap_interaction(sc);
        }

        SetWindowPos(
            overlay,
            HWND_TOP,
            rect.x,
            rect.y,
            rect.w,
            rect.h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
}

fn raise_snap_overlay_top() {
    if IS_FULLSCREEN.load(Ordering::Relaxed) {
        return;
    }
    let Some(sc) = SUBCLASS_STATE.get() else {
        return;
    };
    let visible = sc
        .snap_rect
        .lock()
        .map(|g| g.visible && g.w > 0 && g.h > 0)
        .unwrap_or(false);
    if !visible {
        return;
    }
    let overlay = sc.snap_overlay_hwnd.load(Ordering::Relaxed) as HWND;
    if overlay.is_null() {
        return;
    }
    unsafe {
        if IsWindow(overlay) != 0 {
            SetWindowPos(
                overlay,
                HWND_TOP,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }
}

fn hide_snap_overlay_for_fullscreen() {
    let Some(sc) = SUBCLASS_STATE.get() else {
        return;
    };
    let overlay = sc.snap_overlay_hwnd.load(Ordering::Relaxed) as HWND;
    if !overlay.is_null() {
        unsafe {
            if IsWindow(overlay) != 0 {
                ShowWindow(overlay, SW_HIDE);
            }
        }
    }
    reset_snap_interaction(sc);
}

fn restore_snap_overlay_after_fullscreen() {
    if IS_FULLSCREEN.load(Ordering::Relaxed) {
        return;
    }
    let Some(sc) = SUBCLASS_STATE.get() else {
        return;
    };
    let visible = sc
        .snap_rect
        .lock()
        .map(|g| g.visible && g.w > 0 && g.h > 0)
        .unwrap_or(false);
    if !visible {
        return;
    }
    let overlay = sc.snap_overlay_hwnd.load(Ordering::Relaxed) as HWND;
    if !overlay.is_null() {
        unsafe {
            if IsWindow(overlay) != 0 {
                ShowWindow(overlay, SW_SHOWNA);
            }
        }
    }
    raise_snap_overlay_top();
}

fn destroy_snap_overlay() {
    let Some(sc) = SUBCLASS_STATE.get() else {
        return;
    };
    let overlay = sc.snap_overlay_hwnd.swap(0, Ordering::Relaxed) as HWND;
    if !overlay.is_null() {
        unsafe {
            if IsWindow(overlay) != 0 {
                let _ = DestroyWindow(overlay);
            }
        }
    }
}

unsafe extern "system" fn main_window_subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if let Some(sc) = SUBCLASS_STATE.get() {
        match msg {
            WM_NCHITTEST => {
                if is_screen_point_in_max_btn(hwnd, lparam) {
                    return HTMAXBUTTON as LRESULT;
                }
            }
            WM_NCMOUSEMOVE => {
                if wparam == HTMAXBUTTON as usize {
                    let mut tme = TRACKMOUSEEVENT {
                        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                        dwFlags: TME_NONCLIENT | TME_LEAVE,
                        hwndTrack: hwnd,
                        dwHoverTime: 0,
                    };
                    let _ = TrackMouseEvent(&mut tme);
                    if !sc.snap_hovered.swap(true, Ordering::Relaxed) {
                        emit_snap_visual_state(sc, "hover");
                    }
                } else if sc.snap_hovered.swap(false, Ordering::Relaxed) {
                    sc.snap_pressed.store(false, Ordering::Relaxed);
                    emit_snap_visual_state(sc, "idle");
                }
            }
            WM_NCMOUSELEAVE => {
                reset_snap_interaction(sc);
            }
            WM_NCLBUTTONDOWN => {
                if wparam == HTMAXBUTTON as usize {
                    sc.snap_pressed.store(true, Ordering::Relaxed);
                    emit_snap_visual_state(sc, "active");
                    return 0;
                }
            }
            WM_NCLBUTTONUP => {
                if wparam == HTMAXBUTTON as usize {
                    let was_pressed = sc.snap_pressed.swap(false, Ordering::Relaxed);
                    if was_pressed {
                        sc.snap_hovered.store(false, Ordering::Relaxed);
                        emit_snap_visual_state(sc, "idle");
                        let _ = sc.proxy.send_event(UserEvent::ToggleMaximizeWindow);
                    } else {
                        emit_snap_visual_state(sc, "hover");
                    }
                    return 0;
                }
            }
            WM_KEYDOWN => {
                let is_repeat = (lparam & (1isize << 30)) != 0;
                if wparam == VK_F11 as usize && !is_repeat {
                    let _ = sc.proxy.send_event(UserEvent::ToggleFullscreen);
                    return 0;
                }
            }
            WM_SIZE | WM_WINDOWPOSCHANGED => {
                let orig: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT =
                    std::mem::transmute(sc.orig_wndproc);
                let res = CallWindowProcW(Some(orig), hwnd, msg, wparam, lparam);
                raise_snap_overlay_top();
                return res;
            }
            WM_QUERYENDSESSION => {
                if let Some(lib) = PERSIST_LIBRARY.get() {
                    lib.persist_all();
                }
                return 1;
            }
            WM_ENDSESSION => {
                if wparam != 0 {
                    if let Some(lib) = PERSIST_LIBRARY.get() {
                        lib.persist_all();
                    }
                }
            }
            WM_NCDESTROY => {
                destroy_snap_overlay();
            }
            _ => {}
        }
        let orig: unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT =
            std::mem::transmute(sc.orig_wndproc);
        return CallWindowProcW(Some(orig), hwnd, msg, wparam, lparam);
    }
    0
}

fn install_main_window_subclass(win_hwnd: isize, proxy: EventLoopProxy<UserEvent>) {
    let hwnd = win_hwnd as HWND;
    if hwnd.is_null() {
        return;
    }
    unsafe {
        let prev = GetWindowLongPtrW(hwnd, GWLP_WNDPROC);
        if prev != 0 {
            let _ = SUBCLASS_STATE.set(SubclassState {
                orig_wndproc: prev,
                proxy,
                snap_rect: Mutex::new(SnapMaxRect::default()),
                snap_overlay_hwnd: AtomicIsize::new(0),
                snap_hovered: AtomicBool::new(false),
                snap_pressed: AtomicBool::new(false),
            });
            SetWindowLongPtrW(
                hwnd,
                GWLP_WNDPROC,
                main_window_subclass_proc as *const () as isize,
            );
        }
    }
}

unsafe fn resolve_work_area_for_rect(rc: RECT) -> RECT {
    let mon = MonitorFromRect(&rc, MONITOR_DEFAULTTONEAREST);
    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        rcMonitor: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        rcWork: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        dwFlags: 0,
    };
    if !mon.is_null() && GetMonitorInfoW(mon, &mut mi) != 0 {
        mi.rcWork
    } else {
        RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
        }
    }
}

fn clamp_rect_to_work_area(
    desired_x: Option<i32>,
    desired_y: Option<i32>,
    desired_w: i32,
    desired_h: i32,
    work_rc: RECT,
) -> (i32, i32, i32, i32) {
    let work_w = (work_rc.right - work_rc.left).max(420);
    let work_h = (work_rc.bottom - work_rc.top).max(500);
    let w = desired_w.clamp(420_i32.min(work_w), work_w);
    let h = desired_h.clamp(500_i32.min(work_h), work_h);
    let max_x = (work_rc.right - w).max(work_rc.left);
    let max_y = (work_rc.bottom - h).max(work_rc.top);

    let coords_valid = match (desired_x, desired_y) {
        (Some(dx), Some(dy)) => {
            dx > -30000
                && dy > -30000
                && dx < work_rc.right
                && dx.saturating_add(w) > work_rc.left
                && dy < work_rc.bottom
                && dy.saturating_add(h) > work_rc.top
        }
        _ => false,
    };

    let (x, y) = if coords_valid {
        let dx = desired_x.unwrap_or(work_rc.left);
        let dy = desired_y.unwrap_or(work_rc.top);
        (dx.clamp(work_rc.left, max_x), dy.clamp(work_rc.top, max_y))
    } else {
        (
            work_rc.left + (work_w - w).max(0) / 2,
            work_rc.top + (work_h - h).max(0) / 2,
        )
    };
    (x, y, w, h)
}

fn should_persist_normal_bounds(
    is_max: bool,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    work_rc: RECT,
) -> bool {
    if is_max || w < 420 || h < 500 || x <= -30000 || y <= -30000 {
        return false;
    }
    if x.saturating_add(w) <= work_rc.left
        || x >= work_rc.right
        || y.saturating_add(h) <= work_rc.top
        || y >= work_rc.bottom
    {
        return false;
    }
    let work_w = work_rc.right - work_rc.left;
    let work_h = work_rc.bottom - work_rc.top;
    if work_w > 0 && work_h > 0 && w >= work_w - 4 && h >= work_h - 4 {
        return false;
    }
    true
}

struct WebViewChildSync {
    parent: HWND,
    w: i32,
    h: i32,
}

unsafe extern "system" fn sync_wry_webview_child_proc(child: HWND, lp: LPARAM) -> BOOL {
    let info = &*(lp as *const WebViewChildSync);
    if GetParent(child) == info.parent {
        let mut cls = [0u16; 64];
        let len = GetClassNameW(child, cls.as_mut_ptr(), cls.len() as i32);
        if len > 0 {
            let name = String::from_utf16_lossy(&cls[..len as usize]);
            if name == "WRY_WEBVIEW" {
                let _ = SetWindowPos(
                    child,
                    ptr::null_mut(),
                    0,
                    0,
                    info.w,
                    info.h,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
        }
    }
    1
}

static IN_WEBVIEW_SYNC: AtomicBool = AtomicBool::new(false);

struct WebViewSyncGuard;
impl Drop for WebViewSyncGuard {
    fn drop(&mut self) {
        IN_WEBVIEW_SYNC.store(false, Ordering::SeqCst);
    }
}

/// Non-reentrant child-only sync safe to call inside `WindowEvent::Resized` (DEF-019):
/// resizes only `WRY_WEBVIEW` child HWND to `GetClientRect` and raises `STORM_SNAP_MAX_OVERLAY`
/// without sending `WM_SIZE` or `SWP_FRAMECHANGED` back to the parent window.
unsafe fn sync_wry_webview_child_only(hwnd: HWND) {
    if hwnd.is_null() || IsWindow(hwnd) == 0 || IsIconic(hwnd) != 0 {
        return;
    }
    let mut cr: RECT = std::mem::zeroed();
    if GetClientRect(hwnd, &mut cr) != 0 {
        let cw = cr.right - cr.left;
        let ch = cr.bottom - cr.top;
        if cw > 0 && ch > 0 {
            let sync_info = WebViewChildSync {
                parent: hwnd,
                w: cw,
                h: ch,
            };
            EnumChildWindows(
                hwnd,
                Some(sync_wry_webview_child_proc),
                &sync_info as *const WebViewChildSync as LPARAM,
            );
        }
    }
    raise_snap_overlay_top();
}

unsafe fn sync_webview_to_client_rect(hwnd: HWND) {
    if hwnd.is_null() || IsWindow(hwnd) == 0 {
        return;
    }
    if IN_WEBVIEW_SYNC
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }
    let _guard = WebViewSyncGuard;

    let style = GetWindowLongW(hwnd, GWL_STYLE);
    let needed = (WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX) as i32;
    if (style & needed) != needed {
        SetWindowLongW(hwnd, GWL_STYLE, style | needed);
    }
    let _ = SetWindowPos(
        hwnd,
        ptr::null_mut(),
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
    );
    if IsIconic(hwnd) != 0 {
        return;
    }
    let mut cr: RECT = std::mem::zeroed();
    if GetClientRect(hwnd, &mut cr) != 0 {
        let cw = cr.right - cr.left;
        let ch = cr.bottom - cr.top;
        if cw > 0 && ch > 0 {
            let size_wp = if IsZoomed(hwnd) != 0 {
                SIZE_MAXIMIZED as WPARAM
            } else {
                SIZE_RESTORED as WPARAM
            };
            let lparam = (((ch as usize & 0xFFFF) << 16) | (cw as usize & 0xFFFF)) as LPARAM;
            let _ = SendMessageW(hwnd, WM_SIZE, size_wp, lparam);
            let _ = SendMessageW(hwnd, WM_MOVE, 0, 0);
            let sync_info = WebViewChildSync {
                parent: hwnd,
                w: cw,
                h: ch,
            };
            EnumChildWindows(
                hwnd,
                Some(sync_wry_webview_child_proc),
                &sync_info as *const WebViewChildSync as LPARAM,
            );
        }
    }
    raise_snap_overlay_top();
}

struct WebViewRectProbe {
    parent: HWND,
    found: bool,
    w: i32,
    h: i32,
}

unsafe extern "system" fn probe_wry_webview_child_proc(child: HWND, lp: LPARAM) -> BOOL {
    let info = &mut *(lp as *mut WebViewRectProbe);
    if GetParent(child) == info.parent {
        let mut cls = [0u16; 64];
        let len = GetClassNameW(child, cls.as_mut_ptr(), cls.len() as i32);
        if len > 0 && String::from_utf16_lossy(&cls[..len as usize]) == "WRY_WEBVIEW" {
            let mut r: RECT = std::mem::zeroed();
            if GetClientRect(child, &mut r) != 0 {
                info.found = true;
                info.w = r.right - r.left;
                info.h = r.bottom - r.top;
                return 0;
            }
        }
    }
    1
}

fn compute_normal_geometry_phys(window: &Window, saved_w: Option<u32>, saved_h: Option<u32>) -> (i32, i32) {
    let scale = window.scale_factor().max(1.0);
    let hwnd = window.hwnd() as HWND;
    let mut wr: RECT = unsafe { std::mem::zeroed() };
    let probe_rc = if unsafe { GetWindowRect(hwnd, &mut wr) } != 0
        && wr.right > wr.left
        && wr.bottom > wr.top
    {
        wr
    } else {
        RECT {
            left: 0,
            top: 0,
            right: 1320,
            bottom: 840,
        }
    };
    let work_rc = unsafe { resolve_work_area_for_rect(probe_rc) };
    let work_w = (work_rc.right - work_rc.left).max(420);
    let work_h = (work_rc.bottom - work_rc.top).max(500);
    let raw_w = saved_w
        .map(|w| w as i32)
        .unwrap_or_else(|| ((1320.0 * scale).round() as i32).min((work_w as f64 * 0.88).round() as i32));
    let raw_h = saved_h
        .map(|h| h as i32)
        .unwrap_or_else(|| ((840.0 * scale).round() as i32).min((work_h as f64 * 0.88).round() as i32));
    (raw_w, raw_h)
}

fn apply_compact_mode(window: &Window, compact: bool, was_compact: bool, always_on_top: bool) {
    window.set_always_on_top(always_on_top || compact);
    window.set_min_inner_size(Some(LogicalSize::new(420.0, 500.0)));
    if compact {
        let _ = window.set_maximized(false);
        window.set_inner_size(LogicalSize::new(480.0, 720.0));
    } else if was_compact && !window.is_maximized() && window.fullscreen().is_none() {
        let (raw_w, raw_h) = compute_normal_geometry_phys(window, None, None);
        let hwnd = window.hwnd() as HWND;
        let mut wr: RECT = unsafe { std::mem::zeroed() };
        let probe_rc = if unsafe { GetWindowRect(hwnd, &mut wr) } != 0
            && wr.right > wr.left
            && wr.bottom > wr.top
        {
            wr
        } else {
            RECT {
                left: 0,
                top: 0,
                right: raw_w,
                bottom: raw_h,
            }
        };
        let work_rc = unsafe { resolve_work_area_for_rect(probe_rc) };
        let (cx, cy, cw, ch) = clamp_rect_to_work_area(None, None, raw_w, raw_h, work_rc);
        window.set_inner_size(PhysicalSize::new(cw as u32, ch as u32));
        window.set_outer_position(PhysicalPosition::new(cx, cy));
    }
    unsafe {
        sync_webview_to_client_rect(window.hwnd() as HWND);
    }
}

fn apply_initial_window_geometry(window: &Window, settings: &models::AppSettings) {
    if settings.compact_mode {
        apply_compact_mode(window, true, false, settings.always_on_top);
        return;
    }
    window.set_always_on_top(settings.always_on_top);
    window.set_min_inner_size(Some(LogicalSize::new(420.0, 500.0)));

    let hwnd = window.hwnd() as HWND;
    let scale = window.scale_factor().max(1.0);
    let has_saved_pos = settings.window_x.is_some() && settings.window_y.is_some();
    let probe_base = if let (Some(sx), Some(sy)) = (settings.window_x, settings.window_y) {
        RECT {
            left: sx,
            top: sy,
            right: sx.saturating_add(settings.window_w.unwrap_or(1320) as i32),
            bottom: sy.saturating_add(settings.window_h.unwrap_or(840) as i32),
        }
    } else {
        let mut wr: RECT = unsafe { std::mem::zeroed() };
        if unsafe { GetWindowRect(hwnd, &mut wr) } != 0
            && wr.right > wr.left
            && wr.bottom > wr.top
        {
            wr
        } else {
            RECT {
                left: 0,
                top: 0,
                right: 1320,
                bottom: 840,
            }
        }
    };
    let work_rc = unsafe { resolve_work_area_for_rect(probe_base) };
    let work_w = (work_rc.right - work_rc.left).max(420);
    let work_h = (work_rc.bottom - work_rc.top).max(500);

    let (raw_w, raw_h) = if has_saved_pos {
        (
            settings.window_w.unwrap_or(1320) as i32,
            settings.window_h.unwrap_or(840) as i32,
        )
    } else {
        let base_w = settings.window_w.unwrap_or(1320) as f64;
        let base_h = settings.window_h.unwrap_or(840) as f64;
        let scaled_w = ((base_w * scale).round() as i32).min((work_w as f64 * 0.88).round() as i32);
        let scaled_h = ((base_h * scale).round() as i32).min((work_h as f64 * 0.88).round() as i32);
        (scaled_w, scaled_h)
    };

    let (cx, cy, cw, ch) = clamp_rect_to_work_area(
        settings.window_x,
        settings.window_y,
        raw_w,
        raw_h,
        work_rc,
    );
    window.set_inner_size(PhysicalSize::new(cw as u32, ch as u32));
    window.set_outer_position(PhysicalPosition::new(cx, cy));
}

fn capture_window_geometry(
    window: &Window,
    ctrl: &AppController,
    persist_now: bool,
    shown_instant: Option<Instant>,
) -> bool {
    if !shown_instant.is_some_and(|t| t.elapsed() >= Duration::from_millis(800)) {
        return false;
    }
    if !window.is_visible()
        || window.is_minimized()
        || IS_FULLSCREEN.load(Ordering::SeqCst)
        || window.fullscreen().is_some()
    {
        return false;
    }
    let compact = ctrl.library.read(|s| s.settings.compact_mode);
    if compact {
        return false;
    }
    let hwnd = window.hwnd() as HWND;
    let is_max = window.is_maximized() || unsafe { IsZoomed(hwnd) != 0 };
    let inner = window.inner_size();
    let outer_pos = window.outer_position().ok();
    let mut changed = false;
    let snapshot = ctrl.library.write(|s| {
        if s.settings.window_maximized != is_max {
            s.settings.window_maximized = is_max;
            changed = true;
        }
        if !is_max {
            if let Some(op) = outer_pos {
                let rc = RECT {
                    left: op.x,
                    top: op.y,
                    right: op.x.saturating_add(inner.width as i32),
                    bottom: op.y.saturating_add(inner.height as i32),
                };
                let work_rc = unsafe { resolve_work_area_for_rect(rc) };
                if should_persist_normal_bounds(
                    is_max,
                    op.x,
                    op.y,
                    inner.width as i32,
                    inner.height as i32,
                    work_rc,
                ) {
                    if s.settings.window_w != Some(inner.width)
                        || s.settings.window_h != Some(inner.height)
                    {
                        s.settings.window_w = Some(inner.width);
                        s.settings.window_h = Some(inner.height);
                        changed = true;
                    }
                    if s.settings.window_x != Some(op.x) || s.settings.window_y != Some(op.y) {
                        s.settings.window_x = Some(op.x);
                        s.settings.window_y = Some(op.y);
                        changed = true;
                    }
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
            "/sanctuary_interiors.js",
            "/sanctuary_shelf.js",
            "/sanctuary_pets.js",
            "/sanctuary_book.js",
            "/sanctuary/tex/room_walnut.jpg",
            "/sanctuary/tex/rooms_meta.json",
            "/sanctuary/tex/props_pets_meta.json",
            "/sanctuary/tex/surf_desk.jpg",
            "/sanctuary/tex/study_env.jpg",
            "/sanctuary/tex/pbr_duvet_alb.webp",
            "/sanctuary/audio/voice_packs_manifest.json",
            "/parrot_mic_worklet.js",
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

fn evaluate_webview2_permission(
    uri: &str,
    allowed_origin: &str,
    is_microphone: bool,
    mic_armed: bool,
) -> bool {
    if !is_microphone || !mic_armed {
        return false;
    }
    let origin_no_slash = allowed_origin.trim_end_matches('/');
    uri.starts_with(allowed_origin) || uri == origin_no_slash
}

fn install_webview2_permission_gate(webview: &wry::WebView, allowed_origin: String) {
    let core_wv2 = unsafe { webview.controller().CoreWebView2() }
        .unwrap_or_else(|_| webview.webview());
    let mut token: i64 = 0;
    let handler = PermissionRequestedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else {
            return Ok(());
        };
        let mut uri_pwstr = windows_core::PWSTR::null();
        let uri_str = if unsafe { args.Uri(&mut uri_pwstr) }.is_ok() {
            webview2_com::take_pwstr(uri_pwstr)
        } else {
            String::new()
        };
        let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
        let kind_ok = unsafe { args.PermissionKind(&mut kind) }.is_ok();
        let is_mic = kind_ok && kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE;
        let allow = evaluate_webview2_permission(
            &uri_str,
            &allowed_origin,
            is_mic,
            storm_reader_core::ipc::is_mic_permission_armed(),
        );
        let state = if allow {
            storm_reader_core::ipc::disarm_mic_permission();
            COREWEBVIEW2_PERMISSION_STATE_ALLOW
        } else {
            COREWEBVIEW2_PERMISSION_STATE_DENY
        };
        unsafe {
            let _ = args.SetState(state);
            if let Ok(args2) =
                windows_core::Interface::cast::<ICoreWebView2PermissionRequestedEventArgs2>(&args)
            {
                let _ = args2.SetHandled(true);
            }
        }
        Ok(())
    }));
    unsafe {
        let _ = core_wv2.add_PermissionRequested(&handler, &mut token);
    }
}

fn enter_fullscreen_window(
    window: &Window,
    win_hwnd: isize,
    webview: &wry::WebView,
    fs_ctrl: &mut FullscreenController,
    ev_win_state: &WindowDialogState,
    proxy: &EventLoopProxy<UserEvent>,
) {
    let hwnd = win_hwnd as HWND;
    let was_maximized = window.is_maximized() || unsafe { IsZoomed(hwnd) != 0 };
    let current_rect = if was_maximized {
        None
    } else {
        unsafe { read_window_outer_rect(hwnd) }
    };
    if !fs_ctrl.enter_fullscreen(was_maximized, current_rect) {
        return;
    }
    IS_FULLSCREEN.store(true, Ordering::SeqCst);
    ev_win_state.fullscreen.store(true, Ordering::SeqCst);
    hide_snap_overlay_for_fullscreen();
    window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
    let _ = proxy.send_event(UserEvent::SyncWindowLayout);
    let _ = webview.evaluate_script(
        "window.__stormOnFullscreenState && window.__stormOnFullscreenState(true);",
    );
}

fn exit_fullscreen_window(
    window: &Window,
    win_hwnd: isize,
    webview: &wry::WebView,
    fs_ctrl: &mut FullscreenController,
    ev_win_state: &WindowDialogState,
    proxy: &EventLoopProxy<UserEvent>,
) {
    let Some(pre) = fs_ctrl.exit_fullscreen() else {
        return;
    };
    let hwnd = win_hwnd as HWND;
    IS_FULLSCREEN.store(false, Ordering::SeqCst);
    ev_win_state.fullscreen.store(false, Ordering::SeqCst);
    window.set_fullscreen(None);
    unsafe {
        let style = GetWindowLongW(hwnd, GWL_STYLE);
        let needed = (WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX) as i32;
        if (style & needed) != needed {
            SetWindowLongW(hwnd, GWL_STYLE, style | needed);
        }
    }
    if pre.was_maximized {
        window.set_maximized(true);
        unsafe {
            if IsZoomed(hwnd) == 0 {
                let _ = ShowWindow(hwnd, SW_MAXIMIZE);
            }
        }
    } else {
        if window.is_maximized() || unsafe { IsZoomed(hwnd) != 0 } {
            window.set_maximized(false);
        }
        if let Some((x, y, w, h)) = pre.normal_rect {
            let probe_rc = RECT {
                left: x,
                top: y,
                right: x.saturating_add(w as i32),
                bottom: y.saturating_add(h as i32),
            };
            let work_rc = unsafe { resolve_work_area_for_rect(probe_rc) };
            let (cx, cy, cw, ch) =
                clamp_rect_to_work_area(Some(x), Some(y), w as i32, h as i32, work_rc);
            unsafe {
                let _ = SetWindowPos(
                    hwnd,
                    ptr::null_mut(),
                    cx,
                    cy,
                    cw,
                    ch,
                    SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                );
            }
        }
    }
    let is_max = window.is_maximized() || unsafe { IsZoomed(hwnd) != 0 };
    ev_win_state.maximized.store(is_max, Ordering::SeqCst);
    restore_snap_overlay_after_fullscreen();
    let _ = proxy.send_event(UserEvent::SyncWindowLayout);
    let _ = webview.evaluate_script(&format!(
        "window.__stormOnMaxState && window.__stormOnMaxState({});window.__stormOnFullscreenState && window.__stormOnFullscreenState(false);",
        if is_max { "true" } else { "false" }
    ));
}

fn main() {
    if std::env::args().any(|a| a == "--self-test") {
        if let Err(e) = run_self_test() {
            eprintln!("Self-test failed: {e}");
            std::process::exit(1);
        }
        return;
    }

    let smoke_mode = std::env::args().any(|a| a == "--startup-smoke-test");
    let smoke_tmp_dir: Option<PathBuf> = if smoke_mode {
        let dir = std::env::temp_dir().join(format!("storm_reader_smoke_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::create_dir_all(&dir);
        storage::set_data_dir_override(dir.clone());
        Some(dir)
    } else {
        None
    };

    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let aumid = to_wide("STORM.READER");
        let _ = SetCurrentProcessExplicitAppUserModelID(aumid.as_ptr());
    }

    let cli_file = if smoke_mode { None } else { extract_cli_file_arg() };
    if !smoke_mode && activate_existing_instance(cli_file.as_deref()) {
        return;
    }

    let rt = Arc::new(
        tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .worker_threads(3)
            .build()
            .expect("Failed to start Tokio runtime"),
    );

    let http = storm_reader_core::ipc::default_http_client();

    let library = LibraryEngine::load();
    if !smoke_mode {
        let _ = PERSIST_LIBRARY.set(library.clone());
    }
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
    if !smoke_mode {
        storage::write_runtime_endpoint(server_port, &session_token);
    }

    let eff_lang = storage::resolve_effective_language(&settings.language);
    let tray_handle = if smoke_mode {
        None
    } else {
        Some(tray::spawn_tray(
            proxy.clone(),
            &settings.theme,
            &settings.accent,
            &eff_lang,
            &settings.font,
        ))
    };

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
        .with_resizable(true)
        .with_min_inner_size(LogicalSize::new(420.0, 500.0))
        .with_visible(false);
    if let Some(icon) = load_window_icon() {
        wb = wb.with_window_icon(Some(icon));
    }
    let window = wb.build(&event_loop).expect("Failed to create window");
    let win_hwnd = window.hwnd();
    if !smoke_mode {
        storage::write_runtime_endpoint_full(server_port, &session_token, std::process::id(), win_hwnd);
    }
    let mut pending_start_maximized = settings.window_maximized && !settings.compact_mode;
    apply_initial_window_geometry(&window, &settings);
    let initial_dwm_dark: i32 = if matches!(
        models::normalize_theme_name(&settings.theme).as_str(),
        "day" | "dream" | "elements" | "city"
    ) {
        0
    } else {
        1
    };
    unsafe {
        let _ = DwmSetWindowAttribute(
            win_hwnd as HWND,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &initial_dwm_dark as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let style = GetWindowLongW(win_hwnd as HWND, GWL_STYLE);
        let needed = (WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX) as i32;
        if (style & needed) != needed {
            SetWindowLongW(win_hwnd as HWND, GWL_STYLE, style | needed);
        }
        let _ = SetWindowPos(
            win_hwnd as HWND,
            ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_DROPFILES_MSG, MSGFLT_ALLOW, ptr::null_mut());
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_COPYDATA_MSG, MSGFLT_ALLOW, ptr::null_mut());
        let _ = ChangeWindowMessageFilterEx(win_hwnd as HWND, WM_COPYGLOBALDATA_MSG, MSGFLT_ALLOW, ptr::null_mut());
    }
    install_main_window_subclass(win_hwnd, proxy.clone());
    win_state.owner_hwnd.store(win_hwnd, Ordering::SeqCst);
    win_state.maximized.store(pending_start_maximized, Ordering::SeqCst);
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
    install_webview2_permission_gate(&webview, allowed_origin.clone());

    let init_proxy = proxy.clone();
    let init_ctrl = ctrl.clone();
    let auto_scan = settings.auto_scan_on_start;
    let watch_folders = settings.watch_folders.clone();
    let auto_upd = settings.auto_check_updates;
    rt.spawn(async move {
        tokio::time::sleep(Duration::from_millis(2200)).await;
        if !UI_READY_RECEIVED.load(Ordering::SeqCst) {
            let _ = init_proxy.send_event(UserEvent::UiReady);
        }
        if let Some(fp) = cli_file {
            init_ctrl.spawn_import_paths(vec![PathBuf::from(fp)], true);
        }
        if !smoke_mode && auto_scan && !watch_folders.is_empty() {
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
        if !smoke_mode && auto_upd {
            tokio::time::sleep(Duration::from_secs(2)).await;
            init_ctrl.spawn_check_updates(false);
        }
    });

    let smoke_ui_ready = Arc::new(AtomicBool::new(false));
    let smoke_sync_done = Arc::new(AtomicBool::new(false));
    let smoke_resized_count = Arc::new(AtomicUsize::new(0));
    if smoke_mode {
        let w_hwnd = win_hwnd;
        let w_proxy = proxy.clone();
        let w_ready = Arc::clone(&smoke_ui_ready);
        let w_sync = Arc::clone(&smoke_sync_done);
        let w_res = Arc::clone(&smoke_resized_count);
        let w_tmp = smoke_tmp_dir.clone();
        std::thread::spawn(move || {
            let start = Instant::now();
            // 1. Wait 600ms and verify UI thread responds to WM_NULL (proves zero Resized/WM_SIZE hang)
            std::thread::sleep(Duration::from_millis(600));
            let mut probe_res: usize = 0;
            let alive1 = unsafe {
                SendMessageTimeoutW(
                    w_hwnd as HWND,
                    WM_NULL,
                    0,
                    0,
                    SMTO_ABORTIFHUNG,
                    1500,
                    &mut probe_res,
                )
            };
            if alive1 == 0 {
                eprintln!("STARTUP_SMOKE_FAIL: UI thread hung on WM_NULL at +600ms (resized_count={})", w_res.load(Ordering::Relaxed));
                if let Some(ref d) = w_tmp { let _ = std::fs::remove_dir_all(d); }
                std::process::exit(2);
            }
            // 2. Wait up to 9s for UiReady + SyncWindowLayout to complete
            while start.elapsed() < Duration::from_secs(9) {
                if w_ready.load(Ordering::SeqCst) && w_sync.load(Ordering::SeqCst) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            if !w_ready.load(Ordering::SeqCst) || !w_sync.load(Ordering::SeqCst) {
                eprintln!(
                    "STARTUP_SMOKE_FAIL: timed out waiting for UiReady/SyncWindowLayout (ready={}, sync={}, resized_count={})",
                    w_ready.load(Ordering::SeqCst),
                    w_sync.load(Ordering::SeqCst),
                    w_res.load(Ordering::Relaxed)
                );
                if let Some(ref d) = w_tmp { let _ = std::fs::remove_dir_all(d); }
                std::process::exit(3);
            }
            // 3. Verify UI thread still responsive after UiReady + SyncWindowLayout
            let alive2 = unsafe {
                SendMessageTimeoutW(
                    w_hwnd as HWND,
                    WM_NULL,
                    0,
                    0,
                    SMTO_ABORTIFHUNG,
                    1500,
                    &mut probe_res,
                )
            };
            let rc_cnt = w_res.load(Ordering::Relaxed);
            if alive2 == 0 || rc_cnt > 25 {
                eprintln!("STARTUP_SMOKE_FAIL: post-sync hang or Resized loop (alive2={alive2}, resized_count={rc_cnt})");
                if let Some(ref d) = w_tmp { let _ = std::fs::remove_dir_all(d); }
                std::process::exit(4);
            }
            // 4. Verify WRY_WEBVIEW child HWND exists and matches parent GetClientRect within <= 2px
            let mut cr: RECT = unsafe { std::mem::zeroed() };
            let got_cr = unsafe { GetClientRect(w_hwnd as HWND, &mut cr) } != 0;
            let mut probe = WebViewRectProbe {
                parent: w_hwnd as HWND,
                found: false,
                w: 0,
                h: 0,
            };
            unsafe {
                EnumChildWindows(
                    w_hwnd as HWND,
                    Some(probe_wry_webview_child_proc),
                    &mut probe as *mut WebViewRectProbe as LPARAM,
                );
            }
            let cw = cr.right - cr.left;
            let ch = cr.bottom - cr.top;
            if !got_cr || !probe.found || (probe.w - cw).abs() > 2 || (probe.h - ch).abs() > 2 {
                eprintln!(
                    "STARTUP_SMOKE_FAIL: WRY_WEBVIEW rect mismatch (found={}, child={}x{}, client={}x{})",
                    probe.found, probe.w, probe.h, cw, ch
                );
                if let Some(ref d) = w_tmp { let _ = std::fs::remove_dir_all(d); }
                std::process::exit(5);
            }
            println!(
                "STARTUP_SMOKE_OK: version={} elapsed_ms={} resized_count={} client={}x{} webview={}x{}",
                env!("CARGO_PKG_VERSION"),
                start.elapsed().as_millis(),
                rc_cnt,
                cw,
                ch,
                probe.w,
                probe.h
            );
            let _ = w_proxy.send_event(UserEvent::ExitApp);
            std::thread::sleep(Duration::from_secs(3));
            if let Some(ref d) = w_tmp { let _ = std::fs::remove_dir_all(d); }
            std::process::exit(0);
        });
    }

    let mut shown_instant: Option<Instant> = None;
    let mut shown_once = false;
    let mut last_geom_save = Instant::now();
    let mut geom_dirty = false;
    let mut last_compact_mode = settings.compact_mode;
    let mut last_always_on_top = settings.always_on_top;
    let mut fs_ctrl = FullscreenController::default();
    if let Some((rx, ry, rw, rh)) = unsafe { read_window_outer_rect(win_hwnd as HWND) } {
        fs_ctrl.record_normal_bounds(false, rx, ry, rw, rh);
    }
    let mut last_fs_toggle: Option<Instant> = None;
    let mut last_dwm_dark: i32 = initial_dwm_dark;
    let mut last_tray_sig: (String, String, String, String) = (
        settings.theme.clone(),
        settings.accent.clone(),
        eff_lang.clone(),
        settings.font.clone(),
    );
    let mut last_tray_tooltip: String = clean_title.to_string();
    let mut last_taskbar_tooltip: String = clean_title.to_string();
    let ev_win_state = win_state.clone();
    let ui_ready_proxy = proxy.clone();
    let ui_ready_rt = Arc::clone(&rt);
    let ev_smoke_ready = Arc::clone(&smoke_ui_ready);
    let ev_smoke_sync = Arc::clone(&smoke_sync_done);
    let ev_smoke_resized = Arc::clone(&smoke_resized_count);
    let ev_smoke_tmp = smoke_tmp_dir.clone();
    event_loop.run(move |event, _, control_flow| {
        let _ = &web_context;
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event:
                    WindowEvent::KeyboardInput {
                        event: ref key_ev,
                        is_synthetic: false,
                        ..
                    },
                ..
            } => {
                if key_ev.state == ElementState::Pressed
                    && !key_ev.repeat
                    && (key_ev.logical_key == Key::F11 || key_ev.physical_key == KeyCode::F11)
                {
                    let _ = ui_ready_proxy.send_event(UserEvent::ToggleFullscreen);
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(_),
                ..
            } => {
                ev_smoke_resized.fetch_add(1, Ordering::Relaxed);
                // DEF-019: Strictly non-reentrant child-only sync on Resized (never send WM_SIZE/SWP_FRAMECHANGED to parent).
                unsafe {
                    sync_wry_webview_child_only(win_hwnd as HWND);
                }
                if fs_ctrl.can_persist_bounds()
                    && !window.is_minimized()
                    && !ev_win_state.dialog_open.load(Ordering::SeqCst)
                {
                    let is_max = window.is_maximized() || unsafe { IsZoomed(win_hwnd as HWND) != 0 };
                    if !is_max {
                        if let Some((rx, ry, rw, rh)) =
                            unsafe { read_window_outer_rect(win_hwnd as HWND) }
                        {
                            fs_ctrl.record_normal_bounds(false, rx, ry, rw, rh);
                        }
                    }
                }
                if shown_once
                    && !smoke_mode
                    && fs_ctrl.can_persist_bounds()
                    && !ev_win_state.dialog_open.load(Ordering::SeqCst)
                {
                    ev_win_state.maximized.store(window.is_maximized(), Ordering::SeqCst);
                    ev_win_state.fullscreen.store(
                        fs_ctrl.is_fullscreen() || window.fullscreen().is_some(),
                        Ordering::SeqCst,
                    );
                    let due = last_geom_save.elapsed() >= Duration::from_millis(900);
                    let changed = capture_window_geometry(&window, &ctrl, due, shown_instant);
                    if changed {
                        if due {
                            last_geom_save = Instant::now();
                            geom_dirty = false;
                        } else {
                            geom_dirty = true;
                        }
                    } else if geom_dirty && due {
                        capture_window_geometry(&window, &ctrl, true, shown_instant);
                        last_geom_save = Instant::now();
                        geom_dirty = false;
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::ScaleFactorChanged { .. },
                ..
            } => {
                unsafe {
                    sync_webview_to_client_rect(win_hwnd as HWND);
                }
                let _ = ui_ready_proxy.send_event(UserEvent::SyncWindowLayout);
                if shown_once
                    && !smoke_mode
                    && fs_ctrl.can_persist_bounds()
                    && !ev_win_state.dialog_open.load(Ordering::SeqCst)
                {
                    ev_win_state.maximized.store(window.is_maximized(), Ordering::SeqCst);
                    ev_win_state.fullscreen.store(
                        fs_ctrl.is_fullscreen() || window.fullscreen().is_some(),
                        Ordering::SeqCst,
                    );
                    let due = last_geom_save.elapsed() >= Duration::from_millis(900);
                    let changed = capture_window_geometry(&window, &ctrl, due, shown_instant);
                    if changed {
                        if due {
                            last_geom_save = Instant::now();
                            geom_dirty = false;
                        } else {
                            geom_dirty = true;
                        }
                    } else if geom_dirty && due {
                        capture_window_geometry(&window, &ctrl, true, shown_instant);
                        last_geom_save = Instant::now();
                        geom_dirty = false;
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Moved(_),
                ..
            } => {
                if fs_ctrl.can_persist_bounds()
                    && !window.is_minimized()
                    && !ev_win_state.dialog_open.load(Ordering::SeqCst)
                {
                    let is_max = window.is_maximized() || unsafe { IsZoomed(win_hwnd as HWND) != 0 };
                    if !is_max {
                        if let Some((rx, ry, rw, rh)) =
                            unsafe { read_window_outer_rect(win_hwnd as HWND) }
                        {
                            fs_ctrl.record_normal_bounds(false, rx, ry, rw, rh);
                        }
                    }
                }
                if shown_once
                    && fs_ctrl.can_persist_bounds()
                    && !ev_win_state.dialog_open.load(Ordering::SeqCst)
                {
                    ev_win_state.maximized.store(window.is_maximized(), Ordering::SeqCst);
                    ev_win_state.fullscreen.store(
                        fs_ctrl.is_fullscreen() || window.fullscreen().is_some(),
                        Ordering::SeqCst,
                    );
                    let due = last_geom_save.elapsed() >= Duration::from_millis(900);
                    let changed = capture_window_geometry(&window, &ctrl, due, shown_instant);
                    if changed {
                        if due {
                            last_geom_save = Instant::now();
                            geom_dirty = false;
                        } else {
                            geom_dirty = true;
                        }
                    } else if geom_dirty && due {
                        capture_window_geometry(&window, &ctrl, true, shown_instant);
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
                    capture_window_geometry(&window, &ctrl, false, shown_instant);
                    geom_dirty = false;
                }
                if !smoke_mode {
                    ctrl.library.persist_all();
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
                        if !smoke_mode {
                            window.set_visible(true);
                            if pending_start_maximized {
                                pending_start_maximized = false;
                                window.set_maximized(true);
                            }
                            shown_instant = Some(Instant::now());
                            window.set_focus();
                        } else {
                            shown_instant = Some(Instant::now());
                        }
                        unsafe {
                            sync_webview_to_client_rect(win_hwnd as HWND);
                        }
                        ev_smoke_ready.store(true, Ordering::SeqCst);
                        let is_max = window.is_maximized() || unsafe { IsZoomed(win_hwnd as HWND) != 0 };
                        ev_win_state.maximized.store(is_max, Ordering::SeqCst);
                        let _ = webview.evaluate_script(&format!(
                            "window.__stormOnMaxState && window.__stormOnMaxState({});",
                            if is_max { "true" } else { "false" }
                        ));
                        let sync_proxy = ui_ready_proxy.clone();
                        ui_ready_rt.spawn(async move {
                            tokio::time::sleep(Duration::from_millis(150)).await;
                            let _ = sync_proxy.send_event(UserEvent::SyncWindowLayout);
                        });
                    }
                }
                UserEvent::SyncWindowLayout => {
                    if shown_once {
                        unsafe {
                            sync_webview_to_client_rect(win_hwnd as HWND);
                        }
                        ev_smoke_sync.store(true, Ordering::SeqCst);
                    }
                }
                UserEvent::UpdateSnapMaxRect { x, y, w, h, visible } => {
                    sync_snap_overlay_hwnd(
                        win_hwnd,
                        SnapMaxRect {
                            visible,
                            x,
                            y,
                            w,
                            h,
                        },
                    );
                }
                UserEvent::ShowWindow => {
                    let keep_top = ctrl.library.read(|s| s.settings.always_on_top || s.settings.compact_mode);
                    shown_once = true;
                    if shown_instant.is_none() {
                        shown_instant = Some(Instant::now());
                    }
                    window.set_visible(true);
                    window.set_minimized(false);
                    unsafe {
                        restore_and_focus_window(win_hwnd as HWND, keep_top);
                        sync_webview_to_client_rect(win_hwnd as HWND);
                    }
                }
                UserEvent::HideToTray => {
                    if !smoke_mode {
                        ctrl.library.persist_all();
                    }
                    window.set_visible(false);
                }
                UserEvent::MinimizeWindow => {
                    window.set_minimized(true);
                }
                UserEvent::ToggleMaximizeWindow => {
                    if fs_ctrl.is_fullscreen() {
                        exit_fullscreen_window(
                            &window,
                            win_hwnd,
                            &webview,
                            &mut fs_ctrl,
                            &ev_win_state,
                            &ui_ready_proxy,
                        );
                    }
                    window.set_maximized(!window.is_maximized());
                    unsafe {
                        sync_webview_to_client_rect(win_hwnd as HWND);
                    }
                    let is_max = window.is_maximized() || unsafe { IsZoomed(win_hwnd as HWND) != 0 };
                    ev_win_state.maximized.store(is_max, Ordering::SeqCst);
                    if shown_once {
                        capture_window_geometry(&window, &ctrl, true, shown_instant);
                        last_geom_save = Instant::now();
                        geom_dirty = false;
                    }
                    let _ = webview.evaluate_script(&format!(
                        "window.__stormOnMaxState && window.__stormOnMaxState({});",
                        if is_max { "true" } else { "false" }
                    ));
                }
                UserEvent::ToggleFullscreen => {
                    let debounced = last_fs_toggle
                        .map(|t| t.elapsed() < Duration::from_millis(180))
                        .unwrap_or(false);
                    if !debounced {
                        last_fs_toggle = Some(Instant::now());
                        if fs_ctrl.is_fullscreen() {
                            exit_fullscreen_window(
                                &window,
                                win_hwnd,
                                &webview,
                                &mut fs_ctrl,
                                &ev_win_state,
                                &ui_ready_proxy,
                            );
                        } else {
                            enter_fullscreen_window(
                                &window,
                                win_hwnd,
                                &webview,
                                &mut fs_ctrl,
                                &ev_win_state,
                                &ui_ready_proxy,
                            );
                        }
                    }
                }
                UserEvent::SetFullscreen(on) => {
                    if on {
                        enter_fullscreen_window(
                            &window,
                            win_hwnd,
                            &webview,
                            &mut fs_ctrl,
                            &ev_win_state,
                            &ui_ready_proxy,
                        );
                    } else {
                        exit_fullscreen_window(
                            &window,
                            win_hwnd,
                            &webview,
                            &mut fs_ctrl,
                            &ev_win_state,
                            &ui_ready_proxy,
                        );
                    }
                }
                UserEvent::ToggleCompact => {
                    if fs_ctrl.is_fullscreen() {
                        exit_fullscreen_window(
                            &window,
                            win_hwnd,
                            &webview,
                            &mut fs_ctrl,
                            &ev_win_state,
                            &ui_ready_proxy,
                        );
                    }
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
                    let tray_sig = (
                        payload.settings.theme.clone(),
                        payload.settings.accent.clone(),
                        eff_lang,
                        payload.settings.font.clone(),
                    );
                    if tray_sig != last_tray_sig {
                        if let Some(ref th) = tray_handle {
                            th.update_theme(&tray_sig.0, &tray_sig.1, &tray_sig.2, &tray_sig.3);
                        }
                        last_tray_sig = tray_sig;
                    }
                    let dark: i32 = if matches!(
                        models::normalize_theme_name(&payload.settings.theme).as_str(),
                        "day" | "dream" | "elements" | "city"
                    ) {
                        0
                    } else {
                        1
                    };
                    if dark != last_dwm_dark {
                        unsafe {
                            let _ = DwmSetWindowAttribute(
                                win_hwnd as HWND,
                                DWMWA_USE_IMMERSIVE_DARK_MODE,
                                &dark as *const i32 as *const _,
                                std::mem::size_of::<i32>() as u32,
                            );
                        }
                        last_dwm_dark = dark;
                    }
                    if last_tray_tooltip != clean_title {
                        if let Some(ref th) = tray_handle {
                            th.update_tooltip(clean_title);
                        }
                        last_tray_tooltip = clean_title.to_string();
                    }
                    if last_taskbar_tooltip != clean_title {
                        taskbar_ctrl.set_thumbnail_tooltip(win_hwnd, clean_title);
                        last_taskbar_tooltip = clean_title.to_string();
                    }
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
                    if compact == last_compact_mode && always_on_top == last_always_on_top {
                        // Zero window mutation when neither compact_mode nor always_on_top changed
                    } else if compact == last_compact_mode {
                        // Only always_on_top changed: never alter size, maximized, or fullscreen
                        window.set_always_on_top(always_on_top || compact);
                        last_always_on_top = always_on_top;
                    } else {
                        if compact && fs_ctrl.is_fullscreen() {
                            exit_fullscreen_window(
                                &window,
                                win_hwnd,
                                &webview,
                                &mut fs_ctrl,
                                &ev_win_state,
                                &ui_ready_proxy,
                            );
                        }
                        let was_c = last_compact_mode;
                        apply_compact_mode(&window, compact, was_c, always_on_top);
                        last_compact_mode = compact;
                        last_always_on_top = always_on_top;
                    }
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
                    let pre_rect = ev_win_state
                        .pre_dialog_rect
                        .lock()
                        .ok()
                        .and_then(|mut g| g.take());
                    let hwnd = win_hwnd as HWND;
                    let mut restored_any = false;
                    if fullscreen {
                        let cur_rect = unsafe { read_window_outer_rect(hwnd) };
                        let need_fs = !IS_FULLSCREEN.load(Ordering::SeqCst)
                            || window.fullscreen().is_none()
                            || rect_drifted_gt(pre_rect, cur_rect, 4);
                        if need_fs {
                            IS_FULLSCREEN.store(true, Ordering::SeqCst);
                            fs_ctrl.is_fullscreen = true;
                            hide_snap_overlay_for_fullscreen();
                            window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
                            ev_win_state.fullscreen.store(true, Ordering::SeqCst);
                            restored_any = true;
                        }
                    } else if maximized {
                        if unsafe { IsZoomed(hwnd) == 0 } {
                            unsafe {
                                let _ = ShowWindow(hwnd, SW_MAXIMIZE);
                            }
                            if !window.is_maximized() {
                                window.set_maximized(true);
                            }
                            ev_win_state.maximized.store(true, Ordering::SeqCst);
                            let _ = webview.evaluate_script(
                                "window.__stormOnMaxState && window.__stormOnMaxState(true);",
                            );
                            restored_any = true;
                        }
                    } else if let Some((px, py, pw, ph)) = pre_rect {
                        let cur_rect = unsafe { read_window_outer_rect(hwnd) };
                        if rect_drifted_gt(Some((px, py, pw, ph)), cur_rect, 4) {
                            if window.is_maximized() || unsafe { IsZoomed(hwnd) != 0 } {
                                window.set_maximized(false);
                            }
                            unsafe {
                                let _ = SetWindowPos(
                                    hwnd,
                                    ptr::null_mut(),
                                    px,
                                    py,
                                    pw as i32,
                                    ph as i32,
                                    SWP_NOZORDER | SWP_NOACTIVATE,
                                );
                            }
                            restored_any = true;
                        }
                    }
                    if restored_any {
                        unsafe {
                            sync_webview_to_client_rect(hwnd);
                        }
                    }
                    window.set_focus();
                }
                UserEvent::ExitApp => {
                    if shown_once && !smoke_mode {
                        capture_window_geometry(&window, &ctrl, false, shown_instant);
                    }
                    destroy_snap_overlay();
                    if !smoke_mode {
                        ctrl.library.persist_all();
                        storage::clear_runtime_port();
                    }
                    if let Some(ref th) = tray_handle {
                        th.shutdown();
                    }
                    if let Some(ref d) = ev_smoke_tmp {
                        let _ = std::fs::remove_dir_all(d);
                    }
                    *control_flow = ControlFlow::Exit;
                }
            },
            _ => {}
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_rect_to_work_area_handles_negative_oversized_and_off_monitor() {
        let work_150 = RECT {
            left: 0,
            top: 0,
            right: 1280,
            bottom: 720,
        };

        // 1. Negative y clamps cleanly inside work area
        let (x1, y1, w1, h1) = clamp_rect_to_work_area(Some(100), Some(-40), 1000, 600, work_150);
        assert!(x1 >= work_150.left);
        assert!(y1 >= work_150.top);
        assert!(x1 + w1 <= work_150.right);
        assert!(y1 + h1 <= work_150.bottom);
        assert_eq!((x1, y1, w1, h1), (100, 0, 1000, 600));

        // 2. Oversized 1680x940 on 1280x720 work area clamps to work area bounds
        let (x2, y2, w2, h2) = clamp_rect_to_work_area(Some(50), Some(50), 1680, 940, work_150);
        assert!(x2 >= work_150.left);
        assert!(y2 >= work_150.top);
        assert!(w2 <= 1280);
        assert!(h2 <= 720);
        assert!(x2 + w2 <= work_150.right);
        assert!(y2 + h2 <= work_150.bottom);
        assert_eq!((x2, y2, w2, h2), (0, 0, 1280, 720));

        // 3. Off-monitor coordinates center cleanly inside work area
        let (x3, y3, w3, h3) = clamp_rect_to_work_area(Some(3200), Some(1800), 1000, 600, work_150);
        assert_eq!((x3, y3, w3, h3), (140, 60, 1000, 600));

        let (x4, y4, w4, h4) =
            clamp_rect_to_work_area(Some(-2500), Some(-1200), 1000, 600, work_150);
        assert_eq!((x4, y4, w4, h4), (140, 60, 1000, 600));

        // 4. Absent coordinates center cleanly
        let (x5, y5, w5, h5) = clamp_rect_to_work_area(None, None, 1000, 600, work_150);
        assert_eq!((x5, y5, w5, h5), (140, 60, 1000, 600));
    }

    #[test]
    fn should_persist_normal_bounds_rejects_max_tiny_minimized_and_full_work() {
        let work = RECT {
            left: 0,
            top: 0,
            right: 1280,
            bottom: 720,
        };
        assert!(!should_persist_normal_bounds(true, 100, 80, 1000, 600, work));
        assert!(!should_persist_normal_bounds(false, 100, 80, 300, 300, work));
        assert!(!should_persist_normal_bounds(false, -32000, -32000, 1000, 600, work));
        assert!(!should_persist_normal_bounds(false, 0, 0, 1280, 720, work));
        assert!(!should_persist_normal_bounds(false, 2600, 100, 1000, 600, work));
        assert!(should_persist_normal_bounds(false, 100, 80, 1000, 600, work));
    }

    #[test]
    fn snap_max_rect_and_signed_multimonitor_coords_work() {
        let rect = SnapMaxRect {
            visible: true,
            x: 1200,
            y: 6,
            w: 34,
            h: 28,
        };
        assert!(rect.contains_client_point(1200, 6));
        assert!(rect.contains_client_point(1233, 33));
        assert!(!rect.contains_client_point(1234, 6));
        assert!(!rect.contains_client_point(1200, 34));
        assert!(!rect.contains_client_point(1199, 10));

        let hidden = SnapMaxRect {
            visible: false,
            ..rect
        };
        assert!(!hidden.contains_client_point(1210, 15));

        let neg_x: i16 = -540;
        let neg_y: i16 = -120;
        let packed = ((neg_x as u16 as u32) | ((neg_y as u16 as u32) << 16)) as isize;
        let pt = decode_lparam_screen_pt(packed);
        assert_eq!(pt.x, -540);
        assert_eq!(pt.y, -120);
    }

    #[test]
    fn snap_overlay_child_hwnd_returns_htmaxbutton_and_zero_ex_transparent() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{GWL_EXSTYLE, WS_EX_TRANSPARENT};
        ensure_snap_overlay_class();
        let class_w = to_wide(SNAP_OVERLAY_CLASS_NAME);
        let static_w = to_wide("STATIC");
        unsafe {
            let hinst = GetModuleHandleW(ptr::null());
            // Hidden offscreen parent window (zero visible UI / zero focus steal, #3052)
            let parent = CreateWindowExW(
                0,
                static_w.as_ptr(),
                ptr::null(),
                0,
                -32000,
                -32000,
                200,
                100,
                ptr::null_mut(),
                ptr::null_mut(),
                hinst,
                ptr::null(),
            );
            assert!(!parent.is_null());
            let overlay = CreateWindowExW(
                0,
                class_w.as_ptr(),
                ptr::null(),
                WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS,
                120,
                4,
                34,
                28,
                parent,
                ptr::null_mut(),
                hinst,
                ptr::null(),
            );
            assert!(!overlay.is_null());
            let ex_style = GetWindowLongPtrW(overlay, GWL_EXSTYLE) as u32;
            assert_eq!(ex_style & WS_EX_TRANSPARENT, 0);
            let ht = SendMessageW(overlay, WM_NCHITTEST, 0, 0);
            assert_eq!(ht, HTMAXBUTTON as LRESULT);
            let _ = DestroyWindow(overlay);
            let _ = DestroyWindow(parent);
        }
    }

    #[test]
    fn pre_fullscreen_state_machine_restores_exact_normal_and_maximized_and_blocks_bounds() {
        // 1. Normal -> F11 -> exact normal rect restore; fullscreen bounds never overwrite normal bounds
        let mut fs = FullscreenController::default();
        assert!(!fs.is_fullscreen());
        assert!(fs.can_persist_bounds());

        fs.record_normal_bounds(false, 140, 90, 1280, 800);
        assert!(fs.enter_fullscreen(false, Some((140, 90, 1280, 800))));
        assert!(fs.is_fullscreen());
        assert!(!fs.can_persist_bounds(), "bounds persistence must be blocked while fullscreen");

        // Attempting to record fullscreen monitor bounds while in fullscreen must be ignored
        fs.record_normal_bounds(false, 0, 0, 1920, 1080);
        // Re-entering fullscreen while already fullscreen must be idempotent and preserve pre_fullscreen
        assert!(!fs.enter_fullscreen(true, Some((0, 0, 1920, 1080))));

        let restored_norm = fs.exit_fullscreen().expect("must return PreFullscreenState");
        assert_eq!(
            restored_norm,
            PreFullscreenState {
                was_maximized: false,
                normal_rect: Some((140, 90, 1280, 800)),
            }
        );
        assert!(!fs.is_fullscreen());
        assert!(fs.can_persist_bounds());
        assert!(fs.exit_fullscreen().is_none());

        // 2. Maximized -> F11 -> maximized restore while keeping last known normal_rect
        fs.record_normal_bounds(false, 100, 70, 1200, 760);
        fs.record_normal_bounds(true, 0, 0, 1920, 1032);
        assert!(fs.enter_fullscreen(true, None));
        assert!(fs.is_fullscreen());
        assert!(!fs.can_persist_bounds());

        let restored_max = fs.exit_fullscreen().expect("must return maximized PreFullscreenState");
        assert_eq!(
            restored_max,
            PreFullscreenState {
                was_maximized: true,
                normal_rect: Some((100, 70, 1200, 760)),
            }
        );
        assert!(!fs.is_fullscreen());
        assert!(fs.can_persist_bounds());
    }

    #[test]
    fn webview2_permission_gate_origin_kind_and_arm_checks() {
        let origin = "http://127.0.0.1:54321/";
        assert!(evaluate_webview2_permission(
            "http://127.0.0.1:54321/?token=abc",
            origin,
            true,
            true
        ));
        assert!(evaluate_webview2_permission(
            "http://127.0.0.1:54321/",
            origin,
            true,
            true
        ));
        assert!(evaluate_webview2_permission(
            "http://127.0.0.1:54321",
            origin,
            true,
            true
        ));
        // Unarmed microphone must be denied
        assert!(!evaluate_webview2_permission(
            "http://127.0.0.1:54321/",
            origin,
            true,
            false
        ));
        // Non-microphone permissions (camera, geolocation, notifications) must always be denied
        assert!(!evaluate_webview2_permission(
            "http://127.0.0.1:54321/",
            origin,
            false,
            true
        ));
        // Foreign origins / port-prefix spoofs / scheme mismatches must be denied
        for bad_uri in [
            "http://127.0.0.1:543210/",
            "http://127.0.0.1:54321.evil.test/",
            "http://127.0.0.1:54321@evil.test/",
            "https://127.0.0.1:54321/",
            "http://localhost:54321/",
            "https://evil.example/",
            "",
        ] {
            assert!(
                !evaluate_webview2_permission(bad_uri, origin, true, true),
                "must deny bad origin: {bad_uri}"
            );
        }
    }
}
