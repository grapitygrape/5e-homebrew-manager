/**
 * lib/foundry-send.ts: sending the ticked entries to a fake world, and what the
 * log says of each afterwards. The world keeps documents by id, as Foundry does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySendLog, inWorld, withSent } from '../engine/foundry/send-log.ts';
import type { SavedEdit } from '../engine/foundry/saved-edits.ts';
import { versionHash } from '../engine/foundry/send-rows.ts';
import { emptyOverlay, type IntakeOverlay } from '../engine/intake/overlay.ts';
import type { ExportIo } from '../foundry-export.ts';
import type { Obj } from '../util.ts';
import { catalog, disk, resetDisk, world as fakeWorld } from './fake-world.ts';

vi.mock('#lib/api/index.ts', async () => (await import('./fake-world.ts')).fakeApi);

const { runModuleExport } = await import('../foundry-module-export.ts');
const { copyNeedsBuild, linksLeftOut, readPresent, sendBook, sendTicked, wantedCopy } = await import('../foundry-send.ts');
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
const lines = () => disk.log.worlds[WORLD.key]?.rows ?? {};

const world = (brew: Obj = book(), prefix?: string) => fakeWorld(brew, prefix);
const req = (ticked: string[] | 'all', extra: Obj = {}) => ({
  file: 'f', clientId: 'c', clear: false, world: WORLD, ...extra, ticked: ticked === 'all' ? ticked : new Set(ticked),
});
/** The creator said yes to writing over what is there: this world has no `packRead`, so without that nothing goes. */
const REPLACE = { existing: 'replace' };
/** How an entry stands in the open world now. */
const stands = async (id: string, brew = book()): Promise<string> => {
  const row = sendBook(brew, []).rows.find((r) => r.id === id)!;
  return inWorld(row, versionHash(row, emptyOverlay()), lines()[id], await readPresent('c', disk.log.worlds[WORLD.key])).is;
};

