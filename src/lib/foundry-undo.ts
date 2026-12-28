/**
 * lib/foundry-undo.ts: undoing the last update of an entry in Foundry
 * (lib/foundry-update.ts), from what that saved before it wrote
 * (engine/foundry/entry-undo.ts).
 *
 * FLOW
 *   Read what Foundry has now → changed since, or sent again since: nothing is
 *   done unless told to → put back its documents, and those an earlier update
 *   lost → the copies → the log line → drop the undo.
 *
 * WHAT HOLDS
 *   - One that stops halfway can be tried again: what is back already isn't
 *     written twice, and what it had just deleted counts as lost, not as
 *     someone's edit.
 *   - Told to go on after a later send: that keeps its copies and its line, and
 *     what it or another entry was sent with isn't deleted.
 *   - Compendia and folders the update made stay.
 *
 * One at a time, as an update is.
 */
import {
  getEntryUndo,
  getFoundryCatalogPacks,
  getSendLog,
  getSentCopies,
  recordSent,
  saveEntryUndo,
  saveSentCopies,
} from '#lib/api/index.ts';
import {
  inEffect,
  isEdited,
  isNewer,
  isUuidOf,
  stampOf,
  type LostDoc,
} from '#lib/engine/foundry/entry-undo.ts';
import type { PackCopies, SentCopy } from '#lib/engine/foundry/sent-copies.ts';
import {
  writeBatches,
  type ExportedDocument,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  byType,
  findLost,
  readPack,
  split,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import { apiIo, type ExportIo } from '#lib/foundry-export.ts';
import type { Obj } from '#lib/util.ts';

/** When the entry's last update there was, if it can be undone. */
export async function undoOf(t: EntryTarget): Promise<{ at: string } | null> {
  const undo = inEffect(await getEntryUndo(t.file, t.world.key, t.row));
  return undo && { at: undo.at };
}

/** What's to do in one compendium. */
interface Todo {
  back: Obj[];
  /** Ids. */
  remove: string[];
  /** Each one's stamp as it was found. */
  found: Map<string, string | null>;
}

/**
 * Put back what the last update replaced or lost: Foundry's documents, the
 * copies and the log line. When one of the documents isn't as the update left
 * it, or it or the entry was sent again since, nothing is done, unless
 * `evenIfChanged`.
 */
export async function undoUpdate(
  t: EntryTarget,
  opts: { evenIfChanged?: boolean } = {},
  io: ExportIo = apiIo,
): Promise<'done' | 'changed'> {
  const { file, clientId, world, row } = t;
  const undo = inEffect(await getEntryUndo(file, world.key, row));
  if (!undo) throw new Error('There is no update to undo.');
  const saveUndo = (next: typeof undo | null) =>
    saveEntryUndo(file, { world: world.key, row, undo: next });
  const there = new Set(
    (await getFoundryCatalogPacks(clientId)).map((p) => p.collection),
  );
  const log = (await getSendLog(file)).worlds[world.key];
  const lineNow = log?.rows[row];
  const others = Object.entries(log?.rows ?? {}).flatMap(([id, l]) =>
    id === row ? [] : [l],
  );
  const copiesIn = new Map<string, PackCopies>();
  for (const pack of new Set(Object.values(undo.packs)))
    copiesIn.set(pack, await getSentCopies(file, world.key, pack));
  const copyNow = (pack: string, key: string): SentCopy | undefined =>
    copiesIn.get(pack)?.[split(key)[1]];

  const todo = new Map<string, Todo>();
  const inPack = (pack: string): Todo => {
    if (!todo.has(pack))
      todo.set(pack, { back: [], remove: [], found: new Map() });
    return todo.get(pack)!;
  };
  /** Left in Foundry, as it was sent since, or with another entry. */
  const shared = new Set<string>();
  /** As the entry's line had those that go back. */
  const uuids = new Set<string>();
  let changed = !!undo.sentSince || isNewer(undo, lineNow?.at, undo.line?.at);

  for (const [type, keys] of byType(Object.keys(undo.wrote))) {
    const pack = undo.packs[type];
    const ids = keys.map((key) => split(key)[1]);
    const has = there.has(pack)
      ? (await readPack(io, clientId, pack, ids, [])).has
      : new Map<string, Obj>();
    for (const [i, key] of keys.entries()) {
      const now = has.get(ids[i]) ?? null;
      const before = undo.before[key] ?? null;
      if (stampOf(now) === stampOf(before)) continue;
      const theirs = others.filter((l) =>
        l.docs.some((d) => isUuidOf(d, pack, key)),
      );
      // The journal of spell lists goes with many entries and is in no line, so the copy tells too.
      const sentSince = isNewer(
        undo,
        copyNow(pack, key)?.at,
        undo.copies[key]?.at,
      );
      changed ||=
        sentSince ||
        isEdited(undo, key, now) ||
        theirs.some((l) => l.at > (undo.later.at(-1) ?? undo.at));
      // Unless told to go on, none of these is newer, and it wasn't there before the update either.
      if (!before && opts.evenIfChanged && (theirs.length || sentSince)) {
        shared.add(key);
        continue;
      }
      const its = inPack(pack);
      its.found.set(ids[i], stampOf(now));
      if (!before) its.remove.push(ids[i]);
      else {
        its.back.push(before);
        for (const d of undo.line?.docs ?? [])
          if (isUuidOf(d, pack, key)) uuids.add(d);
      }
    }
  }
  if (changed && !opts.evenIfChanged) return 'changed';

  // The update's own are above; these are of the ones before it.
  const missing = await findLost(t, io, { ...undo, wrote: {} }, there);
  const lost: [string, LostDoc][] = [];
  for (const [key, one] of Object.entries(undo.lost)) {
    const { pack, doc, uuid } = one;
    const id = split(key)[1];
    if (todo.get(pack)?.found.has(id)) continue;
    if (missing[key]) {
      const its = inPack(pack);
      its.back.push(doc);
      its.found.set(id, null);
    } else {
      // Put back by a try before this one, or it isn't lost any more.
      const has = undo.undoing && there.has(pack);
      const now = has && (await readPack(io, clientId, pack, [id], [])).has;
      if (!now || stampOf(now.get(id)) !== stampOf(doc)) continue;
    }
    lost.push([key, one]);
    if (uuid) uuids.add(uuid);
  }
  const gone = [...todo.keys()].filter((pack) => !there.has(pack));
  if (gone.length)
    throw new Error(
      `Foundry hasn't got this compendium any more, so nothing can be put back in it: ${gone.join(', ')}.`,
    );

  // Before anything is deleted: stopped there, what's missing isn't someone's edit.
  if (todo.size) await saveUndo({ ...undo, undoing: true });
  const refused: string[] = [];
  for (const [pack, { back, remove, found }] of todo) {
    const batches = writeBatches(
      back.map(
        (data) =>
          ({
            name: String(data.name),
            data,
            notes: [],
          }) as unknown as ExportedDocument,
      ),
    ).map((b) => b.map((d) => d.data as Obj));
    if (!batches.length) batches.push([]);
    const named = new Set<string>();
    for (const [i, batch] of batches.entries()) {
      const removing = i === batches.length - 1 ? remove : [];
      const ids = [...batch.map((d) => String(d._id)), ...removing];
      const { has } = await readPack(io, clientId, pack, ids, []);
      if (
        !opts.evenIfChanged &&
        ids.some((id) => stampOf(has.get(id)) !== found.get(id))
      )
        return 'changed';
      const { failed, notRemoved = [] } = await io.writePack(
        clientId,
        pack,
        batch,
        undefined,
        removing.length ? removing : undefined,
      );
      for (const f of failed) named.add(f.name);
      refused.push(...notRemoved.map((n) => n.name));
    }
    // Told by what's there, as another by the same name may be the one refused.
    const { has } = await readPack(
      io,
      clientId,
      pack,
      back.map((d) => String(d._id)),
      [],
    );
    const isBack = (d: Obj, now = has.get(String(d._id))) =>
      now && !(named.has(String(d.name)) && stampOf(now) !== stampOf(d));
    refused.push(...back.filter((d) => !isBack(d)).map((d) => String(d.name)));
  }
  if (refused.length)
    throw new Error(
      `Foundry didn't put these back: ${refused.join(', ')}. Undo can be tried again.`,
    );

  const line = isNewer(undo, lineNow?.at, undo.line?.at) ? lineNow! : undo.line;
  // The line last: stopped between, the copies from before are older than it, so they count as none.
  const copies = new Map<string, Record<string, SentCopy | null>>();
  const restore = (pack: string, key: string, copy: SentCopy | null) =>
    copies.set(pack, { ...copies.get(pack), [split(key)[1]]: copy });
  for (const [key, copy] of Object.entries(undo.copies)) {
    const pack = undo.packs[split(key)[0]];
    // One it never got to has its copy; one sent since keeps that send's.
    if (!pack || shared.has(key)) continue;
    if (!isNewer(undo, copyNow(pack, key)?.at, copy?.at))
      restore(pack, key, copy);
  }
  // Of what goes back now, so it counts whatever the line has been through since.
  for (const [key, { pack, copy }] of lost)
    restore(
      pack,
      key,
      copy && line && copy.at < line.at ? { ...copy, at: line.at } : copy,
    );
  for (const [pack, docs] of copies)
    await saveSentCopies(file, { world: world.key, pack, docs });
  if (log)
    await recordSent(file, {
      world: world.key,
      name: log.name,
      // Another entry may have been sent since.
      at: isNewer(undo, log.at, undo.sentAt) ? log.at : undo.sentAt,
      packs: {},
      rows: {
        [row]: line && {
          ...line,
          docs: [...new Set([...line.docs, ...uuids])],
        },
      },
    });
  await saveUndo(undo.was ?? null);
  return 'done';
}
