/**
 * engine/foundry/doc-merge.ts: what differs between this file's version of a
 * document and Foundry's, who changed it, and a document with only the picked
 * differences taken. The file is compared with what was last sent and Foundry
 * with what it stored then, never one with the other, as a write changes a
 * little itself. A difference is one thing a person would name (doc-units.ts);
 * doc-values.ts says what isn't compared, and works out the values shown.
 *
 * WHOSE A PART IS
 *   Foundry never changes a part's id, so once something was sent, only the id
 *   says which of Foundry's parts is which, whatever it's called. One that
 *   wasn't sent is a GM's own: it isn't listed, and nothing of the file's is
 *   taken for it. The file's by the same name is new beside it. One a GM
 *   deleted and made again is theirs, and the one that was sent is removed in
 *   Foundry. On gear, one that wasn't sent may be its compendium's; when the
 *   file has it by the same id, type and name, Foundry's is picked.
 *   Nothing is picked to be removed while it holds a GM's part or edit, however
 *   deep. With nothing read back from the last send, what was sent stands in
 *   for what was stored.
 *
 * `compareDoc` sees one document. When a part's id changed, a link to it from
 * another document is a difference in that other one, listed like any other.
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  alignTo,
  dropLinks,
  isGear,
  keepApart,
  partsIn,
  type DocPart,
  type PartKind,
} from './doc-parts.ts';
import { isProse, partNames, shownPart, unitOf, valueAt } from './doc-units.ts';
import {
  compared,
  HELD,
  HELD_PATHS,
  plainValue,
  putAt,
  same,
  valuesOf,
  withoutParts,
} from './doc-values.ts';

export type Pick = 'foundry' | 'file';

/**
 * One document, all in the form Foundry stores. null: isn't there. A send
 * keeps `sent` as it went to the bridge, before Foundry's form, so `sent`,
 * `stored` and `file` all go through `packRead` together and its `forms` are
 * what's passed here. That also looks up a creature's gear as it is now and
 * brings an older copy to the running dnd5e. `foundry` is `packRead`'s
 * `stored`. `stored` is null for a send that couldn't read it back.
 * An update has to keep `compareDoc`'s `file` as the next `sent`. That has
 * Foundry's ids, as `stored` does, and its gear no longer names a compendium
 * item to look up, so it stays as it went.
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

// --- Parts and paths -----------------------------------------------------------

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

/**
 * A part in each version; undefined: isn't there. `went`: in the last send,
 * also on gear, where `sent` is what was stored.
 */
type At = { [K in keyof Versions | 'went']?: Obj };
/** Foundry's first: a part goes by the name it has there. */
const VERSIONS = ['foundry', 'file', 'sent', 'stored', 'went'] as const;

const holdsParts = (kind: PartKind | null): boolean =>
  kind === null || kind === 'items';

