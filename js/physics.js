/**
 * Pure engineering math for Never Square (zero DOM dependencies).
 * Distinguishes exact analytical solutions (Kirsch 1898, Inglis 1913)
 * from simplified educational approximations used in visuals and games.
 */

export const STUDIO_SHEET_MM = { width: 120, height: 80 };
export const MAX_FATIGUE_CYCLES = 20000;
export const RUPTURE_CRACK_MM = 32;
export const GALYU_TANK_REF_CYCLES = 1830;

/** Clamp numeric value to [min, max]. */
export function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

/** Linear interpolation. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Load ratio lambda = sigma_axial / sigma_hoop (primary load is vertical). */
export function getLambda(loadMode) {
  if (loadMode === 'equal') return 1.0;
  if (loadMode === 'cylinder') return 0.5;
  return 0.0;
}

/** Exact Inglis (1913) uniaxial elliptical-hole concentration factor. */
export function inglisKt(a, b) {
  if (a <= 0 || b <= 0) return 1.0;
  return 1 + 2 * (a / b);
}

/**
 * Exact Kirsch (1898) / Inglis (1913) biaxial superposition.
 * Primary tensile load sigma acts along b (vertical); lambda*sigma acts along a (horizontal).
 */
export function biaxialKt(a, b, lambda = 0) {
  if (a <= 0 || b <= 0) {
    return { kt: 1.0, sigmaSide: 1.0, sigmaTop: lambda, peakLocation: 'uniform' };
  }
  const sigmaSide = 1 + 2 * (a / b) - lambda;
  const sigmaTop = lambda * (1 + 2 * (b / a)) - 1;
  const absSide = Math.abs(sigmaSide);
  const absTop = Math.abs(sigmaTop);
  const peakLocation =
    Math.abs(absSide - absTop) < 0.02 ? 'uniform' : absSide >= absTop ? 'side' : 'top';
  return {
    kt: Math.max(absSide, absTop),
    sigmaSide,
    sigmaTop,
    peakLocation,
  };
}

/** Effective projected semi-axes when rotating an ellipse by angleDeg. */
export function projectedAxes(widthMm, heightMm, angleDeg) {
  const rx = Math.max(widthMm / 2, 0.25);
  const ry = Math.max(heightMm / 2, 0.25);
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    aEff: Math.hypot(rx * c, ry * s),
    bEff: Math.hypot(rx * s, ry * c),
    rx,
    ry,
  };
}

/**
 * Compute Kt for any Never Square cutout.
 * Returns { kt, sigmaSide, sigmaTop, peakLocation, aEff, bEff, rhoMm, model }.
 */
export function computeCutoutKt({
  kind = 'rounded',
  widthMm = 48,
  heightMm = 48,
  radiusMm = 2,
  angleDeg = 0,
  loadMode = 'uniaxial',
}) {
  if (kind === 'solid') {
    return {
      kt: 1.0,
      sigmaSide: 1.0,
      sigmaTop: getLambda(loadMode),
      peakLocation: 'uniform',
      aEff: 0,
      bEff: 0,
      rhoMm: Infinity,
      model: 'analytical',
    };
  }

  const lambda = getLambda(loadMode);
  const { aEff, bEff } = projectedAxes(widthMm, heightMm, angleDeg);
  const maxR = Math.min(widthMm, heightMm) / 2;
  const isAxisAligned = Math.abs(angleDeg % 90) < 0.05;

  if (kind === 'circle') {
    const r = widthMm / 2;
    const res = biaxialKt(r, r, lambda);
    return {
      ...res,
      aEff: r,
      bEff: r,
      rhoMm: r,
      model: 'analytical',
    };
  }

  if (kind === 'oval') {
    const res = biaxialKt(aEff, bEff, lambda);
    const rhoMm = (bEff * bEff) / Math.max(aEff, 0.1);
    return {
      ...res,
      aEff,
      bEff,
      rhoMm,
      model: isAxisAligned ? 'analytical' : 'simplified',
    };
  }

  if (kind === 'slit') {
    const rhoMm = clamp(radiusMm, 0.18, Math.max(maxR, 0.25));
    const ktBase = 1 + 2 * Math.sqrt(aEff / rhoMm);
    const adj = biaxialKt(aEff, Math.max(bEff, rhoMm), lambda);
    const kt = Math.max(ktBase - lambda * 0.5, adj.kt, 1.0);
    return {
      kt,
      sigmaSide: kt,
      sigmaTop: adj.sigmaTop,
      peakLocation: 'side',
      aEff,
      bEff,
      rhoMm,
      model: 'simplified',
    };
  }

  // Rounded rectangle: smooth blend from sharp-corner Inglis estimate to exact ellipse
  const rClamped = clamp(radiusMm, 0.4, maxR);
  const ellipseRes = biaxialKt(aEff, bEff, lambda);
  const blendT = Math.pow(clamp(rClamped / Math.max(maxR, 0.1), 0, 1), 0.85);
  const ktCornerUniaxial = 1 + 0.65 * 2 * Math.sqrt(aEff / rClamped);
  const ktCorner = Math.max(1.0, ktCornerUniaxial - lambda * 0.6);
  const kt = ellipseRes.kt + (1 - blendT) * Math.max(0, ktCorner - ellipseRes.kt);
  const isFullRound = Math.abs(rClamped - maxR) < 0.08;
  const rhoMm = isFullRound ? (bEff * bEff) / Math.max(aEff, 0.1) : rClamped;

  return {
    kt,
    sigmaSide: Math.max(ellipseRes.sigmaSide, kt),
    sigmaTop: ellipseRes.sigmaTop,
    peakLocation: isFullRound ? ellipseRes.peakLocation : 'corner',
    aEff,
    bEff,
    rhoMm,
    model: isFullRound && isAxisAligned ? 'analytical' : 'simplified',
  };
}

