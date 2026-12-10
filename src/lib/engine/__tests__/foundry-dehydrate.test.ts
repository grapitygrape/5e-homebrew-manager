/**
 * The bridge's dehydrate rules ship inside the Foundry module; this imports the
 * module's own file, as foundry-doc-facts.test.ts does, so one copy is covered.
 */
import { describe, it, expect } from 'vitest';
import { sparse, activityRefs, dehydrateCopy } from '../../../../foundry-homebrew-bridge/scripts/lib/dehydrate.js';

const BLANKS: Record<string, any> = {
  save: { type: 'save', save: { ability: [] } },
  enchant: { type: 'enchant', effects: [] },
  summon: { type: 'summon', profiles: [] },
  transform: { type: 'transform', profiles: [] },
  cast: { type: 'cast', spell: { uuid: null } },
  forward: { type: 'forward', activity: { id: '' } },
};

function run(activities: any, effects: any[] = [], tags: Record<string, string | null> = {}) {
  return dehydrateCopy({ activities, effects, blanks: BLANKS, tags });
}

describe('sparse', () => {
  it('keeps only what differs', () => {
    const value = { a: 1, b: { c: 2, d: 3 }, e: [1] };
    const blank = { a: 1, b: { c: 2, d: 0 }, e: [1] };
    expect(sparse(value, blank)).toEqual({ b: { d: 3 } });
  });

  it('is undefined when nothing differs, and keeps a changed array whole', () => {
    expect(sparse({ a: { b: 1 } }, { a: { b: 1 } })).toBeUndefined();
    expect(sparse({ e: [1, 2] }, { e: [1] })).toEqual({ e: [1, 2] });
  });
});

