import { WritingLanguage } from "@custom-types/styles-types";
import { MenuItem, TextField } from "@components/ui";
import { WRITING_LANGUAGES } from "@shared/style/writing-language";

/** What the choice can and cannot do, said wherever it is made */
const HINT =
  "Used for AI wording, the PDF and, where the browser supports it, spell check. Chrome and some others check spelling and take dictation in the language set in the browser or on the computer.";

/** The writing language, for a template (Design) and the default (Settings) */
export function DropdownWritingLanguage({
  label,
  value,
  onChange,
}: {
  label: string;
  value: WritingLanguage;
  onChange: (language: WritingLanguage) => void;
}): JSX.Element {
  return (
    <TextField
      select
      fullWidth
      label={label}
      value={value}
      helperText={HINT}
      onChange={(event) => onChange(event.target.value as WritingLanguage)}
    >
      {WRITING_LANGUAGES.map((entry) => (
        <MenuItem key={entry.code} value={entry.code}>
          {entry.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
