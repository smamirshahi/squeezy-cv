import { useState } from "react";
import { WritingLanguage } from "@custom-types/styles-types";
import { Paper, Typography } from "@components/ui";
import { DropdownWritingLanguage } from "@pages/editor-page/sections/editor-style-settings/dropdown-writing-language";
import { setWritingLanguage } from "@store/cv-data/cv-data-slice";
import {
  readDefaultWritingLanguage,
  saveDefaultWritingLanguage,
} from "@store/persistence/writing-language-preference";
import { useAppDispatch, useAppSelector } from "@store/store-helper";

/**
 * Settings: the writing language new templates start with. While no template is saved yet, the
 * one on screen follows the choice too.
 */
export function WritingLanguageSettings(): JSX.Element {
  const dispatch = useAppDispatch();
  const hasNoSavedTemplate = useAppSelector(
    (state) =>
      Object.keys(state.persistence.saved?.templates ?? {}).length === 0
  );
  const [language, setLanguage] = useState<WritingLanguage>(
    readDefaultWritingLanguage
  );

  return (
    <Paper sx={{ p: 2, display: "grid", gap: 1.5 }}>
      <Typography sx={{ fontSize: 13 }}>
        New templates start with this language. Each template keeps its own,
        under Templates, Design, Page.
      </Typography>
      <DropdownWritingLanguage
        label="Writing language for new templates"
        value={language}
        onChange={(next) => {
          setLanguage(next);
          saveDefaultWritingLanguage(next);
          if (hasNoSavedTemplate) {
            dispatch(setWritingLanguage(next));
          }
        }}
      />
    </Paper>
  );
}
