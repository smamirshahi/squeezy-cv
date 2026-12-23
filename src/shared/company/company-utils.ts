import {
  Company,
  CompanyPatch,
  CURRENT_COMPANY_VERSION,
  InterestLevel,
  NewCompany,
  WorkMode,
} from "@custom-types/company-types";
import { DATE_PATTERN } from "@custom-types/application-types";

export class CompanyInputError extends Error {}

export const INTEREST_LABELS: Record<InterestLevel, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

export type CompanySort = "name" | "interest" | "lastChecked";

export const COMPANY_SORT_LABELS: Record<CompanySort, string> = {
  name: "Name A-Z",
  interest: "Interest",
  lastChecked: "Longest not checked",
};

const TEXT_FIELDS = [
  "website",
  "careerUrl",
  "why",
  "notes",
  "location",
] as const;

const INTEREST_RANK: Record<InterestLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};
const NO_INTEREST_RANK = 3;

function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text === undefined || text === "" ? undefined : text;
}

/** "example.com/jobs" becomes "https://example.com/jobs"; a text with a scheme stays */
function toAddress(value: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
}

/** True when the text may be used as a link: only http and https addresses */
export function isWebUrl(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function cleanTags(tags: string[]): string[] {
  return [
    ...new Set(tags.map((tag) => tag.trim()).filter((tag) => tag !== "")),
  ];
}

function requireName(name: string): void {
  if (name === "") {
    throw new CompanyInputError("Give the company a name.");
  }
}

function setOptional(company: Company, patch: CompanyPatch): void {
  for (const key of TEXT_FIELDS) {
    if (patch[key] === undefined) {
      continue;
    }
    const value = trimmed(patch[key]);
    if (value === undefined) {
      delete company[key];
    } else {
      company[key] =
        key === "website" || key === "careerUrl" ? toAddress(value) : value;
    }
  }
  if (patch.interest === "") {
    delete company.interest;
  } else if (patch.interest !== undefined) {
    company.interest = patch.interest;
  }
  if (patch.workMode === "") {
    delete company.workMode;
  } else if (patch.workMode !== undefined) {
    company.workMode = patch.workMode;
  }
}

/** Makes a company from what was typed. Only the name is needed. */
export function createCompany(
  input: NewCompany,
  id: string,
  today: string
): Company {
  const name = input.name.trim();
  requireName(name);
  const company: Company = {
    id,
    version: CURRENT_COMPANY_VERSION,
    name,
    tags: cleanTags(input.tags ?? []),
    createdAt: today,
  };
  const { tags: _tags, ...rest } = input;
  setOptional(company, rest);
  return company;
}

/** Applies a patch; an empty text removes an optional field */
export function updateCompany(company: Company, patch: CompanyPatch): Company {
  const next: Company = { ...company };
  if (patch.name !== undefined) {
    next.name = patch.name.trim();
    requireName(next.name);
  }
  setOptional(next, patch);
  if (patch.tags !== undefined) {
    next.tags = cleanTags(patch.tags);
  }
  if (patch.lastChecked !== undefined) {
    const day = trimmed(patch.lastChecked);
    if (day === undefined) {
      delete next.lastChecked;
    } else if (DATE_PATTERN.test(day)) {
      next.lastChecked = day;
    } else {
      throw new CompanyInputError(
        'The checked day must look like "2026-12-31".'
      );
    }
  }
  return next;
}

/** The same company, however it was typed: case and surrounding spaces do not count */
export function isSameCompany(a: string | undefined, b: string): boolean {
  const left = a?.trim().toLowerCase() ?? "";
  return left !== "" && left === b.trim().toLowerCase();
}

/** The companies that match the search text, in the chosen order */
export function arrangeCompanies(
  companies: Company[],
  search: string,
  sort: CompanySort
): Company[] {
  const words = search.trim().toLowerCase().split(/\s+/);
  const found = companies.filter((company) => {
    const text = [
      company.name,
      company.location,
      company.why,
      company.notes,
      ...company.tags,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const rank = (company: Company): number =>
    company.interest ? INTEREST_RANK[company.interest] : NO_INTEREST_RANK;
  return found.sort((a, b) => {
    const byName = a.name.localeCompare(b.name);
    if (sort === "interest") {
      return rank(a) - rank(b) || byName;
    }
    if (sort === "lastChecked") {
      // Never checked comes first
      return (a.lastChecked ?? "").localeCompare(b.lastChecked ?? "") || byName;
    }
    return byName;
  });
}
