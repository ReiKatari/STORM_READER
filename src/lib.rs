pub mod embedded_fonts;
pub mod fonts;
pub mod formats;
pub mod ipc;
pub mod library;
pub mod models;
pub mod selfpub;
pub mod selfpub_meta;
pub mod storage;
pub mod tts;
pub mod updater;
pub mod web;

#[cfg(target_os = "windows")]
pub mod taskbar;
#[cfg(target_os = "windows")]
pub mod tray;

#[cfg(target_os = "android")]
pub mod android;
