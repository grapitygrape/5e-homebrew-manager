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
  'Items' | 'Actors' | 'Advancement' | 'Activities' | 'Embedded';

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
    description: "Art, when the export has some; dnd5e's default otherwise.",
  },
  {
    path: 'system.description.value',
    type: 'html',
    description:
      "The text, as HTML in the official compendia's style: inline tags become text or roll links.",
    from: 'entries',
  },
  { path: 'system.description.chat', type: 'html', description: 'Empty.' },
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

/** An item type's fields: the shared ones, unless the type describes one its own way. */
const itemFields = (own: FoundryField[]): FoundryField[] => [
  ...ITEM_COMMON.filter((c) => !own.some((f) => f.path === c.path)),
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
    description: "Stable: from its owner's id and its place.",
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
    description: '"inst": the item\'s duration applies.',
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
    description: '"recoverAll".',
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
    description: 'How many.',
    from: 'quantity',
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
    description: 'Charges; "1" for a consumable; empty otherwise.',
    from: 'charges',
  },
  { path: 'system.uses.spent', type: 'number', description: '0.' },
  {
    path: 'system.uses.recovery',
    type: 'array',
    description: "When charges come back; empty when they don't.",
  },
  {
    path: 'system.uses.recovery[].period',
    type: '"dawn" | "dusk" | "day" | "sr" | "lr"',
    description: 'At dawn, dusk, midnight, or on a short or long rest.',
    from: 'recharge',
  },
  {
    path: 'system.uses.recovery[].type',
    type: '"formula" | "recoverAll"',
    description: 'Some of them, or all.',
    from: 'rechargeAmount',
  },
  {
    path: 'system.uses.recovery[].formula',
    type: 'string',
    description: 'How many come back ("1d6 + 1").',
    from: 'rechargeAmount',
  },
];

const ITEM_BASE: FoundryField = {
  path: 'system.type.baseItem',
  type: 'string',
  description:
    'dnd5e\'s id for the base weapon, armor or tool ("longsword", "halfplate", "thief"), which proficiency goes by; empty for one dnd5e doesn\'t know.',
  from: 'baseItem, name',
};

