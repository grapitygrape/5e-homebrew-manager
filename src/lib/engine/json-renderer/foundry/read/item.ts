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
 *   Its text isn't read: creators word it their own way, so what an item does
 *   when used is a model's to say (2026-12-24, card 117). `entries` is
 *   passed on for the description only.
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
import { parseDice, rollOnce, type Dice } from './dice.ts';
import { untag } from './text.ts';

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
  /** The ammunition it fires, as 5etools names it: "arrow", "crossbow
   * bolt"; '' when it names none. */
  ammoType: string;
  /** Its damage has no ability modifier: the record takes away the one its
   * attack adds ("-@abilities.dex.mod" on a firearm). */
  unmodified: boolean;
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
  /** Its source as the record names it ("xphb"); '' when it names none. */
  baseSource: string;
  rarity: Rarity;
  attunement: '' | 'required' | 'optional';
  /** Who may attune, as printed ("by a wizard"); '' when anyone may. */
  attunementBy: string;
  magical: boolean;
  /** Gear the record also calls a wondrous item, or any goods that take
   * attunement: dnd5e gives plain gear neither charges nor attunement. */
  wonder: boolean;
  /** "+1" to attack and damage rolls; to AC for armor and shields. */
  magicalBonus: number | null;
  /** A weapon's bonus to attack rolls alone (`bonusWeaponAttack`). */
  attackBonus: number | null;
  /** The lowest roll a weapon's attack scores a critical hit on, when the
   * record sets one that holds against anything. */
  critThreshold: number | null;
  /** In copper pieces; a bundle's is for all of it. */
  priceCp: number | null;
  /** In pounds, for one piece of a bundle. */
  weight: number | null;
  /** How many: a bundle of ammunition holds as many as its `packContents` say. */
  quantity: number;
  weapon: WeaponReading | null;
  /** Armor and shields. */
  armor: ArmorReading | null;
  /** Tools: an artisan's tool, gaming set or instrument; '' for any other. */
  toolKind: 'art' | 'game' | 'music' | '';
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
  /** A weapon, armor or shield of adamantine, or a silvered weapon. */
  metals: ('adamantine' | 'silvered')[];
  charges: number | null;
  /** Its charges are rolled when it is found ("1d3"): the roll, as printed,
   * and the most it can come to. The number itself is rolled once
   * (`rollOnce`). */
  rolled: { dice: string; most: number } | null;
  /** When charges come back ("dawn"), and how many ("1d6 + 1"; '' for all). */
  recharge: { period: string; amount: string } | null;
  /** A firearm's shots before it has to be reloaded. */
  reload: number | null;
  firearm: boolean;
  /** The light it sheds. When it shines, only its text says. */
  light: ItemLight | null;
  /** Plain gear that is worn: clothes by their name, or a mount's tack. */
  worn: boolean;
  /** Used up when used (a potion, a ration, a flask of acid). */
  consumable: boolean;
  /** Of a type the file made up, with no field that gives its bearer
   * anything: a crafting component. */
  material: boolean;
  /** Gear named for a vial or a flask, which dnd5e files as a potion. */
  bottled: boolean;
  /** How a poison gets into its victim: contact, ingested, inhaled, injury. */
  poisonTypes: string[];
  /** The level of the spell a spell scroll holds, 0 for a cantrip. */
  scrollLevel: number | null;
  entries: unknown[];
  notes: string[];
}

