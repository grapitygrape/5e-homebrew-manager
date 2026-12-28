/**
 * lib/foundry-update.ts: "Update in Foundry" for one entry: writing the picked
 * differences into the world's compendia.
 *
 * FLOW
 *   Compare again (lib/foundry-compare.ts); anything new, and nothing is written
 *   → save what undoes it (lib/foundry-undo.ts) → `sendTicked` for the entry
 *   alone, where `merge` starts from Foundry's document and takes the picked
 *   differences.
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
import { saveEntryUndo } from '#lib/api/index.ts';
import type {
  Difference,
  Pick,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import {
  compareDocs,
  mergeDoc,
  type Settled,
} from '#lib/engine/foundry/entry-merge.ts';
import { stampOf, type EntryUndo } from '#lib/engine/foundry/entry-undo.ts';
import { docKey } from '#lib/engine/foundry/send-rows.ts';
import {
  byType,
  fileForm,
  look,
  readPack,
  split,
  type EntryComparison,
} from '#lib/foundry-compare.ts';
import {
  apiIo,
  foldersInUse,
  type ExportIo,
  type ExportOutcome,
  type ExportRequest,
  type MergedPack,
} from '#lib/foundry-export.ts';
import { sendTicked } from '#lib/foundry-send.ts';
import type { Obj } from '#lib/util.ts';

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
