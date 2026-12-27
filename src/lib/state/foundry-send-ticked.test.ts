/**
 * lib/foundry-send.ts: sending the ticked entries to a fake world, and what the
 * log says of each afterwards. The world keeps documents by id, as Foundry does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySendLog, inWorld, withSent, type Present, type SendLog, type SentUpdate } from '../engine/foundry/send-log.ts';
import { versionHash } from '../engine/foundry/send-rows.ts';
import { emptyOverlay } from '../engine/intake/overlay.ts';
import type { ExportIo } from '../foundry-export.ts';
import type { Obj } from '../util.ts';

let log: SendLog;
const catalog = vi.hoisted(() => ({ packs: [] as Record<string, unknown>[], rows: vi.fn() }));
vi.mock('#lib/api/index.ts', () => ({
  getSendLog: async () => log,
  recordSent: async (_file: string, u: SentUpdate) => {
    log = withSent(log, u);
  },
  getFoundryCatalogPacks: async () => catalog.packs,
  getFoundryCatalogRows: catalog.rows,
  getFoundryWorldInfo: vi.fn(),
  getItemPrices: vi.fn(),
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
}));

const { linksLeftOut, readPresent, sendBook, sendTicked } = await import('../foundry-send.ts');
const { runFoundryExport } = await import('../foundry-export.ts');

const S = 'TestBook';
const spell = (name: string, extra: Obj = {}): Obj => ({
  name, source: S, level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true }, duration: [{ type: 'instant' }], entries: ['A creature takes {@damage 1d6} fire damage.'], ...extra,
});
const wisp: Obj = {
  name: 'Ember Wisp', source: S, size: ['T'], type: 'elemental', alignment: ['N'], ac: [12], hp: { average: 3, formula: '1d6' }, speed: { walk: 30 },
  str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, passive: 10, cr: '0', trait: [{ name: 'Lit', entries: [`It knows {@spell Spark|${S}}.`] }],
};
const book = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
  spell: [spell('Spark'), spell('Gust'), spell('Echo'), spell('Echo', { source: 'OtherBook' })],
  monster: [structuredClone(wisp)],
});

const WORLD = { key: 'greyhollow', name: 'Greyhollow' };
const idOf = (name: string, source = S): string => {
  const row = sendBook(book(), []).rows.find((r) => r.name === name && r.id.endsWith(source.toLowerCase()));
  if (!row) throw new Error(`no row ${name}`);
  return row.id;
};
const lines = () => log.worlds[WORLD.key]?.rows ?? {};

/** A world whose compendia are `<prefix>.<type>`. `refuse`: names it won't take. */
function world(brew: Obj = book(), prefix = 'world') {
  const docs = new Map<string, Obj>();
  const refuse = new Set<string>();
  const file = { brew };
  const io = {
    read: async () => structuredClone(file.brew),
    worldInfo: async () => ({ spellProperties: ['vocal'], statuses: [] }),
    openPack: async (_c: string, label: string, _d: string, clear: boolean, _f: unknown, o: { key: string }) => {
      const pack = `${prefix}.${o.key}`;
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
  return { io, docs, refuse, file, named: (name: string) => [...docs.values()].filter((d) => d.name === name) };
}
const req = (ticked: string[] | 'all', extra: Obj = {}) => ({
  file: 'f', clientId: 'c', clear: false, world: WORLD, present: null, ...extra, ticked: ticked === 'all' ? ticked : new Set(ticked),
});
const present = (packs: string[]): Present => ({ uuids: new Set(), ids: new Set(), packs: new Set(packs) });

beforeEach(() => {
  log = emptySendLog();
});

describe('sending the ticked entries', () => {
  it('logs a ticked row with its uuids and version, and no other row', async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    const row = sendBook(book(), []).rows.find((r) => r.name === 'Spark')!;
    expect(Object.keys(lines())).toEqual([row.id]);
    expect(lines()[row.id]).toMatchObject({
      hash: versionHash(row, emptyOverlay()),
      docs: [`Compendium.world.spell.Item.${String(w.named('Spark')[0]._id)}`],
    });
    expect(log.worlds[WORLD.key]).toMatchObject({ name: 'Greyhollow', packs: { spell: 'world.spell' } });
  });

  it('sending one row leaves the others in Foundry as they were', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    const before = { docs: new Map(w.docs), lines: lines() };
    expect(Object.keys(before.lines)).toHaveLength(5);
    const edited = book();
    (edited.spell as Obj[])[0].entries = ['A creature takes {@damage 9d6} fire damage.'];
    w.file.brew = edited;
    await sendTicked(req([idOf('Spark')]), w.io);
    const other = [...w.docs].filter(([key, d]) => before.docs.get(key) !== d);
    expect(other.map(([, d]) => d.name)).toEqual(['Spark']);
    expect(JSON.stringify(other[0][1])).toContain('9d6');
    const changed = Object.keys(lines()).filter((id) => lines()[id].hash !== before.lines[id].hash);
    expect(changed).toEqual([idOf('Spark')]);
    expect(lines()[idOf('Gust')]).toEqual(before.lines[idOf('Gust')]);
  });

  it('a refused document keeps the old line', async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    const old = lines()[idOf('Spark')];
    (w.file.brew.spell as Obj[])[0].entries = ['Another text.'];
    w.refuse.add('Spark');
    const out = await sendTicked(req([idOf('Spark')]), w.io);
    expect(out.packs[0].failed).toEqual([{ name: 'Spark', error: 'no' }]);
    expect(lines()[idOf('Spark')]).toEqual(old);
  });

  it('two documents of one name, one refused: neither row is logged', async () => {
    const w = world();
    const write = w.io.writePack;
    // One of the two only: the answer names it, not which.
    w.io.writePack = async (c, pack, documents) => ({ ...(await write(c, pack, documents)), failed: [{ name: 'Echo', error: 'no' }] });
    await sendTicked(req([idOf('Spark'), idOf('Echo'), idOf('Echo', 'OtherBook')]), w.io);
    expect(Object.keys(lines())).toEqual([idOf('Spark')]);
  });

  it('logs what was read, not an edit made meanwhile', async () => {
    const w = world();
    const edited = book();
    (edited.spell as Obj[])[0].entries = ['Edited while it was sent.'];
    const read = w.io.read;
    w.io.read = async (file) => {
      const was = await read(file);
      w.file.brew = edited;
      return was;
    };
    await sendTicked(req([idOf('Spark')]), w.io);
    expect(JSON.stringify(w.named('Spark'))).not.toContain('Edited while');
    const now = sendBook(edited, []).rows.find((r) => r.name === 'Spark')!;
    expect(inWorld(now, versionHash(now, emptyOverlay()), lines()[now.id], null).is).toBe('changed');
  });

  it("links into a compendium of an earlier send, and not into one that's gone", async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    await sendTicked(req([idOf('Ember Wisp')], { present: present(['world.spell']) }), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).toContain('Compendium.world.spell.Item.');
    await sendTicked(req([idOf('Ember Wisp')], { present: present(['world.monster']) }), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).not.toContain('world.spell');
  });

  it("a second compendium failing keeps the first one's lines", async () => {
    const w = world();
    const write = w.io.writePack;
    w.io.writePack = async (c, pack, documents) => {
      if (pack === 'world.monster') throw new Error('Foundry went away');
      return write(c, pack, documents);
    };
    await expect(sendTicked(req('all'), w.io)).rejects.toThrow('Foundry went away');
    expect(Object.keys(lines()).sort()).toEqual([idOf('Echo'), idOf('Echo', 'OtherBook'), idOf('Gust'), idOf('Spark')].sort());
  });

  it('a module send adds no compendium to the log, links to none of its own, and names only what it needs', async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    const m = world(book(), 'test-book');
    const asked: Record<string, string>[] = [];
    await sendTicked(
      req([idOf('Ember Wisp')], {
        module: true,
        run: (r: Parameters<typeof runFoundryExport>[0], io: ExportIo) => {
          asked.push(r.packs);
          return runFoundryExport(r, io);
        },
      }),
      m.io,
    );
    expect(asked).toEqual([{ monster: 'Creatures' }]);
    expect(log.worlds[WORLD.key].packs).toEqual({ spell: 'world.spell' });
    expect(lines()[idOf('Ember Wisp')].docs[0]).toMatch(/^Compendium\.test-book\.monster\.Actor\./);
    expect(JSON.stringify(m.named('Ember Wisp'))).not.toContain('world.spell');
  });

  it('"Empty first" with some rows ticked is refused', async () => {
    const w = world();
    await expect(sendTicked(req([idOf('Spark')], { clear: true }), w.io)).rejects.toThrow('Empty first needs the whole book ticked.');
    expect(w.docs.size).toBe(0);
  });

  it("reports a build that failed only when it's of a ticked entry", async () => {
    const lost = { name: 'Lost', source: S, _copy: { name: 'Gone', source: 'Nowhere' } };
    const w = world({ ...book(), spell: [spell('Spark'), lost] });
    expect((await sendTicked(req([idOf('Spark')]), w.io)).failed).toEqual([]);
    expect((await sendTicked(req('all'), w.io)).failed.map((f) => f.name)).toEqual(['Lost']);
  });
});

