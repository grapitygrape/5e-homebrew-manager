/**
 * engine/foundry/doc-units.ts: which fields of a Foundry document are one
 * thing a person would name ("Damage", "Range"), and its value in the words
 * of intake/plain.ts. A field with no rule here is named by its path and shown
 * as it is, so nothing goes unsaid. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  button,
  buttonName,
  changesSaid,
  damage,
  effect,
  many,
  obj,
  objs,
  reach,
  recovery,
  shown,
  str,
  timing,
  upper,
  words,
} from '../intake/plain.ts';
import type { DocPart, PartKind } from './doc-parts.ts';
import { decoded } from './html-tidy.ts';

type Rule = [fields: RegExp, key: string, label: string];

const ANY: Rule[] = [
  [/^name$/, 'name', 'Name'],
  [/^img$/, 'img', 'Icon'],
];
/** A document's own fields; an item on a creature is one. */
const DOCUMENT: Rule[] = [
  ...ANY,
  [/^system\.description\.value$/, 'description', 'Description'],
  [/^system\.damage\b/, 'damage', 'Damage'],
  [/^system\.magicalBonus$/, 'bonus', 'Bonus'],
  [/^system\.armor\b/, 'armor', 'Armor Class'],
  [/^system\.range\b/, 'range', 'Range'],
  [/^system\.target\.template\b/, 'area', 'Area'],
  [/^system\.target\.affects\b/, 'targets', 'Targets'],
  [/^system\.activation\b/, 'activation', 'Activation'],
  [/^system\.duration\b/, 'duration', 'Duration'],
  [/^system\.uses\b/, 'uses', 'Charges'],
  [/^system\.attunement$/, 'attunement', 'Attunement'],
  [/^system\.price\b/, 'price', 'Price'],
  [/^system\.weight\b/, 'weight', 'Weight'],
  [/^system\.properties$/, 'properties', 'Properties'],
  [/^system\.(prerequisites|requirements)\b/, 'prerequisites', 'Prerequisites'],
  [/^system\.level$/, 'level', 'Level'],
];
const ACTIVITY: Rule[] = [
  ...ANY,
  [/^description\.value$/, 'description', 'Description'],
  [/^damage\b/, 'damage', 'Damage'],
  [/^healing\b/, 'healing', 'Healing'],
  [/^attack\b/, 'attack', 'Attack'],
  [/^save\b/, 'save', 'Save'],
  [/^check\b/, 'check', 'Check'],
  [/^range\b/, 'range', 'Range'],
  [/^target\.template\b/, 'area', 'Area'],
  [/^target\.affects\b/, 'targets', 'Targets'],
  [/^activation\b/, 'activation', 'Activation'],
  [/^duration\b/, 'duration', 'Duration'],
  [/^uses\b/, 'uses', 'Uses'],
  [/^consumption\b/, 'cost', 'Cost'],
];
const EFFECT: Rule[] = [
  ...ANY,
  [/^description$/, 'description', 'Description'],
  [/^(system\.)?changes$/, 'changes', 'Changes'],
  [/^statuses$/, 'statuses', 'Conditions'],
  [/^duration\b/, 'duration', 'Duration'],
  [/^(transfer|disabled)$/, 'on', "When it's on"],
];
const RULES: Partial<Record<PartKind, Rule[]>> = {
  items: DOCUMENT,
  activities: ACTIVITY,
  effects: EFFECT,
  advancement: ANY,
  pages: ANY,
  results: ANY,
};

/** A unit that's long text. */
export const isProse = (key: string): boolean => key === 'description';

/**
 * What a field belongs to. `docType` is the document's type, or that of the
 * item on a creature that holds it; `kind` the part it's in, null for the
 * document's own. No rule: key and label are the path.
 */
export function unitOf(
  docType: string,
  kind: PartKind | null,
  path: string,
): { key: string; label: string } {
  const rules = (kind && RULES[kind]) ?? DOCUMENT;
  const [, key, label] = rules.find(([fields]) => fields.test(path)) ?? [
    0,
    path,
    path,
  ];
  // A feature has uses, a thing has charges.
  const feature = docType === 'feat' && label === 'Charges';
  return { key, label: feature ? 'Uses' : label };
}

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

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const joined = (said: unknown[], by = ', '): string =>
  said.filter(Boolean).join(by);
/** "10 gp". */
const amount = (v: Obj, unit: unknown): string =>
  str(v.value) && joined([str(v.value), str(unit)], ' ');

function range(r: Obj): string {
  const far = joined([str(r.value), str(r.long)], '/');
  if (!far) return NO_NUMBER[str(r.units)] ?? '';
  const feet = !r.units || r.units === 'ft';
  return feet ? reach({ range: { value: far } }) : `${far} ${str(r.units)}`;
}

function targets(t: Obj): string {
  const type = words(str(t.type));
  const n = str(t.count);
  if (!n || !type) return upper(n || type);
  return n === '1' ? `1 ${type}` : many(n, type).replace(/ys$/, 'ies');
}

function damages(f: Obj): string {
  const held = obj(f.damage);
  if (!held.base && !held.versatile) return button({ damage: held });
  const two = damage(obj(held.versatile));
  return joined([damage(obj(held.base)), two && `${two} in two hands`]);
}