/** Colorblind-aware stress band metadata (never color alone). */
export function getStressBand(kt) {
  if (kt <= 2.2) return { key: 'safe', label: 'Low', symbol: 'circle' };
  if (kt <= 3.5) return { key: 'warn', label: 'Moderate', symbol: 'diamond' };
  if (kt <= 5.5) return { key: 'high', label: 'High', symbol: 'triangle' };
  return { key: 'crit', label: 'Critical', symbol: 'cross' };
}

/** Effective outer radius (mm) used for cutout gap checks. */
export function cutoutEnvelopeRadius(cutout) {
  const { aEff, bEff } = projectedAxes(cutout.w, cutout.h, cutout.angle);
  return Math.max(aEff, bEff);
}

/**
 * Multi-cutout analysis for the Mini Engineering Studio (120 x 80 mm panel).
 * Uses simplified spacing multiplier when edge gap g < 2 * max(Ri, Rj).
 */
export function computeStudioMetrics(cutouts, loadMode = 'cylinder') {
  if (!cutouts.length) {
    return {
      panelKt: 1.0,
      peakCutoutId: null,
      perCutout: [],
      closestPair: null,
      hasOverlap: false,
      hasTooClose: false,
      maxMultiplier: 1.0,
    };
  }

  const perCutout = cutouts.map((c) => {
    const res = computeCutoutKt({
      kind: c.kind === 'circle' ? 'circle' : c.kind === 'slit' ? 'slit' : 'rounded',
      widthMm: c.w,
      heightMm: c.h,
      radiusMm: c.kind === 'circle' ? c.w / 2 : c.r,
      angleDeg: c.angle,
      loadMode,
    });
    return {
      id: c.id,
      cx: c.x * STUDIO_SHEET_MM.width,
      cy: c.y * STUDIO_SHEET_MM.height,
      ...res,
      effectiveRadius: cutoutEnvelopeRadius(c),
      multipliedKt: res.kt,
      multiplier: 1.0,
    };
  });

  let closestPair = null;
  let hasOverlap = false;
  let hasTooClose = false;
  let maxMultiplier = 1.0;

  for (let i = 0; i < perCutout.length; i++) {
    for (let j = i + 1; j < perCutout.length; j++) {
      const A = perCutout[i];
      const B = perCutout[j];
      const dx = B.cx - A.cx;
      const dy = B.cy - A.cy;
      const dist = Math.hypot(dx, dy);
      const rA = directedRadius(cutouts[i], dx, dy);
      const rB = directedRadius(cutouts[j], -dx, -dy);
      const gapMm = dist - (rA + rB);
      const rMax = Math.max(A.effectiveRadius, B.effectiveRadius);
      const threshold = 2 * rMax;

      if (gapMm <= 0.2) hasOverlap = true;
      if (gapMm < 8.0) hasTooClose = true;

      let pairMult = 1.0;
      if (gapMm < threshold) {
        const ratio = clamp(1 - Math.max(gapMm, 2) / Math.max(threshold, 1), 0, 1);
        pairMult = 1 + 0.55 * ratio * ratio;
      }

      if (pairMult > A.multiplier) A.multiplier = pairMult;
      if (pairMult > B.multiplier) B.multiplier = pairMult;
      if (pairMult > maxMultiplier) maxMultiplier = pairMult;

      if (!closestPair || gapMm < closestPair.gapMm) {
        closestPair = {
          idA: A.id,
          idB: B.id,
          gapMm,
          pairMult,
          x1: A.cx + (dist > 0.01 ? (dx / dist) * rA : 0),
          y1: A.cy + (dist > 0.01 ? (dy / dist) * rA : 0),
          x2: B.cx - (dist > 0.01 ? (dx / dist) * rB : 0),
          y2: B.cy - (dist > 0.01 ? (dy / dist) * rB : 0),
        };
      }
    }
  }

  let panelKt = 1.0;
  let peakCutoutId = perCutout[0].id;
  for (const item of perCutout) {
    item.multipliedKt = item.kt * item.multiplier;
    if (item.multipliedKt >= panelKt) {
      panelKt = item.multipliedKt;
      peakCutoutId = item.id;
    }
  }

  return {
    panelKt,
    peakCutoutId,
    perCutout,
    closestPair,
    hasOverlap,
    hasTooClose,
    maxMultiplier,
  };
}

