// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-light.ts — the button that lights an item.
 *
 * INTENT
 *   A lantern sheds light only once someone lights it. Its light is an effect
 *   (`lightEffect`), turned off; without a button the player has to find it
 *   among the item's effects and turn it on by hand. This gives the item a
 *   "Light" button that applies it, or puts it on the button a file's own
 *   side data has for that (2026-12-22).
 *
 * REUSE NOTES
 *   - Changes the document it's given. Run it once its activities are final:
 *     by `item.ts`, or by `side-data.ts` after the file's own replaced ours.
 *   - A light nobody lights ("in freezing temperatures") stays an effect to
 *     turn on.
 */
import type { ItemReading } from '../read/item.ts';
import { utilityActivity, type ActivityData } from './activities.ts';
import { stableId } from './ids.ts';

/** What someone does, or has done, for it to shine. */
export const LIT =
  /\b(?:lit|glow(?:s|ing)?|during this time|remains|unfurled|speaks?|wave)\b/i;

interface Doc {
  _id: string;
  name: string;
  type: string;
  system: Record<string, unknown>;
  effects: { _id: string; [k: string]: unknown }[];
}

/** Whether the item now has a button for its light. */
export function lightButton(
  d: Doc,
  r: Pick<ItemReading, 'light' | 'burns' | 'burnsOil'>,
): boolean {
  const light = d.effects.find(
    (e) => e._id === stableId(`${d._id}:effect:light`),
  );
  if (!r.light || !light?.disabled || !LIT.test(r.light.when)) return false;
  if (d.type === 'loot' || d.type === 'container') return false;
  const activities = (d.system.activities ?? {}) as Record<
    string,
    ActivityData
  >;
  const all = Object.values(activities);
  const uses = d.system.uses as { max?: string } | undefined;
  const takesOil = r.burnsOil && !!uses?.max;
  const by = r.light.by || (r.burns || r.burnsOil ? 'action' : '');
  // A button that is the same action is the one that lights it, and so is the
  // only one a lamp has.
  const same = all.filter(
    (a) =>
      a.type === 'utility' &&
      by &&
      (a.activation as { type?: string } | undefined)?.type === by,
  );
  const own =
    same.find((a) => /\b(?:light|glow|illuminat)/i.test(String(a.name))) ??
    (same.length === 1 ? same[0] : undefined) ??
    (takesOil && all.length === 1 && all[0].type === 'utility'
      ? all[0]
      : undefined);
  if (own)
    own.effects = [
      ...((own.effects as unknown[] | undefined) ?? []),
      { _id: light._id },
    ];
  else {
    const button = utilityActivity(
      all.length,
      { ownerId: d._id, activation: { type: by, value: null } },
      [light._id],
    );
    button._id = stableId(`${d._id}:activity:light`);
    button.name = 'Light';
    if (r.burns)
      button.duration = {
        ...(button.duration as object),
        value: String(r.burns.value),
        units: r.burns.unit,
      };
    if (takesOil)
      button.consumption = {
        ...(button.consumption as object),
        targets: [{ type: 'itemUses', target: '', value: '1', scaling: {} }],
      };
    d.system.activities = { ...activities, [button._id]: button };
  }
  light.disabled = false;
  light.transfer = false;
  light.name = `${d.name}: light`;
  return true;
}
