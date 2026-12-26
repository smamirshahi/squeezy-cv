import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium, Page } from "playwright";
import { splitVariant } from "@shared/variant/template-job";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

let app: RunningApp;
let browser: Browser;
let page: Page;
let titles: string[];

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  const reversed = file.vault.sections
    .filter((s) => s.items.length > 0)
    .reverse();
  titles = reversed.map((s) => s.title);
  const { template, job } = splitVariant(
    createDefaultVariant(file, "main"),
    "reversed"
  );
  template.layout = {
    fullWidth: [
      ...template.layout.fullWidth.filter(
        (id) => !file.vault.sections.some((s) => s.id === id)
      ),
      ...reversed.map((s) => s.id),
    ],
    left: [],
    right: [],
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

describe("a template ordered differently from the Vault", () => {
  it("has the Apply steps and the Outline in the order of the page", async () => {
    await page.goto(`${app.webUrl}/jobs/main`);
    await page.getByText("Jane Doe").first().waitFor();

    await page.getByRole("button", { name: "Go to section" }).click();
    await page.getByRole("menuitem").first().waitFor();
    const steps = await page.getByRole("menuitem").allTextContents();
    // after "General" and "Header and links"
    expect(steps).toHaveLength(2 + titles.length);
    titles.forEach((title, position) => {
      expect(steps[2 + position]).toContain(title);
    });
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /Outline/ }).click();
    const outline = page.getByRole("complementary", { name: "Outline" });
    await outline.waitFor();
    const text = (await outline.textContent()) ?? "";
    const found = titles.map((title) => text.indexOf(title));
    expect(found).not.toContain(-1);
    expect(found).toEqual([...found].sort((a, b) => a - b));
  });
});
