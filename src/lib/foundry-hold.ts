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
 *   One file for each world: an undo file (engine/foundry/entry-undo.ts) of a row
 *   no book has (`SENDS`), so whoever looks for lost documents (`getLostDocs`)
 *   finds these too. It has the batch that's being written and what's missing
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
  getSendLog,
  getSentCopies,
  saveEntryUndo,
} from '#lib/api/index.ts';
import {
  inEffect,
  isLost,
  isUuidOf,
  mayBeLost,
  type EntryUndo,
  type LostDoc,
} from '#lib/engine/foundry/entry-undo.ts';
import type { Present, SentLine } from '#lib/engine/foundry/send-log.ts';
import { wentAt, type SentCopy } from '#lib/engine/foundry/sent-copies.ts';
import {
  byType,
  readPack,
  split,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import type { ExportIo } from '#lib/foundry-export.ts';
import type { Obj } from '#lib/util.ts';

/** Its row id, which no entry has: theirs name a type. */
export const SENDS = 'every send';

interface Held extends LostDoc {
  /** Row ids of the entries that have it. */
  owners: string[];
}

interface HeldFile extends EntryUndo {
  owners: Record<string, string[]>;
}

function heldIn(file: EntryUndo | null): Map<string, Held> {
  const { owners = {} } = (file ?? {}) as Partial<HeldFile>;
  return new Map(
    Object.entries(file ? mayBeLost(file) : {}).map(([key, one]) => [
      key,
      { ...one, owners: owners[key] ?? [] },
    ]),
  );
}

/** The newest as what a send "wrote" and nobody has seen since, as only a file that wrote something counts; older ones as `lost`. */
function fileOf(held: Map<string, Held>): HeldFile | null {
  if (!held.size) return null;
  const all = [...held];
  const at = all.map(([, h]) => h.at).reduce((a, b) => (b > a ? b : a));
  const newest = all.filter(([, h]) => h.at === at);
  return {
    row: SENDS,
    at,
    packs: Object.fromEntries(
      newest.map(([key, h]) => [split(key)[0], h.pack]),
    ),
    before: Object.fromEntries(newest.map(([key, h]) => [key, h.doc])),
    wrote: Object.fromEntries(newest.map(([key]) => [key, 'unseen'])),
    after: {},
    copies: Object.fromEntries(newest.map(([key, h]) => [key, h.copy])),
    line: null,
    sentAt: '',
    lost: Object.fromEntries(
      all.flatMap(([key, { owners: _, ...h }]) =>
        h.at === at ? [] : [[key, h]],
      ),
    ),
    owners: Object.fromEntries(all.map(([key, h]) => [key, h.owners])),
  };
}

const isThere = (present: Present, pack: string, key: string): boolean => {
  const id = split(key)[1];
  return (
    present.ids.has(id) &&
    [...present.uuids].some((uuid) => isUuidOf(uuid, pack, key))
  );
};

/** What one send holds. */
export class Holder {
  readonly #file: string;
  readonly #world: string;
  readonly #ownersOf: (key: string) => string[];
  #held: Map<string, Held> | null = null;
  /** It isn't in the file as it is here. */
  #isNews = false;

  constructor(
    file: string,
    world: string,
    ownersOf: (key: string) => string[],
  ) {
    this.#file = file;
    this.#world = world;
    this.#ownersOf = ownersOf;
  }

  async #load(): Promise<Map<string, Held>> {
    this.#held ??= heldIn(await getEntryUndo(this.#file, this.#world, SENDS));
    return this.#held;
  }

  async #save(): Promise<void> {
    await saveEntryUndo(this.#file, {
      world: this.#world,
      row: SENDS,
      undo: fileOf(this.#held!),
    });
    this.#isNews = false;
  }

  /** Keep what Foundry has of these before they're written over. Throws when that can't be done: then they mustn't be. */
  async hold(
    pack: string,
    docs: { key: string; doc: Obj; copy: SentCopy | null }[],
  ): Promise<void> {
    if (!docs.length) return;
    const held = await this.#load();
    // As new as any copy of them: a copy that's newer says it went again.
    const at = [
      new Date().toISOString(),
      ...docs.map((d) => wentAt(d.copy)),
    ].reduce((a, b) => (b > a ? b : a));
    for (const { key, doc, copy } of docs)
      held.set(key, {
        pack,
        doc,
        copy,
        at,
        since: at,
        owners: this.#ownersOf(key),
      });
    await this.#save();
  }

  /** These are in Foundry, or gone as they were meant to be. */
  settle(keys: string[]): void {
    for (const key of keys) if (this.#held?.delete(key)) this.#isNews = true;
  }

  /** Those of an earlier send that are there now: when they're missing later, someone removed them. */
  async prune(present: Present): Promise<void> {
    const held = await this.#load();
    this.settle(
      [...held].flatMap(([key, { pack }]) =>
        isThere(present, pack, key) ? [key] : [],
      ),
    );
    await this.done();
  }

  /** Once all is written: only what's missing stays. */
  async done(): Promise<void> {
    if (this.#isNews) await this.#save();
  }
}

/**
 * What an entry's Undo undoes: its last update, or first what a send since took
 * out of Foundry without meaning to.
 */
export async function lastStep(
  { file, clientId, world, row }: EntryTarget,
  io: ExportIo,
): Promise<EntryUndo | null> {
  const own = inEffect(await getEntryUndo(file, world.key, row));
  let held: Map<string, Held>;
  try {
    held = heldIn(await getEntryUndo(file, world.key, SENDS));
  } catch (e) {
    if (own) return own;
    throw e;
  }
  const newer = [...held].filter(([, h]) => h.at > (own?.at ?? ''));
  if (!newer.length) return own;
  const log = (await getSendLog(file)).worlds[world.key];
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
  for (const [, keys] of byType([...its.keys()])) {
    const { pack } = its.get(keys[0])!;
    const ids = keys.map((key) => split(key)[1]);
    const has = there.has(pack)
      ? (await readPack(io, clientId, pack, ids, [])).has
      : new Map<string, Obj>();
    const copies = await getSentCopies(file, world.key, pack);
    for (const [i, key] of keys.entries())
      if (has.has(ids[i]) || !isLost(its.get(key)!, copies[ids[i]]))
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

/** An undo put these back. */
export async function letGo(
  file: string,
  world: string,
  keys: string[],
): Promise<void> {
  try {
    const held = heldIn(await getEntryUndo(file, world, SENDS));
    const before = held.size;
    for (const key of keys) held.delete(key);
    if (held.size < before)
      await saveEntryUndo(file, { world, row: SENDS, undo: fileOf(held) });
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
