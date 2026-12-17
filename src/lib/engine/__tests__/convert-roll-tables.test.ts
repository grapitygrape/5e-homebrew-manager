/**
 * Roll tables read from the PDF's page layout (engine/convert/roll-tables.ts).
 * The pages are made up: words placed where a two-column book prints a roll
 * table (a larger title, row numbers in their own column, bold lead-ins), in
 * the shape 5e-markdown's pdf.js reader gives them (positions in points from
 * the top-left, type size, the PDF's font name). The real books are checked by `convert:check -- --all`.
 */
import { describe, it, expect } from 'vitest';
import {
  convertBook,
  dnTables,
  headingLine,
  joinLines,
  joinTouching,
  mergeRanges,
  pageWidthOf,
  rollTableEntry,
  rollTables,
  splitTitle,
  textDnTables,
  titledTables,
  type RefNames,
} from '../convert/index.ts';
import type { PdfWord } from '../markdown/index.ts';

const ROMAN = 'ABCDEF+Garamond';
const BOLD = 'ABCDEF+Garamond-Bold';

/** One word: its width spread over its letters, half the type size each. */
function word(
  text: string,
  x0: number,
  y0: number,
  size = 9.5,
  font = ROMAN,
): PdfWord {
  return {
    text,
    x0,
    x1: x0 + text.length * size * 0.5,
    y0,
    y1: y0 + size,
    size,
    font,
  };
}

/** A line of words from x0, a space (2.5 pt) between them; `**word**` is bold. */
function line(text: string, x0: number, y0: number, size = 9.5): PdfWord[] {
  const out: PdfWord[] = [];
  let x = x0;
  for (const t of text.split(' ')) {
    const bold = /^\*\*.*\*\*$/.test(t);
    const w = word(bold ? t.slice(2, -2) : t, x, y0, size, bold ? BOLD : ROMAN);
    out.push(w);
    x = w.x1 + 2.5;
  }
  return out;
}

/** A page's words as the reader gives them, by page number. */
const pagesOf = (pages: Record<number, PdfWord[]>) => (p: number) => pages[p];

// Page 1: a titled table in the left column, one row a line, bold lead-ins.
const TRINKETS = [
  ...line('Trinkets', 50, 100, 14).map((w) => ({ ...w, font: BOLD })),
  word('(1d6)', 112, 100, 14, BOLD),
  ...[
    '**Lucky** **Coin.** A copper coin with two heads.',
    '**Glass** **Eye.** It looks at whoever holds it.',
    '**Bent** **Key.** It opens no lock you know of.',
    '**Old** **Map.** Every road on it is wrong.',
    '**Tin** **Bell.** It rings only in the rain.',
    '**Dry** **Quill.** It writes without ink.',
  ].flatMap((t, k) => [
    word(String(k + 1), 52, 130 + 14 * k),
    ...line(t, 70, 130 + 14 * k),
  ]),
];

// Page 2: an untitled run 1..4 under a bold heading, and a lookup headed "Level" (not a roll).
const WEATHER = [
  ...line('**Weather**', 50, 300),
  ...['Clear skies.', 'Light rain.', 'Thick fog.', 'A storm rolls in.'].flatMap(
    (t, k) => [
      word(String(k + 1), 52, 315 + 13 * k),
      ...line(t, 70, 315 + 13 * k),
    ],
  ),
  ...line('**Level**', 340, 300),
  ...['Tired.', 'Weary.', 'Spent.', 'Done.'].flatMap((t, k) => [
    word(String(k + 1), 342, 315 + 13 * k),
    ...line(t, 360, 315 + 13 * k),
  ]),
];

