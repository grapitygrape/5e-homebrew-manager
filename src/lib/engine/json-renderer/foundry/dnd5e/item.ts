// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item.ts — a site item as a dnd5e item.
 *
 * INTENT
 *   `readItem` says what the item is; this picks dnd5e's item type for it
 *   (weapon, equipment, consumable, tool, container or loot) and fills that
 *   type's data: price, weight, rarity, attunement, a weapon's damage,
 *   range, properties and mastery with an attack, armor's Armor Class,
 *   charges; the spells it casts (`item-spells.ts`) and the bonuses it gives
 *   as an active effect (`item-effects.ts`); a potion, trinket or food
 *   that does nothing else gets a plain "Use" that uses it up. Measured against the system's 2024 equipment compendium
 *   (`foundry:compare -- <items> --pack dnd5e.equipment24`). The file's
 *   side data may ask for another type (`type`, `ctx.sideDataType`: gear
 *   with an action as a consumable): the item is written as that type,
 *   with that type's fields. Loot that has activities (dnd5e gives loot
 *   none) is a consumable when using it spends it, else equipment
 *   (`retypeLoot`, decision 53).
 *
 * REUSE NOTES
 *   - Pure. Fields dnd5e fills with defaults are left out.
 *   - A generic magic variant ("+1 Weapon") is written by
 *     `magic-variant.ts` as an item that enchants another (decision 40);
 *     the specific items 5etools makes from it aren't written.
 */
import { renderEntry } from '../../api/index.ts';
import { toTitleCase } from '../../core/case.ts';
import { isSiteSource } from '../../core/sources.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import type { Dice } from '../read/dice.ts';
import { readItem, type ItemCategory, type ItemReading } from '../read/item.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import { readItemRolls } from '../read/item-rolls.ts';
import { readItemSpells } from '../read/item-spells.ts';
import { strings, untag } from '../read/text.ts';
import {
  ACTIVITY_REMOVED,
  activity,
  attackActivity,
  damagePart,
  guardMagic,
  healActivity,
  utilityActivity,
  type ActivityData,
  type ActivityType,
  type EffectData,
} from './activities.ts';
import {
  itemEffect,
  itemEffectChanges,
  itemEffects,
  lightChanges,
  lightEffect,
  limitedNotes,
  rollChanges,
} from './item-effects.ts';
import { itemSpellActivities } from './item-spells.ts';
import { isGenericVariant, variantToFoundry } from './magic-variant.ts';
import { stableId } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import { baseItemId, baseWeaponCategory } from './traits.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

export type DocType =
  'weapon' | 'equipment' | 'consumable' | 'tool' | 'container' | 'loot';

/** dnd5e's item type and its `system.type.value`, by what the item is. */
function docType(r: ItemReading): [DocType, string] {
  const map: Record<ItemCategory, [DocType, string]> = {
    weapon: ['weapon', ''],
    ammunition: ['consumable', 'ammo'],
    armor: ['equipment', ARMOR_TYPE[r.typeCode] ?? ''],
    shield: ['equipment', 'shield'],
    tool: ['tool', r.toolKind],
    potion: ['consumable', 'potion'],
    scroll: ['consumable', 'scroll'],
    wand: ['equipment', 'wand'],
    rod: ['equipment', 'rod'],
    ring: ['equipment', 'ring'],
    food: ['consumable', 'food'],
    poison: ['consumable', 'poison'],
    explosive: ['consumable', 'trinket'],
    container: ['container', ''],
    gem: ['loot', 'gem'],
    art: ['loot', 'art'],
    treasure: ['loot', 'treasure'],
    tradeGood: ['loot', 'trade'],
    focus: ['equipment', 'trinket'],
    // One with charges or a count of uses stays when they're spent; dnd5e
    // would delete a consumable.
    wondrous:
      r.consumable && r.charges == null && r.uses == null
        ? ['consumable', 'trinket']
        : ['equipment', 'wondrous'],
    // Gear with uses that run out (a kit's ten) is used up too.
    gear:
      r.consumable || r.uses != null
        ? ['consumable', r.bottled ? 'potion' : 'trinket']
        : r.worn
          ? ['equipment', 'clothing']
          : ['loot', 'gear'],
    mount: ['loot', ''],
    vehicle: ['loot', ''],
    // A magic item of no kind still has to be worn or attuned to.
    other: r.magical ? ['equipment', ''] : ['loot', ''],
  };
  const [type, value] = map[r.category];
  // No category given: the base weapon's, when dnd5e knows it.
  const category =
    r.weapon?.category ||
    (r.baseItem ? baseWeaponCategory(plainName(r.baseItem)) : '');
  if (type === 'weapon' && category)
    return [type, `${category}${r.weapon?.ranged ? 'R' : 'M'}`];
  // A homebrew firearm with no category is in the firearms' own, which
  // dnd5e knows only with a module that adds it; written anyway
  // (2026-12-22).
  if (type === 'weapon' && r.firearm && !isSiteSource(r.source))
    return [type, 'firearms'];
  return [type, value];
}

