import { useEffect } from "react";
import { useHasUnsavedChanges, useSaveActions } from "@hooks/use-persistence";
import { useAppSelector } from "@store/store-helper";

/** How long the CV waits after the last change before it is written to disk */
const AUTOSAVE_DELAY_MS = 1500;

/**
 * Saves the CV by itself once changes have stopped for a moment, so the user never has to press
 * Save. It waits while the server is not ready or a save is running, and after a failed save it
 * stops trying (the chip says so, and the Save button or Ctrl/Cmd+S tries again) so a broken
 * server is not hit over and over.
 */
export function useAutosave(delayMs: number = AUTOSAVE_DELAY_MS): void {
  const { save } = useSaveActions();
  const hasUnsavedChanges = useHasUnsavedChanges();
  const { status, isSaving, saveError } = useAppSelector((s) => s.persistence);
  // Any edit restarts the wait, so a save happens after typing stops, not in the middle of it
  const vault = useAppSelector((s) => s.vault);
  const metaData = useAppSelector((s) => s.cvData.metaData);
  const style = useAppSelector((s) => s.cvData.style);
  const jobsState = useAppSelector((s) => s.jobs);

  useEffect(() => {
    if (status !== "ready" || !hasUnsavedChanges || isSaving || saveError) {
      return undefined;
    }
    const timer = setTimeout(save, delayMs);
    return () => clearTimeout(timer);
    // `save` is rebuilt on every render and only reads the store, so it is left out on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    status,
    hasUnsavedChanges,
    isSaving,
    saveError,
    vault,
    metaData,
    style,
    jobsState,
    delayMs,
  ]);
}
