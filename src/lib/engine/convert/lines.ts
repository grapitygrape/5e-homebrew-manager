/**
 * convert/lines.ts — reading the markdown a line at a time.
 */

/** A line as plain text: no HTML tags, heading or quote marks, pipes, emphasis or rules. */
export function stripMd(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/^\s*#+\s*/, '')
    .replace(/^\s*>\s*/, '')
    .replace(/\|/g, ' ')
    .replace(/\*\*/g, '')
    // an escaped asterisk ("Giant Noggin\*", a footnote mark) with its backslash
    .replace(/\\?\*/g, '')
    .replace(/-{3,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const isHeading = (line: string): boolean =>
  line.trimStart().startsWith('#');

/** Lowercase letters and digits only, HTML removed: how headings are compared. */
export const norm = (s: string): string =>
  s
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** The first heading from `start` whose text is `text` (or contains it). Throws when there is none. */
export function findHeading(
  lines: string[],
  text: string,
  start = 0,
  end = lines.length,
  exact = true,
): number {
  const t = norm(text);
  for (let i = start; i < end; i++) {
    if (!isHeading(lines[i])) continue;
    const n = norm(stripMd(lines[i]));
    if (exact ? n === t : n.includes(t)) return i;
  }
  throw new Error(`no heading "${text}"`);
}

/**
 * Sidebar quotes marker drops into the middle of an entity: a line wholly in
 * quotation marks followed by an attribution ("— Captain Vale"), or that
 * attribution line.
 */
export function isQuoteOrAttribution(lines: string[], k: number): boolean {
  const s = lines[k].trim();
  if (/^(?:#+\s*)?[—–]\s*[A-Z][\w .'-]{2,40}$/.test(s)) return true;
  if (/^["“].*["”]\s*$/.test(s)) {
    const next = lines
      .slice(k + 1, k + 4)
      .map((x) => x.trim())
      .find(Boolean);
    return /^(?:#+\s*)?[—–]\s*[A-Z]/.test(next ?? '');
  }
  return false;
}
