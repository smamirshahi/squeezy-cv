import { Box, MenuItem, TextField } from "@components/ui";
import {
  Company,
  INTEREST_LEVELS,
  NewCompany,
  WORK_MODES,
} from "@custom-types/company-types";
import {
  INTEREST_LABELS,
  WORK_MODE_LABELS,
} from "@shared/company/company-utils";

/** What the form holds: every field as the text in its box */
export interface CompanyDraft {
  name: string;
  website: string;
  careerUrl: string;
  why: string;
  notes: string;
  interest: "" | NonNullable<NewCompany["interest"]>;
  location: string;
  workMode: "" | NonNullable<NewCompany["workMode"]>;
  /** Separated by commas */
  tags: string;
}

export function draftOf(company?: Company): CompanyDraft {
  return {
    name: company?.name ?? "",
    website: company?.website ?? "",
    careerUrl: company?.careerUrl ?? "",
    why: company?.why ?? "",
    notes: company?.notes ?? "",
    interest: company?.interest ?? "",
    location: company?.location ?? "",
    workMode: company?.workMode ?? "",
    tags: company?.tags.join(", ") ?? "",
  };
}

export function tagsOf(draft: CompanyDraft): string[] {
  return draft.tags.split(",");
}

interface Props {
  draft: CompanyDraft;
  onChange: (draft: CompanyDraft) => void;
}

/** The boxes of a company, used when adding one and when editing it */
export function CompanyFields({ draft, onChange }: Props): JSX.Element {
  function field(key: keyof CompanyDraft): {
    value: string;
    onChange: (event: { target: { value: string } }) => void;
    size: "small";
    fullWidth: true;
  } {
    return {
      value: draft[key],
      onChange: (event) => onChange({ ...draft, [key]: event.target.value }),
      size: "small",
      fullWidth: true,
    };
  }

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
        gap: 2,
        "& > .wide": { gridColumn: "1 / -1" },
      }}
    >
      <TextField
        className="wide"
        label="Company name"
        required
        {...field("name")}
      />
      <TextField label="Website" type="url" {...field("website")} />
      <TextField label="Career page" type="url" {...field("careerUrl")} />
      <TextField
        className="wide"
        label="Why I am interested"
        multiline
        minRows={3}
        {...field("why")}
      />
      <TextField select label="Interest" {...field("interest")}>
        <MenuItem value="">Not set</MenuItem>
        {INTEREST_LEVELS.map((level) => (
          <MenuItem key={level} value={level}>
            {INTEREST_LABELS[level]}
          </MenuItem>
        ))}
      </TextField>
      <TextField select label="Work mode" {...field("workMode")}>
        <MenuItem value="">Not set</MenuItem>
        {WORK_MODES.map((mode) => (
          <MenuItem key={mode} value={mode}>
            {WORK_MODE_LABELS[mode]}
          </MenuItem>
        ))}
      </TextField>
      <TextField label="Location" {...field("location")} />
      <TextField
        label="Tags"
        helperText="Separate with commas"
        {...field("tags")}
      />
      <TextField
        className="wide"
        label="Notes"
        multiline
        minRows={3}
        {...field("notes")}
      />
    </Box>
  );
}
