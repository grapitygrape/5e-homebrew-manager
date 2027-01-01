// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/reference.ts — the Foundry documents the exporter writes, field by field.
 *
 * INTENT
 *   The Schema Reference shows a homebrew type's JSON fields on one tab and
 *   the dnd5e document it exports to on the other. This is that second half:
 *   for each document type the exporter writes (items, their advancement and
 *   activities, effects), every field it sets, what it holds, and which site
 *   field it comes from. Examples are the made-up sample records
 *   (reference-samples.ts) run through the real exporter, so they show what
 *   an export writes today.
 *
 * KEEPING IT TRUE
 *   `undocumentedFields` lists the fields of an exported document that the
 *   reference doesn't describe, and the reference test runs it over every
 *   sample export. A writer that adds a field fails that test until the field
 *   is described here.
 *
 * PATHS
 *   Dotted paths from the document (or the advancement, activity…). `<id>`
 *   stands for a document id used as a key, `<level>` for a character level,
 *   `<ability>` for an ability's key; `[]` is each item of an array.
 *
 * REUSE NOTES
 *   - Pure data plus two helpers. It belongs with the writers and moves with
 *     them (the export is to move into the renderer's repo as one of its
 *     outputs); the manager's Reference page only displays it.
 */
import { brewRules, brewSource, exportForFoundry } from './index.ts';
import { SAMPLE_BREW } from './reference-samples.ts';
import { stableId } from './ids.ts';

/** The dnd5e version these shapes were checked against. */
export const DND5E_VERSION = '6.1.2';

export interface FoundryField {
  path: string;
  type: string;
  description: string;
  /** The site field it's read from, when there is one. */
  from?: string;
  /** Its contents are described elsewhere (another type) or are free-form. */
  opaque?: boolean;
}

export type FoundrySchemaGroup =
  'Items' | 'Actors' | 'Documents' | 'Advancement' | 'Activities' | 'Embedded';

export interface FoundrySchemaType {
  /** Unique in this list: "spell", "advancement:ItemGrant", "activity:save". */
  id: string;
  label: string;
  group: FoundrySchemaGroup;
  /** What Foundry calls the document and its type: Item "spell", Advancement "ItemGrant". */
  document: string;
  foundryType: string;
  /** The homebrew JSON types that export to it. */
  brewKeys: string[];
  summary: string;
  /** Paths whose keys are ids or levels, with the placeholder that stands for them. */
  maps?: Record<string, string>;
  fields: FoundryField[];
}

// --- Shared fields -----------------------------------------------------------

const ITEM_COMMON: FoundryField[] = [
  {
    path: '_id',
    type: 'string',
    description:
      '16 letters and digits, the same on every export of the same record, so a second export replaces the first in place.',
  },
  { path: 'name', type: 'string', description: 'The name.', from: 'name' },
  { path: 'type', type: 'string', description: 'The item type.' },
  {
    path: 'img',
    type: 'string',
    description:
      "Art: the file's side data (`foundryImg`, a `foundry*` entry's `img`), else the export's when it has some, else the first picture shown with the item, creature, vehicle or trap (a creature with none: its token), once it is copied into the Foundry data folder (`assets/item-imports`), else dnd5e's default.",
    from: 'foundryImg',
  },
  {
    path: 'system.description.value',
    type: 'html',
    description:
      "The text, as HTML in the official compendia's style: inline tags become text or roll links.",
    from: 'entries',
  },
  {
    path: 'system.description.chat',
    type: 'html',
    description:
      "Empty, but for a spell, feat, option or reward with lore or pictures: its rules alone, so using it doesn't post them to chat.",
    from: 'entries',
  },
  {
    path: 'system.identifier',
    type: 'string',
    description: 'The name as a slug ("brine-lance"), for formulas and links.',
    from: 'name',
  },
  {
    path: 'system.source.book',
    type: 'string',
    description: "The file's source abbreviation.",
    from: '_meta.sources[].abbreviation',
  },
  {
    path: 'system.source.page',
    type: 'string',
    description: 'The page.',
    from: 'page',
  },
  { path: 'system.source.custom', type: 'string', description: 'Empty.' },
  {
    path: 'system.source.rules',
    type: '"2014" | "2024"',
    description:
      "Which rules it's for: the record's `edition`, else the file's.",
    from: 'edition',
  },
  { path: 'system.source.revision', type: 'number', description: 'Always 1.' },
  { path: 'system.source.license', type: 'string', description: 'Empty.' },
  {
    path: 'effects',
    type: 'ActiveEffect[]',
    description: 'Active effects (see Active effect).',
    opaque: true,
  },
  {
    path: 'flags.foundry-homebrew-bridge.source',
    type: 'string',
    description: "The record's source, so an export can be traced back.",
    from: 'source',
  },
  {
    path: 'flags.foundry-homebrew-bridge.name',
    type: 'string',
    description: "The record's name.",
    from: 'name',
  },
  {
    path: 'flags.foundry-homebrew-bridge.exporter',
    type: 'string',
    description: 'Which writer made it and its version ("spell@1").',
  },
];

/** Where a document sits inside its compendium (folders.ts). */
const FOLDER: FoundryField = {
  path: 'folder',
  type: 'string',
  description:
    "The id of its folder inside the compendium, as dnd5e's own compendia sort them: spells by level, creatures by type, a class's features under the class, a species' traits under the species, feats by category. Absent at the compendium's top level.",
  from: 'level, type, className, raceName, category, featureType',
};

/** An item type's fields: the shared ones, unless the type describes one its own way. */
const itemFields = (own: FoundryField[]): FoundryField[] => [
  ...ITEM_COMMON.filter((c) => !own.some((f) => f.path === c.path)),
  ...(own.some((f) => f.path === FOLDER.path) ? [] : [FOLDER]),
  ...own,
];

const ACTIVITIES: FoundryField = {
  path: 'system.activities.<id>',
  type: 'Activity',
  description: 'What it does when used, keyed by id (see Activities).',
  opaque: true,
};

const ADVANCEMENT: FoundryField = {
  path: 'system.advancement.<id>',
  type: 'Advancement',
  description:
    'What it gives a character as it levels, keyed by id (see Advancement).',
  opaque: true,
};

const SPELLCASTING = (owner: string): FoundryField[] => [
  {
    path: 'system.spellcasting.progression',
    type: '"none" | "full" | "half" | "third" | "pact" | "artificer"',
    description:
      'How spell slots grow. A half caster that rounds up is `half` under the 2024 rules and `artificer` under the 2014 rules.',
    from: 'casterProgression',
  },
  {
    path: 'system.spellcasting.ability',
    type: 'string',
    description: 'The spellcasting ability ("wis").',
    from: 'spellcastingAbility',
  },
  {
    path: 'system.spellcasting.preparation.formula',
    type: 'string',
    description: `How many spells can be prepared: \`@scale.${owner}.max-prepared\` from the table, or the site's formula in dnd5e's terms.`,
    from: 'preparedSpellsProgression, preparedSpells',
  },
];

const ADVANCEMENT_COMMON: FoundryField[] = [
  {
    path: '_id',
    type: 'string',
    description: "Stable: from its owner's id, what it's for and its level.",
  },
  { path: 'type', type: 'string', description: 'The advancement type.' },
  {
    path: 'level',
    type: 'number',
    description:
      'The level it applies at (left out where it applies at several).',
  },
  {
    path: 'name',
    type: 'string',
    description: 'Its title on the sheet, or empty for the default.',
  },
  { path: 'hint', type: 'html', description: 'Empty.' },
  { path: 'flags', type: 'object', description: 'Empty.' },
  {
    path: 'classRestriction',
    type: '"primary" | "secondary"',
    description:
      'Only for a new character (`primary`) or only for a multiclass (`secondary`); left out for both.',
  },
];

const ACTIVITY_COMMON: FoundryField[] = [
  {
    path: '_id',
    type: 'string',
    description:
      'Stable: from its owner\'s id and its place. From side data, its `foundryId` padded with "x" to 16, as the import tool pads it.',
  },
  { path: 'type', type: 'string', description: 'The activity type.' },
  { path: 'sort', type: 'number', description: 'Order on the sheet.' },
  {
    path: 'activation.type',
    type: 'string',
    description:
      'How it\'s used: "action", "bonus", "reaction", "minute"…; a creature\'s also "legendary", "special", or "turnStart"/"turnEnd" for what happens on its turn.',
    from: 'time',
  },
  {
    path: 'activation.value',
    type: 'number | null',
    description: 'How many of that unit.',
    from: 'time',
  },
  {
    path: 'activation.condition',
    type: 'string',
    description:
      'What sets it off, in the text\'s words: a creature trait\'s ("A creature that starts its turn within 30 feet of the dragon"), a save that comes later ("At the end of its next turn, …"), a feature\'s trigger.',
    from: 'entries',
  },
  {
    path: 'activation.override',
    type: 'boolean',
    description: "false: the item's own activation applies.",
  },
  {
    path: 'consumption.targets',
    type: 'array',
    description: 'Empty: nothing consumed beyond a spell slot.',
  },
  {
    path: 'consumption.targets[].type',
    type: '"itemUses" | "activityUses" | "attribute"',
    description:
      "What a creature's action spends: its item's uses (a recharge, so many a day), or an attribute (legendary actions, Legendary Resistance). A consumable's activity spends the item itself.",
    from: 'name ({@recharge}, "(3/Day)", "(Costs 2 Actions)"), type',
  },
  {
    path: 'consumption.targets[].target',
    type: 'string',
    description:
      'The attribute: "resources.legact.value" or "resources.legres.value"; empty for item uses.',
  },
  {
    path: 'consumption.targets[].value',
    type: 'string',
    description: 'How much: a legendary action\'s cost, else "1".',
  },
  {
    path: 'consumption.targets[].scaling',
    type: 'object',
    description: 'Empty.',
  },
  {
    path: 'consumption.scaling.allowed',
    type: 'boolean',
    description:
      'Whether it can be used at a higher level (a spell with a higher-level effect).',
    from: 'entriesHigherLevel, scalingLevelDice',
  },
  { path: 'consumption.scaling.max', type: 'string', description: 'Empty.' },
  {
    path: 'consumption.spellSlot',
    type: 'boolean',
    description: 'true for a leveled spell.',
  },
  { path: 'description.chatFlavor', type: 'string', description: 'Empty.' },
  {
    path: 'duration.units',
    type: 'string',
    description:
      '"inst": the item\'s duration applies. For a potion whose text gives something for a time, or a torch, that time\'s unit: "hour".',
    from: 'entries',
  },
  {
    path: 'duration.value',
    type: 'string',
    description:
      'How many of its units what the text gives lasts, or a light burns: "1". Else left out.',
    from: 'entries',
  },
  { path: 'duration.concentration', type: 'boolean', description: 'false.' },
  { path: 'duration.override', type: 'boolean', description: 'false.' },
  {
    path: 'effects',
    type: '{ _id, onSave? }[]',
    description: "The item's effects this activity applies to its targets.",
  },
  {
    path: 'effects[]._id',
    type: 'string',
    description: 'An effect on the item.',
  },
  {
    path: 'effects[].onSave',
    type: 'boolean',
    description: 'Applied even on a successful save.',
  },
  {
    path: 'range.override',
    type: 'boolean',
    description: "false: the item's range applies.",
  },
  {
    path: 'range.units',
    type: 'string',
    description:
      'A character feature\'s: "ft" when its text gives a range ("within 15 feet").',
    from: 'entries',
  },
  {
    path: 'range.value',
    type: 'string',
    description: "A character feature's: the range in its text.",
    from: 'entries',
  },
  {
    path: 'target.prompt',
    type: 'boolean',
    description: 'Prompt to place a template.',
  },
  {
    path: 'target.override',
    type: 'boolean',
    description: "false: the item's target applies.",
  },
  {
    path: 'target.template.contiguous',
    type: 'boolean',
    description: 'false.',
  },
  { path: 'target.template.units', type: 'string', description: '"ft".' },
  {
    path: 'target.template.type',
    type: 'string',
    description:
      'A creature\'s area: "cone", "line", "radius" (an Emanation)… (a spell\'s area is on the spell).',
    from: 'entries ("30-foot Cone")',
  },
  {
    path: 'target.template.size',
    type: 'string',
    description: "The area's size in feet.",
    from: 'entries',
  },
  {
    path: 'target.template.width',
    type: 'string',
    description: "A line's width in feet.",
    from: 'entries',
  },
  {
    path: 'target.template.height',
    type: 'string',
    description:
      'A cylinder\'s height in feet ("10-foot radius, 40-foot high Cylinder").',
    from: 'entries',
  },
  { path: 'target.affects.choice', type: 'boolean', description: 'false.' },
  { path: 'uses.spent', type: 'number', description: '0.' },
  {
    path: 'uses.recovery',
    type: 'array',
    description: "Empty, or when a creature's spell's own uses come back.",
  },
  {
    path: 'uses.max',
    type: 'string',
    description: "A creature's spell cast so many times a day each.",
    from: 'spellcasting.daily ("1e")',
  },
  {
    path: 'uses.recovery[].period',
    type: 'string',
    description: '"day", "sr", "lr" or "recharge".',
  },
  {
    path: 'uses.recovery[].formula',
    type: 'string',
    description: 'A recharge roll.',
  },
  {
    path: 'uses.recovery[].type',
    type: 'string',
    description: '"recoverAll".',
  },
  {
    path: 'visibility.requireIdentification',
    type: 'boolean',
    description:
      "A magic item's own power: true, only once the item is identified (not what is used up, nor what anyone can do with it: a weapon's plain attack).",
  },
  {
    path: 'visibility.requireMagic',
    type: 'boolean',
    description:
      "A magic item's own power: true, only while its magic works: its bearer attuned, where it asks for that, and no antimagic. dnd5e takes a cast activity's for granted.",
  },
];

const DAMAGE_PARTS: FoundryField = {
  path: 'damage.parts',
  type: 'DamagePart[]',
  description: 'The rolls (see Damage part).',
  from: 'entries ({@damage}), damageInflict',
  opaque: true,
};

/** What every physical item has: quantity, weight, price, rarity, properties. */
/** A background's or class's starting equipment, and the gold offered instead. */
const STARTING_EQUIPMENT: FoundryField[] = [
  {
    path: 'system.startingEquipment',
    type: 'array',
    description:
      'What a character starts with, as a flat list of entries that point at their group: a list of choices (a 2014 class) at the top, anything else in one AND group. An item no compendium has, and words ("a lucky charm"), are left out and noted.',
    from: 'startingEquipment',
  },
  {
    path: 'system.startingEquipment[]._id',
    type: 'string',
    description: "Stable: from its owner's id and the entry's place.",
  },
  {
    path: 'system.startingEquipment[].group',
    type: 'string | null',
    description: "The group's id; null for the outer group.",
  },
  {
    path: 'system.startingEquipment[].sort',
    type: 'number',
    description: 'Order, in steps of 100000.',
  },
  {
    path: 'system.startingEquipment[].type',
    type: '"AND" | "OR" | "linked" | "tool" | "weapon" | "armor" | "focus" | "currency"',
    description:
      "A group (all of / one of), a specific item, a category of the player's choice, or coin.",
    from: 'startingEquipment (item, equipmentType, value)',
  },
  {
    path: 'system.startingEquipment[].count',
    type: 'number | null',
    description: 'How many ("arrows (20)" is 20); null for one.',
    from: 'quantity',
  },
  {
    path: 'system.startingEquipment[].key',
    type: 'string',
    description:
      'The item\'s compendium UUID, the category ("game", "sim", "holy") or the coin ("gp"). Left out on a group.',
  },
  {
    path: 'system.startingEquipment[].requiresProficiency',
    type: 'boolean',
    description: 'false.',
  },
  {
    path: 'system.wealth',
    type: 'string',
    description:
      'The gold offered instead of the equipment: gold pieces ("50", a coin-only option) or a class\'s starting gold formula ("5d4 * 10"); empty when there is neither.',
    from: 'startingEquipment (a coin-only option), startingEquipment.goldAlternative',
  },
];

