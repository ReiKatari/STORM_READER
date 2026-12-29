use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use zip::ZipArchive;

use crate::formats::{
    count_words, fallback_title_from_path, html_escape, html_has_visible_content,
    read_zip_entry_bytes, resolve_relative_zip_path, sanitize_html, strip_html_tags,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};
use crate::selfpub_meta;

struct SpineItem {
    idref: String,
    linear: bool,
}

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
    age_rating: Option<u8>,
    manifest: BTreeMap<String, (String, String, String)>, // id -> (href, media_type, properties)
    spine: Vec<SpineItem>,
    cover_id: Option<String>,
    ncx_id: Option<String>,
    nav_href: Option<String>,
}

fn update_max_age(slot: &mut Option<u8>, candidate: Option<u8>) {
    if let Some(a) = candidate {
        *slot = Some(slot.map_or(a, |prev| prev.max(a)));
    }
}

fn is_ignored_opf_meta_key(key_low: &str) -> bool {
    matches!(
        key_low,
        "cover"
            | "calibre:series_index"
            | "calibre:timestamp"
            | "calibre:rating"
            | "dcterms:modified"
            | "generator"
            | "sigil version"
    ) || key_low.contains("date")
        || key_low.contains("timestamp")
        || key_low.contains("uuid")
        || key_low.contains("isbn")
}

fn is_explicit_age_opf_meta_key(key_low: &str) -> bool {
    key_low == "age"
        || key_low.contains("age_rating")
        || key_low.contains("age-rating")
        || key_low.contains("agerating")
        || key_low.contains("age_restriction")
        || key_low.contains("age-restriction")
        || key_low.contains("typicalagerange")
        || key_low.contains("target_age")
        || key_low.contains("rars")
}

