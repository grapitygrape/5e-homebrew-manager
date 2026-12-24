/**
 * engine/audit/guide-map.ts — the registry of documents in the guides folder.
 *
 * Two kinds. GUIDE_MAP links each *conversion guide* to its site schema
 * definition and runtime entity type. DOC_MAP (below) covers the rest: reference
 * documentation with no entity schema, shown as a separate "Documentation" group.
 *
 * INTENT
 *   One place to declare a guide. Shared by audit (coverage), the schema-property
 *   endpoint, the validator, and the parser's per-type schema lookups. Add a new
 *   guide here and every consumer picks it up. Ported from guide-map.js.
 *
 * FIELDS
 *   schema      schema file under the brew schema root, relative
 *   rootRef     JSON-pointer to the entity definition within that file
 *   entityType  the renderer key understood by translate.ts
 *   arrayProp   the array key this entity lives under in a homebrew file
 *   label       human-friendly singular name
 *   parentGuide optional master guide whose documented props count toward this
 *               guide's coverage (e.g. weapon/tool inherit from item)
 *   related     other definitions the guide documents with their own prop cards
 *               (a companion array, or nested shapes). Their keys aren't stale,
 *               and the audit fails if one stops resolving. Not scored.
 */
import type { ArrayProp } from '../types.ts';

export interface GuideSchemaRef {
  schema: string;
  rootRef: string;
}

export interface GuideMapEntry extends GuideSchemaRef {
  entityType: string;
  arrayProp: ArrayProp;
  label: string;
  parentGuide?: string;
  related?: GuideSchemaRef[];
}

