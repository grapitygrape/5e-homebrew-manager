/**
 * convert/roll-tables.ts — roll tables read from the PDF.
 *
 * A book's dN tables ("d8 Personality Trait", "Wild Magic (1d20)", a d100
 * table split over two side-by-side roll columns) are what PDF-made markdown
 * breaks most often: two-column pages interleave them, a row number centred
 * beside a tall row lands on the wrong line, a title set in larger type is
 * lost. The page still has them, so they are read from where the words sit.
 *
 * A port of the Python toolkit's pdfgeom.py (`dn_tables`, `roll_tables`,
 * `_roll_sequence`, `_roll_rows`, `_merge_ranges`), reading the words of the
 * app's PDF reader (5e-markdown's PdfSource.pageWords: positions in points
 * from the top-left, with each word's type size and font name), and of
 * pdftables.py (`dn_tables`, `titled_tables`, `join_lines`, `split_title`),
 * reading a page's text in reading order. Not ported: OCR of a table whose
 * rows are printed into the page art (`ocr_lines`, needs tesseract): such a
 * table comes back with `art` set, for the report's `needs`, and recipes
 * (`recipe`, dropped with decision 50).
 *
 * The tables come back as data; the backgrounds take the dN tables
 * (`parseBackgrounds`' `pdfTables`), and the book text places them.
 */
import type { PageSize, PdfWord } from '../markdown/index.ts';
import type { PdfDnTable } from './backgrounds.ts';
import type { WordsOf } from './geometry.ts';

/** A dN table read from the page layout: a background's PdfDnTable, with where its title sits. */
export interface PageDnTable extends PdfDnTable {
  /** The page column the title is in (0 left, 1 right). */
  col: number;
  /** The title's top on the page, in points. */
  top: number;
}

export interface RollRow {
  lo: number;
  /** 100 for a row printed "00" at the end of a d100 table ("97-00"). */
  hi: number;
  /** The row's bold lead-in ("Lucky Find!"), without its full stop; "" when none. */
  name: string;
  /** The row's text, bold and italic words kept as markdown. */
  text: string;
}

/** A roll table read from the page layout (pdfgeom.roll_tables). */
export interface RollTable {
  page: number;
  /** "Title (1d20)" without the die; an untitled table's heading or introducing line. */
  head: string;
  die: number;
  /** A d100 table numbered from "00" ("00-03" … "96-99"): it rolls 1d100-1. */
  zero: boolean;
  rows: RollRow[];
  /** Roll numbers the page skips (one missing row is allowed). */
  gaps: number[];
  /** Found by a run 1..N under a heading, not by a "(dN)" title. */
  untitled?: boolean;
  /**
   * Too few lines of text beside the roll numbers: the rows are printed into
   * the page art. The toolkit read them by OCR; the report lists the table.
   */
  art?: boolean;
}

/** Each PDF page's size in points, as the reader gives it (5e-markdown's `pageSize`). */
export type PageSizeOf = (page: number) => PageSize | undefined;

export interface RollTableOptions {
  /** Each page's real size, from the PDF: its width wins over `pageWidth`. */
  pageSizes?: PageSizeOf;
  /** The page's width in points, or the width of each page, for a page with no size (default 612, US Letter). */
  pageWidth?: number | ((page: number) => number | undefined);
}

