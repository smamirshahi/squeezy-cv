// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { sampleStore } from "@pages/workspace/ai-test-helpers";
import { SectionProperties } from "@pages/workspace/template-section-properties";
import { styleSelector } from "@store/cv-data/cv-data-slice";
import { AppStore } from "@store/store-helper";
import { updateProfile } from "@store/vault/vault-slice";

afterEach(cleanup);

function setup(headlineOptions: string[]): AppStore {
  const store = sampleStore();
  store.dispatch(
    updateProfile({ headline: "Software Developer", headlineOptions })
  );
  render(
    <Provider store={store}>
      <SectionProperties id="personalInfo" section={undefined} />
    </Provider>
  );
  return store;
}

const card = (): HTMLElement | null =>
  screen.queryByRole("radiogroup", { name: "Between job titles" });

const choice = (name: RegExp): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>("radio", { name });

describe("the sign between job titles (#630)", () => {
  it("is not offered with one title; blanks and repeats do not count", () => {
    setup([]);
    expect(card()).toBeNull();
    cleanup();
    setup(["  ", "Software Developer"]);
    expect(card()).toBeNull();
    expect(screen.queryByText("Job titles")).toBeNull();
  });

  it("shows every title of the vault with each sign", () => {
    setup(["Designer", "Writer"]);
    const labels = screen
      .getAllByRole("radio")
      .map((radio) =>
        (radio.closest("label")?.textContent ?? "").replaceAll(" ", " ")
      );
    expect(labels).toEqual([
      "Bar |Software Developer | Designer | Writer",
      "Dot ·Software Developer · Designer · Writer",
      "Slash /Software Developer / Designer / Writer",
      "Comma ,Software Developer, Designer, Writer",
    ]);
    expect(
      screen.getByText(/You decide later which titles suit each job/)
    ).toBeTruthy();
  });

  it("is a bar until the template says otherwise", () => {
    const store = setup(["Designer"]);
    expect(choice(/^Bar/).checked).toBe(true);
    fireEvent.click(choice(/^Dot/));
    expect(styleSelector(store.getState()).titleDelimiter).toBe("·");
    expect(choice(/^Dot/).checked).toBe(true);
  });

  it("keeps the saved sign while there is only one title", () => {
    const store = setup(["Designer"]);
    fireEvent.click(choice(/^Slash/));
    act(() => {
      store.dispatch(updateProfile({ headlineOptions: [] }));
    });
    expect(card()).toBeNull();
    expect(styleSelector(store.getState()).titleDelimiter).toBe("/");
    act(() => {
      store.dispatch(updateProfile({ headlineOptions: ["Designer"] }));
    });
    expect(choice(/^Slash/).checked).toBe(true);
  });
});
