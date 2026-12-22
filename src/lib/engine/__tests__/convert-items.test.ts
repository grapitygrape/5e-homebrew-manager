/**
 * Magic items and magic variants (engine/convert/items.ts) and the block
 * builder their bodies go through (book.ts). The items are made up; their
 * layout is what marker exports for real books (a heading, an italic type
 * line, paragraphs and lists). The real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  buildChapter,
  convertBook,
  itemNumbers,
  tokenize,
  type BaseItem,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [['Ogre', 'MM']],
  spells: [
    ['Fireball', 'PHB'],
    ['Light', 'PHB'],
    ['Haste', 'PHB'],
    ['Slow', 'PHB'],
  ],
  items: [['Potion of Healing', 'DMG']],
  conditions: ['Frightened', 'Poisoned'],
};

const BASE: BaseItem[] = [
  {
    name: 'Longsword',
    source: 'PHB',
    type: 'M',
    weaponCategory: 'martial',
    dmg1: '1d8',
    dmg2: '1d10',
    dmgType: 'S',
    property: ['V'],
    weight: 3,
  },
  { name: 'Longsword', source: 'XPHB', type: 'M|XPHB', dmg1: '1d8' },
  {
    name: 'Quarterstaff',
    source: 'PHB',
    type: 'M',
    weaponCategory: 'simple',
    dmg1: '1d6',
    dmg2: '1d8',
    dmgType: 'B',
    property: ['V'],
    weight: 4,
  },
  {
    name: 'Chain Mail',
    source: 'PHB',
    type: 'HA',
    ac: 16,
    strength: '13',
    stealth: true,
    weight: 55,
  },
];

const BOOK = [
  '# Chapter 3: Treasure',
  '',
  '## Magic Items',
  '',
  '### Ember Blade',
  '',
  '*Weapon (longsword), rare (requires attunement by a paladin or ranger)*',
  '',
  'You have a +1 bonus to attack and damage rolls made with this magic weapon.',
  'The blade sheds *light* while drawn.',
  '',
  '### Stormglass Staff',
  '',
  '*Staff, very rare (requires attunement by a spellcaster)*',
  '',
  'While holding this staff, you gain a +2 bonus to spell attack rolls. The staff has 10 charges.',
  'You can expend 3 charges to cast *fireball* from it. You can cast *light* at will.',
  'You can also cast *haste and slow* once per day.',
  'The staff regains 1d6 + 4 expended charges daily at dawn.',
  '',
  '### Reaver Edge',
  '',
  '*Weapon (any sword), uncommon*',
  '',
  'You have a +2 bonus to attack and damage rolls made with this magic weapon.',
  '',
  '### Warden Mail',
  '',
  '*Armour (chainmail), rare*',
  '',
  'While wearing this armor, you have resistance to cold and fire damage.',
  '',
  '### Tincture of Courage',
  '',
  '*Potion, common*',
  '',
  '**Taste.** Bitter',
  '',
  '- One dose.',
  '- Lasts an hour.',
  '',
  '## Appendix',
  '',
  'Bring an *ember blade* to the fight.',
].join('\n');

describe('convertBook: items', () => {
  const r = convertBook({
    markdown: BOOK,
    refs: REFS,
    source: 'TestBook',
    sections: { items: { start: 'Magic Items', end: 'Appendix' } },
    baseItems: BASE,
  });
  const byName = Object.fromEntries(r.item.map((i) => [i.name, i]));

  it('finds each item by its heading and type line; "any sword" is a variant', () => {
    expect(r.item.map((i) => i.name)).toEqual([
      'Ember Blade',
      'Stormglass Staff',
      'Warden Mail',
      'Tincture of Courage',
    ]);
    expect(r.magicvariant).toEqual([
      {
        name: 'Reaver Edge',
        type: 'GV|DMG',
        requires: [{ sword: true }],
        inherits: {
          namePrefix: 'Reaver Edge ',
          source: 'TestBook',
          page: 1,
          rarity: 'uncommon',
          entries: [
            'You have a +2 bonus to attack and damage rolls made with this magic weapon.',
          ],
          bonusWeapon: '+2',
        },
      },
    ]);
  });

  it("takes a weapon's statistics from its 2014 base item, and attunement by class", () => {
    expect(byName['Ember Blade']).toMatchObject({
      rarity: 'rare',
      reqAttune: 'by a paladin or ranger',
      reqAttuneTags: [{ class: 'paladin' }, { class: 'ranger' }],
      baseItem: 'longsword|phb',
      type: 'M',
      dmg1: '1d8',
      dmg2: '1d10',
      weight: 3,
      bonusWeapon: '+1',
    });
  });

  it('reads a staff: base quarterstaff, spell bonus, charges, recharge and its spells by how often', () => {
    expect(byName['Stormglass Staff']).toMatchObject({
      type: 'M',
      staff: true,
      baseItem: 'quarterstaff|phb',
      dmg1: '1d6',
      reqAttuneTags: [{ spellcasting: true }],
      bonusSpellAttack: '+2',
      charges: 10,
      recharge: 'dawn',
      rechargeAmount: '{@dice 1d6+4}',
      attachedSpells: {
        charges: { '3': ['fireball'] },
        will: ['light'],
        daily: { '1e': ['haste', 'slow'] },
      },
    });
  });

  it('maps short armor names and reads resistances', () => {
    expect(byName['Warden Mail']).toMatchObject({
      baseItem: 'chain mail|phb',
      type: 'HA',
      ac: 16,
      strength: '13',
      stealth: true,
      resist: ['cold', 'fire'],
    });
  });

  it('builds the body: bold lead-ins as named entries, lists; a potion is consumable', () => {
    expect(byName['Tincture of Courage']).toMatchObject({
      type: 'P',
      miscTags: ['CNS'],
      entries: [
        { type: 'entries', name: 'Taste', entries: ['Bitter'] },
        { type: 'list', items: ['One dose.', 'Lasts an hour.'] },
      ],
    });
  });

  it("links the book's own items named in italics", () => {
    expect(r.markdown).toContain('Bring an *ember blade*');
    expect(byName['Ember Blade'].entries).toEqual([
      'You have a +1 bonus to attack and damage rolls made with this magic weapon. The blade sheds {@spell light} while drawn.',
    ]);
  });
});

describe('convertBook: attunement as a 2024 book prints it', () => {
  // "Requires Attunement" capitalized: the parenthesis was kept in reqAttune
  // ("(Requires Attunement") and no class or spellcaster tag was read; a
  // class without spells (monk) was never tagged.
  const r = convertBook({
    markdown: [
      '## Magic Items',
      '',
      '### Frost Ward',
      '',
      '*Armor (any), Rare (Requires Attunement)*',
      '',
      'While wearing this armor, you have Resistance to Cold damage.',
      '',
      '### Seer Lens',
      '',
      '*Wondrous Item, Uncommon (Requires Attunement by a Wizard)*',
      '',
      'While wearing this lens, you can read any writing.',
      '',
      '### Still Wraps',
      '',
      '*Wondrous Item, Rare (Requires Attunement by a Monk)*',
      '',
      'While wearing these wraps, your Speed increases by 10 feet.',
      '',
      '### Hollow Rod',
      '',
      '*Rod, Rare (Requires Attunement by a Spellcaster)*',
      '',
      'While holding this rod, your spell save DC increases by 1.',
      '',
      '## Appendix',
    ].join('\n'),
    refs: REFS,
    source: 'TestBook',
    edition: 'one',
    sections: { items: { start: 'Magic Items', end: 'Appendix' } },
    baseItems: BASE,
  });
  const byName = Object.fromEntries(r.item.map((i) => [i.name, i]));

  it('reads "Requires Attunement" in any letter case', () => {
    // "Armor (any)": a magic variant
    expect(r.magicvariant[0]).toMatchObject({
      name: 'Frost Ward',
      inherits: { reqAttune: true },
    });
    expect(byName['Seer Lens']).toMatchObject({
      reqAttune: 'by a Wizard',
      reqAttuneTags: [{ class: 'wizard' }],
    });
    expect(byName['Still Wraps']).toMatchObject({
      reqAttune: 'by a Monk',
      reqAttuneTags: [{ class: 'monk' }],
    });
    expect(byName['Hollow Rod']).toMatchObject({
      reqAttune: 'by a Spellcaster',
      reqAttuneTags: [{ spellcasting: true }],
    });
  });
});

describe('convertBook: type lines read as printed', () => {
  // "(any)" alone, a misspelt "Wonderous", a plural "Weapons": each was "not
  // mapped" and became a wondrous item.
  const r = convertBook({
    markdown: [
      '## Magic Items',
      '',
      '### Rime Plate',
      '',
      '*Armor (any), Rare*',
      '',
      'While wearing this armor, you have Resistance to Cold damage.',
      '',
      '### Keen Edge',
      '',
      '*Weapon (any), Uncommon (Requires Attunement by a Ranger)*',
      '',
      'You gain a +1 bonus to attack and damage rolls made with this magic weapon.',
      '',
      '### Gale Cape',
      '',
      '*Wonderous Item, Uncommon*',
      '',
      'While wearing this cape, you can cast *light*.',
      '',
      '### Twin Fang',
      '',
      '*Weapons (longsword), Rare*',
      '',
      'You gain a +2 bonus to attack and damage rolls made with this magic weapon.',
      '',
      '## Appendix',
    ].join('\n'),
    refs: REFS,
    source: 'TestBook',
    sections: { items: { start: 'Magic Items', end: 'Appendix' } },
    baseItems: BASE,
  });
  const byName = Object.fromEntries(r.item.map((i) => [i.name, i]));

  it('"Armor (any)" and "Weapon (any)" are magic variants of any armor or weapon', () => {
    expect(r.magicvariant.map((v) => [v.name, v.requires])).toEqual([
      ['Rime Plate', [{ armor: true }]],
      ['Keen Edge', [{ weapon: true }]],
    ]);
  });

  it("keeps a variant's attunement tags", () => {
    expect(r.magicvariant[1].inherits).toMatchObject({
      reqAttune: 'by a Ranger',
      reqAttuneTags: [{ class: 'ranger' }],
    });
  });

  it('reads "Wonderous" as wondrous and "Weapons (longsword)" as its base item', () => {
    expect(r.item.map((i) => i.name)).toEqual(['Gale Cape', 'Twin Fang']);
    expect(byName['Gale Cape'].wondrous).toBe(true);
    expect(byName['Twin Fang']).toMatchObject({
      baseItem: 'longsword|phb',
      type: 'M',
      bonusWeapon: '+2',
    });
    expect(JSON.stringify(r.report)).not.toMatch(/not mapped/);
  });
});

describe('itemNumbers', () => {
  const spells = new Map<string, [string, string]>([
    ['light', ['Light', 'PHB']],
    ['glimmer', ['Glimmer', 'TestBook']],
  ]);
  it('lists spells cast with no stated frequency, sorted and once each', () => {
    const it: Record<string, unknown> = {};
    itemNumbers(
      it,
      'You can cast *light* from it. You can cast *glimmer* or *light* with it.',
      spells,
    );
    expect(it.attachedSpells).toEqual(['glimmer|testbook', 'light']);
  });
  it('keeps charges that are lost from recharging', () => {
    const it: Record<string, unknown> = {};
    itemNumbers(
      it,
      'The wand has 7 charges. It regains 1d6 expended charges daily at dawn. When the last is used, all its charges are lost.',
      spells,
    );
    expect(it).toEqual({ charges: 7 });
  });
});

describe('book blocks', () => {
  const tagger = new Tagger({ refs: REFS });
  it('rejoins a paragraph split by a heading, and a lowercase line after a list', () => {
    const L = [
      'The door opens onto a hall where',
      '',
      '### Hall',
      '',
      'the ogre waits.',
      '',
      '- a table',
      '',
      'and two chairs',
    ];
    const sec = buildChapter('Rooms', tokenize(L, 0, L.length), {
      tagger,
      source: 'TestBook',
    });
    expect(sec.entries).toEqual([
      'The door opens onto a hall where the ogre waits.',
      {
        type: 'entries',
        name: 'Hall',
        entries: [{ type: 'list', items: ['a table and two chairs'] }],
      },
    ]);
  });
});

describe('magic items as marker sets a capitals book', () => {
  it('drops the picture number, uses title case, and reads a type line set as a heading', () => {
    const md = [
      '# MAGIC ITEMS',
      '',
      '##### **1 ANGLERFISH HELM**',
      '',
      '*Wondrous Item, Uncommon (Requires Attunement)*',
      '',
      'A helmet with a light.',
      '',
      '##### **11 CRT TV & CHICKEN TIMER**',
      '',
      '*Wondrous Item, Rare*',
      '',
      'A television.',
      '',
      '##### **12 CUBE OF CUBES**',
      '',
      '##### *Wondrous Item, Rare*',
      '',
      'A puzzle of shifting tiles.',
      '',
      '# SPELLS',
    ].join('\n');
    const r = convertBook({
      markdown: md,
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'MAGIC ITEMS', end: 'SPELLS' } },
    });
    expect(r.item.map((i) => i.name)).toEqual([
      'Anglerfish Helm',
      'CRT TV & Chicken Timer',
      'Cube of Cubes',
    ]);
    expect(r.item[2]).toMatchObject({ rarity: 'rare', wondrous: true });
  });
});

describe('convertBook: a type line that names several base items or a kind of armor', () => {
  // Written as wondrous items, with an "item kind not mapped" warning.
  const line = (name: string, type: string) => [
    `### ${name}`,
    '',
    `*${type}, rare (requires attunement)*`,
    '',
    'You have a +1 bonus to attack and damage rolls made with this magic weapon.',
    '',
  ];
  const book = (edition?: 'one') =>
    convertBook({
      edition,
      markdown: [
        '## Magic Items',
        '',
        ...line('Twinned Edge', 'Weapon (longsword or quarterstaff)'),
        ...line('Moth Coat', 'Armor (light)'),
        ...line('Iron Oath', 'Armor (medium or heavy)'),
        ...line('Marsh Hide', 'Armor (leather or studded leather)'),
        ...line('Odd Edge', 'Weapon (longsword or moonhook)'),
        '## Appendix',
        '',
        'The end.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Magic Items', end: 'Appendix' } },
      baseItems: [
        ...BASE,
        { name: 'Quarterstaff', source: 'XPHB', type: 'M|XPHB', dmg1: '1d6' },
        ...['PHB', 'XPHB'].flatMap((source) =>
          ['Leather Armor', 'Studded Leather Armor'].map((name) => ({
            name,
            source,
          })),
        ),
      ],
    });
  const r = book();
  const requires = Object.fromEntries(
    r.magicvariant.map((v) => [v.name, v.requires]),
  );

  it('makes a magic variant of the base items or the kind', () => {
    expect(requires).toEqual({
      'Twinned Edge': [
        { name: 'Longsword', source: 'PHB' },
        { name: 'Quarterstaff', source: 'PHB' },
      ],
      'Moth Coat': [{ type: 'LA' }],
      'Iron Oath': [{ type: 'MA' }, { type: 'HA' }],
      'Marsh Hide': [
        { name: 'Leather Armor', source: 'PHB' },
        { name: 'Studded Leather Armor', source: 'PHB' },
      ],
    });
    expect(r.magicvariant[0].inherits).toMatchObject({
      namePrefix: 'Twinned Edge ',
      rarity: 'rare',
      reqAttune: true,
      bonusWeapon: '+1',
    });
  });

  it("names a 2024 book's own base items, the only ones the site applies it to", () => {
    const one = book('one').magicvariant.map((v) => v.requires);
    expect(one).toEqual([
      [
        { name: 'Longsword', source: 'XPHB' },
        { name: 'Quarterstaff', source: 'XPHB' },
      ],
      [{ type: 'LA|XPHB' }],
      [{ type: 'MA|XPHB' }, { type: 'HA|XPHB' }],
      [
        { name: 'Leather Armor', source: 'XPHB' },
        { name: 'Studded Leather Armor', source: 'XPHB' },
      ],
    ]);
  });

  it('leaves one it only knows in part as it was, with the warning', () => {
    expect(r.item.map((i) => i.name)).toEqual(['Odd Edge']);
    expect(
      r.report.sections.get('Item parser notes and repairs')?.join(' '),
    ).toContain('Odd Edge: item kind');
  });
});

describe('convertBook: type lines set another way', () => {
  const book = (lines: string[], edition?: 'one') =>
    convertBook({
      edition,
      markdown: ['## Magic Items', '', ...lines, '', '## Appendix', ''].join(
        '\n',
      ),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Magic Items', end: 'Appendix' } },
      baseItems: [
        ...BASE,
        ...['PHB', 'XPHB'].map((source) => ({
          name: 'Lute',
          source,
          type: source === 'PHB' ? 'INS' : 'INS|XPHB',
          weight: 2,
        })),
      ],
    });
  const notRead = (r: ReturnType<typeof book>) =>
    r.report.needs.filter((n) => /not read/.test(n));

  it('reads periods between the parts, and attunement without parentheses', () => {
    const r = book([
      '### Oath Edge',
      '',
      '*Weapon (any sword). Very Rare. Requires Attunement by a Paladin.*',
      '',
      'The blade hums.',
      '',
      '### Salt Ring',
      '',
      '*Ring, rare, requires attunement*',
      '',
      'It tastes of the sea.',
    ]);
    expect(r.magicvariant).toHaveLength(1);
    expect(r.magicvariant[0].inherits).toMatchObject({
      rarity: 'very rare',
      reqAttune: 'by a Paladin',
      reqAttuneTags: [{ class: 'paladin' }],
      entries: ['The blade hums.'],
    });
    expect(r.item).toEqual([
      expect.objectContaining({
        name: 'Salt Ring',
        rarity: 'rare',
        reqAttune: true,
        entries: ['It tastes of the sea.'],
      }),
    ]);
    expect(notRead(r)).toEqual([]);
  });

  it('reads a type line that runs into the description, and keeps the description whole', () => {
    const r = book([
      '### Moth Circlet',
      '',
      '*Wondrous Item, Rare (Requires Attunement by a spellcaster)* This circlet is made of wings.',
      '',
      'It sheds dust.',
      '',
      '### Tin Rod',
      '',
      '*Rod, uncommon* (requires attunement) The rod is light.',
    ]);
    expect(r.item).toEqual([
      expect.objectContaining({
        name: 'Moth Circlet',
        wondrous: true,
        rarity: 'rare',
        reqAttune: 'by a spellcaster',
        reqAttuneTags: [{ spellcasting: true }],
        entries: ['This circlet is made of wings.', 'It sheds dust.'],
      }),
      expect.objectContaining({
        name: 'Tin Rod',
        reqAttune: true,
        entries: ['The rod is light.'],
      }),
    ]);
  });

  it('reads a type line split over lines, wherever it was cut', () => {
    const cut = (name: string, ...parts: string[]) => [
      `### ${name}`,
      '',
      ...parts.flatMap((p) => [p, '']),
      `The text of ${name}.`,
      '',
    ];
    const r = book([
      ...cut(
        'Twin Maul',
        '*Weapon (longsword or quarterstaff),*',
        '*Legendary (Requires Attunement)*',
      ),
      ...cut('Fog Cloak', '*Wondrous Item*', '*Rare*'),
      ...cut(
        'Bog Wand',
        '*Wand, Very*',
        '*Rare (requires attunement by a*',
        '*druid)*',
      ),
      ...cut('Ash Staff', '*Staff, rare*', '*(requires attunement)*'),
      ...cut('Pond Mail', '*Armor (chain mail),*', '## *Rare*'),
    ]);
    expect(r.magicvariant.map((v) => [v.name, v.inherits.rarity])).toEqual([
      ['Twin Maul', 'legendary'],
    ]);
    expect(r.magicvariant[0].inherits.reqAttune).toBe(true);
    expect(
      r.item.map((i) => [i.name, i.rarity, i.reqAttune, i.entries]),
    ).toEqual([
      ['Fog Cloak', 'rare', undefined, ['The text of Fog Cloak.']],
      ['Bog Wand', 'very rare', 'by a druid', ['The text of Bog Wand.']],
      ['Ash Staff', 'rare', true, ['The text of Ash Staff.']],
      ['Pond Mail', 'rare', undefined, ['The text of Pond Mail.']],
    ]);
    expect(notRead(r)).toEqual([]);
  });

  it('writes an instrument as the site does: wondrous, of its base item when the line names one', () => {
    const lines = [
      '### Gull Lute',
      '',
      '*Instrument (lute), rare (requires attunement by a bard)*',
      '',
      'You gain a +1 bonus to your spell attack rolls and spell save DC.',
      '',
      '### Reed Song',
      '',
      '*Instrument (lute or moonpipe),*',
      '',
      '*Uncommon*',
      '',
      'It whistles.',
    ];
    const r = book(lines);
    expect(r.item[0]).toMatchObject({
      type: 'INS',
      wondrous: true,
      baseItem: 'lute|phb',
      reqAttuneTags: [{ class: 'bard' }],
      bonusSpellAttack: '+1',
      bonusSpellSaveDc: '+1',
    });
    // two names, one of them unknown: no base item is picked
    expect(r.item[1]).toMatchObject({ type: 'INS', wondrous: true });
    expect(r.item[1]).not.toHaveProperty('baseItem');
    expect(book(lines, 'one').item[0]).toMatchObject({
      type: 'INS|XPHB',
      baseItem: 'lute|xphb',
    });
  });

  it('takes no sentence for a type line', () => {
    const r = book([
      '### Prices',
      '',
      '*Wand, rare* items cost more.',
      '',
      '### The Old King',
      '',
      '*He left the hall. Rare.*',
      '',
      '### Rings',
      '',
      '*Ring the bell,*',
      '',
      '*rare guest.*',
      '',
      '### Moth Rod',
      '',
      '*Rod, common*',
      '',
      '*Rare* are those who hold it.',
    ]);
    expect(r.item.map((i) => i.name)).toEqual(['Moth Rod']);
    expect(r.item[0].entries).toHaveLength(1);
    expect(notRead(r)).toEqual([]);
  });

  it('reads one set as a heading outside the items section', () => {
    const r = convertBook({
      markdown: [
        '# Treasure',
        '',
        'None.',
        '',
        '# The Lair',
        '',
        '## Fen Key',
        '',
        '## *Wondrous Item, Rare*',
        '',
        'A key of bone.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Treasure', end: 'The Lair' } },
    });
    expect(r.item).toEqual([
      expect.objectContaining({ name: 'Fen Key', entries: ['A key of bone.'] }),
    ]);
  });

  it('reads the bonus "to attack rolls and damage rolls"', () => {
    const it: Record<string, unknown> = {};
    itemNumbers(
      it,
      'You gain a +3 bonus to attack rolls and damage rolls made with this weapon.',
      new Map(),
    );
    expect(it.bonusWeapon).toBe('+3');
  });
});

describe("convertBook: an item whose name and type line only the PDF's text has", () => {
  const page = (n: number) => `<span id="page-${n - 1}-0"></span>`;
  /** A book of two items; the second's name and type line were set in art. `printed` is what the PDF has under its name. */
  const book = (printed: string[], under: string[] = []) =>
    convertBook({
      markdown: [
        `${page(1)}# Magic Items`,
        '',
        '## Salt Ring',
        '',
        '*Ring, rare*',
        '',
        'It tastes of the sea, and of the old harbor.',
        '',
        `${page(2)}![](_page_1_Picture_0.jpeg)`,
        '',
        ...under,
        'You gain a +2 bonus to attack and damage rolls made with this magic longsword.',
        '',
        `${page(3)}# Appendix`,
        '',
        'The moth sleeps in the rafters of the old mill.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Magic Items', end: 'Appendix' } },
      baseItems: BASE,
      bookmarks: [
        { title: 'Magic Items', level: 1, page: 1 },
        { title: 'Salt Ring', level: 2, page: 1 },
        { title: 'Fen Edge', level: 2, page: 2 },
        { title: 'Appendix', level: 1, page: 3 },
      ],
      pdfText: [
        'Magic Items\nSalt Ring\nRing, rare\nIt tastes of the sea, and of the old harbor.',
        [
          'Fen Edge',
          ...printed,
          'You gain a +2 bonus to attack and damage rolls made with',
          'this magic longsword.',
          'Fen Edge',
        ].join('\n'),
        'Appendix\nThe moth sleeps in the rafters of the old mill.',
      ].join('\f'),
    });
  const notRead = (r: ReturnType<typeof book>) =>
    r.report.needs.filter((n) => /not read/.test(n));

  it('reads the type line, and the start of the description the markdown lost', () => {
    const r = book([
      'Weapon (Longsword), Very Rare (Requires',
      'Attunement)',
      'The blade was drawn from a bog and with-',
      'in a year it’s dry.',
    ]);
    expect(r.item.map((i) => i.name)).toEqual(['Salt Ring', 'Fen Edge']);
    expect(r.item[1]).toMatchObject({
      rarity: 'very rare',
      reqAttune: true,
      baseItem: 'longsword|phb',
      bonusWeapon: '+2',
      page: 2,
      entries: [
        "The blade was drawn from a bog and within a year it's dry.",
        'You gain a +2 bonus to attack and damage rolls made with this magic longsword.',
      ],
    });
    expect(notRead(r)).toEqual([]);
  });

  it('tells the creator when the line there looks like a type line and it cannot read it', () => {
    const r = book(['Weapon (longsword) – Rare']);
    expect(r.item.map((i) => i.name)).toEqual(['Salt Ring']);
    expect(notRead(r)).toEqual([
      "1 magic item not read: the 'rarity' line on page 2 is in no magic item, so it stays plain book text",
    ]);
    expect(r.report.records.map((x) => x.name)).toEqual(['Fen Edge']);
  });

  it('leaves a heading alone when the PDF prints no type line there, or the markdown has it', () => {
    const plain = book(['A blade out of the fen.', 'Ring, rare']);
    expect(plain.item.map((i) => i.name)).toEqual(['Salt Ring']);
    expect(notRead(plain)).toEqual([]);
    const languages = book(['Languages Common, Deep Speech, Common']);
    expect(languages.item.map((i) => i.name)).toEqual(['Salt Ring']);
    const has = book(
      ['Weapon (longsword), rare'],
      ['*Weapon (longsword), rare*', ''],
    );
    expect(has.item.map((i) => [i.name, i.entries?.length])).toEqual([
      ['Salt Ring', 1],
      ['Fen Edge', 1],
    ]);
  });
});
