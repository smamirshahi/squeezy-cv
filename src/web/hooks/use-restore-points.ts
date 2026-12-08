import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "@reduxjs/toolkit";
import { useStore } from "react-redux";
import { Job } from "@custom-types/job-types";
import { Template } from "@custom-types/template-types";
import { upgradeFile } from "@shared/migration/migration-chains";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { savableOf } from "@store/jobs/jobs-slice";
import { loadCvFileIntoStore } from "@store/persistence/persistence-actions";
import { SavedState, toSavedState } from "@store/persistence/persistence-logic";
import {
  RestorePoint,
  RestorePointKind,
  isSameState,
} from "@store/restore-points/restore-points";
import {
  addRestorePoint,
  loadRestorePoints,
  removeRestorePoints,
} from "@store/restore-points/restore-points-db";
import { RootState, useAppDispatch, useAppSelector } from "@store/store-helper";

interface RestorePointActions {
  /** Newest first; empty until loaded */
  points: RestorePoint[];

  /** Why the points could not be read or kept; empty when all is well */
  error: string;

  /** What is on screen right now, in the same form as a restore point */
  currentState: () => SavedState;

  /** Keeps a copy of what is on screen now */
  capture: (name: string, kind: RestorePointKind) => Promise<void>;

  /** Deletes restore points for good */
  remove: (ids: string[]) => Promise<void>;

  /** Puts a restore point back on screen (the autosave then writes it to disk) */
  goBackTo: (point: RestorePoint) => Promise<void>;
}

const UNAVAILABLE = "Restore points are not available in this browser.";

/** The restore points of this browser, with the two things to do with them */
export function useRestorePoints(isOpen: boolean): RestorePointActions {
  const store = useStore<RootState>();
  const dispatch = useAppDispatch();
  const [points, setPoints] = useState<RestorePoint[]>([]);
  const [error, setError] = useState<string>("");

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setPoints(await loadRestorePoints());
      setError("");
    } catch {
      setError(UNAVAILABLE);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void refresh();
    }
  }, [isOpen, refresh]);

  const currentState = useCallback((): SavedState => {
    const state = store.getState();
    const { templates, jobs } = savableOf(state.jobs);
    return toSavedState(
      state.vault,
      state.cvData.metaData,
      state.cvData.style,
      templates,
      jobs
    );
  }, [store]);

  const capture = useCallback(
    async (name: string, kind: RestorePointKind): Promise<void> => {
      try {
        await addRestorePoint({
          id: nanoid(),
          name,
          kind,
          at: Date.now(),
          state: currentState(),
        });
        await refresh();
      } catch {
        setError(UNAVAILABLE);
      }
    },
    [currentState, refresh]
  );

  const remove = useCallback(
    async (ids: string[]): Promise<void> => {
      try {
        await removeRestorePoints(ids);
        await refresh();
      } catch {
        setError(UNAVAILABLE);
      }
    },
    [refresh]
  );

  const goBackTo = useCallback(
    async (point: RestorePoint): Promise<void> => {
      await capture("Before going back", "before-restore");
      const file = migrateCvFile(JSON.parse(point.state.vault));
      // A point taken by an older version holds older formats
      loadCvFileIntoStore(dispatch, file, {
        templates: Object.values(point.state.templates).map(
          (text) => upgradeFile(JSON.parse(text), "template").file as Template
        ),
        jobs: Object.values(point.state.jobs).map(
          (text) => upgradeFile(JSON.parse(text), "job").file as Job
        ),
      });
    },
    [capture, dispatch]
  );

  return { points, error, currentState, capture, remove, goBackTo };
}

/**
 * Takes a "Session start" restore point once when the app has loaded what is saved, unless the
 * newest point already holds exactly that. Mount it once, in the workspace.
 */
export function useSessionRestorePoint(): void {
  const status = useAppSelector((s) => s.persistence.status);
  const saved = useAppSelector((s) => s.persistence.saved);
  const isDone = useRef<boolean>(false);

  useEffect(() => {
    if (isDone.current || status !== "ready" || !saved) {
      return;
    }
    isDone.current = true;
    void (async () => {
      try {
        const [newest] = await loadRestorePoints();
        if (newest && isSameState(newest.state, saved)) {
          return;
        }
        await addRestorePoint({
          id: nanoid(),
          name: "Session start",
          kind: "session",
          at: Date.now(),
          state: saved,
        });
      } catch {
        // No restore points in this browser (private window, blocked storage): the CV works as before
      }
    })();
  }, [status, saved]);
}
