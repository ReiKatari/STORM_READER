use std::collections::BTreeMap;
use std::path::Path;

use regex::Regex;

use crate::formats::{
    count_words, decode_text_auto, fallback_title_from_path, html_escape, read_file_bounded,
    sanitize_html, strip_html_tags, MAX_TEXT_DOC_BYTES,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

pub fn parse_txt_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "TXT")?;
    let text = decode_text_auto(&bytes);
    let words = count_words(&text);
    Ok(ParsedMeta {
        format: "txt".to_string(),
        title: fallback_title_from_path(path),
        authors: Vec::new(),
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: None,
        genres: Vec::new(),
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes: None,
        cover_ext: None,
    })
}

pub fn load_txt_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "TXT")?;
    let text = decode_text_auto(&bytes).replace("\r\n", "\n").replace('\r', "\n");
    let title = fallback_title_from_path(path);

    static RE_CH: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_ch = RE_CH.get_or_init(|| {
        Regex::new(
            r"(?i)^(глава|часть|пролог|эпилог|книга|том|chapter|part|prologue|epilogue|book|section)\b[^\n]{0,80}$|^(?:[IVXLCDM]{1,7})\.\s+[^\n]{1,60}$",
        )
        .expect("valid txt chapter regex")
    });

    let mut chapters = Vec::new();
    let mut toc = Vec::new();
    let mut cur_title = String::new();
    let mut cur_paras: Vec<String> = Vec::new();
    let mut cur_bytes = 0usize;

    let flush = |chapters: &mut Vec<BookChapter>,
                 toc: &mut Vec<TocEntry>,
                 cur_title: &mut String,
                 cur_paras: &mut Vec<String>,
                 cur_bytes: &mut usize,
                 fallback: &str| {
        if cur_paras.is_empty() {
            return;
        }
        let idx = chapters.len();
        let ch_title = if cur_title.trim().is_empty() {
            if idx == 0 {
                fallback.to_string()
            } else {
                format!("Section {}", idx + 1)
            }
        } else {
            cur_title.trim().to_string()
        };
        let mut html = String::new();
        if !cur_title.trim().is_empty() {
            html.push_str(&format!("<h2>{}</h2>\n", html_escape(cur_title.trim())));
        }
        for p in cur_paras.drain(..) {
            html.push_str(&format!("<p>{}</p>\n", html_escape(&p)));
        }
        let wc = count_words(&strip_html_tags(&html));
        chapters.push(BookChapter {
            index: idx,
            id: format!("txt-{idx}"),
            title: ch_title.clone(),
            href: format!("txt-{idx}"),
            html,
            word_count: wc,
        });
        toc.push(TocEntry {
            title: ch_title,
            chapter_index: idx,
            href: format!("txt-{idx}"),
            anchor: String::new(),
            level: 0,
        });
        cur_title.clear();
        *cur_bytes = 0;
    };

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if re_ch.is_match(trimmed) && (trimmed.len() <= 96) {
            flush(&mut chapters, &mut toc, &mut cur_title, &mut cur_paras, &mut cur_bytes, &title);
            cur_title = trimmed.to_string();
        } else {
            cur_bytes += trimmed.len();
            cur_paras.push(trimmed.to_string());
            if cur_bytes > 45_000 {
                flush(&mut chapters, &mut toc, &mut cur_title, &mut cur_paras, &mut cur_bytes, &title);
            }
        }
    }
    flush(&mut chapters, &mut toc, &mut cur_title, &mut cur_paras, &mut cur_bytes, &title);

    if chapters.is_empty() {
        chapters.push(BookChapter {
            index: 0,
            id: "txt-0".to_string(),
            title: title.clone(),
            href: "txt-0".to_string(),
            html: "<p></p>".to_string(),
            word_count: 0,
        });
    }

    let total_words: usize = chapters.iter().map(|c| c.word_count).sum();
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "txt".to_string(),
        mode: "reflow".to_string(),
        title,
        authors: Vec::new(),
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

