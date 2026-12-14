// Generated copy, edits will be replaced.
/**
 * src/generator/coverage.ts — every property of an encounter or name group,
 * and what we do with it. scripts/generator-coverage.ts checks them against
 * the schema and data/encounters.json, data/names.json.
 */
export type PropCoverage = { shown: string } | { hidden: string };

export const ENCOUNTER_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  tables: { shown: 'entries' },
};

export const NAME_PROPS: Record<string, PropCoverage> = {
  ...ENCOUNTER_PROPS,
  legacy: { hidden: "the list page's filter; the tables don't show it" },
};
