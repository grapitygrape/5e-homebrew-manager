/**
 * The bridge module's bookkeeping for writing exported documents into a
 * compendium (foundry-homebrew-bridge/scripts/lib/write.js): pack names, and
 * which documents replace, which are new and which are refused.
 */
import { describe, it, expect } from 'vitest';
import {
  dropMissingFolders,
  findSidebarFolder,
  folderKey,
  folderPath,
  freeName,
  linkedItem,
  packSlug,
  placePack,
  planFolders,
  planWrite,
  writeDocuments,
} from '../../../../foundry-homebrew-bridge/scripts/lib/write.js';

describe('pack names', () => {
  it('slugs a label and finds a free name', () => {
    expect(packSlug('My Book (XYZ) spells')).toBe('my-book-xyz-spells');
    expect(packSlug('')).toBe('export');
    const taken = new Set(['spells', 'spells-2']);
    expect(freeName('spells', (n: string) => taken.has(n))).toBe('spells-3');
  });
});

describe('planWrite', () => {
  const doc = (id: string, name: string, type = 'spell') => ({
    _id: id,
    name,
    type,
  });

  it('replaces documents already there and creates the rest', () => {
    const plan = planWrite(
      new Set(['AAAAAAAAAAAAAAAA']),
      [doc('AAAAAAAAAAAAAAAA', 'Old'), doc('BBBBBBBBBBBBBBBB', 'New')],
      ['spell'],
    );
    expect(plan.replace.map((d: { name: string }) => d.name)).toEqual(['Old']);
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['New']);
    expect(plan.refused).toEqual([]);
  });

  it('refuses documents without an id, repeated ids and types the system lacks', () => {
    const plan = planWrite(
      new Set(),
      [
        { name: 'No id' },
        doc('CCCCCCCCCCCCCCCC', 'One'),
        doc('CCCCCCCCCCCCCCCC', 'Two'),
        doc('DDDDDDDDDDDDDDDD', 'Odd', 'starship'),
      ],
      ['spell'],
    );
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['One']);
    const said = (r: { id?: string; name: string }) => [r.name, r.id];
    // Two's id is One's, which goes.
    expect(plan.refused.map(said)).toEqual([
      ['No id', undefined],
      ['Two', undefined],
      ['Odd', 'DDDDDDDDDDDDDDDD'],
    ]);
  });
});