/** The item types a file's side data may ask for (`type`, the import
 * tool's field: "consumable" for gear with an action). */
const DOC_TYPES = new Set<string>([
  'weapon',
  'equipment',
  'consumable',
  'tool',
  'container',
  'loot',
]);

/**
 * dnd5e's item type the side data asks for, and the `system.type.value`
 * of that type nearest to what the item is (a potion stays a potion as a
 * consumable; gear becomes a trinket), or undefined when it asks for none
 * the export writes.
 */
function askedType(
  r: ItemReading,
  asked: string | undefined,
): [DocType, string] | undefined {
  if (!asked || !DOC_TYPES.has(asked)) return undefined;
  const [own, value] = docType(r);
  if (own === asked) return [own, value];
  const to = asked as DocType;
  const byCategory: Partial<
    Record<DocType, Partial<Record<ItemCategory, string>>>
  > = {
    consumable: {
      ammunition: 'ammo',
      potion: 'potion',
      scroll: 'scroll',
      wand: 'wand',
      rod: 'rod',
      food: 'food',
      poison: 'poison',
    },
    equipment: {
      armor: ARMOR_TYPE[r.typeCode] ?? '',
      shield: 'shield',
      wand: 'wand',
      rod: 'rod',
      ring: 'ring',
      wondrous: 'wondrous',
    },
    loot: {
      gem: 'gem',
      art: 'art',
      treasure: 'treasure',
      tradeGood: 'trade',
    },
  };
  const fallback: Record<DocType, string> = {
    consumable: r.bottled ? 'potion' : 'trinket',
    equipment: r.magical ? 'wondrous' : 'trinket',
    loot: 'gear',
    tool: r.toolKind,
    container: '',
    weapon: '',
  };
  if (to === 'weapon') {
    const category =
      r.weapon?.category ||
      (r.baseItem ? baseWeaponCategory(r.baseItem) : '') ||
      'simple';
    return [to, `${category}${r.weapon?.ranged ? 'R' : 'M'}`];
  }
  return [to, byCategory[to]?.[r.category] ?? fallback[to]];
}

const ARMOR_TYPE: Record<string, string> = {
  LA: 'light',
  MA: 'medium',
  HA: 'heavy',
};

/** 5etools weapon property codes → dnd5e's. */
export const WEAPON_PROPERTY: Record<string, string> = {
  '2H': 'two',
  A: 'amm',
  AF: 'amm',
  F: 'fin',
  H: 'hvy',
  L: 'lgt',
  LD: 'lod',
  R: 'rch',
  T: 'thr',
  V: 'ver',
  S: 'spc',
  RLD: 'rel',
};

const DND5E_PROPERTIES = new Set([...Object.values(WEAPON_PROPERTY), 'fir']);

/** dnd5e's ammunition ids (CONFIG.DND5E.ammoIds), from 5etools' names. */
const AMMO: Record<string, string> = {
  arrow: 'arrow',
  bolt: 'crossbowBolt',
  'blowgun needle': 'blowgunNeedle',
  'crossbow bolt': 'crossbowBolt',
  'energy cell': 'energyCell',
  'firearm bullet': 'firearmBullet',
  // The 2014 rules' name for it.
  'modern bullet': 'firearmBullet',
  // The 2024 rules call a blowgun's ammunition "needles".
  needle: 'blowgunNeedle',
  'sling bullet': 'slingBullet',
};

/** 5etools' recharge times → dnd5e's recovery periods. */
const PERIOD: Record<string, string> = {
  dawn: 'dawn',
  dusk: 'dusk',
  midnight: 'day',
  restShort: 'sr',
  restLong: 'lr',
};

/** Copper pieces in the largest coin that prices it whole: 1500 → 15 gp. */
function price(cp: number | null): { value: number; denomination: string } {
  if (cp == null) return { value: 0, denomination: 'gp' };
  if (cp % 100 === 0) return { value: cp / 100, denomination: 'gp' };
  if (cp % 10 === 0) return { value: cp / 10, denomination: 'sp' };
  return { value: cp, denomination: 'cp' };
}

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

const part = (d: Dice, types: string[]) => ({
  // A flat amount: no dice, null as dnd5e's packs mostly store it.
  number: d.die ? d.number : null,
  denomination: d.die || null,
  bonus: d.bonus,
  types,
  custom: { enabled: false, formula: '' },
  scaling: { mode: '', number: 1, formula: '' },
});

