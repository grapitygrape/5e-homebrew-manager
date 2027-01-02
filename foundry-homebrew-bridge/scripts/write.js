/**
 * write.js — put documents the manager built into a world compendium.
 *
 * The manager's exporters (synced from 5etools-rebuild) turn homebrew into
 * finished Foundry documents. This module doesn't convert anything: it reports
 * what the world supports (`worldInfo`), opens or makes a compendium
 * (`packOpen`), and writes a batch of documents into it (`packWrite`), which
 * can also delete some (module 1.20.0). A document keeps the id the exporter
 * gave it, so exporting again replaces it in place and links to it keep
 * working.
 *
 * Folders: `packOpen` puts the compendium in the Compendium sidebar folder
 * the export asks for (made if missing, found again by a flag after the GM
 * renames it), and `packWrite` makes the export's folders inside the
 * compendium before its documents. Both keep the export's ids, so a second
 * export reuses them.
 *
 * Which documents replace, which are new and which are refused, which folders
 * to make, and whether a compendium moves into its folder, are in
 * lib/write.js, pure and tested.
 *
 * Layout (module 1.16.0): an export's compendia are found by the export
 * they belong to, not their label (packs.js `findExportCompendium`), so new
 * ones get short labels ("Spells"). In the book's sidebar folder (sorted by
 * hand, in the book's colour) they keep a fixed order (lib/pack-layout.js
 * `PACK_ORDER`).
 */

import { linkTargets, WORLD_DIRECTORIES } from './catalog.js';
import {
  bookCompendiums,
  createExportCompendium,
  findExportCompendium,
  needsReload,
} from './packs.js';
import {
  findBookFolder,
  freeFolderName,
  hexColor,
  moveBookFolder,
  packSort,
} from './lib/pack-layout.js';
import {
  dropMissingFolders,
  findSidebarFolder,
  folderKey,
  folderPath,
  linkedItem,
  placePack,
  planFolders,
  planWrite,
  readDocuments,
  removeDocuments,
  updateDocuments,
  writeDocuments,
} from './lib/write.js';

const folders = () => foundry.utils.getDocumentClass('Folder');
const SCOPE = 'foundry-homebrew-bridge';

/** The key of a Compendium folder the bridge made (lib/write.js `folderKey`). */
const keyOf = (folder) => folder?.flags?.[SCOPE]?.key;

/** The Compendium sidebar's folders, as the lib/ functions read them. */
const sidebarFolders = () =>
  game.folders
    .filter((f) => f.type === 'Compendium')
    .map((f) => ({
      id: f.id,
      name: f.name,
      folder: f.folder?.id ?? null,
      key: keyOf(f),
      book: f.flags?.[SCOPE]?.book,
    }));

/**
 * Where a compendium is, for `placePack`, and that folder. Only the book's
 * own folder is `ours`: in any other, one the bridge made for another book
 * included, it's where the GM put it.
 */
function placeOf(pack, source, isNew = false) {
  const current = pack.config?.folder;
  const here = current ? game.folders.get(current) : null;
  const ours = Boolean(here) && findBookFolder(sidebarFolders(), source) === here.id;
  return { at: { isNew, current, exists: Boolean(here), ours }, here };
}

/** Whether an export leaves a compendium where it is, whatever folder it asks for. */
const staysPut = (at) => !placePack({ ...at, target: Symbol('any folder') });

/**
 * The folder the book's compendia are in and an export leaves them in: a
 * name, or several with commas, or '' for the top of the sidebar. Undefined
 * when the book has none here, or any is (or goes) in the book's own folder.
 */
function staysIn(source) {
  const own = findBookFolder(sidebarFolders(), source);
  const inOwn = (folder) => !!folder && (folder.id === own || inOwn(folder.folder));
  const places = bookCompendiums(source).map((pack) => placeOf(pack, source));
  if (!places.length || !places.every((p) => staysPut(p.at) && !inOwn(p.here))) return undefined;
  return [...new Set(places.flatMap((p) => p.here?.name ?? []))].join(', ');
}

/**
 * The book's sidebar folder, as an export would use it: the one it has, or
 * the name a new one gets (`freeFolderName`). `stays` when every compendium
 * the book has here is somewhere else and stays there (`staysIn`).
 * @param {{ source: string, folder: string|string[] }} command
 * @returns {{ name: string, made: boolean, stays?: string }}
 */
export function bookFolder({ source, folder }) {
  const stays = staysIn(source);
  return { ...namedFolder(source, folder), ...(stays !== undefined && { stays }) };
}

