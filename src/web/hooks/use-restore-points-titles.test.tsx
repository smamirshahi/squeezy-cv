// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { ReactNode } from "react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import oldJob from "@fixtures/job-v3.json";
import oldTemplate from "@fixtures/template-v2.json";
import sample from "@fixtures/sample-cv.json";
import { useRestorePoints } from "@hooks/use-restore-points";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { activeJobSelector } from "@store/jobs/jobs-slice";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";

afterEach(cleanup);

describe("going back to a point taken before several job titles (#630)", () => {
  it("upgrades the old job, so its title is kept", async () => {
    const store: AppStore = configureStore({ reducer: rootReducer });
    const { result } = renderHook(() => useRestorePoints(false), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    });
    await act(() =>
      result.current.goBackTo({
        id: "old",
        name: "Old",
        kind: "session",
        at: 0,
        state: {
          vault: JSON.stringify(migrateCvFile(sample)),
          templates: { "old-template": JSON.stringify(oldTemplate) },
          jobs: { "old-job": JSON.stringify(oldJob) },
        },
      })
    );
    expect(activeJobSelector(store.getState()).headlines).toEqual([
      "Frontend developer",
    ]);
  });
});
