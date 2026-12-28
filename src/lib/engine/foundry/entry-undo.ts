/**
 * engine/foundry/entry-undo.ts: what "Undo last update" puts back, for one
 * entry in one world, and which documents an update lost.
 *
 * It's one file (services/intake-service.ts), saved before an update writes
 * anything, and added to at each compendium and batch, so one that stops
 * halfway can be undone too. An undo empties it.
 *
 * LOST DOCUMENTS
 *   The bridge replaces a document by deleting it, then making the new one. When
 *   the world closes in between, or Foundry takes neither the new one nor the
 *   old one back, `before` holds the only copy. The next update carries it along
 *   in `lost`, until an undo puts it back or the entry is sent again. One that
 *   was seen in Foundry after the update (`after`) was deleted there by someone.
 *
 * AN UPDATE THAT WRITES NOTHING
 *   leaves nothing to undo, so the one before it stays the last (`was`).
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { valueHash } from '../intake/state.ts';
import { unstamped } from './entry-merge.ts';
import { tidyHtml } from './html-tidy.ts';
import type { SentLine } from './send-log.ts';
import type { SentCopy } from './sent-copies.ts';

export interface EntryUndo {
  /** The update's time, which its log line and copies have too. */
  at: string;
  /** Those of later updates that wrote nothing: they gave the line and the copies theirs. */
  later: string[];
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
  /** The entry, or a document of it, was sent between this update and one that wrote nothing. */
  sentSince?: boolean;
  /** An undo of it began: a document that's missing now may be in the middle of that. */
  undoing?: boolean;
  /** The one before, until this one has written something. */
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
  /** The time of the copy kept when it was missed; another one since, and it was sent again. */
  copyAt?: string;
}

export interface UndoUpdate {
  /** `worldKey`. */
  world: string;
  /** The entry's row id. */
  row: string;
  /** In place of what is there; null: nothing to undo. */
  undo?: EntryUndo | null;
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

const PARTS = ['packs', 'before', 'wrote', 'after', 'copies', 'lost'] as const;

/** The undo from its file; none when it can't be read. */
export function parseUndo(text: string): EntryUndo | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const whole =
    isObj(raw) &&
    typeof raw.at === 'string' &&
    Array.isArray(raw.later) &&
    PARTS.every((part) => isObj((raw as Obj)[part]));
  return whole ? (raw as unknown as EntryUndo) : null;
}

const without = <T>(
  from: Record<string, T>,
  keys: string[] = [],
): Record<string, T> =>
  Object.fromEntries(Object.entries(from).filter(([k]) => !keys.includes(k)));

export function withUndo(
  file: EntryUndo | null,
  u: UndoUpdate,
): EntryUndo | null {
  const next = u.undo === undefined ? file : u.undo;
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

/** The update an undo is of: the last that wrote anything. */
export const inEffect = (file: EntryUndo | null): EntryUndo | null =>
  file && !Object.keys(file.wrote).length ? (file.was ?? null) : file;

/** Whether a line or copy of `at` was made after the update, by something else. `before`: the time of the one it replaced. */
export const isNewer = (
  undo: EntryUndo,
  at: string | undefined,
  before: string | undefined,
): boolean =>
  at !== undefined &&
  at !== before &&
  at !== undo.at &&
  !undo.later.includes(at);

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
          ...(copy && { copyAt: copy.at }),
        },
      ],
    ];
  });
  return { ...undo.lost, ...Object.fromEntries(own) };
}

/** Of one that's missing: false when it was sent again since. `copyAt`: of the copy there is now. */
export const isLost = (
  undo: EntryUndo,
  lost: LostDoc,
  copyAt: string | undefined,
): boolean =>
  copyAt === undefined ||
  copyAt === lost.copyAt ||
  (!!undo.undoing && !isNewer(undo, copyAt, lost.copyAt));
