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
 *   Only)"); it pairs with its gear by the name without it. A magic weapon
 *   named "+3 Rapier" is dnd5e's "Rapier +3".
 *
 * THE WEAPON ITSELF
 *   A weapon the creature carries is that weapon, not a natural one: its
 *   category and base item ("martialM", "rapier") when dnd5e knows the base
 *   weapon, and a "+3" one is magical with that bonus, taken off the stat
 *   block's attack and damage (dnd5e adds it back). This holds whether or
 *   not the world has the item.
 *
 * THE FILE'S OWN ITEMS
 *   A piece of gear the file has (a book's own signet ring) is written whole, from the file's record, and flagged with its
 *   document in the export's Items compendium (`ctx.packs.item`), as the
 *   file's own spells are linked.
 */
import type { CreatureReading } from '../read/creature.ts';
import { compendiumUuid, stableId } from './ids.ts';
import { itemId, itemToFoundry } from './item.ts';
import { findGear, linksOn } from './links.ts';
import { baseItemId, baseWeaponCategory } from './traits.ts';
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
 * deals 2d10, not the item's 1d8), and its magic bonus, which the stat
 * block's attack already counts unless it was moved onto the item. */
export const WEAPON_KEEP = [
  'name',
  'system.description',
  'system.activities',
  'system.uses',
  'system.damage',
  'system.magicalBonus',
];

type Item = Record<string, any>;

/** dnd5e's ranged base weapons (the rest are melee). */
const RANGED = new Set([
  'blowgun',
  'dart',
  'hand crossbow',
  'heavy crossbow',
  'light crossbow',
  'longbow',
  'musket',
  'net',
  'pistol',
  'shortbow',
  'sling',
]);

/** "+3 Rapier" or "Rapier +3": the base weapon's name and its bonus. */
function magicName(name: string): { base: string; bonus: number } {
  const m = /^\+(\d)\s+(.+)$|^(.+?)\s+\+(\d)$/.exec(norm(name));
  return m
    ? { base: (m[2] ?? m[3]).trim(), bonus: Number(m[1] ?? m[4]) }
    : { base: norm(name), bonus: 0 };
}

/** A signed bonus less `n` ("+5" less 3 is "+2"; nothing left is ''). */
const less = (bonus: unknown, n: number): string => {
  const v = Number(String(bonus ?? '').replace(/\s+/g, '') || 0) - n;
  return v ? (v > 0 ? `+${v}` : String(v)) : '';
};

/**
 * The stat block's weapon as the weapon it is: its category and base item,
 * and a magic weapon's bonus moved off its attack and damage onto the item
 * (when its attack carries that bonus).
 */
function realWeapon(weapon: Item, name: string): void {
  const { base: full, bonus } = magicName(name);
  // "Holy Avenger Longsword": the base weapon its name ends with.
  const base = baseWeapon(full);
  const cat = baseWeaponCategory(base);
  const sys = weapon.system;
  // Its magic is the stat block's numbers, unless moved onto it below: a
  // linked magic weapon doesn't add the compendium's bonus again.
  sys.magicalBonus ??= 0;
  if (!cat) return;
  sys.type = {
    value: `${cat}${RANGED.has(base) ? 'R' : 'M'}`,
    baseItem: baseItemId('weapon', base),
  };
  // "Melee or Ranged Weapon Attack": dnd5e offers a natural weapon's throw by
  // its range, but a real melee weapon's only when it has the property.
  if (!RANGED.has(base) && sys.range?.value)
    sys.properties = [...new Set([...(sys.properties ?? []), 'thr'])];
  const attacks = Object.values(sys.activities ?? {}).filter(
    (a: any) => a.type === 'attack',
  ) as any[];
  const carried =
    bonus > 0 &&
    attacks.length > 0 &&
    attacks.every((a) => Number(a.attack?.bonus || 0) >= bonus);
  if (!carried) return;
  for (const a of attacks) a.attack.bonus = less(a.attack.bonus, bonus);
  if (sys.damage?.base?.denomination)
    sys.damage.base.bonus = less(sys.damage.base.bonus, bonus);
  sys.magicalBonus = bonus;
  sys.properties = [...new Set([...(sys.properties ?? []), 'mgc'])];
}

/** The world's item for a piece of gear: by its name, or a magic weapon's
 * as dnd5e names it ("Rapier +3"). */
function linkGear(ctx: FoundryExportContext, name: string, source: string) {
  const { base, bonus } = magicName(name);
  return (
    findGear(ctx, norm(name), source) ??
    (bonus ? findGear(ctx, `${base} +${bonus}`) : undefined)
  );
}

/** The file's own record for a piece of gear, written whole (or null). */
function ownItem(
  ctx: FoundryExportContext,
  g: CreatureReading['gear'][number],
  notes: string[],
): Item | null {
  if (!ctx.hasRecord?.('item', norm(g.name), g.source)) return null;
  const rec = ctx.findItem?.(norm(g.name), g.source);
  if (!rec || rec._copy) return null;
  try {
    const doc: Item = itemToFoundry(rec, ctx).data;
    return {
      ...doc,
      flags: {
        ...doc.flags,
        [FLAG_SCOPE]: {
          ...doc.flags?.[FLAG_SCOPE],
          compendiumSource: compendiumUuid(
            ctx.packs?.item,
            itemId(String(rec.source), String(rec.name)),
          ),
          keep: [],
        },
      },
    };
  } catch (err) {
    notes.push(
      `its ${g.name} couldn't be written: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

/** The actor's items with its gear linked (or added) to the compendia. */
export function gearItems(
  actorId: string,
  r: CreatureReading,
  items: Item[],
  ctx: FoundryExportContext,
): { items: Item[]; notes: string[] } {
  const notes: string[] = [];
  if (!r.gear.length) return { items, notes };
  for (const g of r.gear) {
    const weapon = naturalWeapon(items, g.name);
    if (weapon) realWeapon(weapon, g.name);
  }
  if (!linksOn(ctx)) return copyGear(actorId, r, items, ctx);
  const out = [...items];
  for (const g of r.gear) {
    const linked = linkGear(ctx, g.name, g.source);
    const weapon = naturalWeapon(out, g.name);
    // The file's own item before one of the same name elsewhere, unless the
    // GM replaced it.
    const own = linked?.replaces ? null : ownItem(ctx, g, notes);
    if (own) {
      place(out, actorId, g, own, weapon);
      continue;
    }
    if (!linked) {
      notes.push(`its ${g.name} isn't in the world's compendia`);
      continue;
    }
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

/**
 * What dnd5e adds to the Armor Class for the shield a creature holds: 2 and
 * its magic for a linked one, whose numbers only the world has; a magic one
 * that asks for attunement gives no more than its own, as it isn't attuned.
 */
export function shieldBonus(items: Item[]): number {
  for (const i of items) {
    if (i.type !== 'equipment' || !i.system?.equipped) continue;
    if (i.system.type) {
      if (i.system.type.value !== 'shield') continue;
      const { armor, attunement } = i.system;
      const magic = attunement === 'required' ? 0 : armor?.magicalBonus;
      return Number(armor?.value ?? 0) + (Number(magic) || 0);
    }
    const { bonus } = magicName(i.name);
    if (/\bshield\b/i.test(i.name)) return 2 + bonus;
  }
  return 0;
}

/** The stat block's weapon this gear is, if the creature attacks with it. */
const naturalWeapon = (items: Item[], name: string) => {
  const weapons = items.filter((i) => i.type === 'weapon');
  const n = norm(name);
  const { base, bonus } = magicName(name);
  // By its name; else a magic weapon by its base weapon's ("+3 Longsword"
  // is the stat block's "Longsword") or by the name the stat block shortens
  // it to ("Holy Avenger" for a holy avenger longsword).
  return (
    weapons.find((i) => norm(i.name) === n) ??
    (bonus ? weapons.find((i) => norm(i.name) === base) : undefined) ??
    weapons.find(
      (i) =>
        !baseWeaponCategory(norm(i.name)) &&
        n.startsWith(`${norm(i.name)} `) &&
        baseWeaponCategory(baseWeapon(n.slice(norm(i.name).length + 1))) !== '',
    )
  );
};

/** The base weapon a name ends with ("holy avenger longsword": longsword),
 * or ''. */
function baseWeapon(name: string): string {
  const words = name.split(' ');
  return (
    [name, words.slice(-2).join(' '), words.slice(-1).join(' ')].find((b) =>
      baseWeaponCategory(b),
    ) ?? ''
  );
}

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
    place(out, actorId, g, doc, naturalWeapon(out, g.name));
  }
  return { items: out, notes };
}

/**
 * A whole item on the actor: over the stat block's weapon when it is one
 * (keeping the stat block's name, text, attack and uses), else added.
 */
function place(
  out: Item[],
  actorId: string,
  g: CreatureReading['gear'][number],
  doc: Item,
  weapon: Item | undefined,
): void {
  // A stat block's weapon stays one: an item of another type (a sword the
  // file writes as wondrous) doesn't replace it.
  if (weapon && doc.type !== 'weapon') return;
  if (weapon) {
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
    return;
  }
  out.push({
    ...doc,
    _id: stableId(`${actorId}:gear:${g.name}:${g.source}`),
    system: { ...doc.system, quantity: g.quantity, equipped: true },
  });
}
