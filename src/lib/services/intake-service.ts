/**
 * lib/services/intake-service.ts — the LLM intake pass's files for one
 * brew, in the manager's app data beside the price list:
 * `{data folder}/content/intake/<brew file name>/`.
 *
 * LAYOUT (docs/intake/PIPELINE.md section 5, as the maintainer decided it)
 *   state.json            run state (engine/intake/state.ts)
 *   overlay.json          accepted results (engine/intake/overlay.ts): applied
 *                         to a copy of the brew at Foundry export and, for
 *                         native fields, at deploy. Not written into the
 *                         brew file, the creator's copy, unless they choose
 *                         "apply to file" (`writeIntakeToFile`).
 *   foundry-send.json     what Send to Foundry has ticked, and what went to
 *                         which world (engine/foundry/send-log.ts). Undo
 *                         leaves it alone. A world is kept under its own
 *                         id, or its address with a bridge older than 1.20.0;
 *                         `loadSendLog` merges what's under the address into
 *                         what's under the id.
 *   foundry-sent/<world>/<pack>.json  each document as it last went to a
 *                         world (engine/foundry/sent-copies.ts). Undo leaves
 *                         these alone too.
 *   foundry-sent/<world>/undo/<row>.json  what an entry's last update in
 *                         Foundry replaced there (engine/foundry/entry-undo.ts),
 *                         and one with what sends were replacing (held-docs.ts)
 *   foundry-sent/merged-<world>-<time>/  what was under a world's address,
 *                         once it's all under its id. Nothing reads it; lib/fs
 *                         can't delete.
 *   foundry-edits.json    values taken from Foundry that every build of the
 *                         book has (engine/foundry/saved-edits.ts). Undo
 *                         leaves these alone too; an entry's in Foundry
 *                         takes back those its update saved.
 *   calls/<id>.md         a call's prompt, for the agent and copy-paste
 *   calls/<id>.json       what the call asked about (records, hashes, kind)
 *   replies/<id>.json     the reply, as it came back (written before any check)
 *   results/<id>.json     the reply, checked: per record verdict, errors,
 *                         the side data and native edits, before/after lines
 *   backups/<time>-*.json overlay and state before each accept or undo
 *   backups/<time>-to-file/  the brew file, overlay and state before an
 *                         "apply to file" wrote accepted native fields into
 *                         the brew (the one write into the creator's file,
 *                         their choice; its backup stays here, never in the
 *                         homebrew folder; written.json: the file's path and
 *                         the hash of what was written. "Undo" restores the
 *                         overlay and state from it, and the file only if it
 *                         is still what the write left)
 *   report.md             the last check's summary
 *   source/               "Build New Source": input.md (the pasted markdown),
 *                         pdf.json (page text, words, bookmarks) and
 *                         converted.json (what the converter made)
 *   results/<id>.json     for a build call: its checked records and failures
 *
 * Every write is write-to-temp then rename, as `writeText` isn't atomic in
 * either runtime. Runs in both runtimes through lib/fs; the desktop calls it
 * in the webview, the web app through /api/homebrew/files/[file]/intake.
 */
import { fs, isMissing, path, type DirEntry } from '#lib/fs/index.ts';
import { emptySendLog, parseSendLog, sendLogText, withSent, type SendLog, type SentUpdate, type WorldRef } from '#lib/engine/foundry/send-log.ts';
import { parseCopies, withCopies, type CopiesUpdate, type PackCopies } from '#lib/engine/foundry/sent-copies.ts';
import { savedUndo, type HeldUpdate } from '#lib/engine/foundry/held-docs.ts';
import { lostByRow, parseUndo, type EntryUndo, type UndoUpdate, type WorldLosses } from '#lib/engine/foundry/entry-undo.ts';
import { mergeNewest, mergeUndo, withEditsMoved, withMoved } from '#lib/engine/foundry/world-merge.ts';
import { changedEdits, editsText, parseEdits, type EditsUndo, type SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import { isBuildKind, lossWaiting, type BuildListing, type BuildResult, type BuildSourceStored } from '#lib/engine/build/index.ts';
import {
  callFileText,
  emptyIntakeState,
  fileUndo,
  latestUndo,
  movedHashes,
  TO_FILE_SUFFIX,
  writtenHash,
  type WrittenRecord,
  emptyOverlay,
  ingestPastedReply,
  intakeOverlayText,
  intakeStateText,
  parseIntakeOverlay,
  parseIntakeState,
  parseJsonReply,
  textHash,
  type IntakeCallMeta,
  type IntakeFiles,
  type IntakeOverlay,
  type IntakeResultFile,
  type IntakeState,
  type MovedRecord,
} from '#lib/engine/intake/index.ts';
import { errorText, isObj } from '#lib/util.ts';
import { readAgentChoice, type AgentChoice } from '#lib/agent-answer.ts';
import { configProvider } from './config.ts';

const RELATIVE = path.join('content', 'intake');

/** The app data folder the intake files live under (`content/intake`). */
export const intakeRoot = (): string => path.join(configProvider().root(), RELATIVE);

/** A brew's folder name: its file name without `.json`, made safe. */
export function intakeFolderName(brewFile: string): string {
  const base = path.basename(String(brewFile ?? '').trim()).replace(/\.json$/i, '');
  const safe = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
  if (!safe || safe === '.' || safe === '..') throw new Error('Invalid brew file name');
  return safe;
}

export const intakeDir = (brewFile: string): string =>
  path.join(intakeRoot(), intakeFolderName(brewFile));

/** Write `text` to `file` whole: a temp file beside it, then a rename. */
export async function writeAtomic(file: string, text: string): Promise<void> {
  await fs().mkdir(path.dirname(file));
  const tmp = `${file}.${Date.now().toString(36)}.tmp`;
  await fs().writeText(tmp, text);
  await fs().rename(tmp, file);
}

/** A file's text; null when it can't be read. Not for one that's changed and written back: see `readKept`. */
async function readOr(file: string): Promise<string | null> {
  try {
    return (await fs().readText(file)).replace(/^﻿/, '');
  } catch {
    return null;
  }
}

/**
 * A file that's changed and written back: null only when there is none.
 * Anything else throws: taken for empty, the next save would write it so.
 */
async function readKept<T = string>(file: string, what: string, parse: (text: string) => T = (text) => text as T): Promise<T | null> {
  try {
    return parse((await fs().readText(file)).replace(/^\uFEFF/, ''));
  } catch (e) {
    if (isMissing(e)) return null;
    throw new Error(`${what} couldn't be read. ${file}: ${errorText(e)}`);
  }
}

const RUN = "This book's Send to Foundry run";
const RESULTS = 'The accepted Send to Foundry results';

/** `parse`d, unless nothing of it could be. */
const whole = <T extends { problems: string[]; unread?: true }>(parse: (text: string) => T) => (text: string): T => {
  const parsed = parse(text);
  if (parsed.unread) throw new Error(parsed.problems.join('; '));
  return parsed;
};

/** Call ids are `kind-hash`: nothing that could leave the folder. */
const safeId = (id: string): string => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error(`Invalid call id: ${id}`);
  return id;
};

