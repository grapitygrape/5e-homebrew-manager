/**
 * engine/foundry/held-docs.ts: Foundry's documents that sends were about to
 * write over, and nobody has seen there again (lib/foundry-hold.ts).
 *
 * There's one file for a world: an undo file (entry-undo.ts) of a row no book
 * has (`SENDS`), so whoever looks for lost documents finds these too. It isn't
 * an update that can be undone, so it's kept in another way:
 *
 *   - A send doesn't save the whole file, but what it adds and what's settled
 *     (`withHeld`). The records of another address can be merged in while it
 *     runs, and stay. A document is settled as it was held (its `at`): a newer
 *     one of it stays too.
 *   - Of two files (`mergeHeld`), the newer of each document, with the entries
 *     either says it's of.
 *
 * Pure.
 */
import {
  mayBeLost,
  withUndo,
  type EntryUndo,
  type LostDoc,
  type UndoUpdate,
} from './entry-undo.ts';

/** Its row id, which no entry has: theirs name a type. */
export const SENDS = 'every send';

export interface Held extends LostDoc {
  /** Row ids of the entries that have it. */
  owners: string[];
}

interface HeldFile extends EntryUndo {
  owners: Record<string, string[]>;
}

export interface HeldUpdate {
  /** `worldKey`. */
  world: string;
  row: typeof SENDS;
  /** By `docKey`. */
  held: {
    hold?: Record<string, Held>;
    /** These are there again, or gone as they were meant to be: the `at` they were held with. */
    settle?: Record<string, string>;
  };
}

/** What's held, by `docKey`. */
export function heldIn(file: EntryUndo | null): Map<string, Held> {
  const { owners = {} } = (file ?? {}) as Partial<HeldFile>;
  return new Map(
    Object.entries(file ? mayBeLost(file) : {}).map(([key, one]) => [
      key,
      { ...one, owners: owners[key] ?? [] },
    ]),
  );
}

const typeOf = (key: string): string => key.slice(0, key.indexOf('|'));

/** The newest as what a send "wrote" and nobody has seen since, as only a file that wrote something counts; the others as `lost`. */
export function fileOf(held: Map<string, Held>): HeldFile | null {
  if (!held.size) return null;
  const all = [...held];
  const at = all.map(([, h]) => h.at).reduce((a, b) => (b > a ? b : a));
  const packs: Record<string, string> = {};
  // A type has one compendium there; a document of a second one is as well off under `lost`.
  const isNewest = ([key, h]: [string, Held]) =>
    h.at === at && (packs[typeOf(key)] ??= h.pack) === h.pack;
  const newest = all.filter(isNewest);
  return {
    row: SENDS,
    at,
    packs,
    before: Object.fromEntries(newest.map(([key, h]) => [key, h.doc])),
    wrote: Object.fromEntries(newest.map(([key]) => [key, 'unseen'])),
    after: {},
    copies: Object.fromEntries(newest.map(([key, h]) => [key, h.copy])),
    line: null,
    sentAt: '',
    lost: Object.fromEntries(
      all.flatMap((one) => {
        const [key, { owners: _, ...h }] = one;
        return newest.includes(one) ? [] : [[key, h]];
      }),
    ),
    owners: Object.fromEntries(all.map(([key, h]) => [key, h.owners])),
  };
}

function withHeld(
  file: EntryUndo | null,
  { hold = {}, settle = {} }: HeldUpdate['held'],
): EntryUndo | null {
  const held = heldIn(file);
  for (const [key, at] of Object.entries(settle))
    if ((held.get(key)?.at ?? '') <= at) held.delete(key);
  for (const [key, one] of Object.entries(hold))
    if (one.at >= (held.get(key)?.at ?? '')) held.set(key, one);
  return fileOf(held);
}

/** The file after a save. */
export const savedUndo = (
  file: EntryUndo | null,
  u: UndoUpdate | HeldUpdate,
): EntryUndo | null =>
  'held' in u ? withHeld(file, u.held) : withUndo(file, u);

/** Those of a world's address into its own. */
export function mergeHeld(
  mine: EntryUndo | null,
  other: EntryUndo | null,
): EntryUndo | null {
  const held = heldIn(mine);
  for (const [key, one] of heldIn(other)) {
    const own = held.get(key);
    const newer = own && own.at >= one.at ? own : one;
    const owners = [...new Set([...(own?.owners ?? []), ...one.owners])];
    held.set(key, { ...newer, owners });
  }
  return fileOf(held);
}
