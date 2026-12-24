const canvas = document.getElementById("portraitCanvas");
const ctx = canvas.getContext("2d", { alpha: false });

const els = {
  dropOverlay: document.getElementById("dropOverlay"),
  heroUploadBtn: document.getElementById("heroUploadBtn"),
  uploadBtn: document.getElementById("uploadBtn"),
  fileInput: document.getElementById("fileInput"),
  downloadBtn: document.getElementById("downloadBtn"),
  densitySlider: document.getElementById("densitySlider"),
  densityVal: document.getElementById("densityVal"),
  brightnessSlider: document.getElementById("brightnessSlider"),
  brightnessVal: document.getElementById("brightnessVal"),
  zoomSlider: document.getElementById("zoomSlider"),
  zoomVal: document.getElementById("zoomVal"),
  captionInput: document.getElementById("captionInput"),
  poeticCaption: document.getElementById("poeticCaption"),
  sorryCountText: document.getElementById("sorryCountText"),
  langCountText: document.getElementById("langCountText"),
  hudClock: document.getElementById("hudClock"),
  hudChapterLabel: document.getElementById("hudChapterLabel"),
  hudToneLabel: document.getElementById("hudToneLabel"),
  hudZoom: document.getElementById("hudZoom"),
  timelineProgress: document.getElementById("timelineProgress"),
  playPauseBtn: document.getElementById("playPauseBtn"),
  toggleDrawerBtn: document.getElementById("toggleDrawerBtn"),
  closeDrawerBtn: document.getElementById("closeDrawerBtn"),
  controlsDrawer: document.getElementById("controlsDrawer"),
  cinemaBtn: document.getElementById("cinemaBtn"),
  toast: document.getElementById("toast"),
  renderPill: document.getElementById("renderPill"),
};

const SORRY_STREAM = SORRY_TRANSLATIONS.join(" · ") + " · ";
els.langCountText.textContent = `langs ${SORRY_TRANSLATIONS.length}`;

const offscreen = document.createElement("canvas");
const offCtx = offscreen.getContext("2d", { alpha: false });
const sampleCanvas = document.createElement("canvas");
const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

// Cinematic chapters matching the timeline bar
const CHAPTERS = [
  { key: "word", label: "WORD", zoom: 5.5, fx: 0.5, fy: 0.44, caption: "I couldn't say sorry out loud…" },
  { key: "portrait", label: "PORTRAIT", zoom: 1.0, fx: 0.5, fy: 0.5, caption: "…and every word says sorry." },
  { key: "eyes", label: "EYES", zoom: 3.1, fx: 0.5, fy: 0.36, caption: "Every glance, every quiet moment…" },
  { key: "lips", label: "LIPS", zoom: 3.6, fx: 0.5, fy: 0.58, caption: "…so I wrote it thousands of times." },
  { key: "sorry", label: "SORRY", zoom: 4.4, fx: 0.48, fy: 0.46, caption: "In every language I could find…" },
  { key: "words", label: "WORDS", zoom: 1.0, fx: 0.5, fy: 0.5, caption: "…and every word says sorry." },
];

let loadedImage = null;
let toneMode = "bw"; // "bw" | "sepia" | "color"
let cinemaMode = false;
let isPlayingReel = false;
let reelElapsedSec = 0;
let lastFrameTime = performance.now();
let activeChapterIdx = 1;
let toastTimer = null;

const REEL_DURATION_SEC = 18;

const state = {
  pointerActive: false,
  targetZoom: 1,
  currentZoom: 1,
  targetFocusX: 0.5,
  targetFocusY: 0.5,
  currentFocusX: 0.5,
  currentFocusY: 0.5,
};

