/**
 * engine/foundry/file-fields.ts: which field of a homebrew file a value from
 * Foundry belongs in, by the kind of entry and the unit it's in (doc-units.ts).
 * From fields to fields: nothing here reads a sentence, and a value with more to
 * it than a field can take gives nothing.
 *
 * It only proposes. lib/foundry-file.ts builds the entry with the change in it
 * and keeps what comes out right, so a rule here needn't know what else in the
 * document follows from a field.
 *
 * WHAT'S LEFT OUT
 *   A creature that takes its fields from another (`_copy`), a magic variant's
 *   and a speed or an Armor Class whose shape has no plain number. A length that
 *   lasts until it's dispelled, hovering, damage with a bonus or of two types,
 *   and attunement by someone in particular: the file says those in words, or
 *   says more than Foundry has.
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { shieldBonus } from '../json-renderer/foundry/dnd5e/creature-gear.ts';
import { valueAt } from './doc-units.ts';
import type { FieldSet } from './json-edit.ts';

export interface FieldChange {
  sets: FieldSet[];
  /** Units of the same document that follow from it, so go with it. */
  also?: string[];
}

interface Asked {
  record: Obj;
  /** The document as the exporter makes it now, and with Foundry's value in it. */
  built: Obj;
  target: Obj;
}
type Rule = (asked: Asked) => FieldChange | null;

/** The first of these fields that has something. dnd5e keeps some under a newer name than the exporter's. */
const first = (doc: Obj, ...paths: string[]): unknown => {
  for (const path of paths) {
    const value = valueAt(doc, path);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};

/** A plain number, also one written as text; a formula isn't one. */
function plainNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())
    ? Number(value)
    : null;
}
function whole(value: unknown): number | null {
  const n = plainNumber(value);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
}

/** That one field of the record, when it isn't so already. */
const set = (record: Obj, path: string, now: unknown): FieldSet[] => {
  const was = valueAt(record, path);
  return was === now ? [] : [{ path, was: structuredClone(was), now }];
};
const change = (sets: FieldSet[], also?: string[]): FieldChange | null =>
  sets.length ? { sets, ...(also && { also }) } : null;

/** The object `value` has nothing but these keys, so replacing it loses nothing. */
const hasOnly = (value: Obj, ...keys: string[]): boolean =>
  Object.keys(value).every((k) => keys.includes(k));

const flipped = (map: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(map).map(([a, b]) => [b, a]));

/** The one entry of a list field; null when it has several, which the document shows one of. */
const only = (value: unknown): Obj | null =>
  Array.isArray(value) && value.length === 1 && isObj(value[0])
    ? value[0]
    : null;

// --- Spells --------------------------------------------------------------------

const DISTANCE: Record<string, string> = {
  ft: 'feet',
  mi: 'miles',
  self: 'self',
  touch: 'touch',
  any: 'unlimited',
};
const SCHOOL: Record<string, string> = {
  abj: 'A',
  con: 'C',
  div: 'D',
  enc: 'E',
  evo: 'V',
  ill: 'I',
  nec: 'N',
  trs: 'T',
};
const COUNTED = ['minute', 'hour', 'day'];
const LASTS = ['turn', 'round', 'minute', 'hour', 'day', 'month', 'year'];

const spellRange: Rule = ({ record, target }) => {
  const { range } = record;
  if (!isObj(range) || range.type !== 'point' || !isObj(range.distance))
    return null;
  const { distance } = range;
  const type = DISTANCE[String(first(target, 'system.range.units'))];
  if (!type) return null;
  if (type !== 'feet' && type !== 'miles')
    return hasOnly(distance, 'type', 'amount') && distance.type !== type
      ? change(set(record, 'range.distance', { type }))
      : null;
  const amount = whole(first(target, 'system.range.value'));
  if (!amount) return null;
  if (distance.type === type)
    return change(set(record, 'range.distance.amount', amount));
  return hasOnly(distance, 'type', 'amount')
    ? change(set(record, 'range.distance', { type, amount }))
    : null;
};

