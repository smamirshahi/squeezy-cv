import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_RESTORE_POINTS,
  RestorePoint,
} from "@store/restore-points/restore-points";
import {
  addRestorePoint,
  deleteRestorePoints,
  loadRestorePoints,
  removeRestorePoints,
} from "@store/restore-points/restore-points-db";

function point(
  id: string,
  at: number,
  kind: RestorePoint["kind"]
): RestorePoint {
  return {
    id,
    name: id,
    kind,
    at,
    state: { vault: "{}", templates: {}, jobs: {} },
  };
}

beforeEach(async () => {
  await deleteRestorePoints();
});

describe("restore points database", () => {
  it("keeps points and lists the newest first", async () => {
    await addRestorePoint(point("old", 1, "session"));
    await addRestorePoint(point("new", 2, "manual"));
    expect((await loadRestorePoints()).map((p) => p.id)).toEqual([
      "new",
      "old",
    ]);
  });

  it("keeps at most the limit, dropping the oldest automatic points", async () => {
    await addRestorePoint(point("mine", 0, "manual"));
    for (let i = 1; i <= MAX_RESTORE_POINTS; i++) {
      await addRestorePoint(point(`auto-${i}`, i, "session"));
    }
    const ids = (await loadRestorePoints()).map((p) => p.id);
    expect(ids).toHaveLength(MAX_RESTORE_POINTS);
    expect(ids).toContain("mine");
    expect(ids).not.toContain("auto-1");
  });

  it("deletes chosen points and leaves the others", async () => {
    await addRestorePoint(point("a", 1, "manual"));
    await addRestorePoint(point("b", 2, "manual"));
    await removeRestorePoints(["a"]);
    expect((await loadRestorePoints()).map((p) => p.id)).toEqual(["b"]);
  });

  it("deletes everything", async () => {
    await addRestorePoint(point("a", 1, "manual"));
    await deleteRestorePoints();
    expect(await loadRestorePoints()).toEqual([]);
  });
});
