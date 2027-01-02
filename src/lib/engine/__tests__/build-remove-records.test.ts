/**
 * Renaming and removing records from the Conversion summary
 * (engine/build/remove-records.ts): the old record goes, what pointed at it
 * follows, and the rest of the file's text is as it was.
 */
import { describe, expect, it } from 'vitest';
import { moveRecords, oldCopies, removeRecords, rowKey, rowNotes } from '#lib/engine/build/index.ts';
import { parseModelReply } from '#lib/engine/audit/brew-merge.ts';

const S = 'Fen';
const TEXT = ['A faint radiance lights the corpse of a creature you can see.'];
const brew = () => ({
  _meta: { sources: [{ json: S }] },
  spell: [
    { name: 'SPELL CorpselightCorpselight', source: S, entries: ['Garbled.'] },
    { name: 'Corpselight', source: S, entries: TEXT },
    { name: 'Unnamed Spell (Glow)', source: S, entries: TEXT },
    { name: 'Streak of Luck', source: S, entries: ['You get {@spell SPELL CorpselightCorpselight|Fen|the light} and {@spell Unnamed Spell (Glow)|PHB}.'] },
  ],
  spellFluff: [{ name: 'SPELL CorpselightCorpselight', source: S, entries: ['Old bones.'] }],
  subclass: [{ name: 'Grave', source: S, additionalSpells: [{ known: { 1: ['spell corpselightcorpselight|fen#c'] } }] }],
  bookData: [{ id: S, source: S, data: [{ type: 'section', name: 'Spells', entries: ['SPELL CorpselightCorpselight is a spell.', { type: 'statblock', tag: 'spell', name: 'SPELL CorpselightCorpselight', source: S }] }] }],
});
const raw = (b: object = brew()) => JSON.stringify(b, null, '\t').replaceAll('\n', '\r\n');
type Brew = ReturnType<typeof brew>;

describe('removing records', () => {
  it('takes the record out and points its links, embeds and story text at the one that stays', () => {
    const before = raw();
    const out = removeRecords(before, [{ prop: 'spell', index: 0, name: 'SPELL CorpselightCorpselight', to: 'Corpselight' }]);
    const b = JSON.parse(out.text) as Brew;
    expect(b.spell.map((s) => s.name)).toEqual(['Corpselight', 'Unnamed Spell (Glow)', 'Streak of Luck']);
    // Another source's spell of the same name isn't ours.
    expect(b.spell[2].entries[0]).toBe('You get {@spell Corpselight|Fen|the light} and {@spell Unnamed Spell (Glow)|PHB}.');
    expect(b.subclass[0].additionalSpells[0].known[1]).toEqual(['Corpselight|fen#c']);
    expect(b.bookData[0].data[0].entries).toEqual(['SPELL CorpselightCorpselight is a spell.', { type: 'statblock', tag: 'spell', name: 'Corpselight', source: S }]);
    expect(b.spellFluff).toEqual([{ name: 'Corpselight', source: S, entries: ['Old bones.'] }]);
    expect(out.warnings).toEqual([]);
    // Written as the file was: nothing but those places changed.
    expect(out.text).toBe(raw(b));
  });

  it.each([
    ['the last', [3]],
    ['a run at the end', [2, 3]],
    ['two apart', [0, 2]],
    ['all of them', [0, 1, 2, 3]],
  ])('leaves sound JSON, laid out as it was, without %s', (_which, gone) => {
    const b = brew();
    const out = removeRecords(raw(), gone.map((index) => ({ prop: 'spell', index, name: b.spell[index].name })));
    const left = JSON.parse(out.text) as Partial<Brew>;
    expect(left.spell?.map((s) => s.name)).toEqual(gone.length === 4 ? undefined : b.spell.filter((_, i) => !gone.includes(i)).map((s) => s.name));
    expect(out.text).toBe(raw(left));
  });

  it('says when the book still shows a record with nothing in its place, and leaves one that moved', () => {
    const out = removeRecords(raw(), [
      { prop: 'spell', index: 0, name: 'SPELL CorpselightCorpselight' },
      { prop: 'spell', index: 1, name: 'Another' },
    ]);
    expect(out.removed.map((r) => r.index)).toEqual([0]);
    expect(out.warnings).toEqual([expect.stringMatching(/“Another” was not removed/), expect.stringMatching(/still shows “SPELL CorpselightCorpselight”/)]);
  });
});

