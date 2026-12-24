/**
 * What the Send dialog asks before a send (docs/LISTS-PLAN.md, the confirm
 * table): nothing for Add missing, the removals by name for a sheet, a count
 * and the first names for a folder or compendium.
 */
import { describe, it, expect } from 'vitest';
import {
  arrangeTargets,
  creatableTargets,
  oneClientPerWorld,
  sendConfirm,
  targetKinds,
  withShownPrices,
} from '../foundry/list-send.ts';
import { BRIDGE_FEATURES, type ListSendPlan, type ListTarget } from '../foundry/types.ts';
import { parseShopFile } from '../shop-list.ts';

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

  it("asks before Add missing drops an activity's filters", () => {
    const text = sendConfirm(removing('Filter: CR 1/4 beast'), 'add', target('transform', 'Wild Shape'));
    expect(text).toContain('Filter: CR 1/4 beast');
    expect(text).not.toContain('Replace');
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

describe('oneClientPerWorld', () => {
  it('offers a world once, however many of its tabs and addresses are connected', () => {
    const client = (clientId: string, worldId: string, features: string[]) => ({ clientId, worldId, origin: 'http://localhost:30000', features });
    const worlds = oneClientPerWorld([
      client('old-tab', 'eberron', ['listSend']),
      client('new-tab', 'eberron', ['listSend', 'listActivities']),
      client('other', 'drakkenheim', ['listSend']),
    ]);
    expect(worlds.map((w) => w.clientId)).toEqual(['new-tab', 'other']);
  });
});

describe('withShownPrices', () => {
  it("sends the price the list shows, so the DM's price list reaches Foundry", () => {
    const list = parseShopFile(
      {
        kind: 'items',
        items: [
          { h: '+1%20tool_tce', c: 1, name: '+1 Tool', source: 'TCE' },
          { h: 'acid_xphb', c: 2, name: 'Acid', source: 'XPHB', cost: 30 },
          { h: 'fireball_xphb', c: 1, page: 'spells.html', name: 'Fireball', source: 'XPHB', as: 'scroll' },
          { h: 'trinket_x', c: 1, name: 'Trinket', source: 'X' },
        ],
      },
      'Shop',
    );
    // The tool is 1,500 gp on the DM's price list; acid has its own cost; a scroll and an unpriced trinket have none.
    const costs = withShownPrices(list, [150000, 3000, null, null]).items.map((e) => ('cost' in e ? e.cost : undefined));
    expect(costs).toEqual([1500, 30, undefined, undefined]);
  });
});

describe('creatableTargets', () => {
  const made = (kind: 'items' | 'creatures', features: string[]) => creatableTargets(kind, features).map((t) => t.kind);
  const { listCreate, listActivities, listMerchants } = BRIDGE_FEATURES;

  it('offers a new merchant only in a world with a shop module', () => {
    expect(made('items', [listCreate, listActivities])).not.toContain('merchant');
    expect(made('items', [listCreate, listActivities, listMerchants])).toContain('merchant');
  });

  it("offers a new transform or summon feature only where the bridge takes them", () => {
    expect(made('creatures', [listCreate])).toEqual(['folder', 'pack', 'rolltable']);
    expect(made('creatures', [listCreate, listActivities])).toEqual(['encounter', 'transform', 'summon', 'folder', 'pack', 'rolltable']);
  });
});
