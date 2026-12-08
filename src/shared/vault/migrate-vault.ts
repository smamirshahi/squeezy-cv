import { nanoid } from "nanoid";
import { Array, Boolean, Object, String, Union, Static } from "runtypes";
import { assertNotNewer } from "@shared/migration/export-meta";
import {
  MigrationStep,
  runMigrations,
} from "@shared/migration/migration-registry";
import { MetaDataSchema } from "@custom-types/json-types";
import { SkillItemSchema } from "@custom-types/skill-types";
import { StyleSchema } from "@custom-types/styles-types";
import {
  Bullet,
  CURRENT_VAULT_VERSION,
  CvFile,
  CvFileSchema,
  Item,
  LinkItem,
  Section,
} from "@custom-types/vault-types";

/**
 * Lenient shape of every CV file written before the vault existed. It accepts both the
 * current legacy format and older exports (bullets as {id, text} objects, missing
 * `shouldShow`, missing `bulletPointIcon`).
 */
const LegacyBulletSchema = Union(String, Object({ id: String, text: String }));

const LegacyFileSchema = Object({
  metaData: MetaDataSchema,
  data: Object({
    personalInfo: Object({ name: String, jobTitle: String }),
    contactInfo: Object({
      email: String,
      phone: String,
      location: String,
      linkedInId: String,
      gitHubId: String,
    }),
    professionalSummary: String,
    experiences: Array(
      Object({
        id: String,
        jobTitle: String,
        company: String,
        location: String,
        remote: String.optional(),
        startDate: String,
        endDate: String.optional(),
        bulletPoints: Array(LegacyBulletSchema),
        shouldShow: Boolean.optional(),
      })
    ),
    educations: Array(
      Object({
        id: String,
        degree: String,
        institute: String,
        fieldOfStudy: String.optional(),
        location: String,
        remote: String.optional(),
        startDate: String,
        endDate: String.optional(),
        dissertationTitle: String.optional(),
        shouldShow: Boolean.optional(),
      })
    ),
    skills: Array(
      Object({
        id: String,
        category: String,
        items: Array(SkillItemSchema),
        shouldShow: Boolean.optional(),
      })
    ),
  }),
  style: Object({}),
});

type LegacyFile = Static<typeof LegacyFileSchema>;

/** Creates ids. Injectable so tests can be deterministic. */
export type IdGenerator = () => string;

/** One step that turns vault version N into version N+1 (raw JSON in, raw JSON out) */
export type VaultMigration = (raw: Record<string, unknown>) => unknown;

/** Sections whose items keep their bullets (a skill group's bullets are its skills) */
const KEEPS_BULLETS = new Set(["skills", "summary"]);

/**
 * Version 1 to 2 (#244): an item's bullets become lines of its free-text description (after any
 * description it already had), and the item keeps no bullets. Bullets of a job's own making
 * come from the description later. Alternative wordings (short/long/formal) are dropped.
 */
export const foldBulletsIntoDescriptions: VaultMigration = (raw) => {
  const vault = isRecord(raw.vault) ? raw.vault : {};
  const sections = globalThis.Array.isArray(vault.sections)
    ? vault.sections
    : [];
  return {
    ...raw,
    vault: {
      ...vault,
      version: 2,
      sections: sections.map((section: unknown) => {
        if (
          !isRecord(section) ||
          KEEPS_BULLETS.has(globalThis.String(section.type)) ||
          !globalThis.Array.isArray(section.items)
        ) {
          return section;
        }
        return {
          ...section,
          items: section.items.map((item: unknown) => {
            if (!isRecord(item) || !globalThis.Array.isArray(item.bullets)) {
              return item;
            }
            const fields = isRecord(item.fields) ? item.fields : {};
            const lines = [
              typeof fields.description === "string" ? fields.description : "",
              ...item.bullets.map((bullet: unknown) =>
                isRecord(bullet) && typeof bullet.text === "string"
                  ? bullet.text.trim()
                  : ""
              ),
            ].filter((line) => line.trim() !== "");
            return {
              ...item,
              fields:
                lines.length > 0
                  ? { ...fields, description: lines.join("\n") }
                  : fields,
              bullets: [],
            };
          }),
        };
      }),
    },
  };
};

const MONTHS_PER_YEAR = 12;
const MONTH_NAMES = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/**
 * An award's older free-text date as the stored day ("2024-03-01"): "Mar 2024", "March 2024",
 * "03/2024", "2024-03". Anything else (a bare year, other text) is not a month and stays as it is.
 */
