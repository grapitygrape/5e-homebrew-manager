// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/own-gear.ts — the weapons and armor a file makes up, and
 * being proficient with them.
 *
 * INTENT
 *   dnd5e's Trait advancement grants only the weapons and armor in its own
 *   lists. Proficiency itself goes by an id, though: an item's base item
 *   among the character's. So a file's own weapon carries an id of its own
 *   ("stormRifle", as published modules write them), and who is proficient
 *   with it gets that id through an effect. A weapon the file doesn't have
 *   is named on the sheet as text, like a made-up language.
 *
 *   Not tools: dnd5e keeps a tool's whole entry on the character, and an
 *   effect that makes half of one breaks the sheet.
 */
import type { Entity } from '../entity.ts';
import type {
  ProficiencyGrants,
  ProficiencyReading,
} from '../read/proficiency.ts';
import type { EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import { itemEffect, type EffectChange } from './item-effects.ts';
import { titled, traitKeys } from './traits.ts';
import type { FoundryExportContext } from './types.ts';

export type GearKind = 'weapons' | 'armor';

/** "Thunderer, twin" → "twin thunderer". */
export const plainName = (name: string): string =>
  name
    .toLowerCase()
    .trim()
    .replace(/^([^,]+), (.+)$/, '$2 $1');

/** Homebrew's own id for what dnd5e has none for, from its name, written as
 * the publishers' modules mostly register theirs: "Storm Thrower" →
 * "stormThrower". */
export const ownId = (name: string): string =>
  plainName(name)
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+(\w)/g, (_, c: string) => c.toUpperCase())
    .replace(/[^a-z0-9]+$/i, '');

/** Not shields: dnd5e has one, so every shield is that one. */
const ARMOR_TYPES = new Set(['LA', 'MA', 'HA']);

/** What a record is a base of: a plain weapon or armor, not made from another. */
function gearKind(rec: Entity, prop: string): GearKind | null {
  const mundane = String(rec.rarity ?? 'none') === 'none' && !rec.baseItem;
  if (prop !== 'baseitem' && !mundane) return null;
  if (ARMOR_TYPES.has(String(rec.type ?? '').split('|')[0])) return 'armor';
  return rec.weaponCategory || rec.dmg1 ? 'weapons' : null;
}

type Names = Record<GearKind, Map<string, string>>;
const KNOWN = new WeakMap<object, Names>();

/** The made-up weapons and armor of the file and those loaded with it: the
 * names as written, by plain name. */
function ownGear(ctx: FoundryExportContext): Names {
  // A record's own context shares the file's `records`.
  const file = ctx.records ?? ctx;
  let names = KNOWN.get(file);
  if (!names) {
    names = { weapons: new Map(), armor: new Map() };
    for (const prop of ['baseitem', 'item'])
      for (const rec of [
        ...(ctx.records?.(prop) ?? []),
        ...(ctx.dependencies ?? []).flatMap((f) => {
          const list = (f as Record<string, unknown>)[prop];
          return Array.isArray(list) ? (list as Entity[]) : [];
        }),
      ]) {
        const kind = gearKind(rec, prop);
        const name = String(rec.name ?? '');
        if (kind) names[kind].set(plainName(name), name);
      }
    KNOWN.set(file, names);
  }
  return names;
}

/** Whether a file's own `name` is a base item others can be made from. */
export const isOwnGear = (
  ctx: FoundryExportContext,
  kind: GearKind,
  name: string,
): boolean => ownGear(ctx)[kind].has(plainName(name));

/** "harpoons" names the harpoon. */
const spellings = (kind: GearKind, name: string): string[] =>
  kind === 'weapons'
    ? [name, name.replace(/s$/, '')]
    : [name, name.replace(/ armor$/, ''), `${name} armor`];

const TRAIT: Record<GearKind, string> = {
  weapons: 'weaponProf',
  armor: 'armorProf',
};
const LABEL: Record<GearKind, string> = {
  weapons: 'Weapon Proficiencies',
  armor: 'Armor Proficiencies',
};

/** The fixed names of `grants` that dnd5e has no key for. */
const unkeyed = (kind: GearKind, grants: ProficiencyGrants): string[] => [
  ...new Set(grants.fixed.filter((n) => n && !traitKeys(kind, n))),
];

/**
 * The effect that gives a character the weapon and armor proficiencies a
 * Trait can't (`traitConfig` leaves them out): none, or one. `multiclass` is
 * what the class gives as a second one, when it gives less.
 */
export function gearEffects(
  ownerId: string,
  given: Pick<ProficiencyReading, GearKind>,
  ctx: FoundryExportContext,
  multiclass?: Pick<ProficiencyReading, GearKind> | null,
): EffectData[] {
  const changes: EffectChange[] = [];
  const names: string[] = [];
  const firstOnly: string[] = [];
  const kinds: GearKind[] = [];
  for (const kind of ['weapons', 'armor'] as const)
    for (const name of unkeyed(kind, given[kind])) {
      const own = spellings(kind, name)
        .map((n) => ownGear(ctx)[kind].get(plainName(n)))
        .find(Boolean);
      const shown = own ?? titled(name);
      const key = `system.traits.${TRAIT[kind]}`;
      changes.push(
        own
          ? { key: `${key}.value`, type: 'add', value: ownId(own) }
          : { key: `${key}.custom`, type: 'add', value: `; ${shown}` },
      );
      names.push(shown);
      kinds.push(kind);
      if (multiclass && !multiclass[kind].fixed.includes(name))
        firstOnly.push(shown);
    }
  if (!changes.length) return [];
  const effect = itemEffect(
    ownerId,
    `${LABEL[kinds[0]]}: ${names.join(', ')}`,
    changes,
    true,
  );
  return [
    {
      ...effect,
      _id: stableId(`${ownerId}:effect:gear`),
      ...(firstOnly.length && {
        description: `<p>Only for a character whose first class is this one: ${firstOnly.join(', ')}. With another first class, turn this off.</p>`,
      }),
    },
  ];
}
