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
 *   wasn't sent is a GM's own: there is nothing to pick, so it's in `added` and
 *   not a difference, and nothing of the file's is taken for it. The file's by
 *   the same name is new beside it. One a GM deleted and made again is theirs,
 *   and the one that was sent is removed in Foundry. On gear, one that wasn't
 *   sent may be its compendium's; when the file has it by the same id, type and
 *   name, Foundry's is picked. One a saved edit put in the file is a GM's in
 *   the world it was saved from (`Versions.here`), and new in any other.
 *   Nothing is picked to be removed while it holds a GM's part or edit, however
 *   deep. With nothing read back from the last send, what was sent stands in
 *   for what was stored.
 *
 * WHAT DND5E DOESN'T USE
 *   A field it reads another in place of isn't a difference, as it changes
 *   nothing (`isUnused`): a spell's button goes by the spell's own casting time,
 *   range, duration and targets until it says it has its own, and a creature's
 *   flat Armor Class counts for nothing once its override is set. The exporter
 *   writes both, and an edit in Foundry changes one. Only a field the spell has
 *   too: whether the button asks to place its area is the button's own. A field
 *   left out isn't settled, as it counts once an override is set or cleared:
 *   `unused` has it, for `mergeDoc` to keep open.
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
  partKey,
  partsIn,
  savedParts,
  type DocPart,
  type PartKind,
  type PartMark,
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
  /** `file` without the edits saved from Foundry (saved-edits.ts), when some are on it. */
  plain?: Obj;
  /** The id of some of the parts of `file` in this world's Foundry, which an edit was saved from. */
  here?: { part: PartPath; id: string }[];
  /** What those that edits put in were when they were last sent somewhere, by id. */
  from?: ReadonlyMap<string, PartMark>;
  /** Foundry's ids here that saved edits know a part by. No other part gets one, also once that part is gone. */
  spent?: string[];
}

/** Outermost first; [] for a document itself. */
export type PartPath = { kind: PartKind; id: string }[];

