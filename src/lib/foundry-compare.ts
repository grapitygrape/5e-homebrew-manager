/**
 * lib/foundry-compare.ts: what differs for an entry between the file, the last
 * send and what a world's compendia have. "Update in Foundry" lists it for one
 * (lib/foundry-update.ts), and a send looks at all that go (lib/foundry-keep.ts).
 * Nothing here writes anything.
 *
 * FLOW
 *   Build the entries' documents for this world (`buildForWorld`) → read their
 *   log lines and copies → have Foundry put all of them in the form it stores,
 *   and hand over what it has (`packRead`) → compare (engine/foundry/entry-merge.ts),
 *   the documents of an entry together.
 *
 * MANY ENTRIES
 *   There is one build and one look at what the world has. The documents are read
 *   a slice at a time, and it gives way to the page in between. A document is
 *   told by its own copy, whichever entry it went with. What can't be compared
 *   (Foundry can't read the file's version, a copy can't be read) is in
 *   `problems`, and the rest goes on; for one entry it's an error. A slice that
 *   can't be read is halved until the document it is about is alone. Only a world
 *   that doesn't answer at all stops it.
 *
 * A document the last update lost (engine/foundry/entry-undo.ts), of this entry
 * or of another that shares it, or that a send lost (lib/foundry-hold.ts), isn't
 * the creator's removal: it's named in
 * `lost`, and nothing of it is listed. While another entry's undo file that may
 * have it can't be read, nobody can tell: it's listed as removed, with no pick.
 * One Foundry has but can't read isn't gone either: that stops the comparison.
 *
 * WHAT A REPLACE LOSES OF A LOST DOCUMENT
 *   Its edits (`drops`), unless an Undo can bring back that very version as
 *   things stand now: of an entry that's in the file, at least as new as the
 *   loss, and with every compendium it writes to in Foundry (`undoNow`). Nothing
 *   looks ahead to what a send will make. While an undo file that may have it
 *   can't be read, that isn't known: it counts as lost, and is `unread`. The
 *   cards and the Send to Foundry page all go by `lost` and `drops`.
 *
 * The file's side has the edits saved from Foundry on it. One that's set aside,
 * as the file has something else there now, isn't in it: its difference is under
 * both, with Foundry's picked. The last send had the edit, so it would read as
 * only the file's change, and an update would take the creator's own value away.
 *
 * REUSE NOTES
 *   `look` is `compareEntry` with what an update needs besides, and `lookRows` is
 *   the same for many; `readPack` reads any compendium in slices an answer can carry;
 *   `editFrom` makes an edit to save of what a comparison lists, and `editsFrom` of
 *   several, without building anything.
 */
import {
  getEntryUndo,
  getLostDocs,
  getSendLog,
  getSentCopies,
} from '#lib/api/index.ts';
import type {
  Added,
  Difference,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import {
  compareDocs,
  unstamped,
  type EntryDoc,
} from '#lib/engine/foundry/entry-merge.ts';
import {
  inEffect,
  isLost,
  isUuidOf,
  lastWent,
  mayBeLost,
  type EntryUndo,
  type LostDoc,
  type WorldLosses,
} from '#lib/engine/foundry/entry-undo.ts';
import {
  idsSpent,
  isAbout,
  partsHere,
  type InWorld,
} from '#lib/engine/foundry/apply-edits.ts';
import { editOf, wordsNow } from '#lib/engine/foundry/make-edit.ts';
import type { FieldSet, RecordRef } from '#lib/engine/foundry/json-edit.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import {
  inModule,
  type Present,
  type SentLine,
  type WorldLog,
  type WorldRef,
} from '#lib/engine/foundry/send-log.ts';
import {
  docKey,
  goingDocuments,
  listsSpells,
  reachOf,
  type Reach,
  type SendRow,
} from '#lib/engine/foundry/send-rows.ts';
import {
  idsSince,
  type PackCopies,
  type SentCopy,
} from '#lib/engine/foundry/sent-copies.ts';
import {
  emptyOverlay,
  type IntakeOverlay,
} from '#lib/engine/intake/overlay.ts';
import { textHash, valueHash } from '#lib/engine/intake/state.ts';
import {
  FOUNDRY_TYPES,
  writeBatches,
  type ExportedDocument,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  apiIo,
  buildForWorld,
  type ExportIo,
  type ExportRequest,
} from '#lib/foundry-export.ts';
import { heldIn, SENDS, type Held } from '#lib/engine/foundry/held-docs.ts';
import {
  packsIn,
  readPresent,
  sendBook,
  type SendBook,
} from '#lib/foundry-send.ts';
import { errorText, plural, type Obj } from '#lib/util.ts';

export interface EntryTarget {
  file: string;
  clientId: string;
  world: WorldRef;
  /** The entry's row id. */
  row: string;
}

/** Several entries, by row id, or the whole book. */
export interface RowsTarget extends Omit<EntryTarget, 'row'> {
  rows: ReadonlySet<string> | 'all';
}

/** The edits in a document that only the app still has. One it can't tell the edits of has differences `under` 'unknown'. */
interface Drops {
  differences: Difference[];
  added: Added[];
}

