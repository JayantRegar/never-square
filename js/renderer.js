/**
 * HiDPI 2D Canvas renderer engine implementing a 9-layer drafting pipeline:
 * 1. Substrate  2. Grid & mm rulers  3. Cached offscreen heatmap
 * 4. Pooled flow-analogy streamlines  5. Cutout voids & bevels
 * 6. Cracks / repairs / Studio handles  7. Edge load arrows
 * 8. Calipers / snap guides / gap braces  9. Peak MAX crosshair pin
 */

import { clamp, getStressBand, potentialFlowY } from './physics.js';

const TOKEN_NAMES = [
  'canvas-bg',
  'canvas-metal-a',
  'canvas-metal-b',
  'canvas-void',
  'canvas-bevel',
  'canvas-flow',
  'canvas-arrow',
  'canvas-amber',
  'canvas-foil-a',
  'canvas-foil-b',
  'canvas-foil-stripe',
  'canvas-crack',
  'canvas-crack-glow',
  'canvas-patch',
  'tank-water',
  'tank-amber',
  'ink',
  'ink-muted',
  'ink-subtle',
  'line-grid',
  'line-ruler',
  'line-hair',
  'accent-cobalt',
  'accent-cobalt-ink',
  'snap-guide',
  'brass',
  'surface-card',
  'stress-safe',
  'stress-warn',
  'stress-high',
  'stress-crit',
  'font-mono',
];

let paletteCache = null;
let paletteTheme = '';

/** Read CSS design tokens so Canvas and DOM always share one source of truth. */
export function getCanvasPalette() {
  const theme = document.documentElement.dataset.theme || 'vellum';
  if (paletteCache && paletteTheme === theme) return paletteCache;
  const styles = getComputedStyle(document.documentElement);
  const map = {};
  for (const name of TOKEN_NAMES) {
    map[name] = styles.getPropertyValue(`--${name}`).trim();
  }
  paletteCache = map;
  paletteTheme = theme;
  return map;
}

export function invalidatePalette() {
  paletteCache = null;
}

/** Resize canvas cleanly to CSS box size clamped at DPR 2. */
export function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: w, height: h, dpr };
}

/** Convert panel dimensions (mm) to Canvas sheet rectangle leaving room for rulers & arrows. */
export function getSheetRect(width, height, padLeft = 36, padTop = 30, padRight = 28, padBottom = 26) {
  const x = padLeft;
  const y = padTop;
  const w = Math.max(60, width - padLeft - padRight);
  const h = Math.max(60, height - padTop - padBottom);
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

/** Trace a centered rounded rectangle path in local coordinates. */
export function traceRoundedRect(ctx, w, h, r) {
  const rr = clamp(r, 0, Math.min(w, h) / 2);
  const x0 = -w / 2;
  const y0 = -h / 2;
  ctx.beginPath();
  ctx.moveTo(x0 + rr, y0);
  ctx.lineTo(x0 + w - rr, y0);
  ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rr);
  ctx.lineTo(x0 + w, y0 + h - rr);
  ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - rr, y0 + h);
  ctx.lineTo(x0 + rr, y0 + h);
  ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - rr);
  ctx.lineTo(x0, y0 + rr);
  ctx.quadraticCurveTo(x0, y0, x0 + rr, y0);
  ctx.closePath();
}

/** Map Kt to CSS token color from resolved palette. */
export function stressColor(kt, pal) {
  const band = getStressBand(kt);
  if (band.key === 'safe') return pal['stress-safe'];
  if (band.key === 'warn') return pal['stress-warn'];
  if (band.key === 'high') return pal['stress-high'];
  return pal['stress-crit'];
}

