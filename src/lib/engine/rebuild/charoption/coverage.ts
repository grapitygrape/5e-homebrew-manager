// Generated copy of 5etools-rebuild src/charoption/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/coverage.ts — every property a character creation option
 * can have, and what we do with it: shown (the CharoptionView field that
 * carries it) or hidden (and why).
 *
 * scripts/charoption-coverage.ts fails when the 5etools-utils schema (site
 * or homebrew) has a property this list doesn't, or the site's data has
 * one that's in neither.
 */
import type { CharoptionView } from './view.ts';

export type PropCoverage = { shown: keyof CharoptionView } | { hidden: string };

const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';

export const CHAROPTION_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  prerequisite: { shown: 'prerequisite' },
  // Some types add a note before the entries; all are a list column.
  optionType: { shown: 'parts' },
  entries: { shown: 'parts' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
