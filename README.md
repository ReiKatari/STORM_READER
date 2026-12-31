<p align="center">
  <img src="assets/icon.png" alt="STORM READER" width="128" height="128"/>
</p>

<h1 align="center">STORM READER</h1>

<p align="center">
  <img src="https://img.shields.io/badge/Rust-Native-8b5cf6?style=for-the-badge&logo=rust&logoColor=white" alt="Rust"/>
  <img src="https://img.shields.io/badge/WebView2-Edge-06b6d4?style=for-the-badge" alt="WebView2"/>
  <img src="https://img.shields.io/badge/Android-APK-10b981?style=for-the-badge&logo=android&logoColor=white" alt="Android"/>
  <img src="https://img.shields.io/badge/Axum-Tokio-3b82f6?style=for-the-badge" alt="Axum"/>
  <img src="https://img.shields.io/badge/PDF.js-Offline-f59e0b?style=for-the-badge" alt="PDF.js"/>
  <img src="https://img.shields.io/badge/DjVu.js-Offline-fb7185?style=for-the-badge" alt="DjVu.js"/>
  <img src="https://img.shields.io/badge/Piper_ONNX-Neural_TTS-a855f7?style=for-the-badge" alt="Piper ONNX Neural TTS"/>
  <img src="https://img.shields.io/badge/Windows-Desktop-6366f1?style=for-the-badge" alt="Windows"/>
  <img src="https://img.shields.io/badge/Languages-16-ec4899?style=for-the-badge" alt="16 Languages"/>
</p>

## Описание

**STORM READER** - современная, компактная и высокопроизводительная кроссплатформенная библиотека и мультиформатная читалка на Rust (Windows + Android) в единой дизайн-системе **STORM PRISM** (тема по умолчанию **STORM MIDNIGHT**, 8 объемных наборов иконок). Приложение объединяет удобство каталогизации коллекций и серий, плавный многовкладочный ридер с офлайн-рендерингом PDF/DjVu/комиксов, мобильное управление жестами, статистику чтения, шифрование учетных данных (Windows DPAPI / Android SHA-256-CTR + HMAC), встроенную интерактивную инструкцию на 16 языках и модуль автоматизированной публикации в **SelfPub (ЛитРес Авторы)** с 100% проверкой сохраненной карточки.

<details>
<summary><strong>Скриншоты интерфейса</strong></summary>

<p align="center">
  <img src="assets/screenshots/01_library.png" alt="Библиотека STORM READER" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/02_settings.png" alt="Настройки STORM READER" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/03_reader.png" alt="Режим чтения STORM READER" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/04_publish.png" alt="Публикация в SelfPub" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/05_guide.png" alt="Интерактивная инструкция" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/06_mobile_library.png" alt="Мобильная библиотека Android" width="320"/>
  &nbsp;&nbsp;&nbsp;
  <img src="assets/screenshots/07_mobile_reader.png" alt="Мобильный режим чтения Android" width="320"/>
</p>
<p align="center">
  <img src="assets/screenshots/08_mobile_landscape.png" alt="Горизонтальная библиотека Android (Избранное и Все книги)" width="820"/>
</p>
<p align="center">
  <img src="assets/screenshots/09_series.png" alt="Серии книг STORM READER" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/10_sanctuary_shelf.png" alt="Живой кабинет - 3D-книжный шкаф" width="900"/>
</p>
<p align="center">
  <img src="assets/screenshots/11_sanctuary_book.png" alt="Живой кабинет - 3D-открытая книга" width="900"/>
</p>

</details>

## Происхождение и форки

STORM READER является полностью оригинальной разработкой **STORM TEAM**, созданной с нуля на Rust с единым кроссплатформенным ядром (`storm_reader_core`) для Windows WebView2 и Android WebView (JNI). Архитектура интерфейса, темы, акценты, системный трей и единый установщик следуют общим стандартам экосистемы **STORM** (наряду с **STORM LIMITS** и **STORM TORRENT**).

## Описание технологического стека

