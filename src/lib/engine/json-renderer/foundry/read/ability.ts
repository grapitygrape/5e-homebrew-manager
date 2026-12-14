// Generated copy, edits will be replaced.
/**
 * src/foundry/read/ability.ts — the ability score increases a record grants.
 *
 * INTENT
 *   Feats, backgrounds and species raise ability scores through the same
 *   site field, `ability`: a list of alternatives, each fixing some scores
 *   (`{ "con": 1 }`), offering a choice (`choose.from` with `amount` and
 *   `count`), or a weighted choice (`choose.weighted`: "+2 to one and +1 to
 *   another"). A character sheet asks one question, so the alternatives
 *   become one improvement: which abilities it may touch, how many points,
 *   how many on one ability, and the highest score it allows.
 *
 * REUSE NOTES
 *   - Pure. What it can't read goes to `notes`.
 */
import { ABILITY_ABVS } from '../../core/ability.ts';

type Raw = Record<string, unknown>;
export type Ability = (typeof ABILITY_ABVS)[number];

export interface AbilityImprovementReading {
  /** Abilities raised by a set amount. */
  fixed: Partial<Record<Ability, number>>;
  /** Points to spend on `from`, at most `cap` on one ability. */
  points: number;
  cap: number;
  from: Ability[];
  /** The highest score it allows, when the record says (epic boons: 30). */
  max?: number;
}

const isAbility = (k: unknown): k is Ability =>
  typeof k === 'string' && (ABILITY_ABVS as readonly string[]).includes(k);

const sum = (ns: number[]) => ns.reduce((s, n) => s + n, 0);

/** One alternative: its fixed scores and its choice as points and a cap. */
function readAlternative(alt: Raw, notes: string[]) {
  const fixed: Partial<Record<Ability, number>> = {};
  for (const [k, v] of Object.entries(alt))
    if (isAbility(k) && typeof v === 'number') fixed[k] = v;
  const c = (alt.choose ?? null) as Raw | null;
  const w = (c?.weighted ?? null) as Raw | null;
  const from = (
    Array.isArray(w?.from) ? w.from : Array.isArray(c?.from) ? c.from : []
  ).filter(isAbility);
  let points = 0;
  let cap = 0;
  if (w) {
    const weights = (Array.isArray(w.weights) ? w.weights : []).filter(
      (n): n is number => typeof n === 'number',
    );
    points = sum(weights);
    cap = weights.length ? Math.max(...weights) : 0;
  } else if (c && from.length) {
    const amount = typeof c.amount === 'number' ? c.amount : 1;
    const count = typeof c.count === 'number' ? c.count : 1;
    points = amount * count;
    cap = amount;
  }
  if (c && !from.length) notes.push('ability: a choice with no abilities');
  return {
    fixed,
    from,
    points,
    cap,
    max: typeof alt.max === 'number' ? alt.max : undefined,
  };
}

/** A record's `ability` alternatives as one improvement, or null when it has none. */
export function readAbilityImprovement(
  list: unknown,
  notes: string[],
): AbilityImprovementReading | null {
  const alts = (Array.isArray(list) ? list : []).filter(
    (a): a is Raw => !!a && typeof a === 'object',
  );
  if (!alts.length) return null;
  const options = alts.map((a) => readAlternative(a, notes));
  const maxes = options.map((o) => o.max).filter((m) => m != null);
  const max = maxes.length ? Math.max(...maxes) : undefined;
  if (options.length === 1) {
    const [o] = options;
    return {
      fixed: o.fixed,
      points: o.points,
      cap: o.cap,
      from: o.from,
      ...(max != null && { max }),
    };
  }
  // Alternatives: a choice among every ability any of them raises.
  const from = new Set<Ability>();
  let points = 0;
  let cap = 0;
  for (const o of options) {
    const fixed = Object.values(o.fixed).map((n) => n ?? 0);
    for (const a of [...o.from, ...(Object.keys(o.fixed) as Ability[])])
      from.add(a);
    points = Math.max(points, o.points + sum(fixed));
    cap = Math.max(cap, o.cap, ...fixed);
  }
  return {
    fixed: {},
    points,
    cap,
    from: ABILITY_ABVS.filter((a) => from.has(a)),
    ...(max != null && { max }),
  };
}
