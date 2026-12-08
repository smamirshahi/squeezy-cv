import { WritingLanguage } from "@custom-types/styles-types";
import { Paper, Typography } from "@components/ui";
import { DropdownWritingLanguage } from "@pages/editor-page/sections/editor-style-settings/dropdown-writing-language";
import {
  WRITING_LANGUAGES,
  writingLanguageFor,
} from "@shared/style/writing-language";
import { setWritingLanguage } from "@store/cv-data/cv-data-slice";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import { setDefaultWritingLanguage } from "@store/vault/vault-slice";

/**
 * Settings: the writing language new templates start with, saved with the CV data. While no
 * template is saved yet, the one on screen follows the choice too.
 */
export function WritingLanguageSettings(): JSX.Element {
  const dispatch = useAppDispatch();
  const hasNoSavedTemplate = useAppSelector(
    (state) =>
      Object.keys(state.persistence.saved?.templates ?? {}).length === 0
  );
  const chosen = useAppSelector((state) => state.vault.defaultWritingLanguage);
  const fromBrowser = writingLanguageFor(navigator.language);
  const browserLabel = WRITING_LANGUAGES.find(
    (entry) => entry.code === fromBrowser
  )?.label;

  function choose(next: WritingLanguage | undefined): void {
    dispatch(setDefaultWritingLanguage(next));
    if (hasNoSavedTemplate) {
      dispatch(setWritingLanguage(next ?? fromBrowser));
    }
  }

  return (
    <Paper sx={{ p: 2, display: "grid", gap: 1.5 }}>
      <Typography sx={{ fontSize: 13 }}>
        New templates start with this language. Each template keeps its own,
        under Templates, Design, Page.
      </Typography>
      <DropdownWritingLanguage
        label="Writing language for new templates"
        value={chosen}
        automaticLabel={`Browser language: ${browserLabel}`}
        onChange={choose}
      />
    </Paper>
  );
}
