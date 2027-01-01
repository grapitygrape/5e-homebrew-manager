/**
 * convert/chapters.ts — the book text: chapters from the anchored outline
 * (the PDF's bookmarks, or without a PDF the markdown's own headings), stat
 * blocks, spells, items and backgrounds embedded where their text was, the
 * table of contents, creature descriptions (monsterFluff) read from the text,
 * and the empty sections pruned.
 *
 * A port of convert_book.py's book text and creature description stages and
 * prune.py's prune_empty. A "Title (1dN)" heading's rows are swapped for the
 * PDF's table here (book-tables.ts `swapTitledTables`); the roll tables are
 * placed in the finished text by `placeRollTables`.
 */
import type { PdfDnTable } from './backgrounds.ts';
import { buildChapter, tokenize, type SkipSpans } from './book.ts';
import { swapTitledTables } from './book-tables.ts';
import { norm, stripMd } from './lines.ts';
import { cleanInline } from './table.ts';
import type { Tagger } from './tagger.ts';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj =>
  !!x && typeof x === 'object' && !Array.isArray(x);

/** A bookmark anchored to its heading line (null: not found). */
export interface OutlineAnchor {
  title: string;
  /** 1 for a top-level bookmark. */
  level: number;
  line: number | null;
}

export interface Chapter {
  name: string;
  /** The chapter heading's line (0 for the front matter). */
  start: number;
  end: number;
}

/**
 * The chapters: each top-level bookmark found before `endLine`, in line order,
 * running to the next one; with `frontMatter`, the lines before the first
 * (up to the table of contents when there is one) as "Front Matter".
 */
export function chapterList(
  outline: OutlineAnchor[],
  endLine: number,
  opts: { frontMatter?: boolean; tableOfContents?: number | null } = {},
): Chapter[] {
  const starts: [string, number][] = outline
    .filter((o) => o.level === 1 && o.line != null && o.line < endLine)
    .map((o) => [o.title.replaceAll(' :', ':'), o.line!]);
  if (opts.frontMatter) starts.unshift(['Front Matter', 0]);
  // stable: two at one line keep their order, as Python's sort does
  starts.sort((a, b) => a[1] - b[1]);
  return starts.map(([name, start], k) => {
    let end = k + 1 < starts.length ? starts[k + 1][1] : endLine;
    if (name === 'Front Matter' && opts.tableOfContents != null)
      end = Math.min(end, opts.tableOfContents);
    return { name, start, end };
  });
}

/**
 * Whether the PDF's one top-level bookmark is the book's title, with the
 * whole book under it, rather than a chapter: it has bookmarks below it, and
 * it isn't a heading in the markdown or is one before the table of contents
 * (the cover's title).
 */
export function isTitleBookmark(
  anchors: OutlineAnchor[],
  tableOfContents: number | null,
): boolean {
  const top = anchors.filter((a) => a.level === 1);
  if (top.length !== 1 || !anchors.some((a) => a.level > 1)) return false;
  const line = top[0].line;
  return line == null || (tableOfContents != null && line < tableOfContents);
}

/** The bookmarks without the top-level one, the rest a level up (`isTitleBookmark`). */
export const liftRootBookmark = <B extends { level: number }>(
  marks: B[],
): B[] =>
  marks.filter((b) => b.level > 1).map((b) => ({ ...b, level: b.level - 1 }));

/** A run of lines no chapter holds (`unchaptered`). */
export interface LostRun {
  start: number;
  /** The line after the run. */
  end: number;
  words: number;
  /** The run's first words. */
  first: string;
}

/** Words a reader would see on a line: no image, HTML tag or markup. */
const lineWords = (l: string): string[] =>
  l
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];

/**
 * The runs of lines before `endLine` that no chapter holds and that have
 * words on them: text the book would lose without saying so. The table of
 * contents is meant to go, from its heading to the next heading at its level
 * or above; so are the lines before `from` (the front matter a config left
 * out).
 */
