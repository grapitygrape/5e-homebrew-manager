// Generated copy of 5etools-rebuild src/cultboon/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/coverage.ts — every property a cult or boon can have, and
 * what we do with it: shown (the CultBoonView field that carries it) or
 * hidden (and why).
 *
 * scripts/cultboon-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property these lists don't, or the site's data has one
 * that's in neither.
 */
import type { CultBoonView } from './view.ts';

export type PropCoverage = { shown: keyof CultBoonView } | { hidden: string };

const FOUNDRY = 'Foundry export data';

const COMMON: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'parts' },
  signatureSpells: { shown: 'parts' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },

  type: { hidden: "a column on upstream's list; its page doesn't show it" },
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};

export const CULT_COVERAGE: Record<string, PropCoverage> = {
  ...COMMON,
  goal: { shown: 'parts' },
  cultists: { shown: 'parts' },
  legacy: { hidden: "a filter on upstream's list; its page doesn't show it" },
};

export const BOON_COVERAGE: Record<string, PropCoverage> = {
  ...COMMON,
  abilityEntry: { shown: 'parts' },
};
