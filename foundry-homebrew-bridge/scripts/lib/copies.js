/**
 * lib/copies.js — which documents have an entry's name, and what each one is.
 *
 * For the manager's View card: `copyMatches` picks them by name from the
 * lists Foundry already has loaded, so only they are opened (../copies.js),
 * and `describeCopy` reads off an opened one where it came from. The manager
 * words that.
 *
 * Pure: no `game`, `ui` or `document`, so Vitest runs it directly.
 */

import { normalizeName } from './match.js';
import { neptuniumFlags } from './neptunium.js';
import { bookLabels } from './replacements.js';

const SCOPE = 'foundry-homebrew-bridge';

/** `normalizeName` keeps Latin letters only; a name with none is compared as it is. */
const nameKey = (name) => normalizeName(name) || String(name ?? '').trim();

/**
 * The entries with a wanted name, and its type when one is asked for.
 * @template {{ name?: string, type?: string }} T
 * @param {T[]} entries of one document type
 * @param {{ name: string, type?: string }[]} wanted of the same
 * @returns {T[]}
 */
export function copyMatches(entries, wanted) {
  const asked = wanted.map((w) => ({ key: nameKey(w.name), type: w.type })).filter((w) => w.key);
  return entries.filter((e) => {
    const key = nameKey(e.name);
    return asked.some((w) => w.key === key && (!w.type || w.type === e.type));
  });
}

/**
 * What a document is, for the manager (its `FoundCopy`).
 * @param {Record<string, any>} raw its `toObject()` data
 * @param {{ uuid: string, where: object }} place
 */
export function describeCopy(raw, { uuid, where }) {
  const book = bookLabels(raw).find((l) => l.trim());
  const from = raw._stats?.compendiumSource || raw._stats?.duplicateSource;
  return {
    uuid,
    name: String(raw.name ?? ''),
    type: String(raw.type ?? ''),
    where,
    ...(book && { book }),
    ...(from && { from }),
    ours: Boolean(raw.flags?.[SCOPE]),
    neptunium: Boolean(neptuniumFlags(raw)),
  };
}