// Page 3: ranges, the last printed as three words ("7", "–", "8"); and a table whose rows are page art.
const OMENS = [
  ...line('Omens', 50, 100, 14),
  word('(1d8)', 96, 100, 14),
  ...['1–2', '3–4', '5–6'].flatMap((r, k) => [
    word(r, 52, 130 + 14 * k),
    ...line(
      ['A crow lands.', 'The milk sours.', 'A bell rings.'][k],
      75,
      130 + 14 * k,
    ),
  ]),
  word('7', 52, 172),
  word('–', 57, 172),
  word('8', 62, 172),
  ...line('Nothing at all.', 75, 172),
  ...line('Rumors', 340, 100, 14),
  word('(1d4)', 395, 100, 14),
  ...[1, 2, 3, 4].map((n) => word(String(n), 342, 130 + 14 * (n - 1))),
  ...line(
    'Body text elsewhere on the page keeps the type size usual.',
    340,
    300,
  ),
];

// Page 4: a one-column page with a table in three columns (roll, name, description) under a bold
// header row. Names are centred and some take two lines; descriptions run past the page's middle.
const ENCOUNTERS = [
  ...line('**d4** **Encounter** **Description**', 55, 120),
  word('1', 57, 140),
  ...line('**Unlikely** **Allies**', 66, 140),
  ...line(
    'The party is pursued by a monster they clearly cannot defeat, such as the Lord',
    141,
    140,
  ),
  ...line('of the Feast. Can they escape?', 141, 152),
  word('2', 57, 170),
  ...line('**Delirium**', 87, 170),
  ...line('**Mimic**', 92, 182),
  ...line(
    'A chunk of Delirium on a wall is a mimic with a toothy grin.',
    141,
    170,
  ),
  word('3', 57, 200),
  ...line('**The** **Well**', 88, 200),
  ...line('A shard is fused to a brick at the bottom of a well.', 141, 200),
  word('4', 57, 218),
  ...line('**Madman**', 87, 218),
  ...line(
    'A gibbering madman holds a fragment. Will he hand it over, or shriek and draw',
    141,
    218,
  ),
  ...line('monsters? Nobody knows.', 141, 230),
];

describe('rollTables', () => {
  it('reads a titled table with each row’s bold lead-in as its name', () => {
    const [t] = rollTables(pagesOf({ 1: TRINKETS }), [1]);
    expect(t).toMatchObject({
      page: 1,
      head: 'Trinkets',
      die: 6,
      zero: false,
      gaps: [],
    });
    expect(t.rows[0]).toEqual({
      lo: 1,
      hi: 1,
      name: 'Lucky Coin',
      text: 'A copper coin with two heads.',
    });
    expect(t.rows.map((r) => r.name)).toEqual([
      'Lucky Coin',
      'Glass Eye',
      'Bent Key',
      'Old Map',
      'Tin Bell',
      'Dry Quill',
    ]);
    expect(t.art).toBeUndefined();
  });

  it('finds an untitled run 1..N under a bold heading, but not a "Level" lookup', () => {
    const tables = rollTables(pagesOf({ 2: WEATHER }), [2]);
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({
      head: 'Weather',
      die: 4,
      untitled: true,
    });
    expect(tables[0].rows.map((r) => r.text)).toEqual([
      'Clear skies.',
      'Light rain.',
      'Thick fog.',
      'A storm rolls in.',
    ]);
  });

  it('reads ranges, one printed as three words, and keeps that row’s text', () => {
    const t = rollTables(pagesOf({ 3: OMENS }), [3]).find(
      (x) => x.head === 'Omens',
    )!;
    expect(t.rows.map((r) => [r.lo, r.hi, r.text])).toEqual([
      [1, 2, 'A crow lands.'],
      [3, 4, 'The milk sours.'],
      [5, 6, 'A bell rings.'],
      [7, 8, 'Nothing at all.'],
    ]);
  });

  it('reads a table with its own name column on a one-column page', () => {
    const [t] = rollTables(pagesOf({ 4: ENCOUNTERS }), [4]);
    expect(t.rows.map((r) => [r.name, r.text])).toEqual([
      [
        'Unlikely Allies',
        'The party is pursued by a monster they clearly cannot defeat, such as the Lord of the Feast. Can they escape?',
      ],
      [
        'Delirium Mimic',
        'A chunk of Delirium on a wall is a mimic with a toothy grin.',
      ],
      ['The Well', 'A shard is fused to a brick at the bottom of a well.'],
      [
        'Madman',
        'A gibbering madman holds a fragment. Will he hand it over, or shriek and draw monsters? Nobody knows.',
      ],
    ]);
    expect(rollTableEntry(t).colLabels).toEqual([
      'd4',
      'Encounter Description',
    ]);
  });

  it('marks a table whose rows are printed into the page art', () => {
    const t = rollTables(pagesOf({ 3: OMENS }), [3]).find(
      (x) => x.head === 'Rumors',
    )!;
    expect(t.art).toBe(true);
    expect(t.rows.every((r) => !r.text)).toBe(true);
  });

  it('merges a range printed as three words', () => {
    const [m] = mergeRanges([
      word('7', 52, 172),
      word('–', 57, 172),
      word('8', 62, 172),
    ]);
    expect(m.text).toBe('7-8');
    expect(m.x1).toBe(62 + 4.75);
  });
});

