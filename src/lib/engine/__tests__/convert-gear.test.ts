/**
 * A creature's gear (engine/convert/gear.ts): the items it wears, wields or
 * carries, read from its prose into site `gear` uids, and a copy's AC from
 * the armour it puts on. The items are cut-down SRD records (the 2024 ones
 * invented copies); the NPCs and the book around them are made up. The
 * real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  armorClassFromGear,
  convertBook,
  gearFromText,
  loadItemIndex,
  ownArmorClass,
  type BaseItem,
  type GearItem,
  type Monster,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [],
  spells: [],
  items: [],
  conditions: [],
};

const SITE_ITEMS: GearItem[] = [
  { name: 'Spellbook', source: 'PHB' },
  { name: 'Ring of Protection', source: 'DMG' },
  { name: 'Ring of Protection', source: 'XDMG' },
  { name: 'Amulet of Proof against Detection and Location', source: 'DMG' },
  { name: 'Robe of the Archmagi', source: 'DMG' },
  { name: 'Staff of the Woodlands', source: 'DMG' },
  { name: 'Bag of Holding', source: 'XDMG' },
  { name: 'Wand of Web', source: 'TCE' },
];

const BASE_ITEMS: BaseItem[] = [
  { name: 'Leather Armor', source: 'PHB', type: 'LA', ac: 11 },
  { name: 'Breastplate', source: 'PHB', type: 'MA', ac: 14 },
  { name: 'Chain Mail', source: 'PHB', type: 'HA', ac: 16 },
  { name: 'Longsword', source: 'PHB', type: 'M' },
  { name: 'Rapier', source: 'PHB', type: 'M' },
  { name: 'Longsword', source: 'XPHB', type: 'M|XPHB' },
  { name: 'Club', source: 'XPHB', type: 'M|XPHB' },
];

const OWN: GearItem[] = [
  { name: "Warden's Mail", source: 'TST' },
  { name: 'Ring of Protection', source: 'TST' },
];

const index = (edition: 'classic' | 'one' = 'classic') =>
  loadItemIndex(SITE_ITEMS, BASE_ITEMS, OWN, 'TST', edition);

describe('the item index', () => {
  it('takes the book first, then DMG/PHB, then XDMG items for a 2014 book', () => {
    const { names, magicSrc } = index();
    expect(magicSrc).toBe('dmg');
    expect(names.get('ring of protection')).toBe('ring of protection|TST');
    expect(names.get("warden's mail")).toBe("warden's mail|TST");
    expect(names.get('longsword')).toBe('longsword|phb');
    expect(names.get('bag of holding')).toBe('bag of holding|xdmg');
    expect(names.has('club')).toBe(false);
    expect(names.has('wand of web')).toBe(false);
  });

  it('takes XDMG/XPHB first, the 2014 books as a fallback, for a 2024 book', () => {
    const { names, magicSrc } = loadItemIndex(
      SITE_ITEMS,
      BASE_ITEMS,
      [],
      'TST',
      'one',
    );
    expect(magicSrc).toBe('xdmg');
    expect(names.get('ring of protection')).toBe('ring of protection|xdmg');
    expect(names.get('longsword')).toBe('longsword|xphb');
    expect(names.get('club')).toBe('club|xphb');
    expect(names.get('breastplate')).toBe('breastplate|phb');
    expect(names.get('spellbook')).toBe('spellbook|phb');
  });
});

describe('gear from prose', () => {
  it('reads what follows wields, wears, carries and holds', () => {
    expect(
      gearFromText(
        'He wields a +1 *longsword*, wears **chain mail** and a ring of protection, and carries a lantern.',
        index(),
      ),
    ).toEqual([
      ['+1 longsword|dmg', 'chain mail|phb', 'ring of protection|TST'],
      ['lantern'],
    ]);
  });

  it('splits "and" lists, longest item names first', () => {
    expect(
      gearFromText(
        'She wears an amulet of proof against detection and location and a robe of the archmage.',
        index(),
      ),
    ).toEqual([
      [
        'amulet of proof against detection and location|dmg',
        'robe of the archmagi|dmg',
      ],
      [],
    ]);
  });

  it('knows the variant weapons by their prefix, and the 2024 variants for a 2024 book', () => {
    expect(
      gearFromText('It holds a holy avenger longsword.', index())[0],
    ).toEqual(['holy avenger longsword|dmg']);
    expect(gearFromText('It holds a +2 club.', index('one'))[0]).toEqual([
      '+2 club|xdmg',
    ]);
  });

  it('with a subject, reads only the sentences about it', () => {
    const text =
      'Mara Holt leads the patrol. Her squire wears a breastplate. She wields a longsword. Mara Holt carries a staff of woodlands.';
    expect(gearFromText(text, index(), 'Mara Holt')[0]).toEqual([
      'longsword|phb',
      'staff of the woodlands|dmg',
    ]);
    expect(gearFromText(text, index())[0]).toEqual([
      'breastplate|phb',
      'longsword|phb',
      'staff of the woodlands|dmg',
    ]);
  });
});

describe('AC from the armour a copy wears', () => {
  const base = new Map(
    BASE_ITEMS.filter((b) => b.source === 'PHB').map((b) => [b.name.toLowerCase(), b]),
  );
  it('adds Dexterity by armour type, from the first armour in the gear', () => {
    expect(
      armorClassFromGear(['longsword|phb', 'leather armor|phb'], base, 14),
    ).toEqual([{ ac: 13, from: ['{@item leather armor|phb}'] }]);
    expect(armorClassFromGear(['breastplate|phb'], base, 18)).toEqual([
      { ac: 16, from: ['{@item breastplate|phb}'] },
    ]);
    expect(armorClassFromGear(['chain mail|phb'], base, 7)).toEqual([
      { ac: 16, from: ['{@item chain mail|phb}'] },
    ]);
    expect(armorClassFromGear(['longsword|phb'], base, 10)).toBeNull();
  });

  it("takes the book's own armour once it has a record", () => {
    expect(armorClassFromGear(["warden's mail|TST"], base, 12)).toBeNull();
    const wearers = {
      'Fen Warden': { gear: ["fen ring|TST", "warden's mail|TST"], dex: 14 },
    };
    const monsters: Record<string, unknown>[] = [{ name: 'Fen Warden' }];
    ownArmorClass(wearers, monsters, [{ name: 'Fen Ring', type: 'RG|DMG' }]);
    expect(monsters[0]).not.toHaveProperty('ac');
    ownArmorClass(wearers, monsters, [
      { name: 'Fen Ring', type: 'RG|DMG' },
      { name: "Warden's Mail", type: 'MA|XPHB', ac: 15 },
    ]);
    expect(monsters[0].ac).toEqual([
      { ac: 17, from: ["{@item warden's mail|TST}"] },
    ]);
  });
});

describe('convertBook: gear', () => {
  const BASES: Monster[] = [
    {
      name: 'Commoner',
      source: 'MM',
      type: 'humanoid',
      ac: [10],
      dex: 10,
      cr: '0',
    },
    {
      name: 'Veteran',
      source: 'MM',
      type: 'humanoid',
      ac: [{ ac: 17, from: ['{@item splint armor|phb}'] }],
      dex: 13,
      cr: '3',
    },
  ];
  const BOOK = [
    '# The Fen',
    '',
    'Mara Holt is a human commoner. She wears chain mail, and wields a longsword.',
    '',
    "Mara Holt's spellbook holds three spells.",
    '',
    '#### Fen Warden',
    '',
    'The Fen Warden uses the game statistics of a veteran. The Fen Warden wears a breastplate.',
    '',
    '## Mire Keeper',
    '',
    '*Medium humanoid (human), neutral*',
    '',
    '**Armor Class** 12',
    '',
    '**Hit Points** 27 (6d8)',
    '',
    '**Speed** 30 ft.',
    '',
    'STR 10 (+0) DEX 14 (+2) CON 10 (+0) INT 10 (+0) WIS 12 (+1) CHA 10 (+0)',
    '',
    '**Challenge** 1 (200 XP)',
    '',
    '**Special Equipment.** The keeper carries a ring of protection and a lantern.',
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
    '**Skills** Animal Handling +3 **Gear** Leather Armor, Longsword **Senses** Passive Perception 11 **Languages** Common **CR** 1/2 (XP 100; PB +2)',
    '',
    '## Actions',
    '',
    '**Whip.** *Melee Attack Roll:* +4, reach 10 ft. *Hit:* 4 (1d4 + 2) Slashing damage.',
    '',
    '# Appendix',
  ].join('\n');
  const run = (gear?: boolean) =>
    convertBook({
      markdown: BOOK,
      refs: REFS,
      source: 'TST',
      sections: {},
      baseCreatures: BASES,
      baseItems: BASE_ITEMS,
      siteItems: SITE_ITEMS,
      modifications: {
        boxes: [{ name: 'Fen Warden', start: '^#### Fen Warden' }],
      },
      gear,
    });
  const r = run();
  const by = (n: string) => r.monster.find((m) => m.name === n)!;

  it('reads the Gear line and Special Equipment, and drops `_gearText`', () => {
    expect(by('Ostler').gear).toEqual(['leather armor|phb', 'longsword|phb']);
    expect(by('Mire Keeper').gear).toEqual(['ring of protection|dmg']);
    expect(r.monster.some((m) => '_gearText' in m)).toBe(false);
    expect(by('Ostler').ac).toEqual([12]);
  });

  it("arms a named NPC from its sentence, with the armour's AC and the spellbook", () => {
    expect(by('Mara Holt')).toMatchObject({
      gear: ['chain mail|phb', 'longsword|phb', 'spellbook|phb'],
      ac: [{ ac: 16, from: ['{@item chain mail|phb}'] }],
    });
  });

  it("leaves an armoured base's AC to its copy", () => {
    expect(by('Fen Warden').gear).toEqual(['breastplate|phb']);
    expect(by('Fen Warden').ac).toBeUndefined();
  });

  it('reports section "Gear", and does nothing with gear off', () => {
    expect(r.report.sections.get('Gear')).toEqual([
      'Mire Keeper: ring of protection|dmg',
      'Ostler: leather armor|phb, longsword|phb',
      'Fen Warden: breastplate|phb',
      'Mara Holt: chain mail|phb, longsword|phb, spellbook|phb',
      'Mire Keeper: not an item: lantern',
    ]);
    const off = run(false);
    expect(off.monster.some((m) => 'gear' in m || '_gearText' in m)).toBe(
      false,
    );
    expect(off.report.sections.has('Gear')).toBe(false);
  });
});

describe('gear the Python toolkit missed (decision 49)', () => {
  const SITE: GearItem[] = [
    ...SITE_ITEMS,
    { name: "Traveler's Cloak", source: 'DMG' },
  ];
  const idx = () => loadItemIndex(SITE, BASE_ITEMS, OWN, 'TST');

  it('matches an item name printed without its apostrophe', () => {
    expect(
      gearFromText('She wears a travelers cloak and a wardens mail.', idx()),
    ).toEqual([["traveler's cloak|dmg", "warden's mail|TST"], []]);
    expect(gearFromText('He wears a traveler’s cloak.', idx())[0]).toEqual([
      "traveler's cloak|dmg",
    ]);
  });

  it('keeps the item before "and" and the next verb', () => {
    expect(
      gearFromText('He wears chain mail and wields a longsword.', index()),
    ).toEqual([['chain mail|phb', 'longsword|phb'], []]);
    expect(
      gearFromText(
        'She wears leather armor, and carries a ring of protection.',
        index(),
      )[0],
    ).toEqual(['leather armor|phb', 'ring of protection|TST']);
  });

  const SPELLBOOK_BOOK = [
    '# The Tower',
    '',
    'Mara Holt is a human commoner.',
    '',
    "Mara Holt's spellbook holds three spells.",
    '',
    '# Appendix',
  ].join('\n');
  const BASES: Monster[] = [
    {
      name: 'Commoner',
      source: 'MM',
      type: 'humanoid',
      ac: [10],
      dex: 10,
      cr: '0',
    },
  ];
  const spellbookOf = (
    siteItems: GearItem[],
    edition: 'classic' | 'one',
    items?: GearItem[],
  ) => {
    const r = convertBook({
      markdown: SPELLBOOK_BOOK,
      refs: REFS,
      source: 'TST',
      edition,
      sections: {},
      baseCreatures: BASES,
      baseItems: BASE_ITEMS,
      siteItems: [...siteItems, ...(items ?? [])],
    });
    return r.monster.find((m) => m.name === 'Mara Holt')?.gear;
  };

  it('gives "X\'s spellbook" the edition\'s spellbook', () => {
    // a made-up 2024 spellbook record: the site has only the 2014 one today
    const SITE_2024: GearItem[] = [
      ...SITE_ITEMS,
      { name: 'Spellbook', source: 'XPHB' },
    ];
    expect(spellbookOf(SITE_2024, 'one')).toEqual(['spellbook|xphb']);
    expect(spellbookOf(SITE_2024, 'classic')).toEqual(['spellbook|phb']);
    // with no 2024 one, a 2024 book falls back to the 2014 spellbook
    expect(spellbookOf(SITE_ITEMS, 'one')).toEqual(['spellbook|phb']);
  });
});
