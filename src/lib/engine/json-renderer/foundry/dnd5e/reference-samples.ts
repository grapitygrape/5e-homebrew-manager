// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/reference-samples.ts — made-up records the Foundry reference exports as its examples.
 *
 * INTENT
 *   The Schema Reference's Foundry tab shows each document type's fields
 *   with an example, and the example is these records run through the real
 *   exporter, so it can't drift from what an export writes. The reference
 *   test also walks these exports and fails on any field the reference
 *   doesn't describe.
 *
 * REUSE NOTES
 *   - Made-up content only. Add a record when a new type or a new field
 *     needs an example; one record can serve several types.
 */
const SOURCE = 'SampleBook';

export const SAMPLE_META = {
  sources: [{ json: SOURCE, abbreviation: 'SB', full: 'Sample Book' }],
};

export const SAMPLE_SPELL = {
  name: 'Brine Lance',
  source: SOURCE,
  page: 4,
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true, s: true, m: 'a shard of sea glass' },
  duration: [{ type: 'instant' }],
  entries: [
    'A lance of seawater strikes a creature you can see within range. The target makes a Dexterity saving throw, taking {@damage 3d6} Cold damage on a failed save or half as much damage on a successful one. On a failed save, the target also has the {@condition Prone|XPHB} condition.',
  ],
  entriesHigherLevel: [
    {
      type: 'entries',
      name: 'Using a Higher-Level Spell Slot',
      entries: [
        'The damage increases by {@scaledamage 3d6|1-9|1d6} for each spell slot level above 1.',
      ],
    },
  ],
  savingThrow: ['dexterity'],
  damageInflict: ['cold'],
  conditionInflict: ['prone'],
};

export const SAMPLE_ATTACK_SPELL = {
  name: 'Gull Bolt',
  source: SOURCE,
  page: 4,
  level: 0,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 90 } },
  components: { v: true, s: true },
  duration: [{ type: 'instant' }],
  entries: [
    'You hurl a shrieking bolt at a creature within range. Make a ranged spell attack against the target. On a hit, it takes {@damage 1d8} Thunder damage.',
  ],
  spellAttack: ['R'],
  damageInflict: ['thunder'],
  scalingLevelDice: {
    label: 'Thunder damage',
    scaling: { 1: '1d8', 5: '2d8', 11: '3d8', 17: '4d8' },
  },
};

export const SAMPLE_HEAL_SPELL = {
  name: 'Tidal Mending',
  source: SOURCE,
  page: 5,
  level: 1,
  school: 'A',
  time: [{ number: 1, unit: 'bonus' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [
    {
      type: 'timed',
      duration: { type: 'minute', amount: 1 },
      concentration: true,
    },
  ],
  entries: [
    'A creature you can see within range regains Hit Points equal to {@dice 1d8} plus your spellcasting ability modifier. For the duration, the sound of surf follows it.',
  ],
  miscTags: ['HL'],
};

export const SAMPLE_DAMAGE_SPELL = {
  name: 'Breaking Swell',
  source: SOURCE,
  page: 5,
  level: 2,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'radius', distance: { type: 'feet', amount: 10 } },
  components: { v: true, s: true },
  duration: [{ type: 'instant' }],
  entries: [
    'A wave bursts out from you. Each creature in a 10-foot {@variantrule Emanation [Area of Effect]|XPHB|Emanation} originating from you takes {@damage 2d6} Bludgeoning damage.',
  ],
  damageInflict: ['bludgeoning'],
  areaTags: ['S'],
};

export const SAMPLE_UTILITY_SPELL = {
  name: 'Salt Ward',
  source: SOURCE,
  page: 6,
  level: 1,
  school: 'A',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'touch' } },
  components: { v: true, s: true, m: 'a pinch of sea salt' },
  duration: [{ type: 'timed', duration: { type: 'hour', amount: 1 } }],
  entries: [
    'You trace a ring of salt around a willing creature you touch. For the duration, the creature can breathe underwater.',
  ],
  meta: { ritual: true },
};

const levels = (f: (lvl: number) => unknown) =>
  Array.from({ length: 20 }, (_, i) => f(i + 1));