- **Единое ядро Rust (`storm_reader_core`)**: многопоточный асинхронный рантайм Tokio, локальный HTTP-сервер Axum на случайном loopback-порте с сессионным токеном, SSE-поток событий (`/api/events`) для мобильного клиента и общий контроллер IPC (`HostBridge`).
- **Windows-оболочка**: `tao` и `wry` (WebView2), кастомная безрамочная панель заголовка, системный трей с тематической отрисовкой, безопасный Drag-and-Drop и Windows DPAPI.
- **Android-оболочка**: нативная обертка Kotlin + JNI (`libstorm_reader_core.so` для `arm64-v8a` и `armeabi-v7a` с выравниванием страниц `16 KB`), безопасный `FileProvider`, аппаратно-ускоренный WebView, поддержка высокой герцовки экрана и Game Mode API, хранение данных в `/storage/emulated/0/STORM READER` с изоляцией зашифрованной сессии в приватном `filesDir`.
- **Рендеринг и форматы**: встроенные офлайн-движки Mozilla PDF.js и DjVu.js (без внешних CDN-запросов), парсеры EPUB, FB2, MOBI/AZW3, DOCX, ODT, RTF, CBZ, TXT, Markdown и HTML с санитизацией HTML/SVG и защитой от zip-бомб.
- **Нейросетевая озвучка (STORM Neural AI)**: встроенный локальный движок **Piper VITS ONNX** (`onnxruntime-web` + `@diffusionstudio/piper-wasm` внутри Web Worker без требований к внешнему API), 28 голосов (включая 5 русских голосов), литературный препроцессор русских ударений, восстановления буквы `ё`, омографов, эмоций, пауз и 3-полосного эквалайзера Web Audio API, плюс системный офлайн-синтезатор речи.
- **Интерфейс**: адаптивный HTML/CSS/JS с 13 темами оформления, 13 акцентами, плавными пружинными анимациями, стилизованными квадратными кнопками закрытия/добавления/действий, центрированными модальными окнами для всех всплывающих меню и выпадающих списков (с закрытием кликом снаружи и послойной кнопкой Назад с подтверждением выхода), адаптивными переносимыми вкладками без горизонтальной прокрутки, тихой проверкой обновлений, единым окном обновления **STORM** с переключением зеркал (`GitHub` / `STORM GAMES WORLD`), живым перечислением системных шрифтов (Windows GDI / Android), 24+ встроенными шрифтами и импортом пользовательских `.ttf`/`.otf`/`.woff2`, полной поддержкой RTL (`ar`/`ur`), мобильным плавающим доком, горизонтальным двухколоночным макетом библиотеки (Избранное и Все книги с независимой вертикальной прокруткой) и 100% локализацией на 16 языков.
- **Установщик**: единый однофайловый установщик на .NET Windows Forms со сжатием, чистыми путями установки, 5 каноническими параметрами, поддержкой тихой установки (`/S`) и безопасного удаления (`Uninstall.exe --uninstall`).

## Ключевые возможности

