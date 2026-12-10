/**
 * What the Send dialog asks before a send (docs/LISTS-PLAN.md, the confirm
 * table): nothing for Add missing, the removals by name for a sheet, a count
 * and the first names for a folder or compendium.
 */
import { describe, it, expect } from 'vitest';
import { arrangeTargets, sendConfirm, targetKinds } from '../foundry/list-send.ts';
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
  const names = (rows: ListTarget[]) => rows.map((x) => x.name);
  const view = { query: '', kind: null, sort: 'name' as const, desc: false };

  it('lists kinds in the bridge order, counting what matches the search', () => {
    const kinds = (query: string) => targetKinds(world, query).map((k) => `${k.label} ${k.count}`);
    expect(kinds('')).toEqual(['Characters 1', 'Merchants 2', 'Folders 1', 'Compendiums 1']);
    expect(kinds('shop')).toEqual(['Characters 0', 'Merchants 2', 'Folders 0', 'Compendiums 0']);
  });

  it('shows one kind, sorting names naturally', () => {
    expect(names(arrangeTargets(world, { ...view, kind: 'merchant' }))).toEqual(['Shop 9', 'Shop 10']);
  });

  it('matches every search word against name, folder or kind', () => {
    expect(names(arrangeTargets(world, { ...view, query: 'town 10' }))).toEqual(['Shop 10']);
    expect(names(arrangeTargets(world, { ...view, query: 'compendium' }))).toEqual(['Arms']);
  });

  it('sorts by folder with the top level first, then by name', () => {
    expect(names(arrangeTargets(world, { ...view, sort: 'folder' }))).toEqual(['Arms', 'Loot', 'Zed', 'Shop 9', 'Shop 10']);
  });
});
