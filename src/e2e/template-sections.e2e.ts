import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium, Page } from "playwright";
import { splitVariant } from "@shared/variant/template-job";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { readPdf } from "@e2e/read-pdf";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

let app: RunningApp;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  const education = file.vault.sections.find((s) => s.type === "education")!;
  const { template, job } = splitVariant(
    createDefaultVariant(file, "main"),
    "no-education"
  );
  const without = (ids: string[]): string[] =>
    ids.filter((id) => id !== education.id);
  template.layout = {
    fullWidth: without(template.layout.fullWidth),
    left: without(template.layout.left),
    right: without(template.layout.right),
  };
  await app.seedJobs(file, [template], [job]);
  browser = await chromium.launch();
  page = await browser.newPage();
  await skipTutorials(page);
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe("a template that leaves out a section", () => {
  it("has no step for it in Apply, and neither page nor PDF shows it", async () => {
    await page.goto(`${app.webUrl}/jobs/main`);
    await page.getByText("Jane Doe").first().waitFor();

    await page.getByRole("button", { name: "Go to section" }).click();
    await page.getByRole("menuitem", { name: /Work Experience/ }).waitFor();
    expect(
      await page.getByRole("menuitem", { name: /Education/ }).count()
    ).toBe(0);
    expect(await page.getByText("BSc Computer Science").count()).toBe(0);

    const { text } = await readPdf(await app.pdfOfJob("main"));
    expect(text).toContain("Work Experience");
    expect(text).not.toContain("BSc Computer Science");
  });
});
