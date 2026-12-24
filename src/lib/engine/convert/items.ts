/**
 * convert/items.ts — where the book's magic items are.
 *
 * An item is a heading with a type line under it ("*Weapon (longsword), rare
 * (requires attunement)*"), however that line is set (expected.ts). Only its
 * name, page and lines are found here: the model writes the record from the
 * book's text (build/convert-calls.ts). The names are what the rest of the
 * converter links and embeds.
 */
import { isItalicHeading, itemLineUnder, tellTaleLines } from './expected.ts';
import {
  headingName,
  isHeading,
  norm,
  pdfNameFinder,
  stripMd,
} from './lines.ts';

type Obj = Record<string, unknown>;

/** A record of the site's items-base.json (only the fields copied here are read). */
export type BaseItem = Obj & { name: string; source: string; type?: string };

/** A magic item's place in the book. */
export interface ItemPassage {
  name: string;
  /** The printed page. */
  page: number;
  /** Its heading's line (its type line's, when the export lost the heading) and the line after its last. */
  start: number;
  end: number;
  /** The export lost its name: the last heading before it that the export has. */
  after?: string;
}

/** How many lines of text may stand between an item's name and its type line. */
const TYPE_LINE_REACH = 3;

/**
 * The magic items above line `b`, in the book's order. One whose heading the
 * export lost is named from the PDF's text, when that says. An item ends at
 * the next heading or the next item. `lost` are the headings (`norm`) added
 * from the PDF's bookmarks, so not in the export.
 */
export function itemPassages(
  L: string[],
  b: number,
  opts: {
    pageOf: (line: number) => number;
    pdfText?: string;
    lost?: ReadonlySet<string>;
  },
): ItemPassage[] {
  const isLost = (h: number): boolean =>
    !!opts.lost?.has(norm(stripMd(L[h])));
  const fromPdf = pdfNameFinder(opts.pdfText);
  const starts = new Map<number, { name: string; lost: boolean }>();
  for (const t of tellTaleLines(L, 0, b).item) {
    let h = t;
    let between = 0;
    while (h > 0 && !isHeading(L[h])) {
      h--;
      if (!isHeading(L[h]) && L[h].trim() && !L[h].trim().startsWith('!['))
        between++;
    }
    if (isHeading(L[h]) && between < TYPE_LINE_REACH && !starts.has(h)) {
      starts.set(h, { name: headingName(stripMd(L[h])), lost: isLost(h) });
      continue;
    }
    // no heading claims the type line: the export lost it, often to a picture
    let body = t + 1;
    while (body < b && (!L[body].trim() || L[body].trim().startsWith('![')))
      body++;
    const name = body < b ? fromPdf(L[t], L[body]) : null;
    if (name) starts.set(t, { name, lost: true });
  }
  return [...starts]
    .sort(([x], [y]) => x - y)
    .map(([start, { name, lost }]) => {
      let end = start + 1;
      while (
        end < b &&
        !starts.has(end) &&
        (!isHeading(L[end]) || isItalicHeading(L[end]))
      )
        end++;
      let h = start - 1;
      while (lost && h >= 0 && (!isHeading(L[h]) || isLost(h))) h--;
      return {
        name,
        page: opts.pageOf(start),
        start,
        end,
        ...(lost && h >= 0 ? { after: stripMd(L[h]) } : {}),
      };
    });
}

/**
 * Items whose name and type line marker both lost (a picture in their place),
 * once the PDF's bookmarks gave the name its heading back: the type line the
 * PDF prints right under that name goes under the heading, in `L` and `pages`,
 * so the item is found. `heads` are the headings added from the bookmarks.
 * Returns the names and type lines.
 */
export function restoreTypeLines(
  L: string[],
  pages: number[],
  heads: number[],
  pageTexts: string[],
): string[] {
  const done: string[] = [];
  for (const h of [...heads].sort((x, y) => y - x)) {
    let end = h + 1;
    while (end < L.length && !isHeading(L[end])) end++;
    if (itemLineUnder(L, h, end) != null) continue;
    const name = norm(stripMd(L[h]));
    for (const page of [pages[h], pages[h] + 1]) {
      const pdf = (pageTexts[page - 1] ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      // the name can be on the page twice: over its item and under its picture
      const line = pdf
        .flatMap((l, i) => (norm(l) === name ? [typeLineAfter(pdf, i)] : []))
        .find((x) => x != null);
      if (!line) continue;
      const add = ['', `*${line}*`];
      L.splice(h + 1, 0, ...add);
      pages.splice(h + 1, 0, ...add.map(() => page));
      done.unshift(`${stripMd(L[h])}: ${line}`);
      break;
    }
  }
  return done;
}

/** The type line printed right after line `i` of a page's text, over at most three lines; null when there is none. */
function typeLineAfter(pdf: string[], i: number): string | null {
  const next = pdf.slice(i + 1, i + 4);
  // as the markdown would have them; a type line further down is another item's
  const told = (lines: string[]): boolean =>
    itemLineUnder(
      [`# ${pdf[i]}`, ...lines.map((l) => `*${l}*`)],
      0,
      lines.length + 1,
    ) === 1;
  if (next[0]?.includes('*') || !told(next)) return null;
  for (let n = 1; n <= next.length; n++) {
    const line = next.slice(0, n).join(' ');
    if (told([line])) return line;
  }
  return null;
}
