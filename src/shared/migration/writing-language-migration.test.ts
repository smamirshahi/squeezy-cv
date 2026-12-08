import { describe, expect, it } from "vitest";
import oldTemplate from "@fixtures/template-v3.json";
import oldCvFile from "@fixtures/vault-v3.json";
import { CURRENT_VAULT_VERSION } from "@custom-types/vault-types";
import { createCvFile, parseCvFileTextWithNotice } from "@shared/vault/cv-file";
import { migrateCvFile } from "@shared/vault/migrate-vault";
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

describe("vault 3 to 4: the default writing language (#501)", () => {
  it("upgrades an old file with no choice made and keeps its facts", () => {
    const { file, notice } = parseCvFileTextWithNotice(
      JSON.stringify(oldCvFile)
    );
    expect(file.vault.version).toBe(CURRENT_VAULT_VERSION);
    expect(file.vault.sections).toEqual(oldCvFile.vault.sections);
    expect(file.vault).not.toHaveProperty("defaultWritingLanguage");
    expect(notice).toMatchObject({ fromFormat: 3 });
  });

  it("keeps a choice through writing and reading the file again", () => {
    const old = migrateCvFile(structuredClone(oldCvFile));
    const written = JSON.stringify(
      createCvFile(
        { ...old.vault, defaultWritingLanguage: "en-US" },
        old.metaData,
        old.style
      )
    );
    expect(
      migrateCvFile(JSON.parse(written)).vault.defaultWritingLanguage
    ).toBe("en-US");
  });
});
