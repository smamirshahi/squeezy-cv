import {
  Array,
  Literal,
  Number,
  Object,
  Static,
  String,
  Union,
} from "runtypes";

/** The current version of the company format. Bump it together with a migration. */
export const CURRENT_COMPANY_VERSION = 1;

/** Company ids become file names, so only these characters are allowed */
export const COMPANY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const INTEREST_LEVELS = ["high", "medium", "low"] as const;
export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;

const InterestSchema = Union(
  Literal("high"),
  Literal("medium"),
  Literal("low")
);
const WorkModeSchema = Union(
  Literal("remote"),
  Literal("hybrid"),
  Literal("onsite")
);

/** A company the user would like to apply to. It is never part of a CV. */
export const CompanySchema = Object({
  /** Stable id, also the file name */
  id: String,

  /** Format version of the company */
  version: Number,

  name: String,
  website: String.optional(),
  careerUrl: String.optional(),

  /** Why the user is interested */
  why: String.optional(),
  notes: String.optional(),
  interest: InterestSchema.optional(),
  location: String.optional(),
  workMode: WorkModeSchema.optional(),
  tags: Array(String),

  /** Day the career page was last looked at, "YYYY-MM-DD" */
  lastChecked: String.optional(),

  /** Day it was added, "YYYY-MM-DD" */
  createdAt: String,
});

export type Company = Static<typeof CompanySchema>;
export type InterestLevel = Static<typeof InterestSchema>;
export type WorkMode = Static<typeof WorkModeSchema>;

/** What the user types when adding a company */
export const NewCompanySchema = Object({
  name: String,
  website: String.optional(),
  careerUrl: String.optional(),
  why: String.optional(),
  notes: String.optional(),
  interest: InterestSchema.optional(),
  location: String.optional(),
  workMode: WorkModeSchema.optional(),
  tags: Array(String).optional(),
});

/** An empty string clears an optional field */
export const CompanyPatchSchema = Object({
  name: String.optional(),
  website: String.optional(),
  careerUrl: String.optional(),
  why: String.optional(),
  notes: String.optional(),
  interest: Union(InterestSchema, Literal("")).optional(),
  location: String.optional(),
  workMode: Union(WorkModeSchema, Literal("")).optional(),
  tags: Array(String).optional(),
  lastChecked: String.optional(),
});

export type NewCompany = Static<typeof NewCompanySchema>;
export type CompanyPatch = Static<typeof CompanyPatchSchema>;
