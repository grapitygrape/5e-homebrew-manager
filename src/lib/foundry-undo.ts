/**
 * lib/foundry-undo.ts: undoing the last update of an entry in Foundry
 * (lib/foundry-update.ts), from what that saved before it wrote
 * (engine/foundry/entry-undo.ts).
 *
 * FLOW
 *   Read what Foundry has now → changed since, or sent again since: nothing is
 *   done unless told to → see that the homebrew file can be put back → its
 *   documents, and those an earlier update lost → the copies → the log line → take
 *   back the edits it saved in the app → put the file's values back → drop the undo.
 *
 * WHAT HOLDS
 *   - One that stops halfway can be tried again: what is back already isn't
 *     written twice, and what it had just deleted counts as lost, not as
 *     someone's edit.
 *   - Told to go on after a later send: that keeps its copies and its line, and
 *     what it or another entry was sent with isn't deleted, but named.
 *   - What a send since took out without meaning to (lib/foundry-hold.ts) goes
 *     back first, by itself; the next press undoes the update.
 *   - What the update made stays, and is named, once another entry that has it
 *     was updated or sent since, though that didn't write it.
 *   - A document that's missing because an update of another entry lost it later
 *     is left to that one's undo, which has it as it was last. That's named too.
 *   - The undo is dropped once all it holds is back, or named so. It stays when
 *     the other undo file couldn't be read, as this may have the only copy, or
 *     the book, to tell whether what the update made is another entry's.
 *   - One Foundry has but can't read stops it before anything is written. So
 *     does a compendium it writes to that isn't in Foundry, which a comparison
 *     tells beforehand (`lost[].undo` in lib/foundry-compare.ts).
 *   - When another address's records were merged in meanwhile, it says so and can
 *     be tried again: those may hold the only copy of a document.
 *   - The edits it saved in the app go, and those it took the place of are back,
 *     so what was edited in Foundry is listed as that again. One that was changed
 *     since stays as it is now (`undoneEdits` in engine/foundry/saved-edits.ts).
 *     They're the book's, so other worlds read as changed. An Undo of what a send
 *     took out touches none.
 *   - They stay in a document that went again since, by whichever entry and
 *     logged or not, or that's left alone (`keepsEdits`): a copy that has them
 *     counts there. Others of the same update still go.
 *   - What it wrote into the homebrew file goes back last, by the caller
 *     (`FilePutter`), as only the open editor can change the file. Whether it can
 *     is asked before anything is written: when not, as the file changed on disk,
 *     nothing is undone anywhere. Stopped after that, the file still has the
 *     value that was kept from Foundry. Back too soon, its own value would read as
 *     a change to send, and the next update would write it over Foundry's.
 *   - It stays when the entry's document went again since, by the same rule as the
 *     saved edits (`keepsEdits`), and where it was changed in the file since.
 *   - Compendia and folders the update made stay.
 *
 * One at a time, as an update is.
 */
