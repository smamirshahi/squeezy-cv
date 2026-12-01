// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { useDebouncedFlush } from "@hooks/use-debounced-flush";
import { usePersistence } from "@hooks/use-persistence";
import { saveToServer } from "@store/persistence/persistence-actions";
import { setStorageStatus } from "@store/persistence/persistence-slice";
import { rootReducer } from "@store/store";

vi.mock("@store/persistence/persistence-actions", () => ({
  saveToServer: vi.fn(() => Promise.resolve()),
  loadFromServer: vi.fn(() => Promise.resolve()),
  removeUnreadable: vi.fn(() => Promise.resolve()),
}));

beforeEach(() => {
  vi.mocked(saveToServer).mockClear();
});

afterEach(cleanup);

function App({ flush }: { flush: () => void }): null {
  usePersistence();
  // an editor with typed text that is not in the vault yet
  useDebouncedFlush(true, flush, 60_000);
  return null;
}

function setup(flush: () => void): void {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setStorageStatus({ status: "ready" }));
  render(
    <Provider store={store}>
      <App flush={flush} />
    </Provider>
  );
}

describe("usePersistence when the page is left", () => {
  it("puts waiting text into the vault and saves when the page is hidden", () => {
    const flush = vi.fn();
    setup(flush);
    saveToServerCalls();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(flush).toHaveBeenCalledTimes(1);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("does the same when the tab becomes hidden", () => {
    const flush = vi.fn();
    setup(flush);
    saveToServerCalls();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    expect(flush).toHaveBeenCalledTimes(1);
    expect(saveToServer).toHaveBeenCalledTimes(1);
  });

  it("asks before closing while text is still waiting in an editor", () => {
    setup(vi.fn());
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

/** Forget the load that `usePersistence` starts on mount */
function saveToServerCalls(): void {
  vi.mocked(saveToServer).mockClear();
}
