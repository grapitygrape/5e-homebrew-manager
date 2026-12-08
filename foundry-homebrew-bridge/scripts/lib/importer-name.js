/**
 * importer-name.js — show the manager's name for the Foundry importer in this
 * module's messages.
 *
 * The messages call it Neptunium. The manager sends the name its defaults
 * gist gives (a `name` command), and every HM-BRIDGE string is rewritten from
 * its original, so a later name, or Neptunium again, replaces the last one.
 */

export const DEFAULT_NAME = 'Neptunium';
const PREFIX = 'HM-BRIDGE';

/**
 * Rewrite the HM-BRIDGE strings in Foundry's translations, nested
 * (`{ 'HM-BRIDGE': { key } }`) or flat (`'HM-BRIDGE.key'`), in place.
 * @param {Record<string, unknown>} translations `game.i18n.translations`
 * @param {Map<object, Map<string, string>>} originals each string as first seen, kept between calls
 * @param {string} name
 * @returns {number} how many strings mention the importer
 */
export function renameImporter(translations, originals, name) {
  let count = 0;
  const visit = (obj, inScope) => {
    if (!obj || typeof obj !== 'object') return;
    let seen = originals.get(obj);
    if (!seen) originals.set(obj, (seen = new Map()));
    for (const [key, value] of Object.entries(obj)) {
      const scoped = inScope || key === PREFIX || key.startsWith(`${PREFIX}.`);
      if (typeof value === 'object') {
        if (scoped) visit(value, true);
        continue;
      }
      if (!scoped || typeof value !== 'string') continue;
      if (!seen.has(key)) seen.set(key, value);
      const original = seen.get(key);
      if (!original.includes(DEFAULT_NAME)) continue;
      obj[key] = original.replaceAll(DEFAULT_NAME, name);
      count++;
    }
  };
  visit(translations, false);
  return count;
}

/** A plain name only, as the manager checks it, so a bad value can't put markup in a toast. */
export function cleanName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return /^[\p{L}][\p{L}\p{N} '-]{0,39}$/u.test(name) ? name : DEFAULT_NAME;
}