function namedFolder(source, folder) {
  const all = sidebarFolders();
  const id = findBookFolder(all, source);
  if (id) return { name: game.folders.get(id).name, made: true };
  const path = folderPath(folder);
  const name = path.at(-1) ?? '';
  let parent = null;
  for (let i = 0; i < path.length - 1; i++) {
    parent = findSidebarFolder(all.filter((f) => !f.book), {
      name: path[i],
      parent,
      key: folderKey(path.slice(0, i + 1)),
    });
    if (!parent) return { name, made: false };
  }
  return { name: freeFolderName(all, { name, parent }), made: false };
}

/** The name a folder takes when it's asked to be called `name` in `parent`, or '' when that's its name already. */
function newName(folder, name, parent) {
  const free = freeFolderName(sidebarFolders(), { name, parent, own: folder.id });
  return free === folder.name ? '' : free;
}

/**
 * Put a compendium in the Compendium sidebar folder at `path`, making the
 * folders that are missing. A compendium the GM moved elsewhere stays there
 * (lib/write.js `placePack`). The last folder is the book's: sorted by hand
 * so its compendia keep `PACK_ORDER` (each gets its `sort` when it's put
 * there), in the book's `color` when the export sends one (and it has
 * none). The book's folder is found by the book's `source` wherever it is,
 * and moves under a new parent (Settings → parent folder) with its name,
 * colour and contents, unless the GM put it elsewhere (lib/pack-layout.js
 * `moveBookFolder`). It is only ever a folder the bridge made: beside one of
 * the same name (an official module's) a new one gets a name of its own
 * (`freeFolderName`).
 * @param {CompendiumCollection} pack
 * @param {string[]} path folder names, outermost first
 * @param {boolean} isNew the compendium was just made
 * @param {{ key?: string, color?: string|null, source?: string, rename?: boolean }} [layout] the export's key, the book folder's colour, the book's source, and whether its folder takes the path's name
 */
async function placeInSidebar(pack, path, isNew, { key: packKey, color, source, rename } = {}) {
  const { at, here } = placeOf(pack, source, isNew);
  // Where the GM put it: it stays, and no folder is made to stand empty. The
  // book's folder still takes a new name, for what else is in it.
  if (staysPut(at)) {
    const own = rename && game.folders.get(findBookFolder(sidebarFolders(), source));
    const name = own && newName(own, path.at(-1), own.folder?.id ?? null);
    if (name) await own.update({ name });
    return { path, created: 0, moved: false, in: here?.name ?? null };
  }
  let parent = null;
  let created = 0;
  const bookColor = hexColor(color);
  for (let i = 0; i < path.length; i++) {
    const last = i === path.length - 1;
    const key = folderKey(path.slice(0, i + 1));
    const existing = sidebarFolders();
    let id = last ? findBookFolder(existing, source) : undefined;
    if (id) {
      // The book's own folder, wherever it is: under the parent asked for now,
      // unless the GM put it somewhere else.
      const f = game.folders.get(id);
      const placedIn = f.flags?.[SCOPE]?.placedIn;
      const current = f.folder?.id ?? null;
      const move = moveBookFolder(
        {
          current,
          placedIn,
          placedInExists: placedIn ? Boolean(game.folders.get(placedIn)) : true,
        },
        parent,
      );
      const marks = {
        ...(move && {
          folder: parent,
          [`flags.${SCOPE}.key`]: key,
          [`flags.${SCOPE}.placedIn`]: parent,
        }),
        ...(bookColor && !f._source?.color && { color: bookColor }),
      };
      const name = rename && newName(f, path[i], move ? parent : current);
      if (name) marks.name = name;
      if (Object.keys(marks).length) await f.update(marks);
    } else if (last) {
      // Only for an export with no source: otherwise it's a parent folder that has the book's name.
      if (!source) id = existing.find((f) => f.key === key && !f.book)?.id;
    } else {
      // Never a book's own folder: it would have to go inside itself.
      id = findSidebarFolder(existing.filter((f) => !f.book), { name: path[i], parent, key });
    }
    if (!id) {
      const made = await folders().create({
        name: last ? freeFolderName(existing, { name: path[i], parent }) : path[i],
        type: 'Compendium',
        folder: parent,
        sorting: last ? 'm' : 'a',
        ...(last && bookColor && { color: bookColor }),
        flags: {
          [SCOPE]: {
            key,
            ...(last && { placedIn: parent, ...(source && { book: source }) }),
          },
        },
      });
      id = made.id;
      created++;
    }
    parent = id;
  }
  const moved = placePack({ ...at, target: parent });
  const sort = packKey ? packSort(packKey) : undefined;
  if (moved) await pack.configure({ folder: parent, ...(sort && { sort }) });
  const now = game.folders.get(pack.config?.folder ?? '');
  return { path, created, moved, in: now?.name ?? null };
}

