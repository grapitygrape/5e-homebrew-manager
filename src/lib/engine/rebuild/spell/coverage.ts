// Generated copy of 5etools-rebuild src/spell/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/coverage.ts — every property a spell can have, and what we do
 * with it: shown (the SpellView field that carries it) or hidden (and why).
 *
 * scripts/spell-coverage.ts fails when the 5etools-utils schema or the
 * manager's spell guide has a property this list doesn't, so a schema update
 * can't add a property we silently drop.
 */
import type { SpellView } from './view.ts';

export type PropCoverage = { shown: keyof SpellView } | { hidden: string };

const FILTER = 'filter tags; not displayed upstream either';
const FOUNDRY = 'Foundry export data';
const FLUFF = "fluff (upstream's Info tab); not built yet";

export const SPELL_PROPS: Record<string, PropCoverage> = {
  // Header
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  level: { shown: 'levelSchool' },
  school: { shown: 'levelSchool' },
  subschools: { shown: 'levelSchool' },
  meta: { shown: 'levelSchool' },
  time: { shown: 'castingTime' },
  range: { shown: 'range' },
  components: { shown: 'components' },
  duration: { shown: 'duration' },

  // Body
  entries: { shown: 'entries' },
  entriesHigherLevel: { shown: 'higherLevel' },

  // Who gets it
  classes: { shown: 'sources' },
  races: { shown: 'sources' },
  backgrounds: { shown: 'sources' },
  feats: { shown: 'sources' },
  optionalfeatures: { shown: 'sources' },
  groups: { shown: 'sources' },

  // Source footer
  otherSources: { shown: 'sourceNotes' },
  additionalSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  // Not displayed upstream
  alias: { hidden: 'search aliases; upstream indexes them, never shows them' },
  legacy: { hidden: 'marks a superseded spell for filters; not displayed' },
  scalingLevelDice: {
    hidden: 'cantrip damage scaling for dice rolls; not displayed',
  },
  damageInflict: { hidden: FILTER },
  damageResist: { hidden: FILTER },
  damageImmune: { hidden: FILTER },
  damageVulnerable: { hidden: FILTER },
  conditionInflict: { hidden: FILTER },
  conditionImmune: { hidden: FILTER },
  savingThrow: { hidden: FILTER },
  abilityCheck: { hidden: FILTER },
  spellAttack: { hidden: FILTER },
  areaTags: { hidden: FILTER },
  miscTags: { hidden: FILTER },
  affectsCreatureType: { hidden: FILTER },

  // Fluff
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },

  // Other tools' data
  roll20Spell: { hidden: 'Roll20 export data' },
  foundryImg: { hidden: FOUNDRY },
  foundrySystem: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },

  // Copying
  _copy: {
    hidden:
      'copies another spell; not ported yet, so a copy shows only its own fields',
  },
};
