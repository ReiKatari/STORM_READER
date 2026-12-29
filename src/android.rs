use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use jni::objects::{JClass, JString};
use jni::sys::{jboolean, jstring, JNI_TRUE};
use jni::JNIEnv;
use serde_json::{json, Value};
use tokio::sync::broadcast;

use crate::ipc::{AppController, HostBridge};
use crate::library::LibraryEngine;
use crate::models::UserEvent;
use crate::selfpub::SelfPubClient;
use crate::storage;
use crate::web;

struct AndroidServerHandle {
    endpoint: String,
    ctrl: AppController,
}

static SERVER: OnceLock<AndroidServerHandle> = OnceLock::new();

struct AndroidHostBridge {
    events_tx: broadcast::Sender<String>,
    fullscreen: AtomicBool,
}

impl AndroidHostBridge {
    fn send_call(&self, fn_name: &str, args: Vec<Value>) {
        let msg = json!({ "fn": fn_name, "args": args }).to_string();
        let _ = self.events_tx.send(msg);
    }

    fn send_action(&self, action: &str, args: Vec<Value>) {
        let mut payload = vec![json!(action)];
        payload.extend(args);
        self.send_call("__stormAndroidAction", payload);
    }

    fn emit_file_ready(&self, path: &PathBuf, mime: &str) {
        self.send_call(
            "__stormAndroidFileReady",
            vec![json!(path.to_string_lossy().to_string()), json!(mime)],
        );
    }
}

