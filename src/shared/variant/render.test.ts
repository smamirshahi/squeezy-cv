import { describe, expect, it } from "vitest";
import sample from "@fixtures/sample-cv.json";
import { Variant } from "@custom-types/variant-types";
import { Vault } from "@custom-types/vault-types";
import { migrateCvFile } from "@shared/vault/migrate-vault";
import { singleColumnLayout } from "@shared/vault/page-structure";
import {
  jobBullets,
  render,
  RenderedPart,
  sortItemsByVariant,
} from "@shared/variant/render";
import {
  createDefaultVariant,
  computeBulletOrders,
  computeItemOrders,
  computeOrders,
  createVariant,
  copyJob,
  generatedBulletsChange,
  updateBulletSelection,
  updateItemSelection,
} from "@shared/variant/variant-utils";

const file = migrateCvFile(sample);
const vault: Vault = file.vault;

function sectionPart(
  parts: RenderedPart[],
  id: string
): Extract<RenderedPart, { kind: "section" }> | undefined {
  return parts.find(
    (part): part is Extract<RenderedPart, { kind: "section" }> =>
      part.kind === "section" && part.id === id
  );
}

function allParts(doc: ReturnType<typeof render>): RenderedPart[] {
  return [...doc.columns.fullWidth, ...doc.columns.left, ...doc.columns.right];
}

function sectionWithBullets(): {
  section: Vault["sections"][number];
  item: Vault["sections"][number]["items"][number];
} {
  for (const section of vault.sections) {
    const item = section.items.find((i) => i.bullets.length > 0);
    if (item) {
      return { section, item };
    }
  }
  throw new Error("fixture needs an item with bullets");
}

function firstSectionWithItems(count: number): Vault["sections"][number] {
  const section = vault.sections.find((s) => s.items.length >= count);
  if (!section) {
    throw new Error("fixture needs a section with enough items");
  }
  return section;
}

function base(): Variant {
  return createVariant(vault, file.style, "v1", "Base");
}

describe("render", () => {
  it("shows every item in vault order by default and keeps the header", () => {
    const doc = render(vault, base());
    const section = firstSectionWithItems(2);
    const rendered = sectionPart(allParts(doc), section.id);

    expect(rendered?.items.map((i) => i.id)).toEqual(
      section.items.filter((i) => i.shouldShow).map((i) => i.id)
    );
    expect(doc.columns.fullWidth[0].kind).toBe("personalInfo");
    expect(doc.columns.fullWidth[1].kind).toBe("contactInfo");
  });

  it("hides items hidden in the variant without touching the vault", () => {
    const section = firstSectionWithItems(2);
    const hiddenId = section.items[0].id;
    const before = JSON.stringify(vault);
    const variant = updateItemSelection(base(), hiddenId, { isVisible: false });

    const rendered = sectionPart(allParts(render(vault, variant)), section.id);

    expect(rendered?.items.map((i) => i.id)).not.toContain(hiddenId);
    expect(JSON.stringify(vault)).toBe(before);
  });

  it("orders items by their order value, unordered ones after", () => {
    const section = firstSectionWithItems(2);
    const [first, second] = section.items;
    const variant = updateItemSelection(base(), second.id, {
      isVisible: true,
      order: 0,
    });

    const ids = sectionPart(
      allParts(render(vault, variant)),
      section.id
    )?.items.map((i) => i.id);

    expect(ids?.[0]).toBe(second.id);
    expect(ids).toContain(first.id);
  });

  it("uses the chosen wording and falls back to text when it is missing", () => {
    const { section, item } = sectionWithBullets();
    const bullet = item.bullets[0];
    const customVault: Vault = structuredClone(vault);
    const target = customVault.sections
      .flatMap((s) => s.items)
      .find((i) => i.id === item.id);
    if (!target) {
      throw new Error("item missing");
    }
    target.bullets[0].alt = { short: "SHORT" };

    function pick(wording: "short" | "long"): string | undefined {
      return sectionPart(
        allParts(
          render(
            customVault,
            updateItemSelection(base(), item.id, {
              isVisible: true,
              bullets: { [bullet.id]: { isVisible: true, wording } },
            })
          )
        ),
        section.id
      )
        ?.items.find((i) => i.id === item.id)
        ?.bullets.find((b) => b.id === bullet.id)?.text;
    }

    expect(pick("short")).toBe("SHORT");
    expect(pick("long")).toBe(bullet.text);
  });

  it("hides a single bullet", () => {
    const { section, item } = sectionWithBullets();
    const variant = updateItemSelection(base(), item.id, {
      isVisible: true,
      bullets: { [item.bullets[0].id]: { isVisible: false } },
    });

    const rendered = sectionPart(
      allParts(render(vault, variant)),
      section.id
    )?.items.find((i) => i.id === item.id);

    expect(rendered?.bullets.map((b) => b.id)).not.toContain(
      item.bullets[0].id
    );
    expect(rendered?.bullets.length).toBe(item.bullets.length - 1);
  });

  it("leaves out sections with no visible item and drops unknown layout ids", () => {
    const section = firstSectionWithItems(1);
    let variant = base();
    for (const item of section.items) {
      variant = updateItemSelection(variant, item.id, { isVisible: false });
    }
    variant = {
      ...variant,
      layout: { ...variant.layout, right: [...variant.layout.right, "gone"] },
    };

    const parts = allParts(render(vault, variant));

    expect(sectionPart(parts, section.id)).toBeUndefined();
    expect(parts.some((p) => p.id === "gone")).toBe(false);
  });

  it("keeps the header but does not draw sections the layout does not place", () => {
    const variant = {
      ...base(),
      layout: { fullWidth: [], left: [], right: [] },
    };
    const ids = allParts(render(vault, variant)).map((p) => p.id);
    expect(ids).toContain("personalInfo");
    expect(ids).not.toContain(firstSectionWithItems(1).id);
  });

  it("gives a duplicate new ids but the same output", () => {
    const original = updateItemSelection(
      base(),
      firstSectionWithItems(1).items[0].id,
      { isVisible: false }
    );
    const copy = copyJob(original, "v2", "Copy");

    expect(copy.id).toBe("v2");
    expect(copy.name).toBe("Copy");
    expect(render(vault, copy)).toEqual(render(vault, original));

    // independent: changing the copy leaves the original alone
    const changed = updateItemSelection(copy, "x", { isVisible: false });
    expect(original.selection.x).toBeUndefined();
    expect(changed.selection.x).toBeDefined();
  });

  it("does not change its input and is repeatable", () => {
    const variant = base();
    const snapshot = JSON.stringify([vault, variant]);
    expect(render(vault, variant)).toEqual(render(vault, variant));
    expect(JSON.stringify([vault, variant])).toBe(snapshot);
  });
});

