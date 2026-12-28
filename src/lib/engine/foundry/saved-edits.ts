/**
 * engine/foundry/saved-edits.ts: one of Foundry's values kept in the app, so
 * every later build of the book has it, in any world. `editOf` makes one from a
 * difference, `applyEdits` puts them on a build.
 *
 * AN EDIT STANDS ON WHAT THE BUILD HAD
 *   `was` is the value as the exporter wrote it when the edit was saved. Once
 *   the build has another one there, someone changed the file or prepared the
 *   entry again, and the edit may no longer be right. It's set aside then, whole,
 *   and changes nothing, until someone looks at it.
 *
 * WHICH PART IT'S ABOUT
 *   The exporter's ids follow position, so an edit keeps marks of the parts
 *   beside its own (doc-parts.ts), and the part is found again as two builds
 *   are paired. One that can't be told for sure sets the edit aside too. Ids
 *   of other parts inside `now` are those of the build it was saved from, and
 *   follow. A part added in Foundry keeps the id it has there, so an update sees
 *   that it's the same one.
 *
 * THE FORM
 *   `now` is as Foundry stores it, the build as the exporter writes it. Where
 *   dnd5e keeps a value under another name than the exporter does, the old field
 *   goes with the edit, or dnd5e would read that one.
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { ExportedPack } from '../json-renderer/foundry/index.ts';
import { textHash } from '../intake/state.ts';
import { docKey } from './send-rows.ts';
import {
  partAt,
  partIds,
  pathsIn,
  putPart,
  takeUnits,
  type Added,
  type Difference,
  type PartPath,
  type Versions,
} from './doc-merge.ts';
import {
  alignTo,
  anyPack,
  findMarked,
  makeRoom,
  markParts,
  partKey,
  partsIn,
  relinked,
  type DocPart,
  type PartKind,
  type PartMark,
} from './doc-parts.ts';
import { shownPart, unitOf, valueAt } from './doc-units.ts';
import { BRIDGE, HELD, OUR_FLAGS, plainValue, putAt } from './doc-values.ts';
import { pathOf } from './entry-merge.ts';

/** A step to the part. `id` is Foundry's; `built` the one it had in the build, none for a part that's added. */
export interface EditStep {
  kind: PartKind;
  id: string;
  type: string;
  name: string;
  built?: string;
}

export interface EditChange {
  /** Within the part; '': the whole part. */
  path: string;
  /** undefined: isn't there. */
  was: unknown;
  now: unknown;
}

export interface SavedEdit {
  /** The same for the same document, part and paths. */
  id: string;
  at: string;
  /** `docKey`. */
  doc: string;
  /** The entry it was saved from. */
  row?: string;
  /** Outermost first; [] for the document itself. */
  part: EditStep[];
  heading: string;
  what: string;
  /** What Foundry had, in words; null: nothing. */
  value: string | null;
  changes: EditChange[];
  /** The parts of the document, and of the item in it that the edit is in, as the build had them. */
  marks: PartMark[][];
  /** Ids of parts only Foundry had that `now` names. Without them it would point at nothing. */
  needs?: string[];
}

const NO = {
  prose: "Description text can't be saved in the app.",
  removed: "A removed document can't be saved in the app.",
  left: "This isn't in the file any more, so it can't be saved in the app.",
  world: 'It points at something only this world has.',
  unknown: "It can't be told which part of this file it is.",
  gear: "It comes from a compendium's item, so it can't be saved in the app.",
};

// --- Values --------------------------------------------------------------------

/** For the document's own compendium, whichever it goes to. */
const HERE = 'Compendium.this.compendium.';

/** Every text in `value` changed, those that name a field too. */
function eachText(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((v) => eachText(v, change));
  if (!isObj(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [change(k), eachText(v, change)]),
  );
}

/** Names something in a world, or a file in a world's folder. */
const OF_WORLD =
  /\bCompendium\.world\.|(?<![\w.-])(?:Actor|Item|JournalEntry|RollTable|Scene|Macro|Playlist|Cards|Folder|User|Adventure|Combat|ChatMessage)\.[A-Za-z0-9]{16}\b|(?<![\w./-])worlds\/[\w-]+\//;

function isOfWorld(value: unknown): boolean {
  let found = false;
  eachText(value, (text) => {
    found ||= OF_WORLD.test(text);
    return text;
  });
  return found;
}

