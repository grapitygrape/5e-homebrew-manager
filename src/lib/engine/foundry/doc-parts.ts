/**
 * engine/foundry/doc-parts.ts: the parts of a Foundry document that have ids
 * of their own, and `alignTo`, which gives the parts two versions share the
 * same ids before Update compares them. The exporter's ids follow position and
 * a creator's additions have their own, so ids alone don't say what's the
 * same. A pair that can't be told apart is left unpaired: a wrong one would
 * have Update write over someone's work. By name, contents are matched before
 * ids: after one is added or removed, a position-made id points at its
 * neighbour. Pure.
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
      // A table's result often has no name, only its text.
      const name = String(
        data.title || data.name || data.description || data.text || '',
      );
      return [{ kind, id, type, name, data }];
    });
  });
}

type Key = (p: DocPart) => string;
const byIdType: Key = (p) => JSON.stringify([p.id, p.type]);
const byIdTypeName: Key = (p) => JSON.stringify([p.id, p.type, p.name]);
const byTypeName: Key = (p) => JSON.stringify([p.type, p.name]);
const byType: Key = (p) => p.type;

/** Every part of `doc`, those of its items too. */
const allParts = (doc: Obj): DocPart[] =>
  partsIn(doc).flatMap((p) =>
    p.kind === 'items' ? [p, ...allParts(p.data)] : [p],
  );

/**
 * A part's data as text that's equal for equal contents: no id of its own, no
 * sort or stamps, and every part id of its document reading the same.
 */
function contentsOf(data: Obj, ids: ReadonlySet<string>): string {
  const blank = (s: string) =>
    s.replace(/[A-Za-z0-9]+/g, (token) => (ids.has(token) ? '*' : token));
  const write = (value: unknown, own = false): string => {
    if (typeof value === 'string') return JSON.stringify(blank(value));
    if (Array.isArray(value)) return `[${value.map((v) => write(v)).join()}]`;
    if (!isObj(value)) return String(JSON.stringify(value));
    const entries = Object.entries(value)
      .filter(([k]) => k !== 'sort' && k !== '_stats' && !(own && k === '_id'))
      .map(([k, v]) => `${JSON.stringify(blank(k))}:${write(v)}`);
    // Sorted as written: keys that were ids all read the same.
    return `{${entries.sort().join()}}`;
  };
  return write(data, true);
}

/** What each part of `doc` holds, for matching it by that. */
function contentsIn(doc: Obj): [Obj, string][] {
  const parts = allParts(doc);
  const ids = new Set(parts.map((p) => p.id).filter((id) => id.length === 16));
  return parts.map((p) => [p.data, contentsOf(p.data, ids)]);
}

/** Which of `theirs` each of `mine` is, both of one kind. */
function pairUp(
  mine: DocPart[],
  theirs: DocPart[],
  by: 'id' | 'name',
  contents: ReadonlyMap<Obj, string>,
): Map<DocPart, DocPart> {
  const pairs = new Map<DocPart, DocPart>();
  const taken = new Set<DocPart>();
  const byContents: Key = (p) =>
    JSON.stringify([p.type, p.name, contents.get(p.data)]);
  const passes =
    by === 'id'
      ? [byIdType, byTypeName, byType]
      : [byContents, byIdTypeName, byTypeName, byType];
  for (const key of passes) {
    const left = mine.filter((p) => !pairs.has(p));
    const open = theirs.filter((p) => !taken.has(p));
    for (const p of left) {
      const k = key(p);
      // One added or removed has shifted the ids made from position.
      if (
        key === byIdTypeName &&
        left.filter((m) => byTypeName(m) === byTypeName(p)).length !==
          open.filter((o) => byTypeName(o) === byTypeName(p)).length
      )
        continue;
      const found = open.filter((o) => key(o) === k);
      // Only one of each: two alike on either side would be a guess.
      if (found.length !== 1 || left.filter((m) => key(m) === k).length !== 1)
        continue;
      pairs.set(p, found[0]);
      taken.add(found[0]);
    }
  }
  return pairs;
}

/** The id each of `mine` gets: its pair's, else its own unless that's taken. */
function newIds(
  mine: DocPart[],
  theirs: DocPart[],
  pairs: Map<DocPart, DocPart>,
): Map<DocPart, string> {
  const ids = new Map<DocPart, string>();
  for (const [p, o] of pairs) ids.set(p, o.id);
  const used = new Set([...theirs.map((o) => o.id), ...ids.values()]);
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

/** Old id to new, for the links in one document or one item on a creature. */
type Scope = ReadonlyMap<string, string>;

/**
 * `doc` with the ids of the parts it shares with `other` made `other`'s, and
 * links to them inside following. `by` 'id': the two came from one write.
 */
export function alignTo(doc: Obj, other: Obj, by: 'id' | 'name'): Obj {
  const renamed = new Map<Obj, string>();
  // Items repeat each other's activity ids, so each has a scope of its own.
  const scopeOf = new Map<Obj, Scope>();
  const scopeOfItem = new Map<string, Scope>();
  const contents = new Map(
    by === 'name' ? [...contentsIn(other), ...contentsIn(doc)] : [],
  );

  function plan(mine: Obj, theirs: Obj | undefined, outer: Scope): Scope {
    const parts = partsIn(mine);
    const others = theirs ? partsIn(theirs) : [];
    const scope = new Map(outer);
    const items: [DocPart, DocPart | undefined][] = [];
    for (const kind of new Set(parts.map((p) => p.kind))) {
      const a = parts.filter((p) => p.kind === kind);
      const b = others.filter((p) => p.kind === kind);
      const pairs = pairUp(a, b, by, contents);
      for (const [p, id] of newIds(a, b, pairs)) {
        renamed.set(p.data, id);
        // An unchanged one is set too, to hide the same id further out.
        if (p.id.length === 16) scope.set(p.id, id);
        if (kind === 'items') items.push([p, pairs.get(p)]);
      }
    }
    for (const [p, o] of items) {
      const inner = plan(p.data, o?.data, scope);
      scopeOf.set(p.data, inner);
      scopeOfItem.set(p.id, inner);
    }
    return scope;
  }

  /** `text` with each whole id in it replaced, all at once. */
  const relink = (text: string, outer: Scope): string =>
    text.replace(/[\w.-]+/g, (path) => {
      const steps = path.split('.');
      // Compendium.package.pack.Type.id: those name a document, not a part,
      // and another document's parts keep their ids.
      const outside = steps[0] === 'Compendium';
      if (outside && steps[4] !== doc._id) return path;
      let scope = outer;
      return steps
        .map((step, i) =>
          outside && i < 5
            ? step
            : step.replace(/[A-Za-z0-9]+/g, (token) => {
                const id = scope.get(token) ?? token;
                // What follows an item's id is that item's.
                scope = scopeOfItem.get(token) ?? scope;
                return id;
              }),
        )
        .join('.');
    });

  function rewrite(value: unknown, outer: Scope): unknown {
    if (typeof value === 'string') return relink(value, outer);
    if (Array.isArray(value)) return value.map((v) => rewrite(v, outer));
    if (!isObj(value)) return value;
    const scope = scopeOf.get(value) ?? outer;
    const out: Obj = Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        (isObj(v) && renamed.get(v)) || relink(k, scope),
        rewrite(v, scope),
      ]),
    );
    const id = renamed.get(value);
    if (id && '_id' in value) out._id = id;
    return out;
  }

  return rewrite(doc, plan(doc, other, new Map())) as Obj;
}