/** Approximate cutout radius toward vector (dx, dy) in sheet mm. */
function directedRadius(c, dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return Math.min(c.w, c.h) / 2;
  const worldAngle = Math.atan2(dy, dx);
  const localAngle = worldAngle - (c.angle * Math.PI) / 180;
  const rx = Math.max(c.w / 2, 1);
  const ry = Math.max(c.h / 2, 1);
  const cosL = Math.cos(localAngle);
  const sinL = Math.sin(localAngle);
  // Ellipse polar radius smoothly approximates rounded cutouts for gap bracing
  return (rx * ry) / Math.hypot(ry * cosL, rx * sinL);
}

/**
 * Educational Paris-law-inspired fatigue progression for Chapter 04.
 * Calibrated so sharp 2 mm (Kt ~ 4.7-5.2) ruptures near ~1,800-2,000 simulated
 * cycles while a tall 40 mm oval (Kt = 1.5) stays near zero past 20,000 cycles.
 * Strictly a simplified educational model, separate from G-ALYU history.
 */
export function advanceTankCrack(crackLenMm, ktBase, deltaN) {
  if (crackLenMm >= RUPTURE_CRACK_MM) return RUPTURE_CRACK_MM;
  const subSteps = 20;
  const stepN = deltaN / subSteps;
  // Paris-law-inspired exponent (3.8) separates sharp vs oval lifetimes clearly
  const kEdu = 0.000024;
  let a = crackLenMm;
  for (let i = 0; i < subSteps; i++) {
    const drive = ktBase * (1 + a / 48);
    const da = kEdu * Math.pow(Math.max(drive, 0.5), 3.8) * stepN;
    a = Math.min(RUPTURE_CRACK_MM, a + da);
    if (a >= RUPTURE_CRACK_MM) break;
  }
  return a;
}

/** Compute effective peak Kt for the water-tank rig as crack grows. */
export function tankInstantKt(baseKt, crackLenMm) {
  if (crackLenMm >= RUPTURE_CRACK_MM) return baseKt * 4.5;
  return baseKt * (1 + crackLenMm / 24);
}

/** Exact Inglis crack-tip stress concentration factor for Chapter 06. */
export function computeStopHoleKt(crackLenMm, tipRadiusMm) {
  return 1 + 2 * Math.sqrt(Math.max(crackLenMm, 0.1) / Math.max(tipRadiusMm, 0.05));
}

/** Simplified thin tear-film threshold (% pull force required to initiate tear). */
export function computeTearThresholdPercent(radiusMm, kind = 'notch') {
  if (kind === 'flat') return 100;
  const r = clamp(radiusMm, 0.08, 12);
  if (kind === 'notch') {
    const factor = clamp(2.4 + 5.1 * Math.pow(0.1 / r, 0.45), 1.6, 7.52);
    return clamp(100 / factor, 10.5, 65);
  }
  // Studio foil mode: sharp slits tear below 15%, blunt holes resist tearing
  if (kind === 'slit') {
    const factor = clamp(1 + 2 * Math.sqrt(18 / r) * 0.42, 1.4, 8.2);
    return clamp(100 / factor, 10.0, 72);
  }
  return clamp(22 + r * 3.8, 22, 92);
}

/**
 * Monotone, loop-free detour deflection around an ellipse of semi-axes (rx, ry).
 * Flow runs vertically along y; returns deflected horizontal offset dx from center.
 * VISUAL ANALOGY ONLY (never crosses neighboring lines or enters the cutout).
 */
export function potentialFlowY(dy, dx0, rx, ry = rx) {
  const safeRx = Math.max(rx, 0.5);
  const safeRy = Math.max(ry, 0.5);
  const xn0 = dx0 / safeRx;
  const yn = dy / safeRy;
  const sign = xn0 >= 0 ? 1 : -1;
  // Smooth falloff keeps lines outside the unit ellipse at every height yn
  const push = 1.08 / (1 + 1.08 * yn * yn);
  const xn = sign * Math.sqrt(xn0 * xn0 + push);
  return xn * safeRx;
}