export interface EntryComparison {
  target: EntryTarget;
  differences: Difference[];
  /** Parts someone added in Foundry. They stay; nothing is picked for them. */
  added: Added[];
  /** The edits saved from Foundry of its documents: those the file's side has on it, and those it hasn't, as what they were of isn't there any more. */
  edits: SavedEdit[];
  aside: SavedEdit[];
  /** Foundry has a document of it that no copy was kept of, so nothing says who changed what. */
  noCopy: boolean;
  /**
   * Documents an update or a send (`bySend`) took out without meaning to, by `docKey`.
   * `row`: the other entry whose update it was. `undo`: an Undo, of that entry or
   * this one, can put it back as things stand; 'stuck': not while a compendium it
   * writes to is missing in Foundry. Without it, none has it. `unread`: that isn't
   * known, as these undo files may have it and can't be read. `drops`: its edits,
   * which replacing it counts as lost; `keptBy`: the entry whose Undo keeps them
   * instead (see WHAT A REPLACE LOSES).
   */
  lost: {
    key: string;
    name: string;
    row?: string;
    bySend?: true;
    undo?: 'can' | 'stuck';
    unread?: string[];
    drops?: Drops;
    keptBy?: string;
  }[];
  /** Missing in Foundry, and an update of another entry may have lost them: its undo file can't be read now. Their removal has no pick. `files`: the paths of those that may have it. */
  unsure: { key: string; name: string; files: string[] }[];
  /** Of Foundry's documents, to tell whether they changed since. */
  foundry: string;
  /** Each document's versions, by `docKey`. */
  docs: Record<string, Versions>;
  /** For `editFrom`, by `docKey`: the file's documents as the exporter made them, and as they were compared. */
  unedited: Record<string, Obj>;
  aligned: Record<string, Obj | null>;
  /** The send that gave each document's parts the ids they have in Foundry, by `docKey` (`idsSince`). */
  since: Record<string, string>;
  /** Its record in the file, its own document and the compendium that's in; not there for one that isn't a single record. */
  entry?: RecordRef & { doc: string; pack: string };
  /** What of `differences` can go into the file, once that was tried (lib/foundry-file.ts). */
  inFile?: { ids: string[]; sets: FieldSet[] }[];
}

/** Documents compared together: an entry's own with those they bring along, or one that goes along with many (`row` ''). */
interface DocGroup {
  row: string;
  keys: string[];
}

/** Entries as they stand in a world, with what writing them needs. */
export interface LookedRows {
  /** By row id. */
  comparisons: Map<string, EntryComparison>;
  /** What couldn't be compared, and why; no row for a document that goes along with many. */
  problems: { row?: string; name: string; why: string }[];
  /** Those that could be. A document can be in more than one. */
  groups: DocGroup[];
  /** Of all of them, by id. */
  differences: Map<string, Difference>;
  /** What each group's comparison came to. */
  compared: Map<DocGroup, ReturnType<typeof compareDocs>>;
  /** What only Foundry has, by id; writing over a document takes it out. */
  added: Map<string, Added>;
  /** The entries of the build, by row id. */
  rows: Map<string, SendRow>;
  /** Those missing that an update may have lost, by `docKey`: the undo files that may have each, and can't be read. */
  unsure: ReadonlyMap<string, string[]>;
  /** The documents an update or a send lost; `row`: whose undo has it, when that's another entry's. */
  lost: Record<string, LostDoc & { row?: string; bySend?: true }>;
  /** Of those lost, with edits: what writing the file's version counts as lost (see WHAT A REPLACE LOSES). */
  drops: ReadonlyMap<string, Drops>;
  /** Of those lost, with edits that an Undo can bring back as things stand: the entry whose Undo, by row id. */
  keptBy: ReadonlyMap<string, string>;
  /** What an Undo can do for a lost one as things stand, on the card of the entry `row`: `lost[]` of its comparison has the same. */
  undoFor: (
    key: string,
    row: string,
  ) => Promise<Pick<EntryComparison['lost'][number], 'undo' | 'unread'>>;
  /** With `behind`: what's there that isn't the file's, and that no line or copy tells of. One that can't be read has no name. */
  strangers: ReadonlySet<string>;
  docs: Record<string, EntryDoc>;
  files: Record<string, Obj | null>;
  /** Where each type's documents are, or would be (`standIn`). */
  packs: Record<string, string>;
  /** The types the world has a compendium for. */
  there: Set<string>;
  /** The copies as they were kept, by `docKey`; null: none. */
  copies: Record<string, SentCopy | null>;
  /** Of those, the ones that count: none that's older than its line. */
  counts: Record<string, SentCopy | null>;
  /** `lastWent` of each. */
  went: Record<string, string>;
  /** `idsSince` of each; without a copy, when it last went. */
  since: Record<string, string>;
  log: WorldLog | undefined;
}

/** An entry as `compareEntry` finds it, with what an update of it needs. */
export interface Looked extends LookedRows {
  comparison: EntryComparison;
  /** The last update that wrote anything. */
  undo: EntryUndo | null;
  line: SentLine | undefined;
}

/** What a look starts from. */
export interface Readings {
  book: SendBook;
  edits: SavedEdit[];
  overlay: IntakeOverlay;
  log: WorldLog | undefined;
  present: Present;
}

/** For a compendium the world never had, so links into it can be told and mended once it's there. */
const standIn = (key: string): string => `new.${key}`;

export const split = (key: string): [type: string, id: string] => {
  const at = key.indexOf('|');
  return [key.slice(0, at), key.slice(at + 1)];
};

/** The compendia an undo writes to: of what its update changed, and of what one before it lost. */
const putsBackIn = (of: EntryUndo): string[] => [
  ...Object.keys(of.wrote).flatMap((key) =>
    of.before[key] ? [of.packs[split(key)[0]]] : [],
  ),
  ...Object.values(of.lost).map((l) => l.pack),
];

/** What an entry's Undo does as things stand. */
interface UndoNow {
  /** What a send took out of it since its last update, by `docKey`: the first press puts that back. */
  first: ReadonlySet<string>;
  /** What its last update's undo has as lost. */
  own: Record<string, LostDoc>;
  /** A compendium the first press writes to is missing in Foundry. */
  firstStuck: boolean;
  /** That, or one its update's undo writes to: lib/foundry-undo.ts stops there. */
  stuck: boolean;
}

/** The keys of `docs`, by type. */
export function byType(keys: string[]): Map<string, string[]> {
  const types = new Map<string, string[]>();
  for (const key of keys) {
    const [type] = split(key);
    types.set(type, [...(types.get(type) ?? []), key]);
  }
  return types;
}

