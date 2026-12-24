/* STORM READER - Main Application Controller (Library, Collections, Stats, SelfPub, Settings) */
(function () {
  "use strict";

  const APP = {
    state: {
      version: "1.0.1",
      settings: {
        theme: "midnight",
        accent: "#8b5cf6",
        font: "inter",
        language: "ru",
        ui_scale: 1.0,
        library_view: "grid",
        sort_by: "last_opened_at",
        sort_dir: "desc",
        watch_folders: [],
        daily_goal_minutes: 30,
        skip_duplicates: true,
        auto_scan_on_start: false,
        auto_check_updates: true,
        settings_modal_w: 780,
        settings_modal_h: 540,
        reader: {
          paper_theme: "sync",
          layout_mode: "paginated",
          font_family: "georgia",
          font_size: 18,
          line_height: 1.65,
          margin_x: 8,
          first_line_indent: 1.5,
          text_align: "justify",
          hyphens: true,
          brightness: 1.0,
          warmth: 0.0,
          comic_direction: "ltr",
          comic_fit: "page",
          pdf_auto_crop: false,
          pdf_zoom: 1.0,
          tts_rate: 1.0,
          autoscroll_speed: 35,
          show_header_footer: true,
          show_clock: true,
        },
      },
      books: [],
      collections: [],
      annotations: [],
      stats: { daily_log: {}, total_read_secs: 0, total_pages_read: 0, books_finished: 0, current_streak_days: 0, best_streak_days: 0 },
      selfpub: { authenticated: false, email: "", author_name: "" },
      update_info: null,
      data_dir: "",
      is_portable: false,
    },
    nav: "all", // all | reading | favorites | to_read | finished | trash | authors | series | folders | quotes | stats | publish | col:<id>
    search: "",
    formatFilter: "all",
    selectedIds: new Set(),
    settingsTab: "appearance",
    pub: {
      bookId: "",
      editorUrl: "",
      remoteState: "unpublished",
      remoteBooks: [],
      preview: null,
      selectedChapters: null,
      opts: {
        skip_cover_and_titlepage: true,
        include_images: true,
        include_captions: false,
        include_footnotes: true,
        normalize_hyphens: true,
        update_title_block: false,
        insert_trial_end_after_chapter: null,
      },
      showCookieBox: false,
      pushing: false,
      progressPct: 0,
      progressMsg: "",
      lastResult: null,
    },

    ipc(cmd, payload) {
      if (window.ipc && window.ipc.postMessage) {
        window.ipc.postMessage(JSON.stringify({ cmd, payload: payload || {} }));
      }
    },

    lang() {
      return this.state.settings.language || "ru";
    },

    t(key) {
      return window.stormT(this.lang(), key);
    },

    esc(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    },

    fmtSize(bytes) {
      if (!bytes) return "0 B";
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
      return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    },

    applyTheme() {
      const s = this.state.settings;
      document.body.className = "theme-" + (s.theme || "midnight");
      const acc = (window.STORM_ACCENTS || []).find((a) => a.hex.toLowerCase() === (s.accent || "").toLowerCase()) || window.STORM_ACCENTS[0];
      document.documentElement.style.setProperty("--accent", acc.hex);
      document.documentElement.style.setProperty("--accent-rgb", acc.rgb);
      const [ar, ag, ab] = acc.rgb.split(",").map((x) => Number(x.trim()));
      const accFg = (0.299 * ar + 0.587 * ag + 0.114 * ab) > 175 ? "#0f172a" : "#ffffff";
      document.documentElement.style.setProperty("--accent-fg", accFg);
      const font = (window.STORM_UI_FONTS || []).find((f) => f.id === s.font) || window.STORM_UI_FONTS[0];
      document.documentElement.style.setProperty("--font-family", font.css);
      document.body.style.fontFamily = font.css;
      document.documentElement.style.setProperty("--ui-scale", String(s.ui_scale || 1));

      document.getElementById("titleText").textContent = `STORM READER ${this.state.version}`;
      document.title = `STORM READER ${this.state.version}`;
      document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = this.t(el.dataset.i18n);
      });
      if (s.sidebar_collapsed) {
        document.getElementById("sidebar").classList.add("collapsed");
      } else {
        document.getElementById("sidebar").classList.remove("collapsed");
      }
      if (window.STORM_READER) window.STORM_READER.applyVisualSettings();
    },

    updateSidebar() {
      const books = this.state.books;
      const alive = books.filter((b) => b.status !== "trash");
      document.getElementById("headerBookCount").textContent = String(alive.length);
      document.getElementById("badgeAll").textContent = String(alive.length);
      document.getElementById("badgeReading").textContent = String(alive.filter((b) => b.status === "reading").length);
      document.getElementById("badgeFav").textContent = String(alive.filter((b) => b.favorite).length);
      document.getElementById("badgeToRead").textContent = String(alive.filter((b) => b.status === "to_read").length);
      document.getElementById("badgeFinished").textContent = String(alive.filter((b) => b.status === "finished").length);
      document.getElementById("badgeTrash").textContent = String(books.filter((b) => b.status === "trash").length);
      document.getElementById("badgeQuotes").textContent = String((this.state.annotations || []).length);

      const upd = this.state.update_info;
      const pill = document.getElementById("btnUpdatePill");
      if (upd && upd.has_update) {
        pill.classList.remove("hidden");
        pill.textContent = `${this.t("update_available")} ${upd.latest_version}`;
      } else {
        pill.classList.add("hidden");
      }

      document.querySelectorAll(".sidebar .nav-pill[data-nav]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.nav === this.nav);
      });

      const colWrap = document.getElementById("sidebarCollections");
      colWrap.innerHTML = (this.state.collections || [])
        .map((c) => {
          const cnt = alive.filter((b) => (b.collection_ids || []).includes(c.id)).length;
          const active = this.nav === "col:" + c.id;
          return `<div class="col-row">
            <button class="nav-pill ${active ? "active" : ""}" data-nav="col:${c.id}" type="button" style="flex:1;min-width:0">
              <span class="col-dot" style="background:${this.esc(c.color)};color:${this.esc(c.color)}"></span>
              <span class="nav-label">${this.esc(c.name)}</span>
              <span class="nav-badge">${cnt}</span>
            </button>
            <div class="col-actions">
              <button class="col-act-btn" data-edit-col="${c.id}" type="button" title="${this.t("edit")}">*</button>
              <button class="col-act-btn danger" data-del-col="${c.id}" type="button" title="${this.t("delete")}">x</button>
            </div>
          </div>`;
        })
        .join("");

      colWrap.querySelectorAll("[data-nav]").forEach((btn) => {
        btn.onclick = () => {
          this.nav = btn.dataset.nav;
          this.selectedIds.clear();
          this.render();
        };
      });
      colWrap.querySelectorAll("[data-edit-col]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const c = this.state.collections.find((x) => x.id === btn.dataset.editCol);
          if (c) this.openCollectionModal(c);
        };
      });
      colWrap.querySelectorAll("[data-del-col]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const cid = btn.dataset.delCol;
          if (confirm(this.t("delete") + "?")) {
            this.ipc("delete_collection", { id: cid });
            if (this.nav === "col:" + cid) this.nav = "all";
          }
        };
      });
    },

    filteredBooks() {
      let list = this.state.books.slice();
      if (this.nav === "trash") list = list.filter((b) => b.status === "trash");
      else list = list.filter((b) => b.status !== "trash");

      if (this.nav === "reading") list = list.filter((b) => b.status === "reading");
      else if (this.nav === "favorites") list = list.filter((b) => b.favorite);
      else if (this.nav === "to_read") list = list.filter((b) => b.status === "to_read");
      else if (this.nav === "finished") list = list.filter((b) => b.status === "finished");
      else if (this.nav.startsWith("col:")) {
        const cid = this.nav.slice(4);
        list = list.filter((b) => (b.collection_ids || []).includes(cid));
      }

      if (this.formatFilter !== "all") {
        list = list.filter((b) => b.format === this.formatFilter);
      }

      const q = this.search.trim().toLowerCase();
      if (q) {
        list = list.filter((b) => {
          const hay = [b.title, ...(b.authors || []), b.series || "", ...(b.tags || []), b.format, b.file_name]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });
      }

      const by = this.state.settings.sort_by || "last_opened_at";
      const dir = this.state.settings.sort_dir === "asc" ? 1 : -1;
      list.sort((a, b) => {
        let av = a[by];
        let bv = b[by];
        if (by === "author") {
          av = (a.authors || [])[0] || "";
          bv = (b.authors || [])[0] || "";
        }
        if (typeof av === "number" || typeof bv === "number") return ((av || 0) - (bv || 0)) * dir;
        return String(av || "").localeCompare(String(bv || "")) * dir;
      });
      return list;
    },

    coverHtml(b, cls) {
      if (b.has_cover) {
        return `<img class="${cls || ""}" src="/api/cover/${encodeURIComponent(b.id)}" alt="${this.esc(b.title)}" loading="lazy"/>`;
      }
      return `<div class="book-cover-fallback" style="background-color:${this.esc(b.cover_color || "#4c1d95")}">
        <span class="fb-title">${this.esc(b.title)}</span>
        <span class="fb-author">${this.esc((b.authors || [])[0] || b.format.toUpperCase())}</span>
      </div>`;
    },

    render() {
      this.applyTheme();
      this.updateSidebar();
      const root = document.getElementById("mainScroll");

      if (this.nav === "authors") this.renderAuthors(root);
      else if (this.nav === "series") this.renderSeries(root);
      else if (this.nav === "folders") this.renderFolders(root);
      else if (this.nav === "quotes") this.renderQuotes(root);
      else if (this.nav === "stats") this.renderStats(root);
      else if (this.nav === "publish") this.renderPublish(root);
      else this.renderLibrary(root);
      window.stormSyncAllRanges && window.stormSyncAllRanges(document);
    },

    renderLibrary(root) {
      const books = this.filteredBooks();
      const formatsPresent = Array.from(new Set(this.state.books.filter((b) => b.status !== "trash").map((b) => b.format))).sort();
      const lastRead = this.state.books
        .filter((b) => b.status !== "trash" && b.last_opened_at)
        .sort((a, b) => String(b.last_opened_at).localeCompare(String(a.last_opened_at)))[0];
      const view = this.state.settings.library_view || "grid";
      const showHero = this.nav === "all" && lastRead && !this.search;

      let html = "";
      if (showHero) {
        const pct = Math.round((lastRead.progress || 0) * 100);
        html += `<section class="card hero-resume">
          <div class="hero-cover" style="background:${this.esc(lastRead.cover_color)}">${lastRead.has_cover ? this.coverHtml(lastRead) : `<span style="font-size:26px;font-weight:900">${this.esc((lastRead.title || "B").trim().charAt(0).toUpperCase())}</span>`}</div>
          <div class="hero-body">
            <div class="hero-kicker">${this.t("continue_reading")}</div>
            <div class="hero-title">${this.esc(lastRead.title)}</div>
            <div class="hero-meta">${this.esc((lastRead.authors || []).join(", ") || lastRead.format.toUpperCase())} - ${pct}%</div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
          <button class="btn-3d btn-primary" id="btnResumeHero" type="button">${this.t("resume_btn")}</button>
        </section>`;
      }

      html += `<div class="lib-toolbar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input class="storm-input" id="libSearch" value="${this.esc(this.search)}" placeholder="${this.t("search_ph")}"/>
        </div>
        <select class="storm-select" id="libSort">
          ${[
            ["last_opened_at", "sort_last_read"],
            ["added_at", "sort_added"],
            ["title", "sort_title"],
            ["author", "sort_author"],
            ["series", "sort_series"],
            ["progress", "sort_progress"],
            ["rating", "sort_rating"],
            ["file_size", "sort_size"],
            ["format", "sort_format"],
          ]
            .map(([k, lk]) => `<option value="${k}" ${this.state.settings.sort_by === k ? "selected" : ""}>${this.t(lk)}</option>`)
            .join("")}
        </select>
        <div class="view-toggle">
          <button class="view-btn ${view === "grid" ? "active" : ""}" data-view="grid" title="${this.t("view_grid")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg></button>
          <button class="view-btn ${view === "table" ? "active" : ""}" data-view="table" title="${this.t("view_table")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="21"/></svg></button>
          <button class="view-btn ${view === "compact" ? "active" : ""}" data-view="compact" title="${this.t("view_compact")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg></button>
          <button class="view-btn ${view === "shelf" ? "active" : ""}" data-view="shelf" title="${this.t("view_shelf")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19h16M5 19V7h3v12M10 19V5h4v14M16 19V8h3v11"/></svg></button>
        </div>
      </div>`;

      if (formatsPresent.length > 0) {
        html += `<div class="chip-strip">
          <button class="chip ${this.formatFilter === "all" ? "active" : ""}" data-fmt="all" type="button">${this.t("filter_all")}</button>
          ${formatsPresent.map((f) => `<button class="chip ${this.formatFilter === f ? "active" : ""}" data-fmt="${f}" type="button">${f.toUpperCase()}</button>`).join("")}
        </div>`;
      }

      if (this.selectedIds.size > 0) {
        html += `<div class="batch-bar">
          <strong>${this.t("batch_selected")}: ${this.selectedIds.size}</strong>
          <select class="storm-select" id="batchColSel" style="height:30px"><option value="">${this.t("batch_add_col")}...</option>${this.state.collections.map((c) => `<option value="${c.id}">${this.esc(c.name)}</option>`).join("")}</select>
          ${this.nav === "trash"
            ? `<button class="btn-3d btn-sm btn-emerald" id="btnBatchRestore" type="button">${this.t("batch_restore")}</button>
               <button class="btn-3d btn-sm btn-danger" id="btnBatchPermDel" type="button">${this.t("batch_perm_delete")}</button>`
            : `<button class="btn-3d btn-sm btn-danger" id="btnBatchDel" type="button">${this.t("batch_delete")}</button>`}
          <button class="btn-3d btn-sm btn-ghost" id="btnBatchClear" type="button">${this.t("batch_clear")}</button>
        </div>`;
      }

      if (books.length === 0) {
        html += `<div class="empty-state">
          <h2>${this.t("empty_title")}</h2>
          <p>${this.t("empty_desc")}</p>
          <div style="display:flex;gap:10px;margin-top:6px">
            <button class="btn-3d btn-primary" id="btnEmptyAdd" type="button">${this.t("add_books")}</button>
            <button class="btn-3d btn-ghost" id="btnEmptyScan" type="button">${this.t("scan_folder")}</button>
          </div>
        </div>`;
      } else if (view === "table") {
        html += `<div class="table-wrap"><table class="storm-table">
          <thead><tr>
            <th></th>
            <th>${this.t("col_cover")}</th>
            <th>${this.t("col_title")}</th>
            <th>${this.t("col_author")}</th>
            <th>${this.t("col_series")}</th>
            <th>${this.t("col_format")}</th>
            <th>${this.t("col_progress")}</th>
            <th>${this.t("col_rating")}</th>
            <th>${this.t("col_size")}</th>
            <th>${this.t("col_actions")}</th>
          </tr></thead>
          <tbody>${books
            .map((b) => {
              const pct = Math.round((b.progress || 0) * 100);
              return `<tr data-open-id="${b.id}">
                <td><input type="checkbox" class="row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""}/></td>
                <td>${b.has_cover ? `<img class="tbl-cover" src="/api/cover/${encodeURIComponent(b.id)}"/>` : `<div class="tbl-cover" style="background:${this.esc(b.cover_color)}"></div>`}</td>
                <td><strong>${this.esc(b.title)}</strong></td>
                <td>${this.esc((b.authors || []).join(", "))}</td>
                <td>${this.esc(b.series ? b.series + (b.series_index ? " #" + b.series_index : "") : "-")}</td>
                <td>${b.format.toUpperCase()}</td>
                <td class="tabular">${pct}%</td>
                <td>${"*".repeat(b.rating || 0) || "-"}</td>
                <td class="tabular">${this.fmtSize(b.file_size)}</td>
                <td><button class="btn-3d btn-sm btn-ghost" data-menu-id="${b.id}" type="button">...</button></td>
              </tr>`;
            })
            .join("")}</tbody>
        </table></div>`;
      } else if (view === "compact") {
        html += `<div class="books-compact">${books
          .map((b) => {
            const pct = Math.round((b.progress || 0) * 100);
            return `<div class="compact-row" data-open-id="${b.id}">
              <input type="checkbox" class="row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""}/>
              <span class="chip" style="height:22px;font-size:10px">${b.format.toUpperCase()}</span>
              <strong style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${this.esc(b.title)}</strong>
              <span style="color:var(--muted);font-size:11.8px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${this.esc((b.authors || []).join(", "))}</span>
              <span class="tabular" style="width:44px;text-align:right;font-size:11.8px">${pct}%</span>
              <button class="book-menu-btn" data-menu-id="${b.id}" type="button">...</button>
            </div>`;
          })
          .join("")}</div>`;
      } else if (view === "shelf") {
        html += `<div class="books-shelf">${books
          .map(
            (b) => `<div class="shelf-item" data-open-id="${b.id}">
              <div class="book-cover-wrap">${this.coverHtml(b)}<span class="fmt-badge">${b.format}</span></div>
            </div>`
          )
          .join("")}</div>`;
      } else {
        html += `<div class="books-grid">${books
          .map((b) => {
            const pct = Math.round((b.progress || 0) * 100);
            const dots = (b.collection_ids || [])
              .map((cid) => this.state.collections.find((c) => c.id === cid))
              .filter(Boolean)
              .slice(0, 4)
              .map((c) => `<span class="book-dot" style="background:${this.esc(c.color)}" title="${this.esc(c.name)}"></span>`)
              .join("");
            return `<article class="book-card ${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}">
              <div class="book-cover-wrap">
                ${this.coverHtml(b)}
                <span class="fmt-badge">${b.format}</span>
                <button class="fav-star-btn ${b.favorite ? "active" : ""}" data-fav-id="${b.id}" type="button">${b.favorite ? "&#9733;" : "&#9734;"}</button>
                <input type="checkbox" class="sel-check row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""}/>
                ${pct > 0 ? `<span class="pct-ribbon tabular">${pct}%</span>` : ""}
              </div>
              <div class="book-info">
                <div class="book-title" title="${this.esc(b.title)}">${this.esc(b.title)}</div>
                <div class="book-author">${this.esc((b.authors || []).join(", ") || b.file_name)}</div>
                <div class="book-meta-row">
                  <div class="book-dots">${dots}</div>
                  <button class="book-menu-btn" data-menu-id="${b.id}" type="button">...</button>
                </div>
              </div>
            </article>`;
          })
          .join("")}</div>`;
      }

      root.innerHTML = html;

      const heroBtn = document.getElementById("btnResumeHero");
      if (heroBtn && lastRead) heroBtn.onclick = () => window.STORM_READER.openBook(lastRead);
      const ea = document.getElementById("btnEmptyAdd");
      if (ea) ea.onclick = () => this.ipc("pick_books");
      const es = document.getElementById("btnEmptyScan");
      if (es) es.onclick = () => this.ipc("pick_folder", { watch: false });

      const sInp = document.getElementById("libSearch");
      if (sInp) {
        sInp.oninput = (e) => {
          this.search = e.target.value;
          this.renderLibrary(root);
          const n = document.getElementById("libSearch");
          if (n) { n.focus(); n.setSelectionRange(this.search.length, this.search.length); }
        };
      }
      const sortSel = document.getElementById("libSort");
      if (sortSel) {
        sortSel.onchange = (e) => {
          this.state.settings.sort_by = e.target.value;
          this.ipc("update_settings", this.state.settings);
          this.render();
        };
      }
      root.querySelectorAll("[data-view]").forEach((btn) => {
        btn.onclick = () => {
          this.state.settings.library_view = btn.dataset.view;
          this.ipc("update_settings", this.state.settings);
          this.render();
        };
      });
      root.querySelectorAll("[data-fmt]").forEach((btn) => {
        btn.onclick = () => {
          this.formatFilter = btn.dataset.fmt;
          this.render();
        };
      });
      root.querySelectorAll(".row-sel").forEach((chk) => {
        chk.onclick = (e) => e.stopPropagation();
        chk.onchange = () => {
          if (chk.checked) this.selectedIds.add(chk.dataset.selId);
          else this.selectedIds.delete(chk.dataset.selId);
          this.render();
        };
      });
      root.querySelectorAll("[data-fav-id]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const b = this.state.books.find((x) => x.id === btn.dataset.favId);
          if (b) this.ipc("update_book_meta", { id: b.id, favorite: !b.favorite });
        };
      });
      root.querySelectorAll("[data-menu-id]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const b = this.state.books.find((x) => x.id === btn.dataset.menuId);
          if (b) this.showBookMenu(b, e.clientX, e.clientY);
        };
      });
      root.querySelectorAll("[data-open-id]").forEach((node) => {
        node.onclick = () => {
          const b = this.state.books.find((x) => x.id === node.dataset.openId);
          if (b) window.STORM_READER.openBook(b);
        };
        node.oncontextmenu = (e) => {
          e.preventDefault();
          const b = this.state.books.find((x) => x.id === node.dataset.openId);
          if (b) this.showBookMenu(b, e.clientX, e.clientY);
        };
      });

      const bc = document.getElementById("batchColSel");
      if (bc) {
        bc.onchange = () => {
          if (!bc.value) return;
          this.ipc("batch_collection", { ids: Array.from(this.selectedIds), collection_id: bc.value, assign: true });
          this.selectedIds.clear();
        };
      }
      const bd = document.getElementById("btnBatchDel");
      if (bd) bd.onclick = () => { this.ipc("delete_books", { ids: Array.from(this.selectedIds), permanent: false }); this.selectedIds.clear(); };
      const br = document.getElementById("btnBatchRestore");
      if (br) br.onclick = () => { this.ipc("restore_books", { ids: Array.from(this.selectedIds) }); this.selectedIds.clear(); };
      const bp = document.getElementById("btnBatchPermDel");
      if (bp) bp.onclick = () => { if (confirm(this.t("batch_perm_delete") + "?")) { this.ipc("delete_books", { ids: Array.from(this.selectedIds), permanent: true, delete_disk: false }); this.selectedIds.clear(); } };
      const bcl = document.getElementById("btnBatchClear");
      if (bcl) bcl.onclick = () => { this.selectedIds.clear(); this.render(); };
    },

    renderAuthors(root) {
      const map = {};
      for (const b of this.state.books.filter((x) => x.status !== "trash")) {
        const authors = b.authors && b.authors.length ? b.authors : ["-"];
        for (const a of authors) {
          map[a] = map[a] || [];
          map[a].push(b);
        }
      }
      const entries = Object.entries(map).sort((a, b) => b[1].length - a[1].length);
      root.innerHTML = `<h2 style="font-size:20px">${this.t("nav_authors")}</h2>
        <div class="group-grid">${entries
          .map(
            ([author, list]) => `<div class="card group-card" data-filter-author="${this.esc(author)}">
              <strong style="font-size:15px">${this.esc(author)}</strong>
              <span style="color:var(--muted);font-size:12px">${list.length} ${this.lang() === "ru" ? window.pluralRu(list.length, "книга", "книги", "книг") : "books"}</span>
            </div>`
          )
          .join("")}</div>`;
      root.querySelectorAll("[data-filter-author]").forEach((card) => {
        card.onclick = () => {
          this.search = card.dataset.filterAuthor === "-" ? "" : card.dataset.filterAuthor;
          this.nav = "all";
          this.render();
        };
      });
    },

    renderSeries(root) {
      const map = {};
      for (const b of this.state.books.filter((x) => x.status !== "trash" && x.series)) {
        map[b.series] = map[b.series] || [];
        map[b.series].push(b);
      }
      const entries = Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
      root.innerHTML = `<h2 style="font-size:20px">${this.t("nav_series")}</h2>
        ${entries.length ? `<div class="group-grid">${entries
          .map(([ser, list]) => {
            list.sort((a, b) => (a.series_index || 0) - (b.series_index || 0));
            return `<div class="card group-card" data-filter-ser="${this.esc(ser)}">
              <strong style="font-size:15px">${this.esc(ser)}</strong>
              <div style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)">
                ${list.slice(0, 5).map((x) => `<span>${x.series_index ? "#" + x.series_index + " " : ""}${this.esc(x.title)}</span>`).join("")}
              </div>
            </div>`;
          })
          .join("")}</div>` : `<div class="empty-state"><p>-</p></div>`}`;
      root.querySelectorAll("[data-filter-ser]").forEach((c) => {
        c.onclick = () => {
          this.search = c.dataset.filterSer;
          this.nav = "all";
          this.render();
        };
      });
    },

    renderFolders(root) {
      const wf = this.state.settings.watch_folders || [];
      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <h2 style="font-size:20px">${this.t("watch_folders_title")}</h2>
        <div style="display:flex;gap:8px">
          <button class="btn-3d btn-primary" id="btnAddWatch" type="button">${this.t("add_watch_folder")}</button>
          <button class="btn-3d btn-ghost" id="btnRescanWatch" type="button">${this.t("rescan_all")}</button>
        </div>
      </div>
      <div class="books-compact">${wf.length ? wf.map((f) => `<div class="compact-row" style="cursor:default">
        <span style="flex:1;font-family:var(--mono-family);font-size:12px">${this.esc(f)}</span>
        <button class="btn-3d btn-sm btn-danger" data-rm-wf="${this.esc(f)}" type="button">${this.t("delete")}</button>
      </div>`).join("") : `<div class="empty-state"><p>${this.t("empty_desc")}</p></div>`}</div>`;
      document.getElementById("btnAddWatch").onclick = () => this.ipc("pick_folder", { watch: true });
      document.getElementById("btnRescanWatch").onclick = () => this.ipc("rescan_watch_folders");
      root.querySelectorAll("[data-rm-wf]").forEach((btn) => {
        btn.onclick = () => this.ipc("remove_watch_folder", { path: btn.dataset.rmWf });
      });
    },

    renderQuotes(root) {
      const anns = this.state.annotations || [];
      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <h2 style="font-size:20px">${this.t("nav_quotes")}</h2>
        <button class="btn-3d btn-primary" id="btnExportMd" type="button">${this.t("export_md")}</button>
      </div>
      ${anns.length ? `<div class="group-grid">${anns
        .map((a) => {
          const b = this.state.books.find((x) => x.id === a.book_id);
          return `<div class="card quote-card hl-${this.esc(a.color || "yellow")}">
            <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted)">
              <strong>${this.esc(b ? b.title : a.book_id)}</strong>
              <button class="col-act-btn danger" data-del-q="${a.id}" type="button">x</button>
            </div>
            ${a.quote_text ? `<div class="quote-text">"${this.esc(a.quote_text)}"</div>` : ""}
            ${a.note_text ? `<div class="quote-note">${this.esc(a.note_text)}</div>` : ""}
            <div style="font-size:11px;color:var(--muted)">${this.esc(a.chapter_title || "p. " + a.page_number)}</div>
          </div>`;
        })
        .join("")}</div>` : `<div class="empty-state"><p>-</p></div>`}`;
      document.getElementById("btnExportMd").onclick = () => this.ipc("export_annotations", {});
      root.querySelectorAll("[data-del-q]").forEach((btn) => {
        btn.onclick = () => this.ipc("delete_annotation", { id: btn.dataset.delQ });
      });
    },

    renderStats(root) {
      const st = this.state.stats || {};
      const log = st.daily_log || {};
      const goalMin = Math.max(1, this.state.settings.daily_goal_minutes || 30);
      const todayKey = new Date().toISOString().slice(0, 10);
      const todayMin = Math.round(((log[todayKey] && log[todayKey].seconds) || 0) / 60);
      const goalPct = Math.min(100, Math.round((todayMin / goalMin) * 100));

      // Build 14-day series
      const days = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const mins = Math.round(((log[key] && log[key].seconds) || 0) / 60);
        days.push({ label: key.slice(5), mins });
      }
      const maxMin = Math.max(15, ...days.map((d) => d.mins));
      const W = 680, H = 200, padL = 32, padR = 16, padT = 18, padB = 28;
      const plotW = W - padL - padR, plotH = H - padT - padB;
      const pts = days.map((d, i) => ({
        x: padL + (i / 13) * plotW,
        y: padT + plotH - (d.mins / maxMin) * plotH,
        ...d,
      }));
      let lineD = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        const cx = (pts[i - 1].x + pts[i].x) / 2;
        lineD += ` C ${cx} ${pts[i - 1].y}, ${cx} ${pts[i].y}, ${pts[i].x} ${pts[i].y}`;
      }
      const areaD = `${lineD} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`;

      // Format distribution
      const fmtCounts = {};
      const alive = this.state.books.filter((b) => b.status !== "trash");
      for (const b of alive) fmtCounts[b.format] = (fmtCounts[b.format] || 0) + 1;
      const fmtArr = Object.entries(fmtCounts).sort((a, b) => b[1] - a[1]);
      const fmtMax = Math.max(1, ...fmtArr.map((x) => x[1]));

      const totalHrs = ((st.total_read_secs || 0) / 3600).toFixed(1);
      const r = 62, circ = 2 * Math.PI * r, dash = (goalPct / 100) * circ;

      root.innerHTML = `<div><h2 style="font-size:20px">${this.t("stats_title")}</h2><p style="color:var(--muted);font-size:12.5px">${this.t("stats_sub")}</p></div>
        <div class="stats-kpis">
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_today")}</span><span class="kpi-val tabular">${todayMin} ${this.t("min_short")}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_streak")}</span><span class="kpi-val tabular">${st.current_streak_days || 0} ${this.t("days_short")}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_best_streak")}</span><span class="kpi-val tabular">${st.best_streak_days || 0} ${this.t("days_short")}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_total_time")}</span><span class="kpi-val tabular">${totalHrs} ${this.t("hr_short")}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_pages")}</span><span class="kpi-val tabular">${st.total_pages_read || 0}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.t("stats_finished")}</span><span class="kpi-val tabular">${alive.filter((b) => b.status === "finished").length}</span></div>
        </div>
        <div class="stats-row">
          <div class="card" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">
            <strong>${this.t("stats_goal")} (${goalMin} ${this.t("min_short")})</strong>
            <svg width="160" height="160" viewBox="0 0 160 160">
              <circle cx="80" cy="80" r="${r}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="12"/>
              <circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round"
                stroke-dasharray="${dash} ${circ}" transform="rotate(-90 80 80)"/>
              <text x="80" y="86" text-anchor="middle" fill="var(--text)" font-size="26" font-weight="900">${goalPct}%</text>
            </svg>
          </div>
          <div class="card">
            <strong style="display:block;margin-bottom:8px">${this.t("stats_chart_14d")}</strong>
            <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
              <defs><linearGradient id="spGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity="0.45"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/></linearGradient></defs>
              <path d="${areaD}" fill="url(#spGrad)"/>
              <path d="${lineD}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
              ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#fff" stroke="var(--accent)" stroke-width="2"><title>${p.label}: ${p.mins} ${this.t("min_short")}</title></circle>
                <text x="${p.x}" y="${H - 8}" text-anchor="middle" fill="var(--muted)" font-size="9.5">${p.label}</text>`).join("")}
            </svg>
          </div>
        </div>
        <div class="card">
          <strong style="display:block;margin-bottom:12px">${this.t("stats_formats")}</strong>
          ${fmtArr.map(([fmt, cnt]) => `<div class="fmt-bar-row">
            <span class="fmt-bar-label">${fmt}</span>
            <div class="fmt-bar-track"><div class="fmt-bar-fill" style="width:${Math.round((cnt / fmtMax) * 100)}%"></div></div>
            <span class="tabular" style="width:32px;text-align:right">${cnt}</span>
          </div>`).join("") || `<span style="color:var(--muted)">-</span>`}
        </div>`;
    },

    renderPublish(root) {
      const sp = this.state.selfpub || { authenticated: false };
      const books = this.state.books.filter((b) => b.status !== "trash");
      if (!this.pub.bookId && books.length) this.pub.bookId = books[0].id;
      const pv = this.pub.preview;
      const parsedMatch = this.pub.editorUrl.match(/(?:selfpub\.ru\/books(?:\/new-master)?\/(\d+)|^(\d+)$)/i);
      const parsedId = parsedMatch ? (parsedMatch[1] || parsedMatch[2]) : null;
      const o = this.pub.opts;

      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px">
          <div>
            <h2 style="font-size:21px">${this.t("pub_title")}</h2>
            <p style="color:var(--muted);font-size:12.5px;margin-top:2px">${this.t("pub_sub")}</p>
          </div>
          <span class="pub-status-badge ${sp.authenticated ? "ok" : ""}">
            ${sp.authenticated ? `${this.t("pub_connected")}: ${this.esc(sp.author_name || sp.email)}` : this.t("pub_disconnected")}
          </span>
        </div>

        <!-- Auth Card -->
        <section class="card" style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <strong>${this.t("pub_auth_title")}</strong>
            <div style="display:flex;gap:6px">
              <button class="btn-3d btn-sm btn-ghost" id="btnPubOpenSite" type="button">${this.t("pub_open_site_login")}</button>
              ${sp.authenticated ? `<button class="btn-3d btn-sm btn-danger" id="btnPubLogout" type="button">${this.t("pub_logout_btn")}</button>` : ""}
            </div>
          </div>
          ${sp.authenticated ? `<div style="font-size:12px;color:var(--muted)">${this.esc(sp.email)} - ${this.t("pub_security_note")}</div>` : `
            <div class="form-grid-2">
              <input class="storm-input" id="pubEmail" type="email" placeholder="${this.t("pub_email_ph")}"/>
              <input class="storm-input" id="pubPass" type="password" placeholder="${this.t("pub_pass_ph")}"/>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <button class="btn-3d btn-primary btn-sm pub-auth-btn" id="btnPubLogin" type="button">${this.t("pub_login_btn")}</button>
              <button class="btn-3d btn-ghost btn-sm" id="btnToggleCookie" type="button">${this.t("pub_cookie_toggle")}</button>
              <span style="font-size:11.2px;color:var(--muted)">${this.t("pub_security_note")}</span>
            </div>
            ${this.pub.showCookieBox ? `<div style="display:flex;gap:8px;align-items:center">
              <input class="storm-input" id="pubCookieInp" style="flex:1;font-family:var(--mono-family);font-size:11.5px" placeholder="${this.t("pub_cookie_ph")}"/>
              <button class="btn-3d btn-sm btn-emerald" id="btnPubCookieApply" type="button">${this.t("pub_cookie_btn")}</button>
            </div>` : ""}
          `}
        </section>

        <div class="pub-grid">
          <!-- Step 1: Select Local Book -->
          <section class="card" style="display:flex;flex-direction:column;gap:10px">
            <strong>${this.t("pub_step_book")}</strong>
            <select class="storm-select" id="pubBookSelect">
              <option value="">${this.t("pub_select_book")}...</option>
              ${books.map((b) => `<option value="${b.id}" ${b.id === this.pub.bookId ? "selected" : ""}>[${b.format.toUpperCase()}] ${this.esc(b.title)}</option>`).join("")}
            </select>
            ${pv ? `<div style="font-size:12px;color:var(--muted)">
              ${this.t("pub_preview_title")}: <strong style="color:var(--text)">${pv.total_chapters}</strong> ${this.t("pub_chapters")},
              <strong style="color:var(--text)">${pv.total_paragraphs}</strong> ${this.t("pub_paragraphs")},
              <strong style="color:var(--text)">${pv.total_images}</strong> ${this.t("pub_images")},
              <strong style="color:var(--text)">${pv.total_chars.toLocaleString()}</strong> ${this.t("pub_chars")}
            </div>
            ${pv.warnings && pv.warnings.length ? `<div class="pub-warn">${pv.warnings.map((w) => this.esc(w)).join("<br/>")}</div>` : ""}
            <div class="pub-ch-list">${pv.chapters.map((ch) => {
              const checked = this.pub.selectedChapters
                ? this.pub.selectedChapters.includes(ch.index)
                : !(o.skip_cover_and_titlepage && ch.skipped_by_default);
              return `<div class="pub-ch-item">
                <input type="checkbox" id="pubCh_${ch.index}" data-pub-ch="${ch.index}" ${checked ? "checked" : ""}/>
                <label for="pubCh_${ch.index}">${this.esc(ch.title)}</label>
                <span class="pub-ch-meta tabular">${ch.paragraphs}p / ${ch.images}img</span>
              </div>`;
            }).join("")}</div>` : `<button class="btn-3d btn-sm btn-ghost" id="btnPubLoadPreview" type="button">${this.t("pub_preview_title")}</button>`}
          </section>

          <!-- Step 2: Target SelfPub Editor -->
          <section class="card" style="display:flex;flex-direction:column;gap:10px">
            <strong>${this.t("pub_step_target")}</strong>
            <input class="storm-input" id="pubEditorUrl" value="${this.esc(this.pub.editorUrl)}" placeholder="${this.t("pub_url_ph")}"/>
            <div style="font-size:11.8px;color:${parsedId ? "#34d399" : "var(--muted)"}">
              ${parsedId ? `${this.t("pub_parse_ok")}: <strong>${parsedId}</strong>` : this.t("pub_url_ph")}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <select class="storm-select" id="pubRemoteState" style="height:30px">
                <option value="unpublished" ${this.pub.remoteState === "unpublished" ? "selected" : ""}>${this.t("pub_state_unpub")}</option>
                <option value="moderation" ${this.pub.remoteState === "moderation" ? "selected" : ""}>${this.t("pub_state_mod")}</option>
                <option value="published" ${this.pub.remoteState === "published" ? "selected" : ""}>${this.t("pub_state_pub")}</option>
              </select>
              <button class="btn-3d btn-sm btn-ghost" id="btnPubLoadRemote" type="button" ${sp.authenticated ? "" : "disabled"}>${this.t("pub_load_books")}</button>
              <button class="btn-3d btn-sm btn-emerald" id="btnPubCreateNew" type="button" ${sp.authenticated ? "" : "disabled"}>+ ${this.t("pub_create_new")}</button>
            </div>
            <div class="pub-remote-list">${this.pub.remoteBooks
              .map((rb) => `<div class="pub-remote-item" data-pick-remote="${this.esc(rb.editor_url)}">
                <div style="min-width:0"><strong style="font-size:12.4px">${this.esc(rb.name)}</strong><div style="font-size:11px;color:var(--muted)">ID ${rb.id} ${rb.is_chapter_draft ? "(Draft)" : ""}</div></div>
                <span class="chip" style="height:22px;font-size:10px">${this.t("open_book")}</span>
              </div>`)
              .join("")}</div>
          </section>
        </div>

        <!-- Step 3: Options & Execute -->
        <section class="card" style="display:flex;flex-direction:column;gap:12px">
          <strong>${this.t("pub_step_opts")}</strong>
          <div class="pub-check-grid">
            <label class="pub-check"><input type="checkbox" id="optSkipFm" ${o.skip_cover_and_titlepage ? "checked" : ""}/> ${this.t("pub_opt_skip_fm")}</label>
            <label class="pub-check"><input type="checkbox" id="optImages" ${o.include_images ? "checked" : ""}/> ${this.t("pub_opt_images")}</label>
            <label class="pub-check"><input type="checkbox" id="optFootnotes" ${o.include_footnotes ? "checked" : ""}/> ${this.t("pub_opt_footnotes")}</label>
            <label class="pub-check"><input type="checkbox" id="optHyphens" ${o.normalize_hyphens ? "checked" : ""}/> ${this.t("pub_opt_hyphens")}</label>
            <label class="pub-check"><input type="checkbox" id="optTitle" ${o.update_title_block ? "checked" : ""}/> ${this.t("pub_opt_title")}</label>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <label style="font-size:12px;color:var(--muted)">${this.t("pub_trial_label")}</label>
            <select class="storm-select" id="optTrialEnd" style="height:30px">
              <option value="">${this.t("pub_trial_none")}</option>
              ${pv ? pv.chapters.map((c) => `<option value="${c.index}" ${o.insert_trial_end_after_chapter === c.index ? "selected" : ""}>${this.esc(c.title)}</option>`).join("") : ""}
            </select>
          </div>
          <div class="pub-warn">${this.t("pub_overwrite_warn")}</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn-3d btn-primary" id="btnPubPush" type="button" ${this.pub.pushing || !sp.authenticated || !parsedId || !this.pub.bookId ? "disabled" : ""}>
              ${this.t("pub_push_btn")}
            </button>
          </div>
          ${this.pub.pushing ? `<div class="pub-progress-box">
            <div style="font-size:12.5px;font-weight:700">${this.esc(this.pub.progressMsg)}</div>
            <div class="progress-track"><div class="progress-fill" style="width:${this.pub.progressPct}%"></div></div>
          </div>` : ""}
          ${this.pub.lastResult ? `<div class="pub-result-box">
            <strong>${this.t("pub_done_title")}</strong>
            <div style="font-size:12.4px">${this.pub.lastResult.chapters_count} ${this.t("pub_chapters")}, ${this.pub.lastResult.paragraphs_count} ${this.t("pub_paragraphs")}, ${this.pub.lastResult.images_uploaded} ${this.t("pub_images")}, ${this.pub.lastResult.total_blocks} blocks</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn-3d btn-sm btn-primary" id="btnResOpenEditor" type="button">${this.t("pub_open_editor")}</button>
              <button class="btn-3d btn-sm btn-ghost" id="btnResOpenMaster" type="button">${this.t("pub_open_master")}</button>
              <button class="btn-3d btn-sm btn-emerald" id="btnResPublish" type="button">${this.t("pub_submit_pub")}</button>
            </div>
          </div>` : ""}
        </section>`;

      document.getElementById("btnPubOpenSite").onclick = () => this.ipc("open_url", { url: "https://selfpub.ru/books/ebooks/?state=published" });
      const lo = document.getElementById("btnPubLogout");
      if (lo) lo.onclick = () => this.ipc("selfpub_logout");
      const li = document.getElementById("btnPubLogin");
      if (li) li.onclick = () => this.ipc("selfpub_login", { email: document.getElementById("pubEmail").value, password: document.getElementById("pubPass").value });
      const tc = document.getElementById("btnToggleCookie");
      if (tc) tc.onclick = () => { this.pub.showCookieBox = !this.pub.showCookieBox; this.render(); };
      const ca = document.getElementById("btnPubCookieApply");
      if (ca) ca.onclick = () => this.ipc("selfpub_login_cookie", { cookie: document.getElementById("pubCookieInp").value });

      document.getElementById("pubBookSelect").onchange = (e) => {
        this.pub.bookId = e.target.value;
        this.pub.selectedChapters = null;
        this.pub.preview = null;
        if (this.pub.bookId) this.requestSelfPubPreview();
        else this.render();
      };
      const lp = document.getElementById("btnPubLoadPreview");
      if (lp && this.pub.bookId) lp.onclick = () => this.requestSelfPubPreview();
      if (this.pub.bookId && !this.pub.preview) this.requestSelfPubPreview();

      const uInp = document.getElementById("pubEditorUrl");
      uInp.oninput = (e) => {
        this.pub.editorUrl = e.target.value;
      };
      uInp.onchange = () => this.render();
      document.getElementById("pubRemoteState").onchange = (e) => { this.pub.remoteState = e.target.value; };
      document.getElementById("btnPubLoadRemote").onclick = () => this.ipc("selfpub_list_books", { state: this.pub.remoteState });
      document.getElementById("btnPubCreateNew").onclick = () => {
        const b = this.state.books.find((x) => x.id === this.pub.bookId);
        const title = prompt(this.t("field_title"), b ? b.title : "");
        if (title && title.trim()) this.ipc("selfpub_create_book", { title: title.trim(), is_draft: false });
      };
      root.querySelectorAll("[data-pick-remote]").forEach((el) => {
        el.onclick = () => {
          this.pub.editorUrl = el.dataset.pickRemote;
          this.render();
        };
      });
      root.querySelectorAll("[data-pub-ch]").forEach((chk) => {
        chk.onchange = () => {
          const allChecked = Array.from(root.querySelectorAll("[data-pub-ch]")).filter((x) => x.checked).map((x) => Number(x.dataset.pubCh));
          this.pub.selectedChapters = allChecked;
        };
      });

      const syncOpt = (id, key, rerenderPv) => {
        const el = document.getElementById(id);
        if (el) el.onchange = () => {
          this.pub.opts[key] = el.checked;
          if (rerenderPv) this.requestSelfPubPreview();
        };
      };
      syncOpt("optSkipFm", "skip_cover_and_titlepage", true);
      syncOpt("optImages", "include_images", true);
      syncOpt("optFootnotes", "include_footnotes", false);
      syncOpt("optHyphens", "normalize_hyphens", false);
      syncOpt("optTitle", "update_title_block", false);
      document.getElementById("optTrialEnd").onchange = (e) => {
        this.pub.opts.insert_trial_end_after_chapter = e.target.value === "" ? null : Number(e.target.value);
      };
      document.getElementById("btnPubPush").onclick = () => {
        const opts = Object.assign({}, this.pub.opts, { selected_chapters: this.pub.selectedChapters });
        this.pub.pushing = true;
        this.pub.lastResult = null;
        this.pub.progressPct = 5;
        this.pub.progressMsg = "Preparing...";
        this.render();
        this.ipc("selfpub_push", { book_id: this.pub.bookId, editor_url: this.pub.editorUrl, options: opts });
      };

      const reBtn = document.getElementById("btnResOpenEditor");
      if (reBtn) reBtn.onclick = () => this.ipc("open_url", { url: this.pub.lastResult.editor_url });
      const rmBtn = document.getElementById("btnResOpenMaster");
      if (rmBtn) rmBtn.onclick = () => this.ipc("open_url", { url: this.pub.lastResult.master_url });
      const rpBtn = document.getElementById("btnResPublish");
      if (rpBtn) rpBtn.onclick = () => {
        if (confirm(this.t("pub_confirm_pub"))) this.ipc("selfpub_publish", { book_id: this.pub.lastResult.book_id });
      };
    },

    requestSelfPubPreview() {
      if (!this.pub.bookId) return;
      this.ipc("selfpub_preview", { book_id: this.pub.bookId, options: this.pub.opts });
    },

    showBookMenu(b, x, y) {
      const m = document.getElementById("ctxMenu");
      m.innerHTML = `<button class="ctx-item" data-act="open">${this.t("open_book")}</button>
        <button class="ctx-item" data-act="details">${this.t("book_details")}</button>
        <button class="ctx-item" data-act="fav">${b.favorite ? "- " : "+ "}${this.t("nav_favorites")}</button>
        <button class="ctx-item" data-act="publish">${this.t("publish_this_book")}</button>
        <button class="ctx-item" data-act="explorer">${this.t("show_in_folder")}</button>
        <div class="ctx-sep"></div>
        ${this.state.collections.map((c) => {
          const has = (b.collection_ids || []).includes(c.id);
          return `<button class="ctx-item" data-col="${c.id}"><span class="ctx-sq ${has ? "on" : ""}"></span>${this.esc(c.name)}</button>`;
        }).join("")}
        <div class="ctx-sep"></div>
        ${b.status === "trash"
          ? `<button class="ctx-item" data-act="restore">${this.t("batch_restore")}</button>
             <button class="ctx-item danger" data-act="perm_del">${this.t("batch_perm_delete")}</button>`
          : `<button class="ctx-item danger" data-act="trash">${this.t("batch_delete")}</button>`}`;
      m.style.left = Math.min(window.innerWidth - 230, x) + "px";
      m.style.top = Math.min(window.innerHeight - 300, y) + "px";
      m.classList.remove("hidden");

      m.querySelectorAll("[data-act]").forEach((btn) => {
        btn.onclick = () => {
          m.classList.add("hidden");
          const act = btn.dataset.act;
          if (act === "open") window.STORM_READER.openBook(b);
          else if (act === "details") this.openBookDetailsModal(b);
          else if (act === "fav") this.ipc("update_book_meta", { id: b.id, favorite: !b.favorite });
          else if (act === "publish") {
            this.pub.bookId = b.id;
            this.pub.preview = null;
            this.nav = "publish";
            this.render();
          } else if (act === "explorer") this.ipc("show_in_explorer", { path: b.file_path });
          else if (act === "restore") this.ipc("restore_books", { ids: [b.id] });
          else if (act === "trash") this.ipc("delete_books", { ids: [b.id], permanent: false });
          else if (act === "perm_del" && confirm(this.t("batch_perm_delete") + "?")) this.ipc("delete_books", { ids: [b.id], permanent: true });
        };
      });
      m.querySelectorAll("[data-col]").forEach((btn) => {
        btn.onclick = () => {
          m.classList.add("hidden");
          const cid = btn.dataset.col;
          const has = (b.collection_ids || []).includes(cid);
          this.ipc("toggle_book_collection", { book_id: b.id, collection_id: cid, assign: !has });
        };
      });
    },

    openModal(html, sizeClass) {
      const bd = document.getElementById("modalBackdrop");
      const card = document.getElementById("modalCard");
      card.className = "modal-card " + (sizeClass || "");
      card.innerHTML = html;
      bd.classList.remove("hidden");
    },

    closeModal() {
      const card = document.getElementById("modalCard");
      card.style.width = "";
      card.style.height = "";
      document.getElementById("modalBackdrop").classList.add("hidden");
    },

    openCollectionModal(existing) {
      const palette = ["#8b5cf6", "#06b6d4", "#3b82f6", "#10b981", "#f59e0b", "#f97316", "#ef4444", "#ec4899"];
      const selColor = existing ? existing.color : palette[0];
      this.openModal(`<div class="modal-head"><h3>${this.t("col_modal_title")}</h3><button class="col-act-btn" id="mClose" type="button">x</button></div>
        <div class="modal-body">
          <div class="field-block"><label>${this.t("col_name")}</label><input class="storm-input" id="colName" value="${this.esc(existing ? existing.name : "")}"/></div>
          <div class="field-block"><label>${this.t("col_desc")}</label><textarea class="storm-textarea" id="colDesc">${this.esc(existing ? existing.description : "")}</textarea></div>
          <div class="field-block"><label>${this.t("col_color")}</label>
            <div class="color-swatches">${palette.map((c) => `<button class="swatch ${c === selColor ? "active" : ""}" data-sc="${c}" style="background:${c}" type="button"></button>`).join("")}</div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.t("cancel")}</button>
          <button class="btn-3d btn-primary" id="mSave" type="button">${existing ? this.t("save") : this.t("create")}</button>
        </div>`, "modal-sm");
      let picked = selColor;
      document.querySelectorAll("[data-sc]").forEach((s) => {
        s.onclick = () => {
          picked = s.dataset.sc;
          document.querySelectorAll("[data-sc]").forEach((x) => x.classList.toggle("active", x === s));
        };
      });
      document.getElementById("mClose").onclick = () => this.closeModal();
      document.getElementById("mCancel").onclick = () => this.closeModal();
      document.getElementById("mSave").onclick = () => {
        const name = document.getElementById("colName").value.trim();
        if (!name) return;
        const description = document.getElementById("colDesc").value.trim();
        if (existing) this.ipc("update_collection", { id: existing.id, name, description, color: picked, icon: existing.icon || "folder" });
        else this.ipc("create_collection", { name, description, color: picked, icon: "folder" });
        this.closeModal();
      };
    },

    openBookDetailsModal(b) {
      let rating = b.rating || 0;
      const selCols = new Set(b.collection_ids || []);
      this.openModal(`<div class="modal-head"><h3>${this.t("book_details")}</h3><button class="col-act-btn" id="mClose" type="button">x</button></div>
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field-block"><label>${this.t("field_title")}</label><input class="storm-input" id="bdTitle" value="${this.esc(b.title)}"/></div>
            <div class="field-block"><label>${this.t("field_authors")}</label><input class="storm-input" id="bdAuthors" value="${this.esc((b.authors || []).join(", "))}"/></div>
          </div>
          <div class="form-grid-2">
            <div class="field-block"><label>${this.t("field_series")}</label><input class="storm-input" id="bdSeries" value="${this.esc(b.series || "")}"/></div>
            <div class="field-block"><label>${this.t("field_series_idx")}</label><input class="storm-input" id="bdSeriesIdx" type="number" step="0.5" value="${b.series_index ?? ""}"/></div>
          </div>
          <div class="form-grid-2">
            <div class="field-block"><label>${this.t("field_status")}</label>
              <select class="storm-select" id="bdStatus">
                ${["unread", "reading", "to_read", "finished"].map((st) => `<option value="${st}" ${b.status === st ? "selected" : ""}>${this.t("status_" + st)}</option>`).join("")}
              </select>
            </div>
            <div class="field-block"><label>${this.t("field_rating")}</label>
              <div class="star-picker" id="bdStars">${[1, 2, 3, 4, 5].map((i) => `<button class="star-btn ${i <= rating ? "on" : ""}" data-st="${i}" type="button">&#9733;</button>`).join("")}</div>
            </div>
          </div>
          <div class="field-block"><label>${this.t("field_tags")}</label><input class="storm-input" id="bdTags" value="${this.esc((b.tags || []).join(", "))}"/></div>
          <div class="field-block"><label>${this.t("field_desc")}</label><textarea class="storm-textarea" id="bdDesc">${this.esc(b.description || "")}</textarea></div>
          <div class="field-block"><label>${this.t("field_collections")}</label>
            <div class="col-checklist">${this.state.collections.map((c) => `<label class="col-check-pill"><input type="checkbox" data-bdc="${c.id}" ${selCols.has(c.id) ? "checked" : ""}/> ${this.esc(c.name)}</label>`).join("")}</div>
            <div style="display:flex;gap:6px;margin-top:6px">
              <input class="storm-input" id="bdNewCol" style="flex:1;height:32px" placeholder="${this.t("new_col_inline_ph")}"/>
              <button class="btn-3d btn-sm btn-emerald" id="bdAddColBtn" type="button">+ ${this.t("create")}</button>
            </div>
          </div>
          <div style="font-size:11px;color:var(--muted);font-family:var(--mono-family);word-break:break-all">${this.esc(b.file_path)}</div>
        </div>
        <div class="modal-foot" style="justify-content:space-between">
          <button class="btn-3d btn-sm btn-ghost" id="bdCoverBtn" type="button">${this.t("change_cover")}</button>
          <div style="display:flex;gap:8px">
            <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.t("cancel")}</button>
            <button class="btn-3d btn-primary" id="mSave" type="button">${this.t("save")}</button>
          </div>
        </div>`, "modal-lg");

      document.getElementById("mClose").onclick = () => this.closeModal();
      document.getElementById("mCancel").onclick = () => this.closeModal();
      document.getElementById("bdCoverBtn").onclick = () => this.ipc("pick_book_cover", { id: b.id });
      document.querySelectorAll("#bdStars .star-btn").forEach((s) => {
        s.onclick = () => {
          rating = Number(s.dataset.st);
          document.querySelectorAll("#bdStars .star-btn").forEach((x) => x.classList.toggle("on", Number(x.dataset.st) <= rating));
        };
      });
      document.getElementById("bdAddColBtn").onclick = () => {
        const name = document.getElementById("bdNewCol").value.trim();
        if (!name) return;
        this.ipc("create_collection", { name, description: "", color: "#8b5cf6", icon: "folder", assign_book_id: b.id });
        document.getElementById("bdNewCol").value = "";
        this.closeModal();
      };
      document.getElementById("mSave").onclick = () => {
        const cids = Array.from(document.querySelectorAll("[data-bdc]")).filter((x) => x.checked).map((x) => x.dataset.bdc);
        const siRaw = document.getElementById("bdSeriesIdx").value.trim();
        this.ipc("update_book_meta", {
          id: b.id,
          title: document.getElementById("bdTitle").value.trim(),
          authors: document.getElementById("bdAuthors").value.split(",").map((s) => s.trim()).filter(Boolean),
          series: document.getElementById("bdSeries").value.trim(),
          series_index: siRaw === "" ? null : Number(siRaw),
          status: document.getElementById("bdStatus").value,
          rating,
          tags: document.getElementById("bdTags").value.split(",").map((s) => s.trim()).filter(Boolean),
          description: document.getElementById("bdDesc").value.trim(),
          collection_ids: cids,
        });
        this.closeModal();
      };
    },

    openSettingsModal() {
      const s = this.state.settings;
      const tab = this.settingsTab;
      let body = "";
      if (tab === "appearance") {
        body = `<div class="form-grid-2">
          <div class="field-block"><label>${this.t("set_theme")}</label>
            <select class="storm-select" id="setTheme">${window.STORM_THEMES.map((th) => `<option value="${th.id}" ${s.theme === th.id ? "selected" : ""}>${th.label}</option>`).join("")}</select>
          </div>
          <div class="field-block"><label>${this.t("set_language")}</label>
            <select class="storm-select" id="setLang">${window.STORM_LANGS.map((l) => `<option value="${l.code}" ${s.language === l.code ? "selected" : ""}>${l.label}</option>`).join("")}</select>
          </div>
        </div>
        <div class="field-block"><label>${this.t("set_accent")}</label>
          <div class="color-swatches">${window.STORM_ACCENTS.map((a) => `<button class="swatch ${a.hex.toLowerCase() === (s.accent || "").toLowerCase() ? "active" : ""}" data-set-acc="${a.hex}" style="background:${a.hex}" title="${a.label}" type="button"></button>`).join("")}</div>
        </div>
        <div class="form-grid-2">
          <div class="field-block"><label>${this.t("set_font")}</label>
            <select class="storm-select" id="setFont">${window.STORM_UI_FONTS.map((f) => `<option value="${f.id}" ${s.font === f.id ? "selected" : ""}>${f.label}</option>`).join("")}</select>
          </div>
          <div class="field-block"><label>${this.t("set_scale")}: <span id="setScaleVal">${Math.round((s.ui_scale || 1) * 100)}%</span></label>
            <input type="range" id="setScale" min="0.8" max="1.6" step="0.05" value="${s.ui_scale || 1}"/>
          </div>
        </div>`;
      } else if (tab === "reading") {
        body = `<div class="form-grid-2">
          <div class="field-block"><label>${this.t("reader_paper")}</label>
            <select class="storm-select" id="setPaper">${["sync", "day", "sepia", "twilight", "oled"].map((p) => `<option value="${p}" ${s.reader.paper_theme === p ? "selected" : ""}>${this.t("paper_" + p)}</option>`).join("")}</select>
          </div>
          <div class="field-block"><label>${this.t("reader_layout")}</label>
            <select class="storm-select" id="setLayout">${["paginated", "spread", "scroll"].map((m) => `<option value="${m}" ${s.reader.layout_mode === m ? "selected" : ""}>${this.t("layout_" + m)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="field-block"><label>${this.t("set_daily_goal")}</label><input class="storm-input" id="setGoal" type="number" min="5" max="600" value="${s.daily_goal_minutes || 30}"/></div>`;
      } else if (tab === "library") {
        body = `<label class="pub-check"><input type="checkbox" id="setSkipDup" ${s.skip_duplicates ? "checked" : ""}/> ${this.t("set_skip_dup")}</label>
          <label class="pub-check"><input type="checkbox" id="setAutoScan" ${s.auto_scan_on_start ? "checked" : ""}/> ${this.t("set_autoscan")}</label>`;
      } else if (tab === "system") {
        body = `<label class="pub-check"><input type="checkbox" id="setAutoUpd" ${s.auto_check_updates ? "checked" : ""}/> ${this.t("set_autoupdate")}</label>
          <div style="display:flex;gap:8px;align-items:center"><button class="btn-3d btn-primary" id="btnSetCheckUpd" type="button">${this.t("check_updates")}</button></div>
          <div style="font-size:12px;color:var(--muted)">${this.t("data_folder")}: <span style="font-family:var(--mono-family)">${this.esc(this.state.data_dir)}</span> ${this.state.is_portable ? "(" + this.t("portable_mode") + ")" : ""}</div>`;
      } else if (tab === "backup") {
        body = `<div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn-3d btn-primary" id="btnExpBak" type="button">${this.t("export_backup")}</button>
          <button class="btn-3d btn-emerald" id="btnImpBak" type="button">${this.t("import_backup")}</button>
        </div>`;
      } else if (tab === "about") {
        body = `<div style="display:flex;align-items:center;gap:14px">
          <img src="/icon.png" style="width:64px;height:64px;border-radius:14px"/>
          <div>
            <div style="font-size:20px;font-weight:900"><span class="brand-storm">STORM</span> READER ${this.state.version}</div>
            <p style="font-size:12.5px;color:var(--muted);margin-top:4px">${this.t("about_desc")}</p>
          </div>
        </div>
        <div class="card" style="background:var(--bg-2);font-size:12.2px;line-height:1.6">
          <strong style="display:block;margin-bottom:4px">${this.t("ack_title")}</strong>
          <div>ReadEra, Calibre, Foliate, KOReader - UX inspiration</div>
          <div>Mozilla PDF.js &amp; DjVu.js - offline document rendering</div>
          <div>Rust, tao, wry, axum, tokio, zip, quick-xml, encoding_rs, chardetng, image</div>
          <div>SelfPub (LitRes Authors) - editor-concept integration</div>
          <div>STORM LIMITS &amp; STORM TORRENT - STORM AURORA FLUID design system</div>
        </div>`;
      }

      this.openModal(`<div class="m-resize mrg-n" data-mdir="n"></div>
        <div class="m-resize mrg-s" data-mdir="s"></div>
        <div class="m-resize mrg-w" data-mdir="w"></div>
        <div class="m-resize mrg-e" data-mdir="e"></div>
        <div class="m-resize mrg-se" data-mdir="se"></div>
        <div class="modal-head"><h3>${this.t("settings_title")}</h3><button class="col-act-btn" id="mClose" type="button">x</button></div>
        <div class="modal-tabs">${["appearance", "reading", "library", "system", "backup", "about"].map((k) => `<button class="modal-tab ${tab === k ? "active" : ""}" data-stab="${k}" type="button">${this.t("tab_" + k)}</button>`).join("")}</div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot"><button class="btn-3d btn-primary" id="mCloseFoot" type="button">${this.t("close")}</button></div>`, "modal-settings");

      const card = document.getElementById("modalCard");
      const maxW = Math.max(540, window.innerWidth - 32);
      const maxH = Math.max(420, window.innerHeight - 32);
      const initW = Math.max(540, Math.min(maxW, Number(s.settings_modal_w) || 780));
      const initH = Math.max(420, Math.min(maxH, Number(s.settings_modal_h) || 540));
      card.style.width = initW + "px";
      card.style.height = initH + "px";

      card.querySelectorAll(".m-resize").forEach((handle) => {
        handle.onmousedown = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const dir = handle.dataset.mdir || "se";
          const startX = ev.clientX;
          const startY = ev.clientY;
          const rect = card.getBoundingClientRect();
          const startW = rect.width;
          const startH = rect.height;
          let finalW = startW;
          let finalH = startH;
          const onMove = (mv) => {
            const dx = mv.clientX - startX;
            const dy = mv.clientY - startY;
            const limW = Math.max(540, window.innerWidth - 32);
            const limH = Math.max(420, window.innerHeight - 32);
            let nw = startW;
            let nh = startH;
            if (dir.includes("e")) nw = startW + dx * 2;
            else if (dir.includes("w")) nw = startW - dx * 2;
            if (dir.includes("s")) nh = startH + dy * 2;
            else if (dir.includes("n")) nh = startH - dy * 2;
            finalW = Math.max(540, Math.min(limW, nw));
            finalH = Math.max(420, Math.min(limH, nh));
            card.style.width = Math.round(finalW) + "px";
            card.style.height = Math.round(finalH) + "px";
          };
          const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
            this.state.settings.settings_modal_w = Math.round(finalW);
            this.state.settings.settings_modal_h = Math.round(finalH);
            this.ipc("update_settings", this.state.settings);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
        };
      });

      document.getElementById("mClose").onclick = () => this.closeModal();
      document.getElementById("mCloseFoot").onclick = () => this.closeModal();
      document.querySelectorAll("[data-stab]").forEach((b) => {
        b.onclick = () => { this.settingsTab = b.dataset.stab; this.openSettingsModal(); };
      });
      const save = () => { this.ipc("update_settings", this.state.settings); this.applyTheme(); this.render(); };
      const th = document.getElementById("setTheme");
      if (th) th.onchange = (e) => { this.state.settings.theme = e.target.value; save(); };
      const lg = document.getElementById("setLang");
      if (lg) lg.onchange = (e) => { this.state.settings.language = e.target.value; save(); this.openSettingsModal(); };
      const fn = document.getElementById("setFont");
      if (fn) fn.onchange = (e) => { this.state.settings.font = e.target.value; save(); };
      const sc = document.getElementById("setScale");
      if (sc) {
        sc.oninput = (e) => {
          const val = Number(e.target.value);
          this.state.settings.ui_scale = val;
          const lbl = document.getElementById("setScaleVal");
          if (lbl) lbl.textContent = Math.round(val * 100) + "%";
          this.applyTheme();
          window.stormSyncRange && window.stormSyncRange(sc);
        };
        sc.onchange = () => this.ipc("update_settings", this.state.settings);
      }
      window.stormSyncAllRanges && window.stormSyncAllRanges(card);
      document.querySelectorAll("[data-set-acc]").forEach((sw) => {
        sw.onclick = () => { this.state.settings.accent = sw.dataset.setAcc; save(); this.openSettingsModal(); };
      });
      const pp = document.getElementById("setPaper");
      if (pp) pp.onchange = (e) => { this.state.settings.reader.paper_theme = e.target.value; save(); };
      const ly = document.getElementById("setLayout");
      if (ly) ly.onchange = (e) => { this.state.settings.reader.layout_mode = e.target.value; save(); };
      const gl = document.getElementById("setGoal");
      if (gl) gl.onchange = (e) => { this.state.settings.daily_goal_minutes = Number(e.target.value) || 30; save(); };
      const sd = document.getElementById("setSkipDup");
      if (sd) sd.onchange = (e) => { this.state.settings.skip_duplicates = e.target.checked; save(); };
      const as = document.getElementById("setAutoScan");
      if (as) as.onchange = (e) => { this.state.settings.auto_scan_on_start = e.target.checked; save(); };
      const au = document.getElementById("setAutoUpd");
      if (au) au.onchange = (e) => { this.state.settings.auto_check_updates = e.target.checked; save(); };
      const cu = document.getElementById("btnSetCheckUpd");
      if (cu) cu.onclick = () => this.ipc("check_updates");
      const eb = document.getElementById("btnExpBak");
      if (eb) eb.onclick = () => this.ipc("export_backup");
      const ib = document.getElementById("btnImpBak");
      if (ib) ib.onclick = () => this.ipc("import_backup");
    },

    openUpdateModal(info) {
      this.openModal(`<div class="modal-head"><h3>${this.t("update_available")} - STORM READER ${this.esc(info.latest_version)}</h3><button class="col-act-btn" id="mClose" type="button">x</button></div>
        <div class="modal-body">
          <div style="font-size:13px">${this.state.version} -&gt; <strong>${this.esc(info.latest_version)}</strong></div>
          <pre style="white-space:pre-wrap;font-family:inherit;font-size:12px;background:var(--bg-2);padding:12px;border-radius:10px;max-height:260px;overflow-y:auto">${this.esc(info.notes || "")}</pre>
          <div id="updProgWrap" class="hidden"><div class="progress-track"><div class="progress-fill" id="updProgBar" style="width:0%"></div></div><div id="updProgTxt" style="font-size:12px;margin-top:4px"></div></div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mLater" type="button">${this.t("update_later")}</button>
          <button class="btn-3d btn-primary" id="mUpdateNow" type="button">${this.t("update_now")}</button>
        </div>`, "modal-sm");
      document.getElementById("mClose").onclick = () => this.closeModal();
      document.getElementById("mLater").onclick = () => this.closeModal();
      document.getElementById("mUpdateNow").onclick = () => {
        if (!info.download_url) {
          this.ipc("open_url", { url: "https://stormgamesworld.ru/programs?repo=STORM_READER" });
          return;
        }
        document.getElementById("updProgWrap").classList.remove("hidden");
        document.getElementById("mUpdateNow").disabled = true;
        this.ipc("download_update", { url: info.download_url, asset_name: info.asset_name });
      };
    },

    init() {
      // Titlebar & resize grips
      ["titleDragLeft", "titleDragMid"].forEach((id) => {
        document.getElementById(id).addEventListener("mousedown", (e) => {
          if (e.button === 0 && !e.target.closest("button")) this.ipc("win_drag");
        });
        document.getElementById(id).addEventListener("dblclick", (e) => {
          if (!e.target.closest("button")) this.ipc("win_max");
        });
      });
      document.querySelectorAll(".resize-grip").forEach((g) => {
        g.addEventListener("mousedown", () => this.ipc("win_resize", { dir: g.dataset.dir }));
      });
      document.getElementById("btnWinMin").onclick = () => this.ipc("win_min");
      document.getElementById("btnWinMax").onclick = () => this.ipc("win_max");
      document.getElementById("btnWinClose").onclick = () => this.ipc("win_close");
      document.getElementById("btnToggleSidebar").onclick = () => {
        this.state.settings.sidebar_collapsed = !this.state.settings.sidebar_collapsed;
        this.ipc("update_settings", this.state.settings);
        this.applyTheme();
      };
      document.getElementById("btnCompactMode").onclick = () => this.ipc("win_compact");
      document.getElementById("btnOpenSettings").onclick = () => this.openSettingsModal();
      document.getElementById("btnUpdatePill").onclick = () => {
        if (this.state.update_info) this.openUpdateModal(this.state.update_info);
      };
      document.getElementById("btnAddBooks").onclick = () => this.ipc("pick_books");
      document.getElementById("btnScanFolder").onclick = () => this.ipc("pick_folder", { watch: false });
      document.getElementById("btnNewCollectionSide").onclick = () => this.openCollectionModal(null);

      document.querySelectorAll(".sidebar .nav-pill[data-nav]").forEach((btn) => {
        btn.onclick = () => {
          this.nav = btn.dataset.nav;
          this.selectedIds.clear();
          this.render();
        };
      });

      document.addEventListener("click", (e) => {
        const cm = document.getElementById("ctxMenu");
        if (!cm.classList.contains("hidden") && !e.target.closest("#ctxMenu")) cm.classList.add("hidden");
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (!document.getElementById("modalBackdrop").classList.contains("hidden")) {
            this.closeModal();
            return;
          }
          if (!document.getElementById("ctxMenu").classList.contains("hidden")) {
            document.getElementById("ctxMenu").classList.add("hidden");
            return;
          }
          if (!document.getElementById("footnotePopover").classList.contains("hidden")) {
            document.getElementById("footnotePopover").classList.add("hidden");
            return;
          }
          if (window.STORM_READER && window.STORM_READER.zenMode) {
            window.STORM_READER.setZen(false);
            return;
          }
        }
        const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes((document.activeElement && document.activeElement.tagName) || "");
        if (e.ctrlKey && e.key.toLowerCase() === "o") {
          e.preventDefault();
          this.ipc("pick_books");
        }
        if (e.key === "F11" && !document.getElementById("readerShell").classList.contains("hidden")) {
          e.preventDefault();
          window.STORM_READER.setZen(!window.STORM_READER.zenMode);
        }
        if (!inInput && !document.getElementById("readerShell").classList.contains("hidden")) {
          if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
            e.preventDefault();
            window.STORM_READER.nextPage();
          } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
            e.preventDefault();
            window.STORM_READER.prevPage();
          } else if (e.ctrlKey && e.key.toLowerCase() === "d") {
            e.preventDefault();
            window.STORM_READER.addBookmark();
          }
        }
      });

      this.render();
      this.ipc("ui_ready");
    },
  };

  window.stormSyncRange = function (el) {
    if (!el || el.type !== "range") return;
    const min = el.min !== "" ? Number(el.min) : 0;
    const max = el.max !== "" ? Number(el.max) : 100;
    const val = el.value !== "" ? Number(el.value) : min;
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    el.style.setProperty("--range-pct", pct.toFixed(2) + "%");
  };
  window.stormSyncAllRanges = function (root) {
    (root || document).querySelectorAll('input[type="range"]').forEach((el) => {
      window.stormSyncRange(el);
      if (!el.dataset.rangeBound) {
        el.dataset.rangeBound = "1";
        el.addEventListener("input", () => window.stormSyncRange(el));
      }
    });
  };
  window.STORM_APP = APP;

  // Backend callbacks
  window.__stormOnState = function (payload) {
    APP.state = payload;
    APP.render();
    if (window.STORM_READER && window.STORM_READER.drawerMode === "bookmarks") {
      window.STORM_READER.renderDrawer();
    }
  };
  window.__stormToast = function (kind, text) {
    const stack = document.getElementById("toastStack");
    const el = document.createElement("div");
    el.className = "toast " + (kind || "info");
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  };
  window.__stormDragOverlay = function (on) {
    document.getElementById("dragOverlay").classList.toggle("hidden", !on);
  };
  window.__stormOnMaxState = function (isMax) {
    document.getElementById("winMaxSvg").innerHTML = isMax
      ? `<path d="M5 3.5h7.5v7.5M3.5 5.5H11V13H3.5z"/>`
      : `<rect x="3.5" y="3.5" width="9" height="9" rx="1.4"/>`;
  };
  window.__stormOpenBook = function (bookId) {
    const b = APP.state.books.find((x) => x.id === bookId);
    if (b) window.STORM_READER.openBook(b);
  };
  window.__stormOnImportDone = function (summary, openFirst) {
    if (openFirst && summary && summary.added_ids && summary.added_ids.length) {
      setTimeout(() => window.__stormOpenBook(summary.added_ids[0]), 150);
    }
  };
  window.__stormImportProgress = function () {};
  window.__stormOnUpdateChecked = function (info) {
    if (info && info.has_update) {
      APP.openUpdateModal(info);
    } else {
      window.__stormToast("info", `${APP.t("update_current_ok")} (${APP.state.version})`);
    }
  };
  window.__stormUpdateDownload = function (d, total, pct, status) {
    const bar = document.getElementById("updProgBar");
    const txt = document.getElementById("updProgTxt");
    if (bar) bar.style.width = pct + "%";
    if (txt) txt.textContent = `${pct}% (${status})`;
  };
  window.__stormSelfPubAuth = function (ok, data) {
    if (ok) {
      APP.state.selfpub = data;
      window.__stormToast("success", `${APP.t("pub_connected")}: ${data.author_name || data.email}`);
      APP.ipc("selfpub_list_books", { state: APP.pub.remoteState });
    } else {
      window.__stormToast("error", String(data));
    }
    APP.render();
  };
  window.__stormSelfPubBooks = function (st, books) {
    APP.pub.remoteBooks = books || [];
    APP.render();
  };
  window.__stormSelfPubCreated = function (tgt) {
    APP.pub.editorUrl = tgt.editor_url;
    window.__stormToast("success", `SelfPub ID ${tgt.book_id}`);
    APP.ipc("selfpub_list_books", { state: APP.pub.remoteState });
    APP.render();
  };
  window.__stormSelfPubPreview = function (pv) {
    APP.pub.preview = pv;
    APP.render();
  };
  window.__stormSelfPubProgress = function (stage, done, total, msg) {
    APP.pub.progressPct = total > 0 ? Math.min(96, Math.round((done / total) * 90) + 5) : 50;
    APP.pub.progressMsg = msg || stage;
    APP.render();
  };
  window.__stormSelfPubDone = function (ok, res) {
    APP.pub.pushing = false;
    if (ok) {
      APP.pub.lastResult = res;
      APP.pub.progressPct = 100;
      window.__stormToast("success", APP.t("pub_done_title"));
    } else {
      window.__stormToast("error", String(res));
    }
    APP.render();
  };
  window.__stormSelfPubPublished = function (ok, info) {
    if (ok) window.__stormToast("success", `Published ID ${info}`);
    else window.__stormToast("error", String(info));
  };

  document.addEventListener("DOMContentLoaded", () => APP.init());
})();