impl HostBridge for AndroidHostBridge {
    fn platform(&self) -> &'static str {
        "android"
    }

    fn call_ui(&self, fn_name: &str, args: Vec<Value>) {
        self.send_call(fn_name, args);
    }

    fn emit_event(&self, event: UserEvent) {
        match event {
            UserEvent::PushState(payload) => {
                if let Ok(v) = serde_json::to_value(&*payload) {
                    self.send_call("__stormOnState", vec![v]);
                }
            }
            UserEvent::ToastMessage { kind, text } => {
                self.send_call("__stormToast", vec![json!(kind), json!(text)]);
            }
            UserEvent::ToastKey { kind, key, arg } => {
                self.send_call("__stormToastKey", vec![json!(kind), json!(key), json!(arg)]);
            }
            UserEvent::ImportProgress { done, total, label } => {
                self.send_call("__stormImportProgress", vec![json!(done), json!(total), json!(label)]);
            }
            UserEvent::UpdateCheckDone { info, manual } => {
                if let Ok(v) = serde_json::to_value(&info) {
                    self.send_call("__stormOnUpdateChecked", vec![v, json!(manual)]);
                }
            }
            UserEvent::UpdateDownloadError(msg) => {
                self.send_call("__stormUpdateDownloadError", vec![json!(msg)]);
            }
            UserEvent::UpdateDownloadProgress {
                downloaded,
                total,
                percent,
                status,
            } => {
                self.send_call(
                    "__stormUpdateDownload",
                    vec![json!(downloaded), json!(total), json!(percent), json!(status)],
                );
            }
            UserEvent::SelfPubProgress {
                stage,
                done,
                total,
                message,
            } => {
                self.send_call(
                    "__stormSelfPubProgress",
                    vec![json!(stage), json!(done), json!(total), json!(message)],
                );
            }
            UserEvent::SelfPubPushDone(res) => match res {
                Ok(r) => {
                    let v = serde_json::to_value(&r).unwrap_or_else(|_| json!({}));
                    self.send_call("__stormSelfPubDone", vec![json!(true), v]);
                }
                Err(e) => {
                    self.send_call("__stormSelfPubDone", vec![json!(false), json!(e)]);
                }
            },
            UserEvent::SelfPubMetaSyncDone(res) => match res {
                Ok((meta, verify)) => {
                    let mv = serde_json::to_value(&meta).unwrap_or_else(|_| json!({}));
                    let vv = serde_json::to_value(&verify).unwrap_or_else(|_| json!({}));
                    self.send_call("__stormSelfPubMetaSyncDone", vec![json!(true), mv, vv]);
                }
                Err(e) => {
                    self.send_call("__stormSelfPubMetaSyncDone", vec![json!(false), json!(e)]);
                }
            },
            UserEvent::SelfPubBooksLoaded { state, books } => {
                let bv = serde_json::to_value(&books).unwrap_or_else(|_| json!([]));
                self.send_call("__stormSelfPubBooks", vec![json!(state), bv]);
            }
            UserEvent::TtsProgress {
                stage,
                voice_id,
                percent,
                error,
            } => {
                self.send_call(
                    "__stormTtsProgress",
                    vec![json!(stage), json!(voice_id), json!(percent), json!(error)],
                );
            }
            UserEvent::ToggleFullscreen => {
                let next = !self.fullscreen.load(Ordering::SeqCst);
                self.fullscreen.store(next, Ordering::SeqCst);
                self.send_action("setImmersive", vec![json!(next)]);
            }
            UserEvent::SetFullscreen(on) => {
                self.fullscreen.store(on, Ordering::SeqCst);
                self.send_action("setImmersive", vec![json!(on)]);
            }
            UserEvent::EvalJs(script) => {
                if script.contains("__stormOnFullscreenState(true)") {
                    self.fullscreen.store(true, Ordering::SeqCst);
                    self.send_action("setImmersive", vec![json!(true)]);
                } else if script.contains("__stormOnFullscreenState(false)") {
                    self.fullscreen.store(false, Ordering::SeqCst);
                    self.send_action("setImmersive", vec![json!(false)]);
                }
            }
            _ => {}
        }
    }

    fn pick_books(&self, _ctrl: AppController) {
        self.send_action("pickBooks", vec![]);
    }

    fn pick_folder(&self, _ctrl: AppController, add_watch: bool, recursive: bool) {
        self.send_action("pickFolder", vec![json!(add_watch), json!(recursive)]);
    }

    fn pick_book_cover(&self, _ctrl: AppController, book_id: String) {
        self.send_action("pickCover", vec![json!(book_id)]);
    }

    fn export_catalog(&self, ctrl: AppController, fmt: String) {
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            let books = ctrl.library.read(|s| s.books.clone());
            let (ext, mime, data) = if fmt == "json" {
                ("json", "application/json", storage::export_catalog_json(&books).unwrap_or_default())
            } else {
                ("csv", "text/csv", storage::export_catalog_csv(&books))
            };
            let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
            let dest = storage::exports_dir().join(format!("STORM_READER_Catalog_{ts}.{ext}"));
            if storage::write_atomic_bytes(&dest, data.as_bytes()).is_ok() {
                ctrl.toast_key("success", "toast_exported", &dest.display().to_string());
                ctrl.call_ui(
                    "__stormAndroidFileReady",
                    vec![json!(dest.to_string_lossy().to_string()), json!(mime)],
                );
            }
        });
    }

    fn save_quote_card(&self, ctrl: AppController, bytes: Vec<u8>) {
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
            let dest = storage::exports_dir().join(format!("STORM_READER_Quote_{ts}.png"));
            if storage::write_atomic_bytes(&dest, &bytes).is_ok() {
                ctrl.toast_key("success", "toast_quote_card_saved", &dest.display().to_string());
                ctrl.call_ui(
                    "__stormAndroidFileReady",
                    vec![json!(dest.to_string_lossy().to_string()), json!("image/png")],
                );
            }
        });
    }

    fn export_annotations(&self, ctrl: AppController, book_id: Option<String>) {
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            let md = ctrl.library.export_annotations_markdown(book_id.as_deref());
            let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
            let dest = storage::exports_dir().join(format!("STORM_READER_Notes_{ts}.md"));
            if storage::write_atomic_bytes(&dest, md.as_bytes()).is_ok() {
                ctrl.toast_key("success", "toast_exported", &dest.display().to_string());
                ctrl.call_ui(
                    "__stormAndroidFileReady",
                    vec![json!(dest.to_string_lossy().to_string()), json!("text/markdown")],
                );
            }
        });
    }

    fn export_backup(&self, ctrl: AppController) {
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
            let dest = storage::backups_dir().join(format!("STORM_READER_Backup_{ts}.zip"));
            if storage::export_backup_zip(&dest, &storage::data_dir()).is_ok() {
                ctrl.toast_key("success", "toast_backup_saved", &dest.display().to_string());
                ctrl.call_ui(
                    "__stormAndroidFileReady",
                    vec![json!(dest.to_string_lossy().to_string()), json!("application/zip")],
                );
            }
        });
    }

    fn import_backup(&self, _ctrl: AppController) {
        self.send_action("pickBackup", vec![]);
    }

    fn show_in_explorer(&self, path: String) {
        self.emit_file_ready(&PathBuf::from(path), "*/*");
    }

    fn copy_text(&self, text: String) {
        self.send_action("copyText", vec![json!(text)]);
    }

    fn open_url(&self, url: String) {
        self.send_action("openUrl", vec![json!(url)]);
    }

    fn associate_book_formats(&self, _ctrl: AppController) {}

    fn launch_update(&self, _ctrl: AppController, path: PathBuf) {
        self.send_call(
            "__stormAndroidUpdateReady",
            vec![json!(path.to_string_lossy().to_string())],
        );
    }

    fn pick_custom_font(&self, _ctrl: AppController) {
        self.send_action("pickFont", vec![]);
    }
}