- **Уникальный 3D-режим «Живой кабинет»**: фотореалистичный 3D-книжный шкаф (10 интерьеров, настройка цветов стен и дерева, учет серий и перетаскивание книг по полкам), 3D-книга с реальными обложками и иллюстрациями, прошитый/клеевой переплёт, новая/старая книга, суперобложка, 8 видов бумаги с просветом оборота, плавное перелистывание со звуком шуршания, выбор места (включая кресло-качалку), 10 добавляемых предметов на столе, живые питомцы (36 пород питомцев (14 кошек, 14 собак и 8 попугаев), поглаживание и анимированный уход), погода строго за окном (солнце, дождь, гроза, град, снег, ночь), зум, латунная лупа и сохраняемые пометки пером, карандашом, маркерами и ластиком.
- **Умная библиотека, закрепленная шапка и витрина серий**: закрепленная при прокрутке верхняя панель (`Продолжить чтение`, поиск, сортировка, выбор вида, чипы форматов и панель массовых действий), широкие карточки **Серий** с веером обложек, авторами, прогрессом, сворачиваемым списком томов и переходом в отсортированную страницу серии (`#1, #2...`), сетка обложек, таблица с разделителями столбцов и общим флажком выбора, компактный список, книжная полка, фильтрация по форматам и умным токенам (`author:`, `tag:`, `series:`, `fmt:`, `fav`), переключение направления сортировки, **Выбрать все** (`Ctrl+A`), **Инвертировать**, диапазон `Shift+Click`, массовый статус, избранное, теги, коллекции, очистка корзины, поиск дубликатов и пропавших файлов.
- **Гибкое сканирование папок**: выбор режима обхода (**с подпапками (рекурсивно)** или **только верхняя папка без подпапок**), запоминание режима по умолчанию, индивидуальная настройка отслеживаемых папок, быстрое сканирование книг на Android (`Books`, `Download`, `Documents`, `STORM READER/books`) и многопоточный импорт с живым индикатором прогресса.
- **Мультиформатный ридер, широкие настройки, Soundscape Studio, X-Ray и студия TTS**: многовкладочное чтение, широкая изменяемая по ширине панель настроек (3 вкладки: `Оформление`, `Шрифт и текст`, `Комфорт`) с быстрыми профилями, 15 фонами чтения (6 базовых: `Как тема`, `День`, `Сепия`, `Крем`, `Сумерки`, `OLED`, и 9 стилизованных бумажных текстур: `Газета`, `Журнал`, `Пергамент`, `Винтаж`, `Шалфей`, `Сланец`, `Помятая газета`, `Помятая книга`, `Помятый журнал` с контрастностью WCAG AAA), отключаемыми **рваными краями** и **случайными заметками на полях** на 16 языках, плавными анимациями перелистывания, встроенной офлайн-студией атмосферных звуков **Soundscape Studio** (Web Audio: дождь, камин, море, ветер, космос и автоприглушение под TTS), модулем **Рентген книги (X-Ray)** (персонажи и термины, карта глав, пульс книги), контрастностью, буквицей, шириной строки, 24+ встроенными, системными и пользовательскими шрифтами с предпросмотром `Aa Яя`, разворотом и лентой, комиксами/мангой (LTR, RTL, Webtoon), автообрезкой PDF/DjVu, **скорочтением RSVP** (пропуск обложки, скраббер, 1-3 слова, PDF-текст), плавной **автопрокруткой** с HUD, **бионическим чтением**, **линейкой чтения**, локализованным **таймером фокуса** (пресеты и свой интервал), **оценкой оставшегося времени**, сносками, **PNG-карточками цитат**, студией **STORM Neural AI (Piper VITS ONNX)** с эмоциями, ударениями, словарем произношения, эквалайзером и таймером сна, а также дзен-режимом (`F11`).
- **Мобильный режим Android**: истинный полноэкранный режим (со скрытием системных строк состояния и навигации Android), плавающий стеклянный нижний док (5 вкладок) с **отдельной страницей Коллекций** и **полноценным хабом Меню** без дублирующих кнопок и пунктов, нижняя панель инструментов в читалке (`Оглавление`, `RSVP`, `Озвучка`, `Прокрутка`, `Ещё` в центрированном модальном окне со всеми 11 инструментами ПК), послойная системная кнопка **Назад** с подтверждением выхода, чистая верхняя строка без переполнения, свайпы (с учетом RTL), нажатие в центр, яркость свайпом по левому краю, щипок для шрифта, кнопки громкости и тактильный отклик.
- **Палитра команд (`Ctrl+K`) и оптимизация**: мгновенный переход к действиям, книгам, коллекциям и цитатам; debounce поиска `120` мс, предвычисленный поисковый индекс, бесконечная подгрузка через `IntersectionObserver`, параллельное хэширование SHA-256 и парсинг метаданных, True-LRU кэш книг с предсериализованным JSON `Bytes`, LRU-кэш обложек с `ETag` (`304 Not Modified`) и JPEG-миниатюрами, асинхронные операции записи.
- **Статистика, экспорт и бэкапы**: дневная цель, серии дней, график за 14 дней, распределение форматов, экспорт цитат в Markdown, экспорт каталога в `CSV` и `JSON` и резервные копии в ZIP.
- **Публикация в SelfPub (ЛитРес Авторы)**: прямой перенос глав и иллюстраций (с пропуском обложки и аннотации), интерактивная карточка с редактируемой аннотацией (70-1000 знаков), мультивыбором с поиском **жанров (до 3)** из каталога 911 рубрик и **тегов (до 5)**, ручным и автоматическим выбором возрастного рейтинга, нецензурной лексики и ЛГБТ-маркировки, фиксированным источником обложки `Нарисовал сам или фото из личного архива`, `Без аудиоверсии`, полностью локализованными этапами и ошибками и 100% GET-проверкой каждого сохраненного поля.
- **Безопасность и приватность**: ноль внешних сетевых запросов вне явного действия пользователя, строгий CSP, случайный токен локального API, проверка HTTPS-хостов и цифровой подписи обновлений, отсутствие телеметрии и шифрование сессий (Windows DPAPI / Android SHA-256-CTR + HMAC).
- **Интерактивная инструкция (`F1`)**: встроенное руководство с реальными скриншотами, нумерованными указателями, переходами к разделам и полной локализацией на все 16 языков.

## Поддерживаемые платформы и форматы

- **Операционные системы**: Windows (64-bit, WebView2 Runtime) и Android (`arm64-v8a`, `armeabi-v7a`, API 24+).
- **Форматы книг и документов**: `EPUB`, `FB2`, `FB2.ZIP`, `PDF`, `DJVU`, `MOBI`, `AZW3`, `DOCX`, `ODT`, `RTF`, `CBZ`, `TXT`, `MD`, `HTML`.
- **Локализация интерфейса, инструкции, установщика и документации**: 16 языков в алфавитном порядке на родном языке (автоопределение языка ОС, RTL для арабского и урду).

## Установка и запуск

