// Generated copy of 5etools-rebuild src/reward/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/coverage.ts — every property a reward can have, and what we
 * do with it: shown (the RewardView field that carries it) or hidden (and
 * why).
 *
 * scripts/reward-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (Renderer.reward.getRenderedString)
 * shows the name, the type and rarity, the entries, the facilities "See
 * also" and the source.
 */
import type { RewardView } from './view.ts';

export type PropCoverage = { shown: keyof RewardView } | { hidden: string };

const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const NOT_SHOWN = "upstream's page doesn't show it";

export const REWARD_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  type: { shown: 'type' },
  rarity: { shown: 'type' },
  entries: { shown: 'entries' },
  seeAlsoFacility: { shown: 'seeAlso' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  legacy: { hidden: "a filter on upstream's list; its page doesn't show it" },
  abilityEntry: {
    hidden: `ability score changes, for upstream's tools; ${NOT_SHOWN}`,
  },
  additionalSpells: {
    hidden: `spells granted, for upstream's filters; ${NOT_SHOWN}`,
  },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
