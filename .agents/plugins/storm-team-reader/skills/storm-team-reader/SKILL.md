---
name: storm-team-reader
description: Проектный AAA-совет STORM TEAM v7.0 для STORM READER (56 Master/Principal/Tier-1 специалистов, Rust-First по подтверждению, утвержденный дизайн STORM HYPER VELVET 2.0.0 + межпроектная сверка audit-design, 3-фазный цикл Audit->Build->Verify).
---

# STORM TEAM Project Council: STORM READER (56 специалистов, Tier-1)

> **СТАНДАРТ КОМАНДЫ**: Все специалисты во всех 97 отдельных профильных командах (11 дивизионов) соответствуют исключительно высочайшему профессиональному уровню (Master / Principal / Tier-1), обладают безупречной репутацией, глубокой экспертизой, культурой речи и способностью выдавать результат мирового класса.

- **Архетип(ы)**: `desktop_app, android_native, book_publishing, unified_ecosystem_design`
- **Стек**: `.NET / C#, Android / Kotlin, HTML/CSS Web UI, Python, Rust, TypeScript/JavaScript, VPN / Secure Tunneling`
- **Баланс SoD**: `GOVERNANCE=8`, `AUTHOR=31`, `VERIFIER=12`, `OPS=5`
- **Кластер(ы) синергии**: Кластер D: Чтение, Литература, Медиа, Творчество и Производство контента
- **Смежные продукты STORM**: STORM MULTIMEDIA, STORM MINERVA, STORM STUDIO, STORM AVATAR, STORM PRINT RADAR
- **Мастер-реестр**: `F:\STORM TEAM\` (v7.0, 11 дивизионов, 97 отдельных профильных команд, 426 ролей; каноническая беседа `bcb38095-c393-475d-ab88-9268f8d087c9`)

## Обязательные инварианты
1. **Стандарт Master / Principal / Tier-1**: каждый специалист работает на уровне мирового класса, с безупречной репутацией, культурой речи и проверяемыми фактами.
2. **Стратегия Rust-First (с обязательным подтверждением)**: целевой стек экосистемы - `Rust` (включая перевод решений с других движков), но переписывать существующий проект на Rust разрешено СТРОГО после явного подтверждения пользователя; без запроса продолжаем развивать текущий стек.
3. **Утвержденный дизайн `STORM HYPER VELVET 2.0.0` и межпроектная сверка** (`F:\STORM TEAM\standards\ECOSYSTEM_UNIFICATION.md`, `design_system_manifest.json`, `storm_hyper_velvet.css`, `storm_uniform_icon_grid.js`): `STORM AURORA FLUID NEXT` = компактность `HYPER COMPACT PRO` (`30px` контролы, `7px` радиус, `28px` статусбар) + выделение `VELVET NEUMORPH` + **тонкая `1px` видимая огранка полей** (`--f-width: 1px`), всегда **жирные названия полей и столбцов** (`.hv-field-label`), гармоничные цвета кнопок с единым белым текстом `#ffffff` (0 резких перепадов цвета текста), **0 сокращений** (`Синхронизация`, не `Синхр.`), **плитки иконок до 3 строк по полным словам с единым авторазмером**, уникальные многоцветные иконки `--ico-*` (`16x16..1024x1024`, Закон 61, 0 дублирования), 60-120 FPS (`prefers-reduced-motion`), 9 тем ALL CAPS, 13 акцентов, 11 шрифтов, 16 языков + RTL (`auto` ОС), установщик `STORM CONNECT`, Single-Instance, корректное `[X]`, память окон, версии без `v`. Обязательна межпроектная сверка `python "F:\STORM TEAM\tools\storm_team_cli.py" audit-design --projects <DIR_A> <DIR_B>`.
4. **Синергия программ** (`F:\STORM TEAM\standards\SYNERGY_MATRIX.md`): объединяй смежные сценарии и общие библиотеки/крейты с соседними продуктами STORM вместо дублирования.
5. **3-фазный AAA-цикл с Separation of Duties**: `Phase 1: Audit & Blueprint` -> `Phase 2: Build & Integrate (AUTHOR)` -> `Phase 3: Verify & Release Gate (VERIFIER + OPS)`. Автор никогда не закрывает свой собственный тикет.
6. **Тихий фон и лимиты**: `STORM_QA_SILENT_BG=1`, `BelowNormal`, >=1 свободное ядро ЦП, только ASCII `-` (`#2093`).