export const GUIDE_MAP: Record<string, GuideMapEntry> = {
  'item-conversion.md': {
    schema: 'items.json',
    rootRef: '#/$defs/item',
    entityType: 'item',
    arrayProp: 'item',
    label: 'Item',
  },
  'weapon-conversion.md': {
    schema: 'items.json',
    rootRef: '#/$defs/item',
    entityType: 'item',
    arrayProp: 'item',
    label: 'Weapon',
    parentGuide: 'item-conversion.md',
  },
  'tool-conversion.md': {
    schema: 'items.json',
    rootRef: '#/$defs/item',
    entityType: 'item',
    arrayProp: 'item',
    label: 'Tool',
    parentGuide: 'item-conversion.md',
  },
  'baseitem-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/properties/baseitem/items',
    entityType: 'item',
    arrayProp: 'baseitem',
    label: 'Base Item',
    parentGuide: 'item-conversion.md',
  },
  'magicvariant-conversion.md': {
    schema: 'magicvariants.json',
    rootRef: '#/properties/magicvariant/items',
    entityType: 'item',
    arrayProp: 'magicvariant',
    label: 'Magic Variant',
    parentGuide: 'item-conversion.md',
  },
  'itemgroup-conversion.md': {
    schema: 'items.json',
    rootRef: '#/properties/itemGroup/items',
    entityType: 'item',
    arrayProp: 'itemGroup',
    label: 'Item Group',
    parentGuide: 'item-conversion.md',
  },
  // The lookups an item refers to by code or name. Each is its own array with
  // its own shape, so none inherits from the item guide.
  'itemproperty-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/$defs/itemPropertyLookup',
    entityType: 'itemProperty',
    arrayProp: 'itemProperty',
    label: 'Item Property',
  },
  'itemtype-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/$defs/itemType',
    entityType: 'itemType',
    arrayProp: 'itemType',
    label: 'Item Type',
  },
  'itemtypeadditionalentries-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/properties/itemTypeAdditionalEntries/items',
    entityType: 'itemTypeAdditionalEntries',
    arrayProp: 'itemTypeAdditionalEntries',
    label: 'Item Type Extra Text',
  },
  'itementry-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/properties/itemEntry/items',
    entityType: 'itemEntry',
    arrayProp: 'itemEntry',
    label: 'Shared Item Text',
  },
  'itemmastery-conversion.md': {
    schema: 'items-base.json',
    rootRef: '#/$defs/itemMastery',
    entityType: 'itemMastery',
    arrayProp: 'itemMastery',
    label: 'Weapon Mastery',
  },
  'monster-conversion.md': {
    schema: 'bestiary/bestiary.json',
    rootRef: '#/properties/monster/items',
    entityType: 'monster',
    arrayProp: 'monster',
    label: 'Monster',
  },
  'legendarygroup-conversion.md': {
    schema: 'bestiary/legendarygroups.json',
    rootRef: '#/properties/legendaryGroup/items',
    entityType: 'legendaryGroup',
    arrayProp: 'legendaryGroup',
    label: 'Legendary Group',
  },
  // `vehicles.json#/$defs/vehicle` is a 6-branch oneOf; the `vehicleCreature` and
  // `vehicleObject` branches inherit the bestiary statblock surface, so the monster
  // guide legitimately documents part of vehicle's properties — same relationship as
  // weapon/tool → item. See the branch-aware coverage report (auditGuideBranched).
  'vehicle-conversion.md': {
    schema: 'vehicles.json',
    rootRef: '#/properties/vehicle/items',
    entityType: 'vehicle',
    arrayProp: 'vehicle',
    label: 'Vehicle',
    parentGuide: 'monster-conversion.md',
  },
  'vehicleupgrade-conversion.md': {
    schema: 'vehicles.json',
    rootRef: '#/properties/vehicleUpgrade/items',
    entityType: 'vehicleUpgrade',
    arrayProp: 'vehicleUpgrade',
    label: 'Vehicle Upgrade',
  },
  'trap-conversion.md': {
    schema: 'trapshazards.json',
    rootRef: '#/properties/trap/items',
    entityType: 'trap',
    arrayProp: 'trap',
    label: 'Trap',
  },
  'hazard-conversion.md': {
    schema: 'trapshazards.json',
    rootRef: '#/properties/hazard/items',
    entityType: 'hazard',
    arrayProp: 'hazard',
    label: 'Hazard',
  },
  'deity-conversion.md': {
    schema: 'deities.json',
    rootRef: '#/properties/deity/items',
    entityType: 'deity',
    arrayProp: 'deity',
    label: 'Deity',
  },
  'charoption-conversion.md': {
    schema: 'charcreationoptions.json',
    rootRef: '#/properties/charoption/items',
    entityType: 'charoption',
    arrayProp: 'charoption',
    label: 'Character Creation Option',
  },
  'charoptionfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'charoptionFluff',
    arrayProp: 'charoptionFluff',
    label: 'Character Creation Option Fluff',
  },
  'facility-conversion.md': {
    schema: 'bastions.json',
    rootRef: '#/properties/facility/items',
    entityType: 'facility',
    arrayProp: 'facility',
    label: 'Facility',
  },
  'facilityfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'facilityFluff',
    arrayProp: 'facilityFluff',
    label: 'Facility Fluff',
  },
  // `cult` and `boon` share a schema file and a site page but not a shape, so
  // each has its own guide, as trap and hazard do.
  'cult-conversion.md': {
    schema: 'cultsboons.json',
    rootRef: '#/properties/cult/items',
    entityType: 'cult',
    arrayProp: 'cult',
    label: 'Cult',
  },
  'boon-conversion.md': {
    schema: 'cultsboons.json',
    rootRef: '#/properties/boon/items',
    entityType: 'boon',
    arrayProp: 'boon',
    label: 'Boon',
  },
  'object-conversion.md': {
    schema: 'objects.json',
    rootRef: '#/properties/object/items',
    entityType: 'object',
    arrayProp: 'object',
    label: 'Object',
  },
  'objectfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'objectFluff',
    arrayProp: 'objectFluff',
    label: 'Object Fluff',
  },
  'language-conversion.md': {
    schema: 'languages.json',
    rootRef: '#/properties/language/items',
    entityType: 'language',
    arrayProp: 'language',
    label: 'Language',
  },
  'languagefluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'languageFluff',
    arrayProp: 'languageFluff',
    label: 'Language Fluff',
  },
  'table-conversion.md': {
    schema: 'tables.json',
    rootRef: '#/properties/table/items',
    entityType: 'table',
    arrayProp: 'table',
    label: 'Table',
  },
  'variantrule-conversion.md': {
    schema: 'variantrules.json',
    rootRef: '#/properties/variantrule/items',
    entityType: 'variantrule',
    arrayProp: 'variantrule',
    label: 'Variant Rule',
  },
  'monsterfeatures-conversion.md': {
    schema: 'monsterfeatures.json',
    rootRef: '#/properties/monsterfeatures/items',
    entityType: 'monsterfeatures',
    arrayProp: 'monsterfeatures',
    label: 'Monster Feature',
  },
  // One guide for both creature-builder arrays: they have the same shape.
  'makebrewcreaturetrait-conversion.md': {
    schema: 'makebrew-creature.json',
    rootRef: '#/properties/makebrewCreatureTrait/items',
    entityType: 'makebrewCreatureTrait',
    arrayProp: 'makebrewCreatureTrait',
    label: 'Creature Builder Template',
    related: [
      {
        schema: 'makebrew-creature.json',
        rootRef: '#/properties/makebrewCreatureAction/items',
      },
    ],
  },
  'itemfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'itemFluff',
    arrayProp: 'itemFluff',
    label: 'Item Fluff',
  },
  'monsterfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'monsterFluff',
    arrayProp: 'monsterFluff',
    label: 'Monster Fluff',
  },
  'classfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'classFluff',
    arrayProp: 'classFluff',
    label: 'Class Fluff',
  },
  'subclassfluff-conversion.md': {
    schema: 'class/fluff-class.json',
    rootRef: '#/$defs/subclassFluffArray/items',
    entityType: 'subclassFluff',
    arrayProp: 'subclassFluff',
    label: 'Subclass Fluff',
  },
  'featfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'featFluff',
    arrayProp: 'featFluff',
    label: 'Feat Fluff',
  },
  'spellfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'spellFluff',
    arrayProp: 'spellFluff',
    label: 'Spell Fluff',
  },
  'backgroundfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'backgroundFluff',
    arrayProp: 'backgroundFluff',
    label: 'Background Fluff',
  },
  'conditionfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'conditionFluff',
    arrayProp: 'conditionFluff',
    label: 'Condition Fluff',
  },
  'racefluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'raceFluff',
    arrayProp: 'raceFluff',
    label: 'Ancestry Fluff',
  },
  'optionalfeaturefluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'optionalfeatureFluff',
    arrayProp: 'optionalfeatureFluff',
    label: 'Optional Feature Fluff',
  },
  // The one fluff array with its own schema rather than the shared definition.
  'rewardfluff-conversion.md': {
    schema: 'fluff-rewards.json',
    rootRef: '#/properties/rewardFluff/items',
    entityType: 'rewardFluff',
    arrayProp: 'rewardFluff',
    label: 'Reward Fluff',
  },
  'trapfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'trapFluff',
    arrayProp: 'trapFluff',
    label: 'Trap Fluff',
  },
  'hazardfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'hazardFluff',
    arrayProp: 'hazardFluff',
    label: 'Hazard Fluff',
  },
  'vehiclefluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'vehicleFluff',
    arrayProp: 'vehicleFluff',
    label: 'Vehicle Fluff',
  },
  'feat-conversion.md': {
    schema: 'feats.json',
    rootRef: '#/$defs/feat',
    entityType: 'feat',
    arrayProp: 'feat',
    label: 'Feat',
  },
  'spell-conversion.md': {
    schema: 'spells/spells.json',
    rootRef: '#/$defs/spell',
    entityType: 'spell',
    arrayProp: 'spell',
    label: 'Spell',
  },
  'background-conversion.md': {
    schema: 'backgrounds.json',
    rootRef: '#/$defs/background',
    entityType: 'background',
    arrayProp: 'background',
    label: 'Background',
  },
  'ancestry-conversion.md': {
    schema: 'races.json',
    rootRef: '#/$defs/race',
    entityType: 'race',
    arrayProp: 'race',
    label: 'Ancestry',
    // The guide's Subrace section documents the keys a subrace adds.
    related: [{ schema: 'races.json', rootRef: '#/$defs/subrace' }],
  },
  'condition-conversion.md': {
    schema: 'conditionsdiseases.json',
    rootRef: '#/$defs/condition',
    entityType: 'condition',
    arrayProp: 'condition',
    label: 'Condition',
  },
  // Diseases and statuses share the condition card, so they render as one.
  'disease-conversion.md': {
    schema: 'conditionsdiseases.json',
    rootRef: '#/$defs/disease',
    entityType: 'condition',
    arrayProp: 'disease',
    label: 'Disease',
  },
  'status-conversion.md': {
    schema: 'conditionsdiseases.json',
    rootRef: '#/$defs/status',
    entityType: 'condition',
    arrayProp: 'status',
    label: 'Status',
  },
  'diseasefluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'diseaseFluff',
    arrayProp: 'diseaseFluff',
    label: 'Disease Fluff',
  },
  'statusfluff-conversion.md': {
    schema: 'util.json',
    rootRef: '#/$defs/genericFluffArray/items',
    entityType: 'statusFluff',
    arrayProp: 'statusFluff',
    label: 'Status Fluff',
  },
  'skill-conversion.md': {
    schema: 'skills.json',
    rootRef: '#/$defs/skill',
    entityType: 'skill',
    arrayProp: 'skill',
    label: 'Skill',
  },
  'sense-conversion.md': {
    schema: 'senses.json',
    rootRef: '#/$defs/sense',
    entityType: 'sense',
    arrayProp: 'sense',
    label: 'Sense',
  },
  'citation-conversion.md': {
    schema: 'citations.json',
    rootRef: '#/$defs/citation',
    entityType: 'citation',
    arrayProp: 'citation',
    label: 'Citation',
  },
  'encounter-conversion.md': {
    schema: 'encounters.json',
    rootRef: '#/$defs/encounter',
    entityType: 'encounter',
    arrayProp: 'encounter',
    label: 'Encounter Table',
    related: [
      { schema: 'encounters.json', rootRef: '#/$defs/encounterTable' },
      { schema: 'encounters.json', rootRef: '#/$defs/encounterTableRow' },
    ],
  },
  'name-conversion.md': {
    schema: 'names.json',
    rootRef: '#/$defs/name',
    entityType: 'name',
    arrayProp: 'name',
    label: 'Name Table',
    related: [
      { schema: 'names.json', rootRef: '#/$defs/nameTable' },
      { schema: 'names.json', rootRef: '#/$defs/nameTableRow' },
    ],
  },
  'encountershape-conversion.md': {
    schema: 'encounterbuilder.json',
    rootRef: '#/$defs/encounterShape',
    entityType: 'encounterShape',
    arrayProp: 'encounterShape',
    label: 'Encounter Shape',
    related: [
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateItem',
      },
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateGroup',
      },
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateNumericalTermExactFloat',
      },
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateNumericalTermMinMaxFloat',
      },
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateFormulaTermMinMax',
      },
      {
        schema: 'encounterbuilder.json',
        rootRef: '#/$defs/_shapeTemplateNumericalValueFloat',
      },
    ],
  },
  // The spell list's schema is in the root file, not one of its own.
  'spelllist-conversion.md': {
    schema: 'homebrew.json',
    rootRef: '#/$defs/_spellListItem',
    entityType: 'spellList',
    arrayProp: 'spellList',
    label: 'Spell List',
    related: [{ schema: 'util.json', rootRef: '#/$defs/spellListSpellRef' }],
  },
  'optionalfeature-conversion.md': {
    schema: 'optionalfeatures.json',
    rootRef: '#/$defs/optionalfeature',
    entityType: 'optionalfeature',
    arrayProp: 'optionalfeature',
    label: 'Optional Feature',
  },
  'action-conversion.md': {
    schema: 'actions.json',
    rootRef: '#/$defs/action',
    entityType: 'action',
    arrayProp: 'action',
    label: 'Action',
  },
  'class-conversion.md': {
    schema: 'class/class.json',
    rootRef: '#/$defs/class',
    entityType: 'class',
    arrayProp: 'class',
    label: 'Class',
  },
  'subclass-conversion.md': {
    schema: 'class/class.json',
    rootRef: '#/$defs/subclass',
    entityType: 'class',
    arrayProp: 'subclass',
    label: 'Subclass',
  },
  'classfeature-conversion.md': {
    schema: 'class/class.json',
    rootRef: '#/$defs/classFeature',
    entityType: 'feat',
    arrayProp: 'classFeature',
    label: 'Class Feature',
  },
  'subclassfeature-conversion.md': {
    schema: 'class/class.json',
    rootRef: '#/$defs/subclassFeature',
    entityType: 'feat',
    arrayProp: 'subclassFeature',
    label: 'Subclass Feature',
  },
  'book-conversion.md': {
    schema: 'books.json',
    rootRef: '#/properties/book/items',
    entityType: 'book',
    arrayProp: 'book',
    label: 'Book',
  },
  'bookdata-conversion.md': {
    schema: 'corpus-shared.json',
    rootRef: '#/$defs/wrappedAdventureBookDataArray/items',
    entityType: 'bookData',
    arrayProp: 'bookData',
    label: 'Book Data',
  },
  'adventure-conversion.md': {
    schema: 'adventures.json',
    rootRef: '#/properties/adventure/items',
    entityType: 'adventure',
    arrayProp: 'adventure',
    label: 'Adventure',
    // An adventure's pages go in `adventureData`, which the guide covers too.
    related: [
      {
        schema: 'corpus-shared.json',
        rootRef: '#/$defs/wrappedAdventureBookDataArray/items',
      },
    ],
  },
  'reward-conversion.md': {
    schema: 'rewards.json',
    rootRef: '#/$defs/reward',
    entityType: 'reward',
    arrayProp: 'reward',
    label: 'Reward',
  },
  'deck-conversion.md': {
    schema: 'decks.json',
    rootRef: '#/$defs/deck',
    entityType: 'deck',
    arrayProp: 'deck',
    label: 'Deck',
    related: [
      { schema: 'decks.json', rootRef: '#/$defs/card' },
      { schema: 'decks.json', rootRef: '#/$defs/_deckSpread' },
      { schema: 'decks.json', rootRef: '#/$defs/_deckSpreadPosition' },
    ],
  },
};

