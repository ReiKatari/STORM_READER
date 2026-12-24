use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use chrono::{Duration, Local, NaiveDate, Utc};
use rand::Rng;
use walkdir::WalkDir;

use crate::formats;
use crate::models::{
    pick_cover_color, AnnotationRecord, AppSettings, BookContent, BookRecord, CollectionRecord,
    ImportSummary, ReadingStats,
};
use crate::storage;

const MAX_CONTENT_CACHE: usize = 6;

pub struct LibraryState {
    pub settings: AppSettings,
    pub books: Vec<BookRecord>,
    pub collections: Vec<CollectionRecord>,
    pub annotations: Vec<AnnotationRecord>,
    pub stats: ReadingStats,
    content_cache: HashMap<String, Arc<BookContent>>,
    cache_order: VecDeque<String>,
}

#[derive(Clone)]
pub struct LibraryEngine {
    inner: Arc<RwLock<LibraryState>>,
}

pub fn make_id(prefix: &str) -> String {
    let mut rng = rand::rng();
    let r: u64 = rng.random();
    let ts = Utc::now().timestamp_millis();
    format!("{prefix}_{ts:x}_{r:08x}")
}

impl LibraryEngine {
    pub fn load() -> Self {
        let mut books = storage::load_books();
        for b in &mut books {
            b.missing_file = !Path::new(&b.file_path).exists();
            b.has_cover = storage::cover_path_for(&b.id).exists();
        }
        let mut stats = storage::load_stats();
        recompute_streaks(&mut stats);
        Self {
            inner: Arc::new(RwLock::new(LibraryState {
                settings: storage::load_settings(),
                books,
                collections: storage::load_collections(),
                annotations: storage::load_annotations(),
                stats,
                content_cache: HashMap::new(),
                cache_order: VecDeque::new(),
            })),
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
                cache_order: VecDeque::new(),
            })),
        }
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
    pub fn persist_all(&self) {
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
            s.cache_order.clear();
        });
    }

    pub fn import_paths(&self, paths: &[PathBuf], persist: bool) -> ImportSummary {
        let mut expanded = Vec::new();
        for p in paths {
            if p.is_dir() {
                for entry in WalkDir::new(p).follow_links(false).into_iter().flatten() {
                    if entry.file_type().is_file() && formats::detect_format(entry.path()).is_some() {
                        expanded.push(entry.into_path());
                    }
                }
            } else if p.is_file() && formats::detect_format(p).is_some() {
                expanded.push(p.clone());
            }
        }

        let (skip_dups, existing_hashes, existing_paths) = self.read(|s| {
            let h: HashSet<String> = s.books.iter().map(|b| b.file_hash.clone()).collect();
            let ps: HashSet<String> = s
                .books
                .iter()
                .map(|b| b.file_path.to_ascii_lowercase())
                .collect();
            (s.settings.skip_duplicates, h, ps)
        });

        let mut summary = ImportSummary {
            added: 0,
            skipped_duplicates: 0,
            failed: 0,
            added_ids: Vec::new(),
            errors: Vec::new(),
        };
        let mut seen_hashes = existing_hashes;
        let mut seen_paths = existing_paths;
        let mut new_books = Vec::new();

        for path in expanded {
            let path_str = path.to_string_lossy().to_string();
            let path_key = path_str.to_ascii_lowercase();
            if seen_paths.contains(&path_key) {
                summary.skipped_duplicates += 1;
                continue;
            }
            let Some(fmt) = formats::detect_format(&path) else {
                continue;
            };
            let Ok((hash, size)) = storage::sha256_file_fast(&path) else {
                summary.failed += 1;
                summary.errors.push(format!("Cannot hash {path_str}"));
                continue;
            };
            if skip_dups && seen_hashes.contains(&hash) {
                summary.skipped_duplicates += 1;
                continue;
            }

            let meta = match formats::parse_metadata(&path, &fmt) {
                Ok(m) => m,
                Err(e) => {
                    summary.failed += 1;
                    summary.errors.push(format!("{path_str}: {e}"));
                    continue;
                }
            };

            let id = make_id("bk");
            let mut has_cover = false;
            if persist {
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

        if !new_books.is_empty() {
            let books_snapshot = self.write(|s| {
                s.books.extend(new_books);
                s.books.clone()
            });
            if persist {
                let _ = storage::save_books(&books_snapshot);
            }
        }
        summary
    }

    pub fn get_book(&self, book_id: &str) -> Option<BookRecord> {
        self.read(|s| s.books.iter().find(|b| b.id == book_id).cloned())
    }

    pub fn load_content_cached(&self, book_id: &str) -> Result<Arc<BookContent>, String> {
        if let Some(cached) = self.read(|s| s.content_cache.get(book_id).cloned()) {
            return Ok(cached);
        }
        let book = self
            .get_book(book_id)
            .ok_or_else(|| "Book not found".to_string())?;
        let content = Arc::new(formats::load_book_content(
            &book.id,
            Path::new(&book.file_path),
            &book.format,
        )?);
        self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                if content.total_pages > 0 {
                    b.total_pages = content.total_pages;
                }
                if content.word_count > 0 {
                    b.word_count = content.word_count;
                }
            }
            if !s.content_cache.contains_key(book_id) {
                while s.cache_order.len() >= MAX_CONTENT_CACHE {
                    if let Some(oldest) = s.cache_order.pop_front() {
                        s.content_cache.remove(&oldest);
                    }
                }
                s.cache_order.push_back(book_id.to_string());
                s.content_cache.insert(book_id.to_string(), Arc::clone(&content));
            }
        });
        Ok(content)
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
        let (books_snap, stats_snap) = self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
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
                } else if clamped > 0.005 && b.status == "unread" {
                    b.status = "reading".to_string();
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
            (s.books.clone(), s.stats.clone())
        });
        if persist {
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_stats(&stats_snap);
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
        if persist {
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
        if persist {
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
        if persist {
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
        if persist {
            let _ = storage::save_books(&snap);
        }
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
        if persist {
            let _ = storage::save_annotations(&snap);
        }
        ann
    }

    pub fn delete_annotation(&self, id: &str, persist: bool) {
        let snap = self.write(|s| {
            s.annotations.retain(|a| a.id != id);
            s.annotations.clone()
        });
        if persist {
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
                out.push_str(&format!("- **[{} | Ch. {} | p. {}]**", kind_label, a.chapter_index + 1, a.page_number));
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
        let mut disk_paths = Vec::new();
        let (books_snap, anns_snap) = self.write(|s| {
            if permanent {
                for b in s.books.iter().filter(|b| ids.contains(&b.id)) {
                    if delete_from_disk {
                        disk_paths.push(b.file_path.clone());
                    }
                    s.content_cache.remove(&b.id);
                    storage::delete_cover_thumbnail(&b.id);
                }
                s.books.retain(|b| !ids.contains(&b.id));
                s.annotations.retain(|a| !ids.contains(&a.book_id));
            } else {
                for b in &mut s.books {
                    if ids.contains(&b.id) {
                        b.status = "trash".to_string();
                    }
                }
            }
            (s.books.clone(), s.annotations.clone())
        });
        for p in disk_paths {
            let _ = std::fs::remove_file(p);
        }
        if persist {
            let _ = storage::save_books(&books_snap);
            let _ = storage::save_annotations(&anns_snap);
        }
    }

    pub fn restore_books(&self, ids: &[String], persist: bool) {
        let snap = self.write(|s| {
            for b in &mut s.books {
                if ids.contains(&b.id) && b.status == "trash" {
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
        if persist {
            let _ = storage::save_books(&snap);
        }
    }

    pub fn set_book_has_cover(&self, book_id: &str, has_cover: bool) {
        let snap = self.write(|s| {
            if let Some(b) = s.books.iter_mut().find(|x| x.id == book_id) {
                b.has_cover = has_cover;
            }
            s.books.clone()
        });
        let _ = storage::save_books(&snap);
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
    let last = *active_dates.last().unwrap();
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
    use crate::models::DailyStat;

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
}
