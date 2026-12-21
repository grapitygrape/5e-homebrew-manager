// Generated copy, edits will be replaced.
/**
 * src/foundry/read/spell.ts — what a site spell does, as data.
 *
 * INTENT
 *   Every export format needs the same facts about a spell: when it's cast,
 *   how far it reaches and what area it fills, how long it lasts, what it
 *   costs, whether it attacks or forces a save, what it rolls and how that
 *   grows with the slot or the caster's level, and which conditions it
 *   inflicts. `readSpell` reads them once, from the spell's fields first and
 *   its printed text where the fields stop (areas, rolls, scaling). Fields
 *   check the text where a spell has them: `areaTags` say which printed shape
 *   is its area, `damageInflict` types a roll the text leaves untyped,
 *   `savingThrow` and `conditionInflict` limit which saves and conditions
 *   count. A format's writer then only maps this reading to its own shape.
 *
 * WHAT IT DOESN'T DO
 *   Effects that change numbers ("+5 to AC", "1d4 to saving throws") aren't
 *   read: printed text says them too many ways. Nor is anything only prose
 *   says: a spell's second and later effects (a second save, a summoned
 *   creature, a teleport, a choice among options), damage that waits for a
 *   later turn unless the text names the turn that brings it or the
 *   caster's later action that deals it again, or which of
 *   several conditions applies when. Those belong to
 *   the manager's LLM intake pass. `notes` lists what a reader noticed but
 *   couldn't turn into data, so a writer or a report can say so.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved spell (no `_copy`); output is plain data.
 *   - Abilities, schools, units and template shapes use the short codes 5e
 *     tools and Foundry share (`dex`, `evo`, `ft`, `sphere`).
 */
import type { Entity } from '../entity.ts';
import {
  DAMAGE_TYPES,
  damageRolls,
  healingRoll,
  parseDice,
  type DamageType,
  type Dice,
  type Roll,
} from './dice.ts';
import { sentences, strings, untag } from './text.ts';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type School =
  'abj' | 'con' | 'div' | 'enc' | 'evo' | 'ill' | 'nec' | 'trs';
export type ActivationType =
  'action' | 'bonus' | 'reaction' | 'minute' | 'hour' | 'day' | 'special';
export type RangeUnits = 'ft' | 'mi' | 'self' | 'touch' | 'spec' | 'any';
export type DurationUnits =
  | 'inst'
  | 'turn'
  | 'round'
  | 'minute'
  | 'hour'
  | 'day'
  | 'month'
  | 'year'
  | 'perm'
  | 'disp'
  | 'dstr'
  | 'spec';
export type AreaShape =
  | 'cone'
  | 'cube'
  | 'cylinder'
  | 'line'
  | 'radius'
  | 'sphere'
  | 'square'
  | 'wall'
  | 'circle'
  | 'emanation';
export type TargetType =
  | 'self'
  | 'creature'
  | 'willing'
  | 'object'
  | 'creatureOrObject'
  | 'space'
  | 'ally'
  | 'enemy';

export interface Scaling {
  /** whole: every slot level (or every cantrip tier); half: every two levels. */
  mode: 'whole' | 'half';
  /** Dice added per step. */
  number: number;
  /** A flat amount added per step instead of dice ("increases by 10 for each slot level"). */
  formula?: string;
}

export interface SpellRoll extends Roll {
  scaling: Scaling | null;
  /** Healing given as Temporary Hit Points. */
  temp?: boolean;
  /** A formula rolled instead of dice and bonus ("@mod"). */
  formula?: string;
}

export interface SpellReading {
  name: string;
  source: string;
  page: number | null;
  level: number;
  school: School | null;
  activation: { type: ActivationType; value: number | null; condition: string };
  range: { units: RangeUnits; value: number | null; special: string };
  area: {
    shape: AreaShape;
    size: number;
    width: number | null;
    height: number | null;
    /** The size by slot level, when a higher slot makes it larger ("20 * @item.level"). */
    sizeFormula?: string;
  } | null;
  /** `count` is a number, or a formula when more targets come with a higher slot ("2 + @item.level"). */
  target: { type: TargetType | null; count: string };
  duration: {
    units: DurationUnits;
    value: number | null;
    concentration: boolean;
    /** The value by slot level, when a higher slot makes it longer ("@item.level - 2"). */
    formula?: string;
  };
  components: {
    vocal: boolean;
    somatic: boolean;
    material: boolean;
    ritual: boolean;
  };
  materials: { text: string; consumed: boolean; costGp: number };
  attack: 'melee' | 'ranged' | null;
  /**
   * A spell that makes something count as a weapon ("your hand counts as a
   * Simple Ranged weapon with a range of 60/240 feet … On a hit, the weapon
   * deals 2d6 Force damage"): a weapon attack, its range, and the ability
   * when the text swaps in your spellcasting ability.
   */
  weapon?: {
    range: { value: number; long: number | null } | null;
    ability: 'spellcasting' | '';
  };
  saves: Ability[];
  /** The abilities the first saving throw in the text names: the save its activity rolls. */
  firstSave: Ability[];
  /** What a successful save still takes: half the damage, or nothing. */
  onSave: 'half' | 'none';
  /** The main damage rolls: the first sentence that rolls damage, with its "plus" rolls. */
  damage: SpellRoll[];
  /** With an attack: the rolls of the sentence that asks for the save, when it isn't the attack's. */
  saveDamage: SpellRoll[];
  /**
   * Damage a later turn brings, one entry per sentence: "each creature that ends its turn within 10 feet of the
   * wall takes 5d8 Fire damage". `save` names the abilities when that damage waits on a save ("must succeed on a
   * Dexterity saving throw or take …"), else it's empty; `trigger` is the sentence that says when.
   */
  ongoing: {
    rolls: SpellRoll[];
    save: Ability[];
    onSave: 'half' | 'none';
    trigger: string;
    /**
     * 'special': a turn the text names (`trigger` is that sentence); else the caster's later action that deals it
     * again ("you can use a bonus action on each of your turns to …"; `trigger` is the sentence offering it).
     */
    activation: 'special' | 'action' | 'bonus' | 'reaction';
    /** A later action that makes a spell attack ("Make a ranged spell attack. On a hit, …"). */
    attack?: 'melee' | 'ranged';
  }[];
  healing: SpellRoll | null;
  /** Conditions the spell inflicts on a failed save or a hit. */
  conditions: string[];
  /** The printed text: the spell's entries and its higher-level entries. */
  entries: unknown[];
  higher: unknown[];
  /** Only the area's formula settles the higher-level text (`area.sizeFormula`), so where the size is written as
   * printed the text is still the model's. */
  higherBySizeOnly?: true;
  /** What the reader saw but couldn't turn into data. */
  notes: string[];
}

