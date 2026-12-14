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
 *   its printed text where the fields stop (areas, rolls, scaling). A format's
 *   writer then only maps this reading to its own shape.
 *
 * WHAT IT DOESN'T DO
 *   Effects that change numbers ("+5 to AC", "1d4 to saving throws") aren't
 *   read: printed text says them too many ways. `notes` lists what a reader
 *   noticed but couldn't turn into data, so a writer or a report can say so.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved spell (no `_copy`); output is plain data.
 *   - Abilities, schools, units and template shapes use the short codes 5e
 *     tools and Foundry share (`dex`, `evo`, `ft`, `sphere`).
 */
import type { Entity } from '../entity.ts';
import {
  damageRolls,
  healingRoll,
  parseDice,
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
}

export interface SpellRoll extends Roll {
  scaling: Scaling | null;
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
  } | null;
  target: { type: TargetType | null; count: string };
  duration: {
    units: DurationUnits;
    value: number | null;
    concentration: boolean;
  };
  components: {
    vocal: boolean;
    somatic: boolean;
    material: boolean;
    ritual: boolean;
  };
  materials: { text: string; consumed: boolean; costGp: number };
  attack: 'melee' | 'ranged' | null;
  saves: Ability[];
  /** What a successful save still takes: half the damage, or nothing. */
  onSave: 'half' | 'none';
  /** The main damage rolls: the first sentence that rolls damage, with its "plus" rolls. */
  damage: SpellRoll[];
  healing: SpellRoll | null;
  /** Conditions the spell inflicts on a failed save or a hit. */
  conditions: string[];
  /** The printed text: the spell's entries and its higher-level entries. */
  entries: unknown[];
  higher: unknown[];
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
  'emanation',
]);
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

/** "20-foot-radius Sphere", "15-foot cube", "60-foot-long, 5-foot-wide line", "a 30-foot Emanation" in the printed text. */
function areaFromText(text: string): SpellReading['area'] {
  const t = untag(text);
  let m =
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
  m = /(\d+)-foot[- ]radius (sphere|cylinder|circle|emanation)/i.exec(t);
  if (m)
    return {
      shape:
        m[2].toLowerCase() === 'circle'
          ? 'radius'
          : (m[2].toLowerCase() as AreaShape),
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
      // Site prices in copper pieces.
      costGp: typeof mo.cost === 'number' ? mo.cost / 100 : 0,
    },
  };
}

/** Dice added per slot level, from "increases by {@scaledamage 8d6|3-9|1d6} for each slot level above 3rd". */
function slotScaling(
  higher: string[],
): { dice: Dice; mode: Scaling['mode'] }[] {
  const out: { dice: Dice; mode: Scaling['mode'] }[] = [];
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
  const up =
    /up to (one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d+) (willing )?creatures/.exec(
      t,
    );
  if (up)
    return {
      type: up[2] ? 'willing' : 'creature',
      count: String(NUMBERS[up[1]] ?? Number(up[1])),
    };
  if (/\b(?:a|one) creature or (?:an |one )?object\b/.test(t))
    return { type: 'creatureOrObject', count: '1' };
  if (/\b(?:a|one) willing creature\b/.test(t))
    return { type: 'willing', count: '1' };
  if (
    /\b(?:a|one) (?:\w+ )?creature\b|\bone target\b|\bthe target\b/.test(t) ||
    reading.attack
  )
    return { type: 'creature', count: '1' };
  if (/\b(?:an|one|a) (?:\w+ )?object\b/.test(t))
    return { type: 'object', count: '1' };
  if (
    /\b(?:a )?point (?:you choose|within range|that you can see)|\bunoccupied space\b/.test(
      t,
    )
  )
    return { type: 'space', count: '1' };
  return { type: null, count: '' };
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
  // something else has that size ("Bright Light in a 20-foot radius", "a Large or smaller creature").
  const areaSentence = text
    .flatMap(sentences)
    .find(
      (s) =>
        areaFromText(s) &&
        !/\blight (?:in|out to) an? \d+-foot|no larger than|or smaller\b|feet of you\b/i.test(
          untag(s),
        ),
    );
  const area = shapedArea ?? (areaSentence ? areaFromText(areaSentence) : null);
  const attackTag = arr(spell.spellAttack).map(String)[0];
  const attack =
    attackTag === 'M' ? 'melee' : attackTag === 'R' ? 'ranged' : null;
  const saves = [
    ...new Set(
      arr(spell.savingThrow)
        .map((s) => ABILITIES[String(s).toLowerCase()])
        .filter(Boolean),
    ),
  ];
  const notes: string[] = [];

  const slot = slotScaling(higherText);
  const cantrip = cantripScaling(spell);
  const all = text.flatMap(sentences);
  const damageSentence = all.find((s) => damageRolls(s).length);
  const damage = damageSentence
    ? damageRolls(damageSentence).map((r) =>
        withScaling(r, level, slot, cantrip),
      )
    : [];
  const heal = all.map(healingRoll).find(Boolean) ?? null;
  const healing = heal ? withScaling(heal, level, slot, cantrip) : null;
  if (all.filter((s) => damageRolls(s).length).length > 1)
    notes.push(
      'rolls more damage than its first damage sentence; only that one is an activity',
    );
  if (higherText.length && level > 0 && !slot.length)
    notes.push('its higher-level text changes something other than its dice');

  // A condition the spell imposes: "… or have the {@condition Paralyzed} condition", "is {@condition blinded}",
  // in a sentence about a failed save or a hit. A condition the text only mentions ("can't be charmed",
  // "ends the Frightened condition") isn't one.
  const conditions = [
    ...new Set(
      all
        .filter(
          (s) =>
            (saves.length ||
              attack ||
              /saving throw|failed save|fails|on a hit|hit by/i.test(s)) &&
            !/\b(?:ends?|ending|removes?|suppress(?:es)?)\s+(?:the|a|any|one|its|that|each)\b[^.]*\bcondition|\b(?:immune|immunity|can't be|cannot be|advantage)\b/i.test(
              untag(s),
            ),
        )
        .flatMap((s) =>
          [
            ...s.matchAll(
              /\b(?:has|have|is|be|becomes|become|falls|fall|knocked)\s+(?:the\s+)?\{@condition ([^}|]+)[^}]*\}/gi,
            ),
          ].map((m) => m[1].trim().toLowerCase()),
        ),
    ),
  ];

  const reading = { range, area, attack } as const;
  return {
    name: String(spell.name ?? ''),
    source: String(spell.source ?? ''),
    page: typeof spell.page === 'number' ? spell.page : null,
    level,
    school: SCHOOLS[String(spell.school ?? '')] ?? null,
    activation: readActivation(spell),
    range,
    area,
    target: readTarget(text, reading),
    duration: readDuration(spell),
    ...readComponents(spell),
    attack,
    saves,
    onSave: all.some((s) =>
      /half (?:as much|the|that|of the)? ?damage|half damage|half as much/i.test(
        s,
      ),
    )
      ? 'half'
      : 'none',
    damage,
    healing,
    conditions,
    entries,
    higher,
    notes,
  };
}
