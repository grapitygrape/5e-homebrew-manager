// Generated copy of 5etools-rebuild src/background/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/coverage.ts — every property a background can have, and
 * what we do with it: shown (the BackgroundView field that carries it) or
 * hidden (and why).
 *
 * scripts/background-coverage.ts fails when the 5etools-utils schema (site
 * or homebrew) has a property this list doesn't, or the site's data has
 * one that's in neither. "Not displayed" means upstream's backgrounds page
 * doesn't show it either (js/render-backgrounds.js shows the name, the
 * prerequisites, the entries and the source).
 */
import type { BackgroundView } from './view.ts';

export type PropCoverage = { shown: keyof BackgroundView } | { hidden: string };

const SHEET =
  "game data for the character sheet, VTTs and filters; upstream's backgrounds page doesn't show it (the entries say it)";
const FILTER =
  "filter and list data; upstream's backgrounds page doesn't show it";
const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';

export const BACKGROUND_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  prerequisite: { shown: 'prerequisite' }, // and prerequisiteSummary
  additionalSources: { shown: 'sourceNotes' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  edition: { hidden: FILTER },
  fromFeature: { hidden: FILTER },
  ability: { hidden: SHEET },
  feats: { hidden: SHEET },
  skillProficiencies: { hidden: SHEET },
  toolProficiencies: { hidden: SHEET },
  languageProficiencies: { hidden: SHEET },
  skillToolLanguageProficiencies: { hidden: SHEET },
  weaponProficiencies: { hidden: SHEET },
  armorProficiencies: { hidden: SHEET },
  itemMasteries: { hidden: SHEET },
  itemMasteriesProgression: { hidden: SHEET },
  startingEquipment: { hidden: SHEET },
  additionalSpells: { hidden: SHEET },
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
      'read by the resolver (src/background/resolve.ts) to build the records; not displayed',
  },

  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  foundryAdvancement: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
