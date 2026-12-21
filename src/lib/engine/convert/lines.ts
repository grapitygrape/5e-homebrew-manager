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

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with']);

/**
 * A record's name from its heading's plain text. A book that sets names in
 * capitals ("1 ANGLERFISH HELM", the number its picture's badge) gets them
 * without the number and in title case. A word with no vowel ("CRT", "TV")
 * reads as an abbreviation and keeps its capitals. Any other name is kept as
 * printed.
 */
export function headingName(text: string): string {
  const t = text.trim();
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length < 2 || t !== t.toUpperCase()) return t;
  return t
    .replace(/^\d{1,3}\.?\s+(?=[A-Z])/, '')
    .split(/(\s+)/)
    .map((w, i) => {
      if (!/[A-Z]/.test(w) || !/[AEIOUY]/.test(w)) return w;
      const lower = w.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(lower)) return lower;
      // "CLOUD-TOUCHED": each part capitalized; "COIN'S": only the first letter
      return lower.replace(/(^|[-/(])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
    })
    .join('');
}

/** A markdown line as plain lowercase words, for matching it to the PDF's text. */
export const plainLine = (s: string): string =>
  stripMd(s.trim().replace(/^#+\s*/, ''))
    .replace(/[’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Names from the PDF's text for records whose name heading marker lost (it
 * drops a name at the top of a column, or sets a picture in its place). Given
 * a record's marker line (a spell's level line, an item's rarity line) and the
 * first words of its text, the name is the PDF line just before the same
 * marker line with those words after it (records share marker lines). Null
 * when the PDF's text doesn't say, or the line before isn't a name.
 */
export function pdfNameFinder(pdfText?: string): (marker: string, body: string) => string | null {
  if (!pdfText) return () => null;
  const pdf = pdfText.split(/\n|\f/).map((s) => s.trim());
  const plain = pdf.map(plainLine);
  return (marker, body) => {
    const line = plainLine(marker);
    const start = plainLine(body).slice(0, 24);
    if (line.length < 8 || start.length < 8) return null;
    for (let p = 1; p < plain.length; p++) {
      const c = plain[p];
      if (!(c === line || (c.length >= 8 && (c.startsWith(line) || line.startsWith(c))))) continue;
      // Its words within the next lines, before the next record with the same marker line.
      let next = plain.indexOf(c, p + 1);
      if (next < 0) next = plain.length;
      const after = plain.slice(p + 1, Math.min(p + 14, next));
      if (!after.some((x) => x.length >= 8 && (x.startsWith(start) || start.startsWith(x)))) continue;
      const name = pdf[p - 1];
      if (/^(?:\d{1,3}\s+)?[A-Za-z][A-Za-z'’ -]{1,40}$/.test(name) && name.split(/\s+/).length <= 7)
        return headingName(name.replace(/’/g, "'"));
    }
    return null;
  };
}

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
