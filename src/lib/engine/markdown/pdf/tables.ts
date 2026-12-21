// Generated copy of 5e-markdown src/pdf/tables.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pdf/tables.ts — tables from where words sit on the page.
 *
 * A table's lines split into cells at gaps far wider than a word space, and its
 * columns are where most rows' cells overlap: cells are often centred, so a
 * column is the span the cells fill down the table, not where they start.
 *
 * Rows: lines set closer than a line apart are one row (a header set over two
 * or three lines around one baseline). Where rows are set further apart than
 * lines, each wider gap starts a row. Where they aren't and a roll number
 * stands alone on a line, the numbers are centred beside their rows and each
 * line belongs to the number nearest it. Otherwise a row starts at a line with
 * a cell in the first column; any other line carries on the row above (a cell
 * that wraps).
 */
import { isBold, mainSize, type Line } from './layout.ts';
import type { PdfWord } from './types.ts';

/** Lines `from` to `to` (inclusive, indexes into the page's lines) as rows of cells; the first row is the header. */
export interface Table {
  from: number;
  to: number;
  /** Each row's cells, one per column, each the cell's words line by line. */
  rows: PdfWord[][][][];
}

interface Band {
  x0: number;
  x1: number;
}

const sizeOf = (w: PdfWord, body: number): number => w.size ?? body;
const text = (ws: PdfWord[]): string => ws.map((w) => w.text).join('');
const isRoll = (ws: PdfWord[]): boolean =>
  /^(?:\d+(?:st|nd|rd|th)?(?:[–-]\d+)?|00)$/.test(text(ws));

/** A line's cells: its words split where the gap is wider than their size (a word space is a quarter of it). */
export function cellsOf(words: PdfWord[], body: number): PdfWord[][] {
  const out: PdfWord[][] = [];
  for (const w of words) {
    const prev = out.at(-1)?.at(-1);
    if (prev && w.x0 - prev.x1 <= sizeOf(w, body)) out.at(-1)!.push(w);
    else out.push([w]);
  }
  return out;
}

const span = (c: PdfWord[]): Band => ({ x0: c[0].x0, x1: c.at(-1)!.x1 });
const overlaps = (a: Band, b: Band) =>
  Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0);

/** Overlapping spans merged into one band, left to right. */
function merge(spans: Band[]): Band[] {
  const out: Band[] = [];
  for (const b of [...spans].sort((a, b) => a.x0 - b.x0)) {
    const last = out.at(-1);
    if (last && b.x0 <= last.x1) last.x1 = Math.max(last.x1, b.x1);
    else out.push({ ...b });
  }
  return out;
}

/**
 * The columns most rows agree on: where the cells of at least two rows cover
 * the same span. One line across a gap (a header over two columns) doesn't
 * join them.
 */
function columns(rows: PdfWord[][][], fallback: Band[]): Band[] {
  const all = rows.flat().map(span);
  const lo = Math.floor(Math.min(...all.map((b) => b.x0)));
  const hi = Math.ceil(Math.max(...all.map((b) => b.x1)));
  const cover = new Array<number>(hi - lo + 1).fill(0);
  for (const b of all)
    for (let x = Math.ceil(b.x0); x <= Math.floor(b.x1); x++) cover[x - lo]++;
  const out: Band[] = [];
  cover.forEach((n, x) => {
    if (n < 2) return;
    const last = out.at(-1);
    if (last && last.x1 === lo + x - 1) last.x1 = lo + x;
    else out.push({ x0: lo + x, x1: lo + x });
  });
  return out.length >= 2 ? out : fallback;
}

/**
 * The column a cell sits in: the one it overlaps, or of several (a header word
 * wider than its narrow column), the one whose centre is nearest its own.
 */
function columnOf(c: Band, cols: Band[]): number {
  const mid = (b: Band) => (b.x0 + b.x1) / 2;
  const all = cols.map((b, i) => [b, i] as const);
  const over = all.filter(([b]) => overlaps(b, c));
  return (over.length ? over : all).reduce((a, x) =>
    Math.abs(mid(x[0]) - mid(c)) < Math.abs(mid(a[0]) - mid(c)) ? x : a,
  )[1];
}

