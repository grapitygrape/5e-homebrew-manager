// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/advancement.ts — dnd5e advancement entries.
 *
 * INTENT
 *   dnd5e levels a character through an item's `system.advancement`: hit
 *   points, granted feature items, proficiencies, ability score improvements,
 *   the subclass pick, and the numbers a class table tracks (ScaleValue,
 *   read in formulas as `@scale.<item>.<identifier>`). These build each entry
 *   in the shape dnd5e 6.x stores, the way the system's own compendia write
 *   them.
 *
 * IDS
 *   An advancement's `_id` comes from its owner's id and what it's for
 *   (`advId(owner, "grant", 3)`), so a second export keeps the same ids and a
 *   character that already advanced keeps its choices.
 *
 * REUSE NOTES
 *   - Pure. `system.advancement` is a map keyed by `_id`; `advancementMap()`
 *     makes one from a list.
 */
import type { AbilityImprovementReading } from '../read/ability.ts';
import type { ScaleReading } from '../read/class.ts';
import { stableId } from './ids.ts';
import type { TraitConfig } from './traits.ts';

export type AdvancementData = Record<string, unknown> & {
  _id: string;
  type: string;
};

/** An advancement's stable id: its owner, what it's for, and its level. */
export const advId = (ownerId: string, purpose: string, level?: number) =>
  stableId(`${ownerId}:adv:${purpose}:${level ?? ''}`);

const base = (
  _id: string,
  type: string,
  configuration: Record<string, unknown>,
  value: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): AdvancementData => ({
  _id,
  type,
  configuration,
  value,
  ...extra,
  hint: '',
  flags: {},
});

export const hitPoints = (ownerId: string): AdvancementData =>
  base(advId(ownerId, 'hp'), 'HitPoints', {}, {});

/** Items a level grants; an optional one is the player's to take or leave.
 * `purpose` keeps two grants at one level apart (its id). */
export function itemGrant(
  ownerId: string,
  level: number,
  items: { uuid: string; optional?: boolean }[],
  name = '',
  purpose = 'grant',
): AdvancementData {
  return base(
    advId(ownerId, purpose, level),
    'ItemGrant',
    {
      items: items.map((i) => ({
        uuid: i.uuid,
        optional: !!i.optional,
        sort: 0,
      })),
      optional: false,
      spell: null,
      sorting: 'm',
    },
    {},
    { level, name },
  );
}

export function trait(
  ownerId: string,
  purpose: string,
  level: number,
  name: string,
  config: TraitConfig,
  classRestriction?: 'primary' | 'secondary',
): AdvancementData {
  return base(
    advId(ownerId, `trait:${purpose}`, level),
    'Trait',
    {
      mode: 'default',
      allowReplacements: false,
      grants: config.grants,
      choices: config.choices,
    },
    { chosen: [] },
    { level, name, ...(classRestriction && { classRestriction }) },
  );
}

const NO_FIXED = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

export function abilityScoreImprovement(
  ownerId: string,
  level: number,
  name = '',
): AdvancementData {
  return base(
    advId(ownerId, 'asi', level),
    'AbilityScoreImprovement',
    {
      points: 2,
      fixed: { ...NO_FIXED },
      cap: 2,
      locked: [],
      recommendation: null,
    },
    { type: 'asi' },
    { level, name },
  );
}

/**
 * A feat's, background's or species' ability score increases: the abilities
 * outside its choice are locked, and its maximum (an epic boon's 30) is kept.
 */
export function abilityImprovement(
  ownerId: string,
  a: AbilityImprovementReading,
  name = '',
): AdvancementData {
  const keys = Object.keys(NO_FIXED) as (keyof typeof NO_FIXED)[];
  return base(
    advId(ownerId, 'asi', 0),
    'AbilityScoreImprovement',
    {
      points: a.points,
      cap: a.cap,
      fixed: Object.fromEntries(keys.map((k) => [k, a.fixed[k] ?? 0])),
      // A choice from every ability locks none.
      locked: a.from.length
        ? keys.filter((k) => !a.from.includes(k) && !a.fixed[k])
        : [],
      recommendation: null,
      ...(a.max != null && { max: a.max }),
    },
    {},
    { level: 0, name },
  );
}

