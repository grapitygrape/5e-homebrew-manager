/**
 * engine/foundry/doc-words.ts: the value of one unit of a Foundry document
 * (doc-units.ts) in words, by the unit's key. Each reads its own fields and
 * gives '' where they're not there, so that doc-values.ts can tell a field the
 * words say from one they leave out, and adds that one as it is. Field
 * meanings are dnd5e's, as the exporter writes them. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  ABILITY,
  button,
  changesSaid,
  damage,
  KIT_NAMES,
  many,
  obj,
  objs,
  reach,
  recovery,
  shown,
  SKILL,
  str,
  timing,
  upper,
  words,
} from '../intake/plain.ts';
import { decoded } from './html-tidy.ts';

type Say = (fields: Obj) => string;

// --- Shared --------------------------------------------------------------------

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const joined = (said: unknown[], by = ', '): string =>
  said.filter(Boolean).join(by);
/** 0 and false are values. */
const given = (v: unknown): boolean =>
  v !== undefined && v !== null && v !== '';
const yesNo = (v: unknown, yes: string, no: string): string =>
  given(v) ? (v ? yes : no) : '';
/** A code as a word: "veryRare" is "Very rare". */
const named = (v: unknown, names: Record<string, string> = {}): string =>
  names[str(v)] ?? upper(words(str(v)));
const namedAll = (v: unknown, names?: Record<string, string>): string =>
  joined(list(v).map((x) => named(x, names)));
const signed = (v: unknown): string =>
  given(v) ? str(v).replace(/^(?=\d)/, '+') : '';
const feet = (n: unknown, units: unknown): string =>
  given(n)
    ? `${shown(str(n))} ${!units || units === 'ft' ? 'feet' : str(units)}`
    : '';
/** A number or formula added to a roll: "+2 bonus", "+ proficiency bonus". */
const added = (v: unknown): string => {
  const f = str(v);
  if (!f) return '';
  return f.includes('@') ? `+ ${shown(f)}` : `${signed(f)} bonus`;
};
/** "10 gp". */
const amount = (v: Obj, unit: unknown): string =>
  str(v.value) && joined([str(v.value), str(unit)], ' ');

const abilityName = (a: unknown): string => ABILITY[str(a)] ?? str(a);

