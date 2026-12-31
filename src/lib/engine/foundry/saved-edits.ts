/**
 * engine/foundry/saved-edits.ts: one of Foundry's values kept in the app, so
 * every later build of the book has it, in any world: what an edit is, the list
 * of a book's, and the file they're in. make-edit.ts makes one of a difference,
 * apply-edits.ts puts them on a build.
 *
 * WHICH PART AN EDIT IS OF
 *   The exporter's ids follow position, and Foundry's mean something only in one
 *   world: the same id can be of different parts in two builds or two worlds. So
 *   a part is told by the build it was saved from: its id, type and name there,
 *   and marks of the parts beside it (doc-parts.ts), paired as two builds are.
 *   When that doesn't settle it, the edit is set aside. `worlds` has Foundry's
 *   ids, and is only read for that world.
 *   A part kept from Foundry gets an id of its own, `KEPT` and a hash, which no
 *   build makes. Other worlds then have it by that id too.
 *
 * TAKING THEM BACK
 *   An update that saves some notes what that did to the list (`editsDone`), and
 *   its Undo has the list as it was (`undoneEdits`). What was saved again, cut or
 *   removed since is told by its content and time, and stays as it is now.
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { valueHash } from '../intake/state.ts';
import {
  findMarked,
  partKey,
  type PartKind,
  type PartMark,
} from './doc-parts.ts';
import { HELD, plainValue } from './doc-values.ts';

/** A step to the part, as the build has it. */
export interface EditStep {
  kind: PartKind;
  id: string;
  type: string;
  name: string;
}

export interface EditChange {
  /** Within the part; '': the whole part. */
  path: string;
  /** undefined: isn't there. */
  was: unknown;
  /** With the ids of the build it was saved from. */
  now: unknown;
}

export interface SavedEdit {
  /** The same for the same part and paths of the same build. */
  id: string;
  at: string;
  /** `docKey`. */
  doc: string;
  /** The entry it was saved from. */
  row?: string;
  /** Outermost first; [] for the document itself. */
  part: EditStep[];
  /** Foundry's ids for `part`, by the key of each world it was saved from. */
  worlds: Record<string, { since: string; ids: string[] }>;
  heading: string;
  what: string;
  /** What Foundry had, in words; null: nothing. */
  value: string | null;
  changes: EditChange[];
  /** The parts of the document, and of the item in it that the edit is in, as the build had them. */
  marks: PartMark[][];
  /** A kept part that left the file: what the last send had of it. A world that was sent the same has it by that. */
  from?: PartMark;
  /** Ids of kept parts that `now` names. Without them it would point at nothing. */
  needs?: string[];
}

/** A world an entry is compared with. `since`: the last send that gave the document's parts their ids there. */
export interface World {
  key: string;
  since: string;
}

export const KEPT = 'kept';
/** Whether a part's id is one it got when it was kept from Foundry. */
export const isKept = (id: string): boolean =>
  id.length === 16 && id.startsWith(KEPT);

/** Whether it's of a whole part, and whether it puts one in that the build hasn't. */
export const isWhole = (e: SavedEdit): boolean => e.changes[0]?.path === '';
export const isAdding = (e: SavedEdit): boolean =>
  isWhole(e) && isKept(e.part.at(-1)!.id);

/** Whether `text` names an id. A shorter one is no link's. */
export const names = (text: string, id: string): boolean =>
  id.length === 16 && text.includes(id);

/** Foundry's ids for its part in a world, when it was saved from that one and nothing gave the parts others since. */
export function idsIn(e: SavedEdit, world: World): string[] | undefined {
  const known = e.worlds[world.key];
  return known?.since === world.since ? known.ids : undefined;
}

// --- Set aside -------------------------------------------------------------------

/** Whether one that's set aside is so for a part it names that isn't saved any more, or is set aside for that itself; else the file changed. `edits`: the book's. */
function lacksPart(
  e: SavedEdit,
  edits: readonly SavedEdit[],
  asked: ReadonlySet<string> = new Set(),
): boolean {
  return (e.needs ?? []).some((id) => {
    if (asked.has(id)) return false;
    const its = edits.find((o) => isAdding(o) && o.part.at(-1)!.id === id);
    return !its || lacksPart(its, edits, new Set([...asked, id]));
  });
}

