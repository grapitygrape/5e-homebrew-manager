/**
 * engine/foundry/entry-undo.ts: what "Undo last update" puts back, for one
 * entry in one world.
 *
 * It's one file (services/intake-service.ts), saved before an update writes
 * anything, and added to at each compendium, so one that stops halfway can be
 * undone too. The next update replaces the file; an undo empties it. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { valueHash } from '../intake/state.ts';
import { unstamped } from './entry-merge.ts';
import type { SentLine } from './send-log.ts';
import type { SentCopy } from './sent-copies.ts';

export interface EntryUndo {
  /** The update's time, which its log line and copies have too. */
  at: string;
  /** The compendia it got to, by type key; filled in just before each is written. */
  packs: Record<string, string>;
  /** Foundry's documents it changed as they were, by `docKey`; null: it made that one. */
  before: Record<string, Obj | null>;
  /** `stampOf` each one since; null: gone. Filled in once a compendium is read back. */
  after: Record<string, string | null>;
  /** The copies the entry's documents had, by `docKey`; null: none. */
  copies: Record<string, SentCopy | null>;
  /** Its log line, and when the world was last sent to. */
  line: SentLine | null;
  sentAt: string;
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
  before?: EntryUndo['before'];
  after?: EntryUndo['after'];
}

/** What a document holds, whenever it was written; null for none. */
export const stampOf = (doc: Obj | null | undefined): string | null =>
  doc ? valueHash(unstamped(doc)) : null;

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
    [raw.packs, raw.before, raw.after, raw.copies].every(isObj);
  return whole ? (raw as unknown as EntryUndo) : null;
}

export function withUndo(
  was: EntryUndo | null,
  u: UndoUpdate,
): EntryUndo | null {
  const next = u.undo === undefined ? was : u.undo;
  return (
    next && {
      ...next,
      packs: { ...next.packs, ...u.packs },
      before: { ...next.before, ...u.before },
      after: { ...next.after, ...u.after },
    }
  );
}