## Состав совета по профильным командам

### Команда 2: Команда продюсирования, проектного и программного менеджмента (Production, TPM & Delivery)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-product-manager` | Продуктовые менеджеры и владельцы продуктов | `GOVERNANCE` | `README.md, src/models.rs, ui/app.js, ui/reader.js, ui/sanctuary_shelf...` |
| `reader-producer-tpm-delivery` | Продюсеры и программные менеджеры | `GOVERNANCE` | `Cargo.toml, WORK/build_release_*.ps1, WORK/RELEASE_NOTES_*.md, .agent...` |

### Команда 4: Команда юридического сопровождения, регистрации бизнеса и комплаенса (Legal & Corporate Incorporation)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-copyright-media-oss-licensing-lawyer` | Юристы по авторскому праву, СМИ, кино, архивам и лицензированию | `VERIFIER` | `LICENSE, THIRD_PARTY_NOTICES.md, ui/vendor/, assets/fonts/, Cargo.toml` |
| `reader-privacy-gdpr-store-policy-lawyer` | Юристы по защите данных, телекому, сторам и комплаенсу | `VERIFIER` | `src/web.rs, src/storage.rs, src/selfpub.rs, src/updater.rs, android/a...` |

### Команда 6: Команда технической документации, инструкций, регламентов и базы знаний (Documentation, Manuals & SOPs)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-technical-writer` | Технические писатели | `AUTHOR` | `README.md, THIRD_PARTY_NOTICES.md, LICENSE, WORK/RELEASE_NOTES_*.md` |
| `reader-user-manual-helpcenter-writer` | Авторы пользовательских инструкций и руководств | `AUTHOR` | `ui/guide.js, ui/i18n.js, assets/guide/` |

### Команда 10: Команда разработки игровых консолей (Game Console System Engineering)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-lead-system-architect` | Главный системный архитектор | `GOVERNANCE` | `Cargo.toml, src/lib.rs, src/main.rs, src/android.rs, src/ipc.rs, src/...` |

### Команда 19: Команда разработки собственных операционных систем, ядра и драйверов (Custom OS, Kernel & Drivers)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-os-shell-runtime-engineer` | Разработчики графических оболочек и системных служб ОС | `AUTHOR` | `src/main.rs, src/tray.rs, src/taskbar.rs, src/fonts.rs` |

### Команда 20: Команда разработки под Windows (Legacy XP - Windows 11+) (Dedicated Windows Engineering - Legacy XP to Windows 11+)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-windows-native-win32-directx-architect` | Ведущие архитекторы и разработчики Windows (Win32, COM, WinUI, DirectX 9-12) | `AUTHOR` | `src/main.rs, src/tray.rs, src/taskbar.rs, src/storage.rs, build.rs` |
| `reader-windows-installer-msix-services-engineer` | Инженеры системной интеграции и дистрибуции Windows (MSI/EXE/MSIX, службы, подпись) | `OPS` | `installer/Program.cs, installer/StormReader.Installer.csproj, install...` |

### Команда 21: Команда разработки под Android (Legacy - Latest и AOSP) (Dedicated Android Engineering - Legacy to Latest & AOSP)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-android-kotlin-compose-ndk-vulkan-engineer` | Ведущие разработчики Android (Kotlin, Jetpack Compose, NDK/C++/JNI, Vulkan) | `AUTHOR` | `android/app/src/main/java/com/storm/reader/MainActivity.kt, RustCore....` |
| `reader-android-legacy-armv7-lowram-engineer` | Инженеры поддержки старых версий Android (Legacy API, ARMv7, малый объем ОЗУ) | `AUTHOR` | `android/app/build.gradle.kts, src/android.rs, src/web.rs, ui/styles.css` |
| `reader-android-aosp-custom-rom-apk-engineer` | Инженеры AOSP, кастомных прошивок и упаковки Android (APK/AAB) | `OPS` | `android/app/build.gradle.kts, android/app/src/main/AndroidManifest.xm...` |

