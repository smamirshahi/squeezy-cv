import { useEffect, useRef } from "react";

/** How long an editor waits after the last keystroke before it puts its edits into the CV */
export const EDIT_FLUSH_DELAY_MS = 500;

/**
 * Autosave for an editor that keeps edits in a local draft while the user types: `flush` runs
 * once typing has paused for `delayMs`, and also when the editor goes away (another item, another
 * page), so no edit is lost. `flush` is only called while `isDirty` is true.
 */
export function useDebouncedFlush(
  isDirty: boolean,
  flush: () => void,
  delayMs: number = EDIT_FLUSH_DELAY_MS
): void {
  // The latest values, so the timer and the unmount cleanup never act on stale ones
  const latest = useRef({ isDirty, flush });
  latest.current = { isDirty, flush };

  useEffect(() => {
    if (!isDirty) {
      return undefined;
    }
    // Restarts on every change of `flush` too (it changes with each edit), which is the debounce
    const timer = setTimeout(() => latest.current.flush(), delayMs);
    return () => clearTimeout(timer);
  }, [isDirty, flush, delayMs]);

  useEffect(
    () => () => {
      if (latest.current.isDirty) {
        latest.current.flush();
      }
    },
    []
  );
}
