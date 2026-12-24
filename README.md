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
  <img src="https://img.shields.io/badge/Windows-Desktop-6366f1?style=for-the-badge" alt="Windows"/>
  <img src="https://img.shields.io/badge/Languages-16-ec4899?style=for-the-badge" alt="16 Languages"/>
</p>

## Описание

**STORM READER** - современная, компактная и высокопроизводительная кроссплатформенная библиотека и мультиформатная читалка на Rust (Windows + Android) в единой дизайн-системе **STORM AURORA FLUID**. Приложение объединяет удобство каталогизации коллекций и серий, плавный многовкладочный ридер с офлайн-рендерингом PDF/DjVu/комиксов, мобильное управление жестами, статистику чтения, шифрование учетных данных (Windows DPAPI / Android SHA-256-CTR + HMAC), встроенную интерактивную инструкцию на 16 языках и модуль автоматизированной публикации в **SelfPub (ЛитРес Авторы)** с 100% проверкой сохраненной карточки.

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

</details>

## Происхождение и форки

STORM READER является полностью оригинальной разработкой **STORM TEAM**, созданной с нуля на Rust с единым кроссплатформенным ядром (`storm_reader_core`) для Windows WebView2 и Android WebView (JNI). Архитектура интерфейса, темы, акценты, системный трей и единый установщик следуют общим стандартам экосистемы **STORM** (наряду с **STORM LIMITS** и **STORM TORRENT**).

## Описание технологического стека

- **Единое ядро Rust (`storm_reader_core`)**: многопоточный асинхронный рантайм Tokio, локальный HTTP-сервер Axum на случайном loopback-порте с сессионным токеном, SSE-поток событий (`/api/events`) для мобильного клиента и общий контроллер IPC (`HostBridge`).
- **Windows-оболочка**: `tao` и `wry` (WebView2), кастомная безрамочная панель заголовка, системный трей с тематической отрисовкой, безопасный Drag-and-Drop и Windows DPAPI.
- **Android-оболочка**: нативная обертка Kotlin + JNI (`libstorm_reader_core.so` для `arm64-v8a` и `armeabi-v7a` с выравниванием страниц `16 KB`), безопасный `FileProvider`, аппаратно-ускоренный WebView, поддержка высокой герцовки экрана и Game Mode API, хранение данных в `/storage/emulated/0/STORM READER` с изоляцией зашифрованной сессии в приватном `filesDir`.
- **Рендеринг и форматы**: встроенные офлайн-движки Mozilla PDF.js и DjVu.js (без внешних CDN-запросов), парсеры EPUB, FB2, MOBI/AZW3, DOCX, ODT, RTF, CBZ, TXT, Markdown и HTML с санитизацией HTML/SVG и защитой от zip-бомб.
- **Интерфейс**: адаптивный HTML/CSS/JS с 9 темами оформления, 13 акцентами, динамическим переключением шрифтов, полной поддержкой RTL (`ar`/`ur`), мобильным плавающим доком и 100% локализацией на 16 языков.
- **Установщик**: единый однофайловый установщик на .NET Windows Forms со сжатием, чистыми путями установки, 5 каноническими параметрами, поддержкой тихой установки (`/S`) и безопасного удаления (`Uninstall.exe --uninstall`).

## Ключевые возможности