- **Windows (Стандартная установка)**: скачайте файл `Setup.exe` со страницы релизов GitHub или STORM GAMES WORLD и запустите мастер установки. Путь по умолчанию: `C:\Program Files\STORM READER` (без лишних суффиксов). Тихая установка поддерживается флагом `/S`.
- **Windows (Портативный режим)**: скачайте архив `Portable.zip`, распакуйте в любую удобную папку и запустите `STORM READER.exe`. Рядом создается маркер `.portable` и каталог `data/`, без записей в реестр.
- **Android (APK)**: скачайте файл `.apk` со страницы релизов GitHub или STORM GAMES WORLD и установите на смартфон или планшет (единая подпись позволяет обновлять поверх без удаления). Данные библиотеки хранятся в `/storage/emulated/0/STORM READER`.
- **Ассоциация форматов книг**: настраивается внутри приложения в разделе `Настройки -> Система` (Windows) и через системное меню «Открыть с помощью» (Android).
- **Сворачивание в трей (Windows)**: включено по умолчанию и отключается в `Настройки -> Система`.

## Благодарности

- **Программы и идеи**: ReadEra, Calibre, Foliate, KOReader - вдохновение для каталога, вкладок, заметок и режимов чтения.
- **Форматы и движки рендеринга**: Mozilla PDF.js и DjVu.js - полноценная офлайн-работа с PDF и DjVu документами.
- **Нейросетевая озвучка (TTS)**: Piper Voices (`rhasspy/piper-voices`), `@diffusionstudio/piper-wasm` и ONNX Runtime Web - бесплатный локальный синтез живой речи.
- **Технологии и библиотеки**: Rust, `tao`, `wry`, `axum`, `tokio`, `reqwest`, `jni`, `zip`, `quick-xml`, `encoding_rs`, `chardetng`, `image`, `regex`, `serde`, Kotlin, Android WebView, .NET Windows Forms и WebView2.
- **Интеграции и сервисы**: SelfPub (ЛитРес Авторы) - API редактора книг и карточки издания.
- **Дизайн-система и стандарты**: STORM LIMITS, STORM TORRENT и единая система оформления STORM PRISM от STORM TEAM.

## Локализация и описание на 16 языках

<details>
<summary>Deutsch</summary>

<div>

**Moderne Bibliothek und E-Book-Reader auf Rust**

- Unterstützung für EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD und HTML
- Breiter Multi-Tab-Reader (3 Tabs), 15 Hintergründe (inkl. Alte Zeitung, Magazin, Pergament, Buchseite, Salbei, Schiefer), 24+ kuratierte/System-/eigene Schriften, RSVP, Autoscroll, Piper ONNX Neural TTS (Betonung, Emotionen, EQ) und Vollbildmodus
- Interaktive SelfPub-Karte: durchsuchbare Genres (max. 3), Tags (max. 5), Altersfreigabe, Hinweise, Cover-Upload und 100-%-GET-Prüfung
- 13 Themen, 13 Akzente, dynamische Schriftarten, 16 Sprachen (inkl. RTL), interaktive Anleitung (F1) und DPAPI-Sicherheit
- Android-Mobilversion (APK, arm64-v8a & armeabi-v7a): Floating-Bottom-Dock, Wischgesten, Tippzonen, Helligkeitsregelung, Lautstärketasten und Stammordner `/storage/emulated/0/STORM READER`

Installationsprogramm (`Setup.exe`) ausführen oder portables Archiv (`Portable.zip`) mit `.portable` entpacken. Dateizuordnungen befinden sich in den Einstellungen unter System.

</div>

</details>

<details>
<summary>English</summary>

<div>

**Modern Rust e-book library and multi-format reader**

- Supports EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD, and HTML
- Wide 3-tab multi-tab reader with 15 reading backgrounds (incl. Newsprint, Magazine, Parchment, Vintage, Sage, Slate), 24+ curated/system/custom fonts, fixed RSVP & Auto-Scroll, localized Focus Timer, built-in Piper ONNX Neural TTS (emotions, stresses, EQ), and Zen mode
- Interactive SelfPub card with editable annotation, searchable genres (max 3), tags (max 5), age rating, content flags, cover upload, localized progress, and 100% GET verification
- 13 themes, 13 accents, dynamic UI fonts, 16 languages (with RTL), interactive guide (F1), DPAPI encryption, and zero external requests
- Android mobile edition (APK, arm64-v8a & armeabi-v7a): floating bottom dock, swipe page turns, tap zones, edge brightness drag, volume-key paging, and root folder `/storage/emulated/0/STORM READER`

Run the Setup executable for standard Windows installation into `C:\Program Files\STORM READER` or extract the Portable archive (`.portable` and `data/`). File associations are available in Settings -> System.

</div>

</details>

<details>
<summary>Español</summary>

<div>

**Biblioteca moderna y lector multiformato en Rust**

- Compatible con EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD y HTML
- Lector amplio de 3 pestañas, 15 fondos de lectura (incl. Periódico, Revista, Pergamino, Antiguo, Salvia, Pizarra), 24+ fuentes/sistema/propias, RSVP, desplazamiento automático, Piper ONNX Neural TTS (emociones, acentos, EQ) y modo Zen
- Tarjeta interactiva de SelfPub: géneros buscables (máx. 3), etiquetas (máx. 5), edad, avisos, portada y verificación GET al 100%
- 13 temas, 13 acentos, fuentes dinámicas, 16 idiomas (con RTL), guía interactiva (F1) y cifrado DPAPI
- Edición móvil Android (APK, arm64-v8a & armeabi-v7a): barra inferior flotante, gestos de deslizamiento, zonas táctiles, brillo lateral, teclas de volumen y carpeta `/storage/emulated/0/STORM READER`

