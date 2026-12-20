/**
 * Chapter 07: Mini Engineering Studio.
 * Features: up to 3 cutouts (circle, rounded rect, slit), selection outline with
 * 4 corner resize handles + top rotation handle, mm rulers, edge-gap dimension brace,
 * smart snapping guides, Undo/Redo stack (max 30), Aluminum & Thin Tear-Film modes,
 * and 2 honest challenges (Low-Stress Design & Easy-Tear Notch).
 */

import { INITIAL_STUDIO_CUTOUTS, state, studioHistory } from '../state.js';
import {
  clamp,
  computeStudioMetrics,
  computeTearThresholdPercent,
  getStressBand,
  STUDIO_SHEET_MM,
} from '../physics.js';
import { sfx } from '../audio.js';
import { announce } from '../a11y.js';
import {
  createHeatmapCache,
  drawCutoutVoid,
  drawLoadArrows,
  drawMaxPin,
  drawPanelAndRulers,
  fitCanvas,
  getCanvasPalette,
  getSheetRect,
  stressColor,
} from '../renderer.js';

export function initStudio() {
  const wrap = document.getElementById('studio-canvas-wrap');
  const canvas = document.getElementById('studio-canvas');
  const heatCache = createHeatmapCache();

  const modeBtns = document.querySelectorAll('[data-studio-mode]');
  const loadBtns = document.querySelectorAll('[data-studio-load]');
  const addBtns = document.querySelectorAll('[data-studio-add]');
  const undoBtn = document.getElementById('studio-undo-btn');
  const redoBtn = document.getElementById('studio-redo-btn');
  const snapBtn = document.getElementById('studio-snap-btn');
  const resetBtn = document.getElementById('studio-reset-btn');
  const dupBtn = document.getElementById('studio-dup-btn');
  const delBtn = document.getElementById('studio-del-btn');

  const countVal = document.getElementById('studio-count-val');
  const wSlider = document.getElementById('studio-w-slider');
  const hSlider = document.getElementById('studio-h-slider');
  const rSlider = document.getElementById('studio-r-slider');
  const aSlider = document.getElementById('studio-angle-slider');
  const wVal = document.getElementById('studio-w-val');
  const hVal = document.getElementById('studio-h-val');
  const rVal = document.getElementById('studio-r-val');
  const aVal = document.getElementById('studio-angle-val');

  const foilRow = document.getElementById('studio-foil-pull-row');
  const foilSlider = document.getElementById('studio-foil-slider');
  const foilVal = document.getElementById('studio-foil-val');

  const metricLabel = document.getElementById('studio-metric-label');
  const ktVal = document.getElementById('studio-kt-val');
  const bandPill = document.getElementById('studio-band-pill');
  const bandIcon = document.getElementById('studio-band-icon');
  const bandText = document.getElementById('studio-band-text');
  const gapText = document.getElementById('studio-gap-text');
  const gaugeFill = document.getElementById('studio-gauge-fill');
  const caption = document.getElementById('studio-caption');

  const chLowEl = document.getElementById('ch-low-stress');
  const chTearEl = document.getElementById('ch-easy-tear');
  const chLowIcon = document.getElementById('ch-low-icon');
  const chTearIcon = document.getElementById('ch-tear-icon');
  const summaryLow = document.getElementById('summary-low-status');
  const summaryTear = document.getElementById('summary-tear-status');

  let drag = null; // { type: 'move'|'resize'|'rotate', id, startX, startY, orig, cornerSignX, cornerSignY, dirty }
  let lastSnapKey = '';

  function getSelected() {
    return state.studio.cutouts.find((c) => c.id === state.studio.selectedId) || state.studio.cutouts[0] || null;
  }

  function pushUndo() {
    studioHistory.push(state.studio.cutouts);
    syncHistoryButtons();
  }

  function syncHistoryButtons() {
    if (undoBtn) undoBtn.disabled = !studioHistory.canUndo;
    if (redoBtn) redoBtn.disabled = !studioHistory.canRedo;
  }

  function updateChallengeBadges(metrics, foilThreshold) {
    const lowDoneNow =
      state.studio.mode === 'aluminum' &&
      state.studio.loadMode === 'cylinder' &&
      state.studio.cutouts.length === 3 &&
      metrics.panelKt < 2.8 &&
      !metrics.hasOverlap &&
      !metrics.hasTooClose;

    const tearDoneNow =
      state.studio.mode === 'foil' &&
      foilThreshold !== null &&
      foilThreshold < 15;

    if (lowDoneNow && !state.studio.challenges.lowStress) {
      state.studio.challenges.lowStress = true;
      sfx.chime();
      announce('Low-stress design challenge complete!');
    }
    if (tearDoneNow && !state.studio.challenges.easyTear) {
      state.studio.challenges.easyTear = true;
      sfx.chime();
      announce('Easy-tear notch challenge complete!');
    }

    const lowSet = state.studio.challenges.lowStress;
    const tearSet = state.studio.challenges.easyTear;
    chLowEl?.setAttribute('data-done', String(lowSet));
    chTearEl?.setAttribute('data-done', String(tearSet));
    chLowIcon?.setAttribute('href', lowSet ? '#i-check' : '#i-circle');
    chTearIcon?.setAttribute('href', tearSet ? '#i-check' : '#i-circle');
    if (summaryLow) summaryLow.textContent = lowSet ? 'Completed' : 'Not done';
    if (summaryTear) summaryTear.textContent = tearSet ? 'Completed' : 'Not done';
  }

  function computeFoilThreshold() {
    if (!state.studio.cutouts.length) return 100;
    let best = 100;
    for (const c of state.studio.cutouts) {
      const kind = c.kind === 'slit' ? 'slit' : 'notch';
      const effR = c.kind === 'circle' ? c.w / 2 : c.r;
      best = Math.min(best, computeTearThresholdPercent(effR, kind));
    }
    return best;
  }

  function syncUI() {
    const sel = getSelected();
    if (sel) state.studio.selectedId = sel.id;
    const metrics = computeStudioMetrics(state.studio.cutouts, state.studio.loadMode);
    const isFoil = state.studio.mode === 'foil';
    const foilThr = isFoil ? computeFoilThreshold() : null;

    modeBtns.forEach((btn) => {
      const active = btn.dataset.studioMode === state.studio.mode;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('btn--quiet', !active);
    });
    loadBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.studioLoad === state.studio.loadMode));
    });
    addBtns.forEach((btn) => {
      btn.disabled = state.studio.cutouts.length >= 3;
    });
    if (snapBtn) {
      snapBtn.setAttribute('aria-pressed', String(state.studio.snapEnabled));
      snapBtn.textContent = state.studio.snapEnabled ? 'Snap: on' : 'Snap: off';
    }
    if (countVal) countVal.textContent = `${state.studio.cutouts.length} / 3`;
    if (dupBtn) dupBtn.disabled = !sel || state.studio.cutouts.length >= 3;
    if (delBtn) delBtn.disabled = !sel || state.studio.cutouts.length <= 1;
    if (foilRow) foilRow.hidden = !isFoil;
    if (foilSlider) foilSlider.value = String(state.studio.foilPullPercent);
    if (foilVal) foilVal.textContent = `${state.studio.foilPullPercent}%`;

    const hasSel = Boolean(sel);
    [wSlider, hSlider, rSlider, aSlider].forEach((s) => {
      if (s) s.disabled = !hasSel;
    });
    if (sel) {
      if (wSlider) wSlider.value = String(Math.round(sel.w));
      if (hSlider) {
        hSlider.value = String(Math.round(sel.h));
        hSlider.disabled = sel.kind === 'circle';
      }
      if (rSlider) {
        const maxR = Math.min(sel.w, sel.h) / 2;
        rSlider.max = String(Math.max(0.4, Number(maxR.toFixed(1))));
        rSlider.value = String(sel.kind === 'circle' ? maxR : Math.min(sel.r, maxR));
        rSlider.disabled = sel.kind === 'circle';
      }
      if (aSlider) {
        aSlider.value = String(Math.round(sel.angle));
        aSlider.disabled = sel.kind === 'circle';
      }
      if (wVal) wVal.textContent = `${Math.round(sel.w)} mm`;
      if (hVal) hVal.textContent = `${Math.round(sel.h)} mm`;
      if (rVal) rVal.textContent = `${(sel.kind === 'circle' ? sel.w / 2 : sel.r).toFixed(1)} mm`;
      if (aVal) aVal.textContent = `${Math.round(sel.angle)}°`;
    }

    if (isFoil) {
      if (metricLabel) metricLabel.textContent = 'Tear force';
      if (ktVal) ktVal.textContent = `${foilThr.toFixed(1)}%`;
      const easy = foilThr < 15;
      if (bandPill) bandPill.dataset.band = easy ? 'safe' : 'warn';
      if (bandText) bandText.textContent = easy ? 'Easy tear' : 'Tough rim';
      if (bandIcon) bandIcon.querySelector('use')?.setAttribute('href', easy ? '#b-safe' : '#b-warn');
      if (gaugeFill) {
        gaugeFill.dataset.band = easy ? 'safe' : 'warn';
        gaugeFill.style.transform = `scaleX(${clamp(foilThr / 100, 0.08, 1).toFixed(3)})`;
      }
      if (gapText) {
        gapText.textContent =
          state.studio.foilPullPercent >= foilThr ? 'Film tearing at sharpest tip' : `Opens near ${foilThr.toFixed(1)}% pull`;
      }
      if (caption) {
        caption.textContent = 'Thin tear-film mode uses a simplified notch threshold. Add a sharp slit with tiny radius to tear below 15%.';
      }
    } else {
      const band = getStressBand(metrics.panelKt);
      if (metricLabel) metricLabel.innerHTML = 'Panel K<sub>t</sub>';
      if (ktVal) ktVal.textContent = `${metrics.panelKt.toFixed(2)}×`;
      if (bandPill) bandPill.dataset.band = band.key;
      if (bandText) bandText.textContent = band.label;
      if (bandIcon) {
        const sym = band.symbol === 'circle' ? 'safe' : band.symbol === 'diamond' ? 'warn' : band.symbol === 'triangle' ? 'high' : 'crit';
        bandIcon.querySelector('use')?.setAttribute('href', `#b-${sym}`);
      }
      if (gaugeFill) {
        gaugeFill.dataset.band = band.key;
        gaugeFill.style.transform = `scaleX(${clamp((metrics.panelKt - 0.8) / 7.2, 0.06, 1).toFixed(3)})`;
      }
      if (gapText) {
        if (metrics.hasOverlap) gapText.textContent = 'Overlap warning';
        else if (metrics.closestPair) {
          gapText.textContent = `Min gap ${metrics.closestPair.gapMm.toFixed(1)} mm${metrics.hasTooClose ? ' (too close)' : ''}`;
        } else {
          gapText.textContent = `${state.studio.cutouts.length} cutout active`;
        }
      }
      if (caption) {
        caption.textContent = 'Drag cutouts, resize using cobalt corner handles, or rotate via the top handle. Simplified spacing factor applies when cutouts sit close.';
      }
    }

    syncHistoryButtons();
    updateChallengeBadges(metrics, foilThr);
  }

  function addCutout(kind) {
    if (state.studio.cutouts.length >= 3) return;
    pushUndo();
    const id = state.studio.nextId++;
    const offsets = [0.5, 0.25, 0.75];
    const x = offsets[(state.studio.cutouts.length) % offsets.length];
    const newItem =
      kind === 'circle'
        ? { id, kind: 'circle', w: 22, h: 22, r: 11, angle: 0, x, y: 0.5 }
        : kind === 'slit'
          ? { id, kind: 'slit', w: 26, h: 4, r: 0.2, angle: 90, x, y: 0.5 }
          : { id, kind: 'rounded', w: 20, h: 36, r: 9, angle: 0, x, y: 0.5 };
    state.studio.cutouts.push(newItem);
    state.studio.selectedId = id;
    sfx.click();
    syncUI();
  }

  function undo() {
    const prev = studioHistory.undo(state.studio.cutouts);
    if (!prev) return;
    state.studio.cutouts = prev;
    if (!getSelected() && prev.length) state.studio.selectedId = prev[0].id;
    sfx.tick();
    syncUI();
    announce('Studio undo applied.');
  }

  function redo() {
    const next = studioHistory.redo(state.studio.cutouts);
    if (!next) return;
    state.studio.cutouts = next;
    if (!getSelected() && next.length) state.studio.selectedId = next[0].id;
    sfx.tick();
    syncUI();
    announce('Studio redo applied.');
  }

  function reset() {
    studioHistory.clear();
    state.studio.cutouts = INITIAL_STUDIO_CUTOUTS.map((c) => ({ ...c }));
    state.studio.selectedId = 1;
    state.studio.nextId = 2;
    state.studio.foilPullPercent = 0;
    state.studio.activeSnapGuides = [];
    syncUI();
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studio.mode = btn.dataset.studioMode;
      sfx.click();
      syncUI();
    });
  });

  loadBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studio.loadMode = btn.dataset.studioLoad;
      sfx.click();
      syncUI();
    });
  });

  addBtns.forEach((btn) => {
    btn.addEventListener('click', () => addCutout(btn.dataset.studioAdd));
  });

  undoBtn?.addEventListener('click', undo);
  redoBtn?.addEventListener('click', redo);

  snapBtn?.addEventListener('click', () => {
    state.studio.snapEnabled = !state.studio.snapEnabled;
    sfx.click();
    syncUI();
  });

  resetBtn?.addEventListener('click', () => {
    sfx.click();
    reset();
  });

  dupBtn?.addEventListener('click', () => {
    const sel = getSelected();
    if (!sel || state.studio.cutouts.length >= 3) return;
    pushUndo();
    const id = state.studio.nextId++;
    state.studio.cutouts.push({
      ...sel,
      id,
      x: clamp(sel.x + 0.18, 0.14, 0.86),
    });
    state.studio.selectedId = id;
    sfx.click();
    syncUI();
  });

  delBtn?.addEventListener('click', () => {
    const sel = getSelected();
    if (!sel || state.studio.cutouts.length <= 1) return;
    pushUndo();
    state.studio.cutouts = state.studio.cutouts.filter((c) => c.id !== sel.id);
    state.studio.selectedId = state.studio.cutouts[0]?.id ?? null;
    sfx.click();
    syncUI();
  });

  function bindPropSlider(el, updater) {
    if (!el) return;
    el.addEventListener('pointerdown', () => pushUndo());
    el.addEventListener('input', () => {
      const sel = getSelected();
      if (!sel) return;
      updater(sel, Number(el.value));
      syncUI();
    });
  }

  bindPropSlider(wSlider, (c, v) => {
    c.w = v;
    if (c.kind === 'circle') {
      c.h = v;
      c.r = v / 2;
    } else {
      c.r = Math.min(c.r, Math.min(c.w, c.h) / 2);
    }
  });
  bindPropSlider(hSlider, (c, v) => {
    c.h = v;
    c.r = Math.min(c.r, Math.min(c.w, c.h) / 2);
  });
  bindPropSlider(rSlider, (c, v) => {
    c.r = clamp(v, 0.2, Math.min(c.w, c.h) / 2);
  });
  bindPropSlider(aSlider, (c, v) => {
    c.angle = v;
  });

  foilSlider?.addEventListener('input', () => {
    state.studio.foilPullPercent = Number(foilSlider.value);
    syncUI();
  });

  // Geometry helpers for hit-testing & handle positions
  function getCutoutFrame(c, sheet) {
    const scaleX = sheet.w / STUDIO_SHEET_MM.width;
    const scaleY = sheet.h / STUDIO_SHEET_MM.height;
    const cx = sheet.x + c.x * sheet.w;
    const cy = sheet.y + c.y * sheet.h;
    const hw = (c.w / 2) * scaleX;
    const hh = (c.h / 2) * scaleY;
    const rad = (c.angle * Math.PI) / 180;
    const toWorld = (lx, ly) => ({
      x: cx + lx * Math.cos(rad) - ly * Math.sin(rad),
      y: cy + lx * Math.sin(rad) + ly * Math.cos(rad),
    });
    return {
      cx,
      cy,
      hw,
      hh,
      rad,
      scaleX,
      scaleY,
      corners: [
        { sx: -1, sy: -1, ...toWorld(-hw - 4, -hh - 4) },
        { sx: 1, sy: -1, ...toWorld(hw + 4, -hh - 4) },
        { sx: 1, sy: 1, ...toWorld(hw + 4, hh + 4) },
        { sx: -1, sy: 1, ...toWorld(-hw - 4, hh + 4) },
      ],
      rotHandle: toWorld(0, -hh - 22),
    };
  }

  function pointerToCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      sheet: getSheetRect(rect.width, rect.height, 36, 30, 30, 26),
    };
  }

  canvas?.addEventListener('pointerdown', (e) => {
    const { x, y, sheet } = pointerToCanvas(e);
    const sel = getSelected();

    // First check active selection handles (rotate + corners)
    if (sel) {
      const f = getCutoutFrame(sel, sheet);
      if (sel.kind !== 'circle' && Math.hypot(x - f.rotHandle.x, y - f.rotHandle.y) <= 13) {
        drag = { type: 'rotate', id: sel.id, orig: { ...sel }, dirty: false };
        wrap?.classList.add('canvas-stage--dragging');
        canvas.setPointerCapture?.(e.pointerId);
        return;
      }
      for (const corner of f.corners) {
        if (Math.hypot(x - corner.x, y - corner.y) <= 12) {
          drag = {
            type: 'resize',
            id: sel.id,
            orig: { ...sel },
            sx: corner.sx,
            sy: corner.sy,
            dirty: false,
          };
          wrap?.classList.add('canvas-stage--dragging');
          canvas.setPointerCapture?.(e.pointerId);
          return;
        }
      }
    }

    // Hit-test cutouts from topmost down
    for (let i = state.studio.cutouts.length - 1; i >= 0; i--) {
      const c = state.studio.cutouts[i];
      const f = getCutoutFrame(c, sheet);
      const dx = x - f.cx;
      const dy = y - f.cy;
      const lx = dx * Math.cos(-f.rad) - dy * Math.sin(-f.rad);
      const ly = dx * Math.sin(-f.rad) + dy * Math.cos(-f.rad);
      if (Math.abs(lx) <= Math.max(f.hw + 8, 16) && Math.abs(ly) <= Math.max(f.hh + 8, 16)) {
        state.studio.selectedId = c.id;
        drag = {
          type: 'move',
          id: c.id,
          startX: x,
          startY: y,
          orig: { ...c },
          dirty: false,
        };
        wrap?.classList.add('canvas-stage--dragging');
        canvas.setPointerCapture?.(e.pointerId);
        syncUI();
        return;
      }
    }
  });

  canvas?.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const { x, y, sheet } = pointerToCanvas(e);
    const c = state.studio.cutouts.find((item) => item.id === drag.id);
    if (!c) return;

    if (!drag.dirty) {
      pushUndo();
      drag.dirty = true;
    }

    state.studio.activeSnapGuides = [];

    if (drag.type === 'move') {
      let nx = drag.orig.x + (x - drag.startX) / sheet.w;
      let ny = drag.orig.y + (y - drag.startY) / sheet.h;
      const marginX = (c.w / 2 + 2) / STUDIO_SHEET_MM.width;
      const marginY = (c.h / 2 + 2) / STUDIO_SHEET_MM.height;
      nx = clamp(nx, marginX, 1 - marginX);
      ny = clamp(ny, marginY, 1 - marginY);

      if (state.studio.snapEnabled) {
        const snapTol = 0.024;
        const targetsX = [0.5];
        const targetsY = [0.5];
        for (const other of state.studio.cutouts) {
          if (other.id === c.id) continue;
          targetsX.push(other.x);
          targetsY.push(other.y);
        }
        let snappedKey = '';
        for (const tx of targetsX) {
          if (Math.abs(nx - tx) < snapTol) {
            nx = tx;
            state.studio.activeSnapGuides.push({ axis: 'x', frac: tx });
            snappedKey += `x${tx.toFixed(2)}`;
            break;
          }
        }
        for (const ty of targetsY) {
          if (Math.abs(ny - ty) < snapTol) {
            ny = ty;
            state.studio.activeSnapGuides.push({ axis: 'y', frac: ty });
            snappedKey += `y${ty.toFixed(2)}`;
            break;
          }
        }
        if (snappedKey && snappedKey !== lastSnapKey) {
          sfx.snap();
        }
        lastSnapKey = snappedKey;
      }

      c.x = nx;
      c.y = ny;
    } else if (drag.type === 'resize') {
      const f = getCutoutFrame(drag.orig, sheet);
      const dx = x - f.cx;
      const dy = y - f.cy;
      const lx = dx * Math.cos(-f.rad) - dy * Math.sin(-f.rad);
      const ly = dx * Math.sin(-f.rad) + dy * Math.cos(-f.rad);
      const newW = clamp((Math.abs(lx) * 2) / f.scaleX, 6, 54);
      const newH = clamp((Math.abs(ly) * 2) / f.scaleY, 4, 58);
      if (c.kind === 'circle') {
        const d = Math.max(newW, newH);
        c.w = d;
        c.h = d;
        c.r = d / 2;
      } else {
        c.w = newW;
        c.h = newH;
        c.r = Math.min(c.r, Math.min(c.w, c.h) / 2);
      }
    } else if (drag.type === 'rotate') {
      const f = getCutoutFrame(drag.orig, sheet);
      let deg = (Math.atan2(y - f.cy, x - f.cx) * 180) / Math.PI + 90;
      deg = ((deg % 180) + 180) % 180;
      if (deg > 90) deg = 180 - deg;
      if (state.studio.snapEnabled) {
        if (Math.abs(deg) < 4) deg = 0;
        else if (Math.abs(deg - 45) < 4) deg = 45;
        else if (Math.abs(deg - 90) < 4) deg = 90;
      }
      c.angle = Math.round(deg);
    }

    syncUI();
  });

  const endDrag = () => {
    drag = null;
    lastSnapKey = '';
    state.studio.activeSnapGuides = [];
    wrap?.classList.remove('canvas-stage--dragging');
  };
  canvas?.addEventListener('pointerup', endDrag);
  canvas?.addEventListener('pointercancel', endDrag);

  function render(visible) {
    if (!visible || !canvas) return;
    const { ctx, width, height } = fitCanvas(canvas);
    const pal = getCanvasPalette();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal['canvas-bg'];
    ctx.fillRect(0, 0, width, height);

    const sheet = getSheetRect(width, height, 36, 30, 30, 26);
    const isFoil = state.studio.mode === 'foil';
    drawPanelAndRulers(ctx, sheet, STUDIO_SHEET_MM, pal, {
      variant: isFoil ? 'foil' : 'aluminum',
    });

    const metrics = computeStudioMetrics(state.studio.cutouts, state.studio.loadMode);
    const enriched = state.studio.cutouts.map((c) => {
      const m = metrics.perCutout.find((item) => item.id === c.id);
      return {
        ...c,
        cxMm: c.x * STUDIO_SHEET_MM.width,
        cyMm: c.y * STUDIO_SHEET_MM.height,
        kt: m ? m.multipliedKt : 1.0,
        peakLocation: m ? m.peakLocation : 'side',
      };
    });

    if (!isFoil) {
      const key = `${state.studio.loadMode}|${enriched.map((c) => `${c.id}:${c.w.toFixed(0)}:${c.h.toFixed(0)}:${c.r.toFixed(1)}:${c.angle}:${c.x.toFixed(2)}:${c.y.toFixed(2)}`).join(',')}`;
      heatCache.draw(ctx, sheet, STUDIO_SHEET_MM, enriched, pal, key);
    }

    // Draw smart snapping guides
    if (state.studio.activeSnapGuides.length) {
      ctx.save();
      ctx.strokeStyle = pal['snap-guide'];
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      for (const g of state.studio.activeSnapGuides) {
        ctx.beginPath();
        if (g.axis === 'x') {
          const gx = sheet.x + g.frac * sheet.w;
          ctx.moveTo(gx, sheet.y);
          ctx.lineTo(gx, sheet.y + sheet.h);
        } else {
          const gy = sheet.y + g.frac * sheet.h;
          ctx.moveTo(sheet.x, gy);
          ctx.lineTo(sheet.x + sheet.w, gy);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Draw cutouts & active selection handles
    const selId = state.studio.selectedId;
    for (const c of enriched) {
      drawCutoutVoid(ctx, sheet, STUDIO_SHEET_MM, c, pal, {
        selected: c.id === selId,
        rimColor: isFoil ? pal['ink'] : stressColor(c.kt, pal),
      });

      if (c.id === selId) {
        const f = getCutoutFrame(c, sheet);
        ctx.save();
        ctx.translate(f.cx, f.cy);
        ctx.rotate(f.rad);
        ctx.strokeStyle = pal['accent-cobalt'];
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(-f.hw - 4, -f.hh - 4, f.hw * 2 + 8, f.hh * 2 + 8);
        ctx.setLineDash([]);
        ctx.restore();

        // Corner resize handles
        for (const pt of f.corners) {
          ctx.fillStyle = pal['surface-card'];
          ctx.strokeStyle = pal['accent-cobalt'];
          ctx.lineWidth = 1.8;
          ctx.fillRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
          ctx.strokeRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
        }

        // Rotation handle lollipop
        if (c.kind !== 'circle') {
          ctx.strokeStyle = pal['accent-cobalt'];
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          const topEdgeX = f.cx + Math.sin(f.rad) * (f.hh + 4);
          const topEdgeY = f.cy - Math.cos(f.rad) * (f.hh + 4);
          ctx.moveTo(topEdgeX, topEdgeY);
          ctx.lineTo(f.rotHandle.x, f.rotHandle.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(f.rotHandle.x, f.rotHandle.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = pal['surface-card'];
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Closest gap dimension brace between 2 cutouts
    if (metrics.closestPair) {
      const p = metrics.closestPair;
      const sx = sheet.w / STUDIO_SHEET_MM.width;
      const sy = sheet.h / STUDIO_SHEET_MM.height;
      const x1 = sheet.x + p.x1 * sx;
      const y1 = sheet.y + p.y1 * sy;
      const x2 = sheet.x + p.x2 * sx;
      const y2 = sheet.y + p.y2 * sy;
      ctx.save();
      ctx.strokeStyle = metrics.hasTooClose ? pal['stress-crit'] : pal['accent-cobalt'];
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      const label = `${Math.max(0, p.gapMm).toFixed(1)} mm`;
      ctx.font = `700 10px ${pal['font-mono']}`;
      const tw = ctx.measureText(label).width;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.fillStyle = pal['surface-card'];
      ctx.fillRect(mx - tw / 2 - 4, my - 8, tw + 8, 16);
      ctx.fillStyle = metrics.hasTooClose ? pal['stress-crit'] : pal['accent-cobalt'];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my + 0.5);
      ctx.restore();
    }

    drawLoadArrows(ctx, sheet, state.studio.loadMode, pal);

    // Peak MAX pin on highest-stress cutout in aluminum mode
    if (!isFoil && enriched.length) {
      const peak = enriched.find((c) => c.id === metrics.peakCutoutId) || enriched[0];
      const f = getCutoutFrame(peak, sheet);
      drawMaxPin(ctx, f.cx + f.hw, f.cy, metrics.panelKt, pal, sheet);
    }
  }

  syncUI();

  return { render, undo, redo, reset };
}
