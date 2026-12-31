/**
 * lib/foundry-merge.ts: writing entries that are in a world already, with only
 * the picked differences taken from the file. "Update in Foundry" does it for
 * one entry (lib/foundry-update.ts), a send for all that go
 * (lib/foundry-keep.ts). What it makes goes into `sendTicked`.
 *
 * WHAT HOLDS
 *   - Nothing is written that wasn't listed: a difference is only taken when
 *     its two values are the ones that were compared.
 *   - Each batch's documents are read once more right before it's written. One
 *     edited since is left alone, and named. What's left is the moment between
 *     that read and the write, where an edit is written over, and the one
 *     between the write and the read after it, where an edit is taken for what
 *     Foundry made of the write.
 *   - A document an earlier update or send lost is left alone.
 *   - What a send writes over is kept in the app first (`holder`), so one that
 *     goes missing on the way isn't gone. Without that, its batch isn't written.
 *   - The copies and the line of what it left as it was say when that last went
 *     (`written`), so it never passes for a send.
 *   - Only the world's own compendia are written, those that were compared. One
 *     is made when a new document or link needs it.
 */
import type { Difference, Unused, Versions } from '#lib/engine/foundry/doc-merge.ts';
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
import type { Holder } from '#lib/foundry-hold.ts';
import {
  byType,
  fileForm,
  givesWay,
  readPack,
  split,
  type LookedRows,
} from '#lib/foundry-compare.ts';
import {
  foldersInUse,
  isRefused,
  type ExportIo,
  type ExportRequest,
  type MergedPack,
} from '#lib/foundry-export.ts';
import type { Obj } from '#lib/util.ts';

interface MergeOptions {
  /** Ids of the differences the file's version goes for; the others stay as Foundry has them. */
  picked: ReadonlySet<string>;
  /** Told of each step, to undo it. */
  note?: (add: Omit<UndoUpdate, 'world' | 'row'>) => Promise<void>;
  /** Open the compendia the world has too: that names and places them as a send does. */
  opens?: boolean;
  /** Documents to leave as they are, by `docKey`, like the lost ones. */
  leave?: ReadonlySet<string>;
  /** Types something is written to besides, whose compendia are made when they aren't there. */
  makes?: Iterable<string>;
  /** Keeps what a batch writes over until it's seen in Foundry again; an update has its undo for that. */
  holder?: Holder;
}

export interface Merging extends Required<
  Pick<ExportRequest, 'merge' | 'leaving'>
> {
  openPack: ExportIo['openPack'];
}

/** The documents something is written of, by `docKey`. */
export const touchedBy = (
  now: LookedRows,
  picked: ReadonlySet<string>,
): Set<string> =>
  new Set(
    [...now.differences.values()]
      .filter((d) => picked.has(d.id))
      .map((d) => d.doc),
  );

/** A whole document that's on one side only. */
const isWhole = (d: Difference): boolean => !d.part.length && !d.paths.length;

export const MEANWHILE =
  'It was edited in Foundry while this ran, so it was left as it is.';
/** With a yes for what was there when it was asked. */
export const SINCE_ASKED =
  'It was edited in Foundry after you were asked, so it was left as it is.';
export const NOT_ASKED =
  "It wasn't there, or couldn't be compared, when you were asked, so it was left as it is.";
export const NOT_HELD =
  "What Foundry has couldn't be kept in the app first, so this wasn't written.";

function byDoc<T extends { doc: string }>(
  differences: Iterable<T>,
): Map<string, T[]> {
  const docs = new Map<string, T[]>();
  for (const d of differences) {
    const its = docs.get(d.doc);
    if (its) its.push(d);
    else docs.set(d.doc, [d]);
  }
  return docs;
}

