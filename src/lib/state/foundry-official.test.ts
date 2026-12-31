/**
 * A book whose class lists an official class's features, sent to a world: the
 * official class document says which entries they are, and the ones the world
 * lacks are copied along with the class when the creator asked for it. The
 * "official" class is made up.
 */
import { describe, expect, it, vi } from 'vitest';
import { brewFamilies } from '#lib/engine/intake/families.ts';
import { goingDocuments, sendRows } from '#lib/engine/foundry/send-rows.ts';
import type { ExportedPack } from '#lib/engine/json-renderer/foundry/index.ts';
import type { Obj } from '#lib/util.ts';

// lib/foundry-export.ts names these when it loads; the test hands it its own.
vi.mock('#lib/api/index.ts', () => ({
  getFoundryWorldInfo: undefined,
  getItemPrices: undefined,
  openFoundryPack: undefined,
  readHomebrewFile: undefined,
  writeFoundryPack: undefined,
}));

const { runFoundryExport } = await import('../foundry-export.ts');

const feature = (name: string, level: number, of: Obj): Obj => ({ name, level, entries: [`The words of ${name}.`], ...of });
const KNIGHT = { source: 'PHB', className: 'Knight', classSource: 'PHB' };
const SITE = {
  class: [{ name: 'Knight', source: 'PHB', classFeatures: [] }],
  classFeature: [feature('Guard Stance', 1, KNIGHT), feature('Iron Will', 2, KNIGHT)],
};
const squire = (classFeatures: string[]): Obj => ({
  _meta: { sources: [{ json: 'TestBook', abbreviation: 'TB', full: 'Test Book' }] },
  class: [{ name: 'Squire', source: 'TestBook', hd: { number: 1, faces: 10 }, proficiency: ['str', 'con'], classFeatures }],
  classFeature: [feature('Harbor Oath', 1, { source: 'TestBook', className: 'Squire', classSource: 'TestBook' })],
});
const OWN = 'Harbor Oath|Squire|TestBook|1';
const LISTS = squire([OWN, 'Guard Stance|Knight||1', 'Iron Will|Knight||2']);

const at = (pack: string, id: string) => `Compendium.${pack}.Item.${id}`;
const STANCE = at('dnd5e.classfeatures', 'aaaaaaaaaaaaaaaa');
const CLASS_DOC = {
  _id: 'kkkkkkkkkkkkkkkk',
  name: 'Knight',
  type: 'class',
  system: { source: { rules: '2014' }, advancement: [{ type: 'ItemGrant', level: 1, configuration: { items: [{ uuid: STANCE }] } }] },
};
const COMPENDIUM = [
  { uuid: STANCE, name: 'Guard Stance', type: 'feat' },
  { uuid: at('dnd5e.classes', CLASS_DOC._id), name: 'Knight', type: 'class' },
  // A GM's own Knight isn't the official one.
  { uuid: at('world.mine', 'mmmmmmmmmmmmmmmm'), name: 'Knight', type: 'class' },
];

/** Sends the Squire alone, ticked as on the page, and gives what was written and read. */
async function send(brew: Obj, { copy = false, readPack }: { copy?: boolean; readPack?: () => Promise<never> } = {}) {
  const reads: [string, string[]][] = [];
  const written: Obj[] = [];
  const outcome = await runFoundryExport(
    {
      file: 'Squire.json',
      clientId: 'c',
      packs: { class: 'Classes' },
      clear: false,
      choose: (packs: ExportedPack[]) => {
        const rows = sendRows(brew, brewFamilies(brew), packs);
        expect(rows.map((r) => r.name)).toEqual(['Squire']);
        return goingDocuments(rows, new Set(rows.map((r) => r.id)), packs);
      },
    } as never,
    {
      read: async () => structuredClone(brew),
      siteFiles: async () => ({ files: [SITE], complete: true }),
      worldInfo: async () => ({ compendium: COMPENDIUM }),
      copyOfficial: async () => copy,
      readPack:
        readPack ??
        (async (_c: string, pack: string, ids: string[]) => {
          reads.push([pack, ids]);
          return { stored: [CLASS_DOC], missing: [], unreadable: [], forms: [] };
        }),
      openPack: async (_c: string, label: string) => ({ pack: 'world.classes', label, existed: false, cleared: 0 }),
      writePack: async (_c: string, _p: string, documents: Obj[]) => {
        written.push(...documents);
        return { written: documents.length, replaced: 0, failed: [] };
      },
    } as never,
  );
  const squireDoc = written.find((d) => d.name === 'Squire')!;
  const granted = Object.values((squireDoc.system as Obj).advancement as Record<string, Obj>)
    .filter((a) => a.type === 'ItemGrant')
    .flatMap((a) => ((a.configuration as Obj).items as { uuid: string }[]).map((i) => i.uuid));
  return { outcome, reads, granted, names: written.map((d) => String(d.name)).sort(), ids: new Map(written.map((d) => [d.name, String(d._id)])) };
}

describe("a class that lists an official class's features", () => {
  it("links to what the world's official class grants, and leaves out what it doesn't", async () => {
    const { reads, granted, names, ids } = await send(LISTS);
    expect(reads).toEqual([['dnd5e.classes', [CLASS_DOC._id]]]);
    expect(names).toEqual(['Harbor Oath', 'Squire']);
    expect(granted).toEqual([at('world.classes', ids.get('Harbor Oath')!), STANCE]);
  });

  it('takes a copy of the rest along when asked, with no entry of its own to tick', async () => {
    const { granted, names, ids } = await send(LISTS, { copy: true });
    expect(names).toEqual(['Harbor Oath', 'Iron Will', 'Squire']);
    expect(granted).toContain(STANCE);
    expect(granted).toContain(at('world.classes', ids.get('Iron Will')!));
  });

  it('goes without the links when the world can’t be read, and says so', async () => {
    const { outcome, names } = await send(LISTS, { readPack: async () => Promise.reject(new Error('Too old.')) });
    expect(names).toEqual(['Harbor Oath', 'Squire']);
    expect(outcome.warnings.join()).toMatch(/official classes.*left out.*Too old/);
  });

  it('reads nothing for a book that has all its features', async () => {
    expect((await send(squire([OWN]))).reads).toEqual([]);
  });
});