/** HTML as the text it reads as, a line for each block. */
export function textOf(html: string): string {
  const text = html
    .replace(/<br[^>]*>|<\/(?:p|li|tr|h\d|div|section|blockquote)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decoded(text)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
}

// --- Items, activities and effects ---------------------------------------------

const PROPERTY: Record<string, string> = {
  ada: 'Adamantine',
  amm: 'Ammunition',
  fin: 'Finesse',
  fir: 'Firearm',
  foc: 'Focus',
  hvy: 'Heavy',
  lgt: 'Light',
  lod: 'Loading',
  mgc: 'Magical',
  rch: 'Reach',
  rel: 'Reload',
  ret: 'Returning',
  sil: 'Silvered',
  spc: 'Special',
  thr: 'Thrown',
  two: 'Two-Handed',
  ver: 'Versatile',
  vocal: 'Verbal',
};
/** Ranges and durations that are no number. */
const NO_NUMBER: Record<string, string> = {
  self: 'Self',
  touch: 'Touch',
  any: 'Any distance',
  inst: 'Instant',
  perm: 'Permanent',
};
/** `system.type.value` where the code doesn't read as a word. */
const ITEM_TYPE: Record<string, string> = {
  simpleM: 'Simple melee weapon',
  simpleR: 'Simple ranged weapon',
  martialM: 'Martial melee weapon',
  martialR: 'Martial ranged weapon',
  improv: 'Improvised weapon',
  siege: 'Siege weapon',
  wondrous: 'Wondrous item',
  ammo: 'Ammunition',
  game: 'Gaming set',
  music: 'Musical instrument',
};

/** Some codes mean another thing on another kind of item. */
function itemType(f: Obj): string {
  const t = obj(f.type);
  const value = str(t.value);
  const on = str(f.documentType);
  const own: Record<string, string> = {
    natural: on === 'weapon' ? 'Natural weapon' : 'Natural armor',
    art: on === 'tool' ? "Artisan's tools" : 'Art object',
  };
  return joined([
    named(value, { ...ITEM_TYPE, ...own }),
    named(t.subtype),
    upper(KIT_NAMES[str(t.baseItem)] ?? words(str(t.baseItem))),
    str(t.custom),
  ]);
}
const RULES_YEAR: Record<string, string> = {
  '2014': '2014 rules',
  '2024': '2024 rules',
};
const SCHOOL: Record<string, string> = {
  abj: 'Abjuration',
  con: 'Conjuration',
  div: 'Divination',
  enc: 'Enchantment',
  evo: 'Evocation',
  ill: 'Illusion',
  nec: 'Necromancy',
  trs: 'Transmutation',
};
const METHOD: Record<string, string> = {
  spell: 'With spell slots',
  atwill: 'At will',
  innate: 'Innate',
  pact: 'Pact Magic',
  ritual: 'Ritual only',
};
const PREPARED = ['Not prepared', 'Prepared', 'Always prepared'];

function range(r: Obj): string {
  const far = joined([str(r.value), str(r.long)], '/');
  if (!far) return NO_NUMBER[str(r.units)] ?? '';
  const inFeet = !r.units || r.units === 'ft';
  return inFeet ? reach({ range: { value: far } }) : `${far} ${str(r.units)}`;
}

/** dnd5e's target types, one and several. */
const TARGET: Record<string, [string, string]> = {
  self: ['self', 'self'],
  ally: ['ally', 'allies'],
  enemy: ['enemy', 'enemies'],
  creatureOrObject: ['creature or object', 'creatures or objects'],
  any: ['target', 'targets'],
  willing: ['willing creature', 'willing creatures'],
};

function targets(t: Obj): string {
  const code = str(t.type);
  const [one, several] = TARGET[code] ?? [words(code), `${words(code)}s`];
  const n = shown(str(t.count));
  if (!n || !code) return upper(n || one);
  return `${n} ${n === '1' ? one : several}`;
}

/** A template by its size, in its own units. */
function area(t: Obj): string {
  const { type, size, width, units } = obj(t.template);
  if (!type || !size) return '';
  const inFeet = !units || units === 'ft';
  const shape = words(str(type));
  const said = inFeet
    ? `${str(size)}-foot ${shape}`
    : `${str(size)} ${str(units)} ${shape}`;
  const wide = width ? `, ${feet(width, units)} wide` : '';
  return said + wide;
}

/** An activity's own, which the item's replace unless it overrides them. */
function targeting(t: Obj): string {
  const own = joined([area(t), targets(obj(t.affects))]);
  if (!own) return t.override ? "Replaces the item's targeting" : '';
  const over = yesNo(
    t.override,
    "in place of the item's",
    // Not "where the item has none": a spell's wins even when it's empty.
    "doesn't replace the item's",
  );
  return joined([own, over]);
}

/** A button's attack; one with no type takes its item's. */
function attackRoll(at: unknown): string {
  if (!isObj(at)) return '';
  const { value, classification } = obj(at.type);
  const spell = classification === 'spell' ? 'spell' : '';
  return upper(joined([str(value), spell, 'attack'], ' '));
}

function damages(f: Obj): string {
  const held = obj(f.damage);
  if (!held.base && !held.versatile) return button({ damage: held });
  const two = damage(obj(held.versatile));
  return joined([damage(obj(held.base)), two && `${two} in two hands`]);
}

/** A source book, its page and which rules. */
function source(s: Obj): string {
  const page = str(s.page) && `p. ${str(s.page)}`;
  return joined([
    joined([str(s.book), page], ' '),
    str(s.custom),
    RULES_YEAR[str(s.rules)],
  ]);
}

function materials(m: Obj): string {
  return upper(
    joined([
      str(m.value),
      m.cost ? `worth ${str(m.cost)} gp` : '',
      m.consumed ? 'used up by the spell' : '',
    ]),
  );
}

/** What an activity's own roll is. */
function ownRoll(r: Obj): string {
  return upper(
    joined([
      str(r.name),
      shown(str(r.formula)),
      yesNo(r.prompt, 'asks before rolling', 'rolls without asking'),
      yesNo(r.visible, 'anyone may roll it', 'only its owner may roll it'),
    ]),
  );
}

// --- Creatures -----------------------------------------------------------------

const MOVES = ['walk', 'fly', 'swim', 'climb', 'burrow'];
const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];
const SIZE: Record<string, string> = {
  tiny: 'Tiny',
  sm: 'Small',
  med: 'Medium',
  lg: 'Large',
  huge: 'Huge',
  grg: 'Gargantuan',
};
const CR: Record<string, string> = {
  '0.125': '1/8',
  '0.25': '1/4',
  '0.5': '1/2',
};
const TRAINED: Record<string, string> = {
  '0': 'Not proficient',
  '0.5': 'Half proficiency',
  '1': 'Proficient',
  '2': 'Expertise',
};
const BYPASS: Record<string, string> = {
  mgc: 'magical',
  ada: 'adamantine',
  sil: 'silvered',
};
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** dnd5e keeps a species' speeds under `movement.speeds`. */
function speed(f: Obj): string {
  const m = obj(obj(f.attributes).movement ?? f.movement);
  const speeds = { ...m, ...obj(m.speeds) };
  const moves = MOVES.map((way) => {
    const far = feet(speeds[way], m.units);
    return far && (way === 'walk' ? far : `${way} ${far}`);
  });
  const bonus = added(m.bonus);
  return upper(
    joined([
      ...moves,
      m.hover ? 'can hover' : '',
      bonus && `${bonus} to its speeds`,
      str(m.special),
    ]),
  );
}

