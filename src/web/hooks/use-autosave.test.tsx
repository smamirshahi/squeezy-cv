// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { useAutosave } from "@hooks/use-autosave";
import { saveToServer } from "@store/persistence/persistence-actions";
import { toSavedState } from "@store/persistence/persistence-logic";
import {
  setSaveError,
  setSavedState,
  setStorageStatus,
} from "@store/persistence/persistence-slice";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";
import { updateProfile } from "@store/vault/vault-slice";

vi.mock("@store/persistence/persistence-actions", () => ({
  saveToServer: vi.fn(() => Promise.resolve()),
  loadFromServer: vi.fn(() => Promise.resolve()),
  removeUnreadable: vi.fn(() => Promise.resolve()),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveToServer).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Autosave(): null {
  useAutosave(1000);
  return null;
}

function setup(): AppStore {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setStorageStatus({ status: "ready" }));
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
  render(
    <Provider store={store}>
      <Autosave />
    </Provider>
  );
  return store;
}

function edit(store: AppStore, fullName: string): void {
  act(() => {
    store.dispatch(updateProfile({ fullName }));
  });
}

function wait(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("useAutosave", () => {
  it("saves once after changes have stopped for the delay", () => {
    const store = setup();
    edit(store, "A");
    wait(900);
    expect(saveToServer).not.toHaveBeenCalled();
    wait(200);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("waits again after every new change", () => {
    const store = setup();
    edit(store, "A");
    wait(800);
    edit(store, "AB");
    wait(800);
    expect(saveToServer).not.toHaveBeenCalled();
    wait(300);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("does nothing when nothing changed", () => {
    setup();
    wait(5000);
    expect(saveToServer).not.toHaveBeenCalled();
  });

  it("does not save while the server is offline", () => {
    const store = setup();
    act(() => {
      store.dispatch(setStorageStatus({ status: "offline" }));
    });
    edit(store, "A");
    wait(5000);
    expect(saveToServer).not.toHaveBeenCalled();
  });

  it("stops trying after a failed save, so a broken server is not hit again and again", () => {
    const store = setup();
    act(() => {
      store.dispatch(setSaveError("disk full"));
    });
    edit(store, "A");
    wait(5000);
    expect(saveToServer).not.toHaveBeenCalled();
  });
});