function resizeViewport() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function handleImageFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      loadedImage = img;
      els.dropOverlay.classList.add("hidden");
      els.downloadBtn.disabled = false;
      buildDensePortrait();
      jumpToChapter("portrait");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function buildDensePortrait() {
  if (!loadedImage) return;
  els.renderPill.classList.remove("hidden");

  requestAnimationFrame(() => {
    const cols = parseInt(els.densitySlider.value, 10);
    const boost = parseFloat(els.brightnessSlider.value);

    const imgAspect = loadedImage.width / loadedImage.height;
    // Ultra-dense horizontal scanline feel matching cinematic typography portraits
    const charAspect = 0.58;
    const rows = Math.max(80, Math.round((cols / imgAspect) * charAspect));

    sampleCanvas.width = cols;
    sampleCanvas.height = rows;
    sampleCtx.clearRect(0, 0, cols, rows);
    sampleCtx.drawImage(loadedImage, 0, 0, cols, rows);
    const pixels = sampleCtx.getImageData(0, 0, cols, rows).data;

    // 3x offscreen canvas scale, safely capped for smooth 60fps zoom
    const baseCellW = 8;
    const desiredScale = 3.0;
    const maxDim = 6200;
    const rawW = cols * baseCellW * desiredScale;
    const rawH = rows * (baseCellW / charAspect) * desiredScale;
    const clampScale = Math.min(1, maxDim / Math.max(rawW, rawH));

    const cellW = baseCellW * desiredScale * clampScale;
    const cellH = (baseCellW / charAspect) * desiredScale * clampScale;

    offscreen.width = Math.max(1, Math.round(cols * cellW));
    offscreen.height = Math.max(1, Math.round(rows * cellH));

    offCtx.fillStyle = "#050505";
    offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

    const fontSize = Math.max(7, cellH * 0.96);
    offCtx.font = `700 ${fontSize.toFixed(1)}px 'Courier New', monospace, system-ui`;
    offCtx.textAlign = "center";
    offCtx.textBaseline = "middle";

    let charIdx = 0;
    let visibleChars = 0;
    const streamLen = SORRY_STREAM.length;

    for (let y = 0; y < rows; y++) {
      const py = (y + 0.5) * cellH;
      for (let x = 0; x < cols; x++) {
        const idx = (y * cols + x) * 4;
        const rRaw = pixels[idx];
        const gRaw = pixels[idx + 1];
        const bRaw = pixels[idx + 2];

        const lum = 0.299 * rRaw + 0.587 * gRaw + 0.114 * bRaw;
        const ch = SORRY_STREAM[charIdx % streamLen];
        charIdx++;

        // Pure dark shadows stay empty black
        if (lum < 14) continue;
        visibleChars++;

        if (toneMode === "bw") {
          const g = Math.max(0, Math.min(255, Math.round(((lum - 128) * 1.28 + 128) * boost)));
          offCtx.fillStyle = `rgb(${g},${g},${g})`;
        } else if (toneMode === "sepia") {
          const g = Math.max(0, Math.min(255, Math.round(((lum - 128) * 1.2 + 128) * boost)));
          offCtx.fillStyle = `rgb(${Math.min(255, Math.round(g * 1.08))},${Math.round(g * 0.92)},${Math.round(g * 0.72)})`;
        } else {
          const r = Math.max(0, Math.min(255, Math.round(((rRaw - 128) * 1.15 + 128) * boost)));
          const g = Math.max(0, Math.min(255, Math.round(((gRaw - 128) * 1.15 + 128) * boost)));
          const b = Math.max(0, Math.min(255, Math.round(((bRaw - 128) * 1.15 + 128) * boost)));
          offCtx.fillStyle = `rgb(${r},${g},${b})`;
        }

        offCtx.fillText(ch, (x + 0.5) * cellW, py);
      }
    }

    // Approximate number of rendered "sorry" word instances
    const avgWordLen = SORRY_STREAM.length / SORRY_TRANSLATIONS.length;
    const sorryCount = Math.round(visibleChars / Math.max(1, avgWordLen));
    els.sorryCountText.textContent = `sorrys ${sorryCount.toLocaleString()}`;
    els.renderPill.classList.add("hidden");
  });
}

function getBaseFitRect() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!offscreen.width || !offscreen.height) {
    return { x: 0, y: 0, w: vw, h: vh };
  }
  const scale = Math.min(vw / offscreen.width, vh / offscreen.height);
  const w = offscreen.width * scale;
  const h = offscreen.height * scale;
  return { x: (vw - w) * 0.5, y: (vh - h) * 0.5, w, h };
}