describe('dehydrateCopy', () => {
  it('drops inherited blocks and housekeeping', () => {
    const out = run({
      act1: {
        _id: 'act1',
        type: 'save',
        sort: 0,
        flags: {},
        activation: { type: 'action', override: false },
        save: { ability: ['dex'] },
      },
    });
    expect(out.activities).toEqual([{ type: 'save', save: { ability: ['dex'] } }]);
    expect(out.blocked).toEqual([]);
  });

  it('keeps an activation block the activity overrides', () => {
    const out = run([{ _id: 'a', type: 'save', activation: { type: 'bonus', override: true } }]);
    expect(out.activities[0].activation).toEqual({ type: 'bonus', override: true });
  });

  it('links effects and riders by foundryId', () => {
    const out = run(
      [
        { _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1', riders: { activity: ['act2'], effect: [], item: [] } }] },
        { _id: 'act2', type: 'save', save: { ability: ['wis'] } },
      ],
      [{ _id: 'eff1', _stats: { x: 1 }, origin: 'Item.x', sort: 0, type: 'base', name: 'Gift', changes: [], flags: {} }],
    );
    expect(out.activities[0]).toEqual({
      type: 'enchant',
      effects: [{ foundryId: 'eff1', riders: { activity: [{ foundryId: 'act2' }] } }],
    });
    expect(out.activities[1]).toEqual({ type: 'save', foundryId: 'act2', save: { ability: ['wis'] } });
    expect(out.effects).toEqual([{ foundryId: 'eff1', name: 'Gift', changes: [] }]);
    expect(out.effects[0]).not.toHaveProperty('_id');
  });

  it('writes a forward activity as a foundryId link', () => {
    const out = run([
      { _id: 'f1', type: 'forward', activity: { id: 'act2' } },
      { _id: 'act2', type: 'save' },
    ]);
    expect(out.activities[0].activity).toEqual({ foundryId: 'act2' });
    expect(out.activities[1].foundryId).toBe('act2');
    expect(out.activities[0]).not.toHaveProperty('foundryId');
  });

  it('keeps activity order for an id-keyed object', () => {
    const out = run({ b: { type: 'save', name: 'second-key-first' }, a: { type: 'save', name: 'x' } });
    expect(out.activities.map((a: any) => a.name)).toEqual(['second-key-first', 'x']);
  });

  it('leaves out effects no activity applies', () => {
    const out = run(
      [{ _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1' }] }],
      [
        { _id: 'eff1', name: 'Applied' },
        { _id: 'eff9', name: 'Passive', transfer: true },
      ],
    );
    expect(out.effects.map((e: any) => e.foundryId)).toEqual(['eff1']);
  });

  it('converts a summon profile', () => {
    const uuid = 'Compendium.brew.monsters.Actor.x';
    const out = run(
      [{ _id: 's', type: 'summon', name: 'Call Bird', profiles: [{ uuid, count: '1' }] }],
      [],
      { [uuid]: '@creature[Clockwork Bird|MyHomebrew]' },
    );
    expect(out.activities[0].profiles[0].uuid).toBe('@creature[Clockwork Bird|MyHomebrew]');
    expect(out.blocked).toEqual([]);
  });

  it('blocks a world-only reference', () => {
    const uuid = 'Actor.abc123';
    const out = run([{ _id: 's', type: 'summon', name: 'Call Bird', profiles: [{ uuid }] }], [], { [uuid]: null });
    expect(out.blocked).toEqual([{ activity: 'Call Bird', reason: 'summons a world actor' }]);
  });

  it('blocks an unconvertible uuid', () => {
    const uuid = 'Actor.abc123';
    const out = run([{ _id: 't', type: 'transform', name: 'Wild Shape', profiles: [{ uuid }] }], [], { [uuid]: '@creature[Wolf|MM]' });
    expect(out.blocked).toHaveLength(1);
    expect(out.blocked[0].activity).toBe('Wild Shape');
    expect(out.blocked[0].reason).toContain('profiles.0.uuid');
  });

  it('converts a cast spell and blocks one with no source', () => {
    const uuid = 'Compendium.brew.spells.Item.x';
    const ok = run([{ _id: 'c', type: 'cast', spell: { uuid } }], [], { [uuid]: '@spell[Fire Bolt|MyHomebrew]' });
    expect(ok.activities[0].spell.uuid).toBe('@spell[Fire Bolt|MyHomebrew]');
    const no = run([{ _id: 'c', type: 'cast', name: 'Cast It', spell: { uuid } }], [], { [uuid]: null });
    expect(no.blocked).toEqual([{ activity: 'Cast It', reason: 'spell.uuid points at a document with no 5etools source' }]);
  });

  it('blocks an activity type dnd5e has no blank for', () => {
    const out = run([{ _id: 'x', type: 'mystery', name: 'Odd' }]);
    expect(out.blocked).toEqual([{ activity: 'Odd', reason: 'dnd5e has no mystery activity here' }]);
    expect(out.activities).toEqual([{ type: 'mystery', name: 'Odd' }]);
  });

  it('blocks an item rider', () => {
    const out = run([{ _id: 'e', type: 'enchant', name: 'Ench', effects: [{ _id: 'eff1', riders: { item: ['Item.zzz'] } }] }]);
    expect(out.blocked).toHaveLength(1);
    expect(out.blocked[0].reason).toContain('effects.0.riders.item.0');
  });
});

describe('activityRefs', () => {
  it('lists every uuid with its path and activity', () => {
    const refs = activityRefs([
      { type: 'summon', name: 'Call', profiles: [{ uuid: 'Actor.a' }, { uuid: null }] },
      { type: 'cast', spell: { uuid: 'Item.b' } },
      { type: 'enchant', effects: [{ _id: 'e', riders: { item: ['Item.c'] } }] },
    ]);
    expect(refs).toEqual([
      { uuid: 'Actor.a', path: 'profiles.0.uuid', activity: 'Call' },
      { uuid: 'Item.b', path: 'spell.uuid', activity: 'cast' },
      { uuid: 'Item.c', path: 'effects.0.riders.item.0', activity: 'enchant' },
    ]);
  });
});
