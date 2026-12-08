// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { JobHeadline } from "@pages/editor-page/sections/job-headline";
import { sampleStore, stubAiServer } from "@pages/workspace/ai-test-helpers";
import {
  activeVariantSelector,
  setJobHeadlines,
  setTitleScores,
} from "@store/jobs/jobs-slice";
import { setVault, vaultSelector } from "@store/vault/vault-slice";
import { AppStore } from "@store/store-helper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(
  options: string[] = ["Frontend developer", "Designer"],
  chosen?: string[]
): AppStore {
  stubAiServer();
  const store = sampleStore();
  const vault = vaultSelector(store.getState());
  store.dispatch(
    setVault({
      ...vault,
      profile: {
        ...vault.profile,
        headline: "Software Developer",
        headlineOptions: options,
      },
    })
  );
  if (chosen) {
    store.dispatch(setJobHeadlines({ jobId: "main", headlines: chosen }));
  }
  render(
    <Provider store={store}>
      <JobHeadline />
    </Provider>
  );
  return store;
}

const headlines = (store: AppStore): string[] | undefined =>
  activeVariantSelector(store.getState()).headlines;

const box = (title: string): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>("checkbox", { name: `Show ${title}` });

const button = (name: string): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>("button", { name });

function listed(): string[] {
  return within(screen.getByRole("table", { name: "Job titles for this job" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[1].textContent ?? "");
}

describe("several job titles (#630)", () => {
  it("starts with the main title ticked and no order buttons", () => {
    setup();
    expect(box("Software Developer").checked).toBe(true);
    expect(box("Designer").checked).toBe(false);
    expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
  });

  it("adds titles after the ones already ticked", () => {
    const store = setup();
    fireEvent.click(box("Designer"));
    expect(headlines(store)).toEqual(["Software Developer", "Designer"]);
    expect(listed().slice(0, 2)).toEqual(["Software Developer", "Designer"]);
  });

  it("changes the order with the arrows, without unticking", () => {
    const store = setup(undefined, ["Software Developer", "Designer"]);
    expect(button("Move Software Developer up").disabled).toBe(true);
    expect(button("Move Designer down").disabled).toBe(true);
    fireEvent.click(button("Move Designer up"));
    expect(headlines(store)).toEqual(["Designer", "Software Developer"]);
    fireEvent.click(button("Move Designer down"));
    expect(headlines(store)).toEqual(["Software Developer", "Designer"]);
  });

  it("falls back to the main title when the last tick goes", () => {
    const store = setup(undefined, ["Designer"]);
    fireEvent.click(box("Designer"));
    expect(headlines(store)).toBeUndefined();
    expect(box("Software Developer").checked).toBe(true);
    fireEvent.click(box("Software Developer"));
    expect(headlines(store)).toBeUndefined();
    expect(box("Software Developer").checked).toBe(true);
  });

  it("stores nothing for the main title alone, so vault edits are followed", () => {
    const store = setup(undefined, ["Software Developer", "Designer"]);
    fireEvent.click(box("Designer"));
    expect(headlines(store)).toBeUndefined();
  });

  it("keeps a chosen title that is no longer in the vault, so it can be unticked", () => {
    const store = setup([], ["Old title"]);
    expect(box("Old title").checked).toBe(true);
    fireEvent.click(box("Old title"));
    expect(headlines(store)).toBeUndefined();
  });

  it("lists the unticked titles best first, under the ticked ones", () => {
    const store = setup();
    act(() => {
      store.dispatch(
        setTitleScores({
          jobId: "main",
          scores: [
            { title: "Frontend developer", relevance: 20, reason: "" },
            { title: "Designer", relevance: 90, reason: "" },
          ],
        })
      );
    });
    expect(listed()).toEqual([
      "Software Developer",
      "Designer",
      "Frontend developer",
    ]);
  });
});