describe('links to entries that stay behind', () => {
  it("names the entry unless it goes or the world has it", () => {
    const b = sendBook(book(), []);
    const spark = b.rows.find((r) => r.name === 'Spark')!;
    const out = (ticked: string[], there: string[] = []) =>
      linksLeftOut(b, emptyOverlay(), new Set(ticked), new Set(there)).map((l) => [l.row.name, l.from]);
    expect(out([idOf('Ember Wisp')])).toEqual([['Spark', ['Ember Wisp']]]);
    expect(out([idOf('Ember Wisp'), spark.id])).toEqual([]);
    expect(out([idOf('Ember Wisp')], [spark.docs[0].split('|')[1]])).toEqual([]);
  });
});

describe('what a world has', () => {
  it("reads the world's own compendia whole, and a module's only when the log names it", async () => {
    const pack = (collection: string, packageType: string, count: number) => ({ collection, packageType, count });
    catalog.packs = [pack('world.spells', 'world', 2300), pack('dnd5e.spells24', 'system', 400), pack('test-book.creatures', 'module', 1), pack('other.items', 'module', 9), pack('world:Item', 'world', 50)];
    catalog.rows.mockImplementation(async (_c: string, p: string, offset: number, limit: number) => {
      const { count } = catalog.packs.find((x) => x.collection === p) as { count: number };
      return { total: count, rows: Array.from({ length: Math.min(limit, count - offset) }, (_, i) => ({ uuid: `Compendium.${p}.Item.${offset + i}` })) };
    });
    log = withSent(log, { world: 'w', name: 'W', at: 'now', packs: {}, rows: { x: { at: 'now', hash: 'h', docs: ['Compendium.test-book.creatures.Actor.0'] } } });
    const got = await readPresent('c', log.worlds.w);
    expect(got.uuids.size).toBe(2301);
    expect(got.uuids.has('Compendium.world.spells.Item.2299')).toBe(true);
    expect(got.ids.has('2299')).toBe(true);
    expect([...got.packs].sort()).toEqual(['dnd5e.spells24', 'other.items', 'test-book.creatures', 'world.spells']);
    expect(new Set(catalog.rows.mock.calls.map((c) => c[1]))).toEqual(new Set(['world.spells', 'test-book.creatures']));
  });
});
