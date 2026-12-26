import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium, Page } from "playwright";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

let app: RunningApp;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  await app.seed(file, [createDefaultVariant(file, "main")]);
  browser = await chromium.launch();
  page = await browser.newPage();
  await skipTutorials(page);
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe("companies", () => {
  it("adds a company from the rail, keeps edits over a reload and starts a job", async () => {
    await page.goto(`${app.webUrl}/vault`);
    await page.getByRole("link", { name: "Companies" }).click();
    await page.getByRole("button", { name: "Add company" }).click();
    await page.getByRole("textbox", { name: /Company name/ }).fill("Acme Ltd");
    await page.getByRole("textbox", { name: "Career page" }).fill("acme.test");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("heading", { name: "Acme Ltd" }).waitFor();

    await page.getByRole("textbox", { name: "Notes" }).fill("Ask Sam");
    await page.waitForResponse((r) => r.request().method() === "PATCH");
    await page.reload();
    expect(
      await page.getByRole("textbox", { name: "Notes" }).inputValue()
    ).toBe("Ask Sam");

    await page.getByRole("button", { name: "Create job" }).click();
    await page.waitForURL(/\/jobs\//);
    await page.getByText("Saved", { exact: true }).waitFor();

    await page.getByRole("link", { name: "Companies" }).click();
    await page.getByRole("link", { name: "Acme Ltd", exact: true }).click();
    await page.getByRole("link", { name: "Job: Acme Ltd" }).waitFor();
  });

  it("keeps Checked today and the links at the right end of the name row", async () => {
    await page.goto(`${app.webUrl}/companies`);
    await page.getByRole("link", { name: "Acme Ltd", exact: true }).click();
    const heading = page.getByRole("heading", { level: 1 });
    const career = page.getByRole("link", { name: /^Open career page/ });
    const checked = page.getByRole("button", { name: "Checked today" });
    const middle = async (target: typeof heading): Promise<number> => {
      const box = await target.boundingBox();
      return box!.y + box!.height / 2;
    };
    const website = page.getByRole("link", { name: /^Open website/ });
    const last = (await website.count()) > 0 ? website : career;
    for (const action of [career, checked]) {
      expect(
        Math.abs((await middle(action)) - (await middle(heading)))
      ).toBeLessThan(4);
    }
    // Checked today is directly left of the first icon
    const checkedBox = await checked.boundingBox();
    const gap =
      (await career.boundingBox())!.x - (checkedBox!.x + checkedBox!.width);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
    // The right end of the row lines up with the fields below
    const rightEdge = async (target: typeof heading): Promise<number> => {
      const box = await target.boundingBox();
      return box!.x + box!.width;
    };
    const field = page.getByRole("textbox", { name: /Company name/ });
    const fieldRight = await rightEdge(field.locator(".."));
    expect(Math.abs((await rightEdge(last)) - fieldRight)).toBeLessThan(4);

    const name = `Acme ${"Extraordinarily".repeat(6)} Holdings`;
    await page.setViewportSize({ width: 375, height: 700 });
    await page.getByRole("textbox", { name: /Company name/ }).fill(name);
    await page.getByRole("heading", { name }).waitFor();
    const headingBox = await heading.boundingBox();
    const careerBox = await career.boundingBox();
    // The actions move under the name, together and still at the right end
    const bottom = headingBox!.y + headingBox!.height;
    expect(careerBox!.y).toBeGreaterThanOrEqual(bottom);
    expect((await checked.boundingBox())!.y).toBeGreaterThanOrEqual(bottom);
    expect(
      Math.abs((await middle(checked)) - (await middle(career)))
    ).toBeLessThan(4);
    expect(
      Math.abs((await rightEdge(last)) - (await rightEdge(field.locator(".."))))
    ).toBeLessThan(4);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole("textbox", { name: /Company name/ }).fill("Acme Ltd");
    await page.getByRole("heading", { name: "Acme Ltd" }).waitFor();
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  it("fits a phone, with Companies in the bottom bar", async () => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto(`${app.webUrl}/companies`);
    await page.getByRole("link", { name: "Acme Ltd", exact: true }).waitFor();
    await page.getByRole("link", { name: "Companies" }).waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