function senses(f: Obj): string {
  const s = obj(obj(f.attributes).senses ?? f.senses);
  const ranges = obj(s.ranges);
  const each = SENSES.map((sense) => {
    const far = feet(ranges[sense], s.units);
    return far && `${sense} ${far}`;
  });
  return upper(joined([...each, str(s.special)]));
}

/** dnd5e's ways of working out an Armor Class, natural armor apart. */
const AC_METHOD: Record<string, string> = {
  armored: 'its worn armor',
  unarmored: '10 + Dexterity',
  mage: 'Mage Armor',
  draconic: 'Draconic Resilience',
  unarmoredMonk: "a Monk's Unarmored Defense",
  unarmoredBarb: "a Barbarian's Unarmored Defense",
  unarmoredBard: "a Bard's Unarmored Defense",
};

const gate = (needs: unknown, what: string): string =>
  given(needs) ? `${needs ? 'with' : 'without'} ${what}` : '';

/**
 * `override` is the number, when set. Else dnd5e takes the best of the ways in
 * `calcs` and `formulas`; `flat` counts as natural armor, or when there's none.
 */
function armorClass(f: Obj): string {
  const ac = obj(obj(f.attributes).ac);
  if (given(ac.override)) return str(ac.override);
  const calcs = list(ac.calcs).map(str);
  const flat = str(ac.flat);
  const natural = calcs.includes('natural');
  const methods = calcs
    .filter((c) => c !== 'natural')
    .map((c) => AC_METHOD[c] ?? words(c));
  const formulas = objs(ac.formulas)
    .filter((x) => str(x.formula))
    .map((x) =>
      joined(
        [
          shown(str(x.formula)),
          gate(x.armored, 'armor'),
          gate(x.shielded, 'a shield'),
        ],
        ' ',
      ),
    );
  if (!methods.length && !formulas.length)
    return flat && `${flat}${natural ? ' (natural armor)' : ''}`;
  const plain = calcs.length === 2 && calcs.includes('armored');
  if (plain && calcs.includes('unarmored') && !formulas.length)
    return 'From its armor and Dexterity';
  const ways = [
    natural ? joined(['natural armor', flat], ' ') : '',
    ...methods,
    ...formulas,
  ].filter(Boolean);
  return ways.length === 1 ? upper(ways[0]) : `Highest of: ${ways.join(', ')}`;
}

function hitPoints(f: Obj): string {
  const hp = obj(obj(f.attributes).hp);
  const max = str(hp.max);
  const dice = str(hp.formula);
  const left = given(hp.value) && hp.value !== hp.max ? str(hp.value) : '';
  return joined([
    joined([max, dice && `(${dice})`], ' '),
    left && `${left} left`,
    Number(hp.temp) ? `${str(hp.temp)} temporary` : '',
    Number(hp.tempmax) ? `maximum ${signed(hp.tempmax)}` : '',
  ]);
}

