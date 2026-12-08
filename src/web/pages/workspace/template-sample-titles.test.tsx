// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { sampleStore } from "@pages/workspace/ai-test-helpers";
import { TemplateSample } from "@pages/workspace/template-section-styles";
import { setTitleDelimiter } from "@store/cv-data/cv-data-slice";
import { activeVariantSelector, setJobHeadlines } from "@store/jobs/jobs-slice";
import { updateProfile } from "@store/vault/vault-slice";

afterEach(cleanup);

const paper = (): string =>
  screen.getByTestId("sample-cv").textContent.replaceAll(" ", " ");

describe("job titles on the template's sample CV (#630)", () => {
  it("shows all of them with the template's sign, whatever the job picked", () => {
    const store = sampleStore();
    store.dispatch(
      updateProfile({
        headline: "Software Developer",
        headlineOptions: ["Designer", "Writer"],
      })
    );
    store.dispatch(setJobHeadlines({ jobId: "main", headlines: ["Designer"] }));
    render(
      <Provider store={store}>
        <TemplateSample />
      </Provider>
    );
    expect(paper()).toContain("Software Developer | Designer | Writer");
    act(() => {
      store.dispatch(setTitleDelimiter("·"));
    });
    expect(paper()).toContain("Software Developer · Designer · Writer");
    // the job keeps its own choice
    expect(activeVariantSelector(store.getState()).headlines).toEqual([
      "Designer",
    ]);
  });
});