function updateActiveChapterUI(idx, customCaption) {
  activeChapterIdx = idx;
  const chap = CHAPTERS[idx];
  els.hudChapterLabel.textContent = chap.label;
  document.querySelectorAll(".chapter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.chapter === chap.key);
  });
  const userCap = els.captionInput.value.trim();
  els.poeticCaption.textContent = isPlayingReel ? chap.caption : (customCaption || userCap || chap.caption);
}

function jumpToChapter(key) {
  const idx = CHAPTERS.findIndex((c) => c.key === key);
  if (idx === -1) return;
  isPlayingReel = false;
  els.playPauseBtn.textContent = "Play Reel";

  const chap = CHAPTERS[idx];
  const maxZoom = parseFloat(els.zoomSlider.value);
  state.pointerActive = false;
  state.targetZoom = chap.key === "word" ? maxZoom : Math.min(chap.zoom, maxZoom);
  state.targetFocusX = chap.fx;
  state.targetFocusY = chap.fy;

  els.timelineProgress.style.width = `${(idx / (CHAPTERS.length - 1)) * 100}%`;
  updateActiveChapterUI(idx);
}

function togglePlayReel() {
  if (!loadedImage) return;
  isPlayingReel = !isPlayingReel;
  els.playPauseBtn.textContent = isPlayingReel ? "Pause Reel" : "Play Reel";
  if (isPlayingReel) {
    state.pointerActive = false;
    reelElapsedSec = 0;
  }
}

function toggleCinemaMode(forceState) {
  cinemaMode = typeof forceState === "boolean" ? forceState : !cinemaMode;
  document.body.classList.toggle("cinema-mode", cinemaMode);
  if (cinemaMode) {
    els.controlsDrawer.classList.add("hidden");
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3000);
  } else {
    els.toast.classList.add("hidden");
  }
}

function formatClock(sec) {
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function renderLoop(now) {
  const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.fillStyle = "#050505";
  ctx.fillRect(0, 0, vw, vh);

  if (loadedImage && offscreen.width > 0) {
    const maxZoom = parseFloat(els.zoomSlider.value);

    if (isPlayingReel) {
      reelElapsedSec = (reelElapsedSec + dt) % REEL_DURATION_SEC;
      const pct = reelElapsedSec / REEL_DURATION_SEC;
      els.timelineProgress.style.width = `${(pct * 100).toFixed(1)}%`;
      els.hudClock.textContent = formatClock(reelElapsedSec);

      const segPos = pct * (CHAPTERS.length - 1);
      const i0 = Math.floor(segPos);
      const i1 = Math.min(CHAPTERS.length - 1, i0 + 1);
      const localT = segPos - i0;
      const smoothT = 0.5 - 0.5 * Math.cos(localT * Math.PI);

      const z0 = CHAPTERS[i0].key === "word" ? maxZoom : Math.min(CHAPTERS[i0].zoom, maxZoom);
      const z1 = CHAPTERS[i1].key === "word" ? maxZoom : Math.min(CHAPTERS[i1].zoom, maxZoom);

      state.targetZoom = lerp(z0, z1, smoothT);
      state.targetFocusX = lerp(CHAPTERS[i0].fx, CHAPTERS[i1].fx, smoothT);
      state.targetFocusY = lerp(CHAPTERS[i0].fy, CHAPTERS[i1].fy, smoothT);

      if (Math.round(segPos) !== activeChapterIdx) {
        updateActiveChapterUI(Math.round(segPos));
      }
    }

    state.currentZoom = lerp(state.currentZoom, state.targetZoom, 0.085);
    state.currentFocusX = lerp(state.currentFocusX, state.targetFocusX, 0.085);
    state.currentFocusY = lerp(state.currentFocusY, state.targetFocusY, 0.085);

    const base = getBaseFitRect();
    const drawW = base.w * state.currentZoom;
    const drawH = base.h * state.currentZoom;
    const anchorX = base.x + state.currentFocusX * base.w;
    const anchorY = base.y + state.currentFocusY * base.h;
    const drawX = anchorX - state.currentFocusX * drawW;
    const drawY = anchorY - state.currentFocusY * drawH;

    ctx.drawImage(offscreen, drawX, drawY, drawW, drawH);
    els.hudZoom.textContent = `zoom ${state.currentZoom.toFixed(1)}x`;
  }

  requestAnimationFrame(renderLoop);
}

// Event Listeners
window.addEventListener("resize", resizeViewport);

canvas.addEventListener("mousemove", (e) => {
  if (!loadedImage || isPlayingReel) return;
  const maxZoom = parseFloat(els.zoomSlider.value);
  const base = getBaseFitRect();
  state.pointerActive = true;
  state.targetZoom = maxZoom;
  state.targetFocusX = Math.max(0, Math.min(1, (e.clientX - base.x) / base.w));
  state.targetFocusY = Math.max(0, Math.min(1, (e.clientY - base.y) / base.h));
});

canvas.addEventListener("mouseleave", () => {
  if (isPlayingReel) return;
  state.pointerActive = false;
  state.targetZoom = 1;
  state.targetFocusX = 0.5;
  state.targetFocusY = 0.5;
});

document.querySelectorAll(".chapter-btn").forEach((btn) => {
  btn.addEventListener("click", () => jumpToChapter(btn.dataset.chapter));
});

els.playPauseBtn.addEventListener("click", togglePlayReel);
els.toggleDrawerBtn.addEventListener("click", () => els.controlsDrawer.classList.toggle("hidden"));
els.closeDrawerBtn.addEventListener("click", () => els.controlsDrawer.classList.add("hidden"));
els.cinemaBtn.addEventListener("click", () => toggleCinemaMode());

els.heroUploadBtn.addEventListener("click", () => els.fileInput.click());
els.uploadBtn.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => handleImageFile(e.target.files?.[0]));