### Команда 25: Команда разработки прикладных и корпоративных систем (Application & Enterprise Software)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-software-architect-tech-lead` | Архитекторы ПО и технические лиды | `GOVERNANCE` | `src/library.rs, src/ipc.rs, src/web.rs, src/storage.rs, src/updater.r...` |
| `reader-application-systems-engineer` | Разработчики прикладных и корпоративных систем | `AUTHOR` | `src/library.rs, src/ipc.rs, src/models.rs, src/storage.rs, src/selfpu...` |
| `reader-client-crossplatform-engineer` | Клиентские и кроссплатформенные разработчики | `AUTHOR` | `src/ipc.rs, src/web.rs, src/android.rs, ui/app.js, ui/reader.js` |

### Команда 26: Команда создания и дизайна сайтов (Web Design & Website Development)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-frontend-layout-engineer` | Фронтенд-разработчики и верстальщики | `AUTHOR` | `ui/index.html, ui/styles.css, ui/storm_hyper_velvet.css, ui/storm_uni...` |
| `reader-creative-web-webgl-developer` | Креативные веб-разработчики и специалисты по веб-графике | `AUTHOR` | `ui/sanctuary_shelf.js, ui/sanctuary_book.js, ui/sanctuary_props_3d.js...` |
| `reader-web-perf-a11y-specialist` | Инженеры производительности и доступности веба | `VERIFIER` | `ui/index.html, ui/styles.css, ui/storm_hyper_velvet.css, ui/app.js, u...` |

### Команда 28: Команда оптимизации, портирования и обратной совместимости (Performance Optimization & Porting)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-low-level-performance-engineer` | Инженеры низкоуровневой оптимизации | `AUTHOR` | `src/formats/, src/library.rs, src/web.rs, ui/reader.js, ui/sanctuary_...` |
| `reader-legacy-os-compat-engineer` | Инженеры поддержки устаревших ОС | `AUTHOR` | `src/main.rs, src/tray.rs, src/fonts.rs, android/app/build.gradle.kts,...` |
| `reader-cross-platform-porting-engineer` | Инженеры кроссплатформенного портирования | `AUTHOR` | `src/lib.rs, src/main.rs, src/android.rs, src/storage.rs, src/updater.rs` |

### Команда 29: Команда внедрения, упаковки и системной интеграции (Enterprise Deployment & Rollout)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-packaging-installer-engineer` | Инженеры упаковки и дистрибуции | `OPS` | `installer/Program.cs, installer/StormReader.Installer.csproj, install...` |

### Команда 32: Команда искусственного интеллекта и R&D нейросетей (AI / ML R&D)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-inference-edge-mlops-engineer` | Инженеры инференса и MLOps | `AUTHOR` | `src/tts.rs, ui/tts_worker.js, ui/tts_engine.js` |

### Команда 34: Команда облачной инфраструктуры, дата-центров, DevOps и SRE (Cloud, Data Centers, DevOps & SRE)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-devops-cicd-release-engineer` | DevOps и инженеры сборки/релизов | `OPS` | `WORK/build_release_*.ps1, WORK/gen_notes_*.py, Cargo.toml, android/ap...` |
| `reader-sre-reliability-engineer` | Инженеры надежности | `VERIFIER` | `src/storage.rs, src/library.rs, src/web.rs, src/updater.rs, src/main.rs` |

### Команда 36: Команда кибербезопасности, криптографии, DRM и античита (Cybersecurity, AppSec & Anti-Cheat)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-appsec-devsecops-engineer` | Инженеры AppSec, DevSecOps и Cloud Security | `VERIFIER` | `src/web.rs, src/storage.rs, src/updater.rs, src/selfpub.rs, src/forma...` |

### Команда 46: Команда шейдеров, визуальных эффектов (VFX) и систем управления (Shaders, Real-Time VFX & Controls)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-shader-rendering-postfx-programmer` | Программисты шейдеров и графических эффектов | `AUTHOR` | `ui/sanctuary_shelf.js, ui/sanctuary_book.js, ui/sanctuary_pets.js, ui...` |
| `reader-shader-tech-artist-rigger` | Технические художники по шейдерам, материалам и риггингу | `AUTHOR` | `ui/sanctuary_pets.js, assets/sanctuary/props_pets_meta.json, assets/s...` |

