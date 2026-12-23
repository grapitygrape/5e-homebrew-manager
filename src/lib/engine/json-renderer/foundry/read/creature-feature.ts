// Generated copy, edits will be replaced.
/**
 * src/foundry/read/creature-feature.ts — a creature's traits and actions, as data.
 *
 * INTENT
 *   One reading per entry of a stat block's trait, action, bonus action,
 *   reaction and legendary action lists: its name without the bracketed
 *   limits, how often it can be used (a recharge, so many a day, a
 *   legendary action's cost), and what it does, read from the tags the
 *   site's stat blocks use: an attack roll ({@atkr m} {@hit 4}, reach or
 *   range, the damage after {@h}), or a saving throw ({@actSave dex}
 *   {@dc 13}, the area, the damage on a failure and what a success does).
 *   Damage that depends on how an attack hits is read from two regular
 *   phrasings: "…, or N (roll) Type damage if …" (or "plus … if …"), and
 *   "If …, the target takes an extra N (roll) Type damage".
 *
 *   Stat blocks written before the 2024 tags print a saving throw as
 *   prose: "must make a {@dc 18} Dexterity saving throw, taking 54
 *   ({@damage 12d8}) acid damage on a failed save, or half as much damage
 *   on a successful one" (or "… or take …", "On a failed save, …"). That
 *   wording is read the same way, whichever rules the file follows. So are
 *   "(Recharges after a Short or Long Rest)" and "(1/Turn)" in a name, and
 *   a creature that "makes a Wisdom ({@skill Perception}) check".
 *
 *   Also read: "(1/Round)", "(Recharges after a Short Rest)" and "(2/Short
 *   Rest)" in a name; a list of named options that each force a save, with
 *   the DC the list's introduction gives when an option has none; an area
 *   with no shape word ("in a 30-foot radius", "each creature within 10 feet
 *   of it"); the conditions a failed save or a hit imposes (`{@condition}`
 *   tags); "Failure by 5 or More: …" as an outcome of its own; a stat block's
 *   epic actions (every action after the header "… always takes its turn on
 *   Initiative count 20", and the ones that header lists); and a legendary
 *   group's lair actions (`readLairActions`).
 *
 *   What isn't the creature's doing stays out: a condition its own text
 *   gives the creature itself ("she has the Blinded condition",
 *   `selfSubject`); a save the creature makes ("the behemoth must succeed on
 *   a DC 21 Constitution saving throw or regurgitate …") when the feature
 *   forces another, and otherwise it is the creature's own save (`own`,
 *   aimed at itself); damage on later turns ("takes 10 (2d6 + 3)
 *   Bludgeoning damage plus 7 (2d6) Necrotic damage at the start of each of
 *   its turns"); another outcome's damage ("Failure by 5 or More: …", a
 *   list of named outcomes). A list whose options force different saves is
 *   an option each, even beside one that deals damage outright. Also read:
 *   a cylinder's height, "Success or Failure: …" damage (taken whatever the
 *   save), a save the feature only sets up ("At the end of its next turn,
 *   the golem explodes."), "On a failed save" a few sentences after a prose
 *   save, damage after "if used with two hands", and what sets off a
 *   trait's damage or save ("A creature that starts its turn within 30 feet
 *   of the dragon").
 *
 * REUSE NOTES
 *   - Pure. Input is one entry of a resolved creature; output is data.
 *   - `notes` lists what it saw but couldn't read.
 */
import type { Ability } from './spell.ts';
import {
  DAMAGE_TYPES,
  damageRolls,
  healingRoll,
  parseDice,
  type Roll,
} from './dice.ts';
import { sentences as sentencesOf, strings, untag } from './text.ts';

export type FeatureKind =
  'trait' | 'action' | 'bonus' | 'reaction' | 'legendary' | 'mythic' | 'lair';

export interface FeatureAttack {
  /** Melee, ranged, or either ("m,r"). */
  melee: boolean;
  ranged: boolean;
  spell: boolean;
  /** The printed to-hit bonus. */
  bonus: number | null;
  reach?: number;
  range?: { normal: number; long?: number };
  /** The damage on a hit, the first roll first. */
  damage: Roll[];
  /** Conditions a hit imposes ("it has the Grappled condition"). */
  conditions?: Condition[];
  /**
   * Damage that depends on how it hits ("or 18 (4d6 + 4) Piercing damage if
   * it had Advantage", "the target takes an extra 3 (1d6) damage"): a roll
   * that replaces the first one, or extra rolls on top of the hit.
   */
  variants?: AttackVariant[];
  /**
   * "{@damage 1d8 + 2} plus your Wisdom modifier Slashing damage": the
   * summoner's ability whose modifier the hit adds ("Wisdom"). It's left out
   * of the roll, as "+ summonSpellLevel" is: the summoning spell's summon
   * activity adds it.
   */
  summonerModifier?: string;
}

export interface AttackVariant {
  /** A name for its activity ("Attack with Advantage"). */
  name: string;
  /** It replaces the hit's first roll; otherwise it adds to the hit. */
  replace: boolean;
  /** The roll it replaces it with when used with two hands (a versatile weapon). */
  versatile?: boolean;
  damage: Roll[];
}

export interface FeatureSave {
  abilities: Ability[];
  dc: number | null;
  /** The damage on a failed save. */
  damage: Roll[];
  /** What a successful save does: half the damage, none of it, or all of
   * it ("Success or Failure: 14 (4d6) Necrotic damage"). */
  onSave: 'half' | 'none' | 'full';
  /** The creature's own save, against its own weakness ("If the behemoth
   * takes cold and fire damage in one turn, it must succeed on a DC 15
   * Constitution saving throw or drop to 0 Hit Points"): aimed at itself. */
  own?: boolean;
  /** Conditions a failed save imposes ("and be blinded for 1 minute"). */
  conditions?: Condition[];
  /**
   * "Failure by 5 or More: 132 (24d10) Psychic damage …": what a failure by
   * that much deals instead, apart from the main damage.
   */
  failBy?: { margin: number; damage: Roll[] };
  /**
   * When the save comes later than the feature's use ("At the end of its
   * next turn, the golem dies and explodes."): its own trigger.
   */
  trigger?: string;
}

/** A condition a tag names, with the source the tag gives ('' for none). */
export interface Condition {
  name: string;
  source: string;
}

export interface FeatureArea {
  shape: string;
  size: number;
  width?: number;
  /** A cylinder's height ("10-foot radius, 40-foot high Cylinder"). */
  height?: number;
}