const canRead = (io: ExportIo): NonNullable<ExportIo['readPack']> => {
  if (!io.readPack) throw new Error("This world's documents can't be read.");
  return io.readPack;
};

/** Foundry has these and can't load them. */
export class Unreadable extends Error {
  readonly ids: string[];
  readonly names: string[];

  constructor(ids: string[], names: string[]) {
    const it = plural(names.length, 'it', 'them');
    super(
      `Foundry has ${names.join(', ')}, but can't read ${it}. Open ${it} in Foundry or delete ${it} there, then try again.`,
    );
    this.ids = ids;
    this.names = names;
  }

  /** The same, of one of them. */
  of(id: string): Unreadable {
    return new Unreadable([id], [this.names[this.ids.indexOf(id)]]);
  }
}

/**
 * Documents of a compendium by id, and `asked` in the form Foundry stores, in
 * the same order; null for one it won't take. As much at a time as a write sends.
 * Throws `Unreadable` when Foundry has one it can't read, and names it (`nameOf`
 * its id): taken for gone, it would be written over.
 */
export async function readPack(
  io: ExportIo,
  clientId: string,
  pack: string,
  ids: string[],
  asked: Obj[],
  nameOf: (id: string) => unknown,
): Promise<{ has: Map<string, Obj>; forms: (Obj | null)[] }> {
  const read = canRead(io);
  const has = new Map<string, Obj>();
  const forms: (Obj | null)[] = [];
  const left = new Set(ids);
  const slices = writeBatches(
    asked.map(
      (data) => ({ name: '', data, notes: [] }) as unknown as ExportedDocument,
    ),
  ).map((b) => b.map((d) => d.data as Obj));
  if (!slices.length && ids.length) slices.push([]);
  for (const [i, slice] of slices.entries()) {
    // Each with its own versions, so an answer isn't much larger than what's asked; the last has the rest.
    const wanted =
      i === slices.length - 1
        ? [...left]
        : slice.map((d) => String(d._id)).filter((id) => left.has(id));
    const got = await read(clientId, pack, [...new Set(wanted)], slice);
    if (got.unreadable.length)
      throw new Unreadable(
        got.unreadable,
        got.unreadable.map((id) => String(nameOf(id) ?? id)),
      );
    for (const id of wanted) left.delete(id);
    for (const doc of got.stored) has.set(String(doc._id), doc);
    forms.push(...slice.map((_, n) => got.forms[n] ?? null));
  }
  return { has, forms };
}

/** The file's document as Foundry stores it. One it won't take can only be new: compared raw, all of it would differ. */
export function fileForm(
  form: Obj | null,
  raw: Obj,
  foundry: Obj | undefined,
): Obj {
  if (!form && foundry)
    throw new Error(
      `Foundry can't read this file's version of ${String(raw.name)}, so it can't be compared.`,
    );
  return form ?? raw;
}

/**
 * Whether a document may be in one of the undo files that couldn't be read
 * (`unread`, `textHash` of row ids): only an entry that has it can have lost it.
 */
export function mayBeUnread(
  unread: string[],
  rows: SendRow[],
  packs: ExportedPack[],
  log: WorldLog | undefined,
): (pack: string, key: string) => boolean {
  const byHash = new Map(
    [...rows.map((r) => r.id), ...Object.keys(log?.rows ?? {})].map((id) => [
      textHash(id),
      id,
    ]),
  );
  // One of an entry that's in neither can have any.
  if (unread.some((hash) => !byHash.has(hash))) return () => true;
  const ids = new Set(unread.map((hash) => byHash.get(hash)!));
  const going = goingDocuments(rows, ids, packs);
  const lines = [...ids].flatMap((id) => log?.rows[id] ?? []);
  return (pack, key) =>
    going.has(key) ||
    lines.some((l) => l.docs.some((d) => isUuidOf(d, pack, key)));
}

/** What the last update lost, or one before it, and Foundry still hasn't got. */
async function findLost(
  { file, clientId, world }: EntryTarget,
  io: ExportIo,
  undo: EntryUndo | null,
  packs: ReadonlySet<string>,
): Promise<Record<string, LostDoc>> {
  const lost: Record<string, LostDoc> = {};
  const byPack = new Map<string, [string, LostDoc][]>();
  for (const one of Object.entries(undo ? mayBeLost(undo) : {}))
    byPack.set(one[1].pack, [...(byPack.get(one[1].pack) ?? []), one]);
  for (const [pack, all] of byPack) {
    const ids = all.map(([key]) => split(key)[1]);
    const has = packs.has(pack)
      ? (
          await readPack(
            io,
            clientId,
            pack,
            ids,
            [],
            (id) => all[ids.indexOf(id)][1].doc.name,
          )
        ).has
      : new Map<string, Obj>();
    const kept = await getSentCopies(file, world.key, pack);
    for (const [i, [key, one]] of all.entries()) {
      if (!has.has(ids[i]) && isLost(one, kept[ids[i]])) lost[key] = one;
    }
  }
  return lost;
}

/** What the app has of a file: its entries, what was accepted and saved for them, and what went to the world. */
export async function readApp(
  { file, world }: Omit<EntryTarget, 'row'>,
  io: ExportIo,
): Promise<Omit<Readings, 'present'>> {
  // First: it may have to move the world's other records, and what the edits note of it.
  const sendLog = await getSendLog(file, world);
  const [brew, edits, results] = await Promise.all([
    io.read(file),
    io.edits?.(file) ?? [],
    io.intake?.(file),
  ]);
  const siteFiles = (await io.siteFiles?.(brew))?.files ?? [];
  return {
    book: sendBook(brew, siteFiles, true, edits),
    edits,
    overlay: results ?? emptyOverlay(),
    log: sendLog.worlds[world.key],
  };
}

/** An entry's line, if it says what went to the world's own compendia; one of a module export says nothing of them. */
export function worldLine(
  log: WorldLog | undefined,
  row: string,
): SentLine | undefined {
  const line = log?.rows[row];
  return line && !inModule(line) ? line : undefined;
}

