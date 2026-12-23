import { SavedState } from "@store/persistence/persistence-logic";

/**
 * - session: taken by itself when the app opens
 * - manual: the user pressed "Capture now"
 * - before-restore: taken by itself right before going back, so going back can be undone
 */
export type RestorePointKind = "session" | "manual" | "before-restore";

/** What a restore point holds: what is saved, plus the companies (missing in older points) */
export type PointState = SavedState & {
  companies?: Record<string, string>;
};

/** A copy of everything the user can edit (vault, templates, jobs, companies) at one moment */
export interface RestorePoint {
  id: string;
  name: string;
  kind: RestorePointKind;

  /** When it was taken (milliseconds since 1970) */
  at: number;

  state: PointState;
}

/** How many restore points are kept */
export const MAX_RESTORE_POINTS = 20;

/** The points to throw away so that at most `max` stay: automatic ones go first, oldest first */
export function pointsToDrop(
  points: RestorePoint[],
  max: number = MAX_RESTORE_POINTS
): RestorePoint[] {
  const overflow = points.length - max;
  if (overflow <= 0) {
    return [];
  }
  const oldestFirst = [...points].sort((a, b) => a.at - b.at);
  const automatic = oldestFirst.filter((point) => point.kind !== "manual");
  const manual = oldestFirst.filter((point) => point.kind === "manual");
  return [...automatic, ...manual].slice(0, overflow);
}

/** True when both states hold exactly the same data */
export function isSameState(a: PointState, b: PointState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** One line of "what you will lose": an area of the CV and what changes in it */
export interface LossLine {
  area: string;
  text: string;
}

interface Named {
  name: string;
  text: string;
}

interface ParsedSection {
  title: string;
  items: Map<string, string>;
}

function parse(text: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function sectionsOf(vaultText: string): Map<string, ParsedSection> {
  const vault = parse(vaultText).vault as
    | {
        sections?: {
          id: string;
          title?: string;
          items?: { id: string }[];
        }[];
      }
    | undefined;
  const result = new Map<string, ParsedSection>();
  for (const section of vault?.sections ?? []) {
    result.set(section.id, {
      title: section.title || "Untitled section",
      items: new Map(
        (section.items ?? []).map((item) => [item.id, JSON.stringify(item)])
      ),
    });
  }
  return result;
}

/** The vault file without its sections: main info, links, page style and job data */
function restOfVault(vaultText: string): string {
  const file = parse(vaultText);
  const vault = { ...((file.vault as object | undefined) ?? {}) } as Record<
    string,
    unknown
  >;
  delete vault.sections;
  return JSON.stringify({ ...file, vault });
}

function counts(parts: [number, string][]): string {
  return parts
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${count} ${word}`)
    .join(", ");
}

/** Compares two id → text maps from the point of view of going back from `current` to `point` */
function compareById(
  current: Map<string, string>,
  point: Map<string, string>
): { edited: string[]; removed: string[]; back: string[] } {
  return {
    edited: [...point.keys()].filter(
      (id) => current.has(id) && current.get(id) !== point.get(id)
    ),
    removed: [...current.keys()].filter((id) => !point.has(id)),
    back: [...point.keys()].filter((id) => !current.has(id)),
  };
}

function nameOf(file: Record<string, unknown>): string {
  return typeof file.name === "string" && file.name ? file.name : "Untitled";
}

function namedFiles(files: Record<string, string>): Map<string, Named> {
  return new Map(
    Object.entries(files).map(([id, text]) => [
      id,
      {
        name: nameOf(parse(text)),
        text,
      },
    ])
  );
}

function listNames(names: string[]): string {
  const shown = names.slice(0, 3).map((name) => `“${name}”`);
  return names.length > 3
    ? `${shown.join(", ")} and ${names.length - 3} more`
    : shown.join(", ");
}

function filesLine(
  area: string,
  current: Record<string, string>,
  point: Record<string, string>
): LossLine | null {
  const now = namedFiles(current);
  const then = namedFiles(point);
  const { edited, removed, back } = compareById(
    new Map([...now].map(([id, file]) => [id, file.text])),
    new Map([...then].map(([id, file]) => [id, file.text]))
  );
  if (edited.length + removed.length + back.length === 0) {
    return null;
  }
  const parts: string[] = [];
  if (edited.length > 0) {
    parts.push(
      `${listNames(edited.map((id) => then.get(id)?.name ?? ""))} changed back`
    );
  }
  if (removed.length > 0) {
    parts.push(
      `${listNames(removed.map((id) => now.get(id)?.name ?? ""))} goes away`
    );
  }
  if (back.length > 0) {
    parts.push(
      `${listNames(back.map((id) => then.get(id)?.name ?? ""))} comes back`
    );
  }
  return { area, text: parts.join("; ") };
}

/**
 * What going back to `point` changes compared to `current`, in plain words, one line per area
 * (empty when the two are the same).
 */
export function describeLoss(
  current: PointState,
  point: PointState
): LossLine[] {
  const lines: LossLine[] = [];
  const now = sectionsOf(current.vault);
  const then = sectionsOf(point.vault);
  for (const id of new Set([...now.keys(), ...then.keys()])) {
    const sectionNow = now.get(id);
    const sectionThen = then.get(id);
    const { edited, removed, back } = compareById(
      sectionNow?.items ?? new Map(),
      sectionThen?.items ?? new Map()
    );
    const text = counts([
      [
        edited.length,
        edited.length === 1 ? "item changed back" : "items changed back",
      ],
      [
        removed.length,
        removed.length === 1 ? "item goes away" : "items go away",
      ],
      [back.length, back.length === 1 ? "item comes back" : "items come back"],
    ]);
    if (text) {
      lines.push({
        area: sectionThen?.title ?? sectionNow?.title ?? "Section",
        text,
      });
    }
  }
  if (restOfVault(current.vault) !== restOfVault(point.vault)) {
    lines.push({
      area: "Main info, links and page style",
      text: "changed back",
    });
  }
  const templates = filesLine("Templates", current.templates, point.templates);
  const jobs = filesLine("Jobs", current.jobs, point.jobs);
  // A point from before companies existed leaves them as they are
  const companies = point.companies
    ? filesLine("Companies", current.companies ?? {}, point.companies)
    : null;
  return [...lines, ...[templates, jobs, companies].filter((l) => l !== null)];
}

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** "just now", "5 min ago", "3 h ago", or the date and time for older points */
export function describeAge(at: number, now: number = Date.now()): string {
  const minutes = Math.floor((now - at) / MS_PER_MINUTE);
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < MINUTES_PER_HOUR) {
    return `${minutes} min ago`;
  }
  if (minutes < MINUTES_PER_DAY) {
    return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ago`;
  }
  return new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
