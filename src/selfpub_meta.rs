use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::formats;
use crate::models::BookContent;

const GENRES_JSON: &str = include_str!("selfpub_genres.json");

pub const PROOF_CHOICE_OWNER_ARCHIVE: &str = "OWNER_ARCHIVE";
pub const AUDIOBOOK_NONE: &str = "without_audiobook";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SelfPubGenreEntry {
    pub id: u64,
    pub name: String,
    #[serde(default)]
    pub cat: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SelfPubTagEntry {
    pub id: u64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfPubAutoMeta {
    pub title: String,
    pub annotation: String,
    pub genres: Vec<SelfPubGenreEntry>,
    pub tag_candidates: Vec<String>,
    pub tags: Vec<SelfPubTagEntry>,
    pub age: u8,
    pub age_reason: String,
    pub obscene_language: bool,
    pub obscene_matches: Vec<String>,
    pub lgbt_mark: bool,
    pub lgbt_matches: Vec<String>,
    pub cover_available: bool,
    pub proof_choice: String,
    pub audiobook_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfPubVerifyItem {
    pub field: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub ok: bool,
    pub expected: String,
    pub actual: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SelfPubVerifyReport {
    pub all_verified: bool,
    pub items: Vec<SelfPubVerifyItem>,
}

pub fn bundled_genres() -> &'static [SelfPubGenreEntry] {
    static CATALOG: OnceLock<Vec<SelfPubGenreEntry>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str::<Vec<SelfPubGenreEntry>>(GENRES_JSON).unwrap_or_default()
    })
}

fn re_tags() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"(?is)<[^>]+>").expect("valid tag regex"))
}

fn re_ws() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"\s+").expect("valid ws regex"))
}

fn re_word_ru_en() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"[a-zа-яё][a-zа-яё0-9-]*").expect("valid word regex"))
}

fn strip_emojis_and_bad_dashes(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\u{2012}' | '\u{2013}' | '\u{2014}' | '\u{2015}' => out.push('-'),
            '\u{2026}' => out.push_str("..."),
            '\u{00A0}' => out.push(' '),
            c if ('\u{1F000}'..='\u{1FAFF}').contains(&c)
                || ('\u{2600}'..='\u{27BF}').contains(&c)
                || c == '\u{FE0F}'
                || c == '\u{200D}' => {}
            c => out.push(c),
        }
    }
    out
}

pub fn clean_plain_text(raw: &str) -> String {
    let no_tags = re_tags().replace_all(raw, " ");
    let decoded = formats::html_unescape(&no_tags);
    let cleaned = strip_emojis_and_bad_dashes(&decoded);
    re_ws().replace_all(&cleaned, " ").trim().to_string()
}

pub fn clean_plain_text_multiline(raw: &str) -> String {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<String> = normalized
        .split('\n')
        .map(clean_plain_text)
        .filter(|l| !l.is_empty())
        .collect();
    if lines.is_empty() {
        clean_plain_text(raw)
    } else {
        lines.join("\n")
    }
}

pub fn trim_at_sentence_or_word(text: &str, max_chars: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= max_chars {
        return text.to_string();
    }
    let slice: String = chars[..max_chars].iter().collect();
    if let Some(pos) = slice.rfind(['.', '!', '?']) {
        let candidate = slice[..=pos].trim();
        if candidate.chars().count() >= 70 {
            return candidate.to_string();
        }
    }
    if let Some(pos) = slice.rfind(' ') {
        let mut s = slice[..pos].trim_end_matches([',', ';', ':', '-', ' ']).to_string();
        if !s.ends_with('.') && !s.ends_with('!') && !s.ends_with('?') {
            s.push_str("...");
        }
        return s;
    }
    slice.trim().to_string()
}

pub fn collect_full_plain_text(content: &BookContent) -> String {
    let mut parts = Vec::with_capacity(content.chapters.len() + 2);
    if !content.title.is_empty() {
        parts.push(content.title.clone());
    }
    if let Some(desc) = &content.description {
        parts.push(clean_plain_text(desc));
    }
    for ch in &content.chapters {
        let t = clean_plain_text(&ch.html);
        if !t.is_empty() {
            parts.push(t);
        }
    }
    parts.join("\n")
}

