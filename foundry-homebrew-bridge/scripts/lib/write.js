/**
 * lib/write.js — the bookkeeping for writing finished documents into a compendium.
 *
 * The manager's exporters build complete Foundry documents (engine/export/);
 * the bridge only puts them in a pack. These are the pure parts: the pack's
 * name from its label, which documents replace ones already there, and a
 * check that a document is one the pack can hold.
 *
 * Pure: no `game`, `ui` or `document`, so Vitest runs it directly.
 */

/** A world compendium's name from its label: "My Book spells" → "my-book-spells". */
export function packSlug(label) {
  return (
    String(label ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export'
  );
}

/** The first name of `base`, `base-2`, `base-3` … that `taken` doesn't have. */
export function freeName(base, taken) {
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

const ID = /^[a-zA-Z0-9]{16}$/;

/**
 * Sort an export into what replaces a document already in the pack and what's new.
 * A document with no usable id is refused: ids are what make a second export
 * overwrite the first instead of adding copies.
 * @param {Set<string>} existing ids already in the pack
 * @param {{ _id?: string, name?: string, type?: string }[]} documents
 * @param {string[]} [types] subtypes the pack's document class allows
 */
export function planWrite(existing, documents, types) {
  const replace = [];
  const create = [];
  const refused = [];
  const seen = new Set();
  for (const doc of documents ?? []) {
    const name = String(doc?.name ?? '?');
    if (!doc || typeof doc !== 'object' || !ID.test(String(doc._id ?? ''))) {
      refused.push({ name, error: 'has no 16-character id' });
    } else if (seen.has(doc._id)) {
      refused.push({
        name,
        error: 'shares its id with another document in this export',
      });
    } else if (types && doc.type && !types.includes(doc.type)) {
      refused.push({
        name,
        error: `is a "${doc.type}", which this world's system doesn't have`,
      });
    } else {
      seen.add(doc._id);
      (existing.has(doc._id) ? replace : create).push(doc);
    }
  }
  return { replace, create, refused };
}
