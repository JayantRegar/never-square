/**
 * Never Square main entry point.
 * Coordinates IntersectionObserver theme shifting (Vellum <-> Chapter 04 Water-Tank Navy),
 * off-screen rAF pausing, streamline pause controls, shortcuts, and lab summary copy.
 */

import { setTheme, state, subscribe } from './state.js';
import { initLiveRegion, bindShortcuts, announce } from './a11y.js';
import { sfx } from './audio.js';
import { invalidatePalette } from './renderer.js';
import { initNav } from './components/nav.js';
import { initScienceDrawer } from './components/science-drawer.js';
import { initScrollyLab } from './stages/scrolly-lab.js';
import { initWaterTank } from './stages/water-tank.js';
import { initChipBag } from './stages/chip-bag.js';
import { initStopHole } from './stages/stop-hole.js';
import { initStudio } from './stages/studio.js';

initLiveRegion();
const nav = initNav();
const drawer = initScienceDrawer();
const scrolly = initScrollyLab();
const tank = initWaterTank();
const chipBag = initChipBag();
const stopHole = initStopHole();
const studio = initStudio();

subscribe((_s, topic) => {
  if (topic === 'theme') invalidatePalette();
});

// Sound toggle (muted by default)
const soundBtn = document.getElementById('sound-toggle-btn');
const soundIcon = document.getElementById('sound-icon');
function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  soundBtn?.setAttribute('aria-pressed', String(state.soundEnabled));
  soundIcon?.querySelector('use')?.setAttribute('href', state.soundEnabled ? '#i-sound-on' : '#i-sound-off');
  if (state.soundEnabled) {
    sfx.unlock();
    sfx.chime();
    announce('Sound effects enabled.');
  } else {
    announce('Sound effects muted.');
  }
}
soundBtn?.addEventListener('click', toggleSound);

// Global reset resets active chapter cleanly
function resetActiveChapter() {
  const ch = state.activeChapter;
  sfx.click();
  if (ch <= 3) scrolly.reset(ch);
  else if (ch === 4) tank.reset();
  else if (ch === 5) chipBag.reset();
  else if (ch === 6) stopHole.reset();
  else if (ch === 7) studio.reset();
  announce(`Chapter ${ch} reset.`);
}
document.getElementById('global-reset-btn')?.addEventListener('click', resetActiveChapter);

// Ambient streamline pause/play toggles (WCAG 2.2.2)
const flowBtns = document.querySelectorAll('[data-flow-toggle]');
function syncFlowButtons() {
  flowBtns.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(state.flowPaused));
    btn.setAttribute('aria-label', state.flowPaused ? 'Play streamline animation' : 'Pause streamline animation');
    const useEl = btn.querySelector('use');
    const spanEl = btn.querySelector('span');
    if (useEl) useEl.setAttribute('href', state.flowPaused ? '#i-play' : '#i-pause');
    if (spanEl) spanEl.textContent = state.flowPaused ? 'Play' : 'Pause';
  });
}
flowBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.flowPaused = !state.flowPaused;
    sfx.click();
    syncFlowButtons();
  });
});
syncFlowButtons();

// Copy lab summary button (pure client-side clipboard text)
const copyBtn = document.getElementById('copy-summary-btn');
const copyFeedback = document.getElementById('copy-summary-feedback');
copyBtn?.addEventListener('click', () => {
  const summary = [
    'Never Square Lab Summary',
    `Low-stress design challenge: ${state.studio.challenges.lowStress ? 'Completed' : 'Not yet'}`,
    `Easy-tear notch challenge: ${state.studio.challenges.easyTear ? 'Completed' : 'Not yet'}`,
    'Key takeaways: sharp corners multiply stress; tall ovals balance 2:1 fuselage loads; stop-holes blunt crack tips temporarily without strengthening metal.',
  ].join('\n');

  if (navigator.clipboard?.writeText) {
    navigator.clipboard
      .writeText(summary)
      .then(() => {
        if (copyFeedback) copyFeedback.textContent = 'Summary copied to clipboard.';
      })
      .catch(() => {
        if (copyFeedback) copyFeedback.textContent = 'Clipboard unavailable in this browser context.';
      });
  } else if (copyFeedback) {
    copyFeedback.textContent = 'Clipboard unavailable in this browser context.';
  }
});

// Keyboard shortcuts
bindShortcuts({
  onEscape: () => {
    drawer.close();
    nav.closeMenu();
  },
  onToggleScience: () => drawer.toggle(),
  onToggleSound: toggleSound,
  onResetActive: resetActiveChapter,
  onUndo: () => studio.undo(),
  onRedo: () => studio.redo(),
  onToolKey: (n) => stopHole.selectToolByIndex(n),
});

// Track visibility of each Canvas section so off-screen loops pause automatically
const visibility = {
  hero: true,
  scrolly: true,
  tank: false,
  stop: false,
  studio: false,
};

const visMap = [
  ['chapter-1', 'hero'],
  ['scrolly-canvas', 'scrolly'],
  ['chapter-4', 'tank'],
  ['chapter-6', 'stop'],
  ['chapter-7', 'studio'],
];

const visObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      const key = entry.target.dataset.visKey;
      if (key) visibility[key] = entry.isIntersecting;
    }
  },
  { rootMargin: '120px 0px' }
);

visMap.forEach(([id, key]) => {
  const el = document.getElementById(id);
  if (el) {
    el.dataset.visKey = key;
    visObserver.observe(el);
  }
});

// Chapter scrollspy + smooth Chapter 04 Dark Navy Tank Mode transition
const chapterEls = document.querySelectorAll('[data-chapter]');
const chapterObserver = new IntersectionObserver(
  (entries) => {
    let best = null;
    for (const entry of entries) {
      if (entry.isIntersecting) {
        if (!best || entry.intersectionRatio > best.intersectionRatio) {
          best = entry;
        }
      }
    }
    if (!best) return;
    const chId = Number(best.target.dataset.chapter);
    if (chId && chId !== state.activeChapter) {
      state.activeChapter = chId;
      nav.update(chId);
      scrolly.syncReadout();
    }
  },
  { rootMargin: '-32% 0px -38% 0px', threshold: [0.05, 0.25, 0.55] }
);
chapterEls.forEach((el) => chapterObserver.observe(el));

// Dedicated observer for Chapter 04 Dark Navy Tank theme shift
const tankSection = document.getElementById('chapter-4');
if (tankSection) {
  const tankThemeObserver = new IntersectionObserver(
    (entries) => {
      const inTank = entries.some((e) => e.isIntersecting);
      setTheme(inTank ? 'tank' : 'vellum');
    },
    { rootMargin: '-30% 0px -30% 0px', threshold: [0, 0.1] }
  );
  tankThemeObserver.observe(tankSection);
}

// Keep reduced-motion preference reactive
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
motionQuery.addEventListener?.('change', (e) => {
  state.reducedMotion = e.matches;
});

// Main animation frame loop (renders visible canvases smoothly)
let phase = 0;
let lastFrameMs = performance.now();

function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  if (!state.reducedMotion && !state.flowPaused) {
    phase = (phase + dt * 0.42) % 1;
  }

  scrolly.render(phase, visibility.hero, visibility.scrolly);
  tank.render(nowMs, visibility.tank, phase);
  stopHole.render(visibility.stop, phase);
  studio.render(visibility.studio);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
