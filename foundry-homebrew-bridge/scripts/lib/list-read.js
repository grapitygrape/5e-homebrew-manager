/**
 * lib/list-read.js — reading a Foundry document back as list entries, for the
 * manager's Import from Foundry. Documents come in the planner's shape
 * (lib/list-send.js `readTargetDocs`), so sending and reading share one
 * reader. PURE; the Foundry calls are in ../list-read.js.
 */

/** dnd5e's physical item types; what an items list holds. */
const PHYSICAL = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack']);

/** The document types each kind of list reads. */
const READS = {
  items: (type) => PHYSICAL.has(type),
  spells: (type) => type === 'spell',
  creatures: (type) => type === 'npc',
  // A table holds text rows and anything the other kinds hold.
  table: (type) => type === 'text' || PHYSICAL.has(type) || type === 'spell' || type === 'npc',
};

/**
 * What in a document can become list entries: items, spells and creatures,
 * never class features, feats or classes. `kind` narrows it to one kind.
 * @template {{ type: string }} D
 * @param {D[]} docs
 * @param {keyof typeof READS} [kind]
 * @returns {D[]}
 */
export function readableDocs(docs, kind) {
  const keep = kind ? READS[kind] : (type) => Object.values(READS).some((reads) => reads(type));
  return docs.filter((doc) => keep(doc.type));
}