pub fn extract_book_annotation(
    book_title: &str,
    book_desc: Option<&str>,
    content: &BookContent,
) -> String {
    // 1. Metadata description (content.description or library book.description)
    for opt in [content.description.as_deref(), book_desc] {
        if let Some(raw) = opt {
            let clean = clean_plain_text(raw);
            if clean.chars().count() >= 70 {
                return trim_at_sentence_or_word(&clean, 990);
            }
        }
    }

    // 2. Dedicated annotation / titlepage / duplicate-book-title chapter detected inside manuscript
    let bt_norm = clean_plain_text(book_title).to_lowercase();
    for ch in &content.chapters {
        let tl = ch.title.to_lowercase();
        let tl_norm = clean_plain_text(&ch.title).to_lowercase();
        let hl = ch.href.to_lowercase();
        let hlow = ch.html.to_lowercase();
        let is_dup_title_front = content.chapters.len() > 1
            && ch.index <= 2
            && ch.word_count <= 350
            && !bt_norm.is_empty()
            && tl_norm == bt_norm
            && !hl.contains("cover");
        let is_ann = tl.contains("аннотац")
            || tl.contains("annotation")
            || tl.contains("synopsis")
            || tl.contains("blurbs")
            || tl == "о книге"
            || tl.contains("титул")
            || hl.contains("annotation")
            || hl.contains("synopsis")
            || hl.contains("titlepage")
            || hl.contains("/title.")
            || hl == "title.xhtml"
            || hl == "title.htm"
            || hlow.contains("epub:type=\"titlepage\"")
            || hlow.contains("epub:type='titlepage'")
            || hlow.contains("class=\"annotation\"")
            || hlow.contains("class=\"book-annotation\"")
            || hlow.contains("class=\"titlepage-annotation\"")
            || hlow.contains("<h2>аннотация</h2>")
            || hlow.contains("<h1>аннотация</h1>")
            || is_dup_title_front;
        if is_ann {
            static RE_ANN_EL: OnceLock<Regex> = OnceLock::new();
            let re_ann_el = RE_ANN_EL.get_or_init(|| {
                Regex::new(r#"(?is)<(?:p|div)\b[^>]*class\s*=\s*["'][^"']*(?:book-annotation|titlepage-annotation|\bannotation\b)[^"']*["'][^>]*>(.*?)</(?:p|div)>"#)
                    .expect("valid ann element regex")
            });
            let explicit_parts: Vec<String> = re_ann_el
                .captures_iter(&ch.html)
                .filter_map(|c| c.get(1).map(|m| clean_plain_text(m.as_str())))
                .filter(|s| !s.is_empty())
                .collect();
            let explicit_joined = explicit_parts.join("\n");
            if explicit_joined.chars().count() >= 70 {
                return trim_at_sentence_or_word(&explicit_joined, 990);
            }

            static RE_STRIP_H: OnceLock<Regex> = OnceLock::new();
            let re_strip_h = RE_STRIP_H.get_or_init(|| {
                Regex::new(r"(?is)<h[1-6][^>]*>.*?</h[1-6]>").expect("valid heading strip regex")
            });
            let without_headings = re_strip_h.replace_all(&ch.html, " ");
            let plain_no_h = clean_plain_text(&without_headings);
            let plain = if plain_no_h.chars().count() >= 70 {
                plain_no_h
            } else {
                clean_plain_text(&ch.html)
            };
            // Remove leading heading label "Аннотация" or book title prefix if present
            let mut stripped = plain
                .strip_prefix("Аннотация")
                .or_else(|| plain.strip_prefix("АННОТАЦИЯ"))
                .or_else(|| plain.strip_prefix("Annotation"))
                .or_else(|| plain.strip_prefix("О книге"))
                .unwrap_or(&plain)
                .trim_start_matches([':', '-', '.', ' ']);
            let bt = book_title.trim();
            if !bt.is_empty() {
                if let Some(after_t) = stripped.strip_prefix(bt) {
                    let cand = after_t.trim_start_matches([':', '-', '.', ' ']);
                    if cand.chars().count() >= 70 {
                        stripped = cand;
                    }
                }
            }
            if stripped.chars().count() >= 70 {
                return trim_at_sentence_or_word(stripped, 990);
            }
        }
    }

    // 3. Inline annotation inside first chapter before story heading
    if let Some(ch0) = content.chapters.first() {
        let lower = ch0.html.to_lowercase();
        if let Some(ann_pos) = lower.find("аннотац") {
            let after = &ch0.html[ann_pos..];
            let plain = clean_plain_text(after);
            let stripped = plain
                .trim_start_matches(|c: char| !c.is_whitespace())
                .trim_start_matches([':', '-', '.', ' ']);
            if stripped.chars().count() >= 70 {
                return trim_at_sentence_or_word(stripped, 990);
            }
        }
    }

    // 4. Synthesize from opening narrative text
    let mut excerpt_parts = Vec::new();
    let mut total_chars = 0usize;
    for ch in &content.chapters {
        let plain = clean_plain_text(&ch.html);
        if plain.chars().count() < 40 {
            continue;
        }
        excerpt_parts.push(plain.clone());
        total_chars += plain.chars().count();
        if total_chars >= 480 {
            break;
        }
    }
    let combined = excerpt_parts.join(" ");
    if combined.chars().count() >= 70 {
        return trim_at_sentence_or_word(&combined, 990);
    }

    // 5. Fallback padded annotation (guarantees SelfPub min 70 chars)
    let base = if combined.is_empty() {
        book_desc.map(clean_plain_text).unwrap_or_default()
    } else {
        combined
    };
    let mut out = if base.is_empty() {
        format!("Книга \"{}\" - художественное произведение, подготовленное к публикации в библиотеке STORM READER.", book_title.trim())
    } else {
        format!("{} - {}", book_title.trim(), base)
    };
    while out.chars().count() < 75 {
        out.push_str(" Подготовлено к чтению и публикации на платформе SelfPub.");
    }
    trim_at_sentence_or_word(&out, 990)
}

fn is_profanity_allowlisted(w: &str) -> bool {
    const SAFE_SUBSTRS: &[&str] = &[
        "страхуй", "подстрахуй", "застрахуй", "перестрахуй", "недострахуй",
        "скипидар", "употребл", "оскорбл", "колебл", "истребл", "углубл",
        "потребл", "расслабл", "приспособл", "заглубл", "воплощ", "ослабл",
        "влюбл", "полюбл", "обновл", "разграбл", "обособл", "огрубл",
        "рубл", "сабл", "стебл", "гребл", "ансамбл", "бляшк", "блях",
        "психу", "хлеб", "небес", "ребен", "ребят", "тебя", "себя",
        "лебед", "дебют", "мебел", "треб", "хребет", "учеб", "погреб",
        "жереб", "серебр", "дебет", "шлюпк", "небол", "лечеб", "волшеб",
        "служеб", "судеб", "врачеб", "ущерб", "герб", "верб", "серб",
        "щебн", "стебел", "амеб", "гриб", "гиб", "рыб", "улыб", "шибан",
        "ошиба", "небо", "щебе", "скреб", "греб", "чебо", "небы",
        "ибо", "либо", "погиб", "сгиб", "пробел", "пробег", "пробк",
        "пробл", "небл", "небреж", "худоба", "художник", "худож", "хутор",
        "хулиг", "худощ", "худш", "хуже", "худет", "худеть",
        "пицц", "пиастр", "пингвин", "писк", "эпиз", "трапез", "непосред",
        "серебрян", "безымян", "колыбел", "погибел", "пробеж", "забег",
        "оббег", "добег", "прибег", "убег", "разбег", "взбеш", "обеща",
        "вебин", "вебс", "уеби", "небыт",
        "shitsu", "scunthorpe", "asset", "assistant", "pass", "classic",
        "mishit", "shitake", "shiitake", "shithead_ignore_none",
    ];
    if SAFE_SUBSTRS.iter().any(|p| w.contains(p)) {
        // Guard: "shitsu" etc. safe, "uеби" is profane so exclude it below
        if !w.contains("уеби") && !w.contains("уёби") {
            return true;
        }
    }
    matches!(
        w,
        "веб" | "неб" | "геб" | "дебил" | "дебила" | "дебилы" | "небе" | "хлеба" | "сереб"
            | "корабли" | "кораблей" | "рубли" | "рублей" | "земля" | "гребля" | "сабля"
            | "скорбля" | "корбля" | "пила" | "худа" | "худой" | "худые" | "худых"
            | "худую" | "худо" | "художественный" | "пахуч" | "нехудо" | "психика"
            | "охудеть" | "страхуют" | "страхует" | "страхуем" | "страхуешь"
            | "scunt" | "cuntries" | "shitake" | "pushit"
    )
}

pub fn detect_obscene_language(full_text: &str) -> (bool, Vec<String>) {
    static RE_RU_MAT: OnceLock<Regex> = OnceLock::new();
    static RE_EN_MAT: OnceLock<Regex> = OnceLock::new();

    let re_ru = RE_RU_MAT.get_or_init(|| {
        Regex::new(
            r"(?i)^(?:(?:по|на|за|про|от|до|вы|пере|под|раз|разъ|об|объ|с|съ|у|в|при|о|не|а|ни)?(?:ху[йяюеёи][а-яё]*|пизд[а-яё]*|бля(?:д|т)[а-яё]*|еб[ауё][а-яё]*|ёб[ауианл][а-яё]*|ебн[уиеа][а-яё]*|ёбн[а-яё]*|ебл[иоау][а-яё]*|ебат[а-яё]*|ебуч[а-яё]*|ебан[а-яё]*|ёбан[а-яё]*|долбо[её]б[а-яё]*|муда[кч][а-яё]*|мудил[а-яё]*|пидор[а-яё]*|пидар[а-яё]*)|бля|нах|пох)$"
        ).expect("valid ru profanity regex")
    });
    let re_en = RE_EN_MAT.get_or_init(|| {
        Regex::new(
            r"(?i)^(?:motherfuck\w*|fuck\w*|shit(?:ty|head|hole|s|ting|ted)?|cunt\w*|bitch\w*|asshole\w*)$"
        ).expect("valid en profanity regex")
    });

    let lower = full_text.to_lowercase();
    let mut hits: Vec<String> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    for m in re_word_ru_en().find_iter(&lower) {
        let w = m.as_str();
        if w.chars().count() < 3 || is_profanity_allowlisted(w) {
            continue;
        }
        // Extra safety: prevent matching common Russian words ending in -еб / -ебл / -бля
        if w.starts_with("еб") && !w.starts_with("еба") && !w.starts_with("ебу") && !w.starts_with("ебн") && !w.starts_with("ебл") {
            continue;
        }
        if re_ru.is_match(w) || re_en.is_match(w) {
            // Double-check Russian safe prefixes around "еб"
            if (w.contains("теб") || w.contains("себ") || w.contains("неб") || w.contains("реб")
                || w.contains("леб") || w.contains("деб") || w.contains("меб") || w.contains("греб")
                || w.contains("треб") || w.contains("стеб") || w.contains("учеб") || w.contains("хреб")
                || w.contains("жереб") || w.contains("погреб") || w.contains("сереб") || w.contains("ущерб")
                || w.contains("вошеб") || w.contains("волшеб") || w.contains("судеб") || w.contains("служеб")
                || w.contains("врачеб") || w.contains("лечеб") || w.contains("потреб") || w.contains("истреб")
                || w.contains("оскорб") || w.contains("колеб") || w.contains("употреб") || w.contains("расслаб")
                || w.contains("ослаб") || w.contains("приспособ") || w.contains("обнов") || w.contains("влюб")
                || w.contains("полюб") || w.contains("разграб") || w.contains("заглуб") || w.contains("углуб"))
                && !w.contains("выеб")
                && !w.contains("заеб")
                && !w.contains("наеб")
                && !w.contains("проеб")
                && !w.contains("разъеб")
                && !w.contains("съеб")
                && !w.contains("уеб")
                && !w.contains("подъеб")
                && !w.contains("долбоеб")
                && !w.contains("долбоёб")
            {
                continue;
            }
            if seen.insert(w.to_string()) && hits.len() < 8 {
                hits.push(w.to_string());
            }
        }
    }
    (!hits.is_empty(), hits)
}

fn is_lgbt_allowlisted(w: &str) -> bool {
    const SAFE: &[&str] = &[
        "сергей", "сергее", "сергею", "сергеем", "сергея",
        "алексей", "алексея", "алексею", "алексеем",
        "елисей", "елисея", "елисею", "елисеем",
        "гейзер", "геймер", "геймплей", "гейша", "гейш", "гейт",
        "апогей", "перигей", "эгейск", "гея", "гею", "геей", "гейдар",
        "сергеев", "богейм", "геине",
    ];
    SAFE.iter().any(|p| w.starts_with(p) || w.contains(p))
}

pub fn detect_lgbt_mark(full_text: &str) -> (bool, Vec<String>) {
    static RE_PHRASE: OnceLock<Regex> = OnceLock::new();
    static RE_WORD: OnceLock<Regex> = OnceLock::new();

    let re_phrase = RE_PHRASE.get_or_init(|| {
        Regex::new(
            r"(?i)(?:однопол[а-яё]*\s+(?:любов[а-яё]*|брак[а-яё]*|отношени[а-яё]*|связ[а-яё]*|пар[а-яё]*|роман[а-яё]*|секс[а-яё]*)|нетрадиционн[а-яё]*\s+(?:ориентац[а-яё]*|сексуальн[а-яё]*|отношени[а-яё]*)|каминг-?аут[а-яё]*|гей-?(?:пар[а-яё]*|клуб[а-яё]*|прайд[а-яё]*|сообществ[а-яё]*|парад[а-яё]*|отношени[а-яё]*|брак[а-яё]*)|same-sex\s+(?:marriage|love|relationship|couple|partner))"
        ).expect("valid lgbt phrase regex")
    });
    let re_word = RE_WORD.get_or_init(|| {
        Regex::new(
            r"(?i)^(?:гомосексуал[а-яё]*|лесбиян[а-яё]*|бисексуал[а-яё]*|трансгендер[а-яё]*|транссексуал[а-яё]*|лгбт[а-яё]*|квир[а-яё]*|ге[йяюем]|геи|геев|геям|геями|геях|гомик[а-яё]*|lgbtq?\w*|homosexual\w*|lesbian\w*|bisexual\w*|transgender\w*|transsexual\w*)$"
        ).expect("valid lgbt word regex")
    });

    let lower = full_text.to_lowercase();
    let mut hits: Vec<String> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();

    for m in re_phrase.find_iter(&lower) {
        let s = m.as_str().trim().to_string();
        if seen.insert(s.clone()) && hits.len() < 8 {
            hits.push(s);
        }
    }
    for m in re_word_ru_en().find_iter(&lower) {
        let w = m.as_str();
        if w.chars().count() < 3 || is_lgbt_allowlisted(w) {
            continue;
        }
        // Guard standalone "гея" (Greek Earth goddess Gaia) unless paired with unambiguous terms
        if w == "гея" {
            continue;
        }
        if re_word.is_match(w) && seen.insert(w.to_string()) && hits.len() < 8 {
            hits.push(w.to_string());
        }
    }
    (!hits.is_empty(), hits)
}

fn contains_word_prefix(haystack: &str, needle: &str) -> bool {
    if needle.is_empty() {
        return false;
    }
    let mut start = 0usize;
    while let Some(rel) = haystack[start..].find(needle) {
        let pos = start + rel;
        let prev_ok = if pos == 0 {
            true
        } else {
            haystack[..pos]
                .chars()
                .next_back()
                .map(|c| !c.is_alphanumeric())
                .unwrap_or(true)
        };
        if prev_ok {
            return true;
        }
        start = pos + needle.len();
    }
    false
}

fn count_word_prefix_hits(haystack: &str, needle: &str, max_hits: usize) -> usize {
    if needle.is_empty() || max_hits == 0 {
        return 0;
    }
    let mut count = 0usize;
    let mut start = 0usize;
    while count < max_hits {
        let Some(rel) = haystack[start..].find(needle) else {
            break;
        };
        let pos = start + rel;
        let prev_ok = if pos == 0 {
            true
        } else {
            haystack[..pos]
                .chars()
                .next_back()
                .map(|c| !c.is_alphanumeric())
                .unwrap_or(true)
        };
        if prev_ok {
            count += 1;
        }
        start = pos + needle.len();
    }
    count
}

const KIDS_GENRE_IDS: &[u64] = &[1135, 1138, 1130, 1132, 1129, 1128, 1136];
const STRICT_SIXTEEN_GENRE_IDS: &[u64] = &[1906, 1907, 1114, 1113, 1110];
const ALL_SIXTEEN_GENRE_IDS: &[u64] = &[1906, 1907, 1110, 1113, 1114, 1902, 1120, 1903];
const ADULT_TERMS: &[&str] = &[
    "суицид", "самоубийств", "наркотик", "героин", "кокаин", "передозировк",
    "изнасилован", "расчленен", "расчленён", "оргия", "постельная сцена",
    "обнаженная грудь", "страстно целовал", "стонал от удовольств", "эротическ",
    "жестокая пытка", "вырвал сердце", "вскрыл вены", "повесилс",
];
const KIDS_TERMS: &[&str] = &[
    "сказк", "волшеб", "щенок", "котенок", "котёнок", "пушист", "малыш",
    "девятилетн", "восьмилетн", "семилетн", "шестилетн", "десятилетн",
    "принцесс", "гномик", "фея", "игрушк", "школьник", "детск",
    "ребятишк", "зверят", "добрые приключения", "сказочн",
];
const SIXTEEN_TERMS: &[&str] = &[
    "убийств", "убийц", "труп", "кровь", "крови", "кровав", "мертвец", "смерть",
    "призрак", "кошмар", "ужас", "мистик", "проклят", "могил", "кладбищ", "маньяк",
    "преступлен", "пистолет", "выстрел", "нож", "рана", "пытки", "страх", "тьма",
    "алкогол", "водк", "виски", "сигарет", "курил", "пьян", "война", "окоп",
    "жутк", "зловещ", "привиден", "склеп", "покойник", "безуми", "оккульт", "демон", "чудовищ",
];

fn is_pure_age_marker(s: &str) -> bool {
    matches!(s.trim(), "0+" | "6+" | "12+" | "16+" | "18+")
}

pub fn extract_explicit_age_marker(text: &str) -> Option<u8> {
    static RE_AGE: OnceLock<Regex> = OnceLock::new();
    let re = RE_AGE.get_or_init(|| Regex::new(r"(18|16|12|6|0)\+").expect("valid age regex"));
    let mut best: Option<u8> = None;
    for cap in re.captures_iter(text) {
        let Some(m) = cap.get(0) else {
            continue;
        };
        let prev_ok = text[..m.start()]
            .chars()
            .next_back()
            .map_or(true, |c| !c.is_alphanumeric() && c != '.' && c != '+');
        let next_ok = text[m.end()..]
            .chars()
            .next()
            .map_or(true, |c| !c.is_ascii_digit() && c != '+');
        if prev_ok && next_ok {
            if let Some(val) = cap.get(1).and_then(|g| g.as_str().parse::<u8>().ok()) {
                best = Some(best.map_or(val, |p| p.max(val)));
            }
        }
    }
    best
}

pub fn extract_age_from_dedicated_field(text: &str) -> Option<u8> {
    if let Some(a) = extract_explicit_age_marker(text) {
        return Some(a);
    }
    static RE_BARE_AGE: OnceLock<Regex> = OnceLock::new();
    let re = RE_BARE_AGE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(18|16|12|6|0)\s*(?:\+|-|лет|years?)?\s*$")
            .expect("valid bare age regex")
    });
    re.captures(text)
        .and_then(|c| c.get(1))
        .and_then(|g| g.as_str().parse::<u8>().ok())
}

