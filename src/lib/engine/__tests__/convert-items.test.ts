/**
 * Where a book's magic items are (engine/convert/items.ts), and the block
 * builder book text goes through (book.ts). The items are made up; their
 * layout is what marker exports for real books (a heading, an italic type
 * line, paragraphs and lists). The model writes the records
 * (build-items.test.ts). The real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  buildChapter,
  convertBook,
  tokenize,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [['Ogre', 'MM']],
  spells: [['Light', 'PHB']],
  items: [['Potion of Healing', 'DMG']],
  conditions: ['Frightened', 'Poisoned'],
};

const find = (...lines: string[]) =>
  convertBook({
    markdown: lines.join('\n'),
    refs: REFS,
    source: 'TestBook',
    sections: {},
  });
const names = (r: ReturnType<typeof find>) =>
  r.itemPassages.map((i) => i.name);
const notRead = (r: ReturnType<typeof find>) =>
  r.report.needs.filter((n) => /not read/.test(n));

describe('convertBook: magic items', () => {
  const r = find(
    '# Treasure',
    '',
    'What the fen hides.',
    '',
    '## Ember Blade',
    '',
    '*Weapon (longsword), rare (requires attunement by a paladin)*',
    '',
    'You have a +1 bonus to attack and damage rolls made with this magic weapon.',
    '',
    '## Reaver Edge',
    '',
    '*Weapon (any sword), uncommon*',
    '',
    'It hums.',
    '',
    '# Appendix',
    '',
    'Bring an *ember blade* to the fight.',
  );

  it('finds each by its heading and type line, and reads no record from it', () => {
    expect(r.itemPassages.map((i) => [i.name, i.page])).toEqual([
      ['Ember Blade', 1],
      ['Reaver Edge', 1],
    ]);
    expect(r).not.toHaveProperty('item');
    expect(r).not.toHaveProperty('magicvariant');
    expect(notRead(r)).toEqual([]);
  });

  it('embeds each in the book text by its name, and links the name', () => {
    const book = JSON.stringify(r.book);
    expect(book).toContain(
      '{"type":"statblock","tag":"item","name":"Ember Blade","source":"TestBook"',
    );
    expect(book).toContain('"tag":"item","name":"Reaver Edge"');
    expect(book).not.toContain('It hums.');
    expect(book).toContain('{@item ember blade|TestBook}');
  });

  it.each([
    ['with periods', ['*Weapon (any sword). Very Rare. Requires Attunement by a Paladin.*']],
    ['run into the text', ['*Ring, rare (requires attunement)* The band is cold.']],
    ['split over lines', ['*Wand, Very*', '', '*Rare (requires attunement by a*', '', '*druid)*']],
    ['rarity first', ['*Rare weapon (any sword)*']],
    ['set as a heading', ['## *Wondrous Item, Rare*']],
    ['misspelt', ['*Wonderous Item, Uncommon*']],
    ['an instrument', ['*Instrument (lute), rare (requires attunement by a bard)*']],
  ])('finds a type line %s', (_, lines) => {
    const one = find('# The Lair', '', '## Fen Key', '', ...lines, '', 'It is made of bone.', '', '# End', '', 'Done.');
    expect(names(one)).toEqual(['Fen Key']);
    expect(notRead(one)).toEqual([]);
    expect(JSON.stringify(one.book)).not.toContain('made of bone');
  });

  it('takes no sentence for a type line', () => {
    const none = find(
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
    );
    expect(names(none)).toEqual([]);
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
  it('drops the picture number, uses title case, and finds a type line set as a heading', () => {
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
      sections: {},
    });
    expect(r.itemPassages.map((i) => i.name)).toEqual([
      'Anglerfish Helm',
      'CRT TV & Chicken Timer',
      'Cube of Cubes',
    ]);
    // the heading that is a type line belongs to the item
    const { start, end } = r.itemPassages[2];
    expect(r.markdown.split('\n').slice(start, end).join(' ')).toContain('A puzzle of shifting tiles.');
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
      sections: {},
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

  it('finds it by the type line the PDF prints, and says where the export lost it', () => {
    const r = book([
      'Weapon (Longsword), Very Rare (Requires',
      'Attunement)',
      'The blade was drawn from a bog.',
    ]);
    expect(r.itemPassages).toEqual([
      expect.objectContaining({ name: 'Salt Ring', page: 1 }),
      expect.objectContaining({ name: 'Fen Edge', page: 2, after: 'Salt Ring' }),
    ]);
    expect(r.itemPassages[0]).not.toHaveProperty('after');
    expect(notRead(r)).toEqual([]);
  });

  it('finds one whose type line is set in a way of its own', () => {
    const r = book(['Weapon (longsword) – Rare']);
    expect(r.itemPassages.map((i) => i.name)).toEqual(['Salt Ring', 'Fen Edge']);
  });

  it('leaves a heading alone when the PDF prints no type line there, or the markdown has it', () => {
    const plain = book(['A blade out of the fen.', 'Ring, rare']);
    expect(plain.itemPassages.map((i) => i.name)).toEqual(['Salt Ring']);
    expect(notRead(plain)).toEqual([]);
    const languages = book(['Languages Common, Deep Speech, Common']);
    expect(languages.itemPassages.map((i) => i.name)).toEqual(['Salt Ring']);
    const has = book(
      ['Weapon (longsword), rare'],
      ['*Weapon (longsword), rare*', ''],
    );
    expect(has.itemPassages.map((i) => i.name)).toEqual(['Salt Ring', 'Fen Edge']);
  });
});
