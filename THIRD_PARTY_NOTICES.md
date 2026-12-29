# Third-Party Notices and Licenses

STORM READER incorporates open-source software, fonts, and client-side rendering
libraries. Original STORM READER source code is copyright (c) 2026 STORM TEAM
(see `LICENSE`). Each third-party component below remains governed by its own
license.

## Bundled Web / Client-Side Libraries (`ui/vendor/`)

### 1. Mozilla PDF.js (`ui/vendor/pdf.min.mjs`, `ui/vendor/pdf.worker.min.mjs`)
- **Copyright**: Copyright 2024 Mozilla Foundation
- **License**: Apache License 2.0 (`https://www.apache.org/licenses/LICENSE-2.0`)
- **Source**: `https://github.com/mozilla/pdf.js`

### 2. Three.js (`ui/vendor/three.module.min.js`)
- **Copyright**: Copyright 2010-2024 Three.js Authors
- **License**: MIT License (`SPDX-License-Identifier: MIT`)
- **Source**: `https://github.com/mrdoob/three.js`

### 3. DjVu.js (`ui/vendor/djvu.js`, v0.5.4)
- **Copyright**: RussCoder / DjVu.js contributors
- **License**: GNU General Public License v2.0 (GPL-2.0) for the DjVu.js library
  (with MIT-licensed bundled helper dependencies inside the standalone bundle).
- **Source**: `https://github.com/RussCoder/djvujs`
- **Distribution Note**: `ui/vendor/djvu.js` is shipped as a standalone WebView
  script with full source code published in the STORM READER repository.

## On-Demand Neural TTS Runtime and Voices

Downloaded explicitly on user action into local application data:
- **ONNX Runtime Web**: Microsoft Corporation - MIT License (`https://github.com/microsoft/onnxruntime`)
- **@diffusionstudio/piper-wasm**: Diffusion Studio - MIT License
- **Piper VITS Voices (`rhasspy/piper-voices`)**: Open-source voice models under
  their respective dataset licenses (`https://huggingface.co/rhasspy/piper-voices`)

## Bundled Fonts (`assets/fonts/`)

- **Geist** (Vercel): SIL Open Font License 1.1 (OFL-1.1)
- **Inter** (Rasmus Andersson): SIL Open Font License 1.1 (OFL-1.1)
- **JetBrains Mono** (JetBrains s.r.o.): SIL Open Font License 1.1 (OFL-1.1)
- **Manrope** (Mikhail Sharanda): SIL Open Font License 1.1 (OFL-1.1)
- **Montserrat** (Julieta Ulanovsky): SIL Open Font License 1.1 (OFL-1.1)
- **Plus Jakarta Sans** (Tokotype): SIL Open Font License 1.1 (OFL-1.1)
- **Outfit** (Rodrigo Fuenzalida): SIL Open Font License 1.1 (OFL-1.1)
- **Rajdhani** (Indian Type Foundry): SIL Open Font License 1.1 (OFL-1.1)
- **Rubik** (Hubert and Fischer): SIL Open Font License 1.1 (OFL-1.1)

## Bundled Sanctuary Animal Audio Packs (`assets/sanctuary/audio/`)

All 36 audio clips below were trimmed, normalized, and transcoded to Ogg Vorbis with stripped metadata (`-map_metadata -1`) by STORM TEAM for offline playback inside the 3D Reading Sanctuary. Original licenses and attributions are preserved verbatim:

### Real Animal Recordings (24 Clips, Wikimedia Commons)