describe("right to work position", () => {
  const withVisa = (
    style: Partial<Variant["style"]>
  ): ReturnType<typeof render> => {
    const variant = base();
    return render(
      {
        ...vault,
        profile: { ...vault.profile, rightToWork: " Skilled Worker visa " },
      },
      { ...variant, style: { ...variant.style, ...style } }
    );
  };
  const headerProfile = (doc: ReturnType<typeof render>): string | undefined =>
    allParts(doc).flatMap((part) =>
      part.kind === "personalInfo" ? [part.profile.rightToWork] : []
    )[0];

  it("keeps the line in the header by default", () => {
    const doc = withVisa({ shouldShowRightToWork: true });
    expect(headerProfile(doc)).toBe(" Skilled Worker visa ");
    expect(doc.additionalInfo).toBeUndefined();
  });

  it("moves the line to the Additional information block at the bottom", () => {
    const doc = withVisa({
      shouldShowRightToWork: true,
      rightToWorkPosition: "bottom",
    });
    expect(headerProfile(doc)).toBeUndefined();
    expect(doc.additionalInfo).toEqual({
      title: "Additional information",
      lines: ["Right to work: Skilled Worker visa"],
    });
  });

  it("draws no block when the line is off or empty", () => {
    expect(
      withVisa({ rightToWorkPosition: "bottom" }).additionalInfo
    ).toBeUndefined();
    const empty = render(
      { ...vault, profile: { ...vault.profile, rightToWork: "  " } },
      {
        ...base(),
        style: {
          ...base().style,
          shouldShowRightToWork: true,
          rightToWorkPosition: "bottom",
        },
      }
    );
    expect(empty.additionalInfo).toBeUndefined();
  });
});

describe("createDefaultVariant", () => {
  it("hides what was hidden in the file and takes style and title from it", () => {
    const hidden = structuredClone(file);
    const item = hidden.vault.sections.flatMap((s) => s.items)[0];
    item.shouldShow = false;

    const variant = createDefaultVariant(hidden, "main");

    expect(variant.selection[item.id]).toEqual({ isVisible: false });
    expect(variant.style).toEqual(file.style);
    expect(variant.name).toBe(file.metaData.title || "Default");
    expect(
      allParts(render(hidden.vault, variant)).flatMap((p) =>
        p.kind === "section" ? p.items.map((i) => i.id) : []
      )
    ).not.toContain(item.id);
  });

  it("uses the given layout", () => {
    const layout = { fullWidth: ["personalInfo"], left: [], right: [] };
    expect(createDefaultVariant(file, "main", layout).layout).toEqual(layout);
  });
});

