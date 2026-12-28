/**
 * lib/foundry-update.ts: "Update in Foundry" for one entry: what differs between
 * the file, the last send and what the world's compendia have, writing the
 * picked differences there, and undoing that.
 *
 * FLOW
 *   compareEntry: build the entry's documents for this world (`buildForWorld`)
 *   → read its log line and copies → have Foundry put all of them in the form it
 *   stores, and hand over what it has (`packRead`) → compare
 *   (engine/foundry/entry-merge.ts).
 *   updateEntry: compare again; anything new, and nothing is written → save
 *   what undoes it → `sendTicked` for the entry alone, where `merge` starts from
 *   Foundry's document and takes the picked differences.
 *   undoUpdate: put back Foundry's documents, then the copies, then the line.
 *
 * WHAT HOLDS
 *   - Nothing is written that wasn't listed: a difference is only taken when
 *     its two values are the ones that were shown.
 *   - Each compendium is read once more right before it's written. A document
 *     edited since is left alone, and named.
 *   - Only the world's own compendia are written. An update opens none, as that
 *     would name and place it again; it makes one when a new document or link needs it.
 *   - Stopped halfway, what was written has its new copies and the rest its old
 *     ones, so both a new comparison and Undo work.
 *
 * The caller sees to it that one update, undo or send runs at a time in the app
 * (`SendPage.sending`), and that the file is saved first. Nothing here checks.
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
import type {
  Difference,
  Pick,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import {
  compareDocs,
  mergeDoc,
  unstamped,
  type EntryDoc,
  type Settled,
} from '#lib/engine/foundry/entry-merge.ts';
import { stampOf, type EntryUndo } from '#lib/engine/foundry/entry-undo.ts';
import type { SentLine, WorldLog } from '#lib/engine/foundry/send-log.ts';
import { docKey, goingDocuments } from '#lib/engine/foundry/send-rows.ts';
import type { PackCopies, SentCopy } from '#lib/engine/foundry/sent-copies.ts';
import { emptyOverlay } from '#lib/engine/intake/overlay.ts';
import { valueHash } from '#lib/engine/intake/state.ts';
import {
  writeBatches,
  type ExportedDocument,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  apiIo,
  buildForWorld,
  foldersInUse,
  type ExportIo,
  type ExportOutcome,
  type ExportRequest,
  type MergedPack,
} from '#lib/foundry-export.ts';
import {
  packsIn,
  readPresent,
  sendBook,
  sendTicked,
} from '#lib/foundry-send.ts';
import type { Obj } from '#lib/util.ts';

export interface EntryTarget {
  file: string;
  clientId: string;
  /** `worldKey` and name. */
  world: { key: string; name: string };
  /** The entry's row id. */
  row: string;
}

export interface EntryComparison {
  target: EntryTarget;
  differences: Difference[];
  /** Foundry has a document of it that no copy was kept of, so nothing says who changed what. */
  noCopy: boolean;
  /** Of Foundry's documents, to tell whether they changed since. */
  foundry: string;
  /** Each document's versions, by `docKey`. */
  docs: Record<string, Versions>;
}

/** An entry as `compareEntry` finds it, with what an update of it needs. */
interface Looked {
  comparison: EntryComparison;
  docs: Record<string, EntryDoc>;
  files: Record<string, Obj | null>;
  /** Where each type's documents are, or would be (`standIn`). */
  packs: Record<string, string>;
  /** The types the world has a compendium for. */
  there: Set<string>;
  /** The copies as they were kept, by `docKey`; null: none. */
  copies: Record<string, SentCopy | null>;
  log: WorldLog | undefined;
  line: SentLine | undefined;
}

/** For a compendium the world never had, so links into it can be told and mended once it's there. */
const standIn = (key: string): string => `new.${key}`;

const split = (key: string): [type: string, id: string] => {
  const at = key.indexOf('|');
  return [key.slice(0, at), key.slice(at + 1)];
};

/** The keys of `docs`, by type. */
function byType(keys: string[]): Map<string, string[]> {
  const types = new Map<string, string[]>();
  for (const key of keys) {
    const [type] = split(key);
    types.set(type, [...(types.get(type) ?? []), key]);
  }
  return types;
}

