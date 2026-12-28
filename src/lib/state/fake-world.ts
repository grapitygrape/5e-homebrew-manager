/**
 * lib/state/fake-world.ts: a Foundry world and the app's own files, for tests
 * of what lib/foundry-send.ts sends. The world keeps documents by id, as
 * Foundry does. A test file mocks lib/api with `fakeApi`:
 *
 *   vi.mock('#lib/api/index.ts', async () => (await import('./fake-world.ts')).fakeApi);
 */
import { vi } from 'vitest';
import { emptySendLog, withSent, type SendLog, type SentUpdate } from '../engine/foundry/send-log.ts';
import { withCopies, type CopiesUpdate, type PackCopies } from '../engine/foundry/sent-copies.ts';
import type { ExportIo } from '../foundry-export.ts';
import type { Obj } from '../util.ts';

const empty = () => ({
  log: emptySendLog() as SendLog,
  /** The copies kept, by world and compendium, and the saves asked for. */
  copies: {} as Record<string, PackCopies>,
  saves: [] as CopiesUpdate[],
  /** Which of the next saves of copies fail; `noCopies`: all. */
  failing: [] as boolean[],
  noCopies: false,
  noLog: false,
});

/** What the app has on disk; `resetDisk` before each test. */
export const disk = empty();
export const resetDisk = (): void => void Object.assign(disk, empty());

const FULL = 'The disk is full.';

/** What the open world answers about its compendia; each `world()` puts itself here. */
export const catalog = { packs: vi.fn(), rows: vi.fn() };

export const fakeApi = {
  getSendLog: async () => disk.log,
  recordSent: async (_file: string, u: SentUpdate) => {
    if (disk.noLog) throw new Error(FULL);
    disk.log = withSent(disk.log, u);
  },
  saveSentCopies: async (_file: string, u: CopiesUpdate) => {
    disk.saves.push(u);
    if (disk.failing.shift() || disk.noCopies) throw new Error(FULL);
    const at = `${u.world} ${u.pack}`;
    disk.copies[at] = withCopies(disk.copies[at] ?? {}, u);
  },
  getFoundryCatalogPacks: catalog.packs,
  getFoundryCatalogRows: catalog.rows,
  getFoundryWorldInfo: vi.fn(),
  getItemPrices: vi.fn(),
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
  readFoundryPack: vi.fn(),
};

/** A world whose compendia are `<prefix>.<type>`. `refuse`: names it won't take. */
export function world(brew: Obj, prefix = 'world') {
  const docs = new Map<string, Obj>();
  const refuse = new Set<string>();
  const kinds = new Map<string, string>();
  const file = { brew };
  const inPack = (pack: string) => [...docs.keys()].filter((k) => k.startsWith(`${pack}/`)).map((k) => k.slice(pack.length + 1));
  catalog.packs.mockImplementation(async () =>
    [...kinds.keys()].map((collection) => ({ collection, packageType: prefix === 'world' ? 'world' : 'module', count: inPack(collection).length })),
  );
  catalog.rows.mockImplementation(async (_c: string, pack: string) => ({
    rows: inPack(pack).map((id) => ({ uuid: `Compendium.${pack}.${kinds.get(pack)}.${id}` })),
  }));
  const io = {
    read: async () => structuredClone(file.brew),
    worldInfo: async () => ({ spellProperties: ['vocal'], statuses: [] }),
    openPack: async (_c: string, label: string, kind: string, clear: boolean, _f: unknown, o: { key: string }) => {
      const pack = `${prefix}.${o.key}`;
      kinds.set(pack, kind);
      const there = [...docs.keys()].filter((k) => k.startsWith(`${pack}/`));
      if (clear) for (const k of there) docs.delete(k);
      return { pack, label, existed: there.length > 0, cleared: clear ? there.length : 0 };
    },
    writePack: async (_c: string, pack: string, documents: Obj[]) => {
      const failed = documents.filter((d) => refuse.has(String(d.name))).map((d) => ({ name: String(d.name), error: 'no' }));
      for (const d of documents) if (!refuse.has(String(d.name))) docs.set(`${pack}/${String(d._id)}`, d);
      return { written: documents.length - failed.length, replaced: 0, failed };
    },
  } as unknown as ExportIo;
  return {
    io, docs, refuse, file,
    named: (name: string) => [...docs.values()].filter((d) => d.name === name),
    /** A compendium deleted in Foundry. */
    drop(pack: string) {
      for (const id of inPack(pack)) docs.delete(`${pack}/${id}`);
      kinds.delete(pack);
    },
    /** One the GM duplicated, with some of the same documents. */
    duplicate(pack: string, as: string, some: number) {
      kinds.set(as, kinds.get(pack)!);
      for (const id of inPack(pack).slice(0, some)) docs.set(`${as}/${id}`, docs.get(`${pack}/${id}`)!);
    },
  };
}
