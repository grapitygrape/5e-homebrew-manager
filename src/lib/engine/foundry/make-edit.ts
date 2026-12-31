/**
 * engine/foundry/make-edit.ts: an edit to save (saved-edits.ts) of a difference,
 * or of a part added in Foundry, or why it can't be saved; and what a saved one
 * comes to in a later build, in words.
 *
 * IDS
 *   All in an edit has the ids of the build, never Foundry's, which mean
 *   something else in another world. Foundry's document is given the build's ids
 *   first, and what's saved is read from that. A part only Foundry has gets a
 *   new id, the same each time it's worked out.
 *
 * THE FORM
 *   `now` is as Foundry stores it, the build as the exporter writes it. Where
 *   dnd5e keeps a value under another name than the exporter does, the old field
 *   goes with the edit, or dnd5e would read that one.
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { textHash } from '../intake/state.ts';
import {
  covers,
  eachText,
  HERE,
  keptBy,
  pathIn,
  pathKey,
  placeOf,
  type InWorld,
} from './apply-edits.ts';
import {
  partAt,
  partIds,
  pathsIn,
  putPart,
  samePlaces,
  takeUnits,
  type Added,
  type Difference,
  type PartPath,
} from './doc-merge.ts';
import { markParts, partKey, partsIn, withIds } from './doc-parts.ts';
import { shownPart, unitOf, valueAt } from './doc-units.ts';
import { HELD, OUR_FLAGS, valuesOf } from './doc-values.ts';
import {
  isAdding,
  isKept,
  isWhole,
  KEPT,
  names,
  overlaps,
  type EditChange,
  type EditStep,
  type SavedEdit,
} from './saved-edits.ts';

/** A document that was compared, with Foundry's version. */
export interface Compared extends InWorld {
  /** The file's version with Foundry's ids, as `compareDocs` gives it. */
  aligned: Obj;
}

const NO = {
  prose: "Description text can't be saved in the app.",
  removed: "A removed document can't be saved in the app.",
  left: "This isn't in the file any more, so it can't be saved in the app.",
  world: 'It points at something only this world has.',
  unknown: "It can't be told which part of this file it is.",
  gear: "It comes from a compendium's item, so it can't be saved in the app.",
};

// --- What only one world has -----------------------------------------------------

const DOCUMENTS =
  '(?:Actor|Item|JournalEntry|RollTable|Scene|Macro|Playlist|Cards|Folder|User|Adventure|Combat|ChatMessage)';
/** Names something in a world, or a file in a world's folder. */
const OF_WORLD = new RegExp(
  [
    String.raw`\bCompendium\.world\.`,
    String.raw`@Compendium\[\s*world\.`,
    String.raw`@${DOCUMENTS}\[`,
    String.raw`(?<![\w.-])${DOCUMENTS}\.[A-Za-z0-9]{16}\b`,
    // Only a text that is a path may have a space in it.
    String.raw`^(?:\.?\/)?worlds\/[^/]+\/`,
    String.raw`(?<![\w./%-])(?:\.?\/)?worlds\/[^\s/"'<>()]+\/`,
  ].join('|'),
);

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

// --- Its ids ---------------------------------------------------------------------

/** The build's id for each part of `aligned`, by its path there. */
const builtIds = ({ versions, aligned }: Compared): Map<string, string> =>
  new Map(
    samePlaces(versions.file ?? {}, aligned).map(([was, now]) => [
      pathKey(now),
      was.at(-1)!.id,
    ]),
  );

/** The id of a part that's kept from Foundry. One that was kept before has it. */
function keptId({ world, built }: Compared, path: PartPath): string {
  const { id } = path.at(-1)!;
  if (isKept(id)) return id;
  const of = [world.key, world.since, built._id, pathKey(path)];
  return KEPT + textHash(JSON.stringify(of)).slice(0, 16 - KEPT.length);
}

/** The id in the build of a part of Foundry's. One in a part that's kept has its own. */
const idOf = (v: Compared, ids: Map<string, string>, path: PartPath): string =>
  ids.get(pathKey(path)) ??
  (path.length > 1 && !ids.has(pathKey(path.slice(0, -1)))
    ? path.at(-1)!.id
    : keptId(v, path));