const canRead = (io: ExportIo): NonNullable<ExportIo['readPack']> => {
  if (!io.readPack) throw new Error("This world's documents can't be read.");
  return io.readPack;
};

/**
 * Documents of a compendium by id, and `asked` in the form Foundry stores, in
 * the same order; null for one it won't take. As much at a time as a write sends.
 */
async function readPack(
  io: ExportIo,
  clientId: string,
  pack: string,
  ids: string[],
  asked: Obj[],
): Promise<{ has: Map<string, Obj>; forms: (Obj | null)[] }> {
  const read = canRead(io);
  const has = new Map<string, Obj>();
  const forms: (Obj | null)[] = [];
  const left = new Set(ids);
  const slices = writeBatches(
    asked.map(
      (data) => ({ name: '', data, notes: [] }) as unknown as ExportedDocument,
    ),
  ).map((b) => b.map((d) => d.data as Obj));
  if (!slices.length && ids.length) slices.push([]);
  for (const [i, slice] of slices.entries()) {
    // Each with its own versions, so an answer isn't much larger than what's asked; the last has the rest.
    const wanted =
      i === slices.length - 1
        ? [...left]
        : slice.map((d) => String(d._id)).filter((id) => left.has(id));
    const got = await read(clientId, pack, [...new Set(wanted)], slice);
    for (const id of wanted) left.delete(id);
    for (const doc of got.stored) has.set(String(doc._id), doc);
    forms.push(...slice.map((_, n) => got.forms[n] ?? null));
  }
  return { has, forms };
}

/** The file's document as Foundry stores it. One it won't take can only be new: compared raw, all of it would differ. */
function fileForm(form: Obj | null, raw: Obj, foundry: Obj | undefined): Obj {
  if (!form && foundry)
    throw new Error(
      `Foundry can't read this file's version of ${String(raw.name)}, so it can't be compared.`,
    );
  return form ?? raw;
}

