import { describe, expect, it } from "vitest";
import sample from "@fixtures/sample-cv.json";
import { Variant } from "@custom-types/variant-types";
import { render } from "@shared/variant/render";
import {
  duplicateJob,
  resolveVariant,
  splitVariant,
} from "@shared/variant/template-job";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { jobTitleLine, shownJobTitles } from "@shared/vault/job-titles";
import { migrateCvFile } from "@shared/vault/migrate-vault";

const file = migrateCvFile(sample);
const profile = { fullName: "Jane Doe", headline: "Software Developer" };

function drawnTitle(variant: Variant): string | undefined {
  const document = render(file.vault, variant);
  const part = Object.values(document.columns)
    .flat()
    .find((p) => p.kind === "personalInfo");
  return part?.kind === "personalInfo" ? part.profile.headline : undefined;
}

describe("the line under the name (#630)", () => {
  it("is the main title when nothing is chosen", () => {
    expect(jobTitleLine(profile)).toBe("Software Developer");
    expect(jobTitleLine(profile, [])).toBe("Software Developer");
    expect(jobTitleLine(profile, ["  "])).toBe("Software Developer");
    expect(jobTitleLine({ fullName: "Jane Doe" })).toBe("");
  });

  it("is one title with no delimiter", () => {
    expect(jobTitleLine(profile, ["Designer"], "/")).toBe("Designer");
  });

  it("joins several in the chosen order, once each", () => {
    expect(shownJobTitles(profile, ["B", " A ", "B", ""])).toEqual(["B", "A"]);
    expect(jobTitleLine(profile, ["B", "A"])).toBe("B | A");
    expect(jobTitleLine(profile, ["B", "A"], "·")).toBe("B · A");
    expect(jobTitleLine(profile, ["B", "A"], "/")).toBe("B / A");
    expect(jobTitleLine(profile, ["B", "A"], ",")).toBe("B, A");
  });

  it("is drawn with the template's delimiter, without touching the vault", () => {
    const variant = createDefaultVariant(file, "main");
    const before = file.vault.profile.headline;
    expect(drawnTitle(variant)).toBe(before);
    const two = { ...variant, headlines: ["Designer", "Writer"] };
    expect(drawnTitle(two)).toBe("Designer | Writer");
    expect(
      drawnTitle({
        ...two,
        style: { ...two.style, titleDelimiter: "·" },
      })
    ).toBe("Designer · Writer");
    expect(file.vault.profile.headline).toBe(before);
  });

  it("travels with the job, and the delimiter with the template", () => {
    const variant = createDefaultVariant(file, "main");
    const { template, job } = splitVariant(
      {
        ...variant,
        headlines: ["Designer", "Writer"],
        style: { ...variant.style, titleDelimiter: "/" },
      },
      "template-main"
    );
    expect(job.headlines).toEqual(["Designer", "Writer"]);
    expect(template.style.titleDelimiter).toBe("/");
    expect(resolveVariant(template, job).headlines).toEqual(job.headlines);
    expect(duplicateJob(job, "copy", "Copy").headlines).toEqual(job.headlines);
  });
});