/** A proficiency is kept as the bonus it adds. */
function initiative(f: Obj): string {
  const i = obj(obj(f.attributes).init);
  const bonus = str(obj(i.roll).bonus ?? i.bonus);
  const trained: Record<string, string> = {
    '@prof': 'Proficient',
    '@prof * 2': 'Expertise',
  };
  return upper(
    joined([
      trained[bonus] ?? added(bonus),
      rollMode(i),
      str(i.ability) && `rolled with ${abilityName(i.ability)}`,
    ]),
  );
}

/** A roll the sheet has set to advantage or disadvantage. */
const rollMode = (at: unknown): string => {
  const mode = Number(obj(obj(at).roll).mode);
  return mode ? (mode > 0 ? 'advantage' : 'disadvantage') : '';
};

/** By spell level: `override` is how many there are, `value` how many left. */
function slots(f: Obj): string {
  const said = Object.entries(obj(f.spells)).map(([key, held]) => {
    const { value, override } = obj(held);
    const level = ORDINAL[Number(key.replace('spell', '')) - 1] ?? upper(key);
    // Without it dnd5e works the number out, and only what's left is kept.
    if (!given(override))
      return Number(value) ? `${level}: ${str(value)} left` : '';
    const used = given(value) && str(value) !== str(override);
    return `${level}: ${str(override)}${used ? ` (${str(value)} left)` : ''}`;
  });
  return joined(said) || (isObj(f.spells) ? 'None' : '');
}

function creatureType(t: Obj): string {
  const type = t.value === 'custom' ? str(t.custom) : named(t.value);
  const swarm = str(t.swarm) && `swarm of ${named(t.swarm, SIZE)}`;
  const tags = str(t.subtype) && `(${str(t.subtype)})`;
  return joined([joined([type, tags], ' '), swarm]);
}

/** Resistances, immunities and vulnerabilities, and what gets through. */
function defense(at: unknown): string {
  if (!isObj(at)) return '';
  const through = list(at.bypasses).map((b) => BYPASS[str(b)] ?? str(b));
  const said = joined(
    [namedAll(at.value), str(at.custom)].filter(Boolean),
    '; ',
  );
  // A bypass is for bludgeoning, piercing and slashing only.
  const but = through.length
    ? ` (physical damage from ${through.join(' or ')} attacks gets through)`
    : '';
  return (said || 'None') + but;
}

const LANGUAGE: Record<string, string> = {
  standard: 'All standard languages',
  exotic: 'All exotic languages',
  cant: "Thieves' Cant",
  deep: 'Deep Speech',
  sign: 'Common Sign Language',
};

function languages(f: Obj): string {
  const l = obj(obj(f.traits).languages);
  if (!Object.keys(l).length) return '';
  const speaks = Object.entries(obj(l.communication)).map(([how, at]) => {
    const { value, units } = obj(at);
    const unit = units === 'ft' ? 'feet' : str(units);
    return given(value) ? joined([how, str(value), unit], ' ') : '';
  });
  return (
    joined([namedAll(l.value, LANGUAGE), str(l.custom), ...speaks]) || 'None'
  );
}

const perRound = (r: Obj, each: string): string => {
  const used = Number(r.spent) ? `${str(r.spent)} used` : '';
  return joined([str(r.max) && `${str(r.max)} a ${each}`, used]);
};

function lair(f: Obj): string {
  const l = obj(obj(f.resources).lair);
  return joined([
    yesNo(l.value, 'Has a lair', 'No lair'),
    given(l.initiative) ? `acts on initiative ${str(l.initiative)}` : '',
    l.inside ? 'in it now' : '',
  ]);
}

function abilityScore(a: Obj): string {
  return joined([str(a.value), str(a.max) && `at most ${str(a.max)}`]);
}

/** dnd5e moved a roll's bonus into `roll`; the exporter writes the old place. */
function savingThrow(a: Obj): string {
  const bonus = obj(obj(a.save).roll).bonus ?? obj(a.bonuses).save;
  return joined([TRAINED[str(a.proficient)], added(bonus), rollMode(a.save)]);
}