pub fn extract_explicit_book_age_rating(
    book_desc: Option<&str>,
    meta_genres: &[String],
    content: &BookContent,
) -> Option<u8> {
    let mut best: Option<u8> = None;
    let mut absorb = |text: &str| {
        if let Some(a) = extract_explicit_age_marker(text) {
            best = Some(best.map_or(a, |p| p.max(a)));
        }
    };

    for mg in meta_genres {
        absorb(mg);
    }
    if let Some(desc) = book_desc {
        absorb(desc);
    }
    if let Some(desc) = content.description.as_deref() {
        absorb(desc);
    }

    for ch in &content.chapters {
        let hl = ch.href.to_ascii_lowercase();
        let tl = ch.title.trim().to_lowercase();
        let hlow = ch.html.to_ascii_lowercase();
        let is_frontmatter = (ch.index <= 2 && ch.word_count <= 350)
            || hl.contains("title")
            || hl.contains("annot")
            || hl.contains("cover")
            || hl.contains("copyright")
            || hl.contains("colophon")
            || hl.contains("front")
            || tl.contains("аннотац")
            || tl.contains("титул")
            || tl.contains("обложк")
            || tl.contains("выходные")
            || hlow.contains("titlepage")
            || hlow.contains("book-annotation");
        if is_frontmatter {
            let plain = clean_plain_text(&ch.html);
            absorb(&plain);
        } else if ch.index == 0 {
            let plain = clean_plain_text(&ch.html);
            let head: String = plain.chars().take(1200).collect();
            absorb(&head);
        }
    }

    best
}

pub fn classify_age_rating(
    full_text: &str,
    genres: &[SelfPubGenreEntry],
    obscene: bool,
    lgbt: bool,
) -> (u8, String) {
    classify_age_rating_with_explicit(full_text, genres, obscene, lgbt, None)
}