/** "Thunderer, twin" → "twin thunderer". */
const plainName = (name: string): string =>
  name
    .toLowerCase()
    .trim()
    .replace(/^([^,]+), (.+)$/, '$2 $1');

/** Homebrew's own id for what dnd5e has none for, from its name, written as
 * the publishers' modules mostly register theirs: "Storm Thrower" →
 * "stormThrower". */
const ownId = (name: string): string =>
  plainName(name)
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+(\w)/g, (_, c: string) => c.toUpperCase())
    .replace(/[^a-z0-9]+$/i, '');

/** dnd5e's weapon properties by the name a homebrew property may share. */
const PROPERTY_NAMES: Record<string, string> = {
  ammunition: 'amm',
  finesse: 'fin',
  firearm: 'fir',
  heavy: 'hvy',
  light: 'lgt',
  loading: 'lod',
  reach: 'rch',
  reload: 'rel',
  returning: 'ret',
  special: 'spc',
  thrown: 'thr',
  'two-handed': 'two',
  versatile: 'ver',
};

/** The file's own definition of a weapon property. */
const propertyDef = (
  code: string,
  ctx: FoundryExportContext,
): Entity | undefined =>
  ctx
    .records?.('itemProperty')
    .find((p) => String(p.abbreviation).toLowerCase() === code.toLowerCase());

/**
 * A homebrew weapon property's id, from the property the file defines: the
 * one of dnd5e's with its name, else its own ("recoil"), which dnd5e shows
 * only with a module that adds it. '' for one the file doesn't define, or
 * gives no rules (an era, say, only sorts weapons).
 */
export function homebrewProperty(
  code: string,
  ctx: FoundryExportContext,
): string {
  const def = propertyDef(code, ctx);
  const [first] = Array.isArray(def?.entries) ? (def.entries as unknown[]) : [];
  if (!def || !first) return '';
  const name = String(def.name ?? (first as { name?: unknown }).name ?? '');
  return PROPERTY_NAMES[name.toLowerCase()] ?? ownId(name);
}

function properties(
  r: ItemReading,
  ctx: FoundryExportContext,
  notes: string[],
): string[] {
  const out: string[] = [];
  for (const p of r.weapon?.properties ?? []) {
    const key = WEAPON_PROPERTY[p] ?? homebrewProperty(p, ctx);
    if (key) out.push(key);
    if (!key || !DND5E_PROPERTIES.has(key))
      notes.push(
        `dnd5e has no weapon property for "${p}"${key ? `; written as the file's own, "${key}"` : ''}`,
      );
  }
  // Its shots, not the property alone: the record gives how many.
  if (r.weapon && r.reload != null) out.push('rel');
  if (r.weapon && r.firearm) out.push('fir');
  if (r.returning) out.push('ret');
  if (r.armor?.stealthDisadvantage) out.push('stealthDisadvantage');
  if (r.capacity?.weightless) out.push('weightlessContents');
  // A spellcasting focus (its `scfType`, an orb, a holy symbol), and wands
  // and rods, which serve as one (the 2024 rules): dnd5e's 2014 compendium
  // marks them, and the maintainer wants the tag (2026-12-15).
  if (r.focusable || r.focus || r.typeCode === 'WD' || r.typeCode === 'RD')
    out.push('foc');
  if (r.magical) out.push('mgc');
  return [...new Set(out)];
}

/** An item's uses: its charges and when they come back, the uses its text
 * states or limits, or one for a consumable. */
export function itemUses(r: ItemReading, type: DocType, notes: string[]) {
  if (r.charges != null) {
    const recovery = [];
    if (r.recharge) {
      const period = PERIOD[r.recharge.period];
      if (!period)
        notes.push(
          `charges come back "${r.recharge.period}", which dnd5e can't time`,
        );
      else
        recovery.push(
          // As many as it has is all of them.
          r.recharge.amount && r.recharge.amount !== String(r.charges)
            ? { period, type: 'formula', formula: r.recharge.amount }
            : { period, type: 'recoverAll' },
        );
    }
    return { max: String(r.charges), spent: 0, recovery };
  }
  if (r.uses != null)
    return {
      max: String(r.uses),
      spent: 0,
      recovery: [],
      ...(type === 'consumable' && { autoDestroy: true }),
    };
  if (type !== 'consumable' && r.limit) {
    const { max, period, amount } = r.limit;
    return {
      max: String(max),
      spent: 0,
      recovery: !period
        ? []
        : amount
          ? [{ period, type: 'formula', formula: amount }]
          : [{ period, type: 'recoverAll' }],
    };
  }
  // A lamp's one use is the oil in it.
  if (type !== 'consumable' && r.burnsOil)
    return { max: '1', spent: 0, recovery: [] };
  if (type === 'consumable' && r.category !== 'ammunition')
    return { max: '1', spent: 0, recovery: [], autoDestroy: true };
  return { max: '', spent: 0, recovery: [] };
}

