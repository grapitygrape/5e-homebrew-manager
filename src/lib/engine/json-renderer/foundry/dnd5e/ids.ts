// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/ids.ts — stable Foundry document ids.
 *
 * INTENT
 *   Foundry ids are 16 letters and digits. Deriving them from what a document
 *   is (its type, source and name) means exporting the same file twice writes
 *   over the same documents instead of adding copies, and anything that links
 *   to them keeps working.
 */

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** FNV-1a over UTF-16 code units, 32-bit, seeded so two passes give independent halves. */
function fnv(text: string, seed: number): number {
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** A 16-character id that is always the same for the same key. */
export function stableId(key: string): string {
  let out = '';
  for (let pass = 0; out.length < 16; pass++) {
    let h = fnv(key, pass * 0x9e3779b9);
    for (let i = 0; i < 5 && out.length < 16; i++) {
      out += ALPHABET[h % ALPHABET.length];
      h = Math.floor(h / ALPHABET.length);
    }
  }
  return out;
}

/** A compendium document's UUID, for links between exported documents. */
export const compendiumUuid = (
  pack: string | undefined,
  id: string,
  documentName = 'Item',
): string => `Compendium.${pack || UNLINKED_PACK}.${documentName}.${id}`;

/** Where a link points when the export wasn't told its compendium. */
export const UNLINKED_PACK = 'world.unlinked';
