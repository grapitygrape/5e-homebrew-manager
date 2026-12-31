/**
 * engine/intake/plain.ts — a Foundry document in a creator's words, for the
 * Send to Foundry page's "In Foundry" column: its charges, each button, each
 * effect. dry-run.ts's lines say the same in the system's own terms, for the
 * report. foundry/doc-units.ts says one value at a time with the same
 * helpers. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { creatureNumbers, facilityNumbers, vehicleNumbers } from './reading.ts';

export interface PlainPart {
  label: string;
  value: string;
}

export const ABILITY: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
};
const TIMING: Record<string, string> = {
  action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour', day: 'day',
  legendary: 'Legendary Action', lair: 'Lair Action', turnStart: 'At the start of a turn', turnEnd: 'At the end of a turn',
  encounter: 'When combat starts', shortRest: 'On a Short Rest', longRest: 'On a Long Rest',
};
const PERIOD: Record<string, string> = {
  lr: 'on a Long Rest', sr: 'on a Short Rest', day: 'every day', dawn: 'at dawn', dusk: 'at dusk', turn: 'each turn', turnStart: 'at the start of a turn', turnEnd: 'at the end of a turn', round: 'each round',
};
const BUTTON: Record<string, string> = {
  attack: 'Attack', cast: 'Cast a spell', check: 'Check', damage: 'Damage', enchant: 'Enchant an item', forward: 'Use another button', heal: 'Healing', save: 'Save', summon: 'Summon', transform: 'Transform', utility: 'Use',
};

/** When an effect ends, by dnd5e's `expiry`: source is whoever used it, target whoever has it. */
const UNTIL: Record<string, string> = {
  sourceStart: "the start of the user's next turn", sourceEnd: "the end of the user's next turn",
  targetStart: 'the start of its next turn', targetEnd: 'the end of its next turn',
  turnEnd: 'the end of this turn', shortRest: 'a Short Rest', longRest: 'a Long Rest',
};
export const SKILL: Record<string, string> = {
  acr: 'Acrobatics', ani: 'Animal Handling', arc: 'Arcana', ath: 'Athletics', dec: 'Deception', his: 'History', ins: 'Insight', itm: 'Intimidation', inv: 'Investigation',
  med: 'Medicine', nat: 'Nature', prc: 'Perception', prf: 'Performance', per: 'Persuasion', rel: 'Religion', slt: 'Sleight of Hand', ste: 'Stealth', sur: 'Survival',
};
const ATTACKS: Record<string, string> = { mwak: 'melee weapon attacks', rwak: 'ranged weapon attacks', msak: 'melee spell attacks', rsak: 'ranged spell attacks' };
/** Attack kinds that together have a name of their own. */
const TOGETHER: [string[], string][] = [
  [Object.values(ATTACKS), 'attacks'],
  [[ATTACKS.mwak, ATTACKS.rwak], 'weapon attacks'],
  [[ATTACKS.msak, ATTACKS.rsak], 'spell attacks'],
];
/** The tool ids that don't read as names. */
export const KIT_NAMES: Record<string, string> = {
  disg: 'disguise kit',
  forg: 'forgery kit',
  herb: 'herbalism kit',
  navg: "navigator's tools",
  pois: "poisoner's kit",
  thief: "thieves' tools",
};
/** What a formula's variables stand for. */
const VARIABLE: Record<string, string> = {
  '@prof': 'proficiency bonus', '@attributes.prof': 'proficiency bonus', '@mod': 'ability modifier',
  '@attributes.spell.mod': 'spellcasting modifier', '@attributes.spell.dc': 'spell save DC', '@attributes.movement.speed': 'walking speed', '@attributes.hp.max': 'maximum hit points',
  '@details.level': 'character level', '@details.cr': 'challenge rating', '@item.level': 'spell level',
  '@item.uses.max': 'all its charges', '@item.uses.spent': 'charges spent', '@item.uses.value': 'charges left', '@scaling': 'charges this use spends',
};

export const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const objs = (v: unknown): Obj[] => list(v).filter(isObj);
export const str = (v: unknown): string => (v == null ? '' : String(v));
export const upper = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const words = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
export const many = (n: string, unit: string): string => `${n} ${unit}${n === '1' ? '' : 's'}`;

