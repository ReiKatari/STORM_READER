use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use quick_xml::events::Event;
use quick_xml::Reader;
use zip::ZipArchive;

use crate::formats::{
    count_words, fallback_title_from_path, html_escape, is_image_filename, read_zip_entry_bytes,
    strip_html_tags,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

fn parse_core_xml(bytes: &[u8]) -> (Option<String>, Vec<String>, Option<String>, Vec<String>, Option<String>) {
    let xml = String::from_utf8_lossy(bytes);
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    let mut cur = String::new();
    let mut title = None;
    let mut authors = Vec::new();
    let mut desc = None;
    let mut subjects = Vec::new();
    let mut lang = None;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                cur = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
            }
            Ok(Event::Text(e)) => {
                let text = e.unescape().map(|s| s.trim().to_string()).unwrap_or_default();
                if text.is_empty() {
                    continue;
                }
                match cur.as_str() {
                    "title" if title.is_none() => title = Some(text),
                    "creator" | "initial-creator" => {
                        if !authors.contains(&text) {
                            authors.push(text);
                        }
                    }
                    "description" if desc.is_none() => desc = Some(text),
                    "subject" | "keywords" if subjects.len() < 8 => subjects.push(text),
                    "language" if lang.is_none() => lang = Some(text),
                    _ => {}
                }
            }
            Ok(Event::End(_)) => cur.clear(),
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    (title, authors, desc, subjects, lang)
}

fn find_first_zip_image(path: &Path, prefix: &str) -> (Option<Vec<u8>>, Option<String>) {
    let Ok(file) = fs::File::open(path) else {
        return (None, None);
    };
    let Ok(mut za) = ZipArchive::new(file) else {
        return (None, None);
    };
    let mut names = Vec::new();
    for i in 0..za.len() {
        if let Ok(e) = za.by_index(i) {
            let n = e.name().replace('\\', "/");
            if n.starts_with(prefix) && is_image_filename(&n) {
                names.push(n);
            }
        }
    }
    names.sort();
    if let Some(first) = names.first() {
        if let Some(bytes) = read_zip_entry_bytes(path, first) {
            return (Some(bytes), Some(first.clone()));
        }
    }
    (None, None)
}

pub fn parse_docx_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let (title, authors, description, genres, language) =
        read_zip_entry_bytes(path, "docProps/core.xml")
            .map(|b| parse_core_xml(&b))
            .unwrap_or((None, Vec::new(), None, Vec::new(), None));
    let (cover_bytes, cover_ext) = find_first_zip_image(path, "word/media/");
    let words = read_zip_entry_bytes(path, "word/document.xml")
        .map(|b| count_words(&strip_html_tags(&String::from_utf8_lossy(&b))))
        .unwrap_or(0);

    Ok(ParsedMeta {
        format: "docx".to_string(),
        title: title
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| fallback_title_from_path(path)),
        authors,
        series: None,
        series_index: None,
        language,
        publisher: None,
        isbn: None,
        description,
        genres,
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes,
        cover_ext,
    })
}

fn parse_docx_rels(path: &Path) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    let Some(bytes) = read_zip_entry_bytes(path, "word/_rels/document.xml.rels") else {
        return map;
    };
    let xml = String::from_utf8_lossy(&bytes);
    let mut reader = Reader::from_str(&xml);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(e)) | Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "relationship" {
                    let mut id = String::new();
                    let mut target = String::new();
                    for a in e.attributes().flatten() {
                        let k = String::from_utf8_lossy(a.key.as_ref()).to_ascii_lowercase();
                        let v = a.unescape_value().map(|s| s.into_owned()).unwrap_or_default();
                        if k == "id" {
                            id = v;
                        } else if k == "target" {
                            target = v;
                        }
                    }
                    if !id.is_empty() && !target.is_empty() {
                        map.insert(id, target);
                    }
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    map
}