pub fn classify_age_rating_with_explicit(
    full_text: &str,
    genres: &[SelfPubGenreEntry],
    obscene: bool,
    lgbt: bool,
    explicit_age: Option<u8>,
) -> (u8, String) {
    if obscene && lgbt {
        return (18, "Нецензурная лексика и упоминание нетрадиционных установок (18+)".to_string());
    }
    if obscene {
        return (18, "Обнаружена нецензурная лексика (обязательно 18+)".to_string());
    }
    if lgbt {
        return (18, "Обнаружено упоминание нетрадиционных сексуальных установок (обязательно 18+)".to_string());
    }

    let genre_ids: BTreeSet<u64> = genres.iter().map(|g| g.id).collect();
    if [1946u64, 1948, 1949, 1513, 1930].iter().any(|id| genre_ids.contains(id)) {
        return (18, "Эротический жанр (18+)".to_string());
    }

    let lower = full_text.to_lowercase();
    let adult_score: usize = ADULT_TERMS.iter().filter(|t| contains_word_prefix(&lower, t)).count();
    if adult_score >= 2 {
        return (18, "Взрослые сцены / насилие / наркотики (18+)".to_string());
    }

    if explicit_age == Some(18) {
        return (18, "Возрастное ограничение указано в метаданных книги (18+)".to_string());
    }

    let kids_hits: usize = KIDS_TERMS.iter().filter(|t| contains_word_prefix(&lower, t)).count();
    let has_kids_genre = KIDS_GENRE_IDS.iter().any(|id| genre_ids.contains(id));

    let has_strict_sixteen_genre = STRICT_SIXTEEN_GENRE_IDS.iter().any(|id| genre_ids.contains(id));
    let has_horror_or_sixteen_genre = ALL_SIXTEEN_GENRE_IDS.iter().any(|id| genre_ids.contains(id));
    let sixteen_hits: usize = SIXTEEN_TERMS.iter().filter(|t| contains_word_prefix(&lower, t)).count();

    if explicit_age == Some(16) {
        return (16, String::new());
    }

    if let Some(exp) = explicit_age {
        let has_horror_adult_markers = adult_score >= 1 || sixteen_hits >= 4;
        if has_strict_sixteen_genre && has_horror_adult_markers {
            return (16, String::new());
        }
        return (exp, String::new());
    }

    // Unconditional 16+ floor whenever Mysticism (1906), Horror (1907), Thriller (1114), or Action (1113/1110) is resolved
    if has_strict_sixteen_genre {
        return (16, String::new());
    }

    if (!has_kids_genre || sixteen_hits >= 6)
        && (has_horror_or_sixteen_genre || sixteen_hits >= 4)
    {
        return (16, String::new());
    }

    let twelve_genres = [1914u64, 1913, 1912, 1909, 1109, 1920, 1921, 1922, 1923, 1927, 1929, 1119, 1123, 1823, 1512, 2062];
    let twelve_terms = [
        "детектив", "расследован", "тайна", "загадк", "космос", "планет", "магия",
        "дракон", "эльф", "поединок", "сражен", "опасность", "любовь", "поцелуй",
        "интриг", "приключен", "экспедици", "подземель",
    ];
    let twelve_hits: usize = twelve_terms.iter().filter(|t| contains_word_prefix(&lower, t)).count();

    if (has_kids_genre && !has_horror_or_sixteen_genre && kids_hits >= 2 && sixteen_hits < 3)
        || (kids_hits >= 4 && !has_horror_or_sixteen_genre && sixteen_hits == 0)
    {
        return (6, String::new());
    }
    if twelve_genres.iter().any(|id| genre_ids.contains(id)) || twelve_hits >= 3 {
        return (12, String::new());
    }

    if !has_horror_or_sixteen_genre
        && sixteen_hits == 0
        && (lower.contains("азбука") || lower.contains("стишок") || (has_kids_genre && lower.contains("малыш")))
    {
        return (0, String::new());
    }

    (12, String::new())
}

struct GenreRule {
    id: u64,
    keywords: &'static [&'static str],
    meta_codes: &'static [&'static str],
}

