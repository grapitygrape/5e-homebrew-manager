/**
 * Completing a stat block entry a break cut off, from the PDF text
 * (engine/convert/repair.ts `completeFromPdf`). The creature is made up.
 *
 * pdf.js reads a section heading set in small capitals with odd letter cases
 * ("Bonus acTions"), and its text has no blank line before the heading, so a
 * spell list that ends without a full stop ran on into the heading and the
 * next entry's name. Those headings must stop the completion as the printed
 * "Bonus Actions" does.
 */
import { describe, it, expect } from 'vitest';
import { Tagger, completeFromPdf, type RefNames } from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [],
  spells: [
    ['Fog Cloud', 'PHB'],
    ['Light', 'PHB'],
  ],
  items: [],
  conditions: [],
};

const tagger = () => new Tagger({ refs: REFS });

const LIST =
  'The warden casts one of the following spells, using Wisdom as the spellcasting ability (spell save DC 12): 1/Day Each: Fog Cloud, Light';

function warden(entry: string) {
  return {
    name: 'Lamp Warden',
    action: [{ name: 'Spellcasting', entries: [entry] }],
    bonus: [{ name: 'Lamp Step', entries: ['The warden moves 10 feet.'] }],
  };
}

describe('completeFromPdf', () => {
  it('stops at a section heading pdf.js read in odd letter cases', () => {
    for (const heading of ['Bonus acTions', 'rEacTions', 'TraiTs']) {
      const pdf = `${LIST}\n${heading}\nLamp Step. The warden moves 10 feet.\n`;
      const m = warden(LIST);
      const log = completeFromPdf([m as never], pdf, tagger());
      expect(m.action[0].entries[0]).toBe(LIST);
      expect(log.join('\n')).toMatch(/runs on into the next section/);
    }
  });

  it('stops at the printed heading', () => {
    const pdf = `${LIST}\nBonus Actions\nLamp Step. The warden moves 10 feet.\n`;
    const m = warden(LIST);
    completeFromPdf([m as never], pdf, tagger());
    expect(m.action[0].entries[0]).toBe(LIST);
  });

  it('still completes a sentence that mentions actions in prose', () => {
    const cut =
      'The warden flares its lamp. Each creature within 10 feet of it';
    const pdf = `${cut} can't take reactions until the start of its next turn.\nLamp Step. The warden moves 10 feet.\n`;
    const m = warden(cut);
    completeFromPdf([m as never], pdf, tagger());
    expect(m.action[0].entries[0]).toBe(
      `${cut} can't take reactions until the start of its next turn.`,
    );
  });
});
