/**
 * Tests for a creatures list as a transform or summon activity's profiles
 * (docs/LISTS-PLAN.md, task N3). Imports the module's own
 * lib/activity-profiles.js, so the shipped code is what's tested.
 */
import { describe, it, expect } from 'vitest';
import {
  applyProfilePlan,
  profileFor,
  profilesRaw,
} from '../../../../foundry-homebrew-bridge/scripts/lib/activity-profiles.js';
import type { ListSendPlan } from '../foundry/types.ts';

const add = (name: string, cr: string, quantity?: number) => ({
  name,
  entry: { h: `${name.toLowerCase()}_xmm`, c: quantity ?? 1, page: 'bestiary.html', cr },
  quantity,
});

describe('profileFor', () => {
  it('opens a Wild Shape form at the druid level its CR needs', () => {
    const level = (cr: string) => profileFor('transform', 'Actor.a', add('Beast', cr), 'wildshape').level;
    expect(level('1/4')).toBeUndefined();
    expect(level('1/2')).toEqual({ min: 4 });
    expect(level('1')).toEqual({ min: 8 });
    // Above CR 1 only the Circle of the Moon goes, at level ÷ 3.
    expect(level('2')).toEqual({ min: 6 });
  });

  it('sets no level on another transform, and a count only on a summon', () => {
    expect(profileFor('transform', 'Actor.a', add('Bear', '1'), 'polymorph')).toEqual({ uuid: 'Actor.a' });
    expect(profileFor('summon', 'Actor.a', add('Wolf', '1/4', 3))).toEqual({ uuid: 'Actor.a', count: '3' });
  });
});

describe('profilesRaw', () => {
  it('reads a profile as its creature, and one without a creature as a filter', () => {
    const profiles = [
      { _id: 'p1', uuid: 'Actor.wolf', count: '2' },
      { _id: 'p2', uuid: null, cr: '1/4', types: ['beast'] },
      { _id: 'p3', uuid: 'Actor.gone' },
    ];
    const actors = new Map([['Actor.wolf', { name: 'Wolf', type: 'npc', system: {} }]]);
    const raw = profilesRaw(profiles, actors);
    expect(raw.map((r) => [r.id, r.name, r.type])).toEqual([
      ['p1', 'Wolf', 'npc'],
      ['p2', 'Filter: CR 1/4 beast', 'filter'],
      ['p3', 'Filter', 'filter'],
    ]);
    expect((raw[0] as { system: { quantity: number } }).system.quantity).toBe(2);
  });
});

describe('applyProfilePlan', () => {
  it('removes, recounts and adds, keeping the rest as they were', () => {
    const profiles = [
      { _id: 'keep', uuid: 'Actor.owl', name: 'Owl' },
      { _id: 'gone', uuid: null, cr: '1' },
      { _id: 'more', uuid: 'Actor.wolf', count: '1' },
    ];
    const plan: ListSendPlan = {
      add: [],
      update: [{ id: 'more', name: 'Wolf', quantity: 4 }],
      remove: [{ id: 'gone', name: 'Filter: CR 1', type: 'filter' }],
      refuse: [],
    };
    expect(applyProfilePlan(profiles, plan, [{ uuid: 'Actor.bear' }])).toEqual([
      { _id: 'keep', uuid: 'Actor.owl', name: 'Owl' },
      { _id: 'more', uuid: 'Actor.wolf', count: '4' },
      { uuid: 'Actor.bear' },
    ]);
  });
});