// A right-column dN table whose numbers sit level with their rows' first lines; row 1 runs to three lines.
const CHARM = [
  ...line('Lucky', 320, 100, 12).map((w) => ({ ...w, font: BOLD })),
  word('Charm', 352, 100, 12, BOLD),
  word('(1d4)', 386, 100, 12, BOLD),
  word('1', 322, 120),
  ...line('I found it on the road', 336, 120),
  ...line('to the market in', 336, 129),
  ...line('Brightwater.', 336, 138),
  word('2', 322, 151),
  ...line('It was my mother’s.', 336, 151),
  word('3', 322, 164),
  word('Peace', 336, 164, 9.5, BOLD),
  // the full stop in roman, touching the bold word
  word('.', 336 + 5 * 4.75, 164),
  ...line('It keeps me calm.', 336 + 6 * 4.75 + 2.5, 164),
  word('4', 322, 177),
  ...line('I won it at cards.', 336, 177),
];

describe('dnTables', () => {
  it('reads a "Title (1dN)" table, a row’s last line staying with it', () => {
    const [t] = dnTables(pagesOf({ 5: CHARM }), [5], { titled: true });
    expect(t).toMatchObject({ page: 5, head: 'Lucky Charm', die: 4, col: 1 });
    expect(t.rows).toEqual([
      ['1', 'I found it on the road to the market in Brightwater.'],
      ['2', 'It was my mother’s.'],
      ['3', 'Peace. It keeps me calm.'],
      ['4', 'I won it at cards.'],
    ]);
  });

  it('needs `titled` for "Title (1dN)"; "d4 Bond" is always read', () => {
    expect(dnTables(pagesOf({ 5: CHARM }), [5])).toEqual([]);
    const bond = [
      word('d4', 50, 100, 9.5, BOLD),
      word('Bond', 70, 100, 9.5, BOLD),
      ...['My village.', 'My sister.', 'My oath.', 'My ship.'].flatMap(
        (t, k) => [
          word(String(k + 1), 52, 115 + 12 * k),
          ...line(t, 66, 115 + 12 * k),
        ],
      ),
    ];
    const [t] = dnTables(pagesOf({ 1: bond }), [1]);
    expect(t).toMatchObject({ head: 'Bond', die: 4, col: 0 });
    expect(t.rows.map((r) => r[1])).toEqual([
      'My village.',
      'My sister.',
      'My oath.',
      'My ship.',
    ]);
  });

  it('joins words the type change split', () => {
    const ws = joinTouching([
      word('Peace', 0, 0, 9.5, BOLD),
      word('.', 23.75, 0),
      word('Calm', 30, 0),
    ]);
    expect(ws.map((w) => w.text)).toEqual(['Peace.', 'Calm']);
  });
});

