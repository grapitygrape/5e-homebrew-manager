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