/**
 * A header's cells, split where a word starts at a column the word before
 * stops short of: headers are often set with only word spaces between columns
 * ("Cleric Level Feature").
 */
function headCells(cells: PdfWord[][], cols: Band[]): PdfWord[][] {
  return cells.flatMap((c) => {
    const out = [[c[0]]];
    for (const w of c.slice(1)) {
      const prev = out.at(-1)!.at(-1)!;
      if (cols.some((b) => prev.x1 < b.x0 && b.x0 <= w.x0 + 2)) out.push([w]);
      else out.at(-1)!.push(w);
    }
    return out;
  });
}

const median = (xs: number[]): number =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** The tables among a page's lines, in reading order. */
export function findTables(
  lines: Line[],
  body: number,
): Table[] {
  const cells = lines.map((l) => cellsOf(l.words, body));
  const size = (i: number) => mainSize(lines[i].words, body);
  // a line set larger than the text is a heading or title, never a row
  const small = (i: number) => size(i) <= body + 1.5;
  const multi = (i: number) => cells[i].length >= 2 && small(i);
  const together = (i: number, j: number) =>
    lines[i].col === lines[j].col && lines[i].strip === lines[j].strip;
  // A single cell in a table: a roll number alone sits in the first column; a
  // cell that wraps starts right of it (and may run past a narrow header). Text
  // before or after the table starts at the margin.
  const inFirst = (k: number, bands: Band[]) =>
    span(cells[k][0]).x1 <= bands[0].x1 + 2 && text(lines[k].words).length <= 4;
  const inRow = (k: number, bands: Band[]) =>
    inFirst(k, bands) || span(cells[k][0]).x0 >= bands[0].x1 - 1;

  const out: Table[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!multi(i)) continue;
    // the run of rows from here: lines with cells, and single cells inside the columns
    let bands = merge(cells[i].map(span));
    let to = i;
    const firsts = [i];
    let keys = 0;
    for (let j = i + 1; j < lines.length; j++) {
      const gap = lines[j].y1 - lines[j - 1].y1;
      if (!together(i, j) || gap <= 0 || gap > 2.5 * size(j) || !small(j))
        break;
      if (multi(j)) {
        bands = merge([...bands, ...cells[j].map(span)]);
        firsts.push(j);
        to = j;
        continue;
      }
      if (!inRow(j, bands)) break;
      if (inFirst(j, bands)) keys++;
      to = j;
    }
    if (firsts.length + keys < 3 || firsts.length < 2 || bands.length < 2)
      continue;
    const cols = columns(
      firsts.map((k) => cells[k]),
      bands,
    );
    // so are columns where every cell runs on like prose: a table has a column of short cells
    const wordsIn = cols.map((_, b) =>
      median(
        firsts.flatMap((k) =>
          cells[k]
            .filter((c) => columnOf(span(c), cols) === b)
            .map((c) => c.length),
        ),
      ),
    );
    if (wordsIn.every((n) => n >= 4)) continue;

    // rows above the first with cells: wrapped text and roll numbers alone
    let top = i;
    for (let k = i - 1; k >= 0; k--) {
      const gap = lines[top].y1 - lines[k].y1;
      if (!together(i, k) || !small(k) || gap <= 0 || gap > 2.5 * size(k)) break;
      if (cells[k].length !== 1 || !inRow(k, bands)) break;
      top = k;
    }

    // A header above: lines stacked close over the next, or bold lines each of
    // whose cells sits in one column (a caption or prose spans them), over a
    // line that isn't bold too (a bold line over the header is its caption).
    const pitch = median(
      firsts.slice(1).map((k, n) => lines[k].y1 - lines[firsts[n]].y1),
    );
    let from = top;
    for (let k = top - 1; k >= 0 && top - k <= 3; k--) {
      const gap = lines[from].y1 - lines[k].y1;
      if (!together(i, k) || !small(k) || gap <= 0) break;
      const stacked = gap < 0.75 * size(k);
      const head =
        gap <= pitch &&
        lines[k].words.every(isBold) &&
        !lines[from].words.every(isBold) &&
        headCells(cells[k], cols).every(
          (c) => cols.filter((b) => overlaps(b, span(c))).length <= 1,
        );
      if (!stacked && !head) break;
      from = k;
    }

    out.push({
      from,
      to,
      rows: rowsOf(lines, cells, from, top, to, cols, body),
    });
    i = to;
  }
  return out;
}

