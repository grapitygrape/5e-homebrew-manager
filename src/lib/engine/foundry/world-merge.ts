/**
 * engine/foundry/world-merge.ts: two sets of records of one world made one.
 *
 * Until its bridge said its own id, a world was kept by its address, so one
 * used at two addresses has two sets: the log's lines, the copies and the undo
 * files. The first time it's asked for at an address, what's under that is
 * merged into what's under its id (services/intake-service.ts `moveWorld`).
 *
 * WHICH ONE STAYS
 *   Of each entry's line and each document's copy: the newer. Of each entry's
 *   undo: the newer, with the lost documents only the older one holds. Of two
 *   from the same time, or when one doesn't say: the world's own (`mine`).
 *   Merging the same again changes nothing, so a merge that stopped halfway can
 *   be done over.
 *
 * Pure.
 */
import {
  inEffect,
  mayBeLost,
  type EntryUndo,
  type LostDoc,
} from './entry-undo.ts';
import type { SendLog, WorldLog, WorldRef } from './send-log.ts';

type Timed = { at: string };

const isLater = (a: Timed, b: Timed): boolean => !!b.at && a.at > b.at;

/** The newer of each: a compendium's copies, or a world's lines. */
export function mergeNewest<T extends Timed>(
  mine: Record<string, T>,
  other: Record<string, T>,
): Record<string, T> {
  const taken = Object.entries(other).filter(
    ([id, one]) => !mine[id] || isLater(one, mine[id]),
  );
  return { ...mine, ...Object.fromEntries(taken) };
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

/** Whether the document was in Foundry at an update after it was lost: then it was put back, or sent again. */
const wasBack = (undo: EntryUndo, key: string, lost: LostDoc): boolean =>
  lost.since <= undo.at &&
  (!!undo.before[key] || typeof undo.after[key] === 'string');

/** An entry's undo file. `mine` null: emptied, as its last update was undone. */
export function mergeUndo(
  mine: EntryUndo | null,
  other: EntryUndo | null,
): EntryUndo | null {
  const [own, others] = [inEffect(mine), inEffect(other)];
  if (!others) return mine;
  // With its own emptied, the other matters only for what it lost.
  if (!own)
    return mine || Object.keys(mayBeLost(others)).length ? others : mine;
  const [older, newer] = isLater(others, own) ? [own, others] : [others, own];
  const has = mayBeLost(newer);
  const carried = Object.entries(mayBeLost(older)).filter(([key, lost]) =>
    has[key] ? isLater(lost, has[key]) : !wasBack(newer, key, lost),
  );
  if (!carried.length && newer === own) return mine;
  return { ...newer, lost: { ...newer.lost, ...Object.fromEntries(carried) } };
}
