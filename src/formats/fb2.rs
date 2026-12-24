use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use zip::ZipArchive;

use crate::formats::{
    count_words, decode_text_auto, fallback_title_from_path, html_escape, read_bounded,
    strip_html_tags, MAX_ZIP_ENTRY_BYTES,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

const MAX_FB2_BIN_CACHE: usize = 3;

#[derive(Default)]
struct Fb2BinaryCache {
    order: VecDeque<String>,
    books: BTreeMap<String, BTreeMap<String, (String, Vec<u8>)>>,
}

fn fb2_bin_cache() -> &'static Mutex<Fb2BinaryCache> {
    static C: OnceLock<Mutex<Fb2BinaryCache>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(Fb2BinaryCache::default()))
}

fn read_fb2_xml(path: &Path) -> Result<String, String> {
    let fname = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let bytes = if fname.ends_with(".zip") || fname.ends_with(".fbz") {
        let file = fs::File::open(path).map_err(|e| format!("Cannot open fb2.zip: {e}"))?;
        let mut za = ZipArchive::new(file).map_err(|e| format!("Invalid zip: {e}"))?;
        let mut found = None;
        for i in 0..za.len() {
            if let Ok(e) = za.by_index(i) {
                if e.name().to_ascii_lowercase().ends_with(".fb2") {
                    found = read_bounded(e, MAX_ZIP_ENTRY_BYTES);
                    if found.is_none() {
                        return Err("FB2 archive entry exceeds safety limit".to_string());
                    }
                    break;
                }
            }
        }
        found.ok_or_else(|| "Archive contains no .fb2 file".to_string())?
    } else {
        let f = fs::File::open(path).map_err(|e| format!("Cannot read fb2: {e}"))?;
        read_bounded(f, MAX_ZIP_ENTRY_BYTES)
            .ok_or_else(|| "FB2 file exceeds safety limit".to_string())?
    };
    Ok(decode_text_auto(&bytes))
}

fn extract_tag_inner(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let lower = xml.to_ascii_lowercase();
    let start_open = lower.find(&open)?;
    let rest_after_name = &xml[start_open + open.len()..];
    let first_ch = rest_after_name.chars().next()?;
    if first_ch != '>' && !first_ch.is_whitespace() && first_ch != '/' {
        return None;
    }
    let gt = rest_after_name.find('>')?;
    let inner_start = start_open + open.len() + gt + 1;
    let close_rel = lower[inner_start..].find(&close)?;
    Some(xml[inner_start..inner_start + close_rel].to_string())
}

fn parse_authors(title_info: &str) -> Vec<String> {
    static RE_AUTHOR: OnceLock<Regex> = OnceLock::new();
    let re_author = RE_AUTHOR.get_or_init(|| {
        Regex::new(r"(?is)<author[^>]*>(.*?)</author>").expect("valid fb2 author regex")
    });
    let mut out = Vec::new();
    for cap in re_author.captures_iter(title_info) {
        let block = &cap[1];
        let first = extract_tag_inner(block, "first-name")
            .map(|s| strip_html_tags(&s).trim().to_string())
            .unwrap_or_default();
        let middle = extract_tag_inner(block, "middle-name")
            .map(|s| strip_html_tags(&s).trim().to_string())
            .unwrap_or_default();
        let last = extract_tag_inner(block, "last-name")
            .map(|s| strip_html_tags(&s).trim().to_string())
            .unwrap_or_default();
        let nick = extract_tag_inner(block, "nickname")
            .map(|s| strip_html_tags(&s).trim().to_string())
            .unwrap_or_default();
        let name = [first, middle, last]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let final_name = if name.is_empty() { nick } else { name };
        if !final_name.is_empty() && !out.contains(&final_name) {
            out.push(final_name);
        }
    }
    out
}

