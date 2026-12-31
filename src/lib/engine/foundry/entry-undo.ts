/**
 * engine/foundry/entry-undo.ts: what "Undo last update" puts back, for one
 * entry in one world, and which documents an update lost.
 *
 * It's one file (services/intake-service.ts), saved before an update writes
 * anything, and added to at each compendium and batch, so one that stops
 * halfway can be undone too. An undo empties it. It can hold the only copy of a
 * document, so one that can't be read isn't none: that throws, and nothing is
 * written over it.
 *
 * LOST DOCUMENTS
 *   The bridge replaces a document by deleting it, then making the new one. When
 *   the world closes in between, or Foundry takes neither the new one nor the
 *   old one back, `before` holds the only copy. The next update carries it along
 *   in `lost`, until an undo puts it back or a send really writes it again. One
 *   that was seen in Foundry after the update (`after`), or sent again since and
 *   missing now, was deleted there by someone.
 *
 * AN UPDATE THAT WRITES NOTHING IN FOUNDRY
 *   can still have changed the homebrew file (`file`) or the saved edits
 *   (`edits`), and is undone like any other: undoing it leaves Foundry alone, and
 *   the one before it is the last again (`was`). That goes back over several,
 *   `STEPS` at most, to the last that wrote in Foundry.
 *   One that did nothing at all, as it only noted a version, leaves nothing to
 *   undo, so the one before it stays the last. It gives the line and the copies
 *   its own time all the same, and so does an update of another entry that shares
 *   a document; `written` on those says when the document last went, and only that
 *   tells a later send (`wentAt`). An undo of the one before puts those copies
 *   back too, so it has the compendia of both.
 *
 * WHAT IT DID IN THE APP COMES FIRST
 *   The file and the edits change before anything goes to Foundry, so what undoes
 *   that is saved by itself first, and the update's own undo of the same time
 *   takes its place. Stopped in between, the press can still be undone.
 *
 * WHAT COMES IN MEANWHILE
 *   The records of another address can be merged in (world-merge.ts) between
 *   the read of this file and a save. A new update's undo takes those along
 *   (`withUndo`); one that's being undone isn't saved over them (`of`).
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { valueHash } from '../intake/state.ts';
import { unstamped } from './entry-merge.ts';
import { tidyHtml } from './html-tidy.ts';
import { isEditsDone, type EditsDone, type EditsUndo } from './saved-edits.ts';
import type { FieldSet, RecordRef } from './json-edit.ts';
import type { SentLine } from './send-log.ts';
import { wentAt, type SentCopy } from './sent-copies.ts';

/** A value of Foundry's that an update wrote into the homebrew file. */
export interface FileValue {
  /** What it is, and the two values, as the list said them. */
  what: string;
  foundry: string | null;
  file: string | null;
  sets: FieldSet[];
}

/** What an update did to an entry's record in the homebrew file. */
export interface FileDone {
  record: RecordRef;
  /** The document it becomes, by `docKey`. */
  doc: string;
  values: FileValue[];
}

export interface EntryUndo {
  /** The entry's row id. */
  row: string;
  /** The update's time, which its log line and copies have too. */
  at: string;
  /** The compendia it got to, by type key; filled in just before each is written. */
  packs: Record<string, string>;
  /** Foundry's documents it changes as they were, by `docKey`; null: it makes that one. */
  before: Record<string, Obj | null>;
  /** `looseStamp` of each one it was about to write, saved just before; null: to delete. Only these are undone. */
  wrote: Record<string, string | null>;
  /** `stampOf` each one once its batch was read back; null: gone. */
  after: Record<string, string | null>;
  /** The copies the entry's documents had, by `docKey`; null: none. */
  copies: Record<string, SentCopy | null>;
  /** Its log line, and when the world was last sent to. */
  line: SentLine | null;
  sentAt: string;
  /** Those an earlier update lost, by `docKey`. */
  lost: Record<string, LostDoc>;
  /** What it did to the edits saved in the app, which an undo takes back. */
  edits?: EditsDone;
  /** What it wrote into the homebrew file. */
  file?: FileDone;
  /** In place of `edits`, from an older app: only the ids of those that were saved. */
  saved?: string[];
  /** When an undo of it last began: a document that's missing now may be in the middle of that. */
  undoing?: string;
  /** The one before, with those before that, until this one has written something in Foundry. */
  was?: EntryUndo;
}

/** A document an update took out of Foundry without meaning to. */
export interface LostDoc {
  pack: string;
  doc: Obj;
  /** What it was sent and stored as; null: none, or one older than the entry's line. */
  copy: SentCopy | null;
  /** As the entry's line had it. */
  uuid?: string;
  /** The time of the update that lost it. */
  at: string;
  /** Since when it may be missing, as an undo can lose it too: sent after that, it's lost no more. */
  since: string;
}

/** What each entry's last update in a world may have lost: by row id, then `docKey`. */
type LostByRow = Record<string, Record<string, LostDoc>>;

export interface WorldLosses {
  lost: LostByRow;
  /** The path of each undo file that couldn't be read, by `textHash` of its row id. */
  unread: Record<string, string>;
}