export const SAMPLE_CLASS = {
  name: 'Tidewarden',
  source: SOURCE,
  page: 10,
  edition: 'one',
  hd: { number: 1, faces: 8 },
  proficiency: ['dex', 'wis'],
  primaryAbility: [{ wis: true }],
  spellcastingAbility: 'wis',
  casterProgression: 'artificer',
  preparedSpellsProgression: levels((l) => 2 + Math.floor(l / 2)),
  startingProficiencies: {
    skills: [
      { choose: { from: ['athletics', 'nature', 'survival'], count: 2 } },
    ],
    weaponProficiencies: [{ simple: true }],
    armorProficiencies: [{ light: true, shield: true }],
    toolProficiencies: [{ "navigator's tools": true }],
  },
  multiclassing: {
    proficienciesGained: {
      armorProficiencies: [{ light: true, shield: true }],
    },
  },
  classTableGroups: [
    {
      colLabels: ['Tide Die', 'Prepared Spells'],
      rows: levels((l) => [
        { type: 'dice', toRoll: [{ number: 1, faces: l < 5 ? 6 : 8 }] },
        String(2 + Math.floor(l / 2)),
      ]),
    },
  ],
  classFeatures: [
    'Undertow|Tidewarden|SampleBook|1',
    {
      classFeature: 'Tidewarden Subclass|Tidewarden|SampleBook|3',
      gainSubclassFeature: true,
    },
    'Ability Score Improvement|Tidewarden|SampleBook|4',
  ],
  subclassTitle: 'Tidewarden Subclass',
};

const classFeature = (name: string, level: number, entries: unknown[]) => ({
  name,
  source: SOURCE,
  className: 'Tidewarden',
  classSource: SOURCE,
  level,
  entries,
});

export const SAMPLE_CLASS_FEATURES = [
  classFeature('Undertow', 1, [
    'As a Bonus Action, you pull a creature within 15 feet of you up to 10 feet toward you.',
  ]),
  classFeature('Tidewarden Subclass', 3, ['You choose a Tidewarden subclass.']),
  classFeature('Ability Score Improvement', 4, [
    'You gain the Ability Score Improvement feat.',
  ]),
];

export const SAMPLE_SUBCLASS = {
  name: 'Keeper of the Deep',
  shortName: 'Deep',
  source: SOURCE,
  page: 11,
  className: 'Tidewarden',
  classSource: SOURCE,
  edition: 'one',
  subclassFeatures: [
    'Keeper of the Deep|Tidewarden|SampleBook|Deep|SampleBook|3',
  ],
};

export const SAMPLE_SUBCLASS_FEATURES = [
  {
    ...classFeature('Keeper of the Deep', 3, [
      'Keepers guard what the sea takes.',
      {
        type: 'refSubclassFeature',
        subclassFeature: 'Sounding|Tidewarden|SampleBook|Deep|SampleBook|3',
      },
    ]),
    subclassShortName: 'Deep',
    subclassSource: SOURCE,
  },
  {
    ...classFeature('Sounding', 3, [
      'You know the depth of any water you can see.',
    ]),
    subclassShortName: 'Deep',
    subclassSource: SOURCE,
  },
];

