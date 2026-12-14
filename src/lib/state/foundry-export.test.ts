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
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
}));

const { planFoundryExport, runFoundryExport } =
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
        packLabel: 'Test Book spells',
      },
      {
        key: 'monster',
        label: 'monster',
        count: 1,
        supported: false,
        packLabel: 'Test Book monster',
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
        packLabel: 'Test Book classes',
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
