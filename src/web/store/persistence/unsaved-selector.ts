import { createSelector } from "@reduxjs/toolkit";
import { savableOf } from "@store/jobs/jobs-slice";
import { hasUnsavedData } from "@store/persistence/persistence-logic";
import { RootState } from "@store/store-helper";

/**
 * Whether the store holds changes that are not saved. One memoised selector for the whole app:
 * the save chip, autosave, Ctrl/Cmd+S, the leave-page warning and the others all ask it, and a
 * change is looked at once, not once per asker (#631).
 */
export const selectHasUnsavedChanges = createSelector(
  [
    (s: RootState) => s.vault,
    (s: RootState) => s.cvData.metaData,
    (s: RootState) => s.cvData.style,
    (s: RootState) => s.jobs,
    (s: RootState) => s.persistence.saved,
  ],
  (vault, metaData, style, jobsState, saved) =>
    hasUnsavedData(saved, {
      vault,
      metaData,
      style,
      ...savableOf(jobsState),
    })
);
