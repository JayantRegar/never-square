/**
 * Persistent chapter indicator, desktop dot links, and mobile dropdown sheet.
 */

import { CHAPTERS, state, notify } from '../state.js';

export function initNav() {
  const mobileBtn = document.getElementById('mobile-chapter-btn');
  const mobileLabel = document.getElementById('mobile-chapter-label');
  const sheet = document.getElementById('mobile-sheet');
  const backdrop = document.getElementById('mobile-sheet-backdrop');
  const links = document.querySelectorAll('[data-chapter-link]');

  function closeSheet() {
    state.mobileMenuOpen = false;
    mobileBtn?.setAttribute('aria-expanded', 'false');
    if (sheet) sheet.hidden = true;
    if (backdrop) backdrop.hidden = true;
  }

  function openSheet() {
    state.mobileMenuOpen = true;
    mobileBtn?.setAttribute('aria-expanded', 'true');
    if (sheet) sheet.hidden = false;
    if (backdrop) backdrop.hidden = false;
  }

  mobileBtn?.addEventListener('click', () => {
    if (state.mobileMenuOpen) closeSheet();
    else openSheet();
  });

  backdrop?.addEventListener('click', closeSheet);

  links.forEach((link) => {
    link.addEventListener('click', () => {
      const ch = Number(link.dataset.chapterLink);
      if (ch) {
        state.activeChapter = ch;
        updateNavUI(ch);
        notify('chapter');
      }
      closeSheet();
    });
  });

  function updateNavUI(chapterId) {
    const info = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
    if (mobileLabel) {
      mobileLabel.textContent = `${info.num} / 07`;
    }
    links.forEach((el) => {
      const isCurrent = Number(el.dataset.chapterLink) === chapterId;
      if (isCurrent) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    document.querySelectorAll('.story-chapter').forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.chapter) === chapterId);
    });
  }

  updateNavUI(state.activeChapter);

  return {
    update: updateNavUI,
    closeMenu: closeSheet,
  };
}
