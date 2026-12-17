/**
 * What the source says it has (engine/convert/expected.ts, roadmap SAFE-3):
 * a spell the config names no section for is read where its Casting Time
 * line is, and a stat block the reader can't read is a need with its page.
 */
import { describe, it, expect } from 'vitest';
import { convertBook, type RefNames } from '../convert/index.ts';

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };
const page = (n: number) => `<span id="page-${n - 1}-0"></span>`;

describe('convertBook: records the book has', () => {
  const r = convertBook({
    markdown: [
      `${page(1)}# Chapter 1: The Mill`,
      '',
      'The mill grinds bones.',
      '',
      `${page(2)}## Giant Noggin`,
      '',
      '*Large fiend (demon), lawful evil*',
      '',
      '**Hit Points** 69 (8d10 + 24)',
      '',
      `${page(3)}# Appendix: Spells`,
      '',
      '## Ember Lash',
      '',
      '*1st-level evocation*',
      '',
      '**Casting Time:** 1 action',
      '',
      '**Range:** 30 feet',
      '',
      '**Components:** V, S',
      '',
      '**Duration:** Instantaneous',
      '',
      'A whip of fire strikes a creature you can see.',
    ].join('\n'),
    refs: REFS,
    source: 'TestBook',
    sections: {},
  });

  it('reads a spell where its Casting Time line is when the config names no spells section', () => {
    expect(r.spell.map((s) => s.name)).toEqual(['Ember Lash']);
  });

  it('says where a stat block that was not read is', () => {
    expect(r.report.needs.filter((n) => /not read/.test(n))).toEqual([
      "1 creature not read: the 'Hit Points' line on page 2 is in no creature, so it stays plain book text",
    ]);
  });
});
