/**
 * Slide-over "Learn the Science" drawer with Equations, Assumptions, and References tabs.
 */

import { state, notify } from '../state.js';

export function initScienceDrawer() {
  const drawer = document.getElementById('science-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  const openBtn = document.getElementById('open-science-btn');
  const closeBtn = document.getElementById('close-science-btn');
  const tabs = Array.from(document.querySelectorAll('[data-drawer-tab]'));
  const panels = {
    equations: document.getElementById('panel-equations'),
    assumptions: document.getElementById('panel-assumptions'),
    refs: document.getElementById('panel-refs'),
  };

  let lastTrigger = null;

  function setTab(tabKey) {
    const key = panels[tabKey] ? tabKey : 'equations';
    state.drawerTab = key;
    tabs.forEach((tab) => {
      const selected = tab.dataset.drawerTab === key;
      tab.setAttribute('aria-selected', String(selected));
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    });
    Object.entries(panels).forEach(([k, panel]) => {
      if (panel) panel.hidden = k !== key;
    });
  }

  function open(tabKey, triggerEl) {
    if (tabKey) setTab(tabKey);
    lastTrigger = triggerEl || document.activeElement;
    state.drawerOpen = true;
    if (drawer) drawer.hidden = false;
    requestAnimationFrame(() => {
      drawer?.classList.add('is-open');
      backdrop?.classList.add('is-open');
      closeBtn?.focus({ preventScroll: true });
    });
    notify('drawer');
  }

  function close() {
    if (!state.drawerOpen) return;
    state.drawerOpen = false;
    drawer?.classList.remove('is-open');
    backdrop?.classList.remove('is-open');
    setTimeout(() => {
      if (!state.drawerOpen && drawer) drawer.hidden = true;
    }, 320);
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus({ preventScroll: true });
    }
    notify('drawer');
  }

  openBtn?.addEventListener('click', () => open(state.drawerTab, openBtn));
  closeBtn?.addEventListener('click', close);
  backdrop?.addEventListener('click', close);

  document.querySelectorAll('[data-open-science]').forEach((btn) => {
    btn.addEventListener('click', () => open(btn.dataset.openScience, btn));
  });

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => setTab(tab.dataset.drawerTab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = tabs[(idx + dir + tabs.length) % tabs.length];
        setTab(next.dataset.drawerTab);
        next.focus();
      }
    });
  });

  setTab(state.drawerTab);

  return {
    open,
    close,
    toggle: () => (state.drawerOpen ? close() : open(state.drawerTab)),
    setTab,
  };
}