/**
 * Make or update the export's folders inside a compendium, parents first.
 * @param {CompendiumCollection} pack
 * @param {object[]} wanted the export's folders
 */
async function writeFolders(pack, wanted) {
  const existing = new Map(pack.folders.map((f) => [f.id, f.toObject()]));
  const plan = planFolders(existing, wanted, pack.documentName);
  const failed = plan.refused.map((r) => ({
    name: `Folder "${r.name}"`,
    error: r.error,
  }));
  let created = 0;
  for (const level of plan.create) {
    try {
      created += (
        await folders().createDocuments(level, {
          pack: pack.collection,
          keepId: true,
        })
      ).length;
    } catch (err) {
      for (const f of level)
        failed.push({
          name: `Folder "${f.name}"`,
          error: err?.message ?? String(err),
        });
    }
  }
  let updated = 0;
  if (plan.update.length) {
    try {
      updated = (
        await folders().updateDocuments(plan.update, { pack: pack.collection })
      ).length;
    } catch (err) {
      failed.push({ name: 'Folders', error: err?.message ?? String(err) });
    }
  }
  return { created, updated, failed };
}

/**
 * What an exporter needs to know about this world before it builds
 * documents. `compendium` is what its links can land on (catalog.js
 * `linkTargets`); with `worldDocuments`, the world's own items and actors
 * as well as its compendia's. `replacements` is what the GM uses in place
 * of other content.
 * @param {{ worldDocuments?: boolean }} [command]
 */
export async function worldInfo({ worldDocuments = false } = {}) {
  const statuses = CONFIG.statusEffects ?? [];
  return {
    system: game.system?.id ?? '',
    systemVersion: game.system?.version ?? '',
    foundryVersion: game.version ?? '',
    spellProperties: [...(CONFIG.DND5E?.validProperties?.spell ?? [])],
    statuses: statuses.map((s) => s.id),
    statusIcons: Object.fromEntries(
      statuses.map((s) => [s.id, s.img ?? s.icon]).filter(([, img]) => img),
    ),
    ...(await linkTargets({ worldDocuments })),
  };
}

/**
 * The compendium an export of one type writes into, made if missing.
 *
 * Found by `findExportCompendium` (packs.js): the pack `id` names, else the
 * world compendium marked for this export (`source` and `key`). A new one is
 * labelled `label`, marked for the export and given `flags` (a book's
 * `dnd5e.display`, which dnd5e reads at load: `reload` says so). With
 * `clear`, an existing one is emptied first, folders and all. With `folder`
 * (a name or a path of names), it goes in that Compendium sidebar folder, in
 * `PACK_ORDER` by `key`, the last folder (the book's) coloured `color`;
 * `renameFolder` gives the folder the book already has that name too.
 * `makesFolders` tells the manager this bridge makes folders, `layout` that
 * it finds packs by export and lays them out (1.16.0).
 * @param {{ label: string, documentName: string, clear?: boolean, folder?: string|string[], id?: string, source?: string, key?: string, flags?: object, color?: string, renameFolder?: boolean }} command
 */
export async function openPack({
  label,
  documentName,
  clear = false,
  folder,
  id,
  source,
  key,
  flags,
  color,
  renameFolder = false,
}) {
  if (!id && !(String(source ?? '').trim() && String(key ?? '').trim()))
    throw new Error('An export names its compendium by pack id, or by book source and type key.');
  const found = findExportCompendium({ id, source, key });
  let pack = found?.pack ?? null;
  if (pack && pack.documentName !== documentName) {
    throw new Error(
      game.i18n.format('HM-BRIDGE.err-pack-type', {
        label,
        has: pack.documentName,
        wants: documentName,
      }),
    );
  }
  const existed = Boolean(pack);
  let reload = false;
  if (!pack) {
    pack = await createExportCompendium({
      label,
      documentName,
      source,
      key,
      flags,
    });
    reload = needsReload(flags);
  }
  if (pack.locked) await pack.configure({ locked: false });
  let cleared = 0;
  if (clear && existed) {
    const ids = [...(await pack.getIndex()).keys()];
    if (ids.length)
      await pack.documentClass.deleteDocuments(ids, { pack: pack.collection });
    cleared = ids.length;
    // Its folders too; their contents are already gone.
    const roots = pack.folders.filter((f) => !f.folder).map((f) => f.id);
    if (roots.length)
      await folders().deleteDocuments(roots, {
        pack: pack.collection,
        deleteSubfolders: true,
        deleteContents: true,
      });
  }
  const path = folderPath(folder);
  return {
    pack: pack.collection,
    label: pack.metadata.label,
    existed,
    cleared,
    ...(found && { foundBy: found.by }),
    ...(reload && { reload: true }),
    makesFolders: true,
    layout: true,
    ...(path.length && {
      folder: await placeInSidebar(pack, path, !existed, { key, color, source, rename: renameFolder }),
    }),
  };
}

