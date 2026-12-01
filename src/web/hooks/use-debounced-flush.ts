import { useEffect, useId, useRef, useSyncExternalStore } from "react";

/** How long an editor waits after the last keystroke before it puts its edits into the CV */
export const EDIT_FLUSH_DELAY_MS = 500;

/** The editors that hold typed text that is not in the vault yet, by id */
const pending = new Map<string, () => void>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Puts the typed text of every editor into the vault right now (leaving the page, Ctrl/Cmd+S) */
export function flushPendingEdits(): void {
  [...pending.values()].forEach((flush) => flush());
}

/** True while some editor holds typed text that is not in the vault yet */
export function usePendingEdits(): boolean {
  return useSyncExternalStore(subscribe, () => pending.size > 0);
}

/**
 * Autosave for an editor that keeps edits in a local draft while the user types: `flush` runs
 * once typing has paused for `delayMs`, and also when the editor goes away (another item, another
 * page) or the page is left (`flushPendingEdits`), so no edit is lost. `flush` is only called
 * while `isDirty` is true.
 */
export function useDebouncedFlush(
  isDirty: boolean,
  flush: () => void,
  delayMs: number = EDIT_FLUSH_DELAY_MS
): void {
  const id = useId();
  // The latest values, so the timer and the unmount cleanup never act on stale ones
  const latest = useRef({ isDirty, flush });
  latest.current = { isDirty, flush };

  useEffect(() => {
    if (!isDirty) {
      return undefined;
    }
    pending.set(id, () => latest.current.flush());
    notify();
    // Restarts on every change of `flush` too (it changes with each edit), which is the debounce
    const timer = setTimeout(() => latest.current.flush(), delayMs);
    return () => {
      clearTimeout(timer);
      pending.delete(id);
      notify();
    };
  }, [id, isDirty, flush, delayMs]);

  useEffect(
    () => () => {
      if (latest.current.isDirty) {
        latest.current.flush();
      }
    },
    []
  );
}
