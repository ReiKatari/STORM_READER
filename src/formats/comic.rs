use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use zip::ZipArchive;

use crate::formats::{
    fallback_title_from_path, is_image_filename, mime_for_path, natural_cmp, read_bounded,
    MAX_ZIP_ENTRY_BYTES,
};
use crate::models::{BookContent, ComicPageInfo, ParsedMeta};

const MAX_CACHE_ARCHIVES: usize = 8;

#[derive(Default)]
struct ComicIndexCache {
    order: VecDeque<String>,
    map: BTreeMap<String, Vec<String>>,
}

fn page_cache() -> &'static Mutex<ComicIndexCache> {
    static CACHE: OnceLock<Mutex<ComicIndexCache>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(ComicIndexCache::default()))
}

fn list_sorted_pages(path: &Path) -> Result<Vec<String>, String> {
    let key = path.to_string_lossy().to_ascii_lowercase();
    {
        let mut g = page_cache().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(pages) = g.map.get(&key) {
            return Ok(pages.clone());
        }
        let _ = &mut g.order;
    }

    let file = fs::File::open(path).map_err(|e| format!("Cannot open comic archive: {e}"))?;
    let mut za = ZipArchive::new(file).map_err(|e| format!("Invalid CBZ/ZIP archive: {e}"))?;
    let mut pages = Vec::new();
    for i in 0..za.len() {
        if let Ok(e) = za.by_index(i) {
            if e.is_dir() {
                continue;
            }
            let name = e.name().to_string();
            if name.contains("__MACOSX") {
                continue;
            }
            if is_image_filename(&name) {
                pages.push(name);
            }
        }
    }
    pages.sort_by(|a, b| natural_cmp(a, b));

    let mut g = page_cache().lock().unwrap_or_else(|e| e.into_inner());
    if !g.map.contains_key(&key) {
        if g.order.len() >= MAX_CACHE_ARCHIVES {
            if let Some(old) = g.order.pop_front() {
                g.map.remove(&old);
            }
        }
        g.order.push_back(key.clone());
        g.map.insert(key, pages.clone());
    }
    Ok(pages)
}

pub fn load_comic_page(path: &Path, idx: usize) -> Option<(String, Vec<u8>)> {
    let pages = list_sorted_pages(path).ok()?;
    let target = pages.get(idx)?;
    let file = fs::File::open(path).ok()?;
    let mut za = ZipArchive::new(file).ok()?;
    let entry = za.by_name(target).ok()?;
    let bytes = read_bounded(entry, MAX_ZIP_ENTRY_BYTES)?;
    Some((mime_for_path(target).to_string(), bytes))
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let pages = list_sorted_pages(path)?;
    let count = pages.len().max(1);
    let mut cover_bytes = None;
    let mut cover_ext = None;
    if let Some(first) = pages.first() {
        if let Some((_, bytes)) = load_comic_page(path, 0) {
            cover_bytes = Some(bytes);
            cover_ext = Some(first.clone());
        }
    }
    Ok(ParsedMeta {
        format: "cbz".to_string(),
        title: fallback_title_from_path(path),
        authors: Vec::new(),
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: Some(format!("Comic archive ({count} pages)")),
        genres: vec!["Comic".to_string()],
        word_count: 0,
        total_pages: count,
        cover_bytes,
        cover_ext,
    })
}

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let pages = list_sorted_pages(path)?;
    let comic_pages: Vec<ComicPageInfo> = pages
        .iter()
        .enumerate()
        .map(|(i, name)| {
            let short = name.rsplit(['/', '\\']).next().unwrap_or(name).to_string();
            ComicPageInfo {
                index: i,
                name: short,
                url: format!("/api/book/{book_id}/comic/{i}"),
            }
        })
        .collect();
    let total = comic_pages.len().max(1);
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "cbz".to_string(),
        mode: "comic".to_string(),
        title: fallback_title_from_path(path),
        authors: Vec::new(),
        chapters: Vec::new(),
        toc: Vec::new(),
        footnotes: BTreeMap::new(),
        comic_pages,
        total_pages: total,
        word_count: 0,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: None,
    })
}
