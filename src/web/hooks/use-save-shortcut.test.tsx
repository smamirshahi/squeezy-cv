// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { useDebouncedFlush } from "@hooks/use-debounced-flush";
import { useSaveShortcut } from "@hooks/use-save-shortcut";
import { saveToServer } from "@store/persistence/persistence-actions";
import { toSavedState } from "@store/persistence/persistence-logic";
import {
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
  vi.mocked(saveToServer).mockClear();
});

afterEach(cleanup);

function Shortcut(): null {
  useSaveShortcut();
  return null;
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

/** A ready store; with `isDirty` the CV has an edit that is not saved */
function setup(isDirty: boolean): AppStore {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setStorageStatus({ status: "ready" }));
  markSaved(store);
  if (isDirty) {
    store.dispatch(updateProfile({ fullName: "Changed" }));
  }
  render(
    <Provider store={store}>
      <Shortcut />
    </Provider>
  );
  return store;
}

/** Presses the key and reports whether the browser default was prevented */
function press(
  init: KeyboardEventInit,
  target: Element = document.body
): boolean {
  let isPrevented = false;
  act(() => {
    // fireEvent returns false when preventDefault was called
    isPrevented = !fireEvent.keyDown(target, { key: "s", ...init });
  });
  return isPrevented;
}

describe("useSaveShortcut", () => {
  it("saves with Ctrl+S and stops the browser's save dialog", () => {
    setup(true);
    expect(press({ ctrlKey: true })).toBe(true);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("saves with Cmd+S (Mac)", () => {
    setup(true);
    expect(press({ metaKey: true })).toBe(true);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("saves while typing in a field", () => {
    setup(true);
    const input = document.createElement("input");
    document.body.appendChild(input);
    expect(press({ ctrlKey: true }, input)).toBe(true);
    expect(saveToServer).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it("still blocks the browser dialog but does not save when nothing changed", () => {
    setup(false);
    expect(press({ ctrlKey: true })).toBe(true);
    expect(saveToServer).not.toHaveBeenCalled();
  });

  it("does not save while the server is offline", () => {
    const store = setup(true);
    act(() => {
      store.dispatch(setStorageStatus({ status: "offline" }));
    });
    expect(press({ ctrlKey: true })).toBe(true);
    expect(saveToServer).not.toHaveBeenCalled();
  });

  it("ignores a plain S and other combinations", () => {
    setup(true);
    expect(press({})).toBe(false);
    expect(press({ ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press({ ctrlKey: true, altKey: true })).toBe(false);
    expect(saveToServer).not.toHaveBeenCalled();
  });

  it("saves text that is still waiting in an editor: it goes into the CV first", () => {
    const flush = vi.fn();
    function Waiting(): null {
      useDebouncedFlush(true, flush, 60_000);
      return null;
    }
    // the CV itself has nothing new; only the editor holds text
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setStorageStatus({ status: "ready" }));
    markSaved(store);
    render(
      <Provider store={store}>
        <Shortcut />
        <Waiting />
      </Provider>
    );
    expect(press({ ctrlKey: true })).toBe(true);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });
});
