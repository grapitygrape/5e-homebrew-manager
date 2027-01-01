/**
 * The PDF's tables in the book text (engine/convert/book-tables.ts): a
 * "Title (1dN)" heading's blocks swapped for the PDF's dN table, and every
 * roll table read from the page put where it belongs. The tables and text
 * are made up; their shapes are what marker makes of real roll tables (rows
 * run together, a header row that is really row 1, a cut-off cell). The
 * real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  convertBook,
  dieOffHeadings,
  placeRollTables,
  rollTableEntry,
  swapTitledTables,
  type Block,
  type PdfDnTable,
  type RefNames,
  type RollTable,
} from '../convert/index.ts';
import type { PdfWord } from '../markdown/index.ts';

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };
const tagger = () => new Tagger({ refs: REFS, localSource: 'TestBook' });

const CHARM: PdfDnTable = {
  head: 'Lucky Charm',
  die: 4,
  page: 12,
  rows: [
    ['1', 'A coin with two heads.'],
    ['2', 'A glass eye that looks at whoever holds it.'],
    ['3', 'A key that opens no lock you know of.'],
    ['4', 'A map on which every road is wrong.'],
  ],
};

describe('swapTitledTables', () => {
  it('swaps a titled heading’s blocks for the PDF table of its title on the chapter’s pages', () => {
    const blocks: Block[] = [
      ['h', 3, 'Lucky Charm (1d4)'],
      ['p', 'Roll on this table when a character finds a charm.'],
      [
        'table',
        [
          ['1', 'A coin with two heads.'],
          ['2', 'A glass eye that looks'],
          ['3', 'A key that opens no lock'],
          ['4', 'A map on which every road'],
        ],
      ],
      ['h', 3, 'Next Section'],
    ];
    const log: string[] = [];
    const out = swapTitledTables(blocks, [CHARM], [10, 14], 0, tagger(), log);
    expect(out.map((b) => b[0])).toEqual(['h', 'pdftable', 'h']);
    expect((out[1][1] as { rows: string[][] }).rows[1]).toEqual([
      '2',
      'A glass eye that looks at whoever holds it.',
    ]);
    expect(log[0]).toBe(
      "table 'Lucky Charm (d4)' from the PDF p12 (2 markdown blocks replaced)",
    );
    // on another chapter's pages: left alone
    expect(swapTitledTables(blocks, [CHARM], [30, 40], 0, tagger())).toEqual(
      blocks,
    );
  });

  it('keeps an introducing paragraph the PDF read into row 1', () => {
    const intro = {
      ...CHARM,
      rows: CHARM.rows.map((r) => [...r]) as [string, string][],
    };
    intro.rows[0][1] =
      'Roll on this table when a character finds a charm. A coin with two heads.';
    const out = swapTitledTables(
      [
        ['h', 3, 'Lucky Charm (1d4)'],
        ['p', 'Roll on this table when a character finds a charm.'],
      ],
      [intro],
      [12, 12],
      0,
      tagger(),
    );
    expect(out.map((b) => b[0])).toEqual(['h', 'p', 'pdftable']);
    expect((out[2][1] as { rows: string[][] }).rows[0][1]).toBe(
      'A coin with two heads.',
    );
  });

  it('keeps a markdown table the PDF disagrees with', () => {
    const blocks: Block[] = [
      ['h', 3, 'Lucky Charm (1d4)'],
      [
        'table',
        [
          ['1', 'Rain.'],
          ['2', 'Fog.'],
          ['3', 'Snow.'],
          ['4', 'Hail.'],
        ],
      ],
    ];
    const log: string[] = [];
    expect(
      swapTitledTables(blocks, [CHARM], [12, 12], 0, tagger(), log),
    ).toEqual(blocks);
    expect(log[0]).toContain('disagrees with the markdown (0/4 rows)');
  });

  it('splits rows the markdown ran together, without a PDF table', () => {
    const out = swapTitledTables(
      [
        ['h', 3, 'Weather (d4)'],
        [
          'p',
          'Roll each morning. 1 **Rain.** It pours. 2 **Fog.** Thick. 3 **Snow.** Deep. 4 **Sun.** Clear.',
        ],
      ],
      [],
      [1, 1],
      0,
      tagger(),
    );
    expect(out.map((b) => b[0])).toEqual(['h', 'p', 'pdftable']);
    expect(out[1][1]).toBe('Roll each morning.');
    expect(
      (out[2][1] as { colLabels: string[]; rows: string[][] }).colLabels,
    ).toEqual(['d4', 'Weather']);
    expect((out[2][1] as { rows: string[][] }).rows[3]).toEqual([
      '4',
      '{@b Sun.} Clear.',
    ]);
  });
});

const roll = (
  head: string,
  die: number,
  texts: string[],
  extra: Partial<RollTable> = {},
): RollTable => ({
  page: 7,
  head,
  die,
  zero: false,
  gaps: [],
  rows: texts.map((text, k) => ({ lo: k + 1, hi: k + 1, name: '', text })),
  ...extra,
});

describe('rollTableEntry', () => {
  it('labels a d100 table numbered from 00 and names rows by their lead-ins', () => {
    const t: RollTable = {
      page: 3,
      head: 'Strange Sights',
      die: 100,
      zero: true,
      gaps: [],
      rows: [
        { lo: 0, hi: 49, name: 'Lucky Find!', text: 'You find a coin.' },
        { lo: 50, hi: 99, name: 'Nothing', text: 'The street is empty.' },
      ],
    };
    expect(rollTableEntry(t)).toEqual({
      type: 'table',
      colLabels: ['{@dice 1d100-1|d100}', 'Strange Sights'],
      colStyles: ['col-2 text-center', 'col-10'],
      rows: [
        ['00-49', '**Lucky Find!** You find a coin.'],
        ['50-99', '**Nothing.** The street is empty.'],
      ],
    });
    const plain = rollTableEntry({
      ...t,
      zero: false,
      rows: [{ lo: 97, hi: 100, name: '', text: 'Rain.' }],
    });
    expect(plain.rows[0][0]).toBe('97-00');
    expect(plain.colLabels?.[0]).toBe('d100');
  });
});

const WEATHER = [
  'It pours all day long.',
  'Thick fog rolls in.',
  'Deep snow covers the road all the way to the pass.',
  'The sun shines bright.',
];

describe('placeRollTables', () => {
  it('replaces the rows the markdown ran together in the table’s own section', () => {
    const data = [
      {
        type: 'section',
        name: 'Chapter 1',
        entries: [
          {
            type: 'entries',
            name: 'Weather (1d4)',
            entries: [
              'Roll each morning:',
              '1 It pours all day long. 2 Thick fog rolls in. 3 Deep snow covers the road all the way to the pass. 4 The sun shines bright.',
            ],
          },
        ],
      },
    ];
    const log: string[] = [];
    placeRollTables(data, [roll('Weather', 4, WEATHER)], { log });
    const sec = data[0].entries[0] as { entries: unknown[] };
    expect(sec.entries[0]).toBe('Roll each morning:');
    expect(sec.entries[1]).toMatchObject({
      type: 'table',
      colLabels: ['d4', 'Weather'],
    });
    expect(sec.entries).toHaveLength(2);
    expect(log[0]).toMatch(/^roll table Weather \(d4, p7\): replaced /);
  });

  it('keeps a row the page layout read short as the markdown has it', () => {
    const data = [
      {
        type: 'entries',
        name: 'Weather (1d4)',
        entries: [
          '1 It pours all day long. 2 Thick fog rolls in. 3 Deep snow covers the road all the way to the pass. 4 The sun shines bright.',
        ],
      },
    ];
    const log: string[] = [];
    // A column cut the third row's line in two: the page layout kept only its start.
    const short = WEATHER.map((t, k) =>
      k === 2 ? 'Deep snow covers the road' : t,
    );
    placeRollTables(data, [roll('Weather', 4, short)], { log });
    const table = data[0].entries[0] as unknown as { rows: string[][] };
    expect(table.rows.map((r) => r[1])).toEqual(WEATHER);
    expect(log[0]).toMatch(/1 row\(s\) kept from the markdown/);
  });

  it('ends a row kept from the markdown before the tag the next row opens with', () => {
    const data = [
      {
        type: 'entries',
        name: 'Books (1d4)',
        entries: [
          "{@i Old Map.} A map of the marsh. {@i The Booke.} A black tome whose pages just read pages. {@i Sybil Books.} Each page shows your doom. {@i Ledger.} A list of debts.",
        ],
      },
    ];
    // The page layout read the second row short; no row number sits before the next row's title.
    const rows = ['Old Map. A map of the marsh.', 'The Booke. A black tome', 'Sybil Books. Each page shows your doom.', 'Ledger. A list of debts.'];
    placeRollTables(data, [roll('Books', 4, rows)]);
    const table = data[0].entries[0] as unknown as { rows: string[][] };
    expect(table.rows[1][1]).toBe('{@i The Booke.} A black tome whose pages just read pages.');
  });

  it('puts a table with no section of its own after the paragraph that introduces it, captioned', () => {
    const data = [
      {
        type: 'section',
        name: 'Chapter 1',
        entries: [
          'Each morning, roll for the weather on the table below.',
          'Then travel.',
        ],
      },
    ];
    placeRollTables(data, [roll('Weather', 4, WEATHER)]);
    expect(data[0].entries[1]).toMatchObject({
      type: 'table',
      caption: 'Weather',
    });
    expect(data[0].entries[2]).toBe('Then travel.');
  });

  it('completes a row the book text has cut short, and leaves an entity’s table alone', () => {
    const md = {
      type: 'table',
      colLabels: ['d4', 'Weather'],
      rows: [
        ['1', 'It pours all day long.'],
        ['2', 'Thick fog rolls in.'],
        ['3', 'Deep snow covers the road all the way'],
        ['4', 'The sun shines bright.'],
      ],
    };
    const data = [{ type: 'section', name: 'Weather', entries: [md] }];
    const log: string[] = [];
    placeRollTables(data, [roll('Weather', 4, WEATHER)], { log });
    expect(md.rows[2]).toEqual([
      '3',
      'Deep snow covers the road all the way to the pass.',
    ]);
    expect(log[0]).toContain(
      'the book text already has it, 1 cut-off row(s) completed from the PDF',
    );

    const bg = {
      name: 'Wanderer',
      entries: [
        { type: 'table', rows: WEATHER.map((w, k) => [String(k + 1), w]) },
      ],
    };
    const other = [{ type: 'section', name: 'Weather', entries: ['Text.'] }];
    expect(
      placeRollTables(other, [roll('Weather', 4, WEATHER)], {
        elsewhere: [bg],
      }),
    ).toEqual([]);
    expect(other[0].entries).toEqual(['Text.']);
  });

  it('says when it finds no place', () => {
    const log: string[] = [];
    placeRollTables(
      [{ type: 'section', name: 'Chapter 1', entries: ['Text.'] }],
      [roll('Weather', 4, WEATHER)],
      { log },
    );
    expect(log).toEqual(['roll table Weather (d4, p7): no place found']);
  });
});

/** One word, half the type size a letter. */
const word = (
  text: string,
  x0: number,
  y0: number,
  size = 9.5,
  font = 'ABCDEF+Garamond',
): PdfWord => ({
  text,
  x0,
  x1: x0 + text.length * size * 0.5,
  y0,
  y1: y0 + size,
  size,
  font,
});
const line = (text: string, x0: number, y0: number) => {
  let x = x0;
  return text.split(' ').map((t) => {
    const w = word(t, x, y0);
    x = w.x1 + 2.5;
    return w;
  });
};