/** A part without what's only this world's: who may see it, its folder, stamps and other modules' flags. */
function portable(part: Obj): Obj {
  const { _stats, ownership: _, folder: __, ...out } = structuredClone(part);
  const source = isObj(_stats) && _stats.compendiumSource;
  if (typeof source === 'string' && !isOfWorld(source))
    out._stats = { compendiumSource: source };
  if (isObj(out.flags))
    out.flags = Object.fromEntries(
      Object.entries(out.flags).filter(([k]) => OUR_FLAGS.has(k)),
    );
  for (const p of partsIn(out)) putPart(out, p, portable(p.data), {});
  return out;
}

/** Whether `text` names an id. A shorter one is no link's. */
const names = (text: string, id: string): boolean =>
  id.length === 16 && text.includes(id);

// --- Gear that's only a link ----------------------------------------------------

/** The paths a creature's gear keeps of its own; null when it isn't a link to a compendium's item. */
function keptBy(item: Obj): string[] | null {
  const link = isObj(item.flags) ? item.flags[BRIDGE] : undefined;
  if (!isObj(link) || !link.compendiumSource) return null;
  return Array.isArray(link.keep) ? link.keep.map(String) : [];
}
const covers = (kept: string[], path: string): boolean =>
  kept.some((k) => path === k || path.startsWith(`${k}.`));

// --- Making one ----------------------------------------------------------------

/** The part at a path. */
const partOn = (doc: Obj, path: PartPath): DocPart | undefined => {
  const holder = partAt(doc, path.slice(0, -1));
  const last = path.at(-1);
  return holder && last && partsIn(holder).find((p) => isSame(p, last));
};
const isSame = (a: PartPath[number], b: PartPath[number]): boolean =>
  a.kind === b.kind && a.id === b.id;

/**
 * Each part of `aligned` by its path, and its id in `form`, which has the same
 * ones in the same order. `isIt`: whether one of `form` is the one at a path.
 */
function idsBefore(
  form: Obj,
  aligned: Obj,
  isIt: (before: DocPart, path: PartPath) => boolean,
): Map<string, string> {
  const ids = new Map<string, string>();
  const walk = (a: Obj, b: Obj, at: PartPath): void => {
    const before = partsIn(a);
    for (const [i, p] of partsIn(b).entries()) {
      const path = [...at, { kind: p.kind, id: p.id }];
      if (!isIt(before[i], path)) continue;
      ids.set(pathOf('', path), before[i].id);
      if (p.kind === 'items') walk(before[i].data, p.data, path);
    }
  };
  walk(form, aligned, []);
  return ids;
}

/** Its paths' values. What a value was in may be gone or null in Foundry; then that is the change. */
function changesOf(paths: string[], built: Obj, foundry: Obj): EditChange[] {
  const changes = new Map<string, EditChange>();
  for (const path of paths) {
    let at = path;
    for (let up = path; up.includes('.');) {
      up = up.slice(0, up.lastIndexOf('.'));
      if (valueAt(foundry, up) === null) at = up;
    }
    changes.set(at, {
      path: at,
      was: structuredClone(valueAt(built, at)),
      now: structuredClone(valueAt(foundry, at)),
    });
  }
  return [...changes.values()];
}

/**
 * What goes with a change to a field the exporter still writes under an older
 * name: the old ones out, and the rest of what Foundry made of them in.
 */
function olderFields(
  built: Obj,
  form: Obj,
  step: PartPath[number] | undefined,
  docType: string,
  changes: EditChange[],
): EditChange[] {
  const kind = step?.kind ?? null;
  const holds = kind === null || kind === 'items';
  const kept = kind === 'items' ? keptBy(built) : null;
  const unit = (path: string) => unitOf(docType, kind, path, built.type).key;
  const units = new Set(changes.map((c) => unit(c.path)));
  const [ours, theirs] = [built, form].map((d) =>
    pathsIn(d, holds, new Set()).filter((path) => units.has(unit(path))),
  );
  const isChanged = (path: string) =>
    changes.some((c) => path === c.path || path.startsWith(`${c.path}.`));
  const rest = ours.filter(
    (path) => !isChanged(path) && (!kept || covers(kept, path)),
  );
  if (rest.every((path) => valueAt(form, path) !== undefined)) return [];
  const made = theirs.filter(
    (path) => !isChanged(path) && !kept && valueAt(built, path) === undefined,
  );
  return [
    // One that keeps its name is there for its `was`: the others may be made of it.
    ...rest.map((path) => ({
      path,
      was: structuredClone(valueAt(built, path)),
      now: structuredClone(valueAt(form, path)),
    })),
    ...made.map((path) => ({
      path,
      was: undefined,
      now: structuredClone(valueAt(form, path)),
    })),
  ];
}

