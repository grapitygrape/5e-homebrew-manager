/**
 * lib/foundry-compare.ts: what differs for one entry between the file, the last
 * send and what a world's compendia have. "Update in Foundry" lists it
 * (lib/foundry-update.ts). Nothing here writes anything.
 *
 * FLOW
 *   Build the entry's documents for this world (`buildForWorld`) → read its log
 *   line and copies → have Foundry put all of them in the form it stores, and
 *   hand over what it has (`packRead`) → compare (engine/foundry/entry-merge.ts).
 *
 * A document the last update lost (engine/foundry/entry-undo.ts), of this entry
 * or of another that shares it, isn't the creator's removal: it's named in
 * `lost`, and nothing of it is listed. While another entry's undo file that may
 * have it can't be read, nobody can tell: it's listed as removed, with no pick.
 * One Foundry has but can't read isn't gone either: that stops the comparison.
 *
 * The file's side has the edits saved from Foundry on it. One that's set aside,
 * as the file has something else there now, isn't in it: its difference is under
 * both, with Foundry's picked. The last send had the edit, so it would read as
 * only the file's change, and an update would take the creator's own value away.
 *
 * REUSE NOTES
 *   `look` is `compareEntry` with what an update needs besides; `readPack` reads
 *   any compendium in slices an answer can carry; `editFrom` makes an edit to
 *   save of what a comparison lists, and `editsFrom` of several, without building
 *   anything.
 */