/** A kind of roll with an ability: what's added to it, and its mode. */
function abilityRoll(a: Obj, kind: 'check' | 'attack'): string {
  const bonus = obj(obj(a[kind]).roll).bonus ?? obj(a.bonuses)[kind];
  return upper(joined([added(bonus), rollMode(a[kind])]));
}

function skill(s: Obj): string {
  const passive = signed(obj(s.bonuses).passive);
  const bonus = obj(s.roll).bonus ?? obj(s.bonuses).check;
  return upper(
    joined([
      TRAINED[str(s.value)],
      added(bonus),
      passive && `${passive} to passive`,
      str(s.ability) && `uses ${abilityName(s.ability)}`,
      rollMode(s),
    ]),
  );
}

// --- Classes and advancement ---------------------------------------------------

const CASTER: Record<string, string> = {
  none: 'No spellcasting',
  full: 'Full caster',
  half: 'Half caster',
  third: 'Third caster',
  pact: 'Pact Magic',
  artificer: 'Half caster, rounded up',
};

function spellcasting(s: Obj): string {
  const prepared = str(obj(s.preparation).formula);
  return joined([
    named(s.progression, CASTER),
    abilityName(s.ability),
    prepared && `prepares ${shown(prepared)}`,
  ]);
}

function hitDie(h: Obj): string {
  const spent = Number(h.spent) ? `${str(h.spent)} spent` : '';
  const more = str(h.additional) && `${str(h.additional)} more`;
  return joined([str(h.denomination), more, spent]);
}

function primaryAbility(p: Obj): string {
  const abilities = list(p.value).map(abilityName);
  return abilities.join(p.all ? ' and ' : ' or ');
}

/** A tool key's middle step, for all of a kind. */
const ANY_TOOL: Record<string, string> = {
  art: "any artisan's tools",
  game: 'any gaming set',
  music: 'any musical instrument',
  '*': 'any tool',
};
const ARMOR: Record<string, string> = {
  lgt: 'light armor',
  med: 'medium armor',
  hvy: 'heavy armor',
  shl: 'shields',
  '*': 'all armor',
};
const weaponKind = (w: string): string =>
  ({ sim: 'simple', mar: 'martial' })[w] ?? words(w);
const anyOr = (t: string, kind: string): string =>
  t === '*' ? `any damage ${kind}` : `${words(t)} ${kind}`;

/** A Trait advancement's key by its first step, from the rest. `*` is any. */
const TRAIT: Record<string, (steps: string[]) => string> = {
  saves: ([a]) => (a === '*' ? 'any saving throw' : `${abilityName(a)} saves`),
  skills: ([s]) => (s === '*' ? 'any skill' : (SKILL[s] ?? words(s))),
  weapon: (steps) => {
    const kinds = steps.filter((w) => w !== '*').map(weaponKind);
    return kinds.length ? `${kinds.join(' ')} weapons` : 'any weapon';
  },
  armor: ([a]) => ARMOR[a] ?? `${words(a)} armor`,
  tool: (steps) => {
    const [kind, last] = [steps[0], steps.at(-1)!];
    if (last !== '*') return KIT_NAMES[last] ?? words(last);
    return ANY_TOOL[kind] ?? `any ${words(kind)}`;
  },
  languages: (steps) => {
    const last = steps.at(-1)!;
    if (last !== '*') return LANGUAGE[last] ?? words(last);
    const group = steps.length > 1 ? `${words(steps[0])} ` : '';
    return `any ${group}language`;
  },
  dr: ([t]) => anyOr(t, 'resistance'),
  di: ([t]) => anyOr(t, 'immunity'),
  dv: ([t]) => anyOr(t, 'vulnerability'),
  ci: ([t]) => `immunity to ${t === '*' ? 'any condition' : words(t)}`,
};

const traitKey = (key: unknown): string => {
  const [kind, ...steps] = str(key).split(':');
  const said = steps.length ? TRAIT[kind] : undefined;
  const text = said ? said(steps) : words(str(key));
  // "Choose 1 of any gaming set" reads as one phrase.
  return text.startsWith('any ') ? text : upper(text);
};

