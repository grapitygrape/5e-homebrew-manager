// Generated copy of 5etools-rebuild src/traphazard/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/coverage.ts — every property a trap or hazard can have,
 * and what we do with it: shown (the TrapHazardView field that carries
 * it) or hidden (and why).
 *
 * scripts/traphazard-coverage.ts fails when the 5etools-utils schema (site
 * or homebrew) has a property these lists don't, or the site's data has
 * one that's in neither. Upstream's page (js/render-trapshazards.js)
 * shows the name, the type and rating line, the body and the source.
 */
import type { TrapHazardView } from './view.ts';

export type PropCoverage = { shown: keyof TrapHazardView } | { hidden: string };

const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const SEARCH = "search data; upstream's page doesn't show it";
const FILTER = "a filter on upstream's list; its page doesn't show it";

const COMMON: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  trapHazType: { shown: 'type' },
  rating: { shown: 'type' },
  entries: { shown: 'parts' },
  otherSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  alias: { hidden: SEARCH },
  legacy: { hidden: FILTER },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
};

export const TRAP_COVERAGE: Record<string, PropCoverage> = {
  ...COMMON,
  referenceSources: { shown: 'sourceNotes' },
  trigger: { shown: 'parts' },
  duration: { shown: 'parts' },
  hauntBonus: { shown: 'parts' },
  initiative: { shown: 'parts' },
  initiativeNote: { shown: 'parts' },
  effect: { shown: 'parts' },
  eActive: { shown: 'parts' },
  eDynamic: { shown: 'parts' },
  eConstant: { shown: 'parts' },
  countermeasures: { shown: 'parts' },
  fluff: { hidden: FLUFF },
};

export const HAZARD_COVERAGE: Record<string, PropCoverage> = {
  ...COMMON,
  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
