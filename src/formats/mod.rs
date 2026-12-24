pub mod comic;
pub mod docx_odt;
pub mod epub;
pub mod fb2;
pub mod mobi;
pub mod pdf_djvu;
pub mod rtf;
pub mod text_md_html;

use std::fs;
use std::io::Read;
use std::path::Path;

use regex::Regex;
use zip::ZipArchive;

use crate::models::{BookContent, ParsedMeta, SearchHit};

pub fn detect_format(path: &Path) -> Option<String> {
    let fname = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if fname.ends_with(".fb2.zip") || fname.ends_with(".fbz") {
        return Some("fb2".to_string());
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    match ext.as_str() {
        "epub" => Some("epub".to_string()),
        "fb2" => Some("fb2".to_string()),
        "pdf" => Some("pdf".to_string()),
        "djvu" | "djv" => Some("djvu".to_string()),
        "mobi" | "azw" | "azw3" | "prc" => Some("mobi".to_string()),
        "docx" => Some("docx".to_string()),
        "odt" => Some("odt".to_string()),
        "rtf" => Some("rtf".to_string()),
        "cbz" | "cbt" => Some("cbz".to_string()),
        "txt" => Some("txt".to_string()),
        "md" | "markdown" => Some("md".to_string()),
        "html" | "htm" => Some("html".to_string()),
        "zip" => sniff_zip_format(path),
        _ => None,
    }
}

fn sniff_zip_format(path: &Path) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let mut za = ZipArchive::new(file).ok()?;
    let mut has_fb2 = false;
    let mut has_image = false;
    for i in 0..za.len() {
        let Ok(e) = za.by_index(i) else { continue };
        let name = e.name().to_ascii_lowercase();
        if name == "meta-inf/container.xml" {
            return Some("epub".to_string());
        }
        if name == "word/document.xml" {
            return Some("docx".to_string());
        }
        if name == "content.xml" {
            return Some("odt".to_string());
        }
        if name.ends_with(".fb2") {
            has_fb2 = true;
        }
        if is_image_filename(&name) {
            has_image = true;
        }
    }
    if has_fb2 {
        Some("fb2".to_string())
    } else if has_image {
        Some("cbz".to_string())
    } else {
        None
    }
}

pub fn is_image_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".png")
        || lower.ends_with(".webp")
        || lower.ends_with(".gif")
        || lower.ends_with(".bmp")
}

pub fn mime_for_path(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".bmp") {
        "image/bmp"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".woff2") {
        "font/woff2"
    } else if lower.ends_with(".woff") {
        "font/woff"
    } else if lower.ends_with(".ttf") {
        "font/ttf"
    } else if lower.ends_with(".otf") {
        "font/otf"
    } else {
        "application/octet-stream"
    }
}

pub fn fallback_title_from_path(path: &Path) -> String {
    let fname = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled");
    let lower = fname.to_ascii_lowercase();
    let stripped = if lower.ends_with(".fb2.zip") {
        &fname[..fname.len() - 8]
    } else {
        path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(fname)
    };
    stripped.replace('_', " ").trim().to_string()
}

pub fn decode_text_auto(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return cow.into_owned();
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return cow.into_owned();
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return s.to_string();
    }
    // Check XML encoding header if present
    let head_len = bytes.len().min(256);
    let head = String::from_utf8_lossy(&bytes[..head_len]).to_ascii_lowercase();
    if let Some(pos) = head.find("encoding=") {
        let rest = &head[pos + 9..];
        let quote = rest.chars().next().unwrap_or('"');
        if quote == '"' || quote == '\'' {
            if let Some(end) = rest[1..].find(quote) {
                let enc_name = rest[1..1 + end].trim();
                if let Some(enc) = encoding_rs::Encoding::for_label(enc_name.as_bytes()) {
                    let (cow, _, _) = enc.decode(bytes);
                    return cow.into_owned();
                }
            }
        }
    }
    let mut det = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Allow);
    det.feed(bytes, true);
    let enc = det.guess(None, chardetng::Utf8Detection::Allow);
    let (cow, _, _) = enc.decode(bytes);
    cow.into_owned()
}

