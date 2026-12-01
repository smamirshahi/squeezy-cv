import { useEffect, useMemo, useRef } from "react";
import { useStore } from "react-redux";
import { flushPendingEdits, usePendingEdits } from "@hooks/use-debounced-flush";
import { isDeletingAllData } from "@store/persistence/browser/delete-all-data";
import { createApiClient } from "@store/persistence/api-client";
import {
  loadFromServer,
  removeUnreadable,
  saveToServer,
} from "@store/persistence/persistence-actions";
import { isDirty, toSavedState } from "@store/persistence/persistence-logic";
import { savableOf } from "@store/jobs/jobs-slice";
import { AppDispatch, RootState, useAppSelector } from "@store/store-helper";

/** True if the editor holds changes that are not saved on the server */
export function useHasUnsavedChanges(): boolean {
  const vault = useAppSelector((s) => s.vault);
  const metaData = useAppSelector((s) => s.cvData.metaData);
  const style = useAppSelector((s) => s.cvData.style);
  const jobsState = useAppSelector((s) => s.jobs);
  const saved = useAppSelector((s) => s.persistence.saved);
  return useMemo(() => {
    const { templates, jobs } = savableOf(jobsState);
    return isDirty(
      saved,
      toSavedState(vault, metaData, style, templates, jobs)
    );
  }, [vault, metaData, style, jobsState, saved]);
}

interface SaveActions {
  /** Writes what changed since the last save */
  save: () => void;

  /** Asks the server again what is saved, e.g. after it was started */
  retry: () => void;

  /** Deletes saved templates and jobs that cannot be read, then loads again */
  removeBroken: () => void;
}

/** The actions behind the Save and Retry buttons */
export function useSaveActions(): SaveActions {
  const store = useStore<RootState>();
  const api = useMemo(() => createApiClient(), []);
  return {
    save: () =>
      void saveToServer(api, store.dispatch as AppDispatch, store.getState),
    retry: () =>
      void loadFromServer(api, store.dispatch as AppDispatch, store.getState),
    removeBroken: () =>
      void removeUnreadable(api, store.dispatch as AppDispatch, store.getState),
  };
}

/**
 * Loads the saved CV from the local server once and warns before the page is closed with
 * unsaved changes. Mount it once, in `App`.
 */
export function usePersistence(): void {
  const { retry: load, save } = useSaveActions();
  const hasUnsavedChanges = useHasUnsavedChanges();
  const hasPendingEdits = usePendingEdits();
  const status = useAppSelector((s) => s.persistence.status);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on start
  }, []);

  // Leaving or hiding the page (closing the tab, switching away, and on an iPad, where no warning
  // is shown): put the typed text into the vault and save now, without waiting for the pause
  useEffect(() => {
    function saveNow(): void {
      flushPendingEdits();
      saveRef.current();
    }
    function onVisibilityChange(): void {
      if (document.visibilityState === "hidden") {
        saveNow();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", saveNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", saveNow);
    };
  }, []);

  useEffect(() => {
    if (!(hasUnsavedChanges || hasPendingEdits) || status === "loading") {
      return undefined;
    }
    function warn(event: BeforeUnloadEvent): void {
      // "Delete all my data" reloads on purpose
      if (!isDeletingAllData()) {
        event.preventDefault();
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges, hasPendingEdits, status]);
}