export interface Difference {
  /** Document, part and unit: the same on a second comparison. */
  id: string;
  /** `docKey`. */
  doc: string;
  part: PartPath;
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

/** A part only Foundry has, and that no send took there. It stays. */
export interface Added {
  /** As a difference's. */
  id: string;
  /** `docKey`. */
  doc: string;
  part: PartPath;
  heading: string;
  /** What it is, in words. */
  foundry: string;
}

/** Fields that were changed, and aren't listed as dnd5e uses neither side's. */
export interface Unused {
  /** `docKey`. */
  doc: string;
  part: PartPath;
  paths: string[];
}

// --- Parts and paths -----------------------------------------------------------

/** The ids of every part of these documents, and of their items. */
export function partIds(docs: (Obj | null | undefined)[]): Set<string> {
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
export function pathsIn(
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
type At = { [K in 'sent' | 'stored' | 'file' | 'foundry' | 'went']?: Obj };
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

/**
 * Whether two versions of a part, or of a document, hold the same, but for what
 * dnd5e uses of neither. `docType`: as in `walk`.
 */
function alike(
  a: Obj | undefined,
  b: Obj | undefined,
  part: { kind: PartKind; id: string } | undefined,
  docType: string,
  riders: unknown[],
  ids: ReadonlySet<string>,
): boolean {
  if (!a || !b) return a === b;
  const kind = part?.kind ?? null;
  const holds = holdsParts(kind);
  const isRider = riders.includes(part?.id);
  const own = [a, b]
    .flatMap((d) => pathsIn(d, holds, ids))
    .every(
      (path) =>
        same(valueAt(a, path), valueAt(b, path), ids) ||
        isUnused(path, [a, b], kind, docType, isRider),
    );
  if (!own || !holds) return own;
  const held = [a, b].flatMap(ridersOf);
  return [...partsOf({ sent: a, stored: b }).values()].every(
    ({ part: p, at }) =>
      alike(
        at.sent,
        at.stored,
        p,
        p.kind === 'items' ? p.type : docType,
        held,
        ids,
      ),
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

const given = (v: unknown): boolean =>
  v !== undefined && v !== null && v !== '';

/**
 * What a spell has of its own, and dnd5e puts over its buttons' (`_setOverride`
 * in its activity data). `target.prompt` isn't among them.
 */
const OF_SPELL =
  /^(?:(activation)\.(?:type|value|condition)|(duration)\.(?:value|units|expiry|special|concentration)|(range)\.(?:value|units|special)|(target)\.(?:template|affects)\..+)$/;

/** Neither side's version of a field is used (see WHAT DND5E DOESN'T USE). */
function isUnused(
  path: string,
  [a, b]: [Obj, Obj],
  kind: PartKind | null,
  docType: string,
  isRider: boolean,
): boolean {
  if (kind === null && path === 'system.attributes.ac.flat')
    return [a, b].every((d) =>
      given(valueAt(d, 'system.attributes.ac.override')),
    );
  if (kind !== 'activities' || docType !== 'spell' || isRider) return false;
  const own = OF_SPELL.exec(path)?.slice(1).find(Boolean);
  return !!own && [a, b].every((d) => valueAt(d, `${own}.override`) === false);
}

/** The activities an enchantment brings, which go by their own fields. */
const ridersOf = (doc: Obj | undefined): unknown[] =>
  [valueAt(doc, 'flags.dnd5e.riders.activity') ?? []].flat();

/** What holds a part. */
interface Holder {
  foundry?: Obj;
  /** What its parts are called, by kind and id. */
  names: ReadonlyMap<string, string>;
  /** It's an item copied from a compendium's. */
  gear: boolean;
  /** Ids of its activities that an enchantment brings. */
  riders: unknown[];
}

/** The names of what points at a part, in Foundry's version of its holder. */
function linkedIn(
  { foundry: holder, names }: Holder,
  part: PartPath[number],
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
): {
  differences: Difference[];
  added: Added[];
  unused: Unused[];
  file: Obj | null;
} {
  const { foundry } = v;
  const sent = v.sent ?? undefined;
  const stored = sent && (v.stored ?? sent);
  const known = sent !== undefined;
  let file = v.file;
  // One that's gone from this world was made anew there, or will be.
  const there = partIds([sent, stored, foundry]);
  const here = (v.here ?? []).filter((h) => there.has(h.id));
  const saved =
    file && v.plain
      ? savedParts(file, v.plain, here, v.from ?? new Map())
      : undefined;
  if (file && sent) {
    const held = [stored, foundry].filter((d) => !!d);
    file = keepApart(
      alignTo(file, sent, saved, v.spent),
      sent,
      held,
      saved,
      v.spent,
    );
  } else if (file && foundry) file = alignTo(file, foundry, saved, v.spent);

  const ids = partIds([sent, stored, file, foundry]);
  const found: { difference: Difference; full: string }[] = [];
  const added: Added[] = [];
  const unused: Unused[] = [];
  const idOf = (part: PartPath, key: string): string =>
    [doc, ...part.map(partKey), key].join('|');

  function add(
    part: PartPath,
    key: string,
    names: Names,
    rest: Omit<Difference, 'id' | 'doc' | 'part' | 'heading'>,
  ): void {
    found.push({
      difference: {
        id: idOf(part, key),
        doc,
        part,
        heading: names.short,
        ...rest,
      },
      full: names.full,
    });
  }

  /** What both sides have, unit by unit. */
  function units(
    at: At,
    ours: Obj,
    theirs: Obj,
    part: PartPath,
    names: Names,
    docType: string,
    riders: unknown[],
  ): void {
    const kind = part.at(-1)?.kind ?? null;
    const isRider = riders.includes(part.at(-1)?.id);
    const byKey = new Map<
      string,
      { label: string; paths: string[]; byFile: boolean; byFoundry: boolean }
    >();
    const left: string[] = [];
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
      if (isUnused(path, [ours, theirs], kind, docType, isRider)) {
        left.push(path);
        continue;
      }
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
    if (left.length) unused.push({ doc, part, paths: left });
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
    part: PartPath,
    heading: string,
    docType: string,
    holder: Holder,
  ): void {
    const last = part.at(-1);
    const kind = last?.kind ?? null;
    const isAlike = (a: Obj | undefined, b: Obj | undefined): boolean =>
      alike(a, b, last, docType, holder.riders, ids);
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
      const changed = !isAlike(at.file, at.sent);
      if (at.stored)
        list('Removed in Foundry', changed ? 'both' : 'foundry', 'foundry');
      // Unchanged: it was sent, and Foundry didn't keep it.
      else if (changed)
        list(isFeature(at.file) ? 'New feature' : 'New', 'file', 'file');
    } else if (at.foundry && !at.went) {
      // On gear, one that was there after the send may be its compendium's.
      if (known && !(holder.gear && at.stored))
        added.push({
          id: idOf(part, ''),
          doc,
          part,
          heading,
          foundry: shownPart(kind, at.foundry),
        });
    } else if (at.foundry) {
      const edited =
        !isAlike(at.foundry, at.stored) || holdsMore(at.stored, at.went);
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
    part: PartPath,
    names: Names,
    docType: string,
    holder: Holder,
  ): void {
    if (!at.file || !at.foundry)
      return whole(at, part, names.full, docType, holder);
    units(at, at.file, at.foundry, part, names, docType, holder.riders);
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
    const inGear = isGear(at.file) || isGear(at.foundry);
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
        {
          foundry: at.foundry,
          names: called,
          gear: inGear,
          riders: [at.file, at.foundry].flatMap(ridersOf),
        },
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
    { names: new Map(), gear: false, riders: [] },
  );

  // Two that would read the same get the longer heading.
  const reads = (d: Difference) => JSON.stringify([d.heading, d.what]);
  const times = new Map<string, number>();
  for (const { difference: d } of found)
    times.set(reads(d), (times.get(reads(d)) ?? 0) + 1);
  const differences = found.map(({ difference: d, full }) =>
    times.get(reads(d)) === 1 ? d : { ...d, heading: full },
  );
  return { differences, added, unused, file };
}

// --- Taking what's picked ------------------------------------------------------

const partWith = (doc: Obj | undefined, at: PartPath[number]) =>
  doc && partsIn(doc).find((p) => p.kind === at.kind && p.id === at.id)?.data;

export const partAt = (doc: Obj, part: PartPath): Obj | undefined =>
  part.reduce<Obj | undefined>(partWith, doc);

/** The path of each part in two documents that have the same ones in the same order. */
export function samePlaces(a: Obj, b: Obj): [PartPath, PartPath][] {
  const theirs = partsIn(b);
  return partsIn(a).flatMap((p, i): [PartPath, PartPath][] => {
    const [mine, other] = [p, theirs[i]].map(({ kind, id }) => ({ kind, id }));
    const inner = p.kind === 'items' ? samePlaces(p.data, theirs[i].data) : [];
    return [
      [[mine], [other]],
      ...inner.map(([x, y]): [PartPath, PartPath] => [
        [mine, ...x],
        [other, ...y],
      ]),
    ];
  });
}

/**
 * A part of `into` made `data`, added, or with undefined removed. `none`: what
 * these parts are kept in when `into` has none yet.
 */
export function putPart(
  into: Obj,
  part: PartPath[number],
  data: Obj | undefined,
  none: unknown[] | Obj,
): void {
  const path = HELD[part.kind];
  const mine = partWith(into, part);
  const held = valueAt(into, path) ?? none;
  if (Array.isArray(held)) {
    const kept = held.flatMap((p) => (p === mine ? (data ?? []) : [p]));
    putAt(into, path, mine || !data ? kept : [...held, data]);
  } else if (isObj(held)) {
    const { [part.id]: _, ...others } = held;
    putAt(into, path, data ? { ...held, [part.id]: data } : others);
  }
}

/** The part in `into` made `from`'s, added or removed. Both are what holds it. */
const takePart = (into: Obj, from: Obj, part: PartPath[number]): void =>
  putPart(
    into,
    part,
    partWith(from, part),
    Array.isArray(valueAt(from, HELD[part.kind])) ? [] : {},
  );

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
  differences: { part: PartPath; paths: string[] }[],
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