- **Умная библиотека и массовые операции**: сетка обложек, таблица с разделителями столбцов и общим флажком выбора, компактный список, книжная полка, фильтрация по форматам и умным токенам (`author:`, `tag:`, `series:`, `fmt:`, `fav`), переключение направления сортировки, **Выбрать все** (`Ctrl+A`), **Инвертировать**, диапазон `Shift+Click`, массовый статус, избранное, теги, коллекции, очистка корзины, поиск дубликатов и пропавших файлов.
- **Гибкое сканирование папок**: выбор режима обхода (**с подпапками (рекурсивно)** или **только верхняя папка без подпапок**), запоминание режима по умолчанию, индивидуальная настройка отслеживаемых папок, быстрое сканирование книг на Android (`Books`, `Download`, `Documents`, `STORM READER/books`) и многопоточный импорт с живым индикатором прогресса.
- **Мультиформатный ридер и технологии чтения**: многовкладочное чтение, 5 режимов бумаги (`Как тема`, `День`, `Сепия`, `Сумерки`, `OLED`), разворот и лента, комиксы/манга (LTR, RTL, Webtoon), автообрезка PDF/DjVu, **скорочтение RSVP** с выделением точки фиксации (ORP), **бионическое чтение**, **линейка чтения**, **таймер фокуса Pomodoro**, **оценка оставшегося времени**, отступ абзацев и межбуквенный интервал, сноски, цитаты, **генерация PNG-карточек цитат**, TTS и дзен-режим (`F11`).
- **Мобильный режим Android**: плавающий стеклянный нижний док (5 вкладок), выдвижное боковое меню, полноэкранная читалка без лишних рамок, свайпы для перелистывания страниц (с учетом RTL), нажатие в центр для скрытия/показа панелей, свайп по левому краю для яркости, щипок двумя пальцами для размера шрифта, листание кнопками громкости, удержание экрана включенным и тактильный отклик.
- **Палитра команд (`Ctrl+K`) и оптимизация**: мгновенный переход к действиям, книгам, коллекциям и цитатам; debounce поиска `120` мс, предвычисленный поисковый индекс, бесконечная подгрузка через `IntersectionObserver`, параллельное хэширование SHA-256 и парсинг метаданных, True-LRU кэш книг с предсериализованным JSON `Bytes`, LRU-кэш обложек с `ETag` (`304 Not Modified`) и JPEG-миниатюрами, асинхронные операции записи.
- **Статистика, экспорт и бэкапы**: дневная цель, серии дней, график за 14 дней, распределение форматов, экспорт цитат в Markdown, экспорт каталога в `CSV` и `JSON` и резервные копии в ZIP.
- **Публикация в SelfPub (ЛитРес Авторы)**: прямой перенос глав и иллюстраций (с пропуском обложки и аннотации), замена обложки с фиксированным источником `Нарисовал сам или фото из личного архива`, замена аннотации (70-1000 знаков), автоматический подбор 3 жанров из каталога 911 рубрик и 5 серверных тегов, автоопределение возрастного рейтинга, нецензурной лексики и ЛГБТ-маркировки, фиксированный выбор `Без аудиоверсии` и 100% GET-проверка каждого сохраненного поля.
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
- **Технологии и библиотеки**: Rust, `tao`, `wry`, `axum`, `tokio`, `reqwest`, `jni`, `zip`, `quick-xml`, `encoding_rs`, `chardetng`, `image`, `regex`, `serde`, Kotlin, Android WebView, .NET Windows Forms и WebView2.
- **Интеграции и сервисы**: SelfPub (ЛитРес Авторы) - API редактора книг и карточки издания.
- **Дизайн-система и стандарты**: STORM LIMITS, STORM TORRENT и единая система оформления STORM AURORA FLUID от STORM TEAM.

## Локализация и описание на 16 языках

<details>
<summary>Deutsch</summary>

<div>

**Moderne Bibliothek und E-Book-Reader auf Rust**

- Unterstützung für EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD und HTML
- Multi-Tab-Reader mit 5 Papiermodi, Doppelseiten, Webtoon-Ansicht, TTS und Vollbildmodus
- Direkte SelfPub-Veröffentlichung mit automatischer Metadaten-Analyse, Cover-Upload und 100-%-GET-Prüfung
- 9 Themen, 13 Akzente, dynamische Schriftarten, 16 Sprachen (inkl. RTL), interaktive Anleitung (F1) und DPAPI-Sicherheit
- Android-Mobilversion (APK, arm64-v8a & armeabi-v7a): Floating-Bottom-Dock, Wischgesten, Tippzonen, Helligkeitsregelung, Lautstärketasten und Stammordner `/storage/emulated/0/STORM READER`

Installationsprogramm (`Setup.exe`) ausführen oder portables Archiv (`Portable.zip`) mit `.portable` entpacken. Dateizuordnungen befinden sich in den Einstellungen unter System.

</div>

</details>

<details>
<summary>English</summary>

<div>

**Modern Rust e-book library and multi-format reader**

- Supports EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD, and HTML
- Multi-tab reader with 5 paper modes, two-page spread, comic/manga RTL & webtoon, TTS, and Zen mode
- SelfPub integration with chapter transfer, cover upload, auto-annotation, 3 genres, 5 tags, ratings, and 100% GET verification
- 9 themes, 13 accents, dynamic UI fonts, 16 languages (with RTL), interactive guide (F1), DPAPI encryption, and zero external requests
- Android mobile edition (APK, arm64-v8a & armeabi-v7a): floating bottom dock, swipe page turns, tap zones, edge brightness drag, volume-key paging, and root folder `/storage/emulated/0/STORM READER`