/** The file's own base items, "name|source" in lower case. */
const ownBases = new WeakMap<FoundryExportContext, Set<string>>();
function isOwnBase(r: ItemReading, ctx: FoundryExportContext): boolean {
  let names = ownBases.get(ctx);
  if (!names) {
    names = new Set(
      (ctx.records?.('baseitem') ?? []).map((b) =>
        `${String(b.name)}|${String(b.source)}`.toLowerCase(),
      ),
    );
    ownBases.set(ctx, names);
  }
  return names.has(`${r.name}|${r.source}`.toLowerCase());
}

/**
 * dnd5e's id for the weapon it is, or homebrew's own ("stormThrower") for a
 * base weapon of the file's or one made from another homebrew base. dnd5e
 * knows that one only with a module that adds it; written anyway
 * (2026-12-22).
 */
function baseWeapon(r: ItemReading, ctx: FoundryExportContext): string {
  const name = r.baseItem || r.name;
  const id = baseItemId('weapon', plainName(name));
  if (id) return id;
  // A magic staff that fights is a quarterstaff.
  if (r.staff) return 'quarterstaff';
  const homebrew = r.baseItem
    ? r.baseSource && !isSiteSource(r.baseSource)
    : !isSiteSource(r.source) && isOwnBase(r, ctx);
  return homebrew ? ownId(name) : '';
}

function baseItem(
  r: ItemReading,
  type: DocType,
  ctx: FoundryExportContext,
): string {
  const name = r.baseItem || r.name;
  if (type === 'weapon') return baseWeapon(r, ctx);
  // dnd5e has one shield, so any shield is one.
  if (type === 'equipment' && r.category === 'shield')
    return baseItemId('armor', name) || 'shield';
  if (type === 'equipment' && r.category === 'armor')
    return baseItemId('armor', name);
  if (type === 'tool') return baseItemId('tool', name);
  return '';
}

/** A weapon the record says nothing about as a weapon (its side data asks
 * for one: `foundryType: "weapon"`). */
const NO_WEAPON: NonNullable<ItemReading['weapon']> = {
  category: '',
  ranged: false,
  damage: null,
  versatile: null,
  range: null,
  properties: [],
  mastery: [],
  ammoType: '',
};

/** Spending `value` of an item's own uses; less than nothing puts them back. */
const itemUsesTarget = (value: number) => ({
  type: 'itemUses',
  target: '',
  value: String(value),
  scaling: {},
});

const spending = (a: ActivityData, value: number): ActivityData => ({
  ...a,
  consumption: {
    ...(a.consumption as object),
    targets: [itemUsesTarget(value)],
  },
});

/** How a weapon is reloaded: an action or a Bonus Action, as the Reload
 * property has it, or what the file's own reload property says. */
function reloading(
  codes: string[],
  ctx: FoundryExportContext,
): [string, string][] {
  const both: [string, string][] = [
    ['action', 'Reload (Action)'],
    ['bonus', 'Reload (Bonus Action)'],
  ];
  const own = codes.find(
    (c) => !WEAPON_PROPERTY[c] && homebrewProperty(c, ctx) === 'rel',
  );
  const text = own
    ? untag(strings(propertyDef(own, ctx)?.entries ?? []).join(' '))
    : '';
  const said = both.filter(([type]) =>
    (type === 'bonus' ? /\bbonus action\b/i : /(?<!\bbonus )\baction\b/i).test(
      text,
    ),
  );
  return said.length ? said : both;
}

/** The names of the ammunition the file's weapons take, lower case. */
const ammoTaken = new WeakMap<FoundryExportContext, Set<string>>();
function takenAsAmmo(ctx: FoundryExportContext): Set<string> {
  let names = ammoTaken.get(ctx);
  if (!names) {
    names = new Set(
      ['item', 'baseitem']
        .flatMap((prop) => ctx.records?.(prop) ?? [])
        .map((rec) => String(rec.ammoType ?? '').split('|')[0])
        .filter(Boolean)
        .map((name) => name.toLowerCase()),
    );
    ammoTaken.set(ctx, names);
  }
  return names;
}

/**
 * dnd5e's id for a kind of ammunition, or homebrew's own from its name
 * ("thunder shell" → "thunderShell"). A weapon and its ammunition get the
 * same one, which is all dnd5e pairs them by. A firearm's plain "bullet" is
 * dnd5e's.
 */
