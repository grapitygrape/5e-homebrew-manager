/**
 * Where the book text's sections start (engine/convert/chapters.ts, decision
 * 54): a second-level bookmark opens a top-level section at its own line,
 * not at every heading of its title, with the fix-ups that keep a creature's
 * description; and a book without bookmarks split by its own headings, its
 * contents as deep as the config says. The text is made up.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  bookContents,
  buildBookText,
  buildChapter,
  chapterHeading,
  chapterList,
  contentsAtDepth,
  convertBook,
  embedSpans,
  headingLevels,
  headingOutline,
  markdownHeadings,
  markdownOutline,
  monsterFluff,
  sectionLines,
  tokenize,
  type BookSection,
  type OutlineAnchor,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };
const tagger = () => new Tagger({ refs: REFS });
const sb = (name: string) => ({
  type: 'statblock',
  tag: 'creature',
  name,
  source: 'TB',
});
/** Each entry's name (a paragraph as ¶), nested. */
const shape = (xs: unknown[]): unknown[] =>
  xs.map((x) =>
    typeof x === 'string'
      ? '¶'
      : (x as { type: string }).type === 'statblock'
        ? `[${(x as { name: string }).name}]`
        : {
            [(x as { name: string }).name]: shape(
              (x as { entries: unknown[] }).entries,
            ),
          },
  );
const lines = (...xs: string[]) => xs.flatMap((x) => [x, '']);