/** What a character feature does: its uses and activities, from its text. */
const FEATURE_USE: FoundryField[] = [
  {
    path: 'system.uses.max',
    type: 'string',
    description:
      'Its uses, from its text: "1" ("once … until you finish a Long Rest"), "@prof" (Proficiency Bonus times), "max(1, @abilities.cha.mod)"; empty when it has none.',
    from: 'entries',
  },
  { path: 'system.uses.spent', type: 'number', description: '0.' },
  {
    path: 'system.uses.recovery',
    type: 'array',
    description: 'What restores them; empty when it has no uses.',
  },
  {
    path: 'system.uses.recovery[].period',
    type: '"lr" | "sr" | "initiative"',
    description: 'A Long Rest, a Short (or Long) Rest, or rolling Initiative.',
    from: 'entries',
  },
  {
    path: 'system.uses.recovery[].type',
    type: 'string',
    description:
      '"recoverAll"; "formula" for a class feature\'s "regain one expended use when you finish a Short Rest".',
  },
  {
    path: 'system.activities',
    type: 'object',
    description:
      'What it does when used, read from its text (a save, damage, healing, or a use) and its spells (a cast activity each); empty when it is passive. What it changes while you have it is an effect.',
    from: 'entries, additionalSpells',
  },
  ACTIVITIES,
];

const ITEM_PHYSICAL: FoundryField[] = [
  {
    path: 'system.quantity',
    type: 'number',
    description: 'How many; a bundle of ammunition counts its pieces.',
    from: 'quantity, packContents[].quantity',
  },
  {
    path: 'system.weight.value',
    type: 'number',
    description: 'Weight; 0 when the record gives none.',
    from: 'weight',
  },
  { path: 'system.weight.units', type: 'string', description: '"lb".' },
  {
    path: 'system.price.value',
    type: 'number',
    description:
      'Price in the largest coin that prices it whole (1500 cp is 15 gp); 0 when the record gives none.',
    from: 'value',
  },
  {
    path: 'system.price.denomination',
    type: '"gp" | "sp" | "cp"',
    description: 'The coin.',
    from: 'value',
  },
  {
    path: 'system.rarity',
    type: 'string',
    description: 'dnd5e\'s rarity key ("veryRare"); empty for mundane items.',
    from: 'rarity',
  },
  {
    path: 'system.properties',
    type: 'string[]',
    description:
      'dnd5e\'s property keys: weapon properties ("fin", "two"), "stealthDisadvantage", "weightlessContents", "foc" (a focus, and every wand and rod), "mgc" (magical).',
    from: 'property, stealth, containerCapacity.weightless, focus, rarity',
  },
];

/** What an item someone carries or wears has: attunement and uses. */
const ITEM_EQUIPPABLE: FoundryField[] = [
  {
    path: 'system.attunement',
    type: '"" | "required" | "optional"',
    description:
      'Whether it needs attuning. Who may attune ("by a wizard") is in the notes; dnd5e doesn\'t check it.',
    from: 'reqAttune',
  },
  {
    path: 'system.uses.max',
    type: 'string',
    description:
      'Charges, or the uses its text gives ("can\'t be used again until the next dawn"); "1" for a consumable; empty otherwise, and when its activities count their own.',
    from: 'charges, entries',
  },
  {
    path: 'system.uses.spent',
    type: 'number',
    description:
      '0; all of them when its text has it lose them each day, as it is given them in use.',
  },
  {
    path: 'system.uses.recovery',
    type: 'array',
    description: "When charges come back; empty when they don't.",
  },
  {
    path: 'system.uses.recovery[].period',
    type: '"dawn" | "dusk" | "day" | "sr" | "lr" | "turnStart" | "initiative"',
    description:
      'At dawn, dusk, midnight, on a short or long rest, at the start of each turn, or on rolling Initiative.',
    from: 'recharge, entries',
  },
  {
    path: 'system.uses.recovery[].type',
    type: '"formula" | "recoverAll" | "loseAll"',
    description: 'Some of them come back, or all; or all are lost.',
    from: 'rechargeAmount, entries',
  },
  {
    path: 'system.uses.recovery[].formula',
    type: 'string',
    description: 'How many come back ("1d6 + 1").',
    from: 'rechargeAmount',
  },
  {
    path: 'flags.dnd5e.riders.activity',
    type: 'string[]',
    description:
      "A generic variant's: its activities that only the item it enchants has. dnd5e hides them on the variant itself.",
    from: 'attachedSpells',
  },
  {
    path: 'flags.dnd5e.riders.effect',
    type: 'string[]',
    description:
      "A generic variant's: its effects that only the item it enchants gives. dnd5e doesn't apply them from the variant itself.",
    from: 'resist, bonusSavingThrow, light, …',
  },
];

const ITEM_BASE: FoundryField = {
  path: 'system.type.baseItem',
  type: 'string',
  description:
    'dnd5e\'s id for the base weapon, armor or tool ("longsword", "halfplate", "thief"), which proficiency goes by. A plain weapon or armor the file makes up, and what is made from it, has one of its own ("gaffHook").',
  from: 'baseItem, name',
};

const ITEM_BONUS: FoundryField = {
  path: 'system.magicalBonus',
  type: 'number | null',
  description:
    'A magic bonus to attack and damage rolls; for a generic variant, the bonus it gives.',
  from: 'bonusWeapon, inherits.bonusWeapon',
};

/** What an actor shrugs off. */
const DAMAGE_TRAITS: FoundryField[] = [
  ...[
    ['di', 'immune', 'Damage immunities'],
    ['dr', 'resist', 'Damage resistances'],
    ['dv', 'vulnerable', 'Damage vulnerabilities'],
  ].flatMap(([k, from, what]) => [
    {
      path: `system.traits.${k}.value`,
      type: 'string[]',
      description: `${what}: damage type keys.`,
      from,
    },
    {
      path: `system.traits.${k}.bypasses`,
      type: 'string[]',
      description:
        'What gets past them: "mgc" (magical), "ada" (adamantine), "sil" (silvered).',
      from: `${from}[].note`,
    },
    {
      path: `system.traits.${k}.custom`,
      type: 'string',
      description: 'Anything that is not a plain type, as printed.',
      from,
    },
  ]),
  {
    path: 'system.traits.ci.value',
    type: 'string[]',
    description: 'Condition immunities.',
    from: 'conditionImmune',
  },
  {
    path: 'system.traits.ci.custom',
    type: 'string',
    description: 'Conditional ones, as printed.',
    from: 'conditionImmune',
  },
];

/** The token a map gets when the actor is dropped on it. */
const TOKEN_FIELDS: FoundryField[] = [
  {
    path: 'prototypeToken.name',
    type: 'string',
    description: 'The name.',
    from: 'name',
  },
  {
    path: 'prototypeToken.texture.src',
    type: 'string',
    description:
      "The token art it names (an address, a picture, or another creature's token on the site), once it is copied into Foundry; without one its portrait, else dnd5e's default.",
    from: 'tokenUrl, token, tokenHref',
  },
  {
    path: 'prototypeToken.width',
    type: 'number',
    description: 'Squares wide, by size.',
    from: 'size',
  },
  {
    path: 'prototypeToken.height',
    type: 'number',
    description: 'Squares high, by size.',
    from: 'size',
  },
];

// --- The types ---------------------------------------------------------------