const spellLevel: Rule = ({ record, target }) => {
  const level = whole(first(target, 'system.level'));
  return level === null || level > 9 || typeof record.level !== 'number'
    ? null
    : change(set(record, 'level', level));
};

const spellSchool: Rule = ({ record, target }) => {
  const school = SCHOOL[String(first(target, 'system.school'))];
  return school && Object.values(SCHOOL).includes(String(record.school))
    ? change(set(record, 'school', school))
    : null;
};

const castingTime: Rule = ({ record, target }) => {
  const time = only(record.time);
  const type = String(first(target, 'system.activation.type'));
  const counted = COUNTED.includes(type);
  if (!time || (!counted && !['action', 'bonus', 'reaction'].includes(type)))
    return null;
  const number = counted ? whole(first(target, 'system.activation.value')) : 1;
  if (!number) return null;
  // What a reaction is taken on would be left with a time that has none.
  if (isObj(time) && time.condition && type !== 'reaction') return null;
  return change([
    ...set(record, 'time.0.number', number),
    ...set(record, 'time.0.unit', type),
  ]);
};

const spellDuration: Rule = ({ record, target }) => {
  const lasts = only(record.duration);
  if (!lasts) return null;
  const units = String(first(target, 'system.duration.units'));
  const long = isObj(lasts.duration) ? lasts.duration : null;
  if (units === 'inst')
    return lasts.type === 'timed' && long && hasOnly(long, 'type', 'amount')
      ? change([
          ...set(record, 'duration.0.type', 'instant'),
          ...set(record, 'duration.0.duration', undefined),
        ])
      : null;
  const amount = whole(first(target, 'system.duration.value'));
  if (!LASTS.includes(units) || !amount) return null;
  if (lasts.type === 'instant' && !lasts.duration)
    return change([
      ...set(record, 'duration.0.type', 'timed'),
      ...set(record, 'duration.0.duration', { type: units, amount }),
    ]);
  if (lasts.type !== 'timed' || !long) return null;
  // The exporter writes a week as seven days.
  if (long.type === 'week' && units === 'day' && amount % 7 === 0)
    return change(set(record, 'duration.0.duration.amount', amount / 7));
  return change([
    ...set(record, 'duration.0.duration.type', units),
    ...set(record, 'duration.0.duration.amount', amount),
  ]);
};

/** Of a spell's properties, only its concentration is a field by itself. */
const concentration: Rule = ({ record, built, target }) => {
  const [was, now] = [built, target].map(
    (d) => new Set([valueAt(d, 'system.properties')].flat().map(String)),
  );
  const turned = [...was.symmetricDifference(now)];
  if (turned.length !== 1 || turned[0] !== 'concentration') return null;
  if (!only(record.duration)) return null;
  const on = now.has('concentration') || undefined;
  return change(set(record, 'duration.0.concentration', on));
};

// --- Creatures -----------------------------------------------------------------

const SIZE: Record<string, string> = {
  tiny: 'T',
  sm: 'S',
  med: 'M',
  lg: 'L',
  huge: 'H',
  grg: 'G',
};
const MOVES = ['walk', 'burrow', 'climb', 'fly', 'swim'];

const creatureArmor: Rule = ({ record, built, target }) => {
  const ac = 'system.attributes.ac';
  const override = whole(first(target, `${ac}.override`));
  const flat = whole(first(target, `${ac}.flat`));
  // The number is sent without the shield it holds, which dnd5e adds.
  const now =
    override ?? (flat === null ? null : flat + shieldBonus(Array.isArray(built.items) ? built.items : []));
  const [own] = Array.isArray(record.ac) ? (record.ac as unknown[]) : [];
  if (now === null) return null;
  if (typeof own === 'number') return change(set(record, 'ac.0', now));
  return isObj(own) && typeof own.ac === 'number'
    ? change(set(record, 'ac.0.ac', now))
    : null;
};