/**
 * DOC_MAP — the other kind of document in the guides folder: reference material
 * that isn't a per-entity conversion guide (no schema, no entity type, so no
 * validator). Listed under "Documentation" in the UI, separate from "Guides".
 *
 * `hidden` keeps a file out of the UI without deleting it (working notes,
 * scratch copies). Files in neither map still appear under Documentation, so a
 * new doc shows up without a code change — register it here only to give it a
 * nicer label or to hide it.
 */
export interface DocMapEntry {
  label: string;
  hidden?: boolean;
}

export const DOC_MAP: Record<string, DocMapEntry> = {
  'item-properties-reference.md': { label: 'Item Properties Reference' },
  'prerequisite-reference.md': { label: 'Prerequisite Reference' },
  'additionalspells-reference.md': { label: 'Additional Spells Reference' },
  'foundry-creature-conversion.md': { label: 'Foundry Creature Conversion' },
  'meta.md': { label: 'Meta', hidden: true },
  'Spec_Copy.md': { label: 'Spec Copy', hidden: true },
};

/** Which section a guides-folder file belongs to; null when it should be hidden. */
export function docGroupFor(file: string): 'guide' | 'doc' | null {
  if (file in GUIDE_MAP) return 'guide';
  return DOC_MAP[file]?.hidden ? null : 'doc';
}

