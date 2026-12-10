/**
 * Reading a Foundry document back for Import from Foundry: what counts as a
 * list entry, and where a list can be pulled from. Imports the bridge's own
 * lib, like foundry-list-send.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { readableDocs } from '../../../../foundry-homebrew-bridge/scripts/lib/list-read.js';
import { buildListTargets } from '../../../../foundry-homebrew-bridge/scripts/lib/list-send.js';

const doc = (name: string, type: string) => ({
  id: name,
  name,
  source: 'XPHB',
  page: null,
  hash: null,
  type,
  quantity: 1,
  price: null,
  level: null,
});

describe('readableDocs', () => {
  const sheet = [doc('Rope', 'loot'), doc('Fireball', 'spell'), doc('Rage', 'feat'), doc('Fighter', 'class')];

  it('keeps what a list can hold and leaves out features and classes', () => {
    expect(readableDocs(sheet).map((d) => d.name)).toEqual(['Rope', 'Fireball']);
  });

  it('narrows to a kind when asked', () => {
    expect(readableDocs(sheet, 'spells').map((d) => d.name)).toEqual(['Fireball']);
  });
});

describe('buildListTargets with no kind', () => {
  it('offers every source, and a locked compendium can still be read', () => {
    const sources = buildListTargets(
      [
        { uuid: 'Actor.a', name: 'Aria', kind: 'character', docType: 'Actor', folder: '', locked: false },
        { uuid: 'world.monsters', name: 'Monsters', kind: 'pack', docType: 'Actor', folder: '', locked: true },
      ],
      null,
    );
    expect(sources.map((s) => [s.name, s.blocked])).toEqual([
      ['Aria', false],
      ['Monsters', false],
    ]);
  });
});
