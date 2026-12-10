/**
 * Import from Foundry: documents the bridge read become list entries.
 */
import { describe, it, expect } from 'vitest';
import { dropCatalogCosts, entriesFromFoundry } from '../list-import.ts';
import type { ListReadDoc } from '../foundry/types.ts';
import type { ShopRow } from '../item-list.ts';

const doc = (name: string, over: Partial<ListReadDoc> = {}): ListReadDoc => ({
  id: name,
  name,
  source: 'XPHB',
  page: null,
  hash: null,
  type: 'loot',
  quantity: 1,
  price: null,
  level: null,
  ...over,
});

describe('entriesFromFoundry', () => {
  it("uses Plutonium's hash, else one made from the name and the 5etools source", () => {
    const { entries } = entriesFromFoundry([
      doc('Rope', { hash: 'rope_xphb', page: 'items.html', quantity: 3 }),
      doc('Torch', { source: 'PHB 2024' }),
    ]);
    expect(entries).toMatchObject([
      { h: 'rope_xphb', c: 3 },
      { h: 'torch_xphb', c: 1 },
    ]);
    // Lists leave an item's page out; a spells list would read items.html as a spell.
    expect(entries[0]).not.toHaveProperty('page');
  });

  it('suggests the kind from what came back', () => {
    expect(entriesFromFoundry([doc('Fireball', { type: 'spell' })]).kind).toBe('spells');
    expect(entriesFromFoundry([doc('Goblin', { type: 'npc' })]).kind).toBe('creatures');
    expect(entriesFromFoundry([doc('Rope'), doc('Fireball', { type: 'spell' })]).kind).toBe('items');
  });

  it('gives spells and creatures their page', () => {
    const { entries } = entriesFromFoundry([doc('Fireball', { type: 'spell' }), doc('Goblin', { type: 'npc' })]);
    expect(entries).toMatchObject([{ page: 'spells.html' }, { page: 'bestiary.html' }]);
  });
});

describe('dropCatalogCosts', () => {
  it('keeps a Foundry price only where it differs from the catalog', () => {
    const items = [
      { h: 'rope_xphb', c: 1, cost: 1 },
      { h: 'torch_xphb', c: 1, cost: 5 },
    ];
    const rows = [
      { hash: 'rope_xphb', baseValueCp: 100 },
      { hash: 'torch_xphb', baseValueCp: 1 },
    ] as ShopRow[];
    expect(dropCatalogCosts(items, rows)).toEqual([
      { h: 'rope_xphb', c: 1 },
      { h: 'torch_xphb', c: 1, cost: 5 },
    ]);
  });
});
