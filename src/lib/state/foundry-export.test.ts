/**
 * Export to Foundry, end to end with a fake world: the file is read, the
 * world's capabilities shape the documents, each type's compendium is opened
 * and the documents are written in batches, and a second export replaces the
 * first instead of adding copies. The fake world plans writes with the bridge
 * module's own lib/write.js, so the two sides can't disagree.
 */
import { describe, it, expect, vi } from 'vitest';
import { planWrite } from '../../../foundry-homebrew-bridge/scripts/lib/write.js';

vi.mock('#lib/api/index.ts', () => ({
  getFoundryWorldInfo: vi.fn(),
  getItemPrices: vi.fn(),
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
}));

const { manualStepsJournal, planFoundryExport, runFoundryExport, sidebarFolder, withParts } =
  await import('../foundry-export.ts');

const spell = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  source: 'TestBook',
  level: 1,
  school: 'V',
  subschools: ['blighted'],
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: ['A creature within range takes {@damage 1d6} fire damage.'],
  ...extra,
});

const brew = {
  _meta: {
    sources: [{ json: 'TestBook', abbreviation: 'TB', full: 'Test Book' }],
  },
  spell: Array.from({ length: 30 }, (_, i) => spell(`Spark ${i + 1}`)),
  monster: [{ name: 'Not yet' }],
};

/** The dnd5e Item types the fake world's system has. */
const ITEM_TYPES = ['spell', 'class', 'subclass', 'feat'];

/** A world with one compendium store, writing the way the bridge does. */
function fakeWorld(spellProperties: string[]) {
  const packs = new Map<string, Map<string, Record<string, unknown>>>();
  const writes: number[] = [];
  return {
    packs,
    writes,
    io: {
      read: async () => structuredClone(brew),
      worldInfo: async () => ({ spellProperties, statuses: ['prone'] }),
      openPack: async (
        _c: string,
        label: string,
        _d: string,
        clear: boolean,
      ) => {
        const existed = packs.has(label);
        const cleared = clear && existed ? packs.get(label)!.size : 0;
        if (!existed || clear) packs.set(label, new Map());
        return { pack: label, label, existed, cleared };
      },
      writePack: async (
        _c: string,
        pack: string,
        documents: Record<string, unknown>[],
      ) => {
        const store = packs.get(pack)!;
        const plan = planWrite(new Set(store.keys()), documents, ITEM_TYPES);
        for (const d of [...plan.replace, ...plan.create]) store.set(d._id, d);
        writes.push(documents.length);
        return {
          written: plan.replace.length + plan.create.length,
          replaced: plan.replace.length,
          failed: plan.refused,
        };
      },
    },
  };
}

