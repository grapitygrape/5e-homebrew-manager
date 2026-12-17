/**
 * Creatures built from other creatures (engine/convert/modifications.ts):
 * "uses the game statistics of a …" boxes, one-sentence NPCs and variant
 * sets. The base creatures are cut-down SRD records; the NPCs, their boxes and
 * the book around them are made up. The real-book comparison with the Python
 * toolkit is scripts/convert-parity.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  StatblockReader,
  Tagger,
  convertBook,
  copyHp,
  draftChangeList,
  draftBookConfig,
  draftCopy,
  findBase,
  findNamedNpcs,
  loadBaseIndex,
  periodAfterFt,
  readChangeList,
  splitBlocks,
  type Monster,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [],
  spells: [
    ['Fire Bolt', 'PHB'],
    ['Light', 'PHB'],
    ['Magic Missile', 'PHB'],
    ['Shield', 'PHB'],
    ['Mage Hand', 'PHB'],
  ],
  items: [],
  conditions: [],
};

const BASES: Monster[] = [
  {
    name: 'Veteran',
    source: 'MM',
    type: { type: 'humanoid', tags: ['any race'] },
    hp: { average: 58, formula: '9d8 + 18' },
    speed: { walk: 30 },
    str: 16,
    dex: 13,
    con: 14,
    int: 10,
    wis: 11,
    cha: 10,
    skill: { athletics: '+5', perception: '+2' },
    cr: '3',
    action: [
      { name: 'Multiattack', entries: ['The veteran makes two attacks.'] },
      { name: 'Longsword', entries: ['A longsword.'] },
      { name: 'Heavy Crossbow', entries: ['A crossbow.'] },
    ],
  },
  {
    name: 'Mage',
    source: 'MM',
    type: { type: 'humanoid', tags: ['any race'] },
    hp: { average: 40, formula: '9d8' },
    con: 11,
    int: 17,
    cr: '6',
    spellcasting: [
      {
        name: 'Spellcasting',
        type: 'spellcasting',
        headerEntries: ['The mage is a 9th-level spellcaster.'],
        spells: { '0': { spells: ['{@spell mage hand}'] } },
        ability: 'int',
      },
    ],
  },
  {
    name: 'Guard',
    source: 'MM',
    type: { type: 'humanoid', tags: ['any race'] },
    hp: { average: 11, formula: '2d8 + 2' },
    cr: '1/8',
    action: [{ name: 'Spear', entries: ['A spear.'] }],
  },
  {
    name: 'Bandit Captain',
    source: 'MM',
    type: { type: 'humanoid', tags: ['any race'] },
    cr: '2',
    reaction: [{ name: 'Parry', entries: ['It parries.'] }],
  },
  { name: 'Guard', source: 'XMM', _copy: { name: 'Guard', source: 'MM' } },
];

const ctx = () => {
  const tagger = new Tagger({ refs: REFS });
  return {
    idx: loadBaseIndex(BASES),
    source: 'TST',
    tagger,
    reader: new StatblockReader(tagger),
  };
};

describe('base creatures', () => {
  it('indexes by lowercase name, first record wins, copies left out', () => {
    const idx = loadBaseIndex(BASES);
    expect([...idx.keys()]).toEqual([
      'veteran',
      'mage',
      'guard',
      'bandit captain',
    ]);
    expect(idx.get('guard')!.source).toBe('MM');
  });

  it('finds the base after "statistics of", else the first name or plural', () => {
    const idx = loadBaseIndex(BASES);
    expect(
      findBase('She uses the game statistics of a human mage.', idx)!.name,
    ).toBe('Mage');
    expect(findBase('Two guards follow the bandit captain.', idx)!.name).toBe(
      'Guard',
    );
    expect(findBase('Nobody here at all.', idx)).toBe(null);
  });

  it('writes hit points with the base hit die when they add up', () => {
    expect(copyHp(BASES[0], 58)).toEqual({
      average: 58,
      formula: '9d8 + 18',
    });
    expect(copyHp(BASES[0], 45)).toEqual({ average: 45, formula: '7d8 + 14' });
    expect(copyHp(BASES[0], 60)).toEqual({ special: '60' });
    expect(copyHp(BASES[3], 30)).toEqual({ special: '30' });
  });
});

describe('modification boxes', () => {
  it('splits a box into fields, entries, spell lines and paragraphs', () => {
    const b = splitBlocks([
      'He uses the statistics of a veteran.',
      '- Senses darkvision 60 ft.',
      '***Ember Blade.*** *Melee Weapon Attack:* +5 to hit.',
      'On a failed save, the target burns.',
      '- 1st level (2 slots): *shield*',
    ]);
    expect(b.map((x) => x.kind)).toEqual(['para', 'field', 'entry', 'spells']);
    expect(b[2]).toMatchObject({
      name: 'Ember Blade',
      body: [
        '*Melee Weapon Attack:* +5 to hit.',
        'On a failed save, the target burns.',
      ],
    });
  });

  it('turns a named NPC box into a _copy with _mod, and returns the prose', () => {
    const [mon, left] = draftCopy(
      'Hollis Brand',
      [
        'Hollis Brand uses the game statistics of a veteran, with the following changes.',
        'He has darkvision 60 ft. and 45 hit points. He has resistance to fire damage and a Strength score of 18. He is proficient in Intimidation. He speaks Common and Dwarvish. He replaces his *Heavy Crossbow* action with the following. Hollis hums old marching songs.',
        '***Ember Blade.*** *Melee Weapon Attack:* +6 to hit, reach 5 ft., one target. *Hit:* 8 (1d8 + 4) fire damage.',
        '***Scorching Rebuke.*** As a reaction, Hollis can sear an attacker.',
      ],
      ctx(),
      12,
    );
    expect(left).toEqual(['Hollis hums old marching songs.']);
    expect(mon).toMatchObject({
      name: 'Hollis Brand',
      source: 'TST',
      page: 12,
      isNpc: true,
      isNamedCreature: true,
      hp: { average: 45, formula: '7d8 + 14' },
      resist: ['fire'],
      str: 18,
      skill: { athletics: '+5', perception: '+2', intimidation: '+2' },
      languages: ['Common', 'Dwarvish'],
      _copy: {
        name: 'Veteran',
        source: 'MM',
        _mod: {
          '*': {
            mode: 'replaceTxt',
            replace: 'the veteran',
            with: 'Hollis Brand',
            flags: 'i',
          },
          senses: { mode: 'appendArr', items: ['darkvision 60 ft.'] },
          reaction: {
            mode: 'appendArr',
            items: { name: 'Scorching Rebuke' },
          },
        },
      },
    });
    // one replaced action and one new attack: the attack takes its place
    expect(
      (mon!._copy as { _mod: Record<string, unknown> })._mod.action,
    ).toEqual({
      mode: 'replaceArr',
      replace: 'Heavy Crossbow',
      items: {
        name: 'Ember Blade',
        entries: [
          '{@atk mw} {@hit 6} to hit, reach 5 ft., one target. {@h}8 ({@damage 1d8 + 4}) fire damage.',
        ],
      },
    });
  });

  it('replaces a same-named entry in the base section and removes the rest', () => {
    const [mon] = draftCopy(
      'Marsh Veteran',
      [
        'A marsh veteran uses the statistics of a veteran. It replaces its *Longsword* and *Heavy Crossbow* actions.',
        '***Longsword.*** *Melee Weapon Attack:* +5 to hit, reach 5 ft., one target. *Hit:* 7 (1d8 + 3) slashing damage.',
      ],
      ctx(),
    );
    expect(mon!.isNpc).toBeUndefined();
    expect(mon!._copy).toMatchObject({
      _mod: {
        '*': { with: 'the marsh veteran' },
        action: [
          {
            mode: 'replaceArr',
            replace: 'Longsword',
            items: { name: 'Longsword' },
          },
          { mode: 'removeArr', names: 'Heavy Crossbow' },
        ],
      },
    });
  });

  it("replaces a caster's spell lists and keeps the rest of its spellcasting", () => {
    const [mon] = draftCopy(
      'Wren Ashdown',
      [
        'Wren Ashdown uses the game statistics of a mage, with these spells:',
        '- Cantrips (at will): *fire bolt*, *light*',
        '- 1st level (4 slots): *magic missile*, *shield*',
      ],
      ctx(),
    );
    expect(mon!.spellcasting).toEqual([
      {
        name: 'Spellcasting',
        type: 'spellcasting',
        headerEntries: ['Wren Ashdown is a 9th-level spellcaster.'],
        ability: 'int',
        spells: {
          '0': { spells: ['{@spell fire bolt}', '{@spell light}'] },
          '1': {
            spells: ['{@spell magic missile}', '{@spell shield}'],
            slots: 4,
          },
        },
      },
    ]);
  });

  it('reads a short stat block of changes, boxed from the note that names its base', () => {
    const markdown = [
      '# The Gate',
      '',
      '### **Giant Guard\\***',
      '',
      '*Large humanoid (any race), any alignment*',
      '',
      '**Hit Points** 30 (4d10 + 8)',
      '',
      '**Speed** 25 ft.',
      '',
      '**STR and CON** 16 (+3)',
      '',
      '**Challenge** 1 (200 XP)',
      '',
      '##### Actions',
      '',
      '**Spear**. *Melee Weapon Attack:* +5 to hit, reach 5 ft., one target. *Hit:* 7 (1d8 + 3) piercing damage.',
      '',
      'Bonus Actions',
      '',
      '**Shove (Recharge 5-6)**. The guard pushes a creature up to 10 feet away.',
      '',
      'The guard post stands empty at night.',
      '',
      '<sup>\\*</sup> Use the statistics of the **guard**, with these modifications.',
    ].join('\n');
    const { config } = draftBookConfig({
      markdown,
      pdfText: '',
      outline: [],
      fileName: 'Gate',
    });
    expect(config.modifications.boxes).toEqual([
      expect.objectContaining({ name: 'Giant Guard', base: 'Guard' }),
    ]);
    const r = convertBook({
      markdown,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: BASES,
      modifications: config.modifications,
    });
    expect(r.monster).toEqual([
      expect.objectContaining({
        name: 'Giant Guard',
        size: ['L'],
        hp: { average: 30, formula: '4d10 + 8' },
        speed: { walk: 25 },
        str: 16,
        con: 16,
        cr: '1',
        _copy: expect.objectContaining({
          name: 'Guard',
          _mod: expect.objectContaining({
            action: expect.objectContaining({
              mode: 'replaceArr',
              replace: 'Spear',
            }),
            bonus: {
              mode: 'appendArr',
              items: expect.objectContaining({
                name: 'Shove {@recharge 5}',
              }),
            },
          }),
        }),
      }),
    ]);
    // its Hit Points line is the box's, not a creature left unread
    expect(r.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });

  it('says when no base creature is named', () => {
    expect(draftCopy('Nobody', ['A quiet figure.'], ctx())).toEqual([
      null,
      ['no base creature found'],
    ]);
  });
});

describe('named NPCs', () => {
  it('copies a one-sentence NPC, with the race as a tag and a title dropped', () => {
    const L = [
      'Captain Ilse Varn is a human **veteran** who guards the gate.',
      'There is a guard at the door.',
      'A stone one is a type of guard.',
      'Old Tam was a guard of the mill.',
      'Ilse Varn is a veteran.',
      'Pell is a halfling bandit captain.',
    ];
    const out = findNamedNpcs(L, loadBaseIndex(BASES), {
      source: 'TST',
      pageOf: (i) => i + 10,
    });
    expect(out.map(([i, m]) => [i, m.name])).toEqual([
      [0, 'Ilse Varn'],
      [5, 'Pell'],
    ]);
    expect(out[0][1]).toEqual({
      name: 'Ilse Varn',
      source: 'TST',
      isNpc: true,
      isNamedCreature: true,
      page: 10,
      type: { type: 'humanoid', tags: ['human'] },
      _copy: {
        name: 'Veteran',
        source: 'MM',
        _mod: {
          '*': {
            mode: 'replaceTxt',
            replace: 'the veteran',
            with: 'Ilse Varn',
            flags: 'i',
          },
        },
      },
    });
  });

  it('skips names that already have a creature', () => {
    const out = findNamedNpcs(
      ['Pell is a halfling bandit captain.'],
      loadBaseIndex(BASES),
      { source: 'TST', skipNames: ['Pell'] },
    );
    expect(out).toEqual([]);
  });
});

describe('convertBook', () => {
  const BOOK = [
    '# Bestiary',
    '',
    '## Bog Lurker',
    '',
    '*Medium monstrosity, unaligned*',
    '',
    '**Armor Class** 13 (natural armor)',
    '',
    '**Hit Points** 22 (4d8 + 4)',
    '',
    '**Speed** 30 ft., swim 30 ft.',
    '',
    '| STR | DEX | CON | INT | WIS | CHA |',
    '|---|---|---|---|---|---|',
    '| 14 (+2) | 12 (+1) | 12 (+1) | 4 (-3) | 10 (+0) | 5 (-3) |',
    '',
    '**Senses** darkvision 60 ft, passive Perception 10',
    '',
    '**Languages** understands Common, telepathy 60 ft',
    '',
    '**Challenge** 1 (200 XP)',
    '',
    '#### Actions',
    '',
    '**Bite.** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 6 (1d8 + 2) piercing damage.',
    '',
    '# Variant: Lurker Kinds',
    '',
    '#### Deep (aquatic)',
    '',
    'A deep lurker has 27 hit points.',
    '',
    '#### Gloom',
    '',
    'A gloom lurker has a climbing speed of 20 feet.',
    '',
    '# The Village',
    '',
    'Marta Quell is a human guard. She keeps the bridge.',
    '',
    '#### Fen Warden',
    '',
    'The fen warden uses the game statistics of a veteran. It has 45 hit points. Wardens walk the reeds at dusk.',
    '',
    '# Appendix',
  ].join('\n');

  it('adds the creatures built from others after the stat blocks, in the Python order', () => {
    const r = convertBook({
      markdown: BOOK,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: BASES,
      modifications: {
        boxes: [{ name: 'Fen Warden', start: '^#### Fen Warden' }],
      },
      variantSets: [
        { heading: 'Variant: Lurker Kinds', base: 'Bog Lurker', stop: '^# ' },
      ],
    });
    expect(r.monster.map((m) => m.name)).toEqual([
      'Bog Lurker',
      'Fen Warden',
      'Marta Quell',
      'Bog Lurker (Deep)',
      'Bog Lurker (Gloom)',
    ]);
    expect(r.monster[3]).toMatchObject({
      hp: { average: 27, formula: '5d8 + 5' },
      _copy: { name: 'Bog Lurker', source: 'TST', _mod: {} },
    });
    expect(r.monster[4]).toMatchObject({
      speed: { walk: 30, swim: 30, climb: 20 },
    });
    expect(r.modProse).toEqual([
      {
        name: 'Fen Warden',
        base: 'Veteran',
        left: ['Wardens walk the reeds at dusk.'],
      },
      { name: 'Marta Quell', base: 'Guard', left: [] },
      { name: 'Bog Lurker (Deep)', base: 'Bog Lurker', left: [] },
      { name: 'Bog Lurker (Gloom)', base: 'Bog Lurker', left: [] },
    ]);
    expect(
      r.report.sections.get('Creatures built from other creatures'),
    ).toEqual([
      'Fen Warden <- Veteran | not used: Wardens walk the reeds at dusk.',
      'Marta Quell <- Guard',
      'Bog Lurker (Deep) <- Bog Lurker',
      'Bog Lurker (Gloom) <- Bog Lurker',
    ]);
    // the last pass: a sense or language ending "ft" gets its period
    expect(r.monster[0].senses).toEqual(['darkvision 60 ft.']);
    expect(r.monster[0].languages).toEqual([
      'understands Common',
      'telepathy 60 ft.',
    ]);
  });

  it('reports a box it cannot find', () => {
    const r = convertBook({
      markdown: BOOK,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: BASES,
      modifications: {
        boxes: [{ name: 'Lost One', start: '^#### Lost One' }],
        namedNpcs: false,
      },
    });
    expect(r.monster.map((m) => m.name)).toEqual(['Bog Lurker']);
    expect(r.report.needs).toContain(
      "modification box 'Lost One': start pattern '^#### Lost One' not found",
    );
  });

  it('ends senses and languages in "ft." on every creature', () => {
    const ms: Monster[] = [
      {
        name: 'A',
        senses: ['blindsight 30 ft '],
        languages: ['telepathy 120 ft'],
      },
      { name: 'B', languages: ['Common', 'aft'] },
    ];
    periodAfterFt(ms);
    expect(ms).toEqual([
      {
        name: 'A',
        senses: ['blindsight 30 ft.'],
        languages: ['telepathy 120 ft.'],
      },
      { name: 'B', languages: ['Common', 'aft'] },
    ]);
  });
});

describe('creatures written as changes to another (decision 69)', () => {
  /** The SRD giant rat, cut down. */
  const RAT: Monster = {
    name: 'Giant Rat',
    source: 'MM',
    size: ['S'],
    type: 'beast',
    hp: { average: 7, formula: '2d6' },
    cr: '1/8',
    trait: [
      { name: 'Keen Smell', entries: ['The rat has advantage on smell.'] },
      { name: 'Pack Tactics', entries: ['The rat has advantage with allies.'] },
    ],
    action: [{ name: 'Bite', entries: ['A bite.'] }],
  };
  const ratCtx = () => ({ ...ctx(), idx: loadBaseIndex([RAT]) });

  it('reads the changes: replaced, removed and added entries, by section', () => {
    expect(
      readChangeList(
        "Replace the Giant Rat's Pack Tactics trait with the Cold Blood trait, and replace its Keen Smell and Bite actions with Frost Sense and Frost Bite. Remove its Pack Tactics trait. It has the following additional Bonus Action: The rat is cold.",
      ),
    ).toEqual({
      base: 'Giant Rat',
      ops: [
        {
          op: 'replace',
          old: ['Pack Tactics'],
          new: ['Cold Blood'],
          prop: 'trait',
        },
        {
          op: 'replace',
          old: ['Keen Smell', 'Bite'],
          new: ['Frost Sense', 'Frost Bite'],
          prop: 'action',
        },
        { op: 'remove', old: ['Pack Tactics'], new: [], prop: 'trait' },
        { op: 'add', old: [], new: null, prop: 'bonus' },
      ],
      left: ['The rat is cold'],
    });
  });

  it("copies the creature it names, the new entries in the replaced ones' places", () => {
    const [mon, left] = draftChangeList(
      'Frost Rat',
      [
        "Replace the Giant Rat's Pack Tactics trait with the Cold Blood trait, and replace its Bite action with Frost Bite.",
        '',
        '**Cold Blood.** The rat has resistance to cold damage.',
        '',
        '**Frost Bite.** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 4 (1d4 + 2) cold damage.',
      ],
      RAT,
      ratCtx(),
      12,
    );
    expect(left).toEqual([]);
    expect(mon).toEqual({
      name: 'Frost Rat',
      source: 'TST',
      page: 12,
      _copy: {
        name: 'Giant Rat',
        source: 'MM',
        _mod: {
          '*': {
            mode: 'replaceTxt',
            replace: 'the giant rat',
            with: 'the frost rat',
            flags: 'i',
          },
          trait: {
            mode: 'replaceArr',
            replace: 'Pack Tactics',
            items: {
              name: 'Cold Blood',
              entries: ['The rat has resistance to cold damage.'],
            },
          },
          action: {
            mode: 'replaceArr',
            replace: 'Bite',
            items: {
              name: 'Frost Bite',
              entries: [
                '{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}4 ({@damage 1d4 + 2}) cold damage.',
              ],
            },
          },
        },
      },
    });
  });

  it('removes and adds entries, one no change names in the section its text says, and notes an entry the base lacks', () => {
    const [mon, left] = draftChangeList(
      'Ash Rat',
      [
        "Remove the Giant Rat's Keen Smell trait and its Tail Whip action. It has the Soot Cloak trait.",
        '**Soot Cloak.** The rat is hard to see in smoke.',
        '**Skitter.** The rat can use this bonus action to move 10 feet.',
      ],
      RAT,
      ratCtx(),
    );
    expect(left).toEqual([
      'replace target "Tail Whip" is not on the Giant Rat',
    ]);
    expect((mon._copy as Record<string, unknown>)._mod).toMatchObject({
      trait: [
        { mode: 'removeArr', names: 'Keen Smell' },
        { mode: 'appendArr', items: { name: 'Soot Cloak' } },
      ],
      bonus: { mode: 'appendArr', items: { name: 'Skitter' } },
    });
  });

  it('builds the creature in convertBook from a box, its embed in place of the changes, its description from its section', () => {
    const md = [
      '# Chapter 1: Vermin',
      '',
      '## Frost Rat',
      '',
      'A frost rat is rimed with ice.',
      '',
      '### Frost Rat',
      '',
      "Replace the Giant Rat's Pack Tactics trait with the Cold Blood trait.",
      '',
      '**Cold Blood.** The rat has resistance to cold damage.',
      '',
      '## Sewers',
      '',
      'Dark tunnels.',
      '',
      '# Chapter 2: Rest',
      '',
      'The end.',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: [RAT],
      modifications: {
        boxes: [
          {
            name: 'Frost Rat',
            start: "^Replace the Giant Rat's Pack Tactics trait",
          },
        ],
        namedNpcs: false,
      },
    });
    expect(
      r.monster.map((m) => [m.name, (m._copy as { name: string }).name]),
    ).toEqual([['Frost Rat', 'Giant Rat']]);
    const ch = r.book.find((s) => s.name === 'Chapter 1: Vermin')!;
    expect(ch.entries[0]).toEqual({
      type: 'entries',
      name: 'Frost Rat',
      entries: [
        'A frost rat is rimed with ice.',
        {
          type: 'statblock',
          tag: 'creature',
          name: 'Frost Rat',
          source: 'TST',
        },
      ],
    });
    expect(r.monsterFluff).toEqual([
      {
        name: 'Frost Rat',
        source: 'TST',
        entries: ['A frost rat is rimed with ice.'],
      },
    ]);
    expect(r.modProse).toEqual([
      { name: 'Frost Rat', base: 'Giant Rat', left: [] },
    ]);
  });

  it("copies the book's own creature of the name before a site creature", () => {
    const md = [
      '# Bestiary',
      '',
      '## Giant Rat',
      '',
      '*Small beast, unaligned*',
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 7 (2d6)',
      '',
      '**Speed** 30 ft.',
      '',
      '| STR | DEX | CON | INT | WIS | CHA |',
      '|---|---|---|---|---|---|',
      '| 7 (-2) | 15 (+2) | 11 (+0) | 2 (-4) | 10 (+0) | 4 (-3) |',
      '',
      '**Senses** darkvision 60 ft., passive Perception 10',
      '',
      '**Challenge** 1/8 (25 XP)',
      '',
      '***Pack Tactics.*** The rat has advantage with allies.',
      '',
      '## Frost Rat',
      '',
      "Replace the Giant Rat's Pack Tactics trait with the Cold Blood trait.",
      '',
      '**Cold Blood.** The rat has resistance to cold damage.',
      '',
      '# Appendix',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: [RAT],
      modifications: {
        boxes: [{ name: 'Frost Rat', start: '^Replace the Giant Rat' }],
        namedNpcs: false,
      },
    });
    expect(r.monster.find((m) => m.name === 'Frost Rat')?._copy).toMatchObject({
      name: 'Giant Rat',
      source: 'TST',
    });
  });
});