const SCHOOLS: Record<string, School> = {
  A: 'abj',
  C: 'con',
  D: 'div',
  E: 'enc',
  V: 'evo',
  I: 'ill',
  N: 'nec',
  T: 'trs',
};
const ABILITIES: Record<string, Ability> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};
const SHAPES = new Set<AreaShape>([
  'cone',
  'cube',
  'cylinder',
  'line',
  'radius',
  'sphere',
  'square',
  'wall',
  'circle',
  'emanation',
]);
/** Shapes each `areaTags` code allows a printed area to have. A Sphere tag also covers an Emanation. */
const AREA_TAGS: Record<string, AreaShape[]> = {
  S: ['sphere', 'emanation', 'radius'],
  H: ['sphere'],
  C: ['cube'],
  N: ['cone'],
  L: ['line'],
  Q: ['square'],
  W: ['wall'],
  R: ['circle', 'radius'],
  Y: ['cylinder'],
  E: ['emanation', 'radius'],
};
const NUMBERS: Record<string, number> = {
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
  twelve: 12,
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {};
const arr = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : v == null ? [] : [v];

function readActivation(spell: Raw): SpellReading['activation'] {
  const t = obj(arr(spell.time)[0]);
  const unit = String(t.unit ?? 'action');
  const number = typeof t.number === 'number' ? t.number : 1;
  const condition = typeof t.condition === 'string' ? untag(t.condition) : '';
  if (unit === 'action' || unit === 'bonus' || unit === 'reaction')
    return { type: unit, value: null, condition };
  if (unit === 'minute' || unit === 'hour' || unit === 'day')
    return { type: unit, value: number, condition };
  if (unit === 'round') return { type: 'action', value: null, condition };
  return { type: 'special', value: null, condition };
}

function readRange(spell: Raw): {
  range: SpellReading['range'];
  area: SpellReading['area'];
} {
  const r = obj(spell.range);
  const type = String(r.type ?? 'point');
  const d = obj(r.distance);
  const dtype = String(d.type ?? '');
  const amount = typeof d.amount === 'number' ? d.amount : null;
  const distance = (): SpellReading['range'] => {
    if (dtype === 'feet') return { units: 'ft', value: amount, special: '' };
    if (dtype === 'miles') return { units: 'mi', value: amount, special: '' };
    if (dtype === 'self') return { units: 'self', value: null, special: '' };
    if (dtype === 'touch') return { units: 'touch', value: null, special: '' };
    if (dtype === 'unlimited')
      return { units: 'any', value: null, special: '' };
    if (dtype === 'sight')
      return { units: 'spec', value: null, special: 'Sight' };
    return { units: 'spec', value: null, special: dtype };
  };
  if (type === 'point') return { range: distance(), area: null };
  if (type === 'special')
    return { range: { units: 'spec', value: null, special: '' }, area: null };
  // A shaped range is an area that starts at the caster: "Self (60-foot cone)".
  const shape = (type === 'hemisphere' ? 'sphere' : type) as AreaShape;
  return {
    range: { units: 'self', value: null, special: '' },
    area:
      SHAPES.has(shape) && amount
        ? { shape, size: amount, width: null, height: null }
        : null,
  };
}

/**
 * "20-foot-radius Sphere", "15-foot cube", "60-foot-long, 5-foot-wide line", "a 30-foot Emanation", "a wall up to
 * 60 feet long, 20 feet high, and 1 foot thick" in the printed text.
 */
function areaFromText(text: string): SpellReading['area'] {
  // "a 40- foot radius": a hyphen the text breaks.
  const t = untag(text).replace(/(\d+)-\s+(foot|feet)\b/gi, '$1-$2');
  let m =
    /\bwall\b[^.]*?\bup to (\d+) feet long, (\d+) feet (?:high|tall),? and (\d+) (?:foot|feet) thick/i.exec(
      t,
    );
  if (m)
    return {
      shape: 'wall',
      size: Number(m[1]),
      width: Number(m[3]),
      height: Number(m[2]),
    };
  m =
    /(\d+)-foot[- ]long,? (\d+)-foot[- ]wide line/i.exec(t) ??
    /line (?:that is )?(\d+) feet long and (\d+) feet wide/i.exec(t);
  if (m)
    return {
      shape: 'line',
      size: Number(m[1]),
      width: Number(m[2]),
      height: null,
    };
  m = /(\d+)-foot[- ]radius,? (\d+)-foot[- ](?:tall|high) cylinder/i.exec(t);
  if (m)
    return {
      shape: 'cylinder',
      size: Number(m[1]),
      width: null,
      height: Number(m[2]),
    };
  m = /(\d+)-foot[- ](?:tall|high) cylinder with an? (\d+)-foot radius/i.exec(
    t,
  );
  if (m)
    return {
      shape: 'cylinder',
      size: Number(m[2]),
      width: null,
      height: Number(m[1]),
    };
  m = /(\d+)-foot[- ]radius (sphere|cylinder|circle|emanation)/i.exec(t);
  if (m)
    return {
      shape: m[2].toLowerCase() as AreaShape,
      size: Number(m[1]),
      width: null,
      height: null,
    };
  m = /(\d+)-foot[- ](cone|cube|emanation|square|line|sphere)\b/i.exec(t);
  if (m)
    return {
      shape: m[2].toLowerCase() as AreaShape,
      size: Number(m[1]),
      width: null,
      height: null,
    };
  m = /(\d+)-foot[- ]radius\b/i.exec(t);
  if (m)
    return { shape: 'radius', size: Number(m[1]), width: null, height: null };
  return null;
}

/** A line's width in the text ("5 feet wide", "10-foot-wide"). */
function lineWidth(text: string[]): number | null {
  const m = /\b(\d+)(?: feet|-foot)[- ]wide\b/i.exec(untag(text.join(' ')));
  return m ? Number(m[1]) : null;
}

function readDuration(spell: Raw): SpellReading['duration'] {
  const d = obj(arr(spell.duration)[0]);
  const concentration = d.concentration === true;
  const type = String(d.type ?? 'instant');
  if (type === 'instant') return { units: 'inst', value: null, concentration };
  if (type === 'permanent') {
    // "Until dispelled", "until dispelled or triggered"
    const ends = arr(d.ends).map(String);
    const units = ends.includes('trigger')
      ? 'dstr'
      : ends.includes('dispel')
        ? 'disp'
        : 'perm';
    return { units, value: null, concentration };
  }
  if (type !== 'timed') return { units: 'spec', value: null, concentration };
  const t = obj(d.duration);
  const amount = typeof t.amount === 'number' ? t.amount : 1;
  const unit = String(t.type ?? 'round');
  if (unit === 'week')
    return { units: 'day', value: amount * 7, concentration };
  const units = (
    ['turn', 'round', 'minute', 'hour', 'day', 'month', 'year'] as const
  ).find((u) => u === unit);
  return units
    ? { units, value: amount, concentration }
    : { units: 'spec', value: null, concentration };
}

function readComponents(
  spell: Raw,
): Pick<SpellReading, 'components' | 'materials'> {
  const c = obj(spell.components);
  const m = c.m;
  const mo = obj(m);
  const text =
    typeof m === 'string' ? m : typeof mo.text === 'string' ? mo.text : '';
  return {
    components: {
      vocal: c.v === true,
      somatic: c.s === true,
      material: m != null && m !== false,
      ritual: obj(spell.meta).ritual === true,
    },
    materials: {
      text: untag(text),
      consumed: mo.consume === true,
      // Site prices in copper pieces; else the text's ("worth 250 gold").
      costGp: typeof mo.cost === 'number' ? mo.cost / 100 : costInText(text),
    },
  };
}

/** Coins a material's text says it's worth ("worth at least 250 gold",
 * "worth 1,000 gp"), in gold pieces; 0 when it names none. */
function costInText(text: string): number {
  const m =
    /\bworth (?:at least )?([\d,]+)\s*(gp|gold|sp|silver|cp|copper|pp|platinum)\b/i.exec(
      untag(text),
    );
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, ''));
  const per: Record<string, number> = { g: 1, s: 0.1, c: 0.01, p: 10 };
  return n * (per[m[2][0].toLowerCase()] ?? 1);
}

