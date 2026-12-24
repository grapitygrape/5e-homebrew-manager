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
import {
  healingRoll,
  parseDice,
  rollOnce,
  type Dice,
  type Roll,
} from './dice.ts';
import { settled, statements } from './bonus-limit.ts';
import { readItemLight, type ItemLight } from './item-light.ts';
import { readItemSpells } from './item-spells.ts';
import { takesOne } from './item-text.ts';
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
  /** The ammunition it fires, as 5etools names it: "arrow", "crossbow bolt";
   * '' (and no ammunition property) when it makes its own. */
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
  /** Its text says it weighs the same whatever is in it. */
  sameWeight: boolean;
  /** A spellcasting focus's kind (arcane, druid, holy); '' for other items. */
  focus: string;
  /** A magic item that can serve as a spellcasting focus. */
  focusable: boolean;
  /** A weapon, armor or shield of adamantine, or a silvered weapon. */
  metals: ('adamantine' | 'silvered')[];
  charges: number | null;
  /** Its charges or uses are rolled when it is found ("1d6 + 3 beads"):
   * the roll, as printed, and the sentence that gives it when only the text
   * does. The number itself is rolled once (`rollOnce`). */
  rolled: { dice: string; most: number; quote?: string } | null;
  /** What it is used up by, one word: "bead", "dose"; '' when nothing says. */
  portion: string;
  /** When charges come back ("dawn"), and how many ("1d6 + 1"; '' for all). */
  recharge: { period: string; amount: string } | null;
  /** When its charges or uses come back, or are lost, by the text alone:
   * read where `recharge` gives no time dnd5e has. */
  recovers: StatedRecovery[];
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
  /** Of those, a wonder of so many doses, gone with its last one. */
  emptied: boolean;
  /** Of a type the file made up, with nothing to do but be made into
   * something: a crafting component. */
  material: boolean;
  /** Gear used up from a vial or a flask, or doses that are swallowed, which
   * dnd5e files as a potion. */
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
/** One of dnd5e's recoveries: all of them, so many (`amount`), or all lost. */
export interface StatedRecovery {
  period: string;
  amount?: string;
  lost?: true;
}

export interface StatedLimit {
  /** A number, or the bearer's own Proficiency Bonus. */
  max: number | '@prof';
  period?: string;
  amount?: string;
  /** How long until it comes back, in the text's words, when it is a wait
   * no recovery period is ("until 7 days have passed"): the text's to say
   * (2026-12-22, decision 101). */
  waits?: string;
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

/** "You gain a +1 bonus to attack and damage rolls made with this magic
 * weapon", "a magic quarterstaff that grants a +2 bonus to …"; group 2 the
 * words after, which may limit it. */
const OWN_BONUS =
  /^(?:(?:first|in addition|additionally|further|furthermore),? )?(?:while (?:holding|wielding|attuned to) [^,]{1,40}, |you are considered proficient with [^,]{1,40}, and )?(?:you (?:also )?(?:gain|have)|(?:this|the) [\w' -]{1,30} grants|(?:this|the|you can (?:wield|use)|[\w' -]{1,40} is an? magic)\b[^.]{1,60}? that grants) an? \+(\d) bonus to (?:the )?attack and damage rolls (?:(?:you )?ma(?:d|k)e )?with (?:this|it)\b([^.]*)/i;

/** An item's sentences outside its sections, which may be a later stage. */
const ownSentences = (rec: Entity): string[] =>
  list(rec.entries)
    .flatMap((e) => [e, ...list((e as { items?: unknown } | null)?.items)])
    .filter((e): e is string => typeof e === 'string')
    .flatMap((e) => sentences(untag(e)));

/** "You score a critical hit on a roll of 19 or 20 with this sword". */
const SAID_CRIT =
  /^(?!.*\b(?:until|unless|against|if|when|whenever|once|for \d)\b).*\bscores? (?:an? )?critical hits? on (?:an? )?(?:d20 )?(?:rolls? )?(?:of )?(?:an? )?(1[5-9])(?:,| or | and |-|–| to )/i;
/** The lowest roll it always scores a critical hit on, from its text. */
export const saidCrit = (rec: Entity): number | null =>
  ownSentences(rec)
    .map((s) => num(SAID_CRIT.exec(s)?.[1]))
    .find(Boolean) ?? null;

/** The bonus a weapon always has, when only its text gives it, and gives no
 * other. Not from a section with a heading, which may be a later stage. */
export function saidBonus(rec: Entity): number | null {
  if (
    rec.bonusWeapon != null ||
    rec.bonusWeaponAttack != null ||
    rec.bonusWeaponDamage != null
  )
    return null;
  const text = plainText(rec);
  const all = new Set(
    [
      ...text.matchAll(/\+(\d) bonus to (?:the )?attack and damage rolls/gi),
    ].map((m) => m[1]),
  );
  if (all.size !== 1 || /\bbonus (?:also )?increases\b/i.test(text))
    return null;
  const m = ownSentences(rec)
    .map((s) => OWN_BONUS.exec(s))
    .find(Boolean);
  return m &&
    !/\b(?:while|against|when|if|until|unless|for (?:\d|the|an?))\b/i.test(m[2])
    ? bonus(m[1])
    : null;
}

