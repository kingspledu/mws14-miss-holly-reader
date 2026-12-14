(() => {
  const DATA = window.BOOK_DATA;
  const VOCAB = window.VOCABULARY_DATA || [];
  const GEN = window.GENERATED_SCENES || {};

  const state = {
    mode: localStorage.getItem("mws14_mode") || "page",
    theme: localStorage.getItem("mws14_theme") || "paper",
    fontSize: Number(localStorage.getItem("mws14_font") || 18),
    lineHeight: Number(localStorage.getItem("mws14_lh") || 1.65),
    vocabScale: Number(localStorage.getItem("mws14_vscale") || 1.0),
    showArt: localStorage.getItem("mws14_art") !== "0",
    page: 1,
    sceneIdx: 0,
    isImmersiveFs: false,
  };

  // Build vocab regex sorted longest-first for click-only inline buttons
  const vocabMap = new Map();
  VOCAB.forEach((v, i) => vocabMap.set(v.word.toLowerCase(), { ...v, vid: `v${String(i + 1).padStart(4, "0")}` }));
  const escapedWords = VOCAB.map(v => v.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const vocabRegex = escapedWords.length ? new RegExp(`(${escapedWords.join("|")})`, "gi") : null;

  function escHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderSentenceHtml(sentObj) {
    const raw = sentObj.text;
    if (!vocabRegex) {
      return `<span class="reading-sentence" data-sentence="${sentObj.id}">${escHtml(raw)} </span>`;
    }
    const parts = raw.split(vocabRegex);
    const inner = parts.map(p => {
      const hit = vocabMap.get(p.toLowerCase());
      if (hit) {
        return `<button type="button" class="vocab-word" data-vocab="${hit.vid}" data-word="${escHtml(hit.word.toLowerCase())}">${escHtml(p)}</button>`;
      }
      return escHtml(p);
    }).join("");
    return `<span class="reading-sentence" data-sentence="${sentObj.id}">${inner} </span>`;
  }

  function renderSceneBlock(sc, includeChapterHeader) {
    const hasArt = Boolean(GEN[sc.scene_id]);
    const artHtml = state.showArt
      ? (hasArt
          ? `<figure class="scene-figure"><img src="${sc.image}" alt="${escHtml(sc.setting)} — ${escHtml(sc.shot_type)}" loading="lazy"></figure>`
          : `<figure class="scene-figure"><div class="scene-placeholder"><strong>🎬 ${sc.scene_id.toUpperCase()} · ${escHtml(sc.shot_type)}</strong><span>📍 ${escHtml(sc.setting)}</span><span>실사 35mm 삽화 대기 중 (Phase 3 생성 후 자동 반영)</span></div></figure>`)
      : "";
    const chHead = includeChapterHeader
      ? `<div class="chapter-heading"><div class="ch-num">Chapter ${sc.chapter_number}</div><h2>${escHtml(sc.chapter_title)}</h2></div>`
      : "";
    const sentsHtml = sc.sentences.map(renderSentenceHtml).join("");
    return `
      ${chHead}
      <article class="scene-block" data-scene-id="${sc.scene_id}" data-page="${sc.page}">
        <div class="scene-meta">
          <span>${sc.scene_id.toUpperCase()} · ${escHtml(sc.shot_type)}</span>
          <span>p. ${sc.page} · ${escHtml(sc.setting)}</span>
        </div>
        ${artHtml}
        <div class="story-text" id="${sc.paragraph_id}" data-paragraph="true">${sentsHtml}</div>
      </article>
    `;
  }

  // DOM refs
  const verticalMain = document.getElementById("verticalMain");
  const pageNavBar = document.getElementById("pageNavBar");
  const pageIndicator = document.getElementById("pageIndicator");
  const spreadContainer = document.getElementById("spreadContainer");
  const spreadBook = document.getElementById("spreadBook");
  const spreadImgFrame = document.getElementById("spreadImgFrame");
  const spreadImg = document.getElementById("spreadImg");
  const spreadPlaceholder = document.getElementById("spreadPlaceholder");
  const spreadChapterLabel = document.getElementById("spreadChapterLabel");
  const spreadSceneLabel = document.getElementById("spreadSceneLabel");
  const spreadVerse = document.getElementById("spreadVerse");
  const spreadVerseWrap = document.getElementById("spreadVerseWrap");
  const sceneSlider = document.getElementById("sceneSlider");
  const sceneCounter = document.getElementById("sceneCounter");
  const btnFsMenu = document.getElementById("btnFsMenu");
  const btnZoomReset = document.getElementById("btnZoomReset");
  const vocabPopup = document.getElementById("vocabPopup");

  // Apply settings
  function applySettings() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.style.setProperty("--reader-font-size", `${state.fontSize}pt`);
    document.documentElement.style.setProperty("--reader-line-height", String(state.lineHeight));
    document.documentElement.style.setProperty("--vocab-scale", String(state.vocabScale));
    document.getElementById("fontVal").textContent = `${state.fontSize}pt`;
    document.getElementById("lhVal").textContent = state.lineHeight.toFixed(2);
    document.getElementById("vocabVal").textContent = `${state.vocabScale.toFixed(1)}×`;
    document.getElementById("fontSlider").value = state.fontSize;
    document.getElementById("lhSlider").value = state.lineHeight;
    document.getElementById("vocabSlider").value = state.vocabScale;
    document.querySelectorAll("[data-theme-pick]").forEach(b => b.classList.toggle("active", b.dataset.themePick === state.theme));
    document.getElementById("btnToggleArt").classList.toggle("active", state.showArt);
    localStorage.setItem("mws14_theme", state.theme);
    localStorage.setItem("mws14_font", String(state.fontSize));
    localStorage.setItem("mws14_lh", String(state.lineHeight));
    localStorage.setItem("mws14_vscale", String(state.vocabScale));
    localStorage.setItem("mws14_art", state.showArt ? "1" : "0");
  }

  // Render vertical modes (Page or Scroll) with fixed chapter sections
  function renderVertical() {
    if (state.mode === "page") {
      const pageScenes = DATA.scenes.filter(s => s.page === state.page);
      const list = pageScenes.length ? pageScenes : [DATA.scenes[state.sceneIdx]];
      let lastCh = -1;
      let html = `<section class="chapter" id="chapter-${String(list[0].chapter_number).padStart(2, "0")}">`;
      for (const sc of list) {
        const isFirstOfCh = sc.scene_id === DATA.chapters[sc.chapter_number - 1].scene_ids[0];
        html += renderSceneBlock(sc, isFirstOfCh && sc.chapter_number !== lastCh);
        lastCh = sc.chapter_number;
      }
      html += "</section>";
      verticalMain.innerHTML = html;
      pageIndicator.textContent = `p. ${state.page} / ${DATA.total_pages}`;
      pageNavBar.classList.remove("hidden");
    } else {
      let html = "";
      for (const ch of DATA.chapters) {
        html += `<section class="chapter" id="chapter-${String(ch.number).padStart(2, "0")}">`;
        const chScenes = DATA.scenes.filter(s => s.chapter_number === ch.number);
        chScenes.forEach((sc, idx) => {
          html += renderSceneBlock(sc, idx === 0);
        });
        html += "</section>";
      }
      verticalMain.innerHTML = html;
      pageNavBar.classList.add("hidden");
    }
  }

  // Pinch-zoom & pan state for Landscape left illustration
  let imgScale = 1, imgTx = 0, imgTy = 0;
  function applySpreadImgZoom() {
    if (imgScale <= 1.01) {
      imgScale = 1; imgTx = 0; imgTy = 0;
      btnZoomReset.classList.add("hidden");
    } else {
      const r = spreadImgFrame.getBoundingClientRect();
      const maxX = (r.width * (imgScale - 1)) / 2;
      const maxY = (r.height * (imgScale - 1)) / 2;
      imgTx = Math.max(-maxX, Math.min(maxX, imgTx));
      imgTy = Math.max(-maxY, Math.min(maxY, imgTy));
      btnZoomReset.textContent = `${imgScale.toFixed(1)}× 초기화`;
      btnZoomReset.classList.remove("hidden");
    }
    spreadImg.style.transform = `translate3d(${imgTx}px, ${imgTy}px, 0) scale(${imgScale})`;
  }
  function resetZoom() { imgScale = 1; imgTx = 0; imgTy = 0; applySpreadImgZoom(); }

  function renderSpread() {
    const sc = DATA.scenes[state.sceneIdx];
    state.page = sc.page;
    resetZoom();
    spreadChapterLabel.textContent = `Ch. ${sc.chapter_number} · ${sc.chapter_title}`;
    spreadSceneLabel.textContent = `Scene ${sc.scene_number} / ${DATA.scenes.length} · p. ${sc.page}`;
    sceneSlider.max = DATA.scenes.length;
    sceneSlider.value = sc.scene_number;
    sceneCounter.textContent = `Scene ${sc.scene_number} / ${DATA.scenes.length}`;

    if (GEN[sc.scene_id]) {
      spreadImg.src = sc.image;
      spreadImg.alt = `${sc.setting} — ${sc.shot_type}`;
      spreadImg.classList.remove("hidden");
      spreadPlaceholder.classList.add("hidden");
    } else {
      spreadImg.classList.add("hidden");
      spreadPlaceholder.classList.remove("hidden");
      spreadPlaceholder.innerHTML = `
        <div class="badge">${sc.scene_id.toUpperCase()} · 35mm Live-Action Still</div>
        <div style="font-weight:700;font-size:15px;margin-bottom:6px;">🎥 ${escHtml(sc.shot_type)}</div>
        <div style="font-size:13px;opacity:0.88;margin-bottom:8px;">📍 ${escHtml(sc.setting)}</div>
        <div style="font-size:12px;opacity:0.65;">Phase 3 이미지 생성·크롭 후 자동 표시됩니다</div>
      `;
    }

    spreadVerse.innerHTML = `<div class="story-text" id="${sc.paragraph_id}" data-paragraph="true">${sc.sentences.map(renderSentenceHtml).join("")}</div>`;
    spreadVerseWrap.scrollTop = 0;
  }

  function setMode(newMode) {
    state.mode = newMode;
    localStorage.setItem("mws14_mode", newMode);
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("active", b.dataset.mode === newMode));
    const isSpread = newMode === "spread";
    document.body.classList.toggle("spread-mode", isSpread);
    spreadContainer.classList.toggle("hidden", !isSpread);
    verticalMain.classList.toggle("hidden", isSpread);
    if (isSpread) {
      pageNavBar.classList.add("hidden");
      renderSpread();
    } else {
      renderVertical();
    }
  }

  function setFullscreenState(active) {
    state.isImmersiveFs = active;
    if (active && state.mode !== "spread") setMode("spread");
    document.body.classList.toggle("is-fullscreen", active);
    if (!active) document.body.classList.remove("fs-menu-open");
    btnFsMenu.classList.toggle("hidden", !active);
    document.getElementById("btnFullscreen").textContent = active ? "전체화면 종료" : "전체화면";
    if (active && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!active && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  // Navigation helpers
  function goToPage(p) {
    state.page = Math.max(1, Math.min(DATA.total_pages, p));
    const idx = DATA.scenes.findIndex(s => s.page >= state.page);
    if (idx >= 0) state.sceneIdx = idx;
    if (state.mode === "spread") renderSpread();
    else if (state.mode === "page") { renderVertical(); window.scrollTo(0, 0); }
    else {
      const el = document.querySelector(`[data-page="${state.page}"]`);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }
  }
  function goToScene(idx) {
    state.sceneIdx = Math.max(0, Math.min(DATA.scenes.length - 1, idx));
    state.page = DATA.scenes[state.sceneIdx].page;
    if (state.mode === "spread") renderSpread();
    else goToPage(state.page);
  }

  // Build TOC
  const tocList = document.getElementById("tocList");
  DATA.chapters.forEach(ch => {
    const btn = document.createElement("button");
    btn.className = "toc-item";
    btn.innerHTML = `<span>Ch.${ch.number} ${escHtml(ch.title)}</span><span style="color:var(--muted)">p.${ch.start_page}–${ch.end_page}</span>`;
    btn.addEventListener("click", () => {
      document.getElementById("tocPanel").classList.add("hidden");
      const firstIdx = DATA.scenes.findIndex(s => s.chapter_number === ch.number);
      if (firstIdx >= 0) goToScene(firstIdx);
    });
    tocList.appendChild(btn);
  });

  // Search
  document.getElementById("searchInput").addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase();
    const res = document.getElementById("searchResults");
    if (q.length < 2) { res.innerHTML = ""; return; }
    const hits = DATA.scenes.filter(s => s.text.toLowerCase().includes(q)).slice(0, 25);
    res.innerHTML = hits.length
      ? hits.map(s => `<button class="search-hit" data-goto-scene="${s.scene_number - 1}"><strong>p.${s.page} · ${s.scene_id}</strong><br>${escHtml(s.text.slice(0, 90))}…</button>`).join("")
      : `<div style="font-size:12px;color:var(--muted);padding:8px;">검색 결과가 없습니다.</div>`;
  });
  document.getElementById("searchResults").addEventListener("click", e => {
    const btn = e.target.closest("[data-goto-scene]");
    if (!btn) return;
    document.getElementById("searchPanel").classList.add("hidden");
    goToScene(Number(btn.dataset.gotoScene));
  });

  // Wire topbar buttons
  function toggleDrawer(id) {
    ["tocPanel", "searchPanel", "settingsPanel"].forEach(pid => {
      document.getElementById(pid).classList.toggle("hidden", pid !== id ? true : !document.getElementById(pid).classList.contains("hidden"));
    });
  }
  document.getElementById("btnToc").addEventListener("click", () => toggleDrawer("tocPanel"));
  document.getElementById("btnSearch").addEventListener("click", () => toggleDrawer("searchPanel"));
  document.getElementById("btnSettings").addEventListener("click", () => toggleDrawer("settingsPanel"));
  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => document.getElementById(b.dataset.close).classList.add("hidden")));

  document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  document.getElementById("btnFullscreen").addEventListener("click", () => setFullscreenState(!state.isImmersiveFs));
  btnFsMenu.addEventListener("click", () => document.body.classList.toggle("fs-menu-open"));
  document.getElementById("btnToggleArt").addEventListener("click", () => { state.showArt = !state.showArt; applySettings(); if (state.mode !== "spread") renderVertical(); });

  document.querySelectorAll("[data-theme-pick]").forEach(b => b.addEventListener("click", () => { state.theme = b.dataset.themePick; applySettings(); }));
  document.getElementById("fontSlider").addEventListener("input", e => { state.fontSize = Number(e.target.value); applySettings(); });
  document.getElementById("lhSlider").addEventListener("input", e => { state.lineHeight = Number(e.target.value); applySettings(); });
  document.getElementById("vocabSlider").addEventListener("input", e => { state.vocabScale = Number(e.target.value); applySettings(); });

  document.getElementById("btnPrevPage").addEventListener("click", () => goToPage(state.page - 1));
  document.getElementById("btnNextPage").addEventListener("click", () => goToPage(state.page + 1));
  document.getElementById("btnPrevScene").addEventListener("click", () => goToScene(state.sceneIdx - 1));
  document.getElementById("btnNextScene").addEventListener("click", () => goToScene(state.sceneIdx + 1));
  sceneSlider.addEventListener("input", e => goToScene(Number(e.target.value) - 1));
  btnZoomReset.addEventListener("click", resetZoom);

  // Keyboard navigation
  window.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT") return;
    if (e.key === "Escape" && state.isImmersiveFs) { setFullscreenState(false); return; }
    if (state.mode === "spread") {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); goToScene(state.sceneIdx + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goToScene(state.sceneIdx - 1); }
    } else if (state.mode === "page") {
      if (e.key === "ArrowRight") goToPage(state.page + 1);
      else if (e.key === "ArrowLeft") goToPage(state.page - 1);
    }
  });

  // Pinch-zoom (1x~4x), pan, double-tap, trackpad Ctrl+Wheel on left frame
  let pinchDist = 0, pinchScale = 1, panX = 0, panY = 0, oTx = 0, oTy = 0, panning = false, lastTap = 0;
  spreadImgFrame.addEventListener("touchstart", e => {
    if (spreadImg.classList.contains("hidden")) return;
    if (e.touches.length === 2) {
      e.preventDefault(); panning = false;
      pinchDist = Math.hypot(e.touches[1].clientX - e.touches[0].clientX, e.touches[1].clientY - e.touches[0].clientY);
      pinchScale = imgScale;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTap < 280) { e.preventDefault(); imgScale = imgScale > 1.05 ? 1 : 2.2; applySpreadImgZoom(); lastTap = 0; return; }
      lastTap = now;
      if (imgScale > 1) { panning = true; panX = e.touches[0].clientX; panY = e.touches[0].clientY; oTx = imgTx; oTy = imgTy; }
    }
  }, { passive: false });
  spreadImgFrame.addEventListener("touchmove", e => {
    if (e.touches.length === 2 && pinchDist > 0) {
      e.preventDefault();
      const d = Math.hypot(e.touches[1].clientX - e.touches[0].clientX, e.touches[1].clientY - e.touches[0].clientY);
      imgScale = Math.max(1, Math.min(4, pinchScale * (d / pinchDist)));
      applySpreadImgZoom();
    } else if (e.touches.length === 1 && panning && imgScale > 1) {
      e.preventDefault();
      imgTx = oTx + (e.touches[0].clientX - panX);
      imgTy = oTy + (e.touches[0].clientY - panY);
      applySpreadImgZoom();
    }
  }, { passive: false });
  spreadImgFrame.addEventListener("dblclick", () => {
    if (spreadImg.classList.contains("hidden")) return;
    imgScale = imgScale > 1.05 ? 1 : 2.2;
    applySpreadImgZoom();
  });
  spreadImgFrame.addEventListener("wheel", e => {
    if ((!e.ctrlKey && !e.metaKey) || spreadImg.classList.contains("hidden")) return;
    e.preventDefault();
    imgScale = Math.max(1, Math.min(4, imgScale * (e.deltaY < 0 ? 1.12 : 0.89)));
    applySpreadImgZoom();
  }, { passive: false });

  // Horizontal swipe navigation with vertical scroll protection
  let touchStartX = 0, touchStartY = 0;
  spreadBook.addEventListener("touchstart", e => {
    if (e.touches.length === 1) { touchStartX = e.touches[0].clientX; touchStartY = e.touches[0].clientY; }
  }, { passive: true });
  spreadBook.addEventListener("touchend", e => {
    if (imgScale > 1 || e.touches.length > 0) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    dx < 0 ? goToScene(state.sceneIdx + 1) : goToScene(state.sceneIdx - 1);
  }, { passive: true });

  // Click-only vocab popup
  document.addEventListener("click", e => {
    const btn = e.target.closest(".vocab-word");
    if (!btn) {
      if (!e.target.closest("#vocabPopup")) vocabPopup.classList.add("hidden");
      return;
    }
    const v = vocabMap.get(btn.dataset.word);
    if (!v) return;
    document.getElementById("vpWord").textContent = v.word;
    document.getElementById("vpPron").textContent = `${v.pos} ${v.pron}`;
    document.getElementById("vpMeaning").textContent = v.meaning;
    document.getElementById("vpNote").textContent = v.note;
    vocabPopup.classList.remove("hidden");
  });
  document.getElementById("btnCloseVocab").addEventListener("click", () => vocabPopup.classList.add("hidden"));

  // Hash jump (#page=N or #scene=s001)
  function handleHash() {
    const h = location.hash;
    const mPage = h.match(/page=(\d+)/);
    const mScene = h.match(/scene=(s\d+)/);
    if (mScene) {
      const idx = DATA.scenes.findIndex(s => s.scene_id === mScene[1]);
      if (idx >= 0) goToScene(idx);
    } else if (mPage) {
      goToPage(Number(mPage[1]));
    }
  }
  window.addEventListener("hashchange", handleHash);

  // Init
  applySettings();
  setMode(state.mode);
  handleHash();
})();
