// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import sample from "@fixtures/sample-cv.json";
import { RestorePointsDialog } from "@pages/workspace/restore-points-dialog";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { setVariants } from "@store/jobs/jobs-slice";
import { setStorageStatus } from "@store/persistence/persistence-slice";
import { deleteRestorePoints } from "@store/restore-points/restore-points-db";
import { rootReducer } from "@store/store";
import { AppStore } from "@store/store-helper";
import { setVault, updateProfile } from "@store/vault/vault-slice";

const file = migrateCvFile(sample);

beforeEach(async () => {
  await deleteRestorePoints();
});
afterEach(cleanup);

function setup(): AppStore {
  const store: AppStore = configureStore({ reducer: rootReducer });
  store.dispatch(setVault(file.vault));
  store.dispatch(setVariants([createDefaultVariant(file, "main")]));
  store.dispatch(setStorageStatus({ status: "ready" }));
  render(
    <Provider store={store}>
      <RestorePointsDialog isOpen onClose={() => undefined} />
    </Provider>
  );
  return store;
}

describe("RestorePointsDialog", () => {
  it("starts empty and explains what a restore point is", async () => {
    setup();
    expect(await screen.findByText("No restore points yet.")).toBeTruthy();
    expect(screen.getByText(/saved automatically/)).toBeTruthy();
  });

  it("captures a named point, then goes back to it after saying what changes", async () => {
    const store = setup();
    fireEvent.change(screen.getByLabelText("Name (optional)"), {
      target: { value: "Before my edits" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    expect(await screen.findByText("Before my edits")).toBeTruthy();

    act(() => {
      store.dispatch(updateProfile({ fullName: "Somebody Else" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByText("Go back to “Before my edits”?")).toBeTruthy();
    expect(screen.getByText("Main info, links and page style:")).toBeTruthy();
    expect(
      screen.getByText(/CVs you already sent are not changed/)
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Go back to this version" })
    );
    await waitFor(() =>
      expect(store.getState().vault.profile.fullName).toBe(
        file.vault.profile.fullName
      )
    );
    // the version it left is kept, so going back can be undone
    expect(await screen.findByText("Before going back")).toBeTruthy();
  });

  it("keeping the current version changes nothing", async () => {
    const store = setup();
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    await screen.findByRole("button", { name: "Go back" });
    act(() => {
      store.dispatch(updateProfile({ fullName: "Somebody Else" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Keep my current version" })
    );
    expect(store.getState().vault.profile.fullName).toBe("Somebody Else");
  });

  it("says when going back would change nothing", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go back" }));
    expect(screen.getByText(/Nothing would change/)).toBeTruthy();
  });

  it("cannot go back while the CV cannot be saved", async () => {
    const store = setup();
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    await screen.findByRole("button", { name: "Go back" });
    act(() => {
      store.dispatch(setStorageStatus({ status: "offline" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(
      screen
        .getByRole<HTMLButtonElement>("button", {
          name: "Go back to this version",
        })
        .hasAttribute("disabled")
    ).toBe(true);
  });

  it("explains how many are kept and for how long", async () => {
    setup();
    await screen.findByText("No restore points yet.");
    expect(screen.getByText(/Up to 20 are kept/)).toBeTruthy();
    expect(screen.getByText(/no time limit/)).toBeTruthy();
  });

  it("deletes one restore point after asking, and keeps it when told to", async () => {
    setup();
    fireEvent.change(screen.getByLabelText("Name (optional)"), {
      target: { value: "Throw away" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    await screen.findByText("Throw away");

    fireEvent.click(screen.getByRole("button", { name: "Delete Throw away" }));
    expect(screen.getByText("Delete “Throw away”?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.getByText("Throw away")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete Throw away" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByText("Deleted “Throw away”.");
    expect(
      screen.queryByRole("button", { name: "Delete Throw away" })
    ).toBeNull();
  });

  it("deletes all restore points after asking", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Capture now" }));
    await screen.findByRole("button", { name: "Go back" });
    fireEvent.click(screen.getByRole("button", { name: "Delete all" }));
    expect(screen.getByText("Delete all restore points?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByText("All restore points deleted.");
    expect(await screen.findByText("No restore points yet.")).toBeTruthy();
  });
});