/**
 * Lines `from`..`to` grouped into rows, each cell's words put in its column. The
 * lines above `top` are the header; with none, the first row is the header when
 * it is bold or names a die ("d6"), and otherwise the table has an empty one.
 */
function rowsOf(
  lines: Line[],
  cells: PdfWord[][][],
  from: number,
  top: number,
  to: number,
  cols: Band[],
  body: number,
): PdfWord[][][][] {
  const size = (k: number) => mainSize(lines[k].words, body);
  // the gap above a line, inside the table
  const gapAt = (k: number) =>
    k > from ? lines[k].y1 - lines[k - 1].y1 : Infinity;
  const stacked = (k: number) => gapAt(k) < 0.75 * size(k);
  const placed = (k: number) =>
    cells[k].map((c) => [columnOf(span(c), cols), c] as const);
  const rollIn = (k: number) =>
    placed(k).some(([b, c]) => b === 0 && isRoll(c));
  const row = (): PdfWord[][][] => cols.map(() => []);

  let head = top - 1;
  // lines stacked under a header line are more of it
  while (head >= from && head < to && stacked(head + 1)) head++;
  if (head < from) {
    // the first line and those stacked under it, if they read as a header
    let end = top;
    while (end < to && stacked(end + 1)) end++;
    const ws = lines.slice(top, end + 1).flatMap((l) => l.words);
    const die = /^\d*d\d+$/i.test(text(cells[top][0]));
    if (ws.every(isBold) || die) head = end;
  }
  const rows = [row()];
  for (let k = from; k <= head; k++)
    for (const c of headCells(cells[k], cols))
      rows[0][columnOf(span(c), cols)].push(c);

  const rest: number[] = [];
  for (let k = Math.max(head + 1, from); k <= to; k++) rest.push(k);
  // the table's line spacing: rows set clearly further apart are told by the spacing
  const gaps = rest.slice(1).filter((k) => !stacked(k)).map(gapAt);
  const lineGap = gaps.length ? Math.min(...gaps) : Infinity;
  // only where some line carries on a cell; a table whose every line has a
  // first-column cell has a row on every line, however it is spaced
  const wrapped = rest.some(
    (k) => !stacked(k) && !placed(k).some(([b]) => b === 0),
  );
  const loose = wrapped && gaps.some((g) => g >= 1.2 * lineGap);
  if (!loose && rest.some((k) => cells[k].length === 1 && rollIn(k))) {
    // evenly spaced, with roll numbers centred beside their rows: each line goes to the nearest number
    const keys = rest.filter(rollIn);
    const keyRows = keys.map(row);
    for (const k of rest) {
      const d = (key: number) => Math.abs(lines[key].y1 - lines[k].y1);
      const near = keys.reduce((a, key, n) => (d(key) < d(keys[a]) ? n : a), 0);
      for (const [b, c] of placed(k)) keyRows[near][b].push(c);
    }
    return [...rows, ...keyRows];
  }
  for (const k of rest) {
    const starts =
      k === rest[0] ||
      (!stacked(k) &&
        (loose
          ? gapAt(k) >= 1.2 * lineGap
          : placed(k).some(([b]) => b === 0)));
    if (starts) rows.push(row());
    for (const [b, c] of placed(k)) rows.at(-1)![b].push(c);
  }
  return rows;
}
