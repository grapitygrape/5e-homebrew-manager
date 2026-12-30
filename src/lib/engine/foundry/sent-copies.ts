/**
 * engine/foundry/sent-copies.ts: each document as it last went to a world, to
 * tell what was edited in Foundry since.
 *
 * One file for each world and compendium, under `foundry-sent/` beside the
 * book's run (services/intake-service.ts), so a page doesn't read them all.
 * Undo leaves them alone. Pure.
 */
import { isObj, type Obj } from '../../util.ts';

/**
 * A document as it last went to a world. `stored`: as Foundry kept it (bridge
 * 1.20.0). After an update (entry-merge.ts) `sent` is the file's version with
 * the ids Foundry's parts have, and `stored` leaves out what a GM's edits
 * changed, so those still read as edits.
 */
export interface SentCopy {
  at: string;
  /** When the document itself last went, if the update of `at` only kept a copy of one it left as it was; '' if it's not known to have gone. */
  written?: string;
  /** On an update's: when the document last went whole. Its parts have had the same ids since. '': before anything was kept of it. */
  whole?: string;
  sent: Obj;
  stored?: Obj;
  /** New in an update and left out by choice: Foundry never had it. */
  declined?: true;
}

/** When a copy's document, or a line's entry, last went to the world. */
export const wentAt = (one: { at: string; written?: string } | null | undefined): string => one?.written ?? one?.at ?? '';

/** The send that gave a document's parts the ids they have in Foundry; '' when it isn't known. */
export const idsSince = (copy: SentCopy | null | undefined): string => copy?.whole ?? copy?.at ?? '';

/** One compendium's copies, by document id. */
export type PackCopies = Record<string, SentCopy>;

export interface CopiesUpdate {
  /** `worldKey`. */
  world: string;
  /** The compendium's collection id. */
  pack: string;
  /** It was emptied before it was written: the copies it had are of nothing now. */
  emptied?: boolean;
  /** By document id; null drops it. */
  docs: Record<string, SentCopy | null>;
}

/** The copies from their file. Throws when it's damaged: a send of one entry writes only that one's again. */
export function parseCopies(text: string): PackCopies {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw)) throw new Error('not the copies it should hold');
  const copies: PackCopies = {};
  for (const [id, c] of Object.entries(raw))
    if (isObj(c) && typeof c.at === 'string' && isObj(c.sent))
      copies[id] = {
        at: c.at,
        ...(typeof c.written === 'string' && { written: c.written }),
        ...(typeof c.whole === 'string' && { whole: c.whole }),
        sent: c.sent,
        ...(isObj(c.stored) && { stored: c.stored }),
        ...(c.declined === true && { declined: true as const }),
      };
  return copies;
}

export function withCopies(was: PackCopies, u: CopiesUpdate): PackCopies {
  const next: PackCopies = u.emptied ? {} : { ...was };
  for (const [id, copy] of Object.entries(u.docs))
    if (copy) next[id] = copy;
    else delete next[id];
  return next;
}
