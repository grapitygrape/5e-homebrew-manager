/**
 * "Export as module" end to end with a fake world and a fake Data folder:
 * the module.json is written first, then each type's compendium is opened by
 * its module pack id and filled; until the module is enabled the bridge's
 * error comes back with where the module.json went. Made-up book.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('#lib/api/index.ts', () => ({
  getFoundryWorldInfo: vi.fn(),
  getItemPrices: vi.fn(),
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
}));
vi.mock('#lib/api/foundry-module.ts', () => ({
  lookupFoundryBookModule: vi.fn(),
  writeFoundryBookModule: vi.fn(),
  openFoundryModulePack: vi.fn(),
}));

const { moduleFieldProblem, moduleFields, runModuleExport } = await import(
  '../foundry-module-export.ts'
);

const brew = {
  _meta: {
    sources: [{ json: 'MossBook', abbreviation: 'MB', full: 'The Moss Book' }],
  },
  spell: [
    {
      name: 'Moss Touch',
      source: 'MossBook',
      level: 0,
      school: 'T',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'touch' } },
      components: { s: true },
      duration: [{ type: 'instant' }],
      entries: ['Moss grows.'],
    },
  ],
};

function fakes(active: boolean) {
  const written: Record<string, unknown>[] = [];
  const opened: string[] = [];
  const io = {
    read: async () => structuredClone(brew),
    worldInfo: async () => ({ spellProperties: [], statuses: [] }),
    openPack: async () => {
      throw new Error('world packs must not be opened');
    },
    writePack: async (_c: string, pack: string, documents: unknown[]) => {
      opened.push(`write:${pack}:${documents.length}`);
      return { written: documents.length, replaced: 0, failed: [] };
    },
  };
  const moduleIo = {
    lookup: async (_o: string, _book: string, id?: string) => ({
      modulesDir: 'D:/Data/modules',
      own: null,
      taken: id === 'taken-id',
    }),
    write: async (_o: string, m: Record<string, unknown>) => {
      written.push(m);
      return {
        target: 'D:/Data/modules/mossbook',
        file: 'D:/Data/modules/mossbook/module.json',
        created: true,
        changed: true,
      };
    },
    openPack: async (_c: string, pack: string) => {
      if (!active) throw new Error('The module The Moss Book isn\'t enabled in this world.');
      opened.push(`open:${pack}`);
      return { pack, label: 'Spells', existed: false, cleared: 0, makesFolders: true };
    },
  };
  return { io, moduleIo, written, opened };
}

const req = {
  file: 'moss.json',
  clientId: 'c1',
  origin: 'http://localhost:30000',
  packs: { spell: 'The Moss Book spells' },
  clear: false,
};

describe('Export as module', () => {
  it('starts the dialog from the default id and version, and checks them', async () => {
    const f = fakes(true);
    expect(await moduleFields('moss.json', 'o', f.io as never, f.moduleIo as never)).toEqual({
      id: 'mossbook',
      idLocked: false,
      version: '1.0.0',
      target: null,
    });
    expect(moduleFieldProblem('moss-book', '1.2.0')).toBe('');
    expect(moduleFieldProblem('Moss Book', '1.2.0')).toMatch(/id/);
    expect(moduleFieldProblem('moss-book', '1.2')).toMatch(/version/);
  });

  it('uses the chosen id and version, and refuses a taken folder', async () => {
    const f = fakes(true);
    const out = await runModuleExport(
      { ...req, moduleId: 'moss-tome', moduleVersion: '0.2.0' },
      f.io as never,
      f.moduleIo as never,
    );
    expect(out.module).toMatchObject({ id: 'moss-tome', version: '0.2.0' });
    expect(f.opened[0]).toBe('open:moss-tome.spells');
    const refused = await runModuleExport(
      { ...req, moduleId: 'taken-id' },
      f.io as never,
      f.moduleIo as never,
    ).then(() => '', (e: Error) => e.message);
    expect(refused).toMatch(/Choose another id/);
  });

  it('writes module.json, then fills the module packs by id', async () => {
    const f = fakes(true);
    const out = await runModuleExport(req, f.io as never, f.moduleIo as never);
    expect(f.written).toHaveLength(1);
    expect(f.written[0]).toMatchObject({ id: 'mossbook', title: 'The Moss Book' });
    expect(f.opened).toEqual(['open:mossbook.spells', 'write:mossbook.spells:1']);
    expect(out.module).toMatchObject({ id: 'mossbook', changed: true });
    expect(out.packs[0]).toMatchObject({ key: 'spell', written: 1 });
  });

  it("links the originals, not what this GM replaces them with", async () => {
    const f = fakes(true);
    const entry = (name: string, replaced?: number) => ({
      uuid: `Compendium.x.y.Item.${name.replace(' ', '')}`,
      name,
      type: 'spell',
      ...(replaced != null && { replaced }),
    });
    const docs: Record<string, unknown>[] = [];
    const io = {
      ...f.io,
      read: async () => ({ ...structuredClone(brew), spell: [{ ...brew.spell[0], entries: ['Like {@spell fern step}.'] }] }),
      worldInfo: async () => ({
        compendium: [entry('Fern Step', 0), entry('Frond Stride')],
        replacements: [{ name: 'Fern Step', source: 'PHB', to: { name: 'Frond Stride', source: 'B' }, entry: entry('Frond Stride') }],
      }),
      writePack: async (_c: string, _p: string, documents: Record<string, unknown>[]) => {
        docs.push(...documents);
        return { written: documents.length, replaced: 0, failed: [] };
      },
    };
    await runModuleExport(req, io as never, f.moduleIo as never);
    expect(JSON.stringify(docs)).toContain('FernStep');
    expect(JSON.stringify(docs)).not.toContain('FrondStride');
  });

  it("a part of the book links into the module's other compendia", async () => {
    const f = fakes(true);
    const wisp = {
      name: 'Moss Wisp', source: 'MossBook', size: ['T'], type: 'plant', alignment: ['N'], ac: [12], hp: { average: 3, formula: '1d6' }, speed: { walk: 30 },
      str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, passive: 10, cr: '0', trait: [{ name: 'Mossy', entries: ['It knows {@spell Moss Touch|MossBook}.'] }],
    };
    const docs: Record<string, unknown>[] = [];
    const io = {
      ...f.io,
      read: async () => ({ ...structuredClone(brew), monster: [wisp] }),
      writePack: async (_c: string, _p: string, documents: Record<string, unknown>[]) => {
        docs.push(...documents);
        return { written: documents.length, replaced: 0, failed: [] };
      },
    };
    await runModuleExport({ ...req, packs: { spell: 'Spells', monster: 'Creatures' } }, io as never, f.moduleIo as never);
    const again = { ...f.moduleIo, lookup: async () => ({ modulesDir: 'D:/Data/modules', own: { id: 'mossbook', existing: f.written[0], target: 'D:/Data/modules/mossbook' }, taken: false }) };
    docs.length = 0;
    await runModuleExport({ ...req, packs: { monster: 'Creatures' } }, io as never, again as never);
    expect(docs.map((d) => d.name)).toEqual(['Moss Wisp']);
    expect(JSON.stringify(docs)).toContain('Compendium.mossbook.spells.Item.');
  });

  it('says where the module.json went when the module is not enabled yet', async () => {
    const f = fakes(false);
    const message = await runModuleExport(req, f.io as never, f.moduleIo as never).then(
      () => '',
      (e: Error) => e.message,
    );
    expect(message).toMatch(/^Wrote D:\/Data\/modules\/mossbook\/module\.json\. .*enabled/);
  });
});