/**
 * Conversion guides with no GUIDE_MAP entry. These never get audited, which is
 * how a schema rename can go stale unnoticed, so the audit fails on any.
 */
export function unmappedGuides(files: Iterable<string>): string[] {
  return [...files]
    .filter(
      (f) =>
        f.endsWith('-conversion.md') && !(f in GUIDE_MAP) && !(f in DOC_MAP),
    )
    .sort();
}

/** arrayProp → guide file (first guide that owns each array key). */
export const ARRAY_PROP_TO_GUIDE: Partial<Record<ArrayProp, string>> = (() => {
  const out: Partial<Record<ArrayProp, string>> = {};
  for (const [guide, v] of Object.entries(GUIDE_MAP))
    if (!(v.arrayProp in out)) out[v.arrayProp] = guide;
  return out;
})();

/**
 * GUIDE_GROUPS — the headings the type lists are browsed under (Schema
 * Reference, Conversion Guides), in the order shown: groups and the guides in
 * each run from the commonly used to the niche.
 *
 * A fluff guide isn't listed: it follows the guide of the type it decorates
 * (see fluffParentGuide). Any other guide left out shows under OTHER_GROUP, and
 * a test fails, so a new guide gets placed here.
 */
export const GUIDE_GROUPS: { label: string; guides: string[] }[] = [
  {
    label: 'Items',
    guides: [
      'item-conversion.md',
      'weapon-conversion.md',
      'tool-conversion.md',
      'baseitem-conversion.md',
      'magicvariant-conversion.md',
      'itemgroup-conversion.md',
      'itemproperty-conversion.md',
      'itemtype-conversion.md',
      'itementry-conversion.md',
      'itemtypeadditionalentries-conversion.md',
      'itemmastery-conversion.md',
    ],
  },
  {
    label: 'Spells',
    guides: ['spell-conversion.md', 'spelllist-conversion.md'],
  },
  {
    label: 'Creatures',
    guides: [
      'monster-conversion.md',
      'legendarygroup-conversion.md',
      'monsterfeatures-conversion.md',
      'makebrewcreaturetrait-conversion.md',
    ],
  },
  {
    label: 'Characters',
    guides: [
      'class-conversion.md',
      'classfeature-conversion.md',
      'subclass-conversion.md',
      'subclassfeature-conversion.md',
      'optionalfeature-conversion.md',
      'ancestry-conversion.md',
      'background-conversion.md',
      'feat-conversion.md',
      'charoption-conversion.md',
      'reward-conversion.md',
      'language-conversion.md',
      'skill-conversion.md',
      'sense-conversion.md',
    ],
  },
  {
    label: 'Rules and reference',
    guides: [
      'action-conversion.md',
      'condition-conversion.md',
      'disease-conversion.md',
      'status-conversion.md',
      'variantrule-conversion.md',
      'table-conversion.md',
      'citation-conversion.md',
      'deity-conversion.md',
      'cult-conversion.md',
      'boon-conversion.md',
    ],
  },
  {
    label: 'World and adventure',
    guides: [
      'object-conversion.md',
      'vehicle-conversion.md',
      'vehicleupgrade-conversion.md',
      'trap-conversion.md',
      'hazard-conversion.md',
      'facility-conversion.md',
      'deck-conversion.md',
      'encounter-conversion.md',
      'name-conversion.md',
      'encountershape-conversion.md',
      'book-conversion.md',
      'bookdata-conversion.md',
      'adventure-conversion.md',
    ],
  },
];