describe("computeItemOrders", () => {
  it("moves an item to a position and numbers all items of the section", () => {
    const section = firstSectionWithItems(2);
    const ids = section.items.map((i) => i.id);
    const last = ids[ids.length - 1];

    const orders = computeItemOrders(section.items, base(), last, 0);

    expect(Object.keys(orders).sort()).toEqual([...ids].sort());
    expect(orders[last]).toBe(0);

    let variant = base();
    for (const [id, order] of Object.entries(orders)) {
      variant = updateItemSelection(variant, id, { order });
    }
    expect(sortItemsByVariant(section.items, variant.selection)[0].id).toBe(
      last
    );
  });

  it("ignores unknown items and clamps the position", () => {
    const section = firstSectionWithItems(2);
    expect(computeItemOrders(section.items, base(), "nope", 0)).toEqual({});
    const first = section.items[0].id;
    expect(computeItemOrders(section.items, base(), first, 99)[first]).toBe(
      section.items.length - 1
    );
  });
});

describe("updateBulletSelection", () => {
  it("merges into the existing choice without changing the input", () => {
    const original = base();
    const next = updateBulletSelection(original, "i", "b", {
      wording: "short",
    });
    const again = updateBulletSelection(next, "i", "b", { isVisible: false });

    expect(next.selection.i.bullets?.b).toEqual({
      isVisible: true,
      wording: "short",
    });
    expect(again.selection.i.bullets?.b).toEqual({
      isVisible: false,
      wording: "short",
    });
    expect(original.selection.i).toBeUndefined();
  });
});

describe("bullet order", () => {
  it("shows bullets in the variant's order, unordered ones after, hidden ones skipped", () => {
    const { section, item } = sectionWithBullets();
    const ids = item.bullets.map((b) => b.id);
    if (ids.length < 2) {
      throw new Error("fixture needs an item with two bullets");
    }
    const last = ids[ids.length - 1];

    let variant = base();
    for (const [id, order] of Object.entries(
      computeBulletOrders(item, variant, last, 0)
    )) {
      variant = updateBulletSelection(variant, item.id, id, { order });
    }
    const shown = sectionPart(allParts(render(vault, variant)), section.id)
      ?.items.find((i) => i.id === item.id)
      ?.bullets.map((b) => b.id);

    expect(shown?.[0]).toBe(last);
    expect([...(shown ?? [])].sort()).toEqual([...ids].sort());

    variant = updateBulletSelection(variant, item.id, last, {
      isVisible: false,
    });
    const hidden = sectionPart(allParts(render(vault, variant)), section.id)
      ?.items.find((i) => i.id === item.id)
      ?.bullets.map((b) => b.id);
    expect(hidden).not.toContain(last);
  });
});

describe("computeOrders", () => {
  it.each([
    ["to the front", ["a", "b", "c"], "c", 0, { c: 0, a: 1, b: 2 }],
    ["to the end", ["a", "b", "c"], "a", 2, { b: 0, c: 1, a: 2 }],
    ["to the middle", ["a", "b", "c"], "a", 1, { b: 0, a: 1, c: 2 }],
    ["clamped past the end", ["a", "b"], "a", 9, { b: 0, a: 1 }],
    ["clamped before the start", ["a", "b"], "b", -3, { b: 0, a: 1 }],
    ["unknown id", ["a", "b"], "x", 0, {}],
  ])("%s", (_name, ids, id, toIndex, expected) => {
    expect(computeOrders(ids, id, toIndex)).toEqual(expected);
  });
});

describe("skill levels", () => {
  it("renders stored levels even when legacy data disables tracking", () => {
    const rated: Vault = {
      ...vault,
      sections: vault.sections.map((section) =>
        section.type === "skills"
          ? {
              ...section,
              items: section.items.map((item) => ({
                ...item,
                bullets: item.bullets.map((b) => ({ ...b, rating: 4 })),
              })),
            }
          : section
      ),
    };
    const variant = createDefaultVariant(file, "main");
    const skills = rated.sections.find((s) => s.type === "skills")!;
    const on = sectionPart(allParts(render(rated, variant)), skills.id)!;
    expect(on.items[0].bullets[0].rating).toBe(4);

    const off: Vault = {
      ...rated,
      sections: rated.sections.map((s) =>
        s.id === skills.id ? { ...s, tracksLevel: false } : s
      ),
    };
    const stillShown = sectionPart(allParts(render(off, variant)), skills.id)!;
    expect(stillShown.items[0].bullets[0].rating).toBe(4);
    expect(
      off.sections.find((s) => s.id === skills.id)!.items[0].bullets[0].rating
    ).toBe(4);
  });
});