/** Foundry's document with the build's ids, and the links in it following. */
function asBuilt(v: Compared, foundry: Obj, ids: Map<string, string>): Obj {
  const full = structuredClone(foundry);
  // What Foundry hasn't got may still be named there, so it's in it meanwhile.
  const absent: PartPath[] = [];
  const fill = (holder: Obj, ours: Obj, at: PartPath): void => {
    for (const p of partsIn(ours)) {
      const path = [...at, p];
      const theirs = partAt(holder, [p]);
      if (theirs) {
        if (p.kind === 'items') fill(theirs, p.data, path);
        continue;
      }
      absent.push(path);
      const isList = Array.isArray(valueAt(ours, HELD[p.kind]));
      putPart(holder, p, structuredClone(p.data), isList ? [] : {});
    }
  };
  fill(full, v.aligned, []);
  const renamed = new Map<Obj, string>();
  const name = (holder: Obj, at: PartPath): void => {
    for (const p of partsIn(holder)) {
      const path = [...at, p];
      renamed.set(p.data, idOf(v, ids, path));
      if (p.kind === 'items') name(p.data, path);
    }
  };
  name(full, []);
  const out = withIds(full, renamed);
  for (const path of absent) {
    const now = path.map(({ kind }, i) => ({
      kind,
      id: idOf(v, ids, path.slice(0, i + 1)),
    }));
    putPart(partAt(out, now.slice(0, -1))!, now.at(-1)!, undefined, {});
  }
  return out;
}

// --- Its values ------------------------------------------------------------------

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
 * name: the old ones out, and the rest of what Foundry made of them in. `form`:
 * `built` as Foundry stores it.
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

// --- Making one ------------------------------------------------------------------

/** `ids`: `builtIds`. `foundry`: Foundry's document, or as much of it as is to be saved. */
function make(
  d: Difference | Added,
  v: Compared,
  foundry: Obj,
  ids: Map<string, string>,
): SavedEdit | { no: string } {
  const { world, built, versions } = v;
  const paths = 'paths' in d ? d.paths : [];
  const last = d.part.at(-1);
  const whole = !paths.length;
  if (whole && !last) return { no: d.foundry === null ? NO.removed : NO.left };

  const there = asBuilt(v, foundry, ids);
  const path = d.part.map(({ kind }, i) => ({
    kind,
    id: idOf(v, ids, d.part.slice(0, i + 1)),
  }));
  /** `built`, and the item in it that the part is in. */
  const holders = [built];
  const part: EditStep[] = [];
  for (const [i, { kind, id }] of path.entries()) {
    const link = i ? keptBy(holders[i]) : null;
    if (link && !covers(link, HELD[kind])) return { no: NO.gear };
    const [own, theirs] = [holders[i], partAt(there, path.slice(0, i))].map(
      (holder) =>
        holder && partsIn(holder).find((p) => p.kind === kind && p.id === id),
    );
    const isAdded = whole && i === path.length - 1;
    const shown = own ?? (isAdded ? theirs : undefined);
    if (!shown) return { no: link ? NO.gear : NO.unknown };
    part.push({ kind, id, type: shown.type, name: shown.name });
    if (own && theirs && kind === 'items') holders.push(own.data);
  }
  const mine = partAt(built, path);
  const theirs = partAt(there, path);
  const form = partAt(versions.plain ?? versions.file ?? {}, path);
  const docType = String(holders.at(-1)!.type ?? '');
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
    changes = changesOf(paths, mine, theirs);
    if (form) changes.push(...olderFields(mine, form, last, docType, changes));
  }

  const own = new RegExp(
    `\\bCompendium\\.[\\w-]+\\.[\\w-]+\\.(?=[A-Za-z]+\\.${String(built._id)}\\b)`,
    'g',
  );
  changes = changes.map((c) => ({
    ...c,
    now: eachText(c.now, (text) => text.replace(own, HERE)),
  }));
  if (isOfWorld(changes.map((c) => c.now))) return { no: NO.world };

  const said = JSON.stringify(changes);
  const says = JSON.stringify(changes.map((c) => c.now ?? null));
  // What an activity has under `effects` only names some.
  const inside = partIds([last?.kind === 'items' ? theirs : undefined]);
  if (last) inside.add(part.at(-1)!.id);
  const needs = [...partIds([there])].filter(
    (id) => isKept(id) && names(says, id) && !(whole && inside.has(id)),
  );
  const read = markParts(built);
  const marks = holders.map((holder, i) => {
    const all = read(holder);
    const kinds = new Set(
      all.filter((m) => names(said, m.id)).map((m) => m.kind),
    );
    if (part[i]) kinds.add(part[i].kind);
    return all.filter((m) => kinds.has(m.kind));
  });
  const wholeWhat = !theirs
    ? 'Removed in Foundry'
    : 'what' in d || mine
      ? 'Kept from Foundry'
      : 'Added in Foundry';
  const { sent } = versions;
  const from =
    whole && theirs && !mine && sent
      ? markParts(sent)(partAt(sent, d.part.slice(0, -1)) ?? {}).find(
          (m) => partKey(m) === partKey(last!),
        )
      : undefined;
  return {
    id: textHash(JSON.stringify([d.doc, part, paths, marks])),
    at: new Date().toISOString(),
    doc: d.doc,
    part,
    worlds: last
      ? { [world.key]: { since: world.since, ids: d.part.map((p) => p.id) } }
      : {},
    heading: d.heading,
    what: !whole && 'what' in d ? d.what : wholeWhat,
    value: d.foundry,
    changes,
    marks,
    ...(from && { from }),
    ...(needs.length && { needs }),
  };
}

