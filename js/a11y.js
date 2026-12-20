/**
 * Accessibility helpers: polite live-region announcements & global keyboard shortcuts.
 */

let liveEl = null;
let lastAnnouncement = '';
let lastTime = 0;

export function initLiveRegion() {
  liveEl = document.getElementById('sr-announcer');
}

export function announce(message) {
  if (!liveEl) return;
  const now = performance.now();
  if (message === lastAnnouncement && now - lastTime < 900) return;
  lastAnnouncement = message;
  lastTime = now;
  liveEl.textContent = '';
  requestAnimationFrame(() => {
    if (liveEl) liveEl.textContent = message;
  });
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function bindShortcuts(handlers) {
  document.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
      handlers.onEscape?.();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      if (isTypingTarget(e.target) && e.target.type === 'text') return;
      e.preventDefault();
      if (e.shiftKey) {
        handlers.onRedo?.();
      } else {
        handlers.onUndo?.();
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;

    if (key === 's') {
      e.preventDefault();
      handlers.onToggleScience?.();
    } else if (key === 'm') {
      e.preventDefault();
      handlers.onToggleSound?.();
    } else if (key === 'r') {
      e.preventDefault();
      handlers.onResetActive?.();
    } else if (key === '1' || key === '2' || key === '3') {
      handlers.onToolKey?.(Number(key));
    }
  });
}
