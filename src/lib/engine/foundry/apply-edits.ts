/**
 * engine/foundry/apply-edits.ts: the edits saved from Foundry (saved-edits.ts)
 * put on a build, and where they are in a world it's compared with.
 *
 * AN EDIT STANDS ON WHAT THE BUILD HAD
 *   `was` is the value as the exporter wrote it when the edit was saved. Once
 *   the build has another one there, someone changed the file or prepared the
 *   entry again, and the edit may no longer be right. It's set aside then, whole,
 *   and changes nothing, until someone looks at it. So is one whose part can't
 *   be told for sure.
 *
 * Ids of other parts inside `now` are those of the build it was saved from, and
 * follow. The build's own ids stay as they are, so a part has the same id with
 * the edits and without. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { ExportedPack } from '../json-renderer/foundry/index.ts';
import { docKey } from './send-rows.ts';
import {
  partAt,
  partIds,
  putPart,
  type Difference,
  type PartPath,
  type Versions,
} from './doc-merge.ts';
import {
  anyPack,
  findMarked,
  markParts,
  partKey,
  partsIn,
  relinked,
  type PartMark,
} from './doc-parts.ts';
import { valueAt } from './doc-units.ts';
import { BRIDGE, plainValue, putAt } from './doc-values.ts';
import {
  idsIn,
  isAdding,
  isKept,
  isWhole,
  names,
  overlaps,
  type SavedEdit,
  type World,
} from './saved-edits.ts';

/** For the document's own compendium, whichever it goes to. */
export const HERE = 'Compendium.this.compendium.';

/** Every text in `value` changed, those that name a field too. */
export function eachText(
  value: unknown,
  change: (text: string) => string,
): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((v) => eachText(v, change));
  if (!isObj(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [change(k), eachText(v, change)]),
  );
}

/** The paths a creature's gear keeps of its own; null when it isn't a link to a compendium's item. */
export function keptBy(item: Obj): string[] | null {
  const link = isObj(item.flags) ? item.flags[BRIDGE] : undefined;
  if (!isObj(link) || !link.compendiumSource) return null;
  return Array.isArray(link.keep) ? link.keep.map(String) : [];
}
export const covers = (kept: string[], path: string): boolean =>
  kept.some((k) => path === k || path.startsWith(`${k}.`));

type Read = (holder: Obj) => PartMark[];

/** Where an edit goes in a build. */
interface Place {
  /** What holds the part; the document when that's what is changed. */
  holder: Obj;
  /** What is changed; undefined for a part that's added. */
  data?: Obj;
  /** The path to it now. */
  path: PartPath;
  /** The ids of the marked parts now, by the `partKey` they had. */
  ids: Map<string, string>;
  /** The parts beside it that were there already, by `partKey`. */
  known: Set<string>;
}

/** null when it can't be told. */
export function placeOf(
  doc: Obj,
  read: Read,
  e: Pick<SavedEdit, 'part' | 'marks'>,
): Place | null {
  const ids = new Map<string, string>();
  const path: PartPath = [];
  let known = new Set<string>();
  let holder = doc;
  let data = doc;
  for (let i = 0; i < e.marks.length || i < e.part.length; i++) {
    const found = findMarked(read(data), e.marks[i] ?? []);
    for (const [was, m] of found) ids.set(was, m.id);
    const step = e.part[i];
    if (!step) break;
    known = new Set([...found.values()].map(partKey));
    holder = data;
    const { kind } = step;
    if (isKept(step.id))
      return { holder, path: [...path, { kind, id: step.id }], ids, known };
    const m = found.get(partKey(step));
    if (!m) return null;
    path.push({ kind, id: m.id });
    data = partAt(holder, [m])!;
  }
  return { holder, data, path, ids, known };
}