const hitPoints: Rule = ({ record, built, target }) => {
  const { hp } = record;
  if (!isObj(hp) || hp.special !== undefined) return null;
  const at = 'system.attributes.hp';
  const max = whole(first(target, `${at}.max`));
  const formula = first(target, `${at}.formula`);
  if (typeof hp.average !== 'number' || max === null) return null;
  const isFormula = formula !== first(built, `${at}.formula`);
  if (isFormula && typeof formula !== 'string') return null;
  return change([
    ...set(record, 'hp.average', max),
    ...(isFormula ? set(record, 'hp.formula', formula) : []),
  ]);
};

const abilityScore =
  (ability: string): Rule =>
  ({ record, target }) => {
    const score = whole(first(target, `system.abilities.${ability}.value`));
    return score === null || typeof record[ability] !== 'number'
      ? null
      : change(set(record, ability, score));
  };

const speeds: Rule = ({ record, built, target }) => {
  const { speed } = record;
  if (!isObj(speed)) return null;
  const at = 'system.attributes.movement';
  const of = (doc: Obj, move: string) =>
    first(doc, `${at}.speeds.${move}`, `${at}.${move}`);
  const sets: FieldSet[] = [];
  for (const move of MOVES) {
    const now = of(target, move);
    if (String(now) === String(of(built, move))) continue;
    const feet = whole(now);
    const own = speed[move];
    if (now !== undefined && feet === null) return null;
    if (isObj(own) && typeof own.number === 'number' && feet !== null)
      sets.push(...set(record, `speed.${move}.number`, feet));
    else if (own === undefined || typeof own === 'number')
      sets.push(...set(record, `speed.${move}`, feet ?? undefined));
    else return null;
  }
  return change(sets);
};

const size: Rule = ({ record, target }) => {
  const code = SIZE[String(first(target, 'system.traits.size'))];
  const isOne =
    Array.isArray(record.size) &&
    record.size.length === 1 &&
    typeof record.size[0] === 'string';
  // Foundry makes the token as large as the creature, and so does the exporter.
  return code && isOne
    ? change(set(record, 'size.0', code), ['tokenSize'])
    : null;
};

// --- Items ---------------------------------------------------------------------

const RARITY: Record<string, string> = {
  common: 'common',
  uncommon: 'uncommon',
  rare: 'rare',
  veryRare: 'very rare',
  legendary: 'legendary',
  artifact: 'artifact',
};
/** In copper, as the file has a price. */
const COIN: Record<string, number> = {
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1,
};
const DAMAGE_CODE: Record<string, string> = flipped({
  A: 'acid',
  B: 'bludgeoning',
  C: 'cold',
  F: 'fire',
  O: 'force',
  L: 'lightning',
  N: 'necrotic',
  P: 'piercing',
  I: 'poison',
  Y: 'psychic',
  R: 'radiant',
  S: 'slashing',
  T: 'thunder',
});

const weight: Rule = ({ record, target }) => {
  const now = plainNumber(first(target, 'system.weight.value') ?? 0);
  const units = first(target, 'system.weight.units') ?? 'lb';
  return now === null || units !== 'lb'
    ? null
    : change(set(record, 'weight', now));
};

const price: Rule = ({ record, target }) => {
  const value = plainNumber(first(target, 'system.price.value') ?? 0);
  const coin = COIN[String(first(target, 'system.price.denomination') ?? 'gp')];
  if (value === null || !coin) return null;
  const copper = Math.round(value * coin * 100) / 100;
  return change(set(record, 'value', copper));
};

const rarity: Rule = ({ record, target }) => {
  // dnd5e 6 has a list of them.
  const all = [first(target, 'system.rarities', 'system.rarity') ?? []].flat();
  if (all.length > 1) return null;
  const now = all.length ? RARITY[String(all[0])] : 'none';
  const known = ['none', ...Object.values(RARITY)];
  return now && (!record.rarity || known.includes(String(record.rarity)))
    ? change(set(record, 'rarity', now))
    : null;
};

