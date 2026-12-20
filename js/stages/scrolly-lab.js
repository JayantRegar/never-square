/**
 * Chapters 01-03 live Canvas rigs:
 * - Hero coupon rig (instant corner-radius drag + presets)
 * - Scrollytelling dual-rail rig (Chapter 02 circle detour + Chapter 03 angle & 2:1 biaxial load)
 */

import { state, notify } from '../state.js';
import { clamp, computeCutoutKt, getStressBand, lerp } from '../physics.js';
import { sfx } from '../audio.js';
import { announce } from '../a11y.js';
import {
  createHeatmapCache,
  drawCalipers,
  drawCutoutVoid,
  drawFlowLines,
  drawLoadArrows,
  drawMaxPin,
  drawPanelAndRulers,
  fitCanvas,
  getCanvasPalette,
  getSheetRect,
  stressColor,
} from '../renderer.js';

const SHEET_MM = { width: 100, height: 70 };

function updateBandUI(prefix, kt) {
  const band = getStressBand(kt);
  const pill = document.getElementById(`${prefix}-band-pill`);
  const icon = document.getElementById(`${prefix}-band-icon`);
  const text = document.getElementById(`${prefix}-band-text`);
  const fill = document.getElementById(`${prefix}-gauge-fill`);
  const val = document.getElementById(`${prefix}-kt-val`);

  if (val) val.textContent = `${kt.toFixed(2)}×`;
  if (pill) pill.dataset.band = band.key;
  if (text) text.textContent = band.label;
  if (icon) {
    const sym = band.symbol === 'circle' ? 'safe' : band.symbol === 'diamond' ? 'warn' : band.symbol === 'triangle' ? 'high' : 'crit';
    icon.querySelector('use')?.setAttribute('href', `#b-${sym}`);
  }
  if (fill) {
    fill.dataset.band = band.key;
    fill.style.transform = `scaleX(${clamp((kt - 0.8) / 7.2, 0.06, 1).toFixed(3)})`;
  }
}

