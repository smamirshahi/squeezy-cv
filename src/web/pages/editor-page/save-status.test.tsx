// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { useDebouncedFlush } from "@hooks/use-debounced-flush";
import { SaveStatus } from "@pages/editor-page/save-status";
import {
  setSaveError,
  setSavedState,
  setStorageStatus,
} from "@store/persistence/persistence-slice";
import { saveToServer } from "@store/persistence/persistence-actions";
import { toSavedState } from "@store/persistence/persistence-logic";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";
import { updateProfile } from "@store/vault/vault-slice";

vi.mock("@store/persistence/persistence-actions", () => ({
  saveToServer: vi.fn(() => Promise.resolve()),
  loadFromServer: vi.fn(() => Promise.resolve()),
  removeUnreadable: vi.fn(() => Promise.resolve()),
}));

afterEach(cleanup);

function show(store: AppStore): void {
  render(
    <Provider store={store}>
      <SaveStatus />
    </Provider>
  );
}

/** The Save button only exists while there is something to save */
function saveButton(): HTMLButtonElement | null {
  return screen.queryByRole<HTMLButtonElement>("button", { name: "Save" });
}

function markSaved(store: AppStore): void {
  const s = store.getState();
  store.dispatch(
    setSavedState(
      toSavedState(
        s.vault,
        s.cvData.metaData,
        s.cvData.style,
        s.jobs.templates,
        s.jobs.jobs
      )
    )
  );
}

function WaitingEditor(): null {
  // typed text that has not reached the CV yet
  useDebouncedFlush(true, () => undefined, 60_000);
  return null;
}

describe("SaveStatus", () => {
  it("says Unsaved changes while text waits in an editor, even if the CV itself is saved", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setStorageStatus({ status: "ready" }));
    markSaved(store);
    render(
      <Provider store={store}>
        <SaveStatus />
        <WaitingEditor />
      </Provider>
    );
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
  });

  it("shows loading and offers no Save while loading", () => {
    const store = configureStore({ reducer: rootReducer });
    show(store);
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(saveButton()).toBeNull();
  });

  it("shows saved, then unsaved after an edit, which shows Save", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setStorageStatus({ status: "ready" }));
    markSaved(store);
    show(store);
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(saveButton()).toBeNull();

    act(() => {
      store.dispatch(updateProfile({ fullName: "Someone Else" }));
    });
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    expect(saveButton()?.disabled).toBe(false);
  });

  it("shows a failed save as a chip that tries again when clicked", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setStorageStatus({ status: "ready" }));
    store.dispatch(setSaveError("Disk full"));
    show(store);
    expect(screen.getByText("Not saved - retry")).toBeTruthy();
    // no second Save button next to it
    expect(saveButton()).toBeNull();
    vi.mocked(saveToServer).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Not saved - retry/ }));
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("offers Retry and no saving when the server is offline or the data unreadable", () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setStorageStatus({ status: "offline", message: "down" }));
    show(store);
    expect(screen.getByText("Server offline - not saved")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(saveButton()).toBeNull();

    act(() => {
      store.dispatch(setStorageStatus({ status: "error", message: "bad" }));
    });
    expect(screen.getByText("Cannot read saved data")).toBeTruthy();
    expect(saveButton()).toBeNull();
  });
});
