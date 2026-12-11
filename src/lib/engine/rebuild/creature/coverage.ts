// Generated copy of 5etools-rebuild src/creature/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/coverage.ts — every property a creature (and a legendary
 * group) can have, and what we do with it: shown (the CreatureView field
 * that carries it) or hidden (and why).
 *
 * scripts/creature-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, so a schema update can't add
 * a property we silently drop. "Not displayed" means upstream's bestiary
 * page doesn't show it either.
 */
import type { CreatureView } from './view.ts';

export type PropCoverage = { shown: keyof CreatureView } | { hidden: string };

const FILTER =
  "filter and search data; upstream's bestiary page doesn't show it";
const RESOLVER =
  'read by the resolver (src/creature/resolve.ts) to build the records; not displayed';
const TOKEN =
  'token art (upstream shows it as an image beside the stat block); not built yet';
const FOUNDRY = 'Foundry export data';
const FLUFF = "fluff (upstream's Info tab); not built yet";
const SCALING =
  'summon and CR scaling (upstream rescales the stat block on request); not built yet';

export const CREATURE_PROPS: Record<string, PropCoverage> = {
  // Header
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  size: { shown: 'sizeTypeAlignment' },
  sizeNote: { shown: 'sizeTypeAlignment' },
  type: { shown: 'sizeTypeAlignment' },
  level: { shown: 'sizeTypeAlignment' },
  alignment: { shown: 'sizeTypeAlignment' },
  alignmentPrefix: { shown: 'sizeTypeAlignment' },
  ac: { shown: 'head' },
  initiative: { shown: 'head' },
  hp: { shown: 'head' },
  resource: { shown: 'head' },
  speed: { shown: 'head' },
  str: { shown: 'abilities' },
  dex: { shown: 'abilities' },
  con: { shown: 'abilities' },
  int: { shown: 'abilities' },
  wis: { shown: 'abilities' },
  cha: { shown: 'abilities' },
  save: { shown: 'stats' },
  skill: { shown: 'stats' },
  tool: { shown: 'stats' },
  vulnerable: { shown: 'stats' },
  resist: { shown: 'stats' },
  immune: { shown: 'stats' },
  conditionImmune: { shown: 'stats' },
  gear: { shown: 'stats' },
  attachedItems: { shown: 'stats' },
  senses: { shown: 'stats' },
  passive: { shown: 'stats' },
  languages: { shown: 'stats' },
  cr: { shown: 'stats' },
  pbNote: { shown: 'stats' },

  // Sections
  trait: { shown: 'sections' },
  action: { shown: 'sections' },
  actionHeader: { shown: 'sections' },
  actionNote: { shown: 'sections' },
  bonus: { shown: 'sections' },
  bonusHeader: { shown: 'sections' },
  bonusNote: { shown: 'sections' },
  reaction: { shown: 'sections' },
  reactionHeader: { shown: 'sections' },
  reactionNote: { shown: 'sections' },
  legendary: { shown: 'sections' },
  legendaryHeader: { shown: 'sections' },
  legendaryActions: { shown: 'sections' },
  legendaryActionsLair: { shown: 'sections' },
  legendaryGroup: { shown: 'sections' },
  mythic: { shown: 'sections' },
  mythicHeader: { shown: 'sections' },
  spellcasting: { shown: 'sections' },
  isNamedCreature: { shown: 'sections' },
  shortName: { shown: 'sections' },
  variant: { shown: 'variants' },
  dragonCastingColor: { shown: 'variants' },
  footer: { shown: 'footer' },
  summonedBySpell: { shown: 'extras' },
  environment: { shown: 'extras' },
  treasure: { shown: 'extras' },

  // Source footer
  additionalSources: { shown: 'sourceNotes' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  externalSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: {
    hidden: "upstream's bestiary page leaves it out of the source footer",
  },
  basicRules2024: {
    hidden: "upstream's bestiary page leaves it out of the source footer",
  },
  sourceSub: {
    hidden:
      'upstream adds it to the source line; not shown yet (no site creature has one)',
  },

  // Building the records
  _copy: { hidden: RESOLVER },
  _isCopy: { hidden: RESOLVER },
  _versions: { hidden: RESOLVER },

  // Filters and search
  alias: { hidden: FILTER },
  group: { hidden: FILTER },
  dragonAge: { hidden: FILTER },
  familiar: { hidden: FILTER },
  isNpc: { hidden: FILTER },
  isReprinted: { hidden: FILTER },
  legacy: { hidden: FILTER },
  actionTags: { hidden: FILTER },
  traitTags: { hidden: FILTER },
  senseTags: { hidden: FILTER },
  languageTags: { hidden: FILTER },
  spellcastingTags: { hidden: FILTER },
  miscTags: { hidden: FILTER },
  damageTags: { hidden: FILTER },
  damageTagsLegendary: { hidden: FILTER },
  damageTagsSpell: { hidden: FILTER },
  conditionInflict: { hidden: FILTER },
  conditionInflictLegendary: { hidden: FILTER },
  conditionInflictSpell: { hidden: FILTER },
  savingThrowForced: { hidden: FILTER },
  savingThrowForcedLegendary: { hidden: FILTER },
  savingThrowForcedSpell: { hidden: FILTER },

  // Scaling
  summonedByClass: { hidden: SCALING },
  summonedBySpellLevel: { hidden: SCALING },
  summonedScaleByPlayerLevel: { hidden: SCALING },

  // Media
  hasToken: { hidden: TOKEN },
  token: { hidden: TOKEN },
  tokenCredit: { hidden: TOKEN },
  tokenCustom: { hidden: TOKEN },
  tokenHref: { hidden: TOKEN },
  tokenHref3d: { hidden: TOKEN },
  tokenUrl: { hidden: TOKEN },
  altArt: {
    hidden: 'alternative art (an image picker upstream); not built yet',
  },
  soundClip: {
    hidden: "the name's pronunciation (an audio button upstream); not built",
  },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
  foundryAdvice: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryPrototypeToken: { hidden: FOUNDRY },
  foundryTokenScale: { hidden: FOUNDRY },
  foundryTokenSubjectHref: { hidden: FOUNDRY },
  foundryTokenSubjectScale: { hidden: FOUNDRY },
};

/** A legendary group's properties, as the creature's stat block uses them. */
export const LEGENDARY_GROUP_PROPS: Record<string, PropCoverage> = {
  name: { hidden: "matched by the creature's `legendaryGroup`; not displayed" },
  source: { shown: 'sourceNotes' },
  page: { shown: 'sourceNotes' },
  additionalSources: { shown: 'sourceNotes' },
  lairActions: { shown: 'sections' },
  regionalEffects: { shown: 'sections' },
  mythicEncounter: {
    hidden:
      "upstream's legendary group page and fluff show it, not the stat block",
  },
  _copy: { hidden: RESOLVER },
  _versions: { hidden: RESOLVER },
};