describe('sections at the bookmark line (decision 54)', () => {
  it('opens a top-level section only at the bookmark, not at every heading of its title', () => {
    const L = lines(
      '# Chapter 1: Beasts',
      '# Combat Tactics',
      'Beasts fight in packs.',
      '# Marsh Hound',
      'Marsh hounds bay at the moon.',
      '# Combat Tactics',
      'They circle their prey.',
      '# Fen Witch',
      'A fen witch brews storms.',
      '# Combat Tactics',
      'She flies away.',
    );
    const outline: OutlineAnchor[] = [
      { title: 'Chapter 1: Beasts', level: 1, line: 0 },
      { title: 'Combat Tactics', level: 2, line: 2 },
      { title: 'Marsh Hound', level: 2, line: 6 },
      { title: 'Fen Witch', level: 2, line: 14 },
    ];
    const [sec] = buildBookText(L, chapterList(outline, L.length), {
      outline,
      skip: new Map(),
      pageOf: () => 1,
      tagger: tagger(),
      source: 'TB',
    });
    expect(shape(sec.entries)).toEqual([
      { 'Combat Tactics': ['¶'] },
      { 'Marsh Hound': ['¶', { 'Combat Tactics': ['¶'] }] },
      { 'Fen Witch': ['¶', { 'Combat Tactics': ['¶'] }] },
    ]);
  });

  it('a bookmark on a stat block opens the section at the description printed after it', () => {
    const L = lines(
      '# Chapter 1: Fey',
      '# Bog Imp',
      'Bog imps lurk in the reeds.',
      '# Fen Witch',
      'Medium Fey',
      '**AC** 13',
      '# Fen Witch',
      'A fen witch brews storms in a cauldron.',
      '# Combat Tactics',
      'She flies away.',
    );
    const outline: OutlineAnchor[] = [
      { title: 'Chapter 1: Fey', level: 1, line: 0 },
      { title: 'Bog Imp', level: 2, line: 2 },
      { title: 'Fen Witch', level: 2, line: 6 },
    ];
    const skip = embedSpans({
      creatures: [{ start: 6, end: 12, name: 'Fen Witch' }],
    });
    expect([...sectionLines(L, outline, skip, 0, L.length)]).toEqual([2, 12]);
    const [sec] = buildBookText(L, chapterList(outline, L.length), {
      outline,
      skip,
      pageOf: () => 1,
      tagger: tagger(),
      source: 'TB',
    });
    expect(shape(sec.entries)).toEqual([
      { 'Bog Imp': ['¶'] },
      { 'Fen Witch': ['[Fen Witch]', '¶', { 'Combat Tactics': ['¶'] }] },
    ]);
  });

  it('a bookmark on a stat block name opens the section at the description heading before it', () => {
    const L = lines(
      '# Chapter 1: Fey',
      '# Bog Imp',
      'Bog imps lurk in the reeds.',
      '# Fen Witch',
      'A fen witch brews storms in a cauldron.',
      '# Weak Spots',
      'Fen witches fear iron.',
      '# Fen Witch',
      'Medium Fey',
    );
    const outline: OutlineAnchor[] = [
      { title: 'Bog Imp', level: 2, line: 2 },
      { title: 'Fen Witch', level: 2, line: 14 },
    ];
    // the block isn't read as a creature here: its size line says what it is
    expect([...sectionLines(L, outline, new Map(), 0, L.length)]).toEqual([
      2, 6,
    ]);
  });

  it('takes the heading of the title itself before a heading anchored by its start', () => {
    const L = lines(
      '# Weather',
      'Text.',
      '# Salt',
      'Salt is mined here.',
      '## Salt Crystals',
      'A table.',
    );
    const outline: OutlineAnchor[] = [
      { title: 'Weather', level: 2, line: 0 },
      { title: 'Salt', level: 2, line: 8 },
    ];
    expect([...sectionLines(L, outline, new Map(), 0, L.length)]).toEqual([
      0, 4,
    ]);
  });

  it('puts a stat block set just before the subsection of its own name into it', () => {
    const L = lines(
      '# Ogres',
      'Ogres of many kinds.',
      '# Frost Ogre',
      'Large Giant',
      '# Frost Ogre',
      'A winter troll is cold.',
    );
    const skip = embedSpans({
      creatures: [{ start: 4, end: 8, name: 'Frost Ogre' }],
    });
    const sec = buildChapter('Giants', tokenize(L, 0, L.length, skip), {
      tagger: tagger(),
      source: 'TB',
      l1Lines: new Set([0]),
    });
    expect(shape(sec.entries)).toEqual([
      { Ogres: ['¶', { 'Frost Ogre': ['[Frost Ogre]', '¶'] }] },
    ]);
  });

  it('gives a creature with a variant under its own heading its text up to the variant', () => {
    const data: BookSection[] = [
      {
        type: 'section',
        name: 'Chapter 2',
        entries: [
          {
            type: 'entries',
            name: 'Lady of the Lake',
            entries: [
              'She rules the lake.',
              sb('Lady of the Lake'),
              {
                type: 'entries',
                name: 'Roleplaying Traits',
                entries: ['Calm.'],
              },
              {
                type: 'entries',
                name: 'Drowned Lady',
                entries: [sb('Drowned Lady'), 'Her drowned form.'],
              },
              { type: 'entries', name: 'Weak Spots', entries: ['Iron.'] },
            ],
          },
        ],
      },
    ];
    const f = monsterFluff(data, {
      own: new Set(['Lady of the Lake', 'Drowned Lady']),
      modLog: [],
      source: 'TB',
      tagger: tagger(),
    });
    expect(f.map((x) => [x.name, shape(x.entries)])).toEqual([
      ['Lady of the Lake', ['¶', { 'Roleplaying Traits': ['¶'] }]],
      ['Drowned Lady', ['¶']],
    ]);
  });
});