/** Pooled offscreen heatmap generator (60 x 36 smoothed buffer). */
export function createHeatmapCache() {
  const off = document.createElement('canvas');
  off.width = 60;
  off.height = 36;
  const octx = off.getContext('2d');
  const img = octx.createImageData(60, 36);
  let lastKey = '';

  function parseCssColor(colorStr) {
    const tmp = document.createElement('canvas');
    tmp.width = 1;
    tmp.height = 1;
    const tctx = tmp.getContext('2d');
    tctx.fillStyle = colorStr;
    tctx.fillRect(0, 0, 1, 1);
    const d = tctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  }

  let rampTheme = '';
  let rampRgb = null;

  function getRampRgb(pal) {
    const theme = document.documentElement.dataset.theme || 'vellum';
    if (rampRgb && rampTheme === theme) return rampRgb;
    rampTheme = theme;
    rampRgb = {
      safe: parseCssColor(pal['stress-safe']),
      warn: parseCssColor(pal['stress-warn']),
      high: parseCssColor(pal['stress-high']),
      crit: parseCssColor(pal['stress-crit']),
    };
    return rampRgb;
  }

  return {
    draw(ctx, sheet, sheetMm, cutouts, pal, key) {
      const theme = document.documentElement.dataset.theme || 'vellum';
      const fullKey = `${theme}|${key}`;
      if (fullKey !== lastKey) {
        lastKey = fullKey;
        const rgb = getRampRgb(pal);
        const data = img.data;
        for (let py = 0; py < 36; py++) {
          const mmY = ((py + 0.5) / 36) * sheetMm.height;
          for (let px = 0; px < 60; px++) {
            const mmX = ((px + 0.5) / 60) * sheetMm.width;
            let bestIntensity = 0;
            let peakKt = 1.0;

            for (const c of cutouts) {
              if (c.kind === 'solid') continue;
              const cx = c.cxMm;
              const cy = c.cyMm;
              const rad = (-c.angle * Math.PI) / 180;
              const dx = mmX - cx;
              const dy = mmY - cy;
              const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
              const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
              const rx = Math.max(c.w / 2, 1.5);
              const ry = Math.max(c.h / 2, 1.5);
              const normDist = Math.hypot(lx / rx, ly / ry);
              if (normDist < 0.96) continue;
              // Peaks sit on horizontal edges (lx) for vertical primary load, or corners
              const angleBias =
                c.peakLocation === 'corner'
                  ? 0.65 + 0.35 * Math.abs(Math.sin(2 * Math.atan2(ly / ry, lx / rx)))
                  : c.peakLocation === 'top'
                    ? 0.45 + 0.55 * Math.abs(ly / Math.max(Math.hypot(lx, ly), 0.1))
                    : c.peakLocation === 'uniform'
                      ? 0.88
                      : 0.42 + 0.58 * Math.abs(lx / Math.max(Math.hypot(lx, ly), 0.1));
              const falloff = Math.exp(-Math.pow((normDist - 1.0) / 0.62, 1.6));
              const intensity = falloff * angleBias * clamp((c.kt - 0.8) / 5.5, 0.15, 1.15);
              if (intensity > bestIntensity) {
                bestIntensity = intensity;
                peakKt = c.kt;
              }
            }

            const idx = (py * 60 + px) * 4;
            if (bestIntensity < 0.04) {
              data[idx + 3] = 0;
              continue;
            }
            const tVal = clamp(peakKt * clamp(bestIntensity + 0.25, 0.25, 1.0), 1, 7.2);
            const col =
              tVal <= 2.2
                ? rgb.safe
                : tVal <= 3.5
                  ? rgb.warn
                  : tVal <= 5.5
                    ? rgb.high
                    : rgb.crit;
            data[idx] = col[0];
            data[idx + 1] = col[1];
            data[idx + 2] = col[2];
            data[idx + 3] = Math.round(clamp(bestIntensity * 145, 0, 155));
          }
        }
        octx.putImageData(img, 0, 0);
      }

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, sheet.x, sheet.y, sheet.w, sheet.h);
      ctx.restore();
    },
  };
}

