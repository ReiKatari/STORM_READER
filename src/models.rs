use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[allow(dead_code)]
pub const SUPPORTED_EXTENSIONS: &[&str] = &[
    "epub", "fb2", "pdf", "djvu", "djv", "mobi", "azw", "azw3", "prc", "docx", "odt", "rtf",
    "cbz", "cbt", "txt", "md", "markdown", "html", "htm",
];

fn default_true_bool() -> bool {
    true
}

fn default_reading_wpm() -> u32 {
    220
}

fn default_drawer_width() -> u32 {
    460
}

fn default_one_f32() -> f32 {
    1.0
}

fn default_ruler_height() -> u32 {
    42
}

fn default_tts_engine() -> String {
    "neural".to_string()
}

fn default_tts_emotion() -> String {
    "auto".to_string()
}

fn default_tts_expressiveness() -> f32 {
    0.72
}

fn default_tts_cadence() -> f32 {
    0.80
}

fn default_tts_eq() -> String {
    "audiobook".to_string()
}

fn default_tts_sentence_pause() -> u32 {
    340
}

fn default_tts_paragraph_pause() -> u32 {
    680
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TtsDictEntry {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WatchFolder {
    pub path: String,
    #[serde(default = "default_true_bool")]
    pub recursive: bool,
}

fn deserialize_watch_folders<'de, D>(deserializer: D) -> Result<Vec<WatchFolder>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Entry {
        Legacy(String),
        Obj(WatchFolder),
    }
    let items: Vec<Entry> = Vec::deserialize(deserializer)?;
    Ok(items
        .into_iter()
        .filter_map(|e| match e {
            Entry::Legacy(p) if !p.trim().is_empty() => Some(WatchFolder { path: p, recursive: true }),
            Entry::Obj(w) if !w.path.trim().is_empty() => Some(w),
            _ => None,
        })
        .collect())
}

fn default_nav_structure() -> String {
    "s1".to_string()
}

fn default_icon_pack() -> String {
    "sculpted_toy_hd".to_string()
}

pub fn normalize_icon_pack(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "sculpted_toy_hd" => "sculpted_toy_hd",
        "ultra_gloss_3d" => "ultra_gloss_3d",
        "jewel_enamel_chrome" => "jewel_enamel_chrome",
        "hyper_vector_25d" => "hyper_vector_25d",
        "studio_cel_vivid" => "studio_cel_vivid",
        "anodized_neon_precision" => "anodized_neon_precision",
        "crisp_optical_glass" => "crisp_optical_glass",
        "vivid_porcelain_3d" => "vivid_porcelain_3d",
        "premium_ink_vivid" => "premium_ink_vivid",
        "luxe_electro_3d" => "luxe_electro_3d",
        _ => "sculpted_toy_hd",
    }
    .to_string()
}

fn default_layout_view() -> String {
    "flagship".to_string()
}

fn default_glass_blur() -> u8 {
    18
}

fn default_sidebar_width() -> u32 {
    268
}

fn de_string_or_num<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let val = serde_json::Value::deserialize(deserializer)?;
    match val {
        serde_json::Value::String(s) => Ok(s),
        serde_json::Value::Number(n) => Ok(n.to_string()),
        serde_json::Value::Null => Ok(String::new()),
        _ => Ok(String::new()),
    }
}

fn de_scale_f64<'de, D>(deserializer: D) -> Result<f64, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let val = serde_json::Value::deserialize(deserializer)?;
    let parsed = match val {
        serde_json::Value::Number(n) => n.as_f64(),
        serde_json::Value::String(s) => {
            let t = s.trim().trim_end_matches('%').to_ascii_lowercase();
            if t.is_empty() || t == "auto" {
                Some(0.0)
            } else {
                t.parse::<f64>().ok()
            }
        }
        _ => None,
    };
    let Some(v) = parsed.filter(|x| x.is_finite()) else {
        return Ok(0.0);
    };
    if v > 10.0 {
        Ok(v / 100.0)
    } else {
        Ok(v)
    }
}

