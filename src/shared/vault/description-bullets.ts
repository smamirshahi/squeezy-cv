/** One line of a free-text description: plain text, or a bullet written with a marker (#598) */
export interface DescriptionLine {
  kind: "text" | "bullet";
  /** The line without padding and, for a bullet, without its marker */
  text: string;
}

/** A bullet marker at the start of a line: "- ", "* ", "• " or "– " */
const BULLET_MARKER = /^[-*•–]\s+/;

/**
 * The lines of a description, without empty ones. A line that starts with `- `, `* `, `• ` or
 * `– ` is a bullet (one level only; indentation does not nest). The stored text is never
 * changed, so older descriptions with one plain line per point stay plain lines. Pure.
 */
export function parseDescription(text: string | undefined): DescriptionLine[] {
  const lines: DescriptionLine[] = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || /^[-*•–]$/.test(line)) {
      // Empty, or an empty bullet (a marker with nothing after it)
      continue;
    }
    const marker = BULLET_MARKER.exec(line);
    if (marker) {
      const rest = line.slice(marker[0].length).trim();
      if (rest !== "") {
        lines.push({ kind: "bullet", text: rest });
      }
    } else {
      lines.push({ kind: "text", text: line });
    }
  }
  return lines;
}

/** True when at least one line of the description is a bullet */
export function hasBulletLines(text: string | undefined): boolean {
  return parseDescription(text).some((line) => line.kind === "bullet");
}

/** The description as plain lines without bullet markers (for ATS counts and AI checks). Pure. */
export function stripBulletMarkers(text: string | undefined): string {
  return parseDescription(text)
    .map((line) => line.text)
    .join("\n");
}

/**
 * What Enter does in a description field: on a line that starts with a bullet marker it
 * continues the list (the same marker); on an empty bullet it ends the list (the marker is
 * removed). Returns the new text and caret, or null when Enter should behave as usual. Pure.
 */
export function continueBulletList(
  text: string,
  caret: number
): { text: string; caret: number } | null {
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const lineEndIndex = text.indexOf("\n", caret);
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  const line = text.slice(lineStart, lineEnd);
  const match = /^([ \t]*)([-*•–])\s+/.exec(line);
  if (!match || caret - lineStart < match[0].length) {
    return null;
  }
  if (line.slice(match[0].length).trim() === "") {
    // An empty bullet: end the list
    const next = text.slice(0, lineStart) + text.slice(lineEnd);
    return { text: next, caret: lineStart };
  }
  const insert = `\n${match[1]}${match[2]} `;
  return {
    text: text.slice(0, caret) + insert + text.slice(caret),
    caret: caret + insert.length,
  };
}

/**
 * Typing `* ` or `- ` at the start of a line turns the marker into `• ` at once (like a Jira
 * ticket). Call it after a single typed space; `caret` is the caret in `text`. Returns the new
 * text (same length, so the caret stays) or null when nothing changes. Pure.
 */
export function autoBullet(text: string, caret: number): string | null {
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const head = text.slice(lineStart, caret);
  const match = /^([ \t]*)[-*] $/.exec(head);
  if (!match) {
    return null;
  }
  const markerAt = lineStart + match[1].length;
  return `${text.slice(0, markerAt)}•${text.slice(markerAt + 1)}`;
}

/**
 * Backspace right after an empty `• ` removes the bullet. Returns the new text and caret, or
 * null when Backspace should behave as usual. Pure.
 */
export function removeEmptyBullet(
  text: string,
  caret: number
): { text: string; caret: number } | null {
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const lineEndIndex = text.indexOf("\n", caret);
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  if (!/^[ \t]*• $/.test(text.slice(lineStart, lineEnd)) || caret !== lineEnd) {
    return null;
  }
  return {
    text: text.slice(0, lineStart) + text.slice(lineEnd),
    caret: lineStart,
  };
}
