/**
 * engine/foundry/doc-parts.ts: the parts of a Foundry document that have ids
 * of their own, and what Update does so that one part has one id, and two
 * never share one, before it compares versions.
 *
 * `alignTo` matches two builds of the file, or the file with Foundry's when
 * nothing says what was sent. The exporter's ids follow position, so ids alone
 * don't say what's the same: contents come first, then type and name, then a
 * type there's one of. A pair that can't be told apart is left unpaired. Only
 * as many on each side that hold the very same are paired in order.
 *
 * `keepApart` is for the file beside Foundry's once something was sent. Foundry
 * never changes a part's id, so there only the id says what's the same,
 * whatever the names: anything else would write over a GM's own.
 *
 * `saved` in both, for a `doc` with saved edits on it (saved-edits.ts): each part
 * as it is without them too, as a world may have it from before or after. A part
 * an edit put in is only paired by its own id or by contents. When it was the
 * file's once, also by what it was last sent with, and by its name then. One an
 * edit took out is paired too, or something new would be taken for it.
 *
 * `markParts` and `findMarked` find a part of one build in a later one, when only
 * notes of the earlier one were kept. `dropLinks` takes away what points at a
 * part that goes. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { textHash } from '../intake/state.ts';

export type PartKind =
  'activities' | 'effects' | 'items' | 'advancement' | 'pages' | 'results';

export interface DocPart {
  kind: PartKind;
  id: string;
  type: string;
  name: string;
  data: Obj;
}

/** What's known of a document's parts when it has saved edits on it. */
export interface SavedParts {
  /**
   * `plain`: without the edits; none for a part that one put in. `here`:
   * Foundry's id for it in the world it's compared with, when that's known.
   * `from`: what one that's put in was when it was last sent somewhere.
   */
  of: Map<Obj, { plain?: DocPart; here?: string; from?: PartMark }>;
  /** The parts that edits took out, by what held them. */
  gone: Map<Obj, DocPart[]>;
  /** What each part held without the edits. */
  contents: ReadonlyMap<Obj, string>;
}

/** A document's own parts; an item on a creature has parts of its own. */
export function partsIn(doc: Obj): DocPart[] {
  const system = isObj(doc.system) ? doc.system : {};
  const lists: [PartKind, unknown][] = [
    ['activities', system.activities],
    ['effects', doc.effects],
    ['items', doc.items],
    ['advancement', system.advancement],
    ['pages', doc.pages],
    ['results', doc.results],
  ];
  return lists.flatMap(([kind, held]) => {
    // Activities and advancement are a list or an object by id.
    const entries: [string, unknown][] = Array.isArray(held)
      ? held.map((data) => ['', data])
      : isObj(held)
        ? Object.entries(held)
        : [];
    return entries.flatMap(([key, data]) => {
      if (!isObj(data)) return [];
      const id = String(data._id ?? key);
      if (!id) return [];
      // Foundry fills in an effect's type when it stores it.
      const type = String(data.type || (kind === 'effects' ? 'base' : ''));
      // A table's result often has no name, only its text. A page's `title`
      // and an activity's `description` are objects, which name nothing.
      const name =
        [data.title, data.name, data.description, data.text].find(
          (v): v is string => typeof v === 'string' && v !== '',
        ) ?? '';
      return [{ kind, id, type, name, data }];
    });
  });
}

type Key = (p: DocPart) => string;
const byIdTypeName: Key = (p) => JSON.stringify([p.id, p.type, p.name]);
const byTypeName: Key = (p) => JSON.stringify([p.type, p.name]);
const byType: Key = (p) => p.type;

/**
 * Ids, and what each is to each kind that has it: an activity and an effect
 * can share one.
 */
type Index = ReadonlyMap<string, ReadonlyMap<PartKind, string>>;

/** How contents name a part that's referred to. */
const label = (p: DocPart): [DocPart, string] => [
  p,
  JSON.stringify([p.kind, p.type, p.name]),
];

/** `outer` with `entries` over it. */
function layered(outer: Index, entries: [DocPart, string][]): Index {
  const index = new Map(outer);
  for (const [p, value] of entries)
    if (p.id.length === 16)
      index.set(p.id, new Map(index.get(p.id)).set(p.kind, value));
  return index;
}

