/**
 * lib/spell-list-register.js — which journal pages an export made are spell
 * lists dnd5e should use.
 *
 * The manager's export writes a file's class and subclass spell lists as
 * dnd5e `spells` pages in one "Spell Lists" journal entry, flagged
 * `flags.foundry-homebrew-bridge.exporter: "spell-lists@<n>"`. dnd5e only
 * uses a list it has registered (`dnd5e.registry.spellLists.register(uuid)`,
 * dnd5e 6.1.2), so ../spell-lists.js registers every such page on each
 * client's ready, and again when an export writes one.
 *
 * PURE: no `game`; Vitest runs it directly.
 */

const SCOPE = 'foundry-homebrew-bridge';

/** The index field that tells an export's spell list entry apart. */
export const EXPORTER_FIELD = `flags.${SCOPE}.exporter`;

/** Whether a journal entry (document data or index entry) is an export's spell lists. */
export const isExportedSpellLists = (entry) =>
  /^spell-lists@/.test(String(entry?.flags?.[SCOPE]?.exporter ?? ''));

/**
 * The uuids of an export's spell list pages, to register: each `spells`
 * page of the entry, if the entry is an export's spell lists.
 * @param {{ uuid: string, flags?: object, pages?: { _id: string, type: string }[] }} entry
 * @returns {string[]}
 */
export function spellListPageUuids(entry) {
  if (!isExportedSpellLists(entry) || !entry.uuid) return [];
  return (entry.pages ?? [])
    .filter((p) => p?._id && p.type === 'spells')
    .map((p) => `${entry.uuid}.JournalEntryPage.${p._id}`);
}
