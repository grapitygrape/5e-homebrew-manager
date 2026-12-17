/**
 * The finished brew file (engine/convert/brew.ts): `_meta`, the book's or
 * adventure's index and text records, and the entity arrays, as the toolkit's
 * convert_book.py assembles them. The books here are made up; the real-book
 * comparison is `convert:parity --only head`.
 */
import { describe, it, expect } from 'vitest';
import {
  BREW_SCHEMA,
  assembleBrew,
  headRecords,
  parseOnly,
  pythonRecords,
} from '../convert/index.ts';

const clock = { now: 1_700_000_000, today: '2026-01-02' };
const section = {
  type: 'section' as const,
  name: 'The Old Mill',
  entries: ['Rats.'],
};
const contents = [{ name: 'The Old Mill', headers: ['Upstairs'] }];
const parts = {
  monster: [{ name: 'Giant Rat', source: 'MillXYZ' }],
  spell: [],
  item: [{ name: 'Millstone Charm', source: 'MillXYZ' }],
  book: [section],
  contents,
};

describe('assembleBrew', () => {
  it('builds an adventure: _meta, index and text records, entity arrays in order', () => {
    const { brew, needs, notes } = assembleBrew(
      parts,
      {
        title: 'The Old Mill',
        source: 'MillXYZ',
        abbreviation: 'OM',
        authors: ['Grist Press'],
        type: 'adventure',
        published: '2025-05-05',
        level: { start: 1, end: 3 },
      },
      clock,
    );
    expect(needs).toEqual([]);
    expect(notes).toEqual([]);
    expect(Object.keys(brew)).toEqual([
      '$schema',
      '_meta',
      'adventure',
      'adventureData',
      'monster',
      'item',
    ]);
    expect(brew.$schema).toBe(BREW_SCHEMA);
    expect(brew._meta).toEqual({
      sources: [
        {
          json: 'MillXYZ',
          abbreviation: 'OM',
          full: 'The Old Mill',
          version: '1.0.0',
          authors: ['Grist Press'],
          convertedBy: ['homebrew toolkit'],
        },
      ],
      dateAdded: clock.now,
      dateLastModified: clock.now,
      edition: 'classic',
      status: 'wip',
    });
    expect(brew.adventure).toEqual([
      {
        name: 'The Old Mill',
        id: 'MillXYZ',
        source: 'MillXYZ',
        group: 'homebrew',
        published: '2025-05-05',
        author: 'Grist Press',
        storyline: 'Grist Press',
        level: { start: 1, end: 3 },
        contents,
      },
    ]);
    expect(brew.adventureData).toEqual([
      { id: 'MillXYZ', source: 'MillXYZ', data: [section] },
    ]);
  });

  it('builds a book with the optional source fields, and no storyline or level', () => {
    const { brew } = assembleBrew(
      parts,
      {
        title: 'Rats of the Realm',
        source: 'RatsXYZ',
        abbreviation: 'RR',
        full: 'Rats of the Realm (conversion)',
        url: 'https://example.com',
        color: 'aa3300',
        edition: 'one',
        version: '2.1.0',
        convertedBy: ['Someone'],
        published: '2025-05-05',
      },
      clock,
    );
    expect(brew.adventure).toBeUndefined();
    const meta = brew._meta as {
      sources: Record<string, unknown>[];
      edition: string;
    };
    expect(meta.edition).toBe('one');
    expect(meta.sources[0]).toMatchObject({
      full: 'Rats of the Realm (conversion)',
      url: 'https://example.com',
      color: 'aa3300',
      version: '2.1.0',
      convertedBy: ['Someone'],
      authors: [],
    });
    const [head] = brew.book as Record<string, unknown>[];
    expect(head).not.toHaveProperty('storyline');
    expect(head).not.toHaveProperty('level');
    expect(head).not.toHaveProperty('author');
    expect(brew.bookData).toEqual([
      { id: 'RatsXYZ', source: 'RatsXYZ', data: [section] },
    ]);
  });

  it('uses today for a missing date and the title for a missing storyline, and says what an adventure lacks', () => {
    const { brew, needs, notes } = assembleBrew(
      { book: [], contents: [] },
      {
        title: 'The Old Mill',
        source: 'MillXYZ',
        abbreviation: 'OM',
        type: 'adventure',
      },
      clock,
    );
    const [head] = brew.adventure as Record<string, unknown>[];
    expect(head.published).toBe('2026-01-02');
    expect(head.storyline).toBe('The Old Mill');
    expect(notes).toEqual(['book.published not set: 2026-01-02 (today) used']);
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatch(/book\.level is not set/);
  });
});

describe('head parity records', () => {
  it('compares _meta without its dates, and the index record', () => {
    const { brew } = assembleBrew(
      parts,
      {
        title: 'The Old Mill',
        source: 'MillXYZ',
        abbreviation: 'OM',
        published: '2025-05-05',
      },
      clock,
    );
    const recs = headRecords(brew);
    expect(recs.map((r) => r.name)).toEqual(['_meta', 'The Old Mill']);
    expect(recs[0]).not.toHaveProperty('dateAdded');
    expect(recs[0]).not.toHaveProperty('dateLastModified');
    expect(pythonRecords(brew, 'head')).toEqual(recs);
    expect(parseOnly('meta')).toEqual(['head']);
  });
});
