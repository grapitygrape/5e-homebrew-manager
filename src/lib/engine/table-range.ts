/**
 * engine/table-range.ts — the roll maths for table lists: what a row's
 * "weight or range" field means, which rolls land on each row, and what's
 * wrong with a table's ranges against its formula. docs/LISTS-PLAN.md, T1.
 */

/** A row's share of the roll: a weight (runs on from the row before) or a fixed range. */
export interface Share {
  weight?: number;
  range?: [number, number];
}

export type Range = [number, number];

/** `3` → weight, `5–6` or `5-6` → range, blank → `{}` (weight 1), anything else → null. */
export function parseShare(text: string): Share | null {
  const t = text.trim();
  if (!t) return {};
  const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(t);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    return lo >= 1 && hi >= lo ? { range: [lo, hi] } : null;
  }
  const n = Number(t);
  return Number.isInteger(n) && n >= 1 ? { weight: n } : null;
}

/** A share as its field shows it. */
export const shareText = (s: Share): string =>
  s.range ? `${s.range[0]}–${s.range[1]}` : s.weight !== undefined ? String(s.weight) : '';

/** The rolls each row takes, in order: a weight starts after the previous row ends. */
export function assignRanges(shares: Share[], start = 1): Range[] {
  let next = start;
  return shares.map((s) => {
    const range: Range = s.range ?? [next, next + (s.weight ?? 1) - 1];
    next = range[1] + 1;
    return range;
  });
}

/** The lowest and highest roll of `NdM`, `dM` or `NdM±K`; null when it isn't one. */
export function formulaBounds(formula: string): { min: number; max: number } | null {
  const m = /^\s*(\d*)\s*d\s*(\d+)\s*(?:([+-])\s*(\d+))?\s*$/i.exec(formula);
  if (!m) return null;
  const dice = m[1] ? Number(m[1]) : 1;
  const sides = Number(m[2]);
  if (dice < 1 || sides < 1) return null;
  const mod = m[3] ? (m[3] === '-' ? -1 : 1) * Number(m[4]) : 0;
  return { min: dice + mod, max: dice * sides + mod };
}

/** The formula a table gets when it has none: one die as big as the highest roll. */
export const defaultFormula = (ranges: Range[]): string =>
  `1d${Math.max(1, ...ranges.map((r) => r[1]))}`;

/**
 * What's wrong with these ranges for rolls from `min` to `max`: rows that
 * share a roll, rolls no row takes, and rows reaching outside the formula.
 */
export function tableProblems(ranges: Range[], { min, max }: { min: number; max: number }): string[] {
  const problems: string[] = [];
  const show = (lo: number, hi: number) => (lo === hi ? String(lo) : `${lo}–${hi}`);
  ranges.forEach(([lo, hi], i) => {
    ranges.slice(i + 1).forEach(([lo2, hi2], j) => {
      const a = Math.max(lo, lo2);
      const b = Math.min(hi, hi2);
      if (a <= b) problems.push(`Rows ${i + 1} and ${i + j + 2} both take ${show(a, b)}.`);
    });
  });
  // Walk the rolls in order for gaps; a range may start anywhere.
  const sorted = [...ranges].sort((x, y) => x[0] - y[0]);
  let next = min;
  for (const [lo, hi] of sorted) {
    if (lo > next && next <= max) problems.push(`Nothing rolls ${show(next, Math.min(lo - 1, max))}.`);
    next = Math.max(next, hi + 1);
  }
  if (next <= max) problems.push(`Nothing rolls ${show(next, max)}.`);
  ranges.forEach(([lo, hi], i) => {
    if (hi > max) problems.push(`Row ${i + 1} goes past ${max}, the highest roll.`);
    else if (lo < min) problems.push(`Row ${i + 1} starts below ${min}, the lowest roll.`);
  });
  return problems;
}
