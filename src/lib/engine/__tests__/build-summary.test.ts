/**
 * The Conversion summary's groups (engine/build/summary.ts): every note
 * under the type it is about, General first for the rest, and a book with
 * its text as one group.
 */
import { describe, it, expect } from 'vitest';
import {
  failedNote,
  looseNote,
  madeAnyway,
  needsLook,
  noteKey,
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
      ['monster', 'Monsters', ['monster'], []],
      ['item', 'Items', ['item'], ['Two items not read.']],
    ]);
  });

  it("says what a record lacked, not the schema check's words", () => {
    const reason = `the converter's monster failed the schema check: /monster/0: Missing required property "size".; /monster/0: Missing required property "type".`;
    expect(failedNote({ section: 's1', reason }, {}, {}).text).toBe("This didn't make it into the file: it has no size and no type");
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
      about: 'Bestiary: Mire Hulk',
      text: "This didn't make it into the file: no type",
      tone: 'issue',
      prop: 'monster',
    });
    expect(
      failedNote({ section: 's002', reason: 'no reply' }, types, headings),
    ).toEqual({
      about: 'Credits',
      text: "This didn't make it into the file: no reply",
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

describe('notes a creator can act on', () => {
  const settledKey = (prop: string, name: string, text: string) => noteKey(prop, name, text);

  it("flags a name that isn't the book's: a label, a name written twice, a placeholder, one record twice", () => {
    const names = ['SPELL CorpselightCorpselight', 'SPELL Corpselight', 'SPELL Give LifeGive Life SVACSVAC', 'Unnamed Spell (Coin Cloud)', 'Pilfer'];
    const { byRow } = rowNotes({ brew: { spell: names.map((name) => ({ name })) } });
    const of = (name: string) => byRow.get(rowKey('spell', name))?.map((n) => n.text).join(' ') ?? '';
    expect(of(names[0])).toMatch(/“SPELL”.*label/);
    expect(of(names[0])).toMatch(/written twice/);
    expect(of(names[0])).toContain('“SPELL Corpselight”');
    expect(of(names[2])).toMatch(/written twice/);
    expect(of(names[3])).toMatch(/made up/);
    expect(of('Pilfer')).toBe('');
  });

  it('leaves ordinary names alone', () => {
    const names = ['EMP Grenade (Tier 1)', 'EMP Grenade (Tier 2)', 'EMP Grenade (Tier 3)', 'SPELL', 'Fire Bolt', 'Fire Bolts', 'Lom Lom Dagger', 'Cha-Cha-Challenge', 'Research, Research, Research'];
    const { byRow } = rowNotes({ brew: { item: names.map((name) => ({ name })) } });
    expect([...byRow.keys()]).toEqual([]);
  });

  it('puts a note whose name ran on past the record on that record, and drops what a check says better', () => {
    const brew = { monster: [{ name: 'Runic Construct', type: 'construct', speed: 30, str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 }] };
    const { byRow, loose } = rowNotes({
      brew,
      recordNotes: [{ prop: 'monster', name: 'RUNIC CONSTRUCT CR', text: '- Medium or larger construct: missing cr', tone: 'issue' }],
      failed: [{ section: 's1', name: 'RUNIC CONSTRUCT CR: - Medium or larger construct', reason: 'the converter failed the schema check' }],
    });
    expect(loose).toEqual([]);
    const notes = byRow.get(rowKey('monster', 'Runic Construct'))!;
    expect(notes.map((n) => [n.tone, n.text])).toEqual([
      ['issue', expect.stringContaining('no challenge rating')],
      ['issue', expect.stringContaining('RUNIC CONSTRUCT CR: - Medium or larger construct')],
    ]);
  });

  it('keeps a failure whose first word alone is a record: Fire is not Fire Elemental', () => {
    const brew = { monster: [{ name: 'Fire' }, { name: 'Runic Construct' }] };
    expect(madeAnyway(brew, { section: 's1', name: 'Fire Elemental', reason: 'no type' })).toBeNull();
    expect(madeAnyway(brew, { section: 's1', name: 'RUNIC CONSTRUCT CR: -', reason: 'no type' })).toEqual({ prop: 'monster', name: 'Runic Construct' });
  });

  it('drops a left-out passage once the book has it', () => {
    const note =
      '784 words on page 1 are in no chapter and left out of the book text ("Introduction I n 2016 I was trying to …"): check the chapters (the PDF\'s bookmarks, or sections.chapterLevel)';
    const bookData = [{ id: 'B', data: [{ type: 'section', name: 'Introduction', entries: ['In 2016 I was trying to {@b brew} a rod.'] }] }];
    expect(rowNotes({ brew: { bookData }, converterNotes: [note] }).loose).toEqual([]);
    const [left] = rowNotes({ brew: { bookData: [] }, converterNotes: [note] }).loose;
    expect(left).toMatchObject({ prop: 'book', tone: 'issue' });
    expect(left.about).toBe('Page 1');
    expect(left.text).toMatch(/784 words/);
    expect(left.text).not.toMatch(/chapterLevel/);
  });

  it("says a converter's log line in words, under its own type, once", () => {
    const special = { type: 'special' };
    const { loose } = rowNotes({
      brew: { spell: [{ name: 'Frog Song', duration: [special] }, { name: 'Pilfer', duration: [{ type: 'instant' }] }] },
      converterNotes: [
        'duration "Concentration, 1 hour"',
        'duration "Concentration, 1 hour"',
        // No spell's range is "Special", so this one was settled since.
        'range "120 ft."',
        'roll table Item Cost Weight (d4, p103): no place found',
      ],
    });
    expect(loose.map((n) => n.prop)).toEqual(['spell', 'table']);
    expect(loose[0].about).toBe("A spell's duration");
    expect(loose[0].text).toMatch(/“Concentration, 1 hour”/);
    expect(loose[0].text).toMatch(/one of these: Frog Song\.$/);
    expect(loose[1].about).toBe('Item Cost Weight (d4, page 103)');
  });

  it('calls a spell by its name of now, once its broken one has been put right', () => {
    const note = "the spell after SPELL Ivaldi's Anvil NB has no heading, so it is left as book text";
    const about = (name: string) => rowNotes({ brew: { spell: [{ name }] }, converterNotes: [note] }).loose[0].about;
    expect(about("Ivaldi's Anvil")).toBe("The spell after “Ivaldi's Anvil”");
    expect(about('Pilfer')).toBe("The spell after “SPELL Ivaldi's Anvil NB”");
  });

  it('a settled note stays listed but no longer needs a look', () => {
    const brew = { monster: [{ name: 'Minion', type: 'plant', speed: 30, str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 }] };
    const note = rowNotes({ brew }).byRow.get(rowKey('monster', 'Minion'))!;
    expect(needsLook(note)).toBe(true);
    const settled = rowNotes({ brew, settled: [settledKey('monster', 'Minion', note[0].text)] }).byRow.get(rowKey('monster', 'Minion'))!;
    expect(settled).toEqual([{ ...note[0], settled: true }]);
    expect(needsLook(settled)).toBe(false);
  });
});
