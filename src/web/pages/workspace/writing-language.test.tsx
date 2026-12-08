// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ReactNode } from "react";
import { Provider } from "react-redux";
import { TextField } from "@components/ui";
import { useDocumentLanguage } from "@hooks/use-document-language";
import { PageSettings } from "@pages/editor-page/sections/editor-style-settings/editor-style-settings";
import { AiSettingsHost } from "@pages/workspace/ai-settings-dialog";
import { openAiSettings } from "@pages/workspace/ai-settings-event";
import { bodyOf, sampleStore } from "@pages/workspace/ai-test-helpers";
import { BulletAiActions } from "@pages/workspace/bullet-ai-actions";
import {
  setWritingLanguage,
  styleSelector,
  writingLanguageSelector,
} from "@store/cv-data/cv-data-slice";
import { addTemplate, templatesSelector } from "@store/jobs/jobs-slice";
import {
  readDefaultWritingLanguage,
  saveDefaultWritingLanguage,
} from "@store/persistence/writing-language-preference";
import { AppStore } from "@store/store-helper";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function inStore(store: AppStore) {
  return function Wrapper({ children }: { children: ReactNode }): JSX.Element {
    return <Provider store={store}>{children}</Provider>;
  };
}

function templateNamed(store: AppStore, name: string) {
  return templatesSelector(store.getState()).find((t) => t.name === name)!;
}

describe("the writing language (#501)", () => {
  it("is British until the template says otherwise, and can be changed in Design", () => {
    const store = sampleStore();
    render(<PageSettings />, { wrapper: inStore(store) });
    expect(writingLanguageSelector(store.getState())).toBe("en-GB");

    fireEvent.mouseDown(
      screen.getByRole("combobox", { name: /^Writing language/ })
    );
    fireEvent.click(screen.getByRole("option", { name: "English (US)" }));
    expect(styleSelector(store.getState()).writingLanguage).toBe("en-US");
  });

  it("is on <html lang>, and follows the template", async () => {
    const store = sampleStore();
    renderHook(() => useDocumentLanguage(), { wrapper: inStore(store) });
    expect(document.documentElement.lang).toBe("en-GB");
    store.dispatch(setWritingLanguage("en-US"));
    await waitFor(() => expect(document.documentElement.lang).toBe("en-US"));
  });

  it("text fields are spell checked unless they say not to be", () => {
    render(
      <>
        <TextField label="Description" multiline />
        <TextField label="Code" spellCheck={false} />
      </>
    );
    const checked = (name: string): string | null | undefined =>
      screen
        .getByRole("textbox", { name })
        .closest("[spellcheck]")
        ?.getAttribute("spellcheck");
    expect(checked("Description")).toBe("true");
    expect(checked("Code")).toBe("false");
  });

  it("a new template starts with the Settings default, a duplicate keeps its own", () => {
    const store = sampleStore();
    const source = templatesSelector(store.getState())[0];
    saveDefaultWritingLanguage("en-US");

    store.dispatch(addTemplate({ name: "New one" }));
    expect(templateNamed(store, "New one").style.writingLanguage).toBe("en-US");

    store.dispatch(addTemplate({ name: "Copy", sourceId: source.id }));
    expect(templateNamed(store, "Copy").style.writingLanguage).toBe(
      source.style.writingLanguage
    );
  });

  it("ignores a stored default it does not know", () => {
    localStorage.setItem("squeezy-cv-writing-language", "tlh");
    expect(readDefaultWritingLanguage()).toBe("en-GB");
  });

  it("the default is chosen in Settings, which is not marked as AI there", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("{}", { status: 404 })))
    );
    const store = sampleStore();
    render(<AiSettingsHost />, { wrapper: inStore(store) });
    openAiSettings();
    const list = await screen.findByRole("navigation", {
      name: "AI settings list",
    });
    fireEvent.click(
      within(list).getByRole("button", { name: "Writing language" })
    );

    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByText("Before anything is sent")).toBeNull();
    fireEvent.mouseDown(
      screen.getByRole("combobox", { name: /^Writing language for new/ })
    );
    fireEvent.click(screen.getByRole("option", { name: "English (US)" }));
    expect(readDefaultWritingLanguage()).toBe("en-US");
    // no template is saved yet, so the one on screen follows
    expect(writingLanguageSelector(store.getState())).toBe("en-US");
  });

  it("goes with an AI request", async () => {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response("{}", { status: 404 }))
    );
    vi.stubGlobal("fetch", fetchMock);
    const store = sampleStore();
    store.dispatch(setWritingLanguage("en-US"));
    const item = store
      .getState()
      .vault.sections.flatMap((s) => s.items)
      .find((i) => i.bullets.length > 0)!;
    render(<BulletAiActions item={item} bullet={item.bullets[0]} />, {
      wrapper: inStore(store),
    });
    fireEvent.click(screen.getByRole("button", { name: /^Shorten bullet/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(
      bodyOf<{ language: string }>(fetchMock.mock.calls[0][1]).language
    ).toBe("en-US");
  });
});