/** A weapon's `critThreshold`, unless the text only gives it against or
 * while something. */
function critThreshold(rec: Entity): number | null {
  const n = num(rec.critThreshold) ?? saidCrit(rec);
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
export function heldVolume(rec: Entity): number | null {
  const m = /([\d.]+|[½¼¾]|\ba) cubic f(?:oo|ee)t/i.exec(plainText(rec));
  return m ? (/^a$/i.test(m[1]) ? 1 : (FRACTION[m[1]] ?? num(m[1]))) : null;
}

const METALS = [
  [
    'adamantine',
    /\b(?:this (?:[\w-]+,? ){0,2}|an? \+\d )adamantine (?!weapon|armor)|\b(?:made (?:of|from)|forged (?:of|from)|reinforced with) (?:pure )?adamantine, /i,
  ],
  ['silvered', /\bthis silvered\b/i],
] as const;

/** The metals that get past a resistance or stop a critical hit, when an item
 * is made of one: by its name ("Adamantine Armor"), or its text ("This
 * adamantine war pick …"). */
export const madeOf = (rec: Entity): (typeof METALS)[number][0][] =>
  METALS.filter(
    ([metal, said]) =>
      new RegExp(`\\b${metal}\\b`, 'i').test(String(rec.name)) ||
      said.test(plainText(rec)),
  ).map(([metal]) => metal);

/** A horn blown for its magic, not an instrument anyone plays. */
const isBlown = (rec: Entity): boolean =>
  Boolean(rec.wondrous) &&
  /\bhorn\b/i.test(String(rec.name)) &&
  !/\bplay|\binstrument/i.test(plainText(rec));
/** "While you are playing this musical instrument, …". */
const isPlayed = (rec: Entity): boolean => {
  const text = plainText(rec);
  return (
    /\bthis (?:magic(?:al)? )?(?:musical )?instrument\b/i.test(text) &&
    /\bplay/i.test(text)
  );
};
/** What holds things that run out, and is still there when they have. */
const HOLDS_MANY = /\b(?:bag|deck|robe)\b/i;
/** Jewelry and cords: what hangs from one is used up, not what is worn. */
const JEWELRY =
  /\b(?:necklaces?|amulets?|pendants?|bracelets?|wristlets?|bracers?|rings?|crowns?|circlets?|brooch(?:es)?|belts?|girdles?|sash(?:es)?|cords?|strings?|chains?)\b/i;
/** A weapon that makes its own ammunition, or needs none; not one that can
 * do either ("If you load no ammunition, …"), or does at times. */
const NO_AMMO =
  /^(?<lead>.*?)\b(?:(?:requires?|needs?|uses?) no ammunition|(?:doesn['’]t|does not) (?:require|need|use) (?:physical |any )?ammunition|(?:creates?|produces?|generates?|makes?)(?: and loads?)? its own (?:\w+ )?ammunition)\b/i;
const needsNoAmmunition = (rec: Entity): boolean =>
  sentences(plainText(rec)).some((s) => {
    const lead = NO_AMMO.exec(s)?.groups?.lead;
    return (
      lead != null &&
      !/\b(?:if|while|when|whenever|which|once|as an?|can)\b/i.test(lead)
    );
  });
/** The item itself is thrown ("throw the orb"), not one of what it holds. */
const THROWS =
  /\b(?:throw|toss|hurl|lob)\b (?:(?:the|this) (?<what>(?:[\w'-]+ ){0,4}?[\w'-]+)|it)(?= (?:up|at|to|on|onto|into|against|as|and|within|with|over|down)\b|[,.])|\b(?:the|this) (?<said>(?:[\w'-]+ ){0,4}?[\w'-]+) (?:can|may) be thrown\b/i;
/** It doesn't come through that. */
const GONE =
  /\b(?:shatters?|shattering|explodes?|detonates?|bursts?|breaks?)\b(?=[^.]*\b(?:on|upon) impact\b)|\bcausing it to (?:explode|shatter|detonate|burst)\b|\b(?:is|are) (?:then )?(?:destroyed|consumed)\b|\bdestroying (?:it|the)\b|\bcrumbles? to dust\b|\bturns to dust\b/i;
/** It may stay, or come back. */
const MAY_STAY =
  /\b(?:if|unless|on an? (?:\d|roll|failed|success\w*)|chance|roll a d\d+|each time|reappears?|re-?forms?|returns?|flies back|check|escapes?)\b/i;

/** A wonder thrown once: "You can throw the orb up to 30 feet. It shatters on
 * impact, …". Said within two sentences, with no condition on it. */
const isThrownAway = (rec: Entity): boolean => {
  const all = sentences(plainText(rec));
  const at = all.findIndex((s) => THROWS.test(s));
  if (at < 0 || rec.reqAttune) return false;
  const { what, said } = THROWS.exec(all[at])!.groups!;
  const noun = (what ?? said ?? '').split(' ').pop()!.toLowerCase();
  // "throw the bag's contents", "throw a sundrop" of a bag of them.
  if (noun.endsWith("'s") || HOLDS_MANY.test(String(rec.name))) return false;
  const [end] = all.slice(at, at + 3).filter((s) => GONE.test(s));
  return (
    !!end &&
    !MAY_STAY.test(end.slice(0, GONE.exec(end)!.index)) &&
    // One with charges does more than break.
    !/\b(?:reappears?|re-?forms?|returns? to|flies back|again until|charges?)\b/i.test(
      plainText(rec),
    )
  );
};

const PARTS: Record<string, number> = {
  half: 0.5,
  '1/2': 0.5,
  '½': 0.5,
  '¼': 0.25,
};
const WEIGHS =
  /^(?<lead>.*?)\b(?:always |normally )?weighs? (?:only |about |just over |roughly )?(?<n>[\d,.]+|1\/2|½|¼|half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten) (?:pounds?|lbs?\b)/i;

/** What its text says it weighs, in pounds, when the record gives nothing:
 * "This iron pot weighs 2 pounds", not something it lifts or turns into. */
function statedWeight(rec: Entity): number | null {
  if (rec.weight != null) return null;
  const name = String(rec.name ?? '').toLowerCase();
  for (const s of sentences(plainText(rec)).slice(0, 4)) {
    const { lead = '', n = '' } = WEIGHS.exec(s)?.groups ?? {};
    if (!n) continue;
    // "When folded", "each pebble", "an object that weighs".
    if (
      /\b(?:when|while|if|once|as an?|can|each|every|objects?|creatures?|that|which|vehicles?|becom\w+|turns?|folded|collapsed)\b/i.test(
        lead,
      )
    )
      return null;
    const subject =
      /^(?:it|its|(?:the|this)\b([^,]*?))(?:,| (?:is|measures|stands|weighs|always|normally)\b|\s*$)/i.exec(
        lead.trim(),
      );
    if (!subject) return null;
    const noun = (subject[1] ?? '').trim().split(' ').pop()!.toLowerCase();
    if (noun && !name.includes(noun)) return null;
    const words = n.toLowerCase().replace(/ an?$/, '');
    return (
      PARTS[words] ??
      num(words.replace(/,/g, '')) ??
      (/^an?$/.test(words) ? 1 : count(words))
    );
  }
  return null;
}

/** "It weighs 12 pounds whether full or empty", "always weighs 5 pounds,
 * regardless of its contents". */
const SAME_WEIGHT =
  /\bweighs? [^.]{0,30}\b(?:pounds?|lb\.?),? (?:whether full or empty|(?:regardless|no matter)[^.]{0,30}\b(?:contents|inside|holds?|contains?|full)\b)/i;

/** The rules' own words for a poison, and for something drunk. */
const SUBJECTED =
  /\bcreature (?:is )?(?:subjected to|that ingests) this (?:[\w-]+ )?(?:poison|venom|toxin)\b/i;
const DRUNK =
  /\b(?:by|when(?:ever)? you|if you|(?:creature|one|person) (?:who|that)|as (?:an|a bonus) action,? you can) drink(?:s|ing)? (?:this|the|its)\b|\bdrinking (?:this|the) (?:vial|potion|elixir|brew|draught|liquid)\b|\bthe drinker (?:has|is|can|gains|takes|regains|becomes|must)\b/i;

function category(rec: Entity, typeCode: string): ItemCategory {
  const fromType = TYPE[typeCode];
  // A pack of gear is a container; a bundle of arrows is still ammunition.
  if (rec.containerCapacity || (rec.packContents && fromType === 'gear'))
    return 'container';
  if (rec.poison) return 'poison';
  const tags = Array.isArray(rec.miscTags) ? rec.miscTags.map(String) : [];
  if (fromType === 'gear' && tags.includes('FOD')) return 'food';
  if (fromType === 'gear' && holds(rec)) return 'container';
  if (
    fromType === 'gear' &&
    /\bcompartments (?:to|that) hold\b/i.test(plainText(rec))
  )
    return 'container';
  if (typeCode === 'INS' && isBlown(rec)) return 'wondrous';
  if (!fromType && rec.wondrous && isPlayed(rec)) return 'tool';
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
  // A type of the book's own ("Herbal Brew"): what the text does with it.
  const text = plainText(rec);
  if (SUBJECTED.test(text)) return 'poison';
  if (DRUNK.test(text)) return 'potion';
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
  const ownAmmo = needsNoAmmunition(rec);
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
    properties: props.filter(
      (p) => p && !(ownAmmo && (p === 'A' || p === 'AF')),
    ),
    mastery: (Array.isArray(rec.mastery) ? rec.mastery : [])
      .map((m) =>
        code(typeof m === 'object' && m ? (m as { uid?: unknown }).uid : m),
      )
      .filter(Boolean)
      .map((m) => m.toLowerCase()),
    ammoType: ownAmmo
      ? ''
      : code(untag(String(rec.ammoType ?? ''))).toLowerCase(),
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
  // Only its text asks for it: the item's own first words, or the name of one
  // property that needs it while the rest doesn't.
  if (!rec.reqAttune) {
    const entries = list(rec.entries);
    const [first] = entries;
    const opening =
      typeof first === 'string'
        ? first
        : String((first as { name?: unknown } | undefined)?.name ?? '');
    if (/^\(requires attunement\b/i.test(untag(opening).trim()))
      return { attunement: 'required', attunementBy: '' };
    if (
      entries.some((e) =>
        /\(requires attunement\b/i.test(
          String((e as { name?: unknown } | null)?.name ?? ''),
        ),
      )
    )
      return { attunement: 'optional', attunementBy: '' };
  }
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

/** "The staff can be wielded as a magic quarterstaff that grants a +1 bonus
 * to attack and damage rolls made with it": the weapon it can be used as, by
 * name, with its bonus and the sentence. Only with no condition: "while the
 * blade is extended, it can be used as …" is one of its states. */
const WIELDED =
  /^(?:it|(?:the|this|[A-Z])(?:[\w'’-]*)(?: [\w'’-]+){0,4}?) (?:is an? [\w ]+ that )?(?:(?:can (?:also )?be|also) (?:wielded|used)|can (?:also )?function|(?:also )?functions) as an? (?:magic(?:al)? )?(?:\+(\d) )?(?:magic(?:al)? )?([a-z][a-z ]+?)(?:(?:,? (?:that|which) (?:grants?|gives|has)(?: you)?| and you have|,? granting you| with) an? \+(\d) bonus to (?:the )?attack (?:rolls )?and damage rolls(?: you make)?(?: (?:made )?with it)?)?\.$/i;

export function wieldedAs(
  rec: Entity,
): { weapon: string; bonus: string; quote: string } | null {
  if (rec.dmg1 || rec.weapon || rec.weaponCategory) return null;
  for (const e of list(rec.entries))
    if (typeof e === 'string')
      for (const quote of sentences(untag(e))) {
        const m = WIELDED.exec(quote);
        if (m) {
          const n = m[1] ?? m[3];
          return {
            weapon: m[2].toLowerCase(),
            bonus: n ? `+${n}` : '',
            quote,
          };
        }
      }
  return null;
}

/** "This bag superficially resembles a bag of holding", "appears to be a
 * pearl of power to anyone who tries to identify it": the item it passes for,
 * by its tag. */
export function passesFor(
  rec: Entity,
): { name: string; source: string; quote: string } | null {
  const [first] = list(rec.entries).filter((e) => typeof e === 'string');
  for (const s of sentences(String(first ?? '')).slice(0, 3)) {
    const m =
      /\b(?:resembles|appears to be) (?:an? )?\{@item ([^}|]+)(?:\|([^}|]*))?[^}]*\}/i.exec(
        s,
      );
    if (m)
      return {
        name: m[1].trim(),
        source: m[2]?.trim() || 'dmg',
        quote: untag(s),
      };
  }
  return null;
}

/** The first healing roll the text prints. */
function readHealing(entries: unknown[]): Roll | null {
  for (const str of strings(entries))
    for (const sentence of sentences(str)) {
      // "The target can't regain hit points and takes 6d6 poison damage".
      if (/\b(?:can|do|does)(?:n['’]t|['’]t|not| not) regain\b/i.test(sentence))
        continue;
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
      ? (bonus(rec.bonusWeapon) ?? attack?.n ?? saidBonus(rec))
      : (bonus(rec.bonusWeapon ?? rec.bonusWeaponAttack) ??
        // One only its side data makes a weapon.
        (cat === 'other' ? saidBonus(rec) : null));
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
  const seed = `${String(rec.name)}|${String(rec.source)}`.toLowerCase();
  const chargeDice =
    typeof rec.charges === 'string' ? parseDice(untag(rec.charges)) : null;
  const charges = chargeDice ? rollOnce(chargeDice, seed) : num(rec.charges);
  const limit = charges == null ? statedLimit(rec) : null;
  const stated =
    charges == null
      ? statedUses(list(rec.entries), String(rec.name ?? ''))
      : null;
  const counted =
    charges == null && stated == null && cat !== 'ammunition' && rarity
      ? rolledUses(rec, limit)
      : null;
  const rolled = chargeDice
    ? { dice: untag(String(rec.charges)), most: mostOf(chargeDice) }
    : counted && {
        dice: counted.dice,
        most: mostOf(counted.roll),
        quote: counted.quote,
      };
  // A jar's doses or a packet's dust, taken one at a time until none are left
  // (2026-12-23, decision 112).
  const emptied =
    cat === 'wondrous' &&
    counted != null &&
    counted.portion !== 'charge' &&
    !limit &&
    !rec.reqAttune &&
    !statedRecovery(rec).length &&
    !/\b(?:bag|pouch|deck|robe)\b/i.test(String(rec.name)) &&
    ![String(rec.name), counted.quote].some(
      (s) => JEWELRY.test(s) || CLOTHES.test(s),
    );
  const consumable =
    emptied ||
    (cat === 'wondrous' &&
      charges == null &&
      stated == null &&
      !counted &&
      !limit &&
      isThrownAway(rec)) ||
    CONSUMED.has(cat) ||
    (tags.includes('CNS') &&
      !(cat === 'wondrous' && HOLDS_MANY.test(String(rec.name))));
  const rechargeAmount = untag(String(rec.rechargeAmount ?? '')).trim();
  if (rolled)
    notes.push(
      `its ${chargeDice ? 'charges' : 'uses'} are rolled when it is found (${rolled.dice}); rolled once here, ${charges ?? rollOnce(counted!.roll, seed)}, for the GM to change`,
    );
  if (limit?.waits)
    notes.push(
      `${waitsFor('it', limit.waits)}, which dnd5e can't time: ${ITEM_WAITS}`,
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
    magicalBonus,
    attackBonus,
    critThreshold: crit,
    priceCp: num(rec.value),
    weight: num(rec.weight) ?? statedWeight(rec),
    quantity: num(rec.quantity) ?? 1,
    weapon,
    armor,
    // A tool with no type code of its own is a wondrous instrument.
    toolKind:
      TOOL[typeCode] ?? (cat === 'tool' && !TYPE[typeCode] ? 'music' : ''),
    tool:
      cat === 'tool'
        ? readTool(Array.isArray(rec.entries) ? rec.entries : [])
        : null,
    capacity: cap
      ? {
          weight: num(cap.weight?.[0]),
          volume: num(cap.volume?.[0]),
          count: counts.length ? Math.max(...counts) : null,
          weightless:
            Boolean(cap.weightless) || SAME_WEIGHT.test(plainText(rec)),
        }
      : cat === 'container' && !rec.packContents
        ? {
            weight: null,
            volume: heldVolume(rec),
            count: null,
            weightless: SAME_WEIGHT.test(plainText(rec)),
          }
        : null,
    sameWeight: SAME_WEIGHT.test(plainText(rec)),
    focus: String(rec.scfType ?? ''),
    focusable:
      Boolean(rec.focus) ||
      typeCode === 'SCF' ||
      // Staves and orbs always serve as one, as rods and wands do
      // (2026-12-22).
      (Boolean(rec.staff) && Boolean(rarity)) ||
      (cat === 'wondrous' && /\borb\b/i.test(String(rec.name))) ||
      AS_FOCUS.test(plainText(rec)),
    metals: weapon || armor ? madeOf(rec) : [],
    staff: Boolean(rec.staff),
    ammoKind: cat === 'ammunition' ? ammoKind(rec) : '',
    charges,
    recharge: charges != null ? recharge(rec, rechargeAmount) : null,
    recovers: statedRecovery(rec),
    uses: stated ?? (counted && rollOnce(counted.roll, seed)),
    rolled,
    portion: counted?.portion ?? (stated ? 'use|dose|application' : ''),
    limit,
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
    emptied,
    material: isMaterial(rec, typeCode),
    bottled:
      (cat === 'gear' &&
        /\b(?:vial|flask)\b/i.test(`${String(rec.name)} ${plainText(rec)}`)) ||
      (emptied && /\b(?:swallow|drink|imbibe)\b/i.test(plainText(rec))),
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

/** Words that have a thing do something, or give its bearer something. */
const DOES =
  /\b(?:when|while|if|once|creatures?|actions?|reaction|spells?|you (?:have|gain|can|are|take|make|know|don['’]t)|advantage|damage|bonus|saving throws?|DC|speed|effects?|resistance|immun\w+|hit points?|critical hits?|appl(?:y|ies|ying|ied)|against you|your body|minutes?|rounds?|magically|charges?|(?:\d+|\w+teen|two|three|four|five|six|seven|eight|nine|ten) (?:uses|times))\b/i;

/** Record fields that give its bearer something. */
const GIVES =
  /^(?:bonus|resist|immune|vulnerable|conditionImmune|modifySpeed|ability|grants|light|attachedSpells|charges|reqAttune)/;

/** An item of a type the file made up ("Component") whose text only says what
 * it is or what it's for: someone carries it, nobody wears it
 * (2026-12-23, decision 114). */
const isMaterial = (rec: Entity, typeCode: string): boolean =>
  !!typeCode &&
  !TYPE[typeCode] &&
  // A magic variant's own type.
  typeCode !== 'GV' &&
  !Object.keys(rec).some((k) => rec[k] && GIVES.test(k)) &&
  !DOES.test(plainText(rec));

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

export const count = (word: string): number | null =>
  /^\d+$/.test(word) ? Number(word) : (COUNT[word.toLowerCase()] ?? null);

/** "This necklace has 1d6 + 3 beads hanging from it", "When found, a
 * container contains 1d6 + 1 ounces". */
const ROLLED =
  /^(?:when found, |inside )?(?:the|this|these|an?|it)\b[^.]*?\b(?:contains?|(?<=^inside\b[^.]*)are|has|have|holds?|comes with|(?:is|are) (?:\w+ly )?(?:filled|found) with) (\d*d\d+(?: ?[+-] ?\d+)?) ((?:(?!(?:of|and|other|levels?|hours|minutes|days)\b)[\w-]+,? ){0,4}?)(?!(?:entries|hours|minutes|days|runes)\b)([a-z]+)\b(?! of (?:stored|spell))/i;
/** Words that end what a roll counts. */
const NOT_COUNTED =
  /^(?:of|and|or|other|in|on|that|which|when|hanging|inside|levels?|hours|minutes|days|entries|runes)$/i;
/** Words for what an item is used up by, whatever it is. */
const PORTIONS =
  /^(?:uses|doses|applications|charges|servings|pinches|ounces)$/i;

/**
 * Uses a roll gives when the item is found: so many beads, doses or pinches
 * the text then takes one at a time ("you can detach a bead"). Not things it
 * only has (gems set in a helm), nor a second kind beside them, nor beads
 * that are each back at dawn (`limit`).
 */
function rolledUses(
  rec: Entity,
  limit: StatedLimit | null,
): { roll: Dice; dice: string; quote: string; portion: string } | null {
  const text = plainText(rec);
  for (const quote of sentences(text)) {
    const m = ROLLED.exec(quote);
    if (!m) continue;
    const roll = parseDice(m[1].replace(/^d/, '1d'));
    // "is set with 1d10 diamonds, 2d10 rubies, …".
    if (!roll || /\d*d\d+/.test(quote.slice(m.index + m[0].length))) continue;
    // "3d4 dry beans": the word for them is the one the text takes by one.
    const words = /^(?:[\w-]+,? ?){1,3}/.exec(
      quote.slice(m.index + m[0].length - m[3].length),
    )![0];
    for (const word of words.split(/,? /).filter(Boolean)) {
      if (NOT_COUNTED.test(word)) break;
      const one = word
        .toLowerCase()
        .replace(/(ch|sh|x|ss)es$/, '$1')
        .replace(/ies$/, 'y')
        .replace(/s$/, '');
      if (
        PORTIONS.test(word) ||
        (!limit && takesOne(one).test(text.replace(quote, '')))
      )
        return { roll, dice: m[1], quote, portion: one };
    }
  }
  return null;
}

/** The end of the note on a use of the item's that nothing brings back. */
export const ITEM_WAITS = "its use is there and doesn't come back by itself";

/** "it can't be used again until 7 days have passed", "it can be used once per
 * week". */
export const waitsFor = (what: string, waits: string): string =>
  /^once\b/.test(waits)
    ? `${what} can be used ${waits}`
    : `${what} can't be used again ${waits}`;

const mostOf = (d: Dice): number => d.number * d.die + (Number(d.bonus) || 0);

/** When uses come back, as dnd5e's recovery period: "at dawn", "until the
 * following dusk", "when you finish a Short or Long Rest". */
export function statedPeriod(text: string): string | undefined {
  const m =
    /\b(dawn|dusk|sunrise|sunset|midday|noon|midnight)\b|\b(?:finish(?:e[ds]|ing)?|complete[ds]?|completing|ha(?:s|ve) (?:taken|had)|takes?) (?:an? )?(short|long)\b(?= (?:or (?:short|long) )?rest)|\b(?:next|an?) (short|long) rest\b/i.exec(
      text,
    );
  if (!m) return undefined;
  // The day's own recovery, for an hour dnd5e has no name for.
  if (/^(?:midday|noon|midnight)$/i.test(m[1] ?? '')) return 'day';
  if (m[1]) return /^(?:dawn|sunrise)$/i.test(m[1]) ? 'dawn' : 'dusk';
  return /\bshort\b/i.test(m[2] ?? m[3]) ||
    /\blong or (?:an? )?short rest\b/i.test(text)
    ? 'sr'
    : 'lr';
}

/** "regains 1d6 + 1 expended charges", "charges, which are replenished"; group
 * 1 how many, 2 the words after, which say when. */
const COME_BACK =
  /\b(?:regain(?:s|ing)?|recovers?|replenish(?:es)?|gains?(?![^.]*\bregains?\b)) (?:up to )?(?:(\d*d\d+(?: ?[+-] ?\d+)?|\d+|one|two|three|four|five) (?:of )?|(?:all|any|both|its?)(?: of)? )?(?:(?:the|its|their|these|those) )?(?:(?:expended|spent|used|lost|missing|remaining) )*(?:charges?|uses?)\b([^.;]*)|\b(?:charges?|uses?),? (?:which|that|and) (?:are|is) (?:replenished|restored|regained|recharged|refreshed)\b([^.;]*)/i;
/** "Daily at dusk, 1d6 removed stars reappear on the robe". */
const REAPPEAR =
  /^(?:daily|(?:each|every) day) at (\w+), (\d+(?:d\d+(?: ?[+-] ?\d+)?)?) (?:removed|missing|expended|spent|used|lost) \w+ (?:reappear|return|regrow|grow back)\b/i;
/** "Unexpended charges are lost each day at dawn", "it loses its charges
 * whenever you finish a long rest". */
const LOST =
  /\b(?:(?:unexpended|unused|unspent|remaining) charges (?:are lost|disappear|vanish|expire)|loses (?:all |any )?(?:(?:of )?(?:its|these|the|their) )?(?:(?:unexpended|unused|unspent|remaining) )?charges)\b([^.;]*)/i;
/** Whether a sentence is about the item losing its charges, which its uses
 * hold (`loseAll`), not a limit on what it does. */
export const losesCharges = (s: string): boolean =>
  !GIVEN.test(s) && !!statedPeriod(LOST.exec(s)?.[1] ?? '');
/** What has to be so first. */
const GIVEN =
  /^\W*(?:if|when|whenever|while|unless|once|after|on an?|in the hands of)\b/i;
/** Something else that brings them back. */
const SOMETIMES =
  /\bby (?:being|\w+ing)\b|\b(?:if|unless|each time|attempt|for (?:each|every))\b|\bwhen(?:ever)? (?!you (?:finish|take|complete|roll initiative)\b)/i;

/**
 * When an item's charges or uses come back, as its text alone says it: some
 * records have no `recharge`, or a "special" one. Only what always happens,
 * at a time dnd5e has.
 */
export function statedRecovery(rec: Entity): StatedRecovery[] {
  for (const s of sentences(plainText(rec))) {
    if (GIVEN.test(s)) continue;
    const always = !SOMETIMES.test(s);
    const seen = always ? REAPPEAR.exec(s) : null;
    const back = always ? COME_BACK.exec(s) : null;
    const when = seen?.[1] ?? back?.[2] ?? back?.[3];
    const period =
      when &&
      (statedPeriod(when) ??
        (/^ at the start of each of your turns\b/i.test(when)
          ? 'turnStart'
          : undefined));
    if (period) {
      const n = seen?.[2] ?? back?.[1];
      const amount = n && (count(n) ?? n);
      return [{ period, ...(amount && { amount: String(amount) }) }];
    }
    const gone = LOST.exec(s)?.[1] ?? '';
    const lost = statedPeriod(gone);
    if (lost)
      return [
        { period: lost, lost: true },
        ...(/\broll initiative\b/i.test(gone)
          ? [{ period: 'initiative', lost: true as const }]
          : []),
      ];
  }
  return [];
}

/** Each time the text says its charges come back: how many, and when. */
const comings = (rec: Entity): { amount: string; period: string }[] =>
  sentences(plainText(rec)).flatMap((s) => {
    const back = GIVEN.test(s) || SOMETIMES.test(s) ? null : COME_BACK.exec(s);
    const period = back && statedPeriod(back[2] ?? back[3] ?? '');
    if (!period) return [];
    return [{ period, amount: String(count(back[1] ?? '') ?? back[1] ?? '') }];
  });

/**
 * The record's own recharge, as many at a time as its text says: records
 * often leave that out, or give 1 for "regains 1d6 + 1". Not
 * where the text has two (an item whose next form regains more). None where
 * the text says the charges are lost then.
 */
function recharge(rec: Entity, amount: string): ItemReading['recharge'] {
  if (!rec.recharge) return null;
  const period = String(rec.recharge);
  const back = comings(rec);
  if (!back.length && statedRecovery(rec).some((r) => r.lost)) return null;
  // Dice the record gives are ones somebody read off the item.
  const said =
    !/d\d/.test(amount) &&
    back.length === 1 &&
    back[0].period === SAID_AS[period];
  return { period, amount: said ? back[0].amount : amount };
}
/** The record's own words for the times the text names. */
const SAID_AS: Record<string, string> = {
  dawn: 'dawn',
  dusk: 'dusk',
  midnight: 'day',
  restLong: 'lr',
  restShort: 'sr',
};

/** A wait of hours or more: "until 7 days have passed", "for 1d12 hours",
 * "until a certain amount of time has passed". */
const WAIT =
  /^(?:until|for) (?:(?:an?|another|one|two|three|four|five|six|seven|eight|nine|ten|\d+(?:d\d+(?: ?[+-] ?\d+)?)?) (?:consecutive )?(?:hour|day|week|month|year)s?\b|a certain amount of time\b)/i;
/** "Once three objects have been pulled from the bag, it can't …". */
const AFTER_MANY =
  /\bonce (\w+) [\w' -]+? ha(?:ve|s) been\b(?! used (?:twice|\w+ times))|\bfor the (second|third|fourth) time\b|\bused (twice|\w+(?= times))\b/i;
const SO_MANY =
  /^\W*(?:once|after|when|if)\b[^,]*?\b(?:two|three|four|five|six|seven|eight|nine|ten|[2-9]|\d\d+)\b(?!(?:st|nd|rd|th)\b)(?![- ]*(?:foot|feet|ft|miles?|minutes?|hours?|days?|rounds?|cubic|square|hit points?|pounds?|gp|d\d)\b)[^,]*,/i;
const TIME: Record<string, number> = {
  second: 2,
  twice: 2,
  third: 3,
  fourth: 4,
};
/** Broken for a while, not used; or done with one creature. */
const NOT_A_USE =
  /\b0 hit points\b(?!.*\bthis property\b)|\b(?:creature|target)s? (?:can['’]t|cannot)\b|\bonce an? (?:\w+ )?(?:creature|target)\b.*\b(?:can['’]t|cannot) do so\b/i;

/** When a limited use is back: a period dnd5e times, or a wait it doesn't. */
function backAt(words: string): Pick<StatedLimit, 'period' | 'waits'> | null {
  // "until dawn seven days later".
  if (/^(?:until|for) [^.]*\b(?:days|weeks|months|years?)\b/i.test(words))
    return /\b(?:dawn|dusk)\b/i.test(words)
      ? { waits: words.trim() }
      : waiting(words);
  const period = statedPeriod(words);
  if (period) return { period };
  return waiting(words);
}

function waiting(words: string): Pick<StatedLimit, 'period' | 'waits'> | null {
  const wait = WAIT.exec(words);
  if (!wait) return null;
  return /^\w+ (?:24 hours|(?:a|one|1) day)\b/i.test(wait[0])
    ? { period: 'day' }
    : { waits: words.replace(/,.*/, '').trim() };
}

/** A limit only some uses bring: "On a 1–2, it can't be used again until",
 * "If the target dies, you can't use it again until". */
export const ON_OUTCOME =
  /^\W*(?:on (?:an? )?(?:\d|roll\b|natural\b|odd\b|even\b|fail|success|hit\b|miss\b|result\b|critical\b)|(?:if|when|whenever) (?:you roll\b|the (?:roll|result|number|check|save|saving throw|attack|die)\b|(?:the|that|a|your|its?) ?[\w ]{0,20}?\b(?:dies|dead|killed|slain|destroyed|reduced to 0|drops? to 0|succeeds?|fails?|misses|hits?|saves?)\b|you (?:fail|succeed|miss)\b))/i;

/** The item, or what it does, can't be used again; not a creature that
 * can't be affected again. */
const AGAIN =
  /\b(?:can['’]t|cannot|may not) (?:be (?:used|activated|invoked|summoned|conjured)|use|do so|cast|activate|invoke|summon)\b(?![^.]*\b(?:on|against) (?:that|the same|the) (?:target|creature)\b)[^.]{0,60}? again (?:(?:in )?this way )?((?:until|for) [^.]+)/i;

/** "You must finish a long rest before you can use it again". */
function restBefore(s: string): Pick<StatedLimit, 'period'> | null {
  const m =
    /\b(?:must|need(?:s)? to|ha(?:s|ve) to)\b([^.]*?\brest\b)[^.]*?\b(?:before|to)\b[^.]*?\b(?:used?|do so|activated?|invoked?)\b[^.]*?\bagain\b/i.exec(
      s,
    ) ??
    /\b(an? (?:short|long) rest) must be (?:finished|completed)\b[^.]*\bagain\b/i.exec(
      s,
    );
  const period = m && statedPeriod(m[1]);
  return period ? { period } : null;
}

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

/** How many charges an item's text says it has, when the record doesn't. */
export function statedCharges(rec: Entity): number | null {
  const text = plainText(rec);
  const said =
    /\b(?:has|have|holds?|contains?|possess(?:es)?|maximum of) (?:up to |a total of )?(\w+) charges\b(?! per\b)/i.exec(
      text,
    ) ?? /\bof its (\w+) charges\b/i.exec(text);
  return said && count(said[1]);
}

/**
 * The uses an item's text limits it to in one of the rules' set phrases:
 * charges the record doesn't count, "can't be used again until the next
 * dawn", "can be used twice, and it regains all expended uses at dawn",
 * "once per day", "once per turn". Anything else is left alone, as are two
 * properties that each count their own.
 */
export function statedLimit(rec: Entity): StatedLimit | null {
  const text = plainText(rec);
  const max = statedCharges(rec);
  if (max) {
    const back =
      /\b(?:regains?|replenish(?:es|ed)?)\b([^.]*)/i.exec(text)?.[1] ?? '';
    const amount = /^ (\d+(?:d\d+(?: ?[+-] ?\d+)?)?)\b/.exec(back)?.[1];
    const period = statedPeriod(back);
    return { max, ...(period && { period, ...(amount && { amount }) }) };
  }
  const again = sentences(text).flatMap((s) => {
    // "On a 1 or 2, it can't be used again until dawn": not each time.
    if (ON_OUTCOME.test(s)) return [];
    const back = backAt(AGAIN.exec(s)?.[1] ?? '') ?? restBefore(s);
    if (!back || NOT_A_USE.test(s)) return [];
    const [, times = '', nth = '', used = ''] = AFTER_MANY.exec(s) ?? [];
    const many =
      count(times) ?? TIME[(nth || used).toLowerCase()] ?? count(used);
    // "Once you have made five of them in a day, …": more than one, in words
    // this can't count by.
    if (!many && SO_MANY.test(s)) return [];
    return [
      {
        back: back as Pick<StatedLimit, 'period' | 'waits'>,
        max: many && many > 1 ? many : 1,
        apart: apart(rec, s),
      },
    ];
  });
  // "… until a certain amount of time has passed, as specified below."
  const said = again.find((a) => !/certain amount/.test(a.back.waits ?? ''));
  const [first] = said ? [said] : again;
  if (first)
    return {
      max: first.max,
      ...first.back,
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
  const bonus =
    /\bnumber of times equal to your proficiency bonus\b[^.]*(?:\.[^.]*)?\bregain(?:s|ing)? (?:all|both|any)\b([^.]*)/i.exec(
      text,
    );
  const rests = bonus && statedPeriod(bonus[1]);
  if (rests) return { max: '@prof', period: rests };
  const per =
    /(?<!\bat least )\b(once|twice|(\d+) ?x|(\w+) times) ?(?:per|each|every|a|\/) ?(?:(day|turn)|(week|month|year)|(short|long) rest)\b/i.exec(
      text,
    );
  const most =
    per && (count(per[2] ?? per[3] ?? '') ?? TIME[per[1].toLowerCase()]);
  if (!per || (!most && !/^once$/i.test(per[1]))) return null;
  if (per[5]) return { max: most ?? 1, waits: per[0].toLowerCase() };
  return {
    max: most ?? 1,
    period: per[6]
      ? per[6].toLowerCase() === 'short'
        ? 'sr'
        : 'lr'
      : per[4].toLowerCase(),
  };
}
