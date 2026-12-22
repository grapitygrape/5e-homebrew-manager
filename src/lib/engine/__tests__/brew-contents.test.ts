import { describe, expect, it } from 'vitest';
import { changedTypes, contentsLine, otherContents } from '../brew-contents.ts';

describe('contentsLine', () => {
  it('puts classes first, then the largest count', () => {
    expect(contentsLine({ optionalfeature: 44, class: 1, subclass: 6 })).toBe(
      '1 class · 44 optional features · 6 subclasses',
    );
  });

  it('counts related types together', () => {
    expect(contentsLine({ item: 89, baseitem: 13, magicvariant: 8, race: 1 })).toBe(
      '110 items · 1 race',
    );
  });

  it('stops at six types and leaves the rest and supporting data to the details', () => {
    const counts = {
      monster: 8, spell: 7, item: 6, feat: 5, race: 4, table: 3, deck: 2, language: 1,
      monsterFluff: 8, foundryItem: 3, bookData: 1, subclassFeature: 9,
    };
    expect(contentsLine(counts)).toBe(
      '8 creatures · 7 spells · 6 items · 5 feats · 4 races · 3 tables · +2 more',
    );
    expect(otherContents(counts).map((c) => c.label)).toEqual([
      'decks', 'language', 'creature lore', 'Foundry item data', 'book text', 'subclass features',
    ]);
  });

  it('is empty for a file with only supporting data', () => {
    expect(contentsLine({ monsterFluff: 3 })).toBe('');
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