- `cat_meow_warm_01.ogg` - `File:2015-11-24.νιαούρισμα.Νιάου.noise reduced.flac` by Tsester - License: `CC0-1.0` - Source: `https://commons.wikimedia.org/wiki/File%3A2015-11-24.%CE%BD%CE%B9%CE%B1%CE%BF%CF%8D%CF%81%CE%B9%CF%83%CE%BC%CE%B1.%CE%9D%CE%B9%CE%AC%CE%BF%CF%85.noise_reduced.flac`
- `cat_meow_warm_02.ogg` - `File:GettingOutImpatient.ogg` by Heismark - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AGettingOutImpatient.ogg`
- `cat_meow_bright_01.ogg` - `File:Maullido de gata hembra joven.ogg` by George Miquilena - License: `CC0-1.0` - Source: `https://commons.wikimedia.org/wiki/File%3AMaullido_de_gata_hembra_joven.ogg`
- `cat_meow_siamese_01.ogg` - `File:Meow of a Siamese cat - freemaster2.wav` by freemaster2 - License: `CC0-1.0` - Source: `https://commons.wikimedia.org/wiki/File%3AMeow_of_a_Siamese_cat_-_freemaster2.wav`
- `cat_meow_soft_01.ogg` - `File:Meow of a pleading cat.oga` by Heismark - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AMeow_of_a_pleading_cat.oga`
- `cat_meow_play_01.ogg` - `File:NoTrip.ogg` by Heismark - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3ANoTrip.ogg`
- `cat_meow_deep_01.ogg` - `File:Weibliche Britisch Kurzhaar will Futter C1277 MIAUEN.wav` by PantheraLeo1359531 - License: `CC-BY-4.0` - Source: `https://commons.wikimedia.org/wiki/File%3AWeibliche_Britisch_Kurzhaar_will_Futter_C1277_MIAUEN.wav`
- `cat_purr_01.ogg` - `File:Whiskers' purr edit.ogg` by Adam Cuerden, edited by X! - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AWhiskers%27_purr_edit.ogg`
- `cat_purr_02.ogg` - `File:Schnurren einer Hauskatze (schnell).ogg` by User:Mattes - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3ASchnurren_einer_Hauskatze_%28schnell%29.ogg`
- `dog_bark_large_01.ogg` - `File:George vuf 1996.ogg` by Broadbeer - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AGeorge_vuf_1996.ogg`
- `dog_bark_med_01.ogg` - `File:Viltspar hund med skank.oga` by Cali1008 - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AViltspar_hund_med_skank.oga`
- `dog_bark_small_01.ogg` - `File:Rallying.ogg` by Retron at English Wikipedia - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3ARallying.ogg`
- `dog_talk_01.ogg` - `File:Lisa talking.ogg` by Jono0221 - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3ALisa_talking.ogg`
- `dog_howl_01.ogg` - `File:Wolf howls.ogg` by Public Domain (Wikimedia Commons) - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AWolf_howls.ogg`
- `dog_bark_yip_01.ogg` - `Derived (pitch/formant-adapted) from File:George vuf 1996.ogg` by Broadbeer (adapted by STORM TEAM) - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File:George_vuf_1996.ogg`
- `parrot_grey_01.ogg` - `File:Psittacus erithacus making some noise.ogg` by Amada44 - License: `CC-BY-3.0` - Source: `https://commons.wikimedia.org/wiki/File%3APsittacus_erithacus_making_some_noise.ogg`
- `parrot_grey_02.ogg` - `File:Psittacus erithacus making some noise.ogg` by Amada44 - License: `CC-BY-3.0` - Source: `https://commons.wikimedia.org/wiki/File%3APsittacus_erithacus_making_some_noise.ogg`
- `parrot_ringneck_01.ogg` - `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 - License: `CC-BY-3.0` - Source: `https://commons.wikimedia.org/wiki/File%3ATalking_Parrot_%28Psittacula_krameri%29.ogg`
- `parrot_cockatoo_01.ogg` - `File:Yellow-tailed Black Cockatoos.ogg` by Wardie44 - License: `Public Domain` - Source: `https://commons.wikimedia.org/wiki/File%3AYellow-tailed_Black_Cockatoos.ogg`
- `parrot_budgie_01.ogg` - `File:Domesticated budgerigars birdsong 02.ogg.mp3` by Pyb - License: `CC-BY-4.0` - Source: `https://commons.wikimedia.org/wiki/File%3ADomesticated_budgerigars_birdsong_02.ogg.mp3`
- `parrot_cockatiel_01.ogg` - `File:Perruche.ogg` by Bubulcus - License: `CC-BY-3.0` - Source: `https://commons.wikimedia.org/wiki/File%3APerruche.ogg`
- `parrot_lovebird_01.ogg` - `File:Aufgeregte Katharinasittiche.ogg` by Kathinetzwerk - License: `CC-BY-3.0` - Source: `https://commons.wikimedia.org/wiki/File%3AAufgeregte_Katharinasittiche.ogg`
- `parrot_macaw_01.ogg` - `File:Kea (Nestor notabilis) song.ogg` by Department of Conservation - License: `CC-BY-4.0` - Source: `https://commons.wikimedia.org/wiki/File%3AKea_%28Nestor_notabilis%29_song.ogg`
- `parrot_amazon_01.ogg` - `File:North-island-kaka.mp3` by Department of Conservation - License: `CC-BY-4.0` - Source: `https://commons.wikimedia.org/wiki/File%3ANorth-island-kaka.mp3`

