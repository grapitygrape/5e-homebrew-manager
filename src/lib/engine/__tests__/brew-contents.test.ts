import { describe, expect, it } from 'vitest';
import { changedTypes, brewContents } from '../brew-contents.ts';

describe('brewContents', () => {
  const words = (counts: Record<string, number>) =>
    brewContents(counts).map((c) => `${c.count} ${c.label}`);

  it('puts classes first, then the largest count', () => {
    expect(words({ optionalfeature: 44, class: 1, subclass: 6 })).toEqual([
      '1 class', '44 optional features', '6 subclasses',
    ]);
  });

  it('counts related types together', () => {
    expect(words({ item: 89, baseitem: 13, magicvariant: 8, race: 1 })).toEqual([
      '110 items', '1 race',
    ]);
  });

  it('lists every main type, then the supporting data', () => {
    const counts = {
      monsterFluff: 8, foundryItem: 3, bookData: 1, subclassFeature: 9,
      monster: 8, spell: 7, item: 6, feat: 5, race: 4, table: 3, deck: 2, language: 1,
    };
    expect(words(counts)).toEqual([
      '8 creatures', '7 spells', '6 items', '5 feats', '4 races', '3 tables', '2 decks',
      '1 language', '8 creature lore', '3 Foundry item data', '1 book text', '9 subclass features',
    ]);
  });
});

describe('changedTypes', () => {
  it('names what differs, whatever order the keys are in', () => {
    const local = {
      _meta: { a: 1 },
      feat: [{ name: 'A', source: 'X' }],
      spell: [{ name: 'B', level: 2 }],
      monsterFluff: [{}],
    };
    const repo = {
      _meta: { a: 1 },
      feat: [{ source: 'X', name: 'A' }],
      spell: [{ name: 'B', level: 1 }],
    };
    expect(changedTypes(local, repo)).toEqual(['spells', 'creature lore']);
  });
});
