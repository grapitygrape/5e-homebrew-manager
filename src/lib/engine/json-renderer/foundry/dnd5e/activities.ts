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

/** An activity spending `value` of its item's own uses; less than nothing
 * puts them back. */
export const spending = (a: ActivityData, value: number): ActivityData => ({
  ...a,
  consumption: {
    ...(a.consumption as object),
    targets: [
      { type: 'itemUses', target: '', value: String(value), scaling: {} },
    ],
  },
});

/** Whether an activity spends the item's own uses. */
export function spendsOwnUses(a: ActivityData): boolean {
  const targets = (a.consumption as { targets?: unknown[] } | undefined)
    ?.targets;
  return (Array.isArray(targets) ? targets : []).some((t) => {
    const x = (t ?? {}) as Record<string, unknown>;
    if (x.type !== 'itemUses' || x.target) return false;
    const v = String(x.value ?? '1').trim();
    return !v.startsWith('-') && v !== '0';
  });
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

/**
 * What a magic item's magic needs, on each activity that isn't what anyone
 * can do with the thing itself: that its bearer is attuned when it asks for
 * it and no antimagic holds (`requireMagic`), and that it has been
 * identified. dnd5e hides the activity until then; an item that asks for no
 * attunement stays usable.
 *
 * Left alone: a weapon's plain attack (the only one a weapon has counts as
 * that, extra damage or not), a tool's checks, putting uses back (reloading)
 * and what makes another item magic. A cast activity needs the magic
 * already. What's used up can be drunk before anyone knows what it is.
 * Its effects are marked magical, so an antimagic field stops them.
 *
 * Side data that says either way keeps its say. In place, and safe to run
 * again after side data is merged.
 */
export function guardMagic(data: {
  type: string;
  system: Record<string, unknown>;
  effects?: EffectData[];
}): void {
  const { properties } = data.system;
  if (!Array.isArray(properties) || !properties.includes('mgc')) return;
  (data.effects ?? []).forEach(markMagical);
  const acts = Object.values(
    (data.system.activities ?? {}) as Record<string, ActivityData>,
  );
  const extra = (a: ActivityData) =>
    !!(a.damage as { parts?: unknown[] } | undefined)?.parts?.length;
  const plain = acts.some((a) => a.type === 'attack' && !extra(a));
  for (const a of acts) {
    if (a.type === 'enchant') continue;
    if (data.type === 'weapon' && a.type === 'attack' && !(plain && extra(a)))
      continue;
    if (data.type === 'tool' && a.type === 'check') continue;
    if (putsBack(a)) continue;
    a.visibility = {
      ...(a.type !== 'cast' && { requireMagic: true }),
      ...(data.type !== 'consumable' && { requireIdentification: true }),
      ...(a.visibility as object | undefined),
    };
    if (!Object.keys(a.visibility as object).length) delete a.visibility;
  }
}

/** An effect an antimagic field stops, unless it says it isn't magic. An
 * enchantment is magic to dnd5e as it is. In place. */
export function markMagical(e: EffectData): void {
  if (e.type !== 'enchantment')
    e.system = { magical: true, ...(e.system as object) };
}

/** Whether an activity gives the item its own uses back. */
const putsBack = (a: ActivityData): boolean =>
  (
    ((a.consumption as { targets?: unknown[] } | undefined)?.targets ??
      []) as Record<string, unknown>[]
  ).some(
    (t) => t.type === 'itemUses' && !t.target && /^-/.test(String(t.value)),
  );