/**
 * A difference as an edit to save, or why it can't be. `on`: the edits its
 * document has on it. A change in a part that one of them put in is a change of
 * that edit, and a part that's in Foundry though one took it out takes its place.
 * `beside`: what's saved along with it. Two changes in such a part are one edit,
 * the same for both, as the later of two would take the other's place.
 */
export function editOf(
  d: Difference | Added,
  v: Compared,
  on: readonly SavedEdit[] = [],
  beside: readonly (Difference | Added)[] = [],
): SavedEdit | { no: string } {
  if ('prose' in d && d.prose) return { no: NO.prose };
  const foundry = v.versions.foundry ?? {};
  const ids = builtIds(v);
  const pathsOf = (o: Difference | Added) => ('paths' in o ? o.paths : []);
  const paths = pathsOf(d);
  const its = on.filter((e) => e.doc === d.doc && isWhole(e));

  const steps = d.part.map((_, i) => d.part.slice(0, i + 1));
  const part = steps.find((p) => isKept(ids.get(pathKey(p)) ?? ''));
  const holding =
    part &&
    its.find(
      (e) => isAdding(e) && e.part.at(-1)!.id === ids.get(pathKey(part)),
    );
  if (holding) {
    // Not the others of it, which are saved when they're picked.
    const of = pathKey(part);
    const saved = beside.filter(
      (o) =>
        o.id !== d.id &&
        o.doc === d.doc &&
        pathKey(o.part.slice(0, part.length)) === of,
    );
    const taken = takeUnits(
      v.aligned,
      foundry,
      [d, ...saved].map((o) => ({ part: o.part, paths: pathsOf(o) })),
    );
    const data = partAt(taken, part);
    if (!data)
      return {
        ...holding,
        changes: [{ path: '', was: undefined, now: undefined }],
      };
    const { heading, what, from } = holding;
    const shown = shownPart(part.at(-1)!.kind, data);
    const all = { id: d.id, doc: d.doc, part, heading, foundry: shown };
    const got = make(all, v, taken, ids);
    return 'no' in got ? got : { ...got, what, ...(from && { from }) };
  }

  const key = pathKey(d.part);
  if (!paths.length && d.part.length && !ids.has(key)) {
    const gone = its.find(
      (e) => !e.changes[0].now && pathKey(pathIn(e, v) ?? []) === key,
    );
    const was = gone && placeOf(v.built, markParts(v.built), gone);
    if (was) ids.set(key, was.path.at(-1)!.id);
  }
  return make(d, v, foundry, ids);
}

// --- In words --------------------------------------------------------------------

/**
 * A saved edit's value and the file's own, in words, as they are in this build:
 * another field of the same value can have changed since it was saved, and the
 * edit still be used. null: nothing. undefined: it can't be told. `aside`: it
 * isn't on the build, so it only has the value it was saved with.
 */
export function wordsNow(
  e: SavedEdit,
  { built, versions }: InWorld,
  aside: boolean,
): { saved?: string | null; file?: string | null } {
  const { file } = versions;
  const plain = versions.plain ?? file;
  const saved = aside ? { saved: e.value } : {};
  const place = placeOf(built, markParts(built), e);
  if (!place || !file || !plain) return saved;
  const { path } = place;
  const kind = path.at(-1)?.kind ?? null;
  const [on, own] = [partAt(file, path), partAt(plain, path)];
  if (isWhole(e)) {
    // The file may have one like it by now.
    if (aside) return saved;
    const isGone = !e.changes[0].now;
    if (isGone ? on : !on) return {};
    return {
      saved: on ? shownPart(kind, on) : null,
      file: own ? shownPart(kind, own) : null,
    };
  }
  if (!on || !own) return saved;
  const holds = kind === null || kind === 'items';
  const item = path.findLastIndex((p) => p.kind === 'items');
  const holder = partAt(plain, path.slice(0, item + 1));
  const unit = (at: string) =>
    unitOf(String(holder?.type ?? ''), kind, at, own.type);
  const paths = [
    ...new Set([on, own].flatMap((d) => pathsIn(d, holds, new Set()))),
  ].filter(
    (at) =>
      unit(at).label === e.what && e.changes.some((c) => overlaps(c.path, at)),
  );
  if (!paths.length) return saved;
  const { key } = unit(paths[0]);
  const words = valuesOf(on, own, key, paths, new Set(), holds);
  return { saved: words.foundry, file: words.file, ...saved };
}