const MODE: Record<string, string> = {
  expertise: 'Expertise',
  forcedExpertise: 'Expertise, proficient or not',
  upgrade: 'Proficiency, or expertise if already proficient',
  mastery: 'Weapon mastery',
};

function proficiencies(c: Obj): string {
  const granted = joined(list(c.grants).map(traitKey));
  // Plain proficiency goes without saying.
  const mode = c.mode === 'default' ? '' : named(c.mode, MODE);
  return upper(joined([mode, granted], ': ')) || (c.grants ? 'None' : '');
}

/** A Trait's picks are a list, an ItemChoice's are by level. */
function choices(c: Obj): string {
  const held = c.choices;
  const picks = Array.isArray(held)
    ? objs(held).map((p) => {
        // "All armor" is what a grant gives; a pick is any one of them.
        const pool = joined(
          list(p.pool).map((k) => traitKey(k).replace(/^All /, 'any ')),
        );
        return `choose ${str(p.count)} of ${pool || 'any'}`;
      })
    : Object.entries(obj(held)).map(([level, at]) => {
        const { count, replacement } = obj(at);
        const pick = given(count) ? `choose ${str(count)}` : '';
        const swap = replacement ? 'may swap one' : '';
        return `level ${level}: ${joined([pick, swap])}`;
      });
  const pool = list(c.pool).length;
  const only = obj(c.restriction);
  const kind = joined([words(str(only.subtype)), words(str(only.type))], ' ');
  return upper(
    joined(
      [
        joined(picks, '; '),
        pool ? `from ${many(String(pool), 'option')}` : '',
        kind && `only ${kind}`,
      ],
      '; ',
    ),
  );
}

function granted(c: Obj): string {
  if (!Array.isArray(c.items)) return '';
  return joined([
    many(String(c.items.length), 'item'),
    c.optional ? 'the player may skip it' : '',
  ]);
}

function abilityIncrease(c: Obj): string {
  const fixed = Object.entries(obj(c.fixed))
    .filter(([, n]) => Number(n))
    .map(([a, n]) => `${signed(n)} ${ABILITY[a] ?? a}`);
  const locked = list(c.locked).map(abilityName);
  return upper(
    joined([
      Number(c.points) ? `${many(str(c.points), 'point')} to share` : '',
      ...fixed,
      Number(c.cap) ? `${str(c.cap)} at most to one` : '',
      given(c.max) ? `up to a score of ${str(c.max)}` : '',
      locked.length ? `not ${locked.join(', ')}` : '',
    ]),
  );
}

const COLUMN: Record<string, string> = {
  string: 'text',
  cr: 'Challenge Ratings',
  usage: 'uses',
};
const PER: Record<string, string> = {
  sr: 'Short Rest',
  lr: 'Long Rest',
  day: 'day',
};

/**
 * A class table's column: its kind, and a value from each level on. A change
 * of kind leaves the old one's fields behind, so only the kind's own are read.
 */
function scale(c: Obj): string {
  const type = str(c.type);
  const of = (kind: string) => !type || type === kind;
  const units = of('distance') ? str(obj(c.distance).units) : '';
  const each = Object.entries(obj(c.scale)).map(([level, at]) => {
    const { value, number, faces, per } = obj(at);
    const dice =
      of('dice') && given(faces) ? `${str(number)}d${str(faces)}` : '';
    const often =
      of('usage') && given(per) ? ` per ${PER[str(per)] ?? str(per)}` : '';
    const plain =
      type === 'dice' ? '' : units ? feet(value, units) : str(value);
    const said = dice || plain + often;
    return said && `level ${level}: ${said}`;
  });
  const kind = COLUMN[type] ?? type;
  const said = upper(joined(each));
  if (!kind) return said;
  return said ? `${said} (${kind})` : upper(kind);
}

/** The features a choice of lineage changes, by their identifiers. */
function modifies(c: Obj): string {
  if (!Array.isArray(c.changes)) return '';
  const names = objs(c.changes)
    .flatMap((change) => list(change.identifiers))
    .map((id) => words(str(id).split(':').at(-1)!));
  return upper(joined([...new Set(names)])) || 'None';
}

