// Generated copy of 5etools-rebuild src/core/ability.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/ability.ts — ability score abbreviations as upstream names and
 * sorts them (js/parser.js Parser.ABIL_ABVS, Parser.attAbvToFull;
 * js/utils.js SortUtil.ascSortAtts).
 */
import { numberToText } from './number.ts';
import { joinConjunct } from './join.ts';

/** Parser.ABIL_ABVS, in its order. */
export const ABILITY_ABVS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

const ABILITY_FULL: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** Parser.attAbvToFull: "str" → "Strength"; anything else as given. */
export const attAbvToFull = (abv: string): string =>
  ABILITY_FULL[abv.trim()] ?? abv.trim();

/** SortUtil.ascSortAtts: Parser.ABIL_ABVS order, "special" last. */
export function ascSortAtts(a: string, b: string): number {
  const aSpecial = a === 'special';
  const bSpecial = b === 'special';
  if (aSpecial && bSpecial) return 0;
  if (aSpecial) return 1;
  if (bSpecial) return -1;
  return ABILITY_ABVS.indexOf(a as never) - ABILITY_ABVS.indexOf(b as never);
}

/** UiUtil.intToBonus with `isPretty`: "+2", "−1" (a real minus sign). */
const bonus = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;

/** One ability object (`{str: 2, choose: {…}}`) in words, as
 * Renderer.getAbilityData._doRenderOuter's `asText`. */
function abilityObjectText(ab: Record<string, unknown>): string {
  const out: string[] = [];
  const main = [...ABILITY_ABVS]
    .sort((a, b) => Number(ab[b] ?? 0) - Number(ab[a] ?? 0))
    .filter((abv) => ab[abv] != null);
  for (const abv of main)
    out.push(`${attAbvToFull(abv)} ${bonus(Number(ab[abv]))}`);

  const choose = ab.choose as
    | {
        weighted?: { from: string[]; weights: number[] };
        from?: string[];
        count?: number;
        amount?: number;
      }
    | undefined;
  const w = choose?.weighted;
  if (w) {
    const isAny = w.from.length === 6;
    const isAllEqual = new Set(w.weights).size === 1;
    let done = 0;
    const desc = (l: number[]) => [...l].sort((a, b) => b - a);
    const part = (list: number[], verb: string, sign: boolean) =>
      isAny && isAllEqual && w.weights.length > 1 && sign
        ? [
            `${done ? 'choose ' : ''}${numberToText(w.weights.length)} different ${bonus(list[0])}`,
          ]
        : list.map((n) =>
            isAny
              ? `${done ? 'choose ' : ''}any ${done++ ? 'other ' : ''}${bonus(n)}`
              : `one ${done++ ? 'other ' : ''}ability to ${verb} by ${Math.abs(n)}`,
          );
    const up = part(
      desc(w.weights.filter((n) => n >= 0)),
      'increase',
      w.weights[0] >= 0,
    );
    const down = part(
      desc(w.weights.filter((n) => n < 0)),
      'decrease',
      w.weights[0] < 0,
    );
    const start = isAny
      ? 'Choose '
      : `From ${joinAnd(w.from.map(attAbvToFull))} choose `;
    out.push(
      start + (isAny ? [...up, ...down].join('; ') : joinAnd([...up, ...down])),
    );
  }
  if (choose?.from) {
    const parts: string[] = [];
    const all = choose.from.length === 6;
    const withParent =
      new Set([...main, ...choose.from.map((a) => a.toLowerCase())]).size === 6;
    const amount = bonus(choose.amount ?? 1);
    if (all) parts.push('any');
    else if (withParent) parts.push('any other');
    if (choose.count != null && choose.count > 1)
      parts.push(numberToText(choose.count));
    if (all || withParent)
      parts.push(`${(choose.count ?? 0) > 1 ? 'unique ' : ''}${amount}`);
    else parts.push(`${joinOr(choose.from.map(attAbvToFull))} ${amount}`);
    out.push(`Choose ${parts.join(' ')}`);
  }
  return out.join('; ');
}

const joinAnd = (p: string[]) => joinConjunct(p, ', ', ' and ');
const joinOr = (p: string[]) => joinConjunct(p, ', ', ' or ');

/** Renderer.getAbilityData(abArr).asText: "Strength +2; Charisma +1", or
 * "Choose one of: (a) … (b) …" for several options; "" for none. */
export function abilityDataText(
  abArr: Record<string, unknown>[] | undefined,
): string {
  const list = (abArr ?? [null]).map((ab) => (ab ? abilityObjectText(ab) : ''));
  if (list.length <= 1) return list[0] ?? '';
  return `Choose one of: ${list
    .map((t, i) => `(${String.fromCharCode(97 + i)}) ${t}`)
    .join(' ')}`;
}
