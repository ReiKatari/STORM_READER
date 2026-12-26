use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use zip::ZipArchive;

use crate::formats::{
    count_words, fallback_title_from_path, read_zip_entry_bytes, resolve_relative_zip_path,
    sanitize_html, strip_html_tags,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

struct OpfData {
    opf_path: String,
    title: Option<String>,
    authors: Vec<String>,
    series: Option<String>,
    series_index: Option<f64>,
    language: Option<String>,
    publisher: Option<String>,
    isbn: Option<String>,
    description: Option<String>,
    genres: Vec<String>,
    manifest: BTreeMap<String, (String, String, String)>, // id -> (href, media_type, properties)
    spine: Vec<String>,
    cover_id: Option<String>,
    ncx_id: Option<String>,
    nav_href: Option<String>,
}

fn find_opf_path(path: &Path) -> Result<String, String> {
    let container = read_zip_entry_bytes(path, "META-INF/container.xml")
        .ok_or_else(|| "EPUB missing META-INF/container.xml".to_string())?;
    let mut reader = Reader::from_reader(container.as_slice());
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(e)) | Ok(Event::Start(e)) => {
                let name = String::from_utf8_lossy(e.local_name().as_ref()).to_string();
                if name == "rootfile" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"full-path" {
                            if let Ok(v) = attr.unescape_value() {
                                return Ok(v.into_owned());
                            }
                        }
                    }
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    Err("EPUB container.xml has no rootfile".to_string())
}