Run the Setup executable for standard Windows installation into `C:\Program Files\STORM READER` or extract the Portable archive (`.portable` and `data/`). File associations are available in Settings -> System.

</div>

</details>

<details>
<summary>Español</summary>

<div>

**Biblioteca moderna y lector multiformato en Rust**

- Compatible con EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD y HTML
- Lector con pestañas, 5 modos de papel, doble página, cómics/manga RTL y webtoon, TTS y modo Zen
- Integración con SelfPub: capítulos, portada, sinopsis, 3 géneros, 5 etiquetas, clasificación y verificación GET al 100%
- 9 temas, 13 acentos, fuentes dinámicas, 16 idiomas (con RTL), guía interactiva (F1) y cifrado DPAPI
- Edición móvil Android (APK, arm64-v8a & armeabi-v7a): barra inferior flotante, gestos de deslizamiento, zonas táctiles, brillo lateral, teclas de volumen y carpeta `/storage/emulated/0/STORM READER`

Ejecute el instalador (`Setup.exe`) o descomprima el archivo portátil (`Portable.zip`). Las asociaciones de archivos se activan en Configuración -> Sistema.

</div>

</details>

<details>
<summary>Français</summary>

<div>

**Bibliothèque moderne et liseuse multiformat écrite en Rust**

- Prend en charge EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD et HTML
- Lecteur multi-onglets avec 5 modes papier, double page, BD/manga RTL et webtoon, TTS et mode Zen
- Publication SelfPub avec transfert complet, couverture, résumé, 3 genres, 5 tags, classification et contrôle GET à 100 %
- 9 thèmes, 13 accents, polices dynamiques, 16 langues (dont RTL), guide interactif (F1) et sécurité DPAPI
- Édition mobile Android (APK, arm64-v8a & armeabi-v7a) : dock inférieur flottant, balayage des pages, zones tactiles, luminosité latérale, touches volume et dossier `/storage/emulated/0/STORM READER`

Lancez l'installateur (`Setup.exe`) ou extrayez l'archive portable (`Portable.zip`). Les associations de formats sont disponibles dans Paramètres -> Système.

</div>

</details>

<details>
<summary>Italiano</summary>

<div>

**Libreria moderna e lettore multiformato sviluppato in Rust**

- Supporta EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD e HTML
- Lettore multi-scheda con 5 temi carta, doppia pagina, fumetti/manga RTL e webtoon, TTS e modalità Zen
- Integrazione SelfPub con invio capitoli, copertina, sinossi, 3 generi, 5 tag, fascia d'età e verifica GET al 100%
- 9 temi, 13 accenti, font dinamici, 16 lingue (con RTL), guida interattiva (F1) e crittografia DPAPI
- Edizione mobile Android (APK, arm64-v8a & armeabi-v7a): dock inferiore flottante, gesture swipe, zone tocco, luminosità sul bordo, tasti volume e cartella `/storage/emulated/0/STORM READER`

Avvia il programma di installazione (`Setup.exe`) oppure estrai l'archivio portatile (`Portable.zip`). Le associazioni dei file sono in Impostazioni -> Sistema.

</div>

</details>

<details>
<summary>Português (Brasil)</summary>

<div>

**Biblioteca moderna e leitor multiformato em Rust**

- Suporte a EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD e HTML
- Leitor com abas, 5 modos de papel, página dupla, quadrinhos/mangá RTL e webtoon, TTS e modo Zen
- Publicação no SelfPub com capa, sinopse, 3 gêneros, 5 tags, classificação indicativa e verificação GET 100%
- 9 temas, 13 cores de destaque, fontes dinâmicas, 16 idiomas (com RTL), guia interativo (F1) e proteção DPAPI
- Edição móvel Android (APK, arm64-v8a & armeabi-v7a): dock inferior flutuante, gestos de deslizar, zonas de toque, brilho lateral, botões de volume e pasta `/storage/emulated/0/STORM READER`

Execute o instalador (`Setup.exe`) ou extraia o pacote portátil (`Portable.zip`). A associação de formatos fica em Configurações -> Sistema.