export interface FeatureReading {
  kind: FeatureKind;
  /** The name without its limits ("Acid Breath"). */
  name: string;
  /** The name as printed, untagged ("Acid Breath (Recharge 5–6)"). */
  label: string;
  entries: unknown[];
  /** Recharges on this roll of a d6 or higher. */
  recharge?: number;
  /** So many uses a day. */
  perDay?: number;
  /** A legendary action's cost in actions. */
  cost?: number;
  /** "(Recharges after a Short or Long Rest)": one use, back on that rest. */
  rest?: 'sr' | 'lr';
  /** "(1/Turn)": so many uses a turn. */
  perTurn?: number;
  /** "(1/Round)": so many uses a round (back at the start of its turn). */
  perRound?: number;
  /** "(2/Short Rest)": the uses `rest` gives back, when more than one. */
  restUses?: number;
  /**
   * An epic action (a stat block whose creature "always takes its turn on
   * Initiative count 20" and acts at the end of each player character's
   * turn), or the header that introduces them.
   */
  epic?: 'action' | 'header';
  /** A trait used "as a bonus action". */
  bonusAction?: boolean;
  /** The ability check it makes ("makes a Wisdom (Perception) check"). */
  check?: { ability: Ability; skill: string };
  attack?: FeatureAttack;
  save?: FeatureSave;
  area?: FeatureArea;
  /**
   * A choice of saving throws, each a named item of a list ("Fire Breath",
   * "Sleep Breath"), when every item of it forces one.
   */
  options?: {
    name: string;
    /** The save it forces; an option with none deals `damage` outright. */
    save?: FeatureSave;
    damage?: Roll[];
    area?: FeatureArea;
    ongoing?: Roll[];
  }[];
  multiattack: boolean;
  /** The spell it casts ("uses Spellcasting to cast Fear"). */
  casts?: { name: string; source: string; level?: number };
  /** Damage it deals with no attack or save (a fire aura). */
  damage?: Roll[];
  /** Hit Points it regains (Regeneration). */
  heal?: Roll;
  /** When in a round it happens: "at the start of each of its turns". */
  timing?: 'turnStart' | 'turnEnd';
  /**
   * What sets off a trait's damage, healing or save, in its own words ("A
   * creature that starts its turn within 30 feet of the dragon", "it ends
   * its turn inside an object").
   */
  trigger?: string;
  /**
   * Damage an attack or save goes on dealing ("takes 21 (6d6) Acid damage
   * at the start of each of its turns"), apart from what it deals at once.
   */
  ongoing?: Roll[];
  /**
   * "If a thrown target strikes a solid surface, the target takes 3 (1d6)
   * bludgeoning damage for every 10 feet it was thrown": the damage per 10
   * feet, the most 10-foot steps the text allows ("thrown up to 60 feet":
   * 6), and whether the save it forces deals "the same damage".
   */
  collision?: { damage: Roll[]; steps?: number; save?: boolean };
  /** The DC to escape the grapple it imposes. */
  escape?: number;
  /** Legendary Resistance: its uses a day. */
  legendaryResistance?: number;
  notes: string[];
}

const ABILITY = /^(str|dex|con|int|wis|cha)$/;
const ABILITY_NAME =
  'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';
/** "a {@dc 14} Constitution saving throw", "DC 14 Strength or Dexterity saving throw". */
const PROSE_SAVE = new RegExp(
  String.raw`(?:\{@dc (\d+)\}|\bDC (\d+))\s+(${ABILITY_NAME})(?:\s+or\s+(${ABILITY_NAME}))?\s+saving throw`,
  'i',
);
/**
 * "must succeed on an Intelligence saving throw" with no DC of its own: a
 * list's option whose DC its introduction gives ("The DC for all saving
 * throws is 18").
 */
const BARE_SAVE = new RegExp(
  String.raw`\b(?:succeed on|make|makes) an?\s+(${ABILITY_NAME})(?:\s+or\s+(${ABILITY_NAME}))?\s+saving throw`,
  'i',
);
/** "The DC for all saving throws is 18", "(save DC 18)". */
const SHARED_DC =
  /\bDC (?:for (?:all |these |the |each )?(?:saving throws?|saves?) )?is (\d+)|\bsave DC (\d+)|\{@dc (\d+)\}|\bDC (\d+)/i;
/** A sentence's end: a full stop before a capital letter, or the text's end. */
const SENTENCE_END = /\.(?:\s+(?=[A-Z])|\s*$)/;
const abilityKey = (name: string) => name.slice(0, 3).toLowerCase() as Ability;
const TYPES = DAMAGE_TYPES.join('|');
const FLAT = new RegExp(String.raw`\{@h\}(\d+)\s+(${TYPES})\s+damage`, 'i');
const AREA =
  /(\d+)[- ]foot(?:[- ]radius|[- ]long)?,?(?:\s+(\d+)[- ]foot[- ]wide)?(?:,?\s+(\d+)[- ]foot[- ](?:high|tall))?\s+(?:\{@variantrule\s+)?(cone|cube|cylinder|emanation|line|sphere)(?:\s+that is (\d+) feet wide)?/i;
/** "a 40-foot-tall Cylinder with a 10-foot radius". */
const TALL_CYLINDER =
  /(\d+)[- ]foot[- ](?:high|tall)\s+cylinder\s+with an? (\d+)[- ]foot[- ]radius/i;
/** "in a 30-foot radius": a radius with no shape word. */
const RADIUS = /\b(?:in )?an? (\d+)[- ]foot[- ]radius\b/i;
/** "Each creature within 5 feet of it": a radius around the creature. */
const AROUND =
  /\b(?:each|every|all)(?: other)? creatures?\b[^.]{0,40}?\bwithin (\d+) (?:feet|ft\.?) of (it|itself|him|her|them|the [^.,;]{1,40}?)(?=[\s,.;]|$)/i;

/** "an extra 14 ({@damage 4d6}) damage" (the brackets sometimes left
 * out): a roll with no damage type. */
const UNTYPED = /\d+\s+\(?\{@damage ([^}|]+)[^}]*\}\)?\s+damage\b/gi;

/**
 * The damage a part of the text deals, with a flat "1 Piercing damage"
 * first. With no typed roll, rolls of no type count ("an extra 14 (4d6)
 * damage").
 */
function rolls(text: string): Roll[] {
  const out = damageRolls(text);
  if (!out.length)
    for (const m of text.matchAll(UNTYPED)) {
      const dice = parseDice(m[1]);
      if (dice) out.push({ ...dice, kind: 'damage', types: [] });
    }
  const flat = FLAT.exec(text);
  if (flat)
    out.unshift({
      number: 0,
      die: 0,
      bonus: flat[1],
      kind: 'damage',
      types: [flat[2].toLowerCase() as Roll['types'][number]],
    });
  return out;
}

/** "5 ({@damage 1d6 + 2}) Piercing damage", or a flat "1 Piercing damage". */
const CHUNK = String.raw`\d+\s+(?:\(\{@(?:damage|dice) [^}]+\}\)\s+)?(?:${TYPES})(?:,?\s+or\s+(?:${TYPES}))?\s+damage`;
/** "…, or CHUNK if COND" (replaces) and "…, plus CHUNK if COND" (adds);
 * COND stops before ", plus 9 (2d8) Radiant damage" that follows it. */
const IF_CLAUSE = new RegExp(
  String.raw`(?:,|\u2014|\s)\s*(or|plus)\s+(${CHUNK})\s+if\s+([^.\u2014]+?)(?=,\s*(?:plus|and)\s+\d|[.\u2014]|$)`,
  'gi',
);
/** "If COND, the target takes an extra CHUNK". */
const IF_EXTRA = new RegExp(
  String.raw`\bIf\s+([^.]+?),\s+the target takes an extra\s+(${CHUNK})`,
  'gi',
);

const EACH_TURN = String.raw`at the (?:start|end) of each of [^.,]{0,40}?turns`;
/** CHUNK, or several ("10 (2d6 + 3) Bludgeoning damage plus 7 (2d6)
 * Necrotic damage"). */
