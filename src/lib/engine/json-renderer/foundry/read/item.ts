// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item.ts — a site item's statistics, as data.
 *
 * INTENT
 *   What every export format needs from an item: what kind of thing it is
 *   (a weapon, armor, a potion, a tool, a container…), its price, weight,
 *   rarity and attunement, a weapon's damage, range, properties and mastery,
 *   armor's Armor Class and what it asks of the wearer, a magic bonus, and
 *   charges. Read once from the record's fields; a writer maps the reading
 *   to its own shape (dnd5e's item types, say).
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item (`_copy` applied, a specific variant
 *     already carrying its base item's fields); output is data.
 *   - Codes are 5etools' without their source ("M", "2H"), so a writer
 *     maps one table, whichever book the code came from.
 *   - `notes` lists what the reader saw but couldn't turn into data.
 */
import { damageTypeName } from '../../item/format.ts';
import type { Entity } from '../entity.ts';
import { healingRoll, parseDice, type Dice, type Roll } from './dice.ts';
import { sentences, strings, untag } from './text.ts';

/** What kind of thing an item is, from its 5etools type and flags. */
export type ItemCategory =
  | 'weapon'
  | 'ammunition'
  | 'armor'
  | 'shield'
  | 'tool'
  | 'potion'
  | 'scroll'
  | 'wand'
  | 'rod'
  | 'ring'
  | 'food'
  | 'poison'
  | 'explosive'
  | 'container'
  | 'gem'
  | 'art'
  | 'treasure'
  | 'tradeGood'
  | 'focus'
  | 'wondrous'
  | 'gear'
  | 'mount'
  | 'vehicle'
  | 'other';

export type Rarity =
  '' | 'common' | 'uncommon' | 'rare' | 'veryRare' | 'legendary' | 'artifact';

export interface WeaponReading {
  /** "simple", "martial", or '' when the record doesn't say. */
  category: 'simple' | 'martial' | '';
  ranged: boolean;
  damage: (Dice & { types: string[] }) | null;
  versatile: Dice | null;
  /** Normal and long range in feet (a ranged or thrown weapon). */
  range: { normal: number; long: number | null } | null;
  /** Property codes without their source: "F", "2H", "V". */
  properties: string[];
  /** Mastery property names, lower case: "sap". */
  mastery: string[];
  /** The ammunition it fires, as 5etools names it: "arrow", "crossbow bolt". */
  ammoType: string;
}

export interface ArmorReading {
  ac: number;
  /** The most Dexterity adds: 0 for heavy armor, null for no limit. */
  dexCap: number | null;
  strength: number | null;
  stealthDisadvantage: boolean;
}

export interface ItemReading {
  name: string;
  source: string;
  page?: number;
  category: ItemCategory;
  /** The 5etools type code without its source ("M", "HA"); '' when none. */
  typeCode: string;
  /** The base item's name ("longsword"), for a specific item made from one. */
  baseItem: string;
  rarity: Rarity;
  attunement: '' | 'required' | 'optional';
  /** Who may attune, as printed ("by a wizard"); '' when anyone may. */
  attunementBy: string;
  magical: boolean;
  /** "+1" to attack and damage rolls; to AC for armor and shields. */
  magicalBonus: number | null;
  /** In copper pieces. */
  priceCp: number | null;
  /** In pounds. */
  weight: number | null;
  quantity: number;
  weapon: WeaponReading | null;
  /** Armor and shields. */
  armor: ArmorReading | null;
  /** Tools: an artisan's tool, gaming set or instrument; '' for any other. */
  toolKind: 'art' | 'game' | 'music' | '';
  /** A 2024 tool's ability and what it can be used for, each with its DC. */
  tool: { ability: string; uses: { name: string; dc: number }[] } | null;
  /** Ammunition: the kind it is, as a weapon's `ammoType` names it ("arrow"). */
  ammoKind: string;
  /** A magic staff (it may also be a weapon). */
  staff: boolean;
  /**
   * Containers: pounds they hold, cubic feet (`volume`), how many of one
   * kind of item (a quiver's 20 arrows), and whether their contents weigh
   * nothing.
   */
  capacity: {
    weight: number | null;
    volume: number | null;
    count: number | null;
    weightless: boolean;
  } | null;
  /** A spellcasting focus's kind (arcane, druid, holy); '' for other items. */
  focus: string;
  /** A magic item that can serve as a spellcasting focus. */
  focusable: boolean;
  charges: number | null;
  /** When charges come back ("dawn"), and how many ("1d6 + 1"; '' for all). */
  recharge: { period: string; amount: string } | null;
  /** Uses its text gives it ("The kit has ten uses"), when it has no charges. */
  uses: number | null;
  /** Used up when used (a potion, a ration, a flask of acid). */
  consumable: boolean;
  /** What using it heals ("You regain {@dice 2d4 + 2} Hit Points"): consumables only. */
  healing: Roll | null;
  entries: unknown[];
  notes: string[];
}

const TYPE: Record<string, ItemCategory> = {
  M: 'weapon',
  R: 'weapon',
  A: 'ammunition',
  AF: 'ammunition',
  LA: 'armor',
  MA: 'armor',
  HA: 'armor',
  S: 'shield',
  AT: 'tool',
  GS: 'tool',
  INS: 'tool',
  T: 'tool',
  P: 'potion',
  SC: 'scroll',
  WD: 'wand',
  RD: 'rod',
  RG: 'ring',
  FD: 'food',
  EXP: 'explosive',
  $: 'treasure',
  $C: 'treasure',
  $G: 'gem',
  $A: 'art',
  TG: 'tradeGood',
  TB: 'tradeGood',
  SCF: 'focus',
  MNT: 'mount',
  VEH: 'vehicle',
  SHP: 'vehicle',
  AIR: 'vehicle',
  SPC: 'vehicle',
  TAH: 'gear',
  G: 'gear',
  OTH: 'other',
};

const TOOL: Record<string, ItemReading['toolKind']> = {
  AT: 'art',
  GS: 'game',
  INS: 'music',
};

const RARITY: Record<string, Rarity> = {
  common: 'common',
  uncommon: 'uncommon',
  rare: 'rare',
  'very rare': 'veryRare',
  legendary: 'legendary',
  artifact: 'artifact',
};

/** "M|XPHB" → "M". */
const code = (v: unknown): string =>
  typeof v === 'string' ? (v.split('|')[0] ?? '').trim() : '';

/** "+1", 1, "-2" → a number; null when it isn't one. */
const bonus = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/\s/g, ''));
  return Number.isFinite(n) ? n : null;
};

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v)
    ? v
    : typeof v === 'string' && v.trim() && Number.isFinite(Number(v))
      ? Number(v)
      : null;