import {
  getEntryUndo,
  getLostDocs,
  getSendLog,
  getSentCopies,
} from '#lib/api/index.ts';
import type {
  Added,
  Difference,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import {
  compareDocs,
  unstamped,
  type EntryDoc,
} from '#lib/engine/foundry/entry-merge.ts';
import {
  inEffect,
  isLost,
  isUuidOf,
  lastWent,
  mayBeLost,
  type EntryUndo,
  type LostDoc,
  type WorldLosses,
} from '#lib/engine/foundry/entry-undo.ts';
import {
  idsSpent,
  isAbout,
  partsHere,
  type InWorld,
} from '#lib/engine/foundry/apply-edits.ts';
import { editOf } from '#lib/engine/foundry/make-edit.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import {
  inModule,
  type SentLine,
  type WorldLog,
  type WorldRef,
} from '#lib/engine/foundry/send-log.ts';
import {
  docKey,
  goingDocuments,
  type SendRow,
} from '#lib/engine/foundry/send-rows.ts';
import {
  idsSince,
  type PackCopies,
  type SentCopy,
} from '#lib/engine/foundry/sent-copies.ts';
import { emptyOverlay } from '#lib/engine/intake/overlay.ts';
import { textHash, valueHash } from '#lib/engine/intake/state.ts';
import {
  writeBatches,
  type ExportedDocument,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import { apiIo, buildForWorld, type ExportIo } from '#lib/foundry-export.ts';
import { packsIn, readPresent, sendBook } from '#lib/foundry-send.ts';
import { plural, type Obj } from '#lib/util.ts';

export interface EntryTarget {
  file: string;
  clientId: string;
  world: WorldRef;
  /** The entry's row id. */
  row: string;
}

export interface EntryComparison {
  target: EntryTarget;
  differences: Difference[];
  /** Parts someone added in Foundry. They stay; nothing is picked for them. */
  added: Added[];
  /** The edits saved from Foundry of its documents: those the file's side has on it, and those it hasn't, as what they were of isn't there any more. */
  edits: SavedEdit[];
  aside: SavedEdit[];
  /** Foundry has a document of it that no copy was kept of, so nothing says who changed what. */
  noCopy: boolean;
  /** Documents an update took out without meaning to, by `docKey`. Undo puts them back; so does sending the entry again, as the file has them. `row`: the other entry whose Undo it is. */
  lost: { key: string; name: string; row?: string }[];
  /** Missing in Foundry, and an update of another entry may have lost them: its undo file can't be read now. Their removal has no pick. `files`: the paths of those that may have it. */
  unsure: { key: string; name: string; files: string[] }[];
  /** Of Foundry's documents, to tell whether they changed since. */
  foundry: string;
  /** Each document's versions, by `docKey`. */
  docs: Record<string, Versions>;
  /** For `editFrom`, by `docKey`: the file's documents as the exporter made them, and as they were compared. */
  unedited: Record<string, Obj>;
  aligned: Record<string, Obj | null>;
  /** The send that gave each document's parts the ids they have in Foundry, by `docKey` (`idsSince`). */
  since: Record<string, string>;
}

/** An entry as `compareEntry` finds it, with what an update of it needs. */
export interface Looked {
  comparison: EntryComparison;
  /** The last update that wrote anything, and the documents `lost` names; `row`: another entry's undo has it. */
  undo: EntryUndo | null;
  lost: Record<string, LostDoc & { row?: string }>;
  docs: Record<string, EntryDoc>;
  files: Record<string, Obj | null>;
  /** Where each type's documents are, or would be (`standIn`). */
  packs: Record<string, string>;
  /** The types the world has a compendium for. */
  there: Set<string>;
  /** The copies as they were kept, by `docKey`; null: none. */
  copies: Record<string, SentCopy | null>;
  /** `lastWent` of each. */
  went: Record<string, string>;
  log: WorldLog | undefined;
  line: SentLine | undefined;
}

/** For a compendium the world never had, so links into it can be told and mended once it's there. */
const standIn = (key: string): string => `new.${key}`;

export const split = (key: string): [type: string, id: string] => {
  const at = key.indexOf('|');
  return [key.slice(0, at), key.slice(at + 1)];
};

/** The keys of `docs`, by type. */
export function byType(keys: string[]): Map<string, string[]> {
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
 * Throws when Foundry has one it can't read, and names it (`nameOf` its id):
 * taken for gone, it would be written over.
 */
export async function readPack(
  io: ExportIo,
  clientId: string,
  pack: string,
  ids: string[],
  asked: Obj[],
  nameOf: (id: string) => unknown,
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
    if (got.unreadable.length) {
      const names = got.unreadable.map((id) => String(nameOf(id) ?? id));
      const it = plural(names.length, 'it', 'them');
      throw new Error(
        `Foundry has ${names.join(', ')}, but can't read ${it}. Open ${it} in Foundry or delete ${it} there, then try again.`,
      );
    }
    for (const id of wanted) left.delete(id);
    for (const doc of got.stored) has.set(String(doc._id), doc);
    forms.push(...slice.map((_, n) => got.forms[n] ?? null));
  }
  return { has, forms };
}

/** The file's document as Foundry stores it. One it won't take can only be new: compared raw, all of it would differ. */
export function fileForm(
  form: Obj | null,
  raw: Obj,
  foundry: Obj | undefined,
): Obj {
  if (!form && foundry)
    throw new Error(
      `Foundry can't read this file's version of ${String(raw.name)}, so it can't be compared.`,
    );
  return form ?? raw;
}

/**
 * Whether a document may be in one of the undo files that couldn't be read
 * (`unread`, `textHash` of row ids): only an entry that has it can have lost it.
 */
export function mayBeUnread(
  unread: string[],
  rows: SendRow[],
  packs: ExportedPack[],
  log: WorldLog | undefined,
): (pack: string, key: string) => boolean {
  const byHash = new Map(
    [...rows.map((r) => r.id), ...Object.keys(log?.rows ?? {})].map((id) => [
      textHash(id),
      id,
    ]),
  );
  // One of an entry that's in neither can have any.
  if (unread.some((hash) => !byHash.has(hash))) return () => true;
  const ids = new Set(unread.map((hash) => byHash.get(hash)!));
  const going = goingDocuments(rows, ids, packs);
  const lines = [...ids].flatMap((id) => log?.rows[id] ?? []);
  return (pack, key) =>
    going.has(key) ||
    lines.some((l) => l.docs.some((d) => isUuidOf(d, pack, key)));
}

/** What the last update lost, or one before it, and Foundry still hasn't got. */
export async function findLost(
  { file, clientId, world }: EntryTarget,
  io: ExportIo,
  undo: EntryUndo | null,
  packs: ReadonlySet<string>,
): Promise<Record<string, LostDoc>> {
  const lost: Record<string, LostDoc> = {};
  const byPack = new Map<string, [string, LostDoc][]>();
  for (const one of Object.entries(undo ? mayBeLost(undo) : {}))
    byPack.set(one[1].pack, [...(byPack.get(one[1].pack) ?? []), one]);
  for (const [pack, all] of byPack) {
    const ids = all.map(([key]) => split(key)[1]);
    const has = packs.has(pack)
      ? (
          await readPack(
            io,
            clientId,
            pack,
            ids,
            [],
            (id) => all[ids.indexOf(id)][1].doc.name,
          )
        ).has
      : new Map<string, Obj>();
    const kept = await getSentCopies(file, world.key, pack);
    for (const [i, [key, one]] of all.entries()) {
      if (!has.has(ids[i]) && isLost(one, kept[ids[i]])) lost[key] = one;
    }
  }
  return lost;
}

/** Where the entry stands: see the header. */
export async function look(target: EntryTarget, io: ExportIo): Promise<Looked> {
  const { file, clientId, world, row } = target;
  const [brew, sendLog, edits] = await Promise.all([
    io.read(file),
    getSendLog(file, world),
    io.edits?.(file) ?? [],
  ]);
  const siteFiles = (await io.siteFiles?.(brew))?.files ?? [];
  const book = sendBook(brew, siteFiles, true, edits);
  if (!book.rows.some((r) => r.id === row))
    throw new Error(
      "This entry isn't in the file any more, or it couldn't be built.",
    );
  const log = sendLog.worlds[world.key];
  const line = log?.rows[row];
  if (line && inModule(line))
    throw new Error(
      "This entry was last sent to a module, and only the world's own compendiums can be updated. Send it to the world first.",
    );

  // Where links go, the same as a send of this entry finds it.
  const present = await readPresent(clientId, log);
  const undo = inEffect(await getEntryUndo(file, world.key, row));
  const lost: Looked['lost'] = await findLost(target, io, undo, present.packs);
  let others: WorldLosses | undefined;
  let unread: [string, ReturnType<typeof mayBeUnread>][] | undefined;
  const unsure = new Map<string, string[]>();
  const known = packsIn(
    present,
    log?.packs ?? {},
    book.translated(emptyOverlay()).packs,
  );
  const there = new Set(Object.keys(known));
  // A deleted one keeps its name here, so links into it read as they were sent.
  const packs: Record<string, string> = { ...log?.packs, ...known };
  const whole = book.translated(
    (await io.intake?.(file)) ?? emptyOverlay(),
  ).packs;
  const every = new Set(
    whole.flatMap((p) => p.documents.map((d) => d.data._id as string)),
  );
  const goingOf = (from: ExportedPack[]) =>
    goingDocuments(book.rowsOf(from), new Set([row]), from);
  // Only for what it has itself: a link to an entry the world hasn't got is written as text.
  const going = [...byType([...goingOf(whole)]).keys()];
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
  const went: Record<string, string> = {};
  const since: Record<string, string> = {};
  const edited = new Set(built.on.map((o) => o.edit.doc));
  const declined = new Set<string>();
  let noCopy = false;
  for (const [type, keys] of byType([...new Set([...raw.keys(), ...logged])])) {
    const pack = packs[type];
    const kept: PackCopies = await getSentCopies(file, world.key, pack);
    const versions = keys.map((key) => {
      const copy = kept[split(key)[1]] as SentCopy | undefined;
      copies[key] = copy ?? null;
      // Older than its line: a send that stopped before it was saved.
      const newest = copy && copy.at >= (line?.at ?? '') ? copy : undefined;
      since[key] = newest ? idsSince(newest) : (line?.at ?? '');
      if (newest?.declined) declined.add(key);
      const counts = newest?.declined ? undefined : newest;
      return {
        key,
        sent: counts?.sent,
        stored: counts?.stored,
        file: raw.get(key),
        plain: edited.has(key) ? built.unedited.get(key) : undefined,
      };
    });
    const asked = versions.flatMap((v) =>
      [v.sent, v.stored, v.file, v.plain].filter((d) => d !== undefined),
    );
    const read = there.has(type)
      ? await readPack(
          io,
          clientId,
          pack,
          keys.map((k) => split(k)[1]),
          asked,
          (id) => (raw.get(docKey(type, id)) ?? kept[id]?.sent)?.name,
        )
      : { has: new Map<string, Obj>(), forms: asked };
    for (const key of keys) {
      const id = split(key)[1];
      const has = read.has.has(id);
      const lines = Object.values(log?.rows ?? {}).filter((l) =>
        l.docs.some((d) => isUuidOf(d, pack, key)),
      );
      went[key] = lastWent(copies[key], has ? lines : []);
      // Sent, and gone: an update of another entry that has it too may have lost it.
      if (has || lost[key] || !(copies[key] || lines.length)) continue;
      others ??= await getLostDocs(file, world.key);
      for (const [theirs, { [key]: one }] of Object.entries(others.lost))
        if (theirs !== row && one?.pack === pack && isLost(one, kept[id]))
          lost[key] = { ...one, row: theirs };
      if (lost[key] || declined.has(key)) continue;
      unread ??= Object.entries(others.unread).map(([hash, path]) => [
        path,
        mayBeUnread([hash], book.rowsOf(whole), whole, log),
      ]);
      const files = unread.flatMap(([path, has]) =>
        has(pack, key) ? path : [],
      );
      if (files.length) unsure.set(key, files);
    }
    let next = 0;
    const form = (d: Obj | undefined): Obj | null =>
      d ? read.forms[next++] : null;
    for (const v of versions) {
      // A lost one is compared as it was, so links into it read as they did; nothing of it is listed.
      const foundry =
        read.has.get(split(v.key)[1]) ?? (lost[v.key]?.doc as Obj | undefined);
      const [sent, stored, formed, plain] = [
        form(v.sent),
        form(v.stored),
        form(v.file),
        form(v.plain),
      ];
      const now = v.file ? fileForm(formed, v.file, foundry) : null;
      const here = { key: world.key, since: since[v.key] };
      const its = edits.filter((e) => e.doc === v.key);
      const name = String((v.file ?? foundry ?? v.sent)?.name ?? '');
      if (now && foundry && !sent && !lost[v.key]) noCopy = true;
      // With no copy the line still says it was sent: gone from one side, it was taken away there.
      const stands =
        sent ??
        (logged.has(v.key) && !(now && foundry)
          ? (now ?? foundry ?? null)
          : null);
      docs[v.key] = {
        name,
        versions: {
          sent: stands,
          stored,
          file: now,
          foundry: foundry ?? null,
          ...(v.plain && {
            plain: fileForm(plain, v.plain, foundry),
            ...partsHere(
              built.on.filter((o) => o.edit.doc === v.key),
              here,
            ),
          }),
          ...(its.length && { spent: idsSpent(its, here) }),
        },
      };
    }
  }
  const { differences: all, added, files } = compareDocs(docs);
  const aside = built.aside.filter((e) => docs[e.doc]);
  const inWorld = (key: string): InWorld => ({
    world: { key: world.key, since: since[key] },
    built: built.unedited.get(key) ?? {},
    versions: docs[key].versions,
  });
  const differences = all
    .filter((d) => !lost[d.doc])
    // Still new, and still not wanted.
    .map((d) =>
      declined.has(d.doc) && !docs[d.doc].versions.foundry
        ? { ...d, pick: 'foundry' as const }
        : unsure.has(d.doc)
          ? { ...d, pick: null }
          : d.under === 'file' &&
              aside.some((e) => isAbout(e, d, inWorld(e.doc)))
            ? { ...d, under: 'both' as const, pick: 'foundry' as const }
            : d,
    );
  const versions = Object.fromEntries(
    Object.entries(docs).flatMap(([key, d]) =>
      lost[key] ? [] : [[key, d.versions]],
    ),
  );
  const foundry = valueHash(
    Object.entries(versions).map(([key, v]) => [key, unstamped(v.foundry)]),
  );
  return {
    comparison: {
      target,
      differences,
      added: added.filter((a) => !lost[a.doc]),
      edits: edits.filter((e) => docs[e.doc] && !aside.includes(e)),
      aside,
      noCopy,
      lost: Object.entries(lost).map(([key, { doc, row: theirs }]) => ({
        key,
        name: String(doc.name ?? ''),
        ...(theirs && { row: theirs }),
      })),
      unsure: [...unsure].map(([key, files]) => ({
        key,
        name: docs[key].name,
        files,
      })),
      foundry,
      docs: versions,
      unedited: Object.fromEntries(built.unedited),
      aligned: files,
      since,
    },
    undo,
    lost,
    docs,
    files,
    packs,
    there,
    copies,
    went,
    log,
    line,
  };
}

/** What differs between the file, the last send and the world, for one entry. Writes nothing. */
export const compareEntry = async (
  t: EntryTarget,
  io: ExportIo = apiIo,
): Promise<EntryComparison> => (await look(t, io)).comparison;

/**
 * What `compareEntry` listed as an edit to keep in the app (`changeSavedEdits`),
 * or why it can't be. The file's side has it from the next comparison on, and so
 * has every build of the book, for any world.
 */
export function editFrom(
  c: EntryComparison,
  d: Difference | Added,
  /** What's saved along with it. */
  beside: readonly (Difference | Added)[] = [],
): SavedEdit | { no: string } {
  const got = editOf(
    d,
    {
      world: { key: c.target.world.key, since: c.since[d.doc] },
      built: c.unedited[d.doc] ?? {},
      versions: c.docs[d.doc],
      aligned: c.aligned[d.doc] ?? {},
    },
    c.edits,
    beside,
  );
  return 'no' in got ? got : { ...got, row: c.target.row };
}

/** `editFrom` for all that's saved at once. Throws for one that can't be. */
export function editsFrom(
  c: EntryComparison,
  all: readonly (Difference | Added)[],
): SavedEdit[] {
  const edits = all.map((d) => {
    const got = editFrom(c, d, all);
    if ('no' in got) throw new Error(`${d.heading}: ${got.no}`);
    return got;
  });
  // Changes in one part that an edit had put in are one edit.
  return [...new Map(edits.map((e) => [e.id, e])).values()];
}

const reads = (d: Difference): string =>
  JSON.stringify([d.id, d.under, d.foundry, d.file, d.paths]);

/** Whether all that `now` lists was in the list that was shown, and Foundry is as it was. One that's gone is nothing to write any more. */
export function isAsShown(
  shown: EntryComparison,
  now: EntryComparison,
): boolean {
  const known = new Set(shown.differences.map(reads));
  return (
    now.foundry === shown.foundry &&
    now.differences.every((d) => known.has(reads(d)))
  );
}