describe('dieOffHeadings', () => {
  const table = (label: string) => ({
    type: 'table',
    colLabels: [label, 'Cellar'],
    rows: [
      ['1-3', 'Flooded.'],
      ['4', 'Dry.'],
    ],
  });
  const under = (...entries: unknown[]) => [
    { type: 'section', name: 'Cellars', entries: [{ type: 'entries', name: 'Lost Cellars (1d4)', entries }] },
  ];

  it('makes a heading over nothing but its roll table the caption, the die the column’s label', () => {
    for (const label of ['d4', '1d4', 'Roll']) {
      const data = under(table(label));
      dieOffHeadings(data);
      expect(data[0].entries).toEqual([{ ...table('d4'), caption: 'Lost Cellars' }]);
    }
  });

  it('keeps a heading with text of its own, without the die', () => {
    const data = under('Roll when the party digs.', table('d4'));
    dieOffHeadings(data);
    expect(data[0].entries).toEqual([
      { type: 'entries', name: 'Lost Cellars', entries: ['Roll when the party digs.', table('d4')] },
    ]);
  });

  it('leaves a heading whose die no table under it rolls', () => {
    for (const body of ['Roll for it.', { ...table('Depth'), rows: [['Shallow', 'Dry.']] }, table('d6')]) {
      const data = under(body);
      dieOffHeadings(data);
      expect(data).toEqual(under(body));
    }
  });
});

describe('convertBook: roll tables in the book text', () => {
  const page = [
    word('Weather', 50, 100, 14),
    word('(1d4)', 105, 100, 14),
    ...WEATHER.flatMap((t, k) => [
      word(String(k + 1), 52, 130 + 14 * k),
      ...line(t, 70, 130 + 14 * k),
    ]),
  ];
  it('puts the table in its section in place of the run-together rows', () => {
    const r = convertBook({
      markdown: [
        '# Travel',
        '',
        '## Weather (1d4)',
        '',
        '1 It pours all day long. 2 Thick fog rolls in. 3 Deep snow covers the road all the way to the pass. 4 The sun shines bright.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      pageWords: (p) => (p === 1 ? page : undefined),
      pdfPageCount: 1,
      sections: {},
    });
    const json = JSON.stringify(r.book);
    expect(json).toContain('"caption":"Weather","colLabels":["d4","Weather"]');
    expect(json).not.toContain('(1d4)');
    expect(json).not.toContain('1 It pours all day long. 2');
    expect(r.report.sections.get('Roll tables')?.[0]).toMatch(
      /^roll table Weather \(d4, p1\): /,
    );
  });
});