fn md_inline(input: &str) -> String {
    static RE_IMG: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_LINK: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_CODE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_BOLD: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_STRIKE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_EM: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();

    let mut s = html_escape(input);
    let re_img = RE_IMG.get_or_init(|| Regex::new(r"!\[([^\]]*)\]\(([^)]+)\)").expect("valid md img"));
    s = re_img
        .replace_all(&s, |c: &regex::Captures| {
            let alt = &c[1];
            let url = c[2].trim();
            let ul = url.to_ascii_lowercase();
            if ul.starts_with("http:") || ul.starts_with("https:") || ul.starts_with("//") || ul.starts_with("javascript:") || ul.starts_with("data:text") {
                format!(r#"<span>[{alt}]</span>"#)
            } else {
                format!(r#"<img src="{url}" alt="{alt}"/>"#)
            }
        })
        .into_owned();
    let re_link = RE_LINK.get_or_init(|| Regex::new(r"\[([^\]]+)\]\(([^)]+)\)").expect("valid md link"));
    s = re_link
        .replace_all(&s, |c: &regex::Captures| {
            let txt = &c[1];
            let url = c[2].trim();
            let ul = url.to_ascii_lowercase().replace(|ch: char| ch.is_whitespace() || ch.is_control(), "");
            if ul.starts_with("javascript:") || ul.starts_with("vbscript:") || ul.starts_with("data:text/html") || ul.starts_with("data:image/svg") {
                format!(r##"<a href="#">{txt}</a>"##)
            } else {
                format!(r#"<a href="{url}">{txt}</a>"#)
            }
        })
        .into_owned();
    let re_code = RE_CODE.get_or_init(|| Regex::new(r"`([^`]+)`").expect("valid md code"));
    s = re_code.replace_all(&s, "<code>$1</code>").into_owned();
    let re_bold = RE_BOLD.get_or_init(|| Regex::new(r"\*\*([^*]+)\*\*|__([^_]+)__").expect("valid md bold"));
    s = re_bold
        .replace_all(&s, |c: &regex::Captures| {
            let inner = c.get(1).or_else(|| c.get(2)).map(|m| m.as_str()).unwrap_or("");
            format!("<strong>{inner}</strong>")
        })
        .into_owned();
    let re_strike = RE_STRIKE.get_or_init(|| Regex::new(r"~~([^~]+)~~").expect("valid md strike"));
    s = re_strike.replace_all(&s, "<del>$1</del>").into_owned();
    let re_em = RE_EM.get_or_init(|| Regex::new(r"\*([^*]+)\*|_([^_]+)_").expect("valid md em"));
    s = re_em
        .replace_all(&s, |c: &regex::Captures| {
            let inner = c.get(1).or_else(|| c.get(2)).map(|m| m.as_str()).unwrap_or("");
            format!("<em>{inner}</em>")
        })
        .into_owned();
    s
}

fn markdown_to_chapters(md: &str, fallback_title: &str) -> (Vec<BookChapter>, Vec<TocEntry>) {
    let mut chapters = Vec::new();
    let mut toc = Vec::new();
    let mut cur_html = String::new();
    let mut cur_title = String::new();
    let mut in_code = false;
    let mut code_buf = String::new();
    let mut in_ul = false;
    let mut in_ol = false;
    let mut in_table = false;

    let close_blocks = |html: &mut String, in_ul: &mut bool, in_ol: &mut bool, in_table: &mut bool| {
        if *in_ul {
            html.push_str("</ul>\n");
            *in_ul = false;
        }
        if *in_ol {
            html.push_str("</ol>\n");
            *in_ol = false;
        }
        if *in_table {
            html.push_str("</table>\n");
            *in_table = false;
        }
    };

    let flush = |chapters: &mut Vec<BookChapter>,
                 toc: &mut Vec<TocEntry>,
                 cur_html: &mut String,
                 cur_title: &mut String| {
        if cur_html.trim().is_empty() {
            return;
        }
        let idx = chapters.len();
        let t = if cur_title.trim().is_empty() {
            if idx == 0 {
                fallback_title.to_string()
            } else {
                format!("Section {}", idx + 1)
            }
        } else {
            cur_title.trim().to_string()
        };
        let wc = count_words(&strip_html_tags(cur_html));
        chapters.push(BookChapter {
            index: idx,
            id: format!("md-{idx}"),
            title: t.clone(),
            href: format!("md-{idx}"),
            html: std::mem::take(cur_html),
            word_count: wc,
        });
        toc.push(TocEntry {
            title: t,
            chapter_index: idx,
            href: format!("md-{idx}"),
            anchor: String::new(),
            level: 0,
        });
        cur_title.clear();
    };

    static RE_OL: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_ol = RE_OL.get_or_init(|| Regex::new(r"^\d+\.\s+(.*)$").expect("valid md ol"));
    for raw_line in md.replace("\r\n", "\n").lines() {
        let trimmed = raw_line.trim();
        if trimmed.starts_with("```") {
            close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
            if in_code {
                cur_html.push_str(&format!("<pre><code>{}</code></pre>\n", html_escape(&code_buf)));
                code_buf.clear();
                in_code = false;
            } else {
                in_code = true;
            }
            continue;
        }
        if in_code {
            code_buf.push_str(raw_line);
            code_buf.push('\n');
            continue;
        }
        if trimmed.is_empty() {
            close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
            continue;
        }
        if let Some(hashes) = trimmed.bytes().take_while(|&b| b == b'#').count().checked_sub(0) {
            if (1..=6).contains(&hashes) && trimmed.as_bytes().get(hashes) == Some(&b' ') {
                close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
                let htext = trimmed[hashes + 1..].trim();
                if hashes == 1 && !cur_html.trim().is_empty() {
                    flush(&mut chapters, &mut toc, &mut cur_html, &mut cur_title);
                }
                if cur_title.is_empty() && hashes <= 2 {
                    cur_title = htext.to_string();
                }
                let lvl = hashes.clamp(1, 3);
                cur_html.push_str(&format!("<h{lvl}>{}</h{lvl}>\n", md_inline(htext)));
                continue;
            }
        }
        if trimmed.starts_with("> ") {
            close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
            cur_html.push_str(&format!("<blockquote><p>{}</p></blockquote>\n", md_inline(&trimmed[2..])));
            continue;
        }
        if trimmed == "---" || trimmed == "***" {
            close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
            cur_html.push_str("<hr/>\n");
            continue;
        }
        if trimmed.starts_with("- ") || trimmed.starts_with("* ") {
            if in_ol {
                cur_html.push_str("</ol>\n");
                in_ol = false;
            }
            if !in_ul {
                cur_html.push_str("<ul>\n");
                in_ul = true;
            }
            cur_html.push_str(&format!("<li>{}</li>\n", md_inline(&trimmed[2..])));
            continue;
        }
        if let Some(cap) = re_ol.captures(trimmed) {
            if in_ul {
                cur_html.push_str("</ul>\n");
                in_ul = false;
            }
            if !in_ol {
                cur_html.push_str("<ol>\n");
                in_ol = true;
            }
            cur_html.push_str(&format!("<li>{}</li>\n", md_inline(&cap[1])));
            continue;
        }
        if trimmed.starts_with('|') && trimmed.ends_with('|') {
            if trimmed.chars().all(|c| matches!(c, '|' | '-' | ':' | ' ')) {
                continue;
            }
            if !in_table {
                cur_html.push_str("<table>\n");
                in_table = true;
            }
            let cells = trimmed
                .trim_matches('|')
                .split('|')
                .map(|c| format!("<td>{}</td>", md_inline(c.trim())))
                .collect::<Vec<_>>()
                .join("");
            cur_html.push_str(&format!("<tr>{cells}</tr>\n"));
            continue;
        }
        close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
        cur_html.push_str(&format!("<p>{}</p>\n", md_inline(trimmed)));
    }
    close_blocks(&mut cur_html, &mut in_ul, &mut in_ol, &mut in_table);
    flush(&mut chapters, &mut toc, &mut cur_html, &mut cur_title);
    (chapters, toc)
}

pub fn parse_md_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "MD")?;
    let text = decode_text_auto(&bytes);
    let title = text
        .lines()
        .find_map(|l| l.trim().strip_prefix("# ").map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback_title_from_path(path));
    let words = count_words(&text);
    Ok(ParsedMeta {
        format: "md".to_string(),
        title,
        authors: Vec::new(),
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description: None,
        genres: Vec::new(),
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes: None,
        cover_ext: None,
    })
}

pub fn load_md_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "MD")?;
    let text = decode_text_auto(&bytes);
    let fallback = fallback_title_from_path(path);
    let (chapters, toc) = markdown_to_chapters(&text, &fallback);
    let title = toc
        .first()
        .map(|t| t.title.clone())
        .unwrap_or(fallback);
    let total_words: usize = chapters.iter().map(|c| c.word_count).sum();
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "md".to_string(),
        mode: "reflow".to_string(),
        title,
        authors: Vec::new(),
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

fn parse_html_meta_from_str(path: &Path, raw: &str) -> ParsedMeta {
    static RE_TITLE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_AUTHOR: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    static RE_DESC: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_title = RE_TITLE.get_or_init(|| Regex::new(r"(?is)<title[^>]*>(.*?)</title>").expect("valid html title"));
    let title = re_title
        .captures(raw)
        .and_then(|c| c.get(1))
        .map(|m| strip_html_tags(m.as_str()).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback_title_from_path(path));
    let re_author = RE_AUTHOR.get_or_init(|| Regex::new(r#"(?is)<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']"#).expect("valid html author"));
    let authors = re_author
        .captures(raw)
        .map(|c| vec![c[1].trim().to_string()])
        .unwrap_or_default();
    let re_desc = RE_DESC.get_or_init(|| Regex::new(r#"(?is)<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']"#).expect("valid html desc"));
    let description = re_desc.captures(raw).map(|c| c[1].trim().to_string());
    let words = count_words(&strip_html_tags(raw));
    ParsedMeta {
        format: "html".to_string(),
        title,
        authors,
        series: None,
        series_index: None,
        language: None,
        publisher: None,
        isbn: None,
        description,
        genres: Vec::new(),
        word_count: words,
        total_pages: estimate_pages(words),
        cover_bytes: None,
        cover_ext: None,
    }
}

pub fn parse_html_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "HTML")?;
    let raw = decode_text_auto(&bytes);
    Ok(parse_html_meta_from_str(path, &raw))
}

pub fn load_html_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let bytes = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "HTML")?;
    let raw = decode_text_auto(&bytes);
    let meta = parse_html_meta_from_str(path, &raw);
    static RE_BODY: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let re_body = RE_BODY.get_or_init(|| Regex::new(r"(?is)<body[^>]*>(.*)</body>").expect("valid html body"));
    let body = re_body
        .captures(&raw)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str())
        .unwrap_or(&raw);
    let clean = sanitize_html(body);
    let wc = count_words(&strip_html_tags(&clean));
    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "html".to_string(),
        mode: "reflow".to_string(),
        title: meta.title.clone(),
        authors: meta.authors,
        chapters: vec![BookChapter {
            index: 0,
            id: "html-0".to_string(),
            title: meta.title.clone(),
            href: "html-0".to_string(),
            html: clean,
            word_count: wc,
        }],
        toc: vec![TocEntry {
            title: meta.title,
            chapter_index: 0,
            href: "html-0".to_string(),
            anchor: String::new(),
            level: 0,
        }],
        footnotes: BTreeMap::new(),
        comic_pages: Vec::new(),
        total_pages: estimate_pages(wc),
        word_count: wc,
        drm_protected: false,
        warning: None,
        raw_url: None,
        description: None,
    })
}