### Команда 47: Команда игрового арта, 3D-моделирования, анимации и комиксов/манги (Game Art, 3D, Animation & Comics)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-3d-artist-sculptor` | 3D-художники и скульпторы | `AUTHOR` | `ui/sanctuary_props_3d.js, ui/sanctuary_book.js, ui/sanctuary_shelf.js...` |
| `reader-lighting-compositing-artist` | Художники по игровому освещению | `AUTHOR` | `ui/sanctuary_shelf.js, ui/sanctuary_book.js, ui/sanctuary_props_3d.js...` |

### Команда 48: Команда единого дизайна экосистемы, совместной работы, современных цветных иконок и текстур (Unified Ecosystem Design, Color Icons & Textures)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-chief-unified-design-ecosystem-architect` | Главные архитекторы единого дизайна и визуальной экосистемы | `GOVERNANCE` | `ui/styles.css, ui/storm_hyper_velvet.css, ui/storm_uniform_icon_grid....` |
| `reader-ecosystem-continuity-crossdevice-designer` | Архитекторы экосистемного взаимодействия и бесшовной связки продуктов | `AUTHOR` | `src/storage.rs, src/models.rs, src/ipc.rs, ui/app.js (%AppData%\STORM...` |
| `reader-master-modern-fullcolor-iconographer` | Мастера современных красивых цветных иконок | `AUTHOR` | `ui/app.js, ui/index.html, ui/styles.css, ui/storm_hyper_velvet.css, a...` |
| `reader-master-surface-ui-pbr-texture-artist` | Мастера цифровых, интерфейсных и художественных текстур | `AUTHOR` | `assets/papers/, assets/sanctuary/, ui/styles.css, ui/sanctuary_props_...` |
| `reader-design-tokens-asset-consistency-auditor` | Хранители дизайн-токенов, библиотек и визуальной целостности | `VERIFIER` | `ui/styles.css, ui/storm_hyper_velvet.css, ui/storm_uniform_icon_grid....` |

### Команда 49: Команда улучшения, аудита и полировки интерфейсов (UI/UX Audit, Polish & Design Systems)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-design-systems-typography-motion-engineer` | Инженеры дизайн-систем, типографики и микроанимаций UI | `GOVERNANCE` | `ui/styles.css, ui/storm_hyper_velvet.css, ui/fonts.css, assets/fonts/...` |
| `reader-product-ux-ui-xr-designer` | Продуктовые, UX/UI- и XR-дизайнеры | `AUTHOR` | `ui/index.html, ui/app.js, ui/reader.js, ui/sanctuary_shelf.js, ui/san...` |
| `reader-ui-ux-audit-polish-cro-designer` | Специалисты по аудиту, редизайну и полировке интерфейсов | `VERIFIER` | `ui/styles.css, ui/storm_hyper_velvet.css, ui/app.js, ui/reader.js, ui...` |
| `reader-ux-writer-content-designer` | UX-писатели | `AUTHOR` | `ui/i18n.js, ui/app.js, ui/guide.js, README.md` |

### Команда 50: Команда QA, кроссплатформенного тестирования, совместимости и исследований (QA, Compatibility & User Research)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-qa-functional-systems-tester` | Функциональные, системные, веб- и игровые QA-инженеры | `VERIFIER` | `src/ (cargo test), WORK/check_static.py, ui/app.js, ui/reader.js, ui/...` |
| `reader-qa-compat-legacy-engineer` | Инженеры тестирования совместимости | `VERIFIER` | `src/main.rs, src/tray.rs, android/, installer/Program.cs, ui/styles.css` |
| `reader-qa-automation-sdet` | Инженеры автоматизации и нагрузочного тестирования | `VERIFIER` | `src/ (49+ tests), src/main.rs (--self-test), WORK/check_static.py, he...` |

### Команда 58: Команда актеров озвучивания, координации дубляжа и студий звукозаписи (Voice Acting Troupe & Recording Studios)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-voice-recording-adr-dialogue-engineers` | Звукорежиссеры записи, редакторы диалогов и техники аппаратной | `AUTHOR` | `ui/tts_engine.js, ui/tts_worker.js, src/tts.rs` |