fn extract_opf_meta_age(m_name: &str, m_prop: &str, value: &str) -> Option<u8> {
    let key_low = if !m_name.trim().is_empty() {
        m_name.trim().to_ascii_lowercase()
    } else {
        m_prop.trim().to_ascii_lowercase()
    };
    if is_ignored_opf_meta_key(&key_low) {
        return None;
    }
    if let Some(a) = selfpub_meta::extract_explicit_age_marker(value) {
        return Some(a);
    }
    if is_explicit_age_opf_meta_key(&key_low) {
        return selfpub_meta::extract_age_from_dedicated_field(value);
    }
    None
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
        age_rating: None,
        manifest: BTreeMap::new(),
        spine: Vec::new(),
        cover_id: None,
        ncx_id: None,
        nav_href: None,
    };

    let mut buf = Vec::new();
    let mut current_tag = String::new();
    let mut current_meta_prop = String::new();
    let mut current_meta_name = String::new();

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
                    } else if !m_content.is_empty() {
                        update_max_age(
                            &mut data.age_rating,
                            extract_opf_meta_age(&m_name, &m_prop, &m_content),
                        );
                    }
                    current_meta_prop = m_prop;
                    current_meta_name = m_name;
                } else if local == "spine" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"toc" {
                            if let Ok(v) = attr.unescape_value() {
                                data.ncx_id = Some(v.into_owned());
                            }
                        }
                    }
                } else if local == "item" {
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
                    let mut idref = String::new();
                    let mut linear = true;
                    for attr in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                        if let Ok(v) = attr.unescape_value() {
                            if k == "idref" {
                                idref = v.into_owned();
                            } else if k == "linear" && v.trim().eq_ignore_ascii_case("no") {
                                linear = false;
                            }
                        }
                    }
                    if !idref.is_empty() {
                        data.spine.push(SpineItem { idref, linear });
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
                    let mut idref = String::new();
                    let mut linear = true;
                    for attr in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                        if let Ok(v) = attr.unescape_value() {
                            if k == "idref" {
                                idref = v.into_owned();
                            } else if k == "linear" && v.trim().eq_ignore_ascii_case("no") {
                                linear = false;
                            }
                        }
                    }
                    if !idref.is_empty() {
                        data.spine.push(SpineItem { idref, linear });
                    }
                } else if local == "meta" {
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
                    } else if !m_content.is_empty() {
                        update_max_age(
                            &mut data.age_rating,
                            extract_opf_meta_age(&m_name, &m_prop, &m_content),
                        );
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
                    "description" => {
                        let clean_desc = strip_html_tags(&text).trim().to_string();
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&clean_desc),
                        );
                        if data.description.is_none() && !clean_desc.is_empty() {
                            data.description = Some(clean_desc);
                        }
                    }
                    "rights" => {
                        let clean_rights = strip_html_tags(&text);
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&clean_rights),
                        );
                    }
                    "subject" => {
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&text),
                        );
                        if data.genres.len() < 8 && !data.genres.contains(&text) {
                            data.genres.push(text);
                        }
                    }
                    "meta" => {
                        if current_meta_prop == "belongs-to-collection" && data.series.is_none() {
                            data.series = Some(text);
                        } else if current_meta_prop == "group-position" && data.series_index.is_none() {
                            data.series_index = text.parse::<f64>().ok();
                        } else {
                            update_max_age(
                                &mut data.age_rating,
                                extract_opf_meta_age(&current_meta_name, &current_meta_prop, &text),
                            );
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::CData(e)) => {
                let text = String::from_utf8_lossy(e.as_ref()).trim().to_string();
                if text.is_empty() {
                    continue;
                }
                match current_tag.as_str() {
                    "description" => {
                        let clean_desc = strip_html_tags(&text).trim().to_string();
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&clean_desc),
                        );
                        if data.description.is_none() && !clean_desc.is_empty() {
                            data.description = Some(clean_desc);
                        }
                    }
                    "rights" => {
                        let clean_rights = strip_html_tags(&text);
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&clean_rights),
                        );
                    }
                    "subject" => {
                        update_max_age(
                            &mut data.age_rating,
                            selfpub_meta::extract_explicit_age_marker(&text),
                        );
                        if data.genres.len() < 8 && !data.genres.contains(&text) {
                            data.genres.push(text);
                        }
                    }
                    "meta" => {
                        update_max_age(
                            &mut data.age_rating,
                            extract_opf_meta_age(&current_meta_name, &current_meta_prop, &text),
                        );
                    }
                    _ => {}
                }
            }
            Ok(Event::End(_)) => {
                current_tag.clear();
                current_meta_prop.clear();
                current_meta_name.clear();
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

pub fn extract_opf_age_rating(path: &Path) -> Option<u8> {
    parse_opf(path).ok().and_then(|opf| opf.age_rating)
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let opf = parse_opf(path)?;
    let (cover_bytes, cover_ext) = find_cover_bytes(path, &opf);

    // Quick word count estimate across spine items without full HTML rewrite
    let mut words = 0usize;
    if let Ok(file) = fs::File::open(path) {
        if let Ok(mut za) = ZipArchive::new(file) {
            for item in &opf.spine {
                if let Some((href, _, _)) = opf.manifest.get(&item.idref) {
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

    let mut genres = opf.genres;
    if let Some(age) = opf.age_rating {
        let existing_max = genres
            .iter()
            .filter_map(|g| selfpub_meta::extract_explicit_age_marker(g))
            .max();
        if existing_max.map_or(true, |m| m < age) {
            let marker = format!("{age}+");
            if !genres.contains(&marker) {
                genres.push(marker);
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
        genres,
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

fn is_external_or_special_url(val: &str, include_mailto: bool) -> bool {
    let lower = val.to_ascii_lowercase();
    val.is_empty()
        || lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("//")
        || lower.starts_with("data:")
        || lower.starts_with('#')
        || lower.starts_with("/api/")
        || lower.starts_with("javascript:")
        || lower.starts_with("vbscript:")
        || lower.starts_with("livescript:")
        || (include_mailto && (lower.starts_with("mailto:") || lower.starts_with("tel:")))
}

fn rewrite_epub_urls(html: &str, book_id: &str, chapter_path: &str) -> String {
    static RE_IMG_TAG: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_IMG_HREF: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_ATTR: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_HREF: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();

    let re_img_tag = RE_IMG_TAG.get_or_init(|| {
        Regex::new(r"(?is)<(?:[a-z0-9_-]+:)?image\b[^>]*>").expect("valid svg image tag regex")
    });
    let re_img_href = RE_IMG_HREF.get_or_init(|| {
        Regex::new(r#"(?i)(^|[\s/])(xlink:href|href)\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid svg image href regex")
    });
    let re_attr = RE_ATTR.get_or_init(|| {
        Regex::new(r#"(?i)(^|[\s/])(src|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid attr regex")
    });
    let re_href = RE_HREF.get_or_init(|| {
        Regex::new(r#"(?i)(^|[\s/])href\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid href regex")
    });

    // 1. Rewrite SVG2 <image href="..."> and SVG1 <image xlink:href="..."> without touching <a href>
    let after_svg_img = re_img_tag.replace_all(html, |tag_caps: &regex::Captures| {
        let tag = &tag_caps[0];
        re_img_href
            .replace_all(tag, |caps: &regex::Captures| {
                let lead = &caps[1];
                let attr = &caps[2];
                let val = caps
                    .get(3)
                    .or_else(|| caps.get(4))
                    .map(|m| m.as_str())
                    .unwrap_or("")
                    .trim();
                if is_external_or_special_url(val, false) {
                    return caps[0].to_string();
                }
                let resolved = resolve_relative_zip_path(chapter_path, val);
                format!(
                    r#"{lead}{attr}="/api/book/{book_id}/res/{}""#,
                    html_escape(&resolved)
                )
            })
            .into_owned()
    });

    // 2. Rewrite remaining src and xlink:href attributes
    let rewritten = re_attr.replace_all(&after_svg_img, |caps: &regex::Captures| {
        let lead = &caps[1];
        let attr = &caps[2];
        let val = caps
            .get(3)
            .or_else(|| caps.get(4))
            .map(|m| m.as_str())
            .unwrap_or("")
            .trim();
        if is_external_or_special_url(val, false) {
            return caps[0].to_string();
        }
        let resolved = resolve_relative_zip_path(chapter_path, val);
        format!(
            r#"{lead}{attr}="/api/book/{book_id}/res/{}""#,
            html_escape(&resolved)
        )
    });

    // 3. Rewrite internal document links (<a href="...">); <image href="/api/..."> is already skipped
    re_href
        .replace_all(&rewritten, |caps: &regex::Captures| {
            let lead = &caps[1];
            let val = caps
                .get(2)
                .or_else(|| caps.get(3))
                .map(|m| m.as_str())
                .unwrap_or("")
                .trim();
            if is_external_or_special_url(val, true) {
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
            format!(r##"{lead}href="#" data-epub-href="{}""##, html_escape(&target))
        })
        .into_owned()
}

fn is_frontmatter_cover_or_annotation(idref: &str, href: &str) -> bool {
    let id_l = idref.to_ascii_lowercase();
    let href_l = href.to_ascii_lowercase();
    let stem = href_l
        .rsplit('/')
        .next()
        .unwrap_or(&href_l)
        .split('.')
        .next()
        .unwrap_or("");
    let has_kw = |s: &str| {
        s.contains("cover")
            || s.contains("oblozhka")
            || s.contains("annot")
            || s.contains("synopsis")
            || s.contains("titlepage")
            || s.contains("title-page")
            || s.contains("title_page")
    };
    has_kw(&id_l) || has_kw(&href_l) || id_l == "title" || stem == "title"
}

fn prefers_russian_labels(opf: &OpfData) -> bool {
    if let Some(ref lang) = opf.language {
        let l = lang.trim().to_ascii_lowercase();
        if l == "ru" || l.starts_with("ru-") || l.starts_with("ru_") || l == "rus" {
            return true;
        }
    }
    if let Some(ref title) = opf.title {
        if title.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c)) {
            return true;
        }
    }
    false
}

fn is_cover_only_chapter(
    idref: &str,
    href: &str,
    html: &str,
    wc: usize,
    chapter_idx: usize,
) -> bool {
    if wc > 0 || !html.to_ascii_lowercase().contains("<img") {
        return false;
    }
    chapter_idx == 0
        || idref.to_ascii_lowercase().contains("cover")
        || href.to_ascii_lowercase().contains("cover")
        || html.contains("epub-cover-img")
}

fn is_generic_or_filename_title(s: &str, opf_title_norm: &str) -> bool {
    let t = s.trim();
    let tl = t.to_lowercase();
    t.is_empty()
        || tl == "untitled"
        || tl == "unknown"
        || tl == "coverpage"
        || tl.ends_with(".xhtml")
        || tl.ends_with(".html")
        || tl.ends_with(".htm")
        || (!opf_title_norm.is_empty() && tl == opf_title_norm)
}

fn resolve_raw_toc_entries(
    raw: Vec<(String, String, usize)>,
    href_to_idx: &BTreeMap<String, usize>,
) -> Vec<TocEntry> {
    let mut out = Vec::new();
    for (label, target, level) in raw {
        let (file_part, anchor) = match target.split_once('#') {
            Some((f, a)) => (f, a.to_string()),
            None => (target.as_str(), String::new()),
        };
        if let Some(&ch_idx) = href_to_idx
            .get(file_part)
            .or_else(|| href_to_idx.get(&file_part.to_ascii_lowercase()))
        {
            out.push(TocEntry {
                title: label,
                chapter_index: ch_idx,
                href: file_part.to_string(),
                anchor,
                level,
            });
        }
    }
    out
}

fn normalize_toc_label(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn merge_nav_and_ncx_toc(nav_toc: Vec<TocEntry>, ncx_toc: Vec<TocEntry>) -> Vec<TocEntry> {
    if nav_toc.is_empty() {
        return ncx_toc;
    }
    if ncx_toc.is_empty() {
        return nav_toc;
    }
    let (mut merged, supplement, supplement_is_nav) = if ncx_toc.len() > nav_toc.len() {
        (ncx_toc, nav_toc, true)
    } else {
        (nav_toc, ncx_toc, false)
    };
    for cand in supplement {
        let cand_label_norm = normalize_toc_label(&cand.title);
        if let Some(existing) = merged.iter_mut().find(|e| {
            e.chapter_index == cand.chapter_index
                && (e.anchor.eq_ignore_ascii_case(&cand.anchor)
                    || normalize_toc_label(&e.title) == cand_label_norm)
        }) {
            if supplement_is_nav
                && !cand.title.trim().is_empty()
                && existing.anchor.eq_ignore_ascii_case(&cand.anchor)
            {
                existing.title = cand.title;
            }
            continue;
        }
        let insert_pos = if cand.anchor.is_empty() {
            merged
                .iter()
                .position(|e| e.chapter_index >= cand.chapter_index)
                .unwrap_or(merged.len())
        } else {
            merged
                .iter()
                .position(|e| e.chapter_index > cand.chapter_index)
                .unwrap_or(merged.len())
        };
        merged.insert(insert_pos, cand);
    }
    merged
}

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let opf = parse_opf(path)?;
    let nav_entries = parse_nav_toc(path, &opf);
    let ncx_entries = parse_ncx_toc(path, &opf);
    let opf_title_norm = opf
        .title
        .as_deref()
        .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase())
        .unwrap_or_default();
    let ru_labels = prefers_russian_labels(&opf);
    let has_linear = opf.spine.iter().any(|item| item.linear);

    let mut chapters = Vec::new();
    let mut href_to_idx: BTreeMap<String, usize> = BTreeMap::new();
    let mut total_words = 0usize;

    let mut primary_spine: Vec<&SpineItem> = Vec::new();
    let mut deferred_nonlinear: Vec<&SpineItem> = Vec::new();
    for item in &opf.spine {
        let Some((href, _, _)) = opf.manifest.get(&item.idref) else {
            continue;
        };
        if item.linear || !has_linear || is_frontmatter_cover_or_annotation(&item.idref, href) {
            primary_spine.push(item);
        } else {
            deferred_nonlinear.push(item);
        }
    }

    static RE_H: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_h =
        RE_H.get_or_init(|| Regex::new(r"(?is)<h[1-3][^>]*>(.*?)</h[1-3]>").expect("valid h regex"));

    let mut process_spine = |items: &[&SpineItem]| {
        for item in items {
            let Some((href, _, _)) = opf.manifest.get(&item.idref) else {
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
            if !html_has_visible_content(&html) {
                continue;
            }
            let wc = count_words(&strip_html_tags(&html));
            total_words += wc;

            let chapter_idx = chapters.len();
            href_to_idx.insert(full.clone(), chapter_idx);
            href_to_idx.insert(full.to_ascii_lowercase(), chapter_idx);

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

            let title = if heading_title.is_none()
                && is_cover_only_chapter(&item.idref, &full, &html, wc, chapter_idx)
            {
                let default_cover = if ru_labels { "Обложка" } else { "Cover" };
                match &head_title {
                    Some(ht) if !is_generic_or_filename_title(ht, &opf_title_norm) => {
                        if ht.eq_ignore_ascii_case("cover") {
                            default_cover.to_string()
                        } else {
                            ht.clone()
                        }
                    }
                    _ => default_cover.to_string(),
                }
            } else {
                match (&heading_title, &head_title) {
                    (Some(ht), Some(head_t))
                        if is_explicit_frontmatter_head_title(head_t)
                            && !opf_title_norm.is_empty()
                            && ht.to_lowercase() == opf_title_norm =>
                    {
                        head_t.clone()
                    }
                    (Some(ht), _) => ht.clone(),
                    (None, Some(head_t))
                        if !is_generic_or_filename_title(head_t, &opf_title_norm)
                            || (!is_frontmatter_cover_or_annotation(&item.idref, &full)
                                && wc >= 25
                                && !opf_title_norm.is_empty()
                                && head_t.trim().to_lowercase() == opf_title_norm) =>
                    {
                        head_t.clone()
                    }
                    _ => format!("Chapter {}", chapter_idx + 1),
                }
            };

            chapters.push(BookChapter {
                index: chapter_idx,
                id: item.idref.clone(),
                title,
                href: full,
                html,
                word_count: wc,
            });
        }
        chapters.len()
    };

    let loaded = process_spine(&primary_spine);
    if loaded == 0 && !deferred_nonlinear.is_empty() {
        let _ = process_spine(&deferred_nonlinear);
    }

    // Merge EPUB 3 nav.xhtml and NCX TOC entries cleanly against kept chapters
    let nav_toc = resolve_raw_toc_entries(nav_entries, &href_to_idx);
    let ncx_toc = resolve_raw_toc_entries(ncx_entries, &href_to_idx);
    let mut toc = merge_nav_and_ncx_toc(nav_toc, ncx_toc);

    let mut titled_from_toc = vec![false; chapters.len()];
    for entry in &toc {
        if entry.anchor.is_empty() && entry.level == 0 && !titled_from_toc[entry.chapter_index] {
            chapters[entry.chapter_index].title = entry.title.clone();
            titled_from_toc[entry.chapter_index] = true;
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

    #[test]
    fn svg_image_xlink_and_svg2_href_survive_rewrite_and_sanitize() {
        let raw = r#"<svg viewBox="0 0 600 900"><image xlink:href="cover.jpg"/></svg><svg><image href="images/cover.png"/><image href='images/cover2.png'/></svg><a href="ch2.xhtml#sec1">Next</a>"#;

        // Order 1: rewrite_epub_urls -> sanitize_html
        let rw_first = rewrite_epub_urls(raw, "b1", "OEBPS/cover.xhtml");
        assert!(
            rw_first.contains(r#"xlink:href="/api/book/b1/res/OEBPS/cover.jpg""#),
            "xlink rewrite failed: {rw_first}"
        );
        assert!(
            rw_first.contains(r#"href="/api/book/b1/res/OEBPS/images/cover.png""#),
            "svg2 double-quoted href rewrite failed: {rw_first}"
        );
        assert!(
            rw_first.contains(r#"href="/api/book/b1/res/OEBPS/images/cover2.png""#),
            "svg2 single-quoted href rewrite failed: {rw_first}"
        );
        assert!(
            rw_first.contains(r##"<a href="#" data-epub-href="OEBPS/ch2.xhtml#sec1">Next</a>"##),
            "anchor href rewrite broken: {rw_first}"
        );
        let after_san1 = sanitize_html(&rw_first);
        assert!(
            after_san1.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/b1/res/OEBPS/cover.jpg" alt=""/></figure>"#),
            "order1 xlink cover lost: {after_san1}"
        );
        assert!(
            after_san1.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/b1/res/OEBPS/images/cover.png" alt=""/></figure>"#),
            "order1 svg2 cover lost: {after_san1}"
        );
        assert!(
            after_san1.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/b1/res/OEBPS/images/cover2.png" alt=""/></figure>"#),
            "order1 svg2 single-quoted cover lost: {after_san1}"
        );
        assert!(!after_san1.to_ascii_lowercase().contains("<svg"));

        // Order 2: sanitize_html -> rewrite_epub_urls (load_content pipeline)
        let san_first = sanitize_html(raw);
        let after_rw2 = rewrite_epub_urls(&san_first, "b1", "OEBPS/cover.xhtml");
        assert!(
            after_rw2.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/b1/res/OEBPS/cover.jpg" alt=""/></figure>"#),
            "order2 xlink cover lost: {after_rw2}"
        );
        assert!(
            after_rw2.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/b1/res/OEBPS/images/cover.png" alt=""/></figure>"#),
            "order2 svg2 cover lost: {after_rw2}"
        );
        assert!(
            after_rw2.contains(r##"<a href="#" data-epub-href="OEBPS/ch2.xhtml#sec1">Next</a>"##),
            "order2 anchor broken: {after_rw2}"
        );
    }

    #[test]
    fn epub_filters_empty_and_nonlinear_spine_and_merges_nav_ncx_toc() {
        let tmp = std::env::temp_dir().join(format!(
            "storm_reader_epub_r23_test_{}.epub",
            std::process::id()
        ));
        {
            let file = fs::File::create(&tmp).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Test Novel</dc:title>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="blank" href="blank.xhtml" media-type="application/xhtml+xml"/>
    <item id="aux" href="aux_notes.xhtml" media-type="application/xhtml+xml"/>
    <item id="annot" href="annotation.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover" linear="no"/>
    <itemref idref="blank"/>
    <itemref idref="aux" linear="no"/>
    <itemref idref="annot"/>
    <itemref idref="ch1"/>
  </spine>
</package>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/nav.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><nav epub:type="toc"><ol><li><a href="cover.xhtml">Cover</a></li><li><a href="annotation.xhtml">Synopsis</a></li><li><a href="ch1.xhtml">Chapter One</a></li></ol></nav></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/toc.ncx", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><ncx><navMap><navPoint id="b0"><navLabel><text>Blank Page</text></navLabel><content src="blank.xhtml"/></navPoint><navPoint id="n1"><navLabel><text>Chapter One</text></navLabel><content src="ch1.xhtml"/><navPoint id="n1a"><navLabel><text>Part A</text></navLabel><content src="ch1.xhtml#a"/></navPoint><navPoint id="n1b"><navLabel><text>Part B</text></navLabel><content src="ch1.xhtml#b"/></navPoint></navPoint></navMap></ncx>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/cover.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><image href="images/cover.png" width="600" height="900"/></svg></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/blank.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><div style="page-break-before: always; height: 100vh"><p class="caption-spacer">&nbsp;</p></div></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/aux_notes.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><p>Hidden nonlinear appendix</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/annotation.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><p>Book annotation summary.</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/ch1.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><h1>Chapter One</h1><h2 id="a">Part A</h2><p>Alpha text.</p><h2 id="b">Part B</h2><p>Beta text.</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.finish().unwrap();
        }

        let content = load_content("r23-book", &tmp).unwrap();
        let _ = fs::remove_file(&tmp);

        // Blank spine item and nonlinear aux_notes are both excluded; cover linear="no" survives
        assert_eq!(content.chapters.len(), 3);
        assert_eq!(content.chapters[0].index, 0);
        assert_eq!(content.chapters[0].title, "Cover");
        assert!(
            content.chapters[0].html.contains(
                r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/book/r23-book/res/OEBPS/images/cover.png" alt=""/></figure>"#
            ),
            "cover html={}",
            content.chapters[0].html
        );
        assert_eq!(content.chapters[1].index, 1);
        assert_eq!(content.chapters[1].title, "Synopsis");
        assert_eq!(content.chapters[2].index, 2);
        assert_eq!(content.chapters[2].title, "Chapter One");

        // Merged TOC keeps NAV frontmatter + NCX subsections with remapped indices and drops Blank Page
        let toc_titles: Vec<&str> = content.toc.iter().map(|t| t.title.as_str()).collect();
        assert_eq!(
            toc_titles,
            vec!["Cover", "Synopsis", "Chapter One", "Part A", "Part B"]
        );
        assert_eq!(content.toc[0].chapter_index, 0);
        assert_eq!(content.toc[1].chapter_index, 1);
        assert_eq!(content.toc[2].chapter_index, 2);
        assert_eq!(content.toc[3].chapter_index, 2);
        assert_eq!(content.toc[3].anchor, "a");
        assert_eq!(content.toc[4].chapter_index, 2);
        assert_eq!(content.toc[4].anchor, "b");
    }

    #[test]
    fn epub_cover_chapter_without_toc_or_head_title_is_not_chapter_1() {
        let tmp = std::env::temp_dir().join(format!(
            "storm_reader_epub_cover_title_{}.epub",
            std::process::id()
        ));
        {
            let file = fs::File::create(&tmp).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();
            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Космический ветер</dc:title><dc:language>ru</dc:language></metadata><manifest><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="cover"/><itemref idref="ch1"/></spine></package>"#
                    .as_bytes(),
            )
            .unwrap();
            zw.start_file("OEBPS/cover.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><svg viewBox="0 0 600 900"><image xlink:href="cover.jpg"/></svg></body></html>"#
                    .as_bytes(),
            )
            .unwrap();
            zw.start_file("OEBPS/ch1.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><h1>Глава 1</h1><p>Текст.</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();
            zw.finish().unwrap();
        }

        let content = load_content("ru-cover", &tmp).unwrap();
        let _ = fs::remove_file(&tmp);
        assert_eq!(content.chapters.len(), 2);
        assert_eq!(content.chapters[0].title, "Обложка");
        assert_eq!(content.chapters[1].title, "Глава 1");
    }

    #[test]
    fn epub_opf_extracts_highest_explicit_age_and_preserves_chapterless_story() {
        let tmp = std::env::temp_dir().join(format!(
            "storm_reader_epub_age_story_{}.epub",
            std::process::id()
        ));
        {
            let file = fs::File::create(&tmp).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();

            zw.start_file("META-INF/container.xml", opts).unwrap();
            zw.write_all(
                br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#,
            )
            .unwrap();

            zw.start_file("OEBPS/content.opf", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Дом чёрного зеркала</dc:title>
    <dc:language>ru</dc:language>
    <dc:subject>Мистика</dc:subject>
    <dc:subject>16+</dc:subject>
    <dc:rights>Возрастное ограничение: 18+</dc:rights>
    <meta name="age_rating" content="12+"/>
    <meta property="dcterms:modified">2026-12-29T10:00:06+03:00</meta>
  </metadata>
  <manifest>
    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="annot" href="annotation.xhtml" media-type="application/xhtml+xml"/>
    <item id="story" href="story.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="cover"/>
    <itemref idref="annot"/>
    <itemref idref="story"/>
  </spine>
</package>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/cover.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><body><img src="cover.jpg"/></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            zw.start_file("OEBPS/annotation.xhtml", opts).unwrap();
            zw.write_all(
                r#"<?xml version="1.0" encoding="utf-8"?><html><head><title>Аннотация</title></head><body><h2>Аннотация</h2><p>Усадьба Вересковый Ключ хранит мрачную тайну черного зеркала.</p></body></html>"#
                    .as_bytes(),
            )
            .unwrap();

            let body_p = "<p>Холодный ветер гулял по коридорам старой усадьбы Вересковый Ключ, где темное зеркало отражало не живых людей, а зловещие тени прошлого.</p>".repeat(30);
            zw.start_file("OEBPS/story.xhtml", opts).unwrap();
            zw.write_all(
                format!(
                    r#"<?xml version="1.0" encoding="utf-8"?><html><head><title>Дом чёрного зеркала</title></head><body>{body_p}</body></html>"#
                )
                .as_bytes(),
            )
            .unwrap();

            zw.finish().unwrap();
        }

        let meta = parse_metadata(&tmp).unwrap();
        assert_eq!(extract_opf_age_rating(&tmp), Some(18));
        assert!(meta.genres.iter().any(|g| g == "18+"), "Expected 18+ in genres: {:?}", meta.genres);

        let content = load_content("epub-mirror", &tmp).unwrap();
        let _ = fs::remove_file(&tmp);

        assert_eq!(content.chapters.len(), 3);
        assert_eq!(content.chapters[0].title, "Обложка");
        assert_eq!(content.chapters[1].title, "Аннотация");
        assert_eq!(content.chapters[2].title, "Дом чёрного зеркала");
        assert!(content.chapters[2].word_count >= 500);
    }
}
