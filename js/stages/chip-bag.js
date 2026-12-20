/**
 * Chapter 05: Intentional fracture duel (Flat sealed foil rim vs V-notch).
 */

import { state } from '../state.js';
import { computeTearThresholdPercent } from '../physics.js';
import { sfx } from '../audio.js';
import { announce } from '../a11y.js';

const COUSIN_NOTES = {
  snack: 'Drag past 13.3% to start the notched tear.',
  stamp: 'Perforations remove material bridges so sheets part cleanly along one line.',
  tape: 'Dispenser teeth punch tiny starter nicks right before the film stretches.',
};

export function initChipBag() {
  const slider = document.getElementById('bag-pull-slider');
  const pullVal = document.getElementById('bag-pull-val');
  const resetBtn = document.getElementById('bag-reset-btn');
  const flatStatus = document.getElementById('bag-flat-status');
  const notchStatus = document.getElementById('bag-notch-status');
  const noteReadout = document.getElementById('bag-note-readout');
  const cousinBtns = document.querySelectorAll('[data-cousin]');

  const flatLeft = document.getElementById('flat-left-half');
  const flatRight = document.getElementById('flat-right-half');
  const flatSeam = document.getElementById('flat-seam');
  const notchLeft = document.getElementById('notch-left-half');
  const notchRight = document.getElementById('notch-right-half');
  const notchRing = document.getElementById('notch-stress-ring');
  const notchTearPath = document.getElementById('notch-tear-path');

  const threshold = computeTearThresholdPercent(0.1, 'notch'); // ~13.3%

  function render() {
    const p = state.chipBag.pullPercent;
    if (slider) slider.value = String(p);
    if (pullVal) pullVal.textContent = `${p}%`;

    // Flat wrapper barely stretches until near 100%
    const flatShift = (p / 100) * 5.5;
    const flatTorn = p >= 99;
    const flatSep = flatTorn ? 16 : flatShift;
    flatLeft?.setAttribute('transform', `translate(${(-flatSep).toFixed(1)}, 0)`);
    flatRight?.setAttribute('transform', `translate(${flatSep.toFixed(1)}, 0)`);
    if (flatSeam) flatSeam.setAttribute('opacity', flatTorn ? '0.2' : '0.9');
    if (flatStatus) {
      flatStatus.textContent = flatTorn ? 'Torn (near max pull)' : p > 50 ? 'Straining hard' : 'Resisting';
    }

    // Notched wrapper concentrates stress and tears smoothly past ~13.3%
    const tornNow = p >= threshold;
    if (tornNow && !state.chipBag.tornNotched) {
      state.chipBag.tornNotched = true;
      sfx.rip();
      announce(`V-notch wrapper started tearing at ${threshold.toFixed(1)} percent force.`);
    }
    const tearProgress = tornNow ? Math.min(1, (p - threshold) / 48) : 0;
    const notchSep = 2 + tearProgress * 22 + (p / 100) * 3;
    notchLeft?.setAttribute('transform', `translate(${(-notchSep).toFixed(1)}, 0) rotate(${(-tearProgress * 3.5).toFixed(1)} 190 178)`);
    notchRight?.setAttribute('transform', `translate(${notchSep.toFixed(1)}, 0) rotate(${(tearProgress * 3.5).toFixed(1)} 190 178)`);

    if (notchRing) {
      const r = 8 + Math.min(p, 35) * 0.35;
      notchRing.setAttribute('r', r.toFixed(1));
      notchRing.setAttribute('opacity', p === 0 ? '0.2' : tornNow ? '0.15' : '0.95');
    }
    if (notchTearPath) {
      const offset = 120 * (1 - tearProgress);
      notchTearPath.setAttribute('stroke-dashoffset', offset.toFixed(1));
    }
    if (notchStatus) {
      notchStatus.textContent = tornNow ? (tearProgress >= 0.98 ? 'Split open' : 'Tearing cleanly') : 'Ready';
    }

    cousinBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.cousin === state.chipBag.activeCousin));
    });
    if (noteReadout) {
      noteReadout.textContent = COUSIN_NOTES[state.chipBag.activeCousin] || COUSIN_NOTES.snack;
    }
  }

  function reset() {
    state.chipBag.pullPercent = 0;
    state.chipBag.tornNotched = false;
    state.chipBag.tornFlat = false;
    render();
  }

  slider?.addEventListener('input', () => {
    state.chipBag.pullPercent = Number(slider.value);
    if (state.chipBag.pullPercent < threshold) {
      state.chipBag.tornNotched = false;
    }
    sfx.tick();
    render();
  });

  resetBtn?.addEventListener('click', () => {
    sfx.click();
    reset();
  });

  cousinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chipBag.activeCousin = btn.dataset.cousin;
      sfx.click();
      render();
    });
  });

  render();
  return { reset };
}
