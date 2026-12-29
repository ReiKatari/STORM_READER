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
use std::sync::OnceLock;

use regex::Regex;
use zip::ZipArchive;

use crate::models::{BookContent, ParsedMeta, SearchHit};

pub const MAX_ZIP_ENTRY_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_TEXT_DOC_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_MOBI_BYTES: u64 = 128 * 1024 * 1024;

pub fn read_bounded<R: Read>(reader: R, max_bytes: u64) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    reader.take(max_bytes.saturating_add(1)).read_to_end(&mut out).ok()?;
    if out.len() as u64 > max_bytes {
        return None;
    }
    Some(out)
}

pub fn read_file_bounded(path: &Path, max_bytes: u64, label: &str) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Cannot read {label}: {e}"))?;
    if meta.len() > max_bytes {
        return Err(format!(
            "{label} file exceeds size limit ({} MB)",
            max_bytes / (1024 * 1024)
        ));
    }
    let file = fs::File::open(path).map_err(|e| format!("Cannot read {label}: {e}"))?;
    read_bounded(file, max_bytes).ok_or_else(|| {
        format!(
            "{label} file exceeds size limit ({} MB)",
            max_bytes / (1024 * 1024)
        )
    })
}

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
    let lower = html.to_ascii_lowercase();
    let bytes = html.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if !in_tag && lower[i..].starts_with("<script") {
            if let Some(end) = lower[i..].find("</script>") {
                i += end + 9;
                out.push(' ');
                continue;
            } else {
                // Unclosed <script> consumes the remainder without char-boundary slicing risk
                break;
            }
        }
        if !in_tag && lower[i..].starts_with("<style") {
            if let Some(end) = lower[i..].find("</style>") {
                i += end + 8;
                out.push(' ');
                continue;
            } else {
                break;
            }
        }
        let Some(ch) = html[i..].chars().next() else {
            break;
        };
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
    html_unescape(s)
}