Ejecute el instalador (`Setup.exe`) o descomprima el archivo portátil (`Portable.zip`). Las asociaciones de archivos se activan en Configuración -> Sistema.

</div>

</details>

<details>
<summary>Français</summary>

<div>

**Bibliothèque moderne et liseuse multiformat écrite en Rust**

- Prend en charge EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD et HTML
- Lecteur large à 3 onglets, 15 fonds de lecture (dont Journal, Magazine, Parchemin, Ancien, Sauge, Ardoise), 24+ polices/système/personnalisées, RSVP, défilement auto, Piper ONNX Neural TTS (émotions, EQ) et mode Zen
- Fiche SelfPub interactive : genres (max 3) et tags (max 5) avec recherche, âge, mentions, couverture et contrôle GET à 100 %
- 13 thèmes, 13 accents, polices dynamiques, 16 langues (dont RTL), guide interactif (F1) et sécurité DPAPI
- Édition mobile Android (APK, arm64-v8a & armeabi-v7a) : dock inférieur flottant, balayage des pages, zones tactiles, luminosité latérale, touches volume et dossier `/storage/emulated/0/STORM READER`

Lancez l'installateur (`Setup.exe`) ou extrayez l'archive portable (`Portable.zip`). Les associations de formats sont disponibles dans Paramètres -> Système.

</div>

</details>

<details>
<summary>Italiano</summary>

<div>

**Libreria moderna e lettore multiformato sviluppato in Rust**

- Supporta EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD e HTML
- Lettore ampio a 3 schede, 15 sfondi lettura (incl. Giornale, Rivista, Pergamena, Vintage, Salvia, Ardesia), 24+ font/sistema/personalizzati, RSVP, scorrimento automatico, Piper ONNX Neural TTS (emozioni, EQ) e modalità Zen
- Scheda SelfPub interattiva: generi (max 3) e tag (max 5) ricercabili, età, avvisi, copertina e verifica GET al 100%
- 13 temi, 13 accenti, font dinamici, 16 lingue (con RTL), guida interattiva (F1) e crittografia DPAPI
- Edizione mobile Android (APK, arm64-v8a & armeabi-v7a): dock inferiore flottante, gesture swipe, zone tocco, luminosità sul bordo, tasti volume e cartella `/storage/emulated/0/STORM READER`

Avvia il programma di installazione (`Setup.exe`) oppure estrai l'archivio portatile (`Portable.zip`). Le associazioni dei file sono in Impostazioni -> Sistema.

</div>

</details>

<details>
<summary>Português (Brasil)</summary>

<div>

**Biblioteca moderna e leitor multiformato em Rust**

- Suporte a EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD e HTML
- Leitor amplo com 3 abas, 15 fundos de leitura (incl. Jornal, Revista, Pergaminho, Clássico, Sálvia, Ardósia), 24+ fontes/sistema/próprias, RSVP, rolagem automática, Piper ONNX Neural TTS (emoções, EQ) e modo Zen
- Cartão interativo SelfPub: gêneros (máx. 3) e tags (máx. 5) com busca, idade, avisos, capa e verificação GET 100%
- 13 temas, 13 cores de destaque, fontes dinâmicas, 16 idiomas (com RTL), guia interativo (F1) e proteção DPAPI
- Edição móvel Android (APK, arm64-v8a & armeabi-v7a): dock inferior flutuante, gestos de deslizar, zonas de toque, brilho lateral, botões de volume e pasta `/storage/emulated/0/STORM READER`

Execute o instalador (`Setup.exe`) ou extraia o pacote portátil (`Portable.zip`). A associação de formatos fica em Configurações -> Sistema.

</div>

</details>

<details>
<summary>Tiếng Việt</summary>

<div>

**Thư viện sách điện tử hiện đại và trình đọc đa định dạng viết bằng Rust**

- Hỗ trợ EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD và HTML
- Trình đọc rộng 3 tab, 15 nền đọc sách (gồm Báo cũ, Tạp chí, Giấy da, Cổ điển, Xô thơm, Đá đen), 24+ phông chữ/hệ thống/tùy chỉnh, RSVP, cuộn tự động, Piper ONNX Neural TTS (cảm xúc, EQ) và chế độ Zen
- Thẻ SelfPub tương tác: tìm kiếm thể loại (tối đa 3), thẻ (tối đa 5), độ tuổi, cảnh báo, bìa và xác minh GET 100%
- 13 giao diện, 13 màu nhấn, phông chữ động, 16 ngôn ngữ (hỗ trợ RTL), hướng dẫn tương tác (F1) và mã hóa DPAPI
- Phiên bản di động Android (APK, arm64-v8a & armeabi-v7a): thanh dock nổi, vuốt lật trang, vùng chạm, chỉnh sáng cạnh, phím âm lượng và thư mục `/storage/emulated/0/STORM READER`

