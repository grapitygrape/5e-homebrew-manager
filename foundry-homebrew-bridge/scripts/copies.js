/**
 * copies.js — find an entry's copies in this world, and read a compendium's
 * documents, for the manager's View and Update.
 *
 *   - `findCopies`: every document with a wanted name and type, in the
 *     compendia and among the world's items and actors, and what each one is
 *     (lib/copies.js). Names come from the lists Foundry has loaded, so a
 *     world with a hundred compendia answers fast; only matches are opened.
 *     A compendium whose matches can't all be opened is named in `unread`.
 *   - `packRead`: documents of one compendium by id, and documents it's handed
 *     in the form Foundry has them (`forms`), so the manager compares like
 *     with like: defaults filled in, the running dnd5e's data model. One it
 *     has and can't read is in `unreadable`, so it isn't taken for gone.
 *
 * Neither writes anything. A locked compendium is read as it is.
 *
 * `forms` AND WHAT IS STORED
 *   Both are `toObject()` of a document built by the compendium's class in
 *   that compendium, so they get the same cleaning, migration and compendium
 *   art. A write does a little more, which `forms` can't show: dnd5e's
 *   `_preCreate`, other modules' hooks and the server's own cleaning
 *   (docs/FOUNDRY-BRIDGE.md). So the manager keeps what was stored too.
 */

import { packSource, WORLD_DIRECTORIES } from './catalog.js';
import { readTogether } from './lib/catalog.js';
import { copyMatches, describeCopy, folderPath } from './lib/copies.js';
import { readDocuments } from './lib/write.js';
import { resolveLinks } from './write.js';

/** Compendia whose matches are opened at once. */
const PACKS_AT_ONCE = 6;

/** `read`'s answer, or null when it throws: one bad document or compendium doesn't cost the rest. */
function attempt(read) {
  try {
    return read();
  } catch {
    return null;
  }
}

/** Those of a document type with a wanted name. A player's character is never one. */
const matching = (entries, documentName, wanted) =>
  copyMatches(
    [...entries].filter((e) => documentName !== 'Actor' || e.type !== 'character'),
    wanted.filter((w) => w.documentName === documentName),
  );

/** The world's own documents of the wanted names. */
function worldCopies(wanted) {
  return Object.values(WORLD_DIRECTORIES).flatMap(({ documentName, label, collection }) =>
    matching(collection() ?? [], documentName, wanted).flatMap((doc) => {
      const copy = attempt(() => {
        const raw = doc.toObject();
        const folder = game.folders.get(raw.folder)?.name;
        return describeCopy(raw, { uuid: doc.uuid, where: { kind: 'world', label, ...(folder && { folder }) } });
      });
      return copy ?? [];
    }),
  );
}

/** The entries of a compendium's loaded list that match; none when it has no list. */
const packMatches = (pack, wanted) =>
  attempt(() => matching(pack.index, pack.documentName, wanted)) ?? [];

async function openCopies({ pack, matches }) {
  const { label, packageType, packageTitle } = packSource(pack);
  const path = attempt(() => folderPath(pack.folder)) ?? [];
  const docs = await pack.getDocuments({ _id__in: matches.map((e) => e._id) });
  return docs.flatMap((doc) => {
    const copy = attempt(() => {
      const raw = doc.toObject();
      const folder = pack.folders.get(raw.folder)?.name;
      const where = { kind: 'compendium', label, ...(path.length && { path }), ...(folder && { folder }), packageType, packageTitle };
      return describeCopy(raw, { uuid: doc.uuid, where });
    });
    return copy ?? [];
  });
}

/**
 * Every document with a wanted name. The setting that keeps compendia out of
 * a check doesn't apply: the question is what's in this world.
 * @param {{ wanted: { name: string, documentName: string, type?: string }[] }} command
 * @returns {Promise<{ copies: Record<string, any>[], unread: string[] }>} `unread`: the labels
 *   of the compendia with a match that couldn't be opened
 */
export async function findCopies({ wanted }) {
  const packs = [...game.packs]
    .map((pack) => ({ pack, matches: packMatches(pack, wanted) }))
    .filter((p) => p.matches.length);
  const opened = await readTogether(packs, PACKS_AT_ONCE, openCopies);
  // A document that isn't valid is given all the same, marked so; one that can't be read or described isn't here.
  const failed = packs.filter(({ matches }, i) => (opened[i]?.length ?? 0) < matches.length);
  return {
    copies: [...worldCopies(wanted), ...opened.flatMap((copies) => copies ?? [])],
    unread: [...new Set(failed.map(({ pack }) => packSource(pack).label))],
  };
}

/**
 * With a world directory as `pack` (`world:Item`, `world:Actor`), the world's own
 * documents.
 * @param {{ pack: string, ids?: string[], documents?: object[] }} command
 * @returns {Promise<{ stored: object[], missing: string[], unreadable: string[], forms: (object|null)[] }>}
 *   `stored` in the order of `ids`; `unreadable`: on the compendium's list, but
 *   Foundry can't read them (lib/write.js `readDocuments`); `forms` one for each of `documents`, null
 *   for one Foundry won't take
 */
export async function readPack({ pack: id, ids = [], documents = [] }) {
  const directory = WORLD_DIRECTORIES[id]?.collection();
  if (directory) {
    const { stored, unreadable } = await readDocuments(ids, {
      index: directory,
      load: async (some) => some.flatMap((i) => directory.get(i) ?? []),
    });
    return {
      stored: ids.flatMap((i) => stored.get(i) ?? []),
      missing: ids.filter((i) => !directory.has(i)),
      unreadable,
      forms: documents.map((doc) => attempt(() => new directory.documentClass(doc).toObject())),
    };
  }
  const pack = game.packs.get(id);
  if (!pack) throw new Error(game.i18n.format('HM-BRIDGE.err-no-pack', { pack: id }));
  // Asked of the server each time, not taken from what this client has open.
  const { stored, unreadable } = await readDocuments(ids, {
    index: await pack.getIndex(),
    load: (some) => pack.getDocuments({ _id__in: some }),
  });
  const cls = pack.documentClass;
  return {
    stored: ids.flatMap((i) => stored.get(i) ?? []),
    missing: ids.filter((i) => !stored.has(i) && !unreadable.includes(i)),
    unreadable,
    // Built, not created: `new` leaves it out of every collection.
    forms: (await resolveLinks(documents)).map((doc) => attempt(() => new cls(doc, { pack: id }).toObject())),
  };
}