/**
 * A difference as an edit to save, or why it can't be. `built` is the document
 * as the exporter wrote it, without any edit; `foundry` is Foundry's. `file` has
 * the two versions `compareDocs` worked with: `form` is `built` as Foundry would
 * store it, `aligned` the same with the ids the difference has. Without it both are
 * worked out from `built`, and a part is only taken when its id or name says so.
 */
export function editOf(
  d: Difference | Added,
  built: Obj,
  foundry: Obj,
  file?: { form: Obj; aligned: Obj },
): SavedEdit | { no: string } {
  const paths = 'paths' in d ? d.paths : [];
  if ('prose' in d && d.prose) return { no: NO.prose };
  const last = d.part.at(-1);
  const whole = !paths.length;
  if (whole && !last) return { no: d.foundry === null ? NO.removed : NO.left };

  const { form, aligned } = file ?? {
    form: built,
    aligned: alignTo(built, foundry),
  };
  // Paired only by its type, one would be a guess.
  const before = idsBefore(form, aligned, (p, path) => {
    const theirs = file ? undefined : partOn(foundry, path);
    return !theirs || p.id === theirs.id || p.name === theirs.name;
  });

  /** `built` and the items in it that lead to the part, and Foundry's. */
  const holders: { built: Obj; foundry: Obj; at: PartPath }[] = [
    { built, foundry, at: [] },
  ];
  const part: EditStep[] = [];
  const builtPath: PartPath = [];
  for (const [i, { kind, id }] of d.part.entries()) {
    const at = d.part.slice(0, i + 1);
    const link = i ? keptBy(holders[i].built) : null;
    if (link && !covers(link, HELD[kind])) return { no: NO.gear };
    const was = before.get(pathOf('', at));
    if (was) builtPath.push({ kind, id: was });
    const own = was ? partOn(built, builtPath) : undefined;
    const theirs = partOn(foundry, at);
    const isAdded = whole && i === d.part.length - 1;
    const shown = own ?? (isAdded ? theirs : undefined);
    if (!shown) return { no: link ? NO.gear : NO.unknown };
    const { type, name } = shown;
    part.push({ kind, id, type, name, ...(own && { built: own.id }) });
    if (own && theirs && kind === 'items')
      holders.push({ built: own.data, foundry: theirs.data, at });
  }
  const mine =
    last && !part.at(-1)!.built ? undefined : partAt(built, builtPath);
  const formed = mine && partAt(form, builtPath);

  const theirs = partAt(foundry, d.part);
  let changes: EditChange[];
  if (whole)
    changes = [
      {
        path: '',
        was: structuredClone(mine),
        now: theirs && portable(theirs),
      },
    ];
  else {
    if (!mine || !theirs) return { no: NO.unknown };
    const docType = holders.at(-1)!.built.type;
    changes = changesOf(paths, mine, theirs);
    if (formed)
      changes.push(
        ...olderFields(mine, formed, last, String(docType ?? ''), changes),
      );
  }

  // Foundry's ids of the parts both have, made those of the build. The others it names are Foundry's alone.
  const toBuilt = new Map<string, string>();
  const only = new Set<string>();
  for (const { built: mine, foundry: holder, at } of holders) {
    const ours = new Set(partsIn(mine).map(partKey));
    for (const p of partsIn(holder)) {
      const id = before.get(pathOf('', [...at, p]));
      // One that another edit put in isn't the exporter's either.
      if (id && ours.has(partKey({ kind: p.kind, id })))
        toBuilt.set(partKey(p), id);
      else if (p.id !== last?.id) only.add(p.id);
    }
  }
  const docId = String(built._id);
  const own = new RegExp(
    `\\bCompendium\\.[\\w-]+\\.[\\w-]+\\.(?=[A-Za-z]+\\.${docId}\\b)`,
    'g',
  );
  const root = last ? [last.kind] : [];
  changes = changes.map((c) => ({
    ...c,
    now: eachText(
      relinked(
        c.now,
        [...root, ...c.path.split('.')].filter(Boolean),
        toBuilt,
        docId,
      ),
      (text) => text.replace(own, HERE),
    ),
  }));
  if (whole && last && isObj(changes[0].now) && '_id' in changes[0].now)
    changes[0].now._id = last.id;
  if (isOfWorld(changes.map((c) => c.now))) return { no: NO.world };

  const said = JSON.stringify(changes);
  const says = JSON.stringify(changes.map((c) => c.now ?? null));
  const needs = [...only].filter((id) => names(says, id));
  const read = markParts(built);
  const marks = holders.map(({ built: holder }, i) => {
    const all = read(holder);
    const kinds = new Set(
      all.filter((m) => names(said, m.id)).map((m) => m.kind),
    );
    if (part[i]) kinds.add(part[i].kind);
    return all.filter((m) => kinds.has(m.kind));
  });
  return {
    id: textHash([d.doc, ...d.part.map(partKey), ...paths].join('|')),
    at: new Date().toISOString(),
    doc: d.doc,
    part,
    heading: d.heading,
    what:
      !whole && 'what' in d
        ? d.what
        : theirs
          ? 'Added in Foundry'
          : 'Removed in Foundry',
    value: d.foundry,
    changes,
    marks,
    ...(needs.length && { needs }),
  };
}