/**
 * A size or a time that grows by a step per slot level, as dnd5e writes it: `n` at the spell's own level plus
 * `step` for each level above it ("20 * @item.level" for 20 feet at 1st growing by 20, "@item.level - 2" for 1 hour
 * at 3rd growing by 1).
 */
function levelFormula(n: number, step: number, level: number): string {
  const c = n - step * level;
  const head = step === 1 ? '@item.level' : `${step} * @item.level`;
  return c > 0 ? `${head} + ${c}` : c < 0 ? `${head} - ${-c}` : head;
}

/** The step a higher-level sentence adds to the spell's area ("the radius of the sphere increases by 5 feet for
 * each slot level above 4th", "the Cube increases by 5 feet") or to its duration ("the duration increases by 1 hour
 * for each slot level above 3rd"), counted from the spell's own level; not a step with a cap ("to a maximum of")
 * or one every two levels. */
function levelStep(
  higher: string[],
  level: number,
  what: RegExp,
  unit: string,
): number | null {
  for (const s of higher.flatMap(sentences).map(untag)) {
    if (!PER_SLOT_LEVEL.test(s) || /\bmaximum\b|\bevery (?:two|2)\b/i.test(s))
      continue;
    const m = new RegExp(
      String.raw`${what.source}[^.;]*?\bincreases? by (\d+) ${unit}`,
      'i',
    ).exec(s);
    if (!m) continue;
    const from = /\babove (\d+)/i.exec(s);
    if (from && Number(from[1]) !== level) continue;
    return Number(m[m.length - 1]);
  }
  return null;
}

/** "For each slot level above 3rd" and the ways books say it: "for every two slot levels", "for each spell slot
 * level", "per slot level", "for each level over 4th", "for each slot above 1st". Not "for each level of …". */
const PER_SLOT_LEVEL =
  /\b(?:for (?:each|every)(?: two| 2)? (?:spell )?(?:slot levels?|levels?(?! of\b)|slot (?=above\b|over\b|beyond\b))|per (?:spell )?slot level)/i;
/** A die roll the higher-level text adds: "increases by {@damage 1d8}", "an additional {@damage 1d6}", "an extra
 * 2d6", "{@damage 1d8} bonus force damage", "regain {@dice 1d8} additional Hit Points", "roll an additional 2d8".
 * Only a plain roll ("1d12 + 1" or "{@dice 3d8|5-9|1d8}" stays unread); "(dealing 2d6 more total damage)" isn't one. */
const ADDED_DICE =
  /\b(?:increases?|increased|by|additional|extra)\s+(?:\{@(?:damage|dice) (\d+d\d+)\}|(\d+d\d+)\b(?!\s*[-+]\s*\d))|(?:\{@(?:damage|dice) (\d+d\d+)\}|\b(\d+d\d+)\b(?!\s*[-+]\s*\d|\}))\s+(?:bonus|additional|extra)\b/gi;

/**
 * Dice added per slot level, from "increases by {@scaledamage 8d6|3-9|1d6} for each slot level above 3rd", and in a
 * sentence that adds them per slot level in other words: "the damage increases by {@damage 1d8}, and the Hit Points
 * you regain increase by {@dice 1d4}, for each spell slot level above 3", "deals an additional {@damage 1d8} damage
 * … for each slot level above 2nd", "For every slot level above 4th, the … damage increase by {@dice 1d6}". A roll
 * that depends on something else ("{@damage 1d4} (Medium or smaller), {@damage 1d6} (Large), or …"), or two steps
 * of one die, aren't read. Dice read in other words (`loose`) settle the higher-level text only once a roll of
 * the spell takes them.
 */
