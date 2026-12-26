// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { TopBar } from "@pages/workspace/top-bar";
import { ToolRail } from "@pages/workspace/tool-rail";
import { markTutorialSeen } from "@pages/workspace/tutorial-seen";
import { undoableReducer } from "@store/store";

/** A window as wide as a phone: only the queries that say "max-width" match */
function useWidth(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const max = /max-width:\s*([\d.]+)px/.exec(query);
    const min = /min-width:\s*([\d.]+)px/.exec(query);
    const isMatch =
      (max ? width <= Number(max[1]) : true) &&
      (min ? width >= Number(min[1]) : true);
    return {
      matches: isMatch,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    };
  });
}

function showBoth(): void {
  window.history.replaceState(null, "", "/vault");
  render(
    <Provider store={configureStore({ reducer: undoableReducer })}>
      <TopBar />
      <ToolRail />
    </Provider>
  );
}

beforeEach(() => {
  localStorage.clear();
  markTutorialSeen("vault");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("phone shell", () => {
  it("moves About, Settings and the theme switch into the More menu", () => {
    useWidth(390);
    showBoth();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Vault/ })).toBeTruthy();
    expect(
      screen.queryByRole("navigation", { name: "How the app works" })
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "About Squeezy CV and its author" })
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("keeps About, Settings and the flow steps in the rail and bar on a desktop", () => {
    useWidth(1440);
    showBoth();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(
      screen.getByRole("navigation", { name: "How the app works" })
    ).toBeTruthy();
  });
});

describe("the GitHub link", () => {
  const NAME = "Squeezy CV on GitHub (opens in a new tab)";

  it.each([
    ["tablet", 768],
    ["desktop", 1440],
  ])(
    "is in the left part of the top bar, not in the rail, on a %s",
    (_name, width) => {
      useWidth(width);
      showBoth();
      const links = screen.getAllByRole("link", { name: NAME });
      expect(links).toHaveLength(1);
      const link = links[0];
      expect(screen.getByRole("banner").contains(link)).toBe(true);
      expect(link.getAttribute("href")).toBe(
        "https://github.com/smamirshahi/squeezy-cv"
      );
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      // Before the Tutorials button, the first of the other controls of the bar
      expect(
        link.compareDocumentPosition(
          screen.getByRole("button", { name: "Tutorials" })
        )
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  );

  it("is only in the More menu on a phone", () => {
    useWidth(390);
    showBoth();
    expect(screen.queryByRole("link", { name: NAME })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const items = screen.getAllByRole("menuitem", { name: NAME });
    expect(items).toHaveLength(1);
    expect(items[0].getAttribute("target")).toBe("_blank");
  });
});

describe("companies in the rail", () => {
  it.each([
    ["phone", 390, "vertical"],
    ["desktop", 1440, "horizontal"],
  ])(
    "come last, apart from the CV tools, on a %s",
    (_name, width, orientation) => {
      useWidth(width);
      showBoth();
      const rail = screen.getByRole("navigation", { name: "Tools" });
      const separator = within(rail).getByRole("separator");
      expect(separator.getAttribute("aria-orientation")).toBe(orientation);
      expect(separator.previousElementSibling?.textContent).toBe(
        "Applications"
      );
      expect(separator.nextElementSibling?.textContent).toBe("Companies");
    }
  );
});