describe('writeDocuments', () => {
  type Doc = { _id: string; name: string; bad?: 'skips' | 'throws' };
  const OLD = 'AAAAAAAAAAAAAAAA';
  const NEW = 'BBBBBBBBBBBBBBBB';

  /** A compendium that refuses documents both ways Foundry does: an invalid
   * one is skipped without an error, or the whole batch fails. */
  function compendium(...docs: Doc[]) {
    const store = new Map(docs.map((d) => [d._id, d]));
    return {
      store,
      load: async (ids: string[]) =>
        ids.map((id) => store.get(id)).filter((d): d is Doc => !!d),
      remove: async (ids: string[]) => ids.forEach((id) => store.delete(id)),
      create: async (batch: Doc[]) => {
        if (batch.some((d) => d.bad === 'throws')) throw new Error('too long');
        const taken = batch.filter((d) => !d.bad);
        for (const d of taken) store.set(d._id, d);
        return taken.map((d) => d._id);
      },
    };
  }
  const write = (pack: ReturnType<typeof compendium>, docs: Doc[]) =>
    writeDocuments(planWrite(new Set(pack.store.keys()), docs), pack);

  it.each(['skips', 'throws'] as const)(
    'keeps the old document when Foundry %s its replacement',
    async (bad) => {
      const pack = compendium({ _id: OLD, name: 'Edited by the GM' });
      const out = await write(pack, [
        { _id: OLD, name: 'Broken', bad },
        { _id: NEW, name: 'Fine' },
      ]);
      expect(pack.store.get(OLD)?.name).toBe('Edited by the GM');
      expect(pack.store.get(NEW)?.name).toBe('Fine');
      expect(out).toMatchObject({ written: 1, replaced: 0 });
      expect(out.failed).toEqual([
        {
          id: OLD,
          name: 'Broken',
          error: expect.stringMatching(/earlier one was kept/),
        },
      ]);
    },
  );

  it("says which old one is lost: deleted, and it couldn't be put back", async () => {
    const old = { _id: OLD, name: 'Same name' };
    const pack = compendium(old, { _id: NEW, name: 'Same name' });
    const { create } = pack;
    pack.create = (docs) =>
      docs.includes(old) ? Promise.reject(new Error('no')) : create(docs);
    const out = await write(pack, [
      { _id: OLD, name: 'Same name', bad: 'throws' },
      { _id: NEW, name: 'Same name', bad: 'throws' },
    ]);
    expect(out.failed).toEqual([
      {
        id: OLD,
        name: 'Same name',
        error: "too long (the earlier one couldn't be put back)",
        lost: true,
      },
      {
        id: NEW,
        name: 'Same name',
        error: 'too long (the earlier one was kept)',
      },
    ]);
  });

  it("one the world wouldn't delete is kept, not lost", async () => {
    const pack = compendium({ _id: OLD, name: 'Held' });
    // A module can stop a delete, and an id that's there can't be made again.
    pack.remove = async () => undefined;
    pack.create = () => Promise.reject(new Error('already there'));
    const out = await write(pack, [{ _id: OLD, name: 'New' }]);
    expect(out.failed).toEqual([
      {
        id: OLD,
        name: 'New',
        error: 'already there (the earlier one was kept)',
      },
    ]);
  });

  it("a delete that fails: what it took is replaced, what's still there is kept", async () => {
    const pack = compendium(
      { _id: OLD, name: 'Gone' },
      { _id: NEW, name: 'Stays' },
    );
    // Foundry's answer can get lost after it deleted some or all.
    pack.remove = async () => {
      pack.store.delete(OLD);
      throw new Error('timed out');
    };
    const { create } = pack;
    pack.create = async (docs) => {
      if (docs.some((d) => pack.store.has(d._id))) throw new Error('exists');
      return create(docs);
    };
    const out = await write(pack, [
      { _id: OLD, name: 'New one' },
      { _id: NEW, name: 'New two' },
    ]);
    expect([...pack.store.values()].map((d) => d.name).sort()).toEqual([
      'New one',
      'Stays',
    ]);
    expect(out).toMatchObject({ written: 1, replaced: 1 });
    expect(out.failed).toEqual([
      {
        id: NEW,
        name: 'New two',
        error: 'timed out (the earlier one was kept)',
      },
    ]);
  });

  it("a delete that fails after it took the old one, whose replacement is refused: it's put back", async () => {
    const pack = compendium({ _id: OLD, name: 'Old' });
    const { remove } = pack;
    pack.remove = async (ids) => {
      await remove(ids);
      throw new Error('timed out');
    };
    const out = await write(pack, [{ _id: OLD, name: 'Bad', bad: 'skips' }]);
    expect(pack.store.get(OLD)?.name).toBe('Old');
    expect(out.failed[0].error).toContain('the earlier one was kept');
  });

  it("what's there under the id isn't the old one: that one is lost", async () => {
    const pack = compendium({ _id: OLD, name: 'Old' });
    pack.create = async ([doc]) => {
      // Taken, or half of it, and then an error.
      if (!pack.store.has(OLD)) pack.store.set(OLD, { ...doc, name: 'Half' });
      throw new Error('hook failed');
    };
    const out = await write(pack, [{ _id: OLD, name: 'New' }]);
    expect(out.failed).toEqual([
      expect.objectContaining({ id: OLD, lost: true }),
    ]);
  });

  it("says it isn't known when it can't look whether the old one is there", async () => {
    const pack = compendium({ _id: OLD, name: 'Old' });
    const { load } = pack;
    let looks = 0;
    pack.load = async (ids) => {
      if (looks++) throw new Error('offline');
      return load(ids);
    };
    pack.create = () => Promise.reject(new Error('offline'));
    const out = await write(pack, [{ _id: OLD, name: 'New' }]);
    expect(out.failed).toEqual([
      {
        id: OLD,
        name: 'New',
        error:
          "offline (it isn't known whether the earlier one is still there)",
      },
    ]);
  });

  it('reports a new document Foundry skips', async () => {
    const out = await write(compendium(), [
      { _id: NEW, name: 'Broken', bad: 'skips' },
    ]);
    expect(out.written).toBe(0);
    expect(out.failed.map((f: { name: string }) => f.name)).toEqual(['Broken']);
  });

  it('deletes nothing when the old documents cannot be read first', async () => {
    const pack = compendium({ _id: OLD, name: 'Old' });
    pack.load = async () => {
      throw new Error('offline');
    };
    await expect(write(pack, [{ _id: OLD, name: 'New' }])).rejects.toThrow(
      'offline',
    );
    expect(pack.store.get(OLD)?.name).toBe('Old');
  });
});