</div>

</details>

<details>
<summary>Tiếng Việt</summary>

<div>

**Thư viện sách điện tử hiện đại và trình đọc đa định dạng viết bằng Rust**

- Hỗ trợ EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD và HTML
- Trình đọc nhiều tab với 5 chế độ giấy, trang đôi, truyện tranh/manga RTL & webtoon, TTS và chế độ tập trung
- Xuất bản SelfPub: đồng bộ chương, bìa, giới thiệu, 3 thể loại, 5 thẻ, độ tuổi và xác minh GET 100%
- 9 giao diện, 13 màu nhấn, phông chữ động, 16 ngôn ngữ (hỗ trợ RTL), hướng dẫn tương tác (F1) và mã hóa DPAPI
- Phiên bản di động Android (APK, arm64-v8a & armeabi-v7a): thanh dock nổi, vuốt lật trang, vùng chạm, chỉnh sáng cạnh, phím âm lượng và thư mục `/storage/emulated/0/STORM READER`

Chạy trình cài đặt (`Setup.exe`) hoặc giải nén bản di động (`Portable.zip`). Liên kết định dạng sách nằm trong Cài đặt -> Hệ thống.

</div>

</details>

<details>
<summary>Беларуская</summary>

<div>

**Сучасная бібліятэка і шматфарматная чыталка на Rust**

- Падтрымка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD і HTML
- Шматукладкавая чыталка з 5 рэжымамі паперы, разваротам, коміксамі/мангай RTL і webtoon, TTS і дзэн-рэжымам
- Публікацыя ў SelfPub: главы, вокладка, анатацыя, 3 жанры, 5 тэгаў, узроставы рэйтынг і 100% GET-праверка
- 9 тэм, 13 акцэнтаў, дынамічныя шрыфты, 16 моў (з RTL), інтэрактыўная інструкцыя (F1) і абарона DPAPI
- Мабільная версія Android (APK, arm64-v8a і armeabi-v7a): плаваючы ніжні док, свайпы, зоны націску, яркасць па краі, кнопкі гучнасці і папка `/storage/emulated/0/STORM READER`

Запусціце ўсталёўшчык (`Setup.exe`) або распакуйце партатыўны архіў (`Portable.zip`). Асацыяцыя фарматаў даступная ў Наладах -> Сістэма.

</div>

</details>

<details>
<summary>Русский</summary>

<div>

**Современная библиотека и мультиформатная читалка на Rust**

- Поддержка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD и HTML
- Многовкладочный ридер: 5 режимов бумаги, разворот на 2 страницы, комиксы/манга RTL и webtoon, TTS и дзэн-режим
- Интеграция с SelfPub (ЛитРес Авторы): перенос глав и иллюстраций, замена обложки, аннотации, 3 жанра, 5 тегов, рейтинг, флаги и 100% GET-проверка
- 9 тем, 13 акцентов, динамический выбор шрифтов, 16 языков (включая RTL), интерактивная инструкция (F1), шифрование DPAPI и нулевые внешние запросы
- Мобильная версия Android (APK, arm64-v8a и armeabi-v7a): плавающий нижний док, свайпы, зоны нажатия, регулировка яркости свайпом по краю, листание кнопками громкости и папка `/storage/emulated/0/STORM READER`

Запустите установщик (`Setup.exe`) для стандартной установки в `C:\Program Files\STORM READER` или распакуйте портативный архив (`Portable.zip`). Ассоциация форматов включается в Настройках -> Система.

</div>

</details>

<details>
<summary>Українська</summary>

<div>

**Сучасна бібліотека і мультиформатна читалка на Rust**

- Підтримка EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD та HTML
- Багатовкладковий рідер із 5 режимами паперу, розворотом, коміксами/мангою RTL і webtoon, TTS та дзен-режимом
- Публікація у SelfPub: розділи, обкладинка, анотація, 3 жанри, 5 тегів, віковий рейтинг і 100% GET-перевірка
- 9 тем, 13 акцентів, динамічні шрифти, 16 мов (з RTL), інтерактивна інструкція (F1) та шифрування DPAPI
- Мобільна версія Android (APK, arm64-v8a і armeabi-v7a): плаваючий нижній док, свайпи, зони дотику, яскравість по краю, кнопки гучності та папка `/storage/emulated/0/STORM READER`

