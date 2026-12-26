import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Browser, chromium, Locator, Page } from "playwright";
import { createDefaultVariant } from "@shared/variant/variant-utils";
import { RunningApp, startApp } from "@e2e/start-app";
import { sampleFile, skipTutorials } from "@e2e/fixtures";

/** The tables and grids of issue #645 on a phone, a tablet, a small laptop and desktops */
const SIZES = [
  { width: 390, height: 844 },
  { width: 700, height: 900 },
  { width: 1024, height: 768 },
  { width: 1200, height: 800 },
  { width: 1920, height: 1080 },
];

const TITLE = "Software Engineering Team Lead";
const ORGANISATION = "Ameteus Technologies International Ltd";

let app: RunningApp;
let browser: Browser;
let page: Page;
let experienceId = "";
let itemId = "";

beforeAll(async () => {
  app = await startApp();
  const file = sampleFile();
  const experience = file.vault.sections.find((s) => s.type === "experience");
  if (!experience) {
    throw new Error("The sample needs an experience section.");
  }
  experienceId = experience.id;
  itemId = experience.items[0].id;
  experience.items[0].fields.jobTitle = TITLE;
  experience.items[0].fields.company = ORGANISATION;
  file.vault.profile.headlineOptions = [
    "Senior Frontend Engineer and Technical Lead",
  ];
  await app.seed(file, [createDefaultVariant(file, "main")]);
  const url = `${app.apiUrl}/api/jobs/main`;
  const job = (await (await fetch(url)).json()) as object;
  const analysed = await fetch(url, {
    method: "PUT",

    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...job,
      analysis: {
        jobTitle: "Senior Frontend Engineer",
        seniority: "senior",
        mustHave: ["Five years of professional frontend development"],
        niceToHave: ["Experience mentoring developers"],
        keywords: ["TypeScript", "Accessibility", "Internationalisation"],
      },
    }),
  });
  expect(analysed.ok).toBe(true);
  await fetch(`${app.apiUrl}/api/applications`, {
    method: "POST",

    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jobId: "main",
      company: "Acme International Holdings",
      role: "Senior Frontend Engineer",
    }),
  });
  browser = await chromium.launch();
  page = await browser.newPage();
  await skipTutorials(page);
});

afterAll(async () => {
  await browser?.close();
  await app?.close();
});

async function open(path: string): Promise<void> {
  await page.goto(`${app.webUrl}${path}`);
  await page.getByRole("navigation", { name: "Tools" }).waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

async function openExperienceStep(): Promise<Locator> {
  await open("/jobs/main?view=page");
  await page.getByRole("button", { name: "Go to section" }).click();
  await page.getByRole("menuitem", { name: /Work Experience/ }).click();
  await page.getByRole("menu").waitFor({ state: "hidden" });
  return page.getByRole("complementary", { name: "Content" });
}

/**
 * The text boxes under `root` that do not show all of their text (cut with an ellipsis or
 * spilling out), as their texts
 */
async function cutTexts(root: Locator): Promise<string[]> {
  return root.evaluate((element) =>
    Array.from(element.querySelectorAll<HTMLElement>("p, span, div"))
      .filter(
        (box) =>
          box.children.length === 0 &&
          box.clientWidth > 0 &&
          box.scrollWidth > box.clientWidth
      )
      .map((box) => box.textContent ?? "")
  );
}

/** Whether any two of the boxes cover each other */
async function overlaps(boxes: Locator): Promise<boolean> {
  return boxes.evaluateAll((elements) => {
    const rects = elements
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0);
    return rects.some((a, i) =>
      rects
        .slice(i + 1)
        .some(
          (b) =>
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1
        )
    );
  });
}

/** How far a box's content is wider than the box */
async function sidewaysOverflow(box: Locator): Promise<number> {
  return box.evaluate((element) => element.scrollWidth - element.clientWidth);
}