/** The kind an id in a link is, by the step before it. */
export const STEP_KINDS = new Map<string, PartKind>([
  ['Activity', 'activities'],
  ['ActiveEffect', 'effects'],
  ['Item', 'items'],
  ['Advancement', 'advancement'],
  ['JournalEntryPage', 'pages'],
  ['TableResult', 'results'],
  // The same in a data path ("system.activities.<id>").
  ['activities', 'activities'],
  ['effects', 'effects'],
  ['items', 'items'],
  ['advancement', 'advancement'],
  ['pages', 'pages'],
  ['results', 'results'],
]);

/** The kind an id is by the last two fields that lead to it. */
const FIELD_KINDS = new Map<string, PartKind>([
  ['effects._id', 'effects'],
  ['effects.id', 'effects'],
  ['changes._id', 'effects'],
  ['riders.activity', 'activities'],
  ['riders.effect', 'effects'],
  ['riders.item', 'items'],
  ['rider.activities', 'activities'],
  ['rider.effects', 'effects'],
  ['forward.activity', 'activities'],
  ['activity.id', 'activities'],
  ['modified.change', 'effects'],
  ['modified.effect', 'effects'],
  ['modified.item', 'items'],
  ['replaced.original', 'items'],
  ['replaced.replacement', 'items'],
]);

/** The kind of the id in a field; `fields` leaves out list places and levels. */
function kindAt(fields: string[], holder: Obj): PartKind | undefined {
  const tail = fields.slice(-2).join('.');
  if (tail === 'targets.target') {
    if (holder.type === 'activityUses') return 'activities';
    const item = holder.type === 'itemUses' || holder.type === 'material';
    return item ? 'items' : undefined;
  }
  const last = fields.at(-1);
  if (last === 'effects') return 'effects';
  if (last === 'container') return 'items';
  return FIELD_KINDS.get(tail);
}

/** The kind of the ids an object is keyed by, when its field says. */
const keyKind = (fields: string[]): PartKind | undefined =>
  fields.at(-1) === 'added' ? 'items' : undefined;

const deeper = (fields: string[], key: string): string[] =>
  /^\d+$/.test(key) ? fields : [...fields, key];

/**
 * `text` with each whole run of letters and digits put through what `start`
 * gives for its path, along with the kind the text or its field says it is.
 */
function eachId(
  text: string,
  docId: unknown,
  fields: string[],
  field: PartKind | undefined,
  start: () => (token: string, kind: PartKind | undefined) => string,
): string {
  return text.replace(/[\w.-]+/g, (path) => {
    const steps = path.split('.');
    // Compendium.package.pack.Type.id: those name a document, not a part,
    // and another document's parts keep their ids.
    const outside = steps[0] === 'Compendium';
    if (outside && steps[4] !== docId) return path;
    const swap = start();
    // "<item>.<advancement>" has no step that says so.
    const origin = /^advancement(Origin|Root)$/.test(fields.at(-1) ?? '');
    return steps
      .map((step, i) => {
        if (outside && i < 5) return step;
        const kind =
          STEP_KINDS.get(steps[i - 1]) ??
          (origin && i === 1 ? 'advancement' : field);
        return step.replace(/[A-Za-z0-9]+/g, (token) => swap(token, kind));
      })
      .join('.');
  });
}

/** Every part of `doc`, those of its items too. */
const allParts = (doc: Obj): DocPart[] =>
  partsIn(doc).flatMap((p) =>
    p.kind === 'items' ? [p, ...allParts(p.data)] : [p],
  );

/**
 * Nested ids that aren't a part's (a summon profile's). They're made from
 * the id of what holds them, so they say nothing about contents.
 */
function looseIds(parts: DocPart[]): Set<string> {
  const own = new Set(parts.map((p) => p.id));
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    const id = (value as Obj)._id;
    if (typeof id === 'string' && id.length === 16 && !own.has(id))
      found.add(id);
    Object.values(value).forEach(walk);
  };
  parts.forEach((p) => walk(p.data));
  return found;
}

/**
 * What each part of `doc` holds, as text that's equal for equal contents: no
 * id of its own or loose one, no sort or stamps, and each part id reading as
 * what it points to.
 */