/** HTML as the text it reads as, a line for each block. */
function textOf(html: string): string {
  const text = html
    .replace(/<br[^>]*>|<\/(?:p|li|tr|h\d|div|section|blockquote)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decoded(text)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
}

/**
 * The words for each unit that has them, from the fields that hold it. An
 * activity's go through `button`, given that field alone.
 */
const SAID: Record<string, (fields: Obj) => string> = {
  description: ({ description: d }) => textOf(str(isObj(d) ? d.value : d)),
  damage: damages,
  healing: (f) =>
    f.healing ? button({ type: 'heal', healing: f.healing }) : '',
  attack: (f) => (f.attack ? button({ type: 'attack', attack: f.attack }) : ''),
  save: (f) => (f.save ? button({ type: 'save', save: f.save }) : ''),
  check: (f) => (f.check ? button({ type: 'check', check: f.check }) : ''),
  range: (f) => range(obj(f.range)),
  area: (f) => reach({ target: f.target }),
  targets: (f) => targets(obj(obj(f.target).affects)),
  activation: timing,
  duration: (f) =>
    button({ duration: f.duration }) ||
    (NO_NUMBER[str(obj(f.duration).units)] ?? ''),
  uses: (f) => {
    const max = str(obj(f.uses).max);
    return max && upper(joined([shown(max), recovery(obj(f.uses))]));
  },
  cost: (f) => button({ consumption: f.consumption }),
  bonus: (f) => str(f.magicalBonus).replace(/^(?=\d)/, '+'),
  armor: (f) => str(obj(f.armor).value),
  attunement: (f) => upper(str(f.attunement)),
  price: (f) => amount(obj(f.price), obj(f.price).denomination),
  weight: (f) => amount(obj(f.weight), obj(f.weight).units),
  properties: (f) =>
    joined(
      list(f.properties).map((p) => PROPERTY[str(p)] ?? upper(words(str(p)))),
    ),
  prerequisites: (f) => {
    const level = str(obj(f.prerequisites).level);
    return joined([str(f.requirements), level && `level ${level}`]);
  },
  changes: (f) => upper(changesSaid(objs(f.changes)).join(', ')),
  statuses: (f) => joined(list(f.statuses).map((s) => upper(words(str(s))))),
  on: (f) => {
    if (!f.transfer) return 'When something applies it';
    return f.disabled ? 'Switch it on when it applies' : 'Always on';
  },
};

/** A unit in words; '' when it has none, or no value. */
function wordsOf(at: Obj, key: string): string {
  return hasWords(key) ? SAID[key]({ ...at, ...obj(at.system) }) : '';
}

/** What's at a path; a step into a list is its place. */
export function valueAt(at: unknown, path: string): unknown {
  let value = at;
  for (const key of path.split('.'))
    value =
      value && typeof value === 'object' ? (value as Obj)[key] : undefined;
  return value;
}

/** The fields themselves; '' when none has a value. `bare`: a lone one without its path. */
export function fieldsOf(at: Obj, paths: string[], bare: boolean): string {
  const said = paths.map((path) => {
    const v = valueAt(at, path);
    if (Array.isArray(v) && !v.length) return 'none';
    const plain =
      Array.isArray(v) && !v.some((x) => x && typeof x === 'object');
    if (plain) return v.join(', ');
    return v && typeof v === 'object' ? JSON.stringify(v) : str(v);
  });
  if (!said.some(Boolean)) return '';
  if (bare && said.length === 1) return said[0];
  return paths.map((p, i) => `${p}: ${said[i] || 'none'}`).join('; ');
}

/** Whether a unit is said in words; one without is a single field, or a path. */
export const hasWords = (key: string): boolean => Object.hasOwn(SAID, key);

/** What a part is, beside another kind by the same name. */
const KIND: Record<PartKind, string> = {
  activities: 'activity',
  effects: 'effect',
  items: 'item',
  advancement: 'advancement',
  pages: 'page',
  results: 'result',
};

/**
 * What each of these parts, all of one holder, is called in a heading: its
 * name, with a number where others of its kind have it too, and what it is
 * where one of another kind does.
 */
export function partNames(parts: DocPart[]): Map<DocPart, string> {
  return new Map(
    parts.map((p) => {
      const named = parts.filter((o) => partName(o) === partName(p));
      const twins = named.filter((o) => o.kind === p.kind);
      const number = twins.length > 1 ? ` ${twins.indexOf(p) + 1}` : '';
      const kind = named.length > twins.length ? ` (${KIND[p.kind]})` : '';
      return [p, `${partName(p)}${number}${kind}`];
    }),
  );
}

/** A unit's value: in `plainParts`' words, else the fields in `paths` as they are. */
export function shownUnit(at: Obj, key: string, paths: string[]): string {
  return (
    wordsOf(at, key) || fieldsOf(at, paths, !hasWords(key) || isProse(key))
  );
}

/** A whole part, for one that's only on one side. */
export function shownPart(kind: PartKind | null, data: Obj): string {
  if (kind === 'activities') return button(data) || 'A button, no roll';
  if (kind === 'effects') return effect(data);
  return str(data.name) || str(data.title) || upper(words(str(data.type)));
}

/** What a part is called. */
const partName = (p: DocPart): string =>
  p.kind === 'activities'
    ? buttonName(p.data)
    : textOf(p.name) || upper(words(p.type));