/** A creature with a bit of everything its header can say. */
export const SAMPLE_CREATURE = {
  name: 'Reef Warden',
  source: SOURCE,
  page: 14,
  size: ['L'],
  type: { type: 'elemental', tags: ['tidecaller'] },
  alignment: ['N'],
  ac: [{ ac: 15, from: ['natural armor'] }],
  hp: { average: 68, formula: '8d10 + 24' },
  speed: { walk: 30, swim: 60, fly: { number: 20, condition: '(hover)' } },
  str: 18,
  dex: 12,
  con: 16,
  int: 7,
  wis: 14,
  cha: 9,
  save: { con: '+6', wis: '+4' },
  skill: { perception: '+5', stealth: '+7' },
  initiative: { proficiency: 1 },
  senses: ['Darkvision 60 ft.', 'Tremorsense 30 ft.'],
  passive: 15,
  resist: [
    {
      resist: ['bludgeoning', 'piercing', 'slashing'],
      note: 'from nonmagical attacks',
      cond: true,
    },
  ],
  immune: ['cold'],
  vulnerable: ['lightning'],
  conditionImmune: ['grappled', 'restrained'],
  languages: ['Primordial (Aquan)', 'Tidespeak; telepathy 60 ft.'],
  cr: '4',
  trait: [
    {
      name: 'Legendary Resistance (3/Day)',
      entries: [
        'If the warden fails a saving throw, it can choose to succeed instead.',
      ],
    },
    { name: 'Amphibious', entries: ['The warden can breathe air and water.'] },
    {
      name: 'Scalding Shell',
      entries: [
        "At the end of each of the warden's turns, each creature within 5 feet of it takes 3 ({@damage 1d6}) Fire damage.",
      ],
    },
    {
      name: 'Regeneration',
      entries: ['The warden regains 10 Hit Points at the start of its turn.'],
    },
  ],
  action: [
    { name: 'Multiattack', entries: ['The warden makes two Slam attacks.'] },
    {
      name: 'Slam',
      entries: [
        '{@atkr m} {@hit 6}, reach 10 ft. {@h}13 ({@damage 2d8 + 4}) Bludgeoning damage plus 3 ({@damage 1d6}) Cold damage. If the target is a creature, it makes a {@actSave con} {@dc 14}. {@actSaveFail} The target has the {@condition Restrained|XPHB} condition.',
      ],
    },
    {
      name: 'Undertow',
      entries: [
        '{@atkr m} {@hit 6}, reach 5 ft. {@h}8 ({@damage 1d8 + 4}) Bludgeoning damage, and the target has the {@condition Grappled|XPHB} condition (escape {@dc 14}).',
      ],
    },
    {
      name: 'Cutlass',
      entries: [
        '{@atkr m} {@hit 6}, reach 5 ft. {@h}7 ({@damage 1d6 + 4}) Slashing damage.',
      ],
    },
    {
      name: 'Brine Spray {@recharge 5}',
      entries: [
        '{@actSave dex} {@dc 14}, each creature in a 30-foot {@variantrule Cone [Area of Effect]|XPHB|Cone}. {@actSaveFail} 21 ({@damage 6d6}) Cold damage. {@actSaveSuccess} Half damage.',
      ],
    },
  ],
  legendary: [
    {
      name: 'Surge (Costs 2 Actions)',
      entries: ['The warden moves up to its Speed.'],
    },
  ],
  gear: ['cutlass|SampleBook', { item: 'buckler|SampleBook', quantity: 1 }],
  spellcasting: [
    {
      name: 'Spellcasting',
      type: 'spellcasting',
      headerEntries: [
        'The warden casts one of the following spells, requiring no Material components and using Wisdom as the spellcasting ability (spell save {@dc 13}):',
      ],
      will: ['{@spell Salt Ward|SampleBook}'],
      daily: { '1e': ['{@spell Breaking Swell|SampleBook} (level 5 version)'] },
      ability: 'wis',
      displayAs: 'action',
    },
  ],
};

/** A base weapon and a base armor: what specific items are made from. */
export const SAMPLE_BASE_ITEMS = [
  {
    name: 'Tide Pike',
    source: SOURCE,
    page: 6,
    type: 'M',
    rarity: 'none',
    weight: 9,
    value: 1500,
    weaponCategory: 'martial',
    property: ['H', 'R', 'V'],
    mastery: ['Push'],
    dmg1: '1d8',
    dmgType: 'P',
    dmg2: '1d10',
    weapon: true,
  },
  {
    name: 'Coral Mail',
    source: SOURCE,
    page: 6,
    type: 'HA',
    rarity: 'none',
    weight: 40,
    value: 40000,
    ac: 17,
    strength: '13',
    stealth: true,
    armor: true,
  },
];

