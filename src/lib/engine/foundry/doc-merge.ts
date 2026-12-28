/**
 * engine/foundry/doc-merge.ts: what differs between this file's version of a
 * document and Foundry's, who changed it, and a document with only the picked
 * differences taken. The file is compared with what was last sent and Foundry
 * with what it stored then, never one with the other, as a write changes a
 * little itself. A difference is one thing a person would name (doc-units.ts).
 *
 * WHAT ISN'T COMPARED
 *   At any depth: a part's own id, sort order, permissions, folder, version
 *   stamps and other modules' flags. None of them is written over either. Text
 *   is compared as Foundry's server would tidy it, and an id in a list only
 *   when it's a part's (a summon profile's is made from its activity's).
 *
 * `compareDoc` sees one document. When a part's id changed, a link to it from
 * another document is a difference in that other one, listed like any other.
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { alignTo, partsIn, type DocPart, type PartKind } from './doc-parts.ts';
import {
  decoded,
  fieldsOf,
  hasWords,
  isProse,
  partName,
  shownPart,
  shownUnit,
  unitOf,
  valueAt,
} from './doc-units.ts';

export type Pick = 'foundry' | 'file';

/**
 * One document, all in the form Foundry stores. null: isn't there. A send
 * keeps `sent` as it went to the bridge, before Foundry's form, so `sent`,
 * `stored` and `file` all go through `packRead` together and its `forms` are
 * what's passed here. That also looks up a creature's gear as it is now and
 * brings an older copy to the running dnd5e. `foundry` is `packRead`'s
 * `stored`. `stored` is null for a send that couldn't read it back.
 */
export interface Versions {
  sent: Obj | null;
  stored: Obj | null;
  file: Obj | null;
  foundry: Obj | null;
}

export interface Difference {
  /** Document, part and unit: the same on a second comparison. */
  id: string;
  /** `docKey`. */
  doc: string;
  /** Outermost first; [] for the document's own. */
  part: { kind: PartKind; id: string }[];
  heading: string;
  what: string;
  under: 'file' | 'foundry' | 'both' | 'unknown';
  /** Picked at first. */
  pick: Pick | null;
  /** Within the part; [] when the whole part or document is what differs. */
  paths: string[];
  /** null: isn't there. */
  foundry: string | null;
  file: string | null;
  /** Long text, shown as the differing part. */
  prose: boolean;
}

/** Where each kind of part is kept. */
const HELD: Record<PartKind, string> = {
  activities: 'system.activities',
  effects: 'effects',
  items: 'items',
  advancement: 'system.advancement',
  pages: 'pages',
  results: 'results',
};
const HELD_PATHS = new Set(Object.values(HELD));

const LEFT_OUT = new Set(['_stats', 'sort', 'ownership', 'folder']);
/** Foundry's own flags, the game system's and the bridge's. */
const OUR_FLAGS = new Set(['core', 'dnd5e', 'foundry-homebrew-bridge']);

// --- Text ----------------------------------------------------------------------

const VOID =
  /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const BLOCK =
  /^(address|article|aside|blockquote|details|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|main|menu|nav|ol|p|pre|section|table|ul)$/;
/** An open tag that the next one ends, and the tags it doesn't look past. */
const ENDS: [next: RegExp, ends: RegExp, within: RegExp][] = [
  [BLOCK, /^p$/, /^(table|t[dh]|button|caption|object)$/],
  [/^li$/, /^li$/, /^[ou]l$/],
  [/^d[dt]$/, /^d[dt]$/, /^dl$/],
  [/^tr$/, /^tr$/, /^table$/],
  [/^t[dh]$/, /^t[dh]$/, /^t(able|r)$/],
];
const TAG =
  /<!--[^]*?-->|<(script|style)\b[^]*?(?:<\/\1\s*>|$)|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
const ATTRIBUTE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;

