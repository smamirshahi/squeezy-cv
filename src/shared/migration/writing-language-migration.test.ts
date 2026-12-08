import { describe, expect, it } from "vitest";
import oldTemplate from "@fixtures/template-v3.json";
import {
  CURRENT_TEMPLATE_VERSION,
  TemplateSchema,
} from "@custom-types/template-types";
import { upgradeFile } from "@shared/migration/migration-chains";

describe("template 3 to 4: the writing language (#501)", () => {
  it("keeps an old template's look and sets no language", () => {
    const { file, notice } = upgradeFile(
      structuredClone(oldTemplate),
      "template"
    );
    const template = TemplateSchema.check(file);
    expect(template.version).toBe(CURRENT_TEMPLATE_VERSION);
    expect(template.style).toEqual(oldTemplate.style);
    expect(template.style.writingLanguage).toBeUndefined();
    expect(notice).toMatchObject({
      fromFormat: 3,
      toFormat: CURRENT_TEMPLATE_VERSION,
    });
  });

  it("accepts a chosen language and refuses an unknown one", () => {
    const { file } = upgradeFile(structuredClone(oldTemplate), "template");
    const template = TemplateSchema.check(file);
    const withLanguage = (writingLanguage: string): unknown => ({
      ...template,
      style: { ...template.style, writingLanguage },
    });
    expect(() => TemplateSchema.check(withLanguage("en-US"))).not.toThrow();
    expect(() => TemplateSchema.check(withLanguage("tlh"))).toThrow();
  });
});