/** Items of each kind an export writes. */
export const SAMPLE_ITEMS = [
  {
    name: 'Ring of Rising Tides',
    source: SOURCE,
    page: 7,
    type: 'RG',
    rarity: 'rare',
    reqAttune: true,
    charges: 3,
    recharge: 'dawn',
    rechargeAmount: '{@dice 1d3}',
    entries: [
      'While wearing this ring, you can expend 1 charge to breathe water for 1 hour.',
    ],
  },
  {
    name: 'Kelp Draught',
    source: SOURCE,
    page: 7,
    type: 'P',
    rarity: 'common',
    weight: 0.5,
    value: 5000,
    entries: [
      'You regain {@dice 2d4 + 2} hit points when you drink this potion.',
    ],
  },
  {
    name: "Netmaker's Tools",
    source: SOURCE,
    page: 7,
    type: 'AT',
    rarity: 'none',
    weight: 4,
    value: 150,
    entries: [
      {
        type: 'list',
        style: 'list-hang-notitle',
        items: [
          { type: 'item', name: 'Ability:', entries: ['Dexterity'] },
          {
            type: 'item',
            name: 'Utilize:',
            entries: ['Mend a net ({@dc 10}), or weave a snare ({@dc 15})'],
          },
        ],
      },
    ],
  },
  {
    name: 'Sea Chest',
    source: SOURCE,
    page: 7,
    type: 'G',
    rarity: 'none',
    weight: 25,
    value: 500,
    containerCapacity: { weight: [300] },
    entries: ['A chest that keeps water out.'],
  },
  {
    name: 'Coral Circlet',
    source: SOURCE,
    page: 8,
    type: 'W',
    wondrous: true,
    rarity: 'uncommon',
    reqAttune: true,
    bonusAc: '+1',
    bonusSavingThrow: '+1',
    resist: ['cold'],
    charges: 3,
    recharge: 'dawn',
    attachedSpells: ['breaking swell'],
    entries: [
      'While wearing this circlet, you gain a +1 bonus to AC and saving throws, and you have resistance to cold damage.',
      'The circlet has 3 charges. You can expend 1 charge to cast {@spell Breaking Swell|SampleBook} from it. It regains all expended charges daily at dawn.',
    ],
  },
  {
    name: 'Draught of the Deep',
    source: SOURCE,
    page: 8,
    type: 'P',
    rarity: 'rare',
    ability: { static: { con: 19 } },
    entries: [
      'When you drink this potion, your Constitution score changes to 19 for 1 hour.',
    ],
  },
  {
    name: 'Pearl Cluster',
    source: SOURCE,
    page: 7,
    type: '$G',
    rarity: 'none',
    value: 10000,
  },
];

/** Feats of each shape an export writes: a choice of abilities, a needed feature. */
export const SAMPLE_FEATS = [
  {
    name: 'Tidecaller',
    source: SOURCE,
    page: 9,
    category: 'G',
    prerequisite: [{ level: 4, ability: [{ wis: 13 }] }],
    ability: [{ choose: { from: ['wis', 'cha'] } }],
    skillProficiencies: [{ choose: { from: ['nature', 'survival'] } }],
    entries: ['You can read the sea as others read a map.'],
  },
  {
    name: 'Harbor Watch',
    source: SOURCE,
    page: 9,
    category: 'O',
    repeatable: true,
    toolProficiencies: [{ "navigator's tools": true }],
    entries: ['You know every ship that comes and goes.'],
  },
  {
    name: 'Deep Sight',
    source: SOURCE,
    page: 9,
    category: 'G',
    additionalSpells: [
      { innate: { _: { daily: { '1': ['breaking swell|samplebook'] } } } },
    ],
    entries: [
      'You have {@sense Darkvision|XPHB} with a range of 60 feet.',
      'You can cast {@spell Breaking Swell|SampleBook} once without expending a spell slot, and you regain the ability to cast it in that way when you finish a {@variantrule Long Rest|XPHB}.',
    ],
  },
  {
    name: 'Reef Fighting',
    source: SOURCE,
    page: 9,
    category: 'FS',
    prerequisite: [{ feature: ['Fighting Style'] }],
    entries: ['You fight well on slick footing.'],
  },
];

/** A 2024-style background: ability scores, a feat, proficiencies and gear or coin. */
export const SAMPLE_BACKGROUNDS = [
  {
    name: 'Dockhand',
    source: SOURCE,
    page: 10,
    edition: 'one',
    ability: [
      {
        choose: { weighted: { from: ['str', 'con', 'wis'], weights: [2, 1] } },
      },
      {
        choose: {
          weighted: { from: ['str', 'con', 'wis'], weights: [1, 1, 1] },
        },
      },
    ],
    feats: [{ 'harbor watch|samplebook': true }],
    skillProficiencies: [{ athletics: true, perception: true }],
    toolProficiencies: [{ "navigator's tools": true }],
    startingEquipment: [
      {
        A: [
          { item: 'cutlass|SampleBook' },
          { equipmentType: 'setGaming' },
          { value: 1200 },
        ],
        B: [{ value: 5000 }],
      },
    ],
    entries: ['You loaded and unloaded ships for years.'],
  },
  {
    name: 'Lighthouse Keeper',
    source: SOURCE,
    page: 10,
    skillProficiencies: [{ perception: true }],
    languageProficiencies: [{ anyStandard: 1 }],
    entries: [
      'You kept the light burning through every storm.',
      {
        type: 'entries',
        name: 'Feature: Beacon Friends',
        entries: ['Sailors who know your light will offer you passage.'],
      },
    ],
  },
];