export const FOUNDRY_SCHEMA: FoundrySchemaType[] = [
  {
    id: 'npc',
    label: 'Creature (NPC)',
    group: 'Actors',
    document: 'Actor',
    foundryType: 'npc',
    brewKeys: ['monster'],
    summary:
      "A creature as an NPC actor, the way dnd5e's monster compendium writes it: its statistics, and its traits and actions as items. Its spells and gear link to the world's compendia, or are copied (decision 38).",
    maps: {
      'system.abilities': '<ability>',
      'system.skills': '<skill>',
      'system.spells': '<slot>',
    },
    fields: [
      ITEM_COMMON[0],
      { path: 'name', type: 'string', description: 'The name.', from: 'name' },
      { path: 'type', type: 'string', description: '"npc".' },
      FOLDER,
      ...ITEM_COMMON.filter(
        (f) =>
          f.path.startsWith('system.source.') ||
          f.path.startsWith('flags.') ||
          f.path === 'system.identifier',
      ),
      {
        path: 'system.abilities.<ability>.value',
        type: 'number',
        description: 'The score.',
        from: 'str, dex, con, int, wis, cha',
      },
      {
        path: 'system.abilities.<ability>.proficient',
        type: '0 | 1',
        description: '1 when the creature has a save bonus for it.',
        from: 'save',
      },
      {
        path: 'system.abilities.<ability>.bonuses.save',
        type: 'string',
        description:
          'What the printed save adds beyond the modifier and proficiency bonus ("+1"), when anything.',
        from: 'save',
      },
      {
        path: 'system.abilities.<ability>.bonuses.check',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.skills.<skill>.value',
        type: '0 | 1 | 2',
        description:
          'Proficient (1) or expertise (2), from how far the printed bonus is above the modifier.',
        from: 'skill',
      },
      {
        path: 'system.skills.<skill>.ability',
        type: 'string',
        description:
          "The skill's own ability. Always written: dnd5e stores a skill without one as Dexterity's.",
      },
      {
        path: 'system.skills.<skill>.bonuses.check',
        type: 'string',
        description: 'What the printed bonus adds beyond that, when anything.',
        from: 'skill',
      },
      {
        path: 'system.skills.<skill>.bonuses.passive',
        type: 'string',
        description:
          'Perception\'s: what the printed Passive Perception differs by from the one the sheet works out ("+2", "@prof").',
        from: 'passive',
      },
      {
        path: 'system.attributes.ac.calc',
        type: '"natural" | "default"',
        description:
          '"natural", with the printed value ("default" when there is none). A "flat" one would take no bonus or cover.',
        from: 'ac',
      },
      {
        path: 'system.attributes.ac.flat',
        type: 'number',
        description:
          'The Armor Class, less the shield among its gear, which dnd5e adds.',
        from: 'ac',
      },
      {
        path: 'system.attributes.hp.value',
        type: 'number',
        description: 'The average Hit Points.',
        from: 'hp.average',
      },
      {
        path: 'system.attributes.hp.max',
        type: 'number',
        description: 'The average Hit Points.',
        from: 'hp.average',
      },
      {
        path: 'system.attributes.hp.formula',
        type: 'string',
        description: 'The Hit Dice ("8d10 + 24").',
        from: 'hp.formula',
      },
      {
        path: 'system.attributes.init.ability',
        type: 'string',
        description: 'Empty (Dexterity).',
      },
      {
        path: 'system.attributes.init.bonus',
        type: 'string',
        description:
          '"@prof" or "@prof * 2" when initiative adds the proficiency bonus.',
        from: 'initiative.proficiency',
      },
      {
        path: 'system.attributes.movement.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.attributes.movement.hover',
        type: 'boolean',
        description: 'Whether it hovers.',
        from: 'speed.canHover, speed.fly.condition',
      },
      ...['walk', 'fly', 'swim', 'climb', 'burrow'].map((m) => ({
        path: `system.attributes.movement.${m}`,
        type: 'string',
        description: `Its ${m} speed in feet.`,
        from: `speed.${m}`,
      })),
      {
        path: 'system.attributes.senses.units',
        type: 'string',
        description: '"ft".',
      },
      ...['darkvision', 'blindsight', 'tremorsense', 'truesight'].map((x) => ({
        path: `system.attributes.senses.ranges.${x}`,
        type: 'number',
        description: `Its ${x} range in feet.`,
        from: 'senses',
      })),
      {
        path: 'system.attributes.senses.special',
        type: 'string',
        description:
          'Any sense line that is more than a range, and a Passive Perception with a comment, as printed.',
        from: 'senses',
      },
      {
        path: 'system.details.alignment',
        type: 'string',
        description: 'In words ("Chaotic Neutral").',
        from: 'alignment',
      },
      {
        path: 'system.details.cr',
        type: 'number | null',
        description:
          'The Challenge Rating as a number (0.25); null when it has none, or only words.',
        from: 'cr',
      },
      {
        path: 'system.details.type.value',
        type: 'string',
        description:
          'The creature type; "custom" when it chooses among several.',
        from: 'type',
      },
      {
        path: 'system.details.type.subtype',
        type: 'string',
        description: 'Its tags, capitalized ("Goblinoid").',
        from: 'type.tags',
      },
      {
        path: 'system.details.type.swarm',
        type: 'string',
        description: "A swarm's member size.",
        from: 'type.swarmSize',
      },
      {
        path: 'system.details.type.custom',
        type: 'string',
        description: 'The choice of types ("Celestial or Fiend").',
        from: 'type.type.choose',
      },
      {
        path: 'system.details.biography.value',
        type: 'html',
        description:
          'A Challenge Rating with words to it ("4 (CR 3 without legendary actions)") as printed, saves and skills that say more than a number ("+5 (+7 in forest)"), its lore, its lair\'s regional effects, then its pictures, copied into Foundry.',
        from: 'cr, save, skill, fluff, monsterFluff, legendaryGroup',
      },
      {
        path: 'system.details.biography.public',
        type: 'html',
        description: 'Empty.',
      },
      {
        path: 'system.traits.size',
        type: 'string',
        description:
          'dnd5e\'s size key ("lg"); the largest when it has a choice.',
        from: 'size',
      },
      ...DAMAGE_TRAITS,
      {
        path: 'system.traits.languages.value',
        type: 'string[]',
        description:
          'Language keys ("common", "aquan"; "standard" and "exotic" for every language).',
        from: 'languages',
      },
      {
        path: 'system.traits.languages.custom',
        type: 'string',
        description:
          'Languages dnd5e has no key for, and what else the line says ("understands Common but can\'t speak").',
        from: 'languages',
      },
      {
        path: 'system.traits.languages.communication',
        type: 'object',
        description: 'Empty without telepathy.',
      },
      {
        path: 'system.traits.languages.communication.telepathy.value',
        type: 'number',
        description: 'Telepathy range.',
        from: 'languages',
      },
      {
        path: 'system.traits.languages.communication.telepathy.units',
        type: '"ft" | "mi"',
        description: 'Its units.',
        from: 'languages',
      },
      {
        path: 'system.resources.legact.max',
        type: 'number',
        description:
          'Legendary actions a round: 3 unless `legendaryActions` says otherwise; 0 without legendary actions.',
        from: 'legendary, legendaryActions',
      },
      {
        path: 'system.resources.legact.spent',
        type: 'number',
        description: '0.',
      },
      ...TOKEN_FIELDS,
      {
        path: 'items',
        type: 'Item[]',
        description:
          'Its traits and actions (see Creature feature and Natural weapon), its spellcasting and the spells it carries copies of (Spell), and its gear (Gear).',
        opaque: true,
      },
      {
        path: 'system.resources.legres.max',
        type: 'number',
        description: "Legendary Resistance's uses a day; 0 without it.",
        from: 'trait ("Legendary Resistance (3/Day)")',
      },
      {
        path: 'system.resources.legres.spent',
        type: 'number',
        description: '0.',
      },
      {
        path: 'system.resources.lair.value',
        type: 'boolean',
        description:
          'Whether it has a lair: its legendary group has lair actions, or `legendaryActionsLair` is set.',
        from: 'legendaryGroup, legendaryActionsLair',
      },
      {
        path: 'system.resources.lair.initiative',
        type: 'number | null',
        description:
          'Under the 2014 rules, 20 when it has lair actions (they happen on initiative count 20); otherwise null.',
        from: 'legendaryGroup',
      },
      {
        path: 'system.resources.lair.inside',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.attributes.spellcasting',
        type: 'string',
        description: 'Its spellcasting ability.',
        from: 'spellcasting[].ability',
      },
      {
        path: 'system.attributes.spell.level',
        type: 'number',
        description: 'Its caster level.',
        from: 'spellcasting[].headerEntries ("an 11th-level spellcaster")',
      },
      {
        path: 'system.spells.<slot>.value',
        type: 'number',
        description: 'Spell slots of that level ("spell3").',
        from: 'spellcasting[].spells.<level>.slots',
      },
      {
        path: 'system.spells.<slot>.override',
        type: 'number',
        description: 'The same: a creature has the slots it prints.',
        from: 'spellcasting[].spells.<level>.slots',
      },
      { path: 'effects', type: 'ActiveEffect[]', description: 'Empty.' },
    ],
  },
  {
    id: 'trap',
    label: 'Trap, hazard or object',
    group: 'Actors',
    document: 'Actor',
    foundryType: 'npc',
    brewKeys: ['trap', 'hazard', 'object'],
    summary:
      'A trap, a hazard or an object (a ballista, a door) as an actor to put on the map, as dnd5e has its own: an NPC of a kind written in ("Trap"). Its text is one feature, with whatever side data has it do; an object also has its statistics, and its actions as a creature has them.',
    maps: { 'system.abilities': '<ability>' },
    fields: [
      ITEM_COMMON[0],
      { path: 'name', type: 'string', description: 'The name.', from: 'name' },
      { path: 'type', type: 'string', description: '"npc".' },
      FOLDER,
      ...ITEM_COMMON.filter(
        (f) =>
          f.path.startsWith('system.source.') ||
          f.path.startsWith('flags.') ||
          f.path === 'system.identifier',
      ),
      {
        path: 'system.abilities.<ability>.value',
        type: 'number',
        description: "An object's score; 10 where there is none.",
        from: 'str, dex, con, int, wis, cha',
      },
      {
        path: 'system.abilities.<ability>.proficient',
        type: 'number',
        description: '0.',
      },
      {
        path: 'system.attributes.ac.calc',
        type: '"natural" | "flat"',
        description:
          '"natural" with the printed value, so cover and other bonuses add to it; "flat" where there is none.',
        from: 'ac',
      },
      {
        path: 'system.attributes.ac.flat',
        type: 'number | null',
        description: "An object's Armor Class; null for a trap or hazard.",
        from: 'ac',
      },
      {
        path: 'system.attributes.hp.value',
        type: 'number',
        description: "An object's Hit Points; 0 where there are none.",
        from: 'hp',
      },
      {
        path: 'system.attributes.hp.max',
        type: 'number',
        description: 'The same.',
        from: 'hp',
      },
      {
        path: 'system.attributes.hp.formula',
        type: 'string',
        description: 'The dice beside them ("5d10"), when there are any.',
        from: 'hp',
      },
      {
        path: 'system.attributes.movement.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.attributes.movement.hover',
        type: 'boolean',
        description: 'Whether it hovers.',
        from: 'speed',
      },
      ...['walk', 'fly', 'swim', 'climb', 'burrow'].map((m) => ({
        path: `system.attributes.movement.${m}`,
        type: 'string',
        description: `An object's ${m} speed in feet.`,
        from: `speed.${m}`,
      })),
      {
        path: 'system.attributes.senses.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.attributes.senses.ranges',
        type: 'object',
        description: 'Empty where it has no senses.',
      },
      ...['darkvision', 'blindsight', 'tremorsense', 'truesight'].map((x) => ({
        path: `system.attributes.senses.ranges.${x}`,
        type: 'number',
        description: `An object's ${x} range in feet.`,
        from: 'senses',
      })),
      {
        path: 'system.attributes.senses.special',
        type: 'string',
        description: 'Any sense line that is more than a range.',
        from: 'senses',
      },
      {
        path: 'system.details.cr',
        type: 'null',
        description: 'null: none has a Challenge Rating.',
      },
      {
        path: 'system.details.type.value',
        type: 'string',
        description:
          '"custom"; the creature type of an object that has one ("construct").',
        from: 'creatureType',
      },
      {
        path: 'system.details.type.custom',
        type: '"Trap" | "Hazard" | "Object" | ""',
        description: 'What it is.',
      },
      {
        path: 'system.details.type.subtype',
        type: 'string',
        description: '"Siege Weapon" for one, else empty.',
        from: 'objectType',
      },
      {
        path: 'system.details.type.swarm',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.details.biography.value',
        type: 'html',
        description:
          'Empty but for its lore and pictures: its text is on its feature.',
        from: 'fluff, trapFluff, hazardFluff, objectFluff',
      },
      {
        path: 'system.details.biography.public',
        type: 'html',
        description: 'Empty.',
      },
      {
        path: 'system.traits.size',
        type: 'string',
        description: '"med" for a trap or hazard.',
        from: 'size',
      },
      ...DAMAGE_TRAITS,
      {
        path: 'prototypeToken.name',
        type: 'string',
        description: 'The name.',
        from: 'name',
      },
      {
        path: 'prototypeToken.width',
        type: 'number',
        description: "The token's squares.",
        from: 'size',
      },
      {
        path: 'prototypeToken.height',
        type: 'number',
        description: "The token's squares.",
        from: 'size',
      },
      {
        path: 'prototypeToken.disposition',
        type: '-2 | 0',
        description:
          '-2 (secret) for a trap or hazard, 0 (neutral) for an object.',
      },
      {
        path: 'items',
        type: 'Item[]',
        description:
          "The feature of its text, and an object's actions (Creature feature, Natural weapon).",
        from: 'entries, trigger, effect, countermeasures, actionEntries',
        opaque: true,
      },
      { path: 'effects', type: 'ActiveEffect[]', description: 'Empty.' },
    ],
  },
  {
    id: 'vehicle',
    label: 'Vehicle',
    group: 'Actors',
    document: 'Actor',
    foundryType: 'vehicle',
    brewKeys: ['vehicle'],
    summary:
      'A vehicle as an actor: its hull, crew, cargo and speeds. What is mounted on it is a station with its own Armor Class and hit points, and its traits and other actions are features.',
    maps: { 'system.abilities': '<ability>' },
    fields: [
      ITEM_COMMON[0],
      { path: 'name', type: 'string', description: 'The name.', from: 'name' },
      { path: 'type', type: 'string', description: '"vehicle".' },
      FOLDER,
      ...ITEM_COMMON.filter(
        (f) =>
          f.path.startsWith('system.source.') ||
          f.path.startsWith('flags.') ||
          f.path === 'system.identifier',
      ),
      {
        path: 'system.abilities.<ability>.value',
        type: 'number',
        description: 'The score.',
        from: 'str, dex, con, int, wis, cha',
      },
      {
        path: 'system.abilities.<ability>.proficient',
        type: 'number',
        description: '0: a vehicle has no proficiency bonus.',
      },
      {
        path: 'flags.dnd5e.showVehicleAbilities',
        type: 'boolean',
        description:
          'true when it has ability scores: the sheet leaves them out otherwise.',
      },
      {
        path: 'system.attributes.ac.calc',
        type: 'string',
        description:
          '"natural": the printed number, which effects (a shield\'s +5) and cover add to.',
      },
      {
        path: 'system.attributes.ac.flat',
        type: 'number | null',
        description: "The hull's Armor Class; null when the record gives none.",
        from: 'hull.ac, ac',
      },
      {
        path: 'system.attributes.hp.value',
        type: 'number | null',
        description: 'The same.',
        from: 'hull.hp, hp',
      },
      {
        path: 'system.attributes.hp.max',
        type: 'number | null',
        description: "The hull's hit points; null when the record gives none.",
        from: 'hull.hp, hp',
      },
      {
        path: 'system.attributes.hp.dt',
        type: 'number | null',
        description:
          'The damage threshold: a hit that deals less does nothing.',
        from: 'hull.dt, hp.dt',
      },
      {
        path: 'system.attributes.hp.mt',
        type: 'number | null',
        description: 'The mishap threshold.',
        from: 'hp.mt',
      },
      {
        path: 'system.attributes.actions.stations',
        type: 'boolean',
        description:
          'false when the crew decides how many actions it has a turn; true when each station acts by itself.',
        from: 'actionThresholds',
      },
      {
        path: 'system.attributes.actions.max',
        type: 'number',
        description: 'How many actions a turn, with a full crew (at most 3).',
        from: 'actionThresholds',
      },
      {
        path: 'system.attributes.actions.spent',
        type: 'number',
        description: '0.',
      },
      {
        path: 'system.attributes.actions.thresholds.0',
        type: 'number | null',
        description: 'The crew it needs for one action.',
        from: 'actionThresholds',
      },
      {
        path: 'system.attributes.actions.thresholds.1',
        type: 'number | null',
        description: 'For two.',
        from: 'actionThresholds',
      },
      {
        path: 'system.attributes.actions.thresholds.2',
        type: 'number | null',
        description: 'For three.',
        from: 'actionThresholds',
      },
      {
        path: 'system.attributes.capacity.creature',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.attributes.capacity.cargo.value',
        type: 'number | null',
        description: 'How much cargo it holds.',
        from: 'capCargo',
      },
      {
        path: 'system.attributes.capacity.cargo.units',
        type: '"tn" | "lb"',
        description: 'Tons, or pounds.',
        from: 'capCargo',
      },
      {
        path: 'system.attributes.movement.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.attributes.movement.hover',
        type: 'boolean',
        description: 'Whether it hovers.',
        from: 'speed.canHover',
      },
      {
        path: 'system.attributes.movement.swim',
        type: 'string',
        description:
          'Its speed on water in feet. One field each for walk, fly, swim, climb and burrow, for the ways it moves.',
        from: 'speed, movement[].speed',
      },
      {
        path: 'system.attributes.travel.units',
        type: 'string',
        description: '"mph".',
      },
      {
        path: 'system.attributes.travel.speeds.water',
        type: 'string',
        description:
          'Miles an hour on a journey, one field each for land, water and air.',
        from: 'pace',
      },
      {
        path: 'system.attributes.price.value',
        type: 'number',
        description: 'What it costs.',
        from: 'cost',
      },
      {
        path: 'system.attributes.price.denomination',
        type: '"gp" | "sp" | "cp"',
        description: 'The coin.',
        from: 'cost',
      },
      {
        path: 'system.crew.max',
        type: 'number | null',
        description: 'The crew it takes.',
        from: 'capCrew, capCreature',
      },
      {
        path: 'system.crew.value',
        type: 'array',
        description: 'Empty: who is aboard is for the game.',
      },
      {
        path: 'system.passengers.max',
        type: 'number | null',
        description: 'Passengers beside the crew.',
        from: 'capPassenger',
      },
      {
        path: 'system.passengers.value',
        type: 'array',
        description: 'Empty.',
      },
      {
        path: 'system.details.type',
        type: '"land" | "water" | "air" | "space"',
        description:
          'What kind of vehicle, from where it goes, else how it moves.',
        from: 'terrain, vehicleType, movement[].speed, speed',
      },
      {
        path: 'system.details.biography.value',
        type: 'html',
        description:
          'The text that is none of its parts, its lore, then its pictures, copied into Foundry.',
        from: 'action, other, entries, fluff, vehicleFluff',
      },
      {
        path: 'system.details.biography.public',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.traits.size',
        type: 'string',
        description:
          'dnd5e\'s size key ("grg"); from its length when it has no size.',
        from: 'size, dimensions',
      },
      {
        path: 'system.traits.dimensions',
        type: 'string',
        description: 'Its dimensions as printed.',
        from: 'dimensions',
      },
      {
        path: 'system.traits.keel.value',
        type: 'number | null',
        description: 'Its length.',
        from: 'dimensions',
      },
      {
        path: 'system.traits.keel.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.traits.beam.value',
        type: 'number | null',
        description: 'Its width.',
        from: 'dimensions',
      },
      {
        path: 'system.traits.beam.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.traits.weight.value',
        type: 'number | null',
        description: 'What it weighs.',
        from: 'weight',
      },
      {
        path: 'system.traits.weight.units',
        type: 'string',
        description: '"lb".',
      },
      ...DAMAGE_TRAITS,
      ...TOKEN_FIELDS,
      {
        path: 'prototypeToken.disposition',
        type: 'number',
        description: '0: neutral.',
      },
      {
        path: 'items',
        type: 'Item[]',
        description:
          'What is mounted on it (see Vehicle station), and its traits and actions (Creature feature).',
        opaque: true,
      },
      { path: 'effects', type: 'array', description: 'Empty.' },
    ],
  },
  {
    id: 'spell',
    label: 'Spell',
    group: 'Items',
    document: 'Item',
    foundryType: 'spell',
    brewKeys: ['spell'],
    summary:
      'A spell, with activities for what it does: an attack, a save, damage, healing, or a utility that applies effects.',
    fields: itemFields([
      {
        path: 'system.level',
        type: 'number',
        description: '0 for a cantrip.',
        from: 'level',
      },
      {
        path: 'system.school',
        type: 'string',
        description: 'dnd5e\'s school key ("evo").',
        from: 'school',
      },
      {
        path: 'system.properties',
        type: 'string[]',
        description:
          'Components, "concentration", "ritual", and any subschool the world knows.',
        from: 'components, duration, meta.ritual, subschools',
      },
      {
        path: 'system.activation.type',
        type: 'string',
        description: "The casting time's unit.",
        from: 'time',
      },
      {
        path: 'system.activation.value',
        type: 'number | null',
        description: 'How many.',
        from: 'time',
      },
      {
        path: 'system.activation.condition',
        type: 'string',
        description: "A reaction's trigger.",
        from: 'time[].condition',
      },
      {
        path: 'system.duration.value',
        type: 'string',
        description: 'How long.',
        from: 'duration',
      },
      {
        path: 'system.duration.units',
        type: 'string',
        description: '"inst", "minute", "hour", "perm"…',
        from: 'duration',
      },
      {
        path: 'system.range.value',
        type: 'string',
        description: 'The distance.',
        from: 'range',
      },
      {
        path: 'system.range.units',
        type: 'string',
        description: '"ft", "mi", "self", "touch"…',
        from: 'range',
      },
      {
        path: 'system.range.special',
        type: 'string',
        description: 'A range dnd5e has no unit for.',
        from: 'range',
      },
      {
        path: 'system.target.affects.type',
        type: 'string',
        description: '"creature", "object", "space"…',
        from: 'entries',
      },
      {
        path: 'system.target.affects.count',
        type: 'string',
        description:
          'How many; a formula on the slot level when a higher slot adds targets ("2 + @item.level").',
        from: 'entries, entriesHigherLevel',
      },
      {
        path: 'system.target.affects.choice',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.target.affects.special',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.target.template.type',
        type: 'string',
        description:
          'The area\'s shape: "sphere", "cone", "line", "cube", "circle", "wall"…',
        from: 'range, areaTags, entries',
      },
      {
        path: 'system.target.template.size',
        type: 'string',
        description: "The area's size.",
        from: 'range, entries',
      },
      {
        path: 'system.target.template.width',
        type: 'string',
        description: "A line's width or a wall's thickness.",
        from: 'entries',
      },
      {
        path: 'system.target.template.height',
        type: 'string',
        description: "A cylinder's or a wall's height.",
        from: 'entries',
      },
      {
        path: 'system.target.template.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.target.template.count',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.target.template.contiguous',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.target.template.stationary',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.materials.value',
        type: 'string',
        description: 'The material component.',
        from: 'components.m',
      },
      {
        path: 'system.materials.consumed',
        type: 'boolean',
        description: 'Whether casting uses it up.',
        from: 'components.m.consume',
      },
      {
        path: 'system.materials.cost',
        type: 'number',
        description: 'Its cost in gp.',
        from: 'components.m.cost',
      },
      { path: 'system.materials.supply', type: 'number', description: '0.' },
      {
        path: 'system.uses.max',
        type: 'string',
        description: "Empty; on a creature, an innate spell's uses.",
        from: 'monster spellcasting (daily, rest)',
      },
      { path: 'system.uses.spent', type: 'number', description: '0.' },
      {
        path: 'system.uses.recovery',
        type: 'array',
        description: 'Empty; on a creature, when its uses come back.',
      },
      {
        path: 'system.uses.recovery[].period',
        type: '"day" | "sr" | "lr" | "recharge"',
        description: 'Each day, short rest, long rest, or on a recharge.',
      },
      {
        path: 'system.uses.recovery[].formula',
        type: 'string',
        description: 'A recharge roll.',
      },
      {
        path: 'system.uses.recovery[].type',
        type: 'string',
        description: '"recoverAll".',
      },
      {
        path: 'system.method',
        type: 'string',
        description:
          '"spell"; on a creature that carries a copy (decision 38): "atwill", "innate" (so many uses), or "spell" (from its slots).',
      },
      {
        path: 'system.prepared',
        type: 'number',
        description: "0; 1 for a creature's spell cast from slots.",
      },
      {
        path: 'system.sourceItem',
        type: 'string',
        description:
          'On a creature: the feature that casts it ("feat:spellcasting").',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'class',
    label: 'Class',
    group: 'Items',
    document: 'Item',
    foundryType: 'class',
    brewKeys: ['class'],
    summary:
      "A class. Its advancement levels a character: hit points, proficiencies, the features each level grants (linked by UUID in the same compendium), ability score improvements, the subclass pick, and the class table's numbers.",
    fields: itemFields([
      { path: 'system.levels', type: 'number', description: '1.' },
      {
        path: 'system.hd.denomination',
        type: 'string',
        description: 'The hit die ("d8").',
        from: 'hd.faces',
      },
      { path: 'system.hd.spent', type: 'number', description: '0.' },
      { path: 'system.hd.additional', type: 'string', description: 'Empty.' },
      {
        path: 'system.primaryAbility.value',
        type: 'string[]',
        description: 'The primary abilities.',
        from: 'primaryAbility',
      },
      {
        path: 'system.primaryAbility.all',
        type: 'boolean',
        description: 'true: all of them are needed; false: any one.',
        from: 'primaryAbility',
      },
      ...SPELLCASTING('<class>'),
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...STARTING_EQUIPMENT,
      ADVANCEMENT,
    ]),
  },
  {
    id: 'subclass',
    label: 'Subclass',
    group: 'Items',
    document: 'Item',
    foundryType: 'subclass',
    brewKeys: ['subclass'],
    summary:
      "A subclass, matched to its class by `classIdentifier`, so one for a class the file doesn't have still finds it in a world. Its advancement grants its features.",
    fields: itemFields([
      {
        path: 'system.identifier',
        type: 'string',
        description:
          'The full name as a slug, without "of" and "the" ("path-deep").',
        from: 'name',
      },
      {
        path: 'system.classIdentifier',
        type: 'string',
        description: "The class's identifier.",
        from: 'className',
      },
      ...SPELLCASTING('<class>'),
      ADVANCEMENT,
    ]),
  },
  {
    id: 'classFeature',
    label: 'Class feature',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['classFeature', 'subclassFeature'],
    summary:
      "A class or subclass feature, granted by its class's or subclass's advancement. Features it refers to are written into its text; \"choose one of the following\" options are features of their own it offers. Under the 2024 rules it holds the choices and spells it brings (dnd5e's 2024 compendium does the same).",
    fields: itemFields([
      { path: 'system.type.value', type: 'string', description: '"class".' },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      {
        path: 'system.requirements',
        type: 'string',
        description: 'The class or subclass it belongs to.',
        from: 'className, subclassShortName',
      },
      {
        path: 'system.prerequisites.level',
        type: 'number',
        description: 'The level it arrives at.',
        from: 'level',
      },
      {
        path: 'system.prerequisites.items',
        type: 'array',
        description: 'Empty.',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'false.',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE.map((f) =>
        f.path === 'system.uses.max'
          ? {
              ...f,
              description: `${f.description} Uses "shown … in the Rages column" are that table column's scale ("@scale.barbarian.rages").`,
            }
          : f,
      ),
      {
        path: 'system.uses.recovery[].formula',
        type: 'string',
        description: '"1": a Short Rest gives back one use.',
        from: 'entries',
      },
      {
        path: 'system.advancement',
        type: 'object',
        description:
          'Proficiencies its text grants (saving throws, Expertise, weapon mastery) as Trait; under the 2024 rules, the choice it brings (ItemChoice) and the spells it lists (ItemGrant).',
        from: 'entries, optionalfeatureProgression, featProgression, additionalSpells',
      },
      ADVANCEMENT,
    ]),
  },

  // Advancement
  {
    id: 'advancement:HitPoints',
    label: 'Hit points',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'HitPoints',
    brewKeys: ['class'],
    summary: "Hit points by the class's hit die, at every level.",
    fields: [
      ...ADVANCEMENT_COMMON,
      { path: 'configuration', type: 'object', description: 'Empty.' },
      {
        path: 'value',
        type: 'object',
        description: 'Empty: filled as a character levels.',
      },
    ],
  },
  {
    id: 'advancement:ItemGrant',
    label: 'Item grant',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'ItemGrant',
    brewKeys: ['class', 'subclass', 'classFeature', 'background'],
    summary:
      "The features a level grants, a background's feat, or a class's or subclass's always-prepared spells by class level.",
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.items[].uuid',
        type: 'string',
        description:
          "A feature in the same compendium: `Compendium.<pack>.Item.<id>`; a background's feat in the export's Feats compendium, or the world's.",
        from: 'classFeatures, subclassFeatures, feats',
      },
      {
        path: 'configuration.items[].optional',
        type: 'boolean',
        description: 'The player may leave it: a variant feature.',
        from: 'isClassFeatureVariant',
      },
      { path: 'configuration.items[].sort', type: 'number', description: '0.' },
      {
        path: 'configuration.optional',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'configuration.spell',
        type: 'object | null',
        description:
          "null for features and feats; how granted spells are cast for a species' lineage, or a class's or subclass's always-prepared spells (its `additionalSpells`).",
      },
      {
        path: 'configuration.spell.ability',
        type: 'string[]',
        description:
          'The spellcasting ability, or the abilities to choose from.',
        from: 'additionalSpells[].ability',
      },
      {
        path: 'configuration.spell.uses.max',
        type: 'string',
        description:
          'Casts without a slot: "1" (once a day), "@prof"; empty at will.',
        from: 'additionalSpells[].innate (daily, rest)',
      },
      {
        path: 'configuration.spell.uses.per',
        type: '"lr" | "sr" | ""',
        description: 'What restores them: a Long or a Short Rest.',
        from: 'additionalSpells[].innate (daily, rest)',
      },
      {
        path: 'configuration.spell.uses.requireSlot',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'configuration.spell.prepared',
        type: 'number',
        description: '2: always prepared.',
      },
      {
        path: 'configuration.spell.method',
        type: 'string',
        description: '"spell".',
      },
      { path: 'configuration.sorting', type: 'string', description: '"m".' },
      {
        path: 'value',
        type: 'object',
        description: 'Empty: filled as a character levels.',
      },
    ],
  },
  {
    id: 'advancement:Trait',
    label: 'Trait',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'Trait',
    brewKeys: ['class', 'feat', 'background'],
    summary:
      "Proficiencies: saves, skills, weapons, armor, tools and languages, granted or chosen. Keys are dnd5e's: `skills:ath`, `weapon:mar:rapier`, `tool:art:smith`; a pool ends in `*`. A weapon or armor dnd5e has no key for is given by an effect instead.",
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.mode',
        type: 'string',
        description:
          '"default"; "expertise" or "mastery" for a class feature\'s Expertise or weapon mastery.',
        from: 'entries',
      },
      {
        path: 'configuration.allowReplacements',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'configuration.grants',
        type: 'string[]',
        description: 'Trait keys granted outright.',
        from: 'proficiency, startingProficiencies, multiclassing.proficienciesGained, skillProficiencies, toolProficiencies, languageProficiencies',
      },
      {
        path: 'configuration.choices',
        type: '{ count, pool }[]',
        description: 'Choices.',
        from: 'startingProficiencies (choose, any…), skillToolLanguageProficiencies',
      },
      {
        path: 'configuration.choices[].count',
        type: 'number',
        description: 'How many to choose.',
      },
      {
        path: 'configuration.choices[].pool',
        type: 'string[]',
        description: 'Trait keys or pools to choose from.',
      },
      {
        path: 'value.chosen',
        type: 'string[]',
        description: 'Empty: filled as a character levels.',
      },
    ],
  },
  {
    id: 'advancement:ScaleValue',
    label: 'Scale value',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'ScaleValue',
    brewKeys: ['class', 'subclass'],
    summary:
      'A number from the class table that changes by level, read in formulas as `@scale.<class>.<identifier>`.',
    maps: { 'configuration.scale': '<level>' },
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.identifier',
        type: 'string',
        description:
          "The column's slug; cantrips and prepared spells are `cantrips-known` and `max-prepared`.",
        from: 'classTableGroups[].colLabels',
      },
      {
        path: 'configuration.type',
        type: '"number" | "dice" | "distance" | "string"',
        description: 'What the column holds.',
        from: 'classTableGroups[].rows',
      },
      {
        path: 'configuration.distance.units',
        type: 'string',
        description: '"ft" for a distance, else empty.',
      },
      {
        path: 'configuration.scale.<level>.value',
        type: 'number | string',
        description:
          'The value from that level on (only levels where it changes).',
        from: 'classTableGroups[].rows, cantripProgression, preparedSpellsProgression',
      },
      {
        path: 'configuration.scale.<level>.number',
        type: 'number | null',
        description: 'Dice: how many (null for one).',
      },
      {
        path: 'configuration.scale.<level>.faces',
        type: 'number',
        description: 'Dice: the die.',
      },
      {
        path: 'configuration.scale.<level>.modifiers',
        type: 'string[]',
        description: 'Dice: empty.',
      },
      { path: 'value', type: 'object', description: 'Empty.' },
    ],
  },
  {
    id: 'advancement:AbilityScoreImprovement',
    label: 'Ability score improvement',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'AbilityScoreImprovement',
    brewKeys: ['class', 'feat', 'background'],
    summary:
      'Points to spend on ability scores. A class\'s "Ability Score Improvement" and "Epic Boon" levels (two points, or a feat); a feat\'s or background\'s increase (`ability`), its alternatives merged into one question.',
    maps: { 'configuration.fixed': '<ability>' },
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.points',
        type: 'number',
        description:
          'Points to spend: 2 for a class; a feat\'s or background\'s total ("+2 and +1" is 3).',
        from: 'ability',
      },
      {
        path: 'configuration.cap',
        type: 'number',
        description: 'The most for one ability.',
        from: 'ability',
      },
      {
        path: 'configuration.fixed.<ability>',
        type: 'number',
        description: 'A set increase ("Constitution +1"); 0 otherwise.',
        from: 'ability',
      },
      {
        path: 'configuration.locked',
        type: 'string[]',
        description:
          "The abilities it can't raise: those outside a feat's or background's choice. Empty for a class.",
        from: 'ability[].choose.from',
      },
      {
        path: 'configuration.max',
        type: 'number',
        description:
          "The highest score it allows (an epic boon's 30); left out for the usual 20.",
        from: 'ability[].max',
      },
      {
        path: 'configuration.recommendation',
        type: 'null',
        description: 'null.',
      },
      {
        path: 'value',
        type: 'object',
        description: 'Empty for a feat or background: filled when it is added.',
      },
      {
        path: 'value.type',
        type: 'string',
        description: '"asi" for a class; left out for a feat or background.',
      },
    ],
  },
  {
    id: 'advancement:Size',
    label: 'Size',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'Size',
    brewKeys: ['race'],
    summary: "A species' size, or the sizes a player picks from.",
    fields: [
      ...ADVANCEMENT_COMMON.filter((f) => f.path !== 'hint'),
      {
        path: 'configuration.sizes',
        type: 'string[]',
        description: 'dnd5e\'s size keys ("sm", "med").',
        from: 'size',
      },
      {
        path: 'hint',
        type: 'html',
        description: 'The size line\'s words ("Medium (about 4-5 feet tall)").',
        from: 'sizeEntry',
      },
      {
        path: 'value',
        type: 'object',
        description: 'Empty: filled when it is added.',
      },
    ],
  },
  {
    id: 'advancement:ItemChoice',
    label: 'Item choice',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'ItemChoice',
    brewKeys: ['race', 'class', 'subclass', 'classFeature', 'feat'],
    summary:
      'A choice of items from a pool: a species\' lineage ("Choose Elven Lineage"), from its versions on the site; a class\'s invocations, fighting style or metamagic (optional features by type, feats by category, by class level); a feature\'s "choose one of the following" options; a choice of spell sets (a feat per set); spells the player picks (`additionalSpells` choices: type "spell", by level, class list and school).',
    maps: { 'configuration.choices': '<level>' },
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.allowDrops',
        type: 'boolean',
        description:
          'true; false for "choose one of the following" options, which offer only their own.',
      },
      {
        path: 'configuration.choices.<level>.count',
        type: 'number | null',
        description:
          'How many more are chosen at that level (a lineage: 1); null at a level that only lets one be replaced.',
        from: 'optionalfeatureProgression, featProgression, options.count',
      },
      {
        path: 'configuration.choices.<level>.replacement',
        type: 'boolean',
        description:
          'Under the 2024 rules, true at every level after the first when the feature says one can be replaced.',
        from: 'entries',
      },
      {
        path: 'configuration.pool[].uuid',
        type: 'string',
        description:
          "A lineage or option in the same compendium; the file's own optional features (export's Optional Features compendium) or feats (Feats compendium) of the progression's types.",
        from: '_versions, options, optionalfeature, feat',
      },
      {
        path: 'configuration.restriction.type',
        type: 'string',
        description:
          '"race"; "class" for optional features, options and spell sets; "feat" for feats; empty for spells.',
      },
      {
        path: 'configuration.restriction.subtype',
        type: 'string',
        description:
          '"lineage"; dnd5e\'s subtype for the progression\'s feature type or feat category ("eldritchInvocation", "fightingStyle"), empty when it has none.',
        from: 'featureType, category',
      },
      {
        path: 'configuration.restriction.list',
        type: 'string[]',
        description:
          'Empty; for spells, the class spell lists to pick from ("class:wizard").',
        from: 'additionalSpells[] choose (class=)',
      },
      {
        path: 'configuration.restriction.level',
        type: 'string',
        description:
          'Spells: one spell level ("0"), "available" (cantrips up to what the class can cast, in a class), "availableNoCantrips", or empty (any level; noted when the site gives several).',
        from: 'additionalSpells[] choose (level=)',
      },
      {
        path: 'configuration.restriction.school',
        type: 'string[]',
        description: 'Spells: dnd5e school keys ("enc").',
        from: 'additionalSpells[] choose (school=)',
      },
      {
        path: 'configuration.pool',
        type: 'object[]',
        description:
          'Empty for a spell choice by filter (the player drops spells in).',
      },
      { path: 'configuration.sorting', type: 'string', description: '"a".' },
      {
        path: 'configuration.spell',
        type: 'null | object',
        description: 'null; how chosen spells are cast, for a spell choice.',
      },
      {
        path: 'configuration.spell.ability',
        type: 'string[]',
        description:
          'The spellcasting ability, or the abilities to choose from.',
        from: 'additionalSpells[].ability',
      },
      {
        path: 'configuration.spell.uses.max',
        type: 'string',
        description: 'Casts without a slot ("1", "@prof"); empty when at will.',
        from: 'additionalSpells[].innate (daily, rest)',
      },
      {
        path: 'configuration.spell.uses.per',
        type: 'string',
        description: '"lr" (daily) or "sr" (per rest); empty when at will.',
        from: 'additionalSpells[].innate (daily, rest)',
      },
      {
        path: 'configuration.spell.uses.requireSlot',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'configuration.spell.prepared',
        type: 'number',
        description:
          '2 (always prepared); 0 for known spells past cantrips (a spellbook, spells known).',
        from: 'additionalSpells[].known, prepared, innate',
      },
      {
        path: 'configuration.spell.method',
        type: 'string',
        description: '"spell".',
      },
      {
        path: 'configuration.type',
        type: 'string',
        description: '"feat"; "spell" for spells the player picks.',
      },
      {
        path: 'value.added',
        type: 'object',
        description: 'Empty: filled when chosen.',
      },
      {
        path: 'value.replaced',
        type: 'object',
        description: 'Empty: filled when chosen.',
      },
    ],
  },
  {
    id: 'advancement:Subclass',
    label: 'Subclass',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'Subclass',
    brewKeys: ['class'],
    summary:
      "The level the subclass is picked: the first of the class's subclass feature levels.",
    fields: [
      ...ADVANCEMENT_COMMON,
      { path: 'configuration', type: 'object', description: 'Empty.' },
      {
        path: 'value.document',
        type: 'null',
        description: 'Filled as a character levels.',
      },
      {
        path: 'value.uuid',
        type: 'null',
        description: 'Filled as a character levels.',
      },
    ],
  },

  {
    id: 'advancement:ModifyItem',
    label: 'Modify item',
    group: 'Advancement',
    document: 'Advancement',
    foundryType: 'ModifyItem',
    brewKeys: ['race'],
    summary:
      'A lineage changing a trait its species grants, when the lineage only swaps in a damage type ("Breath Weapon" dealing acid), as dnd5e\'s dragon ancestors do: each change copies an enchantment on the lineage onto the character\'s items with that identifier.',
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.changes',
        type: 'array',
        description: 'One change per trait the lineage changes.',
        from: '_versions',
      },
      {
        path: 'configuration.changes[]._id',
        type: 'string',
        description: "The enchantment's `_id` among the lineage's own effects.",
      },
      {
        path: 'configuration.changes[].identifiers',
        type: 'string[]',
        description:
          'The items it changes, by type and identifier ("feat:breath-weapon").',
      },
      {
        path: 'value.modified',
        type: 'array',
        description: 'Empty: filled with what it changed when it is added.',
      },
    ],
  },

  // Activities
  // Items (decision 36, F4): base items and items
  {
    id: 'weapon',
    label: 'Weapon',
    group: 'Items',
    document: 'Item',
    foundryType: 'weapon',
    brewKeys: ['item', 'baseitem', 'magicvariant'],
    summary:
      'A weapon, with an attack activity; its damage, range, properties and mastery come from the record (a specific item from its base item). A generic magic variant is one too, or equipment: its text and rarity, and an enchant activity that makes an item the player owns the magic one (decision 40).',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.type.value',
        type: 'string',
        description:
          '"simpleM", "simpleR", "martialM" or "martialR"; empty when the record has no category.',
        from: 'weaponCategory, type',
      },
      ITEM_BASE,
      {
        path: 'system.damage.base',
        type: 'DamagePart',
        description:
          'The damage die and type (see Damage part); no dice for a weapon without a roll.',
        from: 'dmg1, dmgType',
        opaque: true,
      },
      {
        path: 'system.damage.versatile',
        type: 'DamagePart',
        description:
          'Two-handed damage, with no types (the base types apply). Left out when it has none.',
        from: 'dmg2',
        opaque: true,
      },
      {
        path: 'system.range.value',
        type: 'number | null',
        description: 'Normal range in feet; null for a melee weapon.',
        from: 'range',
      },
      {
        path: 'system.range.long',
        type: 'number | null',
        description: 'Long range in feet.',
        from: 'range',
      },
      { path: 'system.range.units', type: 'string', description: '"ft".' },
      {
        path: 'system.range.reach',
        type: 'null',
        description: 'Null: dnd5e works reach out from the Reach property.',
      },
      ITEM_BONUS,
      {
        path: 'system.mastery',
        type: 'string',
        description:
          'Its mastery property, lower case ("sap"); empty when none.',
        from: 'mastery',
      },
      {
        path: 'system.ammunition.type',
        type: 'string',
        description:
          'The ammunition it fires, as dnd5e names it ("crossbowBolt").',
        from: 'ammoType',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'equipment',
    label: 'Equipment',
    group: 'Items',
    document: 'Item',
    foundryType: 'equipment',
    brewKeys: ['item', 'baseitem', 'magicvariant'],
    summary:
      'Armor, a shield, a ring, rod or wand, or a wondrous item someone wears or carries.',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.type.value',
        type: 'string',
        description:
          '"light", "medium", "heavy", "shield", "ring", "rod", "wand", "wondrous", or "trinket" for a spellcasting focus.',
        from: 'type, wondrous',
      },
      ITEM_BASE,
      {
        path: 'system.armor.value',
        type: 'number',
        description: 'Base Armor Class, or what a shield adds.',
        from: 'ac',
      },
      {
        path: 'system.armor.dex',
        type: 'number | null',
        description:
          'The most Dexterity adds: 2 for medium armor, 0 for heavy, null for no limit.',
        from: 'dexterityMax, type',
      },
      {
        path: 'system.armor.magicalBonus',
        type: 'number | null',
        description: 'A magic bonus to AC.',
        from: 'bonusAc',
      },
      {
        path: 'system.strength',
        type: 'number | null',
        description: 'The Strength score heavy armor asks for.',
        from: 'strength',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'consumable',
    label: 'Consumable',
    group: 'Items',
    document: 'Item',
    foundryType: 'consumable',
    brewKeys: ['item', 'baseitem'],
    summary:
      'Something used up: a potion, scroll, food, poison, explosive, ammunition, or gear 5etools marks as consumed. Healing it prints becomes a heal activity that uses it up.',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.type.value',
        type: 'string',
        description:
          '"potion", "scroll", "food", "poison", "ammo" or "trinket".',
        from: 'type, poison, miscTags',
      },
      {
        path: 'system.type.subtype',
        type: 'string',
        description: 'Ammunition: its kind ("arrow"); empty otherwise.',
        from: 'arrow, bolt, bulletFirearm, bulletSling, needleBlowgun',
      },
      {
        path: 'system.uses.autoDestroy',
        type: 'boolean',
        description: 'True: one use, and it is gone.',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'tool',
    label: 'Tool',
    group: 'Items',
    document: 'Item',
    foundryType: 'tool',
    brewKeys: ['item', 'baseitem'],
    summary:
      "Artisan's tools, a gaming set, an instrument or a kit, with a check activity per DC its Utilize line names.",
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.type.value',
        type: 'string',
        description: '"art", "game", "music", or empty for other tools.',
        from: 'type',
      },
      ITEM_BASE,
      {
        path: 'system.ability',
        type: 'string',
        description: 'The ability its checks use ("dex").',
        from: 'entries ("Ability:")',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'container',
    label: 'Container',
    group: 'Items',
    document: 'Item',
    foundryType: 'container',
    brewKeys: ['item', 'baseitem'],
    summary: 'Something that holds other items: a backpack, a chest, a pack.',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.capacity.weight.value',
        type: 'number | null',
        description:
          "Pounds it holds; a pack of gear, its container's (a backpack's 30); null when the record gives none.",
        from: 'containerCapacity.weight, packContents',
      },
      {
        path: 'system.capacity.weight.units',
        type: 'string',
        description: '"lb".',
      },
      {
        path: 'system.capacity.volume.value',
        type: 'number',
        description: 'Cubic feet it holds, when the record gives them.',
        from: 'containerCapacity.volume',
      },
      {
        path: 'system.capacity.volume.units',
        type: 'string',
        description: '"cubicFoot".',
      },
      {
        path: 'system.capacity.count',
        type: 'number',
        description:
          "How many it holds, when it holds one kind of item (a quiver's 20 arrows).",
        from: 'containerCapacity.item',
      },
    ]),
  },
  {
    id: 'vehicleUpgrade',
    label: 'Vehicle upgrade',
    group: 'Items',
    document: 'Item',
    foundryType: 'equipment',
    brewKeys: ['vehicleUpgrade'],
    summary:
      'Something to fit a vehicle with, as an item to drop on one: vehicle equipment, or a siege weapon when it makes an attack.',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      ...ITEM_EQUIPPABLE,
      {
        path: 'system.type.value',
        type: '"vehicle" | "siege"',
        description: 'Equipment, or a weapon.',
      },
      {
        path: 'system.type.baseItem',
        type: 'string',
        description: 'Empty.',
      },
    ]),
  },
  {
    id: 'loot',
    label: 'Loot',
    group: 'Items',
    document: 'Item',
    foundryType: 'loot',
    brewKeys: ['item', 'baseitem'],
    summary: 'Treasure, trade goods and gear with nothing to use.',
    fields: itemFields([
      ...ITEM_PHYSICAL,
      {
        path: 'system.type.value',
        type: 'string',
        description:
          '"gem", "art", "treasure", "material" (trade goods), "gear", or empty.',
        from: 'type',
      },
    ]),
  },
  {
    id: 'feat',
    label: 'Feat',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['feat'],
    summary:
      "A feat, the way dnd5e's 2024 compendium writes one: its category, who can take it, and the ability scores and proficiencies it gives as advancement, so the sheet asks when it is added.",
    fields: itemFields([
      { path: 'system.type.value', type: 'string', description: '"feat".' },
      {
        path: 'system.type.subtype',
        type: '"origin" | "general" | "fightingStyle" | "epicBoon" | ""',
        description:
          'The category; empty for one dnd5e has no subtype for (noted).',
        from: 'category',
      },
      {
        path: 'system.prerequisites.level',
        type: 'number | null',
        description:
          'The character level it needs, when every alternative needs the same one. A class level stays in `requirements`.',
        from: 'prerequisite[].level',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'Whether it can be taken more than once.',
        from: 'repeatable',
      },
      {
        path: 'system.prerequisites.items',
        type: 'string[]',
        description:
          'Identifiers of the features it needs ("fighting-style"); left out when none.',
        from: 'prerequisite[].feature',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description:
          'Every other prerequisite, in the site\'s words ("Strength or Dexterity 13+").',
        from: 'prerequisite',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE,
      {
        path: 'system.advancement',
        type: 'object',
        description: 'Empty when it grants no ability scores or proficiencies.',
      },
      ADVANCEMENT,
    ]),
  },
  {
    id: 'optionalFeature',
    label: 'Optional feature',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['optionalfeature'],
    summary:
      'An optional feature (an eldritch invocation, a maneuver, a metamagic option, a fighting style): a class feature with a subtype, the class level it needs as its level, written like a feat.',
    fields: itemFields([
      { path: 'system.type.value', type: 'string', description: '"class".' },
      {
        path: 'system.type.subtype',
        type: 'string',
        description:
          'dnd5e\'s class feature subtype ("eldritchInvocation", "maneuver", "metamagic", "fightingStyle"…); empty for a type it lacks (noted).',
        from: 'featureType',
      },
      {
        path: 'system.prerequisites.level',
        type: 'number | null',
        description:
          'The class level it needs ("Level 5+ Warlock" is 5), when every alternative needs the same one.',
        from: 'prerequisite[].level',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'Whether it can be taken more than once.',
        from: 'repeatable',
      },
      {
        path: 'system.prerequisites.items',
        type: 'string[]',
        description:
          'Identifiers of the features it needs ("fighting-style"), and of the optional features as "feat:<identifier>"; left out when none.',
        from: 'prerequisite[].feature, prerequisite[].optionalfeature',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description:
          'Every other prerequisite, in the site\'s words ("Strength or Dexterity 13+").',
        from: 'prerequisite',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE,
      {
        path: 'system.advancement',
        type: 'object',
        description: 'Empty when it grants no ability scores or proficiencies.',
      },
      ADVANCEMENT,
    ]),
  },
  {
    id: 'facility',
    label: 'Bastion facility',
    group: 'Items',
    document: 'Item',
    foundryType: 'facility',
    brewKeys: ['facility'],
    summary:
      "A bastion facility, for the Bastion tab of a character's sheet, where dnd5e issues its order and counts the turns. Its text leads with its level, prerequisite, space, hirelings and order. What only the text says (defenders, trade, a charm it gives) comes from side data.",
    fields: itemFields([
      {
        path: 'system.type.value',
        type: '"basic" | "special"',
        description: 'Which kind of facility.',
        from: 'facilityType',
      },
      {
        path: 'system.type.subtype',
        type: 'string',
        description:
          'dnd5e\'s own word for one it has ("arcaneStudy", "bedroom"); empty for any other.',
        from: 'name',
      },
      {
        path: 'system.level',
        type: 'number',
        description:
          'The character level it needs; 5, when bastions start, for one that gives none.',
        from: 'level',
      },
      {
        path: 'system.size',
        type: '"cramped" | "roomy" | "vast"',
        description: 'The first space listed: the size it is bought at.',
        from: 'space',
      },
      {
        path: 'system.order',
        type: 'string',
        description:
          'The order it issues, when dnd5e has it (craft, empower, harvest, maintain, recruit, research, trade). dnd5e makes the button. Any other order is an activity.',
        from: 'orders',
      },
      {
        path: 'system.enlargeable',
        type: 'boolean',
        description: 'Whether a special facility lists a larger space too.',
        from: 'space',
      },
      {
        path: 'system.hirelings.max',
        type: 'number | null',
        description: 'How many hirelings it has at that size.',
        from: 'hirelings',
      },
      {
        path: 'system.defenders.max',
        type: 'number | null',
        description: 'Null: how many Bastion Defenders it houses is only text.',
      },
      {
        path: 'system.uses.max',
        type: 'string',
        description: 'Empty.',
      },
      { path: 'system.uses.spent', type: 'number', description: '0.' },
      { path: 'system.uses.recovery', type: 'array', description: 'Empty.' },
      {
        path: 'system.activities',
        type: 'object',
        description: 'A button for each order dnd5e has no field for.',
        from: 'orders',
      },
      ACTIVITIES,
    ]),
  },
  {
    id: 'charoption',
    label: 'Character creation option',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['charoption'],
    summary:
      'A character creation option (a supernatural or dark gift, a character secret, a transformation, a story path) as a feature to drop on a character, written like a feat. Its text leads with the type; the features it lists are links.',
    fields: itemFields([
      {
        path: 'system.type.value',
        type: '"supernaturalGift" | "background" | ""',
        description:
          'A gift\'s ("SG", "DG") and a background\'s replacement feature\'s ("RF:B") kind; empty for any other type.',
        from: 'optionType',
      },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      {
        path: 'system.prerequisites.level',
        type: 'number | null',
        description:
          'The character level it needs, when every alternative needs the same one.',
        from: 'prerequisite[].level',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description:
          'Every other prerequisite, in the site\'s words ("Human or Half-Elf").',
        from: 'prerequisite',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE,
      {
        path: 'system.advancement',
        type: 'object',
        description: 'Empty when it teaches no spells.',
      },
      ADVANCEMENT,
    ]),
  },
  {
    id: 'reward',
    label: 'Reward',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['reward', 'boon'],
    summary:
      'A reward (a blessing, a charm, a boon, a curse, a dark gift) or a cult\'s boon, as a feature to drop on a character: written like a feat, of dnd5e\'s kind "Supernatural Gift". Its text leads with the type when dnd5e has no word for it.',
    fields: itemFields([
      {
        path: 'system.type.value',
        type: '"supernaturalGift" | "pietyTrait"',
        description: 'The kind of feature.',
        from: 'type',
      },
      {
        path: 'system.type.subtype',
        type: '"blessing" | "charm" | "epicBoon" | ""',
        description:
          'For a "Blessing", a "Charm" and an "Epic Boon"; empty for any other type.',
        from: 'type',
      },
      {
        path: 'system.prerequisites.level',
        type: 'number | null',
        description: 'null: a reward has none.',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description: 'Empty.',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE.map((f) =>
        f.path === 'system.uses.max'
          ? {
              ...f,
              description: `${f.description} A charm's casts too, when none of them come back.`,
              from: `${f.from ?? 'entries'}, additionalSpells[].innate.limited`,
            }
          : f,
      ),
      {
        path: 'system.advancement',
        type: 'object',
        description: 'Empty when it teaches no spells.',
      },
      ADVANCEMENT,
    ]),
  },
  {
    id: 'background',
    label: 'Background',
    group: 'Items',
    document: 'Item',
    foundryType: 'background',
    brewKeys: ['background'],
    summary:
      "A background: its ability score increase, proficiencies and feat as advancement, and its starting equipment. A 2024 background with no languages of its own grants Common and two standard languages, as dnd5e's 2024 backgrounds do.",
    fields: itemFields([ADVANCEMENT, ...STARTING_EQUIPMENT]),
  },
  {
    id: 'race',
    label: 'Species',
    group: 'Items',
    document: 'Item',
    foundryType: 'race',
    brewKeys: ['race', 'subrace'],
    summary:
      'A species, the way dnd5e\'s 2024 compendium writes one: its size, speeds, senses and creature type, its ability scores and proficiencies as advancement, and an ItemGrant of its traits, each a feat in the same compendium. A subrace is merged into its race and named as dnd5e names it ("Hill Dwarf" where the site has "Dwarf (Hill)").',
    fields: itemFields([
      {
        path: 'system.description.value',
        type: 'html',
        description:
          "Its lore, then its type, size, speed and traits, as dnd5e's own species have them. Each trait is a document too.",
        from: 'fluff, entries, creatureTypes, size, speed, heightAndWeight',
      },
      {
        path: 'system.type.value',
        type: 'string',
        description: 'The creature type ("humanoid").',
        from: 'creatureTypes',
      },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      { path: 'system.type.custom', type: 'string', description: 'Empty.' },
      { path: 'system.movement.units', type: 'string', description: '"ft".' },
      { path: 'system.movement.hover', type: 'boolean', description: 'false.' },
      {
        path: 'system.movement.speeds.<mode>',
        type: 'string',
        description:
          'Each speed in feet ("30"): walk, fly, swim, climb, burrow. A speed equal to walking is written as that number.',
        from: 'speed',
      },
      { path: 'system.senses.units', type: 'string', description: '"ft".' },
      { path: 'system.senses.special', type: 'string', description: 'Empty.' },
      {
        path: 'system.senses.ranges.darkvision',
        type: 'number | null',
        description: 'Darkvision in feet.',
        from: 'darkvision',
      },
      {
        path: 'system.senses.ranges.blindsight',
        type: 'number | null',
        description: 'Blindsight in feet.',
        from: 'blindsight',
      },
      {
        path: 'system.senses.ranges.tremorsense',
        type: 'null',
        description: 'null.',
      },
      {
        path: 'system.senses.ranges.truesight',
        type: 'null',
        description: 'null.',
      },
      ADVANCEMENT,
    ]),
    maps: { 'system.movement.speeds': '<mode>' },
  },
  {
    id: 'raceTrait',
    label: 'Species trait',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['race'],
    summary:
      'One of a species\' traits ("Stonecunning"), a feat of type "race" its species grants. Every named entry is one, except the ones the species\' fields carry or that only describe (Age, Size, Speed, Languages, and Darkvision when the species gives its range). A lineage (subtype "lineage") is written the same way from a version on the site: what it changes, its spells granted, its species needed; a damage type it swaps into one of the species\' traits is a ModifyItem with an enchantment. So is each option of a trait that offers "one of the following" in so many words (subtype "lineage", as dnd5e\'s Goliath has them).',
    fields: itemFields([
      {
        path: 'system.description.value',
        type: 'html',
        description: "The trait's text.",
        from: 'entries[].entries',
      },
      {
        path: 'system.identifier',
        type: 'string',
        description: "The trait's name as a slug.",
        from: 'entries[].name',
      },
      { path: 'system.type.value', type: 'string', description: '"race".' },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      {
        path: 'system.prerequisites.level',
        type: 'null',
        description: 'null.',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.prerequisites.items',
        type: 'string[]',
        description: 'A lineage\'s species ("race:elf"); left out on a trait.',
        from: '_versions',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description: "The species' name.",
        from: 'name',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE,
      {
        path: 'system.advancement',
        type: 'object',
        description:
          "Empty, or (2024) the proficiencies and resistances it gives, the choice of lineage on the trait the lineages change, the choice of options on a trait that offers them, and a lineage's ModifyItem.",
      },
      ADVANCEMENT,
    ]),
  },
  {
    id: 'backgroundFeature',
    label: 'Background feature',
    group: 'Items',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['background'],
    summary:
      'A 2014 background\'s feature ("Feature: …"), a feat of type "background" in the same compendium, which the background grants by UUID, as dnd5e\'s 2014 compendium has it.',
    fields: itemFields([
      {
        path: 'name',
        type: 'string',
        description: 'The feature\'s name without "Feature: ".',
        from: 'entries[].name',
      },
      {
        path: 'system.description.value',
        type: 'html',
        description: "The feature's text.",
        from: 'entries[].entries',
      },
      {
        path: 'system.identifier',
        type: 'string',
        description: "The feature's name as a slug.",
        from: 'entries[].name',
      },
      {
        path: 'system.type.value',
        type: 'string',
        description: '"background".',
      },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      {
        path: 'system.prerequisites.level',
        type: 'null',
        description: 'null.',
      },
      {
        path: 'system.prerequisites.repeatable',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'system.requirements',
        type: 'string',
        description: "The background's name.",
        from: 'name',
      },
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
      ...FEATURE_USE,
      { path: 'system.advancement', type: 'object', description: 'Empty.' },
    ]),
  },
  {
    id: 'activity:attack',
    label: 'Attack',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'attack',
    brewKeys: ['spell', 'monster', 'item', 'baseitem'],
    summary: 'An attack roll, then damage on a hit.',
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'attack.ability',
        type: 'string',
        description:
          "Empty: the spellcasting ability (a spell), or the weapon's; for a creature's weapon, the ability that gives its printed to-hit (Str or Dex first, then the one that also gives the damage bonus).",
      },
      {
        path: 'attack.bonus',
        type: 'string',
        description:
          "Empty, or what a creature's printed to-hit adds beyond its ability and proficiency (the whole bonus when `flat`).",
        from: 'entries ({@hit})',
      },
      { path: 'attack.critical.threshold', type: 'null', description: 'null.' },
      {
        path: 'attack.flat',
        type: 'boolean',
        description:
          "false; true for a creature's spell attack, whose bonus is as printed.",
      },
      {
        path: 'attack.type.value',
        type: '"melee" | "ranged" | ""',
        description:
          'Melee or ranged; for a creature\'s weapon, "ranged" when it can only be ranged, else empty (dnd5e takes melee).',
        from: 'spellAttack, entries ({@atkr})',
      },
      {
        path: 'attack.type.classification',
        type: 'string',
        description: '"spell"; empty for a creature\'s weapon.',
      },
      { path: 'damage.critical.bonus', type: 'string', description: 'Empty.' },
      {
        path: 'damage.includeBase',
        type: 'boolean',
        description:
          "true; false for a creature's attack whose damage doesn't start with the weapon's (a flat first roll, or damage that replaces it).",
      },
      {
        path: 'name',
        type: 'string',
        description:
          'Absent; for a creature\'s attack whose damage depends on how it hits, its own attack: "Attack with Advantage", "Moving Attack", "Bloodied Attack", "Two-Handed Attack", "Alternate Attack" or "Extra Damage".',
        from: 'entries ("…, or N (roll) Type damage if …", "the target takes an extra …")',
      },
      DAMAGE_PARTS,
    ],
  },
  {
    id: 'activity:save',
    label: 'Save',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'save',
    brewKeys: ['spell', 'monster'],
    summary: 'A saving throw, with damage and effects on a failure.',
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'save.ability',
        type: 'string[]',
        description: "The save's abilities.",
        from: 'savingThrow',
      },
      {
        path: 'save.dc.calculation',
        type: 'string',
        description:
          '"spellcasting" (a spell); for a creature, the ability that gives both its printed DC and its damage bonus (which then says `@mod`), else empty.',
      },
      {
        path: 'save.dc.formula',
        type: 'string',
        description:
          "Empty; a creature's printed DC, when no ability gives it.",
        from: 'entries ({@dc})',
      },
      {
        path: 'damage.onSave',
        type: '"half" | "none"',
        description:
          'Damage on a success. With nothing to roll, a spell writes it as its rules\' compendium does: "none" (2014), "half" (2024).',
        from: 'entries ("half as much")',
      },
      DAMAGE_PARTS,
    ],
  },
  {
    id: 'activity:damage',
    label: 'Damage',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'damage',
    brewKeys: ['spell', 'monster'],
    summary: 'Damage with no attack roll or save.',
    fields: [
      ...ACTIVITY_COMMON,
      { path: 'damage.critical.allow', type: 'boolean', description: 'false.' },
      { path: 'damage.critical.bonus', type: 'string', description: 'Empty.' },
      {
        path: 'name',
        type: 'string',
        description:
          'Absent; "Ongoing Damage" for what a creature\'s attack or save goes on dealing each turn.',
        from: 'entries ("takes N (roll) Type damage at the start of each of its turns")',
      },
      DAMAGE_PARTS,
    ],
  },
  {
    id: 'activity:heal',
    label: 'Heal',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'heal',
    brewKeys: ['spell', 'monster', 'item', 'baseitem'],
    summary: 'Healing.',
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'healing',
        type: 'DamagePart',
        description:
          'The roll, with "healing" or "temphp" as its type (see Damage part).',
        from: 'entries ({@dice}), miscTags HL',
        opaque: true,
      },
    ],
  },
  {
    id: 'activity:enchant',
    label: 'Enchant',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'enchant',
    brewKeys: ['magicvariant'],
    summary:
      "A generic magic variant's: it applies the variant's enchantment to an item the player owns that fits (decision 40).",
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'effects[].riders.activity',
        type: 'string[]',
        description:
          "Activities the enchantment adds to the item: the variant's cast activities, one per spell it casts, on the charges the enchantment gives the item or on their own uses, and those of its side data.",
        from: 'attachedSpells, foundryActivities',
      },
      {
        path: 'effects[].riders.effect',
        type: 'string[]',
        description:
          'Effects the enchantment adds to the item: what the variant gives its wielder (a resistance, the light it sheds), transferred while carried, and those of its side data.',
        from: 'resist, bonusSavingThrow, light, foundryEffects, …',
      },
      {
        path: 'effects[].riders.item',
        type: 'string[]',
        description: 'Empty.',
      },
      { path: 'enchant.identifier', type: 'string', description: 'Empty.' },
      {
        path: 'restrictions.allowMagical',
        type: 'boolean',
        description: 'false: only a mundane item.',
      },
      {
        path: 'restrictions.type',
        type: 'string',
        description: '"weapon", "equipment" or "consumable" (ammunition).',
        from: 'requires',
      },
      {
        path: 'restrictions.categories',
        type: 'string[]',
        description:
          'Its dnd5e types ("simpleM", "martialM", "light", "shield", "ammo"); empty for any of that kind.',
        from: 'requires',
      },
      {
        path: 'restrictions.properties',
        type: 'string[]',
        description: 'A property the item needs ("fin").',
        from: 'requires[].property',
      },
    ],
  },
  {
    id: 'activity:utility',
    label: 'Utility',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'utility',
    brewKeys: ['spell', 'monster'],
    summary: 'Using it with no roll, applying any effects.',
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'name',
        type: 'string',
        description: "The property's name, or what it does.",
      },
      { path: 'roll.formula', type: 'string', description: 'Empty.' },
      { path: 'roll.name', type: 'string', description: 'Empty.' },
      { path: 'roll.prompt', type: 'boolean', description: 'false.' },
      { path: 'roll.visible', type: 'boolean', description: 'false.' },
    ],
  },
  {
    id: 'activity:summon',
    label: 'Summon',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'summon',
    brewKeys: ['spell', 'classFeature', 'subclassFeature', 'monster'],
    summary:
      "Summoning creatures. Only from a file's side data (`foundrySpell`…, the import tool's format), which the export merges in as given, dnd5e's defaults filled; the text alone never makes one.",
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'name',
        type: 'string',
        description: 'As the side data names it.',
        from: 'foundry*.activities[].name',
      },
      {
        path: 'profiles',
        type: 'array',
        description: 'What it can summon, as the side data gives it.',
        from: 'foundry*.activities[].profiles',
      },
      {
        path: 'profiles[].uuid',
        type: 'string',
        description:
          'The creature. A tag ("@creature[Name|Source]") links the export\'s own actor, else the world\'s by name.',
        from: 'foundry*.activities[].profiles[].uuid',
      },
      {
        path: 'profiles[].count',
        type: 'number',
        description: 'How many.',
        from: 'foundry*.activities[].profiles[].count',
      },
      {
        path: 'match.proficiency',
        type: 'boolean',
        description: "The summons use the summoner's proficiency bonus.",
        from: 'foundry*.activities[].match',
      },
    ],
  },

  // Embedded
  {
    id: 'damagePart',
    label: 'Damage part',
    group: 'Embedded',
    document: 'DamageData',
    foundryType: 'damage part',
    brewKeys: ['spell'],
    summary: 'One roll of damage or healing in an activity.',
    fields: [
      {
        path: 'number',
        type: 'number | null',
        description:
          "How many dice; null for a flat amount, the amount as bonus (a creature's writes denomination 0, a spell's null, as each compendium does).",
        from: '{@damage}, {@dice}',
      },
      {
        path: 'denomination',
        type: 'number | null',
        description: 'The die.',
        from: '{@damage}, {@dice}',
      },
      {
        path: 'bonus',
        type: 'string',
        description:
          'A flat bonus; "@mod" in a creature\'s attack or save when it is that activity\'s ability modifier.',
        from: '{@damage}, {@dice}',
      },
      {
        path: 'types',
        type: 'string[]',
        description: 'Damage types, or "healing", or "temphp".',
        from: 'damageInflict',
      },
      {
        path: 'custom.enabled',
        type: 'boolean',
        description: 'true when the roll is a formula alone.',
      },
      {
        path: 'custom.formula',
        type: 'string',
        description:
          'That formula ("@mod": Temporary Hit Points equal to the spellcasting modifier); else empty.',
        from: 'entries',
      },
      {
        path: 'scaling.mode',
        type: '"" | "whole" | "half"',
        description:
          "How it grows: per slot level above the spell's, or a cantrip's character levels.",
        from: 'entriesHigherLevel ({@scaledamage}), scalingLevelDice',
      },
      {
        path: 'scaling.number',
        type: 'number | null',
        description: 'Dice added per step; null when a flat amount is.',
      },
      {
        path: 'scaling.formula',
        type: 'string',
        description:
          'A flat amount added per step ("The healing increases by 10 for each spell slot level"); else empty.',
        from: 'entriesHigherLevel',
      },
    ],
  },
  {
    id: 'activity:cast',
    label: 'Cast',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'cast',
    brewKeys: ['monster'],
    summary:
      "A creature casting a spell from the world's compendia (decision 38): dnd5e copies the spell onto the creature when it is cast.",
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'visibility.requireAttunement',
        type: 'boolean',
        description:
          'On an item a generic variant enchants: only whoever is attuned to it can cast it.',
        from: 'reqAttune',
      },
      {
        path: 'spell.uuid',
        type: 'string',
        description: "The spell in the world's compendia.",
        from: 'spellcasting ({@spell})',
      },
      {
        path: 'spell.level',
        type: 'number | null',
        description: 'The level it is cast at; null for a cantrip.',
        from: 'spellcasting ("level 5 version")',
      },
      {
        path: 'spell.properties',
        type: 'string[]',
        description: 'The components it does without ("material").',
        from: 'spellcasting.headerEntries ("requiring no Material components")',
      },
      {
        path: 'spell.spellbook',
        type: 'boolean',
        description: 'true: shown with its spells.',
      },
      {
        path: 'spell.ability',
        type: 'string',
        description: "Empty: the creature's spellcasting ability.",
      },
      {
        path: 'spell.challenge.attack',
        type: 'string | null',
        description:
          'The printed attack bonus, when its ability and proficiency would give another.',
        from: 'spellcasting.headerEntries ({@hit})',
      },
      {
        path: 'spell.challenge.save',
        type: 'string | null',
        description: 'The printed save DC, likewise.',
        from: 'spellcasting.headerEntries ({@dc})',
      },
      {
        path: 'spell.challenge.override',
        type: 'boolean',
        description: 'Whether either is set.',
      },
    ],
  },
  {
    id: 'activity:check',
    label: 'Check',
    group: 'Activities',
    document: 'Activity',
    foundryType: 'check',
    brewKeys: ['monster', 'item', 'baseitem'],
    summary:
      "An ability check against a DC: escaping a creature's grapple, or using a tool.",
    fields: [
      ...ACTIVITY_COMMON,
      {
        path: 'name',
        type: 'string',
        description:
          '"Escape Check", or a tool\'s uses at one DC ("Mend a Net/Weave a Snare").',
        from: 'entries ("Utilize:")',
      },
      {
        path: 'check.ability',
        type: 'string',
        description: "Empty for an escape (either skill); a tool's ability.",
        from: 'entries ("Ability:")',
      },
      {
        path: 'check.associated',
        type: 'string[]',
        description:
          '["acr", "ath"] for an escape: Acrobatics or Athletics; empty for a tool (its own proficiency).',
      },
      { path: 'check.dc.calculation', type: 'string', description: 'Empty.' },
      {
        path: 'check.dc.formula',
        type: 'string',
        description: 'The DC.',
        from: 'entries ("escape DC 13", "Utilize: … (DC 15)")',
      },
    ],
  },
  {
    id: 'vehicleStation',
    label: 'Vehicle station',
    group: 'Embedded',
    document: 'Item',
    foundryType: 'weapon',
    brewKeys: ['vehicle'],
    summary:
      'What is mounted on a vehicle, on its actor: a siege weapon when it makes an attack, else a piece of vehicle equipment (a helm, the sails). Its attack and saves use the printed numbers.',
    fields: [
      ...ITEM_COMMON.filter(
        (f) => !f.path.startsWith('flags.') && f.path !== 'img',
      ),
      {
        path: 'system.type.value',
        type: '"siege" | "vehicle"',
        description: 'A weapon, or equipment.',
      },
      {
        path: 'system.type.baseItem',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.quantity',
        type: 'number',
        description:
          'How many of it there are; its name says so too ("Ballistas (4)").',
        from: 'count',
      },
      {
        path: 'system.armor.value',
        type: 'number | null',
        description: 'Its Armor Class.',
        from: 'ac',
      },
      {
        path: 'system.hp.value',
        type: 'number | null',
        description: 'The same.',
        from: 'hp',
      },
      {
        path: 'system.hp.max',
        type: 'number | null',
        description: 'Its hit points.',
        from: 'hp',
      },
      {
        path: 'system.hp.dt',
        type: 'number | null',
        description: 'Its damage threshold.',
        from: 'dt',
      },
      {
        path: 'system.hp.conditions',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.crew.max',
        type: 'number | null',
        description: 'Who it takes to work it.',
        from: 'crew, name ("Requires 1 Crew")',
      },
      {
        path: 'system.crew.value',
        type: 'array',
        description: 'Empty.',
      },
      {
        path: 'system.cover',
        type: '0.5 | 0.75 | 1 | null',
        description: 'The cover it gives them.',
        from: 'name ("Grants Half Cover")',
      },
      {
        path: 'system.speed.value',
        type: 'number',
        description: 'A means of moving: how fast, at most.',
        from: 'movement[].speed',
      },
      {
        path: 'system.speed.conditions',
        type: 'string',
        description: 'All its speed line says.',
        from: 'movement[].speed',
      },
      {
        path: 'system.speed.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.price.value',
        type: 'number',
        description: 'What it costs.',
        from: 'costs',
      },
      {
        path: 'system.price.denomination',
        type: '"gp" | "sp" | "cp"',
        description: 'The coin.',
        from: 'costs',
      },
      {
        path: 'system.damage.base',
        type: 'DamagePart',
        description: "A weapon's first damage roll (see Damage part).",
        opaque: true,
        from: 'entries ({@h})',
      },
      {
        path: 'system.range.value',
        type: 'number | null',
        description: "A ranged attack's normal range.",
        from: 'entries',
      },
      {
        path: 'system.range.long',
        type: 'number | null',
        description: 'Its long range.',
        from: 'entries',
      },
      {
        path: 'system.range.reach',
        type: 'number | null',
        description: 'Reach, when it is more than 5 feet.',
        from: 'entries',
      },
      {
        path: 'system.range.units',
        type: 'string',
        description: '"ft".',
      },
      {
        path: 'system.properties',
        type: 'string[]',
        description: 'Empty.',
      },
      {
        path: 'system.uses.max',
        type: 'string',
        description: 'Empty, or its uses (as a creature feature).',
      },
      {
        path: 'system.uses.spent',
        type: 'number',
        description: '0.',
      },
      {
        path: 'system.uses.recovery',
        type: 'array',
        description: 'Empty, or how its uses come back.',
      },
      {
        path: 'system.activities',
        type: 'object',
        description: 'Empty for one that only moves or steers the vehicle.',
      },
      ACTIVITIES,
    ],
  },
  {
    id: 'monsterFeature',
    label: 'Creature feature',
    group: 'Embedded',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['monster', 'vehicle', 'trap', 'hazard', 'object'],
    summary:
      "A creature's (or vehicle's, or object's) trait or action, on its actor: a trait does nothing by itself; an action forces a save or is a utility; a legendary action spends legendary actions. A trap, hazard or object also has one with all its text, which side data gives its activities.",
    fields: [
      ...ITEM_COMMON.filter(
        (f) => !f.path.startsWith('flags.') && f.path !== 'img',
      ),
      { path: 'system.type.value', type: 'string', description: '"monster".' },
      { path: 'system.type.subtype', type: 'string', description: 'Empty.' },
      {
        path: 'system.properties',
        type: 'string[]',
        description: '["trait"] for a trait.',
        from: 'trait',
      },
      {
        path: 'system.uses.max',
        type: 'string',
        description:
          '"1" for a recharge, else its uses a day; empty without a limit.',
        from: 'name ({@recharge}, "(3/Day)")',
      },
      { path: 'system.uses.spent', type: 'number', description: '0.' },
      {
        path: 'system.uses.recovery',
        type: 'array',
        description: 'How its uses come back.',
        from: 'name',
      },
      {
        path: 'system.uses.recovery[].period',
        type: '"recharge" | "day"',
        description: 'A recharge roll, or each day.',
        from: 'name',
      },
      {
        path: 'system.uses.recovery[].formula',
        type: 'string',
        description: 'The lowest recharge roll ("5").',
        from: 'name ({@recharge 5})',
      },
      {
        path: 'system.uses.recovery[].type',
        type: 'string',
        description: '"recoverAll".',
      },
      {
        path: 'system.activities',
        type: 'object',
        description: 'Empty for a trait, which does nothing by itself.',
      },
      ACTIVITIES,
    ],
  },
  {
    id: 'naturalWeapon',
    label: 'Natural weapon',
    group: 'Embedded',
    document: 'Item',
    foundryType: 'weapon',
    brewKeys: ['monster'],
    summary:
      "A creature's attack (one that isn't a spell), on its actor: the weapon's damage is the first roll on a hit, and its attack activity adds the rest.",
    fields: [
      ...ITEM_COMMON.filter(
        (f) => !f.path.startsWith('flags.') && f.path !== 'img',
      ),
      {
        path: 'system.type.value',
        type: 'string',
        description:
          '"natural"; a weapon it carries is that weapon\'s category ("martialM").',
        from: 'gear, attachedItems, a "Special Equipment" trait',
      },
      {
        path: 'system.type.baseItem',
        type: 'string',
        description:
          'Empty; a weapon it carries is its base weapon ("longsword").',
      },
      {
        path: 'system.magicalBonus',
        type: 'number',
        description:
          "A carried weapon's: a \"+3\" weapon's bonus, taken off the stat block's attack and damage; else 0, so a linked magic weapon doesn't add its bonus again.",
        from: 'gear, attachedItems ("+3 rapier")',
      },
      {
        path: 'system.damage.base',
        type: 'DamagePart',
        description:
          "The first damage roll, its bonus beyond the attack ability's modifier (see Damage part).",
        from: 'entries ({@h})',
        opaque: true,
      },
      {
        path: 'system.range.value',
        type: 'number | null',
        description: "A ranged attack's normal range.",
        from: 'entries ("range 80/320 ft.")',
      },
      {
        path: 'system.range.long',
        type: 'number | null',
        description: 'Its long range.',
        from: 'entries',
      },
      {
        path: 'system.range.reach',
        type: 'number | null',
        description: 'Reach, when it is more than 5 feet.',
        from: 'entries ("reach 10 ft.")',
      },
      { path: 'system.range.units', type: 'string', description: '"ft".' },
      {
        path: 'system.damage.versatile',
        type: 'DamagePart',
        description:
          'Its damage "if used with two hands", when only the die differs. Left out when it has none.',
        from: 'entries ("or N (roll) Type damage if used with two hands")',
        opaque: true,
      },
      {
        path: 'system.properties',
        type: 'string[]',
        description: 'Empty, or ["ver"] with two-handed damage.',
      },
      { path: 'system.equipped', type: 'boolean', description: 'true.' },
      { path: 'system.proficient', type: 'number', description: '1.' },
      {
        path: 'system.uses.max',
        type: 'string',
        description: 'Empty, or its uses (as a creature feature).',
      },
      { path: 'system.uses.spent', type: 'number', description: '0.' },
      {
        path: 'system.uses.recovery',
        type: 'array',
        description: 'Empty, or how its uses come back.',
      },
      {
        path: 'system.quantity',
        type: 'number',
        description: 'How many it carries, when it is gear.',
        from: 'gear[].quantity',
      },
      {
        path: 'flags.foundry-homebrew-bridge.compendiumSource',
        type: 'string',
        description:
          "When the creature's gear has it (decision 38): the compendium weapon the bridge copies in its place.",
        from: 'gear',
      },
      {
        path: 'flags.foundry-homebrew-bridge.keep',
        type: 'string[]',
        description:
          'What the copy keeps from the stat block: its name, text, attack, uses and damage dice.',
      },
      ACTIVITIES,
    ],
  },
  {
    id: 'gearItem',
    label: 'Gear',
    group: 'Embedded',
    document: 'Item',
    foundryType: 'equipment',
    brewKeys: ['monster'],
    summary:
      "Something a creature carries that it doesn't attack with (armor, a shield, a tool), named after the world's compendium item (decision 38): the bridge writes that item onto the creature.",
    fields: [
      ITEM_COMMON[0],
      {
        path: 'name',
        type: 'string',
        description: "The compendium item's name.",
        from: 'gear',
      },
      {
        path: 'type',
        type: 'string',
        description: 'The compendium item\'s type: "equipment", "loot"…',
      },
      {
        path: 'system.quantity',
        type: 'number',
        description: 'How many it carries.',
        from: 'gear[].quantity',
      },
      { path: 'system.equipped', type: 'boolean', description: 'true.' },
      {
        path: 'flags.foundry-homebrew-bridge.compendiumSource',
        type: 'string',
        description: 'The compendium item the bridge copies.',
        from: 'gear',
      },
      {
        path: 'flags.foundry-homebrew-bridge.keep',
        type: 'string[]',
        description: "Empty: all of it is the compendium's.",
      },
    ],
  },
  {
    id: 'activeEffect',
    label: 'Active effect',
    group: 'Embedded',
    document: 'ActiveEffect',
    foundryType: 'base',
    brewKeys: ['spell'],
    summary:
      "A condition an activity applies to its targets, or an item's bonuses: transferred to whoever carries the item (+1 to AC), or applied by the activity that uses it up (a potion). Foundry 14's shape (decision 42). A file's side data (`effects`, `foundryEffects`) comes in this shape too: an old `changes[].mode` (0–5 or its name) is the change `type`, and its `foundryId` padded with \"x\" is the `_id`.",
    fields: [
      {
        path: '_id',
        type: 'string',
        description:
          'Stable: from its owner\'s id and the condition (or "bonuses").',
      },
      {
        path: 'name',
        type: 'string',
        description: "The condition's name, or the item's.",
        from: 'conditionInflict, name',
      },
      {
        path: 'img',
        type: 'string',
        description: "The condition's icon, when the world has one.",
      },
      {
        path: 'statuses',
        type: 'string[]',
        description: 'The condition.',
        from: 'conditionInflict',
      },
      {
        path: 'type',
        type: 'string',
        description:
          '"base"; "enchantment" for what a generic magic variant does to the item it enchants (decision 40), and for what a lineage changes on a trait (a ModifyItem\'s).',
      },
      {
        path: 'duration.value',
        type: 'number',
        description:
          'How long an applied effect lasts, when the text says: a potion\'s "for 1 hour" is 1.',
        from: 'entries',
      },
      {
        path: 'duration.units',
        type: 'string',
        description:
          'Its unit: "rounds", "minutes", "hours", "days"; "seconds" with an `expiry` for one that ends with a turn.',
        from: 'entries',
      },
      {
        path: 'system.magical',
        type: 'boolean',
        description:
          "A magic item's effect: true, so an antimagic field stops it. A lineage's enchantment: false (it isn't magic the item gains).",
      },
      {
        path: 'description',
        type: 'html',
        description:
          'A lineage\'s enchantment: what it changes ("Your Breath Weapon deals Acid damage.").',
      },
      {
        path: 'system.changes',
        type: 'array',
        description:
          "What it changes on the actor: empty for a condition; an item's bonuses otherwise.",
        from: 'bonusAc, bonusSavingThrow, bonusAbilityCheck, bonusSpellAttack, bonusSpellSaveDc, ability, resist, immune, vulnerable, conditionImmune, modifySpeed',
      },
      {
        path: 'system.changes[].key',
        type: 'string',
        description:
          'The actor field, in dnd5e 6\'s keys: "system.attributes.ac.bonus", "system.rolls.ability.save.bonus", "system.rolls.attack.msak.bonus", "system.abilities.con.value", "system.traits.dr.value", "system.attributes.movement.speeds.fly", "token.light.bright"…; for an enchantment, the item field: "name" ("+1 {}", where {} is the item\'s own), "system.magicalBonus", "system.rarities", "system.description.value", "system.properties" ("mgc"), "system.attunement", "system.price.value", "system.strength", "system.uses.max" and "system.uses.recovery" (the variant\'s charges), "activities[attack].attack.bonus" (a bonus to attack rolls alone), "system.damage.base…", "system.armor.value", "system.weight.value", "system.proficient" and any field its side data sets; a lineage\'s, "system.damage.types" (the trait\'s damage type).',
      },
      {
        path: 'system.changes[].value',
        type: 'string',
        description:
          'The amount ("+1"), score ("19"), damage type ("cold") or formula ("@attributes.movement.walk"); for an enchantment\'s "system.uses.recovery", the list of recoveries.',
      },
      {
        path: 'system.changes[].value[].period',
        type: 'string',
        description:
          'When the charges an enchantment gives come back ("dawn", "lr"…).',
        from: 'recharge',
      },
      {
        path: 'system.changes[].value[].type',
        type: 'string',
        description: '"recoverAll", or "formula" with how many.',
        from: 'rechargeAmount',
      },
      {
        path: 'system.changes[].type',
        type: 'string',
        description:
          '"add", "upgrade" (raise to at least: a score an item sets), "downgrade", "override" or "multiply".',
      },
      {
        path: 'system.changes[].phase',
        type: 'string',
        description: '"initial", as the compendia write it.',
      },
      {
        path: 'system.changes[].priority',
        type: 'null',
        description: "null: Foundry's order for the change type.",
      },
      {
        path: 'transfer',
        type: 'boolean',
        description:
          "true for an item's bonuses while carried; false for a condition and for what a used-up item applies.",
      },
      {
        path: 'disabled',
        type: 'boolean',
        description:
          'false; true for an enchantment, which waits on its item until an enchant activity applies it.',
      },
    ],
  },
  {
    id: 'rollTable',
    label: 'Roll table',
    group: 'Documents',
    document: 'RollTable',
    foundryType: 'base',
    brewKeys: ['table', 'tableGroup', 'deck'],
    summary:
      "A roll table, as dnd5e's `tables` and `tables24` have them: the file's tables, each table of a group (\"Group: Caption\"), the roll tables inside its records and books (named by their caption, else their record), and its decks (a result per card, linking the card's page).",
    fields: [
      {
        path: '_id',
        type: 'string',
        description:
          "Stable: from the table's (or deck's) source and name, so a `{@table}` link anywhere in the file finds it.",
      },
      {
        path: 'name',
        type: 'string',
        description: 'The name, else the caption.',
        from: 'name, caption',
      },
      {
        path: 'img',
        type: 'string',
        description: "dnd5e's dice (a deck: cards).",
      },
      {
        path: 'description',
        type: 'html',
        description:
          "Text around the table (its intro, outro and footnotes); a deck's own text.",
        from: 'intro, outro, footnotes, entries',
      },
      {
        path: 'formula',
        type: 'string',
        description:
          'The dice from the first column\'s label ("1d100", "2d6+1"); a deck rolls one face per card ("1d22").',
        from: 'colLabels[0]',
      },
      {
        path: 'replacement',
        type: 'boolean',
        description:
          "true: a result can come up again, as in dnd5e's tables and its deck.",
      },
      {
        path: 'displayRoll',
        type: 'boolean',
        description: 'true: the roll shows in chat.',
      },
      {
        path: 'results',
        type: 'TableResult[]',
        description: 'One per row (see Table result).',
        from: 'rows, cards',
        opaque: true,
      },
      {
        path: 'flags.foundry-homebrew-bridge.source',
        type: 'string',
        description: "The record's source.",
        from: 'source',
      },
      {
        path: 'flags.foundry-homebrew-bridge.name',
        type: 'string',
        description: "The table's name.",
        from: 'name',
      },
      {
        path: 'flags.foundry-homebrew-bridge.page',
        type: 'string',
        description: 'The page, when the record has one.',
        from: 'page',
      },
      {
        path: 'flags.foundry-homebrew-bridge.exporter',
        type: 'string',
        description: '"table@1" or "deck@1".',
      },
    ],
  },
  {
    id: 'tableResult',
    label: 'Table result',
    group: 'Embedded',
    document: 'TableResult',
    foundryType: 'text | document',
    brewKeys: ['table', 'tableGroup', 'deck'],
    summary:
      'One row of a roll table, or one card of a deck: the rolls that give it and its text, or a link to the record it names.',
    fields: [
      {
        path: '_id',
        type: 'string',
        description: "Stable: from the table's id and the row's place.",
      },
      {
        path: 'type',
        type: '"text" | "document"',
        description:
          '"document" when the row is only a record (a spell, item, creature, feat…) the export\'s or the world\'s compendia have, and for a card (its page); "text" otherwise.',
      },
      {
        path: 'name',
        type: 'string',
        description: "A document's name or a card's; empty for a text row.",
      },
      {
        path: 'img',
        type: 'string',
        description:
          "dnd5e's dice; a card's face when it has a URL (see the card's page).",
      },
      {
        path: 'description',
        type: 'html',
        description:
          'The row\'s cells after the roll, joined with " | " (as dnd5e joins them), with links to the file\'s own records, tables, rules and books; empty for a document row.',
        from: 'rows[][1…]',
      },
      {
        path: 'documentUuid',
        type: 'string',
        description:
          "The compendium document a document row links to; a card's page in its deck's journal entry (`Compendium.<pack>.JournalEntry.<id>.JournalEntryPage.<id>`).",
      },
      {
        path: 'range',
        type: '[number, number]',
        description:
          'The lowest and highest roll that gives it: "01–04" is [1, 4], "91–00" [91, 100], "13+" up to the formula\'s highest. A row with no roll ("—") is left out, noted.',
        from: 'rows[][0]',
      },
      {
        path: 'weight',
        type: 'number',
        description: 'How many rolls it covers (a card: how many copies).',
      },
      { path: 'drawn', type: 'boolean', description: 'false.' },
      { path: 'flags', type: 'object', description: 'Empty.' },
    ],
  },
  {
    id: 'journalEntry',
    label: 'Journal entry',
    group: 'Documents',
    document: 'JournalEntry',
    foundryType: 'base',
    brewKeys: [
      'variantrule',
      'condition',
      'disease',
      'status',
      'action',
      'cult',
      'deity',
      'language',
      'itemGroup',
      'book',
      'bookData',
      'adventure',
      'adventureData',
      'spellList',
      'card',
    ],
    summary:
      "A deck's cards: one entry per deck, named for it, a text page per card in deck order, which the deck's roll table results link. Spell lists: one entry, a spell list page per record that adds spells to a class's list (`additionalSpells` `expanded`). Rules and books, as dnd5e's `rules` and `content24` have them. Rules: one entry for each kind the file has (Conditions, Diseases, Statuses, Rules, Actions, Cults, Deities, Languages, Item Groups), a page per record. Books and adventures, as dnd5e's and the 2024 core rules' module have them: a folder per chapter holding the chapter's entry and an entry per top-level section, a text page per subsection, smaller sections as headings inside the page, flagged for dnd5e's table of contents (the compendium's own flag `dnd5e.display` is \"table-of-contents\"); `{@book}`, `{@adventure}` and `{@area}` links become links to the entry, page and heading.",
    fields: [
      {
        path: '_id',
        type: 'string',
        description:
          "Stable: from the kind (rules), the book's id and the chapter's and section's places, or the deck's source and name.",
      },
      {
        path: 'name',
        type: 'string',
        description:
          'The kind ("Conditions"), the chapter\'s name ("Book: Chapter" when a file has several books), or the section\'s.',
        from: 'contents[].name, data[].name',
      },
      {
        path: 'folder',
        type: 'string',
        description:
          "A book's entry: the id of its chapter's folder inside the compendium (inside the book's folder when a file has several books).",
      },
      {
        path: 'pages',
        type: 'JournalEntryPage[]',
        description: 'Its pages (see Journal page).',
        from: 'entries, data[].entries',
        opaque: true,
      },
      {
        path: 'sort',
        type: 'number',
        description:
          "A book's entry: its place in its chapter's folder (the chapter's entry first).",
      },
      {
        path: 'flags.foundry-homebrew-bridge.kind',
        type: 'string',
        description: 'Rules: which kind ("condition", "variantrule").',
      },
      {
        path: 'flags.foundry-homebrew-bridge.exporter',
        type: 'string',
        description:
          '"rules@1", "book@2", "adventure@2", "spell-lists@1" or "deck-cards@1".',
      },
      {
        path: 'flags.foundry-homebrew-bridge.source',
        type: 'string',
        description: "A book's or deck's source.",
        from: 'source',
      },
      {
        path: 'flags.foundry-homebrew-bridge.book',
        type: 'string',
        description: "The book's id.",
        from: 'id',
      },
      {
        path: 'flags.foundry-homebrew-bridge.chapter',
        type: 'number',
        description: "The chapter's place in the book's `data`.",
      },
      {
        path: 'flags.foundry-homebrew-bridge.section',
        type: 'number',
        description: "A section's entry: the section's place in its chapter.",
      },
      {
        path: 'flags.dnd5e.type',
        type: 'string',
        description:
          'For dnd5e\'s table of contents: "chapter" for a chapter\'s entry, "special" for a section\'s.',
      },
      {
        path: 'flags.dnd5e.position',
        type: 'number',
        description:
          "A chapter's place in the compendium's table of contents, from 1 (each book's chapters after the earlier books').",
      },
      {
        path: 'flags.dnd5e.title',
        type: 'string',
        description:
          'A chapter\'s name in the table of contents, numbered as the book\'s contents number it ("Ch. 1: …", "App. A: …").',
        from: 'contents[].ordinal',
      },
      {
        path: 'flags.dnd5e.showPages',
        type: 'boolean',
        description: 'true: the table of contents lists its pages.',
      },
      {
        path: 'flags.dnd5e.append',
        type: 'number',
        description:
          "A section's entry: its chapter's position, so the table of contents lists it under the chapter.",
      },
      {
        path: 'flags.dnd5e.order',
        type: 'number',
        description:
          "A section's entry: its place under the chapter, after the chapter's own pages (their `sort`).",
      },
      {
        path: 'flags.dnd5e.navigation',
        type: 'object',
        description: 'Empty for a book of one entry.',
      },
      {
        path: 'flags.dnd5e.navigation.previous',
        type: 'string',
        description:
          "The entry before it in reading order, for dnd5e's journal sheet.",
      },
      {
        path: 'flags.dnd5e.navigation.next',
        type: 'string',
        description: 'The entry after it.',
      },
    ],
  },
  {
    id: 'journalPage',
    label: 'Journal page',
    group: 'Embedded',
    document: 'JournalEntryPage',
    foundryType: 'text | rule | spells',
    brewKeys: [
      'variantrule',
      'condition',
      'disease',
      'status',
      'action',
      'cult',
      'deity',
      'language',
      'itemGroup',
      'book',
      'adventure',
      'spellList',
      'card',
    ],
    summary:
      'A card as a "text" page: its face (when it has a URL) over its text, as the site\'s card shows it. A rule (a condition, disease, status, variant rule or action) as a "rule" page, so dnd5e\'s rule tooltips find it; a cult, a deity, a language or an item group as a "text" page led by its facts, as the site\'s card has them; a book\'s subsection as a "text" page; the spells a record adds to a class\'s list as a dnd5e "spells" page (dnd5e uses it once it\'s registered).',
    fields: [
      {
        path: '_id',
        type: 'string',
        description:
          "Stable: from the kind and the record's source and name (a deity's pantheon too), the book, chapter, section and subsection, or the deck and the card.",
      },
      {
        path: 'name',
        type: 'string',
        description:
          "The record's name, or the subsection's (text before a section's first subsection: the section's; before a chapter's first section: the chapter's).",
        from: 'name',
      },
      {
        path: 'type',
        type: '"rule" | "text" | "spells"',
        description:
          'Rules and actions are "rule"; books, cards, cults, deities, languages and item groups "text"; spell lists "spells".',
      },
      {
        path: 'system.type',
        type: 'string',
        description:
          'A rule page: "condition" for a condition, "rule" otherwise. A spell list: whose list ("subclass", "class", "race", "background", "other" for feats and optional features); "class" for a homebrew class\'s own list, so a choice restricted to "class:<identifier>" offers its spells.',
      },
      {
        path: 'system.identifier',
        type: 'string',
        description:
          'A spell list: its owner\'s identifier, as its item has it (a subclass\'s full name without "of" and "the", "path-deep").',
        from: 'name',
      },
      {
        path: 'system.grouping',
        type: 'string',
        description: 'A spell list: "level".',
      },
      {
        path: 'system.description.value',
        type: 'html',
        description: 'A spell list: empty.',
      },
      {
        path: 'system.spells',
        type: 'string[]',
        description:
          "A spell list: the spells' UUIDs, in the world's compendia or the export's Spells compendium. A homebrew class's own list: the spells its `classSpells` names and the file's spells whose `classes.fromClassList` names it.",
        from: 'additionalSpells[].expanded, classSpells, classes.fromClassList',
      },
      {
        path: 'system.unlinkedSpells[]._id',
        type: 'string',
        description:
          'A spell no compendium has: stable, from the list and the name.',
      },
      {
        path: 'system.unlinkedSpells[].identifier',
        type: 'string',
        description: 'Its name as an identifier.',
      },
      {
        path: 'system.unlinkedSpells[].name',
        type: 'string',
        description: 'Its name.',
        from: 'additionalSpells[].expanded',
      },
      {
        path: 'system.unlinkedSpells[].system.level',
        type: 'number | null',
        description: 'Its spell level, when the list gives it ("s1").',
        from: 'additionalSpells[].expanded (s1…s9)',
      },
      {
        path: 'system.unlinkedSpells[].system.school',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.unlinkedSpells[].source',
        type: 'object',
        description: 'Empty.',
      },
      { path: 'system.tooltip', type: 'html', description: 'Empty.' },
      { path: 'title.show', type: 'boolean', description: 'true.' },
      { path: 'title.level', type: 'number', description: '1.' },
      { path: 'text.format', type: 'number', description: '1 (HTML).' },
      {
        path: 'text.content',
        type: 'html',
        description:
          "The text, as HTML in the official compendia's style; a book's smaller sections as <h2> and <h3> (Foundry anchors them by their text). Tags naming the file's own records (spells, items, creatures, feats, species, classes…) link into the export's compendium for that type; others into the world's compendia when they have them. Its lore comes after the text. Pictures stand where the text shows them, once copied into Foundry; one with no web address, and a stat block that links nowhere, are left out, noted. A card's face is a picture before its text, when it has a URL (a web address, or a site path the caller hosts); else left out, noted.",
        from: 'entries',
      },
      { path: 'sort', type: 'number', description: 'Its place in the entry.' },
      {
        path: 'flags.foundry-homebrew-bridge.source',
        type: 'string',
        description: "A rule's or card's source.",
        from: 'source',
      },
      {
        path: 'flags.foundry-homebrew-bridge.name',
        type: 'string',
        description: "A rule's or card's name.",
        from: 'name',
      },
      {
        path: 'flags.foundry-homebrew-bridge.page',
        type: 'string',
        description: "A rule's or card's page, when it has one.",
        from: 'page',
      },
    ],
  },
];

