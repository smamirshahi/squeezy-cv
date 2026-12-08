import { WritingLanguage } from "@custom-types/styles-types";

/** What a template or a request without a writing language means: the app wrote British English before */
export const FALLBACK_WRITING_LANGUAGE: WritingLanguage = "en-GB";

/** The choices, in the order the dropdowns show them. Add a language here and in the schema. */
export const WRITING_LANGUAGES: {
  code: WritingLanguage;
  label: string;

  /** How the AI prompts name the spelling */
  spelling: string;
}[] = [
  { code: "en-GB", label: "English (UK)", spelling: "British" },
  { code: "en-US", label: "English (US)", spelling: "American" },
];

/** The supported language a browser language (`navigator.language`) stands for, else the fallback */
export function writingLanguageFor(
  browserLanguage: string | undefined
): WritingLanguage {
  const wanted = browserLanguage?.toLowerCase();
  return (
    WRITING_LANGUAGES.find((entry) => entry.code.toLowerCase() === wanted)
      ?.code ?? FALLBACK_WRITING_LANGUAGE
  );
}

/** The part of an AI task that says how to spell; nothing when the request names no language */
export function spellingInput(language: WritingLanguage | undefined): {
  spelling?: string;
} {
  const found = WRITING_LANGUAGES.find((entry) => entry.code === language);
  return found ? { spelling: found.spelling } : {};
}