describe('linkedItem', () => {
  const flagged = (keep: string[]) => ({
    _id: 'dddddddddddddddd',
    name: 'Cutlass',
    type: 'weapon',
    system: {
      description: { value: '<p>The stat block.</p>' },
      activities: { a: { type: 'attack' } },
      quantity: 2,
      equipped: true,
      type: { value: 'natural' },
    },
    flags: {
      'foundry-homebrew-bridge': {
        compendiumSource: 'Compendium.x.Item.cutlass',
        keep,
        exporter: 'monster@1',
      },
    },
  });
  const source = {
    _id: 'eeeeeeeeeeeeeeee',
    name: 'Cutlass',
    type: 'weapon',
    folder: 'ffffffffffffffff',
    system: {
      description: { value: '<p>A curved blade.</p>' },
      activities: { b: { type: 'attack' } },
      quantity: 1,
      type: { value: 'martialM' },
      damage: { base: { number: 1, denomination: 6 } },
    },
  };

  it("copies the compendium item, keeping the export's id and what it lists", () => {
    const out = linkedItem(
      flagged(['system.description', 'system.activities']),
      source,
    );
    expect(out._id).toBe('dddddddddddddddd');
    expect(out.folder).toBeUndefined();
    expect(out.system.type).toEqual({ value: 'martialM' });
    expect(out.system.damage.base).toEqual({ number: 1, denomination: 6 });
    expect(out.system.description.value).toBe('<p>The stat block.</p>');
    expect(out.system.activities).toEqual({ a: { type: 'attack' } });
    expect(out.system.quantity).toBe(2);
    expect(out._stats).toEqual({
      compendiumSource: 'Compendium.x.Item.cutlass',
    });
    expect(out.flags['foundry-homebrew-bridge']).toEqual({
      exporter: 'monster@1',
    });
  });

  it("writes the export's own item when the compendium's is gone", () => {
    const out = linkedItem(flagged([]), null);
    expect(out.system.type).toEqual({ value: 'natural' });
    expect(out.flags['foundry-homebrew-bridge']).toEqual({
      exporter: 'monster@1',
    });
  });
});

describe('the sidebar folder', () => {
  it('cleans the path an export asks for', () => {
    expect(folderPath('  Tide Guide ')).toEqual(['Tide Guide']);
    expect(folderPath(['Homebrew', '', ' Tide Guide'])).toEqual([
      'Homebrew',
      'Tide Guide',
    ]);
    expect(folderPath(['A', 'B', 'C', 'D', 'E'])).toEqual(['A', 'B', 'C', 'D']);
    expect(folderPath(null)).toEqual([]);
    expect(folderKey(['Homebrew', 'Tide Guide'])).toBe('homebrew/tide guide');
  });

  const folders = [
    { id: 'mine', name: 'Tide Guide', folder: null },
    {
      id: 'made',
      name: 'Renamed by the GM',
      folder: 'mine',
      key: 'reef atlas',
    },
    { id: 'nested', name: 'Tide Guide', folder: 'other' },
  ];

  it('finds the folder it made, even renamed or moved', () => {
    expect(
      findSidebarFolder(folders, {
        name: 'Reef Atlas',
        parent: null,
        key: 'reef atlas',
      }),
    ).toBe('made');
  });

  it('else uses a folder of that name in the same place', () => {
    expect(
      findSidebarFolder(folders, {
        name: 'tide guide',
        parent: null,
        key: 'tide guide',
      }),
    ).toBe('mine');
    expect(
      findSidebarFolder(folders, {
        name: 'Tide Guide',
        parent: 'nowhere',
        key: 'x/tide guide',
      }),
    ).toBeUndefined();
  });

  it('places a compendium unless the GM put it somewhere', () => {
    const at = { isNew: false, exists: true, ours: false, target: 'F' };
    expect(placePack({ ...at, isNew: true, current: 'G' })).toBe(true);
    expect(placePack({ ...at, current: undefined })).toBe(true);
    expect(placePack({ ...at, current: 'F' })).toBe(false);
    // Taken out of its folder, or put in one of the GM's own: stays.
    expect(placePack({ ...at, current: null })).toBe(false);
    expect(placePack({ ...at, current: 'G' })).toBe(false);
    // Its folder was deleted, or it's the book's own: moves.
    expect(placePack({ ...at, current: 'G', exists: false })).toBe(true);
    expect(placePack({ ...at, current: 'G', ours: true })).toBe(true);
  });
});