Chạy trình cài đặt (`Setup.exe`) hoặc giải nén bản di động (`Portable.zip`). Liên kết định dạng sách nằm trong Cài đặt -> Hệ thống.

</div>

</details>

<details>
<summary>Беларуская</summary>

<div>

**Сучасная бібліятэка і шматфарматная чыталка на Rust**

- Падтрымка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD і HTML
- Шырокая чыталка (3 укладкі), 15 фонаў чытання (укл. Газета, Часопіс, Пергамент, Вінтаж, Шалфей, Сланец), 24+ шрыфты/сістэмныя/свае, RSVP, аўтапракрутка, Piper ONNX Neural TTS (эмоцыі, націскі, EQ) і дзэн-рэжым
- Інтэрактыўная картка SelfPub: пошук жанраў (макс. 3) і тэгаў (макс. 5), рэйтынг, сцягі, вокладка і 100% GET-праверка
- 13 тэм, 13 акцэнтаў, дынамічныя шрыфты, 16 моў (з RTL), інтэрактыўная інструкцыя (F1) і абарона DPAPI
- Мабільная версія Android (APK, arm64-v8a і armeabi-v7a): плаваючы ніжні док, свайпы, зоны націску, яркасць па краі, кнопкі гучнасці і папка `/storage/emulated/0/STORM READER`

Запусціце ўсталёўшчык (`Setup.exe`) або распакуйце партатыўны архіў (`Portable.zip`). Асацыяцыя фарматаў даступная ў Наладах -> Сістэма.

</div>

</details>

<details>
<summary>Русский</summary>

<div>

**Современная библиотека и мультиформатная читалка на Rust**

- Поддержка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD и HTML
- Широкий ридер (3 вкладки), 15 фонов чтения (включая Газету, Журнал, Пергамент, Винтаж, Шалфей, Сланец), 24+ встроенных/системных/своих шрифтов, исправленные RSVP и автопрокрутка, локализованный таймер, студия Piper ONNX Neural TTS (эмоции, ударения, буква ё, EQ) и дзэн-режим
- Интерактивная карточка SelfPub (ЛитРес Авторы): редактируемая аннотация, поиск жанров (до 3) и тегов (до 5), возрастной рейтинг, флаги контента, обложка и 100% GET-проверка
- Единый дизайн STORM PRISM (13 тем, STORM MIDNIGHT по умолчанию, 13 акцентов, 8 объемных наборов иконок, 11 шрифтов, синхронизация профиля STORM), 3D-режим «Живой кабинет» (3D-шкаф, 3D-книга и 36 пород питомцев), 16 языков (включая RTL), интерактивная инструкция (F1) и шифрование DPAPI
- Мобильная версия Android (APK, arm64-v8a и armeabi-v7a): плавающий нижний док, свайпы, зоны нажатия, регулировка яркости свайпом по краю, листание кнопками громкости и папка `/storage/emulated/0/STORM READER`

Запустите установщик (`Setup.exe`) для стандартной установки в `C:\Program Files\STORM READER` или распакуйте портативный архив (`Portable.zip`). Ассоциация форматов включается в Настройках -> Система.

</div>

</details>

<details>
<summary>Українська</summary>

<div>

**Сучасна бібліотека і мультиформатна читалка на Rust**

- Підтримка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD та HTML
- Широкий рідер (3 вкладки), 15 фонів читання (вкл. Газета, Журнал, Пергамент, Вінтаж, Шавлія, Сланець), 24+ шрифти/системні/власні, RSVP, автопрокрутка, Piper ONNX Neural TTS (емоції, наголоси, EQ) і дзен-режим
- Інтерактивна картка SelfPub: пошук жанрів (макс. 3) і тегів (макс. 5), рейтинг, прапорці, обкладинка та 100% GET-перевірка
- 13 тем, 13 акцентів, динамічні шрифти, 16 мов (з RTL), інтерактивна інструкція (F1) та шифрування DPAPI
- Мобільна версія Android (APK, arm64-v8a і armeabi-v7a): плаваючий нижній док, свайпи, зони дотику, яскравість по краю, кнопки гучності та папка `/storage/emulated/0/STORM READER`

Запустіть інсталятор (`Setup.exe`) або розпакуйте портативний архів (`Portable.zip`). Асоціація форматів доступна в Налаштуваннях -> Система.

</div>

</details>

<details>
<summary>اردو</summary>

<div dir="rtl">

