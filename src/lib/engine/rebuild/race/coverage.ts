// Generated copy of 5etools-rebuild src/race/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/coverage.ts — every property a race or subrace can have, and
 * what we do with it: shown (the RaceView field that carries it) or hidden
 * (and why).
 *
 * scripts/race-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property these lists don't, or the site's data has one
 * that's in neither. "Not displayed" means upstream's races page doesn't
 * show it either (js/render-races.js shows the name, the ability, creature
 * type, size and speed lines, the entries, the NPC note, height and
 * weight, and the source).
 */
import type { RaceView } from './view.ts';

export type PropCoverage = { shown: keyof RaceView } | { hidden: string };

const SHEET =
  "game data for the character sheet, VTTs and filters; upstream's races page doesn't show it (the entries say it)";
const FILTER = "filter and list data; upstream's races page doesn't show it";
const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const RESOLVER = 'read by the resolver (src/race/resolve.ts)';

export const RACE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  ability: { shown: 'attributes' },
  abilityEntry: { shown: 'attributes' },
  creatureTypes: { shown: 'attributes' },
  creatureTypesEntry: { shown: 'attributes' },
  size: { shown: 'attributes' },
  sizeEntry: { shown: 'attributes' },
  speed: { shown: 'attributes' },
  speedEntry: { shown: 'attributes' },
  traitTags: { shown: 'npcNote' }, // "NPC Race"; the rest is filter data
  heightAndWeight: { shown: 'heightWeight' },
  additionalSources: { shown: 'sourceNotes' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },
  _versions: { shown: 'versionOf' },
  _copy: { hidden: RESOLVER },
  lineage: {
    hidden: `${RESOLVER} (legacy lineages' default ability and languages); else filter data`,
  },
  edition: { hidden: `${RESOLVER} (lineages); else ${FILTER}` },
  alias: { hidden: 'search data' },
  legacy: { hidden: FILTER },
  age: { hidden: FILTER },
  creatureTypeTags: { hidden: FILTER },
  soundClip: { hidden: "the page's pronounce button (audio); not built" },
  darkvision: { hidden: SHEET },
  blindsight: { hidden: SHEET },
  feats: { hidden: SHEET },
  languageProficiencies: { hidden: SHEET },
  skillProficiencies: { hidden: SHEET },
  toolProficiencies: { hidden: SHEET },
  skillToolLanguageProficiencies: { hidden: SHEET },
  expertise: { hidden: SHEET },
  weaponProficiencies: { hidden: SHEET },
  armorProficiencies: { hidden: SHEET },
  itemMasteries: { hidden: SHEET },
  itemMasteriesProgression: { hidden: SHEET },
  startingEquipment: { hidden: SHEET },
  additionalSpells: { hidden: SHEET },
  resist: { hidden: SHEET },
  immune: { hidden: SHEET },
  vulnerable: { hidden: SHEET },
  conditionImmune: { hidden: SHEET },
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

/** A subrace's fields are laid over its race's (Renderer.race
 * ._getMergedSubrace), so they show where the race's do. */
export const SUBRACE_PROPS: Record<string, PropCoverage> = {
  ...RACE_PROPS,
  raceName: { hidden: `${RESOLVER}: the race it attaches to` },
  raceSource: { hidden: `${RESOLVER}: the race it attaches to` },
  overwrite: { hidden: `${RESOLVER}: which race fields it replaces` },
};
