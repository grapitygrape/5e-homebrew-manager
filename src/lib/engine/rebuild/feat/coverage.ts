// Generated copy of 5etools-rebuild src/feat/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/coverage.ts — every property a feat can have, and what we do
 * with it: shown (the FeatView field that carries it) or hidden (and why).
 *
 * scripts/feat-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's feat data has
 * one that's in neither, so a schema update or new data can't add a
 * property we silently drop. "Not displayed" means upstream's feats page
 * doesn't show it either (js/render-feats.js shows the name, category and
 * prerequisites, "Repeatable", the entries with ability increases merged
 * in, and the source).
 */
import type { FeatView } from './view.ts';

export type PropCoverage = { shown: keyof FeatView } | { hidden: string };

const FILTER = "filter and search data; upstream's feats page doesn't show it";
const SHEET =
  "game data for the character sheet, VTTs and filters; upstream's feats page doesn't show it (the entries say it)";
const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const RESOLVER =
  'read by the resolver (src/feat/resolve.ts) to build the records; not displayed';

export const FEAT_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  category: { shown: 'prerequisite' },
  prerequisite: { shown: 'prerequisite' }, // and prerequisiteSummary
  ability: { shown: 'entries' },
  repeatable: { shown: 'repeatableLine' },
  repeatableNote: { shown: 'repeatableLine' },
  repeatableHidden: { shown: 'repeatableLine' },
  additionalSources: { shown: 'sourceNotes' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  alias: { hidden: FILTER },
  traitTags: { hidden: FILTER },
  additionalSpells: { hidden: SHEET },
  languageProficiencies: { hidden: SHEET },
  skillProficiencies: { hidden: SHEET },
  weaponProficiencies: { hidden: SHEET },
  armorProficiencies: { hidden: SHEET },
  toolProficiencies: { hidden: SHEET },
  skillToolLanguageProficiencies: { hidden: SHEET },
  savingThrowProficiencies: { hidden: SHEET },
  itemMasteries: { hidden: SHEET },
  itemMasteriesProgression: { hidden: SHEET },
  optionalfeatureProgression: { hidden: SHEET },
  featProgression: { hidden: SHEET },
  expertise: { hidden: SHEET },
  resist: { hidden: SHEET },
  immune: { hidden: SHEET },
  vulnerable: { hidden: SHEET },
  conditionImmune: { hidden: SHEET },
  senses: { hidden: SHEET },
  bonusSenses: { hidden: SHEET },

  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },

  _copy: { hidden: RESOLVER },
  _versions: {
    hidden:
      'read by the resolver, which makes each version a record of its own (shown in full); not displayed on the parent',
  },

  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