function ammoId(name: string, firearm: boolean): string {
  const n = name.toLowerCase().trim();
  if (AMMO[n]) return AMMO[n];
  if (firearm && n === 'bullet') return 'firearmBullet';
  return ownId(n);
}

function weaponData(
  r: ItemReading,
  id: string,
  ctx: FoundryExportContext,
  notes: string[],
) {
  const w = r.weapon ?? NO_WEAPON;
  if (!w.damage) notes.push('no damage roll');
  const activities: ActivityData[] = [
    attackActivity(
      0,
      { ownerId: id, activation: { type: 'action', value: 1 } },
      w.ranged ? 'ranged' : 'melee',
      'weapon',
      [],
    ),
  ];
  const attack = activities[0].attack as Record<string, unknown>;
  if (r.attackBonus) attack.bonus = signed(r.attackBonus);
  if (r.critThreshold) attack.critical = { threshold: r.critThreshold };
  const ammo = w.ammoType && ammoId(w.ammoType, r.firearm);
  if (ammo && !AMMO[w.ammoType] && ammo !== 'firearmBullet')
    notes.push(
      `dnd5e has no ammunition type "${w.ammoType}"; it takes the file's own`,
    );
  // Its shots run out, and reloading puts them back.
  const shots = r.charges == null ? r.reload : null;
  if (shots != null) {
    activities[0] = spending(activities[0], 1);
    for (const [type, name] of reloading(w.properties, ctx)) {
      const reload = utilityActivity(activities.length, {
        ownerId: id,
        activation: { type, value: 1 },
      });
      reload.name = name;
      activities.push(spending(reload, -shots));
    }
  }
  return {
    damage: {
      base: w.damage
        ? part(w.damage, w.damage.types)
        : part({ number: 0, die: 0, bonus: '' }, []),
      ...(w.versatile && { versatile: part(w.versatile, []) }),
    },
    range: {
      value: w.range?.normal ?? null,
      long: w.range?.long ?? null,
      units: 'ft',
      reach: null,
    },
    magicalBonus: r.magicalBonus,
    mastery: w.mastery[0] ?? '',
    ...(ammo && { ammunition: { type: ammo } }),
    ...(shots != null && {
      uses: { max: String(shots), spent: 0, recovery: [] },
    }),
    activities: Object.fromEntries(activities.map((a) => [a._id, a])),
  };
}

/** A container's capacity as dnd5e 6 has it: pounds, cubic feet, a count. */
function capacity(c: ItemReading['capacity']) {
  return {
    weight: { value: c?.weight ?? null, units: 'lb' },
    ...(c?.volume != null && {
      volume: { value: c.volume, units: 'cubicFoot' },
    }),
    ...(c?.count != null && { count: c.count }),
  };
}

/** A pack of gear holds what the container it comes in holds (a backpack's
 * 30 pounds): the first of its contents with a capacity, when the export
 * can find that record (`ctx.findItem`). */
function packCapacity(
  item: Entity,
  ctx: FoundryExportContext,
): ItemReading['capacity'] {
  const contents = Array.isArray(item.packContents) ? item.packContents : [];
  for (const c of contents) {
    const ref =
      typeof c === 'string'
        ? c
        : String((c as Record<string, unknown> | null)?.item ?? '');
    const [name, source = ''] = ref.split('|');
    if (!name || !source) continue;
    const rec = ctx.findItem?.(name.trim(), source.trim());
    if (rec?.containerCapacity) return readItem(rec).capacity;
  }
  return null;
}

/** What the items compendium takes: items, base items and generic magic
 * variants (as enchantments, decision 40), not the specific items 5etools
 * makes from a variant for each base item, nor item groups. */
export const itemExported = (rec: Entity): boolean =>
  rec._category !== 'Specific Variant' && !rec._isItemGroup;

/** A tool's uses as ability checks, one per DC ("Pick a Lock/Disarm a Trap"),
 * or one plain check when it states none, as dnd5e's 2014 tools have. */
function toolData(r: ItemReading, id: string) {
  const byDc = new Map<number, string[]>();
  for (const u of r.tool?.uses ?? [])
    byDc.set(u.dc, [...(byDc.get(u.dc) ?? []), toTitleCase(u.name)]);
  const activities = [...byDc].map(([dc, names], n) => ({
    ...activity('check', n, {
      ownerId: id,
      activation: { type: 'action', value: null },
    }),
    name: names.join('/'),
    check: {
      ability: r.tool?.ability ?? '',
      associated: [],
      dc: { calculation: '', formula: String(dc) },
    },
  }));
  if (!activities.length) {
    const named = { music: 'Play Instrument', game: 'Play Game' };
    activities.push({
      ...activity('check', 0, {
        ownerId: id,
        activation: { type: '', value: null },
      }),
      name: named[r.toolKind as keyof typeof named] ?? 'Use Tools',
      check: {
        ability: r.tool?.ability ?? '',
        associated: [],
        dc: { calculation: '', formula: '' },
      },
    });
  }
  return {
    ...(r.tool?.ability && { ability: r.tool.ability }),
    activities: Object.fromEntries(activities.map((a) => [a._id, a])),
  };
}

