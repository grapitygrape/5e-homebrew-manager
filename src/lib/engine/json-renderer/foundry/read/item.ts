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
import { settled, statements } from './bonus-limit.ts';
import { readItemLight, type ItemLight } from './item-light.ts';
import { readItemSpells } from './item-spells.ts';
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
  /** Its source as the record names it ("xphb"); '' when it names none. */
  baseSource: string;
  rarity: Rarity;
  attunement: '' | 'required' | 'optional';
  /** Who may attune, as printed ("by a wizard"); '' when anyone may. */
  attunementBy: string;
  magical: boolean;
  /** "+1" to attack and damage rolls; to AC for armor and shields. */
  magicalBonus: number | null;
  /** A weapon's bonus to attack rolls alone (`bonusWeaponAttack`). */
  attackBonus: number | null;
  /** The lowest roll a weapon's attack scores a critical hit on, when the
   * record sets one that holds against anything. */
  critThreshold: number | null;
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
  /** Uses its text limits in a set phrase, when nothing else gives them:
   * "can't be used again until the next dawn" is one, back at dawn. */
  limit: StatedLimit | null;
  /** A firearm's shots before it has to be reloaded. */
  reload: number | null;
  firearm: boolean;
  /** A lamp or lantern: a light that burns oil and isn't used up itself. */
  burnsOil: boolean;
  /** How long a light burns once lit: "A torch burns for 1 hour", "For 1
   * hour, a candle sheds bright light". */
  burns: { value: number; unit: 'minute' | 'hour' } | null;
  /** The light it sheds, and when. */
  light: ItemLight | null;
  /** A thrown weapon that comes back ("flies back to your hand"). */
  returning: boolean;
  /** Plain gear that is worn: clothes by their name, or a mount's tack. */
  worn: boolean;
  /** A wonder that says things are kept in it: "it can be opened to store
   * items inside", "this jug appears to be able to hold a gallon". */
  stores: boolean;
  /** Used up when used (a potion, a ration, a flask of acid). */
  consumable: boolean;
  /** Gear used up from a vial or a flask, which dnd5e files as a potion. */
  bottled: boolean;
  /** How a poison gets into its victim: contact, ingested, inhaled, injury. */
  poisonTypes: string[];
  /** The level of the spell a spell scroll holds, 0 for a cantrip. */
  scrollLevel: number | null;
  /** What using it heals ("You regain {@dice 2d4 + 2} Hit Points"): consumables only. */
  healing: Roll | null;
  entries: unknown[];
  notes: string[];
}

/** How many uses, and when they come back: dnd5e's recovery period, and a
 * formula when only some do. */
