// Generated copy of 5e-markdown src/repairs/levels.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/levels.ts — heading levels restored from the book's own structure.
 *
 * marker writes heading levels that don't follow the book: a chapter title
 * and the sections in it can all come out as `#`, or as `#`, `##` and `####`
 * with no relation to what holds what. A reader of the markdown (the
 * converter's chapters and contents, a notes app's outline) then sees a flat
 * or scrambled book. This repair gives each heading its level back, from
 * evidence only:
 *
 * - With the PDF's words: each heading's words are found on its page and
 *   their printed size (and font, for bold) read. A heading that matches a
 *   PDF bookmark takes the bookmark's level (bookmarks win). Every other
 *   heading is placed by size against the headings before it, as an outline
 *   is read: smaller than the heading above it, it goes one level under it;
 *   the same size and font, it is that heading's sibling; larger, it closes
 *   the headings it outranks. With bookmarks, level 1 is left to the
 *   bookmarks' chapters.
 * - Without words: marker's `_meta.json` table of contents, where it gives a
 *   heading level.
 *
 * Nothing else changes: a heading keeps its text, no heading is added or
 * removed, and a heading whose words aren't found (or that the meta doesn't
 * level) keeps the level it has. Opt-in: `repairMarkdown` runs it only when
 * the caller passes this evidence (`headingLevels`).
 */
import type { RepairLog } from '../log.ts';
import { anchorBookmarks } from '../headings.ts';
import { linePages, pagesFromText, type MetaHeading } from '../pages.ts';
import type { Bookmark, PdfWord } from '../pdf/types.ts';
import { headingText, stripInline, titleKey } from '../text.ts';

export interface HeadingLevelInput {
  /** The PDF's words on a page (1-based), with their `size` and `font`. */
  words?: (page: number) => PdfWord[] | undefined;
  /** The PDF's bookmarks: a heading that matches one takes its level. */
  bookmarks?: Bookmark[];
  /** marker's `_meta.json` table_of_contents: line pages without page markers, and levels when it gives them. */
  meta?: MetaHeading[];
  /**
   * The PDF's page text (`pageTexts[0]` is page 1). With it each heading is
   * looked for on the page its own lines are printed on: an export's page
   * spans can be missing, or stop for whole chapters.
   */
  pageTexts?: string[];
}

/** Sizes closer than this (points) count as the same size. */
const SIZE_TOLERANCE = 0.6;

