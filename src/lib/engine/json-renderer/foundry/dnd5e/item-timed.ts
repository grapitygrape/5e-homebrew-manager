// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-timed.ts — the effect an item's button applies for a
 * time.
 *
 * INTENT
 *   "When you drink this potion, you gain Resistance to Fire damage for 1
 *   hour": without an effect the potion is used up and nothing happens. The
 *   benefit (`read/item-timed.ts`) becomes an effect with that duration, on
 *   the one button that uses the item up, so whoever drinks it gets it and
 *   it ends by itself. The same for an item that isn't used up and can "gain
 *   a flying speed of 30 feet for 10 minutes" (`applyUseTimed`).
 *
 * REUSE NOTES
 *   - Changes the activities it's given. Run it once they are final.
 *   - The button gets the duration too: dnd5e shows it on the chat card.
 */
import type { Entity } from '../entity.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import {
  readLasts,
  readTimed,
  readUseTimed,
  type Timed,
} from '../read/item-timed.ts';
import { sentences, strings, untag } from '../read/text.ts';
import type { ActivityData, EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import {
  itemEffect,
  itemEffectChanges,
  limitedNoteGone,
  SKILLS,
} from './item-effects.ts';
import { effectDuration, spendsOwnUses, textOnlyNotes } from './item-text.ts';
import type { TextReading } from './types.ts';

/** The effect that holds what it gives; undefined when dnd5e can't hold all
 * of it. */
function timedEffect(
  ownerId: string,
  name: string,
  { gives, lasts, bonuses }: Timed,
  key = 'timed',
): EffectData | undefined {
  if (!gives.advantage.skills.every((s) => SKILLS[s])) return undefined;
  const notes: string[] = [];
  const once = (list: string[]) => [...new Set(list)];
  const changes = itemEffectChanges(
    {
      ...readItemBonuses({ name: '', source: '' } as Entity),
      ...bonuses,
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
    _id: stableId(`${ownerId}:effect:${key}`),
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

type Change = { key: string; value: unknown };
const changesOf = (e: EffectData): Change[] =>
  (e.system as { changes?: Change[] } | undefined)?.changes ?? [];

const NAMES: Record<string, string> = {
  fly: 'fly(?:ing)? speed',
  swim: 'swim(?:ming)? speed',
  climb: 'climb(?:ing)? speed',
  burrow: 'burrow(?:ing)? speed',
  walk: 'speed',
  bonus: 'speed',
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** Whether the text gives what a change does anywhere but in `quotes`; not
 * where it says who already has it, or loses it. */
function givenElsewhere(item: Entity, c: Change, quotes: string[]): boolean {
  const word = /\.traits\./.test(c.key)
    ? String(c.value)
    : c.key
        .split('.')
        .map((k) => NAMES[k])
        .find(Boolean);
  if (!word) return true;
  const rx = new RegExp(`\\b${word}\\b`, 'i');
  return strings(item.entries ?? [])
    .flatMap((s) => sentences(untag(s)))
    .some(
      (s) =>
        rx.test(s) && !quotes.includes(s) && !/\balready\b|\blose\b/i.test(s),
    );
}

/**
 * Puts what an item's text gives for a time on the button built from the
 * same words. The record's own field for it ("flying speed 30") made an
 * effect that is always there, or one turned off with a note: the button's
 * takes its place. Changes `activities`, and gives back the effects, notes
 * and readings as they now are.
 */
export function applyUseTimed(
  id: string,
  name: string,
  item: Entity,
  activities: Record<string, ActivityData>,
  now: { effects: EffectData[]; notes: string[]; uses: TextReading[] },
): { effects: EffectData[]; notes: string[]; readings: TextReading[] } {
  let { effects, notes } = now;
  const readings: TextReading[] = [];
  for (const { what, activity, quote } of now.uses) {
    const button = activity ? activities[activity] : undefined;
    if (what !== 'use' || button?.type !== 'utility' || !quote) continue;
    if ((button.effects as unknown[] | undefined)?.length) continue;
    const timed = readUseTimed(item, quote);
    const effect = timed && timedEffect(id, name, timed, `timed:${activity}`);
    if (!effect) continue;
    const { quotes } = timed.gives;
    const same = (c: Change) =>
      changesOf(effect).some(
        (t) => t.key === c.key && String(t.value) === String(c.value),
      );
    effects = effects.flatMap((e) => {
      if (!e.transfer) return [e];
      const kept = changesOf(e).filter(
        (c) => !same(c) || (!e.disabled && givenElsewhere(item, c, quotes)),
      );
      if (kept.length === changesOf(e).length) return [e];
      return kept.length
        ? [{ ...e, system: { ...(e.system as object), changes: kept } }]
        : [];
    });
    notes = notes.filter((n) => !limitedNoteGone(n, effects));
    effects = [...effects, effect];
    button.effects = [{ _id: effect._id }];
    setLasts(button, timed.lasts);
    notes = [...notes, ...textOnlyNotes(timed.more)];
    for (const said of quotes)
      readings.push({ what: 'effect', effect: effect._id, quote: said });
  }
  return { effects, notes, readings };
}
