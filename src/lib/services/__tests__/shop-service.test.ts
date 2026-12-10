/**
 * Tests for shop-service: lists of each kind made, listed with their kind,
 * and opened with creatures resolved against the bestiary.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createShop, deleteShop, listShops, openShop, saveShop } from '../shop-service.ts';
import { setConfigProvider } from '../config.ts';
import { resetDataSource } from '../datasource.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';
import { emptyShop } from '#lib/engine/shop-list.ts';
import { buildShopBookExport } from '../shop-book-service.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-shop-service-'));
  const data = path.join(root, 'data');
  await mkdir(path.join(data, 'bestiary'), { recursive: true });
  await writeFile(path.join(data, 'bestiary', 'index.json'), JSON.stringify({ XMM: 'bestiary-xmm.json' }));
  await writeFile(
    path.join(data, 'bestiary', 'bestiary-xmm.json'),
    JSON.stringify({ monster: [{ name: 'Goblin', source: 'XMM', cr: '1/4', type: 'fey' }] }),
  );
  const configPath = path.join(root, 'hbm-config.json');
  await writeFile(configPath, JSON.stringify({ data: { path: './data' } }));
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
  resetDataSource();
});
afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  resetDataSource();
  await rm(root, { recursive: true, force: true });
});

describe('shop-service lists by kind', () => {
  it('makes a list of the kind asked for, and lists each file with its kind', async () => {
    const pack = await createShop('Pack', 'creatures');
    await createShop('Goods');
    const { shops } = await listShops();
    expect(shops.map((s) => [s.name, s.kind])).toEqual([
      ['Goods', 'items'],
      ['Pack', 'creatures'],
    ]);
    expect(pack.file).toBe('pack.json');
  });

  it('resolves a creatures list against the bestiary', async () => {
    await saveShop('pack.json', {
      ...emptyShop('Pack', 'creatures'),
      items: [{ h: 'goblin_xmm', c: 3, page: 'bestiary.html' }],
    });
    const opened = await openShop('pack.json');
    expect(opened.shop.kind).toBe('creatures');
    expect(opened.rows[0]).toMatchObject({ found: true, kind: 'creature', cr: '1/4', creatureType: 'fey', quantity: 3 });
  });

  it('lets a locked list be edited but not emptied or deleted', async () => {
    const goods = { ...emptyShop('Goods', 'items'), locked: true, items: [{ h: 'rope_phb', c: 1 }] };
    await saveShop('goods.json', goods);
    await saveShop('goods.json', { ...goods, items: [{ h: 'torch_phb', c: 2 }] });
    await expect(saveShop('goods.json', { ...goods, items: [] })).rejects.toThrow(/locked/);
    await expect(deleteShop('goods.json')).rejects.toThrow(/locked/);
    expect((await openShop('goods.json')).shop.items).toEqual([{ h: 'torch_phb', c: 2 }]);
  });

  it('puts only items lists in the shop book, even when asked for others', async () => {
    await createShop('Goods');
    await createShop('Pack', 'creatures');
    await createShop('Weather', 'table');
    const every = await buildShopBookExport({});
    expect(every.chapters.map((c) => c.name)).toEqual(['Goods']);
    const asked = await buildShopBookExport({ files: ['pack.json', 'goods.json'] });
    expect(asked.chapters.map((c) => c.name)).toEqual(['Goods']);
  });
});
