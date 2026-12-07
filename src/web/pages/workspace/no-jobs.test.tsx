// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { NoJobs } from "@pages/workspace/no-jobs";
import { rootReducer } from "@store/store";

afterEach(cleanup);

describe("NoJobs", () => {
  it("sends the user to the job application first, without a dialog", () => {
    render(
      <Provider store={configureStore({ reducer: rootReducer })}>
        <NoJobs />
      </Provider>
    );
    expect(screen.getByText("Start with the job application")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Go to Apply" });
    expect(link.getAttribute("href")).toBe("/jobs?view=details");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
