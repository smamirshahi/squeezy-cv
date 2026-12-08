import { WritingLanguage } from "@custom-types/styles-types";
import { MenuItem, TextField } from "@components/ui";
import { WRITING_LANGUAGES } from "@shared/style/writing-language";

/** What the choice can and cannot do, said wherever it is made */
const HINT =
  "Used for AI wording, the PDF and, where the browser supports it, spell check. Chrome and some others check spelling and take dictation in the language set in the browser or on the computer.";

/** The value of the "not chosen" entry, which only the default has */
const AUTOMATIC = "automatic";

/** The writing language, for a template (Design) and the default (Settings) */
export function DropdownWritingLanguage({
  label,
  value,
  automaticLabel,
  onChange,
}: {
  label: string;
  /** Undefined = not chosen (only with `automaticLabel`) */
  value: WritingLanguage | undefined;
  /** Adds an entry for "not chosen", first in the list */
  automaticLabel?: string;
  onChange: (language: WritingLanguage | undefined) => void;
}): JSX.Element {
  return (
    <TextField
      select
      fullWidth
      label={label}
      value={value ?? AUTOMATIC}
      helperText={HINT}
      onChange={(event) =>
        onChange(
          WRITING_LANGUAGES.find((entry) => entry.code === event.target.value)
            ?.code
        )
      }
    >
      {automaticLabel && (
        <MenuItem value={AUTOMATIC}>{automaticLabel}</MenuItem>
      )}
      {WRITING_LANGUAGES.map((entry) => (
        <MenuItem key={entry.code} value={entry.code}>
          {entry.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
