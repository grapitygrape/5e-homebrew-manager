// Generated copy of 5e-markdown src/pdf/blocks.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pdf/blocks.ts — a book's PDF words as markdown, by rules alone.
 *
 * Writes the format.ts form from each page's words and size and the PDF's
 * bookmarks:
 * - the body size is the size most characters are set in, and a line set
 *   larger is a heading, ranked by size across the book; a line that matches a
 *   bookmark on its page takes the bookmark's level instead;
 * - bold and italic come from the font's name;
 * - lines join into paragraphs until a gap, an indent, a short line, a size
 *   change or a bold label starts a new one, and a word broken at the line end
 *   is joined;
 * - running headers and page numbers are dropped;
 * - each page's first block starts with its page marker.
 *
 * Heading levels needn't be exact: the converter re-levels headings from the
 * bookmarks and the words. Which lines are headings matters.
 */
import { pageMarker } from '../pages.ts';
import { titleKey } from '../text.ts';
import {
  baselines,
  dedupe,
  isBold,
  isItalic,
  layoutPage,
  mainSize,
  type Column,
  type Line,
} from './layout.ts';
import { findTables, type Table } from './tables.ts';
import type { Bookmark, PageSize, PdfWord } from './types.ts';

export interface PdfPage {
  words: PdfWord[];
  /** The page's size; US Letter when the reader doesn't give it. */
  size?: PageSize;
}

