/** Tests for engine/shop-list.ts — the shop file format and adding to it. */
import { describe, it, expect } from 'vitest';
import {
  addShopEntries,
  cleanShopEntry,
  emptyShop,
  fileTypeFor,
  isShopFileName,
  kindOf,
  normalizeShopListImport,
  parseShopFile,
  shopFileName,
  siteListExport,
  stringifyShopFile,
  type ListEntry,
  type ListKind,
  type ShopFile,
} from '../shop-list.ts';
import listCases from './fixtures/lists/cases.json';

// Rust (crates/hm-core/src/shops.rs) runs the same cases.
describe('the shared lists fixture', () => {
  it.each(Object.keys(listCases.cleaned) as ListKind[])('cleans the entries for a %s list', (kind) => {
    const out = listCases.entries.map((raw) => cleanShopEntry(raw, kind)).filter((e) => e !== null);
    expect(out).toEqual(listCases.cleaned[kind]);
  });

  it.each(listCases.merges)('adds to an existing $kind list', ({ kind, existing, added, expected }) => {
    const list = { ...emptyShop('Mine', kind as ListKind), items: existing as ListEntry[] };
    const entries = added
      .map((raw) => cleanShopEntry(raw, kind as ListKind))
      .filter((e): e is ListEntry => e !== null);
    const out = addShopEntries(list, entries);
    expect({ items: out.items, sources: out.sources }).toEqual(expected);
  });
});

describe('cleanShopEntry', () => {
  it('keeps the hash, a whole count and the snapshot', () => {
    expect(
      cleanShopEntry({ h: 'rope_phb', c: '2', name: ' Rope ', source: 'PHB', value: 100, extra: 1 }),
    ).toEqual({ h: 'rope_phb', c: 2, name: 'Rope', source: 'PHB', value: 100 });
  });

  it('defaults a missing or bad count to 1 and drops entries without a hash', () => {
    expect(cleanShopEntry({ h: 'rope_phb' })).toEqual({ h: 'rope_phb', c: 1 });
    expect(cleanShopEntry({ h: 'rope_phb', c: 0 })).toEqual({ h: 'rope_phb', c: 1 });
    expect(cleanShopEntry({ c: 2 })).toBeNull();
    expect(cleanShopEntry('rope_phb')).toBeNull();
  });
});

describe('addShopEntries', () => {
  it('adds to the count of an item already stocked', () => {
    const shop = { ...emptyShop('Goods'), items: [{ h: 'rope_phb', c: 2 }] };
    const out = addShopEntries(shop, [
      { h: 'rope_phb', c: 3, name: 'Rope', source: 'PHB' },
      { h: 'torch_phb', c: 1 },
    ]);
    expect(out.items).toEqual([
      { h: 'rope_phb', c: 5, name: 'Rope', source: 'PHB' },
      { h: 'torch_phb', c: 1 },
    ]);
    expect(out.sources).toEqual(['PHB']);
    // The original is left alone.
    expect(shop.items[0].c).toBe(2);
  });

  it('keeps the same hash with another custom hash id apart', () => {
    const out = addShopEntries(emptyShop('Stable'), [
      { h: 'horse_mm', c: 1 },
      { h: 'horse_mm', c: 1, customHashId: 'scaled:5' },
    ]);
    expect(out.items).toHaveLength(2);
  });
});

