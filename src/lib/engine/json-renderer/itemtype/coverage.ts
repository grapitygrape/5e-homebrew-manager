// Generated copy, edits will be replaced.
/**
 * src/itemtype/coverage.ts — every property of an item type, a type's
 * extra entries and an item text template, and what we do with it.
 * scripts/itemtype-coverage.ts checks them against the schema and
 * data/items-base.json.
 */
export type PropCoverage = { shown: string } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const ITEMTYPE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  abbreviation: { shown: 'abbreviation' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  entriesTemplate: { shown: 'entries' },
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};

export const ITEMTYPE_ENTRIES_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  appliesTo: { shown: 'appliesTo' },
  entries: { shown: 'entries' },
};

export const ITEMENTRY_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  entriesTemplate: { shown: 'entries' },
};