beforeEach(resetDisk);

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
    expect(disk.log.worlds[WORLD.key]).toMatchObject({ name: 'Greyhollow', packs: { spell: 'world.spell' } });
  });

  it('sending one row leaves the others in Foundry as they were', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    const before = { docs: new Map(w.docs), lines: lines() };
    expect(Object.keys(before.lines)).toHaveLength(5);
    const edited = book();
    (edited.spell as Obj[])[0].entries = ['A creature takes {@damage 9d6} fire damage.'];
    w.file.brew = edited;
    await sendTicked(req([idOf('Spark')], REPLACE), w.io);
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
    const out = await sendTicked(req([idOf('Spark')], REPLACE), w.io);
    expect(out.packs[0].failed).toEqual([{ name: 'Spark', error: 'no' }]);
    expect(lines()[idOf('Spark')]).toEqual(old);
  });

  describe('of an entry with something prepared since', () => {
    const feature = (name: string, level: number): Obj => ({ name, source: S, className: 'Chandler', classSource: S, level, entries: ['You drip wax.'] });
    const features = [feature('Hot Wax', 1), feature('Snuff', 2)];
    const chandler: Obj = {
      name: 'Chandler', source: S, hd: { number: 1, faces: 8 }, proficiency: ['con', 'wis'], startingProficiencies: {},
      classFeatures: features.map((f) => `${String(f.name)}|Chandler|${S}|${String(f.level)}`),
    };
    const brew = (): Obj => structuredClone({ ...book(), class: [chandler], classFeature: features });
    const { rows } = sendBook(brew(), []);
    const row = rows.find((r) => r.name === 'Chandler')!;
    const echoes = rows.filter((r) => r.name === 'Echo');
    const drip = row.records.find((id) => id.includes('hot wax'))!;
    const one = (id: string, prop: string, array: string, entry: Obj) => [id, { id, key: { ...entry, prop }, side: { array, entry } }];
    const overlay = {
      ...emptyOverlay(),
      records: Object.fromEntries([
        one(drip, 'classFeature', 'foundryClassFeature', features[0]),
        ...echoes.map((r) => one(r.records[0], 'spell', 'foundrySpell', { name: 'Echo', source: r.id.endsWith('otherbook') ? 'OtherBook' : S, system: { uses: { max: '3' } } })),
      ]),
    } as unknown as IntakeOverlay;
    /** The book was sent as text. */
    const ready = async () => {
      const w = world(brew());
      await sendTicked(req('all'), w.io);
      expect(Object.values(lines()).map((l) => l.prepared)).toEqual(rows.map(() => false));
      return { ...w, io: { ...w.io, intake: async () => overlay } as ExportIo, before: structuredClone(lines()) };
    };

    it('when part of it is refused, its line only says that now, and no other line changes', async () => {
      const w = await ready();
      w.refuse.add('Snuff');
      await sendTicked(req([row.id], REPLACE), w.io);
      expect(lines()).toStrictEqual({ ...w.before, [row.id]: { ...w.before[row.id], prepared: true } });
    });

    it('two of one name, one refused: which one went is unknown, so both lines say it', async () => {
      const w = await ready();
      const write = w.io.writePack;
      w.io.writePack = async (c, pack, documents) => ({ ...(await write(c, pack, documents.slice(1))), failed: [{ name: 'Echo', error: 'no' }] });
      const ids = echoes.map((r) => r.id);
      await sendTicked(req(ids, REPLACE), w.io);
      expect(w.named('Echo').filter((d) => JSON.stringify(d).includes('"max":"3"'))).toHaveLength(1);
      expect(lines()).toStrictEqual({ ...w.before, ...Object.fromEntries(ids.map((id) => [id, { ...w.before[id], prepared: true }])) });
    });

    it('a line written since the send began keeps what it says', async () => {
      const w = await ready();
      w.refuse.add('Snuff');
      const { openPack } = w.io;
      const since = { ...w.before[row.id], at: '2030-01-01T00:00:00Z', hash: 'since' };
      w.io.openPack = async (...ask) => {
        disk.log = withSent(disk.log, { world: WORLD.key, name: 'Greyhollow II', at: since.at, packs: {}, rows: { [row.id]: since } });
        return openPack(...ask);
      };
      const marked: unknown[] = [];
      const { writePack } = w.io;
      w.io.writePack = async (...ask) => {
        marked.push(structuredClone(disk.log.worlds[WORLD.key]));
        return writePack(...ask);
      };
      await sendTicked(req([row.id], REPLACE), w.io);
      expect(marked[0]).toMatchObject({ name: 'Greyhollow II', at: since.at });
      expect(lines()).toStrictEqual({ ...w.before, [row.id]: { ...since, prepared: true } });
    });

    it("an export as a module leaves the lines of what went to the world's own compendia, and notes the others", async () => {
      const w = await ready();
      const { [idOf('Spark')]: _, ...own } = w.before;
      const packs = { ...disk.log.worlds[WORLD.key].packs };
      disk.log.worlds[WORLD.key].rows = structuredClone(own);
      const m = world(brew(), 'test-book');
      // The world that's open has its own documents, as before.
      w.open();
      const exported = async () => {
        await sendTicked(req('all', { module: true }), { ...m.io, intake: async () => overlay } as ExportIo);
        const { [idOf('Spark')]: spark, ...others } = lines();
        expect(others).toStrictEqual(own);
        expect(disk.log.worlds[WORLD.key].packs).toEqual(packs);
        expect(spark.docs[0]).toMatch(/^Compendium\.test-book\.spell\./);
        return spark;
      };
      const first = await exported();
      (m.file.brew.spell as Obj[])[0].entries = ['Another text.'];
      expect((await exported()).hash).not.toBe(first.hash);
    });

    describe('an export as a module, of one whose documents were deleted in the world', () => {
      const exported = async (set: (w: Awaited<ReturnType<typeof ready>>) => void) => {
        const w = await ready();
        const m = world(brew(), 'test-book');
        w.open();
        set(w);
        await sendTicked(req('all', { module: true }), { ...m.io, intake: async () => overlay } as ExportIo);
        return { now: lines()[idOf('Spark')], was: w.before[idOf('Spark')] };
      };
      const remove = (w: Awaited<ReturnType<typeof ready>>, name: string) => {
        for (const [key, d] of w.docs) if (d.name === name) w.docs.delete(key);
      };

      it("makes the line the module's once nothing of it is left there", async () => {
        const { now } = await exported((w) => remove(w, 'Spark'));
        expect(now.docs[0]).toMatch(/^Compendium\.test-book\.spell\./);
      });

      it("leaves the line when what the world has can't be read", async () => {
        const { now, was } = await exported((w) => {
          remove(w, 'Spark');
          catalog.packs.mockRejectedValue(new Error('It took too long.'));
        });
        expect(now).toStrictEqual(was);
      });

      it('leaves the line while some of it is still there', async () => {
        const w = await ready();
        const m = world(brew(), 'test-book');
        w.open();
        remove(w, 'Snuff');
        await sendTicked(req('all', { module: true }), { ...m.io, intake: async () => overlay } as ExportIo);
        expect(lines()[row.id]).toStrictEqual(w.before[row.id]);
      });
    });

    it('never sent before, it gets no line when part of it is refused', async () => {
      const w = await ready();
      disk.log = emptySendLog();
      w.refuse.add('Snuff');
      await sendTicked(req([row.id], REPLACE), w.io);
      expect(lines()).toEqual({});
    });

    it('its line goes with a compendium that was emptied', async () => {
      const w = await ready();
      w.refuse.add('Snuff');
      await sendTicked(req('all', { clear: true }), w.io);
      expect(w.named('Hot Wax')).toHaveLength(1);
      expect(lines()).not.toHaveProperty([row.id]);
      expect(Object.keys(lines())).toHaveLength(5);
    });

    it("empties nothing when that can't be noted", async () => {
      const w = await ready();
      const docs = new Map(w.docs);
      disk.noLog = true;
      await expect(sendTicked(req('all', { clear: true }), w.io)).rejects.toThrow('The disk is full.');
      expect(w.docs).toEqual(docs);
    });

    it('a send that has nothing to write, or stops before it writes, leaves the log as it was', async () => {
      const w = await ready();
      const log = structuredClone(disk.log);
      await sendTicked(req(['spell:gone']), w.io);
      expect(disk.log).toStrictEqual(log);
      const io = { ...w.io, openPack: async () => { throw new Error('Foundry went away.'); } } as ExportIo;
      await expect(sendTicked(req([row.id], REPLACE), io)).rejects.toThrow('Foundry went away.');
      expect(disk.log).toStrictEqual(log);
    });
  });

  it('two documents of one name, one refused: neither row is logged', async () => {
    const w = world();
    const write = w.io.writePack;
    // One of the two only: the answer names it, not which.
    w.io.writePack = async (c, pack, documents) => ({ ...(await write(c, pack, documents)), failed: [{ name: 'Echo', error: 'no' }] });
    await sendTicked(req([idOf('Spark'), idOf('Echo'), idOf('Echo', 'OtherBook')]), w.io);
    expect(Object.keys(lines())).toEqual([idOf('Spark')]);
  });

  it('told by id which of the two was refused, it logs and keeps the other', async () => {
    const w = world();
    const write = w.io.writePack;
    w.io.writePack = async (c, pack, documents) => {
      const id = String(documents.findLast((d) => d.name === 'Echo')!._id);
      return { ...(await write(c, pack, documents)), failed: [{ id, name: 'Echo', error: 'no' }] };
    };
    await sendTicked(req([idOf('Spark'), idOf('Echo'), idOf('Echo', 'OtherBook')]), w.io);
    expect(Object.keys(lines()).sort()).toEqual([idOf('Echo'), idOf('Spark')].sort());
    expect(Object.values(disk.copies[`${WORLD.key} world.spell`]).map((c) => c.sent.name).sort()).toEqual(['Echo', 'Spark']);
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

  it("links into a compendium of an earlier send, and not into one deleted since", async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    await sendTicked(req([idOf('Ember Wisp')], REPLACE), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).toContain('Compendium.world.spell.Item.');
    w.drop('world.spell');
    await sendTicked(req([idOf('Ember Wisp')], REPLACE), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).not.toContain('world.spell');
  });

  it('keeps the links of a book the log knows nothing of: sent before there was a log, or from another computer', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    const linked = JSON.stringify(w.named('Ember Wisp'));
    expect(linked).toContain('Compendium.world.spell.Item.');
    w.duplicate('world.spell', 'world.a-spell-copy', 2);
    disk.log = emptySendLog();
    await sendTicked(req([idOf('Ember Wisp')]), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).toBe(linked);
  });

  it("goes by the log when the world's compendia can't be read, and says what that can do", async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    catalog.packs.mockRejectedValue(new Error('It took too long.'));
    const out = await sendTicked(req([idOf('Ember Wisp')], REPLACE), w.io);
    expect(JSON.stringify(w.named('Ember Wisp'))).toContain('Compendium.world.spell.Item.');
    expect(out.warnings.join()).toContain("Couldn't read what Greyhollow has");
    expect(out.warnings.join()).toContain('It took too long.');
  });

  it('asks for an entry to be sent again once what it links to has followed it', async () => {
    const w = world();
    const wisp = idOf('Ember Wisp');
    await sendTicked(req([wisp]), w.io);
    expect(await stands(wisp)).toBe('sent');
    await sendTicked(req([idOf('Spark')], REPLACE), w.io);
    expect(await stands(wisp)).toBe('links');
    await sendTicked(req([wisp], REPLACE), w.io);
    expect(await stands(wisp)).toBe('sent');
    expect(JSON.stringify(w.named('Ember Wisp'))).toContain('Compendium.world.spell.Item.');
  });

  it('logs a deck only with its cards', async () => {
    const withDeck = (): Obj => ({
      ...book(),
      deck: [{ name: 'Soot Deck', source: S, cards: [`Ash|Soot Deck|${S}`], entries: ['Draw one.'] }],
      card: [{ name: 'Ash', source: S, set: 'Soot Deck', entries: ['You sneeze.'] }],
    });
    const deck = sendBook(withDeck(), []).rows.find((r) => r.group === 'deck')!.id;
    const w = world(withDeck());
    const write = w.io.writePack;
    w.io.writePack = async (c, pack, documents) => {
      if (pack !== 'world.card') return write(c, pack, documents);
      return { written: 0, replaced: 0, failed: documents.map((d) => ({ name: String(d.name), error: 'no' })) };
    };
    await sendTicked(req([deck]), w.io);
    expect(lines()[deck]).toBeUndefined();
    w.io.writePack = write;
    await sendTicked(req([deck], REPLACE), w.io);
    expect(await stands(deck, withDeck())).toBe('sent');
    w.drop('world.card');
    expect(await stands(deck, withDeck())).toBe('removed');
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
    expect(disk.log.worlds[WORLD.key].packs).toEqual({ spell: 'world.spell' });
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
    expect((await sendTicked(req('all', REPLACE), w.io)).failed.map((f) => f.name)).toEqual(['Lost']);
    // It can't be ticked, so the page has to say why it isn't there.
    expect(sendBook(w.file.brew, []).failed).toEqual([expect.objectContaining({ name: 'Lost' })]);
    expect(sendBook(book(), []).failed).toEqual([]);
  });

  it('reports a part of a ticked entry that failed, under its own name', async () => {
    const at = { source: S, className: 'Chandler', classSource: S, level: 1 };
    const w = world({
      ...book(),
      condition: [{ name: 'Waxed', source: S, entries: ['You are slow.'] }, { name: 'Lost Itch', source: S, _copy: { name: 'Gone', source: 'Nowhere' } }],
      class: [{ name: 'Chandler', source: S, hd: { number: 1, faces: 8 }, proficiency: ['int'], startingProficiencies: {}, classFeatures: [`Trimmed Wick|Chandler|${S}|1`] }],
      classFeature: [{ ...at, name: 'Trimmed Wick', entries: ['You trim it.'] }],
      foundryClassFeature: [{ ...at, name: 'Trimmed Wick', isIgnored: true }],
    });
    const failed = async (name: string) => {
      const { id } = sendBook(w.file.brew, []).rows.find((r) => r.name === name)!;
      return (await sendTicked(req([id]), w.io)).failed.map((f) => f.name);
    };
    expect(await failed('Conditions')).toEqual(['Lost Itch']);
    expect(await failed('Chandler')).toEqual(['Trimmed Wick']);
    expect(await failed('Spark')).toEqual([]);
  });
});