// ---- state and overlay --------------------------------------------------------

/** The run's state; a new one when there's no file. Throws when that can't be read. */
export async function loadIntakeState(
  brewFile: string,
): Promise<{ state: IntakeState; problems: string[] }> {
  const read = await readKept(path.join(intakeDir(brewFile), 'state.json'), RUN, whole(parseIntakeState));
  return read ?? { state: emptyIntakeState(), problems: [] };
}

export async function saveIntakeState(brewFile: string, state: IntakeState): Promise<void> {
  await writeAtomic(path.join(intakeDir(brewFile), 'state.json'), intakeStateText(state));
}

/** The accepted results; none when there's no file. Throws when that can't be read. */
export async function loadIntakeOverlay(
  brewFile: string,
): Promise<{ overlay: IntakeOverlay; problems: string[]; exists: boolean }> {
  const read = await readKept(path.join(intakeDir(brewFile), 'overlay.json'), RESULTS, whole(parseIntakeOverlay));
  return read ? { ...read, exists: true } : { overlay: emptyOverlay(), problems: [], exists: false };
}

// ---- what was sent ------------------------------------------------------------

const sendLogPath = (brewFile: string): string => path.join(intakeDir(brewFile), 'foundry-send.json');

/**
 * What was sent; nothing when there's no file. Throws when that can't be read.
 * `world`: the one about to be read, compared or sent to; what
 * was kept of it under its address is kept under its own id from then on. Ask
 * with it first: the copies and undo files are only read under its key. Throws
 * when that can't be moved.
 */
export async function loadSendLog(brewFile: string, world?: Pick<WorldRef, 'key' | 'was'>): Promise<SendLog> {
  if (world?.was !== undefined && world.was !== world.key) await moveWorld(brewFile, world.key, world.was);
  return (await readKept(sendLogPath(brewFile), 'The record of what was sent to Foundry', parseSendLog)) ?? emptySendLog();
}

/** Saves of one file, or in one world's folder, wait their turn: each changes its part of what is there. */
const turns = new Map<string, Promise<unknown>>();

function inTurn<T>(file: string, save: () => Promise<T>): Promise<T> {
  const mine = (turns.get(file) ?? Promise.resolve()).catch(() => undefined).then(save);
  turns.set(file, mine);
  return mine;
}

const changeSendLog = (brewFile: string, change: (log: SendLog) => SendLog): Promise<void> =>
  inTurn(sendLogPath(brewFile), async () => writeAtomic(sendLogPath(brewFile), sendLogText(change(await loadSendLog(brewFile)))));

/** The entries ticked on Send to Foundry. */
export const saveTicked = (brewFile: string, { all, ticked }: Pick<SendLog, 'all' | 'ticked'>): Promise<void> =>
  changeSendLog(brewFile, (log) => ({ ...log, all, ticked }));

/** Whether official features its classes list are copied. */
export const saveCopyOfficial = (brewFile: string, on: boolean): Promise<void> =>
  changeSendLog(brewFile, ({ copyOfficial: _, ...log }) => ({ ...log, ...(on && { copyOfficial: true }) }));

/** What a send put in a world. */
export const recordSent = (brewFile: string, update: SentUpdate): Promise<void> =>
  changeSendLog(brewFile, (log) => withSent(log, update));

/** A world's key can hold any character, so its folder is named by its hash. */
const sentDir = (brewFile: string, world: string): string => path.join(intakeDir(brewFile), 'foundry-sent', textHash(world));

/** A compendium's collection id is `scope.name`: nothing that could leave the folder. */
function copiesPath(brewFile: string, world: string, pack: string): string {
  if (!/^[\w-]+\.[\w-]+$/.test(pack)) throw new Error(`Invalid compendium: ${pack}`);
  return path.join(sentDir(brewFile, world), `${pack}.json`);
}

const readCopies = async (file: string): Promise<PackCopies> => (await readKept(file, 'The copies of what was sent to Foundry', parseCopies)) ?? {};