/** Whether `outer` is the part at `inner`, or holds it. */
const isWithin = (inner: PartPath, outer: PartPath): boolean =>
  outer.every((step, i) => inner[i] && isSame(step, inner[i]));

/**
 * `editOf` for a document that has edits on it already: `on`. A change in a part
 * that one of them put in is a change of that edit, and a part that's back in
 * Foundry after one took it out takes its place.
 */
export function nextEdit(
  d: Difference | Added,
  built: Obj,
  foundry: Obj,
  file: { form: Obj; aligned: Obj },
  on: readonly SavedEdit[],
): SavedEdit | { no: string } {
  const its = on.filter((e) => e.doc === d.doc && e.changes[0]?.path === '');
  const holding = its.find((e) => isAdding(e) && isWithin(d.part, e.part));
  if (!holding || ('prose' in d && d.prose)) {
    const got = editOf(d, built, foundry, file);
    const gone = its.find(
      (e) =>
        !isAdding(e) &&
        e.part.length === d.part.length &&
        isWithin(d.part, e.part),
    );
    if ('no' in got || !gone) return got;
    const last = { ...got.part.at(-1)!, built: gone.part.at(-1)!.built };
    return {
      ...got,
      part: [...got.part.slice(0, -1), last],
      changes: [{ ...got.changes[0], was: gone.changes[0].was }],
    };
  }
  const part = holding.part.map(({ kind, id }) => ({ kind, id }));
  // Only this difference: the others of it are saved one by one.
  const taken = 'paths' in d ? takeUnits(file.aligned, foundry, [d]) : foundry;
  const data = partAt(taken, part);
  if (!data)
    return {
      ...holding,
      changes: [{ path: '', was: undefined, now: undefined }],
    };
  const all: Added = {
    id: d.id,
    doc: d.doc,
    part,
    heading: holding.heading,
    foundry: shownPart(part.at(-1)!.kind, data),
  };
  return editOf(all, built, taken, file);
}

// --- Putting them on a build -----------------------------------------------------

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
}

const isAdding = (e: SavedEdit): boolean =>
  !!e.part.length && !e.part.at(-1)!.built;

