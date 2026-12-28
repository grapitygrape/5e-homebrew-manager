/**
 * lib/foundry-undo.ts: undoing the last update of an entry in Foundry
 * (lib/foundry-update.ts), from what that saved before it wrote
 * (engine/foundry/entry-undo.ts).
 *
 * FLOW
 *   Read what Foundry has now; changed since, and nothing is done unless told
 *   to → put back its documents → the copies → the log line → drop the undo.
 *
 * One at a time, as an update is.
 */
import {
  getEntryUndo,
  getFoundryCatalogPacks,
  getSendLog,
  recordSent,
  saveEntryUndo,
  saveSentCopies,
} from '#lib/api/index.ts';
import { stampOf } from '#lib/engine/foundry/entry-undo.ts';
import {
  writeBatches,
  type ExportedDocument,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  byType,
  readPack,
  split,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import { apiIo, type ExportIo } from '#lib/foundry-export.ts';
import type { Obj } from '#lib/util.ts';

/** When the entry's last update there was, if it can be undone. */
export async function undoOf(t: EntryTarget): Promise<{ at: string } | null> {
  const undo = await getEntryUndo(t.file, t.world.key, t.row);
  return undo && { at: undo.at };
}

/**
 * Put back what the last update replaced: Foundry's documents, the copies and the
 * log line. A compendium it made stays, empty. When one of the documents isn't as
 * the update left it, nothing is done, unless `evenIfChanged`. One that stops
 * halfway can be tried again: what is back already isn't written twice.
 */
export async function undoUpdate(
  t: EntryTarget,
  opts: { evenIfChanged?: boolean } = {},
  io: ExportIo = apiIo,
): Promise<'done' | 'changed'> {
  const { file, clientId, world, row } = t;
  const undo = await getEntryUndo(file, world.key, row);
  if (!undo) throw new Error('There is no update to undo.');
  const todo: { pack: string; keys: string[] }[] = [];
  let changed = false;
  /** Its documents or copies in the compendia the update got to; the others are as they were. */
  const reached = (docs: object) =>
    [...byType(Object.keys(docs))].flatMap(([type, keys]) =>
      undo.packs[type] ? [{ pack: undo.packs[type], keys }] : [],
    );
  const there = new Set(
    (await getFoundryCatalogPacks(clientId)).map((p) => p.collection),
  );
  for (const { pack, keys } of reached(undo.before)) {
    const ids = keys.map((key) => split(key)[1]);
    const has = there.has(pack)
      ? (await readPack(io, clientId, pack, ids, [])).has
      : new Map<string, Obj>();
    const stampNow = (key: string) => stampOf(has.get(split(key)[1]));
    const left = keys.filter(
      (key) => stampNow(key) !== stampOf(undo.before[key]),
    );
    changed ||= left.some((key) => undo.after[key] !== stampNow(key));
    if (left.length) todo.push({ pack, keys: left });
  }
  if (changed && !opts.evenIfChanged) return 'changed';
  const gone = todo.filter(({ pack }) => !there.has(pack));
  if (gone.length)
    throw new Error(
      `Foundry hasn't got this compendium any more, so nothing can be put back in it: ${gone.map(({ pack }) => pack).join(', ')}.`,
    );

  const lost: string[] = [];
  for (const { pack, keys } of todo) {
    const back = keys.map((key) => undo.before[key]).filter((d) => d !== null);
    const remove = keys
      .filter((key) => !undo.before[key])
      .map((key) => split(key)[1]);
    const batches = writeBatches(
      back.map(
        (data) =>
          ({
            name: String(data.name),
            data,
            notes: [],
          }) as unknown as ExportedDocument,
      ),
    );
    if (!batches.length) batches.push([]);
    const refused = new Set<string>();
    for (const [i, batch] of batches.entries()) {
      const { failed, notRemoved = [] } = await io.writePack(
        clientId,
        pack,
        batch.map((d) => d.data),
        undefined,
        i === batches.length - 1 ? remove : undefined,
      );
      for (const f of failed) refused.add(f.name);
      lost.push(...notRemoved.map((n) => n.name));
    }
    // Told by what's there, as another by the same name may be the one refused.
    const { has } = await readPack(
      io,
      clientId,
      pack,
      back.map((d) => String(d._id)),
      [],
    );
    const isBack = (d: Obj, there = has.get(String(d._id))) =>
      there && !(refused.has(String(d.name)) && stampOf(there) !== stampOf(d));
    lost.push(...back.filter((d) => !isBack(d)).map((d) => String(d.name)));
  }
  if (lost.length)
    throw new Error(
      `Foundry didn't put these back: ${lost.join(', ')}. Undo can be tried again.`,
    );

  // The line last: stopped between, the copies from before are older than it, so they count as none.
  for (const { pack, keys } of reached(undo.copies))
    await saveSentCopies(file, {
      world: world.key,
      pack,
      docs: Object.fromEntries(
        keys.map((key) => [split(key)[1], undo.copies[key]]),
      ),
    });
  const log = (await getSendLog(file)).worlds[world.key];
  // Another entry may have been sent since.
  if (log)
    await recordSent(file, {
      world: world.key,
      name: log.name,
      at: log.at === undo.at ? undo.sentAt : log.at,
      packs: {},
      rows: { [row]: undo.line },
    });
  await saveEntryUndo(file, { world: world.key, row, undo: null });
  return 'done';
}