fn parse_opf(path: &Path) -> Result<OpfData, String> {
    let opf_path = find_opf_path(path)?;
    let bytes = read_zip_entry_bytes(path, &opf_path)
        .ok_or_else(|| format!("EPUB missing OPF: {opf_path}"))?;
    let xml = String::from_utf8_lossy(&bytes).into_owned();
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(true);

    let mut data = OpfData {
        opf_path: opf_path.clone(),
        title: None,
        authors: Vec::new(),
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: None,
        genres: Vec::new(),
        manifest: BTreeMap::new(),
        spine: Vec::new(),
        cover_id: None,
        ncx_id: None,
        nav_href: None,
    };

    let mut buf = Vec::new();
    let mut current_tag = String::new();
    let mut current_meta_prop = String::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                current_tag = local.clone();
                if local == "meta" {
                    let mut m_name = String::new();
                    let mut m_content = String::new();
                    let mut m_prop = String::new();
                    for attr in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                        let v = attr.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                        match k.as_str() {
                            "name" => m_name = v,
                            "content" => m_content = v,
                            "property" => m_prop = v,
                            _ => {}
                        }
                    }
                    if m_name == "cover" && !m_content.is_empty() {
                        data.cover_id = Some(m_content);
                    } else if m_name == "calibre:series" && !m_content.is_empty() {
                        data.series = Some(m_content);
                    } else if m_name == "calibre:series_index" {
                        data.series_index = m_content.parse::<f64>().ok();
                    }
                    current_meta_prop = m_prop;
                } else if local == "spine" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"toc" {
                            if let Ok(v) = attr.unescape_value() {
                                data.ncx_id = Some(v.into_owned());
                            }
                        }
                    }
                }
            }
            Ok(Event::Empty(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "item" {
                    let mut id = String::new();
                    let mut href = String::new();
                    let mut media = String::new();
                    let mut props = String::new();
                    for attr in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                        let v = attr.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                        match k.as_str() {
                            "id" => id = v,
                            "href" => href = v,
                            "media-type" => media = v,
                            "properties" => props = v,
                            _ => {}
                        }
                    }
                    if !id.is_empty() && !href.is_empty() {
                        if props.split_whitespace().any(|p| p == "cover-image") {
                            data.cover_id = Some(id.clone());
                        }
                        if props.split_whitespace().any(|p| p == "nav") {
                            data.nav_href = Some(href.clone());
                        }
                        data.manifest.insert(id, (href, media, props));
                    }
                } else if local == "itemref" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"idref" {
                            if let Ok(v) = attr.unescape_value() {
                                data.spine.push(v.into_owned());
                            }
                        }
                    }
                } else if local == "meta" {
                    let mut m_name = String::new();
                    let mut m_content = String::new();
                    for attr in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                        let v = attr.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                        match k.as_str() {
                            "name" => m_name = v,
                            "content" => m_content = v,
                            _ => {}
                        }
                    }
                    if m_name == "cover" && !m_content.is_empty() {
                        data.cover_id = Some(m_content);
                    } else if m_name == "calibre:series" && !m_content.is_empty() {
                        data.series = Some(m_content);
                    } else if m_name == "calibre:series_index" {
                        data.series_index = m_content.parse::<f64>().ok();
                    }
                }
            }
            Ok(Event::Text(e)) => {
                let text = e.unescape().map(|x| x.trim().to_string()).unwrap_or_default();
                if text.is_empty() {
                    continue;
                }
                match current_tag.as_str() {
                    "title" if data.title.is_none() => data.title = Some(text),
                    "creator" => {
                        if !data.authors.contains(&text) {
                            data.authors.push(text);
                        }
                    }
                    "language" if data.language.is_none() => data.language = Some(text),
                    "publisher" if data.publisher.is_none() => data.publisher = Some(text),
                    "identifier" if data.isbn.is_none() && (text.contains("978") || text.contains("979") || text.len() == 10) => {
                        data.isbn = Some(text);
                    }
                    "description" if data.description.is_none() => {
                        data.description = Some(strip_html_tags(&text).trim().to_string());
                    }
                    "subject" => {
                        if data.genres.len() < 8 && !data.genres.contains(&text) {
                            data.genres.push(text);
                        }
                    }
                    "meta" => {
                        if current_meta_prop == "belongs-to-collection" && data.series.is_none() {
                            data.series = Some(text);
                        } else if current_meta_prop == "group-position" && data.series_index.is_none() {
                            data.series_index = text.parse::<f64>().ok();
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::End(_)) => {
                current_tag.clear();
                current_meta_prop.clear();
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    Ok(data)
}

fn find_cover_bytes(path: &Path, opf: &OpfData) -> (Option<Vec<u8>>, Option<String>) {
    if let Some(ref cid) = opf.cover_id {
        if let Some((href, media, _)) = opf.manifest.get(cid) {
            let full = resolve_relative_zip_path(&opf.opf_path, href);
            if media.starts_with("image/") {
                if let Some(bytes) = read_zip_entry_bytes(path, &full) {
                    return (Some(bytes), Some(full));
                }
            }
        }
    }
    // Fallback: look for image named *cover*
    for (href, media, _) in opf.manifest.values() {
        if media.starts_with("image/") && href.to_ascii_lowercase().contains("cover") {
            let full = resolve_relative_zip_path(&opf.opf_path, href);
            if let Some(bytes) = read_zip_entry_bytes(path, &full) {
                return (Some(bytes), Some(full));
            }
        }
    }
    (None, None)
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let opf = parse_opf(path)?;
    let (cover_bytes, cover_ext) = find_cover_bytes(path, &opf);

    // Quick word count estimate across spine items without full HTML rewrite
    let mut words = 0usize;
    if let Ok(file) = fs::File::open(path) {
        if let Ok(mut za) = ZipArchive::new(file) {
            for idref in &opf.spine {
                if let Some((href, _, _)) = opf.manifest.get(idref) {
                    let full = resolve_relative_zip_path(&opf.opf_path, href);
                    if let Ok(entry) = za.by_name(&full) {
                        if let Some(buf) = crate::formats::read_bounded(entry, crate::formats::MAX_ZIP_ENTRY_BYTES) {
                            let s = String::from_utf8_lossy(&buf);
                            words += count_words(&strip_html_tags(&s));
                        }
                    }
                }
            }
        }
    }

    Ok(ParsedMeta {
        format: "epub".to_string(),
        title: opf.title.filter(|t| !t.is_empty()).unwrap_or_else(|| fallback_title_from_path(path)),
        authors: opf.authors,
        series: opf.series,
        series_index: opf.series_index,
        language: opf.language,
        publisher: opf.publisher,
        isbn: opf.isbn,
        description: opf.description,
        genres: opf.genres,
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes,
        cover_ext,
    })
}

fn parse_ncx_toc(path: &Path, opf: &OpfData) -> Vec<(String, String, usize)> {
    let ncx_href = opf
        .ncx_id
        .as_ref()
        .and_then(|id| opf.manifest.get(id))
        .map(|(h, _, _)| h.clone())
        .or_else(|| {
            opf.manifest
                .values()
                .find(|(_, m, _)| m == "application/x-dtbncx+xml")
                .map(|(h, _, _)| h.clone())
        });
    let Some(href) = ncx_href else {
        return Vec::new();
    };
    let full = resolve_relative_zip_path(&opf.opf_path, &href);
    let Some(bytes) = read_zip_entry_bytes(path, &full) else {
        return Vec::new();
    };
    let xml = String::from_utf8_lossy(&bytes);
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    let mut depth = 0usize;
    let mut in_text = false;
    let mut cur_label = String::new();
    let mut entries = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let name = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if name == "navpoint" {
                    depth += 1;
                } else if name == "text" {
                    in_text = true;
                } else if name == "content" {
                    for a in e.attributes().flatten() {
                        if a.key.as_ref() == b"src" {
                            if let Ok(src) = a.unescape_value() {
                                if !cur_label.is_empty() {
                                    let resolved = resolve_relative_zip_path(&full, &src);
                                    let anchor = src.split('#').nth(1).unwrap_or("").to_string();
                                    let full_ref = if anchor.is_empty() {
                                        resolved
                                    } else {
                                        format!("{resolved}#{anchor}")
                                    };
                                    entries.push((cur_label.clone(), full_ref, depth.saturating_sub(1)));
                                    cur_label.clear();
                                }
                            }
                        }
                    }
                }
            }
            Ok(Event::Empty(e)) => {
                let name = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if name == "content" {
                    for a in e.attributes().flatten() {
                        if a.key.as_ref() == b"src" {
                            if let Ok(src) = a.unescape_value() {
                                if !cur_label.is_empty() {
                                    let resolved = resolve_relative_zip_path(&full, &src);
                                    let anchor = src.split('#').nth(1).unwrap_or("").to_string();
                                    let full_ref = if anchor.is_empty() {
                                        resolved
                                    } else {
                                        format!("{resolved}#{anchor}")
                                    };
                                    entries.push((cur_label.clone(), full_ref, depth.saturating_sub(1)));
                                    cur_label.clear();
                                }
                            }
                        }
                    }
                }
            }
            Ok(Event::Text(e)) if in_text => {
                if let Ok(t) = e.unescape() {
                    let trimmed = t.trim();
                    if !trimmed.is_empty() {
                        cur_label = trimmed.to_string();
                    }
                }
            }
            Ok(Event::End(e)) => {
                let name = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if name == "navpoint" {
                    depth = depth.saturating_sub(1);
                } else if name == "text" {
                    in_text = false;
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    entries
}

fn parse_nav_toc(path: &Path, opf: &OpfData) -> Vec<(String, String, usize)> {
    let nav_href = opf.nav_href.clone().or_else(|| {
        opf.manifest
            .values()
            .find(|(h, m, _)| {
                m.contains("html")
                    && (h.to_ascii_lowercase().ends_with("nav.xhtml")
                        || h.to_ascii_lowercase().ends_with("/nav.xhtml"))
            })
            .map(|(h, _, _)| h.clone())
    });
    let Some(href) = nav_href else {
        return Vec::new();
    };
    let full = resolve_relative_zip_path(&opf.opf_path, &href);
    let Some(bytes) = read_zip_entry_bytes(path, &full) else {
        return Vec::new();
    };
    let raw = String::from_utf8_lossy(&bytes);

    static RE_NAV_TOC: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_NAV_ANY: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_NAV_TOK: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_nav_toc = RE_NAV_TOC.get_or_init(|| {
        Regex::new(r#"(?is)<nav\b[^>]*(?:epub:type|role)\s*=\s*["'][^"']*\btoc\b[^"']*["'][^>]*>(.*?)</nav>"#)
            .expect("valid nav toc regex")
    });
    let re_nav_any = RE_NAV_ANY.get_or_init(|| {
        Regex::new(r"(?is)<nav\b[^>]*>(.*?)</nav>").expect("valid nav any regex")
    });
    let nav_inner = re_nav_toc
        .captures(&raw)
        .or_else(|| re_nav_any.captures(&raw))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str())
        .unwrap_or(&raw);

    let re_tok = RE_NAV_TOK.get_or_init(|| {
        Regex::new(r#"(?is)<(/?)ol\b[^>]*>|<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>"#)
            .expect("valid nav token regex")
    });

    let mut depth = 0usize;
    let mut entries = Vec::new();
    for cap in re_tok.captures_iter(nav_inner) {
        if let Some(ol_close) = cap.get(1) {
            if ol_close.as_str().is_empty() {
                depth += 1;
            } else {
                depth = depth.saturating_sub(1);
            }
            continue;
        }
        if let (Some(href_m), Some(label_m)) = (cap.get(2), cap.get(3)) {
            let label = strip_html_tags(label_m.as_str())
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            let src = href_m.as_str().trim();
            if label.is_empty() || src.is_empty() {
                continue;
            }
            let (file_part, anchor) = match src.split_once('#') {
                Some((f, a)) => (f, a),
                None => (src, ""),
            };
            let resolved = resolve_relative_zip_path(&full, file_part);
            let full_ref = if anchor.is_empty() {
                resolved
            } else {
                format!("{resolved}#{anchor}")
            };
            entries.push((label, full_ref, depth.saturating_sub(1)));
        }
    }
    entries
}

fn extract_head_title(raw: &str) -> Option<String> {
    static RE_TITLE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_title = RE_TITLE.get_or_init(|| {
        Regex::new(r"(?is)<title[^>]*>(.*?)</title>").expect("valid head title regex")
    });
    re_title
        .captures(raw)
        .and_then(|c| c.get(1))
        .map(|m| {
            strip_html_tags(m.as_str())
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|s| !s.is_empty())
}

fn is_explicit_frontmatter_head_title(s: &str) -> bool {
    let tl = s.trim().trim_end_matches(':').trim().to_lowercase();
    matches!(
        tl.as_str(),
        "обложка" | "cover" | "аннотация" | "annotation" | "титульный лист" | "титул"
            | "title page" | "titlepage" | "о книге" | "синопсис" | "synopsis"
    )
}

fn extract_body_html(raw: &str) -> String {
    static RE_BODY: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_body = RE_BODY.get_or_init(|| Regex::new(r"(?is)<body[^>]*>(.*)</body>").expect("valid body regex"));
    if let Some(cap) = re_body.captures(raw) {
        cap.get(1).map(|m| m.as_str()).unwrap_or(raw).to_string()
    } else {
        raw.to_string()
    }
}

fn rewrite_epub_urls(html: &str, book_id: &str, chapter_path: &str) -> String {
    static RE_ATTR: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_HREF: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_attr = RE_ATTR.get_or_init(|| Regex::new(r#"(?i)(src|xlink:href)\s*=\s*["']([^"']+)["']"#).expect("valid attr regex"));
    let rewritten = re_attr.replace_all(html, |caps: &regex::Captures| {
        let attr = &caps[1];
        let val = caps[2].trim();
        if val.starts_with("http://")
            || val.starts_with("https://")
            || val.starts_with("data:")
            || val.starts_with('#')
            || val.starts_with("/api/")
        {
            return caps[0].to_string();
        }
        let resolved = resolve_relative_zip_path(chapter_path, val);
        format!(r#"{attr}="/api/book/{book_id}/res/{resolved}""#)
    });
    // Rewrite internal SVG <image href="..."> or <img src> handled above
    let re_href = RE_HREF.get_or_init(|| Regex::new(r#"(?i)\bhref\s*=\s*["']([^"']+)["']"#).expect("valid href regex"));
    re_href
        .replace_all(&rewritten, |caps: &regex::Captures| {
            let val = caps[1].trim();
            if val.starts_with("http://")
                || val.starts_with("https://")
                || val.starts_with("mailto:")
                || val.starts_with("data:")
                || val.starts_with('#')
                || val.starts_with("/api/")
            {
                return caps[0].to_string();
            }
            let (file_part, anchor) = match val.split_once('#') {
                Some((f, a)) => (f, Some(a)),
                None => (val, None),
            };
            let resolved = resolve_relative_zip_path(chapter_path, file_part);
            let target = match anchor {
                Some(a) => format!("{resolved}#{a}"),
                None => resolved,
            };
            format!(r##"href="#" data-epub-href="{target}""##)
        })
        .into_owned()
}

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let opf = parse_opf(path)?;
    let nav_entries = parse_nav_toc(path, &opf);
    let ncx_entries = parse_ncx_toc(path, &opf);
    let toc_entries = if !nav_entries.is_empty() && (nav_entries.len() >= ncx_entries.len() || ncx_entries.len() <= 1) {
        nav_entries
    } else {
        ncx_entries
    };
    let opf_title_norm = opf
        .title
        .as_deref()
        .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase())
        .unwrap_or_default();

    let mut chapters = Vec::new();
    let mut href_to_idx: BTreeMap<String, usize> = BTreeMap::new();
    let mut total_words = 0usize;

    for (idx, idref) in opf.spine.iter().enumerate() {
        let Some((href, _, _)) = opf.manifest.get(idref) else {
            continue;
        };
        let full = resolve_relative_zip_path(&opf.opf_path, href);
        let Some(bytes) = read_zip_entry_bytes(path, &full) else {
            continue;
        };
        let raw = String::from_utf8_lossy(&bytes).into_owned();
        let body = extract_body_html(&raw);
        let clean = sanitize_html(&body);
        let html = rewrite_epub_urls(&clean, book_id, &full);
        let wc = count_words(&strip_html_tags(&html));
        total_words += wc;

        let chapter_idx = chapters.len();
        href_to_idx.insert(full.clone(), chapter_idx);
        href_to_idx.insert(full.to_ascii_lowercase(), chapter_idx);

        // Guess chapter title from first h1/h2/h3, <head><title>, or fallback
        static RE_H: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
        let re_h = RE_H.get_or_init(|| Regex::new(r"(?is)<h[1-3][^>]*>(.*?)</h[1-3]>").expect("valid h regex"));
        let head_title = extract_head_title(&raw);
        let heading_title = re_h
            .captures(&html)
            .and_then(|c| c.get(1))
            .map(|m| {
                strip_html_tags(m.as_str())
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .filter(|s| !s.is_empty());
        let title = match (&heading_title, &head_title) {
            (Some(ht), Some(head_t))
                if is_explicit_frontmatter_head_title(head_t)
                    && !opf_title_norm.is_empty()
                    && ht.to_lowercase() == opf_title_norm =>
            {
                head_t.clone()
            }
            (Some(ht), _) => ht.clone(),
            (None, Some(head_t)) => head_t.clone(),
            (None, None) => format!("Chapter {}", idx + 1),
        };

        chapters.push(BookChapter {
            index: chapter_idx,
            id: idref.clone(),
            title,
            href: full,
            html,
            word_count: wc,
        });
    }

    // Build TOC from EPUB 3 nav.xhtml or NCX if present, updating chapter titles when matched
    let mut toc = Vec::new();
    for (label, target, level) in toc_entries {
        let (file_part, anchor) = match target.split_once('#') {
            Some((f, a)) => (f, a.to_string()),
            None => (target.as_str(), String::new()),
        };
        if let Some(&ch_idx) = href_to_idx
            .get(file_part)
            .or_else(|| href_to_idx.get(&file_part.to_ascii_lowercase()))
        {
            if anchor.is_empty() && level == 0 {
                chapters[ch_idx].title = label.clone();
            }
            toc.push(TocEntry {
                title: label,
                chapter_index: ch_idx,
                href: file_part.to_string(),
                anchor,
                level,
            });
        }
    }
    if toc.is_empty() {
        for ch in &chapters {
            toc.push(TocEntry {
                title: ch.title.clone(),
                chapter_index: ch.index,
                href: ch.href.clone(),
                anchor: String::new(),
                level: 0,
            });
        }
    }

    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "epub".to_string(),
        mode: "reflow".to_string(),
        title: opf.title.unwrap_or_else(|| fallback_title_from_path(path)),
        authors: opf.authors,
        chapters,
        toc,
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: estimate_pages(total_words),
        word_count: total_words,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: opf.description,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn epub3_nav_and_head_title_label_cover_and_annotation_when_ncx_incomplete() {
        let tmp = std::env::temp_dir().join(format!(
            "storm_reader_epub3_nav_test_{}.epub",
            std::process::id()
        ));
        {
            let file = fs::File::create(&tmp).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Обратная пирамида</dc:title>
    <dc:creator>Автор</dc:creator>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>
    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter01" href="chapter01.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover"/>
    <itemref idref="title"/>
    <itemref idref="chapter01"/>
  </spine>
</package>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/toc.ncx", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><ncx><navMap><navPoint id="n1"><navLabel><text>Глава 1. Начало</text></navLabel><content src="chapter01.xhtml"/></navPoint></navMap></ncx>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/nav.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><nav epub:type="toc"><ol><li><a href="cover.xhtml">Обложка</a></li><li><a href="title.xhtml">Аннотация</a></li><li><a href="chapter01.xhtml">Глава 1. Начало</a></li></ol></nav></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/cover.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><head><title>Обложка</title></head><body><div class="cover-container"><img class="cover" src="cover.jpg"/></div></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/title.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><head><title>Аннотация</title></head><body><section epub:type="titlepage"><h1>Обратная пирамида</h1><p class="book-annotation">Подробная аннотация книги для проверки корректного заголовка и извлечения.</p></section></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/chapter01.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><head><title>Глава 1. Начало</title></head><body><h2>Глава 1. Начало</h2><p>Первый абзац истории.</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.finish().unwrap();
        }

        let content = load_content("test-epub3", &tmp).unwrap();
        let _ = fs::remove_file(&tmp);

        assert_eq!(content.chapters.len(), 3);
        assert_eq!(content.chapters[0].title, "Обложка");
        assert_eq!(content.chapters[1].title, "Аннотация");
        assert_eq!(content.chapters[2].title, "Глава 1. Начало");
        assert_eq!(content.toc.len(), 3);
    }
}