**Rust پر مبنی جدید ای بک لائبریری اور ملٹی فارمیٹ ریڈر**

- EPUB، FB2، FB2.ZIP، PDF، DJVU، MOBI، AZW3، DOCX، ODT، RTF، CBZ، TXT، MD اور HTML کی مکمل معاونت
- وسیع 3-ٹیب ریڈر، 15 کاغذی پس منظر (اخبار، رسالہ، چرم، قدیم، سبز، سلیٹ سمیت)، 24+ فونٹس/سسٹم/کسٹم فونٹس، RSVP، آٹو اسکرول، Piper ONNX Neural TTS (جذبات، EQ) اور زین موڈ
- انٹرایکٹو SelfPub کارڈ: تلاش کے قابل اصناف (زیادہ سے زیادہ 3)، ٹیگز (زیادہ سے زیادہ 5)، عمر کی درجہ بندی، انتباہات اور 100% GET تصدیق
- 13 تھیمز، 13 ایکسینٹ رنگ، متحرک فونٹس، 16 زبانیں (RTL سمیت)، انٹرایکٹو گائیڈ (F1) اور DPAPI تحفظ
- Android موبائل ورژن (APK، arm64-v8a اور armeabi-v7a): فلوٹنگ باٹم ڈاک، سوائپ، ٹیپ زونز، سائیڈ برائٹنیس، والیوم کی پیجنگ اور `/storage/emulated/0/STORM READER` فولڈر

معیاری تنصیب کے لیے `Setup.exe` چلائیں یا `Portable.zip` نکالیں۔ فائل ایسوسی ایشن سیٹنگز -> سسٹم میں دستیاب ہے۔

</div>

</details>

<details>
<summary>العربية</summary>

<div dir="rtl">

**مكتبة كتب إلكترونية حديثة وقارئ متعدد الصيغ بلغة Rust**

- يدعم EPUB وFB2 وFB2.ZIP وPDF وDJVU وMOBI وAZW3 وDOCX وODT وRTF وCBZ وTXT وMD وHTML
- قارئ واسع بـ 3 تبويبات، 15 خلفية قراءة (تشمل الجريدة، المجلة، الرق، العتيق، المريمية، الأردواز)، أكثر من 24 خطاً وخطوط النظام/المخصصة، RSVP، التمرير التلقائي، Piper ONNX Neural TTS (عواطف وموازن صوت) ووضع التركيز
- بطاقة SelfPub تفاعلية: تصنيفات (بحد أقصى 3) ووسوم (بحد أقصى 5) قابلة للبحث، تقييم عمري، تنبيهات، غلاف وتحقق GET بنسبة 100%
- 13 سمات، 13 لون تمييز، خطوط ديناميكية، 16 لغة (مع دعم RTL)، دليل تفاعلي (F1)، وتشفير DPAPI
- إصدار Android المحمول (APK، arm64-v8a و armeabi-v7a): شريط سفلي عائم، إيماءات السحب، مناطق اللمس، سطوع الحافة، تقليب الصفحات بأزرار الصوت ومجلد `/storage/emulated/0/STORM READER`

شغّل المثبت (`Setup.exe`) للتثبيت في `C:\Program Files\STORM READER` أو استخرج الأرشيف المحمول (`Portable.zip`). يمكن ربط صيغ الكتب من الإعدادات -> النظام.

</div>

</details>

<details>
<summary>हिन्दी</summary>

<div>

**Rust में निर्मित आधुनिक ई-बुक लाइब्रेरी और मल्टी-फ़ॉर्मेट रीडर**

- EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD और HTML का समर्थन
- विस्तृत 3-टैब रीडर, 15 पठन पृष्ठभूमि (अख़बार, पत्रिका, चर्मपत्र, विंटेज, सेज, स्लेट सहित), 24+ फ़ॉन्ट/सिस्टम/कस्टम फ़ॉन्ट, RSVP, ऑटो-स्क्रॉल, Piper ONNX Neural TTS (भाव, EQ) और ज़ेन मोड
- इंटरैक्टिव SelfPub कार्ड: खोजने योग्य शैलियाँ (अधिकतम 3), टैग (अधिकतम 5), आयु रेटिंग, फ़्लैग, कवर और 100% GET सत्यापन
- 13 थीम, 13 एक्सेंट रंग, डायनामिक फ़ॉन्ट, 16 भाषाएँ (RTL सहित), इंटरैक्टिव गाइड (F1) और DPAPI सुरक्षा
- Android मोबाइल संस्करण (APK, arm64-v8a और armeabi-v7a): फ़्लोटिंग बॉटम डॉक, स्वाइप, टैप ज़ोन, किनारे से ब्राइटनेस, वॉल्यूम बटन पेजिंग और `/storage/emulated/0/STORM READER` फ़ोल्डर