export function mergeInto(
  now: LookedRows,
  clientId: string,
  {
    picked,
    note = async () => undefined,
    opens,
    leave,
    makes = [],
    holder,
  }: MergeOptions,
  io: ExportIo,
): Merging {
  const isPicked = (d: Difference): boolean => picked.has(d.id);
  const versionsOf = (key: string): Versions => now.docs[key].versions;
  /** Each document once: with the first entry that has it. */
  const owned = new Map<string, number>();
  for (const [i, g] of now.groups.entries())
    for (const key of g.keys) if (!owned.has(key)) owned.set(key, i);
  const listedOf = byDoc(now.differences.values());

  /** The types to make a compendium for: something new goes in it, or what's written links there. */
  const making = new Set<string>(makes);
  for (const key of touchedBy(now, picked)) {
    const { file: doc, foundry } = versionsOf(key);
    if (!doc) continue;
    if (!foundry) making.add(split(key)[0]);
    if (!JSON.stringify(now.files[key]).includes('Compendium.new.')) continue;
    const written = foundry
      ? mergeDoc({ ...versionsOf(key), foundry }, now.files[key]!, {
          take: listedOf.get(key)!.filter(isPicked),
          keep: [],
          later: [],
          unused: [],
        }).write
      : now.files[key];
    for (const [, type] of JSON.stringify(written).matchAll(
      /Compendium\.new\.([\w-]+)\./g,
    ))
      making.add(type);
  }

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

  function settle(differences: Difference[], unused: Unused[]): Settled {
    const by: Settled = { take: [], keep: [], later: [], unused };
    for (const d of differences) {
      const was = now.differences.get(d.id);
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

  const merge: Merging['merge'] = async ({
    key: type,
    pack,
    documents,
    folders,
  }) => {
    const giveWay = givesWay();
    const keys = [...owned.keys()].filter((key) => split(key)[0] === type);
    const ids = keys.map((key) => split(key)[1]);
    const nameOf = (id: string) => now.docs[docKey(type, id)].name;
    const read =
      now.there.has(type) || made[type]
        ? await readPack(
            io,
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
    /** The documents as they were compared, with the file's as they go now. */
    const docOf = (key: string) => {
      const d = now.docs[key];
      return formed.has(key)
        ? { ...d, versions: { ...d.versions, file: formed.get(key)! } }
        : d;
    };
    const isAsCompared = (key: string): boolean =>
      !formed.has(key) ||
      JSON.stringify(formed.get(key)) === JSON.stringify(versionsOf(key).file);
    const files: Record<string, Obj | null> = {};
    const differences: Difference[] = [];
    const unused: Unused[] = [];
    for (const i of new Set(keys.map((key) => owned.get(key)!))) {
      await giveWay();
      const g = now.groups[i];
      // Mostly the file's are what was compared: only a new compendium or picture makes another.
      const got = g.keys.every(isAsCompared)
        ? now.compared.get(g)!
        : compareDocs(
            Object.fromEntries(g.keys.map((key) => [key, docOf(key)])),
          );
      const isIts = (key: string) => owned.get(key) === i;
      differences.push(...got.differences.filter((d) => isIts(d.doc)));
      unused.push(...got.unused.filter((u) => isIts(u.doc)));
      for (const [key, one] of Object.entries(got.files))
        if (isIts(key)) files[key] = one;
    }
    const differencesOf = byDoc(differences);
    const unusedOf = byDoc(unused);

    const stored = new Map<string, MergedPack['stored']>();
    const has = new Map<string, Obj | null>();
    const out: MergedPack = {
      write: [],
      remove: [],
      sent: {},
      stored: (id, has) => stored.get(id)!(id, has),
      went: Object.fromEntries(keys.map((key, i) => [ids[i], now.went[key]])),
      since: Object.fromEntries(keys.map((key, i) => [ids[i], now.since[key]])),
      absent: [],
      declined: [],
      left: [],
      stays: [],
      skipped: [],
      before: Object.fromEntries(read.has),
      folders: [],
      now: has,
      still: async (asked) => {
        const there = (await readPack(io, clientId, pack, asked, [], nameOf))
          .has;
        const edited = asked.filter(
          (id) => stampOf(there.get(id)) !== stampOf(read.has.get(id)),
        );
        for (const id of edited) skip(id);
        if (edited.length)
          await note({
            skipped: edited.map((id) => docKey(type, id)),
          });
        const going = asked.filter((id) => !edited.includes(id));
        const over = going.filter(
          (id) => there.has(id) && !out.remove.includes(id),
        );
        try {
          await holder?.hold(
            pack,
            over.map((id) => ({
              key: docKey(type, id),
              doc: there.get(id)!,
              copy: now.counts[docKey(type, id)],
            })),
          );
        } catch {
          for (const id of going) skip(id, NOT_HELD);
          return new Set();
        }
        return new Set(going);
      },
      landed: async (written, removed, refused) => {
        for (const id of removed) has.set(id, null);
        if (canReadBack && written.length)
          try {
            const got = await readPack(io, clientId, pack, written, [], nameOf);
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
        // One that couldn't be read back, and wasn't named, is there.
        holder?.settle(
          written
            .filter((id) =>
              has.has(id)
                ? has.get(id)
                : !isRefused(refused, {
                    id,
                    name: String(out.write.find((d) => d._id === id)?.name),
                  }),
            )
            .map((id) => docKey(type, id)),
        );
      },
    };
    /** Left as it is, and asked again. */
    const skip = (id: string, error = MEANWHILE): void => {
      out.skipped.push({
        id,
        name: now.docs[docKey(type, id)].name,
        error,
      });
      delete out.sent[id];
      out.write = out.write.filter((d) => d._id !== id);
      out.remove = out.remove.filter((i) => i !== id);
      out.left = out.left.filter((i) => i !== id);
      if (!files[docKey(type, id)]) out.stays.push(id);
    };
    const fresh: Obj[] = [];
    for (const [i, key] of keys.entries()) {
      await giveWay();
      const id = ids[i];
      if (now.lost[key] || leave?.has(key)) {
        out.stays.push(id);
        continue;
      }
      const { foundry } = versionsOf(key);
      if (stampOf(read.has.get(id)) !== stampOf(foundry)) {
        skip(id);
        continue;
      }
      const its = settle(
        differencesOf.get(key) ?? [],
        unusedOf.get(key) ?? [],
      );
      const doc = files[key];
      if (!doc) {
        const goes = !!foundry && its.take.length > 0;
        if (goes) out.remove.push(id);
        if (goes || !foundry || !now.counts[key]) out.left.push(id);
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
          { ...docOf(key).versions, foundry: read.has.get(id)! },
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
    const isThere = now.there.has(type);
    if (isThere ? !opens : !making.has(type))
      return {
        pack: now.packs[type],
        label,
        existed: true,
        cleared: 0,
        makesFolders: true,
      };
    const opened = await io.openPack(client, label, kind, clear, folder, {
      ...options,
      // The one that was compared.
      ...(isThere && { id: now.packs[type] }),
    });
    if (!isThere) made[type] = opened.pack;
    return opened;
  };
  const leaving = [...byType([...owned.keys()]).keys()].map((key) => ({
    key,
    pack: now.packs[key],
  }));
  return { merge, leaving, openPack };
}
