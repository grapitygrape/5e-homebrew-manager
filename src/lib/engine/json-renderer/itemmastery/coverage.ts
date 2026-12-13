// Generated copy, edits will be replaced.
/**
 * src/itemmastery/coverage.ts — every property a itemMastery can have, and what we do
 * with it. scripts/itemmastery-coverage.ts checks it against the schema and the
 * site's data. Upstream's hover shows the name, the prerequisite and the entries.
 */
import type { ItemMasteryView } from './view.ts';

export type PropCoverage =
  { shown: keyof ItemMasteryView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const ITEM_MASTERY_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  prerequisite: { shown: 'prerequisite' },
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
