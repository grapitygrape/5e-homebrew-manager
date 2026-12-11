// Generated copy of 5etools-rebuild src/class/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/coverage.ts — every property a class, subclass, class feature
 * or subclass feature can have, and what we do with it: shown (the view
 * field that carries it) or hidden (and why).
 *
 * scripts/class-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property these lists don't, and when the site's class
 * data has one that's in neither the schema nor the `*_EXTRAS` lists. "Not
 * displayed" means upstream's class page doesn't show it either.
 */
import type { ClassView, SubclassView } from './view.ts';

export type PropCoverage<V> = { shown: keyof V } | { hidden: string };

const RESOLVER =
  'read by the resolver (src/class/resolve.ts) to build the records; not displayed';
const SPELLS =
  "spell progression for the character sheet and filters; upstream's class page shows only the class table";
const FILTER = "filter and search data; upstream's class page doesn't show it";
const FLUFF = "fluff (upstream's Info view, off by default); not built yet";
const FOUNDRY = 'Foundry export data';
const VTT =
  'game data for VTTs and the character sheet; the feature text says it';
const FEATURE_ID =
  "the feature's class and subclass, which the resolver files it under; not displayed";

export const CLASS_PROPS: Record<string, PropCoverage<ClassView>> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  alias: { hidden: FILTER },
  edition: { shown: 'facts' },
  isSidekick: { shown: 'facts' },
  classGroup: { shown: 'sidebar' },
  hd: { shown: 'sidebar' },
  proficiency: { shown: 'sidebar' },
  startingProficiencies: { shown: 'sidebar' },
  startingEquipment: { shown: 'sidebar' },
  requirements: { shown: 'sidebar' },
  requirementsSpecial: {
    hidden:
      "upstream's class page reads multiclassing.requirementsSpecial, not this; not displayed",
  },
  primaryAbility: { shown: 'sidebar' },
  multiclassing: { shown: 'sidebar' },
  classTableGroups: { shown: 'table' },
  classFeatures: { shown: 'features' },
  subclassTitle: {
    hidden: "the subclass picker's label (upstream's page UI); not displayed",
  },
  casterProgression: { hidden: SPELLS },
  spellcastingAbility: { hidden: SPELLS },
  cantripProgression: { hidden: SPELLS },
  preparedSpells: { hidden: SPELLS },
  preparedSpellsProgression: { hidden: SPELLS },
  preparedSpellsChange: { hidden: SPELLS },
  spellsKnownProgression: { hidden: SPELLS },
  spellsKnownProgressionFixed: { hidden: SPELLS },
  spellsKnownProgressionFixedAllowLowerLevel: { hidden: SPELLS },
  spellsKnownProgressionFixedByLevel: { hidden: SPELLS },
  additionalSpells: { hidden: SPELLS },
  classSpells: { hidden: SPELLS },
  optionalfeatureProgression: {
    hidden: 'character sheet data; the class table shows the counts',
  },
  featProgression: { hidden: 'character sheet data; not displayed' },
  itemMasteries: { hidden: VTT },
  itemMasteriesProgression: { hidden: VTT },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  isReprinted: { hidden: FILTER },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },
  fluff: { hidden: FLUFF },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  _copy: { hidden: RESOLVER },
  foundrySystem: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryAdvancement: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
};

/** In class data but not in every schema checkout (..\5e's newer schema
 * has includeSubclassesFrom and `_versions`). */
export const CLASS_EXTRAS: Record<string, PropCoverage<ClassView>> = {
  _versions: { hidden: RESOLVER },
  isHero: { shown: 'nameSub' },
  reskinOf: { shown: 'nameSub' },
  authors: { shown: 'authors' },
  includeSubclassesFrom: {
    hidden:
      "not read by upstream's class page (subclasses join by className and classSource); not displayed",
  },
};

export const SUBCLASS_PROPS: Record<string, PropCoverage<SubclassView>> = {
  name: { shown: 'name' },
  shortName: { shown: 'shortName' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  className: { shown: 'className' },
  classSource: { shown: 'classSource' },
  alias: { hidden: FILTER },
  edition: { shown: 'facts' },
  subclassFeatures: { shown: 'features' },
  subclassTableGroups: { shown: 'table' },
  casterProgression: { hidden: SPELLS },
  spellcastingAbility: { hidden: SPELLS },
  cantripProgression: { hidden: SPELLS },
  preparedSpells: { hidden: SPELLS },
  preparedSpellsProgression: { hidden: SPELLS },
  preparedSpellsChange: { hidden: SPELLS },
  spellsKnownProgression: { hidden: SPELLS },
  spellsKnownProgressionFixed: { hidden: SPELLS },
  spellsKnownProgressionFixedAllowLowerLevel: { hidden: SPELLS },
  spellsKnownProgressionFixedByLevel: { hidden: SPELLS },
  additionalSpells: { hidden: SPELLS },
  subclassSpells: { hidden: SPELLS },
  subSubclassSpells: { hidden: SPELLS },
  optionalfeatureProgression: {
    hidden: 'character sheet data; the subclass table shows the counts',
  },
  featProgression: { hidden: 'character sheet data; not displayed' },
  // The page shows these in a note on the subclass's first feature.
  otherSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  isReprinted: { hidden: FILTER },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },
  fluff: { hidden: FLUFF },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  _copy: { hidden: RESOLVER },
  foundrySystem: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryAdvancement: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
};

/** In ..\5e's newer schema only. */
export const SUBCLASS_EXTRAS: Record<string, PropCoverage<SubclassView>> = {
  _versions: { hidden: RESOLVER },
};

/** Class and subclass features: both views carry them in `features`. */
export const FEATURE_PROPS: Record<string, PropCoverage<ClassView>> = {
  name: { shown: 'features' },
  source: { shown: 'features' },
  page: { shown: 'features' },
  type: { shown: 'features' },
  entries: { shown: 'features' },
  level: { shown: 'features' },
  header: {
    hidden:
      'how deep the resolver nests the feature (an untitled wrapper per level); not displayed',
  },
  isClassFeatureVariant: { shown: 'features' },
  isGainAtNextFeatureLevel: {
    hidden: 'character sheet data (when the feature is gained); not displayed',
  },
  className: { hidden: FEATURE_ID },
  classSource: { hidden: FEATURE_ID },
  subclassShortName: { hidden: FEATURE_ID },
  subclassSource: { hidden: FEATURE_ID },
  otherSources: { hidden: FILTER },
  referenceSources: { hidden: FILTER },
  consumes: {
    hidden:
      "what the feature uses up, for the character sheet; an optional feature's cost line is added by the resolver",
  },
  srd: { hidden: FILTER },
  srd52: { hidden: FILTER },
  basicRules: { hidden: FILTER },
  basicRules2024: { hidden: FILTER },
  _copy: { hidden: RESOLVER },
  foundrySystem: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  languageProficiencies: { hidden: VTT },
  skillProficiencies: { hidden: VTT },
  weaponProficiencies: { hidden: VTT },
  armorProficiencies: { hidden: VTT },
  toolProficiencies: { hidden: VTT },
  savingThrowProficiencies: { hidden: VTT },
  expertise: { hidden: VTT },
  itemMasteries: { hidden: VTT },
  itemMasteriesProgression: { hidden: VTT },
  resist: { hidden: VTT },
  immune: { hidden: VTT },
  vulnerable: { hidden: VTT },
  conditionImmune: { hidden: VTT },
  resources: { hidden: VTT },
};

export const FEATURE_EXTRAS: Record<string, PropCoverage<ClassView>> = {};