const HEADING = /^(#{1,6})(\s)/;

/** A stat block's size and type line ("Medium Monstrosity", "Swarm of Tiny Beasts"). */
const SIZE_TYPE =
  /^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i;

/** A stat block's own section heading: "Actions", "Bonus Actions", "Legendary Actions", a book's own "Epic Actions". */
const BLOCK_SECTION = /^(traits|reactions|[a-z]+ actions|actions)\s*:?$/i;

/** A heading line's plain text, page spans removed. */
const plain = (l: string): string => headingText(l.replace(/<[^>]+>/g, ''));

/**
 * Whether the heading at `i` is a stat block's name: its Armor Class comes
 * within the next few lines, with no heading between but its size and type.
 */
function isStatblockName(lines: string[], i: number): boolean {
  let seen = 0;
  for (let j = i + 1; j < lines.length && seen < 8; j++) {
    const l = lines[j].replace(/<[^>]+>/g, '').trim();
    if (!l) continue;
    seen++;
    if (HEADING.test(l) && !SIZE_TYPE.test(plain(l))) return false;
    if (/^(?:\|\s*)?(?:Armor Class|AC)\b/.test(stripInline(l))) return true;
  }
  return false;
}

/** A font name that reads as bold ("ABCDEF+Garamond-Bold", "…-Black", small caps at weight 700). */
const isBold = (font?: string): boolean =>
  !!font && /bold|black|heavy|semibold|demi|ultra|700|800|900/i.test(font);

/** The font's name without the subset prefix the PDF gives it ("ABCDEF+"). */
const fontName = (font?: string): string =>
  (font ?? '').replace(/^[A-Z]{6}\+/, '');

interface Printed {
  size: number;
  font?: string;
}

/**
 * Where a heading is printed on its page: the run of words that spells its
 * title, the largest such run not taken by an earlier heading (a creature's
 * title over its description and its stat block's name on the same page).
 * Searches the line's page, then the two after it (marker's page spans
 * start blocks, so a heading before a page's first span reads as the page
 * before, and a page with no span of its own is skipped), then the one before.
 */
function printedHeadings(
  lines: string[],
  heads: number[],
  pages: number[],
  words: (page: number) => PdfWord[] | undefined,
): Map<number, Printed> {
  const out = new Map<number, Printed>();
  const keysOf = new Map<number, string[]>();
  const taken = new Set<string>();
  for (const i of heads) {
    const key = titleKey(headingText(lines[i]));
    if (!key) continue;
    for (const p of [pages[i], pages[i] + 1, pages[i] + 2, pages[i] - 1]) {
      if (p < 1) continue;
      const W = words(p);
      if (!W?.length) continue;
      let ks = keysOf.get(p);
      if (!ks) keysOf.set(p, (ks = W.map((w) => titleKey(w.text))));
      let best: (Printed & { at: string }) | null = null;
      for (let j = 0; j < W.length; j++) {
        if (!ks[j] || !key.startsWith(ks[j]) || taken.has(`${p}:${j}`))
          continue;
        let acc = '';
        let k = j;
        while (k < W.length && acc.length < key.length) {
          acc += ks[k++];
          if (!key.startsWith(acc)) break;
        }
        if (acc !== key) continue;
        const run = W.slice(j, k);
        const size = Math.max(...run.map((w) => w.size ?? 0));
        if (!size) continue;
        if (!best || size > best.size)
          best = {
            size,
            font: run.find((w) => w.size === size)?.font,
            at: `${p}:${j}`,
          };
      }
      if (best) {
        taken.add(best.at);
        out.set(i, { size: best.size, font: best.font });
        break;
      }
    }
  }
  return out;
}

/** 1 when `a` is printed larger than `b`, 0 the same, -1 smaller; an unknown size outranks any known one. */
function compare(a: Printed | undefined, b: Printed | undefined): number {
  if (!b) return a ? -1 : 0;
  if (!a) return 1;
  const d = a.size - b.size;
  if (d > SIZE_TOLERANCE) return 1;
  if (d < -SIZE_TOLERANCE) return -1;
  if (fontName(a.font) === fontName(b.font)) return 0;
  const ba = isBold(a.font);
  const bb = isBold(b.font);
  if (ba !== bb) return ba ? 1 : -1;
  return Math.sign(d);
}

/** Levels from the PDF: bookmarks where a heading matches one, else the printed size against the headings before it. */
function levelsFromPdf(
  lines: string[],
  heads: number[],
  pages: number[],
  input: HeadingLevelInput,
): { levels: Map<number, number>; printed: Map<number, Printed> } {
  const printed = printedHeadings(lines, heads, pages, input.words!);
  const levels = new Map<number, number>();
  const bms = input.bookmarks ?? [];
  const anchored = bms.length ? anchorBookmarks(lines, bms, pages) : [];
  const marked = new Map<number, number>();
  // a bookmark with no heading (the title set as art) still opens its section where its page starts
  const unanchored: [line: number, level: number][] = [];
  for (const b of anchored) {
    const level = Math.min(6, Math.max(1, b.level));
    if (b.line != null) {
      if (!marked.has(b.line)) marked.set(b.line, level);
    } else if (b.page != null) {
      const at = pages.findIndex((p) => p >= b.page!);
      if (at >= 0) unanchored.push([at, level]);
    }
  }
  unanchored.sort((a, b) => a[0] - b[0]);
  const minLevel = anchored.length ? 2 : 1;
  const largest = [...printed.values()].reduce<Printed | undefined>(
    (a, b) => (a && a.size >= b.size ? a : b),
    undefined,
  );
  type Open = {
    level: number;
    printed?: Printed;
    block?: boolean;
    marked?: boolean;
  };
  const stack: Open[] = [];
  const open = (o: Open) => {
    while (stack.length && stack[stack.length - 1].level >= o.level)
      stack.pop();
    stack.push(o);
  };
  // a stat block's name holds its own sections (Actions, its size and type set as a heading),
  // not the headings after the block: those are placed against the headings before it, or
  // under the name when a bookmark makes it the creature's section
  const closeBlock = () => {
    const at = stack.findIndex((s) => s.block);
    if (at < 0) return;
    stack.length = stack[at].marked ? at + 1 : at;
    if (stack[at]) stack[at].block = false;
  };
  let u = 0;
  for (const i of heads) {
    while (u < unanchored.length && unanchored[u][0] <= i)
      open({ level: unanchored[u++][1] });
    const text = plain(lines[i]);
    if (!BLOCK_SECTION.test(text) && !SIZE_TYPE.test(text)) closeBlock();
    const block = isStatblockName(lines, i);
    const p = printed.get(i);
    const bl = marked.get(i);
    if (bl != null) {
      levels.set(i, bl);
      open({ level: bl, printed: p, block, marked: true });
      continue;
    }
    // not found on its page: it keeps its level and leaves the outline as it is
    if (!p) continue;
    let sibling: number | null = null;
    while (stack.length) {
      const c = compare(p, stack[stack.length - 1].printed);
      if (c < 0) break;
      const top = stack.pop()!;
      if (c === 0) {
        sibling = top.level;
        break;
      }
    }
    // nothing above it yet, but the book prints larger headings further on: those are the top level
    const top = !stack.length && compare(p, largest) < 0 ? 2 : minLevel;
    const level = Math.min(
      6,
      Math.max(top, sibling ?? (stack[stack.length - 1]?.level ?? 0) + 1),
    );
    open({ level, printed: p, block });
    levels.set(i, level);
  }
  return { levels, printed };
}

/** Levels from marker's `_meta.json`: each entry with a heading level matched, in order, to the next heading of its title. */
function levelsFromMeta(
  lines: string[],
  heads: number[],
  meta: MetaHeading[],
): Map<number, number> {
  const levels = new Map<number, number>();
  const keys = heads.map((i) => titleKey(headingText(lines[i])));
  let pos = 0;
  for (const t of meta) {
    const k = titleKey(t.title);
    if (!k) continue;
    let hit = -1;
    for (let j = pos; j < Math.min(pos + 40, heads.length); j++)
      if (keys[j] === k) {
        hit = j;
        break;
      }
    if (hit < 0) continue;
    pos = hit + 1;
    if (typeof t.heading_level === 'number' && t.heading_level >= 1)
      levels.set(heads[hit], Math.min(6, Math.round(t.heading_level)));
  }
  return levels;
}

/** The page of each line: from the PDF's page text when it holds the book's lines, else as `linePages` gives it. */
function headingPages(
  lines: string[],
  input: HeadingLevelInput,
): { pages: number[]; source: string } {
  if (input.pageTexts?.length) {
    const t = pagesFromText(lines, input.pageTexts);
    if (t.anchored) return { pages: t.pages, source: 'text' };
  }
  return linePages(lines, input.meta);
}

/**
 * Give each heading the level the book prints it at (see the top of this
 * file): from the PDF's words and bookmarks when `input.words` is given,
 * else from `input.meta`'s heading levels. Returns the markdown unchanged
 * when there is no such evidence.
 */
export function relevelHeadings(
  md: string,
  input: HeadingLevelInput,
  log?: RepairLog,
): string {
  const lines = md.split('\n');
  const heads = lines.flatMap((l, i) => (HEADING.test(l) ? [i] : []));
  if (!heads.length) return md;
  const lp = headingPages(lines, input);
  let levels = new Map<number, number>();
  let printed = new Map<number, Printed>();
  let from = '';
  if (input.words && lp.source !== 'none') {
    ({ levels, printed } = levelsFromPdf(lines, heads, lp.pages, input));
    from = input.bookmarks?.length
      ? 'the PDF bookmarks and printed sizes'
      : 'the printed sizes in the PDF';
  }
  if (!printed.size && input.meta?.length) {
    levels = levelsFromMeta(lines, heads, input.meta);
    from = "marker's _meta.json";
  }
  const details: string[] = [];
  let changed = 0;
  for (const [i, level] of levels) {
    const m = HEADING.exec(lines[i])!;
    if (m[1].length === level) continue;
    const hashes = '#'.repeat(level);
    lines[i] = hashes + lines[i].slice(m[1].length);
    changed++;
    if (details.length < 25) {
      const p = printed.get(i);
      details.push(
        `${m[1]} → ${hashes} ${headingText(lines[i])}${p ? ` (p. ${lp.pages[i]}, ${p.size} pt)` : ''}`,
      );
    }
  }
  log?.add(
    'heading-levels',
    `heading levels restored from ${from}`,
    changed,
    details,
  );
  return changed ? lines.join('\n') : md;
}
