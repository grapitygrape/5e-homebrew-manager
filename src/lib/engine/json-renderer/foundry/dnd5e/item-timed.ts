// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-timed.ts — the effect a potion's button applies.
 *
 * INTENT
 *   "When you drink this potion, you gain Resistance to Fire damage for 1
 *   hour": without an effect the potion is used up and nothing happens. The
 *   benefit (`read/item-timed.ts`) becomes an effect with that duration, on
 *   the one button that uses the item up, so whoever drinks it gets it and
 *   it ends by itself.
 *
 * REUSE NOTES
 *   - Changes the activities it's given. Run it once they are final.
 *   - The button gets the duration too: dnd5e shows it on the chat card.
 */
import type { Entity } from '../entity.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import { readLasts, readTimed, type Timed } from '../read/item-timed.ts';
import type { ActivityData, EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import { itemEffect, itemEffectChanges, SKILLS } from './item-effects.ts';
import { effectDuration, spendsOwnUses } from './item-text.ts';
import type { TextReading } from './types.ts';

/** The effect that holds what it gives; undefined when dnd5e can't hold all
 * of it. */
function timedEffect(
  ownerId: string,
  name: string,
  { gives, lasts }: Timed,
): EffectData | undefined {
  if (!gives.advantage.skills.every((s) => SKILLS[s])) return undefined;
  const notes: string[] = [];
  const once = (list: string[]) => [...new Set(list)];
  const changes = itemEffectChanges(
    {
      ...readItemBonuses({ name: '', source: '' } as Entity),
      resist: once(gives.resist).filter((t) => !gives.immune.includes(t)),
      immune: once(gives.immune),
      conditionImmune: once(gives.conditionImmune),
      standing: gives,
    },
    notes,
  );
  if (!changes.length || notes.length) return undefined;
  return {
    ...itemEffect(ownerId, name, changes, false),
    _id: stableId(`${ownerId}:effect:timed`),
    duration: effectDuration(lasts),
  };
}

const setLasts = (a: ActivityData, { value, unit }: Timed['lasts']): void => {
  a.duration = {
    ...(a.duration as object),
    value: String(value),
    units: unit,
  };
};

/**
 * Gives the effect the record's own fields make ("Strength 21") the time the
 * text says it lasts. Without one, dnd5e takes the button's duration, and an
 * instant one never ends the effect.
 */
export function limitEffect(
  item: Entity,
  effect: EffectData,
  activities: Record<string, ActivityData>,
): TextReading | undefined {
  if (effect.transfer !== false || effect.duration) return undefined;
  const by = Object.values(activities).filter((a) =>
    ((a.effects as { _id?: string }[] | undefined) ?? []).some(
      (e) => e._id === effect._id,
    ),
  );
  if (by.length !== 1 || !['utility', 'heal'].includes(by[0].type))
    return undefined;
  const said = readLasts(item);
  if (!said) return undefined;
  effect.duration = effectDuration(said.lasts);
  setLasts(by[0], said.lasts);
  return {
    what: 'effect',
    effect: effect._id,
    field: 'duration',
    quote: said.quote,
  };
}

/** Puts what the text gives for a time on the button that uses the item up.
 * Nothing when it has no such button, or more than one. */
export function applyTimed(
  id: string,
  name: string,
  item: Entity,
  activities: Record<string, ActivityData>,
): { effect: EffectData; readings: TextReading[] } | undefined {
  const all = Object.values(activities);
  const using = all.filter((a) => spendsOwnUses(a));
  // A cast brings its spell's effects, a save's are for those who fail it.
  if (
    using.length !== 1 ||
    !['utility', 'heal'].includes(using[0].type) ||
    all.some((a) => a.type === 'cast')
  )
    return undefined;
  const timed = readTimed(item);
  const effect = timed && timedEffect(id, name, timed);
  if (!effect) return undefined;
  const [button] = using;
  button.effects = [
    ...((button.effects as unknown[] | undefined) ?? []),
    { _id: effect._id },
  ];
  setLasts(button, timed.lasts);
  return {
    effect,
    readings: timed.gives.quotes.map((quote) => ({
      what: 'effect',
      effect: effect._id,
      quote,
    })),
  };
}