/** null when it can't be told, or the build has something else there now. */
function placeOf(
  doc: Obj,
  read: (holder: Obj) => PartMark[],
  e: SavedEdit,
): Place | null {
  const ids = new Map<string, string>();
  const path: PartPath = [];
  let holder = doc;
  let data: Obj | undefined = doc;
  const said = JSON.stringify(e.changes);
  for (let i = 0; i < e.marks.length || i < e.part.length; i++) {
    const at: Obj = i ? data! : doc;
    const now = read(at);
    const marks = e.marks[i] ?? [];
    const found = findMarked(at, now, marks);
    for (const m of marks) {
      const p = found.get(partKey(m));
      if (p) ids.set(partKey(m), p.id);
      // What it names is gone.
      else if (names(said, m.id)) return null;
    }
    const step = e.part[i];
    if (!step) break;
    holder = at;
    if (!step.built) {
      const marked = new Set([...found.values()].map((p) => p.data));
      // The file has one like it by now.
      const isThere = partsIn(at).some(
        (p) =>
          p.kind === step.kind &&
          p.type === step.type &&
          p.name === step.name &&
          !marked.has(p.data),
      );
      return isThere ? null : { holder, path: [...path, step], ids };
    }
    const was = partKey({ kind: step.kind, id: step.built });
    const p: DocPart | undefined = found.get(was);
    if (!p) return null;
    path.push({ kind: p.kind, id: p.id });
    data = p.data;
    const isWhole = i === e.part.length - 1 && e.changes[0]?.path === '';
    if (isWhole) {
      const holds = (all: PartMark[], key: string) =>
        all.find((m) => partKey(m) === key)?.holds;
      return holds(now, partKey(p)) === holds(marks, was)
        ? { holder, data, path, ids }
        : null;
    }
  }
  return { holder, data, path, ids };
}

