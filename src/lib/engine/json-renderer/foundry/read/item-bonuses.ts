// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-bonuses.ts — what an item does for whoever carries
 * it: bonuses to AC, saves and spells, ability scores it sets or raises,
 * damage and conditions it protects against, speeds it grants.
 *
 * INTENT
 *   5etools keeps these as fields (`bonusAc`, `ability`, `resist`,
 *   `modifySpeed`…) beside the text that describes them. This reads them
 *   into one shape, so a writer (dnd5e's active effects, say) maps each to
 *   its own keys. Senses, languages and advantage have no field, and a
 *   creator may leave the others out, so the rules' set phrase for a lasting
 *   benefit is read too (`read/item-standing.ts`).
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - Armor's and a weapon's own bonus (`bonusAc` on armor or a shield,
 *     `bonusWeapon`) is the item's magic bonus, read by `read/item.ts`, not
 *     a bonus to its wearer; this leaves them out.
 *   - A bonus the text limits is in `limits` too, a resistance, immunity or
 *     speed in `grantLimits` (`bonus-limit.ts`): a writer must not write it
 *     as one that always counts.
 *   - A damage type in both `resist` and `immune` is only a resistance: a
 *     lasting immunity would make the resistance pointless, so it comes for
 *     a time or at a later stage ("a Magic action to give yourself
 *     Immunity … for 10 minutes").
 *   - A choice ("resistance to one damage type of your choice") isn't a
 *     fixed bonus: it goes to `notes`.
 */
import type { Entity } from '../entity.ts';
import {
  bonusLimit,
  grantLimit,
  oneOfTypes,
  type BonusKind,
  type BonusLimit,
  type GrantKind,
} from './bonus-limit.ts';
import { emptyBonuses, readStanding, type Standing } from './item-standing.ts';
import { sentences, strings, untag } from './text.ts';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type SpeedMode = 'walk' | 'burrow' | 'climb' | 'fly' | 'swim';

export interface ItemBonuses {
  /**
   * The bonuses apply when the item is used up (a potion drunk), not while
   * it's carried.
   */
  used: boolean;
  /** Added to Armor Class (not armor's or a shield's own bonus). */
  ac?: number;
  save?: number;
  /** Added to the hit point maximum: so many, or so many for each level. */
  hitPoints?: { more?: number; perLevel?: number };
  /** Added to the checks of a skill (by name) or an ability. */
  checks?: {
    skills: Record<string, number>;
    abilities: Partial<Record<Ability, number>>;
  };
  check?: number;
  /** Added to the saves that keep concentration. */
  concentration?: number;
  /** Added to the proficiency bonus itself. */
  proficiency?: number;
  spellAttack?: number;
  spellDc?: number;
  /** The bonuses above that the text ties to something ("against ranged
   * attacks", "if you are wearing no armor"). */
  limits: Partial<Record<BonusKind, BonusLimit>>;
  /** What the text ties a resistance, immunity or speed to, by its field
   * and which one ("resist:fire", "speed:fly"). */
  grantLimits: Partial<Record<`${GrantKind}:${string}`, BonusLimit>>;
  /** A score the item sets, unless the wearer's is already higher. */
  abilitySet: Partial<Record<Ability, number>>;
  /** A score the item adds to. */
  abilityAdd: Partial<Record<Ability, number>>;
  resist: string[];
  immune: string[];
  vulnerable: string[];
  conditionImmune: string[];
  /** Senses, advantage and languages its text gives; its `quotes` also cover
   * a resistance or immunity above that no field states. Null when the
   * text gives nothing. */
  standing: Standing | null;
  /** Speeds it grants: a number of feet, or the same as another speed. */
  speedSet: Partial<Record<SpeedMode, number>>;
  speedEqual: Partial<Record<SpeedMode, SpeedMode>>;
  /** It can hover while it flies: only its text says so. */
  hover?: true;
  /** Added to each speed named ('*' for every speed). */
  speedAdd: Partial<Record<SpeedMode | '*', number>>;
  speedMultiply: Partial<Record<SpeedMode | '*', number>>;
  notes: string[];
}

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** "+1", "-2", 3 → a number; anything else → undefined. */
function bonus(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim())) return Number(v);
  return undefined;
}

/** A damage or condition list: its plain names, and a note for each choice. */
function names(v: unknown, what: string, notes: string[]): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x === 'string') out.push(x.toLowerCase());
    else if (x && typeof x === 'object' && 'choose' in x)
      notes.push(`${what}: a choice, which needs the user to pick`);
    else notes.push(`${what}: an entry that isn't a plain name`);
  }
  return out;
}

const ARMOR = /^(LA|MA|HA|S)(\||$)/;

/** "you gain a flying speed … and can hover", "a Fly Speed of 60 feet (hover)". */
const HOVERS =
  /\bfly(?:ing)? speed\b.*(?:\bcan (?:also )?hover\b|\bability to hover\b|\(hover\))/i;

/** The fields that state what an item protects against. */
const DEFENSES = ['resist', 'immune', 'vulnerable', 'conditionImmune'];

const BONUSES: BonusKind[] = ['ac', 'save', 'check', 'spellAttack', 'spellDc'];