function slotScaling(
  higher: string[],
): { dice: Dice; mode: Scaling['mode']; loose?: true }[] {
  const out: { dice: Dice; mode: Scaling['mode']; loose?: true }[] = [];
  for (const s of higher) {
    const mode: Scaling['mode'] =
      /every two (?:spell )?slot levels|for every 2 slot levels/i.test(s)
        ? 'half'
        : 'whole';
    for (const m of s.matchAll(
      /\{@scale(?:damage|dice) [^|}]*\|[^|}]*\|([^|}]+)[^}]*\}/g,
    )) {
      const dice = parseDice(m[1]);
      if (dice) out.push({ dice, mode });
    }
    if (!out.length)
      for (const m of s.matchAll(
        /increases? by (?:\{@(?:damage|dice) )?(\d+d\d+)\}? for (?:each|every)/gi,
      )) {
        const dice = parseDice(m[1]);
        if (dice) out.push({ dice, mode });
      }
    if (!out.length)
      for (const sentence of sentences(s)) {
        if (!PER_SLOT_LEVEL.test(sentence)) continue;
        if (/\bor \{@(?:damage|dice) /i.test(sentence)) continue;
        const found = [...sentence.matchAll(ADDED_DICE)]
          .map((m) => parseDice(m[1] ?? m[2] ?? m[3] ?? m[4]))
          .filter((d): d is Dice => !!d);
        // Two steps of one die ("increases by 2d6, and … an additional 1d6") leave unsure which roll takes which.
        if (
          found.some((d) =>
            found.some((e) => e.die === d.die && e.number !== d.number),
          )
        )
          continue;
        for (const dice of found) out.push({ dice, mode, loose: true });
      }
  }
  return out;
}

/** A cantrip's extra dice per tier: {"1": "1d10", "5": "2d10", …} gives 1 per tier. */
function cantripScaling(spell: Raw): Dice[] {
  const out: Dice[] = [];
  for (const entry of arr(spell.scalingLevelDice)) {
    const steps = obj(obj(entry).scaling);
    const first = parseDice(String(steps['1'] ?? ''));
    const second = parseDice(String(steps['5'] ?? ''));
    if (first && second && first.die === second.die)
      out.push({
        number: second.number - first.number,
        die: first.die,
        bonus: '',
      });
  }
  return out;
}

function withScaling(
  roll: Roll,
  level: number,
  slot: { dice: Dice; mode: Scaling['mode'] }[],
  cantrip: Dice[],
): SpellRoll {
  if (level === 0) {
    const step = cantrip.find((d) => d.die === roll.die);
    return {
      ...roll,
      scaling: step ? { mode: 'whole', number: step.number } : null,
    };
  }
  const step = slot.find((s) => s.dice.die === roll.die);
  return {
    ...roll,
    scaling: step ? { mode: step.mode, number: step.dice.number } : null,
  };
}

function readTarget(
  text: string[],
  reading: Pick<SpellReading, 'range' | 'area' | 'attack'>,
): SpellReading['target'] {
  const t = untag(text.join(' ')).toLowerCase();
  // An area's template says what it covers; like the official data, the targets stay unset.
  if (reading.area) return { type: null, count: '' };
  if (reading.range.units === 'self') return { type: 'self', count: '' };
  // The first thing the text says the spell is aimed at: "a point you choose" before "each creature there".
  const found: { at: number; type: TargetType; count: string }[] = [];
  const first = (rx: RegExp, type: TargetType, count = '1') => {
    const m = rx.exec(t);
    if (m) found.push({ at: m.index, type, count });
  };
  const up =
    /up to (one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d+) (willing )?creatures/.exec(
      t,
    );
  if (up)
    found.push({
      at: up.index,
      type: up[2] ? 'willing' : 'creature',
      count: String(NUMBERS[up[1]] ?? Number(up[1])),
    });
  first(/\b(?:a|one) creature or (?:an |one )?object\b/, 'creatureOrObject');
  first(/\b(?:a|one) willing creature\b/, 'willing');
  first(
    /\b(?:a|one) (?:\w+ )?creature\b|\bone target\b|\bthe target\b/,
    'creature',
  );
  first(/\b(?:an|one|a) (?:\w+ )?object\b/, 'object');
  first(
    /\b(?:a )?point (?:you choose|within range|that you can see)|\bunoccupied space\b/,
    'space',
  );
  found.sort((x, y) => x.at - y.at);
  const pick = found[0];
  if (pick && !(reading.attack && pick.type === 'space'))
    return { type: pick.type, count: pick.count };
  if (reading.attack) return { type: 'creature', count: '1' };
  return { type: null, count: '' };
}

/**
 * The damage rolls of a sentence. A roll that names no type ("{@damage 3d8} damage of the chosen type") takes
 * the spell's `damageInflict`; "Fire damage equal to {@damage 3d6} (or {@dice}) plus your spellcasting ability modifier" is a roll
 * with `@mod` as its bonus; "takes 200 Poison damage" is a flat amount. Two equal rolls offered as alternatives ("3d8 Radiant damage (if …) or 3d8 Necrotic
 * damage (if …)") are one roll of either type, as dnd5e writes a choice.
 */