/** How long the page may be held up for, in milliseconds. */
const HOLD_MS = 40;

/** To await in a long loop: lets the page draw and answer once it was held up for a while. */
export function givesWay(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < HOLD_MS) return;
    await new Promise((go) => setTimeout(go));
    since = performance.now();
  };
}

/** An id no document has: asking for it only tells whether the world answers. */
const NO_ID = '0000000000000000';

/** Whether a compendium can be read at all. */
const answers = (
  io: ExportIo,
  clientId: string,
  pack: string,
): Promise<boolean> =>
  readPack(io, clientId, pack, [NO_ID], [], () => undefined).then(
    () => true,
    () => false,
  );

/**
 * `readPack` without the ones that can't be read, which are in `unread` with the
 * reason. An older bridge doesn't say which those are, only that it couldn't.
 * Throws when the compendium doesn't answer at all.
 */
export async function readMost(
  io: ExportIo,
  clientId: string,
  pack: string,
  ids: string[],
  nameOf: (id: string) => unknown,
): Promise<{ has: Map<string, Obj>; unread: Map<string, string> }> {
  const has = new Map<string, Obj>();
  const unread = new Map<string, string>();
  const slices = [ids];
  for (let some = slices.pop(); some; some = slices.pop())
    try {
      const got = await readPack(io, clientId, pack, some, [], nameOf);
      for (const [id, doc] of got.has) has.set(id, doc);
    } catch (e) {
      if (e instanceof Unreadable) {
        for (const id of e.ids) unread.set(id, e.of(id).message);
        slices.push(some.filter((id) => !e.ids.includes(id)));
        continue;
      }
      if (!unread.size && !(await answers(io, clientId, pack))) throw e;
      const half = Math.ceil(some.length / 2);
      if (some.length > 1) slices.push(some.slice(half), some.slice(0, half));
      else
        unread.set(
          some[0],
          `Foundry couldn't open what it has of it, so it was left as it is. ${errorText(e)}`,
        );
    }
  return { has, unread };
}

/** How many documents are read and compared before it says how far it is. */
const SLICE = 20;

/** Where the entry stands: see the header. */
export async function look(target: EntryTarget, io: ExportIo): Promise<Looked> {
  const { file, clientId, world, row } = target;
  const read = await readApp(target, io);
  if (!read.book.rows.some((r) => r.id === row))
    throw new Error(
      "This entry isn't in the file any more, or it couldn't be built.",
    );
  const { log } = read;
  const line = log?.rows[row];
  if (line && inModule(line))
    throw new Error(
      "This entry was last sent to a module, and only the world's own compendiums can be updated. Send it to the world first.",
    );
  // Where links go, the same as a send of this entry finds it.
  const present = await readPresent(clientId, log);
  const undo = inEffect(await getEntryUndo(file, world.key, row));
  const lost = await findLost(target, io, undo, present.packs);
  const now = await lookRows(
    { file, clientId, world, rows: new Set([row]) },
    { ...read, present },
    io,
    { only: { row, lost } },
  );
  const comparison = now.comparisons.get(row);
  if (!comparison) throw new Error("This entry couldn't be built.");
  return { ...now, comparison, undo, line };
}

export interface LookOptions extends Pick<
  ExportRequest,
  'references' | 'worldTargets'
> {
  /** It's about this one entry, whose own undo has these: what can't be compared is an error then. */
  only?: { row: string; lost: Record<string, LostDoc> };
  /** Only these documents, each by itself, by `docKey`: the others aren't looked at. */
  just?: ReadonlySet<string>;
  /** With whatever else is in the compendia: what left the file, and what never was in it. */
  behind?: boolean;
  /** How many documents are compared. */
  onProgress?: (done: number, total: number) => void;
}

