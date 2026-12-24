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
import {
  ITEM_WAITS,
  heldVolume,
  passesFor,
  readItem,
  wieldedAs,
  type ItemCategory,
  type ItemReading,
} from '../read/item.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import { readExtraDamage } from '../read/item-damage.ts';
import { readItemRolls } from '../read/item-rolls.ts';
import { readItemSpells } from '../read/item-spells.ts';
import {
  itemText,
  limitedPassages,
  limitsOnOutcome,
  spellCost,
  readItemPowers,
  type ItemPower,
} from '../read/item-text.ts';
import { sentences, strings, untag } from '../read/text.ts';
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
  bonusEffectId,
  itemEffect,
  itemEffectChanges,
  itemEffects,
  lightChanges,
  lightEffect,
  limitedNotes,
  rollChanges,
} from './item-effects.ts';
import { lightButton, LIT } from './item-light.ts';
import { applyTimed, applyUseTimed, limitEffect } from './item-timed.ts';
import { itemSpellActivities, settleCasts } from './item-spells.ts';
import {
  extraDamageAttacks,
  hasCharges,
  isUse,
  payment,
  textActivities,
  besideCasts,
  idleNotes,
  turnNotes,
  unpaidNote,
  unpaidSaves,
  spending,
  spendingOwn,
  spendsOwnUses,
  textOnlyNotes,
  unreadNotes,
  type TextActivities,
  type Uses,
} from './item-text.ts';
import { timePool } from '../read/item-held.ts';
import { regainButtons } from './item-regain.ts';
import { escapeHtml } from '../../core/print/html.ts';
import { isGenericVariant, variantToFoundry } from './magic-variant.ts';
import { itemDescription } from './item-description.ts';
import { stableId } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import { baseItemId, baseWeaponCategory } from './traits.ts';
import type {
  ExportedDocument,
  FoundryExportContext,
  TextReading,
} from './types.ts';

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
    explosive: ['consumable', 'ammo'],
    container: ['container', ''],
    gem: ['loot', 'gem'],
    art: ['loot', 'art'],
    treasure: ['loot', 'treasure'],
    tradeGood: r.wonder ? ['equipment', 'wondrous'] : ['loot', 'trade'],
    // An arcane focus that is a wand or a rod is one to dnd5e.
    focus: [
      'equipment',
      /\b(wand|rod)\b/i.exec(r.name)?.[1].toLowerCase() ?? 'trinket',
    ],
    // One with charges or a count of uses stays when they're spent; dnd5e
    // would delete a consumable. A jar goes with its last dose.
    wondrous:
      r.emptied || (r.consumable && r.charges == null && r.uses == null)
        ? ['consumable', r.bottled ? 'potion' : 'trinket']
        : ['equipment', 'wondrous'],
    // Gear with uses that run out (a kit's ten) is used up too.
    gear:
      r.consumable || r.uses != null
        ? ['consumable', r.bottled ? 'potion' : 'trinket']
        : r.worn
          ? ['equipment', 'clothing']
          : // Loot has no button to light it with.
            r.light && LIT.test(r.light.when)
            ? ['equipment', 'trinket']
            : r.wonder
              ? ['equipment', 'wondrous']
              : ['loot', 'gear'],
    mount: ['loot', ''],
    vehicle: ['loot', ''],
    // A magic item of no kind still has to be worn or attuned to.
    other: r.material
      ? ['loot', 'material']
      : r.consumable && r.charges == null
        ? ['consumable', r.bottled ? 'potion' : 'trinket']
        : r.magical
          ? ['equipment', '']
          : ['loot', ''],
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
  // The 2014 rules' names for it: dnd5e has one bullet for any firearm.
  'modern bullet': 'firearmBullet',
  'renaissance bullet': 'firearmBullet',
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
  if (r.metals.includes('adamantine')) out.push('ada');
  if (r.metals.includes('silvered') && r.weapon) out.push('sil');
  if (r.magical) out.push('mgc');
  return [...new Set(out)];
}

/** An item's uses: its charges and when they come back, the uses its text
 * states or limits, or one for a consumable. */