describe("skill display (variant)", () => {
  const ratings = [5, 3, 0];
  function ratedVault(): Vault {
    return {
      ...vault,
      sections: vault.sections.map((section) =>
        section.type === "skills"
          ? {
              ...section,
              items: section.items.map((item) => ({
                ...item,
                bullets: item.bullets.map((b, i) => ({
                  ...b,
                  rating: ratings[i % ratings.length],
                })),
              })),
            }
          : section
      ),
    };
  }
  function skills(doc: ReturnType<typeof render>, v: Vault) {
    const id = v.sections.find((s) => s.type === "skills")!.id;
    return sectionPart(allParts(doc), id)!;
  }

  it("passes display and columns to the section; no choice keeps the earlier look", () => {
    const v = ratedVault();
    const base = createDefaultVariant(file, "main");
    expect(skills(render(v, base), v).skillStyle).toEqual({ columns: 1 });
    const chosen = {
      ...base,
      skillDisplay: "bars",
      skillColumns: 2,
    } as Variant;
    expect(skills(render(v, chosen), v).skillStyle).toEqual({
      display: "bars",
      columns: 2,
    });
  });

  it("minimum level hides lower and unrated skills in this variant only", () => {
    const v = ratedVault();
    const variant = { ...createDefaultVariant(file, "main"), skillMinLevel: 4 };
    const shown = skills(render(v, variant), v).items.flatMap((i) => i.bullets);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((b) => (b.rating ?? 0) >= 4)).toBe(true);
    const all = skills(
      render(v, createDefaultVariant(file, "main")),
      v
    ).items.flatMap((i) => i.bullets).length;
    expect(shown.length).toBeLessThan(all);
  });

  it("legacy tracking settings do not override the variant skill style or level filter", () => {
    const rated = ratedVault();
    const v: Vault = {
      ...rated,
      sections: rated.sections.map((section) =>
        section.type === "skills" ? { ...section, tracksLevel: false } : section
      ),
    };
    const variant = {
      ...createDefaultVariant(file, "main"),
      skillDisplay: "stars",
      skillMinLevel: 5,
    } as Variant;
    const part = skills(render(v, variant), v);
    expect(part.skillStyle?.display).toBe("stars");
    const bullets = part.items.flatMap((i) => i.bullets);
    expect(bullets.length).toBeGreaterThan(0);
    expect(bullets.every((bullet) => bullet.rating === 5)).toBe(true);
  });

  it("flat grouping merges the groups into one list, highest level first, in this variant only", () => {
    const v = ratedVault();
    const variant = {
      ...createDefaultVariant(file, "main"),
      skillGroupBy: "level",
    } as Variant;
    const part = skills(render(v, variant), v);
    expect(part.items).toHaveLength(1);
    expect(part.items[0].fields.category).toBeUndefined();
    const levels = part.items[0].bullets.map((b) => b.rating ?? 0);
    expect(levels).toEqual([...levels].sort((a, b) => b - a));
    const normal = skills(render(v, createDefaultVariant(file, "main")), v);
    expect(normal.items.length).toBeGreaterThan(1);
  });
});

describe("hidden sections", () => {
  it("leaves out the sections a job hides, and shows them again when it does not", () => {
    const variant = createDefaultVariant(file, "hide");
    const target = vault.sections.find((s) => s.id === "experience");
    expect(target).toBeDefined();
    expect(
      allParts(render(vault, variant)).some((p) => p.id === "experience")
    ).toBe(true);

    const hidden = { ...variant, hiddenSections: ["experience"] };
    const parts = allParts(render(vault, hidden));
    expect(parts.some((p) => p.id === "experience")).toBe(false);
    // the others and the header stay
    expect(parts.some((p) => p.id === "personalInfo")).toBe(true);
    expect(parts.some((p) => p.id === "education")).toBe(true);
    // the vault is untouched
    expect(vault.sections.some((s) => s.id === "experience")).toBe(true);
  });
});

