use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::formats;
use crate::library::LibraryEngine;
use crate::models::{
    AnnotationRecord, AppSettings, AppStatePayload, ReadingStats, SelfPubPushOptions, UpdateInfo,
    UserEvent,
};
use crate::selfpub::SelfPubClient;
use crate::selfpub_meta;
use crate::storage;
use crate::updater;

static SETTINGS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);
static COLS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);
static ANNS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);
static STATS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);
static SELFPUB_PUSH_IN_FLIGHT: AtomicBool = AtomicBool::new(false);
static SELFPUB_CREATE_IN_FLIGHT: AtomicBool = AtomicBool::new(false);
pub static UI_READY_RECEIVED: AtomicBool = AtomicBool::new(false);
static MIC_PERM_ARMED_UNTIL_MS: AtomicU64 = AtomicU64::new(0);
const MIC_PERM_TTL_MS: u64 = 15_000;

fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn arm_mic_permission() {
    MIC_PERM_ARMED_UNTIL_MS.store(
        now_epoch_ms().saturating_add(MIC_PERM_TTL_MS),
        Ordering::Release,
    );
}

pub fn disarm_mic_permission() {
    MIC_PERM_ARMED_UNTIL_MS.store(0, Ordering::Release);
}

pub fn is_mic_permission_armed() -> bool {
    let until = MIC_PERM_ARMED_UNTIL_MS.load(Ordering::Acquire);
    until > 0 && now_epoch_ms() <= until
}

fn sanitize_shelf_placements(
    placements: &mut std::collections::BTreeMap<String, crate::models::ShelfBookPlacement>,
) {
    for p in placements.values_mut() {
        if !p.x_norm.is_finite() {
            p.x_norm = 0.0;
        }
        if !p.z_off.is_finite() {
            p.z_off = 0.0;
        }
        if !p.yaw.is_finite() {
            p.yaw = 0.0;
        }
        if !p.pitch.is_finite() {
            p.pitch = 0.0;
        }
        if !p.roll.is_finite() {
            p.roll = 0.0;
        }
        if !p.stack_y.is_finite() {
            p.stack_y = 0.0;
        }
        if p.pose.trim().is_empty() {
            p.pose = "stand".to_string();
        }
    }
}

struct ScanFlightGuard(Arc<AtomicBool>);

impl ScanFlightGuard {
    fn try_acquire(flag: &Arc<AtomicBool>) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self(Arc::clone(flag)))
    }
}

impl Drop for ScanFlightGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

struct SelfPubPushFlightGuard;

impl SelfPubPushFlightGuard {
    fn try_acquire() -> Option<Self> {
        SELFPUB_PUSH_IN_FLIGHT
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self)
    }
}

impl Drop for SelfPubPushFlightGuard {
    fn drop(&mut self) {
        SELFPUB_PUSH_IN_FLIGHT.store(false, Ordering::Release);
    }
}

struct SelfPubCreateFlightGuard;

impl SelfPubCreateFlightGuard {
    fn try_acquire() -> Option<Self> {
        SELFPUB_CREATE_IN_FLIGHT
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self)
    }
}

impl Drop for SelfPubCreateFlightGuard {
    fn drop(&mut self) {
        SELFPUB_CREATE_IN_FLIGHT.store(false, Ordering::Release);
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncFoldersResult {
    pub added: usize,
    pub updated: usize,
    pub skipped_duplicates: usize,
    pub failed: usize,
    pub missing_dirs: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct IpcMessage {
    pub cmd: String,
    #[serde(default)]
    pub payload: Value,
}

pub trait HostBridge: Send + Sync {
    fn platform(&self) -> &'static str;
    fn emit_event(&self, event: UserEvent);
    fn emit_js(&self, js: String) {
        self.emit_event(UserEvent::EvalJs(js));
    }
    fn call_ui(&self, fn_name: &str, args: Vec<Value>) {
        let rendered = args
            .iter()
            .map(|v| serde_json::to_string(v).unwrap_or_else(|_| "null".to_string()))
            .collect::<Vec<_>>()
            .join(", ");
        self.emit_js(format!("window.{fn_name} && window.{fn_name}({rendered});"));
    }
    fn pick_books(&self, ctrl: AppController);
    fn pick_folder(&self, ctrl: AppController, add_watch: bool, recursive: bool);
    fn pick_book_cover(&self, ctrl: AppController, book_id: String);
    fn export_catalog(&self, ctrl: AppController, fmt: String);
    fn save_quote_card(&self, ctrl: AppController, bytes: Vec<u8>);
    fn export_annotations(&self, ctrl: AppController, book_id: Option<String>);
    fn export_backup(&self, ctrl: AppController);
    fn import_backup(&self, ctrl: AppController);
    fn show_in_explorer(&self, path: String);
    fn copy_text(&self, text: String);
    fn open_url(&self, url: String);
    fn associate_book_formats(&self, ctrl: AppController);
    fn launch_update(&self, ctrl: AppController, path: PathBuf);
    fn pick_custom_font(&self, _ctrl: AppController) {}
    fn parse_and_resize(&self, _dir: &str) {}
}

#[derive(Clone)]
pub struct AppController {
    pub library: LibraryEngine,
    pub selfpub: SelfPubClient,
    pub http: reqwest::Client,
    pub rt: Arc<tokio::runtime::Runtime>,
    pub host: Arc<dyn HostBridge>,
    pub update_info: Arc<Mutex<Option<UpdateInfo>>>,
    pub server_port: u16,
}

impl AppController {
    pub fn snapshot_payload(&self) -> AppStatePayload {
        let (settings, books, collections, annotations, stats) = self.library.read(|s| {
            (
                s.settings.clone(),
                s.books.clone(),
                s.collections.clone(),
                s.annotations.clone(),
                s.stats.clone(),
            )
        });
        let update_info = self
            .update_info
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone();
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
            platform: self.host.platform().to_string(),
            os_language: storage::detect_os_language(),
        }
    }

    pub fn push_state(&self) {
        let payload = self.snapshot_payload();
        self.host.emit_event(UserEvent::PushState(Box::new(payload)));
    }

    pub fn toast(&self, kind: &str, text: &str) {
        self.host.emit_event(UserEvent::ToastMessage {
            kind: kind.to_string(),
            text: text.to_string(),
        });
    }

    pub fn toast_key(&self, kind: &str, key: &str, arg: &str) {
        self.host.emit_event(UserEvent::ToastKey {
            kind: kind.to_string(),
            key: key.to_string(),
            arg: arg.to_string(),
        });
    }

    pub fn save_settings_async(&self, s: AppSettings) {
        self.save_settings_with_eco_async(s, false);
    }

    pub fn save_settings_with_eco_async(&self, s: AppSettings, explicit_appearance: bool) {
        let seq = SETTINGS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel) + 1;
        self.rt.spawn_blocking(move || {
            if let Ok(true) = storage::save_settings_if_latest(&s, &SETTINGS_SAVE_SEQ, seq) {
                if explicit_appearance {
                    let _ = storage::save_ecosystem_profile_from_user_action(&s);
                }
            }
        });
    }

    #[allow(dead_code)]
    pub fn save_books_async(&self, books: Vec<crate::models::BookRecord>) {
        let seq = storage::next_books_save_seq();
        self.rt.spawn_blocking(move || {
            let _ = storage::save_books_if_latest(&books, &storage::BOOKS_SAVE_SEQ, seq);
        });
    }

    pub fn save_collections_async(&self, cols: Vec<crate::models::CollectionRecord>) {
        let seq = COLS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel) + 1;
        self.rt.spawn_blocking(move || {
            let _ = storage::save_collections_if_latest(&cols, &COLS_SAVE_SEQ, seq);
        });
    }