/** `look` for many entries at once, in one build and one look at what the world has. */
export async function lookRows(
  target: RowsTarget,
  { book, edits, overlay, log, present }: Readings,
  io: ExportIo,
  { only, just, behind = false, onProgress, ...links }: LookOptions = {},
): Promise<LookedRows> {
  const { file, clientId, world } = target;
  const wanted =
    target.rows === 'all' ? new Set(book.rows.map((r) => r.id)) : target.rows;
  const lost: LookedRows['lost'] = { ...only?.lost };
  let others: WorldLosses | undefined;
  let unread: [string, ReturnType<typeof mayBeUnread>][] | undefined;
  const unsure = new Map<string, string[]>();
  const known = packsIn(
    present,
    log?.packs ?? {},
    book.translated(emptyOverlay()).packs,
  );
  const there = new Set(Object.keys(known));
  // A deleted one keeps its name here, so links into it read as they were sent.
  const packs: Record<string, string> = { ...log?.packs, ...known };
  const { packs: whole, rows: wholeRows } = book.translated(overlay);
  const every = new Set(
    whole.flatMap((p) => p.documents.map((d) => d.data._id as string)),
  );
  const goingOf = (rows: SendRow[], from: ExportedPack[]) =>
    target.rows === 'all'
      ? new Set(
          from.flatMap((p) =>
            p.documents.map((d) => docKey(p.key, d.data._id)),
          ),
        )
      : goingDocuments(rows, wanted, from);
  // Only for what they have themselves: a link to an entry the world hasn't got is written as text.
  const going = [...byType([...goingOf(wholeRows, whole)]).keys()];
  // Empty now, and not in the log: only what's missing from it says which it is.
  if (going.some((type) => !there.has(type))) {
    others = await getLostDocs(file, world.key);
    for (const docs of [lost, ...Object.values(others.lost)])
      for (const [key, { pack }] of Object.entries(docs)) {
        const [type] = split(key);
        if (there.has(type) || !present.packs.has(pack)) continue;
        there.add(type);
        known[type] = packs[type] = pack;
      }
  }
  for (const type of going) packs[type] ??= standIn(type);
  let rows: SendRow[] = [];
  let reach = new Map<string, Reach>();
  const built = await buildForWorld(
    {
      file,
      clientId,
      ...links,
      packs: {
        ...known,
        ...Object.fromEntries(going.map((type) => [type, packs[type]])),
      },
      choose: (from) => {
        rows = book.rowsOf(from);
        reach = reachOf(rows, wanted, from);
        return goingOf(rows, from);
      },
    },
    io,
  );

  const raw = new Map<string, Obj>();
  for (const p of built.packs)
    for (const d of p.documents) {
      const key = docKey(p.key, d.data._id);
      if (!just || just.has(key)) raw.set(key, d.data);
    }
  const kindOf = new Map(FOUNDRY_TYPES.map((t) => [t.key, t.documentName]));
  const isListed = (key: string): boolean => {
    const [type, id] = split(key);
    return (
      there.has(type) &&
      present.uuids.has(`Compendium.${packs[type]}.${kindOf.get(type)}.${id}`)
    );
  };
  /** What can't be compared, by `docKey`, and why. */
  const failed = new Map<string, string>();
  const fail = (keys: string[], e: unknown): void => {
    if (only) throw e;
    for (const key of keys) failed.set(key, errorText(e));
  };
  // Without the prices or the site's data, the file would seem to have changed.
  if (built.warnings.length)
    fail(
      [...raw.keys()].filter(isListed),
      new Error(
        `This entry can't be compared now. ${built.warnings.join(' ')}`,
      ),
    );

  // Those of the last send that left the file; one another entry has now is that one's.
  const keyOf = new Map([...raw.keys()].map((key) => [split(key)[1], key]));
  const typeOf = new Map(
    Object.entries(packs)
      .reverse()
      .map(([type, pack]) => [pack, type]),
  );
  const logged = new Set<string>();
  /** By row: those of its own that aren't in the file any more. */
  const gone = new Map<string, string[]>();
  /** When each last went with one of these entries, by compendium and id. */
  const wentWith = new Map<string, string>();
  for (const row of wanted) {
    const line = worldLine(log, row);
    for (const uuid of line?.docs ?? []) {
      const [, scope, name, , id] = uuid.split('.');
      const at = `${scope}.${name}|${id}`;
      if (line!.at > (wentWith.get(at) ?? '')) wentWith.set(at, line!.at);
      const key = keyOf.get(id);
      const type = typeOf.get(`${scope}.${name}`);
      if (key) logged.add(key);
      // Its compendium is gone too when nothing is known of it.
      else if (type && !just && !every.has(id)) {
        logged.add(docKey(type, id));
        gone.set(row, [...(gone.get(row) ?? []), docKey(type, id)]);
      }
    }
  }
  /** Those another entry left there, and those nothing tells of. */
  const leftBehind: string[] = [];
  const strangers = new Set<string>();
  const typesBuilt = new Set([...raw.keys()].map((key) => split(key)[0]));
  const isBehind = (type: string, id: string): boolean => {
    const key = docKey(type, id);
    return (
      typesBuilt.has(type) &&
      !every.has(id) &&
      !logged.has(key) &&
      isListed(key)
    );
  };
  if (behind)
    for (const line of Object.values(log?.rows ?? {}))
      for (const uuid of line.docs) {
        const [, scope, name, , id] = uuid.split('.');
        const at = `${scope}.${name}|${id}`;
        const type = typeOf.get(`${scope}.${name}`);
        if (!type || every.has(id)) continue;
        if (line.at > (wentWith.get(at) ?? '')) wentWith.set(at, line.at);
        if (!isBehind(type, id)) continue;
        logged.add(docKey(type, id));
        leftBehind.push(docKey(type, id));
      }
  /** The undo files that may have a document, and can't be read. */
  const unreadFor = (pack: string, key: string): string[] => {
    if (!others) return [];
    unread ??= Object.entries(others.unread).map(([hash, path]) => [
      path,
      mayBeUnread([hash], wholeRows, whole, log),
    ]);
    return unread.flatMap(([path, may]) => (may(pack, key) ? path : []));
  };
  const linesOf = new Map<string, SentLine[]>();
  for (const line of Object.values(log?.rows ?? {}))
    for (const uuid of line.docs) {
      const [, scope, name, , id] = uuid.split('.');
      const at = `${scope}.${name}|${id}`;
      linesOf.set(at, [...(linesOf.get(at) ?? []), line]);
    }

  const place = new Map([...raw.keys()].map((key, i) => [key, i]));
  const groups: DocGroup[] = [];
  for (const row of just ? [] : rows) {
    const own = reach.get(row.id)?.docs.filter((key) => raw.has(key));
    if (own)
      groups.push({
        row: row.id,
        keys: [
          ...own.sort((a, b) => place.get(a)! - place.get(b)!),
          ...(gone.get(row.id) ?? []),
        ],
      });
  }
  const grouped = new Set(groups.flatMap((g) => g.keys));
  for (const key of raw.keys())
    if (!grouped.has(key)) groups.push({ row: '', keys: [key] });

  const docs: Record<string, EntryDoc> = {};
  const copies: Record<string, SentCopy | null> = {};
  const counts: Record<string, SentCopy | null> = {};
  const went: Record<string, string> = {};
  const since: Record<string, string> = {};
  const edited = new Set(built.on.map((o) => o.edit.doc));
  const declined = new Set<string>();
  const noCopy = new Set<string>();
  const giveWay = givesWay();
  const all = [...new Set([...raw.keys(), ...logged])];
  let done = 0;
  /** A compendium couldn't be read at all. */
  let silent = false;
  for (const [type, ofType] of byType(all)) {
    const pack = packs[type];
    let kept: PackCopies;
    try {
      kept = await getSentCopies(file, world.key, pack);
    } catch (e) {
      fail(ofType, e);
      continue;
    }
    // One that went, though nothing could be logged.
    if (behind)
      for (const id of Object.keys(kept))
        if (isBehind(type, id)) {
          logged.add(docKey(type, id));
          leftBehind.push(docKey(type, id));
          ofType.push(docKey(type, id));
        }
    // Made there, or sent before there were copies.
    if (behind)
      for (const uuid of present.uuids) {
        const key = docKey(type, uuid.slice(uuid.lastIndexOf('.') + 1));
        if (!isUuidOf(uuid, pack, key) || !isBehind(...split(key))) continue;
        logged.add(key);
        strangers.add(key);
        leftBehind.push(key);
        ofType.push(key);
      }
    const slices: string[][] = [];
    for (let from = 0; from < ofType.length; from += SLICE)
      slices.push(ofType.slice(from, from + SLICE));
    for (let keys = slices.shift(); keys; keys = slices.shift()) {
      onProgress?.(done, all.length);
      await giveWay();
      const versions = keys.map((key) => {
        const id = split(key)[1];
        const copy = kept[id] as SentCopy | undefined;
        copies[key] = copy ?? null;
        // Older than its line: a send that stopped before it was saved.
        const newest =
          copy && copy.at >= (wentWith.get(`${pack}|${id}`) ?? '')
            ? copy
            : undefined;
        if (newest?.declined) declined.add(key);
        since[key] = newest
          ? idsSince(newest)
          : (wentWith.get(`${pack}|${id}`) ?? '');
        const one = newest?.declined ? undefined : newest;
        counts[key] = one ?? null;
        return {
          key,
          sent: one?.sent,
          stored: one?.stored,
          file: raw.get(key),
          plain: edited.has(key) ? built.unedited.get(key) : undefined,
        };
      });
      const asked = versions.flatMap((v) =>
        [v.sent, v.stored, v.file, v.plain].filter((d) => d !== undefined),
      );
      let read: Awaited<ReturnType<typeof readPack>>;
      try {
        read = there.has(type)
          ? await readPack(
              io,
              clientId,
              pack,
              keys.map((k) => split(k)[1]),
              asked,
              (id) => (raw.get(docKey(type, id)) ?? kept[id]?.sent)?.name,
            )
          : { has: new Map<string, Obj>(), forms: asked };
      } catch (e) {
        if (only) throw e;
        if (e instanceof Unreadable) {
          // Foundry says which; the others are read without them.
          const bad = keys.filter((key) => e.ids.includes(split(key)[1]));
          for (const key of bad) fail([key], e.of(split(key)[1]));
          done += bad.length;
          slices.unshift(keys.filter((key) => !bad.includes(key)));
          continue;
        }
        if (!(await answers(io, clientId, pack))) {
          // One compendium, or the world itself: two tell.
          if (silent) throw e;
          silent = true;
          fail([keys, ...slices].flat(), e);
          break;
        }
        // It's something in the slice.
        if (keys.length > 1) {
          const half = Math.ceil(keys.length / 2);
          slices.unshift(keys.slice(0, half), keys.slice(half));
          continue;
        }
        done += keys.length;
        fail(keys, e);
        continue;
      }
      done += keys.length;
      for (const key of keys) {
        const id = split(key)[1];
        const has = read.has.has(id);
        const lines = linesOf.get(`${pack}|${id}`) ?? [];
        went[key] = lastWent(copies[key], has ? lines : []);
        // Another entry's update may have lost it too, or a send since: the newest says how it was.
        if (has) continue;
        others ??= await getLostDocs(file, world.key);
        for (const [theirs, { [key]: one }] of Object.entries(others.lost))
          if (
            theirs !== only?.row &&
            one?.pack === pack &&
            isLost(one, kept[id]) &&
            // Taken along by an update since, it's in both: the send's goes back with any entry's Undo.
            (one.at > (lost[key]?.at ?? '') ||
              (theirs === SENDS && one.at === lost[key]?.at))
          )
            // Any entry's Undo puts back what a send lost of it.
            lost[key] = {
              ...one,
              ...(theirs === SENDS ? { bySend: true } : { row: theirs }),
            };
        // One that never went can't have been lost.
        if (lost[key] || declined.has(key) || !(copies[key] || lines.length))
          continue;
        const files = unreadFor(pack, key);
        if (files.length) unsure.set(key, files);
      }
      let next = 0;
      const form = (d: Obj | undefined): Obj | null =>
        d ? read.forms[next++] : null;
      for (const v of versions) {
        // A lost one is compared as it was, so links into it read as they did; nothing of it is listed.
        const foundry =
          read.has.get(split(v.key)[1]) ??
          (lost[v.key]?.doc as Obj | undefined);
        const [sent, stored, formed, plain] = [
          form(v.sent),
          form(v.stored),
          form(v.file),
          form(v.plain),
        ];
        const here = { key: world.key, since: since[v.key] };
        const its = edits.filter((e) => e.doc === v.key);
        const name = String((v.file ?? foundry ?? v.sent)?.name ?? '');
        let now: Obj | null = null;
        let unedited: Obj | undefined;
        try {
          if (!only && !foundry && isListed(v.key))
            throw new Error(`Foundry lists ${name}, but couldn't open it.`);
          now = v.file ? fileForm(formed, v.file, foundry) : null;
          if (v.plain) unedited = fileForm(plain, v.plain, foundry);
        } catch (e) {
          fail([v.key], e);
        }
        if (now && foundry && !sent && !lost[v.key]) noCopy.add(v.key);
        // With no copy the line still says it was sent: gone from one side, it was taken away there.
        const stands =
          sent ??
          (logged.has(v.key) && !(now && foundry)
            ? (now ?? foundry ?? null)
            : null);
        docs[v.key] = {
          name,
          versions: {
            sent: stands,
            stored,
            file: now,
            foundry: foundry ?? null,
            ...(unedited && {
              plain: unedited,
              ...partsHere(
                built.on.filter((o) => o.edit.doc === v.key),
                here,
              ),
            }),
            ...(its.length && { spent: idsSpent(its, here) }),
          },
        };
      }
    }
  }
  onProgress?.(done, all.length);
  for (const key of leftBehind) groups.push({ row: '', keys: [key] });

  const byRow = new Map(rows.map((r) => [r.id, r]));
  const problems: LookedRows['problems'] = [];
  const nameOf = (key: string): string =>
    docs[key]?.name || String((raw.get(key) ?? copies[key]?.sent)?.name ?? '');
  const could = groups.filter(({ row, keys }) => {
    const bad = keys.find((key) => failed.has(key));
    if (bad === undefined) return true;
    problems.push({
      ...(row && { row }),
      name: byRow.get(row)?.name ?? nameOf(bad),
      why: failed.get(bad)!,
    });
    return false;
  });
  const aside = built.aside.filter((e) => docs[e.doc]);
  const inWorld = (key: string): InWorld => ({
    world: { key: world.key, since: since[key] },
    built: built.unedited.get(key) ?? {},
    versions: docs[key].versions,
  });
  const listed = (d: Difference): Difference =>
    // Still new, and still not wanted.
    declined.has(d.doc) && !docs[d.doc].versions.foundry
      ? { ...d, pick: 'foundry' }
      : unsure.has(d.doc)
        ? { ...d, pick: null }
        : d.under === 'file' && aside.some((e) => isAbout(e, d, inWorld(e.doc)))
          ? { ...d, under: 'both', pick: 'foundry' }
          : d;
  const compared = new Map<DocGroup, ReturnType<typeof compareDocs>>();
  const files: LookedRows['files'] = {};
  const differences = new Map<string, Difference>();
  const added = new Map<string, Added>();
  const drops = new Map<string, Drops>();
  const inBook = new Set(book.rows.map((r) => r.id));
  const sentCopies = new Map<string, Promise<PackCopies>>();
  const copiesIn = (pack: string): Promise<PackCopies> => {
    if (!sentCopies.has(pack))
      sentCopies.set(pack, getSentCopies(file, world.key, pack));
    return sentCopies.get(pack)!;
  };
  let held: Promise<Map<string, Held>> | undefined;
  async function readUndo(id: string): Promise<UndoNow> {
    const own = inEffect(await getEntryUndo(file, world.key, id));
    held ??= getEntryUndo(file, world.key, SENDS).then(heldIn);
    const line = log?.rows[id];
    const first = [...(await held)].filter(
      ([key, h]) =>
        h.at > (own?.at ?? '') &&
        (h.owners.includes(id) ||
          !!line?.docs.some((d) => isUuidOf(d, h.pack, key))),
    );
    let firstStuck = false;
    for (const [key, h] of first)
      firstStuck ||=
        !present.packs.has(h.pack) &&
        isLost(h, (await copiesIn(h.pack))[split(key)[1]]);
    return {
      first: new Set(first.map(([key]) => key)),
      own: own ? mayBeLost(own) : {},
      firstStuck,
      stuck:
        firstStuck ||
        (!!own && putsBackIn(own).some((pack) => !present.packs.has(pack))),
    };
  }
  const undos = new Map<string, Promise<UndoNow | null>>();
  /** For an entry, by row id; null when its files can't be read. */
  const undoNow = (id: string): Promise<UndoNow | null> => {
    if (!undos.has(id)) undos.set(id, readUndo(id).catch(() => null));
    return undos.get(id)!;
  };
  /** One of them has a lost document as it was lost, or newer. */
  const hasIt = (own: UndoNow['own'], key: string): boolean =>
    own[key]?.pack === lost[key].pack && own[key].at >= lost[key].at;
  const keepers = new Map<string, Promise<string | undefined>>();
  /**
   * The entry whose Undo can bring back a lost document as it was lost, as things
   * stand now, which a replacement leaves in the app. One that left the file, or
   * has another name now, offers none.
   */
  const keeperOf = (key: string): Promise<string | undefined> => {
    const find = async (): Promise<string | undefined> => {
      if (unreadFor(lost[key].pack, key).length) return undefined;
      for (const [id, its] of Object.entries(others?.lost ?? {})) {
        if (!inBook.has(id) || !hasIt(its, key)) continue;
        const undo = await undoNow(id);
        if (undo && !undo.stuck && hasIt(undo.own, key)) return id;
      }
      return undefined;
    };
    if (!keepers.has(key)) keepers.set(key, find());
    return keepers.get(key)!;
  };
  const undoFor: LookedRows['undoFor'] = async (key, row) => {
    const one = lost[key];
    const files = unreadFor(one.pack, key);
    if (files.length) return { unread: files };
    // Any entry's Undo puts back what a send lost of it.
    const whose = one.bySend ? row : (one.row ?? row);
    const undo = inBook.has(whose) ? await undoNow(whose) : undefined;
    if (undo === null) return { unread: [] };
    if (undo && one.bySend && undo.first.has(key))
      return { undo: undo.firstStuck ? 'stuck' : 'can' };
    if (undo && hasIt(undo.own, key))
      return { undo: undo.stuck ? 'stuck' : 'can' };
    return {};
  };
  /** Lost ones with edits that an Undo keeps, by `docKey`: the entry whose it is. */
  const keptBy = new Map<string, string>();
  for (const g of could) {
    await giveWay();
    const got = compareDocs(
      Object.fromEntries(g.keys.map((key) => [key, docs[key]])),
    );
    const its = got.differences.filter((d) => !lost[d.doc]).map(listed);
    compared.set(g, { ...got, differences: its });
    for (const [key, one] of Object.entries(got.files)) files[key] ??= one;
    for (const d of its) if (!differences.has(d.id)) differences.set(d.id, d);
    for (const a of got.added) if (!lost[a.doc]) added.set(a.id, a);
    for (const key of g.keys) {
      if (!lost[key] || !docs[key].versions.file) continue;
      const one = {
        differences: got.differences.filter(
          (d) => d.doc === key && d.under !== 'file',
        ),
        added: got.added.filter((a) => a.doc === key),
      };
      if (!(one.differences.length + one.added.length)) continue;
      const keeper = await keeperOf(key);
      if (keeper) keptBy.set(key, keeper);
      else drops.set(key, one);
    }
  }

  const lists = could.filter(
    (g) => !g.row && g.keys[0].startsWith('spellList|'),
  );
  const entryOf = ({
    prop,
    entity,
    docs: [doc],
  }: SendRow): Pick<EntryComparison, 'entry'> =>
    entity && doc
      ? {
          entry: {
            prop,
            name: String(entity.name ?? ''),
            source: String(entity.source ?? ''),
            doc,
            pack: packs[split(doc)[0]],
          },
        }
      : {};
  const comparisons = new Map<string, EntryComparison>();
  for (const g of could) {
    if (!g.row) continue;
    await giveWay();
    const its = [g, ...(listsSpells(byRow.get(g.row)!) ? lists : [])];
    const keys = its.flatMap((i) => i.keys);
    const holds = new Set(keys);
    const versions = Object.fromEntries(
      keys.flatMap((key) => (lost[key] ? [] : [[key, docs[key].versions]])),
    );
    const from = its.map((i) => compared.get(i)!);
    const lostOf: EntryComparison['lost'] = [];
    for (const key of keys) {
      const one = lost[key];
      if (!one) continue;
      lostOf.push({
        key,
        name: String(one.doc.name ?? ''),
        ...(one.row && one.row !== g.row && { row: one.row }),
        ...(one.bySend && { bySend: true as const }),
        ...(await undoFor(key, g.row)),
        ...(drops.has(key) && { drops: drops.get(key) }),
        ...(keptBy.has(key) && { keptBy: keptBy.get(key) }),
      });
    }
    comparisons.set(g.row, {
      target: { file, clientId, world, row: g.row },
      differences: from.flatMap((c) => c.differences),
      added: from.flatMap((c) => c.added).filter((a) => !lost[a.doc]),
      edits: edits.filter((e) => holds.has(e.doc) && !aside.includes(e)),
      aside: aside.filter((e) => holds.has(e.doc)),
      noCopy: keys.some((key) => noCopy.has(key)),
      lost: lostOf,
      unsure: keys.flatMap((key) =>
        unsure.has(key)
          ? { key, name: docs[key].name, files: unsure.get(key)! }
          : [],
      ),
      foundry: valueHash(
        Object.entries(versions).map(([key, v]) => [key, unstamped(v.foundry)]),
      ),
      docs: versions,
      unedited: Object.fromEntries(
        keys.flatMap((key) => {
          const one = built.unedited.get(key);
          return one ? [[key, one]] : [];
        }),
      ),
      aligned: Object.assign({}, ...from.map((c) => c.files)) as Record<
        string,
        Obj | null
      >,
      since: Object.fromEntries(keys.map((key) => [key, since[key]])),
      ...entryOf(byRow.get(g.row)!),
    });
  }
  return {
    comparisons,
    problems,
    groups: could,
    differences,
    compared,
    added,
    rows: byRow,
    unsure,
    lost,
    drops,
    keptBy,
    undoFor,
    strangers,
    docs,
    files,
    packs,
    there,
    copies,
    counts,
    went,
    since,
    log,
  };
}

