/**
 * Lightweight Undo/Redo stack for the Mini Engineering Studio.
 * Stores plain cloned cutout arrays capped at maxEntries snapshots.
 */

export function createHistory(maxEntries = 30) {
  const past = [];
  const future = [];

  const clone = (items) => items.map((item) => ({ ...item }));

  return {
    push(snapshot) {
      past.push(clone(snapshot));
      if (past.length > maxEntries) past.shift();
      future.length = 0;
    },

    undo(current) {
      if (!past.length) return null;
      future.push(clone(current));
      if (future.length > maxEntries) future.shift();
      return clone(past.pop());
    },

    redo(current) {
      if (!future.length) return null;
      past.push(clone(current));
      if (past.length > maxEntries) past.shift();
      return clone(future.pop());
    },

    clear() {
      past.length = 0;
      future.length = 0;
    },

    get canUndo() {
      return past.length > 0;
    },

    get canRedo() {
      return future.length > 0;
    },

    get counts() {
      return { undo: past.length, redo: future.length };
    },
  };
}
