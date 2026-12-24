/* STORM READER - Interactive Multilingual Guide (Law #46) */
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
        { n: 1, x: 10, y: 27, bx: 1, by: 14, bw: 16, bh: 42, tKey: "guide_l1_t", dKey: "guide_l1_d" },
        { n: 2, x: 48, y: 25, bx: 20, by: 22, bw: 56, bh: 7, tKey: "guide_l2_t", dKey: "guide_l2_d" },
        { n: 3, x: 9, y: 92, bx: 1, by: 88, bw: 16, bh: 11, tKey: "guide_l3_t", dKey: "guide_l3_d" },
        { n: 4, x: 88, y: 25, bx: 77, by: 22, bw: 21, bh: 7, tKey: "guide_l4_t", dKey: "guide_l4_d" },
        { n: 5, x: 9, y: 78, bx: 1, by: 70, bw: 16, bh: 15, tKey: "guide_l5_t", dKey: "guide_l5_d" }
      ]
    },
    {
      id: "reader",
      titleKey: "guide_ch_reader",
      img: "/guide/reader.png",
      jumpNav: "all",
      jumpKey: "guide_jump_reader",
      pins: [
        { n: 1, x: 82, y: 24, bx: 64, by: 7, bw: 35, bh: 85, tKey: "guide_r1_t", dKey: "guide_r1_d" },
        { n: 2, x: 64, y: 4, bx: 55, by: 1, bw: 20, bh: 6, tKey: "guide_r2_t", dKey: "guide_r2_d" },
        { n: 3, x: 42, y: 44, bx: 22, by: 26, bw: 44, bh: 32, tKey: "guide_r3_t", dKey: "guide_r3_d" },
        { n: 4, x: 79, y: 4, bx: 74, by: 1, bw: 10, bh: 6, tKey: "guide_r4_t", dKey: "guide_r4_d" },
        { n: 5, x: 48, y: 95, bx: 12, by: 91, bw: 76, bh: 7, tKey: "guide_r5_t", dKey: "guide_r5_d" }
      ]
    },
    {
      id: "publish",
      titleKey: "guide_ch_publish",
      img: "/guide/publish.png",
      jumpNav: "publish",
      jumpKey: "guide_jump_publish",
      pins: [
        { n: 1, x: 39, y: 28, bx: 20, by: 16, bw: 38, bh: 34, tKey: "guide_p1_t", dKey: "guide_p1_d" },
        { n: 2, x: 79, y: 28, bx: 60, by: 16, bw: 38, bh: 34, tKey: "guide_p2_t", dKey: "guide_p2_d" },
        { n: 3, x: 58, y: 61, bx: 20, by: 52, bw: 78, bh: 18, tKey: "guide_p3_t", dKey: "guide_p3_d" },
        { n: 4, x: 38, y: 80, bx: 20, by: 72, bw: 38, bh: 16, tKey: "guide_p4_t", dKey: "guide_p4_d" },
        { n: 5, x: 78, y: 80, bx: 60, by: 72, bw: 38, bh: 16, tKey: "guide_p5_t", dKey: "guide_p5_d" }
      ]
    },
    {
      id: "settings",
      titleKey: "guide_ch_settings",
      img: "/guide/settings.png",
      jumpAction: "settings",
      jumpKey: "guide_jump_settings",
      pins: [
        { n: 1, x: 38, y: 38, bx: 24, by: 27, bw: 50, bh: 22, tKey: "guide_s1_t", dKey: "guide_s1_d" },
        { n: 2, x: 64, y: 32, bx: 50, by: 27, bw: 24, bh: 10, tKey: "guide_s2_t", dKey: "guide_s2_d" },
        { n: 3, x: 50, y: 22, bx: 24, by: 19, bw: 52, bh: 7, tKey: "guide_s3_t", dKey: "guide_s3_d" },
        { n: 4, x: 75, y: 76, bx: 66, by: 68, bw: 12, bh: 14, tKey: "guide_s4_t", dKey: "guide_s4_d" }
      ]
    }
  ];

  const Guide = {
    chapterIdx: 0,
    pinIdx: 0,

    render(root, app) {
      const ch = CHAPTERS[this.chapterIdx] || CHAPTERS[0];
      const activePin = ch.pins[this.pinIdx] || ch.pins[0];
      const isRtl = document.documentElement.dir === "rtl";

      root.innerHTML = `<div class="guide-shell">
        <div class="page-head">
          <div>
            <h1 class="page-title">${app.esc(app.t("guide_title"))}</h1>
            <p class="page-sub">${app.esc(app.t("guide_sub"))}</p>
          </div>
          <button class="btn-3d btn-primary" id="btnGuideJump" type="button">${app.esc(app.t(ch.jumpKey))}</button>
        </div>

        <div class="guide-tabs">
          ${CHAPTERS.map((c, i) => `<button class="guide-tab ${i === this.chapterIdx ? "active" : ""}" data-gch="${i}" type="button">${app.esc(app.t(c.titleKey))}</button>`).join("")}
        </div>

        <div class="guide-grid">
          <div class="guide-shot-wrap">
            <img src="${ch.img}" alt="${app.esc(app.t(ch.titleKey))}" draggable="false"/>
            ${ch.pins.map((p, i) => {
              const bx = isRtl ? 100 - p.bx - p.bw : p.bx;
              const px = isRtl ? 100 - p.x : p.x;
              return `<div class="guide-box ${i === this.pinIdx ? "active" : ""}" style="left:${bx}%;top:${p.by}%;width:${p.bw}%;height:${p.bh}%"></div>
                <button class="guide-pin ${i === this.pinIdx ? "active" : ""}" data-gpin="${i}" type="button" style="left:${px}%;top:${p.y}%" aria-label="${app.esc(app.t(p.tKey))}">${p.n}</button>`;
            }).join("")}
          </div>

          <div class="guide-steps">
            ${ch.pins.map((p, i) => `<div class="guide-step-card ${i === this.pinIdx ? "active" : ""}" data-gpin="${i}">
              <div class="guide-card-num">${p.n}</div>
              <div>
                <h4>${app.esc(app.t(p.tKey))}</h4>
                <p>${app.esc(app.t(p.dKey))}</p>
              </div>
            </div>`).join("")}
            <div class="guide-nav-row">
              <button class="btn-3d btn-sm btn-ghost" id="btnGuidePrev" type="button">${app.esc(app.t("reader_prev"))}</button>
              <span style="font-size:12px;color:var(--muted)" class="tabular">${activePin.n} / ${ch.pins.length}</span>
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
      const jump = document.getElementById("btnGuideJump");
      if (jump) jump.onclick = () => {
        if (ch.jumpAction === "settings") {
          app.openSettingsModal();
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
