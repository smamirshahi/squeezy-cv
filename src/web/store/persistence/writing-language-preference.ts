import { WritingLanguage } from "@custom-types/styles-types";
import {
  FALLBACK_WRITING_LANGUAGE,
  WRITING_LANGUAGES,
} from "@shared/style/writing-language";

const STORAGE_KEY = "squeezy-cv-writing-language";

/** The writing language new templates get (Settings), kept in this browser only */
export function readDefaultWritingLanguage(): WritingLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return (
      WRITING_LANGUAGES.find((entry) => entry.code === saved)?.code ??
      FALLBACK_WRITING_LANGUAGE
    );
  } catch {
    // no storage (private mode, or not in a browser)
    return FALLBACK_WRITING_LANGUAGE;
  }
}

export function saveDefaultWritingLanguage(language: WritingLanguage): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // private mode: the choice lasts only while the dialog is open
  }
}
