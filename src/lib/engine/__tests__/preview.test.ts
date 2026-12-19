/** Tests for engine/preview.ts — which entities get which of the JSON renderer's outputs. */
import { describe, it, expect } from 'vitest';
import {
  booksHtml,
  entityPreview,
  entryPreview,
  richPreview,
} from '../preview.ts';

const zap = {
  name: 'Zap',
  source: 'HB',
  level: 0,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true, s: true },
  duration: [{ type: 'instant' }],
  entries: ['A {@b crackling} bolt.'],
};

describe('richPreview', () => {
  it('renders a spell every way', () => {
    const p = richPreview('spell', zap);
    expect(p?.html).toContain('data-name="Zap"');
    expect(p?.markdown).toContain('**crackling**');
    expect(p?.text).not.toContain('<');
    expect(p?.embed.title).toBe('Zap');
    expect(p?.embed.color).toBe(0xd64a3c);
    expect(p?.embedLength).toBeGreaterThan(0);
  });

  it('links the card to site paths and shared text to the public site', () => {
    const bolt = { ...zap, entries: ['As {@spell Shield|XPHB}.'] };
    expect(richPreview('spell', bolt)?.html).toContain(
      'href="spells.html#shield_xphb"',
    );
    expect(richPreview('spell', bolt)?.discord).not.toContain('](');
    const shared = richPreview('spell', bolt, {
      siteBase: 'https://x.test/5e',
    });
    expect(shared?.discord).toContain(
      '(https://x.test/5e/spells.html#shield_xphb)',
    );
    expect(shared?.embed.url).toBe('https://x.test/5e/spells.html#zap_hb');
  });

  it('follows the chosen style', () => {
    expect(richPreview('spell', zap, { style: 'one' })?.html).toContain(
      'Evocation Cantrip',
    );
    expect(richPreview('spell', zap, { style: 'classic' })?.html).toContain(
      'Evocation cantrip',
    );
  });

  it('gives null for types without a card and unreadable entities', () => {
    expect(richPreview('psionic', { name: 'Mind Thrust', source: 'HB' })).toBeNull();
    expect(richPreview('spell', { name: 'No source' })).toBeNull();
    expect(richPreview('spell', null)).toBeNull();
  });
});

const zapBlade = {
  name: 'Zap Blade',
  source: 'HB',
  type: 'M',
  property: ['F'],
  weaponCategory: 'martial',
  dmg1: '1d6',
  dmgType: 'S',
  rarity: 'rare',
  entries: ['It hums.'],
};

const zapper = {
  class: [
    {
      name: 'Zapper',
      source: 'HB',
      hd: { number: 1, faces: 8 },
      classFeatures: [
        'Spark|Zapper|HB|1|HB',
        { classFeature: 'Arc|Zapper|HB|3|HB', gainSubclassFeature: true },
      ],
    },
  ],
  subclass: [
    {
      name: 'Path of Storms',
      shortName: 'Storms',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      subclassFeatures: ['Storm Call|Zapper|HB|Storms|HB|3|HB'],
    },
  ],
  classFeature: [
    {
      name: 'Spark',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      level: 1,
      entries: ['You spark.'],
    },
    {
      name: 'Arc',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      level: 3,
      entries: ['Pick a path.'],
    },
  ],
  subclassFeature: [
    {
      name: 'Storm Call',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      subclassShortName: 'Storms',
      subclassSource: 'HB',
      level: 3,
      entries: ['Thunder answers.'],
    },
  ],
};