const config = (say: Say): Say => {
  return (f) => say(obj(f.configuration));
};

// --- Journals, tables and decks ------------------------------------------------

/** A result's range, and its weight when that isn't the range's width. */
export function rolled(r: Obj): string {
  const [from, to] = list(r.range).map(str);
  if (!from) return '';
  const width = Number(to) - Number(from) + 1;
  const weight = given(r.weight) && Number(r.weight) !== width;
  return joined([
    from === to ? from : `${from}–${to}`,
    weight ? `weighted ${str(r.weight)}` : '',
  ]);
}

function pageTitle(t: Obj): string {
  return joined([
    yesNo(t.show, 'Shown', 'Hidden'),
    given(t.level) ? `heading level ${str(t.level)}` : '',
  ]);
}

// --- By key --------------------------------------------------------------------

/** A unit that's long text, each from one field. */
const PROSE: Record<string, (f: Obj) => unknown> = {
  description: ({ description: d }) => (isObj(d) ? d.value : d),
  chat: ({ description: d }) => obj(d).chat ?? obj(d).chatFlavor,
  biography: (f) => obj(obj(f.details).biography).value,
  publicBiography: (f) => obj(obj(f.details).biography).public,
  text: (f) => obj(f.text).content,
  tooltip: (f) => f.tooltip,
};

/** A unit that's long text. */
export const isProse = (key: string): boolean => Object.hasOwn(PROSE, key);

/**
 * The words for each unit that has them. An activity's go through `button`,
 * given that field alone.
 */
