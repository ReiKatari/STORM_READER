use std::collections::BTreeMap;
use std::path::Path;

use encoding_rs::{Encoding, UTF_8, WINDOWS_1251, WINDOWS_1252};

use crate::formats::{
    count_words, fallback_title_from_path, html_escape, read_file_bounded, strip_html_tags,
    MAX_TEXT_DOC_BYTES,
};
use crate::models::{estimate_pages, BookChapter, BookContent, ParsedMeta, TocEntry};

#[derive(Clone, Default)]
struct RtfState {
    skip: bool,
    bold: bool,
    italic: bool,
    underline: bool,
    uc: usize,
    dest: String,
}

fn codepage_encoding(cp: u32) -> &'static Encoding {
    match cp {
        65001 => UTF_8,
        1251 => WINDOWS_1251,
        1252 => WINDOWS_1252,
        1250 => encoding_rs::WINDOWS_1250,
        1253 => encoding_rs::WINDOWS_1253,
        1254 => encoding_rs::WINDOWS_1254,
        1255 => encoding_rs::WINDOWS_1255,
        1256 => encoding_rs::WINDOWS_1256,
        1257 => encoding_rs::WINDOWS_1257,
        20866 => encoding_rs::KOI8_R,
        _ => WINDOWS_1251,
    }
}

struct RtfParsed {
    title: Option<String>,
    author: Option<String>,
    paragraphs: Vec<String>,
}