describe('normalizeShopListImport', () => {
  it('reads a 5etools Export list file', () => {
    const shop = normalizeShopListImport({
      fileType: 'items-sublist',
      name: 'Trollskull Alley Goods',
      items: [{ h: "thieves'%20tools_xphb", c: '2' }, { nope: true }],
      sources: ['XPHB'],
    });
    expect(shop.name).toBe('Trollskull Alley Goods');
    expect(shop.items).toEqual([{ h: "thieves'%20tools_xphb", c: 2 }]);
  });

  it('unwraps exportedSublist and falls back to the given name', () => {
    const shop = normalizeShopListImport(
      { exportedSublist: { items: [{ h: 'rope_phb' }] } },
      'From file',
    );
    expect(shop.name).toBe('From file');
    expect(shop).not.toHaveProperty('exportedSublist');
  });

  it('refuses other list types and empty lists', () => {
    expect(() =>
      normalizeShopListImport({ fileType: 'races-sublist', items: [{ h: 'x_phb' }] }),
    ).toThrow(/Wrong list type/);
    expect(() => normalizeShopListImport({ items: [] })).toThrow(/no entries/);
    expect(() => normalizeShopListImport({})).toThrow(/No "items"/);
  });
});

describe('parseShopFile', () => {
  it('keeps unknown keys and names the shop after the file when unnamed', () => {
    const shop = parseShopFile({ items: [{ h: 'rope_phb' }], keeper: 'Bob' }, 'goods');
    expect(shop).toMatchObject({ fileType: 'items-sublist', name: 'goods', keeper: 'Bob' });
  });
});

describe('shopFileName', () => {
  it('slugs the name and steps past names in use', () => {
    expect(shopFileName('Trollskull Alley Goods')).toBe('trollskull-alley-goods.json');
    expect(shopFileName('Café Ørn')).toBe('cafe-rn.json');
    expect(shopFileName('Goods', ['goods.json', 'Goods-2.json'])).toBe('goods-3.json');
    expect(shopFileName('!!!')).toBe('shop.json');
  });
});

describe('isShopFileName', () => {
  it('takes bare json names only', () => {
    expect(isShopFileName('goods.json')).toBe(true);
    expect(isShopFileName('../goods.json')).toBe(false);
    expect(isShopFileName('a\\goods.json')).toBe(false);
    expect(isShopFileName('goods.json.bak')).toBe(false);
    expect(isShopFileName('.json')).toBe(false);
  });
});

describe('spells and costs in a shop file', () => {
  it('keeps a spell entry’s page, level and offer, and a cost on any entry', () => {
    expect(
      cleanShopEntry({ h: 'fireball_xphb', page: 'spells.html', level: 3, as: 'spell', cost: 150 }),
    ).toEqual({ h: 'fireball_xphb', c: 1, page: 'spells.html', level: 3, as: 'spell', cost: 150 });
    expect(cleanShopEntry({ h: 'rope_phb', cost: 2.5 })).toEqual({ h: 'rope_phb', c: 1, cost: 2.5 });
  });

  it('drops a bad cost, level or offer, and spell fields on an item', () => {
    expect(
      cleanShopEntry({ h: 'fireball_xphb', page: 'spells.html', level: 12, as: 'potion', cost: -1 }),
    ).toEqual({ h: 'fireball_xphb', c: 1, page: 'spells.html' });
    expect(cleanShopEntry({ h: 'rope_phb', page: 'other.html', level: 3, as: 'spell' })).toEqual({
      h: 'rope_phb',
      c: 1,
    });
  });

  it('keeps a spell apart from an item with the same hash, and a re-add keeps the DM’s choices', () => {
    const shop = {
      ...emptyShop('Magic'),
      items: [
        { h: 'light_phb', c: 1, page: 'spells.html', as: 'spell' as const, cost: 10 },
        { h: 'light_phb', c: 1 },
      ],
    };
    const out = addShopEntries(shop, [{ h: 'light_phb', c: 1, page: 'spells.html', level: 0 }]);
    expect(out.items).toEqual([
      { h: 'light_phb', c: 2, page: 'spells.html', as: 'spell', cost: 10, level: 0 },
      { h: 'light_phb', c: 1 },
    ]);
  });

  it('leaves spells out of the file for the site’s Load list', () => {
    const shop = {
      ...emptyShop('Magic'),
      items: [
        { h: 'fireball_xphb', c: 1, page: 'spells.html' },
        { h: 'rope_phb', c: 1, source: 'PHB' },
      ],
    };
    expect(JSON.parse(siteListExport(shop)).items).toEqual([{ h: 'rope_phb', c: 1, source: 'PHB' }]);
  });
});