/** Layer 1 & 2: Panel substrate + millimeter drafting grid + rulers. */
export function drawPanelAndRulers(ctx, sheet, sheetMm, pal, options = {}) {
  const { variant = 'aluminum' } = options;

  // Sheet substrate gradient
  const grad = ctx.createLinearGradient(sheet.x, sheet.y, sheet.x + sheet.w, sheet.y + sheet.h);
  if (variant === 'foil') {
    grad.addColorStop(0, pal['canvas-foil-a']);
    grad.addColorStop(1, pal['canvas-foil-b']);
  } else {
    grad.addColorStop(0, pal['canvas-metal-a']);
    grad.addColorStop(1, pal['canvas-metal-b']);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);

  // Subtle water-tank tint overlay
  if (variant === 'tank') {
    ctx.fillStyle = pal['tank-water'];
    ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);
  }

  // Drafting grid inside sheet
  const stepMm = sheetMm.width >= 110 ? 10 : 10;
  ctx.save();
  ctx.strokeStyle = pal['line-grid'];
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let mm = stepMm; mm < sheetMm.width; mm += stepMm) {
    const gx = sheet.x + (mm / sheetMm.width) * sheet.w;
    ctx.moveTo(gx, sheet.y);
    ctx.lineTo(gx, sheet.y + sheet.h);
  }
  for (let mm = stepMm; mm < sheetMm.height; mm += stepMm) {
    const gy = sheet.y + (mm / sheetMm.height) * sheet.h;
    ctx.moveTo(sheet.x, gy);
    ctx.lineTo(sheet.x + sheet.w, gy);
  }
  ctx.stroke();

  // Outer panel border
  ctx.strokeStyle = pal['line-ruler'];
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sheet.x, sheet.y, sheet.w, sheet.h);

  // Top & left calibrated mm rulers
  ctx.fillStyle = pal['ink-subtle'];
  ctx.strokeStyle = pal['line-ruler'];
  ctx.lineWidth = 1;
  ctx.font = `500 10px ${pal['font-mono']}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const labelEvery = 20;
  for (let mm = 0; mm <= sheetMm.width; mm += stepMm) {
    const tx = sheet.x + (mm / sheetMm.width) * sheet.w;
    const isMajor = mm % labelEvery === 0;
    ctx.beginPath();
    ctx.moveTo(tx, sheet.y);
    ctx.lineTo(tx, sheet.y - (isMajor ? 6 : 3));
    ctx.stroke();
    if (isMajor) {
      ctx.fillText(mm === sheetMm.width ? `${mm} mm` : `${mm}`, tx, sheet.y - 8);
    }
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let mm = 0; mm <= sheetMm.height; mm += stepMm) {
    const ty = sheet.y + (mm / sheetMm.height) * sheet.h;
    const isMajor = mm % labelEvery === 0;
    ctx.beginPath();
    ctx.moveTo(sheet.x, ty);
    ctx.lineTo(sheet.x - (isMajor ? 6 : 3), ty);
    ctx.stroke();
    if (isMajor) {
      ctx.fillText(`${mm}`, sheet.x - 8, ty);
    }
  }
  ctx.restore();
}

/** Layer 4: Pooled potential-flow analogy lines (VISUAL ANALOGY ONLY). */
export function drawFlowLines(ctx, sheet, sheetMm, obstacle, pal, phase = 0, isMobile = false) {
  const count = isMobile ? 16 : 22;
  const segments = 34;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sheet.x + 1, sheet.y + 1, sheet.w - 2, sheet.h - 2);
  ctx.clip();

  const scaleX = sheet.w / sheetMm.width;
  const scaleY = sheet.h / sheetMm.height;
  const hasHole = obstacle && obstacle.kind !== 'solid';
  const rxFlow = hasHole ? Math.max((obstacle.aEff || obstacle.w / 2) * 1.02, 2) : 0;
  const ryFlow = hasHole ? Math.max((obstacle.bEff || obstacle.h / 2) * 1.02, 2) : 0;

  // Flow moves parallel to the primary vertical tensile load axis (top -> bottom)
  for (let i = 0; i < count; i++) {
    const frac = (i + 0.5) / count;
    const baseMmX = frac * sheetMm.width;
    const distFromCenter = hasHole ? Math.abs(baseMmX - obstacle.cxMm) : 999;
    const nearEdge = hasHole && distFromCenter < rxFlow * 1.25;

    ctx.beginPath();
    ctx.strokeStyle = nearEdge ? stressColor(obstacle.kt, pal) : pal['canvas-flow'];
    ctx.globalAlpha = nearEdge ? 0.88 : 0.42;
    ctx.lineWidth = nearEdge ? 1.85 : 1.05;
    if (phase !== 0) {
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -phase * 28;
    }

    for (let s = 0; s <= segments; s++) {
      const mmY = (s / segments) * sheetMm.height;
      let mmX = baseMmX;
      if (hasHole) {
        const dx0 = baseMmX - obstacle.cxMm;
        const dy = mmY - obstacle.cyMm;
        mmX = obstacle.cxMm + potentialFlowY(dy, dx0, rxFlow, ryFlow);
      }
      const px = sheet.x + mmX * scaleX;
      const py = sheet.y + mmY * scaleY;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/** Layer 5: Draw a single punched cutout void with inner bevel & rim highlight. */
export function drawCutoutVoid(ctx, sheet, sheetMm, cutout, pal, opts = {}) {
  const scaleX = sheet.w / sheetMm.width;
  const scaleY = sheet.h / sheetMm.height;
  const cx = sheet.x + cutout.cxMm * scaleX;
  const cy = sheet.y + cutout.cyMm * scaleY;
  const w = cutout.w * scaleX;
  const h = cutout.h * scaleY;
  const r = cutout.kind === 'circle' ? w / 2 : cutout.r * Math.min(scaleX, scaleY);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((cutout.angle * Math.PI) / 180);

  if (cutout.kind === 'circle') {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (cutout.kind === 'oval') {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else {
    traceRoundedRect(ctx, w, h, r);
  }

  ctx.fillStyle = pal['canvas-void'];
  ctx.fill();

  // Inner machined bevel shadow
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = pal['canvas-bevel'];
  ctx.stroke();

  // Crisp active rim stroke colored by stress band
  ctx.lineWidth = opts.selected ? 2.2 : 1.4;
  ctx.strokeStyle = opts.rimColor || pal['ink'];
  ctx.stroke();

  ctx.restore();
}

/** Layer 7: Edge load arrows indicating uniaxial (1:0) vs cylinder (2:1). */
export function drawLoadArrows(ctx, sheet, loadMode, pal) {
  const drawArrow = (x1, y1, x2, y2, head = 5.5) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(angle - 0.5), y2 - head * Math.sin(angle - 0.5));
    ctx.lineTo(x2 - head * Math.cos(angle + 0.5), y2 - head * Math.sin(angle + 0.5));
    ctx.closePath();
    ctx.fill();
  };

  ctx.save();
  ctx.strokeStyle = pal['canvas-arrow'];
  ctx.fillStyle = pal['canvas-arrow'];
  ctx.lineWidth = 1.6;

  // Primary vertical tensile load (top and bottom edges)
  const xs = [0.22, 0.5, 0.78];
  for (const frac of xs) {
    const ax = sheet.x + sheet.w * frac;
    drawArrow(ax, sheet.y + sheet.h + 4, ax, sheet.y + sheet.h + 20);
  }
  // Small legend label at bottom right
  ctx.font = `600 10px ${pal['font-mono']}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    loadMode === 'cylinder' ? 'hoop 2x' : 'pull 1x',
    sheet.x + sheet.w,
    sheet.y + sheet.h + 22
  );

  // Secondary horizontal axial load (only in 2:1 cylinder mode)
  if (loadMode === 'cylinder') {
    const ys = [0.3, 0.7];
    ctx.globalAlpha = 0.72;
    for (const frac of ys) {
      const ay = sheet.y + sheet.h * frac;
      drawArrow(sheet.x + sheet.w + 4, ay, sheet.x + sheet.w + 17, ay, 4.5);
    }
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(sheet.x + sheet.w + 22, sheet.y + sheet.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('axial 1x', 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/** Layer 8: Caliper dimension overlays for [a], [b], or [rho]. */
export function drawCalipers(ctx, sheet, sheetMm, cutout, activeVar, pal) {
  if (!cutout || cutout.kind === 'solid') return;
  const scaleX = sheet.w / sheetMm.width;
  const scaleY = sheet.h / sheetMm.height;
  const cx = sheet.x + cutout.cxMm * scaleX;
  const cy = sheet.y + cutout.cyMm * scaleY;
  const hw = (cutout.w / 2) * scaleX;
  const hh = (cutout.h / 2) * scaleY;

  ctx.save();
  ctx.font = `600 10.5px ${pal['font-mono']}`;

  const drawDimLine = (x1, y1, x2, y2, label, highlight) => {
    ctx.strokeStyle = highlight ? pal['accent-cobalt'] : pal['ink-subtle'];
    ctx.fillStyle = highlight ? pal['accent-cobalt'] : pal['ink-subtle'];
    ctx.lineWidth = highlight ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // End ticks
    const isHoriz = Math.abs(y2 - y1) < 2;
    ctx.beginPath();
    if (isHoriz) {
      ctx.moveTo(x1, y1 - 4);
      ctx.lineTo(x1, y1 + 4);
      ctx.moveTo(x2, y2 - 4);
      ctx.lineTo(x2, y2 + 4);
    } else {
      ctx.moveTo(x1 - 4, y1);
      ctx.lineTo(x1 + 4, y1);
      ctx.moveTo(x2 - 4, y2);
      ctx.lineTo(x2 + 4, y2);
    }
    ctx.stroke();

    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const padX = 5;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = pal['surface-card'];
    ctx.fillRect(mx - tw / 2 - padX, my - 8, tw + padX * 2, 16);
    ctx.fillStyle = highlight ? pal['accent-cobalt'] : pal['ink'];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my + 0.5);
  };

  if (activeVar === 'a' || activeVar === null) {
    // Draw semi-axis a on the left side opposite the right-edge MAX crosshair pin
    // so small circles (e.g. 20 mm) never crowd the crosshair ring.
    const aLabel = `a=${(cutout.aEff ?? cutout.w / 2).toFixed(1)}`;
    const aSpan = hw;
    drawDimLine(cx - aSpan, cy, cx, cy, aLabel, activeVar === 'a');
  }
  if (activeVar === 'b' || activeVar === null) {
    const labelY = cy - hh - 10;
    if (activeVar === 'b') {
      drawDimLine(cx, cy, cx, cy - hh, `b=${(cutout.bEff ?? cutout.h / 2).toFixed(1)}`, true);
    } else {
      ctx.fillStyle = pal['ink-subtle'];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${cutout.w.toFixed(0)} × ${cutout.h.toFixed(0)} mm`, cx, Math.max(sheet.y + 14, labelY));
    }
  }
  if (activeVar === 'rho' || cutout.kind === 'rounded') {
    const rMm = cutout.rhoMm ?? cutout.r;
    const rx = cx + hw * 0.72;
    const ry = cy - hh * 0.72;
    if (activeVar === 'rho') {
      ctx.strokeStyle = pal['accent-cobalt'];
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rx, ry, clamp(rMm * Math.min(scaleX, scaleY) * 0.45, 7, 24), -Math.PI / 2, 0.3);
      ctx.stroke();
      ctx.fillStyle = pal['accent-cobalt'];
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`ρ=${rMm.toFixed(1)} mm`, rx + 10, ry - 8);
    }
  }
  ctx.restore();
}

/** Layer 9: Peak-stress MAX crosshair locator pin with mono readout pill. */
export function drawMaxPin(ctx, x, y, kt, pal, sheet) {
  const color = stressColor(kt, pal);
  const label = `MAX ${kt.toFixed(2)}×`;
  ctx.save();

  // Crosshair circle
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 11, y);
  ctx.lineTo(x + 11, y);
  ctx.moveTo(x, y - 11);
  ctx.lineTo(x, y + 11);
  ctx.stroke();

  // Pill positioned away from edge clipping
  ctx.font = `700 10.5px ${pal['font-mono']}`;
  const tw = ctx.measureText(label).width;
  const pillW = tw + 12;
  const pillH = 19;
  const placeLeft = x + pillW + 18 > sheet.x + sheet.w;
  const px = placeLeft ? x - pillW - 12 : x + 12;
  const py = clamp(y - pillH / 2, sheet.y + 4, sheet.y + sheet.h - pillH - 4);

  ctx.fillStyle = pal['surface-card'];
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
  ctx.restore();
}