pub fn html_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn strip_html_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    let mut in_script = false;
    let lower = html.to_ascii_lowercase();
    let bytes = html.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if !in_tag && lower[i..].starts_with("<script") {
            in_script = true;
            if let Some(end) = lower[i..].find("</script>") {
                i += end + 9;
                in_script = false;
                out.push(' ');
                continue;
            }
        }
        if !in_tag && lower[i..].starts_with("<style") {
            if let Some(end) = lower[i..].find("</style>") {
                i += end + 8;
                out.push(' ');
                continue;
            }
        }
        if in_script {
            i += 1;
            continue;
        }
        let ch = html[i..].chars().next().unwrap_or(' ');
        if ch == '<' {
            in_tag = true;
            out.push(' ');
        } else if ch == '>' {
            in_tag = false;
            out.push(' ');
        } else if !in_tag {
            out.push(ch);
        }
        i += ch.len_utf8();
    }
    decode_basic_entities(&out)
}

pub fn decode_basic_entities(s: &str) -> String {
    s.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
}

pub fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

pub fn sanitize_html(raw: &str) -> String {
    let re_script = Regex::new(r"(?is)<script[^>]*>.*?</script>").unwrap();
    let re_style_tag = Regex::new(r"(?is)<style[^>]*>.*?</style>").unwrap();
    let re_iframe = Regex::new(r"(?is)<iframe[^>]*>.*?</iframe>").unwrap();
    let re_on = Regex::new(r#"(?i)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)"#).unwrap();
    let re_js_href = Regex::new(r#"(?i)(href|src)\s*=\s*["']\s*javascript:[^"']*["']"#).unwrap();
    let s = re_script.replace_all(raw, "");
    let s = re_style_tag.replace_all(&s, "");
    let s = re_iframe.replace_all(&s, "");
    let s = re_on.replace_all(&s, "");
    let s = re_js_href.replace_all(&s, r##"$1="#""##);
    s.into_owned()
}

pub fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();
    loop {
        match (ai.peek(), bi.peek()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (Some(&ac), Some(&bc)) => {
                if ac.is_ascii_digit() && bc.is_ascii_digit() {
                    let mut an: u128 = 0;
                    let mut alen = 0usize;
                    while let Some(&d) = ai.peek() {
                        if d.is_ascii_digit() {
                            an = an.saturating_mul(10).saturating_add((d as u8 - b'0') as u128);
                            alen += 1;
                            ai.next();
                        } else {
                            break;
                        }
                    }
                    let mut bn: u128 = 0;
                    let mut blen = 0usize;
                    while let Some(&d) = bi.peek() {
                        if d.is_ascii_digit() {
                            bn = bn.saturating_mul(10).saturating_add((d as u8 - b'0') as u128);
                            blen += 1;
                            bi.next();
                        } else {
                            break;
                        }
                    }
                    if an != bn {
                        return an.cmp(&bn);
                    }
                    if alen != blen {
                        return alen.cmp(&blen);
                    }
                } else {
                    let al = ac.to_lowercase().next().unwrap_or(ac);
                    let bl = bc.to_lowercase().next().unwrap_or(bc);
                    if al != bl {
                        return al.cmp(&bl);
                    }
                    ai.next();
                    bi.next();
                }
            }
        }
    }
}

pub fn read_zip_entry_bytes(path: &Path, entry_name: &str) -> Option<Vec<u8>> {
    let file = fs::File::open(path).ok()?;
    let mut za = ZipArchive::new(file).ok()?;
    let target = entry_name.replace('\\', "/");
    if let Ok(mut e) = za.by_name(&target) {
        let mut out = Vec::new();
        e.read_to_end(&mut out).ok()?;
        return Some(out);
    }
    let lower_target = target.to_ascii_lowercase();
    for i in 0..za.len() {
        let Ok(mut e) = za.by_index(i) else { continue };
        if e.name().replace('\\', "/").to_ascii_lowercase() == lower_target {
            let mut out = Vec::new();
            e.read_to_end(&mut out).ok()?;
            return Some(out);
        }
    }
    None
}

pub fn resolve_relative_zip_path(base_file: &str, rel: &str) -> String {
    let clean_rel = rel.split(['#', '?']).next().unwrap_or(rel).trim();
    if clean_rel.starts_with('/') {
        return clean_rel.trim_start_matches('/').to_string();
    }
    let decoded = url::form_urlencoded::parse(format!("p={clean_rel}").as_bytes())
        .find(|(k, _)| k == "p")
        .map(|(_, v)| v.into_owned())
        .unwrap_or_else(|| clean_rel.to_string());
    // Note: decode percent-escapes only without touching '+'
    let decoded = percent_decode_lite(clean_rel).unwrap_or(decoded);
    let base_norm = base_file.replace('\\', "/");
    let mut parts: Vec<&str> = base_norm.split('/').collect();
    if !parts.is_empty() {
        parts.pop();
    }
    let dec_norm = decoded.replace('\\', "/");
    for seg in dec_norm.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            s => parts.push(s),
        }
    }
    parts.join("/")
}