export function awardDateToDay(text: string): string {
  const value = text.trim();
  const named = /^([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(value);
  if (named) {
    const month = MONTH_NAMES.indexOf(named[1].slice(0, 3).toLowerCase());
    if (month >= 0) {
      return `${named[2]}-${globalThis.String(month + 1).padStart(2, "0")}-01`;
    }
  }
  const numeric = /^(\d{1,2})[/.-](\d{4})$/.exec(value);
  if (
    numeric &&
    Number(numeric[1]) >= 1 &&
    Number(numeric[1]) <= MONTHS_PER_YEAR
  ) {
    return `${numeric[2]}-${numeric[1].padStart(2, "0")}-01`;
  }
  const iso = /^(\d{4})-(\d{2})$/.exec(value);
  if (iso && Number(iso[2]) >= 1 && Number(iso[2]) <= MONTHS_PER_YEAR) {
    return `${value}-01`;
  }
  return text;
}

/**
 * Version 2 to 3 (first part): the date of an award is a month picker now, stored as a day ("2024-03-01").
 * A free text that names a month and a year is converted; a bare year or other text is kept as
 * it was (it still shows on the CV, and the editor shows it as a note).
 */
export const awardDatesToDays: VaultMigration = (raw) => {
  const vault = isRecord(raw.vault) ? raw.vault : {};
  const sections = globalThis.Array.isArray(vault.sections)
    ? vault.sections
    : [];
  return {
    ...raw,
    vault: {
      ...vault,
      version: 3,
      sections: sections.map((section: unknown) => {
        if (
          !isRecord(section) ||
          section.type !== "awards" ||
          !globalThis.Array.isArray(section.items)
        ) {
          return section;
        }
        return {
          ...section,
          items: section.items.map((item: unknown) => {
            if (!isRecord(item) || !isRecord(item.fields)) {
              return item;
            }
            const date = item.fields.date;
            return typeof date === "string"
              ? {
                  ...item,
                  fields: { ...item.fields, date: awardDateToDay(date) },
                }
              : item;
          }),
        };
      }),
    },
  };
};

/** Version 2 to 3 (second part): skills have no "years" any more, so a stored value is dropped */
export const dropSkillYears: VaultMigration = (raw) => {
  const vault = isRecord(raw.vault) ? raw.vault : {};
  const sections = globalThis.Array.isArray(vault.sections)
    ? vault.sections
    : [];
  return {
    ...raw,
    vault: {
      ...vault,
      version: 3,
      sections: sections.map((section: unknown) => {
        if (!isRecord(section) || !globalThis.Array.isArray(section.items)) {
          return section;
        }
        return {
          ...section,
          items: section.items.map((item: unknown) => {
            if (!isRecord(item) || !globalThis.Array.isArray(item.bullets)) {
              return item;
            }
            return {
              ...item,
              bullets: item.bullets.map((bullet: unknown) => {
                if (!isRecord(bullet) || !("years" in bullet)) {
                  return bullet;
                }
                const { years: _years, ...rest } = bullet;
                return rest;
              }),
            };
          }),
        };
      }),
    },
  };
};

/**
 * Version 3 to 4 (#501): an optional `defaultWritingLanguage`. Nothing to rewrite; an older
 * file has no choice made, so the browser's language is followed.
 */
const addDefaultWritingLanguage: VaultMigration = (raw) => ({
  ...raw,
  vault: { ...(isRecord(raw.vault) ? raw.vault : {}), version: 4 },
});

/** Key N migrates the vault from version N to N+1. */
const VAULT_MIGRATIONS: Record<number, VaultMigration> = {
  1: foldBulletsIntoDescriptions,
  2: (raw) => dropSkillYears(awardDatesToDays(raw) as Record<string, unknown>),
  3: addDefaultWritingLanguage,
};

/** A legacy file is converted to this vault version first, then the chain brings it up to date */
const LEGACY_TARGET_VERSION = 1;

const LINKEDIN_BASE_URL = "https://www.linkedin.com/in/";
const GITHUB_BASE_URL = "https://github.com/";

function toUrl(idOrUrl: string, baseUrl: string): string {
  return /^https?:\/\//i.test(idOrUrl) ? idOrUrl : `${baseUrl}${idOrUrl}`;
}

function definedFields(
  fields: Record<string, string | undefined>
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of globalThis.Object.entries(fields)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !globalThis.Array.isArray(value)
  );
}

/** Converts a pre-vault CV file into the current vault file */
export function migrateLegacyFile(
  raw: unknown,
  newId: IdGenerator = nanoid
): CvFile {
  const legacy: LegacyFile = LegacyFileSchema.check(raw);
  const { data } = legacy;

  function toBullet(b: string | { id: string; text: string }): Bullet {
    return typeof b === "string"
      ? { id: newId(), text: b, tags: [] }
      : { id: b.id, text: b.text, tags: [] };
  }

  const links: LinkItem[] = [];
  if (data.contactInfo.linkedInId) {
    links.push({
      id: newId(),
      label: "LinkedIn",
      url: toUrl(data.contactInfo.linkedInId, LINKEDIN_BASE_URL),
      tags: [],
    });
  }
  if (data.contactInfo.gitHubId) {
    links.push({
      id: newId(),
      label: "GitHub",
      url: toUrl(data.contactInfo.gitHubId, GITHUB_BASE_URL),
      tags: [],
    });
  }

  const summaryItems: Item[] = data.professionalSummary
    ? [
        {
          id: newId(),
          fields: { text: data.professionalSummary },
          bullets: [],
          tags: [],
          shouldShow: true,
        },
      ]
    : [];

  const sections: Section[] = [
    {
      id: "summary",
      type: "summary",
      title: "Professional Summary",
      items: summaryItems,
    },
    {
      id: "experience",
      type: "experience",
      title: "Work Experience",
      items: data.experiences.map((e) => ({
        id: e.id,
        fields: definedFields({
          jobTitle: e.jobTitle,
          company: e.company,
          location: e.location,
          remote: e.remote,
          startDate: e.startDate,
          endDate: e.endDate,
        }),
        bullets: e.bulletPoints.map(toBullet),
        tags: [],
        shouldShow: e.shouldShow ?? true,
      })),
    },
    {
      id: "education",
      type: "education",
      title: "Education",
      items: data.educations.map((e) => ({
        id: e.id,
        fields: definedFields({
          degree: e.degree,
          institute: e.institute,
          fieldOfStudy: e.fieldOfStudy,
          location: e.location,
          remote: e.remote,
          startDate: e.startDate,
          endDate: e.endDate,
          dissertationTitle: e.dissertationTitle,
        }),
        bullets: [],
        tags: [],
        shouldShow: e.shouldShow ?? true,
      })),
    },
    {
      id: "skills",
      type: "skills",
      title: "Skills",
      items: data.skills.map((s) => ({
        id: s.id,
        fields: { category: s.category },
        bullets: s.items.map((i) => ({
          id: i.id,
          text: i.name,
          tags: [],
          rating: i.rating,
        })),
        tags: [],
        shouldShow: s.shouldShow ?? true,
      })),
    },
  ];

  const style = StyleSchema.check({
    bulletPointIcon: "disc",
    ...(isRecord(raw) && isRecord(raw.style) ? raw.style : {}),
  });

  return {
    metaData: legacy.metaData,
    vault: {
      version: LEGACY_TARGET_VERSION,
      profile: {
        fullName: data.personalInfo.name,
        headline: data.personalInfo.jobTitle || undefined,
        email: data.contactInfo.email || undefined,
        phone: data.contactInfo.phone || undefined,
        location: data.contactInfo.location || undefined,
      },
      links,
      sections,
    },
    style,
  };
}

/**
 * Reads any supported CV file (legacy or any vault version) and returns the current
 * format. Throws a descriptive error for files it cannot read, including files written
 * by a newer version of the app.
 */
export function migrateCvFile(
  raw: unknown,
  options: {
    newId?: IdGenerator;
    migrations?: Record<number, VaultMigration>;
    currentVersion?: number;
  } = {}
): CvFile {
  const {
    newId = nanoid,
    migrations = VAULT_MIGRATIONS,
    currentVersion = CURRENT_VAULT_VERSION,
  } = options;

  if (!isRecord(raw)) {
    throw new Error("CV file must be a JSON object.");
  }

  assertNotNewer(raw);

  if (!("vault" in raw)) {
    return migrateCvFile(migrateLegacyFile(raw, newId), options);
  }

  const vault = raw.vault;
  const version = isRecord(vault) ? vault.version : undefined;
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    throw new Error("CV file has no valid vault version.");
  }
  if (version > currentVersion) {
    throw new Error(
      `CV file is version ${version}, but this app only supports up to ${currentVersion}. Update the app.`
    );
  }

  const steps: MigrationStep[] = globalThis.Object.entries(migrations).map(
    ([from, migrate]) => ({
      kind: "cv-file",
      fromVersion: Number(from),
      toVersion: Number(from) + 1,
      migrate: (json) => migrate(json) as Record<string, unknown>,
    })
  );
  const current = runMigrations(raw, "cv-file", version, currentVersion, steps);

  return CvFileSchema.check(current);
}
