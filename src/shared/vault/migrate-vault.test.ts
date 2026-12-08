import { describe, expect, it } from "vitest";
import legacyV0 from "@fixtures/legacy-cv-v0.json";
import vaultV2 from "@fixtures/vault-v2-awards-years.json";
import sample from "@fixtures/sample-cv.json";
import {
  CURRENT_VAULT_VERSION,
  CvFileSchema,
  Section,
} from "@custom-types/vault-types";
import {
  awardDateToDay,
  awardDatesToDays,
  dropSkillYears,
  foldBulletsIntoDescriptions,
  migrateCvFile,
  migrateLegacyFile,
} from "@shared/vault/migrate-vault";

function counter(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("migrateLegacyFile (current legacy format)", () => {
  const result = migrateLegacyFile(sample, counter());
  function section(id: string): Section {
    return result.vault.sections.find((s) => s.id === id)!;
  }

  it("produces a valid, versioned vault file", () => {
    expect(() => CvFileSchema.check(result)).not.toThrow();
    expect(result.vault.version).toBe(1);
  });

  it("maps personal and contact info to the profile", () => {
    expect(result.vault.profile).toEqual({
      fullName: "Jane Doe",
      headline: "Software Developer",
      email: "jane.doe@example.com",
      phone: "+44 7700 900000",
      location: "London, UK",
    });
  });

  it("turns LinkedIn and GitHub ids into links", () => {
    expect(result.vault.links.map((l) => [l.label, l.url])).toEqual([
      ["LinkedIn", "https://www.linkedin.com/in/janedoe-example"],
      ["GitHub", "https://github.com/janedoe-example"],
    ]);
  });

  it("keeps experiences, ids, fields, bullets and visibility", () => {
    const items = section("experience").items;
    expect(items.map((i) => i.id)).toEqual(["exp-1", "exp-2", "exp-3"]);
    expect(items[0].fields).toEqual({
      jobTitle: "Senior Software Developer",
      company: "Example Ltd",
      location: "London, UK",
      startDate: "2022-03-01",
    });
    expect(items[0].fields).not.toHaveProperty("endDate");
    expect(items[1].fields.endDate).toBe("2022-02-28");
    expect(items[0].bullets.map((b) => b.text)).toEqual([
      "Led development of a React dashboard used by 200 internal users",
      "Introduced Redux Toolkit and cut state-related bugs",
      "Mentored two junior developers",
    ]);
    expect(items.map((i) => i.shouldShow)).toEqual([true, true, false]);
  });

  it("preserves remote and education field values from extended legacy data", () => {
    const withNewFields = {
      ...sample,
      data: {
        ...sample.data,
        experiences: sample.data.experiences.map((experience, index) =>
          index === 0 ? { ...experience, remote: "true" } : experience
        ),
        educations: sample.data.educations.map((education, index) =>
          index === 0
            ? {
                ...education,
                remote: "true",
                fieldOfStudy: "Civil Engineering",
              }
            : education
        ),
      },
    };
    const migrated = migrateLegacyFile(withNewFields);
    const experience = migrated.vault.sections.find(
      (section) => section.type === "experience"
    )!.items[0];
    const education = migrated.vault.sections.find(
      (section) => section.type === "education"
    )!.items[0];

    expect(experience.fields.remote).toBe("true");
    expect(education.fields.remote).toBe("true");
    expect(education.fields.fieldOfStudy).toBe("Civil Engineering");
  });

  it("gives plain-string bullets new ids", () => {
    // gen-1 and gen-2 are the links, gen-3 the summary item
    expect(section("experience").items[0].bullets.map((b) => b.id)).toEqual([
      "gen-4",
      "gen-5",
      "gen-6",
    ]);
  });

  it("keeps education fields", () => {
    expect(section("education").items[0].fields.institute).toBe(
      "University of Example"
    );
  });

  it("keeps skill groups with ratings", () => {
    const frontend = section("skills").items[1];
    expect(frontend.fields.category).toBe("Frontend");
    expect(frontend.bullets.map((b) => [b.text, b.rating])).toEqual([
      ["React", 5],
      ["TypeScript", 4.5],
    ]);
  });

  it("puts the summary into a summary section", () => {
    expect(section("summary").items[0].fields.text).toMatch(
      /^Front-end developer/
    );
  });

  it("keeps the style and metadata", () => {
    expect(result.style).toEqual(sample.style);
    expect(result.metaData.title).toBe("Sample CV");
  });

  it("does not mutate its input", () => {
    const input = clone(sample);
    migrateLegacyFile(input, counter());
    expect(input).toEqual(sample);
  });
});

describe("migrateLegacyFile (oldest export shape)", () => {
  const result = migrateLegacyFile(legacyV0, counter());
  function section(id: string): Section {
    return result.vault.sections.find((s) => s.id === id)!;
  }

  it("accepts it and produces a valid file", () => {
    expect(() => CvFileSchema.check(result)).not.toThrow();
  });

  it("keeps the ids of object bullets", () => {
    expect(section("experience").items[0].bullets[0].id).toBe("exp-1-b0");
  });

  it("defaults shouldShow to true when missing", () => {
    expect(section("education").items[0].shouldShow).toBe(true);
    expect(section("skills").items.every((s) => s.shouldShow)).toBe(true);
    expect(section("experience").items.every((s) => s.shouldShow)).toBe(true);
  });

  it("defaults the missing bulletPointIcon", () => {
    expect(result.style.bulletPointIcon).toBe("disc");
  });

  it("keeps a full LinkedIn URL as it is", () => {
    expect(result.vault.links[0].url).toBe(
      "https://www.linkedin.com/in/janedoe-example"
    );
  });
});

describe("migrateLegacyFile (edge cases)", () => {
  it("skips empty links, empty summary and empty profile fields", () => {
    const input = clone(sample);
    input.data.contactInfo.linkedInId = "";
    input.data.contactInfo.gitHubId = "";
    input.data.contactInfo.phone = "";
    input.data.professionalSummary = "";
    const result = migrateLegacyFile(input, counter());
    expect(result.vault.links).toEqual([]);
    expect(result.vault.profile.phone).toBeUndefined();
    expect(
      result.vault.sections.find((s) => s.id === "summary")!.items
    ).toEqual([]);
  });

  it("rejects data that is not a CV", () => {
    expect(() => migrateLegacyFile({ hello: "world" })).toThrow();
  });
});

describe("migrateCvFile", () => {
  it("migrates legacy files", () => {
    expect(migrateCvFile(sample).vault.version).toBe(CURRENT_VAULT_VERSION);
  });

  it("is idempotent and survives a JSON round trip", () => {
    const once = migrateCvFile(sample);
    const again = migrateCvFile(clone(once));
    expect(again).toEqual(once);
  });

  it.each([null, "text", 42, [], undefined])("rejects %s", (value) => {
    expect(() => migrateCvFile(value)).toThrow(/JSON object/);
  });

  it("rejects a vault without a valid version", () => {
    const file = clone(migrateCvFile(sample));
    const vault = file.vault as unknown as Record<string, unknown>;
    delete vault.version;
    expect(() => migrateCvFile(file)).toThrow(/vault version/);
    vault.version = 0;
    expect(() => migrateCvFile(file)).toThrow(/vault version/);
    vault.version = 1.5;
    expect(() => migrateCvFile(file)).toThrow(/vault version/);
  });

  it("rejects files from a newer app version", () => {
    const file = clone(migrateCvFile(sample));
    file.vault.version = CURRENT_VAULT_VERSION + 1;
    expect(() => migrateCvFile(file)).toThrow(/Update the app/);
  });

  it("rejects an invalid vault of the right version", () => {
    const file = clone(migrateCvFile(sample));
    (file.vault.sections[0] as { type: string }).type = "nonsense";
    expect(() => migrateCvFile(file)).toThrow();
  });

  it("runs the migration chain in order up to the current version", () => {
    const file = clone(migrateLegacyFile(sample));
    const calls: number[] = [];
    const result = migrateCvFile(file, {
      currentVersion: 3,
      migrations: {
        1: (raw) => {
          calls.push(1);
          return { ...raw, vault: { ...(raw.vault as object), version: 2 } };
        },
        2: (raw) => {
          calls.push(2);
          return { ...raw, vault: { ...(raw.vault as object), version: 3 } };
        },
      },
    });
    expect(calls).toEqual([1, 2]);
    expect(result.vault.version).toBe(3);
  });

  it("fails clearly when a migration step is missing", () => {
    const file = clone(migrateLegacyFile(sample));
    expect(() =>
      migrateCvFile(file, { currentVersion: 2, migrations: {} })
    ).toThrow(/No migration from vault version 1 to 2/);
  });

  it("fails when a migration returns something that is not an object", () => {
    const file = clone(migrateLegacyFile(sample));
    expect(() =>
      migrateCvFile(file, { currentVersion: 2, migrations: { 1: () => null } })
    ).toThrow(/did not return an object/);
  });
});

describe("version 1 to 2: bullets become the description (#244)", () => {
  const old = migrateLegacyFile(sample);
  const oldJobs = old.vault.sections.find((x) => x.type === "experience")!;
  const migrated = migrateCvFile(old);
  const jobs = migrated.vault.sections.find((x) => x.type === "experience")!;

  it("writes an item's bullets as the lines of its description and keeps none", () => {
    const withBullets = oldJobs.items.find((i) => i.bullets.length > 0)!;
    const after = jobs.items.find((i) => i.id === withBullets.id)!;
    expect(after.bullets).toEqual([]);
    expect(after.fields.description).toBe(
      withBullets.bullets.map((b) => b.text.trim()).join("\n")
    );
    // the other facts are untouched
    expect(after.fields.jobTitle).toBe(withBullets.fields.jobTitle);
  });

  it("puts the bullets after a description the item already had, and skips empty ones", () => {
    const raw = clone(old) as unknown as {
      vault: { sections: Section[] };
    };
    const item = raw.vault.sections.find((x) => x.type === "experience")!
      .items[0];
    item.fields.description = "Existing text";
    item.bullets = [
      { id: "a", text: "  First  ", tags: [] },
      { id: "b", text: "   ", tags: [] },
      { id: "c", text: "Second", tags: [] },
    ];
    const out = foldBulletsIntoDescriptions(raw) as typeof raw;
    expect(
      out.vault.sections.find((x) => x.type === "experience")!.items[0].fields
        .description
    ).toBe("Existing text\nFirst\nSecond");
  });

  it("leaves skills (their bullets are the skills) and items without bullets alone", () => {
    const skills = old.vault.sections.find((x) => x.type === "skills")!;
    const after = migrated.vault.sections.find((x) => x.type === "skills")!;
    expect(after.items.map((i) => i.bullets.length)).toEqual(
      skills.items.map((i) => i.bullets.length)
    );
    const education = migrated.vault.sections.find(
      (x) => x.type === "education"
    )!;
    expect(
      education.items.every((i) => i.fields.description === undefined)
    ).toBe(true);
  });

  it("sets the version, and running it again on the result changes nothing", () => {
    expect(migrated.vault.version).toBe(CURRENT_VAULT_VERSION);
    expect(migrateCvFile(clone(migrated))).toEqual(migrated);
  });

  it("does not change the input", () => {
    const before = JSON.stringify(old);
    migrateCvFile(old);
    expect(JSON.stringify(old)).toBe(before);
  });
});

describe("version 2 to 3: award dates are days, skills have no years", () => {
  const migrated = migrateCvFile(structuredClone(vaultV2));
  const dates = migrated.vault.sections
    .find((x) => x.type === "awards")!
    .items.map((item) => item.fields.date);

  it("converts a month and year written as text to the first day of that month", () => {
    expect(awardDateToDay("Mar 2015")).toBe("2015-03-01");
    expect(awardDateToDay("March 2015")).toBe("2015-03-01");
    expect(awardDateToDay("sept. 2020")).toBe("2020-09-01");
    expect(awardDateToDay("03/2021")).toBe("2021-03-01");
    expect(awardDateToDay("3-2021")).toBe("2021-03-01");
    expect(awardDateToDay("2022-11")).toBe("2022-11-01");
  });

  it("keeps a bare year, other text, a real day and an impossible month as they were", () => {
    for (const text of [
      "2019",
      "Spring term",
      "",
      "2022-11-05",
      "13/2020",
      "Foo 2020",
    ]) {
      expect(awardDateToDay(text)).toBe(text);
    }
  });

  it("migrates the old fixture file and sets the version", () => {
    expect(vaultV2.vault.version).toBe(2);
    expect(migrated.vault.version).toBe(CURRENT_VAULT_VERSION);
    expect(dates).toEqual([
      "2015-03-01",
      "2019",
      "2021-03-01",
      "2022-11-01",
      "Spring term",
    ]);
  });

  it("drops the years of every skill and keeps the rest of it", () => {
    const before = vaultV2.vault.sections.find((x) => x.type === "skills")!;
    const after = migrated.vault.sections.find((x) => x.type === "skills")!;
    expect(
      before.items.flatMap((i) => i.bullets).some((b) => "years" in b)
    ).toBe(true);
    expect(
      after.items.flatMap((i) => i.bullets).some((b) => "years" in b)
    ).toBe(false);
    expect(after.items[0].bullets[0].text).toBe(
      before.items[0].bullets[0].text
    );
    expect(after.items[0].bullets[0].rating).toBe(
      before.items[0].bullets[0].rating
    );
  });

  it("leaves other sections alone and does not change the input", () => {
    const input = structuredClone(vaultV2);
    const before = JSON.stringify(input);
    const out = migrateCvFile(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(
      out.vault.sections.find((x) => x.type === "experience")!.items
    ).toEqual(
      migrateCvFile(structuredClone(vaultV2)).vault.sections.find(
        (x) => x.type === "experience"
      )!.items
    );
  });

  it("running the steps again on the result changes nothing", () => {
    expect(migrateCvFile(structuredClone(migrated))).toEqual(migrated);
    const raw = structuredClone(migrated) as unknown as Record<string, unknown>;
    const again = awardDatesToDays(
      dropSkillYears(raw) as Record<string, unknown>
    ) as { vault: unknown };
    expect(again.vault).toEqual({ ...migrated.vault, version: 3 });
  });
});
