// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-regain.ts — a button that gives an item its charges
 * back when its text says something other than time does.
 *
 * As dnd5e's own compendia have them ("Restore Use"): a utility that spends
 * a negative number of the item's uses. dnd5e stops at the item's maximum.
 * The sentence goes on its chat card, since that is when to press it.
 */
import type { Entity } from '../entity.ts';
import { readRegains, startsEmpty } from '../read/item-regain.ts';
import { utilityActivity, type ActivityData } from './activities.ts';
import { spending } from './item-text.ts';
import type { TextReading } from './types.ts';

interface Uses {
  max?: string;
  spent?: number;
  recovery?: { period?: string; type?: string }[];
}

/** Whether something already gives them back. */
const givesBack = (a: ActivityData): boolean =>
  (
    (a.consumption as { targets?: { type: string; value: string }[] })
      .targets ?? []
  ).some((t) => t.type === 'itemUses' && /^\s*-/.test(String(t.value)));

/**
 * The buttons, and the uses as they then start. Nothing when the item has no
 * uses, or they come back by themselves and nothing adds to them.
 */
export function regainButtons(
  id: string,
  item: Entity,
  uses: Uses | undefined,
  activities: Record<string, ActivityData>,
): { activities: ActivityData[]; spent?: number; readings: TextReading[] } {
  const none = { activities: [], readings: [] };
  const all = Object.values(activities);
  if (!uses?.max || uses.max === '0' || all.some(givesBack)) return none;
  const timed = (uses.recovery ?? []).some((r) => r.type !== 'loseAll');
  const found = readRegains(item).filter((r) => r.gains || !timed);
  const made = found.map((r, i) => {
    const a = spending(
      utilityActivity(all.length + i, {
        ownerId: `${id}:regain`,
        activation: { type: '', value: null },
      }),
      1,
    );
    a.name =
      (r.gains ? 'Gain Charge' : 'Regain Charge') +
      (r.amount === '1' ? '' : 's') +
      (found.filter((o) => o.gains === r.gains).length > 1
        ? ` (${r.amount === 'all' ? 'All' : r.amount})`
        : '');
    const { targets, ...rest } = a.consumption as { targets: object[] };
    a.consumption = {
      ...rest,
      targets: targets.map((t) => ({
        ...t,
        value:
          r.amount === 'all'
            ? '-@item.uses.spent'
            : /\D/.test(r.amount)
              ? `-(${r.amount})`
              : `-${r.amount}`,
      })),
    };
    a.description = {
      ...(a.description as object),
      chatFlavor:
        r.quote.length > 250 ? `${r.quote.slice(0, 247)}...` : r.quote,
    };
    return a;
  });
  const max = Number(uses.max);
  return {
    activities: made,
    ...(max > 0 && startsEmpty(item, found) && !timed && { spent: max }),
    readings: made.map((a, i) => ({
      what: 'use',
      activity: a._id,
      quote: found[i].quote,
    })),
  };
}