// A 5.5 × 8.5 in. page (396 × 612 pt): two columns meeting at 198 pt, a roll table in each.
const NARROW = [
  ...line('Charms', 30, 100, 12).map((w) => ({ ...w, font: BOLD })),
  word('(1d4)', 76, 100, 12, BOLD),
  ...['A bent nail.', 'A blue bead.', 'A cat’s tooth.', 'A dry leaf.'].flatMap(
    (t, k) => [
      word(String(k + 1), 32, 120 + 13 * k),
      ...line(t, 46, 120 + 13 * k),
    ],
  ),
  ...line('Signs', 214, 100, 12).map((w) => ({ ...w, font: BOLD })),
  word('(1d4)', 252, 100, 12, BOLD),
  ...['Crows gather.', 'Wells run dry.', 'Bells ring.', 'Dogs howl.'].flatMap(
    (t, k) => [
      word(String(k + 1), 216, 120 + 13 * k),
      ...line(t, 230, 120 + 13 * k),
    ],
  ),
  ...line('Body text elsewhere on the page keeps the usual size.', 30, 300),
];
const NARROW_SIZE = { width: 396, height: 612 };

describe('page sizes', () => {
  it('splits a narrow page’s columns at its own middle', () => {
    const sizes = (p: number) => (p === 1 ? NARROW_SIZE : undefined);
    const rolls = rollTables(pagesOf({ 1: NARROW }), [1], { pageSizes: sizes });
    expect(rolls.map((t) => [t.head, t.rows.map((r) => r.text)])).toEqual([
      [
        'Charms (1d4)',
        ['A bent nail.', 'A blue bead.', 'A cat’s tooth.', 'A dry leaf.'],
      ],
      [
        'Signs (1d4)',
        ['Crows gather.', 'Wells run dry.', 'Bells ring.', 'Dogs howl.'],
      ],
    ]);
    const dn = dnTables(pagesOf({ 1: NARROW }), [1], {
      titled: true,
      pageSizes: sizes,
    });
    expect(dn.map((t) => [t.head, t.col, t.rows[0][1]])).toEqual([
      ['Charms', 0, 'A bent nail.'],
      ['Signs', 1, 'Crows gather.'],
    ]);
  });

  it('takes the page’s size first, then `pageWidth`, then US Letter', () => {
    const sizes = (p: number) => (p === 1 ? NARROW_SIZE : undefined);
    expect(pageWidthOf(500, sizes)(1)).toBe(396);
    expect(pageWidthOf(500, sizes)(2)).toBe(500);
    expect(pageWidthOf(undefined, sizes)(2)).toBe(612);
    expect(pageWidthOf((p) => (p === 3 ? 420 : undefined), sizes)(3)).toBe(420);
  });

  it('reaches the tables through convertBook', () => {
    const r = convertBook({
      markdown: '# A Book\n\nText.',
      refs: REFS,
      source: 'TestBook',
      pageWords: pagesOf({ 1: NARROW }),
      pageSizes: () => NARROW_SIZE,
      pdfPageCount: 1,
      sections: {},
    });
    expect(r.rollTables.map((t) => t.head)).toEqual([
      'Charms (1d4)',
      'Signs (1d4)',
    ]);
    expect(r.dnTables.map((t) => t.col)).toEqual([0, 1]);
  });
});

describe('headingLine', () => {
  it('reads a small-caps heading: larger letters are capitals', () => {
    const at = (t: string, x: number, size: number) => ({
      ...word(t, x, 570 - size, size),
      x1: x + t.length * size * 0.5,
    });
    const f = at('f', 100, 11);
    const ws = [f, at('ALLEN', f.x1, 7.7)];
    const w2 = at('t', ws[1].x1 + 4, 11);
    ws.push(w2, at('ower', w2.x1, 7.7));
    expect(headingLine(ws)).toBe('Fallen Tower');
    expect(headingLine(line('Plain Heading', 0, 0))).toBe('Plain Heading');
  });
});