Запустіть інсталятор (`Setup.exe`) або розпакуйте портативний архів (`Portable.zip`). Асоціація форматів доступна в Налаштуваннях -> Система.

</div>

</details>

<details>
<summary>اردو</summary>

<div dir="rtl">

**Rust پر مبنی جدید ای بک لائبریری اور ملٹی فارمیٹ ریڈر**

- EPUB، FB2، FB2.ZIP، PDF، DJVU، MOBI، AZW3، DOCX، ODT، RTF، CBZ، TXT، MD اور HTML کی مکمل معاونت
- ملٹی ٹیب ریڈر، 5 پیپر موڈز، دو صفحاتی منظر، کامکس/مانگا RTL اور webtoon، TTS اور زین موڈ
- SelfPub اشاعت: ابواب، سرورق، تعارف، 3 اصناف، 5 ٹیگز، عمر کی درجہ بندی اور 100% GET تصدیق
- 9 تھیمز، 13 ایکسینٹ رنگ، متحرک فونٹس، 16 زبانیں (RTL سمیت)، انٹرایکٹو گائیڈ (F1) اور DPAPI تحفظ
- Android موبائل ورژن (APK، arm64-v8a اور armeabi-v7a): فلوٹنگ باٹم ڈاک، سوائپ، ٹیپ زونز، سائیڈ برائٹنیس، والیوم کی پیجنگ اور `/storage/emulated/0/STORM READER` فولڈر

معیاری تنصیب کے لیے `Setup.exe` چلائیں یا `Portable.zip` نکالیں۔ فائل ایسوسی ایشن سیٹنگز -> سسٹم میں دستیاب ہے۔

</div>

</details>

<details>
<summary>العربية</summary>

<div dir="rtl">

**مكتبة كتب إلكترونية حديثة وقارئ متعدد الصيغ بلغة Rust**

- يدعم EPUB وFB2 وFB2.ZIP وPDF وDJVU وMOBI وAZW3 وDOCX وODT وRTF وCBZ وTXT وMD وHTML
- قارئ متعدد علامات التبويب مع 5 أوضاع للورق، عرض صفحتين، قصص مصورة ومانجا RTL، وTTS ووضع التركيز
- نشر متكامل إلى SelfPub مع الغلاف، الوصف، 3 تصنيفات، 5 وسوم، التقييم العمري، والتحقق GET بنسبة 100%
- 9 سمات، 13 لون تمييز، خطوط ديناميكية، 16 لغة (مع دعم RTL)، دليل تفاعلي (F1)، وتشفير DPAPI
- إصدار Android المحمول (APK، arm64-v8a و armeabi-v7a): شريط سفلي عائم، إيماءات السحب، مناطق اللمس، سطوع الحافة، تقليب الصفحات بأزرار الصوت ومجلد `/storage/emulated/0/STORM READER`

شغّل المثبت (`Setup.exe`) للتثبيت في `C:\Program Files\STORM READER` أو استخرج الأرشيف المحمول (`Portable.zip`). يمكن ربط صيغ الكتب من الإعدادات -> النظام.

</div>

</details>

<details>
<summary>हिन्दी</summary>

<div>

**Rust में निर्मित आधुनिक ई-बुक लाइब्रेरी और मल्टी-फ़ॉर्मेट रीडर**

- EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD और HTML का समर्थन
- मल्टी-टैब रीडर, 5 पेपर मोड, दो-पृष्ठ स्प्रेड, कॉमिक्स/मांगा RTL और वेबटून, TTS और ज़ेन मोड
- SelfPub प्रकाशन: अध्याय, कवर, सारांश, 3 शैलियाँ, 5 टैग, आयु रेटिंग और 100% GET सत्यापन
- 9 थीम, 13 एक्सेंट रंग, डायनामिक फ़ॉन्ट, 16 भाषाएँ (RTL सहित), इंटरैक्टिव गाइड (F1) और DPAPI सुरक्षा
- Android मोबाइल संस्करण (APK, arm64-v8a और armeabi-v7a): फ़्लोटिंग बॉटम डॉक, स्वाइप, टैप ज़ोन, किनारे से ब्राइटनेस, वॉल्यूम बटन पेजिंग और `/storage/emulated/0/STORM READER` फ़ोल्डर

