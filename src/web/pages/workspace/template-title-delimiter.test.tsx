// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { sampleStore } from "@pages/workspace/ai-test-helpers";
import { SectionProperties } from "@pages/workspace/template-section-properties";
import { styleSelector } from "@store/cv-data/cv-data-slice";

afterEach(cleanup);

describe("the sign between job titles (#630)", () => {
  it("is a bar until the template says otherwise", () => {
    const store = sampleStore();
    render(
      <Provider store={store}>
        <SectionProperties id="personalInfo" section={undefined} />
      </Provider>
    );
    expect(
      screen.getByRole("button", { name: "Bar |" }).getAttribute("aria-pressed")
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Dot ·" }));
    expect(styleSelector(store.getState()).titleDelimiter).toBe("·");
  });
});
