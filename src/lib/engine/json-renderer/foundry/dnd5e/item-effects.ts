// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-effects.ts — an item's bonuses as dnd5e
 * active-effect changes.
 *
 * INTENT
 *   dnd5e's magic items carry what they do for their wearer as an active
 *   effect that transfers to the actor: "+1 to AC and saving throws",
 *   "your Strength is 19", "resistance to fire", "a flying speed of 60
 *   feet". This maps an item's bonuses (`read/item-bonuses.ts`) to the
 *   changes such an effect holds, with dnd5e 6's keys
 *   (`system.rolls.attack.msak.bonus`, `system.attributes.movement.speeds.fly`)
 *   and the change types dnd5e's own compendium uses. Its compendium still
 *   stores the pre-6 keys (`system.bonuses.msak.attack`), which dnd5e
 *   renames only while applying them (`SHIM_FIELDS`, `side-data.ts`
 *   `shimKey`), so a sheet or another reader would show the old key.
 *
 * REUSE NOTES
 *   - Pure. `itemEffect` wraps the changes in an effect document in
 *     Foundry 14's shape (decision 42): changes under `system.changes`, each
 *     with a `type` and a `phase`, as the reference compendia store them.
 *   - `type` is the change's kind: add, upgrade (raise to at least),
 *     override, multiply.
 *   - Condition immunities use dnd5e's keys (`conditionKey`: 5etools'
 *     "disease" is `diseased`); one dnd5e lacks is noted, not written.
 */
import type { ItemBonuses, SpeedMode } from '../read/item-bonuses.ts';
import type { ItemLight } from '../read/item.ts';
import type { EffectData } from './activities.ts';
import { stableId } from './ids.ts';

export interface EffectChange {
  key: string;
  value: string;
  type: 'add' | 'upgrade' | 'override' | 'multiply';
  /** When it counts, as dnd5e's filter in JSON; always when left out. */
  conditions?: string;
}

const SPEEDS: SpeedMode[] = ['walk', 'burrow', 'climb', 'fly', 'swim'];

/** dnd5e's condition keys (CONFIG.DND5E.conditionTypes). */
const CONDITION_KEYS = new Set([
  'bleeding',
  'blinded',
  'burning',
  'charmed',
  'cursed',
  'dehydration',
  'deafened',
  'diseased',
  'exhaustion',
  'falling',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'malnutrition',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'silenced',
  'stunned',
  'suffocation',
  'surprised',
  'transformed',
  'unconscious',
]);

/** 5etools' names where dnd5e's key differs. */
const CONDITION_ALIAS: Record<string, string> = { disease: 'diseased' };

/**
 * A condition's dnd5e key ("disease" is `diseased`), or '' when dnd5e has
 * none.
 */
export function conditionKey(name: string): string {
  const n = name.toLowerCase().trim();
  const key = CONDITION_ALIAS[n] ?? n;
  return CONDITION_KEYS.has(key) ? key : '';
}
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** The changes an effect on the item makes to whoever carries it. */
export function itemEffectChanges(
  b: ItemBonuses,
  notes: string[] = [],
): EffectChange[] {
  const out: EffectChange[] = [];
  const add = (key: string, value: string, type: EffectChange['type']) =>
    out.push({ key, value, type });
  const bonus = (n: number | undefined, ...keys: string[]) => {
    if (n != null) for (const key of keys) add(key, signed(n), 'add');
  };
  bonus(b.ac, 'system.attributes.ac.bonus');
  bonus(b.save, 'system.rolls.ability.save.bonus');
  if (b.concentration)
    add(
      'system.attributes.concentration.roll.bonus',
      signed(b.concentration),
      'add',
    );
  if (b.proficiency)
    add('system.attributes.prof', signed(b.proficiency), 'add');
  bonus(b.check, 'system.rolls.ability.check.bonus');
  bonus(
    b.spellAttack,
    'system.rolls.attack.msak.bonus',
    'system.rolls.attack.rsak.bonus',
  );
  bonus(b.spellDc, 'system.bonuses.spell.dc');
  for (const [a, v] of Object.entries(b.abilitySet))
    add(`system.abilities.${a}.value`, String(v), 'upgrade');
  for (const [a, v] of Object.entries(b.abilityAdd))
    add(`system.abilities.${a}.value`, String(v), 'add');
  for (const [kind, key] of [
    ['resist', 'dr'],
    ['immune', 'di'],
    ['vulnerable', 'dv'],
  ] as const)
    for (const v of b[kind]) add(`system.traits.${key}.value`, v, 'add');
  for (const v of b.conditionImmune) {
    const k = conditionKey(v);
    if (k) add('system.traits.ci.value', k, 'add');
    else notes.push(`condition immunity "${v}" has no dnd5e key`);
  }
  const speed = (to: string, value: string, type: EffectChange['type']) =>
    add(`system.attributes.movement.speeds.${to}`, value, type);
  for (const [m, v] of Object.entries(b.speedSet))
    speed(m, String(v), 'upgrade');
  for (const [m, v] of Object.entries(b.speedEqual))
    speed(m, `@attributes.movement.${v}`, 'upgrade');
  // To every speed the bearer has: added to one they lack, it would give it.
  for (const [m, v] of Object.entries(b.speedAdd))
    if (m === '*') add('system.attributes.movement.bonus', signed(v!), 'add');
    else speed(m, signed(v!), 'add');
  for (const [m, v] of Object.entries(b.speedMultiply))
    for (const s of m === '*' ? SPEEDS : [m]) speed(s, String(v), 'multiply');
  return out;
}

/**
 * The light an item sheds, on its bearer's token (Foundry applies a change
 * whose key starts with `token.` to the actor's tokens), as an effect of its
 * own. Turned off: the record says how far it shines, not when. The furthest
 * of several lights wins; a cone is as wide as it's long.
 */
export const lightEffect = (
  ownerId: string,
  name: string,
  { bright, dim, cone }: ItemLight,
): EffectData => ({
  ...itemEffect(
    ownerId,
    `${name}: light`,
    (
      [
        ['bright', bright, 'upgrade'],
        ['dim', dim, 'upgrade'],
        ['angle', cone ? 53 : 0, 'override'],
      ] as const
    )
      .filter(([, feet]) => feet)
      .map(([key, feet, type]) => ({
        key: `token.light.${key}`,
        value: String(feet),
        type,
      })),
    true,
  ),
  _id: stableId(`${ownerId}:effect:light`),
  disabled: true,
});

/** Whether an effect only lights up its bearer's token or adds to its
 * bearer's attacks: beside what the text says is done, neither tells that any
 * of that is. */
export const isAsideEffect = (e: Record<string, unknown>): boolean => {
  const { changes } = (e.system ?? {}) as {
    changes?: { key?: unknown; type?: unknown }[];
  };
  return (
    !!changes?.length &&
    changes.every(
      (c) =>
        c.type === 'dnd5e.bonus' || String(c.key).startsWith('token.light.'),
    )
  );
};

/**
 * The effect that carries an item's changes: transferred to whoever carries
 * it, or (`transfer: false`) applied when the item is used up.
 */
export function itemEffect(
  ownerId: string,
  name: string,
  changes: EffectChange[],
  transfer: boolean,
): EffectData {
  return {
    _id: stableId(`${ownerId}:effect:bonuses`),
    name,
    type: 'base',
    system: {
      changes: changes.map((c) => ({
        ...c,
        phase: 'initial',
        priority: null,
      })),
    },
    transfer,
    disabled: false,
    statuses: [],
  };
}
