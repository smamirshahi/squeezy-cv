import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium } from "playwright";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

let app: RunningApp;
let browser: Browser;

/** Longer than the pause after which the app saves by itself */
const AFTER_AUTOSAVE_MS = 3000;

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  file.vault.profile.photo = `data:image/jpeg;base64,${"A".repeat(300_000)}`;
  await app.seed(file, [createDefaultVariant(file, "main")]);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe("the save status with a large photo", () => {
  it("saves a change once and then stays saved", async () => {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await skipTutorials(page);
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PUT") {
        writes.push(new URL(request.url()).pathname);
      }
    });

    await page.goto(app.webUrl);
    await page.getByText("Jane Doe").first().waitFor();
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.waitForTimeout(AFTER_AUTOSAVE_MS);
    expect(writes).toEqual([]);

    await page
      .getByRole("navigation", { name: "Tools" })
      .getByRole("link", { name: "Vault" })
      .click();
    const tree = page.getByRole("complementary", { name: "Vault tree" });
    await tree.getByRole("link", { name: /^Work Experience/ }).click();
    await page
      .getByRole("main", { name: "Edit" })
      .getByRole("link", { name: /^Senior Software Developer/ })
      .click();
    await page
      .getByRole("textbox", { name: "Job title" })
      .fill("Principal Engineer");
    await page.getByText("Unsaved changes").waitFor();
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.waitForTimeout(AFTER_AUTOSAVE_MS);
    expect(writes).toEqual(["/api/vault"]);

    await page.reload();
    await page.getByText("Principal Engineer").first().waitFor();
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.close();
  });
});