function contentsIn(doc: Obj): Map<Obj, string> {
  const loose = looseIds(allParts(doc));
  const contents = new Map<Obj, string>();

  function write(
    value: unknown,
    index: Index,
    fields: string[],
    holder: Obj,
    own = false,
  ): string {
    const read = (text: string, field: PartKind | undefined) =>
      eachId(
        // A secret block's id is made from its item's.
        text.replace(/\bsecret-[A-Za-z0-9]{16}\b/g, 'secret-~'),
        doc._id,
        fields,
        field,
        () => (token, kind) => {
          if (loose.has(token)) return '~';
          const found = index.get(token);
          if (!found) return token;
          if (kind) return found.get(kind) ?? token;
          return [...found.values()].sort().join();
        },
      );
    if (typeof value === 'string')
      return JSON.stringify(read(value, kindAt(fields, holder)));
    if (Array.isArray(value))
      return `[${value.map((v) => write(v, index, fields, holder)).join()}]`;
    if (!isObj(value)) return String(JSON.stringify(value));
    const entries = Object.entries(value)
      .filter(([k, v]) => {
        if (k === '_id') return !own && !loose.has(String(v));
        return k !== 'sort' && k !== '_stats';
      })
      .map(([k, v]) => {
        const key = JSON.stringify(read(k, keyKind(fields)));
        return `${key}:${write(v, index, deeper(fields, k), value)}`;
      });
    // Sorted as written: keys that were ids may now read differently.
    return `{${entries.sort().join()}}`;
  }

  function level(holder: Obj, outer: Index): void {
    const parts = partsIn(holder);
    const index = layered(outer, parts.map(label));
    for (const p of parts) {
      if (p.kind === 'items') level(p.data, index);
      // An item's own parts are read inside it, so it's read with them.
      const inner =
        p.kind === 'items' ? layered(index, partsIn(p.data).map(label)) : index;
      contents.set(p.data, write(p.data, inner, [p.kind], p.data, true));
    }
  }
  level(doc, new Map());
  return contents;
}

/** Which of `theirs` each of `mine` is, both of one kind. */
function pairUp(
  mine: DocPart[],
  theirs: DocPart[],
  contents: ReadonlyMap<Obj, string>,
  saved?: SavedParts,
  gone: DocPart[] = [],
): Map<DocPart, DocPart> {
  const pairs = new Map<DocPart, DocPart>();
  const taken = new Set<DocPart>();
  const byContents: Key = (p) =>
    JSON.stringify([p.type, p.name, contents.get(p.data)]);
  const pair = (p: DocPart, o: DocPart): void => {
    pairs.set(p, o);
    taken.add(o);
  };
  const byId = (
    parts: DocPart[],
    idOf: (p: DocPart) => string | undefined,
  ): void => {
    for (const p of parts) {
      const o = pairs.has(p) ? undefined : withId(theirs, idOf(p) ?? '');
      if (o && !taken.has(o) && o.type === p.type) pair(p, o);
    }
  };
  /** As it is without the edits, or as it was sent before the file dropped it. */
  const before = (p: DocPart): DocPart | undefined => {
    const { plain, from } = saved?.of.get(p.data) ?? {};
    return plain ?? (from && { ...p, type: from.type, name: from.name });
  };
  const pass = (key: Key, parts: DocPart[], plain = false): void => {
    const was = new Map(parts.map((p) => [p, (plain && before(p)) || p]));
    const left = parts.filter((p) => !pairs.has(p));
    const open = theirs.filter((p) => !taken.has(p));
    for (const p of left) {
      const k = key(was.get(p)!);
      // One added or removed has shifted the ids made from position, so the
      // ids of those alike say nothing unless both sides hold the same ones.
      if (key === byIdTypeName) {
        const name = byTypeName(was.get(p)!);
        const alike = (some: DocPart[]) =>
          JSON.stringify(
            some
              .filter((m) => byTypeName(m) === name)
              .map((m) => m.id)
              .sort(),
          );
        if (alike(left.map((m) => was.get(m)!)) !== alike(open)) continue;
      }
      const found = open.filter((o) => key(o) === k);
      const twins = left.filter((m) => key(was.get(m)!) === k);
      // Only one of each: two alike on either side would be a guess. As many
      // that hold the very same can go in order, as either is right; by id
      // where those are the same ones, so links to them stay.
      const guess = twins.length > 1 && key !== byContents;
      if (guess || found.length !== twins.length) continue;
      const sameIds = twins.every((m) => withId(found, m.id));
      pair(p, sameIds ? withId(found, p.id)! : found[twins.indexOf(p)]);
    }
  };

  // Where Foundry's id is known, only that says which it is.
  const here = (p: DocPart) => saved?.of.get(p.data)?.here;
  byId([...mine, ...gone], here);
  const [rest, out] = [mine, gone].map((all) => all.filter((p) => !here(p)));
  const [built, added] = [false, true].map((is) =>
    rest.filter((p) => isAdded(saved, p) === is),
  );
  pass(byContents, rest);
  byId(added, (p) => p.id);
  for (const p of added) {
    const from = saved!.of.get(p.data)?.from;
    const alike = theirs.filter(
      (o) =>
        !!from &&
        !taken.has(o) &&
        o.type === from.type &&
        o.name === from.name &&
        markOf(contents.get(o.data)!) === from.holds,
    );
    if (alike.length === 1 && !pairs.has(p)) pair(p, alike[0]);
  }
  if (saved) pass(byContents, [...built, ...out], true);
  // Those the file doesn't have now, by itself or by an edit. While one is
  // left, its type alone doesn't say that another is meant.
  const once = [...out, ...added.filter(before)];
  const sure = (parts: DocPart[]) => {
    const left = once.filter((p) => !pairs.has(p)).map((p) => before(p)!.type);
    return parts.filter((p) => !left.includes(p.type));
  };
  const both = (key: Key, parts: DocPart[]): void => {
    if (saved) pass(key, parts, true);
    pass(key, parts);
  };
  const [named, unnamed] = [true, false].map((is) =>
    built.filter((p) => !!p.name === is),
  );
  both(byIdTypeName, built);
  both(byTypeName, [...named, ...sure(unnamed)]);
  pass(
    byTypeName,
    once.filter((p) => before(p)!.name),
    true,
  );
  both(byType, sure(built));
  return pairs;
}