import {
  changeSavedEdits,
  getEntryUndo,
  getFoundryCatalogPacks,
  getLostDocs,
  getSavedEdits,
  getSendLog,
  getSentCopies,
  recordSent,
  saveEntryUndo,
  saveSentCopies,
} from '#lib/api/index.ts';
import {
  editsUndoOf,
  inEffect,
  isEdited,
  isLost,
  isNewer,
  isUuidOf,
  lastWent,
  mayBeLost,
  stampOf,
  withBack,
  type EntryUndo,
  type FileDone,
  type WorldLosses,
} from '#lib/engine/foundry/entry-undo.ts';
import { heldIn, SENDS } from '#lib/engine/foundry/held-docs.ts';
import type { RefusedDocument } from '#lib/engine/foundry/types.ts';
import type { EditsUndo } from '#lib/engine/foundry/saved-edits.ts';
import type { SentLine, WorldLog } from '#lib/engine/foundry/send-log.ts';
import {
  idsSince,
  wentAt,
  type PackCopies,
  type SentCopy,
} from '#lib/engine/foundry/sent-copies.ts';
import { emptyOverlay } from '#lib/engine/intake/overlay.ts';
import { textHash, valueHash } from '#lib/engine/intake/state.ts';
import {
  writeBatches,
  type ExportedDocument,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  byType,
  mayBeUnread,
  readPack,
  split,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import { apiIo, isRefused, type ExportIo } from '#lib/foundry-export.ts';
import { lastStep, letGo } from '#lib/foundry-hold.ts';
import { sendBook } from '#lib/foundry-send.ts';
import { errorText, type Obj } from '#lib/util.ts';

/**
 * Whether a document may be one of these entries' (`hashes`: `textHash` of row
 * ids), as the file has them now; null when that can't be read.
 */
async function heldBy(
  { file }: EntryTarget,
  io: ExportIo,
  hashes: string[],
  log: WorldLog | undefined,
  /** Told why it can't. */
  unread: (why: string) => void,
): Promise<ReturnType<typeof mayBeUnread> | null> {
  try {
    const [brew, edits] = await Promise.all([
      io.read(file),
      io.edits?.(file) ?? [],
    ]);
    const siteFiles = (await io.siteFiles?.(brew))?.files ?? [];
    const book = sendBook(brew, siteFiles, true, edits);
    const { rows, packs } = book.translated(
      (await io.intake?.(file)) ?? emptyOverlay(),
    );
    return mayBeUnread(hashes, rows, packs, log);
  } catch (e) {
    unread(`${file}: ${errorText(e)}`);
    return null;
  }
}

/**
 * Whether a missing document is another entry's to put back: its update lost it
 * after this entry's of `at` had it. `copy`: the document's.
 */
function othersIn(
  t: EntryTarget,
  io: ExportIo,
  log: WorldLog | undefined,
  /** Told why it can't be sure. */
  noteUnread: (why: string) => void,
) {
  const { file, world, row } = t;
  let losses: WorldLosses | undefined;
  let isUnread: ReturnType<typeof mayBeUnread> | undefined;
  return async (
    pack: string,
    key: string,
    at: string,
    copy: SentCopy | undefined,
  ): Promise<'yes' | 'maybe' | undefined> => {
    losses ??= await getLostDocs(file, world.key);
    const later = Object.entries(losses.lost).some(
      ([id, { [key]: one }]) =>
        id !== row && one?.pack === pack && one.at > at && isLost(one, copy),
    );
    if (later) return 'yes';
    const unread = Object.keys(losses.unread);
    if (!unread.length) return undefined;
    // Any may be, when the book can't be read either.
    isUnread ??= (await heldBy(t, io, unread, log, noteUnread)) ?? (() => true);
    if (!isUnread(pack, key)) return undefined;
    Object.values(losses.unread).forEach(noteUnread);
    return 'maybe';
  };
}

/** What an entry's Undo would undo. */
export interface UndoStep {
  /** When that was. */
  at: string;
  /** What it takes back of the edits saved in the app, and in which documents it leaves them; null for nothing. */
  edits: EditsUndo | null;
  /** What it wrote into the homebrew file, which goes back where it's still so. */
  file?: FileDone;
  /** That stays, as the entry's document went again since. */
  fileStays?: boolean;
  /** It's of what a send took out since the last update, which goes back first. */
  bySend?: true;
}

/** The entry's last update there, or what a send took out since; null when there's nothing to undo. */
export async function undoOf(
  t: EntryTarget,
  io: ExportIo = apiIo,
): Promise<UndoStep | null> {
  const { file, world } = t;
  // Before the undo files, which it may have to move.
  const log = (await getSendLog(file, world)).worlds[world.key];
  const { step, bySend } = await lastStep(t, log, io);
  if (!step) return null;
  const edits = editsUndoOf(step);
  let fileStays = false;
  if (edits || step.file) {
    const plan = (look: 'edited' | 'none') =>
      planOf(t, step, log, io, { evenIfChanged: true, look });
    // One Foundry can't read stops the Undo too: what it would leave alone can wait.
    const { staying } = await plan('edited').catch(() => plan('none'));
    if (edits) edits.stay = staying;
    fileStays = !!step.file && staying.includes(step.file.doc);
  }
  return {
    at: step.at,
    edits,
    ...(step.file && { file: step.file, fileStays }),
    ...(bySend && { bySend }),
  };
}

/**
 * Of a world's log lines (`lines`, by row id), those an undo file still holds a
 * lost document of, whether or not that can go back now: its own, that of an
 * entry that shares it, or the sends', which say whose each document is, as no
 * line names the Spell Lists journal. What an update only changed doesn't count:
 * gone since, someone deleted it. All of them when an undo file can't be read, as
 * that may be the one. Each record is read once, however many lines there are.
 */
export async function lostIn(
  { file, world }: Pick<EntryTarget, 'file' | 'world'>,
  lines: Readonly<Record<string, SentLine>>,
): Promise<Set<string>> {
  const ids = Object.keys(lines);
  if (!ids.length) return new Set();
  const { lost, unread } = await getLostDocs(file, world.key);
  if (Object.keys(unread).length) return new Set(ids);
  const copiesIn = new Map<string, PackCopies>();
  /** Whose each document the sends hold is, by `docKey`. */
  const owners = lost[SENDS]
    ? heldIn(await getEntryUndo(file, world.key, SENDS))
    : undefined;
  /** Rows whose own undo holds one, or that have one the sends hold, and each one as `<compendium>.<id>`. */
  const [rows, docs] = [new Set<string>(), new Set<string>()];
  for (const [row, its] of Object.entries(lost))
    for (const [key, one] of Object.entries(its)) {
      const { pack } = one;
      if (!copiesIn.has(pack))
        copiesIn.set(pack, await getSentCopies(file, world.key, pack));
      const id = split(key)[1];
      if (!isLost(one, copiesIn.get(pack)![id])) continue;
      const whose = row === SENDS ? (owners?.get(key)?.owners ?? []) : [row];
      for (const owner of whose) rows.add(owner);
      docs.add(`${pack}.${id}`);
    }
  const isHeld = (uuid: string): boolean => {
    const [, scope, name, , id] = uuid.split('.');
    return docs.has(`${scope}.${name}.${id}`);
  };
  return new Set(
    ids.filter((id) => rows.has(id) || lines[id].docs.some(isHeld)),
  );
}

/** What's to do in one compendium. */
interface Todo {
  back: Obj[];
  /** Ids. */
  remove: string[];
  /** Each one's stamp as it was found. */
  found: Map<string, string | null>;
}

/**
 * What an undo does with each document, as Foundry and the app have them now.
 * Writes nothing. `evenIfChanged`: as one told to go on does it. `look`: which it
 * looks up in Foundry, all or those with values the update kept, in the app or in
 * the file.
 */
async function planOf(
  t: EntryTarget,
  undo: EntryUndo,
  log: WorldLog | undefined,
  io: ExportIo,
  {
    evenIfChanged,
    look,
  }: { evenIfChanged: boolean; look: 'all' | 'edited' | 'none' },
) {
  const { file, clientId, world, row } = t;
  const edits = editsUndoOf(undo);
  /** With edits it takes back, or a value in the file. */
  const edited = new Set(edits?.was.map((w) => w.edit.doc));
  if (undo.file) edited.add(undo.file.doc);
  if (edits)
    for (const e of await getSavedEdits(file))
      if (Object.hasOwn(edits.saved, e.id)) edited.add(e.doc);
  const isAsked = (key: string): boolean =>
    look === 'all' || (look === 'edited' && edited.has(key));
  let there: Set<string> | undefined;
  const isThere = async (pack: string): Promise<boolean> => {
    there ??= new Set(
      (await getFoundryCatalogPacks(clientId)).map((p) => p.collection),
    );
    return there.has(pack);
  };
  const lineNow = log?.rows[row];
  /** Other entries' lines that name a document. */
  const theirs = (pack: string, key: string): SentLine[] =>
    Object.entries(log?.rows ?? {}).flatMap(([id, l]) =>
      id !== row && l.docs.some((d) => isUuidOf(d, pack, key)) ? [l] : [],
    );
  const docs = Object.keys({
    ...undo.copies,
    ...undo.wrote,
    ...undo.lost,
    ...(undo.file && { [undo.file.doc]: null }),
  });
  /** A send since can have got to one the update didn't. */
  const packOf = (key: string): string | undefined => {
    const [type] = split(key);
    return undo.lost[key]?.pack ?? undo.packs[type] ?? log?.packs[type];
  };
  const copiesIn = new Map<string, PackCopies>();
  for (const pack of new Set(docs.map(packOf)))
    if (pack) copiesIn.set(pack, await getSentCopies(file, world.key, pack));
  const copyNow = (
    pack: string | undefined,
    key: string,
  ): SentCopy | undefined => copiesIn.get(pack ?? '')?.[split(key)[1]];
  /** By id. */
  const names = new Map<string, unknown>();
  for (const copies of copiesIn.values())
    for (const [id, { sent }] of Object.entries(copies))
      names.set(id, sent.name);
  for (const [key, doc] of Object.entries(undo.before))
    if (doc) names.set(split(key)[1], doc.name);
  for (const [key, { doc }] of Object.entries(undo.lost))
    names.set(split(key)[1], doc.name);
  /** What Foundry has of some, by id. */
  const read = async (pack: string, ids: string[]): Promise<Map<string, Obj>> =>
    (await readPack(io, clientId, pack, ids, [], (id) => names.get(id))).has;
  /** The same by `docKey`; none when the compendium is gone. */
  const readAll = async (
    pack: string,
    keys: string[],
  ): Promise<Map<string, Obj>> => {
    const ids = keys.map((key) => split(key)[1]);
    const has = (await isThere(pack))
      ? await read(pack, ids)
      : new Map<string, Obj>();
    return new Map(
      keys.flatMap((key, i) =>
        has.has(ids[i]) ? [[key, has.get(ids[i])!]] : [],
      ),
    );
  };

  /** What would tell whose a document is, and couldn't be read. */
  const cantRead = new Set<string>();
  const noteUnread = (why: string): void => void cantRead.add(why);
  const ofOthers = othersIn(t, io, log, noteUnread);
  const isTheirs = (pack: string, key: string, at: string) =>
    ofOthers(pack, key, at, copyNow(pack, key));

  let isShared: ReturnType<typeof mayBeUnread> | null | undefined;
  /**
   * Whether an entry updated or sent since has this one too. For one that's in
   * no line, as the journal of spell lists is, nothing else tells.
   */
  const wentSince = async (
    pack: string,
    key: string,
  ): Promise<'yes' | 'maybe' | undefined> => {
    const later = Object.entries(log?.rows ?? {}).flatMap(([id, l]) =>
      id !== row && l.at > undo.at ? [textHash(id)] : [],
    );
    if (!later.length) return undefined;
    if (isShared === undefined)
      isShared = await heldBy(t, io, later, log, noteUnread);
    if (!isShared) return 'maybe';
    return isShared(pack, key) ? 'yes' : undefined;
  };

  const todo = new Map<string, Todo>();
  const inPack = (pack: string): Todo => {
    if (!todo.has(pack))
      todo.set(pack, { back: [], remove: [], found: new Map() });
    return todo.get(pack)!;
  };
  const putBack = (pack: string, key: string, doc: Obj, now?: Obj): void => {
    const its = inPack(pack);
    its.back.push(doc);
    its.found.set(split(key)[1], stampOf(now));
  };
  /** Not touched, though told to go on (see `kept`): by `docKey`, its name. */
  const leave = new Map<string, string>();
  /** One of those may be only here. */
  let unsure = false;
  function leaveOut(key: string, doc: Obj, other: 'yes' | 'maybe'): void {
    leave.set(key, String(doc.name));
    unsure ||= other === 'maybe';
  }
  /** As the entry's line had those that go back. */
  const uuids = new Set<string>();
  let changed = isNewer(undo, lineNow);

  for (const [type, keys] of byType(Object.keys(undo.wrote).filter(isAsked))) {
    const pack = undo.packs[type];
    const has = await readAll(pack, keys);
    for (const key of keys) {
      const now = has.get(key);
      const before = undo.before[key] ?? null;
      if (stampOf(now) === stampOf(before)) continue;
      const lines = theirs(pack, key);
      const other =
        before && !now ? await isTheirs(pack, key, undo.at) : undefined;
      const sentSince =
        lastWent(copyNow(pack, key), now ? lines : []) > undo.at;
      // It made this one, and another entry has counted on it since.
      const relied = before
        ? undefined
        : lines.some((l) => l.at > undo.at)
          ? 'yes'
          : await wentSince(pack, key);
      changed ||=
        sentSince || isEdited(undo, key, now ?? null) || !!other || !!relied;
      if (before) {
        if (other) leaveOut(key, before, other);
        else putBack(pack, key, before, now);
        for (const d of undo.line?.docs ?? [])
          if (isUuidOf(d, pack, key)) uuids.add(d);
      } else if (evenIfChanged && (lines.length || sentSince))
        leave.set(key, String(now?.name));
      else if (evenIfChanged && relied) leaveOut(key, now!, relied);
      else {
        const its = inPack(pack);
        its.found.set(split(key)[1], stampOf(now));
        its.remove.push(split(key)[1]);
      }
    }
  }
  // Those an update before it lost. One that went again has another version there now.
  const maybe = mayBeLost({ ...undo, wrote: {} });
  for (const [key, { pack, doc, uuid, at }] of Object.entries(undo.lost)) {
    if (!isAsked(key)) continue;
    const now = (await readAll(pack, [key])).get(key);
    if (uuid) uuids.add(uuid);
    if (stampOf(now) === stampOf(doc)) continue;
    const other = now ? undefined : await isTheirs(pack, key, at);
    changed ||= !!now || !!other || !isLost(maybe[key], copyNow(pack, key));
    if (other) leaveOut(key, doc, other);
    else putBack(pack, key, doc, now);
  }
  /** One sent since keeps that send's copy, and still tells what differs from it. */
  const keepsCopy = (key: string): boolean =>
    leave.has(key) || isNewer(undo, copyNow(packOf(key), key));

  /** In the undo of another entry's later update, with the copy it had: one that wasn't logged, or that lost it. */
  const elsewhere = new Set<string>();
  for (const key of edited) {
    const pack = packOf(key);
    if (!pack) continue;
    for (const [id, l] of Object.entries(log?.rows ?? {})) {
      if (id === row || !l.docs.some((d) => isUuidOf(d, pack, key))) continue;
      const its = await getEntryUndo(file, world.key, id)
        .then(inEffect)
        .catch(
          // It may be: staying loses nothing.
          () => 'unread' as const,
        );
      if (
        its === 'unread' ||
        (its && its.at > undo.at && its.packs[split(key)[0]] === pack)
      )
        elsewhere.add(key);
    }
    if (look === 'none' || undo.wrote[key] !== undefined) continue;
    const now = (await readAll(pack, [key])).get(key);
    if (!now && (await isTheirs(pack, key, undo.at))) elsewhere.add(key);
  }
  /** When a version was only noted: that gave copies its time, though nothing went. */
  const noted = new Set(
    Object.values(log?.rows ?? {}).flatMap((l) =>
      isNewer(undo, l) ? [] : [l.at],
    ),
  );
  /**
   * Whether what the update kept of Foundry's stays as it is for one, the edits
   * saved in the app and what went into the file: a copy that's newer has them, or the undo of another entry's update has such a copy.
   * Without them, the file's own value would read as a change to send. It counts
   * whoever sent it, logged or not, and also when Foundry had it already.
   */
  const keepsEdits = (key: string): boolean => {
    const pack = packOf(key);
    const { at = '' } = copyNow(pack, key) ?? {};
    return (
      keepsCopy(key) ||
      elsewhere.has(key) ||
      (!!pack && theirs(pack, key).some((l) => isNewer(undo, l))) ||
      (at > undo.at && !noted.has(at))
    );
  };
  return {
    todo,
    /** Not touched, by `docKey`: its name. */
    leave,
    unsure,
    cantRead,
    uuids,
    /** Something isn't as the update left it, or went again since. */
    changed,
    lineNow,
    theirs,
    copyNow,
    keepsCopy,
    /** Those whose saved edits stay, and what of them went into the file. */
    staying: docs.filter(keepsEdits),
    isThere,
    read,
  };
}

/** Puts what an update wrote into the homebrew file back, for a caller that has it open. */
export interface FilePutter {
  /**
   * Before anything is undone: throws when it couldn't be put back now. `stays`:
   * it isn't to go back, which is only to be told.
   */
  check: (file: FileDone, stays: boolean) => Promise<void>;
  /** After all the rest is undone. */
  putBack: (file: FileDone) => Promise<void>;
}

/**
 * Put back what the last update replaced or lost: Foundry's documents, the
 * copies, the log line, the edits saved in the app (`takeBack` does that, for
 * a caller that shows them) and the homebrew file (`inFile`). When one of the
 * documents isn't as the update left it, or it or the entry was sent again since,
 * nothing is done, unless `evenIfChanged`. `kept`: the names of documents that are as they were then:
 * made by the update, but sent again since, or another entry's too; or lost by a
 * later update of another entry, whose Undo puts them back. When that isn't sure,
 * as its undo file or the book can't be read, this one can be tried again, and
 * `unread` says what couldn't be: the file, or the book and why.
 */
export async function undoUpdate(
  t: EntryTarget,
  opts: {
    evenIfChanged?: boolean;
    takeBack?: (undo: EditsUndo) => Promise<void>;
    inFile?: FilePutter;
  } = {},
  io: ExportIo = apiIo,
): Promise<'done' | 'changed' | { kept: string[]; unread?: string[] }> {
  const { file, clientId, world, row } = t;
  const { evenIfChanged = false } = opts;
  const log = (await getSendLog(file, world)).worlds[world.key];
  const { step: undo, of } = await lastStep(t, log, io);
  let saved = of;
  if (!undo) throw new Error('There is no update to undo.');
  /** Only in place of what was read, or saved here last: the records of another address can come in meanwhile. */
  const saveUndo = async (next: typeof undo | null) => {
    await saveEntryUndo(file, {
      world: world.key,
      row,
      undo: next,
      of: valueHash(saved),
    });
    saved = next;
  };
  const plan = await planOf(t, undo, log, io, {
    evenIfChanged,
    look: 'all',
  });
  const { todo, leave, unsure, uuids, lineNow, theirs, copyNow, read } = plan;
  if (plan.changed && !evenIfChanged) return 'changed';

  const gone: string[] = [];
  for (const pack of todo.keys())
    if (!(await plan.isThere(pack))) gone.push(pack);
  if (gone.length)
    throw new Error(
      `This compendium is missing in Foundry, so nothing can be put back in it: ${gone.join(', ')}.`,
    );

  const fileStays = !undo.file || plan.staying.includes(undo.file.doc);
  if (undo.file) {
    if (!opts.inFile && !fileStays)
      throw new Error(
        'This update also changed the homebrew file. Undo it in the Homebrew Builder.',
      );
    await opts.inFile?.check(undo.file, fileStays);
  }

  // Before anything is deleted: stopped there, what's missing isn't someone's edit.
  if (todo.size) await saveUndo({ ...undo, undoing: new Date().toISOString() });
  const refused: string[] = [];
  for (const [pack, { back, remove, found }] of todo) {
    const batches = writeBatches(
      back.map(
        (data) =>
          ({
            name: String(data.name),
            data,
            notes: [],
          }) as unknown as ExportedDocument,
      ),
    ).map((b) => b.map((d) => d.data as Obj));
    if (!batches.length) batches.push([]);
    const named: RefusedDocument[] = [];
    for (const [i, batch] of batches.entries()) {
      const removing = i === batches.length - 1 ? remove : [];
      const ids = [...batch.map((d) => String(d._id)), ...removing];
      const has = await read(pack, ids);
      if (
        !evenIfChanged &&
        ids.some((id) => stampOf(has.get(id)) !== found.get(id))
      )
        return 'changed';
      const { failed, notRemoved = [] } = await io.writePack(
        clientId,
        pack,
        batch,
        undefined,
        removing.length ? removing : undefined,
      );
      named.push(...failed);
      refused.push(...notRemoved.map((n) => n.name));
    }
    // Told by what's there too: an older bridge names no id, and another by the same name may be the one refused.
    const has = await read(
      pack,
      back.map((d) => String(d._id)),
    );
    const isBack = (d: Obj, now = has.get(String(d._id))) =>
      now &&
      !(
        isRefused(named, { id: String(d._id), name: String(d.name) }) &&
        stampOf(now) !== stampOf(d)
      );
    refused.push(...back.filter((d) => !isBack(d)).map((d) => String(d.name)));
  }
  if (refused.length)
    throw new Error(
      `Foundry didn't put these back: ${refused.join(', ')}. Undo can be tried again.`,
    );

  const line = isNewer(undo, lineNow) ? lineNow! : undo.line;
  // The line last: stopped between, the copies from before are older than it, so they count as none.
  const copies = new Map<string, Record<string, SentCopy | null>>();
  function restore(
    pack: string,
    key: string,
    copy: SentCopy | null,
    /** Lines the copy had to be as new as, before the update of `at`. */
    lines: SentLine[],
    at: string,
  ): void {
    // An update of another entry moved its line on since: the copy still counts there, unless it already didn't.
    // A line doesn't name one that's missing in Foundry, so any that may have moved this copy on counts.
    const { at: moved = '' } = copyNow(pack, key) ?? {};
    const since = Object.entries(log?.rows ?? {}).flatMap(([id, l]) =>
      id !== row && l.at > undo!.at && l.at <= moved ? [l] : [],
    );
    const newest = [...lines, ...since, ...(line ? [line] : [])]
      .map((l) => l.at)
      .reduce((a, b) => (b > a ? b : a), '');
    const counted = copy && !lines.some((l) => l.at > copy.at && l.at < at);
    const kept =
      counted && newest > copy.at
        ? {
            ...copy,
            at: newest,
            written: wentAt(copy),
            whole: idsSince(copy),
          }
        : copy;
    copies.set(pack, { ...copies.get(pack), [split(key)[1]]: kept });
  }
  for (const [key, copy] of Object.entries(undo.copies)) {
    const pack = undo.packs[split(key)[0]];
    // One it never got to has its copy.
    if (!pack || plan.keepsCopy(key) || undo.lost[key]) continue;
    const lines = [...theirs(pack, key), ...(undo.line ? [undo.line] : [])];
    restore(pack, key, copy, lines, undo.at);
  }
  // Its own line has moved on since it was lost; its copy counted for that then, or it has none.
  for (const [key, { pack, copy, at }] of Object.entries(undo.lost))
    if (!plan.keepsCopy(key)) restore(pack, key, copy, theirs(pack, key), at);
  for (const [pack, docs] of copies)
    await saveSentCopies(file, { world: world.key, pack, docs });
  if (log)
    await recordSent(file, {
      world: world.key,
      name: log.name,
      // Another entry may have been sent since.
      at: log.at > undo.at ? log.at : undo.sentAt,
      packs: {},
      rows: {
        [row]: line && {
          ...line,
          docs: [...new Set([...line.docs, ...uuids])],
        },
      },
    });
  // After Foundry, and before the undo goes: stopped at any point, trying again ends up the same.
  const edits = editsUndoOf(undo);
  if (edits) {
    const {
      takeBack = async (u: EditsUndo) => {
        await changeSavedEdits(file, { undo: u });
      },
    } = opts;
    await takeBack({ ...edits, stay: plan.staying }).catch((e) => {
      throw new Error(
        `Foundry is as it was before, but the edits saved in the app with the update couldn't be taken back. Undo can be tried again. ${errorText(e)}`,
      );
    });
  }
  if (undo.file && !fileStays) await opts.inFile!.putBack(undo.file);
  // One a send lost later was there after the update before, whose undo has its own version of it.
  const back = Object.keys(undo.lost).filter(
    (key) => !leave.has(key) && undo.lost[key].at <= (undo.was?.at ?? ''),
  );
  if (!unsure) await saveUndo(undo.was ? withBack(undo.was, back) : null);
  const inFoundry = [...Object.keys(undo.before), ...Object.keys(undo.lost)];
  await letGo(
    file,
    world.key,
    undo,
    inFoundry.filter((key) => !leave.has(key)),
  );
  if (!leave.size) return 'done';
  return {
    kept: [...leave.values()],
    ...(unsure ? { unread: [...plan.cantRead] } : {}),
  };
}