export interface ItemLight {
  /** Feet of bright light, 0 for none. */
  bright: number;
  /** Feet dim light reaches, from the item. */
  dim: number;
  /** Shines in a cone, not all around. */
  cone: boolean;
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

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Clothes by name: the word ends the name or the part before a comma, a
 * slash, brackets or "of", so a "robe hook" or a "costume trunk" isn't one. */
const CLOTHES =
  /\b(?:cloth(?:es|ing)|robes?|costumes?|garb|garments?|outfits?|attire|vestments|uniforms?|gowns?|cloaks?|capes?|jackets?|tunics?|(?:snow)?shoes|boots|sandals|gloves|mittens|hats?|scar(?:f|ves))(?=$|,|\/| \(| of )/i;
/** What a mount wears, of the tack and harness a record's type covers (its
 * feed and stabling are there too). */
const TACK =
  /\b(?:saddles?|bits?|bridles?|reins|halters?|harness(?:es)?|barding|stirrups|horseshoes|caparisons?)(?=$|,|\/| \(| and )/i;

const isWorn = (rec: Entity, typeCode: string): boolean =>
  (typeCode === 'TAH' ? TACK : CLOTHES).test(String(rec.name));

/** The metals that get past a resistance or stop a critical hit, when an
 * item's name says it is made of one ("Adamantine Armor"). */
export const madeOf = (rec: Entity): ('adamantine' | 'silvered')[] =>
  (['adamantine', 'silvered'] as const).filter((metal) =>
    new RegExp(`\\b${metal}\\b`, 'i').test(String(rec.name)),
  );

/** What holds things that run out, and is still there when they have. */
const HOLDS_MANY = /\b(?:bag|deck|robe)\b/i;

function category(rec: Entity, typeCode: string): ItemCategory {
  const fromType = TYPE[typeCode];
  // A pack of gear is a container; a bundle of arrows is still ammunition.
  if (rec.containerCapacity || (rec.packContents && fromType === 'gear'))
    return 'container';
  if (rec.poison) return 'poison';
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  if (fromType === 'gear' && tags.includes('FOD')) return 'food';
  // A horn blown for its magic, not an instrument anyone plays.
  if (typeCode === 'INS' && rec.wondrous && /\bhorn\b/i.test(String(rec.name)))
    return 'wondrous';
  if (typeCode === 'TAH' && /\bsaddlebags?\b/i.test(String(rec.name)))
    return 'container';
  // A focus, wand or rod with weapon dice (a staff) is a weapon too.
  if (['focus', 'wand', 'rod'].includes(fromType) && rec.dmg1) return 'weapon';
  // "Other" and "focus" say less than the wondrous flag beside them; a
  // focus keeps its tag.
  if ((fromType === 'other' || fromType === 'focus') && rec.wondrous)
    return 'wondrous';
  if (fromType) return fromType;
  // A specific item can carry its base weapon's dice without a type.
  if (rec.weapon || rec.weaponCategory || rec.dmg1) return 'weapon';
  if (rec.armor) return 'armor';
  return rec.wondrous ? 'wondrous' : 'other';
}

/** 5etools' ammunition flags, by the name a weapon's `ammoType` gives. */
const AMMO_FLAGS: [string, string][] = [
  ['arrow', 'arrow'],
  ['bolt', 'crossbow bolt'],
  ['bulletFirearm', 'firearm bullet'],
  ['bulletSling', 'sling bullet'],
  ['needleBlowgun', 'blowgun needle'],
];
/** How many a bundle of ammunition holds ("Arrows (20)"): its one content's count. */
function bundleOf(rec: Entity): number {
  const contents = Array.isArray(rec.packContents) ? rec.packContents : [];
  if (contents.length !== 1) return 1;
  const n = num((contents[0] as { quantity?: unknown } | null)?.quantity);
  return n != null && n > 1 ? n : 1;
}

/** By its flag, else by the item it is one of (`baseItem: "arrow|PHB"`). */
const ammoKind = (rec: Entity): string =>
  AMMO_FLAGS.find(([flag]) => rec[flag])?.[1] ??
  String(rec.baseItem ?? '')
    .split('|')[0]
    .toLowerCase();

function readWeapon(rec: Entity, typeCode: string): WeaponReading {
  const props = (Array.isArray(rec.property) ? rec.property : []).map((p) =>
    code(typeof p === 'object' && p ? (p as { uid?: unknown }).uid : p),
  );
  const dmg1 = untag(String(rec.dmg1 ?? '')).trim();
  // A blowgun's damage is a plain number, with nothing to roll.
  const dice = /^[1-9]\d*$/.test(dmg1)
    ? { number: 0, die: 0, bonus: dmg1 }
    : parseDice(dmg1);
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
      typeCode === 'R' ||
      // A wand or rod names the kind of weapon it is as its other type.
      (typeCode !== 'M' && code(rec.typeAlt) === 'R') ||
      (!typeCode && normal != null && !props.includes('T')),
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
    unmodified: false,
  };
}

/** Whether a weapon's bonus to damage only takes away the modifier of the
 * ability it attacks with. */
const takesModifier = (rec: Entity, w: WeaponReading): boolean => {
  const m = /^-\s*@(?:abilities\.(str|dex)\.)?mod$/.exec(
    String(rec.bonusWeaponDamage ?? '').trim(),
  );
  return !!m && !w.versatile && (!m[1] || m[1] === (w.ranged ? 'dex' : 'str'));
};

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

/** The light a record gives, noted when it gives several (a hood lowered, a
 * bearer who chooses): which one shines isn't in its fields. */
function readLight(rec: Entity, notes: string[]): ItemLight | null {
  const feet = (v: unknown): number => (typeof v === 'number' && v > 0 ? v : 0);
  const levels = (list(rec.light) as Record<string, unknown>[])
    .map((l) => ({
      bright: feet(l.bright),
      dim: Math.max(feet(l.dim), feet(l.bright)),
      cone: l.shape === 'cone',
    }))
    .filter((l) => l.dim);
  if (levels.length > 1)
    notes.push(
      'its light is left out: it sheds more than one, by what its bearer does',
    );
  return levels.length === 1 ? levels[0] : null;
}

export function readItem(rec: Entity): ItemReading {
  const notes: string[] = [];
  const typeCode = code(rec.type);
  const cat = category(rec, typeCode);
  // A shot takes one off the count. dnd5e's own Arrows: 20, at 1 gp for all of
  // them and the weight of one.
  const bundle = cat === 'ammunition' ? bundleOf(rec) : 1;
  const weight = num(rec.weight);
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
  const armored = cat === 'armor' || cat === 'shield';
  // On a weapon, a bonus to attack rolls alone.
  const attackBonus =
    (weapon && rec.bonusWeapon == null && bonus(rec.bonusWeaponAttack)) || null;
  const statedBonus = armored
    ? bonus(rec.bonusAc)
    : bonus(rec.bonusWeapon ?? rec.bonusWeaponAttack);
  const crit = weapon ? num(rec.critThreshold) : null;
  if (rec.critThreshold != null && crit == null)
    notes.push(
      `its critical hit on a ${String(rec.critThreshold)} isn't exported yet: it isn't a weapon`,
    );
  if (weapon) weapon.unmodified = takesModifier(rec, weapon);
  if (
    weapon &&
    !weapon.unmodified &&
    rec.bonusWeaponDamage != null &&
    rec.bonusWeapon == null
  )
    notes.push(
      `its bonus to damage rolls alone (${String(rec.bonusWeaponDamage)}) isn't exported yet`,
    );
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  const cap = rec.containerCapacity as
    | {
        weight?: unknown[];
        volume?: unknown[];
        item?: unknown[];
        weightless?: boolean;
      }
    | undefined;
  // Items it holds ("20 arrows"): the most of one kind it takes ("10 sheets
  // of paper or 5 of parchment"). Not with several compartments, nor beside a
  // weight or volume, which dnd5e ignores once there's a count.
  const slots = cap?.weight || cap?.volume ? [] : (cap?.item ?? []);
  const held = slots.length === 1 ? Object.values(slots[0] ?? {}) : [];
  const counts = held.map(num).filter((n): n is number => n != null);
  if (slots.length > 1)
    notes.push("it holds a mix of items, which dnd5e's capacity can't count");
  const seed = `${String(rec.name)}|${String(rec.source)}`.toLowerCase();
  const chargeDice =
    typeof rec.charges === 'string' ? parseDice(untag(rec.charges)) : null;
  const rolled = chargeDice && {
    dice: untag(String(rec.charges)),
    most: mostOf(chargeDice),
  };
  const charges = chargeDice ? rollOnce(chargeDice, seed) : num(rec.charges);
  const consumable =
    CONSUMED.has(cat) ||
    (tags.includes('CNS') &&
      !(cat === 'wondrous' && HOLDS_MANY.test(String(rec.name))));
  const rechargeAmount = untag(String(rec.rechargeAmount ?? '')).trim();
  if (rolled)
    notes.push(
      `its charges are rolled when it is found (${rolled.dice}); rolled once here, ${charges}, for the GM to change`,
    );
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    category: cat,
    typeCode,
    baseItem: code(rec.baseItem).toLowerCase(),
    baseSource:
      String(rec.baseItem ?? '')
        .split('|')[1]
        ?.trim() ?? '',
    rarity,
    ...attunement(rec),
    magical:
      Boolean(rarity) ||
      /^(?:unknown \(magic\)|varies)$/.test(String(rec.rarity)) ||
      // Nothing else takes attunement.
      Boolean(rec.reqAttune) ||
      statedBonus != null,
    wonder: Boolean(rec.reqAttune) || (cat === 'gear' && Boolean(rec.wondrous)),
    magicalBonus: attackBonus ? null : statedBonus,
    attackBonus,
    critThreshold: crit,
    priceCp: num(rec.value),
    weight:
      weight != null && bundle > 1 ? +(weight / bundle).toFixed(4) : weight,
    quantity: num(rec.quantity) ?? bundle,
    weapon,
    armor,
    toolKind: TOOL[typeCode] ?? '',
    capacity: cap
      ? {
          weight: num(cap.weight?.[0]),
          volume: num(cap.volume?.[0]),
          count: counts.length ? Math.max(...counts) : null,
          weightless: Boolean(cap.weightless),
        }
      : null,
    focus: String(rec.scfType ?? ''),
    focusable:
      Boolean(rec.focus) ||
      typeCode === 'SCF' ||
      // Staves and orbs always serve as one, as rods and wands do
      // (2026-12-22).
      (Boolean(rec.staff) && Boolean(rarity)) ||
      (cat === 'wondrous' && /\borb\b/i.test(String(rec.name))),
    metals: weapon || armor ? madeOf(rec) : [],
    staff: Boolean(rec.staff),
    ammoKind: cat === 'ammunition' ? ammoKind(rec) : '',
    charges,
    recharge:
      charges != null && rec.recharge
        ? { period: String(rec.recharge), amount: rechargeAmount }
        : null,
    rolled,
    reload: num(rec.reload),
    firearm: Boolean(rec.firearm),
    // An explosive's is its blast.
    light: cat === 'explosive' ? null : readLight(rec, notes),
    worn: cat === 'gear' && isWorn(rec, typeCode),
    consumable,
    material: isMaterial(rec, typeCode),
    bottled: cat === 'gear' && /\b(?:vial|flask)\b/i.test(String(rec.name)),
    poisonTypes: cat === 'poison' ? list(rec.poisonTypes).map(String) : [],
    scrollLevel: cat === 'scroll' ? num(rec.spellScrollLevel) : null,
    // A specific variant's own text, then its base item's; then what more
    // the item's page shows ("Components" of a tool).
    entries: [
      ...list(rec._fullEntries ?? rec.entries),
      ...list(rec._fullAdditionalEntries ?? rec.additionalEntries),
    ],
    notes,
  };
}

/** Record fields that give its bearer something. */
const GIVES =
  /^(?:bonus|resist|immune|vulnerable|conditionImmune|modifySpeed|ability|grants|light|attachedSpells|charges|reqAttune)/;

/** An item of a type the file made up ("Component") with no field that gives
 * its bearer anything: someone carries it, nobody wears it (2026-12-23,
 * decision 114). */
const isMaterial = (rec: Entity, typeCode: string): boolean =>
  !!typeCode &&
  !TYPE[typeCode] &&
  // A magic variant's own type.
  typeCode !== 'GV' &&
  !Object.keys(rec).some((k) => rec[k] && GIVES.test(k));

const mostOf = (d: Dice): number => d.number * d.die + (Number(d.bonus) || 0);