function spellDamage(sentence: string, inflict: DamageType[]): Roll[] {
  let rolls = damageRolls(sentence);
  // "takes Fire damage equal to {@damage 3d6} plus your spellcasting ability modifier", "deals Force damage to the
  // target equal to {@damage 4d8}"
  if (!rolls.length)
    for (const m of sentence.matchAll(
      new RegExp(
        String.raw`\b((?:(?:${DAMAGE_TYPES.join('|')})(?:,\s*|,?\s+or\s+)?)+)\s+damage (?:to (?:the|that|each|a|one) (?:target|creature)\s+)?equal to \{@(?:damage|dice) ([^}|]+)[^}]*\}(\s*(?:\+|plus)\s*your spellcasting ability modifier)?`,
        'gi',
      ),
    )) {
      const dice = parseDice(m[2]);
      const types = [
        ...m[1].toLowerCase().matchAll(new RegExp(DAMAGE_TYPES.join('|'), 'g')),
      ].map((t) => t[0] as DamageType);
      if (dice)
        rolls.push({
          ...dice,
          bonus: m[3] ? '@mod' : dice.bonus,
          kind: 'damage',
          types: [...new Set(types)],
        });
    }
  if (!rolls.length && inflict.length)
    for (const m of sentence.matchAll(
      /\{@damage ([^}|]+)[^}]*\}\s+damage\b(?! (?:equal|to))/gi,
    )) {
      const dice = parseDice(m[1]);
      if (dice) rolls.push({ ...dice, kind: 'damage', types: [...inflict] });
    }
  // "the target takes 200 Poison damage": a flat amount, no dice.
  if (!rolls.length)
    for (const m of untag(sentence).matchAll(
      new RegExp(
        String.raw`\b(?:takes?|taking|deals?|dealing)\s+(\d+)\s+((?:(?:${DAMAGE_TYPES.join('|')})(?:,\s*|,?\s+or\s+)?)+)\s+damage\b`,
        'gi',
      ),
    ))
      rolls.push({
        number: 0,
        die: 0,
        bonus: m[1],
        kind: 'damage',
        types: [
          ...new Set(
            [
              ...m[2]
                .toLowerCase()
                .matchAll(new RegExp(DAMAGE_TYPES.join('|'), 'g')),
            ].map((t) => t[0] as DamageType),
          ),
        ],
      });
  // Between two equal dice tags, an "or" and no "and"/"plus" makes them one roll.
  const tags = [...sentence.matchAll(/\{@(?:damage|dice) ([^}|]+)[^}]*\}/g)];
  if (tags.length === rolls.length)
    rolls = rolls.reduce<Roll[]>((out, r, i) => {
      const prev = out[out.length - 1];
      const between =
        i > 0
          ? sentence.slice(
              tags[i - 1].index + tags[i - 1][0].length,
              tags[i].index,
            )
          : '';
      if (
        prev &&
        prev.number === r.number &&
        prev.die === r.die &&
        prev.bonus === r.bonus &&
        /\bor\b/i.test(between) &&
        !/\b(?:and|plus)\b/i.test(between)
      )
        prev.types = [...new Set([...prev.types, ...r.types])];
      else out.push({ ...r, types: [...r.types] });
      return out;
    }, []);
  return rolls;
}

const DICE_TEXT = String.raw`(\d+d\d+(?:\s*[+-]\s*\d+)?)`;
const PLUS_MOD = String.raw`(?:\s*(?:\+|plus)\s*your spellcasting ability modifier)?`;

/**
 * Healing in a sentence: a roll ("regains … {@dice 2d8} plus your spellcasting ability modifier"), a flat amount
 * ("regains 70 Hit Points", "restoring 70 Hit Points", "current Hit Points increase by 5"), or Temporary Hit Points
 * ("gain {@dice 2d4 + 4} Temporary Hit Points", "Temporary Hit Points equal to your spellcasting ability modifier").
 */
function spellHealing(
  sentence: string,
): (Roll & { temp?: boolean; formula?: string }) | null {
  // A superscript note ("Temporary Hit Points{@sup '24}") isn't part of the phrase.
  const t = untag(sentence.replace(/\{@sup (?:[^{}]|\{[^{}]*\})*\}/g, ''));
  const roll = healingRoll(sentence);
  if (roll) {
    if (
      new RegExp(
        String.raw`\d+d\d+\s*(?:\+|plus)\s*your spellcasting ability modifier`,
        'i',
      ).test(t)
    )
      roll.bonus = '@mod';
    return roll;
  }
  const flat = (n: string): Roll => ({
    number: 0,
    die: 0,
    bonus: n,
    kind: 'healing',
    types: [],
  });
  let m =
    /\bregains?\s+(\d+)\s+hit points?\b/i.exec(t) ??
    /\brestor(?:es|ing)\s+(?:up to\s+)?(\d+)\s+hit points?\b/i.exec(t) ??
    /\bcurrent hit points (?:each )?increases? by (\d+)\b/i.exec(t);
  if (m) return flat(m[1]);
  m =
    new RegExp(
      String.raw`\bgains?\s+${DICE_TEXT}${PLUS_MOD}\s+temporary hit points`,
      'i',
    ).exec(t) ??
    new RegExp(
      String.raw`\btemporary hit points equal to ${DICE_TEXT}${PLUS_MOD}`,
      'i',
    ).exec(t);
  if (m) {
    const dice = parseDice(m[1]);
    if (!dice) return null;
    const mod = /spellcasting ability modifier/i.test(m[0]);
    return {
      ...dice,
      bonus: mod ? '@mod' : dice.bonus,
      kind: 'healing',
      types: [],
      temp: true,
    };
  }
  m = /\bgains?\s+(\d+)\s+temporary hit points\b/i.exec(t);
  if (m) return { ...flat(m[1]), temp: true };
  if (
    /\btemporary hit points equal to your spellcasting ability modifier\b/i.test(
      t,
    )
  )
    return { ...flat(''), temp: true, formula: '@mod' };
  return null;
}

/** A flat amount added per slot level: "The healing increases by 10 for each spell slot level above 6", "gain 5 additional Temporary Hit Points for each …". */
function flatScaling(higher: string[]): string | null {
  for (const s of higher.map(untag)) {
    const m =
      /\bincreases? by (\d+) for each (?:spell )?slot level\b/i.exec(s) ??
      /\b(\d+) additional (?:temporary )?hit points for each (?:spell )?slot level\b/i.exec(
        s,
      );
    if (m) return m[1];
  }
  return null;
}

/** The higher-level sentence that adds a target per level ("target 1
 * additional creature for each spell level above 2nd", "one additional
 * humanoid", "for each slot above 1st"), with the level it counts from. */
const moreTargets = (higher: string[]) =>
  higher
    .map(untag)
    .map((s) =>
      /\b(?:target|affect)s? (?:one|an|1) additional (?:[\w-]+ )?[\w-]+\b[^.]*?\bfor each (?:spell )?(?:slot level|level|slot(?= above))(?: above (\d+))?/i.exec(
        s,
      ),
    )
    .find(Boolean);