describe("links", () => {
  function linksOf(variant: Variant): string[] {
    const part = allParts(render(vault, variant)).find(
      (p) => p.kind === "contactInfo"
    );
    if (part?.kind !== "contactInfo") {
      throw new Error("no contact part");
    }
    return part.links.map((l) => l.id);
  }

  it("keeps the vault order by default and follows the job's order", () => {
    const variant = createDefaultVariant(file, "links");
    const ids = vault.links.map((l) => l.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(linksOf(variant)).toEqual(ids);
    const reversed = [...ids].reverse();
    expect(linksOf({ ...variant, linkOrder: reversed })).toEqual(reversed);
    // a link the order does not list comes last
    expect(linksOf({ ...variant, linkOrder: [ids[1]] })).toEqual([
      ids[1],
      ...ids.filter((id) => id !== ids[1]),
    ]);
  });

  it("draws no links when the template hides them", () => {
    const variant = createDefaultVariant(file, "links");
    expect(
      linksOf({
        ...variant,
        style: { ...variant.style, shouldShowLinks: false },
      })
    ).toEqual([]);
  });
});

describe("job title", () => {
  function headlineOf(variant: Variant, v: Vault = vault): string | undefined {
    const part = allParts(render(v, variant)).find(
      (p) => p.kind === "personalInfo"
    );
    if (part?.kind !== "personalInfo") {
      throw new Error("no personal info part");
    }
    return part.profile.headline;
  }

  it("uses the vault's job title unless the job picked another", () => {
    const variant = createDefaultVariant(file, "title");
    expect(headlineOf(variant)).toBe(vault.profile.headline);
    expect(headlineOf({ ...variant, headlines: ["Frontend Engineer"] })).toBe(
      "Frontend Engineer"
    );
    expect(headlineOf({ ...variant, headlines: ["  "] })).toBe(
      vault.profile.headline
    );
    // the vault itself is not changed
    expect(vault.profile.headline).not.toBe("Frontend Engineer");
  });
});

describe("generated bullets (made from the description)", () => {
  const generated = [
    { id: "g1", text: "First made bullet" },
    { id: "g2", text: "Second made bullet" },
  ];

  it("replaces the vault bullets in this job only, and the vault stays as it is", () => {
    const { section, item } = sectionWithBullets();
    const before = JSON.stringify(vault);
    const variant = updateItemSelection(
      base(),
      item.id,
      generatedBulletsChange(undefined, generated)
    );
    const shown = sectionPart(allParts(render(vault, variant)), section.id)
      ?.items.find((i) => i.id === item.id)
      ?.bullets.map((b) => b.text);
    expect(shown).toEqual(["First made bullet", "Second made bullet"]);
    // another job, and the vault, still have the vault's bullets
    const other = sectionPart(allParts(render(vault, base())), section.id)
      ?.items.find((i) => i.id === item.id)
      ?.bullets.map((b) => b.text);
    expect(other).toEqual(item.bullets.map((b) => b.text));
    expect(JSON.stringify(vault)).toBe(before);
  });

  it("hides and orders generated bullets like any other", () => {
    const { section, item } = sectionWithBullets();
    let variant = updateItemSelection(
      base(),
      item.id,
      generatedBulletsChange(undefined, generated)
    );
    variant = updateBulletSelection(variant, item.id, "g1", {
      isVisible: false,
    });
    const shown = sectionPart(allParts(render(vault, variant)), section.id)
      ?.items.find((i) => i.id === item.id)
      ?.bullets.map((b) => b.id);
    expect(shown).toEqual(["g2"]);
    expect(computeBulletOrders(item, variant, "g2", 0)).toEqual({
      g2: 0,
      g1: 1,
    });
  });

  it("jobBullets gives the vault's bullets when there are no generated ones", () => {
    const { item } = sectionWithBullets();
    expect(jobBullets(item, {})).toBe(item.bullets);
    expect(
      jobBullets(item, { [item.id]: { isVisible: true, generated: [] } })
    ).toBe(item.bullets);
  });
});

describe("generatedBulletsChange", () => {
  it("drops the choices made on the bullets it replaces, keeps the others", () => {
    const current = {
      isVisible: true,
      generated: [{ id: "old", text: "Old" }],
      bullets: {
        old: { isVisible: false },
        vault1: { isVisible: false },
      },
    };
    expect(
      generatedBulletsChange(current, [{ id: "new", text: "New" }])
    ).toEqual({
      generated: [{ id: "new", text: "New" }],
      bullets: { vault1: { isVisible: false } },
    });
  });

  it("going back to the vault's bullets clears generated", () => {
    const current = {
      isVisible: true,
      generated: [{ id: "old", text: "Old" }],
      bullets: { old: { isVisible: true } },
    };
    expect(generatedBulletsChange(current, undefined)).toEqual({
      generated: undefined,
      bullets: undefined,
    });
    expect(generatedBulletsChange(current, [])).toEqual({
      generated: undefined,
      bullets: undefined,
    });
  });
});

describe("skills drawn by level", () => {
  const skillVault: Vault = {
    ...vault,
    sections: [
      {
        id: "skills",
        type: "skills",
        title: "Skills",
        items: [
          {
            id: "g",
            fields: { category: "Tools" },
            bullets: [
              { id: "a", text: "A", tags: [], rating: 2 },
              { id: "b", text: "B", tags: [] },
              { id: "c", text: "C", tags: [], rating: 5 },
            ],
            tags: [],
            shouldShow: true,
          },
        ],
      },
    ],
  };
  const skillIds = (variant: Variant): string[] | undefined =>
    sectionPart(
      allParts(render(skillVault, variant)),
      "skills"
    )?.items[0].bullets.map((b) => b.id);
  const variant = (): Variant => ({
    ...createDefaultVariant(file, "main"),
    layout: { fullWidth: [], left: ["skills"], right: [] },
  });

  it("puts the highest level first and unrated skills last", () => {
    expect(skillIds(variant())).toEqual(["c", "a", "b"]);
  });

  it("keeps the order the job chose for the group", () => {
    const chosen = updateBulletSelection(variant(), "g", "b", { order: 0 });
    expect(skillIds(chosen)?.[0]).toBe("b");
  });
});

describe("awards and interests", () => {
  it("are drawn as sections of their own type", () => {
    const extra: Vault = {
      ...vault,
      sections: [
        {
          id: "aw",
          type: "awards",
          title: "Awards",
          items: [
            {
              id: "i1",
              fields: { title: "Best Poster", issuer: "MARUM", date: "2015" },
              bullets: [],
              tags: [],
              shouldShow: true,
            },
          ],
        },
        {
          id: "in",
          type: "interests",
          title: "Personal Interests",
          items: [
            {
              id: "i2",
              fields: { title: "Cycling" },
              bullets: [],
              tags: [],
              shouldShow: true,
            },
          ],
        },
      ],
    };
    const variant = createDefaultVariant(file, "main");
    const parts = allParts(
      render(extra, {
        ...variant,
        layout: {
          ...variant.layout,
          fullWidth: [...variant.layout.fullWidth, "aw", "in"],
        },
      })
    );
    expect(sectionPart(parts, "aw")?.type).toBe("awards");
    expect(sectionPart(parts, "in")?.type).toBe("interests");
  });
});

describe("the template's order of entries (#477)", () => {
  const work = vault.sections.find((s) => s.type === "experience");

  function workIds(order?: "newest" | "oldest"): string[] {
    const base = createVariant(vault, file.style, "v", "V");
    const variant: Variant = {
      ...base,
      style: { ...base.style, ...(order ? { experienceOrder: order } : {}) },
    };
    const part = sectionPart(allParts(render(vault, variant)), work!.id);
    return part!.items.map((item) => item.id);
  }

  it("work experience follows the template: newest first by default, oldest first on request", () => {
    expect(work).toBeDefined();
    const newest = workIds();
    expect(newest).toEqual(workIds("newest"));
    expect(workIds("oldest")).toEqual([...newest].reverse());
  });
});

describe("blank items", () => {
  it("leaves out an item with no text, and the section when only blank items remain", () => {
    const variant = createDefaultVariant(file, "blank");
    const stub = {
      id: "stub",
      fields: {},
      bullets: [],
      tags: [],
      shouldShow: true,
    };
    const withStubs: Vault = {
      ...vault,
      sections: [
        ...vault.sections.map((s) =>
          s.id === "experience" ? { ...s, items: [...s.items, stub] } : s
        ),
        { id: "proj", type: "projects", title: "Projects", items: [stub] },
      ],
    };
    const doc = { ...variant, layout: singleColumnLayout(withStubs.sections) };
    const parts = allParts(render(withStubs, doc));
    expect(sectionPart(parts, "proj")).toBeUndefined();
    const experience = sectionPart(parts, "experience");
    expect(experience?.items.some((i) => i.id === "stub")).toBe(false);
    expect(experience?.items.length).toBeGreaterThan(0);
  });
});
