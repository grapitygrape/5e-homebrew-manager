/**
 * lib/foundry-hold.ts: Foundry's documents a send is about to write over, kept
 * in the app until they're seen there again.
 *
 * WHY
 *   The bridge replaces a document by deleting it, then making the new one. When
 *   the world closes in between, or Foundry takes neither the new one nor the
 *   old one back, the only copy is here. Without it, what's missing would pass
 *   for what the creator removed, and stay away.
 *
 * WHERE
 *   One file for each world (engine/foundry/held-docs.ts), which whoever looks for
 *   lost documents (`getLostDocs`) finds too. It has the batch that's being written and what's missing
 *   from before, so it stays small and is saved once for each batch that
 *   replaces anything. A file for each entry, as an update has, would be written
 *   thousands of times for a large book, and would hide the undo that's in it.
 *   `owners` says which entries a document is of.
 *
 * UNDO
 *   An entry's Undo puts these back first (`lastStep`): the send came after its
 *   last update, whose undo stays as it was for the next press.
 */
import {
  getEntryUndo,
  getFoundryCatalogPacks,
  getSentCopies,
  saveEntryUndo,
} from '#lib/api/index.ts';
import {
  inEffect,
  isLost,
  isUuidOf,
  mayBeLost,
  type EntryUndo,
} from '#lib/engine/foundry/entry-undo.ts';
import {
  fileOf,
  heldIn,
  SENDS,
  type Held,
} from '#lib/engine/foundry/held-docs.ts';
import type {
  Present,
  SentLine,
  WorldLog,
} from '#lib/engine/foundry/send-log.ts';
import { wentAt, type SentCopy } from '#lib/engine/foundry/sent-copies.ts';
import { readMost, split, type EntryTarget } from '#lib/foundry-compare.ts';
import type { ExportIo } from '#lib/foundry-export.ts';
import type { Obj } from '#lib/util.ts';

const isThere = (present: Present, pack: string, key: string): boolean => {
  const id = split(key)[1];
  return (
    present.ids.has(id) &&
    [...present.uuids].some((uuid) => isUuidOf(uuid, pack, key))
  );
};

/** What one send holds. It saves what changes, so what's merged into the file meanwhile, from the world's other address, stays. */
export class Holder {
  readonly #file: string;
  readonly #world: string;
  readonly #ownersOf: (key: string) => string[];
  /** Those it holds, by `docKey`, and when they were held. */
  readonly #held = new Map<string, string>();
  /** Those that needn't be held any more, and that isn't saved yet. */
  #settled: Record<string, string> = {};

  constructor(
    file: string,
    world: string,
    ownersOf: (key: string) => string[],
  ) {
    this.#file = file;
    this.#world = world;
    this.#ownersOf = ownersOf;
  }