fn parse_rtf_bytes(data: &[u8]) -> RtfParsed {
    let mut stack: Vec<RtfState> = Vec::new();
    let mut cur = RtfState {
        uc: 1,
        ..Default::default()
    };
    let mut encoding = WINDOWS_1252;
    let mut skip_next_bytes = 0usize;

    let mut title = String::new();
    let mut author = String::new();
    let mut paragraphs: Vec<String> = Vec::new();
    let mut cur_p = String::new();
    let mut hex_buf: Vec<u8> = Vec::new();
    let mut run_buf = String::new();
    let mut run_style = (false, false, false);

    let flush_run = |run_buf: &mut String, run_style: (bool, bool, bool), cur_p: &mut String| {
        if run_buf.is_empty() {
            return;
        }
        let mut s = html_escape(run_buf);
        run_buf.clear();
        if run_style.0 {
            s = format!("<strong>{s}</strong>");
        }
        if run_style.1 {
            s = format!("<em>{s}</em>");
        }
        if run_style.2 {
            s = format!("<u>{s}</u>");
        }
        cur_p.push_str(&s);
    };

    let push_text = |s_raw: &str,
                     cur: &RtfState,
                     run_buf: &mut String,
                     run_style: &mut (bool, bool, bool),
                     cur_p: &mut String,
                     title: &mut String,
                     author: &mut String| {
        if s_raw.is_empty() {
            return;
        }
        if cur.dest == "title" {
            title.push_str(s_raw);
        } else if cur.dest == "author" {
            author.push_str(s_raw);
        } else if !cur.skip {
            let target = (cur.bold, cur.italic, cur.underline);
            if *run_style != target {
                flush_run(run_buf, *run_style, cur_p);
                *run_style = target;
            }
            run_buf.push_str(s_raw);
        }
    };

    let flush_hex = |hex_buf: &mut Vec<u8>,
                     enc: &'static Encoding,
                     cur: &RtfState,
                     run_buf: &mut String,
                     run_style: &mut (bool, bool, bool),
                     cur_p: &mut String,
                     title: &mut String,
                     author: &mut String| {
        if hex_buf.is_empty() {
            return;
        }
        let decoded = {
            let (cow, _, _) = enc.decode(hex_buf);
            cow.into_owned()
        };
        hex_buf.clear();
        push_text(&decoded, cur, run_buf, run_style, cur_p, title, author);
    };

    let mut i = 0usize;
    while i < data.len() {
        let b = data[i];
        if skip_next_bytes > 0 && b != b'{' && b != b'}' {
            if b == b'\\' && i + 1 < data.len() && data[i + 1] == b'\'' {
                i += 4.min(data.len() - i);
            } else {
                i += 1;
            }
            skip_next_bytes = skip_next_bytes.saturating_sub(1);
            continue;
        }

        match b {
            b'{' => {
                flush_hex(&mut hex_buf, encoding, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                stack.push(cur.clone());
                i += 1;
            }
            b'}' => {
                flush_hex(&mut hex_buf, encoding, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                if let Some(prev) = stack.pop() {
                    cur = prev;
                }
                i += 1;
            }
            b'\\' => {
                i += 1;
                if i >= data.len() {
                    break;
                }
                let next = data[i];
                if next == b'\'' && i + 2 < data.len() {
                    let h = std::str::from_utf8(&data[i + 1..i + 3]).unwrap_or("20");
                    if let Ok(byte) = u8::from_str_radix(h, 16) {
                        hex_buf.push(byte);
                    }
                    i += 3;
                    continue;
                }
                flush_hex(&mut hex_buf, encoding, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                match next {
                    b'*' => {
                        cur.skip = true;
                        i += 1;
                    }
                    b'\\' | b'{' | b'}' => {
                        let ch = next as char;
                        push_text(&ch.to_string(), &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                        i += 1;
                    }
                    b'\n' | b'\r' => {
                        flush_run(&mut run_buf, run_style, &mut cur_p);
                        if !cur.skip && !cur_p.trim().is_empty() {
                            paragraphs.push(std::mem::take(&mut cur_p));
                        }
                        i += 1;
                    }
                    b'~' => {
                        push_text(" ", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                        i += 1;
                    }
                    b'-' => {
                        push_text("-", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                        i += 1;
                    }
                    _ if next.is_ascii_alphabetic() => {
                        let start = i;
                        while i < data.len() && data[i].is_ascii_alphabetic() {
                            i += 1;
                        }
                        let word = std::str::from_utf8(&data[start..i]).unwrap_or("");
                        let mut neg = false;
                        if i < data.len() && data[i] == b'-' {
                            neg = true;
                            i += 1;
                        }
                        let pstart = i;
                        while i < data.len() && data[i].is_ascii_digit() {
                            i += 1;
                        }
                        let param: Option<i32> = if i > pstart {
                            let n = std::str::from_utf8(&data[pstart..i])
                                .ok()
                                .and_then(|s| s.parse::<i32>().ok())
                                .unwrap_or(0);
                            Some(if neg { -n } else { n })
                        } else {
                            None
                        };
                        if i < data.len() && data[i] == b' ' {
                            i += 1;
                        }
                        match word {
                            "fonttbl" | "colortbl" | "stylesheet" | "pict" | "object" | "header"
                            | "footer" | "xmlnstbl" | "generator" | "themedata" | "colorschememapping" => {
                                cur.skip = true;
                            }
                            "bin" => {
                                if let Some(n) = param {
                                    if n > 0 {
                                        i = i.saturating_add(n as usize).min(data.len());
                                    }
                                }
                            }
                            "info" => {
                                cur.skip = true;
                            }
                            "title" => {
                                cur.dest = "title".to_string();
                            }
                            "author" => {
                                cur.dest = "author".to_string();
                            }
                            "ansicpg" => {
                                if let Some(cp) = param {
                                    encoding = codepage_encoding(cp.max(0) as u32);
                                }
                            }
                            "uc" => {
                                if let Some(v) = param {
                                    cur.uc = v.max(0) as usize;
                                }
                            }
                            "u" => {
                                if let Some(v) = param {
                                    let code = if v < 0 { (v + 65536) as u32 } else { v as u32 };
                                    if let Some(ch) = char::from_u32(code) {
                                        push_text(&ch.to_string(), &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                                    }
                                    skip_next_bytes = cur.uc;
                                }
                            }
                            "b" => cur.bold = param != Some(0),
                            "i" => cur.italic = param != Some(0),
                            "ul" => cur.underline = param != Some(0),
                            "ulnone" => cur.underline = false,
                            "plain" => {
                                cur.bold = false;
                                cur.italic = false;
                                cur.underline = false;
                            }
                            "par" | "sect" | "page" => {
                                flush_run(&mut run_buf, run_style, &mut cur_p);
                                if !cur.skip && !cur_p.trim().is_empty() {
                                    paragraphs.push(std::mem::take(&mut cur_p));
                                }
                            }
                            "line" => {
                                flush_run(&mut run_buf, run_style, &mut cur_p);
                                if !cur.skip {
                                    cur_p.push_str("<br/>");
                                }
                            }
                            "tab" => push_text("    ", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author),
                            "emdash" | "endash" => push_text("-", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author),
                            "lquote" | "rquote" => push_text("'", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author),
                            "ldblquote" | "rdblquote" => push_text("\"", &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author),
                            _ => {}
                        }
                    }
                    _ => {
                        i += 1;
                    }
                }
            }
            b'\r' | b'\n' => {
                i += 1;
            }
            _ => {
                if encoding == UTF_8 && b >= 0x80 {
                    hex_buf.push(b);
                } else {
                    flush_hex(&mut hex_buf, encoding, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                    let mut ch_buf = [0u8; 1];
                    ch_buf[0] = b;
                    let (cow, _, _) = encoding.decode(&ch_buf);
                    push_text(&cow, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
                }
                i += 1;
            }
        }
    }
    flush_hex(&mut hex_buf, encoding, &cur, &mut run_buf, &mut run_style, &mut cur_p, &mut title, &mut author);
    flush_run(&mut run_buf, run_style, &mut cur_p);
    if !cur_p.trim().is_empty() {
        paragraphs.push(cur_p);
    }

    RtfParsed {
        title: if title.trim().is_empty() { None } else { Some(title.trim().to_string()) },
        author: if author.trim().is_empty() { None } else { Some(author.trim().to_string()) },
        paragraphs,
    }
}

pub fn parse_metadata(path: &Path) -> Result<ParsedMeta, String> {
    let data = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "RTF")?;
    let parsed = parse_rtf_bytes(&data);
    let words: usize = parsed.paragraphs.iter().map(|p| count_words(&strip_html_tags(p))).sum();
    Ok(ParsedMeta {
        format: "rtf".to_string(),
        title: parsed.title.unwrap_or_else(|| fallback_title_from_path(path)),
        authors: parsed.author.into_iter().collect(),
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

pub fn load_content(book_id: &str, path: &Path) -> Result<BookContent, String> {
    let data = read_file_bounded(path, MAX_TEXT_DOC_BYTES, "RTF")?;
    let parsed = parse_rtf_bytes(&data);
    let title = parsed.title.unwrap_or_else(|| fallback_title_from_path(path));
    let mut chapters = Vec::new();
    let mut toc = Vec::new();
    let mut total_words = 0usize;

    let chunk_size = 120usize;
    if parsed.paragraphs.is_empty() {
        chapters.push(BookChapter {
            index: 0,
            id: "rtf-0".to_string(),
            title: title.clone(),
            href: "rtf-0".to_string(),
            html: "<p></p>".to_string(),
            word_count: 0,
        });
    } else {
        for (idx, chunk) in parsed.paragraphs.chunks(chunk_size).enumerate() {
            let html = chunk
                .iter()
                .map(|p| format!("<p>{}</p>", p.trim()))
                .collect::<Vec<_>>()
                .join("\n");
            let wc = count_words(&strip_html_tags(&html));
            total_words += wc;
            let ch_title = if idx == 0 {
                title.clone()
            } else {
                format!("Part {}", idx + 1)
            };
            chapters.push(BookChapter {
                index: idx,
                id: format!("rtf-{idx}"),
                title: ch_title.clone(),
                href: format!("rtf-{idx}"),
                html,
                word_count: wc,
            });
            toc.push(TocEntry {
                title: ch_title,
                chapter_index: idx,
                href: format!("rtf-{idx}"),
                anchor: String::new(),
                level: 0,
            });
        }
    }

    Ok(BookContent {
        book_id: book_id.to_string(),
        format: "rtf".to_string(),
        mode: "reflow".to_string(),
        title,
        authors: parsed.author.into_iter().collect(),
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
