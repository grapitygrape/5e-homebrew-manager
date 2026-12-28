/**
 * engine/foundry/doc-values.ts: the values in a Foundry document, for
 * doc-merge.ts: when two are the same, and the two a difference shows. Those
 * are doc-units.ts's words with every field the words don't say added as it
 * is, so nothing is taken that isn't shown.
 *
 * WHAT ISN'T COMPARED
 *   At any depth: a part's own id, sort order, permissions, folder, version
 *   stamps (the exporter's in our own flag too) and other modules' flags. None
 *   of them is written over either. Text is compared as Foundry's server would
 *   tidy it (html-tidy.ts), and an id in a list only when it's a part's (a
 *   summon profile's is made from its activity's).
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { PartKind } from './doc-parts.ts';
import {
  fieldsOf,
  hasWords,
  isProse,
  shownUnit,
  valueAt,
} from './doc-units.ts';
import { sourcesIn, tidyHtml } from './html-tidy.ts';

/** Where each kind of part is kept. */
export const HELD: Record<PartKind, string> = {
  activities: 'system.activities',
  effects: 'effects',
  items: 'items',
  advancement: 'system.advancement',
  pages: 'pages',
  results: 'results',
};
export const HELD_PATHS = new Set(Object.values(HELD));

export const LEFT_OUT = new Set(['_stats', 'sort', 'ownership', 'folder']);
/** Foundry's own flags, the game system's and the bridge's. */
export const BRIDGE = 'foundry-homebrew-bridge';
export const OUR_FLAGS = new Set(['core', 'dnd5e', BRIDGE]);

// --- Comparing two -------------------------------------------------------------

/** An object's fields that are compared. `field`: the one it's in. */
export const compared = (value: Obj, field: string, ids: ReadonlySet<string>) =>
  Object.entries(value).filter(([k, v]) => {
    if (field === 'flags') return OUR_FLAGS.has(k);
    // Which version of the exporter wrote it.
    if (field === BRIDGE && k === 'exporter') return false;
    return k === '_id' ? ids.has(String(v)) : !LEFT_OUT.has(k);
  });

/** A value to compare as text: '' for none, whichever way that's written. */
export function plainValue(
  value: unknown,
  ids: ReadonlySet<string>,
  field = '',
): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string')
    return JSON.stringify(
      /<\/?[a-z][^>]*>/i.test(value) ? tidyHtml(value) : value,
    );
  if (Array.isArray(value))
    return `[${value.map((v) => plainValue(v, ids)).join()}]`;
  if (!isObj(value)) return String(value);
  const said = compared(value, field, ids)
    .map(([k, v]) => [k, plainValue(v, ids, k)])
    .filter(([, v]) => v)
    .map(([k, v]) => `${JSON.stringify(k)}:${v}`);
  return said.length ? `{${said.sort().join()}}` : '';
}

export const same = (
  a: unknown,
  b: unknown,
  ids: ReadonlySet<string>,
): boolean => plainValue(a, ids) === plainValue(b, ids);

export function putAt(into: Obj, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at = into;
  for (const key of keys) {
    const next = at[key];
    if (next && typeof next === 'object') at = next as Obj;
    else if (value === undefined) return;
    else at = at[key] = {};
  }
  if (value === undefined) delete at[last];
  else at[last] = structuredClone(value);
}

// --- Shown ---------------------------------------------------------------------

/** What's inside a value that has fields of its own, by the step to it. */
const inside = (value: unknown, ids: ReadonlySet<string>): string[] => {
  if (isObj(value)) return compared(value, '', ids).map(([k]) => k);
  // A list of plain values is one value.
  return Array.isArray(value) && value.some((v) => v && typeof v === 'object')
    ? Object.keys(value)
    : [];
};

/** Every field at or under `path` that differs, into lists too. */
export function differing(
  a: Obj,
  b: Obj,
  path: string,
  ids: ReadonlySet<string>,
): string[] {
  const [x, y] = [valueAt(a, path), valueAt(b, path)];
  if (same(x, y, ids)) return [];
  const steps = new Set([...inside(x, ids), ...inside(y, ids)]);
  const mixed = [x, y].some((v) => isPlain(v) && !inside(v, ids).length);
  if (!steps.size || mixed) return [path];
  return [...steps].flatMap((k) => differing(a, b, `${path}.${k}`, ids));
}
/** A value with nothing inside, rather than none. */
const isPlain = (v: unknown): boolean =>
  v !== null && v !== undefined && v !== '' && typeof v !== 'object';

/** `at` with one field set, into lists too; undefined takes an entry out. */
function withValue(at: Obj, path: string, value: unknown): Obj {
  const out = structuredClone(at);
  const cut = path.lastIndexOf('.');
  const list = cut < 0 ? undefined : valueAt(out, path.slice(0, cut));
  if (value === undefined && Array.isArray(list))
    list.splice(Number(path.slice(cut + 1)), 1);
  else putAt(out, path, value);
  return out;
}

