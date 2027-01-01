/* STORM READER - Main Application Controller (Library, Collections, Stats, SelfPub, Guide, Settings) */
(function () {
  "use strict";

  const INITIAL_CHUNK = 120;
  const CHUNK_STEP = 120;

  function localDateKey(d) {
    const dt = d || new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function detectInitialLang() {
    try {
      if (window.detectBrowserLang) return window.detectBrowserLang();
    } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    return "en";
  }

  function normalizeThemeId(rawId) {
    const raw0 = String(rawId || "midnight").trim().toLowerCase();
    const raw = raw0
      .replace(/^storm[\s_-]+/, "")
      .replace(/^theme-/, "")
      .replace(/[\s-]+/g, "_");
    const legacy = {
      dark: "blade",
      cyberpunk: "cyberpunk_2077",
      warhammer: "warhammer_40k",
      warhammer40k: "warhammer_40k",
      elemental: "elements",
      storm: "energy",
    };
    const mapped = legacy[raw] || raw;
    const list = window.STORM_THEMES || [];
    if (!list.length || list.some((t) => t.id === mapped)) return mapped;
    return "midnight";
  }

  const PRISM_ICON_PACKS = [
    "minimal",
    "studio_3d",
    "neo_enamel",
    "vector_ink",
    "duotone_pro",
  ];
  function normalizeIconPack(rawPack) {
    const p = String(rawPack || "").trim().toLowerCase();
    return PRISM_ICON_PACKS.includes(p) ? p : "studio_3d";
  }

  function normalizeBookTitle(raw) {
    let work = String(raw || "")
      .replace(/[\u2012\u2013\u2014\u2015]/g, "-")
      .trim();
    const reEd = /(?:\s*[\(\[]\s*(?:\d+-?е\s+изд(?:ание)?|изд(?:ание)?\.?\s*\d*|черновик|draft|edition\s*\d*|ред(?:акция)?\.?[^)\]]*|полная\s+версия|испр\.?[^)\]]*)\s*[\)\]]\s*|\s*-\s*(?:\d+-?е\s+изд(?:ание)?|черновик|draft)\s*)$/i;
    for (let i = 0; i < 3; i++) {
      const stripped = work.replace(reEd, "").trim();
      if (stripped === work || !stripped) break;
      work = stripped;
    }
    return work
      .toLowerCase()
      .replace(/\u0451/g, "\u0435")
      .replace(/[«»"'`()\[\]{}:;.,!?\-_/\\]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function resolveUiFont(rawId) {
    const fonts = window.STORM_UI_FONTS || [];
    if (!fonts.length) return null;
    const legacy = {
      century_gothic: "Century Gothic",
      inter: "Inter",
      jakarta: "Plus Jakarta Sans",
      geist: "Geist",
      manrope: "Manrope",
      outfit: "Outfit",
      montserrat: "Montserrat",
      rubik: "Rubik",
      orbitron: "Rajdhani",
      rajdhani: "Rajdhani",
      jetbrains: "JetBrains Mono",
      cascadia: "Cascadia Code",
    };
    const key = String(rawId || "").trim();
    const mapped = legacy[key.toLowerCase()] || key;
    return fonts.find((f) => f.id === mapped || f.label === mapped || f.id.toLowerCase() === mapped.toLowerCase()) || fonts[0];
  }

  function selectLocalizedReleaseNotes(notes, lang) {
    const raw = String(notes || "").trim();
    if (!raw) return "";
    const norm = lang === "pt" ? "pt-BR" : (lang || "en");
    const langMeta = (window.STORM_LANGS || []).find((l) => l.code === norm);
    const enMeta = (window.STORM_LANGS || []).find((l) => l.code === "en");
    const candidates = [
      langMeta ? langMeta.label : "",
      norm,
      norm.toLowerCase(),
      norm.split("-")[0],
    ].filter(Boolean);
    const fallbackCandidates = [enMeta ? enMeta.label : "English", "en", "english"];

    const matchDetails = (targets) => {
      const re = /<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
      let m;
      while ((m = re.exec(raw)) !== null) {
        const sum = m[1].replace(/<[^>]+>/g, "").trim().toLowerCase();
        for (const t of targets) {
          if (sum === t.toLowerCase() || sum.includes(t.toLowerCase())) {
            return m[2].trim();
          }
        }
      }
      return "";
    };

    const hit = matchDetails(candidates);
    if (hit) return hit;

    const markerRe = new RegExp(`<!--\\s*lang:${norm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*-->([\\s\\S]*?)(?=<!--\\s*lang:|$)`, "i");
    const mm = raw.match(markerRe);
    if (mm && mm[1].trim()) return mm[1].trim();

    const fb = matchDetails(fallbackCandidates);
    if (fb) return fb;
    return raw.replace(/<\/?(?:details|summary)[^>]*>/gi, "").trim();
  }

  function renderReleaseMd(md, esc) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inList = false;
    const inline = (txt) => {
      let s = esc(txt);
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      return s;
    };
    const closeList = () => {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
    };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeList();
        continue;
      }
      if (/^#{1,4}\s+/.test(line)) {
        closeList();
        out.push(`<h4>${inline(line.replace(/^#{1,4}\s+/, ""))}</h4>`);
      } else if (/^[-*]\s+/.test(line)) {
        if (!inList) {
          out.push("<ul>");
          inList = true;
        }
        out.push(`<li>${inline(line.replace(/^[-*]\s+/, ""))}</li>`);
      } else {
        closeList();
        out.push(`<p style="margin:4px 0">${inline(line)}</p>`);
      }
    }
    closeList();
    return out.join("");
  }

  const APP = {
    state: {
      version: "1.0.38",
      platform: "windows",
      os_language: "",
      settings: {
        theme: "midnight",
        accent: "#8b5cf6",
        font: "Century Gothic",
        language: "auto",
        ui_scale: 1.0,
        nav_structure: "s1",
        icon_pack: "prism_crystal_3d",
        layout_view: "flagship",
        icon_only_nav: false,
        sidebar_width: 268,
        reduced_motion: false,
        glass_blur: 18,
        glass_enabled: true,
        dot_grid_enabled: true,
        library_view: "grid",
        sort_by: "last_opened_at",
        sort_dir: "desc",
        watch_folders: [],
        scan_recursive_default: true,
        daily_goal_minutes: 30,
        skip_duplicates: true,
        auto_scan_on_start: false,
        auto_check_updates: true,
        close_to_tray: true,
        always_on_top: false,
        settings_modal_w: 920,
        settings_modal_h: 748,
        skipped_update_version: null,
        sync_ecosystem_profile: true,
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
          keep_screen_on: true,
          volume_keys_turn: true,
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
    nav: "all", // all | reading | favorites | to_read | finished | trash | authors | series | folders | quotes | stats | publish | guide | col:<id>
    search: "",
    formatFilter: "all",
    seriesSearch: "",
    seriesSort: "name",
    expandedSeries: new Set(),
    _seriesViewSort: null,
    _seriesViewDir: null,
    _lastLibNav: null,
    _seriesSearchTimer: 0,
    selectedIds: new Set(),
    visibleBookIds: [],
    lastSelectedBookId: null,
    selectionMode: false,
    settingsTab: "appearance",
    _previewHover: { theme: null, accent: null, font: null, iconPack: null, navStruct: null, layoutView: null },
    _searchTimer: 0,
    _renderLimit: INITIAL_CHUNK,
    _sentinelObserver: null,
    _coverEpoch: 1,
    _lastCoverSig: null,
    _forceCoverReload: false,
    _lastThemeSig: "",
    _snapRafId: 0,
    _lastFsToggleTs: 0,
    isFullscreen: false,
    _mobileFmtOpen: false,
    _modalResizeCleanup: null,
    _modalKeyCleanup: null,
    pub: {
      bookId: "",
      editorUrl: "",
      remoteState: "unpublished",
      remoteBooks: [],
      remoteSearch: "",
      targetStatus: null,
      targetStatusLoading: false,
      _statusCheckTimer: 0,
      preview: null,
      autoMeta: null,
      selectedChapters: null,
      opts: {
        skip_cover_and_titlepage: true,
        include_images: true,
        include_footnotes: true,
        normalize_hyphens: true,
        update_title_block: false,
        insert_trial_end_after_chapter: null,
        sync_cover: true,
        sync_annotation: true,
        sync_genres_tags: true,
        sync_ratings_flags: true,
      },
      showCookieBox: false,
      creating: false,
      pushing: false,
      metaSyncing: false,
      progressPct: 0,
      progressMsg: "",
      lastError: "",
      _pendingCreateTitle: "",
      lastResult: null,
      lastMetaSync: null,
      genreCatalog: [],
      tagPool: [],
      genreSearch: "",
      tagSearch: "",
      genreOpen: false,
      tagOpen: false,
      metaEdits: null,
      _tagSearchTimer: 0,
    },

    isAndroid() {
      return Boolean(window.StormAndroid) || this.state.platform === "android";
    },

    isMobileLandscape() {
      const w = window.innerWidth || 0;
      const h = window.innerHeight || 0;
      if (w <= h || h <= 0) return false;
      if (this.isAndroid()) return h <= 720;
      return h <= 560 && w <= 1080;
    },

    fmtSeriesIdx(val) {
      if (val == null || val === "") return "";
      const n = Number(val);
      if (!Number.isFinite(n)) return "";
      return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
    },

    clearSeriesSortOverride() {
      this._seriesViewSort = null;
      this._seriesViewDir = null;
    },

    openSeriesView(serName) {
      const name = String(serName || "").trim();
      if (!name) return;
      this.nav = "ser:" + name;
      this._seriesViewSort = "series";
      this._seriesViewDir = "asc";
      this.search = "";
      this.formatFilter = "all";
      this.selectedIds.clear();
      this._renderLimit = INITIAL_CHUNK;
      this.render();
    },

    seriesCountLabel(n) {
      if (this.lang() === "ru" && window.pluralRu) return `${n} ${window.pluralRu(n, "серия", "серии", "серий")}`;
      return `${n} ${this.t("series_count_word")}`;
    },

    booksCountLabel(n) {
      if (this.lang() === "ru" && window.pluralRu) return `${n} ${window.pluralRu(n, "книга", "книги", "книг")}`;
      return `${n} ${this.t("books_word")}`;
    },

    haptic() {
      try {
        if (window.StormAndroid && window.StormAndroid.haptic) window.StormAndroid.haptic();
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    getSessionToken() {
      if (this._sessionToken) return this._sessionToken;
      try {
        const q = new URLSearchParams(window.location.search).get("token");
        if (q) {
          this._sessionToken = q;
          return q;
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      return "";
    },

    connectEventsSse() {
      if (this._sse || window.ipc || typeof EventSource === "undefined" || window.location.protocol === "file:") return;
      const ALLOWED_SSE_FNS = new Set([
        "__stormOnState",
        "__stormOnDuplicatesFound",
        "__stormOnBookProgress",
        "__stormToast",
        "__stormToastKey",
        "__stormDragOverlay",
        "__stormSnapMaxState",
        "__stormOnMaxState",
        "__stormOnFullscreenState",
        "__stormOpenBook",
        "__stormOnImportDone",
        "__stormImportProgress",
        "__stormOnUpdateChecked",
        "__stormUpdateDownload",
        "__stormUpdateDownloadError",
        "__stormOpenAbout",
        "__stormSelfPubAuth",
        "__stormSelfPubBooks",
        "__stormSelfPubBookStatus",
        "__stormSelfPubCreated",
        "__stormSelfPubPreview",
        "__stormSelfPubAutoMeta",
        "__stormSelfPubProgress",
        "__stormSelfPubDone",
        "__stormSelfPubMetaSyncDone",
        "__stormSelfPubPublished",
        "__stormAndroidUpdateReady",
        "__stormAndroidFileReady",
        "__stormAndroidAction",
        "__stormTtsProgress",
        "__stormTtsStatus",
        "__stormOnFontsUpdated",
      ]);
      const tok = this.getSessionToken();
      const url = tok ? `/api/events?token=${encodeURIComponent(tok)}` : "/api/events";
      try {
        const es = new EventSource(url);
        this._sse = es;
        es.onopen = () => {
          this._sseReady = true;
          this.ipc("ui_ready");
        };
        es.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data || "{}");
            if (msg && typeof msg.fn === "string" && ALLOWED_SSE_FNS.has(msg.fn)) {
              const fn = window[msg.fn];
              if (typeof fn === "function") {
                fn(...(Array.isArray(msg.args) ? msg.args : []));
              }
            }
          } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        };
        es.onerror = () => {
          try { es.close(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          this._sse = null;
          this._sseReady = false;
          setTimeout(() => this.connectEventsSse(), 2000);
        };
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    toggleMobileSidebar(forceOpen) {
      const sb = document.getElementById("sidebar");
      const bd = document.getElementById("sidebarBackdrop");
      if (!sb || !bd) return;
      const next = typeof forceOpen === "boolean" ? forceOpen : !sb.classList.contains("mobile-open");
      sb.classList.toggle("mobile-open", next);
      bd.classList.toggle("hidden", !next);
    },

    syncMobileDock() {
      const dock = document.getElementById("mobileBottomDock");
      if (!dock) return;
      const cur = this.nav;
      const mapped = (cur === "collections" || cur.startsWith("col:")) ? "collections"
        : cur === "reading" ? "reading"
        : cur === "publish" ? "publish"
        : (cur.startsWith("ser:") || ["menu", "favorites", "to_read", "postponed", "finished", "dropped", "trash", "authors", "series", "folders", "quotes", "stats", "guide"].includes(cur)) ? "menu"
        : "all";
      dock.querySelectorAll(".mdock-btn").forEach((b) => {
        const isAct = b.dataset.mdock === mapped;
        b.classList.toggle("active", isAct);
        b.setAttribute("aria-selected", isAct ? "true" : "false");
      });
    },

    ipc(cmd, payload) {
      const pl = payload || {};
      if (window.ipc && window.ipc.postMessage) {
        window.ipc.postMessage(JSON.stringify({ cmd, payload: pl }));
        return;
      }
      // Android native bridge interception
      const sa = window.StormAndroid;
      if (sa) {
        if (cmd === "pick_books" && sa.pickBooks) { sa.pickBooks(); return; }
        if (cmd === "pick_folder" && sa.pickFolder) { sa.pickFolder(Boolean(pl.watch), pl.recursive !== false); return; }
        if (cmd === "pick_book_cover" && sa.pickCover) { sa.pickCover(String(pl.id || "")); return; }
        if (cmd === "import_backup" && sa.pickBackup) { sa.pickBackup(); return; }
        if (cmd === "pick_custom_font" && sa.pickFont) { sa.pickFont(); return; }
        if (cmd === "open_url" && sa.openUrl) { sa.openUrl(String(pl.url || "")); return; }
        if (cmd === "copy_text" && sa.copyText) { sa.copyText(String(pl.text || "")); return; }
        if (cmd === "win_fullscreen" && sa.setImmersive) { sa.setImmersive(Boolean(pl.on)); return; }
        if (cmd === "toggle_fullscreen" && sa.setImmersive) { sa.setImmersive(!this.isFullscreen); return; }
        if (cmd === "show_in_explorer" && sa.shareFile) { sa.shareFile(String(pl.path || ""), "*/*"); return; }
        if (cmd === "win_min" || cmd === "win_max" || cmd === "win_close" || cmd === "win_drag" || cmd === "win_resize" || cmd === "win_compact") {
          return;
        }
      }
      if (window.location.protocol === "file:") return;
      const headers = { "Content-Type": "application/json" };
      const tok = this.getSessionToken();
      if (tok) headers["X-Storm-Token"] = tok;
      fetch("/api/ipc", {
        method: "POST",
        headers,
        body: JSON.stringify({ cmd, payload: pl }),
      }).then((r) => (r ? r.text() : "")).catch((err) => {
        if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err);
      });
    },

    detectOsLangFromState() {
      const raw = (this.state && this.state.os_language) || detectInitialLang();
      return raw === "pt" ? "pt-BR" : raw;
    },

    effectiveUiScale() {
      if (this.isAndroid() || this.isMobileLandscape() || window.innerWidth <= 600) return 1;
      const v = Number((this.state.settings && this.state.settings.ui_scale) || 0);
      return v <= 0.01 ? 1 : v;
    },

    lang() {
      const raw = this.state.settings && this.state.settings.language;
      const code = (!raw || raw === "auto") ? this.detectOsLangFromState() : raw;
      return code === "pt" ? "pt-BR" : code;
    },

    t(key) {
      return window.t ? window.t(this.lang(), key) : key;
    },

    localizeBackendText(raw) {
      const s = String(raw ?? "").trim();
      if (!s) return "";
      if (s.startsWith("ERR:")) {
        const rest = s.slice(4);
        const sep = rest.indexOf("|");
        if (sep >= 0) {
          const key = rest.slice(0, sep);
          const arg = rest.slice(sep + 1);
          const base = this.t(key);
          const locArg = arg.startsWith("ERR:") ? this.localizeBackendText(arg) : arg;
          return base !== key ? `${base}: ${locArg}` : locArg;
        }
        const tr = this.t(rest);
        if (tr !== rest) return tr;
        if (rest === "err_sp_already_running") return this.t("sp_already_running");
        return s;
      }
      // Fallback localization for legacy plain status tokens
      const map = {
        "Saving manuscript...": "pub_stage_patch",
        "Reading existing editor state...": "pub_stage_prepare",
        "Syncing & verifying metadata...": "pub_stage_verify",
        "Creating book...": "sp_creating_book",
        "Initializing file...": "sp_creating_book",
        "Waiting for SelfPub file readiness...": "sp_stage_wait_ready",
        "Creating chapter...": "sp_stage_create_chapter",
        "importing": "sp_stage_wait_ready",
        "Создание книги в SelfPub уже выполняется...": "sp_already_running",
        "Передача книги в SelfPub уже выполняется": "sp_already_running",
        "Передача книги в SelfPub уже выполняется...": "sp_already_running",
        "Done": "pub_stage_done",
        "downloading": "upd_status_downloading",
        "launching": "upd_status_launching",
        "Book not found": "err_book_not_found",
        "Not authenticated in SelfPub.": "err_sp_not_auth",
      };
      if (Object.prototype.hasOwnProperty.call(map, s)) {
        return this.t(map[s]);
      }
      return s;
    },

    esc(s) {
      return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    },

    fmtSize(bytes) {
      if (!bytes) return "0 " + this.t("unit_b");
      if (bytes < 1024) return bytes + " " + this.t("unit_b");
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " " + this.t("unit_kb");
      return (bytes / (1024 * 1024)).toFixed(1) + " " + this.t("unit_mb");
    },

    parseSelfPubId(raw) {
      const s = String(raw || "").trim();
      if (!s) return null;
      if (/^\d+$/.test(s)) return s;
      try {
        const u = new URL(s);
        if (u.protocol !== "https:") return null;
        if (u.port || u.username || u.password) return null;
        const host = u.hostname.toLowerCase();
        if (host !== "selfpub.ru" && host !== "www.selfpub.ru") return null;
        const m = u.pathname.match(/^\/books(?:\/new-master)?\/(\d+)(?:\/|$)/i);
        return m ? m[1] : null;
      } catch {
        return null;
      }
    },

    extractSelfPubChapterId(rawUrl) {
      const s = String(rawUrl || "").trim();
      if (!s) return null;
      try {
        const u = new URL(s);
        if (u.protocol !== "https:") return null;
        if (u.port || u.username || u.password) return null;
        const host = u.hostname.toLowerCase();
        if (host !== "selfpub.ru" && host !== "www.selfpub.ru") return null;
        const c = u.searchParams.get("chapterId");
        return c && /^\d+$/.test(c) ? c : null;
      } catch {
        return null;
      }
    },

    buildSelfPubEditorUrl(rawTarget, lr) {
      const pid = this.parseSelfPubId(rawTarget);
      if (!pid) return null;
      let cid = null;
      if (lr && String(lr.book_id) === String(pid)) {
        if (lr.chapter_id != null && /^\d+$/.test(String(lr.chapter_id))) {
          cid = String(lr.chapter_id);
        } else if (lr.chapter_url) {
          cid = this.extractSelfPubChapterId(lr.chapter_url);
        } else if (lr.editor_url) {
          cid = this.extractSelfPubChapterId(lr.editor_url);
        }
      }
      if (!cid && rawTarget) {
        cid = this.extractSelfPubChapterId(rawTarget);
      }
      return cid
        ? `https://selfpub.ru/books/${pid}/editor-concept/?chapterId=${cid}`
        : `https://selfpub.ru/books/${pid}/editor-concept/?`;
    },

    buildSelfPubMasterUrl(rawTarget) {
      const pid = this.parseSelfPubId(rawTarget);
      return pid ? `https://selfpub.ru/books/${pid}` : null;
    },

    isTypingTarget(el) {
      if (!el || el === document.body || el === document.documentElement) return false;
      if (el.isContentEditable) return true;
      const tag = (el.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (typeof el.closest === "function" && el.closest("[contenteditable=''], [contenteditable='true']")) return true;
      return false;
    },

    setFullscreen(on) {
      const target = Boolean(on);
      if (window.ipc && window.ipc.postMessage) {
        this.ipc("win_fullscreen", { on: target });
        return;
      }
      if (window.AndroidBridge && typeof window.AndroidBridge.setImmersive === "function") {
        try { window.AndroidBridge.setImmersive(target); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        window.__stormOnFullscreenState && window.__stormOnFullscreenState(target);
        return;
      }
      if (window.StormAndroid && typeof window.StormAndroid.setImmersive === "function") {
        try { window.StormAndroid.setImmersive(target); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        window.__stormOnFullscreenState && window.__stormOnFullscreenState(target);
        return;
      }
      if (target) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); });
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); });
      }
    },

    toggleFullscreen() {
      const now = Date.now();
      if (now - (this._lastFsToggleTs || 0) < 120) return;
      this._lastFsToggleTs = now;
      if (window.ipc && window.ipc.postMessage) {
        this.ipc("toggle_fullscreen", { action: "toggle_fullscreen" });
        return;
      }
      const next = !this.isFullscreen;
      if (window.AndroidBridge && typeof window.AndroidBridge.setImmersive === "function") {
        try { window.AndroidBridge.setImmersive(next); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        window.__stormOnFullscreenState && window.__stormOnFullscreenState(next);
        return;
      }
      if (window.StormAndroid && typeof window.StormAndroid.setImmersive === "function") {
        try { window.StormAndroid.setImmersive(next); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        window.__stormOnFullscreenState && window.__stormOnFullscreenState(next);
        return;
      }
      if (document.fullscreenElement) {
        document.exitFullscreen && document.exitFullscreen().catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); });
      } else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); });
      }
    },

    openHotkeyMapModal() {
      const groups = [
        {
          title: this.t("hotkeys_sec_window"),
          rows: [
            ["F11", this.t("hk_f11")],
            ["Esc", this.t("hk_esc")],
            ["F1 / ?", this.t("hk_f1")],
            ["Ctrl+K / /", this.t("hk_cmd_palette")],
            ["Ctrl+F", this.t("hk_find")],
            ["Ctrl+,", this.t("hk_settings")],
            ["Ctrl+B", this.t("hk_sidebar")],
            ["F5 / Ctrl+R", this.t("hk_refresh")],
            ["Ctrl+S", this.t("hk_save")],
            ["Ctrl+Z / Ctrl+Y", this.t("hk_undo_redo")],
            ["Ctrl++ / - / 0", this.t("hk_zoom")],
            ["Ctrl+O", this.t("hk_open_books")],
            ["Ctrl+Q", this.t("hk_quit")],
          ],
        },
        {
          title: this.t("hotkeys_sec_nav"),
          rows: [
            ["Ctrl+1 .. Ctrl+6", this.t("hk_nav_sections")],
            ["Alt+1 .. Alt+5", this.t("hk_nav_structs")],
          ],
        },
        {
          title: this.t("hotkeys_sec_reader"),
          rows: [
            ["<- / -> / Space", this.t("hk_reader_pages")],
            ["Ctrl+D", this.t("hk_reader_bookmark")],
          ],
        },
        {
          title: this.t("hotkeys_sec_sanctuary"),
          rows: [
            ["Q / E / Wheel", this.t("hk_sanc_rotate")],
            ["R", this.t("hk_sanc_lay")],
            ["Click", this.t("hk_sanc_hotspots")],
          ],
        },
      ];

      const renderGroup = (g) => `<section class="hotkey-group">
                <h4 class="hotkey-group-title">${this.esc(g.title)}</h4>
                <div class="hotkey-list">
                  ${g.rows.map(([keys, desc]) => `<div class="hotkey-row">
                    <span class="hotkey-keys">${keys.split(" / ").map((k) => `<kbd>${this.esc(k)}</kbd>`).join(" / ")}</span>
                    <span class="hotkey-desc">${this.esc(desc)}</span>
                  </div>`).join("")}
                </div>
              </section>`;

      this.openModal(`<div id="hotkeyMapModal" class="hotkey-map-root">
          <div class="modal-head">
            <h3>${this.esc(this.t("hotkeys_title"))}</h3>
          </div>
          <div class="modal-body hotkey-map-body">
            <p class="hotkey-map-note">${this.esc(this.t("hk_hint_layouts"))}</p>
            <div class="hotkey-groups">
              <div class="hotkey-col">${renderGroup(groups[0])}</div>
              <div class="hotkey-col">${groups.slice(1).map(renderGroup).join("")}</div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn-3d btn-ghost" id="btnHkOpenGuide" type="button">${this.esc(this.t("nav_guide"))}</button>
            <button class="btn-3d btn-primary" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button>
          </div>
        </div>`, "modal-md hotkey-modal");

      const closeBtn = document.getElementById("mCloseFoot");
      if (closeBtn) closeBtn.onclick = () => this.closeModal();
      const guideBtn = document.getElementById("btnHkOpenGuide");
      if (guideBtn) guideBtn.onclick = () => {
        this.closeModal();
        if (window.STORM_READER) window.STORM_READER.closeShell();
        this.nav = "guide";
        this.render();
      };
    },

    applyTheme(force) {
      const s = this.state.settings || {};
      const lang = this.lang();
      const isAnd = this.isAndroid();
      const isLs = this.isMobileLandscape();
      const themeSig = [
        s.theme || "midnight",
        s.accent || "",
        s.font || "",
        lang,
        s.ui_scale || 0,
        s.nav_structure || "s1",
        normalizeIconPack(s.icon_pack),
        s.layout_view || "flagship",
        s.icon_only_nav ? 1 : 0,
        s.sidebar_collapsed ? 1 : 0,
        s.reduced_motion ? 1 : 0,
        s.glass_blur ?? 18,
        s.glass_enabled === false ? 0 : 1,
        s.dot_grid_enabled === false ? 0 : 1,
        s.sidebar_width || 268,
        s.close_to_tray === false ? 0 : 1,
        isAnd ? 1 : 0,
        isLs ? 1 : 0,
      ].join("|");
      if (!force && this._lastThemeSig === themeSig) {
        this.syncHorizNavActive();
        this.syncMobileDock();
        return;
      }
      this._lastThemeSig = themeSig;

      const isRtl = lang === "ar" || lang === "ur";
      document.documentElement.lang = lang;
      document.documentElement.dir = isRtl ? "rtl" : "ltr";

      const normThemeId = normalizeThemeId(s.theme);
      const activeThemeObj = (window.STORM_THEMES || []).find((x) => x.id === normThemeId) || (window.STORM_THEMES || [])[0];
      const isLightTheme = Boolean(activeThemeObj && activeThemeObj.isLight);
      const themeBg = (activeThemeObj && activeThemeObj.bg) ? activeThemeObj.bg : (isLightTheme ? "#f5f7fb" : "#0b0e17");
      document.documentElement.style.colorScheme = isLightTheme ? "only light" : "only dark";
      const metaCs = document.querySelector('meta[name="color-scheme"]');
      if (metaCs) metaCs.setAttribute("content", isLightTheme ? "only light" : "only dark");
      const metaTc = document.querySelector('meta[name="theme-color"]');
      if (metaTc) metaTc.setAttribute("content", themeBg);

      const themeCls = (activeThemeObj && activeThemeObj.cssClass) ? activeThemeObj.cssClass : ("theme-" + normThemeId.replace(/_/g, "-"));
      for (const cls of Array.from(document.body.classList)) {
        if (cls.startsWith("theme-")) document.body.classList.remove(cls);
      }
      document.body.classList.add(themeCls);
      document.body.classList.toggle("is-android", isAnd);
      document.body.classList.toggle("is-mobile-landscape", isLs);
      document.body.classList.toggle("icon-only-nav", Boolean(s.icon_only_nav));
      if (!s.icon_only_nav) document.body.removeAttribute("data-icon-only");
      document.body.classList.toggle("sidebar-collapsed", Boolean(s.sidebar_collapsed));
      document.body.classList.toggle("reduced-motion", Boolean(s.reduced_motion));
      const rawGb = Number(s.glass_blur);
      const glassBlur = Number.isFinite(rawGb) ? Math.max(0, Math.min(28, Math.round(rawGb))) : 18;
      document.documentElement.style.setProperty("--st-glass-blur", glassBlur + "px");
      document.body.classList.toggle("st-no-glass", s.glass_enabled === false);
      document.body.classList.toggle("st-no-dots", s.dot_grid_enabled === false);
      document.body.removeAttribute("data-design-system");
      document.body.dataset.struct = s.nav_structure || "s1";
      document.body.dataset.iconPack = normalizeIconPack(s.icon_pack);
      document.body.dataset.layoutView = s.layout_view || "flagship";
      const stThNow = document.getElementById("stBarTheme");
      if (stThNow) stThNow.textContent = activeThemeObj ? activeThemeObj.label : "STORM MIDNIGHT";
      const stDes = document.getElementById("stBarDesign");
      if (stDes) stDes.textContent = "STORM PRISM";
      const modalBlurPx = Math.max(10, Math.min(28, glassBlur));
      document.documentElement.style.setProperty("--st-modal-blur", modalBlurPx + "px");
      this.refreshPrismIcons(normalizeIconPack(s.icon_pack));
      if (window.StormAndroid && window.StormAndroid.setSystemBarTheme && activeThemeObj) {
        try {
          window.StormAndroid.setSystemBarTheme(activeThemeObj.bg || "#f8fafd", Boolean(activeThemeObj.isLight));
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      const accList = window.STORM_ACCENTS || [];
      const acc = accList.find((a) => a.hex.toLowerCase() === (s.accent || "").toLowerCase()) || accList[0] || { hex: "#8b5cf6", rgb: "139, 92, 246" };
      if (window.StormAndroid && typeof window.StormAndroid.syncTheme === "function") {
        try {
          window.StormAndroid.syncTheme(normThemeId, acc.hex || "#8b5cf6", lang);
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormAndroid:syncTheme]", err); }
      }
      document.documentElement.style.setProperty("--accent", acc.hex);
      document.documentElement.style.setProperty("--accent-rgb", acc.rgb);
      const ACCENT_BTN_GRADS = {
        "#8b5cf6": ["#7c3aed", "#6d28d9"],
        "#06b6d4": ["#0e7490", "#155e75"],
        "#3b82f6": ["#2563eb", "#1d4ed8"],
        "#6366f1": ["#4f46e5", "#4338ca"],
        "#14b8a6": ["#0f766e", "#115e59"],
        "#10b981": ["#047857", "#065f46"],
        "#84cc16": ["#4d7c0f", "#3f6212"],
        "#f59e0b": ["#b45309", "#92400e"],
        "#f97316": ["#c2410c", "#9a3412"],
        "#ef4444": ["#dc2626", "#b91c1c"],
        "#f43f5e": ["#e11d48", "#be123c"],
        "#ec4899": ["#db2777", "#be185d"],
        "#e2e8f0": ["#475569", "#334155"],
      };
      const gPair = ACCENT_BTN_GRADS[acc.hex.toLowerCase()] || ["#7c3aed", "#6d28d9"];
      document.documentElement.style.setProperty("--s-btn-top", gPair[0]);
      document.documentElement.style.setProperty("--s-btn-bot", gPair[1]);
      document.documentElement.style.setProperty("--accent-fg", "#ffffff");
      const font = resolveUiFont(s.font);
      if (font) {
        document.documentElement.style.setProperty("--font-family", font.css);
        document.body.style.fontFamily = font.css;
      }
      const effScale = (!s.ui_scale || Number(s.ui_scale) <= 0.01 || isAnd || isLs || window.innerWidth <= 600) ? 1 : Number(s.ui_scale);
      document.documentElement.style.setProperty("--ui-scale", String(effScale));

      // Clean OS/header product name without version or underscore (Law #44)
      const tt = document.getElementById("titleText");
      if (tt) tt.textContent = "STORM READER";
      document.title = "STORM READER";

      document.querySelectorAll("[data-i18n]").forEach((el) => {
        el.textContent = this.t(el.dataset.i18n);
      });
      const HOTKEY_HINTS = {
        btnToggleSidebar: "Ctrl+B",
        btnOpenSettings: "Ctrl+,",
        btnReaderSearch: "Ctrl+F",
        btnReaderBookmark: "Ctrl+D",
        btnReaderZen: "F11",
      };
      document.querySelectorAll("[data-i18n-title]").forEach((el) => {
        let val = this.t(el.dataset.i18nTitle);
        const hint = el.id && HOTKEY_HINTS[el.id];
        if (hint && !val.includes(hint)) val = `${val} (${hint})`;
        el.setAttribute("title", val);
      });
      document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
        const val = this.t(el.dataset.i18nAria);
        el.setAttribute("aria-label", val);
      });

      const closeBtn = document.getElementById("btnWinClose");
      if (closeBtn) {
        const closeTip = this.t(s.close_to_tray === false ? "close" : "tip_close_tray");
        closeBtn.setAttribute("title", closeTip);
        closeBtn.setAttribute("aria-label", closeTip);
      }

      const sb = document.getElementById("sidebar");
      if (sb) {
        sb.classList.toggle("collapsed", Boolean(s.sidebar_collapsed));
        if (s.sidebar_width && Number(s.sidebar_width) >= 224) {
          sb.style.setProperty("--sidebar-width", Math.max(224, Math.min(420, Number(s.sidebar_width))) + "px");
        }
      }
      document.querySelectorAll(".sidebar .nav-pill").forEach((pill) => {
        const lbl = pill.querySelector(".nav-label");
        if (lbl) pill.setAttribute("data-tip", lbl.textContent.trim());
      });
      this.syncHorizNav();
      this.syncMobileDock();
      // Keep active Settings chips synchronized whenever theme/accent/font updates live
      const tcWrap = document.getElementById("themeChips");
      if (tcWrap) {
        tcWrap.querySelectorAll(".theme-chip").forEach((el) => {
          el.classList.toggle("active", normalizeThemeId(el.dataset.theme) === normThemeId);
        });
      }
      const adWrap = document.getElementById("accentDots");
      if (adWrap) {
        const activeHex = (acc.hex || "").toLowerCase();
        adWrap.querySelectorAll(".accent-dot").forEach((el) => {
          el.classList.toggle("active", (el.dataset.accent || "").toLowerCase() === activeHex);
        });
      }
      const fpWrap = document.getElementById("fontPills");
      if (fpWrap) {
        const activeFontId = (typeof resolveUiFont === "function" ? resolveUiFont(s.font) : null)?.id || s.font || "Century Gothic";
        fpWrap.querySelectorAll(".font-pill").forEach((el) => {
          el.classList.toggle("active", (el.dataset.font || "") === activeFontId);
        });
      }
      if (typeof this.syncSnapMaxRect === "function") this.syncSnapMaxRect();

      if (window.STORM_READER) window.STORM_READER.applyVisualSettings();
    },

    syncHorizNavActive() {
      const listEl = document.getElementById("hypHorizList");
      if (!listEl) return;
      listEl.querySelectorAll("[data-hnav]").forEach((btn) => {
        const navId = btn.dataset.hnav;
        const isActive = navId === this.nav || (navId === "series" && this.nav.startsWith("ser:"));
        btn.classList.toggle("active", isActive);
        const srcBadge = document.querySelector(`.sidebar .nav-pill[data-nav="${navId}"] .nav-badge`);
        const dstBadge = btn.querySelector(".nav-badge");
        if (srcBadge && dstBadge && dstBadge.textContent !== srcBadge.textContent) {
          dstBadge.textContent = srcBadge.textContent;
        }
      });
    },

    syncHorizNav() {
      const listEl = document.getElementById("hypHorizList");
      if (!listEl) return;
      const srcPills = document.querySelectorAll(".sidebar .nav-pill[data-nav]");
      const api = window.STORM_PRISM && (window.STORM_PRISM.PrismIcons || window.STORM_PRISM.SovereignIcons);
      const pk = normalizeIconPack(this.state && this.state.settings && this.state.settings.icon_pack);
      const html = [];
      srcPills.forEach((p) => {
        const navId = p.dataset.nav;
        const prismKey = p.getAttribute("data-prism-icon") || "";
        const ico = p.querySelector("svg");
        let icoHtml = "";
        if (prismKey && api && typeof api.render === "function") {
          icoHtml = api.render(prismKey, 18, pk);
        } else if (ico) {
          const cl = ico.cloneNode(true);
          cl.querySelectorAll("defs, [id]").forEach((n) => n.removeAttribute("id"));
          icoHtml = cl.outerHTML;
        }
        const lbl = p.querySelector(".nav-label");
        const badge = p.querySelector(".nav-badge");
        const txt = lbl ? lbl.textContent.trim() : navId;
        const isActive = navId === this.nav || (navId === "series" && this.nav.startsWith("ser:"));
        const prismAttr = prismKey ? ` data-prism-icon="${this.esc(prismKey)}" data-prism-size="18"` : "";
        html.push(`<button class="nav-pill ${isActive ? "active" : ""}" data-hnav="${this.esc(navId)}"${prismAttr} data-tip="${this.esc(txt)}" title="${this.esc(txt)}" type="button">${icoHtml}<span class="nav-label">${this.esc(txt)}</span>${badge ? `<span class="nav-badge">${this.esc(badge.textContent)}</span>` : ""}</button>`);
      });
      listEl.innerHTML = html.join("");
      listEl.querySelectorAll("[data-hnav]").forEach((btn) => {
        btn.onclick = () => {
          this.haptic();
          const tgt = btn.dataset.hnav;
          if (tgt === "sanctuary") { this.openSanctuary(); return; }
          this.clearSeriesSortOverride();
          this.nav = tgt;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });
    },

    syncSnapMaxRect() {
      if (this.isAndroid() || !window.ipc) return;
      if (this._snapRafId) return;
      this._snapRafId = requestAnimationFrame(() => {
        this._snapRafId = 0;
        const btn = document.getElementById("btnWinMax");
        if (!btn) return;
        const mb = document.getElementById("modalBackdrop");
        const cm = document.getElementById("ctxMenu");
        const dr = document.getElementById("dragOverlay");
        const sp = document.getElementById("stormSelectPortal");
        const modalOpen = Boolean(mb && !mb.classList.contains("hidden"));
        const ctxOpen = Boolean(cm && !cm.classList.contains("hidden"));
        const dragOpen = Boolean(dr && !dr.classList.contains("hidden"));
        const selOpen = Boolean(sp);
        const zenOpen = Boolean(window.STORM_READER && window.STORM_READER.zenMode);
        const rect = btn.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const effScale = this.effectiveUiScale();
        const mult = dpr * (effScale && effScale !== 1 ? effScale : 1);
        const visible = !this.isFullscreen && !modalOpen && !ctxOpen && !dragOpen && !selOpen && !zenOpen && rect.width > 4 && rect.height > 4;
        const payload = {
          x: Math.round(rect.left * mult),
          y: Math.round(rect.top * mult),
          w: Math.round(rect.width * mult),
          h: Math.round(rect.height * mult),
          visible,
        };
        const sig = `${payload.x},${payload.y},${payload.w},${payload.h},${payload.visible ? 1 : 0}`;
        if (this._lastSnapSig === sig) return;
        this._lastSnapSig = sig;
        this.ipc("update_snap_max_rect", payload);
      });
    },

    updateSidebar() {
      const books = this.state.books || [];
      const alive = books.filter((b) => b.status !== "trash");
      const stB = document.getElementById("stBarBooks");
      if (stB) stB.textContent = String(alive.length);
      const stTh = document.getElementById("stBarTheme");
      if (stTh) {
        const thId = normalizeThemeId(this.state.settings.theme);
        const thObj = (window.STORM_THEMES || []).find((x) => x.id === thId);
        stTh.textContent = thObj ? thObj.label : "STORM DAY";
      }
      const stVer = document.getElementById("stBarVersion");
      if (stVer) {
        const cleanVer = String(this.state.version || "1.0.38").replace(/^[vV]/, "");
        stVer.textContent = cleanVer;
        stVer.setAttribute("data-app-version", cleanVer);
      }
      const stSync = document.getElementById("stBarSync");
      if (stSync) {
        const on = this.state.settings.sync_ecosystem_profile !== false;
        stSync.textContent = this.t(on ? "status_sync_on" : "status_sync_off");
        stSync.style.opacity = on ? "1" : "0.6";
      }
      const stCtx = document.getElementById("stBarContext");
      if (stCtx) {
        const navKeyMap = {
          reading: "nav_reading", all: "nav_all", favorites: "nav_favorites",
          to_read: "nav_toread", postponed: "nav_postponed", finished: "nav_finished",
          dropped: "nav_dropped", trash: "nav_trash", authors: "nav_authors",
          series: "nav_series", folders: "nav_folders", quotes: "nav_quotes",
          stats: "nav_stats", publish: "nav_publish", guide: "nav_guide",
          collections: "mobile_nav_collections", menu: "mobile_nav_menu",
        };
        let ctxTxt = "STORM READER";
        if (this.nav.startsWith("col:")) {
          const cObj = (this.state.collections || []).find((c) => c.id === this.nav.slice(4));
          ctxTxt = cObj ? cObj.name : this.t("section_collections");
        } else if (this.nav.startsWith("ser:")) {
          ctxTxt = this.nav.slice(4);
        } else if (navKeyMap[this.nav]) {
          ctxTxt = this.t(navKeyMap[this.nav]);
        }
        stCtx.textContent = ctxTxt;
      }
      document.getElementById("badgeAll").textContent = String(alive.length);
      document.getElementById("badgeReading").textContent = String(alive.filter((b) => b.status === "reading").length);
      document.getElementById("badgeFav").textContent = String(alive.filter((b) => b.favorite).length);
      document.getElementById("badgeToRead").textContent = String(alive.filter((b) => b.status === "to_read").length);
      const bpEl = document.getElementById("badgePostponed");
      if (bpEl) bpEl.textContent = String(alive.filter((b) => b.status === "postponed").length);
      document.getElementById("badgeFinished").textContent = String(alive.filter((b) => b.status === "finished").length);
      const bdEl = document.getElementById("badgeDropped");
      if (bdEl) bdEl.textContent = String(alive.filter((b) => b.status === "dropped").length);
      document.getElementById("badgeTrash").textContent = String(books.filter((b) => b.status === "trash").length);
      document.getElementById("badgeQuotes").textContent = String((this.state.annotations || []).length);

      const upd = this.state.update_info;
      const skipped = (() => {
        let v = String((this.state.settings && this.state.settings.skipped_update_version) || "").replace(/^[vV]/, "");
        if (!v) {
          try { v = String(localStorage.getItem("storm_skipped_ver") || "").replace(/^[vV]/, ""); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }
        return v;
      })();
      const latestClean = upd ? String(upd.latest_version || "").replace(/^[vV]/, "") : "";
      const pill = document.getElementById("btnUpdatePill");
      if (upd && upd.has_update && latestClean && latestClean !== skipped) {
        pill.classList.remove("hidden");
        pill.textContent = `${this.t("update_available")} ${upd.latest_version}`;
      } else {
        pill.classList.add("hidden");
      }

      document.querySelectorAll(".sidebar .nav-pill[data-nav]").forEach((btn) => {
        const isActive = btn.dataset.nav === this.nav || (btn.dataset.nav === "series" && this.nav.startsWith("ser:"));
        btn.classList.toggle("active", isActive);
      });
      this.syncHorizNav();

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
              <button class="storm-sq-btn storm-sq-xs" data-edit-col="${c.id}" type="button" title="${this.esc(this.t("edit"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9" stroke="var(--ico-teal)"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/></svg></button>
              <button class="storm-sq-btn storm-sq-xs storm-sq-close" data-del-col="${c.id}" type="button" title="${this.esc(this.t("delete"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
            </div>
          </div>`;
        })
        .join("");

      colWrap.querySelectorAll("[data-nav]").forEach((btn) => {
        btn.onclick = () => {
          this.clearSeriesSortOverride();
          this.nav = btn.dataset.nav;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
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
          this.stormConfirm(this.t("delete") + "?", () => {
            this.ipc("delete_collection", { id: cid });
            if (this.nav === "col:" + cid) this.nav = "all";
          }, true);
        };
      });
    },

    prepareSearchIndex() {
      for (const b of (this.state.books || [])) {
        b._searchKey = [b.title, ...(b.authors || []), b.series || "", ...(b.tags || []), b.format, b.file_name]
          .join(" ")
          .toLowerCase();
      }
    },

    filteredBooks() {
      let list = (this.state.books || []).slice();
      if (this.nav === "trash") list = list.filter((b) => b.status === "trash");
      else list = list.filter((b) => b.status !== "trash");

      if (this.nav === "reading") list = list.filter((b) => b.status === "reading");
      else if (this.nav === "favorites") list = list.filter((b) => b.favorite);
      else if (this.nav === "to_read") list = list.filter((b) => b.status === "to_read");
      else if (this.nav === "postponed") list = list.filter((b) => b.status === "postponed");
      else if (this.nav === "finished") list = list.filter((b) => b.status === "finished");
      else if (this.nav === "dropped") list = list.filter((b) => b.status === "dropped");
      else if (this.nav.startsWith("col:")) {
        const cid = this.nav.slice(4);
        list = list.filter((b) => (b.collection_ids || []).includes(cid));
      } else if (this.nav.startsWith("ser:")) {
        const sName = this.nav.slice(4);
        list = list.filter((b) => String(b.series || "").trim() === sName);
      }

      if (this.formatFilter !== "all") {
        list = list.filter((b) => b.format === this.formatFilter);
      }

      const q = this.search.trim().toLowerCase();
      if (q) {
        const tokens = q.split(/\s+/).filter(Boolean);
        list = list.filter((b) => {
          const hay = b._searchKey || [b.title, ...(b.authors || []), b.series || "", ...(b.tags || []), b.format, b.file_name]
            .join(" ")
            .toLowerCase();
          for (const tk of tokens) {
            if (tk.startsWith("author:")) {
              const v = tk.slice(7);
              if (!(b.authors || []).some((a) => a.toLowerCase().includes(v))) return false;
            } else if (tk.startsWith("tag:")) {
              const v = tk.slice(4);
              if (!(b.tags || []).some((t) => t.toLowerCase().includes(v))) return false;
            } else if (tk.startsWith("series:")) {
              const v = tk.slice(7);
              if (!String(b.series || "").toLowerCase().includes(v)) return false;
            } else if (tk.startsWith("fmt:")) {
              if (String(b.format || "").toLowerCase() !== tk.slice(4)) return false;
            } else if (tk === "fav" || tk === "favorite") {
              if (!b.favorite) return false;
            } else if (tk === "unread" || tk === "reading" || tk === "finished" || tk === "to_read" || tk === "postponed" || tk === "dropped") {
              if (b.status !== tk) return false;
            } else if (!hay.includes(tk)) {
              return false;
            }
          }
          return true;
        });
      }

      const inSeriesView = this.nav.startsWith("ser:");
      const by = (inSeriesView && this._seriesViewSort) ? this._seriesViewSort : (this.state.settings.sort_by || "last_opened_at");
      const dirStr = (inSeriesView && this._seriesViewDir) ? this._seriesViewDir : (this.state.settings.sort_dir || "desc");
      const dir = dirStr === "asc" ? 1 : -1;
      list.sort((a, b) => {
        if (by === "series") {
          const sa = String(a.series || "").trim();
          const sb = String(b.series || "").trim();
          if (!sa && sb) return 1;
          if (sa && !sb) return -1;
          const cmp = sa.localeCompare(sb);
          if (cmp !== 0) return cmp * dir;
          const ai = a.series_index == null ? Number.MAX_SAFE_INTEGER : Number(a.series_index);
          const bi = b.series_index == null ? Number.MAX_SAFE_INTEGER : Number(b.series_index);
          if (ai !== bi) return (ai - bi) * dir;
          return String(a.title || "").localeCompare(String(b.title || "")) * dir;
        }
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
        return `<img class="${cls || ""}" src="/api/cover/${encodeURIComponent(b.id)}?v=${this._coverEpoch}" alt="${this.esc(b.title)}" loading="lazy"/>`;
      }
      return `<div class="book-cover-fallback" style="background-color:${this.esc(b.cover_color || "#4c1d95")}">
        <span class="fb-title">${this.esc(b.title)}</span>
        <span class="fb-author">${this.esc((b.authors || [])[0] || b.format.toUpperCase())}</span>
      </div>`;
    },

    render() {
      this.applyTheme();
      this.updateSidebar();
      this.syncHorizNavActive();
      const root = document.getElementById("mainScroll");
      root.classList.remove("landscape-library-root", "library-pinned-root");

      if (this.nav === "collections") this.renderCollectionsPage(root);
      else if (this.nav === "menu") this.renderMobileMenuPage(root);
      else if (this.nav === "authors") this.renderAuthors(root);
      else if (this.nav === "series") this.renderSeries(root);
      else if (this.nav === "folders") this.renderFolders(root);
      else if (this.nav === "quotes") this.renderQuotes(root);
      else if (this.nav === "stats") this.renderStats(root);
      else if (this.nav === "publish") this.renderPublish(root);
      else if (this.nav === "guide" && window.STORM_GUIDE) window.STORM_GUIDE.render(root, this);
      else this.renderLibrary(root);
      if (window.stormSyncAllRanges) window.stormSyncAllRanges(document);
      if (window.stormSyncAllSelects) window.stormSyncAllSelects(document);
    },

    renderLibrary(root) {
      const allBooks = this.filteredBooks();
      const visibleBooks = allBooks.slice(0, this._renderLimit);
      this.visibleBookIds = visibleBooks.map((b) => b.id);
      this.selectionMode = this.selectedIds.size > 0;
      root.classList.toggle("selection-mode", this.selectionMode);
      const hasMore = allBooks.length > visibleBooks.length;
      const formatsPresent = Array.from(new Set((this.state.books || []).filter((b) => b.status !== "trash").map((b) => b.format))).sort();
      const lastRead = (this.state.books || [])
        .filter((b) => b.status !== "trash" && b.status !== "dropped" && b.last_opened_at)
        .sort((a, b) => {
          const ar = a.status === "reading" ? 1 : 0;
          const br = b.status === "reading" ? 1 : 0;
          if (ar !== br) return br - ar;
          return String(b.last_opened_at).localeCompare(String(a.last_opened_at));
        })[0];
      const view = this.state.settings.library_view || "grid";
      const inSeriesView = this.nav.startsWith("ser:");
      const activeSort = (inSeriesView && this._seriesViewSort) ? this._seriesViewSort : (this.state.settings.sort_by || "last_opened_at");
      const activeDir = (inSeriesView && this._seriesViewDir) ? this._seriesViewDir : (this.state.settings.sort_dir || "desc");
      const showHero = this.nav === "all" && lastRead && !this.search;
      const isLandscapeSplit = this.isMobileLandscape() && this.nav === "all" && allBooks.length > 0;
      const sameNav = this._lastLibNav === this.nav;
      const prevLibEl = document.getElementById("libScrollBody");
      const prevFavEl = document.getElementById("lsFavScroll");
      const prevBooksEl = document.getElementById("lsBooksScroll");
      const prevLibScroll = (sameNav && prevLibEl) ? prevLibEl.scrollTop : 0;
      const prevFavScroll = (sameNav && prevFavEl) ? prevFavEl.scrollTop : 0;
      const prevBooksScroll = (sameNav && prevBooksEl) ? prevBooksEl.scrollTop : 0;
      this._lastLibNav = this.nav;
      root.classList.add("library-pinned-root");
      root.classList.toggle("landscape-library-root", isLandscapeSplit);

      const viewToggleHtml = `<div class="view-toggle">
          <button class="view-btn ${view === "grid" ? "active" : ""}" data-view="grid" title="${this.esc(this.t("view_grid"))}" type="button"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" fill="var(--ico-emerald)" fill-opacity="0.24" stroke="var(--ico-emerald)"/><rect x="14" y="3" width="7" height="7" rx="1.5" fill="var(--ico-cyan)" fill-opacity="0.24" stroke="var(--ico-cyan)"/><rect x="3" y="14" width="7" height="7" rx="1.5" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><rect x="14" y="14" width="7" height="7" rx="1.5" fill="var(--ico-violet)" fill-opacity="0.24" stroke="var(--ico-violet)"/></svg></button>
          <button class="view-btn ${view === "table" ? "active" : ""}" data-view="table" title="${this.esc(this.t("view_table"))}" type="button"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.20" stroke="var(--ico-sky)"/><line x1="3" y1="9" x2="21" y2="9" stroke="var(--ico-cyan)"/><line x1="9" y1="9" x2="9" y2="21" stroke="var(--ico-indigo)"/></svg></button>
          <button class="view-btn ${view === "compact" ? "active" : ""}" data-view="compact" title="${this.esc(this.t("view_compact"))}" type="button"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6" stroke="var(--ico-teal)"/><line x1="4" y1="12" x2="20" y2="12" stroke="var(--ico-cyan)"/><line x1="4" y1="18" x2="20" y2="18" stroke="var(--ico-sky)"/></svg></button>
          <button class="view-btn ${view === "shelf" ? "active" : ""}" data-view="shelf" title="${this.esc(this.t("view_shelf"))}" type="button"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V4.5h3.2V11" fill="var(--ico-teal)" fill-opacity="0.26" stroke="var(--ico-teal)"/><path d="M9.5 11V5.5h3V11" fill="var(--ico-cyan)" fill-opacity="0.26" stroke="var(--ico-cyan)"/><path d="M14.5 11l1.8-6 2.8.8L17.3 11" fill="var(--ico-rose)" fill-opacity="0.26" stroke="var(--ico-rose)"/><line x1="2.5" y1="11.5" x2="21.5" y2="11.5" stroke="var(--ico-amber)" stroke-width="2.1"/><path d="M5 19.5V14h3.5v5.5" fill="var(--ico-indigo)" fill-opacity="0.26" stroke="var(--ico-indigo)"/><path d="M10.5 19.5V14.5h3v5" fill="var(--ico-emerald)" fill-opacity="0.26" stroke="var(--ico-emerald)"/><line x1="2.5" y1="20" x2="21.5" y2="20" stroke="var(--ico-amber)" stroke-width="2.1"/></svg></button>
        </div>`;

      const mobileFmtCollapsed = !isLandscapeSplit && this.formatFilter === "all" && !this._mobileFmtOpen;
      const fmtChipsHtml = formatsPresent.length > 0
        ? `<div class="chip-strip ${isLandscapeSplit ? "landscape-chips" : ""} ${mobileFmtCollapsed ? "mobile-fmt-collapsed" : ""}" id="libFmtChips">
            <button class="chip ${this.formatFilter === "all" ? "active" : ""}" data-fmt="all" type="button">${this.esc(this.t("filter_all"))}</button>
            ${formatsPresent.map((f) => `<button class="chip ${this.formatFilter === f ? "active" : ""}" data-fmt="${f}" type="button">${f.toUpperCase()}</button>`).join("")}
          </div>`
        : "";

      const renderBooksListHtml = () => {
        if (allBooks.length === 0) {
          return `<div class="empty-state">
            <h2>${this.esc(this.t("empty_title"))}</h2>
            <p>${this.esc(this.t("empty_desc"))}</p>
            <div style="display:flex;gap:10px;margin-top:6px">
              <button class="btn-3d btn-primary" id="btnEmptyAdd" type="button">${this.esc(this.t("add_books"))}</button>
              <button class="btn-3d btn-ghost" id="btnEmptyScan" type="button">${this.esc(this.t("scan_folder"))}</button>
            </div>
          </div>`;
        }
        if (view === "table") {
          return `<div class="table-wrap"><table class="storm-table">
            <thead><tr>
              <th><input type="checkbox" id="tblSelectAll" ${allBooks.length > 0 && allBooks.every((b) => this.selectedIds.has(b.id)) ? "checked" : ""} title="${this.esc(this.t("select_all"))}" aria-label="${this.esc(this.t("select_all"))}"/></th>
              <th>${this.esc(this.t("col_cover"))}</th>
              <th class="col-title" data-col="title">${this.esc(this.t("col_title"))}</th>
              <th>${this.esc(this.t("col_author"))}</th>
              <th>${this.esc(this.t("col_series"))}</th>
              <th>${this.esc(this.t("col_format"))}</th>
              <th>${this.esc(this.t("col_progress"))}</th>
              <th>${this.esc(this.t("col_rating"))}</th>
              <th>${this.esc(this.t("col_size"))}</th>
              <th>${this.esc(this.t("col_actions"))}</th>
            </tr></thead>
            <tbody>${visibleBooks
              .map((b) => {
                const pct = Math.round((b.progress || 0) * 100);
                const missBadge = b.missing_file
                  ? ` <span class="missing-badge" title="${this.esc(this.t("err_book_file_missing"))}">! ${this.esc(this.t("missing_file_badge"))}</span>`
                  : "";
                return `<tr class="${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}">
                  <td data-label="${this.esc(this.t("select_all"))}"><input type="checkbox" class="row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""}/></td>
                  <td data-label="${this.esc(this.t("col_cover"))}">${b.has_cover ? `<img class="tbl-cover" src="/api/cover/${encodeURIComponent(b.id)}" loading="lazy"/>` : `<div class="tbl-cover" style="background:${this.esc(b.cover_color)}"></div>`}</td>
                  <td class="col-title" data-col="title" data-label="${this.esc(this.t("col_title"))}"><strong>${this.esc(b.title)}</strong>${missBadge}</td>
                  <td data-label="${this.esc(this.t("col_author"))}">${this.esc((b.authors || []).join(", "))}</td>
                  <td data-label="${this.esc(this.t("col_series"))}">${this.esc(b.series ? b.series + (b.series_index ? " #" + b.series_index : "") : "-")}</td>
                  <td data-label="${this.esc(this.t("col_format"))}">${b.format.toUpperCase()}</td>
                  <td data-label="${this.esc(this.t("col_progress"))}" class="tabular book-pct-cell">${pct}%</td>
                  <td data-label="${this.esc(this.t("col_rating"))}">${"*".repeat(b.rating || 0) || "-"}</td>
                  <td data-label="${this.esc(this.t("col_size"))}" class="tabular">${this.fmtSize(b.file_size)}</td>
                  <td data-label="${this.esc(this.t("col_actions"))}"><button class="btn-3d btn-sm btn-ghost" data-menu-id="${b.id}" type="button" aria-label="${this.esc(this.t("col_actions"))}" title="${this.esc(this.t("col_actions"))}">...</button></td>
                </tr>`;
              })
              .join("")}</tbody>
          </table></div>`;
        }
        if (view === "compact") {
          return `<div class="books-compact">${visibleBooks
            .map((b) => {
              const pct = Math.round((b.progress || 0) * 100);
              const missBadge = b.missing_file
                ? `<span class="missing-badge" title="${this.esc(this.t("err_book_file_missing"))}">! ${this.esc(this.t("missing_file_badge"))}</span>`
                : "";
              return `<div class="compact-row hv-facet-field ${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}" tabindex="0" role="button">
                <input type="checkbox" class="row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""} aria-label="${this.esc(this.t("select_all"))}"/>
                <span class="chip" style="height:22px;font-size:10px">${b.format.toUpperCase()}</span>
                <strong style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${this.esc(b.title)}</strong>
                ${missBadge}
                <span style="color:var(--muted);font-size:11.8px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${this.esc((b.authors || []).join(", "))}</span>
                <span class="tabular book-pct-cell" style="width:44px;text-align:right;font-size:11.8px">${pct}%</span>
                <button class="book-menu-btn" data-menu-id="${b.id}" type="button" aria-label="${this.esc(this.t("col_actions"))}" title="${this.esc(this.t("col_actions"))}">...</button>
              </div>`;
            })
            .join("")}</div>`;
        }
        if (view === "shelf") {
          return `<div class="books-shelf">${visibleBooks
            .map(
              (b) => `<div class="shelf-item ${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}" tabindex="0">
                <div class="book-cover-wrap">
                  ${this.coverHtml(b)}
                  <span class="fmt-badge">${b.format}</span>
                  <button class="fav-star-btn ${b.favorite ? "active" : ""}" data-fav-id="${b.id}" type="button" aria-label="${this.esc(this.t("nav_favorites"))}" title="${this.esc(this.t("nav_favorites"))}">${b.favorite ? "&#9733;" : "&#9734;"}</button>
                  <input type="checkbox" class="sel-check row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""} aria-label="${this.esc(this.t("select_all"))}"/>
                  <button class="book-menu-btn shelf-menu-btn" data-menu-id="${b.id}" type="button" aria-label="${this.esc(this.t("col_actions"))}" title="${this.esc(this.t("col_actions"))}">...</button>
                  ${b.missing_file ? `<span class="missing-badge shelf-missing-badge" title="${this.esc(this.t("err_book_file_missing"))}">!</span>` : ""}
                </div>
              </div>`
            )
            .join("")}</div>`;
        }
        return `<div class="books-grid">${visibleBooks
          .map((b) => {
            const pct = Math.round((b.progress || 0) * 100);
            const dots = (b.collection_ids || [])
              .map((cid) => this.state.collections.find((c) => c.id === cid))
              .filter(Boolean)
              .slice(0, 4)
              .map((c) => `<span class="book-dot" style="background:${this.esc(c.color)}" title="${this.esc(c.name)}"></span>`)
              .join("");
            const missBadge = b.missing_file
              ? `<span class="missing-badge" title="${this.esc(this.t("err_book_file_missing"))}">! ${this.esc(this.t("missing_file_badge"))}</span>`
              : "";
            return `<article class="book-card hv-facet-field ${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}" tabindex="0">
              <div class="book-cover-wrap">
                ${this.coverHtml(b)}
                <span class="fmt-badge">${b.format}</span>
                <button class="fav-star-btn ${b.favorite ? "active" : ""}" data-fav-id="${b.id}" type="button" aria-label="${this.esc(this.t("nav_favorites"))}" title="${this.esc(this.t("nav_favorites"))}">${b.favorite ? "&#9733;" : "&#9734;"}</button>
                <input type="checkbox" class="sel-check row-sel" data-sel-id="${b.id}" ${this.selectedIds.has(b.id) ? "checked" : ""} aria-label="${this.esc(this.t("select_all"))}"/>
                ${pct > 0 ? `<span class="pct-ribbon tabular book-pct-cell">${pct}%</span>` : ""}
              </div>
              <div class="book-info">
                <div class="book-title" title="${this.esc(b.title)}">${this.esc(b.title)}</div>
                <div class="book-author">${this.esc((b.authors || []).join(", ") || b.file_name)}</div>
                ${b.series ? `<button class="book-series-tag" data-jump-series="${this.esc(b.series)}" type="button" title="${this.esc(b.series)}"><span class="bst-name">${this.esc(b.series)}</span>${this.fmtSeriesIdx(b.series_index) ? `<span class="bst-num tabular">#${this.esc(this.fmtSeriesIdx(b.series_index))}</span>` : ""}</button>` : ""}
                <div class="book-meta-row">
                  <div class="book-dots">${dots}</div>
                  ${missBadge}
                  <button class="book-menu-btn" data-menu-id="${b.id}" type="button" aria-label="${this.esc(this.t("col_actions"))}" title="${this.esc(this.t("col_actions"))}">...</button>
                </div>
              </div>
            </article>`;
          })
          .join("")}</div>`;
      };

      const moreHtml = hasMore
        ? `<div class="sentinel" id="libSentinel"></div>
        <div style="display:flex;justify-content:center;padding:8px 0">
          <button class="btn-3d btn-ghost" id="btnLoadMoreBooks" type="button">${this.esc(this.t("loading"))} (${visibleBooks.length} / ${allBooks.length})</button>
        </div>`
        : "";

      let headerHtml = "";
      if (this.nav.startsWith("col:")) {
        const cid = this.nav.slice(4);
        const colObj = (this.state.collections || []).find((c) => c.id === cid);
        if (colObj) {
          headerHtml += `<div class="col-header-pill">
            <button class="btn-3d btn-sm btn-ghost" id="btnBackToCols" type="button">&larr; ${this.esc(this.t("back_to_collections"))}</button>
            <span class="col-dot" style="background:${this.esc(colObj.color)};color:${this.esc(colObj.color)}"></span>
            <strong style="font-size:15px">${this.esc(colObj.name)}</strong>
            <span class="nav-badge tabular">${allBooks.length}</span>
          </div>`;
        }
      } else if (inSeriesView) {
        const sName = this.nav.slice(4);
        const sAll = (this.state.books || []).filter((b) => b.status !== "trash" && String(b.series || "").trim() === sName);
        const sAuthors = Array.from(new Set(sAll.flatMap((b) => b.authors || []).filter(Boolean))).join(", ");
        const sAvg = sAll.length ? Math.round(sAll.reduce((acc, b) => acc + Math.max(0, Math.min(1, b.progress || 0)), 0) / sAll.length * 100) : 0;
        const sFin = sAll.filter((b) => b.status === "finished" || (b.progress || 0) >= 0.99).length;
        headerHtml += `<div class="col-header-pill series-header-pill">
          <button class="btn-3d btn-sm btn-ghost" id="btnBackToSeries" type="button">&larr; ${this.esc(this.t("nav_series"))}</button>
          <svg class="storm-ico shp-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2" fill="var(--ico-indigo)" fill-opacity="0.28" stroke="var(--ico-indigo)"/><polyline points="2 12 12 17 22 12" stroke="var(--ico-violet)"/><polyline points="2 17 12 22 22 17" stroke="var(--ico-sky)"/></svg>
          <div class="shp-meta">
            <strong class="shp-title">${this.esc(sName)}</strong>
            ${sAuthors ? `<span class="shp-authors">${this.esc(sAuthors)}</span>` : ""}
          </div>
          <span class="nav-badge tabular">${this.esc(this.booksCountLabel(sAll.length))}</span>
          <span class="ser-pill tabular ${sFin === sAll.length && sAll.length > 0 ? "st-finished" : sAvg > 0 ? "st-reading" : "st-unread"}">${sFin}/${sAll.length} (${sAvg}%)</span>
        </div>`;
      }
      if (showHero) {
        const pct = Math.round((lastRead.progress || 0) * 100);
        if (isLandscapeSplit) {
          headerHtml += `<section class="card hero-resume hero-landscape-compact" data-hero-id="${this.esc(lastRead.id)}" data-open-id="${this.esc(lastRead.id)}">
            <div class="hero-cover" style="background:${this.esc(lastRead.cover_color)}">${lastRead.has_cover ? this.coverHtml(lastRead) : `<span style="font-size:13px;font-weight:900">${this.esc((lastRead.title || "B").trim().charAt(0).toUpperCase())}</span>`}</div>
            <div class="hero-body">
              <div class="hero-ls-row">
                <span class="hero-kicker">${this.esc(this.t("continue_reading"))}</span>
                <span class="hero-title">${this.esc(lastRead.title)}</span>
              </div>
              <div class="hero-ls-meta">
                <span class="hero-author">${this.esc((lastRead.authors || []).join(", ") || lastRead.format.toUpperCase())}</span>
                <div class="progress-track hero-ls-track"><div class="progress-fill" style="width:${pct}%"></div></div>
                <span class="hero-pct tabular">${pct}%</span>
              </div>
            </div>
            <button class="btn-3d btn-sm btn-primary" id="btnResumeHero" type="button">${this.esc(this.t("resume_btn"))}</button>
          </section>`;
        } else {
          headerHtml += `<section class="card hero-resume" data-hero-id="${this.esc(lastRead.id)}">
            <div class="hero-cover" style="background:${this.esc(lastRead.cover_color)}">${lastRead.has_cover ? this.coverHtml(lastRead) : `<span style="font-size:26px;font-weight:900">${this.esc((lastRead.title || "B").trim().charAt(0).toUpperCase())}</span>`}</div>
            <div class="hero-body">
              <div class="hero-kicker">${this.esc(this.t("continue_reading"))}</div>
              <div class="hero-title">${this.esc(lastRead.title)}</div>
              <div class="hero-meta"><span class="hero-author">${this.esc((lastRead.authors || []).join(", ") || lastRead.format.toUpperCase())}</span> - <span class="hero-pct">${pct}%</span></div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            </div>
            <button class="btn-3d btn-primary" id="btnResumeHero" type="button">${this.esc(this.t("resume_btn"))}</button>
          </section>`;
        }
      }

      headerHtml += `<div class="lib-toolbar ${isLandscapeSplit ? "landscape-toolbar" : ""}">
        <div class="search-box">
          <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>
          <input class="storm-input" id="libSearch" value="${this.esc(this.search)}" placeholder="${this.esc(this.t("search_ph"))}"/>
        </div>
        ${isLandscapeSplit ? fmtChipsHtml : ""}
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
            .map(([k, lk]) => `<option value="${k}" ${activeSort === k ? "selected" : ""}>${this.esc(this.t(lk))}</option>`)
            .join("")}
        </select>
        <button class="sort-dir-btn" id="btnSortDir" type="button" title="${this.esc(this.t(activeDir === "asc" ? "sort_asc" : "sort_desc"))}">${activeDir === "asc" ? "&#8593;" : "&#8595;"}</button>
        ${!isLandscapeSplit && formatsPresent.length > 1 ? `<button class="btn-3d btn-sm btn-ghost mobile-fmt-toggle-btn ${this._mobileFmtOpen || this.formatFilter !== "all" ? "active" : ""}" id="btnToggleFmtFilters" type="button">${this.esc(this.t("filter_formats_btn"))}${this.formatFilter !== "all" ? ` (${this.esc(this.formatFilter.toUpperCase())})` : ""}</button>` : ""}
        ${allBooks.length > 0 && this.selectedIds.size === 0 && view !== "table" ? `<button class="btn-3d btn-sm btn-ghost sel-all-btn" id="btnSelectAllToggle" type="button">${this.esc(this.t("select_all"))}</button>` : ""}
        ${this.nav === "trash" && allBooks.length > 0 ? `<button class="btn-3d btn-sm btn-danger sel-all-btn" id="btnEmptyTrash" type="button">${this.esc(this.t("empty_trash"))}</button>` : ""}
        ${isLandscapeSplit ? "" : viewToggleHtml}
      </div>`;

      if (!isLandscapeSplit && fmtChipsHtml) {
        headerHtml += fmtChipsHtml;
      }

      if (this.selectedIds.size > 0) {
        const allSel = allBooks.length > 0 && allBooks.every((b) => this.selectedIds.has(b.id));
        headerHtml += `<div class="batch-bar">
          <div class="batch-group">
            <strong>${this.esc(this.t("batch_selected"))}: ${this.selectedIds.size} / ${allBooks.length}</strong>
            <button class="btn-3d btn-sm btn-ghost" id="btnBatchSelectAll" type="button">${this.esc(this.t(allSel ? "deselect_all" : "select_all"))} (${allBooks.length})</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnBatchInvert" type="button">${this.esc(this.t("invert_selection"))}</button>
          </div>
          <div class="batch-group">
            <select class="storm-select" id="batchStatusSel" style="height:30px">
              <option value="">${this.esc(this.t("batch_status"))}...</option>
              ${["unread", "reading", "to_read", "postponed", "finished", "dropped"].map((st) => `<option value="${st}">${this.esc(this.t("status_" + st))}</option>`).join("")}
            </select>
            <select class="storm-select" id="batchColSel" style="height:30px"><option value="">${this.esc(this.t("batch_add_col"))}...</option>${(this.state.collections || []).map((c) => `<option value="${c.id}">${this.esc(c.name)}</option>`).join("")}</select>
            <button class="btn-3d btn-sm btn-ghost" id="btnBatchFav" type="button">${this.esc(this.t(Array.from(this.selectedIds).every((id) => { const b = (this.state.books || []).find((x) => x.id === id); return b && b.favorite; }) ? "batch_unfavorite" : "batch_favorite"))}</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnBatchTag" type="button">${this.esc(this.t("batch_add_tag"))}</button>
            ${this.nav === "reading" ? `<button class="btn-3d btn-sm btn-ghost" id="btnBatchRemoveReading" type="button">${this.esc(this.t("bm_remove_from_reading"))}</button>` : ""}
            ${this.nav === "trash"
              ? `<button class="btn-3d btn-sm btn-emerald" id="btnBatchRestore" type="button">${this.esc(this.t("batch_restore"))}</button>
                 <button class="btn-3d btn-sm btn-danger" id="btnBatchPermDel" type="button">${this.esc(this.t("batch_perm_delete"))}</button>`
              : `<button class="btn-3d btn-sm btn-danger" id="btnBatchDel" type="button">${this.esc(this.t("batch_delete"))}</button>`}
            <button class="btn-3d btn-sm btn-ghost" id="btnBatchClear" type="button">${this.esc(this.t("batch_clear"))}</button>
          </div>
        </div>`;
      }

      let html = `<div class="lib-sticky-header ${isLandscapeSplit ? "is-landscape" : ""}" id="libStickyHeader">${headerHtml}</div>`;
      if (isLandscapeSplit) {
        const favBooks = allBooks.filter((b) => b.favorite);
        const favHtml = favBooks.length > 0
          ? `<div class="ls-fav-list">${favBooks.map((b) => {
              const pct = Math.round((b.progress || 0) * 100);
              return `<article class="ls-fav-row ${this.selectedIds.has(b.id) ? "selected" : ""}" data-open-id="${b.id}">
                <div class="ls-fav-cover" style="background:${this.esc(b.cover_color || "#4c1d95")}">${this.coverHtml(b)}</div>
                <div class="ls-fav-info">
                  <div class="ls-fav-title" title="${this.esc(b.title)}">${this.esc(b.title)}</div>
                  <div class="ls-fav-sub">${this.esc((b.authors || []).join(", ") || b.file_name)}</div>
                  <div class="ls-fav-meta">
                    <span class="ls-fmt-pill">${b.format.toUpperCase()}</span>
                    ${b.missing_file ? `<span class="missing-badge" title="${this.esc(this.t("err_book_file_missing"))}">! ${this.esc(this.t("missing_file_badge"))}</span>` : ""}
                    ${pct > 0 ? `<div class="progress-track ls-mini-track"><div class="progress-fill" style="width:${pct}%"></div></div><span class="tabular book-pct-cell ls-pct">${pct}%</span>` : ""}
                  </div>
                </div>
                <div class="ls-fav-actions">
                  <button class="ls-star-btn active" data-fav-id="${b.id}" type="button" title="${this.esc(this.t("batch_unfavorite"))}">&#9733;</button>
                  <button class="book-menu-btn" data-menu-id="${b.id}" type="button">...</button>
                </div>
              </article>`;
            }).join("")}</div>`
          : `<div class="ls-fav-empty">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="12" cy="11.5" r="1.5" fill="var(--ico-orange)" stroke="none"/></svg>
              <span>${this.esc(this.t("landscape_fav_empty"))}</span>
            </div>`;

        html += `<div class="landscape-split">
          <section class="ls-pane ls-pane-fav">
            <div class="ls-pane-head">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="12" cy="11.5" r="1.5" fill="var(--ico-orange)" stroke="none"/></svg>
              <span>${this.esc(this.t("nav_favorites"))}</span>
              <span class="ls-count-badge tabular">${favBooks.length}</span>
            </div>
            <div class="ls-pane-scroll" id="lsFavScroll">${favHtml}</div>
          </section>
          <div class="ls-divider" aria-hidden="true"></div>
          <section class="ls-pane ls-pane-books">
            <div class="ls-pane-head">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" stroke="var(--ico-cyan)"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" fill="var(--ico-violet)" fill-opacity="0.24" stroke="var(--ico-violet)"/><line x1="9" y1="7" x2="16" y2="7" stroke="var(--ico-amber)"/></svg>
              <span>${this.esc(this.t("nav_all"))}</span>
              <span class="ls-count-badge tabular">${allBooks.length}</span>
              <div class="ls-head-right">${viewToggleHtml}</div>
            </div>
            <div class="ls-pane-scroll" id="lsBooksScroll">${renderBooksListHtml()}${moreHtml}</div>
          </section>
        </div>`;
      } else {
        html += `<div class="lib-scroll-body" id="libScrollBody">${renderBooksListHtml()}${moreHtml}</div>`;
      }

      root.innerHTML = html;

      const stickyHdr = document.getElementById("libStickyHeader");
      const libBody = document.getElementById("libScrollBody");
      const nf = document.getElementById("lsFavScroll");
      const nb = document.getElementById("lsBooksScroll");
      if (isLandscapeSplit) {
        if (nf && prevFavScroll > 0) nf.scrollTop = prevFavScroll;
        if (nb && prevBooksScroll > 0) nb.scrollTop = prevBooksScroll;
      } else if (libBody && prevLibScroll > 0) {
        libBody.scrollTop = prevLibScroll;
      }
      const syncHdrElevation = () => {
        if (!stickyHdr) return;
        const scrolled = isLandscapeSplit
          ? Boolean((nf && nf.scrollTop > 4) || (nb && nb.scrollTop > 4))
          : Boolean(libBody && libBody.scrollTop > 4);
        stickyHdr.classList.toggle("is-scrolled", scrolled);
      };
      syncHdrElevation();
      if (libBody) libBody.addEventListener("scroll", syncHdrElevation, { passive: true });
      if (nf) nf.addEventListener("scroll", syncHdrElevation, { passive: true });
      if (nb) nb.addEventListener("scroll", syncHdrElevation, { passive: true });

      if (this._sentinelObserver) {
        this._sentinelObserver.disconnect();
        this._sentinelObserver = null;
      }
      const sent = document.getElementById("libSentinel");
      if (sent && typeof IntersectionObserver !== "undefined") {
        const obsRoot = document.getElementById("lsBooksScroll") || document.getElementById("libScrollBody") || root;
        this._sentinelObserver = new IntersectionObserver((entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            this._sentinelObserver.disconnect();
            this._sentinelObserver = null;
            this._renderLimit += CHUNK_STEP;
            this.renderLibrary(root);
          }
        }, { root: obsRoot, rootMargin: "200px" });
        this._sentinelObserver.observe(sent);
      }

      const heroBtn = document.getElementById("btnResumeHero");
      if (heroBtn && lastRead) heroBtn.onclick = (e) => { e.stopPropagation(); window.STORM_READER.openBook(lastRead); };
      const backColsBtn = document.getElementById("btnBackToCols");
      if (backColsBtn) backColsBtn.onclick = () => { this.nav = "collections"; this.selectedIds.clear(); this._renderLimit = INITIAL_CHUNK; this.render(); };
      const backSerBtn = document.getElementById("btnBackToSeries");
      if (backSerBtn) backSerBtn.onclick = () => { this.clearSeriesSortOverride(); this.nav = "series"; this.selectedIds.clear(); this._renderLimit = INITIAL_CHUNK; this.render(); };
      root.querySelectorAll("[data-jump-series]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          this.openSeriesView(btn.dataset.jumpSeries);
        };
      });
      const ea = document.getElementById("btnEmptyAdd");
      if (ea) ea.onclick = () => this.ipc("pick_books");
      const es = document.getElementById("btnEmptyScan");
      if (es) es.onclick = () => this.openScanFolderModal(false);
      const lm = document.getElementById("btnLoadMoreBooks");
      if (lm) lm.onclick = () => { this._renderLimit += CHUNK_STEP; this.renderLibrary(root); };

      const fmtToggleBtn = document.getElementById("btnToggleFmtFilters");
      if (fmtToggleBtn) fmtToggleBtn.onclick = () => {
        this._mobileFmtOpen = !this._mobileFmtOpen;
        const strip = document.getElementById("libFmtChips");
        if (strip) strip.classList.toggle("mobile-fmt-collapsed", !this._mobileFmtOpen && this.formatFilter === "all");
        fmtToggleBtn.classList.toggle("active", this._mobileFmtOpen || this.formatFilter !== "all");
      };

      const applySelectionUpdate = (hadSelectedBefore) => {
        const hasSelectedNow = this.selectedIds.size > 0;
        if (hadSelectedBefore !== hasSelectedNow) {
          this.renderLibrary(root);
          return;
        }
        this.selectionMode = hasSelectedNow;
        root.classList.toggle("selection-mode", this.selectionMode);
        root.querySelectorAll("[data-open-id]").forEach((el) => {
          const isSel = this.selectedIds.has(el.dataset.openId);
          el.classList.toggle("selected", isSel);
        });
        root.querySelectorAll(".row-sel").forEach((c) => {
          c.checked = this.selectedIds.has(c.dataset.selId);
        });
        const allSelNow = allBooks.length > 0 && allBooks.every((b) => this.selectedIds.has(b.id));
        const tsaNow = document.getElementById("tblSelectAll");
        if (tsaNow) tsaNow.checked = allSelNow;
        const bCount = root.querySelector(".batch-bar .batch-group strong");
        if (bCount) bCount.textContent = `${this.t("batch_selected")}: ${this.selectedIds.size} / ${allBooks.length}`;
        const bsaNow = document.getElementById("btnBatchSelectAll");
        if (bsaNow) bsaNow.textContent = `${this.t(allSelNow ? "deselect_all" : "select_all")} (${allBooks.length})`;
        const bfavNow = document.getElementById("btnBatchFav");
        if (bfavNow) {
          const allFav = Array.from(this.selectedIds).every((id) => {
            const b = (this.state.books || []).find((x) => x.id === id);
            return b && b.favorite;
          });
          bfavNow.textContent = this.t(allFav ? "batch_unfavorite" : "batch_favorite");
        }
      };

      const toggleSelectAll = () => {
        const had = this.selectedIds.size > 0;
        const allSel = allBooks.length > 0 && allBooks.every((b) => this.selectedIds.has(b.id));
        if (allSel) {
          for (const b of allBooks) this.selectedIds.delete(b.id);
        } else {
          for (const b of allBooks) this.selectedIds.add(b.id);
        }
        applySelectionUpdate(had);
      };
      const sat = document.getElementById("btnSelectAllToggle");
      if (sat) sat.onclick = toggleSelectAll;
      const tsa = document.getElementById("tblSelectAll");
      if (tsa) tsa.onchange = toggleSelectAll;
      const bsa = document.getElementById("btnBatchSelectAll");
      if (bsa) bsa.onclick = toggleSelectAll;
      const bInv = document.getElementById("btnBatchInvert");
      if (bInv) bInv.onclick = () => {
        const had = this.selectedIds.size > 0;
        for (const b of allBooks) {
          if (this.selectedIds.has(b.id)) this.selectedIds.delete(b.id);
          else this.selectedIds.add(b.id);
        }
        applySelectionUpdate(had);
      };
      const sdBtn = document.getElementById("btnSortDir");
      if (sdBtn) sdBtn.onclick = () => {
        if (inSeriesView) {
          this._seriesViewDir = activeDir === "asc" ? "desc" : "asc";
          this.render();
          return;
        }
        this.state.settings.sort_dir = this.state.settings.sort_dir === "asc" ? "desc" : "asc";
        this.ipc("update_settings", this.state.settings);
        this.render();
      };
      const etBtn = document.getElementById("btnEmptyTrash");
      if (etBtn) etBtn.onclick = () => {
        this.stormConfirm(this.t("empty_trash_confirm"), () => {
          this.ipc("empty_trash", { delete_disk: false });
          this.selectedIds.clear();
        }, true);
      };

      const sInp = document.getElementById("libSearch");
      if (sInp) {
        sInp.oninput = (e) => {
          this.search = e.target.value;
          this._renderLimit = INITIAL_CHUNK;
          if (this._searchTimer) clearTimeout(this._searchTimer);
          this._searchTimer = setTimeout(() => {
            this.renderLibrary(root);
            const n = document.getElementById("libSearch");
            if (n) { n.focus(); n.setSelectionRange(this.search.length, this.search.length); }
          }, 120);
        };
      }
      const sortSel = document.getElementById("libSort");
      if (sortSel) {
        sortSel.onchange = (e) => {
          if (inSeriesView) {
            this._seriesViewSort = e.target.value;
            this.render();
            return;
          }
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
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });
      const orderedIds = this.visibleBookIds.length > 0 ? this.visibleBookIds : allBooks.map((x) => x.id);
      const getRangeIds = (targetId) => {
        const ids = orderedIds.includes(targetId) && (!this.lastSelectedBookId || orderedIds.includes(this.lastSelectedBookId))
          ? orderedIds
          : allBooks.map((x) => x.id);
        const anchor = (this.lastSelectedBookId && ids.includes(this.lastSelectedBookId)) ? this.lastSelectedBookId : ids[0];
        const a = ids.indexOf(anchor);
        const c = ids.indexOf(targetId);
        if (a >= 0 && c >= 0) {
          const [lo, hi] = a < c ? [a, c] : [c, a];
          return ids.slice(lo, hi + 1);
        }
        return [targetId];
      };
      root.querySelectorAll(".row-sel").forEach((chk) => {
        chk.onclick = (e) => {
          e.stopPropagation();
          const had = this.selectedIds.size > 0;
          const id = chk.dataset.selId;
          if (e.shiftKey && this.lastSelectedBookId && this.lastSelectedBookId !== id) {
            for (const rid of getRangeIds(id)) {
              if (chk.checked) this.selectedIds.add(rid);
              else this.selectedIds.delete(rid);
            }
          } else {
            if (chk.checked) this.selectedIds.add(id);
            else this.selectedIds.delete(id);
          }
          this.lastSelectedBookId = id;
          applySelectionUpdate(had);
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
        node.onmousedown = (e) => {
          if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) e.preventDefault();
        };
        node.onclick = (e) => {
          const id = node.dataset.openId;
          const b = this.state.books.find((x) => x.id === id);
          if (!b) return;
          if (e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            const had = this.selectedIds.size > 0;
            for (const rid of getRangeIds(id)) this.selectedIds.add(rid);
            this.lastSelectedBookId = id;
            applySelectionUpdate(had);
            return;
          }
          if (e.ctrlKey || e.metaKey || e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            const had = this.selectedIds.size > 0;
            if (this.selectedIds.has(id)) this.selectedIds.delete(id);
            else this.selectedIds.add(id);
            this.lastSelectedBookId = id;
            applySelectionUpdate(had);
            return;
          }
          window.STORM_READER.openBook(b);
        };
        node.onkeydown = (e) => {
          if (e.target !== node) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const b = this.state.books.find((x) => x.id === node.dataset.openId);
            if (b) window.STORM_READER.openBook(b);
          }
        };
        node.oncontextmenu = (e) => {
          e.preventDefault();
          const b = this.state.books.find((x) => x.id === node.dataset.openId);
          if (b) this.showBookMenu(b, e.clientX, e.clientY);
        };
      });

      const bs = document.getElementById("batchStatusSel");
      if (bs) {
        bs.onchange = () => {
          if (!bs.value) return;
          this.ipc("batch_status", { ids: Array.from(this.selectedIds), status: bs.value });
          this.selectedIds.clear();
        };
      }
      const bfav = document.getElementById("btnBatchFav");
      if (bfav) {
        bfav.onclick = () => {
          const ids = Array.from(this.selectedIds);
          const allFav = ids.every((id) => {
            const b = (this.state.books || []).find((x) => x.id === id);
            return b && b.favorite;
          });
          this.ipc("batch_favorite", { ids, favorite: !allFav });
        };
      }
      const btag = document.getElementById("btnBatchTag");
      if (btag) {
        btag.onclick = () => {
          const ids = Array.from(this.selectedIds);
          this.stormPrompt(this.t("batch_tag_prompt"), "", (tag) => {
            if (tag && tag.trim()) this.ipc("batch_add_tag", { ids, tag: tag.trim() });
          });
        };
      }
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
      if (bp) bp.onclick = () => {
        this.stormConfirm(this.t("batch_perm_delete") + "?", () => {
          this.ipc("delete_books", { ids: Array.from(this.selectedIds), permanent: true, delete_disk: false });
          this.selectedIds.clear();
        }, true);
      };
      const brr = document.getElementById("btnBatchRemoveReading");
      if (brr) brr.onclick = () => {
        this.ipc("batch_status", { ids: Array.from(this.selectedIds), status: "unread" });
        this.selectedIds.clear();
        window.__stormToast("info", this.t("toast_removed_from_reading"));
      };
      const bcl = document.getElementById("btnBatchClear");
      if (bcl) bcl.onclick = () => { this.selectedIds.clear(); this.lastSelectedBookId = null; this.render(); };
    },

    handleMissingBook(book) {
      if (!book) return;
      book.missing_file = true;
      const libMatch = (this.state.books || []).find((x) => x.id === book.id);
      if (libMatch) libMatch.missing_file = true;
      this.render();
      window.__stormToast && window.__stormToast("error", this.t("err_book_file_missing"));
      this.stormConfirm(
        this.t("missing_file_prompt"),
        () => {
          this.selectedIds.delete(book.id);
          if (this.lastSelectedBookId === book.id) this.lastSelectedBookId = null;
          this.ipc("delete_books", { ids: [book.id], permanent: true, delete_disk: false });
        },
        true
      );
    },

    renderCollectionsPage(root) {
      const alive = (this.state.books || []).filter((b) => b.status !== "trash");
      const cols = this.state.collections || [];
      const countLabel = (n) => {
        if (this.lang() === "ru" && window.pluralRu) return `${n} ${window.pluralRu(n, "книга", "книги", "книг")}`;
        return `${n} ${this.t("books_word")}`;
      };
      root.innerHTML = `<div class="page-head">
        <h2 style="font-size:20px">${this.esc(this.t("mobile_nav_collections"))}</h2>
        ${cols.length ? `<button class="btn-3d btn-sm btn-primary" id="btnColPageAdd" type="button">+ ${this.esc(this.t("new_collection"))}</button>` : ""}
      </div>
      ${cols.length ? `<div class="col-page-grid">${cols.map((c) => {
        const list = alive.filter((b) => (b.collection_ids || []).includes(c.id));
        const thumbs = list.slice(0, 3);
        return `<div class="card col-page-card" data-open-col="${this.esc(c.id)}">
          <div class="col-page-head">
            <span class="col-dot" style="background:${this.esc(c.color)};color:${this.esc(c.color)};width:12px;height:12px"></span>
            <strong class="col-page-name">${this.esc(c.name)}</strong>
            <div class="col-page-actions">
              <button class="storm-sq-btn storm-sq-sm" data-cp-edit="${this.esc(c.id)}" type="button" title="${this.esc(this.t("edit"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9" stroke="var(--ico-teal)"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/></svg></button>
              <button class="storm-sq-btn storm-sq-sm storm-sq-close" data-cp-del="${this.esc(c.id)}" type="button" title="${this.esc(this.t("delete"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
            </div>
          </div>
          <div class="col-page-thumbs">
            ${thumbs.length ? thumbs.map((b) => `<div class="col-thumb">${b.has_cover ? this.coverHtml(b) : `<div class="book-cover-fallback" style="background:${this.esc(b.cover_color || "#4c1d95")}"><span class="fb-title" style="font-size:9px">${this.esc(b.title.slice(0, 18))}</span></div>`}</div>`).join("") : `<div class="col-thumb-empty">-</div>`}
          </div>
          <div class="col-page-meta tabular">${this.esc(countLabel(list.length))}</div>
        </div>`;
      }).join("")}</div>` : `<div class="empty-state">
        <p>${this.esc(this.t("collections_empty"))}</p>
        <button class="btn-3d btn-primary" id="btnColEmptyAdd" type="button">+ ${this.esc(this.t("new_collection"))}</button>
      </div>`}`;

      const addBtn = document.getElementById("btnColPageAdd");
      if (addBtn) addBtn.onclick = () => this.openCollectionModal(null);
      const emptyBtn = document.getElementById("btnColEmptyAdd");
      if (emptyBtn) emptyBtn.onclick = () => this.openCollectionModal(null);
      root.querySelectorAll("[data-open-col]").forEach((card) => {
        card.onclick = () => {
          this.nav = "col:" + card.dataset.openCol;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });
      root.querySelectorAll("[data-cp-edit]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const c = (this.state.collections || []).find((x) => x.id === b.dataset.cpEdit);
          if (c) this.openCollectionModal(c);
        };
      });
      root.querySelectorAll("[data-cp-del]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const cid = b.dataset.cpDel;
          this.stormConfirm(this.t("delete") + "?", () => {
            this.ipc("delete_collection", { id: cid });
          }, true);
        };
      });
    },

    renderMobileMenuPage(root) {
      const alive = (this.state.books || []).filter((b) => b.status !== "trash");
      const trash = (this.state.books || []).filter((b) => b.status === "trash");
      const libTiles = [
        { nav: "favorites", label: "nav_favorites", cnt: alive.filter((b) => b.favorite).length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><circle cx="12" cy="11.5" r="1.5" fill="var(--ico-orange)" stroke="none"/></svg>` },
        { nav: "to_read", label: "nav_toread", cnt: alive.filter((b) => b.status === "to_read").length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 21l-6-4.5L6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" fill="var(--ico-sky)" fill-opacity="0.26" stroke="var(--ico-sky)"/><path d="M12 7.5v5M9.5 10h5" stroke="var(--ico-indigo)"/></svg>` },
        { nav: "postponed", label: "nav_postponed", cnt: alive.filter((b) => b.status === "postponed").length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-orange)" fill-opacity="0.22" stroke="var(--ico-orange)"/><polyline points="12 6 12 12 16 14" stroke="var(--ico-amber)"/><circle cx="12" cy="12" r="1.2" fill="var(--ico-rose)" stroke="none"/></svg>` },
        { nav: "finished", label: "nav_finished", cnt: alive.filter((b) => b.status === "finished").length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/><polyline points="22 4 12 14.01 9 11.01" stroke="var(--ico-lime)"/></svg>` },
        { nav: "dropped", label: "nav_dropped", cnt: alive.filter((b) => b.status === "dropped").length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-pink)" fill-opacity="0.22" stroke="var(--ico-pink)"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" stroke="var(--ico-rose)"/></svg>` },
        { nav: "trash", label: "nav_trash", cnt: trash.length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" stroke="var(--ico-amber)"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" fill="var(--ico-rose)" fill-opacity="0.24" stroke="var(--ico-rose)"/><path d="M10 11v6M14 11v6" stroke="var(--ico-pink)"/></svg>` },
      ];
      const discTiles = [
        { nav: "authors", label: "nav_authors", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" fill="var(--ico-pink)" fill-opacity="0.22" stroke="var(--ico-pink)"/><circle cx="12" cy="7" r="4" fill="var(--ico-violet)" fill-opacity="0.26" stroke="var(--ico-violet)"/></svg>` },
        { nav: "series", label: "nav_series", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2" fill="var(--ico-indigo)" fill-opacity="0.28" stroke="var(--ico-indigo)"/><polyline points="2 12 12 17 22 12" stroke="var(--ico-violet)"/><polyline points="2 17 12 22 22 17" stroke="var(--ico-sky)"/></svg>` },
        { nav: "folders", label: "nav_folders", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="8" y1="13" x2="16" y2="13" stroke="var(--ico-orange)"/></svg>` },
        { nav: "quotes", label: "nav_quotes", cnt: (this.state.annotations || []).length, svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" fill="var(--ico-teal)" fill-opacity="0.24" stroke="var(--ico-teal)"/><line x1="8" y1="8.5" x2="16" y2="8.5" stroke="var(--ico-cyan)"/><line x1="8" y1="12" x2="13" y2="12" stroke="var(--ico-sky)"/></svg>` },
        { nav: "stats", label: "nav_stats", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="13" width="4" height="7" rx="1" fill="var(--ico-cyan)" fill-opacity="0.26" stroke="var(--ico-cyan)"/><rect x="10" y="4" width="4" height="16" rx="1" fill="var(--ico-emerald)" fill-opacity="0.26" stroke="var(--ico-emerald)"/><rect x="16" y="9" width="4" height="11" rx="1" fill="var(--ico-lime)" fill-opacity="0.26" stroke="var(--ico-lime)"/></svg>` },
        { nav: "sanctuary", label: "nav_sanctuary", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" fill="var(--ico-amber)" fill-opacity="0.16" stroke="var(--ico-orange)"/><line x1="3" y1="12" x2="21" y2="12" stroke="var(--ico-amber)"/><rect x="5.5" y="5.2" width="3" height="6.8" rx="0.6" fill="var(--ico-violet)" fill-opacity="0.34" stroke="var(--ico-violet)"/><rect x="9.8" y="6.2" width="3" height="5.8" rx="0.6" fill="var(--ico-sky)" fill-opacity="0.34" stroke="var(--ico-sky)"/><path d="M14.4 5.8l2.6 5.8" stroke="var(--ico-emerald)" stroke-width="2.1"/><rect x="5.5" y="13.8" width="3.2" height="5.2" rx="0.6" fill="var(--ico-cyan)" fill-opacity="0.32" stroke="var(--ico-cyan)"/><rect x="10.2" y="14.5" width="3.2" height="4.5" rx="0.6" fill="var(--ico-rose)" fill-opacity="0.32" stroke="var(--ico-rose)"/><circle cx="17.2" cy="16.4" r="1.7" fill="var(--ico-amber)" fill-opacity="0.45" stroke="var(--ico-amber)"/></svg>` },
        { nav: "guide", label: "nav_guide", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" fill="var(--ico-indigo)" fill-opacity="0.24" stroke="var(--ico-indigo)"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" fill="var(--ico-teal)" fill-opacity="0.24" stroke="var(--ico-teal)"/></svg>` },
      ];
      const mmSettingsSvg = `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" fill="var(--ico-cyan)" fill-opacity="0.34" stroke="var(--ico-cyan)"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.84 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" fill="var(--ico-violet)" fill-opacity="0.18" stroke="var(--ico-violet)"/></svg>`;
      const actTiles = [
        { act: "sync_folders", label: "sync_folders_btn", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke="var(--ico-cyan)"/><path d="M3 3v5h5" stroke="var(--ico-sky)"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" stroke="var(--ico-emerald)"/><path d="M16 16h5v5" stroke="var(--ico-teal)"/></svg>` },
        { act: "scan", label: "scan_folder", svg: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4.5l2 2.5H18a2 2 0 0 1 2 2z" fill="var(--ico-orange)" fill-opacity="0.22" stroke="var(--ico-orange)"/><path d="M11 11v6M8 14h6" stroke="var(--ico-amber)"/></svg>` },
        { act: "settings", label: "settings_title", svg: mmSettingsSvg },
      ];
      const renderTile = (t) => `<button class="mmenu-tile" ${t.nav ? `data-mm-nav="${t.nav}"` : `data-mm-act="${t.act}"`} type="button">
        <span class="mmenu-ico">${t.svg}</span>
        <span class="mmenu-label">${this.esc(this.t(t.label))}</span>
        ${typeof t.cnt === "number" ? `<span class="nav-badge tabular">${t.cnt}</span>` : ""}
      </button>`;

      root.innerHTML = `<div class="page-head"><h2 style="font-size:20px">${this.esc(this.t("mobile_nav_menu"))}</h2></div>
        <div class="mmenu-section">
          <div class="sidebar-section-head"><span>${this.esc(this.t("section_library"))}</span></div>
          <div class="mmenu-grid">${libTiles.map(renderTile).join("")}</div>
        </div>
        <div class="mmenu-section">
          <div class="sidebar-section-head"><span>${this.esc(this.t("section_discover"))}</span></div>
          <div class="mmenu-grid">${discTiles.map(renderTile).join("")}</div>
        </div>
        <div class="mmenu-section">
          <div class="sidebar-section-head"><span>${this.esc(this.t("mobile_menu_actions"))}</span></div>
          <div class="mmenu-grid">${actTiles.map(renderTile).join("")}</div>
        </div>`;

      root.querySelectorAll("[data-mm-nav]").forEach((b) => {
        b.onclick = () => {
          this.haptic();
          if (b.dataset.mmNav === "sanctuary") {
            this.openSanctuary();
            return;
          }
          this.clearSeriesSortOverride();
          this.nav = b.dataset.mmNav;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });
      root.querySelectorAll("[data-mm-act]").forEach((b) => {
        b.onclick = () => {
          this.haptic();
          const a = b.dataset.mmAct;
          if (a === "add") this.ipc("pick_books");
          else if (a === "scan") this.openScanFolderModal(false);
          else if (a === "sync_folders") this.syncAllWatchFolders();
          else if (a === "settings") this.openSettingsModal("appearance");
        };
      });
      if (window.StormUniformIconGrid) {
        root.querySelectorAll(".mmenu-grid").forEach((g) => {
          window.StormUniformIconGrid.observe(g, {
            tileSelector: ".mmenu-tile",
            labelSelector: ".mmenu-label",
            maxLines: 3,
          });
        });
      }
    },

    renderAuthors(root) {
      const map = {};
      for (const b of (this.state.books || []).filter((x) => x.status !== "trash")) {
        const authors = b.authors && b.authors.length ? b.authors : ["-"];
        for (const a of authors) {
          map[a] = map[a] || [];
          map[a].push(b);
        }
      }
      const entries = Object.entries(map).sort((a, b) => b[1].length - a[1].length);
      const countLabel = (n) => {
        if (this.lang() === "ru" && window.pluralRu) return `${n} ${window.pluralRu(n, "книга", "книги", "книг")}`;
        return `${n} ${this.t("books_word")}`;
      };
      root.innerHTML = `<h2 style="font-size:20px">${this.esc(this.t("nav_authors"))}</h2>
        <div class="group-grid">${entries
          .map(
            ([author, list]) => `<div class="card group-card" data-filter-author="${this.esc(author)}">
              <strong style="font-size:15px">${this.esc(author)}</strong>
              <span style="color:var(--muted);font-size:12px">${this.esc(countLabel(list.length))}</span>
            </div>`
          )
          .join("")}</div>`;
      root.querySelectorAll("[data-filter-author]").forEach((card) => {
        card.onclick = () => {
          this.search = card.dataset.filterAuthor === "-" ? "" : card.dataset.filterAuthor;
          this.nav = "all";
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });
    },

    renderSeries(root) {
      const alive = (this.state.books || []).filter((x) => x.status !== "trash");
      const map = {};
      let totalInSeries = 0;
      for (const b of alive) {
        const ser = String(b.series || "").trim();
        if (!ser) continue;
        if (!map[ser]) map[ser] = [];
        map[ser].push(b);
        totalInSeries++;
      }

      const prevScrollEl = document.getElementById("libScrollBody");
      const prevScroll = (this._lastLibNav === "series" && prevScrollEl) ? prevScrollEl.scrollTop : 0;
      this._lastLibNav = "series";

      const allGroups = Object.entries(map).map(([ser, list]) => {
        list.sort((a, b) => {
          const ai = a.series_index == null ? Number.MAX_SAFE_INTEGER : Number(a.series_index);
          const bi = b.series_index == null ? Number.MAX_SAFE_INTEGER : Number(b.series_index);
          if (ai !== bi) return ai - bi;
          return String(a.title || "").localeCompare(String(b.title || ""));
        });
        const authors = Array.from(new Set(list.flatMap((b) => b.authors || []).filter(Boolean)));
        const formats = Array.from(new Set(list.map((b) => String(b.format || "").toUpperCase()).filter(Boolean))).sort();
        const finishedCount = list.filter((b) => b.status === "finished" || (b.progress || 0) >= 0.99).length;
        const avgProgress = Math.round((list.reduce((acc, b) => acc + Math.max(0, Math.min(1, b.progress || 0)), 0) / list.length) * 100);
        const lastReadAt = list.reduce((mx, b) => (b.last_opened_at && String(b.last_opened_at) > mx ? String(b.last_opened_at) : mx), "");
        const anyReading = list.some((b) => b.status === "reading" || ((b.progress || 0) > 0 && (b.progress || 0) < 0.99));
        const state = finishedCount === list.length ? "finished" : (avgProgress > 0 || anyReading ? "reading" : "unread");
        const nextBook = list.find((b) => b.status === "reading" || ((b.progress || 0) > 0 && (b.progress || 0) < 0.99))
          || list.find((b) => b.status !== "finished" && (b.progress || 0) < 0.99)
          || list[0];
        const searchBlob = [ser, ...authors, ...list.map((b) => b.title || "")].join(" ").toLowerCase();
        return { ser, list, authors, formats, finishedCount, avgProgress, lastReadAt, state, nextBook, searchBlob };
      });

      const q = String(this.seriesSearch || "").trim().toLowerCase();
      let entries = q ? allGroups.filter((g) => q.split(/\s+/).every((tk) => g.searchBlob.includes(tk))) : allGroups.slice();
      const sSort = this.seriesSort || "name";
      entries.sort((a, b) => {
        if (sSort === "count") return (b.list.length - a.list.length) || a.ser.localeCompare(b.ser);
        if (sSort === "progress") return (b.avgProgress - a.avgProgress) || a.ser.localeCompare(b.ser);
        if (sSort === "recent") return String(b.lastReadAt).localeCompare(String(a.lastReadAt)) || a.ser.localeCompare(b.ser);
        return a.ser.localeCompare(b.ser);
      });

      const stackIcon = `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2" fill="var(--ico-indigo)" fill-opacity="0.28" stroke="var(--ico-indigo)"/><polyline points="2 12 12 17 22 12" stroke="var(--ico-violet)"/><polyline points="2 17 12 22 22 17" stroke="var(--ico-sky)"/></svg>`;
      const authorIcon = `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" fill="var(--ico-pink)" fill-opacity="0.22" stroke="var(--ico-pink)"/><circle cx="12" cy="7" r="4" fill="var(--ico-violet)" fill-opacity="0.26" stroke="var(--ico-violet)"/></svg>`;

      root.classList.add("library-pinned-root");

      const headerHtml = `<div class="series-head-row">
        <div class="series-title-group">
          ${stackIcon}
          <h2>${this.esc(this.t("nav_series"))}</h2>
          <span class="nav-badge tabular">${this.esc(this.seriesCountLabel(allGroups.length))}</span>
          <span class="ser-pill tabular">${this.esc(this.booksCountLabel(totalInSeries))}</span>
        </div>
        ${allGroups.length ? `<div class="series-toolbar">
          <div class="search-box">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>
            <input class="storm-input" id="seriesSearch" value="${this.esc(this.seriesSearch)}" placeholder="${this.esc(this.t("series_search_ph"))}"/>
          </div>
          <select class="storm-select" id="seriesSort">
            ${[
              ["name", "series_sort_name"],
              ["count", "series_sort_count"],
              ["progress", "series_sort_progress"],
              ["recent", "series_sort_recent"],
            ].map(([k, lk]) => `<option value="${k}" ${sSort === k ? "selected" : ""}>${this.esc(this.t(lk))}</option>`).join("")}
          </select>
        </div>` : ""}
      </div>`;

      const renderCoverFan = (list) => {
        const fans = list.slice(0, 3);
        const cls = fans.length === 1 ? "series-cover-fan single" : "series-cover-fan";
        return `<div class="${cls}" data-open-series-fan="1">${fans.map((b, idx) => `<div class="ser-fan-item fan-${idx}" style="background:${this.esc(b.cover_color || "#4c1d95")}">${this.coverHtml(b)}</div>`).join("")}</div>`;
      };

      const renderCard = (g) => {
        const expanded = this.expandedSeries.has(g.ser);
        const shownBooks = expanded ? g.list : g.list.slice(0, 5);
        const hiddenCount = g.list.length - shownBooks.length;
        const stLabel = g.state === "finished" ? "status_finished" : (g.state === "reading" ? "status_reading" : "status_unread");
        const nextIdx = this.fmtSeriesIdx(g.nextBook && g.nextBook.series_index);
        const nextActionLabel = g.state === "reading" ? this.t("resume_btn") : this.t("open_book");
        const nextBtnText = nextIdx ? `${nextActionLabel} #${nextIdx}` : nextActionLabel;
        const fanHtml = renderCoverFan(g.list).replace('data-open-series-fan="1"', `data-open-series="${this.esc(g.ser)}"`);

        return `<article class="card series-card">
          <div class="series-card-hero">
            ${fanHtml}
            <div class="series-hero-info">
              <div class="series-badges">
                <span class="ser-pill count tabular">${this.esc(this.booksCountLabel(g.list.length))}</span>
                <span class="ser-pill st-${g.state}">${this.esc(this.t(stLabel))}</span>
                ${g.formats.slice(0, 3).map((f) => `<span class="ser-pill fmt">${this.esc(f)}</span>`).join("")}
              </div>
              <h3 class="series-title" data-open-series="${this.esc(g.ser)}" title="${this.esc(g.ser)}">${this.esc(g.ser)}</h3>
              ${g.authors.length ? `<div class="series-authors" title="${this.esc(g.authors.join(", "))}">${authorIcon}<span>${this.esc(g.authors.join(", "))}</span></div>` : ""}
              <div class="series-progress">
                <div class="series-prog-row">
                  <span>${this.esc(this.t("series_progress"))}: <strong class="tabular" dir="ltr">${g.finishedCount} / ${g.list.length}</strong></span>
                  <strong class="tabular series-prog-pct ${g.state === "finished" ? "is-done" : ""}">${g.avgProgress}%</strong>
                </div>
                <div class="progress-track"><div class="progress-fill ${g.state === "finished" ? "is-done" : ""}" style="width:${g.avgProgress}%"></div></div>
              </div>
            </div>
          </div>

          <div class="series-books-list">
            ${shownBooks.map((b) => {
              const pct = Math.round((b.progress || 0) * 100);
              const isDone = b.status === "finished" || (b.progress || 0) >= 0.99;
              const isActive = !isDone && (b.status === "reading" || pct > 0);
              const idxText = this.fmtSeriesIdx(b.series_index);
              const bAuth = (b.authors || []).join(", ");
              return `<div class="series-book-row" data-ser-open-book="${this.esc(b.id)}">
                <span class="series-vol-num tabular ${isDone ? "done" : isActive ? "active" : ""}" dir="ltr">${idxText ? "#" + this.esc(idxText) : "&bull;"}</span>
                <div class="series-mini-cov" style="background:${this.esc(b.cover_color || "#4c1d95")}">${this.coverHtml(b)}</div>
                <div class="series-book-info">
                  <span class="series-book-title" title="${this.esc(b.title)}">${this.esc(b.title)}</span>
                  ${g.authors.length > 1 && bAuth ? `<span class="series-book-author">${this.esc(bAuth)}</span>` : ""}
                </div>
                <span class="series-book-fmt">${this.esc(String(b.format || "").toUpperCase())}</span>
                <span class="series-book-pct tabular ${isDone ? "done" : isActive ? "active" : ""}">${pct}%</span>
              </div>`;
            }).join("")}
            ${g.list.length > 5 ? `<button class="series-more-btn" data-ser-toggle="${this.esc(g.ser)}" type="button">${expanded ? this.esc(this.t("series_collapse")) : `${this.esc(this.t("series_show_more"))} (+${hiddenCount})`}</button>` : ""}
          </div>

          <div class="series-card-footer">
            <button class="btn-3d btn-sm btn-primary" data-ser-open-book="${this.esc(g.nextBook.id)}" type="button" title="${this.esc(g.nextBook.title)}"><span dir="auto">${this.esc(nextActionLabel)}</span>${nextIdx ? ` <span dir="ltr">#${this.esc(nextIdx)}</span>` : ""}</button>
            <button class="btn-3d btn-sm btn-ghost ser-open-all-btn" data-open-series="${this.esc(g.ser)}" type="button">${this.esc(this.t("series_open_all"))} (${g.list.length})</button>
          </div>
        </article>`;
      };

      const bodyHtml = allGroups.length === 0
        ? `<div class="empty-state series-empty">
            <div class="series-empty-ico">${stackIcon}</div>
            <h3>${this.esc(this.t("series_empty_title"))}</h3>
            <p>${this.esc(this.t("series_empty_desc"))}</p>
            <button class="btn-3d btn-primary" id="btnSeriesGoLib" type="button">${this.esc(this.t("back_to_library"))}</button>
          </div>`
        : (entries.length === 0
          ? `<div class="empty-state"><p>${this.esc(this.t("series_not_found"))}</p></div>`
          : `<div class="series-grid ${entries.length === 1 ? "series-single" : ""}">${entries.map(renderCard).join("")}</div>`);

      root.innerHTML = `<div class="lib-sticky-header series-sticky-header" id="libStickyHeader">${headerHtml}</div>
        <div class="lib-scroll-body" id="libScrollBody">${bodyHtml}</div>`;

      const stickyHdr = document.getElementById("libStickyHeader");
      const bodyEl = document.getElementById("libScrollBody");
      if (bodyEl && prevScroll > 0) bodyEl.scrollTop = prevScroll;
      const syncElev = () => {
        if (stickyHdr && bodyEl) stickyHdr.classList.toggle("is-scrolled", bodyEl.scrollTop > 4);
      };
      syncElev();
      if (bodyEl) bodyEl.addEventListener("scroll", syncElev, { passive: true });

      const sInp = document.getElementById("seriesSearch");
      if (sInp) {
        sInp.oninput = (e) => {
          this.seriesSearch = e.target.value;
          if (this._seriesSearchTimer) clearTimeout(this._seriesSearchTimer);
          this._seriesSearchTimer = setTimeout(() => {
            this.renderSeries(root);
            if (window.stormSyncAllSelects) window.stormSyncAllSelects(root);
            const n = document.getElementById("seriesSearch");
            if (n) { n.focus(); n.setSelectionRange(this.seriesSearch.length, this.seriesSearch.length); }
          }, 120);
        };
      }
      const sSel = document.getElementById("seriesSort");
      if (sSel) {
        sSel.onchange = (e) => {
          this.seriesSort = e.target.value;
          this.renderSeries(root);
          if (window.stormSyncAllSelects) window.stormSyncAllSelects(root);
        };
      }
      const goLib = document.getElementById("btnSeriesGoLib");
      if (goLib) goLib.onclick = () => { this.clearSeriesSortOverride(); this.nav = "all"; this.render(); };

      root.querySelectorAll("[data-open-series]").forEach((el) => {
        el.onclick = () => this.openSeriesView(el.dataset.openSeries);
      });
      root.querySelectorAll("[data-ser-open-book]").forEach((el) => {
        el.onclick = (e) => {
          e.stopPropagation();
          const b = (this.state.books || []).find((x) => x.id === el.dataset.serOpenBook);
          if (b && window.STORM_READER) window.STORM_READER.openBook(b);
        };
      });
      root.querySelectorAll("[data-ser-toggle]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const name = btn.dataset.serToggle;
          if (this.expandedSeries.has(name)) this.expandedSeries.delete(name);
          else this.expandedSeries.add(name);
          this.renderSeries(root);
          if (window.stormSyncAllSelects) window.stormSyncAllSelects(root);
        };
      });
    },

    getAndroidSafFolders() {
      if (!this.isAndroid() || !window.StormAndroid || !window.StormAndroid.getSafFoldersJson) return [];
      try {
        const parsed = JSON.parse(window.StormAndroid.getSafFoldersJson() || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },

    syncAllWatchFolders() {
      const wf = (this.state.settings.watch_folders || []).map((x) => (typeof x === "string" ? { path: x, recursive: true } : x));
      const saf = this.getAndroidSafFolders();
      if (!wf.length && !saf.length) {
        window.__stormToast && window.__stormToast("info", this.t("toast_sync_no_folders"));
        this.openScanFolderModal(true);
        return;
      }
      window.__stormToast && window.__stormToast("info", this.t("toast_sync_folders_started"));
      if (wf.length) this.ipc("rescan_watch_folders");
      if (saf.length && window.StormAndroid && window.StormAndroid.syncAllSafFolders) {
        try { window.StormAndroid.syncAllSafFolders(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    },

    renderFolders(root) {
      const wf = (this.state.settings.watch_folders || []).map((x) => (typeof x === "string" ? { path: x, recursive: true } : x));
      const saf = this.getAndroidSafFolders();
      const hasAny = wf.length > 0 || saf.length > 0;
      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <h2 style="font-size:20px">${this.esc(this.t("watch_folders_title"))}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${this.isAndroid() ? `<button class="btn-3d btn-emerald" id="btnScanDeviceQuick" type="button">${this.esc(this.t("mobile_scan_device"))}</button>` : ""}
          <button class="btn-3d btn-emerald" id="btnRescanWatch" type="button" ${hasAny ? "" : "disabled"}>${this.esc(this.t("sync_all_btn"))}</button>
          <button class="btn-3d btn-primary" id="btnAddWatch" type="button">${this.esc(this.t("add_watch_folder"))}</button>
        </div>
      </div>
      <div class="books-compact">${hasAny ? [
        ...wf.map((f) => `<div class="compact-row" style="cursor:default;flex-wrap:wrap;gap:8px">
          <span style="flex:1;min-width:180px;font-family:var(--mono-family);font-size:12px;word-break:break-all">${this.esc(f.path)}</span>
          <button class="chip ${f.recursive ? "active" : ""}" data-tog-wf="${this.esc(f.path)}" type="button">${this.esc(this.t(f.recursive ? "watch_recursive_badge" : "watch_flat_badge"))}</button>
          <button class="btn-3d btn-sm btn-primary" data-scan-wf="${this.esc(f.path)}" type="button">${this.esc(this.t("sync_folder_one"))}</button>
          ${!this.isAndroid() ? `<button class="btn-3d btn-sm btn-ghost" data-open-wf="${this.esc(f.path)}" type="button">${this.esc(this.t("open_folder_btn"))}</button>` : ""}
          <button class="btn-3d btn-sm btn-danger" data-rm-wf="${this.esc(f.path)}" type="button">${this.esc(this.t("delete"))}</button>
        </div>`),
        ...saf.map((sf) => `<div class="compact-row" style="cursor:default;flex-wrap:wrap;gap:8px">
          <span style="flex:1;min-width:180px;font-family:var(--mono-family);font-size:12px;word-break:break-all">${this.esc(sf.label || sf.uri)}</span>
          <span class="chip ${sf.recursive !== false ? "active" : ""}">${this.esc(this.t(sf.recursive !== false ? "watch_recursive_badge" : "watch_flat_badge"))}</span>
          <button class="btn-3d btn-sm btn-primary" data-sync-saf="${this.esc(sf.uri)}" type="button">${this.esc(this.t("sync_folder_one"))}</button>
          <button class="btn-3d btn-sm btn-danger" data-rm-saf="${this.esc(sf.uri)}" type="button">${this.esc(this.t("delete"))}</button>
        </div>`),
      ].join("") : `<div class="empty-state"><p>${this.esc(this.t("empty_desc"))}</p></div>`}</div>`;
      const sdq = document.getElementById("btnScanDeviceQuick");
      if (sdq) sdq.onclick = () => this.ipc("scan_device_books");
      document.getElementById("btnAddWatch").onclick = () => this.openScanFolderModal(true);
      document.getElementById("btnRescanWatch").onclick = () => this.syncAllWatchFolders();
      root.querySelectorAll("[data-tog-wf]").forEach((btn) => {
        btn.onclick = () => this.ipc("toggle_watch_folder_recursive", { path: btn.dataset.togWf });
      });
      root.querySelectorAll("[data-scan-wf]").forEach((btn) => {
        btn.onclick = () => this.ipc("scan_single_watch_folder", { path: btn.dataset.scanWf });
      });
      root.querySelectorAll("[data-open-wf]").forEach((btn) => {
        btn.onclick = () => this.ipc("show_in_explorer", { path: btn.dataset.openWf });
      });
      root.querySelectorAll("[data-rm-wf]").forEach((btn) => {
        btn.onclick = () => this.ipc("remove_watch_folder", { path: btn.dataset.rmWf });
      });
      root.querySelectorAll("[data-sync-saf]").forEach((btn) => {
        btn.onclick = () => {
          window.__stormToast && window.__stormToast("info", this.t("toast_sync_folders_started"));
          if (window.StormAndroid && window.StormAndroid.syncSafFolder) window.StormAndroid.syncSafFolder(btn.dataset.syncSaf);
        };
      });
      root.querySelectorAll("[data-rm-saf]").forEach((btn) => {
        btn.onclick = () => {
          if (window.StormAndroid && window.StormAndroid.removeSafFolder) window.StormAndroid.removeSafFolder(btn.dataset.rmSaf);
          this.render();
        };
      });
    },

    openScanFolderModal(defaultWatch) {
      let recursive = this.state.settings.scan_recursive_default !== false;
      let addWatch = defaultWatch !== false;
      const wf = (this.state.settings.watch_folders || []).map((x) => (typeof x === "string" ? { path: x, recursive: true } : x));
      const saf = this.getAndroidSafFolders();
      const savedCount = wf.length + saf.length;
      const savedHtml = savedCount > 0 ? `<div class="settings-section-card" style="gap:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <strong style="font-size:13px">${this.esc(this.t("watch_saved_folders"))} (${savedCount})</strong>
            <button class="btn-3d btn-sm btn-emerald" id="btnScanModalSyncAll" type="button">${this.esc(this.t("sync_all_btn"))}</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:170px;overflow-y:auto">
            ${wf.map((f) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;border:1px solid var(--border);background:var(--surface-2)">
              <span style="flex:1;min-width:0;font-family:var(--mono-family);font-size:11.4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${this.esc(f.path)}">${this.esc(f.path)}</span>
              <button class="btn-3d btn-sm btn-primary" data-modal-sync-wf="${this.esc(f.path)}" type="button">${this.esc(this.t("sync_folder_one"))}</button>
            </div>`).join("")}
            ${saf.map((sf) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;border:1px solid var(--border);background:var(--surface-2)">
              <span style="flex:1;min-width:0;font-family:var(--mono-family);font-size:11.4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${this.esc(sf.label || sf.uri)}</span>
              <button class="btn-3d btn-sm btn-primary" data-modal-sync-saf="${this.esc(sf.uri)}" type="button">${this.esc(this.t("sync_folder_one"))}</button>
            </div>`).join("")}
          </div>
        </div>` : "";

      this.openModal(`<div class="modal-head"><h3>${this.esc(this.t("scan_modal_title"))}</h3></div>
        <div class="modal-body" style="gap:10px">
          ${savedHtml}
          <strong style="font-size:12.8px">${this.esc(this.t("scan_add_new_folder"))}</strong>
          <p style="font-size:12.2px;color:var(--muted)">${this.esc(this.t("scan_modal_sub"))}</p>
          <div class="scan-mode-grid">
            <button class="scan-mode-card ${recursive ? "active" : ""}" id="btnScanRec" type="button">
              <strong>${this.esc(this.t("scan_mode_recursive"))}</strong>
              <span>${this.esc(this.t("scan_mode_recursive_desc"))}</span>
            </button>
            <button class="scan-mode-card ${!recursive ? "active" : ""}" id="btnScanFlat" type="button">
              <strong>${this.esc(this.t("scan_mode_flat"))}</strong>
              <span>${this.esc(this.t("scan_mode_flat_desc"))}</span>
            </button>
          </div>
          <label class="hv-switch-card st-toggle-card">
            <span class="hv-switch-card-meta">
              <span class="hv-switch-card-title">${this.esc(this.t("scan_add_watch"))}</span>
              <span class="hv-switch-card-desc">${this.esc(this.t("scan_add_watch_desc"))}</span>
            </span>
            <input type="checkbox" class="hv-switch-input" id="chkScanWatch" ${addWatch ? "checked" : ""}/>
          </label>
          ${this.isAndroid() ? `<button class="scan-mode-card" id="btnScanDeviceModal" type="button" style="width:100%"><strong>${this.esc(this.t("mobile_scan_device"))}</strong><span>${this.esc(this.t("mobile_scan_device_desc"))}</span></button>` : ""}
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-primary" id="btnScanGo" type="button">${this.esc(this.t("scan_pick_btn"))}</button>
        </div>`, "modal-sm");
      const syncCards = () => {
        document.getElementById("btnScanRec").classList.toggle("active", recursive);
        document.getElementById("btnScanFlat").classList.toggle("active", !recursive);
      };
      document.getElementById("btnScanRec").onclick = () => { recursive = true; syncCards(); };
      document.getElementById("btnScanFlat").onclick = () => { recursive = false; syncCards(); };
      document.getElementById("chkScanWatch").onchange = (e) => { addWatch = e.target.checked; };
      document.getElementById("mCancel").onclick = () => this.closeModal();
      const saBtn = document.getElementById("btnScanModalSyncAll");
      if (saBtn) saBtn.onclick = () => { this.closeModal(); this.syncAllWatchFolders(); };
      document.querySelectorAll("[data-modal-sync-wf]").forEach((b) => {
        b.onclick = () => { this.closeModal(); this.ipc("scan_single_watch_folder", { path: b.dataset.modalSyncWf }); };
      });
      document.querySelectorAll("[data-modal-sync-saf]").forEach((b) => {
        b.onclick = () => {
          this.closeModal();
          if (window.StormAndroid && window.StormAndroid.syncSafFolder) window.StormAndroid.syncSafFolder(b.dataset.modalSyncSaf);
        };
      });
      const sdm = document.getElementById("btnScanDeviceModal");
      if (sdm) sdm.onclick = () => { this.closeModal(); this.ipc("scan_device_books"); };
      document.getElementById("btnScanGo").onclick = () => {
        this.state.settings.scan_recursive_default = recursive;
        this.closeModal();
        this.ipc("pick_folder", { watch: addWatch, recursive });
      };
    },

    openCommandPalette() {
      const actions = [
        { label: this.t("nav_sanctuary"), meta: "Ctrl+6", run: () => this.openSanctuary() },
        { label: this.t("hk_f11"), meta: "F11", run: () => this.toggleFullscreen() },
        { label: this.t("hotkeys_title"), meta: "F1 / ?", run: () => this.openHotkeyMapModal() },
        { label: this.t("add_books"), meta: "Ctrl+O", run: () => this.ipc("pick_books") },
        { label: this.t("sync_folders_btn"), meta: "F5", run: () => this.syncAllWatchFolders() },
        { label: this.t("scan_modal_title"), meta: this.t("nav_folders"), run: () => this.openScanFolderModal(true) },
        { label: this.t("nav_reading"), meta: "Ctrl+1", run: () => { this.nav = "reading"; this.render(); } },
        { label: this.t("nav_all"), meta: "Ctrl+2", run: () => { this.nav = "all"; this.render(); } },
        { label: this.t("nav_favorites"), meta: "Ctrl+3", run: () => { this.nav = "favorites"; this.render(); } },
        { label: this.t("nav_folders"), meta: "Ctrl+4", run: () => { this.nav = "folders"; this.render(); } },
        { label: this.t("nav_stats"), meta: "", run: () => { this.nav = "stats"; this.render(); } },
        { label: this.t("nav_publish"), meta: "Ctrl+5", run: () => { this.nav = "publish"; this.render(); } },
        { label: this.t("nav_guide"), meta: "", run: () => { this.nav = "guide"; this.render(); } },
        { label: this.t("settings_title"), meta: "Ctrl+,", run: () => this.openSettingsModal() },
        { label: this.t("new_collection"), meta: "", run: () => this.openCollectionModal(null) },
        { label: this.t("btn_export_csv"), meta: "CSV", run: () => this.ipc("export_catalog", { format: "csv" }) },
        { label: this.t("btn_export_json"), meta: "JSON", run: () => this.ipc("export_catalog", { format: "json" }) },
        { label: this.t("reader_soundscape"), meta: this.t("reader_soundscape_short"), run: () => { if (window.STORM_READER && window.STORM_READER.openSoundscapeModal) window.STORM_READER.openSoundscapeModal(); } },
        { label: this.t("reader_xray"), meta: this.t("reader_xray_short"), run: () => { if (window.STORM_READER && window.STORM_READER.getActive && window.STORM_READER.getActive()) window.STORM_READER.openXrayModal(); } },
      ];
      let activeIdx = 0;
      let flat = [];
      this.openModal(`<div class="modal-head"><h3>${this.esc(this.t("cmd_title"))}</h3></div>
        <div class="modal-body" style="gap:6px">
          <input class="storm-input cmd-input" id="cmdInp" placeholder="${this.esc(this.t("cmd_placeholder"))}"/>
          <div class="cmd-list" id="cmdList"></div>
        </div>
        <div class="modal-foot"><button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`, "cmd-modal");
      const listEl = document.getElementById("cmdList");
      const inp = document.getElementById("cmdInp");
      const rebuild = () => {
        const q = inp.value.trim().toLowerCase();
        flat = [];
        let html = "";
        const mAct = actions.filter((a) => !q || a.label.toLowerCase().includes(q) || a.meta.toLowerCase().includes(q));
        if (mAct.length) {
          html += `<div class="cmd-sec">${this.esc(this.t("cmd_sec_actions"))}</div>`;
          for (const a of mAct) {
            const idx = flat.length;
            flat.push(a);
            html += `<button class="cmd-item ${idx === activeIdx ? "active" : ""}" data-cidx="${idx}" type="button"><span>${this.esc(a.label)}</span><small>${this.esc(a.meta)}</small></button>`;
          }
        }
        const mBooks = (this.state.books || []).filter((b) => b.status !== "trash" && (!q || (b._searchKey || b.title.toLowerCase()).includes(q))).slice(0, 8);
        if (mBooks.length) {
          html += `<div class="cmd-sec">${this.esc(this.t("cmd_sec_books"))}</div>`;
          for (const b of mBooks) {
            const idx = flat.length;
            flat.push({ label: b.title, run: () => window.STORM_READER.openBook(b) });
            html += `<button class="cmd-item ${idx === activeIdx ? "active" : ""}" data-cidx="${idx}" type="button"><span>${this.esc(b.title)}</span><small>${this.esc(b.format.toUpperCase())}</small></button>`;
          }
        }
        const mCols = (this.state.collections || []).filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 5);
        if (mCols.length) {
          html += `<div class="cmd-sec">${this.esc(this.t("cmd_sec_collections"))}</div>`;
          for (const c of mCols) {
            const idx = flat.length;
            flat.push({ label: c.name, run: () => { this.nav = "col:" + c.id; this.render(); } });
            html += `<button class="cmd-item ${idx === activeIdx ? "active" : ""}" data-cidx="${idx}" type="button"><span>${this.esc(c.name)}</span><small>#</small></button>`;
          }
        }
        const mQuotes = (this.state.annotations || []).filter((a) => a.quote_text && (!q || a.quote_text.toLowerCase().includes(q) || (a.note_text || "").toLowerCase().includes(q))).slice(0, 5);
        if (mQuotes.length) {
          html += `<div class="cmd-sec">${this.esc(this.t("cmd_sec_quotes"))}</div>`;
          for (const qt of mQuotes) {
            const idx = flat.length;
            const bk = (this.state.books || []).find((x) => x.id === qt.book_id);
            flat.push({ label: qt.quote_text, run: () => { this.nav = "quotes"; this.render(); } });
            html += `<button class="cmd-item ${idx === activeIdx ? "active" : ""}" data-cidx="${idx}" type="button"><span>${this.esc(qt.quote_text.slice(0, 62))}</span><small>${this.esc(bk ? bk.title : "")}</small></button>`;
          }
        }
        if (!flat.length) html = `<div style="padding:18px;text-align:center;color:var(--muted)">${this.esc(this.t("cmd_empty"))}</div>`;
        if (activeIdx >= flat.length) activeIdx = 0;
        listEl.innerHTML = html;
        listEl.querySelectorAll("[data-cidx]").forEach((btn) => {
          btn.onclick = () => {
            const item = flat[Number(btn.dataset.cidx)];
            this.closeModal();
            if (item && item.run) item.run();
          };
        });
      };
      inp.oninput = () => { activeIdx = 0; rebuild(); };
      inp.onkeydown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = (activeIdx + 1) % Math.max(1, flat.length); rebuild(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); activeIdx = (activeIdx - 1 + Math.max(1, flat.length)) % Math.max(1, flat.length); rebuild(); }
        else if (e.key === "Enter" && flat[activeIdx]) {
          e.preventDefault();
          const item = flat[activeIdx];
          this.closeModal();
          item.run && item.run();
        }
      };
      document.getElementById("mCloseFoot").onclick = () => this.closeModal();
      rebuild();
      setTimeout(() => inp.focus(), 20);
    },

    generateQuoteCard(quote, title, author) {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 600;
      const ctx = canvas.getContext("2d");
      const isDay = ["day", "dream", "elements", "city"].includes(normalizeThemeId(this.state.settings.theme));
      const acc = this.state.settings.accent || "#8b5cf6";
      const grad = ctx.createLinearGradient(0, 0, 1080, 600);
      if (isDay) { grad.addColorStop(0, "#f8fafc"); grad.addColorStop(1, "#e2e8f0"); }
      else { grad.addColorStop(0, "#141026"); grad.addColorStop(1, "#0b132b"); }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 600);
      ctx.strokeStyle = acc;
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, 1008, 528);
      ctx.fillStyle = acc;
      ctx.fillRect(36, 36, 12, 528);

      const isRtl = document.documentElement.dir === "rtl";
      ctx.direction = isRtl ? "rtl" : "ltr";
      ctx.textAlign = isRtl ? "right" : "left";
      const tx = isRtl ? 990 : 90;
      ctx.fillStyle = isDay ? "#0f172a" : "#f8fafc";
      ctx.font = "italic 34px Georgia, serif";
      const words = String(quote || "").slice(0, 460).split(/\s+/);
      let line = "";
      let y = 155;
      const maxW = 890;
      for (const w of words) {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW) {
          ctx.fillText(line, tx, y);
          line = w;
          y += 48;
          if (y > 420) break;
        } else line = test;
      }
      if (line && y <= 430) ctx.fillText(line, tx, y);

      ctx.font = "bold 24px 'Segoe UI', sans-serif";
      ctx.fillStyle = acc;
      ctx.fillText(String(title || "").slice(0, 60), tx, 490);
      ctx.font = "19px 'Segoe UI', sans-serif";
      ctx.fillStyle = isDay ? "#475569" : "#b4a9d6";
      ctx.fillText(String(author || "").slice(0, 60), tx, 524);
      ctx.textAlign = isRtl ? "left" : "right";
      ctx.font = "bold 16px 'Segoe UI', sans-serif";
      ctx.fillStyle = acc;
      ctx.fillText("STORM READER", isRtl ? 90 : 990, 524);

      this.ipc("save_quote_card", { data_url: canvas.toDataURL("image/png") });
    },

    renderQuotes(root) {
      const anns = this.state.annotations || [];
      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <h2 style="font-size:20px">${this.esc(this.t("nav_quotes"))}</h2>
        <button class="btn-3d btn-primary" id="btnExportMd" type="button">${this.esc(this.t("export_md"))}</button>
      </div>
      ${anns.length ? `<div class="group-grid">${anns
        .map((a) => {
          const b = this.state.books.find((x) => x.id === a.book_id);
          return `<div class="card quote-card hl-${this.esc(a.color || "yellow")}">
            <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted)">
              <strong>${this.esc(b ? b.title : a.book_id)}</strong>
              <button class="storm-sq-btn storm-sq-xs storm-sq-close" data-del-q="${a.id}" type="button" aria-label="${this.esc(this.t("delete"))}"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-orange)"/></svg></button>
            </div>
            ${a.quote_text ? `<div class="quote-text">"${this.esc(a.quote_text)}"</div>` : ""}
            ${a.note_text ? `<div class="quote-note">${this.esc(a.note_text)}</div>` : ""}
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--muted)">
              <span>${this.esc(a.chapter_title || `${this.t("reader_page")} ${a.page_number}`)}</span>
              ${a.quote_text ? `<button class="btn-3d btn-sm btn-ghost" style="height:24px;padding:0 8px;font-size:11px" data-card-q="${a.id}" type="button">${this.esc(this.t("hl_card"))}</button>` : ""}
            </div>
          </div>`;
        })
        .join("")}</div>` : `<div class="empty-state"><p>-</p></div>`}`;
      document.getElementById("btnExportMd").onclick = () => this.ipc("export_annotations", {});
      root.querySelectorAll("[data-del-q]").forEach((btn) => {
        btn.onclick = () => this.ipc("delete_annotation", { id: btn.dataset.delQ });
      });
      root.querySelectorAll("[data-card-q]").forEach((btn) => {
        btn.onclick = () => {
          const a = anns.find((x) => x.id === btn.dataset.cardQ);
          if (!a) return;
          const b = this.state.books.find((x) => x.id === a.book_id);
          this.generateQuoteCard(a.quote_text, b ? b.title : "", b ? (b.authors || []).join(", ") : "");
        };
      });
    },

    renderStats(root) {
      const st = this.state.stats || {};
      const log = st.daily_log || {};
      const goalMin = Math.max(1, this.state.settings.daily_goal_minutes || 30);
      const todayKey = localDateKey(new Date());
      const todayMin = Math.round(((log[todayKey] && log[todayKey].seconds) || 0) / 60);
      const goalPct = Math.min(100, Math.round((todayMin / goalMin) * 100));

      const days = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = localDateKey(d);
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

      const fmtCounts = {};
      const alive = (this.state.books || []).filter((b) => b.status !== "trash");
      for (const b of alive) fmtCounts[b.format] = (fmtCounts[b.format] || 0) + 1;
      const fmtArr = Object.entries(fmtCounts).sort((a, b) => b[1] - a[1]);
      const fmtMax = Math.max(1, ...fmtArr.map((x) => x[1]));

      const totalHrs = ((st.total_read_secs || 0) / 3600).toFixed(1);
      const r = 62, circ = 2 * Math.PI * r, dash = (goalPct / 100) * circ;

      root.innerHTML = `<div><h2 style="font-size:20px">${this.esc(this.t("stats_title"))}</h2><p style="color:var(--muted);font-size:12.5px">${this.esc(this.t("stats_sub"))}</p></div>
        <div class="stats-kpis">
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_today"))}</span><span class="kpi-val tabular">${todayMin} ${this.esc(this.t("min_short"))}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_streak"))}</span><span class="kpi-val tabular">${st.current_streak_days || 0} ${this.esc(this.t("days_short"))}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_best_streak"))}</span><span class="kpi-val tabular">${st.best_streak_days || 0} ${this.esc(this.t("days_short"))}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_total_time"))}</span><span class="kpi-val tabular">${totalHrs} ${this.esc(this.t("hr_short"))}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_pages"))}</span><span class="kpi-val tabular">${st.total_pages_read || 0}</span></div>
          <div class="card kpi-card"><span class="kpi-label">${this.esc(this.t("stats_finished"))}</span><span class="kpi-val tabular">${alive.filter((b) => b.status === "finished").length}</span></div>
        </div>
        <div class="stats-row">
          <div class="card" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">
            <strong>${this.esc(this.t("stats_goal"))} (${goalMin} ${this.esc(this.t("min_short"))})</strong>
            <svg width="160" height="160" viewBox="0 0 160 160" stroke="var(--ico-cyan)">
              <circle cx="80" cy="80" r="${r}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="12"/>
              <circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round"
                stroke-dasharray="${dash} ${circ}" transform="rotate(-90 80 80)"/>
              <text x="80" y="86" text-anchor="middle" fill="var(--text)" font-size="26" font-weight="900">${goalPct}%</text>
            </svg>
          </div>
          <div class="card">
            <strong style="display:block;margin-bottom:8px">${this.esc(this.t("stats_chart_14d"))}</strong>
            <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
              <path d="${areaD}" fill="var(--accent)" fill-opacity="0.18"/>
              <path d="${lineD}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
              ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#fff" stroke="var(--accent)" stroke-width="2"><title>${p.label}: ${p.mins} ${this.esc(this.t("min_short"))}</title></circle>
                <text x="${p.x}" y="${H - 8}" text-anchor="middle" fill="var(--muted)" font-size="9.5">${p.label}</text>`).join("")}
            </svg>
          </div>
        </div>
        <div class="card">
          <strong style="display:block;margin-bottom:12px">${this.esc(this.t("stats_formats"))}</strong>
          ${fmtArr.map(([fmt, cnt]) => `<div class="fmt-bar-row">
            <span class="fmt-bar-label">${fmt}</span>
            <div class="fmt-bar-track"><div class="fmt-bar-fill" style="width:${Math.round((cnt / fmtMax) * 100)}%"></div></div>
            <span class="tabular" style="width:32px;text-align:right">${cnt}</span>
          </div>`).join("") || `<span style="color:var(--muted)">-</span>`}
        </div>`;
    },

    renderVerifyHtml(report) {
      if (!report || !Array.isArray(report.items) || !report.items.length) return "";
      const headCls = report.all_verified ? "ok" : "warn";
      const labelFor = (f) => {
        const k = String(f || "").toLowerCase();
        if (k === "editor_content") return this.t("pub_verify_editor_content");
        if (k === "editor_images") return this.t("pub_verify_editor_images");
        if (k === "cover") return this.t("pub_meta_cover");
        if (k === "proof_choice") return this.t("pub_proof_value").split(":")[0];
        if (k === "annotation") return this.t("pub_meta_ann");
        if (k.startsWith("genres")) return this.t("pub_meta_genres_tags").replace(/\s*\([^)]*\)\s*/g, " ").trim().split(/\s+/)[0] + " (3)";
        if (k.startsWith("tags")) return this.t("field_tags").replace(/\s*\([^)]*\)\s*/g, " ").split(/[,/]/)[0].trim() + " (5)";
        if (k === "employees") return this.t("pub_employees_label");
        if (k === "age") return this.t("pub_age_label");
        if (k === "obscene_language") return this.t("pub_obscene_label");
        if (k === "lgbt_mark") return this.t("pub_lgbt_label");
        if (k === "audiobook" || k === "audiobook_type") return this.t("pub_audio_value").split(":")[0];
        return f;
      };
      const fmtVal = (v) => {
        const s = String(v || "").trim();
        if (s === "true") return this.t("pub_yes");
        if (s === "false") return this.t("pub_no");
        if (s === "OWNER_ARCHIVE") return this.t("pub_proof_value").split(":")[1] ? this.t("pub_proof_value").split(":")[1].trim() : s;
        if (s.includes("without_audiobook")) return this.t("pub_audio_value").split(":")[1] ? this.t("pub_audio_value").split(":")[1].trim() : s;
        if (s.endsWith(" chars")) return s.replace(" chars", " " + this.t("pub_chars"));
        return s;
      };
      return `<div class="pub-meta-box" style="margin-top:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>${this.esc(this.t("pub_verify_title"))}</strong>
          <span class="pub-chip ${headCls}">${this.esc(this.t(report.all_verified ? "pub_verify_ok" : "pub_verify_fail"))}</span>
        </div>
        <div class="pub-verify-list">${report.items.map((it) => {
          const isEd = it.field === "editor_content" || it.field === "editor_images" || it.field === "employees";
          const showSub = isEd || !it.ok;
          const sub = showSub ? `<span class="pub-verify-sub tabular">${this.esc(this.t("pub_verify_expected"))}: ${this.esc(fmtVal(it.expected))} | ${this.esc(this.t("pub_verify_actual"))}: ${this.esc(fmtVal(it.actual))}</span>` : "";
          return `<div class="pub-verify-item ${it.ok ? "ok" : "fail"}" title="${this.esc(fmtVal(it.expected))} -> ${this.esc(fmtVal(it.actual))}">
            <span style="min-width:0"><span>${this.esc(labelFor(it.field))}</span>${sub}</span>
            <span class="pub-verify-badge">${this.esc(it.ok ? this.t("pub_verify_ok") : this.t("pub_verify_fail"))}</span>
          </div>`;
        }).join("")}
        </div>
      </div>`;
    },

    SP_GENRE_PRESETS: [
      {
        label: "Детская фантастика; Детские приключения; Современная русская литература",
        items: [
          { id: 1130, name: "Детская фантастика" },
          { id: 1132, name: "Детские приключения" },
          { id: 1904, name: "Современная русская литература" },
        ],
      },
      {
        label: "Мистика; Ужасы; Современная русская литература",
        items: [
          { id: 1906, name: "Мистика" },
          { id: 1907, name: "Ужасы" },
          { id: 1904, name: "Современная русская литература" },
        ],
      },
      {
        label: "Боевое фэнтези; Героическое фэнтези; Современная русская литература",
        items: [
          { id: 1920, name: "Боевое фэнтези" },
          { id: 1921, name: "Героическое фэнтези" },
          { id: 1904, name: "Современная русская литература" },
        ],
      },
      {
        label: "Мистика; Ужасы; Космическая фантастика",
        items: [
          { id: 1906, name: "Мистика" },
          { id: 1907, name: "Ужасы" },
          { id: 1913, name: "Космическая фантастика" },
        ],
      },
    ],

    SP_TAG_PRESETS: [
      {
        label: "Детская дружба; Детская литература; Дружба и верность; Приключенческая фантастика",
        items: [
          { id: 8303, name: "Детская дружба" },
          { id: 11384, name: "Детская литература" },
          { id: 16908, name: "Дружба и верность" },
          { id: 17959, name: "Приключенческая фантастика" },
        ],
      },
      {
        label: "Хоррор; Классика ужасов; Страшилки и ужастики; Мистический триллер",
        items: [
          { id: 8752, name: "Хоррор" },
          { id: 15533, name: "Классика ужасов" },
          { id: 14026, name: "Страшилки и ужастики" },
          { id: 9439, name: "Мистический триллер" },
        ],
      },
      {
        label: "Магическое фэнтези; Фантастические рассказы",
        items: [
          { id: 10928, name: "Магическое фэнтези" },
          { id: 11535, name: "Фантастические рассказы" },
        ],
      },
      {
        label: "Хоррор; Фантастический боевик; Страшилки и ужастики; Мистический триллер; Классика ужасов",
        items: [
          { id: 8752, name: "Хоррор" },
          { id: 12108, name: "Фантастический боевик" },
          { id: 14026, name: "Страшилки и ужастики" },
          { id: 9439, name: "Мистический триллер" },
          { id: 15533, name: "Классика ужасов" },
        ],
      },
    ],

    initMetaEdits(meta, preserveFromServer = false) {
      if (!meta) return;
      const gids = (preserveFromServer && Array.isArray(meta.genres))
        ? meta.genres.map((g) => ({ id: Number(g.id), name: g.name || String(g.id) })).slice(0, 3)
        : [];
      const tags = (preserveFromServer && Array.isArray(meta.tags))
        ? meta.tags.map((x) => ({ id: Number(x.id || 0), name: String(x.name || x) })).slice(0, 5)
        : [];
      this.pub.metaEdits = {
        annotation: String(meta.annotation || ""),
        genres: gids,
        tags: tags,
        age: Number(meta.age ?? 12),
        obscene_language: Boolean(meta.obscene_language),
        lgbt_mark: Boolean(meta.lgbt_mark),
      };
    },

    async ensureSelfPubCatalogs() {
      if (!this.pub.genreCatalog || !this.pub.genreCatalog.length) {
        try {
          const r = await fetch("/api/selfpub/genres");
          if (r.ok) {
            this.pub.genreCatalog = await r.json();
            if (this.nav === "publish") this.renderAutoMetaPanel();
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      if (!this.pub.tagPool || !this.pub.tagPool.length) {
        this.fetchSelfPubTags("");
      }
    },

    async fetchSelfPubTags(query) {
      const gids = (this.pub.metaEdits && this.pub.metaEdits.genres || []).map((g) => g.id).filter(Boolean).join(",");
      try {
        const r = await fetch(`/api/selfpub/tags?q=${encodeURIComponent(query || "")}&genres=${encodeURIComponent(gids)}`);
        if (r.ok) {
          this.pub.tagPool = await r.json();
          const listEl = document.getElementById("spTagDropdown");
          if (listEl) listEl.innerHTML = this.buildTagDropdownRows();
        }
      } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    },

    buildGenreDropdownRows() {
      const ed = this.pub.metaEdits;
      if (!ed) return "";
      const selIds = new Set(ed.genres.map((g) => g.id));
      const full = selIds.size >= 3;
      const q = (this.pub.genreSearch || "").trim().toLowerCase().replace(/фэнтэзи/g, "фэнтези");
      const cat = this.pub.genreCatalog || [];
      const matches = cat.filter((g) => !q || g.name.toLowerCase().includes(q) || (g.cat || "").toLowerCase().includes(q)).slice(0, 80);
      if (!matches.length) return `<div style="padding:8px;font-size:11.6px;color:var(--muted)">${this.esc(this.t("cmd_empty"))}</div>`;
      return matches.map((g) => {
        const on = selIds.has(g.id);
        const dis = !on && full;
        return `<div class="sp-opt-row ${dis ? "disabled" : ""}" data-sp-gid="${g.id}" data-sp-gname="${this.esc(g.name)}">
          <input type="checkbox" ${on ? "checked" : ""} ${dis ? "disabled" : ""} tabindex="-1"/>
          <span>${this.esc(g.name)}</span>
          ${g.cat ? `<span class="sp-opt-cat">${this.esc(g.cat)}</span>` : ""}
        </div>`;
      }).join("");
    },

    buildTagDropdownRows() {
      const ed = this.pub.metaEdits;
      if (!ed) return "";
      const selNames = new Set(ed.tags.map((t) => t.name.toLowerCase()));
      const full = selNames.size >= 5;
      const q = (this.pub.tagSearch || "").trim().toLowerCase().replace(/фэнтэзи/g, "фэнтези");
      const pool = this.pub.tagPool || [];
      const matches = pool.filter((t) => !q || t.name.toLowerCase().includes(q)).slice(0, 80);
      if (!matches.length) return `<div style="padding:8px;font-size:11.6px;color:var(--muted)">${this.esc(this.t("cmd_empty"))}</div>`;
      return matches.map((t) => {
        const on = selNames.has(t.name.toLowerCase());
        const dis = !on && full;
        return `<div class="sp-opt-row ${dis ? "disabled" : ""}" data-sp-tid="${t.id || 0}" data-sp-tname="${this.esc(t.name)}">
          <input type="checkbox" ${on ? "checked" : ""} ${dis ? "disabled" : ""} tabindex="-1"/>
          <span>${this.esc(t.name)}</span>
        </div>`;
      }).join("");
    },

    renderAutoMetaPanel() {
      const wrap = document.getElementById("spAutoMetaWrap");
      if (wrap) {
        wrap.innerHTML = this.renderAutoMetaHtml(this.pub.autoMeta);
        this.bindAutoMetaEvents(wrap);
        if (window.stormSyncAllSelects) window.stormSyncAllSelects(wrap);
      }
    },

    buildEffectivePubOpts() {
      const opts = Object.assign({}, this.pub.opts, { selected_chapters: this.pub.selectedChapters });
      const ed = this.pub.metaEdits;
      if (ed) {
        if (ed.annotation && ed.annotation.trim().length >= 70) opts.override_annotation = ed.annotation.trim();
        opts.override_genres = Array.isArray(ed.genres) ? ed.genres.slice(0, 3).map((g) => Number(g.id)).filter((n) => n > 0) : [];
        const selTags = Array.isArray(ed.tags) ? ed.tags.slice(0, 5) : [];
        opts.override_tag_names = selTags.map((t) => t.name);
        if (selTags.length > 0) {
          const validIds = selTags.map((t) => Number(t.id || 0)).filter((n) => n > 0);
          if (validIds.length === selTags.length) opts.override_tags = validIds;
        }
        opts.override_obscene = Boolean(ed.obscene_language);
        opts.override_lgbt = Boolean(ed.lgbt_mark);
        opts.override_age = (ed.obscene_language || ed.lgbt_mark) ? 18 : Number(ed.age ?? 12);
      }
      return opts;
    },

    renderAutoMetaHtml(meta) {
      if (!meta) return "";
      if (!this.pub.metaEdits) this.initMetaEdits(meta);
      const ed = this.pub.metaEdits;
      const annLen = (ed.annotation || "").trim().length;
      const annOk = annLen >= 70 && annLen <= 1000;
      const ageLocked = Boolean(ed.obscene_language || ed.lgbt_mark);
      const effAge = ageLocked ? 18 : Number(ed.age ?? 12);
      const curGids = ed.genres.map((g) => Number(g.id)).join(",");
      const activeGenrePresetIdx = this.SP_GENRE_PRESETS.findIndex((p) => p.items.map((x) => x.id).join(",") === curGids);
      const curTnames = ed.tags.map((t) => String(t.name || "").toLowerCase()).join("|");
      const activeTagPresetIdx = this.SP_TAG_PRESETS.findIndex((p) => p.items.map((x) => x.name.toLowerCase()).join("|") === curTnames);
      return `<section class="card" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>${this.esc(this.t("pub_meta_title"))}</strong>
          <div class="pub-chip-row">
            <span class="pub-chip ${meta.cover_available ? "ok" : "warn"}">${this.esc(this.t("pub_meta_cover"))}: ${this.esc(this.t(meta.cover_available ? "pub_cover_ready" : "pub_cover_missing"))}</span>
            <span class="pub-chip ok">${this.esc(this.t("pub_proof_value"))}</span>
            <span class="pub-chip ok">${this.esc(this.t("pub_audio_value"))}</span>
          </div>
        </div>
        <div class="pub-meta-grid">
          <div class="pub-meta-box pub-ann-box">
            <div class="sp-picker-head">
              <strong style="font-size:12px;color:var(--text)">${this.esc(this.t("pub_meta_ann"))}</strong>
              <span class="tabular" id="spAnnCount" style="color:${annOk ? "var(--ok-color)" : "var(--err-color)"}">${annLen} / 1000</span>
            </div>
            <textarea class="storm-textarea pub-ann-textarea" id="spAnnEdit">${this.esc(ed.annotation)}</textarea>
          </div>
          <div class="pub-meta-box">
            <div class="sp-picker">
              <div class="sp-picker-head">
                <strong style="font-size:12px;color:var(--text)">${this.esc(this.t("pub_genres_label"))}</strong>
                <span class="tabular">${ed.genres.length} / 3</span>
              </div>
              <select class="storm-select sp-preset-select" id="spGenrePresetSel" data-ss-wide="1" data-ss-title="${this.esc(this.t("pub_genres_label"))}">
                <option value="" ${activeGenrePresetIdx < 0 ? "selected" : ""}>${this.esc(this.t("pub_genre_preset_ph"))}</option>
                ${this.SP_GENRE_PRESETS.map((p, i) => `<option value="${i}" ${activeGenrePresetIdx === i ? "selected" : ""}>${this.esc(p.label)}</option>`).join("")}
              </select>
              <div class="sp-chip-list">${ed.genres.map((g) => `<span class="sp-sel-chip">${this.esc(g.name)} <button type="button" data-rm-gid="${g.id}">x</button></span>`).join("")}</div>
              <input class="storm-input" id="spGenreSearch" style="height:30px;font-size:12px" value="${this.esc(this.pub.genreSearch)}" placeholder="${this.esc(this.t("pub_search_genres"))}"/>
              ${this.pub.genreOpen ? `<div class="sp-dropdown-panel" id="spGenreDropdown">${this.buildGenreDropdownRows()}</div>` : ""}
            </div>
            <div class="sp-picker" style="margin-top:6px">
              <div class="sp-picker-head">
                <strong style="font-size:12px;color:var(--text)">${this.esc(this.t("pub_tags_label"))}</strong>
                <span class="tabular">${ed.tags.length} / 5</span>
              </div>
              <select class="storm-select sp-preset-select" id="spTagPresetSel" data-ss-wide="1" data-ss-title="${this.esc(this.t("pub_tags_label"))}">
                <option value="" ${activeTagPresetIdx < 0 ? "selected" : ""}>${this.esc(this.t("pub_tag_preset_ph"))}</option>
                ${this.SP_TAG_PRESETS.map((p, i) => `<option value="${i}" ${activeTagPresetIdx === i ? "selected" : ""}>${this.esc(p.label)}</option>`).join("")}
              </select>
              <div class="sp-chip-list">${ed.tags.map((tg, i) => `<span class="sp-sel-chip tag">${this.esc(tg.name)} <button type="button" data-rm-tidx="${i}">x</button></span>`).join("")}</div>
              <input class="storm-input" id="spTagSearch" style="height:30px;font-size:12px" value="${this.esc(this.pub.tagSearch)}" placeholder="${this.esc(this.t("pub_search_tags"))}"/>
              ${this.pub.tagOpen ? `<div class="sp-dropdown-panel" id="spTagDropdown">${this.buildTagDropdownRows()}</div>` : ""}
            </div>
          </div>
          <div class="pub-meta-box">
            <strong style="font-size:12px">${this.esc(this.t("pub_meta_ratings"))}</strong>
            <div class="field-block">
              <label>${this.esc(this.t("pub_age_label"))}</label>
              <select class="storm-select" id="spAgeSel" style="height:32px" ${ageLocked ? "disabled" : ""}>
                ${[0, 6, 12, 16, 18].map((a) => `<option value="${a}" ${effAge === a ? "selected" : ""}>${a}+</option>`).join("")}
              </select>
            </div>
            <div class="field-block">
              <label>${this.esc(this.t("pub_obscene_label"))}</label>
              <select class="storm-select" id="spObsceneSel" style="height:32px">
                <option value="0" ${!ed.obscene_language ? "selected" : ""}>${this.esc(this.t("pub_no"))}</option>
                <option value="1" ${ed.obscene_language ? "selected" : ""}>${this.esc(this.t("pub_yes"))}</option>
              </select>
            </div>
            <div class="field-block">
              <label>${this.esc(this.t("pub_lgbt_label"))}</label>
              <select class="storm-select" id="spLgbtSel" style="height:32px">
                <option value="0" ${!ed.lgbt_mark ? "selected" : ""}>${this.esc(this.t("pub_no"))}</option>
                <option value="1" ${ed.lgbt_mark ? "selected" : ""}>${this.esc(this.t("pub_yes"))}</option>
              </select>
            </div>
          </div>
        </div>
      </section>`;
    },

    bindAutoMetaEvents(scope) {
      if (!scope || !this.pub.metaEdits) return;
      const ed = this.pub.metaEdits;
      const annEl = scope.querySelector("#spAnnEdit");
      if (annEl) {
        const autoSizeAnn = (el) => {
          if (!el) return;
          el.style.height = "auto";
          el.style.height = Math.min(640, Math.max(290, el.scrollHeight + 10)) + "px";
        };
        requestAnimationFrame(() => autoSizeAnn(annEl));
        annEl.oninput = (e) => {
          ed.annotation = e.target.value;
          autoSizeAnn(annEl);
          const cnt = scope.querySelector("#spAnnCount");
          if (cnt) {
            const len = ed.annotation.trim().length;
            cnt.textContent = `${len} / 1000`;
            cnt.style.color = (len >= 70 && len <= 1000) ? "var(--ok-color)" : "var(--err-color)";
          }
        };
      }
      const ageEl = scope.querySelector("#spAgeSel");
      if (ageEl) ageEl.onchange = (e) => { ed.age = Number(e.target.value); };
      const obsEl = scope.querySelector("#spObsceneSel");
      if (obsEl) obsEl.onchange = (e) => {
        ed.obscene_language = e.target.value === "1";
        if (ed.obscene_language) ed.age = 18;
        this.renderAutoMetaPanel();
      };
      const lgbtEl = scope.querySelector("#spLgbtSel");
      if (lgbtEl) lgbtEl.onchange = (e) => {
        ed.lgbt_mark = e.target.value === "1";
        if (ed.lgbt_mark) ed.age = 18;
        this.renderAutoMetaPanel();
      };
      const gpEl = scope.querySelector("#spGenrePresetSel");
      if (gpEl) gpEl.onchange = (e) => {
        const val = e.target.value;
        if (val === "") {
          ed.genres = [];
        } else {
          const preset = this.SP_GENRE_PRESETS[Number(val)];
          ed.genres = preset ? preset.items.map((x) => ({ ...x })) : [];
        }
        this.pub.genreOpen = false;
        this.renderAutoMetaPanel();
        this.fetchSelfPubTags(this.pub.tagSearch);
      };
      const tpEl = scope.querySelector("#spTagPresetSel");
      if (tpEl) tpEl.onchange = (e) => {
        const val = e.target.value;
        if (val === "") {
          ed.tags = [];
        } else {
          const preset = this.SP_TAG_PRESETS[Number(val)];
          ed.tags = preset ? preset.items.map((x) => ({ ...x })) : [];
        }
        this.pub.tagOpen = false;
        this.renderAutoMetaPanel();
      };
      scope.querySelectorAll("[data-rm-gid]").forEach((btn) => {
        btn.onclick = () => {
          const gid = Number(btn.dataset.rmGid);
          ed.genres = ed.genres.filter((g) => g.id !== gid);
          this.renderAutoMetaPanel();
        };
      });
      scope.querySelectorAll("[data-rm-tidx]").forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.rmTidx);
          ed.tags = ed.tags.filter((_, i) => i !== idx);
          this.renderAutoMetaPanel();
        };
      });
      const gsInp = scope.querySelector("#spGenreSearch");
      if (gsInp) {
        gsInp.onfocus = () => {
          if (!this.pub.genreOpen) {
            this.pub.genreOpen = true;
            this.ensureSelfPubCatalogs();
            this.renderAutoMetaPanel();
            const n = document.getElementById("spGenreSearch");
            if (n) n.focus();
          }
        };
        gsInp.oninput = (e) => {
          this.pub.genreSearch = e.target.value;
          this.pub.genreOpen = true;
          let panel = document.getElementById("spGenreDropdown");
          if (!panel) {
            this.renderAutoMetaPanel();
            const n = document.getElementById("spGenreSearch");
            if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
            return;
          }
          panel.innerHTML = this.buildGenreDropdownRows();
          this.bindGenreRows(panel);
        };
      }
      const gPanel = scope.querySelector("#spGenreDropdown");
      if (gPanel) this.bindGenreRows(gPanel);

      const tsInp = scope.querySelector("#spTagSearch");
      if (tsInp) {
        tsInp.onfocus = () => {
          if (!this.pub.tagOpen) {
            this.pub.tagOpen = true;
            this.fetchSelfPubTags(this.pub.tagSearch);
            this.renderAutoMetaPanel();
            const n = document.getElementById("spTagSearch");
            if (n) n.focus();
          }
        };
        tsInp.oninput = (e) => {
          this.pub.tagSearch = e.target.value;
          this.pub.tagOpen = true;
          clearTimeout(this._tagSearchTimer);
          this._tagSearchTimer = setTimeout(() => {
            this.fetchSelfPubTags(this.pub.tagSearch).then(() => {
              const p = document.getElementById("spTagDropdown");
              if (p) this.bindTagRows(p);
            });
          }, 220);
          let panel = document.getElementById("spTagDropdown");
          if (panel) {
            panel.innerHTML = this.buildTagDropdownRows();
            this.bindTagRows(panel);
          } else {
            this.renderAutoMetaPanel();
            const n = document.getElementById("spTagSearch");
            if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
          }
        };
      }
      const tPanel = scope.querySelector("#spTagDropdown");
      if (tPanel) this.bindTagRows(tPanel);
    },

    bindGenreRows(panel) {
      const ed = this.pub.metaEdits;
      panel.querySelectorAll("[data-sp-gid]").forEach((row) => {
        row.onclick = () => {
          const gid = Number(row.dataset.spGid);
          const name = row.dataset.spGname;
          const exists = ed.genres.some((g) => g.id === gid);
          if (exists) {
            ed.genres = ed.genres.filter((g) => g.id !== gid);
          } else if (ed.genres.length < 3) {
            ed.genres = ed.genres.concat([{ id: gid, name }]);
          } else {
            window.__stormToast && window.__stormToast("info", this.t("pub_max_genres"));
            return;
          }
          this.renderAutoMetaPanel();
          this.fetchSelfPubTags(this.pub.tagSearch);
        };
      });
    },

    bindTagRows(panel) {
      const ed = this.pub.metaEdits;
      panel.querySelectorAll("[data-sp-tname]").forEach((row) => {
        row.onclick = () => {
          const tid = Number(row.dataset.spTid || 0);
          const name = row.dataset.spTname;
          const exists = ed.tags.some((t) => t.name.toLowerCase() === name.toLowerCase());
          if (exists) {
            ed.tags = ed.tags.filter((t) => t.name.toLowerCase() !== name.toLowerCase());
          } else if (ed.tags.length < 5) {
            ed.tags = ed.tags.concat([{ id: tid, name }]);
          } else {
            window.__stormToast && window.__stormToast("info", this.t("pub_max_tags"));
            return;
          }
          this.renderAutoMetaPanel();
        };
      });
    },

    getActiveTargetLock(parsedId) {
      const st = this.pub.targetStatus;
      if (st && parsedId && String(st.book_id) === String(parsedId) && st.can_edit === false && st.lock_reason !== "importing") {
        return st;
      }
      return null;
    },

    getSelfPubTitleComparison(parsedId) {
      if (!parsedId || !this.pub.bookId) return { localTitle: "", remoteTitle: "", mismatch: false, matched: false };
      const localBook = (this.state.books || []).find((b) => b.id === this.pub.bookId);
      const localTitle = String((localBook && localBook.title) || "").trim();
      let remoteTitle = "";
      if (this.pub.targetStatus && String(this.pub.targetStatus.book_id) === String(parsedId) && this.pub.targetStatus.title) {
        remoteTitle = String(this.pub.targetStatus.title).trim();
      } else {
        const rb = (this.pub.remoteBooks || []).find((r) => String(r.id) === String(parsedId));
        if (rb && rb.name) remoteTitle = String(rb.name).trim();
      }
      if (!localTitle || !remoteTitle) return { localTitle, remoteTitle, mismatch: false, matched: false };
      const nl = normalizeBookTitle(localTitle);
      const nr = normalizeBookTitle(remoteTitle);
      const mismatch = Boolean(nl && nr && nl !== nr);
      return { localTitle, remoteTitle, mismatch, matched: Boolean(nl && nr && nl === nr) };
    },

    renderTitleMismatchHtml(parsedId) {
      const cmp = this.getSelfPubTitleComparison(parsedId);
      if (cmp.mismatch) {
        return `<div class="pub-mismatch-warn" id="spTitleMismatchWarn" role="alert">
          <strong>${this.esc(this.t("pub_mismatch_title"))}</strong>
          <div class="pub-mismatch-row">
            <span><span class="hv-field-label">${this.esc(this.t("pub_mismatch_local"))}:</span> ${this.esc(cmp.localTitle)}</span>
            <span><span class="hv-field-label">${this.esc(this.t("pub_mismatch_remote"))}:</span> ${this.esc(cmp.remoteTitle)}</span>
          </div>
          <span>${this.esc(this.t("pub_mismatch_desc"))}</span>
        </div>`;
      }
      if (cmp.matched) {
        return `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="pub-match-badge">${this.esc(this.t("pub_match_title_badge"))}</span><span style="font-size:11.6px;color:var(--muted)">${this.esc(cmp.remoteTitle)}</span></div>`;
      }
      return "";
    },

    renderTargetStatusHtml(parsedId) {
      if (!parsedId) return "";
      const parts = [];
      const st = this.pub.targetStatus;
      const isImporting = Boolean(st && String(st.book_id) === String(parsedId) && st.lock_reason === "importing");
      const lock = this.getActiveTargetLock(parsedId);
      if (lock) {
        const msgKey = lock.lock_reason === "postmoderation"
          ? "pub_status_postmod"
          : (lock.lock_reason === "moderation" ? "pub_status_mod" : "pub_status_locked");
        parts.push(`<div class="pub-status-banner warn">${this.esc(this.t(msgKey))}</div>`);
      } else if (isImporting) {
        parts.push(`<div class="pub-status-banner info">${this.esc(this.t("sp_stage_wait_ready"))}</div>`);
      } else if (this.pub.targetStatusLoading) {
        parts.push(`<div class="pub-status-banner info">${this.esc(this.t("pub_status_checking"))}</div>`);
      }
      const mm = this.renderTitleMismatchHtml(parsedId);
      if (mm) parts.push(mm);
      return parts.join("");
    },

    requestSelfPubBookStatus(bookId, cachedRow = null) {
      const bid = Number(bookId || 0);
      if (!bid) {
        this.pub.targetStatus = null;
        this.pub.targetStatusLoading = false;
        return;
      }
      if (cachedRow) {
        const locked = Boolean(cachedRow.is_on_postmoderation || cachedRow.can_edit === false || cachedRow.state === "moderation" || cachedRow.ebook_status === "in_progress");
        const reason = cachedRow.is_on_postmoderation
          ? "postmoderation"
          : ((cachedRow.state === "moderation" || cachedRow.ebook_status === "in_progress") ? "moderation" : (locked ? "locked" : null));
        this.pub.targetStatus = {
          book_id: bid,
          title: cachedRow.name || "",
          book_status: cachedRow.ebook_status || "",
          is_published: Boolean(cachedRow.is_published),
          is_on_postmoderation: Boolean(cachedRow.is_on_postmoderation),
          can_edit: !locked,
          lock_reason: reason,
        };
      } else if (!this.pub.targetStatus || Number(this.pub.targetStatus.book_id) !== bid) {
        this.pub.targetStatus = null;
      }
      if (this.state.selfpub && this.state.selfpub.authenticated) {
        this.pub.targetStatusLoading = true;
        this.ipc("selfpub_book_status", { book_id: bid });
      } else {
        this.pub.targetStatusLoading = false;
      }
    },

    updatePubTargetUi() {
      const sp = this.state.selfpub || { authenticated: false };
      const pid = this.parseSelfPubId(this.pub.editorUrl);
      const lock = this.getActiveTargetLock(pid);
      const busy = this.pub.pushing || this.pub.metaSyncing || this.pub.creating;
      const box = document.getElementById("pubTargetStatusBox");
      if (box) box.innerHTML = this.renderTargetStatusHtml(pid);
      const notice = document.getElementById("pubStep3LockNotice");
      if (notice) {
        const mmOnly = (!lock && this.getSelfPubTitleComparison(pid).mismatch) ? this.renderTitleMismatchHtml(pid) : "";
        notice.innerHTML = mmOnly;
      }
      const hasTarget = Boolean(pid);
      const canRun = !busy && sp.authenticated && hasTarget && Boolean(this.pub.bookId) && !lock;
      const canPublish = !busy && sp.authenticated && hasTarget && !lock;
      const createBtn = document.getElementById("btnPubCreateNew");
      const pushBtn = document.getElementById("btnPubPush");
      const syncBtn = document.getElementById("btnPubSyncMeta");
      const openEdBtn = document.getElementById("btnPubOpenEditor");
      const openMasterBtn = document.getElementById("btnPubOpenMaster");
      const quickPubBtn = document.getElementById("btnPubQuickPublish");
      if (createBtn) createBtn.disabled = busy || !sp.authenticated;
      if (pushBtn) pushBtn.disabled = !canRun;
      if (syncBtn) syncBtn.disabled = !canRun;
      if (openEdBtn) openEdBtn.disabled = !hasTarget;
      if (openMasterBtn) openMasterBtn.disabled = !hasTarget;
      if (quickPubBtn) quickPubBtn.disabled = !canPublish;
    },

    renderPublish(root) {
      const sp = this.state.selfpub || { authenticated: false };
      const books = (this.state.books || []).filter((b) => b.status !== "trash");
      if (!this.pub.bookId && books.length) this.pub.bookId = books[0].id;
      const pv = this.pub.preview;
      const parsedId = this.parseSelfPubId(this.pub.editorUrl);
      const targetLock = this.getActiveTargetLock(parsedId);
      const o = this.pub.opts;
      const busy = this.pub.pushing || this.pub.metaSyncing || this.pub.creating;

      root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px">
          <div>
            <h2 style="font-size:21px">${this.esc(this.t("pub_title"))}</h2>
            <p style="color:var(--muted);font-size:12.5px;margin-top:2px">${this.esc(this.t("pub_sub"))}</p>
          </div>
          <span class="pub-status-badge ${sp.authenticated ? "ok" : ""}">
            ${sp.authenticated ? `${this.esc(this.t("pub_connected"))}: ${this.esc(sp.author_name || sp.email)}` : this.esc(this.t("pub_disconnected"))}
          </span>
        </div>

        <!-- Auth Card -->
        <section class="card" style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <strong>${this.esc(this.t("pub_auth_title"))}</strong>
            <div style="display:flex;gap:6px">
              <button class="btn-3d btn-sm btn-ghost" id="btnPubOpenSite" type="button">${this.esc(this.t("pub_open_site_login"))}</button>
              ${sp.authenticated ? `<button class="btn-3d btn-sm btn-danger" id="btnPubLogout" type="button">${this.esc(this.t("pub_logout_btn"))}</button>` : ""}
            </div>
          </div>
          ${sp.authenticated ? `<div style="font-size:12px;color:var(--muted)">${this.esc(sp.email)} - ${this.esc(this.t("pub_security_note"))}</div>` : `
            <div class="form-grid-2">
              <input class="storm-input" id="pubEmail" type="email" placeholder="${this.esc(this.t("pub_email_ph"))}"/>
              <input class="storm-input" id="pubPass" type="password" placeholder="${this.esc(this.t("pub_pass_ph"))}"/>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <button class="btn-3d btn-primary btn-sm pub-auth-btn" id="btnPubLogin" type="button">${this.esc(this.t("pub_login_btn"))}</button>
              <button class="btn-3d btn-ghost btn-sm" id="btnToggleCookie" type="button">${this.esc(this.t("pub_cookie_toggle"))}</button>
              <span style="font-size:11.2px;color:var(--muted)">${this.esc(this.t("pub_security_note"))}</span>
            </div>
            ${this.pub.showCookieBox ? `<div style="display:flex;gap:8px;align-items:center">
              <input class="storm-input" id="pubCookieInp" style="flex:1;font-family:var(--mono-family);font-size:11.5px" placeholder="${this.esc(this.t("pub_cookie_ph"))}"/>
              <button class="btn-3d btn-sm btn-emerald" id="btnPubCookieApply" type="button">${this.esc(this.t("pub_cookie_btn"))}</button>
            </div>` : ""}
          `}
        </section>

        <div class="pub-grid">
          <!-- Step 1: Select Local Book -->
          <section class="card" style="display:flex;flex-direction:column;gap:10px">
            <strong>${this.esc(this.t("pub_step_book"))}</strong>
            <select class="storm-select" id="pubBookSelect" data-ss-wide="1" data-ss-searchable="1" data-ss-title="${this.esc(this.t("pub_step_book"))}">
              <option value="">${this.esc(this.t("pub_select_book"))}...</option>
              ${books.slice().sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), this.lang(), { sensitivity: "base", numeric: true })).map((b) => `<option value="${b.id}" ${b.id === this.pub.bookId ? "selected" : ""}>[${b.format.toUpperCase()}] ${this.esc(b.title)}</option>`).join("")}
            </select>
            ${pv ? `<div style="font-size:12px;color:var(--muted)">
              ${this.esc(this.t("pub_preview_title"))}: <strong style="color:var(--text)">${pv.total_chapters}</strong> ${this.esc(this.t("pub_chapters"))},
              <strong style="color:var(--text)">${pv.total_paragraphs}</strong> ${this.esc(this.t("pub_paragraphs"))},
              <strong style="color:var(--text)">${pv.total_images}</strong> ${this.esc(this.t("pub_images"))},
              <strong style="color:var(--text)">${pv.total_chars.toLocaleString()}</strong> ${this.esc(this.t("pub_chars"))}
            </div>
            ${pv.warnings && pv.warnings.length ? `<div class="pub-warn">${pv.warnings.map((w) => this.esc(w)).join("<br/>")}</div>` : ""}
            <div class="pub-ch-list">${pv.chapters.map((ch) => {
              const kind = ch.is_cover ? "cover" : (ch.is_annotation ? "annotation" : "body");
              const checked = ch.is_cover
                ? (o.sync_cover !== false)
                : (ch.is_annotation
                  ? (o.sync_annotation !== false)
                  : (this.pub.selectedChapters
                    ? this.pub.selectedChapters.includes(ch.index)
                    : !(o.skip_cover_and_titlepage && ch.skipped_by_default)));
              const label = ch.is_cover
                ? this.t("pub_meta_cover")
                : (ch.is_annotation ? this.t("pub_meta_ann") : ch.title);
              const metaText = (ch.is_cover || ch.is_annotation)
                ? this.t("pub_card_only")
                : `${ch.paragraphs} ${this.t("pub_p_short")} / ${ch.images} ${this.t("pub_img_short")}`;
              const itemTip = ch.is_cover
                ? this.t("pub_opt_sync_cover")
                : (ch.is_annotation ? this.t("pub_opt_sync_ann") : ch.title);
              return `<div class="pub-ch-item" title="${this.esc(itemTip)}">
                <input type="checkbox" id="pubCh_${ch.index}" data-pub-ch="${ch.index}" data-pub-ch-kind="${kind}" ${checked ? "checked" : ""}/>
                <label for="pubCh_${ch.index}">${this.esc(label)}</label>
                <span class="pub-ch-meta tabular">${this.esc(metaText)}</span>
              </div>`;
            }).join("")}</div>` : `<button class="btn-3d btn-sm btn-ghost" id="btnPubLoadPreview" type="button">${this.esc(this.t("pub_preview_title"))}</button>`}
          </section>

          <!-- Step 2: Target SelfPub Editor -->
          <section class="card" style="display:flex;flex-direction:column;gap:10px">
            <strong>${this.esc(this.t("pub_step_target"))}</strong>
            <input class="storm-input" id="pubEditorUrl" value="${this.esc(this.pub.editorUrl)}" placeholder="${this.esc(this.t("pub_url_ph"))}"/>
            <div id="pubParseHint" style="font-size:11.8px;color:${parsedId ? "var(--ok-color)" : "var(--muted)"}">
              ${parsedId ? `${this.esc(this.t("pub_parse_ok"))}: <strong>${parsedId}</strong>` : this.esc(this.t("pub_url_ph"))}
            </div>
            <div id="pubTargetStatusBox">${this.renderTargetStatusHtml(parsedId)}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              <select class="storm-select" id="pubRemoteState" style="height:30px">
                <option value="unpublished" ${this.pub.remoteState === "unpublished" ? "selected" : ""}>${this.esc(this.t("pub_state_unpub"))}</option>
                <option value="moderation" ${this.pub.remoteState === "moderation" ? "selected" : ""}>${this.esc(this.t("pub_state_mod"))}</option>
                <option value="published" ${this.pub.remoteState === "published" ? "selected" : ""}>${this.esc(this.t("pub_state_pub"))}</option>
              </select>
              <button class="btn-3d btn-sm btn-ghost" id="btnPubLoadRemote" type="button" ${sp.authenticated ? "" : "disabled"}>${this.esc(this.t("pub_load_books"))}</button>
              <button class="btn-3d btn-sm btn-emerald" id="btnPubCreateNew" type="button" ${busy || !sp.authenticated ? "disabled" : ""}>+ ${this.esc(this.t("pub_create_new"))}</button>
            </div>
            ${this.pub.creating ? `<div class="pub-status-banner info" id="pubCreatingBanner">${this.esc(this.t("sp_creating_book"))}</div>` : ""}
            <div class="pub-remote-search-row">
              <div class="pub-remote-search-box">
                <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>
                <input class="storm-input pub-remote-search-inp" id="pubRemoteSearch" type="search" value="${this.esc(this.pub.remoteSearch || "")}" placeholder="${this.esc(this.t("pub_remote_search_ph"))}"/>
              </div>
              <span class="pub-remote-count tabular" id="pubRemoteCount">${this.getFilteredRemoteBooks().length} / ${(this.pub.remoteBooks || []).length}</span>
            </div>
            <div class="pub-remote-list" id="pubRemoteList">${this.renderRemoteBooksHtml()}</div>
          </section>
        </div>

        <div id="spAutoMetaWrap">${this.renderAutoMetaHtml(this.pub.autoMeta)}</div>

        <!-- Step 3: Options & Execute (deduplicated: Cover & Annotation controlled in Step 1 list) -->
        <section class="card" style="display:flex;flex-direction:column;gap:12px">
          <strong>${this.esc(this.t("pub_step_opts"))}</strong>
          <div class="pub-check-grid">
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_skip_fm"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_skip_fm_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optSkipFm" ${o.skip_cover_and_titlepage ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_images"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_images_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optImages" ${o.include_images ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_footnotes"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_footnotes_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optFootnotes" ${o.include_footnotes ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_hyphens"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_hyphens_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optHyphens" ${o.normalize_hyphens ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_title"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_title_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optTitle" ${o.update_title_block ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_sync_gt"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_sync_gt_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optSyncGt" ${o.sync_genres_tags !== false ? "checked" : ""}/></label>
            <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("pub_opt_sync_flags"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("pub_opt_sync_flags_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="optSyncFlags" ${o.sync_ratings_flags !== false ? "checked" : ""}/></label>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <label class="hv-field-label" style="font-size:12px">${this.esc(this.t("pub_trial_label"))}</label>
            <select class="storm-select" id="optTrialEnd" style="height:30px">
              <option value="">${this.esc(this.t("pub_trial_none"))}</option>
              ${pv ? pv.chapters.filter((c) => !c.is_cover && !c.is_annotation).map((c) => `<option value="${c.index}" ${o.insert_trial_end_after_chapter === c.index ? "selected" : ""}>${this.esc(c.title)}</option>`).join("") : ""}
            </select>
          </div>
          <div id="pubStep3LockNotice">${!targetLock && this.getSelfPubTitleComparison(parsedId).mismatch ? this.renderTitleMismatchHtml(parsedId) : ""}</div>
          <div class="pub-warn">${this.esc(this.t("pub_overwrite_warn"))}</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn-3d btn-primary" id="btnPubPush" type="button" ${busy || !sp.authenticated || !parsedId || !this.pub.bookId || Boolean(targetLock) ? "disabled" : ""}>
              ${this.esc(this.t("pub_push_btn"))}
            </button>
            <button class="btn-3d btn-emerald" id="btnPubSyncMeta" type="button" ${busy || !sp.authenticated || !parsedId || !this.pub.bookId || Boolean(targetLock) ? "disabled" : ""}>
              ${this.esc(this.t("pub_sync_meta_btn"))}
            </button>
          </div>
          ${this.pub.lastError ? `<div class="pub-error-box" id="pubErrorBox" role="alert">
            <div class="pub-error-head">
              <strong class="pub-error-title">${this.esc(this.t("sp_push_error_title"))}</strong>
              <button class="pub-error-close" id="btnPubDismissErr" type="button" title="${this.esc(this.t("close"))}" aria-label="${this.esc(this.t("close"))}">
                <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18" stroke="var(--ico-rose)"/><line x1="6" y1="6" x2="18" y2="18" stroke="var(--ico-pink)"/></svg>
              </button>
            </div>
            <div class="pub-error-msg" id="pubErrorMsg">${this.esc(this.pub.lastError)}</div>
          </div>` : ""}
          ${busy ? `<div class="pub-progress-box" id="pubProgBox">
            <div id="pubProgTxt" style="font-size:12.5px;font-weight:700">${this.esc(this.pub.progressMsg || this.t(this.pub.creating ? "sp_creating_book" : "pub_preparing"))}</div>
            <div class="progress-track"><div class="progress-fill" id="pubProgFill" style="width:${this.pub.progressPct}%"></div></div>
          </div>` : ""}
          ${this.pub.lastResult ? (() => {
            const lr = this.pub.lastResult;
            const hasWarn = (lr.verification && lr.verification.all_verified === false) || (Array.isArray(lr.warnings) && lr.warnings.length > 0);
            return `<div class="pub-result-box ${hasWarn ? "is-warn" : ""}">
              <strong>${this.esc(this.t(hasWarn ? "pub_done_warn_title" : "pub_done_title"))}</strong>
              <div style="font-size:12.4px">${lr.chapters_count} ${this.esc(this.t("pub_chapters"))}, ${lr.paragraphs_count} ${this.esc(this.t("pub_paragraphs"))}, ${lr.images_uploaded} ${this.esc(this.t("pub_images"))}, ${lr.total_blocks} ${this.esc(this.t("pub_blocks"))}</div>
              ${lr.warnings && lr.warnings.length ? `<div class="pub-warn">${lr.warnings.map((w) => this.esc(this.localizeBackendText(w))).join("<br/>")}</div>` : ""}
              ${this.renderVerifyHtml(lr.verification)}
            </div>`;
          })() : ""}
          ${this.pub.lastMetaSync && !this.pub.lastResult ? `<div class="pub-result-box">
            <strong>${this.esc(this.t("toast_meta_synced"))}</strong>
            ${this.renderVerifyHtml(this.pub.lastMetaSync.verification)}
          </div>` : ""}
          <div class="pub-quick-actions" style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-3d btn-sm ${(this.pub.lastResult || this.pub.lastMetaSync) ? "btn-primary" : "btn-ghost"}" id="btnPubOpenEditor" type="button" ${!parsedId ? "disabled" : ""}>${this.esc(this.t("pub_open_editor"))}</button>
            <button class="btn-3d btn-sm btn-ghost" id="btnPubOpenMaster" type="button" ${!parsedId ? "disabled" : ""}>${this.esc(this.t("pub_open_master"))}</button>
            <button class="btn-3d btn-sm btn-emerald" id="btnPubQuickPublish" type="button" ${busy || !sp.authenticated || !parsedId || Boolean(targetLock) ? "disabled" : ""}>${this.esc(this.t("pub_submit_pub"))}</button>
          </div>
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
        this.pub.autoMeta = null;
        this.pub.metaEdits = null;
        this.pub.genreOpen = false;
        this.pub.tagOpen = false;
        this.pub.lastError = "";
        this.pub.lastResult = null;
        this.pub.lastMetaSync = null;
        this.updatePubTargetUi();
        if (this.pub.bookId) this.requestSelfPubPreview();
        else this.render();
      };
      this.ensureSelfPubCatalogs();
      this.bindAutoMetaEvents(document.getElementById("spAutoMetaWrap"));
      const lp = document.getElementById("btnPubLoadPreview");
      if (lp && this.pub.bookId) lp.onclick = () => this.requestSelfPubPreview();
      if (this.pub.bookId && !this.pub.preview) this.requestSelfPubPreview();

      const uInp = document.getElementById("pubEditorUrl");
      uInp.oninput = (e) => {
        this.pub.editorUrl = e.target.value;
        const pid = this.parseSelfPubId(this.pub.editorUrl);
        const hint = document.getElementById("pubParseHint");
        if (hint) {
          hint.style.color = pid ? "var(--ok-color)" : "var(--muted)";
          hint.innerHTML = pid ? `${this.esc(this.t("pub_parse_ok"))}: <strong>${pid}</strong>` : this.esc(this.t("pub_url_ph"));
        }
        const lst = document.getElementById("pubRemoteList");
        if (lst) {
          lst.innerHTML = this.renderRemoteBooksHtml();
          bindRemotePick();
        }
        clearTimeout(this.pub._statusCheckTimer);
        if (!pid) {
          this.pub.targetStatus = null;
          this.pub.targetStatusLoading = false;
          this.updatePubTargetUi();
          return;
        }
        const cachedRow = (this.pub.remoteBooks || []).find((rb) => String(rb.id) === String(pid)) || null;
        if (!this.pub.targetStatus || String(this.pub.targetStatus.book_id) !== String(pid)) {
          this.pub.targetStatus = null;
          if (cachedRow && (cachedRow.is_on_postmoderation || cachedRow.can_edit === false)) {
            this.requestSelfPubBookStatus(pid, cachedRow);
          } else {
            this.pub._statusCheckTimer = setTimeout(() => {
              if (String(this.parseSelfPubId(this.pub.editorUrl) || "") !== String(pid)) return;
              if (this.pub.targetStatus && String(this.pub.targetStatus.book_id) === String(pid)) return;
              this.requestSelfPubBookStatus(pid, cachedRow);
              this.updatePubTargetUi();
            }, 300);
          }
        }
        this.updatePubTargetUi();
      };
      document.getElementById("pubRemoteState").onchange = (e) => {
        this.pub.remoteState = e.target.value;
        if (this.state.selfpub && this.state.selfpub.authenticated) {
          this.ipc("selfpub_list_books", { state: this.pub.remoteState });
        }
      };
      document.getElementById("btnPubLoadRemote").onclick = () => this.ipc("selfpub_list_books", { state: this.pub.remoteState });
      document.getElementById("btnPubCreateNew").onclick = () => {
        if (this.pub.creating || this.pub.pushing || this.pub.metaSyncing) {
          window.__stormToast && window.__stormToast("info", this.t("sp_already_running"));
          return;
        }
        const b = this.state.books.find((x) => x.id === this.pub.bookId);
        this.openCreateSelfPubBookModal(b ? b.title : "");
      };
      const bindRemotePick = () => {
        root.querySelectorAll("[data-pick-remote]").forEach((el) => {
          el.onclick = () => {
            clearTimeout(this.pub._statusCheckTimer);
            const rid = el.dataset.remoteId;
            const rb = (this.pub.remoteBooks || []).find((x) => String(x.id) === String(rid)) || null;
            this.pub.editorUrl = el.dataset.pickRemote;
            this.requestSelfPubBookStatus(rb ? rb.id : this.parseSelfPubId(this.pub.editorUrl), rb);
            this.render();
          };
        });
      };
      bindRemotePick();
      const rsInp = document.getElementById("pubRemoteSearch");
      if (rsInp) {
        rsInp.oninput = (e) => {
          this.pub.remoteSearch = e.target.value;
          const lst = document.getElementById("pubRemoteList");
          if (lst) lst.innerHTML = this.renderRemoteBooksHtml();
          const cnt = document.getElementById("pubRemoteCount");
          if (cnt) cnt.textContent = `${this.getFilteredRemoteBooks().length} / ${(this.pub.remoteBooks || []).length}`;
          bindRemotePick();
        };
        rsInp.onkeydown = (e) => {
          if (e.key === "Enter" && (this.pub.remoteBooks || []).length === 0 && sp.authenticated) {
            e.preventDefault();
            const lb = document.getElementById("btnPubLoadRemote");
            if (lb) lb.click();
          }
        };
      }
      root.querySelectorAll("[data-pub-ch]").forEach((chk) => {
        chk.onchange = () => {
          const kind = chk.dataset.pubChKind || "body";
          if (kind === "cover") {
            this.pub.opts.sync_cover = chk.checked;
            root.querySelectorAll('[data-pub-ch-kind="cover"]').forEach((c) => { c.checked = chk.checked; });
          } else if (kind === "annotation") {
            this.pub.opts.sync_annotation = chk.checked;
            root.querySelectorAll('[data-pub-ch-kind="annotation"]').forEach((c) => { c.checked = chk.checked; });
          } else {
            const allChecked = Array.from(root.querySelectorAll('[data-pub-ch][data-pub-ch-kind="body"]'))
              .filter((x) => x.checked)
              .map((x) => Number(x.dataset.pubCh));
            this.pub.selectedChapters = allChecked;
          }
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
      syncOpt("optSyncGt", "sync_genres_tags", false);
      syncOpt("optSyncFlags", "sync_ratings_flags", false);
      document.getElementById("optTrialEnd").onchange = (e) => {
        this.pub.opts.insert_trial_end_after_chapter = e.target.value === "" ? null : Number(e.target.value);
      };
      const runWithTitleGuard = (action) => {
        const pid = this.parseSelfPubId(this.pub.editorUrl);
        const cmp = this.getSelfPubTitleComparison(pid);
        if (cmp.mismatch) {
          const msg = `${this.t("pub_mismatch_confirm")}\n\n${this.t("pub_mismatch_local")}: ${cmp.localTitle}\n${this.t("pub_mismatch_remote")}: ${cmp.remoteTitle}`;
          this.stormConfirm(msg, action, true);
        } else {
          action();
        }
      };
      const dismissErrBtn = document.getElementById("btnPubDismissErr");
      if (dismissErrBtn) dismissErrBtn.onclick = () => {
        this.pub.lastError = "";
        const errBox = document.getElementById("pubErrorBox");
        if (errBox) errBox.remove();
      };
      document.getElementById("btnPubPush").onclick = () => {
        if (this.pub.creating || this.pub.pushing || this.pub.metaSyncing) {
          window.__stormToast && window.__stormToast("info", this.t("sp_already_running"));
          return;
        }
        runWithTitleGuard(() => {
          const opts = this.buildEffectivePubOpts();
          this.pub.pushing = true;
          this.pub.lastError = "";
          this.pub.lastResult = null;
          this.pub.lastMetaSync = null;
          this.pub.progressPct = 5;
          this.pub.progressMsg = this.t("pub_stage_prepare");
          this.render();
          this.ipc("selfpub_push", { book_id: this.pub.bookId, editor_url: this.pub.editorUrl, options: opts });
        });
      };
      document.getElementById("btnPubSyncMeta").onclick = () => {
        if (this.pub.creating || this.pub.pushing || this.pub.metaSyncing) {
          window.__stormToast && window.__stormToast("info", this.t("sp_already_running"));
          return;
        }
        runWithTitleGuard(() => {
          const opts = this.buildEffectivePubOpts();
          this.pub.metaSyncing = true;
          this.pub.lastError = "";
          this.pub.lastResult = null;
          this.pub.lastMetaSync = null;
          this.pub.progressPct = 10;
          this.pub.progressMsg = this.t("pub_stage_prepare");
          this.render();
          this.ipc("selfpub_sync_meta", { book_id: this.pub.bookId, editor_url: this.pub.editorUrl, options: opts });
        });
      };

      const openSelfPubEditor = (rawTarget, lrOverride) => {
        const url = this.buildSelfPubEditorUrl(
          rawTarget !== undefined ? rawTarget : this.pub.editorUrl,
          lrOverride !== undefined ? lrOverride : this.pub.lastResult
        );
        if (url) this.ipc("open_url", { url });
      };
      const openSelfPubMaster = (rawTarget) => {
        const url = this.buildSelfPubMasterUrl(rawTarget !== undefined ? rawTarget : this.pub.editorUrl);
        if (url) this.ipc("open_url", { url });
      };
      const triggerSelfPubPublish = () => {
        const pid = this.parseSelfPubId(this.pub.editorUrl);
        if (!pid) return;
        this.stormConfirm(this.t("pub_confirm_pub"), () => {
          this.ipc("selfpub_publish", { book_id: Number(pid) });
        }, false);
      };
      const openEdBtn = document.getElementById("btnPubOpenEditor");
      if (openEdBtn) openEdBtn.onclick = () => openSelfPubEditor();
      const openMasterBtn = document.getElementById("btnPubOpenMaster");
      if (openMasterBtn) openMasterBtn.onclick = () => openSelfPubMaster();
      const quickPubBtn = document.getElementById("btnPubQuickPublish");
      if (quickPubBtn) quickPubBtn.onclick = triggerSelfPubPublish;
    },

    getFilteredRemoteBooks() {
      const list = this.pub.remoteBooks || [];
      const q = String(this.pub.remoteSearch || "").trim().toLowerCase();
      if (!q) return list;
      return list.filter((rb) =>
        String(rb.name || "").toLowerCase().includes(q) ||
        String(rb.id || "").includes(q) ||
        String(rb.editor_url || "").toLowerCase().includes(q)
      );
    },

    renderRemoteBooksHtml() {
      const all = this.pub.remoteBooks || [];
      const filtered = this.getFilteredRemoteBooks();
      const selectedId = this.parseSelfPubId(this.pub.editorUrl);
      if (all.length > 0 && filtered.length === 0) {
        return `<div class="pub-remote-empty">${this.esc(this.t("pub_remote_no_matches"))}</div>`;
      }
      return filtered
        .map((rb) => {
          const isSelected = Boolean(selectedId && String(rb.id) === String(selectedId));
          let badge = "";
          if (rb.is_on_postmoderation) {
            badge = `<span class="pub-remote-badge warn">${this.esc(this.t("pub_badge_postmod"))}</span>`;
          } else if (rb.state === "moderation" || rb.ebook_status === "in_progress") {
            badge = `<span class="pub-remote-badge warn">${this.esc(this.t("pub_badge_mod"))}</span>`;
          } else if (rb.can_edit === false) {
            badge = `<span class="pub-remote-badge warn">${this.esc(this.t("pub_badge_locked"))}</span>`;
          }
          return `<div class="pub-remote-item ${isSelected ? "active" : ""}" data-pick-remote="${this.esc(rb.editor_url)}" data-remote-id="${rb.id}" aria-selected="${isSelected ? "true" : "false"}">
            <div style="min-width:0"><strong style="font-size:12.4px">${this.esc(rb.name)}</strong><div style="font-size:11px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span>ID ${rb.id} ${rb.is_chapter_draft ? `(${this.esc(this.t("pub_draft"))})` : ""}</span>${badge}</div></div>
            <span class="chip" style="height:22px;font-size:10px">${this.esc(this.t(isSelected ? "pub_selected_badge" : "open_book"))}</span>
          </div>`;
        })
        .join("");
    },

    requestSelfPubPreview() {
      if (!this.pub.bookId) return;
      this.ipc("selfpub_preview", { book_id: this.pub.bookId, options: this.pub.opts });
    },

    _sanctuaryAudioPromise: null,
    _sanctuaryPrewarmScheduled: false,
    _parrotMemoryAdapterBound: false,
    _parrotMemoryBoundRef: null,

    _bindParrotMemoryAdapter() {
      const pm = window.STORM_PARROT_MEMORY;
      if (!pm || typeof pm.setSettingsAdapter !== "function") return false;
      if (this._parrotMemoryAdapterBound && this._parrotMemoryBoundRef === pm) return true;
      pm.setSettingsAdapter(
        () => (this.state && this.state.settings && this.state.settings.sanctuary
          ? this.state.settings.sanctuary.parrot_memory
          : undefined),
        async (nextMem) => {
          if (!this.state.settings) this.state.settings = {};
          if (!this.state.settings.sanctuary) this.state.settings.sanctuary = {};
          this.state.settings.sanctuary.parrot_memory = nextMem;
          this.updateSanctuarySettings({ parrot_memory: nextMem }, true);
        }
      );
      this._parrotMemoryAdapterBound = true;
      this._parrotMemoryBoundRef = pm;
      return true;
    },

    _stopParrotAudioAndMic(reason = "navigate") {
      try {
        if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.stopListening === "function") {
          const res = window.STORM_PARROT_MIC.stopListening({ discard: true, reason });
          if (res && typeof res.catch === "function") res.catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); });
        }
      } catch (err) {
        console.error("[Sanctuary] Parrot mic stop error:", err);
      }
      try {
        if (window.STORM_SANCTUARY_AUDIO && typeof window.STORM_SANCTUARY_AUDIO.stopParrotSpeech === "function") {
          window.STORM_SANCTUARY_AUDIO.stopParrotSpeech();
        }
      } catch (err) {
        console.error("[Sanctuary] Parrot speech stop error:", err);
      }
    },

    _loadSanctuaryAudioScript() {
      if (window.STORM_SANCTUARY_AUDIO) {
        this._bindParrotMemoryAdapter();
        return Promise.resolve(true);
      }
      if (!this._sanctuaryAudioPromise) {
        this._sanctuaryAudioPromise = new Promise((resolve) => {
          const existing = document.querySelector('script[data-sanctuary-audio="1"], script[src="/sanctuary_audio.js"]');
          if (existing) {
            if (window.STORM_SANCTUARY_AUDIO) {
              this._bindParrotMemoryAdapter();
              resolve(true);
              return;
            }
            existing.addEventListener("load", () => {
              this._bindParrotMemoryAdapter();
              resolve(Boolean(window.STORM_SANCTUARY_AUDIO));
            }, { once: true });
            existing.addEventListener("error", () => {
              this._sanctuaryAudioPromise = null;
              resolve(false);
            }, { once: true });
            return;
          }
          const sc = document.createElement("script");
          sc.src = "/sanctuary_audio.js";
          sc.async = true;
          sc.dataset.sanctuaryAudio = "1";
          sc.onload = () => {
            this._bindParrotMemoryAdapter();
            resolve(Boolean(window.STORM_SANCTUARY_AUDIO));
          };
          sc.onerror = () => {
            this._sanctuaryAudioPromise = null;
            resolve(false);
          };
          document.head.appendChild(sc);
        });
      }
      return this._sanctuaryAudioPromise;
    },

    _sanctuaryRoomKeyForInterior(id) {
      const k = String(id || "walnut_study");
      if (k === "scandi_oak" || k === "ivory_loft" || k === "japanese_zen") return "scandi";
      if (k === "gothic_castle" || k === "midnight_observatory") return "gothic";
      if (k === "victorian_velvet" || k === "botanical_emerald" || k === "moonlit_salon") return "victorian";
      return "walnut";
    },

    _scheduleSanctuaryPrewarm() {
      if (this._sanctuaryPrewarmScheduled) return;
      if (window.__STORM_QA_SILENT_BG) return;
      const proto = window.location && window.location.protocol;
      if (proto === "file:") return;
      this._sanctuaryPrewarmScheduled = true;
      const runPrewarm = () => {
        if (window.__STORM_QA_SILENT_BG) return;
        try {
          const head = document.head || document.documentElement;
          if (!head) return;
          const ensureLink = (rel, href, asAttr) => {
            if (head.querySelector(`link[rel="${rel}"][href="${href}"]`)) return;
            const ln = document.createElement("link");
            ln.rel = rel;
            ln.href = href;
            if (asAttr) ln.as = asAttr;
            head.appendChild(ln);
          };
          if (!window.STORM_SANCTUARY_AUDIO) {
            ensureLink("prefetch", "/sanctuary_audio.js", "script");
          }
          if (!window.STORM_SANCTUARY) {
            ensureLink("modulepreload", "/sanctuary_shelf.js", "");
          }
          if (!window.STORM_SANCTUARY_BOOK) {
            ensureLink("modulepreload", "/sanctuary_book.js", "");
          }
          const warmEngine = (modPromise) => modPromise.then(() => {
            if (window.STORM_SANCTUARY && typeof window.STORM_SANCTUARY.prewarm === "function") {
              window.STORM_SANCTUARY.prewarm(this.state && this.state.settings && this.state.settings.sanctuary);
            }
          }).catch((err) => {
            if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err);
          });
          if (window.STORM_SANCTUARY && typeof window.STORM_SANCTUARY.prewarm === "function") {
            window.STORM_SANCTUARY.prewarm(this.state && this.state.settings && this.state.settings.sanctuary);
          } else {
            warmEngine(import("/sanctuary_shelf.js"));
          }
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      };
      this._triggerSanctuaryPrewarmNow = runPrewarm;
      const kick = () => {
        if (window.__STORM_QA_SILENT_BG) return;
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(runPrewarm, { timeout: 2000 });
        } else {
          runPrewarm();
        }
      };
      setTimeout(kick, 900);
      // Instant hover prewarm on 3D Shelf entry buttons
      setTimeout(() => {
        if (window.__STORM_QA_SILENT_BG) return;
        document.querySelectorAll("#btnTitleSanctuary, .nav-pill-sanctuary").forEach((el) => {
          if (el.dataset.sancHoverWarm) return;
          el.dataset.sancHoverWarm = "1";
          el.addEventListener("pointerenter", runPrewarm, { once: true, passive: true });
        });
      }, 200);
    },

    async ensureSanctuaryLoaded(withBook = false) {
      const tasks = [];
      if (!window.STORM_SANCTUARY_AUDIO) {
        tasks.push(this._loadSanctuaryAudioScript());
      }
      if (withBook) {
        if (!window.STORM_SANCTUARY_BOOK) {
          tasks.push(import("/sanctuary_book.js"));
        }
      } else if (!window.STORM_SANCTUARY) {
        tasks.push(import("/sanctuary_shelf.js"));
      }
      if (tasks.length) {
        await Promise.all(tasks);
      }
      this._bindParrotMemoryAdapter();
      return Boolean(withBook ? window.STORM_SANCTUARY_BOOK : window.STORM_SANCTUARY);
    },

    _sanctuaryTransitionSeq: 0,
    _sanctuaryTransitionLock: false,
    _sanctuaryTransitionQueue: null,

    _unmountActiveSanctuary(reason = "navigate") {
      this._stopParrotAudioAndMic(reason);
      try {
        if (window.STORM_SANCTUARY_BOOK && window.STORM_SANCTUARY_BOOK.isActive()) {
          window.STORM_SANCTUARY_BOOK.unmount();
        }
      } catch (err) {
        console.error("[Sanctuary] Book unmount error:", err);
      }
      try {
        if (window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive()) {
          window.STORM_SANCTUARY.unmount();
        }
      } catch (err) {
        console.error("[Sanctuary] Shelf unmount error:", err);
      }
    },

    _runSanctuaryTransition(task) {
      const seq = (this._sanctuaryTransitionSeq = (this._sanctuaryTransitionSeq || 0) + 1);
      const prev = this._sanctuaryTransitionQueue || Promise.resolve();
      const next = prev.catch((err) => { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[storm]", err); }).then(async () => {
        if (seq !== this._sanctuaryTransitionSeq) return;
        this._sanctuaryTransitionLock = true;
        try {
          await task(() => seq === this._sanctuaryTransitionSeq);
        } catch (err) {
          console.error("[Sanctuary] Transition error:", err);
          const msg = (err && err.message) ? err.message : String(err || "3D error");
          if (window.__stormToast) window.__stormToast("error", `${this.t("nav_sanctuary")}: ${msg}`);
        } finally {
          this._sanctuaryTransitionLock = false;
        }
      });
      this._sanctuaryTransitionQueue = next;
      return next;
    },

    openClassicBook(bookOrId) {
      const bk = typeof bookOrId === "string" ? (this.state.books || []).find((x) => x.id === bookOrId) : bookOrId;
      if (!bk) return;
      this._sanctuaryTransitionSeq = (this._sanctuaryTransitionSeq || 0) + 1;
      this._unmountActiveSanctuary("navigate");
      const bShell = document.getElementById("sanctuaryBookShell");
      if (bShell) bShell.classList.add("hidden");
      const sShell = document.getElementById("sanctuaryShell");
      if (sShell) sShell.classList.add("hidden");
      if (window.STORM_READER) window.STORM_READER.openBook(bk);
    },

    openSanctuaryBook(bookOrId) {
      const bk = typeof bookOrId === "string" ? (this.state.books || []).find((x) => x.id === bookOrId) : bookOrId;
      if (!bk) return Promise.resolve();
      if (bk.missing_file) {
        this.handleMissingBook(bk);
        return Promise.resolve();
      }
      const fmt = String(bk.format || "").toLowerCase();
      if (fmt === "djvu" || fmt === "djv") {
        // DjVu uses dedicated 2D raster engine; open directly in classic 2D reader
        this.openClassicBook(bk);
        return Promise.resolve();
      }
      this._stopParrotAudioAndMic("navigate");
      return this._runSanctuaryTransition(async (isCurrent) => {
        if (window.STORM_READER) window.STORM_READER.closeShell();
        this._unmountActiveSanctuary("navigate");
        const sShell = document.getElementById("sanctuaryShell");
        if (sShell) sShell.classList.add("hidden");
        const bShell = document.getElementById("sanctuaryBookShell");
        if (!bShell) return;
        bShell.classList.remove("hidden");
        const stCtxBook = document.getElementById("stBarContext");
        if (stCtxBook) stCtxBook.textContent = bk.title || this.t("nav_sanctuary");
        let ok = false;
        try {
          ok = await this.ensureSanctuaryLoaded(true);
        } catch (err) {
          if (isCurrent()) bShell.classList.add("hidden");
          throw err;
        }
        if (!isCurrent()) return;
        if (!ok || !window.STORM_SANCTUARY_BOOK) {
          bShell.classList.add("hidden");
          throw new Error("Sanctuary 3D book module unavailable");
        }
        this._unmountActiveSanctuary("navigate");
        try {
          window.STORM_SANCTUARY_BOOK.mount(bShell, this, bk, {
            onBack: () => this.openSanctuaryShelf(),
          });
        } catch (err) {
          this._unmountActiveSanctuary("navigate");
          bShell.classList.add("hidden");
          throw err;
        }
      });
    },

    openSanctuaryShelf() {
      this._stopParrotAudioAndMic("navigate");
      return this._runSanctuaryTransition(async (isCurrent) => {
        const bShell = document.getElementById("sanctuaryBookShell");
        this._unmountActiveSanctuary("navigate");
        if (bShell) bShell.classList.add("hidden");
        const shell = document.getElementById("sanctuaryShell");
        if (!shell) return;
        if (window.STORM_READER) window.STORM_READER.closeShell();
        // Zero-flash instant photographic study backdrop shown at 0ms before WebGL Frame 1 paints!
        if (!shell.querySelector(".sanc-instant-backdrop") && !shell.querySelector("canvas")) {
          const intId = (this.state.settings && this.state.settings.sanctuary && this.state.settings.sanctuary.interior) || "walnut_study";
          const rk = this._sanctuaryRoomKeyForInterior(intId);
          const bgEl = document.createElement("div");
          bgEl.className = "sanc-instant-backdrop";
          bgEl.style.backgroundImage = `url("/sanctuary/tex/room_${rk}.jpg")`;
          bgEl.setAttribute("aria-hidden", "true");
          shell.appendChild(bgEl);
        }
        shell.classList.remove("hidden");
        const stCtxSanc = document.getElementById("stBarContext");
        if (stCtxSanc) stCtxSanc.textContent = this.t("nav_sanctuary");
        let ok = false;
        try {
          ok = await this.ensureSanctuaryLoaded(false);
        } catch (err) {
          if (isCurrent()) shell.classList.add("hidden");
          throw err;
        }
        if (!isCurrent()) return;
        if (!ok || !window.STORM_SANCTUARY) {
          shell.classList.add("hidden");
          throw new Error("Sanctuary 3D shelf module unavailable");
        }
        this._unmountActiveSanctuary("navigate");
        try {
          window.STORM_SANCTUARY.mount(shell, this);
        } catch (err) {
          this._unmountActiveSanctuary("navigate");
          shell.classList.add("hidden");
          throw err;
        }
        this.updateSanctuarySettings({ active: true }, true);
      });
    },

    openSanctuary() {
      return this.openSanctuaryShelf();
    },

    closeSanctuary() {
      this._sanctuaryTransitionSeq = (this._sanctuaryTransitionSeq || 0) + 1;
      this._unmountActiveSanctuary("navigate");
      const bShell = document.getElementById("sanctuaryBookShell");
      if (bShell) bShell.classList.add("hidden");
      const shell = document.getElementById("sanctuaryShell");
      if (shell) shell.classList.add("hidden");
      this.updateSanctuarySettings({ active: false }, true);
      if (typeof this.updateCounts === "function") this.updateCounts();
    },

    toggleSanctuary() {
      const shell = document.getElementById("sanctuaryShell");
      if (shell && !shell.classList.contains("hidden")) this.closeSanctuary();
      else this.openSanctuary();
    },

    updateSanctuarySettings(patch, silent = true) {
      if (!this.state.settings.sanctuary) this.state.settings.sanctuary = {};
      Object.assign(this.state.settings.sanctuary, patch || {});
      this.ipc("update_sanctuary", Object.assign({}, this.state.settings.sanctuary, { _silent: Boolean(silent) }));
    },

    showBookMenu(b) {
      this.openBookMenuModal(b);
    },

    openBookMenuModal(b) {
      if (window.StormContextMenu && typeof window.StormContextMenu.close === "function") window.StormContextMenu.close();
      const cols = this.state.collections || [];
      const authors = (b.authors || []).join(", ") || "-";
      const cov = b.has_cover ? `<img class="bm-cover" src="/api/cover/${encodeURIComponent(b.id)}?v=${this._coverEpoch}" alt="" loading="lazy" decoding="async"/>` : `<div class="bm-cover bm-cov-empty">${this.esc(String(b.format || "").toUpperCase())}</div>`;
      this.openModal(`<div class="modal-head book-menu-head">
          ${cov}
          <div class="bm-meta">
            <h3>${this.esc(b.title)}</h3>
            <span class="bm-author">${this.esc(authors)}</span>
          </div>
        </div>
        <div class="modal-body bm-body">
          <div class="bm-list">
            <button class="bm-item primary" data-act="open" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6.5A3.5 3.5 0 0 1 12 7.5V20a2.5 2.5 0 0 0-2.5-2.5H2z" fill="var(--ico-cyan)" fill-opacity="0.24" stroke="var(--ico-cyan)"/><path d="M22 4h-6.5A3.5 3.5 0 0 0 12 7.5V20a2.5 2.5 0 0 1 2.5-2.5H22z" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><line x1="5" y1="9" x2="9" y2="9" stroke="var(--ico-amber)"/><line x1="15" y1="9" x2="19" y2="9" stroke="var(--ico-amber)"/></svg>
              <span>${this.esc(this.t("open_book"))}</span>
            </button>
            <button class="bm-item" data-act="details" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-sky)" fill-opacity="0.22" stroke="var(--ico-sky)"/><line x1="12" y1="16" x2="12" y2="12" stroke="var(--ico-indigo)" stroke-width="2.2"/><circle cx="12" cy="8" r="1.2" fill="var(--ico-cyan)" stroke="none"/></svg>
              <span>${this.esc(this.t("book_details"))}</span>
            </button>
            <button class="bm-item" data-act="fav" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="var(--ico-amber)" fill-opacity="${b.favorite ? "0.88" : "0.28"}" stroke="var(--ico-amber)"/></svg>
              <span>${this.esc(this.t("nav_favorites"))}</span>
              <span class="ctx-sq ${b.favorite ? "on" : ""}" style="margin-inline-start:auto"></span>
            </button>
            <button class="bm-item" data-act="publish" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" fill="var(--ico-cyan)" fill-opacity="0.24" stroke="var(--ico-cyan)"/><path d="M12 12v9" stroke="var(--ico-sky)"/><path d="m16 16-4-4-4 4" stroke="var(--ico-indigo)"/></svg>
              <span>${this.esc(this.t("publish_this_book"))}</span>
            </button>
            ${this.state.platform !== "android" ? `<button class="bm-item" data-act="explorer" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="8" y1="13" x2="16" y2="13" stroke="var(--ico-orange)"/></svg>
              <span>${this.esc(this.t("show_in_folder"))}</span>
            </button>` : ""}
          </div>
          <div class="bm-sec-label">${this.esc(this.t("bm_shelf_label"))}</div>
          <div class="bm-status-grid">
            ${[
              ["reading", "nav_reading", "var(--ico-cyan)"],
              ["to_read", "nav_toread", "var(--ico-sky)"],
              ["postponed", "nav_postponed", "var(--ico-orange)"],
              ["finished", "nav_finished", "var(--ico-emerald)"],
              ["dropped", "nav_dropped", "var(--ico-pink)"],
            ].map(([st, lk, col]) => {
              const isActive = b.status === st;
              return `<button class="bm-status-pill ${isActive ? "active" : ""}" data-set-status="${st}" type="button">
                <span class="bm-status-dot" style="background:${col}"></span>
                <span>${this.esc(this.t(lk))}</span>
              </button>`;
            }).join("")}
          </div>
          ${cols.length ? `<div class="bm-sec-label">${this.esc(this.t("section_collections"))}</div>
            <div class="bm-cols">
              ${cols.map((c) => {
                const has = (b.collection_ids || []).includes(c.id);
                return `<button class="bm-col-row ${has ? "active" : ""}" data-col="${this.esc(c.id)}" type="button">
                  <span class="ctx-sq ${has ? "on" : ""}"></span>
                  <span class="bm-col-name">${this.esc(c.name)}</span>
                </button>`;
              }).join("")}
            </div>` : ""}
          <div class="bm-danger-zone">
            ${b.status === "trash"
              ? `<button class="bm-item" data-act="restore" type="button"><span>${this.esc(this.t("batch_restore"))}</span></button>
                 <button class="bm-item danger" data-act="perm_del" type="button"><span>${this.esc(this.t("batch_perm_delete"))}</span></button>`
              : `<button class="bm-item danger" data-act="trash" type="button">
                  <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6" stroke="var(--ico-amber)"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" fill="var(--ico-rose)" fill-opacity="0.24" stroke="var(--ico-rose)"/><path d="M10 11v6M14 11v6" stroke="var(--ico-pink)"/></svg>
                  <span>${this.esc(this.t("batch_delete"))}</span>
                </button>`}
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button>
        </div>`, "modal-sm bm-modal");

      const card = document.getElementById("modalCard");
      document.getElementById("mCloseFoot").onclick = () => this.closeModal();
      card.querySelectorAll("[data-act]").forEach((btn) => {
        btn.onclick = () => {
          const act = btn.dataset.act;
          this.closeModal();
          if (act === "open") window.STORM_READER.openBook(b);
          else if (act === "details") this.openBookDetailsModal(b);
          else if (act === "fav") this.ipc("update_book_meta", { id: b.id, favorite: !b.favorite });
          else if (act === "publish") {
            this.pub.bookId = b.id;
            this.pub.preview = null;
            this.pub.autoMeta = null;
            this.nav = "publish";
            this.render();
          } else if (act === "explorer") this.ipc("show_in_explorer", { path: b.file_path });
          else if (act === "remove_reading") {
            this.ipc("update_book_meta", { id: b.id, status: "unread" });
            window.__stormToast("info", this.t("toast_removed_from_reading"));
          }
          else if (act === "restore") this.ipc("restore_books", { ids: [b.id] });
          else if (act === "trash") this.ipc("delete_books", { ids: [b.id], permanent: false });
          else if (act === "perm_del") {
            this.stormConfirm(this.t("batch_perm_delete") + "?", () => {
              this.ipc("delete_books", { ids: [b.id], permanent: true });
            }, true);
          }
        };
      });
      card.querySelectorAll("[data-set-status]").forEach((btn) => {
        btn.onclick = () => {
          const st = btn.dataset.setStatus;
          const next = b.status === st ? "unread" : st;
          this.ipc("update_book_meta", { id: b.id, status: next });
          window.__stormToast("info", this.t(next === "unread" && st === "reading" ? "toast_removed_from_reading" : "toast_status_updated"));
          this.closeModal();
        };
      });
      card.querySelectorAll("[data-col]").forEach((btn) => {
        btn.onclick = () => {
          const cid = btn.dataset.col;
          const has = (b.collection_ids || []).includes(cid);
          this.ipc("toggle_book_collection", { book_id: b.id, collection_id: cid, assign: !has });
          this.closeModal();
        };
      });
    },

    refreshPrismIcons(packId, root) {
      const api = window.STORM_PRISM && (window.STORM_PRISM.PrismIcons || window.STORM_PRISM.SovereignIcons);
      if (!api || typeof api.render !== "function") return;
      const pk = normalizeIconPack(packId || (this.state && this.state.settings && this.state.settings.icon_pack));
      const scope = root || document;
      scope.querySelectorAll("[data-prism-icon]").forEach((el) => {
        const key = el.getAttribute("data-prism-icon");
        if (!key) return;
        const size = Number(el.getAttribute("data-prism-size")) || (el.classList.contains("nav-pill") ? 20 : 18);
        const onAccent = el.getAttribute("data-prism-on-accent") === "1";
        const onAccAttr = onAccent ? "1" : "0";
        const existing = el.querySelector(":scope > svg");
        if (existing && existing.getAttribute("data-storm-icon") === key && existing.getAttribute("data-storm-pack") === pk && existing.getAttribute("data-storm-on-accent") === onAccAttr) {
          return;
        }
        const tpl = document.createElement("template");
        tpl.innerHTML = api.render(key, size, pk, onAccent);
        const nextSvg = tpl.content.firstElementChild;
        if (!nextSvg) return;
        nextSvg.setAttribute("data-storm-on-accent", onAccAttr);
        if (existing) existing.replaceWith(nextSvg);
        else el.prepend(nextSvg);
      });
    },

    openModal(html, sizeClass) {
      this.cleanupModalListeners();
      if (this._modalCloseTimer) { clearTimeout(this._modalCloseTimer); this._modalCloseTimer = 0; }
      this._exitModalOpen = false;
      window.stormCloseSelectMenu && window.stormCloseSelectMenu();
      const bd = document.getElementById("modalBackdrop");
      const card = document.getElementById("modalCard");
      if (bd && bd.classList.contains("hidden")) {
        this._modalPrevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      bd.classList.remove("modal-closing");
      card.classList.remove("is-custom-sized");
      card.style.width = "";
      card.style.height = "";
      card.className = "modal-card " + (sizeClass || "");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      card.tabIndex = -1;
      card.innerHTML = html;
      bd.classList.remove("hidden");
      void card.offsetWidth;
      if (window.stormSyncAllSelects) window.stormSyncAllSelects(card);
      if (window.STORM_PRISM && window.STORM_PRISM.ModalStack && typeof window.STORM_PRISM.ModalStack.push === "function") {
        window.STORM_PRISM.ModalStack.push("storm-main-modal", () => {
          this.closeModal();
          return true;
        });
      }

      // Focus trap (Tab / Shift+Tab stays inside active modal card)
      const onTrapKey = (ev) => {
        if (ev.key !== "Tab") return;
        if (document.getElementById("stormSelectPortal")) return;
        const focusables = Array.from(
          card.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]):not(.storm-select-native), [tabindex]:not([tabindex="-1"])')
        ).filter((el) => el.offsetParent !== null);
        if (!focusables.length) {
          ev.preventDefault();
          card.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey) {
          if (document.activeElement === first || !card.contains(document.activeElement)) {
            ev.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !card.contains(document.activeElement)) {
          ev.preventDefault();
          first.focus();
        }
      };
      document.addEventListener("keydown", onTrapKey, true);
      this._modalTrapCleanup = () => document.removeEventListener("keydown", onTrapKey, true);
      if (!this.isAndroid()) {
        setTimeout(() => {
          if (!bd.classList.contains("hidden") && !card.contains(document.activeElement)) {
            card.focus({ preventScroll: true });
          }
        }, 16);
      }
    },

    cleanupModalListeners() {
      if (this._modalResizeCleanup) {
        this._modalResizeCleanup();
        this._modalResizeCleanup = null;
      }
      if (this._modalKeyCleanup) {
        this._modalKeyCleanup();
        this._modalKeyCleanup = null;
      }
      if (this._modalTrapCleanup) {
        this._modalTrapCleanup();
        this._modalTrapCleanup = null;
      }
    },

    closeModal(immediate) {
      this.cleanupModalListeners();
      this._exitModalOpen = false;
      // DEF-047: Revert any hovered live-preview overrides cleanly on modal close
      const stSet = this.state && this.state.settings;
      if (stSet && this._previewHover && (this._previewHover.iconPack || this._previewHover.navStruct || this._previewHover.layoutView)) {
        document.body.setAttribute("data-struct", stSet.nav_structure || "s1");
        document.body.setAttribute("data-layout-view", stSet.layout_view || "flagship");
        document.body.setAttribute("data-icon-pack", normalizeIconPack(stSet.icon_pack));
        this.refreshPrismIcons(stSet.icon_pack);
      }
      this._previewHover = { theme: null, accent: null, font: null, iconPack: null, navStruct: null, layoutView: null };
      if (window.STORM_PRISM && window.STORM_PRISM.ModalStack && typeof window.STORM_PRISM.ModalStack.remove === "function") {
        window.STORM_PRISM.ModalStack.remove("storm-main-modal");
      }
      window.stormCloseSelectMenu && window.stormCloseSelectMenu();
      const bd = document.getElementById("modalBackdrop");
      const card = document.getElementById("modalCard");
      if (!bd || bd.classList.contains("hidden")) return;
      if (this._modalCloseTimer) { clearTimeout(this._modalCloseTimer); this._modalCloseTimer = 0; }
      const prevFocus = this._modalPrevFocus;
      this._modalPrevFocus = null;
      const finishHide = () => {
        card.style.width = "";
        card.style.height = "";
        bd.classList.remove("modal-closing");
        bd.classList.add("hidden");
        this.syncSnapMaxRect();
        if (prevFocus && prevFocus.isConnected && !this.isAndroid()) {
          try { prevFocus.focus({ preventScroll: true }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
        }
      };
      if (immediate) {
        finishHide();
        return;
      }
      bd.classList.add("modal-closing");
      this._modalCloseTimer = setTimeout(() => {
        this._modalCloseTimer = 0;
        finishHide();
      }, 160);
    },

    openExitConfirmModal() {
      if (this._exitModalOpen) {
        this.closeModal();
        return;
      }
      this.openModal(`<div class="storm-upd-head">
          <div class="storm-upd-icon-box err">
            <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" fill="var(--ico-rose)" fill-opacity="0.22" stroke="var(--ico-rose)"/><polyline points="16 17 21 12 16 7" stroke="var(--ico-orange)"/><line x1="21" y1="12" x2="9" y2="12" stroke="var(--ico-amber)"/></svg>
          </div>
          <div class="storm-upd-title-col">
            <h3>${this.esc(this.t("exit_confirm_title"))}</h3>
            <span class="storm-upd-sub">STORM READER</span>
          </div>
        </div>
        <div class="modal-body storm-upd-body">
          <p style="font-size:13.4px;line-height:1.5;color:var(--text);text-align:center">${this.esc(this.t("exit_confirm_msg"))}</p>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mExitCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-danger" id="mExitYes" type="button">${this.esc(this.t("exit_confirm_btn"))}</button>
        </div>`, "modal-sm");
      this._exitModalOpen = true;
      document.getElementById("mExitCancel").onclick = () => this.closeModal();
      document.getElementById("mExitYes").onclick = () => {
        this.closeModal(true);
        if (window.StormAndroid && window.StormAndroid.exitApp) {
          window.StormAndroid.exitApp();
        } else {
          this.ipc("win_quit");
        }
      };
      const yesBtn = document.getElementById("mExitYes");
      if (yesBtn) yesBtn.focus();
    },

    stormConfirm(message, onYes, isDanger) {
      this.openModal(`<div class="modal-head"><h3>STORM READER</h3></div>
        <div class="modal-body"><p style="font-size:13.2px;line-height:1.5;color:var(--text)">${this.esc(message)}</p></div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mNo" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d ${isDanger ? "btn-danger" : "btn-primary"}" id="mYes" type="button">${this.esc(this.t("pub_yes"))}</button>
        </div>`, "modal-sm");
      const finish = (ok) => {
        this.closeModal();
        if (ok && onYes) onYes();
      };
      document.getElementById("mNo").onclick = () => finish(false);
      document.getElementById("mYes").onclick = () => finish(true);
      const onKey = (e) => {
        if (e.key === "Enter") { e.preventDefault(); finish(true); }
      };
      window.addEventListener("keydown", onKey);
      this._modalKeyCleanup = () => window.removeEventListener("keydown", onKey);
      document.getElementById("mYes").focus();
    },

    stormPrompt(title, defaultVal, onSubmit) {
      this.openModal(`<div class="modal-head"><h3>${this.esc(title)}</h3></div>
        <div class="modal-body"><input class="storm-input" id="mPromptInp" value="${this.esc(defaultVal || "")}"/></div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-primary" id="mOk" type="button">${this.esc(this.t("save"))}</button>
        </div>`, "modal-sm");
      const inp = document.getElementById("mPromptInp");
      const submit = () => {
        const val = inp.value;
        this.closeModal();
        if (onSubmit) onSubmit(val);
      };
      document.getElementById("mCancel").onclick = () => this.closeModal();
      document.getElementById("mOk").onclick = submit;
      inp.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); submit(); }
      };
      setTimeout(() => { inp.focus(); inp.select(); }, 20);
    },

    openCreateSelfPubBookModal(defaultTitle) {
      let isDraft = false;
      this.openModal(`<div class="modal-head"><h3>${this.esc(this.t("pub_create_new"))}</h3></div>
        <div class="modal-body">
          <div class="field-block">
            <label class="hv-field-label" for="spCreateTitle">${this.esc(this.t("field_title"))}</label>
            <input class="storm-input" id="spCreateTitle" value="${this.esc(defaultTitle || "")}"/>
          </div>
          <div class="sp-create-type-grid" role="radiogroup" aria-label="${this.esc(this.t("pub_create_new"))}">
            <button class="sp-create-type-btn active" id="spTypeRegular" data-sp-draft="0" type="button" role="radio" aria-checked="true">
              <span class="sp-create-type-dot" aria-hidden="true"></span>
              <span>${this.esc(this.t("sp_create_type_regular"))}</span>
            </button>
            <button class="sp-create-type-btn" id="spTypeDraft" data-sp-draft="1" type="button" role="radio" aria-checked="false">
              <span class="sp-create-type-dot" aria-hidden="true"></span>
              <span>${this.esc(this.t("sp_create_type_draft"))}</span>
            </button>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mSpCreateCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-primary" id="mSpCreateOk" type="button">${this.esc(this.t("create"))}</button>
        </div>`, "modal-sm");
      const inp = document.getElementById("spCreateTitle");
      const typeBtns = Array.from(document.querySelectorAll(".sp-create-type-btn[data-sp-draft]"));
      const setDraft = (draftFlag) => {
        isDraft = Boolean(draftFlag);
        typeBtns.forEach((btn) => {
          const active = (btn.dataset.spDraft === "1") === isDraft;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-checked", active ? "true" : "false");
        });
      };
      typeBtns.forEach((btn) => {
        btn.onclick = () => setDraft(btn.dataset.spDraft === "1");
      });
      const submit = () => {
        const cleanTitle = String(inp ? inp.value : "").trim();
        if (!cleanTitle) {
          if (inp) inp.focus();
          return;
        }
        if (this.pub.creating || this.pub.pushing || this.pub.metaSyncing) {
          window.__stormToast && window.__stormToast("info", this.t("sp_already_running"));
          return;
        }
        this.pub.creating = true;
        this.pub.lastError = "";
        this.pub.progressPct = 15;
        this.pub.progressMsg = this.t("sp_creating_book");
        this.pub._pendingCreateTitle = cleanTitle;
        this.closeModal();
        this.render();
        this.ipc("selfpub_create_book", { title: cleanTitle, is_draft: isDraft });
      };
      document.getElementById("mSpCreateCancel").onclick = () => this.closeModal();
      document.getElementById("mSpCreateOk").onclick = submit;
      if (inp) {
        inp.onkeydown = (e) => {
          if (e.key === "Enter") { e.preventDefault(); submit(); }
        };
        setTimeout(() => { inp.focus(); inp.select(); }, 20);
      }
    },

    openCollectionModal(existing) {
      const palette = ["#8b5cf6", "#06b6d4", "#3b82f6", "#10b981", "#f59e0b", "#f97316", "#ef4444", "#ec4899"];
      const selColor = existing ? existing.color : palette[0];
      this.openModal(`<div class="modal-head"><h3>${this.esc(this.t("col_modal_title"))}</h3></div>
        <div class="modal-body">
          <div class="field-block"><label>${this.esc(this.t("col_name"))}</label><input class="storm-input" id="colName" value="${this.esc(existing ? existing.name : "")}"/></div>
          <div class="field-block"><label>${this.esc(this.t("col_desc"))}</label><textarea class="storm-textarea" id="colDesc">${this.esc(existing ? existing.description : "")}</textarea></div>
          <div class="field-block"><label>${this.esc(this.t("col_color"))}</label>
            <div class="color-swatches">${palette.map((c) => `<button class="swatch ${c === selColor ? "active" : ""}" data-sc="${c}" style="background:${c}" type="button"></button>`).join("")}</div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-primary" id="mSave" type="button">${this.esc(existing ? this.t("save") : this.t("create"))}</button>
        </div>`, "modal-sm");
      let picked = selColor;
      document.querySelectorAll("[data-sc]").forEach((s) => {
        s.onclick = () => {
          picked = s.dataset.sc;
          document.querySelectorAll("[data-sc]").forEach((x) => x.classList.toggle("active", x === s));
        };
      });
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
      this.openModal(`<div class="modal-head"><h3>${this.esc(this.t("book_details"))}</h3></div>
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field-block"><label>${this.esc(this.t("field_title"))}</label><input class="storm-input" id="bdTitle" value="${this.esc(b.title)}"/></div>
            <div class="field-block"><label>${this.esc(this.t("field_authors"))}</label><input class="storm-input" id="bdAuthors" value="${this.esc((b.authors || []).join(", "))}"/></div>
          </div>
          <div class="form-grid-2">
            <div class="field-block"><label>${this.esc(this.t("field_series"))}</label><input class="storm-input" id="bdSeries" value="${this.esc(b.series || "")}"/></div>
            <div class="field-block"><label>${this.esc(this.t("field_series_idx"))}</label><input class="storm-input" id="bdSeriesIdx" type="number" step="0.5" value="${b.series_index ?? ""}"/></div>
          </div>
          <div class="form-grid-2">
            <div class="field-block"><label>${this.esc(this.t("field_status"))}</label>
              <select class="storm-select" id="bdStatus">
                ${["unread", "reading", "to_read", "postponed", "finished", "dropped"].map((st) => `<option value="${st}" ${b.status === st ? "selected" : ""}>${this.esc(this.t("status_" + st))}</option>`).join("")}
              </select>
            </div>
            <div class="field-block"><label>${this.esc(this.t("field_rating"))}</label>
              <div class="star-picker" id="bdStars">${[1, 2, 3, 4, 5].map((i) => `<button class="star-btn ${i <= rating ? "on" : ""}" data-st="${i}" type="button">&#9733;</button>`).join("")}</div>
            </div>
          </div>
          <div class="field-block"><label>${this.esc(this.t("field_tags"))}</label><input class="storm-input" id="bdTags" value="${this.esc((b.tags || []).join(", "))}"/></div>
          <div class="field-block"><label>${this.esc(this.t("field_desc"))}</label><textarea class="storm-textarea" id="bdDesc">${this.esc(b.description || "")}</textarea></div>
          <div class="field-block"><label>${this.esc(this.t("field_collections"))}</label>
            <div class="col-checklist">${(this.state.collections || []).map((c) => `<label class="col-check-pill"><input type="checkbox" data-bdc="${c.id}" ${selCols.has(c.id) ? "checked" : ""}/> ${this.esc(c.name)}</label>`).join("")}</div>
            <div style="display:flex;gap:6px;margin-top:6px">
              <input class="storm-input" id="bdNewCol" style="flex:1;height:32px" placeholder="${this.esc(this.t("new_col_inline_ph"))}"/>
              <button class="btn-3d btn-sm btn-emerald" id="bdAddColBtn" type="button">+ ${this.esc(this.t("create"))}</button>
            </div>
          </div>
          <div style="font-size:11px;color:var(--muted);font-family:var(--mono-family);word-break:break-all">${this.esc(b.file_path)}</div>
        </div>
        <div class="modal-foot">
          <button class="btn-3d btn-sm btn-ghost" id="bdCoverBtn" type="button">${this.esc(this.t("change_cover"))}</button>
          <button class="btn-3d btn-ghost" id="mCancel" type="button">${this.esc(this.t("cancel"))}</button>
          <button class="btn-3d btn-primary" id="mSave" type="button">${this.esc(this.t("save"))}</button>
        </div>`, "modal-lg");

      document.getElementById("mCancel").onclick = () => this.closeModal();
      document.getElementById("bdCoverBtn").onclick = () => { this._forceCoverReload = true; this.ipc("pick_book_cover", { id: b.id }); };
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

    updateAppearancePreview() {
      const preview = document.getElementById("appearancePreview");
      if (!preview) return;
      const s = this.state.settings || {};
      const hv = this._previewHover || {};
      const themes = window.STORM_THEMES || [];
      const fonts = window.STORM_UI_FONTS || [];
      const themeId = normalizeThemeId(hv.theme || s.theme || "day");
      const themeObj = themes.find((th) => th.id === themeId) || themes[0];
      const accentHex = (hv.accent || s.accent || "#8B5CF6").toUpperCase();
      const accObj = (window.STORM_ACCENTS || []).find((a) => a.hex.toUpperCase() === accentHex);
      const rgb = accObj ? accObj.rgb : "139, 92, 246";
      const PREV_GRADS = {
        "#8B5CF6": ["#7c3aed", "#6d28d9"],
        "#06B6D4": ["#0e7490", "#155e75"],
        "#3B82F6": ["#2563eb", "#1d4ed8"],
        "#6366F1": ["#4f46e5", "#4338ca"],
        "#14B8A6": ["#0f766e", "#115e59"],
        "#10B981": ["#047857", "#065f46"],
        "#84CC16": ["#4d7c0f", "#3f6212"],
        "#F59E0B": ["#b45309", "#92400e"],
        "#F97316": ["#c2410c", "#9a3412"],
        "#EF4444": ["#dc2626", "#b91c1c"],
        "#F43F5E": ["#e11d48", "#be123c"],
        "#EC4899": ["#db2777", "#be185d"],
        "#E2E8F0": ["#475569", "#334155"],
      };
      const prevGrad = PREV_GRADS[accentHex] || ["#7c3aed", "#6d28d9"];
      const accFg = "#ffffff";
      preview.style.setProperty("--prev-btn-top", prevGrad[0]);
      preview.style.setProperty("--prev-btn-bot", prevGrad[1]);
      const fontId = hv.font || s.font || "Century Gothic";
      const fontObj = resolveUiFont(fontId) || fonts[0];

      if (themeObj) {
        preview.setAttribute("data-preview-theme", themeObj.id);
        preview.style.setProperty("--prev-bg", themeObj.bg || "#0d0b18");
        preview.style.setProperty("--prev-bg-2", themeObj.bg2 || "#141026");
        preview.style.setProperty("--prev-surface", themeObj.surface || "#191330");
        preview.style.setProperty("--prev-surface-2", themeObj.surface2 || "rgba(38, 30, 70, 0.78)");
        preview.style.setProperty("--prev-text", themeObj.text || "#f8fafc");
        preview.style.setProperty("--prev-muted", themeObj.muted || "#b5a9d8");
        preview.style.setProperty("--prev-border", themeObj.border || "rgba(139, 92, 246, 0.28)");
      }
      preview.style.setProperty("--prev-accent", accentHex);
      preview.style.setProperty("--prev-accent-rgb", rgb);
      preview.style.setProperty("--prev-accent-fg", accFg);
      if (fontObj) preview.style.setProperty("--prev-font", fontObj.css);

      const sampleEl = document.getElementById("previewFontSample");
      if (sampleEl && fontObj) sampleEl.textContent = fontObj.label;

      const badge = document.getElementById("previewStateBadge");
      if (badge) {
        const isHover = Boolean(hv.theme || hv.accent || hv.font || hv.iconPack || hv.navStruct || hv.layoutView);
        badge.classList.toggle("is-hovering", isHover);
        const prefix = this.t(isHover ? "preview_hover_badge" : "preview_active_badge");
        const effPack = normalizeIconPack(hv.iconPack || s.icon_pack);
        badge.textContent = `${prefix}: ${themeObj ? themeObj.label : themeId.toUpperCase()} - ${accentHex} - ${fontObj ? fontObj.label : fontId} - ${this.t("ipack_" + effPack)}`;
      }
    },

    openSettingsModal() {
      const s = this.state.settings;
      if (this.settingsTab === "library") this.settingsTab = "system";
      if (!["appearance", "system", "backup", "about"].includes(this.settingsTab)) {
        this.settingsTab = "appearance";
      }
      this._previewHover = { theme: null, accent: null, font: null, iconPack: null, navStruct: null, layoutView: null };
      const tab = this.settingsTab;
      const themes = window.STORM_THEMES || [];
      const accents = window.STORM_ACCENTS || [];
      const fonts = window.STORM_UI_FONTS || [];
      const langs = window.STORM_LANGS || [];
      const isAnd = this.isAndroid();

      const ICO = {
        settings: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" fill="var(--ico-cyan)" fill-opacity="0.34" stroke="var(--ico-cyan)"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.84 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" fill="var(--ico-violet)" fill-opacity="0.18" stroke="var(--ico-violet)"/></svg>`,
        palette: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke="var(--ico-pink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.12-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z" fill="var(--ico-pink)" fill-opacity="0.22"/><circle cx="13.5" cy="6.5" r="1.2" fill="var(--ico-amber)" stroke="none"/><circle cx="17.5" cy="10.5" r="1.2" fill="var(--ico-emerald)" stroke="none"/><circle cx="8.5" cy="7.5" r="1.2" fill="var(--ico-rose)" stroke="none"/><circle cx="6.5" cy="12.5" r="1.2" fill="var(--ico-sky)" stroke="none"/></svg>`,
        library: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h5.5A3.5 3.5 0 0 1 12 8v12a2.5 2.5 0 0 0-2.5-2.5H3z" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><path d="M21 4.5h-5.5A3.5 3.5 0 0 0 12 8v12a2.5 2.5 0 0 1 2.5-2.5H21z" fill="var(--ico-orange)" fill-opacity="0.24" stroke="var(--ico-orange)"/></svg>`,
        sliders: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="21" y1="4" x2="14" y2="4" stroke="var(--ico-sky)"/><line x1="10" y1="4" x2="3" y2="4" stroke="var(--ico-sky)"/><line x1="14" y1="2" x2="14" y2="6" stroke="var(--ico-sky)"/><line x1="21" y1="12" x2="12" y2="12" stroke="var(--ico-amber)"/><line x1="8" y1="12" x2="3" y2="12" stroke="var(--ico-amber)"/><line x1="8" y1="10" x2="8" y2="14" stroke="var(--ico-amber)"/><line x1="21" y1="20" x2="16" y2="20" stroke="var(--ico-emerald)"/><line x1="12" y1="20" x2="3" y2="20" stroke="var(--ico-emerald)"/><line x1="16" y1="18" x2="16" y2="22" stroke="var(--ico-emerald)"/></svg>`,
        database: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke="var(--ico-emerald)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" fill="var(--ico-teal)" fill-opacity="0.22"/><ellipse cx="12" cy="5" rx="9" ry="3" fill="var(--ico-emerald)" fill-opacity="0.30"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" stroke="var(--ico-cyan)"/></svg>`,
        info: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke="var(--ico-sky)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-sky)" fill-opacity="0.22"/><line x1="12" y1="16" x2="12" y2="12" stroke="var(--ico-indigo)" stroke-width="2.4"/><circle cx="12" cy="8" r="1.2" fill="var(--ico-cyan)" stroke="none"/></svg>`,
        languages: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6" stroke="var(--ico-sky)"/><path d="m4 14 6-6 2-3" stroke="var(--ico-sky)"/><path d="M2 5h12" stroke="var(--ico-cyan)"/><path d="M7 2h1" stroke="var(--ico-cyan)"/><path d="m22 22-5-10-5 10" stroke="var(--ico-violet)"/><path d="M14 18h6" stroke="var(--ico-pink)"/></svg>`,
        zoomIn: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-cyan)" stroke-width="2.4"/><line x1="11" y1="8" x2="11" y2="14" stroke="var(--ico-emerald)"/><line x1="8" y1="11" x2="14" y2="11" stroke="var(--ico-emerald)"/></svg>`,
        monitor: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" fill="var(--ico-indigo)" fill-opacity="0.24" stroke="var(--ico-indigo)"/><line x1="8" y1="21" x2="16" y2="21" stroke="var(--ico-cyan)"/><line x1="12" y1="17" x2="12" y2="21" stroke="var(--ico-cyan)"/></svg>`,
        moonStar: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" fill="var(--ico-amber)" fill-opacity="0.28" stroke="var(--ico-amber)"/><path d="M19 3v4" stroke="var(--ico-violet)"/><path d="M21 5h-4" stroke="var(--ico-sky)"/></svg>`,
        droplet: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill="var(--ico-pink)" fill-opacity="0.30" stroke="var(--ico-pink)"/><path d="M9.5 14.5a3 3 0 0 0 3 2.5" stroke="var(--ico-cyan)" stroke-width="1.8"/></svg>`,
        type: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7" stroke="var(--ico-orange)"/><line x1="9" y1="20" x2="15" y2="20" stroke="var(--ico-rose)"/><line x1="12" y1="4" x2="12" y2="20" stroke="var(--ico-amber)"/></svg>`,
        cpu: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" fill="var(--ico-emerald)" fill-opacity="0.20" stroke="var(--ico-emerald)"/><rect x="9" y="9" width="6" height="6" fill="var(--ico-lime)" fill-opacity="0.32" stroke="var(--ico-lime)"/><line x1="9" y1="1" x2="9" y2="4" stroke="var(--ico-cyan)"/><line x1="15" y1="1" x2="15" y2="4" stroke="var(--ico-cyan)"/><line x1="9" y1="20" x2="9" y2="23" stroke="var(--ico-cyan)"/><line x1="15" y1="20" x2="15" y2="23" stroke="var(--ico-cyan)"/><line x1="20" y1="9" x2="23" y2="9" stroke="var(--ico-cyan)"/><line x1="20" y1="14" x2="23" y2="14" stroke="var(--ico-cyan)"/><line x1="1" y1="9" x2="4" y2="9" stroke="var(--ico-cyan)"/><line x1="1" y1="14" x2="4" y2="14" stroke="var(--ico-cyan)"/></svg>`,
        activity: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="18" rx="3" fill="var(--ico-cyan)" fill-opacity="0.14" stroke="var(--ico-sky)"/><polyline points="20 12 17 12 14.5 18 9.5 6 7 12 4 12" stroke="var(--ico-emerald)"/></svg>`,
        folder: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" fill="var(--ico-amber)" fill-opacity="0.24" stroke="var(--ico-amber)"/><line x1="8" y1="15" x2="15" y2="15" stroke="var(--ico-orange)"/></svg>`,
        downloadBtn: `<svg class="storm-ico" data-solid-btn-icon="1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
        uploadBtn: `<svg class="storm-ico" data-solid-btn-icon="1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.5"/><path d="M12 15V3m0 0-4.5 4.5M12 3l4.5 4.5"/></svg>`,
        importBtn: `<svg class="storm-ico" data-solid-btn-icon="1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5"/></svg>`,
        shield: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/><path d="m9 12 2 2 4-4" stroke="var(--ico-cyan)" stroke-width="2.2"/></svg>`,
        layers: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2" fill="var(--ico-sky)" fill-opacity="0.28" stroke="var(--ico-sky)"/><polyline points="2 12 12 17 22 12" stroke="var(--ico-violet)"/><polyline points="2 17 12 22 22 17" stroke="var(--ico-pink)"/></svg>`,
        server: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2" fill="var(--ico-indigo)" fill-opacity="0.22" stroke="var(--ico-indigo)"/><rect x="2" y="14" width="20" height="8" rx="2" fill="var(--ico-sky)" fill-opacity="0.22" stroke="var(--ico-sky)"/><circle cx="6" cy="6" r="1.1" fill="var(--ico-emerald)" stroke="none"/><circle cx="6" cy="18" r="1.1" fill="var(--ico-amber)" stroke="none"/></svg>`,
        heart: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="var(--ico-rose)" fill-opacity="0.28" stroke="var(--ico-rose)"/><circle cx="9.5" cy="9.5" r="1.2" fill="var(--ico-pink)" stroke="none"/></svg>`,
        globe: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><line x1="2" y1="12" x2="22" y2="12" stroke="var(--ico-sky)"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke="var(--ico-sky)"/></svg>`,
        extLink: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="var(--ico-indigo)"/><polyline points="15 3 21 3 21 9" stroke="var(--ico-sky)"/><line x1="10" y1="14" x2="21" y2="3" stroke="var(--ico-cyan)"/></svg>`,
        wrench: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill="var(--ico-teal)" fill-opacity="0.24" stroke="var(--ico-teal)"/><circle cx="6.5" cy="17.5" r="1.1" fill="var(--ico-cyan)" stroke="none"/></svg>`,
        target: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" stroke="var(--ico-amber)"/><circle cx="12" cy="12" r="5" stroke="var(--ico-orange)"/><circle cx="12" cy="12" r="1.6" fill="var(--ico-rose)" stroke="none"/></svg>`,
        searchBtn: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>`,
        trashBtn: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18" stroke="var(--ico-amber)"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke="var(--ico-orange)"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" fill="var(--ico-rose)" fill-opacity="0.22" stroke="var(--ico-rose)"/><line x1="10" y1="11" x2="10" y2="17" stroke="var(--ico-pink)"/><line x1="14" y1="11" x2="14" y2="17" stroke="var(--ico-pink)"/></svg>`,
        dupsBtn: `<svg class="storm-ico" data-solid-btn-icon="1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
        linkBtn: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" fill="var(--ico-sky)" fill-opacity="0.20" stroke="var(--ico-sky)"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke="var(--ico-teal)"/></svg>`,
        fileBtn: `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="var(--ico-indigo)" fill-opacity="0.22" stroke="var(--ico-indigo)"/><polyline points="14 2 14 8 20 8" stroke="var(--ico-cyan)"/></svg>`,
      };

      const curLangVal = (!s.language || s.language === "auto") ? "auto" : s.language;
      const osCode = this.detectOsLangFromState();
      const osPack = langs.find((l) => l.code === osCode) || langs.find((l) => l.code === "en") || { label: "English", endonym: "English" };
      const autoLangLabel = `${this.t("lang_auto_os")} - ${osPack.endonym || osPack.label}`;
      const activeFontObj = resolveUiFont(s.font);
      const activeFontId = activeFontObj ? activeFontObj.id : "Century Gothic";
      const curScaleRaw = Number(s.ui_scale || 0);
      const scaleValues = [75, 85, 100, 115, 125, 150, 175, 200];
      const curScaleVal = curScaleRaw <= 0.01 ? "auto" : String(scaleValues.reduce((best, v) => Math.abs(v - curScaleRaw * 100) < Math.abs(best - curScaleRaw * 100) ? v : best, 100));

      let body = "";
      if (tab === "appearance") {
        body = `<div class="settings-section-card">
            <div class="settings-grid">
              <div class="settings-form-row">
                <label class="settings-form-label">${ICO.languages}<span>${this.esc(this.t("set_language"))}</span></label>
                <select class="storm-select" id="setLang" data-ss-title="${this.esc(this.t("set_language"))}">
                  <option value="auto" ${curLangVal === "auto" ? "selected" : ""}>${this.esc(autoLangLabel)}</option>
                  ${langs.map((l) => `<option value="${l.code}" ${curLangVal === l.code ? "selected" : ""}>${this.esc(l.label)}</option>`).join("")}
                </select>
              </div>
              <div class="settings-form-row">
                <label class="settings-form-label">${ICO.zoomIn}<span>${this.esc(this.t("set_scale"))}</span></label>
                <select class="storm-select" id="setScale" data-ss-title="${this.esc(this.t("set_scale"))}">
                  <option value="auto" ${curScaleVal === "auto" ? "selected" : ""}>${this.esc(this.t("scale_auto"))}</option>
                  ${scaleValues.map((v) => `<option value="${v}" ${curScaleVal === String(v) ? "selected" : ""}>${v}%</option>`).join("")}
                </select>
              </div>
            </div>
          </div>

          <div class="settings-section-card" id="appearancePreviewWrap">
            <div class="settings-section-head">
              <span class="settings-section-title">${ICO.monitor}<span>${this.esc(this.t("preview_title"))}</span></span>
              <span style="display:inline-flex;align-items:center;gap:6px">
                <span class="tabular storm-design-badge" data-design-system="STORM PRISM">STORM PRISM</span>
                <span class="preview-state-badge" id="previewStateBadge">STORM MIDNIGHT</span>
              </span>
            </div>
            <div class="appearance-preview-card" id="appearancePreview" data-preview-theme="${this.esc(normalizeThemeId(s.theme || "midnight"))}">
              <div class="ap-titlebar">
                <span class="ap-tb-left"><span class="ap-logo-dot"></span><span>STORM READER</span><span class="ap-live-pill">LIVE</span></span>
                <span class="ap-win-dots" aria-hidden="true"><span></span><span></span><span></span></span>
              </div>
              <div class="ap-body">
                <div class="ap-sidebar">
                  <div class="ap-nav active"><span class="ap-nav-dot"></span><span>${this.esc(this.t("nav_all"))}</span></div>
                  <div class="ap-nav"><span class="ap-nav-dot"></span><span>${this.esc(this.t("nav_reading"))}</span></div>
                </div>
                <div class="ap-main">
                  <div class="ap-main-top">
                    <div style="min-width:0">
                      <div class="ap-eyebrow">${this.esc(this.t("continue_reading"))}</div>
                      <div class="ap-book-title">STORM READER</div>
                    </div>
                    <span class="ap-font-sample" id="previewFontSample">Century Gothic</span>
                  </div>
                  <div class="ap-bar-track"><div class="ap-bar-fill"></div></div>
                  <div class="ap-actions">
                    <div class="ap-btn-group">
                      <span class="ap-btn-primary">${this.esc(this.t("preview_sample_read"))}</span>
                      <span class="ap-btn-ghost">${this.esc(this.t("preview_sample_details"))}</span>
                    </div>
                    <span class="ap-meta tabular">EPUB - 68%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="settings-section-card">
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.moonStar}<span>${this.esc(this.t("set_theme"))}</span></label>
              <div class="hyp-option-grid hyp-grid-themes" id="themeChips">
                ${themes.map((th) => `<button class="theme-chip ${normalizeThemeId(s.theme) === th.id ? "active" : ""}" data-theme="${th.id}" type="button"><span class="theme-swatch" style="background:${th.swatch || th.bg2}"></span><span>${this.esc(th.label)}</span></button>`).join("")}
              </div>
            </div>
          </div>

          <div class="settings-section-card">
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.droplet}<span>${this.esc(this.t("set_accent"))}</span></label>
              <div class="hyp-option-grid hyp-grid-accents" id="accentDots">
                ${accents.map((a) => `<button class="accent-dot ${a.hex.toLowerCase() === (s.accent || "").toLowerCase() ? "active" : ""}" data-accent="${a.hex}" style="background:${a.hex}" title="${this.esc(a.id ? this.t("accent_" + a.id) : a.label)}" aria-label="${this.esc(a.id ? this.t("accent_" + a.id) : a.label)}" type="button"></button>`).join("")}
              </div>
            </div>
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.type}<span>${this.esc(this.t("set_font"))}</span></label>
              <div class="hyp-option-grid hyp-grid-fonts" id="fontPills">
                ${fonts.map((f) => `<button class="font-pill ${activeFontId === f.id ? "active" : ""}" data-font="${f.id}" style="font-family:${this.esc(f.css)}" type="button">${this.esc(f.label)}</button>`).join("")}
              </div>
            </div>
          </div>

          <div class="settings-section-card">
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.layers}<span>${this.esc(this.t("set_nav_struct"))}</span></label>
              <div class="hyp-option-grid hyp-grid-5" id="navStructGrid">
                ${["s1", "s2", "s3", "s4", "s5"].map((st) => `<button class="hyp-opt-btn ${(s.nav_structure || "s1") === st ? "active" : ""}" data-nav-struct="${st}" type="button">${this.esc(this.t("struct_" + st))}</button>`).join("")}
              </div>
            </div>
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.palette}<span>${this.esc(this.t("set_icon_pack"))}</span></label>
              <div class="hyp-option-grid" id="iconPackGrid">
                ${PRISM_ICON_PACKS.map((ip) => `<button class="hyp-opt-btn ${normalizeIconPack(s.icon_pack) === ip ? "active" : ""}" data-icon-pack="${ip}" type="button">${(window.STORM_PRISM && window.STORM_PRISM.PrismIcons && typeof window.STORM_PRISM.PrismIcons.render === "function") ? window.STORM_PRISM.PrismIcons.render("reader", 20, ip) : ""}<span>${this.esc(this.t("ipack_" + ip))}</span></button>`).join("")}
              </div>
            </div>
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.sliders}<span>${this.esc(this.t("set_layout_view"))}</span></label>
              <div class="hyp-option-grid hyp-grid-4" id="layoutViewGrid">
                ${["flagship", "compact", "minimal", "cybergrid"].map((lv) => `<button class="hyp-opt-btn ${(s.layout_view || "flagship") === lv ? "active" : ""}" data-layout-view="${lv}" type="button">${this.esc(this.t("lview_" + lv))}</button>`).join("")}
              </div>
            </div>
            <div class="st-slider-card" id="glassBlurCard" style="margin-top:8px">
              <div class="st-slider-head">
                <label class="settings-form-label" for="setGlassBlur">${ICO.sliders}<span>${this.esc(this.t("set_glass_blur"))}</span></label>
                <span class="st-slider-val tabular" id="lblGlassBlurVal">${Math.max(0, Math.min(28, Math.round(Number.isFinite(Number(s.glass_blur)) ? Number(s.glass_blur) : 18)))} px</span>
              </div>
              <div class="st-range-wrap">
                <input class="st-range" id="setGlassBlur" type="range" min="0" max="28" step="1" value="${Math.max(0, Math.min(28, Math.round(Number.isFinite(Number(s.glass_blur)) ? Number(s.glass_blur) : 18)))}"/>
                <div class="st-range-ticks" aria-hidden="true"><i class="is-major"></i><i></i><i class="is-major"></i><i></i><i class="is-major"></i><i></i><i class="is-major"></i><i></i><i class="is-major"></i></div>
              </div>
            </div>
            <div class="toggle-stack" style="margin-top:8px">
              <label class="hv-switch-card st-toggle-card" for="setGlassEnabled">
                <span class="hv-switch-card-meta">
                  <span class="hv-switch-card-title">${this.esc(this.t("set_glass_enabled"))}</span>
                  <span class="hv-switch-card-desc">${this.esc(this.t("set_glass_enabled_desc"))}</span>
                </span>
                <input type="checkbox" class="hv-switch-input" id="setGlassEnabled" ${s.glass_enabled !== false ? "checked" : ""}/>
              </label>
              <label class="hv-switch-card st-toggle-card" for="setDotGridEnabled">
                <span class="hv-switch-card-meta">
                  <span class="hv-switch-card-title">${this.esc(this.t("set_dot_grid"))}</span>
                  <span class="hv-switch-card-desc">${this.esc(this.t("set_dot_grid_desc"))}</span>
                </span>
                <input type="checkbox" class="hv-switch-input" id="setDotGridEnabled" ${s.dot_grid_enabled !== false ? "checked" : ""}/>
              </label>
              <label class="hv-switch-card st-toggle-card">
                <span class="hv-switch-card-meta">
                  <span class="hv-switch-card-title">${this.esc(this.t("set_icon_only"))}</span>
                  <span class="hv-switch-card-desc">${this.esc(this.t("set_icon_only_desc"))}</span>
                </span>
                <input type="checkbox" class="hv-switch-input" id="setIconOnly" ${s.icon_only_nav ? "checked" : ""}/>
              </label>
              <label class="hv-switch-card st-toggle-card">
                <span class="hv-switch-card-meta">
                  <span class="hv-switch-card-title">${this.esc(this.t("set_reduced_motion"))}</span>
                  <span class="hv-switch-card-desc">${this.esc(this.t("set_reduced_motion_desc"))}</span>
                </span>
                <input type="checkbox" class="hv-switch-input" id="setReducedMotion" ${s.reduced_motion ? "checked" : ""}/>
              </label>
            </div>
          </div>`;
      } else if (tab === "system") {
        const hasPerm = isAnd && window.StormAndroid && window.StormAndroid.hasStoragePermission ? Boolean(window.StormAndroid.hasStoragePermission()) : false;
        body = `<div class="settings-section-card">
            <div class="settings-section-head">
              <span class="settings-section-title">${ICO.cpu}<span>${this.esc(this.t("sys_common_title"))}</span></span>
            </div>
            <div class="toggle-stack">
              <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_sync_ecosystem"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_sync_ecosystem_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setSyncEco" ${s.sync_ecosystem_profile !== false ? "checked" : ""}/></label>
              ${isAnd ? "" : `<label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_close_to_tray"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_close_to_tray_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setCloseToTray" ${s.close_to_tray !== false ? "checked" : ""}/></label>`}
              ${isAnd ? "" : `<label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_always_on_top"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_always_on_top_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setAlwaysOnTop" ${s.always_on_top ? "checked" : ""}/></label>`}
              <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_autoupdate"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_autoupdate_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setAutoUpd" ${s.auto_check_updates ? "checked" : ""}/></label>
            </div>
            ${isAnd ? "" : `<div class="sys-btn-row"><button class="btn-3d btn-ghost" id="btnOpenDataDir" type="button">${ICO.folder}<span>${this.esc(this.t("open_data_folder"))}</span></button><button class="btn-3d btn-ghost" id="btnOpenHotkeysSys" type="button">${ICO.sliders}<span>${this.esc(this.t("hotkeys_btn"))}</span></button></div>`}
            <div class="sys-path-line"><span class="hv-field-label">${this.esc(this.t("data_folder"))}:</span> <code>${this.esc(this.state.data_dir)}</code> ${this.state.is_portable ? "(" + this.esc(this.t("portable_mode")) + ")" : ""}</div>
          </div>
          <div class="settings-section-card">
            <div class="settings-section-head">
              <span class="settings-section-title">${ICO.activity}<span>${this.esc(this.t("sys_app_title"))}</span></span>
            </div>
            <div class="settings-form-row">
              <label class="settings-form-label">${ICO.target}<span>${this.esc(this.t("set_daily_goal"))}</span></label>
              <input class="storm-input" id="setGoal" type="number" min="5" max="600" value="${s.daily_goal_minutes || 30}"/>
            </div>
            <div class="toggle-stack">
              <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_skip_dup"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_skip_dup_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setSkipDup" ${s.skip_duplicates ? "checked" : ""}/></label>
              <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_autoscan"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_autoscan_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setAutoScan" ${s.auto_scan_on_start ? "checked" : ""}/></label>
              <label class="hv-switch-card st-toggle-card"><span class="hv-switch-card-meta"><span class="hv-switch-card-title">${this.esc(this.t("set_scan_recursive_default"))}</span><span class="hv-switch-card-desc">${this.esc(this.t("set_scan_recursive_default_desc"))}</span></span><input type="checkbox" class="hv-switch-input" id="setScanRecDef" ${s.scan_recursive_default !== false ? "checked" : ""}/></label>
            </div>
            <div class="sys-btn-row">
              <button class="btn-3d btn-sm btn-ghost" id="btnCheckMissing" type="button">${ICO.searchBtn}<span>${this.esc(this.t("btn_check_missing"))}</span></button>
              <button class="btn-3d btn-sm btn-danger" id="btnRemoveMissing" type="button">${ICO.trashBtn}<span>${this.esc(this.t("btn_remove_missing"))}</span></button>
              <button class="btn-3d btn-sm btn-primary" id="btnFindDups" type="button">${ICO.dupsBtn}<span>${this.esc(this.t("btn_find_dups"))}</span></button>
              ${isAnd ? "" : `<button class="btn-3d btn-sm btn-ghost" id="btnSetAssoc" type="button">${ICO.linkBtn}<span>${this.esc(this.t("set_assoc_btn"))}</span></button>`}
            </div>
            ${isAnd ? `<div style="font-size:12.4px;color:${hasPerm ? "var(--ok-color)" : "var(--amber)"}">${this.esc(this.t(hasPerm ? "mobile_storage_granted" : "mobile_storage_missing"))}</div>
              ${!hasPerm ? `<button class="btn-3d btn-primary btn-sm" id="btnGrantStorage" type="button" style="align-self:flex-start">${this.esc(this.t("mobile_storage_grant"))}</button>` : ""}`
              : `<div style="font-size:12px;color:var(--muted);line-height:1.45">${this.esc(this.t("set_assoc_desc"))}</div>`}
          </div>`;
      } else if (tab === "backup") {
        body = `<div class="settings-section-card">
            <div class="settings-section-head">
              <span class="settings-section-title">${ICO.shield}<span>${this.esc(this.t("backup_common_title"))}</span></span>
            </div>
            <div class="sys-btn-row">
              <button class="btn-3d btn-primary" id="btnExpBak" type="button">${ICO.uploadBtn}<span>${this.esc(this.t("export_backup"))}</span></button>
              <button class="btn-3d btn-emerald" id="btnImpBak" type="button">${ICO.importBtn}<span>${this.esc(this.t("import_backup"))}</span></button>
            </div>
          </div>
          <div class="settings-section-card">
            <div class="settings-section-head">
              <span class="settings-section-title">${ICO.layers}<span>${this.esc(this.t("backup_app_title"))}</span></span>
            </div>
            <p style="font-size:12.2px;color:var(--muted);line-height:1.5">${this.esc(this.t("backup_desc"))}</p>
            <div class="sys-btn-row">
              <button class="btn-3d btn-sm btn-ghost" id="btnExpCsv" type="button">${ICO.fileBtn}<span>${this.esc(this.t("btn_export_csv"))}</span></button>
              <button class="btn-3d btn-sm btn-ghost" id="btnExpJson" type="button">${ICO.fileBtn}<span>${this.esc(this.t("btn_export_json"))}</span></button>
            </div>
          </div>`;
      } else if (tab === "about") {
        const cleanVer = String(this.state.version || "").replace(/^[vV]/, "");
        const platLabel = isAnd ? "Android" : "Windows x64";
        const engineLabel = isAnd ? "Rust + Android WebView" : "Rust + WebView2";
        const modeLabel = this.t(this.state.is_portable ? "portable_mode" : "mode_installed");
        const aliveCnt = (this.state.books || []).filter((b) => b.status !== "trash").length;
        body = `<div class="about-header">
            <img class="about-icon" src="/icon.png" alt="STORM READER" width="64" height="64"/>
            <div class="about-header-copy">
              <div class="about-title"><span class="brand-storm">STORM</span> READER</div>
              <div id="aboutVersion" class="about-version-line tabular">${this.esc(cleanVer)}</div>
              <p id="aboutDesc" class="about-desc">${this.esc(this.t("about_desc"))}</p>
              <div class="about-head-actions">
                <button class="btn-3d btn-primary btn-sm" id="btnCheckUpdatesAbout" type="button">${ICO.downloadBtn}<span>${this.esc(this.t("check_updates"))}</span></button>
                <button class="btn-3d btn-ghost btn-sm" id="btnOpenHotkeysAbout" type="button">${ICO.sliders}<span>${this.esc(this.t("hotkeys_btn"))}</span></button>
                <button class="btn-3d btn-ghost btn-sm" data-about-url="https://stormgamesworld.ru/programs?repo=STORM_READER" type="button">${ICO.globe}<span>STORM GAMES WORLD</span></button>
                <button class="btn-3d btn-ghost btn-sm" data-about-url="https://github.com/ReiKatari/STORM_READER" type="button">${ICO.extLink}<span>GitHub</span></button>
              </div>
            </div>
          </div>
          <div id="aboutSysCard" class="about-sys-grid">
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_design"))}</span><strong class="about-sys-val">STORM MONOLITH</strong></div>
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_platform"))}</span><strong class="about-sys-val">${this.esc(platLabel)}</strong></div>
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_engine"))}</span><strong class="about-sys-val">${this.esc(engineLabel)}</strong></div>
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_mode"))}</span><strong class="about-sys-val">${this.esc(modeLabel)}</strong></div>
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_protection"))}</span><strong class="about-sys-val">${isAnd ? "SHA-256-CTR + HMAC" : "DPAPI + SHA-256"}</strong></div>
            <div class="about-sys-tile"><span class="about-sys-lbl">${this.esc(this.t("about_sys_books"))}</span><strong class="about-sys-val tabular">${aliveCnt}</strong></div>
          </div>
          <div class="about-ack-card">
            <strong class="about-ack-title">${this.esc(this.t("ack_title"))}</strong>
            <p class="about-ack-line">Rust, tao, wry, axum, tokio, zip, quick-xml, encoding_rs, chardetng, image, reqwest (MIT/Apache-2.0), Mozilla PDF.js (Apache-2.0), Three.js (MIT), Piper Voices &amp; ONNX Runtime Web (MIT), DjVu.js (GPL-2.0), SelfPub (ReadEra, Calibre, Foliate, KOReader - UX) - STORM MONOLITH. See THIRD_PARTY_NOTICES.md.</p>
          </div>`;
      }

      const tabDefs = [
        ["appearance", ICO.palette],
        ["system", ICO.sliders],
        ["backup", ICO.database],
        ["about", ICO.info],
      ];

      const modalHtml = `<div class="m-resize mrg-n" data-mdir="n"></div>
        <div class="m-resize mrg-s" data-mdir="s"></div>
        <div class="m-resize mrg-w" data-mdir="w"></div>
        <div class="m-resize mrg-e" data-mdir="e"></div>
        <div class="m-resize mrg-se" data-mdir="se"></div>
        <div class="modal-head"><h3 class="modal-title-ico">${ICO.settings}<span>${this.esc(this.t("settings_title"))}</span></h3></div>
        <div class="modal-tabs">${tabDefs.map(([k, ic]) => `<button class="modal-tab ${tab === k ? "active" : ""}" data-stab="${k}" type="button">${ic}<span>${this.esc(this.t("tab_" + k))}</span></button>`).join("")}</div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot"><button class="btn-3d btn-primary" id="mCloseFoot" type="button">${this.esc(this.t("close"))}</button></div>`;

      const bdEl = document.getElementById("modalBackdrop");
      const existingCard = document.getElementById("modalCard");
      const alreadyOpenSettings = bdEl && !bdEl.classList.contains("hidden") && existingCard && existingCard.classList.contains("modal-settings");
      if (alreadyOpenSettings) {
        this.cleanupModalListeners();
        window.stormCloseSelectMenu && window.stormCloseSelectMenu();
        existingCard.innerHTML = modalHtml;
        if (window.stormSyncAllSelects) window.stormSyncAllSelects(existingCard);
      } else {
        this.openModal(modalHtml, "modal-settings");
      }

      const card = document.getElementById("modalCard");
      const preserveCustom = Boolean(alreadyOpenSettings && card && card.classList.contains("is-custom-sized"));
      if (!preserveCustom && card) {
        card.classList.remove("is-custom-sized");
        card.style.width = "";
        card.style.height = "";
      }

      const seHandle = card ? card.querySelector(".mrg-se") : null;
      if (seHandle) {
        seHandle.ondblclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          card.classList.remove("is-custom-sized");
          card.style.width = "";
          card.style.height = "";
          this.state.settings.settings_modal_w = 0;
          this.state.settings.settings_modal_h = 0;
          this.ipc("update_settings", this.state.settings);
        };
      }

      card.querySelectorAll(".m-resize").forEach((handle) => {
        handle.onmousedown = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.cleanupModalListeners();
          const curScale = this.effectiveUiScale();
          let dir = handle.dataset.mdir || "se";
          if (dir === "se" && document.documentElement.dir === "rtl") dir = "sw";
          const startX = ev.clientX;
          const startY = ev.clientY;
          const rect = card.getBoundingClientRect();
          const startW = rect.width / curScale;
          const startH = rect.height / curScale;
          let finalW = startW;
          let finalH = startH;
          card.classList.add("is-custom-sized");
          const onMove = (mv) => {
            const dx = (mv.clientX - startX) / curScale;
            const dy = (mv.clientY - startY) / curScale;
            const limW = Math.max(540, (window.innerWidth / curScale) - 32);
            const limH = Math.max(420, (window.innerHeight / curScale) - 32);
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
            this.cleanupModalListeners();
            this.state.settings.settings_modal_w = Math.round(finalW);
            this.state.settings.settings_modal_h = Math.round(finalH);
            this.ipc("update_settings", this.state.settings);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
          this._modalResizeCleanup = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
          };
        };
      });

      document.getElementById("mCloseFoot").onclick = () => this.closeModal();
      document.querySelectorAll("[data-stab]").forEach((b) => {
        b.onclick = () => { this.settingsTab = b.dataset.stab; this.openSettingsModal(); };
      });
      const save = (isAppearance = false) => {
        this.ipc("update_settings", Object.assign({}, this.state.settings, { explicit_appearance: Boolean(isAppearance) }));
        this.applyTheme();
        this.render();
      };

      if (tab === "appearance") {
        this.updateAppearancePreview();
        const lg = document.getElementById("setLang");
        if (lg) lg.onchange = (e) => { this.state.settings.language = e.target.value; save(true); this.openSettingsModal(); };
        const sc = document.getElementById("setScale");
        if (sc) sc.onchange = (e) => {
          const v = e.target.value;
          this.state.settings.ui_scale = v === "auto" ? 0 : Number(v) / 100;
          save(true);
        };
        const bindHoverGroup = (containerId, key, attr, onClick) => {
          const box = document.getElementById(containerId);
          if (!box) return;
          box.addEventListener("pointerover", (ev) => {
            const btn = ev.target && ev.target.closest ? ev.target.closest("[" + attr + "]") : null;
            if (!btn || !box.contains(btn)) return;
            const val = btn.getAttribute(attr);
            if (this._previewHover[key] !== val) {
              this._previewHover[key] = val;
              this.updateAppearancePreview();
            }
          });
          box.addEventListener("pointerleave", (ev) => {
            if (ev.relatedTarget && box.contains(ev.relatedTarget)) return;
            this._previewHover[key] = null;
            this.updateAppearancePreview();
          });
          box.addEventListener("focusin", (ev) => {
            const btn = ev.target && ev.target.closest ? ev.target.closest("[" + attr + "]") : null;
            if (!btn || !box.contains(btn)) return;
            this._previewHover[key] = btn.getAttribute(attr);
            this.updateAppearancePreview();
          });
          box.addEventListener("focusout", (ev) => {
            if (ev.relatedTarget && box.contains(ev.relatedTarget)) return;
            this._previewHover[key] = null;
            this.updateAppearancePreview();
          });
          box.querySelectorAll("[" + attr + "]").forEach((btn) => {
            btn.addEventListener("click", () => {
              onClick(btn.getAttribute(attr), box);
              this.updateAppearancePreview();
            });
          });
        };
        bindHoverGroup("themeChips", "theme", "data-theme", (val, box) => {
          this.state.settings.theme = val;
          box.querySelectorAll(".theme-chip").forEach((x) => x.classList.toggle("active", x.dataset.theme === val));
          save(true);
        });
        bindHoverGroup("accentDots", "accent", "data-accent", (val, box) => {
          this.state.settings.accent = val;
          box.querySelectorAll(".accent-dot").forEach((x) => x.classList.toggle("active", x.dataset.accent.toLowerCase() === val.toLowerCase()));
          save(true);
        });
        bindHoverGroup("fontPills", "font", "data-font", (val, box) => {
          this.state.settings.font = val;
          box.querySelectorAll(".font-pill").forEach((x) => x.classList.toggle("active", x.dataset.font === val));
          save(true);
        });
        document.querySelectorAll("#navStructGrid [data-nav-struct]").forEach((b) => {
          const previewStruct = () => {
            this._previewHover.navStruct = b.dataset.navStruct;
            document.body.setAttribute("data-struct", b.dataset.navStruct);
            this.updateAppearancePreview();
          };
          const revertStruct = () => {
            this._previewHover.navStruct = null;
            document.body.setAttribute("data-struct", this.state.settings.nav_structure || "s1");
            this.updateAppearancePreview();
          };
          b.addEventListener("mouseenter", previewStruct);
          b.addEventListener("focus", previewStruct);
          b.addEventListener("mouseleave", revertStruct);
          b.addEventListener("blur", revertStruct);
          b.onclick = () => {
            this.state.settings.nav_structure = b.dataset.navStruct;
            this._previewHover.navStruct = null;
            document.querySelectorAll("#navStructGrid [data-nav-struct]").forEach((x) => x.classList.toggle("active", x === b));
            save(true);
            this.updateAppearancePreview();
          };
        });
        document.querySelectorAll("#iconPackGrid [data-icon-pack]").forEach((b) => {
          const previewPack = () => {
            this._previewHover.iconPack = b.dataset.iconPack;
            document.body.setAttribute("data-icon-pack", normalizeIconPack(b.dataset.iconPack));
            this.refreshPrismIcons(b.dataset.iconPack);
            this.updateAppearancePreview();
          };
          const revertPack = () => {
            this._previewHover.iconPack = null;
            document.body.setAttribute("data-icon-pack", normalizeIconPack(this.state.settings.icon_pack));
            this.refreshPrismIcons(this.state.settings.icon_pack);
            this.updateAppearancePreview();
          };
          b.addEventListener("mouseenter", previewPack);
          b.addEventListener("focus", previewPack);
          b.addEventListener("mouseleave", revertPack);
          b.addEventListener("blur", revertPack);
          b.onclick = () => {
            this.state.settings.icon_pack = b.dataset.iconPack;
            this._previewHover.iconPack = null;
            document.querySelectorAll("#iconPackGrid [data-icon-pack]").forEach((x) => x.classList.toggle("active", x === b));
            this.refreshPrismIcons(b.dataset.iconPack);
            save(true);
            this.updateAppearancePreview();
          };
        });
        this.refreshPrismIcons(this.state.settings.icon_pack);
        document.querySelectorAll("#layoutViewGrid [data-layout-view]").forEach((b) => {
          const previewView = () => {
            this._previewHover.layoutView = b.dataset.layoutView;
            document.body.setAttribute("data-layout-view", b.dataset.layoutView);
            this.updateAppearancePreview();
          };
          const revertView = () => {
            this._previewHover.layoutView = null;
            document.body.setAttribute("data-layout-view", this.state.settings.layout_view || "flagship");
            this.updateAppearancePreview();
          };
          b.addEventListener("mouseenter", previewView);
          b.addEventListener("focus", previewView);
          b.addEventListener("mouseleave", revertView);
          b.addEventListener("blur", revertView);
          b.onclick = () => {
            this.state.settings.layout_view = b.dataset.layoutView;
            this._previewHover.layoutView = null;
            document.querySelectorAll("#layoutViewGrid [data-layout-view]").forEach((x) => x.classList.toggle("active", x === b));
            save(true);
            this.updateAppearancePreview();
          };
        });
        const ioChk = document.getElementById("setIconOnly");
        if (ioChk) ioChk.onchange = (e) => { this.state.settings.icon_only_nav = e.target.checked; save(true); };
        const rmChk = document.getElementById("setReducedMotion");
        if (rmChk) rmChk.onchange = (e) => { this.state.settings.reduced_motion = e.target.checked; save(true); };
        const gbEl = document.getElementById("setGlassBlur");
        const gbLbl = document.getElementById("lblGlassBlurVal");
        if (gbEl) {
          gbEl.addEventListener("input", (e) => {
            const val = Math.max(0, Math.min(28, Math.round(Number(e.target.value) || 0)));
            document.documentElement.style.setProperty("--st-glass-blur", val + "px");
            if (gbLbl) gbLbl.textContent = val + " px";
            if (window.stormSyncRange) window.stormSyncRange(gbEl);
          });
          gbEl.addEventListener("change", (e) => {
            const val = Math.max(0, Math.min(28, Math.round(Number(e.target.value) || 0)));
            this.state.settings.glass_blur = val;
            document.documentElement.style.setProperty("--st-glass-blur", val + "px");
            if (gbLbl) gbLbl.textContent = val + " px";
            save(true);
          });
        }
        const geChk = document.getElementById("setGlassEnabled");
        if (geChk) geChk.onchange = (e) => { this.state.settings.glass_enabled = e.target.checked; save(true); };
        const dgChk = document.getElementById("setDotGridEnabled");
        if (dgChk) dgChk.onchange = (e) => { this.state.settings.dot_grid_enabled = e.target.checked; save(true); };
        if (window.stormSyncAllRanges) window.stormSyncAllRanges(document.getElementById("modalCard"));
      }

      const gl = document.getElementById("setGoal");
      if (gl) gl.onchange = (e) => { this.state.settings.daily_goal_minutes = Number(e.target.value) || 30; save(); };
      const gs = document.getElementById("btnGrantStorage");
      if (gs) gs.onclick = () => { if (window.StormAndroid && window.StormAndroid.requestStoragePermission) window.StormAndroid.requestStoragePermission(); };
      const sd = document.getElementById("setSkipDup");
      if (sd) sd.onchange = (e) => { this.state.settings.skip_duplicates = e.target.checked; save(); };
      const as = document.getElementById("setAutoScan");
      if (as) as.onchange = (e) => { this.state.settings.auto_scan_on_start = e.target.checked; save(); };
      const sr = document.getElementById("setScanRecDef");
      if (sr) sr.onchange = (e) => { this.state.settings.scan_recursive_default = e.target.checked; save(); };
      const cm = document.getElementById("btnCheckMissing");
      if (cm) cm.onclick = () => this.ipc("scan_missing_files");
      const rm = document.getElementById("btnRemoveMissing");
      if (rm) rm.onclick = () => this.ipc("remove_missing_books");
      const fd = document.getElementById("btnFindDups");
      if (fd) fd.onclick = () => { this.closeModal(); this.ipc("find_duplicates"); };
      const se = document.getElementById("setSyncEco");
      if (se) se.onchange = (e) => {
        this.state.settings.sync_ecosystem_profile = e.target.checked;
        save();
        if (e.target.checked) this.ipc("sync_ecosystem_profile_now");
      };
      const ct = document.getElementById("setCloseToTray");
      if (ct) ct.onchange = (e) => { this.state.settings.close_to_tray = e.target.checked; save(); };
      const aot = document.getElementById("setAlwaysOnTop");
      if (aot) aot.onchange = (e) => { this.state.settings.always_on_top = e.target.checked; save(); };
      const au = document.getElementById("setAutoUpd");
      if (au) au.onchange = (e) => { this.state.settings.auto_check_updates = e.target.checked; save(); };
      const cu = document.getElementById("btnSetCheckUpd");
      if (cu) cu.onclick = () => { this._manualUpdateCheck = true; this.ipc("check_updates"); };
      const cua = document.getElementById("btnCheckUpdatesAbout");
      if (cua) cua.onclick = () => { this._manualUpdateCheck = true; this.ipc("check_updates"); };
      const odd = document.getElementById("btnOpenDataDir");
      if (odd) odd.onclick = () => this.ipc("show_in_explorer", { path: this.state.data_dir });
      const hkSys = document.getElementById("btnOpenHotkeysSys");
      if (hkSys) hkSys.onclick = () => this.openHotkeyMapModal();
      const hkAbout = document.getElementById("btnOpenHotkeysAbout");
      if (hkAbout) hkAbout.onclick = () => this.openHotkeyMapModal();
      const ba = document.getElementById("btnSetAssoc");
      if (ba) ba.onclick = () => this.ipc("associate_book_formats");
      const eb = document.getElementById("btnExpBak");
      if (eb) eb.onclick = () => this.ipc("export_backup");
      const ib = document.getElementById("btnImpBak");
      if (ib) ib.onclick = () => this.ipc("import_backup");
      const ec = document.getElementById("btnExpCsv");
      if (ec) ec.onclick = () => this.ipc("export_catalog", { format: "csv" });
      const ej = document.getElementById("btnExpJson");
      if (ej) ej.onclick = () => this.ipc("export_catalog", { format: "json" });
      card.querySelectorAll("[data-about-url]").forEach((btn) => {
        btn.onclick = () => this.ipc("open_url", { url: btn.dataset.aboutUrl });
      });
    },

    openUpdateModal(info) {
      const lang = this.lang();
      const locNotes = selectLocalizedReleaseNotes(info.notes || "", lang);
      const mdHtml = renderReleaseMd(locNotes, (x) => this.esc(x));
      const curVer = String(this.state.version || "").replace(/^[vV]/, "");
      const newVer = String(info.latest_version || "").replace(/^[vV]/, "");

      const sgwUrl = info.sgw_download_url || (info.source === "stormgamesworld" ? info.download_url : "");
      const sgwName = info.sgw_asset_name || (info.source === "stormgamesworld" ? info.asset_name : "");
      const sgwSize = Number(info.sgw_asset_size || (info.source === "stormgamesworld" ? info.asset_size : 0) || 0);
      const sgwPage = info.sgw_release_url || "https://stormgamesworld.ru/programs?repo=STORM_READER";

      const ghUrl = info.github_download_url || (info.source === "github" ? info.download_url : "");
      const ghName = info.github_asset_name || (info.source === "github" ? info.asset_name : "");
      const ghSize = Number(info.github_asset_size || (info.source === "github" ? info.asset_size : 0) || 0);
      const ghPage = info.github_release_url || `https://github.com/ReiKatari/STORM_READER/releases/tag/${newVer}`;

      const hasSgw = Boolean(sgwUrl) || info.source === "stormgamesworld";
      const hasGh = Boolean(ghUrl) || info.source === "github";
      let selected = info.source === "github" && hasGh ? "github" : (hasSgw ? "storm" : "github");

      let dateStr = "";
      if (info.published_at) {
        try {
          const d = new Date(info.published_at);
          if (!isNaN(d.getTime())) dateStr = d.toLocaleDateString(lang === "pt-BR" ? "pt-BR" : lang, { day: "2-digit", month: "short", year: "numeric" });
        } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }

      const activeMeta = () => {
        if (selected === "github") {
          return { label: "GitHub", url: ghUrl || info.download_url || "", name: ghName || info.asset_name || "", size: ghSize || Number(info.asset_size || 0), page: ghPage || info.release_url || "" };
        }
        return { label: "STORM GAMES WORLD", url: sgwUrl || info.download_url || "", name: sgwName || info.asset_name || "", size: sgwSize || Number(info.asset_size || 0), page: sgwPage || info.release_url || "" };
      };

      const renderInner = () => {
        const m = activeMeta();
        const sizeStr = m.size > 0 ? this.fmtSize(m.size) : "";
        return `<div class="storm-upd-head">
            <div class="storm-upd-icon-box">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4" stroke="var(--ico-cyan)"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/></svg>
            </div>
            <div class="storm-upd-title-col">
              <h3>${this.esc(this.t("update_available"))}</h3>
              <span class="storm-upd-sub">STORM READER</span>
            </div>
          </div>
          <div class="modal-body storm-upd-body">
            <div class="storm-upd-ver-card">
              <div class="storm-upd-ver-col">
                <span class="storm-upd-kicker">${this.esc(this.t("update_current_label"))}</span>
                <strong class="storm-upd-ver tabular">${this.esc(curVer)}</strong>
              </div>
              <div class="storm-upd-arrow">
                <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12" stroke="var(--ico-sky)"/><polyline points="12 5 19 12 12 19" stroke="var(--ico-cyan)"/></svg>
              </div>
              <div class="storm-upd-ver-col right">
                <span class="storm-upd-kicker">${this.esc(this.t("update_new_label"))}</span>
                <strong class="storm-upd-ver accent tabular">${this.esc(newVer)}</strong>
              </div>
            </div>

            <div class="upd-meta-chips">
              <span class="storm-upd-chip active"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-teal)" fill-opacity="0.22" stroke="var(--ico-teal)"/><line x1="2" y1="12" x2="22" y2="12" stroke="var(--ico-sky)"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke="var(--ico-sky)"/></svg>${this.esc(m.label)}</span>
              ${sizeStr ? `<span class="storm-upd-chip"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" fill="var(--ico-teal)" fill-opacity="0.20" stroke="var(--ico-teal)"/><ellipse cx="12" cy="5" rx="9" ry="3" fill="var(--ico-emerald)" fill-opacity="0.28" stroke="var(--ico-emerald)"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" stroke="var(--ico-cyan)"/></svg><span class="tabular">${this.esc(sizeStr)}</span></span>` : ""}
              ${dateStr ? `<span class="storm-upd-chip"><svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" fill="var(--ico-sky)" fill-opacity="0.20" stroke="var(--ico-sky)"/><line x1="16" y1="2" x2="16" y2="6" stroke="var(--ico-amber)"/><line x1="8" y1="2" x2="8" y2="6" stroke="var(--ico-amber)"/><line x1="3" y1="10" x2="21" y2="10" stroke="var(--ico-cyan)"/></svg>${this.esc(dateStr)}</span>` : ""}
            </div>

            <div class="storm-upd-kicker" style="margin-top:2px">${this.esc(this.t("update_whats_new"))}</div>
            <div class="upd-md">${mdHtml || "-"}</div>

            <div class="storm-upd-kicker">${this.esc(this.t("update_source_label"))}</div>
            <div class="storm-upd-mirrors">
              <button class="storm-upd-mirror ${selected === "github" ? "active" : ""}" data-umir="github" type="button" ${!hasGh ? "disabled" : ""}>GitHub</button>
              <button class="storm-upd-mirror ${selected === "storm" ? "active" : ""}" data-umir="storm" type="button" ${!hasSgw ? "disabled" : ""}>STORM GAMES WORLD</button>
            </div>

            <div id="updProgWrap" class="hidden storm-upd-prog">
              <div class="progress-track"><div class="progress-fill" id="updProgBar" style="width:0%"></div></div>
              <div id="updProgTxt" class="tabular" style="font-size:11.8px;margin-top:5px;color:var(--muted)"></div>
            </div>

            <button class="btn-3d btn-primary full-width storm-upd-cta" id="mUpdateNow" type="button">
              <svg class="storm-ico" data-solid-btn-icon="1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>${this.esc(this.t("update_now"))}</span>
            </button>

            <div class="storm-upd-secondary">
              <button class="btn-3d btn-ghost" id="mLater" type="button">${this.esc(this.t("update_later"))}</button>
              <button class="btn-3d btn-ghost" id="mSkipVer" type="button">${this.esc(this.t("update_skip"))}</button>
            </div>

            <button class="storm-upd-link-btn" id="mOpenRelPage" type="button">
              <svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="var(--ico-indigo)"/><polyline points="15 3 21 3 21 9" stroke="var(--ico-sky)"/><line x1="10" y1="14" x2="21" y2="3" stroke="var(--ico-cyan)"/></svg>
              <span>${this.esc(this.t("update_open_page"))}</span>
            </button>
          </div>`;
      };

      const wire = () => {
        const card = document.getElementById("modalCard");
        card.querySelectorAll("[data-umir]").forEach((b) => {
          b.onclick = () => {
            if (b.disabled) return;
            selected = b.dataset.umir;
            card.innerHTML = renderInner();
            wire();
          };
        });
        document.getElementById("mLater").onclick = () => this.closeModal();
        document.getElementById("mSkipVer").onclick = () => {
          this.state.settings.skipped_update_version = newVer;
          try { localStorage.setItem("storm_skipped_ver", newVer); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          this.ipc("update_settings", this.state.settings);
          this.updateSidebar();
          this.closeModal();
        };
        document.getElementById("mOpenRelPage").onclick = () => this.ipc("open_url", { url: activeMeta().page });
        document.getElementById("mUpdateNow").onclick = () => {
          const m = activeMeta();
          if (!m.url) {
            this.ipc("open_url", { url: m.page });
            return;
          }
          document.getElementById("updProgWrap").classList.remove("hidden");
          const btn = document.getElementById("mUpdateNow");
          btn.disabled = true;
          const sp = btn.querySelector("span");
          if (sp) sp.textContent = this.t("update_downloading");
          this.ipc("download_update", { url: m.url, asset_name: m.name });
        };
      };

      this.openModal(renderInner(), "storm-upd-modal");
      wire();
    },

    openUpdateInfoModal(mode, message) {
      const isErr = mode === "error";
      const curVer = String(this.state.version || "").replace(/^[vV]/, "");
      const bodyText = isErr
        ? (message ? this.localizeBackendText(message) : this.t("update_error_default"))
        : `${this.t("update_current_ok")}`;
      this.openModal(`<div class="storm-upd-head">
          <div class="storm-upd-icon-box ${isErr ? "err" : "ok"}">
            ${isErr
              ? `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" fill="var(--ico-rose)" fill-opacity="0.22" stroke="var(--ico-rose)"/><line x1="12" y1="8" x2="12" y2="12" stroke="var(--ico-orange)"/><circle cx="12" cy="16" r="1" fill="var(--ico-amber)" stroke="none"/></svg>`
              : `<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" fill="var(--ico-emerald)" fill-opacity="0.22" stroke="var(--ico-emerald)"/><polyline points="22 4 12 14.01 9 11.01" stroke="var(--ico-lime)"/></svg>`}
          </div>
          <div class="storm-upd-title-col">
            <h3>${this.esc(this.t(isErr ? "update_error_title" : "update_up_to_date_title"))}</h3>
            <span class="storm-upd-sub">STORM READER</span>
          </div>
        </div>
        <div class="modal-body storm-upd-body">
          ${!isErr ? `<span class="storm-upd-chip active tabular" style="align-self:flex-start">${this.esc(curVer)}</span>` : ""}
          <p style="font-size:13.2px;line-height:1.5;color:var(--text)">${this.esc(bodyText)}</p>
        </div>
        <div class="modal-foot">
          ${isErr ? `<button class="btn-3d btn-ghost" id="mUpdRetry" type="button">${this.esc(this.t("update_retry"))}</button>` : ""}
          <button class="btn-3d btn-primary" id="mCloseFoot" type="button">${this.esc(this.t("ok_btn"))}</button>
        </div>`, "modal-sm");
      const retry = document.getElementById("mUpdRetry");
      if (retry) retry.onclick = () => { this.closeModal(); this.ipc("check_updates"); };
      document.getElementById("mCloseFoot").onclick = () => this.closeModal();
    },

    toggleSidebarWidth() {
      const s = this.state.settings || {};
      const sb = document.getElementById("sidebar");
      const curStruct = s.nav_structure || document.body.dataset.struct || "s1";
      const isNarrow = Boolean(
        s.sidebar_collapsed ||
        s.icon_only_nav ||
        curStruct === "s3" ||
        document.body.classList.contains("sidebar-collapsed") ||
        document.body.classList.contains("icon-only-nav") ||
        document.body.hasAttribute("data-icon-only") ||
        (sb && sb.classList.contains("collapsed"))
      );
      if (isNarrow) {
        s.sidebar_collapsed = false;
        s.icon_only_nav = false;
        if (curStruct === "s3" || curStruct === "s2" || curStruct === "s5") {
          s.nav_structure = "s1";
        }
        document.body.removeAttribute("data-icon-only");
        document.body.classList.remove("sidebar-collapsed", "icon-only-nav");
        if (sb) sb.classList.remove("collapsed");
      } else {
        s.sidebar_collapsed = true;
      }
      this.ipc("update_settings", Object.assign({}, s, { explicit_appearance: false }));
      this.applyTheme(true);
    },

    initSidebarResizer() {
      const sb = document.getElementById("sidebar");
      const resizer = document.getElementById("sidebarResizer");
      if (!sb || !resizer) return;
      const STORAGE_KEY = "storm_reader_sidebar_width";
      const DEFAULT_W = 268;
      const MIN_W = 224;
      const MAX_W = 420;
      const clampW = (v) => Math.max(MIN_W, Math.min(MAX_W, Math.round(Number(v) || DEFAULT_W)));
      const applyWidth = (w, persist) => {
        const clamped = clampW(w);
        sb.style.setProperty("--sidebar-width", clamped + "px");
        if (persist) {
          try { localStorage.setItem(STORAGE_KEY, String(clamped)); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
          if (this.state && this.state.settings) {
            this.state.settings.sidebar_width = clamped;
            this.ipc("update_settings", Object.assign({}, this.state.settings, { explicit_appearance: false }));
          }
        }
      };
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) applyWidth(Number(saved), false);
        else applyWidth(DEFAULT_W, false);
      } catch {
        applyWidth(DEFAULT_W, false);
      }

      let dragState = null;
      const stopDrag = (commit) => {
        if (!dragState) return;
        resizer.classList.remove("dragging");
        sb.style.transition = "";
        document.body.style.cursor = "";
        if (commit) applyWidth(dragState.lastW, true);
        dragState = null;
      };

      resizer.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || sb.classList.contains("collapsed") || window.innerWidth <= 860) return;
        e.preventDefault();
        const rect = sb.getBoundingClientRect();
        dragState = {
          startX: e.clientX,
          startW: rect.width || DEFAULT_W,
          lastW: clampW(rect.width || DEFAULT_W),
          invertDrag: (document.documentElement.dir === "rtl") !== (document.body.dataset.struct === "s4"),
        };
        resizer.classList.add("dragging");
        sb.style.transition = "none";
        document.body.style.cursor = "col-resize";
        try { resizer.setPointerCapture(e.pointerId); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      });
      resizer.addEventListener("pointermove", (e) => {
        if (!dragState) return;
        const delta = dragState.invertDrag ? (dragState.startX - e.clientX) : (e.clientX - dragState.startX);
        dragState.lastW = clampW(dragState.startW + delta);
        applyWidth(dragState.lastW, false);
      });
      resizer.addEventListener("pointerup", () => stopDrag(true));
      resizer.addEventListener("pointercancel", () => stopDrag(false));
      resizer.addEventListener("dblclick", (e) => {
        e.preventDefault();
        applyWidth(DEFAULT_W, true);
      });
    },

    init() {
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
      document.getElementById("btnWinClose").onclick = () => {
        if (this.state.settings.close_to_tray) this.ipc("win_close");
        else this.openExitConfirmModal();
      };
      this.initSidebarResizer();
      document.getElementById("btnToggleSidebar").onclick = () => this.toggleSidebarWidth();
      const titleSancBtn = document.getElementById("btnTitleSanctuary");
      if (titleSancBtn) titleSancBtn.onclick = () => this.toggleSanctuary();
      document.getElementById("btnCompactMode").onclick = () => this.ipc("win_compact");
      const cmdBtn = document.getElementById("btnCmdPalette");
      if (cmdBtn) cmdBtn.onclick = () => this.openCommandPalette();
      const guideBtn = document.getElementById("btnOpenGuide");
      if (guideBtn) {
        guideBtn.onclick = () => {
          if (window.STORM_READER) window.STORM_READER.closeShell();
          this.nav = "guide";
          this.render();
        };
      }
      document.getElementById("btnOpenSettings").onclick = () => this.openSettingsModal();
      document.getElementById("btnUpdatePill").onclick = () => {
        if (this.state.update_info) this.openUpdateModal(this.state.update_info);
      };
      document.getElementById("btnAddBooks").onclick = () => { this.toggleMobileSidebar(false); this.ipc("pick_books"); };
      document.getElementById("btnScanFolder").onclick = () => { this.toggleMobileSidebar(false); this.openScanFolderModal(true); };
      const syncBtn = document.getElementById("btnSyncFolders");
      if (syncBtn) syncBtn.onclick = () => { this.toggleMobileSidebar(false); this.syncAllWatchFolders(); };
      document.getElementById("btnNewCollectionSide").onclick = () => { this.toggleMobileSidebar(false); this.openCollectionModal(null); };

      const mm = document.getElementById("btnMobileMenu");
      if (mm) mm.onclick = () => { this.haptic(); this.toggleMobileSidebar(); };
      const ma = document.getElementById("btnMobileAdd");
      if (ma) ma.onclick = () => { this.haptic(); this.ipc("pick_books"); };
      const sbd = document.getElementById("sidebarBackdrop");
      if (sbd) sbd.onclick = () => this.toggleMobileSidebar(false);

      document.querySelectorAll("#mobileBottomDock .mdock-btn").forEach((btn) => {
        btn.onclick = () => {
          this.haptic();
          this.clearSeriesSortOverride();
          const target = btn.dataset.mdock;
          this.toggleMobileSidebar(false);
          this.nav = target;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.render();
        };
      });

      document.querySelectorAll(".sidebar .nav-pill[data-nav]").forEach((btn) => {
        btn.onclick = () => {
          this.haptic();
          if (btn.dataset.nav === "sanctuary") {
            this.openSanctuary();
            return;
          }
          this.clearSeriesSortOverride();
          this.nav = btn.dataset.nav;
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.toggleMobileSidebar(false);
          this.render();
        };
      });

      document.addEventListener("click", (e) => {
        const cm = document.getElementById("ctxMenu");
        if (cm && !cm.classList.contains("hidden") && !e.target.closest("#ctxMenu")) cm.classList.add("hidden");
      });

      const mbEl = document.getElementById("modalBackdrop");
      if (mbEl) {
        let downOnMb = false;
        mbEl.addEventListener("pointerdown", (e) => { downOnMb = (e.target === mbEl); });
        mbEl.addEventListener("click", (e) => {
          if (downOnMb && e.target === mbEl && !mbEl.classList.contains("hidden")) {
            this.closeModal();
          }
          downOnMb = false;
        });
      }

      // Law 77 (DEF-021): Centralized RU/EN e.code Keyboard Dispatcher & Global F11 Fullscreen
      document.addEventListener("fullscreenchange", () => {
        if (!window.ipc) {
          window.__stormOnFullscreenState && window.__stormOnFullscreenState(Boolean(document.fullscreenElement));
        }
      });

      document.addEventListener("keydown", (e) => {
        const code = e.code || "";
        const mod = e.ctrlKey || e.metaKey;
        const typing = this.isTypingTarget(document.activeElement);
        const readerOpen = !document.getElementById("readerShell").classList.contains("hidden");
        const modalOpen = !document.getElementById("modalBackdrop").classList.contains("hidden");
        const sancBookOpen = Boolean(window.STORM_SANCTUARY_BOOK && window.STORM_SANCTUARY_BOOK.isActive());
        const sancOpen = Boolean(window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive());

        // 1. Universal F11 Fullscreen Toggle/Restore (works everywhere)
        if (code === "F11" || e.key === "F11") {
          e.preventDefault();
          this.toggleFullscreen();
          return;
        }

        // 2. Strict LIFO Escape stack (popovers -> modals -> 3D -> reader -> selection -> fullscreen)
        if (code === "Escape" || e.key === "Escape") {
          if (window.STORM_PARROT_MIC && typeof window.STORM_PARROT_MIC.isListening === "function" && window.STORM_PARROT_MIC.isListening()) {
            this._stopParrotAudioAndMic("navigate");
          }
          const sp = document.getElementById("stormSelectPortal");
          if (sp) { window.stormCloseSelectMenu && window.stormCloseSelectMenu(); return; }
          if (modalOpen) {
            this.closeModal();
            return;
          }
          if (!document.getElementById("ctxMenu").classList.contains("hidden")) {
            document.getElementById("ctxMenu").classList.add("hidden");
            return;
          }
          const fpEsc = document.getElementById("footnotePopover");
          if (fpEsc && !fpEsc.classList.contains("hidden")) {
            fpEsc.classList.add("hidden");
            return;
          }
          if (this.pub && (this.pub.genreOpen || this.pub.tagOpen)) {
            this.pub.genreOpen = false;
            this.pub.tagOpen = false;
            const wrap = document.getElementById("spAutoMetaWrap");
            if (wrap) {
              wrap.innerHTML = this.renderAutoMetaHtml(this.pub.autoMeta);
              this.bindAutoMetaEvents(wrap);
            }
            return;
          }
          if (sancBookOpen) {
            this._stopParrotAudioAndMic("navigate");
            if (typeof window.STORM_SANCTUARY_BOOK.handleEscape === "function") {
              window.STORM_SANCTUARY_BOOK.handleEscape();
            } else {
              this.openSanctuaryShelf();
            }
            return;
          }
          if (sancOpen && !readerOpen) {
            this._stopParrotAudioAndMic("navigate");
            if (typeof window.STORM_SANCTUARY.handleEscape === "function") {
              window.STORM_SANCTUARY.handleEscape();
            } else {
              this.closeSanctuary();
            }
            return;
          }
          if (window.STORM_READER && !document.getElementById("rsvpOverlay").classList.contains("hidden")) {
            window.STORM_READER.closeRsvp();
            return;
          }
          if (window.STORM_READER && window.STORM_READER.autoScrollRaf) {
            window.STORM_READER.stopAutoScroll();
            return;
          }
          if (window.STORM_READER && window.STORM_READER.drawerMode) {
            window.STORM_READER.toggleDrawer(null);
            return;
          }
          if (window.STORM_READER && window.STORM_READER.zenMode) {
            window.STORM_READER.setZen(false);
            return;
          }
          if (this.selectedIds.size > 0 && !readerOpen) {
            this.selectedIds.clear();
            this.lastSelectedBookId = null;
            this.render();
            return;
          }
          if (this.isFullscreen) {
            e.preventDefault();
            this.setFullscreen(false);
            return;
          }
          return;
        }

        // 3. Ctrl+Q Quit
        if (mod && !e.altKey && code === "KeyQ") {
          e.preventDefault();
          this.openExitConfirmModal();
          return;
        }

        // 4. F1 or ? -> Hotkey Map Modal
        if (code === "F1" || e.key === "F1" || (!typing && !modalOpen && !mod && !e.altKey && (e.key === "?" || (e.shiftKey && code === "Slash")))) {
          e.preventDefault();
          this.openHotkeyMapModal();
          return;
        }

        // 5. Ctrl+K or / -> Command Palette
        if ((mod && !e.altKey && code === "KeyK") || (!typing && !modalOpen && !mod && !e.altKey && !e.shiftKey && code === "Slash")) {
          e.preventDefault();
          this.openCommandPalette();
          return;
        }

        // 6. Ctrl+F -> Search in Reader or Library
        if (mod && !e.altKey && code === "KeyF") {
          e.preventDefault();
          if (readerOpen && window.STORM_READER) {
            if (window.STORM_READER.drawerMode !== "search") window.STORM_READER.toggleDrawer("search");
            setTimeout(() => {
              const rInp = document.getElementById("rSearchInp");
              if (rInp) { rInp.focus(); rInp.select(); }
            }, 30);
          } else if (!modalOpen) {
            const focusSearch = () => {
              const inp = document.getElementById("libSearch");
              if (inp) { inp.focus(); inp.select(); }
            };
            if (!document.getElementById("libSearch")) {
              this.nav = "all";
              this.render();
            }
            setTimeout(focusSearch, 20);
          }
          return;
        }

        // 7. Ctrl+, -> Settings
        if (mod && !e.altKey && code === "Comma") {
          e.preventDefault();
          this.openSettingsModal();
          return;
        }

        // 8. Ctrl+B -> Toggle Sidebar (or TOC drawer in Reader)
        if (mod && !e.altKey && code === "KeyB") {
          e.preventDefault();
          if (readerOpen && window.STORM_READER) {
            window.STORM_READER.toggleDrawer(window.STORM_READER.drawerMode === "toc" ? null : "toc");
          } else {
            this.toggleSidebarWidth();
          }
          return;
        }

        // 9. F5 / Ctrl+R -> Controlled Library Refresh (no WebView reload)
        if (code === "F5" || (mod && !e.altKey && code === "KeyR")) {
          e.preventDefault();
          this._forceCoverReload = true;
          const wf = (this.state.settings && this.state.settings.watch_folders) || [];
          if (wf.length > 0) {
            this.syncAllWatchFolders();
          } else {
            this.ipc("ui_ready");
            window.__stormToast && window.__stormToast("info", this.t("toast_refreshed"));
          }
          return;
        }

        // 10. Ctrl+S -> Context Save (3D sketches, Sanctuary layout, open modal form, or settings)
        if (mod && !e.altKey && code === "KeyS") {
          e.preventDefault();
          if (sancBookOpen && typeof window.STORM_SANCTUARY_BOOK.flushSketchesNow === "function") {
            window.STORM_SANCTUARY_BOOK.flushSketchesNow();
            window.__stormToast && window.__stormToast("ok", this.t("toast_saved"));
          } else if (sancOpen) {
            this.updateSanctuarySettings({}, false);
            window.__stormToast && window.__stormToast("ok", this.t("toast_saved"));
          } else if (modalOpen) {
            const saveBtn = document.querySelector("#modalCard #bdSave, #modalCard #mSave, #modalCard #colSave, #modalCard #qSave, #modalCard .modal-foot .btn-primary");
            if (saveBtn) saveBtn.click();
          } else {
            this.ipc("update_settings", this.state.settings);
            window.__stormToast && window.__stormToast("ok", this.t("toast_saved"));
          }
          return;
        }

        // 11. Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z -> Undo / Redo in 3D Ink
        if (mod && !e.altKey && !typing && (code === "KeyZ" || code === "KeyY")) {
          if (sancBookOpen) {
            e.preventDefault();
            if (code === "KeyY" || e.shiftKey) {
              window.STORM_SANCTUARY_BOOK.redoSketch && window.STORM_SANCTUARY_BOOK.redoSketch();
            } else {
              window.STORM_SANCTUARY_BOOK.undoSketch && window.STORM_SANCTUARY_BOOK.undoSketch();
            }
            return;
          }
        }

        // 12. Ctrl++ / Ctrl+- / Ctrl+0 -> Zoom UI or Reader Font Size
        if (mod && !e.altKey && (code === "Equal" || code === "NumpadAdd" || code === "Minus" || code === "NumpadSubtract" || code === "Digit0" || code === "Numpad0")) {
          e.preventDefault();
          const isReset = code === "Digit0" || code === "Numpad0";
          const isPlus = code === "Equal" || code === "NumpadAdd";
          if (readerOpen && window.STORM_READER) {
            const cur = Number((this.state.settings.reader && this.state.settings.reader.font_size) || 18);
            const nextSize = isReset ? 18 : Math.max(12, Math.min(36, cur + (isPlus ? 2 : -2)));
            window.STORM_READER.patchReader({ font_size: nextSize }, true, true);
          } else {
            const steps = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];
            if (isReset) {
              this.state.settings.ui_scale = 0;
            } else {
              const cur = (!this.state.settings.ui_scale || this.state.settings.ui_scale <= 0.01) ? 1.0 : Number(this.state.settings.ui_scale);
              let idx = steps.reduce((best, v, i) => Math.abs(v - cur) < Math.abs(steps[best] - cur) ? i : best, 2);
              idx = Math.max(0, Math.min(steps.length - 1, idx + (isPlus ? 1 : -1)));
              this.state.settings.ui_scale = steps[idx];
            }
            this.ipc("update_settings", this.state.settings);
            this.applyTheme(true);
          }
          return;
        }

        // 13. Ctrl+1..6 -> Main sections & 3D Bookshelf Sanctuary
        if (mod && !e.altKey && !e.shiftKey && /^Digit[1-6]$/.test(code)) {
          e.preventDefault();
          const n = Number(code.slice(5));
          if (modalOpen) this.closeModal();
          if (n === 6) {
            if (readerOpen && window.STORM_READER) window.STORM_READER.closeShell();
            this.openSanctuary();
            return;
          }
          const navMap = { 1: "reading", 2: "all", 3: "favorites", 4: "folders", 5: "publish" };
          if (sancBookOpen || sancOpen) this.closeSanctuary();
          if (readerOpen && window.STORM_READER) window.STORM_READER.closeShell();
          this.clearSeriesSortOverride();
          this.nav = navMap[n];
          this.selectedIds.clear();
          this._renderLimit = INITIAL_CHUNK;
          this.render();
          return;
        }

        // 14. Alt+1..5 -> Switch Navigation Structures s1..s5
        if (e.altKey && !mod && !e.shiftKey && /^Digit[1-5]$/.test(code)) {
          e.preventDefault();
          const nextStruct = "s" + code.slice(5);
          this.state.settings.nav_structure = nextStruct;
          this.ipc("update_settings", Object.assign({}, this.state.settings, { explicit_appearance: true }));
          this.applyTheme(true);
          return;
        }

        // 15. Ctrl+O -> Add Books
        if (mod && !e.altKey && code === "KeyO") {
          e.preventDefault();
          this.ipc("pick_books");
          return;
        }

        // 16. Ctrl+A -> Select All in Library
        if (!typing && !modalOpen && !readerOpen && !sancOpen && mod && !e.altKey && code === "KeyA") {
          if (!["authors", "series", "folders", "quotes", "stats", "publish", "guide"].includes(this.nav)) {
            e.preventDefault();
            for (const b of this.filteredBooks()) this.selectedIds.add(b.id);
            this.render();
            return;
          }
        }

        // 17. Delete -> Trash / Permanently Delete Selected Books
        if (!typing && !modalOpen && !readerOpen && !sancOpen && (code === "Delete" || e.key === "Delete") && this.selectedIds.size > 0) {
          if (!["collections", "menu", "authors", "series", "folders", "quotes", "stats", "publish", "guide"].includes(this.nav)) {
            e.preventDefault();
            const ids = Array.from(this.selectedIds);
            if (this.nav === "trash") {
              this.stormConfirm(this.t("batch_perm_delete") + "?", () => {
                this.ipc("delete_books", { ids, permanent: true, delete_disk: false });
                this.selectedIds.clear();
                this.lastSelectedBookId = null;
              }, true);
            } else {
              this.ipc("delete_books", { ids, permanent: false });
              this.selectedIds.clear();
              this.lastSelectedBookId = null;
            }
            return;
          }
        }

        // 18. Reader & Guide navigation
        if (readerOpen && window.STORM_READER && !document.getElementById("rsvpOverlay").classList.contains("hidden") && (code === "Space" || e.key === " ")) {
          e.preventDefault();
          window.STORM_READER.toggleRsvpPlay();
          return;
        }
        if (!typing && !modalOpen && readerOpen) {
          if (code === "ArrowRight" || code === "PageDown" || code === "Space") {
            e.preventDefault();
            window.STORM_READER.nextPage();
          } else if (code === "ArrowLeft" || code === "PageUp") {
            e.preventDefault();
            window.STORM_READER.prevPage();
          } else if (mod && code === "KeyD") {
            e.preventDefault();
            window.STORM_READER.addBookmark();
          }
        } else if (!typing && !modalOpen && !readerOpen && !sancOpen && this.nav === "guide" && window.STORM_GUIDE) {
          if (code === "ArrowRight") {
            e.preventDefault();
            window.STORM_GUIDE.step(1, this);
          } else if (code === "ArrowLeft") {
            e.preventDefault();
            window.STORM_GUIDE.step(-1, this);
          }
        }
      });

      this._wasMobileLandscape = this.isMobileLandscape();
      const onViewportChange = () => {
        if (this._lsResizeTimer) clearTimeout(this._lsResizeTimer);
        this._lsResizeTimer = setTimeout(() => {
          this._lsResizeTimer = 0;
          const nowLs = this.isMobileLandscape();
          if (nowLs !== this._wasMobileLandscape) {
            this._wasMobileLandscape = nowLs;
            document.body.classList.toggle("is-mobile-landscape", nowLs);
            const rShell = document.getElementById("readerShell");
            if (!rShell || rShell.classList.contains("hidden")) {
              this.render();
            }
          }
        }, 100);
      };
      window.addEventListener("resize", () => { onViewportChange(); this.syncSnapMaxRect(); });
      window.addEventListener("orientationchange", onViewportChange);
      const tbEl = document.getElementById("titlebar");
      if (tbEl && typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => this.syncSnapMaxRect()).observe(tbEl);
      }
      const mbObs = document.getElementById("modalBackdrop");
      if (mbObs && typeof MutationObserver !== "undefined") {
        new MutationObserver(() => this.syncSnapMaxRect()).observe(mbObs, { attributes: true, attributeFilter: ["class"] });
      }

      this.connectEventsSse();
      this.render();
      setTimeout(() => this.syncSnapMaxRect(), 120);
      if (window.StormAndroid && window.StormAndroid.markUiReady) {
        try { window.StormAndroid.markUiReady(); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      if (window.ipc) {
        this.ipc("ui_ready");
      } else {
        setTimeout(() => { if (!this._stateReceived) this.ipc("ui_ready"); }, 600);
      }
      if (window.STORM_PRISM) {
        if (window.STORM_PRISM.SiteShield && typeof window.STORM_PRISM.SiteShield.enable === "function") {
          window.STORM_PRISM.SiteShield.enable({ hostEl: document.documentElement, allowAppSave: true });
        }
        if (window.STORM_PRISM.CrashShield && typeof window.STORM_PRISM.CrashShield.install === "function") {
          window.STORM_PRISM.CrashShield.install();
        }
        if (window.STORM_PRISM.ModalStack && typeof window.STORM_PRISM.ModalStack.installGlobalEscapeListener === "function") {
          window.STORM_PRISM.ModalStack.installGlobalEscapeListener();
        }
        this.refreshPrismIcons(this.state.settings && this.state.settings.icon_pack);
      }
      this._scheduleSanctuaryPrewarm();
    },
  };

  if (!window.STORM_PRISM) {
    window.STORM_PRISM = {
      DESIGN_SYSTEM_NAME: "STORM PRISM",
      version: "5.0.0",
      preset: "STORM PRISM",
    };
  }
  window.stormSyncRange = function (el) {
    if (!el || el.type !== "range") return;
    const min = el.min !== "" ? Number(el.min) : 0;
    const max = el.max !== "" ? Number(el.max) : 100;
    const val = el.value !== "" ? Number(el.value) : min;
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    const pctStr = pct.toFixed(2) + "%";
    el.style.setProperty("--range-pct", pctStr);
    el.style.setProperty("--st-pct", pctStr);
  };
  window.stormSyncAllRanges = function (root) {
    (root || document).querySelectorAll('input[type="range"]').forEach((el) => {
      window.stormSyncRange(el);
      if (!el.dataset.rangeBound) {
        el.dataset.rangeBound = "1";
        el.addEventListener("input", () => window.stormSyncRange(el));
        el.addEventListener("change", () => window.stormSyncRange(el));
      }
    });
  };
  window.stormCloseSelectMenu = function (restoreFocus) {
    if (window._stormSelectKeyHandler) {
      document.removeEventListener("keydown", window._stormSelectKeyHandler, true);
      window._stormSelectKeyHandler = null;
    }
    const old = document.getElementById("stormSelectPortal");
    if (old) old.remove();
    if (APP && typeof APP.syncSnapMaxRect === "function") APP.syncSnapMaxRect();
    let openTrig = null;
    document.querySelectorAll(".storm-select-trigger.open").forEach((t) => {
      openTrig = t;
      t.classList.remove("open");
      t.setAttribute("aria-expanded", "false");
    });
    if (restoreFocus && openTrig && openTrig.isConnected) {
      try { openTrig.focus({ preventScroll: true }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
    }
  };
  function stormCloneSelectIcon(sel) {
    const row = sel.closest(".settings-form-row, .setting-row, .setting-row-inline, .field-block, .form-row");
    const svg = row ? row.querySelector("label svg") : null;
    if (!svg) return null;
    const cl = svg.cloneNode(true);
    cl.querySelectorAll("linearGradient, radialGradient, clipPath, filter, [id]").forEach((n) => n.removeAttribute("id"));
    cl.classList.add("storm-ico");
    return cl;
  }

  window.stormOpenSelectMenu = function (sel, trigger) {
    const wasOpen = trigger.classList.contains("open");
    window.stormCloseSelectMenu();
    if (wasOpen || sel.disabled) return;
    trigger.classList.add("open");
    trigger.setAttribute("aria-expanded", "true");

    const portal = document.createElement("div");
    portal.id = "stormSelectPortal";
    portal.className = "ss-portal ss-centered";

    const rShell = document.getElementById("readerShell");
    if (sel.closest("#readerShell") && rShell) {
      for (const cls of rShell.classList) {
        if (cls.startsWith("paper-")) portal.classList.add(cls);
      }
    }

    const opts = Array.from(sel.options || []);
    const hasLongOpt = opts.some((o) => String(o.textContent || "").length > 36);
    const isWide = sel.dataset.ssWide === "1" || hasLongOpt;
    const isSearchable = sel.dataset.ssSearchable === "1" || opts.length >= 6;

    const card = document.createElement("div");
    card.className = "ss-menu" + (isWide ? " ss-wide" : "");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");

    let headTitle = sel.dataset.ssTitle || APP.t("select_option_title");
    if (!sel.dataset.ssTitle) {
      const row = sel.closest(".settings-form-row, .setting-row, .setting-row-inline, .field-block, .form-row");
      if (row) {
        const lblEl = row.querySelector("label, span");
        if (lblEl && lblEl.textContent.trim()) headTitle = lblEl.textContent.trim();
      } else if (sel.getAttribute("aria-label")) {
        headTitle = sel.getAttribute("aria-label");
      } else if (sel.title) {
        headTitle = sel.title;
      }
    }

    const head = document.createElement("div");
    head.className = "ss-head";
    const hTitle = document.createElement("span");
    hTitle.className = "ss-head-title";
    const hIcon = stormCloneSelectIcon(sel);
    if (hIcon) hTitle.appendChild(hIcon);
    const hTxt = document.createElement("span");
    hTxt.textContent = headTitle;
    hTitle.appendChild(hTxt);

    head.appendChild(hTitle);
    card.appendChild(head);

    let searchInput = null;
    if (isSearchable) {
      const sWrap = document.createElement("div");
      sWrap.className = "ss-search-wrap";
      sWrap.innerHTML = '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8" fill="var(--ico-sky)" fill-opacity="0.24" stroke="var(--ico-sky)"/><path d="M8.2 8.2a4.5 4.5 0 0 1 5.6 0" stroke="var(--ico-cyan)"/><line x1="21" y1="21" x2="16.65" y2="16.65" stroke="var(--ico-indigo)" stroke-width="2.2"/></svg>';
      searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.id = "ssSearchInput";
      searchInput.className = "ss-search-input";
      searchInput.placeholder = APP.t("select_search_ph");
      sWrap.appendChild(searchInput);
      card.appendChild(sWrap);
    }

    const listWrap = document.createElement("div");
    listWrap.className = "ss-list";
    listWrap.setAttribute("role", "listbox");

    const itemNodes = [];
    for (const opt of opts) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = opt.value === sel.value;
      btn.className = "ss-item" + (isSelected ? " active" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.disabled = opt.disabled;
      btn.dataset.ssText = String(opt.textContent || "").toLowerCase();
      btn.dataset.ssEmptyVal = opt.value === "" ? "1" : "0";
      const sq = document.createElement("span");
      sq.className = "ss-mark";
      const lbl = document.createElement("span");
      lbl.className = "ss-label";
      lbl.textContent = opt.textContent || "";
      btn.appendChild(sq);
      btn.appendChild(lbl);
      btn.onclick = (ev) => {
        ev.stopPropagation();
        if (opt.disabled) return;
        sel.value = opt.value;
        const tLbl = trigger.querySelector(".ss-trig-label");
        if (tLbl) tLbl.textContent = opt.textContent || "";
        window.stormCloseSelectMenu(true);
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      };
      listWrap.appendChild(btn);
      itemNodes.push(btn);
    }

    const emptyEl = document.createElement("div");
    emptyEl.className = "ss-empty hidden";
    emptyEl.textContent = APP.t("select_no_matches");
    listWrap.appendChild(emptyEl);

    const visibleItems = () => itemNodes.filter((b) => !b.classList.contains("hidden") && !b.disabled);
    let kbdIdx = Math.max(0, visibleItems().findIndex((b) => b.classList.contains("active")));
    const setKbdHighlight = (idx, focusBtn) => {
      const vis = visibleItems();
      itemNodes.forEach((b) => b.classList.remove("ss-kbd-focus"));
      if (!vis.length) { kbdIdx = -1; return; }
      kbdIdx = ((idx % vis.length) + vis.length) % vis.length;
      const target = vis[kbdIdx];
      target.classList.add("ss-kbd-focus");
      target.scrollIntoView({ block: "nearest" });
      if (focusBtn && !APP.isAndroid()) {
        try { target.focus({ preventScroll: true }); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
    };

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim().toLowerCase();
        let shown = 0;
        for (const btn of itemNodes) {
          const isPlaceholder = btn.dataset.ssEmptyVal === "1";
          const hit = !q ? true : (!isPlaceholder && btn.dataset.ssText.includes(q));
          btn.classList.toggle("hidden", !hit);
          if (hit) shown += 1;
        }
        emptyEl.classList.toggle("hidden", shown > 0);
        setKbdHighlight(0, false);
      });
    }

    const onSelectKey = (ev) => {
      if (!document.getElementById("stormSelectPortal")) return;
      const vis = visibleItems();
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        window.stormCloseSelectMenu(true);
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        ev.stopPropagation();
        setKbdHighlight(kbdIdx + 1, !searchInput);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        setKbdHighlight(kbdIdx - 1, !searchInput);
      } else if (ev.key === "Home" && document.activeElement !== searchInput) {
        ev.preventDefault();
        ev.stopPropagation();
        setKbdHighlight(0, !searchInput);
      } else if (ev.key === "End" && document.activeElement !== searchInput) {
        ev.preventDefault();
        ev.stopPropagation();
        setKbdHighlight(vis.length - 1, !searchInput);
      } else if (ev.key === "Enter") {
        const target = (kbdIdx >= 0 && vis[kbdIdx]) ? vis[kbdIdx] : vis[0];
        if (target) {
          ev.preventDefault();
          ev.stopPropagation();
          target.click();
        }
      }
    };
    window._stormSelectKeyHandler = onSelectKey;
    document.addEventListener("keydown", onSelectKey, true);

    card.appendChild(listWrap);
    portal.appendChild(card);

    let downOnPortal = false;
    portal.addEventListener("pointerdown", (ev) => { downOnPortal = (ev.target === portal); });
    portal.addEventListener("click", (ev) => {
      if (downOnPortal && ev.target === portal) window.stormCloseSelectMenu(true);
      downOnPortal = false;
    });
    document.body.appendChild(portal);
    if (APP && typeof APP.syncSnapMaxRect === "function") APP.syncSnapMaxRect();

    const activeEl = listWrap.querySelector(".ss-item.active");
    if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
    if (searchInput && !APP.isAndroid()) {
      setTimeout(() => searchInput.focus(), 20);
    } else if (!APP.isAndroid()) {
      setTimeout(() => setKbdHighlight(kbdIdx, true), 20);
    }
  };
  window.stormSyncAllSelects = function (root) {
    (root || document).querySelectorAll("select.storm-select").forEach((sel) => {
      if (sel.dataset.ssEnhanced === "1") {
        const trig = sel.nextElementSibling;
        if (trig && trig.classList.contains("storm-select-trigger")) {
          const cur = sel.options[sel.selectedIndex];
          const lbl = trig.querySelector(".ss-trig-label");
          if (lbl) lbl.textContent = cur ? cur.textContent : "";
          trig.disabled = sel.disabled;
        }
        return;
      }
      sel.dataset.ssEnhanced = "1";
      const wrap = document.createElement("div");
      wrap.className = "storm-select-wrap";
      if (sel.style.flex) wrap.style.flex = sel.style.flex;
      if (sel.style.width) wrap.style.width = sel.style.width;
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;

      const trig = document.createElement("button");
      trig.type = "button";
      trig.className = "storm-select-trigger";
      trig.setAttribute("aria-haspopup", "listbox");
      trig.setAttribute("aria-expanded", "false");
      if (sel.style.height) trig.style.height = sel.style.height;
      trig.disabled = sel.disabled;

      const left = document.createElement("span");
      left.className = "ss-trig-left";
      const leadIco = stormCloneSelectIcon(sel);
      if (leadIco) left.appendChild(leadIco);

      const cur = sel.options[sel.selectedIndex];
      const lbl = document.createElement("span");
      lbl.className = "ss-trig-label";
      lbl.textContent = cur ? cur.textContent : "";
      left.appendChild(lbl);

      const chev = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chev.setAttribute("viewBox", "0 0 24 24");
      chev.setAttribute("fill", "none");
      chev.setAttribute("stroke", "currentColor");
      chev.setAttribute("stroke-width", "2.2");
      chev.setAttribute("stroke-linecap", "round");
      chev.setAttribute("stroke-linejoin", "round");
      chev.setAttribute("class", "ss-chev");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "m6 9 6 6 6-6");
      chev.appendChild(path);

      trig.appendChild(left);
      trig.appendChild(chev);
      trig.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        window.stormOpenSelectMenu(sel, trig);
      };

      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(trig);
      sel.classList.add("storm-select-native");
      sel.tabIndex = -1;
      sel.setAttribute("aria-hidden", "true");
    });
  };
  document.addEventListener("scroll", () => {
    const p = document.getElementById("stormSelectPortal");
    if (p && p.classList.contains("ss-desktop")) window.stormCloseSelectMenu();
  }, true);
  window.STORM_APP = APP;

  // Backend callbacks
  window.__stormOnFullscreenState = function (on) {
    const fs = Boolean(on);
    APP.isFullscreen = fs;
    document.documentElement.dataset.stormFullscreen = fs ? "1" : "0";
    document.body.classList.toggle("storm-fullscreen", fs);
    const zenBtn = document.getElementById("btnReaderZen");
    if (zenBtn) {
      zenBtn.classList.toggle("active", fs || Boolean(window.STORM_READER && window.STORM_READER.zenMode));
      zenBtn.setAttribute("aria-pressed", fs ? "true" : "false");
    }
    if (typeof APP.syncSnapMaxRect === "function") APP.syncSnapMaxRect();
  };

  window.__stormOnState = function (payload) {
    APP._stateReceived = true;
    APP.state = payload;
    const books = (payload && Array.isArray(payload.books)) ? payload.books : [];
    const coverSig = `${books.length}|` + books.map((b) => `${b.id}:${b.has_cover ? 1 : 0}:${b.file_size || 0}`).join(",");
    if (APP._forceCoverReload || (APP._lastCoverSig !== null && APP._lastCoverSig !== coverSig)) {
      APP._coverEpoch += 1;
      APP._forceCoverReload = false;
    }
    APP._lastCoverSig = coverSig;
    APP.prepareSearchIndex();
    APP.render();
    if (window.STORM_READER && window.STORM_READER.drawerMode === "bookmarks") {
      window.STORM_READER.renderDrawer();
    }
    if (payload && payload.settings && payload.settings.sanctuary) {
      APP._bindParrotMemoryAdapter();
      if (window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive()) {
        window.STORM_SANCTUARY.syncData(payload.books, payload.collections, payload.settings.sanctuary);
      }
    }
    APP._scheduleSanctuaryPrewarm();
  };
  window.__stormOnDuplicatesFound = function (groups) {
    APP.selectedIds.clear();
    if (Array.isArray(groups)) {
      for (const g of groups) {
        if (Array.isArray(g)) {
          for (const id of g.slice(1)) APP.selectedIds.add(id);
        }
      }
    }
    APP.nav = "all";
    APP.render();
  };
  window.__stormOnBookProgress = function (bookId, progress, chapter, page, totalPages, scrollRatio, stats) {
    const b = (APP.state.books || []).find((x) => x.id === bookId);
    if (b) {
      b.progress = progress;
      b.current_chapter = chapter;
      b.current_page = page;
      b.total_pages = totalPages;
      b.scroll_ratio = scrollRatio;
      b.last_opened_at = new Date().toISOString();
      if (progress >= 0.995) b.status = "finished";
      else if (b.status === "unread" || b.status === "to_read") b.status = "reading";
    }
    if (stats) APP.state.stats = stats;
    const pct = Math.round((progress || 0) * 100);
    const hero = document.querySelector(`[data-hero-id="${bookId}"]`);
    if (hero) {
      const pEl = hero.querySelector(".hero-pct");
      const fEl = hero.querySelector(".progress-fill");
      if (pEl) pEl.textContent = pct + "%";
      if (fEl) fEl.style.width = pct + "%";
    }
    const card = document.querySelector(`[data-open-id="${bookId}"] .book-pct-cell`);
    if (card) card.textContent = pct + "%";
  };
  window.__stormToast = function (kind, text) {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast " + (kind || "info");
    el.textContent = APP.localizeBackendText(text);
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  };
  window.__stormToastKey = function (kind, key, arg) {
    const base = APP.t(key);
    const txt = arg ? `${base}: ${arg}` : base;
    window.__stormToast(kind, txt);
  };
  window.__stormDragOverlay = function (on) {
    document.getElementById("dragOverlay").classList.toggle("hidden", !on);
    APP.syncSnapMaxRect();
  };
  window.__stormSnapMaxState = function (state) {
    const btn = document.getElementById("btnWinMax");
    if (!btn) return;
    btn.classList.toggle("snap-hover", state === "hover" || state === "active");
    btn.classList.toggle("snap-active", state === "active");
  };
  window.__stormOnMaxState = function (isMax) {
    const svg = document.getElementById("winMaxSvg");
    if (svg) {
      svg.innerHTML = isMax
        ? `<path d="M5 3.5h7.5v7.5M3.5 5.5H11V13H3.5z"/>`
        : `<rect x="3.5" y="3.5" width="9" height="9" rx="1.4"/>`;
    }
    setTimeout(() => APP.syncSnapMaxRect(), 40);
  };
  window.__stormOpenBook = function (bookId) {
    const b = (APP.state.books || []).find((x) => x.id === bookId);
    if (b) window.STORM_READER.openBook(b);
  };
  window.__stormOnImportDone = function (summary, openFirst) {
    if (openFirst && summary && summary.added_ids && summary.added_ids.length) {
      setTimeout(() => window.__stormOpenBook(summary.added_ids[0]), 150);
    }
  };
  window.__stormImportProgress = function (done, total, label) {
    const banner = document.getElementById("importProgressBanner");
    if (!banner) return;
    if (!label || (total > 0 && done >= total)) {
      banner.classList.add("hidden");
      return;
    }
    banner.classList.remove("hidden");
    const lbl = document.getElementById("importBannerLabel");
    const cnt = document.getElementById("importBannerCount");
    const fill = document.getElementById("importBannerFill");
    if (lbl) lbl.textContent = label === "__scanning__" ? APP.t("import_scanning") : `${APP.t("import_progress")}: ${label}`;
    if (cnt) cnt.textContent = `${done} / ${total}`;
    if (fill) fill.style.width = (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 8) + "%";
  };
  window.__stormOnUpdateChecked = function (info, manualArg) {
    const manual = typeof manualArg === "boolean" ? manualArg : Boolean(APP._manualUpdateCheck);
    APP._manualUpdateCheck = false;
    if (info && info.has_update) {
      APP.state.update_info = info;
      APP.updateSidebar();
      const newVer = String(info.latest_version || "").replace(/^[vV]/, "");
      let skipped = String((APP.state.settings && APP.state.settings.skipped_update_version) || "").replace(/^[vV]/, "");
      if (!skipped) {
        try { skipped = String(localStorage.getItem("storm_skipped_ver") || "").replace(/^[vV]/, ""); } catch (err) { if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug(err); }
      }
      if (manual || !skipped || skipped !== newVer) {
        APP.openUpdateModal(info);
      }
    } else if (manual && info && info.source === "error") {
      APP.openUpdateInfoModal("error", info.error || "");
    }
    // Silent when up to date (Law 56): never display "Up to date" modal
  };
  window.__stormRequestExit = function () {
    APP.openExitConfirmModal();
  };
  window.__stormOpenAbout = function () {
    APP.settingsTab = "about";
    APP.openSettingsModal();
  };
  window.__stormUpdateDownload = function (d, total, pct, status) {
    const bar = document.getElementById("updProgBar");
    const txt = document.getElementById("updProgTxt");
    if (bar) bar.style.width = pct + "%";
    if (txt) {
      const sz = total > 0 ? ` - ${APP.fmtSize(d)} / ${APP.fmtSize(total)}` : "";
      txt.textContent = `${pct}%${sz} (${APP.localizeBackendText(status)})`;
    }
  };
  window.__stormUpdateDownloadError = function (msg) {
    const btn = document.getElementById("mUpdateNow");
    if (btn) {
      btn.disabled = false;
      const sp = btn.querySelector("span");
      if (sp) sp.textContent = APP.t("update_now");
    }
    if (msg) window.__stormToast && window.__stormToast("error", APP.localizeBackendText(msg));
  };
  window.__stormOnFontsUpdated = function (data, pickFamily) {
    if (window.STORM_READER) window.STORM_READER.onFontsUpdated(data, pickFamily);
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
    const curId = APP.parseSelfPubId(APP.pub.editorUrl);
    if (curId) {
      const matched = APP.pub.remoteBooks.find((rb) => String(rb.id) === String(curId));
      if (matched) APP.requestSelfPubBookStatus(matched.id, matched);
    }
    APP.render();
  };
  window.__stormSelfPubBookStatus = function (ok, data) {
    const curId = APP.parseSelfPubId(APP.pub.editorUrl);
    const respId = ok && data ? String(data.book_id || "") : String(data || "");
    if (curId && respId && String(curId) !== respId) return;
    clearTimeout(APP.pub._statusCheckTimer);
    APP.pub.targetStatusLoading = false;
    if (ok && data && typeof data === "object") {
      APP.pub.targetStatus = data;
    }
    if (APP.nav === "publish") APP.updatePubTargetUi();
  };
  window.__stormSelfPubCreated = function (ok, dataOrErr) {
    APP.pub.creating = false;
    APP.pub.progressPct = 0;
    APP.pub.progressMsg = "";
    clearTimeout(APP.pub._statusCheckTimer);
    let isOk = Boolean(ok);
    let payload = dataOrErr;
    if (typeof ok === "object" && ok !== null && dataOrErr === undefined) {
      isOk = true;
      payload = ok;
    }
    if (!isOk) {
      APP.pub._pendingCreateTitle = "";
      const errText = APP.localizeBackendText(payload) || String(payload || APP.t("sp_push_error_title"));
      APP.pub.lastError = errText;
      window.__stormToast("error", errText);
      APP.render();
      return;
    }
    const tgt = payload || {};
    const bookId = Number(tgt.book_id || 0);
    const createdTitle = String(tgt.title || APP.pub._pendingCreateTitle || "").trim();
    APP.pub._pendingCreateTitle = "";
    APP.pub.lastResult = null;
    APP.pub.lastMetaSync = null;
    APP.pub.lastError = "";
    APP.pub.editorUrl = tgt.editor_url || (bookId ? `https://selfpub.ru/books/${bookId}/edit/` : "");
    APP.pub.remoteState = "unpublished";
    APP.pub.targetStatus = bookId ? {
      book_id: bookId,
      title: createdTitle,
      book_status: "",
      is_published: false,
      is_on_postmoderation: false,
      can_edit: true,
      lock_reason: null,
    } : null;
    APP.pub.targetStatusLoading = false;
    window.__stormToast("success", `SelfPub ID ${tgt.book_id}`);
    if (bookId) APP.requestSelfPubBookStatus(bookId);
    APP.ipc("selfpub_list_books", { state: "unpublished" });
    APP.render();
  };
  window.__stormSelfPubPreview = function (pv) {
    APP.pub.preview = pv;
    APP.render();
  };
  window.__stormSelfPubAutoMeta = function (meta) {
    APP.pub.autoMeta = meta;
    if (!APP.pub.metaEdits) APP.initMetaEdits(meta);
    if (APP.nav === "publish") APP.renderAutoMetaPanel();
  };
  window.__stormSelfPubProgress = function (stage, done, total, msg) {
    const st = String(stage || "prepare").trim();
    const rawMsg = String(msg || "").trim();
    const effectiveSt = (st === "prepare" && rawMsg === "importing") ? "importing" : st;
    APP.pub.progressPct = total > 0 ? Math.min(96, Math.round((done / total) * 90) + 5) : 50;
    const STAGE_KEY_MAP = {
      init_file: "sp_creating_book",
      wait_ready: "sp_stage_wait_ready",
      importing: "sp_stage_wait_ready",
      create_chapter: "sp_stage_create_chapter",
    };
    const mappedKey = STAGE_KEY_MAP[effectiveSt] || ("pub_stage_" + effectiveSt);
    let stageLabel = APP.t(mappedKey);
    if (stageLabel === mappedKey) {
      const altKey = "sp_stage_" + effectiveSt;
      stageLabel = APP.t(altKey) !== altKey ? APP.t(altKey) : APP.localizeBackendText(rawMsg || effectiveSt);
    }
    const locMsg = rawMsg ? APP.localizeBackendText(rawMsg) : "";
    const showDetail = Boolean(rawMsg && locMsg && locMsg !== stageLabel && (
      /^\d+\/\d+$/.test(rawMsg) ||
      effectiveSt === "upload_images" ||
      effectiveSt === "patch" ||
      effectiveSt === "verify" ||
      effectiveSt === "init_file" ||
      effectiveSt === "wait_ready" ||
      effectiveSt === "importing" ||
      effectiveSt === "create_chapter"
    ));
    APP.pub.progressMsg = showDetail ? `${stageLabel} (${locMsg})` : stageLabel;
    const fill = document.getElementById("pubProgFill");
    const txt = document.getElementById("pubProgTxt");
    if (fill && txt) {
      fill.style.width = APP.pub.progressPct + "%";
      txt.textContent = APP.pub.progressMsg;
    } else if (APP.nav === "publish") {
      APP.render();
    }
  };
  window.__stormSelfPubDone = function (ok, res) {
    APP.pub.pushing = false;
    if (ok) {
      APP.pub.lastError = "";
      APP.pub.lastResult = res;
      if (res && res.meta_summary) {
        APP.pub.autoMeta = res.meta_summary;
        APP.initMetaEdits(res.meta_summary, true);
      }
      APP.pub.progressPct = 100;
      const hasWarn = (res && res.verification && res.verification.all_verified === false) || (res && Array.isArray(res.warnings) && res.warnings.length > 0);
      window.__stormToast(hasWarn ? "info" : "success", APP.t(hasWarn ? "pub_done_warn_title" : "pub_done_title"));
    } else {
      const msg = String(res || "");
      const pid = APP.parseSelfPubId(APP.pub.editorUrl);
      if (pid && (msg.includes("err_sp_postmoderation") || msg.includes("err_sp_in_moderation") || msg.includes("err_sp_edit_locked"))) {
        const reason = msg.includes("err_sp_postmoderation") ? "postmoderation" : (msg.includes("err_sp_in_moderation") ? "moderation" : "locked");
        APP.pub.targetStatus = { book_id: Number(pid), is_on_postmoderation: reason === "postmoderation", can_edit: false, lock_reason: reason };
      }
      const errText = APP.localizeBackendText(res) || String(res || APP.t("sp_push_error_title"));
      APP.pub.lastError = errText;
      window.__stormToast("error", errText);
    }
    APP.render();
  };
  window.__stormSelfPubMetaSyncDone = function (ok, meta, verify) {
    APP.pub.metaSyncing = false;
    if (ok) {
      APP.pub.lastError = "";
      if (meta) {
        APP.pub.autoMeta = meta;
        APP.initMetaEdits(meta, true);
      }
      APP.pub.lastMetaSync = { meta, verification: verify };
      window.__stormToast("success", APP.t("toast_meta_synced"));
    } else {
      const msg = String(meta || "");
      const pid = APP.parseSelfPubId(APP.pub.editorUrl);
      if (pid && (msg.includes("err_sp_postmoderation") || msg.includes("err_sp_in_moderation") || msg.includes("err_sp_edit_locked"))) {
        const reason = msg.includes("err_sp_postmoderation") ? "postmoderation" : (msg.includes("err_sp_in_moderation") ? "moderation" : "locked");
        APP.pub.targetStatus = { book_id: Number(pid), is_on_postmoderation: reason === "postmoderation", can_edit: false, lock_reason: reason };
      }
      const errText = APP.localizeBackendText(meta) || String(meta || APP.t("sp_push_error_title"));
      APP.pub.lastError = errText;
      window.__stormToast("error", errText);
    }
    APP.render();
  };
  window.__stormSelfPubPublished = function (ok, info) {
    if (ok) window.__stormToast("success", `${APP.t("pub_done_title")} (ID ${info})`);
    else window.__stormToast("error", String(info));
  };
  window.__stormHandleBack = function () {
    const sp = document.getElementById("stormSelectPortal");
    if (sp) { window.stormCloseSelectMenu && window.stormCloseSelectMenu(); return true; }
    const cm = document.getElementById("ctxMenu");
    if (cm && !cm.classList.contains("hidden")) { cm.classList.add("hidden"); return true; }
    const mb = document.getElementById("modalBackdrop");
    if (mb && !mb.classList.contains("hidden")) { APP.closeModal(); return true; }
    const fp = document.getElementById("footnotePopover");
    if (fp && !fp.classList.contains("hidden")) { fp.classList.add("hidden"); return true; }
    if (window.STORM_SANCTUARY_BOOK && window.STORM_SANCTUARY_BOOK.isActive()) {
      APP._stopParrotAudioAndMic("navigate");
      if (typeof window.STORM_SANCTUARY_BOOK.handleEscape === "function") window.STORM_SANCTUARY_BOOK.handleEscape();
      else APP.openSanctuaryShelf();
      return true;
    }
    if (window.STORM_SANCTUARY && window.STORM_SANCTUARY.isActive()) {
      APP._stopParrotAudioAndMic("navigate");
      if (typeof window.STORM_SANCTUARY.handleEscape === "function") window.STORM_SANCTUARY.handleEscape();
      else APP.closeSanctuary();
      return true;
    }
    const rsvp = document.getElementById("rsvpOverlay");
    if (rsvp && !rsvp.classList.contains("hidden") && window.STORM_READER) { window.STORM_READER.closeRsvp(); return true; }
    if (window.STORM_READER && window.STORM_READER.autoScrollRaf) { window.STORM_READER.stopAutoScroll(); return true; }
    const dr = document.getElementById("readerDrawer");
    if (dr && !dr.classList.contains("hidden") && window.STORM_READER) { window.STORM_READER.toggleDrawer(null); return true; }
    if (window.STORM_READER && window.STORM_READER.zenMode) { window.STORM_READER.setZen(false); return true; }
    const rs = document.getElementById("readerShell");
    if (rs && !rs.classList.contains("hidden") && window.STORM_READER) { window.STORM_READER.closeShell(); return true; }
    const sb = document.getElementById("sidebar");
    if (sb && sb.classList.contains("mobile-open")) { APP.toggleMobileSidebar(false); return true; }
    if (APP.selectedIds.size > 0) { APP.selectedIds.clear(); APP.render(); return true; }
    if (APP.nav.startsWith("ser:")) { APP.clearSeriesSortOverride(); APP.nav = "series"; APP.render(); return true; }
    if (APP.nav.startsWith("col:")) { APP.nav = "collections"; APP.render(); return true; }
    if (["favorites", "to_read", "postponed", "finished", "dropped", "trash", "authors", "series", "folders", "quotes", "stats", "guide"].includes(APP.nav)) {
      APP.nav = "menu"; APP.render(); return true;
    }
    if (APP.nav !== "all") { APP.nav = "all"; APP.render(); return true; }
    APP.openExitConfirmModal();
    return true;
  };
  window.__stormSafeInsets = function (top, bottom, left, right) {
    const r = document.documentElement.style;
    r.setProperty("--sat", Math.max(0, Number(top) || 0) + "px");
    r.setProperty("--sab", Math.max(0, Number(bottom) || 0) + "px");
    r.setProperty("--sal", Math.max(0, Number(left) || 0) + "px");
    r.setProperty("--sar", Math.max(0, Number(right) || 0) + "px");
  };
  window.__stormAndroidUpdateReady = function (apkPath) {
    if (window.StormAndroid && window.StormAndroid.installApk) {
      window.StormAndroid.installApk(String(apkPath || ""));
    }
  };
  window.__stormAndroidAction = function (action) {
    const sa = window.StormAndroid;
    if (!sa) return;
    const args = Array.prototype.slice.call(arguments, 1);
    const allowed = {
      pickBooks: () => sa.pickBooks && sa.pickBooks(),
      pickFolder: () => sa.pickFolder && sa.pickFolder(Boolean(args[0]), args[1] !== false),
      pickCover: () => sa.pickCover && sa.pickCover(String(args[0] || "")),
      pickBackup: () => sa.pickBackup && sa.pickBackup(),
      pickFont: () => sa.pickFont && sa.pickFont(),
      openUrl: () => sa.openUrl && sa.openUrl(String(args[0] || "")),
      copyText: () => sa.copyText && sa.copyText(String(args[0] || "")),
      setImmersive: () => sa.setImmersive && sa.setImmersive(Boolean(args[0])),
    };
    if (Object.prototype.hasOwnProperty.call(allowed, action)) allowed[action]();
  };
  window.__stormAndroidFileReady = function (filePath, mime) {
    if (!filePath) return;
    if (window.StormAndroid && window.StormAndroid.shareFile) {
      const stack = document.getElementById("toastStack");
      if (stack) {
        const el = document.createElement("div");
        el.className = "toast success";
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.gap = "10px";
        const span = document.createElement("span");
        span.textContent = APP.t("mobile_share");
        const btn = document.createElement("button");
        btn.className = "btn-3d btn-sm btn-primary";
        btn.type = "button";
        btn.textContent = APP.t("mobile_share");
        btn.onclick = () => window.StormAndroid.shareFile(String(filePath), String(mime || "*/*"));
        el.appendChild(span);
        el.appendChild(btn);
        stack.appendChild(el);
        setTimeout(() => el.remove(), 6000);
      }
    }
  };

  // Universal 13-Theme Context Menu (DEF-034 / Law 82, zero emojis, Escape LIFO)
  const StormContextMenu = (function () {
    const ICONS = {
      copy: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" stroke="var(--ico-sky)"/><path d="M4 15V5a2 2 0 0 1 2-2h9" stroke="var(--ico-indigo)"/><line x1="10" y1="13" x2="16" y2="13" stroke="var(--ico-cyan)"/><line x1="10" y1="17" x2="14" y2="17" stroke="var(--ico-teal)"/></svg>',
      selectAll: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" stroke="var(--ico-violet)"/><path d="M7 9l2 2 4-4" stroke="var(--ico-emerald)"/><line x1="7" y1="15" x2="17" y2="15" stroke="var(--ico-sky)"/></svg>',
      refresh: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4.9L3 9" stroke="var(--ico-cyan)"/><path d="M4 13a8 8 0 0 0 14.3 4.9L21 15" stroke="var(--ico-teal)"/><polyline points="3 4 3 9 8 9" stroke="var(--ico-sky)"/><polyline points="21 20 21 15 16 15" stroke="var(--ico-emerald)"/></svg>',
      settings: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.4" stroke="var(--ico-amber)"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.2 5.2l1.9 1.9M16.9 16.9l1.9 1.9M18.8 5.2l-1.9 1.9M7.1 16.9l-1.9 1.9" stroke="var(--ico-indigo)"/><circle cx="12" cy="12" r="6.8" stroke="var(--ico-sky)" stroke-dasharray="3.2 2.2"/></svg>',
      fullscreen: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V5a2 2 0 0 1 2-2h4M21 9V5a2 2 0 0 0-2-2h-4" stroke="var(--ico-cyan)"/><path d="M3 15v4a2 2 0 0 0 2 2h4M21 15v4a2 2 0 0 1-2 2h-4" stroke="var(--ico-emerald)"/><rect x="8" y="8" width="8" height="8" rx="1.5" stroke="var(--ico-violet)"/></svg>',
      table: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" stroke="var(--ico-indigo)"/><line x1="3" y1="9.5" x2="21" y2="9.5" stroke="var(--ico-sky)"/><line x1="3" y1="14.5" x2="21" y2="14.5" stroke="var(--ico-cyan)"/><line x1="9.5" y1="9.5" x2="9.5" y2="20" stroke="var(--ico-teal)"/></svg>',
      info: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5" stroke="var(--ico-sky)"/><line x1="12" y1="11" x2="12" y2="16.5" stroke="var(--ico-cyan)"/><circle cx="12" cy="7.6" r="1" fill="var(--ico-amber)" stroke="none"/></svg>',
      close: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" stroke="var(--ico-rose)" stroke-opacity="0.7"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5" stroke="var(--ico-pink)"/><line x1="15.5" y1="8.5" x2="8.5" y2="15.5" stroke="var(--ico-orange)"/></svg>',
      trash: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16" stroke="var(--ico-orange)"/><path d="M9 6.5V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke="var(--ico-amber)"/><path d="M6.5 6.5l1.1 13.2a2 2 0 0 0 2 1.8h4.8a2 2 0 0 0 2-1.8l1.1-13.2" stroke="var(--ico-rose)"/><line x1="10.2" y1="11" x2="10.2" y2="16.5" stroke="var(--ico-pink)"/><line x1="13.8" y1="11" x2="13.8" y2="16.5" stroke="var(--ico-pink)"/></svg>',
      shelf: '<svg class="storm-ico" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" stroke="var(--ico-violet)"/><line x1="3" y1="12" x2="21" y2="12" stroke="var(--ico-amber)"/><path d="M7 5.5v4M11 5v4.5M15 6l2 3.5" stroke="var(--ico-emerald)"/><path d="M7 14.5v4.5M11.5 14v5M16 15v4" stroke="var(--ico-sky)"/></svg>',
    };

    const tSafe = (k, fb) => {
      try {
        const v = APP.t(k);
        return (v && v !== k) ? v : fb;
      } catch (err) {
        if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormCtx:t]", err);
        return fb;
      }
    };

    const safeCopy = (text) => {
      try {
        const str = String(text || "");
        if (!str) return;
        if (APP && typeof APP.ipc === "function" && (window.ipc || window.StormAndroid)) {
          APP.ipc("copy_text", { text: str });
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(str).catch((err) => {
            if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormCtx:copy]", err);
          });
        }
      } catch (err) {
        if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormCtx:copy]", err);
      }
    };

    let menuEl = null;
    let lastTriggerEl = null;

    function ensureMenu() {
      if (menuEl && menuEl.isConnected) return menuEl;
      const host = document.body;
      menuEl = document.createElement("div");
      menuEl.className = "storm-ctx-menu";
      menuEl.setAttribute("role", "menu");
      menuEl.setAttribute("aria-label", tSafe("nav_all", "Menu"));
      menuEl.hidden = true;
      host.appendChild(menuEl);
      return menuEl;
    }

    function isOpen() {
      return Boolean(menuEl && !menuEl.hidden);
    }

    function getButtons() {
      return menuEl ? Array.from(menuEl.querySelectorAll("button.storm-ctx-item:not(:disabled)")) : [];
    }

    function close() {
      if (!menuEl || menuEl.hidden) return;
      menuEl.hidden = true;
      menuEl.innerHTML = "";
      if (lastTriggerEl && typeof lastTriggerEl.focus === "function" && lastTriggerEl.isConnected) {
        try {
          lastTriggerEl.focus({ preventScroll: true });
        } catch (err) {
          if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormCtx:focus]", err);
        }
      }
      lastTriggerEl = null;
    }

    function openAt(x, y, spec) {
      const legacyCtx = document.getElementById("ctxMenu");
      if (legacyCtx) legacyCtx.classList.add("hidden");
      const m = ensureMenu();
      m.innerHTML = "";
      if (spec && spec.header) {
        const hd = document.createElement("div");
        hd.className = "storm-ctx-header";
        hd.textContent = String(spec.header);
        m.appendChild(hd);
      }
      for (const it of (spec && Array.isArray(spec.items) ? spec.items : [])) {
        if (!it) continue;
        if (it.sep) {
          const sp = document.createElement("div");
          sp.className = "storm-ctx-sep";
          sp.setAttribute("role", "separator");
          m.appendChild(sp);
          continue;
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "storm-ctx-item" + (it.danger ? " is-danger" : "");
        btn.setAttribute("role", "menuitem");
        if (it.disabled) btn.disabled = true;
        const ico = document.createElement("span");
        ico.className = "storm-ctx-ico";
        ico.innerHTML = ICONS[it.icon] || ICONS.info;
        const lbl = document.createElement("span");
        lbl.className = "storm-ctx-lbl";
        lbl.textContent = String(it.label || "");
        btn.appendChild(ico);
        btn.appendChild(lbl);
        if (it.kbd) {
          const kbd = document.createElement("span");
          kbd.className = "storm-ctx-kbd";
          kbd.textContent = String(it.kbd);
          btn.appendChild(kbd);
        }
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          close();
          if (typeof it.action === "function") {
            try {
              it.action();
            } catch (err) {
              if (typeof globalThis !== "undefined" && globalThis.__STORM_DEBUG_LOG && typeof console !== "undefined") console.debug("[StormCtx:action]", err);
            }
          }
        });
        m.appendChild(btn);
      }
      m.hidden = false;
      m.style.left = "0px";
      m.style.top = "0px";
      const r = m.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cx = Math.max(8, Math.min(Math.round(x), Math.max(8, Math.round(vw - r.width - 8))));
      const cy = Math.max(8, Math.min(Math.round(y), Math.max(8, Math.round(vh - r.height - 8))));
      m.style.left = cx + "px";
      m.style.top = cy + "px";
    }

    function resolveForTarget(target) {
      const el = target && target.nodeType === 1 ? target : null;
      if (el && el.closest("input, textarea, [contenteditable='true']")) {
        const inp = el.closest("input, textarea, [contenteditable='true']");
        return {
          header: tSafe("edit", "Edit"),
          items: [
            { label: tSafe("hl_copy", "Copy"), icon: "copy", kbd: "Ctrl+C", action: () => safeCopy(inp.value || inp.textContent || "") },
            { label: tSafe("select_all", "Select all"), icon: "selectAll", kbd: "Ctrl+A", action: () => { if (typeof inp.select === "function") inp.select(); } },
            { sep: true },
            { label: tSafe("batch_clear", "Clear"), icon: "trash", danger: true, disabled: Boolean(inp.readOnly || inp.disabled), action: () => { if ("value" in inp) { inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true })); } } },
          ],
        };
      }
      if (el && el.closest("table, thead, tbody, tr, td, th")) {
        const row = el.closest("tr");
        const cell = el.closest("td, th");
        return {
          header: tSafe("view_table", "Table"),
          items: [
            { label: tSafe("hl_copy", "Copy"), icon: "copy", action: () => safeCopy(cell ? cell.innerText.trim() : "") },
            { label: tSafe("nav_all", "All books"), icon: "table", action: () => safeCopy(row ? row.innerText.replace(/\s+/g, " ").trim() : "") },
            { sep: true },
            { label: tSafe("update_now", "Update"), icon: "refresh", kbd: "F5", action: () => APP.render && APP.render() },
          ],
        };
      }
      if (el && el.closest(".st-toggle-card, .hv-switch-card, #modalCard, .settings-section-card")) {
        const card = el.closest(".st-toggle-card, .hv-switch-card, .settings-section-card") || el;
        return {
          header: tSafe("settings_title", "Settings"),
          items: [
            { label: tSafe("hl_copy", "Copy"), icon: "copy", action: () => safeCopy((card.textContent || "").replace(/\s+/g, " ").trim().slice(0, 240)) },
            { label: tSafe("close", "Close"), icon: "close", kbd: "Esc", action: () => { if (APP.closeModal) APP.closeModal(); } },
          ],
        };
      }
      if (el && el.closest(".sidebar, .nav-item, .titlebar, .modal-tabs")) {
        const lbl = ((el.closest(".nav-item, .modal-tab, button") || el).textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
        return {
          header: lbl || "STORM READER",
          items: [
            { label: tSafe("nav_all", "All books"), icon: "table", action: () => { if (APP.clearSeriesSortOverride) APP.clearSeriesSortOverride(); APP.nav = "all"; if (APP.selectedIds) APP.selectedIds.clear(); if (APP.render) APP.render(); } },
            { label: tSafe("nav_sanctuary", "3D Shelf"), icon: "shelf", action: () => { if (APP.openSanctuaryShelf) APP.openSanctuaryShelf(); } },
            { label: tSafe("settings_title", "Settings"), icon: "settings", kbd: "Ctrl+,", action: () => { if (APP.openSettingsModal) APP.openSettingsModal(); } },
            { sep: true },
            { label: tSafe("reader_fullscreen", "Fullscreen"), icon: "fullscreen", kbd: "F11", action: () => { if (APP.toggleFullscreen) APP.toggleFullscreen(); } },
          ],
        };
      }
      const sel = String(window.getSelection ? window.getSelection() : "").trim();
      return {
        header: "STORM PRISM",
        items: [
          { label: tSafe("hl_copy", "Copy"), icon: "copy", kbd: "Ctrl+C", disabled: !sel, action: () => safeCopy(sel) },
          { label: tSafe("nav_sanctuary", "3D Shelf"), icon: "shelf", action: () => { if (APP.openSanctuaryShelf) APP.openSanctuaryShelf(); } },
          { label: tSafe("settings_title", "Settings"), icon: "settings", kbd: "Ctrl+,", action: () => { if (APP.openSettingsModal) APP.openSettingsModal(); } },
          { sep: true },
          { label: tSafe("reader_fullscreen", "Fullscreen"), icon: "fullscreen", kbd: "F11", action: () => { if (APP.toggleFullscreen) APP.toggleFullscreen(); } },
          { label: tSafe("update_now", "Update"), icon: "refresh", kbd: "F5", action: () => APP.render && APP.render() },
        ],
      };
    }

    function bind() {
      if (bind._done) return;
      bind._done = true;
      document.addEventListener("contextmenu", (e) => {
        if (e.defaultPrevented) return;
        const target = e.target;
        if (target && target.closest && target.closest(".sanctuary-shell canvas, .sanctuary-book-shell canvas, .sanctuary-canvas-host canvas")) return;
        lastTriggerEl = document.activeElement;
        const spec = resolveForTarget(target);
        e.preventDefault();
        e.stopPropagation();
        const ptX = (e.clientX || e.clientY) ? e.clientX : Math.round(window.innerWidth * 0.25);
        const ptY = (e.clientX || e.clientY) ? e.clientY : Math.round(window.innerHeight * 0.25);
        openAt(ptX, ptY, spec);
      });
      document.addEventListener("keydown", (e) => {
        if (!isOpen()) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        const btns = getButtons();
        if (!btns.length) return;
        const curIdx = btns.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          btns[(curIdx + 1) % btns.length].focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          btns[(curIdx <= 0 ? btns.length : curIdx) - 1].focus();
        } else if (e.key === "Home") {
          e.preventDefault();
          btns[0].focus();
        } else if (e.key === "End") {
          e.preventDefault();
          btns[btns.length - 1].focus();
        } else if (e.key === "Enter" && curIdx >= 0) {
          e.preventDefault();
          btns[curIdx].click();
        }
      }, true);
      document.addEventListener("click", (e) => {
        if (!isOpen()) return;
        if (menuEl && !menuEl.contains(e.target)) close();
      });
      window.addEventListener("resize", close);
      window.addEventListener("scroll", close, true);
    }

    return { bind, openAt, close, isOpen, resolveForTarget };
  })();
  window.StormContextMenu = StormContextMenu;

  document.addEventListener("DOMContentLoaded", () => {
    StormContextMenu.bind();
    APP.init();
  });
})();
