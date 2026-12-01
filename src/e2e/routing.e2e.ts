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

function rail(name: string): ReturnType<Page["getByRole"]> {
  return page
    .getByRole("navigation", { name: "Tools" })
    .getByRole("link", { name });
}

describe("routing in a real browser", () => {
  it("opens a job by its address and keeps it after a reload", async () => {
    await page.goto(`${app.webUrl}/jobs/main`);
    await page.getByText("Jane Doe").first().waitFor();
    expect(new URL(page.url()).pathname).toBe("/jobs/main");
    await page.reload();
    await page.getByText("Jane Doe").first().waitFor();
    expect(new URL(page.url()).pathname).toBe("/jobs/main");
    expect(await page.title()).toBe("Apply · Sample CV · Squeezy CV");
  });

  it("goes Back and Forward between sections without leaving the app", async () => {
    await page.goto(`${app.webUrl}/jobs/main`);
    await page.getByText("Jane Doe").first().waitFor();
    await rail("Templates").click();
    await page.waitForURL("**/templates");
    await rail("Vault").click();
    await page.waitForURL("**/vault");

    await page.goBack();
    await page.waitForURL("**/templates");
    await page.getByRole("main", { name: "Templates" }).waitFor();
    await page.goBack();
    await page.waitForURL("**/jobs/main");
    await page.goForward();
    await page.waitForURL("**/templates");
  });

  it("keeps the vault item after a reload", async () => {
    await page.goto(`${app.webUrl}/vault`);
    const tree = page.getByRole("complementary", { name: "Vault tree" });
    await tree.getByRole("link", { name: /^Work Experience/ }).click();
    await page
      .getByRole("main", { name: "Edit" })
      .getByRole("link", { name: /^Senior Software Developer/ })
      .click();
    await page.getByLabel("Edit item").waitFor();
    const address = new URL(page.url()).pathname;
    expect(address).toMatch(/^\/vault\/[^/]+\/[^/]+$/);
    await page.reload();
    await page.getByLabel("Edit item").waitFor();
    expect(new URL(page.url()).pathname).toBe(address);
  });

  it("opens the template tab by address", async () => {
    await page.goto(`${app.webUrl}/templates/design`);
    await page.getByRole("main", { name: "Template design" }).waitFor();
    // Design opens on Page; the colours and text styles are other groups of the tab
    await page.getByRole("button", { name: /^Colours/ }).click();
    await page.getByText("Reset colours and text styles").waitFor();
  });

  it("opens the sections tab by address and picks a section on the paper", async () => {
    await page.goto(`${app.webUrl}/templates/sections`);
    // exact: the panel's resize handle is also named after the section properties
    await page.getByLabel("Section properties", { exact: true }).waitFor();
    await page.getByText(/Section 1 of/).waitFor();
    await page.locator("[data-cv-section]").first().click();
    await page.getByText(/Section [3-9] of/).waitFor();
  });

  it("says not found for an unknown job, with a way back", async () => {
    await page.goto(`${app.webUrl}/jobs/does-not-exist`);
    await page.getByText(/This job does not exist/).waitFor();
    await page.getByRole("link", { name: "Back to your jobs" }).click();
    await page.waitForURL("**/jobs/main");
    await page.getByText("Jane Doe").first().waitFor();
  });

  it("redirects the old query addresses", async () => {
    await page.goto(`${app.webUrl}/?applications&status=offer`);
    await page.waitForURL("**/applications?status=offer");
    await page.goto(`${app.webUrl}/?print=main`);
    await page.waitForURL("**/print/main");
    await page.locator('[data-cv-ready="true"]').waitFor({ state: "attached" });
  });

  it("never asks when leaving an editor: the typed edit is kept", async () => {
    await page.goto(`${app.webUrl}/vault/mainInfo`);
    await expect
      .poll(async () => page.getByLabel("Full Name").inputValue(), {
        // The default 1 s is shorter than a cold load of the page (it failed on an idle machine too)
        timeout: 10_000,
      })
      .toBe("Jane Doe");
    await page.getByLabel("Full Name").fill("Changed Name");
    let isAsked = false;
    page.once("dialog", (dialog) => {
      isAsked = true;
      void dialog.dismiss();
    });
    await rail("Templates").click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/templates");
    expect(isAsked).toBe(false);
    // Back to the editor: what was typed went into the vault when the editor closed
    await page.goBack();
    await expect
      .poll(async () => page.getByLabel("Full Name").inputValue(), {
        timeout: 10_000,
      })
      .toBe("Changed Name");
  });
});