### Derived Talking Parrot Signature Clips (12 Clips, MIT Piper + CC-BY-3.0 Squawk + STORM TEAM `ParrotSyrinxDSP`)

Synthesized using open-source MIT-licensed Piper Neural TTS (`rhasspy/piper-voices`: `ru_RU-dmitri-medium` trained on CC0 OHF-Voice dataset for RU; `en_US-ljspeech-medium` trained on Public Domain LJ Speech dataset for EN) piped through STORM TEAM `ParrotSyrinxDSP` and layered with a 110ms avian squawk transient from `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`):

- `parrot_say_kesha_durak.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_krasavchik.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_privet.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_horoshiy.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_oreshek.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_umnitsa.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_kniga.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_poglad.ogg` - Derived via Piper Neural TTS (`ru_RU-dmitri-medium`, MIT / CC0-1.0) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + CC0-1.0 + CC-BY-3.0`
- `parrot_say_polly.ogg` - Derived via Piper Neural TTS (`en_US-ljspeech-medium`, MIT / Public Domain) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + Public Domain + CC-BY-3.0`
- `parrot_say_pretty.ogg` - Derived via Piper Neural TTS (`en_US-ljspeech-medium`, MIT / Public Domain) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + Public Domain + CC-BY-3.0`
- `parrot_say_hello.ogg` - Derived via Piper Neural TTS (`en_US-ljspeech-medium`, MIT / Public Domain) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + Public Domain + CC-BY-3.0`
- `parrot_say_goodbook.ogg` - Derived via Piper Neural TTS (`en_US-ljspeech-medium`, MIT / Public Domain) + STORM TEAM `ParrotSyrinxDSP` + `File:Talking Parrot (Psittacula krameri).ogg` by Amada44 (`CC-BY-3.0`) - License: `MIT + Public Domain + CC-BY-3.0`

License text references:
- MIT License: `https://opensource.org/licenses/MIT`
- CC0 1.0 Universal: `https://creativecommons.org/publicdomain/zero/1.0/`
- CC BY 3.0 Unported: `https://creativecommons.org/licenses/by/3.0/`
- CC BY 4.0 International: `https://creativecommons.org/licenses/by/4.0/`

## Rust Dependencies (`Cargo.toml`)

All direct Rust crates (`axum`, `tokio`, `serde`, `serde_json`, `chrono`,
`reqwest`, `zip`, `quick-xml`, `encoding_rs`, `chardetng`, `image`, `walkdir`,
`sha2`, `base64`, `regex`, `rand`, `url`, `bytes`, `futures-util`, `tao`, `wry`,
`webview2-com`, `windows-core`, `rfd`, `open`, `windows-sys`, `jni`, `winres`)
are licensed under MIT, Apache-2.0, or BSD/ISC-compatible open-source licenses.

## UX and Ecosystem Acknowledgments

- ReadEra, Calibre, Foliate, and KOReader for e-reader UX inspiration.
- SelfPub (LitRes Authors) for book publication API interoperability.
- STORM HYPER VELVET 2.0.0 design system by STORM TEAM.
