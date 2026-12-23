// Generated copy, edits will be replaced.
/**
 * src/foundry/read/dice.ts — damage and healing rolls in printed text.
 *
 * INTENT
 *   "takes {@damage 8d6} fire damage", "4d6 fire damage plus 4d6 radiant
 *   damage", "regains a number of hit points equal to {@dice 2d8} + your
 *   spellcasting ability modifier": the rolls an entity makes, as data any
 *   export format can use. One roll is one formula with its damage types.
 *
 * REUSE NOTES
 *   - Pure, format-agnostic. A format's writer turns a `Roll` into its own
 *     shape (a dnd5e damage part, a Roll20 template field, …).
 *   - Types are lowercase 5e damage types. "fire or cold" gives both, which is
 *     how a choice of type is written in Foundry too.
 */

export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export interface Dice {
  number: number;
  die: number;
  /** A flat bonus, or a formula such as "@mod" or "2 + @prof" (a roll
   * adding "PB"). Empty when none. */
  bonus: string;
  /**
   * The roll also adds the summoning spell's level ("1d8 + 3 +
   * summonSpellLevel"). It's left out of the roll: dnd5e adds it through the
   * summoning spell's summon activity (its damage or healing bonus,
   * "@item.level"), as its own summoned creatures and 5etools' side data do.
   */
  summonLevel?: true;
}

export interface Roll extends Dice {
  kind: 'damage' | 'healing';
  types: DamageType[];
}

/** A leading "+" ("{@damage + 1d6}") is a slip, read as the roll. */
const DICE = /^\s*(?:\+\s*)?(\d+)\s*d\s*(\d+)\s*(?:([+-])\s*(\d+))?\s*$/i;

/** "+ summonSpellLevel" ending a roll: the summoning spell's level. */
const SUMMON_LEVEL = /\s*\+\s*summonSpellLevel\s*$/;
/** "+ PB" ending a roll: the creature's proficiency bonus ("@prof"). */
const PROF = /\s*\+\s*PB\s*$/;

/**
 * "2d8 + 5" → { number: 2, die: 8, bonus: "5" }; null when it isn't one die
 * term with an optional flat bonus. A roll ending "+ summonSpellLevel" is read
 * without it and marked `summonLevel`; a die count that depends on the level
 * ("(summonSpellLevel - 4)d4") still isn't read. A roll ending "+ PB" adds
 * "@prof" ("1d8 + 2 + PB" → bonus "2 + @prof").
 */
export function parseDice(formula: string): Dice | null {
  let plain = formula.replace(/−|–/g, '-');
  const prof = PROF.test(plain);
  if (prof) plain = plain.replace(PROF, '');
  const summonLevel = SUMMON_LEVEL.test(plain);
  const m = DICE.exec(summonLevel ? plain.replace(SUMMON_LEVEL, '') : plain);
  if (!m) return null;
  const flat = m[4] ? (m[3] === '-' ? `-${m[4]}` : m[4]) : '';
  const bonus = prof ? (flat ? `${flat} + @prof` : '@prof') : flat;
  return {
    number: Number(m[1]),
    die: Number(m[2]),
    bonus,
    ...(summonLevel && { summonLevel: true as const }),
  };
}

const TYPE_RX = DAMAGE_TYPES.join('|');
/** A dice tag or bare dice, then its damage type(s): "{@damage 8d6} fire damage", "2d6 cold or fire damage". */
const DAMAGE_RX = new RegExp(
  String.raw`(?:\{@(?:damage|dice) ([^}|]+)[^}]*\}|\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b)\)?\s+((?:(?:${TYPE_RX})(?:,\s*|,?\s+or\s+|\s+and\s+)?)+)\s*damage`,
  'gi',
);
const HEAL_RX =
  /regains?\b[^.]{0,80}?(?:\{@(?:dice|damage) ([^}|]+)[^}]*\}|\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b)(\s*\+\s*your spellcasting ability modifier)?/i;

/** Every damage roll printed in a sentence, in order. */
export function damageRolls(sentence: string): Roll[] {
  const out: Roll[] = [];
  for (const m of sentence.matchAll(DAMAGE_RX)) {
    const dice = parseDice(m[1] ?? m[2] ?? '');
    if (!dice) continue;
    const types = [
      ...m[3].toLowerCase().matchAll(new RegExp(TYPE_RX, 'g')),
    ].map((t) => t[0] as DamageType);
    out.push({ ...dice, kind: 'damage', types: [...new Set(types)] });
  }
  return out;
}

/** The healing roll in a sentence ("regains … {@dice 2d8} + your spellcasting ability modifier"), or null. */
export function healingRoll(sentence: string): Roll | null {
  const m = HEAL_RX.exec(sentence);
  if (!m) return null;
  const dice = parseDice(m[1] ?? m[2] ?? '');
  if (!dice) return null;
  const tail =
    m[3] ??
    (/\{@(?:dice|damage) [^}]*\+\s*(?:your )?spellcasting/i.test(m[0])
      ? 'mod'
      : '');
  return {
    ...dice,
    bonus: tail ? '@mod' : dice.bonus,
    kind: 'healing',
    types: [],
  };
}

/**
 * A roll made once, for a number an item starts with ("contains 1d6 + 3
 * beads"): the same `seed` always gives the same result, so exporting a
 * record again never changes what a table is using (2026-12-22,
 * decision 102). At least 1.
 */
export function rollOnce(dice: Dice, seed: string): number {
  let total = Number(dice.bonus) || 0;
  for (let i = 0; i < dice.number; i++) {
    // FNV-1a, then its bits mixed so near-alike seeds roll apart.
    let h = 0x811c9dc5;
    for (const c of `${seed}:${i}`)
      h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h ^= h >>> 16;
    total += ((h >>> 0) % dice.die) + 1;
  }
  return Math.max(1, total);
}