export function itemUses(r: ItemReading, type: DocType, notes: string[]) {
  // By its text, where the record gives no time dnd5e has.
  const told = r.recovers.map(({ period, amount, lost }) =>
    lost
      ? { period, type: 'loseAll' }
      : amount && amount !== String(r.charges ?? r.uses)
        ? { period, type: 'formula', formula: amount }
        : { period, type: 'recoverAll' },
  );
  // Charges lost every day are ones it is given in use: it has none yet.
  const none = (max: number) => (r.recovers.some((t) => t.lost) ? max : 0);
  if (r.charges != null) {
    if (told.length && !PERIOD[r.recharge?.period ?? ''])
      return { max: String(r.charges), spent: none(r.charges), recovery: told };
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
      recovery: told,
      ...(type === 'consumable' && { autoDestroy: true }),
    };
  if (type !== 'consumable' && r.limit) {
    const { max, period, amount } = r.limit;
    // Charges only its text counts ("up to 5 charges").
    if (!period && !r.limit.waits && told.length && max !== '@prof')
      return { max: String(max), spent: none(max), recovery: told };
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
  unmodified: false,
};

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
  // dnd5e adds the ability modifier to a weapon's own damage and to nothing
  // else, so one without it has its damage on the attack (2026-12-23,
  // decision 108). The magic bonus goes there with it; "+ 0" keeps the roll
  // whole when that is blank.
  if (w.unmodified && w.damage)
    activities[0].damage = {
      ...(activities[0].damage as object),
      includeBase: false,
      parts: [
        {
          ...part(w.damage, w.damage.types),
          bonus: `${w.damage.bonus ? `${w.damage.bonus} + ` : ''}@item.magicalBonus + 0`,
        },
      ],
    };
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
  readings: TextReading[],
): EffectData[] {
  const b = readItemBonuses(item);
  notes.push(...b.notes);
  for (const quote of b.standing?.quotes ?? [])
    readings.push({ what: 'effect', effect: bonusEffectId(id), quote });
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

/**
 * An item its text says can be wielded as a weapon the rules have, as that
 * weapon: its dice and properties, the bonus the text gives. An instrument
 * stays a tool (2026-12-22, decision 100), and one whose side data asks
 * for a type is that type. Undefined when the text says no such thing or the
 * export can't find the weapon.
 */
function asWeapon(
  item: Entity,
  ctx: FoundryExportContext,
): { item: Entity; quote: string } | undefined {
  if (ctx.sideDataType || readItem(item).category === 'tool') return undefined;
  const said = wieldedAs(item);
  if (!said || !baseWeaponCategory(said.weapon)) return undefined;
  const source = ctx.rules === '2024' ? 'xphb' : 'phb';
  const base = ctx.findItem?.(said.weapon, source);
  if (!base?.dmg1) return undefined;
  const { weight: _, ...own } = Object.fromEntries(
    FROM_BASE.filter((k) => base[k] != null).map((k) => [k, base[k]]),
  );
  return {
    item: {
      ...own,
      ...item,
      weapon: true,
      baseItem: `${said.weapon}|${source}`,
      ...(said.bonus &&
        item.bonusWeapon == null && { bonusWeapon: said.bonus }),
    } as Entity,
    quote: said.quote,
  };
}

/**
 * The magic item another passes for, whose type it takes: before it is
 * identified, players shouldn't know it is something different
 * (2026-12-22, decision 103). Only a magic one: what looks like an ordinary
 * lock is known for more once anyone looks at its magic.
 */
function lookAlike(
  record: Entity,
  ctx: FoundryExportContext,
): LookAlike | undefined {
  const said = record.rarity ? passesFor(record) : null;
  if (!said) return undefined;
  const item = ctx.findItem?.(said.name, said.source);
  // One the export can't find still gives its name, when the text says even
  // identifying it is no help.
  if (!item)
    return /\bidentif/i.test(said.quote)
      ? { name: toTitleCase(said.name), quote: said.quote }
      : undefined;
  const r = readItem(item);
  return r.magical ? { name: r.name, item, r, quote: said.quote } : undefined;
}
interface LookAlike {
  name: string;
  quote: string;
  item?: Entity;
  r?: ItemReading;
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
  !ctx.sideDataActivities &&
  !ctx.sideDataAdds;

/** The type an item that passes for another is written as: the other's. */
const lookType = (
  { item, r }: LookAlike,
  ctx: FoundryExportContext,
): [DocType, string] | undefined =>
  !item || !r
    ? undefined
    : keepsThings(r, item, {
          ...ctx,
          sideDataActivities: false,
          sideDataAdds: false,
        })
      ? ['container', '']
      : docType(r);

/** Who may attune to it, which dnd5e has no field for, above its text as the
 * official compendia have it; '' when anyone may. */
export const attunementLine = (by: string): string => {
  const who = /^(?:requires attunement )?(by .+)$/i.exec(by.trim())?.[1];
  return who ? `<p><em>Requires attunement ${escapeHtml(who)}</em></p>` : '';
};

/** An item's document id (a journal's `{@item}` link finds it). */
export const itemId = (source: string, name: string): string =>
  stableId(`item:${source}:${name}`);

export function itemToFoundry(
  record: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  if (isGenericVariant(record)) return variantToFoundry(record, ctx);
  const wielded = asWeapon(record, ctx);
  const item = withBase(wielded?.item ?? record, ctx);
  const r = readItem(item);
  const id = itemId(r.source, r.name);
  const notes = [...r.notes];
  // The type the file's side data asks for (`type`), else what it is.
  const other = lookAlike(record, ctx);
  const [type, value] =
    askedType(r, ctx.sideDataType) ??
    (other && lookType(other, ctx)) ??
    (keepsThings(r, item, ctx) ? ['container', ''] : docType(r));
  const equippable = type !== 'loot';
  const tags = properties(r, ctx, notes);
  // A wonder that turned out to be a container.
  if (type === 'container' && r.sameWeight && !r.capacity)
    tags.push('weightlessContents');
  const system: Record<string, unknown> = {
    description: {
      value: attunementLine(r.attunementBy) + itemDescription(id, r.entries),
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
    properties: tags,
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
  if (type === 'container' && r.limit)
    notes.push(
      'how often it can be used is left out: dnd5e gives containers no uses',
    );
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
    system.capacity = capacity(
      r.capacity ??
        packCapacity(item, ctx) ??
        (other && {
          weight: null,
          volume: heldVolume(item),
          count: null,
          weightless: r.sameWeight,
        }) ??
        null,
    );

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
      !castFreely(item) &&
      // A weapon's own attack takes nothing of its uses.
      Object.values(own).every((a) => a.type === 'attack') &&
      r.limit?.apart !== 'all' &&
      // "Once per turn" is about what its hits do.
      r.limit?.period !== 'turn'
    ) {
      const [cast] = casts;
      const pays = spellCost(item);
      if (pays)
        system.activities = {
          ...own,
          [cast._id as string]:
            'spends' in pays
              ? spending(cast, pays.spends)
              : spendingOwn(cast, pays.limit),
        };
      // Each of them counts its own.
      if (pays && 'limit' in pays)
        system.uses = { max: '', spent: 0, recovery: [] };
      // The limit is on something else the item does.
      if (!pays)
        notes.push(
          `${CAST_TAKES_NONE}: its text gives them to something else it does`,
        );
    }
  }

  const readings: TextReading[] = [wielded, other].flatMap((t) =>
    t ? [{ what: 'type', field: 'type', quote: t.quote }] : [],
  );
  // What players see until the GM has it identified.
  if (other)
    system.unidentified = {
      name: other.name,
      ...(other.r && {
        description: renderEntry(other.r.entries as never, 'foundry'),
      }),
    };
  if (r.rolled?.quote && usable)
    readings.push({
      what: 'uses',
      field: 'system.uses',
      quote: r.rolled.quote,
      assumed: `rolled once (${r.rolled.dice})`,
    });
  const effects = bonusEffects(id, r, item, system, ctx, notes, readings);
  const text = usable ? fromItsText(id, r, item, type, system, ctx) : undefined;
  if (text) {
    effects.push(...text.effects);
    notes.push(...text.notes);
  }
  // What a button gives for a time. Something used up has one use, below.
  if (text && type !== 'consumable' && !ctx.sideDataAdds) {
    const timed = applyUseTimed(
      id,
      r.name,
      item,
      system.activities as Record<string, ActivityData>,
      { effects, notes, uses: text.readings },
    );
    effects.splice(0, effects.length, ...timed.effects);
    notes.splice(0, notes.length, ...timed.notes);
    readings.push(...timed.readings);
  }
  // The spells nothing pays for yet.
  if (usable && spells.of.size) {
    const settled = settleCasts(item, spells.of, {
      activities: (system.activities ?? {}) as Record<string, ActivityData>,
      uses: system.uses as Uses | undefined,
      stated: r.charges == null && r.uses == null,
      consumed: type === 'consumable',
      notes,
    });
    system.activities = settled.activities;
    // Side data that brings its own activities may count on ours.
    if (settled.uses && !ctx.sideDataActivities) system.uses = settled.uses;
    notes.push(...settled.notes);
    const none = notes.findIndex((n) => n.startsWith(CAST_TAKES_NONE));
    if (
      none >= 0 &&
      [...spells.of.keys()].every((k) => !!paysOf(settled.activities[k]).length)
    )
      notes.splice(none, 1);
  }
  // What limits its spells or buttons that none of them holds.
  const pressed = Object.values(
    (system.activities ?? {}) as Record<string, ActivityData>,
  );
  if (
    usable &&
    type !== 'consumable' &&
    !ctx.sideDataActivities &&
    pressed.some((a) => a.type !== 'attack')
  ) {
    const told = limitsOnOutcome(item).filter(
      (s) => !notes.some((n) => n.includes(s)),
    );
    notes.push(
      ...textOnlyNotes(told),
      ...idleNotes(item, notes, system.uses as Uses | undefined, pressed),
    );
  }
  if (usable && type !== 'consumable' && !ctx.sideDataActivities)
    notes.push(
      ...turnNotes(item, notes, system.uses as Uses | undefined, pressed),
    );
  // The one use the text gives is on what has it, not on the item.
  const gone = notes.findIndex((n) => n.endsWith(ITEM_WAITS));
  if (gone >= 0 && !(system.uses as { max?: string } | undefined)?.max)
    notes.splice(gone, 1);
  // The minutes a property works before it needs a rest, for the player to
  // count down: no button of ours spends time.
  const pool =
    usable && ['equipment', 'weapon', 'tool'].includes(type)
      ? timePool(item)
      : undefined;
  if (pool && !(system.uses as { max?: string } | undefined)?.max) {
    system.uses = {
      max: String(pool.max),
      spent: 0,
      recovery: [{ period: pool.period, type: 'recoverAll' }],
    };
    notes.push(
      `its uses are the ${pool.words} it works in all, counted in seconds as dnd5e's own compendium does (a round is 6)`,
    );
    readings.push({ what: 'uses', field: 'system.uses', quote: pool.quote });
  }
  // What gives its charges back, or adds to them, when it isn't time.
  if (
    ['equipment', 'weapon', 'tool'].includes(type) &&
    !ctx.sideDataActivities &&
    !ctx.sideDataAdds
  ) {
    const now = (system.activities ?? {}) as Record<string, ActivityData>;
    const regain = regainButtons(id, item, system.uses as never, now);
    // An action that only gives them back is that button's, not a second one.
    for (const [i, { quote }] of regain.readings.entries()) {
      const told = text?.readings ?? [];
      const at = told.findIndex(
        (x) =>
          x.what === 'use' &&
          x.quote === quote &&
          now[x.activity ?? '']?.type === 'utility',
      );
      if (at < 0) continue;
      const [same] = told.splice(at, 1);
      regain.activities[i].activation = now[same.activity!].activation;
      delete now[same.activity!];
    }
    if (regain.activities.length)
      system.activities = {
        ...now,
        ...Object.fromEntries(regain.activities.map((a) => [a._id, a])),
      };
    if (regain.spent != null)
      system.uses = { ...(system.uses as object), spent: regain.spent };
    readings.push(...regain.readings);
  }
  let light = lightEffect(id, r.name, r.light);
  // A potion, trinket or food with nothing else to do is used up by a plain
  // "Use", as dnd5e's own are, and so is one whose text only says what comes
  // of drinking it; not when its side data gives it activities.
  const nothing =
    !ctx.sideDataAdds &&
    !Object.keys((system.activities ?? {}) as object).length;
  if (
    !ctx.sideDataActivities &&
    (type === 'consumable'
      ? text?.wantsUse ||
        ((USED.includes(value) || r.category === 'explosive') && nothing)
      : // A jar of so many doses keeps the button that takes one.
        usable && r.consumable && r.rolled && nothing)
  ) {
    const base = {
      ownerId: id,
      activation: {
        // Drinking a potion is a bonus action under the 2024 rules.
        type: ctx.rules === '2024' && value === 'potion' ? 'bonus' : 'action',
        value: null,
      },
    };
    // A dose from a jar of so many heals as one alone does.
    const use =
      type !== 'consumable' && r.healing
        ? healActivity(0, base, damagePart(r.healing))
        : utilityActivity(0, base);
    if (use.type === 'utility') use.name = 'Use';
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
    system.activities = {
      ...consumeActivities(id, [use]),
      ...((system.activities ?? {}) as object),
    };
  }
  // What using it up gives for a time, or how long what its record gives
  // lasts, when only the text says so.
  if (!ctx.sideDataActivities && !ctx.sideDataAdds && !r.burns) {
    const acts = (system.activities ?? {}) as Record<string, ActivityData>;
    const lasts =
      effects.length === 1 ? limitEffect(item, effects[0], acts) : undefined;
    if (lasts) readings.push(lasts);
    const timed =
      type === 'consumable' && USED.includes(value) && !effects.length
        ? applyTimed(id, r.name, item, acts)
        : undefined;
    if (timed) {
      effects.push(timed.effect);
      readings.push(...timed.readings);
    }
  }
  // Not gone before what comes of using it can be used.
  if (text?.outlasts && (system.uses as { autoDestroy?: boolean }).autoDestroy)
    system.uses = { ...(system.uses as object), autoDestroy: false };
  if (light) effects.push(light);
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
  if (!ctx.sideDataActivities) lightButton(data as never, r);
  if (light?.disabled) notes.push(...limitedNotes(lightChanges(r.light)));
  guardMagic(data);
  const fromText = [...readings, ...(text?.readings ?? [])];
  return {
    name: r.name,
    data,
    notes,
    ...(fromText.length && { fromText }),
  };
}

/** Eaten or drunk: that is what using it is. */
const SWALLOWED =
  /\b(?:drinks?|drinking|eats?|eating|ingests?|ingested|swallows?|consumes?)\b/i;

/**
 * What only the item's text has it do (`item-text.ts`), added to `system`
 * beside the activities its fields gave. Not when the file's side data gives
 * its activities. What a consumable's one use already does (heals, applies
 * its effect, burns) isn't written twice.
 */
function fromItsText(
  id: string,
  r: ItemReading,
  item: Entity,
  type: DocType,
  system: Record<string, unknown>,
  ctx: FoundryExportContext,
):
  | (TextActivities & {
      /** It still wants the plain "Use" that uses it up. */
      wantsUse?: boolean;
      /** It has something to use after it is used up. */
      outlasts?: boolean;
    })
  | undefined {
  if (ctx.sideDataActivities) return undefined;
  const own = (system.activities ?? {}) as Record<string, ActivityData>;
  const acts = Object.values(own);
  const goes = type === 'consumable' && r.category !== 'ammunition';
  // A jar outlasts one use of it: each takes a dose.
  const consumed = goes && !r.emptied;
  const extra = extraDamage(id, r, item, system);
  const does = (p: ItemPower) => !!(p.save || p.check || p.damage || p.attack);
  const read = readItemPowers(item, {
    portion: r.portion,
    dealt: extra.map((t) => t.quote),
    swallowed: goes && SWALLOWED.test(itemText(item)),
  });
  const notes = [...unreadNotes(read.unread), ...textOnlyNotes(read.noted)];
  let powers = besideCasts(read.powers, acts).filter(
    (p) =>
      does(p) ||
      // Plain gear to use or study is the model's to judge
      // (2026-12-22).
      (type !== 'loot' &&
        !(goes && acts.length) &&
        // A lamp's own button lights it.
        !r.burns &&
        // Its reload is there already.
        !(r.reload != null && /\breload/i.test(p.quote))),
  );
  // Several ways to use a thing that is used up once: which does it?
  const using = powers.filter((p) => isUse(p) && !p.later);
  const several = consumed && using.length > 1;
  if (several) {
    // The plain "Use" does; what else it gives comes after.
    powers = powers
      .filter((p) => !using.includes(p))
      .map((p) => ({ ...p, later: true as const }));
    notes.push(
      ...unreadNotes(
        using.slice(1).map((p) => ({ what: 'a second use', quote: p.quote })),
      ),
    );
  }
  if (!powers.length)
    return extra.length || notes.length
      ? { activities: [], effects: [], notes, readings: extra }
      : undefined;
  // Loot has no uses until its activities make it gear.
  const uses = (
    type === 'loot' ? itemUses(r, 'equipment', []) : system.uses
  ) as { max?: string; recovery?: { period?: string }[] } | undefined;
  const taken = acts.some((a) => spendsOwnUses(a));
  const unpaid = consumed
    ? []
    : unpaidSaves(powers, {
        max: uses?.max ?? '',
        turn: uses?.recovery?.[0]?.period === 'turn',
        // One the text states may be another property's.
        stated: r.charges == null && r.uses == null,
        taken,
      });
  notes.push(...unreadNotes(unpaid.map(unpaidNote)));
  // They stay, free, with that note.
  if (!powers.length)
    return { activities: [], effects: [], notes, readings: extra };
  const pay = payment(powers, {
    charges: hasCharges(r, itemText(item)),
    max: uses?.max ?? '',
    turn: uses?.recovery?.[0]?.period === 'turn',
    limited: limitedPassages(item),
    taken,
  });
  const now = (system.activities ?? {}) as Record<string, ActivityData>;
  const wantsUse = goes && !acts.length && powers.every((p) => p.later);
  const text = textActivities(
    id,
    powers,
    r,
    ctx,
    Object.keys(now).length + (wantsUse ? 1 : 0),
    { ...pay, itself: consumed && !taken },
  );
  // Every property that has a limit counts its own.
  if (pay.own) system.uses = { max: '', spent: 0, recovery: [] };
  system.activities = {
    ...now,
    ...Object.fromEntries(text.activities.map((a) => [a._id, a])),
  };
  return {
    ...text,
    notes: [...notes, ...text.notes],
    readings: [...extra, ...text.readings],
    wantsUse,
    outlasts: goes && text.activities.some((a) => !spendsOwnUses(a)),
  };
}

/** The damage a weapon's or its ammunition's text adds to its own, in
 * `system`: on its attacks, or ammunition's own damage, which dnd5e adds to
 * the attack that fires it. */
function extraDamage(
  id: string,
  r: ItemReading,
  item: Entity,
  system: Record<string, unknown>,
): TextReading[] {
  if (!r.weapon && r.category !== 'ammunition') return [];
  const extras = readExtraDamage(item);
  if (!extras.length) return [];
  if (!r.weapon) {
    const [e] = extras;
    // One damage is all ammunition has, and nothing tells its targets apart.
    if (extras.length > 1 || e.when) return [];
    system.damage = { base: damagePart(e.roll), replace: false };
    return [{ what: 'damage', field: 'system.damage.base', quote: e.quote }];
  }
  const own = (system.activities ?? {}) as Record<string, ActivityData>;
  const attack = Object.values(own).find((a) => a.type === 'attack');
  if (!attack) return [];
  const made = extraDamageAttacks(
    id,
    r.name,
    extras,
    attack,
    Object.keys(own).length,
  );
  system.activities = {
    ...own,
    [attack._id]: made.attack,
    ...Object.fromEntries(made.more.map((a) => [a._id, a])),
  };
  return made.readings;
}

const CAST_TAKES_NONE = "casting its spell takes none of the item's uses";
const paysOf = (a: ActivityData | undefined): unknown[] =>
  (a?.consumption as { targets?: unknown[] } | undefined)?.targets ?? [];

/** Whether its text says the spell can be cast at will: that spends nothing. */
const castFreely = (item: Entity): boolean =>
  sentences(strings(item.entries ?? []).join(' ')).some(
    (s) => /\{@spell /.test(s) && /\bat will\b/i.test(s),
  );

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
  // Charges, or a use that comes back, outlast one use of it.
  const lasts = r.charges != null || !!r.limit;
  const used =
    r.consumable ||
    // A lamp spends the oil in it, not itself.
    // Nor does a device spend itself with its charges.
    (!r.burnsOil && !lasts && acts.some((a) => spendsOwnUses(a))) ||
    uses?.autoDestroy === true ||
    (!r.burnsOil && String(uses?.max ?? '') === '1' && !lasts);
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
