/**
 * spell-lists.js — register the spell lists an export wrote, with dnd5e.
 *
 * dnd5e ignores a `spells` journal page until it's registered; it registers
 * its own and a package's `flags.dnd5e.spellLists` at setup. An export's
 * pages are in a world (or module) compendium no manifest names, so on each
 * client's ready this finds every export's "Spell Lists" entry (by its
 * exporter flag, read from the compendium index) and registers its pages,
 * and registers them again when an export writes or rewrites one. Which
 * pages count is lib/spell-list-register.js.
 *
 * Every client, so a player's advancement offers the lists too.
 */

import CONSTANTS from './constants.js';
import { EXPORTER_FIELD, isExportedSpellLists, spellListPageUuids } from './lib/spell-list-register.js';

const registry = () => globalThis.dnd5e?.registry?.spellLists;

function register(uuids) {
  for (const uuid of uuids)
    registry()
      ?.register(uuid)
      ?.catch?.((err) =>
        console.warn(`${CONSTANTS.MODULE_ID} | could not register spell list ${uuid}`, err),
      );
}

/** A JournalEntry document as lib/spell-list-register.js reads it. */
const entryData = (entry) => ({
  uuid: entry.uuid,
  flags: entry.flags,
  pages: (entry.pages?.contents ?? []).map((p) => ({ _id: p.id, type: p.type })),
});

/** Register the pages of every export's spell lists in the world's and modules' compendia. */
export async function registerExportedSpellLists() {
  if (!registry()) return;
  for (const pack of game.packs) {
    if (pack.documentName !== 'JournalEntry' || pack.metadata.packageType === 'system') continue;
    if (!pack.visible) continue;
    try {
      const index = await pack.getIndex({ fields: [EXPORTER_FIELD] });
      for (const e of index.values()) {
        if (!isExportedSpellLists(e)) continue;
        const entry = await pack.getDocument(e._id);
        if (entry) register(spellListPageUuids(entryData(entry)));
      }
    } catch (err) {
      console.warn(`${CONSTANTS.MODULE_ID} | could not read spell lists in ${pack.collection}`, err);
    }
  }
}

/** Register an export's spell lists when an export writes or rewrites them. */
export function watchExportedSpellLists() {
  const onEntry = (entry) => {
    if (registry() && isExportedSpellLists(entry)) register(spellListPageUuids(entryData(entry)));
  };
  Hooks.on('createJournalEntry', onEntry);
  Hooks.on('updateJournalEntry', onEntry);
  Hooks.on('createJournalEntryPage', (page) => {
    if (page.type === 'spells' && isExportedSpellLists(page.parent)) onEntry(page.parent);
  });
}
