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
 *   changes such an effect holds, with the keys and change types dnd5e's
 *   own compendium uses.
 *
 * REUSE NOTES
 *   - Pure. `itemEffect` wraps the changes in an effect document in
 *     Foundry 14's shape (decision 42): changes under `system.changes`, each
 *     with a `type` and a `phase`, as the reference compendia store them.
 *   - `type` is the change's kind: add, upgrade (raise to at least),
 *     override, multiply.
 */
import type { ItemBonuses, SpeedMode } from '../read/item-bonuses.ts';
import type { EffectData } from './activities.ts';
import { stableId } from './ids.ts';

export interface EffectChange {
  key: string;
  value: string;
  type: 'add' | 'upgrade' | 'override' | 'multiply';
}

const SPEEDS: SpeedMode[] = ['walk', 'burrow', 'climb', 'fly', 'swim'];
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** The changes an effect on the item makes to whoever carries it. */
export function itemEffectChanges(b: ItemBonuses): EffectChange[] {
  const out: EffectChange[] = [];
  const add = (key: string, value: string, type: EffectChange['type']) =>
    out.push({ key, value, type });
  if (b.ac != null) add('system.attributes.ac.bonus', signed(b.ac), 'add');
  if (b.save != null)
    add('system.bonuses.abilities.save', signed(b.save), 'add');
  if (b.check != null)
    add('system.bonuses.abilities.check', signed(b.check), 'add');
  if (b.spellAttack != null)
    for (const k of ['msak', 'rsak'])
      add(`system.bonuses.${k}.attack`, signed(b.spellAttack), 'add');
  if (b.spellDc != null)
    add('system.bonuses.spell.dc', signed(b.spellDc), 'add');
  for (const [a, v] of Object.entries(b.abilitySet))
    add(`system.abilities.${a}.value`, String(v), 'upgrade');
  for (const [a, v] of Object.entries(b.abilityAdd))
    add(`system.abilities.${a}.value`, String(v), 'add');
  for (const [list, key] of [
    [b.resist, 'dr'],
    [b.immune, 'di'],
    [b.vulnerable, 'dv'],
    [b.conditionImmune, 'ci'],
  ] as const)
    for (const v of list) add(`system.traits.${key}.value`, v, 'add');
  const speed = (m: string) => `system.attributes.movement.${m}`;
  for (const [m, v] of Object.entries(b.speedSet))
    add(speed(m), String(v), 'upgrade');
  for (const [m, v] of Object.entries(b.speedEqual))
    add(speed(m), `@attributes.movement.${v}`, 'upgrade');
  for (const [m, v] of Object.entries(b.speedAdd))
    for (const s of m === '*' ? SPEEDS : [m]) add(speed(s), signed(v!), 'add');
  for (const [m, v] of Object.entries(b.speedMultiply))
    for (const s of m === '*' ? SPEEDS : [m])
      add(speed(s), String(v), 'multiply');
  return out;
}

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