मानक इंस्टॉलेशन के लिए `Setup.exe` चलाएँ या `Portable.zip` निकालें। फ़ाइल एसोसिएशन सेटिंग्स -> सिस्टम में उपलब्ध है।

</div>

</details>

<details>
<summary>বাংলা</summary>

<div>

**Rust-এ তৈরি আধুনিক ই-বুক লাইব্রেরি এবং মাল্টি-ফরম্যাট রিডার**

- EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD ও HTML সমর্থন করে
- প্রশস্ত ৩-ট্যাব রিডার, ১৫টি পড়ার পটভূমি (পত্রিকা, ম্যাগাজিন, পার্চমেন্ট, ভিনটেজ, সেজ, স্লেট সহ), ২৪+ ফন্ট/সিস্টেম/কাস্টম ফন্ট, RSVP, অটো-স্ক্রল, Piper ONNX Neural TTS (আবেগ, EQ) ও জেন মোড
- ইন্টারঅ্যাক্টিভ SelfPub কার্ড: অনুসন্ধানযোগ্য ধরন (সর্বোচ্চ ৩টি), ট্যাগ (সর্বোচ্চ ৫টি), বয়স রেটিং, সতর্কতা, কভার ও ১০০% GET যাচাইকরণ
- ১৩টি থিম, ১৩টি অ্যাকসেন্ট, ডাইনামিক ফন্ট, ১৬টি ভাষা (RTL সহ), ইন্টারঅ্যাক্টিভ গাইড (F1) ও DPAPI সুরক্ষা
- Android মোবাইল সংস্করণ (APK, arm64-v8a ও armeabi-v7a): ফ্লোটিং বটম ডক, সোয়াইপ, ট্যাপ জোন, পাশ থেকে ব্রাইটনেস, ভলিউম বাটনে পৃষ্ঠা উল্টানো এবং `/storage/emulated/0/STORM READER` ফোল্ডার

স্ট্যান্ডার্ড ইনস্টলের জন্য `Setup.exe` চালান অথবা `Portable.zip` আনপ্যাক করুন। ফাইল অ্যাসোসিয়েশন সেটিংস -> সিস্টেমে রয়েছে।

</div>

</details>

<details>
<summary>日本語</summary>

<div>

**Rust製の高速でモダンな電子書籍ライブラリ＆マルチフォーマットリーダー**

- EPUB、FB2、FB2.ZIP、PDF、DJVU、MOBI、AZW3、DOCX、ODT、RTF、CBZ、TXT、MD、HTML に対応
- ワイド3タブ設定リーダー、15種の背景（古新聞・古雑誌・羊皮紙・古書・セージ・スレート含む）、24+内蔵/システム/カスタムフォント、RSVP・自動スクロール修正、Piper ONNX Neural TTS（感情・EQ）、集中モード
- 対話型 SelfPub カード：検索可能なジャンル（最大3）・タグ（最大5）、年齢制限、コンテンツフラグ、表紙更新、100% GET検証
- 13テーマ、13アクセント、動的フォント切替、16言語（RTL対応）、対話型ガイド（F1）、DPAPI 暗号化
- Android モバイル版 (APK, arm64-v8a & armeabi-v7a)：フローティングドック、スワイプ操作、タップゾーン、端ドラッグ調光、音量キーページ送り、`/storage/emulated/0/STORM READER` 対応

通常インストールは `Setup.exe` を実行し、ポータブル版は `Portable.zip` を展開してください。関連付けは設定 -> システムから有効化できます。

</div>

</details>

<details>
<summary>简体中文</summary>

<div>

**基于 Rust 构建的现代化电子书库与多格式阅读器**

- 支持 EPUB、FB2、FB2.ZIP、PDF、DJVU、MOBI、AZW3、DOCX、ODT、RTF、CBZ、TXT、MD 与 HTML
- 宽幅三标签阅读设置、15 种阅读背景（含旧报纸、旧杂志、羊皮纸、典藏页、鼠尾草、板岩）、24+ 内置/系统/自定义字体、修复 RSVP 与自动滚动、内置 Piper ONNX Neural TTS（情感与均衡器）及沉浸模式
- 交互式 SelfPub 卡片：可编辑简介、可搜索分类（最多 3 个）与标签（最多 5 个）、分级与标记、封面替换与 100% GET 校验
- 13 套主题、13 种强调色、动态字体、16 种语言（含 RTL）、交互式指南（F1）、DPAPI 加密与零外部追踪请求
- Android 移动版 (APK, arm64-v8a & armeabi-v7a)：悬浮底部导航栏、滑动翻页、点击区域、边缘滑动调光、音量键翻页及 `/storage/emulated/0/STORM READER` 根目录

运行安装程序 (`Setup.exe`) 即可安装到 `C:\Program Files\STORM READER`，或解压便携版 (`Portable.zip`) 直接使用。文件格式关联位于 设置 -> 系统。

</div>

</details>
