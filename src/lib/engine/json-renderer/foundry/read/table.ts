// Generated copy, edits will be replaced.
/**
 * src/foundry/read/table.ts — a site table as a roll table: its dice, and
 * which rolls give which row.
 *
 * INTENT
 *   A table whose first column is headed by dice ("d100", "{@dice 1d6}")
 *   and whose rows start with a roll ("4", "01–04", "91–00") is a roll
 *   table, as upstream's page treats it. This reads the formula and each
 *   row's range, and leaves the other cells as entries for a writer to
 *   print. A table with no dice column, or a row whose roll can't be read,
 *   isn't a roll table: the reading says why instead.
 *
 *   It also finds the roll tables inside a record's entries (an item's
 *   effects, a background's personality traits), which dnd5e keeps as
 *   documents of their own.
 *
 * REUSE NOTES
 *   - Pure, format-agnostic.
 *   - "00" is 100 on a d100 (and any die whose top face is 100).
 */
import { untag } from './text.ts';

export interface RollTableRow {
  /** The lowest and highest roll that gives this row. */
  range: [number, number];
  /** The row's other cells, as written. */
  cells: unknown[];
}

export interface RollTableReading {
  /** "1d100", "2d6", "1d4 + 1". */
  formula: string;
  /** The highest roll the formula gives, for open ranges ("13+"). */
  max: number;
  /** The labels of the columns after the roll's. */
  labels: string[];
  rows: RollTableRow[];
  /** Rows with no roll ("—"), which a roll can't give: left out. */
  unrolled: number;
}

type Obj = Record<string, unknown>;

/** A dice formula in a column label: "d100", "1d6", "{@dice 2d4 + 1}",
 * "{@dice 1d100} (13-Card Deck)". */
export function labelFormula(label: unknown): string | null {
  if (typeof label !== 'string') return null;
  const text = untag(label).trim();
  const m = /^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?\b/i.exec(text);
  if (!m) return null;
  const n = m[1] ? Number(m[1]) : 1;
  return `${n}d${m[2]}${m[3] ? ` ${m[3]} ${m[4]}` : ''}`;
}

/** The lowest and highest totals of "NdX ± B". */
function bounds(formula: string): [number, number] {
  const m = /^(\d+)d(\d+)(?: ([+-]) (\d+))?$/.exec(formula);
  if (!m) return [1, 1];
  const n = Number(m[1]);
  const b = m[3] ? (m[3] === '-' ? -1 : 1) * Number(m[4]) : 0;
  return [n + b, n * Number(m[2]) + b];
}

const DASH = /[-‒-―−]/;

/** A row's roll: a number, "01–04", "91–00", "13+", or a cell object
 * with `roll: {exact}` or `{min, max}`. */
function readRoll(cell: unknown, max: number): [number, number] | null {
  if (typeof cell === 'number' && Number.isInteger(cell)) return [cell, cell];
  if (cell && typeof cell === 'object') {
    const roll = (cell as Obj).roll as Obj | undefined;
    if (!roll) return null;
    if (typeof roll.exact === 'number') return [roll.exact, roll.exact];
    if (typeof roll.min === 'number' && typeof roll.max === 'number')
      return [roll.min, roll.max];
    if (typeof roll.min === 'number') return [roll.min, max];
    return null;
  }
  if (typeof cell !== 'string') return null;
  const text = untag(cell).trim();
  const num = (s: string) => (s === '00' && max >= 100 ? 100 : Number(s));
  const plus = /^(\d+)\s*\+$/.exec(text);
  if (plus) return [num(plus[1]), Math.max(num(plus[1]), max)];
  const m = new RegExp(`^(\\d+)(?:\\s*${DASH.source}\\s*(\\d+))?$`).exec(text);
  if (!m) return null;
  const lo = num(m[1]);
  const hi = m[2] != null ? num(m[2]) : lo;
  return [lo, hi];
}

/** A table's rows, whether written as arrays or `{type: 'row', row}`. */
const rowsOf = (table: Obj): unknown[][] =>
  (Array.isArray(table.rows) ? table.rows : []).map((r) => {
    const row =
      r && typeof r === 'object' && !Array.isArray(r) ? (r as Obj).row : r;
    return Array.isArray(row) ? row : [];
  });

/** The bottom row of column labels (`colLabels`, else `colLabelRows`). */
function labelsOf(table: Obj): unknown[] {
  const labels = table.colLabels ?? table.colHeaders;
  if (Array.isArray(labels)) return labels;
  const rows = table.colLabelRows;
  return Array.isArray(rows) && Array.isArray(rows.at(-1))
    ? (rows.at(-1) as unknown[])
    : [];
}

const labelText = (l: unknown): string =>
  l && typeof l === 'object'
    ? untag(String((l as Obj).entry ?? ''))
    : untag(String(l ?? ''));

/**
 * A table entry as a roll table, or why it isn't one.
 */
export function readRollTable(
  table: Obj,
): RollTableReading | { reason: string } {
  const labels = labelsOf(table);
  const formula = labelFormula(labels[0]);
  if (!formula) return { reason: 'has no dice column' };
  const [, max] = bounds(formula);
  const rows: RollTableRow[] = [];
  let unrolled = 0;
  for (const row of rowsOf(table)) {
    if (!row.length) continue;
    if (
      typeof row[0] === 'string' &&
      /^\s*[-\u2012-\u2015\u2212]?\s*$/.test(row[0])
    ) {
      unrolled++;
      continue;
    }
    const range = readRoll(row[0], max);
    if (!range)
      return {
        reason: `a row's roll "${untag(String(typeof row[0] === 'object' ? JSON.stringify(row[0]) : row[0]))}" can't be read`,
      };
    rows.push({ range, cells: row.slice(1) });
  }
  if (!rows.length) return { reason: 'has no rows' };
  return {
    formula,
    max,
    labels: labels.slice(1).map(labelText),
    rows,
    unrolled,
  };
}

/** Whether a reading is a roll table. */
export const isRollTable = (
  r: RollTableReading | { reason: string },
): r is RollTableReading => 'formula' in r;

/** Every roll table inside some entries, in reading order, with the
 * caption each has (if any). */
export function rollTablesIn(entries: unknown): Obj[] {
  return rollTablesWithHeadings(entries).map((t) => t.table);
}

/** A roll table and the names of the entries around it, outermost first
 * ("Chapter 5", "Random Encounters", "Odd Finds"). */
export interface PlacedTable {
  table: Obj;
  headings: string[];
}

/** Every roll table inside some entries, in reading order, with the
 * headings it sits under. */
export function rollTablesWithHeadings(entries: unknown): PlacedTable[] {
  const out: PlacedTable[] = [];
  const walk = (n: unknown, headings: string[]): void => {
    if (Array.isArray(n)) return n.forEach((x) => walk(x, headings));
    if (!n || typeof n !== 'object') return;
    const o = n as Obj;
    if (o.type === 'table') {
      if (isRollTable(readRollTable(o))) out.push({ table: o, headings });
      return;
    }
    const name = typeof o.name === 'string' ? untag(o.name).trim() : '';
    const inner = name && o.type !== 'item' ? [...headings, name] : headings;
    if (o.type === 'tableGroup') return walk(o.tables, inner);
    for (const k of ['entries', 'items', 'entry'])
      if (k in o) walk(o[k], inner);
  };
  walk(entries, []);
  return out;
}
