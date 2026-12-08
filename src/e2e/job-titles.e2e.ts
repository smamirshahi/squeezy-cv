import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium } from "playwright";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { splitVariant } from "@shared/variant/template-job";
import { RunningApp, startApp } from "@e2e/start-app";
import { readPdf } from "@e2e/read-pdf";
import { sampleFile } from "@e2e/fixtures";

/** Long enough to need more than one line under the name */
const TITLES = [
  "Senior Frontend Developer",
  "React and TypeScript Specialist",
  "Design System Maintainer",
  "Accessibility and Performance Engineer",
];

let app: RunningApp;
let browser: Browser;

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  const variant = createDefaultVariant(file, "titles");
  const { template, job } = splitVariant(
    {
      ...variant,
      headlines: TITLES,
      style: { ...variant.style, titleDelimiter: "·" },
    },
    "template-titles"
  );
  await app.seedJobs(file, [template], [job]);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe("several job titles under the name (#630)", () => {
  it("are all in the PDF, in order, with the template's sign", async () => {
    const pdf = await readPdf(await app.pdfOfJob("titles"));
    const text = pdf.text.replaceAll(/\s+/g, " ");
    expect(text).toContain(TITLES.join(" · "));
  });

  it("wrap inside the paper, and a line never starts with the sign", async () => {
    const page = await browser.newPage();
    await page.goto(`${app.webUrl}/print/titles`);
    await page.waitForSelector("[data-cv-ready]");

    const layout = await page
      .locator('[data-cv-header="personalInfo"] > :nth-child(2)')
      .evaluate((element) => {
        const text = element.firstChild as Text;
        const topOf = (index: number): number => {
          const range = document.createRange();
          range.setStart(text, index);
          range.setEnd(text, index + 1);
          return Math.round(range.getBoundingClientRect().top);
        };
        const startsLine = [...text.data].flatMap((character, index) =>
          index > 0 && topOf(index) > topOf(index - 1) + 2 ? [character] : []
        );
        return {
          lines: startsLine.length + 1,
          startsLine,
          overflow: element.scrollWidth - element.clientWidth,
        };
      });

    expect(layout.lines).toBeGreaterThan(1);
    expect(layout.startsLine).not.toContain("·");
    expect(layout.overflow).toBeLessThanOrEqual(0);
    await page.close();
  });
});
