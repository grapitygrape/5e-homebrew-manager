// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/activities.ts — dnd5e activities, effects and damage parts.
 *
 * INTENT
 *   Every Foundry item that does something (a spell, a monster's attack, a
 *   potion) does it through activities: attack, save, damage, heal, utility.
 *   These builders take the format-agnostic readings (rolls, saves, conditions)
 *   and give dnd5e's shapes, so each type's writer only says *which*
 *   activities an entry has. Shapes follow dnd5e 5.x/6.x (checked against the
 *   official 2024 compendia).
 *
 * REUSE NOTES
 *   - Pure. Ids are stable (ids.ts), keyed on the owning document's id.
 *   - Fields dnd5e fills with defaults are left out; the system adds them on
 *     create, which keeps exports small and survives minor schema changes.
 */
import type { Roll } from '../read/dice.ts';
import type { Scaling } from '../read/spell.ts';
import { stableId } from './ids.ts';

export type ActivityType =
  | 'attack'
  | 'save'
  | 'damage'
  | 'heal'
  | 'utility'
  | 'check'
  | 'cast'
  | 'enchant'
  // Only from a file's side data (`side-data.ts`).
  | 'forward'
  | 'summon'
  | 'teleport'
  | 'transform';

export interface DamagePart {
  /** Null, with the denomination, for a flat amount (a bonus alone):
   * one shape everywhere (2026-12-15). */
  number: number | null;
  denomination: number | null;
  bonus: string;
  types: string[];
  custom: { enabled: boolean; formula: string };
  scaling: { mode: '' | 'whole' | 'half'; number: number; formula: string };
}

export type ActivityData = Record<string, unknown> & {
  _id: string;
  type: ActivityType;
};
export type EffectData = Record<string, unknown> & { _id: string };

/** A roll as a dnd5e damage (or healing) part. */
export function damagePart(
  roll: Roll & { scaling?: Scaling | null },
): DamagePart {
  return {
    number: roll.die ? roll.number : null,
    denomination: roll.die || null,
    bonus: roll.bonus,
    types: roll.kind === 'healing' ? ['healing'] : roll.types,
    custom: { enabled: false, formula: '' },
    scaling: roll.scaling
      ? { mode: roll.scaling.mode, number: roll.scaling.number, formula: '' }
      : { mode: '', number: 1, formula: '' },
  };
}

export interface ActivityBase {
  /** The owning document's id: activity ids are derived from it. */
  ownerId: string;
  activation: { type: string; value: number | null; condition?: string };
  /** Spells: casting uses a slot; `scaling` lets it be cast higher. */
  spell?: { scaling: boolean };
}

/**
 * Base activity fields an activity type's own dnd5e schema deletes, so dnd5e
 * drops them (BaseCastActivityData, BaseForwardActivityData in dnd5e 6.1.2).
 */
export const ACTIVITY_REMOVED: Readonly<
  Partial<Record<ActivityType, readonly string[]>>
> = {
  cast: ['effects'],
  forward: ['duration', 'effects', 'range', 'target'],
};

/** The fields an activity of its type has. `n` numbers activities within one document. */
export function activity(
  type: ActivityType,
  n: number,
  base: ActivityBase,
): ActivityData {
  const a = template(type, n, base);
  for (const k of ACTIVITY_REMOVED[type] ?? []) delete a[k];
  return a;
}

function template(
  type: ActivityType,
  n: number,
  base: ActivityBase,
): ActivityData {
  return {
    _id: stableId(`${base.ownerId}:activity:${n}`),
    type,
    sort: n * 100000,
    activation: {
      type: base.activation.type,
      value: base.activation.value,
      ...(base.activation.condition && {
        condition: base.activation.condition,
      }),
      override: false,
    },
    consumption: {
      targets: [],
      scaling: { allowed: Boolean(base.spell?.scaling), max: '' },
      spellSlot: Boolean(base.spell),
    },
    description: { chatFlavor: '' },
    duration: { units: 'inst', concentration: false, override: false },
    effects: [],
    range: { override: false },
    target: {
      prompt: true,
      override: false,
      template: { contiguous: false, units: 'ft' },
      affects: { choice: false },
    },
    uses: { spent: 0, recovery: [] },
  };
}

export function attackActivity(
  n: number,
  base: ActivityBase,
  kind: 'melee' | 'ranged' | '',
  classification: 'spell' | 'weapon' | '',
  parts: DamagePart[],
): ActivityData {
  return {
    ...activity('attack', n, base),
    attack: {
      ability: '',
      bonus: '',
      critical: { threshold: null },
      flat: false,
      type: { value: kind, classification },
    },
    damage: { critical: { bonus: '' }, includeBase: true, parts },
  };
}

export function saveActivity(
  n: number,
  base: ActivityBase,
  abilities: string[],
  onSave: 'half' | 'none' | 'full',
  parts: DamagePart[],
  effectIds: string[],
): ActivityData {
  return {
    ...activity('save', n, base),
    damage: { onSave, parts },
    save: {
      ability: abilities,
      dc: { calculation: 'spellcasting', formula: '' },
    },
    effects: effectIds.map((_id) => ({ _id, onSave: false })),
  };
}

export function damageActivity(
  n: number,
  base: ActivityBase,
  parts: DamagePart[],
): ActivityData {
  return {
    ...activity('damage', n, base),
    damage: { critical: { allow: false, bonus: '' }, parts },
  };
}

export function healActivity(
  n: number,
  base: ActivityBase,
  part: DamagePart,
): ActivityData {
  return { ...activity('heal', n, base), healing: part };
}

export function utilityActivity(
  n: number,
  base: ActivityBase,
  effectIds: string[] = [],
): ActivityData {
  return {
    ...activity('utility', n, base),
    roll: { formula: '', name: '', prompt: false, visible: false },
    effects: effectIds.map((_id) => ({ _id })),
  };
}

/** An ability check against a DC: escaping a creature's grapple. */
export function escapeActivity(
  n: number,
  base: ActivityBase,
  dc: number,
): ActivityData {
  return {
    ...activity('check', n, {
      ...base,
      activation: { type: 'special', value: null },
    }),
    name: 'Escape Check',
    check: {
      ability: '',
      associated: ['acr', 'ath'],
      dc: { calculation: '', formula: String(dc) },
    },
  };
}

const capitalize = (s: string): string =>
  s.charAt(0).toUpperCase() + s.slice(1);

/**
 * An effect that applies a condition. Not transferred to the owner: an
 * activity applies it to its targets.
 */
export function conditionEffect(
  ownerId: string,
  condition: string,
  img?: string,
): EffectData {
  return {
    _id: stableId(`${ownerId}:effect:${condition}`),
    name: capitalize(condition),
    ...(img && { img }),
    // Foundry 14's shape (decision 42): changes under `system`.
    type: 'base',
    statuses: [condition],
    system: { changes: [] },
    transfer: false,
    disabled: false,
  };
}