describe('the copies of what was sent', () => {
  const kept = (pack: string) => disk.copies[`${WORLD.key} ${pack}`] ?? {};
  const sentAs = (pack: string, name: string) => Object.values(kept(pack)).find((c) => c.sent.name === name)?.sent;
  const UNKEPT = "Couldn't keep a copy of what was sent, so Update will list every difference for these entries.";
  const ringBrew = (): Obj => ({
    _meta: book()._meta,
    item: [{ name: 'Moss Ring', source: S, type: 'RG', rarity: 'rare', entries: ['A ring.'], hasFluffImages: true }],
    itemFluff: [{ name: 'Moss Ring', source: S, images: [{ type: 'image', href: { type: 'external', url: 'https://art.example.com/moss.png' } }] }],
  });

  it('keeps what went, with its picture', async () => {
    const w = world(ringBrew());
    const io = {
      ...w.io,
      pictures: {
        bridgeFeatures: async () => ['pictureCopy'],
        copyPictures: async (_c: string, p: { path: string }[]) => ({ copied: p.map((x) => x.path), present: [], failed: [], left: [] }),
      },
    };
    await sendTicked(req('all'), io);
    const [ring] = w.named('Moss Ring');
    expect(ring.img).toMatch(/^assets\/item-imports\/moss-/);
    expect(kept('world.item')[String(ring._id)]).toEqual({ at: disk.log.worlds[WORLD.key].at, sent: ring });
  });

  /** A world that can be read back, and fills in a field when it takes a document. `down`: which reads fail. */
  const readable = (w: ReturnType<typeof world>, down: (nth: number) => boolean = () => false) => {
    const reads: string[][] = [];
    const io: ExportIo = {
      ...w.io,
      readPack: async (_c, pack, ids) => {
        reads.push(ids);
        // Nothing is kept yet: a read comes right after the write.
        expect(disk.saves.some((u) => u.pack === pack)).toBe(false);
        if (down(reads.length)) throw new Error('It took too long.');
        return { stored: ids.map((id) => ({ ...w.docs.get(`${pack}/${id}`)!, filledIn: true })), missing: [], unreadable: [], forms: [] };
      },
    };
    return { io, reads };
  };

  it('keeps what Foundry stored, beside what went', async () => {
    const w = world();
    w.refuse.add('Gust');
    const { io, reads } = readable(w);
    await sendTicked(req([idOf('Spark'), idOf('Gust')]), io);
    const [spark] = w.named('Spark');
    expect(spark).not.toHaveProperty('filledIn');
    expect(Object.values(kept('world.spell'))).toEqual([
      { at: disk.log.worlds[WORLD.key].at, sent: spark, stored: { ...spark, filledIn: true } },
    ]);
    // Not the one it refused.
    expect(reads).toEqual([[spark._id]]);
  });

  it('without packRead there is no stored copy, and the send is as before', async () => {
    const w = world();
    const out = await sendTicked(req([idOf('Spark')]), w.io);
    expect(out.warnings).toEqual([]);
    expect(Object.values(kept('world.spell'))).toEqual([{ at: disk.log.worlds[WORLD.key].at, sent: w.named('Spark')[0] }]);
  });

  it("a read that fails partway leaves out only what it didn't get, and says nothing", async () => {
    const many = (): Obj => ({ ...book(), monster: [], spell: Array.from({ length: 30 }, (_, i) => spell(`Spark ${i + 1}`)) });
    const w = world(many());
    const { io, reads } = readable(w, (nth) => nth === 2);
    const out = await sendTicked(req('all'), io);
    // As many at a time as a write sends.
    expect(reads.map((ids) => ids.length)).toEqual([25, 5]);
    expect(out.warnings).toEqual([]);
    expect(Object.values(kept('world.spell')).map((c) => !!c.stored)).toEqual([...Array(25).fill(true), ...Array(5).fill(false)]);
    expect(Object.keys(lines())).toHaveLength(30);
  });

  it('logs a compendium before it reads it back, so a world that hangs then loses no line', async () => {
    const w = world();
    const { io } = readable(w);
    const read = io.readPack!;
    const loggedFirst: boolean[] = [];
    io.readPack = async (c, pack, ids) => {
      loggedFirst.push(Object.values(lines()).some((l) => l.docs[0].includes(pack)));
      return read(c, pack, ids);
    };
    await sendTicked(req([idOf('Spark'), idOf('Ember Wisp')]), io);
    expect(loggedFirst).toEqual([true, true]);
    // A copy older than its line would count as none.
    const { at } = lines()[idOf('Spark')];
    expect(Object.values(kept('world.spell')).every((c) => c.at >= at && c.stored)).toBe(true);
    // Unlogged, what went is still kept: the older copy isn't what Foundry has now.
    (w.file.brew.spell as Obj[])[0].entries = ['Another text.'];
    disk.noLog = true;
    await sendTicked(req([idOf('Spark')], REPLACE), w.io);
    expect(JSON.stringify(sentAs('world.spell', 'Spark'))).toContain('Another text.');
  });

  it('after a read that fails, reads no other compendium in that send, and keeps the rest of the copies', async () => {
    const w = world();
    const { io, reads } = readable(w, () => true);
    const out = await sendTicked(req('all'), io);
    expect(reads).toHaveLength(1);
    expect(out.warnings).toEqual([]);
    expect(Object.keys(kept('world.spell'))).toHaveLength(4);
    expect(Object.values(kept('world.monster')).map((c) => [c.sent.name, !!c.stored])).toEqual([['Ember Wisp', false]]);
  });

  it('a refused document keeps its old copy', async () => {
    const w = world();
    await sendTicked(req([idOf('Spark'), idOf('Gust')]), w.io);
    const old = sentAs('world.spell', 'Spark');
    for (const s of w.file.brew.spell as Obj[]) s.entries = ['Another text.'];
    w.refuse.add('Spark');
    await sendTicked(req([idOf('Spark'), idOf('Gust')], REPLACE), w.io);
    expect(sentAs('world.spell', 'Spark')).toEqual(old);
    expect(JSON.stringify(sentAs('world.spell', 'Gust'))).toContain('Another text.');
  });

  it('"Empty first" drops the copies of what was there', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    (w.file.brew.spell as Obj[]).splice(1);
    await sendTicked(req('all', { clear: true }), w.io);
    expect(Object.values(kept('world.spell')).map((c) => c.sent.name)).toEqual(['Spark']);
  });

  it('keeps them a slice at a time, and only the first one empties', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    disk.saves = [];
    // Each document is over this size, so is a slice of its own.
    await sendTicked(req('all', { clear: true, copySlice: 1 }), w.io);
    expect(disk.saves.filter((u) => u.pack === 'world.spell').map((u) => [Object.keys(u.docs).length, !!u.emptied])).toEqual([
      // Before it's emptied, and with the first of the new ones.
      [0, true], [1, true], [1, false], [1, false], [1, false],
    ]);
    expect(Object.keys(kept('world.spell'))).toHaveLength(4);
  });

  it('a save that fails drops the older copy', async () => {
    const w = world();
    await sendTicked(req([idOf('Spark')]), w.io);
    (w.file.brew.spell as Obj[])[0].entries = ['Another text.'];
    disk.failing = [true];
    await sendTicked(req([idOf('Spark')], REPLACE), w.io);
    expect(kept('world.spell')).toEqual({});
  });

  it('a save that fails drops the older copies of what it was to keep, and of no others', async () => {
    const w = world();
    const ticked = [idOf('Spark'), idOf('Gust'), idOf('Echo')];
    await sendTicked(req(ticked), w.io);
    const old = Object.values(kept('world.spell')).map((c) => c.sent.name);
    expect(old).toEqual(['Spark', 'Gust', 'Echo']);
    for (const s of w.file.brew.spell as Obj[]) s.entries = ['Another text.'];
    // The second slice of three: the first is kept, the third is never tried.
    disk.failing = [false, true];
    const out = await sendTicked(req(ticked, { ...REPLACE, copySlice: 1 }), w.io);
    expect(out.warnings).toEqual([UNKEPT]);
    expect(Object.values(kept('world.spell')).map((c) => c.sent.name)).toEqual(['Spark']);
    expect(JSON.stringify(sentAs('world.spell', 'Spark'))).toContain('Another text.');
  });

  it('a failed save after "Empty first" leaves none of the copies from before', async () => {
    const w = world();
    await sendTicked(req('all'), w.io);
    // The spells' first save, after the one that drops the old ones.
    disk.failing = [false, true];
    const out = await sendTicked(req('all', { clear: true }), w.io);
    expect(out.warnings).toEqual([UNKEPT]);
    expect(kept('world.spell')).toEqual({});
    expect(Object.keys(kept('world.monster'))).toHaveLength(1);
  });

  it.each([
    ['some rows', [idOf('Spark')]],
    ['the whole book', 'all' as const],
  ])("copies that can't be saved are a warning, and the entry still reads sent: %s", async (_what, ticked) => {
    const w = world();
    disk.noCopies = true;
    const out = await sendTicked(req(ticked), w.io);
    expect(out.warnings).toEqual([UNKEPT]);
    expect(await stands(idOf('Spark'))).toBe('sent');
  });

  it('a module send keeps copies too', async () => {
    const m = world(book(), 'test-book');
    const moduleIo = {
      lookup: async () => ({ modulesDir: 'D:/Data/modules', own: null, taken: false }),
      write: async () => ({ target: 't', file: 'f', created: true, changed: true }),
      openPack: (c: string, pack: string, kind: 'Item', clear: boolean) =>
        m.io.openPack(c, pack, kind, clear, undefined, { key: pack.endsWith('.spells') ? 'spell' : 'monster' } as never),
    };
    await sendTicked(
      req([idOf('Spark')], {
        module: true,
        run: (r: Parameters<typeof runFoundryExport>[0], io: ExportIo) => runModuleExport({ ...r, origin: 'o' }, io, moduleIo as never),
      }),
      m.io,
    );
    expect(sentAs('test-book.spell', 'Spark')).toEqual(m.named('Spark')[0]);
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

describe('edits saved from Foundry', () => {
  const renamed = (now = 'Flash'): SavedEdit => ({
    id: 'e', at: '', doc: sendBook(book(), []).rows.find((r) => r.name === 'Spark')!.docs[0], part: [], worlds: {}, heading: 'Spark', what: 'Name', value: now, marks: [[]],
    changes: [{ path: 'name', was: 'Spark', now }],
  });

  it("one of its name: it's looked for, and told to be refused, by the new one", async () => {
    disk.edits = [renamed()];
    const b = sendBook(book(), [], true, disk.edits);
    expect(wantedCopy(b, emptyOverlay(), b.rows.find((r) => r.name === 'Spark')!)?.name).toBe('Flash');
    const w = fakeWorld(book());
    w.refuse.add('Flash');
    const of = { file: 'f', clientId: 'c', clear: false, world: WORLD, ticked: new Set([idOf('Spark')]) };
    await sendTicked(of, w.io);
    expect(lines()[idOf('Spark')]).toBeUndefined();
    w.refuse.clear();
    await sendTicked(of, w.io);
    expect(w.named('Flash')).toHaveLength(1);
    expect(lines()[idOf('Spark')]).toBeDefined();
  });

  it('are in how long the book holds everything up', () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    // As many of them take: half a second.
    const many = Object.defineProperty(renamed(), 'doc', { get: () => ((now += 500), 'spell|none') });
    const b = sendBook(book(), [], true, [many]);
    clock.mockRestore();
    expect(sendBook(book(), []).holdMs).toBeLessThan(500);
    expect(b.holdMs).toBeGreaterThanOrEqual(500);
  });
});

describe('what an entry is looked for by', () => {
  it("is its own document's name and types, not the row's", () => {
    const of = { source: S, className: 'Chandler', classSource: S };
    const brew = {
      ...book(),
      subclass: [{ ...of, name: 'Guild of Fury', shortName: 'Fury', subclassFeatures: [`Hot Wax|Chandler|${S}|Fury|${S}|3`] }],
      subclassFeature: [{ ...of, name: 'Hot Wax', subclassShortName: 'Fury', subclassSource: S, level: 3, entries: ['You drip.'] }],
    };
    const b = sendBook(brew, []);
    const wanted = (prop: string) => wantedCopy(b, emptyOverlay(), b.rows.find((r) => r.prop === prop)!);
    expect(wanted('subclass')).toEqual({ name: 'Guild of Fury', documentName: 'Item', type: 'subclass' });
    expect(wanted('monster')).toEqual({ name: 'Ember Wisp', documentName: 'Actor', type: 'npc' });
  });

  const staff = { name: 'Wick Staff', source: S, rarity: 'uncommon', wondrous: true, entries: ['You can wield it as a quarterstaff.'] };
  const tallow = { name: 'Tallow Brick', source: S, rarity: 'none', type: 'TG', entries: ['You can melt it.'] };
  const staffBook = () => {
    const b = sendBook({ ...book(), item: [staff, tallow] }, []);
    return { b, rowOf: (name: string) => b.rows.find((r) => r.name === name)! };
  };
  const translation = (id: string, entry: Obj, name = staff.name) =>
    ({
      ...emptyOverlay(),
      records: { [id]: { id, key: { prop: 'item', name, source: S }, hash: '', side: { array: 'foundryItem', entry: { name, source: S, ...entry } } } },
    }) as unknown as IntakeOverlay;

  it.each([
    ['names', 'Wick Staff', 'equipment', { type: 'weapon' }, 'weapon'],
    // Loot can't be used, so the converter makes it something that can.
    ['only brings about', 'Tallow Brick', 'loot', { activities: [{ type: 'utility', name: 'Melt' }] }, 'equipment'],
  ])('has the type its translation %s', (_how, name, before, entry, type) => {
    const { b, rowOf } = staffBook();
    const row = rowOf(name);
    expect(wantedCopy(b, emptyOverlay(), row)?.type).toBe(before);
    expect(wantedCopy(b, translation(row.records[0], entry, name), row)?.type).toBe(type);
  });

  it('takes a build only for a translated item, and only once', () => {
    const { b, rowOf } = staffBook();
    const row = rowOf('Wick Staff');
    const overlay = translation(row.records[0], {});
    expect(copyNeedsBuild(b, emptyOverlay(), row)).toBe(false);
    expect(copyNeedsBuild(b, overlay, row)).toBe(true);
    wantedCopy(b, overlay, row);
    expect(copyNeedsBuild(b, overlay, row)).toBe(false);
    // A spell stays a spell.
    const spark = rowOf('Spark');
    expect(copyNeedsBuild(b, translation(spark.records[0], {}), spark)).toBe(false);
  });
});

describe('what a world has', () => {
  it("reads the world's own compendia whole, and a module's only when the log names it", async () => {
    const pack = (collection: string, packageType: string, count: number) => ({ collection, packageType, count });
    const packs = [pack('world.spells', 'world', 2300), pack('dnd5e.spells24', 'system', 400), pack('test-book.creatures', 'module', 1), pack('other.items', 'module', 9), pack('world:Item', 'world', 50)];
    catalog.packs.mockResolvedValue(packs);
    catalog.rows.mockClear();
    catalog.rows.mockImplementation(async (_c: string, p: string, offset: number, limit: number) => {
      const { count } = packs.find((x) => x.collection === p)!;
      return { total: count, rows: Array.from({ length: Math.min(limit, count - offset) }, (_, i) => ({ uuid: `Compendium.${p}.Item.${offset + i}` })) };
    });
    disk.log = withSent(disk.log, { world: 'w', name: 'W', at: 'now', packs: {}, rows: { x: { at: 'now', hash: 'h', docs: ['Compendium.test-book.creatures.Actor.0'] } } });
    const got = await readPresent('c', disk.log.worlds.w);
    expect(got.uuids.size).toBe(2301);
    expect(got.uuids.has('Compendium.world.spells.Item.2299')).toBe(true);
    expect(got.ids.has('2299')).toBe(true);
    expect([...got.packs].sort()).toEqual(['dnd5e.spells24', 'other.items', 'test-book.creatures', 'world.spells']);
    expect(new Set(catalog.rows.mock.calls.map((c) => c[1]))).toEqual(new Set(['world.spells', 'test-book.creatures']));
  });
});