describe('richPreview, types past spells', () => {
  it('renders the one-record types as their own cards', () => {
    const feat = richPreview('feat', {
      name: 'Keen Mind',
      source: 'HB',
      prerequisite: [{ level: 4 }],
      entries: ['You always know which way is north.'],
    });
    expect(feat?.html).toContain('class="feat feat-card"');
    expect(feat?.text).toContain('Prerequisite: Level 4+');
    expect(
      richPreview('background', {
        name: 'Zap Tech',
        source: 'HB',
        entries: ['You fix things.'],
      })?.html,
    ).toContain('class="background background-card"');
    expect(
      richPreview('optionalfeature', {
        name: 'Spark Eye',
        source: 'HB',
        featureType: ['EI'],
        entries: ['You see sparks.'],
      })?.text,
    ).toContain('Eldritch Invocation');
    const mon = richPreview('monster', {
      name: 'Zapper',
      source: 'HB',
      size: ['M'],
      type: 'construct',
      ac: [12],
      hp: { average: 9, formula: '2d8' },
      speed: { walk: 30 },
      cr: '1/4',
    });
    expect(mon?.html).toContain('class="creature creature-card"');
    expect(mon?.embed.title).toBe('Zapper');
  });

  it("names an item's type and properties from the site's tables", () => {
    const itemData = {
      itemType: [{ abbreviation: 'M', source: 'PHB', name: 'Melee Weapon' }],
      itemProperty: [{ abbreviation: 'F', source: 'PHB', name: 'Finesse' }],
    };
    const p = richPreview('item', zapBlade, { itemData });
    expect(p?.html).toContain('class="item item-card"');
    expect(p?.text).toContain('Melee Weapon');
    expect(p?.text).toContain('Finesse');
    // Without them it still renders, with the codes.
    expect(richPreview('item', zapBlade)?.text).toContain('Weapon, M');
  });

  it("reads a generic variant's source from inherits", () => {
    const p = richPreview('magicvariant', {
      name: 'Frost Weapon',
      entries: ['Deals extra cold damage.'],
      inherits: { source: 'HB', rarity: 'rare' },
    });
    expect(p?.html).toContain('data-name="Frost Weapon"');
    expect(p?.text).toContain('Rare');
  });

  it('takes class features and subclasses from the file', () => {
    const cls = richPreview('class', zapper.class[0], { doc: zapper });
    expect(cls?.text).toContain('You spark.');
    const sc = richPreview('subclass', zapper.subclass[0], { doc: zapper });
    expect(sc?.html).toContain('class="subclass subclass-card"');
    expect(sc?.text).toContain('Thunder answers.');
  });

  it('merges a subrace into its race from the file', () => {
    const doc = {
      race: [
        {
          name: 'Sparkfolk',
          source: 'HB',
          size: ['S'],
          speed: 25,
          entries: ['Small and quick.'],
        },
      ],
      subrace: [
        {
          name: 'Bright',
          source: 'HB',
          raceName: 'Sparkfolk',
          raceSource: 'HB',
          entries: ['You glow.'],
        },
      ],
    };
    const p = richPreview('subrace', doc.subrace[0], { doc });
    expect(p?.html).toContain('data-name="Sparkfolk (Bright)"');
    expect(p?.text).toContain('You glow.');
    // A race the file doesn't hold: the old sheet.
    expect(richPreview('subrace', doc.subrace[0])).toBeNull();
  });
});