/** One compendium's documents as they last went to a world, by id; none when there's no file. Throws when that can't be read. */
export const getSentCopies = async (brewFile: string, world: string, pack: string): Promise<PackCopies> =>
  readCopies(copiesPath(brewFile, world, pack));

/** Keep what a send put in a compendium. */
export async function saveSentCopies(brewFile: string, update: CopiesUpdate): Promise<void> {
  const file = copiesPath(brewFile, update.world, update.pack);
  await inTurn(sentDir(brewFile, update.world), async () => writeAtomic(file, JSON.stringify(withCopies(await readCopies(file), update))));
}

/** The names of a folder's JSON files; null when there's no folder. */
async function jsonIn(dir: string): Promise<string[] | null> {
  try {
    return (await fs().readDir(dir)).filter((e) => e.isFile && e.name.endsWith('.json')).map((e) => e.name);
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}

/** What a file of `moveWorld` holds. The one that's damaged is the only one named: the other is whole, and may be all there is. */
function whatIn<T>(file: string, text: string, parse: (text: string) => T): T {
  try {
    return parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error(`A record of earlier sends to this world is damaged, so they can't be used now. Mend it, or move it out of that folder, then try again. ${file}: ${errorText(e)}`);
  }
}

/** Do it; failing, say which file it was. */
async function moving<T>(file: string, move: () => Promise<T>): Promise<T> {
  try {
    return await move();
  } catch (e) {
    throw new Error(`The record of earlier sends to this world couldn't be moved, so it can't be used now. ${file}: ${errorText(e)}`);
  }
}

/** The same for the note each saved edit has of the world. When they can't be read, no book is built or sent, so it waits for the next time. */
const moveEdits = (brewFile: string, key: string, was: string): Promise<void> =>
  inTurn(editsPath(brewFile), async () => {
    const edits = await getSavedEdits(brewFile).catch(() => []);
    const moved = withEditsMoved(edits, { key, was });
    if (moved !== edits) await moving(editsPath(brewFile), () => writeAtomic(editsPath(brewFile), editsText(moved)));
  });

/**
 * What's under a world's address (`was`), merged into what's under its id: the
 * copies and undo files, what the saved edits note of it, then the log, and only
 * then the address's folder goes.
 * Merging twice is the same as once, so stopped at any step, the next time
 * finishes it. That throws, and so does a file of both that can't be read:
 * nothing may change under the id while newer records wait under the address.
 * An update may be at work in the world, so nothing is saved in either folder
 * meanwhile.
 */
const moveWorld = (brewFile: string, key: string, was: string): Promise<void> => {
  const [from, to] = [sentDir(brewFile, was), sentDir(brewFile, key)];
  return inTurn(sendLogPath(brewFile), () => inTurn(from, () => inTurn(to, move)));

  async function move(): Promise<void> {
    const log = await loadSendLog(brewFile);
    const merge = async <T>(name: string, parse: (text: string) => T, both: (mine: T, other: T) => T) => {
      const [other, mine] = [path.join(from, name), path.join(to, name)];
      const text = await moving(other, () => fs().readText(other));
      const own = await moving(mine, () => fs().readText(mine).catch((e) => (isMissing(e) ? null : Promise.reject(e))));
      // With none there it goes as it is: a damaged one may still be mended.
      const merged = own === null ? text : JSON.stringify(both(whatIn(mine, own, parse), whatIn(other, text, parse)));
      await moving(mine, () => writeAtomic(mine, merged));
    };
    const copies = await moving(from, () => jsonIn(from));
    let left = copies !== null;
    if (left && !(await fs().exists(to))) {
      await moving(from, () => fs().rename(from, to));
      left = false;
    }
    if (left) {
      for (const name of copies ?? []) await merge(name, parseCopies, mergeNewest);
      for (const name of (await moving(from, () => jsonIn(path.join(from, 'undo')))) ?? []) await merge(path.join('undo', name), parseUndo, mergeUndo);
    }
    await moveEdits(brewFile, key, was);
    const moved = withMoved(log, { key, was });
    if (moved !== log) await moving(sendLogPath(brewFile), () => writeAtomic(sendLogPath(brewFile), sendLogText(moved)));
    if (left) await moving(from, () => fs().rename(from, path.join(path.dirname(from), `merged-${textHash(was)}-${Date.now().toString(36)}`)));
  }
};

const undoDir = (brewFile: string, world: string): string => path.join(sentDir(brewFile, world), 'undo');
const undoPath = (brewFile: string, world: string, row: string): string => path.join(undoDir(brewFile, world), `${textHash(row)}.json`);

/** Null when there's no file. One that can't be read may hold the only copy of a document, so that throws. */
async function readUndo(file: string): Promise<EntryUndo | null> {
  try {
    return parseUndo(await fs().readText(file));
  } catch (e) {
    if (isMissing(e)) return null;
    throw new Error(`The record of this entry's last update in Foundry couldn't be read, so it can't be updated or undone now. ${file}: ${errorText(e)}`);
  }
}

/** What an entry's last update in a world can be undone with, or null. Throws when that can't be read. */
export const getEntryUndo = async (brewFile: string, world: string, row: string): Promise<EntryUndo | null> => readUndo(undoPath(brewFile, world, row));

/** The documents the last update of each entry in a world may have lost, and which of the undo files couldn't be read. */
export async function getLostDocs(brewFile: string, world: string): Promise<WorldLosses> {
  const dir = undoDir(brewFile, world);
  const unread: Record<string, string> = {};
  let entries: DirEntry[];
  try {
    entries = await fs().readDir(dir);
  } catch (e) {
    // With no name to go by, it can be anyone's.
    return { lost: {}, unread: isMissing(e) ? {} : { '': dir } };
  }
  const read = entries
    .filter((e) => e.isFile && e.name.endsWith('.json'))
    .map((e) => {
      const file = path.join(dir, e.name);
      return readUndo(file).catch(() => {
        unread[e.name.slice(0, -'.json'.length)] = file;
        return null;
      });
    });
  return { lost: lostByRow(await Promise.all(read)), unread };
}

/** Keep it, or add to it. Throws, and leaves the file alone, when what's there can't be read. */
export async function saveEntryUndo(brewFile: string, update: UndoUpdate | HeldUpdate): Promise<void> {
  const file = undoPath(brewFile, update.world, update.row);
  await inTurn(sentDir(brewFile, update.world), async () => writeAtomic(file, JSON.stringify(savedUndo(await readUndo(file), update))));
}

const editsPath = (brewFile: string): string => path.join(intakeDir(brewFile), 'foundry-edits.json');

/** The values taken from Foundry; none when there's no file. Throws when that can't be read: a build without them would undo them in Foundry. */
export async function getSavedEdits(brewFile: string): Promise<SavedEdit[]> {
  const file = editsPath(brewFile);
  try {
    return parseEdits((await fs().readText(file)).replace(/^\uFEFF/, ''));
  } catch (e) {
    if (isMissing(e)) return [];
    throw new Error(`The edits saved from Foundry couldn't be read, so this book can't be built for Foundry now. ${file}: ${errorText(e)}`);
  }
}

/** Save edits, take some out by id, or take back what an update did (`undo`). Gives those there were just before. Throws, and leaves the file alone, when what's there can't be read. */
export const changeSavedEdits = (brewFile: string, change: { add?: SavedEdit[]; remove?: string[]; undo?: EditsUndo }): Promise<SavedEdit[]> =>
  inTurn(editsPath(brewFile), async () => {
    const before = await getSavedEdits(brewFile);
    await writeAtomic(editsPath(brewFile), editsText(changedEdits(before, change)));
    return before;
  });

/**
 * The overlay a Foundry export applies, or null when there is none.
 * Throws when there is one it can't read whole: an export without the
 * accepted results would replace the documents that have them.
 */
export async function intakeOverlayFor(brewFile: string): Promise<IntakeOverlay | null> {
  const { overlay, problems } = await loadIntakeOverlay(brewFile);
  if (problems.length)
    throw new Error(`${RESULTS} couldn't be read. ${path.join(intakeDir(brewFile), 'overlay.json')}: ${problems.join('; ')}`);
  return Object.keys(overlay.records).length ? overlay : null;
}

const stamp = (now: Date) => now.toISOString().replace(/[:.]/g, '-');

/**
 * Save the overlay and state together (an accept, a reject, an undo),
 * backing up both as they were first, so "undo" can restore them. Throws, with
 * nothing written, when one of them can't be read to back it up.
 */
export async function saveDecision(
  brewFile: string,
  overlay: IntakeOverlay,
  state: IntakeState,
  now: Date = new Date(),
): Promise<{ backup: string }> {
  const dir = intakeDir(brewFile);
  const backup = stamp(now);
  const prevOverlay = await readKept(path.join(dir, 'overlay.json'), RESULTS);
  const prevState = await readKept(path.join(dir, 'state.json'), RUN);
  await writeAtomic(path.join(dir, 'backups', `${backup}-overlay.json`), prevOverlay ?? intakeOverlayText(emptyOverlay()));
  await writeAtomic(path.join(dir, 'backups', `${backup}-state.json`), prevState ?? intakeStateText(emptyIntakeState()));
  await writeAtomic(path.join(dir, 'overlay.json'), intakeOverlayText(overlay));
  await writeAtomic(path.join(dir, 'state.json'), intakeStateText(state));
  return { backup };
}

/**
 * An entry whose text the app changed itself stays prepared: its hashes move
 * with the text (`movedHashes`). Nothing is decided here, so there's no backup
 * that "Undo last apply" would put back.
 */
export async function keepPrepared(brewFile: string, moved: MovedRecord): Promise<void> {
  const { state } = await loadIntakeState(brewFile);
  const { overlay, problems } = await loadIntakeOverlay(brewFile);
  // Written back, what couldn't be read of it would be gone.
  if (problems.length) throw new Error(`${RESULTS} couldn't be read. ${problems.join('; ')}`);
  const next = movedHashes(overlay, state, [moved]);
  const dir = intakeDir(brewFile);
  const [oldOverlay, newOverlay] = [overlay, next.overlay].map(intakeOverlayText);
  if (newOverlay !== oldOverlay) await writeAtomic(path.join(dir, 'overlay.json'), newOverlay);
  if (intakeStateText(next.state) !== intakeStateText(state)) await saveIntakeState(brewFile, next.state);
}

/** What "Undo last apply" did to the homebrew file, when the last apply was a write into it. */
export interface FileUndone {
  /** The file was put back as it was before the write. */
  restored: boolean;
  /** It was edited since the write (or is gone), so it was left alone. */
  edited: boolean;
  path: string;
  /** The write's backup of the file. */
  backup: string;
}

/**
 * A state backup with the current `build` in it. Undo takes back decisions
 * and writes into the file, not a Build New Source run's progress: rolling
 * that back would send a finished run to an old stage. Left as it is when
 * either text can't be read as JSON, or there is no build now.
 */
function withCurrentBuild(backup: string, current: string | null): string {
  if (current == null) return backup;
  try {
    const now: unknown = JSON.parse(current);
    const was: unknown = JSON.parse(backup);
    if (!isObj(now) || !isObj(was) || now.build === undefined) return backup;
    return `${JSON.stringify({ ...was, build: now.build }, null, 2)}\n`;
  } catch {
    return backup;
  }
}

/**
 * Restore the newest backup; the backup is set aside, so the next undo goes
 * one further back. After an accept or reject: the overlay and state. After
 * a write into the homebrew file (2026-12-15): the overlay and state,
 * and the file too, but only if it is still what the write left
 * (`written.json`'s hash); otherwise it is left alone and `file.edited` says
 * so, with the backup's path. A build in the state stays as it is now. Throws,
 * with nothing written, when the state or a backup can't be read.
 */
export async function undoLastDecision(
  brewFile: string,
): Promise<{ restored: string | null; file?: FileUndone }> {
  const dir = path.join(intakeDir(brewFile), 'backups');
  let last: ReturnType<typeof latestUndo>;
  try {
    last = latestUndo(await fs().readDir(dir));
  } catch {
    return { restored: null };
  }
  if (!last) return { restored: null };
  const root = intakeDir(brewFile);
  const BACKUP = 'The backup';
  const current = await readKept(path.join(root, 'state.json'), RUN);
  if (last.kind === 'decision') {
    const overlay = await readKept(path.join(dir, `${last.stamp}-overlay.json`), BACKUP);
    const saved = await readKept(path.join(dir, `${last.stamp}-state.json`), BACKUP);
    const state = saved == null ? null : withCurrentBuild(saved, current);
    if (overlay != null) await writeAtomic(path.join(root, 'overlay.json'), overlay);
    if (state != null) await writeAtomic(path.join(root, 'state.json'), state);
    for (const kind of ['overlay', 'state'])
      await fs()
        .rename(path.join(dir, `${last.stamp}-${kind}.json`), path.join(dir, `${last.stamp}-${kind}.undone`))
        .catch(() => undefined);
    return { restored: last.stamp };
  }
  const folder = path.join(dir, last.name);
  const overlay = await readKept(path.join(folder, 'overlay.json'), BACKUP);
  const saved = await readKept(path.join(folder, 'state.json'), BACKUP);
  const state = saved == null ? null : withCurrentBuild(saved, current);
  let file: FileUndone | undefined;
  const record = await readKept(path.join(folder, 'written.json'), BACKUP);
  if (record != null) {
    const written = JSON.parse(record) as WrittenRecord;
    const backup = path.join(folder, path.basename(written.path));
    // Read whole (a BOM kept): the hash is of the text as written.
    const before = await fs().readText(backup).catch(() => null);
    const current = await fs().readText(written.path).catch(() => null);
    const can = fileUndo(current, written);
    if (can === 'restore' && before != null) {
      await writeAtomic(written.path, before);
      file = { restored: true, edited: false, path: written.path, backup };
    } else file = { restored: false, edited: true, path: written.path, backup };
  }
  if (overlay != null) await writeAtomic(path.join(root, 'overlay.json'), overlay);
  if (state != null) await writeAtomic(path.join(root, 'state.json'), state);
  // Set aside; the file's copy stays in it, at the path undo reports.
  const moved = await fs()
    .rename(folder, `${folder}.undone`)
    .then(() => true)
    .catch(() => false);
  if (file && moved) file.backup = path.join(`${folder}.undone`, path.basename(file.backup));
  return { restored: last.stamp, ...(file ? { file } : {}) };
}

// ---- the app's settings: call size, agent -------------------------------------

/**
 * The app's intake settings, `content/intake/settings.json`: the call size
 * for every book, and the agent that answers requests (read by the desktop
 * app's Rust side too, crates/hm-core/src/acp_agent.rs).
 */
export interface IntakeSettings {
  /** Tokens of records per call (engine/intake/plan.ts `callSizeOptions`). */
  callTokens?: number;
  agent?: AgentChoice;
}

export async function loadIntakeSettings(): Promise<IntakeSettings> {
  const text = await readOr(path.join(intakeRoot(), 'settings.json'));
  if (text == null) return {};
  let raw: { callTokens?: unknown; agent?: unknown };
  try {
    raw = JSON.parse(text) as typeof raw;
  } catch {
    return {};
  }
  const agent = readAgentChoice(raw.agent);
  return {
    ...(typeof raw.callTokens === 'number' && raw.callTokens > 0 ? { callTokens: raw.callTokens } : {}),
    ...(agent ? { agent } : {}),
  };
}

/** Set the settings given (null clears one); the others stay as saved. */
export async function saveIntakeSettings(change: { callTokens?: number | null; agent?: AgentChoice | null }): Promise<void> {
  const out = await loadIntakeSettings();
  if (change.callTokens !== undefined) {
    if (change.callTokens && change.callTokens > 0) out.callTokens = Math.round(change.callTokens);
    else delete out.callTokens;
  }
  if (change.agent !== undefined) {
    const agent = readAgentChoice(change.agent);
    if (agent) out.agent = agent;
    else delete out.agent;
  }
  await writeAtomic(path.join(intakeRoot(), 'settings.json'), `${JSON.stringify(out, null, 2)}\n`);
}

/** This book's call size (kept in its state), or null to use the app's. */
export async function setIntakeCallTokens(brewFile: string, callTokens: number | null): Promise<void> {
  const { state } = await loadIntakeState(brewFile);
  const { callTokens: _old, ...rest } = state;
  await saveIntakeState(brewFile, callTokens && callTokens > 0 ? { ...rest, callTokens: Math.round(callTokens) } : rest);
}

/**
 * Calls a re-plan left behind (engine/intake/steps.ts `staleCalls`): their
 * files move to `calls/superseded/`, so they no longer list as requests.
 */
export async function retireCalls(brewFile: string, ids: readonly string[]): Promise<void> {
  const dir = path.join(intakeDir(brewFile), 'calls');
  if (!ids.length) return;
  await fs().mkdir(path.join(dir, 'superseded'));
  for (const id of ids)
    for (const ext of ['.md', '.json'])
      await fs()
        .rename(path.join(dir, `${safeId(id)}${ext}`), path.join(dir, 'superseded', `${safeId(id)}${ext}`))
        .catch(() => undefined);
}

/**
 * The answers of calls asked again under the same id (an answer that failed
 * its check): each reply and its result move to `superseded/` in their
 * folders, so the call waits for a new answer.
 */
export async function setAsideReplies(brewFile: string, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  for (const folder of ['replies', 'results']) {
    const dir = path.join(intakeDir(brewFile), folder);
    await fs().mkdir(path.join(dir, 'superseded'));
    for (const id of ids)
      await fs()
        .rename(path.join(dir, `${safeId(id)}.json`), path.join(dir, 'superseded', `${safeId(id)}.json`))
        .catch(() => undefined);
  }
}

// ---- calls, replies, results --------------------------------------------------------

/** What a call asked about: `calls/<id>.json` (records, hashes, kind, the prompt's size). */
export type IntakeCallFile = IntakeCallMeta;

export async function writeCall(
  brewFile: string,
  call: IntakeCallFile,
  callText: string,
): Promise<{ prompt: string; meta: string }> {
  const dir = path.join(intakeDir(brewFile), 'calls');
  const id = safeId(call.id);
  const prompt = path.join(dir, `${id}.md`);
  const meta = path.join(dir, `${id}.json`);
  await writeAtomic(prompt, callText);
  await writeAtomic(meta, `${JSON.stringify(call, null, 2)}\n`);
  return { prompt, meta };
}

export async function listCalls(brewFile: string): Promise<IntakeCallFile[]> {
  const dir = path.join(intakeDir(brewFile), 'calls');
  let names: string[];
  try {
    names = (await fs().readDir(dir)).filter((e) => e.isFile && e.name.endsWith('.json')).map((e) => e.name);
  } catch {
    return [];
  }
  const texts = await fs().readManyText(names.map((n) => path.join(dir, n)));
  const out: IntakeCallFile[] = [];
  for (const t of texts) {
    if (t == null) continue;
    try {
      out.push(JSON.parse(t) as IntakeCallFile);
    } catch {
      /* a broken call file is skipped; plan writes it again */
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export const callPromptPath = (brewFile: string, id: string): string =>
  path.join(intakeDir(brewFile), 'calls', `${safeId(id)}.md`);

export const replyPath = (brewFile: string, id: string): string =>
  path.join(intakeDir(brewFile), 'replies', `${safeId(id)}.json`);

export async function readCallPrompt(brewFile: string, id: string): Promise<string | null> {
  return readOr(callPromptPath(brewFile, id));
}

/** A call's reply as it came back, or null. */
export async function readReply(brewFile: string, id: string): Promise<string | null> {
  return readOr(replyPath(brewFile, id));
}

/** Keep a reply (pasted, or from a model call) the moment it arrives. */
export async function writeReply(brewFile: string, id: string, text: string): Promise<string> {
  const file = replyPath(brewFile, id);
  await writeAtomic(file, text);
  return file;
}

/** A call's meta file, or null when there is none (or it can't be read). */
async function readCallMeta(brewFile: string, id: string): Promise<IntakeCallFile | null> {
  const text = await readOr(path.join(intakeDir(brewFile), 'calls', `${safeId(id)}.json`));
  if (text == null) return null;
  try {
    return JSON.parse(text) as IntakeCallFile;
  } catch {
    return null;
  }
}

/**
 * Keep a reply pasted for one call. A build request's reply isn't an intake
 * reply (no `records` list): any JSON object is kept, and the build's own
 * checks read it. Every other call keeps the intake's rules.
 */
export async function keepPastedReply(brewFile: string, id: string, text: string): Promise<{ path: string }> {
  const meta = await readCallMeta(brewFile, id);
  if (meta && isBuildKind(meta.kind)) {
    const { value, error } = parseJsonReply(text);
    if (!isObj(value)) throw new Error(error ?? 'Not a reply: expected a JSON object');
    return { path: await writeReply(brewFile, id, `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n`) };
  }
  const got = ingestPastedReply(text);
  if (!got.text) throw new Error(got.error ?? 'Not a reply');
  return { path: await writeReply(brewFile, id, got.text) };
}

export async function writeResult(brewFile: string, id: string, result: unknown): Promise<void> {
  await writeAtomic(
    path.join(intakeDir(brewFile), 'results', `${safeId(id)}.json`),
    `${JSON.stringify(result, null, 2)}\n`,
  );
}

export async function readResult<T = unknown>(brewFile: string, id: string): Promise<T | null> {
  const text = await readOr(path.join(intakeDir(brewFile), 'results', `${safeId(id)}.json`));
  if (text == null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

// ---- a build's source and results --------------------------------------------------

const sourceFile = (brewFile: string, name: string): string => path.join(intakeDir(brewFile), 'source', name);

/** Keep what the run needs of the input: the markdown, the PDF's facts, the converter's records. */
export async function writeBuildSource(brewFile: string, source: BuildSourceStored): Promise<void> {
  await writeAtomic(sourceFile(brewFile, 'input.md'), source.markdown);
  if (source.pdf) await writeAtomic(sourceFile(brewFile, 'pdf.json'), `${JSON.stringify(source.pdf)}\n`);
  if (source.converted) await writeAtomic(sourceFile(brewFile, 'converted.json'), `${JSON.stringify(source.converted, null, 2)}\n`);
}

/** The kept input; an empty markdown when the run has none. */
export async function readBuildSource(brewFile: string): Promise<BuildSourceStored> {
  const markdown = (await readOr(sourceFile(brewFile, 'input.md'))) ?? '';
  const json = async <T>(name: string): Promise<T | undefined> => {
    const text = await readOr(sourceFile(brewFile, name));
    if (text == null) return undefined;
    try {
      return JSON.parse(text) as T;
    } catch {
      return undefined;
    }
  };
  const pdf = await json<NonNullable<BuildSourceStored['pdf']>>('pdf.json');
  const converted = await json<NonNullable<BuildSourceStored['converted']>>('converted.json');
  return { markdown, ...(pdf ? { pdf } : {}), ...(converted ? { converted } : {}) };
}

const isBuildResult = (v: unknown): v is BuildResult =>
  isObj(v) && isObj(v.records) && !Array.isArray(v.records) && Array.isArray(v.failed);

/** The build results of these calls (all of the folder's when `ids` is unset); an intake result isn't one. */
export async function readBuildResults(brewFile: string, ids?: string[]): Promise<Record<string, BuildResult>> {
  const out: Record<string, BuildResult> = {};
  for (const id of ids ?? (await idsIn(brewFile, 'results'))) {
    const r = await readResult(brewFile, id);
    if (isBuildResult(r)) out[id] = r;
  }
  return out;
}

export async function writeReport(brewFile: string, text: string): Promise<string> {
  const file = path.join(intakeDir(brewFile), 'report.md');
  await writeAtomic(file, text);
  return file;
}

/**
 * Every Build New Source run: the intake folders whose state has a `build`,
 * unfinished ones first, then done ones, each by file name. A folder that
 * isn't its brew's own (a copy, renamed) is skipped.
 */
export async function listBuildRuns(): Promise<BuildListing[]> {
  const root = intakeRoot();
  let dirs: string[];
  try {
    dirs = (await fs().readDir(root)).filter((e) => e.isDirectory).map((e) => e.name);
  } catch {
    return [];
  }
  const texts = await fs().readManyText(dirs.map((d) => path.join(root, d, 'state.json')));
  const out: BuildListing[] = [];
  texts.forEach((text, i) => {
    if (text == null) return;
    const build = parseIntakeState(text.replace(/^\uFEFF/, '')).state.build;
    if (!build || typeof build.source.file !== 'string') return;
    const own = (() => {
      try {
        return intakeFolderName(build.source.file) === dirs[i];
      } catch {
        return false;
      }
    })();
    if (!own) return;
    out.push({
      file: build.source.file,
      stage: build.stage,
      ...(build.source.full ? { full: build.source.full } : {}),
      ...(build.landedAt ? { landedAt: build.landedAt } : {}),
      ...(build.savedAt ? { savedAt: build.savedAt } : {}),
      ...(build.sentToFoundry ? { sentToFoundry: build.sentToFoundry } : {}),
      ...(lossWaiting(build) ? { lossWaiting: true as const } : {}),
      ...(build.fromFile ? { fromFile: true as const } : {}),
    });
  });
  const done = (b: BuildListing): number => (b.stage === 'done' ? 1 : 0);
  return out.sort((a, b) => done(a) - done(b) || a.file.localeCompare(b.file));
}

// ---- the review page ----------------------------------------------------------------

/** File names (without `.json`) in one of the brew's folders. */
async function idsIn(brewFile: string, folder: string): Promise<string[]> {
  try {
    return (await fs().readDir(path.join(intakeDir(brewFile), folder)))
      .filter((e) => e.isFile && e.name.endsWith('.json'))
      .map((e) => e.name.slice(0, -'.json'.length));
  } catch {
    return [];
  }
}

/** Whether "undo" has a backup to restore. */
export async function canUndoDecision(brewFile: string): Promise<boolean> {
  try {
    return latestUndo(await fs().readDir(path.join(intakeDir(brewFile), 'backups'))) != null;
  } catch {
    return false;
  }
}

/** Everything the Send to Foundry page reads: state, calls, checked results, which calls have replies, the overlay. */
export async function loadIntakeFiles(brewFile: string): Promise<IntakeFiles> {
  const [{ state, problems }, calls, replied, resultIds, { overlay, problems: overlayProblems }, canUndo] =
    await Promise.all([
      loadIntakeState(brewFile),
      listCalls(brewFile),
      idsIn(brewFile, 'replies'),
      idsIn(brewFile, 'results'),
      loadIntakeOverlay(brewFile),
      canUndoDecision(brewFile),
    ]);
  const settings = await loadIntakeSettings();
  const dir = path.join(intakeDir(brewFile), 'results');
  const texts = await fs().readManyText(resultIds.map((id) => path.join(dir, `${id}.json`)));
  const results: Record<string, IntakeResultFile> = {};
  texts.forEach((t, i) => {
    if (t == null) return;
    try {
      results[resultIds[i]] = JSON.parse(t) as IntakeResultFile;
    } catch {
      /* a broken result is checked again */
    }
  });
  return {
    state,
    problems: [...problems, ...overlayProblems.map((p) => `overlay: ${p}`)],
    calls,
    results,
    replied,
    overlay,
    canUndo,
    ...(settings.callTokens ? { appCallTokens: settings.callTokens } : {}),
    dataRoot: configProvider().root(),
    dir: intakeDir(brewFile),
  };
}

/** The replies of these calls, as they came back (null where there is none). */
export async function readReplies(brewFile: string, ids: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const id of ids) out[id] = await readReply(brewFile, id);
  return out;
}

/**
 * A plan's calls (each call's prompt file, with the reply path for an
 * agent, and its meta file) and the state with them marked sent.
 */
export async function writeIntakePlan(
  brewFile: string,
  calls: { meta: IntakeCallFile; prompt: string }[],
  state: IntakeState,
): Promise<void> {
  for (const { meta, prompt } of calls)
    await writeCall(brewFile, meta, callFileText(meta, prompt, replyPath(brewFile, meta.id)));
  await saveIntakeState(brewFile, state);
}

/**
 * Deterministic fixes (engine/intake/fixes.ts `fixStep`): their call's
 * files, its reply and checked result, written at once, and the state.
 */
export async function writeIntakeFixes(
  brewFile: string,
  fix: { meta: IntakeCallFile; callText: string; reply: string; result: IntakeResultFile },
  state: IntakeState,
): Promise<void> {
  const id = safeId(fix.meta.id);
  await writeCall(brewFile, fix.meta, fix.callText);
  await writeReply(brewFile, id, fix.reply);
  await writeResult(brewFile, id, fix.result);
  await saveIntakeState(brewFile, state);
}

/**
 * "Apply to file": write accepted native fields into the brew
 * (engine/intake/apply-file.ts `planFileWrite` made `text`), with the
 * overlay and state that mark them written. The brew is checked to be as
 * it was when the plan was made (`expected`), then the brew, overlay and
 * state are backed up to `backups/<time>-to-file/` in the app data, never
 * beside the brew. Throws, with nothing written, when the overlay or state
 * can't be read to back it up.
 */
export async function writeIntakeToFile(
  brewFile: string,
  brewPath: string,
  write: { expected: string; text: string; overlay: IntakeOverlay; state: IntakeState },
  now: Date = new Date(),
): Promise<{ backup: string; path: string }> {
  let current: string;
  try {
    current = await fs().readText(brewPath);
  } catch {
    throw new Error(`Homebrew file not found: ${brewFile}`);
  }
  if (current !== write.expected)
    throw new Error('The file changed since this was worked out. Look at the changes again, then apply.');
  const dir = intakeDir(brewFile);
  const backup = path.join(dir, 'backups', `${stamp(now)}${TO_FILE_SUFFIX}`);
  const prevOverlay = await readKept(path.join(dir, 'overlay.json'), RESULTS);
  const prevState = await readKept(path.join(dir, 'state.json'), RUN);
  await writeAtomic(path.join(backup, path.basename(brewPath)), current);
  await writeAtomic(path.join(backup, 'overlay.json'), prevOverlay ?? intakeOverlayText(emptyOverlay()));
  await writeAtomic(path.join(backup, 'state.json'), prevState ?? intakeStateText(emptyIntakeState()));
  // What undo checks before putting the file back: is it still what this write left?
  const written: WrittenRecord = { path: brewPath, hash: writtenHash(write.text), at: now.toISOString() };
  await writeAtomic(path.join(backup, 'written.json'), `${JSON.stringify(written, null, 2)}\n`);
  await writeAtomic(brewPath, write.text);
  await writeAtomic(path.join(dir, 'overlay.json'), intakeOverlayText(write.overlay));
  await writeAtomic(path.join(dir, 'state.json'), intakeStateText(write.state));
  return { backup, path: brewPath };
}

/**
 * Keep the brew's text before a "make changes" merge, as
 * `backups/change-<time>.json` in the run folder. The name has neither the
 * `-overlay.json` ending nor the `-to-file` one, so Undo never mistakes it
 * for its own. Returns the path.
 */
export async function writeChangeBackup(brewFile: string, text: string, now: Date = new Date()): Promise<string> {
  const target = path.join(intakeDir(brewFile), 'backups', `change-${stamp(now)}.json`);
  await writeAtomic(target, text);
  return target;
}

/**
 * Move a brew's intake folder aside whole, to `<folder> (set aside <time>)`
 * beside it, when it holds anything. For a build the creator removes, and for a
 * new build on a name whose brew is gone: its overlay would otherwise be
 * applied to the new one. Nothing is deleted (the fs layer has no remove). Returns the new path, or null.
 */
export async function setAsideIntakeFolder(brewFile: string, now: Date = new Date()): Promise<string | null> {
  const dir = intakeDir(brewFile);
  const entries = await fs().readDir(dir).catch(() => []);
  if (!entries.length) return null;
  const target = `${dir} (set aside ${stamp(now)})`;
  await fs().rename(dir, target);
  return target;
}

/** Checked replies (results files), the state with them recorded, and the report. */
export async function writeIntakeCheck(
  brewFile: string,
  results: IntakeResultFile[],
  state: IntakeState,
  report?: string,
): Promise<void> {
  for (const r of results) await writeResult(brewFile, r.call, r);
  await saveIntakeState(brewFile, state);
  if (report != null) await writeReport(brewFile, report);
}
