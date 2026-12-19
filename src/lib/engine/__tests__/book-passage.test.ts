/**
 * A passage marked in the book view: finding the section it's in, and putting
 * the agent's answer back in its place without touching the rest of the file.
 */
import { describe, it, expect } from 'vitest';
import { findPassage, spliceSection } from '#lib/engine/build/book-passage.ts';
import { valueSpanAt } from '#lib/engine/audit/homebrew-parse.ts';

const oath = (name: string, spells: string) => ({
  type: 'entries',
  name,
  entries: [
    `The ${name} is sworn by few.`,
    { type: 'entries', name: 'Spells', entries: [spells] },
  ],
});

const BREW = {
  _meta: { sources: [{ json: 'TestBook' }] },
  bookData: [
    {
      id: 'TestBook',
      source: 'TestBook',
      data: [
        {
          type: 'section',
          name: 'Oaths',
          entries: [
            oath('Oath of Embers', '{@spell cure wounds}, {@spell bless}'),
            oath('Oath of Ash', '{@spell burning hands}, {@spell bless}'),
          ],
        },
      ],
    },
  ],
};

const EMBERS_SPELLS = ['bookData', 0, 'data', 0, 'entries', 0, 'entries', 1];
const ASH_SPELLS = ['bookData', 0, 'data', 0, 'entries', 1, 'entries', 1];

describe('finding a marked passage', () => {
  it('reads tags as their display text and picks the innermost section', () => {
    const at = findPassage(BREW, {
      headings: ['Oaths', 'Oath of Embers', 'Spells'],
      quote: 'cure wounds, bless',
    });
    expect(at?.path).toEqual(EMBERS_SPELLS);
    expect(at?.name).toBe('Spells');
    expect(at?.headings).toEqual(['Oaths', 'Oath of Embers', 'Spells']);
  });

  it('tells same-named sections apart by the heading path', () => {
    expect(
      findPassage(BREW, {
        headings: ['Oaths', 'Oath of Ash', 'Spells'],
        quote: 'bless',
      })?.path,
    ).toEqual(ASH_SPELLS);
  });

  it('finds text the selection ran together across table cells', () => {
    const contents = {
      bookData: [
        {
          id: 'TestBook',
          data: [
            {
              type: 'section',
              name: 'Credits',
              entries: [
                {
                  type: 'table',
                  colLabels: ['Spells', '179'],
                  rows: [['Omitted Spells . . . .', '179']],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(
      findPassage(contents, {
        headings: ['Credits'],
        quote: 'Spells179Omitted Spells . . . .179',
      })?.path,
    ).toEqual(['bookData', 0, 'data', 0]);
  });

  it('is null for text not in the book', () => {
    expect(
      findPassage(BREW, { headings: ['Oaths'], quote: 'a dragon sleeps here' }),
    ).toBeNull();
  });
});

describe('putting a section back', () => {
  const raw = JSON.stringify(BREW, null, '\t').replace(/\n/g, '\r\n');
  const list =
    '```json\n{"type":"entries","name":"Spells","entries":[{"type":"list","items":["{@spell cure wounds}","{@spell bless}"]}]}\n```';

  it('changes only the section, and keeps CRLF and tabs', () => {
    const span = valueSpanAt(raw, EMBERS_SPELLS)!;
    const out = spliceSection(raw, EMBERS_SPELLS, list);
    expect(out.name).toBe('Spells');
    expect(out.warnings).toEqual([]);
    const doc = JSON.parse(out.text);
    expect(doc.bookData[0].data[0].entries[0].entries[1].entries[0]).toEqual({
      type: 'list',
      items: ['{@spell cure wounds}', '{@spell bless}'],
    });
    expect(doc.bookData[0].data[0].entries[1]).toEqual(
      BREW.bookData[0].data[0].entries[1],
    );
    // Byte for byte outside the section.
    expect(out.text.slice(0, span.start)).toBe(raw.slice(0, span.start));
    expect(out.text.endsWith(raw.slice(span.end + 1))).toBe(true);
    expect(out.text).not.toMatch(/[^\r]\n/);
    expect(out.text).not.toMatch(/ {2}"/);
  });

  it("refuses a reply that isn't one object", () => {
    expect(() =>
      spliceSection(raw, EMBERS_SPELLS, '```json\n[{"type":"entries"}]\n```'),
    ).toThrow(/isn't one JSON section/);
    expect(() => spliceSection(raw, EMBERS_SPELLS, 'sorry')).toThrow(
      /isn't one JSON section/,
    );
  });
});