export interface StatedLimit {
  max: number;
  period?: string;
  amount?: string;
  /** Whether all or some of the limits the text sets are a named property's
   * own, in a part of the text that casts no spell. */
  apart?: 'all' | 'some';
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

const plainText = (rec: Entity): string =>
  untag(strings(list(rec.entries)).join(' '));

/** The time a light source's text says it burns. */
function burnTime(text: string): ItemReading['burns'] {
  const m =
    /\bburn(?:s|ing) for (\d+|one) (minute|hour)s?\b/i.exec(text) ??
    /\bfor (\d+|one) (minute|hour)s?, an? [\w' -]+ sheds\b/i.exec(text);
  const value = m && count(m[1]);
  return value
    ? { value, unit: m[2].toLowerCase() as 'minute' | 'hour' }
    : null;
}

/** Having, wearing or using the item itself: no limit on its bonus. A stone
 * that orbits your head is worn; wearing no armor isn't wearing the item. */
const HAVING =
  /^(?:while|when|if) (?:(?:you(?:['’]re| are)? |it(?:['’]s| is) )?(?:\w+ )?(?:wear|wield|hold|attun|carry)(?!ing no (?:armor|shield))|(?:it|this [\w' -]+) orbits your head)/i;

/**
 * Whether the text states an item's bonus only against or while something:
 * "a +2 bonus to Armor Class against ranged attack rolls", "to attack and
 * damage rolls made with it while you have half your hit points or fewer".
 * Such a bonus isn't the item's own, all the time. Only a limit right after
 * the bonus counts, and only when no sentence gives the bonus without one.
 */
export function bonusIsLimited(
  rec: Entity,
  to: 'ac' | 'weapon' | 'attack',
): boolean {
  const n =
    to === 'ac'
      ? bonus(rec.bonusAc)
      : bonus(rec.bonusWeapon ?? rec.bonusWeaponAttack);
  if (!n) return false;
  const what =
    to === 'ac'
      ? '(?:your )?(?:Armor Class|AC)'
      : `(?:the )?attack${to === 'attack' ? ' rolls?' : '(?: rolls)? and damage rolls?'}(?: (?:you make|made)? ?(?:with|using) (?:[\\w'’-]+ ?){1,5}?)?`;
  const states = `\\+${n} bonus (?:to|on) ${what}`;
  const limits = new RegExp(
    `${states} ((?:against|versus|while|when|if|for (?:each|every))\\b.*)`,
    'i',
  );
  const found = sentences(plainText(rec)).flatMap((s) => {
    const limit = limits.exec(s)?.[1];
    if (limit) return [!HAVING.test(limit)];
    return new RegExp(states, 'i').test(s) ? [false] : [];
  });
  return found.length > 0 && found.every(Boolean);
}

/**
 * A weapon's `bonusWeaponAttack` as the text has it: `alone` when it's for
 * attack rolls and not damage, null when it isn't the weapon's at all but
 * what its spells attack with ("+9 to hit with spell attacks").
 */
function attackOnly(rec: Entity): { n: number; alone: boolean } | null {
  const n = rec.bonusWeapon == null ? bonus(rec.bonusWeaponAttack) : null;
  if (!n) return null;
  if (readItemSpells(rec).spells.some((s) => s.attack === n)) return null;
  const both = new RegExp(
    `\\+${n} bonus (?:to|on) (?:the )?attack(?: rolls)? and damage rolls`,
    'i',
  );
  return { n, alone: !both.test(plainText(rec)) };
}

/** A weapon's `critThreshold`, unless the text only gives it against or
 * while something. */
function critThreshold(rec: Entity): number | null {
  const n = num(rec.critThreshold);
  if (n == null) return null;
  const found = settled(
    statements(
      rec,
      new RegExp(
        `\\bscores? (?:an? )?critical(?: hits?)? on (?:an? )?(?:d20 )?(?:rolls? )?(?:of )?(?:an? )?${n}\\b`,
        'i',
      ),
    ),
  );
  const given = found?.text.slice(0, found.match.index) ?? '';
  return found?.limit || /\bagainst\b/i.test(given) ? null : n;
}

/** Whether an item's text opens with how much it holds, naming the item:
 * "A jug holds 1 gallon of liquid." */
const holds = (rec: Entity): boolean => {
  const m =
    /^(?:an?|the|this) (?:[\w' -]*? )??([\w'-]+) (?:can )?holds? (?:up to )?[\d½¼¾⅓⅔]+ ?[½¼¾⅓⅔]? ?(?:gallon|quart|pint|ounce|cubic f(?:oo|ee)t)/i.exec(
      plainText(rec).trim(),
    );
  return !!m && String(rec.name).toLowerCase().includes(m[1].toLowerCase());
};

/** Whether a wonder's text says things are kept in it: it can be opened to
 * store them, or it opens with the liquid it holds. How much weight it can
 * hold says nothing (a rope, a flying broom). */
const stores = (rec: Entity): boolean => {
  const text = plainText(rec).trim();
  if (/\bcan be opened to store (?:items|objects)\b/i.test(text)) return true;
  const m =
    /^(?:the|this) (?:[\w'-]+ ){0,4}?([\w'-]+) (?:holds|can hold|appears to be able to hold) (?:up to )?(?:an?|[\d,½¼¾]+) (?:gallon|quart|pint|ounce)s?\b/i.exec(
      text,
    );
  return !!m && String(rec.name).toLowerCase().includes(m[1].toLowerCase());
};

/** Clothes by name: the word ends the name or the part before a comma, a
 * slash, brackets or "of", so a "robe hook" or a "costume trunk" isn't one. */
const CLOTHES =
  /\b(?:cloth(?:es|ing)|robes?|costumes?|garb|garments?|outfits?|attire|vestments|uniforms?|gowns?|cloaks?|capes?|jackets?|tunics?|(?:snow)?shoes|boots|sandals|gloves|mittens|hats?|scar(?:f|ves))(?=$|,|\/| \(| of )/i;
/** Words for clothes that also name other things (a mushroom's cap, a coat
 * of paint): the text has to say it's worn. */
const MAYBE_CLOTHES =
  /\b(?:masks?|belts?|caps?|hoods?|coats?|dress(?:es)?|goggles)(?=$|,|\/| \(| of )/i;
const WORN = /\b(?:wear(?:s|ing|er)?|worn)\b/i;
const NOT_WORN =
  /\b(?:can['’]t|cannot|can not|isn['’]t|not|never|too \w+ to) (?:be )?(?:\w+ to be )?(?:worn|wear)\b/i;
/** What a mount wears, of the tack and harness a record's type covers (its
 * feed and stabling are there too). */
const TACK =
  /\b(?:saddles?|bits?|bridles?|reins|halters?|harness(?:es)?|barding|stirrups|horseshoes|caparisons?)(?=$|,|\/| \(| and )/i;

const isWorn = (rec: Entity, typeCode: string): boolean => {
  const name = String(rec.name);
  if (typeCode === 'TAH') return TACK.test(name);
  const text = plainText(rec);
  return (
    (CLOTHES.test(name) || (MAYBE_CLOTHES.test(name) && WORN.test(text))) &&
    !NOT_WORN.test(text)
  );
};

const FRACTION: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

/** The cubic feet that text gives. */
function heldVolume(rec: Entity): number | null {
  const m = /([\d.]+|[½¼¾]) cubic f(?:oo|ee)t/i.exec(plainText(rec));
  return m ? (FRACTION[m[1]] ?? num(m[1])) : null;
}

function category(rec: Entity, typeCode: string): ItemCategory {
  const fromType = TYPE[typeCode];
  // A pack of gear is a container; a bundle of arrows is still ammunition.
  if (rec.containerCapacity || (rec.packContents && fromType === 'gear'))
    return 'container';
  if (rec.poison) return 'poison';
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  if (fromType === 'gear' && tags.includes('FOD')) return 'food';
  if (fromType === 'gear' && holds(rec)) return 'container';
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

/** "You can use this wand as a spellcasting focus", "can be used as a holy
 * symbol". */
const AS_FOCUS =
  /\bcan (?:also )?(?:be used|use (?:it|(?:this|the) [\w' -]{1,40}?)) as an? (?:(?:spellcasting|arcane|druidic) focus|holy symbol)\b/i;

/** Whether a weapon comes back after each throw, as the rules put it:
 * "Immediately after the attack, the weapon flies back to your hand." Not
 * one that comes back only on a miss, or that takes an action to call. */
const returns = (rec: Entity): boolean =>
  sentences(plainText(rec)).some(
    (s) =>
      /\b(?:flies back|returns) to (?:your|the (?:wielder|thrower|attacker)['’]s) (?:open |empty )?hand\b/i.test(
        s,
      ) &&
      /\b(?:attack|throw|thrown|hit)/i.test(s) &&
      !/\bon a miss\b|\bas an? (?:bonus )?action\b|\buse an? (?:bonus )?action\b/i.test(
        s,
      ),
  );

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
  const armored = cat === 'armor' || cat === 'shield';
  const attack = weapon && attackOnly(rec);
  const statedBonus = armored
    ? bonus(rec.bonusAc)
    : weapon
      ? (bonus(rec.bonusWeapon) ?? attack?.n ?? null)
      : bonus(rec.bonusWeapon ?? rec.bonusWeaponAttack);
  const limited = bonusIsLimited(
    rec,
    armored ? 'ac' : attack?.alone ? 'attack' : 'weapon',
  );
  if (limited)
    notes.push(
      `its +${statedBonus} holds only against or while something, so it isn't written as the item's own bonus`,
    );
  const crit = weapon ? critThreshold(rec) : null;
  if (rec.critThreshold != null && crit == null)
    notes.push(
      `it scores a critical hit on a ${String(rec.critThreshold)} only for some attacks, which isn't exported yet`,
    );
  if (weapon && rec.bonusWeaponDamage != null && rec.bonusWeapon == null)
    notes.push(
      `its bonus to damage rolls alone (${String(rec.bonusWeaponDamage)}) isn't exported yet`,
    );
  const attackBonus = !limited && attack?.alone ? attack.n : null;
  const magicalBonus = limited || attack?.alone ? null : statedBonus;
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
    baseSource:
      String(rec.baseItem ?? '')
        .split('|')[1]
        ?.trim() ?? '',
    rarity,
    ...attunement(rec),
    magical:
      Boolean(rarity) ||
      String(rec.rarity) === 'unknown (magic)' ||
      statedBonus != null,
    magicalBonus,
    attackBonus,
    critThreshold: crit,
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
          count: counts.length ? Math.max(...counts) : null,
          weightless: Boolean(cap.weightless),
        }
      : cat === 'container' && !rec.packContents
        ? {
            weight: null,
            volume: heldVolume(rec),
            count: null,
            weightless: false,
          }
        : null,
    focus: String(rec.scfType ?? ''),
    focusable:
      Boolean(rec.focus) || typeCode === 'SCF' || AS_FOCUS.test(plainText(rec)),
    staff: Boolean(rec.staff),
    ammoKind: cat === 'ammunition' ? ammoKind(rec) : '',
    charges,
    recharge:
      charges != null && rec.recharge
        ? { period: String(rec.recharge), amount: rechargeAmount }
        : null,
    uses:
      charges == null
        ? statedUses(
            Array.isArray(rec.entries) ? rec.entries : [],
            String(rec.name ?? ''),
          )
        : null,
    limit: charges == null ? statedLimit(rec) : null,
    reload: num(rec.reload),
    firearm: Boolean(rec.firearm),
    burnsOil:
      Boolean(rec.light) &&
      !consumable &&
      /\bburns?\b[^.]{0,60}\boil\b/i.test(plainText(rec)),
    burns: rec.light ? burnTime(plainText(rec)) : null,
    // An explosive's is its blast.
    light: cat === 'explosive' ? null : readItemLight(rec, notes),
    returning: cat === 'weapon' && returns(rec),
    worn: cat === 'gear' && isWorn(rec, typeCode),
    stores: cat === 'wondrous' && stores(rec),
    consumable,
    bottled:
      cat === 'gear' &&
      /\b(?:vial|flask)\b/i.test(`${String(rec.name)} ${plainText(rec)}`),
    poisonTypes: cat === 'poison' ? list(rec.poisonTypes).map(String) : [],
    scrollLevel: cat === 'scroll' ? num(rec.spellScrollLevel) : null,
    healing: consumable
      ? readHealing(Array.isArray(rec.entries) ? rec.entries : [])
      : null,
    // A specific variant's own text, then its base item's; then what more
    // the item's page shows ("Components" of a tool).
    entries: [
      ...list(rec._fullEntries ?? rec.entries),
      ...list(rec._fullAdditionalEntries ?? rec.additionalEntries),
    ],
    notes,
  };
}

const COUNT: Record<string, number> = {
  one: 1,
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
 * doses", "holds 20 applications", or, of the item by its own name, "the
 * bell can be used ten times" when none of them come back. Only a number;
 * "1d4 uses" or "many uses" is left alone.
 */
export function statedUses(entries: unknown[], name = ''): number | null {
  const text = untag(strings(entries).join(' '));
  const m =
    /\b(?:has|have|contains?|holds?)\s+(\d+|[a-z]+)\s+(?:uses|doses|applications)\b/i.exec(
      text,
    );
  const whole =
    /\b(?:the|this) ([\w'-]+) can be used (\w+) times\b(?!\.?[^.]*\bregain)/i.exec(
      text,
    );
  const word =
    m?.[1] ??
    (whole && name.toLowerCase().split(/\W+/).includes(whole[1].toLowerCase())
      ? whole[2]
      : '');
  const n = count(word);
  return n && n > 1 ? n : null;
}

const count = (word: string): number | null =>
  /^\d+$/.test(word) ? Number(word) : (COUNT[word.toLowerCase()] ?? null);

/** When uses come back, as dnd5e's recovery period: "at dawn", "until the
 * following dusk", "when you finish a Short or Long Rest". */
function statedPeriod(text: string): string | undefined {
  const m = /\b(dawn|dusk)\b|\bfinish an? (short|long)\b/i.exec(text);
  if (!m) return undefined;
  if (m[1]) return m[1].toLowerCase();
  return m[2].toLowerCase() === 'short' ? 'sr' : 'lr';
}

/** The item, or what it does, can't be used again; not a creature that
 * can't be affected again. */
const AGAIN =
  /\b(?:can['’]t|cannot) (?:be (?:used|activated|invoked)|use|do so|cast|activate|invoke|summon)\b[^.]{0,60}? again until ([^.]+)/i;

/** So many uses that come back together: "can be used three times, and it
 * regains all expended uses daily at dawn". */
const TIMES =
  /\bcan\b(?!['’])[^.]{0,90}?\b(?:(twice)|(\w+) times)\b[^.]{0,30}?(?:[,.]| and)[^.]{0,60}?\bregain(?:s|ing)? (?:all|both|any)\b([^.]*)/gi;

/** Whether a sentence is in a named part of the text that casts no spell. */
const apart = (rec: Entity, sentence: string): boolean =>
  (Array.isArray(rec.entries) ? rec.entries : []).some((e) => {
    if (!e || typeof e !== 'object' || !(e as Entity).name) return false;
    const text = strings(e).join(' ');
    return untag(text).includes(sentence) && !/\{@spell /i.test(text);
  });

/**
 * The uses an item's text limits it to in one of the rules' set phrases:
 * charges the record doesn't count, "can't be used again until the next
 * dawn", "can be used twice, and it regains all expended uses at dawn",
 * "once per day", "once per turn". Anything else is left alone, as are two
 * properties that each count their own.
 */
export function statedLimit(rec: Entity): StatedLimit | null {
  const text = plainText(rec);
  const charges =
    /\b(?:has|have|holds?|contains?|maximum of) (\w+) charges\b/i.exec(text) ??
    /\bof its (\w+) charges\b/i.exec(text);
  const max = charges && count(charges[1]);
  if (max) {
    const back =
      /\b(?:regains?|replenish(?:es|ed)?)\b([^.]*)/i.exec(text)?.[1] ?? '';
    const amount = /^ (\d+d\d+(?: ?[+-] ?\d+)?)/.exec(back)?.[1];
    const period = statedPeriod(back);
    return { max, ...(period && { period, ...(amount && { amount }) }) };
  }
  const again = sentences(text).flatMap((s) => {
    const period = statedPeriod(AGAIN.exec(s)?.[1] ?? '');
    return period && !/\b(?:creature|target)s? (?:can['’]t|cannot)\b/i.test(s)
      ? [{ period, apart: apart(rec, s) }]
      : [];
  });
  if (again.length)
    return {
      max: 1,
      period: again[0].period,
      ...(again.some((a) => a.apart) && {
        apart: again.every((a) => a.apart) ? 'all' : 'some',
      }),
    };
  const times = [...text.matchAll(TIMES)];
  if (times.length === 1) {
    const [, twice, word, back] = times[0];
    const max = twice ? 2 : count(word);
    const period = statedPeriod(back);
    if (max && period) return { max, period };
  }
  const per = /\bonce (?:per|each) (day|turn)\b/i.exec(text);
  return per ? { max: 1, period: per[1].toLowerCase() } : null;
}