export interface UndoUpdate {
  /** `worldKey`. */
  world: string;
  /** The entry's row id. */
  row: string;
  /** In place of what is there; null: nothing to undo. With what came in since the update read it. */
  undo?: EntryUndo | null;
  /** `valueHash` of the file that `undo` was made from, when that's an undo's: with another there now, nothing is saved. */
  of?: string;
  /** Added to what is there. */
  packs?: EntryUndo['packs'];
  wrote?: EntryUndo['wrote'];
  after?: EntryUndo['after'];
  /** Left alone after all, by `docKey`: nothing to undo there. */
  skipped?: string[];
}

/** What a document holds, whenever it was written; null for none. */
export const stampOf = (doc: Obj | null | undefined): string | null =>
  doc ? valueHash(unstamped(doc)) : null;

function tidied(value: unknown): unknown {
  if (typeof value === 'string')
    return /<\/?[a-z][^>]*>/i.test(value) ? tidyHtml(value) : value;
  if (Array.isArray(value)) return value.map(tidied);
  if (!isObj(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, tidied(v)]),
  );
}

/** `stampOf`, the same for text before and after Foundry's server tidied it. */
export const looseStamp = (doc: Obj | null | undefined): string | null =>
  doc ? stampOf(tidied(doc) as Obj) : null;

const isText = (v: unknown): boolean => typeof v === 'string';
const isWord = (v: unknown): boolean => v === null || isText(v);
const isFileDone = (d: unknown): boolean =>
  isObj(d) &&
  isObj(d.record) &&
  [d.record.prop, d.record.name, d.record.source, d.doc].every(isText) &&
  Array.isArray(d.values) &&
  d.values.every(
    (v) =>
      isObj(v) &&
      isText(v.what) &&
      isWord(v.foundry) &&
      isWord(v.file) &&
      Array.isArray(v.sets) &&
      v.sets.every((s) => isObj(s) && isText(s.path)),
  );

const PARTS = ['packs', 'before', 'wrote', 'after', 'copies', 'lost'] as const;

/** The undo from its file; null once it's emptied. Throws when the file is damaged. */
export function parseUndo(text: string): EntryUndo | null {
  const raw: unknown = JSON.parse(text);
  if (raw === null) return null;
  const whole =
    isObj(raw) &&
    typeof raw.row === 'string' &&
    typeof raw.at === 'string' &&
    PARTS.every((part) => isObj((raw as Obj)[part])) &&
    (raw.saved === undefined || Array.isArray(raw.saved)) &&
    (raw.edits === undefined || isEditsDone(raw.edits)) &&
    (raw.file === undefined || isFileDone(raw.file));
  if (!whole) throw new Error("It isn't whole.");
  return raw as unknown as EntryUndo;
}

const without = <T>(
  from: Record<string, T>,
  keys: string[] = [],
): Record<string, T> =>
  Object.fromEntries(Object.entries(from).filter(([k]) => !keys.includes(k)));

/** How many updates one undo file holds. Each has a copy of what the entry was sent as, so they can't go on adding up. */
export const STEPS = 10;

/** `undo` with only so many before it. The last one takes the losses of those that go. */
function upTo(undo: EntryUndo, before: number): EntryUndo {
  const { was, ...own } = undo;
  if (!was) return undo;
  return before ? { ...own, was: upTo(was, before - 1) } : withLosses(own, was);
}

export function withUndo(
  file: EntryUndo | null,
  u: UndoUpdate,
): EntryUndo | null {
  if (u.of !== undefined && u.of !== valueHash(file))
    throw new Error(
      'What this update can be undone with changed meanwhile, as the world was opened at another address. Try Undo again.',
    );
  let next = u.undo === undefined ? file : u.undo;
  const there = inEffect(file);
  if (u.undo && u.of === undefined && there) {
    // Of the same press, saved for what it did in the app.
    const last = there.at === u.undo.at ? there.was : there;
    const { was: _, ...own } = withLosses(u.undo, there, u.undo.was);
    // What it did in the app is there from the start. Without that it may only note a version, which is no step.
    const isStep = didAnything(u.undo);
    next = {
      ...own,
      ...(last && { was: upTo(last, STEPS - (isStep ? 2 : 1)) }),
    };
  }
  // An undo made of a part would put back only that part.
  if (next === null && u.undo === undefined)
    throw new Error('The record of this update is gone.');
  if (!next) return null;
  const { was, ...rest } = next;
  return {
    ...rest,
    packs: { ...next.packs, ...u.packs },
    before: without(next.before, u.skipped),
    wrote: without({ ...next.wrote, ...u.wrote }, u.skipped),
    after: { ...next.after, ...u.after },
    // Read back, so it wrote: the one before is no longer the last.
    ...(was && !u.after && { was }),
  };
}

/** The update before an undone one, once documents it had lost are back as they were: gone after that, someone deleted them. */
export const withBack = (was: EntryUndo, back: string[]): EntryUndo => ({
  ...was,
  before: without(was.before, back),
  wrote: without(was.wrote, back),
  lost: without(was.lost, back),
});

