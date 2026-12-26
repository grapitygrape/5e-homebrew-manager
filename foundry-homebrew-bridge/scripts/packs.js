/**
 * packs.js — find and make the compendia an export writes into.
 *
 * `findExportCompendium` is the one place a pack is looked up for an export:
 * by id (a module's pack), else by the export it belongs to (book source, key
 * and the pack's own name, in its metadata flags; lib/pack-layout.js
 * `findExportPack`).
 *
 * A new compendium keeps its flags in the world's metadata, so dnd5e reads a
 * book's `display` flag on the next load and opens it as a table of
 * contents. The compendium's window is made when it is, so that takes a
 * reload, which the export reports.
 */

import CONSTANTS from './constants.js';
import { freeName } from './lib/write.js';
import { bookPacks, EXPORT_FLAG, exportIdentity, exportPackName, findExportPack } from './lib/pack-layout.js';

const SCOPE = CONSTANTS.MODULE_ID;
const compendiums = () => foundry.documents.collections.CompendiumCollection;

/** The world's compendia, as the lib/ functions read them. */
const packList = () =>
  [...game.packs].map((p) => ({
    id: p.collection,
    name: p.metadata.name,
    packageType: p.metadata.packageType,
    flag: p.metadata.flags?.[SCOPE]?.[EXPORT_FLAG] ?? null,
  }));

/**
 * Find the compendium an export writes into, or null.
 * @param {{ id?: string, source?: string, key?: string }} want
 * @returns {{ pack: CompendiumCollection, by: 'id'|'flag' } | null}
 */
export function findExportCompendium(want) {
  const hit = findExportPack(packList(), want);
  return hit ? { pack: game.packs.get(hit.id), by: hit.by } : null;
}

/** The compendia a book's exports made in this world. */
export const bookCompendiums = (source) =>
  bookPacks(packList(), source).map((p) => game.packs.get(p.id));

/**
 * Make a world compendium for an export, marked as the export's and with
 * the export's flags (a book's `dnd5e.display`).
 * @param {{ label: string, documentName: string, source: string, key: string, flags?: object }} p
 */
export async function createExportCompendium({ label, documentName, source, key, flags }) {
  const me = exportIdentity({ source, key });
  const name = freeName(exportPackName(me), (n) => game.packs.has(`world.${n}`));
  return compendiums().createCompendium({
    label,
    name,
    type: documentName,
    flags: {
      ...(flags ?? {}),
      [SCOPE]: { ...(flags?.[SCOPE] ?? {}), [EXPORT_FLAG]: { ...me, pack: name } },
    },
  });
}

/** Whether an export's flags make its compendium a book, which dnd5e sets up at load. */
export const needsReload = (flags) =>
  (flags?.display ?? flags?.dnd5e?.display) === 'table-of-contents';