fn parse_docx_footnotes(path: &Path) -> BTreeMap<String, String> {
    let mut notes = BTreeMap::new();
    let Some(bytes) = read_zip_entry_bytes(path, "word/footnotes.xml") else {
        return notes;
    };
    let xml = String::from_utf8_lossy(&bytes);
    let mut reader = Reader::from_str(&xml);
    let mut buf = Vec::new();
    let mut cur_id = String::new();
    let mut cur_text = String::new();
    let mut in_t = false;
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "footnote" {
                    cur_id.clear();
                    cur_text.clear();
                    for a in e.attributes().flatten() {
                        if a.key.as_ref().ends_with(b"id") {
                            cur_id = a.unescape_value().map(|s| s.into_owned()).unwrap_or_default();
                        }
                    }
                } else if local == "t" {
                    in_t = true;
                }
            }
            Ok(Event::Text(e)) if in_t && !cur_id.is_empty() => {
                if let Ok(t) = e.unescape() {
                    cur_text.push_str(&t);
                }
            }
            Ok(Event::End(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "t" {
                    in_t = false;
                } else if local == "p" && !cur_id.is_empty() {
                    cur_text.push(' ');
                } else if local == "footnote" {
                    let clean = cur_text.split_whitespace().collect::<Vec<_>>().join(" ");
                    if !cur_id.is_empty() && !clean.is_empty() && cur_id != "0" && cur_id != "-1" {
                        notes.insert(cur_id.clone(), clean);
                    }
                    cur_id.clear();
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    notes
}

pub fn load_docx_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let meta = parse_docx_metadata(path)?;
    let rels = parse_docx_rels(path);
    let footnotes = parse_docx_footnotes(path);
    let bytes = read_zip_entry_bytes(path, "word/document.xml")
        .ok_or_else(|| "DOCX missing word/document.xml".to_string())?;
    let xml = String::from_utf8_lossy(&bytes);

    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(false);
    let mut buf = Vec::new();

    let mut chapters: Vec<BookChapter> = Vec::new();
    let mut toc: Vec<TocEntry> = Vec::new();
    let mut cur_ch_html = String::new();
    let mut cur_ch_title = String::new();

    let mut in_p = false;
    let mut p_heading: Option<usize> = None;
    let mut p_html = String::new();
    let mut p_plain = String::new();
    let mut in_rpr = false;
    let mut run_bold = false;
    let mut run_italic = false;
    let mut run_strike = false;
    let mut run_sup = false;
    let mut run_sub = false;
    let mut in_t = false;
    let mut in_tbl = false;

    let flush_chapter = |chapters: &mut Vec<BookChapter>,
                         toc: &mut Vec<TocEntry>,
                         cur_html: &mut String,
                         cur_title: &mut String| {
        if cur_html.trim().is_empty() {
            return;
        }
        let idx = chapters.len();
        let title = if cur_title.trim().is_empty() {
            format!("Section {}", idx + 1)
        } else {
            cur_title.trim().to_string()
        };
        let wc = count_words(&strip_html_tags(cur_html));
        chapters.push(BookChapter {
            index: idx,
            id: format!("docx-{idx}"),
            title: title.clone(),
            href: format!("docx-{idx}"),
            html: std::mem::take(cur_html),
            word_count: wc,
        });
        toc.push(TocEntry {
            title,
            chapter_index: idx,
            href: format!("docx-{idx}"),
            anchor: String::new(),
            level: 0,
        });
        cur_title.clear();
    };

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                match local.as_str() {
                    "tbl" => {
                        in_tbl = true;
                        cur_ch_html.push_str("<table>");
                    }
                    "tr" if in_tbl => cur_ch_html.push_str("<tr>"),
                    "tc" if in_tbl => cur_ch_html.push_str("<td>"),
                    "p" => {
                        in_p = true;
                        p_heading = None;
                        p_html.clear();
                        p_plain.clear();
                    }
                    "r" => {
                        run_bold = false;
                        run_italic = false;
                        run_strike = false;
                        run_sup = false;
                        run_sub = false;
                    }
                    "rpr" => in_rpr = true,
                    "t" if in_p => in_t = true,
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                match local.as_str() {
                    "pstyle" if in_p => {
                        for a in e.attributes().flatten() {
                            if a.key.as_ref().ends_with(b"val") {
                                let val = a.unescape_value().map(|s| s.to_ascii_lowercase()).unwrap_or_default();
                                if val.starts_with("heading") {
                                    let lvl = val.trim_start_matches("heading").trim().parse::<usize>().unwrap_or(1);
                                    p_heading = Some(lvl.clamp(1, 6));
                                } else if val == "title" {
                                    p_heading = Some(1);
                                }
                            }
                        }
                    }
                    "b" if in_rpr => {
                        let off = e.attributes().flatten().any(|a| {
                            a.key.as_ref().ends_with(b"val")
                                && matches!(a.unescape_value().ok().as_deref(), Some("0") | Some("false"))
                        });
                        run_bold = !off;
                    }
                    "i" if in_rpr => {
                        let off = e.attributes().flatten().any(|a| {
                            a.key.as_ref().ends_with(b"val")
                                && matches!(a.unescape_value().ok().as_deref(), Some("0") | Some("false"))
                        });
                        run_italic = !off;
                    }
                    "strike" if in_rpr => run_strike = true,
                    "vertalign" if in_rpr => {
                        for a in e.attributes().flatten() {
                            if a.key.as_ref().ends_with(b"val") {
                                if let Ok(v) = a.unescape_value() {
                                    if v == "superscript" {
                                        run_sup = true;
                                    } else if v == "subscript" {
                                        run_sub = true;
                                    }
                                }
                            }
                        }
                    }
                    "br" if in_p => p_html.push_str("<br/>"),
                    "tab" if in_p => p_html.push_str("    "),
                    "blip" if in_p => {
                        for a in e.attributes().flatten() {
                            let k = String::from_utf8_lossy(a.key.as_ref()).to_ascii_lowercase();
                            if k.ends_with("embed") || k.ends_with("link") {
                                let rid = a.unescape_value().map(|s| s.into_owned()).unwrap_or_default();
                                if let Some(target) = rels.get(&rid) {
                                    let clean_t = target.trim_start_matches('/').trim_start_matches("word/");
                                    p_html.push_str(&format!(
                                        r#"<figure class="book-figure"><img src="/api/book/{book_id}/res/{}" alt=""/></figure>"#,
                                        html_escape(clean_t)
                                    ));
                                }
                            }
                        }
                    }
                    "footnotereference" if in_p => {
                        for a in e.attributes().flatten() {
                            if a.key.as_ref().ends_with(b"id") {
                                let fid = a.unescape_value().map(|s| s.into_owned()).unwrap_or_default();
                                if !fid.is_empty() {
                                    let safe_fid = html_escape(&fid);
                                    p_html.push_str(&format!(
                                        r##"<a href="#{safe_fid}" class="footnote-link" data-footnote-id="{safe_fid}">[{safe_fid}]</a>"##
                                    ));
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(e)) if in_t && in_p => {
                if let Ok(t) = e.unescape() {
                    let raw = t.into_owned();
                    p_plain.push_str(&raw);
                    let mut seg = html_escape(&raw);
                    if run_bold {
                        seg = format!("<strong>{seg}</strong>");
                    }
                    if run_italic {
                        seg = format!("<em>{seg}</em>");
                    }
                    if run_strike {
                        seg = format!("<del>{seg}</del>");
                    }
                    if run_sup {
                        seg = format!("<sup>{seg}</sup>");
                    }
                    if run_sub {
                        seg = format!("<sub>{seg}</sub>");
                    }
                    p_html.push_str(&seg);
                }
            }
            Ok(Event::End(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                match local.as_str() {
                    "rpr" => in_rpr = false,
                    "t" => in_t = false,
                    "tc" if in_tbl => cur_ch_html.push_str("</td>"),
                    "tr" if in_tbl => cur_ch_html.push_str("</tr>"),
                    "tbl" => {
                        in_tbl = false;
                        cur_ch_html.push_str("</table>");
                    }
                    "p" => {
                        in_p = false;
                        if !p_html.trim().is_empty() {
                            if let Some(lvl) = p_heading {
                                let htext = p_plain.trim().to_string();
                                if (lvl == 1 || lvl == 2) && !in_tbl && !cur_ch_html.trim().is_empty() {
                                    flush_chapter(&mut chapters, &mut toc, &mut cur_ch_html, &mut cur_ch_title);
                                }
                                if cur_ch_title.is_empty() && !htext.is_empty() && lvl <= 2 {
                                    cur_ch_title = htext;
                                }
                                let tag = format!("h{}", lvl.clamp(1, 3));
                                cur_ch_html.push_str(&format!("<{tag}>{p_html}</{tag}>"));
                            } else if p_html.contains("<figure") && p_plain.trim().is_empty() {
                                cur_ch_html.push_str(&p_html);
                            } else {
                                cur_ch_html.push_str(&format!("<p>{p_html}</p>"));
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    flush_chapter(&mut chapters, &mut toc, &mut cur_ch_html, &mut cur_ch_title);

    let total_words: usize = chapters.iter().map(|c| c.word_count).sum();
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "docx".to_string(),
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

pub fn parse_odt_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let (title, authors, description, genres, language) =
        read_zip_entry_bytes(path, "meta.xml")
            .map(|b| parse_core_xml(&b))
            .unwrap_or((None, Vec::new(), None, Vec::new(), None));
    let (cover_bytes, cover_ext) = if let Some(b) = read_zip_entry_bytes(path, "Thumbnails/thumbnail.png") {
        (Some(b), Some("png".to_string()))
    } else {
        find_first_zip_image(path, "Pictures/")
    };
    let words = read_zip_entry_bytes(path, "content.xml")
        .map(|b| count_words(&strip_html_tags(&String::from_utf8_lossy(&b))))
        .unwrap_or(0);

    Ok(ParsedMeta {
        format: "odt".to_string(),
        title: title
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| fallback_title_from_path(path)),
        authors,
        series: None,
        series_index: None,
        language,
        publisher: None,
        isbn: None,
        description,
        genres,
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes,
        cover_ext,
    })
}

pub fn load_odt_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let meta = parse_odt_metadata(path)?;
    let bytes = read_zip_entry_bytes(path, "content.xml")
        .ok_or_else(|| "ODT missing content.xml".to_string())?;
    let xml = String::from_utf8_lossy(&bytes);

    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(false);
    let mut buf = Vec::new();

    let mut chapters: Vec<BookChapter> = Vec::new();
    let mut toc: Vec<TocEntry> = Vec::new();
    let mut cur_ch_html = String::new();
    let mut cur_ch_title = String::new();
    let mut in_text_body = false;
    let mut block_tag: Option<String> = None;
    let mut block_html = String::new();
    let mut block_plain = String::new();

    let flush_chapter = |chapters: &mut Vec<BookChapter>,
                         toc: &mut Vec<TocEntry>,
                         cur_html: &mut String,
                         cur_title: &mut String| {
        if cur_html.trim().is_empty() {
            return;
        }
        let idx = chapters.len();
        let title = if cur_title.trim().is_empty() {
            format!("Section {}", idx + 1)
        } else {
            cur_title.trim().to_string()
        };
        let wc = count_words(&strip_html_tags(cur_html));
        chapters.push(BookChapter {
            index: idx,
            id: format!("odt-{idx}"),
            title: title.clone(),
            href: format!("odt-{idx}"),
            html: std::mem::take(cur_html),
            word_count: wc,
        });
        toc.push(TocEntry {
            title,
            chapter_index: idx,
            href: format!("odt-{idx}"),
            anchor: String::new(),
            level: 0,
        });
        cur_title.clear();
    };

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "text" {
                    in_text_body = true;
                } else if in_text_body && (local == "h" || local == "p") {
                    let mut lvl = 1usize;
                    if local == "h" {
                        for a in e.attributes().flatten() {
                            if a.key.as_ref().ends_with(b"outline-level") {
                                if let Ok(v) = a.unescape_value() {
                                    lvl = v.parse::<usize>().unwrap_or(1).clamp(1, 3);
                                }
                            }
                        }
                        block_tag = Some(format!("h{lvl}"));
                    } else {
                        block_tag = Some("p".to_string());
                    }
                    block_html.clear();
                    block_plain.clear();
                } else if in_text_body && local == "table" {
                    cur_ch_html.push_str("<table>");
                } else if in_text_body && local == "table-row" {
                    cur_ch_html.push_str("<tr>");
                } else if in_text_body && local == "table-cell" {
                    cur_ch_html.push_str("<td>");
                }
            }
            Ok(Event::Empty(e)) if in_text_body => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "line-break" && block_tag.is_some() {
                    block_html.push_str("<br/>");
                } else if local == "s" && block_tag.is_some() {
                    block_html.push(' ');
                } else if local == "image" {
                    for a in e.attributes().flatten() {
                        if a.key.as_ref().ends_with(b"href") {
                            let href = a.unescape_value().map(|s| s.into_owned()).unwrap_or_default();
                            if !href.is_empty() {
                                cur_ch_html.push_str(&format!(
                                    r#"<figure class="book-figure"><img src="/api/book/{book_id}/res/{}" alt=""/></figure>"#,
                                    html_escape(&href)
                                ));
                            }
                        }
                    }
                }
            }
            Ok(Event::Text(e)) if in_text_body && block_tag.is_some() => {
                if let Ok(t) = e.unescape() {
                    block_plain.push_str(&t);
                    block_html.push_str(&html_escape(&t));
                }
            }
            Ok(Event::End(e)) => {
                let local = String::from_utf8_lossy(e.local_name().as_ref()).to_ascii_lowercase();
                if local == "text" {
                    in_text_body = false;
                } else if in_text_body && (local == "h" || local == "p") {
                    if let Some(tag) = block_tag.take() {
                        if !block_html.trim().is_empty() {
                            if (tag == "h1" || tag == "h2") && !cur_ch_html.trim().is_empty() {
                                flush_chapter(&mut chapters, &mut toc, &mut cur_ch_html, &mut cur_ch_title);
                            }
                            if (tag == "h1" || tag == "h2") && cur_ch_title.is_empty() {
                                cur_ch_title = block_plain.trim().to_string();
                            }
                            cur_ch_html.push_str(&format!("<{tag}>{block_html}</{tag}>"));
                        }
                    }
                } else if in_text_body && local == "table-cell" {
                    cur_ch_html.push_str("</td>");
                } else if in_text_body && local == "table-row" {
                    cur_ch_html.push_str("</tr>");
                } else if in_text_body && local == "table" {
                    cur_ch_html.push_str("</table>");
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
        buf.clear();
    }
    flush_chapter(&mut chapters, &mut toc, &mut cur_ch_html, &mut cur_ch_title);

    let total_words: usize = chapters.iter().map(|c| c.word_count).sum();
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "odt".to_string(),
        mode: "reflow".to_string(),
        title: meta.title,
        authors: meta.authors,
        chapters,
        toc,
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: estimate_pages(total_words),
        word_count: total_words,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: meta.description,
    })
}
