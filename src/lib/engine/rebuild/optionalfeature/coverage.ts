// Generated copy of 5etools-rebuild src/optionalfeature/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/coverage.ts — every property an optional feature can
 * have, and what we do with it: shown (the OptionalfeatureView field that
 * carries it) or hidden (and why).
 *
 * scripts/optionalfeature-coverage.ts fails when the 5etools-utils schema (site
 * or homebrew) has a property this list doesn't, or the site's data has
 * one that's in neither. "Not displayed" means upstream's optional
 * features page doesn't show it either (js/render-optionalfeatures.js
 * shows the name, the prerequisites, the cost, the entries, the earlier
 * version and the source; js/optionalfeatures.js the type).
 */
import type { OptionalfeatureView } from './view.ts';

export type PropCoverage =
  { shown: keyof OptionalfeatureView } | { hidden: string };

const SHEET =
  "game data for the character sheet, VTTs and filters; upstream's optional features page doesn't show it (the entries say it)";
const FILTER =
  "filter and list data; upstream's optional features page doesn't show it";
const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';

export const OPTIONALFEATURE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  featureType: { shown: 'type' }, // and featureTypes
  prerequisite: { shown: 'prerequisite' }, // and prerequisiteSummary
  consumes: { shown: 'cost' },
  previousVersion: { shown: 'previouslyPrinted' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  legacy: { hidden: FILTER },
  isClassFeatureVariant: { hidden: FILTER },
  additionalSpells: { hidden: SHEET },
  senses: { hidden: SHEET },
  languageProficiencies: { hidden: SHEET },
  skillProficiencies: { hidden: SHEET },
  weaponProficiencies: { hidden: SHEET },
  armorProficiencies: { hidden: SHEET },
  toolProficiencies: { hidden: SHEET },
  skillToolLanguageProficiencies: { hidden: SHEET },
  itemMasteries: { hidden: SHEET },
  itemMasteriesProgression: { hidden: SHEET },
  optionalfeatureProgression: { hidden: SHEET },
  featProgression: { hidden: SHEET },
  expertise: { hidden: SHEET },
  resist: { hidden: SHEET },
  immune: { hidden: SHEET },
  vulnerable: { hidden: SHEET },
  conditionImmune: { hidden: SHEET },

  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },

  _copy: {
    hidden:
      'read by the resolver (src/optionalfeature/resolve.ts) to build the records; not displayed',
  },

  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
