<p align="center"><img src="logo.png" width="180" alt="STORM READER"></p>

<h1 align="center">STORM READER</h1>

<p align="center"><strong>Современная, компактная и быстрая читалка-библиотека на Rust с коллекциями и прямой публикацией в SelfPub (ЛитРес Авторы)</strong></p>

---

## **О проекте**

**STORM READER** - быстрое, компактное и плавное настольное приложение для Windows, созданное на языке **Rust** в едином фирменном стиле экосистемы **STORM** (**STORM AURORA FLUID**, как в **STORM LIMITS** и **STORM TORRENT**). Программа объединяет удобство и функциональность **ReadEra** и классических настольных библиотек с поддержкой пользовательских коллекций, офлайн-движками **PDF.js** и **DjVu.js**, озвучиванием текста (TTS), цитатами, статистикой чтения и встроенным модулем прямой публикации книг целиком в редактор **SelfPub (ЛитРес Авторы)**.

---

## **Ключевые возможности**

- **12+ форматов электронных книг и документов**:
  - Художественные и текстовые: **EPUB** (EPUB 2 / EPUB 3), **FB2** и **FB2.ZIP / FBZ** (с автоопределением кодировок UTF-8, UTF-16, Windows-1251, KOI8-R), **MOBI / AZW / AZW3 / PRC** (чистый Rust PalmDOC LZ77), **DOCX**, **ODT**, **RTF**, **TXT**, **Markdown**, **HTML**.
  - Фиксированная верстка и комиксы: **PDF** (офлайн **PDF.js** с потоковой загрузкой HTTP Range и автообрезкой белых полей), **DjVu** (офлайн **DjVu.js**), **CBZ / CBT / ZIP-архивы** с комиксами и мангой (предзагрузка соседних страниц, режимы **LTR / RTL**, разворот и **Webtoon**).
- **Умная библиотека и коллекции**:
  - Полки: **Читаю сейчас**, **Все книги**, **Избранное**, **К чтению**, **Прочитано**, **Корзина** (мягкое удаление и восстановление).
  - Полноценные пользовательские **Коллекции** с цветом, описанием, мгновенным созданием прямо из карточки книги, фильтрацией и массовым добавлением книг.
  - Группировка по **Авторам**, **Сериям** (с нумерацией томов), **Отслеживаемым папкам**, дедупликация по **SHA-256**, 4 вида отображения (**Сетка**, **Таблица с вертикальными разделителями**, **Компактный список**, **Книжная полка**), живой поиск и сортировка по 9 параметрам.
- **Профессиональный движок чтения**:
  - **Мультивкладочное чтение**: держите несколько книг открытыми одновременно с сохранением позиции каждой.
  - **Постраничный режим, 2-страничный разворот и непрерывная лента**, 5 тем бумаги (**Как тема**, **День**, **Сепия**, **Сумерки**, **OLED**), 6 книжных шрифтов, гибкая настройка размера, межстрочного интервала, полей, красной строки, переносов, яркости и теплого ночного фильтра.
  - **Выделения 5 цветов**, закладки, заметки, всплывающие окна сносок, поиск по тексту книги, экспорт цитат в **Markdown**, **Автопрокрутка**, **Озвучивание (TTS)** через Web Speech API и режим чтения **на весь экран (Zen Fullscreen)**.
- **Статистика чтения и резервные копии**:
  - Ежедневная цель чтения с кольцевым индикатором, подсчет текущей и лучшей серии дней, **сглаженный график Безье за 14 дней**, распределение форматов, а также полный **экспорт и восстановление библиотеки в `.zip`**.
- **Раздел «Публикация» (SelfPub / ЛитРес Авторы)**:
  - Авторизация по Email/паролю или Cookie с локальным шифрованием сессии через **Windows DPAPI** (сессия никуда не передается, кроме `selfpub.ru`).
  - Вставьте ссылку на редактор (например `https://selfpub.ru/books/1241648/editor-concept/?`) или выберите книгу из списка своих публикаций / создайте новую.
  - Предпросмотр структуры книги (главы, абзацы, иллюстрации, знаки), выбор глав, автоматическая загрузка иллюстраций (`PNG/JPG` до 5 МБ), конвертация сносок во всплывающие подсказки `cdx-tooltip`, сохранение главного заголовка книги (уровень 1), опциональная вставка «конца бесплатного фрагмента» и **мгновенная передача книги целиком в редактор**.
  - Кнопки быстрого перехода к редактору, странице публикации и отправки на модерацию.
- **Единый стиль экосистемы STORM**:
  - **9 тем оформления** (`MIDNIGHT`, `NIGHT`, `DARK`, `DAY`, `FANTASY`, `CYBERPUNK`, `WARHAMMER 40K`, `ELEMENTAL`, `STORM`), **13 акцентных цветов**, **10 шрифтов интерфейса**, **11 языков** (по умолчанию язык ОС), масштабирование UI, **Drag-and-Drop** файлов и папок в любую точку окна, компактный режим, кастомное тёмное меню **Close-to-Tray** без иконок и автоматическая проверка обновлений.

---

## **Установка и запуск**