const CHUNKS = String.raw`${CHUNK}(?:,?\s+(?:plus|and)\s+${CHUNK})*`;
/** "takes CHUNK at the start of each of its turns", or the other way round. */
const ONGOING = [
  new RegExp(
    String.raw`takes\s+(${CHUNKS})(?:\s+and\s+[^.,]{0,100}?)?\s+${EACH_TURN}`,
    'gi',
  ),
  new RegExp(
    String.raw`\b${EACH_TURN},\s+[^.]{0,60}?takes\s+(${CHUNKS})`,
    'gi',
  ),
  // "A grappled creature takes 21 (6d6) acid damage at the start of its
  // turn"; "… when it starts its turn".
  new RegExp(
    String.raw`takes\s+(${CHUNKS})\s+(?:at the (?:start|end) of (?:its|their) turns?|when it (?:starts|ends) its turn)\b`,
    'gi',
  ),
  // "A creature that starts its turn restrained by the tentacles takes 10
  // (3d6) bludgeoning damage", "Any creature that starts its turn in the
  // burning slime takes …".
  new RegExp(
    String.raw`\b(?:creature|target)\s+(?:that|who)\s+(?:starts|ends)\s+(?:its|their)\s+turn\b[^.]{0,60}?\btakes\s+(${CHUNKS})`,
    'gi',
  ),
];
/** "loses 5 ({@dice 1d10}) Hit Points at the start of each of its turns". */
const ONGOING_LOSS = new RegExp(
  String.raw`loses?\s+\d+\s+\(\{@(?:dice|damage) ([^}|]+)[^}]*\}\)\s+(?:\{@variantrule Hit Points[^}]*\}|Hit Points)\s+${EACH_TURN}`,
  'gi',
);

/** Damage it goes on dealing each turn, and the text without it. */
function ongoingDamage(text: string): { rest: string; damage: Roll[] } {
  const damage: Roll[] = [];
  let rest = text;
  for (const rx of ONGOING)
    rest = rest.replace(rx, (m, chunk: string) => {
      const r = damageRolls(chunk);
      damage.push(...r);
      return r.length ? m.replace(chunk, '') : m;
    });
  rest = rest.replace(ONGOING_LOSS, (m, formula: string) => {
    const dice = parseDice(formula);
    if (!dice) return m;
    damage.push({ ...dice, kind: 'damage', types: [] });
    return '';
  });
  return { rest, damage };
}

/** A name for a variant's activity, from its condition. */
function variantName(cond: string, replace: boolean): string {
  const plain = untag(cond).trim();
  if (/\btwo hands\b/i.test(plain)) return 'Two-Handed Attack';
  if (/\badvantage\b/i.test(plain)) return 'Attack with Advantage';
  if (/\bmoved\b/i.test(plain)) return 'Moving Attack';
  if (/\bbloodied\b/i.test(plain)) return 'Bloodied Attack';
  return replace ? 'Alternate Attack' : 'Extra Damage';
}

/** The hit's damage, without the parts that depend on how it hits, and those parts. */
function hitDamage(hit: string): { damage: Roll[]; variants: AttackVariant[] } {
  const variants: AttackVariant[] = [];
  let main = hit.replace(IF_CLAUSE, (_m, how: string, chunk: string, cond) => {
    const replace = how.toLowerCase() === 'or';
    const damage = replace ? rolls(`{@h}${chunk}`) : damageRolls(chunk);
    if (damage.length)
      variants.push({
        name: variantName(cond, replace),
        replace,
        ...(replace && /\btwo hands\b/i.test(cond) && { versatile: true }),
        damage,
      });
    return damage.length ? '' : _m;
  });
  main = main.replace(IF_EXTRA, (m, cond: string, chunk: string) => {
    const damage = damageRolls(chunk);
    if (!damage.length) return m;
    variants.push({ name: variantName(cond, false), replace: false, damage });
    return m.replace(chunk, '');
  });
  return { damage: rolls(main), variants };
}

/** "{@damage 1d6} plus PB piercing damage": the proficiency bonus after the
 * tag, moved into it ("{@damage 1d6 + PB}", which parseDice reads). */
const PB_AFTER = /\{@damage ([^}|]+)([^}]*)\}(\)?)\s+(?:plus|\+)\s+PB\b/gi;
/** "{@damage 1d8 + 2} plus your Wisdom modifier Slashing damage": the
 * summoner's modifier, between the roll and its types. */
const YOUR_MODIFIER = new RegExp(
  String.raw`(\{@damage [^}]+\}\)?)\s+(?:plus|\+)\s+your\s+(${ABILITY_NAME}|spellcasting ability)\s+modifier(?=\s+(?:of\s+)?(?:${TYPES})\b)`,
  'gi',
);
/** "{@damage 1d8 + 3} of Radiant …": "of" before the types. */
const OF_TYPES = new RegExp(
  String.raw`(\{@damage [^}]+\}\)?)\s+of\s+(?=(?:${TYPES})\b)`,
  'gi',
);
/** "Cold (Water only), or Fire (Fire only) damage": a note on which form
 * deals a type, after the type. */
const TYPE_NOTE = new RegExp(
  String.raw`\b(${TYPES})\s+\([^()]{1,30}\)(?=,|\s+(?:or|and)\s|\s+damage\b)`,
  'gi',
);
/** "{@damage 1d6 + 2} piercing damage or {@damage 1d6 + 2} bludgeoning
 * damage (your choice)": one roll, of either type. */
const EITHER_TYPE = new RegExp(
  String.raw`(\{@damage ([^}|]+)[^}]*\}\)?\s+)(${TYPES})\s+damage,?\s+or\s+(?:\d+\s+\()?\{@damage \2(?:\|[^}]*)?\}\)?\s+(${TYPES})\s+damage(?=\s*\(your choice)`,
  'gi',
);

/**
 * A hit's wording of a summoned creature's damage, in the shape the damage
 * readers take: "plus PB" inside the roll, the summoner's modifier taken out
 * (and returned), a note on a type ("(Earth only)") and "of" before the types
 * dropped, and the same roll of either of two types as one roll of both
 * (as dnd5e writes a choice of type: one part, every type).
 */
function summonedHit(hit: string): { text: string; modifier?: string } {
  let modifier: string | undefined;
  const text = hit
    .replace(
      PB_AFTER,
      (_m, f: string, rest: string, close: string) =>
        `{@damage ${f.trimEnd()} + PB${rest}}${close}`,
    )
    .replace(YOUR_MODIFIER, (_m, roll: string, ability: string) => {
      modifier ??= ability;
      return roll;
    })
    .replace(OF_TYPES, '$1 ')
    .replace(TYPE_NOTE, '$1')
    .replace(EITHER_TYPE, '$1$3 or $4 damage');
  return { text, ...(modifier && { modifier }) };
}

function readAttack(text: string, self = ''): FeatureAttack | undefined {
  const atk = /\{@atkr? ([a-z,]+)\}/.exec(text);
  if (!atk) return undefined;
  const kinds = atk[1].split(',');
  const hit = /\{@hit ([+-]?\d+)\}/.exec(text);
  const reach = /reach (\d+) ft/.exec(text);
  const range = /range (\d+)(?:\/(\d+))? ft/.exec(text);
  // The hit's damage stops where a saving throw it forces begins.
  const hitText = text
    .split('{@h}')
    .slice(1)
    .join('{@h}')
    .split('{@actSave ')[0];
  const prose = PROSE_SAVE.exec(hitText);
  const after = prose ? hitText.slice(0, prose.index) : hitText;
  const summoned = summonedHit(after);
  const { damage, variants } = hitDamage(`{@h}${summoned.text}`);
  const conditions = conditionsIn(after, self);
  return {
    melee: kinds.some((k) => k.startsWith('m')),
    ranged: kinds.some((k) => k.startsWith('r')),
    spell: kinds.some((k) => k.endsWith('s')),
    bonus: hit ? Number(hit[1]) : null,
    ...(reach && { reach: Number(reach[1]) }),
    ...(range && {
      range: {
        normal: Number(range[1]),
        ...(range[2] && { long: Number(range[2]) }),
      },
    }),
    damage,
    ...(conditions.length && { conditions }),
    ...(variants.length && { variants }),
    ...(summoned.modifier &&
      damage.length && { summonerModifier: summoned.modifier }),
  };
}