const GENRE_RULES: &[GenreRule] = &[
    GenreRule {
        id: 1138, // Сказки
        keywords: &["сказк", "волшебн", "пушист", "заколдован", "принцесс", "котенок", "котёнок", "щенок", "гномик", "фея", "лесной домик", "fairy tale"],
        meta_codes: &["child_tale", "tales", "fairytale"],
    },
    GenreRule {
        id: 1130, // Детская фантастика
        keywords: &["девятилетн", "восьмилетн", "семилетн", "шестилетн", "десятилетн", "волшебный хрусталик", "малыш", "юный герой", "школьник", "детская фантастика", "детское фэнтези"],
        meta_codes: &["child_sf", "children_fantasy"],
    },
    GenreRule {
        id: 1132, // Детские приключения
        keywords: &["детские приключения", "добрые приключения", "пушист", "юный искатель", "веселые приключения", "весёлые приключения", "ребятишк", "непосед", "зверят"],
        meta_codes: &["child_adv"],
    },
    GenreRule {
        id: 1135, // Книги для детей
        keywords: &["для детей", "детская книга", "детская литература", "детский рассказ", "сказочн", "малышам", "children's book", "for children"],
        meta_codes: &["children", "child_prose", "kids"],
    },
    GenreRule {
        id: 1129, // Детская проза
        keywords: &["детская проза", "школьн", "каникул", "одноклассник", "первоклассник", "котенок", "котёнок", "щенок", "ребятишк"],
        meta_codes: &["child_prose"],
    },
    GenreRule {
        id: 1128, // Детская познавательная и развивающая литература
        keywords: &["детская энциклопеди", "познавательн", "интересные факты", "наука для детей", "почемучка"],
        meta_codes: &["child_education"],
    },
    GenreRule {
        id: 1906, // Мистика
        keywords: &["мистик", "призрак", "потусторон", "паранормал", "экстрасенс", "привиден", "фантом", "проклят", "одержим", "оккульт", "камертон", "зазор", "эхо", "шепот", "шёпот", "пульс", "тень", "теней", "сверхъестеств", "готическ", "готик", "призрачн", "нечист", "ритуал", "загробн", "двойник", "колдовств"],
        meta_codes: &["sf_mystic", "mystic", "mystery", "paranormal"],
    },
    GenreRule {
        id: 1907, // Ужасы
        keywords: &["ужас", "хоррор", "кошмар", "жуть", "жутью", "жутк", "зловещ", "монстр", "тварь", "чудовищ", "мертвец", "мертв", "покойник", "могил", "кладбищ", "кровь", "крови", "тьма", "мрак", "страх", "безуми", "маньяк", "труп", "зомби", "демон", "ад", "склеп", "horror"],
        meta_codes: &["sf_horror", "horror", "thriller_horror"],
    },
    GenreRule {
        id: 1114, // Триллеры
        keywords: &["триллер", "напряжен", "саспенс", "угроз", "ловушк", "исчезновен", "свидетел", "погоня", "маньяк", "параной", "психологическ", "слежк", "опасн", "жертв", "шантаж", "преследова", "загадк", "тайна", "тишин", "thriller"],
        meta_codes: &["thr_thriller", "thriller", "det_thriller", "suspense"],
    },
    GenreRule {
        id: 1904, // Современная русская литература
        keywords: &["современ", "роман", "повест", "психолог", "жизнь", "судьб", "человек", "память", "одиноч", "музык", "виолончел", "оркестр", "квартет", "театр", "город", "квартир", "больниц", "осень", "москва", "петербург"],
        meta_codes: &["prose_contemporary", "prose_rus_contemporary", "contemporary", "fiction"],
    },
    GenreRule {
        id: 1123, // Современные детективы
        keywords: &["детектив", "следовател", "расследован", "улик", "преступлен", "полици", "убийств", "алиби", "подозреваем", "дело", "допрос", "свидетел", "опер", "экспертиз", "detective"],
        meta_codes: &["det_classic", "det_modern", "det_police", "crime", "detective"],
    },
    GenreRule {
        id: 1119, // Классические детективы
        keywords: &["сыщик", "дедукц", "особняк", "убийство", "загадка", "поместь", "дворецк", "наследств", "яд"],
        meta_codes: &["det_classic"],
    },
    GenreRule {
        id: 1113, // Криминальные боевики
        keywords: &["криминал", "мафия", "банда", "киллер", "нарко", "перестрелк", "вор", "ограблен", "рэкет", "авторитет"],
        meta_codes: &["det_crime", "crime"],
    },
    GenreRule {
        id: 1110, // Боевики
        keywords: &["боевик", "спецназ", "оперативник", "перестрелк", "взрыв", "штурм", "автомат", "снайпер", "бой", "наемник", "наёмник"],
        meta_codes: &["det_action", "action"],
    },
    GenreRule {
        id: 1914, // Научная фантастика
        keywords: &["научн", "фантастик", "нейросеть", "андроид", "робот", "клон", "квантов", "телепорт", "эксперимент", "лаборатор", "ученый", "учёный", "вирус", "искусственный интеллект", "sci-fi"],
        meta_codes: &["sf", "sf_science", "scifi", "science fiction"],
    },
    GenreRule {
        id: 1913, // Космическая фантастика
        keywords: &["космос", "космическ", "галактик", "звездолет", "звездолёт", "корабл", "орбит", "планет", "станци", "марс", "астероид", "инопланет", "гиперпрыж", "space"],
        meta_codes: &["sf_space", "space opera"],
    },
    GenreRule {
        id: 1912, // Киберпанк
        keywords: &["киберпанк", "имплант", "хакер", "корпораци", "неон", "матриц", "виртуальн", "нейроинтерфейс", "киборг", "сеть", "cyberpunk"],
        meta_codes: &["sf_cyberpunk", "cyberpunk"],
    },
    GenreRule {
        id: 1916, // Социальная фантастика
        keywords: &["антиутопи", "тоталитар", "постапокалипс", "бункер", "выживан", "обществ", "режим", "катастроф", "дистоп"],
        meta_codes: &["sf_social", "dystopia"],
    },
    GenreRule {
        id: 1917, // Стимпанк
        keywords: &["стимпанк", "дирижабл", "паров", "шестерен", "механическ", "викториан", "автоматон", "steampunk"],
        meta_codes: &["sf_steampunk", "steampunk"],
    },
    GenreRule {
        id: 1915, // Попаданцы
        keywords: &["попадан", "другой мир", "перенес", "очнулся в", "прошлое", "временн"],
        meta_codes: &["sf_etc", "isekai"],
    },
    GenreRule {
        id: 1109, // Боевая фантастика
        keywords: &["экзоскелет", "штурмовик", "бластер", "армада", "десант", "звездный флот", "лазер"],
        meta_codes: &["sf_action"],
    },
    GenreRule {
        id: 1922, // Городское фэнтези
        keywords: &["городское фэнтези", "магия", "ведьм", "оборотен", "чародей", "артефакт", "портал", "заклинани", "изнанк", "метро", "нежить"],
        meta_codes: &["sf_fantasy_city", "urban fantasy"],
    },
    GenreRule {
        id: 1921, // Героическое фэнтези
        keywords: &["фэнтези", "эльф", "гном", "орк", "королевств", "меч", "замок", "рыцар", "маг", "волшебн", "колдун", "пророчеств", "fantasy"],
        meta_codes: &["sf_fantasy", "sf_heroic", "fantasy"],
    },
    GenreRule {
        id: 1920, // Боевое фэнтези
        keywords: &["клинок", "демоническ", "армия тьмы", "осада", "берсерк", "легион", "маг огня"],
        meta_codes: &["sf_fantasy_action"],
    },
    GenreRule {
        id: 1925, // Книги про вампиров
        keywords: &["вампир", "упыр", "кровопийц", "клан ночи", "клыки", "vampire"],
        meta_codes: &["vampire"],
    },
    GenreRule {
        id: 1929, // Фэнтези про драконов
        keywords: &["дракон", "виверн", "ящер", "пламя дракона", "dragon"],
        meta_codes: &["dragon"],
    },
    GenreRule {
        id: 1927, // Любовное фэнтези
        keywords: &["любовное фэнтези", "истинная пара", "невеста дракона", "лорд", "академия магии"],
        meta_codes: &["love_fantasy", "romantasy"],
    },
    GenreRule {
        id: 1981, // Магические академии
        keywords: &["академи", "адепт", "ректорат", "факультет магии", "ректор"],
        meta_codes: &["magic_academy"],
    },
    GenreRule {
        id: 1928, // Русское фэнтези
        keywords: &["славян", "богатыр", "леший", "домовой", "кикимор", "ведунь", "русь", "волхв"],
        meta_codes: &["rus_fantasy"],
    },
    GenreRule {
        id: 1923, // Детективное фэнтези
        keywords: &["магический детектив", "инквизитор", "некромант", "тайна ордена", "дознавател"],
        meta_codes: &["det_fantasy"],
    },
    GenreRule {
        id: 1901, // Историческая литература
        keywords: &["историческ", "импери", "век", "царь", "князь", "дворян", "эпох", "революц", "средневеков", "античн", "historical"],
        meta_codes: &["prose_history", "historical"],
    },
    GenreRule {
        id: 1902, // Книги о войне
        keywords: &["война", "фронт", "окоп", "солдат", "офицер", "полк", "дивизи", "танк", "артиллери", "победа", "штаб"],
        meta_codes: &["prose_military", "war"],
    },
    GenreRule {
        id: 1512, // Современные любовные романы
        keywords: &["любов", "романти", "поцелуй", "сердц", "страсть", "ревность", "измена", "нежност", "свидан", "отношени", "мужчин", "женщин", "romance"],
        meta_codes: &["love_contemporary", "love", "romance"],
    },
    GenreRule {
        id: 1511, // Остросюжетные любовные романы
        keywords: &["опасная любовь", "мафиози", "телохранител", "плен", "месть", "босс"],
        meta_codes: &["love_detective"],
    },
    GenreRule {
        id: 1508, // Исторические любовные романы
        keywords: &["герцог", "графин", "бал", "корсет", "карет", "поместье", "маркиз"],
        meta_codes: &["love_history"],
    },
    GenreRule {
        id: 1948, // Эротическая литература
        keywords: &["эротик", "страстн", "обнажен", "ласк", "оргазм", "сексуал", "тела сплелись", "erotica"],
        meta_codes: &["love_erotica", "erotica"],
    },
    GenreRule {
        id: 1953, // Юмористическая проза
        keywords: &["юмор", "сатира", "смешн", "анекдот", "комеди", "хохот", "шутк", "ирони", "курьез", "humor"],
        meta_codes: &["humor", "humor_prose"],
    },
    GenreRule {
        id: 1918, // Юмористическая фантастика
        keywords: &["ироничная фантастика", "смешной пришелец", "абсурд", "пароди"],
        meta_codes: &["sf_humor"],
    },
    GenreRule {
        id: 1823, // Книги о приключениях
        keywords: &["приключен", "экспедиц", "путешеств", "джунгл", "карта", "клад", "сокровищ", "остров", "поход", "выживан", "adventure"],
        meta_codes: &["adv_history", "adventure", "adv_modern"],
    },
    GenreRule {
        id: 1825, // Морские приключения
        keywords: &["корабль", "море", "океан", "капитан", "парус", "шторм", "пират", "маяк", "бухта"],
        meta_codes: &["adv_maritime"],
    },
    GenreRule {
        id: 1819, // Стихи и поэзия
        keywords: &["стихотворени", "поэзи", "рифм", "строф", "поэма", "баллад", "poetry"],
        meta_codes: &["poetry"],
    },
    GenreRule {
        id: 1820, // Пьесы и драматургия
        keywords: &["пьеса", "действие первое", "акт первый", "явление", "монолог", "ремарка", "драматург"],
        meta_codes: &["dramaturgy"],
    },
    GenreRule {
        id: 1828, // Биографии и мемуары
        keywords: &["мемуар", "биограф", "воспоминани", "дневник", "автобиограф"],
        meta_codes: &["nonf_biography", "biography"],
    },
    GenreRule {
        id: 1832, // Публицистика
        keywords: &["публицист", "эссе", "исследовани", "общество", "политик", "экономик", "анализ"],
        meta_codes: &["nonf_publicism", "nonfiction"],
    },
    GenreRule {
        id: 2060, // Легкая проза
        keywords: &["рассказ", "новелл", "истори", "уютн", "тепл", "мечта", "встреча", "дружб"],
        meta_codes: &["prose_short"],
    },
    GenreRule {
        id: 2062, // Young adult
        keywords: &["подросток", "старшеклассн", "выпускной", "первая любовь", "колледж", "буллинг", "школа"],
        meta_codes: &["ya", "young_adult"],
    },
    GenreRule {
        id: 1903, // Контркультура
        keywords: &["андеграунд", "маргинал", "панк", "наркоман", "бродяг", "безумие", "психодел"],
        meta_codes: &["prose_counter"],
    },
];