describe('tables from the page text', () => {
  it('reads "Title (1dN)" rows in reading order', () => {
    const page =
      'Omens (1d4)\n1\nA crow lands.\n2\nThe milk sours.\n3\nA bell rings\nat midnight.\n4\nNothing.\n\nThe next paragraph.';
    expect(titledTables([page])).toEqual([
      {
        page: 1,
        head: 'Omens',
        die: 4,
        rows: [
          ['1', 'A crow lands.'],
          ['2', 'The milk sours.'],
          ['3', 'A bell rings at midnight.'],
          ['4', 'Nothing.'],
        ],
      },
    ]);
    // three rows for a d4: dropped
    expect(titledTables(['Omens (1d4)\n1\nA.\n2\nB.\n3\nC.'])).toEqual([]);
  });

  it('reads "dN" / head / rows in reading order', () => {
    const [t] = textDnTables([
      '',
      'd4\n\nBond\n1\nMy village.\n2\nMy sis-\nter.\n\n3\nMy oath.\n4\nMy ship.\n\nMore text.',
    ]);
    expect(t).toEqual({
      page: 2,
      die: 4,
      head: 'Bond',
      rows: [
        ['1', 'My village.'],
        ['2', 'My sister.'],
        ['3', 'My oath.'],
        ['4', 'My ship.'],
      ],
    });
  });

  it('joins lines and splits a short title sentence', () => {
    expect(joinLines(['A long sen-', 'tence', ' ends - here'])).toBe(
      'A long sentence ends - here',
    );
    expect(splitTitle('Lucky Find. You find a coin.')).toEqual([
      'Lucky Find.',
      'You find a coin.',
    ]);
    expect(splitTitle('no stop here')).toEqual([null, 'no stop here']);
  });
});

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };

describe('convertBook: tables from the PDF', () => {
  const BOOK = [
    '# Appendix: Backgrounds',
    '',
    '## Lamplighter',
    '',
    'You kept the city lit.',
    '',
    '**Skill Proficiencies:** Perception, Stealth',
    '',
    '### Lucky Charm (d4)',
    '',
    '| d4 | Lucky Charm |',
    '|---|---|',
    '| 1 | I found it on the road to the market in |',
    '| 2 | Brightwater. It was my mother’s. |',
    '| 3 | Peace . It keeps me calm. |',
    '| 4 | I won it at cards. |',
    '',
    '## Open Game License',
  ].join('\n');
  const r = convertBook({
    markdown: BOOK,
    refs: REFS,
    source: 'TestBook',
    pageWords: pagesOf({ 1: [...TRINKETS, ...CHARM] }),
    pdfPageCount: 1,
    sections: {
      backgrounds: { start: 'Appendix: Backgrounds', end: 'Open Game License' },
    },
  });

  it('gives the backgrounds the PDF’s dN tables', () => {
    const table = (
      r.background[0].entries as { type: string; rows?: string[][] }[]
    ).find((e) => e.type === 'table')!;
    expect(table.rows![0][1]).toBe(
      'I found it on the road to the market in Brightwater.',
    );
    expect(table.rows![2][1]).toBe('Peace. It keeps me calm.');
  });

  it('returns the dN and roll tables, and reports a table it can’t read', () => {
    expect(r.dnTables.map((t) => t.head)).toEqual(['Trinkets', 'Lucky Charm']);
    expect(r.rollTables.map((t) => t.head)).toContain('Trinkets');
    const art = convertBook({
      markdown: '# A Book\n\nText.',
      refs: REFS,
      source: 'TestBook',
      pageWords: pagesOf({ 3: OMENS }),
      pdfPageCount: 3,
      sections: {},
    });
    expect(art.report.needs.some((n) => n.includes('Rumors (d4, p3)'))).toBe(
      true,
    );
  });

  it('reads no tables without the words', () => {
    const plain = convertBook({
      markdown: BOOK,
      refs: REFS,
      source: 'TestBook',
      sections: {},
    });
    expect(plain.dnTables).toEqual([]);
    expect(plain.rollTables).toEqual([]);
  });
});