describe("the Apply entry table", () => {
  for (const size of SIZES) {
    it(`shows title, organisation and dates in full at ${size.width}px`, async () => {
      await page.setViewportSize(size);
      const panel = await openExperienceStep();
      const entry = panel.getByTestId("job-content-entry").first();
      await entry.scrollIntoViewIfNeeded();

      for (const text of [TITLE, ORGANISATION, /2022/]) {
        expect(await entry.getByText(text).isVisible()).toBe(true);
      }
      expect(await cutTexts(entry)).toEqual([]);
      expect(
        await overlaps(
          panel.getByTestId("job-content-header").locator(":scope > *")
        )
      ).toBe(false);
      expect(await overlaps(entry.locator("p"))).toBe(false);
      // Nothing is scored: no Relevancy column
      expect(await panel.getByText("Relevancy", { exact: true }).count()).toBe(
        0
      );
    });
  }

  it("keeps its column titles, without overlap, where the table is wide", async () => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open("/jobs/main?view=settings");
    const header = page
      .getByTestId("job-content-header")
      .filter({ hasText: "Organisation" })
      .first();
    await header.scrollIntoViewIfNeeded();

    expect(await header.getByText("Organisation").isVisible()).toBe(true);
    expect(
      await overlaps(header.getByText(/^(Entry|Organisation|Dates)$/))
    ).toBe(false);
    expect(await cutTexts(header)).toEqual([]);
  });

  it("shows the relevancy badge inside the panel once an entry is scored", async () => {
    const url = `${app.apiUrl}/api/jobs/main`;
    const job = (await (await fetch(url)).json()) as {
      selection: Record<string, object>;
    };
    job.selection[itemId] = { isVisible: true, relevance: 87 };
    const saved = await fetch(url, {
      method: "PUT",

      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    });
    expect(saved.ok).toBe(true);
    await page.setViewportSize(SIZES[0]);

    const panel = await openExperienceStep();
    const badge = panel.getByText("Relevancy 87%");
    await badge.scrollIntoViewIfNeeded();

    const box = await badge.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(SIZES[0].width);
  });
});

/** The titles of the entries of the section, in the order they are shown */
async function entryTitles(panel: Locator): Promise<string[]> {
  return panel
    .getByTestId("job-content-entry")
    .evaluateAll((entries) =>
      entries.map((entry) => entry.querySelector("p")?.textContent ?? "")
    );
}

describe("reordering the Apply entries", () => {
  it("uses the whole width, with no star or arrow buttons", async () => {
    await page.setViewportSize({ width: 1400, height: 900 });
    const panel = await openExperienceStep();
    const row = panel.getByTestId("job-content-item").first();
    const entry = panel.getByTestId("job-content-entry").first();
    await entry.scrollIntoViewIfNeeded();

    expect(await row.getByRole("button", { name: /^Highlight / }).count()).toBe(
      0
    );
    expect(
      await row.locator('[data-testid^="Arrow"], [data-testid^="Star"]').count()
    ).toBe(0);
    const rowBox = (await row.boundingBox())!;
    const entryBox = (await entry.boundingBox())!;
    // only the three small buttons and the padding are left of the text
    expect(entryBox.x - rowBox.x).toBeLessThan(130);
    expect(entryBox.width).toBeGreaterThan(rowBox.width - 150);
  });

  it("moves an entry with the keyboard on its drag handle", async () => {
    await page.setViewportSize({ width: 1400, height: 900 });
    const panel = await openExperienceStep();
    const before = await entryTitles(panel);
    const handle = panel
      .getByTestId("job-content-item")
      .first()
      .getByRole("button", { name: "Drag to reorder" })
      .first();

    await handle.focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(200);
    await page.keyboard.press("Space");

    await expect
      .poll(() => entryTitles(panel))
      .toEqual([before[1], before[0], ...before.slice(2)]);
  });

  it("moves an entry by touch on its drag handle", async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const phone = await context.newPage();
    await skipTutorials(phone);
    await phone.goto(`${app.webUrl}/jobs/main?view=page`);
    await phone.waitForLoadState("networkidle");
    await phone.getByRole("button", { name: "Go to section" }).click();
    await phone.getByRole("menuitem", { name: /Work Experience/ }).click();
    await phone.getByRole("menu").waitFor({ state: "hidden" });
    const panel = phone.getByRole("complementary", { name: "Content" });
    const rows = panel.getByTestId("job-content-item");
    const before = await entryTitles(panel);
    // near the top: the panel has a fixed footer that would cover a row at the bottom
    await rows
      .first()
      .evaluate((row) => row.scrollIntoView({ block: "start" }));
    // let the section menu finish closing: it covers the rows while it fades out
    await phone.waitForTimeout(500);
    const from = (await rows
      .first()
      .getByRole("button", { name: "Drag to reorder" })
      .first()
      .boundingBox())!;
    const target = (await rows.nth(1).boundingBox())!;
    const x = from.x + from.width / 2;
    const startY = from.y + from.height / 2;
    const endY = target.y + target.height / 2;

    const session = await context.newCDPSession(phone);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: startY }],
    });
    for (let step = 1; step <= 10; step += 1) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: startY + ((endY - startY) * step) / 10 }],
      });
      await phone.waitForTimeout(30);
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });

    // The panel scrolls itself near its edges, so only that the dragged entry moved down is sure
    await expect
      .poll(async () => (await entryTitles(panel)).indexOf(before[0]))
      .toBeGreaterThan(0);
    await context.close();
  });
});