describe('Export to Foundry', () => {
  it('plans what a file can export and where it goes', async () => {
    const plan = await planFoundryExport('test.json', async () => brew);
    expect(plan.title).toBe('Test Book');
    expect(plan.choices).toEqual([
      {
        key: 'spell',
        label: 'Spells',
        count: 30,
        supported: true,
        packLabel: 'Spells',
      },
      {
        key: 'monster',
        label: 'Creatures',
        count: 1,
        supported: true,
        packLabel: 'Creatures',
      },
    ]);
  });

  it('writes in batches with progress, then replaces in place on a second export', async () => {
    const world = fakeWorld(['vocal', 'blighted']);
    const steps: string[] = [];
    const req = {
      file: 'test.json',
      clientId: 'c1',
      packs: { spell: 'My spells' },
      clear: false,
      onProgress: (p: { step: string }) => steps.push(p.step),
    };
    const first = await runFoundryExport(req, world.io as never);
    expect(first.packs).toMatchObject([
      {
        key: 'spell',
        packLabel: 'My spells',
        existed: false,
        documents: 30,
        written: 30,
        replaced: 0,
        failed: [],
      },
    ]);
    expect(world.writes).toEqual([25, 5]);
    expect(steps[0]).toBe('Reading the file');
    expect(steps.at(-1)).toBe('Done');
    // The world's own property made it in.
    const stored = [...world.packs.get('My spells')!.values()][0] as {
      system: { properties: string[] };
    };
    expect(stored.system.properties).toEqual(['vocal', 'blighted']);

    const second = await runFoundryExport(req, world.io as never);
    expect(second.packs[0]).toMatchObject({
      existed: true,
      written: 30,
      replaced: 30,
    });
    expect(world.packs.get('My spells')!.size).toBe(30);
  });

  it('leaves out a property the world lacks, and can empty the compendium first', async () => {
    const world = fakeWorld(['vocal']);
    await runFoundryExport(
      { file: 'f', clientId: 'c', packs: { spell: 'P' }, clear: false },
      world.io as never,
    );
    const stored = [...world.packs.get('P')!.values()][0] as {
      system: { properties: string[] };
    };
    expect(stored.system.properties).toEqual(['vocal']);
    const again = await runFoundryExport(
      { file: 'f', clientId: 'c', packs: { spell: 'P' }, clear: true },
      world.io as never,
    );
    expect(again.packs[0]).toMatchObject({
      existed: true,
      cleared: 30,
      replaced: 0,
      written: 30,
    });
  });

  describe('emptying a compendium', () => {
    const req = {
      file: 'f',
      clientId: 'c',
      packs: { spell: 'P' },
      clear: true,
    };

    it('leaves it as it was when the build fails', async () => {
      const world = fakeWorld(['vocal']);
      await runFoundryExport(req, world.io as never);
      const onProgress = (p: { step: string }) => {
        if (p.step === 'Building documents') throw new Error('build failed');
      };
      await expect(
        runFoundryExport({ ...req, onProgress }, world.io as never),
      ).rejects.toThrow('build failed');
      expect(world.packs.get('P')!.size).toBe(30);
    });

    it('leaves it as it was when none of its entries could be built', async () => {
      const world = fakeWorld(['vocal']);
      await runFoundryExport(req, world.io as never);
      const lost = { name: 'Lost', source: 'TestBook' };
      const copy = { ...lost, _copy: { name: 'Gone', source: 'Nowhere' } };
      const out = await runFoundryExport(req, {
        ...world.io,
        read: async () => ({ _meta: brew._meta, spell: [copy] }),
      } as never);
      expect(out.failed.map((f) => f.name)).toEqual(['Lost']);
      expect(out.packs[0]).toMatchObject({ cleared: 0, written: 0 });
      expect(world.packs.get('P')!.size).toBe(30);
    });
  });

  it('opens a compendium before building, so a class links to its features there', async () => {
    const world = fakeWorld(['vocal']);
    const classBrew = {
      _meta: brew._meta,
      class: [
        {
          name: 'Tidewarden',
          source: 'TestBook',
          hd: { number: 1, faces: 8 },
          classFeatures: ['Undertow|Tidewarden|TestBook|1'],
        },
      ],
      classFeature: [
        {
          name: 'Undertow',
          source: 'TestBook',
          className: 'Tidewarden',
          classSource: 'TestBook',
          level: 1,
          entries: ['You pull a creature toward you.'],
        },
      ],
    };
    const io = { ...world.io, read: async () => structuredClone(classBrew) };
    const plan = await planFoundryExport('c.json', io.read);
    expect(plan.choices).toEqual([
      {
        key: 'class',
        label: 'Classes',
        count: 1,
        supported: true,
        packLabel: 'Classes',
      },
    ]);
    const out = await runFoundryExport(
      {
        file: 'c.json',
        clientId: 'c',
        packs: { class: 'My classes' },
        clear: false,
      },
      io as never,
    );
    expect(out.packs[0]).toMatchObject({
      documents: 2,
      written: 2,
      failed: [],
    });
    const stored = [...world.packs.get('My classes')!.values()] as {
      _id: string;
      type: string;
      system: {
        advancement?: Record<
          string,
          { type: string; configuration: { items?: { uuid: string }[] } }
        >;
      };
    }[];
    const cls = stored.find((d) => d.type === 'class')!;
    const feat = stored.find((d) => d.type === 'feat')!;
    const grant = Object.values(cls.system.advancement!).find(
      (a) => a.type === 'ItemGrant',
    )!;
    // The fake world's pack id is its label.
    expect(grant.configuration.items![0].uuid).toBe(
      `Compendium.My classes.Item.${feat._id}`,
    );
  });
});