pub fn normalize_theme_name(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    let stripped = trimmed
        .strip_prefix("storm ")
        .or_else(|| trimmed.strip_prefix("storm_"))
        .or_else(|| trimmed.strip_prefix("theme-"))
        .unwrap_or(&trimmed)
        .trim();
    match stripped {
        "day" | "t01" => "day".to_string(),
        "night" | "t02" => "night".to_string(),
        "midnight" | "t03" => "midnight".to_string(),
        "dream" | "t04" => "dream".to_string(),
        "elements" | "elemental" | "t05" => "elements".to_string(),
        "gothic" | "t06" => "gothic".to_string(),
        "energy" | "storm" | "t07" => "energy".to_string(),
        "blade" | "dark" | "t08" => "blade".to_string(),
        "electro" | "t09" => "electro".to_string(),
        "fantasy" | "t10" => "fantasy".to_string(),
        "cyberpunk_2077" | "cyberpunk-2077" | "cyberpunk 2077" | "cyberpunk" | "t11" => {
            "cyberpunk_2077".to_string()
        }
        "warhammer_40k" | "warhammer-40k" | "warhammer 40k" | "warhammer40k" | "warhammer"
        | "t12" => "warhammer_40k".to_string(),
        "city" | "t13" => "city".to_string(),
        _ => "midnight".to_string(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub theme: String,
    pub accent: String,
    pub font: String,
    pub language: String,
    pub ui_scale: f64,
    #[serde(default = "default_nav_structure")]
    pub nav_structure: String,
    #[serde(default = "default_icon_pack")]
    pub icon_pack: String,
    #[serde(default = "default_layout_view")]
    pub layout_view: String,
    #[serde(default)]
    pub icon_only_nav: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u32,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default = "default_glass_blur")]
    pub glass_blur: u8,
    #[serde(default = "default_true_bool")]
    pub glass_enabled: bool,
    #[serde(default = "default_true_bool")]
    pub dot_grid_enabled: bool,
    pub compact_mode: bool,
    pub always_on_top: bool,
    pub sidebar_collapsed: bool,
    pub library_view: String,
    pub sort_by: String,
    pub sort_dir: String,
    #[serde(deserialize_with = "deserialize_watch_folders")]
    pub watch_folders: Vec<WatchFolder>,
    #[serde(default)]
    pub device_watch_folders: std::collections::HashMap<String, Vec<WatchFolder>>,
    pub scan_recursive_default: bool,
    pub auto_scan_on_start: bool,
    pub daily_goal_minutes: u32,
    pub auto_check_updates: bool,
    pub skip_duplicates: bool,
    pub open_in_new_tab: bool,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_w: Option<u32>,
    pub window_h: Option<u32>,
    pub window_maximized: bool,
    pub close_to_tray: bool,
    pub settings_modal_w: Option<u32>,
    pub settings_modal_h: Option<u32>,
    pub font_default_v2_migrated: bool,
    pub skipped_update_version: Option<String>,
    pub sync_ecosystem_profile: bool,
    pub sanctuary: SanctuarySettings,
    pub reader: ReaderSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct EcosystemProfile {
    pub theme: String,
    pub accent: String,
    pub font: String,
    pub language: String,
    #[serde(default, deserialize_with = "de_string_or_num")]
    pub scale: String,
    #[serde(default, deserialize_with = "de_scale_f64")]
    pub ui_scale: f64,
    pub reduced_motion: bool,
    pub nav_structure: String,
    pub icon_pack: String,
    pub layout_view: String,
    pub icon_only_nav: bool,
    #[serde(default)]
    pub glass_blur: Option<u8>,
    #[serde(default)]
    pub glass_enabled: Option<bool>,
    #[serde(default)]
    pub dot_grid_enabled: Option<bool>,
    #[serde(default, deserialize_with = "de_string_or_num")]
    pub updated_at: String,
    pub source_app: String,
    pub updated_by: String,
    pub change_source: String,
    pub appearance_rev: u64,
    #[serde(default, deserialize_with = "de_string_or_num")]
    pub appearance_changed_at: String,
}

fn default_book_pose() -> String {
    "stand".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ShelfBookPlacement {
    #[serde(default)]
    pub shelf_id: usize,
    #[serde(default)]
    pub x_norm: f32,
    #[serde(default)]
    pub z_off: f32,
    #[serde(default)]
    pub yaw: f32,
    #[serde(default)]
    pub pitch: f32,
    #[serde(default)]
    pub roll: f32,
    #[serde(default = "default_book_pose")]
    pub pose: String,
    #[serde(default)]
    pub stack_y: f32,
}

impl Default for ShelfBookPlacement {
    fn default() -> Self {
        Self {
            shelf_id: 0,
            x_norm: 0.0,
            z_off: 0.0,
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            pose: default_book_pose(),
            stack_y: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(default)]
pub struct ParrotMemoryEntry {
    pub id: String,
    pub text: String,
    pub lang: String,
    pub has_audio: bool,
    pub breed: String,
    pub created_at: u64,
    pub heard_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ParrotMemorySettings {
    pub listen_enabled: bool,
    #[serde(default = "default_true_bool")]
    pub auto_repeat_on_hear: bool,
    #[serde(default = "default_true_bool")]
    pub spontaneous_recall: bool,
    pub entries: Vec<ParrotMemoryEntry>,
}

impl Default for ParrotMemorySettings {
    fn default() -> Self {
        Self {
            listen_enabled: false,
            auto_repeat_on_hear: true,
            spontaneous_recall: true,
            entries: Vec::new(),
        }
    }
}

fn is_bidi_override(c: char) -> bool {
    matches!(
        c,
        '\u{202A}'..='\u{202E}'
            | '\u{2066}'..='\u{2069}'
            | '\u{200E}'
            | '\u{200F}'
            | '\u{061C}'
    )
}

fn strip_html_and_xss(raw: &str) -> String {
    let mut s = raw.to_string();
    for tag in ["script", "style"] {
        let open_pat = format!("<{tag}");
        let close_pat = format!("</{tag}");
        loop {
            let lower = s.to_ascii_lowercase();
            let Some(start) = lower.find(&open_pat) else {
                break;
            };
            if let Some(rel_close) = lower[start..].find(&close_pat) {
                let close_pos = start + rel_close;
                if let Some(rel_gt) = lower[close_pos..].find('>') {
                    s.replace_range(start..(close_pos + rel_gt + 1), " ");
                } else {
                    s.truncate(start);
                    break;
                }
            } else {
                s.truncate(start);
                break;
            }
        }
    }
    let mut out = String::with_capacity(s.len());
    let chars: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '<' {
            let next_starts_tag = chars.get(i + 1).is_some_and(|n| {
                n.is_ascii_alphabetic() || matches!(*n, '/' | '!' | '?')
            });
            out.push(' ');
            if next_starts_tag {
                i += 1;
                while i < chars.len() && chars[i] != '>' {
                    i += 1;
                }
                if i < chars.len() && chars[i] == '>' {
                    i += 1;
                }
            } else {
                i += 1;
            }
        } else if ch == '>' {
            out.push(' ');
            i += 1;
        } else {
            out.push(ch);
            i += 1;
        }
    }
    out
}

fn sanitize_parrot_text(raw: &str) -> String {
    let stripped = strip_html_and_xss(raw);
    let mut cleaned = String::with_capacity(stripped.len());
    for ch in stripped.chars() {
        if is_bidi_override(ch) {
            continue;
        }
        if ch.is_control() {
            if matches!(ch, '\n' | '\r' | '\t') {
                cleaned.push(' ');
            }
            continue;
        }
        cleaned.push(ch);
    }
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let capped: String = collapsed.chars().take(120).collect();
    capped.trim().to_string()
}

fn sanitize_parrot_lang(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    let valid_bcp47 = (2..=5).contains(&lower.len())
        && lower.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
        && lower.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && lower.chars().last().is_some_and(|c| c.is_ascii_alphabetic())
        && !lower.contains("--");
    if valid_bcp47 {
        lower
    } else {
        "ru".to_string()
    }
}

pub fn sanitize_parrot_memory(mem: &mut ParrotMemorySettings) {
    let mut seen_ids = std::collections::HashSet::<String>::new();
    let mut seen_texts = std::collections::HashSet::<String>::new();
    let mut out = Vec::with_capacity(mem.entries.len().min(32));
    let mut auto_idx: usize = 1;

    for mut entry in mem.entries.drain(..) {
        if out.len() >= 32 {
            break;
        }
        entry.text = sanitize_parrot_text(&entry.text);
        if entry.text.is_empty() && !entry.has_audio {
            continue;
        }
        entry.id = entry
            .id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(48)
            .collect();
        entry.lang = sanitize_parrot_lang(&entry.lang);
        entry.breed = entry
            .breed
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(40)
            .collect();

        if !entry.id.is_empty() && seen_ids.contains(&entry.id) {
            continue;
        }
        if !entry.has_audio {
            let norm_text = entry.text.to_lowercase();
            if !norm_text.is_empty() && !seen_texts.insert(norm_text) {
                continue;
            }
        }
        if entry.id.is_empty() {
            loop {
                let candidate = format!("pm_{auto_idx}");
                auto_idx += 1;
                if !seen_ids.contains(&candidate) {
                    entry.id = candidate;
                    break;
                }
            }
        }
        seen_ids.insert(entry.id.clone());
        out.push(entry);
    }
    mem.entries = out;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SanctuarySettings {
    pub active: bool,
    pub interior: String,
    pub wall_color: String,
    pub wood_color: String,
    pub shelf_material: String,
    pub light_lamp: bool,
    pub light_fire: bool,
    pub light_window: String,
    pub light_level: f32,
    pub weather_intensity: f32,
    pub sound_enabled: bool,
    pub shelf_mode: String,
    pub shelf_slots: std::collections::BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub shelf_placements: std::collections::BTreeMap<String, ShelfBookPlacement>,
    pub seating: String,
    pub surface: String,
    pub book_binding: String,
    pub book_condition: String,
    pub book_cover_style: String,
    pub paper_style: String,
    pub drink: String,
    pub desk_items: Vec<String>,
    pub pet_species: String,
    pub pet_breed: String,
    pub pet_color: String,
    #[serde(default = "default_true_bool")]
    pub pet_enabled: bool,
    #[serde(default = "default_one_f32")]
    pub book_zoom: f32,
    #[serde(default = "default_book_font_size")]
    pub book_font_size: f32,
    #[serde(default = "default_ambient_vol")]
    pub ambient_volume: f32,
    #[serde(default = "default_desk_lighting")]
    pub desk_lighting: String,
    #[serde(default)]
    pub prop_positions: std::collections::BTreeMap<String, std::collections::BTreeMap<String, [f32; 2]>>,
    #[serde(default)]
    pub prop_states: std::collections::BTreeMap<String, bool>,
    #[serde(default = "default_plants")]
    pub plants: Vec<String>,
    #[serde(default = "default_camera_view")]
    pub camera_view: String,
    #[serde(default)]
    pub parrot_memory: ParrotMemorySettings,
}

fn default_plants() -> Vec<String> {
    vec!["fern".to_string()]
}

fn default_camera_view() -> String {
    "standard".to_string()
}

fn default_book_font_size() -> f32 {
    18.0
}

fn default_ambient_vol() -> f32 {
    0.55
}

fn default_desk_lighting() -> String {
    "warm".to_string()
}

impl Default for SanctuarySettings {
    fn default() -> Self {
        Self {
            active: false,
            interior: "walnut_study".to_string(),
            wall_color: String::new(),
            wood_color: String::new(),
            shelf_material: "wood".to_string(),
            light_lamp: true,
            light_fire: true,
            light_window: "warm".to_string(),
            light_level: 1.0,
            weather_intensity: 0.55,
            sound_enabled: true,
            shelf_mode: "auto".to_string(),
            shelf_slots: std::collections::BTreeMap::new(),
            shelf_placements: std::collections::BTreeMap::new(),
            seating: "armchair".to_string(),
            surface: "desk".to_string(),
            book_binding: "sewn".to_string(),
            book_condition: "new".to_string(),
            book_cover_style: "dust_jacket".to_string(),
            paper_style: "book_wove".to_string(),
            drink: "coffee".to_string(),
            desk_items: vec![
                "coffee".to_string(),
                "candle".to_string(),
                "pocket_watch".to_string(),
                "spectacles".to_string(),
            ],
            pet_species: "cat".to_string(),
            pet_breed: "ginger_tabby".to_string(),
            pet_color: String::new(),
            pet_enabled: true,
            book_zoom: 1.0,
            book_font_size: 18.0,
            ambient_volume: 0.55,
            desk_lighting: "warm".to_string(),
            prop_positions: std::collections::BTreeMap::new(),
            prop_states: std::collections::BTreeMap::new(),
            plants: vec!["fern".to_string()],
            camera_view: "standard".to_string(),
            parrot_memory: ParrotMemorySettings::default(),
        }
    }
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "midnight".to_string(),
            accent: "#8b5cf6".to_string(),
            font: "Century Gothic".to_string(),
            language: "auto".to_string(),
            ui_scale: 1.0,
            nav_structure: "s1".to_string(),
            icon_pack: "sculpted_toy_hd".to_string(),
            layout_view: "flagship".to_string(),
            icon_only_nav: false,
            sidebar_width: 268,
            reduced_motion: false,
            glass_blur: default_glass_blur(),
            glass_enabled: true,
            dot_grid_enabled: true,
            compact_mode: false,
            always_on_top: false,
            sidebar_collapsed: false,
            library_view: "grid".to_string(),
            sort_by: "last_opened_at".to_string(),
            sort_dir: "desc".to_string(),
            watch_folders: Vec::new(),
            device_watch_folders: std::collections::HashMap::new(),
            scan_recursive_default: true,
            auto_scan_on_start: false,
            daily_goal_minutes: 30,
            auto_check_updates: true,
            skip_duplicates: true,
            open_in_new_tab: true,
            window_x: None,
            window_y: None,
            window_w: Some(1320),
            window_h: Some(840),
            window_maximized: false,
            close_to_tray: true,
            settings_modal_w: None,
            settings_modal_h: None,
            font_default_v2_migrated: true,
            skipped_update_version: None,
            sync_ecosystem_profile: true,
            sanctuary: SanctuarySettings::default(),
            reader: ReaderSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ReaderSettings {
    pub paper_theme: String,
    pub layout_mode: String,
    pub font_family: String,
    pub font_size: f32,
    pub font_weight: u16,
    pub line_height: f32,
    pub paragraph_spacing: f32,
    pub first_line_indent: f32,
    pub margin_x: f32,
    pub text_align: String,
    pub letter_spacing: f32,
    pub hyphens: bool,
    pub brightness: f32,
    pub warmth: f32,
    pub comic_direction: String,
    pub comic_fit: String,
    pub pdf_auto_crop: bool,
    pub pdf_zoom: f32,
    pub tts_rate: f32,
    pub tts_pitch: f32,
    pub tts_voice: String,
    pub autoscroll_speed: u32,
    pub show_header_footer: bool,
    pub show_clock: bool,
    pub bionic_reading: bool,
    pub reading_ruler: bool,
    #[serde(default = "default_reading_wpm")]
    pub reading_wpm: u32,
    #[serde(default = "default_true_bool")]
    pub keep_screen_on: bool,
    #[serde(default = "default_true_bool")]
    pub volume_keys_turn: bool,
    // 1.0.6 Extended typography & comfort
    #[serde(default = "default_drawer_width")]
    pub drawer_width: u32,
    #[serde(default)]
    pub max_line_width: u32,
    #[serde(default)]
    pub word_spacing: f32,
    #[serde(default = "default_one_f32")]
    pub contrast: f32,
    #[serde(default)]
    pub drop_caps: bool,
    #[serde(default)]
    pub focus_dim: bool,
    #[serde(default = "default_ruler_height")]
    pub ruler_height: u32,
    #[serde(default = "default_true_bool")]
    pub page_anim: bool,
    // 1.0.6 Built-in Neural TTS studio settings
    #[serde(default = "default_tts_engine")]
    pub tts_engine: String,
    #[serde(default)]
    pub tts_neural_voice: String,
    #[serde(default)]
    pub tts_dialogue_voice: String,
    #[serde(default = "default_tts_emotion")]
    pub tts_emotion_style: String,
    #[serde(default = "default_tts_expressiveness")]
    pub tts_expressiveness: f32,
    #[serde(default = "default_tts_cadence")]
    pub tts_cadence_var: f32,
    #[serde(default = "default_one_f32")]
    pub tts_volume: f32,
    #[serde(default = "default_tts_eq")]
    pub tts_eq_preset: String,
    #[serde(default = "default_tts_sentence_pause")]
    pub tts_sentence_pause_ms: u32,
    #[serde(default = "default_tts_paragraph_pause")]
    pub tts_paragraph_pause_ms: u32,
    #[serde(default = "default_true_bool")]
    pub tts_auto_stress: bool,
    #[serde(default = "default_true_bool")]
    pub tts_restore_yo: bool,
    #[serde(default = "default_true_bool")]
    pub tts_auto_follow: bool,
    #[serde(default = "default_true_bool")]
    pub tts_auto_next_chapter: bool,
    #[serde(default)]
    pub tts_dictionary: Vec<TtsDictEntry>,
    // 1.0.10 Paper atmosphere effects
    #[serde(default)]
    pub paper_torn_edges: bool,
    #[serde(default)]
    pub paper_margin_notes: bool,
}

impl Default for ReaderSettings {
    fn default() -> Self {
        Self {
            paper_theme: "sync".to_string(),
            layout_mode: "paginated".to_string(),
            font_family: "georgia".to_string(),
            font_size: 18.0,
            font_weight: 400,
            line_height: 1.65,
            paragraph_spacing: 0.65,
            first_line_indent: 1.5,
            margin_x: 8.0,
            text_align: "justify".to_string(),
            letter_spacing: 0.0,
            hyphens: true,
            brightness: 1.0,
            warmth: 0.0,
            comic_direction: "ltr".to_string(),
            comic_fit: "page".to_string(),
            pdf_auto_crop: false,
            pdf_zoom: 1.0,
            tts_rate: 1.0,
            tts_pitch: 1.0,
            tts_voice: String::new(),
            autoscroll_speed: 35,
            show_header_footer: true,
            show_clock: true,
            bionic_reading: false,
            reading_ruler: false,
            reading_wpm: 220,
            keep_screen_on: true,
            volume_keys_turn: true,
            drawer_width: 460,
            max_line_width: 0,
            word_spacing: 0.0,
            contrast: 1.0,
            drop_caps: false,
            focus_dim: false,
            ruler_height: 42,
            page_anim: true,
            tts_engine: "neural".to_string(),
            tts_neural_voice: String::new(),
            tts_dialogue_voice: String::new(),
            tts_emotion_style: "auto".to_string(),
            tts_expressiveness: 0.72,
            tts_cadence_var: 0.80,
            tts_volume: 1.0,
            tts_eq_preset: "audiobook".to_string(),
            tts_sentence_pause_ms: 340,
            tts_paragraph_pause_ms: 680,
            tts_auto_stress: true,
            tts_restore_yo: true,
            tts_auto_follow: true,
            tts_auto_next_chapter: true,
            tts_dictionary: Vec::new(),
            paper_torn_edges: false,
            paper_margin_notes: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct BookRecord {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub file_hash: String,
    pub file_size: u64,
    #[serde(default)]
    pub file_mtime: Option<i64>,
    pub format: String,
    pub title: String,
    pub authors: Vec<String>,
    pub series: Option<String>,
    pub series_index: Option<f64>,
    pub language: Option<String>,
    pub publisher: Option<String>,
    pub isbn: Option<String>,
    pub description: Option<String>,
    pub genres: Vec<String>,
    pub tags: Vec<String>,
    pub collection_ids: Vec<String>,
    pub status: String,
    pub favorite: bool,
    pub rating: u8,
    pub progress: f64,
    pub current_chapter: usize,
    pub current_page: usize,
    pub total_pages: usize,
    pub scroll_ratio: f64,
    pub word_count: usize,
    pub added_at: DateTime<Utc>,
    pub last_opened_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub total_read_secs: u64,
    pub has_cover: bool,
    pub cover_color: String,
    pub missing_file: bool,
}

impl Default for BookRecord {
    fn default() -> Self {
        Self {
            id: String::new(),
            file_path: String::new(),
            file_name: String::new(),
            file_hash: String::new(),
            file_size: 0,
            file_mtime: None,
            format: "txt".to_string(),
            title: String::new(),
            authors: Vec::new(),
            series: None,
            series_index: None,
            language: None,
            publisher: None,
            isbn: None,
            description: None,
            genres: Vec::new(),
            tags: Vec::new(),
            collection_ids: Vec::new(),
            status: "unread".to_string(),
            favorite: false,
            rating: 0,
            progress: 0.0,
            current_chapter: 0,
            current_page: 1,
            total_pages: 1,
            scroll_ratio: 0.0,
            word_count: 0,
            added_at: Utc::now(),
            last_opened_at: None,
            finished_at: None,
            total_read_secs: 0,
            has_cover: false,
            cover_color: "#4c1d95".to_string(),
            missing_file: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CollectionRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub color: String,
    pub icon: String,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
}

impl Default for CollectionRecord {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            description: String::new(),
            color: "#8b5cf6".to_string(),
            icon: "bookmark".to_string(),
            sort_order: 0,
            created_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AnnotationRecord {
    pub id: String,
    pub book_id: String,
    pub kind: String,
    pub color: String,
    pub chapter_index: usize,
    pub page_number: usize,
    pub offset_ratio: f64,
    pub quote_text: String,
    pub note_text: String,
    pub chapter_title: String,
    pub created_at: DateTime<Utc>,
}

impl Default for AnnotationRecord {
    fn default() -> Self {
        Self {
            id: String::new(),
            book_id: String::new(),
            kind: "bookmark".to_string(),
            color: "yellow".to_string(),
            chapter_index: 0,
            page_number: 1,
            offset_ratio: 0.0,
            quote_text: String::new(),
            note_text: String::new(),
            chapter_title: String::new(),
            created_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct DailyStat {
    pub seconds: u64,
    pub pages: u64,
    pub words: u64,
    pub sessions: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct ReadingStats {
    pub daily_log: BTreeMap<String, DailyStat>,
    pub total_read_secs: u64,
    pub total_pages_read: u64,
    pub books_finished: u64,
    pub current_streak_days: u32,
    pub best_streak_days: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub title: String,
    pub notes: String,
    pub download_url: String,
    pub source: String,
    pub asset_name: String,
    pub checked_at: String,
    #[serde(default)]
    pub published_at: String,
    #[serde(default)]
    pub asset_size: u64,
    #[serde(default)]
    pub release_url: String,
    #[serde(default)]
    pub sgw_download_url: String,
    #[serde(default)]
    pub sgw_asset_name: String,
    #[serde(default)]
    pub sgw_asset_size: u64,
    #[serde(default)]
    pub sgw_release_url: String,
    #[serde(default)]
    pub github_download_url: String,
    #[serde(default)]
    pub github_asset_name: String,
    #[serde(default)]
    pub github_asset_size: u64,
    #[serde(default)]
    pub github_release_url: String,
    #[serde(default)]
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookChapter {
    pub index: usize,
    pub id: String,
    pub title: String,
    pub href: String,
    pub html: String,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TocEntry {
    pub title: String,
    pub chapter_index: usize,
    pub href: String,
    pub anchor: String,
    pub level: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComicPageInfo {
    pub index: usize,
    pub name: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BookContent {
    pub book_id: String,
    pub format: String,
    pub mode: String, // "reflow" | "pdf" | "djvu" | "comic"
    pub title: String,
    pub authors: Vec<String>,
    pub chapters: Vec<BookChapter>,
    pub toc: Vec<TocEntry>,
    pub footnotes: BTreeMap<String, String>,
    pub comic_pages: Vec<ComicPageInfo>,
    pub total_pages: usize,
    pub word_count: usize,
    pub drm_protected: bool,
    pub warning: Option<String>,
    pub raw_url: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub chapter_index: usize,
    pub chapter_title: String,
    pub snippet: String,
    pub match_offset: usize,
    pub total_in_chapter: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedMeta {
    pub format: String,
    pub title: String,
    pub authors: Vec<String>,
    pub series: Option<String>,
    pub series_index: Option<f64>,
    pub language: Option<String>,
    pub publisher: Option<String>,
    pub isbn: Option<String>,
    pub description: Option<String>,
    pub genres: Vec<String>,
    pub word_count: usize,
    pub total_pages: usize,
    pub cover_bytes: Option<Vec<u8>>,
    pub cover_ext: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportSummary {
    pub added: usize,
    #[serde(default)]
    pub updated: usize,
    pub skipped_duplicates: usize,
    pub failed: usize,
    pub added_ids: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SelfPubStatus {
    pub authenticated: bool,
    pub email: String,
    pub author_name: String,
    pub user_id: Option<u64>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SelfPubRemoteBook {
    pub id: u64,
    pub name: String,
    pub state: String,
    pub is_published: bool,
    pub is_chapter_draft: bool,
    pub text_volume: u64,
    pub cover_url: Option<String>,
    pub editor_url: String,
    pub master_url: String,
    pub ebook_status: String,
    pub is_on_postmoderation: bool,
    pub can_edit: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SelfPubBookStatus {
    pub book_id: u64,
    pub title: String,
    pub book_status: String,
    pub is_published: bool,
    pub is_on_postmoderation: bool,
    pub can_edit: bool,
    pub lock_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SelfPubPushOptions {
    pub skip_cover_and_titlepage: bool,
    pub include_images: bool,
    pub include_footnotes: bool,
    pub normalize_hyphens: bool,
    pub update_title_block: bool,
    pub insert_trial_end_after_chapter: Option<usize>,
    pub selected_chapters: Option<Vec<usize>>,
    pub sync_cover: bool,
    pub sync_annotation: bool,
    pub sync_genres_tags: bool,
    pub sync_ratings_flags: bool,
    pub override_age: Option<u8>,
    pub override_obscene: Option<bool>,
    pub override_lgbt: Option<bool>,
    pub override_annotation: Option<String>,
    pub override_genres: Option<Vec<u64>>,
    pub override_tags: Option<Vec<u64>>,
    #[serde(default)]
    pub override_tag_names: Option<Vec<String>>,
}

impl Default for SelfPubPushOptions {
    fn default() -> Self {
        Self {
            skip_cover_and_titlepage: true,
            include_images: true,
            include_footnotes: true,
            normalize_hyphens: true,
            update_title_block: false,
            insert_trial_end_after_chapter: None,
            selected_chapters: None,
            sync_cover: true,
            sync_annotation: true,
            sync_genres_tags: true,
            sync_ratings_flags: true,
            override_age: None,
            override_obscene: None,
            override_lgbt: None,
            override_annotation: None,
            override_genres: None,
            override_tags: None,
            override_tag_names: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfPubPreviewChapter {
    pub index: usize,
    pub title: String,
    pub paragraphs: usize,
    pub images: usize,
    pub chars: usize,
    pub skipped_by_default: bool,
    #[serde(default)]
    pub is_cover: bool,
    #[serde(default)]
    pub is_annotation: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfPubPreview {
    pub book_id: String,
    pub book_title: String,
    pub chapters: Vec<SelfPubPreviewChapter>,
    pub total_chapters: usize,
    pub total_paragraphs: usize,
    pub total_images: usize,
    pub total_chars: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfPubPushResult {
    pub book_id: u64,
    pub chapter_id: Option<u64>,
    pub title: String,
    pub editor_url: String,
    pub master_url: String,
    pub chapters_count: usize,
    pub paragraphs_count: usize,
    pub images_uploaded: usize,
    pub total_blocks: usize,
    pub total_chars: usize,
    pub warnings: Vec<String>,
    #[serde(default)]
    pub meta_summary: Option<crate::selfpub_meta::SelfPubAutoMeta>,
    #[serde(default)]
    pub verification: Option<crate::selfpub_meta::SelfPubVerifyReport>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppStatePayload {
    pub version: String,
    pub settings: AppSettings,
    pub books: Vec<BookRecord>,
    pub collections: Vec<CollectionRecord>,
    pub annotations: Vec<AnnotationRecord>,
    pub stats: ReadingStats,
    pub update_info: Option<UpdateInfo>,
    pub selfpub: SelfPubStatus,
    pub server_port: u16,
    pub data_dir: String,
    pub is_portable: bool,
    #[serde(default)]
    pub platform: String,
    #[serde(default)]
    pub os_language: String,
}

#[derive(Debug, Clone)]
pub struct TrayThemeColors {
    pub bg: u32,
    pub hover_bg: u32,
    pub border: u32,
    pub separator: u32,
    pub text: u32,
    pub text_hover: u32,
}

#[derive(Debug)]
pub enum UserEvent {
    UiReady,
    ShowWindow,
    HideToTray,
    MinimizeWindow,
    ToggleMaximizeWindow,
    ToggleFullscreen,
    SetFullscreen(bool),
    ToggleCompact,
    DragWindow,
    #[cfg(target_os = "windows")]
    DragResizeWindow(tao::window::ResizeDirection),
    PushState(Box<AppStatePayload>),
    ToastMessage {
        kind: String,
        text: String,
    },
    ToastKey {
        kind: String,
        key: String,
        arg: String,
    },
    ImportProgress {
        done: usize,
        total: usize,
        label: String,
    },
    UpdateCheckDone {
        info: UpdateInfo,
        manual: bool,
    },
    UpdateDownloadProgress {
        downloaded: u64,
        total: u64,
        percent: u8,
        status: String,
    },
    UpdateDownloadError(String),
    ApplyWindowMode {
        compact: bool,
        always_on_top: bool,
    },
    RequestExit,
    OpenAbout,
    OpenFileFromExternal(String),
    TriggerImportFromTray,
    TriggerUpdateCheckFromTray,
    EvalJs(String),
    #[allow(dead_code)]
    TaskbarProgress {
        done: u64,
        total: u64,
    },
    SelfPubProgress {
        stage: String,
        done: usize,
        total: usize,
        message: String,
    },
    SelfPubPushDone(Result<SelfPubPushResult, String>),
    SelfPubMetaSyncDone(Result<(crate::selfpub_meta::SelfPubAutoMeta, crate::selfpub_meta::SelfPubVerifyReport), String>),
    SelfPubBooksLoaded {
        state: String,
        books: Vec<SelfPubRemoteBook>,
    },
    TtsProgress {
        stage: String,
        voice_id: String,
        percent: u8,
        error: Option<String>,
    },
    RestoreWindowState {
        maximized: bool,
        fullscreen: bool,
    },
    UpdateSnapMaxRect {
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        visible: bool,
    },
    SyncWindowLayout,
    ExitApp,
}

fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let s = hex.trim().trim_start_matches('#');
    if s.is_ascii() && s.len() >= 6 {
        let r = u8::from_str_radix(&s[0..2], 16).unwrap_or(139);
        let g = u8::from_str_radix(&s[2..4], 16).unwrap_or(92);
        let b = u8::from_str_radix(&s[4..6], 16).unwrap_or(246);
        return (r, g, b);
    }
    (139, 92, 246)
}

fn rgb_to_colorref(r: u8, g: u8, b: u8) -> u32 {
    (r as u32) | ((g as u32) << 8) | ((b as u32) << 16)
}

pub fn theme_bg_rgba(theme: &str) -> (u8, u8, u8, u8) {
    match normalize_theme_name(theme).as_str() {
        "day" => (248, 250, 253, 255),
        "night" => (6, 7, 10, 255),
        "midnight" => (10, 9, 28, 255),
        "dream" => (228, 210, 252, 255),
        "elements" => (239, 237, 228, 255),
        "gothic" => (16, 11, 20, 255),
        "energy" => (9, 18, 30, 255),
        "blade" => (15, 18, 22, 255),
        "electro" => (6, 21, 34, 255),
        "fantasy" => (19, 14, 36, 255),
        "cyberpunk_2077" => (8, 7, 12, 255),
        "warhammer_40k" => (11, 9, 8, 255),
        "city" => (185, 195, 209, 255),
        _ => (248, 250, 253, 255),
    }
}

pub fn theme_tray_colors(theme: &str, accent_hex: &str) -> TrayThemeColors {
    let (ar, ag, ab) = parse_hex_rgb(accent_hex);
    let accent = rgb_to_colorref(ar, ag, ab);
    match normalize_theme_name(theme).as_str() {
        "day" => TrayThemeColors {
            bg: rgb_to_colorref(255, 255, 255),
            hover_bg: rgb_to_colorref(230, 237, 247),
            border: accent,
            separator: rgb_to_colorref(203, 213, 225),
            text: rgb_to_colorref(0, 0, 0),
            text_hover: rgb_to_colorref(0, 0, 0),
        },
        "dream" => TrayThemeColors {
            bg: rgb_to_colorref(247, 238, 255),
            hover_bg: rgb_to_colorref(228, 210, 252),
            border: accent,
            separator: rgb_to_colorref(196, 172, 238),
            text: rgb_to_colorref(0, 0, 0),
            text_hover: rgb_to_colorref(0, 0, 0),
        },
        "elements" | "elemental" => TrayThemeColors {
            bg: rgb_to_colorref(252, 251, 247),
            hover_bg: rgb_to_colorref(237, 234, 224),
            border: accent,
            separator: rgb_to_colorref(198, 195, 184),
            text: rgb_to_colorref(0, 0, 0),
            text_hover: rgb_to_colorref(0, 0, 0),
        },
        "city" => TrayThemeColors {
            bg: rgb_to_colorref(211, 220, 231),
            hover_bg: rgb_to_colorref(185, 195, 209),
            border: accent,
            separator: rgb_to_colorref(148, 163, 184),
            text: rgb_to_colorref(0, 0, 0),
            text_hover: rgb_to_colorref(0, 0, 0),
        },
        "night" => TrayThemeColors {
            bg: rgb_to_colorref(18, 22, 31),
            hover_bg: rgb_to_colorref(36, 44, 61),
            border: accent,
            separator: rgb_to_colorref(42, 54, 82),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "blade" | "dark" => TrayThemeColors {
            bg: rgb_to_colorref(31, 37, 45),
            hover_bg: rgb_to_colorref(41, 49, 59),
            border: accent,
            separator: rgb_to_colorref(58, 66, 78),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "gothic" => TrayThemeColors {
            bg: rgb_to_colorref(33, 23, 43),
            hover_bg: rgb_to_colorref(45, 31, 58),
            border: accent,
            separator: rgb_to_colorref(72, 48, 96),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "energy" | "storm" => TrayThemeColors {
            bg: rgb_to_colorref(21, 39, 62),
            hover_bg: rgb_to_colorref(29, 53, 84),
            border: accent,
            separator: rgb_to_colorref(48, 72, 128),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "electro" => TrayThemeColors {
            bg: rgb_to_colorref(16, 45, 71),
            hover_bg: rgb_to_colorref(23, 61, 94),
            border: accent,
            separator: rgb_to_colorref(34, 82, 120),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "fantasy" => TrayThemeColors {
            bg: rgb_to_colorref(37, 28, 69),
            hover_bg: rgb_to_colorref(62, 48, 112),
            border: accent,
            separator: rgb_to_colorref(72, 48, 96),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
        "cyberpunk_2077" | "cyberpunk" => TrayThemeColors {
            bg: rgb_to_colorref(29, 12, 20),
            hover_bg: rgb_to_colorref(40, 16, 27),
            border: accent,
            separator: rgb_to_colorref(90, 24, 48),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(252, 238, 10),
        },
        "warhammer_40k" | "warhammer" => TrayThemeColors {
            bg: rgb_to_colorref(31, 22, 19),
            hover_bg: rgb_to_colorref(43, 29, 25),
            border: accent,
            separator: rgb_to_colorref(84, 62, 38),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(212, 175, 55),
        },
        _ => TrayThemeColors {
            // MIDNIGHT default
            bg: rgb_to_colorref(24, 22, 62),
            hover_bg: rgb_to_colorref(45, 41, 107),
            border: accent,
            separator: rgb_to_colorref(60, 56, 120),
            text: rgb_to_colorref(255, 255, 255),
            text_hover: rgb_to_colorref(255, 255, 255),
        },
    }
}

pub fn pick_cover_color(seed: &str) -> String {
    const PALETTE: &[&str] = &[
        "#5b21b6", "#1d4ed8", "#0e7490", "#047857", "#b45309", "#be123c", "#6d28d9", "#0f766e",
        "#4338ca", "#9d174d", "#1e3a8a", "#7e22ce",
    ];
    let mut hash: u64 = 5381;
    for b in seed.bytes() {
        hash = hash.wrapping_mul(33).wrapping_add(b as u64);
    }
    PALETTE[(hash as usize) % PALETTE.len()].to_string()
}

pub fn estimate_pages(word_count: usize) -> usize {
    if word_count == 0 {
        1
    } else {
        (word_count as f64 / 260.0).ceil().max(1.0) as usize
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanctuary_settings_1019_defaults_and_backcompat() {
        let def = SanctuarySettings::default();
        assert_eq!(def.camera_view, "standard");
        assert_eq!(def.plants, vec!["fern".to_string()]);
        assert!(def.prop_states.is_empty());

        let legacy_json = r#"{"interior":"gothic_castle","pet_species":"dog","pet_breed":"shiba"}"#;
        let parsed: SanctuarySettings = serde_json::from_str(legacy_json).expect("legacy json");
        assert_eq!(parsed.interior, "gothic_castle");
        assert_eq!(parsed.pet_species, "dog");
        assert_eq!(parsed.pet_breed, "shiba");
        assert_eq!(parsed.camera_view, "standard");
        assert_eq!(parsed.plants, vec!["fern".to_string()]);
        assert!(parsed.prop_states.is_empty());

        let rich_json = r#"{"camera_view":"top","plants":["monstera","orchid","bonsai"],"prop_states":{"candle_lit":false,"lamp_on":false}}"#;
        let parsed2: SanctuarySettings = serde_json::from_str(rich_json).expect("rich json");
        assert_eq!(parsed2.camera_view, "top");
        assert_eq!(parsed2.plants.len(), 3);
        assert_eq!(parsed2.prop_states.get("candle_lit"), Some(&false));
        assert_eq!(parsed2.prop_states.get("lamp_on"), Some(&false));
    }

    #[test]
    fn shelf_book_placement_serde_and_legacy_backcompat() {
        let def_sc = SanctuarySettings::default();
        assert!(def_sc.shelf_placements.is_empty());

        // Legacy JSON without shelf_placements must deserialize cleanly
        let legacy = r#"{"interior":"walnut_study","shelf_mode":"custom","shelf_slots":{"0":["b1"]}}"#;
        let parsed_legacy: SanctuarySettings = serde_json::from_str(legacy).expect("legacy sanctuary");
        assert!(parsed_legacy.shelf_placements.is_empty());

        // Partial placement defaults pose to "stand" and numeric fields to 0
        let partial: ShelfBookPlacement = serde_json::from_str(r#"{"shelf_id":2,"x_norm":0.42}"#).expect("partial");
        assert_eq!(partial.shelf_id, 2);
        assert!((partial.x_norm - 0.42).abs() < 1e-5);
        assert_eq!(partial.pose, "stand");
        assert_eq!(partial.stack_y, 0.0);

        // Full placement roundtrip inside SanctuarySettings
        let mut sc = SanctuarySettings::default();
        sc.shelf_placements.insert(
            "book_42".to_string(),
            ShelfBookPlacement {
                shelf_id: 1,
                x_norm: 0.65,
                z_off: -0.04,
                yaw: 0.25,
                pitch: 0.05,
                roll: -0.12,
                pose: "lean".to_string(),
                stack_y: 0.18,
            },
        );
        let serialized = serde_json::to_string(&sc).expect("serialize");
        let roundtrip: SanctuarySettings = serde_json::from_str(&serialized).expect("roundtrip");
        assert_eq!(roundtrip.shelf_placements.get("book_42"), sc.shelf_placements.get("book_42"));
    }

    #[test]
    fn parrot_memory_defaults_and_sanitize_enforcement() {
        // 1. Serde defaults and legacy backcompat
        let def = ParrotMemorySettings::default();
        assert!(!def.listen_enabled);
        assert!(def.auto_repeat_on_hear);
        assert!(def.spontaneous_recall);
        assert!(def.entries.is_empty());

        let parsed_empty: ParrotMemorySettings = serde_json::from_str("{}").expect("empty obj");
        assert!(!parsed_empty.listen_enabled);
        assert!(parsed_empty.auto_repeat_on_hear);
        assert!(parsed_empty.spontaneous_recall);

        let legacy_sc: SanctuarySettings =
            serde_json::from_str(r#"{"interior":"walnut_study"}"#).expect("legacy sanctuary");
        assert!(!legacy_sc.parrot_memory.listen_enabled);
        assert!(legacy_sc.parrot_memory.auto_repeat_on_hear);
        assert!(legacy_sc.parrot_memory.spontaneous_recall);

        // 2. Control, BiDi, XSS stripping, whitespace collapse, length 120 cap
        let mut mem = ParrotMemorySettings::default();
        mem.entries.push(ParrotMemoryEntry {
            id: "id_!@#_good-1_".to_string() + &"a".repeat(60),
            text: "  <script>alert(1)</script><b>Кеша</b>\t\nхороший\u{202E}\u{2066}\u{0007}!  "
                .to_string(),
            lang: "RU".to_string(),
            has_audio: false,
            breed: "african_grey!@#".to_string() + &"x".repeat(50),
            created_at: 100,
            heard_count: 2,
        });
        // Duplicate text (case-insensitive) without audio must be dropped
        mem.entries.push(ParrotMemoryEntry {
            id: "dup_text_entry".to_string(),
            text: "кеша хороший!".to_string(),
            lang: "ru".to_string(),
            has_audio: false,
            breed: "budgie".to_string(),
            created_at: 101,
            heard_count: 1,
        });
        // Duplicate id must be dropped
        mem.entries.push(ParrotMemoryEntry {
            id: "id__good-1_".to_string() + &"a".repeat(37),
            text: "Другая фраза".to_string(),
            lang: "ru".to_string(),
            has_audio: false,
            breed: "macaw".to_string(),
            created_at: 102,
            heard_count: 1,
        });
        // Pure XSS / empty text without audio must be dropped
        mem.entries.push(ParrotMemoryEntry {
            id: "xss_only".to_string(),
            text: "<img src=x onerror=alert(1)>\u{202E}\x00".to_string(),
            lang: "en".to_string(),
            has_audio: false,
            breed: "macaw".to_string(),
            created_at: 103,
            heard_count: 1,
        });
        // Empty text WITH has_audio=true must be kept
        mem.entries.push(ParrotMemoryEntry {
            id: "audio_clip_1".to_string(),
            text: "   ".to_string(),
            lang: "en-US".to_string(),
            has_audio: true,
            breed: "cockatoo".to_string(),
            created_at: 104,
            heard_count: 3,
        });
        // Over-120-char Cyrillic phrase must cap cleanly at 120 chars
        mem.entries.push(ParrotMemoryEntry {
            id: "long_phrase".to_string(),
            text: "П".repeat(200),
            lang: "bad!123".to_string(),
            has_audio: false,
            breed: "amazon".to_string(),
            created_at: 105,
            heard_count: 1,
        });

        sanitize_parrot_memory(&mut mem);
        assert_eq!(mem.entries.len(), 3);
        assert_eq!(mem.entries[0].text, "Кеша хороший!");
        assert_eq!(mem.entries[0].id.len(), 48);
        assert_eq!(mem.entries[0].lang, "ru");
        assert_eq!(mem.entries[0].breed.len(), 40);
        assert!(mem.entries[0].breed.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));

        assert_eq!(mem.entries[1].id, "audio_clip_1");
        assert!(mem.entries[1].has_audio);
        assert_eq!(mem.entries[1].lang, "en-us");

        assert_eq!(mem.entries[2].id, "long_phrase");
        assert_eq!(mem.entries[2].text.chars().count(), 120);
        assert_eq!(mem.entries[2].lang, "ru");

        // 3. Cap at 32 entries
        let mut big = ParrotMemorySettings::default();
        for i in 0..50 {
            big.entries.push(ParrotMemoryEntry {
                id: format!("p_{i}"),
                text: format!("Phrase number {i}"),
                lang: "en".to_string(),
                has_audio: false,
                breed: "budgie".to_string(),
                created_at: i as u64,
                heard_count: 1,
            });
        }
        sanitize_parrot_memory(&mut big);
        assert_eq!(big.entries.len(), 32);
    }

    #[test]
    fn prism_defaults_and_icon_pack_normalization() {
        let def = AppSettings::default();
        assert_eq!(def.theme, "midnight");
        assert_eq!(def.icon_pack, "sculpted_toy_hd");
        assert_eq!(def.settings_modal_w, None);
        assert_eq!(def.settings_modal_h, None);
        assert_eq!(normalize_theme_name("unknown_theme_xyz"), "midnight");
        assert_eq!(normalize_theme_name("STORM DAY"), "day");
        for pack in [
            "sculpted_toy_hd",
            "ultra_gloss_3d",
            "jewel_enamel_chrome",
            "hyper_vector_25d",
            "studio_cel_vivid",
            "anodized_neon_precision",
            "crisp_optical_glass",
            "vivid_porcelain_3d",
            "premium_ink_vivid",
            "luxe_electro_3d",
        ] {
            assert_eq!(normalize_icon_pack(pack), pack);
        }
        for legacy in [
            "minimal",
            "studio_3d",
            "neo_enamel",
            "vector_ink",
            "duotone_pro",
            "vivid",
            "neon",
            "glass",
            "royal",
            "sovereign_3d",
            "prism_crystal_3d",
            "isometric_diorama_3d",
            "candy_lacquer_studio",
            "stained_glass_facets",
            "cyber_hologram_tube",
            "tactile_clay_soft3d",
            "horology_microgear",
            "obsidian_plasma_core",
            "",
        ] {
            assert_eq!(normalize_icon_pack(legacy), "sculpted_toy_hd");
        }
    }
}
