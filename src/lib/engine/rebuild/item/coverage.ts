// Generated copy of 5etools-rebuild src/item/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/coverage.ts — every property an item can have, and what we do
 * with it: shown (the ItemView field that carries it) or hidden (and why).
 *
 * scripts/item-coverage.ts fails when the 5etools-utils schema (items,
 * base items, item groups, magic variants; site or homebrew) has a property
 * this list doesn't, so a schema update can't add a property we silently
 * drop. "Not displayed" means upstream's item page doesn't show it either.
 */
import type { ItemView } from './view.ts';

export type PropCoverage = { shown: keyof ItemView } | { hidden: string };

const FILTER = "filter and search data; upstream's item page doesn't show it";
const VTT = 'game data for VTTs and the character sheet; the text says it';
const RESOLVER =
  'read by the resolver (src/item/resolve.ts) to build the records; not displayed';
const VARIANT_FLAG =
  'a base item flag generic variants match on (resolver); not displayed';
const FOUNDRY = 'Foundry export data';
const FLUFF = "fluff (upstream's Info tab); not built yet";

export const ITEM_PROPS: Record<string, PropCoverage> = {
  // Header
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  type: { shown: 'typeRarity' },
  typeAlt: { shown: 'typeRarity' },
  wondrous: { shown: 'typeRarity' },
  tattoo: { shown: 'typeRarity' },
  staff: { shown: 'typeRarity' },
  ammo: { shown: 'typeRarity' },
  age: { shown: 'subtype' },
  weaponCategory: { shown: 'subtype' },
  baseItem: { shown: 'typeRarity' },
  firearm: { shown: 'subtype' },
  poison: { shown: 'typeRarity' },
  poisonTypes: { shown: 'typeRarity' },
  rarity: { shown: 'typeRarity' },
  reqAttune: { shown: 'typeRarity' },
  tier: { shown: 'tier' },

  // Value and weight
  value: { shown: 'costWeight' },
  valueMult: { shown: 'costWeight' },
  weight: { shown: 'costWeight' },
  weightMult: { shown: 'costWeight' },
  weightNote: { shown: 'costWeight' },
  currencyConversion: {
    hidden:
      "names a homebrew file's coin table (_meta.currencyConversions); not read, so values print in the standard coins",
  },

  // Damage, properties, mastery
  ac: { shown: 'damage' },
  acSpecial: { shown: 'damage' },
  dexterityMax: { shown: 'damage' },
  dmg1: { shown: 'damage' },
  dmgType: { shown: 'damage' },
  speed: { shown: 'damage' },
  carryingCapacity: { shown: 'damage' },
  vehSpeed: { shown: 'damage' },
  capCargo: { shown: 'damage' },
  capPassenger: { shown: 'damage' },
  crew: { shown: 'damage' },
  crewMin: { shown: 'damage' },
  crewMax: { shown: 'damage' },
  vehAc: { shown: 'damage' },
  vehHp: { shown: 'damage' },
  vehDmgThresh: { shown: 'damage' },
  travelCost: { shown: 'damage' },
  shippingCost: { shown: 'damage' },
  barDimensions: { shown: 'damage' },
  dmg2: { shown: 'properties' },
  range: { shown: 'properties' },
  property: { shown: 'properties' },
  ammoType: { shown: 'properties' },
  mastery: { shown: 'mastery' },

  // Body
  entries: { shown: 'entries' },
  additionalEntries: { shown: 'additionalEntries' },
  items: { shown: 'entries' },
  itemsHidden: { shown: 'entries' },
  stealth: { shown: 'entries' },
  strength: { shown: 'entries' },
  scfType: { shown: 'entries' },
  sentient: { shown: 'entries' },
  lootTables: { shown: 'lootTables' },
  seeAlsoDeck: { shown: 'seeAlso' },
  seeAlsoVehicle: { shown: 'seeAlso' },

  // Source footer
  additionalSources: { shown: 'sourceNotes' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  // Building the records
  _copy: { hidden: RESOLVER },
  hasRefs: { hidden: RESOLVER },
  inherits: {
    hidden:
      "a generic variant's fields for its specific variants; the resolver copies them onto both, and they show as those fields",
  },
  requires: {
    hidden: `${RESOLVER}; the "Base items" list in entries is the result`,
  },
  excludes: {
    hidden: `${RESOLVER}; the "Base items" list in entries is the result`,
  },
  edition: { hidden: RESOLVER },
  detail1: { hidden: `${RESOLVER} ({=detail1} in variant text)` },
  detail2: { hidden: `${RESOLVER} ({=detail2} in variant text)` },
  customProperties: {
    hidden: `${RESOLVER} (variant matching and {{item.customProperties…}} templates)`,
  },
  armor: { hidden: VARIANT_FLAG },
  weapon: { hidden: VARIANT_FLAG },
  axe: { hidden: VARIANT_FLAG },
  sword: { hidden: VARIANT_FLAG },
  mace: { hidden: VARIANT_FLAG },
  spear: { hidden: VARIANT_FLAG },
  hammer: { hidden: VARIANT_FLAG },
  bow: { hidden: VARIANT_FLAG },
  crossbow: { hidden: VARIANT_FLAG },
  club: { hidden: VARIANT_FLAG },
  dagger: { hidden: VARIANT_FLAG },
  net: { hidden: VARIANT_FLAG },
  polearm: { hidden: VARIANT_FLAG },
  lance: { hidden: VARIANT_FLAG },
  rapier: { hidden: VARIANT_FLAG },
  whip: { hidden: VARIANT_FLAG },
  halberd: { hidden: VARIANT_FLAG },
  glaive: { hidden: VARIANT_FLAG },
  arrow: { hidden: VARIANT_FLAG },
  bolt: { hidden: VARIANT_FLAG },
  bulletFirearm: { hidden: VARIANT_FLAG },
  bulletSling: { hidden: VARIANT_FLAG },
  cellEnergy: { hidden: VARIANT_FLAG },
  needleBlowgun: { hidden: VARIANT_FLAG },

  // Not displayed upstream
  noDisplay: {
    hidden:
      'upstream leaves such items off its list; whoever lists items decides (we render them like any other)',
  },
  alias: { hidden: 'search aliases; upstream indexes them, never shows them' },
  group: { hidden: 'list grouping; not displayed' },
  legacy: { hidden: 'marks a superseded item for filters; not displayed' },
  reqAttuneAlt: { hidden: FILTER },
  reqAttuneTags: { hidden: FILTER },
  reqAttuneAltTags: { hidden: FILTER },
  miscTags: { hidden: FILTER },
  valueRarity: { hidden: FILTER },
  curse: { hidden: FILTER },
  grantsLanguage: { hidden: FILTER },
  grantsProficiency: { hidden: FILTER },
  focus: { hidden: FILTER },
  spellScrollLevel: { hidden: FILTER },
  alCertificateId: {
    hidden: 'Adventurers League certificate id; not displayed',
  },
  packContents: {
    hidden: 'what a pack holds, for the item lists; not displayed',
  },
  atomicPackContents: { hidden: 'how lists count a pack; not displayed' },
  quantity: { hidden: 'how many a pack entry counts; not displayed' },
  containerCapacity: { hidden: VTT },
  charges: { hidden: VTT },
  recharge: { hidden: VTT },
  rechargeAmount: { hidden: VTT },
  attachedSpells: { hidden: VTT },
  optionalfeatures: { hidden: VTT },
  classFeatures: { hidden: VTT },
  ability: { hidden: VTT },
  modifySpeed: { hidden: VTT },
  critThreshold: { hidden: VTT },
  light: { hidden: VTT },
  reach: { hidden: VTT },
  reload: { hidden: VTT },
  resist: { hidden: VTT },
  immune: { hidden: VTT },
  vulnerable: { hidden: VTT },
  conditionImmune: { hidden: VTT },
  bonusAc: { hidden: VTT },
  bonusWeapon: { hidden: VTT },
  bonusWeaponAttack: { hidden: VTT },
  bonusWeaponDamage: { hidden: VTT },
  bonusWeaponCritDamage: { hidden: VTT },
  bonusSpellAttack: { hidden: VTT },
  bonusSpellDamage: { hidden: VTT },
  bonusSpellSaveDc: { hidden: VTT },
  bonusSavingThrow: { hidden: VTT },
  bonusSavingThrowConcentration: { hidden: VTT },
  bonusAbilityCheck: { hidden: VTT },
  bonusProficiencyBonus: { hidden: VTT },

  // Fluff
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },

  // Other tools' data
  foundryType: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundrySystem: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};

/** In item data but in neither schema: fields other tools add. The data
 * check (scripts/item-coverage.ts) fails on any other. */
export const ITEM_EXTRAS: Record<string, PropCoverage> = {
  // 5e-homebrew-manager's Item prices module: the DM's price range and the
  // value it replaced (the DM's price is already `value`), on items, base
  // items and magic variants' `inherits`. Off by default, as on ..\5e's
  // item page; toItemView's `priceOverride` shows it.
  hbmPrice: { shown: 'priceNote' },
};