fn parse_all_binaries(xml: &str) -> BTreeMap<String, (String, Vec<u8>)> {
    static RE_BIN: OnceLock<Regex> = OnceLock::new();
    static RE_ID: OnceLock<Regex> = OnceLock::new();
    static RE_CT: OnceLock<Regex> = OnceLock::new();
    let re_bin = RE_BIN.get_or_init(|| {
        Regex::new(r#"(?is)<binary([^>]*)>(.*?)</binary>"#).expect("valid fb2 binary regex")
    });
    let re_id = RE_ID.get_or_init(|| {
        Regex::new(r#"(?i)id\s*=\s*["']([^"']+)["']"#).expect("valid fb2 id regex")
    });
    let re_ct = RE_CT.get_or_init(|| {
        Regex::new(r#"(?i)content-type\s*=\s*["']([^"']+)["']"#).expect("valid fb2 ct regex")
    });

    let mut map = BTreeMap::new();
    for cap in re_bin.captures_iter(xml) {
        let attrs = &cap[1];
        let Some(id) = re_id.captures(attrs).and_then(|c| c.get(1)).map(|m| m.as_str()) else {
            continue;
        };
        let ct = re_ct
            .captures(attrs)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().to_string())
            .unwrap_or_else(|| "image/jpeg".to_string());
        let b64: String = cap[2].chars().filter(|c| !c.is_whitespace()).collect();
        if let Ok(bytes) = B64.decode(b64) {
            map.insert(id.to_ascii_lowercase(), (ct, bytes));
        }
    }
    map
}

fn extract_binary_by_id(xml: &str, target_id: &str) -> Option<(String, Vec<u8>)> {
    let clean = target_id.trim_start_matches('#').to_ascii_lowercase();
    let bins = parse_all_binaries(xml);
    bins.get(&clean).cloned()
}

pub fn load_binary(path: &Path, id: &str) -> Option<(String, Vec<u8>)> {
    let clean = id.trim_start_matches('#').to_ascii_lowercase();
    let key = path.to_string_lossy().to_ascii_lowercase();
    {
        let g = fb2_bin_cache().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(book_bins) = g.books.get(&key) {
            return book_bins.get(&clean).cloned();
        }
    }
    let xml = read_fb2_xml(path).ok()?;
    let bins = parse_all_binaries(&xml);
    let found = bins.get(&clean).cloned();
    let mut g = fb2_bin_cache().lock().unwrap_or_else(|e| e.into_inner());
    if !g.books.contains_key(&key) {
        if g.order.len() >= MAX_FB2_BIN_CACHE {
            if let Some(old) = g.order.pop_front() {
                g.books.remove(&old);
            }
        }
        g.order.push_back(key.clone());
        g.books.insert(key, bins);
    }
    found
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    static RE_GENRE: OnceLock<Regex> = OnceLock::new();
    static RE_SEQ: OnceLock<Regex> = OnceLock::new();
    static RE_NUM: OnceLock<Regex> = OnceLock::new();
    static RE_HREF: OnceLock<Regex> = OnceLock::new();

    let xml = read_fb2_xml(path)?;
    let title_info = extract_tag_inner(&xml, "title-info").unwrap_or_default();

    let title = extract_tag_inner(&title_info, "book-title")
        .map(|s| strip_html_tags(&s).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback_title_from_path(path));

    let authors = parse_authors(&title_info);
    let language = extract_tag_inner(&title_info, "lang")
        .map(|s| strip_html_tags(&s).trim().to_string())
        .filter(|s| !s.is_empty());
    let description = extract_tag_inner(&title_info, "annotation")
        .map(|s| strip_html_tags(&s).split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|s| !s.is_empty());

    let re_genre = RE_GENRE.get_or_init(|| {
        Regex::new(r"(?is)<genre[^>]*>(.*?)</genre>").expect("valid fb2 genre regex")
    });
    let genres: Vec<String> = re_genre
        .captures_iter(&title_info)
        .filter_map(|c| c.get(1).map(|m| strip_html_tags(m.as_str()).trim().to_string()))
        .filter(|s| !s.is_empty())
        .take(8)
        .collect();

    let re_seq = RE_SEQ.get_or_init(|| {
        Regex::new(r#"(?is)<sequence[^>]*name\s*=\s*["']([^"']+)["'][^>]*>"#).expect("valid fb2 seq regex")
    });
    let re_num = RE_NUM.get_or_init(|| {
        Regex::new(r#"(?i)number\s*=\s*["']([^"']+)["']"#).expect("valid fb2 num regex")
    });
    let mut series = None;
    let mut series_index = None;
    if let Some(cap) = re_seq.captures(&title_info) {
        series = Some(cap[1].trim().to_string());
        let tag_str = &cap[0];
        if let Some(nc) = re_num.captures(tag_str) {
            series_index = nc[1].trim().parse::<f64>().ok();
        }
    }

    let pub_info = extract_tag_inner(&xml, "publish-info").unwrap_or_default();
    let publisher = extract_tag_inner(&pub_info, "publisher")
        .map(|s| strip_html_tags(&s).trim().to_string())
        .filter(|s| !s.is_empty());
    let isbn = extract_tag_inner(&pub_info, "isbn")
        .map(|s| strip_html_tags(&s).trim().to_string())
        .filter(|s| !s.is_empty());

    // Cover image extraction
    let mut cover_bytes = None;
    let mut cover_ext = None;
    if let Some(cov_block) = extract_tag_inner(&title_info, "coverpage") {
        let re_href = RE_HREF.get_or_init(|| {
            Regex::new(r#"(?i)(?:l:|xlink:)?href\s*=\s*["']#?([^"']+)["']"#).expect("valid fb2 href regex")
        });
        if let Some(c) = re_href.captures(&cov_block) {
            let cid = c[1].trim();
            if let Some((ct, bytes)) = extract_binary_by_id(&xml, cid) {
                cover_bytes = Some(bytes);
                cover_ext = Some(ct);
            }
        }
    }

    let words = count_words(&strip_html_tags(
        &extract_tag_inner(&xml, "body").unwrap_or_default(),
    ));

    Ok(ParsedMeta {
        format: "fb2".to_string(),
        title,
        authors,
        series,
        series_index,
        language,
        publisher,
        isbn,
        description,
        genres,
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes,
        cover_ext,
    })
}

fn convert_fb2_nodes_to_html(xml: &str, book_id: &str) -> (Vec<BookChapter>, Vec<TocEntry>, BTreeMap<String, String>) {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);
    let mut buf = Vec::new();

    let mut chapters: Vec<BookChapter> = Vec::new();
    let mut toc: Vec<TocEntry> = Vec::new();
    let mut footnotes: BTreeMap<String, String> = BTreeMap::new();

    let mut in_body = false;
    let mut in_notes_body = false;
    let mut section_depth = 0usize;
    let mut cur_html = String::new();
    let mut cur_title = String::new();
    let mut cur_note_id = String::new();
    let mut cur_note_buf = String::new();
    let mut in_title = false;
    let mut in_note_section = false;
    let mut title_buf = String::new();

    let flush_chapter = |chapters: &mut Vec<BookChapter>,
                         toc: &mut Vec<TocEntry>,
                         cur_html: &mut String,
                         cur_title: &mut String| {
        let trimmed = cur_html.trim();
        if trimmed.is_empty() {
            cur_html.clear();
            cur_title.clear();
            return;
        }
        let idx = chapters.len();
        let title = if cur_title.trim().is_empty() {
            format!("Section {}", idx + 1)
        } else {
            cur_title.trim().to_string()
        };
        let wc = count_words(&strip_html_tags(trimmed));
        chapters.push(BookChapter {
            index: idx,
            id: format!("fb2-ch-{idx}"),
            title: title.clone(),
            href: format!("fb2-ch-{idx}"),
            html: trimmed.to_string(),
            word_count: wc,
        });
        toc.push(TocEntry {
            title,
            chapter_index: idx,
            href: format!("fb2-ch-{idx}"),
            anchor: String::new(),
            level: 0,
        });
        cur_html.clear();
        cur_title.clear();
    };

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "body" {
                    let mut is_notes = false;
                    for a in e.attributes().flatten() {
                        if a.key.as_ref() == b"name" {
                            if let Ok(v) = a.unescape_value() {
                                if v.eq_ignore_ascii_case("notes") || v.eq_ignore_ascii_case("comments") {
                                    is_notes = true;
                                }
                            }
                        }
                    }
                    in_body = true;
                    in_notes_body = is_notes;
                    continue;
                }
                if !in_body {
                    continue;
                }
                if in_notes_body {
                    if local == "section" {
                        for a in e.attributes().flatten() {
                            if a.key.as_ref() == b"id" {
                                cur_note_id = a.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                                cur_note_buf.clear();
                                in_note_section = true;
                            }
                        }
                    }
                    continue;
                }

                match local.as_str() {
                    "section" => {
                        section_depth += 1;
                        if section_depth == 1 && !cur_html.trim().is_empty() {
                            flush_chapter(&mut chapters, &mut toc, &mut cur_html, &mut cur_title);
                        }
                    }
                    "title" => {
                        in_title = true;
                        title_buf.clear();
                        cur_html.push_str(if section_depth <= 1 { "<h1>" } else { "<h2>" });
                    }
                    "subtitle" => cur_html.push_str("<h3>"),
                    "p" | "v" => cur_html.push_str("<p>"),
                    "epigraph" => cur_html.push_str(r#"<blockquote class="fb2-epigraph">"#),
                    "cite" => cur_html.push_str("<blockquote>"),
                    "poem" => cur_html.push_str(r#"<div class="fb2-poem">"#),
                    "stanza" => cur_html.push_str(r#"<div class="fb2-stanza">"#),
                    "emphasis" => cur_html.push_str("<em>"),
                    "strong" => cur_html.push_str("<strong>"),
                    "strikethrough" => cur_html.push_str("<del>"),
                    "sup" => cur_html.push_str("<sup>"),
                    "sub" => cur_html.push_str("<sub>"),
                    "code" => cur_html.push_str("<code>"),
                    "table" => cur_html.push_str("<table>"),
                    "tr" => cur_html.push_str("<tr>"),
                    "td" => cur_html.push_str("<td>"),
                    "th" => cur_html.push_str("<th>"),
                    "a" => {
                        let mut href = String::new();
                        let mut is_note = false;
                        for a in e.attributes().flatten() {
                            let k = String::from_utf8_lossy(a.key.as_ref()).to_ascii_lowercase();
                            let v = a.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                            if k.ends_with("href") {
                                href = v;
                            } else if k == "type" && v.eq_ignore_ascii_case("note") {
                                is_note = true;
                            }
                        }
                        if is_note || href.starts_with('#') {
                            let fid = html_escape(href.trim_start_matches('#'));
                            cur_html.push_str(&format!(r##"<a href="#{fid}" class="footnote-link" data-footnote-id="{fid}">"##));
                        } else {
                            let hl: String = href.chars().filter(|c| !c.is_whitespace() && !c.is_control()).collect::<String>().to_ascii_lowercase();
                            if hl.starts_with("javascript:") || hl.starts_with("vbscript:") || hl.starts_with("data:text/html") || hl.starts_with("data:image/svg") {
                                cur_html.push_str(r##"<a href="#">"##);
                            } else {
                                cur_html.push_str(&format!(r#"<a href="{}">"#, html_escape(&href)));
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                if !in_body || in_notes_body {
                    continue;
                }
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                match local.as_str() {
                    "empty-line" => cur_html.push_str(r#"<div class="empty-line"></div>"#),
                    "image" => {
                        let mut href = String::new();
                        for a in e.attributes().flatten() {
                            let k = String::from_utf8_lossy(a.key.as_ref()).to_ascii_lowercase();
                            if k.ends_with("href") {
                                href = a.unescape_value().map(|x| x.into_owned()).unwrap_or_default();
                            }
                        }
                        let id = href.trim_start_matches('#');
                        if !id.is_empty() {
                            cur_html.push_str(&format!(
                                r#"<figure class="book-figure"><img src="/api/book/{book_id}/res/{}" alt=""/></figure>"#,
                                html_escape(id)
                            ));
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) => {
                if !in_body {
                    continue;
                }
                let text = e.unescape().map(|x| x.into_owned()).unwrap_or_default();
                if in_notes_body {
                    if in_note_section {
                        cur_note_buf.push_str(&text);
                    }
                } else {
                    if in_title {
                        title_buf.push_str(&text);
                        title_buf.push(' ');
                    }
                    cur_html.push_str(&html_escape(&text));
                }
            }
            Ok(Event::End(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "body" {
                    if in_body && !in_notes_body {
                        flush_chapter(&mut chapters, &mut toc, &mut cur_html, &mut cur_title);
                    }
                    in_body = false;
                    in_notes_body = false;
                    continue;
                }
                if !in_body {
                    continue;
                }
                if in_notes_body {
                    if local == "section" && in_note_section {
                        if !cur_note_id.is_empty() {
                            let clean = cur_note_buf.split_whitespace().collect::<Vec<_>>().join(" ");
                            footnotes.insert(cur_note_id.clone(), clean);
                        }
                        in_note_section = false;
                        cur_note_id.clear();
                        cur_note_buf.clear();
                    } else if local == "p" && in_note_section {
                        cur_note_buf.push(' ');
                    }
                    continue;
                }

                match local.as_str() {
                    "section" => {
                        if section_depth == 1 {
                            flush_chapter(&mut chapters, &mut toc, &mut cur_html, &mut cur_title);
                        }
                        section_depth = section_depth.saturating_sub(1);
                    }
                    "title" => {
                        in_title = false;
                        if cur_title.is_empty() && section_depth <= 1 {
                            cur_title = title_buf.split_whitespace().collect::<Vec<_>>().join(" ");
                        }
                        cur_html.push_str(if section_depth <= 1 { "</h1>" } else { "</h2>" });
                    }
                    "subtitle" => cur_html.push_str("</h3>"),
                    "p" | "v" => cur_html.push_str("</p>"),
                    "epigraph" | "cite" => cur_html.push_str("</blockquote>"),
                    "poem" | "stanza" => cur_html.push_str("</div>"),
                    "emphasis" => cur_html.push_str("</em>"),
                    "strong" => cur_html.push_str("</strong>"),
                    "strikethrough" => cur_html.push_str("</del>"),
                    "sup" => cur_html.push_str("</sup>"),
                    "sub" => cur_html.push_str("</sub>"),
                    "code" => cur_html.push_str("</code>"),
                    "table" => cur_html.push_str("</table>"),
                    "tr" => cur_html.push_str("</tr>"),
                    "td" => cur_html.push_str("</td>"),
                    "th" => cur_html.push_str("</th>"),
                    "a" => cur_html.push_str("</a>"),
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    (chapters, toc, footnotes)
}

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let xml = read_fb2_xml(path)?;
    let meta = parse_metadata(path)?;
    let (chapters, toc, footnotes) = convert_fb2_nodes_to_html(&xml, book_id);
    let total_words: usize = chapters.iter().map(|c| c.word_count).sum();

    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "fb2".to_string(),
        mode: "reflow".to_string(),
        title: meta.title,
        authors: meta.authors,
        chapters,
        toc,
        footnotes,
        comic_pages: Vec::new(),
        total_pages: estimate_pages(total_words),
        word_count: total_words,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: meta.description,
    })
}