describe("Export to Foundry: items a feature brings along", () => {
  const reefBrew = {
    _meta: brew._meta,
    feat: [{ name: 'Reef Kin', source: 'TestBook', category: 'G', entries: ['You grow shells.'] }],
    foundryFeat: [
      {
        name: 'Reef Kin',
        source: 'TestBook',
        subEntities: { item: [{ name: 'Shell Plate', source: 'TestBook', type: 'G', rarity: 'none' }] },
      },
    ],
  };
  const send = async (only?: string) => {
    const world = fakeWorld(['vocal']);
    const written: string[] = [];
    const io = {
      ...world.io,
      read: async () => structuredClone(reefBrew),
      writePack: async (_c: string, pack: string, documents: { name: string }[]) => {
        written.push(...documents.map((d) => `${pack}: ${d.name}`));
        return { written: documents.length, replaced: 0, failed: [] };
      },
    };
    const plan = await planFoundryExport('r.json', io.read);
    const packs = Object.fromEntries(
      plan.choices.filter((c) => !only || c.key === only).map((c) => [c.key, c.packLabel]),
    );
    const out = await runFoundryExport({ file: 'r.json', clientId: 'c', packs, clear: false }, io as never);
    return { plan, written, out };
  };

  it('plans and sends them, in a file with no items of its own', async () => {
    const { plan, written, out } = await send();
    expect(plan.choices.map((c) => [c.key, c.count])).toEqual([['item', 1], ['feat', 1]]);
    expect(written.sort()).toEqual(['Feats: Reef Kin', 'Items: Shell Plate']);
    expect(out.warnings).toEqual([]);
  });

  it("says so when Items isn't part of the send", async () => {
    const { written, out } = await send('feat');
    expect(written).toEqual(['Feats: Reef Kin']);
    expect(out.warnings).toEqual([expect.stringMatching(/^Items aren't part of this send.*Shell Plate\.$/)]);
  });
});

describe('Export to Foundry with accepted intake results', () => {
  const req = { file: 'f', clientId: 'c', packs: { spell: 'P' }, clear: false };

  it('stops before touching the world when they cannot be read', async () => {
    const world = fakeWorld(['vocal']);
    const intake = async () => {
      throw new Error('overlay.json: not JSON');
    };
    await expect(
      runFoundryExport(req, { ...world.io, intake } as never),
    ).rejects.toThrow('overlay.json: not JSON');
    expect(world.packs.size).toBe(0);
  });

  it('names the ones whose record the file no longer has', async () => {
    const world = fakeWorld(['vocal']);
    const id = 'spell|renamed since|testbook';
    const key = { prop: 'spell', name: 'Renamed Since', source: 'TestBook' };
    const intake = async () => ({ version: 1, records: { [id]: { id, key } } });
    const out = await runFoundryExport(req, { ...world.io, intake } as never);
    expect(out.intakeMissing).toEqual([id]);
    expect(out.packs[0].written).toBe(30);
  });
});

describe('Export to Foundry with Lists > Prices', () => {
  it('prices a magic item with no price by its rarity when that is on', async () => {
    const written: Record<string, unknown>[] = [];
    const io = {
      read: async () => ({
        _meta: {
          sources: [
            { json: 'TestBook', abbreviation: 'TB', full: 'Test Book' },
          ],
        },
        item: [
          {
            name: 'Ring of Testing',
            source: 'TestBook',
            type: 'RG',
            rarity: 'rare',
            entries: ['A plain test ring.'],
          },
        ],
      }),
      prices: async () => ({
        rows: [],
        rarity: { enabled: true, gp: { rare: 4000 }, consumable: 0.5 },
      }),
      worldInfo: async () => ({}),
      openPack: async (_c: string, label: string) => ({
        pack: label,
        label,
        existed: false,
        cleared: 0,
      }),
      writePack: async (
        _c: string,
        _p: string,
        documents: Record<string, unknown>[],
      ) => {
        written.push(...documents);
        return { written: documents.length, replaced: 0, failed: [] };
      },
    };
    await runFoundryExport(
      {
        file: 'test.json',
        clientId: 'c1',
        packs: { item: 'Items' },
        clear: false,
      },
      io as never,
    );
    expect(written).toMatchObject([
      {
        name: 'Ring of Testing',
        system: { price: { value: 4000, denomination: 'gp' } },
      },
    ]);
  });
});

describe('Export to Foundry: what it went without', () => {
  const req = { file: 'f', clientId: 'c', packs: { spell: 'P' }, clear: false };
  /** Everything an export reads beside the file, all readable. */
  const readable = () => ({
    ...fakeWorld(['vocal']).io,
    prices: async () => ({ rows: [] }),
    siteFiles: async () => ({ files: [], complete: true }),
    layout: async () => ({ parentFolder: '', colors: false }),
  });
  const fail = (what: string) => async () => {
    throw new Error(`${what}: not JSON`);
  };

  it('says nothing on a normal export', async () => {
    const out = await runFoundryExport(req, readable() as never);
    expect(out.warnings).toEqual([]);
    expect(out.packs[0].written).toBe(30);
  });

  it.each([
    ['Lists > Prices', { prices: fail('item-prices.json') }, /Lists > Prices/],
    [
      'the official site data',
      { siteFiles: async () => ({ files: [], complete: false }) },
      /official site data/,
    ],
    ['the export settings', { layout: fail('hbm-config.json') }, /Settings → Foundry export/],
  ])('says once when %s could not be read, and still exports', async (_, broken, said) => {
    const out = await runFoundryExport(req, { ...readable(), ...broken } as never);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatch(said);
    expect(out.packs[0].written).toBe(30);
  });
});

describe('Export to Foundry into folders', () => {
  /** The fake world, with a bridge that makes folders (or an older one). */
  function foldersWorld(makesFolders: boolean) {
    const world = fakeWorld(['vocal']);
    const asked: string[][] = [];
    const sent: number[] = [];
    const io = {
      ...world.io,
      openPack: async (
        c: string,
        label: string,
        d: string,
        clear: boolean,
        folder: string[] = [],
      ) => {
        asked.push(folder);
        const opened = await world.io.openPack(c, label, d, clear);
        if (!makesFolders) return opened;
        return {
          ...opened,
          makesFolders: true,
          ...(folder.length && {
            folder: {
              path: folder,
              created: 1,
              moved: true,
              in: folder.at(-1),
            },
          }),
        };
      },
      writePack: async (
        c: string,
        pack: string,
        documents: Record<string, unknown>[],
        folders?: Record<string, unknown>[],
      ) => {
        sent.push(folders?.length ?? 0);
        return world.io.writePack(c, pack, documents);
      },
    };
    return { world, io, asked, sent };
  }
  const req = {
    file: 'test.json',
    clientId: 'c1',
    packs: { spell: 'My spells' },
    clear: false,
  };

  it("asks for the file's title as the sidebar folder, or the one named, or none", () => {
    expect(sidebarFolder(undefined, 'Test Book')).toEqual(['Test Book']);
    expect(sidebarFolder(' Homebrew ', 'Test Book')).toEqual(['Homebrew']);
    expect(sidebarFolder(['Homebrew', 'Test Book'], 'x')).toEqual([
      'Homebrew',
      'Test Book',
    ]);
    expect(sidebarFolder(null, 'Test Book')).toEqual([]);
    expect(sidebarFolder('', 'Test Book')).toEqual([]);
  });

  it('puts the compendia in the folder and sends their folders with the first batch', async () => {
    const { world, io, asked, sent } = foldersWorld(true);
    const out = await runFoundryExport(req, io as never);
    expect(asked).toEqual([['Test Book']]);
    expect(out.packs[0]).toMatchObject({
      folder: { path: ['Test Book'], moved: true },
      // Every spell is 1st level.
      folders: 1,
    });
    expect(sent).toEqual([1, 0]);
    const stored = [...world.packs.get('My spells')!.values()];
    expect(stored.every((d) => typeof d.folder === 'string')).toBe(true);
  });

  it('sorts nothing into folders for a bridge that cannot make them', async () => {
    const { world, io, sent } = foldersWorld(false);
    const out = await runFoundryExport(
      { ...req, folder: ['Homebrew', 'Mine'] },
      io as never,
    );
    expect(out.packs[0]).toMatchObject({ folders: 0 });
    expect(out.packs[0].folder).toBeUndefined();
    expect(sent).toEqual([0, 0]);
    const stored = [...world.packs.get('My spells')!.values()];
    expect(stored.some((d) => 'folder' in d)).toBe(false);
  });
});

describe('Export to Foundry: compendium layout (bridge 1.16.0)', () => {
  /** The fake world, recording what each packOpen asked for. */
  function layoutWorld(layout?: Record<string, unknown>) {
    const world = fakeWorld(['vocal']);
    const opens: { label: string; folder: string[]; options: Record<string, unknown> }[] = [];
    const sentFolders: Record<string, unknown>[][] = [];
    const io = {
      ...world.io,
      ...(layout && { layout: async () => layout }),
      openPack: async (
        c: string,
        label: string,
        d: string,
        clear: boolean,
        folder: string[] = [],
        options: Record<string, unknown> = {},
      ) => {
        opens.push({ label, folder, options });
        return {
          ...(await world.io.openPack(c, label, d, clear)),
          makesFolders: true,
          layout: true,
          ...(label === 'Books' && { reload: true }),
        };
      },
      writePack: async (
        c: string,
        pack: string,
        documents: Record<string, unknown>[],
        folders?: Record<string, unknown>[],
      ) => {
        if (folders) sentFolders.push(folders);
        return world.io.writePack(c, pack, documents);
      },
    };
    return { world, io, opens, sentFolders };
  }
  const req = {
    file: 'test.json',
    clientId: 'c1',
    packs: { spell: 'Spells' },
    clear: false,
  };

  it('asks for the compendium by source and key, with its short label', async () => {
    const { io, opens } = layoutWorld();
    await runFoundryExport(req, io as never);
    expect(opens).toEqual([
      {
        label: 'Spells',
        folder: ['Test Book'],
        options: { source: 'TestBook', key: 'spell' },
      },
    ]);
  });

  it("asks for the folder name the page gives, and renames the book's folder", async () => {
    const { io, opens } = layoutWorld({ parentFolder: 'Homebrew', colors: false });
    await runFoundryExport({ ...req, folderName: ' Tide Notes ', manualSteps: [{ name: 'A', notes: ['b'] }] }, io as never);
    expect(opens.map((o) => o.folder)).toEqual([['Homebrew', 'Tide Notes'], ['Homebrew', 'Tide Notes']]);
    expect(opens.every((o) => o.options.renameFolder)).toBe(true);
    opens.length = 0;
    await runFoundryExport({ ...req, folderName: '' }, io as never);
    expect(opens[0]).toMatchObject({ folder: ['Homebrew', 'Test Book'] });
    expect(opens[0].options).not.toHaveProperty('renameFolder');
  });

  it("doesn't say the Manual Steps journal is there when Foundry refused it", async () => {
    const { io } = layoutWorld();
    const { writePack } = io;
    const refusing = {
      ...io,
      writePack: async (c: string, pack: string, documents: Record<string, unknown>[]) =>
        'pages' in documents[0] ? { written: 0, replaced: 0, failed: [{ name: 'A', error: 'no' }] } : writePack(c, pack, documents as never),
    };
    const steps = { ...req, manualSteps: [{ name: 'A', notes: ['b'] }] };
    expect(await runFoundryExport(steps, io as never)).toMatchObject({ manualSteps: true, warnings: [] });
    const out = await runFoundryExport(steps, refusing as never);
    expect(out.manualSteps).toBeUndefined();
    expect(out.warnings).toEqual([expect.stringContaining("journal couldn't be written")]);
  });

  it('gives each file of a book its own Manual Steps journal, the same one each time', () => {
    const journal = (file: string) => manualStepsJournal([{ name: 'A', notes: ['b'] }], 'TestBook', file);
    const spells = journal('Me; Tide Spells.json');
    expect(spells).toMatchObject({ _id: expect.stringMatching(/^[a-zA-Z0-9]{16}$/), name: 'Manual Steps: Tide Spells' });
    expect(journal('Me; Tide Spells.json')).toEqual(spells);
    expect(journal('Me; Tide Creatures.json')._id).not.toBe(spells._id);
  });

  it('keeps a label the dialog named', async () => {
    const { io, opens } = layoutWorld();
    await runFoundryExport({ ...req, packs: { spell: 'Sparks' } }, io as never);
    expect(opens[0]).toMatchObject({ label: 'Sparks', options: { source: 'TestBook' } });
  });

  it('nests the book in the parent folder, coloured, with the spell levels shaded', async () => {
    const { io, opens, sentFolders } = layoutWorld({
      parentFolder: 'Homebrew Manager',
      colors: true,
    });
    await runFoundryExport(req, io as never);
    expect(opens[0].folder).toEqual(['Homebrew Manager', 'Test Book']);
    expect(opens[0].options.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(sentFolders[0][0].color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('colours nothing with colours off', async () => {
    const { io, opens, sentFolders } = layoutWorld({ parentFolder: '', colors: false });
    await runFoundryExport(req, io as never);
    expect(opens[0].options.color).toBeUndefined();
    expect(sentFolders[0][0].color).toBeNull();
  });

  it('writes a deck with its cards, which the dialog never lists alone', async () => {
    expect(withParts({ deck: 'Decks' })).toEqual({ deck: 'Decks', card: 'Cards' });
    expect(withParts({ deck: 'Decks', card: 'Our cards' })).toEqual({
      deck: 'Decks',
      card: 'Our cards',
    });
    expect(withParts({ spell: 'Spells' })).toEqual({ spell: 'Spells' });
    const deckBrew = {
      _meta: brew._meta,
      deck: [{ name: 'Test Deck', source: 'TestBook', cards: [] }],
    };
    const plan = await planFoundryExport('d.json', async () => deckBrew);
    expect(plan.choices.map((c) => c.key)).toEqual(['deck']);
  });

  it("marks a book's compendium as a book, and says Foundry must reload to show it", async () => {
    const bookBrew = {
      _meta: brew._meta,
      book: [{ name: 'Test Book', id: 'TestBook', source: 'TestBook', contents: [] }],
      bookData: [{ id: 'TestBook', source: 'TestBook', data: [] }],
    };
    const { io, opens } = layoutWorld();
    const out = await runFoundryExport(
      { ...req, packs: { book: 'Books' } },
      { ...io, read: async () => structuredClone(bookBrew) } as never,
    ).catch(() => null);
    expect(opens[0].options).toEqual({
      source: 'TestBook',
      key: 'book',
      flags: { dnd5e: { display: 'table-of-contents' } },
    });
    if (out?.packs[0]) expect(out.packs[0].reload).toBe(true);
  });
});

describe('Export to Foundry: item pictures (bridge 1.17.0)', () => {
  const ring = (name: string, file: string) => ({
    item: {
      name,
      source: 'TestBook',
      type: 'RG',
      rarity: 'rare',
      entries: ['A ring.'],
      hasFluffImages: true,
    },
    fluff: {
      name,
      source: 'TestBook',
      images: [
        { type: 'image', href: { type: 'external', url: `https://art.example.com/${file}` } },
      ],
    },
  });
  const rings = [ring('Moss Ring', 'moss.png'), ring('Fern Ring', 'fern.webp')];
  const ringBrew = {
    ...brew,
    item: rings.map((r) => r.item),
    itemFluff: rings.map((r) => r.fluff),
  };
  const req = { file: 'f', clientId: 'c1', packs: { item: 'Items' }, clear: false };

  /** The fake world, taking every document, noting the order of things. */
  function pictureWorld(features: string[]) {
    const log: string[] = [];
    const written: Record<string, unknown>[] = [];
    const asked: string[] = [];
    const io = {
      ...fakeWorld(['vocal']).io,
      read: async () => structuredClone(ringBrew),
      writePack: async (_c: string, _p: string, documents: Record<string, unknown>[]) => {
        log.push('write');
        written.push(...documents);
        return { written: documents.length, replaced: 0, failed: [] };
      },
      pictures: {
        bridgeFeatures: async () => features,
        copyPictures: async (_c: string, pictures: { url: string; path: string }[]) => {
          log.push('copy');
          asked.push(...pictures.map((p) => p.url));
          const [good, bad] = pictures;
          return {
            copied: [good.path],
            present: [],
            failed: [{ name: bad.path, error: 'its site answered 404' }],
            left: [],
          };
        },
      },
    };
    return { io, log, written, asked };
  }
  const icons = (docs: Record<string, unknown>[]) =>
    Object.fromEntries(docs.map((d) => [d.name, d.img]));

  it('copies them before writing, and sets the icon only where the copy worked', async () => {
    const { io, log, written, asked } = pictureWorld(['pictureCopy']);
    const steps: string[] = [];
    const out = await runFoundryExport(
      { ...req, onProgress: (p) => steps.push(p.step) },
      io as never,
    );
    expect(log).toEqual(['copy', 'write']);
    expect(asked).toEqual([
      'https://art.example.com/moss.png',
      'https://art.example.com/fern.webp',
    ]);
    const img = icons(written);
    expect(img['Moss Ring']).toMatch(/^assets\/item-imports\/moss-[a-z0-9]+\.png$/);
    expect(String(img['Fern Ring'])).not.toMatch(/item-imports/);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatch(/Fern Ring \(its site answered 404\)/);
    expect(steps).toContain('Copying item pictures');
  });

  it('exports without them to an older bridge, saying so once', async () => {
    const { io, log, written } = pictureWorld(['packWrite']);
    const out = await runFoundryExport(req, io as never);
    expect(log).toEqual(['write']);
    expect(written).toHaveLength(2);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatch(/1\.17\.0/);
  });

  it('copies none for types that are not exported', async () => {
    const { io, asked } = pictureWorld(['pictureCopy']);
    const out = await runFoundryExport({ ...req, packs: { spell: 'Spells' } }, io as never);
    expect(asked).toEqual([]);
    expect(out.warnings).toEqual([]);
  });
});

describe('Export to Foundry: only what was chosen', () => {
  const ember = { name: 'Ember Wisp', source: 'TestBook', size: ['T'], type: 'elemental', alignment: ['N'], ac: [12], hp: { average: 3, formula: '1d6' }, speed: { walk: 30 }, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, passive: 10, cr: '0', trait: [{ name: 'Lit', entries: ['It knows {@spell Spark 1|TestBook}.'] }] };
  const book = { _meta: brew._meta, spell: [spell('Spark 1'), spell('Spark 2', { level: 2 }), spell('Spark 3', { level: 3 })], monster: [ember] };
  type Packs = { key: string; documents: { name: string; data: Record<string, unknown> }[] }[];
  const named = (...names: string[]) => (packs: Packs) =>
    new Set(packs.flatMap((p) => p.documents.filter((d) => names.includes(d.name)).map((d) => `${p.key}|${String(d.data._id)}`)));
  const all = (packs: Packs) => new Set(packs.flatMap((p) => p.documents.map((d) => `${p.key}|${String(d.data._id)}`)));

  function world() {
    const opens: string[] = [];
    const written: Record<string, Record<string, unknown>[]> = {};
    const folders: Record<string, { name: string; color: string | null }[]> = {};
    const io = {
      read: async () => structuredClone(book) as Record<string, unknown>,
      worldInfo: async () => ({ spellProperties: ['vocal'], statuses: [] }),
      layout: async () => ({ parentFolder: '', colors: true }),
      openPack: async (_c: string, label: string, _d: string, _clear: boolean, _f: unknown, o: { key: string }) => {
        opens.push(o.key);
        return { pack: `world.${o.key}`, label, existed: false, cleared: 0, makesFolders: true };
      },
      writePack: async (_c: string, pack: string, documents: Record<string, unknown>[], made?: { name: string; color: string | null }[]) => {
        (written[pack] ??= []).push(...documents);
        if (made) folders[pack] = made;
        return { written: documents.length, replaced: 0, failed: [] };
      },
    };
    return { io, opens, written, folders };
  }
  const packs = { spell: 'Spells', monster: 'Creatures' };
  const req = { file: 'f', clientId: 'c', packs, clear: false };

  it('writes that and opens no other compendium', async () => {
    const w = world();
    const out = await runFoundryExport({ ...req, choose: named('Spark 2') } as never, w.io as never);
    expect(w.opens).toEqual(['spell']);
    expect(Object.values(w.written).flat().map((d) => d.name)).toEqual(['Spark 2']);
    expect(out.packs.map((p) => [p.key, p.documents])).toEqual([['spell', 1]]);
    expect(out.warnings).toEqual([]);
  });

  it('writes the same as ever when everything is chosen', async () => {
    const [usual, chosen] = [world(), world()];
    await runFoundryExport(req, usual.io as never);
    await runFoundryExport({ ...req, choose: all } as never, chosen.io as never);
    expect(chosen.written).toEqual(usual.written);
    expect(chosen.folders).toEqual(usual.folders);
  });

  it('makes only the folders it uses, in the colours of a whole send', async () => {
    const [usual, one] = [world(), world()];
    await runFoundryExport(req, usual.io as never);
    await runFoundryExport({ ...req, choose: named('Spark 3') } as never, one.io as never);
    const third = usual.folders['world.spell'].find((f) => f.name === '3rd Level');
    expect(third?.color).toMatch(/^#/);
    expect(one.folders['world.spell']).toEqual([third]);
  });

  it('links to what an earlier send made', async () => {
    const [known, unknown] = [world(), world()];
    await runFoundryExport({ ...req, choose: named('Ember Wisp'), knownPacks: { spell: 'world.sent-before' } } as never, known.io as never);
    await runFoundryExport({ ...req, choose: named('Ember Wisp') } as never, unknown.io as never);
    expect(known.opens).toEqual(['monster']);
    expect(JSON.stringify(known.written)).toContain('Compendium.world.sent-before.Item.');
    expect(JSON.stringify(unknown.written)).not.toMatch(/pending\./);
  });

  it('says what each compendium took, and goes on when that cannot be noted', async () => {
    const w = world();
    const io = { ...w.io, writePack: async (c: string, pack: string, documents: Record<string, unknown>[]) => ({ ...(await w.io.writePack(c, pack, documents)), failed: documents.filter((d) => d.name === 'Spark 1').map((d) => ({ name: 'Spark 1', error: 'no' })) }) };
    const notes: unknown[] = [];
    const out = await runFoundryExport(
      { ...req, onWritten: async (n: { key: string; pack: string; emptied: boolean; documents: { name: string }[]; refused: { name: string }[] }) => {
        notes.push([n.key, n.pack, n.emptied, n.documents.map((d) => d.name), n.refused.map((r) => r.name)]);
        throw new Error('disk full');
      } } as never,
      io as never,
    );
    expect(notes).toEqual([['spell', 'world.spell', false, ['Spark 1', 'Spark 2', 'Spark 3'], ['Spark 1']], ['monster', 'world.monster', false, ['Ember Wisp'], []]]);
    expect(out.warnings).toEqual(["What was sent couldn't be noted, so this page may still say it wasn't."]);
  });

  it('copies the pictures of chosen items only', async () => {
    const w = world();
    const asked: string[] = [];
    const ring = (name: string) => ({ name, source: 'TestBook', type: 'RG', rarity: 'rare', entries: ['A ring.'], hasFluffImages: true });
    const art = (name: string) => ({ name, source: 'TestBook', images: [{ type: 'image', href: { type: 'external', url: `https://art.example.com/${name}.png` } }] });
    const io = {
      ...w.io,
      read: async () => ({ _meta: brew._meta, item: [ring('Moss'), ring('Fern')], itemFluff: [art('Moss'), art('Fern')] }),
      pictures: { bridgeFeatures: async () => ['pictureCopy'], copyPictures: async (_c: string, p: { url: string; path: string }[]) => {
        asked.push(...p.map((x) => x.url));
        return { copied: p.map((x) => x.path), present: [], failed: [], left: [] };
      } },
    };
    await runFoundryExport({ ...req, packs: { item: 'Items' }, choose: named('Fern') } as never, io as never);
    expect(asked).toEqual(['https://art.example.com/Fern.png']);
  });
});
