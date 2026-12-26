/**
 * The bridge's book folder (its scripts/write.js) against a small fake
 * Foundry: a book never shares a folder the bridge didn't make, is told the
 * name it will get, and is renamed only when the export asks. What the GM
 * moved or copied is left alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freeFolderName } from '../../../../foundry-homebrew-bridge/scripts/lib/pack-layout.js';
import { readTogether } from '../../../../foundry-homebrew-bridge/scripts/lib/catalog.js';
import { bookFolder, openPack } from '../../../../foundry-homebrew-bridge/scripts/write.js';

interface FakeFolder {
  id: string;
  name: string;
  type: 'Compendium';
  folder: FakeFolder | null;
  flags: Record<string, Record<string, unknown>>;
  update: (d: Record<string, unknown>) => Promise<void>;
  delete: () => Promise<void>;
}
interface FakePack {
  collection: string;
  documentName: string;
  metadata: Record<string, unknown> & { label: string };
  config: { folder?: string | null; sort?: number };
  configure: (c: object) => Promise<void>;
}

const SCOPE = 'foundry-homebrew-bridge';
let folders: Map<string, FakeFolder>;
let packs: Map<string, FakePack>;

function addFolder({ name, folder = null, flags = {} }: { name: string; folder?: string | null; flags?: FakeFolder['flags'] }): FakeFolder {
  const id = `f${folders.size + 1}`;
  const f: FakeFolder = {
    id,
    name,
    type: 'Compendium',
    folder: folder ? folders.get(folder)! : null,
    flags,
    update: async (d) => {
      if (typeof d.name === 'string') f.name = d.name;
      if ('folder' in d) f.folder = d.folder ? folders.get(String(d.folder))! : null;
    },
    delete: async () => void folders.delete(id),
  };
  folders.set(id, f);
  return f;
}

const collection = <T>(map: Map<string, T>) => ({
  get: (id: string) => map.get(id),
  has: (id: string) => map.has(id),
  filter: (fn: (v: T) => boolean) => [...map.values()].filter(fn),
  some: (fn: (v: T) => boolean) => [...map.values()].some(fn),
  [Symbol.iterator]: () => map.values(),
});

beforeEach(() => {
  folders = new Map();
  packs = new Map();
  vi.stubGlobal('game', { folders: collection(folders), packs: collection(packs), i18n: { format: (k: string) => k } });
  vi.stubGlobal('foundry', {
    utils: { getDocumentClass: () => ({ create: async (d: Parameters<typeof addFolder>[0]) => addFolder(d) }) },
    documents: {
      collections: {
        CompendiumCollection: {
          createCompendium: async (m: { name: string; type: string; label: string; flags: object }) => {
            const p: FakePack = {
              collection: `world.${m.name}`,
              documentName: m.type,
              metadata: { ...m, packageType: 'world' },
              config: {},
              configure: async (c) => void Object.assign(p.config, c),
            };
            packs.set(p.collection, p);
            return p;
          },
        },
      },
    },
  });
});

const open = (key: string, folder: string[], extra: object = {}) =>
  openPack({ label: key, documentName: 'Item', source: 'TideBook', key, folder, ...extra } as never) as Promise<{ folder: { in: string | null } }>;
const names = () => [...folders.values()].map((f) => f.name);
const folderCalled = (name: string) => [...folders.values()].find((f) => f.name === name)!;
const folderOf = (p: FakePack) => folders.get(String(p.config.folder))?.name ?? null;

describe("a book's folder beside another of the same name", () => {
  it('gets a name of its own, the one it was told', async () => {
    const official = addFolder({ name: 'Tide Guide' });
    const asked = { source: 'TideBook', folder: ['Tide Guide'] };
    expect(bookFolder(asked)).toEqual({ name: 'Tide Guide (Homebrew)', made: false });
    const first = await open('item', ['Tide Guide']);
    expect(first.folder.in).toBe('Tide Guide (Homebrew)');
    // The next compendium, and the next send, go in the same one.
    expect((await open('spell', ['Tide Guide'])).folder.in).toBe('Tide Guide (Homebrew)');
    expect(bookFolder(asked)).toEqual({ name: 'Tide Guide (Homebrew)', made: true });
    expect(names()).toEqual(['Tide Guide', 'Tide Guide (Homebrew)']);
    expect([...packs.values()].some((p) => p.config.folder === official.id)).toBe(false);
  });

  it('is told apart only in the folder it goes in', () => {
    addFolder({ name: 'Tide Guide' });
    addFolder({ name: 'My Books' });
    expect(bookFolder({ source: 'TideBook', folder: ['My Books', 'Tide Guide'] }).name).toBe('Tide Guide');
    expect(freeFolderName([{ id: 'a', name: 'Reefs', folder: null }, { id: 'b', name: 'reefs (homebrew)', folder: null }], { name: 'Reefs', parent: null })).toBe('Reefs (Homebrew 2)');
  });
});

describe("renaming a book's folder", () => {
  it('takes the new name when asked, and keeps the one the GM gave it otherwise', async () => {
    await open('item', ['Tide Guide']);
    const mine = [...folders.values()][0];
    expect(mine.flags[SCOPE].book).toBe('TideBook');
    await open('item', ['Jetsam'], { renameFolder: true });
    expect(names()).toEqual(['Jetsam']);
    mine.name = 'By the GM';
    await open('spell', ['Tide Guide']);
    expect(names()).toEqual(['By the GM']);
  });

  it('never takes the name of another folder', async () => {
    addFolder({ name: 'Official' });
    await open('item', ['Tide Guide']);
    await open('item', ['Official'], { renameFolder: true });
    expect(names()).toEqual(['Official', 'Official (Homebrew)']);
  });

  it('leaves a compendium the GM moved, and makes no empty folder for it', async () => {
    await open('item', ['Tide Guide']);
    const theirs = addFolder({ name: 'Theirs' });
    const pack = [...packs.values()][0];
    pack.config.folder = theirs.id;
    folders.delete('f1');
    expect((await open('item', ['Tide Guide'])).folder.in).toBe('Theirs');
    expect(names()).toEqual(['Theirs']);
  });
});

describe('a compendium the GM moved', () => {
  it("stays in another book's folder, and in the parent folder", async () => {
    await open('spell', ['My Books', 'Reef Atlas'], { source: 'ReefBook' });
    await open('item', ['My Books', 'Tide Guide']);
    const pack = [...packs.values()][1];
    for (const theirs of ['Reef Atlas', 'My Books']) {
      pack.config.folder = folderCalled(theirs).id;
      expect((await open('item', ['My Books', 'Tide Guide'])).folder).toMatchObject({ in: theirs, moved: false });
      expect(folderOf(pack)).toBe(theirs);
    }
    expect(names()).toEqual(['My Books', 'Reef Atlas', 'Tide Guide']);
  });

  it("doesn't keep the book's folder from taking a new name", async () => {
    await open('spell', ['Tide Guide']);
    await open('item', ['Tide Guide']);
    [...packs.values()][1].config.folder = addFolder({ name: 'Theirs' }).id;
    await open('item', ['Jetsam'], { renameFolder: true });
    expect(names()).toEqual(['Jetsam', 'Theirs']);
  });

  it('is named with the folder it stays in, once none is in the book folder', async () => {
    const asked = { source: 'TideBook', folder: ['Tide Guide'] };
    await open('spell', ['Tide Guide']);
    await open('item', ['Tide Guide']);
    const [spells, items] = [...packs.values()];
    items.config.folder = addFolder({ name: 'Theirs' }).id;
    expect(bookFolder(asked)).toEqual({ name: 'Tide Guide', made: true });
    spells.config.folder = items.config.folder;
    expect(bookFolder(asked)).toMatchObject({ stays: 'Theirs' });
    // Taken out of every folder.
    spells.config.folder = null;
    items.config.folder = null;
    expect(bookFolder(asked)).toMatchObject({ stays: '' });
    // In a folder of the GM's inside the book's: the book's folder still counts.
    spells.config.folder = addFolder({ name: 'Inside', folder: folderCalled('Tide Guide').id }).id;
    expect(bookFolder(asked)).not.toHaveProperty('stays');
  });
});

describe('a compendium the GM duplicated', () => {
  it('is never written to, even with the original gone', async () => {
    const first = (await open('item', ['Tide Guide'])) as unknown as { pack: string };
    const { metadata } = packs.get(first.pack)!;
    // As Foundry's duplicateCompendium does: the metadata, flags and all, under another name.
    const { foundry } = globalThis as unknown as {
      foundry: { documents: { collections: { CompendiumCollection: { createCompendium: (m: object) => Promise<FakePack> } } } };
    };
    const make = foundry.documents.collections.CompendiumCollection.createCompendium;
    const copy = await make({ ...structuredClone(metadata), name: 'items-copy', label: 'Items (Copy)' });
    packs.delete(first.pack);
    const again = (await open('item', ['Tide Guide'])) as unknown as { pack: string };
    expect(again.pack).toBe(first.pack);
    expect(again.pack).not.toBe(copy.collection);
  });
});

describe('a parent folder with the name of a book', () => {
  it("is made beside the book's folder, which then goes inside it", async () => {
    await open('item', ['Tide Guide']);
    const mine = folderCalled('Tide Guide');
    await open('item', ['Tide Guide', 'Tide Guide']);
    expect(mine.folder).not.toBe(mine);
    expect(mine.folder).toMatchObject({ name: 'Tide Guide', folder: null });
    expect(folderOf([...packs.values()][0])).toBe('Tide Guide');
  });
});

describe('readTogether', () => {
  it('keeps the order, and leaves out what fails or never answers', async () => {
    let busy = 0;
    let most = 0;
    const read = async (n: number) => {
      most = Math.max(most, ++busy);
      await new Promise((r) => setTimeout(r, 5 - n));
      busy--;
      if (n === 1) throw new Error('no');
      if (n === 2) return new Promise<number>(() => {});
      return n * 10;
    };
    expect(await readTogether([0, 1, 2, 3, 4], 2, read, 30)).toEqual([0, undefined, undefined, 30, 40]);
    expect(most).toBe(2);
  });
});