/** Where the entry stands: see the header. */
async function look(target: EntryTarget, io: ExportIo): Promise<Looked> {
  const { file, clientId, world, row } = target;
  const [brew, sendLog] = await Promise.all([io.read(file), getSendLog(file)]);
  const book = sendBook(brew, (await io.siteFiles?.(brew))?.files ?? []);
  if (!book.rows.some((r) => r.id === row))
    throw new Error(
      "This entry isn't in the file any more, or it couldn't be built.",
    );
  const log = sendLog.worlds[world.key];
  const line = log?.rows[row];
  if (line?.docs.some((d) => !d.startsWith('Compendium.world.')))
    throw new Error(
      "This entry was last sent to a module, and only the world's own compendiums can be updated. Send it to the world first.",
    );

  // Where links go, the same as a send of this entry finds it.
  const known = packsIn(
    await readPresent(clientId, log),
    log?.packs ?? {},
    book.translated(emptyOverlay()).packs,
  );
  const there = new Set(Object.keys(known));
  // A deleted one keeps its name here, so links into it read as they were sent.
  const packs: Record<string, string> = { ...log?.packs, ...known };
  const all = book.translated(
    (await io.intake?.(file)) ?? emptyOverlay(),
  ).packs;
  const every = new Set(
    all.flatMap((p) => p.documents.map((d) => d.data._id as string)),
  );
  const goingOf = (from: ExportedPack[]) =>
    goingDocuments(book.rowsOf(from), new Set([row]), from);
  // Only for what it has itself: a link to an entry the world hasn't got is written as text.
  const going = [...byType([...goingOf(all)]).keys()];
  for (const type of going) packs[type] ??= standIn(type);
  const built = await buildForWorld(
    {
      file,
      clientId,
      packs: {
        ...known,
        ...Object.fromEntries(going.map((type) => [type, packs[type]])),
      },
      choose: goingOf,
    },
    io,
  );
  // Without the prices or the site's data, the file would seem to have changed.
  if (built.warnings.length)
    throw new Error(
      `This entry can't be compared now. ${built.warnings.join(' ')}`,
    );

  const raw = new Map<string, Obj>();
  for (const p of built.packs)
    for (const d of p.documents) raw.set(docKey(p.key, d.data._id), d.data);
  // Those of the last send that left the file; one another entry has now is that one's.
  const keyOf = new Map([...raw.keys()].map((key) => [split(key)[1], key]));
  const logged = new Set<string>();
  for (const uuid of line?.docs ?? []) {
    const [, scope, name, , id] = uuid.split('.');
    const key = keyOf.get(id);
    const type = Object.keys(packs).find(
      (k) => packs[k] === `${scope}.${name}`,
    );
    if (key) logged.add(key);
    // Its compendium is gone too when nothing is known of it.
    else if (type && !every.has(id)) logged.add(docKey(type, id));
  }

  const docs: Record<string, EntryDoc> = {};
  const copies: Record<string, SentCopy | null> = {};
  let noCopy = false;
  for (const [type, keys] of byType([...new Set([...raw.keys(), ...logged])])) {
    const pack = packs[type];
    const kept: PackCopies = await getSentCopies(file, world.key, pack);
    const versions = keys.map((key) => {
      const copy = kept[split(key)[1]] as SentCopy | undefined;
      copies[key] = copy ?? null;
      // Older than its line: a send that stopped before it was saved.
      const counts = copy && copy.at >= (line?.at ?? '') ? copy : undefined;
      return {
        key,
        sent: counts?.sent,
        stored: counts?.stored,
        file: raw.get(key),
      };
    });
    const asked = versions.flatMap((v) =>
      [v.sent, v.stored, v.file].filter((d) => d !== undefined),
    );
    const read = there.has(type)
      ? await readPack(
          io,
          clientId,
          pack,
          keys.map((k) => split(k)[1]),
          asked,
        )
      : { has: new Map<string, Obj>(), forms: asked };
    let next = 0;
    const form = (d: Obj | undefined): Obj | null =>
      d ? read.forms[next++] : null;
    for (const v of versions) {
      const foundry = read.has.get(split(v.key)[1]);
      const [sent, stored, formed] = [
        form(v.sent),
        form(v.stored),
        form(v.file),
      ];
      const now = v.file ? fileForm(formed, v.file, foundry) : null;
      const name = String((v.file ?? foundry ?? v.sent)?.name ?? '');
      if (now && foundry && !sent) noCopy = true;
      // With no copy the line still says it was sent: gone from one side, it was taken away there.
      const stands =
        sent ??
        (logged.has(v.key) && !(now && foundry)
          ? (now ?? foundry ?? null)
          : null);
      docs[v.key] = {
        name,
        versions: { sent: stands, stored, file: now, foundry: foundry ?? null },
      };
    }
  }
  const { differences, files } = compareDocs(docs);
  const versions = Object.fromEntries(
    Object.entries(docs).map(([key, d]) => [key, d.versions]),
  );
  const foundry = valueHash(
    Object.entries(versions).map(([key, v]) => [key, unstamped(v.foundry)]),
  );
  return {
    comparison: { target, differences, noCopy, foundry, docs: versions },
    docs,
    files,
    packs,
    there,
    copies,
    log,
    line,
  };
}

/** What differs between the file, the last send and the world, for one entry. Writes nothing. */
export const compareEntry = async (
  t: EntryTarget,
  io: ExportIo = apiIo,
): Promise<EntryComparison> => (await look(t, io)).comparison;

// --- Updating --------------------------------------------------------------------

/** `io` that reads the file, the app and what the world supports once, so what's written is built from what was compared. */
function readOnce(io: ExportIo): ExportIo {
  const once = <A extends unknown[], R>(
    read: ((...ask: A) => R) | undefined,
  ) => {
    let got: { value: R } | undefined;
    return read && ((...ask: A): R => (got ??= { value: read(...ask) }).value);
  };
  return {
    ...io,
    read: once(io.read)!,
    worldInfo: once(io.worldInfo)!,
    siteFiles: once(io.siteFiles),
    layout: once(io.layout),
    prices: once(io.prices),
    intake: once(io.intake),
  };
}