/** A species with traits, senses, a second speed, a resistance and a subrace. */
export const SAMPLE_RACES = [
  {
    name: 'Merrow-kin',
    source: SOURCE,
    page: 11,
    size: ['M'],
    sizeEntry: {
      type: 'item',
      name: 'Size:',
      entries: ['Medium (about 5-6 feet tall)'],
    },
    speed: { walk: 30, swim: 30 },
    darkvision: 60,
    creatureTypes: ['humanoid'],
    resist: ['cold'],
    ability: [{ con: 2 }],
    skillProficiencies: [{ athletics: true }],
    languageProficiencies: [{ common: true, aquan: true }],
    entries: [
      'Merrow-kin are at home where the land meets the sea.',
      {
        type: 'entries',
        name: 'Darkvision',
        entries: ['You can see in dim light within 60 feet of you.'],
      },
      {
        type: 'entries',
        name: 'Tidal Lungs',
        entries: ['You can breathe air and water.'],
      },
      {
        type: 'entries',
        name: 'Brine Spray',
        entries: [
          'As a {@variantrule Bonus Action|XPHB}, you spray brine in a 15-foot {@variantrule Cone [Area of Effect]|XPHB|Cone}. Each creature there must make a Dexterity saving throw ({@dc 8} plus your Constitution modifier and {@variantrule Proficiency|XPHB|Proficiency Bonus}). On a failed save, a creature takes {@damage 1d6} Cold damage, or half as much damage on a successful one. You can use this trait a number of times equal to your {@variantrule Proficiency|XPHB|Proficiency Bonus}, and you regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.',
        ],
      },
      {
        type: 'entries',
        name: 'Sea Lineage',
        entries: ['You come from one of the sea lineages.'],
      },
    ],
    _versions: [
      {
        name: 'Merrow-kin; Kelp Lineage',
        source: SOURCE,
        darkvision: 120,
        _mod: {
          entries: {
            mode: 'replaceArr',
            replace: 'Sea Lineage',
            items: {
              type: 'entries',
              name: 'Sea Lineage (Kelp)',
              entries: [
                "Starting at character level 3, you can change your size to Large as a {@variantrule Bonus Action|XPHB}. For that duration, your {@variantrule Speed|XPHB} increases by 10 feet. Once you use this trait, you can't use it again until you finish a {@variantrule Long Rest|XPHB}.",
              ],
            },
          },
        },
        additionalSpells: [
          {
            innate: { '3': { daily: { '1': ['breaking swell|samplebook'] } } },
          },
        ],
      },
    ],
  },
];

export const SAMPLE_SUBRACES = [
  {
    name: 'Reef',
    source: SOURCE,
    raceName: 'Merrow-kin',
    raceSource: SOURCE,
    page: 11,
    ability: [{ wis: 1 }],
    entries: [
      {
        type: 'entries',
        name: 'Reef Lore',
        entries: ['You know the safe passages through any reef.'],
      },
    ],
  },
];

/** Optional features: one needing a class level and another feature. */
export const SAMPLE_OPTIONAL_FEATURES = [
  {
    name: 'Tide Sense',
    source: SOURCE,
    page: 12,
    featureType: ['EI'],
    entries: ['You always know when the tide turns.'],
  },
  {
    name: 'Undertow Grip',
    source: SOURCE,
    page: 12,
    featureType: ['EI'],
    prerequisite: [
      {
        level: { level: 5, class: { name: 'Warlock', visible: true } },
        optionalfeature: ['tide sense|samplebook'],
      },
    ],
    consumes: { name: 'Pact Point' },
    entries: ['Your grip drags like the sea.'],
  },
];

/** Every sample as one homebrew file. */
export const SAMPLE_BREW = {
  _meta: SAMPLE_META,
  baseitem: SAMPLE_BASE_ITEMS,
  item: SAMPLE_ITEMS,
  spell: [
    SAMPLE_SPELL,
    SAMPLE_ATTACK_SPELL,
    SAMPLE_HEAL_SPELL,
    SAMPLE_DAMAGE_SPELL,
    SAMPLE_UTILITY_SPELL,
  ],
  class: [SAMPLE_CLASS],
  classFeature: SAMPLE_CLASS_FEATURES,
  subclass: [SAMPLE_SUBCLASS],
  subclassFeature: SAMPLE_SUBCLASS_FEATURES,
  monster: [SAMPLE_CREATURE],
  feat: SAMPLE_FEATS,
  background: SAMPLE_BACKGROUNDS,
  race: SAMPLE_RACES,
  subrace: SAMPLE_SUBRACES,
  optionalfeature: SAMPLE_OPTIONAL_FEATURES,
};