/** Whether every value it changes is still what it was. */
function stands(
  doc: Obj,
  { data, ids }: Place,
  e: SavedEdit,
  known: ReadonlySet<string>,
): boolean {
  const root = e.part.length ? [e.part.at(-1)!.kind] : [];
  const said = (value: unknown) => anyPack(plainValue(value, known));
  return e.changes.every(({ path, was }) => {
    if (!path) return true;
    const then = relinked(was, [...root, ...path.split('.')], ids, doc._id);
    return said(then) === said(valueAt(data, path));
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

/** The parts that edits are of, and the ids Foundry has them by, for a comparison with what it has. */
export type SavedParts = NonNullable<Versions['saved']>;

/** One document with its edits, and the ones that went on. */
function editDoc(
  doc: Obj,
  edits: readonly SavedEdit[],
  pack: string,
): { doc: Obj; on: Set<SavedEdit>; saved: SavedParts } {
  let out = structuredClone(doc);
  // The build may use the id of an added part for another.
  for (const e of edits.filter(isAdding)) {
    const at = placeOf(out, markParts(out), e);
    const last = e.part.at(-1)!;
    if (at && partsIn(at.holder).some((p) => partKey(p) === partKey(last)))
      out = makeRoom(out, at.holder, [last]);
  }
  const read = markParts(out);
  const known = partIds([out]);
  let places = edits.flatMap((e): [SavedEdit, Place][] => {
    const at = placeOf(out, read, e);
    return at && stands(out, at, e, known) ? [[e, at]] : [];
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
  for (const [e, at] of places) putOn(out, at, e, pack);
  return {
    doc: places.length ? out : doc,
    on: new Set(places.map(([e]) => e)),
    saved: places.flatMap(([e, at]) =>
      e.part.map(({ id, name, built }, i) => ({
        part: at.path.slice(0, i + 1).map((p) => ({ kind: p.kind, id: p.id })),
        id,
        ...(built && { name }),
      })),
    ),
  };
}

/**
 * A build with the edits on it. `aside`: those that changed nothing, as the build
 * has something else there now, or not the document. `saved`: the parts
 * the others are of, by `docKey`. `ids`: the compendium each type is in, as the
 * build got them.
 */
export function applyEdits(
  packs: ExportedPack[],
  edits: readonly SavedEdit[],
  ids: Readonly<Record<string, string>> = {},
): {
  packs: ExportedPack[];
  aside: SavedEdit[];
  saved: Record<string, SavedParts>;
} {
  if (!edits.length) return { packs, aside: [], saved: {} };
  const byDoc = new Map<string, SavedEdit[]>();
  for (const e of edits) byDoc.set(e.doc, [...(byDoc.get(e.doc) ?? []), e]);
  const on = new Set<SavedEdit>();
  const saved: Record<string, SavedParts> = {};
  const edited = packs.map((p) => {
    if (!p.documents.some((d) => byDoc.has(docKey(p.key, d.data._id))))
      return p;
    return {
      ...p,
      documents: p.documents.map((d) => {
        const key = docKey(p.key, d.data._id);
        const its = byDoc.get(key);
        if (!its) return d;
        const got = editDoc(d.data, its, ids[p.key] ?? `pending.${p.key}`);
        for (const e of got.on) on.add(e);
        if (got.saved.length) saved[key] = got.saved;
        return { ...d, data: got.doc as typeof d.data };
      }),
    };
  });
  return { packs: edited, aside: edits.filter((e) => !on.has(e)), saved };
}

/**
 * Whether a difference is of what an edit changed, in a document that had the
 * edit: one that still has the value from before it never got it.
 */
export function isAbout(
  e: SavedEdit,
  d: Pick<Difference, 'doc' | 'part' | 'paths'>,
  foundry: Obj | null,
): boolean {
  if (e.doc !== d.doc) return false;
  const whole = e.changes[0]?.path === '';
  const holds = whole ? isWithin(d.part, e.part) : false;
  const isIn = !d.paths.length && isWithin(e.part, d.part);
  const theirs = foundry && partAt(foundry, e.part);
  // A part it took out that is there.
  if (whole) return (holds || isIn) && !(theirs && !e.changes[0].now);
  if (isIn) return true;
  if (e.part.length !== d.part.length || !isWithin(d.part, e.part))
    return false;
  const its = e.changes.filter((c) => d.paths.some((p) => overlaps(p, c.path)));
  const ids = partIds([foundry]);
  return (
    its.length > 0 &&
    !its.every(
      (c) =>
        plainValue(c.was, ids) === plainValue(valueAt(theirs, c.path), ids),
    )
  );
}

// --- The list of them ------------------------------------------------------------

const overlaps = (a: string, b: string): boolean =>
  a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

/** Whether it changes nothing: Foundry has the file's own value again. */
const saysNothing = (e: SavedEdit): boolean =>
  e.changes.every(({ was, now }) => {
    // Which effect a button applies is told by nothing but an id.
    const ids = new Set(JSON.stringify([was, now]).match(/[A-Za-z0-9]{16}/g));
    return plainValue(was, ids) === plainValue(now, ids);
  });

/**
 * The edits after a change. An added one takes the place of what earlier ones say
 * of the same values, and with the file's own value it only takes them away.
 */
export function changedEdits(
  edits: readonly SavedEdit[],
  {
    add = [],
    remove = [],
  }: { add?: readonly SavedEdit[]; remove?: readonly string[] },
): SavedEdit[] {
  let out = edits.filter((e) => !remove.includes(e.id));
  for (const next of add) {
    const isWhole = next.changes.some((c) => !c.path);
    out = out.flatMap((e) => {
      if (e.doc !== next.doc || !isWithin(e.part, next.part)) return [e];
      if (isWhole) return [];
      if (e.part.length !== next.part.length) return [e];
      const changes = e.changes.filter(
        (c) => !c.path || !next.changes.some((n) => overlaps(c.path, n.path)),
      );
      return changes.length ? [{ ...e, changes }] : [];
    });
    if (!saysNothing(next)) out.push(next);
  }
  return out;
}

const isEdit = (e: unknown): e is SavedEdit =>
  isObj(e) &&
  [e.id, e.at, e.doc, e.heading, e.what].every((v) => typeof v === 'string') &&
  [e.part, e.changes, e.marks].every(Array.isArray) &&
  (e.part as unknown[]).every(
    (p) => isObj(p) && typeof p.kind === 'string' && typeof p.id === 'string',
  ) &&
  (e.changes as unknown[]).every((c) => isObj(c) && typeof c.path === 'string');

export const editsText = (edits: readonly SavedEdit[]): string =>
  `${JSON.stringify({ version: 1, edits }, null, 2)}\n`;

/** What changes the list, as it comes over the wire. */
export const isChange = (c: Obj): boolean =>
  (c.add === undefined || (Array.isArray(c.add) && c.add.every(isEdit))) &&
  (c.remove === undefined ||
    (Array.isArray(c.remove) && c.remove.every((r) => typeof r === 'string')));

/** The edits a file holds. Throws when it doesn't hold them whole: building without one would undo it in Foundry. */
export function parseEdits(text: string): SavedEdit[] {
  const file: unknown = JSON.parse(text);
  if (
    !isObj(file) ||
    file.version !== 1 ||
    !Array.isArray(file.edits) ||
    !file.edits.every(isEdit)
  )
    throw new Error("It isn't a list of saved edits.");
  return file.edits;
}
