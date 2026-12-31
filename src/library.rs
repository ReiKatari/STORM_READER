use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use bytes::Bytes;
use chrono::{Duration, Local, NaiveDate, Utc};
use rand::Rng;
use walkdir::WalkDir;

use crate::formats;
use crate::models::{
    pick_cover_color, AnnotationRecord, AppSettings, BookContent, BookRecord, CollectionRecord,
    ImportSummary, ReadingStats,
};
use crate::storage;

const MAX_CONTENT_CACHE: usize = 8;
const MAX_COVER_CACHE: usize = 160;

pub struct LibraryState {
    pub settings: AppSettings,
    pub books: Vec<BookRecord>,
    pub collections: Vec<CollectionRecord>,
    pub annotations: Vec<AnnotationRecord>,
    pub stats: ReadingStats,
    content_cache: HashMap<String, Arc<BookContent>>,
    content_json_cache: HashMap<String, Bytes>,
    cache_order: VecDeque<String>,
    cover_cache: HashMap<String, (Bytes, &'static str, String)>,
    cover_order: VecDeque<String>,
}

#[derive(Clone)]
pub struct LibraryEngine {
    inner: Arc<RwLock<LibraryState>>,
    last_progress_save: Arc<Mutex<Option<Instant>>>,
    dirty_progress: Arc<AtomicBool>,
    pub scan_in_flight: Arc<AtomicBool>,
    persist_enabled: bool,
}

pub fn make_id(prefix: &str) -> String {
    let mut rng = rand::rng();
    let r: u64 = rng.random();
    let ts = Utc::now().timestamp_millis();
    format!("{prefix}_{ts:x}_{r:08x}")
}

fn sniff_image_mime(bytes: &[u8]) -> &'static str {
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        "image/jpeg"
    } else if bytes.len() >= 4 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 {
        "image/png"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        "image/png"
    }
}

fn fast_etag(bytes: &[u8]) -> String {
    let mut h: u64 = 14695981039346656037;
    let step = (bytes.len() / 256).max(1);
    for b in bytes.iter().step_by(step) {
        h ^= *b as u64;
        h = h.wrapping_mul(1099511628211);
    }
    format!("\"{:x}-{:x}\"", bytes.len(), h)
}

fn touch_lru(order: &mut VecDeque<String>, key: &str) {
    if let Some(pos) = order.iter().position(|x| x == key) {
        order.remove(pos);
    }
    order.push_back(key.to_string());
}

impl LibraryEngine {
    pub fn load() -> Self {
        let mut books = storage::load_books();
        // Never drop real user books on load (even when files are offline/moved);
        // prune only ephemeral temp test ghosts and save only when ghosts were removed.
        let before_len = books.len();
        books.retain(|b| {
            if Path::new(&b.file_path).exists() {
                return true;
            }
            let norm = b.file_path.to_ascii_lowercase().replace('/', "\\");
            let is_temp_ghost =
                norm.contains("\\temp\\storm_reader_") || norm.contains("\\tmp\\storm_reader_");
            !is_temp_ghost
        });
        let pruned = books.len() != before_len;
        for b in &mut books {
            b.missing_file = !Path::new(&b.file_path).exists();
            b.has_cover = storage::cover_path_for(&b.id).exists();
        }
        if pruned {
            let _ = storage::save_books(&books);
        }
        let mut settings = storage::load_settings();
        // P0-001: Always launch in normal library mode; never auto-open Sanctuary on startup
        settings.sanctuary.active = false;
        let mut stats = storage::load_stats();
        recompute_streaks(&mut stats);
        Self {
            inner: Arc::new(RwLock::new(LibraryState {
                settings,
                books,
                collections: storage::load_collections(),
                annotations: storage::load_annotations(),
                stats,
                content_cache: HashMap::new(),
                content_json_cache: HashMap::new(),
                cache_order: VecDeque::new(),
                cover_cache: HashMap::new(),
                cover_order: VecDeque::new(),
            })),
            last_progress_save: Arc::new(Mutex::new(None)),
            dirty_progress: Arc::new(AtomicBool::new(false)),
            scan_in_flight: Arc::new(AtomicBool::new(false)),
            persist_enabled: true,
        }
    }

    #[cfg(test)]
    pub fn empty_for_test() -> Self {
        Self {
            inner: Arc::new(RwLock::new(LibraryState {
                settings: AppSettings::default(),
                books: Vec::new(),
                collections: Vec::new(),
                annotations: Vec::new(),
                stats: ReadingStats::default(),
                content_cache: HashMap::new(),
                content_json_cache: HashMap::new(),
                cache_order: VecDeque::new(),
                cover_cache: HashMap::new(),
                cover_order: VecDeque::new(),
            })),
            last_progress_save: Arc::new(Mutex::new(None)),
            dirty_progress: Arc::new(AtomicBool::new(false)),
            scan_in_flight: Arc::new(AtomicBool::new(false)),
            persist_enabled: false,
        }
    }

    pub fn is_persist_enabled(&self) -> bool {
        self.persist_enabled
    }

    pub fn read<R>(&self, f: impl FnOnce(&LibraryState) -> R) -> R {
        let g = self.inner.read().unwrap_or_else(|e| e.into_inner());
        f(&g)
    }

    pub fn write<R>(&self, f: impl FnOnce(&mut LibraryState) -> R) -> R {
        let mut g = self.inner.write().unwrap_or_else(|e| e.into_inner());
        f(&mut g)
    }

    #[allow(dead_code)]
    pub fn persist_books_now(&self) {
        self.dirty_progress.store(false, Ordering::Release);
        if !self.persist_enabled {
            return;
        }
        let books = self.read(|s| s.books.clone());
        let _ = storage::save_books(&books);
    }

    pub fn persist_all(&self) {
        self.dirty_progress.store(false, Ordering::Release);
        if !self.persist_enabled {
            return;
        }
        let (settings, books, collections, annotations, stats) = self.read(|s| {
            (
                s.settings.clone(),
                s.books.clone(),
                s.collections.clone(),
                s.annotations.clone(),
                s.stats.clone(),
            )
        });
        let _ = storage::save_settings(&settings);
        let _ = storage::save_books(&books);
        let _ = storage::save_collections(&collections);
        let _ = storage::save_annotations(&annotations);
        let _ = storage::save_stats(&stats);
        if let Ok(mut guard) = self.last_progress_save.lock() {
            *guard = Some(Instant::now());
        }
    }