    pub fn save_annotations_async(&self, anns: Vec<AnnotationRecord>) {
        let seq = ANNS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel) + 1;
        self.rt.spawn_blocking(move || {
            let _ = storage::save_annotations_if_latest(&anns, &ANNS_SAVE_SEQ, seq);
        });
    }

    #[allow(dead_code)]
    pub fn save_stats_async(&self, stats: ReadingStats) {
        let seq = STATS_SAVE_SEQ.fetch_add(1, Ordering::AcqRel) + 1;
        self.rt.spawn_blocking(move || {
            let _ = storage::save_stats_if_latest(&stats, &STATS_SAVE_SEQ, seq);
        });
    }

    #[allow(dead_code)]
    pub fn eval_js(&self, js: String) {
        self.host.emit_js(js);
    }

    pub fn call_ui(&self, fn_name: &str, args: Vec<Value>) {
        self.host.call_ui(fn_name, args);
    }

    pub fn spawn_import_paths(&self, paths: Vec<PathBuf>, open_first: bool) {
        let specs: Vec<(PathBuf, bool)> = paths.into_iter().map(|p| (p, true)).collect();
        self.spawn_import_specs(specs, open_first);
    }

    pub fn spawn_import_specs(&self, specs: Vec<(PathBuf, bool)>, open_first: bool) {
        if specs.is_empty() {
            return;
        }
        let Some(guard) = ScanFlightGuard::try_acquire(&self.library.scan_in_flight) else {
            self.toast_key("info", "toast_scanning", "");
            return;
        };
        let ctrl = self.clone();
        self.rt.spawn(async move {
            let _guard = guard;
            ctrl.host.emit_event(UserEvent::ImportProgress {
                done: 0,
                total: specs.len(),
                label: "__scanning__".to_string(),
            });
            let lib = ctrl.library.clone();
            let specs_c = specs.clone();
            let host_cb = Arc::clone(&ctrl.host);
            let summary = tokio::task::spawn_blocking(move || {
                let cb = |done: usize, total: usize, label: &str| {
                    host_cb.emit_event(UserEvent::ImportProgress {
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
                updated: 0,
                skipped_duplicates: 0,
                failed: 1,
                added_ids: Vec::new(),
                errors: vec!["Import worker panic".to_string()],
            });
            ctrl.host.emit_event(UserEvent::ImportProgress {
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
                let summary_v = serde_json::to_value(&summary).unwrap_or_else(|_| json!({}));
                ctrl.call_ui("__stormOnImportDone", vec![summary_v, json!(open_first)]);
            } else if summary.updated > 0 {
                ctrl.toast_key(
                    "success",
                    "toast_sync_summary",
                    &format!(
                        "+{} / ~{} / ={}",
                        summary.added, summary.updated, summary.skipped_duplicates
                    ),
                );
            } else if summary.skipped_duplicates > 0 {
                ctrl.toast_key(
                    "info",
                    "toast_dups_skipped",
                    &summary.skipped_duplicates.to_string(),
                );
                if open_first && specs.len() == 1 {
                    let target_lower = specs[0].0.to_string_lossy().to_ascii_lowercase();
                    if let Some(existing_id) = ctrl.library.read(|s| {
                        s.books
                            .iter()
                            .find(|b| b.file_path.to_ascii_lowercase() == target_lower)
                            .map(|b| b.id.clone())
                    }) {
                        ctrl.call_ui("__stormOpenBook", vec![json!(existing_id)]);
                    }
                }
            } else if summary.failed > 0 {
                ctrl.toast("error", &summary.errors.join("; "));
            }
        });
    }

    pub async fn sync_watch_folders(&self, only_path: Option<String>) -> Result<SyncFoldersResult, String> {
        let Some(guard) = ScanFlightGuard::try_acquire(&self.library.scan_in_flight) else {
            self.toast_key("info", "toast_scanning", "");
            return Err("Sync already in progress".to_string());
        };
        let _guard = guard;

        let lib_miss = self.library.clone();
        let _ = tokio::task::spawn_blocking(move || lib_miss.scan_missing_files()).await;

        let targets: Vec<(PathBuf, bool)> = self.library.read(|s| {
            if let Some(ref single) = only_path {
                let rec = s
                    .settings
                    .watch_folders
                    .iter()
                    .find(|w| w.path == *single)
                    .map(|w| w.recursive)
                    .unwrap_or(s.settings.scan_recursive_default);
                vec![(PathBuf::from(single), rec)]
            } else {
                s.settings
                    .watch_folders
                    .iter()
                    .map(|w| (PathBuf::from(&w.path), w.recursive))
                    .collect()
            }
        });

        let mut existing_specs = Vec::new();
        let mut missing_dirs = Vec::new();
        for (p, rec) in targets {
            if p.is_dir() {
                existing_specs.push((p, rec));
            } else {
                missing_dirs.push(p.to_string_lossy().to_string());
            }
        }

        if !missing_dirs.is_empty() {
            self.toast_key("error", "toast_sync_missing_dir", &missing_dirs.join(", "));
        }

        let summary = if !existing_specs.is_empty() {
            self.host.emit_event(UserEvent::ImportProgress {
                done: 0,
                total: existing_specs.len(),
                label: "__scanning__".to_string(),
            });
            let lib = self.library.clone();
            let specs_c = existing_specs.clone();
            let host_cb = Arc::clone(&self.host);
            let res = tokio::task::spawn_blocking(move || {
                let cb = |done: usize, total: usize, label: &str| {
                    host_cb.emit_event(UserEvent::ImportProgress {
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
                updated: 0,
                skipped_duplicates: 0,
                failed: 1,
                added_ids: Vec::new(),
                errors: vec!["Sync worker panic".to_string()],
            });
            self.host.emit_event(UserEvent::ImportProgress {
                done: existing_specs.len(),
                total: existing_specs.len(),
                label: String::new(),
            });
            res
        } else {
            crate::models::ImportSummary {
                added: 0,
                updated: 0,
                skipped_duplicates: 0,
                failed: 0,
                added_ids: Vec::new(),
                errors: Vec::new(),
            }
        };

        self.push_state();

        if summary.added > 0 || summary.updated > 0 {
            self.toast_key(
                "success",
                "toast_sync_summary",
                &format!(
                    "+{} / ~{} / ={}",
                    summary.added, summary.updated, summary.skipped_duplicates
                ),
            );
            if summary.added > 0 {
                let summary_v = serde_json::to_value(&summary).unwrap_or_else(|_| json!({}));
                self.call_ui("__stormOnImportDone", vec![summary_v, json!(false)]);
            }
        } else if summary.failed > 0 {
            self.toast("error", &summary.errors.join("; "));
        } else if missing_dirs.is_empty() {
            self.toast_key(
                "info",
                "toast_sync_uptodate",
                &summary.skipped_duplicates.to_string(),
            );
        }

        Ok(SyncFoldersResult {
            added: summary.added,
            updated: summary.updated,
            skipped_duplicates: summary.skipped_duplicates,
            failed: summary.failed,
            missing_dirs,
            errors: summary.errors,
        })
    }

    pub fn spawn_check_updates(&self, manual: bool) {
        let ctrl = self.clone();
        self.rt.spawn(async move {
            let info = updater::check_for_updates(&ctrl.http).await;
            {
                let mut ui = ctrl.update_info.lock().unwrap_or_else(|e| e.into_inner());
                *ui = Some(info.clone());
            }
            ctrl.host.emit_event(UserEvent::UpdateCheckDone { info, manual });
            ctrl.push_state();
        });
    }
}

pub fn handle_ipc(ctrl: &AppController, msg: IpcMessage) {
    match msg.cmd.as_str() {
        "ui_ready" => {
            UI_READY_RECEIVED.store(true, Ordering::SeqCst);
            ctrl.push_state();
            ctrl.host.emit_event(UserEvent::UiReady);
        }
        "win_min" => ctrl.host.emit_event(UserEvent::MinimizeWindow),
        "win_max" => ctrl.host.emit_event(UserEvent::ToggleMaximizeWindow),
        "win_close" => {
            let close_to_tray = ctrl.library.read(|s| s.settings.close_to_tray);
            if close_to_tray {
                ctrl.host.emit_event(UserEvent::HideToTray);
            } else {
                ctrl.host.emit_event(UserEvent::RequestExit);
            }
        }
        "win_quit" => ctrl.host.emit_event(UserEvent::ExitApp),
        "win_drag" => ctrl.host.emit_event(UserEvent::DragWindow),
        "win_resize" => {
            if let Some(dir_s) = msg.payload.get("dir").and_then(|v| v.as_str()) {
                ctrl.host.parse_and_resize(dir_s);
            }
        }
        "toggle_fullscreen" => ctrl.host.emit_event(UserEvent::ToggleFullscreen),
        "win_fullscreen" => {
            if msg
                .payload
                .get("toggle")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                ctrl.host.emit_event(UserEvent::ToggleFullscreen);
            } else {
                let on = msg
                    .payload
                    .get("on")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                ctrl.host.emit_event(UserEvent::SetFullscreen(on));
            }
        }
        "win_compact" => ctrl.host.emit_event(UserEvent::ToggleCompact),
        "update_snap_max_rect" | "set_max_btn_rect" => {
            let visible = msg
                .payload
                .get("visible")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let x = msg
                .payload
                .get("x")
                .and_then(|v| v.as_i64())
                .unwrap_or(0)
                .clamp(-32768, 32767) as i32;
            let y = msg
                .payload
                .get("y")
                .and_then(|v| v.as_i64())
                .unwrap_or(0)
                .clamp(-32768, 32767) as i32;
            let w = msg
                .payload
                .get("w")
                .and_then(|v| v.as_i64())
                .unwrap_or(0)
                .clamp(0, 4096) as i32;
            let h = msg
                .payload
                .get("h")
                .and_then(|v| v.as_i64())
                .unwrap_or(0)
                .clamp(0, 4096) as i32;
            ctrl.host
                .emit_event(UserEvent::UpdateSnapMaxRect { x, y, w, h, visible });
        }
        "get_state" => ctrl.push_state(),
        "update_settings" => {
            let explicit_flag = msg
                .payload
                .get("explicit_appearance")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if let Ok(mut new_s) = serde_json::from_value::<AppSettings>(msg.payload) {
                new_s.language = storage::normalize_language_code(&new_s.language);
                new_s.font = storage::normalize_font_name(&new_s.font);
                new_s.font_default_v2_migrated = true;
                sanitize_shelf_placements(&mut new_s.sanctuary.shelf_placements);
                crate::models::sanitize_parrot_memory(&mut new_s.sanctuary.parrot_memory);
                new_s.glass_blur = new_s.glass_blur.min(28);
                let compact = new_s.compact_mode;
                let always_on_top = new_s.always_on_top;
                let (appearance_changed, window_mode_changed) = ctrl.library.write(|s| {
                    let prev = &s.settings;
                    let app_diff = prev.theme != new_s.theme
                        || !prev.accent.eq_ignore_ascii_case(&new_s.accent)
                        || prev.font != new_s.font
                        || prev.language != new_s.language
                        || (prev.ui_scale - new_s.ui_scale).abs() > 0.005
                        || prev.nav_structure != new_s.nav_structure
                        || prev.icon_pack != new_s.icon_pack
                        || prev.layout_view != new_s.layout_view
                        || prev.icon_only_nav != new_s.icon_only_nav
                        || prev.reduced_motion != new_s.reduced_motion
                        || prev.glass_blur != new_s.glass_blur
                        || prev.glass_enabled != new_s.glass_enabled
                        || prev.dot_grid_enabled != new_s.dot_grid_enabled;
                    let win_diff = prev.compact_mode != new_s.compact_mode
                        || prev.always_on_top != new_s.always_on_top;
                    if new_s.device_watch_folders.is_empty()
                        && !s.settings.device_watch_folders.is_empty()
                    {
                        new_s.device_watch_folders = s.settings.device_watch_folders.clone();
                    }
                    new_s.device_watch_folders.insert(
                        storage::current_device_id(),
                        new_s.watch_folders.clone(),
                    );
                    s.settings = new_s.clone();
                    (app_diff, win_diff)
                });
                ctrl.save_settings_with_eco_async(new_s, explicit_flag || appearance_changed);
                if window_mode_changed {
                    ctrl.host.emit_event(UserEvent::ApplyWindowMode { compact, always_on_top });
                }
                ctrl.push_state();
            }
        }
        "update_sanctuary" => {
            let silent = msg
                .payload
                .get("_silent")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            if let Ok(mut new_sc) = serde_json::from_value::<crate::models::SanctuarySettings>(msg.payload) {
                sanitize_shelf_placements(&mut new_sc.shelf_placements);
                crate::models::sanitize_parrot_memory(&mut new_sc.parrot_memory);
                let s_snap = ctrl.library.write(|s| {
                    s.settings.sanctuary = new_sc;
                    s.settings.clone()
                });
                ctrl.save_settings_async(s_snap);
                if !silent {
                    ctrl.push_state();
                }
            }
        }
        "clear_parrot_memory" => {
            let s_snap = ctrl.library.write(|s| {
                s.settings.sanctuary.parrot_memory.entries.clear();
                s.settings.clone()
            });
            ctrl.save_settings_async(s_snap);
            ctrl.push_state();
        }
        "arm_mic_permission" => {
            arm_mic_permission();
        }
        "associate_book_formats" => ctrl.host.associate_book_formats(ctrl.clone()),
        "pick_books" => ctrl.host.pick_books(ctrl.clone()),
        "pick_folder" => {
            let add_watch = msg
                .payload
                .get("watch")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let default_rec = ctrl.library.read(|s| s.settings.scan_recursive_default);
            let recursive = msg
                .payload
                .get("recursive")
                .and_then(|v| v.as_bool())
                .unwrap_or(default_rec);
            ctrl.host.pick_folder(ctrl.clone(), add_watch, recursive);
        }
        "import_paths" => {
            let recursive = msg
                .payload
                .get("recursive")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let open_first = msg
                .payload
                .get("open_first")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let specs: Vec<(PathBuf, bool)> = msg
                .payload
                .get("paths")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str())
                        .filter(|s| !s.trim().is_empty())
                        .map(|s| (PathBuf::from(s), recursive))
                        .collect()
                })
                .unwrap_or_default();
            if !specs.is_empty() {
                ctrl.spawn_import_specs(specs, open_first);
            }
        }
        "scan_device_books" => {
            let mut candidates: Vec<(PathBuf, bool)> = Vec::new();
            #[cfg(target_os = "android")]
            {
                for root in [
                    "/storage/emulated/0/Books",
                    "/storage/emulated/0/Download",
                    "/storage/emulated/0/Documents",
                    "/storage/emulated/0/STORM READER/books",
                ] {
                    let p = PathBuf::from(root);
                    if p.is_dir() {
                        candidates.push((p, true));
                    }
                }
            }
            #[cfg(not(target_os = "android"))]
            {
                let bdir = storage::books_dir();
                if bdir.is_dir() {
                    candidates.push((bdir, true));
                }
            }
            if candidates.is_empty() {
                ctrl.toast_key("info", "toast_dups_skipped", "0");
            } else {
                ctrl.spawn_import_specs(candidates, false);
            }
        }
        "remove_watch_folder" => {
            if let Some(folder) = msg.payload.get("path").and_then(|v| v.as_str()) {
                let s_snap = ctrl.library.write(|s| {
                    s.settings.watch_folders.retain(|x| x.path != folder);
                    s.settings.device_watch_folders.insert(
                        storage::current_device_id(),
                        s.settings.watch_folders.clone(),
                    );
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
                    s.settings.device_watch_folders.insert(
                        storage::current_device_id(),
                        s.settings.watch_folders.clone(),
                    );
                    s.settings.clone()
                });
                ctrl.save_settings_async(s_snap);
                ctrl.push_state();
            }
        }
        "scan_single_watch_folder" => {
            if let Some(folder) = msg.payload.get("path").and_then(|v| v.as_str()) {
                let only = folder.to_string();
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    let _ = ctrl_c.sync_watch_folders(Some(only)).await;
                });
            }
        }
        "rescan_watch_folders" => {
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _ = ctrl_c.sync_watch_folders(None).await;
            });
        }
        "save_progress" => {
            let bid = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if !bid.is_empty() {
                let progress = msg
                    .payload
                    .get("progress")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);
                let chapter = msg
                    .payload
                    .get("chapter")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0) as usize;
                let page = msg
                    .payload
                    .get("page")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(1) as usize;
                let total_pages = msg
                    .payload
                    .get("total_pages")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0) as usize;
                let scroll_ratio = msg
                    .payload
                    .get("scroll_ratio")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);
                let secs = msg
                    .payload
                    .get("session_secs")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                let pdelta = msg
                    .payload
                    .get("pages_delta")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                let lib = ctrl.library.clone();
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn_blocking(move || {
                    lib.update_progress(
                        &bid,
                        progress,
                        chapter,
                        page,
                        total_pages,
                        scroll_ratio,
                        secs,
                        pdelta,
                        true,
                    );
                    let stats = lib.read(|s| s.stats.clone());
                    let stats_v = serde_json::to_value(&stats).unwrap_or_else(|_| json!({}));
                    ctrl_c.call_ui(
                        "__stormOnBookProgress",
                        vec![
                            json!(bid),
                            json!(progress),
                            json!(chapter),
                            json!(page),
                            json!(total_pages),
                            json!(scroll_ratio),
                            stats_v,
                        ],
                    );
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
                            b.authors = a
                                .iter()
                                .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                                .filter(|s| !s.is_empty())
                                .collect();
                        }
                        if let Some(ser) = msg.payload.get("series").and_then(|v| v.as_str()) {
                            b.series = if ser.trim().is_empty() {
                                None
                            } else {
                                Some(ser.trim().to_string())
                            };
                        }
                        if let Some(si) = msg.payload.get("series_index") {
                            b.series_index = si.as_f64();
                        }
                        if let Some(d) = msg.payload.get("description").and_then(|v| v.as_str()) {
                            b.description = if d.trim().is_empty() {
                                None
                            } else {
                                Some(d.trim().to_string())
                            };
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
                            b.tags = tags
                                .iter()
                                .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                                .filter(|s| !s.is_empty())
                                .collect();
                        }
                        if let Some(cids) =
                            msg.payload.get("collection_ids").and_then(|v| v.as_array())
                        {
                            b.collection_ids = cids
                                .iter()
                                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                                .collect();
                        }
                    }
                    s.books.clone()
                });
                let _ = storage::save_books(&snap);
                ctrl.push_state();
            }
        }
        "pick_book_cover" => {
            let bid = msg
                .payload
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if !bid.is_empty() {
                ctrl.host.pick_book_cover(ctrl.clone(), bid);
            }
        }
        "delete_books" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let permanent = msg
                .payload
                .get("permanent")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let disk = msg
                .payload
                .get("delete_disk")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            ctrl.library.delete_books(&ids, permanent, disk, false);
            let (books_snap, anns_snap) = ctrl
                .library
                .read(|s| (s.books.clone(), s.annotations.clone()));
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_annotations(&anns_snap);
            ctrl.push_state();
        }
        "empty_trash" => {
            let disk = msg
                .payload
                .get("delete_disk")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let count = ctrl.library.empty_trash(disk, false);
            let (books_snap, anns_snap) = ctrl
                .library
                .read(|s| (s.books.clone(), s.annotations.clone()));
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_annotations(&anns_snap);
            ctrl.push_state();
            ctrl.toast_key("success", "toast_trash_emptied", &count.to_string());
        }
        "restore_books" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            ctrl.library.restore_books(&ids, false);
            let snap = ctrl.library.read(|s| s.books.clone());
            let _ = storage::save_books(&snap);
            ctrl.push_state();
        }
        "batch_status" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let status = msg
                .payload
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("unread");
            let id_set: std::collections::HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
            let snap = ctrl.library.write(|s| {
                for b in &mut s.books {
                    if id_set.contains(b.id.as_str()) {
                        b.status = status.to_string();
                    }
                }
                s.books.clone()
            });
            let _ = storage::save_books(&snap);
            ctrl.push_state();
        }
        "batch_favorite" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let fav = msg
                .payload
                .get("favorite")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let snap = ctrl.library.batch_favorite(&ids, fav, false);
            let _ = storage::save_books(&snap);
            ctrl.push_state();
        }
        "batch_add_tag" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let tag = msg.payload.get("tag").and_then(|v| v.as_str()).unwrap_or("");
            let snap = ctrl.library.batch_add_tag(&ids, tag, false);
            let _ = storage::save_books(&snap);
            ctrl.push_state();
        }
        "batch_collection" => {
            let ids: Vec<String> = msg
                .payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let cid = msg
                .payload
                .get("collection_id")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let assign = msg
                .payload
                .get("assign")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            for id in ids {
                ctrl.library.toggle_book_collection(&id, cid, assign, false);
            }
            let snap = ctrl.library.read(|s| s.books.clone());
            let _ = storage::save_books(&snap);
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
            let (books_snap, anns_snap) = ctrl
                .library
                .read(|s| (s.books.clone(), s.annotations.clone()));
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_annotations(&anns_snap);
            ctrl.push_state();
            ctrl.toast_key("success", "toast_missing_removed", &removed.to_string());
        }
        "find_duplicates" => {
            let lib = ctrl.library.clone();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn_blocking(move || {
                let groups = lib.find_duplicate_groups();
                let cnt = groups.len();
                ctrl_c.toast_key("info", "toast_dups_found", &cnt.to_string());
                if let Ok(gv) = serde_json::to_value(&groups) {
                    ctrl_c.call_ui("__stormOnDuplicatesFound", vec![gv]);
                }
            });
        }
        "export_catalog" => {
            let fmt = msg
                .payload
                .get("format")
                .and_then(|v| v.as_str())
                .unwrap_or("csv")
                .to_string();
            ctrl.host.export_catalog(ctrl.clone(), fmt);
        }
        "save_quote_card" => {
            let b64 = msg
                .payload
                .get("data_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let payload_b64 = b64
                .strip_prefix("data:image/png;base64,")
                .unwrap_or(&b64)
                .to_string();
            if !payload_b64.is_empty() && payload_b64.len() <= 12 * 1024 * 1024 {
                use base64::Engine;
                if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(payload_b64.trim()) {
                    if bytes.len() <= 8 * 1024 * 1024 {
                        ctrl.host.save_quote_card(ctrl.clone(), bytes);
                    }
                }
            }
        }
        "create_collection" => {
            let name = msg
                .payload
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let desc = msg
                .payload
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let color = msg
                .payload
                .get("color")
                .and_then(|v| v.as_str())
                .unwrap_or("#8b5cf6")
                .to_string();
            let icon = msg
                .payload
                .get("icon")
                .and_then(|v| v.as_str())
                .unwrap_or("folder")
                .to_string();
            let assign_book = msg
                .payload
                .get("assign_book_id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            if !name.trim().is_empty() {
                let col = ctrl.library.create_collection(name, desc, color, icon, false);
                let cols_snap = ctrl.library.read(|s| s.collections.clone());
                let _ = storage::save_collections(&cols_snap);
                if let Some(bid) = assign_book {
                    ctrl.library.toggle_book_collection(&bid, &col.id, true, false);
                    let books_snap = ctrl.library.read(|s| s.books.clone());
                    let _ = storage::save_books(&books_snap);
                }
                ctrl.push_state();
            }
        }
        "update_collection" => {
            let id = msg.payload.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let name = msg
                .payload
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let desc = msg
                .payload
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let color = msg
                .payload
                .get("color")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let icon = msg
                .payload
                .get("icon")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if !id.is_empty() {
                ctrl.library.update_collection(id, name, desc, color, icon, false);
                let cols_snap = ctrl.library.read(|s| s.collections.clone());
                ctrl.save_collections_async(cols_snap);
                ctrl.push_state();
            }
        }
        "delete_collection" => {
            if let Some(id) = msg.payload.get("id").and_then(|v| v.as_str()) {
                ctrl.library.delete_collection(id, false);
                let (cols_snap, books_snap) =
                    ctrl.library.read(|s| (s.collections.clone(), s.books.clone()));
                let _ = storage::save_collections(&cols_snap);
                let _ = storage::save_books(&books_snap);
                ctrl.push_state();
            }
        }
        "toggle_book_collection" => {
            let bid = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let cid = msg
                .payload
                .get("collection_id")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let assign = msg
                .payload
                .get("assign")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            if !bid.is_empty() && !cid.is_empty() {
                ctrl.library.toggle_book_collection(bid, cid, assign, false);
                let books_snap = ctrl.library.read(|s| s.books.clone());
                let _ = storage::save_books(&books_snap);
                ctrl.push_state();
            }
        }
        "add_annotation" => {
            if let Ok(ann) = serde_json::from_value::<AnnotationRecord>(msg.payload) {
                ctrl.library.add_annotation(ann, false);
                let anns_snap = ctrl.library.read(|s| s.annotations.clone());
                ctrl.save_annotations_async(anns_snap);
                ctrl.push_state();
            }
        }
        "update_annotation" => {
            if let Some(id) = msg.payload.get("id").and_then(|v| v.as_str()) {
                let note = msg.payload.get("note_text").and_then(|v| v.as_str()).map(|s| s.to_string());
                let color = msg.payload.get("color").and_then(|v| v.as_str()).map(|s| s.to_string());
                if ctrl.library.update_annotation(id, note, color, false) {
                    let anns_snap = ctrl.library.read(|s| s.annotations.clone());
                    ctrl.save_annotations_async(anns_snap);
                    ctrl.push_state();
                }
            }
        }
        "delete_annotation" => {
            if let Some(id) = msg.payload.get("id").and_then(|v| v.as_str()) {
                ctrl.library.delete_annotation(id, false);
                let anns_snap = ctrl.library.read(|s| s.annotations.clone());
                ctrl.save_annotations_async(anns_snap);
                ctrl.push_state();
            }
        }
        "export_annotations" => {
            let book_id = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            ctrl.host.export_annotations(ctrl.clone(), book_id);
        }
        "export_backup" => ctrl.host.export_backup(ctrl.clone()),
        "import_backup" => ctrl.host.import_backup(ctrl.clone()),
        "show_in_explorer" => {
            if let Some(p) = msg.payload.get("path").and_then(|v| v.as_str()) {
                ctrl.host.show_in_explorer(p.to_string());
            }
        }
        "copy_text" => {
            if let Some(txt) = msg.payload.get("text").and_then(|v| v.as_str()) {
                ctrl.host.copy_text(txt.to_string());
            }
        }
        "open_url" => {
            if let Some(u) = msg.payload.get("url").and_then(|v| v.as_str()) {
                if u.starts_with("https://") || u.starts_with("http://") {
                    ctrl.host.open_url(u.to_string());
                }
            }
        }
        "check_updates" => ctrl.spawn_check_updates(true),
        "download_update" => {
            let maybe_info = ctrl
                .update_info
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .clone();
            if let Some(mut info) = maybe_info {
                let req_url = msg
                    .payload
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                let req_name = msg
                    .payload
                    .get("asset_name")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                if !req_url.is_empty() && updater::is_allowed_download_url(&req_url) {
                    info.download_url = req_url;
                    if !req_name.is_empty() {
                        info.asset_name = req_name;
                    }
                }
                if !info.download_url.is_empty() && info.has_update {
                    let ctrl_c = ctrl.clone();
                    ctrl.rt.spawn(async move {
                        let host = Arc::clone(&ctrl_c.host);
                        let res = updater::download_installer(&ctrl_c.http, &info, |d, t, pct| {
                            host.emit_event(UserEvent::UpdateDownloadProgress {
                                downloaded: d,
                                total: t,
                                percent: pct,
                                status: "downloading".to_string(),
                            });
                        })
                        .await;
                        match res {
                            Ok(installer_path) => {
                                ctrl_c.host.emit_event(UserEvent::UpdateDownloadProgress {
                                    downloaded: 0,
                                    total: 0,
                                    percent: 100,
                                    status: "launching".to_string(),
                                });
                                ctrl_c.host.launch_update(ctrl_c.clone(), installer_path);
                            }
                            Err(e) => {
                                ctrl_c.host.emit_event(UserEvent::UpdateDownloadError(e.clone()));
                                ctrl_c.toast("error", &e);
                            }
                        }
                    });
                }
            }
        }
        // ==================== SELFPUB (LitRes Authors) ====================
        "selfpub_login" => {
            let email = msg
                .payload
                .get("email")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let password = msg
                .payload
                .get("password")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.login(&email, &password).await {
                    Ok(st) => {
                        let st_v = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
                        ctrl_c.call_ui("__stormSelfPubAuth", vec![json!(true), st_v]);
                        ctrl_c.push_state();
                    }
                    Err(e) => {
                        ctrl_c.call_ui("__stormSelfPubAuth", vec![json!(false), json!(e)]);
                    }
                }
            });
        }
        "selfpub_login_cookie" => {
            let cookie = msg
                .payload
                .get("cookie")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.login_with_cookie_header(&cookie).await {
                    Ok(st) => {
                        let st_v = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
                        ctrl_c.call_ui("__stormSelfPubAuth", vec![json!(true), st_v]);
                        ctrl_c.push_state();
                    }
                    Err(e) => {
                        ctrl_c.call_ui("__stormSelfPubAuth", vec![json!(false), json!(e)]);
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
            let state = msg
                .payload
                .get("state")
                .and_then(|v| v.as_str())
                .unwrap_or("unpublished")
                .to_string();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                match ctrl_c.selfpub.list_my_books(&state).await {
                    Ok(books) => {
                        ctrl_c
                            .host
                            .emit_event(UserEvent::SelfPubBooksLoaded { state, books });
                    }
                    Err(e) => ctrl_c.toast("error", &e),
                }
            });
        }
        "selfpub_book_status" => {
            let book_id = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_u64())
                .or_else(|| {
                    msg.payload
                        .get("editor_url")
                        .and_then(|v| v.as_str())
                        .and_then(|u| crate::selfpub::parse_editor_url(u).ok().map(|t| t.book_id))
                })
                .unwrap_or(0);
            if book_id > 0 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    match ctrl_c.selfpub.get_book_edit_status(book_id).await {
                        Ok(st) => {
                            let val = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
                            ctrl_c.call_ui("__stormSelfPubBookStatus", vec![json!(true), val]);
                        }
                        Err(_) => {
                            ctrl_c.call_ui("__stormSelfPubBookStatus", vec![json!(false), json!(book_id)]);
                        }
                    }
                });
            }
        }
        "selfpub_create_book" => {
            let Some(guard) = SelfPubCreateFlightGuard::try_acquire() else {
                ctrl.toast("info", "Создание книги в SelfPub уже выполняется...");
                return;
            };
            let title = msg
                .payload
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let is_draft = msg
                .payload
                .get("is_draft")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _guard = guard;
                match ctrl_c.selfpub.create_book(&title, is_draft).await {
                    Ok(target) => {
                        let tj = json!({
                            "book_id": target.book_id,
                            "editor_url": target.editor_url,
                            "master_url": target.master_url
                        });
                        ctrl_c.call_ui("__stormSelfPubCreated", vec![json!(true), tj]);
                    }
                    Err(e) => {
                        ctrl_c.call_ui("__stormSelfPubCreated", vec![json!(false), json!(e)]);
                    }
                }
            });
        }
        "selfpub_preview" => {
            let bid = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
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
                    let preview = crate::selfpub::build_preview(&content, &opts);
                    let book_path = Path::new(&book.file_path);
                    let has_cov =
                        formats::extract_original_cover(book_path, &book.format)
                            .is_some()
                            || storage::cover_path_for(&book.id).exists()
                            || crate::selfpub::has_cover_in_chapters(&content);
                    let mut preview_genres: Vec<String> = book.genres.clone();
                    let fmt_low = book.format.trim().to_ascii_lowercase();
                    let file_age = if fmt_low == "epub" {
                        formats::epub::extract_opf_age_rating(book_path)
                    } else if fmt_low == "fb2" || fmt_low == "fb2.zip" || fmt_low == "fbz" {
                        formats::fb2::extract_fb2_age_rating(book_path)
                    } else {
                        None
                    };
                    if let Some(age) = file_age {
                        let marker = format!("{age}+");
                        if !preview_genres.contains(&marker) {
                            preview_genres.push(marker);
                        }
                    }
                    let auto_meta = selfpub_meta::analyze_book(
                        &book.title,
                        book.description.as_deref(),
                        &preview_genres,
                        &content,
                        selfpub_meta::bundled_genres(),
                        has_cov,
                    );
                    Ok::<_, String>((preview, auto_meta))
                })
                .await;
                if let Ok(Ok((preview, auto_meta))) = res {
                    let pv_v = serde_json::to_value(&preview).unwrap_or_else(|_| json!({}));
                    let mv_v = serde_json::to_value(&auto_meta).unwrap_or_else(|_| json!({}));
                    ctrl_c.call_ui("__stormSelfPubPreview", vec![pv_v]);
                    ctrl_c.call_ui("__stormSelfPubAutoMeta", vec![mv_v]);
                } else if let Ok(Err(e)) = res {
                    ctrl_c.toast("error", &e);
                }
            });
        }
        "selfpub_sync_meta" => {
            let Some(guard) = SelfPubPushFlightGuard::try_acquire() else {
                ctrl.host.emit_event(UserEvent::SelfPubMetaSyncDone(Err(
                    "Передача книги в SelfPub уже выполняется".to_string(),
                )));
                return;
            };
            let bid = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let url = msg
                .payload
                .get("editor_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let opts: SelfPubPushOptions = msg
                .payload
                .get("options")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _guard = guard;
                let Some(book) = ctrl_c.library.get_book(&bid) else {
                    ctrl_c
                        .host
                        .emit_event(UserEvent::SelfPubMetaSyncDone(Err("ERR:err_book_not_found".to_string())));
                    return;
                };
                let target = match crate::selfpub::parse_editor_url(&url) {
                    Ok(t) => t,
                    Err(e) => {
                        ctrl_c.host.emit_event(UserEvent::SelfPubMetaSyncDone(Err(e)));
                        return;
                    }
                };
                let lib = ctrl_c.library.clone();
                let bid_c = bid.clone();
                let content = match tokio::task::spawn_blocking(move || lib.load_content_cached(&bid_c)).await {
                    Ok(Ok(c)) => c,
                    Ok(Err(e)) => {
                        ctrl_c.host.emit_event(UserEvent::SelfPubMetaSyncDone(Err(e)));
                        return;
                    }
                    Err(e) => {
                        ctrl_c
                            .host
                            .emit_event(UserEvent::SelfPubMetaSyncDone(Err(e.to_string())));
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
                ctrl_c.host.emit_event(UserEvent::SelfPubMetaSyncDone(res));
            });
        }
        "selfpub_push" => {
            let Some(guard) = SelfPubPushFlightGuard::try_acquire() else {
                ctrl.toast("info", "Передача книги в SelfPub уже выполняется...");
                return;
            };
            let bid = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let url = msg
                .payload
                .get("editor_url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let opts: SelfPubPushOptions = msg
                .payload
                .get("options")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ctrl_c = ctrl.clone();
            ctrl.rt.spawn(async move {
                let _guard = guard;
                let Some(book) = ctrl_c.library.get_book(&bid) else {
                    ctrl_c
                        .host
                        .emit_event(UserEvent::SelfPubPushDone(Err("ERR:err_book_not_found".to_string())));
                    return;
                };
                let lib = ctrl_c.library.clone();
                let bid_c = bid.clone();
                let content = match tokio::task::spawn_blocking(move || lib.load_content_cached(&bid_c)).await {
                    Ok(Ok(c)) => c,
                    Ok(Err(e)) => {
                        ctrl_c.host.emit_event(UserEvent::SelfPubPushDone(Err(e)));
                        return;
                    }
                    Err(e) => {
                        ctrl_c
                            .host
                            .emit_event(UserEvent::SelfPubPushDone(Err(e.to_string())));
                        return;
                    }
                };
                let host = Arc::clone(&ctrl_c.host);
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
                            host.emit_event(UserEvent::SelfPubProgress {
                                stage,
                                done,
                                total,
                                message,
                            });
                        },
                    )
                    .await;
                ctrl_c.host.emit_event(UserEvent::SelfPubPushDone(res));
            });
        }
        "selfpub_publish" => {
            let book_id = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            if book_id > 0 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    match ctrl_c.selfpub.publish_book(book_id).await {
                        Ok(_) => {
                            ctrl_c.call_ui("__stormSelfPubPublished", vec![json!(true), json!(book_id)]);
                        }
                        Err(e) => {
                            ctrl_c.call_ui("__stormSelfPubPublished", vec![json!(false), json!(e)]);
                        }
                    }
                });
            }
        }
        "selfpub_update_meta" => {
            let book_id = msg
                .payload
                .get("book_id")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let title = msg
                .payload
                .get("title")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let ann = msg
                .payload
                .get("annotation")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            if book_id > 0 {
                let ctrl_c = ctrl.clone();
                ctrl.rt.spawn(async move {
                    match ctrl_c
                        .selfpub
                        .update_book_meta(book_id, title.as_deref(), ann.as_deref())
                        .await
                    {
                        Ok(_) => ctrl_c.toast_key("success", "toast_meta_synced", ""),
                        Err(e) => ctrl_c.toast("error", &e),
                    }
                });
            }
        }
        // ==================== NEURAL TTS & CUSTOM FONTS ====================
        "tts_get_status" => {
            let st = crate::tts::status_payload();
            let v = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
            ctrl.call_ui("__stormTtsStatus", vec![v]);
        }
        "tts_download_voice" => {
            let voice_id = msg
                .payload
                .get("voice_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if !voice_id.is_empty() {
                let ctrl_c = ctrl.clone();
                let rt = Arc::clone(&ctrl.rt);
                rt.spawn(async move {
                    let host = Arc::clone(&ctrl_c.host);
                    let vid_cb = voice_id.clone();
                    let res = crate::tts::download_voice_and_runtime(
                        &ctrl_c.http,
                        &voice_id,
                        move |stage, pct| {
                            host.emit_event(UserEvent::TtsProgress {
                                stage: stage.to_string(),
                                voice_id: vid_cb.clone(),
                                percent: pct,
                                error: None,
                            });
                        },
                    )
                    .await;
                    match res {
                        Ok(()) => {
                            let st = crate::tts::status_payload();
                            let v = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
                            ctrl_c.call_ui("__stormTtsStatus", vec![v]);
                            ctrl_c.toast_key("success", "tts_voice_ready", &voice_id);
                        }
                        Err(err) => {
                            ctrl_c.host.emit_event(UserEvent::TtsProgress {
                                stage: "error".to_string(),
                                voice_id: voice_id.clone(),
                                percent: 0,
                                error: Some(err.clone()),
                            });
                            ctrl_c.toast("error", &err);
                        }
                    }
                });
            }
        }
        "tts_delete_voice" => {
            let voice_id = msg
                .payload
                .get("voice_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if !voice_id.is_empty() {
                match crate::tts::delete_voice(&voice_id) {
                    Ok(()) => {
                        let st = crate::tts::status_payload();
                        let v = serde_json::to_value(&st).unwrap_or_else(|_| json!({}));
                        ctrl.call_ui("__stormTtsStatus", vec![v]);
                        ctrl.toast_key("info", "tts_voice_deleted", &voice_id);
                    }
                    Err(e) => ctrl.toast("error", &e),
                }
            }
        }
        "pick_custom_font" => {
            ctrl.host.pick_custom_font(ctrl.clone());
        }
        "sync_ecosystem_profile_now" => {
            let s_snap = ctrl.library.write(|st| {
                if st.settings.sync_ecosystem_profile {
                    storage::apply_ecosystem_profile_to_settings(&mut st.settings);
                }
                st.settings.clone()
            });
            ctrl.save_settings_async(s_snap);
            ctrl.push_state();
        }
        _ => {}
    }
}