/** Where anything with no group goes, so it still shows. */
export const OTHER_GROUP = 'Other';

/** The guide of the type a fluff guide decorates (`itemFluff` → the item guide). */
export function fluffParentGuide(file: string): string | undefined {
  const prop = GUIDE_MAP[file]?.arrayProp;
  return prop?.endsWith('Fluff')
    ? ARRAY_PROP_TO_GUIDE[prop.slice(0, -'Fluff'.length) as ArrayProp]
    : undefined;
}

/** A guide's place in GUIDE_GROUPS: its group, and its order within it. */
function guidePlace(file: string): { group: number; order: number } | null {
  const parent = fluffParentGuide(file);
  const listed = parent ?? file;
  for (const [group, g] of GUIDE_GROUPS.entries()) {
    const order = g.guides.indexOf(listed);
    // A fluff guide sorts straight after its parent.
    if (order >= 0) return { group, order: parent ? order + 0.5 : order };
  }
  return null;
}

/** The heading a guide is listed under; OTHER_GROUP when it has none. */
export function guideGroupFor(file: string): string {
  const place = guidePlace(file);
  return place ? GUIDE_GROUPS[place.group].label : OTHER_GROUP;
}

/**
 * Lay a list out under the GUIDE_GROUPS headings, by each item's guide. Items
 * with the same guide keep the order they came in. Empty groups are left out,
 * so filtering the list first hides them.
 */
export function groupByGuide<T>(
  items: readonly T[],
  guideOf: (item: T) => string | null | undefined,
): { label: string; items: T[] }[] {
  const groups = GUIDE_GROUPS.map((g) => ({
    label: g.label,
    placed: [] as { item: T; order: number }[],
  }));
  const other: T[] = [];
  for (const item of items) {
    const guide = guideOf(item);
    const place = guide ? guidePlace(guide) : null;
    if (place) groups[place.group].placed.push({ item, order: place.order });
    else other.push(item);
  }
  return [
    ...groups.map((g) => ({
      label: g.label,
      items: g.placed.sort((a, b) => a.order - b.order).map((p) => p.item),
    })),
    { label: OTHER_GROUP, items: other },
  ].filter((g) => g.items.length);
}
