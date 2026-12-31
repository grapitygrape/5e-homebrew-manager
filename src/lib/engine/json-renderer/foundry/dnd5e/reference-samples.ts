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
      colLabels: ['Tide Die', 'Prepared Spells', 'Surges'],
      rows: levels((l) => [
        { type: 'dice', toRoll: [{ number: 1, faces: l < 5 ? 6 : 8 }] },
        String(2 + Math.floor(l / 2)),
        String(l < 6 ? 2 : 3),
      ]),
    },
  ],
  classFeatures: [
    'Undertow|Tidewarden|SampleBook|1',
    'Surge|Tidewarden|SampleBook|1',
    'Tidal Order|Tidewarden|SampleBook|1',
    'Tide Gifts|Tidewarden|SampleBook|2',
    'Expertise|Tidewarden|SampleBook|2',
    {
      classFeature: 'Tidewarden Subclass|Tidewarden|SampleBook|3',
      gainSubclassFeature: true,
    },
    'Ability Score Improvement|Tidewarden|SampleBook|4',
  ],
  // Chosen from the file's optional features (see SAMPLE_OPTIONAL_FEATURES).
  optionalfeatureProgression: [
    { name: 'Tide Gifts', featureType: ['EI'], progression: { 2: 1, 5: 2 } },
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
  classFeature('Surge', 1, [
    'As a Bonus Action, you surge 10 feet. You can use this feature the number of times shown for your Tidewarden level in the Surges column. You regain all expended uses when you finish a Long Rest.',
  ]),
  classFeature('Tidal Order', 1, [
    'Choose one of the following options.',
    {
      type: 'options',
      count: 1,
      entries: [
        {
          type: 'refClassFeature',
          classFeature: 'Shoreguard|Tidewarden|SampleBook|1',
        },
        {
          type: 'refClassFeature',
          classFeature: 'Wavecaller|Tidewarden|SampleBook|1',
        },
      ],
    },
  ]),
  classFeature('Shoreguard', 1, ['You hold the shore.']),
  classFeature('Wavecaller', 1, ['You call the waves.']),
  classFeature('Tide Gifts', 2, [
    'You gain one Tide Gift of your choice. Whenever you gain a Tidewarden level, you can replace one.',
  ]),
  classFeature('Expertise', 2, [
    'You gain Expertise in two of your skill proficiencies of your choice.',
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
  // Always prepared, linked to the world's compendia; a cantrip to choose;
  // a spell added to the class's list.
  additionalSpells: [
    {
      prepared: { 3: ['breaking swell|samplebook'] },
      known: { 3: [{ choose: 'level=0|class=Tidewarden' }] },
      expanded: { s1: ['breaking swell|samplebook', 'undertow|samplebook'] },
    },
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
      {
        type: 'refSubclassFeature',
        subclassFeature: 'Deep Spells|Tidewarden|SampleBook|Deep|SampleBook|3',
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
  {
    ...classFeature('Deep Spells', 3, [
      'You always have these spells prepared.',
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
      name: 'Harpoon',
      entries: [
        '{@atkr m} {@hit 6}, reach 5 ft. {@h}7 ({@damage 1d6 + 4}) Piercing damage, or 8 ({@damage 1d8 + 4}) Piercing damage if used with two hands. If the warden moved 20+ feet straight toward the target immediately before the hit, the target takes an extra 3 ({@damage 1d6}) Piercing damage, and the target takes 2 ({@damage 1d4}) Piercing damage at the start of each of its turns until it pulls the harpoon free.',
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

/** A species whose lineages each change its breath's damage type (a
 * ModifyItem) and that offers a choice of gifts in so many words. */
const GALE_BREATH = (type: string) =>
  `As a {@variantrule Bonus Action|XPHB}, you exhale a gust in a 15-foot {@variantrule Cone [Area of Effect]|XPHB|Cone}. Each creature there must make a Dexterity saving throw ({@dc 8} plus your Constitution modifier and {@variantrule Proficiency|XPHB|Proficiency Bonus}), taking {@damage 1d8} ${type} on a failed save, or half as much on a success.`;

SAMPLE_RACES.push({
  name: 'Gale-kin',
  source: SOURCE,
  page: 12,
  edition: 'one',
  size: ['M'],
  speed: 30,
  creatureTypes: ['humanoid'],
  entries: [
    'Gale-kin are born in the high passes.',
    {
      type: 'entries',
      name: 'Gale Ancestry',
      entries: ['Choose the wind your line descends from.'],
    },
    {
      type: 'entries',
      name: 'Gust Breath',
      entries: [GALE_BREATH("damage of your ancestry's type")],
    },
    {
      type: 'entries',
      name: 'Pass Gifts',
      entries: [
        'Choose one of the following gifts:',
        {
          type: 'list',
          style: 'list-hang-notitle',
          items: [
            {
              type: 'item',
              name: 'Sure Step.',
              entries: ['You ignore difficult terrain made of snow.'],
            },
            {
              type: 'item',
              name: 'Thin Air.',
              entries: ['You can hold your breath for 1 hour.'],
            },
          ],
        },
      ],
    },
  ],
  _versions: ['Cold', 'Thunder'].map((type) => ({
    name: `Gale-kin; ${type} Wind`,
    source: SOURCE,
    _mod: {
      entries: [
        { mode: 'removeArr', names: 'Gale Ancestry' },
        {
          mode: 'replaceArr',
          replace: 'Gust Breath',
          items: {
            type: 'entries',
            name: 'Gust Breath',
            entries: [GALE_BREATH(`${type} damage`)],
          },
        },
      ],
    },
  })),
} as never);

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

/** A gift with a use, and one of a creator's own type that lists a feature
 * to gain. */
export const SAMPLE_CHAROPTIONS = [
  {
    name: 'Tide-Touched',
    source: SOURCE,
    page: 12,
    optionType: ['SG'],
    entries: [
      'The sea has marked you.',
      {
        type: 'entries',
        name: 'Undertow',
        entries: [
          "As an action, you can call the undertow around you. Once you use this feature, you can't use it again until you finish a long rest.",
        ],
      },
    ],
  },
  {
    name: 'Drowned One',
    source: SOURCE,
    page: 12,
    optionType: ['Transformation'],
    prerequisite: [{ level: 3 }],
    entries: [
      'At Stage 1 you gain this boon:',
      {
        type: 'statblock',
        tag: 'optfeature',
        name: SAMPLE_OPTIONAL_FEATURES[0].name,
        source: SOURCE,
      },
    ],
  },
];

/** A charm that casts a spell three times in all, a gift of a type dnd5e has
 * no word for, and a cult's boon. */
export const SAMPLE_REWARDS = [
  {
    name: 'Charm of the Tide',
    source: SOURCE,
    page: 13,
    type: 'Charm',
    additionalSpells: [
      { innate: { _: { limited: { 3: ['tidal mending|samplebook'] } } } },
    ],
    entries: [
      'You can cast {@spell Tidal Mending|SampleBook} as an action. Once used three times, the charm vanishes from you.',
    ],
  },
  {
    name: 'Gift of the Drowned',
    source: SOURCE,
    page: 13,
    type: 'Dark Gift',
    entries: ['You can breathe water, and your skin is always wet.'],
  },
];

export const SAMPLE_CULT_BOONS = [
  {
    name: 'Boon of the Deep',
    source: SOURCE,
    page: 14,
    type: 'Abyssal',
    abilityEntry: 'Up to a +2 bonus to Constitution',
    entries: ['The follower hears the tide in its sleep.'],
  },
];

/** A generic magic variant: one item that enchants any melee weapon, with
 * charges and a spell it casts. */
export const SAMPLE_VARIANT = {
  name: 'Tidecaller Weapon',
  source: 'SampleBook',
  type: 'GV|DMG',
  requires: [{ type: 'M' }],
  inherits: {
    namePrefix: 'Tidecaller ',
    source: 'SampleBook',
    page: 14,
    rarity: 'rare',
    reqAttune: true,
    bonusWeapon: '+1',
    resist: ['cold'],
    valueExpression: '[[baseItem.value]] + 400000',
    charges: 3,
    recharge: 'dawn',
    attachedSpells: { charges: { '1': ['breaking swell|samplebook'] } },
    entries: ['This weapon hums with the {=dmgType} of the deep.'],
  },
  entries: [
    'You gain a +1 bonus to attack and damage rolls made with this weapon, and you have resistance to cold damage while you hold it.',
    'It has 3 charges and regains all of them at dawn. You can expend 1 charge to cast {@spell Breaking Swell|SampleBook} from it.',
  ],
};

export const SAMPLE_TABLES = [
  {
    name: 'Tidepool Finds',
    source: SOURCE,
    page: 30,
    caption: 'Tidepool Finds',
    colLabels: ['d6', 'Find'],
    rows: [
      [
        '1–3',
        'A {@condition Poisoned|XPHB} urchin; see {@variantrule Slick Rocks|SampleBook}',
      ],
      ['4–5', 'A scroll of {@spell Breaking Swell|SampleBook}'],
      ['6', '{@spell Breaking Swell|SampleBook}'],
    ],
  },
];

export const SAMPLE_CONDITIONS = [
  {
    name: 'Waterlogged',
    source: SOURCE,
    page: 31,
    entries: [
      'A waterlogged creature has Disadvantage on Dexterity checks until it dries off.',
    ],
  },
];

export const SAMPLE_VARIANT_RULES = [
  {
    name: 'Slick Rocks',
    source: SOURCE,
    page: 31,
    ruleType: 'V',
    entries: [
      'A creature that moves onto slick rocks makes a {@dc 10} Dexterity saving throw or becomes {@condition Waterlogged|SampleBook}. Roll on the {@table Tidepool Finds|SampleBook} table when it searches them.',
    ],
  },
];

/** What dnd5e has no document for: a journal page each. The item group's
 * items are the file's own. */
export const SAMPLE_ACTIONS = [
  {
    name: 'Bail Water',
    source: SOURCE,
    page: 31,
    time: [{ number: 1, unit: 'action' }],
    entries: ['You scoop water out of a boat you stand in.'],
  },
];
export const SAMPLE_CULTS = [
  {
    name: 'Cult of the Undertow',
    source: SOURCE,
    page: 33,
    type: 'Drowned',
    goal: { entry: 'To bring the sea inland.' },
    cultists: { entry: 'Smugglers, {@creature Reef Warden|SampleBook}s' },
    entries: ['Its followers meet at the lowest tide.'],
  },
];
export const SAMPLE_DEITIES = [
  {
    name: 'Old Brine',
    source: SOURCE,
    page: 34,
    pantheon: 'Shorefolk',
    title: 'keeper of wrecks',
    alignment: ['N'],
    domains: ['Tempest'],
    symbol: 'A ring of salt',
    entries: ['Sailors pour out a cup for Old Brine before a voyage.'],
  },
];
export const SAMPLE_LANGUAGES = [
  {
    name: 'Tidal',
    source: SOURCE,
    page: 34,
    type: 'exotic',
    typicalSpeakers: ['Merfolk'],
    script: 'Elvish',
    entries: [
      'The followers of {@deity Old Brine|Shorefolk|SampleBook} pray in it.',
    ],
  },
];

/** A page for a family of items, each an item of its own. */
export const SAMPLE_ITEM_GROUP = {
  name: 'Tidal Regalia',
  source: SOURCE,
  page: 21,
  type: 'OTH',
  rarity: 'varies',
  items: ['Coral Circlet|SampleBook', 'Ring of Rising Tides|SampleBook'],
  entries: ['The regalia was cut from one reef.'],
};

/** One with an order dnd5e runs and room to grow, and one whose order it has
 * no word for. */
export const SAMPLE_FACILITIES = [
  {
    name: 'Salt Works',
    source: SOURCE,
    page: 35,
    facilityType: 'special',
    level: 9,
    space: ['roomy', 'vast'],
    hirelings: [
      { exact: 2, space: 'roomy' },
      { exact: 4, space: 'vast' },
    ],
    orders: ['harvest'],
    entries: [
      'Pans of brine dry in the sun here.',
      {
        type: 'entries',
        name: 'Harvest: Salt',
        entries: [
          'When you issue the Harvest order to this facility, its hirelings gather salt worth 100 GP over 7 days.',
        ],
      },
    ],
  },
  {
    name: 'Signal Tower',
    source: SOURCE,
    page: 35,
    facilityType: 'special',
    level: 5,
    space: ['cramped'],
    hirelings: [{ exact: 1 }],
    orders: ['signal'],
    entries: [
      'When you issue the Signal order, the tower calls every ship within 10 miles.',
    ],
  },
];

export const SAMPLE_DECK = {
  name: 'Deck of Currents',
  source: SOURCE,
  page: 32,
  cards: [
    'Riptide|Deck of Currents|SampleBook',
    { uid: 'Calm|Deck of Currents|SampleBook', count: 2 },
  ],
  entries: ['Draw a card when the tide turns.'],
};

export const SAMPLE_CARDS = [
  {
    name: 'Riptide',
    source: SOURCE,
    set: 'Deck of Currents',
    entries: ['You are pulled 10 feet toward the sea.'],
  },
  {
    name: 'Calm',
    source: SOURCE,
    set: 'Deck of Currents',
    entries: ['Nothing happens.'],
  },
];

export const SAMPLE_BOOK = {
  name: 'Sample Book',
  id: 'SampleBook',
  source: SOURCE,
  contents: [{ name: 'The Shore' }, { name: 'The Deep' }],
};

export const SAMPLE_BOOK_DATA = {
  id: 'SampleBook',
  source: SOURCE,
  data: [
    {
      type: 'section',
      name: 'The Shore',
      entries: [
        'Waves break on the rocks.',
        {
          type: 'entries',
          name: 'Tidepools',
          entries: [
            'Small creatures hide here.',
            {
              type: 'entries',
              name: 'Hidden Cave',
              id: 'c01',
              entries: [
                'A cave opens behind the falls; see {@book the deep|SampleBook|1}.',
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'section',
      name: 'The Deep',
      entries: [
        {
          type: 'entries',
          name: 'Drop-Off',
          entries: [
            'The shelf falls away. Back on shore, {@area the cave|c01|x} waits ({@book Hidden Cave|SampleBook|0|Hidden Cave}).',
          ],
        },
      ],
    },
  ],
};

/** Every sample as one homebrew file. */
/**
 * Side data, as a creator writes it for the import tool (`side-data.ts`
 * merges it): a summon the spell's text can't say, added to its own
 * activities, and a feature's uses and lasting effect in the old shape.
 */
export const SAMPLE_SIDE_DATA = {
  foundrySpell: [
    {
      name: 'Salt Ward',
      source: SOURCE,
      _merge: { activities: true },
      activities: [
        {
          type: 'summon',
          name: 'Call a Warden',
          profiles: [{ uuid: '@creature[Reef Warden|SampleBook]', count: 1 }],
          match: { proficiency: true },
        },
      ],
    },
  ],
  foundryClassFeature: [
    {
      name: 'Shoreguard',
      source: SOURCE,
      className: 'Tidewarden',
      classSource: SOURCE,
      level: 1,
      system: { 'uses.max': '@prof', 'uses.per': 'lr' },
      effects: [
        {
          name: 'Shore Footing',
          transfer: true,
          changes: [
            {
              key: 'system.attributes.movement.swim',
              mode: 4,
              value: '@attributes.movement.walk',
            },
          ],
        },
      ],
    },
  ],
};

/** A ship with a hull, a crew's actions, and something of each kind mounted on it. */
export const SAMPLE_VEHICLE = {
  name: 'Saltwing Galley',
  source: SOURCE,
  page: 40,
  vehicleType: 'SHIP',
  size: 'G',
  dimensions: ['110 ft.', '20 ft.'],
  terrain: ['sea'],
  weight: 60000,
  cost: 3000000,
  capCrew: 60,
  capPassenger: 30,
  capCargo: 80,
  pace: 4,
  str: 22,
  dex: 4,
  con: 18,
  int: 0,
  wis: 0,
  cha: 0,
  immune: ['poison', 'psychic'],
  conditionImmune: ['blinded', 'prone'],
  hull: { ac: 15, hp: 400, dt: 20 },
  trait: [
    {
      name: 'Barnacled Keel',
      entries: ['The galley ignores difficult terrain made of ice.'],
    },
  ],
  actionThresholds: { 1: 3, 2: 20, 3: 40 },
  action: [
    'On its turn, the galley can take up to 3 actions, choosing from the options below.',
    {
      name: 'Loose the Harpoons',
      entries: ['The galley fires its harpoon throwers.'],
    },
  ],
  control: [
    {
      name: 'Tide Wheel',
      ac: 16,
      hp: 50,
      entries: ['Turn the galley up to 90 degrees.'],
    },
  ],
  movement: [
    {
      name: 'Kelp Sails',
      ac: 12,
      hp: 90,
      hpNote: '{@b −10 ft. speed} per 25 damage taken',
      speed: [
        { mode: 'water', entries: ['40 ft.', '20 ft. against the wind'] },
      ],
    },
  ],
  weapon: [
    {
      name: 'Harpoon Throwers',
      count: 4,
      crew: 3,
      ac: 15,
      hp: 50,
      costs: [{ cost: 5000 }],
      entries: [
        '{@atk rw} {@hit 6} to hit, range 120/480 ft., one target. {@h}16 ({@damage 3d10}) piercing damage.',
      ],
    },
  ],
  other: [
    {
      name: 'Figurehead',
      entries: ['A gull carved from whalebone looks out over the bow.'],
    },
  ],
};

export const SAMPLE_VEHICLE_UPGRADE = {
  name: 'Coral Plating',
  source: SOURCE,
  page: 41,
  upgradeType: ['SHP:H'],
  cost: 250000,
  entries: ['Living coral grows over the hull and mends it.'],
};

export const SAMPLE_TRAP = {
  name: 'Whispering Sluice',
  source: SOURCE,
  page: 42,
  trapHazType: 'SMPL',
  rating: [{ tier: 1, threat: 'dangerous' }],
  entries: ['A brass sluice gate hums behind the wall.'],
  trigger: ['A creature steps on the wet flagstone.'],
  effect: [
    'The sluice opens. Each creature in the corridor must make a {@dc 13} Strength saving throw, taking 9 ({@damage 2d8}) bludgeoning damage on a failed save, or half as much on a successful one.',
  ],
  countermeasures: ['A {@dc 12} Wisdom ({@skill Perception}) check finds it.'],
};

export const SAMPLE_HAZARD = {
  name: 'Lantern Moss',
  source: SOURCE,
  page: 42,
  trapHazType: 'WLD',
  entries: ['Glowing moss that bursts into spores when trodden on.'],
};

export const SAMPLE_OBJECT = {
  name: 'Harbor Winch',
  source: SOURCE,
  page: 43,
  size: ['L'],
  objectType: 'SW',
  ac: 15,
  hp: { special: '27 (5d10)' },
  speed: { walk: 10 },
  senses: ['blindsight 30 ft.'],
  immune: ['poison', 'psychic'],
  entries: ['It takes one action to wind the winch and one to let it go.'],
  actionEntries: [
    {
      type: 'actions',
      name: 'Loose the Hook',
      entries: [
        {
          type: 'attack',
          attackType: 'RW',
          attackEntries: ['{@hit 6} to hit, range 60/240 ft., one target.'],
          hitEntries: ['16 ({@damage 3d10}) piercing damage.'],
        },
      ],
    },
  ],
};

export const SAMPLE_BREW = {
  _meta: SAMPLE_META,
  baseitem: SAMPLE_BASE_ITEMS,
  item: SAMPLE_ITEMS,
  magicvariant: [SAMPLE_VARIANT],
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
  vehicle: [SAMPLE_VEHICLE],
  vehicleUpgrade: [SAMPLE_VEHICLE_UPGRADE],
  trap: [SAMPLE_TRAP],
  hazard: [SAMPLE_HAZARD],
  object: [SAMPLE_OBJECT],
  feat: SAMPLE_FEATS,
  background: SAMPLE_BACKGROUNDS,
  race: SAMPLE_RACES,
  subrace: SAMPLE_SUBRACES,
  optionalfeature: SAMPLE_OPTIONAL_FEATURES,
  charoption: SAMPLE_CHAROPTIONS,
  facility: SAMPLE_FACILITIES,
  reward: SAMPLE_REWARDS,
  boon: SAMPLE_CULT_BOONS,
  table: SAMPLE_TABLES,
  condition: SAMPLE_CONDITIONS,
  variantrule: SAMPLE_VARIANT_RULES,
  action: SAMPLE_ACTIONS,
  cult: SAMPLE_CULTS,
  deity: SAMPLE_DEITIES,
  language: SAMPLE_LANGUAGES,
  itemGroup: [SAMPLE_ITEM_GROUP],
  deck: [SAMPLE_DECK],
  card: SAMPLE_CARDS,
  book: [SAMPLE_BOOK],
  bookData: [SAMPLE_BOOK_DATA],
  ...SAMPLE_SIDE_DATA,
};