fn jstr(env: &mut JNIEnv, s: JString) -> String {
    env.get_string(&s)
        .map(|js| js.into())
        .unwrap_or_default()
}

fn ensure_storm_subdirs(root: &PathBuf) {
    for sub in ["settings", "books", "covers", "backups", "updates", "exports", "logs"] {
        let _ = std::fs::create_dir_all(root.join(sub));
    }
}

fn migrate_if_empty(old_dir: &PathBuf, new_dir: &PathBuf) {
    if old_dir == new_dir || !old_dir.is_dir() {
        return;
    }
    let old_lib = old_dir.join("library.json");
    let new_lib = new_dir.join("library.json");
    if old_lib.exists() && !new_lib.exists() {
        for f in [
            "settings.json",
            "library.json",
            "collections.json",
            "annotations.json",
            "stats.json",
        ] {
            let src = old_dir.join(f);
            let dst = new_dir.join(f);
            if src.exists() && !dst.exists() {
                let _ = std::fs::copy(&src, &dst);
            }
        }
        for sub in ["covers", "sketches", "fonts"] {
            let old_sub = old_dir.join(sub);
            let new_sub = new_dir.join(sub);
            if old_sub.is_dir() {
                let _ = std::fs::create_dir_all(&new_sub);
                if let Ok(rd) = std::fs::read_dir(&old_sub) {
                    for ent in rd.flatten() {
                        let src = ent.path();
                        if src.is_file() {
                            if let Some(name) = src.file_name() {
                                let dst = new_sub.join(name);
                                if !dst.exists() {
                                    let _ = std::fs::copy(&src, &dst);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_startServer(
    mut env: JNIEnv,
    _cls: JClass,
    data_dir: JString,
    private_dir: JString,
    os_lang: JString,
) -> jstring {
    let data_s = jstr(&mut env, data_dir);
    let priv_s = jstr(&mut env, private_dir);
    let lang_s = jstr(&mut env, os_lang);

    let handle = SERVER.get_or_init(|| {
        if !priv_s.is_empty() {
            storage::set_private_dir_override(PathBuf::from(&priv_s));
        }
        if !data_s.is_empty() {
            let dp = PathBuf::from(&data_s);
            let _ = std::fs::create_dir_all(&dp);
            ensure_storm_subdirs(&dp);
            storage::set_data_dir_override(dp);
        }
        if !lang_s.is_empty() {
            storage::set_os_language_override(lang_s);
        }

        let workers = if cfg!(target_pointer_width = "32") { 2 } else { 3 };
        let rt = Arc::new(
            tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .worker_threads(workers)
                .build()
                .expect("Failed to start Tokio runtime"),
        );
        let http = reqwest::Client::builder()
            .http1_only()
            .connect_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(30))
            .pool_max_idle_per_host(2)
            .pool_idle_timeout(Duration::from_secs(15))
            .tcp_keepalive(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let library = LibraryEngine::load();
        let selfpub = SelfPubClient::new(http.clone());

        let srv = rt
            .block_on(web::start_local_server(library.clone(), None))
            .expect("Failed to start local server");
        let host: Arc<dyn HostBridge> = Arc::new(AndroidHostBridge {
            events_tx: srv.events_tx.clone(),
            fullscreen: AtomicBool::new(true),
        });
        let ctrl = AppController {
            library,
            selfpub,
            http,
            rt: Arc::clone(&rt),
            host,
            update_info: Arc::new(Mutex::new(None)),
            server_port: srv.port,
        };
        if let Ok(mut slot) = srv.ctrl_slot.lock() {
            *slot = Some(ctrl.clone());
        }
        let endpoint = format!("{}:{}", srv.port, srv.token);

        let init_ctrl = ctrl.clone();
        let auto_upd = ctrl.library.read(|s| s.settings.auto_check_updates);
        rt.spawn(async move {
            if auto_upd {
                tokio::time::sleep(Duration::from_secs(3)).await;
                init_ctrl.spawn_check_updates(false);
            }
        });

        AndroidServerHandle { endpoint, ctrl }
    });

    env.new_string(&handle.endpoint)
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_onStorageReady(
    mut env: JNIEnv,
    _cls: JClass,
    new_data_dir: JString,
) {
    let dir_s = jstr(&mut env, new_data_dir);
    if dir_s.is_empty() {
        return;
    }
    let Some(handle) = SERVER.get() else {
        return;
    };
    let old_dir = storage::data_dir();
    let new_dir = PathBuf::from(&dir_s);
    let _ = std::fs::create_dir_all(&new_dir);
    ensure_storm_subdirs(&new_dir);
    migrate_if_empty(&old_dir, &new_dir);
    storage::set_data_dir_override(new_dir);
    handle.ctrl.library.reload_from_disk();
    handle.ctrl.push_state();
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_importFile(
    mut env: JNIEnv,
    _cls: JClass,
    file_path: JString,
    open_first: jboolean,
) {
    let path_s = jstr(&mut env, file_path);
    if path_s.is_empty() {
        return;
    }
    if let Some(handle) = SERVER.get() {
        handle
            .ctrl
            .spawn_import_paths(vec![PathBuf::from(path_s)], open_first == JNI_TRUE);
    }
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_importFolder(
    mut env: JNIEnv,
    _cls: JClass,
    folder_path: JString,
    recursive: jboolean,
    add_watch: jboolean,
) {
    let path_s = jstr(&mut env, folder_path);
    if path_s.is_empty() {
        return;
    }
    if let Some(handle) = SERVER.get() {
        let rec = recursive == JNI_TRUE;
        if add_watch == JNI_TRUE {
            let s_snap = handle.ctrl.library.write(|s| {
                if let Some(existing) = s.settings.watch_folders.iter_mut().find(|w| w.path == path_s) {
                    existing.recursive = rec;
                } else {
                    s.settings.watch_folders.push(crate::models::WatchFolder {
                        path: path_s.clone(),
                        recursive: rec,
                    });
                }
                s.settings.scan_recursive_default = rec;
                s.settings.clone()
            });
            handle.ctrl.save_settings_async(s_snap);
        }
        handle
            .ctrl
            .spawn_import_specs(vec![(PathBuf::from(path_s), rec)], false);
    }
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_setBookCover(
    mut env: JNIEnv,
    _cls: JClass,
    book_id: JString,
    image_path: JString,
) {
    let bid = jstr(&mut env, book_id);
    let ipath = jstr(&mut env, image_path);
    if bid.is_empty() || ipath.is_empty() {
        return;
    }
    if let Some(handle) = SERVER.get() {
        let ctrl = handle.ctrl.clone();
        let rt = Arc::clone(&ctrl.rt);
        rt.spawn_blocking(move || {
            if let Ok(bytes) = std::fs::read(&ipath) {
                if storage::save_cover_thumbnail(&bid, &bytes).is_ok() {
                    ctrl.library.set_book_has_cover(&bid, true);
                    ctrl.push_state();
                }
            }
        });
    }
}

#[no_mangle]
pub extern "system" fn Java_com_storm_reader_RustCore_pushStateNow(
    _env: JNIEnv,
    _cls: JClass,
) {
    if let Some(handle) = SERVER.get() {
        handle.ctrl.push_state();
    }
}