function category(rec: Entity, typeCode: string): ItemCategory {
  const fromType = TYPE[typeCode];
  // A pack of gear is a container; a bundle of arrows is still ammunition.
  if (rec.containerCapacity || (rec.packContents && fromType === 'gear'))
    return 'container';
  if (rec.poison) return 'poison';
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  if (fromType === 'gear' && tags.includes('FOD')) return 'food';
  if (fromType) return fromType;
  // A specific item can carry its base weapon's dice without a type.
  if (rec.weapon || rec.weaponCategory || rec.dmg1) return 'weapon';
  if (rec.armor) return 'armor';
  if (rec.wondrous) return 'wondrous';
  return 'other';
}

/** 5etools' ammunition flags, by the name a weapon's `ammoType` gives. */
const AMMO_FLAGS: [string, string][] = [
  ['arrow', 'arrow'],
  ['bolt', 'crossbow bolt'],
  ['bulletFirearm', 'firearm bullet'],
  ['bulletSling', 'sling bullet'],
  ['needleBlowgun', 'blowgun needle'],
];
const ammoKind = (rec: Entity): string =>
  AMMO_FLAGS.find(([flag]) => rec[flag])?.[1] ?? '';

function readWeapon(rec: Entity, typeCode: string): WeaponReading {
  const props = (Array.isArray(rec.property) ? rec.property : []).map((p) =>
    code(typeof p === 'object' && p ? (p as { uid?: unknown }).uid : p),
  );
  const dice = parseDice(untag(String(rec.dmg1 ?? '')));
  const types = String(rec.dmgType ?? '')
    .split(/[,/]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => damageTypeName(t, 'classic'));
  const [normal, long] = String(rec.range ?? '')
    .split('/')
    .map((s) => num(s.trim()));
  const category = String(rec.weaponCategory ?? '').toLowerCase();
  return {
    category: category === 'simple' || category === 'martial' ? category : '',
    ranged:
      typeCode === 'R' || (!typeCode && normal != null && !props.includes('T')),
    damage: dice ? { ...dice, types } : null,
    versatile: parseDice(untag(String(rec.dmg2 ?? ''))),
    range: normal != null ? { normal, long: long ?? null } : null,
    properties: props.filter(Boolean),
    mastery: (Array.isArray(rec.mastery) ? rec.mastery : [])
      .map((m) =>
        code(typeof m === 'object' && m ? (m as { uid?: unknown }).uid : m),
      )
      .filter(Boolean)
      .map((m) => m.toLowerCase()),
    ammoType: code(untag(String(rec.ammoType ?? ''))).toLowerCase(),
  };
}

