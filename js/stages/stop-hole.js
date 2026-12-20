/**
 * Chapter 06: Blunt the Crack Tip (Stop-Hole Experiment).
 * Demonstrates Paint (fails), Clamp (partial), and Stop-Hole Drill (rounds tip radius
 * to drop Inglis Kt from 41.0x to 6.33x without claiming aluminum gets stronger).
 */

import { state } from '../state.js';
import { clamp, computeStopHoleKt, getStressBand } from '../physics.js';
import { sfx } from '../audio.js';
import { announce } from '../a11y.js';
import {
  drawLoadArrows,
  drawMaxPin,
  drawPanelAndRulers,
  fitCanvas,
  getCanvasPalette,
  getSheetRect,
  stressColor,
} from '../renderer.js';

const SHEET_MM = { width: 100, height: 70 };

export function initStopHole() {
  const canvas = document.getElementById('stop-canvas');
  const toolBtns = document.querySelectorAll('[data-repair-tool]');
  const applyBtn = document.getElementById('apply-tool-btn');
  const pressureBtn = document.getElementById('test-pressure-btn');
  const resetBtn = document.getElementById('stop-reset-btn');
  const banner = document.getElementById('stop-status-banner');
  const ktVal = document.getElementById('stop-kt-val');
  const bandPill = document.getElementById('stop-band-pill');
  const bandIcon = document.getElementById('stop-band-icon');
  const bandText = document.getElementById('stop-band-text');
  const rhoText = document.getElementById('stop-rho-readout');
  const gaugeFill = document.getElementById('stop-gauge-fill');

  let tipScreen = { x: 0, y: 0 };
  let drillPulse = 0;

  function syncUI() {
    const kt = computeStopHoleKt(state.stopHole.crackLenMm, state.stopHole.tipRadiusMm);
    const band = getStressBand(kt);
    if (ktVal) ktVal.textContent = `${kt.toFixed(2)}×`;
    if (bandPill) bandPill.dataset.band = band.key;
    if (bandText) bandText.textContent = band.label;
    if (bandIcon) {
      const sym = band.symbol === 'circle' ? 'safe' : band.symbol === 'diamond' ? 'warn' : band.symbol === 'triangle' ? 'high' : 'crit';
      bandIcon.querySelector('use')?.setAttribute('href', `#b-${sym}`);
    }
    if (rhoText) rhoText.textContent = `ρ = ${state.stopHole.tipRadiusMm.toFixed(2)} mm`;
    if (gaugeFill) {
      gaugeFill.dataset.band = band.key;
      gaugeFill.style.transform = `scaleX(${clamp(kt / 42, 0.08, 1).toFixed(3)})`;
    }
    toolBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.repairTool === state.stopHole.tool));
    });
  }

  function setBanner(text, tone = '') {
    if (!banner) return;
    banner.textContent = text;
    if (tone) banner.dataset.tone = tone;
    else delete banner.dataset.tone;
  }

  function applyTool(toolName = state.stopHole.tool) {
    state.stopHole.tool = toolName;
    state.stopHole.applied = toolName;

    if (toolName === 'paint') {
      state.stopHole.tipRadiusMm = 0.08;
      state.stopHole.outcome = 'failed';
      sfx.click();
      const ktNow = computeStopHoleKt(state.stopHole.crackLenMm, 0.08).toFixed(2);
      setBanner(`Patch paint hides the surface, yet the razor tip remains at ρ = 0.08 mm (${ktNow}×). Try re-pressurizing.`, 'warn');
      announce(`Patch paint applied. Crack tip remains sharp at ${ktNow} times stress.`);
    } else if (toolName === 'clamp') {
      state.stopHole.tipRadiusMm = 0.22;
      state.stopHole.outcome = 'slowing';
      sfx.click();
      const ktNow = computeStopHoleKt(state.stopHole.crackLenMm, 0.22).toFixed(2);
      setBanner(`Side clamp partly bridges load and softens growth in simulation, but the crack tip stays sharp (${ktNow}×).`, 'warn');
      announce(`Side clamp applied. Stress reduced partially to ${ktNow} times, tip is still sharp.`);
    } else {
      state.stopHole.tipRadiusMm = 4.5;
      state.stopHole.outcome = 'blunted';
      drillPulse = 1.0;
      sfx.drill();
      const ktNow = computeStopHoleKt(state.stopHole.crackLenMm, 4.5).toFixed(2);
      setBanner(`Stop-hole drilled at the tip (ρ = 4.50 mm). Peak Kt dropped from 41.00× to ${ktNow}× (84.6% drop). Remember: this is temporary arrest, not stronger metal.`, 'safe');
      announce(`Stop-hole drilled. Peak stress dropped from 41.00 times to ${ktNow} times. Tip blunted.`);
    }
    syncUI();
  }

  function testPressure() {
    state.stopHole.pressureChecks += 1;
    if (state.stopHole.applied === 'paint' || state.stopHole.applied === null) {
      state.stopHole.crackLenMm = Math.min(54, state.stopHole.crackLenMm + 7);
      sfx.crack();
      setBanner(`Pressure cycle ran: sharp crack extended to ${state.stopHole.crackLenMm.toFixed(0)} mm right underneath the coating.`, 'crit');
    } else if (state.stopHole.applied === 'clamp') {
      state.stopHole.crackLenMm = Math.min(52, state.stopHole.crackLenMm + 2.5);
      sfx.hiss();
      setBanner(`Clamp slowed growth, yet crack reached ${state.stopHole.crackLenMm.toFixed(0)} mm because the sharp tip was not removed.`, 'warn');
    } else {
      sfx.hiss();
      setBanner('Blunted stop-hole held during this check. Real inspections still monitor the hole edge because cracks can re-initiate over time.', 'safe');
    }
    syncUI();
  }

  function reset() {
    state.stopHole.applied = null;
    state.stopHole.crackLenMm = 32;
    state.stopHole.tipRadiusMm = 0.08;
    state.stopHole.pressureChecks = 0;
    state.stopHole.outcome = 'ready';
    drillPulse = 0;
    setBanner('Ready: sharp tip sits at 41.00× stress concentration. Select a tool and apply it at the tip.');
    syncUI();
  }

  toolBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stopHole.tool = btn.dataset.repairTool;
      sfx.click();
      syncUI();
    });
  });

  applyBtn?.addEventListener('click', () => applyTool(state.stopHole.tool));
  pressureBtn?.addEventListener('click', testPressure);
  resetBtn?.addEventListener('click', () => {
    sfx.click();
    reset();
  });

  canvas?.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    if (Math.hypot(px - tipScreen.x, py - tipScreen.y) <= 36) {
      applyTool(state.stopHole.tool);
    }
  });

  function render(visible, phase) {
    if (drillPulse > 0) drillPulse = Math.max(0, drillPulse - 0.045);
    if (!visible || !canvas) return;
    const { ctx, width, height } = fitCanvas(canvas);
    const pal = getCanvasPalette();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal['canvas-bg'];
    ctx.fillRect(0, 0, width, height);

    const sheet = getSheetRect(width, height, 34, 28, 30, 26);
    drawPanelAndRulers(ctx, sheet, SHEET_MM, pal, { variant: 'aluminum' });

    const scaleX = sheet.w / SHEET_MM.width;
    const startX = sheet.x + 12 * scaleX;
    const crackY = sheet.cy;
    const tipX = Math.min(sheet.x + sheet.w - 18, startX + state.stopHole.crackLenMm * scaleX * 1.15);
    tipScreen = { x: tipX, y: crackY };

    // Paint overlay (cosmetic only)
    if (state.stopHole.applied === 'paint') {
      ctx.save();
      ctx.fillStyle = pal['canvas-patch'];
      ctx.globalAlpha = 0.8;
      ctx.fillRect(startX - 4, crackY - 16, tipX - startX + 20, 32);
      ctx.restore();
    }

    // Clamp brackets overlay
    if (state.stopHole.applied === 'clamp') {
      ctx.save();
      ctx.fillStyle = pal['ink'];
      ctx.globalAlpha = 0.25;
      ctx.fillRect(startX + 12, crackY - 26, Math.max(24, (tipX - startX) * 0.52), 52);
      ctx.strokeStyle = pal['ink'];
      ctx.lineWidth = 2;
      ctx.strokeRect(startX + 12, crackY - 26, Math.max(24, (tipX - startX) * 0.52), 52);
      ctx.restore();
    }

    // Crack body
    const kt = computeStopHoleKt(state.stopHole.crackLenMm, state.stopHole.tipRadiusMm);
    ctx.save();
    ctx.strokeStyle = pal['canvas-crack'];
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, crackY);
    const segs = 7;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const jag = i === segs ? 0 : Math.sin(i * 3.1) * 2.5;
      ctx.lineTo(startX + (tipX - startX) * t, crackY + jag);
    }
    ctx.stroke();

    // Drilled round stop-hole
    if (state.stopHole.applied === 'drill') {
      const rPx = 4.5 * scaleX * 1.15;
      ctx.beginPath();
      ctx.arc(tipX, crackY, rPx, 0, Math.PI * 2);
      ctx.fillStyle = pal['canvas-void'];
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = pal['canvas-bevel'];
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = pal['stress-safe'];
      ctx.stroke();

      if (drillPulse > 0.02) {
        ctx.beginPath();
        ctx.arc(tipX, crackY, rPx + (1 - drillPulse) * 22, 0, Math.PI * 2);
        ctx.strokeStyle = pal['stress-safe'];
        ctx.globalAlpha = drillPulse;
        ctx.stroke();
      }
    } else {
      // Interactive target ring inviting user click at tip
      const pulse = state.reducedMotion ? 0 : Math.sin(phase * 6.28) * 3;
      ctx.beginPath();
      ctx.arc(tipX, crackY, 13 + pulse, 0, Math.PI * 2);
      ctx.strokeStyle = stressColor(kt, pal);
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    drawLoadArrows(ctx, sheet, 'uniaxial', pal);
    drawMaxPin(ctx, tipX, crackY - 2, kt, pal, sheet);
  }

  syncUI();

  return {
    render,
    reset,
    selectToolByIndex: (n) => {
      const map = { 1: 'paint', 2: 'clamp', 3: 'drill' };
      if (map[n]) {
        state.stopHole.tool = map[n];
        sfx.click();
        syncUI();
      }
    },
  };
}