    pub fn reload_from_disk(&self) {
        let mut books = storage::load_books();
        for b in &mut books {
            b.missing_file = !Path::new(&b.file_path).exists();
            b.has_cover = storage::cover_path_for(&b.id).exists();
        }
        let mut stats = storage::load_stats();
        recompute_streaks(&mut stats);
        self.write(|s| {
            s.settings = storage::load_settings();
            s.books = books;
            s.collections = storage::load_collections();
            s.annotations = storage::load_annotations();
            s.stats = stats;
            s.content_cache.clear();
            s.content_json_cache.clear();
            s.cache_order.clear();
            s.cover_cache.clear();
            s.cover_order.clear();
        });
    }

    #[allow(dead_code)]
    pub fn import_paths(&self, paths: &[PathBuf], persist: bool) -> ImportSummary {
        let specs: Vec<(PathBuf, bool)> = paths.iter().map(|p| (p.clone(), true)).collect();
        self.import_paths_with_options(&specs, persist, None)
    }

    pub fn import_paths_with_options(
        &self,
        specs: &[(PathBuf, bool)],
        persist: bool,
        progress_cb: Option<&(dyn Fn(usize, usize, &str) + Sync)>,
    ) -> ImportSummary {
        let do_persist = persist && self.persist_enabled;
        let mut expanded = Vec::new();
        let mut seen_discovered = HashSet::new();
        for (p, recursive) in specs {
            if p.is_dir() {
                let walker = if *recursive {
                    WalkDir::new(p).follow_links(false)
                } else {
                    WalkDir::new(p).max_depth(1).follow_links(false)
                };
                for entry in walker.into_iter().flatten() {
                    if entry.file_type().is_file() && formats::detect_format(entry.path()).is_some() {
                        let key = entry.path().to_string_lossy().to_ascii_lowercase();
                        if seen_discovered.insert(key) {
                            expanded.push(entry.into_path());
                        }
                    }
                }
            } else if p.is_file() && formats::detect_format(p).is_some() {
                let key = p.to_string_lossy().to_ascii_lowercase();
                if seen_discovered.insert(key) {
                    expanded.push(p.clone());
                }
            }
        }

        #[derive(Clone)]
        struct ExistingInfo {
            id: String,
            file_size: u64,
            file_mtime: Option<i64>,
            file_hash: String,
            missing_file: bool,
        }

        let (skip_dups, existing_hashes, existing_by_path) = self.read(|s| {
            let h: HashSet<String> = s.books.iter().map(|b| b.file_hash.clone()).collect();
            let mut by_path: HashMap<String, ExistingInfo> = HashMap::with_capacity(s.books.len());
            for b in &s.books {
                by_path.insert(
                    b.file_path.to_ascii_lowercase(),
                    ExistingInfo {
                        id: b.id.clone(),
                        file_size: b.file_size,
                        file_mtime: b.file_mtime,
                        file_hash: b.file_hash.clone(),
                        missing_file: b.missing_file,
                    },
                );
            }
            (s.settings.skip_duplicates, h, by_path)
        });

        let mut summary = ImportSummary {
            added: 0,
            updated: 0,
            skipped_duplicates: 0,
            failed: 0,
            added_ids: Vec::new(),
            errors: Vec::new(),
        };

        enum Candidate {
            New(PathBuf),
            Recheck {
                path: PathBuf,
                existing_id: String,
                existing_hash: String,
                existing_size: u64,
            },
        }

        let mut candidates = Vec::new();
        let mut cleared_missing_ids = Vec::new();
        for path in expanded {
            let path_key = path.to_string_lossy().to_ascii_lowercase();
            if let Some(ex) = existing_by_path.get(&path_key) {
                let disk_meta = std::fs::metadata(&path).ok();
                let disk_size = disk_meta.as_ref().map(|m| m.len()).unwrap_or(0);
                let disk_mtime = storage::file_mtime_millis(&path);
                let unchanged = ex.file_mtime.is_some()
                    && ex.file_mtime == disk_mtime
                    && ex.file_size == disk_size;
                if unchanged {
                    summary.skipped_duplicates += 1;
                    if ex.missing_file {
                        cleared_missing_ids.push(ex.id.clone());
                    }
                } else {
                    candidates.push(Candidate::Recheck {
                        path,
                        existing_id: ex.id.clone(),
                        existing_hash: ex.file_hash.clone(),
                        existing_size: ex.file_size,
                    });
                }
            } else {
                candidates.push(Candidate::New(path));
            }
        }
        let total = candidates.len();
        if total == 0 {
            if !cleared_missing_ids.is_empty() {
                let id_set: HashSet<&str> = cleared_missing_ids.iter().map(|s| s.as_str()).collect();
                let snap = self.write(|s| {
                    for b in &mut s.books {
                        if id_set.contains(b.id.as_str()) {
                            b.missing_file = false;
                        }
                    }
                    s.books.clone()
                });
                if do_persist {
                    let _ = storage::save_books(&snap);
                }
            }
            return summary;
        }

        enum WorkOut {
            NewOk {
                path: PathBuf,
                path_str: String,
                hash: String,
                size: u64,
                mtime: Option<i64>,
                meta: crate::models::ParsedMeta,
            },
            Updated {
                book_id: String,
                hash: String,
                size: u64,
                mtime: Option<i64>,
                meta: crate::models::ParsedMeta,
            },
            UnchangedBackfill {
                book_id: String,
                mtime: Option<i64>,
            },
            Skip,
            Err(String),
        }

        // Always leave >= 1 CPU core free (Rule 4)
        let workers = std::thread::available_parallelism()
            .map(|n| n.get().saturating_sub(1).clamp(1, 3))
            .unwrap_or(2)
            .min(total);
        let next_idx = AtomicUsize::new(0);
        let done_cnt = AtomicUsize::new(0);
        let results: Mutex<Vec<(usize, WorkOut)>> = Mutex::new(Vec::with_capacity(total));

        std::thread::scope(|scope| {
            for _ in 0..workers {
                let next_idx = &next_idx;
                let done_cnt = &done_cnt;
                let results = &results;
                let candidates = &candidates;
                scope.spawn(move || loop {
                    let i = next_idx.fetch_add(1, Ordering::Relaxed);
                    if i >= total {
                        break;
                    }
                    let (path, recheck_info) = match &candidates[i] {
                        Candidate::New(p) => (p, None),
                        Candidate::Recheck {
                            path,
                            existing_id,
                            existing_hash,
                            existing_size,
                        } => (
                            path,
                            Some((existing_id.as_str(), existing_hash.as_str(), *existing_size)),
                        ),
                    };
                    let path_str = path.to_string_lossy().to_string();
                    let label = path
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("book");
                    let mtime = storage::file_mtime_millis(path);
                    let out = match formats::detect_format(path) {
                        None => WorkOut::Skip,
                        Some(fmt) => match storage::sha256_file_fast(path) {
                            Err(_) => WorkOut::Err(format!("Cannot hash {path_str}")),
                            Ok((hash, size)) => {
                                if let Some((ex_id, ex_hash, ex_size)) = recheck_info {
                                    if hash == ex_hash && size == ex_size {
                                        WorkOut::UnchangedBackfill {
                                            book_id: ex_id.to_string(),
                                            mtime,
                                        }
                                    } else {
                                        match formats::parse_metadata(path, &fmt) {
                                            Ok(meta) => WorkOut::Updated {
                                                book_id: ex_id.to_string(),
                                                hash,
                                                size,
                                                mtime,
                                                meta,
                                            },
                                            Err(e) => WorkOut::Err(format!("{path_str}: {e}")),
                                        }
                                    }
                                } else {
                                    match formats::parse_metadata(path, &fmt) {
                                        Ok(meta) => WorkOut::NewOk {
                                            path: path.clone(),
                                            path_str,
                                            hash,
                                            size,
                                            mtime,
                                            meta,
                                        },
                                        Err(e) => WorkOut::Err(format!("{path_str}: {e}")),
                                    }
                                }
                            }
                        },
                    };
                    results
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .push((i, out));
                    let d = done_cnt.fetch_add(1, Ordering::Relaxed) + 1;
                    if let Some(cb) = progress_cb {
                        if d == total || d == 1 || d % 2 == 0 {
                            cb(d, total, label);
                        }
                    }
                });
            }
        });

        let mut ordered = results.into_inner().unwrap_or_else(|e| e.into_inner());
        ordered.sort_by_key(|(i, _)| *i);

        let mut seen_hashes = existing_hashes;
        let mut seen_paths: HashSet<String> = existing_by_path.into_keys().collect();
        let mut new_books = Vec::new();
        let mut updated_books = Vec::new();
        let mut mtime_backfills = Vec::new();

        for (_, out) in ordered {
            match out {
                WorkOut::Skip => {}
                WorkOut::Err(e) => {
                    summary.failed += 1;
                    summary.errors.push(e);
                }
                WorkOut::UnchangedBackfill { book_id, mtime } => {
                    summary.skipped_duplicates += 1;
                    mtime_backfills.push((book_id, mtime));
                }
                WorkOut::Updated {
                    book_id,
                    hash,
                    size,
                    mtime,
                    meta,
                } => {
                    let mut new_cover_flag = None;
                    if do_persist {
                        if let Some(ref cbytes) = meta.cover_bytes {
                            if storage::save_cover_thumbnail(&book_id, cbytes).is_ok() {
                                new_cover_flag = Some(true);
                            }
                        }
                    }
                    seen_hashes.insert(hash.clone());
                    summary.updated += 1;
                    updated_books.push((book_id, hash, size, mtime, meta, new_cover_flag));
                }
                WorkOut::NewOk {
                    path,
                    path_str,
                    hash,
                    size,
                    mtime,
                    meta,
                } => {
                    let path_key = path_str.to_ascii_lowercase();
                    if seen_paths.contains(&path_key) || (skip_dups && seen_hashes.contains(&hash)) {
                        summary.skipped_duplicates += 1;
                        continue;
                    }
                    let id = make_id("bk");
                    let mut has_cover = false;
                    if do_persist {
                        if let Some(ref cbytes) = meta.cover_bytes {
                            has_cover = storage::save_cover_thumbnail(&id, cbytes).is_ok();
                        }
                    }
                    let file_name = path
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("book")
                        .to_string();
                    let cover_color = pick_cover_color(&meta.title);

                    seen_hashes.insert(hash.clone());
                    seen_paths.insert(path_key);
                    summary.added += 1;
                    summary.added_ids.push(id.clone());

                    new_books.push(BookRecord {
                        id,
                        file_path: path_str,
                        file_name,
                        file_hash: hash,
                        file_size: size,
                        file_mtime: mtime,
                        format: meta.format,
                        title: meta.title,
                        authors: meta.authors,
                        series: meta.series,
                        series_index: meta.series_index,
                        language: meta.language,
                        publisher: meta.publisher,
                        isbn: meta.isbn,
                        description: meta.description,
                        genres: meta.genres,
                        tags: Vec::new(),
                        collection_ids: Vec::new(),
                        status: "unread".to_string(),
                        favorite: false,
                        rating: 0,
                        progress: 0.0,
                        current_chapter: 0,
                        current_page: 1,
                        total_pages: meta.total_pages.max(1),
                        scroll_ratio: 0.0,
                        word_count: meta.word_count,
                        added_at: Utc::now(),
                        last_opened_at: None,
                        finished_at: None,
                        total_read_secs: 0,
                        has_cover,
                        cover_color,
                        missing_file: false,
                    });
                }
            }
        }

        if !new_books.is_empty()
            || !updated_books.is_empty()
            || !mtime_backfills.is_empty()
            || !cleared_missing_ids.is_empty()
        {
            let mut race_dropped_ids = Vec::new();
            let (books_snapshot, mut race_skipped) = self.write(|s| {
                if !cleared_missing_ids.is_empty() {
                    let id_set: HashSet<&str> =
                        cleared_missing_ids.iter().map(|x| x.as_str()).collect();
                    for b in &mut s.books {
                        if id_set.contains(b.id.as_str()) {
                            b.missing_file = false;
                        }
                    }
                }
                for (bid, mt) in mtime_backfills {
                    if let Some(b) = s.books.iter_mut().find(|x| x.id == bid) {
                        b.file_mtime = mt;
                        b.missing_file = false;
                    }
                }
                for (bid, hash, size, mt, meta, new_cov) in updated_books {
                    if let Some(b) = s.books.iter_mut().find(|x| x.id == bid) {
                        b.file_hash = hash;
                        b.file_size = size;
                        b.file_mtime = mt;
                        b.format = meta.format;
                        b.title = meta.title;
                        b.authors = meta.authors;
                        b.series = meta.series;
                        b.series_index = meta.series_index;
                        b.language = meta.language;
                        b.publisher = meta.publisher;
                        b.isbn = meta.isbn;
                        b.description = meta.description;
                        b.genres = meta.genres;
                        b.word_count = meta.word_count;
                        b.total_pages = meta.total_pages.max(1);
                        b.missing_file = false;
                        if let Some(cov) = new_cov {
                            b.has_cover = cov;
                        }
                    }
                    s.content_cache.remove(&bid);
                    s.content_json_cache.remove(&bid);
                    s.cache_order.retain(|x| x != &bid);
                    s.cover_cache.remove(&bid);
                    s.cover_order.retain(|x| x != &bid);
                }
                // Re-check live paths/hashes under write lock to prevent race duplicates
                let mut live_paths: HashSet<String> = s
                    .books
                    .iter()
                    .map(|b| b.file_path.to_ascii_lowercase())
                    .collect();
                let mut live_hashes: HashSet<String> =
                    s.books.iter().map(|b| b.file_hash.clone()).collect();
                let mut skipped_now = 0usize;
                for nb in new_books {
                    let pk = nb.file_path.to_ascii_lowercase();
                    if live_paths.contains(&pk) || (skip_dups && live_hashes.contains(&nb.file_hash))
                    {
                        skipped_now += 1;
                        race_dropped_ids.push(nb.id);
                        continue;
                    }
                    live_paths.insert(pk);
                    live_hashes.insert(nb.file_hash.clone());
                    s.books.push(nb);
                }
                (s.books.clone(), skipped_now)
            });
            if race_skipped > 0 {
                summary.added = summary.added.saturating_sub(race_skipped);
                summary.skipped_duplicates += race_skipped;
                let drop_set: HashSet<&str> =
                    race_dropped_ids.iter().map(|x| x.as_str()).collect();
                summary.added_ids.retain(|id| !drop_set.contains(id.as_str()));
                if do_persist {
                    for did in &race_dropped_ids {
                        storage::delete_cover_thumbnail(did);
                    }
                }
                let _ = &mut race_skipped;
            }
            if do_persist {
                let _ = storage::save_books(&books_snapshot);
            }
        }
        summary
    }