/** Python's round(): half to even. */
function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** sorted(xs)[len(xs) // 2]: the upper median. */
function upperMedian(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** str.islower() on the first character. */
const startsLower = (s: string) => {
  const c = s.slice(0, 1);
  return c !== '' && c === c.toLowerCase() && c !== c.toUpperCase();
};

const top = (w: PdfWord) => w.y0;
const bottom = (w: PdfWord) => w.y1;
const size = (w: PdfWord) => w.size ?? 0;
const centre = (w: PdfWord) => (w.x0 + w.x1) / 2;
const joinWords = (ws: PdfWord[]) =>
  [...ws]
    .sort((a, b) => a.x0 - b.x0)
    .map((x) => x.text)
    .join(' ');

/** A line of words: its top is its first word's. */
interface Line {
  top: number;
  words: PdfWord[];
}

/** Words into lines: by rounded top, then left to right; a word within 3 points of the line's top joins it. */
function clusterLines(ws: PdfWord[]): Line[] {
  const lines: Line[] = [];
  const sorted = [...ws].sort(
    (a, b) => pyRound(top(a)) - pyRound(top(b)) || a.x0 - b.x0,
  );
  for (const x of sorted) {
    const last = lines.at(-1);
    if (last && Math.abs(last.top - top(x)) < 3) last.words.push(x);
    else lines.push({ top: top(x), words: [x] });
  }
  return lines;
}

/**
 * Each page's width: the page's own size from the PDF when the reader gives
 * it, else the width `pageWidth` gives, else US Letter's 612 points (most 5e
 * books; where text sits is no guide: art and bleeds run past the margins).
 * Only the middle of the page (the gutter between two columns) and the right
 * edge depend on it.
 */
export function pageWidthOf(
  opt?: RollTableOptions['pageWidth'],
  sizes?: PageSizeOf,
): (page: number) => number {
  const given = (p: number) => (typeof opt === 'number' ? opt : opt?.(p));
  return (p) => sizes?.(p)?.width ?? given(p) ?? LETTER_WIDTH;
}

export const LETTER_WIDTH = 612;

/**
 * Words the reader split where the type changes ("Knowledge" in bold, "." in
 * roman) joined again when they touch: the toolkit's dN reader took words
 * without regard to font. The first word's size and font stay.
 */
export function joinTouching(ws: PdfWord[]): PdfWord[] {
  const out: PdfWord[] = [];
  for (const w of ws) {
    const prev = out.at(-1);
    if (
      prev &&
      Math.abs(prev.y1 - w.y1) < 0.5 &&
      Math.abs(w.x0 - prev.x1) <= 0.35
    )
      out[out.length - 1] = { ...prev, text: prev.text + w.text, x1: w.x1 };
    else out.push(w);
  }
  return out;
}

const HEADS = [
  'Personality Trait',
  'Ideal',
  'Bond',
  'Flaw',
  'Hook',
  'Effect',
  'Event',
  'Trap',
  'Book',
  'Rumors',
  'Rumor',
];

/**
 * dN tables from the page layout (pdfgeom.dn_tables): "d6 Personality Trait"
 * (a die word followed by one of the characteristics heads) and, with
 * `titled`, "Lucky Charm (1d8)" (the row numbers sit under the title's
 * first word). Row numbers are vertically centred beside their rows, and a
 * two-column page keeps each table to its own column.
 */
export function dnTables(
  words: WordsOf,
  pages: number[],
  opts: RollTableOptions & { titled?: boolean } = {},
): PageDnTable[] {
  const widthOf = pageWidthOf(opts.pageWidth, opts.pageSizes);
  const out: PageDnTable[] = [];
  for (const pno of pages) {
    const ws = joinTouching(words(pno) ?? []);
    if (!ws.length) continue;
    const width = widthOf(pno);
    const mid = width / 2;
    const cands: [PdfWord, number, string][] = [];
    for (const w of ws) {
      let m = /^d(\d+)$/.exec(w.text);
      if (m) {
        // "d6 Personality Trait"
        const same = ws.filter(
          (x) =>
            Math.abs(top(x) - top(w)) < 2 && x.x0 > w.x1 && x.x0 - w.x1 < 60,
        );
        if (!same.length) continue;
        const head = joinWords(same);
        const hv = HEADS.find((h) => head.startsWith(h));
        if (hv) cands.push([w, Number(m[1]), hv]);
        continue;
      }
      m = /^\((?:1)?d(\d+)\)$/.exec(w.text);
      if (m && opts.titled) {
        // "Personality Trait (1d8)": the title is the run of words to its left on the same line
        const left = ws
          .filter((x) => Math.abs(top(x) - top(w)) < 2 && x.x1 <= w.x0 + 1)
          .sort((a, b) => b.x0 - a.x0);
        const run: PdfWord[] = [];
        let edge = w.x0;
        for (const x of left) {
          if (edge - x.x1 > 12) break;
          run.push(x);
          edge = x.x0;
        }
        if (run.length) {
          const anchor = run.reduce((a, b) => (b.x0 < a.x0 ? b : a));
          cands.push([anchor, Number(m[1]), joinWords(run)]);
        }
      }
    }
    for (const [w, n, hv] of cands) {
      const left = w.x0 - 4;
      const right = w.x0 < mid ? mid : width;
      const below = ws.filter(
        (x) => top(x) > bottom(w) + 1 && left <= x.x0 && x.x0 < right - 2,
      );
      const nums = below
        .filter((x) => /^\d{1,2}$/.test(x.text) && x.x0 < w.x0 + 14)
        .sort((a, b) => top(a) - top(b));
      // keep the first run 1..n
      const seq: PdfWord[] = [];
      let want = 1;
      for (const x of nums) {
        if (Number(x.text) === want) {
          seq.push(x);
          want++;
        }
        if (want > n) break;
      }
      if (seq.length < n) continue;
      const numset = new Set(seq);
      let txt = below.filter((x) => !numset.has(x) && x.x0 >= w.x0 + 10);
      const lh = 12;
      const ylo = Math.max(top(seq[0]) - 3 * lh, bottom(w) + 1);
      const yhi = top(seq.at(-1)!) + 3 * lh;
      const bodySize = txt.length ? upperMedian(txt.map(size)) : 0;
      // drop the next table's title
      txt = txt.filter(
        (x) => ylo <= top(x) && top(x) <= yhi && size(x) <= bodySize + 0.6,
      );
      let lines = clusterLines(txt);
      // The table ends at the first paragraph gap beyond the last number, and starts after the last gap
      // above the first number (an intro sentence between the title and row 1 is not part of row 1).
      if (lines.length > 2) {
        const lg = upperMedian(
          lines.slice(0, -1).map((l, j) => lines[j + 1].top - l.top),
        );
        const keep = lines.filter(
          (ln) => top(seq[0]) - 2 <= ln.top && ln.top <= top(seq.at(-1)!) + 2,
        );
        if (keep.length) {
          const belowLast = lines.filter((ln) => ln.top > top(seq.at(-1)!) + 2);
          let prev = Math.max(...keep.map((k) => k.top));
          for (const ln of belowLast) {
            if (ln.top - prev > 1.6 * lg) break;
            keep.push(ln);
            prev = ln.top;
          }
          const above = lines
            .filter((ln) => ln.top < top(seq[0]) - 2)
            .sort((a, b) => b.top - a.top);
          prev = Math.min(...keep.map((k) => k.top));
          for (const ln of above) {
            if (prev - ln.top > 1.6 * lg) break;
            keep.push(ln);
            prev = ln.top;
          }
          lines = keep.sort((a, b) => a.top - b.top);
        }
      }
      const lineText = (ln: Line) => joinWords(ln.words);
      let rows: string[][] = Array.from({ length: n }, () => []);
      // Each number level with its row's first line: a line belongs to the last number at or above it
      // (the toolkit always took the nearest number, which hands a three-line row's last line to the next row).
      const topAligned = seq.every((x) =>
        lines.some((ln) => Math.abs(ln.top - top(x)) < 1.5),
      );
      for (const ln of lines) {
        let k = 0;
        for (let j = 1; j < n; j++)
          if (Math.abs(top(seq[j]) - ln.top) < Math.abs(top(seq[k]) - ln.top))
            k = j;
        if (Math.abs(top(seq[k]) - ln.top) > 3 * lh) continue;
        if (topAligned && ln.top >= top(seq[0]) - 1.5)
          k = seq.findLastIndex((x) => top(x) - 1.5 <= ln.top);
        rows[k].push(lineText(ln));
      }
      // Row numbers are vertically centred, so "nearest number" can misassign the lines of a tall row
      // (the next row then starts mid-sentence). Then split at the largest gap between row numbers.
      if (rows.some((r) => r.length && startsLower(r[0]))) {
        const alt: string[][] = Array.from({ length: n }, () => []);
        const bounds: number[] = [];
        for (let k = 0; k < n - 1; k++) {
          const span = lines.filter(
            (ln) => top(seq[k]) - 2 <= ln.top && ln.top <= top(seq[k + 1]) + 2,
          );
          let cut = (top(seq[k]) + top(seq[k + 1])) / 2;
          let best: [number, number] | null = null;
          for (let j = 0; j < span.length - 1; j++) {
            const g: [number, number] = [
              span[j + 1].top - span[j].top,
              (span[j + 1].top + span[j].top) / 2,
            ];
            if (!best || g[0] > best[0] || (g[0] === best[0] && g[1] > best[1]))
              best = g;
          }
          if (best) cut = best[1];
          bounds.push(cut);
        }
        for (const ln of lines) {
          if (!(
            top(seq[0]) - 3 * lh <= ln.top &&
            ln.top <= top(seq.at(-1)!) + 3 * lh
          ))
            continue;
          alt[bounds.filter((b) => ln.top > b).length].push(lineText(ln));
        }
        if (!alt.some((r) => r.length && startsLower(r[0]))) rows = alt;
      }
      const res: [string, string][] = rows.map((r, k) => {
        let s = '';
        for (const l of r)
          s = s.endsWith('-') ? s.slice(0, -1) + l : `${s} ${l}`.trim();
        return [String(k + 1), s];
      });
      if (res.every((r) => r[1]))
        out.push({
          page: pno,
          die: n,
          head: hv,
          rows: res,
          col: w.x0 < mid ? 0 : 1,
          top: top(w),
        });
    }
  }
  return out;
}

const ROLL = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/;

/** The three words a merged range word ("1-7") was printed as. */
const RANGE_PARTS = new WeakMap<PdfWord, PdfWord[]>();

/** "1", "-", "7" printed as three words: one "1-7" word. */
export function mergeRanges(words: PdfWord[]): PdfWord[] {
  const out: PdfWord[] = [];
  const ws = [...words].sort(
    (a, b) => pyRound(top(a)) - pyRound(top(b)) || a.x0 - b.x0,
  );
  let i = 0;
  while (i < ws.length) {
    const w = ws[i];
    if (
      i + 2 < ws.length &&
      /^\d{1,3}$/.test(w.text) &&
      '-–'.includes(ws[i + 1].text) &&
      /^\d{1,3}$/.test(ws[i + 2].text) &&
      Math.abs(top(ws[i + 2]) - top(w)) < 2 &&
      ws[i + 2].x0 - w.x1 < 16
    ) {
      const merged = {
        ...w,
        text: `${w.text}-${ws[i + 2].text}`,
        x1: ws[i + 2].x1,
      };
      RANGE_PARTS.set(merged, ws.slice(i, i + 3));
      out.push(merged);
      i += 3;
      continue;
    }
    out.push(w);
    i++;
  }
  return out;
}

/** A roll word's range: "00" is 0, "97-00" ends at 100. */
function rollRange(w: PdfWord): [lo: number, hi: number, first: string] {
  const rm = ROLL.exec(w.text)!;
  const lo = Number(rm[1]);
  let hi = Number(rm[2] ?? rm[1]);
  if (hi === 0 && lo > 0) hi = 100;
  return [lo, hi, rm[1]];
}

type Seq = [lo: number, hi: number, w: PdfWord][];

/** Python's tuple comparison of two number arrays. */
function cmpTuple(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/**
 * The rows of one table: from the row nearest below the title `t`, each next
 * number just below in the same roll column, else at the top of a roll column
 * to the right (or in the other page column). One missing row is allowed.
 */
export function rollSequence(
  cand: PdfWord[],
  t: PdfWord,
  mid: number,
  last: number,
  allowGap = true,
): { seq: Seq; gaps: number[] } {
  const seq: Seq = [];
  const gaps: number[] = [];
  let nxt: number | null = null;
  let cur: PdfWord | null = null;
  const inSeq = new Set<PdfWord>();
  for (;;) {
    let best: [number[], number, number, PdfWord] | null = null;
    for (const w of cand) {
      const [lo, hi] = rollRange(w);
      const gap: boolean =
        allowGap && nxt != null && lo === nxt + 1 && !gaps.length;
      if (
        (nxt == null ? lo !== 0 && lo !== 1 : lo !== nxt && !gap) ||
        hi < lo ||
        hi > last ||
        inSeq.has(w)
      )
        continue;
      const c = centre(w);
      let score: number[];
      if (cur == null) {
        // the first row: nearest below the title in its own page column, else the other column's
        if (top(w) <= top(t)) continue;
        const same = w.x0 > mid === t.x0 > mid;
        score = [same ? 0 : 1, top(w) - top(t)];
      } else {
        // the next row: just below in the same roll column, else the top of a column to the right
        const cc = centre(cur);
        const dy = top(w) - top(cur);
        if (Math.abs(c - cc) < 8 && dy > 0 && dy < 80) score = [0, dy];
        else if (c > cc + 30 && (top(w) < top(cur) || Math.abs(c - cc) > 0))
          score = [
            1,
            c < mid === cc < mid
              ? Math.abs(top(w) - top(seq[0][2]))
              : 100 + top(w),
          ];
        else continue;
      }
      const key: number[] = [gap ? 1 : 0, ...score];
      if (!best || cmpTuple(key, best[0]) < 0) best = [key, lo, hi, w];
    }
    if (!best) break;
    const [sc, lo, hi, w]: [number[], number, number, PdfWord] = best;
    if (sc[0] && nxt != null) gaps.push(nxt);
    seq.push([lo, hi, w]);
    inSeq.add(w);
    cur = w;
    nxt = hi + 1;
    if (nxt > last) break;
  }
  return { seq, gaps };
}

/**
 * Where a table's own next column starts: a gap wider than words have, that
 * ends at the same place on several rows' first lines ("Madman" … "A gibbering
 * madman"). Null when the rows' text runs on in one block.
 */
function tableColumn(rowLines: Line[], rows: number): number | null {
  const starts: number[] = [];
  for (const ln of rowLines) {
    const ws = [...ln.words].sort((a, b) => a.x0 - b.x0);
    const at = new Set<number>();
    for (let k = 1; k < ws.length; k++)
      if (ws[k].x0 - ws[k - 1].x1 > 14) at.add(pyRound(ws[k].x0));
    starts.push(...at);
  }
  const need = Math.max(3, Math.ceil(rows * 0.3));
  const cols = [...new Set(starts)]
    .filter((x) => starts.filter((s) => Math.abs(s - x) <= 2).length >= need)
    .sort((a, b) => a - b);
  return cols.length ? cols[0] : null;
}

/** The rows' text for a sequence of roll numbers (pdfgeom._roll_rows, without OCR). */
function rollRows(
  pno: number,
  width: number,
  words: PdfWord[],
  seq: Seq,
  head: string,
  die: number,
  zero: boolean,
  mid: number,
): RollTable {
  // the roll words, and the words a range printed as three was made of (the toolkit read the
  // "-" of "7 - 8" as prose beside the table and dropped that row's text)
  const rollIds = new Set(
    seq.flatMap(([, , w]) => [w, ...(RANGE_PARTS.get(w) ?? [])]),
  );
  // group the sequence into runs per roll column
  const runs: { c: number; items: Seq }[] = [];
  for (const [lo, hi, w] of seq) {
    const c = centre(w);
    const last = runs.at(-1);
    if (last && Math.abs(last.c - c) < 8 && top(w) > top(last.items.at(-1)![2]))
      last.items.push([lo, hi, w]);
    else runs.push({ c, items: [[lo, hi, w]] });
  }
  const rows: RollRow[] = [];
  let art = false;
  for (const r of runs) {
    const first = r.items[0][2];
    const lastTop = top(r.items.at(-1)![2]);
    const xLeft = Math.max(...r.items.map(([, , w]) => w.x1)) + 2;
    const rightCols = runs
      .filter((r2) => r2 !== r)
      .flatMap((r2) => r2.items.map(([, , w]) => w))
      .filter(
        (w) =>
          w.x0 > xLeft + 20 &&
          top(first) - 20 <= top(w) &&
          top(w) <= lastTop + 20,
      )
      .map((w) => w.x0);
    // the rows' own lines crossing the page's middle: one column of text there, not two
    const oneColumn =
      words.filter(
        (x) =>
          x.x0 < mid - 2 &&
          x.x1 > mid + 2 &&
          top(first) - 2 <= top(x) &&
          top(x) <= lastTop + 2 &&
          Math.abs(size(x) - size(first)) <= 1.1,
      ).length >= 2;
    let xRight = rightCols.length
      ? Math.min(...rightCols) - 2
      : (first.x0 < mid && !oneColumn ? mid : width) - 4;
    if (xRight - xLeft < 60 && first.x0 < mid && !rightCols.length)
      xRight = width - 30;
    const y0 = top(first) - 30;
    const y1 = lastTop + 40;
    const rsize = size(first);
    let txt = words.filter(
      (x) =>
        !rollIds.has(x) &&
        xLeft <= x.x0 &&
        x.x0 < xRight &&
        y0 <= top(x) &&
        top(x) <= y1 &&
        Math.abs(size(x) - rsize) <= 1.1,
    );
    // prose beside or above the table: a line with words in the roll column itself is not a row
    const proseTops = words
      .filter(
        (x) =>
          !rollIds.has(x) &&
          first.x0 - 15 <= x.x0 &&
          x.x0 < xLeft - 1 &&
          Math.abs(size(x) - rsize) <= 0.6 &&
          !ROLL.test(x.text) &&
          y0 <= top(x) &&
          top(x) <= y1,
      )
      .map(top);
    txt = txt.filter((x) => !proseTops.some((pt) => Math.abs(top(x) - pt) < 3));
    let lines = clusterLines(txt);
    // lines above the first row and below the last one belong to the table only in the rows' own type size
    // (an introducing sentence in body size sits right above row 1)
    const onRows = lines.flatMap((ln) =>
      r.items.some(([, , w]) => Math.abs(ln.top - top(w)) < 3)
        ? ln.words.map(size)
        : [],
    );
    const ocrNeeded = lines.length < r.items.length * 0.6;
    if (onRows.length && !ocrNeeded) {
      const rs = upperMedian(onRows);
      const t0 = top(first);
      lines = lines.filter(
        (ln) =>
          (t0 - 3 <= ln.top && ln.top <= lastTop + 3) ||
          Math.abs(upperMedian(ln.words.map(size)) - rs) <= 0.3,
      );
    }
    // a table with a name column: the description column's start (lines that start there are its rows' too)
    const col = tableColumn(
      lines.filter((ln) =>
        r.items.some(([, , w]) => Math.abs(ln.top - top(w)) < 3),
      ),
      r.items.length,
    );
    const atCol = (x: PdfWord) => col != null && Math.abs(x.x0 - col) <= 2;
    // a row's words run together; a word far to the right is another text block (a sidebar, the next column)
    for (const ln of lines) {
      const ws = [...ln.words].sort((a, b) => a.x0 - b.x0);
      const keep = [ws[0]];
      for (const x of ws.slice(1)) {
        if (x.x0 - keep.at(-1)!.x1 > 14 && !atCol(x)) break;
        keep.push(x);
      }
      ln.words = keep;
    }
    lines = lines.filter(
      (ln) => ln.words[0].x0 < xLeft + 40 || atCol(ln.words[0]),
    );
    // The toolkit reads such a run by OCR from the page art; here it is left as it is and reported.
    if (lines.length < r.items.length * 0.6) art = true;
    const tops = r.items.map(([, , w]) => top(w));
    // keep lines inside the run (with a paragraph-gap trim after the last row)
    if (lines.length > 1) {
      const lg = Math.max(
        upperMedian(lines.slice(0, -1).map((l, j) => lines[j + 1].top - l.top)),
        8,
      );
      const keep = lines.filter(
        (ln) => tops[0] - 2 * lg <= ln.top && ln.top <= tops.at(-1)! + 2,
      );
      let prev = keep.length
        ? Math.max(...keep.map((k) => k.top))
        : tops.at(-1)!;
      for (const ln of lines.filter((l) => l.top > tops.at(-1)! + 2)) {
        if (ln.top - prev > 1.6 * lg) break;
        keep.push(ln);
        prev = ln.top;
      }
      lines = keep.sort((a, b) => a.top - b.top);
    }
    // boundaries between rows: the widest gap between the lines between two row numbers (numbers are centred)
    const bounds: number[] = [];
    for (let k = 0; k < tops.length - 1; k++) {
      const span = lines
        .filter((ln) => tops[k] - 2 <= ln.top && ln.top <= tops[k + 1] + 2)
        .map((ln) => ln.top);
      let cut = (tops[k] + tops[k + 1]) / 2;
      const g = span
        .slice(0, -1)
        .map((s, j): [number, number] => [
          span[j + 1] - s,
          (span[j + 1] + s) / 2,
        ]);
      if (g.length) {
        const max = g.reduce((a, b) => (cmpTuple(b, a) > 0 ? b : a));
        if (max[0] > 1.25 * Math.min(...g.map((x) => x[0]))) cut = max[1];
      }
      bounds.push(cut);
    }
    const texts: PdfWord[][] = tops.map(() => []);
    for (const ln of lines)
      texts[bounds.filter((b) => ln.top > b).length].push(...ln.words);
    r.items.forEach(([lo, hi], k) => {
      // the name column's words, on every line of the row, come first and are the name
      const named = col == null ? [] : texts[k].filter((x) => x.x0 < col - 2);
      const rest = texts[k].filter((x) => !named.includes(x));
      rows.push(rowOf(lo, hi, [...named, ...rest], new Set(named)));
    });
  }
  rows.sort((a, b) => a.lo - b.lo);
  const tb: RollTable = { page: pno, head, die, zero, rows, gaps: [] };
  if (art) tb.art = true;
  return tb;
}

/** A row's words as its name (the bold lead-in) and its text, emphasis kept as markdown. */
function rowOf(
  lo: number,
  hi: number,
  ws: PdfWord[],
  names: Set<PdfWord> = new Set(),
): RollRow {
  const name: string[] = [];
  const bodyWords: [string, string][] = [];
  let inName = true;
  for (const w of ws) {
    const f = w.font ?? '';
    if (inName && (f.includes('Bold') || names.has(w))) {
      name.push(w.text);
      continue;
    }
    inName = false;
    // keep emphasis inside the row as markdown: bold creature names, italic spell and item names
    const style = f.includes('Bold')
      ? '**'
      : /Ital|Ita\b|Oblique/.test(f)
        ? '*'
        : '';
    bodyWords.push([style, w.text]);
  }
  const parts: string[] = [];
  let curStyle = '';
  for (const [style, word0] of bodyWords) {
    let word = word0;
    if (style !== curStyle) {
      if (curStyle) parts[parts.length - 1] += curStyle;
      if (style) word = style + word;
      curStyle = style;
    }
    parts.push(word);
  }
  if (curStyle && parts.length) parts[parts.length - 1] += curStyle;
  let text = parts
    .join(' ')
    .replace(/([\p{L}\p{N}_])- ([\p{L}\p{N}_])/gu, '$1$2')
    .replace(/ ([.,;:!?”)])/g, '$1')
    .replace(/([“"(]) /g, '$1');
  let nm = name.join(' ').trim();
  const m2 = /^([.!?:])\s*/.exec(text);
  if (nm && m2) {
    nm += '!?'.includes(m2[1]) ? m2[1] : '';
    text = text.slice(m2[0].length);
  }
  if (nm && !text) [text, nm] = [nm, ''];
  return { lo, hi, name: nm.replace(/\.+$/, ''), text: text.trim() };
}

/**
 * Roll tables headed "Title (dN)" / "Title (1dN)" in any layout the printed
 * book uses (pdfgeom.roll_tables): rows in one column, split over two
 * side-by-side roll columns ("00-03 … 48-51 | 52-55 … 96-99"), or continued
 * in the page's other column. Rows are single numbers or ranges; "00" is the
 * d100 zero ("00-03"), "97-00" ends at 100. A row's bold lead-in becomes its
 * name. With `untitled` (default true), also a run 1..N (N a die size) of
 * roll numbers under a heading or an introducing line.
 */
export function rollTables(
  words: WordsOf,
  pages: number[],
  opts: RollTableOptions & { untitled?: boolean } = {},
): RollTable[] {
  const widthOf = pageWidthOf(opts.pageWidth, opts.pageSizes);
  const out: RollTable[] = [];
  for (const pno of pages) {
    const ws = words(pno) ?? [];
    if (!ws.length) continue;
    const width = widthOf(pno);
    const mid = width / 2;
    const body = upperMedian(ws.map(size));
    const rolls = mergeRanges(ws.filter((w) => size(w) <= body + 2)).filter(
      (w) => ROLL.test(w.text),
    );
    // roll columns: centres that line up with at least two other roll words
    const cols = rolls.filter(
      (w) =>
        rolls.filter(
          (v) =>
            Math.abs(centre(v) - centre(w)) < 5 || Math.abs(v.x0 - w.x0) < 3,
        ).length >= 3,
    );
    const used = new Set<PdfWord>();
    for (const t of ws) {
      const m = /^\((?:1)?d(\d+)\)$/.exec(t.text);
      if (!m || size(t) < body + 4) continue;
      const die = Number(m[1]);
      const left = ws
        .filter((x) => Math.abs(top(x) - top(t)) < 3 && x.x1 <= t.x0 + 1)
        .sort((a, b) => b.x0 - a.x0);
      const run: PdfWord[] = [];
      let edge = t.x0;
      for (const x of left) {
        if (edge - x.x1 > 14) break;
        run.push(x);
        edge = x.x0;
      }
      const head = joinWords(run);
      if (!head) continue;
      const cand = cols.filter(
        (w) => top(w) > top(t) + 2 || w.x0 > mid !== t.x0 > mid,
      );
      const last =
        die === 100 && cand.some((w) => ['0', '00'].includes(rollRange(w)[2]))
          ? die - 1
          : die;
      const { seq, gaps } = rollSequence(cand, t, mid, last);
      const zero = seq.length > 0 && seq[0][0] === 0;
      if (!seq.length || seq.at(-1)![1] < last) continue;
      const tb = rollRows(pno, width, ws, seq, head, die, zero, mid);
      tb.gaps = gaps;
      for (const s of seq) used.add(s[2]);
      out.push(tb);
    }
    if (opts.untitled === false) continue;
    // untitled tables: a run 1..N (N a die size) of roll numbers under a heading or an introducing sentence
    const ones = cols
      .filter((w) => w.text === '1' && !used.has(w))
      .sort(
        (a, b) => Number(a.x0 > mid) - Number(b.x0 > mid) || top(a) - top(b),
      );
    for (const w1 of ones) {
      if (used.has(w1)) continue;
      const t = { ...w1, y0: top(w1) - 1 };
      const pool = cols.filter(
        (w) =>
          ((!used.has(w) && top(w) >= top(w1) - 1) ||
            w.x0 > mid !== w1.x0 > mid) &&
          (w === w1 || !['0', '00', '1'].includes(rollRange(w)[2])),
      ); // the run starts at w1
      const { seq } = rollSequence(pool, t, mid, 100, false);
      if (
        !seq.length ||
        seq[0][2] !== w1 ||
        seq.length < 3 ||
        ![4, 6, 8, 10, 12, 20].includes(seq.at(-1)![1])
      )
        continue;
      const die = seq.at(-1)![1];
      // a numbered column headed "Level" (exhaustion levels, spell levels) is a lookup, not a roll
      if (
        ws.some(
          (x) =>
            /^(?:Levels?|Lvl|Tier|Rank)$/.test(x.text) &&
            top(w1) - top(x) > 0 &&
            top(w1) - top(x) < 25 &&
            Math.abs(x.x0 - w1.x0) < 30,
        )
      )
        continue;
      // the heading: nearest bold or larger line above, in the same page column, else the sentence ending in ':'
      const above = ws.filter(
        (x) =>
          top(w1) - 160 < top(x) &&
          top(x) < top(w1) - 2 &&
          x.x0 > mid === w1.x0 > mid &&
          !used.has(x),
      );
      // lines by their baseline: a small-caps heading's capitals and small letters share it, not their tops
      const lines = new Map<number, PdfWord[]>();
      for (const x of above) {
        const k = pyRound(bottom(x));
        if (!lines.has(k)) lines.set(k, []);
        lines.get(k)!.push(x);
      }
      const head: string[] = [];
      let hsize: number | null = null;
      for (const k of [...lines.keys()].sort((a, b) => b - a)) {
        const lw = [...lines.get(k)!].sort((a, b) => a.x0 - b.x0);
        const isHead =
          size(lw[0]) > body + 1 ||
          lw.every((x) => (x.font ?? '').includes('Bold'));
        if (isHead && (hsize == null || Math.abs(size(lw[0]) - hsize) < 0.5)) {
          head.unshift(headingLine(lw)); // a heading set on two lines
          hsize = size(lw[0]);
        } else if (head.length) break;
      }
      if (!head.length) continue;
      const tb = rollRows(pno, width, ws, seq, head.join(' '), die, false, mid);
      if (tb.rows.filter((r) => r.text || r.name).length < tb.rows.length)
        continue;
      tb.gaps = [];
      tb.untitled = true;
      for (const s of seq) used.add(s[2]);
      out.push(tb);
    }
  }
  return out;
}

/**
 * A heading line's words as text. Set in small caps, a word comes as pieces
 * that touch, capitals in the larger size ("F" + "RACTAL"): the pieces are
 * joined and the larger ones read as capitals, the smaller as lowercase.
 */
export function headingLine(ws: PdfWord[]): string {
  const sizes = ws.map(size);
  const big = Math.max(...sizes);
  if (big - Math.min(...sizes) <= 1) return ws.map((x) => x.text).join(' ');
  const cased = ws.map((x) => ({
    ...x,
    text: size(x) >= big - 0.5 ? x.text.toUpperCase() : x.text.toLowerCase(),
  }));
  return joinTouching(cased)
    .map((x) => x.text)
    .join(' ');
}

// ---- tables from the page text in reading order (pdftables.py) ----

/** Lines of a table cell as one string: a hyphen at a line's end joins a lowercase word on the next. */
export function joinLines(lines: string[]): string {
  let s = '';
  for (const l0 of lines) {
    const l = l0.trim();
    if (!s) s = l;
    else if (s.endsWith('-') && !s.endsWith(' -') && startsLower(l))
      s = s.slice(0, -1) + l;
    else s += ` ${l}`;
  }
  return s.replaceAll('­', '').trim();
}

/** A row's opening sentence as its title, when it is short: "Lucky Find. You …" → ["Lucky Find.", "You …"]. */
export function splitTitle(text: string): [string | null, string] {
  const m = /^(.{2,80}?[.!?])\s+([\s\S]*)$/.exec(text);
  if (m && m[1].split(/\s+/).filter(Boolean).length <= 10) return [m[1], m[2]];
  return [null, text];
}

const ITEM_RE = /^(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)$/;

/**
 * "d6" on a line, a blank line and a one-line head, then numbered rows, in a
 * page's reading-order text (pdftables.dn_tables). `pages`: each page's text
 * (index 0 is page 1).
 */
export function textDnTables(pages: string[]): PdfDnTable[] {
  const out: PdfDnTable[] = [];
  pages.forEach((p, pi) => {
    for (const m of p.matchAll(/^(d\d+)\n\n(\w[\w ]*)\n/gm)) {
      const die = m[1];
      const head = m[2];
      const rest = p.slice(m.index! + m[0].length).split('\n');
      const rows: [string, string[]][] = [];
      let cur: [string, string[]] | null = null;
      let i = 0;
      while (i < rest.length) {
        const line = rest[i].trim();
        if (ITEM_RE.test(line) && (cur == null || cur[1].length)) {
          cur = [line.replaceAll('–', '-'), []];
          rows.push(cur);
          i++;
          continue;
        }
        if (!line) {
          if (cur != null && cur[1].length) {
            // blank after text: the next must be a row number, else the table ends
            let j = i + 1;
            while (j < rest.length && !rest[j].trim()) j++;
            if (j < rest.length && ITEM_RE.test(rest[j].trim())) {
              i = j;
              continue;
            }
            break;
          }
          i++;
          continue;
        }
        if (cur == null) break;
        cur[1].push(line);
        i++;
      }
      out.push({
        page: pi + 1,
        die: Number(die.slice(1)),
        head,
        rows: rows.map(([k, v]) => [k, joinLines(v)]),
      });
    }
  });
  return out;
}

/**
 * Tables headed "Title (1dN)" / "Title (dN)" in a page's reading-order text
 * (pdftables.titled_tables), with exactly N rows numbered 1..N (or ranges
 * covering 1..N); anything else is dropped.
 */
export function titledTables(pages: string[]): PdfDnTable[] {
  const out: PdfDnTable[] = [];
  pages.forEach((txt, pi) => {
    const lines = txt.split('\n');
    lines.forEach((l, i) => {
      const m = /^(.{2,60}?)\s*\((?:1)?d(\d+)\)\s*$/.exec(l.trim());
      if (!m) return;
      const die = Number(m[2]);
      const rows: [string, string][] = [];
      let cur: string[] = [];
      let num: string | null = null;
      let expect = 1;
      for (const l2 of lines.slice(i + 1)) {
        const s = l2.trim();
        const rm = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(s);
        if (rm && Number(rm[1]) === expect) {
          if (num != null) rows.push([num, cur.join(' ').trim()]);
          num = s.replaceAll('–', '-');
          cur = [];
          expect = Number(rm[2] ?? rm[1]) + 1;
          continue;
        }
        if (/^.{2,60}?\s*\((?:1)?d\d+\)\s*$/.test(s)) break;
        if (num != null) {
          if (!s && cur.length && expect > die) break; // the last row ends at its paragraph break
          if (s) cur.push(s);
        }
      }
      if (num != null && cur.length) rows.push([num, cur.join(' ').trim()]);
      if (rows.length && expect - 1 === die)
        out.push({
          page: pi + 1,
          head: m[1].trim(),
          die,
          rows: rows.map(([k, v]) => [
            k,
            v.replaceAll('­', '').replace(/\s+/g, ' '),
          ]),
        });
    });
  });
  return out;
}
