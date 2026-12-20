/**
 * Chapter 04: Dark Navy Water-Tank Laboratory + interactive scrubbable SVG fatigue graph.
 * Strictly separates historical FAA facts (G-ALYP & G-ALYU) from the simplified model curve.
 */

import { makeInitialTankState, state } from '../state.js';
import {
  advanceTankCrack,
  clamp,
  GALYU_TANK_REF_CYCLES,
  MAX_FATIGUE_CYCLES,
  RUPTURE_CRACK_MM,
  tankInstantKt,
} from '../physics.js';
import { sfx } from '../audio.js';
import { announce } from '../a11y.js';
import {
  drawCutoutVoid,
  drawLoadArrows,
  drawMaxPin,
  drawPanelAndRulers,
  fitCanvas,
  getCanvasPalette,
  getSheetRect,
  stressColor,
} from '../renderer.js';

const SHEET_MM = { width: 100, height: 70 };
const SVG_NS = 'http://www.w3.org/2000/svg';
const PLOT = { x0: 48, x1: 438, y0: 30, y1: 232 };

export function initWaterTank() {
  const canvas = document.getElementById('tank-canvas');
  const presetBtns = document.querySelectorAll('[data-tank-preset]');
  const stepBtn = document.getElementById('tank-step-btn');
  const runBtn = document.getElementById('tank-run-btn');
  const runIcon = document.getElementById('tank-run-icon');
  const runLabel = document.getElementById('tank-run-label');
  const resetBtn = document.getElementById('tank-reset-btn');

  const cyclesVal = document.getElementById('tank-cycles-val');
  const crackVal = document.getElementById('tank-crack-val');
  const ktVal = document.getElementById('tank-kt-val');
  const pressureEl = document.getElementById('tank-pressure-readout');
  const scrubStatus = document.getElementById('tank-scrub-status');

  const svg = document.getElementById('fatigue-svg');
  const gridG = document.getElementById('fatigue-grid');
  const ticksG = document.getElementById('fatigue-ticks');
  const pathEl = document.getElementById('fatigue-path');
  const dotsG = document.getElementById('fatigue-dots');
  const galyuLine = document.getElementById('galyu-ref-line');
  const galyuBadge = document.getElementById('galyu-ref-badge');
  const scrubLine = document.getElementById('fatigue-scrub-line');
  const activeDot = document.getElementById('fatigue-active-dot');
  const tooltip = document.getElementById('fatigue-tooltip');
  const ttLine1 = document.getElementById('fatigue-tt-line1');
  const ttLine2 = document.getElementById('fatigue-tt-line2');

  let pulsePhase = 0;
  let lastRunTick = 0;
  let isScrubbing = false;

  function activeSnapshot() {
    const snaps = state.tank.snapshots;
    if (state.tank.scrubIndex !== null && snaps[state.tank.scrubIndex]) {
      return snaps[state.tank.scrubIndex];
    }
    return snaps[snaps.length - 1];
  }

  function chartMaxCycles() {
    const latest = state.tank.snapshots[state.tank.snapshots.length - 1].cycles;
    return Math.max(2500, Math.ceil(latest / 500) * 500);
  }

  function mapX(cycles, maxN) {
    return PLOT.x0 + (cycles / maxN) * (PLOT.x1 - PLOT.x0);
  }

  function mapY(crackMm) {
    return PLOT.y1 - (clamp(crackMm, 0, RUPTURE_CRACK_MM) / RUPTURE_CRACK_MM) * (PLOT.y1 - PLOT.y0);
  }

  function addSvgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    parent.appendChild(el);
    return el;
  }

  function renderGraph() {
    if (!svg || !pathEl || !gridG || !ticksG || !dotsG) return;
    const snaps = state.tank.snapshots;
    const maxN = chartMaxCycles();
    const curIdx =
      state.tank.scrubIndex !== null ? state.tank.scrubIndex : snaps.length - 1;
    const cur = snaps[curIdx];

    // Grid & ticks
    gridG.innerHTML = '';
    ticksG.innerHTML = '';
    [0, 8, 16, 24, 32].forEach((mm) => {
      const y = mapY(mm);
      addSvgEl(
        'line',
        { x1: PLOT.x0, y1: y, x2: PLOT.x1, y2: y, stroke: 'var(--line-grid)', 'stroke-width': 1 },
        gridG
      );
      const t = addSvgEl(
        'text',
        {
          x: PLOT.x0 - 8,
          y: y + 3,
          'text-anchor': 'end',
          fill: 'var(--ink-subtle)',
          'font-family': 'var(--font-mono)',
          'font-size': 9.5,
        },
        ticksG
      );
      t.textContent = String(mm);
    });

    const xStep = maxN <= 3000 ? 500 : maxN <= 8000 ? 1500 : 4000;
    for (let n = 0; n <= maxN; n += xStep) {
      const x = mapX(n, maxN);
      const t = addSvgEl(
        'text',
        {
          x,
          y: PLOT.y1 + 16,
          'text-anchor': 'middle',
          fill: 'var(--ink-subtle)',
          'font-family': 'var(--font-mono)',
          'font-size': 9.5,
        },
        ticksG
      );
      t.textContent = n.toLocaleString();
    }

    // G-ALYU historical marker (positioned well below the rupture threshold label)
    const refX = clamp(mapX(GALYU_TANK_REF_CYCLES, maxN), PLOT.x0 + 8, PLOT.x1 - 8);
    galyuLine?.setAttribute('x1', String(refX));
    galyuLine?.setAttribute('x2', String(refX));
    if (galyuBadge) {
      const badgeW = 182;
      const flip = refX + badgeW + 10 > PLOT.x1;
      const bx = flip ? refX - badgeW - 6 : refX + 6;
      galyuBadge.setAttribute('transform', `translate(${bx.toFixed(1)}, 46)`);
    }

    // Curve path
    const d = snaps
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(s.cycles, maxN).toFixed(1)} ${mapY(s.crackLenMm).toFixed(1)}`)
      .join(' ');
    pathEl.setAttribute('d', d);

    // Clickable dots (thin out nicely if lots of points)
    dotsG.innerHTML = '';
    const stride = Math.max(1, Math.floor(snaps.length / 26));
    snaps.forEach((s, idx) => {
      if (idx % stride !== 0 && idx !== snaps.length - 1 && idx !== curIdx) return;
      addSvgEl(
        'circle',
        {
          cx: mapX(s.cycles, maxN).toFixed(1),
          cy: mapY(s.crackLenMm).toFixed(1),
          r: idx === curIdx ? 4.5 : 2.8,
          fill: s.status === 'ruptured' ? 'var(--stress-crit)' : 'var(--tank-amber)',
          opacity: idx <= curIdx ? '0.95' : '0.32',
        },
        dotsG
      );
    });

    // Active scrubber dot + vertical guide + tooltip
    const ax = mapX(cur.cycles, maxN);
    const ay = mapY(cur.crackLenMm);
    activeDot?.setAttribute('cx', ax.toFixed(1));
    activeDot?.setAttribute('cy', ay.toFixed(1));
    activeDot?.setAttribute('fill', cur.status === 'ruptured' ? 'var(--stress-crit)' : 'var(--tank-amber)');
    scrubLine?.setAttribute('x1', ax.toFixed(1));
    scrubLine?.setAttribute('x2', ax.toFixed(1));
    scrubLine?.setAttribute('opacity', state.tank.scrubIndex !== null ? '0.75' : '0');

    const tx = ax + 142 > PLOT.x1 ? ax - 138 : ax + 10;
    const ty = clamp(ay - 44, PLOT.y0 + 4, PLOT.y1 - 42);
    tooltip?.setAttribute('transform', `translate(${tx.toFixed(1)}, ${ty.toFixed(1)})`);
    if (ttLine1) ttLine1.textContent = `${cur.cycles.toLocaleString()} cycles`;
    if (ttLine2) {
      ttLine2.textContent =
        cur.status === 'ruptured'
          ? 'Simulated rupture'
          : `${cur.crackLenMm.toFixed(1)} mm crack`;
    }

    svg.setAttribute('aria-valuemax', String(Math.max(0, snaps.length - 1)));
    svg.setAttribute('aria-valuenow', String(curIdx));
  }

  function updateReadouts() {
    const snap = activeSnapshot();
    const isRewound = state.tank.scrubIndex !== null && state.tank.scrubIndex < state.tank.snapshots.length - 1;
    if (cyclesVal) cyclesVal.textContent = snap.cycles.toLocaleString();
    if (crackVal) crackVal.textContent = `${snap.crackLenMm.toFixed(1)} mm`;
    if (ktVal) ktVal.textContent = `${snap.peakKt.toFixed(2)}×`;
    if (scrubStatus) {
      scrubStatus.textContent = isRewound
        ? `Rewound to ${snap.cycles.toLocaleString()}`
        : snap.status === 'ruptured'
          ? 'Simulated rupture'
          : 'Live head';
    }
    presetBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tankPreset === state.tank.preset));
    });
    if (runBtn) runBtn.setAttribute('aria-pressed', String(state.tank.running));
    if (runLabel) runLabel.textContent = state.tank.running ? 'Pause' : 'Auto-run';
    if (runIcon) runIcon.querySelector('use')?.setAttribute('href', state.tank.running ? '#i-pause' : '#i-play');
    renderGraph();
  }

  function stepCycles(deltaN) {
    const snaps = state.tank.snapshots;
    const head = snaps[snaps.length - 1];
    if (head.status === 'ruptured' || head.cycles >= MAX_FATIGUE_CYCLES) {
      state.tank.running = false;
      updateReadouts();
      return;
    }

    const baseKt = snaps[0].peakKt;
    const subChunks = deltaN >= 250 ? 5 : 1;
    const chunk = Math.round(deltaN / subChunks);
    let last = head;

    for (let i = 0; i < subChunks; i++) {
      if (last.status === 'ruptured' || last.cycles >= MAX_FATIGUE_CYCLES) break;
      const nextCycles = Math.min(MAX_FATIGUE_CYCLES, last.cycles + chunk);
      const nextCrack = advanceTankCrack(last.crackLenMm, baseKt, nextCycles - last.cycles);
      const ruptured = nextCrack >= RUPTURE_CRACK_MM - 0.05;
      const nextSnap = {
        cycles: nextCycles,
        crackLenMm: nextCrack,
        peakKt: tankInstantKt(baseKt, nextCrack),
        status: ruptured ? 'ruptured' : 'intact',
      };
      snaps.push(nextSnap);
      last = nextSnap;
      if (ruptured) {
        state.tank.running = false;
        sfx.crack();
        announce(`Simulated panel ruptured at ${nextCycles.toLocaleString()} cycles.`);
        break;
      }
    }

    state.tank.cycles = last.cycles;
    state.tank.scrubIndex = null;
    pulsePhase = 1.0;
    updateReadouts();
  }

  function resetTank(preset = state.tank.preset) {
    state.tank = makeInitialTankState(preset);
    pulsePhase = 0;
    updateReadouts();
  }

  function scrubToClientX(clientX) {
    const snaps = state.tank.snapshots;
    if (snaps.length <= 1 || !svg) return;
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / rect.width) * 460;
    const maxN = chartMaxCycles();
    const targetCycles = clamp(((viewX - PLOT.x0) / (PLOT.x1 - PLOT.x0)) * maxN, 0, snaps[snaps.length - 1].cycles);
    let bestIdx = 0;
    let bestDist = Infinity;
    snaps.forEach((s, i) => {
      const dist = Math.abs(s.cycles - targetCycles);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });
    if (state.tank.scrubIndex !== bestIdx) {
      state.tank.running = false;
      state.tank.scrubIndex = bestIdx === snaps.length - 1 ? null : bestIdx;
      sfx.tick();
      updateReadouts();
    }
  }

  svg?.addEventListener('pointerdown', (e) => {
    isScrubbing = true;
    svg.classList.add('is-scrubbing');
    svg.setPointerCapture?.(e.pointerId);
    scrubToClientX(e.clientX);
  });

  svg?.addEventListener('pointermove', (e) => {
    if (!isScrubbing) return;
    scrubToClientX(e.clientX);
  });

  const endScrub = () => {
    isScrubbing = false;
    svg?.classList.remove('is-scrubbing');
  };
  svg?.addEventListener('pointerup', endScrub);
  svg?.addEventListener('pointercancel', endScrub);

  svg?.addEventListener('keydown', (e) => {
    const snaps = state.tank.snapshots;
    if (snaps.length <= 1) return;
    const cur = state.tank.scrubIndex !== null ? state.tank.scrubIndex : snaps.length - 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      state.tank.running = false;
      const next = clamp(cur + (e.key === 'ArrowRight' ? 1 : -1), 0, snaps.length - 1);
      state.tank.scrubIndex = next === snaps.length - 1 ? null : next;
      updateReadouts();
    }
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.click();
      resetTank(btn.dataset.tankPreset);
    });
  });

  stepBtn?.addEventListener('click', () => {
    sfx.hiss();
    stepCycles(250);
  });

  runBtn?.addEventListener('click', () => {
    const head = state.tank.snapshots[state.tank.snapshots.length - 1];
    if (head.status === 'ruptured' || head.cycles >= MAX_FATIGUE_CYCLES) {
      resetTank(state.tank.preset);
    }
    state.tank.running = !state.tank.running;
    state.tank.scrubIndex = null;
    sfx.click();
    updateReadouts();
  });

  resetBtn?.addEventListener('click', () => {
    sfx.click();
    resetTank(state.tank.preset);
  });

  function render(nowMs, visible, phase) {
    if (state.tank.running && nowMs - lastRunTick > 160) {
      lastRunTick = nowMs;
      stepCycles(50);
    }

    if (pulsePhase > 0) {
      pulsePhase = Math.max(0, pulsePhase - 0.045);
    }
    const psi = state.tank.running
      ? ((Math.sin(nowMs * 0.008) + 1) * 0.5) * 8.25
      : pulsePhase * 8.25;
    if (pressureEl) {
      pressureEl.textContent = `${psi.toFixed(2)} psi`;
    }

    if (!visible || !canvas) return;
    const { ctx, width, height } = fitCanvas(canvas);
    const pal = getCanvasPalette();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal['canvas-bg'];
    ctx.fillRect(0, 0, width, height);

    const sheet = getSheetRect(width, height, 34, 28, 30, 26);
    drawPanelAndRulers(ctx, sheet, SHEET_MM, pal, { variant: 'tank' });

    // Subtle ambient water meniscus line near top of tank chamber
    ctx.save();
    ctx.strokeStyle = pal['accent-cobalt'];
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = sheet.x; x <= sheet.x + sheet.w; x += 10) {
      const wave = state.reducedMotion ? 0 : Math.sin((x * 0.06) + phase * 6.28) * 1.6;
      const y = sheet.y + 8 + wave;
      if (x === sheet.x) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    const snap = activeSnapshot();
    const isOval = state.tank.preset === 'oval';
    const scaleX = sheet.w / SHEET_MM.width;
    const scaleY = sheet.h / SHEET_MM.height;
    const cutout = {
      kind: isOval ? 'oval' : 'rounded',
      w: isOval ? 20 : 44,
      h: isOval ? 40 : 44,
      r: isOval ? 10 : 2,
      angle: 0,
      cxMm: SHEET_MM.width / 2,
      cyMm: SHEET_MM.height / 2,
    };

    drawCutoutVoid(ctx, sheet, SHEET_MM, cutout, pal, {
      rimColor: stressColor(snap.peakKt, pal),
    });

    // Corner crack line growing outward from upper-right corner
    const startX = sheet.cx + (cutout.w / 2 - (isOval ? 2.5 : 1)) * scaleX;
    const startY = sheet.cy - (cutout.h / 2 - (isOval ? 9 : 1)) * scaleY;
    const crackPx = snap.crackLenMm * scaleX * 0.85;
    if (crackPx > 0.6) {
      ctx.save();
      ctx.strokeStyle = snap.status === 'ruptured' ? pal['canvas-crack-glow'] : pal['canvas-amber'];
      ctx.lineWidth = snap.status === 'ruptured' ? 3 : 2.3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      const segs = 6;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const jag = Math.sin(i * 2.4) * 2.2 * t;
        ctx.lineTo(startX + crackPx * t * 0.94, startY - crackPx * t * 0.34 + jag);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawLoadArrows(ctx, sheet, 'cylinder', pal);
    const pinX = startX + crackPx * 0.94;
    const pinY = startY - crackPx * 0.34;
    drawMaxPin(ctx, pinX, pinY, snap.peakKt, pal, sheet);
  }

  updateReadouts();

  return {
    render,
    reset: () => resetTank(state.tank.preset),
  };
}
