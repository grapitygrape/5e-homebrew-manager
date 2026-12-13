// Generated copy, edits will be replaced.
/**
 * src/sense/coverage.ts — every property a sense can have, and what we do
 * with it. scripts/sense-coverage.ts checks it against the schema and the
 * site's data. Upstream's hover shows the name and the entries.
 */
import type { SenseView } from './view.ts';

export type PropCoverage = { shown: keyof SenseView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const SENSE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