export const SAID: Record<string, Say> = {
  ...Object.fromEntries(
    Object.entries(PROSE).map(([key, field]): [string, Say] => [
      key,
      (f) => textOf(str(field(f))),
    ]),
  ),
  ...Object.fromEntries(
    Object.keys(ABILITY).flatMap((a): [string, Say][] => {
      const of = (say: (held: Obj) => string): Say => {
        return (f) => say(obj(obj(f.abilities)[a]));
      };
      return [
        [`ability-${a}`, of(abilityScore)],
        [`save-${a}`, of(savingThrow)],
        [`check-${a}`, of((held) => abilityRoll(held, 'check'))],
        [`attack-${a}`, of((held) => abilityRoll(held, 'attack'))],
      ];
    }),
  ),
  ...Object.fromEntries(
    Object.keys(SKILL).map((s): [string, Say] => [
      `skill-${s}`,
      (f) => skill(obj(obj(f.skills)[s])),
    ]),
  ),

  damage: damages,
  healing: (f) =>
    f.healing ? button({ type: 'heal', healing: f.healing }) : '',
  attack: (f) => attackRoll(f.attack),
  save: (f) => (f.save ? button({ type: 'save', save: f.save }) : ''),
  check: (f) => (f.check ? button({ type: 'check', check: f.check }) : ''),
  range: (f) => range(obj(f.range)),
  area: (f) => area(obj(f.target)),
  targets: (f) => targets(obj(obj(f.target).affects)),
  target: (f) => targeting(obj(f.target)),
  targetPrompt: (f) =>
    yesNo(obj(f.target).prompt, 'Asks to place it', "Doesn't ask to place it"),
  activation: timing,
  duration: (f) =>
    button({ duration: f.duration }) ||
    (NO_NUMBER[str(obj(f.duration).units)] ?? ''),
  uses: (f) => {
    const max = str(obj(f.uses).max);
    return max && upper(joined([shown(max), recovery(obj(f.uses))]));
  },
  cost: (f) => button({ consumption: f.consumption }),
  roll: (f) => ownRoll(obj(f.roll)),
  applies: ({ effects }) => {
    if (!Array.isArray(effects)) return '';
    return effects.length ? many(String(effects.length), 'effect') : 'None';
  },
  bonus: (f) => signed(f.magicalBonus),
  // A shield's is added to the wearer's.
  armor: (f) => {
    const value = obj(f.armor).value;
    return obj(f.type).value === 'shield' ? signed(value) : str(value);
  },
  attunement: (f) => upper(str(f.attunement)),
  price: (f) => amount(obj(f.price), obj(f.price).denomination),
  weight: (f) => amount(obj(f.weight), obj(f.weight).units),
  properties: (f) => joined(list(f.properties).map((p) => named(p, PROPERTY))),
  prerequisites: (f) => {
    const { level, repeatable } = obj(f.prerequisites);
    return joined([
      str(f.requirements),
      str(level) && `level ${str(level)}`,
      repeatable ? 'can be taken again' : '',
    ]);
  },
  level: (f) => str(f.level),
  changes: (f) => upper(changesSaid(objs(f.changes), true).join(', ')),
  statuses: (f) => namedAll(f.statuses),
  on: (f) => {
    if (!f.transfer) return 'When something applies it';
    return f.disabled ? 'Switch it on when it applies' : 'Always on';
  },

  // `system.type` where there is one, which is over the document's own.
  kind: itemType,
  creatureType: (f) => creatureType(obj(obj(f.details).type ?? f.type)),
  equipped: (f) => yesNo(f.equipped, 'Equipped', 'Not equipped'),
  proficient: (f) => TRAINED[str(f.proficient)] ?? '',
  quantity: (f) => str(f.quantity),
  // A list since dnd5e let an item have several.
  rarity: (f) => namedAll(f.rarities) || named(f.rarity),
  school: (f) => named(f.school, SCHOOL),
  method: (f) => named(f.method, METHOD),
  prepared: (f) => PREPARED[Number(given(f.prepared) ? f.prepared : NaN)] ?? '',
  materials: (f) => materials(obj(f.materials)),
  source: (f) => source(obj(f.source)),

  speed,
  senses,
  ac: armorClass,
  hp: hitPoints,
  initiative,
  slots,
  spellAbility: (f) => abilityName(obj(f.attributes).spellcasting),
  casterLevel: (f) => str(obj(obj(f.attributes).spell).level),
  alignment: (f) => str(obj(f.details).alignment),
  cr: (f) => CR[str(obj(f.details).cr)] ?? str(obj(f.details).cr),
  legendaryActions: (f) => perRound(obj(obj(f.resources).legact), 'round'),
  legendaryResistance: (f) => perRound(obj(obj(f.resources).legres), 'day'),
  lair,
  dr: (f) => defense(obj(f.traits).dr),
  di: (f) => defense(obj(f.traits).di),
  dv: (f) => defense(obj(f.traits).dv),
  ci: (f) => defense(obj(f.traits).ci),
  languages,
  size: (f) => named(obj(f.traits).size, SIZE),
  tokenSize: (f) => {
    const { width, height } = obj(f.prototypeToken);
    return given(width) || given(height)
      ? `${str(width)} × ${str(height)} squares`
      : '';
  },
  tokenName: (f) => str(obj(f.prototypeToken).name),

  class: (f) => named(f.classIdentifier),
  classLevel: (f) => str(f.levels),
  hitDie: (f) => hitDie(obj(f.hd)),
  primaryAbility: (f) => primaryAbility(obj(f.primaryAbility)),
  spellcasting: (f) => spellcasting(obj(f.spellcasting)),
  wealth: (f) => str(f.wealth),

  multiclass: (f) =>
    named(f.classRestriction, {
      primary: 'First class only',
      secondary: 'Multiclass only',
    }),
  hint: (f) => textOf(str(f.hint)),
  proficiencies: config(proficiencies),
  replacements: config((c) =>
    yesNo(c.allowReplacements, 'May be swapped', "Can't be swapped"),
  ),
  drops: config((c) =>
    yesNo(c.allowDrops, 'Others can be added', 'Only those offered'),
  ),
  choices: config(choices),
  granted: config(granted),
  abilityIncrease: config(abilityIncrease),
  scale: config(scale),
  modifies: config(modifies),
  sizes: config((c) =>
    list(c.sizes)
      .map((s) => named(s, SIZE))
      .join(' or '),
  ),

  span: rolled,
  drawn: (f) => yesNo(f.drawn, 'Already drawn', 'Not drawn'),
  replacement: (f) =>
    yesNo(f.replacement, 'Drawn results go back', 'Drawn results stay out'),
  displayRoll: (f) => yesNo(f.displayRoll, 'Shows the roll', 'Hides the roll'),
  pageTitle: (f) => pageTitle(obj(f.title)),
};