/** The id each of `mine` gets: its pair's, else its own unless that's taken, or `spent`. */
function newIds(
  mine: DocPart[],
  theirs: DocPart[],
  pairs: ReadonlyMap<DocPart, DocPart>,
  spent: readonly string[],
): Map<DocPart, string> {
  const ids = new Map<DocPart, string>();
  for (const [p, o] of pairs) ids.set(p, o.id);
  const used = new Set([...theirs.map((o) => o.id), ...ids.values(), ...spent]);
  const own = new Set(mine.map((p) => p.id));
  for (const p of mine) {
    if (ids.has(p)) continue;
    let id = p.id;
    for (let n = 0; used.has(id) || (id !== p.id && own.has(id)); n++)
      id = textHash(`${p.id}|${p.name}${n ? `|${n}` : ''}`).slice(0, 16);
    used.add(id);
    ids.set(p, id);
  }
  return ids;
}

// --- Finding one again ----------------------------------------------------------

/** What tells a part from the others beside it: its place, and what it held. */
export interface PartMark {
  kind: PartKind;
  id: string;
  type: string;
  name: string;
  /** A hash of its contents. */
  holds: string;
}

/** `text` with links that read the same whichever compendium they're into. */
export const anyPack = (text: string): string =>
  text.replace(
    /\bCompendium\.[\w-]+\.[\w-]+\.(?=[A-Za-z]+\.[A-Za-z0-9]{16}\b)/g,
    'Compendium.',
  );

const markOf = (contents: string): string => textHash(anyPack(contents));

/** Marks the parts of `doc`, or of an item in it. */
export function markParts(doc: Obj): (holder: Obj) => PartMark[] {
  const contents = contentsIn(doc);
  return (holder) =>
    partsIn(holder).map(({ data, ...p }) => ({
      ...p,
      holds: markOf(contents.get(data)!),
    }));
}

/**
 * Which part each of `marks`, of an earlier build, is in one that has the marks
 * `now`: by `partKey`. Paired as two builds are, but for one that only its type
 * speaks for: that would be a guess. So one without a name has to hold the very
 * same, or be the only one of its type both times, in the same place.
 */
