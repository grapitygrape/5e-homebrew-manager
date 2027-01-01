/**
 * engine/build/outline.ts — the book as a list of sections, one per heading
 * (`#` to `####`, or to `######` when its levels come from the PDF), each with the page, two lead lines and the size. The sort
 * request shows a model this outline, not the text. Pure.
 */
import { linePages, repairMarkdown } from '#lib/engine/markdown/index.ts';
import { isItalicHeading, itemLineUnder } from '../convert/expected.ts';

export interface OutlineSection {
  /** `s` plus the zero-padded index. */
  id: string;
  heading: string;
  level: number;
  /** From the page markers; unset when the text has none. */
  page?: number;
  /** The first two non-empty lines under the heading. */
  lead: string;
  /** Line range in `outlineText(markdown)`: 0-based, end exclusive. */
  start: number;
  end: number;
  /** Characters / 4. */
  tokens: number;
  /** The text before the first heading, titled with the source's name; not a chapter. */
  preamble?: true;
  /** A statblock or a spell was found in the section's lines. */
  found?: 'creature' | 'spell';
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
/** As deep as an export's own heading levels are trusted: below this it marks bold words too. */
const EXPORT_DEPTH = 4;
/**
 * A record's own line an export marked as a heading: a bold label ("**Classes:** Inventor"), a prerequisite or a
 * spell's level line in italics. It belongs to the section above, so it starts none.
 */
const OWN_LINE = /^(?:\*\*[A-Z][\w ]*(?::\*\*|\*\*\s*:)|\*(?:prerequisites?:|\d+(?:st|nd|rd|th)[- ]level\b|level \d|[a-z]+ cantrip\b))/i;
const FENCE = /^\s*(```|~~~)/;
const SPAN = /<span\b[^>]*><\/span>/g;
/** A lead line is for recognising the section, not reading it. */
const LEAD_CHARS = 120;

const clean = (s: string): string => s.replace(SPAN, '').trim();

/**
 * The text the outline's line numbers refer to: the book repaired the way
 * the convert step will see it. Callers that count lines (statblock and
 * spell detection, cutting a section out) must use this, not the raw paste.
 */
export const outlineText = (markdown: string): string =>
  repairMarkdown(markdown, { profile: 'convert' }).markdown;

const sectionId = (n: number): string => `s${String(n).padStart(3, '0')}`;

/**
 * One section per heading. Text before the first heading is its own section
 * titled `name` (the source's name); text with no headings is one section.
 * Takes the RAW paste: `found` holds line numbers in `outlineText(raw)` of
 * the same paste (not the raw lines) of detected statblocks and spells; a section holding one is marked, a creature winning over a spell.
 * `pdfText` (pages split by form feeds) places the lines on pages when the paste has no page spans.
 * `depth`: the deepest heading that starts a section; 6 when the levels were restored from the PDF.
 */
export function outlineOf(
  markdown: string,
  found?: { creatureLines: number[]; spellLines: number[] },
  name = 'Untitled',
  pdfText?: string,
  depth = EXPORT_DEPTH,
): OutlineSection[] {
  const lines = outlineText(markdown).split('\n');
  const pages = linePages(lines, undefined, pdfText?.split('\f'));

  const heads: { line: number; level: number; heading: string; real: boolean }[] = [];
  let fenced = false;
  lines.forEach((line, i) => {
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced) return;
    const m = HEADING.exec(line);
    if (m && m[1].length <= depth && !OWN_LINE.test(clean(m[2]))) heads.push({ line: i, level: m[1].length, heading: clean(m[2]), real: true });
  });

  // Text before the first heading counts only when it says something.
  const starts = [...heads];
  const firstHead = heads.length ? heads[0].line : lines.length;
  if (lines.slice(0, firstHead).some((l) => clean(l)))
    starts.unshift({ line: 0, level: 1, heading: name, real: false });
  else if (!heads.length) starts.push({ line: 0, level: 1, heading: name, real: false });

  const inRange = (xs: number[] | undefined, a: number, b: number): boolean =>
    !!xs?.some((x) => x >= a && x < b);

  // A magic item's type line set as a heading belongs to the item's section. Its number is left out, so the
  // sections after it keep the ids a run in progress knows them by.
  const typeLine = starts.map(
    (h, n) => n > 0 && starts[n - 1].real && isItalicHeading(lines[h.line]) && itemLineUnder(lines, starts[n - 1].line, lines.length) === starts[n - 1].line,
  );

  return starts.flatMap((h, n) => {
    if (typeLine[n]) return [];
    const start = h.line;
    const next = starts.find((_, k) => k > n && !typeLine[k]);
    const end = next ? next.line : lines.length;
    const body = lines.slice(h.real ? start + 1 : start, end);
    const lead = body
      .map(clean)
      .filter(Boolean)
      .slice(0, 2)
      .map((l) => l.slice(0, LEAD_CHARS))
      .join('\n');
    const section: OutlineSection = {
      id: sectionId(n),
      heading: h.heading,
      level: h.level,
      lead,
      start,
      end,
      tokens: Math.ceil(lines.slice(start, end).join('\n').length / 4),
    };
    if (!h.real) section.preamble = true;
    if (pages.source !== 'none') section.page = pages.pages[start];
    if (inRange(found?.creatureLines, start, end)) section.found = 'creature';
    else if (inRange(found?.spellLines, start, end)) section.found = 'spell';
    return [section];
  });
}