const LETTER: PageSize = { width: 612, height: 792 };
const ABILITIES = /^STR DEX CON INT WIS CHA$/;
const SCORES = /^(?:\d{1,2} ?\( ?[+−–-]? ?\d+ ?\) ?){6}$/;
/** Words a title can't end on: "Alter Ego of the" and "Pasta Mater Tenebrarum's" go on over the next line. */
const OPEN_END = /(?:\b(?:of|the|a|an|and|or|to|in|for|with|at|by|from|on)|['’]s)$/i;
const plain = (words: PdfWord[]): string => words.map((w) => w.text).join(' ');

/** A line's text with bold and italic runs marked. Punctuation alone takes the style of the word before it. */
function styled(words: PdfWord[], body: number): string {
  let out = '';
  let run: { b: boolean; i: boolean; text: string } | null = null;
  const flush = () => {
    if (!run) return;
    const m = run.b && run.i ? '***' : run.b ? '**' : run.i ? '*' : '';
    out += m + run.text + m;
    run = null;
  };
  words.forEach((w, n) => {
    const prev = words[n - 1];
    // pieces of one word (a style change inside it) touch; words have a gap
    const sep = prev && w.x0 - prev.x1 > 0.12 * (w.size ?? body) ? ' ' : '';
    const punct = /^[.,:;!?)]+$/.test(w.text);
    const b = punct && run ? run.b : isBold(w);
    const i = punct && run ? run.i : isItalic(w);
    if (run && run.b === b && run.i === i) run.text += sep + w.text;
    else {
      flush();
      out += sep;
      run = { b, i, text: w.text };
    }
  });
  flush();
  return out.replace(/\s+/g, ' ').trim();
}

/** The top and bottom bands, where running headers and page numbers sit. */
const inBand = (y1: number, height: number) =>
  y1 < height * 0.075 || y1 > height * 0.93;
const bandKey = (words: PdfWord[]) => titleKey(plain(words).replace(/\d+/g, ''));

interface Block {
  col: Column;
  heading: number;
  size: number;
  text: string;
  last: Line;
  /** A pipe table: nothing joins it. */
  table?: boolean;
}

/** Lines of text as one: a word broken at a line end joins its other half. */
function joinLines(texts: string[]): string {
  return texts.reduce((a, t) =>
    /\p{L}-$/u.test(a) && /^\p{Ll}/u.test(t.replace(/^\*+/, ''))
      ? a.slice(0, -1) + t
      : `${a} ${t}`,
  );
}

/** A table as a pipe table, its first row the header. */
function pipeTable(t: Table, body: number): string {
  const row = (r: PdfWord[][][]) =>
    `| ${r.map((c) => (c.length ? joinLines(c.map((ws) => styled(ws, body))) : '').replace(/\|/g, '\\|')).join(' | ')} |`;
  const [head, ...rest] = t.rows;
  return [row(head), `|${head.map(() => ' --- |').join('')}`, ...rest.map(row)].join('\n');
}

/** The book as markdown. `pages[0]` is PDF page 1; bookmark pages are 1-based. */
export function pdfToMarkdown(
  pages: PdfPage[],
  bookmarks: Bookmark[] = [],
): string {
  const body = mainSize(pages.flatMap((p) => p.words));
  const isHeadSize = (s: number) => s >= body * 1.12 && s - body >= 1;

  // Running headers: a short line in a band on three or more pages, digits aside.
  const perPage = pages.map((p) => {
    const words = dedupe(p.words);
    return { words, lines: baselines(words, body) };
  });
  const seenOn = new Map<string, number>();
  pages.forEach((p, n) => {
    const height = (p.size ?? LETTER).height;
    const keys = new Set(
      perPage[n].lines
        .filter((l) => inBand(l[0].y1, height))
        .map(bandKey)
        .filter(Boolean),
    );
    for (const k of keys) seenOn.set(k, (seenOn.get(k) ?? 0) + 1);
  });
  const isRunning = (l: PdfWord[], height: number) => {
    if (!inBand(l[0].y1, height)) return false;
    const k = bandKey(l);
    // a page number alone, in digits or roman numerals, with any dashes round it
    if (!k)
      return /^[\divxlc]*$/i.test(plain(l).replace(/[^\p{L}\p{N}]/gu, ''));
    return (seenOn.get(k) ?? 0) >= 3 && l.length <= 12;
  };

  // Heading sizes ranked across the book, largest first.
  const headSizes = new Set<number>();
  for (const { lines } of perPage)
    for (const l of lines) {
      const s = mainSize(l, body);
      if (isHeadSize(s) && plain(l).replace(/\W/g, '').length > 1)
        headSizes.add(s);
    }
  const rank = [...headSizes].sort((a, b) => b - a);
  const levelOf = (s: number) => Math.min(6, rank.indexOf(s) + 1 || 6);

  const marksOn = new Map<number, { key: string; level: number }[]>();
  for (const b of bookmarks) {
    if (b.page == null) continue;
    const list = marksOn.get(b.page) ?? [];
    list.push({ key: titleKey(b.title), level: Math.min(6, b.level) });
    marksOn.set(b.page, list);
  }

  const md: string[] = [];
  pages.forEach((p, n) => {
    const { width, height } = p.size ?? LETTER;
    const kept = perPage[n].lines
      .filter((l) => !isRunning(l, height))
      .flat();
    if (!kept.length) return;
    const lines = layoutPage(kept, width, body);

    // A column's edges, for short line ends and indents.
    const edges = new Map<Column, { left: number; right: number }>();
    for (const c of ['L', 'R', 'F'] as const) {
      const xs = lines.filter(
        (l) => l.col === c && mainSize(l.words, body) === body,
      );
      if (!xs.length) continue;
      const x0 = xs.map((l) => l.words[0].x0).sort((a, b) => a - b);
      const x1 = xs.map((l) => l.words.at(-1)!.x1).sort((a, b) => a - b);
      edges.set(c, {
        left: x0[Math.floor(x0.length * 0.1)],
        right: x1[Math.floor(x1.length * 0.9)],
      });
    }

    const marks = marksOn.get(n + 1) ?? [];
    const tables = new Map(findTables(lines, body).map((t) => [t.from, t]));
    const blocks: Block[] = [];
    let cur: Block | null = null;
    for (let k = 0; k < lines.length; k++) {
      const l = lines[k];
      const t = tables.get(k);
      if (t) {
        cur = { col: l.col, heading: 0, size: body, text: pipeTable(t, body), last: lines[t.to], table: true };
        blocks.push(cur);
        k = t.to;
        continue;
      }
      const size = mainSize(l.words, body);
      const text = styled(l.words, body);
      const words = plain(l.words);
      const mark = marks.find((m) => m.key && m.key === titleKey(words));
      const heading = mark
        ? mark.level
        : isHeadSize(size) &&
            words.replace(/\W/g, '').length > 1 &&
            l.words.length <= 14
          ? levelOf(size)
          : 0;
      if (
        cur &&
        cur.col === l.col &&
        ABILITIES.test(cur.text.replace(/\*/g, '')) &&
        SCORES.test(words)
      ) {
        // the ability table on one line, as the converter reads it
        cur.text += ` ${words.replace(/\(\s*([+−–-]?)\s*(\d+)\s*\)/g, '($1$2)')}`;
        cur.last = l;
      } else if (cur && joins(cur, l, heading, size, edges.get(l.col), body)) {
        // a word broken at the line end joins its other half
        cur.text =
          /\p{L}-$/u.test(cur.text) && /^\p{Ll}/u.test(words)
            ? cur.text.slice(0, -1) + text
            : `${cur.text} ${text}`;
        // a title over two lines in two sizes takes the larger's level
        if (heading) {
          cur.heading = Math.min(cur.heading, heading);
          cur.size = Math.max(cur.size, size);
        }
        cur.last = l;
      } else {
        cur = { col: l.col, heading, size, text, last: l };
        blocks.push(cur);
      }
    }

    blocks.forEach((b, i) => {
      // a style that ends where the next begins reads as one run
      const t = b.text.replace(/\*\*\*\* ?/g, '').replace(/\*\* \*\*/g, ' ');
      // a table's first line must start with its pipe, so its page marker goes on a line of its own
      const lead = i > 0 ? '' : b.table ? `${pageMarker(n + 1)}\n` : pageMarker(n + 1);
      md.push(
        b.heading
          ? `${'#'.repeat(b.heading)} ${lead}${t.replace(/\*+/g, '')}`
          : `${lead}${t}`,
      );
    });
  });
  return md.join('\n\n') + '\n';
}

/** Whether a line carries on the block before it. */
function joins(
  cur: Block,
  l: Line,
  heading: number,
  size: number,
  edge: { left: number; right: number } | undefined,
  body: number,
): boolean {
  if (cur.table) return false;
  const prev = cur.last;
  const gap = l.y1 - prev.y1;
  const near =
    cur.col === l.col && gap > 0 && gap < Math.max(size, cur.size) * 1.7;
  // the next line of a title may be set smaller, below heading size, but bold
  if (
    cur.heading &&
    near &&
    OPEN_END.test(cur.text.replace(/\*/g, '')) &&
    (heading || l.words.every(isBold))
  )
    return true;
  if (!near || !heading !== !cur.heading || Math.abs(size - cur.size) >= 0.8)
    return false;
  if (heading) return heading === cur.heading;
  // a bold label after a line that didn't end bold starts a stat block field or a list item
  const label =
    isBold(l.words[0]) &&
    !/^[.,;:)]/.test(l.words[0].text) &&
    !isBold(prev.words.at(-1)!);
  // a line that ends early ends its paragraph, unless the next word wouldn't have fitted (ragged text)
  const end = prev.words.at(-1)!.x1;
  const next = l.words[0];
  const short =
    edge &&
    end < edge.right - body * 2.5 &&
    end + 0.3 * (next.size ?? body) + (next.x1 - next.x0) < edge.right;
  const indent =
    edge &&
    l.words[0].x0 > edge.left + body * 0.7 &&
    prev.words[0].x0 <= edge.left + 1;
  return !label && !short && !indent;
}
