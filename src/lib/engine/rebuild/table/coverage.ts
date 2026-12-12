// Generated copy of 5etools-rebuild src/table/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/coverage.ts — every property a table can have, and what we do
 * with it: shown (the TableView field that carries it) or hidden (and why).
 *
 * scripts/table-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or data/tables.json has one
 * that's in neither. The schema has no `tableGroup` array for the file;
 * groups are generated (data/generated/gendata-tables.json) and render
 * through core's `tableGroup` entry. Upstream's page
 * (RenderTables.getRenderedTable) shows the name, the record rendered as a
 * table entry, a "can be found in"/"is from" note and the source.
 */
import type { TableView } from './view.ts';

export type PropCoverage = { shown: keyof TableView } | { hidden: string };

const ENTRY = 'entry';

export const TABLE_COVERAGE: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  // The table entry itself, rendered by core (src/core/entries.ts).
  type: { shown: ENTRY },
  caption: { shown: ENTRY },
  colLabels: { shown: ENTRY },
  colLabelRows: { shown: ENTRY },
  colStyles: { shown: ENTRY },
  rowLabels: { shown: ENTRY },
  rowStyles: { shown: ENTRY },
  rows: { shown: ENTRY },
  footnotes: { shown: ENTRY },
  intro: { shown: ENTRY },
  outro: { shown: ENTRY },
  style: { shown: ENTRY },
  isStriped: { shown: ENTRY },
  tables: { shown: ENTRY },
  chapter: { shown: 'from' },
  parentEntity: { shown: 'from' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  legacy: { hidden: "a filter on upstream's list; its page doesn't show it" },
  isNameGenerator: {
    hidden: "marks name tables for upstream's generator tools; not shown",
  },
  data: {
    hidden: "extra data for upstream's tools (the DM screen); not shown",
  },
  foundryImg: { hidden: 'Foundry export data' },
};