export function findMarked(
  now: PartMark[],
  marks: PartMark[],
): Map<string, PartMark> {
  const byData = new Map<Obj, PartMark>();
  const parts = (all: PartMark[]) =>
    all.map((m): DocPart => {
      const data = {};
      byData.set(data, m);
      const { kind, id, type, name } = m;
      return { kind, id, type, name, data };
    });
  const [mine, theirs] = [parts(now), parts(marks)];
  const contents = new Map([...byData].map(([data, m]) => [data, m.holds]));
  const isLone = (all: PartMark[], { kind, type }: PartMark) =>
    all.filter((m) => m.kind === kind && m.type === type).length === 1;
  const found = new Map<string, PartMark>();
  for (const kind of new Set(now.map((m) => m.kind))) {
    const [a, b] = [mine, theirs].map((all) =>
      all.filter((p) => p.kind === kind),
    );
    for (const [p, o] of pairUp(a, b, contents)) {
      const [m, was] = [p, o].map(({ data }) => byData.get(data)!);
      const isIt =
        m.name === was.name &&
        (!!m.name ||
          m.holds === was.holds ||
          (m.id === was.id && isLone(now, m) && isLone(marks, was)));
      if (isIt) found.set(partKey(was), m);
    }
  }
  return found;
}

/**
 * `value`, which is found at `fields`, with the ids of parts in it as `to` has
 * them, by `partKey`.
 */
export function relinked(
  value: unknown,
  fields: string[],
  to: ReadonlyMap<string, string>,
  docId: unknown,
): unknown {
  const swap = (token: string, kind: PartKind | undefined): string => {
    const kinds = kind ? [kind] : new Set(STEP_KINDS.values());
    for (const k of kinds) {
      const id = to.get(partKey({ kind: k, id: token }));
      if (id) return id;
    }
    return token;
  };
  const walk = (v: unknown, at: string[], holder: Obj): unknown => {
    const read = (text: string, field: PartKind | undefined) =>
      eachId(text, docId, at, field, () => swap);
    if (typeof v === 'string') return read(v, kindAt(at, holder));
    if (Array.isArray(v)) return v.map((x) => walk(x, at, holder));
    if (!isObj(v)) return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        read(k, keyKind(at)),
        walk(x, deeper(at, k), v),
      ]),
    );
  };
  return to.size ? walk(value, fields, {}) : value;
}

export const partKey = (p: { kind: PartKind; id: string }): string =>
  `${p.kind}:${p.id}`;

const ofKind = (doc: Obj | undefined, kind: PartKind): DocPart[] =>
  doc ? partsIn(doc).filter((p) => p.kind === kind) : [];
const withId = (parts: DocPart[], id: string): DocPart | undefined =>
  parts.find((p) => p.id === id);

/** The kinds of part `doc` has. */
const kindsIn = (doc: Obj): Set<PartKind> =>
  new Set(partsIn(doc).map((p) => p.kind));

/** An item copied from a compendium's, with the ids its parts have there. */
export const isGear = (item: Obj | undefined): boolean =>
  isObj(item?._stats) && !!item._stats.compendiumSource;

/** Whether a saved edit put it in. */
const isAdded = (saved: SavedParts | undefined, p: DocPart): boolean =>
  !!saved && !saved.of.get(p.data)?.plain;

/**
 * The parts of `doc`, which is `plain` with saved edits on it. The edits leave
 * the ids of `plain` as they are. `here`: Foundry's id for some, by path.
 * `from`: by id, for those that edits put in.
 */
export function savedParts(
  doc: Obj,
  plain: Obj,
  here: { part: { kind: PartKind; id: string }[]; id: string }[],
  from: ReadonlyMap<string, PartMark>,
): SavedParts {
  const known = new Map(here.map((h) => [h.part.map(partKey).join('|'), h.id]));
  const saved: SavedParts = {
    of: new Map(),
    gone: new Map(),
    contents: contentsIn(plain),
  };
  const walk = (mine: Obj, was: Obj | undefined, at: string[]): void => {
    const left = new Map((was ? partsIn(was) : []).map((p) => [partKey(p), p]));
    const note = (p: DocPart, own: DocPart | undefined): void => {
      const path = [...at, partKey(p)];
      left.delete(partKey(p));
      saved.of.set(p.data, {
        plain: own,
        here: known.get(path.join('|')),
        from: from.get(p.id),
      });
      if (p.kind === 'items' && own !== p) walk(p.data, own?.data, path);
    };
    for (const p of partsIn(mine)) note(p, left.get(partKey(p)));
    const gone = [...left.values()];
    saved.gone.set(mine, gone);
    for (const p of gone) note(p, p);
  };
  walk(doc, plain, []);
  return saved;
}

