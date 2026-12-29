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
 *   - Each batch's documents are read once more right before it's written. One
 *     edited since is left alone, and named. What's left is the moment between
 *     that read and the write, where an edit is written over, and the one
 *     between the write and the read after it, where an edit is taken for what
 *     Foundry made of the write.
 *   - A document an earlier update lost is left alone, and its only copy is
 *     carried along in the new undo. One an update of another entry lost stays
 *     in that one's.
 *   - The copies and the line of what it left as it was say when that last went
 *     (`written`), so it never passes for a send.
 *   - What undoes it is noted at each step. When that can't be read or saved,
 *     it stops there, and says so.
 *   - Only the world's own compendia are written. An update opens none, as that
 *     would name and place it again; it makes one when a new document or link needs it.
 *   - Stopped halfway, a finished compendium has its new copies and the rest its
 *     old ones, so both a new comparison and Undo work.
 *
 * `noteVersion` is an update that takes nothing: only the app's own files change.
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
import {
  looseStamp,
  stampOf,
  type EntryUndo,
  type UndoUpdate,
} from '#lib/engine/foundry/entry-undo.ts';
import { docKey } from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
import {
  byType,
  fileForm,
  isAsShown,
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
import { errorText, type Obj } from '#lib/util.ts';

/**
 * `io` that reads the file, the app and what the world supports once, so what's
 * written is built from what was compared. Once for each thing asked: the site
 * files of the prepared file aren't those of the file as it was read.
 */
function readOnce(io: ExportIo): ExportIo {
  const once = <A extends unknown[], R>(
    read: ((...ask: A) => R) | undefined,
  ) => {
    const got = new Map<string, R>();
    return (
      read &&
      ((...ask: A): R => {
        const asked = JSON.stringify(ask);
        if (!got.has(asked)) got.set(asked, read(...ask));
        return got.get(asked)!;
      })
    );
  };
  return {
    ...io,
    read: once(io.read)!,
    worldInfo: once(io.worldInfo)!,
    siteFiles: once(io.siteFiles),
    layout: once(io.layout),
    prices: once(io.prices),
    intake: once(io.intake),
    edits: once(io.edits),
  };
}

/** A whole document that's on one side only. */
const isWhole = (d: Difference): boolean => !d.part.length && !d.paths.length;

const MEANWHILE =
  'It was edited in Foundry while this ran, so it was left as it is.';

/**
 * Write the picked differences. `picks`: by the difference's id; one that isn't
 * there goes as it's picked at first. When the file or Foundry has changed since
 * `c` was made, nothing is written and the new list comes back. A difference
 * that's gone is no reason for that: there's nothing left to write for it.
 * `saved`: the ids of the edits saved in the app with it, for its Undo to say.
 */
export async function updateEntry(
  c: EntryComparison,
  picks: Readonly<Record<string, Pick>>,
  io: ExportIo = apiIo,
  { saved = [] }: { saved?: string[] } = {},
): Promise<{ outcome: ExportOutcome } | { changed: EntryComparison }> {
  const open = c.differences.filter((d) => !(picks[d.id] ?? d.pick));
  if (open.length)
    throw new Error(
      `Pick a version first: ${open.map((d) => `${d.heading}, ${d.what}`).join('; ')}.`,
    );

  const { target } = c;
  const held = readOnce(io);
  const now = await look(target, held);
  if (!isAsShown(c, now.comparison)) return { changed: now.comparison };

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
  const { undo: last } = now;
  const undo: EntryUndo = {
    row,
    at,
    packs: {},
    before: Object.fromEntries(
      [...touched].map((key) => [key, versionsOf(key).foundry]),
    ),
    wrote: {},
    after: {},
    copies: now.copies,
    line: now.line ?? null,
    sentAt: now.log?.at ?? '',
    lost: Object.fromEntries(
      Object.entries(now.lost).filter(([, one]) => !one.row),
    ),
    ...(saved.length && { saved }),
    ...(last && { was: last }),
  };
  await saveEntryUndo(file, { world: world.key, row, undo });
  /** Add to it. */
  const note = (add: Omit<UndoUpdate, 'world' | 'row'>): Promise<void> =>
    saveEntryUndo(file, { world: world.key, row, ...add }).catch((e) => {
      throw new Error(
        `The update stopped partway, as what undoes it couldn't be kept. ${errorText(e)}`,
      );
    });

  let canReadBack = true;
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
    const nameOf = (id: string) => now.docs[docKey(type, id)].name;
    const read =
      now.there.has(type) || made[type]
        ? await readPack(
            held,
            clientId,
            pack,
            ids,
            documents.map((d) => d.data),
            nameOf,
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
    const has = new Map<string, Obj | null>();
    const out: MergedPack = {
      write: [],
      remove: [],
      sent: {},
      stored: (id, has) => stored.get(id)!(id, has),
      went: Object.fromEntries(keys.map((key, i) => [ids[i], now.went[key]])),
      since: Object.fromEntries(
        keys.map((key, i) => [ids[i], now.comparison.since[key]]),
      ),
      absent: [],
      declined: [],
      left: [],
      stays: [],
      skipped: [],
      before: Object.fromEntries(read.has),
      folders: [],
      now: has,
      still: async (asked) => {
        const there = (await readPack(held, clientId, pack, asked, [], nameOf))
          .has;
        const edited = asked.filter(
          (id) => stampOf(there.get(id)) !== stampOf(read.has.get(id)),
        );
        for (const id of edited) skip(id);
        if (edited.length)
          await note({
            skipped: edited.map((id) => docKey(type, id)),
          });
        return new Set(asked.filter((id) => !edited.includes(id)));
      },
      landed: async (written, removed) => {
        for (const id of removed) has.set(id, null);
        if (canReadBack && written.length)
          try {
            const got = await readPack(
              held,
              clientId,
              pack,
              written,
              [],
              nameOf,
            );
            for (const id of written) has.set(id, got.has.get(id) ?? null);
          } catch {
            // One that hung once would hold up every batch after it.
            canReadBack = false;
          }
        const after: EntryUndo['after'] = {};
        /** Refused, and put back. */
        const skipped: string[] = [];
        for (const id of [...written, ...removed]) {
          if (!has.has(id)) continue;
          const stamp = stampOf(has.get(id));
          if (stamp && stamp === stampOf(read.has.get(id)))
            skipped.push(docKey(type, id));
          else after[docKey(type, id)] = stamp;
        }
        await note({
          skipped,
          ...(Object.keys(after).length && { after }),
        });
      },
    };
    /** Left as it is, and asked again. */
    const skip = (id: string): void => {
      out.skipped.push({
        id,
        name: now.docs[docKey(type, id)].name,
        error: MEANWHILE,
      });
      delete out.sent[id];
      out.write = out.write.filter((d) => d._id !== id);
      out.remove = out.remove.filter((i) => i !== id);
      out.left = out.left.filter((i) => i !== id);
      if (!files[docKey(type, id)]) out.stays.push(id);
    };
    const fresh: Obj[] = [];
    for (const [i, key] of keys.entries()) {
      const id = ids[i];
      if (now.lost[key]) {
        out.stays.push(id);
        continue;
      }
      const { foundry } = versionsOf(key);
      if (stampOf(read.has.get(id)) !== stampOf(foundry)) {
        skip(id);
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
        else {
          out.absent.push(id);
          if (!versionsOf(key).sent) out.declined.push(id);
        }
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
    await note({
      packs: { [type]: pack },
      wrote: Object.fromEntries([
        ...out.write.map((d) => [docKey(type, String(d._id)), looseStamp(d)]),
        ...out.remove.map((id) => [docKey(type, id), null]),
      ]),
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

/**
 * Note that the world has the entry as it is now, once the file has nothing left
 * for it: an update that keeps all of Foundry's, and can't change anything there.
 * Like an update, it notes nothing when `c` doesn't hold any more, and returns
 * the new one; else null.
 */
export async function noteVersion(
  c: EntryComparison,
  io: ExportIo = apiIo,
): Promise<EntryComparison | null> {
  const never = () =>
    Promise.reject(new Error('Noting a version changes nothing in Foundry.'));
  const theirs = c.differences.map((d) => [d.id, 'foundry'] as const);
  const got = await updateEntry(c, Object.fromEntries(theirs), {
    ...io,
    openPack: never,
    writePack: never,
    // Taken for copied, as a comparison takes them.
    ...(io.pictures && {
      pictures: {
        bridgeFeatures: async () => Object.values(BRIDGE_FEATURES),
        copyPictures: async (_, pictures) => ({
          copied: [],
          present: pictures.map((p) => p.path),
          failed: [],
          left: [],
        }),
      },
    }),
  });
  return 'changed' in got ? got.changed : null;
}
