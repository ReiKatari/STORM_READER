use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::Path;

use regex::Regex;

use crate::formats::fallback_title_from_path;
use crate::models::{BookContent, ParsedMeta};

fn read_prefix_and_tail(path: &Path) -> Result<(Vec<u8>, u64), String> {
    let mut f = fs::File::open(path).map_err(|e| format!("Cannot open file: {e}"))?;
    let total_size = f.metadata().map(|m| m.len()).unwrap_or(0);
    let limit = 2 * 1024 * 1024usize;
    if total_size as usize <= limit * 2 {
        let mut buf = Vec::with_capacity(total_size as usize);
        f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        return Ok((buf, total_size));
    }
    let mut buf = vec![0u8; limit];
    let n = f.read(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(n);
    use std::io::{Seek, SeekFrom};
    if f.seek(SeekFrom::End(-(limit as i64))).is_ok() {
        let mut tail = Vec::with_capacity(limit);
        let _ = f.read_to_end(&mut tail);
        buf.extend_from_slice(&tail);
    }
    Ok((buf, total_size))
}

fn decode_pdf_literal(raw: &str) -> String {
    let s = raw.trim();
    if s.starts_with('<') && s.ends_with('>') {
        let hex: String = s[1..s.len() - 1].chars().filter(|c| c.is_ascii_hexdigit()).collect();
        let mut bytes = Vec::with_capacity(hex.len() / 2);
        let mut i = 0;
        while i + 1 < hex.len() {
            if let Ok(b) = u8::from_str_radix(&hex[i..i + 2], 16) {
                bytes.push(b);
            }
            i += 2;
        }
        if bytes.starts_with(&[0xFE, 0xFF]) {
            let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
            return cow.trim().to_string();
        }
        return String::from_utf8_lossy(&bytes).trim().to_string();
    }
    let inner = s.trim_start_matches('(').trim_end_matches(')');
    inner
        .replace("\\(", "(")
        .replace("\\)", ")")
        .replace("\\\\", "\\")
        .trim()
        .to_string()
}

pub fn parse_pdf_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let (bytes, _) = read_prefix_and_tail(path)?;
    let text = String::from_utf8_lossy(&bytes);

    let mut title = None;
    let mut authors = Vec::new();
    let mut total_pages = 1usize;

    static RE_TITLE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_AUTHOR: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_XMP: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_PAGES: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_PAGES_REV: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();

    let re_title = RE_TITLE.get_or_init(|| Regex::new(r"/Title\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)").expect("valid pdf title regex"));
    if let Some(c) = re_title.captures(&text) {
        let t = decode_pdf_literal(&c[1]);
        if !t.is_empty() {
            title = Some(t);
        }
    }
    let re_author = RE_AUTHOR.get_or_init(|| Regex::new(r"/Author\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)").expect("valid pdf author regex"));
    if let Some(c) = re_author.captures(&text) {
        let a = decode_pdf_literal(&c[1]);
        if !a.is_empty() {
            authors.push(a);
        }
    }
    // XMP fallback
    if title.is_none() {
        let re_xmp = RE_XMP.get_or_init(|| Regex::new(r"(?is)<dc:title[^>]*>.*?<rdf:li[^>]*>(.*?)</rdf:li>").expect("valid xmp regex"));
        if let Some(c) = re_xmp.captures(&text) {
            let t = c[1].trim().to_string();
            if !t.is_empty() {
                title = Some(t);
            }
        }
    }
    // Max /Count in /Type /Pages
    let re_pages = RE_PAGES.get_or_init(|| Regex::new(r"(?s)/Type\s*/Pages\b[^>]{0,200}/Count\s+(\d+)").expect("valid pdf pages regex"));
    let re_pages_rev = RE_PAGES_REV.get_or_init(|| Regex::new(r"(?s)/Count\s+(\d+)[^>]{0,200}/Type\s*/Pages\b").expect("valid pdf pages rev regex"));
    for cap in re_pages.captures_iter(&text).chain(re_pages_rev.captures_iter(&text)) {
        if let Ok(n) = cap[1].parse::<usize>() {
            if n > total_pages && n < 100_000 {
                total_pages = n;
            }
        }
    }

    Ok(ParsedMeta {
        format: "pdf".to_string(),
        title: title.unwrap_or_else(|| fallback_title_from_path(path)),
        authors,
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: None,
        genres: Vec::new(),
        word_count: 0,
        total_pages,
        cover_bytes: None,
        cover_ext: None,
    })
}

pub fn load_pdf_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let meta = parse_pdf_metadata(path)?;
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "pdf".to_string(),
        mode: "pdf".to_string(),
        title: meta.title,
        authors: meta.authors,
        chapters: Vec::new(),
        toc: Vec::new(),
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: meta.total_pages,
        word_count: 0,
        drm_protected: false,
        warning: None,
        raw_url: Some(format!("/api/book/{book_id}/raw")),
        description: None,
    })
}

pub fn parse_djvu_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let mut f = fs::File::open(path).map_err(|e| format!("Cannot open DjVu: {e}"))?;
    let mut head = vec![0u8; 64 * 1024];
    let n = f.read(&mut head).map_err(|e| e.to_string())?;
    head.truncate(n);

    let mut total_pages = 1usize;
    if head.starts_with(b"AT&TFORM") && head.len() >= 16 {
        // Look for DIRM chunk inside DJVM
        if let Some(pos) = head.windows(4).position(|w| w == b"DIRM") {
            if pos + 11 <= head.len() {
                let count = u16::from_be_bytes([head[pos + 9], head[pos + 10]]) as usize;
                if count > 0 && count < 100_000 {
                    total_pages = count;
                }
            }
        }
    }

    Ok(ParsedMeta {
        format: "djvu".to_string(),
        title: fallback_title_from_path(path),
        authors: Vec::new(),
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: None,
        genres: Vec::new(),
        word_count: 0,
        total_pages,
        cover_bytes: None,
        cover_ext: None,
    })
}

pub fn load_djvu_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let meta = parse_djvu_metadata(path)?;
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "djvu".to_string(),
        mode: "djvu".to_string(),
        title: meta.title,
        authors: meta.authors,
        chapters: Vec::new(),
        toc: Vec::new(),
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: meta.total_pages,
        word_count: 0,
        drm_protected: false,
        warning: None,
        raw_url: Some(format!("/api/book/{book_id}/raw")),
        description: None,
    })
}
