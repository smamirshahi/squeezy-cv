import { useMemo } from "react";
import { Section } from "@custom-types/vault-types";
import { sectionsOnPage } from "@shared/vault/page-structure";
import { activeVariantSelector } from "@store/jobs/jobs-slice";
import { useAppSelector } from "@store/store-helper";
import { sectionsSelector } from "@store/vault/vault-slice";

/** The vault's sections the active job shows: see `sectionsOnPage` */
export function useJobSections(): Section[] {
  const sections = useAppSelector(sectionsSelector);
  const { layout, hiddenSections } = useAppSelector(activeVariantSelector);
  return useMemo(
    () => sectionsOnPage(sections, layout, hiddenSections),
    [sections, layout, hiddenSections]
  );
}