/**
 * More targets with a higher slot: "target one additional creature for each slot level above 2" makes the count
 * a formula on the slot's level ("@item.level - 1" for one target at level 2), as dnd5e writes it; on a spell
 * of a lower level, never below its own count ("max(1, @item.level - 1)").
 */
function targetCount(count: string, level: number, higher: string[]): string {
  const n = Number(count);
  if (!count || !Number.isInteger(n) || level < 1) return count;
  // The level it counts from is the one the text names ("above 2nd"), else the spell's.
  const more = moreTargets(higher);
  if (!more) return count;
  const from = more[1] ? Number(more[1]) : level;
  const d = n - from;
  const f =
    d === 0
      ? '@item.level'
      : d < 0
        ? `@item.level - ${-d}`
        : `${d} + @item.level`;
  // Counted from above a higher level than the spell's own ("each slot
  // level above 2nd" on a 1st-level spell): never fewer than its own count
  // (2026-12-15; dnd5e's roll formulas take `max`).
  return from > level ? `max(${n}, ${f})` : f;
}

/** The caster's later action that deals damage again: "you can use a bonus action on each of your turns to …", "As
 * an action on your later turns, you can …". Tagged text, so "{@variantrule Bonus Action|…}" matches too. */
const LATER_WORD = String.raw`(?:\{@\w+ )?(bonus action|magic action|action|reaction)(?:\|[^}]*)?\}?`;
const LATER_ACTION = new RegExp(
  String.raw`\byou can (?:use|take) (?:a|an|your) ${LATER_WORD}|\bas an? ${LATER_WORD}(?: on (?:each of )?your (?:later |subsequent )?turns?)?,? you (?:can|may)\b`,
  'i',
);
const laterKind = (m: RegExpExecArray): 'action' | 'bonus' | 'reaction' => {
  const w = (m.slice(1).find(Boolean) ?? '').toLowerCase();
  return w === 'bonus action'
    ? 'bonus'
    : w === 'reaction'
      ? 'reaction'
      : 'action';
};
/** A sentence naming the turn that brings damage: "ends its turn in the wall", "at the start of each of its turns",
 * "enters the area for the first time on a turn". */
