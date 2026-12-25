import { describe, expect, it } from "vitest";
import { SavedState } from "@store/persistence/persistence-logic";
import {
  RestorePoint,
  describeAge,
  describeLoss,
  isSameState,
  pointsToDrop,
} from "@store/restore-points/restore-points";

function vaultText(
  sections: { id: string; title: string; items: { id: string; v: string }[] }[],
  profile = "A"
): string {
  return JSON.stringify({
    metaData: {},
    vault: { profile: { name: profile }, sections },
    style: {},
  });
}

function state(
  sections: Parameters<typeof vaultText>[0],
  templates: Record<string, string> = {},
  jobs: Record<string, string> = {},
  profile = "A"
): SavedState {
  return { vault: vaultText(sections, profile), templates, jobs };
}

const work = (items: { id: string; v: string }[]) => ({
  id: "exp",
  title: "Work Experience",
  items,
});

function point(
  id: string,
  at: number,
  kind: RestorePoint["kind"]
): RestorePoint {
  return { id, name: id, kind, at, state: state([]) };
}

describe("describeLoss", () => {
  it("is empty when nothing differs", () => {
    const same = state([work([{ id: "1", v: "a" }])]);
    expect(describeLoss(same, same)).toEqual([]);
  });

  it("counts items changed back, going away and coming back per section", () => {
    const current = state([
      work([
        { id: "1", v: "edited" },
        { id: "2", v: "new since" },
      ]),
    ]);
    const old = state([
      work([
        { id: "1", v: "original" },
        { id: "3", v: "deleted since" },
      ]),
    ]);
    expect(describeLoss(current, old)).toEqual([
      {
        area: "Work Experience",
        text: "1 item changed back, 1 item goes away, 1 item comes back",
      },
    ]);
  });

  it("names main info, templates and jobs", () => {
    const current = state(
      [],
      { t1: JSON.stringify({ name: "Clean" }) },
      { j1: JSON.stringify({ name: "Ocean Tech" }) },
      "Changed"
    );
    const old = state(
      [],
      {
        t1: JSON.stringify({ name: "Clean", x: 1 }),
        t2: JSON.stringify({ name: "Old look" }),
      },
      {},
      "A"
    );
    expect(describeLoss(current, old)).toEqual([
      { area: "Main info, links and page style", text: "changed back" },
      {
        area: "Templates",
        text: "“Clean” changed back; “Old look” comes back",
      },
      { area: "Jobs", text: "“Ocean Tech” goes away" },
    ]);
  });
});

describe("pointsToDrop", () => {
  it("drops nothing while there is room", () => {
    expect(pointsToDrop([point("a", 1, "session")], 2)).toEqual([]);
  });

  it("drops the oldest automatic points first and keeps the user's own", () => {
    const points = [
      point("manual-old", 1, "manual"),
      point("auto-old", 2, "session"),
      point("auto-new", 3, "before-restore"),
    ];
    expect(pointsToDrop(points, 2).map((p) => p.id)).toEqual(["auto-old"]);
    expect(pointsToDrop(points, 1).map((p) => p.id)).toEqual([
      "auto-old",
      "auto-new",
    ]);
  });

  it("drops the oldest manual point only when nothing automatic is left", () => {
    const points = [
      point("m1", 1, "manual"),
      point("m2", 2, "manual"),
      point("m3", 3, "manual"),
    ];
    expect(pointsToDrop(points, 2).map((p) => p.id)).toEqual(["m1"]);
  });
});

describe("describeAge and isSameState", () => {
  const now = Date.UTC(2026, 11, 1, 12, 0, 0);
  it("says just now, minutes and hours", () => {
    expect(describeAge(now - 20_000, now)).toBe("just now");
    expect(describeAge(now - 12 * 60_000, now)).toBe("12 min ago");
    expect(describeAge(now - 3 * 3_600_000, now)).toBe("3 h ago");
  });

  it("compares states by content", () => {
    expect(isSameState(state([]), state([]))).toBe(true);
    expect(isSameState(state([]), state([], {}, {}, "B"))).toBe(false);
  });
});

describe("companies in restore points", () => {
  const base = { vault: "{}", templates: {}, jobs: {} };
  const acme = { a: JSON.stringify({ name: "Acme" }) };

  it("says which companies go away or come back", () => {
    expect(
      describeLoss({ ...base, companies: acme }, { ...base, companies: {} })
    ).toEqual([{ area: "Companies", text: "“Acme” goes away" }]);
    expect(
      describeLoss({ ...base, companies: {} }, { ...base, companies: acme })
    ).toEqual([{ area: "Companies", text: "“Acme” comes back" }]);
  });

  it("leaves companies alone for a point from before they existed", () => {
    expect(describeLoss({ ...base, companies: acme }, base)).toEqual([]);
  });
});
