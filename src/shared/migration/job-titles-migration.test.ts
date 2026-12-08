import { describe, expect, it } from "vitest";
import oldApplication from "@fixtures/application-v2.json";
import oldJob from "@fixtures/job-v3.json";
import oldTemplate from "@fixtures/template-v2.json";
import { ApplicationSchema } from "@custom-types/application-types";
import { CURRENT_JOB_VERSION, JobSchema } from "@custom-types/job-types";
import {
  CURRENT_TEMPLATE_VERSION,
  TemplateSchema,
} from "@custom-types/template-types";
import { upgradeFile } from "@shared/migration/migration-chains";

describe("several job titles (#630): old files", () => {
  it("turns a job's one title into the list", () => {
    const { file, notice } = upgradeFile(structuredClone(oldJob), "job");
    const job = JobSchema.check(file);
    expect(job.version).toBe(CURRENT_JOB_VERSION);
    expect(job.headlines).toEqual(["Frontend developer"]);
    expect(job).not.toHaveProperty("headline");
    expect(notice).toMatchObject({ fromFormat: 3 });
  });

  it("leaves a job without a title on the main title", () => {
    const old: Record<string, unknown> = structuredClone(oldJob);
    delete old.headline;
    const { file } = upgradeFile(old, "job");
    expect(file).not.toHaveProperty("headlines");
  });

  it("keeps a template's look, with no delimiter set", () => {
    const { file } = upgradeFile(structuredClone(oldTemplate), "template");
    const template = TemplateSchema.check(file);
    expect(template.version).toBe(CURRENT_TEMPLATE_VERSION);
    expect(template.style).toEqual(oldTemplate.style);
  });

  it("upgrades a sent application's frozen variant, not what was drawn", () => {
    const { file } = upgradeFile(
      structuredClone(oldApplication),
      "application"
    );
    const application = ApplicationSchema.check(file);
    expect(application.submitted?.variant.headlines).toEqual([
      "Frontend developer",
    ]);
    expect(application.submitted?.variant).not.toHaveProperty("headline");
    expect(application.submitted?.document).toEqual(
      oldApplication.submitted.document
    );
  });

  it("opens an application sent without a CV", () => {
    const old: Record<string, unknown> = structuredClone(oldApplication);
    delete old.submitted;
    const { file } = upgradeFile(old, "application");
    expect(file).not.toHaveProperty("submitted");
  });
});
