/**
 * The bridge module's Browse Foundry commands (its scripts/catalog.js) on a
 * made-up world: the folders it says a compendium and a document are in, and
 * the world's own documents read by id (scripts/copies.js `readPack`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  catalogPacks,
  catalogRows,
} from '../../../../foundry-homebrew-bridge/scripts/catalog.js';
import { readPack } from '../../../../foundry-homebrew-bridge/scripts/copies.js';

const folder = (name: string, ancestors: object[] = []) => ({
  name,
  ancestors,
});

beforeEach(() => {
  const books = folder('Books');
  const level = folder('3rd Level');
  const entries = [
    { _id: 'a', name: 'Ember Lash', type: 'spell', folder: 'f1' },
    { _id: 'b', name: 'Loose', type: 'spell', folder: null },
  ];
  const pack = {
    collection: 'mod.spells',
    documentName: 'Item',
    visible: true,
    metadata: { packageType: 'module', packageName: 'mod', label: 'Spells' },
    folder: folder('My Book', [books]),
    folders: new Map([['f1', folder('Evocation', [level])]]),
    index: new Map(entries.map((e) => [e._id, e])),
    getIndex: vi.fn(async () => new Map(entries.map((e) => [e._id, e]))),
  };
  const lamp = {
    id: 'w1',
    uuid: 'Item.w1',
    folder: folder('Loot'),
    toObject: () => ({ _id: 'w1', name: 'Lamp', type: 'loot' }),
  };
  const items = Object.assign(new Map([['w1', lamp]]), { contents: [lamp] });
  const packs = Object.assign([pack], {
    get: (id: string) => (id === 'mod.spells' ? pack : undefined),
  });
  vi.stubGlobal('game', {
    items,
    actors: new Map(),
    packs,
    modules: new Map([['mod', { title: 'Mod' }]]),
    world: { id: 'w', title: 'World' },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the catalog', () => {
  it('says which sidebar folders a compendium is in, outermost first', () => {
    expect(catalogPacks().packs.map((p) => [p.collection, p.path])).toEqual([
      ['world:Item', []],
      ['mod.spells', ['Books', 'My Book']],
    ]);
  });

  it('says which folders a document is in', async () => {
    catalogPacks();
    const { rows } = await catalogRows({ pack: 'mod.spells' });
    expect(rows.map((r: { path?: string[] }) => r.path)).toEqual([
      ['3rd Level', 'Evocation'],
      undefined,
    ]);
    const world = await catalogRows({ pack: 'world:Item' });
    expect(world.rows[0].path).toEqual(['Loot']);
  });
});

it("reads the world's own documents by id", async () => {
  const got = await readPack({ pack: 'world:Item', ids: ['w1', 'gone'] });
  expect(got).toEqual({
    stored: [{ _id: 'w1', name: 'Lamp', type: 'loot' }],
    missing: ['gone'],
    unreadable: [],
    forms: [],
  });
});