    pub fn get_book(&self, book_id: &str) -> Option<BookRecord> {
        self.read(|s| s.books.iter().find(|b| b.id == book_id).cloned())
    }

    pub fn get_cover_cached(&self, book_id: &str) -> Option<(Bytes, &'static str, String)> {
        if let Some(hit) = self.write(|s| {
            let val = s.cover_cache.get(book_id).cloned();
            if val.is_some() {
                touch_lru(&mut s.cover_order, book_id);
            }
            val
        }) {
            return Some(hit);
        }
        if !self.persist_enabled {
            return None;
        }
        let path = storage::cover_path_for(book_id);
        let raw = std::fs::read(&path).ok()?;
        let mime = sniff_image_mime(&raw);
        let etag = fast_etag(&raw);
        let bytes = Bytes::from(raw);
        self.write(|s| {
            while s.cover_order.len() >= MAX_COVER_CACHE {
                if let Some(oldest) = s.cover_order.pop_front() {
                    s.cover_cache.remove(&oldest);
                }
            }
            touch_lru(&mut s.cover_order, book_id);
            s.cover_cache
                .insert(book_id.to_string(), (bytes.clone(), mime, etag.clone()));
        });
        Some((bytes, mime, etag))
    }

    pub fn load_content_cached(&self, book_id: &str) -> Result<Arc<BookContent>, String> {
        let book = self
            .get_book(book_id)
            .ok_or_else(|| "Book not found".to_string())?;
        if !Path::new(&book.file_path).exists() {
            let mut changed = false;
            let snap = self.write(|s| {
                s.content_cache.remove(book_id);
                s.content_json_cache.remove(book_id);
                s.cache_order.retain(|k| k != book_id);
                if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                    if !b.missing_file {
                        b.missing_file = true;
                        changed = true;
                    }
                }
                s.books.clone()
            });
            if changed && self.persist_enabled {
                let _ = storage::save_books(&snap);
            }
            return Err("ERR:err_book_file_missing".to_string());
        }
        if let Some(hit) = self.write(|s| {
            let val = s.content_cache.get(book_id).cloned();
            if val.is_some() {
                touch_lru(&mut s.cache_order, book_id);
            }
            val
        }) {
            return Ok(hit);
        }
        let content = Arc::new(formats::load_book_content(
            &book.id,
            Path::new(&book.file_path),
            &book.format,
        )?);
        let json_bytes = Bytes::from(
            serde_json::to_vec(&*content).map_err(|e| format!("Serialize content failed: {e}"))?,
        );
        self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                if content.total_pages > 0 {
                    b.total_pages = content.total_pages;
                }
                if content.word_count > 0 {
                    b.word_count = content.word_count;
                }
            }
            while s.cache_order.len() >= MAX_CONTENT_CACHE {
                if let Some(oldest) = s.cache_order.pop_front() {
                    s.content_cache.remove(&oldest);
                    s.content_json_cache.remove(&oldest);
                }
            }
            touch_lru(&mut s.cache_order, book_id);
            s.content_cache
                .insert(book_id.to_string(), Arc::clone(&content));
            s.content_json_cache.insert(book_id.to_string(), json_bytes);
        });
        Ok(content)
    }

    pub fn load_content_json_cached(&self, book_id: &str) -> Result<Bytes, String> {
        if let Some(hit) = self.write(|s| {
            let val = s.content_json_cache.get(book_id).cloned();
            if val.is_some() {
                touch_lru(&mut s.cache_order, book_id);
            }
            val
        }) {
            return Ok(hit);
        }
        let _ = self.load_content_cached(book_id)?;
        self.read(|s| {
            s.content_json_cache
                .get(book_id)
                .cloned()
                .ok_or_else(|| "Content cache miss".to_string())
        })
    }

    pub fn update_progress(
        &self,
        book_id: &str,
        progress: f64,
        chapter: usize,
        page: usize,
        total_pages: usize,
        scroll_ratio: f64,
        session_secs: u64,
        pages_delta: u64,
        persist: bool,
    ) {
        let clamped = progress.clamp(0.0, 1.0);
        let mut important_change = false;
        self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                if b.current_chapter != chapter {
                    important_change = true;
                }
                b.progress = clamped;
                b.current_chapter = chapter;
                b.current_page = page.max(1);
                if total_pages > 0 {
                    b.total_pages = total_pages;
                }
                b.scroll_ratio = scroll_ratio.clamp(0.0, 1.0);
                b.last_opened_at = Some(Utc::now());
                b.total_read_secs = b.total_read_secs.saturating_add(session_secs);
                if clamped >= 0.985 && b.status != "finished" && b.status != "trash" {
                    b.status = "finished".to_string();
                    b.finished_at = Some(Utc::now());
                    s.stats.books_finished = s.stats.books_finished.saturating_add(1);
                    important_change = true;
                } else if clamped > 0.005 && (b.status == "unread" || b.status == "to_read") {
                    b.status = "reading".to_string();
                    important_change = true;
                }
            }
            if session_secs > 0 || pages_delta > 0 {
                let today = Local::now().format("%Y-%m-%d").to_string();
                let entry = s.stats.daily_log.entry(today).or_default();
                entry.seconds = entry.seconds.saturating_add(session_secs);
                entry.pages = entry.pages.saturating_add(pages_delta);
                if session_secs > 0 && entry.sessions == 0 {
                    entry.sessions = 1;
                }
                s.stats.total_read_secs = s.stats.total_read_secs.saturating_add(session_secs);
                s.stats.total_pages_read = s.stats.total_pages_read.saturating_add(pages_delta);
                recompute_streaks(&mut s.stats);
            }
        });
        if persist && self.persist_enabled {
            let should_flush = {
                let mut guard = self.last_progress_save.lock().unwrap_or_else(|e| e.into_inner());
                let now = Instant::now();
                let due = match *guard {
                    None => true,
                    Some(prev) => important_change || now.duration_since(prev).as_secs() >= 5,
                };
                if due {
                    *guard = Some(now);
                }
                due
            };
            if should_flush {
                self.dirty_progress.store(false, Ordering::Release);
                let (books_snap, stats_snap) = self.read(|s| (s.books.clone(), s.stats.clone()));
                let b_ok = storage::save_books(&books_snap).is_ok();
                let s_ok = storage::save_stats(&stats_snap).is_ok();
                if !b_ok || !s_ok {
                    self.dirty_progress.store(true, Ordering::Release);
                }
            } else {
                self.dirty_progress.store(true, Ordering::Release);
            }
        }
    }

    pub fn flush_pending_saves(&self) {
        if !self.persist_enabled {
            self.dirty_progress.store(false, Ordering::Release);
            return;
        }
        if self.dirty_progress.swap(false, Ordering::AcqRel) {
            let (books_snap, stats_snap) = self.read(|s| (s.books.clone(), s.stats.clone()));
            let b_ok = storage::save_books(&books_snap).is_ok();
            let s_ok = storage::save_stats(&stats_snap).is_ok();
            if !b_ok || !s_ok {
                self.dirty_progress.store(true, Ordering::Release);
            } else if let Ok(mut guard) = self.last_progress_save.lock() {
                *guard = Some(Instant::now());
            }
        }
    }

    pub fn create_collection(
        &self,
        name: String,
        description: String,
        color: String,
        icon: String,
        persist: bool,
    ) -> CollectionRecord {
        let col = CollectionRecord {
            id: make_id("col"),
            name: name.trim().to_string(),
            description: description.trim().to_string(),
            color: if color.trim().is_empty() { "#8b5cf6".to_string() } else { color },
            icon: if icon.trim().is_empty() { "folder".to_string() } else { icon },
            sort_order: self.read(|s| s.collections.len() as i32),
            created_at: Utc::now(),
        };
        let snap = self.write(|s| {
            s.collections.push(col.clone());
            s.collections.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_collections(&snap);
        }
        col
    }

    pub fn update_collection(
        &self,
        id: &str,
        name: String,
        description: String,
        color: String,
        icon: String,
        persist: bool,
    ) {
        let snap = self.write(|s| {
            if let Some(c) = s.collections.iter_mut().find(|x| x.id == id) {
                if !name.trim().is_empty() {
                    c.name = name.trim().to_string();
                }
                c.description = description.trim().to_string();
                if !color.trim().is_empty() {
                    c.color = color;
                }
                if !icon.trim().is_empty() {
                    c.icon = icon;
                }
            }
            s.collections.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_collections(&snap);
        }
    }

    pub fn delete_collection(&self, id: &str, persist: bool) {
        let (cols, books) = self.write(|s| {
            s.collections.retain(|c| c.id != id);
            for b in &mut s.books {
                b.collection_ids.retain(|cid| cid != id);
            }
            (s.collections.clone(), s.books.clone())
        });
        if persist && self.persist_enabled {
            let _ = storage::save_collections(&cols);
            let _ = storage::save_books(&books);
        }
    }

    pub fn toggle_book_collection(&self, book_id: &str, collection_id: &str, assign: bool, persist: bool) {
        let snap = self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                if assign {
                    if !b.collection_ids.contains(&collection_id.to_string()) {
                        b.collection_ids.push(collection_id.to_string());
                    }
                } else {
                    b.collection_ids.retain(|cid| cid != collection_id);
                }
            }
            s.books.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_books(&snap);
        }
    }

    pub fn batch_favorite(&self, ids: &[String], favorite: bool, persist: bool) -> Vec<BookRecord> {
        let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
        let snap = self.write(|s| {
            for b in &mut s.books {
                if id_set.contains(b.id.as_str()) {
                    b.favorite = favorite;
                }
            }
            s.books.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_books(&snap);
        }
        snap
    }

    pub fn batch_add_tag(&self, ids: &[String], tag: &str, persist: bool) -> Vec<BookRecord> {
        let clean = tag.trim().to_string();
        if clean.is_empty() {
            return self.read(|s| s.books.clone());
        }
        let clean_low = clean.to_lowercase();
        let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
        let snap = self.write(|s| {
            for b in &mut s.books {
                if id_set.contains(b.id.as_str())
                    && !b.tags.iter().any(|t| t.to_lowercase() == clean_low)
                {
                    b.tags.push(clean.clone());
                }
            }
            s.books.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_books(&snap);
        }
        snap
    }

    pub fn empty_trash(&self, delete_from_disk: bool, persist: bool) -> usize {
        let ids: Vec<String> = self.read(|s| {
            s.books
                .iter()
                .filter(|b| b.status == "trash")
                .map(|b| b.id.clone())
                .collect()
        });
        let count = ids.len();
        if count > 0 {
            self.delete_books(&ids, true, delete_from_disk, persist);
        }
        count
    }

    pub fn scan_missing_files(&self) -> (usize, usize) {
        let paths: Vec<(String, bool)> = self.read(|s| {
            s.books
                .iter()
                .map(|b| (b.id.clone(), !Path::new(&b.file_path).exists()))
                .collect()
        });
        let total = paths.len();
        let mut missing = 0usize;
        let map: HashMap<String, bool> = paths
            .into_iter()
            .map(|(id, m)| {
                if m {
                    missing += 1;
                }
                (id, m)
            })
            .collect();
        let changed = self.write(|s| {
            let mut diff = false;
            for b in &mut s.books {
                if let Some(&m) = map.get(&b.id) {
                    if b.missing_file != m {
                        b.missing_file = m;
                        diff = true;
                    }
                }
            }
            diff
        });
        if changed && self.persist_enabled {
            let snap = self.read(|s| s.books.clone());
            let _ = storage::save_books(&snap);
        }
        (missing, total)
    }

    pub fn remove_missing_books(&self, persist: bool) -> usize {
        let (_, _) = self.scan_missing_files();
        let ids: Vec<String> = self.read(|s| {
            s.books
                .iter()
                .filter(|b| b.missing_file)
                .map(|b| b.id.clone())
                .collect()
        });
        let count = ids.len();
        if count > 0 {
            self.delete_books(&ids, true, false, persist);
        }
        count
    }

    pub fn find_duplicate_groups(&self) -> Vec<Vec<String>> {
        let mut by_hash: HashMap<String, Vec<String>> = HashMap::new();
        self.read(|s| {
            for b in &s.books {
                if b.status == "trash" || b.file_hash.is_empty() {
                    continue;
                }
                by_hash
                    .entry(b.file_hash.clone())
                    .or_default()
                    .push(b.id.clone());
            }
        });
        by_hash.into_values().filter(|g| g.len() > 1).collect()
    }

    pub fn add_annotation(&self, mut ann: AnnotationRecord, persist: bool) -> AnnotationRecord {
        if ann.id.is_empty() {
            ann.id = make_id("ann");
        }
        ann.created_at = Utc::now();
        let snap = self.write(|s| {
            s.annotations.push(ann.clone());
            s.annotations.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_annotations(&snap);
        }
        ann
    }

    pub fn update_annotation(
        &self,
        id: &str,
        note_text: Option<String>,
        color: Option<String>,
        persist: bool,
    ) -> bool {
        let (found, snap) = self.write(|s| {
            if let Some(a) = s.annotations.iter_mut().find(|x| x.id == id) {
                if let Some(note) = note_text {
                    a.note_text = note;
                }
                if let Some(col) = color {
                    if matches!(col.as_str(), "yellow" | "green" | "cyan" | "violet" | "rose") {
                        a.color = col;
                    }
                }
                return (true, Some(s.annotations.clone()));
            }
            (false, None)
        });
        if persist && self.persist_enabled {
            if let Some(s) = snap {
                let _ = storage::save_annotations(&s);
            }
        }
        found
    }

    pub fn delete_annotation(&self, id: &str, persist: bool) {
        let snap = self.write(|s| {
            s.annotations.retain(|a| a.id != id);
            s.annotations.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_annotations(&snap);
        }
    }

    pub fn export_annotations_markdown(&self, book_id: Option<&str>) -> String {
        let (books, anns) = self.read(|s| (s.books.clone(), s.annotations.clone()));
        let mut out = String::from("# STORM READER - Quotes & Notes\n\n");
        let target_books: Vec<&BookRecord> = match book_id {
            Some(bid) => books.iter().filter(|b| b.id == bid).collect(),
            None => books.iter().collect(),
        };
        for b in target_books {
            let items: Vec<&AnnotationRecord> = anns.iter().filter(|a| a.book_id == b.id).collect();
            if items.is_empty() {
                continue;
            }
            let author = if b.authors.is_empty() {
                String::new()
            } else {
                format!(" - {}", b.authors.join(", "))
            };
            out.push_str(&format!("## {}{}\n\n", b.title, author));
            for a in items {
                let kind_label = match a.kind.as_str() {
                    "bookmark" => "Bookmark",
                    "highlight" => "Highlight",
                    _ => "Note",
                };
                out.push_str(&format!(
                    "- **[{} | Ch. {} | p. {}]**",
                    kind_label,
                    a.chapter_index + 1,
                    a.page_number
                ));
                if !a.chapter_title.is_empty() {
                    out.push_str(&format!(" *{}*", a.chapter_title));
                }
                out.push('\n');
                if !a.quote_text.trim().is_empty() {
                    out.push_str(&format!("  > {}\n", a.quote_text.trim().replace('\n', "\n  > ")));
                }
                if !a.note_text.trim().is_empty() {
                    out.push_str(&format!("  Note: {}\n", a.note_text.trim()));
                }
                out.push('\n');
            }
        }
        out
    }

    pub fn delete_books(&self, ids: &[String], permanent: bool, delete_from_disk: bool, persist: bool) {
        let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
        let mut disk_paths = Vec::new();
        let (books_snap, anns_snap) = self.write(|s| {
            if permanent {
                for b in s.books.iter().filter(|b| id_set.contains(b.id.as_str())) {
                    if delete_from_disk {
                        disk_paths.push(b.file_path.clone());
                    }
                    s.content_cache.remove(&b.id);
                    s.content_json_cache.remove(&b.id);
                    s.cache_order.retain(|x| x != &b.id);
                    s.cover_cache.remove(&b.id);
                    s.cover_order.retain(|x| x != &b.id);
                    if self.persist_enabled {
                        storage::delete_cover_thumbnail(&b.id);
                    }
                }
                s.books.retain(|b| !id_set.contains(b.id.as_str()));
                s.annotations.retain(|a| !id_set.contains(a.book_id.as_str()));
            } else {
                for b in &mut s.books {
                    if id_set.contains(b.id.as_str()) {
                        b.status = "trash".to_string();
                    }
                }
            }
            (s.books.clone(), s.annotations.clone())
        });
        for p in disk_paths {
            let _ = std::fs::remove_file(p);
        }
        if persist && self.persist_enabled {
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_annotations(&anns_snap);
        }
    }

    pub fn restore_books(&self, ids: &[String], persist: bool) {
        let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
        let snap = self.write(|s| {
            for b in &mut s.books {
                if id_set.contains(b.id.as_str()) && b.status == "trash" {
                    b.status = if b.progress >= 0.985 {
                        "finished".to_string()
                    } else if b.progress > 0.005 {
                        "reading".to_string()
                    } else {
                        "unread".to_string()
                    };
                }
            }
            s.books.clone()
        });
        if persist && self.persist_enabled {
            let _ = storage::save_books(&snap);
        }
    }

    pub fn set_book_has_cover(&self, book_id: &str, has_cover: bool) {
        let snap = self.write(|s| {
            s.cover_cache.remove(book_id);
            s.cover_order.retain(|x| x != book_id);
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                b.has_cover = has_cover;
            }
            s.books.clone()
        });
        if self.persist_enabled {
            let _ = storage::save_books(&snap);
        }
    }
}

pub fn recompute_streaks(stats: &mut ReadingStats) {
    let mut active_dates: Vec<NaiveDate> = stats
        .daily_log
        .iter()
        .filter(|(_, d)| d.seconds >= 60 || d.pages > 0)
        .filter_map(|(k, _)| NaiveDate::parse_from_str(k, "%Y-%m-%d").ok())
        .collect();
    active_dates.sort();
    active_dates.dedup();
    if active_dates.is_empty() {
        stats.current_streak_days = 0;
        return;
    }

    let mut best = 1u32;
    let mut run = 1u32;
    for w in active_dates.windows(2) {
        if w[1] - w[0] == Duration::days(1) {
            run += 1;
            if run > best {
                best = run;
            }
        } else {
            run = 1;
        }
    }
    stats.best_streak_days = stats.best_streak_days.max(best);

    let today = Local::now().date_naive();
    let yesterday = today - Duration::days(1);
    let Some(&last) = active_dates.last() else {
        stats.current_streak_days = 0;
        return;
    };
    if last != today && last != yesterday {
        stats.current_streak_days = 0;
    } else {
        let mut cur = 1u32;
        for i in (0..active_dates.len() - 1).rev() {
            if active_dates[i + 1] - active_dates[i] == Duration::days(1) {
                cur += 1;
            } else {
                break;
            }
        }
        stats.current_streak_days = cur;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AppSettings, DailyStat, WatchFolder};

    #[test]
    fn library_collections_dups_annotations_and_streak() {
        let dir = std::env::temp_dir().join(format!("storm_reader_lib_t_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let f1 = dir.join("novel.txt");
        let f2 = dir.join("novel_dup.txt");
        std::fs::write(&f1, "Chapter 1\nHello reading world.").unwrap();
        std::fs::write(&f2, "Chapter 1\nHello reading world.").unwrap();

        let lib = LibraryEngine::empty_for_test();
        let sum = lib.import_paths(&[f1.clone(), f2.clone()], false);
        assert_eq!(sum.added, 1);
        assert_eq!(sum.skipped_duplicates, 1);
        let bid = sum.added_ids[0].clone();

        let col = lib.create_collection("Favorites 2026".into(), "Best reads".into(), "#06b6d4".into(), "star".into(), false);
        lib.toggle_book_collection(&bid, &col.id, true, false);
        assert!(lib.get_book(&bid).unwrap().collection_ids.contains(&col.id));

        let ann = lib.add_annotation(
            AnnotationRecord {
                book_id: bid.clone(),
                kind: "highlight".to_string(),
                color: "cyan".to_string(),
                quote_text: "Hello reading world.".to_string(),
                note_text: "Nice opener".to_string(),
                ..Default::default()
            },
            false,
        );
        let md = lib.export_annotations_markdown(Some(&bid));
        assert!(md.contains("Hello reading world."));
        assert!(md.contains("Nice opener"));
        lib.delete_annotation(&ann.id, false);
        assert_eq!(lib.read(|s| s.annotations.len()), 0);

        lib.delete_collection(&col.id, false);
        assert!(lib.get_book(&bid).unwrap().collection_ids.is_empty());

        let today = Local::now().date_naive();
        let mut st = ReadingStats::default();
        st.daily_log.insert((today - Duration::days(2)).format("%Y-%m-%d").to_string(), DailyStat { seconds: 300, ..Default::default() });
        st.daily_log.insert((today - Duration::days(1)).format("%Y-%m-%d").to_string(), DailyStat { seconds: 600, ..Default::default() });
        st.daily_log.insert(today.format("%Y-%m-%d").to_string(), DailyStat { seconds: 120, ..Default::default() });
        recompute_streaks(&mut st);
        assert_eq!(st.current_streak_days, 3);
        assert_eq!(st.best_streak_days, 3);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_recursive_vs_non_recursive() {
        let dir = std::env::temp_dir().join(format!("storm_reader_rec_t_{}", std::process::id()));
        let sub = dir.join("nested").join("deep");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(dir.join("top.txt"), "Top level book content alpha.").unwrap();
        std::fs::write(sub.join("deep.txt"), "Nested book content beta.").unwrap();

        let lib_flat = LibraryEngine::empty_for_test();
        let sum_flat = lib_flat.import_paths_with_options(&[(dir.clone(), false)], false, None);
        assert_eq!(sum_flat.added, 1);

        let lib_rec = LibraryEngine::empty_for_test();
        let sum_rec = lib_rec.import_paths_with_options(&[(dir.clone(), true)], false, None);
        assert_eq!(sum_rec.added, 2);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn batch_ops_empty_trash_missing_and_legacy_watch_folders() {
        let dir = std::env::temp_dir().join(format!("storm_reader_batch_t_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let f1 = dir.join("a.txt");
        let f2 = dir.join("b.txt");
        std::fs::write(&f1, "Book Alpha unique words.").unwrap();
        std::fs::write(&f2, "Book Beta unique words.").unwrap();

        let lib = LibraryEngine::empty_for_test();
        let sum = lib.import_paths(&[f1.clone(), f2.clone()], false);
        assert_eq!(sum.added, 2);
        let ids = sum.added_ids.clone();

        lib.batch_favorite(&ids, true, false);
        assert!(lib.get_book(&ids[0]).unwrap().favorite);
        lib.batch_add_tag(&ids, "SciFi", false);
        assert!(lib.get_book(&ids[1]).unwrap().tags.contains(&"SciFi".to_string()));
        lib.batch_add_tag(&ids, "scifi", false);
        assert_eq!(lib.get_book(&ids[1]).unwrap().tags.len(), 1);

        let _ = std::fs::remove_file(&f1);
        let (miss, total) = lib.scan_missing_files();
        assert_eq!(miss, 1);
        assert_eq!(total, 2);
        assert_eq!(lib.remove_missing_books(false), 1);
        assert_eq!(lib.read(|s| s.books.len()), 1);

        lib.delete_books(&[ids[1].clone()], false, false, false);
        assert_eq!(lib.empty_trash(false, false), 1);
        assert_eq!(lib.read(|s| s.books.len()), 0);

        let legacy_json = r#"{"watch_folders":["C:\\Books",{"path":"D:\\Comics","recursive":false}]}"#;
        let parsed: AppSettings = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(
            parsed.watch_folders,
            vec![
                WatchFolder { path: r"C:\Books".to_string(), recursive: true },
                WatchFolder { path: r"D:\Comics".to_string(), recursive: false },
            ]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cover_cache_and_catalog_export() {
        assert_eq!(sniff_image_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), "image/jpeg");
        assert_eq!(sniff_image_mime(&[0x89, 0x50, 0x4E, 0x47, 0x0D]), "image/png");
        let b = BookRecord {
            id: "bk_1".into(),
            title: "Book, \"One\"".into(),
            authors: vec!["Author A".into(), "Author B".into()],
            format: "epub".into(),
            progress: 0.5,
            ..Default::default()
        };
        let csv = storage::export_catalog_csv(&[b.clone()]);
        assert!(csv.starts_with('\u{FEFF}'));
        assert!(csv.contains("\"Book, \"\"One\"\"\""));
        let js = storage::export_catalog_json(&[b]).unwrap();
        assert!(js.contains("bk_1"));
    }

    #[test]
    fn p0_load_empty_sanctuary_false_prune_ghosts_and_missing_file() {
        let _guard = storage::test_data_dir_lock();
        let root = std::env::temp_dir().join(format!("storm_p0_lib_test_{}", std::process::id()));
        let data_d = root.join("data");
        let books_d = root.join("books");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&data_d).unwrap();
        std::fs::create_dir_all(&books_d).unwrap();
        storage::set_data_dir_override(data_d.clone());

        // 1. Fresh default library starts strictly empty with sanctuary.active == false
        let fresh = LibraryEngine::load();
        assert_eq!(fresh.read(|s| s.books.len()), 0);
        assert!(!fresh.read(|s| s.settings.sanctuary.active));
        assert!(fresh.read(|s| s.settings.watch_folders.is_empty()));

        // 2. Persist sanctuary.active=true + temp-test ghost + real book + missing user book
        let mut s_true = fresh.read(|s| s.settings.clone());
        s_true.sanctuary.active = true;
        storage::save_settings(&s_true).unwrap();

        let real_path = books_d.join("real_story.txt");
        std::fs::write(&real_path, "Chapter 1\nHello real world.").unwrap();
        let ghost_path = std::env::temp_dir()
            .join("storm_reader_99999")
            .join("a.txt");
        let user_missing_path = books_d.join("gone_user_book.txt");

        let books = vec![
            BookRecord {
                id: "bk_ghost".into(),
                file_path: ghost_path.to_string_lossy().to_string(),
                file_name: "a.txt".into(),
                format: "txt".into(),
                title: "Ghost".into(),
                ..Default::default()
            },
            BookRecord {
                id: "bk_missing".into(),
                file_path: user_missing_path.to_string_lossy().to_string(),
                file_name: "gone_user_book.txt".into(),
                format: "txt".into(),
                title: "Missing User Book".into(),
                ..Default::default()
            },
            BookRecord {
                id: "bk_real".into(),
                file_path: real_path.to_string_lossy().to_string(),
                file_name: "real_story.txt".into(),
                format: "txt".into(),
                title: "Real Story".into(),
                ..Default::default()
            },
        ];
        storage::save_books(&books).unwrap();

        let loaded = LibraryEngine::load();
        assert!(!loaded.read(|s| s.settings.sanctuary.active));
        assert!(loaded.get_book("bk_ghost").is_none());
        assert_eq!(loaded.read(|s| s.books.len()), 2);

        let missing_rec = loaded.get_book("bk_missing").unwrap();
        assert!(missing_rec.missing_file);
        assert_eq!(
            loaded.load_content_cached("bk_missing").unwrap_err(),
            "ERR:err_book_file_missing"
        );

        // Cache real_story.txt, then delete it from disk and confirm missing check catches it
        assert!(loaded.load_content_cached("bk_real").is_ok());
        std::fs::remove_file(&real_path).unwrap();
        assert_eq!(
            loaded.load_content_cached("bk_real").unwrap_err(),
            "ERR:err_book_file_missing"
        );
        assert!(loaded.get_book("bk_real").unwrap().missing_file);

        storage::clear_data_dir_override();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn modified_file_resync_updates_book_and_clears_cache() {
        let dir = std::env::temp_dir().join(format!("storm_reader_resync_t_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let book_file = dir.join("evolving.txt");
        std::fs::write(&book_file, "Chapter 1\nOriginal short draft.").unwrap();

        let lib = LibraryEngine::empty_for_test();
        let sum1 = lib.import_paths_with_options(&[(dir.clone(), false)], false, None);
        assert_eq!(sum1.added, 1);
        assert_eq!(sum1.updated, 0);
        let bid = sum1.added_ids[0].clone();
        let orig_words = lib.get_book(&bid).unwrap().word_count;
        let orig_hash = lib.get_book(&bid).unwrap().file_hash.clone();

        // Populate content cache first
        let cached1 = lib.load_content_cached(&bid).unwrap();
        assert!(cached1.chapters[0].html.contains("Original short draft"));

        // Second scan without changes -> skipped_duplicates == 1, updated == 0
        let sum2 = lib.import_paths_with_options(&[(dir.clone(), false)], false, None);
        assert_eq!(sum2.added, 0);
        assert_eq!(sum2.updated, 0);
        assert_eq!(sum2.skipped_duplicates, 1);

        // Modify file on disk -> updated == 1, word_count/hash updated, content cache invalidated
        std::thread::sleep(std::time::Duration::from_millis(25));
        std::fs::write(
            &book_file,
            "Chapter 1\nExpanded manuscript with many additional words for testing resync detection.",
        )
        .unwrap();
        let sum3 = lib.import_paths_with_options(&[(dir.clone(), false)], false, None);
        assert_eq!(sum3.added, 0);
        assert_eq!(sum3.updated, 1);
        let updated_book = lib.get_book(&bid).unwrap();
        assert_ne!(updated_book.file_hash, orig_hash);
        assert!(updated_book.word_count > orig_words);
        let cached2 = lib.load_content_cached(&bid).unwrap();
        assert!(cached2.chapters[0].html.contains("Expanded manuscript"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn empty_for_test_never_persists_to_disk() {
        let _guard = storage::test_data_dir_lock();
        let root = std::env::temp_dir().join(format!("storm_empty_nopersist_{}", std::process::id()));
        let data_d = root.join("data");
        let books_d = root.join("books");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&data_d).unwrap();
        std::fs::create_dir_all(&books_d).unwrap();
        storage::set_data_dir_override(data_d.clone());

        let f = books_d.join("ephemeral.txt");
        std::fs::write(&f, "Chapter 1\nEphemeral test book.").unwrap();

        let lib = LibraryEngine::empty_for_test();
        assert!(!lib.is_persist_enabled());
        let sum = lib.import_paths(&[f.clone()], true);
        assert_eq!(sum.added, 1);
        let bid = sum.added_ids[0].clone();

        std::fs::remove_file(&f).unwrap();
        let (miss, total) = lib.scan_missing_files();
        assert_eq!(miss, 1);
        assert_eq!(total, 1);
        assert_eq!(
            lib.load_content_cached(&bid).unwrap_err(),
            "ERR:err_book_file_missing"
        );
        lib.set_book_has_cover(&bid, true);
        lib.persist_books_now();
        lib.persist_all();
        lib.delete_books(&[bid], true, false, true);

        assert!(!data_d.join("library.json").exists());
        assert!(!data_d.join("settings.json").exists());
        assert!(!data_d.join("collections.json").exists());
        assert!(!data_d.join("annotations.json").exists());
        assert!(!data_d.join("stats.json").exists());
        assert!(!data_d.join("covers").exists());

        storage::clear_data_dir_override();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn recompute_streaks_handles_empty_dates_without_panic() {
        let mut st = ReadingStats::default();
        st.current_streak_days = 5;
        recompute_streaks(&mut st);
        assert_eq!(st.current_streak_days, 0);
    }
}