/**
 * A saving throw in prose: the abilities and DC, the damage the rest of its
 * sentence (and a following "On a failed save, …") deals, and whether a
 * success halves it.
 */
function readProseSave(
  text: string,
  sharedDc?: number,
  self = '',
): FeatureSave | undefined {
  // The first save it forces: not one the creature itself makes ("the
  // behemoth must succeed on a DC 20 Constitution saving throw or
  // regurgitate …").
  const forced = (rx: RegExp) =>
    [...text.matchAll(new RegExp(rx.source, 'gi'))].find(
      (x) => !ownSave(text.slice(0, x.index), self),
    );
  const m = forced(PROSE_SAVE);
  // A save with no DC of its own takes the one its list gives.
  const bare = !m && sharedDc != null ? (forced(BARE_SAVE) ?? null) : null;
  // With none forced, the creature's own save, as the creature's to roll
  // (2026-12-15: a save activity, as the module packs write it).
  const own =
    !m && !bare && self
      ? (new RegExp(PROSE_SAVE.source, 'i').exec(text) ?? undefined)
      : undefined;
  const found = m ?? bare ?? own;
  if (!found) return undefined;
  const hit = m ?? own;
  const names = hit ? [hit[3], hit[4]] : [bare![1], bare![2]];
  const after = text.slice(found.index + found[0].length);
  const end = SENTENCE_END.exec(after);
  let fail = end ? after.slice(0, end.index) : after;
  let next = end ? after.slice(end.index + end[0].length) : '';
  // "… saving throw. They take 42 (12d6) necrotic damage on a failed
  // saving throw, and half as much on a successful one."
  const takes = SENTENCE_END.exec(next);
  const nextOne = takes ? next.slice(0, takes.index) : next;
  const onFail =
    /^On a (?:failed save|failure|failed saving throw)\b/i.test(next) ||
    (!rolls(fail).length &&
      /\bon a failed sav(?:e|ing throw)\b/i.test(nextOne) &&
      rolls(nextOne).length > 0);
  if (onFail) {
    const e = SENTENCE_END.exec(next);
    fail += ' ' + (e ? next.slice(0, e.index) : next);
    next = e ? next.slice(e.index + e[0].length) : '';
  } else if (!rolls(fail).length) {
    // "On a successful save, … . On a failed save, the creature takes 35
    // (10d6) bludgeoning damage …": a few sentences on, before another save.
    let rest = next;
    for (let i = 0; i < 3 && rest; i++) {
      const e = SENTENCE_END.exec(rest);
      const one = e ? rest.slice(0, e.index) : rest;
      if (PROSE_SAVE.test(one)) break;
      if (
        // "On a failed save, …", or "A creature takes 35 (10d6) fire damage
        // … on a failed save, or half as much damage on a successful one."
        (/^On a (?:failed save|failure|failed saving throw)\b/i.test(one) ||
          /\bon (?:a )?failed sav(?:e|ing throw)\b/i.test(one)) &&
        rolls(one).length
      ) {
        fail += ' ' + one;
        break;
      }
      rest = e ? rest.slice(e.index + e[0].length) : '';
    }
  }
  const nextSentence = SENTENCE_END.exec(next);
  // What a success does: in the sentences after the save, unless another
  // save follows ("On a successful save, the target takes half as much
  // damage" may come two sentences on).
  const success = PROSE_SAVE.test(next)
    ? `${fail} ${nextSentence ? next.slice(0, nextSentence.index) : next}`
    : `${fail} ${next}`;
  // "taking … on a failed save, or half as much damage on a successful
  // one"; "On a successful save, it takes half as much damage".
  const half =
    /half as much damage on a success|half as much on a success|successful save,[^.]*half as much/i;
  const conditions = conditionsIn(fail, self);
  return {
    abilities: names.filter((a): a is string => !!a).map(abilityKey),
    dc: hit ? Number(hit[1] ?? hit[2]) : sharedDc!,
    damage: rolls(
      fail.replace(
        /(?:,\s*)?(?:and )?(?:on a successful (?:save|one)|half as much)[^.]*$/i,
        '',
      ),
    ),
    onSave: half.test(success) ? 'half' : 'none',
    ...(conditions.length && { conditions }),
    ...(own && { own: true }),
  };
}

/**
 * "If the boar moves at least 20 feet straight toward a target and then
 * hits it with a tusk attack on the same turn, the target takes an extra 3
 * (1d6) slashing damage. If the target is a creature, it must succeed on a
 * DC 11 Strength saving throw or be knocked prone.": a charge, whose extra
 * damage comes with the hit whatever the save. dnd5e's 2014 compendium
 * writes it as the save's damage, taken in full on a success.
 */
const CHARGE =
  /\bIf\s+([^.,]{1,60}?\s+(?:moves|rolls)\s+at least\s+\d+\s+(?:feet|ft\.)\s+straight toward\s+(?:a|the)\s+(?:target|creature)\b[^.]*?),\s+the target takes an extra\s+([^.]*?(?<!@)\bdamage)\b/i;

/** "takes 3 ({@damage 1d6}) bludgeoning damage for every 10 feet it was
 * thrown": damage that grows with the distance (`collision`). */
const PER_TEN_FEET = new RegExp(
  String.raw`\btakes?\s+((?:\d+\s+\()?\{@damage [^}]+\}\)?\s+(?:(?:${TYPES})\s+)?damage)\s+for (?:every|each) 10 feet\b`,
  'i',
);
/** "is thrown up to 60 feet", "is flung up 20 feet away". */
const THROWN_UP_TO = /\b(?:thrown|flung)\s+up(?:\s+to)?\s+(\d+)\s+feet\b/i;

/**
 * "The target takes 18 (4d8) psychic damage, and it must succeed on a DC 14
 * Intelligence saving throw or be stunned": damage taken whatever the save
 * that follows (in the same sentence or the next). dnd5e's 2014 compendium
 * writes it as the save's damage, taken in full (Feeblemind, as Charge).
 */
const TAKES_THEN_SAVE =
  /(?:^|[.!]\s+)(?:The|That) (?:target|creature|caster) takes\s+([^.]*?(?<!@)\bdamage)\b/;

/** "Failure by 5 or More: …": the margin and what follows it. */
const FAIL_BY = /\bFailure by (\d+) or More:\s*/i;

const CONDITION_TAG = /\{@condition ([^}|]+)(?:\|([^}|]*))?[^}]*\}/gi;
/** A sentence that only speaks of a condition ("can't be charmed", "ends
 * the Frightened condition"), as the spell reader has it. */
