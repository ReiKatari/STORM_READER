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

## Rust Dependencies (`Cargo.toml`)

All direct Rust crates (`axum`, `tokio`, `serde`, `serde_json`, `chrono`,
`reqwest`, `zip`, `quick-xml`, `encoding_rs`, `chardetng`, `image`, `walkdir`,
`sha2`, `base64`, `regex`, `rand`, `url`, `bytes`, `futures-util`, `tao`, `wry`,
`rfd`, `open`, `windows-sys`, `jni`, `winres`) are licensed under MIT,
Apache-2.0, or BSD/ISC-compatible open-source licenses.

## UX and Ecosystem Acknowledgments

- ReadEra, Calibre, Foliate, and KOReader for e-reader UX inspiration.
- SelfPub (LitRes Authors) for book publication API interoperability.
- STORM HYPER VELVET 2.0.0 design system by STORM TEAM.
