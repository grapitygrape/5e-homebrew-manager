import { describe, it, expect } from 'vitest';
import { viewActivity } from '../foundry/activity-view.ts';

describe('viewActivity', () => {
  it('reads an empty count as one, and a melee range from its reach', () => {
    const { lines } = viewActivity(
      {
        type: 'attack',
        activation: { type: 'action', value: null },
        range: { value: null, long: null, reach: 5, units: 'ft' },
      },
      [],
    );
    expect(lines).toContain('Activation: 1 action');
    expect(lines).toContain('Range: 5 ft');
  });

  it("tells the item's own uses from another item's", () => {
    const { lines } = viewActivity(
      {
        type: 'utility',
        consumption: { targets: [{ type: 'itemUses', target: '', value: '1' }, { type: 'itemUses', target: 'abc', value: '2' }] },
      },
      [],
    );
    expect(lines).toContain("Consumes: 1 of the item's uses, 2 of another item's uses (abc)");
  });

  it('names a cast spell, from Foundry or from a tag', () => {
    const uuid = 'Compendium.dnd5e.spells.Item.oIzA2MEHwxhtQneU';
    expect(viewActivity({ type: 'cast', spell: { uuid } }, [], { [uuid]: 'Minor Illusion' }).lines).toContain(
      'Casts: Minor Illusion',
    );
    expect(viewActivity({ type: 'cast', spell: { uuid: '@spell[Fire Bolt|XPHB]' } }).lines).toContain(
      'Casts: Fire Bolt (XPHB)',
    );
  });
});
