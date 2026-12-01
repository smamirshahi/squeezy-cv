import { useEffect } from "react";
import { useHasUnsavedChanges, useSaveActions } from "@hooks/use-persistence";
import { useAppSelector } from "@store/store-helper";

/**
 * Ctrl/Cmd+S saves the CV, the same as the Save button. It works everywhere, also while typing in
 * a field. The browser's own "Save page" dialog never opens: the key is always taken, and the
 * save only runs when the server is ready, something changed and no save is running.
 */
export function useSaveShortcut(): void {
  const { save } = useSaveActions();
  const hasUnsavedChanges = useHasUnsavedChanges();
  const status = useAppSelector((s) => s.persistence.status);
  const isSaving = useAppSelector((s) => s.persistence.isSaving);

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const isSaveKey =
        event.key.toLowerCase() === "s" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey;
      if (!isSaveKey) {
        return;
      }
      event.preventDefault();
      if (status === "ready" && hasUnsavedChanges && !isSaving) {
        save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `save` is rebuilt on every render and only reads the store, so it is left out on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, hasUnsavedChanges, isSaving]);
}