export const FOUNDRY_SCHEMA_GROUPS: FoundrySchemaGroup[] = [
  'Items',
  'Actors',
  'Documents',
  'Advancement',
  'Activities',
  'Embedded',
];

/** The Foundry type a homebrew JSON type exports to (its main document). */
export const foundrySchemaFor = (
  brewKey: string,
): FoundrySchemaType | undefined =>
  FOUNDRY_SCHEMA.find(
    (t) =>
      (t.group === 'Items' ||
        t.group === 'Actors' ||
        t.group === 'Documents') &&
      t.brewKeys.includes(brewKey),
  );

// --- Walking documents -------------------------------------------------------

type Raw = Record<string, unknown>;

/**
 * Every leaf field of a document as a reference path: map keys become their
 * placeholder, array items `[]`. Empty objects and arrays count as leaves.
 */
export function fieldPaths(
  data: unknown,
  maps: Record<string, string> = {},
): string[] {
  const out = new Set<string>();
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      if (node.some((x) => x && typeof x === 'object' && !Array.isArray(x)))
        node.forEach((x) => walk(x, `${path}[]`));
      else out.add(path);
      return;
    }
    if (node && typeof node === 'object') {
      const keys = Object.keys(node);
      if (!keys.length) out.add(path);
      for (const k of keys) {
        const key = maps[path] ?? k;
        walk((node as Raw)[k], path ? `${path}.${key}` : key);
      }
      return;
    }
    out.add(path);
  };
  walk(data, '');
  return [...out];
}