fn percent_decode_lite(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16)?;
            let h2 = (bytes[i + 2] as char).to_digit(16)?;
            out.push(((h1 << 4) | h2) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

pub fn parse_metadata(path: &Path, format: &str) -> Result<ParsedMeta, String> {
    match format {
        "epub" => epub::parse_metadata(path),
        "fb2" => fb2::parse_metadata(path),
        "mobi" => mobi::parse_metadata(path),
        "docx" => docx_odt::parse_docx_metadata(path),
        "odt" => docx_odt::parse_odt_metadata(path),
        "rtf" => rtf::parse_metadata(path),
        "cbz" => comic::parse_metadata(path),
        "pdf" => pdf_djvu::parse_pdf_metadata(path),
        "djvu" => pdf_djvu::parse_djvu_metadata(path),
        "txt" => text_md_html::parse_txt_metadata(path),
        "md" => text_md_html::parse_md_metadata(path),
        "html" => text_md_html::parse_html_metadata(path),
        _ => Err(format!("Unsupported format: {format}")),
    }
}

pub fn load_book_content(book_id: &str, path: &Path, format: &str) -> Result<BookContent, String> {
    match format {
        "epub" => epub::load_content(book_id, path),
        "fb2" => fb2::load_content(book_id, path),
        "mobi" => mobi::load_content(book_id, path),
        "docx" => docx_odt::load_docx_content(book_id, path),
        "odt" => docx_odt::load_odt_content(book_id, path),
        "rtf" => rtf::load_content(book_id, path),
        "cbz" => comic::load_content(book_id, path),
        "pdf" => pdf_djvu::load_pdf_content(book_id, path),
        "djvu" => pdf_djvu::load_djvu_content(book_id, path),
        "txt" => text_md_html::load_txt_content(book_id, path),
        "md" => text_md_html::load_md_content(book_id, path),
        "html" => text_md_html::load_html_content(book_id, path),
        _ => Err(format!("Unsupported format: {format}")),
    }
}

pub fn load_resource(path: &Path, format: &str, res_path: &str) -> Option<(String, Vec<u8>)> {
    match format {
        "epub" => {
            let bytes = read_zip_entry_bytes(path, res_path)?;
            Some((mime_for_path(res_path).to_string(), bytes))
        }
        "fb2" => fb2::load_binary(path, res_path),
        "docx" => {
            let key = if res_path.starts_with("word/") {
                res_path.to_string()
            } else {
                format!("word/{res_path}")
            };
            let bytes = read_zip_entry_bytes(path, &key)?;
            Some((mime_for_path(&key).to_string(), bytes))
        }
        "odt" => {
            let bytes = read_zip_entry_bytes(path, res_path)?;
            Some((mime_for_path(res_path).to_string(), bytes))
        }
        "mobi" => mobi::load_image(path, res_path),
        _ => None,
    }
}

pub fn search_in_content(content: &BookContent, query: &str) -> Vec<SearchHit> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
    }
    let mut hits = Vec::new();
    for ch in &content.chapters {
        let plain = strip_html_tags(&ch.html);
        let plain_lower = plain.to_lowercase();
        let mut start = 0usize;
        let mut count_in_ch = 0usize;
        let mut first_hit: Option<(usize, String)> = None;
        while let Some(pos) = plain_lower[start..].find(&q) {
            let abs = start + pos;
            count_in_ch += 1;
            if first_hit.is_none() {
                let win_start = abs.saturating_sub(60);
                let win_end = (abs + q.len() + 80).min(plain.len());
                // Align to UTF-8 char boundaries
                let mut s_idx = win_start;
                while s_idx > 0 && !plain.is_char_boundary(s_idx) {
                    s_idx -= 1;
                }
                let mut e_idx = win_end;
                while e_idx < plain.len() && !plain.is_char_boundary(e_idx) {
                    e_idx += 1;
                }
                let snippet = plain[s_idx..e_idx].split_whitespace().collect::<Vec<_>>().join(" ");
                first_hit = Some((abs, snippet));
            }
            start = abs + q.len().max(1);
            if count_in_ch > 500 {
                break;
            }
        }
        if let Some((offset, snippet)) = first_hit {
            hits.push(SearchHit {
                chapter_index: ch.index,
                chapter_title: ch.title.clone(),
                snippet,
                match_offset: offset,
                total_in_chapter: count_in_ch,
            });
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn tmp_dir(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("storm_reader_fmt_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn parse_synthetic_epub() {
        let dir = tmp_dir("epub");
        let p = dir.join("sample.epub");
        let f = fs::File::create(&p).unwrap();
        let mut zw = ZipWriter::new(f);
        let opts = SimpleFileOptions::default();
        zw.start_file("mimetype", opts).unwrap();
        zw.write_all(b"application/epub+zip").unwrap();
        zw.start_file("META-INF/container.xml", opts).unwrap();
        zw.write_all(br#"<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"#).unwrap();
        zw.start_file("OEBPS/content.opf", opts).unwrap();
        zw.write_all(br#"<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Storm Chronicles</dc:title><dc:creator>Ivan Petrov</dc:creator><dc:language>ru</dc:language><meta name="calibre:series" content="Aurora"/><meta name="calibre:series_index" content="2"/></metadata><manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="ncx"><itemref idref="ch1"/></spine></package>"#).unwrap();
        zw.start_file("OEBPS/toc.ncx", opts).unwrap();
        zw.write_all(br#"<ncx><navMap><navPoint id="n1"><navLabel><text>Chapter One</text></navLabel><content src="ch1.xhtml"/></navPoint></navMap></ncx>"#).unwrap();
        zw.start_file("OEBPS/ch1.xhtml", opts).unwrap();
        zw.write_all("<html><body><h1>Chapter One</h1><p>Привет мир STORM READER</p><script>alert(1)</script></body></html>".as_bytes()).unwrap();
        zw.finish().unwrap();

        let meta = parse_metadata(&p, "epub").unwrap();
        assert_eq!(meta.title, "Storm Chronicles");
        assert_eq!(meta.authors, vec!["Ivan Petrov"]);
        assert_eq!(meta.series.as_deref(), Some("Aurora"));
        assert_eq!(meta.series_index, Some(2.0));

        let content = load_book_content("test1", &p, "epub").unwrap();
        assert_eq!(content.mode, "reflow");
        assert_eq!(content.chapters.len(), 1);
        assert!(content.chapters[0].html.contains("STORM READER"));
        assert!(!content.chapters[0].html.contains("<script"));
        assert_eq!(search_in_content(&content, "STORM").len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parse_synthetic_fb2_and_fb2_zip() {
        let dir = tmp_dir("fb2");
        let fb2_xml = r##"<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns:l="http://www.w3.org/1999/xlink">
  <description><title-info>
    <genre>sf</genre>
    <author><first-name>Leo</first-name><last-name>Storm</last-name></author>
    <book-title>Cosmic Wind</book-title>
    <annotation><p>Short description here.</p></annotation>
    <sequence name="Galactic" number="1"/>
    <lang>ru</lang>
  </title-info></description>
  <body>
    <section><title><p>Part 1</p></title><p>Hello footnote<a l:href="#n1" type="note">[1]</a> world.</p></section>
  </body>
  <body name="notes">
    <section id="n1"><p>Footnote explanation text.</p></section>
  </body>
</FictionBook>"##;
        let p = dir.join("book.fb2");
        fs::write(&p, fb2_xml.as_bytes()).unwrap();
        let meta = parse_metadata(&p, "fb2").unwrap();
        assert_eq!(meta.title, "Cosmic Wind");
        assert_eq!(meta.authors, vec!["Leo Storm"]);
        assert_eq!(meta.series.as_deref(), Some("Galactic"));
        let content = load_book_content("fb1", &p, "fb2").unwrap();
        assert_eq!(content.chapters.len(), 1);
        assert!(content.footnotes.contains_key("n1"));

        let zp = dir.join("book.fb2.zip");
        let f = fs::File::create(&zp).unwrap();
        let mut zw = ZipWriter::new(f);
        zw.start_file("book.fb2", SimpleFileOptions::default()).unwrap();
        zw.write_all(fb2_xml.as_bytes()).unwrap();
        zw.finish().unwrap();
        assert_eq!(detect_format(&zp).as_deref(), Some("fb2"));
        assert_eq!(parse_metadata(&zp, "fb2").unwrap().title, "Cosmic Wind");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parse_synthetic_docx_odt_rtf_cbz_txt_md_html_pdf_djvu_mobi() {
        let dir = tmp_dir("all");

        // DOCX
        let docx_p = dir.join("doc.docx");
        {
            let mut zw = ZipWriter::new(fs::File::create(&docx_p).unwrap());
            let o = SimpleFileOptions::default();
            zw.start_file("docProps/core.xml", o).unwrap();
            zw.write_all(br#"<cp:coreProperties><dc:title>My Docx</dc:title><dc:creator>Author A</dc:creator></cp:coreProperties>"#).unwrap();
            zw.start_file("word/document.xml", o).unwrap();
            zw.write_all(br#"<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Intro</w:t></w:r></w:p><w:p><w:r><w:t>Paragraph text inside docx.</w:t></w:r></w:p></w:body></w:document>"#).unwrap();
            zw.finish().unwrap();
        }
        assert_eq!(parse_metadata(&docx_p, "docx").unwrap().title, "My Docx");
        assert!(load_book_content("d1", &docx_p, "docx").unwrap().chapters[0].html.contains("Paragraph text"));

        // ODT
        let odt_p = dir.join("doc.odt");
        {
            let mut zw = ZipWriter::new(fs::File::create(&odt_p).unwrap());
            let o = SimpleFileOptions::default();
            zw.start_file("meta.xml", o).unwrap();
            zw.write_all(br#"<office:document-meta><office:meta><dc:title>My ODT</dc:title></office:meta></office:document-meta>"#).unwrap();
            zw.start_file("content.xml", o).unwrap();
            zw.write_all(br#"<office:document-content><office:body><office:text><text:h text:outline-level="1">ODT Ch</text:h><text:p>Hello ODT reader.</text:p></office:text></office:body></office:document-content>"#).unwrap();
            zw.finish().unwrap();
        }
        assert_eq!(parse_metadata(&odt_p, "odt").unwrap().title, "My ODT");
        assert!(load_book_content("o1", &odt_p, "odt").unwrap().chapters[0].html.contains("Hello ODT"));

        // RTF
        let rtf_p = dir.join("doc.rtf");
        fs::write(&rtf_p, br#"{\rtf1\ansi{\info{\title RTF Book}{\author Jane}}\b Hello\b0  RTF \u1055?\par Second line.}"#).unwrap();
        assert_eq!(parse_metadata(&rtf_p, "rtf").unwrap().title, "RTF Book");
        assert!(load_book_content("r1", &rtf_p, "rtf").unwrap().chapters[0].html.contains("Second line"));

        // CBZ
        let cbz_p = dir.join("manga.cbz");
        {
            let mut img = image::RgbaImage::new(4, 4);
            img.put_pixel(0, 0, image::Rgba([255, 0, 0, 255]));
            let mut png = Vec::new();
            image::DynamicImage::ImageRgba8(img).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
            let mut zw = ZipWriter::new(fs::File::create(&cbz_p).unwrap());
            let o = SimpleFileOptions::default();
            zw.start_file("page_10.png", o).unwrap();
            zw.write_all(&png).unwrap();
            zw.start_file("page_2.png", o).unwrap();
            zw.write_all(&png).unwrap();
            zw.finish().unwrap();
        }
        let cbz_c = load_book_content("c1", &cbz_p, "cbz").unwrap();
        assert_eq!(cbz_c.mode, "comic");
        assert_eq!(cbz_c.comic_pages.len(), 2);
        assert_eq!(cbz_c.comic_pages[0].name, "page_2.png");

        // TXT (CP1251)
        let txt_p = dir.join("ru.txt");
        let (encoded, _, _) = encoding_rs::WINDOWS_1251.encode("Глава 1\nПривет из кодировки CP1251!\n\nГлава 2\nВторая глава книги.");
        fs::write(&txt_p, &*encoded).unwrap();
        let txt_c = load_book_content("t1", &txt_p, "txt").unwrap();
        assert!(txt_c.chapters.len() >= 1);
        assert!(txt_c.chapters[0].html.contains("Привет"));

        // Markdown
        let md_p = dir.join("notes.md");
        fs::write(&md_p, "# Heading One\n\nSome **bold** and `code` text.\n\n## Sub\n\n- item 1\n- item 2").unwrap();
        let md_c = load_book_content("m1", &md_p, "md").unwrap();
        assert!(md_c.chapters[0].html.contains("<strong>bold</strong>"));

        // HTML
        let html_p = dir.join("page.html");
        fs::write(&html_p, "<html><head><title>HTML Book</title></head><body><h1>One</h1><p>Body text.</p></body></html>").unwrap();
        assert_eq!(parse_metadata(&html_p, "html").unwrap().title, "HTML Book");

        // PDF metadata scan
        let pdf_p = dir.join("sample.pdf");
        fs::write(&pdf_p, b"%PDF-1.4\n1 0 obj\n<< /Title (Sample PDF Book) /Author (Ada) >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 42 >>\nendobj\n").unwrap();
        let pdf_m = parse_metadata(&pdf_p, "pdf").unwrap();
        assert_eq!(pdf_m.title, "Sample PDF Book");
        assert_eq!(pdf_m.total_pages, 42);

        // DjVu header scan
        let djvu_p = dir.join("scan.djvu");
        let mut djvu = Vec::new();
        djvu.extend_from_slice(b"AT&TFORM");
        djvu.extend_from_slice(&20u32.to_be_bytes());
        djvu.extend_from_slice(b"DJVMDIRM");
        djvu.extend_from_slice(&6u32.to_be_bytes());
        djvu.push(0x01); // bundled
        djvu.extend_from_slice(&15u16.to_be_bytes()); // 15 pages
        djvu.extend_from_slice(&[0, 0, 0]);
        fs::write(&djvu_p, &djvu).unwrap();
        let djvu_m = parse_metadata(&djvu_p, "djvu").unwrap();
        assert_eq!(djvu_m.total_pages, 15);

        // MOBI PalmDOC LZ77 synthetic check
        let decompressed = mobi::palmdoc_decompress(b"Hello\x04test\x80\x20world");
        assert!(!decompressed.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }
}