const reads = (d: Difference): string =>
  JSON.stringify([d.id, d.under, d.foundry, d.file, d.paths]);

/** A whole document that's on one side only. */
const isWhole = (d: Difference): boolean => !d.part.length && !d.paths.length;

const MEANWHILE =
  'It was edited in Foundry while this ran, so it was left as it is.';

/**
 * Write the picked differences. `picks`: by the difference's id; one that isn't
 * there goes as it's picked at first. When the file or Foundry has changed since
 * `c` was made, nothing is written and the new list comes back. A difference
 * that's gone is no reason for that: there's nothing left to write for it.
 */
export async function updateEntry(
  c: EntryComparison,
  picks: Readonly<Record<string, Pick>>,
  io: ExportIo = apiIo,
): Promise<{ outcome: ExportOutcome } | { changed: EntryComparison }> {
  const open = c.differences.filter((d) => !(picks[d.id] ?? d.pick));
  if (open.length)
    throw new Error(
      `Pick a version first: ${open.map((d) => `${d.heading}, ${d.what}`).join('; ')}.`,
    );

  const { target } = c;
  const held = readOnce(io);
  const now = await look(target, held);
  const shown = new Set(c.differences.map(reads));
  if (
    now.comparison.foundry !== c.foundry ||
    now.comparison.differences.some((d) => !shown.has(reads(d)))
  )
    return { changed: now.comparison };

  const listed = new Map(now.comparison.differences.map((d) => [d.id, d]));
  const isPicked = (d: Difference): boolean =>
    (picks[d.id] ?? d.pick) === 'file';
  const touched = new Set(
    now.comparison.differences.filter(isPicked).map((d) => d.doc),
  );
  const versionsOf = (key: string): Versions => now.docs[key].versions;
  /** The types to make a compendium for: something new goes in it, or what's written links there. */
  const making = new Set<string>();
  for (const key of touched) {
    const { file: doc, foundry } = versionsOf(key);
    if (!doc) continue;
    if (!foundry) making.add(split(key)[0]);
    const its = now.comparison.differences.filter((d) => d.doc === key);
    const written = foundry
      ? mergeDoc({ ...versionsOf(key), foundry }, now.files[key]!, {
          take: its.filter(isPicked),
          keep: [],
          later: [],
        }).write
      : now.files[key];
    for (const [, type] of JSON.stringify(written).matchAll(
      /Compendium\.new\.([\w-]+)\./g,
    ))
      making.add(type);
  }

  const at = new Date().toISOString();
  const { file, world, row, clientId } = target;
  const undo: EntryUndo = {
    at,
    packs: {},
    before: Object.fromEntries(
      [...touched].map((key) => [key, versionsOf(key).foundry]),
    ),
    after: {},
    copies: now.copies,
    line: now.line ?? null,
    sentAt: now.log?.at ?? '',
  };
  await saveEntryUndo(file, { world: world.key, row, undo });

  /** The compendia made now, by type. */
  const made: Record<string, string> = {};
  /** What was listed, with links into those as they are now. */
  const mended = (text: string | null): string | null =>
    Object.entries(made).reduce(
      (s, [type, pack]) =>
        s &&
        s.replaceAll(`Compendium.${now.packs[type]}.`, `Compendium.${pack}.`),
      text,
    );

  function settle(differences: Difference[]): Settled {
    const by: Settled = { take: [], keep: [], later: [] };
    for (const d of differences) {
      const was = listed.get(d.id);
      if (was && !isPicked(was)) {
        by.keep.push(d);
        continue;
      }
      // Not as it was shown: a picture that couldn't be copied, or a link that has somewhere to go now.
      const asShown =
        !!was &&
        (isWhole(d) ||
          (mended(was.foundry) === d.foundry && mended(was.file) === d.file));
      by[asShown ? 'take' : 'later'].push(d);
    }
    return by;
  }

  const merge: NonNullable<ExportRequest['merge']> = async ({
    key: type,
    pack,
    documents,
    folders,
  }) => {
    const keys = Object.keys(now.docs).filter((key) => split(key)[0] === type);
    const ids = keys.map((key) => split(key)[1]);
    const read =
      now.there.has(type) || made[type]
        ? await readPack(
            held,
            clientId,
            pack,
            ids,
            documents.map((d) => d.data),
          )
        : {
            has: new Map<string, Obj>(),
            forms: documents.map((d) => d.data as Obj),
          };
    const formed = new Map(
      documents.map((d, i) => [
        docKey(type, d.data._id),
        fileForm(read.forms[i], d.data, read.has.get(d.data._id)),
      ]),
    );
    const docs = Object.fromEntries(
      Object.entries(now.docs).map(([key, d]) => [
        key,
        formed.has(key)
          ? { ...d, versions: { ...d.versions, file: formed.get(key)! } }
          : d,
      ]),
    );
    const { differences, files } = compareDocs(docs);

    const stored = new Map<string, MergedPack['stored']>();
    const out: MergedPack = {
      write: [],
      remove: [],
      sent: {},
      stored: (id, has) => stored.get(id)!(id, has),
      absent: [],
      left: [],
      skipped: [],
      before: Object.fromEntries(read.has),
      folders: [],
      onWritten: async (has) => {
        const after = Object.fromEntries(
          [...has].map(([id, doc]) => [docKey(type, id), stampOf(doc)]),
        );
        // Without it, Undo asks before it puts these back.
        await saveEntryUndo(file, { world: world.key, row, after }).catch(
          () => undefined,
        );
      },
    };
    const fresh: Obj[] = [];
    /** One left alone is as it is now: Undo has nothing to put back there. */
    const before: EntryUndo['before'] = {};
    for (const [i, key] of keys.entries()) {
      const id = ids[i];
      const { foundry } = versionsOf(key);
      if (stampOf(read.has.get(id)) !== stampOf(foundry)) {
        out.skipped.push({ name: now.docs[key].name, error: MEANWHILE });
        if (touched.has(key)) before[key] = read.has.get(id) ?? null;
        continue;
      }
      const its = settle(differences.filter((d) => d.doc === key));
      const doc = files[key];
      if (!doc) {
        out.left.push(id);
        if (foundry && its.take.length) out.remove.push(id);
      } else if (!foundry) {
        out.sent[id] = doc;
        stored.set(id, (_, has) => has ?? doc);
        if (its.take.length) fresh.push(doc);
        else out.absent.push(id);
      } else {
        // As it is now, not as it was compared: what isn't compared may have changed.
        const merged = mergeDoc(
          { ...docs[key].versions, foundry: read.has.get(id)! },
          doc,
          its,
        );
        out.sent[id] = merged.sent;
        stored.set(id, (_, has) => merged.stored(has!));
        if (stampOf(merged.write) !== stampOf(foundry))
          out.write.push(merged.write);
      }
    }
    out.write.push(...fresh);
    await saveEntryUndo(file, {
      world: world.key,
      row,
      packs: { [type]: pack },
      before,
    });
    out.folders = foldersInUse(
      folders,
      fresh.map((data) => ({ data })),
      new Set([...read.has.values()].map((d) => d.folder)),
    );
    return out;
  };

  const openPack: ExportIo['openPack'] = async (
    client,
    label,
    kind,
    clear,
    folder,
    options,
  ) => {
    const type = options?.key ?? '';
    if (now.there.has(type) || !making.has(type))
      return {
        pack: now.packs[type],
        label,
        existed: true,
        cleared: 0,
        makesFolders: true,
      };
    const opened = await io.openPack(
      client,
      label,
      kind,
      clear,
      folder,
      options,
    );
    made[type] = opened.pack;
    return opened;
  };
  const leaving = [...byType(Object.keys(now.docs)).keys()].map((key) => ({
    key,
    pack: now.packs[key],
  }));
  const outcome = await sendTicked(
    {
      file,
      clientId,
      clear: false,
      world,
      ticked: new Set([row]),
      at,
      merge,
      leaving,
    },
    { ...held, openPack },
  );
  return { outcome };
}

// --- Undoing ---------------------------------------------------------------------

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
