/**
 * lib/sources.js — source-book normalization and Foundry book-spelling aliases.
 *
 * PURE. No Foundry globals, no DOM. Shared by both the bridge's replacement
 * matcher (`lib/replacements.js`) and the manager's Foundry report
 * (`src/lib/engine/foundry/report.ts`) so source matching agrees across both.
 */

import { normalizeName } from './match.js';

/**
 * Foundry's own spellings for some 5etools sources, which Neptunium writes to
 * `system.source.book` (plutonium/js/Bundle.js, UtilDocumentSource).
 * @type {Array<[string, string]>}
 */
export const FOUNDRY_BOOK_ALIASES = [
  ['TCE', 'TCoE'],
  ['XPHB', 'PHB 2024'],
  ['XDMG', 'DMG 2024'],
];

/**
 * `PHB 2024` → `phb2024`: case, spaces and punctuation don't matter.
 * @param {string} s
 * @returns {string}
 */
export function sourceKey(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/** @type {Map<string, string>} */
const ALIAS_KEYS = new Map();
for (const [a, b] of FOUNDRY_BOOK_ALIASES) {
  ALIAS_KEYS.set(sourceKey(a), sourceKey(b));
  ALIAS_KEYS.set(sourceKey(b), sourceKey(a));
}

/**
 * The 5etools source for a Foundry book label: `PHB 2024` → `XPHB`. Anything
 * without a known spelling is taken as already the 5etools abbreviation.
 * @param {string} label
 * @returns {string}
 */
export function siteSource(label) {
  const key = sourceKey(label);
  const hit = FOUNDRY_BOOK_ALIASES.find(([, foundry]) => sourceKey(foundry) === key);
  return hit ? hit[0] : String(label ?? '').trim();
}

/**
 * Expand source names to normalized keys plus any known Foundry book alias.
 * @param {Iterable<string>} names
 * @returns {Set<string>}
 */
export function sourceKeys(names) {
  const keys = /** @type {Set<string>} */ (new Set());
  for (const name of names) {
    const key = sourceKey(name);
    if (!key) continue;
    keys.add(key);
    const alias = ALIAS_KEYS.get(key);
    if (alias) keys.add(alias);
  }
  return keys;
}

/**
 * Does a document's source label match a rule's source abbreviation?
 * An empty label or empty target source is unknown and matches leniently.
 *
 * @param {string} label
 * @param {string} source
 * @returns {boolean}
 */
export function sourceLabelMatches(label, source) {
  const have = normalizeName(label);
  const want = normalizeName(source);
  if (!have || !want) return true;

  const wantKeys = sourceKeys([source]);
  const haveKey = sourceKey(label);
  const haveKeys = sourceKeys([label]);
  for (const key of haveKeys) {
    if (wantKeys.has(key)) return true;
  }

  // Multi-word aliases like 'PHB 2024' or 'DMG 2024' name a specific edition;
  // do not split them into tokens where 'phb' / 'dmg' would match 2014 books.
  if (ALIAS_KEYS.has(haveKey)) return false;

  for (const key of sourceKeys(have.split(' '))) {
    if (wantKeys.has(key)) return true;
  }
  return false;
}