/** What differs between the file, the last send and the world, for one entry. Writes nothing. */
export const compareEntry = async (
  t: EntryTarget,
  io: ExportIo = apiIo,
): Promise<EntryComparison> => (await look(t, io)).comparison;

/**
 * What `compareEntry` listed as an edit to keep in the app (`changeSavedEdits`),
 * or why it can't be. The file's side has it from the next comparison on, and so
 * has every build of the book, for any world.
 */
export function editFrom(
  c: EntryComparison,
  d: Difference | Added,
  /** What's saved along with it. */
  beside: readonly (Difference | Added)[] = [],
): SavedEdit | { no: string } {
  const got = editOf(
    d,
    {
      world: { key: c.target.world.key, since: c.since[d.doc] },
      built: c.unedited[d.doc] ?? {},
      versions: c.docs[d.doc],
      aligned: c.aligned[d.doc] ?? {},
    },
    c.edits,
    beside,
  );
  return 'no' in got ? got : { ...got, row: c.target.row };
}

/** What a saved edit and the file itself have now, in words (`wordsNow`); nothing for one the comparison wasn't made with. */
export function wordsOfEdit(
  c: EntryComparison,
  e: SavedEdit,
): ReturnType<typeof wordsNow> {
  const isIt = (o: SavedEdit) => o.id === e.id && o.at === e.at;
  const aside = c.aside.some(isIt);
  if (!aside && !c.edits.some(isIt)) return {};
  const versions = c.docs[e.doc];
  if (!versions) return aside ? { saved: e.value } : {};
  const world = { key: c.target.world.key, since: c.since[e.doc] };
  return wordsNow(e, { world, built: c.unedited[e.doc] ?? {}, versions }, aside);
}

/** `editFrom` for all that's saved at once. Throws for one that can't be. */
export function editsFrom(
  c: EntryComparison,
  all: readonly (Difference | Added)[],
): SavedEdit[] {
  const edits = all.map((d) => {
    const got = editFrom(c, d, all);
    if ('no' in got) throw new Error(`${d.heading}: ${got.no}`);
    return got;
  });
  // Changes in one part that an edit had put in are one edit.
  return [...new Map(edits.map((e) => [e.id, e])).values()];
}

const reads = (d: Difference): string =>
  JSON.stringify([d.id, d.under, d.foundry, d.file, d.paths]);

/** Whether all that `now` lists was in the list that was shown, and Foundry is as it was. One that's gone is nothing to write any more. */
export function isAsShown(
  shown: EntryComparison,
  now: EntryComparison,
): boolean {
  const known = new Set(shown.differences.map(reads));
  return (
    now.foundry === shown.foundry &&
    now.differences.every((d) => known.has(reads(d)))
  );
}