- **Установщик Windows (`Standard` / `Portable`)**: запустите установщик `STORM_READER_<версия>_Setup.exe`. В стандартном режиме программа устанавливается в `C:\Program Files\STORM READER` с ярлыками, ассоциациями форматов (`.epub`, `.fb2`, `.pdf`, `.djvu`, `.mobi`, `.azw3`, `.cbz`) и правилами брандмауэра Windows. В портативном режиме создаются маркер `.portable` и локальная папка `data/`.
- **Портативная версия**: распакуйте архив `STORM_READER_<версия>_Portable.zip` в любую удобную папку и запустите `STORM READER.exe`.
- **Горячие клавиши**:
  - `Ctrl+O` - добавить книги в библиотеку
  - `Ctrl+D` - добавить закладку в режиме чтения
  - `ArrowLeft` / `ArrowRight` / `PageUp` / `PageDown` / `Space` - листать страницы
  - `F11` - полноэкранный режим чтения (Zen Fullscreen)
  - `Esc` - закрыть активное модальное окно, меню или выйти из Zen Fullscreen

---

## **Сборка из исходного кода**

```powershell
$env:CARGO_BUILD_JOBS = "4"
cargo build --release -j 4
```

---

## **Благодарности**

- **ReadEra**, **Calibre**, **Foliate**, **KOReader** - за вдохновение в удобстве чтения, работе с коллекциями, цитатами и форматами книг.
- **Mozilla PDF.js** и **DjVu.js (RussCoder)** - за качественный офлайн-рендеринг PDF и DjVu документов.
- **Rust**, **tao / wry**, **axum**, **tokio**, **zip**, **quick-xml**, **encoding_rs**, **chardetng**, **image**, **reqwest**, **rfd** - за высокопроизводительное ядро, нативную оболочку WebView2 и парсеры форматов.
- **SelfPub (ЛитРес Авторы)** - за современную платформу публикации электронных книг и открытый формат блоков Editor.js.
- **STORM LIMITS** и **STORM TORRENT** - за общую архитектуру, систему тем, иконок и единый визуальный стандарт **STORM AURORA FLUID**.

---

## **English Overview**

**STORM READER** is a fast, compact, and fluid desktop e-book reader and library manager for Windows written in **Rust** following the unified **STORM AURORA FLUID** design system (shared with **STORM LIMITS** and **STORM TORRENT**).

- **12+ Book & Document Formats**: Native Rust parsers for **EPUB 2/3**, **FB2 / FB2.ZIP / FBZ**, **MOBI / AZW / AZW3 / PRC**, **DOCX**, **ODT**, **RTF**, **TXT**, **Markdown**, **HTML**, plus offline **PDF.js** (HTTP Range streaming + auto-crop white margins), **DjVu.js**, and **CBZ / CBT** comic/manga archives (preloading, LTR/RTL, double spread, Webtoon).
- **Smart Library & Collections**: Reading Now, All Books, Favorites, To Read, Completed, Trash, Authors, Series, Watch Folders, SHA-256 deduplication, customizable **Collections** with inline creation, Grid / Table / Compact / Bookshelf views, live search, and multi-book batch actions.
- **Full Reader Experience**: Multi-book tabs, 1/2-page spread & vertical scroll, 5 paper themes (`Sync`, `Day`, `Sepia`, `Twilight`, `OLED`), rich typography controls, brightness/warmth filter, 5-color highlights, notes, footnote popups, in-book search, Markdown export, smooth auto-scroll, Web Speech API TTS, and Zen Fullscreen.
- **Statistics & Backups**: Daily goal radial gauge, reading streaks, 14-day Bezier spline chart, format breakdown, and full `.zip` library backup/restore.
- **SelfPub (LitRes Authors) Publishing**: DPAPI-encrypted session auth (email/password or cookie), editor URL parser, live book/chapter/image preview, automatic image upload (`PNG/JPG` up to 5 MB), footnote tooltip conversion, preserved level-1 title block invariant, and instant full-book push directly into `editor-concept`.
- **Unified STORM UI**: 9 themes, 13 accents, 10 UI fonts, 11 languages (OS default), UI scaling, everywhere Drag-and-Drop, Compact Mode, custom themed Close-to-Tray menu, and automatic updates.

```powershell
$env:CARGO_BUILD_JOBS = "4"
cargo build --release -j 4
```

## **Acknowledgments**

- **ReadEra**, **Calibre**, **Foliate**, **KOReader** - for UX inspiration in reading comfort, collections, annotations, and format support.
- **Mozilla PDF.js** and **DjVu.js (RussCoder)** - for reliable offline PDF and DjVu rendering.
- **Rust**, **tao / wry**, **axum**, **tokio**, **zip**, **quick-xml**, **encoding_rs**, **chardetng**, **image**, **reqwest**, **rfd** - for the high-performance core, native WebView2 shell, and format engines.
- **SelfPub (LitRes Authors)** - for the publishing platform and Editor.js block workflow.
- **STORM LIMITS** and **STORM TORRENT** - for the shared Rust architecture and unified **STORM AURORA FLUID** design system.
