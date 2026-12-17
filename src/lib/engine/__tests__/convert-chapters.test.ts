/**
 * The book text stage (engine/convert/chapters.ts, C5b of the port plan):
 * chapters from the anchored outline, stat blocks and other entities
 * embedded where their text was, the table of contents, creature
 * descriptions read from the text, empty subsections pruned. The text is
 * made up; the real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  bookContents,
  buildChapter,
  chapterList,
  convertBook,
  embedSpans,
  loreStart,
  monsterFluff,
  pruneEmpty,
  tokenize,
  type BookSection,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [['Ogre', 'MM']],
  spells: [['Fireball', 'PHB']],
  items: [],
  conditions: [],
};
const tagger = () => new Tagger({ refs: REFS });
const sec = (name: string, entries: unknown[]): BookSection => ({
  type: 'section',
  name,
  entries,
});

describe('chapterList', () => {
  const outline = [
    { title: 'Chapter 2 : Hills', level: 1, line: 40 },
    { title: 'Chapter 1: Marsh', level: 1, line: 10 },
    { title: 'Bogs', level: 2, line: 12 },
    { title: 'Lost Bookmark', level: 1, line: null },
    { title: 'License', level: 1, line: 90 },
  ];
  it('orders top-level bookmarks by line, each running to the next', () => {
    expect(chapterList(outline, 90)).toEqual([
      { name: 'Chapter 1: Marsh', start: 10, end: 40 },
      { name: 'Chapter 2: Hills', start: 40, end: 90 },
    ]);
  });
  it('keeps the front matter up to the table of contents', () => {
    expect(
      chapterList(outline, 90, { frontMatter: true, tableOfContents: 5 })[0],
    ).toEqual({ name: 'Front Matter', start: 0, end: 5 });
  });
});

describe('embedSpans', () => {
  it('tags spells, items and backgrounds; a later kind wins a line; a built creature goes after its box', () => {
    const s = embedSpans({
      creatures: [{ start: 3, end: 9, name: 'Ogre' }],
      spells: new Map([[20, [24, 'Spark']]]),
      items: new Map([[3, [5, 'Lamp']]]),
      built: [{ line: 30, name: 'Old Ogre' }],
    });
    expect([...s]).toEqual([
      [3, [5, 'Lamp', 'item']],
      [20, [24, 'Spark', 'spell']],
      [30, [30, 'Old Ogre']],
    ]);
  });
});

describe('bookContents', () => {
  it('lists named top-level entries, a repeat with its index, and the ordinal', () => {
    expect(
      bookContents([
        sec('Chapter 3: The Fens', [
          'intro',
          { type: 'entries', name: 'Areas', entries: ['a'] },
          { type: 'entries', name: 'Areas', entries: ['b'] },
          { type: 'inset', name: 'Aside', entries: ['c'] },
        ]),
        sec('Appendix B: Lore', []),
        sec('Credits', []),
      ]),
    ).toEqual([
      {
        name: 'The Fens',
        headers: ['Areas', { header: 'Areas', index: 1 }],
        ordinal: { type: 'chapter', identifier: 3 },
      },
      { name: 'Lore', ordinal: { type: 'appendix', identifier: 'B' } },
      { name: 'Credits' },
    ]);
  });
});

describe('monsterFluff', () => {
  const sb = (name: string) => ({
    type: 'statblock',
    tag: 'creature',
    name,
    source: 'TB',
  });
  it("gives a subsection's only creature its text, and a box's prose to a built creature", () => {
    const data = [
      sec('Chapter 1', [
        {
          type: 'entries',
          name: 'Bog Imps',
          entries: [
            'Bog imps lurk in reeds.',
            { type: 'entries', name: 'Tactics', entries: ['They hide.'] },
            sb('Bog Imp'),
          ],
        },
        // two creatures: neither takes the text, but each subsection is looked at
        {
          type: 'entries',
          name: 'Pair',
          entries: [
            'Two of them.',
            { type: 'entries', name: 'One', entries: ['First.', sb('Ogre')] },
            sb('Bog Imp'),
          ],
        },
        // not one of the book's own creatures
        { type: 'entries', name: 'X', entries: ['Text.', sb('Wolf')] },
      ]),
    ];
    const f = monsterFluff(data, {
      own: new Set(['Bog Imp', 'Ogre']),
      modLog: [
        {
          name: 'Swamp Ogre',
          left: ['It smells of peat.', 'Its speed is 20 feet.'],
        },
        { name: 'Ogre', left: ['Ignored: the text gave one already.'] },
      ],
      source: 'TB',
      tagger: tagger(),
    });
    expect(f).toEqual([
      {
        name: 'Bog Imp',
        source: 'TB',
        entries: [
          'Bog imps lurk in reeds.',
          { type: 'entries', name: 'Tactics', entries: ['They hide.'] },
        ],
      },
      { name: 'Ogre', source: 'TB', entries: ['First.'] },
      { name: 'Swamp Ogre', source: 'TB', entries: ['It smells of peat.'] },
    ]);
  });
  it("doesn't count a built creature's block in the section of the creature it copies", () => {
    // a short block of changes under the bog imp's own (its Actions heading
    // beside its name, as a bookmarked book's sections set them)
    const data = [
      sec('Chapter 1', [
        {
          type: 'entries',
          name: 'Bog Imp',
          entries: [
            'Bog imps lurk in reeds.',
            sb('Bog Imp'),
            { type: 'entries', name: 'Elder Imp', entries: [] },
            {
              type: 'entries',
              name: 'Actions',
              entries: ['Claw. It hits harder.', sb('Elder Imp')],
            },
          ],
        },
      ]),
    ];
    const f = monsterFluff(data, {
      own: new Set(['Bog Imp']),
      modLog: [{ name: 'Elder Imp', left: [] }],
      source: 'TB',
      tagger: tagger(),
    });
    expect(f.map((x) => x.name)).toEqual(['Bog Imp']);
  });
});

describe('creature text around a stat block', () => {
  const sb = (name: string) => ({
    type: 'statblock',
    tag: 'creature',
    name,
    source: 'TB',
  });
  it('keeps a description set between the heading and its stat block, the block embedded under the heading', () => {
    const L = [
      '# Marsh Hound',
      '',
      'Marsh hounds bay at the moon and hunt the reed beds in packs of four or more.',
      '',
      '# Tactics',
      '',
      'They circle their prey.',
      '',
      '![](hound.jpeg)',
      '',
      'Medium Beast',
      '',
      '**AC** 12 **Initiative** +2 (12)',
      '',
      '**Bite.** Melee Attack Roll: +4, reach 5 ft.',
      '',
      '# Fen Witch',
    ];
    const lore = loreStart(L, 0, 12);
    expect(lore).toBe(7);
    const skip = embedSpans({
      creatures: [{ start: 0, end: 16, name: 'Marsh Hound', lore: lore! }],
    });
    const sec = buildChapter('Beasts', tokenize(L, 0, 16, skip), {
      tagger: tagger(),
      source: 'TB',
      l1: new Set(['marshhound']),
    });
    expect(sec.entries).toEqual([
      {
        type: 'entries',
        name: 'Marsh Hound',
        entries: [
          sb('Marsh Hound'),
          'Marsh hounds bay at the moon and hunt the reed beds in packs of four or more.',
          {
            type: 'entries',
            name: 'Tactics',
            entries: ['They circle their prey.'],
          },
        ],
      },
    ]);
    // a block right under its heading has no description to keep
    expect(
      loreStart(['# Ogre', '', 'Large Giant', '', '**AC** 11'], 0, 4),
    ).toBe(null);
  });

  it('a stat block just before the heading of its own section opens that section', () => {
    const L = [
      '# Bog Imp',
      '',
      'Bog imps lurk in the reeds.',
      '',
      '# Fen Witch',
      '',
      'Medium Fey',
      '',
      '**AC** 13',
      '',
      '# Fen Witch',
      '',
      'A fen witch brews storms in a cauldron.',
    ];
    const skip = embedSpans({
      creatures: [{ start: 4, end: 10, name: 'Fen Witch' }],
    });
    const sec = buildChapter('Fey', tokenize(L, 0, L.length, skip), {
      tagger: tagger(),
      source: 'TB',
      l1: new Set(['bogimp', 'fenwitch']),
    });
    expect(sec.entries).toEqual([
      {
        type: 'entries',
        name: 'Bog Imp',
        entries: ['Bog imps lurk in the reeds.'],
      },
      {
        type: 'entries',
        name: 'Fen Witch',
        entries: [sb('Fen Witch'), 'A fen witch brews storms in a cauldron.'],
      },
    ]);
  });

  it("a stat block just before a group's heading named for it in the plural opens that group", () => {
    // "Bog Imps" groups the bog imp and its kin; the page's reading order put the first block first
    const L = [
      '# Fen Witch',
      '',
      'A fen witch brews storms in a cauldron.',
      '',
      '# Bog Imp',
      '',
      'Tiny Fey',
      '',
      '**AC** 13',
      '',
      '# Bog Imps',
      '',
      'Imps of the bog, and the larger things they serve.',
    ];
    const skip = embedSpans({
      creatures: [{ start: 4, end: 10, name: 'Bog Imp' }],
    });
    const sec = buildChapter('Fey', tokenize(L, 0, L.length, skip), {
      tagger: tagger(),
      source: 'TB',
      l1: new Set(['fenwitch', 'bogimps']),
    });
    expect(sec.entries).toEqual([
      {
        type: 'entries',
        name: 'Fen Witch',
        entries: ['A fen witch brews storms in a cauldron.'],
      },
      {
        type: 'entries',
        name: 'Bog Imps',
        entries: [
          sb('Bog Imp'),
          'Imps of the bog, and the larger things they serve.',
        ],
      },
    ]);
  });

  it("leaves a stat block out of its creature's description at any depth", () => {
    const f = monsterFluff(
      [
        sec('Chapter 1', [
          {
            type: 'entries',
            name: 'Fen Witch',
            entries: [
              'A fen witch brews storms.',
              {
                type: 'entries',
                name: 'Harvest',
                entries: ['Hair, teeth.', sb('Fen Witch')],
              },
            ],
          },
        ]),
      ],
      {
        own: new Set(['Fen Witch']),
        modLog: [],
        source: 'TB',
        tagger: tagger(),
      },
    );
    expect(f).toEqual([
      {
        name: 'Fen Witch',
        source: 'TB',
        entries: [
          'A fen witch brews storms.',
          { type: 'entries', name: 'Harvest', entries: ['Hair, teeth.'] },
        ],
      },
    ]);
  });
});

describe('pruneEmpty', () => {
  it('drops entries blocks with no entries at any depth', () => {
    expect(
      pruneEmpty([
        {
          type: 'section',
          entries: [
            { type: 'entries', name: 'A', entries: [] },
            { type: 'entries', name: 'B' },
            { type: 'list', items: [{ type: 'entries', entries: [] }, 'x'] },
            'text',
          ],
        },
      ]),
    ).toEqual([
      { type: 'section', entries: [{ type: 'list', items: ['x'] }, 'text'] },
    ]);
  });

  it('keeps a named block whose body is blank: its name is the text', () => {
    // a spell's italic line read as a run-in heading with nothing after it
    const spell = {
      entries: [
        {
          type: 'entries',
          name: 'When you cast this spell, you gain 1 Fatigue Point',
          entries: [''],
        },
        'Motes of light fly from your hand.',
      ],
    };
    expect(pruneEmpty(structuredClone(spell))).toEqual(spell);
    // a nameless one is still dropped
    expect(pruneEmpty([{ type: 'entries', entries: [''] }, 'x'])).toEqual([
      'x',
    ]);
  });

  it('drops blank paragraphs and list items but keeps empty table cells', () => {
    expect(
      pruneEmpty([
        {
          type: 'section',
          entries: [
            '',
            'The marsh is wet.',
            '  ',
            { type: 'entries', name: 'Mire', entries: [''] },
            { type: 'list', items: ['', 'reeds'] },
            {
              type: 'table',
              rows: [
                ['1', ''],
                ['2', 'mud'],
              ],
            },
          ],
        },
      ]),
    ).toEqual([
      {
        type: 'section',
        entries: [
          'The marsh is wet.',
          { type: 'entries', name: 'Mire', entries: [''] },
          { type: 'list', items: ['reeds'] },
          {
            type: 'table',
            rows: [
              ['1', ''],
              ['2', 'mud'],
            ],
          },
        ],
      },
    ]);
  });
});

describe('convertBook: the book text', () => {
  const BOOK = [
    'A note before the chapters.',
    '',
    '# Contents',
    '',
    'Chapter 1 ... 1',
    '',
    '# Chapter 1: The Marsh',
    '',
    'The marsh is wet.',
    '',
    '## Mire Folk',
    '',
    'Bog imps lurk in the reeds.',
    '',
    '## Bog Imp',
    '',
    '*Small fiend, chaotic evil*',
    '',
    '**Armor Class** 13',
    '',
    '**Hit Points** 10 (3d6)',
    '',
    '**Speed** 20 ft.',
    '',
    'STR 8 (-1) DEX 16 (+3) CON 10 (+0) INT 10 (+0) WIS 12 (+1) CHA 9 (-1)',
    '',
    '**Challenge** 1/2 (100 XP)',
    '',
    '**Bite.** *Melee Weapon Attack:* +5 to hit, reach 5 ft., one target. *Hit:* 5 (1d4 + 3) piercing damage.',
    '',
    '# Appendix A: Lore',
    '',
    'Old tales of the marsh.',
    '',
    '# License',
    '',
    'Terms.',
  ].join('\n');
  const r = convertBook({
    markdown: BOOK,
    refs: REFS,
    source: 'TestBook',
    bookmarks: [
      { title: 'Chapter 1: The Marsh', level: 1, page: 1 },
      { title: 'Mire Folk', level: 2, page: 1 },
      { title: 'Appendix A: Lore', level: 1, page: 1 },
    ],
    sections: { bookEnd: 'License', tableOfContents: 'Contents' },
  });

  it('builds a section per chapter, with the front matter, up to the book end', () => {
    expect(r.book.map((s) => [s.name, s.page])).toEqual([
      ['Front Matter', 1],
      ['Chapter 1: The Marsh', 1],
      ['Appendix A: Lore', 1],
    ]);
    expect(r.book[0].entries).toEqual(['A note before the chapters.']);
  });

  it('embeds the stat block where its text was', () => {
    expect(r.book[1].entries).toEqual([
      'The marsh is wet.',
      {
        type: 'entries',
        name: 'Mire Folk',
        entries: [
          'Bog imps lurk in the reeds.',
          {
            type: 'statblock',
            tag: 'creature',
            name: 'Bog Imp',
            source: 'TestBook',
          },
        ],
      },
    ]);
  });

  it('reads the creature description from the text and marks the creature', () => {
    expect(r.monsterFluff).toEqual([
      {
        name: 'Bog Imp',
        source: 'TestBook',
        entries: ['Bog imps lurk in the reeds.'],
      },
    ]);
    expect(r.monster[0].hasFluff).toBe(true);
  });

  it('lists the contents', () => {
    expect(r.contents).toEqual([
      { name: 'Front Matter' },
      {
        name: 'The Marsh',
        headers: ['Mire Folk'],
        ordinal: { type: 'chapter', identifier: 1 },
      },
      { name: 'Lore', ordinal: { type: 'appendix', identifier: 'A' } },
    ]);
  });
});

describe('convertBook: headings from bookmarks with the page text', () => {
  it('places a missing heading before the paragraph printed after its title, not before one that starts with the title', () => {
    const r = convertBook({
      markdown: [
        '# Chapter 1: The River',
        '',
        '"Never trust a quiet mill."',
        '',
        '— Old Bertram',
        '',
        'A short walk west of the river stands a crooked mill.',
        '',
        'Crooked Mill can house a dozen travellers.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      bookmarks: [
        { title: 'Chapter 1: The River', level: 1, page: 1 },
        { title: 'Crooked Mill', level: 2, page: 1 },
      ],
      pdfText:
        'Chapter 1: The River\nCrooked Mill\n“Never trust a quiet mill.”\n— Old Bertram\nA short walk west of the river stands a crooked mill.\nCrooked Mill can house a dozen travellers.',
      sections: {},
    });
    expect(r.book[1].entries).toEqual([
      {
        type: 'entries',
        name: 'Crooked Mill',
        entries: [
          '"Never trust a quiet mill."',
          '— Old Bertram',
          'A short walk west of the river stands a crooked mill.',
          'Crooked Mill can house a dozen travellers.',
        ],
      },
    ]);
  });
});

describe('convertBook: chapters when the bookmarks need help (SAFE-1)', () => {
  const BOOK = [
    '# The Book',
    '',
    'By the author.',
    '',
    '# Contents',
    '',
    'Chapter 1: Marsh 3',
    '',
    'Chapter 2: Hills 9',
    '',
    '# Foreword',
    '',
    'A word before the marsh.',
    '',
    '# Chapter 1: Marsh',
    '',
    'The marsh is wet.',
    '',
    '# Chapter 2: Hills',
    '',
    'The hills are dry.',
  ].join('\n');
  const convert = (
    bookmarks: { title: string; level: number }[],
    page: number | null = 1,
  ) =>
    convertBook({
      markdown: BOOK,
      refs: REFS,
      source: 'TestBook',
      bookmarks: bookmarks.map((b) => ({ ...b, page })),
      sections: { tableOfContents: 'Contents' },
    });
  const lost = (needs: string[]) =>
    needs.filter((n) => /in no chapter/.test(n));

  it('drops a lone top-level bookmark (the title) and keeps the chapters under it', () => {
    const r = convert([
      { title: 'Fantasy Book', level: 1 },
      { title: 'Foreword', level: 2 },
      { title: 'Chapter 1: Marsh', level: 2 },
      { title: 'Chapter 2: Hills', level: 2 },
    ]);
    expect(r.book.map((s) => s.name)).toEqual([
      'Front Matter',
      'Foreword',
      'Chapter 1: Marsh',
      'Chapter 2: Hills',
    ]);
    expect(lost(r.report.needs)).toEqual([]);
  });

  it('takes the chapters from the headings when no top-level bookmark can be placed', () => {
    // no page to place a missing heading on
    const r = convert(
      [
        { title: 'Erster Teil', level: 1 },
        { title: 'Zweiter Teil', level: 1 },
      ],
      null,
    );
    expect(r.book.map((s) => s.name)).toContain('Chapter 2: Hills');
  });

  it('says where text in no chapter is, leaving out the table of contents', () => {
    const r = convert([
      { title: 'Chapter 1: Marsh', level: 1 },
      { title: 'Chapter 2: Hills', level: 1 },
    ]);
    expect(lost(r.report.needs)).toEqual([
      '6 words on page 1 are in no chapter and left out of the book text ("Foreword A word before the marsh …"): check the chapters (the PDF\'s bookmarks, or sections.chapterLevel)',
    ]);
  });
});