/**
 * A default that a new entry starts with and that says nothing: a roll's mode
 * of 0, an empty list of dice modifiers, or a damage's scaling step while its
 * scaling is off. Where both sides
 * have the entry, a scaling step is listed like any other.
 */
function saysNothing(a: Obj, b: Obj, path: string): boolean {
  if (path.endsWith('.roll.mode')) {
    const [x, y] = [a, b].map((at) => valueAt(at, path) ?? '');
    return (x === '' && y === 0) || (x === 0 && y === '');
  }
  // A dice column's empty list of modifiers.
  if (path.endsWith('.modifiers'))
    return [a, b].every((at) => !String(valueAt(at, path) ?? ''));
  const damage = /^(.*)\.scaling\.number$/.exec(path)?.[1];
  if (!damage) return false;
  const [x, y] = [a, b].map((at) => valueAt(at, damage));
  const added = x ?? y;
  return (
    (x === undefined || y === undefined) &&
    valueAt(added, 'scaling.number') === 1 &&
    !valueAt(added, 'scaling.mode')
  );
}

/**
 * The fields that differ at or under `path` and that a unit's words don't say.
 * One is said when the words of each side that has it would change with it.
 * What holds it is looked at first: an entry the words skip is skipped whole,
 * whatever else they'd make of its fields one by one.
 */
function unsaidIn(
  foundry: Obj,
  file: Obj,
  path: string,
  words: (at: Obj) => string,
  ids: ReadonlySet<string>,
): string[] {
  const leaves = differing(foundry, file, path, ids).filter(
    (leaf) => !saysNothing(foundry, file, leaf),
  );
  if (!leaves.length) return [];
  const isNone = (v: unknown) => ['', '[]'].includes(plainValue(v, ids));
  const sides = [
    [foundry, valueAt(file, path)],
    [file, valueAt(foundry, path)],
  ] as const;
  const having = sides.filter(([at]) => !isNone(valueAt(at, path)));
  const said = ([at, other]: (typeof sides)[number]): boolean => {
    const own = valueAt(at, path);
    // With nothing to swap it for, taking it away tells, or making a number
    // another. Not so for a recovery's type: "all back" is said of one that has
    // none too.
    const recovery = /\brecovery\.\d+\.type$/.test(path);
    const others = !isNone(other)
      ? [other]
      : [
          undefined,
          ...(typeof own === 'boolean' ? [!own] : []),
          ...(recovery ? ['loseAll'] : []),
          // The words may leave out a 0 and still say a 1.
          ...(/^[1-9]\d*$/.test(String(own)) ? [String(Number(own) + 1)] : []),
        ];
    return others.some((v) => words(withValue(at, path, v)) !== words(at));
  };
  if (!having.length || !having.every(said)) return leaves;
  if (leaves.length === 1 && leaves[0] === path) return [];
  const steps = new Set(
    sides.flatMap(([at]) => inside(valueAt(at, path), ids)),
  );
  return [...steps].flatMap((k) =>
    unsaidIn(foundry, file, `${path}.${k}`, words, ids),
  );
}

/** `data` without its parts, which no unit's words need. */
export function withoutParts(data: Obj): Obj {
  const out = { ...data };
  if (isObj(data.system)) out.system = { ...data.system };
  for (const path of HELD_PATHS) putAt(out, path, undefined);
  return out;
}

/**
 * A unit's two values. A field its words don't say is added as it is, and so
 * is every one when they'd read the same: nothing is taken that isn't said.
 */
export function valuesOf(
  foundry: Obj,
  file: Obj,
  key: string,
  paths: string[],
  ids: ReadonlySet<string>,
  holdsParts: boolean,
): { foundry: string | null; file: string | null } {
  const words = (at: Obj) => shownUnit(at, key, []);
  // An activity's `effects` are the ones it applies, not parts of its own.
  const [theirs, ours] = holdsParts
    ? [foundry, file].map(withoutParts)
    : [foundry, file];
  const alike = words(theirs) === words(ours);
  let value: (at: Obj) => string;
  if (!hasWords(key) || (alike && isProse(key)))
    value = (at) => fieldsOf(at, paths, true);
  else if (isProse(key)) {
    // Its text leaves out where an image or a link goes.
    const [path] = paths;
    const sources = (at: Obj) =>
      sourcesIn(String(valueAt(at, path) ?? '')).join(', ');
    const moved = sources(theirs) !== sources(ours);
    value = (at) =>
      moved
        ? `${words(at)}\nImages and links: ${sources(at) || 'none'}`
        : words(at);
  } else {
    const unsaid = paths.flatMap((path) =>
      alike
        ? differing(theirs, ours, path, ids)
        : unsaidIn(theirs, ours, path, words, ids),
    );
    value = (at) =>
      [words(at), fieldsOf(at, unsaid, false)].filter(Boolean).join('; ');
  }
  return { foundry: value(foundry) || null, file: value(file) || null };
}
