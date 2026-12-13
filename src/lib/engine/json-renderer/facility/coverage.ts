// Generated copy, edits will be replaced.
/**
 * src/facility/coverage.ts — every property a facility can have, and what
 * we do with it: shown (the FacilityView field that carries it) or hidden
 * (and why).
 *
 * scripts/facility-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (js/render-bastions.js) shows the
 * name, the level, the Prerequisite/Space/Hirelings/Orders list, the
 * entries and the source.
 */
import type { FacilityView } from './view.ts';

export type PropCoverage = { shown: keyof FacilityView } | { hidden: string };

const FLUFF =
  "fluff (upstream's Info tab): src/fluff finds it, printed beneath the record when asked";
const SOURCES = { shown: 'sourceNotes' } as const;

export const FACILITY_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  level: { shown: 'level' },
  prerequisite: { shown: 'entries' },
  space: { shown: 'entries' },
  hirelings: { shown: 'entries' },
  orders: { shown: 'entries' },
  entries: { shown: 'entries' },
  facilityType: { shown: 'entries' },
  otherSources: SOURCES,
  referenceSources: SOURCES,
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,

  alias: { hidden: "search names; upstream's page doesn't show them" },
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
};
