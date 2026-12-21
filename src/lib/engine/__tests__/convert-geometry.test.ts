/**
 * Ability scores read off the PDF page (engine/convert/geometry.ts), which
 * checks the markdown's. The pages are made up, in the shapes two test books
 * print: a modifier split into pieces, and two summons on one page.
 */
import { describe, it, expect } from 'vitest';
import { abilityScores, convertBook, type RefNames } from '../convert/index.ts';
import type { PdfWord } from '../markdown/index.ts';

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };
const ABIL = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

const word = (text: string, x0: number, y0: number): PdfWord => ({
  text,
  x0,
  x1: x0 + text.length * 4.5,
  y0,
  y1: y0 + 9,
  size: 9,
});

/** A 2014 stat block's hit points and ability table, from (x, y). */
function block(hp: string, scores: number[], x: number, y: number): PdfWord[] {
  return [
    word('Hit', x, y),
    word('Points', x + 16, y),
    word(hp, x + 46, y),
    ...ABIL.map((a, i) => word(a, x + 2 + i * 33, y + 20)),
    ...scores.flatMap((s, i) => {
      const at = x + i * 33;
      const mod = Math.floor((s - 10) / 2);
      // the modifier in three pieces, as a book that sets its sign bold gives them
      return [
        word(String(s), at, y + 31),
        word(mod < 0 ? '(−' : '(+', at + 12, y + 31),
        word(String(Math.abs(mod)), at + 21, y + 31),
        word(')', at + 26, y + 31),
      ];
    }),
  ];
}

describe('abilityScores', () => {
  it('reads each score, not a digit of its modifier set apart in the brackets', () => {
    const words = block('127', [16, 14, 16, 15, 16, 19], 330, 180);
    expect(abilityScores(() => words, [[0, 1, '127']]).get(0)).toEqual([
      16, 14, 16, 15, 16, 19,
    ]);
  });
});

describe('convertBook: scores from the page', () => {
  it("checks a summon's scores against its own block on a page it shares with another", () => {
    // Both hit points are formulas with no average, so the HP number is the formula's first.
    const page = [
      ...block('25', [16, 12, 15, 16, 8, 6], 40, 100),
      ...block('5', [12, 6, 12, 1, 1, 1], 40, 300),
    ];
    const spirit = (name: string, hp: string, table: string) => [
      `## ${name}`,
      '',
      '*Small ooze, unaligned*',
      '',
      '**Armor Class** 6 + the level of the spell (natural armor)',
      '',
      `**Hit Points** ${hp} for each spell level above 1st`,
      '',
      '**Speed** 10 ft.',
      '',
      `**STR DEX CON INT WIS CHA** ${table}`,
      '',
      '**Challenge** — **Proficiency Bonus** equals your bonus',
      '',
    ];
    const r = convertBook({
      markdown: [
        '# Spirits',
        '',
        ...spirit('Horror Spirit', '25 + 5', '16 (+3) 12 (+1) 15 (+2) 16 (+3) 8 (−1) 6 (−2)'),
        ...spirit('Ooze Spirit', '5 + 10', '12 (+1) 6 (−2) 12 (+1) 1 (−5) 1 (−5) 1 (−5)'),
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      pageWords: (p) => (p === 1 ? page : undefined),
      pdfPageCount: 1,
      sections: {},
    });
    expect(r.monster.map((m) => m.str)).toEqual([16, 12]);
    expect(r.report.needs.filter((n) => /ability scores/.test(n))).toEqual([]);
  });
});