/** The parts in these versions of what holds them, by kind and id. */
function partsOf(at: At): Map<string, { part: DocPart; at: At }> {
  const parts = new Map<string, { part: DocPart; at: At }>();
  for (const version of VERSIONS) {
    const doc = at[version];
    for (const part of doc ? partsIn(doc) : []) {
      const key = partKey(part);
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

/** Whether `doc` holds a part, at any depth, that `before` doesn't. */
const holdsMore = (doc: Obj | undefined, before: Obj | undefined): boolean =>
  !!doc &&
  partsIn(doc).some((p) => {
    const was = partWith(before, p);
    return !was || (p.kind === 'items' && holdsMore(p.data, was));
  });

/** A new document that's a feature of something. */
const isFeature = (doc: Obj): boolean =>
  doc.type === 'feat' && valueAt(doc, 'system.type.value') !== 'feat';

/** What holds a part. */
interface Holder {
  foundry?: Obj;
  /** What its parts are called, by kind and id. */
  names: ReadonlyMap<string, string>;
}

const partKey = (p: { kind: PartKind; id: string }): string =>
  `${p.kind}:${p.id}`;

/** The names of what points at a part, in Foundry's version of its holder. */
function linkedIn(
  { foundry: holder, names }: Holder,
  part: Difference['part'][number],
): string[] {
  if (!holder) return [];
  const pointing = partsIn(holder).filter(
    (p) =>
      partKey(p) !== partKey(part) &&
      dropLinks(structuredClone(p.data), part, [p.kind]),
  );
  const own = dropLinks(structuredClone(withoutParts(holder)), part);
  return [
    ...(own ? [String(holder.name)] : []),
    ...pointing.map((p) => names.get(partKey(p)) ?? p.name),
  ];
}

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
  const sent = v.sent ?? undefined;
  const stored = sent && (v.stored ?? sent);
  const known = sent !== undefined;
  let file = v.file;
  if (file && sent) {
    const held = [stored, foundry].filter((d) => !!d);
    file = keepApart(alignTo(file, sent), sent, held);
  } else if (file && foundry) file = alignTo(file, foundry);

  const ids = partIds([sent, stored, file, foundry]);
  const found: { difference: Difference; full: string }[] = [];

  function add(
    part: Difference['part'],
    key: string,
    names: Names,
    rest: Omit<Difference, 'id' | 'doc' | 'part' | 'heading'>,
  ): void {
    const id = [doc, ...part.map(partKey), key].join('|');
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
      // One on gear that wasn't sent is a GM's own, though it was stored.
      const byFoundry = !at.went || !same(w, k, ids);
      // Neither: it's only how Foundry stores it.
      if (known && !byFile && !byFoundry) continue;
      const { key, label } = unitOf(docType, kind, path, ours.type);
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
        ...valuesOf(theirs, ours, key, paths, ids, holdsParts(kind)),
        prose: isProse(key),
      });
    }
  }

  /** What only one side has. */
  function whole(
    at: At,
    part: Difference['part'],
    heading: string,
    holder: Holder,
  ): void {
    const kind = part.at(-1)?.kind ?? null;
    const last = part.at(-1);
    const linked = !at.file && last ? linkedIn(holder, last) : [];
    const links = linked.length
      ? ` (if it goes, so does its link in ${linked.join(' and ')})`
      : '';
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
          foundry: at.foundry ? shownPart(kind, at.foundry) + links : null,
          file: at.file ? shownPart(kind, at.file) : null,
          prose: false,
        },
      );

    // A document that's only on one side needs no copy to tell.
    if (!known && part.length) {
      const what = at.file ? 'Not in Foundry' : 'Not in this file';
      list(what, 'unknown', null);
    } else if (at.file) {
      const changed = !alike(at.file, at.sent, kind, ids);
      if (at.stored)
        list('Removed in Foundry', changed ? 'both' : 'foundry', 'foundry');
      // Unchanged: it was sent, and Foundry didn't keep it.
      else if (changed)
        list(isFeature(at.file) ? 'New feature' : 'New', 'file', 'file');
    } else if (at.foundry && at.went) {
      // One that didn't go was added in Foundry, and stays.
      const edited =
        !alike(at.foundry, at.stored, kind, ids) ||
        holdsMore(at.stored, at.went);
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
    holder: Holder,
  ): void {
    if (!at.file || !at.foundry) return whole(at, part, names.full, holder);
    units(at, at.file, at.foundry, part, names, docType);
    if (!holdsParts(part.at(-1)?.kind ?? null)) return;
    const parts = [...partsOf(at).values()].filter(
      ({ at: held }) => held.file || held.foundry,
    );
    const buttons = parts.filter(({ part: p }) => p.kind === 'activities');
    const called = new Map(
      [...partNames(parts.map(({ part: p }) => p))].map(([p, by]) => [
        partKey(p),
        by,
      ]),
    );
    for (const { part: p, at: held } of parts) {
      // `packRead` may have looked gear up anew for `sent` as for `file`, so
      // what's newer in its compendium shows only beside what was stored.
      const gear = p.kind === 'items' && isGear(held.file);
      const full = `${names.full} › ${called.get(partKey(p))}`;
      const lone = p.kind === 'activities' && buttons.length === 1;
      walk(
        gear ? { ...held, sent: held.stored } : held,
        [...part, { kind: p.kind, id: p.id }],
        { short: lone ? names.short : full, full },
        p.kind === 'items' ? p.type : docType,
        { foundry: at.foundry, names: called },
      );
    }
  }

  walk(
    {
      sent,
      went: sent,
      stored,
      file: file ?? undefined,
      foundry: foundry ?? undefined,
    },
    [],
    { short: name, full: name },
    String((foundry ?? file)?.type ?? ''),
    { names: new Map() },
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
 * whole document that's new or gone is for whoever writes it. What points at a
 * part that goes, goes with it (`dropLinks`), last, so also when the field it
 * was in stays Foundry's; the difference says so.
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
  for (const { part, paths } of differences) {
    const last = part.at(-1);
    const holder = last && !paths.length && partAt(out, part.slice(0, -1));
    if (holder && !partWith(holder, last)) dropLinks(holder, last);
  }
  return out;
}