describe('richPreview, class and subclass features', () => {
  it('prints a feature alone, its refs filled in from the file', () => {
    const surge = {
      name: 'Surge',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      level: 2,
      entries: [
        'Choose one:',
        { type: 'refOptionalfeature', optionalfeature: 'Jolt|HB' },
      ],
    };
    const doc = {
      ...zapper,
      classFeature: [...zapper.classFeature, surge],
      optionalfeature: [
        {
          name: 'Jolt',
          source: 'HB',
          featureType: ['ZAP'],
          entries: ['A small shock.'],
        },
      ],
    };
    const p = richPreview('classFeature', surge, { doc });
    expect(p?.html).toMatch(/^<div class="entries-card">/);
    expect(p?.markdown).toMatch(/^### Surge/);
    expect(p?.text).toContain('A small shock.');
    expect(p?.embed.title).toBe('Surge');
  });

  it('prints a subclass feature', () => {
    const p = richPreview('subclassFeature', zapper.subclassFeature[0], {
      doc: zapper,
    });
    expect(p?.embed.title).toBe('Storm Call');
    expect(p?.text).toContain('Thunder answers.');
  });
});

describe('richPreview, books and the smaller types', () => {
  const doc = {
    book: [
      { name: 'Sample Almanac', id: 'HB-ALM', source: 'HB', contents: [{ name: 'Tides' }] },
    ],
    bookData: [
      {
        id: 'HB-ALM',
        source: 'HB',
        data: [{ type: 'section', name: 'Tides', entries: ['The sea rises.'] }],
      },
    ],
  };

  it('prints a book from its index entry or its text', () => {
    for (const [type, entity] of [
      ['book', doc.book[0]],
      ['bookData', doc.bookData[0]],
    ] as const) {
      const p = richPreview(type, entity, { doc });
      expect(p?.html).toContain('Sample Almanac');
      expect(p?.html).toContain('The sea rises.');
    }
  });

  it('prints a variant rule, a CR calculator feature and linked loot tables', () => {
    expect(
      richPreview('variantrule', {
        name: 'Sample Rule',
        source: 'HB',
        ruleType: 'O',
        entries: ['Roll twice.'],
      })?.text,
    ).toContain('Optional Rule');
    // CR calculator features have no source.
    expect(
      richPreview('monsterfeatures', {
        name: 'Sample Grit',
        example: 'Goblin',
        effect: 'It shrugs off a hit.',
      })?.text,
    ).toContain('It shrugs off a hit.');
    // One object of sources, not a list.
    expect(
      richPreview('linkedLootTables', { HB: { 'Sample Blade': ['Table A'] } })
        ?.text,
    ).toContain('Sample Blade: Table A');
  });
});

describe('entryPreview', () => {
  it('prints a bare entry every way an entity prints', () => {
    // Alert (XPHB), its first benefit.
    const p = entryPreview({
      type: 'entries',
      name: 'Initiative Proficiency',
      entries: ['When you roll {@variantrule Initiative|XPHB}, add it.'],
    });
    expect(p?.type).toBe('entry');
    expect(p?.html).toMatch(/^<div class="entries-card">/);
    expect(p?.markdown).toMatch(/^### Initiative Proficiency/);
    expect(p?.text).toMatch(/^Initiative Proficiency\n/);
    expect(p?.embed.title).toBe('Initiative Proficiency');
    expect(p?.embedLength).toBeGreaterThan(0);
  });

  it('gives null for nothing to print', () => {
    expect(entryPreview(null)).toBeNull();
    expect(entryPreview(3)).toBeNull();
  });
});

describe('entityPreview', () => {
  it("shows a type without a card as its name and entries", () => {
    const p = entityPreview('psionic', {
      name: 'Mind Thrust',
      source: 'HB',
      type: 'T',
      entries: ['You thrust a spike of {@b psychic} force.'],
    });
    expect(p?.type).toBe('entry');
    expect(p?.html).toContain('Mind Thrust');
    expect(p?.html).toContain('<strong>psychic</strong>');
    expect(p?.text).toMatch(/^Mind Thrust\n/);
  });

  it("reads an older file's variant array as magic variants", () => {
    const p = entityPreview('variant', {
      name: 'Frost Weapon',
      entries: ['Deals extra cold damage.'],
      inherits: { source: 'HB', rarity: 'rare' },
    });
    expect(p?.type).toBe('variant');
    expect(p?.html).toContain('class="item item-card"');
  });

  it('shows a fluff record\'s pictures after its entries', () => {
    const p = entityPreview('spellFluff', {
      name: 'Bone Maiden',
      source: 'MyBrewSource',
      images: [
        {
          type: 'image',
          href: { type: 'external', url: 'https://example.com/bone-maiden.webp' },
          width: 722,
          height: 910,
          credit: 'An Artist',
        },
      ],
    });
    expect(p?.html).toContain('<img src="https://example.com/bone-maiden.webp"');
    expect(p?.html).toContain('An Artist');
  });

  it('gives null for nothing to show', () => {
    expect(entityPreview('spell', null)).toBeNull();
  });
});

describe('richPreview, reactive input', () => {
  // As Svelte's $state hands the Parser's objects over: proxies all the way
  // down, which structuredClone (and so the resolvers) can't copy.
  const deepProxy = <T>(v: T): T =>
    v && typeof v === 'object'
      ? (new Proxy(
          Array.isArray(v)
            ? v.map(deepProxy)
            : Object.fromEntries(
                Object.entries(v).map(([k, x]) => [k, deepProxy(x)]),
              ),
          {},
        ) as T)
      : v;

  it('renders a proxied entity and file, not only spells', () => {
    // A homebrew origin feat, cut down.
    const feat = {
      name: 'Thornwood Expertise',
      source: 'ExploringThornreach24',
      category: 'O',
      entries: [
        { type: 'entries', name: 'Expertise', entries: ['Choose one skill.'] },
      ],
    };
    expect(richPreview('feat', deepProxy(feat))?.html).toContain('feat-card');
    const doc = deepProxy({
      ...zapper,
      class: zapper.class.map((c) => ({ ...c })),
    });
    expect(richPreview('class', doc.class[0], { doc })?.html).toContain(
      'class-card',
    );
  });
});

describe('booksHtml', () => {
  it("draws a file's book text, chapter after chapter, and nothing for a file with none", () => {
    const doc = {
      book: [
        {
          name: 'Ember Rods',
          id: 'ER',
          source: 'ER',
          contents: [{ name: 'Rods' }, { name: 'Staves' }],
        },
      ],
      bookData: [
        {
          id: 'ER',
          source: 'ER',
          data: [
            { type: 'section', name: 'Rods', entries: ['A {@b hot} rod.'] },
            { type: 'section', name: 'Staves', entries: ['A tall staff.'] },
          ],
        },
      ],
    };
    const html = booksHtml(doc);
    expect(html).toContain('Ember Rods');
    expect(html.indexOf('A <strong>hot</strong> rod.')).toBeGreaterThan(-1);
    expect(html.indexOf('A tall staff.')).toBeGreaterThan(html.indexOf('hot'));
    expect(booksHtml({ spell: [zap] })).toBe('');
  });
});