export function readItemBonuses(rec: Entity): ItemBonuses {
  const notes: string[] = [];
  const armor = ARMOR.test(String(rec.type ?? ''));
  const out: ItemBonuses = {
    used:
      /^P(\||$)/.test(String(rec.type ?? '')) ||
      (Array.isArray(rec.miscTags) && rec.miscTags.includes('CNS')),
    ...(!armor && bonus(rec.bonusAc) != null && { ac: bonus(rec.bonusAc) }),
    ...(bonus(rec.bonusSavingThrow) != null && {
      save: bonus(rec.bonusSavingThrow),
    }),
    ...(bonus(rec.bonusAbilityCheck) != null && {
      check: bonus(rec.bonusAbilityCheck),
    }),
    ...(bonus(rec.bonusSpellAttack) != null && {
      spellAttack: bonus(rec.bonusSpellAttack),
    }),
    ...(bonus(rec.bonusSpellSaveDc) != null && {
      spellDc: bonus(rec.bonusSpellSaveDc),
    }),
    ...(bonus(rec.bonusSavingThrowConcentration) != null && {
      concentration: bonus(rec.bonusSavingThrowConcentration),
    }),
    ...(bonus(rec.bonusProficiencyBonus) != null && {
      proficiency: bonus(rec.bonusProficiencyBonus),
    }),
    limits: {},
    grantLimits: {},
    abilitySet: {},
    abilityAdd: {},
    resist: names(rec.resist, 'resistance', notes),
    immune: names(rec.immune, 'immunity', notes),
    vulnerable: names(rec.vulnerable, 'vulnerability', notes),
    conditionImmune: names(rec.conditionImmune, 'condition immunity', notes),
    standing: null,
    speedSet: {},
    speedEqual: {},
    speedAdd: {},
    speedMultiply: {},
    notes,
  };
  for (const k of BONUSES) {
    const limit = out[k] ? bonusLimit(rec, k, out[k]) : null;
    if (limit) out.limits[k] = limit;
  }
  out.immune = out.immune.filter((t) => !out.resist.includes(t));
  for (const [kind, what] of [
    ['resist', 'resistance'],
    ['immune', 'immunity'],
    ['vulnerable', 'vulnerability'],
  ] as const)
    if (oneOfTypes(rec, kind, out[kind])) {
      notes.push(`${what}: a choice, which needs the user to pick`);
      out[kind] = [];
    }
  if (!out.used) {
    // The fields know better than the text; without any, the text is all.
    const defenses = DEFENSES.every((k) => rec[k] == null);
    const given = emptyBonuses();
    const variant = (rec.inherits ?? {}) as Record<string, unknown>;
    const said = readStanding(rec, {
      defenses,
      given,
      // Armor's own bonus is its magic bonus, a variant of armor's too.
      wants: (field) =>
        rec[field] == null &&
        variant[field] == null &&
        !(field === 'bonusAc' && (armor || rec.inherits)),
    });
    if (defenses)
      for (const k of ['resist', 'immune', 'conditionImmune'] as const)
        out[k] = [...new Set(said[k])];
    for (const k of ['speedSet', 'speedEqual', 'speedAdd'] as const)
      Object.assign(out[k], given[k]);
    Object.assign(out.abilitySet, given.abilitySet);
    if (out.save == null) Object.assign(out.limits, given.limits);
    out.ac ??= given.ac;
    out.save ??= given.save;
    if (given.hitPoints) out.hitPoints = given.hitPoints;
    if (given.checks) out.checks = given.checks;
    if (said.quotes.length) out.standing = said;
  }
  if (rec.bonusSpellDamage != null)
    notes.push("a bonus to spell damage isn't exported yet");

  const ab = rec.ability as Record<string, unknown> | undefined;
  if (ab && typeof ab === 'object') {
    const stat = (ab.static ?? {}) as Record<string, unknown>;
    for (const a of ABILITIES) {
      if (typeof stat[a] === 'number') out.abilitySet[a] = stat[a] as number;
      if (typeof ab[a] === 'number') out.abilityAdd[a] = ab[a] as number;
    }
    // "…increases by 2, as does your maximum for that score" (2014), "…to a
    // maximum of 30" (2024): a lasting change made once (a manual read),
    // not a bonus while carried.
    const text = untag(strings(rec.entries ?? []).join(' '));
    if (
      Object.keys(out.abilityAdd).length &&
      /as does your maximum for that score|to a maximum of 30\b/i.test(text)
    ) {
      out.abilityAdd = {};
      notes.push('ability scores: a lasting increase, made once by hand');
    }
    if (ab.choose)
      notes.push('ability scores: a choice, which needs the user to pick');
  }

  const sp = rec.modifySpeed as
    Record<string, Record<string, unknown>> | undefined;
  if (sp && typeof sp === 'object') {
    for (const [mode, v] of Object.entries(sp.static ?? {}))
      if (typeof v === 'number') out.speedSet[mode as SpeedMode] = v;
    for (const [mode, v] of Object.entries(sp.equal ?? {}))
      if (typeof v === 'string')
        out.speedEqual[mode as SpeedMode] = v as SpeedMode;
    for (const [mode, v] of Object.entries(sp.bonus ?? {}))
      if (typeof v === 'number') out.speedAdd[mode as SpeedMode] = v;
    for (const [mode, v] of Object.entries(sp.multiply ?? {}))
      if (typeof v === 'number') out.speedMultiply[mode as SpeedMode] = v;
  }
  if (out.speedSet.fly || out.speedEqual.fly) {
    const text = strings(rec.entries ?? []).flatMap((s) => sentences(untag(s)));
    if (text.some((s) => HOVERS.test(s))) out.hover = true;
  }
  const speeds = [
    out.speedSet,
    out.speedEqual,
    out.speedAdd,
    out.speedMultiply,
  ].flatMap((o) => Object.keys(o));
  for (const [kind, given] of [
    ['resist', out.resist],
    ['immune', out.immune],
    ['vulnerable', out.vulnerable],
    ['conditionImmune', out.conditionImmune],
    ['speed', speeds],
  ] as const)
    for (const what of given) {
      const limit = grantLimit(rec, kind, what);
      if (limit) out.grantLimits[`${kind}:${what}`] = limit;
    }
  return out;
}