/** The fields of `data` the reference for `type` doesn't describe. */
export function undocumentedFields(
  type: FoundrySchemaType,
  data: unknown,
): string[] {
  const maps = {
    'system.activities': '<id>',
    'system.advancement': '<id>',
    ...type.maps,
  };
  const exact = new Set(type.fields.map((f) => f.path));
  const opaque = type.fields.filter((f) => f.opaque).map((f) => f.path);
  return fieldPaths(data, maps).filter(
    (p) =>
      !exact.has(p) &&
      !opaque.some((o) => p.startsWith(`${o}.`) || p.startsWith(`${o}[]`)),
  );
}

// --- Examples ----------------------------------------------------------------

/**
 * The sample records exported, and each reference type's example from them:
 * an item type's first document, an advancement's or activity's first entry,
 * a damage part's first roll, an effect's first effect.
 */
export function foundrySchemaExamples(): Map<string, unknown[]> {
  const exported = exportForFoundry(SAMPLE_BREW, {
    source: brewSource(SAMPLE_BREW),
    rules: brewRules(SAMPLE_BREW),
    packs: {
      spell: 'world.sample-book-spells',
      class: 'world.sample-book-classes',
      feat: 'world.sample-book-feats',
      background: 'world.sample-book-backgrounds',
      race: 'world.sample-book-species',
      table: 'world.sample-book-tables',
      variantrule: 'world.sample-book-rules',
      deck: 'world.sample-book-decks',
      book: 'world.sample-book-books',
    },
    // One spell in the world's compendia, so a creature both links one
    // (a cast activity) and carries a copy of another (decision 38).
    world: {
      compendium: [
        {
          uuid: `Compendium.world.sample-gear.Item.${stableId('sample:cutlass')}`,
          name: 'Cutlass',
          type: 'weapon',
          packageType: 'world',
        },
        {
          uuid: `Compendium.world.sample-gear.Item.${stableId('sample:buckler')}`,
          name: 'Buckler',
          type: 'equipment',
          packageType: 'world',
        },
        {
          uuid: `Compendium.world.sample-book-spells.Item.${stableId('spell:SampleBook:Breaking Swell')}`,
          name: 'Breaking Swell',
          type: 'spell',
          level: 3,
          packageType: 'world',
        },
      ],
    },
  });
  const out = new Map<string, unknown[]>();
  const add = (id: string, x: unknown) =>
    out.set(id, [...(out.get(id) ?? []), x]);
  for (const pack of exported.packs)
    for (const doc of pack.documents) {
      const d: Raw = doc.data;
      // Roll tables and journal entries, and what they hold.
      if (pack.documentName === 'RollTable') {
        add('rollTable', d);
        for (const r of (d.results as unknown[] | undefined) ?? [])
          add('tableResult', r);
        continue;
      }
      if (pack.documentName === 'JournalEntry') {
        add('journalEntry', d);
        for (const p of (d.pages as unknown[] | undefined) ?? [])
          add('journalPage', p);
        continue;
      }
      const system = (d.system ?? {}) as Raw;
      // A feat and a class feature are both dnd5e feats: the pack tells them apart.
      const candidates = FOUNDRY_SCHEMA.filter(
        (t) =>
          (t.group === 'Items' || t.group === 'Actors') &&
          t.foundryType === d.type,
      );
      const item =
        candidates.find((t) => t.brewKeys.includes(pack.key)) ?? candidates[0];
      if (item) add(item.id, d);
      for (const a of Object.values(
        (system.advancement ?? {}) as Record<string, Raw>,
      ))
        add(`advancement:${String(a.type)}`, a);
      for (const a of Object.values(
        (system.activities ?? {}) as Record<string, Raw>,
      )) {
        add(`activity:${String(a.type)}`, a);
        const damage = (a.damage as Raw | undefined)?.parts as
          unknown[] | undefined;
        for (const part of damage ?? []) add('damagePart', part);
        if (a.healing) add('damagePart', a.healing);
      }
      for (const e of (d.effects as unknown[] | undefined) ?? [])
        add('activeEffect', e);
      // An actor's items, and what they do.
      for (const i of (d.items as Raw[] | undefined) ?? []) {
        const kind = ((i.system as Raw).type as Raw | undefined)?.value;
        add(
          kind === 'siege' || kind === 'vehicle'
            ? 'vehicleStation'
            : i.type === 'weapon'
              ? 'naturalWeapon'
              : i.type === 'spell'
                ? 'spell'
                : i.type === 'feat'
                  ? 'monsterFeature'
                  : 'gearItem',
          i,
        );
        const base = ((i.system as Raw).damage as Raw | undefined)?.base;
        if (base) add('damagePart', base);
        for (const a of Object.values(
          ((i.system as Raw).activities ?? {}) as Record<string, Raw>,
        )) {
          add(`activity:${String(a.type)}`, a);
          for (const part of ((a.damage as Raw | undefined)?.parts as
            unknown[] | undefined) ?? [])
            add('damagePart', part);
        }
      }
    }
  return out;
}