function dice(p: Obj): string {
  const custom = obj(p.custom);
  if (custom.enabled) return str(custom.formula);
  const roll = p.number && p.denomination ? `${str(p.number)}d${str(p.denomination)}` : '';
  return [roll, str(p.bonus)].filter(Boolean).join(' + ').replace('+ -', '- ');
}

function variable(ref: string): string {
  const known = VARIABLE[ref];
  if (known) return known;
  const [, group, id, last] = ref.split(/[@.]/);
  if (group === 'abilities') return `${ABILITY[id] ?? id} ${last === 'mod' ? 'modifier' : 'score'}`;
  if (group === 'classes') return `${words(id)} level`;
  return group === 'scale' ? words(last ?? id) : 'by formula';
}

/** A formula in words; one that takes more than a line of them is "by formula". */
export function shown(v: string): string {
  const whole = /^(floor|ceil)\(([^()]*)\)$/.exec(v.trim());
  const said = (whole ? whole[2] : v).replace(/@item\.uses\.max ?- ?@item\.uses\.spent/g, '@item.uses.value').replace(/@[\w.-]+/g, variable).replace(/ ?\* ?/g, ' × ').trim();
  if (said.includes('by formula') || said.length > 60 || /\b(?:floor|ceil|min|max|round|abs)\(/.test(said)) return 'by formula';
  return whole ? `${said}, rounded ${whole[1] === 'floor' ? 'down' : 'up'}` : said;
}
export function damage(p: Obj): string {
  const types = list(p.types).map((t) => (t === 'temphp' ? 'temporary hit points' : t === 'healing' ? 'hit points' : str(t))).join(' or ');
  const roll = shown(dice(p));
  if (!types || !/[,/×]|formula/.test(roll)) return [roll, types].filter(Boolean).join(' ');
  const what = types.endsWith('hit points') ? types : `${types} damage`;
  return roll === 'by formula' ? `${what} ${roll}` : `${what} equal to ${roll}`;
}

export function timing(a: Obj): string {
  const act = obj(a.activation);
  const type = str(act.type);
  const n = str(act.value);
  if (['minute', 'hour', 'day'].includes(type)) return many(n || '1', TIMING[type]);
  return TIMING[type] ?? '';
}

function duration(d: Obj): string {
  const units = str(d.units);
  const n = str(d.value);
  if (d.expiry) return `until ${UNTIL[str(d.expiry)] ?? words(str(d.expiry))}`;
  if (!n || !units || ['inst', 'spec', 'perm'].includes(units)) return '';
  return `for ${many(n, units.replace(/s$/, ''))}`;
}

export function reach(a: Obj): string {
  const t = obj(obj(a.target).template);
  if (t.type && t.size) return `${str(t.size)}-foot ${words(str(t.type))}${t.width ? `, ${str(t.width)} feet wide` : ''}`;
  const r = obj(a.range);
  return r.value ? `${str(r.value)} feet away` : '';
}

function cost(a: Obj): string {
  return objs(obj(a.consumption).targets)
    .filter((t) => t.type === 'itemUses')
    .map((t) => {
      const n = shown(str(t.value) || '1');
      return n.startsWith('-') ? `gives back ${many(n.slice(1), 'charge')}` : `spends ${many(n, 'charge')}`;
    })
    .join(', ');
}

const dcOf = (dc: Obj): string => {
  const f = str(dc.formula);
  if (dc.calculation === 'spellcasting') return "the user's own spell save DC";
  if (dc.calculation) return `a DC from ${ABILITY[str(dc.calculation)] ?? str(dc.calculation)}`;
  return f ? `DC ${shown(f)}` : 'no DC';
};

export function button(a: Obj): string {
  const bits: string[] = [timing(a), cost(a)];
  const atk = obj(obj(a.attack).type);
  if (a.type === 'attack') bits.push(`${str(atk.value) || 'melee'} ${atk.classification === 'spell' ? 'spell ' : ''}attack`);
  if (a.type === 'save') {
    const save = obj(a.save);
    bits.push(`${list(save.ability).map((x) => ABILITY[str(x)] ?? str(x)).join(' or ')} save, ${dcOf(obj(save.dc))}`);
  }
  if (a.type === 'check') {
    const check = obj(a.check);
    bits.push(`${ABILITY[str(check.ability)] ?? 'ability'} check, ${dcOf(obj(check.dc))}`);
  }
  const spell = obj(a.spell);
  if (a.type === 'cast') bits.push(`casts ${str(spell.name) || 'a spell'}`);
  const parts = objs(obj(a.damage).parts).map(damage).filter(Boolean);
  if (parts.length) {
    const onSave = str(obj(a.damage).onSave);
    bits.push(`${parts.join(' + ')}${a.type === 'save' ? (onSave === 'half' ? ', half on a success' : onSave === 'full' ? ', in full either way' : ', none on a success') : ''}`);
  }
  if (a.type === 'heal') bits.push(`gives ${damage(obj(a.healing))}`);
  const roll = obj(a.roll);
  if (roll.formula) bits.push(`rolls ${shown(str(roll.formula))}`);
  if (a.type === 'enchant') bits.push('changes the item you pick');
  if (a.type === 'summon') {
    const gives = Object.entries(obj(a.bonuses)).flatMap(([k, v]) => (v && GIVES[k] ? [shown(str(v)) === 'by formula' ? `${GIVES[k]} by formula` : `${signed(shown(str(v)))} to its ${GIVES[k]}`] : []));
    const matches = Object.entries(obj(a.match)).flatMap(([k, v]) => (v === true && MATCHES[k] ? [MATCHES[k]] : []));
    bits.push(gives.join(' and '), matches.length ? `it uses your ${matches.join(' and ')}` : '');
  }
  bits.push(reach(a), duration(obj(a.duration)));
  if (obj(a.duration).concentration) bits.push('needs concentration');
  return upper(bits.filter(Boolean).join(', '));
}

/** What a summon adds to the creature it places, and what of the user's it goes by. */
const GIVES: Record<string, string> = { hp: 'hit points', ac: 'Armor Class', attackDamage: 'attack damage', saveDamage: 'damage on a save', healing: 'healing' };
const MATCHES: Record<string, string> = { proficiency: 'proficiency bonus', attacks: 'spell attack bonus', saves: 'spell save DC' };

const signed = (v: string): string => (/^[+-]/.test(v) ? v : `+${v}`);

/** One change in words: what comes before the thing it changes, the thing, and what comes after. */
type Said = [before: string, what: string, after: string];

/** What a roll's key is about: "Strength saves", "Stealth checks", "melee weapon attacks". */
function rollOf(key: string): string | undefined {
  const [group, id, kind] = key.replace(/^rolls\./, '').replace(/\.bonuses\./, '.').split('.');
  if (group === 'attack') return ATTACKS[id] ?? 'attacks';
  if (group === 'damage') return ATTACKS[id] ? `damage of ${ATTACKS[id]}` : 'damage';
  if (group === 'ability') return { save: 'saves', check: 'ability checks', skill: 'skill checks' }[id];
  if (group === 'abilities') return { save: `${ABILITY[id]} saves`, check: `${ABILITY[id]} checks`, attack: `${ABILITY[id]} attacks` }[kind];
  if (group === 'skills') return `${SKILL[id] ?? words(id)} checks`;
  if (group === 'tools') return `checks with ${words(id)} tools`;
  if (group === 'attributes') return { init: 'initiative', concentration: 'concentration saves', death: 'death saves' }[id];
  return undefined;
}

/** What a change to a roll's advantage mode does, by how it's applied (dnd5e's AdvantageModeField). */
function advantage(how: string, n: number): string {
  if (how === 'subtract') return n > 0 ? 'takes away advantage on ' : n < 0 ? 'takes away disadvantage on ' : 'no effect on ';
  if (how === 'multiply') return 'no effect on ';
  if (how === 'override' && n) return n > 0 ? 'always advantage on ' : 'always disadvantage on ';
  // Upgrading also shuts out disadvantage, and downgrading advantage.
  if (n < 0) return how === 'upgrade' ? 'no effect on ' : how === 'downgrade' ? 'disadvantage and no advantage on ' : 'disadvantage on ';
  if (n > 0) return how === 'downgrade' ? 'no effect on ' : how === 'upgrade' ? 'advantage and no disadvantage on ' : 'advantage on ';
  return ({ downgrade: 'no advantage on ', upgrade: 'no disadvantage on ', override: 'neither advantage nor disadvantage on ' })[how] ?? 'no effect on ';
}

function change(c: Obj, exact: boolean): Said {
  const key = str(c.key).replace(/^system\./, '');
  const v = isObj(c.value) ? str(c.value.formula) : str(c.value);
  const whose = c.replacement === 'origin' ? "the user's " : '';
  const all = (text: string): Said => ['', '', text];
  /** "AC +2", or what it becomes when the change sets it. */
  const number = (what: string): Said =>
    (c.type ?? c.mode) === 'add' ? ['', what, plus(v, whose)] : ['', what, ` ${{ upgrade: 'at least ', downgrade: 'at most ', multiply: '× ' }[str(c.type ?? c.mode)] ?? ''}${v.includes('@') ? whose : ''}${shown(v)}`];

  const trait = /^traits\.(dr|di|dv|ci)\.value$/.exec(key);
  if (trait) {
    const gone = /^\s*-/.test(v);
    const said = gone
      ? { dr: 'no resistance to ', di: 'no immunity to ', dv: 'not vulnerable to ', ci: 'can be ' }
      : { dr: 'resistance to ', di: 'immunity to ', dv: 'vulnerable to ', ci: "can't be " };
    return [said[trait[1] as keyof typeof said], words(v.replace(/^\s*-\s*/, '')), ''];
  }
  if (/^traits\.(?:weapon|armor)Prof\.value$/.test(key)) return ['proficient with ', words(v), ''];
  if (key === 'traits.languages.value' || key === 'traits.languages.custom') return ['speaks ', upper(v), ''];
  if (key === 'traits.size') {
    if ((c.type ?? c.mode) !== 'add') return all(`size ${words(v)}`);
    const steps = Math.abs(Number(v));
    return all(`${many(String(steps), 'size')} ${Number(v) < 0 ? 'smaller' : 'larger'}`);
  }
  if (key === 'details.type.value') return all(`counts as ${/^[aeiou]/.test(v) ? 'an' : 'a'} ${words(v)}`);
  const less = /^traits\.dm\.amount\.(\w+)$/.exec(key);
  if (less) return number(`${less[1]} damage taken`);

  if (/roll\.mode$|\.mode$/.test(key)) {
    const what = rollOf(key);
    if (what) return [exact ? advantage(str(c.type ?? c.mode), Number(v)) : Number(v) < 0 ? 'disadvantage on ' : 'advantage on ', what, ''];
  }
  const trained = /^(skills|tools|abilities)\.(\w+)\.(?:value|proficient)$/.exec(key);
  if (trained && (trained[1] !== 'abilities' || key.endsWith('proficient'))) {
    const [, group, id] = trained;
    const what = group === 'skills' ? (SKILL[id] ?? words(id)) : group === 'tools' ? `${words(id)} tools` : `${ABILITY[id]} saves`;
    return [`${v === '2' ? 'expertise' : 'proficient'} ${group === 'tools' ? 'with' : 'in'} `, what, ''];
  }
  const score = /^abilities\.(\w{3})\.(value|max)$/.exec(key);
  if (score) return number(`${ABILITY[score[1]] ?? score[1]}${score[2] === 'max' ? ' maximum' : ''}`);

  const speed = /movement\.(?:speeds\.)?(walk|fly|swim|climb|burrow|jump)$/.exec(key);
  if (speed) {
    if (/^@attributes\.movement\.(?:speed|walk)$/.test(v)) return ['', `${speed[1]} speed`, ' equal to walking speed'];
    return number(`${speed[1]} speed`);
  }
  if (key === 'attributes.movement.multiplier') return all({ '0': 'speed 0', '0.5': 'speed halved', '2': 'speed doubled' }[v] ?? `speed × ${v}`);
  if (key === 'attributes.movement.bonus') return number('speed');
  if (key === 'attributes.movement.hover') return all('hovers');
  const sense = /^attributes\.senses\.ranges\.(\w+)$/.exec(key);
  if (sense) return number(words(sense[1]));
  const light = /^token\.light\.(dim|bright)$/.exec(key);
  if (light) return all(`${light[1]} light to ${shown(v)} feet`);

  if (key === 'attributes.ac.calc') return v === 'custom' ? all('') : all(`AC worked out as ${words(v)}`);
  if (/^attributes\.ac\.(?:formulas?|flat|override)$/.test(key)) return all(`AC ${shown(v)}`);
  if (key === 'attributes.ac.min') return all(`AC at least ${shown(v)}`);
  if (key === 'attributes.ac.bonus') return number('AC');
  if (key === 'attributes.hp.bonuses.level') return number('maximum hit points for each level');
  if (/^attributes\.hp\.(?:tempmax|max|bonuses\.overall)$/.test(key)) return number('maximum hit points');
  if (key === 'attributes.attunement.max') return number('items it can attune to');
  if (key === 'bonuses.spell.dc') return number('spell save DC');
  if (key === 'magicalBonus') return number('attack and damage');
  if (/bonus|check$|save$/.test(key)) {
    const what = rollOf(key);
    if (what) return number(what);
  }
  const tail = key.split('.').filter((k) => !['value', 'bonus', 'roll', 'attributes', 'traits', 'mode'].includes(k)).slice(-2);
  return all(`${words(tail.join(' '))}${v ? ` ${v.includes('@') ? whose : ''}${shown(v)}` : ''}`);
}

/** " +2", or " + the user's Charisma modifier". */
function plus(v: string, whose: string): string {
  if (!v.includes('@')) return ` ${signed(v)}`;
  const said = shown(v.replace(/^[+-]\s*/, ''));
  return said === 'by formula' ? ' by formula' : ` ${v.startsWith('-') ? '-' : '+'} ${whose}${said}`;
}

/**
 * The changes in words; those that say the same of several things are said once.
 * `exact` says what a change of advantage does by how it's applied, for
 * telling two apart.
 */
export function changesSaid(changes: Obj[], exact = false): string[] {
  const groups = new Map<string, { said: Said; whats: string[] }>();
  for (const c of changes) {
    const said = change(c, exact);
    if (!said.join('')) continue;
    const at = said[1] ? `${said[0]}|${said[2]}` : said[2];
    const group = groups.get(at) ?? { said, whats: [] };
    group.whats.push(said[1]);
    groups.set(at, group);
  }
  return [...groups.values()].map(({ said: [before, , after], whats }) => {
    let names = [...new Set(whats)];
    for (const [parts, name] of TOGETHER) if (parts.every((p) => names.includes(p))) names = [name, ...names.filter((n) => !parts.includes(n))];
    const said = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${before === "can't be " ? 'or' : 'and'} ${names.at(-1)}` : (names[0] ?? '');
    return `${before}${said}${said ? after : after.trim()}`;
  });
}

export function effect(e: Obj, exact = false): string {
  const system = obj(e.system);
  // An enchantment rewrites the item it goes on; its bonus is the part a player looks for.
  if (e.type === 'enchantment') {
    const magic = objs(system.changes ?? e.changes).find((c) => /magicalBonus$/.test(str(c.key)));
    return upper([magic ? `${signed(str(magic.value))} to attack and damage` : '', 'goes on the item you pick'].filter(Boolean).join(', '));
  }
  const does = [
    ...list(e.statuses).map((s) => upper(words(str(s)))),
    ...changesSaid(objs(system.changes ?? e.changes), exact),
  ].filter(Boolean);
  const when = e.transfer ? (e.disabled ? 'switch it on when it applies' : 'always on') : duration(obj(e.duration));
  return upper([does.join(', ') || 'a marker, nothing changes on the sheet', when].filter(Boolean).join(', '));
}

export function recovery(uses: Obj): string {
  return objs(uses.recovery)
    .map((r) => {
      const when = PERIOD[str(r.period)] ?? `on ${words(str(r.period))}`;
      if (r.type === 'formula') return `${shown(str(r.formula))} back ${when}`;
      if (r.type === 'loseAll') return `gone ${when}`;
      return `all back ${when}`;
    })
    .join(', ');
}

/** A button's own name, or what its kind is called. */
export const buttonName = (a: Obj): string => str(a.name) || BUTTON[str(a.type)] || upper(str(a.type));

const WAYS: Readonly<Record<string, string>> = { walk: 'on land', fly: 'in the air', swim: 'on water', climb: 'climbing', burrow: 'burrowing', land: 'on land', water: 'on water', air: 'in the air' };
const KINDS: Readonly<Record<string, string>> = { land: 'Land', water: 'Water', air: 'Air', space: 'Space' };

/** A vehicle's sheet: what its record has the numbers for. */
function vehicleParts(doc: Obj): PlainPart[] {
  const n = vehicleNumbers(doc);
  const ways = (v: unknown, unit: string) => Object.entries(obj(v)).map(([k, x]) => `${str(x)} ${unit} ${WAYS[k] ?? k}`).join(', ');
  const cargo = obj(n.cargo);
  const crew = list(n.actions).flatMap((x, i) => (x == null ? [] : [`${i + 1} with ${str(x)} crew`]));
  const all: [string, string][] = [
    ['Kind', KINDS[str(n.kind)] ?? ''],
    ['Armor Class', str(n.ac)],
    ['Hit points', str(n.hp)],
    ['Damage threshold', str(n.dt)],
    ['Mishap threshold', str(n.mt)],
    ['Crew', str(n.crew)],
    ['Passengers', str(n.passengers)],
    ['Cargo', cargo.value == null ? '' : `${str(cargo.value)} ${cargo.units === 'lb' ? 'pounds' : 'tons'}`],
    ['Price', str(n.price)],
    ['Speed', [ways(n.speed, 'feet'), n.hover ? 'hovers' : ''].filter(Boolean).join(', ')],
    ['Travel', ways(n.pace, 'miles an hour')],
    ['Actions a turn', crew.join(', ')],
  ];
  return all.filter(([, value]) => value).map(([label, value]) => ({ label, value }));
}

/** What a bastion facility's sheet counts. */
function facilityParts(doc: Obj): PlainPart[] {
  const n = facilityNumbers(doc);
  const all: [string, string][] = [
    ['Level', str(n.level)],
    ['Size', [upper(str(n.size)), n.enlargeable ? 'can be enlarged' : ''].filter(Boolean).join(', ')],
    ['Order', upper(str(n.order))],
    ['Hirelings', str(n.hirelings)],
    ['Defenders', n.defenders ? `Room for ${str(n.defenders)}` : ''],
    ['Creatures for trade', n.creatures ? `Room for ${str(n.creatures)}` : ''],
    ['Goods for trade', n.stock ? `Up to ${str(n.stock)} gp` : ''],
    ['Profit', n.profit ? `${str(n.profit)}%` : ''],
  ];
  return all.filter(([, value]) => value).map(([label, value]) => ({ label, value }));
}

/** "1/4" for 0.25. */
const rating = (n: number) => (n > 0 && n < 1 ? `1/${1 / n}` : String(n));

/** What the document gives a player: its charges and bonuses, each button, each effect. */
export function plainParts(doc: Obj): PlainPart[] {
  const s = obj(doc.system);
  const out: PlainPart[] = [];
  if (doc.type === 'npc') {
    const { armorClass, hitPoints, challengeRating } = creatureNumbers(doc);
    out.push({ label: 'Armor Class', value: str(armorClass) }, { label: 'Hit points', value: str(hitPoints) });
    if (challengeRating != null) out.push({ label: 'Challenge Rating', value: rating(Number(challengeRating)) });
    const feature = obj(doc.summon);
    for (const a of Object.values(obj(obj(feature.system).activities)).filter(isObj)) out.push({ label: str(feature.name), value: button(a) || 'A button that places it' });
    return out;
  }
  if (doc.type === 'vehicle') return vehicleParts(doc);
  if (doc.type === 'facility') out.push(...facilityParts(doc));
  // What its actor has, on a trap's or an object's own feature (second-read.ts `finishedDocuments`).
  const sheet = obj(doc.sheet);
  if (sheet.armorClass) out.push({ label: 'Armor Class', value: str(sheet.armorClass) });
  if (sheet.hitPoints) out.push({ label: 'Hit points', value: str(sheet.hitPoints) });
  if (s.attunement === 'required') out.push({ label: 'Attunement', value: 'Required' });
  if (s.magicalBonus) out.push({ label: 'Bonus', value: `${signed(str(s.magicalBonus))} ${doc.type === 'weapon' ? 'to attack and damage' : ''}`.trim() });
  const armor = obj(s.armor);
  if (armor.value) out.push({ label: 'Armor Class', value: obj(s.type).value === 'shield' ? signed(str(armor.value)) : str(armor.value) });
  const base = damage(obj(obj(s.damage).base));
  if (base) out.push({ label: 'Damage', value: base });
  const uses = obj(s.uses);
  if (uses.max) out.push({ label: 'Charges', value: upper([shown(str(uses.max)), recovery(uses)].filter(Boolean).join(', ')) });
  const acts = isObj(s.activities) ? Object.values(s.activities).filter(isObj) : [];
  for (const a of acts) out.push({ label: buttonName(a), value: button(a) || 'A button, no roll' });
  for (const e of objs(doc.effects)) out.push({ label: str(e.name), value: effect(e) });
  if (!acts.length) out.push({ label: 'Buttons', value: 'None' });
  return out;
}