/** The consumables dnd5e's compendia give a plain "Use" when they do
 * nothing else. */
const USED = ['potion', 'trinket', 'food'];

/** A consumable's activities, each using it up. */
function consumeActivities(
  id: string,
  activities: ActivityData[],
): Record<string, ActivityData> {
  return Object.fromEntries(
    activities.map((a) => [
      a._id,
      {
        ...a,
        consumption: {
          ...(a.consumption as object),
          targets: [{ type: 'itemUses', target: '', value: '1', scaling: {} }],
        },
      },
    ]),
  );
}

/**
 * An item's bonuses as one effect: carried (a cloak's +1 to AC), or applied
 * when it's used up (a potion), by its first activity or one that uses it.
 */
function bonusEffects(
  id: string,
  r: ItemReading,
  item: Entity,
  system: Record<string, unknown>,
  ctx: FoundryExportContext,
  notes: string[],
): EffectData[] {
  const b = readItemBonuses(item);
  notes.push(...b.notes);
  // A weapon's or its ammunition's bonus is the item's own.
  const own = !!system.damage || r.category === 'ammunition';
  const changes = [
    ...itemEffectChanges(b, notes),
    ...(own ? [] : rollChanges(readItemRolls(item, notes), notes)),
  ];
  if (!changes.length) return [];
  // A container has no activity to apply them.
  if (!b.used || system.capacity) {
    notes.push(...limitedNotes(changes));
    return itemEffects(id, r.name, changes, true);
  }
  const effect = itemEffect(id, r.name, changes, false);
  const acts = (system.activities ?? {}) as Record<string, ActivityData>;
  // A cast activity can't apply an effect (dnd5e's cast schema has no `effects`).
  const first = Object.values(acts).find(
    (a) => !ACTIVITY_REMOVED[a.type as ActivityType]?.includes('effects'),
  );
  if (first) first.effects = [{ _id: effect._id }];
  else {
    const use = utilityActivity(
      Object.keys(acts).length,
      {
        ownerId: id,
        activation: {
          // Drinking a potion is a bonus action under the 2024 rules.
          type:
            ctx.rules === '2024' && r.category === 'potion'
              ? 'bonus'
              : 'action',
          value: null,
        },
      },
      [effect._id],
    );
    system.activities = { ...acts, ...consumeActivities(id, [use]) };
  }
  return [effect];
}

/** What a weapon or armor takes from its base item. Not its price: a magic
 * item's isn't its base's. */
const FROM_BASE = [
  'weaponCategory',
  'dmg1',
  'dmg2',
  'dmgType',
  'property',
  'mastery',
  'range',
  'ammoType',
  'firearm',
  'reload',
  'ac',
  'strength',
  'stealth',
  'weight',
];

/**
 * An item whose numbers are only in the base item it names (`baseItem:
 * "maul|phb"`, no damage or Armor Class of its own), with that item's; the
 * record's own fields win. One with its own dice still takes the base's
 * mastery when it names none. Unchanged when it has its own, or the export
 * can't find the base (`ctx.findItem`).
 */
function withBase(item: Entity, ctx: FoundryExportContext): Entity {
  if (
    typeof item.baseItem !== 'string' ||
    item.ac != null ||
    (item.dmg1 && item.mastery)
  )
    return item;
  const [name, source = 'phb'] = item.baseItem.split('|');
  const base = ctx.findItem?.(name.trim(), source.trim() || 'phb');
  if (item.dmg1)
    return base?.mastery ? { ...item, mastery: base.mastery } : item;
  if (!base || (!base.dmg1 && base.ac == null)) return item;
  const own = Object.fromEntries(
    Object.entries(item).filter(([, v]) => v != null),
  );
  return {
    ...Object.fromEntries(
      FROM_BASE.filter((k) => base[k] != null).map((k) => [k, base[k]]),
    ),
    ...own,
  } as Entity;
}

/** Whether a wonder things are kept in is a container. dnd5e gives those no
 * uses or activities, so one with any of them stays equipment. Effects any
 * item can carry, a container's while it's equipped. */
const keepsThings = (
  r: ItemReading,
  item: Entity,
  ctx: FoundryExportContext,
): boolean =>
  r.stores &&
  r.charges == null &&
  r.uses == null &&
  !r.limit &&
  !item.attachedSpells &&
  !ctx.sideDataActivities;