मानक इंस्टॉलेशन के लिए `Setup.exe` चलाएँ या `Portable.zip` निकालें। फ़ाइल एसोसिएशन सेटिंग्स -> सिस्टम में उपलब्ध है।

</div>

</details>

<details>
<summary>বাংলা</summary>

<div>

**Rust-এ তৈরি আধুনিক ই-বুক লাইব্রেরি এবং মাল্টি-ফরম্যাট রিডার**

- EPUB, FB2, FB2.ZIP, PDF, DJVU, MOBI, AZW3, DOCX, ODT, RTF, CBZ, TXT, MD ও HTML সমর্থন করে
- মাল্টি-ট্যাব রিডার, ৫টি পেপার মোড, দুই-পৃষ্ঠার ভিউ, কমিক্স/মাঙ্গা RTL ও ওয়েবটুন, TTS এবং জেন মোড
- SelfPub প্রকাশনা: অধ্যায়, কভার, বিবরণ, ৩টি ধরন, ৫টি ট্যাগ, বয়স রেটিং ও ১০০% GET যাচাইকরণ
- ৯টি থিম, ১৩টি অ্যাকসেন্ট, ডাইনামিক ফন্ট, ১৬টি ভাষা (RTL সহ), ইন্টারঅ্যাক্টিভ গাইড (F1) ও DPAPI সুরক্ষা
- Android মোবাইল সংস্করণ (APK, arm64-v8a ও armeabi-v7a): ফ্লোটিং বটম ডক, সোয়াইপ, ট্যাপ জোন, পাশ থেকে ব্রাইটনেস, ভলিউম বাটনে পৃষ্ঠা উল্টানো এবং `/storage/emulated/0/STORM READER` ফোল্ডার

স্ট্যান্ডার্ড ইনস্টলের জন্য `Setup.exe` চালান অথবা `Portable.zip` আনপ্যাক করুন। ফাইল অ্যাসোসিয়েশন সেটিংস -> সিস্টেমে রয়েছে।

</div>

</details>

<details>
<summary>日本語</summary>

<div>

**Rust製の高速でモダンな電子書籍ライブラリ＆マルチフォーマットリーダー**

- EPUB、FB2、FB2.ZIP、PDF、DJVU、MOBI、AZW3、DOCX、ODT、RTF、CBZ、TXT、MD、HTML に対応
- マルチタブ閲覧、5種類の用紙モード、見開き表示、コミック/マンガ RTL＆縦スクロール、TTS、集中モード
- SelfPub 連携：章・画像転送、表紙とあらすじ更新、ジャンル3件・タグ5件・年齢制限の自動設定と100% GET検証
- 9テーマ、13アクセント、動的フォント切替、16言語（RTL対応）、対話型ガイド（F1）、DPAPI 暗号化
- Android モバイル版 (APK, arm64-v8a & armeabi-v7a)：フローティングドック、スワイプ操作、タップゾーン、端ドラッグ調光、音量キーページ送り、`/storage/emulated/0/STORM READER` 対応

通常インストールは `Setup.exe` を実行し、ポータブル版は `Portable.zip` を展開してください。関連付けは設定 -> システムから有効化できます。

</div>

</details>

<details>
<summary>简体中文</summary>

<div>

**基于 Rust 构建的现代化电子书库与多格式阅读器**

- 支持 EPUB、FB2、FB2.ZIP、PDF、DJVU、MOBI、AZW3、DOCX、ODT、RTF、CBZ、TXT、MD 与 HTML
- 多标签阅读器，提供 5 种纸张模式、双页对开、漫画/日漫 RTL 与条漫模式、语音朗读与沉浸模式
- SelfPub 一键发布：章节与插图同步、封面与简介替换、自动匹配 3 个分类与 5 个标签、分级标识与 100% GET 校验
- 9 套主题、13 种强调色、动态字体、16 种语言（含 RTL）、交互式指南（F1）、DPAPI 加密与零外部追踪请求
- Android 移动版 (APK, arm64-v8a & armeabi-v7a)：悬浮底部导航栏、滑动翻页、点击区域、边缘滑动调光、音量键翻页及 `/storage/emulated/0/STORM READER` 根目录

运行安装程序 (`Setup.exe`) 即可安装到 `C:\Program Files\STORM READER`，或解压便携版 (`Portable.zip`) 直接使用。文件格式关联位于 设置 -> 系统。

</div>

</details>