pub fn default_http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .http1_only()
        .connect_timeout(Duration::from_secs(20))
        .pool_max_idle_per_host(2)
        .pool_idle_timeout(Duration::from_secs(15))
        .tcp_keepalive(Duration::from_secs(30))
        .timeout(Duration::from_secs(120))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mic_permission_arm_ttl_works() {
        disarm_mic_permission();
        assert!(!is_mic_permission_armed());
        arm_mic_permission();
        assert!(is_mic_permission_armed());
        disarm_mic_permission();
        assert!(!is_mic_permission_armed());
        arm_mic_permission();
        assert!(is_mic_permission_armed());
        // Simulate expired timestamp
        MIC_PERM_ARMED_UNTIL_MS.store(now_epoch_ms().saturating_sub(1), Ordering::SeqCst);
        assert!(!is_mic_permission_armed());
        disarm_mic_permission();
    }

    #[test]
    fn selfpub_flight_guard_prevents_concurrent_push() {
        let g1 = SelfPubPushFlightGuard::try_acquire();
        assert!(g1.is_some(), "first push guard acquisition must succeed");
        assert!(
            SelfPubPushFlightGuard::try_acquire().is_none(),
            "second concurrent push acquisition must be blocked"
        );
        drop(g1);
        let g2 = SelfPubPushFlightGuard::try_acquire();
        assert!(g2.is_some(), "push guard must release cleanly on drop");
        drop(g2);

        let c1 = SelfPubCreateFlightGuard::try_acquire();
        assert!(c1.is_some(), "first create guard acquisition must succeed");
        assert!(
            SelfPubCreateFlightGuard::try_acquire().is_none(),
            "second concurrent create acquisition must be blocked"
        );
        drop(c1);
        let c2 = SelfPubCreateFlightGuard::try_acquire();
        assert!(c2.is_some(), "create guard must release cleanly on drop");
        drop(c2);
    }
}