export function unchaptered(
  L: string[],
  chapters: Chapter[],
  endLine: number,
  opts: { tableOfContents?: number | null; from?: number } = {},
): LostRun[] {
  const kept = new Uint8Array(endLine);
  const keep = (a: number, b: number) => {
    for (let i = Math.max(0, a); i < Math.min(b, endLine); i++) kept[i] = 1;
  };
  for (const c of chapters) keep(c.start, c.end);
  keep(0, opts.from ?? 0);
  const toc = opts.tableOfContents;
  if (toc != null) {
    const heads = markdownHeadings(L);
    const own = heads.find((h) => h.line === toc)?.level ?? 1;
    keep(
      toc,
      heads.find((h) => h.line > toc && h.level <= own)?.line ?? endLine,
    );
  }
  const runs: LostRun[] = [];
  let run: LostRun | null = null;
  for (let i = 0; i <= endLine; i++) {
    if (i < endLine && !kept[i]) {
      const w = lineWords(L[i]);
      run ??= { start: i, end: i + 1, words: 0, first: '' };
      run.end = i + 1;
      run.words += w.length;
      if (run.first.split(' ').length < 8)
        run.first = [run.first, ...w].filter(Boolean).slice(0, 8).join(' ');
      continue;
    }
    if (run?.words) runs.push(run);
    run = null;
  }
  return runs;
}

/** A heading of the markdown as the book text reads it: its line, level (count of #) and plain text. */
export interface MdHeading {
  line: number;
  level: number;
  title: string;
}