/** Each document's items that name a compendium item, made that item. */
export async function resolveLinks(documents) {
  const cache = new Map();
  const source = async (uuid) => {
    if (!cache.has(uuid))
      cache.set(
        uuid,
        fromUuid(uuid)
          .then((d) => d?.toObject() ?? null)
          .catch(() => null),
      );
    return cache.get(uuid);
  };
  const out = [];
  for (const doc of documents ?? []) {
    if (!Array.isArray(doc?.items)) {
      out.push(doc);
      continue;
    }
    const items = [];
    for (const item of doc.items) {
      const uuid = item?.flags?.['foundry-homebrew-bridge']?.compendiumSource;
      items.push(uuid ? linkedItem(item, await source(uuid)) : item);
    }
    out.push({ ...doc, items });
  }
  return out;
}

/**
 * Write a batch of documents into a pack `openPack` returned. A document whose
 * id is already there replaces it, unless Foundry can't read the one there;
 * that and one the world refuses are reported and the rest still land. Then the ones `remove` names are deleted; `notRemoved`
 * lists those that couldn't be, `failed` only what was refused. A compendium
 * that was locked is locked again, whatever happens (an export's is unlocked
 * from `openPack` on). With a world directory as `pack` (`world:Item`,
 * `world:Actor`), the world's own documents are updated in place; that makes and
 * deletes none.
 * @param {{ pack: string, documents?: object[], folders?: object[], remove?: string[] }} command
 */
export async function writePack(command) {
  const { pack: id } = command;
  const directory = WORLD_DIRECTORIES[id]?.collection();
  if (directory)
    return { ...(await updateDocuments(directory, command.documents ?? [])), removed: 0, notRemoved: [] };
  const pack = game.packs.get(id);
  if (!pack)
    throw new Error(game.i18n.format('HM-BRIDGE.err-no-pack', { pack: id }));
  if (!pack.locked) return writeInto(pack, command);
  try {
    await pack.configure({ locked: false });
    return await writeInto(pack, command);
  } finally {
    // What was written is still reported when only this fails.
    await pack
      .configure({ locked: true })
      .catch((err) => console.warn(`${SCOPE} | could not lock ${id} again`, err));
  }
}

async function writeInto(pack, { documents: exported, folders: wanted, remove }) {
  const id = pack.collection;
  // The export's folders first, so its documents have somewhere to go.
  const made =
    Array.isArray(wanted) && wanted.length
      ? await writeFolders(pack, wanted)
      : { created: 0, updated: 0, failed: [] };
  // A creature's gear names its compendium item: copy that in.
  const documents = dropMissingFolders(
    await resolveLinks(exported),
    new Set(pack.folders.keys()),
  );
  const cls = pack.documentClass;
  const index = await pack.getIndex();
  const plan = planWrite(new Set(index.keys()), documents, cls.TYPES);
  const result = await writeDocuments(plan, {
    load: async (ids) => [
      ...(await readDocuments(ids, { index, load: (some) => pack.getDocuments({ _id__in: some }) })).stored.values(),
    ],
    remove: (ids) => cls.deleteDocuments(ids, { pack: id }),
    create: async (docs) =>
      (await cls.createDocuments(docs, { pack: id, keepId: true })).map(
        (d) => d.id,
      ),
    problem: (doc) => {
      try {
        new cls(foundry.utils.deepClone(doc), { pack: id });
      } catch (err) {
        return err?.message ?? String(err);
      }
    },
  });
  const removal = await removeDocuments(remove, {
    index: pack.index,
    given: documents,
    remove: (ids) => cls.deleteDocuments(ids, { pack: id }),
  });
  return {
    written: result.written,
    replaced: result.replaced,
    ...removal,
    failed: [...made.failed, ...plan.refused, ...result.failed],
    folders: { created: made.created, updated: made.updated },
  };
}
