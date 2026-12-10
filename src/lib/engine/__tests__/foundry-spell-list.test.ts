/**
 * Spell list pages (dnd5e `spells` journal pages): reading one as documents,
 * and what a send makes of its linked and unlinked spells.
 */
import { describe, it, expect } from 'vitest';
import {
  applySpellPlan,
  spellPageRaw,
  unlinkedSpell,
} from '../../../../foundry-homebrew-bridge/scripts/lib/spell-list.js';

describe('spellPageRaw', () => {
  it('reads linked spells by uuid and unlinked ones by their id', () => {
    const raw = spellPageRaw(
      [{ uuid: 'Compendium.x.spells.Item.fb', name: 'Fireball', system: { level: 3, source: { book: 'XPHB' } } }],
      [{ _id: 'u1', name: 'Frost Fingers', system: { level: 1, school: 'evo' }, source: { book: 'HB' } }],
    );
    expect(raw.map((d) => [d.id, d.name, d.type])).toEqual([
      ['Compendium.x.spells.Item.fb', 'Fireball', 'spell'],
      ['u1', 'Frost Fingers', 'spell'],
    ]);
    expect(raw[1].system.source).toEqual({ book: 'HB' });
  });
});

describe('unlinkedSpell', () => {
  it("turns a 5etools spell into dnd5e's unlinked shape", () => {
    expect(unlinkedSpell({ name: 'Frost Fingers', source: 'HB', level: 1, school: 'V' })).toEqual({
      name: 'Frost Fingers',
      system: { level: 1, school: 'evo' },
      source: { book: 'HB' },
    });
  });
});

describe('applySpellPlan', () => {
  it('drops removals and adds links or unlinked spells', () => {
    const out = applySpellPlan(
      { spells: ['A', 'B'], unlinkedSpells: [{ _id: 'u1', name: 'Old' }] },
      ['B', 'u1'],
      ['C', { name: 'New', system: { level: 0, school: '' }, source: { book: 'HB' } }],
    );
    expect(out).toEqual({
      spells: ['A', 'C'],
      unlinkedSpells: [{ name: 'New', system: { level: 0, school: '' }, source: { book: 'HB' } }],
    });
  });
});