const escaped = (text: string): string =>
  decoded(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * HTML as Foundry's server would keep it, near enough to tell an edit from its
 * tidying: characters for their codes, tags closed, no scripts. The id of a
 * secret section is made from its holder's, so it says nothing.
 */
function tidied(html: string): string {
  let out = '';
  const open: string[] = [];
  const closeTo = (depth: number) => {
    while (open.length > depth) out += `</${open.pop()}>`;
  };
  for (const [token, dropped, end, tag, rest] of html.matchAll(TAG)) {
    if (dropped || token.startsWith('<!--')) continue;
    if (!tag) {
      out += escaped(token);
      continue;
    }
    const name = tag.toLowerCase();
    // A table's rows get one when they have none.
    if (name === 'tbody') continue;
    if (end) {
      const at = open.lastIndexOf(name);
      if (at >= 0) closeTo(at);
      else if (name === 'p') out += '<p></p>';
      continue;
    }
    for (const [next, ends, within] of ENDS) {
      if (!next.test(name)) continue;
      const at = open.findLastIndex((t) => ends.test(t) || within.test(t));
      if (at >= 0 && ends.test(open[at])) closeTo(at);
    }
    out += `<${name}`;
    for (const [, key, a, b, c] of rest.matchAll(ATTRIBUTE)) {
      const value = a ?? b ?? c;
      if (/^on/i.test(key) || !value) continue;
      const secret = key === 'id' && /^secret-\w{16}$/.test(value);
      out += ` ${key.toLowerCase()}="${secret ? 'secret' : escaped(value)}"`;
    }
    out += '>';
    if (!VOID.test(name)) open.push(name);
  }
  closeTo(0);
  return out;
}

// --- Values --------------------------------------------------------------------

/** The ids of every part of these documents, and of their items. */
function partIds(docs: (Obj | null | undefined)[]): Set<string> {
  const ids = new Set<string>();
  const add = (doc: Obj): void => {
    for (const p of partsIn(doc)) {
      ids.add(p.id);
      if (p.kind === 'items') add(p.data);
    }
  };
  for (const doc of docs) if (doc) add(doc);
  return ids;
}

/** An object's fields that are compared. `field`: the one it's in. */
const compared = (value: Obj, field: string, ids: ReadonlySet<string>) =>
  Object.entries(value).filter(([k, v]) => {
    if (field === 'flags') return OUR_FLAGS.has(k);
    return k === '_id' ? ids.has(String(v)) : !LEFT_OUT.has(k);
  });

/** A value to compare as text: '' for none, whichever way that's written. */
function plainValue(
  value: unknown,
  ids: ReadonlySet<string>,
  field = '',
): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string')
    return JSON.stringify(
      /<\/?[a-z][^>]*>/i.test(value) ? tidied(value) : value,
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

const same = (a: unknown, b: unknown, ids: ReadonlySet<string>): boolean =>
  plainValue(a, ids) === plainValue(b, ids);

/**
 * The paths of the values in a part, lists whole and its own parts left out.
 * An object with a dot in a key is one value, as no path leads into it.
 */
function pathsIn(
  data: Obj,
  holdsParts: boolean,
  ids: ReadonlySet<string>,
): string[] {
  const walk = (value: unknown, path: string, field: string): string[] => {
    if (holdsParts && HELD_PATHS.has(path)) return [];
    const dotted = (v: Obj) => Object.keys(v).some((k) => k.includes('.'));
    if (!isObj(value) || (field !== 'flags' && dotted(value)))
      return plainValue(value, ids, field) ? [path] : [];
    return compared(value, field, ids)
      .filter(([k]) => path || k !== '_id')
      .flatMap(([k, v]) => walk(v, path ? `${path}.${k}` : k, k));
  };
  return walk(data, '', '');
}

function putAt(into: Obj, path: string, value: unknown): void {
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

/** `into`'s field made `from`'s. */
function takePath(into: Obj, from: Obj, path: string): void {
  putAt(into, path, valueAt(from, path));
  // What it was in may be null there, which Foundry doesn't take for an empty one.
  let up = path;
  while (up.includes('.')) {
    up = up.slice(0, up.lastIndexOf('.'));
    const left = valueAt(into, up);
    if (!isObj(left) || Object.keys(left).length) return;
    if (valueAt(from, up) !== null) return;
    putAt(into, up, null);
  }
}

// --- Comparing -----------------------------------------------------------------

/** A part in each version; undefined: isn't there. */
type At = { [K in keyof Versions]?: Obj };
/** Foundry's first: a part goes by the name it has there. */
const VERSIONS = ['foundry', 'file', 'sent', 'stored'] as const;

const holdsParts = (kind: PartKind | null): boolean =>
  kind === null || kind === 'items';

/** An item copied from a compendium's; `packRead` found that one. */
const isGear = (item: Obj | undefined): boolean =>
  !!valueAt(item, '_stats.compendiumSource');

/** The parts in these versions of what holds them, by kind and id. */
function partsOf(at: At): Map<string, { part: DocPart; at: At }> {
  const parts = new Map<string, { part: DocPart; at: At }>();
  for (const version of VERSIONS) {
    const doc = at[version];
    for (const part of doc ? partsIn(doc) : []) {
      const key = `${part.kind}:${part.id}`;
      const found = parts.get(key) ?? { part, at: {} };
      found.at[version] = part.data;
      parts.set(key, found);
    }
  }
  return parts;
}

/** Whether two versions of a part, or of a document, hold the same. */
function alike(
  a: Obj | undefined,
  b: Obj | undefined,
  kind: PartKind | null,
  ids: ReadonlySet<string>,
): boolean {
  if (!a || !b) return a === b;
  const holds = holdsParts(kind);
  const own = [a, b]
    .flatMap((d) => pathsIn(d, holds, ids))
    .every((path) => same(valueAt(a, path), valueAt(b, path), ids));
  if (!own || !holds) return own;
  return [...partsOf({ sent: a, stored: b }).values()].every(({ part, at }) =>
    alike(at.sent, at.stored, part.kind, ids),
  );
}

/** Where two values differ, looking into lists that are as long as each other. */
function differing(
  a: Obj,
  b: Obj,
  path: string,
  ids: ReadonlySet<string>,
): string[] {
  const [x, y] = [valueAt(a, path), valueAt(b, path)];
  if (same(x, y, ids)) return [];
  const lists = Array.isArray(x) && Array.isArray(y) && x.length === y.length;
  if (!lists && !(isObj(x) && isObj(y))) return [path];
  const keys = new Set(
    [x, y].flatMap((v) =>
      isObj(v) ? compared(v, '', ids).map(([k]) => k) : Object.keys(v),
    ),
  );
  return [...keys].flatMap((k) => differing(a, b, `${path}.${k}`, ids));
}

/**
 * A unit's two values. A field that its words read the same without is added
 * as it is: nothing may be taken that isn't said.
 */
function valuesOf(
  foundry: Obj,
  file: Obj,
  key: string,
  paths: string[],
  ids: ReadonlySet<string>,
): { foundry: string | null; file: string | null } {
  const fields = hasWords(key)
    ? paths.flatMap((path) => differing(foundry, file, path, ids))
    : paths;
  const words = (at: Obj) => shownUnit(at, key, []);
  const changesWords = (at: Obj, other: Obj, path: string) => {
    const swapped = structuredClone(at);
    takePath(swapped, other, path);
    return words(swapped) !== words(at);
  };
  const unsaid = fields.filter(
    (p) =>
      !hasWords(key) ||
      (!changesWords(foundry, file, p) && !changesWords(file, foundry, p)),
  );
  const value = (at: Obj) =>
    unsaid.length === fields.length
      ? fieldsOf(at, unsaid, !hasWords(key) || isProse(key))
      : [words(at), fieldsOf(at, unsaid, false)].filter(Boolean).join('; ');
  return { foundry: value(foundry) || null, file: value(file) || null };
}

/** A new document that's a feature of something. */
const isFeature = (doc: Obj): boolean =>
  doc.type === 'feat' && valueAt(doc, 'system.type.value') !== 'feat';

/** What a part or a document is called: `full` with every step to it. */
interface Names {
  short: string;
  full: string;
}

/**
 * What differs in a document, and `file` with Foundry's ids, which is what
 * `takeUnits` takes from. `name` heads the differences.
 */
export function compareDoc(
  doc: string,
  name: string,
  v: Versions,
): { differences: Difference[]; file: Obj | null } {
  const { foundry } = v;
  const byId = (d: Obj | null) =>
    (d && foundry ? alignTo(d, foundry, 'id') : d) ?? undefined;
  const sent = byId(v.sent);
  const known = sent !== undefined;
  const stored = known ? (byId(v.stored) ?? sent) : undefined;
  let file = v.file;
  if (file && sent) file = alignTo(file, sent, 'name');
  if (file && foundry) file = alignTo(file, foundry, 'name', sent);

  const ids = partIds([sent, stored, file, foundry]);
  const found: { difference: Difference; full: string }[] = [];

  function add(
    part: Difference['part'],
    key: string,
    names: Names,
    rest: Omit<Difference, 'id' | 'doc' | 'part' | 'heading'>,
  ): void {
    const steps = part.map((p) => `${p.kind}:${p.id}`);
    const id = [doc, ...steps, key].join('|');
    found.push({
      difference: { id, doc, part, heading: names.short, ...rest },
      full: names.full,
    });
  }

  /** What both sides have, unit by unit. */
  function units(
    at: At,
    ours: Obj,
    theirs: Obj,
    part: Difference['part'],
    names: Names,
    docType: string,
  ): void {
    const kind = part.at(-1)?.kind ?? null;
    const byKey = new Map<
      string,
      { label: string; paths: string[]; byFile: boolean; byFoundry: boolean }
    >();
    const all = [theirs, ours].flatMap((d) =>
      pathsIn(d, holdsParts(kind), ids),
    );
    for (const path of new Set(all)) {
      const [f, w, s, k] = [ours, theirs, at.sent, at.stored].map((d) =>
        valueAt(d, path),
      );
      if (same(f, w, ids)) continue;
      const byFile = !same(f, s, ids);
      const byFoundry = !same(w, k, ids);
      // Neither: it's only how Foundry stores it.
      if (known && !byFile && !byFoundry) continue;
      const { key, label } = unitOf(docType, kind, path);
      const unit = byKey.get(key) ?? {
        label,
        paths: [],
        byFile: false,
        byFoundry: false,
      };
      unit.paths.push(path);
      unit.byFile ||= byFile;
      unit.byFoundry ||= byFoundry;
      byKey.set(key, unit);
    }
    for (const [key, { label, paths, byFile, byFoundry }] of byKey) {
      const under = byFile && byFoundry ? 'both' : byFile ? 'file' : 'foundry';
      add(part, key, names, {
        what: label,
        under: known ? under : 'unknown',
        pick: !known ? null : under === 'file' ? 'file' : 'foundry',
        paths,
        ...valuesOf(theirs, ours, key, paths, ids),
        prose: isProse(key),
      });
    }
  }

  /** What only one side has. */
  function whole(at: At, part: Difference['part'], heading: string): void {
    const kind = part.at(-1)?.kind ?? null;
    const list = (
      what: string,
      under: Difference['under'],
      pick: Pick | null,
    ): void =>
      add(
        part,
        '',
        { short: heading, full: heading },
        {
          what,
          under,
          pick,
          paths: [],
          foundry: at.foundry ? shownPart(kind, at.foundry) : null,
          file: at.file ? shownPart(kind, at.file) : null,
          prose: false,
        },
      );

    // A document that's only on one side needs no copy to tell.
    if (!known && part.length) {
      if (at.file) list('Not in Foundry', 'unknown', null);
      else if (at.foundry) list('Not in this file', 'unknown', null);
    } else if (at.file) {
      const changed = !alike(at.file, at.sent, kind, ids);
      if (at.stored)
        list('Removed in Foundry', changed ? 'both' : 'foundry', 'foundry');
      // Unchanged: it was sent, and Foundry didn't keep it.
      else if (changed)
        list(isFeature(at.file) ? 'New feature' : 'New', 'file', 'file');
    } else if (at.foundry && at.sent) {
      // Without a last-sent one it was added in Foundry, and stays.
      const edited = !alike(at.foundry, at.stored, kind, ids);
      list(
        'Not in this file any more',
        edited ? 'both' : 'file',
        // A document isn't deleted unless someone picks that.
        edited || !part.length ? 'foundry' : 'file',
      );
    }
  }

  /** `docType`: that of the document, or of the item on a creature, it's in. */
  function walk(
    at: At,
    part: Difference['part'],
    names: Names,
    docType: string,
  ): void {
    if (!at.file || !at.foundry) return whole(at, part, names.full);
    units(at, at.file, at.foundry, part, names, docType);
    if (!holdsParts(part.at(-1)?.kind ?? null)) return;
    const parts = [...partsOf(at).values()];
    const buttons = parts.filter(
      ({ part: p, at: held }) =>
        p.kind === 'activities' && (held.file || held.foundry),
    );
    for (const { part: p, at: held } of parts) {
      // `packRead` looks gear up anew for `sent` and `file` alike, so what's
      // newer in its compendium shows only beside what was stored.
      const gear = p.kind === 'items' && isGear(held.file);
      const full = `${names.full} › ${partName(p)}`;
      const lone = p.kind === 'activities' && buttons.length === 1;
      walk(
        gear ? { ...held, sent: held.stored } : held,
        [...part, { kind: p.kind, id: p.id }],
        { short: lone ? names.short : full, full },
        p.kind === 'items' ? p.type : docType,
      );
    }
  }

  walk(
    { sent, stored, file: file ?? undefined, foundry: foundry ?? undefined },
    [],
    { short: name, full: name },
    String((foundry ?? file)?.type ?? ''),
  );

  // Two that would read the same get the longer heading.
  const reads = (d: Difference) => JSON.stringify([d.heading, d.what]);
  const times = new Map<string, number>();
  for (const { difference: d } of found)
    times.set(reads(d), (times.get(reads(d)) ?? 0) + 1);
  const differences = found.map(({ difference: d, full }) =>
    times.get(reads(d)) === 1 ? d : { ...d, heading: full },
  );
  return { differences, file };
}

// --- Taking what's picked ------------------------------------------------------

const partWith = (doc: Obj | undefined, at: Difference['part'][number]) =>
  doc && partsIn(doc).find((p) => p.kind === at.kind && p.id === at.id)?.data;

const partAt = (doc: Obj, part: Difference['part']): Obj | undefined =>
  part.reduce<Obj | undefined>(partWith, doc);

/** The part in `into` made `from`'s, added or removed. Both are what holds it. */
function takePart(
  into: Obj,
  from: Obj,
  part: Difference['part'][number],
): void {
  const path = HELD[part.kind];
  const mine = partWith(into, part);
  const theirs = structuredClone(partWith(from, part));
  const held =
    valueAt(into, path) ?? (Array.isArray(valueAt(from, path)) ? [] : {});
  if (Array.isArray(held)) {
    const kept = held.flatMap((p) => (p === mine ? (theirs ?? []) : [p]));
    putAt(into, path, mine || !theirs ? kept : [...held, theirs]);
  } else if (isObj(held)) {
    const { [part.id]: _, ...others } = held;
    putAt(into, path, theirs ? { ...held, [part.id]: theirs } : others);
  }
}

/**
 * `into` with those differences as `from` has them. Both with the ids
 * `compareDoc` gives: Foundry's own document, and the `file` it returns. A
 * whole document that's new or gone is for whoever writes it.
 */
export function takeUnits(
  into: Obj,
  from: Obj,
  differences: Difference[],
): Obj {
  const out = structuredClone(into);
  for (const { part, paths } of differences) {
    if (!paths.length) {
      const [mine, theirs] = [out, from].map((d) =>
        partAt(d, part.slice(0, -1)),
      );
      const last = part.at(-1);
      if (mine && theirs && last) takePart(mine, theirs, last);
      continue;
    }
    const [mine, theirs] = [out, from].map((d) => partAt(d, part));
    if (mine && theirs) for (const path of paths) takePath(mine, theirs, path);
  }
  return out;
}
