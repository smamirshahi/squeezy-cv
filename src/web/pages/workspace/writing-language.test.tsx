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
import oldCvFile from "@fixtures/vault-v3.json";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { ApiClient, ApiError } from "@store/persistence/api-client";
import {
  loadCvFileIntoStore,
  loadFromServer,
} from "@store/persistence/persistence-actions";
import { toSavedState } from "@store/persistence/persistence-logic";
import { BulletAiActions } from "@pages/workspace/bullet-ai-actions";
import { NewJobDialog } from "@pages/workspace/new-job-dialog";
import {
  setWritingLanguage,
  styleSelector,
  writingLanguageSelector,
} from "@store/cv-data/cv-data-slice";
import { addTemplate, templatesSelector } from "@store/jobs/jobs-slice";
import {
  defaultWritingLanguageSelector,
  setDefaultWritingLanguage,
} from "@store/vault/vault-slice";
import { AppStore } from "@store/store-helper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function browserLanguage(language: string): void {
  vi.spyOn(navigator, "language", "get").mockReturnValue(language);
}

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

  it.each([
    ["en-US", "en-US"],
    ["en-us", "en-US"],
    ["en-GB", "en-GB"],
    ["en-AU", "en-GB"],
    ["en", "en-GB"],
    ["nl-NL", "en-GB"],
  ])(
    "without a choice the default for a %s browser is %s, and nothing is stored",
    (language, expected) => {
      browserLanguage(language);
      const store = sampleStore();
      expect(defaultWritingLanguageSelector(store.getState())).toBe(expected);
      expect(store.getState().vault.defaultWritingLanguage).toBeUndefined();
    }
  );

  it("a choice wins over the browser's language", () => {
    browserLanguage("en-US");
    const store = sampleStore();
    store.dispatch(setDefaultWritingLanguage("en-GB"));
    expect(defaultWritingLanguageSelector(store.getState())).toBe("en-GB");
    store.dispatch(setDefaultWritingLanguage(undefined));
    expect(store.getState().vault).not.toHaveProperty("defaultWritingLanguage");
    expect(defaultWritingLanguageSelector(store.getState())).toBe("en-US");
  });

  it("a new template takes the language it is given, a duplicate keeps its source's", () => {
    const store = sampleStore();
    const source = templatesSelector(store.getState())[0];

    store.dispatch(addTemplate({ name: "New one", writingLanguage: "en-US" }));
    expect(templateNamed(store, "New one").style.writingLanguage).toBe("en-US");

    store.dispatch(addTemplate({ name: "Copy", sourceId: source.id }));
    expect(templateNamed(store, "Copy").style.writingLanguage).toBe(
      source.style.writingLanguage
    );
  });

  it("the default is chosen in Settings, which is not marked as AI there", async () => {
    browserLanguage("en-US");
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
    const field = (): HTMLElement =>
      screen.getByRole("combobox", { name: /^Writing language for new/ });
    const pick = (option: string): void => {
      fireEvent.mouseDown(field());
      fireEvent.click(screen.getByRole("option", { name: option }));
    };
    expect(field().textContent).toBe("Browser language: English (US)");

    // the browser's own language can be chosen outright, so it travels with a backup
    pick("English (US)");
    expect(store.getState().vault.defaultWritingLanguage).toBe("en-US");
    pick("English (UK)");
    expect(store.getState().vault.defaultWritingLanguage).toBe("en-GB");
    // no template is saved yet, so the one on screen follows
    expect(writingLanguageSelector(store.getState())).toBe("en-GB");
    pick("Browser language: English (US)");
    expect(store.getState().vault.defaultWritingLanguage).toBeUndefined();
    expect(writingLanguageSelector(store.getState())).toBe("en-US");
  });

  it("the New job window gives its new template the default", () => {
    const store = sampleStore();
    store.dispatch(setDefaultWritingLanguage("en-US"));
    render(<NewJobDialog isOpen onClose={() => undefined} />, {
      wrapper: inStore(store),
    });
    fireEvent.change(screen.getByRole("textbox", { name: "New job name" }), {
      target: { value: "Example, engineer" },
    });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Template/ }));
    fireEvent.click(screen.getByRole("option", { name: "New template…" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "New template name" }),
      { target: { value: "For this job" } }
    );
    fireEvent.click(screen.getByRole("button", { name: "Create job" }));
    expect(templateNamed(store, "For this job").style.writingLanguage).toBe(
      "en-US"
    );
  });

  it("a first template gets the default, which is not stored as a choice", () => {
    browserLanguage("en-US");
    const store = sampleStore();
    const file = migrateCvFile(structuredClone(oldCvFile));

    loadCvFileIntoStore(store.dispatch, file);
    expect(writingLanguageSelector(store.getState())).toBe("en-US");
    expect(store.getState().vault.defaultWritingLanguage).toBeUndefined();

    loadCvFileIntoStore(store.dispatch, {
      ...file,
      vault: { ...file.vault, defaultWritingLanguage: "en-GB" },
    });
    expect(writingLanguageSelector(store.getState())).toBe("en-GB");
  });

  it("with nothing saved yet the screen follows the browser", async () => {
    browserLanguage("en-US");
    const store = sampleStore();
    const nothingSaved = (): Promise<never> =>
      Promise.reject(new ApiError("not_found", "Nothing saved"));
    const api = {
      loadVault: nothingSaved,
      listTemplates: nothingSaved,
      listJobs: nothingSaved,
    } as unknown as ApiClient;

    await loadFromServer(api, store.dispatch, store.getState);
    expect(writingLanguageSelector(store.getState())).toBe("en-US");
    expect(store.getState().vault.defaultWritingLanguage).toBeUndefined();
  });

  it("a restore point brings the chosen default back", () => {
    const store = sampleStore();
    store.dispatch(setDefaultWritingLanguage("en-US"));
    const { vault, cvData } = store.getState();
    const point = toSavedState(vault, cvData.metaData, cvData.style, [], []);

    store.dispatch(setDefaultWritingLanguage("en-GB"));
    loadCvFileIntoStore(store.dispatch, migrateCvFile(JSON.parse(point.vault)));
    expect(store.getState().vault.defaultWritingLanguage).toBe("en-US");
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