const NOT_IMPOSED =
  /\b(?:ends?|ending|removes?|suppress(?:es)?)\s+(?:the|a|any|one|its|that|each)\b[^.]*\bcondition|\b(?:immune|immunity|can't be|cannot be|can't become|advantage|unless|if (?:the|a|it)\b[^.]*\bhas)\b/i;

/** The words of a creature's name that may stand for it ("mire",
 * "hag"; not "the"). */
const nameWords = (self: string): Set<string> =>
  new Set(
    self
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length > 2 && w !== 'the'),
  );

/** dnd5e's own way to name the creature in its text, as its 2014 compendium
 * writes activation conditions: the actor's name, lower-cased, wherever the
 * feature sits. */
export const SELF_LOOKUP = '[[lookup @name lowercase]]{monster}';

/**
 * A trigger with the creature's name replaced by `SELF_LOOKUP` ("within 10
 * feet of the toad" → "within 10 feet of the [[lookup @name lowercase]]
 * {monster}"), so the condition reads right on a copy renamed in a world.
 * "the" and the longest run of the name's words after it are replaced; a
 * possessive keeps its "'s".
 */
export function withSelfLookup(text: string, self: string): string {
  const words = nameWords(self);
  if (!words.size) return text;
  const named = (w: string) => {
    const x = w.toLowerCase().replace(/['’]s$/, '');
    return words.has(x) || words.has(x.replace(/(?:es|s)$/, ''));
  };
  // Each "the" and the run of the name's words after it (a possessive ends
  // the run), when there's at least one; punctuation stays.
  const t = text.split(/(\s+)/);
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    let k = i + 2;
    let last = '';
    while (/^the$/i.test(t[i]) && k < t.length) {
      const m = /^([A-Za-z'’-]*?)(['’]s)?([^A-Za-z'’-]*)$/.exec(t[k]);
      if (!m || !named(m[1])) break;
      last = (m[2] ?? '') + m[3];
      k += 2;
      if (last) break;
    }
    if (k === i + 2) out.push(t[i]);
    else {
      out.push(`${t[i]} ${SELF_LOOKUP}${last}`);
      i = k - 2;
    }
  }
  return out.join('');
}

/**
 * Whether the subject of the clause `before` ends in is the creature
 * itself: "she gains the …", "the hag has the …", "the behemoth must
 * succeed on …" (`verbs`, the verb before the text that follows). A clause
 * about others ("each creature within 10 feet of the hag must …", "the
 * target has …") isn't. "it" is the creature only when the sentence named
 * it first ("If the behemoth takes 30 damage …, it must succeed").
 */
export function selfSubject(
  before: string,
  self: string,
  verbs = String.raw`gains?|has|have|is|becomes?|falls?|suffers?`,
): boolean {
  if (!self) return false;
  const plain = untag(before);
  const m = new RegExp(
    String.raw`(?:^|[,;:])\s*(?:(?:and|then)\s+)?([^,;:]*?)\s+(?:${verbs})\b[^,;:.]*$`,
    'i',
  ).exec(plain);
  if (!m) return false;
  const clause = m[1].trim().toLowerCase();
  if (
    !clause ||
    /\b(?:creatures?|targets?|each|every|all|any|anyone|someone|ally|allies|enemy|enemies|attackers?|objects?|those|who|whom|which|you|your)\b/.test(
      clause,
    )
  )
    return false;
  const words = nameWords(self);
  const named = (s: string) =>
    s
      .split(/[^a-z]+/)
      .some((w) => words.has(w) || words.has(w.replace(/(?:es|s)$/, '')));
  if (/(?:^|\s)(?:she|he)$/.test(clause)) return true;
  if (/(?:^|\s)it$/.test(clause)) {
    // The sentence's first named subject says who "it" is.
    const first = /\b(the\s+[a-z][\w'’-]*(?:\s+[a-z][\w'’-]*){0,2})/.exec(
      plain.slice(0, m.index).toLowerCase(),
    );
    return (
      !!first && !/\b(?:creature|target)\b/.test(first[1]) && named(first[1])
    );
  }
  // Who it is, not what's said of them ("one humanoid grappled by the
  // leech" is the humanoid).
  return named(
    clause.split(/\s+(?:by|of|within|near|from|with|that|in|on|at)\s+/)[0],
  );
}

/** The conditions a text imposes, from its `{@condition}` tags; not those
 * the creature itself (`self`) gets ("she has the Blinded condition"). */
export function conditionsIn(text: string, self = ''): Condition[] {
  const out: Condition[] = [];
  for (const sentence of sentencesOf(text)) {
    if (NOT_IMPOSED.test(untag(sentence))) continue;
    for (const m of sentence.matchAll(CONDITION_TAG)) {
      if (selfSubject(sentence.slice(0, m.index), self)) continue;
      const c = {
        name: m[1].trim().toLowerCase(),
        source: (m[2] ?? '').trim(),
      };
      if (!out.some((o) => o.name === c.name)) out.push(c);
    }
  }
  return out;
}

/** Whether the save that follows `before` is one the creature itself
 * makes ("the behemoth must succeed on …", "it must make …" after the
 * sentence named it). */
const ownSave = (before: string, self: string): boolean => {
  const sentence = before.split(SENTENCE_END).pop() ?? before;
  return selfSubject(
    sentence.replace(/\{@dc \d+\}\s*$|\bDC \d+\s*$/i, ''),
    self,
    String.raw`must\s+(?:succeed\s+on|make|attempt)`,
  );
};

/** "At the end of its next turn, the golem dies and explodes.": a
 * save that comes later than the feature's use, by its trigger. */
const LATER =
  /(?:^|[.!]\s+)((?:At the (?:start|end) of (?:its|their|his|her) next turn|When (?:it|the [\w' -]{1,40}?) dies)[^.]*)\.\s*$/i;

function readSave(
  text: string,
  sharedDc?: number,
  self = '',
): FeatureSave | undefined {
  const save = /\{@actSave ([a-z,]+)\}/.exec(text);
  if (!save) return readProseSave(text, sharedDc, self);
  const later = LATER.exec(untag(text.slice(0, save.index)).trim());
  const dc = /\{@dc (\d+)\}/.exec(text);
  const fail =
    /\{@actSaveFail(?: \d+)?\}(.*?)(?=\{@actSave(?:Success|SuccessOrFail|Fail \d)|$)/s.exec(
      text,
    );
  const success = /\{@actSaveSuccess\}([^{]*)/.exec(text);
  // "Success or Failure: 14 (4d6) Necrotic damage": taken whatever the
  // save, when a failure deals none of its own.
  const either =
    /\{@actSaveSuccessOrFail\}(.*?)(?=\{@actSave(?:Success|Fail)\b|$)/s.exec(
      text,
    );
  // "Failure by 5 or More: …" is another outcome, not more damage.
  const failText = fail?.[1] ?? '';
  const by = FAIL_BY.exec(failText);
  const main = by ? failText.slice(0, by.index) : failText;
  const byDamage = by ? rolls(failText.slice(by.index + by[0].length)) : [];
  const conditions = conditionsIn(main, self);
  const failDamage = rolls(main);
  const always = either && !failDamage.length ? rolls(either[1]) : [];
  return {
    abilities: save[1].split(',').filter((a): a is Ability => ABILITY.test(a)),
    dc: dc ? Number(dc[1]) : null,
    damage: always.length ? always : failDamage,
    onSave: always.length
      ? 'full'
      : success && /half/i.test(success[1])
        ? 'half'
        : 'none',
    ...(conditions.length && { conditions }),
    ...(by &&
      byDamage.length && {
        failBy: { margin: Number(by[1]), damage: byDamage },
      }),
    ...(later && { trigger: withSelfLookup(later[1].trim(), self) }),
  };
}

/**
 * The area a text names: a shape ("a 15-foot cone"), a radius with no shape
 * ("in a 30-foot radius"), or the creatures within so many feet of the
 * creature itself (`self`, its name: "within 30 feet of the warp witch").
 */
export function areaOf(text: string, self = ''): FeatureArea | undefined {
  const plain = untag(text);
  const tall = TALL_CYLINDER.exec(plain);
  if (tall)
    return {
      shape: 'cylinder',
      size: Number(tall[2]),
      height: Number(tall[1]),
    };
  const area = AREA.exec(plain);
  if (area)
    return {
      shape: area[4].toLowerCase(),
      size: Number(area[1]),
      ...((area[2] || area[5]) && { width: Number(area[2] || area[5]) }),
      ...(area[3] && { height: Number(area[3]) }),
    };
  const radius = RADIUS.exec(plain);
  if (radius) return { shape: 'radius', size: Number(radius[1]) };
  const around = AROUND.exec(plain);
  if (around && isSelf(around[2], self))
    return { shape: 'radius', size: Number(around[1]) };
  return undefined;
}

/** Whether "it", "the sea hag" or "the Tidecaller" is the creature
 * itself: a pronoun, or "the" and a word of its name. */
function isSelf(who: string, self: string): boolean {
  if (!/^the /i.test(who)) return true;
  const words = new Set(
    self
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length > 2 && w !== 'the'),
  );
  return who
    .toLowerCase()
    .replace(/^the /, '')
    .split(/[^a-z]+/)
    .some((w) => words.has(w.replace(/(?:es|s)$/, '')) || words.has(w));
}

/** "(2/Round)", "(Recharges after a Short Rest)" and the rest of a name's
 * limits, which leave the name. */
const LIMITS =
  /\s*\((?:[^()]*\/Day[^()]*|(?:Costs )?\d+ Actions|\d+\/(?:Turn|Round|Short Rest|Long Rest)|Recharges (?:after|on) an? (?:(?:Short or )?Long|Short) Rest)\)/i;

/**
 * One entry of a stat block's lists.
 *
 * @param self  the creature's name, so "within 30 feet of the warp witch"
 *              is an area around it
 */
export function readFeature(
  entry: unknown,
  kind: FeatureKind,
  self = '',
): FeatureReading {
  const o = (entry ?? {}) as Record<string, unknown>;
  const rawName = String(o.name ?? '');
  const label = untag(
    rawName.replace(
      /\{@recharge ?(\d*)\}/,
      (_m, n) => `(Recharge ${n || 6}${n && n !== '6' ? '–6' : ''})`,
    ),
  ).trim();
  const entries = Array.isArray(o.entries) ? o.entries : [];
  const text = strings(entries).join(' ');
  const notes: string[] = [];
  const out: FeatureReading = {
    kind,
    // Without its limits, and without a trailing full stop ("Summon
    // Shadows.").
    name: untag(rawName.replace(/\{@recharge[^}]*\}/, '').replace(LIMITS, ''))
      .trim()
      .replace(/\.$/, ''),
    label,
    entries,
    multiattack: /^multiattack$/i.test(rawName.trim()),
    notes,
  };
  const recharge = /\{@recharge ?(\d*)\}/.exec(rawName);
  if (recharge) out.recharge = recharge[1] ? Number(recharge[1]) : 6;
  const perDay = /\((\d+)\/Day/i.exec(rawName);
  if (perDay) out.perDay = Number(perDay[1]);
  const cost = /\((?:Costs )?(\d+) Actions\)/i.exec(rawName);
  // "(Recharges after a Short or Long Rest)" and "(Recharges after a Short
  // Rest)" come back on a short rest; "(… Long Rest)" on a long one.
  const rest =
    /\(Recharges (?:after|on) an? ((?:Short or )?Long|Short) Rest\)/i.exec(
      rawName,
    );
  if (rest) out.rest = /short/i.test(rest[1]) ? 'sr' : 'lr';
  const perRest = /\((\d+)\/(Short|Long) Rest\)/i.exec(rawName);
  if (perRest) {
    out.rest = /short/i.test(perRest[2]) ? 'sr' : 'lr';
    if (Number(perRest[1]) > 1) out.restUses = Number(perRest[1]);
  }
  const perTurn = /\((\d+)\/Turn\)/i.exec(rawName);
  if (perTurn) out.perTurn = Number(perTurn[1]);
  const perRound = /\((\d+)\/Round\)/i.exec(rawName);
  if (perRound) out.perRound = Number(perRound[1]);
  if (kind === 'legendary') out.cost = cost ? Number(cost[1]) : 1;
  if (/^legendary resistance/i.test(out.name))
    out.legendaryResistance = out.perDay ?? 3;
  const escape = /escape (?:\{@dc |DC )(\d+)/i.exec(text);
  if (escape) out.escape = Number(escape[1]);
  const cast =
    /\bcasts?\s+(?:the\s+)?\{@spell ([^}|]+)(?:\|([^}|]*))?[^}]*\}(?:\s*\(level (\d+) version\))?/i.exec(
      text,
    );
  // A Multiattack that may swap an attack for a spell doesn't cast it.
  if (cast && !out.multiattack)
    out.casts = {
      name: cast[1].trim(),
      source: (cast[2] || 'PHB').trim(),
      ...(cast[3] && { level: Number(cast[3]) }),
    };
  // "uses one of the following breath weapons": a list of named options
  // that each force a save, with the DC the list gives when they don't.
  // After a hit ("the target is subjected to one of the following
  // effects"), they're what the hit leads to; the hit's own damage is the
  // text outside the list.
  const options = readOptions(entries, self);
  if (options) out.options = options;
  const outside = strings(entries.filter((e) => !isList(e))).join(' ');
  // What it goes on dealing each turn isn't part of the hit or the failed save.
  const ongoing =
    /\{@atkr?\s|\{@actSave\s/.test(text) || PROSE_SAVE.test(text)
      ? ongoingDamage(options ? outside : text)
      : { rest: text, damage: [] };
  if (ongoing.damage.length) out.ongoing = ongoing.damage;
  const attack = readAttack(ongoing.rest, self);
  if (attack) out.attack = attack;
  // The feature's own save, outside its options' list. A list of named
  // items is other outcomes ("one of the following effects depending on
  // the attached limb"), not more of the save's damage.
  const named = entries.some(
    (e) =>
      isList(e) &&
      (e as { items: unknown[] }).items.some(
        (i) => (i as Record<string, unknown> | null)?.name,
      ),
  );
  const own = options
    ? outside
    : named
      ? ongoingDamage(outside).rest
      : ongoing.rest;
  const read = readSave(own, undefined, self);
  // A failed save's named effects, one dealing damage: a save each.
  const effects =
    !options && read && !read.damage.length
      ? failedSaveEffects(entries, read, self)
      : undefined;
  if (effects) out.options = effects;
  const save = effects ? undefined : read;
  if (save) out.save = save;
  // A charge's extra damage, before the save it forces (CHARGE).
  let charge: string | undefined;
  const ch =
    save && !attack && !options && !save.damage.length
      ? CHARGE.exec(own)
      : null;
  if (ch && PROSE_SAVE.test(own.slice(ch.index + ch[0].length))) {
    const extra = rolls(ch[2]);
    if (extra.length) {
      save!.damage = extra;
      save!.onSave = 'full';
      const when = untag(ch[1]).trim();
      charge = when.charAt(0).toUpperCase() + when.slice(1);
    }
  }
  // Damage taken first, then the save (TAKES_THEN_SAVE).
  const first =
    save && !attack && !options && !save.damage.length
      ? TAKES_THEN_SAVE.exec(own)
      : null;
  if (first) {
    const after = own.slice(first.index + first[0].length);
    const at = new RegExp(PROSE_SAVE.source, 'i').exec(after);
    // The save follows in the same sentence or the next one.
    const between = at ? after.slice(0, at.index) : '';
    const extra = at ? rolls(first[1]) : [];
    if (
      extra.length &&
      (between.match(/[.!]\s+(?=[A-Z])/g) ?? []).length <= 1
    ) {
      save!.damage = extra;
      save!.onSave = 'full';
    }
  }

  if (!attack && !save && !options) {
    // "it deals an extra 4 (1d8) fire damage (included in the attack)":
    // already part of the attacks it names.
    // "Failure by 5 or More: …" is another outcome, not more damage.
    const damage = /\(included in (?:the|its) attacks?\)/i.test(text)
      ? []
      : rolls(ongoing.rest.split(FAIL_BY)[0]);
    if (damage.length) out.damage = damage;
    const check = new RegExp(
      String.raw`\bmakes an? (${ABILITY_NAME}) \((?:\{@skill )?([A-Za-z ]+?)(?:\|[^}]*)?\}?\) check\b`,
      'i',
    ).exec(text);
    if (
      kind === 'trait' &&
      /\b(?:as a|can take a) bonus action\b/i.test(text) &&
      !damage.length
    )
      out.bonusAction = true;
    if (check && !/\{@dc |\bDC \d/.test(text))
      out.check = { ability: abilityKey(check[1]), skill: check[2].trim() };
    const flatHeal = /regains (\d+) Hit Points/i.exec(untag(text));
    const heal =
      healingRoll(text) ??
      (flatHeal
        ? {
            number: 0,
            die: 0,
            bonus: flatHeal[1],
            kind: 'healing' as const,
            types: [],
          }
        : null);
    if (heal) out.heal = heal;
  }
  // Damage per 10 feet thrown, and the save that deals "the same damage".
  const perTen = PER_TEN_FEET.exec(text);
  // Not when the text's damage is already read as damage it deals outright.
  const collision = perTen && !out.damage?.length ? rolls(perTen[1]) : [];
  if (collision.length) {
    const steps = THROWN_UP_TO.exec(untag(text));
    out.collision = {
      damage: collision,
      ...(steps && { steps: Math.floor(Number(steps[1]) / 10) }),
      ...(save &&
        !save.damage.length &&
        /\bor take the same (?:impact )?damage\b/i.test(text) && {
          save: true,
        }),
    };
  }
  const plain = untag(text);
  // "At the end of each of the balor's turns", "the start of its turn".
  const turn =
    /\b(start|end) of (?:each of )?(?:its|the [\w' -]{1,40}?['’]s) turns?\b/i.exec(
      plain,
    );
  if (turn)
    out.timing = turn[1].toLowerCase() === 'start' ? 'turnStart' : 'turnEnd';
  if (kind === 'trait' && (out.damage || out.heal || save || options)) {
    const trigger = charge ?? triggerOf(plain);
    if (trigger) out.trigger = withSelfLookup(trigger, self);
  }
  // The area its own text gives; options without one of their own share it
  // ("shoots a ray in a 60-foot line": each ray).
  const area = areaOf(options ? own : text, self);
  if (area && (save || options)) out.area = area;
  // Only when the hit (before any save it forces) speaks of damage, other
  // than the damage it goes on dealing each turn (read as `ongoing`).
  const hitText = ongoing.rest.split('{@h}').slice(1).join(' ');
  const beforeSave = hitText.split(/\{@actSave |\{@dc |\bDC \d/)[0];
  // Not a threshold ("takes 30 damage or more"), nor damage named again
  // ("equal to the necrotic damage dealt", "if it takes any damage").
  const speaksOfDamage = /\bdamage\b/i.test(
    beforeSave.replace(
      /\b\d+ damage or more\b|\bany damage\b|\bthe (?:[a-z]+ )?damage (?:dealt|taken)\b/gi,
      '',
    ),
  );
  if (attack && !attack.damage.length && speaksOfDamage)
    notes.push(`${out.name}: its damage on a hit isn't read`);
  // "1d8 + 3 + summonSpellLevel": read without the level (parseDice).
  if (/"summonLevel":true/.test(JSON.stringify(out)))
    notes.push(
      `${out.name}: the spell's level its roll adds is left to the summoning spell (its summon activity's damage or healing bonus)`,
    );
  // "plus your Wisdom modifier": read without it (summonedHit).
  if (attack?.summonerModifier)
    notes.push(
      `${out.name}: "your ${attack.summonerModifier} modifier" its hit adds is left out (a summoned creature's summon activity adds it as its damage bonus)`,
    );
  return out;
}

/** "A creature that starts its turn within 30 feet of the dragon (takes
 * …)", "(… damage) if it ends its turn inside an object": a trait's
 * trigger, as an activation's condition. */
const TRIGGERS = [
  /\b((?:a|an|any|each)\s+(?:other\s+)?creature\s+(?:(?:that|who)\s+)?(?:starts|starting|ends|ending|enters|entering|touches|touching|hits|moves)\b[^.]*?)(?=,|\s+(?:takes|is subjected|must|loses|gains|has)\b)/i,
  /\b(?:if|when|whenever)\s+((?:it|the\s+[^.,]{1,40}?|a creature|an?\s+\w+)\s+(?:starts|ends|enters|is hit|takes|touches|hits|dies|drops)\b[^.,]*?)(?=[.,;]|$)/i,
];
function triggerOf(plain: string): string | undefined {
  for (const rx of TRIGGERS) {
    const m = rx.exec(plain);
    if (m) {
      const t = m[1].trim();
      return t.charAt(0).toUpperCase() + t.slice(1);
    }
  }
  return undefined;
}

const isList = (e: unknown) => {
  const l = (e ?? {}) as Record<string, unknown>;
  return l.type === 'list' && Array.isArray(l.items);
};

/**
 * A list of named options that each force a save ("Fire Breath", "Sleep
 * Breath"; "1. Dispelling Blast"), one reading each, when every item of the
 * list is one (or deals damage outright beside at least two that are). An
 * option without a DC of its own takes the one the rest of the text gives
 * ("The DC for all saving throws is 18").
 */
function readOptions(
  entries: unknown[],
  self: string,
): FeatureReading['options'] {
  const items = entries.flatMap((e) =>
    isList(e) ? ((e as { items: unknown[] }).items ?? []) : [],
  ) as Record<string, unknown>[];
  if (items.length < 2) return undefined;
  const intro = strings(entries.filter((e) => !isList(e))).join(' ');
  const dc = SHARED_DC.exec(intro);
  const sharedDc = dc ? Number(dc[1] ?? dc[2] ?? dc[3] ?? dc[4]) : undefined;
  const options: NonNullable<FeatureReading['options']> = items.flatMap((i) => {
    if (i.type !== 'item' || !i.name) return [];
    const t = strings(i.entries ?? i.entry ?? []).join(' ');
    const { rest, damage } = ongoingDamage(t);
    const sv = readSave(rest, sharedDc, self);
    // An option that forces no save but deals damage ("each time it moves
    // more than 5 feet, it takes 14 (4d6) Psychic damage").
    const outright = sv ? [] : rolls(rest);
    if (!sv && !outright.length) return [];
    const a = areaOf(rest, self);
    return [
      {
        // "1. Dispelling Blast": without its number.
        name: untag(String(i.name))
          .replace(/^\d+\.\s*/, '')
          .replace(/\.$/, '')
          .trim(),
        ...(sv ? { save: sv } : { damage: outright }),
        ...(a && sv && { area: a }),
        ...(damage.length && { ongoing: damage }),
      },
    ];
  });
  // Each option is a save, or deals damage beside options that are (rays
  // of which one deals damage outright).
  return options.length === items.length &&
    options.filter((o) => o.save).length >= 2
    ? options
    : undefined;
}

/**
 * "… must succeed on a DC 13 Wisdom saving throw or suffer one of the
 * following effects": a list of named effects (at least one dealing damage,
 * "Psychic Torment. The target takes 13 (2d12) psychic damage.") that a
 * failed save leads to, one reading each: the feature's save, with the
 * effect's own damage (none on a success) and conditions. dnd5e's 2024
 * spells pack writes Bestow Curse so: a save activity per effect, named for
 * it, the one that deals damage carrying it.
 */
function failedSaveEffects(
  entries: unknown[],
  parent: FeatureSave,
  self: string,
): FeatureReading['options'] {
  const lists = entries.filter(isList) as { items: unknown[] }[];
  if (lists.length !== 1) return undefined;
  // Only a choice of one ("one of the following effects", "one random
  // effect", "choose one", "the song's effect:"), not effects that all apply.
  const lead = entries[entries.indexOf(lists[0]) - 1];
  if (
    typeof lead !== 'string' ||
    !/\bone (?:of the following|random)\b|\bchoose one\b|\beffect:\s*$/i.test(
      untag(lead),
    )
  )
    return undefined;
  const items = lists[0].items as (Record<string, unknown> | null)[];
  if (items.length < 2 || items.some((i) => i?.type !== 'item' || !i.name))
    return undefined;
  const { conditions: _c, failBy: _f, ...shared } = parent;
  const options = (items as Record<string, unknown>[]).map((i) => {
    const t = strings(i.entries ?? i.entry ?? []).join(' ');
    const conditions = conditionsIn(t, self);
    return {
      // "1–2: Decay", "1. Decay": without its roll.
      name: untag(String(i.name))
        .replace(/^\d+(?:\s*[–-]\s*\d+)?[:.]\s*/, '')
        .replace(/\.$/, '')
        .trim(),
      save: {
        ...shared,
        // Not what it goes on dealing each turn (read as the feature's).
        damage: rolls(ongoingDamage(t).rest),
        onSave: 'none' as const,
        ...(conditions.length && { conditions }),
      },
    };
  });
  return options.some((o) => o.save.damage.length) ? options : undefined;
}

/** Every trait and action of a creature, in stat block order. */
export function readFeatures(rec: Record<string, unknown>): FeatureReading[] {
  const out: FeatureReading[] = [];
  const lists: [string, FeatureKind][] = [
    ['trait', 'trait'],
    ['action', 'action'],
    ['bonus', 'bonus'],
    ['reaction', 'reaction'],
    ['legendary', 'legendary'],
    ['mythic', 'mythic'],
  ];
  const self = String(rec.name ?? '');
  for (const [prop, kind] of lists) {
    let epic = false;
    for (const e of Array.isArray(rec[prop]) ? (rec[prop] as unknown[]) : []) {
      if (!e || typeof e !== 'object' || !(e as { name?: unknown }).name)
        continue;
      if (kind === 'action' && isEpicHeader(e as Record<string, unknown>)) {
        // The header, then each epic action it names, then the rest of the
        // list: every action after the header is an epic action.
        epic = true;
        const o = e as Record<string, unknown>;
        const entries = (
          Array.isArray(o.entries) ? o.entries : []
        ) as unknown[];
        // "Epic Actions", its text the header's sentence and what follows.
        out.push({
          ...readFeature(
            {
              name: 'Epic Actions',
              entries: [
                `${String(o.name).trim().replace(/\.?$/, '.')}`,
                ...entries.filter((x) => !isList(x)),
              ],
            },
            kind,
            self,
          ),
          label: untag(String(o.name)),
          epic: 'header',
        });
        for (const l of entries.filter(isList))
          for (const i of (l as { items: unknown[] }).items) {
            const it = (i ?? {}) as Record<string, unknown>;
            if (it.type === 'item' && it.name)
              out.push({
                ...readFeature(
                  { name: it.name, entries: it.entries ?? [it.entry] },
                  kind,
                  self,
                ),
                epic: 'action',
              });
          }
        continue;
      }
      const f = readFeature(e, kind, self);
      out.push(epic ? { ...f, epic: 'action' } : f);
    }
  }
  return out;
}

/**
 * The header of a stat block's epic actions: "The dragon always takes its
 * turn on Initiative count 20" (or "On its turn, the troll can move as
 * normal"), whose text names Epic Actions.
 */
function isEpicHeader(o: Record<string, unknown>): boolean {
  const name = String(o.name ?? '');
  return (
    /\b(?:always takes (?:its|his|her|their) turn on Initiative count|on (?:its|his|her|their) turn\b.*\bcan move)\b/i.test(
      name,
    ) && /\bEpic Actions?\b/i.test(strings(o.entries ?? []).join(' '))
  );
}

/** A legendary group's lair actions: the text around them, and each one. */
export interface LairReading {
  /** The introduction and any closing rule ("can't repeat an effect"). */
  intro: unknown[];
  actions: FeatureReading[];
}

/**
 * A legendary group's `lairActions`: each item of its lists (a string, or a
 * named item) and each named entry is a lair action; the strings around
 * them are its introduction. An unnamed one is "Lair Action 1", "2"….
 */
export function readLairActions(
  group: Record<string, unknown> | undefined,
  self = '',
): LairReading {
  const list = Array.isArray(group?.lairActions) ? group.lairActions : [];
  const intro: unknown[] = [];
  const raw: Record<string, unknown>[] = [];
  const add = (x: unknown) => {
    if (typeof x === 'string') raw.push({ entries: [x] });
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      raw.push({ name: o.name, entries: o.entries ?? [o.entry] });
    }
  };
  const walk = (es: unknown[], into: unknown[]) => {
    for (const e of es) {
      const o = (e ?? {}) as Record<string, unknown>;
      if (typeof e === 'string') into.push(e);
      else if (isList(e)) (o.items as unknown[]).forEach(add);
      else if (Array.isArray(o.entries) && o.entries.some(isList)) {
        // "Additional Lair Actions": its own introduction, then its list.
        const text: unknown[] = [];
        walk(o.entries, text);
        if (text.length) into.push({ ...o, entries: text });
      } else if (o.name) add(e);
      else into.push(e);
    }
  };
  walk(list, intro);
  const actions = raw.map((o, i) =>
    readFeature(
      {
        name: o.name ? String(o.name) : `Lair Action ${i + 1}`,
        entries: o.entries,
      },
      'lair',
      self,
    ),
  );
  return { intro, actions };
}