pub fn classify_genres(
    title: &str,
    meta_genres: &[String],
    annotation: &str,
    full_text: &str,
    catalog: &[SelfPubGenreEntry],
) -> Vec<SelfPubGenreEntry> {
    let by_id: BTreeMap<u64, &SelfPubGenreEntry> = catalog.iter().map(|g| (g.id, g)).collect();
    let title_l = title.to_lowercase();
    let ann_l = annotation.to_lowercase();
    let text_l = full_text.to_lowercase();
    let meta_l: Vec<String> = meta_genres.iter().map(|s| s.to_lowercase()).collect();

    let mut scores: BTreeMap<u64, u64> = BTreeMap::new();

    // Direct metadata exact/substring matching against entire 911-genre catalog
    for mg in &meta_l {
        let mg_trim = mg.trim();
        if mg_trim.chars().count() < 3 || is_pure_age_marker(mg_trim) {
            continue;
        }
        for g in catalog {
            let gn = g.name.to_lowercase();
            if gn == mg_trim || (mg_trim.chars().count() >= 5 && (gn.contains(mg_trim) || mg_trim.contains(&gn))) {
                *scores.entry(g.id).or_insert(0) += 60;
            }
        }
    }

    // Weighted rule dictionary
    for rule in GENRE_RULES {
        if !by_id.contains_key(&rule.id) {
            continue;
        }
        let is_kids_rule = KIDS_GENRE_IDS.contains(&rule.id);
        let mut sc = 0u64;
        let mut has_meta_code = false;
        let mut distinct_kw_hits = 0usize;
        for mc in rule.meta_codes {
            if meta_l.iter().any(|m| m.contains(mc)) {
                sc += 55;
                has_meta_code = true;
            }
        }
        for kw in rule.keywords {
            let mut hit_this_kw = false;
            if contains_word_prefix(&title_l, kw) {
                sc += 28;
                hit_this_kw = true;
            }
            if contains_word_prefix(&ann_l, kw) {
                sc += 18;
                hit_this_kw = true;
            }
            let body_hits = count_word_prefix_hits(&text_l, kw, 40) as u64;
            if body_hits > 0 {
                sc += body_hits * 2;
                hit_this_kw = true;
            }
            if hit_this_kw {
                distinct_kw_hits += 1;
            }
        }
        // Require genuinely kids-specific context (metadata code, title+ann match, or >=2 distinct kids cues)
        if is_kids_rule && !has_meta_code && distinct_kw_hits < 2 && sc < 28 {
            continue;
        }
        if sc > 0 {
            *scores.entry(rule.id).or_insert(0) += sc;
        }
    }

    // Suppress incidental kids-genre matches when horror/mysticism/thriller/adult cues exist
    let has_explicit_kids_meta = meta_l.iter().any(|m| {
        m.contains("child_")
            || m.contains("детск")
            || m.contains("для детей")
            || m.contains("сказк")
            || m.contains("children")
            || m.contains("kids")
            || m.contains("fairytale")
    });
    let dark_genre_score: u64 = [1906u64, 1907, 1114, 1113, 1110, 1948, 1946, 1949, 1513, 1930, 1903]
        .iter()
        .filter_map(|id| scores.get(id))
        .copied()
        .sum();
    let dark_text_hits: usize = SIXTEEN_TERMS
        .iter()
        .filter(|t| contains_word_prefix(&text_l, t))
        .count()
        + ADULT_TERMS
            .iter()
            .filter(|t| contains_word_prefix(&text_l, t))
            .count()
            * 3;
    if !has_explicit_kids_meta && (dark_genre_score >= 16 || dark_text_hits >= 3) {
        for kid_id in KIDS_GENRE_IDS {
            scores.remove(kid_id);
        }
    }

    let mut ranked: Vec<(u64, u64)> = scores.into_iter().collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

    let mut chosen: Vec<SelfPubGenreEntry> = Vec::with_capacity(3);
    let mut seen: BTreeSet<u64> = BTreeSet::new();
    for (id, _sc) in ranked {
        if chosen.len() >= 3 {
            break;
        }
        if let Some(entry) = by_id.get(&id) {
            if seen.insert(id) {
                chosen.push((*entry).clone());
            }
        }
    }

    // Guaranteed backfill so count is ALWAYS exactly 3 valid leaf genre IDs
    let fallback_ids: &[u64] = if seen.contains(&1906) || seen.contains(&1907) {
        &[1114, 1906, 1907, 1904]
    } else if seen.contains(&1914) || seen.contains(&1913) || seen.contains(&1912) {
        &[1914, 1916, 1114, 1904]
    } else if seen.contains(&1921) || seen.contains(&1922) || seen.contains(&1929) {
        &[1921, 1922, 1823, 1904]
    } else if seen.contains(&1123) || seen.contains(&1119) {
        &[1114, 1123, 1904, 2060]
    } else {
        &[1904, 2060, 1114, 1906]
    };
    for &fid in fallback_ids {
        if chosen.len() >= 3 {
            break;
        }
        if seen.insert(fid) {
            if let Some(entry) = by_id.get(&fid) {
                chosen.push((*entry).clone());
            }
        }
    }
    for g in catalog {
        if chosen.len() >= 3 {
            break;
        }
        if seen.insert(g.id) {
            chosen.push(g.clone());
        }
    }
    chosen
}

pub fn extract_tag_candidates(
    title: &str,
    meta_tags: &[String],
    annotation: &str,
    full_text: &str,
    genres: &[SelfPubGenreEntry],
) -> Vec<String> {
    let combined = format!(
        "{} {} {}",
        title.to_lowercase(),
        annotation.to_lowercase(),
        full_text.to_lowercase()
    );

    const THEME_TAGS: &[(&[&str], &str)] = &[
        (&["мистик", "призрак", "потусторон", "паранормал", "камертон", "зазор", "эхо"], "мистический триллер"),
        (&["хоррор", "ужас", "кошмар", "жуть", "монстр", "кладбищ", "мертвец"], "хоррор"),
        (&["психолог", "безуми", "разум", "галлюцин", "память", "травм", "страх"], "психологический триллер"),
        (&["музык", "виолончел", "скрипк", "пианин", "оркестр", "концерт", "симфон", "ноты", "звук", "камертон"], "музыка"),
        (&["тайна", "загадк", "секрет", "шифр", "скрыт"], "тайны и загадки"),
        (&["расследован", "детектив", "улик", "полиц", "следовател", "свидетел"], "расследование"),
        (&["убийств", "преступлен", "труп", "маньяк", "кровь"], "криминал"),
        (&["мрачн", "тьма", "мрак", "безысход", "тишин", "тень", "теней", "осень"], "мрачная атмосфера"),
        (&["одиноч", "отчужден", "пустот"], "одиночество"),
        (&["любов", "романти", "поцелуй", "страсть", "ревность"], "любовь"),
        (&["драма", "судьб", "утрат", "боль", "переживан"], "драма"),
        (&["космос", "звездолет", "галактик", "планет", "орбит"], "космос"),
        (&["робот", "андроид", "киборг", "нейросеть", "имплант", "искусственный интеллект"], "киберпанк"),
        (&["постапокалипс", "бункер", "выживан", "катастроф", "руин"], "выживание"),
        (&["магия", "ведьм", "чародей", "заклинани", "портал", "артефакт"], "магия"),
        (&["дракон", "виверн"], "драконы"),
        (&["вампир", "упыр", "клыки"], "вампиры"),
        (&["оборотен", "волк"], "оборотни"),
        (&["приключен", "экспедиц", "путешеств", "клад", "остров"], "приключения"),
        (&["война", "фронт", "солдат", "окоп", "бой"], "война"),
        (&["истори", "век", "импери", "царь", "дворян"], "история"),
        (&["юмор", "сатира", "смешн", "ирони"], "юмор"),
        (&["подрост", "школ", "колледж"], "подростки"),
        (&["город", "квартира", "метро", "улиц", "петербург", "москв"], "современность"),
        (&["сверхъестеств", "проклят", "ритуал", "потусторон"], "сверхъестественное"),
    ];

    let mut scored: Vec<(usize, String)> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();

    for mt in meta_tags {
        let clean = mt.trim().to_lowercase();
        let is_machine_code = clean.is_ascii() && clean.contains('_');
        if !clean.is_empty()
            && clean != "самиздат"
            && !is_pure_age_marker(&clean)
            && !is_machine_code
            && seen.insert(clean.clone())
        {
            scored.push((100, clean));
        }
    }

    for (kws, tag_label) in THEME_TAGS {
        let hits: usize = kws
            .iter()
            .map(|kw| combined.matches(kw).take(30).count())
            .sum();
        if hits > 0 && seen.insert(tag_label.to_string()) {
            scored.push((hits, tag_label.to_string()));
        }
    }

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let mut out: Vec<String> = scored.into_iter().map(|(_, s)| s).collect();

    for g in genres {
        let gl = g.name.to_lowercase();
        if seen.insert(gl.clone()) {
            out.push(gl);
        }
    }

    for fallback in [
        "триллер",
        "драма",
        "тайны и загадки",
        "психология",
        "современность",
        "классика",
        "остросюжетный",
    ] {
        if out.len() >= 12 {
            break;
        }
        if seen.insert(fallback.to_string()) {
            out.push(fallback.to_string());
        }
    }

    out.truncate(15);
    out
}

