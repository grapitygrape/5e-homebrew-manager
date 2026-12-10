/**
 * lib/roll-table.js — RollTables from table lists, and back. The manager
 * sends each entry with its `range` already worked out (engine/table-range.ts),
 * so this only shapes Foundry's results: `{ type, name, description,
 * documentUuid, weight, range }` (Foundry 14 `TableResult`). PURE; the
 * Foundry calls are in ../list-send.js.
 */

/** A range's size is the result's weight, so Foundry's own draw agrees with the ranges. */
const sizeOf = (range) => range[1] - range[0] + 1;

/**
 * The results for a table list. `links[i]` is the document uuid found or
 * imported for entry i, or null; an entry with none becomes text, by name.
 * @param {({ text: string, range: [number, number] } | { h: string, c?: number, name?: string, range: [number, number] })[]} items
 * @param {(string|null)[]} links
 */
export function tableResults(items, links) {
  return items.map((entry, i) => {
    const range = entry.range;
    const weight = sizeOf(range);
    const uuid = links[i];
    if ('text' in entry) return { type: 'text', name: '', description: entry.text, range, weight };
    if (uuid) return { type: 'document', documentUuid: uuid, name: entry.name ?? entry.h, range, weight };
    return { type: 'text', name: '', description: entry.name ?? entry.h, range, weight };
  });
}

/** Text with its HTML tags taken off. */
const plain = (html) =>
  String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A table's results as raw documents for `readTargetDocs`: a text result is
 * a `text` document, a document result is that document (from `docs`, by
 * uuid), with the result's range and weight either way.
 * @param {{ _id: string, type: string, name?: string, description?: string, documentUuid?: string, range: [number, number], weight: number }[]} results
 * @param {Map<string, object>} docs document data by uuid
 */
export function resultsRaw(results, docs) {
  return results.flatMap((result) => {
    const table = { id: result._id, range: result.range, weight: result.weight };
    if (result.type === 'document') {
      const doc = docs.get(result.documentUuid);
      return doc ? [{ ...doc, ...table, documentUuid: result.documentUuid }] : [];
    }
    return [{ ...table, type: 'text', name: plain(result.description) || result.name || '' }];
  });
}
