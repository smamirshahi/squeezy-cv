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
import { ContentPanel } from "@pages/workspace/content-panel";
import { OPEN_GENERAL_EVENT } from "@pages/workspace/general-settings-event";
import { sampleStore, stubAiServer } from "@pages/workspace/ai-test-helpers";
import { sectionsSelector } from "@store/vault/vault-slice";
import {
  activeJobSelector,
  activeVariantSelector,
  addTemplate,
  setItemSelection,
  setJobKind,
  setJobTemplate,
} from "@store/jobs/jobs-slice";
import { AppStore } from "@store/store-helper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The title of the current step is the button that opens the list of steps */
function currentStep(): string {
  return (
    screen.getByRole("button", { name: "Go to section" }).textContent ?? ""
  );
}

function setup() {
  stubAiServer();
  const store = sampleStore();
  render(
    <Provider store={store}>
      <ContentPanel />
    </Provider>
  );
  return store;
}

describe("ContentPanel as a step-by-step wizard", () => {
  it("opens on the General step, with the step count and a progress bar", () => {
    const store = setup();
    const total = 2 + sectionsSelector(store.getState()).length;
    expect(screen.getByText(`Section 1 of ${total}`)).toBeTruthy();
    expect(currentStep()).toBe("General");
    expect(
      screen.getByRole("img", { name: `Section 1 of ${total}` })
    ).toBeTruthy();
  });

  it("names the step that Next and Back go to", () => {
    setup();
    const back = screen.getByRole("button", { name: "Back" });
    expect((back as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Next: Header and links" })
    );
    expect(currentStep()).toBe("Header and links");
    expect(screen.getByRole("button", { name: "Back: General" })).toBeTruthy();
    // the next step after the header is the first section
    const next = screen.getByRole("button", { name: /^Next: / });
    fireEvent.click(next);
    expect(
      screen.getByRole("button", { name: "Back: Header and links" })
    ).toBeTruthy();
  });

  it("the page limit lives on the General step only", () => {
    setup();
    expect(screen.getByRole("button", { name: "2 pages" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Next: Header and links" })
    );
    expect(screen.queryByRole("button", { name: "2 pages" })).toBeNull();
  });

  it("goes back to General when asked from the page-limit warning", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "Next: Header and links" })
    );
    act(() => {
      window.dispatchEvent(new Event(OPEN_GENERAL_EVENT));
    });
    expect(currentStep()).toBe("General");
  });

  it("the Go to section menu jumps to any step", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Go to section" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Header and links/ }));
    expect(currentStep()).toBe("Header and links");
  });
});

describe("ContentPanel with a template that leaves out a section", () => {
  /** Puts the job on a new template that places every section but the returned one */
  function leaveOutOne(store: AppStore) {
    const sections = sectionsSelector(store.getState());
    const left = sections[sections.length - 1];
    const variant = activeVariantSelector(store.getState());
    const without = (ids: string[]) => ids.filter((id) => id !== left.id);
    act(() => {
      store.dispatch(
        addTemplate({
          name: "Short",
          layout: {
            fullWidth: without(variant.layout.fullWidth),
            left: without(variant.layout.left),
            right: without(variant.layout.right),
          },
        })
      );
    });
    const templateId = store.getState().jobs.templates.at(-1)!.id;
    const move = (id: string) =>
      act(() => {
        store.dispatch(
          setJobTemplate({
            jobId: activeJobSelector(store.getState()).id,
            templateId: id,
          })
        );
      });
    const original = activeJobSelector(store.getState()).templateId;
    move(templateId);
    return { left, restore: () => move(original) };
  }

  function menuLabels(): string[] {
    fireEvent.click(screen.getByRole("button", { name: "Go to section" }));
    const labels = screen
      .getAllByRole("menuitem")
      .map((entry) => entry.textContent ?? "");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    return labels;
  }

  it.each(["job", "general"] as const)(
    "lists only the template's sections for a %s CV, and counts only those",
    (kind) => {
      const store = setup();
      if (kind === "general") {
        act(() => {
          store.dispatch(
            setJobKind({
              id: activeJobSelector(store.getState()).id,
              kind: "general",
            })
          );
        });
      }
      const total = 2 + sectionsSelector(store.getState()).length;
      const { left } = leaveOutOne(store);
      expect(screen.getByText(`Section 1 of ${total - 1}`)).toBeTruthy();
      expect(
        screen.getByRole("img", { name: `Section 1 of ${total - 1}` })
          .childElementCount
      ).toBe(total - 1);
      expect(menuLabels().some((label) => label.includes(left.title))).toBe(
        false
      );
    }
  );

  it("brings the step back with the other template, with the job's picks kept", () => {
    const store = setup();
    const sections = sectionsSelector(store.getState());
    const item = sections[sections.length - 1].items[0];
    act(() => {
      store.dispatch(
        setItemSelection({
          jobId: activeJobSelector(store.getState()).id,
          itemId: item.id,
          change: { isVisible: false },
        })
      );
    });
    const { left, restore } = leaveOutOne(store);
    expect(menuLabels().some((label) => label.includes(left.title))).toBe(
      false
    );
    restore();
    expect(menuLabels().some((label) => label.includes(left.title))).toBe(true);
    expect(
      activeJobSelector(store.getState()).selection[item.id]?.isVisible
    ).toBe(false);
  });
});

describe("ContentPanel with a template ordered differently from the Vault", () => {
  it("lists the steps in the template's order, and Next follows it", () => {
    const store = setup();
    const sections = sectionsSelector(store.getState());
    const reversed = [...sections].reverse();
    act(() => {
      store.dispatch(
        addTemplate({
          name: "Reversed",
          layout: {
            fullWidth: reversed.map((section) => section.id),
            left: [],
            right: [],
          },
        })
      );
    });
    act(() => {
      store.dispatch(
        setJobTemplate({
          jobId: activeJobSelector(store.getState()).id,
          templateId: store.getState().jobs.templates.at(-1)!.id,
        })
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Next: Header and links" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: `Next: ${reversed[0].title}` })
    );
    expect(currentStep()).toBe(reversed[0].title);

    fireEvent.click(screen.getByRole("button", { name: "Go to section" }));
    const labels = screen
      .getAllByRole("menuitem")
      .map((entry) => entry.textContent ?? "");
    expect(labels).toHaveLength(2 + reversed.length);
    reversed.forEach((section, position) => {
      expect(labels[2 + position]).toContain(section.title);
    });
  });
});