pub const CURATED_SELFPUB_TAGS: &[&str] = &[
    "авторская сказка", "альтернативная история", "апокалипсис", "артефакты", "атмосферная проза",
    "бестселлер", "биография", "боевая фантастика", "боевик", "вампиры",
    "ведьмы", "великая отечественная война", "виртуальная реальность", "война", "волшебство",
    "волшебные существа", "выживание", "городское фэнтези", "готика", "городская проза",
    "детектив", "детская дружба", "детская литература", "детская сказка", "детская фантастика", "детские приключения",
    "добрые истории", "дракон", "драконы", "драма", "дружба", "дружба и верность",
    "духовный рост", "житейские истории", "загадки прошлого", "иной мир", "интриги",
    "ирония", "искусственный интеллект", "историческая проза", "исторический детектив", "история",
    "киберпанк", "классика", "классика ужасов", "комедия", "короткие рассказы", "космос",
    "космическая фантастика", "криминал", "квест", "легенды", "личная эффективность",
    "любовь", "любовная история", "любовное фэнтези", "магическая академия", "магическое фэнтези", "магия",
    "мелодрама", "мемуары", "мистика", "мистический триллер", "мифология",
    "мрачная атмосфера", "музыка", "научная фантастика", "нейросети", "неожиданный финал",
    "новелла", "нуар", "оборотни", "одиночество", "опасные приключения",
    "остросюжетный", "открытый финал", "параллельные миры", "паранормальное", "первая любовь",
    "подростки", "поиск себя", "попаданцы", "постапокалипсис", "поэзия",
    "правдивые истории", "преодоление себя", "приключенческая фантастика", "приключения", "призраки", "проза",
    "прошлое", "психология", "психологическая драма", "психологический триллер", "путешествия",
    "путешествия во времени", "расследование", "рассказы", "реализм", "роман",
    "романтика", "русская литература", "саспенс", "сатира", "сверхъестественное",
    "секреты", "семейная драма", "семейные ценности", "сказка", "славянское фэнтези",
    "современная проза", "современность", "социальная фантастика", "стимпанк", "страшилки и ужастики", "судьба",
    "тайны и загадки", "темное фэнтези", "триллер", "ужасы", "философия",
    "фантастика", "фантастические рассказы", "фантастический боевик", "фэнтези", "хоррор", "чудеса", "школа",
    "шпионский триллер", "экспедиция", "юмор", "young adult", "эзотерика",
];

pub fn search_local_tags(query: &str, limit: usize) -> Vec<SelfPubTagEntry> {
    let ql = query.trim().to_lowercase();
    CURATED_SELFPUB_TAGS
        .iter()
        .filter(|name| ql.is_empty() || name.to_lowercase().contains(&ql))
        .take(limit)
        .map(|name| SelfPubTagEntry {
            // id=0 signals unresolved local suggestion so SelfPubClient resolves real server tag_id by name
            id: 0,
            name: (*name).to_string(),
        })
        .collect()
}

