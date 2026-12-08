import { describe, expect, it } from "vitest";
import sample from "@fixtures/sample-cv.json";
import { AiClient, GenerateRequest } from "@server/ai/ai-types";
import { suggestAtsWording } from "@server/ai/ats-wording";
import { chat } from "@server/ai/chat";
import { generateBullets } from "@server/ai/generate-bullets";
import { loadPrompt } from "@server/ai/prompts";
import { rewordText } from "@server/ai/reword-text";
import { rewriteBullet } from "@server/ai/rewrite-bullet";
import { WritingLanguage } from "@custom-types/styles-types";
import { migrateCvFile } from "@shared/vault/migrate-vault";

const { vault } = migrateCvFile(sample);
const item = vault.sections.find((s) => s.type === "experience")!.items[0];
item.fields.description = "Organised the team's releases";
item.bullets = [{ id: "bullet", text: "Organised the releases", tags: [] }];

/** Remembers the task it was sent and answers with something every schema accepts */
class FakeAi implements AiClient {
  sent: { spelling?: string } = {};
  generate<T>(request: GenerateRequest<T>): Promise<T> {
    this.sent = JSON.parse(request.input) as { spelling?: string };
    return Promise.resolve(
      request.schema.check({
        text: "New text",
        bullets: ["New bullet"],
        suggestions: [],
        unplaced: [],
        reply: "Done",
        operations: [],
      })
    );
  }
}

type Task = (ai: AiClient, language?: WritingLanguage) => Promise<unknown>;

const TASKS: [string, Task][] = [
  [
    "reword-text",
    (ai, language) =>
      rewordText(ai, vault, {
        itemId: item.id,
        field: "description",
        mode: "shorten",
        language,
      }),
  ],
  [
    "rewrite-bullet",
    (ai, language) =>
      rewriteBullet(ai, vault, {
        itemId: item.id,
        bulletId: item.bullets[0].id,
        mode: "shorten",
        language,
      }),
  ],
  [
    "generate-bullets",
    (ai, language) =>
      generateBullets(ai, vault, {
        itemId: item.id,
        mode: "make",
        language,
      }),
  ],
  [
    "ats-wording",
    (ai, language) =>
      suggestAtsWording(ai, vault, { terms: ["Agile"], language }),
  ],
  [
    "chat-edit",
    (ai, language) =>
      chat(ai, vault, {
        message: "Shorten the first bullet",
        context: {
          tone: "neutral",
          pageLimit: 1,
          hiddenItemIds: [],
          emphasisedItemIds: [],
          sectionOrder: [],
        },
        language,
      }),
  ],
];

describe.each(TASKS)("the writing language of %s (#501)", (prompt, run) => {
  it("names the spelling in the task", async () => {
    const ai = new FakeAi();
    await run(ai, "en-US");
    expect(ai.sent.spelling).toBe("American");
    await run(ai, "en-GB");
    expect(ai.sent.spelling).toBe("British");
  });

  it("leaves it to the prompt's default when none is given", async () => {
    const ai = new FakeAi();
    await run(ai);
    expect(ai.sent).not.toHaveProperty("spelling");
  });

  it("has a prompt that follows it, British by default", () => {
    const text = loadPrompt(prompt);
    expect(text).toContain('named in "spelling"');
    expect(text).toContain("British when it is missing");
    expect(text).not.toContain("UK job seeker");
  });
});