describe('a book without bookmarks', () => {
  const MD = [
    '# One',
    '## Two',
    'Text.',
    '## Three',
    '### Deep',
    '# Four',
    '## Five',
  ].join('\n');

  it('picks the highest heading level that repeats, unless the config names one', () => {
    const heads = markdownHeadings(MD.split('\n'));
    expect(heads.map((h) => [h.line, h.level, h.title])).toEqual([
      [0, 1, 'One'],
      [1, 2, 'Two'],
      [3, 2, 'Three'],
      [4, 3, 'Deep'],
      [5, 1, 'Four'],
      [6, 2, 'Five'],
    ]);
    expect(headingLevels(heads)).toEqual({ chapterLevel: 1, indexDepth: 2 });
    expect(headingLevels(heads, { chapterLevel: 2 })).toEqual({
      chapterLevel: 2,
      indexDepth: 2,
    });
    // a book title once, then chapters
    expect(headingLevels(markdownHeadings(['# Book', '## A', '## B']))).toEqual(
      { chapterLevel: 2, indexDepth: 1 },
    );
    expect(headingLevels(markdownHeadings(['# Only', 'text']))).toEqual({
      chapterLevel: null,
      indexDepth: 1,
    });
  });

  it('names a section without the escaped footnote mark on its heading', () => {
    const r = convertBook({
      markdown: lines('# Beasts', '### **Giant Noggin\\***', 'Text.').join(
        '\n',
      ),
      refs: REFS,
      source: 'TB',
      sections: {},
    });
    expect(shape(r.book.at(-1)!.entries)).toEqual([{ 'Giant Noggin': ['¶'] }]);
  });

  it('previews the contents at a depth', () => {
    const at = (d: number) =>
      contentsAtDepth(MD, null, d).map(
        (c) => `${'#'.repeat(c.depth)} ${c.name}`,
      );
    expect(at(2)).toEqual(['# One', '## Two', '## Three', '# Four', '## Five']);
    expect(at(1)).toEqual(['# One', '# Four']);
    expect(at(3)).toEqual([
      '# One',
      '## Two',
      '## Three',
      '### Deep',
      '# Four',
      '## Five',
    ]);
    // headings above the chapter level are left out
    expect(
      contentsAtDepth('# Book\n## A\n### a1\n## B', null, 2).map((c) => c.name),
    ).toEqual(['A', 'a1', 'B']);
  });

  it("outlines chapters and sections from the headings, leaving out a stat block's name", () => {
    const L = ['# One', '## Two', '## Ogre', 'Large Giant', '# Four'];
    expect(
      headingOutline(
        L,
        1,
        embedSpans({ creatures: [{ start: 2, end: 4, name: 'Ogre' }] }),
      ),
    ).toEqual([
      { title: 'One', level: 1, line: 0 },
      { title: 'Two', level: 2, line: 1 },
      { title: 'Four', level: 1, line: 4 },
    ]);
  });

  it('converts into chapters from its headings, the contents as deep as asked', () => {
    const markdown = [
      'A note before the chapters.',
      '',
      '# Chapter 1: The Marsh',
      '',
      'The marsh is wet.',
      '',
      '## Mire Folk',
      '',
      'Bog imps lurk in the reeds.',
      '',
      '### Reed Huts',
      '',
      'Huts on stilts.',
      '',
      '## Reeds',
      '',
      'Tall reeds.',
      '',
      '# Chapter 2: The Hills',
      '',
      '## Goats',
      '',
      'Goats climb.',
    ].join('\n');
    const run = (indexDepth?: number) =>
      convertBook({
        markdown,
        refs: REFS,
        source: 'TestBook',
        sections: { indexDepth },
      });
    const r = run();
    expect(r.book.map((s) => s.name)).toEqual([
      'Front Matter',
      'Chapter 1: The Marsh',
      'Chapter 2: The Hills',
    ]);
    expect(shape(r.book[1].entries)).toEqual([
      '¶',
      { 'Mire Folk': ['¶', { 'Reed Huts': ['¶'] }] },
      { Reeds: ['¶'] },
    ]);
    expect(r.contents.map((c) => c.headers)).toEqual([
      undefined,
      ['Mire Folk', 'Reeds'],
      ['Goats'],
    ]);
    expect(run(1).contents.map((c) => c.headers)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(run(3).contents[1].headers).toEqual([
      'Mire Folk',
      { header: 'Reed Huts', depth: 1 },
      'Reeds',
    ]);
  });
});

describe('bookContents at a depth', () => {
  const data: BookSection[] = [
    {
      type: 'section',
      name: 'Chapter 3: The Fens',
      entries: [
        {
          type: 'entries',
          name: 'Black Inn',
          entries: [
            { type: 'entries', name: 'Overview', entries: ['a'] },
            { type: 'inset', name: 'Aside', entries: ['b'] },
          ],
        },
        { type: 'entries', name: 'Overview', entries: ['c'] },
      ],
    },
  ];
  it('lists deeper entries with their depth, and counts a repeated title at any depth as the site does', () => {
    expect(bookContents(data, 1)).toEqual([
      { name: 'The Fens', ordinal: { type: 'chapter', identifier: 3 } },
    ]);
    expect(bookContents(data)[0].headers).toEqual([
      'Black Inn',
      { header: 'Overview', index: 1 },
    ]);
    expect(bookContents(data, 3)[0].headers).toEqual([
      'Black Inn',
      { header: 'Overview', depth: 1 },
      { header: 'Overview', index: 1 },
    ]);
  });
});

describe('chapters that read as chapters (decision 63)', () => {
  it('knows a chapter heading by its words, and drops the label the art repeats', () => {
    expect(chapterHeading('Chapter 3: The Mill')).toMatchObject({
      kind: 'chapter',
      label: 'chapter 3',
      name: 'Chapter 3: The Mill',
    });
    expect(chapterHeading('Part II')?.label).toBe('part ii');
    expect(chapterHeading('Chapter One — The Road')?.label).toBe('chapter one');
    expect(chapterHeading('Appendix B: Beasts')?.label).toBe('appendix b');
    expect(chapterHeading('Chapter 2: The Fens Chapter 2:')?.name).toBe(
      'Chapter 2: The Fens',
    );
    for (const t of ['Part of the Town', 'Chapter 3 Summary', 'Appendix: Maps'])
      expect(chapterHeading(t)).toBeNull();
  });

  // marker writes chapter titles and section headings alike as "#"
  const L = [
    '# Contents',
    '# Chapter 1: The Marsh',
    '# Chapter 2: The Hills',
    '# Chapter 1: The Marsh',
    'The marsh is wet.',
    '# Upper Floor',
    'Stairs.',
    '## Attic',
    'Dust.',
    '### Rafters',
    'Bats.',
    '# Part 1: Arrival',
    'Travellers come.',
    '# Chapter 2: The Hills',
    'Goats climb.',
    '# Appendix A: Beasts',
    'Beasts.',
  ];

  it('starts a chapter at each, the other headings sections and subsections in them', () => {
    const md = markdownOutline(L);
    expect(md.rule).toBe('named');
    expect(md.chapters).toBe(3);
    // the contents page's headings, and a "Part" inside a chapter, are sections, not chapters
    expect(md.outline.map((o) => [o.level, o.title, o.line])).toEqual([
      [2, 'Contents', 0],
      [2, 'Chapter 1: The Marsh', 1],
      [2, 'Chapter 2: The Hills', 2],
      [1, 'Chapter 1: The Marsh', 3],
      [2, 'Upper Floor', 5],
      [3, 'Attic', 7],
      [2, 'Part 1: Arrival', 11],
      [1, 'Chapter 2: The Hills', 13],
      [1, 'Appendix A: Beasts', 15],
    ]);
    expect(
      contentsAtDepth(L.join('\n'), null, 2).map(
        (c) => `${'#'.repeat(c.depth)} ${c.name}`,
      ),
    ).toEqual([
      '# Chapter 1: The Marsh',
      '## Upper Floor',
      '## Part 1: Arrival',
      '# Chapter 2: The Hills',
      '# Appendix A: Beasts',
    ]);
  });

  it('takes the sections from the level under the chapters when that is where they are', () => {
    const md = [
      '# Chapter 1: The Mill',
      '## Upper Floor',
      '### Grain Bins',
      '#### Rats',
      '## Lower Floor',
      '# Chapter 2: The Weir',
      '## Sluice',
      // a section at the chapters' own level holds the level under it, as before
      '# Closing Words',
      '## Thanks',
      '## Appendix A: Maps',
      '### Map Key',
    ];
    expect(markdownOutline(md).outline.map((o) => [o.level, o.title])).toEqual([
      [1, 'Chapter 1: The Mill'],
      [2, 'Upper Floor'],
      [3, 'Grain Bins'],
      [2, 'Lower Floor'],
      [1, 'Chapter 2: The Weir'],
      [2, 'Sluice'],
      [2, 'Closing Words'],
      [3, 'Thanks'],
      [1, 'Appendix A: Maps'],
      [2, 'Map Key'],
    ]);
  });

  it('falls back on the level rule with fewer than two, and a level the config names wins', () => {
    expect(markdownOutline(['# Chapter 1: Alone', '## A', '# B']).rule).toBe(
      'level',
    );
    const md = markdownOutline(L, { chapterLevel: 2 });
    expect([md.rule, md.chapterLevel, md.chapters]).toEqual(['level', 2, 1]);
  });

  it('converts a book with no bookmarks into those chapters', () => {
    const r = convertBook({
      markdown: L.flatMap((l) => [l, '']).join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(r.book.map((s) => s.name)).toEqual([
      'Front Matter',
      'Chapter 1: The Marsh',
      'Chapter 2: The Hills',
      'Appendix A: Beasts',
    ]);
    expect(shape(r.book[1].entries)).toEqual([
      '¶',
      { 'Upper Floor': ['¶', { Attic: ['¶', { Rafters: ['¶'] }] }] },
      { 'Part 1: Arrival': ['¶'] },
    ]);
  });
});

describe('a third level from the bookmarks (decision 64)', () => {
  const L = lines(
    '# Chapter 4: Pests',
    '# Leeches',
    'Leeches live in the fens.',
    '# Combat Tactics',
    'They swarm.',
    '# Bog Leech',
    'A bog leech is fat.',
    '# Study the Foe',
    'Salt hurts it.',
    '# Marsh Leech',
    'A marsh leech is thin.',
    '# Study the Foe',
    'Fire hurts it.',
    '### Harvest',
    'Its teeth.',
    '# Fen Hound',
    'Hounds bay.',
    '# Study the Foe',
    'Iron hurts it.',
  );
  const outline: OutlineAnchor[] = [
    { title: 'Chapter 4: Pests', level: 1, line: 0 },
    { title: 'Leeches', level: 2, line: 2 },
    { title: 'Bog Leech', level: 3, line: 10 },
    { title: 'Marsh Leech', level: 3, line: 18 },
    { title: 'Fen Hound', level: 2, line: 30 },
  ];
  const build = (o: OutlineAnchor[]) =>
    buildBookText(L, chapterList(o, L.length), {
      outline: o,
      skip: new Map(),
      pageOf: () => 1,
      tagger: tagger(),
      source: 'TB',
    });

  it('nests a group’s members in it, each holding its own headings', () => {
    const [sec] = build(outline);
    expect(shape(sec.entries)).toEqual([
      {
        Leeches: [
          '¶',
          { 'Combat Tactics': ['¶'] },
          { 'Bog Leech': ['¶', { 'Study the Foe': ['¶'] }] },
          {
            'Marsh Leech': [
              '¶',
              { 'Study the Foe': ['¶'] },
              { Harvest: ['¶'] },
            ],
          },
        ],
      },
      { 'Fen Hound': ['¶', { 'Study the Foe': ['¶'] }] },
    ]);
    expect([...sectionLines(L, outline, new Map(), 0, L.length, 3)]).toEqual([
      10, 18,
    ]);
  });

  it('lists the members in the contents at depth 3, each linking to its own title', () => {
    const [sec] = build(outline);
    expect(bookContents([sec], 3)[0].headers).toEqual([
      'Leeches',
      { header: 'Combat Tactics', depth: 1 },
      { header: 'Bog Leech', depth: 1 },
      { header: 'Marsh Leech', depth: 1 },
      'Fen Hound',
      // the third of that title in the chapter
      { header: 'Study the Foe', index: 2, depth: 1 },
    ]);
    expect(bookContents([sec], 2)[0].headers).toEqual(['Leeches', 'Fen Hound']);
  });

  it('lists only the bookmarked subsections at depth 3 when the book has bookmarks (decision 71)', () => {
    const subsections = new WeakSet<object>();
    const data = buildBookText(L, chapterList(outline, L.length), {
      outline,
      skip: new Map(),
      pageOf: () => 1,
      tagger: tagger(),
      source: 'TB',
      subsections,
    });
    expect(
      bookContents(data, 3, { bookmarked: subsections })[0].headers,
    ).toEqual([
      'Leeches',
      { header: 'Bog Leech', depth: 1 },
      { header: 'Marsh Leech', depth: 1 },
      'Fen Hound',
    ]);
    // the preview from the bookmarks themselves
    expect(
      contentsAtDepth(L.join('\n'), null, 3, outline).map(
        (c) => `${c.depth} ${c.name}`,
      ),
    ).toEqual([
      '1 Chapter 4: Pests',
      '2 Leeches',
      '3 Bog Leech',
      '3 Marsh Leech',
      '2 Fen Hound',
    ]);
    expect(
      contentsAtDepth(L.join('\n'), null, 2, outline).map((c) => c.name),
    ).toEqual(['Chapter 4: Pests', 'Leeches', 'Fen Hound']);
  });

  it('opens a group no later than its first member, when its own title is lost', () => {
    // "Leeches" found at the first member's heading after the group's text
    const lost: OutlineAnchor[] = [
      { title: 'Chapter 4: Pests', level: 1, line: 0 },
      { title: 'Leeches', level: 2, line: 18 },
      { title: 'Bog Leech', level: 3, line: 10 },
      { title: 'Marsh Leech', level: 3, line: 18 },
    ];
    expect([...sectionLines(L, lost, new Map(), 0, L.length, 2)]).toEqual([
      9.5,
    ]);
    // a heading the bookmark didn't find stays an ordinary heading; the group opens under its title
    const [sec] = build(lost);
    expect(shape(sec.entries)).toEqual([
      { Leeches: ['¶'] },
      { 'Combat Tactics': ['¶'] },
      {
        Leeches: [
          { 'Bog Leech': ['¶', { 'Study the Foe': ['¶'] }] },
          {
            'Marsh Leech': [
              '¶',
              { 'Study the Foe': ['¶'] },
              { Harvest: ['¶'] },
              { 'Fen Hound': ['¶'] },
              { 'Study the Foe': ['¶'] },
            ],
          },
        ],
      },
    ]);
  });

  it('keeps a lair heading that isn’t bookmarked in its creature’s section', () => {
    const M = lines('# Ogre', 'Big.', '# Lair Actions', 'Rocks fall.');
    const sec = buildChapter('Giants', tokenize(M, 0, M.length), {
      tagger: tagger(),
      source: 'TB',
      l1Lines: new Set([0]),
    });
    expect(shape(sec.entries)).toEqual([
      { Ogre: ['¶', { 'Lair Actions': ['¶'] }] },
    ]);
  });
});

describe('a bookmark on a stat block with no heading of its own (decision 65)', () => {
  it('opens a section at the embed, named for the bookmark', () => {
    const L = lines(
      '# Appendix B: Allies',
      '# Cavalier',
      'A rider in plate.',
      '## Sir Rowan',
      'Medium Humanoid',
      '**AC** 18',
      'Sir Rowan guards the bridge.',
    );
    const outline: OutlineAnchor[] = [
      { title: 'Appendix B: Allies', level: 1, line: 0 },
      { title: 'Cavalier', level: 2, line: 2 },
      { title: 'Sir Rowan, Bridge Warden', level: 2, line: 6 },
    ];
    const skip = embedSpans({
      creatures: [{ start: 6, end: 12, name: 'Sir Rowan' }],
    });
    const [sec] = buildBookText(L, chapterList(outline, L.length), {
      outline,
      skip,
      pageOf: () => 1,
      tagger: tagger(),
      source: 'TB',
    });
    expect(shape(sec.entries)).toEqual([
      { Cavalier: ['¶'] },
      { 'Sir Rowan, Bridge Warden': ['[Sir Rowan]', '¶'] },
    ]);
    expect(bookContents([sec])[0].headers).toEqual([
      'Cavalier',
      'Sir Rowan, Bridge Warden',
    ]);
  });

  it('gives a creature with a "Variant:" subsection holding another creature its text up to it', () => {
    const data: BookSection[] = [
      {
        type: 'section',
        name: 'Appendix A',
        entries: [
          {
            type: 'entries',
            name: 'Kobolds',
            entries: [
              'Kobolds dig.',
              sb('Kobold'),
              {
                type: 'entries',
                name: 'Variant: Kobold Digger',
                entries: ['A digger.', sb('Kobold Digger')],
              },
            ],
          },
        ],
      },
    ];
    const f = monsterFluff(data, {
      own: new Set(['Kobold', 'Kobold Digger']),
      modLog: [],
      source: 'TB',
      tagger: tagger(),
    });
    expect(f.map((x) => [x.name, shape(x.entries)])).toEqual([
      ['Kobold', ['¶']],
      ['Kobold Digger', ['¶']],
    ]);
  });
});