/** Whether the build still has what the edit was made of. */
function stands(
  doc: Obj,
  read: Read,
  { holder, data, path, ids, known }: Place,
  e: SavedEdit,
  all: ReadonlySet<string>,
): boolean {
  const text = JSON.stringify(e.changes);
  const isGone = (m: PartMark) => names(text, m.id) && !ids.has(partKey(m));
  if (e.marks.flat().some(isGone)) return false;
  const last = e.part.at(-1);
  if (last && !data)
    // Not when the file has one like it by now.
    return !partsIn(holder).some(
      (p) =>
        p.kind === last.kind &&
        p.type === last.type &&
        p.name === last.name &&
        !known.has(partKey(p)),
    );
  if (last && isWhole(e)) {
    const holds = (marks: PartMark[], step: PartPath[number]) =>
      marks.find((m) => partKey(m) === partKey(step))?.holds;
    const was = holds(e.marks[e.part.length - 1] ?? [], last);
    return holds(read(holder), path.at(-1)!) === was;
  }
  const said = (value: unknown) => anyPack(plainValue(value, all));
  return e.changes.every(({ path: at, was }) => {
    const fields = [...(last ? [last.kind] : []), ...at.split('.')];
    const then = relinked(was, fields, ids, doc._id);
    return said(then) === said(valueAt(data, at));
  });
}

/** Put one on. The part is looked up by its path: another edit may have written what holds it anew. */
function putOn(
  doc: Obj,
  { path, ids }: Place,
  e: SavedEdit,
  pack: string,
): void {
  const last = path.at(-1);
  const holder = partAt(doc, path.slice(0, -1));
  const data = partAt(doc, path);
  // Taken out with what held it.
  if (!holder || (!data && !isAdding(e))) return;
  for (const c of e.changes) {
    const fields = [...(last ? [last.kind] : []), ...c.path.split('.')].filter(
      Boolean,
    );
    const now = eachText(relinked(c.now, fields, ids, doc._id), (text) =>
      text.replaceAll(HERE, `Compendium.${pack}.`),
    );
    if (c.path) {
      const kept = last?.kind === 'items' ? keptBy(data!) : null;
      // Of a link only what it keeps is written, and a value that's there.
      const isNew = kept && !covers(kept, c.path);
      putAt(data!, c.path, isNew ? (now ?? null) : now);
      if (isNew) putAt(data!, `flags.${BRIDGE}.keep`, [...kept, c.path]);
    } else if (last) {
      if (isObj(now) && '_id' in now) now._id = last.id;
      const asObject =
        last.kind === 'activities' || last.kind === 'advancement';
      putPart(holder, last, now as Obj | undefined, asObject ? {} : []);
    }
  }
}

/** An edit that is on a build, and the path to its part there. */
export interface EditOn {
  edit: SavedEdit;
  part: PartPath;
}

/** One document with its edits, and the ones that went on. */
function editDoc(
  doc: Obj,
  edits: readonly SavedEdit[],
  pack: string,
): { doc: Obj; on: EditOn[] } {
  const read = markParts(doc);
  const all = partIds([doc]);
  let places = edits.flatMap((e): [SavedEdit, Place][] => {
    const at = placeOf(doc, read, e);
    return at && stands(doc, read, at, e, all) ? [[e, at]] : [];
  });
  for (let n = -1; n !== places.length;) {
    n = places.length;
    const added = new Set(
      places.flatMap(([e]) => (isAdding(e) ? [e.part.at(-1)!.id] : [])),
    );
    places = places.filter(
      ([e]) => e.needs?.every((id) => added.has(id)) ?? true,
    );
  }
  const out = places.length ? structuredClone(doc) : doc;
  for (const [e, at] of places) putOn(out, at, e, pack);
  return {
    doc: out,
    on: places.map(([edit, { path }]) => ({ edit, part: path })),
  };
}

/**
 * A build with the edits on it. `aside`: those that changed nothing, as the build
 * has something else there now, or not the document. `ids`: the compendium each
 * type is in, as the build got them.
 */
