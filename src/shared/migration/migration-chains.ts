import { CURRENT_APPLICATION_VERSION } from "@custom-types/application-types";
import { CURRENT_CANDIDATE_VERSION } from "@custom-types/candidate-types";
import { CURRENT_JOB_VERSION } from "@custom-types/job-types";
import { CURRENT_COMPANY_VERSION } from "@custom-types/company-types";
import { CURRENT_TEMPLATE_VERSION } from "@custom-types/template-types";
import { CURRENT_VAULT_VERSION } from "@custom-types/vault-types";
import {
  CURRENT_BACKUP_VERSION,
  FileKind,
  assertNotNewer,
  readExportMeta,
} from "@shared/migration/export-meta";
import {
  MigrationStep,
  runMigrations,
} from "@shared/migration/migration-registry";
import { APP_VERSION } from "@shared/version";

/** The kinds that are one JSON object with a `version` field (the vault chain lives in `migrate-vault.ts`) */
export type ChainKind =
  "job" | "template" | "application" | "candidate" | "company";

interface Chain {
  /** The format version this app writes and reads */
  current: number;
  /** One step per past version, in order. Adding a format change = bump `current` and add a step here. */
  steps: MigrationStep[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Template 1 to 2 (#477): work experience and education get an order of their own, and
 * publications get their link, name, author and order settings. Missing values were drawn the
 * way these defaults say, so a template keeps its look.
 */
const TEMPLATE_V1_TO_V2: MigrationStep = {
  kind: "template",
  fromVersion: 1,
  toVersion: 2,
  migrate: (json) => {
    const style = isPlainObject(json.style) ? json.style : {};
    return {
      ...json,
      style: {
        publicationLinks: "end",
        highlightOwnName: true,
        maxAuthors: 6,
        publicationOrder: "newest",
        experienceOrder: "newest",
        educationOrder: "newest",
        ...style,
      },
    };
  },
};

/**
 * Job 1 to 2 and application 1 to 2 (#559): an optional `deletedAt` marks an item moved to the
 * Deleted section. Nothing to rewrite; old files simply have no such field.
 */
const JOB_V1_TO_V2: MigrationStep = {
  kind: "job",
  fromVersion: 1,
  toVersion: 2,
  migrate: (json) => ({ ...json }),
};
/**
 * Job 2 to 3 (#623): an optional `kind: "general"` marks a CV without a job offer. Nothing to
 * rewrite; every older job was made for a job offer, which is what a missing `kind` means.
 */
const JOB_V2_TO_V3: MigrationStep = {
  kind: "job",
  fromVersion: 2,
  toVersion: 3,
  migrate: (json) => ({ ...json }),
};
/** The one job title of an old job or variant (`headline`) becomes the list `headlines` (#630) */
function withTitleList(json: Record<string, unknown>): Record<string, unknown> {
  const { headline, ...rest } = json;
  return typeof headline === "string" && headline.trim() !== ""
    ? { ...rest, headlines: [headline] }
    : rest;
}

/** Job 3 to 4 (#630): a job can show several titles */
const JOB_V3_TO_V4: MigrationStep = {
  kind: "job",
  fromVersion: 3,
  toVersion: 4,
  migrate: withTitleList,
};
/**
 * Template 2 to 3 (#630): an optional `style.titleDelimiter`. Nothing to rewrite; a missing
 * value means "|".
 */
const TEMPLATE_V2_TO_V3: MigrationStep = {
  kind: "template",
  fromVersion: 2,
  toVersion: 3,
  migrate: (json) => ({ ...json }),
};
/**
 * Template 3 to 4 (#501): an optional `style.writingLanguage`. Nothing to rewrite; a missing
 * value means "en-GB", the spelling the app used before.
 */
const TEMPLATE_V3_TO_V4: MigrationStep = {
  kind: "template",
  fromVersion: 3,
  toVersion: 4,
  migrate: (json) => ({ ...json }),
};
const APPLICATION_V1_TO_V2: MigrationStep = {
  kind: "application",
  fromVersion: 1,
  toVersion: 2,
  migrate: (json) => ({ ...json }),
};

/**
 * Application 2 to 3 (#630): the frozen variant gets the title list too, so a copy made from it
 * keeps its title. The drawn document already holds the finished line and is not touched.
 */
const APPLICATION_V2_TO_V3: MigrationStep = {
  kind: "application",
  fromVersion: 2,
  toVersion: 3,
  migrate: (json) => {
    const { submitted } = json;
    return isPlainObject(submitted) && isPlainObject(submitted.variant)
      ? {
          ...json,
          submitted: {
            ...submitted,
            variant: withTitleList(submitted.variant),
          },
        }
      : { ...json };
  },
};

/**
 * The single place where the migration chains of the simple file kinds are registered. Every chain starts
 * empty at version 1. `migration-guard.test.ts` fails when `current` has no step from the version before.
 */
export const MIGRATION_CHAINS: Record<ChainKind, Chain> = {
  job: {
    current: CURRENT_JOB_VERSION,
    steps: [JOB_V1_TO_V2, JOB_V2_TO_V3, JOB_V3_TO_V4],
  },
  template: {
    current: CURRENT_TEMPLATE_VERSION,
    steps: [TEMPLATE_V1_TO_V2, TEMPLATE_V2_TO_V3, TEMPLATE_V3_TO_V4],
  },
  application: {
    current: CURRENT_APPLICATION_VERSION,
    steps: [APPLICATION_V1_TO_V2, APPLICATION_V2_TO_V3],
  },
  candidate: { current: CURRENT_CANDIDATE_VERSION, steps: [] },
  company: { current: CURRENT_COMPANY_VERSION, steps: [] },
};

/** Every file kind with the current format version, for the guard test and for documentation */
export const CURRENT_FORMAT_VERSIONS: Record<FileKind, number> = {
  "cv-file": CURRENT_VAULT_VERSION,
  vault: CURRENT_VAULT_VERSION,
  job: CURRENT_JOB_VERSION,
  template: CURRENT_TEMPLATE_VERSION,
  application: CURRENT_APPLICATION_VERSION,
  candidate: CURRENT_CANDIDATE_VERSION,
  company: CURRENT_COMPANY_VERSION,
  backup: CURRENT_BACKUP_VERSION,
};

/** What happened to a file that was made by an older version */
export interface UpgradeNotice {
  /** The app that wrote the file; undefined when the file has no `meta` (the oldest format) */
  fromAppVersion?: string;
  toAppVersion: string;
  fromFormat: number;
  toFormat: number;
}

/** "This file was made with Squeezy CV 0.5.0 and has been updated to 0.6.0." */
export function describeUpgrade(notice: UpgradeNotice): string {
  const from = notice.fromAppVersion
    ? `Squeezy CV ${notice.fromAppVersion}`
    : "an older version of Squeezy CV";
  return `This file was made with ${from} and has been updated to ${notice.toAppVersion}.`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Upgrades a job, template, application or candidate file to the current format. Throws a readable
 * message when the file is from a newer app. Anything that is not an object is returned as it is
 * (the schema check after it rejects it). `notice` is set only when a step had to run.
 */
export function upgradeFile(
  raw: unknown,
  kind: ChainKind
): { file: unknown; notice?: UpgradeNotice } {
  if (!isRecord(raw)) {
    return { file: raw };
  }
  assertNotNewer(raw);
  const { current, steps } = MIGRATION_CHAINS[kind];
  const meta = readExportMeta(raw);
  const stored = raw.version ?? meta?.formatVersion;
  const from = typeof stored === "number" ? stored : 1;
  if (from >= current) {
    // Too new a format version is left to runMigrations, which refuses it
    return from > current
      ? { file: runMigrations(raw, kind, from, current, steps) }
      : { file: raw };
  }
  const migrated = runMigrations(raw, kind, from, current, steps);
  return {
    file: { ...migrated, version: current },
    notice: {
      fromAppVersion: meta?.appVersion,
      toAppVersion: APP_VERSION,
      fromFormat: from,
      toFormat: current,
    },
  };
}
