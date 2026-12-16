/**
 * write.js — put documents the manager built into a world compendium.
 *
 * The manager's exporters (synced from 5etools-rebuild) turn homebrew into
 * finished Foundry documents. This module doesn't convert anything: it reports
 * what the world supports (`worldInfo`), opens or makes a compendium
 * (`packOpen`), and writes a batch of documents into it (`packWrite`). A
 * document keeps the id the exporter gave it, so exporting again replaces it
 * in place and links to it keep working.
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

import { linkTargets } from './catalog.js';
import {
  createExportCompendium,
  findExportCompendium,
  needsReload,
} from './packs.js';
import {
  findBookFolder,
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
} from './lib/write.js';

const folders = () => foundry.utils.getDocumentClass('Folder');
const SCOPE = 'foundry-homebrew-bridge';

/** The key of a Compendium folder the bridge made (lib/write.js `folderKey`). */
const keyOf = (folder) => folder?.flags?.[SCOPE]?.key;

/**
 * Put a compendium in the Compendium sidebar folder at `path`, making the
 * folders that are missing. A compendium the GM moved elsewhere stays there
 * (lib/write.js `placePack`). The last folder is the book's: sorted by hand
 * so its compendia keep `PACK_ORDER` (each gets its `sort` when it's put
 * there), in the book's `color` when the export sends one (and it has
 * none). A folder the
 * bridge made that the move left empty is removed. The book's folder is
 * found by the book's `source` wherever it is, and moves under a new parent
 * (Settings → parent folder) with its name, colour and contents, unless the
 * GM put it elsewhere (lib/pack-layout.js `moveBookFolder`).
 * @param {CompendiumCollection} pack
 * @param {string[]} path folder names, outermost first
 * @param {boolean} isNew the compendium was just made
 * @param {{ key?: string, color?: string|null, source?: string }} [layout] the export's key, the book folder's colour, and the book's source
 */
async function placeInSidebar(pack, path, isNew, { key: packKey, color, source } = {}) {
  let parent = null;
  let created = 0;
  const bookColor = hexColor(color);
  for (let i = 0; i < path.length; i++) {
    const last = i === path.length - 1;
    const key = folderKey(path.slice(0, i + 1));
    const existing = game.folders
      .filter((f) => f.type === 'Compendium')
      .map((f) => ({
        id: f.id,
        name: f.name,
        folder: f.folder?.id ?? null,
        key: keyOf(f),
        book: f.flags?.[SCOPE]?.book,
      }));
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
      if (Object.keys(marks).length) await f.update(marks);
    } else id = findSidebarFolder(existing, { name: path[i], parent, key });
    if (!id) {
      const made = await folders().create({
        name: path[i],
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
  const current = pack.config?.folder;
  const here = current ? game.folders.get(current) : null;
  const moved = placePack({
    isNew,
    current,
    exists: Boolean(here),
    ours: Boolean(keyOf(here)),
    target: parent,
  });
  const sort = packKey ? packSort(packKey) : undefined;
  if (moved) await pack.configure({ folder: parent, ...(sort && { sort }) });
  // The bridge's folder it left, if nothing else is in it now.
  let removed = false;
  if (moved && here && keyOf(here)) {
    const packsIn = [...game.packs].some((p) => p.config?.folder === here.id);
    const foldersIn = game.folders.some((f) => f.folder?.id === here.id);
    if (!packsIn && !foldersIn) {
      try {
        await here.delete();
        removed = true;
      } catch {
        // Left for the GM.
      }
    }
  }
  const at = game.folders.get(pack.config?.folder ?? '');
  return { path, created, moved, in: at?.name ?? null, ...(removed && { removed: true }) };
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
 * as well as its compendia's.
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
    compendium: await linkTargets({ worldDocuments }),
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
 * `PACK_ORDER` by `key`, the last folder (the book's) coloured `color`.
 * `makesFolders` tells the manager this bridge makes folders, `layout` that
 * it finds packs by export and lays them out (1.16.0).
 * @param {{ label: string, documentName: string, clear?: boolean, folder?: string|string[], id?: string, source?: string, key?: string, flags?: object, color?: string }} command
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
      folder: await placeInSidebar(pack, path, !existed, { key, color, source }),
    }),
  };
}

/**
 * Write a batch of documents into a pack `openPack` returned. A document whose
 * id is already there replaces it; one the world refuses is reported and the
 * rest still land.
 * @param {{ pack: string, documents: object[] }} command
 */
/** Each document's items that name a compendium item, made that item. */
async function resolveLinks(documents) {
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

export async function writePack({
  pack: id,
  documents: exported,
  folders: wanted,
}) {
  const pack = game.packs.get(id);
  if (!pack)
    throw new Error(game.i18n.format('HM-BRIDGE.err-no-pack', { pack: id }));
  if (pack.locked) await pack.configure({ locked: false });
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
  const failed = [...made.failed, ...plan.refused];
  if (plan.replace.length)
    await cls.deleteDocuments(
      plan.replace.map((d) => d._id),
      { pack: id },
    );
  const all = [...plan.replace, ...plan.create];
  let written = 0;
  try {
    written = (await cls.createDocuments(all, { pack: id, keepId: true }))
      .length;
  } catch {
    // One document the world won't take fails the whole batch: write them singly to find it.
    for (const doc of all) {
      try {
        written += (
          await cls.createDocuments([doc], { pack: id, keepId: true })
        ).length;
      } catch (err) {
        failed.push({
          name: String(doc.name ?? '?'),
          error: err?.message ?? String(err),
        });
      }
    }
  }
  return {
    written,
    replaced: plan.replace.length,
    failed,
    folders: { created: made.created, updated: made.updated },
  };
}