pub fn html_unescape(s: &str) -> String {
    static RE_NUM_ENT: OnceLock<Regex> = OnceLock::new();
    let re = RE_NUM_ENT.get_or_init(|| {
        Regex::new(r"&#(?:([0-9]+)|[xX]([0-9a-fA-F]+));").expect("valid entity regex")
    });
    let num_decoded = re.replace_all(s, |c: &regex::Captures| {
        let cp = if let Some(dec) = c.get(1) {
            dec.as_str().parse::<u32>().ok()
        } else if let Some(hex) = c.get(2) {
            u32::from_str_radix(hex.as_str(), 16).ok()
        } else {
            None
        };
        cp.and_then(char::from_u32)
            .map(|ch| ch.to_string())
            .unwrap_or_else(|| c[0].to_string())
    });
    num_decoded
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

pub fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

pub(crate) fn html_has_visible_content(html: &str) -> bool {
    if html.to_ascii_lowercase().contains("<img") {
        return true;
    }
    let plain = strip_html_tags(html);
    plain.chars().any(|c| {
        !c.is_whitespace() && !c.is_control() && c != '\u{00a0}' && c != '\u{200b}' && c != '\u{feff}'
    })
}

fn extract_safe_svg_image_url(raw_val: &str) -> Option<String> {
    let decoded = html_unescape(raw_val);
    let trimmed = decoded.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    let compact: String = trimmed
        .chars()
        .filter(|c| !c.is_control() && !c.is_whitespace())
        .collect::<String>()
        .to_ascii_lowercase();
    if compact.is_empty()
        || compact.starts_with('#')
        || compact.starts_with("javascript:")
        || compact.starts_with("vbscript:")
        || compact.starts_with("livescript:")
        || compact.starts_with("file:")
        || compact.starts_with("\\\\")
        || compact.starts_with("http:")
        || compact.starts_with("https:")
        || compact.starts_with("//")
    {
        return None;
    }
    if compact.starts_with("data:") {
        let allowed_data = compact.starts_with("data:image/png")
            || compact.starts_with("data:image/jpeg")
            || compact.starts_with("data:image/jpg")
            || compact.starts_with("data:image/gif")
            || compact.starts_with("data:image/webp")
            || compact.starts_with("data:image/bmp")
            || compact.starts_with("data:image/avif");
        if !allowed_data {
            return None;
        }
    }
    Some(trimmed.to_string())
}

fn is_full_height_css_value(val_clean: &str) -> bool {
    if matches!(val_clean, "100%" | "100vh" | "100dvh" | "100svh" | "100lvh") {
        return true;
    }
    for unit in ["dvh", "svh", "lvh", "vh"] {
        if let Some(num) = val_clean.strip_suffix(unit) {
            if let Ok(v) = num.trim().parse::<f64>() {
                if v >= 90.0 {
                    return true;
                }
            }
        }
    }
    if let Some(num) = val_clean.strip_suffix('%') {
        if let Ok(v) = num.trim().parse::<f64>() {
            if v >= 99.0 {
                return true;
            }
        }
    }
    false
}

fn sanitize_inline_style(style_val: &str) -> String {
    let mut kept = Vec::new();
    for decl in style_val.split(';') {
        let d = decl.trim();
        if d.is_empty() {
            continue;
        }
        let Some((prop, val)) = d.split_once(':') else {
            continue;
        };
        let prop_l = prop.trim().to_ascii_lowercase();
        let val_l = val.trim().to_ascii_lowercase();
        let val_clean = val_l.split('!').next().unwrap_or(&val_l).trim();
        let drop_decl = matches!(
            prop_l.as_str(),
            "page-break-before" | "page-break-after" | "break-before" | "break-after"
        ) || (matches!(prop_l.as_str(), "height" | "min-height")
            && is_full_height_css_value(val_clean));
        if !drop_decl {
            kept.push(d);
        }
    }
    kept.join("; ")
}

fn replace_empty_spacer(cap: &regex::Captures, re_id: &Regex) -> String {
    let attrs = cap.get(1).map(|m| m.as_str()).unwrap_or("");
    if attrs.trim_end().ends_with('/') {
        return cap[0].to_string();
    }
    if let Some(id_cap) = re_id.captures(attrs) {
        let id_val = id_cap
            .get(1)
            .or_else(|| id_cap.get(2))
            .or_else(|| id_cap.get(3))
            .map(|m| m.as_str())
            .unwrap_or("")
            .trim();
        if !id_val.is_empty() {
            return format!(r#"<span id="{}"></span>"#, html_escape(id_val));
        }
    }
    String::new()
}

fn collapse_empty_spacer_nodes(input: &str) -> String {
    static RE_EMPTY_P: OnceLock<Regex> = OnceLock::new();
    static RE_EMPTY_DIV: OnceLock<Regex> = OnceLock::new();
    static RE_ID_ATTR: OnceLock<Regex> = OnceLock::new();

    let re_empty_p = RE_EMPTY_P.get_or_init(|| {
        Regex::new(
            r"(?is)<p\b([^>]*)>(?:\s|&nbsp;|&#0*160;|&#x0*a0;|&#0*8203;|&#x0*200b;|\u{00a0}|\u{200b}|\u{feff})*</\s*p\s*>",
        )
        .expect("valid empty p regex")
    });
    let re_empty_div = RE_EMPTY_DIV.get_or_init(|| {
        Regex::new(
            r"(?is)<div\b([^>]*)>(?:\s|&nbsp;|&#0*160;|&#x0*a0;|&#0*8203;|&#x0*200b;|\u{00a0}|\u{200b}|\u{feff})*</\s*div\s*>",
        )
        .expect("valid empty div regex")
    });
    let re_id = RE_ID_ATTR.get_or_init(|| {
        Regex::new(r#"(?i)(?:^|\s)id\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s/>]+))"#)
            .expect("valid id attr regex")
    });

    let mut cur = input.to_string();
    for _ in 0..4 {
        let next = {
            let step1 = re_empty_p.replace_all(&cur, |cap: &regex::Captures| {
                replace_empty_spacer(cap, re_id)
            });
            re_empty_div
                .replace_all(&step1, |cap: &regex::Captures| {
                    replace_empty_spacer(cap, re_id)
                })
                .into_owned()
        };
        if next == cur {
            break;
        }
        cur = next;
    }
    cur
}

pub fn sanitize_html(raw: &str) -> String {
    static RE_SVG_BLOCK: OnceLock<Regex> = OnceLock::new();
    static RE_SVG_IMAGE_TAG: OnceLock<Regex> = OnceLock::new();
    static RE_SVG_IMAGE_HREF: OnceLock<Regex> = OnceLock::new();
    static RE_PAIRED_DANGER: OnceLock<Regex> = OnceLock::new();
    static RE_SINGLE_DANGER: OnceLock<Regex> = OnceLock::new();
    static RE_ON_ATTR: OnceLock<Regex> = OnceLock::new();
    static RE_URL_ATTR: OnceLock<Regex> = OnceLock::new();
    static RE_STYLE_URL: OnceLock<Regex> = OnceLock::new();
    static RE_STYLE_ATTR: OnceLock<Regex> = OnceLock::new();
    static RE_SRCSET: OnceLock<Regex> = OnceLock::new();

    let re_svg_block = RE_SVG_BLOCK.get_or_init(|| {
        Regex::new(r"(?is)<(?:[a-z0-9_-]+:)?svg\b[^>]*>.*?</\s*(?:[a-z0-9_-]+:)?svg\s*>")
            .expect("valid svg block regex")
    });
    let re_svg_img_tag = RE_SVG_IMAGE_TAG.get_or_init(|| {
        Regex::new(r"(?is)<(?:[a-z0-9_-]+:)?image\b([^>]*)>").expect("valid svg image tag regex")
    });
    let re_svg_img_href = RE_SVG_IMAGE_HREF.get_or_init(|| {
        Regex::new(r#"(?is)(?:^|[\s/])(?:[a-z0-9_-]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))"#)
            .expect("valid svg image href regex")
    });
    let re_paired = RE_PAIRED_DANGER.get_or_init(|| {
        Regex::new(r"(?is)<(script|style|iframe|object|embed|applet|form|svg|math|template|noscript)\b[^>]*>.*?</\s*(?:script|style|iframe|object|embed|applet|form|svg|math|template|noscript)\s*>").expect("valid danger paired regex")
    });
    let re_single = RE_SINGLE_DANGER.get_or_init(|| {
        Regex::new(r"(?is)</?\s*(script|style|iframe|object|embed|applet|form|input|button|select|textarea|meta|link|base|svg|math|template|frame|frameset)\b[^>]*>").expect("valid danger single regex")
    });
    let re_on = RE_ON_ATTR.get_or_init(|| {
        Regex::new(r#"(?is)(?:[\s/]+)on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)"#).expect("valid on* regex")
    });
    let re_url = RE_URL_ATTR.get_or_init(|| {
        Regex::new(r#"(?is)(?:[\s/]+)(href|src|action|formaction|data|xlink:href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#).expect("valid url attr regex")
    });
    let re_style_url = RE_STYLE_URL.get_or_init(|| {
        Regex::new(r"(?is)url\s*\([^)]*\)").expect("valid css url regex")
    });
    let re_style_attr = RE_STYLE_ATTR.get_or_init(|| {
        Regex::new(r#"(?is)([\s/]+)style\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid inline style attr regex")
    });
    let re_srcset = RE_SRCSET.get_or_init(|| {
        Regex::new(r#"(?is)(?:[\s/]+)srcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)"#).expect("valid srcset regex")
    });

    // Preserve SVG-wrapped cover/illustration <image> blocks as standard <figure><img>
    let s = re_svg_block.replace_all(raw, |cap: &regex::Captures| {
        let block = &cap[0];
        let mut urls: Vec<String> = Vec::new();
        for img_cap in re_svg_img_tag.captures_iter(block) {
            let attrs = img_cap.get(1).map(|m| m.as_str()).unwrap_or("");
            for href_cap in re_svg_img_href.captures_iter(attrs) {
                let raw_val = href_cap
                    .get(1)
                    .or_else(|| href_cap.get(2))
                    .or_else(|| href_cap.get(3))
                    .map(|m| m.as_str())
                    .unwrap_or("");
                if let Some(safe_url) = extract_safe_svg_image_url(raw_val) {
                    urls.push(safe_url);
                    break;
                }
            }
        }
        if urls.is_empty() {
            String::new()
        } else {
            let mut out = String::new();
            for u in urls {
                out.push_str(
                    r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src=""#,
                );
                out.push_str(&html_escape(&u));
                out.push_str(r#"" alt=""/></figure>"#);
            }
            out
        }
    });

    let s = re_paired.replace_all(&s, "");
    let s = re_single.replace_all(&s, "");
    let s = re_on.replace_all(&s, " ");
    let s = re_srcset.replace_all(&s, " ");
    let s = re_url.replace_all(&s, |cap: &regex::Captures| {
        let attr = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let val = cap
            .get(2)
            .or_else(|| cap.get(3))
            .or_else(|| cap.get(4))
            .map(|m| m.as_str())
            .unwrap_or("");
        let decoded = html_unescape(val);
        let compact: String = decoded
            .chars()
            .filter(|c| !c.is_control() && !c.is_whitespace())
            .collect::<String>()
            .to_ascii_lowercase();
        let attr_l = attr.to_ascii_lowercase();
        let dangerous_scheme = compact.starts_with("javascript:")
            || compact.starts_with("vbscript:")
            || compact.starts_with("livescript:")
            || compact.starts_with("data:text/html")
            || compact.starts_with("data:image/svg")
            || compact.starts_with("data:application/xhtml")
            || compact.starts_with("file:")
            || compact.starts_with("\\\\");
        // Block external network fetches on resource attributes (zero IP/tracking-pixel leak)
        let external_resource = matches!(attr_l.as_str(), "src" | "data" | "poster" | "xlink:href")
            && (compact.starts_with("http:")
                || compact.starts_with("https:")
                || compact.starts_with("//"));
        if dangerous_scheme || external_resource {
            if attr_l == "href" {
                format!(r##" {attr}="#""##)
            } else {
                String::new()
            }
        } else {
            cap[0].to_string()
        }
    });
    let s = re_style_url.replace_all(&s, "none");
    let s = re_style_attr.replace_all(&s, |cap: &regex::Captures| {
        let lead = cap.get(1).map(|m| m.as_str()).unwrap_or(" ");
        let (quote, val) = if let Some(m) = cap.get(2) {
            ('"', m.as_str())
        } else if let Some(m) = cap.get(3) {
            ('\'', m.as_str())
        } else {
            return String::new();
        };
        let cleaned = sanitize_inline_style(val);
        if cleaned.is_empty() {
            String::new()
        } else {
            format!("{lead}style={quote}{cleaned}{quote}")
        }
    });
    collapse_empty_spacer_nodes(&s)
}

pub fn sanitize_svg(raw: &str) -> String {
    static RE_SVG_BAD: OnceLock<Regex> = OnceLock::new();
    static RE_SVG_ON: OnceLock<Regex> = OnceLock::new();
    static RE_SVG_EXT: OnceLock<Regex> = OnceLock::new();
    let re_bad = RE_SVG_BAD.get_or_init(|| {
        Regex::new(r"(?is)<(script|foreignObject|iframe|object|embed|link|meta)\b[^>]*>.*?</\s*(?:script|foreignObject|iframe|object|embed|link|meta)\s*>|</?\s*(?:script|foreignObject|iframe|object|embed|link|meta)\b[^>]*>").expect("valid svg bad regex")
    });
    let re_on = RE_SVG_ON.get_or_init(|| {
        Regex::new(r#"(?is)(?:[\s/]+)on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)"#).expect("valid svg on regex")
    });
    let re_ext = RE_SVG_EXT.get_or_init(|| {
        Regex::new(r#"(?is)(?:[\s/]+)(?:xlink:)?href\s*=\s*(?:"\s*(?:https?:|javascript:|data:text|//)[^"]*"|'\s*(?:https?:|javascript:|data:text|//)[^']*')"#).expect("valid svg ext regex")
    });
    let s = re_bad.replace_all(raw, "");
    let s = re_on.replace_all(&s, " ");
    re_ext.replace_all(&s, " ").into_owned()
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
    if let Ok(e) = za.by_name(&target) {
        return read_bounded(e, MAX_ZIP_ENTRY_BYTES);
    }
    let lower_target = target.to_ascii_lowercase();
    for i in 0..za.len() {
        let Ok(e) = za.by_index(i) else { continue };
        if e.name().replace('\\', "/").to_ascii_lowercase() == lower_target {
            return read_bounded(e, MAX_ZIP_ENTRY_BYTES);
        }
    }
    None
}

pub fn extract_original_cover(path: &Path, format: &str) -> Option<Vec<u8>> {
    if let Ok(meta) = parse_metadata(path, format) {
        if let Some(bytes) = meta.cover_bytes {
            if bytes.len() > 256 {
                return Some(bytes);
            }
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
    let q_chars: Vec<char> = query.trim().chars().flat_map(|c| c.to_lowercase()).collect();
    if q_chars.is_empty() {
        return Vec::new();
    }
    let q_len = q_chars.len();
    let mut hits = Vec::new();
    for ch in &content.chapters {
        let plain = strip_html_tags(&ch.html);
        // Build folded chars while tracking exact original UTF-8 char index for each folded char
        let orig_chars: Vec<char> = plain.chars().collect();
        let mut folded: Vec<char> = Vec::with_capacity(orig_chars.len());
        let mut folded_to_orig: Vec<usize> = Vec::with_capacity(orig_chars.len());
        for (idx, oc) in orig_chars.iter().enumerate() {
            for lc in oc.to_lowercase() {
                folded.push(lc);
                folded_to_orig.push(idx);
            }
        }
        if folded.len() < q_len {
            continue;
        }
        let mut pos = 0usize;
        let mut count_in_ch = 0usize;
        let mut first_hit: Option<(usize, String)> = None;
        while pos + q_len <= folded.len() {
            if folded[pos..pos + q_len] == q_chars[..] {
                count_in_ch += 1;
                if first_hit.is_none() {
                    let orig_pos = folded_to_orig[pos];
                    let orig_end = folded_to_orig[pos + q_len - 1] + 1;
                    let win_s = orig_pos.saturating_sub(60);
                    let win_e = (orig_end + 80).min(orig_chars.len());
                    let snippet: String = orig_chars[win_s..win_e]
                        .iter()
                        .collect::<String>()
                        .split_whitespace()
                        .collect::<Vec<_>>()
                        .join(" ");
                    first_hit = Some((orig_pos, snippet));
                }
                pos += q_len.max(1);
                if count_in_ch > 500 {
                    break;
                }
            } else {
                pos += 1;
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
        assert_eq!(content.chapters.len(), 2);
        assert_eq!(content.chapters[0].title, "Аннотация");
        assert!(content.chapters[0].html.contains("Short description here."));
        assert_eq!(content.chapters[1].title, "Part 1");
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

    #[test]
    fn sanitize_html_blocks_xss_and_tracking_pixels() {
        let evil = r#"<p>Hello</p><svg/onload=alert(1)></svg><script>alert(1)</script ><a href="&#106;avascript:alert(1)">Click</a><img src="https://tracker.example/p.png" alt="x"/><div style="background:url(https://evil.example/bg.png)">ok</div><details open/ontoggle=alert(2)>hi</details>"#;
        let clean = sanitize_html(evil);
        let lower = clean.to_ascii_lowercase();
        assert!(!lower.contains("<script"), "script survived: {clean}");
        assert!(!lower.contains("<svg"), "svg survived: {clean}");
        assert!(!lower.contains("onload"), "onload survived: {clean}");
        assert!(!lower.contains("ontoggle"), "ontoggle survived: {clean}");
        assert!(!lower.contains("javascript:"), "javascript: survived: {clean}");
        assert!(!lower.contains("tracker.example"), "tracking pixel survived: {clean}");
        assert!(!lower.contains("evil.example"), "css url survived: {clean}");
        assert!(clean.contains("Hello"));
    }

    #[test]
    fn search_handles_unicode_case_folding_safely() {
        let content = BookContent {
            book_id: "u1".to_string(),
            format: "txt".to_string(),
            mode: "reflow".to_string(),
            title: "Unicode".to_string(),
            authors: vec![],
            chapters: vec![crate::models::BookChapter {
                index: 0,
                id: "c0".to_string(),
                title: "Глава".to_string(),
                href: "c0".to_string(),
                html: "<p>İstanbul Straße Привет мир и İIİI</p>".to_string(),
                word_count: 5,
            }],
            toc: vec![],
            footnotes: std::collections::BTreeMap::new(),
            comic_pages: vec![],
            total_pages: 1,
            word_count: 5,
            drm_protected: false,
            warning: None,
            raw_url: None,
            description: None,
        };
        let h1 = search_in_content(&content, "привет");
        assert_eq!(h1.len(), 1);
        let h2 = search_in_content(&content, "straße");
        assert_eq!(h2.len(), 1);
        let h3 = search_in_content(&content, "i̇");
        let _ = h3;
    }

    #[test]
    fn strip_html_tags_handles_unclosed_script_and_style_with_cyrillic_utf8() {
        let s1 = strip_html_tags("<p>Привет</p><script>текст на русском без закрытия");
        assert!(s1.contains("Привет"));
        assert!(!s1.contains("текст"));
        let s2 = strip_html_tags("<p>Мир</p><style>кириллица { color: red; }");
        assert!(s2.contains("Мир"));
        assert!(!s2.contains("кириллица"));
    }

    #[test]
    fn rtf_supports_utf8_bin_and_coalesced_bold_runs() {
        let tmp = std::env::temp_dir().join(format!("storm_rtf_w1_{}.rtf", std::process::id()));
        let rtf = "{\\rtf1\\ansi\\ansicpg65001 {\\b Привет мир}\\bin4 XXXX\\par Вторая строка}";
        fs::write(&tmp, rtf.as_bytes()).unwrap();
        let content = load_book_content("rtf_w1", &tmp, "rtf").unwrap();
        let _ = fs::remove_file(&tmp);
        let html = &content.chapters[0].html;
        assert!(html.contains("<strong>Привет мир</strong>"), "html={html}");
        assert!(!html.contains("XXXX"), "bin payload leaked: {html}");
        assert!(html.contains("Вторая строка"), "html={html}");
    }

    #[test]
    fn sanitize_html_preserves_svg_cover_images_and_strips_vector_only_svg() {
        let html = r#"<div class="cover"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 600 900"><image width="600" height="900" xlink:href="images/cover.jpg"/></svg><svg viewBox="0 0 100 100"><image href="images/a.png"/><image href='images/b.png'/></svg><svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg><svg><image xlink:href="javascript:alert(1)"/></svg></div>"#;
        let clean = sanitize_html(html);
        assert!(!clean.to_ascii_lowercase().contains("<svg"), "svg survived: {clean}");
        assert!(
            clean.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="images/cover.jpg" alt=""/></figure>"#),
            "xlink cover missing: {clean}"
        );
        assert!(
            clean.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="images/a.png" alt=""/></figure>"#),
            "first multi svg image missing: {clean}"
        );
        assert!(
            clean.contains(r#"<figure class="epub-cover-figure"><img class="epub-cover-img" src="images/b.png" alt=""/></figure>"#),
            "second multi svg image missing: {clean}"
        );
        assert!(!clean.to_ascii_lowercase().contains("javascript:"), "js leaked: {clean}");
        assert!(!clean.contains("<path"), "vector svg survived: {clean}");
    }

    #[test]
    fn sanitize_html_strips_layout_breaking_inline_styles_and_empty_spacers() {
        let html = "<div style=\"page-break-before: always; height: 100vh; color: #222; min-height: 100vh; break-after: page; height: 100%\"><p>Real text</p><p class=\"caption-spacer\">&nbsp;</p><p>&#160;</p><p>\u{00a0}</p><div class=\"spacer\">   </div><hr/><p>* * *</p><p><br/></p></div><div style=\"page-break-after: always; break-before: column; height: 100vh\">Keep me</div>";
        let clean = sanitize_html(html);
        let lower = clean.to_ascii_lowercase();
        assert!(!lower.contains("page-break-before"), "page-break-before survived: {clean}");
        assert!(!lower.contains("page-break-after"), "page-break-after survived: {clean}");
        assert!(!lower.contains("break-before"), "break-before survived: {clean}");
        assert!(!lower.contains("break-after"), "break-after survived: {clean}");
        assert!(!lower.contains("100vh"), "100vh survived: {clean}");
        assert!(!lower.contains("100%"), "100% survived: {clean}");
        assert!(clean.contains("color: #222"), "safe inline style lost: {clean}");
        assert!(!clean.contains("caption-spacer"), "empty nbsp spacer survived: {clean}");
        assert!(!clean.contains("spacer"), "empty div spacer survived: {clean}");
        assert!(clean.contains("<hr/>"), "scene break hr lost: {clean}");
        assert!(clean.contains("* * *"), "scene break asterisks lost: {clean}");
        assert!(clean.contains("<p><br/></p>"), "explicit br lost: {clean}");
        assert!(clean.contains("<div>Keep me</div>"), "empty style attr not cleaned: {clean}");
    }

    #[test]
    fn palmdoc_decompress_caps_bomb_safely() {
        // Repeated back-reference attempting huge expansion
        let mut bomb = vec![b'A', b'B', b'C', b'D'];
        for _ in 0..8000 {
            bomb.push(0x80);
            bomb.push(0x0F); // dist=1, len=10
        }
        let out = mobi::palmdoc_decompress(&bomb);
        assert!(out.len() <= 4 * 1024 * 1024);
    }
}