describe('folders inside a compendium', () => {
  const folder = (id: string, name: string, parent: string | null = null) => ({
    _id: id,
    name,
    type: 'Item',
    folder: parent,
    sorting: 'a',
    sort: 100000,
    color: null,
  });

  it('makes new folders level by level, parents first', () => {
    const plan = planFolders(
      new Map(),
      [
        folder('AAAAAAAAAAAAAAAA', 'Wizard'),
        folder('BBBBBBBBBBBBBBBB', 'Subclass Features', 'AAAAAAAAAAAAAAAA'),
        folder('CCCCCCCCCCCCCCCC', 'Evoker', 'BBBBBBBBBBBBBBBB'),
        folder('DDDDDDDDDDDDDDDD', 'Cleric'),
      ],
      'Item',
    );
    expect(
      plan.create.map((level) =>
        level.map((f) => (f as { name: string }).name),
      ),
    ).toEqual([['Wizard', 'Cleric'], ['Subclass Features'], ['Evoker']]);
    expect(plan.update).toEqual([]);
    expect(plan.refused).toEqual([]);
  });

  it('updates only what changed in folders already there', () => {
    const existing = new Map<string, object>([
      [
        'AAAAAAAAAAAAAAAA',
        { ...folder('AAAAAAAAAAAAAAAA', 'Renamed'), flags: {} },
      ],
      ['BBBBBBBBBBBBBBBB', folder('BBBBBBBBBBBBBBBB', 'Cantrips')],
    ]);
    const plan = planFolders(
      existing,
      [
        folder('AAAAAAAAAAAAAAAA', 'Wizard'),
        folder('BBBBBBBBBBBBBBBB', 'Cantrips'),
      ],
      'Item',
    );
    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([{ _id: 'AAAAAAAAAAAAAAAA', name: 'Wizard' }]);
  });

  it('refuses a folder with no parent, too deep, of another type or with no id', () => {
    const existing = new Map<string, object>([
      ['AAAAAAAAAAAAAAAA', folder('AAAAAAAAAAAAAAAA', 'One')],
      [
        'BBBBBBBBBBBBBBBB',
        folder('BBBBBBBBBBBBBBBB', 'Two', 'AAAAAAAAAAAAAAAA'),
      ],
      [
        'CCCCCCCCCCCCCCCC',
        folder('CCCCCCCCCCCCCCCC', 'Three', 'BBBBBBBBBBBBBBBB'),
      ],
    ]);
    const plan = planFolders(
      existing,
      [
        folder('DDDDDDDDDDDDDDDD', 'Orphan', 'ZZZZZZZZZZZZZZZZ'),
        folder('EEEEEEEEEEEEEEEE', 'Four', 'CCCCCCCCCCCCCCCC'),
        { ...folder('FFFFFFFFFFFFFFFF', 'Actors'), type: 'Actor' },
        { name: 'No id' },
      ],
      'Item',
    );
    expect(plan.create).toEqual([]);
    expect(plan.refused.map((r: { name: string }) => r.name)).toEqual([
      'Orphan',
      'Four',
      'Actors',
      'No id',
    ]);
  });

  it("drops a document's folder when the compendium hasn't got it", () => {
    const docs = dropMissingFolders(
      [
        { _id: 'AAAAAAAAAAAAAAAA', name: 'In', folder: 'FFFFFFFFFFFFFFFF' },
        { _id: 'BBBBBBBBBBBBBBBB', name: 'Lost', folder: 'GGGGGGGGGGGGGGGG' },
        { _id: 'CCCCCCCCCCCCCCCC', name: 'Loose' },
      ],
      new Set(['FFFFFFFFFFFFFFFF']),
    );
    expect(docs.map((d: { folder?: string }) => d.folder ?? null)).toEqual([
      'FFFFFFFFFFFFFFFF',
      null,
      null,
    ]);
    expect('folder' in docs[1]).toBe(false);
  });
});
