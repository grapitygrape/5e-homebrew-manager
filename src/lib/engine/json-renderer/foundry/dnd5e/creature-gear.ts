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
 * COPIES
 *   With `references: 'copies'` each piece of gear is the whole item,
 *   written by the item writer from the file's record or the site's
 *   (`ctx.findItem`); a weapon the creature attacks with keeps the stat
 *   block's name, text, attack and uses over it, as a link does.
 *
 * NAMES
 *   A stat block's weapon may carry a form tag ("Longbow (Humanoid Form
 *   Only)"); it pairs with its gear by the name without it.
 */
import type { CreatureReading } from '../read/creature.ts';
import { stableId } from './ids.ts';
import { itemToFoundry } from './item.ts';
import { findGear, linksOn } from './links.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { FoundryExportContext } from './types.ts';

/** A name to pair by: lower case, without a trailing form tag
 * ("(Humanoid or Hybrid Form Only)"). */
const norm = (s: unknown) =>
  String(s ?? '')
    .replace(/\s*\([^()]*\bforms?\b[^()]*\)\s*$/i, '')
    .toLowerCase()
    .trim();

/** The stat block's fields a linked weapon keeps over the compendium's:
 * its damage too, which its attack adds to (a Large creature's longsword
 * deals 2d10, not the item's 1d8). */
export const WEAPON_KEEP = [
  'name',
  'system.description',
  'system.activities',
  'system.uses',
  'system.damage',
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
  if (!linksOn(ctx)) return copyGear(actorId, r, items, ctx);
  const out = [...items];
  for (const g of r.gear) {
    const linked = findGear(ctx, norm(g.name));
    if (!linked) {
      notes.push(`its ${g.name} isn't in the world's compendia`);
      continue;
    }
    const weapon = naturalWeapon(out, g.name);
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

/** The stat block's weapon this gear is, if the creature attacks with it. */
const naturalWeapon = (items: Item[], name: string) =>
  items.find((i) => i.type === 'weapon' && norm(i.name) === norm(name));

/** The actor's items with its gear copied in whole (`references: 'copies'`). */
function copyGear(
  actorId: string,
  r: CreatureReading,
  items: Item[],
  ctx: FoundryExportContext,
): { items: Item[]; notes: string[] } {
  const notes: string[] = [];
  const out = [...items];
  for (const g of r.gear) {
    const rec = ctx.findItem?.(norm(g.name), g.source);
    if (!rec) {
      notes.push(
        `its ${g.name} isn't in this file or the files loaded with it`,
      );
      continue;
    }
    let doc: Item;
    try {
      if (rec._copy) throw new Error(`it copies ${String(rec._copy.name)}`);
      doc = itemToFoundry(rec, ctx).data;
    } catch (err) {
      notes.push(
        `its ${g.name} couldn't be written: ${err instanceof Error ? err.message : String(err)}`,
      );
      continue;
    }
    const weapon = naturalWeapon(out, g.name);
    if (weapon) {
      // The stat block's name, text, attack and uses over the item's.
      const system = { ...doc.system, quantity: g.quantity, equipped: true };
      for (const key of WEAPON_KEEP)
        if (key.startsWith('system.')) {
          const k = key.slice('system.'.length);
          if (weapon.system?.[k] !== undefined) system[k] = weapon.system[k];
        }
      out[out.indexOf(weapon)] = {
        ...doc,
        _id: weapon._id,
        name: weapon.name,
        system,
        flags: {
          ...doc.flags,
          ...weapon.flags,
          [FLAG_SCOPE]: {
            ...doc.flags?.[FLAG_SCOPE],
            ...weapon.flags?.[FLAG_SCOPE],
          },
        },
      };
      continue;
    }
    out.push({
      ...doc,
      _id: stableId(`${actorId}:gear:${g.name}:${g.source}`),
      system: { ...doc.system, quantity: g.quantity, equipped: true },
    });
  }
  return { items: out, notes };
}
