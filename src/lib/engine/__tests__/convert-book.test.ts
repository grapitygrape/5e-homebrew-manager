/**
 * The book converter (engine/convert): book markdown → site spells and
 * creatures, and the tagger their text runs through. The spells here are made
 * up; their layout is what marker exports for real books. The real books are checked by
 * `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  StatblockReader,
  Tagger,
  americanSpelling,
  closeMatches,
  convertBook,
  mdTable,
  similarity,
  spellComponents,
  spellDuration,
  spellRange,
  tableEntry,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [
    ['Worg', 'MM'],
    ['Ogre', 'MM'],
  ],
  spells: [
    ['Fireball', 'PHB'],
    ['Light', 'PHB'],
    ['Ember Lash', 'TSG'],
  ],
  items: [['Potion of Healing', 'DMG']],
  spells2024: [['Fireball', 'XPHB']],
  conditions: ['Blinded', 'Charmed', 'Frightened', 'Poisoned', 'Prone'],
};

const BOOK = [
  '# Chapter 7: Magic',
  '',
  '## Spells',
  '',
  '<span id="page-41-0"></span>',
  '',
  '### Ashen Veil',
  '',
  '*3rd-level blighted evocation (ritual)*',
  '',
  'Casting Time**:** 1 action',
  '',
  '**Range:** 60 feet',
  '',
  '**Components:** V, S, M (a pinch of ash worth 50 gp, which the',
  'spell consumes)',
  '',
  '**Duration:** Concentration, up to 1 minute',
  '',
  'A 20-foot-radius sphere of ash fills a point you choose. Each creature in it must make a Constitution saving throw. On a failed save, a creature takes 4d6 necrotic damage and is blinded until the end of its next turn.',
  '',
  '***At Higher Levels.*** The damage increases by 1d6 for each slot level above 3rd.',
  '',
  '**Available for:** sorcerer, warlock and wizard',
  '',
  '### Spark',
  '',
  '*evocation cantrip*',
  '',
  '**Casting Time:** 1 action',
  '',
  '**Range:** Self (15-foot cone)',
  '',
  '**Components:** V',
  '',
  '**Duration:** Instantaneous',
  '',
  'Make a ranged spell attack. You can also cast *light* or *fireball, ember lash*.',
  '',
  '# Appendix',
].join('\n');

describe('convertBook: spells', () => {
  const r = convertBook({
    markdown: BOOK,
    refs: REFS,
    source: 'TestBook',
    pageOffset: -2,
    sections: { spells: { start: 'Spells', end: 'Appendix' } },
  });
  const [veil, spark] = r.spell;

  it('finds each spell by its heading and level line', () => {
    expect(r.spell.map((s) => s.name)).toEqual(['Ashen Veil', 'Spark']);
    expect(veil).toMatchObject({
      level: 3,
      school: 'V',
      subschools: ['blighted'],
      meta: { ritual: true },
      page: 40,
      source: 'TestBook',
    });
    expect(spark).toMatchObject({ level: 0, school: 'V' });
  });

  it('reads the fields, joining a value broken across lines', () => {
    expect(veil.time).toEqual([{ number: 1, unit: 'action' }]);
    expect(veil.range).toEqual({
      type: 'point',
      distance: { type: 'feet', amount: 60 },
    });
    expect(veil.components).toEqual({
      v: true,
      s: true,
      m: {
        text: 'a pinch of ash worth 50 gp, which the spell consumes',
        cost: 5000,
        consume: true,
      },
    });
    expect(veil.duration).toEqual([
      {
        type: 'timed',
        duration: { type: 'minute', amount: 1 },
        concentration: true,
      },
    ]);
    expect(spark.range).toEqual({
      type: 'cone',
      distance: { type: 'feet', amount: 15 },
    });
  });

  it('tags the text, the higher-level entry and the class list', () => {
    expect(veil.entries[0]).toBe(
      'A 20-foot-radius sphere of ash fills a point you choose. Each creature in it must make a Constitution saving throw. On a failed save, a creature takes {@damage 4d6} necrotic damage and is {@condition blinded} until the end of its next turn.',
    );
    expect(veil.entriesHigherLevel).toEqual([
      {
        type: 'entries',
        name: 'At Higher Levels',
        entries: [
          'The damage increases by {@damage 1d6} for each slot level above 3rd.',
        ],
      },
    ]);
    expect(veil.classes?.fromClassList.map((c) => c.name)).toEqual([
      'Sorcerer',
      'Warlock',
      'Wizard',
    ]);
    expect(spark.entries[0]).toBe(
      'Make a ranged spell attack. You can also cast {@spell light} or {@spell fireball}, {@spell ember lash|tsg}.',
    );
  });

  it("links class lists to the edition's books, the artificer to its own", () => {
    const classes = (edition: 'classic' | 'one') =>
      convertBook({
        markdown: BOOK.replace('sorcerer, warlock', 'artificer, warlock'),
        refs: REFS,
        source: 'TestBook',
        edition,
        sections: { spells: { start: 'Spells', end: 'Appendix' } },
      }).spell[0].classes?.fromClassList.map((c) => `${c.name}|${c.source}`);
    expect(classes('classic')).toEqual([
      'Artificer|TCE',
      'Warlock|PHB',
      'Wizard|PHB',
    ]);
    expect(classes('one')).toEqual([
      'Artificer|EFA',
      'Warlock|XPHB',
      'Wizard|XPHB',
    ]);
  });

  it('reads the importer metadata from the text', () => {
    expect(veil).toMatchObject({
      savingThrow: ['constitution'],
      damageInflict: ['necrotic'],
      conditionInflict: ['blinded'],
      areaTags: ['R', 'S'],
    });
    expect(spark.spellAttack).toEqual(['R']);
  });

  it('logs the markdown repairs it made', () => {
    expect(r.repairs.count('split-bold-labels')).toBe(1);
  });
});

describe('convertBook: spells as marker sets a capitals book', () => {
  // Names in capitals, the classes printed after a 2014 level line, and one spell whose heading marker lost.
  const md = [
    '# SPELL DESCRIPTIONS',
    '',
    '*2nd-level transmutation (Bard, Druid)*',
    '',
    '**Casting Time:** 1 action',
    '',
    'A spell whose heading is lost.',
    '',
    '##### **BUBBLE LIFT**',
    '',
    '*1st-level conjuration (Druid, Wizard)*',
    '',
    '**Casting Time:** 1 action',
    '',
    'You blow a bubble.',
    '',
    '*3rd-level conjuration (Sorcerer)*',
    '',
    '**Casting Time:** 1 action',
    '',
    'Butterflies fill a sphere.',
    '',
    "##### **MONKEY'S GRASP**",
    '',
    '*Conjuration cantrip (Wizard)*',
    '',
    '**Casting Time:** 1 action',
    '',
    'A tail grabs things.',
    '',
    '# Appendix',
  ].join('\n');
  const r = convertBook({
    markdown: md,
    refs: REFS,
    source: 'TestBook',
    sections: { spells: { start: 'SPELL DESCRIPTIONS', end: 'Appendix' } },
  });

  it('reads each named spell, its name in title case and the classes after its level line', () => {
    expect(r.spell.map((s) => s.name)).toEqual([
      'Bubble Lift',
      "Monkey's Grasp",
    ]);
    expect(r.spell[0]).toMatchObject({ level: 1, school: 'C' });
    expect(r.spell[1]).toMatchObject({ level: 0, school: 'C' });
  });

  it('names no spell after the chapter, and keeps a spell whose heading is lost out of the one above', () => {
    expect(JSON.stringify(r.spell[0].entries)).not.toContain('Butterflies');
    expect(r.warnings).toContain(
      'the spell after Bubble Lift has no heading, so it is left as book text',
    );
  });

  it("names an item whose heading marker set a picture in place of, from the PDF's text, and keeps it out of the one above", () => {
    const md = [
      '# Magic Items',
      '',
      '##### **30 ONLY MEMBERS JACKET**',
      '',
      '*Wondrous Item, Uncommon*',
      '',
      'This stylish jacket has illusionary magic sewn into its seams.',
      '',
      '![](_page_176_Picture_0.jpeg)',
      '',
      '*Wondrous Item, Common*',
      '',
      'This well-made hat can come in any shape, size, or form.',
      '',
      '##### **38 SIBLING PURSES**',
      '',
      '*Wondrous Item, Uncommon*',
      '',
      'These two sibling coin pouches open up 5 inches wide.',
      '',
      '![](_page_178_Picture_0.jpeg)',
      '',
      '*Wondrous Item, Uncommon*',
      '',
      'There are a number of these strange beverages on the island.',
      '',
      '# Appendix',
    ].join('\n');
    const pdfText = [
      '30 ONLY MEMBERS JACKET',
      'Wondrous Item, Uncommon',
      'This stylish jacket has illusionary magic sewn into its seams.',
      '30',
      '\f174',
      '31 PAINTER’S SUN HAT',
      'Wondrous Item, Common',
      'This well-made hat can come in any shape, size, or form.',
      '38 SIBLING PURSES',
      'Wondrous Item, Uncommon',
      'These two sibling coin pouches open up 5 inches wide.',
      '38',
      '\f176',
      '39 SODA CANS',
      'Wondrous Item, Uncommon',
      'There are a number of these strange beverages on the',
      'island.',
    ].join('\n');
    const r = convertBook({ markdown: md, refs: REFS, source: 'TestBook', pdfText, sections: {} });
    expect(r.itemPassages.map((i) => i.name)).toEqual(['Only Members Jacket', "Painter's Sun Hat", 'Sibling Purses', 'Soda Cans']);
    // the export lost two of the names: each comes after the last one it has
    expect(r.itemPassages.map((i) => i.after)).toEqual([undefined, '30 ONLY MEMBERS JACKET', undefined, '38 SIBLING PURSES']);
    const { start, end } = r.itemPassages[0];
    expect(r.markdown.split('\n').slice(start, end).join(' ')).not.toContain('hat');
  });

  it('reads a level line whose class list marker set outside the italics', () => {
    const jolt = convertBook({
      markdown: ['# Spells', '', '##### **JOLT**', '', '*Evocation cantrip* (Bard, Wizard)', '', '**Casting Time:** 1 action', '', 'A jolt of electricity.', '', '# Appendix'].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { spells: { start: 'Spells', end: 'Appendix' } },
    });
    expect(jolt.spell.map((s) => s.name)).toEqual(['Jolt']);
    expect(jolt.spell[0]).toMatchObject({ level: 0, school: 'V' });
    expect(JSON.stringify(jolt.spell[0].classes)).toContain('"Bard"');
  });

  it("names a spell whose heading marker lost from the PDF's text, and reads one set above the section's heading", () => {
    // The chapter heading runs across the top of the page, so marker sets it after the page's first spell.
    const above = [
      '##### **6TH LEVEL**',
      '',
      'Crustacean Form',
      '',
      '##### **ARMAMENT**',
      '',
      '*1st-level conjuration (Bard)*',
      '',
      '**Casting Time:** 1 action',
      '',
      'Weapons appear.',
      '',
    ];
    const pdfText = [
      'Crustacean Form',
      'ARMAMENT',
      '1st-level conjuration (Bard)',
      'Casting Time: 1 action',
      'Weapons appear.',
      'SPELL DESCRIPTIONS',
      '\fBEAST TRANSMUTATION',
      '2nd-level transmutation (Bard, Druid)',
      'Casting Time: 1 action',
      'A spell whose heading is lost.',
      'BUBBLE LIFT',
      '1st-level conjuration (Druid, Wizard)',
      'Casting Time: 1 action',
      'You blow a bubble.',
      'BUTTERFLY STORM',
      '3rd-level conjuration (Sorcerer)',
      'Casting Time: 1 action',
      'Butterflies fill a sphere.',
    ].join('\n');
    const withPdf = convertBook({
      markdown: [...above, md].join('\n'),
      refs: REFS,
      source: 'TestBook',
      pdfText,
      sections: { spells: { start: 'SPELL DESCRIPTIONS', end: 'Appendix' } },
    });
    expect(withPdf.spell.map((s) => s.name)).toEqual([
      'Armament',
      'Beast Transmutation',
      'Bubble Lift',
      'Butterfly Storm',
      "Monkey's Grasp",
    ]);
    expect(withPdf.spell[3]).toMatchObject({ level: 3, school: 'C' });
    expect(JSON.stringify(withPdf.spell[3].entries)).toContain('Butterflies');
    expect(withPdf.warnings.join('\n')).not.toContain('has no heading');
  });
});

describe('spell fields', () => {
  it('ranges, components and durations', () => {
    const w: string[] = [];
    expect(spellRange('Touch', w)).toEqual({
      type: 'point',
      distance: { type: 'touch' },
    });
    expect(spellRange('1 mile', w)).toEqual({
      type: 'point',
      distance: { type: 'miles', amount: 1 },
    });
    expect(spellRange('Self (30-foot emanation)', w)).toEqual({
      type: 'emanation',
      distance: { type: 'feet', amount: 30 },
    });
    expect(spellComponents('V, S (a feather)', w)).toEqual({
      v: true,
      s: true,
      m: 'a feather',
    });
    expect(w[0]).toMatch(/without "M"/);
    expect(
      spellComponents(
        'V, M (500 gp worth of fluids and a geode worth 5,000 gp)',
        w,
      ).m,
    ).toMatchObject({ cost: 550000 });
    expect(spellDuration('Until dispelled or triggered', w)).toEqual([
      { type: 'permanent', ends: ['dispel', 'trigger'] },
    ]);
    expect(spellDuration('up to 8 hours', w)).toEqual([
      { type: 'timed', duration: { type: 'hour', amount: 8, upTo: true } },
    ]);
  });
});

describe('Tagger', () => {
  const t = new Tagger({ refs: REFS, localSource: 'TestBook' });
  t.localNames.set('mire hulk', 'Mire Hulk');

  it('links bold creatures, italic spells and items; the rest stays emphasis', () => {
    expect(
      t.convert(
        'A **worg** and two **Ogres** guard a *potion of healing* and a *strange box*.',
      ),
    ).toBe(
      'A {@creature worg} and two {@creature ogre||Ogres} guard a {@item potion of healing|dmg} and a {@i strange box}.',
    );
    expect(t.convert('The **Mire Hulks** roar.')).toBe(
      'The {@creature Mire Hulk|TestBook|Mire Hulks} roar.',
    );
  });

  it('tags 2014 attacks, damage, DCs and counted creatures', () => {
    expect(
      t.convert(
        '*Melee Weapon Attack:* +5 to hit, reach 5 ft. *Hit:* 7 (1d8 + 3) slashing damage. DC 13.',
      ),
    ).toBe(
      '{@atk mw} {@hit 5} to hit, reach 5 ft. {@h}7 ({@damage 1d8 + 3}) slashing damage. {@dc 13}.',
    );
    expect(t.convert('7 (2d6) worgs and 1d4 ogres')).toBe(
      '7 ({@dice 2d6}) {@creature worg||worgs} and {@dice 1d4} {@creature ogre||ogres}',
    );
  });

  it('tags dice that count things as dice, not damage', () => {
    expect(
      t.convert(
        'After 6 (2d6) days, 3 (1d6) **bog imps** and 10 (3d6) villagers arrive with 7 (2d6) gold pieces. A bite deals 4 (1d8) Piercing damage plus 3 (1d6) and more.',
      ),
    ).toBe(
      'After 6 ({@dice 2d6}) days, 3 ({@dice 1d6}) {@b bog imps} and 10 ({@dice 3d6}) villagers arrive with 7 ({@dice 2d6}) gold pieces. A bite deals 4 ({@damage 1d8}) Piercing damage plus 3 ({@damage 1d6}) and more.',
    );
  });

  it('tags dice that restore hit points as dice, not damage, as the site does', () => {
    expect(
      t.convert(
        'It regains 10 (3d6) hit points and gains 5 (1d10) Temporary Hit Points. It takes 7 (2d6) fire damage.',
      ),
    ).toBe(
      'It regains 10 ({@dice 3d6}) hit points and gains 5 ({@dice 1d10}) Temporary Hit Points. It takes 7 ({@damage 2d6}) fire damage.',
    );
  });

  it('tags 2024 stat block wording in a 2024 book', () => {
    const one = new Tagger({ refs: REFS, edition: 'one' });
    expect(
      one.convert(
        '*Melee Attack Roll:* +6, reach 5 ft. *Hit:* 8 (1d10 + 3) Piercing damage.',
      ),
    ).toBe(
      '{@atkr m} {@hit 6}, reach 5 ft. {@h}8 ({@damage 1d10 + 3}) Piercing damage.',
    );
    expect(
      one.convert(
        '*Dexterity Saving Throw:* DC 14. *Failure:* The target is Prone.',
      ),
    ).toBe(
      '{@actSave dex} {@dc 14}. {@actSaveFail} The target is {@condition prone|XPHB}.',
    );
    expect(one.convert('*fireball*')).toBe('{@spell fireball|xphb}');
  });

  it('reads book codes after a name, keeping the words before a bare one', () => {
    const b = new Tagger({
      refs: REFS,
      localSource: 'BB',
      superscripts: { XX: 'BB', YY: 'OtherBook' },
    });
    b.localNames.set('grindle', 'Grindle');
    expect(b.convert('Beware a grindle XX here')).toBe(
      'Beware a {@creature Grindle|BB|grindle} here',
    );
    expect(b.convert('**Grindles**XX and **owlbear**YY')).toBe(
      '{@creature Grindle|BB|Grindles} and {@creature owlbear|OtherBook}',
    );
    expect(new Tagger({ refs: REFS }).convert('a grindle XX')).toBe(
      'a grindle XX',
    );
  });

  it('retags italic names defined later in the book', () => {
    const r = new Tagger({ refs: REFS, localSource: 'TestBook' });
    r.addNames('spells', ['Ashen Veil'], 'TestBook');
    const obj = {
      entries: ['cast {@i ashen veil} or {@i ashen veil and fireball}'],
    };
    expect(r.retag(obj)).toBe(2);
    expect(obj.entries[0]).toBe(
      'cast {@spell ashen veil|TestBook} or {@spell ashen veil|TestBook} and {@spell fireball}',
    );
  });

  it('Tagger.recharge', () => {
    expect(Tagger.recharge('Fire Breath (Recharge 5–6)')).toBe(
      'Fire Breath {@recharge 5}',
    );
    expect(Tagger.recharge('Roar (Recharge 6)')).toBe('Roar {@recharge}');
  });
});

describe('spell links keep the book’s words', () => {
  // The site names some spells after their inventors; the SRD prints them without ("acid arrow", "arcane hand"). Made-up inventors.
  const refs: RefNames = {
    ...REFS,
    spells: [
      ...REFS.spells,
      ["Zorlan's Acid Arrow", 'PHB'],
      ["Irvo's Hand", 'TSG'],
    ],
  };
  const t = new Tagger({ refs });

  it('shows the book’s words when the site names the spell differently', () => {
    expect(t.convert('cast *acid arrow, Arcane Hand, fireball*')).toBe(
      "cast {@spell zorlan's acid arrow||acid arrow}, {@spell irvo's hand|tsg|Arcane Hand}, {@spell fireball}",
    );
  });

  it('adds nothing when only the case differs', () => {
    expect(t.convert('*Fireball, Light*')).toBe(
      '{@spell fireball}, {@spell light}',
    );
    expect(t.convert("*Zorlan's Acid Arrow, light*")).toBe(
      "{@spell zorlan's acid arrow}, {@spell light}",
    );
  });

  it('does the same in a stat block’s spell list', () => {
    const reader = new StatblockReader(t);
    expect(
      reader.parseSpellList('1st level (4 slots): *acid arrow*, *light*'),
    ).toEqual([
      '1st level (4 slots)',
      ["{@spell zorlan's acid arrow||acid arrow}", '{@spell light}'],
    ]);
    expect(
      reader.parseSpellList('3/day each: *arcane hand* (self only)'),
    ).toEqual([
      '3/day each',
      ["{@spell irvo's hand|tsg|arcane hand} (self only)"],
    ]);
  });
});

describe('spell names in British spelling, or misprinted (decision 66)', () => {
  const refs: RefNames = {
    ...REFS,
    spells: [
      ...REFS.spells,
      ['Mage Armor', 'PHB'],
      ['Mage Hand', 'PHB'],
      ['Color Spray', 'PHB'],
    ],
  };
  const t = new Tagger({ refs });

  it('spells a British name the American way, word by word', () => {
    expect(americanSpelling('mage armour')).toBe('mage armor');
    expect(americanSpelling('Colour Spray')).toBe('Color Spray');
    expect(americanSpelling('the centre of the grey defence')).toBe(
      'the center of the gray defense',
    );
    expect(americanSpelling('paralysed, organised')).toBe(
      'paralyzed, organized',
    );
    expect(americanSpelling('fireball')).toBe('fireball');
  });

  it('links a British spelling to the site’s spell with the book’s words', () => {
    expect(t.convert('cast *mage armour* first')).toBe(
      'cast {@spell mage armor||mage armour} first',
    );
    expect(t.convert('*Colour Spray, light*')).toBe(
      '{@spell color spray||Colour Spray}, {@spell light}',
    );
    // after everything is parsed, italic runs of spells are linked again the same way
    const later = {
      entries: ['{@i mage armour}', '{@i fireball and mage armour}'],
    };
    t.retag(later);
    expect(later.entries).toEqual([
      '{@spell mage armor||mage armour}',
      '{@spell fireball} and {@spell mage armor||mage armour}',
    ]);
  });

  it('a stat block keeps the book’s British words, and shows the corrected name for a misprint', () => {
    const reader = new StatblockReader(t);
    expect(
      reader.parseSpellList(
        '1st level (4 slots): mage armour, magic hand, light',
      ),
    ).toEqual([
      '1st level (4 slots)',
      [
        '{@spell mage armor||mage armour}',
        '{@spell mage hand}',
        '{@spell light}',
      ],
    ]);
    expect(reader.parseAc('12 (15 with mage armour)', 'X')).toEqual([
      12,
      {
        ac: 15,
        condition: 'with {@spell mage armor||mage armour}',
        braces: true,
      },
    ]);
    expect(reader.parseAc('12 (15 with mage armor)', 'X')[1]).toMatchObject({
      condition: 'with {@spell mage armor}',
    });
  });
});

describe('tables', () => {
  const t = new Tagger({ refs: REFS });
  it('a roll table, a headerless numbered table, and a sentence carried to a rollless row', () => {
    expect(
      tableEntry(
        mdTable([
          '| d4 | Result |',
          '|---|---|',
          '| 1 - 2 | Rats |',
          '| 3-4 | Bats |',
        ]),
        t,
      ),
    ).toEqual({
      type: 'table',
      colLabels: ['d4', 'Result'],
      colStyles: ['col-2 text-center', ''],
      rows: [
        ['1-2', 'Rats'],
        ['3-4', 'Bats'],
      ],
    });
    expect(
      tableEntry(
        mdTable([
          '| 1 | Rats |',
          '|---|---|',
          '| 2 | Bats |',
          '| 3 | Cats |',
          '| 4 | Owls |',
        ]),
        t,
      )?.colLabels,
    ).toEqual(['d4', '']);
    expect(
      tableEntry(
        mdTable([
          '| d6 | Result |',
          '|---|---|',
          '| 1-3 | The rats swarm |',
          '| | over the cellar. |',
          '| 4-6 | Quiet. |',
        ]),
        t,
      )?.rows,
    ).toEqual([
      ['1-3', 'The rats swarm over the cellar.'],
      ['4-6', 'Quiet.'],
    ]);
  });

  it('an empty header row: no column labels, or a die header over numbered rows', () => {
    const timeline = tableEntry(
      mdTable([
        '| | |',
        '|---|---|',
        '| Year 12 | The river floods. |',
        '| Year 40 | A bridge opens. |',
      ]),
      t,
    );
    expect(timeline).toEqual({
      type: 'table',
      rows: [
        ['Year 12', 'The river floods.'],
        ['Year 40', 'A bridge opens.'],
      ],
    });
    expect(
      tableEntry(
        mdTable([
          '| | |',
          '|---|---|',
          '| 1 | Rats |',
          '| 2 | Bats |',
          '| 3 | Cats |',
          '| 4 | Owls |',
        ]),
        t,
      )?.colLabels,
    ).toEqual(['d4', '']);
  });
});

describe('similarity (difflib)', () => {
  it('matches difflib.SequenceMatcher.ratio and get_close_matches', () => {
    expect(similarity('abcd', 'bcde')).toBe(0.75);
    expect(closeMatches('grindles', ['grindle', 'ogre'], 1, 0.86)).toEqual([
      'grindle',
    ]);
  });
});

describe('convertBook: creatures', () => {
  const BESTIARY = [
    '# Bestiary',
    '',
    '## Mire Hulk',
    '',
    '*Large aberration, chaotic evil*',
    '',
    '**Armour Class** 15 (natural armour)',
    '',
    '**Hit Points** 95 (10d10 + 40)',
    '',
    '**Speed** 30 ft., climb 20 ft.',
    '',
    '| STR | DEX | CON | INT | WIS | CHA |',
    '|---|---|---|---|---|---|',
    '| 20 (+5) | 10 (+0) | 18 (+4) | 3 (-4) | 10 (+0) | 5 (-3) |',
    '',
    '**Damage Resistances** necrotic; bludgeoning from nonmagical attacks',
    '',
    '**Condition Immunities** charmed, frightened',
    '',
    '**Senses** darkvision 60 ft., passive Perception 10',
    '',
    '**Languages** —',
    '',
    '**Challenge** 5 (1,800 XP)',
    '',
    '**Hulking Mass.** The hulk counts as one size larger when it',
    'grapples.',
    '',
    '#### Actions',
    '',
    '**Multiattack.** The hulk makes two slam attacks.',
    '',
    '**Slam.** *Melee Weapon Attack:* +8 to hit, reach 5 ft., one target. *Hit:* 14 (2d8 + 5) bludgeoning damage.',
    '',
    '## Mudling Seer',
    '',
    '*Small humanoid (mudling), neutral evil*',
    '',
    '**Armor Class** 13',
    '',
    '**Hit Points** 27 (6d6 + 6)',
    '',
    '**Speed** 25 ft.',
    '',
    'STR 8 (-1) DEX 16 (+3) CON 12 (+1) INT 10 (+0) WIS 15 (+2) CHA 9 (-1)',
    '',
    '**Challenge** 1 (200 XP)',
    '',
    '**Spellcasting.** The seer is a 3rd-level spellcaster. Its spellcasting ability is Wisdom (spell save DC 12).',
    '',
    'Cantrips (at will): *light*',
    '',
    '1st level (4 slots): *fireball*',
    '',
    '# Ostler',
    '',
    'Medium Humanoid, Neutral',
    '',
    '**AC** 12 **Initiative** +4 (14) **HP** 22 (5d8) **Speed** 30 ft.',
    '',
    '| | | MOD | SAVE | | | MOD | SAVE | | | MOD | SAVE |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| STR | 10 | +0 | +0 | DEX | 14 | +2 | +4 | CON | 10 | +0 | +0 |',
    '| INT | 10 | +0 | +0 | WIS | 12 | +1 | +1 | CHA | 10 | +0 | +0 |',
    '',
    '**Skills** Animal Handling +3 **Senses** Passive Perception 11 **Languages** Common **CR** 1/2 (XP 100; PB +2)',
    '',
    '## Actions',
    '',
    '**Whip.** *Melee Attack Roll:* +4, reach 10 ft. *Hit:* 4 (1d4 + 2) Slashing damage. If the target is a creature, it has the Prone condition.',
    '',
    '# Appendix',
  ].join('\n');
  const r = convertBook({
    markdown: BESTIARY,
    refs: REFS,
    source: 'TestBook',
    sections: {},
  });
  const [hulk, seer, ostler] = r.monster;

  it('reads a 2014 stat block, its fields and sections', () => {
    expect(r.monster.map((m) => m.name)).toEqual([
      'Mire Hulk',
      'Mudling Seer',
      'Ostler',
    ]);
    expect(hulk).toMatchObject({
      size: ['L'],
      type: 'aberration',
      alignment: ['C', 'E'],
      ac: [{ ac: 15, from: ['natural armor'] }],
      hp: { average: 95, formula: '10d10 + 40' },
      speed: { walk: 30, climb: 20 },
      str: 20,
      cha: 5,
      resist: [
        'necrotic',
        {
          resist: ['bludgeoning'],
          note: 'from nonmagical attacks',
          cond: true,
        },
      ],
      conditionImmune: ['charmed', 'frightened'],
      senses: ['darkvision 60 ft.'],
      passive: 10,
      cr: '5',
    });
    expect(hulk.trait).toEqual([
      {
        name: 'Hulking Mass',
        entries: ['The hulk counts as one size larger when it grapples.'],
      },
    ]);
    expect((hulk.action as { name: string; entries: string[] }[])[1]).toEqual({
      name: 'Slam',
      entries: [
        '{@atk mw} {@hit 8} to hit, reach 5 ft., one target. {@h}14 ({@damage 2d8 + 5}) bludgeoning damage.',
      ],
    });
  });

  it('reads spellcasting into a spellcasting block', () => {
    expect(seer).toMatchObject({
      type: { type: 'humanoid', tags: ['mudling'] },
      dex: 16,
      cr: '1',
    });
    expect(seer.spellcasting).toEqual([
      {
        name: 'Spellcasting',
        type: 'spellcasting',
        headerEntries: [
          'The seer is a 3rd-level spellcaster. Its spellcasting ability is Wisdom (spell save {@dc 12}).',
        ],
        ability: 'wis',
        spells: {
          '0': { spells: ['{@spell light}'] },
          '1': { spells: ['{@spell fireball}'], slots: 4 },
        },
      },
    ]);
  });

  it('reads a 2024 stat block: initiative, saves from the table, CR with PB', () => {
    expect(ostler).toMatchObject({
      size: ['M'],
      type: 'humanoid',
      alignment: ['N'],
      ac: [12],
      initiative: { proficiency: 1 },
      dex: 14,
      save: { dex: '+4' },
      skill: { 'animal handling': '+3' },
      passive: 11,
      languages: ['Common'],
      cr: '1/2',
    });
    expect(ostler._v2024).toBeUndefined();
    expect((ostler.action as { entries: string[] }[])[0].entries[0]).toContain(
      '{@atkr m} {@hit 4}',
    );
  });

  it("reads a summon's stat block: no challenge rating, fields run together, entry names in italics", () => {
    // As marker exports a summon spell's creature; it ends the text, so the reader has few lines left.
    const md = [
      '# Spirits',
      '',
      '## **Ooze Spirit**',
      '',
      '*Small ooze, unaligned*',
      '',
      '**Armor Class** 6 + the level of the spell (natural armor) **Hit Points** 5 + 10 for each spell level above 1st **Speed** 10 ft.',
      '',
      '**STR DEX CON INT WIS CHA** 12 (+1) 6 (−2) 12 (+1) 1 (−5) 1 (−5) 1 (−5)',
      '',
      '**Languages** understands the languages you speak **Challenge** — **Proficiency Bonus** equals your bonus',
      '',
      '##### **Actions**',
      '',
      "*Multiattack.* The ooze makes a number of attacks equal to half this spell's level (rounded down).",
      '',
      "*Pseudopod. Melee Weapon Attack:* your spell attack modifier to hit, reach 5 ft., one target. *Hit:* 1d4 + 3 + the spell's level acid damage.",
    ].join('\n');
    const [ooze] = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    }).monster;
    expect(ooze).toMatchObject({
      name: 'Ooze Spirit',
      ac: [{ ac: 6, condition: '+ the level of the spell (natural armor)' }],
      hp: { special: '5 + 10 for each spell level above 1st' },
      speed: { walk: 10 },
    });
    const actions = ooze.action as { name: string; entries: string[] }[];
    expect(actions.map((a) => a.name)).toEqual(['Multiattack', 'Pseudopod']);
    expect(actions[1].entries[0]).toMatch(
      /^\{@atk mw\} \{@hitYourSpellAttack\} to hit, reach 5 ft\., one target\. \{@h\}/,
    );
  });

  it('reads a challenge rating printed as a dash as none, and warns of nothing', () => {
    // Summoned creatures print "—" for their challenge rating, in either layout; the site leaves `cr` out.
    const md = [
      '# Spirits',
      '',
      '## **Ember Spirit**',
      '',
      '*Small elemental, unaligned*',
      '',
      '**Armor Class** 13 + the level of the spell',
      '',
      '**Hit Points** 20 + 10 for each spell level above 2nd',
      '',
      '**Speed** 30 ft.',
      '',
      '**STR DEX CON INT WIS CHA** 10 (+0) 14 (+2) 12 (+1) 4 (−3) 10 (+0) 6 (−2)',
      '',
      '**Languages** understands the languages you speak',
      '',
      '**Challenge** — **Proficiency Bonus** equals your bonus',
      '',
      '##### **Actions**',
      '',
      "*Flare. Melee Weapon Attack:* your spell attack modifier to hit, reach 5 ft., one target. *Hit:* 1d6 + 2 + the spell's level fire damage.",
      '',
      '# Thorn Spirit',
      '',
      'Medium Plant, Unaligned',
      '',
      '**AC** 12 **Initiative** +2 (12) **HP** 30 (4d8 + 12) **Speed** 30 ft.',
      '',
      '| | | MOD | SAVE | | | MOD | SAVE | | | MOD | SAVE |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|',
      '| STR | 14 | +2 | +2 | DEX | 14 | +2 | +2 | CON | 16 | +3 | +3 |',
      '| INT | 4 | −3 | −3 | WIS | 10 | +0 | +0 | CHA | 6 | −2 | −2 |',
      '',
      '**Senses** Passive Perception 10 **Languages** understands the languages you speak **CR** — (XP 0; PB equals your bonus)',
      '',
      '## Actions',
      '',
      '**Lash.** *Melee Attack Roll:* +4, reach 10 ft. *Hit:* 6 (1d8 + 2) Piercing damage.',
      '',
      '# Appendix',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(r.monster.map((m) => m.name)).toEqual([
      'Ember Spirit',
      'Thorn Spirit',
    ]);
    for (const m of r.monster) expect(m.cr).toBeUndefined();
    expect(r.report.needs.filter((n) => /stat block/.test(String(n)))).toEqual(
      [],
    );
  });

  it('takes no row of a table of terms naming Armor Class for a stat block', () => {
    // Adventures open with a table of the game's terms; its Armor Class row has no value.
    const md = [
      '# Running This Adventure',
      '',
      '| Term | Abbrev. | Definition |',
      '|---|---|---|',
      '| Hit points | hp | A measure of vitality |',
      '| Armor Class | AC | A measure of defenses; an attack hits |',
      '',
      '# Creatures',
      '',
      '## **Moss Crawler**',
      '',
      '*Small beast, unaligned*',
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 9 (2d8)',
      '',
      '**Speed** 30 ft.',
      '',
      '**STR DEX CON INT WIS CHA** 10 (+0) 14 (+2) 10 (+0) 3 (−4) 10 (+0) 5 (−3)',
      '',
      '**Senses** passive Perception 10',
      '',
      '**Languages** —',
      '',
      '**Challenge** 1/8 (25 XP)',
      '',
      '***Bite.*** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 4 (1d4 + 2) piercing damage.',
      '',
      '# Appendix',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(r.monster.map((m) => m.name)).toEqual(['Moss Crawler']);
    expect(r.report.needs.filter((n) => /stat block/.test(String(n)))).toEqual(
      [],
    );
  });

  it('keeps a score whose bracket shows the save, not the modifier, and raises no warning for it', () => {
    // Classic stat blocks sometimes print the save in the bracket (proficiency and other bonuses in).
    const md = [
      '# Bestiary',
      '',
      '## **Moss Crawler**',
      '',
      '*Small beast, unaligned*',
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 9 (2d8)',
      '',
      '**Speed** 30 ft.',
      '',
      '**STR DEX CON INT WIS CHA** 10 (+0) 17 (+4) 10 (+0) 3 (−4) 8 (+1) 5 (−3)',
      '',
      '**Challenge** 1/4 (50 XP)',
    ].join('\n');
    const { monster, report } = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(monster[0]).toMatchObject({ dex: 17, wis: 8 });
    expect(report.sections.get('Stat block parser warnings') ?? []).toEqual([]);
    expect(report.records).toEqual([]);
  });

  it('names a stat block past the section headings marker put above it, and without the section joined to its name', () => {
    const block = (size: string) => [
      `*${size} beast, unaligned*`,
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 9 (2d8)',
      '',
      '**Speed** 30 ft., climbing 30 ft.',
      '',
      '| STR | DEX | CON | INT | WIS | CHA |',
      '|---|---|---|---|---|---|',
      '| 10 (+0) | 10 (+0) | 10 (+0) | 3 (-4) | 10 (+0) | 5 (-3) |',
      '',
      '**Challenge** 1/4 (50 XP)',
      '',
    ];
    const md = [
      '# Bestiary',
      '',
      '### Bestial Spirit',
      '',
      '#### Actions',
      '',
      '#### Reactions',
      '',
      ...block('Medium'),
      '### GIANT VENUS FLY RAT Actions',
      '',
      ...block('Large'),
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(r.monster.map((m) => m.name)).toEqual([
      'Bestial Spirit',
      'Giant Venus Fly Rat',
    ]);
  });

  it('names no creature after a field of the block beside it', () => {
    // Two blocks side by side: the second one's name is lost, and the line above its Armor Class is the first's Speed.
    const md = [
      '# Bestiary',
      '',
      '### Beast Spirit',
      '',
      '*Tiny beast, unaligned*',
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 18 (4d4 + 8)',
      '',
      '**Speed** 30 ft., climbing 30 ft.',
      '',
      '**Armor Class** 15',
      '',
      '**Hit Points** 49 (11d4 + 22)',
      '',
      '**Speed** 30 ft., climbing 30 ft.',
      '',
      '| STR | DEX | CON | INT | WIS | CHA |',
      '|---|---|---|---|---|---|',
      '| 12 (+1) | 12 (+1) | 14 (+2) | 8 (-1) | 10 (+0) | 4 (-3) |',
      '',
      '**Challenge** 1/2 (100 XP)',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(r.monster.map((m) => m.name)).not.toContain(
      'Speed 30 ft., climbing 30 ft.',
    );
  });

  it('skips a stat block with no Challenge line near the end of the text', () => {
    const md = [
      '## Bog Wight',
      '',
      '*Medium undead, neutral evil*',
      '',
      '**Armor Class** 12',
      '',
      '**Hit Points** 22 (5d8)',
    ].join('\n');
    expect(
      convertBook({
        markdown: md,
        refs: REFS,
        source: 'TestBook',
        sections: {},
      }).monster,
    ).toEqual([]);
  });
});