window.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropOverlay.classList.remove("hidden");
  els.dropOverlay.classList.add("drag-active");
});

window.addEventListener("dragleave", (e) => {
  if (e.relatedTarget === null) {
    els.dropOverlay.classList.remove("drag-active");
    if (loadedImage) els.dropOverlay.classList.add("hidden");
  }
});

window.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropOverlay.classList.remove("drag-active");
  const file = e.dataTransfer?.files?.[0];
  if (file) handleImageFile(file);
  else if (loadedImage) els.dropOverlay.classList.add("hidden");
});

els.densitySlider.addEventListener("input", () => {
  els.densityVal.textContent = `${els.densitySlider.value} cols`;
});
els.densitySlider.addEventListener("change", buildDensePortrait);

els.brightnessSlider.addEventListener("input", () => {
  els.brightnessVal.textContent = `${parseFloat(els.brightnessSlider.value).toFixed(2)}x`;
});
els.brightnessSlider.addEventListener("change", buildDensePortrait);

els.zoomSlider.addEventListener("input", () => {
  els.zoomVal.textContent = `${parseFloat(els.zoomSlider.value).toFixed(1)}x`;
});

els.captionInput.addEventListener("input", () => {
  if (!isPlayingReel) {
    els.poeticCaption.textContent = els.captionInput.value.trim() || "…and every word says sorry.";
  }
});

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    toneMode = btn.dataset.tone;
    els.hudToneLabel.textContent = toneMode === "bw" ? "b&w" : toneMode;
    buildDensePortrait();
  });
});

els.downloadBtn.addEventListener("click", () => {
  if (!offscreen.width) return;
  const link = document.createElement("a");
  link.download = "sorry-letter-portrait.png";
  link.href = offscreen.toDataURL("image/png");
  link.click();
});

window.addEventListener("keydown", (e) => {
  if (document.activeElement === els.captionInput) return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlayReel();
  } else if (e.key === "h" || e.key === "H") {
    toggleCinemaMode();
  } else if (e.key === "c" || e.key === "C") {
    els.controlsDrawer.classList.toggle("hidden");
  } else if (e.key === "Escape" && cinemaMode) {
    toggleCinemaMode(false);
  }
});

resizeViewport();
requestAnimationFrame(renderLoop);
