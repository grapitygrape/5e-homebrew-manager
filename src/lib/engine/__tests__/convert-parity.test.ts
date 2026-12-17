/**
 * The parity helpers (engine/convert/parity.ts, outline.ts) that
 * scripts/convert-parity.ts uses to compare the TS converter with the Python
 * toolkit type by type, and the PDF files scripts/convert-pdf.ts writes. All
 * records here are made up.
 */
import { describe, it, expect } from 'vitest';
import {
  bookmarksFromOutline,
  compareType,
  diffJson,
  outlineFromBookmarks,
  parseOnly,
  paritySummary,
  pdfTextFile,
  pythonRecords,
  wordsFile,
} from '../convert/index.ts';

describe('parseOnly', () => {
  it('takes a comma list and keeps the order', () => {
    expect(parseOnly('item,magicvariant')).toEqual(['item', 'magicvariant']);
  });
  it('reads adventure as book', () => {
    expect(parseOnly('adventure')).toEqual(['book']);
  });
  it('refuses a name it does not know', () => {
    expect(() => parseOnly('spells')).toThrow(/unknown type "spells"/);
  });
});

describe('pythonRecords', () => {
  const brew = {
    _meta: {},
    adventure: [{ name: 'The Glass Mill', contents: [] }],
    adventureData: [{ data: [{ type: 'section', name: 'Part 1' }] }],
    monster: [{ name: 'Mill Rat' }],
  };
  it('reads book text from adventureData, not the index record', () => {
    expect(pythonRecords(brew, 'book')).toEqual([
      { type: 'section', name: 'Part 1' },
    ]);
  });
  it('reads book text from bookData', () => {
    expect(
      pythonRecords(
        { _meta: {}, bookData: [{ data: [{ name: 'A' }] }] },
        'book',
      ),
    ).toEqual([{ name: 'A' }]);
  });
  it('gives [] for a type a brew left out, undefined for a dump that does not cover it', () => {
    expect(pythonRecords(brew, 'item')).toEqual([]);
    expect(pythonRecords({ monster: [] }, 'item')).toBeUndefined();
  });
});

describe('compareType', () => {
  it('reports a type the TS converter does not produce yet as not ported', () => {
    const r = compareType('item', [{ name: 'Lantern of Echoes' }], undefined);
    expect(r.status).toBe('not-ported');
    expect(r.missing).toEqual([]);
    expect(paritySummary(r)).toBe('item: not ported (1 in Python)');
  });
  it('ignores key order and pairs records of one name in order', () => {
    const r = compareType(
      'monster',
      [
        { name: 'Mill Rat', hp: 3, ac: 12 },
        { name: 'Mill Rat', hp: 4 },
        { name: 'Grain Wisp' },
      ],
      [
        { ac: 12, hp: 3, name: 'Mill Rat' },
        { name: 'Mill Rat', hp: 5 },
        { name: 'Chaff Golem' },
      ],
    );
    expect(r.same).toBe(1);
    expect(r.differ.map((d) => d.key)).toEqual(['Mill Rat']);
    expect(r.differ[0].paths[0]).toMatch(/^\.hp: python 4/);
    expect(r.missing).toEqual(['Grain Wisp']);
    expect(r.tsOnly).toEqual(['Chaff Golem']);
    expect(paritySummary(r)).toBe(
      'monster: 1 of 3 identical, 1 differ, 1 missing in TS, 1 only in TS',
    );
  });
  it('names a type the Python output does not cover', () => {
    const r = compareType('background', undefined, [{ name: 'Miller' }]);
    expect(paritySummary(r)).toBe(
      'background: 1 in TS, none in this Python output',
    );
  });
  it('diffs nested paths', () => {
    expect(diffJson({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] })[0]).toMatch(
      /^\.a\.1\.b: python 2/,
    );
  });
});

describe('PDF files', () => {
  it('turns outline depths into bookmark levels and back', () => {
    const outline = [
      { title: 'Chapter 1', page: 3, depth: 0 },
      { title: 'The Mill', page: 4, depth: 1 },
      { title: 'Cellar', page: 5, depth: 2 },
    ];
    const marks = bookmarksFromOutline(outline);
    expect(marks.map((b) => b.level)).toEqual([1, 2, 3]);
    expect(
      outlineFromBookmarks(marks.map((b) => ({ ...b, endPage: 9 }))),
    ).toEqual(outline);
  });
  it('leaves out a bookmark with no page', () => {
    expect(
      outlineFromBookmarks([
        { title: 'Cover', level: 1, page: null },
        { title: 'Intro', level: 1, page: 2 },
      ]),
    ).toEqual([{ title: 'Intro', page: 2, depth: 0 }]);
  });
  it('keeps page numbers true: page N is the Nth form-feed part and words key "N"', () => {
    expect(pdfTextFile(['one', '', 'three']).split('\f')[2]).toBe('three');
    const w = { text: 'Mill', x0: 1, x1: 2, y0: 3, y1: 4 };
    expect(wordsFile([[], [w]])).toEqual({ '1': [], '2': [w] });
  });
});
