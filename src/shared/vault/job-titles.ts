import { Style } from "@custom-types/styles-types";
import { Profile } from "@custom-types/vault-types";

/** The id the score request uses for the job titles, which are not a vault section */
export const JOB_TITLES_SECTION = "job-titles";

/** A choice of job title only exists from this many titles */
export const MIN_TITLES_TO_CHOOSE = 2;

export type TitleDelimiter = NonNullable<Style["titleDelimiter"]>;

export const DEFAULT_TITLE_DELIMITER: TitleDelimiter = "|";

/** Trimmed, without empty entries, once each, in the order given */
function cleanTitles(titles: readonly string[]): string[] {
  return [
    ...new Set(
      titles.map((title) => title.trim()).filter((title) => title !== "")
    ),
  ];
}

/** The job titles a job can show under the name: the vault's Job Title, then the other titles, once each */
export function jobTitlesOf(profile: Profile): string[] {
  return cleanTitles([
    profile.headline ?? "",
    ...(profile.headlineOptions ?? []),
  ]);
}

/** The titles under the name, in order: the job's own, else the vault's Job Title */
export function shownJobTitles(
  profile: Profile,
  headlines?: readonly string[]
): string[] {
  const picked = cleanTitles(headlines ?? []);
  return picked.length > 0 ? picked : cleanTitles([profile.headline ?? ""]);
}

/**
 * The line under the name. The space before the delimiter does not break, so a wrapped line
 * ends with the delimiter instead of starting with it.
 */
export function jobTitleLine(
  profile: Profile,
  headlines?: readonly string[],
  delimiter: TitleDelimiter = DEFAULT_TITLE_DELIMITER
): string {
  const separator = delimiter === "," ? ", " : `\u00A0${delimiter} `;
  return shownJobTitles(profile, headlines).join(separator);
}