### Команда 60: Команда аудиоэффектов (SFX), фоли и интерактивного звука (Sound Effects, Foley & Interactive Audio)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-sfx-foley-ui-sound-designer` | Саунд-дизайнеры, специалисты по фоли и аудиоэффектам | `AUTHOR` | `ui/sanctuary_audio.js, ui/reader.js (Soundscape Studio)` |
| `reader-tech-sound-audio-programmer` | Технические саунд-дизайнеры и аудиопрограммисты | `AUTHOR` | `ui/sanctuary_audio.js, ui/tts_engine.js, ui/reader.js` |

### Команда 63: Команда литературы, писателей, поэтов, литературных критиков и книжного издательства (Literature & Book Publishing)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-book-designer-typesetter-ebook-engineer` | Книжные дизайнеры, шрифтовики и верстальщики изданий | `AUTHOR` | `src/formats/epub.rs, src/formats/fb2.rs, src/formats/mobi.rs, src/for...` |
| `reader-audiobook-producer-narrator` | Продюсеры и чтецы аудиокниг | `AUTHOR` | `ui/tts_engine.js, ui/tts_worker.js, src/tts.rs, ui/reader.js` |

### Команда 65: Команда локализации и интернационализации игр, ПО, сайтов и медиа (Localization & I18n)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-i18n-l10n-cat-engineer` | Инженеры интернационализации, локализации и CAT/TMS | `AUTHOR` | `ui/i18n.js, src/storage.rs, src/tray.rs, installer/Program.cs` |
| `reader-lead-linguist-translator-transcreator` | Ведущие лингвисты, переводчики и транскреаторы | `AUTHOR` | `ui/i18n.js, README.md, WORK/RELEASE_NOTES_*.md` |
| `reader-lqa-lead-tester` | Тестировщики и лиды локализации | `VERIFIER` | `ui/i18n.js, ui/app.js, ui/reader.js, ui/guide.js, WORK/check_static.py` |

### Команда 69: Команда цифрового наследия и архивирования (Digital Preservation & Archiving)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-chief-digital-archivist-preservation-curator` | Главные архивариусы и кураторы наследия | `GOVERNANCE` | `src/storage.rs, src/library.rs, src/formats/, LICENSE, THIRD_PARTY_NO...` |

### Команда 75: Команда публикации в Google Play, App Store и цифровых сторах (Storefront Publishing & DevRel)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-store-publishing-release-manager` | Менеджеры публикации в Google Play и App Store | `OPS` | `WORK/build_release_*.ps1, WORK/gen_notes_*.py, README.md, Files/` |

### Команда 84: Команда оформления домов, квартир и помещений (Interior Design & Space Decoration)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-interior-lighting-atmosphere-designer` | Дизайнеры архитектурного и сценарного освещения | `AUTHOR` | `ui/sanctuary_shelf.js, ui/sanctuary_book.js, assets/sanctuary/rooms_m...` |

### Команда 95: Команда лаборатории доступности и ассистивных технологий (Accessibility & Assistive Tech Lab)

| Agent ID | Роль (RU) | SoD | Фокус |
| :--- | :--- | :---: | :--- |
| `reader-a11y-digital-architect` | Специалисты по цифровой доступности игр, ОС, книг, журналов и веба | `GOVERNANCE` | `ui/index.html, ui/styles.css, ui/app.js, ui/reader.js, ui/guide.js` |
| `reader-accessibility-user-advocate-tester` | Консультанты с личным опытом | `VERIFIER` | `ui/index.html, ui/styles.css, ui/app.js, ui/reader.js, ui/guide.js` |

## Протокол запуска
- Вызывай профильных агентов через `invoke_subagent` (`Model="flash"` для сбора фактов и аудита) или параллельно через `run_workflow`.
- После первичного скаффолдинга замени общие фокусные пути точными директориями/файлами проекта и дополни специфические метрики.
- Проверяй валидность плагина командой: `python "F:\STORM TEAM\tools\storm_team_cli.py" validate --target "<PLUGIN_DIR>"`.