/**
 * A choice of items from a pool: a species' lineage ("Choose Lineage"),
 * restricted to feats of one type and subtype.
 */
export function itemChoice(
  ownerId: string,
  name: string,
  uuids: string[],
  restriction: { type: string; subtype: string },
): AdvancementData {
  return base(
    advId(ownerId, 'choice', 0),
    'ItemChoice',
    {
      allowDrops: true,
      choices: { '0': { count: 1, replacement: false } },
      pool: uuids.map((uuid) => ({ uuid })),
      restriction: { list: [], ...restriction },
      sorting: 'a',
      spell: null,
      type: 'feat',
    },
    { added: {}, replaced: {} },
    { level: 0, name },
  );
}

/**
 * A choice that grows with class level (invocations, a fighting style, "one
 * of the following" options): `counts` says how many more are chosen at
 * each level. With `replaceable`, every later level up to 20 lets the
 * player swap one, as dnd5e's 2024 compendium writes it.
 */
export function itemChoiceByLevel(
  ownerId: string,
  purpose: string,
  name: string,
  opts: {
    counts: Record<number, number>;
    uuids: string[];
    restriction: { type: string; subtype: string };
    replaceable?: boolean;
    /** Only the pool can be chosen (no dropping other items in). */
    fixed?: boolean;
  },
): AdvancementData {
  const levels = Object.keys(opts.counts).map(Number);
  const first = Math.min(...levels);
  const choices: Record<
    string,
    { count: number | null; replacement: boolean }
  > = {};
  for (let l = first; l <= 20; l++) {
    const count = opts.counts[l] ?? null;
    if (count || (opts.replaceable && l > first))
      choices[String(l)] = {
        count,
        replacement: !!opts.replaceable && l > first,
      };
  }
  return base(
    advId(ownerId, `choice:${purpose}`),
    'ItemChoice',
    {
      allowDrops: !opts.fixed,
      choices,
      pool: opts.uuids.map((uuid) => ({ uuid })),
      restriction: { list: [], ...opts.restriction },
      sorting: 'a',
      spell: null,
      type: 'feat',
    },
    { added: {}, replaced: {} },
    { name },
  );
}

export function subclass(
  ownerId: string,
  level: number,
  name = '',
): AdvancementData {
  return base(
    advId(ownerId, 'subclass', level),
    'Subclass',
    {},
    { document: null, uuid: null },
    { level, name },
  );
}

/** A class table column as a ScaleValue: `@scale.<item>.<identifier>`. */
export function scaleValue(ownerId: string, s: ScaleReading): AdvancementData {
  const scale = Object.fromEntries(
    Object.entries(s.values).map(([lvl, v]) => [
      lvl,
      typeof v === 'object'
        ? { number: v.number, faces: v.faces, modifiers: [] }
        : { value: v },
    ]),
  );
  return base(
    advId(ownerId, `scale:${s.identifier}`),
    'ScaleValue',
    {
      identifier: s.identifier,
      type: s.kind,
      distance: { units: s.kind === 'distance' ? 'ft' : '' },
      scale,
    },
    {},
    { name: s.label },
  );
}

/**
 * Changes to items the character already has: each change's enchantment
 * (an effect on the owner, by its `_id`) is copied onto every item with one
 * of its identifiers ("feat:breath-weapon"), as dnd5e's 2024 dragon
 * ancestors change Breath Weapon's damage type.
 */
export function modifyItem(
  ownerId: string,
  changes: { effectId: string; identifiers: string[] }[],
  level = 0,
): AdvancementData {
  return base(
    advId(ownerId, 'modify', level),
    'ModifyItem',
    {
      changes: changes.map((c) => ({
        _id: c.effectId,
        identifiers: c.identifiers,
      })),
    },
    { modified: [] },
    { level, name: '' },
  );
}

/** A list of advancements as dnd5e stores them: keyed by `_id`. */
export const advancementMap = (
  list: AdvancementData[],
): Record<string, AdvancementData> =>
  Object.fromEntries(list.map((a) => [a._id, a]));