/** What undoing it takes back in the list of saved edits; null for nothing. */
export function editsUndoOf({
  at,
  edits,
  saved = [],
}: EntryUndo): EditsUndo | null {
  if (edits) return { at, ...edits };
  if (!saved.length) return null;
  // What those took the place of wasn't kept.
  const ids = Object.fromEntries(saved.map((id) => [id, '']));
  return { at, saved: ids, was: [], order: [] };
}

/** Whether an update changed anything, in Foundry or in the app: a version that was only noted didn't. */
export const didAnything = ({
  wrote,
  edits,
  saved = [],
  file,
}: EntryUndo): boolean =>
  !!Object.keys(wrote).length ||
  !!file?.values.length ||
  !!saved.length ||
  (!!edits && (!!Object.keys(edits.saved).length || !!edits.was.length));

/** The update an undo is of: the last that did anything. */
export function inEffect(file: EntryUndo | null): EntryUndo | null {
  if (!file || didAnything(file)) return file;
  const { was } = file;
  return was ? { ...was, packs: { ...file.packs, ...was.packs } } : null;
}

/** Whether an entry or document went again after the update. */
export const isNewer = (
  undo: EntryUndo,
  now: SentCopy | SentLine | null | undefined,
): boolean => wentAt(now) > undo.at;

/** When a document Foundry has last went. One of the `lines` that name it, newer than its copy, is of a send that couldn't keep one. */
export const lastWent = (
  copy: SentCopy | null | undefined,
  lines: SentLine[],
): string =>
  [copy, ...lines.filter((l) => l.at > (copy?.at ?? ''))]
    .map(wentAt)
    .reduce((a, b) => (b > a ? b : a));

/** `docKey` as a document's uuid names it. */
export const isUuidOf = (uuid: string, pack: string, key: string): boolean =>
  uuid.startsWith(`Compendium.${pack}.`) &&
  uuid.endsWith(`.${key.slice(key.indexOf('|') + 1)}`);

/** Whether Foundry's document isn't as the update left it. `now` null: it has none. */
export function isEdited(
  undo: EntryUndo,
  key: string,
  now: Obj | null,
): boolean {
  const seen = undo.after[key];
  if (stampOf(now) === seen) return false;
  if (!now && undo.undoing) return false;
  if (seen !== undefined) return true;
  // Never read back. Missing, it was lost, or deleted as asked.
  return !!now && looseStamp(now) !== undo.wrote[key];
}

/** What the update may have lost, or an earlier one: lost if Foundry hasn't got it, and `isLost`. */
export function mayBeLost(undo: EntryUndo): Record<string, LostDoc> {
  const own = Object.keys(undo.wrote).flatMap((key): [string, LostDoc][] => {
    const doc = undo.before[key];
    const took =
      undo.undoing ||
      (undo.wrote[key] !== null && typeof undo.after[key] !== 'string');
    if (!doc || !took) return [];
    const pack = undo.packs[key.slice(0, key.indexOf('|'))];
    const copy = undo.copies[key] ?? null;
    const uuid = undo.line?.docs.find((d) => isUuidOf(d, pack, key));
    return [
      [
        key,
        {
          pack,
          doc,
          copy: copy && copy.at >= (undo.line?.at ?? '') ? copy : null,
          ...(uuid && { uuid }),
          at: undo.at,
          since: undo.undoing ?? undo.at,
        },
      ],
    ];
  });
  const { undoing } = undo;
  const earlier = Object.entries(undo.lost).map(([key, one]) => [
    key,
    undoing ? { ...one, since: undoing } : one,
  ]);
  return { ...Object.fromEntries(earlier), ...Object.fromEntries(own) };
}

/** Whether the document was in Foundry at an update after it was lost: then it was put back, or sent again. */
const wasBack = (undo: EntryUndo, key: string, lost: LostDoc): boolean =>
  lost.since <= undo.at &&
  (!!undo.before[key] || typeof undo.after[key] === 'string');

/** `undo`, with what an older one may have lost. `read`: the one it was made from; what it left out of that wasn't lost. */
export function withLosses(
  undo: EntryUndo,
  older: EntryUndo,
  read?: EntryUndo,
): EntryUndo {
  const has = mayBeLost(undo);
  const known = read ? mayBeLost(read) : {};
  const more = Object.entries(mayBeLost(older)).filter(([key, lost]) => {
    if (known[key]?.at === lost.at) return false;
    return has[key] ? lost.at > has[key].at : !wasBack(undo, key, lost);
  });
  if (!more.length) return undo;
  return { ...undo, lost: { ...undo.lost, ...Object.fromEntries(more) } };
}

/** `mayBeLost` of a world's undo files. */
export const lostByRow = (files: (EntryUndo | null)[]): LostByRow =>
  Object.fromEntries(
    files.flatMap((file) => {
      const undo = inEffect(file);
      const lost = undo ? mayBeLost(undo) : {};
      return undo && Object.keys(lost).length ? [[undo.row, lost]] : [];
    }),
  );

/** Of one that's missing: false when it was sent again, so it was deleted since. `copy`: the one there is now. */
export const isLost = (lost: LostDoc, copy: SentCopy | undefined): boolean =>
  wentAt(copy) <= lost.since;