pub fn analyze_book(
    book_title: &str,
    book_desc: Option<&str>,
    meta_genres: &[String],
    content: &BookContent,
    catalog: &[SelfPubGenreEntry],
    cover_available: bool,
) -> SelfPubAutoMeta {
    let active_catalog = if catalog.is_empty() {
        bundled_genres()
    } else {
        catalog
    };
    let title = if content.title.trim().is_empty() {
        book_title.trim().to_string()
    } else {
        content.title.trim().to_string()
    };
    let annotation = extract_book_annotation(&title, book_desc, content);
    let full_text = collect_full_plain_text(content);
    let genres = classify_genres(&title, meta_genres, &annotation, &full_text, active_catalog);
    let (obscene_language, obscene_matches) = detect_obscene_language(&full_text);
    let (lgbt_mark, lgbt_matches) = detect_lgbt_mark(&full_text);
    let explicit_age = extract_explicit_book_age_rating(book_desc, meta_genres, content);
    let (age, age_reason) = classify_age_rating_with_explicit(
        &full_text,
        &genres,
        obscene_language,
        lgbt_mark,
        explicit_age,
    );
    let tag_candidates = extract_tag_candidates(&title, meta_genres, &annotation, &full_text, &genres);

    SelfPubAutoMeta {
        title,
        annotation,
        genres,
        tag_candidates,
        tags: Vec::new(),
        age,
        age_reason,
        obscene_language,
        obscene_matches,
        lgbt_mark,
        lgbt_matches,
        cover_available,
        proof_choice: PROOF_CHOICE_OWNER_ARCHIVE.to_string(),
        audiobook_type: AUDIOBOOK_NONE.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::BookChapter;

    fn sample_content(title: &str, desc: Option<&str>, body: &str) -> BookContent {
        BookContent {
            book_id: "t1".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: title.to_string(),
            authors: vec!["Автор".to_string()],
            chapters: vec![BookChapter {
                index: 0,
                id: "ch1".to_string(),
                title: "Глава 1".to_string(),
                href: "ch1.xhtml".to_string(),
                html: format!("<p>{body}</p>"),
                word_count: body.split_whitespace().count(),
            }],
            toc: vec![],
            footnotes: BTreeMap::new(),
            comic_pages: vec![],
            total_pages: 10,
            word_count: body.split_whitespace().count(),
            drm_protected: false,
            warning: None,
            raw_url: None,
            description: desc.map(|s| s.to_string()),
        }
    }

    #[test]
    fn bundled_genres_has_911_unique_ids() {
        let cat = bundled_genres();
        assert_eq!(cat.len(), 911);
        let ids: BTreeSet<u64> = cat.iter().map(|g| g.id).collect();
        assert_eq!(ids.len(), 911);
        assert!(ids.contains(&1906));
        assert!(ids.contains(&1907));
        assert!(ids.contains(&1114));
    }

    #[test]
    fn profanity_detector_avoids_false_positives() {
        let clean = "Сергей страхует дом, купил скипидар, хлеб и рубли. Ребенок оскорбление не употребляет. Стальная бляшка на шлюпке, лебедь и мебель. Дебют, колеблется, учебник, серебро, волшебно.";
        let (has, hits) = detect_obscene_language(clean);
        assert!(!has, "Unexpected profanity hits: {hits:?}");

        let dirty = "Он тихо выругался: блядь, какая же это хуйня, и послал всех нахуй.";
        let (has2, hits2) = detect_obscene_language(dirty);
        assert!(has2 && !hits2.is_empty());

        let dirty_en = "That was a total fuck up, he muttered.";
        let (has3, _) = detect_obscene_language(dirty_en);
        assert!(has3);
    }

    #[test]
    fn lgbt_detector_avoids_false_positives() {
        let clean = "Сергей, Алексей и Елисей наблюдали гейзер, играли как геймеры в геймплей, читали про Эгейское море, гейшу и апогей науки Сергеева.";
        let (has, hits) = detect_lgbt_mark(clean);
        assert!(!has, "Unexpected lgbt hits: {hits:?}");

        let flagged = "В романе описаны однополые отношения и каминг-аут главного героя.";
        let (has2, hits2) = detect_lgbt_mark(flagged);
        assert!(has2 && !hits2.is_empty());

        let flagged2 = "Она открыто призналась, что лесбиянка.";
        let (has3, _) = detect_lgbt_mark(flagged2);
        assert!(has3);
    }

    #[test]
    fn children_story_gets_kids_genre_and_no_age_reason_text() {
        let cat = bundled_genres();
        let c = sample_content(
            "Ключ Перекрестков",
            Some("Перед самой летней грозой на старом верстаке дедушки Афанасия зависает ноутбук с важной картой бури. Случайная голубая искра от дедушкиного волшебного хрусталика, медной линейки и ключа уносит девятилетнего Фимку и пушистого Пуфа внутрь волшебной карты."),
            "Волшебная сказка, дружба, чудеса, добрые приключения и котенок.",
        );
        let meta = analyze_book("Ключ Перекрестков", c.description.as_deref(), &[], &c, cat, true);
        assert_eq!(meta.genres.len(), 3);
        assert!(meta.genres.iter().any(|g| [1135, 1138, 1130, 1132, 1129].contains(&g.id)));
        assert_eq!(meta.age, 6);
        assert!(meta.age_reason.is_empty());
        assert!(!search_local_tags("сказ", 20).is_empty());
    }

    #[test]
    fn classify_genres_always_returns_3_and_age_forces_18() {
        let cat = bundled_genres();
        let c = sample_content(
            "Белый зазор",
            Some("Виолончелист Михаил Березин слышит странный камертон в тишине пустой квартиры. Мистика, страх, призрак и ужас нарастают с каждым днем."),
            "Кровавый кошмар, свидетель без пульса, могила, тишина, ужас и мистический триллер.",
        );
        let meta = analyze_book("Белый зазор", c.description.as_deref(), &[], &c, cat, true);
        assert_eq!(meta.genres.len(), 3);
        let ids: Vec<u64> = meta.genres.iter().map(|g| g.id).collect();
        assert!(ids.contains(&1906) || ids.contains(&1907) || ids.contains(&1114));
        assert!(meta.tag_candidates.len() >= 5);
        assert_eq!(meta.age, 16);
        assert_eq!(meta.proof_choice, "OWNER_ARCHIVE");
        assert_eq!(meta.audiobook_type, "without_audiobook");
        assert!(meta.annotation.chars().count() >= 70 && meta.annotation.chars().count() <= 1000);

        let c_18 = sample_content(
            "Сказка",
            Some("Добрая история о дружбе, приключениях и волшебном котенке в тихом лесу."),
            "Неожиданно один персонаж сказал: блять!",
        );
        let meta_18 = analyze_book("Сказка", c_18.description.as_deref(), &[], &c_18, cat, false);
        assert!(meta_18.obscene_language);
        assert_eq!(meta_18.age, 18);
        assert_eq!(meta_18.genres.len(), 3);
    }

    #[test]
    fn sci_fi_and_minimal_book_always_get_3_genres_and_70_char_annotation() {
        let cat = bundled_genres();
        let sci = sample_content(
            "Орбита Тишины",
            None,
            "Звездолет вышел на орбиту планеты. Инопланетный корабль, космос, галактика и нейросеть.",
        );
        let m = analyze_book("Орбита Тишины", None, &["Научная фантастика".to_string()], &sci, cat, false);
        assert_eq!(m.genres.len(), 3);
        assert!(m.genres.iter().any(|g| g.id == 1914 || g.id == 1913));
        assert!(m.annotation.chars().count() >= 70);
        assert!(m.tag_candidates.len() >= 5);
    }

    #[test]
    fn extract_book_annotation_reads_titlepage_chapter_when_description_missing() {
        let content = BookContent {
            book_id: "tp1".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Старый маяк".to_string(),
            authors: vec!["Автор".to_string()],
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "tp".to_string(),
                    title: "Титульная страница".to_string(),
                    href: "OEBPS/titlepage.xhtml".to_string(),
                    html: r#"<section epub:type="titlepage"><h1>Старый маяк</h1><h2>Аннотация</h2><p>Эта история рассказывает о загадочном береге, старом смотрителе и сигналах света, приходящих из зимнего тумана каждую полночь.</p></section>"#.to_string(),
                    word_count: 18,
                },
                BookChapter {
                    index: 1,
                    id: "ch1".to_string(),
                    title: "Глава 1".to_string(),
                    href: "OEBPS/ch1.xhtml".to_string(),
                    html: r#"<h2>Глава 1</h2><p>Море было тихим и темным.</p>"#.to_string(),
                    word_count: 6,
                },
            ],
            toc: vec![],
            footnotes: BTreeMap::new(),
            comic_pages: vec![],
            total_pages: 1,
            word_count: 24,
            drm_protected: false,
            warning: None,
            raw_url: None,
            description: None,
        };
        let ann = extract_book_annotation("Старый маяк", None, &content);
        assert!(ann.contains("Эта история рассказывает о загадочном береге"));
        assert!(!ann.starts_with("Аннотация"));
        assert!(!ann.starts_with("Старый маяк"));
    }

    #[test]
    fn extract_book_annotation_reads_book_annotation_element_without_header_noise() {
        let content = BookContent {
            book_id: "b_title_xhtml".to_string(),
            format: "epub".to_string(),
            mode: "reflow".to_string(),
            title: "Обратная пирамида".to_string(),
            authors: vec!["Автор".to_string()],
            chapters: vec![
                BookChapter {
                    index: 0,
                    id: "cover".to_string(),
                    title: "Chapter 1".to_string(),
                    href: "OEBPS/cover.xhtml".to_string(),
                    html: r#"<div class="cover-container"><img class="cover" src="cover.jpg"/></div>"#.to_string(),
                    word_count: 0,
                },
                BookChapter {
                    index: 1,
                    id: "title".to_string(),
                    title: "Обратная пирамида".to_string(),
                    href: "OEBPS/title.xhtml".to_string(),
                    html: r#"<section epub:type="titlepage" class="title-page"><div class="book-header"><div class="genre-label">ХОРРОР</div><h1 class="book-title">Обратная пирамида</h1><div class="book-tagline">СЛОГАН</div><div class="author-name">Автор</div></div><p class="book-annotation">После редкой песчаной бури в пустыне открываются три черные пирамиды, ведущие к древнему гравитационному затвору под песками.</p></section>"#.to_string(),
                    word_count: 25,
                },
                BookChapter {
                    index: 2,
                    id: "ch1".to_string(),
                    title: "Глава 1".to_string(),
                    href: "OEBPS/chapter01.xhtml".to_string(),
                    html: r#"<h2>Глава 1</h2><p>Начало первой главы.</p>"#.to_string(),
                    word_count: 5,
                },
            ],
            toc: Vec::new(),
            footnotes: BTreeMap::new(),
            comic_pages: Vec::new(),
            total_pages: 1,
            word_count: 30,
            drm_protected: false,
            warning: None,
            raw_url: None,
            description: None,
        };
        let ann = extract_book_annotation("Обратная пирамида", None, &content);
        assert!(ann.starts_with("После редкой песчаной бури"));
        assert!(!ann.contains("ХОРРОР"));
        assert!(!ann.contains("СЛОГАН"));
    }

    #[test]
    fn gothic_horror_with_incidental_nouns_gets_16_plus_not_kids_6_plus() {
        let cat = bundled_genres();
        let body = "В старой усадьбе Вересковый Ключ дедушка и бабушка оставили странную карту подземелий и ржавый ключ. Ночью мальчик и девочка из старых портретов шептали из черного зеркала, и их дружба обернулась леденящим ужасом. ".repeat(18);
        let c = sample_content(
            "Дом чёрного зеркала",
            Some("Мрачная готическая история в усадьбе Вересковый Ключ. Призрак, кошмар, тень в зеркале и зловещая тайна старого рода."),
            &body,
        );
        let meta = analyze_book(
            &c.title,
            c.description.as_deref(),
            &["Готический роман".to_string(), "16+".to_string()],
            &c,
            cat,
            true,
        );
        assert_eq!(meta.age, 16);
        assert!(
            meta.genres.iter().all(|g| !KIDS_GENRE_IDS.contains(&g.id)),
            "Incidental nouns must not trigger kids genres: {:?}",
            meta.genres
        );
        assert!(
            meta.genres.iter().any(|g| [1906, 1907, 1114].contains(&g.id)),
            "Expected horror/mysticism/thriller genre, got {:?}",
            meta.genres
        );
        // P2-401: meta_genres forwarded to tag_candidates, pure age markers excluded
        assert!(
            meta.tag_candidates.iter().any(|t| t == "готический роман"),
            "Expected meta_genres in tag_candidates: {:?}",
            meta.tag_candidates
        );
        assert!(
            !meta.tag_candidates.iter().any(|t| t == "16+"),
            "Age rating marker must not pollute tag_candidates: {:?}",
            meta.tag_candidates
        );
    }

    #[test]
    fn explicit_age_markers_parsed_with_highest_precedence_and_boundary_safety() {
        assert_eq!(extract_explicit_age_marker("Возрастное ограничение: 16+"), Some(16));
        assert_eq!(extract_explicit_age_marker("Категория 12+, расширенная версия (18+)"), Some(18));
        assert_eq!(extract_explicit_age_marker("Для малышей 0+, сказка 6+"), Some(6));
        assert_eq!(extract_explicit_age_marker("6+6=12, версия v1.6+, дата 2026-12-29T10:00:06+03:00, C++"), None);

        let cat = bundled_genres();
        // Explicit 18+ in frontmatter overrides neutral prose
        let mut c = sample_content(
            "Тихая улица",
            Some("Спокойный рассказ о городском вечере без острых сцен."),
            "Обычный осенний вечер в тихом городе.",
        );
        c.chapters.insert(
            0,
            BookChapter {
                index: 0,
                id: "titlepage".to_string(),
                title: "Титульный лист".to_string(),
                href: "OEBPS/titlepage.xhtml".to_string(),
                html: "<section><p>Издание 18+</p></section>".to_string(),
                word_count: 2,
            },
        );
        c.chapters[1].index = 1;
        let meta = analyze_book(&c.title, c.description.as_deref(), &[], &c, cat, false);
        assert_eq!(meta.age, 18);

        // Explicit 16+ in description respected even on mild text
        let c16 = sample_content(
            "Тихий архив",
            Some("Возрастное ограничение: 16+. Хроника старого архива."),
            "Спокойное описание осеннего вечера.",
        );
        let meta16 = analyze_book(&c16.title, c16.description.as_deref(), &[], &c16, cat, false);
        assert_eq!(meta16.age, 16);

        // Unconditional 16+ floor when Mysticism/Horror/Thriller/Action is resolved without explicit lower tag
        let mild_mystic = sample_content(
            "Эхо коридора",
            Some("Легкая мистика и таинственный шепот в пустом зале."),
            "Загадочный призрак и тихая тень.",
        );
        let meta_m = analyze_book(
            &mild_mystic.title,
            mild_mystic.description.as_deref(),
            &["Мистика".to_string()],
            &mild_mystic,
            cat,
            false,
        );
        assert!(meta_m.genres.iter().any(|g| g.id == 1906));
        assert_eq!(meta_m.age, 16);
    }
}
