// Generated copy, edits will be replaced.
/**
 * src/variantrule/coverage.ts — every property a variant rule can have,
 * and what we do with it. scripts/variantrule-coverage.ts checks it against
 * the schema and the site's data. Upstream's page shows the name, the rule
 * type, the entries and the page row.
 */
import type { VariantRuleView } from './view.ts';

export type PropCoverage =
  { shown: keyof VariantRuleView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const VARIANTRULE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  ruleType: { shown: 'entries' },
  type: { shown: 'depth' },
  additionalSources: SOURCES,
  otherSources: SOURCES,
  referenceSources: SOURCES,
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  legacy: { hidden: "the list page's filter; the rule doesn't show it" },
  foundryAdvice: { hidden: 'Foundry import data' },
  foundryImg: { hidden: 'Foundry import data' },
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
