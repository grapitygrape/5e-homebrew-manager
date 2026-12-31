/**
 * The Conversion summary's groups (engine/build/summary.ts): every note
 * under the type it is about, General first for the rest, and a book with
 * its text as one group.
 */
import { describe, it, expect } from 'vitest';
import {
  failedNote,
  looseNote,
  partOwner,
  pickableRecords,
  rowKey,
  rowNotes,
  summaryGroups,
} from '#lib/engine/build/index.ts';

describe('summary groups', () => {
  const brew = {
    _meta: {},
    book: [{ name: 'Ember Rods', id: 'ER' }],
    bookData: [{ id: 'ER', data: [] }],
    monster: [{ name: 'Mire Hulk' }],
    item: [{ name: 'Ember Rod' }],
  };

  it('puts General first, then the book with its text, then each type as the file has them, by its name', () => {
    const groups = summaryGroups(pickableRecords(brew), [
      { text: 'Something odd.' },
      { text: 'Two items not read.', prop: 'item' },
    ]);
    expect(
      groups.map((g) => [
        g.key,
        g.label,
        g.records.map((r) => r.prop),
        g.notes.map((n) => n.text),
      ]),
    ).toEqual([
      ['general', 'General', [], ['Something odd.']],
      ['book', 'Book', ['book', 'bookData'], []],
      ['monster', 'Monster', ['monster'], []],
      ['item', 'Item', ['item'], ['Two items not read.']],
    ]);
  });

  it('gives a type with notes and no records its group, and leaves General out when it has nothing', () => {
    const groups = summaryGroups(
      [],
      [{ text: 'A spell under "Lost Bolt" was not read.', prop: 'spell' }],
      ['book'],
    );
    expect(groups.map((g) => g.key)).toEqual(['book', 'spell']);
  });

  it("files a section that didn't make it in under the type it was sorted as, else under General", () => {
    const types = { s001: 'creature', s002: 'skip' } as const;
    const headings = { s001: 'Bestiary', s002: 'Credits' };
    expect(
      failedNote(
        { section: 's001', name: 'Mire Hulk', reason: 'no type' },
        types,
        headings,
      ),
    ).toEqual({
      text: 'Not in the file: Bestiary · Mire Hulk: no type',
      tone: 'issue',
      prop: 'monster',
    });
    expect(
      failedNote({ section: 's002', reason: 'no reply' }, types, headings),
    ).toEqual({
      text: 'Not in the file: Credits: no reply',
      tone: 'issue',
    });
  });
});

describe('loose notes', () => {
  it('names the type a converter note is about by its first noun, the book last', () => {
    expect(
      looseNote(
        '1 stat block warning(s) (no type line, …): see "Stat block parser warnings"',
      ).prop,
    ).toBe('monster');
    expect(
      looseNote(
        "2 magic items not read: 'rarity' lines on pages 197 are in no magic item, so they stay plain book text",
      ).prop,
    ).toBe('item');
    expect(
      looseNote(
        'the spell after Bubble Lift has no heading, so it is left as book text',
      ).prop,
    ).toBe('spell');
    expect(looseNote('The book has no table of contents.').prop).toBe('book');
    expect(looseNote('Something odd.')).toEqual({ text: 'Something odd.' });
  });
});

describe('a Foundry failure', () => {
  it("goes on the subrace's own row, for its trait and for itself", () => {
    const of = {
      source: 'FenBook',
      raceName: 'Mossling',
      raceSource: 'FenBook',
    };
    const brew = {
      race: [{ name: 'Mossling', source: 'FenBook' }],
      subrace: [{ ...of, name: 'Fen' }],
    };
    const failed = (key: { prop: string; name: string; raceName: string }) => {
      const owner = partOwner(key);
      const { byRow } = rowNotes({
        brew,
        foundryFailed: [
          {
            name: key.name,
            reason: 'no',
            prop: key.prop,
            ...(owner && { owner }),
          },
        ],
      });
      return [...byRow.keys()];
    };
    expect(
      failed({
        prop: 'raceFeature',
        name: 'Bog Sting',
        raceName: 'Mossling (Fen)',
      }),
    ).toEqual([rowKey('subrace', 'Fen')]);
    expect(failed({ ...of, prop: 'subrace', name: 'Fen' })).toEqual([
      rowKey('subrace', 'Fen'),
    ]);
  });
});