/** The plain text of a heading line, as `tokenize` and `buildChapter` read it; null for a line that isn't a heading. */
const headingText = (l: string): string | null => {
  const s = l.trim();
  return s.startsWith('#')
    ? stripMd(cleanInline(s.replace(/^#+/, '').trim())).trim()
    : null;
};

/** The markdown's headings (an empty heading is left out). */
export function markdownHeadings(L: string[]): MdHeading[] {
  const out: MdHeading[] = [];
  L.forEach((l, line) => {
    const title = headingText(l);
    if (title)
      out.push({
        line,
        level: l.trim().length - l.trim().replace(/^#+/, '').length,
        title,
      });
  });
  return out;
}

const NUMBER_WORDS =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty';
const ROMAN =
  '(?=[ivxlcdm]+\\b)m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})';
/** "Chapter 3", "Part II", "Appendix B", "Chapter One", alone or before a title after a colon, period or dash. */
const CHAPTER_LIKE = new RegExp(
  `^(chapter|part|appendix)\\s+(\\d+|${NUMBER_WORDS}|${ROMAN}|[a-z])\\b(?=\\s*$|\\s*[:.\\-–—])`,
  'i',
);

/**
 * A heading that reads as a chapter's ("Chapter 3: The Mill", "Part II",
 * "Appendix B — Monsters", "Chapter One"): its kind and label ("chapter 3"),
 * and its name with a repeat of the label after the title left out (the
 * markdown sometimes adds the page art's "Chapter 3:" again). Null for any
 * other heading.
 */
export function chapterHeading(
  title: string,
): { kind: string; label: string; name: string } | null {
  const m = CHAPTER_LIKE.exec(title.trim());
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const t = title.trim();
  const name = (
    t.slice(0, m[0].length) +
    t
      .slice(m[0].length)
      .replace(
        new RegExp(
          `\\s+${esc(m[1])}\\s+${esc(m[2])}\\b\\s*[:.]?(?=\\s|$)`,
          'gi',
        ),
        '',
      )
  ).trim();
  return { kind, label: `${kind} ${m[2].toLowerCase()}`, name };
}

/**
 * How a book without bookmarks is split: the chapter level is the highest
 * heading level (fewest #) that appears more than once, and the index (the
 * contents) goes two levels deep when the chapters have headings one level
 * below them, else one. A value the config names wins. A null chapter level:
 * no heading level repeats, so the book is one section.
 */
export function headingLevels(
  heads: MdHeading[],
  given: { chapterLevel?: number | null; indexDepth?: number | null } = {},
): { chapterLevel: number | null; indexDepth: number } {
  const count = new Map<number, number>();
  for (const h of heads) count.set(h.level, (count.get(h.level) ?? 0) + 1);
  const repeated = [...count].filter(([, n]) => n > 1).map(([lv]) => lv);
  const chapterLevel =
    given.chapterLevel ?? (repeated.length ? Math.min(...repeated) : null);
  const indexDepth =
    given.indexDepth ??
    (chapterLevel != null && count.has(chapterLevel + 1) ? 2 : 1);
  return { chapterLevel, indexDepth };
}

/** The markdown's headings outside the embeds' spans (a stat block's name is not a section). */
const visibleHeadings = (L: string[], skip: SkipSpans): MdHeading[] => {
  const spans = [...skip].filter(([k, [e]]) => e > k);
  return markdownHeadings(L).filter(
    (h) => !spans.some(([k, [e]]) => k <= h.line && h.line < e),
  );
};

/**
 * The outline of a book without bookmarks, from its own headings: a chapter
 * at each heading of `chapterLevel`, a top-level section at each heading one
 * level below, and a subsection at each heading two levels below (the
 * headings deeper still are entries in it). A heading an embed covers (a
 * stat block's name, in `skip`) is none of these.
 */
export function headingOutline(
  L: string[],
  chapterLevel: number,
  skip: SkipSpans = new Map(),
): OutlineAnchor[] {
  return visibleHeadings(L, skip)
    .filter((h) => h.level >= chapterLevel && h.level <= chapterLevel + 2)
    .map((h) => ({
      title: h.title,
      level: h.level - chapterLevel + 1,
      line: h.line,
    }));
}

/** How a book without bookmarks was split (`markdownOutline`). */
export interface MarkdownOutline {
  outline: OutlineAnchor[];
  /**
   * 'named': at the headings that read as chapters ("Chapter 1", "Part II",
   * "Appendix A"); 'level': at the headings of `chapterLevel`; null: no
   * chapters (no heading level repeats), the book is one section.
   */
  rule: 'named' | 'level' | null;
  /** The level the 'level' rule used (null for the others). */
  chapterLevel: number | null;
  /** How many chapters the outline has. */
  chapters: number;
}

/**
 * The outline of a book without bookmarks (decisions 54 and 63). When the
 * config names no `chapterLevel` and at least two headings read as chapters
 * (`chapterHeading`), each of them starts a chapter, at whatever level the
 * markdown gave it (marker writes chapter titles and section headings
 * alike as `#`). When the book has at least two "Chapter N" headings, a
 * "Part N" heading is a section in one, not a chapter; a label seen twice
 * (a contents page set as headings) is the chapter at the one with the most
 * lines under it. A chapter's top-level sections are the headings one level
 * under it, and in a book whose sections are written at the chapters' own
 * level, those; the headings one level under a section are its subsections.
 * Otherwise the level rule
 * (`headingLevels`, `headingOutline`).
 */
export function markdownOutline(
  L: string[],
  opts: { chapterLevel?: number | null; skip?: SkipSpans } = {},
): MarkdownOutline {
  const heads = visibleHeadings(L, opts.skip ?? new Map());
  if (opts.chapterLevel == null) {
    const named = heads
      .map((h) => ({ h, c: chapterHeading(h.title) }))
      .filter((x) => x.c);
    const hasChapters =
      named.filter((x) => x.c!.kind === 'chapter').length >= 2;
    const cands = named.filter((x) => !hasChapters || x.c!.kind !== 'part');
    // a label seen more than once: the one with the most lines before the next chapter heading
    const size = (k: number) =>
      (cands[k + 1]?.h.line ?? L.length) - cands[k].h.line;
    const best = new Map<string, number>();
    cands.forEach((x, k) => {
      const b = best.get(x.c!.label);
      if (b == null || size(k) > size(b)) best.set(x.c!.label, k);
    });
    const chosen = new Set([...best.values()].map((k) => cands[k].h.line));
    if (chosen.size >= 2) {
      const names = new Map(
        cands
          .filter((x) => chosen.has(x.h.line))
          .map((x) => [x.h.line, x.c!.name]),
      );
      const base = Math.min(
        ...heads.filter((h) => chosen.has(h.line)).map((h) => h.level),
      );
      const outline: OutlineAnchor[] = [];
      let chapter = base;
      // the heading level of the section open in this chapter
      let section: number | null = null;
      for (const h of heads) {
        if (chosen.has(h.line)) {
          outline.push({ title: names.get(h.line)!, level: 1, line: h.line });
          chapter = h.level;
          section = null;
        } else if (h.level <= Math.max(base, section ?? chapter + 1)) {
          outline.push({ title: h.title, level: 2, line: h.line });
          section = h.level;
        } else if (section != null && h.level === section + 1)
          outline.push({ title: h.title, level: 3, line: h.line });
      }
      return {
        outline,
        rule: 'named',
        chapterLevel: null,
        chapters: chosen.size,
      };
    }
  }
  const { chapterLevel } = headingLevels(heads, {
    chapterLevel: opts.chapterLevel,
  });
  if (chapterLevel == null)
    return { outline: [], rule: null, chapterLevel: null, chapters: 0 };
  const outline = headingOutline(L, chapterLevel, opts.skip);
  return {
    outline,
    rule: 'level',
    chapterLevel,
    chapters: outline.filter((o) => o.level === 1).length,
  };
}

/** One line of the contents preview: `depth` 1 is a chapter, 2 its top-level sections, 3 what they hold. */
export interface ContentsLine {
  depth: number;
  name: string;
}

/**
 * The contents of a book without bookmarks, `depth` levels deep, before it
 * is converted (Build New Source's preview): its chapters as
 * `markdownOutline` finds them (the headings that read as chapters, else
 * the headings of `chapterLevel`, or of the level `headingLevels` picks when
 * null), their top-level sections as depth 2 and the subsections in those
 * as depth 3. Headings before the first chapter, and above the chapter
 * level, are left out. The converted book's `contents` follows the same
 * depth (`bookContents`); stat blocks' own headings are only left out there.
 * With the PDF's `bookmarks` (`level` 1 for a top-level one), the contents
 * are the bookmarks `depth` levels deep: depth 3 lists the third-level
 * bookmarks only, not every heading at that level (decision 71).
 */
export function contentsAtDepth(
  markdown: string,
  chapterLevel: number | null | undefined,
  depth: number,
  bookmarks?: { title: string; level: number }[],
): ContentsLine[] {
  if (bookmarks?.length)
    return bookmarks
      .filter((b) => b.level <= depth)
      .map((b) => ({ depth: b.level, name: b.title.replaceAll(' :', ':') }));
  const { outline } = markdownOutline(
    markdown.replace(/\r\n/g, '\n').split('\n'),
    { chapterLevel },
  );
  const out: ContentsLine[] = [];
  let inChapter = false;
  for (const o of outline) {
    if (o.level === 1) inChapter = true;
    if (inChapter && o.level <= depth)
      out.push({ depth: o.level, name: o.title });
  }
  return out;
}

const SIZE_LINE =
  /^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i;

/** Where a bookmark below the chapters opens its section (`sectionAnchors`). */
export interface SectionAnchor {
  /** 2 for a top-level section, 3 for a subsection in one. */
  level: number;
  title: string;
}

/**
 * The lines that open a chapter's top-level sections (`level` 2: the
 * second-level bookmarks) or the subsections in them (`level` 3: the
 * third-level bookmarks, decision 64), as `sectionAnchors` finds them.
 */
export function sectionLines(
  L: string[],
  outline: OutlineAnchor[],
  skip: SkipSpans,
  start: number,
  end: number,
  level = 2,
): Set<number> {
  return new Set(
    [...sectionAnchors(L, outline, skip, start, end)]
      .filter(([, a]) => a.level === level)
      .map(([line]) => line),
  );
}

/**
 * The lines that open a chapter's sections and subsections: each second- and
 * third-level bookmark's own line (decisions 54 and 64), not every heading
 * of its title, so a "Combat Tactics" bookmarked once stays a subsection
 * under each creature. A line two bookmarks share opens the higher one.
 * A bookmark anchored to a heading that only starts with its title takes the
 * heading of the title itself when one comes just before (back to the
 * bookmark before).
 * A bookmark on a stat block's name line (the block is embedded there, or
 * the heading is followed by a creature's size and type) opens the section at
 * the same-titled heading before it (the creature's description, back to the
 * bookmark before), else at the same-titled heading right after the block
 * (a description printed after its block), so the creature keeps its
 * description; with neither, at the block itself (`buildBookText` gives it
 * a heading of the bookmark's title, decision 65). A group found after the
 * first bookmark under it (its own title lost, its bookmark took a later
 * heading of the same words) opens half a line before that member's line,
 * where `buildBookText` gives it a heading of its title.
 */
export function sectionAnchors(
  L: string[],
  outline: OutlineAnchor[],
  skip: SkipSpans,
  start: number,
  end: number,
): Map<number, SectionAnchor> {
  const anchors = outline
    .filter(
      (o) =>
        (o.level === 2 || o.level === 3) &&
        o.line != null &&
        start <= o.line &&
        o.line < end,
    )
    .sort((a, b) => a.line! - b.line! || a.level - b.level);
  const marks = anchors.map((o) => o.line!);
  const spans = [...skip]
    .filter(([k, [e]]) => e > k)
    .map(([k, [e]]) => [k, e] as const);
  // tokenize leaves out a line inside an embed's span: no heading there
  const hidden = (i: number) => spans.some(([k, e]) => k <= i && i < e);
  const at: number[] = [];
  marks.forEach((b, k) => {
    const add = (i: number) => void (at[k] = i);
    const key = norm(headingText(L[b]) ?? '');
    const title = norm(anchors[k].title);
    if (key !== title) {
      // anchored by its title's start ("Mines" on "Mines of Ash", the page off): the heading
      // of the title itself just before it, back to the bookmark before, is the bookmark's line
      for (let i = b - 1; i > Math.max(marks[k - 1] ?? start, start); i--)
        if (!hidden(i) && norm(headingText(L[i]) ?? '') === title)
          return void add(i);
    }
    const span = skip.get(b);
    const block = span && span[1] && !span[2] && span[0] > b ? span[0] : null;
    let next = b + 1;
    while (next < end && !stripMd(L[next])) next++;
    const onBlock =
      block != null ||
      (key !== '' && next < end && SIZE_LINE.test(stripMd(L[next])));
    if (!onBlock || !key) {
      add(b);
      return;
    }
    const same = (i: number) =>
      !hidden(i) && norm(headingText(L[i]) ?? '') === key;
    for (let i = b - 1; i > Math.max(marks[k - 1] ?? start, start); i--)
      if (same(i)) return void add(i);
    if (block != null) {
      const stop = marks[k + 1] ?? end;
      let i = block;
      while (i < stop && (hidden(i) || headingText(L[i]) == null)) i++;
      if (i < stop && same(i)) return void add(i);
    }
    add(b);
  });
  // a group opens no later than the first bookmark under it (its own title lost, the group's
  // bookmark found a member's heading or block): it opens just before it, under its own title
  const ix = new Map(anchors.map((o, k) => [o, k]));
  let parent: number | null = null;
  for (const o of outline) {
    const k = ix.get(o);
    if (o.level < 3) parent = k ?? null;
    else if (k != null && parent != null && at[k] < at[parent])
      at[parent] = at[k] - 0.5;
  }
  const res = new Map<number, SectionAnchor>();
  anchors
    .map((o, k) => [o, k] as const)
    .sort(([, j], [, k]) => at[j] - at[k] || j - k)
    .forEach(([o, k]) => {
      const had = res.get(at[k]);
      if (!had || had.level > o.level)
        res.set(at[k], {
          level: o.level,
          title: o.title.replaceAll(' :', ':'),
        });
    });
  return res;
}

/**
 * Where the text embeds an entity instead of its lines: creatures (start →
 * end), then spells, items, backgrounds (tagged), then creatures built from
 * others (a span whose end is its start: the embed goes after the box; a
 * change list's span ends after its entries: the embed takes its place). A
 * later kind wins a shared line. A creature whose description comes between
 * its heading and its block (`lore`) keeps that text: the embed goes under
 * the heading and the block's own lines are left out (an empty name).
 */
export function embedSpans(s: {
  creatures?: { start: number; end: number; name: string; lore?: number }[];
  spells?: Map<number, [number, string]>;
  items?: Map<number, [number, string]>;
  backgrounds?: Map<number, [number, string]>;
  built?: { line: number; name: string; end?: number }[];
}): SkipSpans {
  const skip: SkipSpans = new Map();
  for (const c of s.creatures ?? []) {
    if (c.lore == null) skip.set(c.start, [c.end, c.name]);
    else {
      // the heading and the description under it stay; the block goes right under the heading
      skip.set(c.start + 1, [c.start + 1, c.name]);
      skip.set(c.lore, [c.end, '']);
    }
  }
  for (const [tag, m] of [
    ['spell', s.spells],
    ['item', s.items],
    ['background', s.backgrounds],
  ] as const)
    for (const [k, [end, name]] of m ?? []) skip.set(k, [end, name, tag]);
  for (const b of s.built ?? []) skip.set(b.line, [b.end ?? b.line, b.name]);
  return skip;
}

export interface BookSection {
  type: 'section';
  name: string;
  entries: unknown[];
  page?: number;
}

/**
 * Each chapter's lines as a section: its top-level sections open at its
 * second-level bookmarks' lines and the subsections in them at its
 * third-level ones (`sectionAnchors`); a bookmark on a stat block that has
 * no heading of its own opens its section at the embed, named for the
 * bookmark (decision 65).
 */
export function buildBookText(
  L: string[],
  chapters: Chapter[],
  opts: {
    outline: OutlineAnchor[];
    skip: SkipSpans;
    pageOf: (line: number) => number;
    tagger: Tagger;
    source: string;
    /** Paragraphs that open the chapter holding line `at` (the backgrounds' intro). */
    intro?: { at: number; entries: unknown[] };
    warn?: string[];
    /** The PDF's dN tables: a "Title (1dN)" heading's blocks become the one of its title on the chapter's pages. */
    pdfTables?: PdfDnTable[];
    /** Printed page = PDF page + pageShift, to match the PDF's tables to a chapter's printed pages. */
    pageShift?: number;
    /** What the tables from the PDF replaced. */
    tableLog?: string[];
    /** Collects the subsections the third-level bookmarks open (for `bookContents`). */
    subsections?: WeakSet<object>;
  },
): BookSection[] {
  return chapters.map(({ name, start, end }) => {
    const anchors = sectionAnchors(L, opts.outline, opts.skip, start, end);
    const at = (level: number) =>
      new Set(
        [...anchors].filter(([, a]) => a.level === level).map(([i]) => i),
      );
    // a bookmark on an embed's own line (the heading is the embed's), or a group opened before its
    // first member's heading: a heading of its title
    const heads = new Map<number, string>();
    for (const [i, a] of anchors) {
      const sp = opts.skip.get(i);
      if (!Number.isInteger(i) || (sp?.[1] && sp[0] > i)) heads.set(i, a.title);
    }
    let blocks = tokenize(
      L,
      start + (name !== 'Front Matter' ? 1 : 0),
      end,
      opts.skip,
      heads,
    );
    if (opts.pdfTables?.length)
      blocks = swapTitledTables(
        blocks,
        opts.pdfTables,
        [opts.pageOf(start), opts.pageOf(Math.min(end, L.length - 1))],
        opts.pageShift ?? 0,
        opts.tagger,
        opts.tableLog,
      );
    const sec: BookSection = buildChapter(name, blocks, {
      tagger: opts.tagger,
      source: opts.source,
      l1Lines: at(2),
      l2Lines: at(3),
      images: [],
      warn: opts.warn,
      subsections: opts.subsections,
    });
    sec.page = opts.pageOf(start);
    const it = opts.intro;
    if (it?.entries.length && start <= it.at && it.at < end)
      sec.entries.unshift(...it.entries);
    return sec;
  });
}

export interface ContentsEntry {
  name: string;
  headers?: (string | { header: string; index?: number; depth?: number })[];
  ordinal?: { type: string; identifier: number | string };
}

/** Entry types whose name the site counts as a title when it links a contents header (Renderer.ENTRIES_WITH_ENUMERATED_TITLES). */
const TITLED = new Set([
  'section',
  'entries',
  'options',
  'inset',
  'insetReadaloud',
  'variant',
  'variantInner',
  'actions',
  'flowBlock',
  'optfeature',
  'patron',
  'item',
  'itemSub',
  'itemSpell',
]);

/** A title as the site compares them: tags and markup out, lower case. */
const titleKey = (s: string) =>
  s
    .replace(/\{@\w+ ([^|}]*)(?:\|[^}]*)?\}/g, '$1')
    .toLowerCase()
    .trim();

/**
 * The table of contents, `depth` levels deep (default 2): each section's
 * name, then (depth 2) its named top-level entries, then (depth 3 and on)
 * the named entries inside those, as headers with a `depth`. A header whose
 * title came earlier in the chapter carries its `index`, counted as the site
 * counts titles when it follows the link: every titled entry, table caption
 * and image title before it, at any depth. "Chapter 2: …" becomes an ordinal.
 * With `bookmarked` (a book with a PDF's bookmarks), the entries below a
 * section's top level are listed only when they are among these (the
 * subsections `buildBookText` opened at the third-level bookmarks), not every
 * named entry (decision 71).
 */
export function bookContents(
  data: BookSection[],
  depth = 2,
  opts: { bookmarked?: WeakSet<object> } = {},
): ContentsEntry[] {
  return data.map((sec) => {
    const c: ContentsEntry = { name: sec.name };
    const seen = new Map<string, number>();
    const count = (t: string) => {
      const k = titleKey(t);
      const n = seen.get(k) ?? -1;
      seen.set(k, n + 1);
      return n + 1;
    };
    count(sec.name);
    const hh: NonNullable<ContentsEntry['headers']> = [];
    const walk = (x: unknown, level: number) => {
      if (!isObj(x) || x.type === 'statblock') return;
      const titled =
        typeof x.name === 'string' && TITLED.has(String(x.type ?? 'entries'));
      const ix = titled
        ? count(String(x.name))
        : typeof x.caption === 'string'
          ? count(x.caption)
          : typeof x.title === 'string' && x.type === 'image'
            ? count(x.title)
            : -1;
      if (
        titled &&
        x.type === 'entries' &&
        level < depth &&
        (level < 2 || !opts.bookmarked || opts.bookmarked.has(x))
      ) {
        const h = String(x.name);
        const d = level - 1;
        hh.push(
          !ix && !d
            ? h
            : {
                header: h,
                ...(ix ? { index: ix } : {}),
                ...(d ? { depth: d } : {}),
              },
        );
      }
      for (const k of ['entries', 'items'] as const)
        if (Array.isArray(x[k]))
          for (const y of x[k] as unknown[]) walk(y, level + 1);
    };
    for (const x of sec.entries) walk(x, 1);
    if (hh.length) c.headers = hh;
    const m = /^(Chapter|Appendix|Part) (\w+)/.exec(sec.name);
    if (m) {
      c.ordinal = {
        type: m[1].toLowerCase(),
        identifier: /^\d+$/.test(m[2]) ? Number(m[2]) : m[2],
      };
      c.name = sec.name.replace(/^(Chapter|Appendix|Part) \w+:\s*/, '');
    }
    return c;
  });
}

/** Entries without their stat block embeds, at any depth (a block can sit in the section's last subsection). */
function withoutStatblocks(xs: unknown[]): unknown[] {
  return xs
    .filter((y) => !(isObj(y) && y.type === 'statblock'))
    .map((y) =>
      isObj(y) && Array.isArray(y.entries)
        ? { ...y, entries: withoutStatblocks(y.entries) }
        : y,
    )
    .filter(
      (y) => !(isObj(y) && Array.isArray(y.entries) && !y.entries.length),
    );
}

/**
 * Creature descriptions: a subsection whose only creature stat block (at any
 * depth) is one of the book's own creatures gives that creature its text
 * (the subsection's entries without the stat block, at any depth). A
 * subsection holding one creature's block itself and others' in its own
 * subsections, the first of them named after a creature it holds, or
 * "Variant: <creature>" (a creature with a variant under it), gives that
 * creature its text up to that subsection. A creature built from another
 * takes its box's prose sentences, so its stat block doesn't count in the
 * section it sits in (a short block of changes under the creature it
 * copies). The first found wins.
 */
export function monsterFluff(
  data: BookSection[],
  opts: {
    own: Set<string>;
    modLog: { name: string; left: string[] }[];
    source: string;
    tagger: Tagger;
  },
): { name: string; source: string; entries: unknown[] }[] {
  const fluff: { name: string; source: string; entries: unknown[] }[] = [];
  const has = (n: string) => fluff.some((f) => f.name === n);
  // a change list's creature is one of `own`: its section's text is its description
  const boxed = new Set(
    opts.modLog.map((m) => m.name).filter((n) => !opts.own.has(n)),
  );
  const isBlock = (y: unknown): y is Obj =>
    isObj(y) &&
    y.type === 'statblock' &&
    y.tag === 'creature' &&
    !boxed.has(String(y.name));
  const walk = (e: unknown, fn: (e: Obj) => void) => {
    if (!isObj(e)) return;
    fn(e);
    for (const x of (e.entries as unknown[] | undefined) ?? []) walk(x, fn);
  };
  const visit = (x: unknown) => {
    if (!isObj(x) || x.type !== 'entries') return;
    const sbs: string[] = [];
    walk(x, (e) => {
      if (isBlock(e)) sbs.push(String(e.name));
    });
    const kids = (x.entries as unknown[] | undefined) ?? [];
    const direct = kids.filter(isBlock).map((y) => String((y as Obj).name));
    if (sbs.length === 1 && !has(sbs[0])) {
      const ent = withoutStatblocks(kids);
      if (ent.length && opts.own.has(sbs[0]))
        fluff.push({
          name: sbs[0],
          source: opts.source,
          entries: structuredClone(ent),
        });
    } else if (direct.length === 1 && !has(direct[0])) {
      // a creature whose section holds others under their own headings (a variant bookmarked under
      // it): its text up to the first of them
      const blocksIn = (y: unknown) => {
        const n: string[] = [];
        walk(y, (e) => void (isBlock(e) && n.push(norm(String(e.name)))));
        return n;
      };
      const cut = kids.findIndex((y) => !isBlock(y) && blocksIn(y).length);
      const sub = kids[cut];
      // its name is the creature's, or "Variant: <creature>"
      const subName = norm(
        String(isObj(sub) ? (sub.name ?? '') : '').replace(/^variant:\s*/i, ''),
      );
      const ent =
        isObj(sub) && blocksIn(sub).includes(subName)
          ? withoutStatblocks(kids.slice(0, cut))
          : [];
      if (ent.length && opts.own.has(direct[0]))
        fluff.push({
          name: direct[0],
          source: opts.source,
          entries: structuredClone(ent),
        });
    }
    for (const y of kids) visit(y);
  };
  for (const sec of data) for (const x of sec.entries) visit(x);
  // a modification box's prose sentences are the creature's description
  const MECH =
    /saving throw|hit points|\bDC\b|damage|attack|\bspeed\b|replace target|not found|no base/;
  for (const { name, left } of opts.modLog) {
    const prose = left.filter((x) => !MECH.test(x));
    if (prose.length && !has(name))
      fluff.push({
        name,
        source: opts.source,
        entries: [opts.tagger.convert(prose.join(' '))],
      });
  }
  return fluff;
}

/** Drop `{"type": "entries"}` blocks with no entries, anywhere (the site's EntriesCheck). In place for objects; returns the value. */
export function pruneEmpty<T>(e: T): T {
  if (Array.isArray(e))
    return e
      .map((x) => pruneEmpty(x))
      .filter(
        (x) =>
          !(
            isObj(x) &&
            x.type === 'entries' &&
            !(Array.isArray(x.entries) ? x.entries.length : x.entries)
          ),
      ) as T;
  if (isObj(e))
    for (const [k, v] of Object.entries(e)) {
      // A blank paragraph (a page marker or image line left nothing) renders as
      // an empty paragraph; table rows keep their empty cells. A named block
      // whose body is only blank keeps it: its name is the book's text (a
      // spell's italic "When you cast this spell, …" line), and with no
      // entries at all the block would be dropped below.
      const kept =
        (k === 'entries' || k === 'items') && Array.isArray(v)
          ? v.filter((x) => !(typeof x === 'string' && !x.trim()))
          : v;
      const w =
        Array.isArray(kept) &&
        !kept.length &&
        Array.isArray(v) &&
        v.length &&
        k === 'entries' &&
        typeof (e as Obj).name === 'string' &&
        String((e as Obj).name).trim()
          ? v
          : kept;
      if (w && typeof w === 'object') (e as Obj)[k] = pruneEmpty(w);
    }
  return e;
}
