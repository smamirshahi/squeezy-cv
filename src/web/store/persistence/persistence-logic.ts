import { MetaData } from "@custom-types/json-types";
import { Job } from "@custom-types/job-types";
import { Style } from "@custom-types/styles-types";
import { Template } from "@custom-types/template-types";
import { Vault } from "@custom-types/vault-types";
import { createCvFile } from "@shared/vault/cv-file";

/** What is on disk (or about to be), as the text of each file */
export interface SavedState {
  vault: string;

  /** Template id -> the text of its file */
  templates: Record<string, string>;

  /** Job id -> the text of its file */
  jobs: Record<string, string>;
}

function textsById(list: { id: string }[]): Record<string, string> {
  return Object.fromEntries(
    list.map((entry) => [entry.id, JSON.stringify(entry)])
  );
}

/** The text of the files for the current data */
export function toSavedState(
  vault: Vault,
  metaData: MetaData,
  style: Style,
  templates: Template[],
  jobs: Job[]
): SavedState {
  return {
    vault: JSON.stringify(createCvFile(vault, metaData, style)),
    templates: textsById(templates),
    jobs: textsById(jobs),
  };
}

export interface SavePlan {
  shouldSaveVault: boolean;
  templatesToSave: string[];
  templatesToDelete: string[];
  jobsToSave: string[];
  jobsToDelete: string[];
}

function changedIds(
  saved: Record<string, string>,
  current: Record<string, string>
): { toSave: string[]; toDelete: string[] } {
  return {
    toSave: Object.keys(current).filter((id) => saved[id] !== current[id]),
    toDelete: Object.keys(saved).filter((id) => !(id in current)),
  };
}

/** What has to be written so that disk matches `current`. `saved` null means nothing is on disk yet. */
export function planSave(
  saved: SavedState | null,
  current: SavedState
): SavePlan {
  const templates = changedIds(saved?.templates ?? {}, current.templates);
  const jobs = changedIds(saved?.jobs ?? {}, current.jobs);
  return {
    shouldSaveVault: saved?.vault !== current.vault,
    templatesToSave: templates.toSave,
    templatesToDelete: templates.toDelete,
    jobsToSave: jobs.toSave,
    jobsToDelete: jobs.toDelete,
  };
}

/** True if anything differs from what is on disk */
export function isDirty(
  saved: SavedState | null,
  current: SavedState
): boolean {
  const plan = planSave(saved, current);
  return (
    plan.shouldSaveVault ||
    plan.templatesToSave.length > 0 ||
    plan.templatesToDelete.length > 0 ||
    plan.jobsToSave.length > 0 ||
    plan.jobsToDelete.length > 0
  );
}

/** The data in the store that ends up in the files */
export interface CurrentData {
  vault: Vault;
  metaData: MetaData;
  style: Style;
  templates: Template[];
  jobs: Job[];
}

/**
 * True when `JSON.stringify(value)` would give the text that `parsed` was read from (same
 * values, same key order), found without writing any text. It stops at the first difference,
 * and a string such as the photo is only compared, never copied or escaped.
 */
export function isSameJson(value: unknown, parsed: unknown): boolean {
  if (value === parsed) {
    return true;
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return parsed === null;
  }
  if (
    typeof value !== "object" ||
    value === null ||
    typeof parsed !== "object" ||
    parsed === null
  ) {
    return false;
  }
  if (Array.isArray(value) || Array.isArray(parsed)) {
    return (
      Array.isArray(value) &&
      Array.isArray(parsed) &&
      value.length === parsed.length &&
      value.every((entry, i) => isSameJson(entry ?? null, parsed[i]))
    );
  }
  const record = value as Record<string, unknown>;
  const other = parsed as Record<string, unknown>;
  const otherKeys = Object.keys(other);
  let matched = 0;
  for (const key of Object.keys(record)) {
    // a field that is undefined is not written to the file
    if (record[key] === undefined) {
      continue;
    }
    if (otherKeys[matched] !== key || !isSameJson(record[key], other[key])) {
      return false;
    }
    matched += 1;
  }
  return matched === otherKeys.length;
}

interface ParsedState {
  vault: unknown;
  templates: Map<string, unknown>;
  jobs: Map<string, unknown>;
}

/** The saved texts read back, once per saved state */
const parsedStates = new WeakMap<SavedState, ParsedState>();

function parseById(texts: Record<string, string>): Map<string, unknown> {
  return new Map(
    Object.entries(texts).map(([id, text]) => [id, JSON.parse(text) as unknown])
  );
}

function parsedStateOf(saved: SavedState): ParsedState {
  let parsed = parsedStates.get(saved);
  if (!parsed) {
    parsed = {
      vault: JSON.parse(saved.vault) as unknown,
      templates: parseById(saved.templates),
      jobs: parseById(saved.jobs),
    };
    parsedStates.set(saved, parsed);
  }
  return parsed;
}

function isSameList(
  list: { id: string }[],
  saved: Map<string, unknown>
): boolean {
  return (
    list.length === saved.size &&
    list.every((entry) => isSameJson(entry, saved.get(entry.id)))
  );
}

/** The same answer as `isDirty(saved, toSavedState(...))`, without turning the data into text */
export function hasUnsavedData(
  saved: SavedState | null,
  current: CurrentData
): boolean {
  if (!saved) {
    return true;
  }
  const parsed = parsedStateOf(saved);
  return !(
    isSameList(current.templates, parsed.templates) &&
    isSameList(current.jobs, parsed.jobs) &&
    isSameJson(
      createCvFile(current.vault, current.metaData, current.style),
      parsed.vault
    )
  );
}