export function applyEdits(
  packs: ExportedPack[],
  edits: readonly SavedEdit[],
  ids: Readonly<Record<string, string>> = {},
): { packs: ExportedPack[]; aside: SavedEdit[]; on: EditOn[] } {
  if (!edits.length) return { packs, aside: [], on: [] };
  const byDoc = Map.groupBy(edits, (e) => e.doc);
  const on: EditOn[] = [];
  const edited = packs.map((p) => {
    if (!p.documents.some((d) => byDoc.has(docKey(p.key, d.data._id))))
      return p;
    return {
      ...p,
      documents: p.documents.map((d) => {
        const its = byDoc.get(docKey(p.key, d.data._id));
        if (!its) return d;
        const got = editDoc(d.data, its, ids[p.key] ?? `pending.${p.key}`);
        on.push(...got.on);
        return { ...d, data: got.doc as typeof d.data };
      }),
    };
  });
  const isOn = new Set(on.map((o) => o.edit));
  return { packs: edited, aside: edits.filter((e) => !isOn.has(e)), on };
}

// --- In one world ----------------------------------------------------------------

/** What a document's edits tell of its parts, for a comparison with a world. */
export const partsHere = (
  on: readonly EditOn[],
  world: World,
): Required<Pick<Versions, 'here' | 'from'>> => ({
  here: on.flatMap(({ edit, part }) =>
    (idsIn(edit, world) ?? []).map((id, i) => ({
      part: part.slice(0, i + 1),
      id,
    })),
  ),
  from: new Map(
    on.flatMap(({ edit: { from }, part }) =>
      from ? [[part.at(-1)!.id, from]] : [],
    ),
  ),
});

/** Foundry's ids in a world that a document's edits know their parts by, on the build or not. */
export const idsSpent = (edits: readonly SavedEdit[], world: World): string[] =>
  edits.flatMap((e) => idsIn(e, world) ?? []);

/** A document as it was compared with a world. */
export interface InWorld {
  world: World;
  /** As the exporter made it, without any edit. */
  built: Obj;
  versions: Versions;
}

export const pathKey = (path: PartPath): string => path.map(partKey).join('|');

/** The path in a world's Foundry to the part an edit is of, whether it's on the build or not; null when it can't be told. */
export function pathIn(
  e: SavedEdit,
  { world, built, versions: v }: InWorld,
): PartPath | null {
  const known = idsIn(e, world);
  if (known) return e.part.map(({ kind }, i) => ({ kind, id: known[i] }));
  const there = v.sent ?? v.foundry;
  if (!there) return null;
  const file = v.plain ?? v.file;
  const path = placeOf(built, markParts(built), e)?.path;
  // As it is now, in the form Foundry has it; gone from the file, as it was.
  const now = file && path ? marked(file, path) : e;
  return placeOf(there, markParts(there), now)?.path ?? null;
}

/** A path as an edit has it, with the marks beside it. */
function marked(doc: Obj, path: PartPath): Pick<SavedEdit, 'part' | 'marks'> {
  const read = markParts(doc);
  const marks = path.map((_, i) => read(partAt(doc, path.slice(0, i))!));
  const part = path.map((step, i) => {
    const mark = marks[i].find((m) => partKey(m) === partKey(step));
    return { ...step, type: '', name: '', ...mark };
  });
  return { part, marks };
}

/** Whether `outer` is the part at `inner`, or holds it. */
const isWithin = (inner: PartPath, outer: PartPath): boolean =>
  pathKey(inner.slice(0, outer.length)) === pathKey(outer);

/**
 * Whether a difference is of what an edit changed, in a document that had the
 * edit: one that still has the value from before it never got it.
 */
export function isAbout(
  e: SavedEdit,
  d: Pick<Difference, 'doc' | 'part' | 'paths'>,
  at: InWorld,
): boolean {
  if (e.doc !== d.doc) return false;
  const path = pathIn(e, at);
  if (!path) return false;
  const { foundry } = at.versions;
  const isIn = !d.paths.length && isWithin(path, d.part);
  const theirs = foundry && partAt(foundry, path);
  // Not a part it took out that is there.
  if (isWhole(e))
    return (isWithin(d.part, path) || isIn) && !(theirs && !e.changes[0].now);
  if (!isIn && pathKey(path) !== pathKey(d.part)) return false;
  const its = e.changes.filter(
    (c) => isIn || d.paths.some((p) => overlaps(p, c.path)),
  );
  const ids = partIds([foundry]);
  return (
    its.length > 0 &&
    !its.every(
      (c) =>
        plainValue(c.was, ids) === plainValue(valueAt(theirs, c.path), ids),
    )
  );
}
