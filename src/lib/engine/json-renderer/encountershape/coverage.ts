// Generated copy, edits will be replaced.
/**
 * src/encountershape/coverage.ts — every property of an encounter shape,
 * and what we do with it. scripts/encountershape-coverage.ts checks it
 * against the schema and data/encounterbuilder.json.
 */
export type PropCoverage = { shown: string } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const ENCOUNTERSHAPE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  shapeTemplate: { shown: 'entries' },
  otherSources: SOURCES,
  referenceSources: SOURCES,
  reprintedAs: SOURCES,
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
