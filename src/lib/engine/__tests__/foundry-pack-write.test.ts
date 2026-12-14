/**
 * The bridge module's bookkeeping for writing exported documents into a
 * compendium (foundry-homebrew-bridge/scripts/lib/write.js): pack names, and
 * which documents replace, which are new and which are refused.
 */
import { describe, it, expect } from 'vitest';
import {
  compendiumEntries,
  freeName,
  linkedItem,
  packSlug,
  planWrite,
} from '../../../../foundry-homebrew-bridge/scripts/lib/write.js';

describe('pack names', () => {
  it('slugs a label and finds a free name', () => {
    expect(packSlug('My Book (XYZ) spells')).toBe('my-book-my-spells');
    expect(packSlug('')).toBe('export');
    const taken = new Set(['spells', 'spells-2']);
    expect(freeName('spells', (n: string) => taken.has(n))).toBe('spells-3');
  });
});

describe('planWrite', () => {
  const doc = (id: string, name: string, type = 'spell') => ({
    _id: id,
    name,
    type,
  });

  it('replaces documents already there and creates the rest', () => {
    const plan = planWrite(
      new Set(['AAAAAAAAAAAAAAAA']),
      [doc('AAAAAAAAAAAAAAAA', 'Old'), doc('BBBBBBBBBBBBBBBB', 'New')],
      ['spell'],
    );
    expect(plan.replace.map((d: { name: string }) => d.name)).toEqual(['Old']);
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['New']);
    expect(plan.refused).toEqual([]);
  });

  it('refuses documents without an id, repeated ids and types the system lacks', () => {
    const plan = planWrite(
      new Set(),
      [
        { name: 'No id' },
        doc('CCCCCCCCCCCCCCCC', 'One'),
        doc('CCCCCCCCCCCCCCCC', 'Two'),
        doc('DDDDDDDDDDDDDDDD', 'Odd', 'starship'),
      ],
      ['spell'],
    );
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['One']);
    expect(plan.refused.map((r: { name: string }) => r.name)).toEqual([
      'No id',
      'Two',
      'Odd',
    ]);
  });
});

describe('compendiumEntries', () => {
  it("lists the spells, gear and feats in the world's Item compendia, marking a container's copy", () => {
    expect(
      compendiumEntries([
        {
          collection: 'dnd5e.spells24',
          packageType: 'system',
          entries: [
            {
              _id: 'aaaaaaaaaaaaaaaa',
              name: 'Fireball',
              type: 'spell',
              system: { source: { rules: '2024' }, level: 3 },
            },
            { _id: 'bbbbbbbbbbbbbbbb', name: 'Second Wind', type: 'feat' },
            {
              _id: 'eeeeeeeeeeeeeeee',
              name: 'Alert',
              type: 'feat',
              system: { type: { value: 'feat' } },
            },
          ],
        },
        {
          collection: 'world.gear',
          packageType: 'world',
          entries: [
            {
              _id: 'cccccccccccccccc',
              uuid: 'Compendium.world.gear.Item.cccccccccccccccc',
              name: 'Rope',
              type: 'loot',
            },
            {
              _id: 'ffffffffffffffff',
              name: 'Rope',
              type: 'loot',
              system: { container: 'gggggggggggggggg' },
            },
          ],
        },
      ]),
    ).toEqual([
      {
        uuid: 'Compendium.dnd5e.spells24.Item.aaaaaaaaaaaaaaaa',
        name: 'Fireball',
        type: 'spell',
        rules: '2024',
        level: 3,
        packageType: 'system',
      },
      {
        uuid: 'Compendium.dnd5e.spells24.Item.eeeeeeeeeeeeeeee',
        name: 'Alert',
        type: 'feat',
        packageType: 'system',
      },
      {
        uuid: 'Compendium.world.gear.Item.cccccccccccccccc',
        name: 'Rope',
        type: 'loot',
        packageType: 'world',
      },
      {
        uuid: 'Compendium.world.gear.Item.ffffffffffffffff',
        name: 'Rope',
        type: 'loot',
        packageType: 'world',
        contained: true,
      },
    ]);
  });
});

describe('linkedItem', () => {
  const flagged = (keep: string[]) => ({
    _id: 'dddddddddddddddd',
    name: 'Cutlass',
    type: 'weapon',
    system: {
      description: { value: '<p>The stat block.</p>' },
      activities: { a: { type: 'attack' } },
      quantity: 2,
      equipped: true,
      type: { value: 'natural' },
    },
    flags: {
      'foundry-homebrew-bridge': {
        compendiumSource: 'Compendium.x.Item.cutlass',
        keep,
        exporter: 'monster@1',
      },
    },
  });
  const source = {
    _id: 'eeeeeeeeeeeeeeee',
    name: 'Cutlass',
    type: 'weapon',
    folder: 'ffffffffffffffff',
    system: {
      description: { value: '<p>A curved blade.</p>' },
      activities: { b: { type: 'attack' } },
      quantity: 1,
      type: { value: 'martialM' },
      damage: { base: { number: 1, denomination: 6 } },
    },
  };

  it("copies the compendium item, keeping the export's id and what it lists", () => {
    const out = linkedItem(
      flagged(['system.description', 'system.activities']),
      source,
    );
    expect(out._id).toBe('dddddddddddddddd');
    expect(out.folder).toBeUndefined();
    expect(out.system.type).toEqual({ value: 'martialM' });
    expect(out.system.damage.base).toEqual({ number: 1, denomination: 6 });
    expect(out.system.description.value).toBe('<p>The stat block.</p>');
    expect(out.system.activities).toEqual({ a: { type: 'attack' } });
    expect(out.system.quantity).toBe(2);
    expect(out._stats).toEqual({
      compendiumSource: 'Compendium.x.Item.cutlass',
    });
    expect(out.flags['foundry-homebrew-bridge']).toEqual({
      exporter: 'monster@1',
    });
  });

  it("writes the export's own item when the compendium's is gone", () => {
    const out = linkedItem(flagged([]), null);
    expect(out.system.type).toEqual({ value: 'natural' });
    expect(out.flags['foundry-homebrew-bridge']).toEqual({
      exporter: 'monster@1',
    });
  });
});
