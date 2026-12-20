/**
 * Central state store for Never Square with simple subscribe/notify updates.
 */

import { createHistory } from './history.js';
import { computeCutoutKt } from './physics.js';

export const CHAPTERS = [
  { id: 1, num: '01', slug: 'chapter-1', title: 'The question' },
  { id: 2, num: '02', slug: 'chapter-2', title: 'The detour' },
  { id: 3, num: '03', slug: 'chapter-3', title: 'Corners and orientation' },
  { id: 4, num: '04', slug: 'chapter-4', title: '1954 water-tank lab' },
  { id: 5, num: '05', slug: 'chapter-5', title: 'Intentional fracture' },
  { id: 6, num: '06', slug: 'chapter-6', title: 'Blunt the crack tip' },
  { id: 7, num: '07', slug: 'chapter-7', title: 'Mini studio' },
];

export const INITIAL_TANK_SHARP_KT = computeCutoutKt({
  kind: 'rounded',
  widthMm: 44,
  heightMm: 44,
  radiusMm: 2,
  angleDeg: 0,
  loadMode: 'cylinder',
}).kt;

export const INITIAL_TANK_OVAL_KT = computeCutoutKt({
  kind: 'oval',
  widthMm: 20,
  heightMm: 40,
  radiusMm: 10,
  angleDeg: 0,
  loadMode: 'cylinder',
}).kt;

export function makeInitialTankState(preset = 'sharp') {
  const kt = preset === 'oval' ? INITIAL_TANK_OVAL_KT : INITIAL_TANK_SHARP_KT;
  return {
    preset,
    cycles: 0,
    running: false,
    scrubIndex: null,
    snapshots: [{ cycles: 0, crackLenMm: 0, peakKt: kt, status: 'intact' }],
  };
}

export const INITIAL_STUDIO_CUTOUTS = [
  { id: 1, kind: 'oval', w: 20, h: 40, r: 10, angle: 0, x: 0.5, y: 0.5 },
];

export function createInitialState() {
  return {
    activeChapter: 1,
    themeMode: 'vellum',
    drawerOpen: false,
    drawerTab: 'equations',
    mobileMenuOpen: false,
    soundEnabled: false,
    flowPaused: false,
    reducedMotion:
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,

    // Chapters 01-03 shared rig
    lab: {
      shape: 'rounded', // 'solid' | 'circle' | 'rounded' | 'oval'
      widthMm: 48,
      heightMm: 48,
      radiusMm: 2,
      angleDeg: 0,
      loadMode: 'uniaxial', // 'uniaxial' | 'cylinder'
      showLines: true,
      showHeat: true,
      activeVar: null, // null | 'a' | 'b' | 'rho'
    },

    // Chapter 02 independent diameter control when viewing circle detour
    detour: {
      mode: 'circle', // 'solid' | 'circle'
      diameterMm: 36,
    },

    // Chapter 04 Water-Tank Lab
    tank: makeInitialTankState('sharp'),

    // Chapter 05 Chip-Bag Duel
    chipBag: {
      pullPercent: 0,
      tornNotched: false,
      tornFlat: false,
      activeCousin: 'snack',
    },

    // Chapter 06 Blunt the Crack Tip
    stopHole: {
      tool: 'drill', // 'paint' | 'clamp' | 'drill'
      applied: null,
      crackLenMm: 32,
      tipRadiusMm: 0.08,
      pressureChecks: 0,
      outcome: 'ready', // 'ready' | 'failed' | 'slowing' | 'blunted'
    },

    // Chapter 07 Mini Engineering Studio
    studio: {
      mode: 'aluminum', // 'aluminum' | 'foil'
      loadMode: 'cylinder', // 'uniaxial' | 'cylinder'
      snapEnabled: true,
      selectedId: 1,
      nextId: 2,
      foilPullPercent: 0,
      activeSnapGuides: [],
      cutouts: INITIAL_STUDIO_CUTOUTS.map((c) => ({ ...c })),
      challenges: {
        lowStress: false,
        easyTear: false,
      },
    },
  };
}

export const state = createInitialState();
export const studioHistory = createHistory(30);

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(topic = 'all') {
  for (const fn of listeners) {
    fn(state, topic);
  }
}

export function setTheme(mode) {
  const next = mode === 'tank' ? 'tank' : 'vellum';
  if (state.themeMode === next) return;
  state.themeMode = next;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = next;
  }
  notify('theme');
}
