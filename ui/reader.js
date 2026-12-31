/* STORM READER - Multi-Engine Reader (Reflowable, Offline PDF.js, Offline DjVu.js, Comic/Manga CBZ) */
(function () {
  "use strict";

  const Reader = {
    tabs: [], // [{ bookId, book, content, chapterIdx, pageIdx, totalChPages, scrollRatio, pdfDoc, djvuDoc, pdfPage, djvuPage, comicPage, history: [] }]
    activeId: null,
    drawerMode: null, // null | 'toc' | 'bookmarks' | 'search' | 'settings' | 'tts'
    settingsSubTab: "appearance", // 'appearance' | 'typography' | 'comfort'
    fontSearch: "",
    ttsLangFilter: "all",
    ttsDictOpen: false,
    systemFonts: [],
    customFonts: [],
    _fontsLoaded: false,
    _customFontStyles: new Set(),
    _patchIpcTimer: 0,
    _recalcTimer: 0,
    _vpResizeObs: null,
    _vpResizeTimer: 0,
    autoScrollActive: false,
    autoScrollPaused: false,
    _autoScrollPrevLayout: null,
    _autoScrollTempScroll: false,
    _autoScrollFrac: 0,
    autoScrollRaf: 0,
    lastFrameTs: 0,
    sessionTimer: 0,
    sessionSecsPending: 0,
    pagesDeltaPending: 0,
    pdfModule: null,
    clockTimer: 0,
    zenMode: false,

    getActive() {
      return this.tabs.find((t) => t.bookId === this.activeId) || null;
    },

    getSettings() {
      return (window.STORM_APP && window.STORM_APP.state && window.STORM_APP.state.settings.reader) || {};
    },

    t(key) {
      const lang = (window.STORM_APP && window.STORM_APP.lang()) || "en";
      return window.t ? window.t(lang, key) : key;
    },

    ipc(cmd, payload) {
      if (window.STORM_APP) window.STORM_APP.ipc(cmd, payload);
    },

    async ensureFontsLoaded() {
      if (this._fontsLoaded) return;
      this._fontsLoaded = true;
      try {
        const res = await fetch("/api/system-fonts");
        if (res.ok) {
          const data = await res.json();
          this.onFontsUpdated(data);
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    onFontsUpdated(data, pickFamily) {
      if (!data) return;
      this.systemFonts = Array.isArray(data.system) ? data.system : [];
      this.customFonts = Array.isArray(data.custom) ? data.custom : [];
      this.customFonts.forEach((cf) => {
        if (!cf.family || !cf.url || this._customFontStyles.has(cf.url)) return;
        this._customFontStyles.add(cf.url);
        const st = document.createElement("style");
        st.textContent = `@font-face { font-family: '${cf.family.replace(/'/g, "")}'; src: url('${cf.url}'); font-display: swap; }`;
        document.head.appendChild(st);
      });
      if (pickFamily) {
        this.patchReader({ font_family: "custom:" + pickFamily }, true, true);
      } else if (this.drawerMode === "settings" && this.settingsSubTab === "typography") {
        this.renderDrawer();
      }
    },

    resolveFontCss(fontId) {
      const curated = window.STORM_READER_FONTS || [];
      if (!fontId) return curated[0] ? curated[0].css : "Georgia, serif";
      const match = curated.find((f) => f.id === fontId);
      if (match) return match.css;
      if (fontId.startsWith("sys:")) {
        const fam = fontId.slice(4).replace(/['"\\]/g, "");
        return `'${fam}', Georgia, 'Segoe UI', sans-serif`;
      }
      if (fontId.startsWith("custom:")) {
        const fam = fontId.slice(7).replace(/['"\\]/g, "");
        return `'${fam}', Georgia, 'Segoe UI', sans-serif`;
      }
      return curated[0] ? curated[0].css : "Georgia, serif";
    },

    async openBook(book) {
      if (!book) return;
      if (book.missing_file) {
        if (window.STORM_APP && typeof window.STORM_APP.handleMissingBook === "function") {
          window.STORM_APP.handleMissingBook(book);
        } else {
          window.__stormToast && window.__stormToast("error", this.t("err_book_file_missing"));
        }
        return;
      }
      const existing = this.tabs.find((t) => t.bookId === book.id);
      if (existing) {
        this.activeId = book.id;
        this.showShell();
        this.renderTabs();
        this.renderActive();
        return;
      }

      this.showShell();
      const root = document.getElementById("readerCanvasRoot");
      root.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;opacity:0.75">${this.esc(this.t("loading"))}</div>`;

      try {
        const resp = await fetch(`/api/book/${encodeURIComponent(book.id)}/content`);
        if (!resp.ok) {
          const rawBody = await resp.text().catch(() => "");
          let errMsg = resp.statusText;
          if (rawBody) {
            try {
              const parsed = JSON.parse(rawBody);
              errMsg = parsed.error || rawBody;
            } catch {
              errMsg = rawBody.trim();
            }
          }
          if (resp.status === 404 || errMsg === "ERR:err_book_file_missing" || errMsg.includes("err_book_file_missing")) {
            if (this.tabs.length === 0) this.closeShell();
            book.missing_file = true;
            if (window.STORM_APP && typeof window.STORM_APP.handleMissingBook === "function") {
              window.STORM_APP.handleMissingBook(book);
            } else {
              window.__stormToast && window.__stormToast("error", this.t("err_book_file_missing"));
            }
            return;
          }
          throw new Error(errMsg || this.t("err_load_book"));
        }
        const content = await resp.json();
        this.normalizeReflowContent(content, book);
        const tab = {
          bookId: book.id,
          book: book,
          content: content,
          chapterIdx: Math.min(book.current_chapter || 0, Math.max(0, (content.chapters || []).length - 1)),
          pageIdx: Math.max(0, (book.current_page || 1) - 1),
          totalChPages: 1,
          pdfRenderTasks: [],
          scrollRatio: book.scroll_ratio || 0,
          pdfDoc: null,
          djvuDoc: null,
          pdfPage: Math.max(1, book.current_page || 1),
          djvuPage: Math.max(1, book.current_page || 1),
          comicPage: Math.max(0, (book.current_page || 1) - 1),
          history: [],
          searchQuery: "",
          searchHits: [],
          renderSeq: 0,
          coverCaptured: book.has_cover,
        };
        this.tabs.push(tab);
        this.activeId = tab.bookId;
        this.applyVisualSettings();
        this.renderTabs();
        await this.renderActive();
        this.startSessionLoop();
      } catch (e) {
        window.__stormToast && window.__stormToast("error", String(e.message || e));
        if (this.tabs.length === 0) this.closeShell();
      }
    },

    closeTab(bookId, ev) {
      if (ev) ev.stopPropagation();
      const tab = this.tabs.find((t) => t.bookId === bookId);
      if (tab) {
        this.flushProgress(tab);
        this.cancelPdfRenderTasks(tab);
        this.releaseCanvasesIn(document.getElementById("readerCanvasRoot"));
        if (tab.pdfDoc) {
          try { if (typeof tab.pdfDoc.destroy === "function") tab.pdfDoc.destroy(); else if (typeof tab.pdfDoc.cleanup === "function") tab.pdfDoc.cleanup(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          tab.pdfDoc = null;
        }
        tab.djvuDoc = null;
      }
      this.tabs = this.tabs.filter((t) => t.bookId !== bookId);
      if (this.activeId === bookId) {
        this.activeId = this.tabs.length ? this.tabs[this.tabs.length - 1].bookId : null;
      }
      if (!this.activeId) {
        this.closeShell();
      } else {
        this.renderTabs();
        this.renderActive();
      }
    },

    showShell() {
      const shell = document.getElementById("readerShell");
      shell.classList.remove("hidden");
      shell.classList.remove("reader-chrome-hidden");
      document.body.classList.add("reader-active");
      this.syncKeepScreenOn(true);
      this.startClock();
      this.bindEventsOnce();
    },

    closeShell() {
      const tab = this.getActive();
      if (tab) this.flushProgress(tab);
      this.stopAutoScroll();
      this.stopTts();
      this.closeRsvp();
      if (this.zenMode) this.setZen(false);
      this.syncKeepScreenOn(false);
      document.body.classList.remove("reader-active");
      const shell = document.getElementById("readerShell");
      shell.classList.add("hidden");
      shell.classList.remove("reader-chrome-hidden");
      if (this._vpResizeTimer) {
        clearTimeout(this._vpResizeTimer);
        this._vpResizeTimer = 0;
      }
      if (this.sessionTimer) {
        clearInterval(this.sessionTimer);
        this.sessionTimer = 0;
      }
      if (this.clockTimer) {
        clearInterval(this.clockTimer);
        this.clockTimer = 0;
      }
    },

    startClock() {
      if (this.clockTimer) return;
      const tick = () => {
        const el = document.getElementById("readerClock");
        if (!el) return;
        const rs = this.getSettings();
        if (rs.show_clock === false) {
          el.textContent = "";
          return;
        }
        const d = new Date();
        el.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      };
      tick();
      this.clockTimer = setInterval(tick, 15000);
    },

    startSessionLoop() {
      if (this.sessionTimer) return;
      this.sessionTimer = setInterval(() => {
        const shell = document.getElementById("readerShell");
        if (shell.classList.contains("hidden")) return;
        if (document.hidden) return;
        this.sessionSecsPending += 5;
        if (this.sessionSecsPending >= 15) {
          const tab = this.getActive();
          if (tab) this.flushProgress(tab);
        }
      }, 5000);
    },

    computeProgress(tab) {
      if (!tab || !tab.content) return 0;
      if (tab.content.mode === "pdf") {
        const total = Math.max(1, tab.content.total_pages || 1);
        return Math.min(1, Math.max(0, tab.pdfPage / total));
      }
      if (tab.content.mode === "djvu") {
        const total = Math.max(1, tab.content.total_pages || 1);
        return Math.min(1, Math.max(0, tab.djvuPage / total));
      }
      if (tab.content.mode === "comic") {
        const total = Math.max(1, (tab.content.comic_pages || []).length || 1);
        return Math.min(1, Math.max(0, (tab.comicPage + 1) / total));
      }
      const chs = tab.content.chapters || [];
      if (!chs.length) return 0;
      const totalWords = Math.max(1, tab.content.word_count || 1);
      let before = 0;
      for (let i = 0; i < tab.chapterIdx && i < chs.length; i++) before += chs[i].word_count || 1;
      const curW = (chs[tab.chapterIdx] && chs[tab.chapterIdx].word_count) || 1;
      const rs = this.getSettings();
      let frac = 0;
      if (rs.layout_mode === "scroll") {
        frac = tab.scrollRatio || 0;
      } else {
        frac = tab.totalChPages > 1 ? tab.pageIdx / (tab.totalChPages - 1) : 1;
      }
      return Math.min(1, Math.max(0, (before + curW * frac) / totalWords));
    },

    flushProgress(tab) {
      if (!tab) return;
      const prog = this.computeProgress(tab);
      let page = 1;
      let totalPages = tab.content.total_pages || 1;
      if (tab.content.mode === "pdf") page = tab.pdfPage;
      else if (tab.content.mode === "djvu") page = tab.djvuPage;
      else if (tab.content.mode === "comic") {
        page = tab.comicPage + 1;
        totalPages = Math.max(1, (tab.content.comic_pages || []).length);
      } else {
        page = Math.max(1, Math.round(prog * totalPages));
      }
      const secs = this.sessionSecsPending;
      const pdelta = this.pagesDeltaPending;
      this.sessionSecsPending = 0;
      this.pagesDeltaPending = 0;
      this.ipc("save_progress", {
        book_id: tab.bookId,
        progress: prog,
        chapter: tab.chapterIdx,
        page: page,
        total_pages: totalPages,
        scroll_ratio: tab.scrollRatio || 0,
        session_secs: secs,
        pages_delta: pdelta,
      });
    },

    applyVisualSettings() {
      const shell = document.getElementById("readerShell");
      const rs = this.getSettings();
      shell.classList.remove(
        "paper-sync", "paper-day", "paper-sepia", "paper-cream", "paper-twilight", "paper-oled",
        "paper-newspaper", "paper-magazine", "paper-parchment", "paper-vintage", "paper-sage", "paper-slate",
        "paper-crumpled_newspaper", "paper-crumpled_book", "paper-crumpled_magazine"
      );
      shell.classList.add("paper-" + (rs.paper_theme || "sync"));

      shell.style.setProperty("--r-font", this.resolveFontCss(rs.font_family));
      shell.style.setProperty("--r-size", (rs.font_size || 18) + "px");
      shell.style.setProperty("--r-weight", String(rs.font_weight || 400));
      shell.style.setProperty("--r-lh", String(rs.line_height || 1.65));
      shell.style.setProperty("--r-p-gap", (rs.paragraph_spacing ?? 0.65) + "em");
      shell.style.setProperty("--r-indent", (rs.first_line_indent ?? 1.5) + "em");
      shell.style.setProperty("--r-margin", (rs.margin_x ?? 8) + "vw");
      shell.style.setProperty("--r-align", rs.text_align || "justify");
      shell.style.setProperty("--r-ls", (rs.letter_spacing || 0) + "px");
      shell.style.setProperty("--r-ws", (rs.word_spacing || 0) + "px");
      shell.style.setProperty("--r-hyphens", rs.hyphens === false ? "none" : "auto");
      shell.style.setProperty("--r-bright", String(rs.brightness ?? 1.0));
      shell.style.setProperty("--r-contrast", String(rs.contrast ?? 1.0));
      shell.style.setProperty("--r-warmth", String(rs.warmth || 0));
      const maxW = Number(rs.max_line_width || 0);
      shell.style.setProperty("--r-max-w", maxW > 0 ? maxW + "px" : "none");
      shell.style.setProperty("--r-ruler-h", Math.max(24, Math.min(120, Number(rs.ruler_height || 42))) + "px");
      shell.classList.toggle("drop-caps", Boolean(rs.drop_caps));
      shell.classList.toggle("no-page-anim", rs.page_anim === false);

      const drawer = document.getElementById("readerDrawer");
      if (drawer && (this.drawerMode === "settings" || this.drawerMode === "tts")) {
        const dw = Math.max(360, Math.min(580, Number(rs.drawer_width || 460)));
        drawer.style.setProperty("--r-drawer-w", dw + "px");
      }

      const showBars = rs.show_header_footer !== false;
      document.getElementById("readerBottombar").classList.toggle("hidden", !showBars && !this.zenMode);
      const ruler = document.getElementById("readingRuler");
      if (ruler) ruler.classList.toggle("hidden", !rs.reading_ruler);
      const fdim = document.getElementById("focusDimOverlay");
      if (fdim) fdim.classList.toggle("hidden", !rs.focus_dim);
      this.renderPaperAtmosphere(this.getActive());
      const asVal = document.getElementById("asSpeedVal");
      if (asVal) asVal.textContent = `${Math.max(10, Math.min(220, Number(rs.autoscroll_speed || 40)))} ${this.t("unit_px_s")}`;
    },

    renderTabs() {
      const el = document.getElementById("readerTabs");
      el.innerHTML = this.tabs
        .map(
          (tab) => `<div class="reader-tab ${tab.bookId === this.activeId ? "active" : ""}" data-tab-id="${tab.bookId}">
            <span class="rt-title">${this.esc(tab.content.title || tab.book.title)}</span>
            <button class="reader-tab-close storm-sq-btn storm-sq-xs storm-sq-close" data-close-id="${tab.bookId}" type="button"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
          </div>`
        )
        .join("");
      el.querySelectorAll(".reader-tab").forEach((node) => {
        node.addEventListener("click", () => {
          this.activeId = node.dataset.tabId;
          this.renderTabs();
          this.renderActive();
        });
      });
      el.querySelectorAll(".reader-tab-close").forEach((btn) => {
        btn.addEventListener("click", (ev) => this.closeTab(btn.dataset.closeId, ev));
      });
    },

    async renderActive() {
      const tab = this.getActive();
      if (!tab) return;
      this.applyVisualSettings();
      if (tab.content.mode === "pdf") {
        await this.renderPdf(tab);
      } else if (tab.content.mode === "djvu") {
        await this.renderDjvu(tab);
      } else if (tab.content.mode === "comic") {
        this.renderComic(tab);
      } else {
        this.renderReflow(tab);
      }
      this.updateBottomBar(tab);
      if (this.drawerMode) this.renderDrawer();
    },

    normalizeReflowContent(content, book) {
      if (!content || content.mode !== "reflow" || content._stormNormalized) return;
      content._stormNormalized = true;

      const rawChapters = Array.isArray(content.chapters) ? content.chapters : [];
      const chapterHasContent = (ch) => {
        if (!ch || typeof ch.html !== "string") return false;
        const tpl = document.createElement("template");
        tpl.innerHTML = ch.html;
        if (tpl.content.querySelector("img, svg, picture, canvas, video, table")) return true;
        const vis = (tpl.content.textContent || "").replace(/[\u00a0\u200b\u200c\u200d\ufeff\s]+/g, "");
        return vis.length > 0;
      };

      const kept = [];
      const rawToKept = new Array(rawChapters.length).fill(0);
      for (let i = 0; i < rawChapters.length; i++) {
        if (chapterHasContent(rawChapters[i])) {
          rawToKept[i] = kept.length;
          kept.push(rawChapters[i]);
        } else {
          rawToKept[i] = -1;
        }
      }
      if (kept.length === 0 && rawChapters.length > 0) {
        for (let i = 0; i < rawChapters.length; i++) {
          kept.push(rawChapters[i]);
          rawToKept[i] = i;
        }
      } else if (kept.length > 0) {
        let nextValid = kept.length - 1;
        for (let i = rawToKept.length - 1; i >= 0; i--) {
          if (rawToKept[i] >= 0) nextValid = rawToKept[i];
          else rawToKept[i] = nextValid;
        }
      }

      const chapterIsCover = (ch) => {
        if (!ch || typeof ch.html !== "string") return false;
        if (/epub-cover-img|epub-cover-figure/i.test(ch.html)) return true;
        const tpl = document.createElement("template");
        tpl.innerHTML = ch.html;
        const imgs = tpl.content.querySelectorAll("img");
        if (!imgs.length) return false;
        for (const img of imgs) {
          const sig = `${img.className || ""} ${img.id || ""} ${img.getAttribute("alt") || ""} ${img.getAttribute("src") || ""}`;
          if (/cover|облож/i.test(sig)) return true;
        }
        const visLen = (tpl.content.textContent || "").replace(/\s+/g, "").length;
        return imgs.length === 1 && visLen < 80;
      };

      const chapterIsAnnotation = (ch) => {
        if (!ch) return false;
        const title = String(ch.title || "").trim().toLowerCase();
        if (/^(annotation|аннотация|описание|анотація|анатацыя|beschreibung|sinopsis|résumé|resume|descrizione|sinopse|あらすじ|简介)$/i.test(title)) {
          return true;
        }
        const html = String(ch.html || "");
        return /book-annotation-page|fb2-annotation/i.test(html);
      };

      const hasCoverImgInCh0 = kept.length > 0 && chapterIsCover(kept[0]);
      const bookHasCover = Boolean((book && book.has_cover) || content.has_cover);
      const prependCover = bookHasCover && !hasCoverImgInCh0;

      const rawDesc = String((content && content.description) || (book && book.description) || "").trim();
      const hasExistingAnn = kept.some((c) => chapterIsAnnotation(c));
      const insertAnnotation = rawDesc.length > 0 && !hasExistingAnn;

      const finalChapters = [];
      const keptToFinal = new Array(kept.length).fill(0);
      const addedToc = [];

      if (prependCover && book && book.id) {
        const covTitle = this.t("cover_page") || "Обложка";
        const epoch = (window.STORM_APP && window.STORM_APP._coverEpoch) || 1;
        finalChapters.push({
          __virtual: "cover",
          title: covTitle,
          href: "__storm_virtual_cover__",
          html: `<figure class="epub-cover-figure"><img class="epub-cover-img" src="/api/cover-hd/${encodeURIComponent(book.id)}?v=${epoch}" alt="${this.esc((book && book.title) || content.title || "")}"/></figure>`,
        });
        addedToc.push({ title: covTitle, chapter_index: 0, href: "__storm_virtual_cover__", anchor: "", level: 0 });
      }

      const buildAnnotationChapter = () => {
        const annTitle = this.t("annotation_page") || "Аннотация";
        const bookTitle = (book && book.title) || content.title || "";
        const authorsArr = (content.authors && content.authors.length ? content.authors : ((book && book.authors) || []));
        const authorsStr = authorsArr.filter(Boolean).join(", ");
        const paras = rawDesc
          .split(/\r?\n\s*\r?\n+/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => `<p>${this.esc(p).replace(/\r?\n/g, "<br/>")}</p>`)
          .join("");
        return {
          __virtual: "annotation",
          title: annTitle,
          href: "__storm_virtual_annotation__",
          html: `<section class="book-annotation-page"><h2 class="book-annotation-title">${this.esc(bookTitle)}</h2>${authorsStr ? `<div class="book-annotation-author">${this.esc(authorsStr)}</div>` : ""}<div class="book-annotation-label">${this.esc(annTitle)}</div><div class="book-annotation-body">${paras}</div></section>`,
        };
      };

      if (insertAnnotation && !prependCover && hasCoverImgInCh0 && kept.length > 0) {
        keptToFinal[0] = finalChapters.length;
        finalChapters.push(kept[0]);
        const annIdx = finalChapters.length;
        const annCh = buildAnnotationChapter();
        finalChapters.push(annCh);
        addedToc.push({ title: annCh.title, chapter_index: annIdx, href: annCh.href, anchor: "", level: 0 });
        for (let k = 1; k < kept.length; k++) {
          keptToFinal[k] = finalChapters.length;
          finalChapters.push(kept[k]);
        }
      } else {
        if (insertAnnotation) {
          const annIdx = finalChapters.length;
          const annCh = buildAnnotationChapter();
          finalChapters.push(annCh);
          addedToc.push({ title: annCh.title, chapter_index: annIdx, href: annCh.href, anchor: "", level: 0 });
        }
        for (let k = 0; k < kept.length; k++) {
          keptToFinal[k] = finalChapters.length;
          finalChapters.push(kept[k]);
        }
      }

      const rawToNorm = rawToKept.map((k) => (k >= 0 && k < keptToFinal.length ? keptToFinal[k] : 0));
      content._rawToNormalizedIdx = rawToNorm;
      content.chapters = finalChapters;

      const rawToc = Array.isArray(content.toc) ? content.toc : [];
      const remappedToc = rawToc.map((e) => {
        const oldIdx = Math.max(0, Math.min(rawToNorm.length - 1, Number(e.chapter_index) || 0));
        const mappedIdx = rawToNorm.length ? rawToNorm[oldIdx] : Number(e.chapter_index) || 0;
        return Object.assign({}, e, { chapter_index: mappedIdx });
      });
      const existingTocIdx = new Set(remappedToc.map((e) => e.chapter_index));
      const mergedToc = [];
      for (const vt of addedToc) {
        if (!existingTocIdx.has(vt.chapter_index)) mergedToc.push(vt);
      }
      for (const e of remappedToc) mergedToc.push(e);
      mergedToc.sort((a, b) => (Number(a.chapter_index) || 0) - (Number(b.chapter_index) || 0));
      content.toc = mergedToc;
    },

    renderReflow(tab) {
      const root = document.getElementById("readerCanvasRoot");
      const rs = this.getSettings();
      const ch = (tab.content.chapters || [])[tab.chapterIdx];
      if (!ch) {
        root.innerHTML = `<div style="padding:40px;opacity:0.7">${this.esc(this.t("empty_book_content"))}</div>`;
        return;
      }

      const mode = this._autoScrollTempScroll ? "scroll" : (rs.layout_mode || "paginated");
      const htmlWithHighlights = this.applyHighlightsToHtml(tab.bookId, tab.chapterIdx, ch.html);

      if (mode === "scroll") {
        root.innerHTML = `<div class="reader-content-scroll" id="rScrollBox"><article class="reader-prose" id="rProse">${htmlWithHighlights}</article></div>`;
        const box = document.getElementById("rScrollBox");
        requestAnimationFrame(() => {
          if (tab.scrollRatio > 0) {
            box.scrollTop = Math.floor((box.scrollHeight - box.clientHeight) * tab.scrollRatio);
          }
        });
        let scrollRaf = 0;
        box.addEventListener("scroll", () => {
          if (scrollRaf) return;
          scrollRaf = requestAnimationFrame(() => {
            scrollRaf = 0;
            const max = Math.max(1, box.scrollHeight - box.clientHeight);
            tab.scrollRatio = Math.min(1, Math.max(0, box.scrollTop / max));
            this.updateBottomBar(tab);
          });
        }, { passive: true });
      } else {
        root.innerHTML = `<div class="reader-content-paged" id="rPagedBox"><div class="reader-cols-clip"><div class="reader-columns reader-prose ${mode === "spread" ? "spread-2" : ""}" id="rCols">${htmlWithHighlights}</div></div></div>`;
        this.bindColumnImageRecalc(tab, mode === "spread" ? 2 : 1);
        this.recalcColumns(tab, mode === "spread" ? 2 : 1);
      }

      // Wire footnotes & internal EPUB links
      const prose = root.querySelector(".reader-prose");
      if (prose) {
        if (rs.bionic_reading) this.applyBionicToDom(prose);
        prose.querySelectorAll("a[data-footnote-id]").forEach((a) => {
          a.addEventListener("click", (ev) => {
            ev.preventDefault();
            const fid = a.dataset.footnoteId;
            const note = (tab.content.footnotes || {})[fid];
            if (note) {
              this.openFootnoteModal(note);
            }
          });
        });
        prose.querySelectorAll("a[data-epub-href]").forEach((a) => {
          a.addEventListener("click", (ev) => {
            ev.preventDefault();
            const target = a.dataset.epubHref || "";
            const [filePart] = target.split("#");
            const idx = (tab.content.chapters || []).findIndex((c) => c.href === filePart || c.href.endsWith(filePart));
            if (idx >= 0) {
              tab.history.push({ ch: tab.chapterIdx, pg: tab.pageIdx });
              tab.chapterIdx = idx;
              tab.pageIdx = 0;
              this.renderActive();
            }
          });
        });
        prose.querySelectorAll("mark[data-ann-id]").forEach((mk) => {
          mk.addEventListener("click", (ev) => {
            ev.stopPropagation();
            this.openAnnotationEditModal(mk.dataset.annId);
          });
        });
      }
    },

    openAnnotationEditModal(annId) {
      const app = window.STORM_APP;
      if (!app || !app.state) return;
      const ann = (app.state.annotations || []).find((a) => a.id === annId);
      if (!ann) return;
      if (app.stormPrompt) {
        app.stormPrompt(this.t("hl_note"), ann.note_text || "", (nextNote) => {
          this.ipc("update_annotation", { id: ann.id, note_text: nextNote || "" });
          setTimeout(() => this.renderActive(), 80);
        });
      }
    },

    bindColumnImageRecalc(tab, colsCount) {
      const cols = document.getElementById("rCols");
      if (!cols) return;
      const trigger = () => {
        if (this.getActive() !== tab) return;
        const rs = this.getSettings();
        if (this._autoScrollTempScroll || rs.layout_mode === "scroll") return;
        if (this._imgRecalcTimer) clearTimeout(this._imgRecalcTimer);
        this._imgRecalcTimer = setTimeout(() => {
          this._imgRecalcTimer = 0;
          if (this.getActive() === tab) {
            this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : (colsCount || 1));
          }
        }, 30);
      };
      cols.querySelectorAll("img").forEach((img) => {
        if (img.dataset.recalcBound === "1") return;
        img.dataset.recalcBound = "1";
        img.addEventListener("load", trigger, { once: true });
        img.addEventListener("error", trigger, { once: true });
        if (img.complete) {
          if (typeof img.decode === "function") {
            img.decode().then(trigger).catch(trigger);
          } else {
            trigger();
          }
        }
      });
    },

    recalcColumns(tab, colsCount) {
      const box = document.getElementById("rPagedBox");
      const cols = document.getElementById("rCols");
      if (!box || !cols) return;
      this.bindColumnImageRecalc(tab, colsCount);
      const cs = getComputedStyle(box);
      const rawInnerW = box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
      const innerW = Math.max(120, Math.floor(rawInnerW));
      const effCols = (colsCount === 2 && innerW >= 460) ? 2 : 1;
      const gap = effCols === 2 ? 48 : (innerW < 420 ? 24 : 56);
      let colW = effCols === 2
        ? Math.max(180, Math.floor((innerW - gap) / 2))
        : Math.max(180, innerW);
      if (colW > innerW) colW = innerW;
      cols.style.columnWidth = colW + "px";
      cols.style.columnGap = gap + "px";

      requestAnimationFrame(() => {
        const stride = Math.max(1, innerW + gap);
        const totalW = cols.scrollWidth;
        tab.totalChPages = Math.max(1, Math.ceil((Math.max(0, totalW - 4) + gap) / stride));
        if (tab.pageIdx >= tab.totalChPages) tab.pageIdx = Math.max(0, tab.totalChPages - 1);
        const dirSign = document.documentElement.dir === "rtl" ? 1 : -1;
        cols.style.transform = `translateX(${dirSign * tab.pageIdx * stride}px)`;
        this.updateBottomBar(tab);
        this.renderPaperAtmosphere(tab);
      });
    },

    sanitizeBookDom(el) {
      if (!el || !el.querySelectorAll) return;
      el.querySelectorAll("script, iframe, object, embed, form, base, meta, link").forEach((n) => n.remove());
      el.querySelectorAll("*").forEach((node) => {
        const attrs = Array.from(node.attributes || []);
        for (const attr of attrs) {
          const name = attr.name.toLowerCase();
          const val = (attr.value || "").trim().toLowerCase();
          if (name.startsWith("on")) {
            node.removeAttribute(attr.name);
          } else if ((name === "href" || name === "src" || name === "xlink:href" || name === "formaction") &&
                     (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:text/html"))) {
            node.removeAttribute(attr.name);
          } else if (name === "src" && node.tagName === "IMG" && (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("//"))) {
            node.removeAttribute(attr.name);
          }
        }
      });
    },

    applyHighlightsToHtml(bookId, chapterIdx, html) {
      const tpl = document.createElement("template");
      tpl.innerHTML = html || "";
      this.sanitizeBookDom(tpl.content);

      const anns = ((window.STORM_APP && window.STORM_APP.state && window.STORM_APP.state.annotations) || []).filter(
        (a) => a.book_id === bookId && a.chapter_index === chapterIdx && a.kind === "highlight" && a.quote_text && a.quote_text.length > 2
      );
      if (anns.length > 0) {
        for (const a of anns) {
          const needle = String(a.quote_text || "").trim();
          if (needle.length < 3) continue;
          const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT, null);
          const segments = [];
          let joined = "";
          let node;
          while ((node = walker.nextNode())) {
            const parent = node.parentNode;
            if (!parent || parent.nodeName === "MARK" || parent.nodeName === "SCRIPT" || parent.nodeName === "STYLE") continue;
            const val = node.nodeValue || "";
            if (!val) continue;
            segments.push({ node, start: joined.length, end: joined.length + val.length });
            joined += val;
          }
          const matchIdx = joined.indexOf(needle);
          if (matchIdx < 0) continue;
          const matchEnd = matchIdx + needle.length;
          const hlCls = "hl-" + (["yellow", "green", "cyan", "violet", "rose"].includes(a.color) ? a.color : "yellow");
          // Wrap each overlapping text node slice safely (works across <em>/<strong>/<span> boundaries)
          for (let si = segments.length - 1; si >= 0; si--) {
            const seg = segments[si];
            if (seg.end <= matchIdx || seg.start >= matchEnd) continue;
            const localStart = Math.max(0, matchIdx - seg.start);
            const localEnd = Math.min(seg.node.nodeValue.length, matchEnd - seg.start);
            if (localEnd <= localStart) continue;
            const range = document.createRange();
            range.setStart(seg.node, localStart);
            range.setEnd(seg.node, localEnd);
            const mark = document.createElement("mark");
            mark.className = hlCls;
            mark.dataset.annId = a.id || "";
            if (a.note_text) mark.title = a.note_text;
            try {
              range.surroundContents(mark);
            } catch {
              const frag = range.extractContents();
              mark.appendChild(frag);
              range.insertNode(mark);
            }
          }
        }
      }
      return tpl.innerHTML;
    },

    async ensurePdfJs() {
      if (this.pdfModule) return this.pdfModule;
      const mod = await import("/vendor/pdf.min.mjs");
      mod.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
      this.pdfModule = mod;
      return mod;
    },

    releaseCanvasesIn(el) {
      if (!el || !el.querySelectorAll) return;
      el.querySelectorAll("canvas").forEach((c) => {
        try { c.width = 0; c.height = 0; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      });
    },

    cancelPdfRenderTasks(tab) {
      if (!tab || !Array.isArray(tab.pdfRenderTasks)) return;
      for (const task of tab.pdfRenderTasks) {
        try { if (task && typeof task.cancel === "function") task.cancel(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      tab.pdfRenderTasks = [];
    },

    async renderPdf(tab) {
      this.cancelPdfRenderTasks(tab);
      const seq = (tab.renderSeq = (tab.renderSeq || 0) + 1);
      const root = document.getElementById("readerCanvasRoot");
      this.releaseCanvasesIn(root);
      const rs = this.getSettings();
      if (!tab.pdfDoc) {
        root.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%">${this.esc(this.t("loading_pdf"))}</div>`;
        const pdfjs = await this.ensurePdfJs();
        if (tab.renderSeq !== seq) return;
        const task = pdfjs.getDocument({ url: tab.content.raw_url, rangeChunkSize: 65536 });
        tab.pdfDoc = await task.promise;
        if (tab.renderSeq !== seq) return;
        tab.content.total_pages = tab.pdfDoc.numPages;
        // Load PDF outline if available
        try {
          const outline = await tab.pdfDoc.getOutline();
          if (outline && outline.length && (!tab.content.toc || !tab.content.toc.length)) {
            const toc = [];
            for (const item of outline) {
              let pnum = 1;
              try {
                const dest = typeof item.dest === "string" ? await tab.pdfDoc.getDestination(item.dest) : item.dest;
                if (dest && dest[0]) pnum = (await tab.pdfDoc.getPageIndex(dest[0])) + 1;
              } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
              toc.push({ title: item.title || this.t("reader_toc"), chapter_index: pnum - 1, level: 0, is_page: true, page: pnum });
            }
            tab.content.toc = toc;
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      if (tab.renderSeq !== seq) return;

      tab.pdfPage = Math.max(1, Math.min(tab.pdfDoc.numPages, tab.pdfPage));
      const isSpread = rs.layout_mode === "spread" && tab.pdfDoc.numPages > 1;
      root.innerHTML = `<div class="fixed-stage ${isSpread ? "row-spread" : ""}" id="fixedStage"></div>`;
      const stage = document.getElementById("fixedStage");

      const pagesToRender = isSpread && tab.pdfPage < tab.pdfDoc.numPages ? [tab.pdfPage, tab.pdfPage + 1] : [tab.pdfPage];
      for (const pNum of pagesToRender) {
        const page = await tab.pdfDoc.getPage(pNum);
        if (tab.renderSeq !== seq) return;
        const zoom = rs.pdf_zoom || 1.0;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const baseVp = page.getViewport({ scale: 1 });
        const targetW = isSpread ? (stage.clientWidth - 64) / 2 : stage.clientWidth - 48;
        const fitScale = Math.max(0.6, Math.min(2.2, targetW / baseVp.width));
        const vp = page.getViewport({ scale: fitScale * zoom * dpr });

        const box = document.createElement("div");
        box.className = "pdf-page-box";
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext("2d");
        const rTask = page.render({ canvasContext: ctx, viewport: vp });
        tab.pdfRenderTasks = tab.pdfRenderTasks || [];
        tab.pdfRenderTasks.push(rTask);
        try {
          await rTask.promise;
        } catch (err) {
          try { canvas.width = 0; canvas.height = 0; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          if (err && err.name === "RenderingCancelledException") return;
          throw err;
        } finally {
          try { if (typeof page.cleanup === "function") page.cleanup(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }
        if (tab.renderSeq !== seq) {
          try { canvas.width = 0; canvas.height = 0; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          return;
        }

        let displayCanvas = canvas;
        if (rs.pdf_auto_crop) {
          displayCanvas = this.autoCropCanvas(canvas);
          if (displayCanvas !== canvas) {
            try { canvas.width = 0; canvas.height = 0; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          }
        }
        displayCanvas.style.width = Math.floor(displayCanvas.width / dpr) + "px";
        displayCanvas.style.height = Math.floor(displayCanvas.height / dpr) + "px";
        displayCanvas.style.display = "block";
        box.appendChild(displayCanvas);
        stage.appendChild(box);

        if (pNum === 1 && !tab.coverCaptured) {
          tab.coverCaptured = true;
          this.uploadCoverSnapshot(tab.bookId, displayCanvas);
        }
      }
    },

    async renderDjvu(tab) {
      const seq = (tab.renderSeq = (tab.renderSeq || 0) + 1);
      const root = document.getElementById("readerCanvasRoot");
      this.releaseCanvasesIn(root);
      const rs = this.getSettings();
      if (!tab.djvuDoc) {
        root.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%">${this.esc(this.t("loading_djvu"))}</div>`;
        if (!window.DjVu || !window.DjVu.Document) {
          root.innerHTML = `<div style="padding:40px;color:var(--err-color)">${this.esc(this.t("djvu_missing"))}</div>`;
          return;
        }
        const buf = await (await fetch(tab.content.raw_url)).arrayBuffer();
        if (tab.renderSeq !== seq) return;
        tab.djvuDoc = new window.DjVu.Document(buf);
        tab.content.total_pages = tab.djvuDoc.getPagesQuantity();
      }
      const total = tab.content.total_pages || 1;
      tab.djvuPage = Math.max(1, Math.min(total, tab.djvuPage));
      const isSpread = rs.layout_mode === "spread" && total > 1;
      root.innerHTML = `<div class="fixed-stage ${isSpread ? "row-spread" : ""}" id="djvuStage"></div>`;
      const stage = document.getElementById("djvuStage");
      const pagesToRender = isSpread && tab.djvuPage < total ? [tab.djvuPage, tab.djvuPage + 1] : [tab.djvuPage];
      const zoom = rs.pdf_zoom || 1.0;

      for (const pNum of pagesToRender) {
        const page = await tab.djvuDoc.getPage(pNum);
        if (tab.renderSeq !== seq) return;
        const imgData = page.getImageData();
        let canvas = document.createElement("canvas");
        canvas.width = imgData.width;
        canvas.height = imgData.height;
        canvas.getContext("2d").putImageData(imgData, 0, 0);
        if (rs.pdf_auto_crop) {
          const cropped = this.autoCropCanvas(canvas);
          if (cropped !== canvas) {
            try { canvas.width = 0; canvas.height = 0; } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
            canvas = cropped;
          }
        }
        canvas.style.maxWidth = Math.round((isSpread ? 46 : 92) * zoom) + "%";
        canvas.style.height = "auto";
        canvas.style.display = "block";
        const box = document.createElement("div");
        box.className = "pdf-page-box";
        box.appendChild(canvas);
        stage.appendChild(box);
        if (pNum === 1 && !tab.coverCaptured) {
          tab.coverCaptured = true;
          this.uploadCoverSnapshot(tab.bookId, canvas);
        }
      }
    },

    autoCropCanvas(src) {
      const w = src.width;
      const h = src.height;
      const ctx = src.getContext("2d");
      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w, minY = h, maxX = 0, maxY = 0;
      const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const i = (y * w + x) * 4;
          if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX <= minX || maxY <= minY) return src;
      const pad = 16;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(w, maxX + pad);
      maxY = Math.min(h, maxY + pad);
      const cw = maxX - minX;
      const ch = maxY - minY;
      if (cw > w * 0.96 && ch > h * 0.96) return src;
      const out = document.createElement("canvas");
      out.width = cw;
      out.height = ch;
      out.getContext("2d").drawImage(src, minX, minY, cw, ch, 0, 0, cw, ch);
      return out;
    },

    uploadCoverSnapshot(bookId, canvas) {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const tok = window.STORM_APP && window.STORM_APP.getSessionToken ? window.STORM_APP.getSessionToken() : "";
        const headers = tok ? { "X-Storm-Token": tok } : {};
        fetch(`/api/book/${encodeURIComponent(bookId)}/cover-snapshot`, {
          method: "POST",
          headers,
          body: blob,
        }).catch(() => {});
      }, "image/png");
    },

    renderComic(tab) {
      const root = document.getElementById("readerCanvasRoot");
      const rs = this.getSettings();
      const pages = tab.content.comic_pages || [];
      if (!pages.length) {
        root.innerHTML = `<div style="padding:40px">${this.esc(this.t("no_comic_images"))}</div>`;
        return;
      }
      const fit = rs.comic_fit || "page";
      const cls = fit === "width" ? "comic-img fit-width" : fit === "webtoon" ? "comic-img fit-webtoon" : "comic-img";
      if (fit === "webtoon") {
        root.innerHTML = `<div class="fixed-stage" style="gap:0;padding:8px">${pages
          .map((p) => `<img class="${cls}" src="${p.url}" loading="lazy" alt="${this.esc(p.name)}"/>`)
          .join("")}</div>`;
      } else {
        tab.comicPage = Math.max(0, Math.min(pages.length - 1, tab.comicPage));
        const p = pages[tab.comicPage];
        const isSpread = rs.layout_mode === "spread" && tab.comicPage + 1 < pages.length;
        const p2 = isSpread ? pages[tab.comicPage + 1] : null;
        const imgs = rs.comic_direction === "rtl" && p2 ? [p2, p] : p2 ? [p, p2] : [p];
        root.innerHTML = `<div class="fixed-stage ${isSpread ? "row-spread" : ""}">${imgs
          .map((im) => `<img class="${cls}" src="${im.url}" alt="${this.esc(im.name)}"/>`)
          .join("")}</div>`;
        // Preload adjacent pages for instant page flip
        [tab.comicPage - 1, tab.comicPage + 1, tab.comicPage + 2].forEach((idx) => {
          if (idx >= 0 && idx < pages.length) {
            const pre = new Image();
            pre.src = pages[idx].url;
          }
        });
      }
    },

    nextPage() {
      const tab = this.getActive();
      if (!tab) return;
      const rs = this.getSettings();
      if (tab.content.mode === "pdf") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        if (tab.pdfPage + step <= (tab.content.total_pages || 1)) {
          tab.pdfPage += step;
          this.pagesDeltaPending += step;
          this.renderActive();
        }
        return;
      }
      if (tab.content.mode === "djvu") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        if (tab.djvuPage + step <= (tab.content.total_pages || 1)) {
          tab.djvuPage += step;
          this.pagesDeltaPending += step;
          this.renderActive();
        } else if (tab.djvuPage < (tab.content.total_pages || 1)) {
          tab.djvuPage = tab.content.total_pages || 1;
          this.pagesDeltaPending += 1;
          this.renderActive();
        }
        return;
      }
      if (tab.content.mode === "comic") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        const dir = rs.comic_direction === "rtl" ? -step : step;
        const next = tab.comicPage + dir;
        if (next >= 0 && next < tab.content.comic_pages.length) {
          tab.comicPage = next;
          this.pagesDeltaPending += 1;
          this.renderActive();
        }
        return;
      }
      if (rs.layout_mode === "scroll") {
        const box = document.getElementById("rScrollBox");
        if (box) box.scrollBy({ top: box.clientHeight * 0.85, behavior: "smooth" });
        return;
      }
      if (tab.pageIdx + 1 < tab.totalChPages) {
        tab.pageIdx += 1;
        this.pagesDeltaPending += 1;
        this.animatePageTurn("next");
        this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
      } else if (tab.chapterIdx + 1 < tab.content.chapters.length) {
        tab.chapterIdx += 1;
        tab.pageIdx = 0;
        this.pagesDeltaPending += 1;
        this.renderActive();
      }
    },

    prevPage() {
      const tab = this.getActive();
      if (!tab) return;
      const rs = this.getSettings();
      if (tab.content.mode === "pdf") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        tab.pdfPage = Math.max(1, tab.pdfPage - step);
        this.renderActive();
        return;
      }
      if (tab.content.mode === "djvu") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        tab.djvuPage = Math.max(1, tab.djvuPage - step);
        this.renderActive();
        return;
      }
      if (tab.content.mode === "comic") {
        const step = rs.layout_mode === "spread" ? 2 : 1;
        const dir = rs.comic_direction === "rtl" ? step : -step;
        const prev = tab.comicPage + dir;
        if (prev >= 0 && prev < tab.content.comic_pages.length) {
          tab.comicPage = prev;
          this.renderActive();
        }
        return;
      }
      if (rs.layout_mode === "scroll") {
        const box = document.getElementById("rScrollBox");
        if (box) box.scrollBy({ top: -box.clientHeight * 0.85, behavior: "smooth" });
        return;
      }
      if (tab.pageIdx > 0) {
        tab.pageIdx -= 1;
        this.animatePageTurn("prev");
        this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
      } else if (tab.chapterIdx > 0) {
        tab.chapterIdx -= 1;
        tab.pageIdx = 99999;
        this.renderActive();
      }
    },

    applyBionicToDom(rootEl) {
      if (!rootEl) return;
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
      const nodes = [];
      let n;
      while ((n = walker.nextNode())) {
        const p = n.parentElement;
        if (!p) continue;
        const tag = p.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "CODE" || tag === "PRE" || tag === "B" || tag === "STRONG") continue;
        if (p.closest && p.closest("h1, h2, h3, pre, code")) continue;
        if (n.nodeValue && n.nodeValue.trim().length > 1) nodes.push(n);
      }
      const wordRe = /[\p{L}\p{N}]+/gu;
      for (const textNode of nodes) {
        const txt = textNode.nodeValue;
        let lastIdx = 0;
        let matched = false;
        const frag = document.createDocumentFragment();
        let m;
        wordRe.lastIndex = 0;
        while ((m = wordRe.exec(txt)) !== null) {
          const w = m[0];
          const chars = Array.from(w);
          if (chars.length < 2) continue;
          matched = true;
          if (m.index > lastIdx) frag.appendChild(document.createTextNode(txt.slice(lastIdx, m.index)));
          const boldLen = chars.length <= 3 ? 1 : chars.length <= 6 ? 2 : Math.ceil(chars.length * 0.42);
          const sp = document.createElement("span");
          sp.className = "bionic-b";
          sp.textContent = chars.slice(0, boldLen).join("");
          frag.appendChild(sp);
          frag.appendChild(document.createTextNode(chars.slice(boldLen).join("")));
          lastIdx = m.index + w.length;
        }
        if (matched) {
          if (lastIdx < txt.length) frag.appendChild(document.createTextNode(txt.slice(lastIdx)));
          textNode.parentNode.replaceChild(frag, textNode);
        }
      }
    },

    async extractReadableWords(tab, chIdx) {
      if (!tab || !tab.content) return { words: [], chIdx: chIdx || 0, title: "" };
      if (tab.content.mode === "pdf") {
        if (!tab.pdfDoc) return { words: [], chIdx: 0, title: "" };
        try {
          const page = await tab.pdfDoc.getPage(tab.pdfPage);
          const tc = await page.getTextContent();
          const txt = (tc.items || []).map((it) => it.str || "").join(" ").replace(/\s+/g, " ").trim();
          const words = txt.split(/\s+/).filter(Boolean);
          return { words, chIdx: tab.pdfPage - 1, title: `${this.t("reader_page")} ${tab.pdfPage}` };
        } catch {
          return { words: [], chIdx: 0, title: "" };
        }
      }
      if (tab.content.mode === "reflow") {
        const chs = tab.content.chapters || [];
        let start = Math.max(0, Math.min(chs.length - 1, chIdx ?? tab.chapterIdx ?? 0));
        // Try current rendered DOM first if matching current chapter
        if (start === tab.chapterIdx) {
          const prose = document.getElementById("rCols") || document.getElementById("rProse");
          const domWords = prose ? (prose.innerText || prose.textContent || "").trim().split(/\s+/).filter(Boolean) : [];
          if (domWords.length >= 3) {
            return { words: domWords, chIdx: start, title: (chs[start] && chs[start].title) || "" };
          }
        }
        // Scan forward from start (then wrap from 0) so cover-only pages never block RSVP
        const order = [];
        for (let i = start; i < chs.length; i++) order.push(i);
        for (let i = 0; i < start; i++) order.push(i);
        const tmp = document.createElement("div");
        for (const idx of order) {
          const ch = chs[idx];
          if (!ch || !ch.html) continue;
          tmp.innerHTML = ch.html;
          const words = (tmp.textContent || "").replace(/\s+/g, " ").trim().split(/\s+/).filter(Boolean);
          if (words.length >= 3) {
            return { words, chIdx: idx, title: ch.title || `${this.t("ch_short")} ${idx + 1}` };
          }
        }
      }
      return { words: [], chIdx: 0, title: "" };
    },

    async openRsvp() {
      const tab = this.getActive();
      if (!tab) return;
      const found = await this.extractReadableWords(tab, tab.chapterIdx);
      if (!found.words.length) {
        window.__stormToast && window.__stormToast("info", this.t("rsvp_no_text"));
        return;
      }
      if (tab.content.mode === "reflow" && found.chIdx !== tab.chapterIdx) {
        tab.chapterIdx = found.chIdx;
        tab.pageIdx = 0;
        this.renderActive();
      }
      this._rsvpWords = found.words;
      this._rsvpChapterIdx = found.chIdx;
      this._rsvpIdx = 0;
      this._rsvpChunk = Math.max(1, Math.min(3, Number(this._rsvpChunk || 1)));
      this._rsvpPlaying = false;
      this._rsvpWpm = this._rsvpWpm || Math.max(150, Math.min(900, this.getSettings().reading_wpm || 320));
      const chLbl = document.getElementById("rsvpChapterLabel");
      if (chLbl) chLbl.textContent = found.title || "";
      const chunkEl = document.getElementById("rsvpChunk");
      if (chunkEl) chunkEl.value = String(this._rsvpChunk);
      const wpmEl = document.getElementById("rsvpWpm");
      if (wpmEl) {
        wpmEl.value = String(this._rsvpWpm);
        window.stormSyncRange && window.stormSyncRange(wpmEl);
      }
      const wpmVal = document.getElementById("rsvpWpmVal");
      if (wpmVal) wpmVal.textContent = String(this._rsvpWpm);
      const scrub = document.getElementById("rsvpScrubber");
      if (scrub) {
        scrub.max = String(Math.max(1, found.words.length - 1));
        scrub.value = "0";
        window.stormSyncRange && window.stormSyncRange(scrub);
      }
      document.getElementById("rsvpOverlay").classList.remove("hidden");
      const rBtn = document.getElementById("btnReaderRsvp");
      if (rBtn) rBtn.classList.add("active");
      this.renderRsvpWord();
      this.toggleRsvpPlay(true);
      this.syncMobileToolsBar();
      window.stormSyncAllSelects && window.stormSyncAllSelects(document.getElementById("rsvpOverlay"));
    },

    renderRsvpWord() {
      const words = this._rsvpWords || [];
      const wEl = document.getElementById("rsvpWord");
      const cEl = document.getElementById("rsvpCounter");
      if (!wEl || !words.length) return;
      const chunk = Math.max(1, Math.min(3, Number(this._rsvpChunk || 1)));
      const idx = Math.max(0, Math.min(words.length - 1, this._rsvpIdx || 0));
      this._rsvpIdx = idx;
      if (chunk === 1) {
        const word = words[idx];
        const chars = Array.from(word);
        const orp = chars.length <= 1 ? 0 : chars.length <= 5 ? 1 : chars.length <= 9 ? 2 : 3;
        const pre = this.esc(chars.slice(0, orp).join(""));
        const mid = this.esc(chars[orp] || "");
        const post = this.esc(chars.slice(orp + 1).join(""));
        wEl.innerHTML = `${pre}<span class="rsvp-orp">${mid}</span>${post}`;
      } else {
        wEl.textContent = words.slice(idx, idx + chunk).join(" ");
      }
      if (cEl) cEl.textContent = `${idx + 1} / ${words.length}`;
      const scrub = document.getElementById("rsvpScrubber");
      if (scrub) {
        scrub.value = String(idx);
        window.stormSyncRange && window.stormSyncRange(scrub);
      }
      const pBtn = document.getElementById("btnRsvpPlay");
      if (pBtn) pBtn.textContent = this.t(this._rsvpPlaying ? "rsvp_pause" : "rsvp_play");
    },

    toggleRsvpPlay(forceState) {
      this._rsvpPlaying = typeof forceState === "boolean" ? forceState : !this._rsvpPlaying;
      if (this._rsvpTimer) { clearTimeout(this._rsvpTimer); this._rsvpTimer = 0; }
      this.renderRsvpWord();
      if (!this._rsvpPlaying) return;
      const step = async () => {
        if (!this._rsvpPlaying) return;
        const words = this._rsvpWords || [];
        const chunk = Math.max(1, Math.min(3, Number(this._rsvpChunk || 1)));
        if (this._rsvpIdx + chunk >= words.length) {
          const tab = this.getActive();
          if (tab && tab.content && tab.content.mode === "reflow" && this._rsvpChapterIdx + 1 < (tab.content.chapters || []).length) {
            const nextFound = await this.extractReadableWords(tab, this._rsvpChapterIdx + 1);
            if (nextFound.words.length >= 1 && nextFound.chIdx > this._rsvpChapterIdx) {
              tab.chapterIdx = nextFound.chIdx;
              tab.pageIdx = 0;
              this._rsvpChapterIdx = nextFound.chIdx;
              this._rsvpWords = nextFound.words;
              this._rsvpIdx = 0;
              const chLbl = document.getElementById("rsvpChapterLabel");
              if (chLbl) chLbl.textContent = nextFound.title || "";
              const scrub = document.getElementById("rsvpScrubber");
              if (scrub) scrub.max = String(Math.max(1, nextFound.words.length - 1));
              this.renderActive();
              this.renderRsvpWord();
              this._rsvpTimer = setTimeout(step, 450);
              return;
            }
          }
          this._rsvpPlaying = false;
          this.renderRsvpWord();
          return;
        }
        const cur = words[this._rsvpIdx + chunk - 1] || "";
        let delay = (60000 / Math.max(150, this._rsvpWpm || 320)) * chunk;
        if (/[.!?\u2026]$/.test(cur)) delay *= 1.8;
        else if (/[,;:]$/.test(cur)) delay *= 1.35;
        else if (cur.length > 10) delay *= 1.18;
        this._rsvpIdx += chunk;
        this.renderRsvpWord();
        this._rsvpTimer = setTimeout(step, delay);
      };
      this._rsvpTimer = setTimeout(step, 60000 / Math.max(150, this._rsvpWpm || 320));
    },

    jumpRsvpSentence(dir) {
      const words = this._rsvpWords || [];
      if (!words.length) return;
      const step = dir > 0 ? 12 : -12;
      this._rsvpIdx = Math.max(0, Math.min(words.length - 1, (this._rsvpIdx || 0) + step));
      this.renderRsvpWord();
    },

    closeRsvp() {
      this._rsvpPlaying = false;
      if (this._rsvpTimer) { clearTimeout(this._rsvpTimer); this._rsvpTimer = 0; }
      const ov = document.getElementById("rsvpOverlay");
      if (ov) ov.classList.add("hidden");
      const rBtn = document.getElementById("btnReaderRsvp");
      if (rBtn) rBtn.classList.remove("active");
      this.syncMobileToolsBar();
    },

    openTimerModal() {
      const app = window.STORM_APP;
      if (!app || !app.openModal) return;
      const minUnit = this.t("min_short");
      app.openModal(`<div class="modal-head"><h3>${app.esc(this.t("reader_timer"))}</h3></div>
        <div class="modal-body" style="gap:14px">
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px">
            ${[15, 25, 45, 60].map((m) => `<button class="btn-3d btn-primary" data-tmin="${m}" type="button">${m} ${app.esc(minUnit)}</button>`).join("")}
            <button class="btn-3d btn-ghost" data-tmin="0" type="button">${app.esc(this.t("timer_off"))}</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;justify-content:center">
            <input class="storm-input" id="mCustomTimer" type="number" min="1" max="240" value="30" style="width:96px;text-align:center"/>
            <span style="font-size:12.5px;color:var(--muted)">${app.esc(minUnit)}</span>
            <button class="btn-3d btn-sm btn-emerald" id="mCustomTimerGo" type="button">${app.esc(this.t("timer_start"))}</button>
          </div>
        </div>
        <div class="modal-foot"><button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${app.esc(this.t("close"))}</button></div>`, "modal-sm");
      document.getElementById("mCloseFoot").onclick = () => app.closeModal();
      document.querySelectorAll("[data-tmin]").forEach((btn) => {
        btn.onclick = () => {
          const mins = Number(btn.dataset.tmin || 0);
          this.startFocusTimer(mins);
          app.closeModal();
        };
      });
      document.getElementById("mCustomTimerGo").onclick = () => {
        const mins = Math.max(1, Math.min(240, Number(document.getElementById("mCustomTimer").value) || 30));
        this.startFocusTimer(mins);
        app.closeModal();
      };
    },

    startFocusTimer(mins) {
      if (this._focusInterval) { clearInterval(this._focusInterval); this._focusInterval = 0; }
      const pill = document.getElementById("readerTimerPill");
      if (!mins || mins <= 0) {
        if (pill) pill.classList.add("hidden");
        return;
      }
      this._focusRemainSec = mins * 60;
      const paint = () => {
        if (!pill) return;
        const m = Math.floor(this._focusRemainSec / 60);
        const s = this._focusRemainSec % 60;
        pill.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        pill.classList.remove("hidden");
      };
      paint();
      this._focusInterval = setInterval(() => {
        this._focusRemainSec -= 1;
        if (this._focusRemainSec <= 0) {
          clearInterval(this._focusInterval);
          this._focusInterval = 0;
          if (pill) pill.classList.add("hidden");
          window.__stormToast && window.__stormToast("success", this.t("timer_done"));
          return;
        }
        paint();
      }, 1000);
    },

    updateBottomBar(tab) {
      const prog = this.computeProgress(tab);
      const pct = Math.round(prog * 100);
      const scrub = document.getElementById("readerScrubber");
      if (scrub) { scrub.value = String(Math.round(prog * 1000)); window.stormSyncRange && window.stormSyncRange(scrub); }
      const tl = document.getElementById("readerTimeLeft");
      if (tl) {
        const wpm = Math.max(80, this.getSettings().reading_wpm || 220);
        const totalWords = tab.content.word_count || 0;
        if (totalWords > 0) {
          const remMin = Math.max(1, Math.round((totalWords * (1 - prog)) / wpm));
          tl.textContent = prog >= 0.995 ? "" : `~${remMin} ${this.t("time_left_min")}`;
        } else {
          tl.textContent = "";
        }
      }
      const chLbl = document.getElementById("readerChapterLabel");
      if (chLbl) {
        if (tab.content.mode === "pdf") chLbl.textContent = `${this.t("reader_page")} ${tab.pdfPage} ${this.t("reader_of")} ${tab.content.total_pages}`;
        else if (tab.content.mode === "djvu") chLbl.textContent = `${this.t("reader_page")} ${tab.djvuPage} ${this.t("reader_of")} ${tab.content.total_pages}`;
        else if (tab.content.mode === "comic") chLbl.textContent = `${this.t("reader_page")} ${tab.comicPage + 1} ${this.t("reader_of")} ${(tab.content.comic_pages || []).length}`;
        else {
          const ch = (tab.content.chapters || [])[tab.chapterIdx];
          chLbl.textContent = ch ? `${ch.title} (${tab.pageIdx + 1}/${tab.totalChPages})` : "";
        }
      }
      const pLbl = document.getElementById("readerProgressLabel");
      if (pLbl) pLbl.textContent = `${pct}%`;
    },

    toggleDrawer(mode) {
      const drawer = document.getElementById("readerDrawer");
      const reflowFix = () => {
        const t = this.getActive();
        if (t && t.content && t.content.mode === "reflow" && !this._autoScrollTempScroll && this.getSettings().layout_mode !== "scroll") {
          requestAnimationFrame(() => this.recalcColumns(t, this.getSettings().layout_mode === "spread" ? 2 : 1));
        }
      };
      const dbd = document.getElementById("readerDrawerBackdrop");
      if (!mode || this.drawerMode === mode) {
        this.drawerMode = null;
        drawer.classList.add("hidden");
        drawer.classList.remove("drawer-wide");
        if (dbd) dbd.classList.add("hidden");
        this.syncMobileToolsBar();
        reflowFix();
        return;
      }
      if (mode === "tools") {
        this.openReaderToolsModal();
        return;
      }
      this.drawerMode = mode;
      drawer.classList.remove("hidden");
      drawer.classList.toggle("drawer-wide", mode === "settings" || mode === "tts");
      if (dbd) dbd.classList.remove("hidden");
      if (mode === "settings") {
        const rs = this.getSettings();
        drawer.style.setProperty("--r-drawer-w", Math.max(360, Math.min(580, Number(rs.drawer_width || 460))) + "px");
        this.ensureFontsLoaded();
      }
      if (mode === "tts") {
        const rs = this.getSettings();
        drawer.style.setProperty("--r-drawer-w", Math.max(360, Math.min(580, Number(rs.drawer_width || 460))) + "px");
        this._ttsVoicesSig = null;
        if (window.STORM_TTS) {
          window.STORM_TTS.onUiUpdate = () => {
            if (this.drawerMode === "tts") this.updateTtsDrawerState();
          };
          window.STORM_TTS.refreshStatus();
        }
      }
      this.renderDrawer();
      this.syncMobileToolsBar();
      reflowFix();
    },

    syncMobileToolsBar() {
      const bar = document.getElementById("readerMobileBar");
      if (!bar) return;
      const rsvpOpen = !document.getElementById("rsvpOverlay").classList.contains("hidden");
      const asActive = Boolean(this.autoScrollRaf);
      bar.querySelectorAll("[data-mtool]").forEach((b) => {
        const m = b.dataset.mtool;
        const on = (m === "toc" && this.drawerMode === "toc")
          || (m === "tts" && this.drawerMode === "tts")
          || (m === "rsvp" && rsvpOpen)
          || (m === "autoscroll" && asActive)
          || (m === "tools" && ["bookmarks", "search", "settings"].includes(this.drawerMode || ""));
        b.classList.toggle("active", on);
      });
    },

    attachDrawerResize(drawer) {
      const h = drawer.querySelector(".drawer-resize-handle");
      if (!h) return;
      h.onmousedown = (ev) => {
        ev.preventDefault();
        const isRtl = document.documentElement.dir === "rtl";
        const startX = ev.clientX;
        const startW = drawer.getBoundingClientRect().width;
        let finalW = startW;
        const onMove = (mv) => {
          const dx = isRtl ? (mv.clientX - startX) : (startX - mv.clientX);
          finalW = Math.max(360, Math.min(580, startW + dx));
          drawer.style.setProperty("--r-drawer-w", Math.round(finalW) + "px");
        };
        const onUp = () => {
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
          this.patchReader({ drawer_width: Math.round(finalW) }, false, false);
          const tab = this.getActive();
          if (tab && tab.content && tab.content.mode === "reflow" && !this._autoScrollTempScroll && this.getSettings().layout_mode !== "scroll") {
            this.recalcColumns(tab, this.getSettings().layout_mode === "spread" ? 2 : 1);
          }
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      };
    },

    updateTtsDrawerState() {
      const eng = window.STORM_TTS;
      if (!eng) return;
      const sig = ((eng.status && eng.status.voices) || []).map((v) => v.id + (v.installed ? ":1" : ":0")).join(",");
      if (this.drawerMode === "tts" && this._ttsVoicesSig !== sig) {
        this._ttsVoicesSig = sig;
        this.renderDrawer();
        return;
      }
      if (eng.syncDucking) eng.syncDucking();
      const playBtn = document.getElementById("btnTtsPlay");
      if (playBtn) {
        playBtn.textContent = this.t(eng.playing && !eng.paused ? "tts_pause" : "tts_play");
      }
      const progWrap = document.getElementById("ttsDlWrap");
      const progFill = document.getElementById("ttsDlFill");
      const progTxt = document.getElementById("ttsDlTxt");
      if (progWrap && progFill && progTxt) {
        const dl = eng.downloadState || {};
        progWrap.classList.toggle("hidden", !dl.active);
        progFill.style.width = (dl.percent || 0) + "%";
        progTxt.textContent = `${this.t(dl.stage === "runtime" ? "tts_dl_runtime" : "tts_dl_voice")} ${dl.percent || 0}%`;
      }
      const curEl = document.getElementById("ttsNowPlaying");
      if (curEl) {
        const item = eng.queue && eng.queue[eng.currentIdx];
        if (item && eng.playing) {
          curEl.textContent = `${eng.currentIdx + 1}/${eng.queue.length} - ${item.display.slice(0, 120)}`;
          curEl.classList.remove("hidden");
        } else {
          curEl.classList.add("hidden");
        }
      }
    },

    renderDrawer() {
      const drawer = document.getElementById("readerDrawer");
      const tab = this.getActive();
      if (!tab) return;
      const rs = this.getSettings();
      drawer.classList.toggle("drawer-wide", this.drawerMode === "settings" || this.drawerMode === "tts");

      if (this.drawerMode === "toc") {
        const toc = tab.content.toc || [];
        drawer.innerHTML = `<div class="drawer-head-row"><h3>${this.esc(this.t("reader_toc"))}</h3><button class="storm-sq-btn storm-sq-sm storm-sq-close" id="btnCloseDrawer" type="button" aria-label="${this.esc(this.t("close"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button></div><div class="toc-list">${
          toc.length
            ? toc
                .map(
                  (e) => `<button class="toc-item ${e.chapter_index === tab.chapterIdx ? "active" : ""}" style="padding-left:${9 + (e.level || 0) * 14}px" data-ch="${e.chapter_index}" data-pg="${e.page || ""}">${this.esc(e.title)}</button>`
                )
                .join("")
            : `<div style="opacity:0.7;font-size:12px">-</div>`
        }</div>`;
        if (window.StormUniformIconGrid) {
          const rGrid = drawer.querySelector(".rtools-grid");
          if (rGrid) window.StormUniformIconGrid.observe(rGrid, { tileSelector: ".rtool-tile", labelSelector: ".rtool-label", maxLines: 3 });
        }
        const closeBtn = document.getElementById("btnCloseDrawer");
        if (closeBtn) closeBtn.onclick = () => this.toggleDrawer(null);
        drawer.querySelectorAll(".toc-item").forEach((b) => {
          b.addEventListener("click", () => {
            if (tab.content.mode === "pdf" && b.dataset.pg) {
              tab.pdfPage = Number(b.dataset.pg);
            } else {
              tab.chapterIdx = Number(b.dataset.ch);
              tab.pageIdx = 0;
            }
            this.renderActive();
          });
        });
      } else if (this.drawerMode === "bookmarks") {
        const anns = ((window.STORM_APP && window.STORM_APP.state.annotations) || []).filter((a) => a.book_id === tab.bookId);
        drawer.innerHTML = `<div class="drawer-head-row">
          <h3>${this.esc(this.t("reader_bookmarks"))}</h3>
          <div style="display:flex;gap:6px;align-items:center">
            <button class="btn-3d btn-sm btn-primary" id="btnDrawerAddBm" type="button">+</button>
            <button class="storm-sq-btn storm-sq-sm storm-sq-close" id="btnCloseDrawer" type="button" aria-label="${this.esc(this.t("close"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
          </div>
        </div>
        <div class="toc-list">${anns
          .map(
            (a) => `<div class="card" style="padding:10px;cursor:pointer" data-bm-ch="${a.chapter_index}" data-bm-pg="${a.page_number}">
              <div style="display:flex;justify-content:space-between;font-size:11px;opacity:0.75">
                <span>${this.esc(a.chapter_title || this.t("ch_short") + " " + (a.chapter_index + 1))}</span>
                <button class="col-act-btn danger" data-del-ann="${a.id}" type="button">x</button>
              </div>
              ${a.quote_text ? `<div style="font-size:12px;margin-top:4px;font-style:italic">${this.esc(a.quote_text.slice(0, 140))}</div>` : ""}
              ${a.note_text ? `<div style="font-size:11.5px;margin-top:4px;color:var(--accent)">${this.esc(a.note_text)}</div>` : ""}
            </div>`
          )
          .join("")}</div>`;
        const closeBtn = document.getElementById("btnCloseDrawer");
        if (closeBtn) closeBtn.onclick = () => this.toggleDrawer(null);
        const addBtn = document.getElementById("btnDrawerAddBm");
        if (addBtn) addBtn.onclick = () => this.addBookmark();
        drawer.querySelectorAll("[data-del-ann]").forEach((btn) => {
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            this.ipc("delete_annotation", { id: btn.dataset.delAnn });
          });
        });
        drawer.querySelectorAll("[data-bm-ch]").forEach((card) => {
          card.addEventListener("click", () => {
            if (tab.content.mode === "pdf") tab.pdfPage = Number(card.dataset.bmPg || 1);
            else if (tab.content.mode === "djvu") tab.djvuPage = Number(card.dataset.bmPg || 1);
            else if (tab.content.mode === "comic") {
              const total = (tab.content.comic_pages || []).length;
              tab.comicPage = Math.max(0, Math.min(Math.max(0, total - 1), Number(card.dataset.bmPg || 1) - 1));
            } else {
              tab.chapterIdx = Number(card.dataset.bmCh || 0);
              tab.pageIdx = Math.max(0, Number(card.dataset.bmPg || 1) - 1);
            }
            this.renderActive();
          });
        });
      } else if (this.drawerMode === "search") {
        drawer.innerHTML = `<div class="drawer-head-row"><h3>${this.esc(this.t("reader_search"))}</h3><button class="storm-sq-btn storm-sq-sm storm-sq-close" id="btnCloseDrawer" type="button" aria-label="${this.esc(this.t("close"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button></div>
          <div style="display:flex;gap:6px">
            <input class="storm-input" id="rSearchInp" style="flex:1" value="${this.esc(tab.searchQuery)}" placeholder="${this.esc(this.t("reader_search"))}..."/>
            <button class="btn-3d btn-sm btn-primary" id="rSearchGo" type="button">${this.esc(this.t("go_btn"))}</button>
          </div>
          <div class="toc-list" id="rSearchResults">${(tab.searchHits || [])
            .map(
              (h) => `<button class="toc-item" data-hit-ch="${h.chapter_index}">
                <strong>${this.esc(h.chapter_title)}</strong> (${h.total_in_chapter})
                <div style="font-size:11px;opacity:0.75;margin-top:2px">${this.esc(h.snippet)}</div>
              </button>`
            )
            .join("")}</div>`;
        const closeBtn = document.getElementById("btnCloseDrawer");
        if (closeBtn) closeBtn.onclick = () => this.toggleDrawer(null);
        const runSearch = async () => {
          const q = document.getElementById("rSearchInp").value.trim();
          tab.searchQuery = q;
          if (!q) return;
          const res = await fetch(`/api/book/${encodeURIComponent(tab.bookId)}/search?q=${encodeURIComponent(q)}`);
          tab.searchHits = await res.json();
          this.renderDrawer();
        };
        document.getElementById("rSearchGo").onclick = runSearch;
        document.getElementById("rSearchInp").addEventListener("keydown", (e) => {
          if (e.key === "Enter") runSearch();
        });
        drawer.querySelectorAll("[data-hit-ch]").forEach((b) => {
          b.addEventListener("click", () => {
            const rawIdx = Number(b.dataset.hitCh);
            const map = tab.content && tab.content._rawToNormalizedIdx;
            tab.chapterIdx = (Array.isArray(map) && map[rawIdx] != null) ? map[rawIdx] : rawIdx;
            tab.pageIdx = 0;
            this.renderActive();
          });
        });
      } else if (this.drawerMode === "tts") {
        const eng = window.STORM_TTS;
        const engine = rs.tts_engine || "neural";
        const nVoices = (eng && eng.status && eng.status.voices) || [];
        const langs = Array.from(new Set(nVoices.map((v) => v.lang))).sort();
        const filtVoices = this.ttsLangFilter === "all" ? nVoices : nVoices.filter((v) => v.lang === this.ttsLangFilter);
        const curNV = eng ? eng.activeVoiceId() : (rs.tts_neural_voice || "");
        const curVoiceObj = nVoices.find((v) => v.id === curNV) || filtVoices[0] || null;
        const sysVoices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
        const dict = Array.isArray(rs.tts_dictionary) ? rs.tts_dictionary : [];
        const dl = (eng && eng.downloadState) || {};
        const curRate = Number(rs.tts_rate || 1.0);
        const curPitch = Number(rs.tts_pitch || 1.0);
        const curVol = Math.round(Number(rs.tts_volume ?? 1.0) * 100);
        const curExpr = Math.round(Number(rs.tts_expressiveness ?? 0.72) * 100);
        const curCad = Math.round(Number(rs.tts_cadence_var ?? 0.80) * 100);
        const curSp = Number(rs.tts_sentence_pause_ms ?? 340);
        const curPp = Number(rs.tts_paragraph_pause_ms ?? 680);

        drawer.innerHTML = `<div class="drawer-resize-handle"></div>
          <div class="drawer-head-row">
            <h3>${this.esc(this.t("reader_tts"))}</h3>
            <button class="storm-sq-btn storm-sq-sm storm-sq-close" id="btnCloseDrawer" type="button" aria-label="${this.esc(this.t("close"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
          </div>
          <div class="seg-row">
            <button class="chip ${engine === "neural" ? "active" : ""}" data-tts-eng="neural" type="button">${this.esc(this.t("tts_engine_neural"))}</button>
            <button class="chip ${engine === "system" ? "active" : ""}" data-tts-eng="system" type="button">${this.esc(this.t("tts_engine_system"))}</button>
          </div>

          ${engine === "neural" ? `
            <div class="r-grid-2">
              <div class="setting-row"><label>${this.esc(this.t("tts_lang_filter"))}</label>
                <select class="storm-select" id="ttsLangSel" data-ss-title="${this.esc(this.t("tts_lang_filter"))}" style="height:32px">
                  <option value="all">${this.esc(this.t("filter_all"))}</option>
                  ${langs.map((lg) => `<option value="${lg}" ${this.ttsLangFilter === lg ? "selected" : ""}>${lg.toUpperCase()}</option>`).join("")}
                </select>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("tts_voice"))}</label>
                <select class="storm-select" id="ttsNeuralSel" data-ss-title="${this.esc(this.t("tts_voice"))}" style="height:32px">
                  ${filtVoices.map((v) => `<option value="${this.esc(v.id)}" ${v.id === curNV ? "selected" : ""}>${this.esc(v.name)} (${v.lang.toUpperCase()}${v.multi_emotion ? " - 8E" : ""})${v.installed ? " *" : ""}</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="tts-voice-actions">
              ${curVoiceObj && curVoiceObj.installed
                ? `<span class="pub-chip ok">${this.esc(this.t("tts_installed"))}</span>
                   <button class="btn-3d btn-sm btn-ghost" id="btnTtsPreview" type="button">${this.esc(this.t("tts_preview"))}</button>
                   <button class="btn-3d btn-sm btn-danger" id="btnTtsDelVoice" type="button">${this.esc(this.t("delete"))}</button>`
                : `<button class="btn-3d btn-sm btn-emerald" id="btnTtsDownload" type="button">${this.esc(this.t("tts_download"))} (${curVoiceObj ? curVoiceObj.size_mb : 60} ${this.esc(this.t("unit_mb"))})</button>
                   <button class="btn-3d btn-sm btn-ghost" id="btnTtsPreview" type="button">${this.esc(this.t("tts_preview"))}</button>`}
            </div>
            <div class="tts-dl-wrap ${dl.active ? "" : "hidden"}" id="ttsDlWrap">
              <div id="ttsDlTxt" style="font-size:11.5px;margin-bottom:4px">${this.esc(this.t(dl.stage === "runtime" ? "tts_dl_runtime" : "tts_dl_voice"))} ${dl.percent || 0}%</div>
              <div class="progress-track"><div class="progress-fill" id="ttsDlFill" style="width:${dl.percent || 0}%"></div></div>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_dialogue_voice"))}</label>
              <select class="storm-select" id="ttsDlgSel" data-ss-title="${this.esc(this.t("tts_dialogue_voice"))}" style="height:32px">
                <option value="">${this.esc(this.t("tts_same_voice"))}</option>
                ${nVoices.filter((v) => v.installed).map((v) => `<option value="${this.esc(v.id)}" ${rs.tts_dialogue_voice === v.id ? "selected" : ""}>${this.esc(v.name)} (${v.lang.toUpperCase()})</option>`).join("")}
              </select>
            </div>
          ` : `
            <div class="setting-row"><label>${this.esc(this.t("tts_voice"))}</label>
              <select class="storm-select" id="ttsVoice" data-ss-title="${this.esc(this.t("tts_voice"))}">${sysVoices.map((v) => `<option value="${this.esc(v.name)}" ${rs.tts_voice === v.name ? "selected" : ""}>${this.esc(v.name)} (${v.lang})</option>`).join("")}</select>
            </div>
          `}

          <div class="setting-row"><label>${this.esc(this.t("tts_emotion_label"))}</label>
            <div class="chip-strip">
              ${["auto", "audiobook", "expressive", "calm", "neutral"].map((em) => `<button class="chip ${(rs.tts_emotion_style || "auto") === em ? "active" : ""}" data-tts-emo="${em}" type="button">${this.esc(this.t("tts_emo_" + em))}</button>`).join("")}
            </div>
          </div>

          <div class="tts-transport">
            <button class="btn-3d btn-sm btn-ghost" id="btnTtsPrevP" type="button" title="${this.esc(this.t("tts_prev_para"))}">&lt;&lt;</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnTtsPrevS" type="button" title="${this.esc(this.t("tts_prev_sent"))}">&lt;</button>
            <button class="btn-3d btn-primary" id="btnTtsPlay" type="button" style="flex:1">${this.esc(this.t(eng && eng.playing && !eng.paused ? "tts_pause" : "tts_play"))}</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnTtsNextS" type="button" title="${this.esc(this.t("tts_next_sent"))}">&gt;</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnTtsNextP" type="button" title="${this.esc(this.t("tts_next_para"))}">&gt;&gt;</button>
            <button class="btn-3d btn-sm btn-danger" id="btnTtsStop" type="button">${this.esc(this.t("tts_stop"))}</button>
          </div>
          <div class="tts-now-playing ${eng && eng.playing ? "" : "hidden"}" id="ttsNowPlaying"></div>

          <div class="r-grid-2">
            <div class="setting-row"><label>${this.esc(this.t("tts_rate"))}: <span id="lblTtsRate">${curRate.toFixed(2)}x</span></label>
              <input class="st-range" type="range" id="ttsRate" min="0.5" max="2.2" step="0.05" value="${curRate}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_pitch"))}: <span id="lblTtsPitch">${Math.round((curPitch - 1) * 100)}%</span></label>
              <input class="st-range" type="range" id="ttsPitch" min="0.8" max="1.2" step="0.02" value="${curPitch}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_volume"))}: <span id="lblTtsVol">${curVol}%</span></label>
              <input class="st-range" type="range" id="ttsVol" min="0.1" max="1.0" step="0.05" value="${(rs.tts_volume ?? 1.0)}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_expressiveness"))}: <span id="lblTtsExpr">${curExpr}%</span></label>
              <input class="st-range" type="range" id="ttsExpr" min="0.1" max="1.2" step="0.05" value="${(rs.tts_expressiveness ?? 0.72)}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_cadence"))}: <span id="lblTtsCad">${curCad}%</span></label>
              <input class="st-range" type="range" id="ttsCad" min="0.1" max="1.2" step="0.05" value="${(rs.tts_cadence_var ?? 0.80)}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_eq_label"))}</label>
              <select class="storm-select" id="ttsEq" data-ss-title="${this.esc(this.t("tts_eq_label"))}" style="height:30px">
                ${["audiobook", "warm", "clear", "night", "flat"].map((q) => `<option value="${q}" ${(rs.tts_eq_preset || "audiobook") === q ? "selected" : ""}>${this.esc(this.t("tts_eq_" + q))}</option>`).join("")}
              </select>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_sent_pause"))}: <span id="lblTtsSp">${curSp}</span> ${this.esc(this.t("unit_ms"))}</label>
              <input class="st-range" type="range" id="ttsSp" min="80" max="1200" step="20" value="${curSp}"/>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("tts_para_pause"))}: <span id="lblTtsPp">${curPp}</span> ${this.esc(this.t("unit_ms"))}</label>
              <input class="st-range" type="range" id="ttsPp" min="150" max="2000" step="30" value="${curPp}"/>
            </div>
          </div>

          <div class="setting-row-inline"><span>${this.esc(this.t("tts_sleep_label"))}</span>
            <select class="storm-select" id="ttsSleepSel" data-ss-title="${this.esc(this.t("tts_sleep_label"))}" style="height:30px">
              <option value="0">${this.esc(this.t("timer_off"))}</option>
              <option value="15">15 ${this.esc(this.t("min_short"))}</option>
              <option value="30">30 ${this.esc(this.t("min_short"))}</option>
              <option value="45">45 ${this.esc(this.t("min_short"))}</option>
              <option value="60">60 ${this.esc(this.t("min_short"))}</option>
              <option value="chapter">${this.esc(this.t("tts_sleep_chapter"))}</option>
            </select>
          </div>

          <div class="r-check-grid">
            <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="ttsYo" ${rs.tts_restore_yo !== false ? "checked" : ""}/> ${this.esc(this.t("tts_opt_yo"))}</label></div>
            <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="ttsStress" ${rs.tts_auto_stress !== false ? "checked" : ""}/> ${this.esc(this.t("tts_opt_stress"))}</label></div>
            <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="ttsFollow" ${rs.tts_auto_follow !== false ? "checked" : ""}/> ${this.esc(this.t("tts_opt_follow"))}</label></div>
            <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="ttsAutoCh" ${rs.tts_auto_next_chapter !== false ? "checked" : ""}/> ${this.esc(this.t("tts_opt_autoch"))}</label></div>
          </div>

          <div class="tts-dict-box">
            <button class="btn-3d btn-sm btn-ghost full-width" id="btnToggleDict" type="button" style="justify-content:space-between">
              <span>${this.esc(this.t("tts_dict_title"))} (${dict.length})</span>
              <span>${this.ttsDictOpen ? "-" : "+"}</span>
            </button>
            ${this.ttsDictOpen ? `
              <div class="tts-dict-body">
                <div style="font-size:11px;color:var(--muted)">${this.esc(this.t("tts_dict_hint"))}</div>
                <div class="tts-dict-add">
                  <input class="storm-input" id="ttsDictFrom" style="height:30px;flex:1" placeholder="${this.esc(this.t("tts_dict_from"))}"/>
                  <input class="storm-input" id="ttsDictTo" style="height:30px;flex:1" placeholder="${this.esc(this.t("tts_dict_to"))}"/>
                  <button class="storm-sq-btn storm-sq-sm storm-sq-add" id="btnTtsDictAdd" type="button" aria-label="${this.esc(this.t("add_btn"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/><path d="M12 8v8M8 12h8" stroke="var(--ico-cyan)"/></svg></button>
                </div>
                <div class="tts-dict-list">
                  ${dict.map((e, idx) => `<div class="tts-dict-row"><span>${this.esc(e.from)} -&gt; <strong>${this.esc(e.to)}</strong></span><button class="storm-sq-btn storm-sq-xs storm-sq-close" data-del-dict="${idx}" type="button" aria-label="${this.esc(this.t("delete"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button></div>`).join("")}
                </div>
              </div>
            ` : ""}
          </div>`;

        this.attachDrawerResize(drawer);
        const closeBtn = document.getElementById("btnCloseDrawer");
        if (closeBtn) closeBtn.onclick = () => this.toggleDrawer(null);
        drawer.querySelectorAll("[data-tts-eng]").forEach((b) => {
          b.onclick = () => this.patchReader({ tts_engine: b.dataset.ttsEng }, false, true);
        });
        const lSel = document.getElementById("ttsLangSel");
        if (lSel) lSel.onchange = (e) => { this.ttsLangFilter = e.target.value; this.renderDrawer(); };
        const nSel = document.getElementById("ttsNeuralSel");
        if (nSel) nSel.onchange = (e) => this.patchReader({ tts_neural_voice: e.target.value }, false, true);
        const dSel = document.getElementById("ttsDlgSel");
        if (dSel) dSel.onchange = (e) => this.patchReader({ tts_dialogue_voice: e.target.value }, false, false);
        const vSel = document.getElementById("ttsVoice");
        if (vSel) vSel.onchange = (e) => this.patchReader({ tts_voice: e.target.value }, false, false);
        const dlBtn = document.getElementById("btnTtsDownload");
        if (dlBtn && curVoiceObj) {
          dlBtn.onclick = () => {
            if (window.STORM_TTS) {
              window.STORM_TTS.downloadState = { active: true, voiceId: curVoiceObj.id, stage: "runtime", percent: 2, error: "" };
              this.updateTtsDrawerState();
            }
            this.ipc("tts_download_voice", { voice_id: curVoiceObj.id });
          };
        }
        const delV = document.getElementById("btnTtsDelVoice");
        if (delV && curVoiceObj) delV.onclick = () => this.ipc("tts_delete_voice", { voice_id: curVoiceObj.id });
        const prevV = document.getElementById("btnTtsPreview");
        if (prevV) prevV.onclick = () => window.STORM_TTS && window.STORM_TTS.previewVoice(curNV);
        drawer.querySelectorAll("[data-tts-emo]").forEach((b) => {
          b.onclick = () => this.patchReader({ tts_emotion_style: b.dataset.ttsEmo }, false, true);
        });
        document.getElementById("btnTtsPlay").onclick = () => window.STORM_TTS && window.STORM_TTS.togglePlayPause();
        document.getElementById("btnTtsStop").onclick = () => this.stopTts();
        document.getElementById("btnTtsPrevS").onclick = () => window.STORM_TTS && window.STORM_TTS.jumpSentence(-1);
        document.getElementById("btnTtsNextS").onclick = () => window.STORM_TTS && window.STORM_TTS.jumpSentence(1);
        document.getElementById("btnTtsPrevP").onclick = () => window.STORM_TTS && window.STORM_TTS.jumpParagraph(-1);
        document.getElementById("btnTtsNextP").onclick = () => window.STORM_TTS && window.STORM_TTS.jumpParagraph(1);

        const bindSlider = (id, key, lblId, fmt) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.oninput = (e) => {
            const val = Number(e.target.value);
            const lbl = document.getElementById(lblId);
            if (lbl) lbl.textContent = fmt(val);
            this.patchReader({ [key]: val }, false, false);
            if (window.STORM_TTS) window.STORM_TTS.applyEqAndVolume();
          };
        };
        bindSlider("ttsRate", "tts_rate", "lblTtsRate", (v) => v.toFixed(2) + "x");
        bindSlider("ttsPitch", "tts_pitch", "lblTtsPitch", (v) => Math.round((v - 1) * 100) + "%");
        bindSlider("ttsVol", "tts_volume", "lblTtsVol", (v) => Math.round(v * 100) + "%");
        bindSlider("ttsExpr", "tts_expressiveness", "lblTtsExpr", (v) => Math.round(v * 100) + "%");
        bindSlider("ttsCad", "tts_cadence_var", "lblTtsCad", (v) => Math.round(v * 100) + "%");
        bindSlider("ttsSp", "tts_sentence_pause_ms", "lblTtsSp", (v) => String(Math.round(v)));
        bindSlider("ttsPp", "tts_paragraph_pause_ms", "lblTtsPp", (v) => String(Math.round(v)));

        document.getElementById("ttsEq").onchange = (e) => {
          this.patchReader({ tts_eq_preset: e.target.value }, false, false);
          if (window.STORM_TTS) window.STORM_TTS.applyEqAndVolume();
        };
        document.getElementById("ttsSleepSel").onchange = (e) => window.STORM_TTS && window.STORM_TTS.setSleepMode(e.target.value);
        document.getElementById("ttsYo").onchange = (e) => this.patchReader({ tts_restore_yo: e.target.checked }, false, false);
        document.getElementById("ttsStress").onchange = (e) => this.patchReader({ tts_auto_stress: e.target.checked }, false, false);
        document.getElementById("ttsFollow").onchange = (e) => this.patchReader({ tts_auto_follow: e.target.checked }, false, false);
        document.getElementById("ttsAutoCh").onchange = (e) => this.patchReader({ tts_auto_next_chapter: e.target.checked }, false, false);

        document.getElementById("btnToggleDict").onclick = () => { this.ttsDictOpen = !this.ttsDictOpen; this.renderDrawer(); };
        const addDictBtn = document.getElementById("btnTtsDictAdd");
        if (addDictBtn) {
          addDictBtn.onclick = () => {
            const from = document.getElementById("ttsDictFrom").value.trim();
            const to = document.getElementById("ttsDictTo").value.trim();
            if (!from || !to) return;
            const next = dict.concat([{ from, to }]);
            this.patchReader({ tts_dictionary: next }, false, true);
          };
        }
        drawer.querySelectorAll("[data-del-dict]").forEach((btn) => {
          btn.onclick = () => {
            const idx = Number(btn.dataset.delDict);
            const next = dict.filter((_, i) => i !== idx);
            this.patchReader({ tts_dictionary: next }, false, true);
          };
        });
        this.updateTtsDrawerState();
      } else if (this.drawerMode === "settings") {
        const sub = this.settingsSubTab || "appearance";
        const presets = [
          { id: "classic", patch: { paper_theme: "sync", font_family: "georgia", font_size: 18, line_height: 1.65, margin_x: 8, text_align: "justify", first_line_indent: 1.5, drop_caps: false, bionic_reading: false } },
          { id: "paper", patch: { paper_theme: "sepia", font_family: "palatino", font_size: 19, line_height: 1.72, margin_x: 10, warmth: 0.12, text_align: "justify", first_line_indent: 1.5 } },
          { id: "night", patch: { paper_theme: "oled", font_family: "inter", font_size: 18, line_height: 1.68, brightness: 0.78, warmth: 0.18, contrast: 0.96 } },
          { id: "focus", patch: { paper_theme: "twilight", font_family: "literata", font_size: 19, line_height: 1.75, max_line_width: 720, bionic_reading: true, reading_ruler: true, focus_dim: true } },
          { id: "large", patch: { paper_theme: "day", font_family: "verdana", font_size: 26, font_weight: 500, line_height: 1.80, margin_x: 5, letter_spacing: 0.4, text_align: "left" } },
        ];

        let tabHtml = "";
        if (sub === "appearance") {
          tabHtml = `
            <div class="setting-row"><label>${this.esc(this.t("rs_presets"))}</label>
              <div class="chip-strip">
                ${presets.map((p) => `<button class="chip" data-preset="${p.id}" type="button">${this.esc(this.t("rs_preset_" + p.id))}</button>`).join("")}
                <button class="chip" id="btnRsReset" type="button">${this.esc(this.t("rs_reset"))}</button>
              </div>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("reader_paper"))}</label>
              <div class="paper-swatch-row">
                ${["sync", "day", "sepia", "cream", "twilight", "oled"]
                  .map((p) => `<button class="paper-pill pp-${p} ${(rs.paper_theme || "sync") === p ? "active" : ""}" data-paper="${p}" type="button">${this.esc(this.t("paper_" + p))}</button>`)
                  .join("")}
              </div>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("reader_paper_textures"))}</label>
              <div class="paper-tex-grid">
                ${["newspaper", "magazine", "parchment", "vintage", "sage", "slate", "crumpled_newspaper", "crumpled_book", "crumpled_magazine"]
                  .map((p) => `<button class="paper-tex-tile pt-${p} ${(rs.paper_theme || "sync") === p ? "active" : ""}" data-paper="${p}" type="button">
                    <span class="pt-sample">Aa</span>
                    <span class="pt-label">${this.esc(this.t("paper_" + p))}</span>
                  </button>`)
                  .join("")}
              </div>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("rs_paper_effects"))}</label>
              <div class="r-grid-2">
                <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsTornEdges" ${rs.paper_torn_edges ? "checked" : ""}/> ${this.esc(this.t("rs_torn_edges"))}</label></div>
                <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsMarginNotes" ${rs.paper_margin_notes ? "checked" : ""}/> ${this.esc(this.t("rs_margin_notes"))}</label></div>
              </div>
            </div>
            <div class="setting-row"><label>${this.esc(this.t("reader_layout"))}</label>
              <div class="seg-row-3">
                ${["paginated", "spread", "scroll"]
                  .map((m) => `<button class="chip ${(rs.layout_mode || "paginated") === m ? "active" : ""}" data-layout="${m}" type="button">${this.esc(this.t("layout_" + m))}</button>`)
                  .join("")}
              </div>
            </div>
            <div class="r-grid-2">
              <div class="setting-row"><label>${this.esc(this.t("reader_brightness"))}: <span id="lblRsBright">${Math.round((rs.brightness ?? 1) * 100)}%</span></label>
                <input class="st-range" type="range" id="rsBright" min="0.35" max="1.25" step="0.05" value="${rs.brightness ?? 1}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_warmth"))}: <span id="lblRsWarm">${Math.round((rs.warmth || 0) * 100)}%</span></label>
                <input class="st-range" type="range" id="rsWarm" min="0" max="0.45" step="0.03" value="${rs.warmth || 0}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("rs_contrast"))}: <span id="lblRsContrast">${Math.round((rs.contrast ?? 1) * 100)}%</span></label>
                <input class="st-range" type="range" id="rsContrast" min="0.7" max="1.35" step="0.05" value="${rs.contrast ?? 1}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("rs_max_width"))}: <span id="lblRsMaxW">${Number(rs.max_line_width || 0) > 0 ? rs.max_line_width + "px" : this.t("rs_auto")}</span></label>
                <input class="st-range" type="range" id="rsMaxW" min="0" max="1400" step="40" value="${rs.max_line_width || 0}"/>
              </div>
            </div>
            ${tab.content.mode === "pdf" || tab.content.mode === "djvu" ? `
              <div class="r-grid-2">
                <div class="setting-row"><label>${this.esc(this.t("reader_zoom"))}: <span id="lblRsPdfZoom">${Math.round((rs.pdf_zoom || 1) * 100)}%</span></label>
                  <input class="st-range" type="range" id="rsPdfZoom" min="0.6" max="2.4" step="0.1" value="${rs.pdf_zoom || 1}"/>
                </div>
                <div class="hv-switch-card" style="align-self:end"><label class="pub-check"><input type="checkbox" id="rsAutoCrop" ${rs.pdf_auto_crop ? "checked" : ""}/> ${this.esc(this.t("reader_autocrop"))}</label></div>
              </div>
            ` : ""}
            ${tab.content.mode === "comic" ? `
              <div class="r-grid-2">
                <div class="setting-row"><label>${this.esc(this.t("reader_comic_dir"))}</label>
                  <select class="storm-select" id="rsComicDir" style="height:32px">
                    <option value="ltr" ${rs.comic_direction === "ltr" ? "selected" : ""}>${this.esc(this.t("comic_ltr"))}</option>
                    <option value="rtl" ${rs.comic_direction === "rtl" ? "selected" : ""}>${this.esc(this.t("comic_rtl"))}</option>
                  </select>
                </div>
                <div class="setting-row"><label>${this.esc(this.t("reader_comic_fit"))}</label>
                  <select class="storm-select" id="rsComicFit" style="height:32px">
                    <option value="page" ${rs.comic_fit === "page" ? "selected" : ""}>${this.esc(this.t("comic_fit_page"))}</option>
                    <option value="width" ${rs.comic_fit === "width" ? "selected" : ""}>${this.esc(this.t("comic_fit_width"))}</option>
                    <option value="webtoon" ${rs.comic_fit === "webtoon" ? "selected" : ""}>${this.esc(this.t("comic_fit_webtoon"))}</option>
                  </select>
                </div>
              </div>
            ` : ""}`;
        } else if (sub === "typography") {
          const curated = window.STORM_READER_FONTS || [];
          const customItems = (this.customFonts || []).map((cf) => ({ id: "custom:" + cf.family, label: cf.family, group: this.t("rs_fonts_custom"), css: this.resolveFontCss("custom:" + cf.family) }));
          const sysItems = (this.systemFonts || []).map((name) => ({ id: "sys:" + name, label: name, group: this.t("rs_fonts_system"), css: this.resolveFontCss("sys:" + name) }));
          const q = (this.fontSearch || "").trim().toLowerCase();
          const curItems = curated.map((f) => ({ id: f.id, label: f.label, group: this.t("rs_fonts_curated"), css: f.css }));
          const allFonts = [...customItems, ...curItems, ...sysItems].filter((f) => !q || f.label.toLowerCase().includes(q));
          const shownFonts = q ? allFonts.slice(0, 120) : allFonts.slice(0, 80);

          tabHtml = `
            <div class="setting-row">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <label>${this.esc(this.t("reader_font"))} (${curated.length + sysItems.length + customItems.length})</label>
                <button class="btn-3d btn-sm btn-ghost" id="btnImportFont" type="button">+ ${this.esc(this.t("rs_import_font"))}</button>
              </div>
              <input class="storm-input" id="rsFontSearch" style="height:32px" value="${this.esc(this.fontSearch)}" placeholder="${this.esc(this.t("rs_font_search"))}"/>
              <div class="font-picker-grid">
                ${shownFonts.map((f) => `<button class="font-tile ${rs.font_family === f.id ? "active" : ""}" data-font-id="${this.esc(f.id)}" type="button" style="font-family:${this.esc(f.css)}">
                  <span class="ft-sample">Aa Яя</span>
                  <span class="ft-name">${this.esc(f.label)}</span>
                </button>`).join("")}
              </div>
            </div>
            <div class="setting-row">
              <label>${this.esc(this.t("reader_font_size"))}: <span id="lblRsSize">${rs.font_size || 18}px</span></label>
              <div style="display:flex;align-items:center;gap:8px">
                <button class="btn-3d btn-sm btn-ghost" id="btnSizeMinus" type="button">A-</button>
                <input class="st-range" type="range" id="rsSize" min="12" max="44" step="1" value="${rs.font_size || 18}" style="flex:1"/>
                <button class="btn-3d btn-sm btn-ghost" id="btnSizePlus" type="button">A+</button>
              </div>
            </div>
            <div class="r-grid-2">
              <div class="setting-row"><label>${this.esc(this.t("rs_font_weight"))}: <span id="lblRsWeight">${rs.font_weight || 400}</span></label>
                <input class="st-range" type="range" id="rsWeight" min="300" max="700" step="100" value="${rs.font_weight || 400}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_line_height"))}: <span id="lblRsLh">${rs.line_height || 1.65}</span></label>
                <input class="st-range" type="range" id="rsLh" min="1.1" max="2.5" step="0.05" value="${rs.line_height || 1.65}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_margins"))}: <span id="lblRsMargin">${rs.margin_x ?? 8}vw</span></label>
                <input class="st-range" type="range" id="rsMargin" min="2" max="24" step="1" value="${rs.margin_x ?? 8}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_indent"))}: <span id="lblRsIndent">${rs.first_line_indent ?? 1.5}em</span></label>
                <input class="st-range" type="range" id="rsIndent" min="0" max="3.5" step="0.25" value="${rs.first_line_indent ?? 1.5}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_p_gap"))}: <span id="lblRsPGap">${rs.paragraph_spacing ?? 0.65}em</span></label>
                <input class="st-range" type="range" id="rsPGap" min="0" max="2.0" step="0.05" value="${rs.paragraph_spacing ?? 0.65}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_letter_spacing"))}: <span id="lblRsLs">${rs.letter_spacing ?? 0}px</span></label>
                <input class="st-range" type="range" id="rsLs" min="-0.5" max="3.5" step="0.1" value="${rs.letter_spacing ?? 0}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("rs_word_spacing"))}: <span id="lblRsWs">${rs.word_spacing ?? 0}px</span></label>
                <input class="st-range" type="range" id="rsWs" min="0" max="10" step="0.5" value="${rs.word_spacing ?? 0}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("reader_align"))}</label>
                <select class="storm-select" id="rsAlign" style="height:30px">
                  <option value="justify" ${rs.text_align === "justify" ? "selected" : ""}>${this.esc(this.t("align_justify"))}</option>
                  <option value="left" ${rs.text_align === "left" ? "selected" : ""}>${this.esc(this.t("align_left"))}</option>
                  <option value="right" ${rs.text_align === "right" ? "selected" : ""}>${this.esc(this.t("align_right"))}</option>
                  <option value="center" ${rs.text_align === "center" ? "selected" : ""}>${this.esc(this.t("align_center"))}</option>
                </select>
              </div>
            </div>`;
        } else {
          tabHtml = `
            <div class="r-check-grid">
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsHyphens" ${rs.hyphens !== false ? "checked" : ""}/> ${this.esc(this.t("reader_hyphens"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsDropCaps" ${rs.drop_caps ? "checked" : ""}/> ${this.esc(this.t("rs_drop_caps"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsBionic" ${rs.bionic_reading ? "checked" : ""}/> ${this.esc(this.t("reader_bionic"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsRuler" ${rs.reading_ruler ? "checked" : ""}/> ${this.esc(this.t("reader_ruler"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsFocusDim" ${rs.focus_dim ? "checked" : ""}/> ${this.esc(this.t("rs_focus_dim"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsHeaderFooter" ${rs.show_header_footer !== false ? "checked" : ""}/> ${this.esc(this.t("rs_show_bar"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsShowClock" ${rs.show_clock !== false ? "checked" : ""}/> ${this.esc(this.t("rs_show_clock"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsPageAnim" ${rs.page_anim !== false ? "checked" : ""}/> ${this.esc(this.t("rs_page_anim"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsKeepScreen" ${rs.keep_screen_on !== false ? "checked" : ""}/> ${this.esc(this.t("mobile_keep_screen_on"))}</label></div>
              <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="rsVolKeys" ${rs.volume_keys_turn !== false ? "checked" : ""}/> ${this.esc(this.t("mobile_volume_keys"))}</label></div>
            </div>
            <div class="r-grid-2">
              <div class="setting-row"><label>${this.esc(this.t("rs_ruler_height"))}: <span id="lblRsRulerH">${rs.ruler_height || 42}px</span></label>
                <input class="st-range" type="range" id="rsRulerH" min="24" max="120" step="2" value="${rs.ruler_height || 42}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("rs_autoscroll_speed"))}: <span id="lblRsAs">${rs.autoscroll_speed || 40} ${this.esc(this.t("unit_px_s"))}</span></label>
                <input class="st-range" type="range" id="rsAsSpeed" min="10" max="220" step="5" value="${rs.autoscroll_speed || 40}"/>
              </div>
              <div class="setting-row"><label>${this.esc(this.t("rsvp_wpm"))}: <span id="lblRsWpm">${rs.reading_wpm || 220}</span></label>
                <input class="st-range" type="range" id="rsWpm" min="120" max="900" step="10" value="${rs.reading_wpm || 220}"/>
              </div>
            </div>`;
        }

        drawer.innerHTML = `<div class="drawer-resize-handle"></div>
          <div class="drawer-head-row">
            <h3>${this.esc(this.t("reader_settings"))}</h3>
            <button class="storm-sq-btn storm-sq-sm storm-sq-close" id="btnCloseDrawer" type="button" aria-label="${this.esc(this.t("close"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
          </div>
          <div class="drawer-tabs">
            ${["appearance", "typography", "comfort"].map((st) => `<button class="modal-tab ${sub === st ? "active" : ""}" data-rsub="${st}" type="button">${this.esc(this.t("rs_tab_" + st))}</button>`).join("")}
          </div>
          <div class="drawer-body">${tabHtml}</div>`;

        this.attachDrawerResize(drawer);
        const closeBtn = document.getElementById("btnCloseDrawer");
        if (closeBtn) closeBtn.onclick = () => this.toggleDrawer(null);
        drawer.querySelectorAll("[data-rsub]").forEach((b) => {
          b.onclick = () => { this.settingsSubTab = b.dataset.rsub; this.renderDrawer(); };
        });

        const bindRsSlider = (id, key, lblId, fmt, rerender) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.oninput = (e) => {
            const val = Number(e.target.value);
            const lbl = document.getElementById(lblId);
            if (lbl) lbl.textContent = fmt(val);
            this.patchReader({ [key]: val }, rerender, false);
          };
        };

        if (sub === "appearance") {
          drawer.querySelectorAll("[data-preset]").forEach((b) => {
            b.onclick = () => {
              const p = presets.find((x) => x.id === b.dataset.preset);
              if (p) this.patchReader(p.patch, true, true);
            };
          });
          const rst = document.getElementById("btnRsReset");
          if (rst) rst.onclick = () => this.patchReader({
            paper_theme: "sync", layout_mode: "paginated", font_family: "georgia", font_size: 18, font_weight: 400,
            line_height: 1.65, paragraph_spacing: 0.65, first_line_indent: 1.5, margin_x: 8, text_align: "justify",
            letter_spacing: 0, word_spacing: 0, max_line_width: 0, brightness: 1.0, warmth: 0, contrast: 1.0,
            hyphens: true, drop_caps: false, bionic_reading: false, reading_ruler: false, ruler_height: 42, focus_dim: false,
            paper_torn_edges: false, paper_margin_notes: false, page_anim: true, show_header_footer: true,
            show_clock: true, keep_screen_on: true, volume_keys_turn: true, autoscroll_speed: 35,
            reading_wpm: 220, pdf_auto_crop: false, pdf_zoom: 1.0, comic_direction: "ltr", comic_fit: "page",
          }, true, true);
          drawer.querySelectorAll("[data-paper]").forEach((b) => (b.onclick = () => {
            const p = b.dataset.paper;
            const patch = { paper_theme: p };
            if (p.startsWith("crumpled_") && !this._userTouchedEffects) {
              patch.paper_torn_edges = true;
              patch.paper_margin_notes = true;
            }
            this.patchReader(patch, false, true);
          }));
          const te = document.getElementById("rsTornEdges");
          if (te) te.onchange = (e) => { this._userTouchedEffects = true; this.patchReader({ paper_torn_edges: e.target.checked }, false, false); };
          const mn = document.getElementById("rsMarginNotes");
          if (mn) mn.onchange = (e) => { this._userTouchedEffects = true; this.patchReader({ paper_margin_notes: e.target.checked }, false, false); };
          drawer.querySelectorAll("[data-layout]").forEach((b) => (b.onclick = () => {
            this._autoScrollTempScroll = false;
            this.patchReader({ layout_mode: b.dataset.layout }, true, true);
          }));
          bindRsSlider("rsBright", "brightness", "lblRsBright", (v) => Math.round(v * 100) + "%", false);
          bindRsSlider("rsWarm", "warmth", "lblRsWarm", (v) => Math.round(v * 100) + "%", false);
          bindRsSlider("rsContrast", "contrast", "lblRsContrast", (v) => Math.round(v * 100) + "%", false);
          bindRsSlider("rsMaxW", "max_line_width", "lblRsMaxW", (v) => v > 0 ? Math.round(v) + "px" : this.t("rs_auto"), true);
          bindRsSlider("rsPdfZoom", "pdf_zoom", "lblRsPdfZoom", (v) => Math.round(v * 100) + "%", true);
          const ac = document.getElementById("rsAutoCrop");
          if (ac) ac.onchange = (e) => this.patchReader({ pdf_auto_crop: e.target.checked }, true, false);
          const cd = document.getElementById("rsComicDir");
          if (cd) cd.onchange = (e) => this.patchReader({ comic_direction: e.target.value }, true, false);
          const cf = document.getElementById("rsComicFit");
          if (cf) cf.onchange = (e) => this.patchReader({ comic_fit: e.target.value }, true, false);
        } else if (sub === "typography") {
          const fsInp = document.getElementById("rsFontSearch");
          if (fsInp) {
            fsInp.oninput = (e) => {
              this.fontSearch = e.target.value;
              const pos = e.target.selectionStart;
              this.renderDrawer();
              const nextInp = document.getElementById("rsFontSearch");
              if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
            };
          }
          const impBtn = document.getElementById("btnImportFont");
          if (impBtn) impBtn.onclick = () => this.ipc("pick_custom_font");
          drawer.querySelectorAll("[data-font-id]").forEach((tile) => {
            tile.onclick = () => this.patchReader({ font_family: tile.dataset.fontId }, true, true);
          });
          document.getElementById("btnSizeMinus").onclick = () => {
            const next = Math.max(12, Number(this.getSettings().font_size || 18) - 1);
            this.patchReader({ font_size: next }, true, true);
          };
          document.getElementById("btnSizePlus").onclick = () => {
            const next = Math.min(44, Number(this.getSettings().font_size || 18) + 1);
            this.patchReader({ font_size: next }, true, true);
          };
          bindRsSlider("rsSize", "font_size", "lblRsSize", (v) => Math.round(v) + "px", true);
          bindRsSlider("rsWeight", "font_weight", "lblRsWeight", (v) => String(Math.round(v)), true);
          bindRsSlider("rsLh", "line_height", "lblRsLh", (v) => String(v), true);
          bindRsSlider("rsMargin", "margin_x", "lblRsMargin", (v) => Math.round(v) + "vw", true);
          bindRsSlider("rsIndent", "first_line_indent", "lblRsIndent", (v) => v + "em", false);
          bindRsSlider("rsPGap", "paragraph_spacing", "lblRsPGap", (v) => v + "em", false);
          bindRsSlider("rsLs", "letter_spacing", "lblRsLs", (v) => v + "px", false);
          bindRsSlider("rsWs", "word_spacing", "lblRsWs", (v) => v + "px", false);
          document.getElementById("rsAlign").onchange = (e) => this.patchReader({ text_align: e.target.value }, false, false);
        } else {
          document.getElementById("rsHyphens").onchange = (e) => this.patchReader({ hyphens: e.target.checked }, false, false);
          document.getElementById("rsDropCaps").onchange = (e) => this.patchReader({ drop_caps: e.target.checked }, false, false);
          document.getElementById("rsBionic").onchange = (e) => this.patchReader({ bionic_reading: e.target.checked }, true, false);
          document.getElementById("rsRuler").onchange = (e) => this.patchReader({ reading_ruler: e.target.checked }, false, false);
          document.getElementById("rsFocusDim").onchange = (e) => this.patchReader({ focus_dim: e.target.checked }, false, false);
          document.getElementById("rsHeaderFooter").onchange = (e) => this.patchReader({ show_header_footer: e.target.checked }, false, false);
          document.getElementById("rsShowClock").onchange = (e) => this.patchReader({ show_clock: e.target.checked }, false, false);
          document.getElementById("rsPageAnim").onchange = (e) => this.patchReader({ page_anim: e.target.checked }, false, false);
          document.getElementById("rsKeepScreen").onchange = (e) => { this.patchReader({ keep_screen_on: e.target.checked }, false, false); this.syncKeepScreenOn(true); };
          document.getElementById("rsVolKeys").onchange = (e) => { this.patchReader({ volume_keys_turn: e.target.checked }, false, false); this.syncKeepScreenOn(true); };
          bindRsSlider("rsRulerH", "ruler_height", "lblRsRulerH", (v) => Math.round(v) + "px", false);
          bindRsSlider("rsAsSpeed", "autoscroll_speed", "lblRsAs", (v) => Math.round(v) + " " + this.t("unit_px_s"), false);
          bindRsSlider("rsWpm", "reading_wpm", "lblRsWpm", (v) => String(Math.round(v)), false);
        }
      }
      window.stormSyncAllRanges && window.stormSyncAllRanges(drawer);
      window.stormSyncAllSelects && window.stormSyncAllSelects(drawer);
    },

    patchReader(patch, rerenderContent, rebuildDrawer) {
      if (!window.STORM_APP) return;
      const st = window.STORM_APP.state.settings;
      st.reader = Object.assign({}, st.reader, patch);
      this.applyVisualSettings();
      if (this._patchIpcTimer) clearTimeout(this._patchIpcTimer);
      this._patchIpcTimer = setTimeout(() => {
        this._patchIpcTimer = 0;
        this.ipc("update_settings", window.STORM_APP.state.settings);
      }, 120);
      if (rerenderContent) {
        if (this._recalcTimer) clearTimeout(this._recalcTimer);
        this._recalcTimer = setTimeout(() => {
          this._recalcTimer = 0;
          const tab = this.getActive();
          if (tab && tab.content && tab.content.mode === "reflow" && !this._autoScrollTempScroll && !("bionic_reading" in patch)) {
            const rs = this.getSettings();
            if (rs.layout_mode !== "scroll") this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
          } else {
            this.renderActive();
          }
        }, 40);
      }
      if (rebuildDrawer && (this.drawerMode === "settings" || this.drawerMode === "tts")) {
        this.renderDrawer();
      }
    },

    addBookmark() {
      const tab = this.getActive();
      if (!tab) return;
      const ch = (tab.content.chapters || [])[tab.chapterIdx];
      this.ipc("add_annotation", {
        id: "",
        book_id: tab.bookId,
        kind: "bookmark",
        color: "cyan",
        chapter_index: tab.chapterIdx,
        page_number: tab.content.mode === "pdf" ? tab.pdfPage : tab.content.mode === "djvu" ? tab.djvuPage : tab.content.mode === "comic" ? (tab.comicPage + 1) : (tab.pageIdx + 1),
        offset_ratio: this.computeProgress(tab),
        quote_text: "",
        note_text: "",
        chapter_title: ch ? ch.title : `${this.t("reader_page")} ${tab.content.mode === "comic" ? (tab.comicPage + 1) : (tab.pdfPage || tab.djvuPage || 1)}`,
        created_at: new Date().toISOString(),
      });
      window.__stormToast && window.__stormToast("success", this.t("reader_add_bookmark"));
    },

    speakText(text) {
      if (window.STORM_TTS) {
        window.STORM_TTS.startReading(text);
        return;
      }
      if (!window.speechSynthesis || !text) return;
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text.slice(0, 8000));
      const rs = this.getSettings();
      utt.rate = rs.tts_rate || 1.0;
      utt.pitch = rs.tts_pitch || 1.0;
      const v = window.speechSynthesis.getVoices().find((x) => x.name === rs.tts_voice);
      if (v) utt.voice = v;
      window.speechSynthesis.speak(utt);
    },

    speakCurrentChapter() {
      if (window.STORM_TTS) window.STORM_TTS.startReading();
    },

    stopTts() {
      if (window.STORM_TTS) window.STORM_TTS.stop();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    },

    syncAutoScrollHud() {
      const hud = document.getElementById("autoScrollHud");
      if (!hud) return;
      hud.classList.toggle("hidden", !this.autoScrollActive);
      if (!this.autoScrollActive) return;
      const speed = Math.max(10, Math.min(220, Number(this.getSettings().autoscroll_speed || 40)));
      const tBtn = document.getElementById("btnAsToggle");
      if (tBtn) tBtn.textContent = this.t(this.autoScrollPaused ? "rsvp_play" : "rsvp_pause");
      const rng = document.getElementById("asSpeedRange");
      if (rng) { rng.value = String(speed); window.stormSyncRange && window.stormSyncRange(rng); }
      const val = document.getElementById("asSpeedVal");
      if (val) val.textContent = `${speed} ${this.t("unit_px_s")}`;
    },

    toggleAutoScroll() {
      if (this.autoScrollActive) {
        this.stopAutoScroll();
        return;
      }
      const tab = this.getActive();
      if (!tab) return;
      const rs = this.getSettings();
      // Auto-switch reflow paginated/spread into smooth scroll temporarily so auto-scroll works on first click!
      if (tab.content && tab.content.mode === "reflow" && rs.layout_mode !== "scroll") {
        this._autoScrollPrevLayout = rs.layout_mode || "paginated";
        this._autoScrollTempScroll = true;
        this.renderActive();
      }
      this.autoScrollActive = true;
      this.autoScrollPaused = false;
      this._autoScrollFrac = 0;
      const btn = document.getElementById("btnReaderAutoScroll");
      if (btn) btn.classList.add("active");
      this.syncAutoScrollHud();
      this.syncMobileToolsBar();
      this.lastFrameTs = performance.now();
      const step = (ts) => {
        if (!this.autoScrollActive) return;
        const dt = Math.min(0.1, Math.max(0, (ts - this.lastFrameTs) / 1000));
        this.lastFrameTs = ts;
        if (!this.autoScrollPaused) {
          const box = document.getElementById("rScrollBox") || document.getElementById("fixedStage");
          if (box) {
            const speed = Math.max(10, Math.min(220, Number(this.getSettings().autoscroll_speed || 40)));
            this._autoScrollFrac += speed * dt;
            const px = Math.trunc(this._autoScrollFrac);
            if (px !== 0) {
              this._autoScrollFrac -= px;
              box.scrollTop += px;
            }
            if (box.scrollHeight > box.clientHeight + 8 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) {
              const curTab = this.getActive();
              if (curTab && curTab.content && curTab.content.mode === "reflow" && curTab.chapterIdx + 1 < (curTab.content.chapters || []).length) {
                curTab.chapterIdx += 1;
                curTab.scrollRatio = 0;
                this.renderActive();
                const nb = document.getElementById("rScrollBox");
                if (nb) nb.scrollTop = 0;
              } else if (curTab && (curTab.content.mode === "pdf" || curTab.content.mode === "djvu")) {
                this.nextPage();
              } else {
                this.autoScrollPaused = true;
                this.syncAutoScrollHud();
              }
            }
          }
        }
        this.autoScrollRaf = requestAnimationFrame(step);
      };
      this.autoScrollRaf = requestAnimationFrame(step);
    },

    stopAutoScroll() {
      const wasTemp = this._autoScrollTempScroll;
      this.autoScrollActive = false;
      this.autoScrollPaused = false;
      this._autoScrollTempScroll = false;
      this._autoScrollPrevLayout = null;
      this._autoScrollFrac = 0;
      if (this.autoScrollRaf) cancelAnimationFrame(this.autoScrollRaf);
      this.autoScrollRaf = 0;
      const b = document.getElementById("btnReaderAutoScroll");
      if (b) b.classList.remove("active");
      this.syncAutoScrollHud();
      this.syncMobileToolsBar();
      if (wasTemp && this.getActive()) {
        this.renderActive();
      }
    },

    setZen(on) {
      this.zenMode = on;
      document.getElementById("readerShell").classList.toggle("zen", on);
      this.ipc("win_fullscreen", { on });
    },

    syncKeepScreenOn(active) {
      try {
        const rs = this.getSettings();
        if (window.StormAndroid && window.StormAndroid.setKeepScreenOn) {
          window.StormAndroid.setKeepScreenOn(Boolean(active && rs.keep_screen_on !== false));
        }
        if (window.StormAndroid && window.StormAndroid.setVolumeKeysEnabled) {
          window.StormAndroid.setVolumeKeysEnabled(rs.volume_keys_turn !== false);
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    toggleMobileChrome() {
      const shell = document.getElementById("readerShell");
      const hidden = shell.classList.toggle("reader-chrome-hidden");
      if (window.StormAndroid && window.StormAndroid.setImmersive) {
        window.StormAndroid.setImmersive(hidden);
      }
    },

    animatePageTurn(dir) {
      const rs = this.getSettings();
      if (rs.page_anim === false) return;
      const el = document.getElementById("rCols") || document.getElementById("readerCanvasRoot");
      if (!el) return;
      const cls = dir === "prev" ? "page-anim-prev" : "page-anim-next";
      el.classList.remove("page-anim-next", "page-anim-prev");
      void el.offsetWidth;
      el.classList.add(cls);
      clearTimeout(this._pageAnimTimer);
      this._pageAnimTimer = setTimeout(() => el.classList.remove("page-anim-next", "page-anim-prev"), 260);
    },

    seededRand(seed) {
      let x = seed >>> 0;
      return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 4294967296;
      };
    },

    hashStr(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    },

    renderPaperAtmosphere(tab) {
      const torn = document.getElementById("readerTornOverlay");
      const notesEl = document.getElementById("readerMarginNotes");
      const rs = this.getSettings();
      if (torn) {
        torn.classList.toggle("hidden", !rs.paper_torn_edges);
        if (rs.paper_torn_edges && !torn.dataset.built) {
          torn.dataset.built = "1";
          torn.innerHTML = `<svg class="torn-frame" viewBox="0 0 1000 1000" preserveAspectRatio="none" stroke="var(--ico-cyan)">
            <path d="M0,0 L1000,0 L1000,1000 L0,1000 Z M18,16 L64,12 L112,18 L170,13 L242,19 L318,11 L389,17 L465,12 L542,18 L619,13 L702,19 L776,12 L845,17 L920,13 L984,18 L987,94 L981,175 L986,258 L980,342 L987,428 L982,516 L986,605 L980,695 L987,780 L981,865 L985,982 L910,987 L832,981 L748,988 L665,982 L584,987 L502,981 L415,988 L330,982 L248,987 L166,981 L88,986 L16,982 L13,892 L19,806 L14,720 L18,634 L12,548 L19,462 L13,376 L18,290 L14,204 L19,118 Z" fill-rule="evenodd" class="torn-edge-fill"/>
            <path d="M928,0 L1000,0 L1000,72 Q960,52 928,0 Z" class="torn-fold-shadow" stroke="var(--ico-sky)"/>
          </svg>`;
        }
      }
      if (!notesEl) return;
      if (!rs.paper_margin_notes || !tab) {
        notesEl.classList.add("hidden");
        notesEl.innerHTML = "";
        return;
      }
      notesEl.classList.remove("hidden");
      const lang = (window.STORM_APP && window.STORM_APP.lang && window.STORM_APP.lang()) || "en";
      const pool = (window.STORM_MARGIN_NOTES && (window.STORM_MARGIN_NOTES[lang] || window.STORM_MARGIN_NOTES.en)) || [];
      if (!pool.length) { notesEl.innerHTML = ""; return; }
      const seed = this.hashStr(`${tab.bookId || "b"}:${tab.chapterIdx || 0}:${tab.pageIdx || 0}:${lang}`);
      const rng = this.seededRand(seed);
      const count = 2 + Math.floor(rng() * 2); // 2 or 3 subtle margin notes per page
      const slots = [
        { cls: "mn-top-left", rot: -4 + rng() * 6 },
        { cls: "mn-top-right", rot: -3 + rng() * 6 },
        { cls: "mn-mid-left", rot: -5 + rng() * 8 },
        { cls: "mn-mid-right", rot: -4 + rng() * 8 },
        { cls: "mn-bot-left", rot: -3 + rng() * 6 },
        { cls: "mn-bot-right", rot: -4 + rng() * 7 },
      ];
      // Deterministic Fisher-Yates shuffle
      for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }
      const usedIdx = new Set();
      const chosen = [];
      for (let i = 0; i < count; i++) {
        let ni = Math.floor(rng() * pool.length);
        while (usedIdx.has(ni) && usedIdx.size < pool.length) ni = (ni + 1) % pool.length;
        usedIdx.add(ni);
        const deco = rng() > 0.55 ? "mn-underline" : (rng() > 0.5 ? "mn-bracket" : "");
        chosen.push(`<span class="margin-note ${slots[i].cls} ${deco}" style="transform:rotate(${slots[i].rot.toFixed(1)}deg)">${this.esc(pool[ni])}</span>`);
      }
      // Subtle pencil asterisk mark on an unused edge slot
      chosen.push(`<span class="margin-doodle ${slots[count].cls}" style="transform:rotate(${(rng() * 14 - 7).toFixed(1)}deg)">*</span>`);
      notesEl.innerHTML = chosen.join("");
    },

    openFootnoteModal(note) {
      const app = window.STORM_APP;
      if (!app || !app.openModal) return;
      app.openModal(`<div class="modal-head"><h3>${this.esc(this.t("footnote_title"))}</h3></div>
        <div class="modal-body"><p style="font-size:13.6px;line-height:1.6;color:var(--text)">${this.esc(note)}</p></div>
        <div class="modal-foot"><button class="btn-3d btn-primary" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`, "modal-sm");
      document.getElementById("mCloseFoot").onclick = () => app.closeModal();
    },

    openSelectionModal(quote) {
      const app = window.STORM_APP;
      const tab = this.getActive();
      if (!app || !app.openModal || !tab) return;
      const colors = ["yellow", "green", "cyan", "violet", "rose"];
      const excerpt = quote.length > 260 ? quote.slice(0, 260) + "..." : quote;
      app.openModal(`<div class="modal-head"><h3>${this.esc(this.t("sel_actions_title"))}</h3></div>
        <div class="modal-body" style="gap:12px">
          <blockquote class="sel-quote-preview">${this.esc(excerpt)}</blockquote>
          <div class="sel-hl-row">
            ${colors.map((c) => `<button class="hl-dot hl-dot-lg" data-sel-c="${c}" type="button" title="${this.esc(this.t("hl_" + c))}"></button>`).join("")}
          </div>
          <div class="sel-act-grid">
            <button class="btn-3d btn-ghost" id="mSelNote" type="button">${this.esc(this.t("hl_note"))}</button>
            <button class="btn-3d btn-ghost" id="mSelCopy" type="button">${this.esc(this.t("hl_copy"))}</button>
            <button class="btn-3d btn-ghost" id="mSelCard" type="button">${this.esc(this.t("hl_card"))}</button>
            <button class="btn-3d btn-primary" id="mSelSpeak" type="button">${this.esc(this.t("hl_speak"))}</button>
          </div>
        </div>
        <div class="modal-foot"><button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`, "modal-sm");

      const ch = (tab.content.chapters || [])[tab.chapterIdx];
      const saveAnn = (color, note) => {
        this.ipc("add_annotation", {
          id: "",
          book_id: tab.bookId,
          kind: "highlight",
          color,
          chapter_index: tab.chapterIdx,
          page_number: tab.pageIdx + 1,
          offset_ratio: this.computeProgress(tab),
          quote_text: quote,
          note_text: note || "",
          chapter_title: ch ? ch.title : "",
          created_at: new Date().toISOString(),
        });
        window.getSelection && window.getSelection().removeAllRanges();
        setTimeout(() => this.renderActive(), 80);
      };
      document.getElementById("mCloseFoot").onclick = () => app.closeModal();
      document.querySelectorAll("[data-sel-c]").forEach((dot) => {
        dot.onclick = () => {
          app.closeModal();
          saveAnn(dot.dataset.selC, "");
        };
      });
      document.getElementById("mSelNote").onclick = () => {
        app.closeModal(true);
        app.stormPrompt(this.t("hl_note"), "", (note) => saveAnn("violet", note));
      };
      document.getElementById("mSelCopy").onclick = () => {
        this.ipc("copy_text", { text: quote });
        app.closeModal();
      };
      document.getElementById("mSelCard").onclick = () => {
        app.closeModal();
        const title = (tab.content && tab.content.title) || (tab.book && tab.book.title) || "";
        const author = (tab.book && tab.book.authors || []).join(", ");
        app.generateQuoteCard && app.generateQuoteCard(quote, title, author);
      };
      document.getElementById("mSelSpeak").onclick = () => {
        app.closeModal();
        this.speakText(quote);
      };
    },

    openReaderToolsModal() {
      const app = window.STORM_APP;
      if (!app || !app.openModal) return;
      const timerPill = document.getElementById("readerTimerPill");
      const timerBadge = timerPill && !timerPill.classList.contains("hidden") ? timerPill.textContent.trim() : "";
      const ssOn = Boolean(window.STORM_SOUNDSCAPE && window.STORM_SOUNDSCAPE.playing);
      const tools = [
        { id: "toc", label: "reader_toc", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6" stroke="var(--ico-sky)"/><line x1="8" y1="12" x2="21" y2="12" stroke="var(--ico-cyan)"/><line x1="8" y1="18" x2="21" y2="18" stroke="var(--ico-sky)"/><circle cx="4" cy="6" r="1.2" fill="var(--ico-violet)" stroke="none"/><circle cx="4" cy="12" r="1.2" fill="var(--ico-violet)" stroke="none"/><circle cx="4" cy="18" r="1.2" fill="var(--ico-violet)" stroke="none"/></svg>` },
        { id: "bookmarks", label: "reader_bookmarks", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="12" cy="9.5" r="1.5" fill="var(--ico-orange)" stroke="none"/></svg>` },
        { id: "search", label: "reader_search", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5" fill="var(--ico-cyan)" fill-opacity="0.24" stroke="var(--ico-cyan)"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>` },
        { id: "rsvp", label: "reader_rsvp", active: !document.getElementById("rsvpOverlay").classList.contains("hidden"), svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="var(--ico-rose)" fill-opacity="0.28" stroke="var(--ico-rose)"/><line x1="18" y1="4" x2="21" y2="4" stroke="var(--ico-amber)"/><line x1="3" y1="20" x2="6" y2="20" stroke="var(--ico-amber)"/></svg>` },
        { id: "timer", label: "reader_timer", badge: timerBadge, active: Boolean(timerBadge), svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><path d="M12 9v4l2.5 2" stroke="var(--ico-amber)"/><path d="M9 2h6" stroke="var(--ico-cyan)"/></svg>` },
        { id: "soundscape", label: "reader_soundscape", active: ssOn, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6" stroke="var(--ico-violet)"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" fill="var(--ico-pink)" fill-opacity="0.28" stroke="var(--ico-pink)"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" fill="var(--ico-sky)" fill-opacity="0.28" stroke="var(--ico-sky)"/></svg>` },
        { id: "xray", label: "reader_xray", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" fill="var(--ico-indigo)" fill-opacity="0.18" stroke="var(--ico-indigo)"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4" stroke="var(--ico-teal)"/><circle cx="12" cy="12" r="3" fill="var(--ico-emerald)" fill-opacity="0.36" stroke="var(--ico-emerald)"/></svg>` },
        { id: "tts", label: "reader_tts", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" stroke="var(--ico-cyan)"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke="var(--ico-teal)"/></svg>` },
        { id: "autoscroll", label: "reader_autoscroll", active: Boolean(this.autoScrollRaf), svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="18" rx="4" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/><path d="M12 7v9m0 0-3-3m3 3 3-3" stroke="var(--ico-lime)"/></svg>` },
        { id: "settings", label: "reader_settings", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h16v3" stroke="var(--ico-rose)"/><rect x="10.2" y="4" width="3.6" height="16" rx="1" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="8" y1="20" x2="16" y2="20" stroke="var(--ico-rose)"/></svg>` },
        { id: "sanctuary3d", label: "sanc_open_3d", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.5 20.5 7.2 12 11.8 3.5 7.2" fill="var(--ico-violet)" fill-opacity="0.28" stroke="var(--ico-violet)"/><polygon points="3.5 7.2 12 11.8 12 21.5 3.5 16.8" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><polygon points="20.5 7.2 12 11.8 12 21.5 20.5 16.8" fill="var(--ico-cyan)" fill-opacity="0.26" stroke="var(--ico-cyan)"/></svg>` },
        { id: "zen", label: "reader_fullscreen", active: Boolean(this.zenMode), svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9" stroke="var(--ico-teal)"/><line x1="21" y1="3" x2="14" y2="10" stroke="var(--ico-teal)"/><polyline points="9 21 3 21 3 15" stroke="var(--ico-indigo)"/><line x1="3" y1="21" x2="10" y2="14" stroke="var(--ico-indigo)"/></svg>` },
      ];
      app.openModal(`<div class="modal-head"><h3>${this.esc(this.t("reader_tools_all"))}</h3></div>
        <div class="modal-body">
          <div class="rtools-grid">
            ${tools.map((tl) => `<button class="rtool-tile ${tl.active ? "active" : ""}" data-m-rtool="${tl.id}" type="button">
              <span class="rtool-ico">${tl.svg}</span>
              <span class="rtool-label">${this.esc(this.t(tl.label))}</span>
              ${tl.badge ? `<span class="rtool-badge tabular">${this.esc(tl.badge)}</span>` : ""}
            </button>`).join("")}
          </div>
        </div>
        <div class="modal-foot"><button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`, "modal-sm rtools-modal");
      if (window.StormUniformIconGrid) {
        const mGrid = document.querySelector(".rtools-modal .rtools-grid");
        if (mGrid) window.StormUniformIconGrid.observe(mGrid, { tileSelector: ".rtool-tile", labelSelector: ".rtool-label", maxLines: 3 });
      }
      document.getElementById("mCloseFoot").onclick = () => app.closeModal();
      document.querySelectorAll("[data-m-rtool]").forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.mRtool;
          app.closeModal(true);
          if (["toc", "bookmarks", "search", "tts", "settings"].includes(id)) this.toggleDrawer(id);
          else if (id === "rsvp") this.openRsvp();
          else if (id === "timer") this.openTimerModal();
          else if (id === "soundscape") this.openSoundscapeModal();
          else if (id === "xray") this.openXrayModal();
          else if (id === "autoscroll") this.toggleAutoScroll();
          else if (id === "sanctuary3d") {
            const tab = this.getActive();
            if (tab && tab.book && app.openSanctuaryBook) {
              this.closeShell();
              app.openSanctuaryBook(tab.book);
            }
          }
          else if (id === "zen") this.setZen(!this.zenMode);
        };
      });
    },

    openSoundscapeModal() {
      const app = window.STORM_APP;
      const ss = window.STORM_SOUNDSCAPE;
      if (!app || !app.openModal || !ss) return;
      const layers = [
        { id: "rain", label: "ss_rain" },
        { id: "fireplace", label: "ss_fireplace" },
        { id: "ocean", label: "ss_ocean" },
        { id: "wind", label: "ss_wind" },
        { id: "cosmos", label: "ss_cosmos" },
      ];
      const presets = ["cozy", "storm", "focus", "night"];
      const renderHtml = () => `<div class="storm-upd-head">
          <div class="storm-upd-icon-box ok">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6" stroke="var(--ico-violet)"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" fill="var(--ico-pink)" fill-opacity="0.28" stroke="var(--ico-pink)"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" fill="var(--ico-sky)" fill-opacity="0.28" stroke="var(--ico-sky)"/></svg>
          </div>
          <div class="storm-upd-title-col">
            <h3>${this.esc(this.t("ss_title"))}</h3>
            <span class="storm-upd-sub">${this.esc(this.t("ss_sub"))}</span>
          </div>
          <div class="ss-eq-bars ${ss.playing ? "on" : ""}"><span></span><span></span><span></span><span></span></div>
        </div>
        <div class="modal-body" style="gap:12px">
          <div class="chip-strip">
            ${presets.map((p) => `<button class="chip ${ss.state.preset === p ? "active" : ""}" data-ss-preset="${p}" type="button">${this.esc(this.t("ss_preset_" + p))}</button>`).join("")}
          </div>
          <div class="setting-row">
            <label>${this.esc(this.t("ss_master"))}: <span id="lblSsMaster" class="tabular">${Math.round(ss.state.master * 100)}%</span></label>
            <input class="st-range" type="range" id="ssMaster" min="0" max="1" step="0.02" value="${ss.state.master}"/>
          </div>
          <div class="ss-layers">
            ${layers.map((l) => `<div class="setting-row">
              <label>${this.esc(this.t(l.label))}: <span id="lblSs_${l.id}" class="tabular">${Math.round((ss.state.layers[l.id] || 0) * 100)}%</span></label>
              <input class="st-range" type="range" data-ss-layer="${l.id}" min="0" max="1" step="0.02" value="${ss.state.layers[l.id] || 0}"/>
            </div>`).join("")}
          </div>
          <div class="hv-switch-card"><label class="pub-check"><input type="checkbox" id="ssDuckTts" ${ss.state.duckTts ? "checked" : ""}/> ${this.esc(this.t("ss_duck_tts"))}</label></div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-primary" id="btnSsToggle" type="button">${this.esc(this.t(ss.playing ? "ss_stop" : "ss_play"))}</button>
          <button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button>
        </div>`;

      const wire = () => {
        const card = document.getElementById("modalCard");
        document.getElementById("mCloseFoot").onclick = () => app.closeModal();
        document.getElementById("btnSsToggle").onclick = () => {
          const playing = ss.toggle();
          document.getElementById("btnSsToggle").textContent = this.t(playing ? "ss_stop" : "ss_play");
          const eq = card.querySelector(".ss-eq-bars");
          if (eq) eq.classList.toggle("on", playing);
          const tb = document.getElementById("btnReaderSoundscape");
          if (tb) tb.classList.toggle("active", playing);
        };
        card.querySelectorAll("[data-ss-preset]").forEach((b) => {
          b.onclick = () => {
            ss.applyPreset(b.dataset.ssPreset);
            card.innerHTML = renderHtml();
            wire();
          };
        });
        const mRange = document.getElementById("ssMaster");
        mRange.oninput = (e) => {
          const v = Number(e.target.value);
          ss.setMaster(v);
          document.getElementById("lblSsMaster").textContent = Math.round(v * 100) + "%";
        };
        card.querySelectorAll("[data-ss-layer]").forEach((el) => {
          el.oninput = (e) => {
            const id = el.dataset.ssLayer;
            const v = Number(e.target.value);
            ss.setLayer(id, v);
            const lbl = document.getElementById("lblSs_" + id);
            if (lbl) lbl.textContent = Math.round(v * 100) + "%";
            card.querySelectorAll("[data-ss-preset]").forEach((p) => p.classList.remove("active"));
          };
        });
        document.getElementById("ssDuckTts").onchange = (e) => ss.setDuckTts(e.target.checked);
        window.stormSyncAllRanges && window.stormSyncAllRanges(card);
      };
      app.openModal(renderHtml(), "modal-sm ss-modal");
      wire();
    },

    buildXrayData(tab) {
      const chs = (tab && tab.content && tab.content.chapters) || [];
      const stopWords = new Set([
        "Глава","Часть","Книга","Пролог","Эпилог","Но","Не","На","По","Из","За","От","До","К","У","В","С","И","А","О","Я","Он","Она","Оно","Они","Мы","Вы","Ты","Это","То","Так","Как","Что","Где","Когда","Если","Или","Все","Всё","Его","Её","Их","Мой","Твой","Свой","Наш","Ваш","Был","Была","Было","Были","Нет","Да","Уж","Ж","Же","Ли","Бы","Только","Даже","После","Перед","Между","Через","Чтобы","Потом","Здесь","Там","Тогда","Теперь","Уже","Еще","Ещё",
        "The","And","But","For","Not","With","From","That","This","These","Those","When","Where","While","After","Before","Into","Over","Under","Again","Still","Then","There","Here","Chapter","Part","Book","One","Two","Three","She","He","They","We","You","His","Her","Its","Our","Your","Their","Was","Were","Had","Have","Will","Would","Could","Should","What","Who","Why","How","Yes","Now","Out",
      ]);
      const entities = new Map();
      const vocab = new Set();
      let totalWords = 0;
      const chStats = chs.map((ch, idx) => {
        const plain = String(ch.html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
        const words = plain.match(/\p{L}{2,}/gu) || [];
        totalWords += words.length;
        // Split sentences coarsely to avoid counting plain sentence-initial words as names
        const tokens = plain.match(/[.!?\u2026\n]+|\p{L}[\p{L}-]{2,}/gu) || [];
        let atStart = true;
        for (const tok of tokens) {
          if (/^[.!?\u2026\n]+$/.test(tok)) { atStart = true; continue; }
          vocab.add(tok.toLowerCase());
          const first = tok[0];
          const isCap = first === first.toUpperCase() && first !== first.toLowerCase() && tok.slice(1) === tok.slice(1).toLowerCase();
          if (!atStart && isCap && tok.length >= 3 && !stopWords.has(tok)) {
            const cur = entities.get(tok) || { name: tok, count: 0, firstCh: idx, firstTitle: ch.title || `#${idx + 1}`, chs: new Set() };
            cur.count += 1;
            cur.chs.add(idx);
            entities.set(tok, cur);
          }
          atStart = false;
        }
        return { idx, title: ch.title || `#${idx + 1}`, words: words.length };
      });
      const topEntities = Array.from(entities.values())
        .filter((e) => e.count >= 2 || chs.length <= 2)
        .sort((a, b) => b.count - a.count)
        .slice(0, 24);
      const maxChWords = chStats.reduce((m, c) => Math.max(m, c.words), 1);
      const anns = ((window.STORM_APP && window.STORM_APP.state.annotations) || []).filter((a) => a.book_id === tab.bookId).length;
      const wpm = Math.max(100, Number(this.getSettings().reading_wpm || 220));
      const estTotalMin = Math.max(1, Math.round(totalWords / wpm));
      const prog = this.computeProgress(tab);
      const estLeftMin = Math.max(0, Math.round(estTotalMin * (1 - prog)));
      return {
        entities: topEntities,
        chStats,
        maxChWords,
        totalWords,
        uniqueVocab: vocab.size,
        avgChapter: chs.length ? Math.round(totalWords / chs.length) : 0,
        estTotalMin,
        estLeftMin,
        anns,
      };
    },

    openXrayModal() {
      const app = window.STORM_APP;
      const tab = this.getActive();
      if (!app || !app.openModal || !tab) return;
      const data = this.buildXrayData(tab);
      let xTab = "entities";
      const renderHtml = () => {
        let body = "";
        if (xTab === "entities") {
          body = data.entities.length
            ? `<div class="xray-ent-grid">${data.entities.map((e) => `<button class="xray-entity-card" data-xjump="${e.firstCh}" type="button">
                <span class="xray-ent-name">${this.esc(e.name)}</span>
                <span class="xray-ent-meta tabular">${e.count} | ${this.esc(this.t("xray_first_ch"))}: ${e.firstCh + 1}</span>
              </button>`).join("")}</div>`
            : `<p style="color:var(--muted);font-size:13px;text-align:center;padding:18px 0">${this.esc(this.t("xray_empty_entities"))}</p>`;
        } else if (xTab === "chapters") {
          body = `<div class="xray-ch-list">${data.chStats.map((c) => {
            const pct = Math.max(6, Math.round((c.words / data.maxChWords) * 100));
            return `<button class="xray-ch-row ${c.idx === tab.chapterIdx ? "active" : ""}" data-xjump="${c.idx}" type="button">
              <div class="xray-ch-top"><span class="xray-ch-title">${this.esc(c.title)}</span><span class="tabular xray-ch-w">${c.words.toLocaleString()}</span></div>
              <div class="xray-bar"><div class="xray-bar-fill" style="width:${pct}%"></div></div>
            </button>`;
          }).join("")}</div>`;
        } else {
          body = `<div class="xray-stat-grid">
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_total_words"))}</span><strong class="tabular">${data.totalWords.toLocaleString()}</strong></div>
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_unique_vocab"))}</span><strong class="tabular">${data.uniqueVocab.toLocaleString()}</strong></div>
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_avg_chapter"))}</span><strong class="tabular">${data.avgChapter.toLocaleString()}</strong></div>
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_est_total"))}</span><strong class="tabular">~${data.estTotalMin} ${this.esc(this.t("min_short"))}</strong></div>
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_est_left"))}</span><strong class="tabular">~${data.estLeftMin} ${this.esc(this.t("min_short"))}</strong></div>
            <div class="xray-stat"><span class="xs-lbl">${this.esc(this.t("xray_annotations"))}</span><strong class="tabular">${data.anns}</strong></div>
          </div>`;
        }
        return `<div class="modal-head"><h3>${this.esc(this.t("xray_title"))}</h3></div>
          <div class="modal-tabs xray-tabs">
            ${["entities", "chapters", "stats"].map((k) => `<button class="modal-tab ${xTab === k ? "active" : ""}" data-xtab="${k}" type="button">${this.esc(this.t("xray_tab_" + k))}</button>`).join("")}
          </div>
          <div class="modal-body xray-body">${body}</div>
          <div class="modal-foot"><button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`;
      };
      const wire = () => {
        const card = document.getElementById("modalCard");
        document.getElementById("mCloseFoot").onclick = () => app.closeModal();
        card.querySelectorAll("[data-xtab]").forEach((b) => {
          b.onclick = () => { xTab = b.dataset.xtab; card.innerHTML = renderHtml(); wire(); };
        });
        card.querySelectorAll("[data-xjump]").forEach((b) => {
          b.onclick = () => {
            tab.chapterIdx = Number(b.dataset.xjump);
            tab.pageIdx = 0;
            app.closeModal();
            this.renderActive();
          };
        });
      };
      app.openModal(renderHtml(), "xray-modal");
      wire();
    },

    bindEventsOnce() {
      if (this._bound) return;
      this._bound = true;

      document.getElementById("btnReaderBack").onclick = () => this.closeShell();
      document.getElementById("btnReaderToc").onclick = () => this.toggleDrawer("toc");
      document.getElementById("btnReaderBookmark").onclick = () => this.toggleDrawer("bookmarks");
      document.getElementById("btnReaderSearch").onclick = () => this.toggleDrawer("search");
      document.getElementById("btnReaderRsvp").onclick = () => this.openRsvp();
      document.getElementById("btnReaderTimer").onclick = () => this.openTimerModal();
      const ssBtn = document.getElementById("btnReaderSoundscape");
      if (ssBtn) ssBtn.onclick = () => this.openSoundscapeModal();
      const xrBtn = document.getElementById("btnReaderXray");
      if (xrBtn) xrBtn.onclick = () => this.openXrayModal();
      document.getElementById("btnReaderTts").onclick = () => this.toggleDrawer("tts");
      document.getElementById("btnRsvpClose").onclick = () => this.closeRsvp();
      document.getElementById("btnRsvpPlay").onclick = () => this.toggleRsvpPlay();
      document.getElementById("btnRsvpPrev").onclick = () => this.jumpRsvpSentence(-1);
      document.getElementById("btnRsvpNext").onclick = () => this.jumpRsvpSentence(1);
      document.getElementById("rsvpWpm").oninput = (e) => {
        this._rsvpWpm = Number(e.target.value);
        document.getElementById("rsvpWpmVal").textContent = String(this._rsvpWpm);
        window.stormSyncRange && window.stormSyncRange(e.target);
        this.patchReader({ reading_wpm: this._rsvpWpm }, false, false);
      };
      const rsvpChunk = document.getElementById("rsvpChunk");
      if (rsvpChunk) rsvpChunk.onchange = (e) => {
        this._rsvpChunk = Number(e.target.value) || 1;
        this.renderRsvpWord();
      };
      const rsvpScrub = document.getElementById("rsvpScrubber");
      if (rsvpScrub) rsvpScrub.oninput = (e) => {
        this._rsvpIdx = Number(e.target.value) || 0;
        this.renderRsvpWord();
      };
      document.getElementById("btnReaderAutoScroll").onclick = () => this.toggleAutoScroll();
      const asTog = document.getElementById("btnAsToggle");
      if (asTog) asTog.onclick = () => { this.autoScrollPaused = !this.autoScrollPaused; this.syncAutoScrollHud(); };
      const asSlow = document.getElementById("btnAsSlower");
      if (asSlow) asSlow.onclick = () => {
        const next = Math.max(10, Number(this.getSettings().autoscroll_speed || 40) - 10);
        this.patchReader({ autoscroll_speed: next }, false, false);
        this.syncAutoScrollHud();
      };
      const asFast = document.getElementById("btnAsFaster");
      if (asFast) asFast.onclick = () => {
        const next = Math.min(220, Number(this.getSettings().autoscroll_speed || 40) + 10);
        this.patchReader({ autoscroll_speed: next }, false, false);
        this.syncAutoScrollHud();
      };
      const asRange = document.getElementById("asSpeedRange");
      if (asRange) asRange.oninput = (e) => {
        const next = Number(e.target.value) || 40;
        this.patchReader({ autoscroll_speed: next }, false, false);
        this.syncAutoScrollHud();
      };
      const asStop = document.getElementById("btnAsStop");
      if (asStop) asStop.onclick = () => this.stopAutoScroll();
      document.getElementById("btnReaderSettings").onclick = () => this.toggleDrawer("settings");
      const s3dBtn = document.getElementById("btnReaderSanctuary3d");
      if (s3dBtn) s3dBtn.onclick = () => {
        const tab = this.getActive();
        if (tab && tab.book && window.STORM_APP && window.STORM_APP.openSanctuaryBook) {
          this.flushProgress(tab);
          this.closeShell();
          window.STORM_APP.openSanctuaryBook(tab.book);
        }
      };
      document.getElementById("btnReaderZen").onclick = () => this.setZen(!this.zenMode);
      document.querySelectorAll("#readerMobileBar [data-mtool]").forEach((btn) => {
        btn.onclick = () => {
          const m = btn.dataset.mtool;
          if (m === "toc") this.toggleDrawer("toc");
          else if (m === "rsvp") this.openRsvp();
          else if (m === "tts") this.toggleDrawer("tts");
          else if (m === "autoscroll") this.toggleAutoScroll();
          else if (m === "tools") this.toggleDrawer("tools");
        };
      });
      document.getElementById("tapPrev").onclick = () => {
        if (document.documentElement.dir === "rtl") this.nextPage(); else this.prevPage();
      };
      document.getElementById("tapNext").onclick = () => {
        if (document.documentElement.dir === "rtl") this.prevPage(); else this.nextPage();
      };
      const tapCenter = document.getElementById("tapCenter");
      if (tapCenter) {
        tapCenter.onclick = () => {
          const sel = window.getSelection();
          if (sel && sel.toString().trim().length > 0) return;
          this.toggleMobileChrome();
        };
      }

      const dbd = document.getElementById("readerDrawerBackdrop");
      if (dbd) {
        let downDbd = false;
        dbd.addEventListener("pointerdown", (e) => { downDbd = (e.target === dbd); });
        dbd.addEventListener("click", (e) => { if (downDbd && e.target === dbd) this.toggleDrawer(null); downDbd = false; });
      }
      const rsvpOv = document.getElementById("rsvpOverlay");
      if (rsvpOv) {
        let downRv = false;
        rsvpOv.addEventListener("pointerdown", (e) => { downRv = (e.target === rsvpOv); });
        rsvpOv.addEventListener("click", (e) => { if (downRv && e.target === rsvpOv) this.closeRsvp(); downRv = false; });
      }

      document.getElementById("readerScrubber").addEventListener("input", (e) => {
        const tab = this.getActive();
        if (!tab) return;
        const frac = Number(e.target.value) / 1000;
        if (tab.content.mode === "pdf") {
          tab.pdfPage = Math.max(1, Math.min(tab.content.total_pages, Math.round(frac * tab.content.total_pages) || 1));
          this.renderActive();
        } else if (tab.content.mode === "djvu") {
          tab.djvuPage = Math.max(1, Math.min(tab.content.total_pages, Math.round(frac * tab.content.total_pages) || 1));
          this.renderActive();
        } else if (tab.content.mode === "comic") {
          const total = tab.content.comic_pages.length;
          tab.comicPage = Math.max(0, Math.min(total - 1, Math.floor(frac * total)));
          this.renderActive();
        } else {
          const chs = tab.content.chapters || [];
          tab.chapterIdx = Math.max(0, Math.min(chs.length - 1, Math.floor(frac * chs.length)));
          tab.pageIdx = 0;
          this.renderActive();
        }
      });

      // Selection Highlight -> Centered Modal (Law 55; touch uses debounced selectionchange so native Android handles work)
      const vp = document.getElementById("readerViewport");
      let _selTimer = 0;
      let _touchSelTimer = 0;
      let _lastPointerType = "mouse";
      let _lastShownSel = "";
      const isCoarseTouch = () => {
        const isAnd = Boolean(window.STORM_APP && window.STORM_APP.isAndroid && window.STORM_APP.isAndroid());
        const coarse = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
        return _lastPointerType === "touch" || _lastPointerType === "pen" || isAnd || coarse;
      };
      const maybeOpenSelection = () => {
        const mb = document.getElementById("modalBackdrop");
        if (mb && !mb.classList.contains("hidden")) return;
        const shell = document.getElementById("readerShell");
        if (!shell || shell.classList.contains("hidden") || !this.getActive()) return;
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        if (text.length < 3) {
          _lastShownSel = "";
          return;
        }
        if (!sel.anchorNode || !vp.contains(sel.anchorNode)) return;
        if (text === _lastShownSel) return;
        _lastShownSel = text;
        this.openSelectionModal(text);
      };
      vp.addEventListener("pointerdown", (ev) => {
        if (ev && ev.pointerType) _lastPointerType = ev.pointerType;
        clearTimeout(_selTimer);
        clearTimeout(_touchSelTimer);
      });
      vp.addEventListener("pointerup", (ev) => {
        if (ev && ev.pointerType) _lastPointerType = ev.pointerType;
        if (isCoarseTouch()) return;
        clearTimeout(_selTimer);
        _selTimer = setTimeout(maybeOpenSelection, 140);
      });
      document.addEventListener("selectionchange", () => {
        if (!isCoarseTouch()) return;
        const shell = document.getElementById("readerShell");
        if (!shell || shell.classList.contains("hidden") || !this.getActive()) return;
        clearTimeout(_touchSelTimer);
        _touchSelTimer = setTimeout(maybeOpenSelection, 420);
      });

      // Reading Ruler follows pointer inside reader viewport
      vp.addEventListener("mousemove", (e) => {
        const ruler = document.getElementById("readingRuler");
        const fdim = document.getElementById("focusDimOverlay");
        const rect = vp.getBoundingClientRect();
        const relY = Math.max(20, Math.min(rect.height - 20, e.clientY - rect.top));
        if (ruler && !ruler.classList.contains("hidden")) {
          ruler.style.top = relY + "px";
        }
        if (fdim && !fdim.classList.contains("hidden")) {
          fdim.style.setProperty("--focus-y", relY + "px");
        }
      });

      // Peek chrome in Zen mode
      document.getElementById("readerShell").addEventListener("mousemove", (e) => {
        if (!this.zenMode) return;
        const peek = e.clientY < 56 || e.clientY > window.innerHeight - 56;
        document.getElementById("readerShell").classList.toggle("chrome-peek", peek);
      });

      this.scheduleRecalcColumns = () => {
        if (this._vpResizeTimer) clearTimeout(this._vpResizeTimer);
        this._vpResizeTimer = setTimeout(() => {
          this._vpResizeTimer = 0;
          const tab = this.getActive();
          const shell = document.getElementById("readerShell");
          if (tab && shell && !shell.classList.contains("hidden")) {
            const rs = this.getSettings();
            if (tab.content && tab.content.mode === "reflow" && !this._autoScrollTempScroll && rs.layout_mode !== "scroll") {
              this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
            }
          }
        }, 60);
      };
      if (typeof ResizeObserver === "function" && vp && !this._vpResizeObs) {
        this._vpResizeObs = new ResizeObserver(() => this.scheduleRecalcColumns());
        this._vpResizeObs.observe(vp);
      }
      window.addEventListener("resize", () => this.scheduleRecalcColumns());

      vp.addEventListener("wheel", (e) => {
        const tab = this.getActive();
        if (!tab) return;
        if (this.autoScrollActive && !this.autoScrollPaused) {
          this.autoScrollPaused = true;
          this.syncAutoScrollHud();
          return;
        }
        const rs = this.getSettings();
        if (tab.content.mode === "reflow" && !this._autoScrollTempScroll && rs.layout_mode !== "scroll") {
          e.preventDefault();
          if (e.deltaY > 0) this.nextPage();
          else this.prevPage();
        }
      }, { passive: false });

      // Touch gestures: swipe page turn, left-edge brightness drag, two-finger pinch font/zoom
      let touchStartX = 0, touchStartY = 0, touchMode = "", startBright = 1.0, pinchStartDist = 0, pinchStartSize = 18, pinchStartZoom = 1.0;
      let brightTimer = 0;
      const showBrightPill = (val) => {
        const pill = document.getElementById("readerBrightPill");
        if (!pill) return;
        pill.textContent = Math.round(val * 100) + "%";
        pill.classList.remove("hidden");
        clearTimeout(brightTimer);
        brightTimer = setTimeout(() => pill.classList.add("hidden"), 900);
      };
      vp.addEventListener("touchstart", (e) => {
        if (!this.getActive()) return;
        if (e.touches.length === 2) {
          touchMode = "pinch";
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          pinchStartDist = Math.hypot(dx, dy);
          pinchStartSize = Number(this.getSettings().font_size) || 18;
          pinchStartZoom = Number(this.getSettings().pdf_zoom) || 1.0;
          return;
        }
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        const rect = vp.getBoundingClientRect();
        if (t.clientX - rect.left < 40 && window.StormAndroid) {
          touchMode = "bright";
          startBright = Number(this.getSettings().brightness ?? 1.0);
        } else {
          touchMode = "swipe";
        }
      }, { passive: true });
      vp.addEventListener("touchmove", (e) => {
        if (touchMode === "bright" && e.touches.length === 1) {
          const dy = touchStartY - e.touches[0].clientY;
          if (Math.abs(dy) >= 16) {
            const next = Math.max(0.15, Math.min(1.0, startBright + dy / 320));
            this.patchReader({ brightness: Number(next.toFixed(2)) }, false);
            if (window.StormAndroid && window.StormAndroid.setBrightness) {
              window.StormAndroid.setBrightness(next);
            }
            showBrightPill(next);
          }
        } else if (touchMode === "pinch" && e.touches.length === 2 && pinchStartDist > 20) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          const scale = dist / pinchStartDist;
          const tab = this.getActive();
          if (tab && tab.content.mode === "reflow") {
            const nextSize = Math.max(12, Math.min(36, Math.round(pinchStartSize * scale)));
            this.patchReader({ font_size: nextSize }, true);
          } else if (tab && (tab.content.mode === "pdf" || tab.content.mode === "djvu")) {
            const nextZoom = Math.max(0.5, Math.min(2.5, Number((pinchStartZoom * scale).toFixed(2))));
            this.patchReader({ pdf_zoom: nextZoom }, true);
          }
        }
      }, { passive: true });
      vp.addEventListener("touchend", (e) => {
        if (touchMode === "swipe" && e.changedTouches.length === 1) {
          const sel = window.getSelection();
          if (sel && sel.toString().trim().length > 0) { touchMode = ""; return; }
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          const rs = this.getSettings();
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && rs.layout_mode !== "scroll") {
            const rtl = document.documentElement.dir === "rtl";
            if (dx < 0) {
              if (rtl) this.prevPage(); else this.nextPage();
            } else {
              if (rtl) this.nextPage(); else this.prevPage();
            }
          }
        }
        touchMode = "";
      }, { passive: true });
    },

    esc(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
  };

  window.STORM_READER = Reader;
  window.__stormVolumeKey = function (dir) {
    const shell = document.getElementById("readerShell");
    if (!shell || shell.classList.contains("hidden")) return false;
    const rs = Reader.getSettings();
    if (rs.volume_keys_turn === false) return false;
    if (dir === "up") { Reader.prevPage(); return true; }
    if (dir === "down") { Reader.nextPage(); return true; }
    return false;
  };
})();