function readArmor(rec: Entity, typeCode: string): ArmorReading {
  const max = num(rec.dexterityMax);
  return {
    ac: num(rec.ac) ?? 0,
    dexCap:
      rec.dexterityMax === null
        ? null
        : max != null
          ? max
          : typeCode === 'HA'
            ? 0
            : typeCode === 'MA'
              ? 2
              : null,
    strength: num(rec.strength),
    stealthDisadvantage: Boolean(rec.stealth),
  };
}

const ABILITY: Record<string, string> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

/**
 * A 2024 tool's "Ability:" and "Utilize:" lines: "Pick a lock ({@dc 15}), or
 * disarm a trap ({@dc 15})" is two uses. Null when the record has neither.
 */
function readTool(entries: unknown[]): ItemReading['tool'] {
  let ability = '';
  const uses: { name: string; dc: number }[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const e = node as {
      name?: unknown;
      entries?: unknown[];
      items?: unknown[];
    };
    const text = untag(
      (e.entries ?? []).filter((x) => typeof x === 'string').join(' '),
    );
    if (e.name === 'Ability:')
      ability = ABILITY[text.trim().toLowerCase()] ?? '';
    else if (e.name === 'Utilize:')
      for (const m of text.matchAll(
        /(?:^|,\s*(?:or\s+)?|;\s*|\bor\s+)([^,;(]+?)\s*\(DC (\d+)\)/g,
      ))
        uses.push({ name: m[1].trim(), dc: Number(m[2]) });
    walk(e.entries);
    walk(e.items);
  };
  walk(entries);
  return ability || uses.length ? { ability, uses } : null;
}

function attunement(
  rec: Entity,
): Pick<ItemReading, 'attunement' | 'attunementBy'> {
  const v = rec.reqAttune;
  if (v === 'optional') return { attunement: 'optional', attunementBy: '' };
  if (v === true) return { attunement: 'required', attunementBy: '' };
  if (typeof v === 'string' && v)
    return { attunement: 'required', attunementBy: untag(v) };
  return { attunement: '', attunementBy: '' };
}

const CONSUMED = new Set<ItemCategory>([
  'potion',
  'scroll',
  'food',
  'poison',
  'explosive',
  'ammunition',
]);

/** The first healing roll the text prints. */
function readHealing(entries: unknown[]): Roll | null {
  for (const str of strings(entries))
    for (const sentence of sentences(str)) {
      const roll = healingRoll(sentence);
      if (roll) return roll;
    }
  return null;
}

export function readItem(rec: Entity): ItemReading {
  const notes: string[] = [];
  const typeCode = code(rec.type);
  const cat = category(rec, typeCode);
  const rarity = RARITY[String(rec.rarity ?? '')] ?? '';
  if (
    rec.rarity &&
    !['none', 'unknown', 'unknown (magic)', 'varies'].includes(
      String(rec.rarity),
    ) &&
    !rarity
  )
    notes.push(`rarity "${String(rec.rarity)}" isn't one dnd5e has`);
  const weapon = cat === 'weapon' ? readWeapon(rec, typeCode) : null;
  const armor =
    cat === 'armor' || cat === 'shield' ? readArmor(rec, typeCode) : null;
  const magicalBonus =
    cat === 'armor' || cat === 'shield'
      ? bonus(rec.bonusAc)
      : bonus(rec.bonusWeapon ?? rec.bonusWeaponAttack);
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  const cap = rec.containerCapacity as
    | {
        weight?: unknown[];
        volume?: unknown[];
        item?: unknown[];
        weightless?: boolean;
      }
    | undefined;
  // Items it holds: a count only when it's one kind ("20 arrows").
  const held = (cap?.item ?? []).flatMap((x) =>
    x && typeof x === 'object' ? Object.values(x) : [],
  );
  if (held.length > 1 && !cap?.weight && !cap?.volume)
    notes.push("it holds a mix of items, which dnd5e's capacity can't count");
  const charges = num(rec.charges);
  const consumable = CONSUMED.has(cat) || tags.includes('CNS');
  const rechargeAmount = untag(String(rec.rechargeAmount ?? '')).trim();
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    category: cat,
    typeCode,
    baseItem: code(rec.baseItem).toLowerCase(),
    rarity,
    ...attunement(rec),
    magical:
      Boolean(rarity) ||
      String(rec.rarity) === 'unknown (magic)' ||
      magicalBonus != null,
    magicalBonus,
    priceCp: num(rec.value),
    weight: num(rec.weight),
    quantity: num(rec.quantity) ?? 1,
    weapon,
    armor,
    toolKind: TOOL[typeCode] ?? '',
    tool:
      cat === 'tool'
        ? readTool(Array.isArray(rec.entries) ? rec.entries : [])
        : null,
    capacity: cap
      ? {
          weight: num(cap.weight?.[0]),
          volume: num(cap.volume?.[0]),
          count: held.length === 1 ? num(held[0]) : null,
          weightless: Boolean(cap.weightless),
        }
      : null,
    focus: String(rec.scfType ?? ''),
    // "You can use this wand as a spellcasting focus."
    focusable:
      Boolean(rec.focus) ||
      /\byou can use (?:it|this \w+|the \w+) as an? spellcasting focus\b/i.test(
        untag(strings(Array.isArray(rec.entries) ? rec.entries : []).join(' ')),
      ),
    staff: Boolean(rec.staff),
    ammoKind: cat === 'ammunition' ? ammoKind(rec) : '',
    charges,
    recharge:
      charges != null && rec.recharge
        ? { period: String(rec.recharge), amount: rechargeAmount }
        : null,
    uses:
      charges == null
        ? statedUses(Array.isArray(rec.entries) ? rec.entries : [])
        : null,
    consumable,
    healing: consumable
      ? readHealing(Array.isArray(rec.entries) ? rec.entries : [])
      : null,
    // A specific variant's own text, then its base item's.
    entries: Array.isArray(rec._fullEntries)
      ? rec._fullEntries
      : Array.isArray(rec.entries)
        ? rec.entries
        : [],
    notes,
  };
}

const COUNT: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};

/**
 * How many uses an item's text says it has: "has ten uses", "contains 4
 * doses", "holds 20 applications". Only a number; "1d4 uses" or "many
 * uses" is left alone.
 */
export function statedUses(entries: unknown[]): number | null {
  const m =
    /\b(?:has|have|contains?|holds?)\s+(\d+|[a-z]+)\s+(?:uses|doses|applications)\b/i.exec(
      untag(strings(entries).join(' ')),
    );
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : COUNT[m[1].toLowerCase()];
  return n && n > 1 ? n : null;
}
