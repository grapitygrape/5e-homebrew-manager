// Generated copy, edits will be replaced.
/**
 * src/itemproperty/coverage.ts — every property an item property can have,
 * and what we do with it. scripts/itemproperty-coverage.ts checks it
 * against the schema and the site's data. Upstream's hover shows the name
 * and the entries (or the template's, placeholders filled).
 */
import type { ItemPropertyView } from './view.ts';

export type PropCoverage =
  { shown: keyof ItemPropertyView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const ITEM_PROPERTY_PROPS: Record<string, PropCoverage> = {
  abbreviation: { shown: 'abbreviation' },
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  entriesTemplate: { shown: 'entries' },
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  template: {
    hidden: "how an item's property list names it (src/item/format.ts)",
  },
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
