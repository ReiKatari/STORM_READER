use std::collections::BTreeMap;
use std::path::Path;

use regex::Regex;

use crate::formats::{
    count_words, fallback_title_from_path, mime_for_path, read_file_bounded, sanitize_html,
    strip_html_tags, MAX_MOBI_BYTES,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

struct PdbInfo {
    records: Vec<(usize, usize)>,
    data: Vec<u8>,
}

fn read_u16_be(data: &[u8], off: usize) -> Option<u16> {
    Some(u16::from_be_bytes([*data.get(off)?, *data.get(off + 1)?]))
}

fn read_u32_be(data: &[u8], off: usize) -> Option<u32> {
    Some(u32::from_be_bytes([
        *data.get(off)?,
        *data.get(off + 1)?,
        *data.get(off + 2)?,
        *data.get(off + 3)?,
    ]))
}

fn parse_pdb(path: &Path) -> Result<PdbInfo, String> {
    let data = read_file_bounded(path, MAX_MOBI_BYTES, "MOBI")?;
    if data.len() < 78 {
        return Err("MOBI file too small".to_string());
    }
    let num_records = read_u16_be(&data, 76).unwrap_or(0) as usize;
    if num_records == 0 || 78 + num_records * 8 > data.len() {
        return Err("Invalid PalmDB record table".to_string());
    }
    let mut offsets = Vec::with_capacity(num_records);
    for i in 0..num_records {
        let off = read_u32_be(&data, 78 + i * 8).unwrap_or(0) as usize;
        offsets.push(off);
    }
    let mut records = Vec::with_capacity(num_records);
    for i in 0..num_records {
        let start = offsets[i];
        let end = if i + 1 < num_records {
            offsets[i + 1]
        } else {
            data.len()
        };
        if start <= end && end <= data.len() {
            records.push((start, end));
        }
    }
    Ok(PdbInfo { records, data })
}

struct MobiHeader {
    compression: u16,
    text_record_count: usize,
    encryption: u16,
    encoding: u32,
    first_image_index: usize,
    title: String,
    authors: Vec<String>,
    publisher: Option<String>,
    description: Option<String>,
    isbn: Option<String>,
    language: Option<String>,
    cover_offset: Option<usize>,
    thumb_offset: Option<usize>,
}

fn parse_mobi_header(pdb: &PdbInfo, path: &Path) -> Result<MobiHeader, String> {
    let (r0s, r0e) = *pdb.records.first().ok_or("Missing record 0")?;
    let r0 = &pdb.data[r0s..r0e];
    if r0.len() < 16 {
        return Err("MOBI record 0 too short".to_string());
    }
    let compression = read_u16_be(r0, 0).unwrap_or(1);
    let text_record_count = read_u16_be(r0, 8).unwrap_or(0) as usize;
    let encryption = read_u16_be(r0, 12).unwrap_or(0);

    let mut encoding = 65001u32;
    let mut first_image_index = pdb.records.len();
    let mut title = String::new();
    let mut authors = Vec::new();
    let mut publisher = None;
    let mut description = None;
    let mut isbn = None;
    let mut language = None;
    let mut cover_offset = None;
    let mut thumb_offset = None;

    if r0.len() >= 132 && &r0[16..20] == b"MOBI" {
        let header_len = read_u32_be(r0, 20).unwrap_or(0) as usize;
        encoding = read_u32_be(r0, 28).unwrap_or(65001);
        let full_name_off = read_u32_be(r0, 84).unwrap_or(0) as usize;
        let full_name_len = read_u32_be(r0, 88).unwrap_or(0) as usize;
        if full_name_off > 0 && full_name_off + full_name_len <= r0.len() {
            title = decode_mobi_str(&r0[full_name_off..full_name_off + full_name_len], encoding);
        }
        let img_idx = read_u32_be(r0, 108).unwrap_or(0) as usize;
        if img_idx > 0 && img_idx < pdb.records.len() {
            first_image_index = img_idx;
        }
        let exth_flags = read_u32_be(r0, 128).unwrap_or(0);
        if (exth_flags & 0x40) != 0 {
            let exth_pos = 16 + header_len;
            if exth_pos + 12 <= r0.len() && &r0[exth_pos..exth_pos + 4] == b"EXTH" {
                let rec_count = read_u32_be(r0, exth_pos + 8).unwrap_or(0) as usize;
                let mut cur = exth_pos + 12;
                for _ in 0..rec_count {
                    if cur + 8 > r0.len() {
                        break;
                    }
                    let r_type = read_u32_be(r0, cur).unwrap_or(0);
                    let r_len = read_u32_be(r0, cur + 4).unwrap_or(0) as usize;
                    if r_len < 8 || cur + r_len > r0.len() {
                        break;
                    }
                    let val = &r0[cur + 8..cur + r_len];
                    match r_type {
                        100 => {
                            let a = decode_mobi_str(val, encoding).trim().to_string();
                            if !a.is_empty() && !authors.contains(&a) {
                                authors.push(a);
                            }
                        }
                        101 => publisher = Some(decode_mobi_str(val, encoding).trim().to_string()),
                        103 => description = Some(strip_html_tags(&decode_mobi_str(val, encoding)).trim().to_string()),
                        104 => isbn = Some(decode_mobi_str(val, encoding).trim().to_string()),
                        201 if val.len() == 4 => {
                            cover_offset = Some(u32::from_be_bytes([val[0], val[1], val[2], val[3]]) as usize);
                        }
                        202 if val.len() == 4 => {
                            thumb_offset = Some(u32::from_be_bytes([val[0], val[1], val[2], val[3]]) as usize);
                        }
                        503 => {
                            let t = decode_mobi_str(val, encoding).trim().to_string();
                            if !t.is_empty() {
                                title = t;
                            }
                        }
                        524 => language = Some(decode_mobi_str(val, encoding).trim().to_string()),
                        _ => {}
                    }
                    cur += r_len;
                }
            }
        }
    }

    if title.trim().is_empty() {
        let pdb_name = pdb.data[..32]
            .split(|&b| b == 0)
            .next()
            .unwrap_or(&[]);
        let n = String::from_utf8_lossy(pdb_name).replace('_', " ").trim().to_string();
        title = if n.is_empty() {
            fallback_title_from_path(path)
        } else {
            n
        };
    }

    Ok(MobiHeader {
        compression,
        text_record_count,
        encryption,
        encoding,
        first_image_index,
        title,
        authors,
        publisher,
        description,
        isbn,
        language,
        cover_offset,
        thumb_offset,
    })
}

fn decode_mobi_str(bytes: &[u8], encoding: u32) -> String {
    match encoding {
        65001 => String::from_utf8_lossy(bytes).into_owned(),
        1251 => encoding_rs::WINDOWS_1251.decode(bytes).0.into_owned(),
        1250 => encoding_rs::WINDOWS_1250.decode(bytes).0.into_owned(),
        1253 => encoding_rs::WINDOWS_1253.decode(bytes).0.into_owned(),
        1254 => encoding_rs::WINDOWS_1254.decode(bytes).0.into_owned(),
        1255 => encoding_rs::WINDOWS_1255.decode(bytes).0.into_owned(),
        1256 => encoding_rs::WINDOWS_1256.decode(bytes).0.into_owned(),
        1257 => encoding_rs::WINDOWS_1257.decode(bytes).0.into_owned(),
        20866 => encoding_rs::KOI8_R.decode(bytes).0.into_owned(),
        _ => encoding_rs::WINDOWS_1252.decode(bytes).0.into_owned(),
    }
}

pub fn palmdoc_decompress(input: &[u8]) -> Vec<u8> {
    const MAX_PALMDOC_OUT: usize = 4 * 1024 * 1024;
    let cap = input.len().saturating_mul(16).clamp(65_536, MAX_PALMDOC_OUT);
    let mut out = Vec::with_capacity(input.len().saturating_mul(2).min(cap));
    let mut i = 0;
    while i < input.len() && out.len() < cap {
        let b = input[i];
        i += 1;
        if b == 0x00 || (0x09..=0x7F).contains(&b) {
            out.push(b);
        } else if (0x01..=0x08).contains(&b) {
            let count = b as usize;
            let end = (i + count).min(input.len());
            let avail = cap.saturating_sub(out.len());
            let take_end = i + (end - i).min(avail);
            out.extend_from_slice(&input[i..take_end]);
            i = end;
        } else if (0x80..=0xBF).contains(&b) {
            if i >= input.len() {
                break;
            }
            let b2 = input[i];
            i += 1;
            let pair = ((b as usize) << 8) | (b2 as usize);
            let dist = (pair >> 3) & 0x07FF;
            let length = (pair & 0x07) + 3;
            if dist == 0 || dist > out.len() {
                continue;
            }
            for _ in 0..length {
                if out.len() >= cap {
                    break;
                }
                let idx = out.len() - dist;
                let byte = out[idx];
                out.push(byte);
            }
        } else {
            out.push(b' ');
            if out.len() < cap {
                out.push(b ^ 0x80);
            }
        }
    }
    out
}

fn image_ext_by_magic(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("png")
    } else if bytes.starts_with(b"GIF8") {
        Some("gif")
    } else if bytes.starts_with(b"RIFF") && bytes.len() > 12 && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

pub fn load_image(path: &Path, id: &str) -> Option<(String, Vec<u8>)> {
    let idx = id.trim_start_matches("img_").parse::<usize>().ok()?;
    let pdb = parse_pdb(path).ok()?;
    let hdr = parse_mobi_header(&pdb, path).ok()?;
    let rec_idx = hdr.first_image_index.checked_add(idx)?;
    let (s, e) = *pdb.records.get(rec_idx)?;
    let slice = &pdb.data[s..e];
    let ext = image_ext_by_magic(slice)?;
    Some((mime_for_path(ext).to_string(), slice.to_vec()))
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let pdb = parse_pdb(path)?;
    let hdr = parse_mobi_header(&pdb, path)?;
    let mut cover_bytes = None;
    let mut cover_ext = None;
    for off in [hdr.cover_offset, hdr.thumb_offset].into_iter().flatten() {
        let rec_idx = hdr.first_image_index + off;
        if let Some(&(s, e)) = pdb.records.get(rec_idx) {
            let slice = &pdb.data[s..e];
            if let Some(ext) = image_ext_by_magic(slice) {
                cover_bytes = Some(slice.to_vec());
                cover_ext = Some(ext.to_string());
                break;
            }
        }
    }
    let words = hdr.text_record_count * 380;
    Ok(ParsedMeta {
        format: "mobi".to_string(),
        title: hdr.title,
        authors: hdr.authors,
        series: None,
        series_index: None,
        language: hdr.language,
        publisher: hdr.publisher,
        isbn: hdr.isbn,
        description: hdr.description,
        genres: Vec::new(),
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes,
        cover_ext,
    })
}

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let pdb = parse_pdb(path)?;
    let hdr = parse_mobi_header(&pdb, path)?;
    if hdr.encryption != 0 {
        return Ok(BookContent {
            book_id: book_id.to_string(),
            format: "mobi".to_string(),
            mode: "reflow".to_string(),
            title: hdr.title,
            authors: hdr.authors,
            chapters: vec![BookChapter {
                index: 0,
                id: "drm".to_string(),
                title: "DRM".to_string(),
                href: "drm".to_string(),
                html: "<div class=\"drm-notice\"><h2>DRM Protected File</h2><p>This MOBI/AZW file is encrypted with DRM and cannot be displayed.</p></div>".to_string(),
                word_count: 10,
            }],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 1,
            word_count: 10,
            drm_protected: true,
            warning: Some("DRM-protected MOBI/AZW file".to_string()),
            raw_url: None,
            description: None,
        });
    }

    let mut raw_bytes = Vec::new();
    let max_rec = hdr.text_record_count.min(pdb.records.len().saturating_sub(1));
    for i in 1..=max_rec {
        let (s, e) = pdb.records[i];
        let slice = &pdb.data[s..e];
        if hdr.compression == 2 {
            raw_bytes.extend_from_slice(&palmdoc_decompress(slice));
        } else if hdr.compression == 1 {
            raw_bytes.extend_from_slice(slice);
        } else {
            return Ok(BookContent {
                book_id: book_id.to_string(),
                format: "mobi".to_string(),
                mode: "reflow".to_string(),
                title: hdr.title,
                authors: hdr.authors,
                chapters: vec![BookChapter {
                    index: 0,
                    id: "huff".to_string(),
                    title: "Unsupported compression".to_string(),
                    href: "huff".to_string(),
                    html: "<div class=\"drm-notice\"><p>HUFF/CDIC MOBI compression is not supported in this build.</p></div>".to_string(),
                    word_count: 10,
                }],
                toc: Vec::new(),
                footnotes: BTreeMap::new(),
                comic_pages: Vec::new(),
                total_pages: 1,
                word_count: 10,
                drm_protected: false,
                warning: Some("Unsupported MOBI HUFF/CDIC compression".to_string()),
                raw_url: None,
                description: None,
            });
        }
    }

    let decoded = decode_mobi_str(&raw_bytes, hdr.encoding);
    let clean = sanitize_html(&decoded);
    // Rewrite recindex images
    static RE_IMG: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_PB: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_H: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_img = RE_IMG.get_or_init(|| Regex::new(r#"(?i)recindex\s*=\s*["']?(\d+)["']?"#).expect("valid img regex"));
    let with_imgs = re_img.replace_all(&clean, |c: &regex::Captures| {
        let n = c[1].parse::<usize>().unwrap_or(1).saturating_sub(1);
        format!(r#"src="/api/book/{book_id}/res/img_{n}""#)
    });

    // Split on pagebreak tags or keep reasonably sized chunks
    let re_pb = RE_PB.get_or_init(|| Regex::new(r"(?i)<mbp:pagebreak\s*/?>").expect("valid pb regex"));
    let parts: Vec<&str> = re_pb.split(&with_imgs).filter(|s| !strip_html_tags(s).trim().is_empty()).collect();
    let re_h = RE_H.get_or_init(|| Regex::new(r"(?is)<h[1-3][^>]*>(.*?)</h[1-3]>").expect("valid h regex"));

    let mut chapters = Vec::new();
    let mut toc = Vec::new();
    let mut total_words = 0usize;

    let raw_parts: Vec<&str> = if parts.is_empty() {
        vec![with_imgs.as_ref()]
    } else {
        parts
    };

    for (_idx, chunk) in raw_parts.into_iter().enumerate() {
        let wc = count_words(&strip_html_tags(chunk));
        if wc == 0 && chapters.len() > 0 {
            continue;
        }
        total_words += wc;
        let title = re_h
            .captures(chunk)
            .and_then(|c| c.get(1))
            .map(|m| strip_html_tags(m.as_str()).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("Section {}", chapters.len() + 1));
        let ci = chapters.len();
        chapters.push(BookChapter {
            index: ci,
            id: format!("mobi-{ci}"),
            title: title.clone(),
            href: format!("mobi-{ci}"),
            html: chunk.to_string(),
            word_count: wc,
        });
        toc.push(TocEntry {
            title,
            chapter_index: ci,
            href: format!("mobi-{ci}"),
            anchor: String::new(),
            level: 0,
        });
    }

    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "mobi".to_string(),
        mode: "reflow".to_string(),
        title: hdr.title,
        authors: hdr.authors,
        chapters,
        toc,
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: estimate_pages(total_words),
        word_count: total_words,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: None,
    })
}