/** An item's document id (a journal's `{@item}` link finds it). */
export const itemId = (source: string, name: string): string =>
  stableId(`item:${source}:${name}`);

export function itemToFoundry(
  record: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  if (isGenericVariant(record)) return variantToFoundry(record, ctx);
  const item = withBase(record, ctx);
  const r = readItem(item);
  const id = itemId(r.source, r.name);
  const notes = [...r.notes];
  // The type the file's side data asks for (`type`), else what it is.
  const [type, value] =
    askedType(r, ctx.sideDataType) ??
    (keepsThings(r, item, ctx) ? ['container', ''] : docType(r));
  const equippable = type !== 'loot';
  const system: Record<string, unknown> = {
    description: {
      value: renderEntry(r.entries as never, 'foundry'),
      chat: '',
    },
    source: {
      book: ctx.source.abbreviation || ctx.source.json,
      page: r.page != null ? String(r.page) : '',
      custom: '',
      rules: ctx.rules,
      revision: 1,
      license: '',
    },
    identifier: slugify(r.name),
    quantity: r.quantity,
    weight: { value: r.weight ?? 0, units: 'lb' },
    price: price(r.priceCp),
    rarity: r.rarity,
    properties: properties(r, ctx, notes),
  };
  if (type !== 'container')
    system.type =
      type === 'consumable'
        ? {
            value,
            subtype: takenAsAmmo(ctx).has(r.name.toLowerCase())
              ? ammoId(r.name, r.ammoKind === 'firearm bullet')
              : value === 'poison' && r.poisonTypes.length === 1
                ? r.poisonTypes[0]
                : (AMMO[r.ammoKind] ?? ''),
          }
        : type === 'loot'
          ? { value }
          : { value, baseItem: baseItem(r, type, ctx) };
  // dnd5e's containers have no uses or activities (ContainerData has no ActivitiesTemplate).
  const usable = type !== 'container';
  if (equippable) {
    system.attunement = r.attunement;
    if (usable) system.uses = itemUses(r, type, notes);
    else if (r.charges != null || r.uses != null)
      notes.push("its charges are left out: dnd5e's containers have no uses");
  }
  if (r.attunementBy)
    notes.push(
      `attunement is limited (${r.attunementBy}); dnd5e doesn't check who attunes`,
    );
  if (type === 'weapon') Object.assign(system, weaponData(r, id, ctx, notes));
  if (type === 'tool') Object.assign(system, toolData(r, id));
  if (r.category === 'ammunition' && type === 'consumable' && r.magicalBonus)
    system.magicalBonus = r.magicalBonus;
  if (type === 'consumable' && r.healing)
    system.activities = consumeActivities(id, [
      // Drinking a potion is a bonus action under the 2024 rules.
      healActivity(
        0,
        {
          ownerId: id,
          activation: {
            type:
              ctx.rules === '2024' && r.category === 'potion'
                ? 'bonus'
                : 'action',
            value: 1,
          },
        },
        damagePart(r.healing),
      ),
    ]);
  if (r.armor)
    Object.assign(system, {
      armor: {
        value: r.armor.ac,
        dex: r.armor.dexCap,
        magicalBonus: r.magicalBonus,
      },
      strength: r.armor.strength,
    });
  if (type === 'container')
    system.capacity = capacity(r.capacity ?? packCapacity(item, ctx));

  // The spells it casts, after the activities it already has.
  const own = (system.activities ?? {}) as Record<string, ActivityData>;
  const spells = itemSpellActivities(
    id,
    readItemSpells(item),
    ctx,
    Object.keys(own).length,
    r.charges != null,
  );
  notes.push(...spells.notes);
  if (spells.activities.length && !usable)
    notes.push(
      "the spells it casts are left out: dnd5e's containers have no activities",
    );
  else if (spells.activities.length)
    system.activities = {
      ...own,
      ...Object.fromEntries(spells.activities.map((a) => [a._id, a])),
    };
  if (spells.uses && equippable && usable && type !== 'consumable')
    system.uses = spells.uses;
  else if ((r.limit || r.uses != null) && usable && type !== 'consumable') {
    // Spells with a count of their own are what the text limits; a lone one
    // without (and not at will) spends the item's. A named property's own
    // limit has nothing to do with them.
    const casts = spells.activities;
    const uses = (a: ActivityData) => a.uses as { max?: string } | undefined;
    const will = (item.attachedSpells as Record<string, unknown> | undefined)
      ?.will;
    if (casts.some((a) => uses(a)?.max)) {
      if (r.limit && !r.limit.apart)
        system.uses = { max: '', spent: 0, recovery: [] };
    } else if (
      casts.length === 1 &&
      !will &&
      !Object.keys(own).length &&
      r.limit?.apart !== 'all'
    )
      system.activities = {
        [casts[0]._id as string]: spending(casts[0], 1),
      };
  }

  const effects = bonusEffects(id, r, item, system, ctx, notes);
  let light = lightEffect(id, r.name, r.light);
  // A potion, trinket or food with nothing else to do is used up by a plain
  // "Use", as dnd5e's own are; not when its side data gives it activities.
  if (
    type === 'consumable' &&
    USED.includes(value) &&
    !ctx.sideDataActivities &&
    !Object.keys((system.activities ?? {}) as object).length
  ) {
    const use = utilityActivity(0, {
      ownerId: id,
      activation: {
        // Drinking a potion is a bonus action under the 2024 rules.
        type: ctx.rules === '2024' && value === 'potion' ? 'bonus' : 'action',
        value: null,
      },
    });
    use.name = 'Use';
    // A torch or candle burns, and shines, as long as its text says.
    if (r.burns) {
      use.duration = {
        ...(use.duration as object),
        value: String(r.burns.value),
        units: r.burns.unit,
      };
      if (light) {
        light = { ...light, name: `${r.name}: light`, transfer: false };
        light.disabled = false;
        use.effects = [{ _id: light._id }];
      }
    }
    system.activities = consumeActivities(id, [use]);
  }
  if (light) {
    effects.push(light);
    if (light.disabled) notes.push(...limitedNotes(lightChanges(r.light)));
  }
  const data = {
    _id: id,
    name: r.name,
    type,
    system,
    effects,
    flags: {
      [FLAG_SCOPE]: { source: r.source, name: r.name, exporter: 'item@1' },
      // The level a scroll's spell is cast at, as dnd5e's own scrolls have it.
      ...(r.scrollLevel != null && {
        dnd5e: { spellLevel: { value: r.scrollLevel, base: r.scrollLevel } },
      }),
    },
  };
  const retyped = retypeLoot(data, r);
  if (retyped) notes.push(retyped);
  guardMagic(data);
  return { name: r.name, data, notes };
}

