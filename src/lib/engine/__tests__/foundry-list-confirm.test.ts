/**
 * What the Send dialog asks before a send (docs/LISTS-PLAN.md, the confirm
 * table): nothing for Add missing, the removals by name for a sheet, a count
 * and the first names for a folder or compendium.
 */
import { describe, it, expect } from 'vitest';
import { arrangeTargets, sendConfirm } from '../foundry/list-send.ts';
import type { ListSendPlan, ListTarget } from '../foundry/types.ts';

const target = (kind: ListTarget['kind'], name = 'Aria'): ListTarget => ({
  uuid: `Actor.${name}`,
  name,
  kind,
  docType: 'Actor',
  folder: '',
  locked: false,
  blocked: false,
});

const removing = (...names: string[]): ListSendPlan => ({
  add: [],
  update: [],
  remove: names.map((name) => ({ id: name, name, type: 'loot' })),
  refuse: [],
});

describe('sendConfirm', () => {
  it('asks nothing for Add missing', () => {
    expect(sendConfirm(removing(), 'add', target('character'))).toBeNull();
  });

  it('asks about a roll table only when it already has results to lose', () => {
    expect(sendConfirm(removing(), 'replace', target('rolltable', 'Weather'))).toBeNull();
    expect(sendConfirm(removing('Hail'), 'replace', target('rolltable', 'Weather'))).toContain('Hail');
  });

  it('names every removal on a sheet', () => {
    const text = sendConfirm(removing('Rope', 'Torch'), 'replace', target('character'));
    expect(text).toContain('Rope, Torch');
  });

  it('counts a folder\'s removals and names only the first few', () => {
    const names = [1, 2, 3, 4, 5, 6, 7].map((n) => `Item ${n}`);
    const text = sendConfirm(removing(...names), 'replace', target('folder', 'Loot'));
    expect(text).toContain('7');
    expect(text).toContain('Item 1, Item 2, Item 3, Item 4, Item 5 and 2 more');
    expect(text).not.toContain('Item 6');
  });
});

describe('arrangeTargets', () => {
  const t = (name: string, kind: ListTarget['kind'], folder = ''): ListTarget => ({
    ...target(kind, name),
    uuid: `${kind}.${name}`,
    folder,
  });
  const world = [
    t('Zed', 'character', 'Party'),
    t('Shop 10', 'merchant', 'Town'),
    t('Shop 9', 'merchant', 'Town'),
    t('Loot', 'folder'),
    t('Arms', 'pack'),
  ];
  const names = (groups: { label: string; targets: ListTarget[] }[]) =>
    groups.map((g) => `${g.label}: ${g.targets.map((x) => x.name).join(', ')}`);
  const view = { query: '', sort: 'name' as const, desc: false, groupBy: 'kind' as const };

  it('keeps the bridge order of kinds and sorts names naturally inside them', () => {
    expect(names(arrangeTargets(world, view))).toEqual([
      'Characters: Zed',
      'Merchants: Shop 9, Shop 10',
      'Folders: Loot',
      'Compendiums: Arms',
    ]);
  });

  it('matches every search word against name, folder or kind', () => {
    expect(names(arrangeTargets(world, { ...view, query: 'town 10' }))).toEqual(['Merchants: Shop 10']);
    expect(names(arrangeTargets(world, { ...view, query: 'compendium' }))).toEqual(['Compendiums: Arms']);
  });

  it('groups by folder with the top level first', () => {
    expect(names(arrangeTargets(world, { ...view, groupBy: 'folder' }))).toEqual([
      'Top level: Arms, Loot',
      'Party: Zed',
      'Town: Shop 9, Shop 10',
    ]);
  });
});
