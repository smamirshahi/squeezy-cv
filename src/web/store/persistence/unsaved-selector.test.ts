import { configureStore } from "@reduxjs/toolkit";
import { afterEach, describe, expect, it, vi } from "vitest";
import sample from "@fixtures/sample-cv.json";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import {
  createJob,
  deleteJob,
  renameJob,
  savableOf,
} from "@store/jobs/jobs-slice";
import { loadCvFileIntoStore } from "@store/persistence/persistence-actions";
import {
  SavedState,
  isDirty,
  isSameJson,
  toSavedState,
} from "@store/persistence/persistence-logic";
import { setSavedState, setSaving } from "@store/persistence/persistence-slice";
import { selectHasUnsavedChanges } from "@store/persistence/unsaved-selector";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";
import { updateProfile } from "@store/vault/vault-slice";

afterEach(() => {
  vi.restoreAllMocks();
});

const PHOTO = `data:image/jpeg;base64,${"A".repeat(500_000)}`;

function textsOf(store: AppStore): SavedState {
  const state = store.getState();
  const { templates, jobs } = savableOf(state.jobs);
  return toSavedState(
    state.vault,
    state.cvData.metaData,
    state.cvData.style,
    templates,
    jobs
  );
}

/** A store holding the sample CV with a large photo, one job, all of it saved */
function savedStore(): AppStore {
  const store = configureStore({ reducer: rootReducer });
  loadCvFileIntoStore(store.dispatch, migrateCvFile(sample));
  store.dispatch(updateProfile({ photo: PHOTO, photoSource: PHOTO }));
  addJob(store, "first");
  store.dispatch(setSavedState(textsOf(store)));
  return store;
}

function addJob(store: AppStore, id: string): void {
  store.dispatch(
    createJob({
      vault: store.getState().vault,
      style: store.getState().cvData.style,
      name: id,
      id,
    })
  );
}

/** The new answer, checked against the old one (comparing the texts of the files) */
function unsaved(store: AppStore): boolean {
  const answer = selectHasUnsavedChanges(store.getState());
  expect(answer).toBe(
    isDirty(store.getState().persistence.saved, textsOf(store))
  );
  return answer;
}

describe("selectHasUnsavedChanges", () => {
  it("is false for what was saved", () => {
    expect(unsaved(savedStore())).toBe(false);
  });

  it("is true when nothing has been saved yet", () => {
    const store = savedStore();
    store.dispatch(setSavedState(null));
    expect(unsaved(store)).toBe(true);
  });

  it("sees an edit, and sees that typing it back is no change", () => {
    const store = savedStore();
    const { fullName } = store.getState().vault.profile;
    store.dispatch(updateProfile({ fullName: `${fullName}x` }));
    expect(unsaved(store)).toBe(true);
    store.dispatch(updateProfile({ fullName }));
    expect(unsaved(store)).toBe(false);
  });

  it("sees a changed photo of the same length", () => {
    const store = savedStore();
    store.dispatch(updateProfile({ photo: `${PHOTO.slice(0, -1)}B` }));
    expect(unsaved(store)).toBe(true);
  });

  it("sees a job that is added, renamed or deleted", () => {
    const store = savedStore();
    addJob(store, "second");
    expect(unsaved(store)).toBe(true);
    store.dispatch(setSavedState(textsOf(store)));
    expect(unsaved(store)).toBe(false);
    store.dispatch(renameJob({ id: "second", name: "Other" }));
    expect(unsaved(store)).toBe(true);
    store.dispatch(setSavedState(textsOf(store)));
    store.dispatch(deleteJob({ id: "second" }));
    expect(unsaved(store)).toBe(true);
  });

  it("looks at a change once, however many ask", () => {
    const store = savedStore();
    selectHasUnsavedChanges(store.getState());
    selectHasUnsavedChanges.resetRecomputations();
    store.dispatch(updateProfile({ fullName: "Someone Else" }));
    for (let asker = 0; asker < 6; asker++) {
      selectHasUnsavedChanges(store.getState());
    }
    // a change that is not about the data is not looked at at all
    store.dispatch(setSaving(true));
    selectHasUnsavedChanges(store.getState());
    expect(selectHasUnsavedChanges.recomputations()).toBe(1);
  });

  it("writes no text and reads the saved files only once", () => {
    const store = savedStore();
    selectHasUnsavedChanges(store.getState());
    const stringify = vi.spyOn(JSON, "stringify");
    const parse = vi.spyOn(JSON, "parse");
    for (const fullName of ["A", "AB", "ABC"]) {
      store.dispatch(updateProfile({ fullName }));
      selectHasUnsavedChanges(store.getState());
    }
    expect(stringify).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
  });
});

describe("isSameJson", () => {
  const read = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

  it.each([
    ["equal nested data", { a: [1, { b: "x" }] }, { a: [1, { b: "x" }] }],
    ["a field that is undefined", { a: 1, b: undefined }, { a: 1 }],
    ["undefined in a list", [undefined], [null]],
    ["a number that is not finite", { a: Number.NaN }, { a: null }],
    ["a different value", { a: 1 }, { a: 2 }],
    ["a missing field", { a: 1 }, { a: 1, b: 2 }],
    ["an extra field", { a: 1, b: 2 }, { a: 1 }],
    ["another key order", { a: 1, b: 2 }, { b: 2, a: 1 }],
    ["a shorter list", [1], [1, 2]],
    ["a list and an object", [], {}],
    ["null and an object", null, {}],
    ["a number and its text", 1, "1"],
  ])("agrees with comparing the texts: %s", (_name, value, other) => {
    expect(isSameJson(value, read(other))).toBe(
      JSON.stringify(value) === JSON.stringify(other)
    );
  });
});
