import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium } from "playwright";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { splitVariant } from "@shared/variant/template-job";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

let app: RunningApp;
let browser: Browser;

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  const variant = createDefaultVariant(file, "american");
  const { template, job } = splitVariant(
    {
      ...variant,
      style: { ...variant.style, writingLanguage: "en-US" },
    },
    "template-american"
  );
  await app.seedJobs(file, [template], [job]);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe("the writing language of a template (#501)", () => {
  it("is the language of the PDF", async () => {
    const pdf = await app.pdfOfJob("american");
    expect(pdf.toString("latin1")).toContain("/Lang (en-US)");
  });

  it("is on the page and its fields, and follows a change in Design", async () => {
    const page = await browser.newPage();
    await skipTutorials(page);
    await page.goto(`${app.webUrl}/templates/template-american/design`);
    const choice = page.getByRole("combobox", { name: "Writing language" });
    await choice.waitFor();
    // set once the saved template is read
    await page.locator('html[lang="en-US"]').waitFor();

    await choice.click();
    await page.getByRole("option", { name: "English (UK)" }).click();
    await page.locator('html[lang="en-GB"]').waitFor();

    // Ctrl+S saves at once; the vault then opens with the saved choice
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes("/api/templates/template-american") &&
        response.request().method() === "PUT"
    );
    await page.keyboard.press("ControlOrMeta+s");
    await saved;
    const file = sampleFile();
    const section = file.vault.sections.find((s) => s.type === "experience");
    await page.goto(
      `${app.webUrl}/vault/${section?.id}/${section?.items[0].id}`
    );
    await page.locator('html[lang="en-GB"]').waitFor();
    const text = page.getByRole("textbox").first();
    await text.waitFor();
    // what a field inherits: the language and spell checking
    const field = await text.evaluate((element: HTMLInputElement) => ({
      lang: element.closest("[lang]")?.getAttribute("lang"),
      isSpellChecked: element.spellcheck,
    }));
    expect(field).toEqual({ lang: "en-GB", isSpellChecked: true });
    await page.close();
  });
});
