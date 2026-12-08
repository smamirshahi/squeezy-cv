import { useLayoutEffect } from "react";
import { writingLanguageSelector } from "@store/cv-data/cv-data-slice";
import { useAppSelector } from "@store/store-helper";

/**
 * Puts the writing language of the CV on `<html lang>`, so every field (dialogs too), the preview
 * and the printed page carry it: the browser uses it for spell check, hyphenation and the PDF's
 * language. A layout effect, so it is set before the PDF renderer sees the page as ready.
 */
export function useDocumentLanguage(): void {
  const language = useAppSelector(writingLanguageSelector);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
}
