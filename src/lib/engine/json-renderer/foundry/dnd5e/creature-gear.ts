// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/creature-gear.ts — what a creature carries, linked to the
 * world's compendia (decision 38).
 *
 * INTENT
 *   dnd5e's monsters carry the equipment compendium's items: a Bandit's
 *   scimitar is that scimitar, with the stat block's attack on it. The
 *   export can only name the compendium item, so each piece of gear is an
 *   item flagged with its `compendiumSource`, and the bridge copies the
 *   compendium's item over it when it writes the actor, keeping the fields
 *   the flag's `keep` lists. A weapon the creature attacks with is its
 *   natural weapon from the stat block, flagged the same way: the copy
 *   keeps the stat block's name, text, attack and uses. Should the bridge
 *   not find the item, the natural weapon (or a bare item) is written as
 *   it is.
 *
 * NOT YET
 *   Copies (`references: 'copies'`) of gear wait on the item writer (F4).
 */
import type { CreatureReading } from '../read/creature.ts';
import { stableId } from './ids.ts';
import { findGear, linksOn } from './links.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { FoundryExportContext } from './types.ts';

const norm = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .trim();

/** The stat block's fields a linked weapon keeps over the compendium's. */
export const WEAPON_KEEP = [
  'name',
  'system.description',
  'system.activities',
  'system.uses',
];

type Item = Record<string, any>;

/** The actor's items with its gear linked (or added) to the compendia. */
export function gearItems(
  actorId: string,
  r: CreatureReading,
  items: Item[],
  ctx: FoundryExportContext,
): { items: Item[]; notes: string[] } {
  const notes: string[] = [];
  if (!r.gear.length) return { items, notes };
  if (!linksOn(ctx)) {
    notes.push("its gear isn't copied yet (its attacks are)");
    return { items, notes };
  }
  const out = [...items];
  for (const g of r.gear) {
    const linked = findGear(ctx, g.name);
    if (!linked) {
      notes.push(`its ${g.name} isn't in the world's compendia`);
      continue;
    }
    const weapon = out.find(
      (i) => i.type === 'weapon' && norm(i.name) === norm(g.name),
    );
    if (weapon) {
      weapon.system.quantity = g.quantity;
      weapon.flags = {
        ...weapon.flags,
        [FLAG_SCOPE]: { compendiumSource: linked.uuid, keep: WEAPON_KEEP },
      };
      continue;
    }
    out.push({
      _id: stableId(`${actorId}:gear:${g.name}:${g.source}`),
      name: linked.name,
      type: linked.type,
      system: { quantity: g.quantity, equipped: true },
      flags: { [FLAG_SCOPE]: { compendiumSource: linked.uuid, keep: [] } },
    });
  }
  return { items: out, notes };
}