  async #save(hold: Record<string, Held> = {}): Promise<void> {
    await saveEntryUndo(this.#file, {
      world: this.#world,
      row: SENDS,
      held: { hold, settle: this.#settled },
    });
    this.#settled = {};
  }

  /** Keep what Foundry has of these before they're written over. Throws when that can't be done: then they mustn't be. */
  async hold(
    pack: string,
    docs: { key: string; doc: Obj; copy: SentCopy | null }[],
  ): Promise<void> {
    if (!docs.length) return;
    // As new as any copy of them: a copy that's newer says it went again.
    const at = [
      new Date().toISOString(),
      ...docs.map((d) => wentAt(d.copy)),
    ].reduce((a, b) => (b > a ? b : a));
    await this.#save(
      Object.fromEntries(
        docs.map(({ key, doc, copy }) => [
          key,
          { pack, doc, copy, at, since: at, owners: this.#ownersOf(key) },
        ]),
      ),
    );
    for (const { key } of docs) this.#held.set(key, at);
  }

  /** These are in Foundry, or gone as they were meant to be. */
  settle(keys: string[]): void {
    for (const key of keys) {
      const at = this.#held.get(key);
      if (at) this.#settled[key] = at;
      this.#held.delete(key);
    }
  }

  /** Those of an earlier send that are there now: when they're missing later, someone removed them. */
  async prune(present: Present): Promise<void> {
    const held = heldIn(await getEntryUndo(this.#file, this.#world, SENDS));
    for (const [key, { pack, at }] of held)
      if (isThere(present, pack, key)) this.#settled[key] = at;
      else this.#held.set(key, at);
    await this.done();
  }

  /** Whether something an earlier send lost isn't kept here any more: the world's records were moved, or an Undo put it back. */
  async isStale(): Promise<boolean> {
    if (!this.#held.size) return false;
    const held = heldIn(await getEntryUndo(this.#file, this.#world, SENDS));
    return [...this.#held].some(([key, at]) => held.get(key)?.at !== at);
  }

  /** Once all is written: only what's missing stays. */
  async done(): Promise<void> {
    if (Object.keys(this.#settled).length) await this.#save();
  }
}

/** `own`, or first what a send since took out of Foundry without meaning to. */
async function stepOver(
  own: EntryUndo | null,
  { file, clientId, world, row }: EntryTarget,
  log: WorldLog | undefined,
  io: ExportIo,
): Promise<EntryUndo | null> {
  let held: Map<string, Held>;
  try {
    held = heldIn(await getEntryUndo(file, world.key, SENDS));
  } catch (e) {
    if (own) return own;
    throw e;
  }
  const newer = [...held].filter(([, h]) => h.at > (own?.at ?? ''));
  if (!newer.length) return own;
  const line: SentLine | undefined = log?.rows[row];
  const its = new Map(
    newer.filter(
      ([key, h]) =>
        h.owners.includes(row) ||
        line?.docs.some((d) => isUuidOf(d, h.pack, key)),
    ),
  );
  if (!its.size) return own;
  const there = new Set(
    (await getFoundryCatalogPacks(clientId)).map((p) => p.collection),
  );
  for (const pack of new Set([...its.values()].map((h) => h.pack))) {
    const keys = [...its.keys()].filter((key) => its.get(key)!.pack === pack);
    const ids = keys.map((key) => split(key)[1]);
    // One Foundry has and can't read isn't missing.
    const { has, unread } = there.has(pack)
      ? await readMost(
          io,
          clientId,
          pack,
          ids,
          (id) => its.get(keys[ids.indexOf(id)])!.doc.name,
        )
      : { has: new Map<string, Obj>(), unread: new Map<string, string>() };
    const copies = await getSentCopies(file, world.key, pack);
    for (const [i, key] of keys.entries())
      if (
        has.has(ids[i]) ||
        unread.has(ids[i]) ||
        !isLost(its.get(key)!, copies[ids[i]])
      )
        its.delete(key);
  }
  const step = fileOf(its);
  if (!step) return own;
  const { owners: _, ...rest } = step;
  return {
    ...rest,
    row,
    // The entry can have gone since without it, as a journal of many entries does. That's no reason to ask.
    at: line && line.at > rest.at ? line.at : rest.at,
    line: line ?? null,
    sentAt: log?.at ?? '',
    ...(own && { was: own }),
  };
}

/**
 * What an entry's Undo undoes: its last update, or first what a send since took
 * out (`bySend`). `log`: the world's, which is read before any of this. `of`:
 * what the entry's own file has, which the undo is saved over.
 */
export async function lastStep(
  t: EntryTarget,
  log: WorldLog | undefined,
  io: ExportIo,
): Promise<{ step: EntryUndo | null; of: EntryUndo | null; bySend: boolean }> {
  const of = await getEntryUndo(t.file, t.world.key, t.row);
  const own = inEffect(of);
  const step = await stepOver(own, t, log, io);
  return { step, of, bySend: step !== own };
}

/** An undo put these back, as `step` had them. */
export async function letGo(
  file: string,
  world: string,
  step: EntryUndo,
  keys: string[],
): Promise<void> {
  const back = mayBeLost(step);
  try {
    const held = heldIn(await getEntryUndo(file, world, SENDS));
    const settle = Object.fromEntries(
      keys.flatMap((key) => {
        const [one, had] = [held.get(key), back[key]];
        // One held since is of a later send.
        return one && one.at <= (had?.at ?? step.at) ? [[key, one.at]] : [];
      }),
    );
    if (Object.keys(settle).length)
      await saveEntryUndo(file, { world, row: SENDS, held: { settle } });
  } catch {
    // They're in Foundry again, so the next send drops them.
  }
}

/** The copy a document counts by: none that's older than a line that names it. */
export const countedCopy = (
  copy: SentCopy | undefined,
  lines: SentLine[],
): SentCopy | null =>
  copy && !lines.some((l) => l.at > copy.at) ? copy : null;
