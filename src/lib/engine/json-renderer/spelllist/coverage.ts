// Generated copy, edits will be replaced.
/**
 * src/spelllist/coverage.ts — every property of a spell list, and what we
 * do with it. Homebrew only (the schema's homebrew.json).
 */
export type PropCoverage = { shown: string } | { hidden: string };

export const SPELLLIST_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  spellListType: { shown: 'entries' },
  className: { shown: 'entries' },
  classSource: { shown: 'entries' },
  spells: { shown: 'entries' },
};