describe("a reply's renames", () => {
  const moves = (v: object) => parseModelReply('```json\n' + JSON.stringify(v) + '\n```');

  it('renames in place when only the name changes', () => {
    const out = moveRecords(raw(), brew(), new Set(), moves({ _renamed: { spell: { 'SPELL CorpselightCorpselight': 'Grave Light' } } }));
    const b = JSON.parse(out.text) as Brew;
    expect(b.spell[0]).toEqual({ name: 'Grave Light', source: S, entries: ['Garbled.'] });
    expect(b.bookData[0].data[0].entries[1]).toMatchObject({ name: 'Grave Light' });
    expect(b.spellFluff[0].name).toBe('Grave Light');
    expect(out.renamed).toEqual(['spell:Grave Light']);
    expect(out.text).toBe(raw(b));
  });

  it('takes the old one out when the new one was sent, and a copy when told what it copies', () => {
    const merged = brew();
    merged.spell.push({ name: 'Glow', source: S, entries: TEXT });
    const out = moveRecords(raw(merged), brew(), new Set(['spell\0glow']), moves({ _renamed: { spell: { 'Unnamed Spell (Glow)': 'Glow' } }, _removed: { spell: { 'SPELL CorpselightCorpselight': 'Corpselight' } } }));
    expect((JSON.parse(out.text) as Brew).spell.map((s) => s.name)).toEqual(['Corpselight', 'Streak of Luck', 'Glow']);
    expect(out.warnings).toEqual([]);
  });

  it('refuses a rename that would lose another record, and a name the file does not have', () => {
    const out = moveRecords(raw(), brew(), new Set(), moves({ _renamed: { spell: { 'Unnamed Spell (Glow)': 'Corpselight', Nope: 'Yes' } } }));
    expect(out.text).toBe(raw());
    expect(out.warnings).toHaveLength(2);
  });
});

describe('old copies', () => {
  it('pairs a broken name with the record of the same text, or of the name it comes to', () => {
    expect(oldCopies(brew()).map((c) => [c.name, c.to])).toEqual([
      ['SPELL CorpselightCorpselight', 'Corpselight'],
      ['Unnamed Spell (Glow)', 'Corpselight'],
    ]);
    const { byRow } = rowNotes({ brew: brew() });
    expect(byRow.get(rowKey('spell', 'Unnamed Spell (Glow)'))?.map((n) => n.text)).toEqual(['an old copy: remove this one and keep “Corpselight”']);
  });

  it('is never a guess: two it could be, short text, or two sound names are none', () => {
    const r = (name: string, entries: string[]) => ({ name, source: S, entries });
    expect(oldCopies({ item: [r('Unnamed Item', TEXT), r('Lamp', TEXT), r('Lantern', TEXT)] })).toEqual([]);
    expect(oldCopies({ item: [r('Unnamed Item', ['A rod.']), r('Rod', ['A rod.'])] })).toEqual([]);
    expect(oldCopies({ item: [r('Lamp', TEXT), r('Lantern', TEXT)] })).toEqual([]);
  });

  it('drops the credit after a name only to find the record it is', () => {
    const r = (name: string) => ({ name, source: S, entries: [name] });
    expect(oldCopies({ spell: [r('SPELL DoohickeyDoohickey NBNB'), r('Doohickey')] }).map((c) => c.to)).toEqual(['Doohickey']);
  });
});