describe('list kinds', () => {
  it('names each kind’s file type and reads the kind back', () => {
    expect(fileTypeFor('items')).toBe('items-sublist');
    expect(fileTypeFor('spells')).toBe('spells-sublist');
    expect(fileTypeFor('creatures')).toBe('bestiary-sublist');
    expect(fileTypeFor('table')).toBe('hbm-table');
    expect(kindOf({})).toBe('items');
    expect(kindOf({ fileType: 'items-sublist' })).toBe('items');
    expect(kindOf({ kind: 'spells' })).toBe('spells');
    expect(kindOf({ fileType: 'bestiary-sublist' })).toBe('creatures');
    expect(kindOf({ kind: 'bogus', fileType: 'hbm-table' })).toBe('table');
  });

  it('reads an old shop file, with no kind, as an unchanged items list', () => {
    const old = {
      fileType: 'items-sublist',
      name: 'Goods',
      items: [
        { h: 'rope_phb', c: 2, name: 'Rope', source: 'PHB', value: 100, cost: 2 },
        { h: 'fireball_xphb', c: 1, page: 'spells.html', level: 3, as: 'spell' },
      ],
      sources: ['PHB'],
    };
    expect(parseShopFile(old, 'goods')).toEqual({ ...old, kind: 'items' });
  });

  it('keeps creatures in a creatures list, with page, CR and custom hash id', () => {
    expect(
      cleanShopEntry({ h: 'goblin_xmm', c: 4, cr: '1/4', customHashId: 'scaled:2', cost: 3 }, 'creatures'),
    ).toEqual({ h: 'goblin_xmm', c: 4, page: 'bestiary.html', cr: '1/4', customHashId: 'scaled:2' });
    expect(cleanShopEntry({ h: 'adult red dragon_xmm', page: 'bestiary.html', cr: 17 }, 'creatures')).toEqual({
      h: 'adult red dragon_xmm',
      c: 1,
      page: 'bestiary.html',
      cr: '17',
    });
    expect(cleanShopEntry({ h: 'fireball_xphb', page: 'spells.html' }, 'creatures')).toBeNull();
  });

  it('keeps spells in a spells list, without shop choices', () => {
    expect(cleanShopEntry({ h: 'fireball_xphb', level: 3, as: 'spell', cost: 150 }, 'spells')).toEqual({
      h: 'fireball_xphb',
      c: 1,
      page: 'spells.html',
      level: 3,
    });
    expect(cleanShopEntry({ h: 'goblin_xmm', page: 'bestiary.html' }, 'spells')).toBeNull();
  });

  it('drops creatures from an items list', () => {
    expect(cleanShopEntry({ h: 'goblin_xmm', page: 'bestiary.html', cr: '1/4' })).toBeNull();
    expect(cleanShopEntry({ h: 'goblin_xmm', page: 'bestiary.html' }, 'items')).toBeNull();
  });

  it('keeps any page, a weight or range, and text rows in a table', () => {
    expect(cleanShopEntry({ h: 'rope_phb', weight: 3, cost: 2 }, 'table')).toEqual({
      h: 'rope_phb',
      c: 1,
      weight: 3,
    });
    expect(
      cleanShopEntry({ h: 'goblin_xmm', page: 'bestiary.html', cr: '1/4', range: [2, 5] }, 'table'),
    ).toEqual({ h: 'goblin_xmm', c: 1, page: 'bestiary.html', cr: '1/4', range: [2, 5] });
    expect(cleanShopEntry({ h: 'light_phb', page: 'spells.html', level: 0, as: 'spell' }, 'table')).toEqual({
      h: 'light_phb',
      c: 1,
      page: 'spells.html',
      level: 0,
    });
    expect(cleanShopEntry({ text: ' A cold wind blows. ', weight: 2, c: 5 }, 'table')).toEqual({
      text: 'A cold wind blows.',
      weight: 2,
    });
  });

  it('drops a bad weight or range, and text rows outside a table', () => {
    expect(cleanShopEntry({ h: 'rope_phb', weight: 0, range: [5, 2] }, 'table')).toEqual({ h: 'rope_phb', c: 1 });
    expect(cleanShopEntry({ h: 'rope_phb', weight: 1.5, range: [1] }, 'table')).toEqual({ h: 'rope_phb', c: 1 });
    expect(cleanShopEntry({ text: 'Nothing' }, 'items')).toBeNull();
    expect(cleanShopEntry({ text: '  ' }, 'table')).toBeNull();
    expect(cleanShopEntry({ h: 'rope_phb', weight: 2 })).toEqual({ h: 'rope_phb', c: 1 });
  });

  it('imports the site’s spell and bestiary lists, and a table, with their kind', () => {
    const spells = normalizeShopListImport({
      fileType: 'spells-sublist',
      name: 'Evocation',
      items: [{ h: 'fireball_xphb' }],
    });
    expect(spells).toMatchObject({ kind: 'spells', fileType: 'spells-sublist' });
    expect(spells.items).toEqual([{ h: 'fireball_xphb', c: 1, page: 'spells.html' }]);
    const beasts = normalizeShopListImport({
      fileType: 'bestiary-sublist',
      items: [{ h: 'wolf_xmm', c: 2, customHashId: 'scaled:3' }],
    });
    expect(beasts).toMatchObject({ kind: 'creatures', fileType: 'bestiary-sublist' });
    expect(beasts.items).toEqual([{ h: 'wolf_xmm', c: 2, page: 'bestiary.html', customHashId: 'scaled:3' }]);
    const table = normalizeShopListImport({
      fileType: 'hbm-table',
      formula: '1d4',
      items: [{ text: 'Rain', weight: 4 }],
    });
    expect(table).toMatchObject({ kind: 'table', fileType: 'hbm-table', formula: '1d4' });
    expect(table.items).toEqual([{ text: 'Rain', weight: 4 }]);
  });

  it.each<[ListKind, ShopFile['items']]>([
    [
      'items',
      [
        { h: 'rope_phb', c: 2, cost: 1 },
        { h: 'light_phb', c: 1, page: 'spells.html', level: 0, as: 'spell' },
      ],
    ],
    ['spells', [{ h: 'fireball_xphb', c: 1, page: 'spells.html', level: 3 }]],
    ['creatures', [{ h: 'wolf_xmm', c: 2, page: 'bestiary.html', cr: '1/4', customHashId: 'scaled:3' }]],
    ['table', [{ h: 'rope_phb', c: 1, weight: 2 }, { text: 'Nothing', range: [3, 4] }]],
  ])('round-trips a %s list through its file', (kind, items) => {
    const list = { ...emptyShop('Mine', kind), items };
    const back = parseShopFile(JSON.parse(stringifyShopFile(list)), 'x');
    expect(back).toEqual({ ...list, sources: [] });
    expect(back.fileType).toBe(fileTypeFor(kind));
  });

  it('exports each kind for the site’s matching page, and no table', () => {
    const beasts = {
      ...emptyShop('Pack', 'creatures'),
      items: [{ h: 'wolf_xmm', c: 2, page: 'bestiary.html' }],
    };
    expect(JSON.parse(siteListExport(beasts))).toMatchObject({
      fileType: 'bestiary-sublist',
      items: [{ h: 'wolf_xmm', c: 2 }],
    });
    const spells = {
      ...emptyShop('Evocation', 'spells'),
      items: [{ h: 'fireball_xphb', c: 1, page: 'spells.html' }],
    };
    expect(JSON.parse(siteListExport(spells)).fileType).toBe('spells-sublist');
    expect(() => siteListExport(emptyShop('Weather', 'table'))).toThrow(/table/);
  });
});