/** Whether an activity spends the item's own uses. */
function spendsOwnUses(a: ActivityData): boolean {
  const targets = (a.consumption as { targets?: unknown[] } | undefined)
    ?.targets;
  return (Array.isArray(targets) ? targets : []).some((t) => {
    const x = (t ?? {}) as Record<string, unknown>;
    if (x.type !== 'itemUses' || x.target) return false;
    const v = String(x.value ?? '1').trim();
    return !v.startsWith('-') && v !== '0';
  });
}

/**
 * dnd5e gives loot no activities (decision 53): an item that would be loot
 * but has one (from its side data, or the spells it casts) is written as
 * a consumable when using it spends it, else as equipment; a trinket
 * either way. Spent: an activity spends the item's own uses, it has one
 * use or is destroyed when its uses run out (side data), or 5etools marks
 * it consumed. A lamp or lantern is equipment: what it spends is its oil. As a consumable it isn't destroyed when its uses run out
 * unless its side data says so (decision 61). What its prose says isn't
 * read (the intake's to judge).
 * In place; returns the note, or undefined when it stays as it is.
 */
export function retypeLoot(
  data: { type: string; system: Record<string, unknown> },
  r: ItemReading,
): string | undefined {
  if (data.type !== 'loot') return undefined;
  const system = data.system;
  const acts = Object.values(
    (system.activities ?? {}) as Record<string, ActivityData>,
  );
  if (!acts.length) return undefined;
  const uses =
    system.uses && typeof system.uses === 'object'
      ? (system.uses as Record<string, unknown>)
      : undefined;
  const used =
    r.consumable ||
    // A lamp spends the oil in it, not itself.
    (!r.burnsOil && acts.some((a) => spendsOwnUses(a))) ||
    uses?.autoDestroy === true ||
    (!r.burnsOil && String(uses?.max ?? '') === '1');
  const type: DocType = used ? 'consumable' : 'equipment';
  data.type = type;
  system.type =
    type === 'consumable'
      ? { value: 'trinket', subtype: '' }
      : { value: 'trinket', baseItem: '' };
  system.attunement = r.attunement;
  // Its own uses (side data's over ours). Gear that was loot isn't
  // destroyed when its uses run out (caltrops are picked back up), unless
  // its side data says so (decision 61).
  const merged: Record<string, unknown> = {
    ...itemUses(r, type, []),
    ...(uses ?? {}),
  };
  if (type === 'consumable') merged.autoDestroy = uses?.autoDestroy === true;
  system.uses = merged;
  return used
    ? 'written as a consumable (trinket), not loot: dnd5e gives loot no activities, and using it spends it'
    : 'written as equipment (trinket), not loot: dnd5e gives loot no activities';
}