/**
 * `doc` with the ids of the parts it shares with `other` made `other`'s, and
 * links to them inside following. One it doesn't share has an id `other`
 * doesn't use, nor one of `spent`: those of parts that have been there.
 */
export function alignTo(
  doc: Obj,
  other: Obj,
  saved?: SavedParts,
  spent: readonly string[] = [],
): Obj {
  const contents = new Map([
    ...contentsIn(other),
    ...contentsIn(doc),
    ...(saved?.contents ?? []),
  ]);
  const renamed = new Map<Obj, string>();
  const plan = (mine: Obj, theirs: Obj | undefined): void => {
    const gone = saved?.gone.get(mine) ?? [];
    for (const kind of kindsIn(mine)) {
      const [a, b] = [mine, theirs].map((d) => ofKind(d, kind));
      const out = gone.filter((p) => p.kind === kind);
      const pairs = pairUp(a, b, contents, saved, out);
      for (const [p, id] of newIds(a, b, pairs, spent)) {
        renamed.set(p.data, id);
        if (kind === 'items') plan(p.data, pairs.get(p)?.data);
      }
    }
  };
  plan(doc, other);
  return withIds(doc, renamed, saved);
}

/**
 * The file's `doc`, with the ids of `sent` where they share a part, and another
 * id for each part that has one of a different part in `held`: what Foundry
 * stored of the last send, and what it has now. The same id is the same part
 * when it was sent. When it wasn't, gear's is by the same type and name, as its
 * ids are the compendium's. A build's own follow position, so one can come back
 * for something else: there it has to hold the very same, as it does after an
 * update that kept no copy. `spent`: as `alignTo` has it.
 */
export function keepApart(
  doc: Obj,
  sent: Obj,
  held: Obj[],
  saved?: SavedParts,
  spent: readonly string[] = [],
): Obj {
  let read: Map<Obj, string> | undefined;
  // Few need it, and it reads every part of each version.
  const contents = (p: DocPart) =>
    (read ??= new Map([doc, ...held].flatMap((d) => [...contentsIn(d)]))).get(
      p.data,
    );
  const renamed = new Map<Obj, string>();
  const plan = (mine: Obj, went: Obj | undefined, others: Obj[]): void => {
    for (const kind of kindsIn(mine)) {
      const a = ofKind(mine, kind);
      const theirs = others.flatMap((d) => ofKind(d, kind));
      const inSent = ofKind(went, kind);
      const same = new Map<DocPart, DocPart>();
      const taken = new Set<string>();
      // Saved from this world, where someone had added it.
      for (const p of a) {
        const id = saved?.of.get(p.data)?.here;
        const o = id && !withId(inSent, p.id) ? withId(theirs, id) : undefined;
        if (o?.type !== p.type) continue;
        same.set(p, o);
        taken.add(o.id);
      }
      for (const p of a) {
        if (same.has(p) || taken.has(p.id)) continue;
        const known = withId(inSent, p.id);
        const isIt = theirs.some((o) => {
          if (o.id !== p.id || o.type !== p.type) return false;
          if (known || isAdded(saved, p)) return true;
          return (
            o.name === p.name && (isGear(mine) || contents(o) === contents(p))
          );
        });
        if (isIt) same.set(p, p);
      }
      for (const [p, id] of newIds(a, theirs, same, spent)) {
        renamed.set(p.data, id);
        if (kind !== 'items' || !same.has(p)) continue;
        const its = theirs.filter((o) => o.id === id).map((o) => o.data);
        plan(p.data, withId(inSent, id)?.data, its);
      }
    }
  };
  plan(doc, sent, held);
  return withIds(doc, renamed, saved);
}

/**
 * `doc` with its parts' ids as `renamed` has them, and the links to them. What
 * `saved` has of its parts is added for them as they are now.
 */