export function initScrollyLab() {
  const heroCanvas = document.getElementById('hero-canvas');
  const scrollyCanvas = document.getElementById('scrolly-canvas');
  const heroHeat = createHeatmapCache();
  const scrollyHeat = createHeatmapCache();

  // Separate hero preset state so Chapter 01 feels responsive immediately
  const hero = {
    shape: 'rounded',
    w: 48,
    h: 48,
    r: 2,
    angle: 0,
    targetW: 48,
    targetH: 48,
    targetR: 2,
  };

  // Smooth morph values for Chapter 02/03 shared sticky rig
  const morph = {
    w: 36,
    h: 36,
    r: 18,
    angle: 0,
  };

  // DOM refs: Hero
  const heroRadiusSlider = document.getElementById('hero-radius-slider');
  const heroRadiusVal = document.getElementById('hero-radius-val');
  const heroRhoText = document.getElementById('hero-rho-text');
  const heroModelBadge = document.getElementById('hero-model-badge');
  const heroPresetBtns = document.querySelectorAll('[data-hero-preset]');

  // DOM refs: Chapter 02 Detour
  const detourModeBtns = document.querySelectorAll('[data-detour-mode]');
  const detourDiaSlider = document.getElementById('detour-diameter-slider');
  const detourDiaVal = document.getElementById('detour-diameter-val');

  // DOM refs: Chapter 03 Corners & Orientation
  const labLoadBtns = document.querySelectorAll('[data-lab-load]');
  const labShapeBtns = document.querySelectorAll('[data-lab-shape]');
  const labRadiusSlider = document.getElementById('lab-radius-slider');
  const labRadiusVal = document.getElementById('lab-radius-val');
  const labAngleSlider = document.getElementById('lab-angle-slider');
  const labAngleVal = document.getElementById('lab-angle-val');
  const caliperBtns = document.querySelectorAll('[data-caliper]');

  // DOM refs: Scrolly rig chrome
  const scrollyFigTitle = document.getElementById('scrolly-fig-title');
  const scrollyModelBadge = document.getElementById('scrolly-model-badge');
  const scrollyLoadSummary = document.getElementById('scrolly-load-summary');
  const scrollyCaption = document.getElementById('scrolly-caption');

  function syncHeroUI() {
    const res = computeCutoutKt({
      kind: hero.shape,
      widthMm: hero.targetW,
      heightMm: hero.targetH,
      radiusMm: hero.targetR,
      angleDeg: 0,
      loadMode: 'uniaxial',
    });
    updateBandUI('hero', res.kt);
    if (heroRadiusSlider) heroRadiusSlider.value = String(hero.targetR);
    if (heroRadiusVal) heroRadiusVal.textContent = `${hero.targetR.toFixed(1)} mm`;
    if (heroRhoText) heroRhoText.textContent = `r = ${hero.targetR.toFixed(1)} mm`;
    if (heroModelBadge) {
      const isExact = res.model === 'analytical';
      heroModelBadge.textContent = isExact ? 'Analytical' : 'Simplified model';
      heroModelBadge.className = `model-badge ${isExact ? 'model-badge--analytical' : 'model-badge--simplified'}`;
    }
    heroPresetBtns.forEach((btn) => {
      const key = btn.dataset.heroPreset;
      const active =
        (key === 'square' && hero.shape === 'rounded' && hero.targetR <= 4) ||
        (key === 'rounded' && hero.shape === 'rounded' && hero.targetR > 4 && hero.targetW === 48) ||
        (key === 'oval' && hero.shape === 'oval');
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function applyHeroPreset(key) {
    if (key === 'square') {
      hero.shape = 'rounded';
      hero.targetW = 48;
      hero.targetH = 48;
      hero.targetR = 2;
    } else if (key === 'rounded') {
      hero.shape = 'rounded';
      hero.targetW = 48;
      hero.targetH = 48;
      hero.targetR = 14;
    } else if (key === 'oval') {
      hero.shape = 'oval';
      hero.targetW = 24;
      hero.targetH = 48;
      hero.targetR = 12;
    }
    sfx.click();
    syncHeroUI();
  }

  heroRadiusSlider?.addEventListener('input', () => {
    const val = Number(heroRadiusSlider.value);
    hero.shape = val >= 23.5 && hero.targetW === 48 && hero.targetH === 48 ? 'circle' : 'rounded';
    hero.targetW = 48;
    hero.targetH = 48;
    hero.targetR = val;
    sfx.tick();
    syncHeroUI();
  });

  heroPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyHeroPreset(btn.dataset.heroPreset));
  });

  function syncScrollyControls() {
    detourModeBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.detourMode === state.detour.mode));
    });
    if (detourDiaSlider) {
      detourDiaSlider.value = String(state.detour.diameterMm);
      detourDiaSlider.disabled = state.detour.mode === 'solid';
    }
    if (detourDiaVal) {
      detourDiaVal.textContent =
        state.detour.mode === 'solid' ? 'No hole' : `${state.detour.diameterMm} mm`;
    }

    labLoadBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.labLoad === state.lab.loadMode));
    });
    labShapeBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.labShape === state.lab.shape));
    });
    if (labRadiusSlider) {
      labRadiusSlider.value = String(state.lab.radiusMm);
      labRadiusSlider.disabled = state.lab.shape === 'circle' || state.lab.shape === 'oval';
    }
    if (labRadiusVal) labRadiusVal.textContent = `${state.lab.radiusMm.toFixed(1)} mm`;
    if (labAngleSlider) {
      labAngleSlider.value = String(state.lab.angleDeg);
      labAngleSlider.disabled = state.lab.shape === 'circle';
    }
    if (labAngleVal) {
      const hint =
        state.lab.angleDeg <= 10 ? 'tall' : state.lab.angleDeg >= 80 ? 'wide' : 'tilted';
      labAngleVal.textContent = `${state.lab.angleDeg}° (${hint})`;
    }
    caliperBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(state.lab.activeVar === btn.dataset.caliper));
    });
  }

  function getActiveScrollyTarget() {
    if (state.activeChapter <= 2) {
      const isSolid = state.detour.mode === 'solid';
      const d = state.detour.diameterMm;
      return {
        isDetour: true,
        kind: isSolid ? 'solid' : 'circle',
        widthMm: isSolid ? 0 : d,
        heightMm: isSolid ? 0 : d,
        radiusMm: isSolid ? 0 : d / 2,
        angleDeg: 0,
        loadMode: 'uniaxial',
      };
    }
    return {
      isDetour: false,
      kind: state.lab.shape,
      widthMm: state.lab.widthMm,
      heightMm: state.lab.heightMm,
      radiusMm: state.lab.radiusMm,
      angleDeg: state.lab.angleDeg,
      loadMode: state.lab.loadMode,
    };
  }

  function syncScrollyReadout() {
    const tgt = getActiveScrollyTarget();
    const res = computeCutoutKt(tgt);
    updateBandUI('scrolly', res.kt);
    if (scrollyFigTitle) {
      scrollyFigTitle.textContent = tgt.isDetour
        ? 'Fig. 02 Flow detour rig'
        : 'Fig. 03 Biaxial orientation rig';
    }
    if (scrollyModelBadge) {
      const isExact = res.model === 'analytical';
      scrollyModelBadge.textContent = isExact ? 'Analytical' : 'Simplified model';
      scrollyModelBadge.className = `model-badge ${isExact ? 'model-badge--analytical' : 'model-badge--simplified'}`;
    }
    if (scrollyLoadSummary) {
      scrollyLoadSummary.textContent =
        tgt.loadMode === 'cylinder' ? '2:1 cylinder' : '1:0 uniaxial';
    }
    if (scrollyCaption) {
      scrollyCaption.textContent = tgt.isDetour
        ? 'Flow lines show the detour analogy, not real metal stress paths. Isolated circle Kt stays 3.00× in a wide plate.'
        : 'Vertical arrows represent hoop load (2× in cylinder mode). Toggle a, b, or ρ to highlight dimension calipers.';
    }
  }

  detourModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.detour.mode = btn.dataset.detourMode;
      state.activeChapter = 2;
      sfx.click();
      syncScrollyControls();
      syncScrollyReadout();
      announce(state.detour.mode === 'solid' ? 'Solid plate, Kt 1.00 times.' : 'Round hole, Kt 3.00 times.');
    });
  });

  detourDiaSlider?.addEventListener('input', () => {
    state.detour.diameterMm = Number(detourDiaSlider.value);
    state.activeChapter = 2;
    syncScrollyControls();
    syncScrollyReadout();
  });

  labLoadBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lab.loadMode = btn.dataset.labLoad;
      state.activeChapter = 3;
      sfx.click();
      syncScrollyControls();
      syncScrollyReadout();
    });
  });

  labShapeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.labShape;
      state.lab.shape = s;
      state.activeChapter = 3;
      if (s === 'oval') {
        state.lab.widthMm = 20;
        state.lab.heightMm = 40;
        state.lab.radiusMm = 10;
      } else if (s === 'circle') {
        state.lab.widthMm = 40;
        state.lab.heightMm = 40;
        state.lab.radiusMm = 20;
        state.lab.angleDeg = 0;
      } else {
        state.lab.widthMm = 42;
        state.lab.heightMm = 42;
        state.lab.radiusMm = Math.min(state.lab.radiusMm, 6);
      }
      sfx.click();
      syncScrollyControls();
      syncScrollyReadout();
    });
  });

  labRadiusSlider?.addEventListener('input', () => {
    state.lab.radiusMm = Number(labRadiusSlider.value);
    state.activeChapter = 3;
    sfx.tick();
    syncScrollyControls();
    syncScrollyReadout();
  });

  labAngleSlider?.addEventListener('input', () => {
    state.lab.angleDeg = Number(labAngleSlider.value);
    state.activeChapter = 3;
    sfx.tick();
    syncScrollyControls();
    syncScrollyReadout();
  });

  caliperBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.caliper;
      state.lab.activeVar = state.lab.activeVar === v ? null : v;
      state.activeChapter = 3;
      sfx.click();
      syncScrollyControls();
      notify('lab');
    });
  });

  function drawRig(canvas, heatCache, cfg, phase) {
    if (!canvas) return;
    const { ctx, width, height } = fitCanvas(canvas);
    const pal = getCanvasPalette();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal['canvas-bg'];
    ctx.fillRect(0, 0, width, height);

    const sheet = getSheetRect(width, height, 34, 28, 30, 26);
    drawPanelAndRulers(ctx, sheet, SHEET_MM, pal, { variant: 'aluminum' });

    const res = computeCutoutKt(cfg);
    const cutout = {
      kind: cfg.kind,
      w: cfg.widthMm,
      h: cfg.heightMm,
      r: cfg.radiusMm,
      angle: cfg.angleDeg,
      cxMm: SHEET_MM.width / 2,
      cyMm: SHEET_MM.height / 2,
      rEff: (res.aEff || 0) * 0.96,
      kt: res.kt,
      aEff: res.aEff,
      bEff: res.bEff,
      rhoMm: res.rhoMm,
      peakLocation: res.peakLocation,
    };

    if (cfg.kind !== 'solid') {
      const key = `${cfg.kind}|${cfg.widthMm.toFixed(1)}|${cfg.heightMm.toFixed(1)}|${cfg.radiusMm.toFixed(1)}|${cfg.angleDeg.toFixed(1)}|${cfg.loadMode}`;
      heatCache.draw(ctx, sheet, SHEET_MM, [cutout], pal, key);
    }

    drawFlowLines(ctx, sheet, SHEET_MM, cutout, pal, phase, width < 420);

    if (cfg.kind !== 'solid') {
      drawCutoutVoid(ctx, sheet, SHEET_MM, cutout, pal, {
        rimColor: stressColor(res.kt, pal),
      });
    }

    drawLoadArrows(ctx, sheet, cfg.loadMode, pal);

    if (cfg.kind !== 'solid') {
      drawCalipers(ctx, sheet, SHEET_MM, cutout, cfg.activeVar ?? null, pal);
      const scaleX = sheet.w / SHEET_MM.width;
      const scaleY = sheet.h / SHEET_MM.height;
      let pinX = sheet.cx + (res.aEff || 12) * scaleX;
      let pinY = sheet.cy;
      if (res.peakLocation === 'corner') {
        const cornerX = (cfg.widthMm / 2 - cfg.radiusMm * 0.3) * scaleX;
        const cornerY = (cfg.heightMm / 2 - cfg.radiusMm * 0.3) * scaleY;
        const rad = (cfg.angleDeg * Math.PI) / 180;
        pinX = sheet.cx + cornerX * Math.cos(rad) - -cornerY * Math.sin(rad);
        pinY = sheet.cy + cornerX * Math.sin(rad) + -cornerY * Math.cos(rad);
      } else if (res.peakLocation === 'top') {
        pinX = sheet.cx;
        pinY = sheet.cy - (res.bEff || 12) * scaleY;
      }
      drawMaxPin(ctx, pinX, pinY, res.kt, pal, sheet);
    }
  }

  function render(phase, heroVisible, scrollyVisible) {
    const smooth = state.reducedMotion ? 1 : 0.22;
    hero.w = lerp(hero.w, hero.targetW, smooth);
    hero.h = lerp(hero.h, hero.targetH, smooth);
    hero.r = lerp(hero.r, hero.targetR, smooth);

    if (heroVisible) {
      drawRig(
        heroCanvas,
        heroHeat,
        {
          kind: hero.shape,
          widthMm: hero.w,
          heightMm: hero.h,
          radiusMm: hero.r,
          angleDeg: 0,
          loadMode: 'uniaxial',
          activeVar: null,
        },
        phase
      );
    }

    const tgt = getActiveScrollyTarget();
    morph.w = lerp(morph.w, tgt.widthMm, smooth);
    morph.h = lerp(morph.h, tgt.heightMm, smooth);
    morph.r = lerp(morph.r, tgt.radiusMm, smooth);
    morph.angle = lerp(morph.angle, tgt.angleDeg, smooth);

    if (scrollyVisible) {
      drawRig(
        scrollyCanvas,
        scrollyHeat,
        {
          ...tgt,
          widthMm: morph.w,
          heightMm: morph.h,
          radiusMm: morph.r,
          angleDeg: morph.angle,
          activeVar: tgt.isDetour ? null : state.lab.activeVar,
        },
        phase
      );
    }
  }

  function reset(chapterId) {
    if (chapterId === 1) {
      applyHeroPreset('square');
    } else if (chapterId === 2) {
      state.detour.mode = 'circle';
      state.detour.diameterMm = 36;
    } else {
      state.lab.shape = 'oval';
      state.lab.widthMm = 20;
      state.lab.heightMm = 40;
      state.lab.radiusMm = 10;
      state.lab.angleDeg = 0;
      state.lab.loadMode = 'uniaxial';
      state.lab.activeVar = null;
    }
    syncScrollyControls();
    syncScrollyReadout();
  }

  // Initialize starting state to exact tall oval for Ch03
  state.lab.shape = 'oval';
  state.lab.widthMm = 20;
  state.lab.heightMm = 40;
  state.lab.radiusMm = 10;

  syncHeroUI();
  syncScrollyControls();
  syncScrollyReadout();

  return { render, syncReadout: syncScrollyReadout, reset };
}
