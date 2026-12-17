/**
 * Book text blocks and entries (engine/convert/book.ts, C5a of the port
 * plan): `conv`, and a labelled location box kept as an ordinary paragraph
 * (decision 50: book.py's `kingdom_box` and `recipe_entries` aren't ported).
 * The text is made up or SRD; the real-book comparison with the Python toolkit is
 * scripts/convert-parity.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  buildChapter,
  conv,
  tokenize,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [['Ogre', 'MM']],
  spells: [['Fireball', 'PHB']],
  items: [],
  conditions: [],
};
const tagger = () => new Tagger({ refs: REFS });

describe('conv', () => {
  it('cleans inline markup before tagging', () => {
    expect(
      conv('A <sup>1</sup>[map](https://example.com) ![x](a.png)', tagger()),
    ).toBe('A 1{@link map|https://example.com}');
  });
});

describe('a labelled box paragraph (decision 50)', () => {
  it('stays an ordinary paragraph', () => {
    const L = [
      '## Ogre Den',
      '',
      'An ogre lives here.',
      '',
      'Region: The hills. Terrain: Hills, a cave.',
    ];
    const sec = buildChapter('Lairs', tokenize(L, 0, L.length), {
      tagger: tagger(),
      source: 'X',
    });
    expect(sec.entries).toEqual([
      {
        type: 'entries',
        name: 'Ogre Den',
        entries: [
          'An ogre lives here.',
          'Region: The hills. Terrain: Hills, a cave.',
        ],
      },
    ]);
  });
});