export function withIds(
  doc: Obj,
  renamed: ReadonlyMap<Obj, string>,
  saved?: SavedParts,
): Obj {
  const given = new Set<string>();
  // Items repeat each other's activity ids, so each has an index of its own,
  // of old id to new.
  const scopeOf = new Map<Obj, Index>();
  const scopeOfItem = new Map<string, Index>();

  function scopesIn(holder: Obj, outer: Index): Index {
    const parts = partsIn(holder);
    // An unchanged one is listed too, to hide the same id further out.
    const entries = parts.map((p): [DocPart, string] => [
      p,
      renamed.get(p.data) ?? p.id,
    ]);
    for (const [, id] of entries) given.add(id);
    const scope = layered(outer, entries);
    for (const p of parts) {
      if (p.kind !== 'items') continue;
      const inner = scopesIn(p.data, scope);
      scopeOf.set(p.data, inner);
      scopeOfItem.set(p.id, inner);
    }
    return scope;
  }

  /** `text` with each whole id in it replaced, all at once. */
  const relink = (
    text: string,
    outer: Index,
    fields: string[],
    field: PartKind | undefined,
  ): string =>
    eachId(text, doc._id, fields, field, () => {
      let scope = outer;
      return (token, kind) => {
        const found = scope.get(token);
        // What follows an item's id is that item's.
        if (!kind || kind === 'items') scope = scopeOfItem.get(token) ?? scope;
        if (!found) return token;
        if (kind) return found.get(kind) ?? token;
        const ids = [...new Set(found.values())];
        // Nothing says which kind. Where they'd go different ways, the id
        // stays while something still has it; else it follows the first
        // kind (an activity before an effect).
        return ids.length === 1 || !given.has(token) ? ids[0] : token;
      };
    });

  function rewrite(
    value: unknown,
    outer: Index,
    fields: string[],
    holder: Obj,
  ): unknown {
    if (typeof value === 'string')
      return relink(value, outer, fields, kindAt(fields, holder));
    if (Array.isArray(value))
      return value.map((v) => rewrite(v, outer, fields, holder));
    if (!isObj(value)) return value;
    const scope = scopeOf.get(value) ?? outer;
    const out: Obj = Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        (isObj(v) && renamed.get(v)) ||
          relink(k, scope, fields, keyKind(fields)),
        rewrite(v, scope, deeper(fields, k), value),
      ]),
    );
    const id = renamed.get(value);
    if (id && '_id' in value) out._id = id;
    const known = saved?.of.get(value);
    if (known) saved!.of.set(out, known);
    return out;
  }

  return rewrite(doc, scopesIn(doc, new Map()), [], doc) as Obj;
}

/**
 * Take away the fields of `value` that point at a part which is no longer
 * there: an activity's entry for an effect, a rider, the use another activity
 * spends, the activity one goes on to. `value` is what held the part, or a
 * part of it, and `fields` the ones that lead there. An item with a part of
 * its own by that id means that one. Text stays as it is, and so do other
 * modules' flags. Whether there was any.
 */
export function dropLinks(
  value: Obj | unknown[],
  part: { kind: PartKind; id: string },
  fields: string[] = [],
  holder: Obj = {},
): boolean {
  const names = (v: unknown, at: string[], inside: Obj): boolean =>
    v === part.id && kindAt(at, inside) === part.kind;
  let found = false;
  const inner = (v: unknown, at: string[], inside: Obj): void => {
    if (!v || typeof v !== 'object') return;
    if (dropLinks(v as Obj | unknown[], part, at, inside)) found = true;
  };
  if (Array.isArray(value)) {
    const kept = value.filter((v) =>
      isObj(v)
        ? !['_id', 'id', 'target'].some((k) => names(v[k], [...fields, k], v))
        : !names(v, fields, holder),
    );
    if (kept.length < value.length) {
      found = true;
      value.splice(0, value.length, ...kept);
    }
    for (const v of value) inner(v, fields, holder);
    return found;
  }
  if (fields.at(-1) === 'items' && has(value, part)) return false;
  for (const [k, v] of Object.entries(value)) {
    if (fields.at(-1) === 'flags' && k !== 'dnd5e') continue;
    const gone = k === part.id && keyKind(fields) === part.kind;
    if (gone || names(v, [...fields, k], value)) {
      found = true;
      if (gone) delete value[k];
      else value[k] = null;
    } else inner(v, deeper(fields, k), value);
  }
  return found;
}
const has = (doc: Obj, part: { kind: PartKind; id: string }): boolean =>
  partsIn(doc).some((p) => p.kind === part.kind && p.id === part.id);
