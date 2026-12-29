/* STORM READER - Interactive Multilingual Guide (Law #46, STORM LIMITS parity) */
(function () {
  "use strict";

  const CHAPTERS = [
    {
      id: "library",
      titleKey: "guide_ch_library",
      img: "/guide/library.png",
      jumpNav: "all",
      jumpKey: "guide_jump_library",
      pins: [
        { n: 1, x: 16.7, y: 51.2, bx: 0.9, by: 16.2, bw: 15.8, bh: 35.0, tKey: "guide_l1_t", dKey: "guide_l1_d" },
        { n: 2, x: 19.7, y: 19.8, bx: 19.7, by: 19.8, bw: 45.8, bh: 4.2, tKey: "guide_l2_t", dKey: "guide_l2_d" },
        { n: 3, x: 17.4, y: 89.3, bx: 0.9, by: 89.3, bw: 16.5, bh: 9.2, tKey: "guide_l3_t", dKey: "guide_l3_d" },
        { n: 4, x: 98.0, y: 19.8, bx: 88.3, by: 19.8, bw: 9.9, bh: 4.2, tKey: "guide_l4_t", dKey: "guide_l4_d" },
        { n: 5, x: 31.9, y: 30.8, bx: 19.7, by: 30.8, bw: 12.2, bh: 44.5, tKey: "guide_l5_t", dKey: "guide_l5_d" }
      ]
    },
    {
      id: "reader",
      titleKey: "guide_ch_reader",
      img: "/guide/reader.png",
      jumpNav: "all",
      jumpKey: "guide_jump_reader",
      pins: [
        { n: 1, x: 68.0, y: 10.1, bx: 68.0, by: 10.1, bw: 31.9, bh: 84.7, tKey: "guide_r1_t", dKey: "guide_r1_d" },
        { n: 2, x: 73.5, y: 9.3, bx: 73.5, by: 5.5, bw: 9.2, bh: 3.8, tKey: "guide_r2_t", dKey: "guide_r2_d" },
        { n: 3, x: 2.0, y: 10.1, bx: 0.1, by: 10.1, bw: 67.9, bh: 84.7, tKey: "guide_r3_t", dKey: "guide_r3_d" },
        { n: 4, x: 90.4, y: 9.1, bx: 88.0, by: 5.6, bw: 2.4, bh: 3.5, tKey: "guide_r4_t", dKey: "guide_r4_d" },
        { n: 5, x: 2.0, y: 94.8, bx: 0.1, by: 94.8, bw: 99.9, bh: 5.1, tKey: "guide_r5_t", dKey: "guide_r5_d" }
      ]
    },
    {
      id: "publish",
      titleKey: "guide_ch_publish",
      img: "/guide/publish.png",
      jumpNav: "publish",
      jumpKey: "guide_jump_publish",
      pins: [
        { n: 1, x: 19.8, y: 27.6, bx: 19.8, by: 27.6, bw: 38.4, bh: 22.0, tKey: "guide_p1_t", dKey: "guide_p1_d" },
        { n: 2, x: 98.0, y: 27.6, bx: 59.6, by: 27.6, bw: 38.4, bh: 48.0, tKey: "guide_p2_t", dKey: "guide_p2_d" },
        { n: 3, x: 19.8, y: 79.8, bx: 19.8, by: 79.8, bw: 78.2, bh: 18.8, tKey: "guide_p3_t", dKey: "guide_p3_d" },
        { n: 4, x: 19.8, y: 16.6, bx: 19.8, by: 16.6, bw: 78.2, bh: 8.8, tKey: "guide_p4_t", dKey: "guide_p4_d" },
        { n: 5, x: 97.0, y: 17.6, bx: 83.2, by: 17.6, bw: 13.8, bh: 4.2, tKey: "guide_p5_t", dKey: "guide_p5_d" }
      ]
    },
    {
      id: "settings",
      titleKey: "guide_ch_settings",
      img: "/guide/settings.png",
      jumpAction: "settings",
      jumpKey: "guide_jump_settings",
      pins: [
        { n: 1, x: 79.5, y: 50.8, bx: 20.5, by: 50.8, bw: 59.0, bh: 30.2, tKey: "guide_s1_t", dKey: "guide_s1_d" },
        { n: 2, x: 79.5, y: 15.8, bx: 20.5, by: 15.8, bw: 59.0, bh: 10.5, tKey: "guide_s2_t", dKey: "guide_s2_d" },
        { n: 3, x: 19.4, y: 5.3, bx: 19.4, by: 5.3, bw: 61.2, bh: 89.4, tKey: "guide_s3_t", dKey: "guide_s3_d" },
        { n: 4, x: 58.0, y: 10.6, bx: 37.5, by: 10.6, bw: 20.5, bh: 4.2, tKey: "guide_s4_t", dKey: "guide_s4_d" }
      ]
    },
    {
      id: "sanctuary",
      titleKey: "guide_ch_sanctuary",
      img: "/guide/library.png",
      jumpAction: "sanctuary",
      jumpKey: "guide_jump_sanctuary",
      pins: [
        { n: 1, x: 24.0, y: 42.0, bx: 10.0, by: 20.0, bw: 32.0, bh: 44.0, tKey: "guide_k1_t", dKey: "guide_k1_d" },
        { n: 2, x: 56.0, y: 48.0, bx: 38.0, by: 22.0, bw: 40.0, bh: 52.0, tKey: "guide_k2_t", dKey: "guide_k2_d" },
        { n: 3, x: 88.0, y: 14.0, bx: 78.0, by: 4.0, bw: 20.0, bh: 14.0, tKey: "guide_k3_t", dKey: "guide_k3_d" }
      ]
    }
  ];

  const Guide = {
    chapterIdx: 0,
    pinIdx: 0,

    render(root, app) {
      if (!root) return;
      const ch = CHAPTERS[this.chapterIdx] || CHAPTERS[0];
      const activePin = ch.pins[this.pinIdx] || ch.pins[0];
      const isRtl = document.documentElement.dir === "rtl";

      root.innerHTML = `<div class="guide-shell">
        <div class="page-head">
          <div>
            <h1 class="page-title">${app.esc(app.t("guide_title"))}</h1>
            <p class="page-sub">${app.esc(app.t("guide_sub"))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-3d btn-ghost" id="btnGuideHotkeys" type="button">${app.esc(app.t("hotkeys_btn"))}</button>
            <button class="btn-3d btn-primary" id="btnGuideJump" type="button">${app.esc(app.t(ch.jumpKey))}</button>
          </div>
        </div>

        <div class="guide-tabs">
          ${CHAPTERS.map((c, i) => `<button class="guide-tab ${i === this.chapterIdx ? "active" : ""}" data-gch="${i}" type="button">${app.esc(app.t(c.titleKey))}</button>`).join("")}
        </div>

        <div class="guide-grid">
          <div class="guide-left-col">
            <div class="guide-shot-wrap">
              <img src="${ch.img}" alt="${app.esc(app.t(ch.titleKey))}" draggable="false"/>
              ${ch.pins.map((p, i) => {
                const bx = isRtl ? 100 - p.bx - p.bw : p.bx;
                const px = isRtl ? 100 - p.x : p.x;
                return `<div class="guide-box ${i === this.pinIdx ? "active" : ""}" style="left:${bx}%;top:${p.by}%;width:${p.bw}%;height:${p.bh}%"></div>
                  <button class="guide-pin ${i === this.pinIdx ? "active" : ""}" data-gpin="${i}" type="button" style="left:${px}%;top:${p.y}%" aria-label="${app.esc(app.t(p.tKey))}">${p.n}</button>`;
              }).join("")}
            </div>
            <div class="guide-kb-strip">
              <strong class="guide-kb-title">${app.esc(app.t("kb_title"))}:</strong>
              <span><kbd>F11</kbd> ${app.esc(app.t("hk_f11"))}</span>
              <span><kbd>F1</kbd> / <kbd>?</kbd> ${app.esc(app.t("hk_f1"))}</span>
              <span><kbd>Ctrl+6</kbd> ${app.esc(app.t("nav_sanctuary_cta"))}</span>
              <span><kbd>R</kbd>/<kbd>L</kbd> ${app.esc(app.t("sanc_book_rotate"))}</span>
              <span><kbd>Esc</kbd> ${app.esc(app.t("kb_esc"))}</span>
            </div>
          </div>

          <div class="guide-steps">
            <div class="guide-steps-list">
              ${ch.pins.map((p, i) => `<div class="guide-step-card ${i === this.pinIdx ? "active" : ""}" data-gpin="${i}">
                <div class="guide-card-num">${p.n}</div>
                <div style="min-width:0">
                  <h4>${app.esc(app.t(p.tKey))}</h4>
                  <p>${app.esc(app.t(p.dKey))}</p>
                </div>
              </div>`).join("")}
            </div>
            <div class="guide-nav-row">
              <button class="btn-3d btn-sm btn-ghost" id="btnGuidePrev" type="button">${app.esc(app.t("reader_prev"))}</button>
              <span class="guide-counter tabular">${activePin.n} / ${ch.pins.length}</span>
              <button class="btn-3d btn-sm btn-primary" id="btnGuideNext" type="button">${app.esc(app.t("reader_next"))}</button>
            </div>
          </div>
        </div>
      </div>`;

      root.querySelectorAll("[data-gch]").forEach((b) => {
        b.onclick = () => {
          this.chapterIdx = Number(b.dataset.gch);
          this.pinIdx = 0;
          this.render(root, app);
        };
      });
      root.querySelectorAll("[data-gpin]").forEach((el) => {
        el.onclick = () => {
          this.pinIdx = Number(el.dataset.gpin);
          this.render(root, app);
        };
      });
      const prev = document.getElementById("btnGuidePrev");
      if (prev) prev.onclick = () => {
        this.pinIdx = (this.pinIdx - 1 + ch.pins.length) % ch.pins.length;
        this.render(root, app);
      };
      const next = document.getElementById("btnGuideNext");
      if (next) next.onclick = () => {
        this.pinIdx = (this.pinIdx + 1) % ch.pins.length;
        this.render(root, app);
      };
      const hkBtn = document.getElementById("btnGuideHotkeys");
      if (hkBtn && typeof app.openHotkeyMapModal === "function") {
        hkBtn.onclick = () => app.openHotkeyMapModal();
      }
      const jump = document.getElementById("btnGuideJump");
      if (jump) jump.onclick = () => {
        if (ch.jumpAction === "settings") {
          app.openSettingsModal();
        } else if (ch.jumpAction === "sanctuary" && typeof app.openSanctuary === "function") {
          app.openSanctuary();
        } else {
          app.nav = ch.jumpNav || "all";
          app.render();
        }
      };
    },

    step(delta, app) {
      const ch = CHAPTERS[this.chapterIdx] || CHAPTERS[0];
      this.pinIdx = (this.pinIdx + delta + ch.pins.length) % ch.pins.length;
      const root = document.getElementById("mainScroll");
      if (root) this.render(root, app);
    }
  };

  window.STORM_GUIDE = Guide;
})();
