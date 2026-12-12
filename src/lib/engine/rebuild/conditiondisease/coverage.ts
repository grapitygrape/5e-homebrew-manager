// Generated copy of 5etools-rebuild src/conditiondisease/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/coverage.ts — every property a condition, disease or
 * status can have, and what we do with it: shown (the ConditionDiseaseView
 * field that carries it) or hidden (and why).
 *
 * scripts/conditiondisease-coverage.ts fails when the 5etools-utils schema
 * (site or homebrew) has a property these lists don't, or the site's data
 * has one that's in neither. "Not displayed" means upstream's page doesn't
 * show it either (js/render-conditionsdiseases.js shows the name, the
 * type, the entries and the source).
 */
import type { ConditionDiseaseView } from './view.ts';

export type PropCoverage =
  { shown: keyof ConditionDiseaseView } | { hidden: string };

const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const SEARCH = "search data; upstream's page doesn't show it";

const COMMON: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  alias: { hidden: SEARCH },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
  color: {
    hidden:
      "homebrew color for the DM Screen (the schema's description); upstream's page doesn't show it",
  },
  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};

export const CONDITION_PROPS: Record<string, PropCoverage> = { ...COMMON };
export const DISEASE_PROPS: Record<string, PropCoverage> = {
  ...COMMON,
  type: { shown: 'type' },
};
export const STATUS_PROPS: Record<string, PropCoverage> = { ...COMMON };