const ITEM_BONUS: FoundryField = {
  path: 'system.magicalBonus',
  type: 'number | null',
  description: 'A magic bonus to attack and damage rolls.',
  from: 'bonusWeapon',
};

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
        path: 'system.skills.<skill>.bonuses.check',
        type: 'string',
        description: 'What the printed bonus adds beyond that, when anything.',
        from: 'skill',
      },
      {
        path: 'system.skills.<skill>.bonuses.passive',
        type: 'string',
        description: 'Empty.',
      },
      {
        path: 'system.attributes.ac.calc',
        type: '"natural" | "flat" | "default"',
        description:
          '"natural" for natural armor, else "flat" with the printed value ("default" when there is none).',
        from: 'ac',
      },
      {
        path: 'system.attributes.ac.flat',
        type: 'number',
        description: 'The Armor Class.',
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
        description: 'Any sense line that is more than a range, as printed.',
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
        description: 'The Challenge Rating as a number (0.25).',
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
        description: 'Empty.',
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
      {
        path: 'prototypeToken.name',
        type: 'string',
        description: 'The name.',
        from: 'name',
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
        description: 'How many.',
        from: 'entries',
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
        description: 'The area\'s shape: "sphere", "cone", "line", "cube"…',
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
        description: "A line's width.",
        from: 'entries',
      },
      {
        path: 'system.target.template.height',
        type: 'string',
        description: "A cylinder's height.",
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
        description: 'The short name as a slug ("deep").',
        from: 'shortName',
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
      "A class or subclass feature, granted by its class's or subclass's advancement. Features it refers to are written into its text.",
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
      {
        path: 'system.uses.max',
        type: 'string',
        description: 'Empty (not carried over yet).',
      },
      { path: 'system.uses.spent', type: 'number', description: '0.' },
      { path: 'system.uses.recovery', type: 'array', description: 'Empty.' },
      {
        path: 'system.activities',
        type: 'object',
        description: "Empty: features' activities aren't carried over yet.",
      },
      {
        path: 'system.advancement',
        type: 'object',
        description: "Empty: features' own advancement isn't carried over yet.",
      },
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
    brewKeys: ['class', 'subclass', 'background'],
    summary: "The features a level grants, or a background's feat.",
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
          "null for features and feats; how granted spells are cast for a species' lineage (its `additionalSpells`).",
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
      "Proficiencies: saves, skills, weapons, armor, tools and languages, granted or chosen. Keys are dnd5e's: `skills:ath`, `weapon:mar:rapier`, `tool:art:smith`; a pool ends in `*`.",
    fields: [
      ...ADVANCEMENT_COMMON,
      { path: 'configuration.mode', type: 'string', description: '"default".' },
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
    brewKeys: ['race'],
    summary:
      'A choice of one item from a pool: a species\' lineage ("Choose Elven Lineage"), from its versions on the site.',
    maps: { 'configuration.choices': '<level>' },
    fields: [
      ...ADVANCEMENT_COMMON,
      {
        path: 'configuration.allowDrops',
        type: 'boolean',
        description: 'true.',
      },
      {
        path: 'configuration.choices.<level>.count',
        type: 'number',
        description: '1: one lineage.',
      },
      {
        path: 'configuration.choices.<level>.replacement',
        type: 'boolean',
        description: 'false.',
      },
      {
        path: 'configuration.pool[].uuid',
        type: 'string',
        description: 'A lineage in the same compendium.',
        from: '_versions',
      },
      {
        path: 'configuration.restriction.type',
        type: 'string',
        description: '"race".',
      },
      {
        path: 'configuration.restriction.subtype',
        type: 'string',
        description: '"lineage".',
      },
      {
        path: 'configuration.restriction.list',
        type: 'string[]',
        description: 'Empty.',
      },
      { path: 'configuration.sorting', type: 'string', description: '"a".' },
      { path: 'configuration.spell', type: 'null', description: 'null.' },
      { path: 'configuration.type', type: 'string', description: '"feat".' },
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

  // Activities
  // Items (decision 36, F4): base items and items
  {
    id: 'weapon',
    label: 'Weapon',
    group: 'Items',
    document: 'Item',
    foundryType: 'weapon',
    brewKeys: ['item', 'baseitem'],
    summary:
      'A weapon, with an attack activity; its damage, range, properties and mastery come from the record (a specific item from its base item).',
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
    brewKeys: ['item', 'baseitem'],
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
        path: 'system.capacity.type',
        type: 'string',
        description: '"weight".',
      },
      {
        path: 'system.capacity.value',
        type: 'number | null',
        description: 'Pounds it holds; null when the record gives none.',
        from: 'containerCapacity.weight',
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
      'A species, the way dnd5e\'s 2024 compendium writes one: its size, speeds, senses and creature type, its ability scores and proficiencies as advancement, and an ItemGrant of its traits, each a feat in the same compendium. A subrace is merged into its race, as the site lists them ("Dwarf (Hill)").',
    fields: itemFields([
      {
        path: 'system.description.value',
        type: 'html',
        description:
          'The text before its first trait; each trait is its own document.',
        from: 'entries',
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
      'One of a species\' traits ("Stonecunning"), a feat of type "race" its species grants. Every named entry is one, except the ones the species\' fields carry or that only describe (Age, Size, Speed, Languages, and Darkvision when the species gives its range). A lineage (subtype "lineage") is written the same way from a version on the site: what it changes, its spells granted, its species needed.',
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
          'Empty, or (2024) the proficiencies and resistances it gives, and the choice of lineage on the trait the lineages change.',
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
          'Empty: the spellcasting ability (a spell), or the weapon\'s; "str" or "dex" when that is what gives a creature\'s printed bonus.',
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
          "Melee or ranged; empty for a creature's weapon, which says.",
        from: 'spellAttack, entries ({@atkr})',
      },
      {
        path: 'attack.type.classification',
        type: 'string',
        description: '"spell"; empty for a creature\'s weapon.',
      },
      { path: 'damage.critical.bonus', type: 'string', description: 'Empty.' },
      { path: 'damage.includeBase', type: 'boolean', description: 'true.' },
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
          '"spellcasting" (a spell); empty for a creature, whose DC is printed.',
      },
      {
        path: 'save.dc.formula',
        type: 'string',
        description: "Empty; a creature's printed DC.",
        from: 'entries ({@dc})',
      },
      {
        path: 'damage.onSave',
        type: '"half" | "none"',
        description: 'Damage on a success.',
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
        description: 'The roll, with "healing" as its type (see Damage part).',
        from: 'entries ({@dice}), miscTags HL',
        opaque: true,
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
      { path: 'roll.formula', type: 'string', description: 'Empty.' },
      { path: 'roll.name', type: 'string', description: 'Empty.' },
      { path: 'roll.prompt', type: 'boolean', description: 'false.' },
      { path: 'roll.visible', type: 'boolean', description: 'false.' },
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
        type: 'number',
        description: 'How many dice.',
        from: '{@damage}, {@dice}',
      },
      {
        path: 'denomination',
        type: 'number',
        description: 'The die.',
        from: '{@damage}, {@dice}',
      },
      {
        path: 'bonus',
        type: 'string',
        description: 'A flat bonus ("@mod").',
        from: '{@damage}, {@dice}',
      },
      {
        path: 'types',
        type: 'string[]',
        description: 'Damage types, or "healing".',
        from: 'damageInflict',
      },
      { path: 'custom.enabled', type: 'boolean', description: 'false.' },
      { path: 'custom.formula', type: 'string', description: 'Empty.' },
      {
        path: 'scaling.mode',
        type: '"" | "whole" | "half"',
        description:
          "How it grows: per slot level above the spell's, or a cantrip's character levels.",
        from: 'entriesHigherLevel ({@scaledamage}), scalingLevelDice',
      },
      {
        path: 'scaling.number',
        type: 'number',
        description: 'Dice added per step.',
      },
      { path: 'scaling.formula', type: 'string', description: 'Empty.' },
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
    id: 'monsterFeature',
    label: 'Creature feature',
    group: 'Embedded',
    document: 'Item',
    foundryType: 'feat',
    brewKeys: ['monster'],
    summary:
      "A creature's trait or action, on its actor: a trait does nothing by itself; an action forces a save or is a utility; a legendary action spends legendary actions.",
    fields: [
      ...ITEM_COMMON.filter(
        (f) =>
          !f.path.startsWith('flags.') &&
          f.path !== 'effects' &&
          f.path !== 'img',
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
        (f) =>
          !f.path.startsWith('flags.') &&
          f.path !== 'effects' &&
          f.path !== 'img',
      ),
      { path: 'system.type.value', type: 'string', description: '"natural".' },
      { path: 'system.type.baseItem', type: 'string', description: 'Empty.' },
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
      { path: 'system.properties', type: 'string[]', description: 'Empty.' },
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
          'What the copy keeps from the stat block: its name, text, attack and uses.',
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
      "A condition an activity applies to its targets, or an item's bonuses: transferred to whoever carries the item (+1 to AC), or applied by the activity that uses it up (a potion). Foundry 14's shape (decision 42).",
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
      { path: 'type', type: 'string', description: '"base".' },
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
          'The actor field: "system.attributes.ac.bonus", "system.bonuses.abilities.save", "system.abilities.con.value", "system.traits.dr.value", "system.attributes.movement.fly"…',
      },
      {
        path: 'system.changes[].value',
        type: 'string',
        description:
          'The amount ("+1"), score ("19"), damage type ("cold") or formula ("@attributes.movement.walk").',
      },
      {
        path: 'system.changes[].type',
        type: 'string',
        description:
          '"add", "upgrade" (raise to at least: a score an item sets), "override" or "multiply".',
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
      { path: 'disabled', type: 'boolean', description: 'false.' },
    ],
  },
];

export const FOUNDRY_SCHEMA_GROUPS: FoundrySchemaGroup[] = [
  'Items',
  'Actors',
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
      (t.group === 'Items' || t.group === 'Actors') &&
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
        add(
          i.type === 'weapon'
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
