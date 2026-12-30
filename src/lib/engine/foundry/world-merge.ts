/**
 * engine/foundry/world-merge.ts: two sets of records of one world made one.
 *
 * Until its bridge said its own id, a world was kept by its address, so one
 * used at two addresses has two sets: the log's lines, the copies and the undo
 * files. The first time it's asked for at an address, what's under that is
 * merged into what's under its id (services/intake-service.ts `moveWorld`).
 *
 * WHICH ONE STAYS
 *   Of each entry's line and each document's copy: the newer, with the later
 *   time either says it really went. Of each entry's undo: the newer, with the
 *   lost documents only the older one holds. Of two from the same time, or when
 *   one doesn't say: the world's own (`mine`). Merging the same again changes
 *   nothing, so a merge that stopped halfway can be done over.
 *
 * WHILE AN UPDATE RUNS
 *   Its undo is saved before it writes, and may come to nothing. So until one of
 *   its documents was read back it stays in place, and the other goes into the
 *   one before it (`was`), which counts if nothing is written.
 *
 * What sends hold is in an undo file too, but nothing in it is an update, so
 * that one is merged document by document (held-docs.ts).
 *
 * The edits saved from Foundry are the book's, not a world's, so only their note
 * of the world follows (`withEditsMoved`).
 *
 * Pure.
 */
import {
  inEffect,
  mayBeLost,
  withLosses,
  type EntryUndo,
} from './entry-undo.ts';
import { mergeHeld, SENDS } from './held-docs.ts';
import type { SavedEdit } from './saved-edits.ts';
import type { SendLog, WorldLog, WorldRef } from './send-log.ts';
import { wentAt } from './sent-copies.ts';

type Timed = { at: string; written?: string };

const isLater = (a: Timed, b: Timed): boolean => !!b.at && a.at > b.at;

/** The newer of each: a compendium's copies, or a world's lines. */
export function mergeNewest<T extends Timed>(
  mine: Record<string, T>,
  other: Record<string, T>,
): Record<string, T> {
  const merged = { ...mine };
  for (const [id, one] of Object.entries(other)) {
    const own = mine[id];
    const newer = !own || isLater(one, own) ? one : own;
    // The newer can be of an update that wrote nothing, and not know of the other's send.
    const went = [wentAt(own), wentAt(one)].reduce((a, b) => (b > a ? b : a));
    merged[id] = went > wentAt(newer) ? { ...newer, written: went } : newer;
  }
  return merged;
}

function mergeWorlds(mine: WorldLog, other: WorldLog): WorldLog {
  const [older, newer] = isLater(other, mine) ? [mine, other] : [other, mine];
  return {
    name: newer.name || older.name,
    at: newer.at,
    packs: { ...older.packs, ...newer.packs },
    rows: mergeNewest(mine.rows, other.rows),
  };
}

/** What was logged under a world's address, under its own key; the same log when there's nothing to move. */
export function withMoved(
  log: SendLog,
  { key, was }: Pick<WorldRef, 'key' | 'was'>,
): SendLog {
  if (was === undefined || was === key || !log.worlds[was]) return log;
  const { [was]: other, ...worlds } = log.worlds;
  const mine = worlds[key];
  return {
    ...log,
    worlds: { ...worlds, [key]: mine ? mergeWorlds(mine, other) : other },
  };
}

/**
 * The saved edits, with Foundry's ids noted under a world's address under its own
 * key; the same list when there are none. Without them a part kept from Foundry
 * isn't known again there, and would be saved a second time. Of two, the ids of
 * the later send: that's the copy that stays.
 */
export function withEditsMoved(
  edits: SavedEdit[],
  { key, was }: Pick<WorldRef, 'key' | 'was'>,
): SavedEdit[] {
  if (was === undefined || was === key) return edits;
  if (!edits.some((e) => e.worlds[was])) return edits;
  return edits.map((e) => {
    const { [was]: other, ...worlds } = e.worlds;
    if (!other) return e;
    const mine = worlds[key];
    const stays = mine && mine.since >= other.since ? mine : other;
    return { ...e, worlds: { ...worlds, [key]: stays } };
  });
}

/** An entry's undo file. `mine` null: emptied, as its last update was undone. */
export function mergeUndo(
  mine: EntryUndo | null,
  other: EntryUndo | null,
): EntryUndo | null {
  if ((mine ?? other)?.row === SENDS) return mergeHeld(mine, other);
  const others = inEffect(other);
  if (!others) return mine;
  // Emptied by an undo: the other matters only for what it lost.
  if (!mine) return Object.keys(mayBeLost(others)).length ? others : mine;
  const nothingWritten = !Object.keys(mine.wrote).length;
  const running = !Object.keys(mine.after).length && isLater(mine, others);
  if (nothingWritten || running) {
    const was = mine.was ? mergeUndo(mine.was, others)! : others;
    return { ...withLosses(mine, was, mine.was), was };
  }
  return isLater(others, mine)
    ? withLosses(others, mine)
    : withLosses(mine, others);
}