/** Why one that's set aside isn't used. `edits`: the book's. */
export const whyAside = (e: SavedEdit, edits: readonly SavedEdit[]): string =>
  lacksPart(e, edits)
    ? "Not used: it needs something that isn't saved in the app any more."
    : 'Not used: the file changed since.';

/** The same of several, as a build, a send or an update says it; none: ''. */
export function asideNote(
  aside: readonly SavedEdit[],
  edits: readonly SavedEdit[],
): string {
  const named = (of: SavedEdit[]) =>
    of.map((e) => `${e.heading} (${e.what})`).join(', ');
  const lacking = aside.filter((e) => lacksPart(e, edits));
  const outdated = aside.filter((e) => !lacking.includes(e));
  return [
    outdated.length &&
      `The file has changed since these were saved from Foundry, so they weren't used: ${named(outdated)}.`,
    lacking.length &&
      `These were saved from Foundry and need something that isn't saved in the app any more, so they weren't used: ${named(lacking)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

// --- In words --------------------------------------------------------------------

/** The document's name, then what the edit is in there. */
const namesIn = (e: SavedEdit): string[] => e.heading.split(' › ');

/** What it is, shown under the part of the entry called `under`: "Range 60 feet away", or "Flare: Range 60 feet away" when it's in something there. */
export function editText(e: SavedEdit, under = ''): string {
  const names = namesIn(e);
  const where = names.slice(names.lastIndexOf(under) + 1).join(' › ');
  if (!isWhole(e))
    return `${where && `${where}: `}${e.what} ${e.value ?? 'removed'}`;
  const name = where || under;
  if (!e.changes[0].now) return `without ${name}`;
  return `${name} ${e.from ? 'kept' : 'added'}${e.value ? `: ${e.value}` : ''}`;
}

/** Which of an entry's parts, by name, it's shown under: the innermost its heading names; undefined when that doesn't say. */
export function partOfEdit<P extends { name: string }>(
  e: SavedEdit,
  parts: readonly P[],
): P | undefined {
  for (const name of namesIn(e).reverse()) {
    const called = parts.filter((p) => p.name === name);
    if (called.length) return called.length === 1 ? called[0] : undefined;
  }
  return undefined;
}

// --- The list of them ------------------------------------------------------------

export const overlaps = (a: string, b: string): boolean =>
  a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

/** Whether `e` is of the part `next` is of, or of one in it, by the marks each has of its build. */
const isIn = (e: SavedEdit, next: SavedEdit): boolean =>
  e.doc === next.doc &&
  next.part.every((step, i) => {
    const own = e.part[i];
    if (!own || own.kind !== step.kind) return false;
    if (isKept(own.id) || isKept(step.id)) return own.id === step.id;
    const now = findMarked(next.marks[i] ?? [], e.marks[i] ?? []);
    return now.get(partKey(own))?.id === step.id;
  });

/** Whether it changes nothing: Foundry has the file's own value again. */
const saysNothing = (e: SavedEdit): boolean =>
  e.changes.every(({ was, now }) => {
    // Which effect a button applies is told by nothing but an id.
    const ids = new Set(JSON.stringify([was, now]).match(/[A-Za-z0-9]{16}/g));
    return plainValue(was, ids) === plainValue(now, ids);
  });

/**
 * The edits after a change. An added one takes the place of what earlier ones say
 * of the same values, whichever world each is from, and with the file's own value
 * it only takes them away. One that stays for the rest of a value shows it as it
 * is there now. `undo`: first take back what an update did.
 */
export function changedEdits(
  edits: readonly SavedEdit[],
  {
    add = [],
    remove = [],
    undo,
  }: {
    add?: readonly SavedEdit[];
    remove?: readonly string[];
    undo?: EditsUndo;
  },
): SavedEdit[] {
  const from = undo ? undoneEdits(edits, undo).edits : edits;
  let out = from.filter((e) => !remove.includes(e.id));
  for (const next of add) {
    let { worlds } = next;
    out = out.flatMap((e) => {
      if (!isIn(e, next)) return [e];
      const isSame = e.part.length === next.part.length;
      if (!isSame) return isWhole(next) ? [] : [e];
      worlds = { ...e.worlds, ...worlds };
      if (isWhole(next)) return [];
      const changes = e.changes.filter(
        (c) => !c.path || !next.changes.some((n) => overlaps(c.path, n.path)),
      );
      if (!changes.length) return [];
      const isCut = changes.length < e.changes.length;
      const { value } = isCut && e.what === next.what ? next : e;
      return [{ ...e, changes, value }];
    });
    if (!saysNothing(next)) out.push({ ...next, worlds });
  }
  return out;
}

/**
 * What adding `add` to `before` came to, when the app has `after` now. `saved`:
 * the ids of those it holds, which are fewer when several became one. `taken`:
 * how many of `before` went, as Foundry has the file's own value there again;
 * `cut`: how many stay for the values where it hasn't.
 */
export function savedOf(
  add: readonly SavedEdit[],
  before: readonly SavedEdit[],
  after: readonly SavedEdit[],
): { saved: string[]; taken: number; cut: number } {
  const held = add.filter((e) => after.some((a) => a.id === e.id));
  const now = new Map(after.map((e) => [e.id, JSON.stringify(e.changes)]));
  const others = changedEdits(before, { add: held }).filter(
    (e) => !held.some((h) => h.id === e.id),
  );
  const left = others.filter((e) => now.has(e.id));
  return {
    saved: held.map((e) => e.id),
    taken: others.length - left.length,
    cut: left.filter((e) => now.get(e.id) !== JSON.stringify(e.changes)).length,
  };
}

// --- Taking back what an update did ----------------------------------------------

/** What an update did to the list. */
export interface EditsDone {
  /** `editStamp` of those it saved, by id; '' when that isn't known. */
  saved: Record<string, string>;
  /** Those it took out, or left less of, as they were. */
  was: {
    edit: SavedEdit;
    /** `editStamp` of what it left of it; null: nothing. */
    left: string | null;
    /** Ids of those in `saved` that did it; none when Foundry had the file's own value again. */
    by: string[];
  }[];
  /** The ids of the whole list before it: an entry's hash goes by the order. */
  order: string[];
}

/** The same, to take back. `at`: the update's time, which what was saved since is later than. */
export interface EditsUndo extends EditsDone {
  at: string;
  /** The documents, by `docKey`, whose edits stay as they are. */
  stay?: string[];
}

/** What an edit is and when it was saved, but not `worlds`, whose keys can change by themselves (world-merge.ts). */
const editStamp = ({ worlds: _, ...e }: SavedEdit): string => valueHash(e);

/** Whether saving `next` leaves less of `e`, or nothing. */
function lessens(next: SavedEdit, e: SavedEdit): boolean {
  if (e.doc !== next.doc) return false;
  const now = changedEdits([e], { add: [next] }).find((o) => o.id === e.id);
  return !now || editStamp(now) !== editStamp(e);
}

/** What adding `add` to `before` did, when the app has `after` now; undefined for nothing. */
export function editsDone(
  add: readonly SavedEdit[],
  before: readonly SavedEdit[],
  after: readonly SavedEdit[],
): EditsDone | undefined {
  const now = new Map(after.map((e) => [e.id, e]));
  /** What there is of one now. Another can have its id, but not its time. */
  const leftOf = (e: SavedEdit): string | null => {
    const left = now.get(e.id);
    return left?.at === e.at ? editStamp(left) : null;
  };
  const saved = Object.fromEntries(
    add.flatMap((e) => {
      const left = leftOf(e);
      return left === null ? [] : [[e.id, left]];
    }),
  );
  const was = before.flatMap((edit) => {
    const by = add.filter((e) => lessens(e, edit)).map((e) => e.id);
    if (!by.length) return [];
    const left = leftOf(edit);
    return [{ edit, left, by: by.filter((id) => id in saved) }];
  });
  if (!Object.keys(saved).length && !was.length) return undefined;
  return { saved, was, order: before.map((e) => e.id) };
}

/**
 * The edits with what an update did taken back: `out`, how many it saved that go,
 * `back`, how many earlier ones are as they were, and `stayed`, how many it saved
 * that stay for their document. One that isn't as the update left it stays too,
 * and nothing is put back over it, or over one saved since. Done twice, it's the
 * same as once.
 */
export function undoneEdits(
  edits: readonly SavedEdit[],
  { at, saved, was, order, stay = [] }: EditsUndo,
): { edits: SavedEdit[]; out: number; back: number; stayed: number } {
  const isIts = (e: SavedEdit): boolean =>
    Object.hasOwn(saved, e.id) &&
    (saved[e.id] ? saved[e.id] === editStamp(e) : e.at <= at);
  const its = edits.filter(isIts);
  const out = new Set(
    its.filter((e) => !stay.includes(e.doc)).map((e) => e.id),
  );
  const rest = edits.filter((e) => !out.has(e.id));
  const back = was
    .filter(({ edit, left, by }) => {
      const now = rest.find((e) => e.id === edit.id);
      return (
        !stay.includes(edit.doc) &&
        by.every((id) => out.has(id)) &&
        (now ? editStamp(now) : null) === left &&
        !rest.some((e) => e.at > at && (lessens(e, edit) || lessens(edit, e)))
      );
    })
    .map(({ edit }) => edit);
  const got = rest.filter((e) => !back.some((b) => b.id === e.id));
  for (const edit of back) {
    const place = order.indexOf(edit.id);
    const isBefore = (e: SavedEdit) =>
      order.includes(e.id) && order.indexOf(e.id) < place;
    const next = got.findIndex((e) => !isBefore(e));
    got.splice(next < 0 ? got.length : next, 0, edit);
  }
  return {
    edits: got,
    out: out.size,
    back: back.length,
    stayed: its.length - out.size,
  };
}

// --- Its file --------------------------------------------------------------------

const isText = (v: unknown): v is string => typeof v === 'string';
const isListOf = (v: unknown, is: (one: unknown) => boolean): boolean =>
  Array.isArray(v) && v.every(is);
const isStep = (s: unknown): boolean =>
  isObj(s) &&
  isText(s.kind) &&
  Object.hasOwn(HELD, s.kind) &&
  [s.id, s.type, s.name].every(isText);
const isMark = (m: unknown): boolean => isStep(m) && isText((m as Obj).holds);

/** Whether a build can use it: one that breaks would stop every build of the book. */
function isEdit(e: unknown): e is SavedEdit {
  if (!isObj(e)) return false;
  const { part, changes } = e;
  const isChange = (c: unknown): boolean =>
    isObj(c) &&
    isText(c.path) &&
    // A whole part stands alone, and is one or nothing.
    (c.path !== '' ||
      ((changes as unknown[]).length === 1 &&
        (part as unknown[]).length > 0 &&
        [c.was, c.now].every((v) => v === undefined || isObj(v))));
  const isWorld = (w: unknown): boolean =>
    isObj(w) &&
    isText(w.since) &&
    isListOf(w.ids, isText) &&
    (w.ids as unknown[]).length === (part as unknown[]).length;
  return (
    [e.id, e.at, e.doc, e.heading, e.what].every(isText) &&
    (e.row === undefined || isText(e.row)) &&
    (e.value === null || isText(e.value)) &&
    isListOf(part, isStep) &&
    isListOf(changes, isChange) &&
    (changes as unknown[]).length > 0 &&
    isListOf(e.marks, (level) => isListOf(level, isMark)) &&
    (e.from === undefined || isMark(e.from)) &&
    (e.needs === undefined || isListOf(e.needs, isText)) &&
    isObj(e.worlds) &&
    Object.values(e.worlds).every(isWorld)
  );
}

export const editsText = (edits: readonly SavedEdit[]): string =>
  `${JSON.stringify({ version: 1, edits }, null, 2)}\n`;

export const isEditsDone = (d: unknown): d is EditsDone =>
  isObj(d) &&
  isObj(d.saved) &&
  Object.values(d.saved).every(isText) &&
  isListOf(
    d.was,
    (w) =>
      isObj(w) &&
      isEdit(w.edit) &&
      (w.left === null || isText(w.left)) &&
      isListOf(w.by, isText),
  ) &&
  isListOf(d.order, isText);

/** What changes the list, as it comes over the wire. */
export const isChange = (c: Obj): boolean =>
  (c.add === undefined || isListOf(c.add, isEdit)) &&
  (c.remove === undefined || isListOf(c.remove, isText)) &&
  (c.undo === undefined ||
    (isEditsDone(c.undo) &&
      isText((c.undo as unknown as Obj).at) &&
      ((c.undo as EditsUndo).stay === undefined ||
        isListOf((c.undo as EditsUndo).stay, isText))));

/** The edits a file holds. Throws when it doesn't hold them whole: building without one would undo it in Foundry. */
export function parseEdits(text: string): SavedEdit[] {
  const file: unknown = JSON.parse(text);
  if (!isObj(file) || file.version !== 1 || !isListOf(file.edits, isEdit))
    throw new Error("It isn't a list of saved edits.");
  return file.edits as SavedEdit[];
}