const TURN_TRIGGER =
  /\b(?:starts?|ends?|begins?) (?:its|their) turns?\b|\bat the (?:start|end) of (?:each of )?(?:its|their|the [\w ]+?'s?) (?:next |later )?turns?\b|\bfor the first time on a turn\b|\bthe first time [^.]*\bon a turn\b|\b(?:enters?|moves? into)\b[^.]*\bon a turn\b/i;

/** The abilities named by the first sentence that asks for one of the spell's saves ("makes a Dexterity saving throw"). */
function firstSave(sentences: string[], saves: Ability[]): Ability[] {
  for (const s of sentences) {
    const named = [
      ...untag(s).matchAll(
        /\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/gi,
      ),
    ]
      .map((m) => ABILITIES[m[1].toLowerCase()])
      .filter((a) => saves.includes(a));
    if (named.length) return [...new Set(named)];
  }
  return saves;
}

export function readSpell(entity: Entity): SpellReading {
  const spell = entity as Raw;
  const entries = arr(spell.entries);
  const higher = arr(spell.entriesHigherLevel);
  const text = strings(entries);
  const higherText = strings(higher);
  const level = typeof spell.level === 'number' ? spell.level : 0;
  const { range, area: shapedArea } = readRange(spell);
  // A size in the text is an area when the spell fills it ("each creature in a 20-foot-radius Sphere"), not when
  // something else has that size ("Bright Light in a 20-foot radius", "a Large or smaller creature"). Where the
  // spell's `areaTags` name shapes, they say which it has: a printed size of another shape isn't its area, and a
  // tagged one counts even as a limit ("an area no larger than a 20-foot Cube").
  const tags = arr(spell.areaTags).map(String);
  // Tags that name no shape (only "ST" or "MT") don't say there's no area.
  const shapes = tags.flatMap((t) => AREA_TAGS[t] ?? []);
  const tagged = shapes.length ? new Set(shapes) : null;
  const areaSentence = text.flatMap(sentences).find((s) => {
    const a = areaFromText(s);
    if (!a) return false;
    const t = untag(s);
    if (/\blight (?:in|out to) an? \d+-foot/i.test(t)) return false;
    if (tagged) return tagged.has(a.shape);
    return !/no larger than|or smaller\b|feet of you\b/i.test(t);
  });
  const textArea = areaSentence ? areaFromText(areaSentence) : null;
  // A line from the range ("Self (60-foot line)") is as wide as the text
  // says ("5 feet wide"), else 5 feet, dnd5e's default.
  const area =
    shapedArea?.shape === 'line' && shapedArea.width == null
      ? {
          ...shapedArea,
          width:
            (textArea?.shape === 'line' && textArea.width) ||
            lineWidth(text) ||
            5,
        }
      : (shapedArea ?? textArea);
  const attackTag = arr(spell.spellAttack).map(String)[0];
  const plain = untag(text.flatMap(sentences).join(' '));
  const asWeapon =
    !attackTag && /\bon a hit\b/i.test(plain)
      ? /\bcounts? as an? (?:(?:simple|martial|magic(?:al)?) )*(melee|ranged) weapon\b/i.exec(
          plain,
        )
      : null;
  const attackField =
    attackTag === 'M'
      ? 'melee'
      : attackTag === 'R'
        ? 'ranged'
        : asWeapon
          ? (asWeapon[1].toLowerCase() as 'melee' | 'ranged')
          : null;
  const weaponRange = /\brange of (\d+)(?:\/(\d+))? feet/i.exec(plain);
  const weapon = asWeapon
    ? {
        range: weaponRange
          ? {
              value: Number(weaponRange[1]),
              long: weaponRange[2] ? Number(weaponRange[2]) : null,
            }
          : null,
        ability:
          /\b(?:use|uses) your spellcasting ability\b[^.]*\battack rolls?\b/i.test(
            plain,
          )
            ? ('spellcasting' as const)
            : ('' as const),
      }
    : undefined;
  const saves = [
    ...new Set(
      arr(spell.savingThrow)
        .map((s) => ABILITIES[String(s).toLowerCase()])
        .filter(Boolean),
    ),
  ];
  const inflict = arr(spell.damageInflict)
    .map((t) => String(t).toLowerCase())
    .filter((t): t is DamageType =>
      (DAMAGE_TYPES as readonly string[]).includes(t),
    );
  const notes: string[] = [];

  const slot = slotScaling(higherText);
  const cantrip = cantripScaling(spell);
  const all = text.flatMap(sentences);
  const rolled = all.filter((s) => spellDamage(s, inflict).length);
  const damageSentence = rolled[0];
  const scaled = (r: Roll) => withScaling(r, level, slot, cantrip);
  // For each sentence, where in its paragraph the caster's later action begins ("you can use a bonus action on each
  // of your turns to …"), as an index into `all`, else -1.
  const laterFrom: number[] = [];
  {
    let at = 0;
    for (const p of text.map(sentences)) {
      let from = -1;
      p.forEach((x, i) => {
        if (from < 0 && LATER_ACTION.test(x)) from = at + i;
        laterFrom.push(from);
      });
      at += p.length;
    }
  }
  const headOf = (x: string): string | null => {
    const m = LATER_ACTION.exec(x);
    return m && m.index > 0 && spellDamage(x.slice(0, m.index), inflict).length
      ? x.slice(0, m.index)
      : null;
  };
  const dIndex = damageSentence ? all.indexOf(damageSentence) : -1;
  const attackAt = all.map((x) =>
    /\b(?:melee|ranged) spell attack\b/i.test(untag(x)),
  );
  // An attack only a later action makes (a bolt the caster sends on later turns) isn't the casting's.
  const attack =
    attackTag &&
    dIndex >= 0 &&
    laterFrom[dIndex] < 0 &&
    attackAt.some(Boolean) &&
    attackAt.every((x, i) => !x || laterFrom[i] >= 0) &&
    all.some(
      (x, i) =>
        laterFrom[i] >= 0 &&
        i !== dIndex &&
        /\bon a hit\b/i.test(untag(x)) &&
        spellDamage(x, inflict).length > 0 &&
        attackAt.slice(laterFrom[i], i + 1).some(Boolean),
    )
      ? null
      : attackField;
  const dHead = damageSentence ? headOf(damageSentence) : null;
  const damage = damageSentence
    ? spellDamage(dHead ?? damageSentence, inflict).map(scaled)
    : [];
  const saveSentence = rolled.find(
    (s) => s !== damageSentence && /saving throw|\bsave\b/i.test(s),
  );
  const saveDamage =
    attack && saves.length && saveSentence
      ? spellDamage(saveSentence, inflict).map(scaled)
      : [];
  const heal = all.map(spellHealing).find(Boolean) ?? null;
  let healing: SpellRoll | null = heal ? scaled(heal) : null;
  if (healing && !healing.scaling && level > 0) {
    const per = flatScaling(higherText);
    if (per)
      healing = {
        ...healing,
        scaling: { mode: 'whole', number: 0, formula: per },
      };
  }
  // Damage a later turn brings: a sentence that names the turn ("ends its turn within 10 feet of the wall"), or
  // the failed save of the sentence before it when that one does ("At the end of each of its turns, the target
  // repeats the saving throw. On a failed save, it takes …").
  const ongoing: SpellReading['ongoing'] = [];
  const turned = new Set<string>();
  const initialOnly = /\binitial\b/i.test(untag(higherText.join(' ')));
  rolled.forEach((s) => {
    if (s === damageSentence || (saveDamage.length && s === saveSentence))
      return;
    const i = all.indexOf(s);
    const t = untag(s);
    const prev = i > 0 ? untag(all[i - 1]) : '';
    const own = TURN_TRIGGER.test(t);
    const afterSave =
      !own &&
      /^(?:on a failed save|it takes|that creature takes|the creature takes|the target takes)\b/i.test(
        t,
      ) &&
      TURN_TRIGGER.test(prev) &&
      /saving throw|\b(?:repeats?|makes?|rolls?) the save\b/i.test(prev);
    if (!own && !afterSave) return;
    // Damage by distance ("2d4 Force damage for every 5 feet it moves") isn't one roll.
    if (/\b(?:for every|for each|per) \d+ (?:feet|foot)\b/i.test(t)) return;
    const saved =
      /failed save|succeed on [^.]*saving throw or take|saving throw,? taking/i.test(
        t,
      );
    const named = (afterSave ? `${prev} ${t}` : t).match(
      /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\b(?= saving throw)/gi,
    );
    const save = saved
      ? named
        ? [...new Set(named.map((a) => ABILITIES[a.toLowerCase()]))]
        : firstSave(all, saves).length
          ? firstSave(all, saves)
          : saves
      : [];
    // A step of the higher-level text scales this roll only when no other roll could take it ("the wall's damage
    // increases by 2d6 and the frigid air's by 1d6" leaves both d6 rolls unsure), and not when the text grows only
    // the first hit ("the initial extra damage increases by 1d6").
    ongoing.push({
      rolls: spellDamage(s, inflict).map((r) =>
        level === 0 ||
        (slot.filter((x) => x.dice.die === r.die).length === 1 && !initialOnly)
          ? scaled(r)
          : { ...r, scaling: null },
      ),
      save,
      onSave: saved && /\bhalf\b/i.test(t) ? 'half' : 'none',
      trigger: (afterSave ? prev : t).replace(/\.$/, ''),
      activation: 'special',
    });
    turned.add(s);
  });
  // Damage the caster deals again with a later action.
  let headUnread = false;
  all.forEach((s, i) => {
    const from = laterFrom[i];
    if (from < 0 || turned.has(s) || (saveDamage.length && s === saveSentence))
      return;
    if (!spellDamage(s, inflict).length) return;
    const head = from === i ? headOf(s) : null;
    if (!head && s === damageSentence) return;
    const part = head ? s.slice(head.length) : s;
    const t = untag(part);
    if (!spellDamage(part, inflict).length) return;
    if (/\binstead\b/i.test(t)) return;
    if (/\b(?:for every|for each|per) \d+ (?:feet|foot)\b/i.test(t)) return;
    if (head && s !== damageSentence) headUnread = true;
    const scope = untag([...all.slice(from, i), part].join(' '));
    const kind = laterKind(LATER_ACTION.exec(all[from])!);
    const atk = /\bon a hit\b/i.test(t)
      ? /\b(melee|ranged) spell attack\b/i.exec(scope)
      : null;
    const saved =
      !atk &&
      /failed save|succeed on [^.]*saving throw or take|saving throw,? taking/i.test(
        t,
      );
    const named = scope.match(
      /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\b(?= saving throw)/gi,
    );
    const save = saved
      ? named
        ? [...new Set(named.map((a) => ABILITIES[a.toLowerCase()]))]
        : firstSave(all, saves)
      : [];
    const next = laterFrom[i + 1] === from ? untag(all[i + 1]) : '';
    turned.add(s);
    ongoing.push({
      rolls: spellDamage(part, inflict).map((r) =>
        level === 0 ||
        (slot.filter((x) => x.dice.die === r.die).length === 1 && !initialOnly)
          ? scaled(r)
          : { ...r, scaling: null },
      ),
      save,
      onSave:
        saved &&
        (/\bhalf\b/i.test(t) ||
          /^on a successful save\b[^.]*\bhalf\b/i.test(next))
          ? 'half'
          : 'none',
      trigger: untag(all[from]).replace(/\.$/, ''),
      activation: kind,
      ...(atk && { attack: atk[1].toLowerCase() as 'melee' | 'ranged' }),
    });
  });
  if (
    headUnread ||
    rolled.some(
      (s) =>
        s !== damageSentence &&
        !(saveDamage.length && s === saveSentence) &&
        !turned.has(s),
    )
  )
    notes.push(
      'rolls more damage than its first damage sentence; only that one is an activity',
    );
  // More targets by slot level, when the count could take them.
  const target = readTarget(text, { range, area, attack });
  const count = targetCount(target.count, level, higherText);
  // A larger area or a longer duration with a higher slot, as a formula on the slot's level.
  const areaWord =
    area?.shape === 'sphere' ||
    area?.shape === 'cylinder' ||
    area?.shape === 'radius' ||
    area?.shape === 'emanation' ||
    area?.shape === 'circle'
      ? /\bradius\b/
      : /\b(?:size|length|cube|cone|line|square)\b/;
  const areaStep =
    area && level > 0
      ? levelStep(higherText, level, areaWord, '(?:feet|foot)\\b')
      : null;
  const sized =
    area && areaStep
      ? { ...area, sizeFormula: levelFormula(area.size, areaStep, level) }
      : area;
  const duration = readDuration(spell);
  const timeStep =
    duration.value != null && level > 0
      ? levelStep(higherText, level, /\bduration\b/, `${duration.units}s?\\b`)
      : null;
  const timed =
    duration.value != null && timeStep
      ? { ...duration, formula: levelFormula(duration.value, timeStep, level) }
      : duration;
  const unsettled =
    higherText.length > 0 &&
    level > 0 &&
    !slot.some((x) => !x.loose) &&
    ![...damage, ...saveDamage, ...ongoing.flatMap((o) => o.rolls)].some(
      (r) => r.scaling,
    ) &&
    !healing?.scaling &&
    !count.includes('@item.level') &&
    !timed.formula;
  if (unsettled && !sized?.sizeFormula)
    notes.push('its higher-level text changes something other than its dice');

  // A condition the spell imposes: "… or have the {@condition Paralyzed} condition", "is {@condition blinded}",
  // in a sentence about a failed save or a hit, or one its `conditionInflict` lists. A condition the text only
  // mentions ("can't be charmed", "ends the Frightened condition", "if it has the Invisible condition") isn't one;
  // where `conditionInflict` is given, only what it lists counts.
  const listed = spell.conditionInflict
    ? new Set(arr(spell.conditionInflict).map((c) => String(c).toLowerCase()))
    : null;
  const conditions = [
    ...new Set(
      all
        .filter(
          (s) =>
            !/\b(?:ends?|ending|removes?|suppress(?:es)?)\s+(?:the|a|any|one|its|that|each)\b[^.]*\bcondition|\b(?:immune|immunity|can't be|cannot be|can't become|advantage)\b/i.test(
              untag(s),
            ),
        )
        .flatMap((s) =>
          [
            ...s.matchAll(
              /\b(?:has|have|is|be|becomes|become|falls|fall|knocked)\s+(?:the\s+)?\{@condition ([^}|]+)[^}]*\}/gi,
            ),
          ]
            .filter(
              (m) =>
                !/\b(?:if|while|unless|whether|when)\s+(?:it|they|you|the \w+|a \w+)\s+$/i.test(
                  untag(s.slice(0, m.index)),
                ),
            )
            .map((m) => m[1].trim().toLowerCase())
            .filter((c) =>
              listed
                ? listed.has(c)
                : saves.length ||
                  attack ||
                  /saving throw|failed save|fails|on a hit|hit by/i.test(s),
            ),
        ),
    ),
  ];

  return {
    name: String(spell.name ?? ''),
    source: String(spell.source ?? ''),
    page: typeof spell.page === 'number' ? spell.page : null,
    level,
    school: SCHOOLS[String(spell.school ?? '')] ?? null,
    activation: readActivation(spell),
    range,
    area: sized,
    ...(unsettled && sized?.sizeFormula && { higherBySizeOnly: true }),
    target: { ...target, count },
    duration: timed,
    ...readComponents(spell),
    attack,
    ...(weapon && { weapon }),
    saves,
    firstSave: firstSave(all, saves),
    ongoing,
    onSave: all.some((s) =>
      /half (?:as much|the|that|of the)? ?damage|half damage|half as much/i.test(
        s,
      ),
    )
      ? 'half'
      : 'none',
    damage,
    saveDamage,
    healing,
    conditions,
    entries,
    higher,
    notes,
  };
}
