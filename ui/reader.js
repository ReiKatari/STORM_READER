/* STORM READER - Multi-Engine Reader (Reflowable, Offline PDF.js, Offline DjVu.js, Comic/Manga CBZ) */
(function () {
  "use strict";

  const Reader = {
    tabs: [], // [{ bookId, book, content, chapterIdx, pageIdx, totalChPages, scrollRatio, pdfDoc, djvuDoc, pdfPage, djvuPage, comicPage, history: [] }]
    activeId: null,
    drawerMode: null, // null | 'toc' | 'bookmarks' | 'search' | 'settings' | 'tts'
    autoScrollActive: false,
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

    async openBook(book) {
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
          const err = await resp.json().catch(() => ({ error: resp.statusText }));
          throw new Error(err.error || "Failed to load book");
        }
        const content = await resp.json();
        const tab = {
          bookId: book.id,
          book: book,
          content: content,
          chapterIdx: Math.min(book.current_chapter || 0, Math.max(0, (content.chapters || []).length - 1)),
          pageIdx: 0,
          totalChPages: 1,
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
        if (tab.pdfDoc) {
          try { if (typeof tab.pdfDoc.destroy === "function") tab.pdfDoc.destroy(); else if (typeof tab.pdfDoc.cleanup === "function") tab.pdfDoc.cleanup(); } catch {}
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
      this.setZen(false);
      this.syncKeepScreenOn(false);
      document.body.classList.remove("reader-active");
      const shell = document.getElementById("readerShell");
      shell.classList.add("hidden");
      shell.classList.remove("reader-chrome-hidden");
      document.getElementById("selPopover").classList.add("hidden");
      document.getElementById("footnotePopover").classList.add("hidden");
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
      shell.classList.remove("paper-sync", "paper-day", "paper-sepia", "paper-twilight", "paper-oled");
      shell.classList.add("paper-" + (rs.paper_theme || "sync"));

      const fontObj = (window.STORM_READER_FONTS || []).find((f) => f.id === rs.font_family) || window.STORM_READER_FONTS[0];
      shell.style.setProperty("--r-font", fontObj ? fontObj.css : "Georgia, serif");
      shell.style.setProperty("--r-size", (rs.font_size || 18) + "px");
      shell.style.setProperty("--r-weight", String(rs.font_weight || 400));
      shell.style.setProperty("--r-lh", String(rs.line_height || 1.65));
      shell.style.setProperty("--r-p-gap", (rs.paragraph_spacing ?? 0.65) + "em");
      shell.style.setProperty("--r-indent", (rs.first_line_indent ?? 1.5) + "em");
      shell.style.setProperty("--r-margin", (rs.margin_x ?? 8) + "vw");
      shell.style.setProperty("--r-align", rs.text_align || "justify");
      shell.style.setProperty("--r-ls", (rs.letter_spacing || 0) + "px");
      shell.style.setProperty("--r-hyphens", rs.hyphens === false ? "none" : "auto");
      shell.style.setProperty("--r-bright", String(rs.brightness ?? 1.0));
      shell.style.setProperty("--r-warmth", String(rs.warmth || 0));

      const showBars = rs.show_header_footer !== false;
      document.getElementById("readerBottombar").classList.toggle("hidden", !showBars && !this.zenMode);
      const ruler = document.getElementById("readingRuler");
      if (ruler) ruler.classList.toggle("hidden", !rs.reading_ruler);
    },

    renderTabs() {
      const el = document.getElementById("readerTabs");
      el.innerHTML = this.tabs
        .map(
          (tab) => `<div class="reader-tab ${tab.bookId === this.activeId ? "active" : ""}" data-tab-id="${tab.bookId}">
            <span class="rt-title">${this.esc(tab.content.title || tab.book.title)}</span>
            <button class="reader-tab-close" data-close-id="${tab.bookId}" type="button">x</button>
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

    renderReflow(tab) {
      const root = document.getElementById("readerCanvasRoot");
      const rs = this.getSettings();
      const ch = (tab.content.chapters || [])[tab.chapterIdx];
      if (!ch) {
        root.innerHTML = `<div style="padding:40px;opacity:0.7">${this.esc(this.t("empty_book_content"))}</div>`;
        return;
      }

      const mode = rs.layout_mode || "paginated";
      const htmlWithHighlights = this.applyHighlightsToHtml(tab.bookId, tab.chapterIdx, ch.html);

      if (mode === "scroll") {
        root.innerHTML = `<div class="reader-content-scroll" id="rScrollBox"><article class="reader-prose" id="rProse">${htmlWithHighlights}</article></div>`;
        const box = document.getElementById("rScrollBox");
        requestAnimationFrame(() => {
          if (tab.scrollRatio > 0) {
            box.scrollTop = Math.floor((box.scrollHeight - box.clientHeight) * tab.scrollRatio);
          }
        });
        box.addEventListener("scroll", () => {
          const max = Math.max(1, box.scrollHeight - box.clientHeight);
          tab.scrollRatio = Math.min(1, Math.max(0, box.scrollTop / max));
          this.updateBottomBar(tab);
        });
      } else {
        root.innerHTML = `<div class="reader-content-paged" id="rPagedBox"><div class="reader-columns reader-prose ${mode === "spread" ? "spread-2" : ""}" id="rCols">${htmlWithHighlights}</div></div>`;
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
              document.getElementById("footnoteText").textContent = note;
              document.getElementById("footnotePopover").classList.remove("hidden");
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
      }
    },

    recalcColumns(tab, colsCount) {
      const box = document.getElementById("rPagedBox");
      const cols = document.getElementById("rCols");
      if (!box || !cols) return;
      const cs = getComputedStyle(box);
      const innerW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const gap = 56;
      const colW = colsCount === 2 ? Math.max(220, Math.floor((innerW - gap) / 2)) : Math.max(260, Math.floor(innerW));
      cols.style.columnWidth = colW + "px";
      cols.style.columnGap = gap + "px";

      requestAnimationFrame(() => {
        const stride = innerW + gap;
        const totalW = cols.scrollWidth;
        tab.totalChPages = Math.max(1, Math.ceil((totalW + gap) / Math.max(1, stride)));
        if (tab.pageIdx >= tab.totalChPages) tab.pageIdx = Math.max(0, tab.totalChPages - 1);
        cols.style.transform = `translateX(${-tab.pageIdx * stride}px)`;
        this.updateBottomBar(tab);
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
          const needle = a.quote_text;
          const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT, null);
          let node;
          while ((node = walker.nextNode())) {
            const parent = node.parentNode;
            if (!parent || parent.nodeName === "MARK" || parent.nodeName === "SCRIPT" || parent.nodeName === "STYLE") continue;
            const idx = node.nodeValue.indexOf(needle);
            if (idx >= 0) {
              const range = document.createRange();
              range.setStart(node, idx);
              range.setEnd(node, idx + needle.length);
              const mark = document.createElement("mark");
              mark.className = "hl-" + (["yellow", "green", "cyan", "violet", "rose"].includes(a.color) ? a.color : "yellow");
              if (a.note_text) mark.title = a.note_text;
              try {
                range.surroundContents(mark);
              } catch {
                const frag = range.extractContents();
                mark.appendChild(frag);
                range.insertNode(mark);
              }
              break;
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

    async renderPdf(tab) {
      const seq = (tab.renderSeq = (tab.renderSeq || 0) + 1);
      const root = document.getElementById("readerCanvasRoot");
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
              } catch {}
              toc.push({ title: item.title || this.t("reader_toc"), chapter_index: pnum - 1, level: 0, is_page: true, page: pnum });
            }
            tab.content.toc = toc;
          }
        } catch {}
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
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (tab.renderSeq !== seq) return;

        let displayCanvas = canvas;
        if (rs.pdf_auto_crop) {
          displayCanvas = this.autoCropCanvas(canvas);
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
      tab.djvuPage = Math.max(1, Math.min(tab.content.total_pages || 1, tab.djvuPage));
      const page = await tab.djvuDoc.getPage(tab.djvuPage);
      if (tab.renderSeq !== seq) return;
      const imgData = page.getImageData();
      let canvas = document.createElement("canvas");
      canvas.width = imgData.width;
      canvas.height = imgData.height;
      canvas.getContext("2d").putImageData(imgData, 0, 0);
      if (rs.pdf_auto_crop) canvas = this.autoCropCanvas(canvas);
      const zoom = rs.pdf_zoom || 1.0;
      canvas.style.maxWidth = Math.round(92 * zoom) + "%";
      canvas.style.height = "auto";
      canvas.style.display = "block";

      root.innerHTML = `<div class="fixed-stage"><div class="pdf-page-box" id="djvuBox"></div></div>`;
      document.getElementById("djvuBox").appendChild(canvas);

      if (tab.djvuPage === 1 && !tab.coverCaptured) {
        tab.coverCaptured = true;
        this.uploadCoverSnapshot(tab.bookId, canvas);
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
        fetch(`/api/book/${encodeURIComponent(bookId)}/cover-snapshot`, {
          method: "POST",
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
        if (tab.djvuPage < (tab.content.total_pages || 1)) {
          tab.djvuPage += 1;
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
        tab.djvuPage = Math.max(1, tab.djvuPage - 1);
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

    openRsvp() {
      const tab = this.getActive();
      if (!tab) return;
      const prose = document.getElementById("rCols") || document.getElementById("rProse");
      let rawText = "";
      if (prose) {
        rawText = (prose.innerText || prose.textContent || "").trim();
      } else if (tab.content && tab.content.chapters && tab.content.chapters[tab.chapterIdx]) {
        const tmp = document.createElement("div");
        tmp.innerHTML = tab.content.chapters[tab.chapterIdx].html || "";
        rawText = (tmp.textContent || "").trim();
      }
      const words = rawText.split(/\s+/).filter(Boolean);
      if (!words.length) return;
      this._rsvpWords = words;
      this._rsvpIdx = 0;
      this._rsvpPlaying = false;
      this._rsvpWpm = this._rsvpWpm || Math.max(150, Math.min(900, this.getSettings().reading_wpm || 320));
      document.getElementById("rsvpWpm").value = String(this._rsvpWpm);
      document.getElementById("rsvpWpmVal").textContent = String(this._rsvpWpm);
      window.stormSyncRange && window.stormSyncRange(document.getElementById("rsvpWpm"));
      document.getElementById("rsvpOverlay").classList.remove("hidden");
      this.renderRsvpWord();
      this.toggleRsvpPlay(true);
    },

    renderRsvpWord() {
      const words = this._rsvpWords || [];
      const wEl = document.getElementById("rsvpWord");
      const cEl = document.getElementById("rsvpCounter");
      if (!wEl || !words.length) return;
      const idx = Math.max(0, Math.min(words.length - 1, this._rsvpIdx || 0));
      this._rsvpIdx = idx;
      const word = words[idx];
      const chars = Array.from(word);
      const orp = chars.length <= 1 ? 0 : chars.length <= 5 ? 1 : chars.length <= 9 ? 2 : 3;
      const pre = this.esc(chars.slice(0, orp).join(""));
      const mid = this.esc(chars[orp] || "");
      const post = this.esc(chars.slice(orp + 1).join(""));
      wEl.innerHTML = `${pre}<span class="rsvp-orp">${mid}</span>${post}`;
      if (cEl) cEl.textContent = `${idx + 1} / ${words.length}`;
      const pBtn = document.getElementById("btnRsvpPlay");
      if (pBtn) pBtn.textContent = this.t(this._rsvpPlaying ? "rsvp_pause" : "rsvp_play");
    },

    toggleRsvpPlay(forceState) {
      this._rsvpPlaying = typeof forceState === "boolean" ? forceState : !this._rsvpPlaying;
      if (this._rsvpTimer) { clearTimeout(this._rsvpTimer); this._rsvpTimer = 0; }
      this.renderRsvpWord();
      if (!this._rsvpPlaying) return;
      const step = () => {
        if (!this._rsvpPlaying) return;
        const words = this._rsvpWords || [];
        if (this._rsvpIdx >= words.length - 1) {
          this._rsvpPlaying = false;
          this.renderRsvpWord();
          return;
        }
        const cur = words[this._rsvpIdx] || "";
        let delay = 60000 / Math.max(150, this._rsvpWpm || 320);
        if (/[.!?…]$/.test(cur)) delay *= 1.8;
        else if (/[,;:]$/.test(cur)) delay *= 1.35;
        else if (cur.length > 10) delay *= 1.2;
        this._rsvpIdx += 1;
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
    },

    openTimerModal() {
      const app = window.STORM_APP;
      if (!app || !app.openModal) return;
      app.openModal(`<div class="modal-head"><h3>${app.esc(this.t("reader_timer"))}</h3><button class="col-act-btn" id="mClose" type="button">x</button></div>
        <div class="modal-body" style="flex-direction:row;flex-wrap:wrap;justify-content:center;gap:10px">
          <button class="btn-3d btn-primary" data-tmin="15" type="button">15 min</button>
          <button class="btn-3d btn-primary" data-tmin="25" type="button">25 min</button>
          <button class="btn-3d btn-primary" data-tmin="45" type="button">45 min</button>
          <button class="btn-3d btn-ghost" data-tmin="0" type="button">${app.esc(this.t("timer_off"))}</button>
        </div>`, "modal-sm");
      document.getElementById("mClose").onclick = () => app.closeModal();
      document.querySelectorAll("[data-tmin]").forEach((btn) => {
        btn.onclick = () => {
          const mins = Number(btn.dataset.tmin || 0);
          this.startFocusTimer(mins);
          app.closeModal();
        };
      });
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
      if (this.drawerMode === mode) {
        this.drawerMode = null;
        drawer.classList.add("hidden");
        return;
      }
      this.drawerMode = mode;
      drawer.classList.remove("hidden");
      this.renderDrawer();
    },

    renderDrawer() {
      const drawer = document.getElementById("readerDrawer");
      const tab = this.getActive();
      if (!tab) return;
      const rs = this.getSettings();

      if (this.drawerMode === "toc") {
        const toc = tab.content.toc || [];
        drawer.innerHTML = `<h3>${this.t("reader_toc")}</h3><div class="toc-list">${
          toc.length
            ? toc
                .map(
                  (e) => `<button class="toc-item ${e.chapter_index === tab.chapterIdx ? "active" : ""}" style="padding-left:${9 + (e.level || 0) * 14}px" data-ch="${e.chapter_index}" data-pg="${e.page || ""}">${this.esc(e.title)}</button>`
                )
                .join("")
            : `<div style="opacity:0.7;font-size:12px">-</div>`
        }</div>`;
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
        drawer.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center">
          <h3>${this.t("reader_bookmarks")}</h3>
          <button class="btn-3d btn-sm btn-primary" id="btnDrawerAddBm" type="button">+ </button>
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
            else {
              tab.chapterIdx = Number(card.dataset.bmCh || 0);
              tab.pageIdx = 0;
            }
            this.renderActive();
          });
        });
      } else if (this.drawerMode === "search") {
        drawer.innerHTML = `<h3>${this.t("reader_search")}</h3>
          <div style="display:flex;gap:6px">
            <input class="storm-input" id="rSearchInp" style="flex:1" value="${this.esc(tab.searchQuery)}" placeholder="${this.t("reader_search")}..."/>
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
            tab.chapterIdx = Number(b.dataset.hitCh);
            tab.pageIdx = 0;
            this.renderActive();
          });
        });
      } else if (this.drawerMode === "tts") {
        const voices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
        drawer.innerHTML = `<h3>${this.t("reader_tts")}</h3>
          <div class="setting-row"><label>${this.t("tts_voice")}</label>
            <select class="storm-select" id="ttsVoice">${voices.map((v) => `<option value="${this.esc(v.name)}" ${rs.tts_voice === v.name ? "selected" : ""}>${this.esc(v.name)} (${v.lang})</option>`).join("")}</select>
          </div>
          <div class="setting-row"><label>${this.t("tts_rate")}: ${rs.tts_rate || 1.0}x</label>
            <input type="range" id="ttsRate" min="0.5" max="2.2" step="0.1" value="${rs.tts_rate || 1.0}"/>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-3d btn-sm btn-primary" id="btnTtsPlay" type="button">${this.t("tts_play")}</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnTtsPause" type="button">${this.t("tts_pause")}</button>
            <button class="btn-3d btn-sm btn-danger" id="btnTtsStop" type="button">${this.t("tts_stop")}</button>
          </div>`;
        document.getElementById("ttsVoice").onchange = (e) => this.patchReader({ tts_voice: e.target.value });
        document.getElementById("ttsRate").oninput = (e) => this.patchReader({ tts_rate: Number(e.target.value) });
        document.getElementById("btnTtsPlay").onclick = () => this.speakCurrentChapter();
        document.getElementById("btnTtsPause").onclick = () => window.speechSynthesis && window.speechSynthesis.pause();
        document.getElementById("btnTtsStop").onclick = () => this.stopTts();
      } else if (this.drawerMode === "settings") {
        drawer.innerHTML = `<h3>${this.t("reader_settings")}</h3>
          <div class="setting-row"><label>${this.t("reader_paper")}</label>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${["sync", "day", "sepia", "twilight", "oled"]
                .map((p) => `<button class="chip ${rs.paper_theme === p ? "active" : ""}" data-paper="${p}" type="button">${this.t("paper_" + p)}</button>`)
                .join("")}
            </div>
          </div>
          <div class="setting-row"><label>${this.t("reader_layout")}</label>
            <div style="display:flex;gap:4px;flex-wrap:wrap">
              ${["paginated", "spread", "scroll"]
                .map((m) => `<button class="chip ${rs.layout_mode === m ? "active" : ""}" data-layout="${m}" type="button">${this.t("layout_" + m)}</button>`)
                .join("")}
            </div>
          </div>
          <div class="setting-row"><label>${this.t("reader_font")}</label>
            <select class="storm-select" id="rsFont">${(window.STORM_READER_FONTS || []).map((f) => `<option value="${f.id}" ${rs.font_family === f.id ? "selected" : ""}>${f.label}</option>`).join("")}</select>
          </div>
          <div class="setting-row"><label>${this.t("reader_font_size")}: ${rs.font_size || 18}px</label>
            <input type="range" id="rsSize" min="12" max="40" step="1" value="${rs.font_size || 18}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_line_height")}: ${rs.line_height || 1.65}</label>
            <input type="range" id="rsLh" min="1.1" max="2.4" step="0.05" value="${rs.line_height || 1.65}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_margins")}: ${rs.margin_x ?? 8}vw</label>
            <input type="range" id="rsMargin" min="2" max="22" step="1" value="${rs.margin_x ?? 8}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_indent")}: ${rs.first_line_indent ?? 1.5}em</label>
            <input type="range" id="rsIndent" min="0" max="3" step="0.25" value="${rs.first_line_indent ?? 1.5}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_p_gap")}: ${rs.paragraph_spacing ?? 0.65}em</label>
            <input type="range" id="rsPGap" min="0" max="1.6" step="0.05" value="${rs.paragraph_spacing ?? 0.65}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_letter_spacing")}: ${rs.letter_spacing ?? 0}px</label>
            <input type="range" id="rsLs" min="-0.5" max="2.5" step="0.1" value="${rs.letter_spacing ?? 0}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_brightness")}: ${Math.round((rs.brightness ?? 1) * 100)}%</label>
            <input type="range" id="rsBright" min="0.4" max="1.2" step="0.05" value="${rs.brightness ?? 1}"/>
          </div>
          <div class="setting-row"><label>${this.t("reader_warmth")}: ${Math.round((rs.warmth || 0) * 100)}%</label>
            <input type="range" id="rsWarm" min="0" max="0.45" step="0.03" value="${rs.warmth || 0}"/>
          </div>
          <label class="pub-check"><input type="checkbox" id="rsHyphens" ${rs.hyphens !== false ? "checked" : ""}/> ${this.t("reader_hyphens")}</label>
          <label class="pub-check"><input type="checkbox" id="rsBionic" ${rs.bionic_reading ? "checked" : ""}/> ${this.t("reader_bionic")}</label>
          <label class="pub-check"><input type="checkbox" id="rsRuler" ${rs.reading_ruler ? "checked" : ""}/> ${this.t("reader_ruler")}</label>
          <div class="setting-row-inline"><span>${this.t("reader_align")}</span>
            <select class="storm-select" id="rsAlign" style="height:30px">
              <option value="justify" ${rs.text_align === "justify" ? "selected" : ""}>${this.t("align_justify")}</option>
              <option value="left" ${rs.text_align === "left" ? "selected" : ""}>${this.t("align_left")}</option>
            </select>
          </div>
          ${tab.content.mode === "pdf" || tab.content.mode === "djvu" ? `
            <div class="setting-row"><label>${this.t("reader_zoom")}: ${Math.round((rs.pdf_zoom || 1) * 100)}%</label>
              <input type="range" id="rsPdfZoom" min="0.6" max="2.4" step="0.1" value="${rs.pdf_zoom || 1}"/>
            </div>
            <label class="pub-check"><input type="checkbox" id="rsAutoCrop" ${rs.pdf_auto_crop ? "checked" : ""}/> ${this.t("reader_autocrop")}</label>
          ` : ""}
          ${tab.content.mode === "comic" ? `
            <div class="setting-row-inline"><span>${this.t("reader_comic_dir")}</span>
              <select class="storm-select" id="rsComicDir" style="height:30px">
                <option value="ltr" ${rs.comic_direction === "ltr" ? "selected" : ""}>${this.esc(this.t("comic_ltr"))}</option>
                <option value="rtl" ${rs.comic_direction === "rtl" ? "selected" : ""}>${this.esc(this.t("comic_rtl"))}</option>
              </select>
            </div>
            <div class="setting-row-inline"><span>${this.t("reader_comic_fit")}</span>
              <select class="storm-select" id="rsComicFit" style="height:30px">
                <option value="page" ${rs.comic_fit === "page" ? "selected" : ""}>${this.esc(this.t("comic_fit_page"))}</option>
                <option value="width" ${rs.comic_fit === "width" ? "selected" : ""}>${this.esc(this.t("comic_fit_width"))}</option>
                <option value="webtoon" ${rs.comic_fit === "webtoon" ? "selected" : ""}>${this.esc(this.t("comic_fit_webtoon"))}</option>
              </select>
            </div>
          ` : ""}`;

        drawer.querySelectorAll("[data-paper]").forEach((b) => (b.onclick = () => this.patchReader({ paper_theme: b.dataset.paper }, false)));
        drawer.querySelectorAll("[data-layout]").forEach((b) => (b.onclick = () => this.patchReader({ layout_mode: b.dataset.layout }, true)));
        document.getElementById("rsFont").onchange = (e) => this.patchReader({ font_family: e.target.value }, true);
        document.getElementById("rsSize").oninput = (e) => this.patchReader({ font_size: Number(e.target.value) }, true);
        document.getElementById("rsLh").oninput = (e) => this.patchReader({ line_height: Number(e.target.value) }, true);
        document.getElementById("rsMargin").oninput = (e) => this.patchReader({ margin_x: Number(e.target.value) }, true);
        document.getElementById("rsIndent").oninput = (e) => this.patchReader({ first_line_indent: Number(e.target.value) }, false);
        document.getElementById("rsPGap").oninput = (e) => this.patchReader({ paragraph_spacing: Number(e.target.value) }, false);
        document.getElementById("rsLs").oninput = (e) => this.patchReader({ letter_spacing: Number(e.target.value) }, false);
        document.getElementById("rsBright").oninput = (e) => this.patchReader({ brightness: Number(e.target.value) }, false);
        document.getElementById("rsWarm").oninput = (e) => this.patchReader({ warmth: Number(e.target.value) }, false);
        document.getElementById("rsHyphens").onchange = (e) => this.patchReader({ hyphens: e.target.checked }, false);
        document.getElementById("rsBionic").onchange = (e) => this.patchReader({ bionic_reading: e.target.checked }, true);
        document.getElementById("rsRuler").onchange = (e) => this.patchReader({ reading_ruler: e.target.checked }, false);
        document.getElementById("rsAlign").onchange = (e) => this.patchReader({ text_align: e.target.value }, false);
        const pz = document.getElementById("rsPdfZoom");
        if (pz) pz.oninput = (e) => this.patchReader({ pdf_zoom: Number(e.target.value) }, true);
        const ac = document.getElementById("rsAutoCrop");
        if (ac) ac.onchange = (e) => this.patchReader({ pdf_auto_crop: e.target.checked }, true);
        const cd = document.getElementById("rsComicDir");
        if (cd) cd.onchange = (e) => this.patchReader({ comic_direction: e.target.value }, true);
        const cf = document.getElementById("rsComicFit");
        if (cf) cf.onchange = (e) => this.patchReader({ comic_fit: e.target.value }, true);
      }
      window.stormSyncAllRanges && window.stormSyncAllRanges(drawer);
    },

    patchReader(patch, rerenderContent) {
      if (!window.STORM_APP) return;
      const st = window.STORM_APP.state.settings;
      st.reader = Object.assign({}, st.reader, patch);
      this.ipc("update_settings", st);
      this.applyVisualSettings();
      if (rerenderContent) this.renderActive();
      if (this.drawerMode === "settings") this.renderDrawer();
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
        page_number: tab.content.mode === "pdf" ? tab.pdfPage : tab.content.mode === "djvu" ? tab.djvuPage : tab.pageIdx + 1,
        offset_ratio: this.computeProgress(tab),
        quote_text: "",
        note_text: "",
        chapter_title: ch ? ch.title : `${this.t("reader_page")} ${tab.pdfPage || tab.djvuPage || 1}`,
        created_at: new Date().toISOString(),
      });
      window.__stormToast && window.__stormToast("success", this.t("reader_add_bookmark"));
    },

    speakText(text) {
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
      const prose = document.getElementById("rCols") || document.getElementById("rProse");
      if (prose) this.speakText(prose.innerText || prose.textContent || "");
    },

    stopTts() {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    },

    toggleAutoScroll() {
      if (this.autoScrollActive) {
        this.stopAutoScroll();
      } else {
        this.autoScrollActive = true;
        document.getElementById("btnReaderAutoScroll").classList.add("active");
        this.lastFrameTs = performance.now();
        const step = (ts) => {
          if (!this.autoScrollActive) return;
          const dt = (ts - this.lastFrameTs) / 1000;
          this.lastFrameTs = ts;
          const box = document.getElementById("rScrollBox") || document.getElementById("fixedStage");
          if (box) box.scrollTop += ((this.getSettings().autoscroll_speed || 35) * dt);
          this.autoScrollRaf = requestAnimationFrame(step);
        };
        this.autoScrollRaf = requestAnimationFrame(step);
      }
    },

    stopAutoScroll() {
      this.autoScrollActive = false;
      if (this.autoScrollRaf) cancelAnimationFrame(this.autoScrollRaf);
      const b = document.getElementById("btnReaderAutoScroll");
      if (b) b.classList.remove("active");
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
      } catch {}
    },

    toggleMobileChrome() {
      const shell = document.getElementById("readerShell");
      const hidden = shell.classList.toggle("reader-chrome-hidden");
      if (window.StormAndroid && window.StormAndroid.setImmersive) {
        window.StormAndroid.setImmersive(hidden);
      }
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
      document.getElementById("btnReaderTts").onclick = () => this.toggleDrawer("tts");
      document.getElementById("btnRsvpClose").onclick = () => this.closeRsvp();
      document.getElementById("btnRsvpPlay").onclick = () => this.toggleRsvpPlay();
      document.getElementById("btnRsvpPrev").onclick = () => this.jumpRsvpSentence(-1);
      document.getElementById("btnRsvpNext").onclick = () => this.jumpRsvpSentence(1);
      document.getElementById("rsvpWpm").oninput = (e) => {
        this._rsvpWpm = Number(e.target.value);
        document.getElementById("rsvpWpmVal").textContent = String(this._rsvpWpm);
        window.stormSyncRange && window.stormSyncRange(e.target);
        this.patchReader({ reading_wpm: this._rsvpWpm }, false);
      };
      document.getElementById("btnReaderAutoScroll").onclick = () => this.toggleAutoScroll();
      document.getElementById("btnReaderSettings").onclick = () => this.toggleDrawer("settings");
      document.getElementById("btnReaderZen").onclick = () => this.setZen(!this.zenMode);
      document.getElementById("tapPrev").onclick = () => this.prevPage();
      document.getElementById("tapNext").onclick = () => this.nextPage();
      const tapCenter = document.getElementById("tapCenter");
      if (tapCenter) {
        tapCenter.onclick = () => {
          const sel = window.getSelection();
          if (sel && sel.toString().trim().length > 0) return;
          this.toggleMobileChrome();
        };
      }
      document.getElementById("btnCloseFootnote").onclick = () => document.getElementById("footnotePopover").classList.add("hidden");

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

      // Selection Highlight Popover
      const vp = document.getElementById("readerViewport");
      vp.addEventListener("mouseup", () => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        const pop = document.getElementById("selPopover");
        if (text.length < 3 || !this.getActive()) {
          pop.classList.add("hidden");
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        pop.style.left = Math.max(12, Math.min(window.innerWidth - 360, rect.left)) + "px";
        pop.style.top = Math.max(52, rect.top - 48) + "px";
        pop.classList.remove("hidden");
        pop.dataset.quote = text;
      });

      document.querySelectorAll("#selPopover .hl-dot").forEach((dot) => {
        dot.addEventListener("click", () => {
          const tab = this.getActive();
          const quote = document.getElementById("selPopover").dataset.quote || "";
          if (!tab || !quote) return;
          const ch = (tab.content.chapters || [])[tab.chapterIdx];
          this.ipc("add_annotation", {
            id: "",
            book_id: tab.bookId,
            kind: "highlight",
            color: dot.dataset.c,
            chapter_index: tab.chapterIdx,
            page_number: tab.pageIdx + 1,
            offset_ratio: this.computeProgress(tab),
            quote_text: quote,
            note_text: "",
            chapter_title: ch ? ch.title : "",
            created_at: new Date().toISOString(),
          });
          document.getElementById("selPopover").classList.add("hidden");
          window.getSelection().removeAllRanges();
          setTimeout(() => this.renderActive(), 80);
        });
      });

      document.getElementById("btnSelNote").onclick = () => {
        const tab = this.getActive();
        const quote = document.getElementById("selPopover").dataset.quote || "";
        if (!tab || !quote) return;
        document.getElementById("selPopover").classList.add("hidden");
        const ch = (tab.content.chapters || [])[tab.chapterIdx];
        const saveNote = (note) => {
          this.ipc("add_annotation", {
            id: "",
            book_id: tab.bookId,
            kind: "highlight",
            color: "violet",
            chapter_index: tab.chapterIdx,
            page_number: tab.pageIdx + 1,
            offset_ratio: this.computeProgress(tab),
            quote_text: quote,
            note_text: note || "",
            chapter_title: ch ? ch.title : "",
            created_at: new Date().toISOString(),
          });
          setTimeout(() => this.renderActive(), 80);
        };
        if (window.STORM_APP && window.STORM_APP.stormPrompt) {
          window.STORM_APP.stormPrompt(this.t("hl_note"), "", saveNote);
        } else {
          saveNote("");
        }
      };
      document.getElementById("btnSelCopy").onclick = () => {
        const quote = document.getElementById("selPopover").dataset.quote || "";
        this.ipc("copy_text", { text: quote });
        document.getElementById("selPopover").classList.add("hidden");
      };
      const cardBtn = document.getElementById("btnSelCard");
      if (cardBtn) {
        cardBtn.onclick = () => {
          const tab = this.getActive();
          const quote = document.getElementById("selPopover").dataset.quote || "";
          document.getElementById("selPopover").classList.add("hidden");
          if (tab && quote && window.STORM_APP && window.STORM_APP.generateQuoteCard) {
            const title = (tab.content && tab.content.title) || (tab.book && tab.book.title) || "";
            const author = (tab.book && tab.book.authors || []).join(", ");
            window.STORM_APP.generateQuoteCard(quote, title, author);
          }
        };
      }
      document.getElementById("btnSelSpeak").onclick = () => {
        this.speakText(document.getElementById("selPopover").dataset.quote || "");
        document.getElementById("selPopover").classList.add("hidden");
      };

      // Reading Ruler follows pointer inside reader viewport
      vp.addEventListener("mousemove", (e) => {
        const ruler = document.getElementById("readingRuler");
        if (!ruler || ruler.classList.contains("hidden")) return;
        const rect = vp.getBoundingClientRect();
        ruler.style.top = Math.max(20, Math.min(rect.height - 20, e.clientY - rect.top)) + "px";
      });

      // Peek chrome in Zen mode
      document.getElementById("readerShell").addEventListener("mousemove", (e) => {
        if (!this.zenMode) return;
        const peek = e.clientY < 56 || e.clientY > window.innerHeight - 56;
        document.getElementById("readerShell").classList.toggle("chrome-peek", peek);
      });

      window.addEventListener("resize", () => {
        const tab = this.getActive();
        if (tab && !document.getElementById("readerShell").classList.contains("hidden")) {
          const rs = this.getSettings();
          if (tab.content.mode === "reflow" && rs.layout_mode !== "scroll") {
            this.recalcColumns(tab, rs.layout_mode === "spread" ? 2 : 1);
          }
        }
      });

      vp.addEventListener("wheel", (e) => {
        const tab = this.getActive();
        if (!tab) return;
        const rs = this.getSettings();
        if (tab.content.mode === "reflow" && rs.layout_mode !== "scroll") {
          e.preventDefault();
          if (e.deltaY > 0) this.nextPage();
          else this.prevPage();
        }
      }, { passive: false });

      // Touch gestures: swipe page turn, left-edge brightness drag, two-finger pinch font/zoom
      let touchStartX = 0, touchStartY = 0, touchMode = "", startBright = 1.0, pinchStartDist = 0, pinchStartSize = 18;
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
          const nextSize = Math.max(12, Math.min(36, Math.round(pinchStartSize * scale)));
          const tab = this.getActive();
          if (tab && tab.content.mode === "reflow") {
            this.patchReader({ font_size: nextSize }, false);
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