describe("the other tables", () => {
  for (const size of SIZES) {
    it(`show the job titles and the requirements at ${size.width}px`, async () => {
      await page.setViewportSize(size);
      await open("/jobs/main?view=page");
      await page.getByRole("button", { name: "Go to section" }).click();
      await page.getByRole("menuitem", { name: /Header and links/ }).click();
      await page.getByRole("menu").waitFor({ state: "hidden" });
      const titles = page.getByRole("table", {
        name: "Job titles for this job",
      });
      await titles.scrollIntoViewIfNeeded();
      expect(await sidewaysOverflow(titles.locator(".."))).toBeLessThanOrEqual(
        0
      );
      expect(await overlaps(titles.locator("thead th"))).toBe(false);

      await page.getByRole("button", { name: /Advert added/ }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Nice to have").waitFor();
      expect(await overlaps(dialog.getByRole("heading", { level: 3 }))).toBe(
        false
      );
      expect(await cutTexts(dialog)).toEqual([]);
      await page.keyboard.press("Escape");
    });
  }

  for (const size of SIZES) {
    it(`fit at ${size.width}px`, async () => {
      await page.setViewportSize(size);

      await open(`/vault/${experienceId}`);
      const list = page.getByRole("list", { name: "Items" });
      // The list is a table where there is room; where there is not, nothing may be cut
      const isStacked = await list.evaluate(
        (element) => (element.parentElement?.clientWidth ?? 0) < 560
      );
      if (isStacked) {
        expect(await cutTexts(list)).toEqual([]);
      }
      expect(
        await overlaps(
          list.locator("xpath=preceding-sibling::div[1]").locator("button")
        )
      ).toBe(false);

      await open("/templates");
      await page.getByRole("button", { name: /prepared with/ }).click();
      const jobs = page.getByRole("table", {
        name: "Jobs prepared with this template",
      });
      await jobs.waitFor();
      await page.waitForTimeout(400);
      expect(await sidewaysOverflow(jobs.locator(".."))).toBeLessThanOrEqual(0);

      await open("/applications");
      await page.getByText("Sample CV", { exact: true }).first().click();
      await page.waitForTimeout(600);
      // Not by role: below a desktop the side panel is a dialog that hides the page from it
      const table = page.locator("table").first();
      expect(await sidewaysOverflow(table.locator(".."))).toBeLessThanOrEqual(
        0
      );
    });
  }
});