const attunement: Rule = ({ record, target }) => {
  const { reqAttune } = record;
  const isPlain =
    reqAttune === undefined ||
    typeof reqAttune === 'boolean' ||
    reqAttune === 'optional';
  // By whom is in the text, or beside it.
  if (!isPlain || record.reqAttuneTags !== undefined) return null;
  const now = String(first(target, 'system.attunement') ?? '');
  const values: Record<string, unknown> = {
    '': undefined,
    required: true,
    optional: 'optional',
  };
  return now in values ? change(set(record, 'reqAttune', values[now])) : null;
};

const itemArmor: Rule = ({ record, target }) => {
  const now = whole(first(target, 'system.armor.value'));
  return now === null || typeof record.ac !== 'number'
    ? null
    : change(set(record, 'ac', now));
};

const PLAIN_DICE = /^\d+d\d+$/;
/** A damage part as the file writes it; null: more than dice. '' : none. */
function diceOf(doc: Obj, which: string): string | null {
  const [number, die, bonus] = ['number', 'denomination', 'bonus'].map((k) =>
    first(doc, `system.damage.${which}.${k}`),
  );
  if (bonus !== undefined) return null;
  return number && die ? `${String(number)}d${String(die)}` : '';
}

const weaponDamage: Rule = ({ record, built, target }) => {
  const sets: FieldSet[] = [];
  for (const [which, field] of [
    ['base', 'dmg1'],
    ['versatile', 'dmg2'],
  ]) {
    const now = diceOf(target, which);
    if (now === diceOf(built, which)) continue;
    if (!now || !PLAIN_DICE.test(String(record[field]))) return null;
    sets.push(...set(record, field, now));
  }
  const typesOf = (doc: Obj) =>
    [valueAt(doc, 'system.damage.base.types') ?? []].flat().map(String);
  const types = typesOf(target);
  if (types.join() !== typesOf(built).join()) {
    const code = types.length === 1 && DAMAGE_CODE[types[0]];
    const own = String(record.dmgType);
    if (!code || !Object.values(DAMAGE_CODE).includes(own)) return null;
    sets.push(...set(record, 'dmgType', code));
  }
  return change(sets);
};

const itemRange: Rule = ({ record, target }) => {
  const { range } = record;
  if (typeof range !== 'string' || !/^\d+(\/\d+)?$/.test(range)) return null;
  const [near, far] = ['value', 'long'].map((k) =>
    first(target, `system.range.${k}`),
  );
  const units = first(target, 'system.range.units') ?? 'ft';
  if (!whole(near) || units !== 'ft') return null;
  if (far !== undefined && whole(far) === null) return null;
  return change(
    set(record, 'range', whole(far) ? `${near}/${far}` : String(near)),
  );
};

// --- The table -----------------------------------------------------------------

const ITEM: Record<string, Rule> = {
  weight,
  price,
  rarity,
  attunement,
  armor: itemArmor,
  damage: weaponDamage,
  range: itemRange,
};
const FIELDS: Record<string, Record<string, Rule>> = {
  spell: {
    range: spellRange,
    level: spellLevel,
    school: spellSchool,
    activation: castingTime,
    duration: spellDuration,
    properties: concentration,
  },
  monster: {
    ac: creatureArmor,
    hp: hitPoints,
    speed: speeds,
    size,
    ...Object.fromEntries(
      ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => [
        `ability-${a}`,
        abilityScore(a),
      ]),
    ),
  },
  item: ITEM,
  baseitem: ITEM,
};

/** Whether the file has a field for a unit of this kind of entry at all. */
export const hasField = (prop: string, unit: string): boolean =>
  Object.hasOwn(FIELDS, prop) && Object.hasOwn(FIELDS[prop], unit);

/** What to set in the record for the document to have Foundry's value; null: nothing in it takes that. */
export const fieldsFor = (
  prop: string,
  unit: string,
  asked: Asked,
): FieldChange | null =>
  hasField(prop, unit) ? FIELDS[prop][unit](asked) : null;
